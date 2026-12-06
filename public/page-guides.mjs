export const normalizePageGuides=value=>value==="grid"||value==="ruled"?value:"none";

export function paintPageGuides(context,pattern,height,bounds,scale){
  if(pattern==="none")return;
  const step=25;
  const left=Math.max(0,bounds.x),right=Math.min(1000,bounds.x+bounds.width);
  const top=Math.max(0,bounds.y),bottom=Math.min(height,bounds.y+bounds.height);
  if(right<=left||bottom<=top)return;
  context.save();
  context.strokeStyle="rgba(68,145,208,.30)";
  context.lineWidth=Math.min(2,.9/scale);
  context.beginPath();
  for(let y=Math.max(step,Math.ceil(top/step)*step);y<bottom;y+=step){
    context.moveTo(left,y);context.lineTo(right,y);
  }
  if(pattern==="grid"){
    for(let x=Math.max(step,Math.ceil(left/step)*step);x<right;x+=step){
      context.moveTo(x,top);context.lineTo(x,bottom);
    }
  }
  context.stroke();
  context.restore();
}
