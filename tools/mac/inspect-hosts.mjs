import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=path.dirname(fileURLToPath(import.meta.url));
const home=os.homedir();
const run=(cmd,args)=>{const r=spawnSync(cmd,args,{encoding:'utf8',timeout:4000,killSignal:'SIGKILL'});return {status:r.status,output:r.stdout?.trim(),error:r.error?.message};};
const result={host:os.hostname(),arch:process.arch,at:new Date().toISOString(),apps:[],repositories:[],processes:[]};
result.locations=[];
for(const dir of [home,path.join(home,'Desktop'),path.join(home,'Documents'),path.join(home,'Applications'),'/Applications','/Volumes','/Users/Shared',path.join(home,'Library/Application Support/SKS'),path.join(home,'.sks-engineering')]){
 try{result.locations.push({path:dir,entries:fs.readdirSync(dir)});}catch(error){result.locations.push({path:dir,error:error.code});}
}
result.sourceExports=[];
for(const dir of [path.join(home,'Documents'),path.join(home,'Desktop'),'/Users/Shared','/opt']){
 if(!fs.existsSync(dir))continue;
 result.sourceExports.push({root:dir,...run('/usr/bin/find',[dir,'-maxdepth','8','-type','d','-name','node_modules','-prune','-o','-path','*/release/product.json','-print'])});
}
for(const dir of ['/Applications',path.join(home,'Applications')]){
 try{for(const name of fs.readdirSync(dir).filter(n=>/SKS|DESIGNZ|LAB/i.test(n))){
  const bundle=path.join(dir,name);
  const info=run('/usr/bin/plutil',['-convert','json','-o','-',path.join(bundle,'Contents/Info.plist')]);
  const app={path:bundle,realPath:fs.realpathSync(bundle),info:info.status===0?JSON.parse(info.output):null};
  const macos=path.join(bundle,'Contents/MacOS');
  if(fs.existsSync(macos))app.executables=fs.readdirSync(macos).map(n=>({name:n,realPath:fs.realpathSync(path.join(macos,n))}));
  const resources=path.join(bundle,'Contents/Resources');
  if(fs.existsSync(resources))app.resources=fs.readdirSync(resources);
  result.apps.push(app);
 }}catch(error){result.apps.push({path:dir,error:error.message});}
}
for(const dir of ['Desktop','Documents','code','Code','Projects','projects','Developer','src','sks','SKS','.local/share'].map(n=>path.join(home,n)).concat(['/Users/Shared','/opt'])){
 if(!fs.existsSync(dir))continue;
 const search=run('/usr/bin/find',[dir,'-maxdepth','4','-type','d','-name','node_modules','-prune','-o','-name','.git','-print']);
 result.repositories.push({root:dir,...search});
}
const processes=run('/bin/ps',['-axo','pid=,comm=']);
for(const line of (processes.output||'').split('\n')){
 const match=line.trim().match(/^(\d+)\s+(.+)$/);if(!match||!/SKS|DESIGNZ|Electron/i.test(match[2]))continue;
 result.processes.push({pid:Number(match[1]),executable:match[2],cwd:run('/usr/sbin/lsof',['-a','-p',match[1],'-d','cwd','-Fn']).output});
}
fs.writeFileSync(path.join(root,'out/mac-host-inspection.zip.json'),JSON.stringify(result,null,2));
console.log('Mac host inspection saved.');
