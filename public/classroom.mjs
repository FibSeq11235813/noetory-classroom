import {normalizePageGuides} from "./page-guides.mjs";
import {installToolbarPopovers} from "./toolbar-popovers.mjs";
import {installNumericWheel} from "./numeric-wheel.mjs";
import {createAdaptiveFraming} from "./adaptive-frame.mjs";
import {mountParticipation} from "./participation.mjs";
import {createLiveViewport} from "./live-viewport.mjs";
import {capturePresentationTools,watchPresentationTools} from "./presentation-tools.mjs?sync=81";
import {TOOL_CATALOG,defaultToolPolicy,defaultStudentToolPolicy,studentToolPolicy} from "./tool-policy.mjs";
import {savedPageCount,clearPDFAnnotations,choosePDFMemory} from "./pdf-memory.mjs";
import {createClassTimer} from "./class-timer.mjs";
import {icon,iconButton} from "./ui-icons.mjs";
import {frameForPage,preferredSlideFrame,standardSlideFrame} from "./presentation-frame.mjs?sync=84";
import {createGraph} from "./graph.mjs?sync=814";
import {createWhiteboard,loadPDF,bytesToBase64} from "./whiteboard.mjs?sync=816";
import {paintMark,loadMarkImages,saveAnnotation} from "./marks.mjs";
let sessionTools=defaultStudentToolPolicy();
const $=id=>document.getElementById(id);
installNumericWheel(document);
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
let studentView="Slide",teacherView="Slide",studentSlideNeedsFit=false;
function setView(role,view){
  const graph=view==="Graph"&&(role!=="student"||sessionTools.graph);
  $(role+"GraphPanel").hidden=!graph;
  $(role+"SlidePanel").hidden=graph;
  if(role==="teacher"){$(graph?"pdfSlideTitleOptions":"teacherGraphOptions").hidePopover?.();$("teacherPdfNav").hidden=graph;$("teacherGraphActions").hidden=!graph;teacherView=graph?"Graph":"Slide";if(followClean)requestAnimationFrame(()=>followActiveCanvas());}
  $(role+"GraphTab").setAttribute("aria-pressed",String(graph));
  $(role+"SlideTab").setAttribute("aria-pressed",String(!graph&&(role!=="teacher"||!teacherBoardTitle)));
  if(role==="teacher")$("teacherBoardTab").setAttribute("aria-pressed",String(!graph&&!!teacherBoardTitle));
  if(role==="student"){
    if(state.role==="student")noteStudentActivity("navigating");
    studentView=graph?"Graph":"Slide";
    $("downloadStudentWork").hidden=graph;
    if(!graph&&studentSlideNeedsFit){
      const slide=state.current;
      requestAnimationFrame(()=>{
        if(state.current!==slide||studentView!=="Slide"||!studentSlideNeedsFit)return;
        studentSlideNeedsFit=false;
        studentBoard.fitDefaultView();
      });
    }
    markStudentWorkDirty(160);
  }

}
for(const role of ["teacher","student"]){
  for(const view of ["Slide","Graph"])$(role+view+"Tab").onclick=()=>{
    if(role==="teacher"&&view==="Slide"&&teacherBoardTitle){
      if(parkedSlides)void activateTeacherDocument(parkedSlides);
      return;
    }
    setView(role,view);
    if(role==="student"&&state.current!==null&&studentView===view)store.set(workKey()+".tab",view);
  };
}
const teacherKey="paperdesk.classroom.teacher";
const teacherToolDefaultsKey="paperdesk.teacher.studentTools";
const notice=text=>{$("notice").textContent=text;};
const studentStorageWarning="Browser storage is unavailable. Keep this page open to preserve your work.";
const workStatus=text=>{
  const status=$("workStatus");
  if(status.textContent!==text)status.textContent=text;
};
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
const revealedSlideSearch=$("revealedSlideSearch");
revealedSlideSearch.oninput=filterRevealedSlides;
function filterRevealedSlides(){
  const slides=$("revealed").children;
  const query=revealedSlideSearch.value.trim().toLowerCase();
  let matches=0;
  for(const slide of slides){
    slide.hidden=!slide.textContent.toLowerCase().includes(query);
    if(!slide.hidden)matches++;
  }
  revealedSlideSearch.hidden=!slides.length;
  const status=$("revealedSlideStatus");
  const message=!slides.length?"No slides revealed yet.":!matches?"No matching slides.":"";
  if(status.textContent!==message)status.textContent=message;
  status.hidden=!message;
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
$("entryHeading").textContent=studentEntry?"Join your class":teacherEntry?"Teacher workspace":"Noetory Classroom";
const appearanceKey="paperdesk.classroom.appearance";
const appearanceControls=[];
const appearanceTemplate=$("classroomAppearanceTemplate");
for(const options of document.querySelectorAll("[data-classroom-options]")){
  const label=appearanceTemplate.content.firstElementChild.cloneNode(true);
  options.prepend(label);
  appearanceControls.push(label.querySelector("select"));
}
function applyClassroomAppearance(value){
  const appearance=value==="blueprint"?"blueprint":"instrument";
  document.documentElement.dataset.appearance=appearance;
  for(const control of appearanceControls)control.value=appearance;
}
applyClassroomAppearance(store.get(appearanceKey));
for(const control of appearanceControls)control.onchange=()=>{
  applyClassroomAppearance(control.value);
  store.set(appearanceKey,control.value);
};
document.title=(studentEntry?"Join a class":teacherEntry?"Teacher access":"Classroom")+" · Noetory Classroom";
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
    const savedTools=store.get(teacherToolDefaultsKey);
    if(savedTools&&typeof savedTools==="object"){
      const tools=defaultStudentToolPolicy();
      for(const key of Object.keys(tools))if(typeof savedTools[key]==="boolean")tools[key]=savedTools[key];
      if(!await saveClassTools(tools))notice("Class started. Could not apply the saved Student tools defaults.");
    }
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
  revealedSlideSearch.value="";
  $("graphSlideTitle").value="";
  $("pdfSlideTitle").value="";
  $("pdfSlideTitleOptions").hidePopover?.();
  resetSharedWorkFilters();
  $("revealed").replaceChildren();
  filterRevealedSlides();
  $("teacherTitle").textContent=data.title;
  $("roomCode").textContent=room.code;
  $("copyClassCode").setAttribute("aria-label",`Copy class code ${room.code}`);
  $("joinLink").value=joinAddress(room.code);
  connectPresentation(room.code);
  teacherTimer.reset();teacherTimer.sync(data.timer,data._serverNow);syncCleanTimer(data.timer,data._serverNow);applyClassTools(data.tools);
  show("teacher");
  void refresh();
}
$("copy").onclick=async()=>{
  const field=$("joinLink");
  try {await navigator.clipboard.writeText(field.value);$("connection").textContent="Student link copied";}
  catch {$("classPanel").hidden=false;$("classPanelToggle").setAttribute("aria-expanded","true");field.select();notice("Copy the selected student link.");}
};
$("copyClassCode").onclick=async()=>{
  if(!state.room)return;
  try{
    await navigator.clipboard.writeText(state.room);
    $("connection").textContent="Class code copied";
  }catch{
    const range=document.createRange();
    range.selectNodeContents($("roomCode"));
    const selection=window.getSelection();
    if(selection){selection.removeAllRanges();selection.addRange(range);}
    notice("Select and copy the class code, or read it aloud.");
  }
};
$("end").onclick=async()=>{
  if(!confirm("End this class and delete its revealed slides and shared submissions from the server?")) return;
  $("end").disabled=true;
  try {await api(roomPath(),{method:"DELETE",token:state.token});store.remove(teacherKey);location.href="/teach";}
  catch(error){notice(error.message);}
  finally{$("end").disabled=false;}
};


