import {test} from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
const serverPath=fileURLToPath(new URL('../server.mjs',import.meta.url));
async function launch(dir){
 const child=spawn(process.execPath,[serverPath,'--host','127.0.0.1','--port','0'],{env:{...process.env,PAPERDESK_DATA:dir,TEACHER_PASSWORD:'test'},stdio:['ignore','pipe','pipe']});
 const base=await new Promise((resolve,reject)=>{let output='';const timer=setTimeout(()=>reject(Error('server startup timeout')),5000);child.stdout.on('data',b=>{output+=b;const m=output.match(/http:\/\/127\.0\.0\.1:\d+/);if(m){clearTimeout(timer);resolve(m[0]);}});child.once('error',reject);child.once('exit',n=>{clearTimeout(timer);reject(Error('server exited '+n));});});
 return {child,base};
}
async function stop(server){if(!server||server.child.exitCode!==null||server.child.signalCode!==null)return;await new Promise(resolve=>{server.child.once('exit',resolve);server.child.kill();});}
async function request(server,path,{method='GET',token,body,status=200}={}){const res=await fetch(server.base+path,{method,headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});const data=await res.json();assert.equal(res.status,status,JSON.stringify(data));return data;}
test('class, student identity, revealed slides and explicit end survive restart on durable storage',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'paperdesk-persist-'));let server;
 try{
  server=await launch(dir);const room=await request(server,'/api/rooms',{method:'POST',body:{title:'Persistent class',password:'test'},status:201});const path='/api/rooms/'+room.code;
  const student=await request(server,path+'/students',{method:'POST',body:{name:'Abbie'},status:201});
  const image='data:image/jpeg;base64,'+Buffer.from([255,216,...Array(12).fill(1),255,217]).toString('base64');
  const slide=await request(server,path+'/slides',{method:'POST',token:room.token,body:{label:'Page 1',image},status:201});
  const pdf=Buffer.from('%PDF-1.7\nExample deck bytes');
  const upload=await fetch(server.base+path+'/deck/pdf?filename=Lesson.pdf',{
   method:'PUT',headers:{Authorization:'Bearer '+room.token,'Content-Type':'application/pdf'},body:pdf
  });
  assert.equal(upload.status,200);
  const {digest}=await upload.json();
  const marks=[{kind:'point',x:20,y:30}];
  await request(server,path+'/deck/ink',{method:'PATCH',token:room.token,body:{digest,page:2,marks}});
  await request(server,path+'/deck',{method:'PATCH',token:room.token,body:{digest,page:2}});
  await request(server,path+'/deck',{token:student.token,status:403});
  await stop(server);server=await launch(dir);
  assert.deepEqual(await request(server,path+'/deck',{token:room.token}),{
   deck:{digest,filename:'Lesson.pdf',page:2},ink:{2:marks}
  });
  const restored=await fetch(server.base+path+'/deck/pdf?digest='+digest,{headers:{Authorization:'Bearer '+room.token}});
  assert.deepEqual(Buffer.from(await restored.arrayBuffer()),pdf);
  const resumed=await request(server,path,{token:room.token});assert.equal(resumed.teacher,true);assert.equal(resumed.slides[0].id,slide.id);
  await request(server,path+'/students/'+student.id+'/heartbeat',{method:'POST',token:student.token,body:{currentSlide:slide.id}});
  await request(server,path,{method:'DELETE',token:room.token});await stop(server);server=await launch(dir);
  await request(server,path+'/deck',{token:room.token,status:410});
  const saved=new DatabaseSync(join(dir,'classroom.sqlite'),{readOnly:true});
  try{
   assert.equal(saved.prepare('SELECT COUNT(*) AS count FROM room_decks').get().count,0);
   assert.equal(saved.prepare('SELECT COUNT(*) AS count FROM room_deck_ink').get().count,0);
  }finally{saved.close();}
  await request(server,path,{status:410});await request(server,path+'/students/'+student.id+'/heartbeat',{method:'POST',token:student.token,body:{currentSlide:slide.id},status:410});
 }finally{await stop(server);await rm(dir,{recursive:true,force:true});}
});
