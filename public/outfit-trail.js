"use strict";
const $=id=>document.getElementById(id);
if(location.protocol==="file:"){
  $("classroom-home").hidden=true;
  $("classroom-name").hidden=false;
}
const colors={Red:"#bb5044",Blue:"#416d9d",Green:"#4f7d56",Yellow:"#e3bb55"};
const closet={Shirt:["Red","Blue","Green"],Pants:["Red","Blue"],Tie:["Red","Green","Yellow"]};
const kinds=Object.keys(closet);
const garmentLabels=["Shirts","Pants","Ties"];
$("wardrobe-summary").innerHTML=kinds.map((kind,i)=>
  `<li><strong>${garmentLabels[i]}</strong> ${closet[kind].join(", ")}</li>`).join("");
const outfits=closet.Shirt.flatMap(shirt=>closet.Pants.flatMap(pants=>
  closet.Tie.filter(tie=>new Set([shirt,pants,tie]).size===3).map(tie=>[shirt,pants,tie])));
const byShirt=closet.Shirt.map(shirt=>outfits.filter(outfit=>outfit[0]===shirt));
const dot=color=>`<span class="dot" style="--dye:${colors[color]}" aria-hidden="true"></span>`;
const stages=["build","count","predict"];
const progress=[...document.querySelectorAll(".progress li")];
const found=new Set();
const form=$("closet");
$("garment-choices").innerHTML=kinds.map(kind=>`<fieldset><legend>${kind}</legend><div class="choices">${closet[kind].map(color=>
  `<label class="choice"><input type="radio" name="${kind}" value="${color}">${dot(color)}${color}</label>`).join("")}</div></fieldset>`).join("");
