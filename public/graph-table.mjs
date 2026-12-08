export function sampleGraphTable(evaluators,start,step,count=7){
  if(!Number.isFinite(start)||!Number.isFinite(step)||step<=0||!Number.isInteger(count)||count<1||count>21)return null;
  const rows=[];
  for(let index=0;index<count;index++){
    const x=start+index*step;
    if(!Number.isFinite(x)||(index>0&&x<=rows[index-1][0]))return null;
    rows.push([x,...evaluators.map(evaluate=>evaluate(x))]);
  }
  return rows;
}

function formatValue(value){
  return Number.isFinite(value)?String(Number(value.toPrecision(10))):"Undefined";
}

function exportHeadings(functions){
  return functions.map(({expression,parameters})=>{
    const values=Object.entries(parameters??{}).map(([name,value])=>`${name}=${value}`);
    const suffix=values.length?` (${values.join(", ")})`:"";
    return `f(x): ${expression.replace(/\s+/g," ").trim()}${suffix}`;
  });
}
const exportCell=value=>Number.isFinite(value)?String(value):"";

export function graphTableCsv(functions,rows){
  const headers=["x",...exportHeadings(functions).map(header=>`"${header.replaceAll('"','""')}"`)];
  const lines=rows.map(row=>row.map(exportCell).join(","));
  return [headers.join(","),...lines,""].join("\r\n");
}

