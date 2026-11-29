import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
const root=path.dirname(fileURLToPath(import.meta.url));
const inputs=JSON.parse(fs.readFileSync(path.join(root,'release-inputs.json'),'utf8'));
const reportPath=path.join(root,'out/mac-native-verification.zip.json');
const report=JSON.parse(fs.readFileSync(reportPath,'utf8'));
if(!inputs.plugins.every(p=>report.checks.some(c=>c.id===p.id&&c.passed)))throw Error('Every plugin must pass native verification before finalization');
function run(cmd,args){const r=spawnSync(cmd,args,{encoding:'utf8',timeout:180000,killSignal:'SIGKILL'}); if(r.error||r.status!==0)throw Error(`${cmd}: ${r.error||r.stderr||r.stdout}`); return r.stdout;}
function sha(file){return createHash('sha256').update(fs.readFileSync(file)).digest('hex');}
for(const plugin of inputs.plugins){
 const file=`${plugin.label.replace(/[^\w.-]+/g,'-')}-${plugin.version}-darwin-arm64.zip`;
 const archive=path.join(root,'out',file), receiptFile=archive+'.json';
 const receipt=JSON.parse(fs.readFileSync(receiptFile,'utf8'));
 if(receipt.nativeIcon)continue;
 if(sha(archive)!==receipt.sha256)throw Error('Candidate checksum mismatch');
 const stage=fs.mkdtempSync(path.join(os.tmpdir(),'sks-icon-final-'));
 const content=path.join(stage,'content');fs.mkdirSync(content);
 run('/usr/bin/ditto',['-x','-k',archive,content]);
 const bundle=path.join(content,plugin.label+'.app');
 const asar=path.join(bundle,'Contents/Resources/app.asar'), asarHash=sha(asar);
 const iconset=path.join(stage,'AppIcon.iconset');fs.mkdirSync(iconset);
 const source=path.join(root,'sources',plugin.repository,'assets/logo.png');
 for(const size of [16,32,128,256,512])for(const scale of [1,2]){
  run('/usr/bin/sips',['-z',String(size*scale),String(size*scale),source,'--out',path.join(iconset,`icon_${size}x${size}${scale===2?'@2x':''}.png`)]);
 }
 const resources=path.join(bundle,'Contents/Resources'), icon=path.join(resources,'SKSPlugin.icns');
 run('/usr/bin/iconutil',['-c','icns',iconset,'-o',icon]);
 run('/usr/libexec/PlistBuddy',['-c','Set :CFBundleIconFile SKSPlugin.icns',path.join(bundle,'Contents/Info.plist')]);
 run('/usr/bin/codesign',['--force','--deep','--sign','-',bundle]);
 run('/usr/bin/codesign',['--verify','--deep','--strict',bundle]);
 if(sha(asar)!==asarHash)throw Error('Application code changed during icon finalization');
 const candidate=path.join(stage,file);run('/usr/bin/ditto',['-c','-k','--norsrc',content,candidate]);run('/usr/bin/unzip',['-tq',candidate]);
 const backup=path.join(root,'out/.before-icons');fs.mkdirSync(backup,{recursive:true});
 fs.renameSync(archive,path.join(backup,file));fs.renameSync(receiptFile,path.join(backup,file+'.json'));
 fs.copyFileSync(candidate,archive);
 Object.assign(receipt,{sha256:sha(archive),size:fs.statSync(archive).size,nativeIcon:true,appAsarSha256:asarHash});
 if(plugin.id==='spreadx')Object.assign(receipt,{platformFixCommit:'6b44dcd63591ef6f596d8c7df2ca7dc8930b88f0',sourcePatchSha256:sha(path.join(root,'spreadx-darwin.patch'))});
 fs.writeFileSync(receiptFile,JSON.stringify(receipt,null,2));
 const check=report.checks.find(c=>c.id===plugin.id);Object.assign(check,{archiveSha256:receipt.sha256,nativeIcon:true,signatureAfterIcon:true,appAsarSha256:asarHash});
 fs.writeFileSync(reportPath,JSON.stringify(report,null,2));
 console.log(JSON.stringify({id:plugin.id,sha256:receipt.sha256,nativeIcon:true}));
}
