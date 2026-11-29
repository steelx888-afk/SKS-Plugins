import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.dirname(fileURLToPath(import.meta.url));
const inputs = JSON.parse(fs.readFileSync(path.join(root, 'release-inputs.json'), 'utf8'));
const readTail = file => { try { const f = fs.openSync(file, 'r'); try { const size=fs.fstatSync(f).size; const buffer=Buffer.alloc(Math.min(size,12000)); fs.readSync(f,buffer,0,buffer.length,size-buffer.length); return buffer.toString().replace(/gh[pousr]_[A-Za-z0-9_]+/g,'[redacted]'); } finally {fs.closeSync(f);} } catch {return '';} };
http.createServer((req,res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {res.writeHead(405); return res.end();}
  if (req.url === '/status.json') {
    const artifacts = fs.existsSync(path.join(root,'out')) ? fs.readdirSync(path.join(root,'out')).filter(n=>/\.zip(?:\.json)?$/.test(n)) : [];
    res.writeHead(200, {'Content-Type':'application/json','Cache-Control':'no-store'});
    return res.end(JSON.stringify({host:'mac-mini-c', arch:process.arch, time:new Date().toISOString(), summary:readTail(path.join(root,'build-run.log')), logs: Object.fromEntries(inputs.plugins.map(p=>[p.id,readTail(path.join(root,'logs',p.id+'.log'))])), artifacts}));
  }
  const match = /^\/artifact\/([A-Za-z0-9_.-]+\.zip(?:\.json)?)$/.exec(req.url || '');
  if (!match) {res.writeHead(404); return res.end();}
  const file=path.join(root,'out',match[1]);
  // Never expose an incomplete ZIP or source checkout.
  if (!fs.existsSync(file) || (!file.endsWith('.json') && !fs.existsSync(file+'.json'))) {res.writeHead(404); return res.end();}
  res.writeHead(200,{'Content-Type':file.endsWith('.json')?'application/json':'application/zip','Content-Length':fs.statSync(file).size});
  if(req.method==='HEAD')return res.end();
  fs.createReadStream(file).pipe(res);
}).listen(18765,'127.0.0.1',()=>console.log('Build status listening on loopback port 18765'));
