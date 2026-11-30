import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const tools=path.dirname(fileURLToPath(import.meta.url));
const read=name=>JSON.parse(fs.readFileSync(path.join(tools,'out',name),'utf8'));
const build=read('mac-host-build.zip.json');
const verification=read('mac-host-verification.zip.json');
if(process.platform!=='darwin'||!build.passed||!verification.products.some(item=>item.id==='lab'&&item.passed))throw Error('Successful native builds and LAB UI verification required');
const original=path.join(os.homedir(),'Library/Caches/sks-host-refresh-1129');
const permanent=path.join(os.homedir(),'Developer/SKS-native-20261130');
const report={host:os.hostname(),startedAt:new Date().toISOString(),products:[],passed:false,verificationPending:verification.products.filter(item=>!item.passed).map(({id,error})=>({id,error}))};
const output=path.join(tools,'out/mac-host-installation.zip.json');
const save=()=>fs.writeFileSync(output,JSON.stringify(report,null,2));
const quote=s=>"'"+s.replaceAll("'","'\\''")+"'";
const xml=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const run=(cmd,args)=>{const r=spawnSync(cmd,args,{encoding:'utf8',timeout:60000});if(r.status!==0)throw Error(`${cmd}: ${r.error?.message||r.stderr}`);return r.stdout;};
try{
 if(fs.realpathSync(original)!==permanent){
  if(fs.realpathSync(original)!==original||fs.existsSync(permanent))throw Error('Unexpected existing source destination; preserved');
  for(const item of build.products){
   if(path.dirname(item.source)!==original)throw Error('Source escaped owned preparation directory');
   if(run('git',['-C',item.source,'rev-parse','HEAD']).trim()!==item.commit)throw Error('Prepared source changed');
  }
  fs.mkdirSync(path.dirname(permanent),{recursive:true});
  fs.renameSync(original,permanent);
  // Keep absolute toolchain/venv references from the verified build valid.
  fs.symlinkSync(permanent,original,'dir');
 }
 report.sourceRoot=permanent;report.compatibilityLink=original;save();
 for(const item of build.products){
  const source=fs.realpathSync(item.source);
  const identity=JSON.parse(fs.readFileSync(path.join(source,'release/product.json'),'utf8'));
  const app=path.join(os.homedir(),'Applications',`${identity.name}.app`);
  const marker=path.join(app,'Contents/sks-source-launcher.json');
  if(fs.existsSync(app)&&(!fs.existsSync(marker)||JSON.parse(fs.readFileSync(marker,'utf8')).source!==source))throw Error(`Existing ${identity.name} app preserved`);
  const contents=path.join(app,'Contents'),macos=path.join(contents,'MacOS'),resources=path.join(contents,'Resources');
  fs.mkdirSync(macos,{recursive:true});fs.mkdirSync(resources,{recursive:true});
  const runtime=path.join(os.homedir(),'Library/Application Support/SKS',identity.profile,'runtime');
  const workspace=path.join(path.dirname(runtime),'workspace');
  const logs=path.join(os.homedir(),'Library/Logs/SKS');fs.mkdirSync(logs,{recursive:true});
  const executable=path.join(macos,'launch');
  fs.writeFileSync(executable,`#!/bin/zsh\nexport PATH=${quote(path.dirname(fs.realpathSync(build.bun))+':'+path.join(os.homedir(),'.local/bin')+':/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin')}\nexport LAB_PYTHON=${quote(path.join(source,'.venv/bin/python'))}\nexport LAB_CLIENT=${quote(identity.clientId)}\nexport SKS_APP_ID=${quote(identity.id)}\nexport SKS_APP_NAME=${quote(identity.name)}\nexport LAB_DISTRIBUTED=0\nexport JOY_WORK_ROOT=${quote(runtime)}\nexport JOY_WORKSPACE_ROOT=${quote(workspace)}\ncd ${quote(source)} || exit 1\nexec ${quote(fs.realpathSync(build.bun))} run script/dev-joy.ts --desktop >>${quote(path.join(logs,item.id+'-source.log'))} 2>&1\n`,{mode:0o755});
  const iconset=path.join(resources,'AppIcon.iconset');fs.mkdirSync(iconset,{recursive:true});
  for(const size of [16,32,128,256,512])for(const scale of [1,2])run('/usr/bin/sips',['-z',String(size*scale),String(size*scale),path.join(source,'packages/joy-desktop/assets/joy-icon.png'),'--out',path.join(iconset,`icon_${size}x${size}${scale===2?'@2x':''}.png`)]);
  run('/usr/bin/iconutil',['-c','icns',iconset,'-o',path.join(resources,'AppIcon.icns')]);
  fs.writeFileSync(path.join(contents,'Info.plist'),`<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd"><plist version="1.0"><dict><key>CFBundleName</key><string>${xml(identity.name)}</string><key>CFBundleDisplayName</key><string>${xml(identity.name)}</string><key>CFBundleIdentifier</key><string>${xml(identity.appId)}.source</string><key>CFBundleExecutable</key><string>launch</string><key>CFBundlePackageType</key><string>APPL</string><key>CFBundleIconFile</key><string>AppIcon</string><key>NSHighResolutionCapable</key><true/></dict></plist>`);
  fs.writeFileSync(marker,JSON.stringify({source,commit:item.commit,mode:'source',profile:runtime},null,2));
  run('/usr/bin/plutil',['-lint',path.join(contents,'Info.plist')]);
  run('/bin/zsh',['-n',executable]);
  for(const [label,target] of [[identity.name+'.app',app],[identity.name+' Code',source]]){
   const link=path.join(os.homedir(),'Desktop',label);
   if(!fs.existsSync(link))fs.symlinkSync(target,link,'dir');
   else if(fs.realpathSync(link)!==target)throw Error(`Existing Desktop ${label} preserved`);
  }
  report.products.push({id:item.id,source,app,runtime,workspace,commit:item.commit});save();
 }
 report.passed=true;report.finishedAt=new Date().toISOString();save();
}catch(error){report.error=error.message;save();process.exitCode=1;}
