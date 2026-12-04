import {createAdaptiveFraming} from "./adaptive-frame.mjs";
import {mountParticipation} from "./participation.mjs";
import {createLiveViewport} from "./live-viewport.mjs";
import {capturePresentationTools,watchPresentationTools} from "./presentation-tools.mjs?sync=81";
import {TOOL_CATALOG,defaultToolPolicy,defaultStudentToolPolicy,studentToolPolicy} from "./tool-policy.mjs";
import {savedPageCount,clearPDFAnnotations,choosePDFMemory} from "./pdf-memory.mjs";
import {createClassTimer} from "./class-timer.mjs";
import {icon,iconButton} from "./ui-icons.mjs";
import {frameForPage,preferredSlideFrame,standardSlideFrame} from "./presentation-frame.mjs?sync=84";
import {createGraph} from "./graph.mjs";
import {createWhiteboard,loadPDF,bytesToBase64} from "./whiteboard.mjs?sync=89";
import {paintMark,loadMarkImages} from "./marks.mjs";
let sessionTools=defaultStudentToolPolicy();
const $=id=>document.getElementById(id);
const state={room:null,role:null,token:null,name:"",participant:null,pdf:null,page:1,render:0,
  current:null,slides:[],boardVersion:0,sessionVersion:0,workDirty:false,workRevision:0};

const store={
  get(key,fallback=null){try{return JSON.parse(localStorage.getItem(key))??fallback;}catch{return fallback;}},
  set(key,value){try{localStorage.setItem(key,JSON.stringify(value));return true;}catch{return false;}},
  remove(key){try{localStorage.removeItem(key);}catch{/* The browser may block local storage. */}}
};

