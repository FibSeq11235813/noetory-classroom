export const OUTCOMES=['Correct','Partial','Incorrect','No response','Skipped'];
export function parseRoster(text){return [...new Set(String(text).split(/[\n,;]+/).map(s=>s.trim().slice(0,80)).filter(Boolean))].slice(0,200);}
export function eligibleNames(names,history,absent,round){const called=new Set(history.filter(item=>item.round===round).map(item=>item.name));return names.filter(name=>!absent.includes(name)&&!called.has(name));}
export function tallyInteractions(events,name){const counts=Object.fromEntries(OUTCOMES.map(outcome=>[outcome,0]));for(const item of events)if(item.name===name&&Object.hasOwn(counts,item.outcome))counts[item.outcome]++;return {counts,interactions:counts.Correct+counts.Partial+counts.Incorrect+counts['No response'],total:Object.values(counts).reduce((a,b)=>a+b,0)};}
function downloadRecord(filename,type,contents){
 const url=URL.createObjectURL(new Blob([contents],{type}));
 const link=document.createElement('a');
 link.href=url;link.download=filename;
 document.body.append(link);link.click();link.remove();
 setTimeout(()=>URL.revokeObjectURL(url),60000);
}
export function mountParticipation(dialog,{room=()=>'',joined=()=>[]}={}){
 const KEY='paperdesk.participation.v1';let saved={classes:{}};try{saved=JSON.parse(localStorage.getItem(KEY))||saved;}catch{}if(!saved.classes||typeof saved.classes!=='object')saved={classes:{}};
 const $=id=>dialog.querySelector('[data-'+id+']');let current='',pending=null,lessonKey='';
 function persist(){try{localStorage.setItem(KEY,JSON.stringify(saved));$('storage').textContent='Saved in this browser.';}catch{$('storage').textContent='Browser storage unavailable. Export your roster and history before closing.';}}
 function model(){return Object.hasOwn(saved.classes,current)?saved.classes[current]:null;}
 function lesson(){const c=model();if(!c)return null;return c.lessons[lessonKey]??=( {round:1,events:[],absent:[]} );}
 function loadClass(name){current=name;pending=null;lessonKey=room()||'practice';const c=model();$('class-name').value=name;$('roster').value=c?c.names.join('\n'):'';$('find-name').value='';render();}
 function renderClasses(){const previous=current;const opts=Object.keys(saved.classes).sort().map(name=>new Option(name,name));$('classes').replaceChildren(new Option('Choose a saved class',''),...opts);$('classes').value=previous;}
 function render(){renderClasses();const c=model(),l=lesson();$('picked').textContent=pending||'Ready to pick';$('outcomes').hidden=!pending;const next=c?eligibleNames(c.names,l.events,l.absent,l.round):[];$('remaining').textContent=c?`${next.length} remaining · Round ${l.round}`:'Save a class roster first.';$('pick').disabled=!!pending||!next.length;$('round').disabled=!c||!!pending;$('undo').disabled=!l?.events.length||!!pending;
 $('rows').replaceChildren();
 if(c){
  const all=Object.values(c.lessons).flatMap(s=>s.events);
  const eligible=new Set(next);
  for(const name of c.names){
   const tr=document.createElement('tr'),check=document.createElement('input');
   tr.dataset.name=name;
   check.type='checkbox';check.checked=!l.absent.includes(name);check.setAttribute('aria-label',name+' present');
   check.onchange=()=>{l.absent=check.checked?l.absent.filter(n=>n!==name):[...l.absent,name];if(pending===name)pending=null;persist();render();};
   const selected=l.events.some(e=>e.round===l.round&&e.name===name);
   const a=tallyInteractions(l.events,name),b=tallyInteractions(all,name);
   const student=document.createElement('span');
   student.className='participation-student';
   student.textContent=name+(selected?' ✓':'');
   const choose=document.createElement('button');
   choose.type='button';choose.textContent='Pick';choose.setAttribute('aria-label',`Pick ${name}`);
   choose.disabled=!!pending||!eligible.has(name);
   choose.onclick=()=>pickName(name);
   student.append(choose);
   for(const value of [check,student,a.interactions,b.interactions,`${a.counts.Correct}/${a.counts.Partial}/${a.counts.Incorrect}`,`${b.counts.Correct}/${b.counts.Partial}/${b.counts.Incorrect}`,a.counts['No response'],b.counts['No response'],a.counts.Skipped,b.counts.Skipped]){
    const td=document.createElement('td');
    if(typeof value==='object')td.append(value);else td.textContent=value;
    tr.append(td);
   }
   $('rows').append(tr);
  }
 }
 $('find-name').disabled=!c;
 $('export-lesson').disabled=!c;
 filterRoster();
 }
 function filterRoster(){
  const query=$('find-name').value.trim().toLocaleLowerCase();
  let matches=0;
  for(const row of $('rows').children){
   row.hidden=!row.dataset.name.toLocaleLowerCase().includes(query);
   if(!row.hidden)matches++;
  }
  $('match-count').textContent=query?(matches?`${matches} matching students`:'No students match.'):'';
 }
 $('find-name').oninput=filterRoster;
 function pickName(name){
  if(pending)return;
  pending=name;render();
  $('outcomes').querySelector('button')?.focus();
 }
 $('classes').onchange=()=>loadClass($('classes').value);
 $('save').onclick=()=>{const name=$('class-name').value.trim().slice(0,80),names=parseRoster($('roster').value);if(!name||!names.length||['__proto__','constructor','prototype'].includes(name)){$('storage').textContent='Enter a class name and at least one student.';return;}const prior=saved.classes[name];saved.classes[name]={names,lessons:prior?.lessons||{}};loadClass(name);persist();};
 $('file').onchange=async()=>{const file=$('file').files[0];if(file){$('roster').value=parseRoster(await file.text()).join('\n');$('file').value='';}};
 $('joined').onclick=()=>{$('roster').value=parseRoster([...parseRoster($('roster').value),...joined()].join('\n')).join('\n');};
 $('pick').onclick=()=>{const c=model(),l=lesson();if(!c||!l)return;const names=eligibleNames(c.names,l.events,l.absent,l.round);if(names.length)pickName(names[Math.floor(Math.random()*names.length)]);};
 for(const b of $('outcomes').querySelectorAll('button[data-outcome]'))b.onclick=()=>{const l=lesson();if(!pending||!l)return;l.events.push({name:pending,outcome:b.dataset.outcome,round:l.round,time:Date.now()});pending=null;persist();render();};
 $('cancel-pick').onclick=()=>{
  if(!pending)return;
  pending=null;
  render();
  $('pick').focus();
 };
 $('round').onclick=()=>{const l=lesson();if(l&&!pending){l.round++;persist();render();}};
 $('undo').onclick=()=>{const l=lesson();if(l&&!pending){const item=l.events.pop();if(item)l.round=item.round;persist();render();}};
 $('export').onclick=()=>downloadRecord('paperdesk-participation.json','application/json',JSON.stringify(saved,null,2));
 $('export-lesson').onclick=()=>{
  const c=model(),l=lesson();
  if(!c||!l)return;
  const rows=[['Student','Attendance','Interactions',...OUTCOMES]];
  for(const name of c.names){
   const {counts,interactions}=tallyInteractions(l.events,name);
   rows.push([name,l.absent.includes(name)?'Absent':'Present',interactions,...OUTCOMES.map(outcome=>counts[outcome])]);
  }
  const cell=value=>{
   if(typeof value==='number')return String(value);
   const text=/^\s*[=+@-]/.test(value)?"'"+value:value;
   return '"'+text.replaceAll('"','""')+'"';
  };
  const contents='\uFEFF'+rows.map(row=>row.map(cell).join(',')).join('\r\n')+'\r\n';
  downloadRecord('paperdesk-participation-lesson.csv','text/csv;charset=utf-8',contents);
 };
 $('restore').onchange=async()=>{try{const v=JSON.parse(await $('restore').files[0].text());if(!v.classes||typeof v.classes!=='object'||Object.values(v.classes).some(c=>!Array.isArray(c.names)||!c.lessons||Object.values(c.lessons).some(l=>!Array.isArray(l.events)||!Array.isArray(l.absent)||!Number.isInteger(l.round))))throw new Error();saved=v;loadClass('');persist();}catch{$('storage').textContent='Invalid participation backup.';}$('restore').value='';};
 return {open(){const key=room()||'practice';if(key!==lessonKey){lessonKey=key;pending=null;}render();if(!dialog.open)dialog.showModal();}};
}
