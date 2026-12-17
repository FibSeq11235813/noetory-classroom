import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {setTimeout as wait} from 'node:timers/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {planeDefaults,planeHandles,resizePlane} from '../public/coordinate-plane.mjs';
import {moveObject,resizeFactor,scaleObject} from '../public/object-selection.mjs';

test('Render API tracks activity and replaces repeat shares without losing private feedback',async()=>{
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
   ['ellipse','eraser','highlighter','line','pan','pen','pencil','point','rect','select','text']);

  const student=await req(path+'/students',{method:'POST',status:201,body:{name:'Abbie'}});
  const other=await req(path+'/students',{method:'POST',status:201,body:{name:'Brian'}});
  const jpeg='data:image/jpeg;base64,'+Buffer.from([255,216,...Array(12).fill(1),255,217]).toString('base64');
  const sourceKey='a'.repeat(64)+':1';
  const slide=await req(path+'/slides',{method:'POST',status:201,token:teacher,body:{label:'Page 1',image:jpeg,sourceKey}});
  const mark={kind:'line',points:[{x:1,y:2},{x:3,y:4}],width:1,opacity:1,color:'#174a87'};
  const board={version:1,view:'slide',slide:slide.id,sourceHeight:700,logicalHeight:1130,scratch:false,marks:[mark,{kind:"text",text:"hello wrapped world",fontSize:24,align:"left",color:"#174a87",points:[{x:10,y:20},{x:110,y:120}],width:1,opacity:1}]};
  const plane={kind:'coordinatePlane',points:[{x:150,y:150},{x:30,y:30},{x:270,y:270}],width:1.4,opacity:1,color:'#174a87',plane:{...planeDefaults,yStep:5}};
  board.marks.push(plane);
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
  assert.deepEqual((await req(path+'/submissions/'+submission.id+'/work',{token:teacher})).work.marks,board.marks);
  const duplicate=await req(path+'/slides',{method:'POST',token:teacher,body:{label:'Updated title',image:jpeg,sourceKey}});
  assert.deepEqual(duplicate,{id:slide.id,label:'Page 1',existing:true});
  const {slides}=await req(path,{token:teacher});
  assert.equal(slides.length,1);
  assert.equal(slides[0].sourceKey,sourceKey);
  assert.deepEqual((await req(path+'/submissions/'+submission.id+'/work',{token:teacher})).work.marks,board.marks);
  const inbox=(await req(path+'/submissions',{token:teacher})).submissions;assert.equal(inbox[0].name,'Abbie');assert.equal(inbox[0].participant_id,student.id);
  const revised={slide:slide.id,participantId:student.id,image:jpeg,work:{version:1,type:'slide',marks:[{...mark,width:3}]}};
  await req(path+'/submissions',{method:'POST',token:student.token,status:429,body:revised});
  await req(path+'/submissions',{method:'POST',status:403,body:{slide:slide.id,name:'Abbie',image:jpeg}});
  await req(path+'/submissions',{method:'POST',token:other.token,status:403,body:revised});
  const otherSubmission=await req(path+'/submissions',{method:'POST',token:other.token,status:201,body:{...revised,participantId:other.id}});
  assert.notEqual(otherSubmission.id,submission.id);
  const secondSlide=await req(path+'/slides',{method:'POST',status:201,token:teacher,body:{label:'Page 2',image:jpeg}});
  await req(path+'/submissions',{method:'POST',token:student.token,status:201,body:{...revised,slide:secondSlide.id}});
  await wait(5000);
  const attempts=await Promise.all([1,2].map(()=>fetch(base+path+'/submissions',{
    method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+student.token},body:JSON.stringify(revised)
  })));
  assert.deepEqual(attempts.map(response=>response.status).sort(),[200,429]);
  const accepted=attempts.find(response=>response.ok);
  assert.deepEqual(await accepted.json(),{shared:true,updated:true,id:submission.id});
  assert.ok(Number(attempts.find(response=>response.status===429).headers.get('Retry-After'))>0);
  assert.deepEqual((await req(path+'/submissions/'+submission.id+'/work',{token:teacher})).work,revised.work);
  const after=(await req(path+'/submissions',{token:teacher})).submissions;
  assert.equal(after.length,3);
  const updated=after.find(item=>item.id===submission.id);
  assert.equal(updated.comment,'Good reasoning');
  assert.ok(updated.time>updated.feedback_time);
  await req(path+'/submissions/'+submission.id,{method:'PATCH',token:teacher,status:409,
    body:{rating:'up',comment:'Outdated review',submissionTime:inbox[0].time}});
  await req(path+'/submissions/'+submission.id,{method:'PATCH',token:teacher,
    body:{rating:'up',comment:'Updated review',submissionTime:updated.time}});
  assert.equal((await req(path+'/students/'+student.id+'/feedback',{token:student.token})).feedback[0].comment,'Updated review');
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

test('moving a plane preserves its intervals and dragging one tip changes only that axis extent',()=>{
 const plane={kind:'coordinatePlane',points:[{x:150,y:150},{x:30,y:30},{x:270,y:270}],plane:{...planeDefaults,yStep:5}};
 const handles=planeHandles(plane);
 const resized=resizePlane(plane,handles[1],60);
 assert.deepEqual(planeHandles(resized).map(({x,y})=>[x,y]),[[30,150],[330,150],[150,30],[150,270]]);
 assert.deepEqual(resizePlane(plane,handles[2],180).points[1],{x:30,y:138});
 const moved=moveObject(resized,15,-20);
 assert.deepEqual(moved.points,[{x:165,y:130},{x:45,y:10},{x:345,y:250}]);
 assert.deepEqual(moved.plane,plane.plane);
});

test('the bottom-right grip scales both axes, tick spacing, and label size around the opposite corner',()=>{
 const anchor={x:30,y:30},corner={x:270,y:270};
 const plane={kind:'coordinatePlane',points:[{x:150,y:150},anchor,corner],plane:{...planeDefaults,yStep:5}};
 const factor=resizeFactor(anchor,corner,-120,-120);
 const resized=scaleObject(plane,anchor,factor);
 assert.deepEqual(resized.points,[{x:90,y:90},anchor,{x:150,y:150}]);
 assert.deepEqual(resized.plane,{...planeDefaults,xSpacing:5,ySpacing:5,yStep:5,labelScale:.5});
});
