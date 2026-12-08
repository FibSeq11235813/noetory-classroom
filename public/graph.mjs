import {compileGraphEquation,nearestGraphIntersection,paintIntersection} from "./graph-intersections.mjs";
import {mountGraphTable} from "./graph-table.mjs";
import {touchMetrics} from "./touch-navigation.mjs";
const colors=["#205db2","#c43459","#13816b","#9851b3","#d87818","#243b53"];
const zoomStep=1.4,defaultZoomUnits=40;
const firstQuadrant={center:[6.5,4.5],units:70};
const keyboardPan=new Map([["ArrowLeft",[-1,0]],["ArrowRight",[1,0]],["ArrowUp",[0,1]],["ArrowDown",[0,-1]]]);
const curvePatterns={solid:[],dashed:[12,8],dotted:[2,6]};
const defaultState=()=>({rows:[{expression:"y=x^2",color:colors[0],visible:true},
  {expression:"y=2x+1",color:colors[1],visible:true}],parameters:{},center:[0,0],units:defaultZoomUnits,boldCurves:false,axisNumbers:true,gridLines:true});
const clone=value=>JSON.parse(JSON.stringify(value));
export function createGraph(root,{onChange=()=>{},onPreview=()=>{},downloadTitle=()=>""}={}){
  root.innerHTML=`
    <div class="graph-layout"><details class="graph-controls" ${matchMedia("(min-width: 1001px)").matches?"open":""}>
      <summary class="graph-function-summary">Functions</summary><p class="graph-help">Enter y=f(x), a vertical line like x=4, or a linear equation like 3x+4y=3. Use ^ for powers, pi, sqrt(x), sin(x), or parameters like a*x^2+b. Trig uses radians.</p>
      <div class="equations"></div><div class="actions">
        <button class="add-function" type="button">+ Add function</button>
        <button class="toggle-functions" type="button">Hide all functions</button>
        <button class="copy-equations" type="button">Copy equations</button>
        <button class="download-equations" type="button">Download equations (.txt)</button>
      </div>
      <form class="graph-position-fields graph-examples">
        <label>Example <select class="graph-example">
          <option value="y=x">Linear</option>
          <option value="y=x^2">Quadratic</option>
          <option value="y=abs(x)">Absolute value</option>
          <option value="y=sqrt(x)">Square root (x ≥ 0)</option>
          <option value="y=1/x">Reciprocal (x ≠ 0)</option>
          <option value="y=sin(x)">Sine</option>
          <option value="x=4">Vertical line</option>
        </select></label>
        <button class="graph-add-example" type="submit">Add example</button>
      </form>
      <p class="graph-help copy-equations-status" role="status"></p>
      <textarea class="copy-equations-fallback" aria-label="Equations to copy" rows="3" readonly hidden></textarea>
      <details class="graph-position">
        <summary>Graph view</summary>
        <div class="graph-view-display" role="group" aria-label="Graph display">
          <label class="graph-grid-option"><input class="graph-grid" type="checkbox" checked> Grid lines</label>
          <label class="graph-grid-option"><input class="graph-axis-numbers" type="checkbox" checked> Axis numbers</label>
          <label class="graph-grid-option"><input class="graph-bold-curves" type="checkbox"> Bold curves</label>
        </div>
        <form class="graph-position-fields">
          <label>x <input class="graph-position-x" type="number" aria-label="Center x" step="any" min="-100000000" max="100000000" required></label>
          <label>y <input class="graph-position-y" type="number" aria-label="Center y" step="any" min="-100000000" max="100000000" required></label>
          <p class="graph-visible-range"></p>
          <label>Width in units <input class="graph-position-width" type="number" step="any" min="0.01" max="50000" placeholder="Current"></label>
          <button type="submit">Apply view</button>
          <button class="graph-center-origin" type="button">Center on origin</button><button class="graph-reset-zoom" type="button">Reset zoom</button><button class="graph-unit-grid" type="button">Origin and unit grid</button><button class="graph-first-quadrant" type="button">First quadrant</button><button class="graph-restore-view" type="button" disabled>Restore previous view</button>
        </form>
      </details>
      <div class="parameters"></div><button class="reset-parameters" type="button" hidden>Reset parameters</button><p class="graph-help graph-input-help">Drag or use the arrow keys on the graph to pan. Scroll, pinch, or press + or − to zoom. Press Home to reset the axes. Tap to read coordinates, or hover near an intersection to locate it.</p>
    </details><div class="graph-plot"><div class="actions graph-navigation"><button class="graph-out" aria-label="Zoom graph out">−</button><button class="graph-in" aria-label="Zoom graph in">+</button><button class="graph-reset">Reset axes</button><button class="graph-toggle-labels" type="button" aria-pressed="true">Axis numbers</button><button class="graph-table-toggle" type="button" aria-expanded="false">Table of values</button><button class="graph-download" type="button">Download PNG</button><span class="graph-trace-readout" hidden></span><button class="graph-clear-trace" type="button" hidden>Clear trace</button><output class="graph-readout" aria-live="off"></output></div>
    <section class="graph-table-panel" aria-label="Table of values" hidden>
      <details class="graph-table-options">
        <summary>Table options</summary>
        <div class="graph-table-fields">
          <label>Starting x <input class="graph-table-start" type="number" step="any" value="-3"></label>
          <label>Step <input class="graph-table-step" type="number" step="any" value="1"></label>
          <label>Rows <select class="graph-table-count"><option>3</option><option selected>7</option><option>11</option><option>21</option></select></label>
          <button class="graph-table-center-zero" type="button">Center at x = 0</button>
          <button class="graph-table-copy" type="button" disabled>Copy table</button>
          <button class="graph-table-copy-row" type="button" disabled>Copy traced row</button>
          <button class="graph-table-download" type="button" disabled>Download CSV</button>
        </div>
      </details>
      <p class="graph-table-status" role="status"></p>
      <p class="graph-table-status graph-table-copy-status" role="status"></p>
      <p class="graph-trace-hint" hidden>Use <kbd>↑</kbd> and <kbd>↓</kbd> to move between x-values. Press <kbd>Enter</kbd> or <kbd>Space</kbd> to toggle the trace.</p>
    <div class="graph-table-scroll" tabindex="0" role="region" aria-label="Function values">
        <table aria-label="Values for visible y-functions"><thead></thead><tbody></tbody></table>
      </div>
    </section>
    <div class="graph-stage"><canvas class="graph-canvas" width="1000" height="700" tabindex="0" aria-label="Cartesian plane" aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown Home = - Shift+="></canvas></div>
    <span class="graph-keyboard-status" role="status"></span></div></div>`;
  const find=selector=>root.querySelector(selector);
  const canvas=find("canvas"),ctx=canvas.getContext("2d");
  const gridControl=find(".graph-grid"),boldCurves=find(".graph-bold-curves"),axisNumbers=find(".graph-axis-numbers");
  const unitGridPreset=find(".graph-unit-grid"),quadrantPreset=find(".graph-first-quadrant");
  function syncViewportPresets(){
    const [x,y]=data.center;
    const matchesGrid=x===0&&y===0&&data.units===defaultZoomUnits&&data.gridLines&&data.axisNumbers;
    const matchesQuadrant=x===firstQuadrant.center[0]&&y===firstQuadrant.center[1]&&data.units===firstQuadrant.units;
    for(const [preset,active] of [[unitGridPreset,matchesGrid],[quadrantPreset,matchesQuadrant]]){
      if(active)preset.setAttribute("aria-current","true");
      else preset.removeAttribute("aria-current");
    }
  }
  let data=defaultState(), compiled=[],drag=null,tap=null,hover=null,frame;
  const pointers=new Map();
  const pointerMetrics=()=>touchMetrics(Array.from(pointers.values(),([x,y])=>({x,y})));
  const tablePanel=find(".graph-table-panel"),tableToggle=find(".graph-table-toggle");
  if(root.id){
    tablePanel.id=root.id+"Values";
    tableToggle.setAttribute("aria-controls",tablePanel.id);
    const help=find(".graph-input-help");
    help.id=root.id+"ControlsHelp";
    canvas.setAttribute("aria-describedby",help.id);
  }
  let traceX=null;
  const traceReadout=find(".graph-trace-readout"),clearTrace=find(".graph-clear-trace");
  const refreshTable=mountGraphTable(tablePanel,()=>compiled.flatMap(({fn,vertical},index)=>{
    const row=data.rows[index];
    if(!fn||vertical||!row.visible)return [];
    const parameters=Object.fromEntries(fn.variables.map(name=>[name,data.parameters[name]]));
    return [{expression:row.expression,color:row.color,pattern:row.pattern||"solid",parameters,evaluate:x=>fn.evaluate(x,parameters)}];
  }),{getTrace:()=>traceX,setTrace:x=>{traceX=x;draw();}});
  tableToggle.onclick=()=>{
    tablePanel.hidden=!tablePanel.hidden;
    tableToggle.setAttribute("aria-expanded",String(!tablePanel.hidden));
    if(tablePanel.hidden&&traceX!==null){traceX=null;draw();}
    refreshTable();
  };
  clearTrace.onclick=()=>{
    traceX=null;
    draw();
    refreshTable();
    tableToggle.focus({preventScroll:true});
  };
  const emit=()=>{refreshTable();onChange(clone(data));};
  const defaultParameter=name=>name==="a"?1:0;
  function prepare(){
    const variables=new Set();
    compiled=data.rows.map(row=>{
      try{
        const {fn,vertical}=compileGraphEquation(row.expression);
        for(const name of fn.variables)variables.add(name);
        return {fn,vertical};
      }catch(error){return {error:error.message};}
    });
    for(const name of variables)if(!Number.isFinite(data.parameters[name]))data.parameters[name]=defaultParameter(name);
    return [...variables].sort().slice(0,12);
  }
  function schedule(){cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>draw());}
  function insertFunction(index,row){
    if(data.rows.length>=12)return;
    data.rows.splice(index,0,row);
    fields();draw();emit();
    find(".equations").children[index].querySelector('input[type=text]').focus();
  }
  const toggleFunctions=find(".toggle-functions");
  const anyFunctionVisible=()=>data.rows.some(row=>row.visible);
  function updateFunctionVisibilityControl(){
    const visibleCount=data.rows.filter(row=>row.visible).length;
    const summary=find(".graph-function-summary");
    const label=data.rows.length?`Functions (${visibleCount}/${data.rows.length} shown)`:"Functions";
    if(summary.textContent!==label)summary.textContent=label;
    toggleFunctions.disabled=data.rows.length===0;
    toggleFunctions.textContent=anyFunctionVisible()?"Hide all functions":"Show all functions";
  }
  toggleFunctions.onclick=()=>{
    const visible=!anyFunctionVisible();
    for(const row of data.rows)row.visible=visible;
    for(const checkbox of find(".equations").querySelectorAll('input[type="checkbox"]'))checkbox.checked=visible;
    updateFunctionVisibilityControl();
    draw();emit();
  };
  function fields(){
    const vars=prepare();
    find(".add-function").disabled=data.rows.length>=12;
    find(".graph-add-example").disabled=data.rows.length>=12;
    updateFunctionVisibilityControl();
    find(".equations").replaceChildren(...data.rows.map((row,index)=>{
      const group=document.createElement("div");group.className="equation";
      group.dataset.curveIndex=index;
      group.onfocusin=group.onfocusout=schedule;
      const visible=document.createElement("input");visible.type="checkbox";visible.checked=row.visible;
      visible.setAttribute("aria-label","Show function "+(index+1));
      visible.onchange=()=>{row.visible=visible.checked;updateFunctionVisibilityControl();draw();emit();};
      const color=document.createElement("input");color.type="color";color.value=row.color;
      color.setAttribute("aria-label","Function "+(index+1)+" color");
      color.oninput=()=>{row.color=color.value;draw();emit();};
      const pattern=document.createElement("select");
      pattern.className="curve-pattern";
      pattern.setAttribute("aria-label","Function "+(index+1)+" line pattern");
      pattern.append(new Option("Solid","solid"),new Option("Dash","dashed"),new Option("Dot","dotted"));
      pattern.value=row.pattern||"solid";
      pattern.onchange=()=>{row.pattern=pattern.value;draw();emit();};
      const input=document.createElement("input");input.type="text";input.value=row.expression;input.maxLength=300;
      input.spellcheck=false;input.setAttribute("aria-label","Function "+(index+1));
      const duplicate=document.createElement("button");
      duplicate.type="button";duplicate.textContent="⧉";duplicate.title="Duplicate function";
      duplicate.setAttribute("aria-label","Duplicate function "+(index+1));
      duplicate.disabled=data.rows.length>=12;
      duplicate.onclick=()=>{
        const preferred=colors[data.rows.length%colors.length];
        const nextColor=preferred===row.color?colors.find(color=>color!==row.color):preferred;
        insertFunction(index+1,{...row,color:nextColor});
      };
      const remove=document.createElement("button");remove.textContent="×";remove.setAttribute("aria-label","Remove function "+(index+1));
      remove.onclick=()=>{
        data.rows.splice(index,1);
        fields();draw();emit();
        const next=find(".equations").children[Math.min(index,data.rows.length-1)];
        (next?.querySelector('input[type="text"]')||find(".add-function")).focus();
      };
      const error=document.createElement("p");error.className="equation-error";error.setAttribute("role","status");
      error.textContent=compiled[index].error||"";
      input.oninput=()=>{
        row.expression=input.value;prepare();
        error.textContent=compiled[index].error||"";
        parameterFields();schedule();emit();
      };
      group.append(visible,input,color,pattern,duplicate,remove,error);return group;
    }));
    parameterFields(vars);
  }
  function parameterFields(vars=prepare()){
    const panel=find(".parameters");
    find(".reset-parameters").hidden=!vars.length;
    const equationUses=vars.map(name=>[name,compiled.flatMap(({fn},index)=>
      fn?.variables.includes(name)?[index+1]:[])]);
    const key=JSON.stringify(equationUses);
    if(panel.dataset.variables===key)return;
    panel.dataset.variables=key;panel.replaceChildren();
    for(const [name,equations] of equationUses){
      const row=document.createElement("div");row.className="parameter";
      const heading=document.createElement("span");heading.textContent=name+" = ";
      const number=document.createElement("input");number.type="number";number.step="any";number.value=data.parameters[name];
      number.min="-100";number.max="100";number.setAttribute("aria-label","Parameter "+name+" value");
      const range=document.createElement("input");range.type="range";range.step="0.1";
      range.setAttribute("aria-label","Parameter "+name);
      function syncSlider(){
        const value=data.parameters[name];
        const extent=Math.max(10,Math.ceil(Math.abs(value)/10)*10);
        range.min=-extent;range.max=extent;range.value=value;
      }
      function update(value){
        if(!Number.isFinite(value)||value===data.parameters[name])return;
        data.parameters[name]=value;
        draw();emit();
      }
      number.oninput=()=>{
        if(number.validity.valid)update(number.valueAsNumber);
        syncSlider();
      };
      number.onblur=()=>{
        if(Number.isFinite(number.valueAsNumber))update(Math.max(-100,Math.min(100,number.valueAsNumber)));
        number.value=data.parameters[name];
        syncSlider();
      };
      range.oninput=()=>{
        update(range.valueAsNumber);
        number.value=data.parameters[name];
      };
      const reset=document.createElement("button");
      reset.type="button";
      reset.className="parameter-reset";
      reset.textContent="↺";
      reset.title=`Reset ${name} to ${defaultParameter(name)}`;
      reset.setAttribute("aria-label",reset.title);
      reset.onclick=()=>{
        update(defaultParameter(name));
        number.value=data.parameters[name];
        syncSlider();
      };
      syncSlider();
      const usage=document.createElement("small");
      usage.className="parameter-equations";
      usage.textContent=`Used by ${equations.length===1?"equation":"equations"} ${equations.join(", ")}`;
      row.append(heading,range,number,reset,usage);panel.append(row);
    }
  }
  const toWorld=(px,py)=>[data.center[0]+(px-500)/data.units,data.center[1]-(py-350)/data.units];
  function zoom(factor,anchor=[500,350],destination=anchor){
    const before=toWorld(...anchor);
    data.units=Math.min(1e5,Math.max(0.02,data.units*factor));
    const after=toWorld(...destination);
    data.center[0]+=before[0]-after[0];data.center[1]+=before[1]-after[1];
    draw();
  }
  function equations(){
    return compiled.flatMap(({fn,vertical},index)=>{
      if(!fn||!data.rows[index].visible)return [];
      const evaluate=x=>fn.evaluate(x,data.parameters);
      return vertical?[{x:evaluate(0)}]:[{evaluate}];
    });
  }
  function setHover(next){
    if(hover?.x===next?.x&&hover?.y===next?.y)return;
    hover=next;draw(true);
  }
  function draw(showHover=false){
    syncViewportPresets();
    if(!showHover)hover=null;
    ctx.clearRect(0,0,1000,700);ctx.fillStyle="#fff";ctx.fillRect(0,0,1000,700);
    const left=toWorld(0,0)[0],right=toWorld(1000,0)[0];
    const bottom=toWorld(0,700)[1],top=toWorld(0,0)[1];
    updateVisibleRange(left,right,bottom,top);
    const raw=65/data.units,power=10**Math.floor(Math.log10(raw)),ratio=raw/power;
    const step=(ratio<2?1:ratio<5?2:5)*power;
    const sx=x=>500+(x-data.center[0])*data.units,sy=y=>350-(y-data.center[1])*data.units;
    const label=value=>Math.abs(value)<step/100?"0":Number(value.toPrecision(5)).toString();
    ctx.font="13px system-ui";ctx.lineWidth=1;ctx.fillStyle="#52657b";
    const grid=data.gridLines;
    const axisX=Math.min(995,Math.max(5,sx(0))),axisY=Math.min(695,Math.max(5,sy(0)));
    for(let x=Math.ceil(left/step)*step;x<=right;x+=step){
      const px=sx(x);
      ctx.strokeStyle=grid?"#e0e7ef":"#52657b";ctx.beginPath();
      ctx.moveTo(px,grid?0:axisY-4);ctx.lineTo(px,grid?700:axisY+4);ctx.stroke();
      if(data.axisNumbers)ctx.fillText(label(x),px+4,Math.min(684,Math.max(16,sy(0)+16)));
    }
    for(let y=Math.ceil(bottom/step)*step;y<=top;y+=step){
      const py=sy(y);
      ctx.strokeStyle=grid?"#e0e7ef":"#52657b";ctx.beginPath();
      ctx.moveTo(grid?0:axisX-4,py);ctx.lineTo(grid?1000:axisX+4,py);ctx.stroke();
      if(data.axisNumbers&&Math.abs(y)>step/100)ctx.fillText(label(y),Math.min(945,Math.max(4,sx(0)+5)),py-5);
    }
    ctx.strokeStyle="#52657b";ctx.lineWidth=1.7;
    ctx.beginPath();ctx.moveTo(sx(0),0);ctx.lineTo(sx(0),700);ctx.moveTo(0,sy(0));ctx.lineTo(1000,sy(0));ctx.stroke();
    ctx.fillStyle="#263d58";ctx.fillText("x",981,Math.min(680,Math.max(18,sy(0)-8)));
    ctx.fillText("y",Math.min(977,Math.max(8,sx(0)+9)),17);
    const focusedCurve=find(".equation:focus-within")?.dataset.curveIndex;
    for(const [index,row] of data.rows.entries()){
      const {fn,vertical}=compiled[index];
      if(!row.visible || !fn)continue;
      ctx.strokeStyle=row.color;ctx.lineWidth=(data.boldCurves?4.5:2.6)+(focusedCurve===String(index)?2:0);
      ctx.setLineDash(curvePatterns[row.pattern]||curvePatterns.solid);ctx.beginPath();
      if(vertical){
        const x=sx(fn.evaluate(0,data.parameters));
        if(Number.isFinite(x)&&x>=0&&x<=1000){ctx.moveTo(x,0);ctx.lineTo(x,700);ctx.stroke();}
        continue;
      }
      const sample=px=>{
        const y=fn.evaluate(toWorld(px,0)[0],data.parameters);
        return Number.isFinite(y)?sy(y):NaN;
      };
      // Midpoint subdivision keeps curves smooth and breaks across poles/domain gaps.
      function segment(x1,y1,x2,y2,depth=0){
        const mid=(x1+x2)/2,ym=sample(mid);
        if(!Number.isFinite(y1)&&!Number.isFinite(y2)&&!Number.isFinite(ym))return;
        const valid=Number.isFinite(y1)&&Number.isFinite(y2)&&Number.isFinite(ym);
        const error=Math.abs(ym-(y1+y2)/2);
        if((!valid || error>0.6 || Math.abs(y1-y2)>450) && depth<8){
          segment(x1,y1,mid,ym,depth+1);segment(mid,ym,x2,y2,depth+1);return;
        }
        if(!valid || error>4 || (y1<0&&y2>700)||(y2<0&&y1>700))return;
        if(Math.max(y1,y2)<-50 || Math.min(y1,y2)>750)return;
        ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);
      }
      let y=sample(0);
      for(let px=2;px<=1000;px+=2){const next=sample(px);segment(px-2,y,px,next);y=next;}
      ctx.stroke();
    }
    ctx.setLineDash([]);
    const labelsPressed=String(data.axisNumbers);
    if(toggleLabels.getAttribute("aria-pressed")!==labelsPressed)toggleLabels.setAttribute("aria-pressed",labelsPressed);
    clearTrace.hidden=traceReadout.hidden=traceX===null||tablePanel.hidden;
    if(traceX!==null){
      const px=sx(traceX),xVisible=traceX>=left&&traceX<=right;
      let defined=0,visible=0;
      const undefinedEquations=[];
      if(xVisible){
        ctx.strokeStyle="#627488";ctx.lineWidth=1;
        ctx.beginPath();ctx.moveTo(px,0);ctx.lineTo(px,700);ctx.stroke();
      }
      for(const [index,{fn,vertical}] of compiled.entries()){
        const row=data.rows[index];
        if(!row.visible||!fn||vertical)continue;
        const y=fn.evaluate(traceX,data.parameters);
        if(!Number.isFinite(y)){undefinedEquations.push(index+1);continue;}
        defined++;
        if(!xVisible||y<bottom||y>top)continue;
        visible++;
        ctx.beginPath();ctx.arc(px,sy(y),5,0,Math.PI*2);
        ctx.fillStyle=row.color;ctx.fill();
        ctx.lineWidth=1.4;ctx.strokeStyle="#fff";ctx.stroke();
      }
      const stateLabel=!defined?" · Undefined for visible functions":!visible?" · Outside plot view":"";
      const gaps=undefinedEquations.length?` · Undefined: function ${undefinedEquations.join(", ")}`:"";
      const traceLabel=`Trace x = ${Number(traceX.toPrecision(10))}${defined?stateLabel:undefinedEquations.length?"":stateLabel}${gaps}`;
      if(traceReadout.textContent!==traceLabel)traceReadout.textContent=traceLabel;
    }
    if(showHover&&hover)paintIntersection(ctx,{x:sx(hover.x),y:sy(hover.y)},hover,canvas.clientWidth/1000||1,1000);
  }
  find(".graph-examples").onsubmit=event=>{
    event.preventDefault();
    insertFunction(data.rows.length,{
      expression:find(".graph-example").value,
      color:colors[data.rows.length%colors.length],
      visible:true
    });
  };
  find(".add-function").onclick=()=>{
    insertFunction(data.rows.length,{expression:"",color:colors[data.rows.length%colors.length],visible:true});
  };
  function equationText(){
    const expressions=[],parameters=new Set();
    for(const [index,row] of data.rows.entries()){
      const {fn}=compiled[index];
      if(!row.visible||!fn)continue;
      expressions.push(row.expression.trim());
      for(const name of fn.variables)parameters.add(name);
    }
    const values=[...parameters].sort().map(name=>`${name} = ${data.parameters[name]}`);
    return [expressions.join("\n"),values.join("\n")].filter(Boolean).join("\n\n");
  }
  const equationStatus=find(".copy-equations-status"),equationFallback=find(".copy-equations-fallback");
  find(".download-equations").onclick=()=>{
    const contents=equationText();
    equationFallback.hidden=true;
    if(!contents){equationStatus.textContent="Show a valid equation to download it.";return;}
    const url=URL.createObjectURL(new Blob([contents,"\n"],{type:"text/plain;charset=utf-8"}));
    const link=document.createElement("a");
    link.href=url;
    link.download="noetory-graph-equations.txt";
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),60000);
    equationStatus.textContent="Equations exported.";
  };
  find(".copy-equations").onclick=async()=>{
    const contents=equationText();
    const status=equationStatus,fallback=equationFallback;
    fallback.hidden=true;
    if(!contents){status.textContent="Show a valid equation to copy it.";return;}
    try{
      await navigator.clipboard.writeText(contents);
      status.textContent="Equations copied.";
    }catch{
      fallback.value=contents;
      fallback.hidden=false;
      fallback.focus();fallback.select();
      status.textContent="Copy the selected text.";
    }
  };
  find(".graph-in").onclick=()=>{zoom(zoomStep);emit();};
  find(".graph-out").onclick=()=>{zoom(1/zoomStep);emit();};
  function resetZoom(){
    data.units=defaultZoomUnits;
    draw();emit();
  }
  function resetAxes(){data.center=[0,0];resetZoom();}
  find(".graph-reset-zoom").onclick=resetZoom;
  find(".graph-reset").onclick=resetAxes;
  const restoreView=find(".graph-restore-view");
  let previousPresetView=null;
  function rememberPresetView(){
    previousPresetView={center:[...data.center],units:data.units,gridLines:data.gridLines,axisNumbers:data.axisNumbers};
    restoreView.disabled=false;
  }
  restoreView.onclick=()=>{
    if(!previousPresetView)return;
    Object.assign(data,previousPresetView);
    gridControl.checked=data.gridLines;
    axisNumbers.checked=data.axisNumbers;
    previousPresetView=null;
    restoreView.disabled=true;
    draw();emit();
  };
  unitGridPreset.onclick=()=>{
    rememberPresetView();
    gridControl.checked=data.gridLines=true;
    axisNumbers.checked=data.axisNumbers=true;
    resetAxes();
  };
  quadrantPreset.onclick=()=>{
    rememberPresetView();
    data.units=firstQuadrant.units;
    data.center=[...firstQuadrant.center];
    draw();emit();
  };
  find(".reset-parameters").onclick=()=>{
    data.parameters={};
    delete find(".parameters").dataset.variables;
    parameterFields();
    draw();emit();
  };
  gridControl.onchange=()=>{data.gridLines=gridControl.checked;draw();emit();};
  const toggleLabels=find(".graph-toggle-labels");
  axisNumbers.onchange=()=>{data.axisNumbers=axisNumbers.checked;draw();emit();};
  toggleLabels.onclick=()=>{axisNumbers.checked=!data.axisNumbers;axisNumbers.onchange();};
  boldCurves.onchange=()=>{data.boldCurves=boldCurves.checked;draw();emit();};
  const position=find(".graph-position"),positionX=find(".graph-position-x"),positionY=find(".graph-position-y");
  const positionWidth=find(".graph-position-width"),visibleRange=find(".graph-visible-range");
  function updateVisibleRange(left=toWorld(0,0)[0],right=toWorld(1000,0)[0],bottom=toWorld(0,700)[1],top=toWorld(0,0)[1]){
    if(!position.open)return;
    const [xMin,xMax,yMin,yMax]=[left,right,bottom,top].map(value=>Number(value.toPrecision(6)));
    const text=`x: ${xMin} to ${xMax} · y: ${yMin} to ${yMax}`;
    if(visibleRange.textContent!==text)visibleRange.textContent=text;
  }
  find(".graph-center-origin").onclick=()=>{
    data.center=[0,0];
    [positionX.value,positionY.value]=data.center;
    draw();emit();
    find(".graph-readout").textContent="Center (0, 0)";
    find(".graph-keyboard-status").textContent="Graph centered at the origin.";
  };
  position.ontoggle=()=>{
    if(!position.open)return;
    updateVisibleRange();
    [positionX.value,positionY.value]=data.center;
    positionWidth.value="";
  };
  find(".graph-position-fields").onsubmit=event=>{
    event.preventDefault();
    const center=[positionX.valueAsNumber,positionY.valueAsNumber];
    if(!center.every(value=>Number.isFinite(value)&&Math.abs(value)<=1e8))return;
    const width=positionWidth.valueAsNumber;
    if(positionWidth.value&&(!Number.isFinite(width)||width<0.01||width>50000))return;
    data.center=center;
    if(Number.isFinite(width))data.units=canvas.width/width;
    positionWidth.value="";
    draw();emit();
    const visibleWidth=Number((canvas.width/data.units).toPrecision(8));
    const view=`Center (${center.join(", ")}), width ${visibleWidth} units`;
    find(".graph-readout").textContent=view;
    find(".graph-keyboard-status").textContent=`${view}.`;
  };
  canvas.onkeydown=event=>{
    if(event.altKey||event.ctrlKey||event.metaKey||event.isComposing||pointers.size)return;
    if(event.key==="+"||(!event.shiftKey&&(event.key==="="||event.key==="-"))){
      event.preventDefault();
      zoom(event.key==="-"?1/zoomStep:zoomStep);emit();
      const width=Number((canvas.width/data.units).toPrecision(8));
      find(".graph-readout").textContent=`Width ${width} units`;
      find(".graph-keyboard-status").textContent=`Graph width ${width} units.`;
      return;
    }
    if(event.shiftKey)return;
    const pan=keyboardPan.get(event.key);
    if(event.key==="Home"){
      resetAxes();
    }else if(pan){
      data.center=data.center.map((value,index)=>Math.max(-1e8,Math.min(1e8,value+pan[index]*80/data.units)));
      draw();emit();
    }else return;
    event.preventDefault();
    const center=data.center.map(value=>Number(value.toPrecision(8))).join(", ");
    find(".graph-readout").textContent=`Center (${center})`;
    find(".graph-keyboard-status").textContent=event.key==="Home"?"Axes reset. Center (0, 0).":`Graph center (${center}).`;
  };
  find(".graph-controls").ontoggle=()=>draw();
  const at=event=>{
    const rect=canvas.getBoundingClientRect();return [(event.clientX-rect.left)*1000/rect.width,(event.clientY-rect.top)*700/rect.height];
  };
  const intersectionAt=([x,y])=>{
    const [worldX,worldY]=toWorld(x,y);
    const radius=14*1000/(canvas.clientWidth||1000);
    return nearestGraphIntersection(equations(),{x:worldX,y:worldY},data.units,radius);
  };
  const coordinateReadout=find(".graph-readout");
  function showCoordinates(x,y){
    coordinateReadout.textContent=`(${x.toFixed(2)}, ${y.toFixed(2)})`;
  }
  const nearTap=event=>tap&&Math.hypot(event.clientX-tap.x,event.clientY-tap.y)<8;
  canvas.onwheel=event=>{event.preventDefault();zoom(Math.exp(-event.deltaY*0.0015),at(event));emit();};
  canvas.onpointerdown=event=>{
    if(event.button!==0)return;
    setHover(null);event.preventDefault();pointers.set(event.pointerId,at(event));canvas.setPointerCapture(event.pointerId);drag=null;
    tap=pointers.size===1&&event.pointerType==="touch"?{x:event.clientX,y:event.clientY}:null;
    if(pointers.size===1)drag={point:at(event),center:[...data.center]};
  };
  canvas.onpointermove=event=>{
    const next=at(event);
    showCoordinates(...toWorld(...next));
    if(!pointers.has(event.pointerId)){
      if(event.pointerType!=="touch"&&!event.buttons){
        setHover(intersectionAt(next));
      }
      return;
    }
    if(nearTap(event))return;
    tap=null;
    if(pointers.size===2){
      const prior=pointerMetrics();
      pointers.set(event.pointerId,next);
      const current=pointerMetrics();
      zoom(current.distance/prior.distance,[prior.x,prior.y],[current.x,current.y]);
    }else if(drag){
      data.center=[drag.center[0]-(next[0]-drag.point[0])/data.units,
        drag.center[1]+(next[1]-drag.point[1])/data.units];draw();
    }
    pointers.set(event.pointerId,next);onPreview();
  };
  const finish=event=>{
    if(!pointers.delete(event.pointerId))return;
    const tapped=event.type==="pointerup"&&nearTap(event);
    tap=null;
    drag=null;if(pointers.size===1)drag={point:[...pointers.values()][0],center:[...data.center]};
    if(tapped){
      const point=at(event);
      const intersection=intersectionAt(point);
      setHover(intersection);
      showCoordinates(...(intersection?[intersection.x,intersection.y]:toWorld(...point)));
      return;
    }
    if(event.type==="pointerup"&&event.pointerType==="touch"&&!pointers.size){
      const center=data.center.map(value=>Number(value.toPrecision(6))).join(", ");
      find(".graph-readout").textContent=`Center (${center})`;
    }
    emit();
  };
  canvas.onpointerleave=event=>{if(event.pointerType!=="touch")setHover(null);};
  canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=finish;
  function restore(value){
    previousPresetView=null;
    restoreView.disabled=true;
    traceX=null;
    data=defaultState();
    boldCurves.checked=data.boldCurves=value?.boldCurves===true;
    axisNumbers.checked=data.axisNumbers=value?.axisNumbers!==false;
    gridControl.checked=data.gridLines=value?.gridLines!==false;
    if(value && Array.isArray(value.rows)){
      data.rows=value.rows.slice(0,12).map((row,index)=>({
        expression:typeof row.expression==="string"?row.expression.slice(0,300):"",
        color:/^#[a-f0-9]{6}$/i.test(row.color)?row.color:colors[index%colors.length],visible:row.visible!==false,
        pattern:Object.hasOwn(curvePatterns,row.pattern)?row.pattern:"solid"
      }));
      if(value.center?.length===2 && value.center.every(Number.isFinite))data.center=value.center.map(v=>Math.min(1e8,Math.max(-1e8,v)));
      if(Number.isFinite(value.units))data.units=Math.min(1e5,Math.max(.02,value.units));
      for(const [name,parameterValue] of Object.entries(value.parameters||{})){
        if(/^[a-z]$/.test(name)&&Number.isFinite(parameterValue))data.parameters[name]=Math.min(100,Math.max(-100,parameterValue));
      }
    }
    find(".parameters").dataset.variables="unset";
    fields();draw();refreshTable();
  }
  function snapshot(camera=null){
      const previousHover=hover;
      if(hover)draw();
      const previous=camera?{center:data.center,units:data.units}:null;
      if(camera){data.center=[...camera.center];data.units=camera.units;draw();}
      const output=document.createElement("canvas");output.width=1000;output.height=830;
      const paint=output.getContext("2d");paint.fillStyle="#fff";paint.fillRect(0,0,1000,830);paint.drawImage(canvas,0,0);
      const activeRows=data.rows.filter((row,index)=>row.visible&&compiled[index]?.fn);
      paint.font="600 14px system-ui";
      paint.fillStyle="#263d58";
      paint.fillText(`${activeRows.length} active equation${activeRows.length===1?"":"s"}`,16,722);
      paint.font="16px system-ui";
      activeRows.slice(0,12).forEach((row,index)=>{
        const x=16+(index%3)*330,y=745+Math.floor(index/3)*23;
        paint.strokeStyle=paint.fillStyle=row.color;
        paint.lineWidth=2.6;
        paint.setLineDash(curvePatterns[row.pattern]||curvePatterns.solid);
        paint.beginPath();paint.moveTo(x,y-5);paint.lineTo(x+24,y-5);paint.stroke();
        paint.fillText(row.expression,x+31,y,284);
      });
      if(previous){data.center=previous.center;data.units=previous.units;draw();}
      if(previousHover)setHover(previousHover);
      return output;
  }
  find(".graph-download").onclick=()=>{
    const link=document.createElement("a");
    link.href=snapshot().toDataURL("image/png");
    const title=downloadTitle();
    link.download=title?`paperdesk-${title}-graph.png`:"paperdesk-graph.png";
    document.body.append(link);
    link.click();
    link.remove();
  };
  restore();
  return {getState:()=>clone(data),restore,snapshot};
}
