import {mountOwnerMonitor} from "./owner-monitor.mjs";
import {mountDemoStage} from "./demo-stage.mjs?sync=823";
import {normalizePageGuides,normalizeGuideSpacing,normalizeGuideOffset} from "./page-guides.mjs?sync=822";
import {installToolbarPopovers} from "./toolbar-popovers.mjs";
import {installNumericWheel} from "./numeric-wheel.mjs";
import {createAdaptiveFraming} from "./adaptive-frame.mjs";
import {mountParticipation} from "./participation.mjs";
import {createLiveViewport} from "./live-viewport.mjs";
import {capturePresentationTools,watchPresentationTools} from "./presentation-tools.mjs?sync=81";
import {TOOL_CATALOG,defaultToolPolicy,defaultStudentToolPolicy,studentToolPolicy} from "./tool-policy.mjs";
import {savedPageCount,clearPDFAnnotations,choosePDFMemory} from "./pdf-memory.mjs";
import {createClassTimer} from "./class-timer.mjs?sync=830";
import {icon,iconButton} from "./ui-icons.mjs";
import {frameForPage,preferredSlideFrame,standardSlideFrame} from "./presentation-frame.mjs?sync=84";
import {createGraph} from "./graph.mjs?sync=845";
import {createWhiteboard,loadPDF,bytesToBase64} from "./whiteboard.mjs?sync=823";
import {paintMark,loadMarkImages,saveAnnotation} from "./marks.mjs";
let sessionTools=defaultStudentToolPolicy();
const $=id=>document.getElementById(id);
installNumericWheel(document);
const state={room:null,role:null,token:null,name:"",participant:null,pdf:null,page:1,render:0,
  current:null,slides:[],boardVersion:0,sessionVersion:0,workDirty:false,workRevision:0};

const preferencesByKey={
  "paperdesk.classroom.appearance":"appearance",
  "paperdesk.teacher.defaultFrame":"defaultFrame",
  "paperdesk.teacher.studentTools":"studentTools"
};
let teacherAccount=null;
const teacherConfig=location.pathname.replace(/\/$/,"")==="/teach"
  ?await fetch("/api/config",{cache:"no-store"}).then(response=>response.ok?response.json():null).catch(()=>null):null;
if(teacherConfig?.teacherAccounts){
  teacherAccount=await fetch("/api/teacher/dashboard",{cache:"no-store"})
    .then(response=>response.ok?response.json():null).catch(()=>null);
}
const annotationNamespace=teacherAccount?`noetory.account.${teacherAccount.id}.`:"";
const localKey=key=>teacherAccount&&(key.startsWith("paperdesk.teacher.")||
  key==="paperdesk.classroom.teacher"||key==="paperdesk.graph.teacher"||key==="paperdesk.classroom.appearance")
  ?`noetory.account.${teacherAccount.id}.${key}`:key;
function readLocal(key,fallback=null){
  try{return JSON.parse(localStorage.getItem(key))??fallback;}catch{return fallback;}
}
let preferenceWrites=Promise.resolve();
function writeTeacherPreference(name,value){
  teacherAccount.preferences[name]=value;
  preferenceWrites=preferenceWrites.then(()=>api("/api/teacher/preferences",{method:"PATCH",body:{name,value}}))
    .catch(()=>notice("Your preference could not sync to your account."));
  return preferenceWrites;
}
const store={
  get(key,fallback=null){
    const preference=preferencesByKey[key];
    if(teacherAccount&&preference&&Object.hasOwn(teacherAccount.preferences,preference))return teacherAccount.preferences[preference]??fallback;
    return readLocal(localKey(key),fallback);
  },
  set(key,value){
    const preference=preferencesByKey[key];
    if(teacherAccount&&preference){
      void writeTeacherPreference(preference,value);
      return true;
    }
    try{localStorage.setItem(localKey(key),JSON.stringify(value));return true;}catch{return false;}
  },
  remove(key){
    const preference=preferencesByKey[key];
    if(teacherAccount&&preference)void writeTeacherPreference(preference,null);
    try{localStorage.removeItem(localKey(key));}catch{/* Browser storage may be unavailable. */}
  }
};

const teacherGraph=createGraph($("teacherGraph"),{downloadTitle:()=>downloadNamePart($("teacherTitle").textContent),onChange:value=>{store.set("paperdesk.graph.teacher",value);if(presentedKey==="graph")scheduleGraphPresentation();},onPreview:()=>{if(presentedKey==="graph"&&followClean)scheduleGraphPresentation();}});
teacherGraph.restore(store.get("paperdesk.graph.teacher"));
const studentGraph=createGraph($("studentGraph"),{downloadTitle:()=>downloadNamePart($("studentTitle").textContent),onChange:value=>{
  if(state.current!==null)store.set(workKey()+".graph",value);
  markStudentWorkDirty(260);
}});
let studentView="Slide",teacherView="Slide",studentSlideNeedsFit=false;
let studentViewStatusTimer;
function setView(role,view){
  const graph=view==="Graph"&&(role!=="student"||sessionTools.graph);
  $(role+"GraphPanel").hidden=!graph;
  $(role+"SlidePanel").hidden=graph;
  if(role==="teacher"){$(graph?"guideOptions":"teacherGraphOptions").hidePopover?.();$("teacherPdfNav").hidden=graph;$("teacherGraphActions").hidden=!graph;teacherView=graph?"Graph":"Slide";syncFollowButton();if(followClean)requestAnimationFrame(()=>followActiveCanvas());}
  $(role+"GraphTab").setAttribute("aria-pressed",String(graph));
  $(role+"SlideTab").setAttribute("aria-pressed",String(!graph&&(role!=="teacher"||!teacherBoardTitle)));
  if(role==="teacher"){
    $("teacherBoardTab").setAttribute("aria-pressed",String(!graph&&!!teacherBoardTitle));
    $("teacherGraphTab").title=graph?`Return to ${teacherBoardTitle?"Board":"Slides"}`:"Open Graph";
  }
  if(role==="student"){
    if(state.role==="student")noteStudentActivity("navigating");
    studentView=graph?"Graph":"Slide";
    syncStudentShareLabel();
    $("downloadStudentWork").hidden=$("toggleStudentScratch").hidden=graph;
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
    if(role==="teacher"&&view==="Graph"&&teacherView==="Graph"){
      setView("teacher","Slide");
      return;
    }
    if(role==="teacher"&&view==="Slide"&&teacherBoardTitle){
      if(parkedSlides)void activateTeacherDocument(parkedSlides);
      return;
    }
    const previousStudentView=studentView;
    setView(role,view);
    if(role==="student"&&state.current!==null&&studentView===view){
      store.set(workKey()+".tab",view);
      if(studentView!==previousStudentView){
        const status=$("studentViewStatus");
        status.textContent=studentView==="Graph"?"Graph opened.":"Slide & ink opened.";
        clearTimeout(studentViewStatusTimer);
        studentViewStatusTimer=setTimeout(()=>{status.textContent="";},2500);
      }
    }
  };
}
const teacherKey="paperdesk.classroom.teacher";
const teacherToolDefaultsKey="paperdesk.teacher.studentTools";
window.visualViewport?.addEventListener("resize",()=>{
  const viewport=window.visualViewport;
  const field=document.activeElement;
  if(viewport.scale!==1||!(field instanceof Element)||
    !field.matches('textarea, input:is([type="text"],[type="search"],[type="number"],[type="password"],:not([type]))'))return;
  const bounds=field.getBoundingClientRect();
  if(bounds.top<viewport.offsetTop||bounds.bottom>viewport.offsetTop+viewport.height){
    field.scrollIntoView({block:"center",inline:"nearest",behavior:"instant"});
  }
});
const notice=text=>{$("notice").textContent=text;};
const studentStorageWarning="This browser couldn’t save your whiteboard. Keep this tab open and use Slide actions → Download my work before leaving.";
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
    slide.hidden=!slide.querySelector("button").textContent.toLowerCase().includes(query);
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
const timerToggle=document.createElement("button");timerToggle.textContent="Class timer";timerToggle.title="Show or hide the synchronized class timer. Alt+Shift+T pauses a running timer.";
const teacherTimerRoot=document.createElement("div"),studentTimerRoot=document.createElement("div");

