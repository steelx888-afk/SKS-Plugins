import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn,spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const id=process.argv[2]; if(!['proz','designz'].includes(id))throw Error('Expected product'); const name='SKS '+id.toUpperCase();
const tools=path.dirname(fileURLToPath(import.meta.url));
const build=JSON.parse(fs.readFileSync(path.join(tools,'out/'+id+'-mac-installer-build.zip.json')));
if(!build.passed)throw Error('Native package build required');
const qa=fs.mkdtempSync(path.join(os.homedir(),'Library/Caches/'+id+'-installer-qa-'));
const report={startedAt:new Date().toISOString(),sourceCommit:build.payload.sourceCommit,version:build.payload.version,qa,checks:[],passed:false};
const output=path.join(tools,'out/'+id+'-mac-installer-verification.zip.json');
const save=()=>fs.writeFileSync(output,JSON.stringify(report,null,2));save();
const deadline=Math.min(Date.now()+300000,Date.parse(process.env.SKS_VERIFY_DEADLINE||'2026-11-30T06:03:39Z'));
if(Date.now()>=deadline)throw Error('Authorized native verification window has expired');
const run=(cmd,args)=>{const r=spawnSync(cmd,args,{env:{...process.env,PYTHONDONTWRITEBYTECODE:'1'},encoding:'utf8',timeout:Math.max(1,Math.min(90000,deadline-Date.now())),maxBuffer:2*1024*1024});if(r.status!==0||r.error)throw Error(path.basename(cmd)+': '+(r.error?.message||r.stderr).slice(-1000));return r.stdout;};
let child,mounted=false;
const mount=path.join(qa,'mount'),target=path.join(qa,'Applications/'+name+'.app'),profile=path.join(qa,'profile');
async function stop(){if(child&&child.exitCode===null){child.kill('SIGTERM');const end=Date.now()+8000;while(child.exitCode===null&&child.signalCode===null&&Date.now()<end)await new Promise(r=>setTimeout(r,100));if(child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL');}}
async function boot(){
 fs.rmSync(path.join(profile,'startup-report.json'),{force:true});
 child=spawn(path.join(target,'Contents/MacOS/launch'),['--hidden'],{env:{PATH:'/usr/bin:/bin:/usr/sbin:/sbin',HOME:os.homedir(),USER:os.userInfo().username,LAB_INSTALL_ROOT:profile},stdio:'ignore'});
 const end=Math.min(deadline,Date.now()+90000);
 while(Date.now()<end){
  const file=path.join(profile,'startup-report.json');
  if(fs.existsSync(file)){const state=JSON.parse(fs.readFileSync(file));if(!state.ok)throw Error(state.detail);if(state.version!==build.payload.version)throw Error('Wrong installed version');return state;}
  if(child.exitCode!==null||child.signalCode!==null)throw Error('Installed runtime exited before readiness');
  await new Promise(r=>setTimeout(r,250));
 }
 throw Error('Installed Mac startup deadline exceeded');
}
try{
 fs.mkdirSync(mount);fs.mkdirSync(path.dirname(target));fs.mkdirSync(profile);
 const dmg=build.payload.files.find(x=>x.name.endsWith('.dmg')).file;
 run('/usr/bin/hdiutil',['attach','-readonly','-nobrowse','-mountpoint',mount,dmg]);mounted=true;
 run('/usr/bin/ditto',[path.join(mount,name+'.app'),target]);
 run('/usr/bin/codesign',['--verify','--deep','--strict',target]);
 report.checks.push('DMG mounted, application copied and signature verified');save();
 const python=path.join(target,'Contents/Resources/runtime/tools/python/bin/python3');
 run(python,['-c','import jsonschema, numpy, sqlite_vec, PIL, psutil; print("Bundled Python imports passed")']);
 report.checks.push('Relocated bundled Python imports passed');save();
 run(python,[path.join(build.source,'release/test_mac_archive.py')]);
 run(python,[path.join(build.source,'release/validate-mac-archive.py'),build.payload.files.find(x=>x.name.endsWith('.zip')).file,name+'.app']);
 report.checks.push('Archive traversal regressions and actual update ZIP validation passed');save();
 report.startup=await boot();report.checks.push('Installed app engine, modules and native desktop ready with system-only PATH');save();
 await stop();
 run('/usr/bin/codesign',['--verify','--deep','--strict',target]);
 report.checks.push('Application signature remains valid after first startup');save();
 const sentinel=path.join(profile,'runtime/preservation-check.json');fs.writeFileSync(sentinel,JSON.stringify({chat:'sentinel-chat',settings:'sentinel-settings',brain:'sentinel-brain'}));
 const prior=path.join(qa,'Applications/'+name+' previous.app');fs.renameSync(target,prior);
 run('/usr/bin/ditto',[path.join(mount,name+'.app'),target]);
 report.reinstallStartup=await boot();
 if(fs.readFileSync(sentinel,'utf8')!==JSON.stringify({chat:'sentinel-chat',settings:'sentinel-settings',brain:'sentinel-brain'}))throw Error('Reinstall changed profile sentinel');
 report.checks.push('Reinstall and reopen preserved isolated profile sentinel');
 report.passed=true;
}catch(error){report.error=error.message;const log=path.join(profile,'logs/desktop.log');if(fs.existsSync(log))report.logTail=fs.readFileSync(log,'utf8').slice(-5000).replace(/sk-sks-[A-Za-z0-9_-]+/g,'[redacted]');}
finally{await stop();if(mounted)try{run('/usr/bin/hdiutil',['detach',mount]);}catch(error){report.detachError=error.message;}report.finishedAt=new Date().toISOString();save();}
process.exitCode=report.passed?0:1;