const teacherGraph=createGraph($("teacherGraph"),{onChange:value=>{store.set("paperdesk.graph.teacher",value);if(presentedKey==="graph")scheduleGraphPresentation();},onPreview:()=>{if(presentedKey==="graph"&&followClean)scheduleGraphPresentation();}});
teacherGraph.restore(store.get("paperdesk.graph.teacher"));
const studentGraph=createGraph($("studentGraph"),{onChange:value=>{
  if(state.current!==null)store.set(workKey()+".graph",value);
  markStudentWorkDirty(260);
}});
let studentView="Slide",teacherView="Slide";
function setView(role,view){
  const graph=view==="Graph"&&(role!=="student"||sessionTools.graph);
  $(role+"GraphPanel").hidden=!graph;
  $(role+"SlidePanel").hidden=graph;
  if(role==="teacher"){$("teacherPdfNav").hidden=graph;teacherView=graph?"Graph":"Slide";if(followClean)requestAnimationFrame(()=>followActiveCanvas());}
  $(role+"GraphTab").setAttribute("aria-pressed",String(graph));
  $(role+"SlideTab").setAttribute("aria-pressed",String(!graph));
  if(role==="student"){if(state.role==="student")noteStudentActivity("navigating");studentView=graph?"Graph":"Slide";if(!graph)requestAnimationFrame(()=>studentBoard.fitDefaultView());markStudentWorkDirty(160);}

}
for(const role of ["teacher","student"]){
  for(const view of ["Slide","Graph"])$(role+view+"Tab").onclick=()=>setView(role,view);
}
const teacherKey="paperdesk.classroom.teacher";
const notice=text=>{$("notice").textContent=text;};
const workStatus=text=>{$("workStatus").textContent=text;};
const roomPath=()=>"/api/rooms/"+state.room;
const slideURL=id=>roomPath()+"/slides/"+id;
const workKey=(id=state.current)=>"paperdesk.classroom.work."+state.room+"."+id;
const shortName=name=>name.trim().slice(0,50)||"Student";
const cleanCode=code=>code.trim().toLowerCase().replace(/[\s-]/g,"");
function show(section){
  document.body.classList.toggle("workspace-active",section!=="landing");
  document.body.dataset.workspace=section;
  (section==="teacher"?$("teacherConnectionSlot"):document.querySelector("body > header")).append($("connection"));
  window.scrollTo(0,0);
  for(const id of ["landing","teacher","student"]) $(id).hidden=id!==section;
  notice("");
}
async function api(path,{method="GET",body,token,image=false}={}) {
  const headers={};
  if(body!==undefined) headers["Content-Type"]="application/json";
  if(token) headers.Authorization="Bearer "+token;
  const requestStarted=performance.now();
  const res=await fetch(path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),cache:"no-store"});
  if(!res.ok) {
    const detail=await res.json().catch(()=>null);
    throw Object.assign(new Error(detail?.error||"Could not connect to the class."),{status:res.status});
  }
  if(image)return res.blob();
  const value=await res.json();
  if(value.serverTime!==undefined)value._serverNow=value.serverTime+(performance.now()-requestStarted)/2;
  return value;
}
function button(text,callback) {
  const element=document.createElement("button");
  element.textContent=text;element.onclick=callback;return element;
}
function list(element,items,make) {
  element.replaceChildren(...items.map(item=>{
    const li=document.createElement("li");
    li.append(make(item));return li;
  }));
}
function joinAddress(code){
  const url=new URL("/join",location.href);
  url.searchParams.set("join",code);
  return url.href;
}
const participantKey=code=>"paperdesk.classroom.participant."+code;
const participantPath=id=>roomPath()+"/students/"+id;
let studentSyncTimer=null,studentSyncing=false,lastStudentPreviewSync=0;
async function ensureParticipant(code,name){
  const key=participantKey(code),saved=store.get(key);
  if(saved?.id&&saved?.token&&saved?.name===name){
    state.participant=saved;
    try{
      await api(`/api/rooms/${code}/students/${saved.id}/heartbeat`,{method:"POST",token:saved.token,body:{currentSlide:null}});
      return;
    }catch(error){
      if(![403,404].includes(error.status))throw error;
      store.remove(key);state.participant=null;
    }
  }
  const participant=await api(`/api/rooms/${code}/students`,{method:"POST",body:{name}});
  state.participant=participant;store.set(key,participant);
}
function graphPreviewDataURL(){
  const source=studentGraph.snapshot(),maxWidth=900,scale=Math.min(1,maxWidth/source.width);
  const canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round(source.width*scale));canvas.height=Math.max(1,Math.round(source.height*scale));
  const context=canvas.getContext("2d");context.fillStyle="#fff";context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(source,0,0,canvas.width,canvas.height);
  return canvas.toDataURL("image/jpeg",.72);
}
function currentStudentWorkPayload(){
  if(state.current===null)return null;
  if(studentView==="Graph")return {version:1,view:"graph",slide:state.current,graphImage:graphPreviewDataURL()};
  const presentation=studentBoard.presentation();if(!presentation)return null;
  return {version:1,view:"slide",slide:state.current,sourceHeight:presentation.height,logicalHeight:studentBoard.getLogicalHeight(),
    scratch:studentBoard.getScratch(),marks:studentBoard.getDisplayMarks()};
}
function queueStudentSync(delay=220){
  if(state.role!=="student"||!state.participant||studentSyncTimer)return;
  studentSyncTimer=setTimeout(()=>{studentSyncTimer=null;void syncStudent(true);},delay);
}
let studentActivity=null,lastActivityAt=0;
function noteStudentActivity(kind){if(state.role!=="student")return;const now=Date.now();if(studentActivity?.kind===kind&&now-lastActivityAt<250)return;studentActivity={kind};lastActivityAt=now;queueStudentSync(150);}
for(const [id,kind] of [["studentBoard","writing"],["studentGraph","graph"],["studentSlides","navigating"]]){
 const root=$(id);root.addEventListener('pointerdown',e=>noteStudentActivity(e.target.closest('canvas')?kind:kind==='navigating'?kind:'interacting'),true);
 root.addEventListener('pointermove',e=>{if(e.buttons&&e.target.closest('canvas'))noteStudentActivity(kind);},true);
 root.addEventListener('keydown',()=>noteStudentActivity(kind),true);
 root.addEventListener('wheel',()=>noteStudentActivity('interacting'),{passive:true,capture:true});
}
function markStudentWorkDirty(delay=220){
  if(state.role!=="student")return;
  state.workDirty=true;state.workRevision++;queueStudentSync(delay);
}
function previewStudentWork(){
  if(state.role!=="student")return;
  const now=performance.now();if(now-lastStudentPreviewSync<650)return;
  lastStudentPreviewSync=now;markStudentWorkDirty(80);
}
async function syncStudent(forceWork=false){
  if(state.role!=="student"||!state.room||!state.participant||studentSyncing)return;
  const revision=state.workRevision,activity=studentActivity,body={currentSlide:state.current,activity:activity?.kind||"none"};
  if(forceWork||state.workDirty){const board=currentStudentWorkPayload();if(board)body.board=board;}
  studentSyncing=true;
  try{
    await api(participantPath(state.participant.id)+"/heartbeat",{method:"POST",token:state.participant.token,body});
    if(body.board&&revision===state.workRevision)state.workDirty=false;
    if(activity===studentActivity)studentActivity=null;
  }catch(error){
    if(![403,404].includes(error.status))$("connection").textContent="Connection interrupted · retrying";
  }finally{
    studentSyncing=false;if(state.workDirty&&!studentSyncTimer)queueStudentSync(300);
  }
}
const timerToggle=document.createElement("button");timerToggle.textContent="Class timer";timerToggle.title="Show or hide the synchronized class timer";
const teacherTimerRoot=document.createElement("div"),studentTimerRoot=document.createElement("div");
$("teacherSlideTab").parentElement.append(timerToggle,teacherTimerRoot);
$("leave").before(studentTimerRoot);
const teacherTimer=createClassTimer(teacherTimerRoot,{teacher:true,onCommand:async timer=>{
  if(!state.room)return;
  try{const result=await api(roomPath(),{method:"PATCH",token:state.token,body:{timer}});teacherTimer.sync(result.timer,result._serverNow);syncCleanTimer(result.timer,result._serverNow);}
  catch(error){notice(error.message);}
}});
const studentTimer=createClassTimer(studentTimerRoot);
timerToggle.onclick=()=>void teacherTimer.toggle();
api("/api/config").then(config=>{
  $("teacherPasswordWrap").hidden=!config.teacherPasswordRequired;
  $("teacherSignIn").hidden=!config.signInRequired;
  $("create").querySelector("button").hidden=!!config.signInRequired;
}).catch(()=>{});
const queryCode=cleanCode(new URLSearchParams(location.search).get("join")||"");
$("code").value=queryCode;
if(/^(?:[a-z0-9]{4}|[a-f0-9]{12})$/.test(queryCode)){$("joinCodeWrap").hidden=true;$("joinInstructions").textContent="Enter your name to join the class.";}
$("name").value=store.get("paperdesk.classroom.name","");
const entryPath=location.pathname.replace(/\/$/,"")||"/";
const studentEntry=entryPath==="/join" || !!queryCode;
const teacherEntry=entryPath==="/teach" && !studentEntry;
if(studentEntry && entryPath!=="/join")history.replaceState(null,"",joinAddress(queryCode));
$("create").hidden=!teacherEntry;
$("join").hidden=!studentEntry;
$("entryChoices").hidden=studentEntry||teacherEntry;
$("entryHeading").textContent=studentEntry?"Join your class":teacherEntry?"Teacher workspace":"Paperdesk Classroom";
document.title=(studentEntry?"Join a class":teacherEntry?"Teacher access":"Paperdesk")+" · Paperdesk Classroom";
$("resume").hidden=!teacherEntry || !store.get(teacherKey);
$("entrySwitch").hidden=!(studentEntry||teacherEntry);
$("entrySwitch").href=studentEntry?"/teach":"/join";
$("entrySwitch").textContent=studentEntry?"Teaching a class? Teacher access":"Looking for your class? Student join";
$("create").onsubmit=async event=>{
  event.preventDefault();
  const submit=event.submitter;submit.disabled=true;
  try {
    const saved=store.get(teacherKey);
    if(saved?.code&&saved.token){
      try{const current=await api("/api/rooms/"+saved.code,{token:saved.token});if(current.teacher){await teach(saved);notice("Resumed your existing class. End it before starting another.");return;}notice("Saved class cannot be authenticated. Resume in the original teacher browser or contact the administrator.");return;}
      catch(error){if(error.status===410){store.remove(teacherKey);}else if(error.status===404){if(!confirm("Your saved class is unavailable. Starting a new class will replace its saved join code on this browser. Start a new class?"))return;}else throw error;}
    }
    const room=await api("/api/rooms",{method:"POST",body:{title:$("title").value,password:$("teacherPassword").value}});
    store.set(teacherKey,room);
    await teach(room);
  } catch(error){notice(error.message);}
  finally {submit.disabled=false;}
};
$("resume").onclick=async()=>{
  const room=store.get(teacherKey);
  if(!room) return;
  try {await teach(room);}
  catch(error){notice(error.message);if(error.status===410){store.remove(teacherKey);$("resume").hidden=true;}}
};
async function teach(room) {
  const data=await api("/api/rooms/"+room.code,{token:room.token});
  if(!data.teacher) throw new Error("This browser no longer has teacher access.");
  state.sessionVersion++;
  Object.assign(state,{role:"teacher",room:room.code,token:room.token});
  $("teacherTitle").textContent=data.title;
  $("roomCode").textContent=room.code;
  $("joinLink").value=joinAddress(room.code);
  teacherTimer.reset();teacherTimer.sync(data.timer,data._serverNow);syncCleanTimer(data.timer,data._serverNow);applyClassTools(data.tools);
  show("teacher");
  void refresh();
}
$("copy").onclick=async()=>{
  const field=$("joinLink");
  try {await navigator.clipboard.writeText(field.value);$("connection").textContent="Student link copied";}
  catch {$("classPanel").hidden=false;$("classPanelToggle").setAttribute("aria-expanded","true");field.select();notice("Copy the selected student link.");}
};
$("end").onclick=async()=>{
  if(!confirm("End this class and delete its revealed slides and shared submissions from the server?")) return;
  $("end").disabled=true;
  try {await api(roomPath(),{method:"DELETE",token:state.token});store.remove(teacherKey);location.href="/teach";}
  catch(error){notice(error.message);}
  finally{$("end").disabled=false;}
};


