import {compileExpression} from "./expressions.mjs";

export function compileGraphEquation(expression){
  const sides=expression.split("=");
  if(sides.length>2)throw new Error("Enter a single equation.");
  if(sides.length===2 && (!/^\s*[xy]\s*$/i.test(sides[0]) || /\by\b/i.test(sides[1]))){
    const left=compileExpression(sides[0],{linear:true});
    const right=compileExpression(sides[1],{linear:true});
    const [a,b,c]=left.map((value,index)=>value-right[index]);
    if(![a,b,c].every(Number.isFinite)||(!a&&!b))throw new Error("The equation must describe one line.");
    const vertical=b===0;
    return {vertical,fn:{variables:[],evaluate:vertical?()=>-c/a:x=>(-a*x-c)/b}};
  }
  const vertical=/^\s*x\s*=\s*/i.exec(expression);
  const rhs=vertical?expression.slice(vertical[0].length):expression;
  const fn=compileExpression(rhs);
  if(vertical&&fn.usesX)throw new Error("Use a constant or parameter after x =.");
  return {fn,vertical:!!vertical};
}

export function nearestGraphIntersection(equations,at,units,radius){
  let best=null,bestDistance=radius;
  const consider=(x,y)=>{
    const distance=Math.hypot(x-at.x,y-at.y)*units;
    if(distance<=bestDistance){best={x,y};bestDistance=distance;}
  };
  const left=at.x-radius/units,step=radius/units/12;
  const xs=Array.from({length:25},(_,i)=>left+i*step);
  const rows=equations.map(row=>row.evaluate?{...row,samples:xs.map(row.evaluate)}:row);
  const epsilon=1e-4/units;
  for(let i=0;i<rows.length;i++)for(let j=i+1;j<rows.length;j++){
    const a=rows[i],b=rows[j];
    if(!a.evaluate||!b.evaluate){
      const vertical=a.evaluate?b:a,curve=a.evaluate?a:b;
      if(curve.evaluate&&Math.abs(vertical.x-at.x)*units<=radius)consider(vertical.x,curve.evaluate(vertical.x));
      continue;
    }
    const delta=x=>a.evaluate(x)-b.evaluate(x);
    const differences=a.samples.map((y,k)=>y-b.samples[k]);
    if(!differences.some(value=>Number.isFinite(value)&&Math.abs(value)>epsilon))continue;
    for(let k=1;k<xs.length;k++){
      const before=differences[k-1],after=differences[k];
      if(!Number.isFinite(before)||!Number.isFinite(after))continue;
      let lo=xs[k-1],hi=xs[k];
      if(after===0){consider(hi,a.samples[k]);continue;}
      if(before===0){consider(lo,a.samples[k-1]);continue;}
      if(Math.sign(before)!==Math.sign(after)){
        for(let iteration=0;iteration<35;iteration++){
          const mid=(lo+hi)/2,value=delta(mid);
          if(!Number.isFinite(value)){lo=hi=mid;break;}
          if(Math.sign(value)===Math.sign(before))lo=mid;
          else hi=mid;
        }
      }else if(k+1<xs.length&&Math.abs(after)<Math.abs(before)&&Math.abs(after)<Math.abs(differences[k+1])){
        // A touching intersection can be an isolated minimum without a sign change.
        hi=xs[k+1];
        for(let iteration=0;iteration<35;iteration++){
          const l=(2*lo+hi)/3,r=(lo+2*hi)/3;
          if(Math.abs(delta(l))<=Math.abs(delta(r)))hi=r;
          else lo=l;
        }
      }else continue;
      const x=(lo+hi)/2;
      if(Math.abs(delta(x))<=epsilon)consider(x,a.evaluate(x));
    }
  }
  return best;
}

export function paintIntersection(ctx,position,value,scale=1,maxX=Infinity){
  const format=number=>String(Number(number.toFixed(5)));
  const label=`(${format(value.x)}, ${format(value.y)})`;
  ctx.save();
  ctx.translate(position.x,position.y);ctx.scale(1/scale,1/scale);
  ctx.setLineDash([]);ctx.lineWidth=2;ctx.strokeStyle="#fff";ctx.fillStyle="#b51b66";
  ctx.beginPath();ctx.arc(0,0,5,0,2*Math.PI);ctx.fill();ctx.stroke();
  ctx.font="600 12px system-ui";ctx.textAlign="left";ctx.textBaseline="middle";
  const width=ctx.measureText(label).width+12;
  const left=(maxX-position.x)*scale<width+8?-width-8:8;
  const top=position.y*scale<23?7:-23;
  ctx.fillStyle="#263d58";ctx.fillRect(left,top,width,19);
  ctx.fillStyle="#fff";ctx.fillText(label,left+6,top+10);
  ctx.restore();
}
