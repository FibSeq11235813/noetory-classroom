import {test} from "node:test";
import assert from "node:assert/strict";
import {compileExpression} from "../public/expressions.mjs";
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

test("standard-form lines use the existing graph and intersection paths",async()=>{
  const {compileGraphEquation,nearestGraphIntersection}=await import("../public/graph-intersections.mjs");
  for(const expression of ["3x+4y=3","3x+4y-3=0","3=3x+4y","3x+2y=3-2y","(3x+4y)/2=1.5"]){
    const {fn,vertical}=compileGraphEquation(expression);
    assert.equal(vertical,false,expression);
    assert.ok(fn.evaluate(1)===0,expression);
    assert.equal(fn.evaluate(-3),3,expression);
  }
  const vertical=compileGraphEquation("2x=8");
  assert.equal(vertical.vertical,true);
  assert.equal(vertical.fn.evaluate(0),4);
  const horizontal=compileGraphEquation("4y=8");
  assert.deepEqual(nearestGraphIntersection([{x:4},{evaluate:horizontal.fn.evaluate}],{x:4,y:2},40,14),{x:4,y:2});
  for(const expression of ["xy=3","x^2+y^2=1","x+y=x+y","2x+4y="]){
    assert.throws(()=>compileGraphEquation(expression),undefined,expression);
  }
});
