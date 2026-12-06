import {test} from "node:test";
import assert from "node:assert/strict";
import {normalizePageGuides,paintPageGuides} from "../public/page-guides.mjs";

test("live guides are aligned across tiles and clipped to the PDF page",()=>{
  const points=[];
  const context={
    save(){},restore(){},beginPath(){},stroke(){},
    moveTo:(x,y)=>points.push([x,y]),lineTo:(x,y)=>points.push([x,y])
  };
  const tile={x:960,y:38,width:100,height:62};
  paintPageGuides(context,normalizePageGuides("blank"),81,tile,1);
  assert.deepEqual(points,[]);
  paintPageGuides(context,"ruled",81,tile,1);
  assert.deepEqual(points,[[960,50],[1000,50],[960,75],[1000,75]]);
  points.length=0;
  paintPageGuides(context,"grid",81,tile,1);
  assert.deepEqual(points,[[960,50],[1000,50],[960,75],[1000,75],[975,38],[975,81]]);
});
