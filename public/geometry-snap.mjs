import {nearestPlaneLattice} from "./coordinate-plane.mjs";
const EPS=1e-8,TAU=2*Math.PI;
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const sub=(a,b)=>({x:a.x-b.x,y:a.y-b.y});
const cross=(a,b)=>a.x*b.y-a.y*b.x;
const dot=(a,b)=>a.x*b.x+a.y*b.y;
const along=(a,v,t)=>({x:a.x+t*v.x,y:a.y+t*v.y});
const mod=a=>(a%TAU+TAU)%TAU;
function onCircle(c,p){if(c.start===undefined||Math.abs(c.sweep)>=TAU-EPS)return true;const a=Math.atan2(p.y-c.center.y,p.x-c.center.x);return (c.sweep>=0?mod(a-c.start):mod(c.start-a))<=Math.abs(c.sweep)+EPS;}
function circle(mark){if(mark.kind==='arc'&&mark.radius>EPS)return {center:mark.points[0],radius:mark.radius,start:mark.start,sweep:mark.sweep};if(mark.kind==='ellipse'){const [a,b]=mark.points;if(!a||!b)return null;const rx=Math.abs(b.x-a.x)/2,ry=Math.abs(b.y-a.y)/2;if(rx>EPS&&Math.abs(rx-ry)<EPS)return {center:{x:(a.x+b.x)/2,y:(a.y+b.y)/2},radius:rx};}return null;}
function lineLine(a,b,c,d){const u=sub(b,a),v=sub(d,c),w=sub(c,a),det=cross(u,v);if(Math.abs(det)<EPS)return [];const t=cross(w,v)/det,q=cross(w,u)/det;return t>=-EPS&&t<=1+EPS&&q>=-EPS&&q<=1+EPS?[along(a,u,t)]:[];}
function lineCircle(a,b,c){const v=sub(b,a),w=sub(a,c.center),A=dot(v,v),B=2*dot(v,w),C=dot(w,w)-c.radius*c.radius,D=B*B-4*A*C;if(A<EPS||D<-EPS)return [];const r=Math.sqrt(Math.max(0,D));return [(-B-r)/(2*A),(-B+r)/(2*A)].filter(t=>t>=-EPS&&t<=1+EPS).map(t=>along(a,v,t)).filter(p=>onCircle(c,p));}
function circleCircle(a,b){const d=dist(a.center,b.center);if(d<EPS||d>a.radius+b.radius+EPS||d<Math.abs(a.radius-b.radius)-EPS)return [];const x=(d*d+a.radius*a.radius-b.radius*b.radius)/(2*d),h=Math.sqrt(Math.max(0,a.radius*a.radius-x*x)),u={x:(b.center.x-a.center.x)/d,y:(b.center.y-a.center.y)/d},p=along(a.center,u,x),v={x:-u.y,y:u.x};return [along(p,v,h),along(p,v,-h)].filter(p=>onCircle(a,p)&&onCircle(b,p));}
export function snapGeometry(at,marks,tolerance,{lines=true,lattice=false,integerCoordinates=false}={}){
 let best=null,distance=tolerance;
 const consider=p=>{if(!p||!Number.isFinite(p.x)||!Number.isFinite(p.y))return;const d=dist(at,p);if(d<=distance){best={x:p.x,y:p.y};distance=d;}};
 if(lattice){
  for(const mark of marks)if(mark.kind==='coordinatePlane')consider(nearestPlaneLattice(at,mark,integerCoordinates));
  if(best)return {point:best,target:true,kind:'lattice'};
 }
 // Only primitives near the pointer can contribute a nearby intersection.
 const segments=[],circles=[];
 for(const mark of marks){const [a,b]=mark.points||[];if(!a)continue;if(mark.kind==='line'&&b){if(at.x>=Math.min(a.x,b.x)-tolerance&&at.x<=Math.max(a.x,b.x)+tolerance&&at.y>=Math.min(a.y,b.y)-tolerance&&at.y<=Math.max(a.y,b.y)+tolerance)segments.push([a,b]);}const c=circle(mark);if(c&&Math.abs(dist(at,c.center)-c.radius)<=tolerance)circles.push(c);}
 for(let i=0;i<segments.length;i++){const [a,b]=segments[i];for(let j=i+1;j<segments.length;j++)for(const p of lineLine(a,b,...segments[j]))consider(p);for(const c of circles)for(const p of lineCircle(a,b,c))consider(p);}
 for(let i=0;i<circles.length;i++)for(let j=i+1;j<circles.length;j++)for(const p of circleCircle(circles[i],circles[j]))consider(p);
 if(best)return {point:best,target:true,kind:'intersection'};
 for(const mark of marks){if(mark.kind==='point')consider(mark.points[0]);if(mark.kind==='line')for(const p of mark.points)consider(p);if(mark.kind==='arc'){const c=circle(mark);if(c)for(const a of [c.start,c.start+c.sweep])consider({x:c.center.x+c.radius*Math.cos(a),y:c.center.y+c.radius*Math.sin(a)});}}
 if(best)return {point:best,target:true,kind:'point'};
 if(lines){for(const [a,b] of segments){const v=sub(b,a),l=dot(v,v);consider(along(a,v,l?Math.max(0,Math.min(1,dot(sub(at,a),v)/l)):0));}for(const c of circles){const a=Math.atan2(at.y-c.center.y,at.x-c.center.x),p={x:c.center.x+c.radius*Math.cos(a),y:c.center.y+c.radius*Math.sin(a)};if(onCircle(c,p))consider(p);}}
 return {point:best||at,target:!!best,kind:best?'curve':null};
}