let pdfBytes,fileKey,currentTeacherKey=null,presentedKey=null,presentationState=null,presentationTimer,inkPresentationTimer;
const presentName=Array.from(crypto.getRandomValues(new Uint8Array(16)),value=>value.toString(16).padStart(2,"0")).join("");
const presentationChannel=new BroadcastChannel("paperdesk-present-"+presentName);
let presentationWindow,cleanTimerState=null;
let followClean=store.get("paperdesk.teacher.followClean",true)!==false,teacherPageReady=false,lockedCrop=null,lockedGraphCamera=null,viewportTimer=null;
let adaptiveClean=store.get("paperdesk.teacher.adaptiveClean",false)===true;
const adaptiveFraming=createAdaptiveFraming();
function syncAdaptiveButton(){
  const button=$("adaptiveClean");button.setAttribute("aria-pressed",String(adaptiveClean));button.textContent=adaptiveClean?"Expand ink: On":"Expand ink: Off";
  button.title=adaptiveClean?"Automatically expand the clean-screen frame for new annotations. Click to stop expanding.":"Expand the clean-screen frame when new annotations extend outside it.";
}
function presentationBaseCrop(){
  return followClean?(teacherBoard.getVisibleFrame()??presentationState?.crop??null):(teacherBoard.isEditingFrame()?teacherBoard.getCrop():lockedCrop);
}
function nextPresentationCrop(marks){
  return adaptiveFraming.update(presentationBaseCrop(),marks,presentationState?.height??teacherBoard.getLogicalHeight(),{enabled:adaptiveClean&&!teacherBoard.isEditingFrame()});
}
function updateAdaptiveMode(value){
  if(adaptiveClean===value)return;
  adaptiveClean=value;store.set("paperdesk.teacher.adaptiveClean",value);syncAdaptiveButton();
  if(currentTeacherKey!==presentedKey||!teacherPageReady||!presentationState||presentedKey==="graph")return;
  // Lock the expanded region rather than snapping back when expansion stops.
  if(!followClean&&!teacherBoard.isEditingFrame())lockedCrop=presentationState.crop;
  adaptiveFraming.reset(presentationBaseCrop(),teacherBoard.getDisplayMarks());
  scheduleInkPresentation();
}
function syncFollowButton(){
  const button=$("followClean");button.setAttribute("aria-pressed",String(followClean));button.textContent=followClean?"Follow view: On":"Follow view: Off";
  button.title=followClean?"Clean screen follows the active canvas. Click to lock the current view.":"Clean screen keeps its current region unless Expand ink is enabled. Click to follow the active canvas.";
}
function updateFollowMode(value,{manual=false}={}){
  if(followClean===value)return;
  if(!value){
    if(presentedKey==="graph")lockedGraphCamera=graphCamera();
    else lockedCrop=presentationState?.crop??null;
  }
  followClean=value;store.set("paperdesk.teacher.followClean",value);syncFollowButton();
  if(currentTeacherKey===presentedKey&&teacherPageReady&&presentedKey!=="graph")adaptiveFraming.reset(presentationBaseCrop(),teacherBoard.getDisplayMarks());
  if(value){teacherBoard.exitFrameEdit();followActiveCanvas();}
}
function graphCamera(){const {center,units}=teacherGraph.getState();return {center,units};}
function followActiveCanvas(){
  if(!followClean)return;
  if(teacherView==="Graph"){
    if(presentedKey!=="graph"){presentedKey="graph";lockedGraphCamera=null;}
    scheduleGraphPresentation();return;
  }
  if(!teacherPageReady||!teacherBoard.getSource())return;
  if(presentedKey!==currentTeacherKey)presentCurrentPage();else scheduleViewportPresentation();
}
function scheduleViewportPresentation(){
  if(!followClean||teacherView!=="Slide"||!teacherPageReady||currentTeacherKey!==presentedKey||viewportTimer!==null)return;
  viewportTimer=setTimeout(()=>{viewportTimer=null;
    if(!followClean||teacherView!=="Slide"||!teacherPageReady||currentTeacherKey!==presentedKey||!presentationState)return;
    if(!teacherBoard.getVisibleFrame())return;
    const crop=nextPresentationCrop(teacherBoard.getDisplayMarks());if(JSON.stringify(crop)===JSON.stringify(presentationState.crop))return;
    presentationState.crop=crop;presentationChannel.postMessage({type:"viewport",sourceKey:presentedKey,crop});
  },75);
}
$("followClean").onclick=()=>updateFollowMode(!followClean);syncFollowButton();
$("adaptiveClean").onclick=()=>updateAdaptiveMode(!adaptiveClean);syncAdaptiveButton();
const framePreferenceKey="paperdesk.teacher.defaultFrame";
function currentPageDimensions(){return teacherBoard.getSource()?.page?.getViewport({scale:1})??null;}
function openFrameDefaults(){
  if(!teacherPageReady)return;
  const saved=store.get(framePreferenceKey);
  $("frameDefaultSummary").textContent=saved?(saved.crop===null?"Default: full page.":"Your default frame is saved."):"Default: compact teaching area on 24 × 12 PDFs; full page on other PDFs.";
  $("frameDefaultsDialog").showModal();
}
function applyFrameDefault(){
  const dimensions=currentPageDimensions();if(!dimensions)return;
  teacherBoard.applyDefaultFrame(preferredSlideFrame(store.get(framePreferenceKey),dimensions.width,dimensions.height));
  $("frameDefaultsDialog").close();
}
$("saveFrameDefault").onclick=()=>{
  const dimensions=currentPageDimensions();if(!dimensions)return;
  const crop=followClean?teacherBoard.getVisibleFrame():teacherBoard.getCrop();
  if(followClean&&!crop){$("frameDefaultSummary").textContent="Make the teaching page visible before saving.";return;}
  if(!store.set(framePreferenceKey,{crop,height:dimensions.height/dimensions.width*1000})){$("frameDefaultSummary").textContent="Browser storage is unavailable; default not saved.";return;}
  applyFrameDefault();
};
$("applyFrameDefault").onclick=applyFrameDefault;
function syncCleanTimer(timer,serverTime){cleanTimerState={type:"timer",timer,serverTime};presentationChannel.postMessage(cleanTimerState);}
const teacherBoard=createWhiteboard($("teacherBoard"),{teacher:true,classTimer:true,onChange:(marks)=>{
  if(currentTeacherKey)store.set(currentTeacherKey,{version:3,marks,crop:teacherBoard.getCrop()});
  if(currentTeacherKey===presentedKey)scheduleInkPresentation();
},onCropChange:(crop,height)=>{
  if(fileKey)store.set("paperdesk.teacher.frame."+fileKey,{crop,height});
  if(!followClean&&currentTeacherKey===presentedKey){lockedCrop=crop;scheduleInkPresentation();}
},onFrameDefaults:openFrameDefaults,onManualFrame:()=>{updateFollowMode(false,{manual:true});if(currentTeacherKey===presentedKey&&presentationState){lockedCrop=presentationState.crop;teacherBoard.setManualFrame(lockedCrop);adaptiveFraming.reset(lockedCrop,teacherBoard.getDisplayMarks());}},onViewportChange:scheduleViewportPresentation,onPreview:()=>{if(currentTeacherKey===presentedKey){scheduleInkPresentation();scheduleToolPresentation();}}});
const studentBoard=createWhiteboard($("studentBoard"),{classTimer:true,onChange:(marks,view)=>{
  if(state.current===null)return;
  const saved=store.set(workKey(),{version:3,marks});
  store.set(workKey()+".view",view);
  workStatus(saved?"Saved on this browser.":"Browser storage is unavailable. Keep this page open to preserve your work.");
  markStudentWorkDirty(120);
},onPreview:previewStudentWork});
const presentationGuide=()=>currentTeacherKey===presentedKey?teacherBoard.getToolOverlay():null;
const scheduleToolPresentation=watchPresentationTools($("teacherBoard"),data=>presentationChannel.postMessage(data),presentationGuide);
function sendPresentationTools(){presentationChannel.postMessage(capturePresentationTools($("teacherBoard"),presentationGuide()));}
const clearPDFButton=document.createElement("button");clearPDFButton.textContent="Clear this PDF’s annotations";
clearPDFButton.title="Clear saved teacher annotations on every page of the open PDF";
$("example").after(clearPDFButton);
clearPDFButton.onclick=async()=>{
  if(!state.pdf||!fileKey){notice("Open a PDF first.");return;}
  if(!confirm("Clear all teacher annotations on every page of this PDF? This also removes the browser’s saved annotations for this PDF. Your clean-screen frame stays."))return;
  currentTeacherKey=null;teacherBoard.cancelSelection();clearPDFAnnotations(fileKey);await renderPage();
};
const permissionsPanel=document.createElement("section");permissionsPanel.className="panel";
permissionsPanel.innerHTML='<h2>Student tools</h2><p>Changes apply to everyone in this session. Existing drawings remain visible.</p><div class="tool-master-actions"><button data-mode="all">Enable all</button><button data-mode="drawing">Drawing only</button><button data-mode="none">Disable all</button></div><div class="tool-permissions"></div><p class="tool-policy-status" role="status"></p>';
$("toolPanel").append(permissionsPanel);
const policyStatus=permissionsPanel.querySelector(".tool-policy-status"),policyInputs=new Map();let savingPolicy=false;
for(const [key,title] of Object.entries(TOOL_CATALOG)){
  const label=document.createElement("label"),input=document.createElement("input");input.type="checkbox";input.checked=true;
  label.append(input,document.createTextNode(title));permissionsPanel.querySelector(".tool-permissions").append(label);policyInputs.set(key,input);
  input.onchange=()=>saveClassTools({...sessionTools,[key]:input.checked});
}
for(const b of permissionsPanel.querySelectorAll("[data-mode]"))b.onclick=()=>{
 const tools=b.dataset.mode==="drawing"?defaultStudentToolPolicy():defaultToolPolicy();
 if(b.dataset.mode==="none")for(const key of Object.keys(tools))tools[key]=false;
 void saveClassTools(tools);
};
function applyClassTools(tools){
 const next=studentToolPolicy(tools);sessionTools=next;
 if(!savingPolicy)for(const [key,input] of policyInputs)input.checked=next[key];
 if(state.role==="student"){
  studentBoard.setToolPolicy(next);$("studentGraphTab").hidden=!next.graph;
  if(!next.graph&&studentView==="Graph")setView("student","Slide");
 }
}
async function saveClassTools(tools){
 if(!state.room||state.role!=="teacher"||savingPolicy)return;
 savingPolicy=true;policyStatus.textContent="Updating…";
 for(const control of permissionsPanel.querySelectorAll("button,input"))control.disabled=true;
 try{const result=await api(roomPath(),{method:"PATCH",token:state.token,body:{tools}});sessionTools=result.tools;policyStatus.textContent="Student tools updated.";}
 catch(error){policyStatus.textContent=error.message;}
 finally{savingPolicy=false;applyClassTools(sessionTools);for(const control of permissionsPanel.querySelectorAll("button,input"))control.disabled=false;}
}
function scheduleInkPresentation(){
  if(inkPresentationTimer!==undefined)return;
  inkPresentationTimer=setTimeout(()=>{
    inkPresentationTimer=undefined;
    if(currentTeacherKey!==presentedKey||!teacherPageReady)return;
    const marks=teacherBoard.getDisplayMarks();
    const crop=nextPresentationCrop(marks);
    if(presentationState){presentationState.marks=marks;presentationState.crop=crop;}
    presentationChannel.postMessage({type:"marks",sourceKey:presentedKey,marks,crop});
  },35);
}
function scheduleGraphPresentation(){
  if(presentationTimer!==undefined)return;
  presentationTimer=setTimeout(()=>{
    presentationTimer=undefined;
    if(presentedKey!=="graph")return;
    presentationState={type:"source",sourceKey:"graph",label:"Graph",image:teacherGraph.snapshot(followClean?null:lockedGraphCamera).toDataURL("image/jpeg",.92),marks:[]};
    presentationChannel.postMessage(presentationState);
  },100);
}
presentationChannel.onmessage=({data})=>{if(data.type==="ready"){if(presentationState)presentationChannel.postMessage(presentationState);sendPresentationTools();if(cleanTimerState)presentationChannel.postMessage(cleanTimerState);}};
$("openPresentation").onclick=()=>{
  presentationWindow=window.open("/present.html#"+presentName,"paperdesk-"+presentName,"popup,width=1200,height=800");
  if(!presentationWindow){notice("Allow the presentation window to open, then try Open clean screen again.");return;}
  if(followClean)followActiveCanvas();
  if(!presentationState&&teacherBoard.getSource()&&teacherView==="Slide")presentCurrentPage();
  else if(presentationState)presentationChannel.postMessage(presentationState);
};
function presentCurrentPage(){
  const scene=teacherBoard.presentation();if(!scene||!teacherPageReady)return;
  if(followClean)scene.crop=teacherBoard.getVisibleFrame()??scene.crop;
  else lockedCrop=scene.crop;
  adaptiveFraming.reset(scene.crop,scene.marks);
  presentedKey=currentTeacherKey;presentationState={type:"source",sourceKey:presentedKey,...scene,label:"Page "+state.page};
  presentationChannel.postMessage(presentationState);sendPresentationTools();
  $("connection").textContent="Presenting "+$("sourcePage").textContent;
}
$("presentPage").onclick=presentCurrentPage;
async function openPDF(file) {
  if(!file)return;
  if(file.size>80_000_000){notice("Choose a PDF under 80 MB.");return;}
  const version=++state.render;
  $("pageJump").disabled=true;
  for(const id of ["reveal","prev","next","presentPage","downloadPDF"])$(id).disabled=true;
  $("sourcePage").textContent="Opening…";
  try {
    const bytes=await file.arrayBuffer();
    const hash=await crypto.subtle.digest("SHA-256",bytes);
    const key=Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,"0")).join("");
    const pdf=await loadPDF(bytes);
    if(version!==state.render){await pdf.destroy();return;}
    const count=savedPageCount(key);
    if(count){
      const choice=await choosePDFMemory(count);
      if(version!==state.render){await pdf.destroy();return;}
      if(choice==="cancel"){await pdf.destroy();if(state.pdf)await renderPage();else $("sourcePage").textContent="No PDF open";return;}
      if(choice==="fresh"){currentTeacherKey=null;clearPDFAnnotations(key);}
    }
    const previous=state.pdf;
    state.pdf=pdf;state.page=1;pdfBytes=bytes;fileKey=key;
    await renderPage();
    if(previous)void previous.destroy().catch(()=>{});
  }catch(error){notice("Could not open that PDF. Try a readable, unprotected file.");console.error(error);}
}
$("pdf").onchange=()=>void openPDF($("pdf").files[0]);
$("example").onclick=async()=>{
  try{const res=await fetch("/example.pdf");if(!res.ok)throw new Error("Example unavailable.");await openPDF(await res.blob());}
  catch(error){notice(error.message);}
};
async function renderPage(){
  teacherPageReady=false;const version=++state.render;
  for(const id of ["prev","next","reveal","presentPage","downloadPDF"])$(id).disabled=true;
  try{
    const page=await state.pdf.getPage(state.page);
    if(version!==state.render)return;
    currentTeacherKey="paperdesk.teacher."+fileKey+"."+state.page;
    const saved=store.get(currentTeacherKey,{marks:[]});
    const viewport=page.getViewport({scale:1}),height=viewport.height/viewport.width*1000;
    const frameKey="paperdesk.teacher.frame."+fileKey;
    let pdfFrame=store.get(frameKey);
    // Adopt an older page-specific frame once, then use the shared PDF setting.
    if(pdfFrame===null&&saved.crop){pdfFrame={crop:saved.crop,height};store.set(frameKey,pdfFrame);}
    const defaultCrop=preferredSlideFrame(store.get(framePreferenceKey),viewport.width,viewport.height);
    const crop=pdfFrame===null?defaultCrop:frameForPage(pdfFrame,height);
    await teacherBoard.setSource({page,bytes:pdfBytes,pageNumber:state.page},saved.marks||[],{crop});
    if(version!==state.render)return;
    $("sourcePage").textContent="Page "+state.page+" / "+state.pdf.numPages;
    $("pageJump").disabled=false;$("pageJump").max=state.pdf.numPages;$("pageJump").value=state.page;
    $("prev").disabled=state.page<=1;$("next").disabled=state.page>=state.pdf.numPages;
    $("reveal").disabled=$("presentPage").disabled=$("downloadPDF").disabled=false;notice("");
    teacherPageReady=true;if(followClean&&teacherView==="Slide")presentCurrentPage();
    // With follow off, browsing remains private until Present is clicked.
  }catch(error){if(version===state.render)notice("Could not render this page.");console.error(error);}
}
const flyouts=[["classPanelToggle","classPanel"],["toolPanelToggle","toolPanel"],["sharedPanelToggle","sharedPanel"]];
function closeFlyouts(){for(const [button,panel] of flyouts){$(panel).hidden=true;$(button).setAttribute('aria-expanded','false');}}
for(const [id,panel] of flyouts){$(id).onclick=()=>{const open=$(panel).hidden;closeFlyouts();$(panel).hidden=!open;$(id).setAttribute('aria-expanded',String(open));};}
for(const [,panel] of flyouts){const close=document.createElement('button');close.type='button';close.className='flyout-close';close.textContent='Close ×';close.onclick=closeFlyouts;$(panel).prepend(close);}
const picker=mountParticipation($("participationDialog"),{room:()=>state.room,joined:()=>lastTeacherStudents.map(s=>s.name)});
$("pickerToggle").onclick=()=>{closeFlyouts();picker.open();};
// Reuse existing horizontal control bars rather than adding a dedicated row.
const focusExitButtons=[ $("teacherBoard").querySelector(".board-footer"), $("teacherGraph").querySelector(".graph-navigation") ].map((bar,index)=>{
  const exit=document.createElement("button");exit.type="button";exit.id=index?"restoreGraphWorkspace":"restoreWorkspace";exit.className="focus-exit";exit.textContent="Exit workspace focus";exit.hidden=true;exit.onclick=()=>focusWorkspace(false);bar.append(exit);return exit;
});
function focusWorkspace(on){document.body.classList.toggle('workspace-focus',on);$("focusWorkspace").setAttribute('aria-pressed',String(on));for(const exit of focusExitButtons)exit.hidden=!on;closeFlyouts();}
$("focusWorkspace").onclick=()=>focusWorkspace(true);
window.addEventListener('keydown',e=>{if(e.key==='Escape'&&!document.querySelector('dialog[open]')){if(document.body.classList.contains('workspace-focus'))focusWorkspace(false);else closeFlyouts();}});
$("pageJump").onchange=()=>{
  if(!state.pdf)return;
  const next=Math.max(1,Math.min(state.pdf.numPages,Math.round(Number($("pageJump").value)||1)));
  $("pageJump").value=next;if(next!==state.page){state.page=next;void renderPage();}
};
for(const [id,name] of [["prev","left"],["next","right"],["classPanelToggle","users"],["toolPanelToggle","usersGear"],["sharedPanelToggle","usersDoc"],["pickerToggle","shuffle"],["focusWorkspace","fit"],["downloadPDF","download"]])iconButton($(id),name);
$("reveal").classList.add("reveal-class-action");
$("reveal").innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4H3v13h18v-5 M8 21h8 M12 17v4 M15 2l1 3 3 1-3 1-1 3-1-3-3-1 3-1z M21 1v4 M19 3h4"/></svg><span>Reveal to class</span>';
$("reveal").title="Give students their own copy of this page in their workspaces";
$("reveal").setAttribute("aria-label","Reveal current page to student workspaces");
// Distinguish launching the clean window from updating its content.
$("presentPage").before($("openPresentation"));
$("openPresentation").classList.add("presentation-action","open-screen-action");
$("openPresentation").innerHTML=icon("screen")+"<span>Open clean screen</span>";
$("openPresentation").title="Open the separate clean-screen window for your second monitor";
$("openPresentation").setAttribute("aria-label","Open clean screen window");
$("presentPage").classList.add("presentation-action","present-page-action");
$("presentPage").innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M7 4v16l14-8z"/></svg><span>Present page</span>';
$("presentPage").title="Send the page you are viewing, with its annotations and frame, to the clean screen";
$("presentPage").setAttribute("aria-label","Present current page on the clean screen");
$("uploadIcon").innerHTML=icon("upload");
$("prev").onclick=()=>{state.page--;void renderPage();};
$("next").onclick=()=>{state.page++;void renderPage();};
$("reveal").onclick=async()=>{
  const page=state.page;$("reveal").disabled=true;
  try{
    const [native,image]=await Promise.all([teacherBoard.nativePDF(),teacherBoard.snapshot()]);
    if(native.length>8*1024*1024)throw new Error("This native PDF page exceeds the 8 MB upload limit. It has not been compressed.");
    await api(roomPath()+"/slides",{method:"POST",token:state.token,body:{
      label:"Page "+page,pdf:bytesToBase64(native),image:image.toDataURL("image/jpeg",.8)
    }});
    $("connection").textContent="Native PDF page "+page+" revealed";void refresh();
  }catch(error){notice(error.message);}
  finally{if(page===state.page)$("reveal").disabled=false;}
};
$("downloadPDF").onclick=async()=>{
  $("downloadPDF").disabled=true;
  try{
    const bytes=await teacherBoard.nativePDF(),url=URL.createObjectURL(new Blob([bytes],{type:"application/pdf"}));
    const link=document.createElement("a");link.href=url;link.download="Paperdesk-page-"+state.page+".pdf";link.click();
    setTimeout(()=>URL.revokeObjectURL(url),60000);
  }catch(error){notice(error.message);}
  finally{$("downloadPDF").disabled=false;}
};

