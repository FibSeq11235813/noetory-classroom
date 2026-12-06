const clamp=(value,min,max)=>Math.min(max,Math.max(min,value));
export function normalizeFrame(value,height,minSize=40){
  if(!value || ![value.x,value.y,value.width,value.height].every(Number.isFinite))return null;
  const width=clamp(value.width,Math.min(minSize,1000),1000);
  const frameHeight=clamp(value.height,Math.min(minSize,height),height);
  return {x:clamp(value.x,0,1000-width),y:clamp(value.y,0,height-frameHeight),width,height:frameHeight};
}
export function adjustFrame(frame,action,dx,dy,height){
  const start=normalizeFrame(frame,height);
  if(!start)return null;
  if(action==="move")return {...start,x:clamp(start.x+dx,0,1000-start.width),y:clamp(start.y+dy,0,height-start.height)};
  let left=start.x,top=start.y,right=left+start.width,bottom=top+start.height;
  if(action.includes("w"))left=clamp(left+dx,0,right-Math.min(40,right));
  if(action.includes("e"))right=clamp(right+dx,left+40,1000);
  if(action.includes("n"))top=clamp(top+dy,0,bottom-Math.min(40,bottom));
  if(action.includes("s"))bottom=clamp(bottom+dy,top+Math.min(40,height),height);
  return normalizeFrame({x:left,y:top,width:right-left,height:bottom-top},height);
}

// Carry one PDF-wide frame across pages, including pages with different heights.
export function frameForPage(saved,height){
  if(!saved?.crop)return null;
  const ratio=Number.isFinite(saved.height)&&saved.height>0?height/saved.height:1;
  return normalizeFrame({...saved.crop,y:saved.crop.y*ratio,height:saved.crop.height*ratio},height);
}

// Tyler's 24 × 12 inch template: the small slide panel at the upper left.
export function standardSlideFrame(width,height){
  if(Math.abs(width-1728)>17.28||Math.abs(height-864)>8.64)return null;
  // Measured from the preferred teaching region shown in the Dec. 3 screenshot.
  return {x:65,y:4,width:305,height:158};
}

// The intersection of the teacher's actual viewport and page, in PDF coordinates.
// Use rectangles rather than scroll offsets to handle padding, scrollbars and centering.
export function visiblePageFrame(page,viewport,height){
  if(!page||!viewport||!Number.isFinite(height)||height<=0||page.width<=0||page.height<=0)return null;
  const left=Math.max(page.left,viewport.left),top=Math.max(page.top,viewport.top);
  const right=Math.min(page.left+page.width,viewport.left+viewport.width),bottom=Math.min(page.top+page.height,viewport.top+viewport.height);
  if(right<=left||bottom<=top)return null;
  const round=value=>Math.round(value*100)/100;
  return normalizeFrame({x:round((left-page.left)*1000/page.width),y:round((top-page.top)*height/page.height),width:round((right-left)*1000/page.width),height:round((bottom-top)*height/page.height)},height,.01);
}

// A saved default is relative to page height, like the PDF-specific frame.
// An explicit null crop means full page; otherwise use the built-in starting region until a preference is saved.
export function preferredSlideFrame(saved,width,height){
  const logicalHeight=height/width*1000;
  if(saved && Number.isFinite(saved.height) && saved.height>0){
    if(saved.crop===null)return null;
    const preferred=frameForPage(saved,logicalHeight);
    if(preferred)return preferred;
  }
  return standardSlideFrame(width,height);
}
