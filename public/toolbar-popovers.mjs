// Keep the browser's top-layer dismissal and keyboard behavior while
// positioning the popup below its trigger independently of toolbar overflow.
export function installToolbarPopovers(toolbar){
  const {documentElement:viewport,defaultView}=toolbar.ownerDocument;
  for(const trigger of toolbar.querySelectorAll("[popovertarget]")){
    const panel=trigger.popoverTargetElement;
    if(!panel)continue;
    const update=()=>{
      if(!panel.matches(":popover-open"))return;
      const anchor=trigger.getBoundingClientRect(),strip=toolbar.getBoundingClientRect();
      if(!anchor.width||anchor.right<=strip.left||anchor.left>=strip.right){
        panel.hidePopover();
        return;
      }
      const edge=8,gap=6;
      const below=viewport.clientHeight-anchor.bottom-gap-edge;
      const above=anchor.top-gap-edge;
      panel.style.maxHeight="";
      const height=panel.offsetHeight;
      const openAbove=below<height&&above>below;
      panel.style.maxHeight=`${Math.max(0,openAbove?above:below)}px`;
      panel.style.left=`${Math.max(edge,Math.min(anchor.left,viewport.clientWidth-panel.offsetWidth-edge))}px`;
      panel.style.top=`${openAbove?anchor.top-gap-panel.offsetHeight:anchor.bottom+gap}px`;
    };
    panel.addEventListener("toggle",()=>{
      if(panel.matches(":popover-open"))update();
      else panel.style.removeProperty("top");
    });
    defaultView.addEventListener("resize",update);
    toolbar.addEventListener("scroll",update,{passive:true});
  }
}
