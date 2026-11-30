import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const tools=path.dirname(fileURLToPath(import.meta.url));
if(process.platform!=='darwin')throw Error('Mac inspection only');
const report={host:os.hostname(),at:new Date().toISOString(),commands:[],files:[]};
for(const args of [['default-keychain','-d','user'],['list-keychains','-d','user']]){
 const r=spawnSync('/usr/bin/security',args,{encoding:'utf8',timeout:5000});
 report.commands.push({args,status:r.status,stdout:r.stdout,stderr:r.stderr,error:r.error?.message});
}
const folder=path.join(os.homedir(),'Library/Keychains');
if(fs.existsSync(folder))for(const name of fs.readdirSync(folder)){
 const stat=fs.lstatSync(path.join(folder,name));
 report.files.push({name,directory:stat.isDirectory(),bytes:stat.size});
}
fs.writeFileSync(path.join(tools,'out/mac-keychain-inspection.zip.json'),JSON.stringify(report,null,2));
