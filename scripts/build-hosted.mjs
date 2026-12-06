import {readFile,readdir,mkdir,writeFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {join,extname} from "node:path";
const root=fileURLToPath(new URL("../",import.meta.url));
const workerOnly=process.argv.includes("--worker-only");
let hostingManifest;
if(!workerOnly){
  try{
    hostingManifest=await readFile(join(root,".openai/hosting.json"));
  }catch(error){
    if(error.code!=="ENOENT")throw error;
    console.error("Sites packaging requires .openai/hosting.json. Run npm run build:worker to build the Worker bundle without Sites configuration.");
    process.exit(1);
  }
}
const types={".html":"text/html; charset=utf-8",".css":"text/css; charset=utf-8",
  ".mjs":"text/javascript; charset=utf-8",".js":"text/javascript; charset=utf-8",
  ".pdf":"application/pdf",".wasm":"application/wasm"};
const assets={};
async function visit(folder,prefix=""){
  for(const item of await readdir(folder,{withFileTypes:true})){
    const path=join(folder,item.name),url=prefix+"/"+item.name;
    if(item.isDirectory())await visit(path,url);
    else assets[url]={type:types[extname(path)]||"application/octet-stream",data:(await readFile(path)).toString("base64")};
  }
}
await visit(join(root,"public"));
const outputDir=join(root,workerOnly?"dist/worker-only":"dist/server");
await mkdir(outputDir,{recursive:true});
const worker=await readFile(join(root,"worker/index.mjs"),"utf8");
await writeFile(join(outputDir,"index.js"),"const ASSETS="+JSON.stringify(assets)+";\n"+worker);
if(hostingManifest){
  await mkdir(join(root,"dist/.openai"),{recursive:true});
  await writeFile(join(root,"dist/.openai/hosting.json"),hostingManifest);
}
console.log("Hosted Worker built with "+Object.keys(assets).length+" local assets.");
