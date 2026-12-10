"use strict";
const $=id=>document.getElementById(id);
if(location.protocol==="file:"){$("home").hidden=true;$("local-name").hidden=false;}
const denominations=[1,10,100,1000,10000];
const keys=["variable",...denominations];
const worktableKeys=["variable",1,5,10,25,50,100,1000];
const sideNames=["left","right"];
const puzzles=[
  {value:5,left:{variable:2,1:5},right:{10:1,1:5}},
  {value:5,left:{variable:3,10:1},right:{variable:1,10:2}},
  {value:6,left:{variable:4,1:1},right:{10:2,1:5}}
];
const maxTotal=10000;
let pans,mode="guided",symbol="x",value,history=[],groups=[],drag=null;
const count=(pan,key)=>pan[key]||0;
const constant=pan=>denominations.reduce((total,key)=>total+key*count(pan,key),0);
const mass=pan=>count(pan,"variable")*value+constant(pan);
function expression(pan){
  const coeff=count(pan,"variable"),total=constant(pan);
  const variable=coeff===0?"":coeff===1?symbol:coeff+symbol;
  return variable&&total?variable+" + "+total:variable||String(total);
}
function weightsFor(total){
  const weights={};
  for(const denomination of [...denominations].reverse()){
    weights[denomination]=Math.floor(total/denomination);
    total%=denomination;
  }
  return weights;
}
function change(state,regroup=true){
  history.push({pans,symbol,value});
  if(history.length>50)history.shift();
  pans=regroup?state.map(pan=>({variable:count(pan,"variable"),...weightsFor(constant(pan))})):state;
}
function makeBlock(side,key,source,quantity){
  const button=document.createElement("button");
  button.type="button";button.className="block"+(key==="variable"?" variable":"");
  button.dataset.side=side;button.dataset.key=key;button.dataset.source=source;
  const label=key==="variable"?symbol:key;
  button.textContent=label;
  button.dataset.size=key;
  if(quantity>1){
    const badge=document.createElement("small");badge.textContent="×"+quantity;button.append(badge);
  }
  button.setAttribute("aria-label",(source==="table"?"Add ":"Remove ")+label+(source==="table"?" to ":" from ")+sideNames[side]+" pan"+(quantity>1?" ("+quantity+" blocks)":""));
  return button;
}
function renderWeights(){
  sideNames.forEach((side,i)=>$(side+"-weights").replaceChildren(...worktableKeys.map(key=>makeBlock(i,key,"table",1))));
}
function renderGroups(){
  const panel=$("grouping");panel.hidden=!groups.length;
  panel.replaceChildren(...groups.flatMap(group=>{
    const label=document.createElement("span");label.textContent=group.label;
    return [label,...group.items.map(text=>{
      const item=document.createElement("span");item.className="group";item.textContent=text;return item;
    })];
  }));
}
function positionBeam(angle){
  const machine=$("machine"),radians=angle*Math.PI/180,arm=machine.clientWidth*.27;
  machine.style.setProperty("--tilt",angle+"deg");
  for(const [index,side] of sideNames.entries()){
    const sign=index===0?-1:1;
    machine.style.setProperty("--"+side+"-x",sign*arm*(Math.cos(radians)-1)+"px");
    machine.style.setProperty("--"+side+"-y",sign*arm*Math.sin(radians)+"px");
  }
}
function tilt(){
  const difference=mass(pans[1])-mass(pans[0]);
  positionBeam(difference===0?0:Math.sign(difference)*Math.min(14,4+Math.log2(Math.abs(difference)+1)*2));
}
function render(message){
  const active=document.activeElement?.dataset;
  const balanced=mass(pans[0])===mass(pans[1]);
  $("lab").toggleAttribute("data-unbalanced",!balanced);
  $("relation").textContent=$("neon").textContent=balanced?"=":"≠";
  $("relation").setAttribute("aria-label",balanced?"equals":"does not equal");
  const text=pans.map(expression);
  $("left-expression").textContent=text[0];$("right-expression").textContent=text[1];
  sideNames.forEach((side,i)=>{
    const stack=$(side+"-stack");
    stack.replaceChildren(...keys.filter(key=>count(pans[i],key)>0).map(key=>{
      const column=document.createElement("div");
      column.className="block-pile";
      const quantity=count(pans[i],key),visible=Math.min(quantity,12);
      for(let j=0;j<visible;j++)column.append(makeBlock(i,key,"pan",j===visible-1?quantity-visible+1:1));
      if(key!=="variable"&&key>1){
        const exchange=document.createElement("button");exchange.type="button";exchange.className="exchange";
        exchange.textContent="Split "+key;exchange.onclick=()=>splitWeight(i,key);column.append(exchange);
      }
      return column;
    }));
    if(active?.source==="pan"&&Number(active.side)===i){
      (Array.from(stack.querySelectorAll("[data-source]")).find(button=>button.dataset.key===active.key)||$(side+"-weights").firstChild)?.focus({preventScroll:true});
    }
  });
  tilt();
  $("undo").disabled=!history.length;
  if(mode==="open"){$("variable").value=symbol;$("variable-value").value=value;}
  const isolated=pans.some((pan,i)=>count(pan,"variable")===1&&constant(pan)===0&&count(pans[1-i],"variable")===0);
  if(mode==="guided"&&balanced&&isolated)message=(message?message+" ":"")+"Solved. "+symbol+" = "+value+".";
  $("status").textContent=message??(balanced?"The pans balance.":(mass(pans[0])>mass(pans[1])?"Left":"Right")+" pan is heavier.");
  renderGroups();
}
function reset(){
  const puzzle=puzzles[Number($("puzzle").value)];
  if(mode==="guided"){
    pans=[{...puzzle.left},{...puzzle.right}];symbol="x";value=puzzle.value;
  }else{pans=[{},{}];symbol="x";value=5;}
  history=[];groups=[];
  renderWeights();render("Drag or tap a block to add or remove it. Ten number blocks trade up automatically. The worktable’s 5, 25, and 50 buttons add their base-ten pieces. Use Split to break a block down.");
}
function setMode(next){
  if(mode===next)return;
  mode=next;
  $("guided").setAttribute("aria-pressed",String(next==="guided"));
  $("open").setAttribute("aria-pressed",String(next==="open"));
  $("puzzle-setup").hidden=next!=="guided";
  $("open-setup").hidden=next!=="open";
  reset();
}
function editBlock(source,side,key,destination){
  const next=pans.map(pan=>({...pan}));
  if(source==="pan"){
    if(destination===side||count(next[side],key)<1)return;
    next[side][key]--;
  }
  if(destination!==null){
    if(key==="variable")next[destination].variable=count(next[destination],key)+1;
    else for(const [unit,quantity] of Object.entries(weightsFor(Number(key)))){
      next[destination][unit]=count(next[destination],unit)+quantity;
    }
    if(constant(next[destination])>maxTotal||count(next[destination],"variable")>maxTotal){
      $("status").textContent="That pan is full. Remove some blocks first.";return;
    }
  }
  const carried=destination!==null&&key!=="variable"&&denominations.some(unit=>count(next[destination],unit)>=10);
  change(next,carried);groups=[];
  render(carried?"Traded ten smaller blocks for the next place value.":undefined);
}
function splitWeight(side,key){
  const next=pans.map(pan=>({...pan}));
  if(!count(next[side],key))return;
  next[side][key]--;
  next[side][key/10]=count(next[side],key/10)+10;
  change(next,false);groups=[];
  render("Exchanged "+key+" for ten "+(key/10)+" blocks with the same total.");
}
function applyOperation(divide){
  const factor=$("factor").valueAsNumber,target=$("target").value;
  if(!Number.isInteger(factor)||factor<2||factor>10){$("status").textContent="Choose a whole-number factor from 2 to 10.";return;}
  const targets=target==="both"?[0,1]:[Number(target)];
  const next=pans.map(pan=>({...pan})),visual=[];
  for(const side of targets){
    const pan=pans[side],variable=count(pan,"variable"),total=constant(pan);
    if(divide&&(variable%factor||total%factor)){
      $("status").textContent="The "+sideNames[side]+" pan can’t split into "+factor+" groups of whole blocks. Try a different factor.";return;
    }
    if(!divide&&(variable*factor>maxTotal||total*factor>maxTotal)){
      $("status").textContent="That result would overload the "+sideNames[side]+" pan.";return;
    }
    if(divide)next[side]={variable:variable/factor,...weightsFor(total/factor)};
    else next[side]=Object.fromEntries(keys.map(key=>[key,count(pan,key)*factor]));
    const groupValue=expression(divide?next[side]:pan);
    visual.push({label:sideNames[side]+" pan · "+(divide?"each group":"copies")+":",items:Array(factor).fill(groupValue)});
  }
  change(next);groups=visual;
  render((divide?"Divided":"Multiplied")+" "+(target==="both"?"both pans":"the "+sideNames[Number(target)]+" pan")+" by "+factor+".");
}
function changeVariable(){
  const nextSymbol=$("variable").value.trim().toLowerCase(),nextValue=$("variable-value").valueAsNumber;
  if(!/^[a-z]$/.test(nextSymbol)||!Number.isInteger(nextValue)||nextValue<0||nextValue>100){
    $("status").textContent="Use one letter and a whole number from 0 to 100.";return;
  }
  if(nextSymbol===symbol&&nextValue===value)return;
  change(pans);symbol=nextSymbol;value=nextValue;groups=[];renderWeights();render();
}
$("guided").onclick=()=>setMode("guided");$("open").onclick=()=>setMode("open");
$("puzzle").onchange=reset;$("reset").onclick=reset;
$("variable").onchange=$("variable-value").onchange=changeVariable;
$("clear").onclick=()=>{change([{},{}]);groups=[];render("Both pans are empty.");};
$("identity").onclick=()=>{
  change([{variable:2,1:6},{variable:2,1:6}]);groups=[];render("Both pans have 2 "+symbol+" blocks and 6 units. Try changing the variable’s value.");
};
$("multiply").onclick=()=>applyOperation(false);$("divide").onclick=()=>applyOperation(true);
$("undo").onclick=()=>{
  if(!history.length)return;
  const state=history.pop(),renamed=symbol!==state.symbol;
  ({pans,symbol,value}=state);groups=[];if(renamed)renderWeights();render("Last move undone.");
};
const lab=$("lab");
let ignoreClickUntil=0;
lab.addEventListener("click",event=>{
  const block=event.target.closest("[data-source]");
  if(!block||performance.now()<ignoreClickUntil&&event.detail>0)return;
  const {source,side,key}=block.dataset;
  editBlock(source,Number(side),key,source==="table"?Number(side):null);
});
lab.addEventListener("pointerdown",event=>{
  const block=event.target.closest("[data-source]");
  if(!block||!event.isPrimary||event.button!==0||drag)return;
  drag={block,id:event.pointerId,x:event.clientX,y:event.clientY,preview:null,zone:null};
  block.setPointerCapture(event.pointerId);
});
function dropZone(event){
  return document.elementFromPoint(event.clientX,event.clientY)?.closest("[data-pan],[data-table]")??null;
}
lab.addEventListener("pointermove",event=>{
  if(drag?.id!==event.pointerId)return;
  if(!drag.preview){
    if(Math.hypot(event.clientX-drag.x,event.clientY-drag.y)<7)return;
    const preview=document.createElement("span");preview.className=drag.block.className+" drag-preview";
    preview.textContent=drag.block.dataset.key==="variable"?symbol:drag.block.dataset.key;preview.setAttribute("aria-hidden","true");
    document.body.append(preview);drag.preview=preview;
  }
  drag.preview.style.left=event.clientX+"px";drag.preview.style.top=event.clientY+"px";
  drag.zone?.removeAttribute("data-drop-active");
  drag.zone=dropZone(event);drag.zone?.setAttribute("data-drop-active","");
});
function finishDrag(event){
  if(drag?.id!==event.pointerId)return;
  const {block,preview,zone}=drag;drag=null;
  if(!preview)return;
  preview.remove();zone?.removeAttribute("data-drop-active");ignoreClickUntil=performance.now()+350;
  if(event.type!=="pointerup")return;
  const destination=dropZone(event);
  const {source,side,key}=block.dataset;
  if(destination?.dataset.pan!==undefined)editBlock(source,Number(side),key,Number(destination.dataset.pan));
  else if(destination?.dataset.table!==undefined&&source==="pan")editBlock(source,Number(side),key,null);
}
for(const type of ["pointerup","pointercancel","lostpointercapture"])lab.addEventListener(type,finishDrag);
new ResizeObserver(tilt).observe($("machine"));
reset();
