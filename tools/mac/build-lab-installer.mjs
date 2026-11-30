import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn,spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const tools=path.dirname(fileURLToPath(import.meta.url));
const old=path.join(os.homedir(),'Developer/SKS-native-20261130/SKS-LAB');
const build=JSON.parse(fs.readFileSync(path.join(tools,'out/mac-host-build.zip.json')));
const root=path.join(os.homedir(),'Library/Caches/sks-lab-installer-1130');
fs.mkdirSync(root,{recursive:true});
const source=path.join(root,'source');
const report={host:os.hostname(),startedAt:new Date().toISOString(),source,phase:'prepare',logTail:''};
const output=path.join(tools,'out/lab-mac-installer-build.zip.json');
const save=()=>fs.writeFileSync(output,JSON.stringify(report,null,2));save();
const env={...process.env,PATH:path.dirname(build.bun)+':'+process.env.PATH,LAB_CLIENT:'lab-v2',SKS_APP_ID:'lab',SKS_APP_NAME:'SKS LAB',JOY_WORK_ROOT:path.join(root,'build-state'),JOY_PROJECT_DIR:source};
fs.mkdirSync(env.JOY_WORK_ROOT,{recursive:true});
async function run(cmd,args,cwd=source){
 report.command=[path.basename(cmd),...args];report.logTail='';save();
 const log=fs.openSync(path.join(root,'build.log'),'a');
 const p=spawn(cmd,args,{cwd,env,stdio:['ignore','pipe','pipe']});
 const capture=b=>{fs.writeSync(log,b);report.logTail=(report.logTail+b.toString()).slice(-3500);save();};p.stdout.on('data',capture);p.stderr.on('data',capture);
 try{await new Promise((resolve,reject)=>{p.on('error',reject);p.on('exit',code=>code===0?resolve():reject(Error(path.basename(cmd)+' failed: '+code)));});}finally{fs.closeSync(log);}
}
try{
 await run('git',['fetch','origin','refs/heads/feature/lab-native-mac-1130:refs/remotes/origin/feature/lab-native-mac-1130'],old);
 if(!fs.existsSync(source))await run('git',['worktree','add','--detach',source,'origin/feature/lab-native-mac-1130'],old);
 else {
  const diff=spawnSync('git',['diff'],{cwd:source,encoding:'utf8'}).stdout.trim();
  if(diff==='diff --git a/packages/opencode/bin/kilo b/packages/opencode/bin/kilo\nold mode 100644\nnew mode 100755')fs.chmodSync(path.join(source,'packages/opencode/bin/kilo'),0o644);
  report.sourceStatus=spawnSync('git',['status','--short'],{cwd:source,encoding:'utf8'}).stdout;save();await run('git',['diff','--exit-code']);await run('git',['checkout','--detach','origin/feature/lab-native-mac-1130']);
 }
 report.phase='dependencies';save();
 if(!fs.existsSync(path.join(source,'node_modules')))await run('/bin/cp',['-cR',path.join(old,'node_modules'),path.join(source,'node_modules')]);
 await run(build.bun,['install','--frozen-lockfile','--backend=copyfile']);
 report.phase='frontend';save();
 await run(build.bun,['run','--cwd','packages/joy-web','build']);
 await run(build.bun,['build','packages/joy-desktop/workerBrowser.ts','--target=node','--format=cjs','--external=electron','--outfile=packages/joy-desktop/worker-browser.cjs']);
 const out=path.join(root,'output-'+Date.now());report.output=out;report.phase='packaging';report.sourceStatus=spawnSync('git',['status','--short'],{cwd:source,encoding:'utf8'}).stdout;save();
 await run(path.join(old,'.venv/bin/python'),['release/package-mac.py','--output-dir',out,'--bun',build.bun,'--python',path.join(old,'.venv/bin/python')]);
 report.payload=JSON.parse(fs.readFileSync(path.join(out,'mac-payload.json')));report.passed=true;report.phase='built';report.finishedAt=new Date().toISOString();save();
}catch(error){report.error=error.message;report.phase='failed';save();process.exitCode=1;}