$("join").onsubmit=async event=>{
  event.preventDefault();
  const code=cleanCode($("code").value);
  if(!/^(?:[a-z0-9]{4}|[a-f0-9]{12})$/.test(code)){notice("Enter the 4-character class code.");return;}
  const submit=event.submitter;
  submit.disabled=true;
  try {await join(code,shortName($("name").value));}
  catch(error){notice(error.message);$("joinCodeWrap").hidden=false;$("joinInstructions").textContent="Enter your name and your teacher’s join code to get started.";}
  finally {submit.disabled=false;}
};
async function join(code,name){
  const data=await api("/api/rooms/"+code);
  state.sessionVersion++;studentActivity=null;latestStudentFeedback=[];
  Object.assign(state,{role:"student",room:code,name,participant:null,workDirty:false,workRevision:0});
  await ensureParticipant(code,name);
  history.replaceState(null,"",joinAddress(code));
  store.set("paperdesk.classroom.name",name);
  store.set("paperdesk.classroom.joined."+code,name);
  $("studentTitle").textContent=data.title;
  studentTimer.reset();applyClassTools(data.tools);
  show("student");
  await updateStudent(data.slides);
}
$("leave").onclick=async()=>{
  const room=state.room;store.remove("paperdesk.classroom.joined."+room);
  if(state.workDirty)await syncStudent(true);
  location.href="/join";
};
if(queryCode){
  const previous=store.get("paperdesk.classroom.joined."+queryCode);
  if(previous) void join(queryCode,previous).catch(error=>{if(error.status===410){store.remove("paperdesk.classroom.joined."+queryCode);store.remove(participantKey(queryCode));}notice(error.message);});
}
function mountGraphImport(role,graph,board){
  const navigation=$(role+"Graph").querySelector(".graph-navigation");
  const copy=button("Copy graph to workspace",async()=>{
    if(!board.getSource()){
      (role==="teacher"?notice:workStatus)(role==="teacher"?"Open a PDF before copying a graph.":"Open a slide before copying a graph.");
      return;
    }
    try{
      const image=graph.snapshot();
      await board.placeSnippet(image.toDataURL("image/png"),image.width/image.height);
      setView(role,"Slide");
      if(role==="teacher")$("connection").textContent="Click or drag on the teacher page to place the graph.";
      else workStatus("Click or drag on your page to place the graph.");
    }catch(error){(role==="teacher"?notice:workStatus)(error.message);}
  });
  navigation.insertBefore(copy,navigation.querySelector(".focus-exit"));
}
mountGraphImport("teacher",teacherGraph,teacherBoard);
mountGraphImport("student",studentGraph,studentBoard);

