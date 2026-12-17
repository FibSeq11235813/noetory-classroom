import {test} from "node:test";
import assert from "node:assert/strict";
import {normalizePageGuides,normalizeGuideSpacing,paintPageGuides} from "../public/page-guides.mjs";

test("live guides are aligned across tiles and clipped to the PDF page",()=>{
  const points=[];
  const context={
    save(){},restore(){},beginPath(){},stroke(){},
    moveTo:(x,y)=>points.push([x,y]),lineTo:(x,y)=>points.push([x,y])
  };
  const tile={x:960,y:38,width:100,height:62};
  paintPageGuides(context,normalizePageGuides("blank"),81,tile,1,2.5);
  assert.deepEqual(points,[]);
  paintPageGuides(context,"ruled",81,tile,1,2.5);
  assert.deepEqual(points,[[960,50],[1000,50],[960,75],[1000,75]]);
  points.length=0;
  paintPageGuides(context,"grid",81,tile,1,2.5);
  assert.deepEqual(points,[[960,50],[1000,50],[960,75],[1000,75],[975,38],[975,81]]);
});

test("custom guide spacing is shared across axes and strong variants",()=>{
  const points=[];
  const context={save(){},restore(){},beginPath(){},stroke(){},
    moveTo:(x,y)=>points.push([x,y]),lineTo:(x,y)=>points.push([x,y])};
  const tile={x:31,y:33,width:62,height:60};
  paintPageGuides(context,normalizePageGuides("grid-strong"),100,tile,1,4);
  assert.deepEqual(points,[[31,40],[93,40],[31,80],[93,80],[40,33],[40,93],[80,33],[80,93]]);
  assert.equal(context.strokeStyle,"rgba(46,111,175,.58)");
});

test("guide spacing defaults to 0.7 percent and rounds to tenths",()=>{
  assert.equal(normalizeGuideSpacing(),0.7);
  assert.equal(normalizeGuideSpacing(0.84),0.8);
  assert.equal(normalizeGuideSpacing(0.86),0.9);
});

test("signed offsets keep grid lines aligned across tiles and shift ruled lines vertically",()=>{
  const points=[];
  const context={save(){},restore(){},beginPath(){},stroke(){},
    moveTo:(x,y)=>points.push([x,y]),lineTo:(x,y)=>points.push([x,y])};
  const offset={x:-.2,y:.3};
  paintPageGuides(context,"grid",30,{x:5,y:7,width:14,height:15},1,1,offset);
  assert.deepEqual(points,[[5,13],[19,13],[8,7],[8,22],[18,7],[18,22]]);
  points.length=0;
  paintPageGuides(context,"ruled",30,{x:5,y:7,width:14,height:15},1,1,offset);
  assert.deepEqual(points,[[5,13],[19,13]]);
});