export function mountGraphTable(root,getFunctions,{getTrace,setTrace}){
  const start=root.querySelector(".graph-table-start");
  const step=root.querySelector(".graph-table-step");
  const count=root.querySelector(".graph-table-count");
  const status=root.querySelector(".graph-table-status");
  const download=root.querySelector(".graph-table-download");
  const copy=root.querySelector(".graph-table-copy");
  const copyRow=root.querySelector(".graph-table-copy-row");
  const copyStatus=root.querySelector(".graph-table-copy-status");
  const scroll=root.querySelector(".graph-table-scroll");
  const traceHint=root.querySelector(".graph-trace-hint");
  const heading=root.querySelector("thead");
  const body=root.querySelector("tbody");
  let exportData=null;
  let traceFocusIndex=0,renderedTableKey=null;

  function syncCopyRow(){
    if(copyRow)copyRow.disabled=!exportData?.rows.some(row=>row[0]===getTrace());
  }
  async function copyValues(rowOnly){
    if(!exportData)return;
    const {functions,rows}=exportData;
    const headings=["x",...exportHeadings(functions)].join("\t");
    const selectedRows=rowOnly?rows.filter(row=>row[0]===getTrace()):rows;
    if(!selectedRows.length)return;
    const lines=selectedRows.map(row=>row.map(exportCell).join("\t"));
    try{
      await navigator.clipboard.writeText([headings,...lines].join("\n"));
      copyStatus.textContent=rowOnly?"Traced row copied.":"Table copied.";
    }catch{
      copyStatus.textContent="Clipboard unavailable. Use Download CSV.";
    }
  }
  copy.onclick=()=>void copyValues(false);
  if(copyRow)copyRow.onclick=()=>void copyValues(true);
  download.onclick=()=>{
    if(!exportData)return;
    const {functions,rows}=exportData;
    const url=URL.createObjectURL(new Blob(["\uFEFF",graphTableCsv(functions,rows)],{type:"text/csv;charset=utf-8"}));
    const link=document.createElement("a");
    link.href=url;
    link.download="paperdesk-graph-values.csv";
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),60000);
  };

  function refresh({showTrace=false}={}){
    if(root.hidden)return;
    const functions=getFunctions();
    const rows=start.value!==""&&step.value!==""
      ?sampleGraphTable(functions.map(item=>item.evaluate),start.valueAsNumber,step.valueAsNumber,Number(count.value)):null;
    scroll.hidden=!rows||!functions.length;
    if(traceHint)traceHint.hidden=scroll.hidden;
    copy.disabled=download.disabled=scroll.hidden;
    if(scroll.hidden)copyStatus.textContent="";
    exportData=scroll.hidden?null:{functions,rows};
    status.textContent=!functions.length?"Show a valid y-function to fill the table."
      :!rows?"Enter a finite starting x and a positive step that produces distinct x values.":"";
    if(scroll.hidden||!rows.some(([x])=>x===getTrace())){
      if(getTrace()!==null)setTrace(null);
    }
    syncCopyRow();
    if(scroll.hidden)return;
    const tableKey=JSON.stringify([functions.map(({expression,color,pattern})=>[expression,color,pattern]),rows]);
    if(tableKey===renderedTableKey){
      for(const [index,button] of body.querySelectorAll(".graph-trace-x").entries()){
        const pressed=String(rows[index][0]===getTrace());
        if(button.getAttribute("aria-pressed")!==pressed)button.setAttribute("aria-pressed",pressed);
      }
      if(showTrace)body.querySelector('.graph-trace-x[aria-pressed="true"]')?.scrollIntoView({block:"nearest",inline:"nearest"});
      return;
    }
    renderedTableKey=tableKey;

    const headers=document.createElement("tr");
    for(const {expression,color,pattern} of [{expression:"x"},...functions]){
      const cell=document.createElement("th");
      cell.scope="col";
      cell.textContent=expression;
      if(color){
        cell.style.setProperty("--function-color",color);
        cell.style.borderTopStyle=pattern;
      }
      headers.append(cell);
    }
    heading.replaceChildren(headers);
    const restoreTraceFocus=body.contains(document.activeElement);
    traceFocusIndex=Math.min(traceFocusIndex,rows.length-1);
    body.replaceChildren();
    const xLabels=rows.map(([x])=>formatValue(x));
    const roundedXIsDistinct=new Set(xLabels).size===rows.length;
    for(const [index,values] of rows.entries()){
      const row=body.insertRow();
      const x=document.createElement("th");
      x.scope="row";
      const trace=document.createElement("button");
      trace.type="button";
      trace.className="graph-trace-x";
      trace.tabIndex=index===traceFocusIndex?0:-1;
      trace.setAttribute("aria-keyshortcuts","ArrowUp ArrowDown Home End");
      trace.onfocus=()=>{
        const previous=body.querySelector('.graph-trace-x[tabindex="0"]');
        if(previous&&previous!==trace)previous.tabIndex=-1;
        trace.tabIndex=0;
        traceFocusIndex=index;
      };
      trace.onkeydown=event=>{
        if(event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||event.isComposing)return;
        let nextIndex=index;
        switch(event.key){
          case "ArrowUp": nextIndex=Math.max(0,index-1);break;
          case "ArrowDown": nextIndex=Math.min(rows.length-1,index+1);break;
          case "Home": nextIndex=0;break;
          case "End": nextIndex=rows.length-1;break;
          default:return;
        }
        event.preventDefault();
        body.rows[nextIndex].querySelector(".graph-trace-x").focus();
      };
      trace.textContent=roundedXIsDistinct?xLabels[index]:String(values[0]);
      trace.setAttribute("aria-label",`Trace x = ${trace.textContent}`);
      trace.setAttribute("aria-pressed",String(getTrace()===values[0]));
      trace.onclick=()=>{
        const next=getTrace()===values[0]?null:values[0];
        setTrace(next);
        for(const button of body.querySelectorAll(".graph-trace-x[aria-pressed=true]"))
          button.setAttribute("aria-pressed","false");
        trace.setAttribute("aria-pressed",String(next!==null));
        syncCopyRow();
      };
      x.append(trace);
      row.append(x);
      for(const value of values.slice(1))row.insertCell().textContent=formatValue(value);
    }
    if(restoreTraceFocus)body.rows[traceFocusIndex].querySelector(".graph-trace-x").focus({preventScroll:true});
    if(showTrace)body.querySelector('.graph-trace-x[aria-pressed="true"]')?.scrollIntoView({block:"nearest",inline:"nearest"});
  }

  const refreshFromSettings=()=>refresh({showTrace:true});
  const centerZero=root.querySelector(".graph-table-center-zero");
  if(centerZero)centerZero.onclick=()=>{
    const half=(Number(count.value)-1)/2;
    const interval=step.valueAsNumber;
    if(!(interval>0&&Number.isFinite(interval*half*2)))step.value=1;
    start.value=-half*step.valueAsNumber;
    refreshFromSettings();
  };
  start.addEventListener("input",refreshFromSettings);
  step.addEventListener("input",refreshFromSettings);
  count.addEventListener("change",refreshFromSettings);
  return refresh;
}
