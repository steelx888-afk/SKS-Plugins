import fs from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';
const tools=import.meta.dirname;
const lab=JSON.parse(fs.readFileSync(path.join(tools,'out/lab-mac-installer-verification.zip.json')));
if(!lab.passed||lab.sourceCommit!=='b8025db2ad33c9fe4b2a6653be7a5789de33b6aa')throw Error('Final LAB native verification must pass first');
function run(file,args=[]){return new Promise((resolve,reject)=>{const child=spawn(process.execPath,[path.join(tools,file),...args],{stdio:'inherit',env:{...process.env,SKS_VERIFY_DEADLINE:'2026-11-30T06:03:39Z'}});child.once('error',reject);child.once('exit',code=>code===0?resolve():reject(Error(file+' exited '+code)));});}
const results=await Promise.allSettled([
 run('publish-lab-installer.mjs'),
 run('build-product-installer.mjs',['proz','302f83c4d1ebd8d87cdf283749a68d84cf97e6ca']).then(()=>run('verify-product-installer.mjs',['proz'])),
 run('build-product-installer.mjs',['designz','626d929b3e85785c39a64029bc7531f16ada9d7f','build/designz-mac-1.0.19']).then(()=>run('verify-product-installer.mjs',['designz'])),
]);
fs.writeFileSync(path.join(tools,'out/native-batch-result.zip.json'),JSON.stringify(results.map((r,i)=>({product:['lab','proz','designz'][i],status:r.status,error:r.status==='rejected'?r.reason.message:undefined})),null,2));
if(results.some(r=>r.status==='rejected'))process.exitCode=1;
