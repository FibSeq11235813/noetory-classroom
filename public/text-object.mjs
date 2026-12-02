export function textImage(value,{size=24,color='#174a87',align='left'}={}){
 const lines=String(value).slice(0,3000).split(/\r?\n/).slice(0,100);size=Math.max(6,Math.min(100,Number(size)||24));
 const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d'),font=`${size}px system-ui, sans-serif`;ctx.font=font;
 const padding=3,leading=size*1.28,width=Math.max(12,...lines.map(line=>ctx.measureText(line).width))+padding*2,height=leading*lines.length+padding*2;
 // Limit large raster objects, while retaining sharp edges on typical classroom text.
 const factor=Math.min(4,4096/Math.max(width,height));canvas.width=Math.ceil(width*factor);canvas.height=Math.ceil(height*factor);
 ctx.scale(factor,factor);ctx.font=font;ctx.fillStyle=color;ctx.textBaseline='top';ctx.textAlign=align==='center'?'center':align==='right'?'right':'left';
 const x=align==='center'?width/2:align==='right'?width-padding:padding;
 lines.forEach((line,i)=>ctx.fillText(line,x,padding+i*leading));return {image:canvas.toDataURL('image/png'),width,height,ratio:width/height};
}
