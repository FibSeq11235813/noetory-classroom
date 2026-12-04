// Read-only, scrollable live-board viewport. The teacher's camera is independent
// of the student's camera, and incoming frames never replace the viewport DOM.
export function createLiveViewport({viewport,canvas,zoomIn,zoomOut,fitPage,fitWidth,output,render}){
  const PAD=12,MAX_ZOOM=12,MIN_ZOOM=.5,MAX_PIXELS=12_000_000;
  let board=null,key=null,ratio=.56,zoom=1,mode='page',cssWidth=0;
  let generation=0,dirty=false,busy=false,opened=false,renderTimer=0;
  const pointers=new Map();let gesture=null;
  let snip=null,selection=null,deferred=null,shown=false;
  const outline=document.createElement('div');
  outline.className='live-snip-outline';outline.hidden=true;viewport.append(outline);
  function clearSnip(){
    snip=null;selection=null;outline.hidden=true;canvas.classList.remove('is-snipping');
    if(deferred){const [next,id]=deferred;deferred=null;update(next,id);}
    if(opened&&dirty&&!renderTimer)void paint();
  }
  function snipPoint(e){
    const rect=viewport.getBoundingClientRect();
    return anchorAt(clamp(e.clientX,rect.left,rect.left+viewport.clientWidth),clamp(e.clientY,rect.top,rect.top+viewport.clientHeight));
  }
  function snipBounds(to){
    const {from}=selection;
    const left=clamp(Math.min(from.u,to.u),0,1),top=clamp(Math.min(from.v,to.v),0,1);
    return {left,top,right:clamp(Math.max(from.u,to.u),0,1),bottom:clamp(Math.max(from.v,to.v),0,1)};
  }
  function showSnip(to){
    const box=snipBounds(to),rect=canvas.getBoundingClientRect();
    outline.hidden=false;
    outline.style.left=rect.left+box.left*rect.width+'px';
    outline.style.top=rect.top+box.top*rect.height+'px';
    outline.style.width=(box.right-box.left)*rect.width+'px';
    outline.style.height=(box.bottom-box.top)*rect.height+'px';
  }
  function finishSnip(e){
    const box=snipBounds(snipPoint(e)),rect=canvas.getBoundingClientRect();
    const width=box.right-box.left,height=box.bottom-box.top,callback=snip;
    let image=null,ratio=0;
    if(width*rect.width>=4&&height*rect.height>=4){
      const output=document.createElement('canvas');
      const sw=width*canvas.width,sh=height*canvas.height;
      output.width=Math.max(1,Math.round(sw));output.height=Math.max(1,Math.round(sh));
      output.getContext('2d').drawImage(canvas,box.left*canvas.width,box.top*canvas.height,sw,sh,0,0,output.width,output.height);
      image=output.toDataURL('image/png');ratio=sw/sh;
    }
    clearSnip();callback(image,ratio);
  }
  const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
  function baseWidth(){
    const w=Math.max(1,viewport.clientWidth-2*PAD),h=Math.max(1,viewport.clientHeight-2*PAD);
    return mode==='width'?w:Math.min(w,h/ratio);
  }
  function anchorAt(x,y){
    const rect=canvas.getBoundingClientRect();
    return {u:rect.width?(x-rect.left)/rect.width:.5,v:rect.height?(y-rect.top)/rect.height:.5,x,y};
  }
  function center(){const r=viewport.getBoundingClientRect();return anchorAt(r.left+viewport.clientWidth/2,r.top+viewport.clientHeight/2);}
  function position(a){
    if(!a)return;const rect=canvas.getBoundingClientRect();
    viewport.scrollLeft+=rect.left+a.u*rect.width-a.x;
    viewport.scrollTop+=rect.top+a.v*rect.height-a.y;
  }
  function layout(anchor){
    if(!opened)return;
    cssWidth=Math.max(1,baseWidth()*zoom);
    canvas.style.width=cssWidth+'px';canvas.style.height=cssWidth*ratio+'px';
    position(anchor);
    output.textContent=`${Math.round(zoom*100)}%`;
    zoomIn.disabled=zoom>=MAX_ZOOM;zoomOut.disabled=zoom<=MIN_ZOOM;
  }
  function renderSoon(delay=0){
    dirty=true;generation++;clearTimeout(renderTimer);
    renderTimer=setTimeout(()=>{renderTimer=0;void paint();},delay);
  }
  async function paint(){
    if(!opened||busy||!dirty||selection)return;
    dirty=false;busy=true;const version=generation,current=board;
    const desired=Math.max(900,Math.ceil(cssWidth*Math.min(2,window.devicePixelRatio||1)));
    const width=Math.max(180,Math.floor(Math.min(desired,4096,4096/ratio,Math.sqrt(MAX_PIXELS/ratio))));
    const frame=document.createElement('canvas');
    try{
      await render(frame,current,width);
      if(opened&&selection)dirty=true;
      if(opened&&!selection&&version===generation){
        if(frame.width&&frame.height){
          const nextRatio=frame.height/frame.width;
          if(Math.abs(nextRatio-ratio)>.002){const a=center();ratio=nextRatio;layout(zoom===1?null:a);}
          // Atomic replacement of the bitmap only: no scrolling or zoom reset.
          if(canvas.width!==frame.width)canvas.width=frame.width;
          if(canvas.height!==frame.height)canvas.height=frame.height;
          const ctx=canvas.getContext('2d');ctx.clearRect(0,0,canvas.width,canvas.height);ctx.drawImage(frame,0,0);shown=!!current;
        }
      }
    }catch(error){console.warn('Live preview render failed',error);}
    finally{busy=false;if(dirty&&!renderTimer&&opened)void paint();}
  }
  function changeZoom(value,a=center()){
    if(selection)return;
    const next=clamp(value,MIN_ZOOM,MAX_ZOOM);if(next===zoom){position(a);return;}
    zoom=next;layout(a);renderSoon(70);
  }
  function fit(nextMode='page'){
    if(selection)return;
    mode=nextMode;zoom=1;layout();viewport.scrollLeft=0;viewport.scrollTop=0;renderSoon();
  }
  function update(next,id){
    const nextKey=`${id}:${next?.slide??'none'}:${next?.view??'none'}`;
    if(nextKey===key&&next===board)return;
    if(selection){deferred=[next,id];return;}
    const changed=nextKey!==key,a=opened&&cssWidth?center():null,oldRatio=ratio;
    board=next;key=nextKey;
    if(next?.view==='slide'&&next.sourceHeight){ratio=(next.scratch?next.logicalHeight:next.sourceHeight)/1000;}
    if(changed){
      shown=false;
      ratio=next?.view==='slide'&&next.sourceHeight?ratio:.56;
      const ctx=canvas.getContext('2d');ctx.clearRect(0,0,canvas.width,canvas.height);
      fit('page');
    }else {if(Math.abs(oldRatio-ratio)>.002)layout(a);renderSoon();}
  }
  function open(next,id){opened=true;key=null;board=null;update(next,id);}
  function close(){opened=false;shown=false;deferred=null;clearSnip();generation++;dirty=false;clearTimeout(renderTimer);renderTimer=0;key=null;board=null;pointers.clear();gesture=null;}
  zoomIn.addEventListener('click',()=>changeZoom(zoom*1.3));
  zoomOut.addEventListener('click',()=>changeZoom(zoom/1.3));
  fitPage.addEventListener('click',()=>fit('page'));
  fitWidth.addEventListener('click',()=>fit('width'));
  viewport.addEventListener('wheel',e=>{
    if(selection){e.preventDefault();return;}
    if(!e.ctrlKey&&!e.metaKey)return; e.preventDefault();
    const factor=Math.exp(-clamp(e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?viewport.clientHeight:1),-240,240)*.004);
    changeZoom(zoom*factor,anchorAt(e.clientX,e.clientY));
  },{passive:false});
  viewport.addEventListener('keydown',e=>{
    if(e.key==='+'||e.key==='='){e.preventDefault();changeZoom(zoom*1.3);}
    if(e.key==='-'){e.preventDefault();changeZoom(zoom/1.3);}
    if(e.key==='0'){e.preventDefault();fit('page');}
  });
  function pair(){const [a,b]=[...pointers.values()];return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))};}
  function startGesture(){
    if(pointers.size>=2){const p=pair();gesture={type:'pinch',zoom,d:p.d,anchor:anchorAt(p.x,p.y)};}
    else if(pointers.size===1){const p=[...pointers.values()][0];gesture={type:'pan',x:p.x,y:p.y,left:viewport.scrollLeft,top:viewport.scrollTop};}
    else gesture=null;
    canvas.classList.toggle('is-panning',!!gesture);
  }
  canvas.addEventListener('pointerdown',e=>{
    if(e.pointerType!=='touch'&&e.button!==0&&e.button!==1)return;
    if(snip){
      if(selection||!shown)return;
      e.preventDefault();selection={id:e.pointerId,from:snipPoint(e)};
      canvas.setPointerCapture(e.pointerId);showSnip(selection.from);return;
    }
    e.preventDefault();pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});canvas.setPointerCapture(e.pointerId);startGesture();
  });
  canvas.addEventListener('pointermove',e=>{
    if(selection?.id===e.pointerId){showSnip(snipPoint(e));return;}
    if(!pointers.has(e.pointerId))return;
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(gesture?.type==='pinch'&&pointers.size>=2){const p=pair();changeZoom(gesture.zoom*p.d/gesture.d,{...gesture.anchor,x:p.x,y:p.y});}
    else if(gesture?.type==='pan'){viewport.scrollLeft=gesture.left+gesture.x-e.clientX;viewport.scrollTop=gesture.top+gesture.y-e.clientY;}
  });
  function release(e){
    if(selection?.id===e.pointerId){
      if(e.type==="pointerup")finishSnip(e);
      else {const callback=snip;clearSnip();callback(null,0);}
      return;
    }
    if(pointers.delete(e.pointerId))startGesture();
  }
  for(const event of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(event,release);
  const resize=new ResizeObserver(()=>{if(opened&&!selection){const a=center();layout(zoom===1?null:a);renderSoon(80);}});resize.observe(viewport);
  return {open,update,close,cancelSnip:clearSnip,
    selectRegion:callback=>{
      if(!opened||!shown)return false;
      snip=callback;canvas.classList.add('is-snipping');return true;
    }};
}
