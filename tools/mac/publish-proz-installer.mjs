import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
const out=path.join(import.meta.dirname,'out');
const build=JSON.parse(fs.readFileSync(path.join(out,'proz-mac-installer-build.zip.json')));
const verified=JSON.parse(fs.readFileSync(path.join(out,'proz-mac-installer-verification.zip.json')));
if(!build.passed||!verified.passed||build.payload.sourceCommit!==verified.sourceCommit||verified.version!==build.payload.version)throw Error('Exact installed native package must pass before publication');
const repo='steelx888-afk/SKS-Downloads',tag='proz-'+build.payload.version;
const report={startedAt:new Date().toISOString(),version:build.payload.version,sourceCommit:build.payload.sourceCommit,phase:'preflight'};
const save=()=>fs.writeFileSync(path.join(out,'proz-mac-publication.zip.json'),JSON.stringify(report,null,2));save();
function gh(args){const p=spawnSync('gh',args,{encoding:'utf8',timeout:30*60000,maxBuffer:8*1024*1024});if(p.status!==0||p.error)throw Error((p.error?.message||p.stderr).slice(-1200));return p.stdout;}
try{
 const remote=spawnSync('git',['ls-remote','origin','refs/heads/main'],{cwd:build.source,encoding:'utf8'});
 if(remote.status!==0||remote.stdout.split(/\s/)[0]!==report.sourceCommit)throw Error('Published source main does not match native package');
 for(const file of build.payload.files){const hash=createHash('sha256');for await(const part of fs.createReadStream(file.file))hash.update(part);if(hash.digest('hex')!==file.sha256||fs.statSync(file.file).size!==file.size)throw Error('Artifact changed since build');}
 const releases=JSON.parse(gh(['api',`repos/${repo}/releases?per_page=100`]));
 let release=releases.find(x=>x.tag_name===tag);
 // Existing versioned assets remain immutable; adding the verified Mac platform is allowed.
 if(!release){
  const notes=path.join(build.output,'public-release-notes.md');fs.copyFileSync(path.join(build.source,`release/notes/${report.version}.md`),notes);
  gh(['release','create',tag,'--repo',repo,'--draft','--title',`SKS PROZ ${report.version} for Mac`,'--notes-file',notes]);
 }
 report.phase='uploading';save();
 release=JSON.parse(gh(['api',`repos/${repo}/releases?per_page=100`])).find(x=>x.tag_name===tag);
 if(!release)throw Error('Draft release not found');
 const endpoint=`repos/${repo}/releases/${release.id}`;
 for(const file of build.payload.files){
  const existing=release.assets.find(x=>x.name===file.name);
  if(existing){if(existing.digest!==`sha256:${file.sha256}`||existing.size!==file.size)throw Error('Conflicting existing asset');continue;}
  gh(['release','upload',tag,file.file,'--repo',repo]);
 }
 release=JSON.parse(gh(['api',endpoint]));
 for(const file of build.payload.files){const asset=release.assets.find(x=>x.name===file.name);if(!asset||asset.state!=='uploaded'||asset.size!==file.size||asset.digest!==`sha256:${file.sha256}`)throw Error('Hosted asset verification failed');}
 report.phase='publishing';save();
 if(release.draft)gh(['release','edit',tag,'--repo',repo,'--draft=false','--latest=false']);
 release=JSON.parse(gh(['api',endpoint]));
 if(release.draft||!release.published_at)throw Error('Release is not public');
 report.phase='published';report.url=release.html_url;report.assets=release.assets.map(x=>({name:x.name,size:x.size,digest:x.digest,url:x.browser_download_url}));report.verifiedAt=new Date().toISOString();save();
}catch(error){report.error=error.message;report.phase='failed';save();process.exitCode=1;}


