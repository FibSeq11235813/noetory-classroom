import {createTeacherAccounts} from "./teacher-accounts.mjs";
import {validCoordinatePlane} from "./public/coordinate-plane.mjs";
import {studentToolPolicy,normalizeToolPolicy} from "./public/tool-policy.mjs";
import {defaultClassTimer,updateClassTimer} from "./public/class-timer-state.mjs";
import {createServer} from "node:http";
import {randomBytes,randomInt,createHash,timingSafeEqual} from "node:crypto";
import {mkdirSync,createReadStream} from "node:fs";
import {stat} from "node:fs/promises";
import {resolve,extname,sep,join} from "node:path";
import {fileURLToPath} from "node:url";
import {DatabaseSync} from "node:sqlite";
import {parseArgs} from "node:util";

const publicDir=fileURLToPath(new URL("./public/",import.meta.url));
const dataDir=resolve(process.env.PAPERDESK_DATA || fileURLToPath(new URL("./data/",import.meta.url)));
mkdirSync(dataDir,{recursive:true});
const db=new DatabaseSync(join(dataDir,"classroom.sqlite"));
db.exec(`
  PRAGMA foreign_keys=ON;
  PRAGMA journal_mode=WAL;
  CREATE TABLE IF NOT EXISTS rooms (
    code TEXT PRIMARY KEY, title TEXT NOT NULL, teacher_hash TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS room_decks (
    room TEXT PRIMARY KEY REFERENCES rooms(code) ON DELETE CASCADE,
    digest TEXT NOT NULL, filename TEXT NOT NULL, page INTEGER NOT NULL DEFAULT 1, pdf BLOB NOT NULL
  );
  CREATE TABLE IF NOT EXISTS room_deck_ink (
    room TEXT NOT NULL REFERENCES room_decks(room) ON DELETE CASCADE,
    page INTEGER NOT NULL, marks TEXT NOT NULL, PRIMARY KEY(room,page)
  );
  CREATE TABLE IF NOT EXISTS ended_rooms (code TEXT PRIMARY KEY, ended_at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS slides (
    id INTEGER PRIMARY KEY, room TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
    label TEXT NOT NULL, image BLOB NOT NULL
  );
  CREATE TABLE IF NOT EXISTS submissions (
    id INTEGER PRIMARY KEY, room TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
    slide INTEGER NOT NULL REFERENCES slides(id) ON DELETE CASCADE,
    name TEXT NOT NULL, time INTEGER NOT NULL, image BLOB NOT NULL
  );
  CREATE TABLE IF NOT EXISTS students (
    id TEXT PRIMARY KEY,
    room TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
    name TEXT NOT NULL,
    student_hash TEXT NOT NULL,
    joined INTEGER NOT NULL,
    last_seen INTEGER NOT NULL,
    last_activity INTEGER NOT NULL,
    current_slide INTEGER,
    work_version INTEGER NOT NULL DEFAULT 0,
    board_json TEXT NOT NULL DEFAULT '{}'
  );
  CREATE INDEX IF NOT EXISTS students_room_idx ON students(room, joined);
`);
if(!db.prepare("PRAGMA table_info(slides)").all().some(column=>column.name==="graph"))db.exec("ALTER TABLE slides ADD COLUMN graph TEXT");
if(!db.prepare("PRAGMA table_info(slides)").all().some(column=>column.name==="pdf"))db.exec("ALTER TABLE slides ADD COLUMN pdf BLOB");
if(!db.prepare("PRAGMA table_info(slides)").all().some(column=>column.name==="source_key"))db.exec("ALTER TABLE slides ADD COLUMN source_key TEXT");
db.exec("CREATE UNIQUE INDEX IF NOT EXISTS slide_room_source_idx ON slides(room,source_key)");
if(!db.prepare("PRAGMA table_info(submissions)").all().some(column=>column.name==="work"))db.exec("ALTER TABLE submissions ADD COLUMN work TEXT");
if(!db.prepare("PRAGMA table_info(rooms)").all().some(column=>column.name==="timer"))db.exec("ALTER TABLE rooms ADD COLUMN timer TEXT");
if(!db.prepare("PRAGMA table_info(rooms)").all().some(column=>column.name==="tools"))db.exec("ALTER TABLE rooms ADD COLUMN tools TEXT");
for(const [column,type] of [['participant_id','TEXT'],['rating','TEXT'],['comment','TEXT'],['feedback_time','INTEGER'],['original_share_time','INTEGER']])if(!db.prepare('PRAGMA table_info(submissions)').all().some(c=>c.name===column))db.exec(`ALTER TABLE submissions ADD COLUMN ${column} ${type}`);
if(!db.prepare('PRAGMA table_info(students)').all().some(c=>c.name==='activity_kind'))db.exec("ALTER TABLE students ADD COLUMN activity_kind TEXT NOT NULL DEFAULT 'joined'");
if(!db.prepare("PRAGMA table_info(rooms)").all().some(column=>column.name==="teacher_id"))db.exec("ALTER TABLE rooms ADD COLUMN teacher_id TEXT");
const teacherAccounts=createTeacherAccounts(db);
const shareCooldownMs=5000;
db.exec("CREATE INDEX IF NOT EXISTS submission_student_slide_idx ON submissions(room,participant_id,slide,id DESC)");
const query=Object.fromEntries(Object.entries({
  room:"SELECT * FROM rooms WHERE code=?",
  create:"INSERT INTO rooms(code,title,teacher_hash,teacher_id) VALUES(?,?,?,?)",
  remove:"DELETE FROM rooms WHERE code=?",
  slides:"SELECT id,label,graph,source_key AS sourceKey,CASE WHEN pdf IS NOT NULL THEN 1 ELSE 0 END AS native FROM slides WHERE room=? ORDER BY id",
  addSlide:"INSERT INTO slides(room,label,image,graph,pdf,source_key) VALUES(?,?,?,?,?,?)",
  slideBySource:"SELECT id,label FROM slides WHERE room=? AND source_key=?",
  slide:"SELECT image,pdf FROM slides WHERE room=? AND id=?",
  submissions:`SELECT s.id,s.slide,s.name,s.time,s.participant_id,s.rating,s.comment,s.feedback_time,s.original_share_time
    FROM submissions s WHERE s.room=? AND (s.participant_id IS NULL OR s.id=(
      SELECT id FROM submissions WHERE room=s.room AND participant_id=s.participant_id AND slide=s.slide ORDER BY id DESC LIMIT 1
    )) ORDER BY s.time DESC,s.id DESC`,
  latestSubmission:"SELECT id,time FROM submissions WHERE room=? AND participant_id=? AND slide=? ORDER BY id DESC LIMIT 1",
  updateSubmission:"UPDATE submissions SET name=?,time=?,image=?,work=? WHERE id=?",
  addSubmission:"INSERT INTO submissions(room,slide,name,time,image,work,participant_id,original_share_time) VALUES(?,?,?,?,?,?,?,?)",
  submission:"SELECT image,slide,work FROM submissions WHERE room=? AND id=?",
  students:"SELECT id,name,joined,last_seen,last_activity,current_slide,work_version,activity_kind FROM students WHERE room=? ORDER BY joined",
  student:"SELECT * FROM students WHERE room=? AND id=?",
  addStudent:"INSERT INTO students(id,room,name,student_hash,joined,last_seen,last_activity,current_slide,work_version,board_json) VALUES(?,?,?,?,?,?,?,?,0,'{}')",
  heartbeat:"UPDATE students SET last_seen=?, current_slide=? WHERE room=? AND id=?",
  heartbeatWork:"UPDATE students SET last_seen=?, last_activity=?, current_slide=?, work_version=work_version+1, board_json=? WHERE room=? AND id=?",
  studentWork:"SELECT board_json,work_version,current_slide,last_seen,last_activity,name FROM students WHERE room=? AND id=?"
}).map(([name,sql])=>[name,db.prepare(sql)]));

