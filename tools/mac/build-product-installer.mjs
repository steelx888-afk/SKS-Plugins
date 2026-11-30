import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn,spawnSync} from 'node:child_process';
const [id,pin,branch='main']=process.argv.slice(2);
if(!['proz','designz'].includes(id)||!/^[a-f0-9]{40}$/.test(pin||'')||process.platform!=='darwin'||process.arch!=='arm64')throw Error('Expected product and exact source commit on Apple silicon');
if(!/^[a-zA-Z0-9][a-zA-Z0-9._/-]*$/.test(branch))throw Error('Invalid source branch');
const name='SKS '+id.toUpperCase(),tools=import.meta.dirname;
const prior=path.join(os.homedir(),'Developer/SKS-native-20261130/SKS-LAB');
const host=JSON.parse(fs.readFileSync(path.join(tools,'out/mac-host-build.zip.json')));
const root=path.join(os.homedir(),'Library/Caches',`sks-${id}-installer-${Date.now()}`),source=path.join(root,'source');
fs.mkdirSync(root,{recursive:true});
const report={product:id,source,pin,startedAt:new Date().toISOString(),phase:'prepare'};
const save=()=>fs.writeFileSync(path.join(tools,`out/${id}-mac-installer-build.zip.json`),JSON.stringify(report,null,2));save();
const env={...process.env,PATH:path.dirname(host.bun)+':'+process.env.PATH,LAB_CLIENT:id+'-v2',SKS_APP_ID:id,SKS_APP_NAME:name,JOY_WORK_ROOT:path.join(root,'build-state'),JOY_PROJECT_DIR:source};
async function run(cmd,args,cwd=source){
 report.command=[path.basename(cmd),...args];report.logTail='';save();
 const child=spawn(cmd,args,{cwd,env,stdio:['ignore','pipe','pipe']});
 const capture=b=>{report.logTail=(report.logTail+b.toString()).slice(-2500);save();};child.stdout.on('data',capture);child.stderr.on('data',capture);
 await new Promise((resolve,reject)=>{child.once('error',reject);child.once('exit',code=>code===0?resolve():reject(Error(path.basename(cmd)+' failed: '+code)));});
}
try{
 await run('gh',['repo','clone',`steelx888-afk/SKS-${id.toUpperCase()}`,source,'--','--depth=1','--branch',branch],root);
 const commit=spawnSync('git',['rev-parse','HEAD'],{cwd:source,encoding:'utf8'}).stdout.trim();
 if(commit!==pin)throw Error('Remote main differs from approved source pin');
 const identity=JSON.parse(fs.readFileSync(path.join(source,'release/product.json')));
 const release=JSON.parse(fs.readFileSync(path.join(source,'release/lab.json')));
 if(identity.id!==id||release.product!==id||(id==='proz'&&identity.features.plugins!==false))throw Error('Wrong product capabilities');
 if(!fs.readFileSync(path.join(source,'services/agent/requirements.txt')).equals(fs.readFileSync(path.join(prior,'services/agent/requirements.txt'))))throw Error('Python requirements differ from verified native cache');
 report.phase='dependencies';save();
 await run('/bin/cp',['-cR',path.join(prior,'node_modules'),path.join(source,'node_modules')]);
 await run(host.bun,['install','--frozen-lockfile','--backend=copyfile']);
 report.phase='frontend';save();
 await run(host.bun,['run','--cwd','packages/joy-web','build']);
 await run(host.bun,['build','packages/joy-desktop/workerBrowser.ts','--target=node','--format=cjs','--external=electron','--outfile=packages/joy-desktop/worker-browser.cjs']);
 report.output=path.join(root,'output');report.phase='packaging';save();
 const python=path.join(prior,'.venv/bin/python');
 await run(python,['release/package-mac.py','--output-dir',report.output,'--bun',host.bun,'--python',python]);
 report.payload=JSON.parse(fs.readFileSync(path.join(report.output,'mac-payload.json')));report.passed=true;report.phase='built';report.finishedAt=new Date().toISOString();save();
}catch(error){report.error=error.message;report.phase='failed';save();process.exitCode=1;}
