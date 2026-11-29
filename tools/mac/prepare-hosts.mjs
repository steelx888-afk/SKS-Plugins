import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const tools=path.dirname(fileURLToPath(import.meta.url));
const root=path.join(os.homedir(),'Library/Caches/sks-host-refresh-1129');
fs.mkdirSync(root,{recursive:true});
const report={host:os.hostname(),arch:process.arch,root,startedAt:new Date().toISOString(),products:[],environment:{}};
const output=path.join(tools,'out/mac-host-preparation.zip.json');
const save=()=>fs.writeFileSync(output,JSON.stringify(report,null,2));
function run(command,args,cwd=root,timeout=600000){const r=spawnSync(command,args,{cwd,encoding:'utf8',timeout,killSignal:'SIGKILL',maxBuffer:4*1024*1024});if(r.error||r.status!==0)throw Error(`${command} ${args[0]}: ${r.error?.message||r.stderr?.slice(-2000)}`);return r.stdout.trim();}
try{
 for(const command of ['node','npm','bun','python3','git','gh']){
  try{report.environment[command]=run(command,['--version'],root,10000);}catch(e){report.environment[command]={error:e.message};}
 }
 save();
 for(const product of [
  {id:'lab',repo:'SKS-LAB',commit:'2b6fef7ee964f6506220e81d2a89cd48372f55af'},
  {id:'designz',repo:'SKS-DESIGNZ',commit:'61869a4de408cc0af3b435043566796f63f07924'}
 ]){
  const source=path.join(root,product.repo);const entry={...product,source,status:'cloning'};report.products.push(entry);save();
  if(!fs.existsSync(source))run('gh',['repo','clone',`steelx888-afk/${product.repo}`,source,'--','--depth','1']);
  if(run('git',['rev-parse','HEAD'],source)!==product.commit){
   if(run('git',['status','--porcelain'],source))throw Error('Candidate checkout has local edits; preserved');
   run('git',['fetch','--depth','1','origin',product.commit],source);run('git',['checkout','--detach',product.commit],source);
  }
  entry.checkedCommit=run('git',['rev-parse','HEAD'],source);
  entry.status='source-ready';entry.instructions=fs.existsSync(path.join(source,'AGENTS.md'))?fs.readFileSync(path.join(source,'AGENTS.md'),'utf8'):'';
  entry.packageManager=JSON.parse(fs.readFileSync(path.join(source,'package.json'),'utf8')).packageManager;
  entry.product=JSON.parse(fs.readFileSync(path.join(source,'release/product.json'),'utf8'));
  save();
 }
 report.finishedAt=new Date().toISOString();report.passed=true;save();
}catch(error){report.error=error.message;save();process.exitCode=1;}
