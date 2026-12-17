export const normalizePageGuides=value=>["grid","ruled","grid-strong","ruled-strong"].includes(value)?value:"none";

export const defaultGuideSpacing=0.7;
export function normalizeGuideSpacing(value){
  return Number.isFinite(value)?Math.round(Math.max(.5,Math.min(20,value))*10)/10:defaultGuideSpacing;
}

export function paintPageGuides(context,pattern,height,bounds,scale,spacing){
  if(pattern==="none")return;
  const step=normalizeGuideSpacing(spacing)*10;
  const left=Math.max(0,bounds.x),right=Math.min(1000,bounds.x+bounds.width);
  const top=Math.max(0,bounds.y),bottom=Math.min(height,bounds.y+bounds.height);
  if(right<=left||bottom<=top)return;
  context.save();
  context.strokeStyle=pattern.endsWith("-strong")?"rgba(46,111,175,.58)":"rgba(68,145,208,.30)";
  context.lineWidth=Math.min(2,.9/scale);
  context.beginPath();
  for(let y=Math.max(step,Math.ceil(top/step)*step);y<bottom;y+=step){
    context.moveTo(left,y);context.lineTo(right,y);
  }
  if(pattern.startsWith("grid")){
    for(let x=Math.max(step,Math.ceil(left/step)*step);x<right;x+=step){
      context.moveTo(x,top);context.lineTo(x,bottom);
    }
  }
  context.stroke();
  context.restore();
}
