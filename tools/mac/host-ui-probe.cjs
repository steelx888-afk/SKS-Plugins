const fs=require('node:fs');
const path=require('node:path');
const {app}=require('electron');
const result={product:process.env.SKS_QA_PRODUCT,platform:process.platform,arch:process.arch,passed:false};
const output=process.env.SKS_QA_OUTPUT;
let running=false;
const finish=(error)=>{if(error)result.error=String(error.message||error);fs.writeFileSync(output,JSON.stringify(result,null,2));app.exit(error?1:0);};
const watchdog=setTimeout(()=>finish(Error('Native Plugins page verification timed out')),110000);
app.on('browser-window-created',(_event,window)=>{
 window.webContents.on('did-finish-load',async()=>{
  if(running||!window.webContents.getURL().startsWith(process.env.JOY_WEB_URL))return;
  running=true;
  try{
   await new Promise(resolve=>setTimeout(resolve,2500));
   const data=await window.webContents.executeJavaScript(`(async()=>{const r=await fetch('/joy-modules/desk',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'plugins.check_updates'})});if(!r.ok)throw Error('Plugin API HTTP '+r.status);return r.json();})()`);
   result.catalog=data.pluginCatalog;result.plugins=(data.plugins||[]).map(({id,status,latestVersion,downloadSize,detail})=>({id,status,latestVersion,downloadSize,detail}));
   if(data.pluginCatalog?.platform!=='darwin-arm64'||data.catalogError)throw Error('Native catalogue did not select darwin-arm64');
   await window.webContents.executeJavaScript(`window.location.hash='#/plugins'`);
   let text='';
   for(let attempt=0;attempt<60;attempt++){
    text=await window.webContents.executeJavaScript('document.body.innerText');
    if(text.includes('macOS (Apple silicon)')&&text.includes('DocsX')&&text.includes('SpreadX'))break;
    await new Promise(resolve=>setTimeout(resolve,500));
   }
   result.visibleText=text;
   if(!text.includes('macOS (Apple silicon)')||!text.includes('DocsX')||!text.includes('SpreadX'))throw Error('Plugins page did not render native platform and plugin cards');
   const cache=JSON.parse(fs.readFileSync(path.join(process.env.JOY_WORK_ROOT,'plugins/manager/catalog.json'),'utf8'));
   result.selectedAssets=cache.plugins.map(({id,asset})=>({id,url:asset.url,executable:asset.executable,sha256:asset.sha256}));
   if(!result.selectedAssets.length||result.selectedAssets.some(row=>!row.url?.endsWith('-darwin-arm64.zip')||!row.executable?.includes('.app/Contents/MacOS/')))throw Error('A selected asset is not a native Mac bundle');
   result.screenshotBase64=(await window.webContents.capturePage()).toPNG().toString('base64');
   result.passed=true;clearTimeout(watchdog);finish();
  }catch(error){clearTimeout(watchdog);finish(error);}
 });
});
require(path.join(process.env.SKS_QA_SOURCE,'packages/joy-desktop/main.cjs'));
