import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

test('Render API tracks activity and protects per-student submission feedback',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'paperdesk-release-'));
 const server=spawn(process.execPath,[fileURLToPath(new URL('../server.mjs',import.meta.url)),'--host','127.0.0.1','--port','0'],{env:{...process.env,PAPERDESK_DATA:dir,TEACHER_PASSWORD:'test-password'},stdio:['ignore','pipe','pipe']});
 let output='';let base;
 try{
  base=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error('Server startup timeout: '+output)),5000);server.stdout.on('data',buf=>{output+=buf;const url=output.match(/http:\/\/127\.0\.0\.1:\d+/);if(url){clearTimeout(timer);resolve(url[0]);}});server.once('error',reject);server.once('exit',code=>{clearTimeout(timer);reject(new Error('Server exited '+code));});});
  async function req(path,{method='GET',body,token,status=200}={}){const r=await fetch(base+path,{method,headers:{...(body!==undefined?{'Content-Type':'application/json'}:{}),...(token?{Authorization:'Bearer '+token}:{})},body:body===undefined?undefined:JSON.stringify(body)});const data=await r.json();assert.equal(r.status,status,JSON.stringify(data));return data;}
  const room=await req('/api/rooms',{method:'POST',status:201,body:{title:'Test lesson',password:'test-password'}});const path='/api/rooms/'+room.code;
  const teacher=room.token;
  const {tools:defaults}=await req(path);
  assert.deepEqual(Object.keys(defaults).filter(key=>defaults[key]).sort(),
   ['ellipse','eraser','highlighter','line','pen','pencil','rect']);

  const student=await req(path+'/students',{method:'POST',status:201,body:{name:'Abbie'}});
  const other=await req(path+'/students',{method:'POST',status:201,body:{name:'Brian'}});
  const jpeg='data:image/jpeg;base64,'+Buffer.from([255,216,...Array(12).fill(1),255,217]).toString('base64');
  const slide=await req(path+'/slides',{method:'POST',status:201,token:teacher,body:{label:'Page 1',image:jpeg}});
  const mark={kind:'line',points:[{x:1,y:2},{x:3,y:4}],width:1,opacity:1,color:'#174a87'};
  const board={version:1,view:'slide',slide:slide.id,sourceHeight:700,logicalHeight:1130,scratch:false,marks:[mark,{kind:"text",text:"hello wrapped world",fontSize:24,align:"left",color:"#174a87",points:[{x:10,y:20},{x:110,y:120}],width:1,opacity:1}]};
  await req(path+'/students/'+student.id+'/heartbeat',{method:'POST',token:student.token,body:{currentSlide:slide.id,activity:'writing',board}});
  await req(path+'/students',{token:student.token,status:403});
  const {students}=await req(path+'/students',{token:teacher});const first=students.find(s=>s.id===student.id);assert.equal(first.activity_kind,'writing');assert.equal(first.current_slide,slide.id);
  const work=await req(path+'/students/'+student.id+'/work',{token:teacher});assert.deepEqual(work.board,board);
  await req(path+'/students/'+student.id+'/heartbeat',{method:'POST',token:student.token,body:{currentSlide:slide.id,activity:'none',board}});
  const next=(await req(path+'/students',{token:teacher})).students.find(s=>s.id===student.id);assert.equal(next.last_activity,first.last_activity);assert.equal(next.work_version,2);
  const submission=await req(path+'/submissions',{method:'POST',status:201,token:student.token,body:{participantId:student.id,name:'Fake name',slide:slide.id,image:jpeg,work:{version:1,type:'slide',marks:board.marks}}});
  await req(path+'/submissions/'+submission.id,{method:'PATCH',token:other.token,status:403,body:{rating:'up',comment:'Good reasoning'}});
  assert.equal((await req(path+'/submissions/'+submission.id,{method:'PATCH',token:teacher,body:{rating:'up',comment:'Good reasoning'}})).delivered,true);
  assert.equal((await req(path+'/students/'+student.id+'/feedback',{token:student.token})).feedback[0].comment,'Good reasoning');
  assert.equal((await req(path+'/students/'+other.id+'/feedback',{token:other.token})).feedback.length,0);
  await req(path+'/students/'+student.id+'/feedback',{token:other.token,status:403});
  const inbox=(await req(path+'/submissions',{token:teacher})).submissions;assert.equal(inbox[0].name,'Abbie');assert.equal(inbox[0].participant_id,student.id);
  await req(path,{method:'PATCH',token:student.token,status:403,body:{tools:{ruler:true}}});
  await req(path,{method:'PATCH',token:teacher,body:{tools:{pen:false,ruler:true,graph:true}}});
  const {tools:custom}=await req(path);
  assert.equal(custom.pen,false);
  assert.equal(custom.pencil,false);
  assert.equal(custom.ruler,true);
  assert.equal(custom.graph,true);
  assert.equal(custom.compass,false);
  assert.equal(custom.highlighter,true);
  await req(path,{method:'DELETE',token:other.token,status:403});
  await req(path,{method:'DELETE',token:teacher});await req(path,{status:410});await req(path+'/students',{status:410,token:teacher});await req('/api/rooms/0000',{status:404});
 }finally{server.kill();await new Promise(resolve=>{if(server.exitCode!==null||server.signalCode!==null)resolve();else server.once('exit',resolve);});await rm(dir,{recursive:true,force:true});}
});
