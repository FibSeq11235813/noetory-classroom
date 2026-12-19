import {test} from "node:test";
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {once} from "node:events";
import {mkdtemp,rm,writeFile} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {fileURLToPath} from "node:url";

test("teacher accounts isolate classes and allow read-only owner monitoring",async()=>{
  const dir=await mkdtemp(join(tmpdir(),"noetory-teacher-"));
  const shim=join(dir,"managed-auth.mjs");
  await writeFile(shim,`
    globalThis.fetch=async (url,options)=>{
      if(url.hostname!=="managed.example")throw Error("Unexpected request");
      const {email,password}=JSON.parse(options.body);
      return password==="test-password"
        ?Response.json({user:{id:email,email}})
        :Response.json({error:"invalid"}, {status:400});
    };
  `);
  const origin="http://127.0.0.1:8891";
  const server=spawn(process.execPath,["--import",shim,fileURLToPath(new URL("../server.mjs",import.meta.url)),"--host","127.0.0.1","--port","0"],{
    env:{...process.env,PAPERDESK_DATA:dir,NOETORY_TEACHER_ACCOUNTS:"1",NOETORY_ORIGIN:origin,
      NOETORY_SUPABASE_URL:"https://managed.example",NOETORY_SUPABASE_PUBLISHABLE_KEY:"test-public-key",
      NOETORY_OWNER_EMAILS:"owner@example.test",NOETORY_TEACHER_EMAILS:"a@example.test,b@example.test"}
  });
  try{
    const base=await new Promise((resolve,reject)=>{
      const timeout=setTimeout(()=>reject(Error("Server did not start")),5000);
      server.once("exit",()=>{clearTimeout(timeout);reject(Error("Server exited"));});
      server.stdout.on("data",chunk=>{
        const match=String(chunk).match(/http:\/\/127\.0\.0\.1:\d+/);
        if(match){clearTimeout(timeout);resolve(match[0]);}
      });
    });
    async function request(path,{method="GET",body,cookie,token,status=200,site=origin}={}){
      const headers={Origin:site};
      if(body!==undefined)headers["Content-Type"]="application/json";
      if(cookie)headers.Cookie=cookie;
      if(token)headers.Authorization="Bearer "+token;
      const response=await fetch(base+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)});
      const data=await response.json();
      assert.equal(response.status,status,JSON.stringify(data));
      return {data,cookie:response.headers.get("set-cookie")?.split(";")[0]};
    }
    async function signIn(email,status=200,site=origin){
      return (await request("/api/teacher/login",{method:"POST",body:{email,password:"test-password"},status,site})).cookie;
    }
    await signIn("a@example.test",403,"https://other.example");
    await signIn("not-invited@example.test",403);
    const [owner,a,b]=await Promise.all(["owner","a","b"].map(name=>signIn(name+"@example.test")));
    const create=(cookie,title,status=201)=>request("/api/rooms",{method:"POST",cookie,body:{title},status});
    await create(undefined,"Anonymous",401);
    const first=(await create(a,"Algebra")).data,second=(await create(b,"Geometry")).data;
    const dashboard=cookie=>request("/api/teacher/dashboard",{cookie}).then(r=>r.data);
    assert.deepEqual((await dashboard(a)).classes,[first]);
    assert.deepEqual((await dashboard(b)).classes,[second]);
    await request("/api/teacher/preferences",{method:"PATCH",cookie:a,body:{name:"appearance",value:"laboratory"}});
    assert.deepEqual((await dashboard(a)).preferences,{appearance:"laboratory"});
    assert.deepEqual((await dashboard(b)).preferences,{});
    const room="/api/rooms/"+first.code;
    assert.equal((await request(room,{cookie:b})).data.teacher,false);
    await request(room,{method:"PATCH",cookie:b,body:{tools:{}},status:403});
    await request(room,{method:"DELETE",cookie:owner,status:403});
    const student=(await request(room+"/students",{method:"POST",body:{name:"Student"},status:201})).data;
    const image="data:image/jpeg;base64,"+Buffer.from([255,216,...Array(12).fill(0),255,217]).toString("base64");
    await request("/api/teacher/heartbeat",{method:"POST",cookie:b,body:{code:first.code,image},status:403});
    await request("/api/teacher/heartbeat",{method:"POST",cookie:a,body:{code:first.code,image}});
    await request("/api/teacher/monitor",{cookie:b,status:403});
    const {teachers}=(await request("/api/teacher/monitor",{cookie:owner})).data;
    assert.deepEqual(teachers.find(teacher=>teacher.email==="a@example.test").classes,[first]);
    assert.equal((await request("/api/teacher/monitor/"+first.code,{cookie:owner})).data.image,image);
    assert.equal((await request(room+"/students",{cookie:owner})).data.students[0].id,student.id);
    await request(room+"/students/"+student.id+"/work",{cookie:owner});
    await request(room+"/students/"+student.id+"/work",{cookie:b,status:403});
    await request("/api/teacher/logout",{method:"POST",cookie:a,body:{}});
    await request("/api/teacher/dashboard",{cookie:a,status:401});
  }finally{
    if(server.exitCode===null){server.kill();await once(server,"exit");}
    await rm(dir,{recursive:true,force:true});
  }
});
