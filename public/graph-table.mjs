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

export function mountGraphTable(root,getFunctions){
  const start=root.querySelector(".graph-table-start");
  const step=root.querySelector(".graph-table-step");
  const count=root.querySelector(".graph-table-count");
  const status=root.querySelector(".graph-table-status");
  const download=root.querySelector(".graph-table-download");
  const copy=root.querySelector(".graph-table-copy");
  const copyStatus=root.querySelector(".graph-table-copy-status");
  const scroll=root.querySelector(".graph-table-scroll");
  const heading=root.querySelector("thead");
  const body=root.querySelector("tbody");
  let exportData=null;

  copy.onclick=async()=>{
    if(!exportData)return;
    const {functions,rows}=exportData;
    const headings=["x",...exportHeadings(functions)].join("\t");
    const lines=rows.map(row=>row.map(exportCell).join("\t"));
    try{
      await navigator.clipboard.writeText([headings,...lines].join("\n"));
      copyStatus.textContent="Table copied.";
    }catch{
      copyStatus.textContent="Clipboard unavailable. Use Download CSV.";
    }
  };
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

  function refresh(){
    if(root.hidden)return;
    const functions=getFunctions();
    const rows=start.value!==""&&step.value!==""
      ?sampleGraphTable(functions.map(item=>item.evaluate),start.valueAsNumber,step.valueAsNumber,Number(count.value)):null;
    scroll.hidden=!rows||!functions.length;
    copy.disabled=download.disabled=scroll.hidden;
    if(scroll.hidden)copyStatus.textContent="";
    exportData=scroll.hidden?null:{functions,rows};
    status.textContent=!functions.length?"Show a valid y-function to fill the table."
      :!rows?"Enter a finite starting x and a positive step that produces distinct x values.":"";
    if(scroll.hidden)return;

    const headers=document.createElement("tr");
    for(const {expression,color} of [{expression:"x"},...functions]){
      const cell=document.createElement("th");
      cell.scope="col";
      cell.textContent=expression;
      if(color)cell.style.setProperty("--function-color",color);
      headers.append(cell);
    }
    heading.replaceChildren(headers);
    body.replaceChildren();
    const xLabels=rows.map(([x])=>formatValue(x));
    const roundedXIsDistinct=new Set(xLabels).size===rows.length;
    for(const [index,values] of rows.entries()){
      const row=body.insertRow();
      const x=document.createElement("th");
      x.scope="row";
      x.textContent=roundedXIsDistinct?xLabels[index]:String(values[0]);
      row.append(x);
      for(const value of values.slice(1))row.insertCell().textContent=formatValue(value);
    }
  }

  start.addEventListener("input",refresh);
  step.addEventListener("input",refresh);
  count.addEventListener("change",refresh);
  return refresh;
}