const liveWorkCache=new Map(),liveSlideCache=new Map(),liveGraphCache=new Map();
const liveViewport=createLiveViewport({viewport:$("liveViewport"),canvas:$("liveStudentCanvas"),zoomIn:$("liveIn"),zoomOut:$("liveOut"),fitPage:$("liveFit"),fitWidth:$("liveWidth"),output:$("liveZoom"),render:renderLiveBoard});
let lastTeacherStudents=[];
let latestStudentFeedback=[];
function liveStatus(student){
  const age=Date.now()-Number(student.last_seen),activityAge=Date.now()-Number(student.last_activity);
  if(age>7000)return {key:"disconnected",label:"Disconnected"};
  if(activityAge<5000){const labels={writing:'Writing',graph:'Working on graph',navigating:'Navigating slides',interacting:'Active',shared:'Shared work'};if(labels[student.activity_kind])return {key:'active',label:labels[student.activity_kind]};}
  if(activityAge>45000)return {key:"idle",label:`Idle ${Math.floor(activityAge/60000)||'<1'}m`};
  return {key:"connected",label:"Connected"};
}
function liveSlideLabel(slides,id){return slides.find(slide=>slide.id===id)?.label||"No slide open";}
function getLiveSlideImage(id){
  if(!id)return Promise.resolve(null);if(liveSlideCache.has(id))return liveSlideCache.get(id);
  const promise=new Promise(resolve=>{const image=new Image();image.onload=()=>resolve(image);image.onerror=()=>resolve(null);image.src=slideURL(id);});
  liveSlideCache.set(id,promise);return promise;
}
function getLiveGraphImage(src){
  if(!src)return Promise.resolve(null);if(liveGraphCache.has(src))return liveGraphCache.get(src);
  const promise=new Promise(resolve=>{const image=new Image();image.onload=()=>resolve(image);image.onerror=()=>resolve(null);image.src=src;});
  liveGraphCache.set(src,promise);if(liveGraphCache.size>24)liveGraphCache.delete(liveGraphCache.keys().next().value);return promise;
}
function drawEmptyLiveCanvas(canvas,text="Waiting for student work"){
  canvas.width=300;canvas.height=170;const context=canvas.getContext("2d");context.fillStyle="#f7fafc";context.fillRect(0,0,canvas.width,canvas.height);
  context.fillStyle="#6b7f93";context.font="600 13px system-ui";context.textAlign="center";context.fillText(text,canvas.width/2,canvas.height/2);context.textAlign="start";
}
async function renderLiveBoard(canvas,board,targetWidth=300){
  if(!board){drawEmptyLiveCanvas(canvas);return;}
  if(board.view==="graph"){
    const image=await getLiveGraphImage(board.graphImage);if(!image){drawEmptyLiveCanvas(canvas,"Graph preview unavailable");return;}
    const width=Math.max(180,Math.min(targetWidth,image.naturalWidth||targetWidth)),height=Math.max(110,Math.round(width*(image.naturalHeight||1)/(image.naturalWidth||1)));
    canvas.width=width;canvas.height=height;const context=canvas.getContext("2d");context.fillStyle="#fff";context.fillRect(0,0,width,height);context.drawImage(image,0,0,width,height);return;
  }
  if(!board.sourceHeight||!board.logicalHeight||!board.slide){drawEmptyLiveCanvas(canvas);return;}
  const width=Math.max(180,targetWidth),visibleHeight=board.scratch?board.logicalHeight:board.sourceHeight,height=Math.max(110,Math.round(width*visibleHeight/1000));
  canvas.width=width;canvas.height=height;const context=canvas.getContext("2d");context.fillStyle="#fff";context.fillRect(0,0,width,height);
  const image=await getLiveSlideImage(board.slide),sourcePixels=width*board.sourceHeight/1000;if(image)context.drawImage(image,0,0,width,sourcePixels);
  if(board.scratch&&sourcePixels<height){context.fillStyle="#dff1ec";context.fillRect(0,sourcePixels,width,Math.min(5,height-sourcePixels));}
  const marks=Array.isArray(board.marks)?board.marks:[];try{await loadMarkImages(marks);}catch{}
  const scale=width/1000;context.save();context.setTransform(scale,0,0,scale,0,0);for(const mark of marks){try{paintMark(context,mark);}catch{}}context.restore();
}
function updateLiveViewer(slides){
  const dialog=$("liveViewer");if(!dialog?.open)return;const id=dialog.dataset.studentId,student=lastTeacherStudents.find(item=>item.id===id);if(!student)return;
  const status=liveStatus(student);$("liveStudentTitle").textContent=student.name;$("liveStudentMeta").textContent=`${status.label} · ${liveSlideLabel(slides,student.current_slide)}`;
  liveViewport.update(liveWorkCache.get(id)?.board||null,id);
}
function openLiveStudent(student,slides){
  const dialog=$("liveViewer");dialog.dataset.studentId=student.id;const status=liveStatus(student);$("liveStudentTitle").textContent=student.name;
  $("liveStudentMeta").textContent=`${status.label} · ${liveSlideLabel(slides,student.current_slide)}`;if(!dialog.open)dialog.showModal();liveViewport.open(liveWorkCache.get(student.id)?.board||null,student.id);
}
async function refreshStudentMonitor(slides){
  const {students}=await api(roomPath()+"/students",{token:state.token});lastTeacherStudents=students;const ids=new Set(students.map(student=>student.id));
  for(const id of [...liveWorkCache.keys()])if(!ids.has(id))liveWorkCache.delete(id);
  await Promise.all(students.map(async student=>{
    const version=Number(student.work_version)||0,cached=liveWorkCache.get(student.id);if(version<=0){if(!cached)liveWorkCache.set(student.id,{version:0,board:null});return;}
    if(cached?.version===version)return;try{const work=await api(roomPath()+"/students/"+student.id+"/work",{token:state.token});liveWorkCache.set(student.id,{version:Number(work.workVersion)||version,board:work.board});}catch{}
  }));
  const connected=students.filter(student=>liveStatus(student).key!=="disconnected").length;$("studentCount").textContent=students.length?`${connected} connected · ${students.length} joined`:"No students joined";$("monitorEmpty").hidden=students.length>0;
  const cards=students.map(student=>{const status=liveStatus(student),card=document.createElement("button");card.type="button";card.className="student-card";card.setAttribute("aria-label",`Open ${student.name}'s live whiteboard`);
    const head=document.createElement("div");head.className="student-card-head";const left=document.createElement("div"),name=document.createElement("div"),meta=document.createElement("div");name.className="student-card-name";name.textContent=student.name;meta.className="student-card-meta";meta.textContent=liveSlideLabel(slides,student.current_slide);left.append(name,meta);
    const badge=document.createElement("span");badge.className="student-status "+status.key;badge.textContent=status.label;head.append(left,badge);const canvas=document.createElement("canvas");void renderLiveBoard(canvas,liveWorkCache.get(student.id)?.board,300);card.append(head,canvas);card.onclick=()=>openLiveStudent(student,slides);return card;});
  $("studentMonitor").replaceChildren(...cards);updateLiveViewer(slides);
}
const liveNavigationHint=$("liveSnipHint").textContent;
function resetLiveSnip(){
  $("liveSnip").setAttribute("aria-pressed","false");
  $("liveSnipHint").textContent=liveNavigationHint;
}
$("liveSnip").onclick=()=>{
  if($("liveSnip").getAttribute("aria-pressed")==="true"){
    liveViewport.cancelSnip();resetLiveSnip();return;
  }
  if(!teacherBoard.getSource()){
    $("liveSnipHint").textContent="Open a teacher PDF before copying a section.";return;
  }
  const dialog=$("liveViewer"),studentId=dialog.dataset.studentId;
  if(!liveViewport.selectRegion(async(image,ratio)=>{
    resetLiveSnip();
    if(!image)return;
    try{
      await teacherBoard.placeSnippet(image,ratio);
      if(!dialog.open||dialog.dataset.studentId!==studentId)return;
      setView("teacher","Slide");dialog.close();
      $("connection").textContent="Click or drag on the teacher page to place the snippet.";
    }catch(error){$("liveSnipHint").textContent=error.message;}
  })){
    $("liveSnipHint").textContent="Wait for student work to appear before copying.";return;
  }
  $("liveSnip").setAttribute("aria-pressed","true");
  $("liveSnipHint").textContent="Drag a rectangle over the work. Escape cancels.";
};
$("liveViewer").addEventListener("cancel",event=>{
  if($("liveSnip").getAttribute("aria-pressed")==="true"){
    event.preventDefault();liveViewport.cancelSnip();resetLiveSnip();
  }
});
$("liveViewer").onclose=()=>{liveViewport.close();resetLiveSnip();$("liveViewer").removeAttribute("data-student-id");};