function selection(){const data=new FormData(form);return kinds.map(kind=>data.get(kind));}
function feedback(id,message,error=false){const node=$(id);node.textContent=message;node.classList.toggle("error",error);}
function displayOutfit(){
  const selected=selection();
  kinds.forEach((kind,i)=>{
    $("figure-"+kind.toLowerCase()).style.setProperty("--dye",colors[selected[i]]||"#fff");
  });
  $("outfit-summary").innerHTML=kinds.map((kind,i)=>
    `<li><strong>${kind}</strong> ${selected[i]||"Unselected"}</li>`).join("");
  for(const label of form.querySelectorAll(".conflict"))label.classList.remove("conflict");
}
form.onchange=()=>{displayOutfit();feedback("build-feedback","");};
form.onsubmit=event=>{
  event.preventDefault();
  const selected=selection();
  displayOutfit();
  if(selected.includes(null)){feedback("build-feedback","Pick one piece from each row first.",true);return;}
  if(new Set(selected).size!==3){
    for(const input of form.querySelectorAll("input:checked")){
      if(selected.filter(color=>color===input.value).length>1)input.closest("label").classList.add("conflict");
    }
    feedback("build-feedback","Two or more pieces share a color. Change one of the highlighted choices.",true);return;
  }
  const key=selected.join("/");
  if(found.has(key)){feedback("build-feedback","You’ve already found this outfit. Try changing one piece.",true);return;}
  found.add(key);
  $("found-heading").textContent=found.size>=3?`Outfits found · ${found.size}`:`Outfits found · ${found.size} of 3`;
  const item=document.createElement("li");
  item.textContent=selected.map((color,i)=>color+" "+kinds[i].toLowerCase()).join(" · ");
  $("found").append(item);
  $("to-count").disabled=found.size<3;
  feedback("build-feedback",found.size>=3?"You can now count all the outfits in the tree.":"That works. Find another outfit.");
};
function show(stage){
  stages.forEach((id,i)=>{
    $(id).hidden=id!==stage;
    if(id===stage)progress[i].setAttribute("aria-current","step");
    else progress[i].removeAttribute("aria-current");
  });
  $(stage+"-heading").focus();
}
$("to-count").onclick=()=>{
  $("branches").innerHTML=closet.Shirt.map((shirt,i)=>`<section class="panel branch"><h3>${dot(shirt)}${shirt} shirt</h3>${
    closet.Pants.map(pants=>{
      const ties=byShirt[i].filter(outfit=>outfit[1]===pants);
      return `<details class="branch-path" ${ties.some(outfit=>found.has(outfit.join("/")))?"open":""}><summary>${pants} pants</summary>${
        ties.length?ties.map(outfit=>`<p>${outfit[2]} tie${found.has(outfit.join("/"))?" · Found":""}</p>`).join(""):"<p>Same color as the shirt. This branch gives zero outfits.</p>"
      }</details>`;
    }).join("")}<label>Branch total <input name="branch-${i}" aria-label="${shirt} shirt branch total" type="number" min="0" max="18" required></label></section>`).join("");
  show("count");
};
$("count-form").oninput=()=>{$("to-predict").disabled=true;feedback("count-feedback","");};
$("count-form").onsubmit=event=>{
  event.preventDefault();
  const formData=new FormData(event.currentTarget);
  const firstWrong=byShirt.findIndex((outfits,i)=>Number(formData.get("branch-"+i))!==outfits.length);
  $("to-predict").disabled=firstWrong!==-1;
  if(firstWrong!==-1){feedback("count-feedback",`Recheck the ${closet.Shirt[firstWrong].toLowerCase()} shirt. Add the ties from both pants branches.`,true);return;}
  feedback("count-feedback",`${byShirt.map(branch=>branch.length).join(" + ")} = ${outfits.length} valid outfits. Each outfit belongs to exactly one shirt branch.`);
};
const rules=["outfit","shirt"];
for(const id of rules){
  document.querySelector(`[data-answers="${id}"]`).innerHTML=["2/7","3/7","1/3","1/2"].map(value=>
    `<label class="answer"><input type="radio" name="${id}" value="${value}" required>${value}</label>`).join("");
}
$("to-predict").onclick=()=>show("predict");
$("predict-form").onsubmit=event=>{
  event.preventDefault();
  const answers=new FormData(event.currentTarget);
  const correctOutfit=answers.get("outfit")==="3/7",correctShirt=answers.get("shirt")==="1/3";
  if(!correctOutfit||!correctShirt){
    feedback("predict-feedback",!correctOutfit?"For the first rule, compare green-shirt outfits with all valid outfits.":"For the second rule, the shirt is decided before the pants or tie. How many equally likely shirts are there?",true);
    return;
  }
  feedback("predict-feedback","Exactly. Three of seven outfits use green. One of three shirts is green.");
  for(const input of event.currentTarget.querySelectorAll("input,button"))input.disabled=true;
  $("simulation").hidden=false;
  renderSamples();
};
let trials=0,green=[0,0];
const sample=values=>values[Math.floor(Math.random()*values.length)];
function renderSamples(){
  $("sample-results").innerHTML=["Outfit first","Shirt first"].map((rule,i)=>`<div class="panel"><h3>${rule}</h3>
    <meter class="meter" min="0" max="1" value="${trials?green[i]/trials:0}" aria-label="${rule} green shirt frequency"></meter>
    <p class="sample-count">${trials?`${green[i]} / ${trials} green shirts · ${(100*green[i]/trials).toFixed(1)}%`:"Ready to sample"}</p></div>`).join("");
  $("clear-sample").disabled=!trials;
}
$("sample").onclick=()=>{
  for(let i=0;i<100;i++){
    if(sample(outfits)[0]==="Green")green[0]++;
    if(sample(sample(byShirt))[0]==="Green")green[1]++;
  }
  trials+=100;renderSamples();
};
$("clear-sample").onclick=()=>{trials=0;green=[0,0];renderSamples();};
$("restart").onclick=()=>{
  form.reset();$("count-form").reset();$("predict-form").reset();
  for(const input of $("predict-form").querySelectorAll("input,button"))input.disabled=false;
  found.clear();$("found").replaceChildren();$("found-heading").textContent="Outfits found · 0 of 3";
  for(const id of ["build-feedback","count-feedback","predict-feedback"])feedback(id,"");
  for(const id of ["to-count","to-predict"])$(id).disabled=true;
  for(const hint of document.querySelectorAll(".hint"))hint.open=false;
  trials=0;green=[0,0];$("simulation").hidden=true;displayOutfit();show("build");
};
displayOutfit();
