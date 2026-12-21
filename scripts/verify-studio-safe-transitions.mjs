#!/usr/bin/env node
// Browser regression for Studio's public ES/EN pages. Serves a previously built
// web folder on loopback. --source-overlay checks edited entrypoints before rebundling.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {createReadStream,existsSync} from 'node:fs';
import {mkdir,mkdtemp,readdir,readFile,stat,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {basename,extname,join,resolve,sep} from 'node:path';

const args=new Set(process.argv.slice(2));
const root=resolve(process.env.P2LRN_STUDIO_SITE_ROOT||'.netlify-cdn');
const overlay=resolve('deploy/netlify/site');
const chrome=[process.env.P2LRN_CHROME,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  '/usr/bin/chromium','/usr/bin/google-chrome'].filter(Boolean).find(existsSync);
assert(chrome,'Install Chromium or set P2LRN_CHROME');
assert(existsSync(join(root,'studio','index.html')),'Build the public site before running this test');
const previewFile='/examples/generated/quick-practice-es.p2lrn';
assert(existsSync(join(root,...previewFile.slice(1).split('/'))),'Build the bundled practice courses first');
const delay=(ms)=>new Promise(resolve=>setTimeout(resolve,ms));
const temp=await mkdtemp(join(tmpdir(),'p2lrn-studio-safe-'));
const profile=join(temp,'profile');
const invalid=join(temp,'invalid.p2lrn');
await writeFile(invalid,'This is not a course package.');
const testFile=join(temp,'ready-course.p2lrn');
await writeFile(testFile,await readFile(join(root,...previewFile.slice(1).split('/'))));

const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css',
  '.json':'application/json','.png':'image/png','.webp':'image/webp','.p2lrn':'application/vnd.p2lrn.package','.woff2':'font/woff2'};
const server=createServer((req,res)=>void (async()=>{
  const path=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname);
  let file=resolve(root,'.'+path);
  if(file!==root&&!file.startsWith(root+sep)){res.writeHead(403).end();return;}
  if(path.endsWith('/'))file=join(file,'index.html');
  if(args.has('--source-overlay')&&/^\/(?:en\/)?studio\/studio\.js$/.test(path))file=resolve(overlay,'.'+path);
  const info=await stat(file);
  if(!info.isFile()){res.writeHead(404).end();return;}
  const range=/^bytes=(\d+)-(\d*)$/.exec(String(req.headers.range||''));
  let start=0,end=info.size-1,code=200;
  if(range){
    start=Number(range[1]);end=Math.min(end,range[2]?Number(range[2]):end);
    if(start>end){res.writeHead(416,{'Content-Range':'bytes */'+info.size}).end();return;}
    code=206;res.setHeader('Content-Range','bytes '+start+'-'+end+'/'+info.size);
  }
  res.setHeader('Content-Type',mime[extname(file)]||'application/octet-stream');
  res.setHeader('Content-Length',end-start+1);res.setHeader('Accept-Ranges','bytes');
  res.writeHead(code);
  if(req.method==='HEAD'||!info.size)res.end();else createReadStream(file,{start,end}).pipe(res);
})().catch(()=>{if(!res.headersSent)res.writeHead(404);res.end();}));
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
const browser=spawn(chrome,['--headless=new','--no-first-run','--disable-extensions','--remote-debugging-port=0',
  '--user-data-dir='+profile,'about:blank'],{stdio:'ignore',windowsHide:true});