let refreshing=false;
async function refresh(){
  if(!state.room || refreshing)return;
  refreshing=true;
  const version=state.sessionVersion;
  try {
    const data=await api(roomPath(),{token:state.token});
    if(version!==state.sessionVersion)return;
    (state.role==="student"?studentTimer:teacherTimer).sync(data.timer,data._serverNow);
    if(state.role==="teacher")syncCleanTimer(data.timer,data._serverNow);
    applyClassTools(data.tools);
    if(state.role==="student"){
      await updateStudent(data.slides);
      void syncStudent(false);
      if(state.participant){try{const {feedback}=await api(participantPath(state.participant.id)+"/feedback",{token:state.participant.token});latestStudentFeedback=feedback;const unseen=feedback.filter(item=>item.feedback_time>Number(store.get('paperdesk.feedback.seen.'+state.room,0))).length;$("studentFeedback").textContent=unseen?`Teacher feedback (${unseen})`:'Teacher feedback';if($("studentFeedbackDialog").open)renderStudentFeedback();}catch{}}
    } else {
      list($("revealed"),data.slides,slide=>slide.label);
      const {submissions}=await api(roomPath()+"/submissions",{token:state.token});
      if(version!==state.sessionVersion)return;
      $("shareEmpty").hidden=submissions.length>0;
      const names=new Map(data.slides.map(slide=>[slide.id,slide.label]));
      const key=JSON.stringify(submissions);
      if($("inbox").dataset.key!==key){
        $("inbox").dataset.key=key;
        const expanded=new Set([...$("inbox").querySelectorAll('details[open]')].map(el=>el.dataset.student));const groups=new Map();
        for(const item of submissions){const key=item.participant_id||'legacy:'+item.name;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(item);}
        $("inbox").replaceChildren(...[...groups].map(([key,items])=>{const details=document.createElement('details');details.dataset.student=key;details.open=expanded.has(key)||groups.size===1;const summary=document.createElement('summary');summary.textContent=`${items[0].name} (${items.length})`;details.append(summary);const ul=document.createElement('ul');list(ul,items,item=>button(`${names.get(item.slide)||'Slide'} · ${new Date(item.time).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'})}${item.feedback_time?' · Reviewed':''}`,()=>void viewSubmission(item,names.get(item.slide))));details.append(ul);return details;}));
      }
      await refreshStudentMonitor(data.slides);
    }
    if($("connection").textContent.startsWith("Connection")) $("connection").textContent="Connected";
  } catch(error){
    if(version!==state.sessionVersion)return;
    if(error.status===410){
      const endedRoom=state.room;state.room=null;
      if(state.role==="teacher"&&store.get(teacherKey)?.code===endedRoom)store.remove(teacherKey);
      if(state.role==="student"){store.remove("paperdesk.classroom.joined."+endedRoom);store.remove(participantKey(endedRoom));}
      $("connection").textContent="Class ended";
      if(state.role==="student"){
        $("share").disabled=true;
        workStatus("Class ended. You can still view the current page until you leave.");
      } else notice(error.message);
    } else $("connection").textContent=error.status===404?"Connection: class unavailable · retrying":"Connection interrupted · retrying";
  } finally{refreshing=false;}
}
setInterval(()=>void refresh(),1200);
let submissionDocument,submissionGeneration=0,activeSubmission=null;
function renderStudentFeedback(){const list=$("studentFeedbackList");list.replaceChildren();if(!latestStudentFeedback.length){list.textContent='No feedback yet.';return;}for(const item of latestStudentFeedback){const row=document.createElement('article'),title=document.createElement('strong'),comment=document.createElement('p');title.textContent=(state.slides.find(s=>s.id===item.slide)?.label||'Slide')+' · '+(item.rating==='up'?'👍 Good work':item.rating==='down'?'Needs another look':'Feedback');comment.textContent=item.comment||'';row.append(title,comment);list.append(row);}}
$("studentFeedback").onclick=()=>{renderStudentFeedback();$("studentFeedbackDialog").showModal();store.set('paperdesk.feedback.seen.'+state.room,Math.max(0,...latestStudentFeedback.map(item=>item.feedback_time)));$("studentFeedback").textContent='Teacher feedback';};
$("saveFeedback").onclick=async()=>{if(!activeSubmission)return;const item=activeSubmission;$("saveFeedback").disabled=true;try{const r=await api(roomPath()+"/submissions/"+item.id,{method:'PATCH',token:state.token,body:{rating:$("feedbackRating").value,comment:$("feedbackComment").value}});$("feedbackStatus").textContent=r.delivered?'Feedback sent privately.':'Saved for teacher only: this older submission has no student ID.';$("inbox").dataset.key='';}catch(e){$("feedbackStatus").textContent=e.message;}finally{$("saveFeedback").disabled=false;}};
const submissionBoard=createWhiteboard($("submissionBoard"),{readOnly:true,autoFitOnResize:false});
async function viewSubmission(item,slide){
  const version=++submissionGeneration;activeSubmission=item;$("feedbackRating").value=item.rating||'';$("feedbackComment").value=item.comment||'';$("feedbackStatus").textContent='';
  let nextDoc;
  try {
    $("submissionTitle").textContent=item.name+" · "+(slide||"Slide");
    $("submissionStatus").textContent="Loading shared work…";$("submissionSnip").disabled=true;
    if(!$("viewer").open)$("viewer").showModal();
    let detail;
    try{detail=await api(roomPath()+"/submissions/"+item.id+"/work",{token:state.token});}catch(error){if(error.status!==404)throw error;}
    let source,marks=[],view={};
    if(detail?.work?.type==="slide"){
      marks=detail.work.marks;view.scratch=!!detail.work.scratch;
      if(detail.native){
        const blob=await api(slideURL(detail.slide)+"/pdf",{token:state.token,image:true});
        const bytes=await blob.arrayBuffer();nextDoc=await loadPDF(bytes);
        source={bytes,page:await nextDoc.getPage(1),pageNumber:1};
        const v=source.page.getViewport({scale:1});view.initialRegion=standardSlideFrame(v.width,v.height);
      }else{
        const blob=await api(slideURL(detail.slide),{token:state.token,image:true});
        source={image:await imageFromBlob(blob)};
      }
    }else{
      const blob=await api(roomPath()+"/submissions/"+item.id,{token:state.token,image:true});
      source={image:await imageFromBlob(blob)};
    }
    if(version!==submissionGeneration){await nextDoc?.destroy();return;}
    await submissionBoard.setSource(source,marks,view);
    if(version!==submissionGeneration){await nextDoc?.destroy();return;}
    const old=submissionDocument;submissionDocument=nextDoc;if(old)void old.destroy().catch(()=>{});
    $("submissionStatus").textContent=source.page?"Native PDF + vector annotations":"Image preview — zoom and snip available";
    $("submissionSnip").disabled=false;
  }catch(error){if(version===submissionGeneration)$("submissionStatus").textContent=error.message;}
}
async function imageFromBlob(blob){
  const url=URL.createObjectURL(blob),image=new Image();
  try{image.src=url;await image.decode();return image;}finally{URL.revokeObjectURL(url);}
}
$("submissionOut").onclick=()=>submissionBoard.zoomBy(1/1.3);
$("submissionIn").onclick=()=>submissionBoard.zoomBy(1.3);
$("submissionFit").onclick=()=>submissionBoard.fit();
$("submissionSnip").onclick=()=>{
  if(!teacherBoard.getSource()){ $("submissionStatus").textContent="Open a teacher PDF before copying a section.";return;}
  $("submissionStatus").textContent="Drag a rectangle over the work to copy. Escape cancels.";
  submissionBoard.selectRegion(async region=>{
    const version=submissionGeneration;
    try{
      $("submissionStatus").textContent="Preparing snippet…";
      const image=await submissionBoard.snapshotRegion(region);
      if(version!==submissionGeneration)return;
      await teacherBoard.placeSnippet(image,region.width/region.height);
      $("viewer").close();
      $("connection").textContent="Click or drag on the teacher page to place the snippet.";
    }catch(error){$("submissionStatus").textContent=error.message;}
  });
};
$("viewer").onclose=()=>{submissionGeneration++;submissionBoard.cancelSelection();};

