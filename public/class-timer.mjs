import {countdownFinished,defaultClassTimer,formatTimerSeconds,maxCountdownMinutes,timerSeconds} from "./class-timer-state.mjs?sync=828";

export function createClassTimer(root,{teacher=false,onCommand=async()=>{},onPresetChange=()=>{}}={}){
  root.classList.add("class-timer");
  root.innerHTML=`
    <strong>Class timer</strong>
    <span class="class-timer-display">
      <output role="timer" aria-label="Class timer remaining time" aria-live="off">05:00</output>
      <span class="class-timer-completion" role="status"></span>
    </span>
    ${teacher?`
      <select aria-label="Class timer mode"><option>Countdown</option><option>Stopwatch</option></select>
      <label class="class-timer-minutes">Min <input aria-label="Class timer minutes" type="number" min=".1" max="180" step=".1" value="5"></label>
      <button class="class-timer-start" type="button">Start</button>
      <button type="button" data-extend-seconds="30" aria-label="Add thirty seconds">+30 sec</button>
      <button type="button" data-extend-seconds="60" aria-label="Add one minute">+1 min</button>
      <button class="class-timer-reset" type="button">Reset</button>`:"<span>Synced with teacher</span>"}`;
  const output=root.querySelector("output"),completion=root.querySelector(".class-timer-completion");
  const mode=root.querySelector("select"),minutes=root.querySelector("input");
  const start=root.querySelector(".class-timer-start"),reset=root.querySelector(".class-timer-reset");
  const extensions=root.querySelectorAll("[data-extend-seconds]");
  const minutesLabel=root.querySelector(".class-timer-minutes");
  const controls=[...root.querySelectorAll("input,select,button")];
  let presetLabel="";
  let timer=defaultClassTimer(),serverBase=Date.now(),localBase=performance.now(),busy=false;
  const now=()=>serverBase+performance.now()-localBase;
  const running=finished=>timer.startedAt!==null&&!finished;
  function text(element,value){
    if(element.textContent!==value)element.textContent=value;
  }
  function paint(){
    const time=now(),finished=countdownFinished(timer,time);
    const seconds=timerSeconds(timer,time);
    root.hidden=!timer.visible;
    root.toggleAttribute("data-finished",finished);
    text(output,formatTimerSeconds(seconds,{elapsed:timer.mode==="Stopwatch"}));
    const label=timer.mode==="Stopwatch"?"Class timer elapsed time":"Class timer remaining time";
    if(output.getAttribute("aria-label")!==label)output.setAttribute("aria-label",label);
    text(completion,finished&&timer.visible?"Time’s up":"");
    if(teacher){
      const nextPreset=timer.mode==="Stopwatch"?"Stopwatch":`${timer.durationMs/60000} min countdown`;
      if(nextPreset!==presetLabel){
        presetLabel=nextPreset;
        onPresetChange(presetLabel);
      }
      text(start,running(finished)?"Pause":"Start");
      if(document.activeElement!==mode)mode.value=timer.mode;
      if(document.activeElement!==minutes)minutes.value=timer.durationMs/60000;
      minutesLabel.hidden=timer.mode==="Stopwatch";
      for(const control of extensions){
        control.hidden=minutesLabel.hidden;
        control.disabled=busy||timer.durationMs+Number(control.dataset.extendSeconds)*1000>maxCountdownMinutes*60000;
      }
    }
  }
  async function command(action,extra={}){
    if(busy)return;
    busy=true;
    for(const control of controls)control.disabled=true;
    try{await onCommand({action,...extra});}
    finally{
      busy=false;
      for(const control of controls)control.disabled=false;
      paint();
    }
  }
  if(teacher){
    start.onclick=()=>void command(running(countdownFinished(timer,now()))?"pause":"start");
    reset.onclick=()=>void command("reset");
    for(const control of extensions){
      control.onclick=()=>void command("extend",{seconds:Number(control.dataset.extendSeconds)});
    }
    mode.onchange=()=>void command("configure",{mode:mode.value});
    minutes.onchange=()=>void command("configure",{minutes:Number(minutes.value)});
  }
  setInterval(paint,200);
  paint();
  return {
    sync(value,serverNow){
      if(value&&value.revision>=timer.revision){
        timer={...value};serverBase=serverNow;localBase=performance.now();paint();
      }
    },
    pause(){
      if(!teacher||busy||!running(countdownFinished(timer,now())))return false;
      void command("pause");
      return true;
    },
    toggle:()=>command(timer.visible?"hide":"show"),
    reset(){timer=defaultClassTimer();paint();}
  };
}
