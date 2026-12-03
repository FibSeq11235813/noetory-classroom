// Text boxes retain their content and font size; the box width controls wrapping.
const padding=3;
export function wrapText(value,available,measure){
 const lines=[];
 for(const paragraph of String(value).slice(0,3000).split(/\r?\n/)){
  if(!paragraph.trim()){lines.push('');continue;}
  let line='';
  for(const word of paragraph.trim().split(/\s+/)){
   if(line&&measure(line+' '+word)<=available){line+=' '+word;continue;}
   if(line){lines.push(line);line='';}
   for(const char of word){if(line&&measure(line+char)>available){lines.push(line);line='';}line+=char;}
  }
  lines.push(line);
 }
 return lines;
}
function fontSize(size){return Math.max(6,Math.min(100,Number(size)||24));}
export function textLayout(ctx,value,{size=24,boxWidth}={}){
 size=fontSize(size);ctx.save();ctx.font=`${size}px system-ui, sans-serif`;
 const measure=line=>ctx.measureText(line).width;
 const natural=Math.max(12,...String(value).slice(0,3000).split(/\r?\n/).map(measure))+padding*2;
 const width=Math.max(size+padding*2,Number.isFinite(boxWidth)?boxWidth:natural);
 const lines=wrapText(value,width-padding*2,measure);ctx.restore();
 return {lines,size,width,height:size*1.28*lines.length+padding*2};
}
export function paintText(ctx,value,{size=24,color='#174a87',align='left',boxWidth,x=0,y=0}={}){
 const layout=textLayout(ctx,value,{size,boxWidth});ctx.save();ctx.font=`${layout.size}px system-ui, sans-serif`;ctx.fillStyle=color;ctx.textBaseline='top';ctx.textAlign=align==='center'?'center':align==='right'?'right':'left';
 const left=x+(align==='center'?layout.width/2:align==='right'?layout.width-padding:padding);
 layout.lines.forEach((line,i)=>ctx.fillText(line,left,y+padding+i*layout.size*1.28));ctx.restore();return layout;
}
export function textImage(value,opts={}){
 const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d'),layout=textLayout(ctx,value,opts),{width,height}=layout;
 const factor=Math.min(4,4096/Math.max(width,height));canvas.width=Math.ceil(width*factor);canvas.height=Math.ceil(height*factor);
 ctx.scale(factor,factor);paintText(ctx,value,{...opts,boxWidth:width});return {image:canvas.toDataURL('image/png'),width,height,ratio:width/height};
}
export function resizeTextBox(ctx,mark,requestedWidth,{fromLeft=false}={}){
 const [a,b]=mark.points,layout=textLayout(ctx,mark.text,{size:mark.fontSize,boxWidth:requestedWidth});
 const x=fromLeft?b.x-layout.width:a.x;
 return {...mark,points:[{x,y:a.y},{x:x+layout.width,y:a.y+layout.height}]};
}
