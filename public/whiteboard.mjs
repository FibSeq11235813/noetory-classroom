import {formatTimerSeconds} from "./class-timer-state.mjs?sync=828";
import {normalizePageGuides,normalizeGuideSpacing,normalizeGuideOffset,paintPageGuides} from "./page-guides.mjs?sync=822";
import {paintIntersection} from "./graph-intersections.mjs";
import {planeDefaults,planeHandles,resizePlane,planeContains,planeCoordinates,nearestPlaneLattice,planeLineEnds,refreshPlaneLines} from "./coordinate-plane.mjs";
import {textImage,textLayout,resizeTextBox} from "./text-object.mjs";
import {createFloatingTools} from "./floating-tools.mjs?sync=823";
import {TOOL_CATALOG,defaultToolPolicy} from "./tool-policy.mjs";
import {snapGeometry} from "./geometry-snap.mjs";
import {compassHandles,compassHit,arcStep,paintCompass} from "./compass-tool.mjs";
import {objectBounds,hitObject,moveObject,duplicateObjects,insideBox,selectionBounds,selectionCorners,resizeFactor,scaleObject} from "./object-selection.mjs";
import {bindTouchNavigation,touchView} from "./touch-navigation.mjs";
import {icon,iconButton} from "./ui-icons.mjs?sync=823";
import {eraseSweep} from "./partial-erase.mjs";
import {paintMark,saveAnnotation,loadMarkImages,polar,direction,distance,clamp} from "./marks.mjs";
import {contactPoint,appendContact,finishContact} from "./tablet-input.mjs";
import {bindPointerInput,defaultInputMode} from "./pointer-input.mjs";
import {attachInputCheck} from "./input-check.mjs";
import {normalizeFrame,adjustFrame,visiblePageFrame} from "./presentation-frame.mjs";
const drawingTools=["pen","pencil","highlighter"];
const instruments=["protractor","compass","ruler"];
const selectionDirections=new Map([["ArrowLeft",[-1,0]],["ArrowRight",[1,0]],["ArrowUp",[0,-1]],["ArrowDown",[0,1]]]);
let activeInkBoard=null;
export function historyShortcut(event){
  if(event.defaultPrevented||event.isComposing||event.altKey||!(event.ctrlKey||event.metaKey))return null;
  const key=event.key.toLowerCase();
  if(key==="z")return event.shiftKey?"redo":"undo";
  if(key==="y"&&!event.shiftKey)return "redo";
  return null;
}
export function widthFromDrag(startWidth,deltaX){
  const sensitivity=Math.max(.025,startWidth/150);
  return Math.min(60,Math.max(.1,Math.round((startWidth+deltaX*sensitivity)*10)/10));
}
let renderer;
export async function loadPDF(bytes){
  if(!renderer){
    renderer=await import("./vendor/pdf.legacy.min.mjs");
    renderer.GlobalWorkerOptions.workerSrc="/vendor/pdf.worker.legacy.min.mjs";
  }
  return renderer.getDocument({data:new Uint8Array(bytes.slice(0)),isEvalSupported:false,useSystemFonts:false,
    cMapUrl:"/vendor/cmaps/",standardFontDataUrl:"/vendor/standard_fonts/",wasmUrl:"/vendor/wasm/"}).promise;
}
export function bytesToBase64(bytes){
  let value="";
  for(let offset=0;offset<bytes.length;offset+=32768)value+=String.fromCharCode(...bytes.subarray(offset,offset+32768));
  return btoa(value);
}
function toolGroup(label,tools,initial){
  return `<div class="ink-tool-group" data-label="${label}" data-initial="${initial}">
    <button type="button" class="icon-button ink-group-toggle" aria-expanded="false"></button>
    <div class="ink-group-options" popover aria-label="${label}" role="group">
      ${tools.map(name=>`<button type="button" data-ink-tool="${name}">${icon(name)}<span>${TOOL_CATALOG[name]}</span></button>`).join("")}
    </div>
  </div>`;
}
export function createWhiteboard(root,{onChange=()=>{},onPreview=()=>{},onCropChange=()=>{},onViewportChange=()=>{},onManualFrame=()=>{},onFrameDefaults=()=>{},onScratchPaperChange=()=>{},onPenWidthChange=()=>{},classTimer=false,readOnly=false,autoFitOnResize=readOnly,teacher=false}={}){
  root.classList.add("whiteboard-workspace");
  root.dataset.activeBoardTool="pen";
  root.innerHTML=`
    <div class="board-tools" ${readOnly?"hidden":""}>
      <div class="actions tool-rail" role="toolbar" aria-label="Drawing tools">
        <button data-ink-tool="pan">Pan</button><button data-ink-tool="select">Select and move</button>${toolGroup("Drawing tools",drawingTools,"pen")}<button data-ink-tool="eraser">Eraser</button>
        <button data-ink-tool="text">Text</button>${toolGroup("Line and point tools",["line","point"],"line")}${toolGroup("Shape tools",["rect","ellipse"],"rect")}<button data-ink-tool="coordinatePlane">Coordinate plane</button>
        ${toolGroup("Geometry instruments",instruments,"protractor")}
      </div>
      <div class="actions">
        <div class="ink-swatches"></div><select class="pen-preset" aria-label="Apply a pen preset" hidden><option value="">Pen presets</option><option value="working">Working · 0.5</option><option value="emphasis">Emphasis · 2</option><option value="correction">Correction · 1</option></select><label class="ink-color-label">Color <input class="ink-color" type="color" value="#174a87"></label>
        <label><input class="object-snap" type="checkbox" checked>Snap to geometry</label><label class="rect-fill-label" hidden><input class="rect-fill" type="checkbox">Filled rectangle</label><label class="line-arrows-label" hidden>Arrows <select class="line-arrows"><option value="none">None</option><option value="end">End</option><option value="start">Start</option><option value="both">Both ends</option></select></label><label class="ink-width-label">Width <input class="ink-width" aria-label="Pen width" type="number" min=".1" max="60" step=".1" value="0.5"></label><label class="ink-opacity-label">Opacity % <input class="ink-opacity" aria-label="Ink opacity" type="number" min="5" max="100" value="100"></label><button class="eraser-small" type="button" title="Set eraser width to 5" hidden>Small eraser</button>
        <label class="ink-pattern-label">Line style <select class="ink-pattern"><option>Solid</option><option>Dashed</option><option>Dotted</option></select></label>
        <label>Input mode <select class="input-mode" aria-label="Drawing input mode"><option value="pointer">Standard pen / touch</option><option value="mouse">Bamboo / legacy mouse</option></select></label><label><input class="ink-stabilize" type="checkbox">Stabilize strokes</label><label><input class="ink-snap" type="checkbox">Snap</label><label title="Optional variable width for compatible pens. Stable fixed width is the default."><input class="ink-pressure" type="checkbox">Pen pressure</label>
      </div>
      <div class="actions">
        <button class="ink-undo" disabled>Undo</button><button class="undo-deletion" type="button" hidden>Undo deletion</button><button class="ink-redo" disabled>Redo</button><details class="board-selection-actions board-footer-disclosure" hidden><summary>Selection</summary><div class="actions"><label>Object <select class="selection-object" disabled><option value="" disabled selected>Choose object</option></select></label><button class="selection-all" type="button" aria-keyshortcuts="Control+a Meta+a" hidden>Select all</button><button class="selection-clear" type="button" aria-keyshortcuts="Escape" aria-disabled="true">Clear selection</button><button class="selection-fit" type="button" disabled>Fit selection</button><button class="selection-center-view" type="button" disabled>Center view</button><button class="selection-copy" type="button" aria-label="Copy selected annotations" hidden disabled>Copy</button><button class="selection-paste" type="button" aria-label="Paste copied annotations" hidden disabled>Paste</button><button class="selection-duplicate" type="button" hidden disabled>Duplicate</button><details class="selection-nudge" hidden><summary>Nudge</summary><div class="actions"><button type="button" data-direction="ArrowLeft" aria-label="Nudge left">←</button><button type="button" data-direction="ArrowUp" aria-label="Nudge up">↑</button><button type="button" data-direction="ArrowDown" aria-label="Nudge down">↓</button><button type="button" data-direction="ArrowRight" aria-label="Nudge right">→</button></div></details><details class="selection-alignment" hidden><summary>Align</summary><div class="actions"><button class="selection-align-left" type="button">Align left</button><button class="selection-align-top" type="button">Align top</button><button class="selection-align-right" type="button">Align right</button><button class="selection-align-bottom" type="button">Align bottom</button><button class="selection-center-horizontal" type="button">Center horizontally</button><button class="selection-center-vertical" type="button">Center vertically</button></div></details><details class="selection-order" hidden><summary>Layer order</summary><div class="actions"><button type="button" class="selection-front">Bring to front</button><button type="button" class="selection-back">Send to back</button></div></details><label class="selection-color" hidden>Selection color <span class="selection-color-mixed" hidden>(mixed)</span><input type="color" value="#174a87"></label><label class="selection-line-arrows" hidden>Line arrows <select><option value="" disabled>Mixed</option></select></label><label class="selection-fill" hidden><input type="checkbox"> Filled rectangle</label><label class="selection-width" hidden>Selection width <span class="selection-width-coverage" hidden></span><span class="selection-width-mixed" hidden>(mixed)</span><input type="number" min=".1" max="60" step=".1"></label><button class="selection-delete" disabled>Delete selected</button></div></details><button class="board-out" aria-label="Zoom slide out">−</button><output class="board-zoom">100%</output><button class="board-in" aria-label="Zoom slide in">+</button>
        <details class="board-footer-disclosure">
          <summary>View</summary>
          <div class="actions"><button class="board-fit">Fit page</button><button class="board-width">Fit width</button><button data-ink-tool="zoom">Zoom box</button><button class="board-open-help" type="button" aria-haspopup="dialog">Shortcuts &amp; gestures</button></div>
        </details>
        <details class="board-footer-disclosure board-scratch-options" ${teacher||readOnly?"hidden":""}>
          <summary>Scratch</summary>
          <div class="actions">
            <label><input class="board-scratch" type="checkbox">Show scratch space</label>
            <label class="scratch-paper-picker" hidden>Paper <select class="board-scratch-paper" title="New slides use the last paper style you choose in this browser. Slides with saved settings keep their own style."><option value="blank">Blank</option><option value="grid">Grid</option><option value="ruled">Ruled</option><option value="wide-ruled">Wide ruled</option></select><span class="scratch-paper-preview" aria-hidden="true"></span></label>
          </div>
        </details>
        <button class="board-timer-toggle">Timer</button>
        <button class="frame-toggle" aria-pressed="false" ${teacher?"":"hidden"}>Adjust clean-screen frame</button><button class="frame-standard" ${teacher?"":"hidden"}>Reset to default clean-screen frame</button><button class="frame-reset" ${teacher?"":"hidden"}>Full page on clean screen</button>
        <button class="board-go-scratch" type="button" hidden>Go to scratch</button>
      </div>
      <div class="plane-tools actions" hidden>
        <label title="Distance between ticks on the horizontal axis">X spacing <input data-plane="xSpacing" type="number" min=".001" step="1" max="10000"></label>
        <label title="Distance between ticks on the vertical axis">Y spacing <input data-plane="ySpacing" type="number" min=".001" step="1" max="10000"></label>
        <label title="Value represented by each horizontal tick">X interval <input data-plane="xStep" type="number" min=".001" max="10000" step="1"></label>
        <label title="Value represented by each vertical tick">Y interval <input data-plane="yStep" type="number" min=".001" max="10000" step="1"></label>
        <label>Snap interval <select data-plane="snapDivisions"><option value="1">Full</option><option value="2">Half</option><option value="4">Quarter</option></select></label>
        <label><input data-plane="grid" type="checkbox">Grid</label>
        <label><input data-plane="xLabels" type="checkbox">X-axis numbers</label>
        <label><input data-plane="yLabels" type="checkbox">Y-axis numbers</label>
      </div>
      <div class="text-tools actions" hidden><label>Text <textarea class="text-value" rows="2" placeholder="Type text, then click on the page"></textarea></label><label>Size <input class="text-size" type="number" min="6" max="100" value="24"></label><label>Align <select class="text-align"><option value="left">Left</option><option value="center">Center</option><option value="right">Right</option></select></label><span>Click to place text. Select it and drag a corner sideways to wrap or widen the box.</span></div>
      <div class="geometry-tools actions" hidden><span class="geometry-help"></span><label title="The page is 1,000 units wide at any zoom level.">Radius (page units) <input class="guide-radius" type="number" min="10" max="1000" value="100"></label><label class="rotation-label">Rotation ° <input class="guide-rotation" type="number" value="0"></label><button class="ruler-reset-rotation" type="button" hidden>Reset rotation</button><span class="protractor-quarter-turns" role="group" aria-label="Rotate protractor by a quarter turn" hidden><button type="button" data-turn="-90" aria-label="Rotate protractor left by 90 degrees">−90°</button><button type="button" data-turn="90" aria-label="Rotate protractor right by 90 degrees">+90°</button></span><button class="guide-right-angle" type="button" hidden>Add right-angle marker</button><label class="ray-label"><input class="guide-ray" type="checkbox">Draw ray</label><span class="compass-controls actions"><button class="compass-lock" aria-pressed="false">Lock pin</button><button class="compass-place">Place pin</button><label>Tip <select class="compass-tip"><option value="pencil">Pencil</option><option value="marker">Marker</option><option value="highlighter">Highlighter</option></select></label></span><button class="guide-circle" type="button">Draw full circle</button><button class="guide-semicircle" type="button">Draw semicircle</button><output class="guide-angle"></output></div>
    </div>
    <div class="board-timer actions" hidden><strong class="timer-readout">05:00</strong><select class="timer-mode" aria-label="Timer mode"><option>Countdown</option><option>Stopwatch</option></select><label class="timer-minutes-label">Minutes <input class="timer-minutes" type="number" min=".1" max="180" value="5"></label><button class="timer-start">Start</button><button class="timer-reset">Reset</button></div>
    <div class="native-viewport" tabindex="0" aria-label="Zoomable PDF workspace"><div class="native-clip"><div class="native-page">
      <canvas class="pdf-tile"></canvas><canvas class="ink-tile" aria-label="Draw on the PDF"></canvas>
      <div class="eraser-outline" hidden></div><div class="zoom-selection" hidden></div><div class="presentation-frame" tabindex="0" role="group" aria-label="Clean-screen frame. Drag to move or use arrow keys." hidden><span class="frame-caption">Clean screen</span><button data-corner="nw" aria-label="Resize frame top left"></button><button data-corner="ne" aria-label="Resize frame top right"></button><button data-corner="sw" aria-label="Resize frame bottom left"></button><button data-corner="se" aria-label="Resize frame bottom right"></button></div>
    </div></div></div><p class="board-status" role="status"></p>
    <dialog class="board-help" aria-label="Whiteboard shortcuts and gestures">
      <form method="dialog" class="heading compact"><h2>Whiteboard shortcuts</h2><button autofocus>Close</button></form>
      <dl>
        <dt>Drawing and touch</dt><dd>Draw with a mouse, stylus, or one finger. Pen pressure is optional. Use two fingers to pan or pinch to zoom.</dd>
        <dt>Undo and redo</dt><dd>Use <kbd>Ctrl</kbd> or <kbd>Command</kbd> + <kbd>Z</kbd> to undo. Add <kbd>Shift</kbd> to redo.</dd>
        <dt>Select and move</dt><dd>With the board focused, use <kbd>Ctrl</kbd> or <kbd>Command</kbd> + <kbd>A</kbd>, <kbd>C</kbd>, or <kbd>V</kbd> to select all, copy, or paste. Use arrow keys to nudge selected objects, and hold <kbd>Shift</kbd> for a larger step. Ctrl-click or Command-click cycles through overlapping objects.</dd>
        <dt>Ink width</dt><dd>Focus the board and press <kbd>[</kbd> for thinner ink or <kbd>]</kbd> for thicker ink.</dd>
        <dt>Current zoom</dt><dd><output class="board-help-zoom" aria-label="Current whiteboard zoom" aria-live="off">100%</output></dd>
        <dt>Fit page</dt><dd>Focus the board and press <kbd>Home</kbd> to fit the page.</dd>
        <dt>Zoom to an area</dt><dd>Choose Zoom box or hold <kbd>Alt</kbd> while dragging on the board.</dd>
      </dl>
    </dialog>`;
  const find=selector=>root.querySelector(selector);
  const boardStage=document.createElement("div");boardStage.className="board-stage";
  const surface=find(".native-viewport");surface.before(boardStage);boardStage.append(surface,find(".tool-rail"));
  const toolRail=find(".tool-rail");
  if(readOnly)toolRail.hidden=true;
  const toolFocusLabel=document.createElement("span");
  toolFocusLabel.className="tool-focus-label";
  toolFocusLabel.setAttribute("aria-hidden","true");
  boardStage.append(toolFocusLabel);
  toolRail.addEventListener("focusin",event=>{
    const button=event.target;
    const label=button.matches(".icon-button:focus-visible")?button.getAttribute("aria-label"):"";
    const width=tool==="eraser"?find(".ink-width").value:presets.eraser.width;
    toolFocusLabel.textContent=label&&button.dataset.inkTool==="eraser"?`${label} · Width ${width}`:label;
  });
  toolRail.addEventListener("focusout",()=>{toolFocusLabel.textContent="";});
  const toolButtons=[...root.querySelectorAll("[data-ink-tool]")];
  for(const button of toolButtons){
    if(!button.closest(".ink-group-options"))iconButton(button,button.dataset.inkTool);
  }
  find('[data-ink-tool="zoom"]').title="Zoom box (or Alt + drag)";
  const toolGroups=[...root.querySelectorAll(".ink-tool-group")].map(group=>{
    const trigger=group.querySelector(".ink-group-toggle");
    const options=group.querySelector(".ink-group-options");
    trigger.popoverTargetElement=options;
    options.addEventListener("beforetoggle",event=>{
      const open=event.newState==="open";
      trigger.setAttribute("aria-expanded",String(open));
      if(!open)return;
      const bounds=trigger.getBoundingClientRect();
      options.style.right=Math.max(8,window.innerWidth-bounds.left+6)+"px";
      options.style.setProperty("--tool-menu-top",bounds.top+"px");
    });
    options.addEventListener("toggle",()=>{
      if(options.matches(":popover-open")){
        (options.querySelector('[aria-pressed="true"]:not([hidden])')||options.querySelector("button:not([hidden])"))?.focus();
      }
    });
    return {group,trigger,options,preferred:group.dataset.initial};
  });
  for(const [selector,name] of [[".selection-delete","trash"],[".ink-undo","undo"],[".ink-redo","redo"],[".board-out","minus"],[".board-in","plus"],[".board-fit","fit"],[".board-width","width"],[".board-timer-toggle","timer"],[".frame-toggle","frame"],[".frame-standard","fit"],[".frame-reset","screen"]])iconButton(find(selector),name);
  const settingsRow=find(".board-tools > .actions"),advanced=document.createElement("details");
  advanced.className="advanced-ink-settings";
  advanced.innerHTML=`<summary title="Input and ink settings" aria-label="Input and ink settings">${icon("settings")}</summary><div class="advanced-ink-content"></div>`;
  for(const element of [...settingsRow.children])if(element.querySelector?.(".input-mode,.ink-stabilize,.ink-snap,.ink-pressure"))advanced.lastElementChild.append(element);
  settingsRow.append(advanced);
  const footer=find(".board-tools").children[1];footer.classList.add("board-footer");footer.hidden=readOnly;
  footer.addEventListener("focusin",event=>{
    const control=event.target;
    if(!control.matches(":focus-visible")||!control.closest(".board-footer-disclosure"))return;
    control.scrollIntoView({block:"nearest",inline:"nearest"});
  });
  footer.addEventListener("keydown",event=>{
    if(event.key!=="Escape"||event.defaultPrevented||event.isComposing||event.repeat)return;
    const disclosure=event.target.closest("details[open]");
    if(!disclosure||!footer.contains(disclosure))return;
    event.preventDefault();
    event.stopPropagation();
    disclosure.open=false;
    disclosure.querySelector(":scope > summary").focus();
  });
  find(".board-open-help").onclick=()=>find(".board-help").showModal();
  boardStage.after(footer);
  let widgetSelected=false;
  const floating=readOnly?null:createFloatingTools(root,{onPlaceText:async(value,opts)=>{if(!source)throw new Error("Open a PDF or slide before placing text.");const obj=textImage(value,opts);await loadMarkImages([{kind:"image",image:obj.image}]);cancel();pendingSnippet={image:obj.image,ratio:obj.ratio,width:obj.width};status("Click the page to place the generated list, or drag to size it.");},onWidgetSelected:()=>{
    widgetSelected=true;settingsRow.hidden=true;find(".geometry-tools").hidden=true;find(".text-tools").hidden=true;find(".plane-tools").hidden=true;
  }});
  let allowedTools=defaultToolPolicy();
  const clipElement=find(".native-clip"),frameElement=find(".presentation-frame");
  const viewport=find(".native-viewport"),pageElement=find(".native-page"),pdfCanvas=find(".pdf-tile"),inkCanvas=find(".ink-tile"),ink=inkCanvas.getContext("2d");
  // Safari's long press must stay a drawing gesture, not a text selection.
  viewport.addEventListener("selectstart",event=>event.preventDefault());
  viewport.addEventListener("contextmenu",event=>event.preventDefault());
  viewport.addEventListener("pointerdown",event=>{
    if(event.pointerType!=="touch"&&event.pointerType!=="pen")return;
    const selection=window.getSelection();
    if(selection?.rangeCount&&root.contains(selection.anchorNode))selection.removeAllRanges();
  },true);
  let page=null,source=null,logicalHeight=700,originalHeight=700,marks=[],undo=[],redo=[],draft=null,gesture=null,guide=null;
  let compassAngle=0,compassLocked=false,snapIndicator=null,intersectionHover=null,mirroredGuide=null;
  let selectedObjects=new Set(),copiedAnnotations=[];
  const planeFields=[...root.querySelectorAll("[data-plane]")];
  let nextPlane={...planeDefaults},shownPlane;
  function selectedPlane(){
    if(!allowedTools.coordinatePlane||!["select","coordinatePlane"].includes(tool))return null;
    const selection=liveSelection();
    return selection.length===1&&selection[0].kind==="coordinatePlane"?selection[0]:null;
  }
  function syncPlaneControls(){
    const plane=selectedPlane(),show=!readOnly&&!widgetSelected&&allowedTools.coordinatePlane&&(tool==="coordinatePlane"||!!plane);
    find(".plane-tools").hidden=!show;
    if(readOnly)return;
    settingsRow.hidden=widgetSelected||show||!allowedTools[tool];
    if(!show){shownPlane=undefined;return;}
    const values=plane?.plane||nextPlane;
    if(shownPlane===values)return;
    shownPlane=values;
    for(const field of planeFields){
      const key=field.dataset.plane;
      const value=values[key]??(["xLabels","yLabels"].includes(key)?values.labels:planeDefaults[key]);
      if(field.type==="checkbox")field.checked=value;
      else if(key==="snapDivisions")field.value=String(value);
      else{
        field.step=String(1/(values.snapDivisions??planeDefaults.snapDivisions));
        field.value=Number(value.toPrecision(8));
      }
    }
  }
  for(const field of planeFields)field.onchange=()=>{
    const plane=selectedPlane(),key=field.dataset.plane;
    let value;
    if(field.type==="checkbox")value=field.checked;
    else if(key==="snapDivisions")value=Number(field.value);
    else value=clamp(field.valueAsNumber||planeDefaults[key],Number(field.min),Number(field.max));
    const settings={...(plane?.plane||nextPlane),[key]:value};
    if(plane){
      const updated={...plane,plane:settings};
      selectedObjects=new Set([updated]);
      edit(marks.map(mark=>mark===plane?updated:mark));
    }else {nextPlane=settings;syncPlaneControls();}
  };
  let zoom=1,scale=1,tool="pen",renderTask=null,generation=0,renderTimer,drawFrame,baseWidth=700,sceneVersion=0;
  let tile={x:0,y:0,width:1,height:1,dpr:1},renderedTile=null;
  let pointerInput,frameInput,inputCheck,crop=null,editingFrame=false,frameDrag=null,eraserAt=null,initialRegion=null,selectionCallback=null,pendingSnippet=null,widthAdjustment=null;
  const cropChanged=()=>onCropChange(clone(crop),originalHeight);
  const clone=value=>JSON.parse(JSON.stringify(value));
  const radius=()=>clamp(Number(find(".guide-radius").value)||100,10,1000);
  const rotation=()=>Number(find(".guide-rotation").value||0)*Math.PI/180;
  const visibleHeight=()=>find(".board-scratch").checked?logicalHeight:originalHeight;
  let showingPointStatus=false,shownSelectionHandleTip=false;
  const status=text=>{find(".board-status").textContent=text;showingPointStatus=false;};
  const clearPointStatus=()=>{if(showingPointStatus)status("");};
  const undoDeletion=find(".undo-deletion");
  function changed(){
    undoDeletion.hidden=true;
    clearPointStatus();
    find(".ink-undo").disabled=!undo.length;find(".ink-redo").disabled=!redo.length;
    onChange(clone(marks),{zoom,scratch:find(".board-scratch").checked,scratchPaper:find(".board-scratch-paper").value,crop:clone(crop)});onPreview();
  }
  function linkedMarks(previous,next){
    const updated=refreshPlaneLines(previous,next);
    if(updated!==next)selectedObjects=new Set(updated.filter((mark,i)=>selectedObjects.has(next[i])));
    return updated;
  }
  function edit(next,{planeTransformApplied=false}={}){
    undo.push(marks);if(undo.length>80)undo.shift();
    // Drag previews already apply the plane transform from the original positions.
    marks=planeTransformApplied?next:linkedMarks(marks,next);redo=[];changed();redraw();
  }
  function liveSelection(){return [...selectedObjects].filter(mark=>marks.includes(mark));}
  function selectionResizeBounds(selection){
    if(selection.length===1&&selection[0].kind==="point")return null;
    return selectionBounds(selection);
  }
  function pointPlane(mark,at){
    const linked=mark.geometryId&&marks.find(line=>line.planeLine?.pointIds.includes(mark.geometryId))?.planeLine;
    return marks.findLast(plane=>plane.kind==="coordinatePlane"&&planeContains(plane,at)&&
      (!linked||linked.planeId===plane.geometryId));
  }
  function reportPoint(mark){
    const at=mark.points[0],plane=pointPlane(mark,at);
    if(plane){
      const {x,y}=planeCoordinates(plane,at),format=value=>Number(value.toPrecision(8));
      status(`Point (${format(x)}, ${format(y)})`);
      showingPointStatus=true;
    }
  }
  function deleteSelection(){
    cancel();const selected=new Set(liveSelection());if(!selected.size)return;
    selectedObjects.clear();edit(marks.filter(mark=>!selected.has(mark)));
    undoDeletion.hidden=false;
    undoDeletion.scrollIntoView({block:"nearest",inline:"nearest"});
    status(`Deleted ${selected.size} annotation${selected.size===1?"":"s"}. Undo deletion is available in the footer.`);
  }
  function selectAllAnnotations(){
    if(readOnly||!source||tool!=="select"||!allowedTools.select)return;
    cancel();
    selectedObjects=new Set(marks);
    if(marks.length)status(`${marks.length} annotation${marks.length===1?"":"s"} selected.`);
    redraw();
  }
  const selectionActions=find(".board-selection-actions");
  const selectionSummary=selectionActions.querySelector("summary");
  const objectPicker=find(".selection-object");
  const objectKinds={pen:"Pen stroke",pencil:"Pencil stroke",highlighter:"Highlight",line:"Line",rect:"Rectangle",ellipse:"Ellipse",arc:"Arc",path:"Path",image:"Image",point:"Point",text:"Text",coordinatePlane:"Coordinate plane"};
  let pickerMarks;
  function updateObjectPicker(selection){
    if(!selectionActions.open)return;
    if(pickerMarks!==marks){
      pickerMarks=marks;
      const placeholder=new Option("Choose object","");
      placeholder.disabled=true;
      objectPicker.replaceChildren(placeholder);
      for(const [index,mark] of marks.entries()){
        objectPicker.add(new Option(`${index+1} · ${objectKinds[mark.kind]??"Annotation"}`,String(index)));
      }
    }
    objectPicker.disabled=!source||!marks.length;
    const index=selection.length===1?marks.indexOf(selection[0]):-1;
    objectPicker.value=index>=0?String(index):"";
  }
  selectionActions.addEventListener("toggle",()=>{if(selectionActions.open)redraw();});
  objectPicker.onchange=()=>{
    if(readOnly||!source||tool!=="select"||!allowedTools.select||!objectPicker.value)return;
    cancel();
    const mark=marks[Number(objectPicker.value)];
    if(!mark)return;
    selectedObjects=new Set([mark]);
    status(objectPicker.selectedOptions[0].textContent+" selected.");
    redraw();
  };
  const selectionLineArrows=find(".selection-line-arrows");
  const selectionArrowInput=selectionLineArrows.querySelector("select");
  const lineArrowOptions=[...find(".line-arrows").options];
  selectionArrowInput.append(...lineArrowOptions.map(option=>option.cloneNode(true)));
  const isLine=mark=>mark.kind==="line";
  selectionArrowInput.onchange=()=>{
    if(selectionArrowInput.value)updateSelectionStyle("arrows",selectionArrowInput.value,isLine);
  };
  const selectAllButton=find(".selection-all");
  selectAllButton.onclick=selectAllAnnotations;
  const clearSelectionButton=find(".selection-clear");
  const fitSelectionButton=find(".selection-fit");
  const centerSelectionButton=find(".selection-center-view");
  centerSelectionButton.onclick=()=>{
    if(readOnly||!source||tool!=="select"||!allowedTools.select||gesture||!viewport.clientWidth)return;
    const bounds=selectionBounds(liveSelection());
    if(!bounds)return;
    const pageRect=pageElement.getBoundingClientRect();
    const viewRect=viewport.getBoundingClientRect();
    const x=pageRect.left+(bounds.x+bounds.width/2)*scale;
    const y=pageRect.top+(bounds.y+bounds.height/2)*scale;
    viewport.scrollBy(
      x-viewRect.left-viewport.clientLeft-viewport.clientWidth/2,
      y-viewRect.top-viewport.clientTop-viewport.clientHeight/2
    );
  };
  fitSelectionButton.onclick=()=>{
    if(readOnly||!source||tool!=="select"||!allowedTools.select||gesture||!viewport.clientWidth)return;
    const bounds=selectionBounds(liveSelection());
    if(!bounds)return;
    const padding=Math.max(32,Math.max(bounds.width,bounds.height)*.08);
    const x=clamp(bounds.x-padding,0,1000);
    const y=clamp(bounds.y-padding,0,visibleHeight());
    const width=Math.min(1000,bounds.x+bounds.width+padding)-x;
    const height=Math.min(visibleHeight(),bounds.y+bounds.height+padding)-y;
    if(width<=0||height<=0)return;
    zoomToRegion({x,y,width,height});
    changed();
  };
  clearSelectionButton.onclick=()=>{
    if(readOnly||!source||tool!=="select"||!allowedTools.select||gesture||!liveSelection().length)return;
    selectedObjects.clear();
    status("");
    redraw();
  };
  const duplicateButton=find(".selection-duplicate");
  const copyButton=find(".selection-copy"),pasteButton=find(".selection-paste");
  const selectionColor=find(".selection-color"),selectionColorInput=selectionColor.querySelector("input");
  const selectionFill=find(".selection-fill"),selectionFillInput=selectionFill.querySelector("input");
  const isRectangle=mark=>mark.kind==="rect";
  selectionFillInput.onchange=()=>updateSelectionStyle("filled",selectionFillInput.checked,isRectangle);
  const selectionWidth=find(".selection-width"),selectionWidthInput=selectionWidth.querySelector("input");
  const canRecolor=mark=>mark.kind!=="image"&&typeof mark.color==="string";
  const canChangeWidth=mark=>!["image","text","point"].includes(mark.kind)&&Number.isFinite(mark.width);
  let displayedColorMark=null,displayedWidth="";
  const selectionWidthMixed=find(".selection-width-mixed");
  const selectionWidthCoverage=find(".selection-width-coverage");
  selectionColorInput.onchange=()=>updateSelectionStyle("color",selectionColorInput.value,canRecolor);
  selectionWidthInput.onchange=()=>{
    const value=selectionWidthInput.valueAsNumber;
    if(!Number.isFinite(value)){
      selectionWidthInput.value=displayedWidth;
      return;
    }
    const width=clamp(value,.1,60);
    selectionWidthInput.value=width;
    updateSelectionStyle("width",width,canChangeWidth);
  };
  function updateSelectionStyle(key,value,canUpdate){
    if(readOnly||!source||tool!=="select"||!allowedTools.select||gesture)return;
    const selection=new Set(liveSelection());
    const replacements=new Set();
    let edited=false;
    const next=marks.map(mark=>{
      if(!selection.has(mark))return mark;
      const updated=canUpdate(mark)&&mark[key]!==value?{...mark,[key]:value}:mark;
      if(updated!==mark)edited=true;
      replacements.add(updated);
      return updated;
    });
    if(edited){selectedObjects=replacements;edit(next);}
  }
  const alignmentMenu=find(".selection-alignment");
  const alignmentControls=[
    [find(".selection-align-left"),"x",0],
    [find(".selection-align-top"),"y",0],
    [find(".selection-align-right"),"x",1],
    [find(".selection-align-bottom"),"y",1],
    [find(".selection-center-horizontal"),"x",.5],
    [find(".selection-center-vertical"),"y",.5],
  ];
  for(const [control,axis,fraction] of alignmentControls){
    control.onclick=()=>alignSelection(axis,fraction);
  }
  function alignSelection(axis,fraction){
    if(readOnly||!source||tool!=="select"||!allowedTools.select||gesture)return;
    const dimension=axis==="x"?"width":"height";
    const edges=new Map(liveSelection().map(mark=>{
      const bounds=objectBounds(mark);
      return [mark,bounds[axis]+bounds[dimension]*fraction];
    }));
    if(edges.size<2)return;
    const bounds=selectionBounds([...edges.keys()]);
    const target=bounds[axis]+bounds[dimension]*fraction;
    const moved=new Set();
    const next=marks.map(mark=>{
      if(!edges.has(mark))return mark;
      const offset=target-edges.get(mark);
      const aligned=offset===0?mark:moveObject(mark,axis==="x"?offset:0,axis==="y"?offset:0);
      moved.add(aligned);
      return aligned;
    });
    if(next.every((mark,index)=>mark===marks[index]))return;
    selectedObjects=moved;
    edit(next);
  }
  const orderControls=find(".selection-order");
  find(".selection-front").onclick=()=>reorderSelection(true);
  find(".selection-back").onclick=()=>reorderSelection(false);
  function reorderSelection(toFront){
    if(readOnly||!source||tool!=="select"||!allowedTools.select||gesture)return;
    const selected=marks.filter(mark=>selectedObjects.has(mark));
    if(!selected.length)return;
    const others=marks.filter(mark=>!selectedObjects.has(mark));
    const next=toFront?[...others,...selected]:[...selected,...others];
    orderControls.open=false;
    if(next.some((mark,index)=>mark!==marks[index]))edit(next);
  }
  const nudgeControls=find(".selection-nudge");
  for(const button of nudgeControls.querySelectorAll("button[data-direction]")){
    button.onclick=()=>nudgeSelection(selectionDirections.get(button.dataset.direction),5);
  }
  copyButton.onclick=copySelectedAnnotations;
  pasteButton.onclick=pasteAnnotations;
  function copySelectedAnnotations(){
    if(readOnly||!source||tool!=="select"||!allowedTools.select)return false;
    const selected=marks.filter(mark=>selectedObjects.has(mark));
    if(!selected.length)return false;
    copiedAnnotations=clone(selected);
    status(`${selected.length} annotation${selected.length===1?"":"s"} copied in this workspace.`);
    redraw();
    return true;
  }
  function pasteAnnotations(){
    if(readOnly||!source||tool!=="select"||!allowedTools.select||!copiedAnnotations.length)return;
    cancel();
    placeAnnotationCopies(copiedAnnotations,"pasted");
  }
  function nudgeSelection(direction,step){
    if(readOnly||tool!=="select"||!allowedTools.select||!source||gesture||!direction)return;
    const selection=new Set(liveSelection());
    if(!selection.size)return;
    const moved=new Set(),next=marks.map(mark=>{
      if(!selection.has(mark))return mark;
      const result=moveObject(mark,direction[0]*step,direction[1]*step);
      moved.add(result);
      return result;
    });
    selectedObjects=moved;
    edit(next);
    const [point]=liveSelection();
    if(selection.size===1&&point?.kind==="point")reportPoint(point);
  }
  duplicateButton.onclick=()=>{
    if(readOnly||!source||tool!=="select"||!allowedTools.select)return;
    cancel();
    placeAnnotationCopies(marks.filter(mark=>selectedObjects.has(mark)),"duplicated");
  };
  function placeAnnotationCopies(selected,action){
    const bounds=selectionBounds(selected);
    if(!bounds)return;
    const offset=(start,size,limit)=>{
      const low=-start,high=limit-start-size;
      if(low>high)return low;
      return clamp(high>0?12:-12,low,high);
    };
    const copies=duplicateObjects(selected,offset(bounds.x,bounds.width,1000),offset(bounds.y,bounds.height,visibleHeight()));
    selectedObjects=new Set(copies);
    edit([...marks,...copies]);
    status(`${copies.length} annotation${copies.length===1?"":"s"} ${action}.`);
  }
  find(".selection-delete").onclick=deleteSelection;
  find(".selection-delete").title="Delete selected (Delete / Backspace)";
  function nearbyPlanePoint(at){
    let nearest=null,radius=12/scale;
    for(const mark of marks){
      if(mark.kind!=="point")continue;
      const gap=distance(at,mark.points[0]);
      if(gap<=radius&&marks.some(plane=>plane.kind==="coordinatePlane"&&planeContains(plane,mark.points[0]))){
        nearest=mark;radius=gap;
      }
    }
    return nearest;
  }
  function throughPointsLine(start,end){
    if(!start||!end||start===end)return null;
    const plane=marks.findLast(mark=>mark.kind==="coordinatePlane"&&[start,end].every(point=>{
      const linked=marks.find(line=>line.kind==="line"&&line.planeLine?.pointIds.includes(point.geometryId));
      return planeContains(mark,point.points[0])&&(!linked||linked.planeLine.planeId===mark.geometryId);
    }));
    if(!plane)return null;
    const points=planeLineEnds(plane,start.points[0],end.points[0]);
    return points?{plane,points}:null;
  }
  function snapPoint(at,lines=true){
    if(tool==="line"&&find(".line-arrows").value==="both"&&find(".object-snap").checked){
      const point=nearbyPlanePoint(at);
      if(point){snapIndicator={...point.points[0],kind:"point"};return point.points[0];}
    }
    const result=find(".object-snap").checked?snapGeometry(at,marks,12/scale,{lines,lattice:["line","point"].includes(tool)}):{point:at,target:false};
    snapIndicator=result.target?{...result.point,kind:result.kind}:null;return result.point;
  }
  function geometry(){
    find(".line-arrows-label").hidden=tool!=="line";
    find(".rect-fill-label").hidden=tool!=="rect";
    find(".text-tools").hidden=tool!=="text";
    const active=instruments.includes(tool);
    find(".geometry-tools").hidden=!active;
    find(".geometry-help").textContent=tool==="compass"?"Place the pin. Drag the tip to set the radius (snaps to points). Rotate aims without ink; drag the pencil barrel to draw. Width sets the ink thickness.":"Place the center, rotate the baseline, and drag near an edge to measure.";
    if(tool==="ruler")find(".geometry-help").textContent="Click to place the straightedge. Drag its center to move it, or drag along the edge to draw.";
    find(".rotation-label").hidden=tool==="compass";
    find(".ruler-reset-rotation").hidden=tool!=="ruler";
    find(".protractor-quarter-turns").hidden=find(".guide-right-angle").hidden=tool!=="protractor";
    find(".ray-label").hidden=tool!=="protractor";
    find(".guide-circle").hidden=find(".guide-semicircle").hidden=find(".compass-controls").hidden=tool!=="compass";
  }
  const presets={pen:{color:"#174a87",width:.5,opacity:100},pencil:{color:"#414b58",width:.3,opacity:80},highlighter:{color:"#ffdd3e",width:.5,opacity:32},shape:{color:"#174a87",width:.5,opacity:100},eraser:{color:"#174a87",width:25,opacity:100}};
  for(const name of ["line","rect","ellipse","compass","protractor","ruler","pan","zoom","select","point","text","coordinatePlane"])presets[name]={...presets.shape};
  const defaultPenWidth=presets.pen.width;
  const widthInput=find(".ink-width");
  function reportPenWidth(){
    const width=widthInput.valueAsNumber;
    if(tool==="pen"&&Number.isFinite(width)&&width>=.1&&width<=60)onPenWidthChange(width);
  }
  function restorePenWidth(width){
    const valid=Number.isFinite(width)&&width>=.1&&width<=60;
    presets.pen.width=valid?width:defaultPenWidth;
    if(tool==="pen")widthInput.value=presets.pen.width;
  }
  widthInput.addEventListener("change",reportPenWidth);
  const penPreset=find(".pen-preset");
  const penStyles={
    working:presets.pen,
    emphasis:{color:"#11714b",width:2,opacity:100},
    correction:{color:"#c52d42",width:1,opacity:100},
  };
  penPreset.onchange=()=>{
    const style=penStyles[penPreset.value];
    if(!style||tool!=="pen"||!allowedTools.pen)return;
    finishWidthAdjustment();
    find(".ink-color").value=style.color;
    widthInput.value=style.width;
    reportPenWidth();
    find(".ink-opacity").value=style.opacity;
    status(penPreset.selectedOptions[0].textContent+" pen preset applied.");
    penPreset.value="";
  };
  const smallEraser=find(".eraser-small");
  smallEraser.onclick=()=>{
    if(tool!=="eraser"||!allowedTools.eraser)return;
    finishWidthAdjustment();
    widthInput.value=5;
    positionEraser();
    status("Eraser width set to 5.");
  };
  function updateToolButtons(){
    smallEraser.hidden=tool!=="eraser"||!allowedTools.eraser;
    penPreset.hidden=tool!=="pen"||!allowedTools.pen;
    for(const button of toolButtons){
      button.hidden=!allowedTools[button.dataset.inkTool];
      button.setAttribute("aria-pressed",String(button.dataset.inkTool===tool&&!button.hidden));
    }
    for(const item of toolGroups){
      const visible=[...item.options.querySelectorAll("button:not([hidden])")];
      item.group.hidden=!visible.length;
      if(item.group.hidden){
        item.options.hidePopover();
        continue;
      }
      const active=visible.find(button=>button.dataset.inkTool===tool);
      if(active)item.preferred=tool;
      const display=active||visible.find(button=>button.dataset.inkTool===item.preferred)||visible[0];
      const name=display.dataset.inkTool;
      iconButton(item.trigger,name,`${item.group.dataset.label} (${TOOL_CATALOG[name]})`);
      item.trigger.insertAdjacentHTML("beforeend",'<span class="ink-group-indicator" aria-hidden="true"></span>');
      item.trigger.classList.toggle("ink-group-active",Boolean(active));
    }
  }
  function choose(next){
    if(!allowedTools[next])return;
    clearPointStatus();
    finishWidthAdjustment();
    pendingSnippet=null;
    const oldKey=tool,nextKey=next;
    presets[oldKey]={color:find(".ink-color").value,width:find(".ink-width").value,opacity:find(".ink-opacity").value};
    cancel();
    if(next!==tool&&instruments.includes(next))guide=null;
    tool=next;root.dataset.activeBoardTool=tool;widgetSelected=false;if(!["select","coordinatePlane"].includes(tool))selectedObjects.clear();
    updateToolButtons();
    const active=toolRail.querySelector('.ink-group-active, button[aria-pressed="true"]:not(.ink-group-options *)');
    if(active&&toolRail.clientHeight){
      const railBounds=toolRail.getBoundingClientRect(),bounds=active.getBoundingClientRect();
      const top=railBounds.top+toolRail.clientTop,bottom=top+toolRail.clientHeight;
      if(bounds.top<top)toolRail.scrollTop+=bounds.top-top;
      else if(bounds.bottom>bottom)toolRail.scrollTop+=bounds.bottom-bottom;
    }
    inkCanvas.style.cursor=tool==="pan"?"grab":tool==="select"?"default":"crosshair";
    if(oldKey!==nextKey){
      const preset=presets[nextKey];find(".ink-color").value=preset.color;find(".ink-width").value=preset.width;find(".ink-opacity").value=preset.opacity;
    }
    geometry();positionEraser();redraw();
    syncPlaneControls();floating?.activateDrawing();onPreview();
    if(tool==="coordinatePlane")status("Click to place a coordinate plane. Drag it to move, or drag an axis tip to resize.");
    if(tool==="select")status("Select annotations to move them. Use Ctrl+C or Cmd+C to copy and Ctrl+V or Cmd+V to paste on a page.");

  }
  for(const button of toolButtons)button.onclick=()=>{
    const group=toolGroups.find(item=>item.options.contains(button));
    choose(button.dataset.inkTool);
    if(group){
      group.options.hidePopover();
      group.trigger.focus();
    }
  };
  updateToolButtons();
  const swatches={
    "#174a87":"Blue","#161c25":"Black","#c52d42":"Red","#11714b":"Green",
    "#8042ac":"Purple","#ffdd3e":"Yellow","#f47c24":"Orange","#ffffff":"White"
  };
  for(const [color,name] of Object.entries(swatches)){
    const button=document.createElement("button");button.className="ink-swatch";button.style.background=color;
    button.setAttribute("aria-label",name+" ink");
    button.title=name;
    button.onfocus=()=>{if(button.matches(":focus-visible"))toolFocusLabel.textContent=name+" ink";};
    button.onblur=()=>{toolFocusLabel.textContent="";};
    button.onclick=()=>find(".ink-color").value=color;
    find(".ink-swatches").append(button);
  }
  function baseMark(kind,points,event){
    return {kind,points,width:kind==="point"?Math.max(3,Number(find(".ink-width").value)||.5):clamp(Number(find(".ink-width").value)||.5,.1,60),
      color:find(".ink-color").value,opacity:clamp(Number(find(".ink-opacity").value)||100,5,100)/100,
      ...(kind==="rect"&&find(".rect-fill").checked?{filled:true}:{}),
      arrows:kind==="line"?find(".line-arrows").value:"none",
      pattern:["line","rect","ellipse","arc"].includes(kind)?find(".ink-pattern").value:"Solid",
      variable:kind==="pen"&&find(".ink-pressure").checked&&event?.pointerType==="pen"};
  }
  function measureTile(){
    const width=viewport.clientWidth,height=viewport.clientHeight;
    const margin=180;
    const originX=readOnly&&crop?crop.x*scale:0,originY=readOnly&&crop?crop.y*scale:0;
    const x=Math.max(0,originX+viewport.scrollLeft-margin),y=Math.max(0,originY+viewport.scrollTop-margin);
    return {x,y,
      width:Math.max(1,Math.min(width+margin*2,1000*scale-x)),
      height:Math.max(1,Math.min(height+margin*2,visibleHeight()*scale-y)),
      dpr:Math.min(devicePixelRatio||1,2)};
  }
  function sameTile(a,b){return a&&a.x===b.x&&a.y===b.y&&a.width===b.width&&a.height===b.height&&a.dpr===b.dpr&&a.scale===scale;}
  function place(canvas,current){
    canvas.style.left=current.x+"px";canvas.style.top=current.y+"px";
    canvas.style.width=current.width+"px";canvas.style.height=current.height+"px";
    canvas.width=Math.ceil(current.width*current.dpr);canvas.height=Math.ceil(current.height*current.dpr);
  }
  function paintSurface(context,image,tileData){
    context.fillStyle="#fff";context.fillRect(0,0,tileData.width*tileData.dpr,tileData.height*tileData.dpr);
    if(image){
      context.setTransform(scale*tileData.dpr,0,0,scale*tileData.dpr,-tileData.x*tileData.dpr,-tileData.y*tileData.dpr);
      context.drawImage(image,0,0,1000,originalHeight);context.setTransform(1,0,0,1,0,0);
    }
  }
  async function render(){
    if(!source||!viewport.clientWidth)return;
    const current=measureTile();
    tile=current;place(inkCanvas,current);redraw();
    if(sameTile(renderedTile,current))return;
    const version=++generation;renderTask?.cancel();
    const temp=document.createElement("canvas");temp.width=Math.ceil(current.width*current.dpr);temp.height=Math.ceil(current.height*current.dpr);
    const context=temp.getContext("2d");
    paintSurface(context,source.image,current);
    try{
      if(page){
        const native=page.getViewport({scale:1});
        const view=page.getViewport({scale:1000*scale/native.width});
        renderTask=page.render({canvas:temp,viewport:view,
          transform:[current.dpr,0,0,current.dpr,-current.x*current.dpr,-current.y*current.dpr],
          background:"rgba(255,255,255,0)"});
        await renderTask.promise;
      }
      if(find(".board-scratch").checked)paintScratch(context,current);
      if(version!==generation)return;
      place(pdfCanvas,current);pdfCanvas.getContext("2d").drawImage(temp,0,0);
      renderedTile={...current,scale};
    }catch(error){if(error.name!=="RenderingCancelledException"){console.error(error);status("Could not render this part of the PDF.");}}
  }
  function paintScratch(context,current){
    context.save();context.setTransform(scale*current.dpr,0,0,scale*current.dpr,-current.x*current.dpr,-current.y*current.dpr);
    context.fillStyle="#fff";context.fillRect(0,originalHeight,1000,logicalHeight-originalHeight);
    paintScratchPaper(context,originalHeight,logicalHeight,scratchPaper.value);
    context.fillStyle="#eaf4f2";context.fillRect(0,originalHeight,1000,32);context.fillStyle="#20554a";
    context.font="600 14px system-ui";context.fillText("SCRATCH SPACE",12,originalHeight+22);context.restore();
  }
  function paintScratchPaper(context,top,bottom,pattern){
    const start=top+32,step=pattern==="wide-ruled"?40:25;
    if(start>=bottom||pattern==="blank")return;
    context.save();
    context.strokeStyle="#cddde0";
    context.lineWidth=.8;
    context.beginPath();
    if(pattern==="grid"){
      for(let x=step;x<1000;x+=step){context.moveTo(x,start);context.lineTo(x,bottom);}
    }
    for(let y=start;y<bottom;y+=step){context.moveTo(0,y);context.lineTo(1000,y);}
    context.stroke();
    context.restore();
  }
  function scheduleRender(){clearTimeout(renderTimer);renderTimer=setTimeout(()=>void render(),55);}
  function getVisibleFrame(){
    if(!source||!viewport.clientWidth||!viewport.clientHeight)return null;
    const bounds=viewport.getBoundingClientRect(),pageBounds=pageElement.getBoundingClientRect();
    return visiblePageFrame(pageBounds,{left:bounds.left+viewport.clientLeft,top:bounds.top+viewport.clientTop,width:viewport.clientWidth,height:viewport.clientHeight},originalHeight);
  }
  let viewFrameRequest=0;
  function notifyViewport(){if(!teacher||viewFrameRequest)return;viewFrameRequest=requestAnimationFrame(()=>{viewFrameRequest=0;onViewportChange(getVisibleFrame());});}
  function layout(nextZoom=zoom,anchor=null){
    if(!source||!viewport.clientWidth)return;
    cancel();
    const oldScale=scale;
    zoom=clamp(nextZoom,.1,100);
    baseWidth=Math.max(80,viewport.clientWidth-32);scale=baseWidth/1000*zoom;
    const region=readOnly&&crop?crop:{x:0,y:0,width:1000,height:visibleHeight()};
    clipElement.style.width=region.width*scale+"px";clipElement.style.height=region.height*scale+"px";
    pageElement.style.width=1000*scale+"px";pageElement.style.height=visibleHeight()*scale+"px";
    pageElement.style.left=-region.x*scale+"px";pageElement.style.top=-region.y*scale+"px";
    positionFrame();positionEraser();
    const zoomLabel=Math.round(zoom*100)+"%";
    find(".board-zoom").textContent=zoomLabel;
    find(".board-help-zoom").textContent=zoomLabel;
    if(anchor){
      viewport.scrollLeft=(viewport.scrollLeft+anchor.x-16)*scale/oldScale-anchor.x+16;
      viewport.scrollTop=(viewport.scrollTop+anchor.y-16)*scale/oldScale-anchor.y+16;
    }
    renderedTile=null;void render();notifyViewport();
  }
  function fit(mode="page"){
    if(!source||!viewport.clientWidth)return;
    const width=Math.max(80,viewport.clientWidth-32),height=Math.max(80,viewport.clientHeight-32);
    const region=readOnly&&crop?crop:{width:1000,height:visibleHeight()};
    const value=readOnly?Math.min(width/region.width,height/region.height)/(width/1000):(mode==="width"?1:Math.min(1,height/(visibleHeight()*width/1000)));
    layout(value);viewport.scrollTo(0,0);notifyViewport();
  }
  function zoomToRegion(region){
    const nextScale=Math.min((viewport.clientWidth-32)/region.width,(viewport.clientHeight-32)/region.height);
    layout(nextScale/(Math.max(80,viewport.clientWidth-32)/1000));
    viewport.scrollLeft=(region.x+region.width/2)*scale-viewport.clientWidth/2+16;
    viewport.scrollTop=(region.y+region.height/2)*scale-viewport.clientHeight/2+16;
    scheduleRender();
  }
  find(".frame-standard").onclick=()=>{
    if(!source){status("Open a page first.");return;}
    onFrameDefaults();
  };
  function positionFrame(){
    frameElement.hidden=!teacher||!editingFrame||!crop;
    const toggle=find(".frame-toggle");
    toggle.setAttribute("aria-pressed",String(editingFrame));
    const label=editingFrame?"Finish clean-screen frame editing":"Adjust clean-screen frame";
    toggle.title=label;
    toggle.setAttribute("aria-label",label);
    root.toggleAttribute("data-frame-editing",editingFrame);
    if(!crop)return;
    frameElement.style.left=crop.x*scale+"px";frameElement.style.top=crop.y*scale+"px";
    frameElement.style.width=crop.width*scale+"px";frameElement.style.height=crop.height*scale+"px";
  }
  find(".frame-toggle").onclick=()=>{
    if(!source){status("Open a page first.");return;}
    if(!editingFrame)onManualFrame();cancel();editingFrame=!editingFrame;
    if(editingFrame&&!crop)crop={x:100,y:originalHeight*.15,width:800,height:originalHeight*.7};
    positionFrame();positionEraser();cropChanged();changed();status(editingFrame?"Move the frame by dragging inside it. Drag a corner to resize. Only the framed area appears on the clean screen.":"Frame hidden. The clean screen keeps the selected area.");
  };
  find(".frame-reset").onclick=()=>{onManualFrame();crop=null;editingFrame=false;positionFrame();positionEraser();cropChanged();changed();status("The clean screen now shows the full page.");};
  const frameCallbacks={
    start:event=>{
      if(!crop||!editingFrame)return false;
      event.preventDefault();event.stopPropagation();cancel();
      frameDrag={start:{x:event.clientX,y:event.clientY},original:{...crop},action:event.target.dataset.corner||"move",scale};
      return true;
    },
    move:event=>{
      if(!frameDrag)return;
      crop=adjustFrame(frameDrag.original,frameDrag.action,(event.clientX-frameDrag.start.x)/frameDrag.scale,(event.clientY-frameDrag.start.y)/frameDrag.scale,originalHeight);
      positionFrame();onPreview();
    },
    end:()=>{frameDrag=null;cropChanged();changed();},
    cancel:()=>{frameDrag=null;cropChanged();changed();}
  };
  frameElement.onkeydown=event=>{
    if(!crop||!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(event.key))return;
    event.preventDefault();
    const step=event.shiftKey?10:1,dx=event.key==="ArrowLeft"?-step:event.key==="ArrowRight"?step:0,dy=event.key==="ArrowUp"?-step:event.key==="ArrowDown"?step:0;
    crop=adjustFrame(crop,event.target.dataset.corner||"move",dx,dy,originalHeight);positionFrame();cropChanged();changed();
  };
  function guidePaint(context,overlay=null){
    const activeGuide=overlay?.center||guide,activeTool=overlay?.tool||tool;
    if(!activeGuide||!instruments.includes(activeTool))return;
    context.save();context.translate(activeGuide.x,activeGuide.y);context.strokeStyle="#176cc7";context.fillStyle="#176cc71f";context.lineWidth=1.2;
    const r=overlay?.radius??radius();context.beginPath();
    if(activeTool==="compass"){
      context.restore();paintCompass(context,activeGuide,r,overlay?.angle??compassAngle,scale,{locked:overlay?.locked??compassLocked,color:overlay?.color??find(".ink-color").value,tip:overlay?.tip??find(".compass-tip").selectedOptions[0].textContent});return;
    }
    if(activeTool==="ruler"){
      context.rotate(overlay?.rotation??rotation());
      context.fillRect(-r,0,2*r,22);context.strokeRect(-r,0,2*r,22);
      context.beginPath();
      for(let x=-Math.floor(r/10)*10;x<=r;x+=10){
        context.moveTo(x,0);context.lineTo(x,x%50===0?13:7);
      }
      context.stroke();context.rotate(-(overlay?.rotation??rotation()));
    }else {
      context.rotate(overlay?.rotation??rotation());context.arc(0,0,r,Math.PI,Math.PI*2);context.closePath();context.fill();context.stroke();
      context.font="11px system-ui";context.textAlign="center";context.fillStyle="#174a87";
      for(let angle=0;angle<=180;angle+=5){
        const a=-angle*Math.PI/180,major=angle%15===0,start=polar({x:0,y:0},r,a),end=polar({x:0,y:0},r-(major?10:5),a);
        context.beginPath();context.moveTo(start.x,start.y);context.lineTo(end.x,end.y);context.stroke();
        if(major&&r>55){const label=polar({x:0,y:0},r-20,a);context.fillText(angle,label.x,label.y);}
      }
    }
    context.setLineDash([]);context.beginPath();context.arc(0,0,5,0,Math.PI*2);context.fillStyle="#176cc7";context.fill();context.restore();
  }
  let pageGuides="none",guideSpacing=normalizeGuideSpacing(),guideOffset={x:0,y:0};
  function redraw(){
    if(drawFrame!==undefined)return;
    drawFrame=requestAnimationFrame(()=>{
      drawFrame=undefined;
      ink.setTransform(1,0,0,1,0,0);ink.clearRect(0,0,inkCanvas.width,inkCanvas.height);
      ink.setTransform(scale*tile.dpr,0,0,scale*tile.dpr,-tile.x*tile.dpr,-tile.y*tile.dpr);
      paintPageGuides(ink,pageGuides,originalHeight,{
        x:tile.x/scale,y:tile.y/scale,width:tile.width/scale,height:tile.height/scale
      },scale,guideSpacing,guideOffset);
      for(const mark of marks)paintMark(ink,mark);
      const selection=liveSelection();
      const selectionLabel=selection.length?`Selection (${selection.length})`:"Selection";
      if(selectionSummary.textContent!==selectionLabel)selectionSummary.textContent=selectionLabel;
      const selectedLines=selection.filter(isLine);
      selectionLineArrows.hidden=selectedLines.length===0;
      if(selectedLines.length){
        const arrows=selectedLines[0].arrows||"none";
        selectionArrowInput.value=selectedLines.every(line=>(line.arrows||"none")===arrows)?arrows:"";
      }
      find(".selection-delete").disabled=!selection.length;
      selectionActions.hidden=readOnly||tool!=="select"||!allowedTools.select;
      if(selectionActions.hidden)selectionActions.open=false;
      updateObjectPicker(selection);
      selectAllButton.hidden=selectionActions.hidden;
      selectAllButton.disabled=!marks.length;
      clearSelectionButton.setAttribute("aria-disabled",String(!selection.length));
      fitSelectionButton.disabled=centerSelectionButton.disabled=!selection.length;
      duplicateButton.hidden=selectAllButton.hidden;
      duplicateButton.disabled=!selection.length;
      copyButton.hidden=pasteButton.hidden=selectAllButton.hidden;
      copyButton.disabled=duplicateButton.disabled;
      pasteButton.disabled=!copiedAnnotations.length||!source;
      const colorMark=selection.find(canRecolor);
      selectionColor.hidden=selectAllButton.hidden||!colorMark;
      find(".selection-color-mixed").hidden=!colorMark||
        !selection.some(mark=>canRecolor(mark)&&mark.color!==colorMark.color);
      if(colorMark!==displayedColorMark){
        displayedColorMark=colorMark;
        if(colorMark)selectionColorInput.value=colorMark.color;
      }
      const rectangles=selection.filter(isRectangle);
      const filledCount=rectangles.filter(mark=>mark.filled===true).length;
      selectionFill.hidden=selectAllButton.hidden||rectangles.length===0;
      selectionFillInput.checked=rectangles.length>0&&filledCount===rectangles.length;
      selectionFillInput.indeterminate=filledCount>0&&filledCount<rectangles.length;
      const widthMarks=selection.filter(canChangeWidth);
      const [widthMark]=widthMarks;
      selectionWidth.hidden=selectAllButton.hidden||!widthMark;
      selectionWidthCoverage.hidden=!widthMark||widthMarks.length===selection.length;
      if(!selectionWidthCoverage.hidden){
        const coverage=`(${widthMarks.length} of ${selection.length})`;
        if(selectionWidthCoverage.textContent!==coverage)selectionWidthCoverage.textContent=coverage;
        selectionWidthCoverage.title="Width changes apply to selected strokes and shapes. Images, text, and points keep their current size.";
      }
      const mixedWidths=!!widthMark&&widthMarks.some(mark=>mark.width!==widthMark.width);
      selectionWidthMixed.hidden=!mixedWidths;
      const width=mixedWidths?"":widthMark?.width??"";
      if(width!==displayedWidth){
        displayedWidth=width;
        selectionWidthInput.value=width;
      }
      nudgeControls.hidden=selectAllButton.hidden||duplicateButton.disabled;
      alignmentMenu.hidden=selectAllButton.hidden||selection.length<2;
      if(alignmentMenu.hidden)alignmentMenu.open=false;
      orderControls.hidden=selectAllButton.hidden||duplicateButton.disabled;
      syncPlaneControls();
      const plane=selectedPlane();
      if(plane&&!readOnly){
        ink.save();ink.strokeStyle="#087fe8";ink.fillStyle="#fff";ink.lineWidth=1.5/scale;
        for(const handle of planeHandles(plane)){
          ink.beginPath();ink.arc(handle.x,handle.y,5/scale,0,2*Math.PI);ink.fill();ink.stroke();
        }
        const [, , corner]=plane.points;
        const size=14/scale;
        ink.fillRect(corner.x-size/2,corner.y-size/2,size,size);
        ink.strokeRect(corner.x-size/2,corner.y-size/2,size,size);
        ink.beginPath();
        ink.moveTo(corner.x-2/scale,corner.y+3/scale);ink.lineTo(corner.x+3/scale,corner.y-2/scale);
        ink.stroke();
        ink.restore();
      }else if(tool==="select"&&!readOnly){
        ink.save();ink.strokeStyle="#087fe8";ink.lineWidth=1.5/scale;ink.setLineDash([6/scale,4/scale]);
        for(const mark of selectedObjects)if(marks.includes(mark)){
          const b=objectBounds(mark),pad=5/scale;ink.strokeRect(b.x-pad,b.y-pad,b.width+pad*2,b.height+pad*2);
        }
        const box=selectionResizeBounds(liveSelection());
        if(box){
          ink.setLineDash([]);ink.strokeRect(box.x,box.y,box.width,box.height);
          ink.fillStyle="#fff";
          for(const corner of selectionCorners(box)){
            const size=10/scale;ink.fillRect(corner.x-size/2,corner.y-size/2,size,size);
            ink.strokeRect(corner.x-size/2,corner.y-size/2,size,size);
          }
        }
        ink.restore();
      }
      if(!readOnly)guidePaint(ink);else if(mirroredGuide)guidePaint(ink,mirroredGuide);
      if(draft)paintMark(ink,draft);
      if(intersectionHover)paintIntersection(ink,intersectionHover.at,intersectionHover.value,scale,1000);
      else if(snapIndicator){
        const {x,y,kind}=snapIndicator;
        const label={lattice:"Grid",point:"Point",intersection:"Intersection",curve:"Curve"}[kind];
        ink.save();
        ink.strokeStyle="#e7469a";ink.lineWidth=2/scale;ink.setLineDash([]);
        ink.beginPath();ink.arc(x,y,8/scale,0,Math.PI*2);ink.stroke();
        if(label){
          const left=x>tile.x/scale+viewport.clientWidth/scale*.7;
          ink.font=`600 ${12/scale}px system-ui`;
          ink.textAlign=left?"right":"left";
          ink.textBaseline="middle";
          ink.strokeStyle="#fff";ink.lineWidth=3/scale;ink.fillStyle="#172e43";
          const labelX=x+(left?-12:12)/scale;
          ink.strokeText(label,labelX,y);ink.fillText(label,labelX,y);
        }
        ink.restore();
      }
    });
  }
  function point(event){
    // Use the page's rectangle, never the moving render tile's origin.
    return contactPoint(event,pageElement.getBoundingClientRect(),scale,viewport.getBoundingClientRect());
  }
  function cancel(){
    const hadDraft=!!draft;
    if(gesture?.objectOriginal){marks=gesture.objectOriginal;selectedObjects=gesture.objectSelected;}
    if(gesture?.eraseOriginal&&gesture.eraseOriginal!==marks){undo.push(gesture.eraseOriginal);if(undo.length>80)undo.shift();redo=[];changed();}
    intersectionHover=null;snapIndicator=null;find(".zoom-selection").hidden=true;gesture=null;draft=null;pointerInput?.reset();
    redraw();if(hadDraft)onPreview();
  }
  function positionEraser(){
    const outline=find(".eraser-outline");
    outline.hidden=readOnly||tool!=="eraser"||!eraserAt||editingFrame;
    if(outline.hidden)return;
    const diameter=clamp(Number(find(".ink-width").value)||25,.1,60)*scale;
    outline.style.width=diameter+"px";outline.style.height=diameter+"px";
    outline.style.left=(eraserAt.x*scale-diameter/2)+"px";outline.style.top=(eraserAt.y*scale-diameter/2)+"px";
  }
  function trackEraser(event){
    if(readOnly||tool!=="eraser")return;
    eraserAt=point(event);positionEraser();
  }
  // Hover display is independent of the established tablet drawing lifecycle.
  window.addEventListener("mousemove",event=>{if(inputMode==="mouse")trackEraser(event);},true);
  window.addEventListener("pointermove",event=>{if(inputMode!=="mouse")trackEraser(event);},true);
  window.addEventListener("blur",()=>{eraserAt=null;positionEraser();});
  find(".ink-width").addEventListener("input",positionEraser);
  function erase(at){
    const active=gesture;
    const radius=Math.max(.05,Number(find(".ink-width").value)/2);
    const next=eraseSweep(marks,active.lastErase||at,at,radius);
    active.lastErase=at;eraserAt=at;positionEraser();
    if(next!==marks){if(!active.eraseOriginal)active.eraseOriginal=marks;marks=linkedMarks(next,next);redraw();onPreview();}
    else if(!active.textEraseHint&&marks.some(mark=>mark.kind==="text"&&hitObject(mark,at,radius))){
      active.textEraseHint=true;
      status("Use Select and Delete selected to remove text.");
    }
  }
  function showZoomBox(a,b){
    const box=find(".zoom-selection");box.hidden=false;
    box.style.left=Math.min(a.x,b.x)*scale+"px";box.style.top=Math.min(a.y,b.y)*scale+"px";
    box.style.width=Math.abs(b.x-a.x)*scale+"px";box.style.height=Math.abs(b.y-a.y)*scale+"px";
  }
  function previewSnap(event){
    if(readOnly||!source||gesture||pendingSnippet||event.buttons)return;
    const at=point(event);if(!at)return;
    const previous=intersectionHover?.at,previousSnap=snapIndicator;
    const plane=marks.findLast(mark=>mark.kind==="coordinatePlane"&&planeContains(mark,at));
    intersectionHover=null;
    if(plane){
      const hit=snapGeometry(at,marks.filter(mark=>mark.kind==="line"),14/scale,{lines:false});
      if(hit.kind==="intersection"&&planeContains(plane,hit.point)){
        intersectionHover={at:hit.point,value:planeCoordinates(plane,hit.point)};
      }
    }
    if(allowedTools[tool]&&["line","point","compass"].includes(tool))snapPoint(at);
    if(previous?.x!==intersectionHover?.at.x||previous?.y!==intersectionHover?.at.y||
      previousSnap?.x!==snapIndicator?.x||previousSnap?.y!==snapIndicator?.y||previousSnap?.kind!==snapIndicator?.kind)redraw();
  }
  inkCanvas.addEventListener("pointermove",event=>{if(event.pointerType!=="touch")previewSnap(event);});
  inkCanvas.addEventListener("mousemove",event=>{if(inputMode==="mouse")previewSnap(event);});
  inkCanvas.addEventListener("pointerleave",()=>{
    if(!gesture&&(snapIndicator||intersectionHover)){snapIndicator=null;intersectionHover=null;redraw();}
  });
  function startPointer(event){
    if((readOnly&&!selectionCallback)||!source||!readOnly&&!allowedTools[tool])return false;
    event.preventDefault();
    let at=point(event);if(!at)return false;
    intersectionHover=null;
    const startPoint=tool==="line"&&find(".line-arrows").value==="both"&&find(".object-snap").checked?nearbyPlanePoint(at):null;
    snapIndicator=null;if(["line","point"].includes(tool))at=snapPoint(at);
    // preventDefault keeps tablet input stable, but also suppresses native focus.
    // Explicitly leave the join/name/width field before routing drawing shortcuts.
    if(!readOnly){
      activeInkBoard=root;
      if(document.activeElement!==viewport)viewport.focus({preventScroll:true});
    }
    gesture={id:event.pointerId,contact:true,stabilize:find(".ink-stabilize").checked,pointerType:event.pointerType,start:at,time:event.timeStamp,scale,lastAngle:0,sweep:0};
    gesture.startPlanePoint=startPoint;
    if(selectionCallback||allowedTools.zoom&&(event.altKey||tool==="zoom")){
      gesture.zoomBox=true;gesture.end=at;showZoomBox(at,at);
    }else if(pendingSnippet){
      const width=Math.min(pendingSnippet.width||250,1000-at.x,(visibleHeight()-at.y)*pendingSnippet.ratio);
      if(width<1){gesture=null;return false;}
      gesture.snippet=true;draft={kind:"image",image:pendingSnippet.image,points:[at,{x:at.x+width,y:at.y+width/pendingSnippet.ratio}],width:1,opacity:1};
    }else if(tool==="text"){
      const value=find(".text-value").value.trim();gesture=null;
      if(!value){status("Type the text above, then click where it should go.");find(".text-value").focus();return false;}
      const fontSize=Math.max(6,Math.min(100,+find(".text-size").value||24)),color=find(".ink-color").value,align=find(".text-align").value;
      const available=1000-at.x;if(available<fontSize+6)return false;
      const layout=textLayout(ink,value,{size:fontSize,boxWidth:Math.min(available,360)});
      const natural=textLayout(ink,value,{size:fontSize});
      const box=textLayout(ink,value,{size:fontSize,boxWidth:Math.min(layout.width,natural.width)});
      const mark={kind:"text",text:value.slice(0,3000),fontSize,color,align,points:[at,{x:at.x+box.width,y:at.y+box.height}],width:1,opacity:1};
      edit([...marks,mark]);status("Text placed. Select it and drag a corner sideways to wrap the text.");return false;
    }else if(tool==="select"||tool==="coordinatePlane"){
      if(tool==="select"&&(event.ctrlKey||event.metaKey)&&!event.shiftKey){
        const hits=[...marks].reverse().filter(mark=>hitObject(mark,at,8/scale));
        gesture=null;
        if(hits.length){
          const current=hits.findIndex(mark=>selectedObjects.has(mark));
          const index=(current+1)%hits.length;
          selectedObjects=new Set([hits[index]]);
          status(`Selected layer ${index+1} of ${hits.length} at this point.`);
          redraw();
        }
        return false;
      }
      const plane=selectedPlane();
      if(plane){
        const [,anchor,corner]=plane.points;
        const cornerDistance=Math.hypot(at.x-corner.x,at.y-corner.y);
        const axisHandle=planeHandles(plane).find(handle=>
          Math.hypot(at.x-handle.x,at.y-handle.y)<Math.min(12/scale,cornerDistance));
        if(axisHandle||cornerDistance<=12/scale){
          gesture.objectOriginal=marks;gesture.objectSelected=new Set([plane]);gesture.objectMove=true;
          if(axisHandle)gesture.axisHandle=axisHandle;
          else {gesture.resizeAnchor=anchor;gesture.resizeCorner=corner;}
          return true;
        }
      }
      const selected=liveSelection(),bounds=selectionResizeBounds(selected),corners=bounds?selectionCorners(bounds):[];
      const handle=plane||tool==="coordinatePlane"?-1:corners.findIndex(corner=>Math.hypot(corner.x-at.x,corner.y-at.y)<=14/scale);
      const hit=[...marks].reverse().find(mark=>(tool!=="coordinatePlane"||mark.kind==="coordinatePlane")&&hitObject(mark,at,8/scale));
      if(handle>=0){
        gesture.objectOriginal=marks;gesture.objectSelected=new Set(selected);gesture.objectMove=true;
        gesture.resizeAnchor=corners[(handle+2)%4];gesture.resizeCorner=corners[handle];
        const resizingText=selected.length===1&&selected[0].kind==="text";
        if(resizingText)gesture.textResizeLeft=handle===0||handle===3;
        if(!shownSelectionHandleTip){
          shownSelectionHandleTip=true;
          status(resizingText?"Drag sideways to change the text box width and wrap its text.":"Drag the corner to resize the selection. The opposite corner stays in place.");
        }
      }else if(hit){
        if(tool==="select"&&event.shiftKey){if(selectedObjects.has(hit))selectedObjects.delete(hit);else selectedObjects.add(hit);}
        else if(!selectedObjects.has(hit))selectedObjects=new Set([hit]);
        gesture.objectOriginal=marks;gesture.objectSelected=new Set([...selectedObjects].filter(mark=>marks.includes(mark)));
        gesture.objectMove=true;
      }else if(tool==="coordinatePlane"){
        const origin={x:clamp(at.x,12,988),y:clamp(at.y,12,visibleHeight()-12)};
        const halfSize=60;
        const min={x:Math.max(0,origin.x-halfSize),y:Math.max(0,origin.y-halfSize)};
        const max={x:Math.min(1000,origin.x+halfSize),y:Math.min(visibleHeight(),origin.y+halfSize)};
        const plane={...baseMark("coordinatePlane",[origin,min,max]),width:1.4,plane:{...nextPlane}};
        gesture=null;selectedObjects=new Set([plane]);edit([...marks,plane]);return false;
      }else{
        if(!event.shiftKey)selectedObjects.clear();
        gesture.objectBox=true;gesture.end=at;showZoomBox(at,at);
      }
    }else if(tool==="eraser"){
      gesture.erase=true;erase(at);
    }else if(tool==="pan"){
      gesture.pan=true;gesture.client=[event.clientX,event.clientY];gesture.scroll=[viewport.scrollLeft,viewport.scrollTop];
    }else if(tool==="compass"){
      if(!guide){guide={...snapPoint(at)};gesture=null;redraw();return false;}
      const handle=compassHit(compassHandles(guide,radius(),compassAngle,scale),at,scale);
      if(!handle||handle==="pin"&&compassLocked){gesture=null;redraw();return false;}
      gesture.center={...guide};gesture.compassHandle=handle;gesture.compassRadius=radius();
      gesture.startAngle=gesture.lastAngle=compassAngle;
      gesture.grabAngle=direction(guide,at);gesture.lastAngle=gesture.grabAngle;gesture.originalAngle=compassAngle;
      gesture.grabDistance=distance(guide,at);
      gesture.compassInk=compassMark(gesture.center,compassAngle,0);
    }else if(tool==="ruler"){
      const angle=rotation(),r=radius();
      const offset=guide?at.x-guide.x:0,height=guide?at.y-guide.y:0;
      if(!guide||Math.abs(offset*Math.cos(angle)+height*Math.sin(angle))>r+14/scale||
        Math.abs(-offset*Math.sin(angle)+height*Math.cos(angle))>Math.max(22,14/scale)){
        guide=at;gesture=null;redraw();onPreview();return false;
      }
      gesture.center={...guide};gesture.move=distance(guide,at)<10/scale;
      if(!gesture.move){
        gesture.rulerAngle=angle;gesture.rulerRadius=r;
        const start=rulerPoint(at,gesture);
        draft=baseMark("line",[start,start]);draft.guideOnly=true;
      }
    }else if(tool==="protractor"){
      if(!guide||distance(guide,at)>radius()+22){guide=at;gesture=null;redraw();return false;}
      gesture.center={...guide};gesture.move=distance(guide,at)<14;
      gesture.startAngle=gesture.lastAngle=direction(guide,at);
    }else draft=baseMark(tool==="pencil"?"pen":tool,["line","rect","ellipse"].includes(tool)?[at,at]:[at],event);
    if(draft){gesture.rawPoint={...at};gesture.filter={raw:{...at},filtered:{...at},time:event.timeStamp,velocityX:0,velocityY:0};}
    inputCheck?.processed(event,at,at,"start");
    redraw();return true;
  }
  function rulerPoint(at,{center,rulerAngle,rulerRadius}){
    const x=at.x-center.x,y=at.y-center.y;
    const along=x*Math.cos(rulerAngle)+y*Math.sin(rulerAngle);
    return polar(center,clamp(along,-rulerRadius,rulerRadius),rulerAngle);
  }
  function movePointer(event){
    const active=gesture;
    if(!active||event.pointerId!==active.id)return;
    if(active.pan){
      viewport.scrollLeft=active.scroll[0]-(event.clientX-active.client[0]);
      viewport.scrollTop=active.scroll[1]-(event.clientY-active.client[1]);return;
    }
    const at=point(event);if(!at)return;
    if(active.objectMove){
      const dx=at.x-active.start.x,dy=at.y-active.start.y;
      if(!active.objectMoved&&Math.hypot(dx,dy)*scale<3)return;
      active.objectMoved=true;selectedObjects=new Set();
      const movedMarks=active.objectOriginal.map(mark=>{
        if(!active.objectSelected.has(mark))return mark;
        let moved;
        if(active.axisHandle){
          moved=resizePlane(mark,active.axisHandle,active.axisHandle.axis==="x"?dx:dy);
        }else if(active.textResizeLeft!==undefined){
          const [a,b]=mark.points,fromLeft=active.textResizeLeft;
          const width=Math.min(fromLeft?b.x:1000-a.x,Math.max(mark.fontSize+6,b.x-a.x+(fromLeft?-dx:dx)));
          moved=resizeTextBox(ink,mark,width,{fromLeft});
        }else if(mark.kind==="point"&&active.objectSelected.size===1){
          const original=mark.points[0],destination={x:original.x+dx,y:original.y+dy};
          const plane=pointPlane(mark,destination);
          const nearest=plane&&find(".object-snap").checked?nearestPlaneLattice(destination,plane):null;
          snapIndicator=nearest&&distance(destination,nearest)<=12/scale?{...nearest,kind:"lattice"}:null;
          const target=snapIndicator?nearest:destination;
          moved=target.x===original.x&&target.y===original.y?mark:{...mark,points:[target]};
        }else moved=active.resizeAnchor?scaleObject(mark,active.resizeAnchor,resizeFactor(active.resizeAnchor,active.resizeCorner,dx,dy)):moveObject(mark,dx,dy);
        selectedObjects.add(moved);return moved;
      });marks=linkedMarks(active.objectOriginal,movedMarks);redraw();onPreview();return;
    }
    if(active.objectBox){active.end=at;showZoomBox(active.start,at);return;}
    if(active.zoomBox){active.end=at;showZoomBox(active.start,at);return;}
    if(active.erase){erase(at);return;}
    if(active.snippet){
      const width=Math.min(Math.max(10,Math.abs(at.x-active.start.x)),1000-active.start.x,(visibleHeight()-active.start.y)*pendingSnippet.ratio);
      draft.points[1]={x:active.start.x+width,y:active.start.y+width/pendingSnippet.ratio};redraw();onPreview();return;
    }
    if(tool==="point"){redraw();return;}
    if(active.compassHandle){
      const angle=direction(active.center,at);
      if(active.compassHandle==="pin")guide=snapPoint({x:active.center.x+at.x-active.start.x,y:active.center.y+at.y-active.start.y});
      else if(active.compassHandle==="tip"){
        const target=snapPoint(at,false),r=distance(active.center,target);
        if(r>=10&&r<=1000){find(".guide-radius").value=r;compassAngle=direction(active.center,target);}
      }
      else if(active.compassHandle==="rotate")compassAngle=active.originalAngle+arcStep(active.grabAngle,angle);
      else{
        active.sweep=clamp(active.sweep+arcStep(active.lastAngle,angle),-Math.PI*2,Math.PI*2);
        active.lastAngle=angle;compassAngle=active.startAngle+active.sweep;
        if(Math.abs(active.sweep)*active.compassRadius*scale>2)draft={...active.compassInk,sweep:active.sweep};
        find(".guide-angle").textContent=(Math.abs(active.sweep)*180/Math.PI).toFixed(1)+"°";
      }
      redraw();onPreview();return;
    }
    if(active.move){guide={x:active.center.x+at.x-active.start.x,y:active.center.y+at.y-active.start.y};}
    else if(tool==="ruler"){
      draft.points[1]=rulerPoint(at,active);
      draft.guideOnly=distance(...draft.points)*scale<2;
    }else if(tool==="protractor"){
      const angle=direction(active.center,at),degrees=(((rotation()-angle)*180/Math.PI)%360+360)%360;
      find(".guide-angle").textContent=degrees.toFixed(1)+"°";
      draft=baseMark("line",[active.center,at]);draft.guideOnly=!find(".guide-ray").checked;
    }else if(drawingTools.includes(tool)){
      const accepted=appendContact(draft,at,event,active);
      inputCheck?.processed(event,at,accepted?draft.points.at(-1):null,accepted?"draw":"skip");
    }else{
      let end=at;
      if(event.shiftKey||find(".ink-snap").checked){
        if(tool==="line")end=polar(active.start,distance(active.start,at),Math.round(direction(active.start,at)/(Math.PI/4))*Math.PI/4);
        else{const dx=at.x-active.start.x,dy=at.y-active.start.y,length=Math.max(Math.abs(dx),Math.abs(dy));end={x:active.start.x+Math.sign(dx||1)*length,y:active.start.y+Math.sign(dy||1)*length};}
      }
      if(tool==="line"){const target=snapPoint(at);if(snapIndicator)end=target;}
      const endPoint=active.startPlanePoint&&nearbyPlanePoint(at);
      const through=endPoint&&throughPointsLine(active.startPlanePoint,endPoint);
      if(through){
        active.through={...through,anchors:[active.startPlanePoint,endPoint]};
        draft.points=through.points;
      }else {
        active.through=null;
        draft.points=[active.start,end];
      }
    }
    redraw();onPreview();
  }
  function endPointer(event){
    if(event.pointerId!==gesture?.id)return;
    if(gesture.objectMove){
      const next=marks,selection=selectedObjects;
      const resizedText=gesture.textResizeLeft!==undefined;
      const moved=gesture.objectMoved&&next.some((mark,index)=>mark!==gesture.objectOriginal[index]);
      cancel();if(moved){selectedObjects=selection;edit(next,{planeTransformApplied:true});}
      clearPointStatus();
      const selected=liveSelection();
      if(selected.length===1&&selected[0].kind==="point")reportPoint(selected[0]);
      if(moved&&resizedText&&selected[0]?.kind==="text"){
        const bounds=objectBounds(selected[0]),pageBounds=pageElement.getBoundingClientRect();
        const view=viewport.getBoundingClientRect();
        const left=pageBounds.left+bounds.x*scale,top=pageBounds.top+bounds.y*scale;
        const dx=left<view.left?left-view.left:Math.max(0,Math.min(left-view.left,left+bounds.width*scale-view.right));
        const dy=top<view.top?top-view.top:Math.max(0,Math.min(top-view.top,top+bounds.height*scale-view.bottom));
        if(dx||dy)viewport.scrollBy(dx,dy);
      }
      return;
    }
    if(gesture.objectBox){
      const {start,end}=gesture;
      for(const mark of marks)if(insideBox(mark,start,end))selectedObjects.add(mark);
      cancel();clearPointStatus();return;
    }
    if(gesture.zoomBox){
      const a=gesture.start,b=gesture.end,w=Math.abs(b.x-a.x),h=Math.abs(b.y-a.y),selected=selectionCallback;
      selectionCallback=null;cancel();
      if(selected){if(w*scale>=4&&h*scale>=4)selected({x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),width:w,height:h});return;}
      if(w*scale>=8&&h*scale>=8){
        const nextScale=Math.min((viewport.clientWidth-32)/w,(viewport.clientHeight-32)/h);
        layout(nextScale/(Math.max(80,viewport.clientWidth-32)/1000));
        viewport.scrollLeft=(Math.min(a.x,b.x)+w/2)*scale-viewport.clientWidth/2+16;
        viewport.scrollTop=(Math.min(a.y,b.y)+h/2)*scale-viewport.clientHeight/2+16;
        scheduleRender();changed();
      }
      return;
    }
    // Do not append the lift packet. Several tablets report a reset position on lift.
    const result=draft,wasSnippet=gesture.snippet,through=gesture.through;
    if(result&&!wasSnippet&&drawingTools.includes(tool))finishContact(result,gesture);
    inputCheck?.processed(event,null,null,"end");cancel();
    if(through&&result){
      const planeId=through.plane.geometryId||crypto.randomUUID();
      const anchors=through.anchors.map(point=>({...point,geometryId:point.geometryId||crypto.randomUUID()}));
      const replacements=new Map([[through.plane,{...through.plane,geometryId:planeId}],
        ...through.anchors.map((point,i)=>[point,anchors[i]])]);
      result.planeLine={planeId,pointIds:anchors.map(point=>point.geometryId)};
      edit([...marks.map(mark=>replacements.get(mark)||mark),result]);
      const [a,b]=anchors.map(anchor=>planeCoordinates(through.plane,anchor.points[0]));
      const dx=b.x-a.x,dy=b.y-a.y;
      if(Math.abs(dx)<=Number.EPSILON*Math.max(1,Math.abs(a.x),Math.abs(b.x))){
        status("Slope is undefined (vertical line).");
      }else{
        status(`Slope: ${Number((dy/dx).toPrecision(8))}`);
      }
      showingPointStatus=true;
    }else if(result&&!result.guideOnly){
      edit([...marks,result]);
      if(result.kind==="point")reportPoint(result);
    }
    if(wasSnippet){pendingSnippet=null;choose("pen");status("Snippet placed. Undo removes it.");}
  }
  const inputSelect=find(".input-mode");
  let inputMode=defaultInputMode(navigator.userAgent);
  try{const saved=localStorage.getItem("paperdesk.input.mode");if(saved==="mouse"||saved==="pointer")inputMode=saved;}catch{/* Preferences may be unavailable in private browsing. */}
  inputSelect.value=inputMode;
  const stabilization=find(".ink-stabilize");
  let stabilizationPreference=null;
  try{stabilizationPreference=localStorage.getItem("paperdesk.ink.stabilize");}catch{/* Keep the session default. */}
  stabilization.checked=stabilizationPreference===null?inputMode==="mouse":stabilizationPreference==="on";
  stabilization.onchange=()=>{stabilizationPreference=stabilization.checked?"on":"off";try{localStorage.setItem("paperdesk.ink.stabilize",stabilizationPreference);}catch{/* The session setting remains active. */}};
  function configureInput(){
    pointerInput?.dispose();frameInput?.dispose();
    inputMode=inputSelect.value;
    pointerInput=bindPointerInput(inkCanvas,{start:startPointer,move:movePointer,end:endPointer,cancel},window,{mode:inputMode});
    frameInput=bindPointerInput(frameElement,frameCallbacks,window,{mode:inputMode});
    find(".ink-pressure").disabled=inputMode==="mouse";
    if(inputMode==="mouse")find(".ink-pressure").checked=false;
  }
  inputSelect.onchange=()=>{
    configureInput();
    if(stabilizationPreference===null)stabilization.checked=inputMode==="mouse";
    try{localStorage.setItem("paperdesk.input.mode",inputMode);}catch{/* The selected mode still works for this session. */}
    status(inputMode==="mouse"?"Bamboo / legacy mouse input · fixed pen width.":"Standard pen / touch input.");
  };
  let touchStart=null;
  const touchNavigation=bindTouchNavigation(viewport,{
    enabled:()=>!!source,
    ignore:()=>gesture?.pointerType==="pen",
    start:metrics=>{
      // Roll back an unfinished eraser gesture when the second finger arrives.
      if(gesture?.eraseOriginal)marks=gesture.eraseOriginal;
      cancel();
      const rect=viewport.getBoundingClientRect(),x=metrics.x-rect.left,y=metrics.y-rect.top;
      touchStart={zoom,scale,distance:metrics.distance,maxZoom:100,
        anchorX:(viewport.scrollLeft+x-16)/scale,anchorY:(viewport.scrollTop+y-16)/scale};
    },
    move:metrics=>{
      if(!touchStart)return;
      const rect=viewport.getBoundingClientRect();
      const view=touchView(touchStart,{...metrics,x:metrics.x-rect.left,y:metrics.y-rect.top});
      layout(view.zoom);viewport.scrollLeft=view.left;viewport.scrollTop=view.top;scheduleRender();
    },
    end:()=>{touchStart=null;scheduleRender();changed();}
  });
  // Touch always uses Pointer Events, even if a legacy mouse preference was saved.
  viewport.addEventListener("pointerdown",event=>{
    if(event.pointerType==="touch"&&inputMode==="mouse"){
      inputSelect.value="pointer";configureInput();
    }
  },true);
  configureInput();
  const widthHUD=document.createElement("div");
  widthHUD.setAttribute("role","status");widthHUD.hidden=true;
  widthHUD.style.cssText="position:fixed;z-index:1000;pointer-events:none;padding:7px 10px;border-radius:8px;background:#172b42;color:white;font:600 13px system-ui;box-shadow:0 3px 12px #0004;white-space:nowrap";
  root.append(widthHUD);
  const widthRing=document.createElement("div");widthRing.hidden=true;
  widthRing.style.cssText="position:fixed;z-index:999;pointer-events:none;border:1px dotted #172b42;border-radius:50%;box-shadow:0 0 0 1px #fff9;box-sizing:border-box";
  root.append(widthRing);
  let suppressContextUntil=0;
  function showWidthAdjustment(){
    const width=Number(find(".ink-width").value),active=widthAdjustment;
    if(!active)return;
    widthHUD.hidden=widthRing.hidden=false;
    widthHUD.textContent=`${tool==='eraser'?'Eraser':'Tool'} width ${width.toFixed(1)} · ← smaller / larger →`;
    widthHUD.style.left=Math.max(8,Math.min(active.x+22,window.innerWidth-320))+"px";
    widthHUD.style.top=Math.max(8,Math.min(active.y+24,window.innerHeight-44))+"px";
    const diameter=Math.max(1,width*scale);
    widthRing.style.width=widthRing.style.height=diameter+"px";
    widthRing.style.left=(active.x-diameter/2)+"px";widthRing.style.top=(active.y-diameter/2)+"px";
  }
  function finishWidthAdjustment(revert=false){
    if(!widthAdjustment)return;
    if(revert)find(".ink-width").value=widthAdjustment.width.toFixed(1);
    if(!revert)reportPenWidth();
    widthAdjustment=null;widthHUD.hidden=widthRing.hidden=true;
    suppressContextUntil=performance.now()+500;positionEraser();
  }
  if(!readOnly){
    function startWidthAdjustment(event){
      if(!source||event.button!==2||!event.altKey||!["eraser","line","rect","ellipse",...drawingTools,...instruments].includes(tool))return;
      event.preventDefault();event.stopImmediatePropagation();cancel();activeInkBoard=root;
      viewport.focus({preventScroll:true});
      widthAdjustment={x:event.clientX,y:event.clientY,width:clamp(Number(find(".ink-width").value)||.5,.1,60),id:event.pointerId};
      suppressContextUntil=performance.now()+1000;showWidthAdjustment();
    }
    viewport.addEventListener("pointerdown",event=>{if(inputMode!=="mouse")startWidthAdjustment(event);},true);
    viewport.addEventListener("mousedown",event=>{if(inputMode==="mouse")startWidthAdjustment(event);},true);
    function moveWidthAdjustment(event){
      if(!widthAdjustment)return;
      if(widthAdjustment.id!==undefined&&event.pointerId!==widthAdjustment.id)return;
      event.preventDefault();event.stopImmediatePropagation();
      find(".ink-width").value=widthFromDrag(widthAdjustment.width,event.clientX-widthAdjustment.x).toFixed(1);
      showWidthAdjustment();positionEraser();
    }
    window.addEventListener("pointermove",event=>{if(inputMode!=="mouse")moveWidthAdjustment(event);},true);
    window.addEventListener("mousemove",event=>{if(inputMode==="mouse")moveWidthAdjustment(event);},true);
    const endResize=event=>{if(widthAdjustment&&event.button===2){event.preventDefault();finishWidthAdjustment();}};
    window.addEventListener("pointerup",event=>{if(inputMode!=="mouse")endResize(event);},true);
    window.addEventListener("mouseup",event=>{if(inputMode==="mouse")endResize(event);},true);
    viewport.addEventListener("contextmenu",event=>{if(widthAdjustment||event.altKey||performance.now()<suppressContextUntil)event.preventDefault();});
    window.addEventListener("pointercancel",()=>finishWidthAdjustment(),true);
    window.addEventListener("blur",()=>finishWidthAdjustment());
    window.addEventListener("keydown",event=>{if(event.key==="Escape"&&widthAdjustment){event.preventDefault();finishWidthAdjustment(true);}});
    find(".ink-width").title="Alt + right-click drag on the page to resize (left: smaller, right: larger)";
  }
  if(!readOnly){
    inputCheck=attachInputCheck(root,inkCanvas,()=>inputMode,()=>stabilization.checked);
    advanced.lastElementChild.append(find(".input-check"));
  }
  find(".ink-undo").onclick=()=>{cancel();if(undo.length){redo.push(marks);marks=undo.pop();changed();redraw();}};
  undoDeletion.onclick=()=>{
    if(undoDeletion.hidden)return;
    find(".ink-undo").click();
    viewport.focus({preventScroll:true});
    status("Deletion undone.");
  };
  find(".ink-redo").onclick=()=>{cancel();if(redo.length){undo.push(marks);marks=redo.pop();changed();redraw();}};
  if(!readOnly){
    const activate=()=>{activeInkBoard=root;};
    root.addEventListener("pointerdown",activate,true);
    root.addEventListener("mousedown",activate,true);
    root.addEventListener("focusin",activate,true);
    find(".ink-undo").title="Undo (Ctrl+Z / Cmd+Z)";
    find(".ink-redo").title="Redo (Ctrl+Y / Ctrl+Shift+Z / Cmd+Shift+Z)";
    find(".ink-undo").setAttribute("aria-keyshortcuts","Control+z Meta+z");
    find(".ink-redo").setAttribute("aria-keyshortcuts","Control+y Control+Shift+z Meta+Shift+z");
    viewport.addEventListener("keydown",event=>{
      if(event.target!==viewport||event.defaultPrevented||event.isComposing||event.altKey||event.ctrlKey||event.metaKey||
        !source||gesture)return;
      if(!event.shiftKey&&drawingTools.includes(tool)&&allowedTools[tool]&&(event.key==="["||event.key==="]")){
        event.preventDefault();
        const width=find(".ink-width");
        if(event.key==="[")width.stepDown();
        else width.stepUp();
        reportPenWidth();
        status(`Ink width ${width.value}`);
        return;
      }
      if(tool!=="select"||!allowedTools.select)return;
      if(event.key==="Escape"&&liveSelection().length){
        event.preventDefault();
        clearSelectionButton.click();
        return;
      }
      const direction=selectionDirections.get(event.key);
      if(!direction)return;
      if(!liveSelection().length)return;
      event.preventDefault();
      if(event.repeat)return;
      nudgeSelection(direction,event.shiftKey?10:1);
    });
    window.addEventListener("keydown",event=>{
      const deleting=event.key==="Delete"||event.key==="Backspace";
      const selectionKey=event.target===viewport&&tool==="select"&&allowedTools.select&&!event.defaultPrevented&&!event.isComposing&&
        (event.ctrlKey||event.metaKey)&&!event.altKey&&!event.shiftKey?event.key.toLowerCase():"";
      const selectAll=selectionKey==="a",copy=selectionKey==="c",paste=selectionKey==="v"&&copiedAnnotations.length>0;
      const action=historyShortcut(event);if((!action&&!deleting&&!selectAll&&!copy&&!paste)||!source||!root.getClientRects().length)return;
      if(event.target instanceof Element&&event.target.closest("input,textarea,select,[contenteditable]:not([contenteditable=false]),[role=textbox]"))return;
      const dialog=document.querySelector("dialog[open]");if(dialog&&!dialog.contains(root))return;
      if(activeInkBoard&&activeInkBoard!==root&&activeInkBoard.getClientRects().length)return;
      if(selectAll){event.preventDefault();selectAllAnnotations();return;}
      if(copy){
        if(copySelectedAnnotations())event.preventDefault();
        return;
      }
      if(paste){
        event.preventDefault();
        if(!event.repeat)pasteAnnotations();
        return;
      }
      if(deleting){if(liveSelection().length){event.preventDefault();deleteSelection();}return;}
      event.preventDefault();activeInkBoard=root;
      // Use the same history actions as the toolbar, including an active eraser drag.
      find(action==="undo"?".ink-undo":".ink-redo").onclick();
    });
  }
  function compassMark(center,start,sweep){
    const mark={...baseMark("arc",[{...center}]),radius:radius(),start,sweep};
    if(find(".compass-tip").value==="highlighter")mark.opacity*=.32;
    else if(find(".compass-tip").value==="pencil")mark.opacity*=.85;
    return mark;
  }
  find(".compass-lock").onclick=()=>{
    cancel();compassLocked=!compassLocked;
    find(".compass-lock").textContent=compassLocked?"Unlock pin":"Lock pin";
    find(".compass-lock").setAttribute("aria-pressed",String(compassLocked));redraw();
  };
  find(".compass-place").onclick=()=>{cancel();guide=null;redraw();status("Tap the page to place the compass pin.");};
  find(".compass-tip").onchange=()=>{cancel();redraw();};
  find(".ink-color").addEventListener("input",redraw);
  for(const [selector,sweep] of [[".guide-circle",Math.PI*2],[".guide-semicircle",Math.PI]]){
    find(selector).onclick=()=>{
      if(!source||!guide||tool!=="compass"||!allowedTools.compass)return;
      edit([...marks,compassMark(guide,compassAngle,sweep)]);
    };
  }
  find(".guide-right-angle").onclick=()=>{
    if(!source||tool!=="protractor"||!allowedTools.protractor)return;
    if(!guide){status("Place the protractor before adding a right-angle marker.");return;}
    const angle=rotation(),size=18;
    const a=polar(guide,size,angle);
    const b=polar(guide,size,angle-Math.PI/2);
    const corner=polar(a,size,angle-Math.PI/2);
    if([a,b,corner].some(point=>point.x<0||point.x>1000||point.y<0||point.y>visibleHeight())){
      status("Move the protractor inward to fit the right-angle marker.");
      return;
    }
    const segments=[[a,corner],[corner,b]].map(points=>({...baseMark("line",points),arrows:"none",pattern:"Solid"}));
    edit([...marks,...segments]);
  };
  find(".guide-radius").oninput=find(".guide-rotation").oninput=redraw;
  find(".ruler-reset-rotation").onclick=()=>{
    if(tool!=="ruler"||!allowedTools.ruler||gesture)return;
    find(".guide-rotation").value=0;
    redraw();
    onPreview();
  };
  for(const turn of find(".protractor-quarter-turns").querySelectorAll("button")){
    turn.onclick=()=>{
      if(tool!=="protractor"||!allowedTools.protractor)return;
      const input=find(".guide-rotation");
      const next=(Number(input.value)||0)+Number(turn.dataset.turn);
      input.value=((next%360)+360)%360;
      redraw();
    };
  }
  find(".board-in").onclick=()=>{layout(zoom*1.3,{x:viewport.clientWidth/2,y:viewport.clientHeight/2});changed();};
  find(".board-out").onclick=()=>{layout(zoom/1.3,{x:viewport.clientWidth/2,y:viewport.clientHeight/2});changed();};
  find(".board-fit").onclick=()=>{fit();changed();};find(".board-width").onclick=()=>{fit("width");changed();};
  if(!readOnly){
    const fitButton=find(".board-fit");
    viewport.setAttribute("aria-keyshortcuts","Home [ ]");
    fitButton.setAttribute("aria-keyshortcuts","Home");
    viewport.addEventListener("keydown",event=>{
      if(event.target!==viewport||event.defaultPrevented||event.key!=="Home"||
        event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||event.isComposing||!source||gesture)return;
      event.preventDefault();
      if(!event.repeat)fitButton.click();
    });
  }
  const scratchToggle=find(".board-scratch"),goToScratch=find(".board-go-scratch");
  const scratchPaper=find(".board-scratch-paper");
  const scratchSummary=find(".board-scratch-options summary");
  scratchPaper.onchange=()=>{onScratchPaperChange(scratchPaper.value);renderedTile=null;void render();changed();};
  let returnToSlideTop=null;
  function syncScratchNavigation(){
    goToScratch.hidden=scratchPaper.parentElement.hidden=teacher||readOnly||!source||!scratchToggle.checked;
    goToScratch.textContent=returnToSlideTop===null?"Go to scratch":"Back to slide";
    scratchSummary.textContent=scratchToggle.checked?"Scratch on":"Scratch";
  }
  scratchToggle.onchange=()=>{
    returnToSlideTop=null;
    syncScratchNavigation();layout();changed();
  };
  goToScratch.onclick=()=>{
    if(!source||!scratchToggle.checked)return;
    if(returnToSlideTop===null){
      returnToSlideTop=Math.min(viewport.scrollTop/scale,originalHeight);
      viewport.scrollTop=originalHeight*scale;
    }else{
      viewport.scrollTop=returnToSlideTop*scale;
      returnToSlideTop=null;
    }
    syncScratchNavigation();
    scheduleRender();
  };
  window.addEventListener("keydown",event=>{if(event.key==="Escape"&&(gesture?.zoomBox||selectionCallback||pendingSnippet)){event.preventDefault();selectionCallback=null;pendingSnippet=null;cancel();}});
  viewport.onscroll=()=>{scheduleRender();notifyViewport();};
  viewport.addEventListener("wheel",event=>{
    if(!event.ctrlKey||readOnly)return;
    event.preventDefault();const rect=viewport.getBoundingClientRect();
    layout(zoom*Math.exp(-event.deltaY*.002),{x:event.clientX-rect.left,y:event.clientY-rect.top});changed();
  },{passive:false});
  let observedWidth=-1,observedHeight=-1;
  new ResizeObserver(()=>{
    // Zoom can add scrollbars, triggering a resize notification without a
    // changed window. Never interpret that notification as a request to fit.
    const bounds=viewport.getBoundingClientRect();
    if(Math.abs(bounds.width-observedWidth)<.5&&Math.abs(bounds.height-observedHeight)<.5)return;
    observedWidth=bounds.width;observedHeight=bounds.height;
    if(source){if(autoFitOnResize)fit();else layout();}
  }).observe(viewport);
  let timerStart=null,timerElapsed=0;
  const target=()=>clamp(Number(find(".timer-minutes").value)||5,.1,180)*60000;
  const clock=()=>{
    let elapsed=timerElapsed+(timerStart===null?0:performance.now()-timerStart);
    const down=find(".timer-mode").value==="Countdown";
    if(down&&elapsed>=target()){elapsed=target();timerElapsed=elapsed;timerStart=null;}
    const remaining=down?Math.ceil((target()-elapsed)/1000):Math.floor(elapsed/1000);
    find(".timer-readout").textContent=formatTimerSeconds(remaining,{elapsed:!down});
    find(".timer-start").textContent=timerStart===null?"Start":"Pause";
  };
  find(".board-timer-toggle").hidden=classTimer;
  find(".board-timer-toggle").onclick=()=>find(".board-timer").hidden=!find(".board-timer").hidden;
  find(".timer-start").onclick=()=>{if(timerStart===null){if(find(".timer-mode").value==="Countdown"&&timerElapsed>=target())timerElapsed=0;timerStart=performance.now();}else{timerElapsed+=performance.now()-timerStart;timerStart=null;}clock();};
  find(".timer-reset").onclick=find(".timer-minutes").onchange=()=>{timerElapsed=0;timerStart=null;clock();};
  find(".timer-mode").onchange=()=>{find(".timer-minutes-label").hidden=find(".timer-mode").value==="Stopwatch";timerElapsed=0;timerStart=null;clock();};
  if(!classTimer)setInterval(clock,200);
  async function setSource(next,initial=[],view={}){
    finishWidthAdjustment();touchNavigation.reset();
    const current=++sceneVersion;generation++;renderTask?.cancel();cancel();
    selectionCallback=null;pendingSnippet=null;selectedObjects.clear();source=next;page=next.page||null;guide=null;eraserAt=null;positionEraser();undo=[];redo=[];renderedTile=null;
    originalHeight=page?page.getViewport({scale:1}).height/page.getViewport({scale:1}).width*1000:next.image.naturalHeight/next.image.naturalWidth*1000;
    logicalHeight=originalHeight+Math.max(220,430);
    pageGuides=normalizePageGuides(view.guides);
    guideSpacing=normalizeGuideSpacing(view.guideSpacing);
    guideOffset=view.guideOffset??{x:0,y:0};
    initialRegion=normalizeFrame(view.initialRegion,originalHeight);
    crop=normalizeFrame(view.crop,originalHeight,readOnly?.01:40);
    editingFrame=false;positionFrame();
    marks=Array.isArray(initial)?initial.map(mark=>mark.kind?clone(mark):{
      kind:mark.tool||"pen",points:mark.points.map(([x,y])=>({x:x*1000,y:y*logicalHeight,p:.5})),
      color:mark.color,width:mark.width??(mark.tool==="highlighter"?13:3),opacity:mark.tool==="highlighter"?.31:1,pattern:"Solid",variable:false
    }):[];
    await loadMarkImages(marks);
    if(current!==sceneVersion)return;
    if(view.history){({undo,redo}=view.history);}
    scratchToggle.checked=!teacher&&!!view.scratch;
    const pattern=view.scratchPaper??(view.scratchGrid===true?"grid":"blank");
    scratchPaper.value=!teacher&&["grid","ruled","wide-ruled"].includes(pattern)?pattern:"blank";
    returnToSlideTop=null;
    syncScratchNavigation();
    viewport.scrollTo(0,0);
    await new Promise(resolve=>requestAnimationFrame(resolve));
    if(current!==sceneVersion)return;
    if(view.zoom){
      layout(view.zoom);
      if(view.scroll)viewport.scrollTo(...view.scroll);
    }else if(teacher&&crop)zoomToRegion(crop);else if(initialRegion)zoomToRegion(initialRegion);else fit();
    changed();status("");
  }
  async function snapshot(){
    if(!source)throw new Error("Open a page first.");
    const savedSource=source,savedPage=page,savedMarks=clone(marks),savedHeight=visibleHeight(),savedOriginalHeight=originalHeight;
    const savedScratchPaper=scratchPaper.value;
    const image=document.createElement("canvas");image.width=1600;image.height=Math.ceil(savedHeight*1.6);
    const context=image.getContext("2d");context.fillStyle="#fff";context.fillRect(0,0,image.width,image.height);
    if(savedPage){
      const view=savedPage.getViewport({scale:1600/savedPage.getViewport({scale:1}).width});
      await savedPage.render({canvas:image,viewport:view}).promise;
    }else context.drawImage(savedSource.image,0,0,1600,savedOriginalHeight*1.6);
    context.setTransform(1.6,0,0,1.6,0,0);
    paintScratchPaper(context,savedOriginalHeight,savedHeight,savedScratchPaper);
    for(const mark of savedMarks)paintMark(context,mark);
    return image;
  }
  async function nativePDF(){
    if(!source?.bytes||!page)throw new Error("This slide has no native PDF source.");
    const savedSource=source,savedPage=page,savedMarks=clone(marks);
    const input=await PDFLib.PDFDocument.load(savedSource.bytes,{updateMetadata:false}),output=await PDFLib.PDFDocument.create();
    const [copy]=await output.copyPages(input,[savedSource.pageNumber-1]);output.addPage(copy);
    const view=savedPage.getViewport({scale:1});
    for(const mark of savedMarks)await saveAnnotation(output,copy,mark,p=>view.convertToPdfPoint(p.x*view.width/1000,p.y*view.width/1000));
    return output.save({updateFieldAppearances:false});
  }
  async function snapshotRegion(region){
    const savedPage=page,savedSource=source,savedMarks=clone(marks);
    const output=document.createElement("canvas");
    const factor=Math.min(4,2400/Math.max(region.width,region.height),Math.sqrt(6_000_000/(region.width*region.height)));
    output.width=Math.ceil(region.width*factor);output.height=Math.ceil(region.height*factor);
    const context=output.getContext("2d");context.fillStyle="#fff";context.fillRect(0,0,output.width,output.height);
    if(savedPage){
      const native=savedPage.getViewport({scale:1});
      await savedPage.render({canvas:output,viewport:savedPage.getViewport({scale:1000*factor/native.width}),transform:[1,0,0,1,-region.x*factor,-region.y*factor]}).promise;
    }else{
      context.setTransform(factor,0,0,factor,-region.x*factor,-region.y*factor);
      context.drawImage(savedSource.image,0,0,1000,originalHeight);
    }
    await loadMarkImages(savedMarks);
    context.setTransform(factor,0,0,factor,-region.x*factor,-region.y*factor);
    for(const mark of savedMarks)paintMark(context,mark);
    return output.toDataURL("image/png");
  }
  return {setSource,fit,restorePenWidth,
    addClassroomControls:(...controls)=>floating?.addMenuControls(...controls),
    focusClassroomTools:()=>floating?.focusLauncher(),
    closeClassroomTools:()=>floating?.closeMenu(),
    setPageGuides:(value,spacing,offset)=>{
      pageGuides=normalizePageGuides(value);
      guideSpacing=normalizeGuideSpacing(spacing);
      guideOffset={x:normalizeGuideOffset(offset?.x),y:normalizeGuideOffset(offset?.y)};
      redraw();
    },
    capturePageView:()=>({zoom,scroll:[viewport.scrollLeft,viewport.scrollTop],marks:clone(marks),history:{undo,redo}}),
    getToolOverlay:()=>guide&&allowedTools[tool]&&instruments.includes(tool)?{tool,center:{...guide},radius:radius(),rotation:rotation(),angle:compassAngle,locked:compassLocked,color:find(".ink-color").value,tip:find(".compass-tip").selectedOptions[0].textContent}:null,
    setToolOverlay:value=>{mirroredGuide=value;redraw();},
    setToolPolicy:value=>{
      allowedTools={...defaultToolPolicy(),...value};floating?.setPolicy(allowedTools);
      updateToolButtons();
      if(!allowedTools[tool]){
        cancel();const fallback=["pen","pan","select","zoom",...toolButtons.map(button=>button.dataset.inkTool)].find(key=>allowedTools[key]);
        if(fallback)choose(fallback);else {settingsRow.hidden=true;find(".geometry-tools").hidden=true;find(".text-tools").hidden=true;}
      }
    },
    zoomBy:factor=>layout(zoom*factor,{x:viewport.clientWidth/2,y:viewport.clientHeight/2}),
    getScratch:()=>scratchToggle.checked,
    toggleScratch:()=>{if(source&&!teacher&&!readOnly)scratchToggle.click();},
    cancelSelection:()=>{selectionCallback=null;cancel();},
    selectRegion:callback=>{cancel();selectionCallback=callback;status("Drag a rectangle around the section to copy. Escape cancels.");},
    placeSnippet:async(image,ratio)=>{if(!source)throw new Error("Open a teacher PDF first.");await loadMarkImages([{kind:"image",image}]);cancel();pendingSnippet={image,ratio};status("Click or drag on your page to place the snippet; drag farther right for a larger copy.");},
    snapshotRegion,fitDefaultView:()=>{if(initialRegion)zoomToRegion(initialRegion);else fit();},snapshot,nativePDF,getMarks:()=>clone(marks),
    setMarks:value=>{marks=clone(value);void loadMarkImages(marks).then(redraw).catch(console.error);redraw();},
    getCrop:()=>clone(crop),getVisibleFrame,isEditingFrame:()=>editingFrame,
    applyDefaultFrame:value=>{if(!source)return;onManualFrame();cancel();crop=normalizeFrame(value,originalHeight);editingFrame=false;positionFrame();positionEraser();cropChanged();if(crop)zoomToRegion(crop);else fit();changed();},
    setManualFrame:value=>{crop=normalizeFrame(value,originalHeight);positionFrame();},
    exitFrameEdit:()=>{editingFrame=false;positionFrame();positionEraser();},
    setCrop:value=>{const next=normalizeFrame(value,originalHeight,readOnly?.01:40);if(JSON.stringify(crop)===JSON.stringify(next))return;crop=next;if(readOnly)fit();else positionFrame();},
    getDisplayMarks:()=>clone(draft&&!draft.guideOnly?[...marks,draft]:marks),
    presentation:()=>source?{bytes:source.bytes,pageNumber:source.pageNumber,image:source.image?.src,marks:clone(marks),height:originalHeight,crop:clone(crop),guides:pageGuides,guideSpacing,guideOffset}:null,
    getSource:()=>source,status,
    getLogicalHeight:()=>logicalHeight,
    legacyMarks:values=>Array.isArray(values)?values.map(mark=>{
      if(mark.kind)return mark;
      return {kind:mark.tool||"pen",points:mark.points.map(([x,y])=>({x:x*1000,y:y*logicalHeight,p:.5})),
        color:mark.color,width:mark.width??(mark.tool==="highlighter"?13:3),opacity:mark.tool==="highlighter"?.31:1,pattern:"Solid",variable:false};
    }):[]};
}