const types={".webp":"image/webp",".png":"image/png",".jpg":"image/jpeg",".html":"text/html; charset=utf-8",".css":"text/css; charset=utf-8",
  ".js":"text/javascript; charset=utf-8",".mjs":"text/javascript; charset=utf-8",
  ".wasm":"application/wasm",".pdf":"application/pdf"};
const hash=token=>createHash("sha256").update(token).digest("hex");
function bearer(req) {
  return req.headers.authorization?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1]||null;
}
function authorized(req,room){
  if(room.teacher_id)return teacherAccounts.current(req)?.id===room.teacher_id;
  return !teacherAccounts.configured&&legacyAuthorized(req,room);
}
function legacyAuthorized(req,room) {
  const token=bearer(req);
  return !!token && timingSafeEqual(Buffer.from(hash(token)),Buffer.from(room.teacher_hash));
}
function studentAuthorized(req,student) {
  const token=bearer(req);
  return !!token && !!student && timingSafeEqual(Buffer.from(hash(token)),Buffer.from(student.student_hash));
}
function fail(status,message){throw Object.assign(new Error(message),{status});}
function send(res,status,body,type="application/json; charset=utf-8") {
  res.writeHead(status,{"Content-Type":type,"Cache-Control":"no-store"});
  res.end(type.startsWith("application/json")?JSON.stringify(body):body);
}
async function requestBytes(req,max) {
  if (Number(req.headers["content-length"])>max) fail(413,"Request body is too large.");
  const chunks=[];
  let size=0;
  for await (const chunk of req.iterator({destroyOnReturn:false})) {
    size+=chunk.length;
    if(size>max) fail(413,"Request body is too large.");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
async function json(req,max=4096) {
  if (!/^application\/json(?:;|$)/i.test(req.headers["content-type"]||"")) fail(415,"Expected JSON.");
  const bytes=await requestBytes(req,max);
  try { return JSON.parse(bytes.toString("utf8")); }
  catch { fail(400,"Invalid request."); }
}
function label(value,max,fallback) {
  return (typeof value==="string"?value.trim().slice(0,max):"")||fallback;
}
function jpeg(value) {
  if(typeof value!=="string" || !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value))
    fail(400,"Expected a JPEG image.");
  const bytes=Buffer.from(value.slice(23),"base64");
  if(bytes.length>1_800_000) fail(413,"This image is too large.");
  if(bytes.length<16 || bytes[0]!==255 || bytes[1]!==216 || bytes.at(-2)!==255 || bytes.at(-1)!==217)
    fail(400,"Invalid JPEG image.");
  return bytes;
}
function validateObject(mark){
  const validId=value=>typeof value==="string"&&value.length>0&&value.length<=64;
  if(mark.geometryId!==undefined&&(!["point","coordinatePlane"].includes(mark.kind)||!validId(mark.geometryId)))fail(400,"Invalid geometry ID.");
  if(mark.planeLine!==undefined){
    const link=mark.planeLine;
    if(mark.kind!=="line"||mark.arrows!=="both"||mark.points.length!==2||!link||!validId(link.planeId)||!Array.isArray(link.pointIds)||link.pointIds.length!==2||!link.pointIds.every(validId)||link.pointIds[0]===link.pointIds[1])fail(400,"Invalid coordinate-plane line.");
  }
  if(mark.kind==="coordinatePlane"&&(!validCoordinatePlane(mark)||!Number.isFinite(mark.width)||mark.width<=0||mark.width>60||!Number.isFinite(mark.opacity)||mark.opacity<0||mark.opacity>1))fail(400,"Invalid coordinate plane.");
  if(mark.kind!=="text")return;
  if(mark.points.length!==2||typeof mark.text!=="string"||!mark.text.trim()||mark.text.length>3000||!Number.isFinite(mark.fontSize)||mark.fontSize<6||mark.fontSize>100||!['left','center','right'].includes(mark.align)||typeof mark.color!=="string"||!/^#[0-9a-f]{6}$/i.test(mark.color)||mark.points[1].x<=mark.points[0].x||mark.points[1].y<=mark.points[0].y)fail(400,"Invalid text box.");
}
function requireRoom(code){
  const room=query.room.get(code);if(room)return room;
  if(db.prepare("SELECT 1 FROM ended_rooms WHERE code=?").get(code))fail(410,"The teacher ended this class.");
  fail(404,"Class is unavailable. The server may have restarted, or the code may be incorrect.");
}
function studentBoardJson(value) {
  if(!value || typeof value!=="object" || Array.isArray(value) || value.version!==1)fail(400,"Invalid live whiteboard state.");
  if(!["slide","graph"].includes(value.view))fail(400,"Invalid live whiteboard view.");
  if(!Number.isSafeInteger(value.slide)||value.slide<1)fail(400,"Invalid live slide.");
  if(value.view==="graph"){
    if(typeof value.graphImage!=="string" || !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value.graphImage))fail(400,"Invalid graph preview.");
  } else {
    if(!Number.isFinite(value.sourceHeight)||value.sourceHeight<100||value.sourceHeight>10000||
       !Number.isFinite(value.logicalHeight)||value.logicalHeight<value.sourceHeight||value.logicalHeight>12000)fail(400,"Invalid whiteboard dimensions.");
    if(!Array.isArray(value.marks)||value.marks.length>3000)fail(400,"Invalid live annotations.");
    let totalPoints=0;
    const kinds=new Set(["pen","highlighter","line","rect","ellipse","arc","path","image","point","text","coordinatePlane"]);
    for(const mark of value.marks){
      if(!mark||!kinds.has(mark.kind)||!Array.isArray(mark.points)||!mark.points.length)fail(400,"Invalid live annotation.");
      totalPoints+=mark.points.length;
      if(totalPoints>120000||mark.points.some(point=>!point||!Number.isFinite(point.x)||!Number.isFinite(point.y)||Math.abs(point.x)>100000||Math.abs(point.y)>100000))fail(400,"Invalid live annotation points.");
      validateObject(mark);
      if(mark.kind==="image"&&(typeof mark.image!=="string"||!/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(mark.image)))fail(400,"Invalid live snippet image.");
    }
  }
  const text=JSON.stringify(value);
  if(Buffer.byteLength(text)>5_000_000)fail(413,"Live whiteboard state is too large.");
  return text;
}
async function api(req,res,path) {
  const method=req.method;
  if(await teacherAccounts.handle(req,res,path,{send,fail,json,jpeg,legacyAuthorized}))return;
  if(path==="/api/config" && method==="GET")return send(res,200,{activeClassPDF:true,teacherAccounts:teacherAccounts.configured,teacherPasswordRequired:!teacherAccounts.configured&&!!process.env.TEACHER_PASSWORD});
  if(path==="/api/health" && method==="GET")return send(res,200,{ok:true});
  if(path==="/api/rooms" && method==="POST") {
    const body=await json(req);
    if (!body || typeof body!=="object") fail(400,"Invalid request.");
    const account=teacherAccounts.current(req);
    if(teacherAccounts.configured&&!account)fail(401,"Sign in to start a class.");
    if(!teacherAccounts.configured&&process.env.TEACHER_PASSWORD && hash(body.password||"")!==hash(process.env.TEACHER_PASSWORD))fail(403,"Enter the teacher password.");
    const title=label(body.title,90,"Untitled lesson");
    const alphabet="abcdefghjkmnpqrstuvwxyz23456789";
    let code;
    for(let attempt=0;attempt<100;attempt++){
      const candidate=Array.from({length:4},()=>alphabet[randomInt(alphabet.length)]).join("");
      if(!query.room.get(candidate)&&!db.prepare("SELECT 1 FROM ended_rooms WHERE code=?").get(candidate)){code=candidate;break;}
    }
    if(!code)fail(503,"Could not allocate a class code. Please try again.");
    const token=randomBytes(32).toString("base64url");
    query.create.run(code,title,hash(token),account?.id??null);
    return send(res,201,account?{code,title}:{code,title,token});
  }

  const deckMatch=/^\/api\/rooms\/([a-z0-9]{4}|[a-f0-9]{12})\/deck(?:\/(pdf|ink))?$/.exec(path);
  if(deckMatch){
    const [,code,part]=deckMatch;
    if(!authorized(req,requireRoom(code)))fail(403,"Teacher access is required.");
    const deck=db.prepare("SELECT digest,filename,page FROM room_decks WHERE room=?");
    if(method==="GET"&&!part){
      const current=deck.get(code);
      if(!current)return send(res,200,{deck:null});
      const ink=db.prepare("SELECT page,marks FROM room_deck_ink WHERE room=?").all(code);
      return send(res,200,{deck:current,ink:Object.fromEntries(ink.map(row=>[row.page,JSON.parse(row.marks)]))});
    }
    if(method==="GET"&&part==="pdf"){
      const row=db.prepare("SELECT pdf FROM room_decks WHERE room=? AND digest=?").get(code,new URL(req.url,"http://localhost").searchParams.get("digest"));
      if(!row)fail(404,"Saved PDF is unavailable.");
      return send(res,200,row.pdf,"application/pdf");
    }
    if(method==="PUT"&&part==="pdf"){
      if(req.headers["content-type"]!=="application/pdf")fail(415,"Expected a PDF.");
      const pdf=await requestBytes(req,80_000_000);
      if(pdf.subarray(0,5).toString()!=="%PDF-")fail(400,"Expected a PDF.");
      const digest=hash(pdf);
      const filename=label(new URL(req.url,"http://localhost").searchParams.get("filename"),160,"Class PDF");
      if(!authorized(req,requireRoom(code)))fail(403,"Teacher access is required.");
      db.exec("BEGIN IMMEDIATE");
      try{
        if(deck.get(code)?.digest!==digest){
          db.prepare("DELETE FROM room_decks WHERE room=?").run(code);
          db.prepare("INSERT INTO room_decks (room,digest,filename,pdf) VALUES (?,?,?,?)").run(code,digest,filename,pdf);
        }
        db.exec("COMMIT");
      }catch(error){db.exec("ROLLBACK");throw error;}
      return send(res,200,{digest});
    }
    if(method==="DELETE"&&part==="ink"){
      const body=await json(req);
      if(!body?.digest||deck.get(code)?.digest!==body.digest)fail(409,"This class has a different saved PDF.");
      db.prepare("DELETE FROM room_deck_ink WHERE room=?").run(code);
      return send(res,200,{saved:true});
    }
    if(method==="PATCH"&&(!part||part==="ink")){
      const body=await json(req,5_000_000);
      if(!body||!Number.isSafeInteger(body.page)||body.page<1||body.page>99_999_999)fail(400,"Invalid PDF page.");
      if(part&&!Array.isArray(body.marks))fail(400,"Invalid PDF annotations.");
      if(deck.get(code)?.digest!==body.digest||typeof body.digest!=="string")fail(409,"This class has a different saved PDF.");
      if(part){
        db.prepare("INSERT INTO room_deck_ink VALUES(?,?,?) ON CONFLICT(room,page) DO UPDATE SET marks=excluded.marks").run(code,body.page,JSON.stringify(body.marks));
      }else db.prepare("UPDATE room_decks SET page=? WHERE room=?").run(body.page,code);
      return send(res,200,{saved:true});
    }
    fail(405,"Unsupported saved PDF request.");
  }

  const studentMatch=/^\/api\/rooms\/([a-z0-9]{4}|[a-f0-9]{12})\/students(?:\/([a-f0-9]{24})(?:\/(heartbeat|work|feedback))?)?$/i.exec(path);
  if(studentMatch) {
    const [,rawCode,studentId,action]=studentMatch;
    const code=rawCode.toLowerCase();
    const room=requireRoom(code);
    const teacher=authorized(req,room);

    if(method==="POST" && !studentId) {
      const body=await json(req);
      if(!body || typeof body!=="object") fail(400,"Invalid request.");
      const name=label(body.name,50,"Student");
      const id=randomBytes(12).toString("hex");
      const token=randomBytes(32).toString("base64url");
      const now=Date.now();
      query.addStudent.run(id,code,name,hash(token),now,now,now,null);
      return send(res,201,{id,name,token});
    }

    const student=studentId?query.student.get(code,studentId):null;
    if(studentId && !student) fail(404,"Student session was not found.");

    if(method==="GET" && !studentId) {
      if(!teacher&&!teacherAccounts.canMonitor(req,room)) fail(403,"Teacher access is required.");
      return send(res,200,{students:query.students.all(code),serverTime:Date.now()});
    }

    if(method==="GET" && studentId && action==="work") {
      if(!teacher&&!teacherAccounts.canMonitor(req,room)) fail(403,"Teacher access is required.");
      const row=query.studentWork.get(code,studentId);
      let board=null;
      try { board=row.board_json&&row.board_json!=="{}"?JSON.parse(row.board_json):null; } catch {}
      return send(res,200,{id:studentId,name:row.name,workVersion:row.work_version,currentSlide:row.current_slide,
        lastSeen:row.last_seen,lastActivity:row.last_activity,board,serverTime:Date.now()});
    }

    if(method==="GET" && studentId && action==="feedback"){
      if(!studentAuthorized(req,student))fail(403,"Student access is required.");
      return send(res,200,{feedback:db.prepare("SELECT id,slide,time,rating,comment,feedback_time FROM submissions WHERE room=? AND participant_id=? AND feedback_time IS NOT NULL ORDER BY feedback_time DESC").all(code,studentId)});
    }
    if(method==="POST" && studentId && action==="heartbeat") {
      if(!studentAuthorized(req,student)) fail(403,"Student access is required.");
      const body=await json(req,5_500_000);
      if(!body || typeof body!=="object") fail(400,"Invalid request.");
      const slide=body.currentSlide===null||body.currentSlide===undefined?null:Number(body.currentSlide);
      if(slide!==null && (!Number.isSafeInteger(slide)||!query.slide.get(code,slide))) fail(404,"Slide is unavailable.");
      const now=Date.now();
      if(body.activity!==undefined&&!['none','writing','graph','navigating','interacting','shared'].includes(body.activity))fail(400,"Invalid activity type.");
      if(body.board!==undefined){
        query.heartbeatWork.run(now,now,slide,studentBoardJson(body.board),code,studentId);
      } else {
        query.heartbeat.run(now,slide,code,studentId);
      }
      // New clients distinguish actual interaction from uploading a board or joining.
      if(body.activity!==undefined){
        const allowed=['writing','graph','navigating','interacting','shared'];
        if(body.activity==='none'){if(body.board!==undefined)db.prepare('UPDATE students SET last_activity=? WHERE room=? AND id=?').run(student.last_activity,code,studentId);}
        else if(allowed.includes(body.activity))db.prepare('UPDATE students SET last_activity=?,activity_kind=? WHERE room=? AND id=?').run(now,body.activity,code,studentId);
        else fail(400,'Invalid activity type.');
      }
      const updated=query.student.get(code,studentId);
      return send(res,200,{seen:true,workVersion:updated.work_version,serverTime:now});
    }

    fail(405,"Method is unavailable.");
  }
    const match=/^\/api\/rooms\/([a-z0-9]{4}|[a-f0-9]{12})(?:\/(slides|submissions)(?:\/([1-9]\d{0,12})(?:\/(pdf|work))?)?)?$/i.exec(path);
  if(!match) fail(404,"Unknown endpoint.");
  const [,rawCode,section,id,format]=match;
  const code=rawCode.toLowerCase();
  if(format&& !((section==="slides"&&format==="pdf")||(section==="submissions"&&format==="work")))fail(404,"Unknown endpoint.");
  const room=requireRoom(code);
  const teacher=authorized(req,room);
  if(!section && method==="GET") return send(res,200,{code,title:room.title,slides:query.slides.all(code).map(slide=>({...slide,graph:slide.graph?JSON.parse(slide.graph):null})),teacher,tools:studentToolPolicy(room.tools?JSON.parse(room.tools):null),timer:room.timer?JSON.parse(room.timer):defaultClassTimer(),serverTime:Date.now()});
  if(!section && method==="PATCH") {
    if(!teacher)fail(403,"Only the teacher can change class controls.");
    const body=await json(req,4096);
    const current=query.room.get(code);
    if(!current)fail(404,"Class session was not found.");
    if(body?.tools!==undefined){
      let tools;try{tools=normalizeToolPolicy(body.tools);}catch(error){fail(400,error.message);}
      db.prepare("UPDATE rooms SET tools=? WHERE code=?").run(JSON.stringify(tools),code);
      return send(res,200,{tools,serverTime:Date.now()});
    }
    const now=Date.now();let timer;
    try{timer=updateClassTimer(current.timer?JSON.parse(current.timer):defaultClassTimer(),body?.timer||{},now);}catch(error){fail(400,error.message);}
    db.prepare("UPDATE rooms SET timer=? WHERE code=?").run(JSON.stringify(timer),code);
    return send(res,200,{timer,serverTime:Date.now()});
  }
  if(!section && method==="DELETE") {
    if(!teacher) fail(403,"Teacher access is required.");
    db.exec("BEGIN IMMEDIATE");
    try{db.prepare("INSERT INTO ended_rooms(code,ended_at) VALUES(?,?)").run(code,Date.now());query.remove.run(code);db.exec("COMMIT");}catch(error){db.exec("ROLLBACK");throw error;}
    teacherAccounts.forgetRoom(code);
    return send(res,200,{ended:true});
  }
  if(section==="slides" && method==="POST" && !id) {
    if(!teacher) fail(403,"Teacher access is required.");
    const body=await json(req,14_500_000);
    if (!body || typeof body!=="object") fail(400,"Invalid request.");
    const sourceKey=body.sourceKey??null;
    if(sourceKey!==null&&(typeof sourceKey!=="string"||!/^([a-f0-9]{64}|board-[a-f0-9-]{36}):[1-9][0-9]{0,7}$/.test(sourceKey)))fail(400,"Invalid slide source.");
    if(sourceKey){
      const existing=query.slideBySource.get(code,sourceKey);
      if(existing)return send(res,200,{...existing,existing:true});
    }
    let pdf=null;
    if(body.pdf!=null){
      if(typeof body.pdf!=="string" || !/^[A-Za-z0-9+/]+={0,2}$/.test(body.pdf))fail(400,"Invalid PDF data.");
      pdf=Buffer.from(body.pdf,"base64");
      if(pdf.length>8*1024*1024)fail(413,"This native PDF page exceeds the 8 MB upload limit.");
      if(pdf.subarray(0,5).toString()!=="%PDF-")fail(400,"Expected a PDF page.");
    }
    const image=jpeg(body.image), slideLabel=label(body.label,90,"Revealed slide");
    if(!query.room.get(code)) fail(404,"Class session has ended.");
    if(query.slides.all(code).length>=100) fail(409,"This room already has 100 slides.");
    const {lastInsertRowid}=query.addSlide.run(code,slideLabel,image,body.graph?JSON.stringify(body.graph):null,pdf,sourceKey);
    return send(res,201,{id:Number(lastInsertRowid),label:slideLabel});
  }
  if(section==="slides" && method==="GET" && id) {
    const row=query.slide.get(code,Number(id));
    if(!row) fail(404,"Slide has not been revealed in this room.");
    if(format==="pdf"&&!row.pdf)fail(404,"This older slide has no native PDF source.");
    return send(res,200,format==="pdf"?row.pdf:row.image,format==="pdf"?"application/pdf":"image/jpeg");
  }
  if(section==="submissions" && method==="POST" && !id) {
    const body=await json(req,6_000_000);
    if (!body || typeof body!=="object") fail(400,"Invalid request.");
    if(!Number.isSafeInteger(body.slide) || !query.slide.get(code,body.slide)) fail(404,"Slide is unavailable.");
    const participant=typeof body.participantId==="string"?query.student.get(code,body.participantId):null;
    if(!studentAuthorized(req,participant))fail(403,"Join the class before sharing work.");
    const previous=query.latestSubmission.get(code,participant.id,body.slide);
    const time=Date.now();
    if(previous&&time-previous.time<shareCooldownMs){
      const seconds=Math.ceil((shareCooldownMs-(time-previous.time))/1000);
      res.setHeader("Retry-After",seconds);
      fail(429,`Wait ${seconds} more second${seconds===1?"":"s"} before sharing this slide again.`);
    }
    if(!previous&&query.submissions.all(code).length>=500)fail(409,"This room already has 500 submissions.");
    let work=null;
    if(body.work!==undefined){
      const value=body.work;
      if(!value||value.version!==1||!["slide","graph"].includes(value.type))fail(400,"Invalid shared work.");
      const encoded=JSON.stringify(value);
      if(encoded.length>3_000_000)fail(413,"Shared annotations are too large.");
      if(value.type==="slide"){
        if(!Array.isArray(value.marks)||value.marks.length>3000)fail(400,"Invalid annotations.");
        let totalPoints=0;
        for(const mark of value.marks){
          if(!mark||!["pen","highlighter","line","rect","ellipse","arc","path","image","point","text","coordinatePlane"].includes(mark.kind)||!Array.isArray(mark.points)||!mark.points.length)fail(400,"Invalid annotation.");
          if(["line","rect","ellipse","image"].includes(mark.kind)&&mark.points.length!==2)fail(400,"Invalid shape points.");
          totalPoints+=mark.points.length;
          if(totalPoints>100000||mark.points.some(p=>!p||!Number.isFinite(p.x)||!Number.isFinite(p.y)||Math.abs(p.x)>100000||Math.abs(p.y)>100000))fail(400,"Invalid annotation points.");
          if(!Number.isFinite(mark.width)||mark.width<=0||mark.width>60||!Number.isFinite(mark.opacity)||mark.opacity<0||mark.opacity>1)fail(400,"Invalid annotation style.");
          validateObject(mark);
          if(mark.kind==="image"&&(typeof mark.image!=="string"||!/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(mark.image)))fail(400,"Invalid snippet image.");
          if(mark.kind==="arc"&&(!Number.isFinite(mark.radius)||mark.radius<0||mark.radius>10000||!Number.isFinite(mark.start)||!Number.isFinite(mark.sweep)||Math.abs(mark.sweep)>Math.PI*2+.01))fail(400,"Invalid arc.");
        }
      }
      work=encoded;
    }
    const image=jpeg(body.image);
    if(previous){
      query.updateSubmission.run(participant.name,time,image,work,previous.id);
      return send(res,200,{shared:true,updated:true,id:previous.id});
    }
    const result=query.addSubmission.run(code,body.slide,participant.name,time,image,work,participant.id,time);
    return send(res,201,{shared:true,updated:false,id:Number(result.lastInsertRowid)});
  }
  if(section==="submissions" && method==="PATCH" && id && !format){
    if(!teacher)fail(403,"Teacher access is required.");
    const body=await json(req,8000);if(!body||!['','up','down'].includes(body.rating)||typeof body.comment!=='string'||body.comment.length>1000)fail(400,'Invalid feedback.');
    const item=db.prepare("SELECT participant_id,time FROM submissions WHERE room=? AND id=?").get(code,Number(id));
    if(!item)fail(404,"Submission was not found.");
    if(body.submissionTime!==undefined&&body.submissionTime!==item.time)fail(409,"The student updated this slide. Close and reopen it to review the latest work.");
    const time=Date.now();
    db.prepare("UPDATE submissions SET rating=?,comment=?,feedback_time=? WHERE room=? AND id=?").run(body.rating,body.comment.trim(),time,code,Number(id));
    return send(res,200,{saved:true,delivered:!!item.participant_id,feedback_time:time});
  }
  if(section==="submissions" && method==="GET") {
    if(!teacher) fail(403,"Teacher access is required.");
    if(!id) return send(res,200,{submissions:query.submissions.all(code)});
    const row=query.submission.get(code,Number(id));
    if(!row) fail(404,"Submission was not found.");
    if(format==="work")return send(res,200,{slide:row.slide,native:!!query.slide.get(code,row.slide)?.pdf,work:row.work?JSON.parse(row.work):null});
    return send(res,200,row.image,"image/jpeg");
  }
  fail(405,"Method is unavailable.");
}
async function staticFile(req,res,path) {
  if(!["GET","HEAD"].includes(req.method)) fail(405,"Method is unavailable.");
  const relative=["/","/teach","/teach/","/join","/join/"].includes(path)?"index.html":decodeURIComponent(path.slice(1));
  const file=resolve(publicDir,relative);
  if(!file.startsWith(resolve(publicDir)+sep)) fail(404,"Not found.");
  const info=await stat(file).catch(()=>null);
  if(!info?.isFile()) fail(404,"Not found.");
  res.writeHead(200,{"Content-Type":types[extname(file)]||"application/octet-stream",
    "Content-Length":info.size,"Cache-Control":path.startsWith("/vendor/")?"public, max-age=86400":"no-cache"});
  if(req.method==="HEAD") res.end(); else createReadStream(file).pipe(res);
}
const server=createServer(async(req,res)=>{
  res.setHeader("X-Content-Type-Options","nosniff");
  res.setHeader("Referrer-Policy","no-referrer");
  try {
    const path=new URL(req.url,"http://localhost").pathname;
    const demoPage=path==="/outfit-trail.html"||path==="/equation-balance.html";
    const ancestors=demoPage?"'self'":"'none'";
    const inlineStyles=demoPage||path==="/present.html"?"style-src-attr 'unsafe-inline'; ":"";
    res.setHeader("Content-Security-Policy",`default-src 'self'; img-src 'self' blob: data:; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; ${inlineStyles}object-src 'none'; base-uri 'none'; frame-ancestors ${ancestors}; font-src 'self' blob: data:`);
    if(path.startsWith("/api/")) await api(req,res,path);
    else await staticFile(req,res,path);
  } catch(error) {
    if(!error.status) console.error(error);
    if(!res.headersSent) send(res,error.status||500,{error:error.status?error.message:"Server error."});
    else res.destroy();
  }
});
server.requestTimeout=20_000;
const {values}=parseArgs({options:{host:{type:"string"},port:{type:"string"},strictPort:{type:"boolean"}}});
const host=values.host||process.env.HOST||"127.0.0.1";
const port=Number(values.port||process.env.PORT||4170);
server.listen(port,host,()=>console.log(`Paperdesk Classroom at http://${host}:${server.address().port}`));
