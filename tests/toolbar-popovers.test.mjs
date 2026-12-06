import {test} from "node:test";
import assert from "node:assert/strict";
import {installToolbarPopovers} from "../public/toolbar-popovers.mjs";

test("toolbar popovers fit the viewport and close when their anchor scrolls out",()=>{
  const toolbar=new EventTarget(),panel=new EventTarget(),view=new EventTarget();
  const viewport={clientWidth:360,clientHeight:260};
  const anchor={left:285,right:350,width:65,top:28,bottom:60};
  let open=true;
  Object.assign(panel,{
    matches:()=>open,
    hidePopover:()=>{open=false;},
    offsetWidth:200,
    style:{},
    get offsetHeight(){return 140;}
  });
  toolbar.ownerDocument={defaultView:view,documentElement:viewport};
  toolbar.getBoundingClientRect=()=>({left:0,right:360});
  toolbar.querySelectorAll=()=>[{popoverTargetElement:panel,getBoundingClientRect:()=>anchor}];

  installToolbarPopovers(toolbar);
  panel.dispatchEvent(new Event("toggle"));
  assert.equal(panel.style.left,"152px");
  assert.equal(panel.style.top,"66px");
  assert.equal(panel.style.maxHeight,"186px");

  Object.assign(anchor,{top:210,bottom:242});
  view.dispatchEvent(new Event("resize"));
  assert.equal(panel.style.top,"64px");
  assert.equal(panel.style.maxHeight,"196px");

  Object.assign(anchor,{left:-65,right:0});
  toolbar.dispatchEvent(new Event("scroll"));
  assert.equal(open,false);
});
