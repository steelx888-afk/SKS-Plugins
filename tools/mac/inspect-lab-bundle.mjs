import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
const out=path.join(import.meta.dirname,'out');
const qa=JSON.parse(fs.readFileSync(path.join(out,'lab-mac-installer-verification.zip.json'))).qa;
const target=path.join(qa,'Applications/SKS LAB.app');
const result=spawnSync('/usr/bin/codesign',['--verify','--deep','--strict','--verbose=4',target],{encoding:'utf8'});
fs.writeFileSync(path.join(out,'lab-mac-bundle-diagnostic.zip.json'),JSON.stringify({target,status:result.status,stdout:result.stdout,stderr:result.stderr},null,2));
