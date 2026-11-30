import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const tools=path.dirname(fileURLToPath(import.meta.url));
const install=JSON.parse(fs.readFileSync(path.join(tools,'out/mac-host-installation.zip.json'),'utf8'));
if(process.platform!=='darwin'||!install.passed)throw Error('Installed native Mac source required');
const report={host:os.hostname(),at:new Date().toISOString(),products:[],passed:false};
const save=()=>fs.writeFileSync(path.join(tools,'out/mac-keychain-fix.zip.json'),JSON.stringify(report,null,2));
try{
 for(const item of install.products){
  const file=path.join(item.source,'services/agent/modules/account/lab_vault.py');
  let text=fs.readFileSync(file,'utf8');
  if(!text.includes('def _credential_env()')){
   const marker='def load() -> dict:';
   if(!text.includes(marker))throw Error('Unexpected credential owner');
   text=text.replace(marker,`def _credential_env() -> dict | None:\n    if sys.platform != 'darwin':\n        return None\n    # The module service isolates HOME for app data. Keychain must use the\n    # operating-system account's home, while SKS_HOME still scopes each record.\n    import pwd\n    return {**os.environ, 'HOME': pwd.getpwuid(os.getuid()).pw_dir}\n\n\ndef load() -> dict:`);
   for(const original of ['subprocess.run(command, capture_output=True, text=True, timeout=10)','subprocess.run(command, input=data, text=True, capture_output=True, timeout=10)']){
    if(!text.includes(original))throw Error('Unexpected Keychain subprocess call');
    text=text.replace(original,original.slice(0,-1)+', env=_credential_env())');
   }
   fs.writeFileSync(file,text);
  }
  const r=spawnSync(path.join(item.source,'.venv/bin/python'),[path.join(tools,'keychain-home-probe.py')],{cwd:item.source,env:{...process.env,LAB_CLIENT:item.id+'-v2',SKS_QA_SOURCE:item.source},encoding:'utf8',timeout:45000});
  const entry={id:item.id,source:item.source,status:r.status,passed:r.status===0,stdout:r.stdout,stderr:r.stderr,error:r.error?.message};
  report.products.push(entry);save();
  if(!entry.passed)throw Error(item.id+' native vault check failed');
 }
 report.passed=true;report.finishedAt=new Date().toISOString();save();
}catch(error){report.error=error.message;save();process.exitCode=1;}
