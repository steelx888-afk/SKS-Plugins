import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
const root=path.dirname(fileURLToPath(import.meta.url));
const inputs=JSON.parse(fs.readFileSync(path.join(root,'release-inputs.json'),'utf8'));
const reportFile=path.join(root,'out/mac-native-verification.zip.json');
const only=process.env.SKS_VERIFY_ONLY;
const result=only && fs.existsSync(reportFile) ? JSON.parse(fs.readFileSync(reportFile,'utf8')) : {host:'mac-mini-c',arch:process.arch,startedAt:new Date().toISOString(),checks:[]};
const run=(binary,args,options={})=>spawnSync(binary,args,{encoding:'utf8',timeout:90000,killSignal:'SIGKILL',...options});
for(const plugin of inputs.plugins){
  if(only && plugin.id!==only)continue;
  const check={id:plugin.id,version:plugin.version,passed:false};
  try{
    const filename=`${plugin.label.replace(/[^\w.-]+/g,'-')}-${plugin.version}-darwin-arm64.zip`;
    const archive=path.join(root,'out',filename);
    let executable;
    if(fs.existsSync(archive+'.json')){
      const receipt=JSON.parse(fs.readFileSync(archive+'.json','utf8'));
      if(createHash('sha256').update(fs.readFileSync(archive)).digest('hex')!==receipt.sha256)throw Error('Archive checksum mismatch');
      const extracted=fs.mkdtempSync(path.join(os.tmpdir(),'sks-mac-extracted-'));
      const extraction=run('/usr/bin/ditto',['-x','-k',archive,extracted]);
      if(extraction.status!==0)throw Error('ZIP extraction failed: '+extraction.stderr);
      executable=path.join(extracted,receipt.executable);
      const bundle=path.join(extracted,plugin.label+'.app');
      const signature=run('/usr/bin/codesign',['--verify','--deep','--strict',bundle]);
      if(signature.status!==0)throw Error('Extracted signature check failed: '+signature.stderr);
      check.archiveSha256=receipt.sha256; check.extractedSignature=true;
      check.providerManifest=fs.existsSync(path.join(extracted,'joy-plugin.json'));
    }else if(plugin.id==='studiox'){
      executable=path.join(root,'out/studiox-jSlNbW/StudioX-darwin-arm64/StudioX.app/Contents/MacOS/StudioX');
      check.diagnosticOnly=true;
    }else throw Error('No verified build receipt');
    const profile=fs.mkdtempSync(path.join(os.tmpdir(),'sks-mac-verify-'));
    const probe=run(executable,[`--user-data-dir=${profile}`],{env:{PATH:process.env.PATH,HOME:profile,TMPDIR:profile,JOY_PLUGIN_PROFILE:profile,SKS_SMOKE_TEST:'1',SKS_SMOKE_STORAGE:path.join(profile,'storage.json'),...(plugin.id==='spreadx'?{SKS_SMOKE_XLSX:'1'}:{})}});
    check.exitCode=probe.status;
    check.stdout=probe.stdout; check.stderr=probe.stderr;
    if(probe.error)throw probe.error;
    if(probe.status!==0)throw Error('Extracted application probe failed');
    const stateLine=probe.stdout.split('\n').find(s=>s.startsWith('APP_SMOKE_STATE '));
    const state=JSON.parse(stateLine?.slice(16)||'{}');
    if(!state.text||!(state.rootChildren>0))throw Error('Empty rendered app');
    if(plugin.id==='spreadx'){
      const xlsxLine=probe.stdout.split('\n').find(s=>s.startsWith('APP_SMOKE_XLSX '));
      const xlsx=JSON.parse(xlsxLine?.slice(15)||'{}');
      if(!xlsx.ok||xlsx.importedSheets<1||xlsx.exportBytes<100)throw Error('Native XLSX import/export failed');
      check.xlsx=xlsx;
    }
    check.passed=!check.diagnosticOnly;
  }catch(error){check.error=error.message;}
  result.checks=result.checks.filter(row=>row.id!==plugin.id);
  result.checks.push(check);
  fs.writeFileSync(path.join(root,'out/mac-native-verification.zip.json'),JSON.stringify(result,null,2));
  console.log(JSON.stringify({id:check.id,passed:check.passed,error:check.error}));
}
result.finishedAt=new Date().toISOString();
fs.writeFileSync(path.join(root,'out/mac-native-verification.zip.json'),JSON.stringify(result,null,2));
process.exitCode=result.checks.every(x=>x.passed)?0:1;
