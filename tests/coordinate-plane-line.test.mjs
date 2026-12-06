import {test} from 'node:test';
import assert from 'node:assert/strict';
import {planeCoordinates,planeDefaults,planeLineEnds,refreshPlaneLines,resizePlane,planeHandles} from '../public/coordinate-plane.mjs';
import {moveObject,scaleObject} from '../public/object-selection.mjs';

const plane={kind:'coordinatePlane',geometryId:'plane',points:[{x:50,y:50},{x:0,y:0},{x:100,y:100}],plane:planeDefaults};
const first={kind:'point',geometryId:'a',points:[{x:20,y:30}]};
const second={kind:'point',geometryId:'b',points:[{x:60,y:30}]};
const line={kind:'line',arrows:'both',points:planeLineEnds(plane,first.points[0],second.points[0]),
 planeLine:{planeId:'plane',pointIds:['a','b']}};
const marks=[plane,first,second,line];

test('line clips across the plane then continues past both edges without ending on the plotted points',()=>{
 assert.deepEqual(line.points,[{x:-7,y:30},{x:107,y:30}]);
 assert.deepEqual(planeLineEnds(plane,{x:50,y:85},{x:50,y:30}),[{x:50,y:107},{x:50,y:-7}]);
 assert.equal(planeLineEnds(plane,first.points[0],first.points[0]),null);
 const diagonal=planeLineEnds(plane,{x:20,y:40},{x:40,y:60});
 assert.ok(diagonal[0].x<0&&diagonal[1].y>100);
 assert.ok(diagonal.every(p=>Math.abs(p.y-p.x-20)<1e-8));
});

test('plane moves and uniform resizes carry both plotted points and recompute the arrow tips',()=>{
 const moved=refreshPlaneLines(marks,[moveObject(plane,20,30),first,second,line]);
 assert.deepEqual(moved[1].points,[{x:40,y:60}]);
 assert.deepEqual(moved[2].points,[{x:80,y:60}]);
 assert.deepEqual(moved[3].points,[{x:13,y:60},{x:127,y:60}]);
 const resized=refreshPlaneLines(marks,[scaleObject(plane,plane.points[1],.5),first,second,line]);
 assert.deepEqual(resized[1].points,[{x:10,y:15}]);
 assert.deepEqual(resized[3].points,[{x:-7,y:15},{x:57,y:15}]);
});

test('axis-end resizing clips the line while leaving its through-points fixed',()=>{
 const right=planeHandles(plane)[1];
 const resized=refreshPlaneLines(marks,[resizePlane(plane,right,-30),first,second,line]);
 assert.equal(resized[1],first);
 assert.equal(resized[2],second);
 assert.deepEqual(resized[3].points,[{x:-7,y:30},{x:77,y:30}]);
 const detached=refreshPlaneLines(marks,[plane,first,line]);
 assert.equal(detached[2].planeLine,undefined);
});

test('changing tick spacing preserves linked coordinates on each axis and leaves unlinked marks in place',()=>{
 const changed={...plane,plane:{...plane.plane,xSpacing:5,ySpacing:20}};
 const unlinked={kind:'point',points:[{x:50,y:25}]};
 const updated=refreshPlaneLines([...marks,unlinked],[changed,first,second,line,unlinked]);
 for(const [index,original] of [[1,first],[2,second]]){
  assert.deepEqual(planeCoordinates(changed,updated[index].points[0]),planeCoordinates(plane,original.points[0]));
 }
 assert.deepEqual(updated[1].points,[{x:35,y:10}]);
 assert.deepEqual(updated[2].points,[{x:55,y:10}]);
 assert.deepEqual(updated[3].points,[{x:-7,y:10},{x:107,y:10}]);
 assert.equal(updated[4],unlinked);
});