async function updateStudent(slides) {
  const changed=slides.length!==state.slides.length;
  state.slides=slides;
  if(changed) paintSlideList();
  $("waiting").hidden=slides.length>0;
  if(state.current===null && slides.length){
    const saved=store.get("paperdesk.classroom.slide."+state.room);
    const slide=slides.find(item=>item.id===saved)||slides.at(-1);
    await loadSlide(slide);
  } else updateLatest();
}
function paintSlideList(){
  list($("studentSlides"),state.slides,slide=>{
    const link=button(slide.label,()=>void loadSlide(slide));
    link.setAttribute("aria-pressed",String(slide.id===state.current));
    return link;
  });
}
function updateLatest(){
  const latest=state.slides.at(-1);
  $("latest").hidden=!latest || latest.id===state.current;
  $("latest").onclick=()=>void loadSlide(latest);
}

let studentDocument,studentLoadingSlide=null;
async function loadSlide(slide){
  if(!slide||!state.room||studentLoadingSlide===slide.id)return;
  studentLoadingSlide=slide.id;
  const previousSlide=state.current;
  const version=++state.boardVersion;
  let nextDoc;
  try{
    let source;
    if(slide.native){
      try{
        const res=await fetch(slideURL(slide.id)+"/pdf");
        if(!res.ok)throw new Error("Native PDF page returned HTTP "+res.status);
        const bytes=await res.arrayBuffer();nextDoc=await loadPDF(bytes);
        source={bytes,page:await nextDoc.getPage(1),pageNumber:1};
      }catch(pdfError){
        console.warn("Native PDF could not open; trying the compatibility image.",pdfError);
        await nextDoc?.destroy().catch(()=>{});nextDoc=null;
        const res=await fetch(slideURL(slide.id),{cache:"no-store"});
        if(!res.ok)throw new Error("Slide preview returned HTTP "+res.status);
        source={image:await imageFromBlob(await res.blob()),compatibilityPreview:true,pdfError:pdfError.message||String(pdfError)};
      }
    }else{
      const res=await fetch(slideURL(slide.id),{cache:"no-store"});
      if(!res.ok)throw new Error("Slide image returned HTTP "+res.status);
      source={image:await imageFromBlob(await res.blob())};
    }
    if(version!==state.boardVersion){await nextDoc?.destroy();return;}
    const saved=store.get("paperdesk.classroom.work."+state.room+"."+slide.id,[]);
    const initial=Array.isArray(saved)?saved:saved.marks||[];
    const settings=store.get("paperdesk.classroom.work."+state.room+"."+slide.id+".view",{});
    if(Array.isArray(saved)&&saved.length&&!Object.hasOwn(settings,"scratch"))settings.scratch=true;
    state.current=slide.id;
    studentGraph.restore(store.get(workKey()+".graph",slide.graph));
    $("work").hidden=false;$("workTitle").textContent=slide.label;
    setView("student",slide.graph?"Graph":"Slide");
    if(source.page){
      const pageView=source.page.getViewport({scale:1});
      settings.initialRegion=standardSlideFrame(pageView.width,pageView.height);
      if(settings.initialRegion)delete settings.zoom;
    }
    if(source.compatibilityPreview&&Math.abs(source.image.naturalWidth/source.image.naturalHeight-2)<.02){
      settings.initialRegion=standardSlideFrame(1728,864);delete settings.zoom;
    }
    await studentBoard.setSource(source,initial,settings);
    markStudentWorkDirty(80);
    workStatus(source.compatibilityPreview?"Preview only — native PDF failed: "+source.pdfError+". Please share this message with your teacher.":"Your work is saved in this browser as you draw.");
    if(version!==state.boardVersion){await nextDoc?.destroy();return;}
    const old=studentDocument;studentDocument=nextDoc;if(old)void old.destroy().catch(()=>{});
    store.set("paperdesk.classroom.slide."+state.room,state.current);
    paintSlideList();updateLatest();notice("");
  }catch(error){
    if(version===state.boardVersion){
      state.current=previousSlide;
      notice("Could not load this slide: "+(error.message||"unknown error")+". Tap its page button to retry.");
    }
    await nextDoc?.destroy().catch(()=>{});
    console.error(error);
  }finally{if(version===state.boardVersion)studentLoadingSlide=null;}
}
$("share").onclick=async()=>{
  if(!state.room||state.current===null)return;
  $("share").disabled=true;
  const version=state.boardVersion,slide=state.current;
  try{
    const copy=studentView==="Graph"?studentGraph.snapshot():await studentBoard.snapshot();
    await api(roomPath()+"/submissions",{method:"POST",token:state.participant?.token,body:{slide,name:state.name,participantId:state.participant?.id,image:copy.toDataURL("image/jpeg",.8),
      ...(studentView==="Graph"?{}:{work:{version:1,type:"slide",marks:studentBoard.getMarks(),scratch:studentBoard.getScratch()}})}});
    noteStudentActivity("shared");if(version===state.boardVersion)workStatus("This page was shared with your teacher.");
  }catch(error){if(version===state.boardVersion)workStatus(error.message);}
  finally{$("share").disabled=!state.room;}
};

$("revealGraph").onclick=async()=>{
  $("revealGraph").disabled=true;
  try {
    await api(roomPath()+"/slides",{method:"POST",token:state.token,body:{
      label:"Graph "+($("revealed").children.length+1),graph:teacherGraph.getState(),
      image:teacherGraph.snapshot().toDataURL("image/jpeg",0.85)
    }});
    $("connection").textContent="Graph revealed";void refresh();
  }catch(error){notice(error.message);}
  finally{$("revealGraph").disabled=false;}
};

const presentGraphButton=button("Present graph on clean screen",()=>{presentedKey="graph";lockedGraphCamera=graphCamera();scheduleGraphPresentation();});
$("teacherGraphPanel").append(presentGraphButton,button("Open clean screen",()=>{$("openPresentation").click();if(!followClean&&!presentationState){presentedKey="graph";lockedGraphCamera=graphCamera();scheduleGraphPresentation();}}));
