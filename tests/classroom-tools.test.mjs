import {test} from 'node:test';
import assert from 'node:assert/strict';
import {snapGeometry} from '../public/geometry-snap.mjs';
import {alphabeticalNames,randomNumberSets} from '../public/random-tools.mjs';
import {parseRoster,eligibleNames,tallyInteractions} from '../public/participation.mjs';
import {buildTrees} from '../public/tree-diagram.mjs';
import {compassHandles} from '../public/compass-tool.mjs';
const p=(x,y)=>({x,y});
const line=(a,b)=>({kind:'line',points:[a,b]});
const circle=(x,y,r)=>({kind:'arc',points:[p(x,y)],radius:r,start:0,sweep:Math.PI*2});
test('intersection snaps take precedence over closer arbitrary points',()=>{
  const result=snapGeometry(p(52,49),[line(p(0,50),p(100,50)),line(p(50,0),p(50,100)),{kind:'point',points:[p(52,49)]}],10);
  assert.deepEqual(result,{point:p(50,50),target:true,kind:'intersection'});
});
test('line-circle and circle-circle intersections snap to mathematical coordinates',()=>{
  assert.deepEqual(snapGeometry(p(9,1),[circle(0,0,10),line(p(-20,0),p(20,0))],4).point,p(10,0));
  const r=snapGeometry(p(3,4.1),[circle(0,0,5),circle(6,0,5)],2);
  assert.equal(r.kind,'intersection');assert.ok(Math.abs(r.point.x-3)<1e-8&&Math.abs(r.point.y-4)<1e-8);
});
test('finite lines and partial arcs do not create imaginary intersections',()=>{
  const r=snapGeometry(p(10,10),[line(p(0,0),p(5,5)),line(p(0,10),p(20,10))],3);
  assert.notEqual(r.kind,'intersection');
});
test('alphabetical names have one distinct initial per requested letter, and vary',()=>{
  const a=alphabeticalNames(26,()=>0),b=alphabeticalNames(26,()=>.99);
  assert.equal(a.map(s=>s[0]).join(''),'ABCDEFGHIJKLMNOPQRSTUVWXYZ');assert.notDeepEqual(a,b);
  assert.throws(()=>alphabeticalNames(27));
});
test('number sets accept distinct ranges and types',()=>{
  const sets=randomNumberSets('2,2,8,even,true\n1,11,19,prime\n1,0.1,0.2,decimal',()=>.1);
  assert.equal(sets[0].length,2);assert.notEqual(sets[0][0],sets[0][1]);assert.ok(sets[0].every(n=>n%2===0));assert.ok([11,13,17,19].includes(sets[1][0]));assert.ok(sets[2][0]>=.1&&sets[2][0]<=.2);
});
test('participation rounds exclude absences and already-picked names, tally outcomes',()=>{
  assert.deepEqual(parseRoster('Abbie\nBrian, Abbie;Calvin'),['Abbie','Brian','Calvin']);
  const events=[{name:'Abbie',round:1,outcome:'Correct'},{name:'Brian',round:1,outcome:'Skipped'},{name:'Abbie',round:2,outcome:'No response'}];
  assert.deepEqual(eligibleNames(['Abbie','Brian','Calvin'],events,['Calvin'],1),[]);
  assert.deepEqual(eligibleNames(['Abbie','Brian','Calvin'],events,[],2),['Brian','Calvin']);
  assert.equal(tallyInteractions(events,'Abbie').interactions,2);assert.equal(tallyInteractions(events,'Brian').counts.Skipped,1);
});
test('tree outcome counts and repeat restrictions remain correct',()=>{
  assert.equal(buildTrees('Science: 2\nEnglish: 3\nMath: 4','pairs').total,26);
  assert.equal(buildTrees('Shirt: red, blue, green\nPants: red, blue, green\nTie: red, blue, green','stages',true).total,6);
});
test('compass no longer exposes the legacy radius arm',()=>{
  assert.deepEqual(Object.keys(compassHandles(p(100,100),50,0,1)),['pin','tip','rotate','barrel']);
});
