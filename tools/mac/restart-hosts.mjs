import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const tools=path.dirname(fileURLToPath(import.meta.url));
const report={startedAt:new Date().toISOString(),products:[]};
const installation=JSON.parse(fs.readFileSync(path.join(tools,'out/mac-host-installation.zip.json')));
for(const item of installation.products){
 const log=path.join(os.homedir(),'Library/Logs/SKS',item.id+'-source.log');
 const pids=spawnSync('/usr/sbin/lsof',['-t',log],{encoding:'utf8'}).stdout.trim().split(/\s+/).filter(Boolean).map(Number);
 const stopped=[];
 for(const pid of pids){
  const cwd=spawnSync('/usr/sbin/lsof',['-a','-p',String(pid),'-d','cwd','-Fn'],{encoding:'utf8'}).stdout.split('\n').find(line=>line.startsWith('n'))?.slice(1);
  if(!cwd||!(fs.realpathSync(cwd)===item.source||fs.realpathSync(cwd).startsWith(item.source+'/')))continue;
  try{process.kill(pid,'SIGTERM');stopped.push(pid);}catch{}
 }
 await new Promise(resolve=>setTimeout(resolve,1500));
 const launch=spawnSync('/usr/bin/open',[item.app],{encoding:'utf8'});
 report.products.push({id:item.id,source:item.source,stopped,launchStatus:launch.status});
}
report.finishedAt=new Date().toISOString();
fs.writeFileSync(path.join(tools,'out/mac-host-restart.zip.json'),JSON.stringify(report,null,2));
