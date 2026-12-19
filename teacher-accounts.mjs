import {createHash,randomBytes} from "node:crypto";

const digest=value=>createHash("sha256").update(value).digest("hex");
const cookieName="noetory_teacher";
const preferenceNames=new Set(["appearance","defaultFrame","studentTools"]);
const emails=value=>new Set((value??"").split(",").map(item=>item.trim().toLowerCase()).filter(Boolean));

export function createTeacherAccounts(db){
  const configured=process.env.NOETORY_TEACHER_ACCOUNTS==="1";
  const allowed=emails(process.env.NOETORY_TEACHER_EMAILS),owners=emails(process.env.NOETORY_OWNER_EMAILS);
  const authKey=process.env.NOETORY_SUPABASE_PUBLISHABLE_KEY;
  const authURL=configured?new URL(process.env.NOETORY_SUPABASE_URL):null;
  const site=configured?new URL(process.env.NOETORY_ORIGIN):null;
  const development=site?.protocol==="http:"&&["localhost","127.0.0.1"].includes(site?.hostname);
  if(configured&&(!authKey||(!allowed.size&&!owners.size)||(!development&&site.protocol!=="https:")||authURL.protocol!=="https:")){
    throw new Error("Configure teacher accounts with an HTTPS origin, a Supabase URL and publishable key, and invited teacher emails.");
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS teacher_accounts (id TEXT PRIMARY KEY,email TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS teacher_sessions (
      token_hash TEXT PRIMARY KEY, teacher_id TEXT NOT NULL REFERENCES teacher_accounts(id), expires INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS teacher_preferences (
      teacher_id TEXT NOT NULL REFERENCES teacher_accounts(id), name TEXT NOT NULL, value TEXT NOT NULL,
      PRIMARY KEY(teacher_id,name)
    );
  `);
  const liveBoards=new Map();
  const liveWindow=45000;
  const activeBoard=code=>{
    const entry=liveBoards.get(code);
    return entry&&Date.now()-entry.seen<liveWindow?entry:null;
  };
  const isOwner=req=>owners.has(current(req)?.email);
  const getSession=db.prepare(`SELECT a.id,a.email FROM teacher_sessions s JOIN teacher_accounts a ON a.id=s.teacher_id
    WHERE s.token_hash=? AND s.expires>?`);
  const getPrefs=db.prepare("SELECT name,value FROM teacher_preferences WHERE teacher_id=?");
  const setPref=db.prepare("INSERT INTO teacher_preferences VALUES(?,?,?) ON CONFLICT(teacher_id,name) DO UPDATE SET value=excluded.value");
  const remove=db.prepare("DELETE FROM teacher_sessions WHERE token_hash=?");
  const permitted=email=>allowed.has(email)||owners.has(email);
  function token(req){return req.headers.cookie?.match(/(?:^|;\s*)noetory_teacher=([A-Za-z0-9_-]{43})(?:;|$)/)?.[1];}
  function current(req){
    if(!configured)return null;
    if(!["GET","HEAD"].includes(req.method)&&req.headers.origin!==site.origin)return null;
    const raw=token(req);
    const account=raw?getSession.get(digest(raw),Date.now()):null;
    return account&&permitted(account.email)?account:null;
  }
  function setCookie(res,value,age){
    res.setHeader("Set-Cookie",`${cookieName}=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}${development?"":"; Secure"}`);
  }
  async function handle(req,res,path,{send,fail,json,jpeg,legacyAuthorized}){
    if(!path.startsWith("/api/teacher/"))return false;
    if(!configured)fail(404,"Teacher accounts are unavailable.");
    if(req.method!=="GET"&&req.headers.origin!==site.origin)fail(403,"Open Classroom directly to make this change.");
    if(path==="/api/teacher/login"&&req.method==="POST"){
      const body=await json(req);
      const email=typeof body?.email==="string"?body.email.trim().toLowerCase():"";
      const password=body?.password;
      if(!email||typeof password!=="string"||!password||password.length>512)fail(400,"Enter your email and password.");
      let result;
      try{
        result=await fetch(new URL("/auth/v1/token?grant_type=password",authURL),
          {method:"POST",headers:{apikey:authKey,"Content-Type":"application/json"},body:JSON.stringify({email,password}),signal:AbortSignal.timeout(8000),redirect:"error"});
      }catch{fail(503,"The sign-in service is unavailable. Try again shortly.");}
      if(result.status===429)fail(429,"Too many sign-in attempts. Try again shortly.");
      if(result.status>=500)fail(503,"The sign-in service is unavailable. Try again shortly.");
      if(!result.ok)fail(403,"Sign-in failed. Check your credentials and invitation.");
      const data=await result.json();
      if(!data.user?.id||data.user.email?.toLowerCase()!==email||!permitted(email))fail(403,"Sign-in failed. Check your credentials and invitation.");
      const id=data.user.id,newToken=randomBytes(32).toString("base64url");
      const age=8*60*60,now=Date.now();
      db.prepare("INSERT INTO teacher_accounts VALUES(?,?) ON CONFLICT(id) DO UPDATE SET email=excluded.email").run(id,email);
      db.prepare("DELETE FROM teacher_sessions WHERE expires<=?").run(now);
      const previousToken=token(req);
      if(previousToken)remove.run(digest(previousToken));
      db.prepare("INSERT INTO teacher_sessions VALUES(?,?,?)").run(digest(newToken),id,now+age*1000);
      setCookie(res,newToken,age);send(res,200,{signedIn:true});return true;
    }
    const account=current(req);
    if(!account)fail(401,"Sign in to Teacher Dashboard.");
    if(path==="/api/teacher/heartbeat"&&req.method==="POST"){
      const body=await json(req,1_000_000);
      const room=typeof body?.code==="string"?db.prepare("SELECT teacher_id FROM rooms WHERE code=?").get(body.code):null;
      if(room?.teacher_id!==account.id)fail(403,"This class belongs to another teacher.");
      if(body.image!==null)jpeg(body.image);
      const now=Date.now();
      for(const [code,entry] of liveBoards)if(now-entry.seen>=liveWindow)liveBoards.delete(code);
      liveBoards.set(body.code,{seen:now,image:body.image});
      send(res,200,{seen:true});return true;
    }
    if(path==="/api/teacher/monitor"&&req.method==="GET"){
      if(!isOwner(req))fail(403,"Owner access is required.");
      const teachers=db.prepare("SELECT id,email FROM teacher_accounts ORDER BY email").all().filter(teacher=>permitted(teacher.email));
      const classes=db.prepare("SELECT code,title,teacher_id FROM rooms WHERE teacher_id IS NOT NULL").all();
      send(res,200,{teachers:teachers.map(teacher=>({
        email:teacher.email,classes:classes.filter(room=>room.teacher_id===teacher.id&&activeBoard(room.code))
          .map(({code,title})=>({code,title}))
      }))});return true;
    }
    const monitored=/^\/api\/teacher\/monitor\/([a-z0-9]{4}|[a-f0-9]{12})$/.exec(path);
    if(monitored&&req.method==="GET"){
      if(!isOwner(req))fail(403,"Owner access is required.");
      const code=monitored[1];
      const room=db.prepare("SELECT title,teacher_id FROM rooms WHERE code=?").get(code),entry=activeBoard(code);
      if(!room?.teacher_id||!entry)fail(404,"This classroom is no longer live.");
      send(res,200,{title:room.title,image:entry.image});return true;
    }
    if(path==="/api/teacher/logout"&&req.method==="POST"){
      remove.run(digest(token(req)));setCookie(res,"",0);send(res,200,{signedOut:true});return true;
    }
    if(path==="/api/teacher/dashboard"&&req.method==="GET"){
      const classes=db.prepare("SELECT code,title FROM rooms WHERE teacher_id=? ORDER BY rowid DESC").all(account.id);
      const preferences=Object.fromEntries(getPrefs.all(account.id).map(({name,value})=>[name,JSON.parse(value)]));
      send(res,200,{...account,owner:owners.has(account.email),classes,preferences});return true;
    }
    if(path==="/api/teacher/preferences"&&req.method==="PATCH"){
      const body=await json(req);
      if(!preferenceNames.has(body?.name)||body.value===undefined)fail(400,"Invalid preference.");
      const value=body.value;
      if(body.name==="appearance"?typeof value!=="string":value!==null&&(typeof value!=="object"||Array.isArray(value)))fail(400,"Invalid preference value.");
      setPref.run(account.id,body.name,JSON.stringify(value));send(res,200,{saved:true});return true;
    }
    if(path==="/api/teacher/claim"&&req.method==="POST"){
      const body=await json(req);
      if(typeof body?.code!=="string")fail(400,"Invalid class code.");
      const room=db.prepare("SELECT * FROM rooms WHERE code=?").get(body.code);
      if(!room||room.teacher_id||!legacyAuthorized(req,room))fail(403,"This browser cannot claim that class.");
      db.prepare("UPDATE rooms SET teacher_id=? WHERE code=? AND teacher_id IS NULL").run(account.id,room.code);
      send(res,200,{code:room.code,title:room.title});return true;
    }
    fail(404,"Unknown teacher endpoint.");
  }
  return {configured,current,handle,canMonitor:(req,room)=>!!room.teacher_id&&isOwner(req)&&!!activeBoard(room.code),forgetRoom:code=>liveBoards.delete(code)};
}
