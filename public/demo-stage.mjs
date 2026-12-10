const demos={
  outfit:{title:"The Outfit Trail",url:"/outfit-trail.html",css:"/outfit-trail.css"},
  balance:{title:"Equation Balance",url:"/equation-balance.html",css:"/equation-balance.css"}
};

export function mountDemoStage({toolbar,cubby,stage,project,openScreen}){
  const frames=new Map();
  let active=null,snapshot=null,observer=null,pending=0;
  const toggle=toolbar.querySelector("#demoToggle");
  const title=stage.querySelector("h2");
  const showButton=stage.querySelector("[data-open-screen]");
  const stopButton=stage.querySelector("[data-stop-demo]");
  function setCubby(open,focus=false){
    cubby.hidden=!open;
    toggle.setAttribute("aria-expanded",String(open));
    if(focus)(open?cubby.querySelector("[data-demo]"):toggle).focus({preventScroll:true});
  }
  toggle.onclick=event=>setCubby(cubby.hidden,event.detail===0);
  cubby.querySelector("[data-close-demos]").onclick=()=>setCubby(false,true);
  function capture(){
    pending=0;
    const frame=frames.get(active),doc=frame?.contentDocument;
    if(!doc||!doc.body||!doc.querySelector("link[rel=stylesheet]"))return;
    const body=doc.body.cloneNode(true);
    body.querySelectorAll("script,.drag-preview").forEach(node=>node.remove());
    const values=doc.querySelectorAll("input,select");
    body.querySelectorAll("input,select").forEach((node,index)=>{
      const source=values[index];
      if(node.tagName==="INPUT"){
        node.setAttribute("value",source.value);
        node.toggleAttribute("checked",source.checked);
      }else for(const option of node.options)option.toggleAttribute("selected",option.value===source.value);
    });
    snapshot={type:"demo-stage",key:active,title:demos[active].title,
      html:body.innerHTML,width:frame.clientWidth,height:frame.clientHeight,scroll:doc.defaultView.scrollY};
    project(snapshot);
  }
  const queue=()=>{if(active&&!pending)pending=requestAnimationFrame(capture);};
  const watch=frame=>{
    observer?.disconnect();
    const doc=frame.contentDocument;
    if(!doc?.querySelector("style"))return;
    observer=new MutationObserver(queue);
    observer.observe(doc.body,{attributes:true,childList:true,subtree:true,characterData:true});
    const view=doc.defaultView;
    for(const [target,event] of [[doc,"input"],[doc,"change"],[view,"scroll"],[view,"resize"]]){
      target.removeEventListener(event,queue);target.addEventListener(event,queue,{passive:true});
    }
    queue();
  };
  for(const button of cubby.querySelectorAll("[data-demo]"))button.onclick=()=>{
    const key=button.dataset.demo,demo=demos[key];
    if(!demo)return;
    active=key;
    title.textContent=demo.title;
    setCubby(false);
    stage.hidden=false;
    observer?.disconnect();
    snapshot=null;
    for(const [id,frame] of frames)frame.hidden=id!==key;
    if(!frames.has(key)){
      const frame=document.createElement("iframe");
      frame.title=demo.title;
      frame.addEventListener("load",()=>{if(active===key)watch(frame);});
      frame.src=demo.url;frames.set(key,frame);stage.append(frame);
    }else watch(frames.get(key));
    showButton.focus({preventScroll:true});
  };
  function stop(restoreFocus=true){
    if(!active)return;
    active=null;snapshot=null;observer?.disconnect();
    stage.hidden=true;
    project({type:"demo-stage"});
    if(restoreFocus)toggle.focus({preventScroll:true});
  }
  stopButton.onclick=()=>stop();
  showButton.onclick=()=>{openScreen();if(snapshot)project(snapshot);};
  stage.addEventListener("keydown",event=>{if(event.key==="Escape"){event.stopPropagation();stop();}});
  cubby.addEventListener("keydown",event=>{if(event.key==="Escape"){event.stopPropagation();setCubby(false,true);}});
  return {snapshot:()=>snapshot,stop};
}

export function createDemoProjection(frame){
  let state=null,style=null;
  function fit(){
    if(!state)return;
    const scale=Math.min(innerWidth/state.width,innerHeight/state.height);
    frame.style.width=state.width+"px";frame.style.height=state.height+"px";
    frame.style.transform=`translate(-50%,-50%) scale(${scale})`;
  }
  window.addEventListener("resize",fit);
  return data=>{
    if(!Object.hasOwn(demos,data.key)||!data.html||!(data.width>0&&data.height>0)){
      state=null;frame.hidden=true;return;
    }
    state=data;
    const doc=frame.contentDocument;
    const body=doc.body;
    if(style!==data.key){
      const sheet=doc.createElement("link");
      sheet.rel="stylesheet";sheet.href=demos[data.key].css;
      doc.head.replaceChildren(sheet);
      style=data.key;
    }
    const next=doc.createElement("template");next.innerHTML=data.html;
    // Retain the physical beam and suspension so a weight change animates on both screens.
    const machine=body.querySelector("#machine"),incoming=next.content.querySelector("#machine");
    if(machine&&incoming){
      machine.style.cssText=incoming.style.cssText;
      for(const id of ["left-stack","right-stack","neon"]){
        const part=machine.querySelector("#"+id),replacement=incoming.querySelector("#"+id);
        if(part&&replacement&&part.innerHTML!==replacement.innerHTML)part.replaceChildren(...replacement.childNodes);
      }
      const previous=body.querySelector("#lab"),updated=next.content.querySelector("#lab");
      previous.toggleAttribute("data-unbalanced",updated.hasAttribute("data-unbalanced"));
      for(const child of Array.from(updated.children)){
        if(child===incoming)continue;
        const old=previous.children[Array.from(updated.children).indexOf(child)];
        if(old&&old.outerHTML!==child.outerHTML)old.replaceWith(child.cloneNode(true));
      }
    }else body.replaceChildren(next.content);
    frame.title=data.title;frame.hidden=false;fit();
    frame.contentWindow.scrollTo(0,data.scroll);
  };
}
