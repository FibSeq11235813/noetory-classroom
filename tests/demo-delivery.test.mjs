import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {Script,createContext} from "node:vm";

const asset=name=>readFile(new URL("../public/"+name,import.meta.url),"utf8");

const awaitedCode=Object.fromEntries(await Promise.all(["equation-balance","outfit-trail"].map(async name=>[name,await asset(name+".js")])));

test("demo pages load packaged assets without inline executable code",async()=>{
  for(const name of ["equation-balance","outfit-trail"]){
    const html=await asset(name+".html");
    assert.match(html,new RegExp('<script src="'+name+'\\.js" defer>'));
    assert.match(html,new RegExp('<link rel="stylesheet" href="'+name+'\\.css">'));
    assert.doesNotThrow(()=>new Script(awaitedCode[name]));
  }
});

test("worktable shortcuts expand into individual place values and regroup without changing mass",()=>{
  const code=awaitedCode["equation-balance"].split('$("guided").onclick')[0];
  const element=()=>({textContent:"",hidden:false,children:[],dataset:{},style:{setProperty(){}},replaceChildren(...children){this.children=children;},
    append(node){this.children.push(node);},setAttribute(){},toggleAttribute(){}});
  const elements=new Map();
  const context=createContext({location:{protocol:"http:"},document:{getElementById(id){
    if(!elements.has(id))elements.set(id,element());
    return elements.get(id);
  },createElement:element}});
  new Script(code).runInContext(context);
  const run=source=>new Script(source).runInContext(context);
  run('pans=[{variable:3},{}]; value=5; editBlock("table",0,"25",0);');
  assert.equal(run("count(pans[0],1)"),5);
  assert.equal(run("count(pans[0],10)"),2);
  assert.equal(elements.get("left-stack").children[0].children.length,3);
  run('editBlock("table",0,"5",0);');
  assert.equal(run("count(pans[0],1)"),0);
  assert.equal(run("count(pans[0],10)"),3);
  run('editBlock("table",0,"50",0); editBlock("table",0,"25",0);');
  assert.equal(run("count(pans[0],100)"),1);
  assert.equal(run("constant(pans[0])"),105);
  run("splitWeight(0,100);");
  assert.equal(run("count(pans[0],10)"),10);
  assert.equal(run("constant(pans[0])"),105);
});
