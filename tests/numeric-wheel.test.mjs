import {test} from "node:test";
import assert from "node:assert/strict";
import {installNumericWheel} from "../public/numeric-wheel.mjs";

function setup({value,step,min="",max="",disabled=false}){
  const root=new EventTarget(),field=new EventTarget(),changes=[];
  Object.assign(field,{value:String(value),step,min,max,matches:selector=>selector.includes("input")||disabled});
  Object.defineProperty(field,"valueAsNumber",{get:()=>field.value===""?NaN:Number(field.value)});
  for(const type of ["input","change"])field.addEventListener(type,event=>changes.push([type,field.valueAsNumber,event.bubbles]));
  installNumericWheel(root);
  const scroll=(deltaY,modifiers={})=>{
    const event=new Event("wheel",{cancelable:true});
    Object.defineProperties(event,{target:{value:field},deltaY:{value:deltaY},deltaX:{value:0}});
    Object.assign(event,modifiers);
    root.dispatchEvent(event);
    return event.defaultPrevented;
  };
  return {field,changes,scroll};
}

test("hover wheel adjustments use the active precision, clamp, and emit normal field events",()=>{
  const {field,changes,scroll}=setup({value:.5,step:".1",min:".1",max:".6"});
  assert.equal(scroll(-120),true);
  assert.equal(scroll(-120),true);
  assert.deepEqual(changes,[["input",.6,true],["change",.6,true]]);
  field.max="100";
  for(const [step,expected] of [["1",1.6],[".5",2.1],[".25",2.35]]){
    field.step=step;
    scroll(-120);
    assert.equal(field.valueAsNumber,expected);
  }
  scroll(120);
  assert.equal(field.valueAsNumber,2.1);
});

test("disabled settings and browser zoom gestures are left alone",()=>{
  const available=setup({value:10,step:"1"});
  assert.equal(available.scroll(-1,{ctrlKey:true}),false);
  assert.equal(available.scroll(-1,{metaKey:true}),false);
  assert.deepEqual(available.changes,[]);
  const disabled=setup({value:10,step:"1",disabled:true});
  assert.equal(disabled.scroll(-1),false);
  assert.deepEqual(disabled.changes,[]);
});
