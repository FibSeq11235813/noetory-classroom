export function mountOwnerMonitor({api,renderStudentBoard}){
  const $=id=>document.getElementById(id);
  const dialog=$("ownerViewer"),select=$("ownerBoardSelect");
  let selectedRoom=null,loadingList=false,loadingBoard=false,revision=0;
  async function refreshList(){
    if(loadingList||$("ownerLiveClassrooms").hidden||document.hidden)return;
    loadingList=true;
    try{
      const {teachers}=await api("/api/teacher/monitor");
      const list=$("ownerTeacherList"),key=JSON.stringify(teachers);
      if(list.dataset.key!==key){
        const grouped=teachers.map(teacher=>{
          const entry=document.createElement("li");
          entry.append(document.createTextNode(teacher.email+(teacher.classes.length?" · Teaching now":" · Not teaching")));
          for(const room of teacher.classes){
            const control=document.createElement("button");
            control.type="button";control.textContent="View "+room.title;
            control.onclick=()=>open(room);
            entry.append(" ",control);
          }
          return entry;
        });
        const items=document.createElement("ul");items.append(...grouped);list.replaceChildren(items);list.dataset.key=key;
      }
      $("ownerMonitorStatus").textContent="";
    }catch(error){$("ownerMonitorStatus").textContent=error.message;}
    finally{loadingList=false;}
  }
  function open(room){
    selectedRoom=room.code;revision++;
    $("ownerViewerTitle").textContent=room.title;
    select.replaceChildren(new Option("Teacher","teacher"));
    clearBoard("Loading whiteboard…");
    if(!dialog.open)dialog.showModal();
    void refreshBoard();
  }
  function clearBoard(message){
    $("ownerTeacherBoard").hidden=true;
    $("ownerStudentBoard").hidden=true;
    $("ownerViewerStatus").textContent=message;
  }
  async function refreshBoard(){
    if(loadingBoard||!dialog.open||!selectedRoom||document.hidden)return;
    loadingBoard=true;
    const room=selectedRoom,current=revision;
    try{
      const [teacher,roster]=await Promise.all([
        api(`/api/teacher/monitor/${room}`),
        api(`/api/rooms/${room}/students`)
      ]);
      if(current!==revision)return;
      const choice=select.value;
      const options=[["Teacher","teacher"],...roster.students.map(student=>[student.name,student.id])];
      if(JSON.stringify(options)!==select.dataset.options){
        select.replaceChildren(...options.map(([name,id])=>new Option(name,id)));
        select.value=options.some(([,id])=>id===choice)?choice:"teacher";
        select.dataset.options=JSON.stringify(options);
      }
      if(select.value==="teacher"){
        if(teacher.image){
          $("ownerTeacherBoard").src=teacher.image;
          $("ownerTeacherBoard").hidden=false;
          $("ownerStudentBoard").hidden=true;
          $("ownerViewerStatus").textContent="";
        }else clearBoard("Waiting for the teacher to open a whiteboard.");
      }else{
        const {board}=await api(`/api/rooms/${room}/students/${select.value}/work`);
        if(current!==revision)return;
        const buffer=document.createElement("canvas");
        await renderStudentBoard(buffer,board,900,room);
        if(current!==revision)return;
        const canvas=$("ownerStudentBoard");
        canvas.width=buffer.width;canvas.height=buffer.height;
        canvas.getContext("2d").drawImage(buffer,0,0);
        canvas.hidden=false;$("ownerTeacherBoard").hidden=true;$("ownerViewerStatus").textContent="";
      }
    }catch(error){if(current===revision)clearBoard(error.message);}
    finally{
      loadingBoard=false;
      if(current!==revision&&dialog.open)void refreshBoard();
    }
  }
  select.onchange=()=>{revision++;clearBoard("Loading whiteboard…");void refreshBoard();};
  dialog.onclose=()=>{selectedRoom=null;revision++;delete select.dataset.options;clearBoard("");};
  $("ownerLiveClassrooms").hidden=false;
  void refreshList();
  setInterval(()=>{void refreshList();void refreshBoard();},4000);
}
