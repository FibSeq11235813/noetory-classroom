import {createDemoProjection} from "./demo-stage.mjs";
import {normalizePageGuides} from "./page-guides.mjs?sync=822";
import {createClassTimer} from "./class-timer.mjs?sync=829";
import {createPresentationTools} from "./presentation-tools.mjs?sync=81";
import {createWhiteboard,loadPDF} from "./whiteboard.mjs?sync=822";
const board=createWhiteboard(document.getElementById("presentationBoard"),{readOnly:true});
const toolHost=document.createElement("div");document.body.append(toolHost);const tools=createPresentationTools(toolHost,guide=>board.setToolOverlay(guide));
const timerHost=document.createElement("div");timerHost.className="clean-class-timer";document.body.append(timerHost);const classTimer=createClassTimer(timerHost);
const name=location.hash.slice(1);
if(!/^[a-f0-9]{32}$/.test(name))throw new Error("Open the clean screen from your teacher workspace.");
const preview=new URLSearchParams(location.search).get("preview");
if(preview)document.getElementById("fullscreen").hidden=true;
const channel=new BroadcastChannel("paperdesk-present-"+name);
let version=0,doc,pendingMarks=[],pendingCrop=null,pendingGuides="none",pendingGuideSpacing,pendingGuideOffset,sourceKey=null,loading=false;
const guideDescriptions={
  none:"No page guides.",
  grid:"Grid page guides.",
  ruled:"Ruled page guides.",
  "grid-strong":"Strong-contrast grid page guides.",
  "ruled-strong":"Strong-contrast ruled page guides."
};
function applyPresentationGuides(){
  const pattern=normalizePageGuides(pendingGuides);
  board.setPageGuides(pattern,pendingGuideSpacing,pendingGuideOffset);
  document.getElementById("presentationGuideDescription").textContent=guideDescriptions[pattern];
}
const projectDemo=createDemoProjection(document.getElementById("projectedDemo"));
channel.onmessage=async({data})=>{
  if(data.preview&&data.preview!==preview)return;
  if(data.type==="demo-stage"){projectDemo(data);return;}
  if(data.type==="backdrop"){
    document.body.classList.toggle("projection-black-backdrop",data.black===true);
    document.body.classList.toggle("projection-warm-backdrop",data.backdrop==="warm");
    return;
  }
  if(data.type==="blank"){
    document.body.classList.toggle("projection-blank",data.blank===true);
    return;
  }
  if(data.type==="timer"){classTimer.sync(data.timer,data.serverTime);return;}
  if(data.type==="tools"){tools.update(data);if(data.children?.length||data.objects?.length||data.tree)document.getElementById("presentationWait").hidden=true;return;}
  if(data.type==="guides"){
    if(data.sourceKey===sourceKey){pendingGuides=data.guides;pendingGuideSpacing=data.guideSpacing;pendingGuideOffset=data.guideOffset;if(!loading)applyPresentationGuides();}
    return;
  }
  if(data.type==="marks"||data.type==="viewport"){
    if(data.sourceKey!==undefined&&data.sourceKey!==sourceKey)return;
    pendingCrop=data.crop??null;
    if(data.type==="marks")pendingMarks=data.marks;
    if(!loading){if(data.type==="marks")board.setMarks(pendingMarks);board.setCrop(pendingCrop);}return;
  }
  if(data.type!=="source")return;
  const current=++version;sourceKey=data.sourceKey??null;loading=true;pendingMarks=data.marks||[];pendingCrop=data.crop??null;pendingGuides=data.guides??"none";pendingGuideSpacing=data.guideSpacing;pendingGuideOffset=data.guideOffset;
  let nextDoc;
  try{
    if(data.bytes){
      nextDoc=await loadPDF(data.bytes);
      const page=await nextDoc.getPage(data.pageNumber);
      if(current!==version){await nextDoc.destroy();return;}
      await board.setSource({bytes:data.bytes,page,pageNumber:data.pageNumber},pendingMarks,{crop:pendingCrop});
    }else if(data.image){
      const image=new Image();image.src=data.image;await image.decode();
      if(current!==version)return;
      await board.setSource({image},pendingMarks,{crop:pendingCrop});
    }
    if(current!==version){await nextDoc?.destroy();return;}
    const old=doc;doc=nextDoc;if(old)await old.destroy();
    loading=false;applyPresentationGuides();board.setMarks(pendingMarks);board.setCrop(pendingCrop);document.title="Paperdesk · "+(data.label||"Clean presentation");document.getElementById("presentationBoard").setAttribute("aria-label",data.label||"Presented page");document.getElementById("presentationWait").hidden=true;board.fit();
  }catch(error){if(current!==version)return;loading=false;console.error(error);document.getElementById("presentationWait").textContent="Could not render this page. Present it again from the teacher workspace.";}
};
channel.postMessage({type:"ready",preview});
document.getElementById("fullscreen").onclick=()=>document.documentElement.requestFullscreen();
document.addEventListener("dblclick",()=>{if(!document.fullscreenElement)void document.documentElement.requestFullscreen();});
window.addEventListener("pagehide",()=>{channel.close();void doc?.destroy();});
