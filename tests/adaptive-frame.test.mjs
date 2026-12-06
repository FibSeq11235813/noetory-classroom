import {test} from 'node:test';
import assert from 'node:assert/strict';
import {annotationBounds,expandForAnnotation,createAdaptiveFraming} from '../public/adaptive-frame.mjs';
const base={x:100,y:100,width:200,height:150},height=700;
const pen=(x,y,x2=x,y2=y)=>({kind:'pen',width:2,points:[{x,y},{x:x2,y:y2}]});

test('ink within the frame does not trigger a zoom or move',()=>{
 const f=createAdaptiveFraming();f.reset(base,[]);
 assert.deepEqual(f.update(base,[pen(110,110,280,240)],height),base);
});
test('live annotation grows the crossed edges only and never shrinks on erase',()=>{
 const f=createAdaptiveFraming();f.reset(base,[]);
 const grown=f.update(base,[pen(180,180,320,280)],height);
 assert.deepEqual(grown,{x:100,y:100,width:233,height:193});
 assert.deepEqual(f.update(base,[pen(180,180,335,285)],height),{x:100,y:100,width:248,height:193});
 assert.deepEqual(f.update(base,[],height),{x:100,y:100,width:248,height:193});
});
test('preexisting offscreen annotations do not expand a newly presented page',()=>{
 const f=createAdaptiveFraming(),old=pen(800,500);f.reset(base,[old]);
 assert.deepEqual(f.update(base,[old,pen(120,120)],height),base);
 assert.deepEqual(f.update(base,[old,pen(120,120),pen(80,80)],height),{x:67,y:67,width:233,height:183});
});
test('deliberate reframing resets expansion; disabled and full-page views stay fixed',()=>{
 const f=createAdaptiveFraming();f.reset(base,[]);const outside=pen(350,350);
 f.update(base,[outside],height);
 const next={x:20,y:30,width:100,height:100};
 assert.deepEqual(f.update(next,[outside],height),next);
 assert.deepEqual(f.update(next,[outside,pen(700,600)],height,{enabled:false}),next);
 assert.equal(f.update(null,[outside],height),null);
});
test('page boundaries clamp expansion; text boxes and thick strokes are included',()=>{
 const stroke=pen(0,0,1000,700);
 assert.deepEqual(expandForAnnotation(base,annotationBounds(stroke),height),{x:0,y:0,width:1000,height:700});
 assert.deepEqual(annotationBounds({kind:'text',width:1,points:[{x:250,y:200},{x:340,y:300}]}),{x:249.5,y:199.5,width:91,height:101});
 assert.deepEqual(annotationBounds({kind:'pen',width:20,points:[{x:50,y:50}]}),{x:40,y:40,width:20,height:20});
 assert.deepEqual(expandForAnnotation(base,{x:1200,y:300,width:10,height:10},height),base);
});