let ws;
try{
  const until=async(label,check)=>{
    for(let i=0;i<100;i++){try{const result=await check();if(result)return result;}catch{}await delay(120);}
    throw Error('Timed out: '+label);
  };
  const port=await until('browser debugger',async()=>Number((await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]));
  const tabs=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
  ws=new WebSocket(tabs.find(tab=>tab.type==='page').webSocketDebuggerUrl);
  await new Promise((ok,fail)=>{ws.addEventListener('open',ok,{once:true});ws.addEventListener('error',fail,{once:true});});
  let id=0,accept=false;
  const pending=new Map(),dialogs=[],exceptions=[];
  const send=(method,params={})=>new Promise((resolve,reject)=>{
    const seq=++id;pending.set(seq,{resolve,reject});ws.send(JSON.stringify({id:seq,method,params}));
  });
  ws.addEventListener('message',evt=>{
    const packet=JSON.parse(evt.data),task=pending.get(packet.id);
    if(task){pending.delete(packet.id);packet.error?task.reject(Error(packet.error.message)):task.resolve(packet.result);return;}
    if(packet.method==='Page.javascriptDialogOpening'){
      const {type,message}=packet.params;dialogs.push({type,message,accept});
      void send('Page.handleJavaScriptDialog',{accept});
    }
    if(packet.method==='Runtime.exceptionThrown')exceptions.push(packet.params.exceptionDetails.text);
  });
  const call=async(fn,...args)=>{
    const result=await send('Runtime.evaluate',{expression:'('+fn.toString()+')(...'+JSON.stringify(args)+')',returnByValue:true,awaitPromise:true});
    if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description||result.exceptionDetails.text);
    return result.result?.value;
  };
  const action=(id)=>call((name)=>{
    const entry=document.querySelector('[data-ui-action="'+name+'"]');
    if(!entry)throw Error('Missing Studio action '+name);
    const menu=entry.closest('details');if(menu&&!menu.open)menu.querySelector('summary').click();
    entry.focus();entry.click();
  },id);
  const state=()=>call(()=>({surface:document.querySelector('[data-studio-html-surface=true]')?.innerText,
    current:document.querySelector('[data-package-name]')?.textContent,
    dirty:document.querySelector('[data-unsaved-warning]')?.hidden===false,
    status:[...document.querySelectorAll('[role=status]')].filter(e=>e.getClientRects().length).map(e=>e.innerText).join('\n')}));
  const type=async(text)=>{
    await call(()=>{const e=document.querySelector('[data-studio-html-surface=true]');e.focus();
      const range=document.createRange(),selection=getSelection();range.selectNodeContents(e);range.collapse(false);
      selection.removeAllRanges();selection.addRange(range);
    });
    await send('Input.insertText',{text});
  };
  const openUrl=async(url)=>{
    await call((href)=>{
      const menu=document.querySelector('.p2lrn-file-menu');
      if(!menu.open)menu.querySelector('summary').click();
      const input=menu.querySelector('input[type=url]');input.value=href;
      input.nextElementSibling.focus();input.nextElementSibling.click();
    },url);
  };
  const chooseFile=async(file)=>{
    const {root}=await send('DOM.getDocument');
    const {nodeId}=await send('DOM.querySelector',{nodeId:root.nodeId,selector:'input[type=file][data-file]'});
    assert(nodeId);
    await send('DOM.setFileInputFiles',{nodeId,files:[file]});
  };
  function archiveEntries(bytes){
    const files=new Map();
    for(let i=0;i+30<bytes.length&&bytes.readUInt32LE(i)===0x04034b50;){
      const size=bytes.readUInt32LE(i+18),nameLength=bytes.readUInt16LE(i+26),extra=bytes.readUInt16LE(i+28);
      assert.equal(bytes.readUInt16LE(i+8),0,'Browser exporter should use stored entries');
      const p=i+30+nameLength+extra,name=bytes.subarray(i+30,i+30+nameLength).toString();
      files.set(name,bytes.subarray(p,p+size).toString());i=p+size;
    }
    return files;
  }
  const results=[];
  await send('Runtime.enable');await send('Page.enable');await send('DOM.enable');
  for(const [lang,prefix,title] of [['es','/studio/','Primera lección'],['en','/en/studio/','First lesson']]){
    await send('Storage.clearDataForOrigin',{origin,storageTypes:'indexeddb'});
    await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
    await send('Page.navigate',{url:origin+prefix});
    await until(lang+' ready',()=>call((path)=>location.pathname===path&&document.documentElement.dataset.p2lrnStudioReady==='true',prefix));
    await type('STUDIO-SAVED-TEXT-'+lang);
    const baseline=await state();
    assert(baseline.dirty&&baseline.surface.includes('STUDIO-SAVED-TEXT'));
    const okPrompt=lang==='en'?/kept/:/conservó/;
    const prevCount=dialogs.length;
    await openUrl(origin+'/no-course-file.p2lrn');
    await until(lang+' invalid remote',async()=>{const r=await state();return r.dirty&&/404/.test(r.status);});
    await chooseFile(invalid);
    await until(lang+' invalid file',async()=>{const r=await state();return r.dirty&&!/404|verifying|verificando/i.test(r.status);});
    assert.equal(dialogs.length,prevCount);
    assert.equal((await state()).surface,baseline.surface);
    accept=false;
    await openUrl(origin+previewFile);
    await until(lang+' cancelled URL',async()=>okPrompt.test((await state()).status));
    assert.equal(dialogs.length,prevCount+1);
    assert.equal((await state()).surface,baseline.surface);
    await chooseFile(testFile);
    await until(lang+' cancelled file',()=>dialogs.length===prevCount+2);
    assert.equal((await state()).surface,baseline.surface);
    await action('save');
    await until(lang+' draft saved',async()=>!(await state()).dirty);
    await type('STUDIO-AFTER-SAVE-'+lang);
    assert((await state()).dirty);
    await action('recoverDraft');
    await until(lang+' cancelled draft restoration',()=>dialogs.length===prevCount+3);
    assert((await state()).surface.includes('STUDIO-AFTER-SAVE'));
    accept=true;
    await action('recoverDraft');
    await until(lang+' confirmed draft restoration',async()=>{const r=await state();return !r.dirty&&r.surface?.includes('STUDIO-SAVED-TEXT')&&!r.surface.includes('STUDIO-AFTER-SAVE');});
    assert.equal(dialogs.length,prevCount+4);
    assert.equal((await state()).surface.split(title).length-1,1,'Lesson must have one visible title after reopening');
    const downloads=join(temp,'downloads-'+lang);await mkdir(downloads);
    await send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:downloads});
    await action('export');
    const name=await until(lang+' exported archive',async()=>(await readdir(downloads)).find(file=>file.endsWith('.p2lrn')));
    const entries=archiveEntries(await readFile(join(downloads,name)));
    const manifest=JSON.parse(entries.get('META-INF/manifest.json'));
    const markup=entries.get(manifest.files.find(file=>file.mediaType==='text/html').path);
    assert(markup.includes('<title>'+title+'</title>'));
    const body=markup.split(/<body\b[^>]*>/i)[1];
    assert(body&&body.split(title).length-1===1&&body.includes('STUDIO-SAVED-TEXT'));
    const editA='STUDIO-TRANSACTION-A-'+lang,editB='STUDIO-TRANSACTION-B-'+lang;
    await type(editA);
    await call(()=>{
      const descriptor=Object.getOwnPropertyDescriptor(IDBTransaction.prototype,'oncomplete');
      if(!descriptor?.set)throw Error('Missing native transaction event');
      const gate=window.__p2lrnDraftCompletion={release:null};
      Object.defineProperty(IDBTransaction.prototype,'oncomplete',{
        ...descriptor,set(fn){
          if(this.mode!=='readwrite'||!this.objectStoreNames.contains('drafts')||typeof fn!=='function')
            return descriptor.set.call(this,fn);
          Object.defineProperty(IDBTransaction.prototype,'oncomplete',descriptor);
          return descriptor.set.call(this,function(event){
            // The real IndexedDB write is complete; delay only the async
            // continuation that would otherwise label the current editor.
            gate.release=()=>fn.call(this,event);
          });
        }
      });
    });
    await action('save');
    await until(lang+' native write completed before edit B',()=>call(()=>typeof window.__p2lrnDraftCompletion?.release==='function'));
    await type(editB);
    assert((await state()).surface.includes(editB),'Editing remains available during the save');
    await call(()=>{window.__p2lrnDraftCompletion.release();delete window.__p2lrnDraftCompletion;});
    await until(lang+' async save continued',async()=>/borrador guardado|draft saved/i.test((await state()).status));
    assert((await state()).dirty,lang+': B must remain unsaved after A is written');
    await action('save');
    await until(lang+' B saved',async()=>!(await state()).dirty);
    // Reopen via the real draft command, not the live in-memory document.
    await action('recoverDraft');
    await until(lang+' B confirmed in stored draft',async()=>{
      const next=await state();
      return /borrador local recuperado|local draft restored/i.test(next.status)&&next.surface.includes(editB);
    });

    const originalDownloads=(await readdir(downloads)).length;
    await type('STUDIO-EXPORT-BEFORE-'+lang);
    await call(()=>{
      const previous=window.P2LRNReady;
      const gate=window.__p2lrnExportVerification={release:null};
      window.P2LRNReady={then(resolve,reject){
        window.P2LRNReady=previous;
        gate.release=()=>previous.then(resolve,reject);
      }};
    });
    await action('export');
    await until(lang+' exported bytes waiting for verification',()=>call(()=>typeof window.__p2lrnExportVerification?.release==='function'));
    await type('STUDIO-EXPORT-IN-FLIGHT-'+lang);
    await call(()=>{window.__p2lrnExportVerification.release();delete window.__p2lrnExportVerification;});
    await until(lang+' export reports a now-stale package',async()=>/cambió durante la exportación|changed during export/i.test((await state()).status));
    assert((await state()).dirty,lang+': newer changes must not be marked exported');
    assert.equal((await readdir(downloads)).length,originalDownloads,'A stale package must not download');
    await action('save');
    await until(lang+' newer edits saved for close test',async()=>!(await state()).dirty);
    await action('offline');
    await until(lang+' offline dialog opened',()=>call(()=>document.querySelector('[data-offline-dialog]')?.open));
    await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
    await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
    await until(lang+' modal closed with focus on File',()=>call(()=>!document.querySelector('[data-offline-dialog]')?.open
      &&document.activeElement?.matches('.p2lrn-file-menu summary')));
    await chooseFile(testFile);
    await until(lang+' valid file opened',async()=>(await state()).current===basename(testFile));
    assert.equal(dialogs.length,prevCount+4,'Clean state must not require confirmation');

    results.push({lang,errorsPreservedEdits:true,cancelledUrlFileAndRecovery:true,confirmedDraftRestored:true,exportTitleAndBodyValid:true,modalKeyboardFocusRestored:true,cleanFileOpened:true,saveRaceProtected:true,exportRaceProtected:true});
  }
  assert.deepEqual(exceptions,[]);
  console.log(JSON.stringify({ok:true,viewport:'390x844 emulated Chromium',results}));
}finally{
  ws?.close();browser.kill();server.closeAllConnections();server.close();
  await delay(250);await rm(temp,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}
