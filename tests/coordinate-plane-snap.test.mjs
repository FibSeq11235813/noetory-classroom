import {test} from 'node:test';
import assert from 'node:assert/strict';
import {planeCoordinates,planeDefaults,validCoordinatePlane} from '../public/coordinate-plane.mjs';
import {snapGeometry} from '../public/geometry-snap.mjs';
import {moveObject,scaleObject} from '../public/object-selection.mjs';

const plane={kind:'coordinatePlane',color:'#174a87',
 points:[{x:100,y:200},{x:53,y:153},{x:157,y:239}],
 plane:{...planeDefaults,xSpacing:20,ySpacing:12}};
const lattice=(at,marks,tolerance=12)=>snapGeometry(at,marks,tolerance,{lattice:true});

test('whole, half and quarter coordinates follow separate X and Y spacings',()=>{
 const at={x:114,y:191};
 assert.deepEqual(lattice(at,[plane]).point,{x:120,y:188});
 const half={...plane,plane:{...plane.plane,snapDivisions:2}};
 assert.deepEqual(lattice(at,[half]).point,{x:110,y:194});
 const quarter={...plane,plane:{...plane.plane,snapDivisions:4}};
 assert.deepEqual(lattice(at,[quarter]).point,{x:115,y:191});
 assert.equal(validCoordinatePlane(quarter),true);
 assert.equal(validCoordinatePlane({...quarter,plane:{...quarter.plane,snapDivisions:3}}),false);
});

test('snap respects the resized plane bounds, pointer tolerance and geometry fallback',()=>{
 const point={kind:'point',points:[{x:158,y:204}]};
 assert.equal(lattice({x:157,y:238},[plane],8).target,false);
 assert.deepEqual(lattice({x:158,y:204},[plane,point]).point,point.points[0]);
 assert.equal(lattice({x:114,y:191},[plane],2).target,false);
 assert.equal(snapGeometry({x:114,y:191},[plane],12).target,false);
 const moved=moveObject(scaleObject(plane,plane.points[0],.5),40,30);
 assert.deepEqual(lattice({x:151,y:224},[moved]).point,{x:150,y:224});
});

test('lattice wins over an existing off-grid point and old planes use full intervals',()=>{
 const {snapDivisions,...oldSettings}=plane.plane;
 const old={...plane,plane:oldSettings};
 const point={kind:'point',points:[{x:114,y:191}]};
 assert.equal(validCoordinatePlane(old),true);
 assert.deepEqual(lattice(point.points[0],[old,point]),{point:{x:120,y:188},target:true,kind:'lattice'});
});

test('plane coordinates respect different axis units, inverted y and fractional snaps',()=>{
 const scaled={...plane,plane:{...plane.plane,xStep:5,yStep:2,snapDivisions:4}};
 const point=lattice({x:114,y:191},[scaled]).point;
 assert.deepEqual(planeCoordinates(scaled,point),{x:3.75,y:1.5});
 assert.deepEqual(planeCoordinates(scaled,{x:80,y:212}),{x:-5,y:-2});
 assert.deepEqual(planeCoordinates(scaled,plane.points[0]),{x:0,y:0});
});
