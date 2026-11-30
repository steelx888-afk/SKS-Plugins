import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const tools=path.dirname(fileURLToPath(import.meta.url));
const build=JSON.parse(fs.readFileSync(path.join(tools,'out/mac-host-build.zip.json'),'utf8'));
if(!build.passed)throw Error('Both native host builds must pass first');
const report={host:os.hostname(),startedAt:new Date().toISOString(),products:[],mode:'isolated native source app, real module service and published catalogue'};
const save=()=>fs.writeFileSync(path.join(tools,'out/mac-host-verification.zip.json'),JSON.stringify(report,null,2));
save();
for(const product of build.products){
 const profile=fs.mkdtempSync(path.join(os.tmpdir(),`sks-${product.id}-native-qa-`));
 const identity=JSON.parse(fs.readFileSync(path.join(product.source,'release/product.json'),'utf8'));
 const env={...process.env,PATH:path.dirname(build.bun)+':'+process.env.PATH,LAB_PYTHON:product.python,LAB_CLIENT:identity.clientId,SKS_APP_ID:product.id,SKS_APP_NAME:identity.name,LAB_DISTRIBUTED:'0',JOY_WORK_ROOT:profile,JOY_WORKSPACE_ROOT:path.join(profile,'workspace'),JOY_TEST_HIDDEN_WINDOW:'1'};
 const entry={id:product.id,profile,source:product.source,passed:false,status:'starting'};report.products.push(entry);save();
 const backend=spawn(build.bun,['run','script/dev-joy.ts'],{cwd:product.source,env,detached:true,stdio:['ignore','pipe','pipe']});
 let logs='',webUrl,desktop;
 backend.stdout.on('data',data=>{logs=(logs+data).slice(-12000);webUrl=logs.match(/is starting at (http:\/\/127\.0\.0\.1:\d+)/)?.[1]||webUrl;});
 backend.stderr.on('data',data=>{logs=(logs+data).slice(-12000);});
 try{
  const deadline=Date.now()+150000;
  while(Date.now()<deadline&&!webUrl&&backend.exitCode===null)await new Promise(resolve=>setTimeout(resolve,500));
  if(!webUrl)throw Error('Native services did not start');
  for(let attempt=0;attempt<60;attempt++){
   const ready=await fetch(webUrl,{signal:AbortSignal.timeout(1000)}).then(r=>r.ok).catch(()=>false);
   if(ready)break;if(attempt===59)throw Error('Native frontend was not ready');await new Promise(resolve=>setTimeout(resolve,500));
  }
  const output=path.join(tools,`out/mac-${product.id}-plugins-ui.zip.json`);
  const binary=path.join(product.source,'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron');
  desktop=spawn(binary,[path.join(tools,'host-ui-probe.cjs')],{cwd:product.source,env:{...env,JOY_WEB_URL:webUrl,SKS_QA_SOURCE:product.source,SKS_QA_PRODUCT:product.id,SKS_QA_OUTPUT:output},stdio:['ignore','pipe','pipe']});
  desktop.stderr.on('data',data=>{logs=(logs+data).slice(-12000);});desktop.stdout.on('data',data=>{logs=(logs+data).slice(-12000);});
  const code=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>{desktop.kill('SIGKILL');reject(Error('Native UI probe deadline exceeded'));},125000);desktop.on('error',reject);desktop.on('exit',code=>{clearTimeout(timer);resolve(code);});});
  const ui=JSON.parse(fs.readFileSync(output,'utf8'));
  entry.uiReport=path.basename(output);entry.platform=ui.catalog?.platform;entry.selectedAssets=ui.selectedAssets;entry.plugins=ui.plugins;
  if(code!==0||!ui.passed)throw Error(ui.error||'Native Plugins page probe failed');
  entry.passed=true;entry.status='verified';
 }catch(error){entry.error=error.message;entry.logTail=logs.slice(-5000);}
 finally{desktop?.kill();try{process.kill(-backend.pid,'SIGTERM');}catch{}entry.finishedAt=new Date().toISOString();save();}
}
report.passed=report.products.every(row=>row.passed);report.finishedAt=new Date().toISOString();save();
process.exitCode=report.passed?0:1;
