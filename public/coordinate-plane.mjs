export const planeDefaults = Object.freeze({xSpacing:24,ySpacing:24,xStep:1,yStep:1,grid:true,labels:true,snapDivisions:1});

export function validCoordinatePlane(mark){
  const [origin,min,max]=mark.points;
  return mark.points.length===3&&min.x<origin.x&&min.y<origin.y&&max.x>origin.x&&max.y>origin.y&&
    mark.plane&&['xSpacing','ySpacing','xStep','yStep'].every(key=>Number.isFinite(mark.plane[key])&&mark.plane[key]>0&&mark.plane[key]<=10000)&&
    (mark.plane.labelScale===undefined||Number.isFinite(mark.plane.labelScale)&&mark.plane.labelScale>=.1&&mark.plane.labelScale<=10)&&
    (mark.plane.snapDivisions===undefined||[1,2,4].includes(mark.plane.snapDivisions))&&
    typeof mark.plane.grid==='boolean'&&typeof mark.plane.labels==='boolean'&&/^#[0-9a-f]{6}$/i.test(mark.color);
}

export function nearestPlaneLattice(at,{points:[origin,min,max],plane}){
  if(at.x<min.x||at.x>max.x||at.y<min.y||at.y>max.y)return null;
  const divisions=plane.snapDivisions??planeDefaults.snapDivisions;
  const nearest=(axis,spacing)=>{
    const step=spacing/divisions,offset=origin[axis];
    const first=Math.ceil((min[axis]-offset)/step),last=Math.floor((max[axis]-offset)/step);
    const index=Math.max(first,Math.min(last,Math.round((at[axis]-offset)/step)));
    return offset+index*step;
  };
  return {x:nearest('x',plane.xSpacing),y:nearest('y',plane.ySpacing)};
}

export function planeHandles({points:[origin,min,max]}){
  return [
    {x:min.x,y:origin.y,point:1,axis:'x',sign:-1},
    {x:max.x,y:origin.y,point:2,axis:'x',sign:1},
    {x:origin.x,y:min.y,point:1,axis:'y',sign:-1},
    {x:origin.x,y:max.y,point:2,axis:'y',sign:1}
  ];
}

export function resizePlane(mark,handle,delta){
  const {point,axis,sign}=handle, origin=mark.points[0][axis];
  const points=mark.points.map(p=>({...p}));
  const minimum=Math.min(12,Math.abs(points[point][axis]-origin));
  points[point][axis]=origin+sign*Math.max(minimum,sign*(points[point][axis]+delta-origin));
  return {...mark,points};
}

export function planeBounds({points:[,min,max],plane}){
  const margin=48*(plane.labelScale??1);
  return {x:min.x-margin,y:min.y-margin,width:max.x-min.x+2*margin,height:max.y-min.y+2*margin};
}

export function paintCoordinatePlane(ctx,mark){
  const [origin,min,max]=mark.points,{xSpacing,ySpacing,xStep,yStep,grid,labels,labelScale=1}=mark.plane;
  ctx.save();
  ctx.strokeStyle=ctx.fillStyle=mark.color;
  ctx.lineCap='round';ctx.lineJoin='round';
  ctx.font=`${10*labelScale}px system-ui`;
  const ticks=(axis,spacing,step)=>{
    const horizontal=axis==='x',cross=horizontal?'y':'x';
    const first=Math.ceil((min[axis]-origin[axis]+6*labelScale)/spacing);
    const last=Math.floor((max[axis]-origin[axis]-6*labelScale)/spacing);
    // Keep very dense or very large planes readable and cheap to render.
    const stride=Math.max(1,Math.ceil(12*labelScale/spacing),Math.ceil((last-first)/160));
    for(let i=Math.ceil(first/stride)*stride;i<=last;i+=stride){
      if(!i)continue;
      const position=origin[axis]+i*spacing,baseline=origin[cross];
      const line=(a,b)=>{
        ctx.beginPath();
        if(horizontal){ctx.moveTo(position,a);ctx.lineTo(position,b);}
        else {ctx.moveTo(a,position);ctx.lineTo(b,position);}
        ctx.stroke();
      };
      if(grid){ctx.globalAlpha=mark.opacity*.18;ctx.lineWidth=.7;line(min[cross],max[cross]);}
      ctx.globalAlpha=mark.opacity;ctx.lineWidth=1;line(baseline-3*labelScale,baseline+3*labelScale);
      if(labels&&(horizontal?i%(stride*Math.ceil(24*labelScale/(spacing*stride)))===0:true)){
        const value=Number(((horizontal?i:-i)*step).toPrecision(6));
        ctx.textAlign=horizontal?'center':'right';ctx.textBaseline=horizontal?'top':'middle';
        ctx.fillText(String(value),horizontal?position:baseline-6*labelScale,horizontal?baseline+6*labelScale:position,38*labelScale);
      }
    }
  };
  ticks('x',xSpacing,xStep);ticks('y',ySpacing,yStep);
  ctx.globalAlpha=mark.opacity;ctx.lineWidth=mark.width;
  ctx.beginPath();
  for(const handle of planeHandles(mark)){
    const {axis,sign,x,y}=handle;
    const size=Math.min(6*labelScale,Math.abs(handle[axis]-origin[axis])*.4);
    const dx=axis==='x'?sign*size:0,dy=axis==='y'?sign*size:0;
    ctx.moveTo(origin.x,origin.y);ctx.lineTo(x,y);
    ctx.moveTo(x-dx+dy*.55,y-dy-dx*.55);ctx.lineTo(x,y);ctx.lineTo(x-dx-dy*.55,y-dy+dx*.55);
  }
  ctx.stroke();
  if(labels){ctx.textAlign='right';ctx.textBaseline='top';ctx.fillText('0',origin.x-5*labelScale,origin.y+5*labelScale);}
  ctx.restore();
}

export function rasterCoordinatePlane(mark){
  const {x,y,width,height}=planeBounds(mark),canvas=document.createElement('canvas');
  const scale=Math.min(3,4096/Math.max(width,height));
  canvas.width=Math.ceil(width*scale);canvas.height=Math.ceil(height*scale);
  const ctx=canvas.getContext('2d');
  ctx.setTransform(scale,0,0,scale,-x*scale,-y*scale);
  paintCoordinatePlane(ctx,mark);
  return {image:canvas.toDataURL('image/png'),points:[{x,y},{x:x+canvas.width/scale,y:y+canvas.height/scale}]};
}
