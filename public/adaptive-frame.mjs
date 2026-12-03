import {arrowPaths,pathPoints} from './marks.mjs';
import {normalizeFrame} from './presentation-frame.mjs';

// Use the raw control-point envelope for freehand strokes: the midpoint
// quadratic renderer stays inside it. Include the stroke width and arrowheads.
export function annotationBounds(mark){
  if(!mark?.points?.length)return null;
  const points=mark.kind==='arc'||mark.kind==='ellipse'?pathPoints(mark):mark.points;
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
  for(const p of [...points,...arrowPaths(mark).flat()]){
    if(!Number.isFinite(p?.x)||!Number.isFinite(p?.y))continue;
    left=Math.min(left,p.x);right=Math.max(right,p.x);top=Math.min(top,p.y);bottom=Math.max(bottom,p.y);
  }
  if(!Number.isFinite(left))return null;
  const pad=Math.max(0,Number(mark.width)||0)/2;
  return {x:left-pad,y:top-pad,width:right-left+2*pad,height:bottom-top+2*pad};
}
const key=frame=>frame?`${frame.x},${frame.y},${frame.width},${frame.height}`:'full';
const copy=frame=>frame?{...frame}:null;
function boundsOf(marks){
  return marks.flatMap(mark=>{
    const box=annotationBounds(mark);
    return box?[{box,key:mark.kind+':'+key(box)}]:[];
  });
}
function counts(entries){const result=new Map();for(const entry of entries)result.set(entry.key,(result.get(entry.key)||0)+1);return result;}

// A null crop is already the entire page. Add breathing room only to edges
// that newly drawn ink actually crosses; never shift an opposite edge inward.
export function expandForAnnotation(frame,box,height,padding=12){
  if(!frame||!box||!Number.isFinite(height)||height<=0)return frame;
  const right=frame.x+frame.width,bottom=frame.y+frame.height;
  const bx=box.x+box.width,by=box.y+box.height;
  if(bx<0||box.x>1000||by<0||box.y>height)return frame;
  if(box.x>=frame.x&&box.y>=frame.y&&bx<=right&&by<=bottom)return frame;
  const left=Math.max(0,box.x<frame.x?box.x-padding:frame.x);
  const top=Math.max(0,box.y<frame.y?box.y-padding:frame.y);
  const r=Math.min(1000,bx>right?bx+padding:right);
  const b=Math.min(height,by>bottom?by+padding:bottom);
  return normalizeFrame({x:left,y:top,width:r-left,height:b-top},height,.01);
}

// Independent of the teacher viewport and the saved manual frame. Existing
// annotations on a newly presented page do not force an immediate zoom-out.
export function createAdaptiveFraming(){
  let baseKey=null,crop=null,previous=new Map();
  function reset(base,marks=[]){baseKey=key(base);crop=copy(base);previous=counts(boundsOf(marks));return copy(crop);}
  function update(base,marks,height,{enabled=true}={}){
    if(baseKey!==key(base)||!enabled)return reset(base,marks);
    const entries=boundsOf(marks),remaining=new Map(previous);
    for(const entry of entries){
      const n=remaining.get(entry.key)||0;
      if(n){remaining.set(entry.key,n-1);continue;}
      crop=expandForAnnotation(crop,entry.box,height);
    }
    previous=counts(entries);
    return copy(crop);
  }
  return {reset,update};
}