$("leave").before(studentTimerRoot);
const teacherTimer=createClassTimer(teacherTimerRoot,{teacher:true,
  onPresetChange:preset=>{timerToggle.textContent="Class timer · "+preset;},
  onCommand:async timer=>{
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
$("create").hidden=!teacherEntry||(teacherConfig?.teacherAccounts&&!teacherAccount);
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
  const option=[...appearanceTemplate.content.querySelectorAll("option")].find(option=>option.value===value);
  const appearance=option?.value??"instrument";
  document.documentElement.dataset.appearance=appearance;
  for(const control of appearanceControls)control.value=appearance;
  const name=option?.textContent??"Instrument";
  for(const label of document.querySelectorAll(".selected-classroom-appearance"))label.textContent="· "+name;
}
applyClassroomAppearance(store.get(appearanceKey));
for(const control of appearanceControls)control.onchange=()=>{
  applyClassroomAppearance(control.value);
  store.set(appearanceKey,control.value);
};
document.title=(studentEntry?"Join a class":teacherEntry?"Teacher access":"Classroom")+" · Noetory Classroom";
$("resume").hidden=!teacherEntry||!!teacherConfig?.teacherAccounts||!store.get(teacherKey);
$("entrySwitch").hidden=!(studentEntry||teacherEntry);
$("entrySwitch").href=studentEntry?"/teach":"/join";
$("entrySwitch").textContent=studentEntry?"Teaching a class? Teacher access":"Looking for your class? Student join";
$("create").onsubmit=async event=>{
  event.preventDefault();
  const submit=event.submitter;submit.disabled=true;
  try {
    const saved=teacherAccount?null:store.get(teacherKey);
    if(saved?.code&&saved.token){
      try{const current=await api("/api/rooms/"+saved.code,{token:saved.token});if(current.teacher){await teach(saved);notice("Resumed your existing class. End it before starting another.");return;}notice("Saved class cannot be authenticated. Resume in the original teacher browser or contact the administrator.");return;}
      catch(error){if(error.status===410){store.remove(teacherKey);}else if(error.status===404){if(!confirm("Your saved class is unavailable. Starting a new class will replace its saved join code on this browser. Start a new class?"))return;}else throw error;}
    }
    const room=await api("/api/rooms",{method:"POST",body:{title:$("title").value,password:$("teacherPassword").value}});
    if(!teacherAccount)store.set(teacherKey,room);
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
if(teacherEntry&&teacherConfig?.teacherAccounts){
  $("teacherAccountPanel").hidden=false;
  $("teacherAccountLogin").hidden=!!teacherAccount;
  $("teacherAccountDashboard").hidden=!teacherAccount;
  $("entryHeading").textContent=teacherAccount?(teacherAccount.owner?"My Classroom":"Teacher Dashboard"):"Teacher sign-in";
  $("teacherAccountLogin").onsubmit=async event=>{
    event.preventDefault();
    const form=event.currentTarget,{email,password}=Object.fromEntries(new FormData(form));
    event.submitter.disabled=true;
    try{await api("/api/teacher/login",{method:"POST",body:{email,password}});location.reload();}
    catch(error){notice(error.message);event.submitter.disabled=false;}
  };
  if(teacherAccount){
    $("teacherNoClasses").hidden=teacherAccount.classes.length>0;
    for(const room of teacherAccount.classes){
      const entry=document.createElement("li");
      const resume=button(`Resume ${room.title} · ${room.code}`,async()=>{
        try{await teach(room);}catch(error){notice(error.message);}
      });
      entry.append(resume);$("teacherOwnedClasses").append(entry);
    }
    $("teacherLogout").onclick=async()=>{
      try{await preferenceWrites;await api("/api/teacher/logout",{method:"POST",body:{}});location.reload();}
      catch(error){notice(error.message);}
    };
    const legacy=readLocal(teacherKey);
    $("claimLegacyClass").hidden=!legacy?.token||!legacy?.code;
    $("claimLegacyClass").onclick=async()=>{
      try{
        await api("/api/teacher/claim",{method:"POST",token:legacy.token,body:{code:legacy.code}});
        try{localStorage.removeItem(teacherKey);}catch{}
        location.reload();
      }catch(error){notice(error.message);}
    };
    const importable=Object.entries(preferencesByKey).flatMap(([key,name])=>{
      const value=readLocal(key);
      return value===null?[]:[[name,value]];
    });
    $("importTeacherPreferences").hidden=!teacherAccount.owner||!importable.length;
    $("importTeacherPreferences").onclick=async()=>{
      try{
        for(const [name,value] of importable)await api("/api/teacher/preferences",{method:"PATCH",body:{name,value}});
        location.reload();
      }catch(error){notice(error.message);}
    };
  }
}
const lessonChecklist=$("lessonChecklist");
const lessonChecklistTasks=$("lessonChecklistTasks");
const lessonChecklistBoxes=[...lessonChecklistTasks.querySelectorAll('input[type="checkbox"]')];
const lessonChecklistKey=()=>`paperdesk.teacher.checklist.${state.room}`;
const lessonChecklistSaved="Checkmarks are saved in this browser for this class.";
$("openLessonChecklist").onclick=()=>{
  if(state.role!=="teacher"||!state.room)return;
  const ticks=store.get(lessonChecklistKey(),[]);
  for(const box of lessonChecklistBoxes)box.checked=Array.isArray(ticks)&&ticks.includes(box.value);
  $("lessonChecklistStatus").textContent=lessonChecklistSaved;
  lessonChecklist.showModal();
};
lessonChecklistTasks.addEventListener("change",()=>{
  if(state.role!=="teacher"||!state.room)return;
  const ticks=lessonChecklistBoxes.filter(box=>box.checked).map(box=>box.value);
  const saved=store.set(lessonChecklistKey(),ticks);
  $("lessonChecklistStatus").textContent=saved?lessonChecklistSaved:"This browser could not save the checkmarks.";
});

const revealedSourcePages=new Set();
const revealsInProgress=new Set();
async function teach(room) {
  const data=await api("/api/rooms/"+room.code,{token:room.token});
  if(!data.teacher) throw new Error("This browser no longer has teacher access.");
  state.sessionVersion++;
  Object.assign(state,{role:"teacher",room:room.code,token:room.token});
  revealedSourcePages.clear();
  revealsInProgress.clear();
  for(const slide of data.slides??[])if(slide.sourceKey)revealedSourcePages.add(slide.sourceKey);
  updateLastRevealTime();
  $("studentMonitorRefreshed").hidden=true;
  revealedSlideSearch.value="";
  $("graphSlideTitle").value="";
  $("guideOptions").hidePopover?.();
  resetSharedWorkFilters();
  updateSharedReviewCount(0);
  $("revealed").replaceChildren();
  delete $("revealed").dataset.key;
  filterRevealedSlides();
  $("teacherTitle").textContent=data.title;
  $("roomCode").textContent=room.code;
  $("copyClassCode").setAttribute("aria-label",`Copy class code ${room.code}`);
  $("joinLink").value=joinAddress(room.code);
  $("lessonDetailsFallback").hidden=true;
  connectPresentation(room.code);
  teacherTimer.reset();teacherTimer.sync(data.timer,data._serverNow);syncCleanTimer(data.timer,data._serverNow);applyClassTools(data.tools);
  show("teacher");
  if(teacherConfig?.activeClassPDF)await restoreClassPDF();
  void refresh();
}
$("copy").onclick=$("copyJoinLinkBesideField").onclick=async()=>{
  const field=$("joinLink");
  try {await navigator.clipboard.writeText(field.value);$("connection").textContent="Student link copied";}
  catch {$("classPanel").hidden=false;$("classPanelToggle").setAttribute("aria-expanded","true");field.select();notice("Copy the selected student link.");}
};
$("copyLessonDetails").onclick=async()=>{
  if(!state.room)return;
  const details=`${$("teacherTitle").textContent} · Join code ${state.room}`;
  const fallback=$("lessonDetailsFallback");
  fallback.hidden=true;
  try{
    await navigator.clipboard.writeText(details);
    $("connection").textContent="Lesson title and code copied";
  }catch{
    fallback.value=details;
    fallback.hidden=false;
    fallback.focus();
    fallback.select();
  }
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
$("teacherDashboardLink").hidden=!teacherAccount;
$("end").onclick=async()=>{
  if(!confirm("End this class and delete its saved PDF, teacher ink, revealed slides, and shared submissions from the server?")) return;
  $("end").disabled=true;
  try {await api(roomPath(),{method:"DELETE",token:state.token});store.remove(teacherKey);state.room=null;location.href="/teach";}
  catch(error){notice(error.message);}
  finally{$("end").disabled=false;}
};


let pdfBytes,fileKey,teacherBoardTitle="",currentTeacherKey=null,presentedKey=null,presentationState=null,presentationTimer,inkPresentationTimer;
let parkedSlides=null,parkedBoard=null;
let teacherPDFFilename="";
const guideChoices=new Map();
const teacherPageAnnotations=new Map();
const annotationKey=(documentKey,page)=>`paperdesk.teacher.${documentKey}.${page}`;
const readTeacherAnnotations=key=>teacherPageAnnotations.get(key)??
  (key.startsWith(`paperdesk.teacher.${savedClassPDF}.`)?{marks:[]}:store.get(key,{marks:[]}));
let savedClassPDF=null;
let classPDFWrites=Promise.resolve();
let pendingClassPDFWrites=0;
function warnAboutPendingPDF(event){
  if(!state.room)return;
  event.preventDefault();
  event.returnValue="";
}
function queueClassPDFWrite(write){
  if(pendingClassPDFWrites++===0)window.addEventListener("beforeunload",warnAboutPendingPDF);
  classPDFWrites=classPDFWrites.then(write).catch(error=>notice("Class PDF could not save. "+error.message)).finally(()=>{
    if(--pendingClassPDFWrites===0)window.removeEventListener("beforeunload",warnAboutPendingPDF);
  });
}
function saveClassPDFPage(key,page,marks){
  if(!teacherConfig?.activeClassPDF||!state.room||key!==savedClassPDF)return;
  const path=roomPath()+"/deck",token=state.token;
  const body={digest:key,page,marks};
  queueClassPDFWrite(()=>api(path+(marks===undefined?"":"/ink"),{method:"PATCH",token,body}));
}
async function restoreClassPDF(){
  const path=roomPath()+"/deck",token=state.token;
  const version=state.render;
  try{
    const {deck,ink}=await api(path,{token});
    if(!deck||version!==state.render)return;
    const blob=await api(path+"/pdf?digest="+deck.digest,{token,image:true});
    const bytes=await blob.arrayBuffer();
    const pdf=await loadPDF(bytes);
    if(version!==state.render){await pdf.destroy();return;}
    savedClassPDF=deck.digest;
    for(const [page,marks] of Object.entries(ink)){
      teacherPageAnnotations.set(annotationKey(deck.digest,page),{marks});
    }
    await activateTeacherDocument({pdf,bytes,key:deck.digest,page:Math.min(deck.page,pdf.numPages),title:"",filename:deck.filename});
  }catch(error){notice("Could not restore the class PDF. "+error.message);}
}
function saveClassPDF(bytes,key,filename,pageCount){
  if(!teacherConfig?.activeClassPDF||!state.room)return;
  const path=roomPath()+"/deck",token=state.token;
  const pages=[];
  for(let page=1;page<=pageCount;page++){
    const marks=readTeacherAnnotations(annotationKey(key,page)).marks;
    if(marks?.length)pages.push({page,marks});
  }
  savedClassPDF=key;
  queueClassPDFWrite(async()=>{
    const headers={"Content-Type":"application/pdf"};
    if(token)headers.Authorization="Bearer "+token;
    const res=await fetch(path+"/pdf?"+new URLSearchParams({filename}),{method:"PUT",headers,body:bytes});
    if(!res.ok)throw new Error((await res.json().catch(()=>null))?.error||"Upload failed.");
    for(const {page,marks} of pages){
      await api(path+"/ink",{method:"PATCH",token,body:{digest:key,page,marks}});
    }
  });
}
function clearTeacherAnnotations(documentKey){
  const prefix=`paperdesk.teacher.${documentKey}.`;
  for(const key of teacherPageAnnotations.keys())if(key.startsWith(prefix))teacherPageAnnotations.delete(key);
  try{clearPDFAnnotations(documentKey,localStorage,annotationNamespace);}catch{}
  if(documentKey===savedClassPDF){
    const path=roomPath()+"/deck/ink",token=state.token;
    queueClassPDFWrite(()=>api(path,{method:"DELETE",token,body:{digest:documentKey}}));
  }
}
const guideSpacingChoices=new Map();
const guideSpacingFor=key=>normalizeGuideSpacing(guideSpacingChoices.get(key)??store.get("paperdesk.teacher.guideSpacing."+key));
const spacingField=$("pageGuideSpacing");
const guideOffsetFields={x:$("guideOffsetX"),y:$("guideOffsetY")};
const guideOffsetChoices=new Map();
const guideOffsetFor=key=>guideOffsetChoices.get(key)??store.get("paperdesk.teacher.guideOffset."+key)??{x:0,y:0};
function syncGuideOffsetFields(pattern,offset){
  for(const [axis,field] of Object.entries(guideOffsetFields)){
    field.value=normalizeGuideOffset(offset[axis]);
    field.disabled=pattern==="none"||(axis==="x"&&pattern.startsWith("ruled"));
  }
}
function savePageGuides(key,value){
  guideChoices.set(key,value);
  store.set("paperdesk.teacher.guides."+key,value);
}
let presentName,presentationChannel,presentationRoom,presentationWindow,cleanTimerState=null;
let projectionBlank=false,projectionStatusTimer;
function setProjectionBlank(blank,{broadcast=true}={}){
  const restored=broadcast&&projectionBlank&&!blank;
  projectionBlank=blank;
  const button=$("blankProjection");
  button.setAttribute("aria-pressed",String(blank));
  const label=blank?"Show clean screen":"Blank clean screen";
  button.textContent=label;
  button.title=label+" (Alt+Shift+B)";
  const status=$("projectionBlankStatus");
  clearTimeout(projectionStatusTimer);
  status.hidden=!blank&&!restored;
  status.textContent=blank?"Clean screen blanked":restored?"Clean screen restored":"";
  if(restored){
    projectionStatusTimer=setTimeout(()=>{
      status.hidden=true;
      status.textContent="";
    },3000);
  }
  if(broadcast)presentationChannel?.postMessage({type:"blank",blank});
}
$("blankProjection").onclick=()=>setProjectionBlank(!projectionBlank);
const projectionBackdrop=$("projectionBackdrop");
const projectionBackdropKey="paperdesk.teacher.projectionBackdrop";
const savedBackdrop=store.get(projectionBackdropKey);
projectionBackdrop.value=["default","warm","black"].includes(savedBackdrop)
  ?savedBackdrop
  :store.get("paperdesk.teacher.blackProjectionBackdrop")===true?"black":"default";
function projectionBackdropMessage(){
  const backdrop=projectionBackdrop.value;
  return {type:"backdrop",backdrop,black:backdrop==="black"};
}
function sendProjectionBackdrop(){
  presentationChannel?.postMessage(projectionBackdropMessage());
}
projectionBackdrop.onchange=()=>{
  store.set(projectionBackdropKey,projectionBackdrop.value);
  sendProjectionBackdrop();
};
const demoStage=mountDemoStage({
  toggle:$("demoToggle"),restoreFocus:()=>teacherBoard.focusClassroomTools(),closeTools:()=>teacherBoard.closeClassroomTools(),cubby:$("demoCubby"),stage:$("demoStage"),
  project:message=>presentationChannel?.postMessage(message),openScreen:()=>$("openPresentation").click()
});
function connectPresentation(room){
  if(presentationRoom===room)return;
  demoStage.stop(false);
  presentationChannel?.close();
  presentationRoom=room;
  setProjectionBlank(false,{broadcast:false});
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
    if(data.preview){
      const send=message=>presentationChannel.postMessage({...message,preview:data.preview});
      send({type:"blank",blank:projectionBlank});
      send(projectionBackdropMessage());
      if(presentationState)send(presentationState);
      send(demoStage.snapshot()??{type:"demo-stage"});
      send(capturePresentationTools($("teacherBoard"),presentationGuide()));
      if(cleanTimerState)send(cleanTimerState);
      return;
    }
    presentationChannel.postMessage({type:"blank",blank:projectionBlank});
    sendProjectionBackdrop();
    if(presentationState)presentationChannel.postMessage(presentationState);
    presentationChannel.postMessage(demoStage.snapshot()??{type:"demo-stage"});
    sendPresentationTools();
    if(cleanTimerState)presentationChannel.postMessage(cleanTimerState);
  };
}
let followClean=store.get("paperdesk.teacher.followClean",false)===true,teacherPageReady=false,lockedCrop=null,lockedGraphCamera=null,viewportTimer=null;
let adaptiveClean=store.get("paperdesk.teacher.adaptiveClean",true)!==false;
const adaptiveFraming=createAdaptiveFraming();
function syncAdaptiveButton(){
  const button=$("adaptiveClean");button.setAttribute("aria-pressed",String(adaptiveClean));button.textContent=adaptiveClean?"Expand ink: On":"Expand ink: Off";
  button.title=adaptiveClean?"Automatically expand the clean-screen frame for new annotations. Click to stop expanding.":"Expand the clean-screen frame when new annotations extend outside it.";
}
function presentationBaseCrop(){
  return followClean?(teacherBoard.getVisibleFrame()??presentationState?.crop??null):(teacherBoard.isEditingFrame()?teacherBoard.getCrop():lockedCrop);
}
function nextPresentationCrop(marks){
  const base=presentationBaseCrop();
  const enabled=adaptiveClean&&!teacherBoard.isEditingFrame();
  const crop=adaptiveFraming.update(base,marks,presentationState?.height??teacherBoard.getLogicalHeight(),{enabled});
  $("projectionInkExpanded").hidden=!enabled||!base||!crop||
    (crop.width<=base.width&&crop.height<=base.height);
  return crop;
}
function updateAdaptiveMode(value){
  if(adaptiveClean===value)return;
  if(!value)$("projectionInkExpanded").hidden=true;
  adaptiveClean=value;store.set("paperdesk.teacher.adaptiveClean",value);syncAdaptiveButton();
  if(currentTeacherKey!==presentedKey||!teacherPageReady||!presentationState||presentedKey==="graph")return;
  // Lock the expanded region rather than snapping back when expansion stops.
  if(!followClean&&!teacherBoard.isEditingFrame())lockedCrop=presentationState.crop;
  adaptiveFraming.reset(presentationBaseCrop(),teacherBoard.getDisplayMarks());
  scheduleInkPresentation();
}
function syncFollowButton(){
  const workspace=teacherView==="Graph"?"Graph":teacherBoardTitle?"Board":"Slides";
  const button=$("followClean");
  button.setAttribute("aria-pressed",String(followClean));
  button.textContent=followClean?`Follow view: ${workspace}`:"Follow view: Off";
  button.title=followClean?"Clean screen follows the active canvas. Click to lock the current view.":"The clean-screen view is locked. New ink can still appear, and Expand ink can widen the frame. Click to follow the active canvas.";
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
  if(presentedKey!==currentTeacherKey)void presentAndRevealPage();else scheduleViewportPresentation();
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
function applyFrameDefault(){
  if(!teacherPageReady)return;
  const dimensions=currentPageDimensions();
  if(dimensions)teacherBoard.applyDefaultFrame(preferredSlideFrame(store.get(framePreferenceKey),dimensions.width,dimensions.height));
}
function syncCleanTimer(timer,serverTime){cleanTimerState={type:"timer",timer,serverTime};presentationChannel.postMessage(cleanTimerState);}
function updateBoardPageStatus(marks){
  $("boardTemplateTitle").textContent=teacherBoardTitle?(marks.length?"Has marks":"Blank page"):"";
}
const teacherBoard=createWhiteboard($("teacherBoard"),{teacher:true,classTimer:true,onChange:(marks)=>{
  const key=teacherBoard.getSource()?.annotationKey;
  if(key){
    const annotations={version:3,marks,crop:teacherBoard.getCrop()};
    teacherPageAnnotations.set(key,annotations);
    store.set(key,annotations);
    if(!teacherBoardTitle)saveClassPDFPage(fileKey,teacherBoard.getSource().pageNumber,marks);
  }
  if(teacherPageReady&&teacherBoardTitle)updateBoardPageStatus(marks);
  updateDeckAnnotationCount();
  if(currentTeacherKey===presentedKey)scheduleInkPresentation();
},onCropChange:(crop,height)=>{
  if(fileKey)store.set("paperdesk.teacher.frame."+fileKey,{crop,height});
  if(!followClean&&currentTeacherKey===presentedKey){lockedCrop=crop;scheduleInkPresentation();}
},onFrameDefaults:applyFrameDefault,onManualFrame:()=>{updateFollowMode(false,{manual:true});if(currentTeacherKey===presentedKey&&presentationState){lockedCrop=presentationState.crop;teacherBoard.setManualFrame(lockedCrop);adaptiveFraming.reset(lockedCrop,teacherBoard.getDisplayMarks());}},onViewportChange:scheduleViewportPresentation,onPreview:()=>{if(currentTeacherKey===presentedKey){scheduleInkPresentation();scheduleToolPresentation();}}});
function showStudentLocalSave(timestamp){
  const label=$("studentLocalSave");
  const time=new Date(timestamp??NaN);
  label.hidden=!Number.isFinite(time.getTime());
  if(!label.hidden){
    label.dateTime=time.toISOString();
    label.textContent="Whiteboard saved on this device at "+time.toLocaleTimeString([], {hour:"numeric",minute:"2-digit"});
  }
}
const studentScratchPaperPreference="paperdesk.classroom.studentScratchPaper";
const studentPenWidthKey=()=>`paperdesk.classroom.penWidth.${state.room}.${state.participant.id}`;
teacherBoard.addClassroomControls($("demoToggle"),timerToggle,teacherTimerRoot);
const studentBoard=createWhiteboard($("studentBoard"),{classTimer:true,
  onPenWidthChange:width=>{if(state.room&&state.participant)store.set(studentPenWidthKey(),width);},
  onScratchPaperChange:paper=>store.set(studentScratchPaperPreference,paper),
  onChange:(marks,view)=>{
  if(state.current===null)return;
  $("toggleStudentScratch").setAttribute("aria-pressed",String(view.scratch));
  const saved=store.set(workKey(),{version:3,marks});
  if(studentLoadingSlide===null){
    const timestamp=saved?Date.now():null;
    if(saved)store.set(workKey()+".savedAt",timestamp);
    showStudentLocalSave(timestamp);
  }
  store.set(workKey()+".view",view);
  if(!saved)workStatus(studentStorageWarning);
  else if($("workStatus").textContent===studentStorageWarning)workStatus("");
  markStudentWorkDirty(120);
},onPreview:previewStudentWork});
$("toggleStudentScratch").onclick=()=>{
  if(state.current!==null&&studentLoadingSlide===null&&studentView==="Slide")studentBoard.toggleScratch();
};
const presentationGuide=()=>currentTeacherKey===presentedKey?teacherBoard.getToolOverlay():null;
const scheduleToolPresentation=watchPresentationTools($("teacherBoard"),data=>presentationChannel?.postMessage(data),presentationGuide);
function sendPresentationTools(){presentationChannel.postMessage(capturePresentationTools($("teacherBoard"),presentationGuide()));}
const clearPDFButton=document.createElement("button");clearPDFButton.textContent="Clear this PDF’s annotations";
clearPDFButton.title="Clear saved teacher annotations on every page of the open PDF";
$("copyJoinLinkBesideField").after(clearPDFButton);
clearPDFButton.onclick=async()=>{
  if(!state.pdf||!fileKey){notice("Open a PDF first.");return;}
  if(!confirm("Clear all teacher annotations on every page of this PDF? This also removes the browser’s saved annotations for this PDF. Your clean-screen frame stays."))return;
  currentTeacherKey=null;teacherBoard.cancelSelection();clearTeacherAnnotations(fileKey);await renderPage();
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
    $("projectionSource").textContent="Clean screen source · Graph";
    $("projectionInkExpanded").hidden=true;
    presentationChannel.postMessage(presentationState);
  },100);
}
const projectionPreview=$("projectionPreview");
function closeProjectionPreview(){
  projectionPreview.open=false;
  $("projectionPreviewFrame").replaceChildren();
}
$("projectionOptions").addEventListener("toggle",event=>{
  if(event.newState==="closed")closeProjectionPreview();
});
projectionPreview.addEventListener("toggle",()=>{
  if(!projectionPreview.open||!presentName){
    $("projectionPreviewFrame").replaceChildren();
    return;
  }
  const frame=document.createElement("iframe");
  frame.title="Clean screen preview";
  frame.tabIndex=-1;
  frame.inert=true;
  frame.src="/present.html?preview="+crypto.randomUUID()+"#"+presentName;
  $("projectionPreviewFrame").replaceChildren(frame);
});
$("openPresentation").onclick=()=>{
  presentationWindow=window.open("/present.html#"+presentName,"paperdesk-"+presentName,"popup,width=1200,height=800");
  if(!presentationWindow){notice("Allow the presentation window to open, then try Open clean screen again.");return;}
  notice("");
  $("connection").textContent="Clean screen opened";
  if(followClean)followActiveCanvas();
  if(presentationState)presentationChannel.postMessage(presentationState);
};
function presentCurrentPage(){
  const scene=teacherBoard.presentation();if(!scene||!teacherPageReady)return;
  if(followClean)scene.crop=teacherBoard.getVisibleFrame()??scene.crop;
  else lockedCrop=scene.crop;
  adaptiveFraming.reset(scene.crop,scene.marks);
  $("projectionInkExpanded").hidden=true;
  presentedKey=currentTeacherKey;presentationState={type:"source",sourceKey:presentedKey,...scene,label:teacherPageLabel(state.page)};
  const workspace=teacherBoardTitle||"Slides";
  $("projectionSource").textContent=`Clean screen source · ${workspace} · Page ${state.page} of ${state.pdf.numPages}`;
  presentationChannel.postMessage(presentationState);sendPresentationTools();
  $("connection").textContent="Presenting "+$("sourcePage").textContent;
}
function teacherPageLabel(page){
  if(!teacherBoardTitle)return "Page "+page;
  return state.pdf?.numPages>1?`${teacherBoardTitle} · Page ${page}`:teacherBoardTitle;
}
function parkTeacherDocument(){
  if(!state.pdf)return;
  const source=teacherBoard.getSource();
  const view=source?.bytes===pdfBytes&&source.pageNumber===state.page?teacherBoard.capturePageView():undefined;
  const entry={pdf:state.pdf,bytes:pdfBytes,key:fileKey,page:state.page,title:teacherBoardTitle,filename:teacherPDFFilename,view};
  if(entry.title)parkedBoard=entry;
  else parkedSlides=entry;
}
async function activateTeacherDocument(entry){
  if(state.pdf===entry.pdf){setView("teacher","Slide");return;}
  parkTeacherDocument();
  state.pdf=entry.pdf;state.page=entry.page;
  pdfBytes=entry.bytes;fileKey=entry.key;teacherBoardTitle=entry.title;
  teacherPDFFilename=entry.filename??"";
  const filenameLabel=$("activePDFFilename");
  filenameLabel.textContent=teacherPDFFilename;
  filenameLabel.hidden=!teacherPDFFilename;
  teacherPageReady=false;
  setView("teacher","Slide");
  if(entry.title)$("sourcePage").textContent="Opening Board…";
  await renderPage(entry.view);
}
function updatePageGuides(value,{refreshOffsetFields=true}={}){
  if(!teacherPageReady||!fileKey)return;
  savePageGuides(fileKey,value);
  $("pageGuides").value=value;
  if(teacherBoardTitle)$("boardTemplate").value=value;
  const spacing=guideSpacingFor(fileKey);
  spacingField.disabled=value==="none";
  const offset=guideOffsetFor(fileKey);
  if(refreshOffsetFields)syncGuideOffsetFields(value,offset);
  teacherBoard.setPageGuides(value,spacing,offset);
  if(presentationState&&presentedKey===currentTeacherKey){
    presentationState.guides=value;
    presentationState.guideSpacing=spacing;
    presentationState.guideOffset=offset;
    presentationChannel.postMessage({type:"guides",sourceKey:presentedKey,guides:value,guideSpacing:spacing,guideOffset:offset});
  }
}
function applyGuideSpacing(){
  const spacing=Math.round(spacingField.valueAsNumber*10)/10;
  if(spacingField.disabled||!teacherPageReady||!fileKey||!Number.isFinite(spacing)||spacing<.5||spacing>20||spacing===guideSpacingFor(fileKey))return;
  guideSpacingChoices.set(fileKey,spacing);
  store.set("paperdesk.teacher.guideSpacing."+fileKey,spacing);
  updatePageGuides($("pageGuides").value);
}
spacingField.oninput=applyGuideSpacing;
spacingField.onchange=()=>{
  spacingField.value=Number.isFinite(spacingField.valueAsNumber)?normalizeGuideSpacing(spacingField.valueAsNumber):guideSpacingFor(fileKey);
  applyGuideSpacing();
};
for(const [axis,field] of Object.entries(guideOffsetFields)){
  field.oninput=()=>{
    const value=field.valueAsNumber;
    if(field.disabled||!teacherPageReady||!fileKey||!Number.isFinite(value)||value< -20||value>20)return;
    const previous=guideOffsetFor(fileKey);
    const next=normalizeGuideOffset(value);
    if(next===normalizeGuideOffset(previous[axis]))return;
    const offset={...previous,[axis]:next};
    guideOffsetChoices.set(fileKey,offset);
    store.set("paperdesk.teacher.guideOffset."+fileKey,offset);
    updatePageGuides($("pageGuides").value,{refreshOffsetFields:false});
  };
  field.onchange=()=>{
    const value=field.valueAsNumber;
    field.value=normalizeGuideOffset(Number.isFinite(value)?value:guideOffsetFor(fileKey)[axis]);
    field.oninput();
  };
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
const recentTeacherPDFsKey="paperdesk.teacher.recentPDFs";
const storedTeacherPDFs=store.get(recentTeacherPDFsKey,[]);
let recentTeacherPDFs=Array.isArray(storedTeacherPDFs)?storedTeacherPDFs.filter(entry=>
  typeof entry?.name==="string"&&/^[a-f0-9]{64}$/.test(entry.key)).slice(0,8):[];
function paintRecentTeacherPDFs(){
  if(!$("teacherRecentPDFs").open)return;
  $("teacherRecentPDFsEmpty").hidden=recentTeacherPDFs.length>0;
  list($("teacherRecentPDFList"),recentTeacherPDFs,entry=>{
    const count=savedPageCount(entry.key,localStorage,annotationNamespace);
    return count?`${entry.name} · ${count} annotated page${count===1?"":"s"}`:`${entry.name} · No local annotations`;
  });
}
$("teacherRecentPDFs").addEventListener("toggle",paintRecentTeacherPDFs);
const rehearsalDialog=$("rehearsalDialog");
const rehearsalInput=$("rehearsalPDF");
const rehearsalSurface=$("rehearsalBoard");
const rehearsalStatus=$("rehearsalStatus");
let rehearsalBoard,rehearsalDocument,rehearsalRequest=0;
$("openRehearsal").onclick=()=>{
  rehearsalDialog.showModal();
};
rehearsalDialog.addEventListener("close",()=>{
  rehearsalRequest++;
  rehearsalInput.value="";
  rehearsalInput.disabled=false;
  rehearsalStatus.textContent="";
  rehearsalSurface.hidden=true;
  rehearsalBoard?.setMarks([]);
  if(rehearsalDocument)void rehearsalDocument.destroy().catch(()=>{});
  rehearsalDocument=null;
});
rehearsalInput.onchange=async()=>{
  const file=rehearsalInput.files[0];
  rehearsalInput.value="";
  if(!file)return;
  if(file.size>80_000_000){rehearsalStatus.textContent="Choose a PDF under 80 MB.";return;}
  const request=++rehearsalRequest;
  const current=()=>request===rehearsalRequest&&rehearsalDialog.open;
  rehearsalInput.disabled=true;
  rehearsalSurface.hidden=true;
  rehearsalStatus.textContent="Opening page one…";
  let pdf;
  try{
    const bytes=await file.arrayBuffer();
    if(!current())return;
    pdf=await loadPDF(bytes);
    if(!current())return;
    const page=await pdf.getPage(1);
    if(!current())return;
    rehearsalBoard??=createWhiteboard(rehearsalSurface,{teacher:true});
    rehearsalSurface.hidden=false;
    await rehearsalBoard.setSource({page,bytes,pageNumber:1});
    if(!current())return;
    if(rehearsalDocument)void rehearsalDocument.destroy().catch(()=>{});
    rehearsalDocument=pdf;
    pdf=null;
    rehearsalStatus.textContent="Page 1 · "+file.name;
  }catch{
    if(current()){
      rehearsalSurface.hidden=true;
      rehearsalStatus.textContent="Could not open that PDF. Try a readable, unprotected file.";
    }
  }finally{
    if(pdf)void pdf.destroy().catch(()=>{});
    if(current())rehearsalInput.disabled=false;
  }
};
async function openPDF(file) {
  if(!file)return;
  if(file.size>80_000_000){notice("Choose a PDF under 80 MB.");return;}
  const version=++state.render;
  $("pageJump").disabled=true;
  for(const id of ["reveal","prev","next","downloadPDF","downloadDeck"])$(id).disabled=true;
  $("sourcePage").textContent="Reading PDF…";
  try {
    const bytes=await file.arrayBuffer();
    const hash=await crypto.subtle.digest("SHA-256",bytes);
    const key=Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,"0")).join("");
    const pdf=await loadPDF(bytes);
    if(version!==state.render){await pdf.destroy();return;}
    const savedPage=store.get("paperdesk.teacher.lastPage."+key);
    let page=Number.isInteger(savedPage)&&savedPage>=1&&savedPage<=pdf.numPages?savedPage:1;
    const count=savedPageCount(key,localStorage,annotationNamespace);
    if(count){
      const choice=await choosePDFMemory(count);
      if(version!==state.render){await pdf.destroy();return;}
      if(choice==="cancel"){await pdf.destroy();if(state.pdf)await renderPage();else $("sourcePage").textContent="No PDF open";return;}
      if(choice==="fresh"){currentTeacherKey=null;clearTeacherAnnotations(key);page=1;}
    }
    $("sourcePage").textContent=`Rendering page ${page}…`;
    const previous=teacherBoardTitle?parkedSlides?.pdf:state.pdf;
    const filename=file.name||"Example PDF";
    saveClassPDF(bytes,key,filename,pdf.numPages);
    await activateTeacherDocument({pdf,bytes,key,page,title:"",filename});
    if(state.pdf===pdf&&teacherPageReady){
      const name=filename.slice(0,160);
      recentTeacherPDFs=[{key,name},...recentTeacherPDFs.filter(entry=>entry.key!==key)].slice(0,8);
      store.set(recentTeacherPDFsKey,recentTeacherPDFs);
      paintRecentTeacherPDFs();
    }
    parkedSlides=null;
    if(previous)void previous.destroy().catch(()=>{});
  }catch(error){
    notice("Could not open that PDF. Try a readable, unprotected file.");console.error(error);
    if(version===state.render){
      if(state.pdf)await renderPage();
      else $("sourcePage").textContent="No PDF open";
    }
  }
}
const boardTemplatePages=$("boardTemplatePages");
const boardPageCountKey="paperdesk.teacher.boardPageCount";
const savedBoardPageCount=store.get(boardPageCountKey);
if(Array.from(boardTemplatePages.options).some(option=>option.value===savedBoardPageCount)){
  boardTemplatePages.value=savedBoardPageCount;
}
boardTemplatePages.addEventListener("change",()=>store.set(boardPageCountKey,boardTemplatePages.value));
$("boardTemplateForm").onsubmit=async event=>{
  event.preventDefault();
  const trigger=$("openBlankBoard");
  if(trigger.disabled)return;
  const pageCount=Number(boardTemplatePages.value),guides=$("boardTemplate").value;
  const session=state.sessionVersion,render=state.render;
  trigger.disabled=true;
  try{
    if(teacherBoardTitle)setView("teacher","Slide");
    else if(parkedBoard)await activateTeacherDocument(parkedBoard);
    else{
      const title=$("boardName").value.trim()||"Auxiliary board";
      const blank=await globalThis.PDFLib.PDFDocument.create();
      blank.setTitle(title);blank.setSubject(crypto.randomUUID());
      for(let index=0;index<pageCount;index++)blank.addPage([960,540]);
      const bytes=(await blank.save()).buffer;
      const pdf=await loadPDF(bytes);
      if(session!==state.sessionVersion||render!==state.render){await pdf.destroy();return;}
      const key="board-"+crypto.randomUUID();
      savePageGuides(key,guides);
      await activateTeacherDocument({pdf,bytes,key,page:1,title});
      boardTemplatePages.disabled=true;
      $("boardName").disabled=true;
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
const pdfNavigationLabels=new WeakMap();
function updateNextPageTooltip(pdf,page,version){
  const next=$("next");
  next.title="Next page";
  if(page>=pdf.numPages)return;
  next.title=`Next page: ${teacherPageLabel(page+1)}`;
  if(teacherBoardTitle)return;
  if(!pdfNavigationLabels.has(pdf)){
    pdfNavigationLabels.set(pdf,pdf.getPageLabels().catch(()=>null));
  }
  void pdfNavigationLabels.get(pdf).then(labels=>{
    const label=labels?.[page]?.trim();
    if(label&&version===state.render)next.title=`Next page: ${label}`;
  });
}
$("projectionOptions").addEventListener("toggle",event=>{
  if(event.newState==="open")updateDeckAnnotationCount();
});
async function renderPage(savedView){
  $("next").title="Next page";
  teacherPageReady=false;const version=++state.render;
  $("teacherBoard").inert=true;
  updateDeckAnnotationCount();
  for(const id of ["prev","next","reveal","downloadPDF","downloadDeck","pageGuides","pageGuideSpacing","guideOffsetX","guideOffsetY","teacherSlideTab","teacherBoardTab"])$(id).disabled=true;
  try{
    const page=await state.pdf.getPage(state.page);
    if(version!==state.render)return;
    currentTeacherKey=annotationKey(fileKey,state.page);
    const saved=readTeacherAnnotations(currentTeacherKey);
    const viewport=page.getViewport({scale:1}),height=viewport.height/viewport.width*1000;
    const frameKey="paperdesk.teacher.frame."+fileKey;
    let pdfFrame=store.get(frameKey);
    // Adopt an older page-specific frame once, then use the shared PDF setting.
    if(pdfFrame===null&&saved.crop){pdfFrame={crop:saved.crop,height};store.set(frameKey,pdfFrame);}
    const defaultCrop=preferredSlideFrame(store.get(framePreferenceKey),viewport.width,viewport.height);
    const crop=pdfFrame===null?defaultCrop:frameForPage(pdfFrame,height);
    const guides=normalizePageGuides(guideChoices.get(fileKey)??store.get("paperdesk.teacher.guides."+fileKey));
    const guideSpacing=guideSpacingFor(fileKey);
    const guideOffset=guideOffsetFor(fileKey);
    await teacherBoard.setSource({page,bytes:pdfBytes,pageNumber:state.page,annotationKey:currentTeacherKey},savedView?.marks??saved.marks??[],{...savedView,crop,guides,guideSpacing,guideOffset});
    if(version!==state.render)return;
    store.set("paperdesk.teacher.lastPage."+fileKey,state.page);
    if(!teacherBoardTitle)saveClassPDFPage(fileKey,state.page);
    $("sourcePage").textContent=state.pdf.numPages>1?teacherPageLabel(state.page)+" / "+state.pdf.numPages:teacherPageLabel(state.page);
    updateBoardPageStatus(teacherBoard.getMarks());
    $("pageGuides").value=guides;
    $("pageGuides").disabled=false;
    spacingField.value=guideSpacing;spacingField.disabled=guides==="none";
    syncGuideOffsetFields(guides,guideOffset);
    if(teacherBoardTitle)$("boardTemplate").value=guides;
    $("pageTotal").textContent="of "+state.pdf.numPages;
    if(teacherBoardTitle){
      const boardTab=$("teacherBoardTab");
      boardTab.title=teacherBoardTitle;
      boardTab.textContent=`Board · ${state.page}`;
      boardTab.setAttribute("aria-label",`Board, page ${state.page} of ${state.pdf.numPages}`);
    }
    $("pageJump").disabled=false;$("pageJump").max=state.pdf.numPages;$("pageJump").value=state.page;
    $("prev").disabled=state.page<=1;$("next").disabled=state.page>=state.pdf.numPages;
    updateNextPageTooltip(state.pdf,state.page,version);
    $("downloadPDF").disabled=false;
    $("downloadDeck").disabled=exportingDeck||state.pdf.numPages<2;notice("");
    teacherPageReady=true;syncPresentRevealButton();updateDeckAnnotationCount();if(followClean&&teacherView==="Slide")void presentAndRevealPage();
    // With follow off, browsing remains private until Present is clicked.
  }catch(error){if(version===state.render)notice("Could not render this page.");console.error(error);}
  finally{if(version===state.render){$("teacherBoard").inert=false;$("teacherSlideTab").disabled=!!teacherBoardTitle&&!parkedSlides;$("teacherBoardTab").disabled=false;}}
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
const focusProjectionButtons=focusExitButtons.map(exit=>{
  const control=document.createElement("button");
  control.type="button";
  control.textContent="Open clean screen";
  control.hidden=true;
  control.onclick=openCleanScreenFromWorkspace;
  exit.before(control);
  return control;
});
function openCleanScreenFromWorkspace(){
  $("openPresentation").click();
  if(teacherView==="Graph"&&!followClean&&!presentationState){
    presentedKey="graph";
    lockedGraphCamera=graphCamera();
    scheduleGraphPresentation();
  }
}
const openToolbarPopover=()=>("popover" in HTMLElement.prototype?document.querySelector(".toolbar-popover:popover-open"):null);
function focusWorkspace(on){if(on)openToolbarPopover()?.hidePopover();document.body.classList.toggle('workspace-focus',on);$("focusWorkspace").setAttribute('aria-pressed',String(on));for(const control of [...focusExitButtons,...focusProjectionButtons])control.hidden=!on;closeFlyouts();}
$("focusWorkspace").onclick=()=>focusWorkspace(true);
window.addEventListener("keydown",event=>{
  if(state.role!=="teacher"||!state.room||event.defaultPrevented||event.repeat||event.isComposing)return;
  if(!event.altKey||!event.shiftKey||event.ctrlKey||event.metaKey||!["KeyF","KeyB","KeyT"].includes(event.code))return;
  if(document.querySelector("dialog[open], :popover-open"))return;
  if(event.target instanceof Element&&event.target.closest("input,textarea,select,[contenteditable],[role=textbox]"))return;
  if(event.code==="KeyT"){
    if(teacherTimer.pause())event.preventDefault();
    return;
  }
  event.preventDefault();
  if(event.code==="KeyB"){
    $("blankProjection").click();
    return;
  }
  const enable=!document.body.classList.contains("workspace-focus");
  focusWorkspace(enable);
  const target=enable?focusExitButtons[teacherView==="Graph"?1:0]:$("focusWorkspace");
  target.focus({preventScroll:true});
});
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
const sharedReviewBadge=document.createElement("span");
sharedReviewBadge.id="sharedWorkReviewCount";
sharedReviewBadge.className="shared-pending-count";
sharedReviewBadge.setAttribute("aria-hidden","true");
sharedReviewBadge.hidden=true;
$("sharedPanelToggle").append(sharedReviewBadge);
$("focusWorkspace").title="Maximize workspace (Alt+Shift+F)";
for(const control of [$("focusWorkspace"),...focusExitButtons]){
  control.setAttribute("aria-keyshortcuts","Alt+Shift+F");
}
$("reveal").classList.add("presentation-action","present-page-action");
$("reveal").title="Present / Reveal (Alt+Shift+P)";
$("openPresentation").classList.add("presentation-action","open-screen-action");
$("openPresentation").innerHTML=icon("screen")+"<span>Open clean screen</span>";
$("openPresentation").title="Open the separate clean-screen window for your second monitor";
$("uploadIcon").innerHTML=icon("upload");
$("prev").onclick=()=>{state.page--;void renderPage();};
$("next").onclick=()=>{state.page++;void renderPage();};
$("prev").setAttribute("aria-keyshortcuts","PageUp");
$("next").setAttribute("aria-keyshortcuts","PageDown");
window.addEventListener("keydown",event=>{
  if(event.defaultPrevented||event.repeat||event.isComposing||event.ctrlKey||event.metaKey)return;
  if(state.role!=="teacher"||teacherView!=="Slide"||!$("demoStage").hidden||document.querySelector("dialog[open]")||openToolbarPopover())return;
  if(event.target instanceof Element&&event.target.closest("input,textarea,select,[contenteditable]"))return;
  const present=event.altKey&&event.shiftKey&&event.code==="KeyP";
  const navigate=!event.altKey&&!event.shiftKey&&["PageUp","PageDown"].includes(event.key);
  if(!present&&!navigate)return;
  const control=$(present?"reveal":event.key==="PageUp"?"prev":"next");
  if(control.disabled)return;
  event.preventDefault();
  control.click();
});

function updateLastRevealTime(time){
  for(const id of ["lastPageReveal","lastGraphReveal"]){
    const label=$(id);
    label.hidden=!time;
    if(time){
      label.dateTime=time.toISOString();
      label.textContent="Last reveal "+time.toLocaleTimeString([], {hour:"numeric",minute:"2-digit"});
    }
  }
}
const revealSourceKey=()=>`${fileKey}:${state.page}`;
function syncPresentRevealButton(){
  $("reveal").disabled=!teacherPageReady||(!revealedSourcePages.has(revealSourceKey())&&revealsInProgress.has(revealSourceKey()));
}
async function presentAndRevealPage(){
  if(!teacherPageReady||!state.room||!presentationChannel||!$("demoStage").hidden)return;
  presentCurrentPage();
  const sourceKey=revealSourceKey();
  if(revealedSourcePages.has(sourceKey)||revealsInProgress.has(sourceKey))return;
  const session=state.sessionVersion,page=state.page;
  const label=teacherPageLabel(page);
  revealsInProgress.add(sourceKey);
  syncPresentRevealButton();
  try{
    const [native,image]=await Promise.all([teacherBoard.nativePDF(),teacherBoard.snapshot()]);
    if(native.length>8*1024*1024)throw new Error("This native PDF page exceeds the 8 MB upload limit.");
    if(session!==state.sessionVersion)return;
    const result=await api(roomPath()+"/slides",{method:"POST",token:state.token,body:{
      label,sourceKey,pdf:bytesToBase64(native),image:image.toDataURL("image/jpeg",.8)
    }});
    if(session!==state.sessionVersion)return;
    revealedSourcePages.add(sourceKey);
    if(!result.existing)updateLastRevealTime(new Date());
    $("connection").textContent=result.existing?`Page ${page} presented · already revealed`:`Page ${page} revealed`;
    void refresh();
  }catch(error){
    if(session===state.sessionVersion)notice("Clean screen updated. Student reveal failed: "+error.message);
  }finally{
    if(session===state.sessionVersion){
      revealsInProgress.delete(sourceKey);
      syncPresentRevealButton();
    }
  }
}
$("reveal").onclick=presentAndRevealPage;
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
function deckMarksByPage(){
  const activePage=state.page,activeMarks=teacherBoard.getMarks();
  return Array.from({length:state.pdf.numPages},(_,index)=>{
    const page=index+1;
    return page===activePage?activeMarks:readTeacherAnnotations(annotationKey(fileKey,page)).marks||[];
  });
}
function updateDeckAnnotationCount(){
  if(!$("projectionOptions").matches(":popover-open"))return;
  const label=$("deckAnnotationCount");
  label.hidden=$("downloadDeck").disabled||!teacherPageReady;
  if(label.hidden)return;
  const count=deckMarksByPage().filter(marks=>marks.length).length;
  const message=`${count} of ${state.pdf.numPages} pages annotated`;
  if(label.textContent!==message)label.textContent=message;
}
let exportingDeck=false;
$("downloadDeck").onclick=async event=>{
  const trigger=event.currentTarget;
  if(exportingDeck||!teacherPageReady||!pdfBytes||state.pdf.numPages<2)return;
  const bytes=pdfBytes,marksByPage=deckMarksByPage();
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
async function join(code,name,{resume=false}={}){
  const data=await api("/api/rooms/"+code);
  state.sessionVersion++;studentActivity=null;latestStudentFeedback=[];
  sharedStudentSlides.clear();studentShareProgress="";failedStudentShare=null;syncStudentShareLabel();
  studentFeedbackReadAt=Number(store.get("paperdesk.feedback.seen."+code,0))||0;
  updateStudentFeedbackBadge(0);
  lastViewedSlide=null;
  lastCompletedSlide=null;
  Object.assign(state,{role:"student",room:code,name,participant:null,workDirty:false,workRevision:0});
  await ensureParticipant(code,name);
  studentBoard.restorePenWidth(state.participant?store.get(studentPenWidthKey()):null);
  $("share").disabled=false;
  const savedBookmarks=store.get(studentBookmarksKey(),[]);
  studentBookmarks=new Set(Array.isArray(savedBookmarks)?savedBookmarks:[]);
  resetStudentSlideFilters();
  if(resume)restoreStudentSlideSearch();
  else rememberStudentSlideSearch();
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
  clearRememberedStudentSlideSearch();
  if(state.workDirty)await syncStudent(true);
  location.href="/join";
};
if(queryCode){
  const previous=store.get("paperdesk.classroom.joined."+queryCode);
  if(previous) void join(queryCode,previous,{resume:true}).catch(error=>{if(error.status===410){clearRememberedStudentSlideSearch();store.remove("paperdesk.classroom.joined."+queryCode);store.remove(participantKey(queryCode));}notice(error.message);});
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
let lastTeacherStudents=[],liveMonitorSlides=[];
let latestStudentFeedback=[],studentFeedbackReadAt=0;
const sharedStudentSlides=new Map();
let studentShareProgress="",failedStudentShare=null;
function syncStudentShareLabel(){
  const alreadyShared=sharedStudentSlides.has(state.current)||
    latestStudentFeedback.some(item=>String(item.slide)===String(state.current));
  const workspace=studentView==="Graph"?"graph":"slide";
  const canRetry=failedStudentShare?.version===state.boardVersion&&failedStudentShare.view===studentView;
  const action=alreadyShared?`Update shared ${workspace}`:`Share ${workspace} with teacher`;
  const label=studentShareProgress||(canRetry?"Retry share":action);
  if($("share").textContent!==label)$("share").textContent=label;
  const time=sharedStudentSlides.get(state.current),status=$("lastStudentShare");
  status.hidden=!time;
  if(time){
    status.dateTime=time.toISOString();
    status.textContent="Shared at "+time.toLocaleTimeString([],{hour:"numeric",minute:"2-digit"});
  }
}
function liveStatus(student){
  const age=Date.now()-Number(student.last_seen),activityAge=Date.now()-Number(student.last_activity);
  if(age>7000)return {key:"disconnected",label:"Disconnected"};
  if(activityAge<5000){const labels={writing:'Writing',graph:'Working on graph',navigating:'Navigating slides',interacting:'Active',shared:'Shared work'};if(labels[student.activity_kind])return {key:'active',label:labels[student.activity_kind]};}
  if(activityAge>45000)return {key:"idle",label:`Idle ${Math.floor(activityAge/60000)||'<1'}m`};
  return {key:"connected",label:"Connected"};
}
function liveSlideLabel(slides,id){return slides.find(slide=>slide.id===id)?.label||"No slide open";}
function getLiveSlideImage(id,room=state.room){
  const key=`${room}:${id}`;
  if(!id)return Promise.resolve(null);if(liveSlideCache.has(key))return liveSlideCache.get(key);
  const promise=new Promise(resolve=>{const image=new Image();image.onload=()=>resolve(image);image.onerror=()=>resolve(null);image.src=`/api/rooms/${room}/slides/${id}`;});
  liveSlideCache.set(key,promise);return promise;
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
async function renderLiveBoard(canvas,board,targetWidth=300,room=state.room){
  if(!board){drawEmptyLiveCanvas(canvas);return;}
  if(board.view==="graph"){
    const image=await getLiveGraphImage(board.graphImage);if(!image){drawEmptyLiveCanvas(canvas,"Graph preview unavailable");return;}
    const width=Math.max(180,Math.min(targetWidth,image.naturalWidth||targetWidth)),height=Math.max(110,Math.round(width*(image.naturalHeight||1)/(image.naturalWidth||1)));
    canvas.width=width;canvas.height=height;const context=canvas.getContext("2d");context.fillStyle="#fff";context.fillRect(0,0,width,height);context.drawImage(image,0,0,width,height);return;
  }
  if(!board.sourceHeight||!board.logicalHeight||!board.slide){drawEmptyLiveCanvas(canvas);return;}
  const width=Math.max(180,targetWidth),visibleHeight=board.scratch?board.logicalHeight:board.sourceHeight,height=Math.max(110,Math.round(width*visibleHeight/1000));
  canvas.width=width;canvas.height=height;const context=canvas.getContext("2d");context.fillStyle="#fff";context.fillRect(0,0,width,height);
  const image=await getLiveSlideImage(board.slide,room),sourcePixels=width*board.sourceHeight/1000;if(image)context.drawImage(image,0,0,width,sourcePixels);
  if(board.scratch&&sourcePixels<height){context.fillStyle="#dff1ec";context.fillRect(0,sourcePixels,width,Math.min(5,height-sourcePixels));}
  const marks=Array.isArray(board.marks)?board.marks:[];try{await loadMarkImages(marks);}catch{}
  const scale=width/1000;context.save();context.setTransform(scale,0,0,scale,0,0);for(const mark of marks){try{paintMark(context,mark);}catch{}}context.restore();
}
function showLivePreviewError(id){
  const error=$("livePreviewError"),work=liveWorkCache.get(id);
  error.hidden=!work?.unavailable;
  const label=work?.board?"Live preview couldn’t refresh. Showing the last available view.":"Live preview unavailable.";
  if(!error.hidden&&error.textContent!==label)error.textContent=label;
}
function syncLiveStudentNavigation(){
  const id=$("liveViewer").dataset.studentId;
  const index=lastTeacherStudents.findIndex(student=>student.id===id);
  $("livePreviousStudent").disabled=index<=0;
  $("liveNextStudent").disabled=index<0||index>=lastTeacherStudents.length-1;
}
function stepLiveStudent(offset){
  const dialog=$("liveViewer");
  if(!dialog.open)return;
  const index=lastTeacherStudents.findIndex(student=>student.id===dialog.dataset.studentId);
  const student=index<0?null:lastTeacherStudents[index+offset];
  if(student)openLiveStudent(student,liveMonitorSlides);
}
$("livePreviousStudent").onclick=()=>stepLiveStudent(-1);
$("liveNextStudent").onclick=()=>stepLiveStudent(1);
function updateLiveViewer(slides){
  syncLiveStudentNavigation();
  const dialog=$("liveViewer");if(!dialog?.open)return;const id=dialog.dataset.studentId,student=lastTeacherStudents.find(item=>item.id===id);if(!student)return;
  const status=liveStatus(student);$("liveStudentTitle").textContent=student.name;$("liveStudentMeta").textContent=`${status.label} · ${liveSlideLabel(slides,student.current_slide)}`;
  showLivePreviewError(id);
  liveViewport.update(liveWorkCache.get(id)?.board||null,id);
}
function openLiveStudent(student,slides){
  const dialog=$("liveViewer");
  if(dialog.open){liveViewport.close();resetLiveSnip();}
  dialog.dataset.studentId=student.id;const status=liveStatus(student);$("liveStudentTitle").textContent=student.name;
  $("liveStudentMeta").textContent=`${status.label} · ${liveSlideLabel(slides,student.current_slide)}`;if(!dialog.open)dialog.showModal();showLivePreviewError(student.id);syncLiveStudentNavigation();liveViewport.open(liveWorkCache.get(student.id)?.board||null,student.id);
}
async function refreshStudentMonitor(slides){
  const session=state.sessionVersion;
  const {students}=await api(roomPath()+"/students",{token:state.token});lastTeacherStudents=students;liveMonitorSlides=slides;const ids=new Set(students.map(student=>student.id));
  for(const id of [...liveWorkCache.keys()])if(!ids.has(id))liveWorkCache.delete(id);
  await Promise.all(students.map(async student=>{
    const version=Number(student.work_version)||0,cached=liveWorkCache.get(student.id);if(version<=0){if(!cached)liveWorkCache.set(student.id,{version:0,board:null});return;}
    if(cached?.version===version&&!cached.unavailable)return;
    try{
      const work=await api(roomPath()+"/students/"+student.id+"/work",{token:state.token});
      if(session===state.sessionVersion)liveWorkCache.set(student.id,{version:Number(work.workVersion)||version,board:work.board});
    }catch{
      if(session===state.sessionVersion)liveWorkCache.set(student.id,{...cached,unavailable:true});
    }
  }));
  if(session!==state.sessionVersion)return;
  const refreshed=$("studentMonitorRefreshed"),now=new Date();
  refreshed.dateTime=now.toISOString();
  refreshed.textContent="Last refreshed "+now.toLocaleTimeString([], {hour:"numeric",minute:"2-digit"});
  refreshed.hidden=false;
  const connected=students.filter(student=>liveStatus(student).key!=="disconnected").length;$("studentCount").textContent=students.length?`${connected} connected · ${students.length} joined`:"No students joined";$("monitorEmpty").hidden=students.length>0;
  const cards=students.map(student=>{const status=liveStatus(student),card=document.createElement("button");card.type="button";card.className="student-card";card.setAttribute("aria-label",`Open ${student.name}'s live whiteboard`);
    const head=document.createElement("div");head.className="student-card-head";const left=document.createElement("div"),name=document.createElement("div"),meta=document.createElement("div");name.className="student-card-name";name.textContent=student.name;meta.className="student-card-meta";meta.textContent=liveSlideLabel(slides,student.current_slide);left.append(name,meta);
    const badge=document.createElement("span");badge.className="student-status "+status.key;badge.textContent=status.label;head.append(left,badge);const canvas=document.createElement("canvas");const preview=liveWorkCache.get(student.id);
    if(preview?.unavailable&&!preview.board){
      drawEmptyLiveCanvas(canvas,"Live preview unavailable");
      canvas.setAttribute("aria-label","Live preview unavailable");
    }else void renderLiveBoard(canvas,preview?.board,300);card.append(head,canvas);card.onclick=()=>openLiveStudent(student,slides);return card;});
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
  const sourceLabel=$("liveStudentMeta").textContent.split(" · ").slice(1).join(" · ");
  if(!liveViewport.selectRegion(async(image,ratio)=>{
    resetLiveSnip();
    if(!image)return;
    try{
      await teacherBoard.placeSnippet(image,ratio);
      if(!dialog.open||dialog.dataset.studentId!==studentId)return;
      setView("teacher","Slide");dialog.close();
      $("connection").textContent=`Snippet from ${sourceLabel||"the live slide"}. Click or drag to place it.`;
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

if(teacherAccount?.owner)mountOwnerMonitor({api,renderStudentBoard:renderLiveBoard});
let teacherPreviewPending=false,lastTeacherPreview=0;
async function publishTeacherPreview(){
  if(!teacherAccount||state.role!=="teacher"||teacherPreviewPending||Date.now()-lastTeacherPreview<8000)return;
  const {room,sessionVersion}=state;
  lastTeacherPreview=Date.now();teacherPreviewPending=true;
  try{
    let source=null;
    if(teacherView==="Graph")source=teacherGraph.snapshot();
    else if(teacherPageReady)source=await teacherBoard.snapshot();
    if(state.sessionVersion!==sessionVersion||state.room!==room)return;
    let image=null;
    if(source){
      const canvas=document.createElement("canvas");
      const scale=Math.min(1,900/Math.max(source.width,source.height));
      canvas.width=Math.max(1,Math.round(source.width*scale));canvas.height=Math.max(1,Math.round(source.height*scale));
      canvas.getContext("2d").drawImage(source,0,0,canvas.width,canvas.height);
      image=canvas.toDataURL("image/jpeg",.75);
    }
    await api("/api/teacher/heartbeat",{method:"POST",body:{code:room,image}});
  }catch{/* The next refresh can retry. */}
  finally{teacherPreviewPending=false;}
}
let refreshing=false;
async function refresh(){
  if(!state.room || refreshing)return;
  refreshing=true;
  const version=state.sessionVersion;
  try {
    const data=await api(roomPath(),{token:state.token});
    if(version!==state.sessionVersion)return;
    (state.role==="student"?studentTimer:teacherTimer).sync(data.timer,data._serverNow);
    if(state.role==="teacher"){syncCleanTimer(data.timer,data._serverNow);void publishTeacherPreview();}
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
      const {submissions}=await api(roomPath()+"/submissions",{token:state.token});
      if(version!==state.sessionVersion)return;
      sharedSubmissions=submissions;
      sharedSlideNames=new Map(data.slides.map(slide=>[slide.id,slide.label]));
      const revealed=$("revealed"),slideKey=JSON.stringify([...sharedSlideNames]);
      if(revealed.dataset.key!==slideKey){
        list(revealed,data.slides,slide=>button(slide.label,()=>openSharedSlide(slide.id)));
        revealed.dataset.key=slideKey;
      }
      filterRevealedSlides();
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
    }else{
      $("connection").textContent=!navigator.onLine?"Connection offline · waiting for network":
        error.status===404?"Connection: class unavailable · retrying":"Connection interrupted · retrying";
    }
  } finally{refreshing=false;}
}
window.addEventListener("offline",()=>{
  if(state.room)$("connection").textContent="Connection offline · waiting for network";
});
window.addEventListener("online",()=>{
  if(state.room){
    $("connection").textContent="Connection restored · reconnecting";
    void refresh();
  }
});
setInterval(()=>void refresh(),1200);
let sharedSubmissions=[],sharedSlideNames=new Map(),sharedReviewOrder=[],sharedReviewFilter="all";
const sharedGroupExpansion=new Map();
const toggleSharedGroups=$("toggleSharedGroups");
function syncSharedGroupToggle(){
  const groups=[...$("inbox").querySelectorAll("details[data-student]")];
  toggleSharedGroups.hidden=groups.length===0;
  const label=groups.length&&groups.every(group=>group.open)?"Collapse groups":"Expand groups";
  if(toggleSharedGroups.textContent!==label)toggleSharedGroups.textContent=label;
}
toggleSharedGroups.onclick=()=>{
  const groups=[...$("inbox").querySelectorAll("details[data-student]")];
  const open=!groups.every(group=>group.open);
  for(const group of groups)group.open=open;
  syncSharedGroupToggle();
};
const showAllSubmissions=$("showAllSubmissions"),showUnreviewedSubmissions=$("showUnreviewedSubmissions");
const startSharedReview=$("startSharedReview");
startSharedReview.onclick=()=>{
  const item=sharedReviewOrder[0];
  if(sharedReviewFilter!=="pending"||!item||!state.room)return;
  void viewSubmission(item,sharedSlideNames.get(item.slide),startSharedReview);
};
function openSharedSlide(slideId){
  sharedSlideFilter.value=String(slideId);
  renderSharedWork();
  if($("sharedPanel").hidden)$("sharedPanelToggle").click();
  sharedSlideFilter.focus({preventScroll:true});
}
const sharedSlideFilter=$("sharedSlideFilter");
sharedSlideFilter.onchange=renderSharedWork;
const sharedStudentSearch=$("sharedStudentSearch");
sharedStudentSearch.oninput=renderSharedWork;
const clearSharedWorkFilters=$("clearSharedWorkFilters");
function resetSharedWorkFilters(){
  sharedStudentSearch.value="";
  sharedSlideFilter.value="";
  sharedReviewFilter="all";
}
clearSharedWorkFilters.onclick=()=>{
  resetSharedWorkFilters();
  renderSharedWork();
  sharedStudentSearch.focus({preventScroll:true});
};
const showReviewedSubmissions=$("showReviewedSubmissions");
const showDraftSubmissions=$("showDraftSubmissions");
for(const [control,filter] of [[showAllSubmissions,"all"],[showUnreviewedSubmissions,"pending"],[showReviewedSubmissions,"reviewed"],[showDraftSubmissions,"drafts"]]){
  control.onclick=()=>{
    sharedReviewFilter=filter;
    renderSharedWork();
  };
}
function needsSharedFeedback(item){
  return !item.feedback_time||item.time>item.feedback_time;
}
function updateSharedReviewCount(count){
  const control=$("sharedPanelToggle"),badge=$("sharedWorkReviewCount");
  badge.hidden=count===0;
  if(badge.textContent!==String(count))badge.textContent=String(count);
  const label=count?`Shared work, ${count} to review`:"Shared work";
  if(control.getAttribute("aria-label")!==label)control.setAttribute("aria-label",label);
}
const sharedReviewLabels={all:"All shared work",pending:"Needs feedback",reviewed:"Reviewed",drafts:"Feedback drafts"};
function renderSharedWork(){
  updateSharedReviewCount(sharedSubmissions.filter(needsSharedFeedback).length);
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
  const clearableFilters=[
    sharedReviewFilter!=="all"&&"review status",
    selectedSlide&&"slide",
    sharedStudentSearch.value&&"student search"
  ].filter(Boolean);
  clearSharedWorkFilters.hidden=clearableFilters.length===0;
  const clearLabel=`Clear filters (${clearableFilters.length})`;
  const clearDescription=`Clear filters: ${clearableFilters.join(", ")}`;
  if(clearSharedWorkFilters.textContent!==clearLabel)clearSharedWorkFilters.textContent=clearLabel;
  if(clearSharedWorkFilters.title!==clearDescription){
    clearSharedWorkFilters.title=clearDescription;
    clearSharedWorkFilters.setAttribute("aria-label",clearDescription);
  }
  const matching=sharedSubmissions.filter(item=>
    (!selectedSlide||String(item.slide)===selectedSlide)&&
    (!studentQuery||item.name.toLowerCase().includes(studentQuery)));
  const unreviewed=matching.filter(needsSharedFeedback);
  const reviewed=matching.filter(item=>item.feedback_time&&item.feedback_time>=item.time);
  const drafts=matching.filter(item=>feedbackDrafts.has(feedbackSaveKey(state.room,item.id)));
  const items=sharedReviewFilter==="pending"?unreviewed:
    sharedReviewFilter==="reviewed"?reviewed:sharedReviewFilter==="drafts"?drafts:matching;
  const draftLabel=`Feedback drafts (${drafts.length})`;
  if(showDraftSubmissions.textContent!==draftLabel)showDraftSubmissions.textContent=draftLabel;
  showDraftSubmissions.setAttribute("aria-pressed",String(sharedReviewFilter==="drafts"));
  const reviewedLabel=`Reviewed (${reviewed.length})`;
  if(showReviewedSubmissions.textContent!==reviewedLabel)showReviewedSubmissions.textContent=reviewedLabel;
  startSharedReview.hidden=sharedReviewFilter!=="pending"||items.length===0;
  const updated=unreviewed.filter(item=>item.feedback_time).length;
  const label=`Needs feedback (${unreviewed.length}${updated? `, ${updated} updated`:""})`;
  if(showUnreviewedSubmissions.textContent!==label)showUnreviewedSubmissions.textContent=label;
  showAllSubmissions.setAttribute("aria-pressed",String(sharedReviewFilter==="all"));
  showUnreviewedSubmissions.setAttribute("aria-pressed",String(sharedReviewFilter==="pending"));
  showReviewedSubmissions.setAttribute("aria-pressed",String(sharedReviewFilter==="reviewed"));
  const key=JSON.stringify([state.room,sharedReviewFilter,selectedSlide,!!studentQuery,!!matching.length,items.map(item=>[item,sharedSlideNames.get(item.slide),feedbackDrafts.has(feedbackSaveKey(state.room,item.id))])]);
  if(inbox.dataset.key===key)return;
  inbox.dataset.key=key;
  empty.hidden=items.length>0;
  empty.textContent=matching.length?(sharedReviewFilter==="drafts"?"No unsent feedback drafts match these filters.":sharedReviewFilter==="reviewed"?"No current submissions have feedback.":"All shared work has feedback.")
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
  const studentCount=$("sharedStudentCount");
  const slideLabel=sharedSlideFilter.selectedOptions[0]?.textContent||"All slides";
  const reviewLabel=sharedReviewLabels[sharedReviewFilter];
  const countLabel=`${groups.size} student${groups.size===1?"":"s"} · ${slideLabel} · ${reviewLabel}`;
  studentCount.hidden=items.length===0;
  if(studentCount.textContent!==countLabel)studentCount.textContent=countLabel;
  sharedReviewOrder=[...groups.values()].flat();
  inbox.replaceChildren(...[...groups].map(([student,submissions])=>{
    const details=document.createElement("details"),summary=document.createElement("summary"),entries=document.createElement("ul");
    details.dataset.student=student;
    details.ontoggle=syncSharedGroupToggle;
    details.open=sharedGroupExpansion.get(student)??(groups.size===1);
    summary.textContent=`${submissions[0].name} (${submissions.length})`;
    const pending=submissions.filter(needsSharedFeedback).length;
    if(pending&&sharedReviewFilter!=="pending"){
      const badge=document.createElement("span");
      badge.className="shared-pending-count";
      badge.textContent=`${pending} to review`;
      summary.append(" ",badge);
    }
    summary.dataset.inboxFocus="student:"+student;
    list(entries,submissions,item=>{
      const slide=sharedSlideNames.get(item.slide)||"Slide";
      const time=new Date(item.time).toLocaleTimeString([],{hour:"numeric",minute:"2-digit"});
      const action=button(`${slide} · ${time}${item.feedback_time?(item.time>item.feedback_time?" · Updated after feedback":" · Reviewed"):""}`,event=>void viewSubmission(item,slide,event.currentTarget));
      if(feedbackDrafts.has(feedbackSaveKey(state.room,item.id)))action.append(" · Feedback draft");
      action.dataset.inboxFocus="submission:"+item.id;
      return action;
    });
    details.append(summary,entries);
    return details;
  }));
  syncSharedGroupToggle();
  if(focusKey)focusSharedWork(focusKey);
  syncSubmissionNavigation();
}
function focusSharedWork(key,{reveal=false}={}){
  const same=[...$("inbox").querySelectorAll("[data-inbox-focus]")].find(element=>element.dataset.inboxFocus===key);
  const target=same||(sharedReviewFilter==="pending"?showUnreviewedSubmissions:
    sharedReviewFilter==="reviewed"?showReviewedSubmissions:showAllSubmissions);
  if(reveal&&same){
    const group=same.closest("details");
    if(group)group.open=true;
    same.scrollIntoView({block:"nearest",inline:"nearest"});
  }
  target.focus({preventScroll:true});
}
let submissionDocument,submissionGeneration=0,activeSubmission=null,submissionLoading=false,submissionOpener=null;
const previousSubmissionButton=$("previousSubmission"),nextSubmissionButton=$("nextSubmission");
function adjacentSharedSubmission(offset){
  if(!state.room||!activeSubmission||submissionLoading)return null;
  const index=sharedReviewOrder.findIndex(item=>item.id===activeSubmission.id);
  if(index<0)return null;
  const adjacent=sharedReviewOrder[index+offset];
  return adjacent&&sharedSubmissions.find(item=>item.id===adjacent.id);
}
function syncSubmissionNavigation(){
  for(const [control,offset,label] of [
    [previousSubmissionButton,-1,"Previous submission"],
    [nextSubmissionButton,1,"Next submission"]
  ]){
    const item=adjacentSharedSubmission(offset);
    const name=item?.name?.trim();
    control.setAttribute("aria-disabled",String(!item));
    if(name){
      control.title=`${label}: ${name}`;
      control.setAttribute("aria-label",control.title);
    }else{
      control.removeAttribute("title");
      control.removeAttribute("aria-label");
    }
  }
  const position=$("submissionReviewPosition");
  const index=sharedReviewOrder.findIndex(item=>item.id===activeSubmission?.id);
  position.hidden=!activeSubmission||submissionLoading;
  const queueStatus=!sharedReviewOrder.length?"No submissions in this queue":
    index<0?"Submission outside this queue":`${index+1} of ${sharedReviewOrder.length}`;
  const label=`${sharedReviewLabels[sharedReviewFilter]} · ${queueStatus}`;
  if(position.textContent!==label)position.textContent=label;
}
for(const [control,offset] of [[previousSubmissionButton,-1],[nextSubmissionButton,1]]){
  control.onclick=()=>{
    const item=adjacentSharedSubmission(offset);
    if(item)void viewSubmission(item,sharedSlideNames.get(item.slide),submissionOpener);
  };
}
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
      syncSlideSelection();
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
function openStudentFeedback(currentOnly){
  feedbackCurrentSlideOnly.checked=currentOnly;
  feedbackCurrentSlideOnly.parentElement.hidden=state.current===null;
  $("studentFeedbackDialog").showModal();
  updateStudentFeedback();
}
$("studentFeedback").onclick=()=>openStudentFeedback(false);
$("currentSlideFeedback").onclick=()=>openStudentFeedback(true);
function syncFeedbackEditor(){
  syncSubmissionNavigation();
  const deliveredAt=$("feedbackDeliveredAt");
  const time=new Date(activeSubmission?.feedback_time??NaN);
  deliveredAt.hidden=!activeSubmission?.participant_id||!Number.isFinite(time.getTime());
  if(!deliveredAt.hidden){
    deliveredAt.dateTime=time.toISOString();
    const label="Feedback sent "+time.toLocaleString([], {dateStyle:"medium",timeStyle:"short"});
    if(deliveredAt.textContent!==label)deliveredAt.textContent=label;
  }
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
  const hadDraft=feedbackDrafts.has(key);
  if(changed)feedbackDrafts.set(key,draft);
  else feedbackDrafts.delete(key);
  if(hadDraft!==changed)renderSharedWork();
  const status=changed?"Draft kept in this tab.":"";
  if($("feedbackStatus").textContent!==status)$("feedbackStatus").textContent=status;
  syncFeedbackEditor();
}
$("feedbackRating").onchange=updateFeedbackDraft;
$("feedbackComment").oninput=updateFeedbackDraft;
$("viewer").addEventListener("keydown",event=>{
  if(event.defaultPrevented||event.isComposing||event.repeat||event.code!=="KeyF"||
    !event.altKey||!event.shiftKey||event.ctrlKey||event.metaKey)return;
  const field=$("feedbackComment");
  if(field.disabled)return;
  event.preventDefault();
  $("submissionFeedback").open=true;
  field.focus();
});
$("discardFeedbackDraft").onclick=()=>{
  if(!activeSubmission)return;
  fillFeedbackEditor(activeSubmission);
  updateFeedbackDraft();
  $("feedbackStatus").textContent="Feedback draft discarded.";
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
    if(sameSession())renderSharedWork();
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
  const olderFeedback=item.feedback_time&&item.time>item.feedback_time;
  $("feedbackStatus").textContent=pending?"Sending feedback…":draft?"Draft kept in this tab.":
    olderFeedback?"Existing feedback applies to an earlier version of this work.":"";
  $("submissionBoard").setAttribute("aria-busy","true");
  syncFeedbackEditor();
  let nextDoc;
  try {
    const option=Array.from(sharedSlideFilter.options).find(option=>option.value===String(item.slide));
    const heading=$("submissionTitle");
    heading.textContent=item.name+" · "+(option?.textContent||slide||"Slide");
    heading.title=heading.textContent;
    const originalShare=$("submissionOriginalShare");
    const originalTime=new Date(item.original_share_time??NaN);
    const hasOriginalTime=Number.isFinite(originalTime.getTime());
    originalShare.hidden=!olderFeedback&&!(hasOriginalTime&&item.time>item.original_share_time);
    originalShare.replaceChildren();
    if(!originalShare.hidden){
      if(hasOriginalTime){
        const timestamp=document.createElement("time");
        timestamp.dateTime=originalTime.toISOString();
        timestamp.textContent=originalTime.toLocaleString([], {dateStyle:"medium",timeStyle:"short"});
        originalShare.append("Originally shared ",timestamp);
      }else originalShare.textContent="Original share time unavailable.";
    }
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
  const sourceSlide=sharedSlideNames.get(activeSubmission?.slide)||"Shared slide";
  submissionBoard.selectRegion(async region=>{
    const version=submissionGeneration;
    try{
      $("submissionStatus").textContent="Preparing snippet…";
      const image=await submissionBoard.snapshotRegion(region);
      if(version!==submissionGeneration)return;
      await teacherBoard.placeSnippet(image,region.width/region.height);
      $("viewer").close();
      $("connection").textContent=`Snippet from ${sourceSlide}. Click or drag to place it.`;
    }catch(error){$("submissionStatus").textContent=error.message;}
  });
};
$("viewer").onclose=()=>{
  const reviewKey=activeSubmission?"submission:"+activeSubmission.id:null;
  submissionGeneration++;activeSubmission=null;submissionLoading=false;
  submissionBoard.cancelSelection();
  const opener=submissionOpener;
  submissionOpener=null;
  if(reviewKey&&!$("sharedPanel").hidden)focusSharedWork(reviewKey,{reveal:true});
  else if(opener?.isConnected)opener.focus({preventScroll:true});
};

async function updateStudent(slides) {
  const changed=slides.length!==state.slides.length;
  if(slides.length>state.slides.length&&studentSlidesPanel.hidden){
    unviewedReveal=slides.at(-1).id;
  }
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
function warnBeforeLosingNote(event){
  event.preventDefault();
  event.returnValue=true;
}
function syncNoteUnloadWarning(){
  if([...localNoteDrafts.values()].some(note=>note.trim())){
    window.addEventListener("beforeunload",warnBeforeLosingNote);
  }else{
    window.removeEventListener("beforeunload",warnBeforeLosingNote);
  }
}
let activeStudentNote=null;
const studentNoteKey=id=>`${workKey(id)}.notes.${state.participant.id}`;
function readStudentNote(key){
  const saved=localNoteDrafts.get(key)??store.get(key,"");
  return typeof saved==="string"?saved:"";
}
const studentNotesInput=$("studentNotes");
function updateStudentNotesCount(){
  const length=studentNotesInput.value.length,limit=studentNotesInput.maxLength;
  $("studentNotesCount").textContent=`${length} / ${limit} characters`;
  const warning=$("studentNotesLimit");
  const message=length>=limit?"Character limit reached. Delete some text to add more.":"";
  if(warning.textContent!==message)warning.textContent=message;
}
function syncStudentNoteStatus(){
  const text=studentNotesInput.value.trim();
  const tabOnly=localNoteDrafts.has(activeStudentNote);
  const graphSlide=state.slides.some(slide=>slide.id===state.current&&slide.graph);
  const emptyNote=graphSlide?"No notes for this graph yet.":"No note for this slide.";
  const label=tabOnly
    ?(text?"Storage unavailable. Download this note before closing or reloading the tab.":"Note is blank in this tab. The previously saved note may still be in this browser.")
    :(text?"Saved in this browser.":emptyNote);
  const status=$("studentNotesStatus");
  if(status.textContent!==label)status.textContent=label;
}
let studentNotesLauncher=null;
function openStudentNotes(event){
  if(!state.room||!state.participant||state.current===null||studentLoadingSlide!==null)return;
  studentNotesLauncher=event.currentTarget;
  activeStudentNote=studentNoteKey(state.current);
  $("studentNotesTitle").textContent=`My notes · ${$("workTitle").textContent}`;
  studentNotesInput.value=readStudentNote(activeStudentNote);
  updateStudentNotesCount();
  const slide=state.slides.find(item=>item.id===state.current);
  const slideDownload=$("downloadCurrentSlideNotes");
  slideDownload.disabled=!slide;
  slideDownload.onclick=()=>{if(slide&&activeStudentNote)downloadStudentNotes([slide],slide);};
  syncStudentNoteStatus();
  $("studentNotesDialog").showModal();
}
$("openStudentNotes").onclick=openStudentNotes;
$("openNotesFromKeyboardHelp").onclick=openStudentNotes;
studentNotesInput.oninput=()=>{
  if(!activeStudentNote)return;
  updateStudentNotesCount();
  const value=studentNotesInput.value;
  const saved=store.set(activeStudentNote,value);
  if(saved)localNoteDrafts.delete(activeStudentNote);
  else localNoteDrafts.set(activeStudentNote,value);
  syncNoteUnloadWarning();
  syncStudentNoteStatus();
};
$("copyStudentNote").onclick=async()=>{
  const text=studentNotesInput.value;
  const note=activeStudentNote;
  const status=$("studentNotesStatus");
  if(!note||!text.trim()){status.textContent="Add a note before copying.";return;}
  try{
    await navigator.clipboard.writeText(text);
    if(activeStudentNote===note)status.textContent="Note copied.";
  }catch{
    if(activeStudentNote!==note)return;
    studentNotesInput.focus({preventScroll:true});
    studentNotesInput.select();
    status.textContent="Note selected. Use your device’s copy command.";
  }
};
$("studentNotesDialog").addEventListener("keydown",event=>{
  if(event.defaultPrevented||event.isComposing||event.repeat||event.code!=="KeyC"||
    !event.altKey||!event.shiftKey||event.ctrlKey||event.metaKey)return;
  event.preventDefault();
  $("copyStudentNote").click();
});
$("studentNotesDialog").onclose=()=>{
  activeStudentNote=null;
  const launcher=studentNotesLauncher;
  studentNotesLauncher=null;
  syncSlideSelection();
  if(!launcher)return;
  if(launcher.isConnected&&!launcher.disabled&&launcher.getClientRects().length){
    launcher.focus({preventScroll:true});
    return;
  }
  const fallback=launcher.id==="openNotesFromKeyboardHelp"
    ?$("studentSlidesToggle")
    :launcher.closest("details")?.querySelector("summary");
  fallback?.focus({preventScroll:true});
};
$("downloadStudentNotes").onclick=()=>downloadStudentNotes(state.slides);
function downloadStudentNotes(slides,onlySlide){
  if(!state.room||!state.participant)return;
  const revealNumbers=new Map(state.slides.map((slide,index)=>[slide.id,index+1]));
  const entries=slides.flatMap(slide=>{
    const note=readStudentNote(studentNoteKey(slide.id)).trim();
    const number=revealNumbers.get(slide.id);
    const heading=number?`Reveal ${number} · ${slide.label}`:slide.label;
    return note?[`${heading}\n${note}`]:[];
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
const studentUnreadFeedbackFilter=$("studentUnreadFeedbackFilter");
studentUnreadFeedbackFilter.onchange=syncSlideSelection;
function studentSlideSearchText(value){
  return value.toLowerCase().normalize("NFD").replace(/\p{M}/gu,"");
}
const studentSlideSearch=$("studentSlideSearch");
const studentSlideSearchSessionKey="paperdesk.classroom.activeSlideSearch";
function clearRememberedStudentSlideSearch(){
  try{sessionStorage.removeItem(studentSlideSearchSessionKey);}catch{/* Session storage may be disabled. */}
}
function rememberStudentSlideSearch(){
  const query=studentSlideSearch.value;
  if(!query){clearRememberedStudentSlideSearch();return;}
  if(!state.room||!state.participant)return;
  try{
    sessionStorage.setItem(studentSlideSearchSessionKey,JSON.stringify({room:state.room,participant:state.participant.id,query}));
  }catch{/* Slide search still works without session storage. */}
}
function restoreStudentSlideSearch(){
  try{
    const saved=JSON.parse(sessionStorage.getItem(studentSlideSearchSessionKey));
    if(saved?.room===state.room&&saved.participant===state.participant?.id&&typeof saved.query==="string"){
      studentSlideSearch.value=saved.query;
    }else clearRememberedStudentSlideSearch();
  }catch{clearRememberedStudentSlideSearch();}
}
studentSlideSearch.oninput=()=>{
  rememberStudentSlideSearch();
  syncSlideSelection();
};
const clearStudentSlideSearch=$("clearStudentSlideSearch");
clearStudentSlideSearch.onclick=()=>{
  studentSlideSearch.value="";
  rememberStudentSlideSearch();
  syncSlideSelection();
  studentSlideSearch.focus({preventScroll:true});
};
const clearStudentSlideFilters=$("clearStudentSlideFilters");
function resetStudentSlideFilters(){
  studentSlideSearch.value="";
  studentBookmarkFilter.checked=false;
  studentNotesFilter.checked=false;
  studentFeedbackFilter.checked=false;
  studentUnreadFeedbackFilter.checked=false;
}
clearStudentSlideFilters.onclick=()=>{
  resetStudentSlideFilters();
  rememberStudentSlideSearch();
  syncSlideSelection();
  const current=visibleCurrentSlideButton();
  current?.scrollIntoView({block:"nearest",inline:"nearest"});
  (current??studentSlideSearch).focus({preventScroll:true});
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
let unviewedReveal=null;
function setStudentSlidesOpen(open){
  if(open)unviewedReveal=null;
  studentSlidesPanel.hidden=!open;
  studentSlidesPanel.parentElement.toggleAttribute("data-slides-hidden",!open);
  studentSlidesToggle.setAttribute("aria-expanded",String(open));
  syncStudentSlidesToggle(state.slides.findIndex(slide=>slide.id===state.current));
}
function syncStudentSlidesToggle(index){
  const total=state.slides.length;
  const label=!studentSlidesPanel.hidden?"Hide slides":index>=0?
    `Show slides · ${index+1} of ${total}`:total>0?`Show slides (${total})`:"Show slides";
  if(unviewedReveal===state.current)unviewedReveal=null;
  const display=unviewedReveal!==null&&studentSlidesPanel.hidden?`${label} · New`:label;
  if(studentSlidesToggle.textContent!==display)studentSlidesToggle.textContent=display;
}
function visibleCurrentSlideButton(){
  return studentSlideList.querySelector('li:not([hidden]) button[data-slide-id][aria-pressed="true"]');
}
const studentSlidesPreference="paperdesk.classroom.studentSlidesOpen";
studentSlidesToggle.onclick=()=>{
  const open=studentSlidesPanel.hidden;
  setStudentSlidesOpen(open);
  store.set(studentSlidesPreference,open);
  if(open)visibleCurrentSlideButton()?.scrollIntoView({block:"nearest",inline:"nearest"});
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
  syncStudentShareLabel();
  const hasCurrentNote=!!state.participant&&state.current!==null&&
    Boolean(readStudentNote(studentNoteKey(state.current)).trim());
  $("currentSlideNote").hidden=!hasCurrentNote;
  bookmarkSlideButton.setAttribute("aria-pressed",String(studentBookmarks.has(String(state.current))));
  const bookmarkCount=state.slides.filter(slide=>studentBookmarks.has(String(slide.id))).length;
  const bookmarkLabel=`Bookmark slide (${bookmarkCount})`;
  if(bookmarkSlideButton.textContent!==bookmarkLabel)bookmarkSlideButton.textContent=bookmarkLabel;
  bookmarkSlideButton.setAttribute("aria-label",`Bookmark slide (${bookmarkCount} bookmarked in this class)`);
  const firstBookmark=state.slides.find(slide=>studentBookmarks.has(String(slide.id)));
  const jumpToBookmark=$("firstBookmarkedSlide");
  jumpToBookmark.hidden=!firstBookmark;
  jumpToBookmark.onclick=()=>{
    if(firstBookmark&&studentLoadingSlide===null&&firstBookmark.id!==state.current)void loadSlide(firstBookmark);
  };
  const noSlides=state.slides.length===0;
  $("studentSlideSearchControl").hidden=$("studentSlideFilters").hidden=$("studentBookmarkFilterLabel").hidden=noSlides;
  clearStudentSlideSearch.hidden=!studentSlideSearch.value;
  const query=studentSlideSearchText(studentSlideSearch.value.trim());
  const bookmarkedOnly=studentBookmarkFilter.checked;
  const notesOnly=studentNotesFilter.checked&&!!state.participant;
  const feedbackOnly=studentFeedbackFilter.checked;
  const unreadFeedbackOnly=studentUnreadFeedbackFilter.checked;
  const slidesWithUnreadFeedback=new Set(latestStudentFeedback
    .filter(item=>item.feedback_time>studentFeedbackReadAt).map(item=>String(item.slide)));
  const slidesWithFeedback=new Set(latestStudentFeedback.map(item=>String(item.slide)));
  $("currentSlideFeedback").hidden=!slidesWithFeedback.has(String(state.current));
  const revealQuery=query.match(/^(?:#\s*|reveal\s+)?(\d+)$/);
  const revealNumber=revealQuery?Number(revealQuery[1]):null;
  let visibleCount=0,currentSlideExclusions=[];
  for(const [index,link] of studentSlideList.querySelectorAll("button[data-slide-id]").entries()){
    const current=link.dataset.slideId===String(state.current);
    link.setAttribute("aria-pressed",String(current));
    const bookmarked=studentBookmarks.has(link.dataset.slideId);
    const hasNotes=!!state.participant&&!!readStudentNote(studentNoteKey(link.dataset.slideId)).trim();
    const hasFeedback=slidesWithFeedback.has(link.dataset.slideId);
    const title=state.slides[index].label;
    const showRevealNumber=bookmarked&&(bookmarkedOnly||!!query);
    const rowLabel=showRevealNumber?`#${index+1} · ${title}`:title;
    if(link.textContent!==rowLabel)link.textContent=rowLabel;
    const matchesSearch=studentSlideSearchText(title).includes(query)||revealNumber===index+1;
    const exclusions=[];
    if(!matchesSearch)exclusions.push("slide search");
    if(bookmarkedOnly&&!bookmarked)exclusions.push("Bookmarked only");
    if(notesOnly&&!hasNotes)exclusions.push("With my notes");
    if(feedbackOnly&&!hasFeedback)exclusions.push("With feedback");
    if(unreadFeedbackOnly&&!slidesWithUnreadFeedback.has(link.dataset.slideId))exclusions.push("Unread feedback");
    if(current)currentSlideExclusions=exclusions;
    link.parentElement.hidden=exclusions.length>0;
    if(!link.parentElement.hidden)visibleCount++;
    link.toggleAttribute("data-bookmarked",bookmarked);
    link.toggleAttribute("data-has-feedback",hasFeedback);
    link.toggleAttribute("data-has-notes",hasNotes);
    if(bookmarked||hasFeedback||hasNotes){
      const label=[title,showRevealNumber?`reveal ${index+1}`:"",bookmarked?"bookmarked":"",hasNotes?"personal notes available":"",hasFeedback?"teacher feedback available":""].filter(Boolean).join(", ");
      if(link.getAttribute("aria-label")!==label)link.setAttribute("aria-label",label);
    }else link.removeAttribute("aria-label");
  }
  const results=$("studentSlideResults");
  const checkedFilters=[bookmarkedOnly,notesOnly,feedbackOnly,unreadFeedbackOnly].filter(Boolean).length;
  const summary=$("studentSlideFiltersSummary");
  const otherFilters=checkedFilters-Number(bookmarkedOnly);
  const filterLabel=otherFilters?`More filters (${otherFilters})`:"More filters";
  if(summary.textContent!==filterLabel)summary.textContent=filterLabel;
  const activeFilters=checkedFilters+Number(Boolean(query));
  $("studentSlideKeyboardHint").hidden=visibleCount<2;
  clearStudentSlideFilters.hidden=state.slides.length===0||activeFilters===0;
  results.hidden=state.slides.length===0||activeFilters===0;
  let message=visibleCount===0?"No matching slides.":
    `${visibleCount} of ${state.slides.length} slides match.`;
  if(visibleCount===0&&activeFilters===1){
    if(bookmarkedOnly)message="No bookmarked slides yet.";
    if(notesOnly)message="No slides with notes yet.";
    if(feedbackOnly)message="No slides with teacher feedback yet.";
    if(unreadFeedbackOnly)message="No slides with unread feedback.";
  }
  if(currentSlideExclusions.length){
    message+=` Current slide excluded by ${currentSlideExclusions.join(", ")}.`;
  }
  if(results.textContent!==message)results.textContent=message;
  placeSlideRetry();
}
function updateLatest(){
  const notesFromHelp=$("openNotesFromKeyboardHelp");
  notesFromHelp.hidden=state.slides.length===0;
  notesFromHelp.disabled=!state.participant||state.current===null||studentLoadingSlide!==null;
  const latest=state.slides.at(-1);
  const latestButton=$("latest");
  latestButton.hidden=!latest||latest.id===state.current;
  if(latest){
    latestButton.textContent=`Latest slide · ${latest.label}`;
    latestButton.title=latestButton.textContent;
  }
  latestButton.onclick=()=>{if(latest)void loadSlide(latest);};
  const last=state.slides.find(slide=>slide.id===lastViewedSlide&&slide.id!==state.current);
  const lastButton=$("lastViewedStudentSlide");
  lastButton.disabled=!last||!state.room||studentLoadingSlide!==null;
  lastButton.title=last?last.label:"";
  lastButton.onclick=()=>{if(last&&!lastButton.disabled)void loadSlide(last);};
  const index=state.slides.findIndex(slide=>slide.id===state.current);
  syncStudentSlidesToggle(index);
  $("studentSlideNavigation").hidden=index<0||state.slides.length<2;
  studentSlideJump.selectedIndex=index;
  studentSlideJump.disabled=studentLoadingSlide!==null||!state.room;
  const navigationTargets=[
    ["studentFirstSlide",0],
    ["studentPreviousSlide",index-1],
    ["studentNextSlide",index+1]
  ];
  for(const [id,targetIndex] of navigationTargets){
    const control=$(id),target=state.slides[targetIndex];
    const available=index>=0&&targetIndex!==index&&!!target&&!!state.room&&studentLoadingSlide===null;
    control.setAttribute("aria-disabled",String(!available));
    control.onclick=()=>{if(available)void loadSlide(target);};
  }
}

let studentDocument,studentLoadingSlide=null,studentFailedSlide=null,studentSnapshotRender=null;
let lastViewedSlide=null,lastCompletedSlide=null;
const slideLoadStatus=$("slideLoadStatus"),retrySlide=$("retrySlide");
function failedSlideLink(){
  if(!studentFailedSlide)return null;
  return [...studentSlideList.querySelectorAll("li:not([hidden]) button[data-slide-id]")]
    .find(link=>link.dataset.slideId===String(studentFailedSlide.id))??null;
}
function placeSlideRetry(){
  const anchor=failedSlideLink()??slideLoadStatus;
  if(anchor.nextElementSibling!==retrySlide){
    const focused=document.activeElement===retrySlide;
    anchor.after(retrySlide);
    if(focused)retrySlide.focus({preventScroll:true});
  }
}
retrySlide.onclick=()=>{
  const slide=studentFailedSlide;
  if(!slide)return;
  const link=failedSlideLink();
  const listScrollTop=studentSlidesPanel.scrollTop;
  (link??$("studentSlideSearch")).focus({preventScroll:true});
  void loadSlide(slide,{listScrollTop});
};
async function loadSlide(slide,{listScrollTop}={}){
  if(!slide||!state.room||studentLoadingSlide===slide.id)return;
  studentLoadingSlide=slide.id;
  updateLatest();
  studentFailedSlide=null;
  retrySlide.hidden=true;
  placeSlideRetry();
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
    if(settings.scratchPaper==null&&!Object.hasOwn(settings,"scratchGrid")){
      settings.scratchPaper=store.get(studentScratchPaperPreference,"blank");
    }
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
    if(lastCompletedSlide!==slide.id){
      lastViewedSlide=lastCompletedSlide;
      lastCompletedSlide=slide.id;
    }
    store.set("paperdesk.classroom.slide."+state.room,state.current);
    showStudentLocalSave($("workStatus").textContent===studentStorageWarning?null:store.get(workKey()+".savedAt"));
    syncSlideSelection();updateLatest();
    slideLoadStatus.textContent="";
    if(listScrollTop!==undefined&&!studentSlidesPanel.hidden){
      studentSlidesPanel.scrollTop=listScrollTop;
    }
  }catch(error){
    if(currentRequest()){
      state.current=previousSlide;
      studentFailedSlide=slide;
      slideLoadStatus.setAttribute("data-error","");
      slideLoadStatus.textContent=`Could not load ${slide.label}.`;
      retrySlide.hidden=false;
      placeSlideRetry();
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
  failedStudentShare=null;
  studentShareProgress="Preparing snapshot…";
  syncStudentShareLabel();
  const room=state.room,session=state.sessionVersion,version=state.boardVersion,view=studentView;
  const {current:slide,name,participant}=state;
  const slideTitle=$("workTitle").textContent.trim()||"Untitled slide";
  const sameSession=()=>state.room===room&&state.sessionVersion===session;
  const sameView=()=>sameSession()&&state.boardVersion===version&&studentView===view;
  try{
    const work=view==="Graph"?undefined:{version:1,type:"slide",marks:studentBoard.getMarks(),scratch:studentBoard.getScratch()};
    const copy=view==="Graph"?studentGraph.snapshot():await renderStudentSnapshot();
    if(!sameSession())return;
    studentShareProgress="Sharing with teacher…";
    syncStudentShareLabel();
    const result=await api(`/api/rooms/${room}/submissions`,{method:"POST",token:participant?.token,
      body:{slide,name,participantId:participant?.id,image:copy.toDataURL("image/jpeg",.8),work}});
    if(sameSession()){
      sharedStudentSlides.set(slide,new Date());
      syncStudentShareLabel();
    }
    if(sameView()){
      noteStudentActivity("shared");
      workStatus(result.updated?`Updated your shared snapshot of “${slideTitle}”.`:`Shared a snapshot of “${slideTitle}” with your teacher.`);
    }
  }catch(error){
    if(sameView()){
      failedStudentShare={version,view};
      const detail=error.message?` ${error.message}`:"";
      workStatus("Could not share the snapshot."+detail+" Select Retry share to try again.");
    }
  }
  finally{
    if(sameSession()){
      studentShareProgress="";
      $("share").disabled=!state.room;
      syncStudentShareLabel();
    }
  }
};

$("revealGraph").onclick=async()=>{
  const session=state.sessionVersion;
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
    if(session===state.sessionVersion)updateLastRevealTime(new Date());
    $("connection").textContent="Graph revealed";void refresh();
  }catch(error){notice(error.message);}
  finally{$("revealGraph").disabled=false;}
};

const presentGraphButton=button("Present graph on clean screen",()=>{presentedKey="graph";lockedGraphCamera=graphCamera();scheduleGraphPresentation();});
$("teacherGraphOptions").append(presentGraphButton,button("Open clean screen",openCleanScreenFromWorkspace));
