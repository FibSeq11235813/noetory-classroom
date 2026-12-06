// Route wheel changes through the same handlers as typed or keyboard edits.
export function installNumericWheel(root){
  root.addEventListener("wheel",event=>{
    const field=event.target;
    if(event.ctrlKey||event.metaKey||!event.deltaY||Math.abs(event.deltaX)>Math.abs(event.deltaY)||
      !field.matches?.('input:is([type="number"],[type="range"])')||field.matches(":disabled,[readonly]"))return;
    event.preventDefault();
    event.stopPropagation();
    const current=field.valueAsNumber;
    if(!Number.isFinite(current))return;
    const step=Number(field.step)||1;
    const min=field.min===""?-Infinity:Number(field.min);
    const max=field.max===""?Infinity:Number(field.max);
    const next=Number((current+(event.deltaY<0?step:-step)).toPrecision(14));
    field.value=String(Math.max(min,Math.min(max,next)));
    if(field.valueAsNumber===current)return;
    field.dispatchEvent(new Event("input",{bubbles:true}));
    field.dispatchEvent(new Event("change",{bubbles:true}));
  },{capture:true,passive:false});
}
