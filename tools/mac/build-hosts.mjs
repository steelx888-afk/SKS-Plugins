import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const tools=path.dirname(fileURLToPath(import.meta.url));
const preparation=JSON.parse(fs.readFileSync(path.join(tools,'out/mac-host-preparation.zip.json'),'utf8'));
if(!preparation.passed||process.platform!=='darwin'||process.arch!=='arm64')throw Error('Verified native Mac source preparation required');
const root=preparation.root;
const report={host:os.hostname(),arch:process.arch,startedAt:new Date().toISOString(),products:[],phase:'toolchain',logTail:''};
const reportFile=path.join(tools,'out/mac-host-build.zip.json');
const save=()=>fs.writeFileSync(reportFile,JSON.stringify(report,null,2));
const env={...process.env,UV_PYTHON_INSTALL_DIR:path.join(tools,'python-runtimes'),UV_PYTHON_BIN_DIR:path.join(tools,'python-bin'),UV_CACHE_DIR:path.join(tools,'uv-cache')};
delete env.ELECTRON_SKIP_BINARY_DOWNLOAD;
async function run(cmd,args,cwd=root,timeout=600000){
 report.command=[path.basename(cmd),...args];report.logTail='';save();
 const log=fs.openSync(path.join(tools,'logs/host-build.log'),'a');
 const child=spawn(cmd,args,{cwd,env,stdio:['ignore','pipe','pipe']});
 const capture=data=>{fs.writeSync(log,data);report.logTail=(report.logTail+data.toString()).slice(-5000);save();};
 child.stdout.on('data',capture);child.stderr.on('data',capture);
 let timer;try{await new Promise((resolve,reject)=>{timer=setTimeout(()=>{child.kill('SIGKILL');reject(Error('Build step timed out'));},timeout);child.on('error',reject);child.on('exit',(code,signal)=>code===0?resolve():reject(Error(`${path.basename(cmd)} exited ${code??signal}`)));});}finally{clearTimeout(timer);fs.closeSync(log);}
}
try{
 const toolchain=path.join(root,'toolchain');
 await run('npm',['install','--prefix',toolchain,'--ignore-scripts','--no-audit','--no-fund','@oven/bun-darwin-aarch64@1.4.4']);
 const bun=path.join(toolchain,'node_modules/@oven/bun-darwin-aarch64/bin/bun');
 env.PATH=path.dirname(bun)+':'+env.PATH;
 await run(bun,['--version']);
 report.bun=bun;save();
 for(const product of preparation.products){
  const source=product.source,entry={id:product.id,source,commit:product.commit,status:'dependencies'};report.products.push(entry);report.phase=product.id;save();
  const launcher=path.join(source,'script/dev-joy.ts');
  const oldPath=': path.join(app, "node_modules", "electron", "dist", "electron")';
  const macPath=': path.join(app, "node_modules", "electron", "dist", process.platform === "darwin" ? "Electron.app/Contents/MacOS/Electron" : "electron")';
  const text=fs.readFileSync(launcher,'utf8');
  if(text.includes(oldPath))fs.writeFileSync(launcher,text.replace(oldPath,macPath));
  else if(!text.includes(macPath))throw Error('Unexpected native launcher source; refusing automatic edit');
  entry.nativeLauncherFix='script/dev-joy.ts: select the native Electron.app executable on darwin';save();
  await run(bun,['install','--frozen-lockfile','--backend=copyfile'],source,1200000);
  await run(bun,['script/verify-lab-install.mjs'],source,60000);
  const uv=path.join(tools,'build-python-tools/bin/uv');
  const python=path.join(source,'.venv/bin/python');
  if(!fs.existsSync(python))await run(uv,['venv','--python','3.13',path.join(source,'.venv')]);
  await run(uv,['pip','install','--python',python,'-r',path.join(source,'services/agent/requirements.txt')],source,1200000);
  entry.python=python;entry.status='building';save();
  env.LAB_CLIENT=product.product.clientId;env.SKS_APP_ID=product.id;env.SKS_APP_NAME=product.product.name;
  // Vite instantiates the company adapter even during a production build.
  // Supply isolated build state, just as the source launcher does at runtime.
  env.JOY_WORK_ROOT=path.join(root,'build-state',product.id);
  env.JOY_PROJECT_DIR=source;
  fs.mkdirSync(env.JOY_WORK_ROOT,{recursive:true});
  await run(bun,['run','--cwd','packages/joy-web','build'],source,600000);
  await run(bun,['build','packages/joy-desktop/workerBrowser.ts','--target','node','--format','cjs','--external','electron','--outfile','packages/joy-desktop/worker-browser.cjs'],source,60000);
  entry.status='built';entry.finishedAt=new Date().toISOString();save();
 }
 report.passed=true;report.phase='built';report.finishedAt=new Date().toISOString();save();
 await import('./verify-hosts.mjs');
}catch(error){report.error=error.message;save();process.exitCode=1;}
