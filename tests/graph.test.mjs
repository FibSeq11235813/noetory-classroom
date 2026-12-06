import {test} from "node:test";
import assert from "node:assert/strict";
import {compileExpression} from "../public/expressions.mjs";
import {graphTableCsv,sampleGraphTable} from "../public/graph-table.mjs";
test("arithmetic precedence, powers, implicit multiplication, and parameters",()=>{
  for(const [input,x,want] of [["-x^2",3,-9],["2^-2",0,.25],["2^3^2",0,512],["2x+1",4,9],["(x+1)(x-1)",3,8],["y=a*x^2+b",2,13],["ax+b",2,7]]){
    assert.equal(compileExpression(input).evaluate(x,{a:3,b:1}),want,input);
  }
});
test("domain gaps remain nonfinite instead of becoming points",()=>{
  assert.equal(compileExpression("1/x").evaluate(0),Infinity);
  assert(Number.isNaN(compileExpression("sqrt(x)").evaluate(-1)));
  assert.equal(compileExpression("sin(pi/2)").evaluate(0),1);
  assert.deepEqual(compileExpression("a*x^2+b").variables,["a","b"]);
});
test("invalid and executable expressions are rejected",()=>{
  for(const source of ["x;alert(1)","window.location","constructor(x)","sin x","x^","(x+1","x=1","x**2"]){
    assert.throws(()=>compileExpression(source),undefined,source);
  }
});

test('vertical graph equations accept constants and parameters and reject x on the right',async()=>{
  const {compileGraphEquation}=await import('../public/graph-intersections.mjs');
  assert.equal(compileGraphEquation('x = 4').vertical,true);
  assert.equal(compileGraphEquation('x=a+2').fn.evaluate(0,{a:3}),5);
  assert.throws(()=>compileGraphEquation('x=2x'),/constant or parameter/);
  assert.throws(()=>compileGraphEquation('x=y=2'),/single equation/);
  assert.equal(compileGraphEquation('y=2x').vertical,false);
});

test('hover finds crossings, tangencies and vertical intersections without marking poles or coincident curves',async()=>{
  const {nearestGraphIntersection:near}=await import('../public/graph-intersections.mjs');
  const curve=evaluate=>({evaluate});
  const check=(rows,at,expected)=>{
    const result=near(rows,at,40,14);
    assert.ok(result&&Math.hypot(result.x-expected.x,result.y-expected.y)<.0001);
  };
  check([curve(x=>x),curve(x=>2-x)],{x:1.04,y:1.05},{x:1,y:1});
  check([curve(x=>(x-.123)**2),curve(()=>0)],{x:.15,y:.1},{x:.123,y:0});
  check([{x:4},curve(x=>2*x)],{x:4.1,y:8.1},{x:4,y:8});
  assert.equal(near([curve(x=>1/(x-.03)),curve(()=>0)],{x:0,y:0},40,14),null);
  assert.equal(near([curve(x=>x),curve(x=>x)],{x:0,y:0},40,14),null);
  assert.equal(near([{x:4},{x:4}],{x:4,y:0},40,14),null);
});

test('finds a tangent intersection halfway between equally close samples',async()=>{
  const {nearestGraphIntersection}=await import('../public/graph-intersections.mjs');
  const tangentX=0.03125;
  const result=nearestGraphIntersection(
    [{evaluate:x=>(x-tangentX)**2},{evaluate:()=>0}],{x:0,y:0},16,12);
  assert.ok(result);
  assert.ok(Math.abs(result.x-tangentX)<1e-6);
  assert.ok(Math.abs(result.y)<1e-12);
});

test('table samples each expression with the current parameters and preserves undefined values',()=>{
  const quadratic=compileExpression("a*x^2");
  const reciprocal=compileExpression("1/x");
  const values=sampleGraphTable([x=>quadratic.evaluate(x,{a:3}),x=>reciprocal.evaluate(x)],-1,.5);
  assert.equal(values.length,7);
  assert.deepEqual(values.slice(0,4),[[-1,3,-1],[-.5,.75,-2],[0,0,Infinity],[.5,.75,2]]);
});

test('table rejects empty ranges, overflow, and steps too small for the starting coordinate',()=>{
  for(const [start,step] of [[NaN,1],[0,0],[0,-1],[0,Infinity],[1e308,1e308],[1e16,.1]]){
    assert.equal(sampleGraphTable([],start,step),null);
  }
});

test('CSV exports parameter labels and full numeric values with blank cells for undefined results',()=>{
  const functions=[{expression:"y=a*x+b",parameters:{a:2,b:-1}},{expression:"1/x"}];
  assert.equal(
    graphTableCsv(functions,[[0,-1,Infinity],[3,5,1/3]]),
    'x,"f(x): y=a*x+b (a=2, b=-1)","f(x): 1/x"\r\n0,-1,\r\n3,5,0.3333333333333333\r\n'
  );
  assert.equal(graphTableCsv([{expression:'-x\n+"quoted"'}],[]),'x,"f(x): -x +""quoted"""\r\n');
});