let pdfBytes,fileKey,teacherBoardTitle="",currentTeacherKey=null,presentedKey=null,presentationState=null,presentationTimer,inkPresentationTimer;
let parkedSlides=null,parkedBoard=null;
const guideChoices=new Map();
function savePageGuides(key,value){
  guideChoices.set(key,value);
  store.set("paperdesk.teacher.guides."+key,value);
}
let presentName,presentationChannel,presentationRoom,presentationWindow,cleanTimerState=null;
function connectPresentation(room){
  if(presentationRoom===room)return;
  presentationChannel?.close();
  presentationRoom=room;
  const saved=history.state?.paperdeskCleanScreen;
  if(saved?.room===room&&/^[a-f0-9]{32}$/.test(saved.name)){
    presentName=saved.name;
  }else{
    presentName=Array.from(crypto.getRandomValues(new Uint8Array(16)),value=>value.toString(16).padStart(2,"0")).join("");
    try{
      history.replaceState({...history.state,paperdeskCleanScreen:{room,name:presentName}},"");
    }catch{/* The clean screen can still work until this page reloads. */}
  }
  presentationChannel=new BroadcastChannel("paperdesk-present-"+presentName);
  presentationChannel.onmessage=({data})=>{
    if(data.type!=="ready"||state.room!==room)return;
    if(presentationState)presentationChannel.postMessage(presentationState);
    sendPresentationTools();
    if(cleanTimerState)presentationChannel.postMessage(cleanTimerState);
  };
}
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
  if(!saved)workStatus(studentStorageWarning);
  else if($("workStatus").textContent===studentStorageWarning)workStatus("");
  markStudentWorkDirty(120);
},onPreview:previewStudentWork});
const presentationGuide=()=>currentTeacherKey===presentedKey?teacherBoard.getToolOverlay():null;
const scheduleToolPresentation=watchPresentationTools($("teacherBoard"),data=>presentationChannel?.postMessage(data),presentationGuide);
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
permissionsPanel.innerHTML='<h2>Student tools</h2><p>Changes apply to everyone in this session. Existing drawings remain visible.</p><div class="tool-master-actions"><button data-mode="all">Enable all</button><button data-mode="drawing">Drawing only</button><button data-mode="geometry">Geometry</button><button data-mode="graphing">Graphing</button><button data-mode="probability">Probability</button><button data-mode="none">Disable all</button></div><div class="tool-permissions"></div><div class="tool-master-actions"><button type="button" class="save-tool-defaults">Save as default</button><button type="button" class="clear-tool-defaults" hidden>Clear default</button></div><p class="tool-policy-status" role="status"></p>';
$("toolPanel").append(permissionsPanel);
const policyStatus=permissionsPanel.querySelector(".tool-policy-status"),policyInputs=new Map();let savingPolicy=false;
const clearToolDefaults=permissionsPanel.querySelector(".clear-tool-defaults");
clearToolDefaults.hidden=!store.get(teacherToolDefaultsKey);
permissionsPanel.querySelector(".save-tool-defaults").onclick=()=>{
 const saved=store.set(teacherToolDefaultsKey,sessionTools);
 if(saved)clearToolDefaults.hidden=false;
 policyStatus.textContent=saved?"Saved for new classes in this browser.":"Could not save defaults in this browser.";
};
clearToolDefaults.onclick=()=>{
 store.remove(teacherToolDefaultsKey);
 clearToolDefaults.hidden=!store.get(teacherToolDefaultsKey);
 policyStatus.textContent=clearToolDefaults.hidden?"New classes will use the standard defaults.":"Could not clear the saved defaults.";
};
for(const [key,title] of Object.entries(TOOL_CATALOG)){
  const label=document.createElement("label"),input=document.createElement("input");input.type="checkbox";input.checked=true;
  label.append(input,document.createTextNode(title));permissionsPanel.querySelector(".tool-permissions").append(label);policyInputs.set(key,input);
  input.onchange=()=>saveClassTools({...sessionTools,[key]:input.checked});
}
const lessonTools={
 geometry:["select","point","coordinatePlane","compass","protractor","ruler","pan","zoom"],
 graphing:["graph","coordinatePlane","point","select","pan","zoom"],
 probability:["coin","dice","spinner","random","counter","tree"]
};
for(const b of permissionsPanel.querySelectorAll("[data-mode]"))b.onclick=()=>{
 const mode=b.dataset.mode;
 const tools=mode==="all"?defaultToolPolicy():defaultStudentToolPolicy();
 if(mode==="none")for(const key of Object.keys(tools))tools[key]=false;
 for(const key of lessonTools[mode]??[])tools[key]=true;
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
 try{const result=await api(roomPath(),{method:"PATCH",token:state.token,body:{tools}});sessionTools=result.tools;policyStatus.textContent="Student tools updated.";return true;}
 catch(error){policyStatus.textContent=error.message;return false;}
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
  presentedKey=currentTeacherKey;presentationState={type:"source",sourceKey:presentedKey,...scene,label:teacherPageLabel(state.page)};
  presentationChannel.postMessage(presentationState);sendPresentationTools();
  $("connection").textContent="Presenting "+$("sourcePage").textContent;
}
$("presentPage").onclick=presentCurrentPage;
function teacherPageLabel(page){
  if(!teacherBoardTitle)return "Page "+page;
  return state.pdf?.numPages>1?`${teacherBoardTitle} · Page ${page}`:teacherBoardTitle;
}
function parkTeacherDocument(){
  if(!state.pdf)return;
  const source=teacherBoard.getSource();
  const view=source?.bytes===pdfBytes&&source.pageNumber===state.page?teacherBoard.capturePageView():undefined;
  const entry={pdf:state.pdf,bytes:pdfBytes,key:fileKey,page:state.page,title:teacherBoardTitle,view};
  if(entry.title)parkedBoard=entry;
  else parkedSlides=entry;
}
async function activateTeacherDocument(entry){
  if(state.pdf===entry.pdf){setView("teacher","Slide");return;}
  parkTeacherDocument();
  state.pdf=entry.pdf;state.page=entry.page;
  pdfBytes=entry.bytes;fileKey=entry.key;teacherBoardTitle=entry.title;
  teacherPageReady=false;
  setView("teacher","Slide");
  await renderPage(entry.view);
}
function updatePageGuides(value){
  if(!teacherPageReady||!fileKey)return;
  savePageGuides(fileKey,value);
  $("pageGuides").value=value;
  if(teacherBoardTitle)$("boardTemplate").value=value;
  teacherBoard.setPageGuides(value);
  if(presentationState&&presentedKey===currentTeacherKey){
    presentationState.guides=value;
    presentationChannel.postMessage({type:"guides",sourceKey:presentedKey,guides:value});
  }
}
$("pageGuides").onchange=event=>updatePageGuides(event.currentTarget.value);
$("boardTemplate").onchange=event=>{
  if(teacherBoardTitle)updatePageGuides(event.currentTarget.value);
  else if(parkedBoard)savePageGuides(parkedBoard.key,event.currentTarget.value);
};
$("teacherBoardTab").onclick=()=>{
  if(teacherBoardTitle)setView("teacher","Slide");
  else if(parkedBoard)void activateTeacherDocument(parkedBoard);
  else $("boardTemplateForm").requestSubmit();
};
async function openPDF(file) {
  if(!file)return;
  if(file.size>80_000_000){notice("Choose a PDF under 80 MB.");return;}
  const version=++state.render;
  $("pageJump").disabled=true;
  for(const id of ["reveal","prev","next","presentPage","downloadPDF","downloadDeck"])$(id).disabled=true;
  $("sourcePage").textContent="Opening…";
  try {
    const bytes=await file.arrayBuffer();
    const hash=await crypto.subtle.digest("SHA-256",bytes);
    const key=Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,"0")).join("");
    const pdf=await loadPDF(bytes);
    if(version!==state.render){await pdf.destroy();return;}
    const savedPage=store.get("paperdesk.teacher.lastPage."+key);
    let page=Number.isInteger(savedPage)&&savedPage>=1&&savedPage<=pdf.numPages?savedPage:1;
    const count=savedPageCount(key);
    if(count){
      const choice=await choosePDFMemory(count);
      if(version!==state.render){await pdf.destroy();return;}
      if(choice==="cancel"){await pdf.destroy();if(state.pdf)await renderPage();else $("sourcePage").textContent="No PDF open";return;}
      if(choice==="fresh"){currentTeacherKey=null;clearPDFAnnotations(key);page=1;}
    }
    const previous=teacherBoardTitle?parkedSlides?.pdf:state.pdf;
    await activateTeacherDocument({pdf,bytes,key,page,title:""});
    parkedSlides=null;
    if(previous)void previous.destroy().catch(()=>{});
  }catch(error){
    notice("Could not open that PDF. Try a readable, unprotected file.");console.error(error);
    if(version===state.render&&state.pdf)await renderPage();
  }
}
$("boardTemplateForm").onsubmit=async event=>{
  event.preventDefault();
  const trigger=$("openBlankBoard");
  if(trigger.disabled)return;
  const pageCount=Number($("boardTemplatePages").value),guides=$("boardTemplate").value;
  const session=state.sessionVersion,render=state.render;
  trigger.disabled=true;
  try{
    if(teacherBoardTitle)setView("teacher","Slide");
    else if(parkedBoard)await activateTeacherDocument(parkedBoard);
    else{
      const blank=await globalThis.PDFLib.PDFDocument.create();
      blank.setTitle("Noetory Classroom auxiliary board");blank.setSubject(crypto.randomUUID());
      for(let index=0;index<pageCount;index++)blank.addPage([960,540]);
      const bytes=(await blank.save()).buffer;
      const pdf=await loadPDF(bytes);
      if(session!==state.sessionVersion||render!==state.render){await pdf.destroy();return;}
      const key="board-"+crypto.randomUUID();
      savePageGuides(key,guides);
      await activateTeacherDocument({pdf,bytes,key,page:1,title:"Auxiliary board"});
      $("boardTemplatePages").disabled=true;
    }
    const menu=trigger.closest("details");
    if(menu.open){menu.open=false;$("teacherBoardTab").focus({preventScroll:true});}
  }catch(error){notice(error.message||"Could not open the auxiliary board.");}
  finally{trigger.disabled=false;}
};
$("pdf").onchange=event=>{
  const input=event.currentTarget,file=input.files[0];
  input.value="";
  void openPDF(file);
};
$("example").onclick=async()=>{
  try{const res=await fetch("/example.pdf");if(!res.ok)throw new Error("Example unavailable.");await openPDF(await res.blob());}
  catch(error){notice(error.message);}
};
async function renderPage(savedView){
  teacherPageReady=false;const version=++state.render;
  for(const id of ["prev","next","reveal","presentPage","downloadPDF","downloadDeck","pageGuides","teacherSlideTab","teacherBoardTab"])$(id).disabled=true;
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
    const guides=normalizePageGuides(guideChoices.get(fileKey)??store.get("paperdesk.teacher.guides."+fileKey));
    await teacherBoard.setSource({page,bytes:pdfBytes,pageNumber:state.page},savedView?.marks??saved.marks??[],{...savedView,crop,guides});
    if(version!==state.render)return;
    store.set("paperdesk.teacher.lastPage."+fileKey,state.page);
    $("sourcePage").textContent=state.pdf.numPages>1?teacherPageLabel(state.page)+" / "+state.pdf.numPages:teacherPageLabel(state.page);
    $("boardTemplateTitle").textContent=teacherBoardTitle;
    $("pageGuides").value=guides;
    $("pageGuides").disabled=false;
    if(teacherBoardTitle)$("boardTemplate").value=guides;
    $("pageTotal").textContent="of "+state.pdf.numPages;
    $("pageJump").disabled=false;$("pageJump").max=state.pdf.numPages;$("pageJump").value=state.page;
    $("prev").disabled=state.page<=1;$("next").disabled=state.page>=state.pdf.numPages;
    $("reveal").disabled=$("presentPage").disabled=$("downloadPDF").disabled=false;
    $("downloadDeck").disabled=exportingDeck||state.pdf.numPages<2;notice("");
    teacherPageReady=true;if(followClean&&teacherView==="Slide")presentCurrentPage();
    // With follow off, browsing remains private until Present is clicked.
  }catch(error){if(version===state.render)notice("Could not render this page.");console.error(error);}
  finally{if(version===state.render){$("teacherSlideTab").disabled=!!teacherBoardTitle&&!parkedSlides;$("teacherBoardTab").disabled=false;}}
}
const flyouts=[["classPanelToggle","classPanel"],["toolPanelToggle","toolPanel"],["sharedPanelToggle","sharedPanel"]];
function closeFlyouts({restoreFocus=false}={}){
  for(const [buttonId,panelId] of flyouts){
    const panel=$(panelId),button=$(buttonId);
    const restore=restoreFocus&&!panel.hidden&&panel.contains(document.activeElement);
    panel.hidden=true;
    button.setAttribute("aria-expanded","false");
    if(restore)button.focus({preventScroll:true});
  }
}
for(const [buttonId,panelId] of flyouts){
  const trigger=$(buttonId),panel=$(panelId);
  const close=document.createElement("button");
  close.type="button";
  close.className="flyout-close";
  close.textContent="Close ×";
  close.onclick=()=>{
    closeFlyouts();
    trigger.focus({preventScroll:true});
  };
  panel.prepend(close);
  trigger.onclick=event=>{
    const open=panel.hidden;
    closeFlyouts();
    panel.hidden=!open;
    trigger.setAttribute("aria-expanded",String(open));
    if(open&&event.detail===0)close.focus({preventScroll:true});
  };
}
const picker=mountParticipation($("participationDialog"),{room:()=>state.room,joined:()=>lastTeacherStudents.map(s=>s.name)});
$("pickerToggle").onclick=()=>{closeFlyouts();picker.open();};
// Reuse existing horizontal control bars rather than adding a dedicated row.
const focusExitButtons=[ $("teacherBoard").querySelector(".board-footer"), $("teacherGraph").querySelector(".graph-navigation") ].map((bar,index)=>{
  const exit=document.createElement("button");exit.type="button";exit.id=index?"restoreGraphWorkspace":"restoreWorkspace";exit.className="focus-exit";exit.textContent="Exit workspace focus";exit.hidden=true;exit.onclick=()=>focusWorkspace(false);bar.append(exit);return exit;
});
const openToolbarPopover=()=>("popover" in HTMLElement.prototype?document.querySelector(".toolbar-popover:popover-open"):null);
function focusWorkspace(on){if(on)openToolbarPopover()?.hidePopover();document.body.classList.toggle('workspace-focus',on);$("focusWorkspace").setAttribute('aria-pressed',String(on));for(const exit of focusExitButtons)exit.hidden=!on;closeFlyouts();}
$("focusWorkspace").onclick=()=>focusWorkspace(true);
installToolbarPopovers(document.querySelector(".teacher-workbar"));
const toolbarMenus=[...document.querySelectorAll(
  "details.classroom-options,details.student-slide-actions"
)];
document.addEventListener("pointerdown",event=>{
  for(const menu of toolbarMenus){
    if(menu.open&&!menu.contains(event.target))menu.open=false;
  }
},true);
window.addEventListener("keydown",event=>{
  if(event.defaultPrevented||event.key!=="Escape"||(document.querySelector("dialog[open]")||openToolbarPopover()))return;
  const menu=toolbarMenus.find(item=>item.open&&item.contains(document.activeElement));
  if(menu){
    event.preventDefault();
    menu.open=false;
    menu.querySelector("summary").focus({preventScroll:true});
  }else if(document.body.classList.contains("workspace-focus")){
    focusWorkspace(false);
  }else closeFlyouts({restoreFocus:true});
});
$("pageJump").onchange=()=>{
  if(!state.pdf)return;
  const next=Math.max(1,Math.min(state.pdf.numPages,Math.round(Number($("pageJump").value)||1)));
  $("pageJump").value=next;if(next!==state.page){state.page=next;void renderPage();}
};
for(const [id,name] of [["prev","left"],["next","right"],["classPanelToggle","users"],["toolPanelToggle","usersGear"],["sharedPanelToggle","usersDoc"],["pickerToggle","shuffle"],["focusWorkspace","fit"]])iconButton($(id),name);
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
$("prev").setAttribute("aria-keyshortcuts","PageUp");
$("next").setAttribute("aria-keyshortcuts","PageDown");
window.addEventListener("keydown",event=>{
  if(event.defaultPrevented||event.repeat||event.isComposing||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return;
  if(state.role!=="teacher"||teacherView!=="Slide"||(document.querySelector("dialog[open]")||openToolbarPopover()))return;
  if(event.target instanceof Element&&event.target.closest("input,textarea,select,[contenteditable]"))return;
  if(event.key!=="PageUp"&&event.key!=="PageDown")return;
  const control=$(event.key==="PageUp"?"prev":"next");
  if(control.disabled)return;
  event.preventDefault();
  control.click();
});

$("reveal").onclick=async()=>{
  const page=state.page;
  const title=$("pdfSlideTitle"),enteredTitle=title.value;
  const label=enteredTitle.trim()||teacherPageLabel(page);
  $("reveal").disabled=true;
  try{
    const [native,image]=await Promise.all([teacherBoard.nativePDF(),teacherBoard.snapshot()]);
    if(native.length>8*1024*1024)throw new Error("This native PDF page exceeds the 8 MB upload limit. It has not been compressed.");
    await api(roomPath()+"/slides",{method:"POST",token:state.token,body:{
      label,pdf:bytesToBase64(native),image:image.toDataURL("image/jpeg",.8)
    }});
    if(title.value===enteredTitle){
      title.value="";
      const options=$("pdfSlideTitleOptions");
      if(!options.contains(document.activeElement))options.hidePopover?.();
    }
    $("connection").textContent="Native PDF page "+page+" revealed";void refresh();
  }catch(error){notice(error.message);}
  finally{if(page===state.page)$("reveal").disabled=false;}
};
function downloadPDFFile(bytes,filename){
  const url=URL.createObjectURL(new Blob([bytes],{type:"application/pdf"}));
  const link=document.createElement("a");
  link.href=url;link.download=filename;link.click();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}
$("downloadPDF").onclick=async()=>{
  const trigger=$("downloadPDF"),page=state.page;
  trigger.disabled=true;
  try{downloadPDFFile(await teacherBoard.nativePDF(),`Paperdesk-page-${page}.pdf`);}
  catch(error){notice(error.message);}
  finally{trigger.disabled=$("pageJump").disabled||!teacherPageReady;}
};
let exportingDeck=false;
$("downloadDeck").onclick=async event=>{
  const trigger=event.currentTarget;
  if(exportingDeck||!teacherPageReady||!pdfBytes||state.pdf.numPages<2)return;
  const bytes=pdfBytes,activePage=state.page,activeMarks=teacherBoard.getMarks();
  const marksByPage=Array.from({length:state.pdf.numPages},(_,index)=>{
    const page=index+1;
    return page===activePage?activeMarks:store.get(`paperdesk.teacher.${fileKey}.${page}`,{marks:[]}).marks||[];
  });
  exportingDeck=true;
  trigger.disabled=true;
  let reader;
  try{
    const pdf=await globalThis.PDFLib.PDFDocument.load(bytes,{updateMetadata:false});
    for(const [index,marks] of marksByPage.entries()){
      if(!marks.length)continue;
      reader??=await loadPDF(bytes);
      const page=await reader.getPage(index+1);
      const view=page.getViewport({scale:1}),pointsPerUnit=view.width/1000;
      const outputPage=pdf.getPage(index);
      for(const mark of marks){
        await saveAnnotation(pdf,outputPage,mark,point=>
          view.convertToPdfPoint(point.x*pointsPerUnit,point.y*pointsPerUnit));
      }
    }
    downloadPDFFile(await pdf.save(),"Noetory-annotated-deck.pdf");
  }catch(error){notice(error.message||"Could not download the annotated deck.");}
  finally{
    exportingDeck=false;
    trigger.disabled=$("pageJump").disabled||!teacherPageReady||!state.pdf||state.pdf.numPages<2;
    if(reader)void reader.destroy().catch(()=>{});
  }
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
  studentFeedbackReadAt=Number(store.get("paperdesk.feedback.seen."+code,0))||0;
  updateStudentFeedbackBadge(0);
  Object.assign(state,{role:"student",room:code,name,participant:null,workDirty:false,workRevision:0});
  await ensureParticipant(code,name);
  $("share").disabled=false;
  const savedBookmarks=store.get(studentBookmarksKey(),[]);
  studentBookmarks=new Set(Array.isArray(savedBookmarks)?savedBookmarks:[]);
  resetStudentSlideFilters();
  $("studentSlideFilters").open=false;
  studentSlidesToggle.hidden=true;
  setStudentSlidesOpen(true);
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
let latestStudentFeedback=[],studentFeedbackReadAt=0;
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
      if(state.participant){
        try{
          const room=state.room,participant=state.participant;
          const {feedback}=await api(participantPath(participant.id)+"/feedback",{token:participant.token});
          if(version===state.sessionVersion&&room===state.room&&participant===state.participant){
            latestStudentFeedback=feedback;
            updateStudentFeedback();
            syncSlideSelection();
          }
        }catch{/* The next poll can retry. */}
      }
    } else {
      list($("revealed"),data.slides,slide=>slide.label);
      filterRevealedSlides();
      const {submissions}=await api(roomPath()+"/submissions",{token:state.token});
      if(version!==state.sessionVersion)return;
      sharedSubmissions=submissions;
      sharedSlideNames=new Map(data.slides.map(slide=>[slide.id,slide.label]));
      renderSharedWork();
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
let sharedSubmissions=[],sharedSlideNames=new Map(),sharedReviewOrder=[],unreviewedOnly=false;
const sharedGroupExpansion=new Map();
const showAllSubmissions=$("showAllSubmissions"),showUnreviewedSubmissions=$("showUnreviewedSubmissions");
const startSharedReview=$("startSharedReview");
startSharedReview.onclick=()=>{
  const item=sharedReviewOrder[0];
  if(!unreviewedOnly||!item||!state.room)return;
  void viewSubmission(item,sharedSlideNames.get(item.slide),startSharedReview);
};
const sharedSlideFilter=$("sharedSlideFilter");
sharedSlideFilter.onchange=renderSharedWork;
const sharedStudentSearch=$("sharedStudentSearch");
sharedStudentSearch.oninput=renderSharedWork;
const clearSharedWorkFilters=$("clearSharedWorkFilters");
function resetSharedWorkFilters(){
  sharedStudentSearch.value="";
  sharedSlideFilter.value="";
  unreviewedOnly=false;
}
clearSharedWorkFilters.onclick=()=>{
  resetSharedWorkFilters();
  renderSharedWork();
  sharedStudentSearch.focus({preventScroll:true});
};
for(const [control,unreviewed] of [[showAllSubmissions,false],[showUnreviewedSubmissions,true]]){
  control.onclick=()=>{
    unreviewedOnly=unreviewed;
    renderSharedWork();
  };
}
function renderSharedWork(){
  const inbox=$("inbox"),empty=$("shareEmpty");
  const slideKey=JSON.stringify([...sharedSlideNames]);
  if(sharedSlideFilter.dataset.key!==slideKey){
    const previous=sharedSlideFilter.value;
    const labels=new Map();
    for(const name of sharedSlideNames.values())labels.set(name,(labels.get(name)||0)+1);
    const options=[...sharedSlideNames].map(([id,name],index)=>
      new Option(labels.get(name)>1?`${name} (reveal ${index+1})`:name,String(id)));
    sharedSlideFilter.replaceChildren(new Option("All slides",""),...options);
    sharedSlideFilter.value=options.some(option=>option.value===previous)?previous:"";
    sharedSlideFilter.dataset.key=slideKey;
  }
  sharedSlideFilter.disabled=sharedSlideNames.size===0;
  const selectedSlide=sharedSlideFilter.value;
  const studentQuery=sharedStudentSearch.value.trim().toLowerCase();
  clearSharedWorkFilters.hidden=!unreviewedOnly&&!selectedSlide&&!sharedStudentSearch.value;
  const matching=sharedSubmissions.filter(item=>
    (!selectedSlide||String(item.slide)===selectedSlide)&&
    (!studentQuery||item.name.toLowerCase().includes(studentQuery)));
  const unreviewed=matching.filter(item=>!item.feedback_time||item.time>item.feedback_time);
  const items=unreviewedOnly?unreviewed:matching;
  startSharedReview.hidden=!unreviewedOnly||items.length===0;
  const label=`Needs feedback (${unreviewed.length})`;
  if(showUnreviewedSubmissions.textContent!==label)showUnreviewedSubmissions.textContent=label;
  showAllSubmissions.setAttribute("aria-pressed",String(!unreviewedOnly));
  showUnreviewedSubmissions.setAttribute("aria-pressed",String(unreviewedOnly));
  const key=JSON.stringify([state.room,unreviewedOnly,selectedSlide,!!studentQuery,!!matching.length,items.map(item=>[item,sharedSlideNames.get(item.slide)])]);
  if(inbox.dataset.key===key)return;
  inbox.dataset.key=key;
  empty.hidden=items.length>0;
  empty.textContent=matching.length?"All shared work has feedback."
    :studentQuery?"No shared work matches this student search."
    :selectedSlide?"No work has been shared for this slide.":"Student pages appear here when shared.";
  for(const details of inbox.querySelectorAll("details"))sharedGroupExpansion.set(details.dataset.student,details.open);
  const focused=document.activeElement;
  const focusKey=inbox.contains(focused)?focused.dataset.inboxFocus:null;
  const groups=new Map();
  for(const item of items){
    const student=item.participant_id||"legacy:"+item.name;
    if(!groups.has(student))groups.set(student,[]);
    groups.get(student).push(item);
  }
  sharedReviewOrder=[...groups.values()].flat();
  inbox.replaceChildren(...[...groups].map(([student,submissions])=>{
    const details=document.createElement("details"),summary=document.createElement("summary"),entries=document.createElement("ul");
    details.dataset.student=student;
    details.open=sharedGroupExpansion.get(student)??(groups.size===1);
    summary.textContent=`${submissions[0].name} (${submissions.length})`;
    const pending=submissions.filter(item=>!item.feedback_time).length;
    if(pending&&!unreviewedOnly){
      const badge=document.createElement("span");
      badge.className="shared-pending-count";
      badge.textContent=`${pending} to review`;
      summary.append(" ",badge);
    }
    summary.dataset.inboxFocus="student:"+student;
    list(entries,submissions,item=>{
      const slide=sharedSlideNames.get(item.slide)||"Slide";
      const time=new Date(item.time).toLocaleTimeString([],{hour:"numeric",minute:"2-digit"});
      const action=button(`${slide} · ${time}${item.feedback_time?(item.time>item.feedback_time?" · Updated":" · Reviewed"):""}`,event=>void viewSubmission(item,slide,event.currentTarget));
      action.dataset.inboxFocus="submission:"+item.id;
      return action;
    });
    details.append(summary,entries);
    return details;
  }));
  if(focusKey)focusSharedWork(focusKey);
  syncSubmissionNavigation();
}
function focusSharedWork(key){
  const same=[...$("inbox").querySelectorAll("[data-inbox-focus]")].find(element=>element.dataset.inboxFocus===key);
  (same||(unreviewedOnly?showUnreviewedSubmissions:showAllSubmissions)).focus({preventScroll:true});
}
let submissionDocument,submissionGeneration=0,activeSubmission=null,submissionLoading=false,submissionOpener=null;
const nextSubmissionButton=$("nextSubmission");
function nextSharedSubmission(){
  if(!state.room||!activeSubmission||submissionLoading)return null;
  const index=sharedReviewOrder.findIndex(item=>item.id===activeSubmission.id);
  const next=sharedReviewOrder[index+1];
  return next&&sharedSubmissions.find(item=>item.id===next.id);
}
function syncSubmissionNavigation(){
  nextSubmissionButton.setAttribute("aria-disabled",String(!nextSharedSubmission()));
}
nextSubmissionButton.onclick=()=>{
  const next=nextSharedSubmission();
  if(next)void viewSubmission(next,sharedSlideNames.get(next.slide),submissionOpener);
};
const savingFeedback=new Map(),feedbackDrafts=new Map();
const feedbackSaveKey=(room,id)=>`${room}:${id}`;
function updateStudentFeedback(){
  const dialog=$("studentFeedbackDialog");
  if(dialog.open){
    renderStudentFeedback(dialog);
  }
  if(dialog.open&&!feedbackCurrentSlideOnly.checked){
    const readAt=latestStudentFeedback.reduce((latest,item)=>Math.max(latest,item.feedback_time),studentFeedbackReadAt);
    if(readAt>studentFeedbackReadAt){
      studentFeedbackReadAt=readAt;
      if(state.room)store.set("paperdesk.feedback.seen."+state.room,readAt);
    }
  }
  const unread=latestStudentFeedback.filter(item=>item.feedback_time>studentFeedbackReadAt).length;
  updateStudentFeedbackBadge(unread);
}
function updateStudentFeedbackBadge(unread){
  const trigger=$("studentFeedback"),badge=$("studentFeedbackUnread");
  const label=unread?`Teacher feedback (${unread} unread)`:"Teacher feedback";
  if(trigger.getAttribute("aria-label")!==label)trigger.setAttribute("aria-label",label);
  const count=unread>99?"99+":String(unread);
  if(badge.textContent!==count)badge.textContent=count;
  badge.hidden=unread===0;
}
const feedbackCurrentSlideOnly=$("feedbackCurrentSlideOnly");
feedbackCurrentSlideOnly.onchange=updateStudentFeedback;
function renderStudentFeedback(dialog){
  const list=$("studentFeedbackList");
  const currentOnly=feedbackCurrentSlideOnly.checked;
  const entries=latestStudentFeedback
    .filter(item=>!currentOnly||String(item.slide)===String(state.current))
    .map(item=>({item,slide:state.slides.find(slide=>slide.id===item.slide)}));
  const key=JSON.stringify([currentOnly,!!state.room,entries]);
  if(list.dataset.key===key)return;
  list.dataset.key=key;
  const focused=document.activeElement?.dataset.feedbackId;
  list.replaceChildren();
  if(!entries.length){list.textContent=currentOnly?"No feedback for this slide yet.":"No feedback yet.";return;}
  for(const {item,slide} of entries){
    const row=document.createElement("article"),title=document.createElement("strong");
    const rating=item.rating==="up"?"Good work":item.rating==="down"?"Needs another look":"Feedback";
    title.textContent=(slide?.label||"Slide")+" · "+rating;
    row.append(title);
    if(item.comment){
      const comment=document.createElement("p");
      comment.textContent=item.comment;
      row.append(comment);
    }
    if(slide&&state.room){
      const action=button(`Open ${slide.label}`,()=>{
        dialog.close();
        if(slide.id!==state.current)void loadSlide(slide);
      });
      action.dataset.feedbackId=String(item.id);
      row.append(action);
    }
    list.append(row);
  }
  if(focused)[...list.querySelectorAll("button")].find(action=>action.dataset.feedbackId===focused)?.focus({preventScroll:true});
}
$("studentFeedback").onclick=()=>{
  feedbackCurrentSlideOnly.checked=false;
  feedbackCurrentSlideOnly.parentElement.hidden=state.current===null;
  $("studentFeedbackDialog").showModal();
  updateStudentFeedback();
};
function syncFeedbackEditor(){
  syncSubmissionNavigation();
  const pending=activeSubmission&&savingFeedback.has(feedbackSaveKey(state.room,activeSubmission.id));
  const disabled=!state.room||!activeSubmission||submissionLoading||pending;
  for(const id of ["feedbackRating","feedbackComment","saveFeedback"])$(id).disabled=disabled;
  $("discardFeedbackDraft").hidden=!activeSubmission||!feedbackDrafts.has(feedbackSaveKey(state.room,activeSubmission.id));
  $("discardFeedbackDraft").disabled=disabled;
}
function feedbackEditorValue(){
  return {rating:$("feedbackRating").value,comment:$("feedbackComment").value};
}
function fillFeedbackEditor(feedback){
  $("feedbackRating").value=feedback.rating||"";
  $("feedbackComment").value=feedback.comment||"";
}
function updateFeedbackDraft(){
  if(!state.room||!activeSubmission)return;
  const key=feedbackSaveKey(state.room,activeSubmission.id);
  const draft=feedbackEditorValue();
  const changed=draft.rating!==(activeSubmission.rating||"")||draft.comment!==(activeSubmission.comment||"");
  if(changed)feedbackDrafts.set(key,draft);
  else feedbackDrafts.delete(key);
  const status=changed?"Draft kept in this tab.":"";
  if($("feedbackStatus").textContent!==status)$("feedbackStatus").textContent=status;
  syncFeedbackEditor();
}
$("feedbackRating").onchange=updateFeedbackDraft;
$("feedbackComment").oninput=updateFeedbackDraft;
$("discardFeedbackDraft").onclick=()=>{
  if(!activeSubmission)return;
  fillFeedbackEditor(activeSubmission);
  updateFeedbackDraft();
  $("feedbackComment").focus();
};
$("saveFeedback").onclick=async()=>{
  if($("saveFeedback").disabled||!activeSubmission)return;
  const {room,token,sessionVersion}=state,{id,time:submissionTime}=activeSubmission;
  const key=feedbackSaveKey(room,id);
  const body=feedbackEditorValue();
  const sameSession=()=>room===state.room&&sessionVersion===state.sessionVersion;
  const viewingThisSubmission=()=>sameSession()&&$("viewer").open&&activeSubmission?.id===id;
  savingFeedback.set(key,body);
  syncFeedbackEditor();
  $("feedbackStatus").textContent="Sending feedback…";
  try{
    const result=await api(`/api/rooms/${room}/submissions/${id}`,{method:"PATCH",token,body:{...body,submissionTime}});
    feedbackDrafts.delete(key);
    if(sameSession()){
      const latest=sharedSubmissions.find(item=>item.id===id);
      if(latest)Object.assign(latest,body,{feedback_time:result.feedback_time});
      $("inbox").dataset.key="";
    }
    if(viewingThisSubmission()){
      Object.assign(activeSubmission,body,{feedback_time:result.feedback_time});
      $("feedbackStatus").textContent=result.delivered?"Feedback sent privately.":"Saved for teacher only: this older submission has no student ID.";
    }
  }catch(error){
    if(viewingThisSubmission())$("feedbackStatus").textContent=error.message;
  }finally{
    savingFeedback.delete(key);
    if(viewingThisSubmission())syncFeedbackEditor();
  }
};
const submissionBoard=createWhiteboard($("submissionBoard"),{readOnly:true,autoFitOnResize:false});
async function viewSubmission(item,slide,opener){
  const version=++submissionGeneration;
  submissionBoard.cancelSelection();
  activeSubmission=item;submissionLoading=true;
  const key=feedbackSaveKey(state.room,item.id);
  const pending=savingFeedback.get(key),draft=feedbackDrafts.get(key);
  fillFeedbackEditor(pending||draft||item);
  $("feedbackStatus").textContent=pending?"Sending feedback…":draft?"Draft kept in this tab.":"";
  $("submissionBoard").setAttribute("aria-busy","true");
  syncFeedbackEditor();
  let nextDoc;
  try {
    $("submissionTitle").textContent=item.name+" · "+(slide||"Slide");
    $("submissionStatus").textContent="Loading shared work…";$("submissionSnip").disabled=true;
    if(!$("viewer").open){
      submissionOpener=opener;
      $("viewer").showModal();
    }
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
    $("submissionBoard").removeAttribute("aria-busy");
    submissionLoading=false;
    syncFeedbackEditor();
  }catch(error){
    await nextDoc?.destroy().catch(()=>{});
    if(version===submissionGeneration){
      $("submissionStatus").textContent=error.message;
      submissionLoading=false;
      syncFeedbackEditor();
    }
  }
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
$("viewer").onclose=()=>{
  submissionGeneration++;activeSubmission=null;submissionLoading=false;
  submissionBoard.cancelSelection();
  const opener=submissionOpener;
  submissionOpener=null;
  if(opener&&!opener.isConnected&&!$("sharedPanel").hidden)focusSharedWork(opener.dataset.inboxFocus);
};

async function updateStudent(slides) {
  const changed=slides.length!==state.slides.length;
  state.slides=slides;
  if(changed) paintSlideList();
  $("waiting").hidden=slides.length>0;
  if(state.current===null && slides.length && studentFailedSlide===null){
    const saved=store.get("paperdesk.classroom.slide."+state.room);
    const slide=slides.find(item=>item.id===saved)||slides.at(-1);
    await loadSlide(slide);
  } else updateLatest();
}
const studentSlideList=$("studentSlides");
function downloadNamePart(value){
  return value.normalize("NFC").replace(/[^\p{L}\p{M}\p{N}]+/gu,"-").replace(/^-|-$/g,"").slice(0,60).replace(/-$/,"");
}
const localNoteDrafts=new Map();
let activeStudentNote=null;
const studentNoteKey=id=>`${workKey(id)}.notes.${state.participant.id}`;
function readStudentNote(key){
  const saved=localNoteDrafts.get(key)??store.get(key,"");
  return typeof saved==="string"?saved:"";
}
$("openStudentNotes").onclick=()=>{
  if(!state.room||!state.participant||state.current===null||studentLoadingSlide!==null)return;
  activeStudentNote=studentNoteKey(state.current);
  $("studentNotesTitle").textContent=`My notes · ${$("workTitle").textContent}`;
  $("studentNotes").value=readStudentNote(activeStudentNote);
  const slide=state.slides.find(item=>item.id===state.current);
  const slideDownload=$("downloadCurrentSlideNotes");
  slideDownload.disabled=!slide;
  slideDownload.onclick=()=>{if(slide&&activeStudentNote)downloadStudentNotes([slide],slide);};
  $("studentNotesStatus").textContent=localNoteDrafts.has(activeStudentNote)?"Kept in this tab only.":"";
  $("studentNotesDialog").showModal();
};
$("studentNotes").oninput=event=>{
  if(!activeStudentNote)return;
  const value=event.currentTarget.value;
  const saved=store.set(activeStudentNote,value);
  if(saved)localNoteDrafts.delete(activeStudentNote);
  else localNoteDrafts.set(activeStudentNote,value);
  const status=saved?"Saved in this browser.":"Storage unavailable. Kept in this tab only.";
  if($("studentNotesStatus").textContent!==status)$("studentNotesStatus").textContent=status;
};
$("studentNotesDialog").onclose=()=>{activeStudentNote=null;syncSlideSelection();};
$("downloadStudentNotes").onclick=()=>downloadStudentNotes(state.slides);
function downloadStudentNotes(slides,onlySlide){
  if(!state.room||!state.participant)return;
  const entries=slides.flatMap(slide=>{
    const note=readStudentNote(studentNoteKey(slide.id)).trim();
    return note?[`${slide.label}\n${note}`]:[];
  });
  if(!entries.length){
    $("studentNotesStatus").textContent="Add a note before downloading.";
    return;
  }
  const title=$("studentTitle").textContent;
  const text=[title,...entries].join("\n\n")+"\n";
  const url=URL.createObjectURL(new Blob([text],{type:"text/plain;charset=utf-8"}));
  const link=document.createElement("a");
  const className=downloadNamePart(title)||"class";
  const slideName=onlySlide?downloadNamePart(onlySlide.label)||"slide":"";
  link.href=url;
  link.download=["paperdesk",className,slideName,"notes.txt"].filter(Boolean).join("-");
  document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}
const studentBookmarkFilter=$("studentBookmarkFilter");
studentBookmarkFilter.onchange=syncSlideSelection;
const studentNotesFilter=$("studentNotesFilter");
studentNotesFilter.onchange=syncSlideSelection;
const studentFeedbackFilter=$("studentFeedbackFilter");
studentFeedbackFilter.onchange=syncSlideSelection;
const studentSlideSearch=$("studentSlideSearch");
studentSlideSearch.oninput=syncSlideSelection;
const clearStudentSlideFilters=$("clearStudentSlideFilters");
function resetStudentSlideFilters(){
  studentSlideSearch.value="";
  studentBookmarkFilter.checked=false;
  studentNotesFilter.checked=false;
  studentFeedbackFilter.checked=false;
}
clearStudentSlideFilters.onclick=()=>{
  resetStudentSlideFilters();
  syncSlideSelection();
  studentSlideSearch.focus({preventScroll:true});
};
let studentBookmarks=new Set();
const studentBookmarksKey=()=>`paperdesk.classroom.bookmarks.${state.room}.${state.participant?.id}`;
const bookmarkSlideButton=$("bookmarkStudentSlide");
bookmarkSlideButton.onclick=()=>{
  if(!state.room||state.current===null||studentLoadingSlide!==null)return;
  const slide=String(state.current);
  if(studentBookmarks.has(slide))studentBookmarks.delete(slide);
  else studentBookmarks.add(slide);
  store.set(studentBookmarksKey(),[...studentBookmarks]);
  syncSlideSelection();
};
const studentSlidesPanel=$("studentSlidesPanel"),studentSlidesToggle=$("studentSlidesToggle");
function setStudentSlidesOpen(open){
  studentSlidesPanel.hidden=!open;
  studentSlidesPanel.parentElement.toggleAttribute("data-slides-hidden",!open);
  studentSlidesToggle.setAttribute("aria-expanded",String(open));
  studentSlidesToggle.textContent=open?"Hide slides":"Show slides";
}
const studentSlidesPreference="paperdesk.classroom.studentSlidesOpen";
studentSlidesToggle.onclick=()=>{
  const open=studentSlidesPanel.hidden;
  setStudentSlidesOpen(open);
  store.set(studentSlidesPreference,open);
};
studentSlideList.onkeydown=event=>{
  if(event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||event.isComposing)return;
  const buttons=[...studentSlideList.querySelectorAll("li:not([hidden]) button[data-slide-id]")];
  const index=buttons.indexOf(event.target);
  if(index<0)return;
  let next;
  switch(event.key){
    case "ArrowUp":case "ArrowLeft":next=Math.max(0,index-1);break;
    case "ArrowDown":case "ArrowRight":next=Math.min(buttons.length-1,index+1);break;
    case "Home":next=0;break;
    case "End":next=buttons.length-1;break;
    default:return;
  }
  event.preventDefault();
  buttons[next].focus();
};
const studentSlideJump=$("studentSlideJump");
studentSlideJump.onchange=()=>{
  const slide=state.slides[studentSlideJump.selectedIndex];
  if(slide&&state.room&&studentLoadingSlide===null)void loadSlide(slide);
};
function paintSlideList(){
  const total=state.slides.length;
  studentSlideJump.replaceChildren(...state.slides.map((slide,index)=>
    new Option(`${index+1} / ${total} · ${slide.label}`,String(slide.id))));
  const focused=studentSlideList.contains(document.activeElement)?document.activeElement.dataset.slideId:null;
  list(studentSlideList,state.slides,slide=>{
    const link=button(slide.label,()=>void loadSlide(slide));
    link.dataset.slideId=String(slide.id);
    link.setAttribute("aria-keyshortcuts","ArrowUp ArrowDown ArrowLeft ArrowRight Home End");
    return link;
  });
  syncSlideSelection();
  if(focused){
    [...studentSlideList.querySelectorAll("button")].find(button=>button.dataset.slideId===focused)?.focus({preventScroll:true});
  }
}
function syncSlideSelection(){
  bookmarkSlideButton.setAttribute("aria-pressed",String(studentBookmarks.has(String(state.current))));
  studentSlideSearch.hidden=$("studentSlideFilters").hidden=state.slides.length===0;
  const query=studentSlideSearch.value.trim().toLowerCase();
  const bookmarkedOnly=studentBookmarkFilter.checked;
  const notesOnly=studentNotesFilter.checked&&!!state.participant;
  const feedbackOnly=studentFeedbackFilter.checked;
  const slidesWithFeedback=new Set(latestStudentFeedback.map(item=>String(item.slide)));
  let visibleCount=0;
  for(const link of $("studentSlides").querySelectorAll("button")){
    link.setAttribute("aria-pressed",String(link.dataset.slideId===String(state.current)));
    const bookmarked=studentBookmarks.has(link.dataset.slideId);
    const hasNotes=!!state.participant&&!!readStudentNote(studentNoteKey(link.dataset.slideId)).trim();
    const hasFeedback=slidesWithFeedback.has(link.dataset.slideId);
    link.parentElement.hidden=(notesOnly&&!hasNotes)||(bookmarkedOnly&&!bookmarked)||
      (feedbackOnly&&!hasFeedback)||!link.textContent.toLowerCase().includes(query);
    if(!link.parentElement.hidden)visibleCount++;
    link.toggleAttribute("data-bookmarked",bookmarked);
    link.toggleAttribute("data-has-feedback",hasFeedback);
    link.toggleAttribute("data-has-notes",hasNotes);
    if(bookmarked||hasFeedback||hasNotes){
      const label=[link.textContent,bookmarked?"bookmarked":"",hasNotes?"personal notes available":"",hasFeedback?"teacher feedback available":""].filter(Boolean).join(", ");
      if(link.getAttribute("aria-label")!==label)link.setAttribute("aria-label",label);
    }else link.removeAttribute("aria-label");
  }
  const empty=$("studentBookmarksEmpty");
  const checkedFilters=[bookmarkedOnly,notesOnly,feedbackOnly].filter(Boolean).length;
  const summary=$("studentSlideFiltersSummary");
  const filterLabel=checkedFilters?`Filters (${checkedFilters})`:"Filters";
  if(summary.textContent!==filterLabel)summary.textContent=filterLabel;
  const activeFilters=checkedFilters+Number(Boolean(query));
  clearStudentSlideFilters.hidden=state.slides.length===0||activeFilters===0;
  empty.hidden=activeFilters===0||visibleCount>0;
  let message="No matching slides.";
  if(activeFilters===1){
    if(bookmarkedOnly)message="No bookmarked slides yet.";
    if(notesOnly)message="No slides with notes yet.";
    if(feedbackOnly)message="No slides with teacher feedback yet.";
  }
  if(empty.textContent!==message)empty.textContent=message;
}
function updateLatest(){
  const latest=state.slides.at(-1);
  $("latest").hidden=!latest || latest.id===state.current;
  $("latest").onclick=()=>void loadSlide(latest);
  const index=state.slides.findIndex(slide=>slide.id===state.current);
  $("studentSlideNavigation").hidden=index<0||state.slides.length<2;
  studentSlideJump.selectedIndex=index;
  studentSlideJump.disabled=studentLoadingSlide!==null||!state.room;
  for(const [id,offset] of [["studentPreviousSlide",-1],["studentNextSlide",1]]){
    const control=$(id),target=index<0?null:state.slides[index+offset];
    const available=!!target&&!!state.room&&studentLoadingSlide===null;
    control.setAttribute("aria-disabled",String(!available));
    control.onclick=()=>{if(available)void loadSlide(target);};
  }
}

let studentDocument,studentLoadingSlide=null,studentFailedSlide=null,studentSnapshotRender=null;
const slideLoadStatus=$("slideLoadStatus"),retrySlide=$("retrySlide");
retrySlide.onclick=()=>{
  const slide=studentFailedSlide;
  if(!slide)return;
  const link=[...$("studentSlides").querySelectorAll("button")].find(button=>button.dataset.slideId===String(slide.id));
  link?.focus({preventScroll:true});
  void loadSlide(slide);
};
async function loadSlide(slide){
  if(!slide||!state.room||studentLoadingSlide===slide.id)return;
  studentLoadingSlide=slide.id;
  updateLatest();
  studentFailedSlide=null;
  retrySlide.hidden=true;
  slideLoadStatus.removeAttribute("data-error");
  slideLoadStatus.textContent=`Loading ${slide.label}…`;
  const previousSlide=state.current;
  const room=state.room;
  const version=++state.boardVersion;
  const currentRequest=()=>version===state.boardVersion&&room===state.room;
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
    if(!currentRequest()){await nextDoc?.destroy();return;}
    const saved=store.get("paperdesk.classroom.work."+state.room+"."+slide.id,[]);
    const initial=Array.isArray(saved)?saved:saved.marks||[];
    const settings=store.get("paperdesk.classroom.work."+state.room+"."+slide.id+".view",{});
    if(Array.isArray(saved)&&saved.length&&!Object.hasOwn(settings,"scratch"))settings.scratch=true;
    state.current=slide.id;
    studentGraph.restore(store.get(workKey()+".graph",slide.graph));
    $("work").hidden=false;$("workTitle").textContent=slide.label;
    if(studentSlidesToggle.hidden){
      const preferred=store.get(studentSlidesPreference);
      setStudentSlidesOpen(typeof preferred==="boolean"?preferred:matchMedia("(min-width: 701px)").matches);
    }
    studentSlidesToggle.hidden=false;
    const savedTab=store.get(workKey()+".tab");
    const view=savedTab==="Graph"||savedTab==="Slide"?savedTab:slide.graph?"Graph":"Slide";
    studentSlideNeedsFit=view==="Graph"&&sessionTools.graph;
    setView("student",view);
    if(source.page){
      const pageView=source.page.getViewport({scale:1});
      settings.initialRegion=standardSlideFrame(pageView.width,pageView.height);
      if(settings.initialRegion)delete settings.zoom;
    }
    if(source.compatibilityPreview&&Math.abs(source.image.naturalWidth/source.image.naturalHeight-2)<.02){
      settings.initialRegion=standardSlideFrame(1728,864);delete settings.zoom;
    }
    workStatus("");
    await studentBoard.setSource(source,initial,settings);
    if(!currentRequest()){await nextDoc?.destroy();return;}
    markStudentWorkDirty(80);
    if(source.compatibilityPreview&&$("workStatus").textContent!==studentStorageWarning)
      workStatus("Preview only — native PDF failed: "+source.pdfError+". Please share this message with your teacher.");
    const old=studentDocument;studentDocument=nextDoc;
    if(old){
      const destroy=()=>old.destroy().catch(()=>{});
      // A submission can still be rendering the outgoing PDF.
      if(studentSnapshotRender?.document===old)void studentSnapshotRender.promise.then(destroy,destroy);
      else void destroy();
    }
    store.set("paperdesk.classroom.slide."+state.room,state.current);
    syncSlideSelection();updateLatest();
    slideLoadStatus.textContent="";
  }catch(error){
    if(currentRequest()){
      state.current=previousSlide;
      studentFailedSlide=slide;
      slideLoadStatus.setAttribute("data-error","");
      slideLoadStatus.textContent=`Could not load ${slide.label}.`;
      retrySlide.hidden=false;
      setStudentSlidesOpen(true);
    }
    await nextDoc?.destroy().catch(()=>{});
    console.error(error);
  }finally{
    if(version===state.boardVersion){
      studentLoadingSlide=null;
      updateLatest();
      if(room!==state.room)slideLoadStatus.textContent="";
    }
  }
}
async function renderStudentSnapshot(){
  const pending={document:studentDocument,promise:studentBoard.snapshot()};
  studentSnapshotRender=pending;
  try{return await pending.promise;}
  finally{studentSnapshotRender=null;}
}
$("downloadStudentWork").onclick=async()=>{
  if(state.current===null||studentView!=="Slide"||studentLoadingSlide!==null||studentSnapshotRender)return;
  const download=$("downloadStudentWork"),version=state.boardVersion;
  const position=state.slides.findIndex(slide=>slide.id===state.current)+1;
  const className=downloadNamePart($("studentTitle").textContent)||"class";
  const slideName=downloadNamePart($("workTitle").textContent);
  const filename=["paperdesk",className,`slide-${position||"work"}`,slideName].filter(Boolean).join("-")+".png";
  download.disabled=true;
  try{
    const image=await renderStudentSnapshot();
    const link=document.createElement("a");
    link.href=image.toDataURL("image/png");
    link.download=filename;
    document.body.append(link);link.click();link.remove();
  }catch(error){
    if(version===state.boardVersion)workStatus(error.message||"Could not download this slide.");
  }finally{download.disabled=false;}
};
$("share").onclick=async()=>{
  if(!state.room||state.current===null||$("share").disabled)return;
  if(studentLoadingSlide!==null){workStatus("Wait for the slide to finish loading before sharing.");return;}
  if(studentView!=="Graph"&&studentSnapshotRender)return;
  $("share").disabled=true;
  const room=state.room,session=state.sessionVersion,version=state.boardVersion,view=studentView;
  const {current:slide,name,participant}=state;
  const sameSession=()=>state.room===room&&state.sessionVersion===session;
  const sameView=()=>sameSession()&&state.boardVersion===version&&studentView===view;
  try{
    const work=view==="Graph"?undefined:{version:1,type:"slide",marks:studentBoard.getMarks(),scratch:studentBoard.getScratch()};
    const copy=view==="Graph"?studentGraph.snapshot():await renderStudentSnapshot();
    if(!sameSession())return;
    const result=await api(`/api/rooms/${room}/submissions`,{method:"POST",token:participant?.token,
      body:{slide,name,participantId:participant?.id,image:copy.toDataURL("image/jpeg",.8),work}});
    if(sameView()){
      noteStudentActivity("shared");
      workStatus(result.updated?"Your shared slide was updated.":"A snapshot was shared with your teacher.");
    }
  }catch(error){if(sameView())workStatus(error.message);}
  finally{if(sameSession())$("share").disabled=!state.room;}
};

$("revealGraph").onclick=async()=>{
  const title=$("graphSlideTitle");
  const enteredTitle=title.value;
  const label=enteredTitle.trim()||"Graph "+($("revealed").children.length+1);
  $("revealGraph").disabled=true;
  try {
    await api(roomPath()+"/slides",{method:"POST",token:state.token,body:{
      label,graph:teacherGraph.getState(),
      image:teacherGraph.snapshot().toDataURL("image/jpeg",0.85)
    }});
    if(title.value===enteredTitle)title.value="";
    $("connection").textContent="Graph revealed";void refresh();
  }catch(error){notice(error.message);}
  finally{$("revealGraph").disabled=false;}
};

const presentGraphButton=button("Present graph on clean screen",()=>{presentedKey="graph";lockedGraphCamera=graphCamera();scheduleGraphPresentation();});
$("teacherGraphOptions").append(presentGraphButton,button("Open clean screen",()=>{$("openPresentation").click();if(!followClean&&!presentationState){presentedKey="graph";lockedGraphCamera=graphCamera();scheduleGraphPresentation();}}));
