import {execFile, spawn} from 'node:child_process';
import {cp, mkdir, mkdtemp, readFile, rm, stat, writeFile} from 'node:fs/promises';
import {createReadStream, existsSync} from 'node:fs';
import http from 'node:http';
import {tmpdir} from 'node:os';
import {basename, dirname, extname, join, resolve, sep} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {promisify} from 'node:util';

const execFileAsync = promisify(execFile);
const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const gateRoot = join(root, '.npm-pack-gate');
const installRoot = join(gateRoot, 'install');
const copiedRuntime = join(gateRoot, 'copied-runtime');
const toolkitRoot = join(installRoot, 'node_modules', '@p2lrn', 'toolkit');
const browserRoot = join(gateRoot, 'browser-runtime');
const coursesRoot = join(browserRoot, 'courses');
const encoder = new TextEncoder();

async function importFile(path) {
  return import(pathToFileURL(path).href);
}

function mediaType(path) {
  const ext = extname(path).toLowerCase();
  return ({
    '.html':'text/html; charset=utf-8',
    '.htm':'text/html; charset=utf-8',
    '.js':'text/javascript; charset=utf-8',
    '.mjs':'text/javascript; charset=utf-8',
    '.css':'text/css; charset=utf-8',
    '.json':'application/json; charset=utf-8',
    '.xml':'application/xml; charset=utf-8',
    '.svg':'image/svg+xml',
    '.png':'image/png',
    '.jpg':'image/jpeg',
    '.jpeg':'image/jpeg',
    '.gif':'image/gif',
    '.webp':'image/webp',
    '.woff':'font/woff',
    '.woff2':'font/woff2',
    '.ttf':'font/ttf',
    '.mp3':'audio/mpeg',
    '.mp4':'video/mp4',
    '.p2lrn':'application/vnd.p2lrn.package',
  })[ext] ?? 'application/octet-stream';
}

function createStaticServer(base, {cors=false,studioApi=null} = {}) {
  const rootPath = resolve(base);
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1/');
      if(studioApi && url.pathname.startsWith('/api/p2lrn/studio/')){
        const method=String(req.method??'GET').toUpperCase();
        if(method!=='POST'){res.writeHead(405,{Allow:'POST'});res.end('Method Not Allowed');return;}
        const limit=24*1024*1024;
        const bodyChunks=[];let size=0;
        for await(const chunk of req){
          size+=chunk.length;if(size>limit){res.writeHead(413);res.end('Oversized UI test request');return;}
          bodyChunks.push(chunk);
        }
        const request=new Request(url.href,{
          method:'POST',headers:req.headers,body:Buffer.concat(bodyChunks),
        });
        let reply;
        if(url.pathname==='/api/p2lrn/studio/import')reply=await studioApi.handleP2LRNStudioExternalImport(request);
        else if(url.pathname==='/api/p2lrn/studio/read')reply=await studioApi.handleP2LRNStudioReader(request);
        else if(url.pathname==='/api/p2lrn/studio/save')reply=await studioApi.handleP2LRNStudioSave(request,{root:rootPath,coursePath:'courses',allowClientPath:false});
        else{res.writeHead(404);res.end('Unknown Studio operation');return;}
        const headers=Object.fromEntries(reply.headers.entries());
        res.writeHead(reply.status,headers);
        res.end(Buffer.from(await reply.arrayBuffer()));
        return;
      }
      const decoded = decodeURIComponent(url.pathname);
      const relative = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '');
      const file = resolve(rootPath, relative);
      if (file !== rootPath && !file.startsWith(rootPath + sep)) {
        res.writeHead(403); res.end('Forbidden'); return;
      }
      let info;
      try { info = await stat(file); } catch { res.writeHead(404); res.end('Not Found'); return; }
      if (!info.isFile()) { res.writeHead(404); res.end('Not Found'); return; }

      if (cors) {
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      }
      res.setHeader('Content-Type', mediaType(file));
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Cache-Control', 'no-store');
      const method = String(req.method ?? 'GET').toUpperCase();
      const range = req.headers.range;
      if (range) {
        const match = /^bytes=(\d+)-(\d*)$/u.exec(String(range));
        if (!match) { res.writeHead(416, {'Content-Range':`bytes */${info.size}`}); res.end(); return; }
        const start = Number(match[1]);
        const end = match[2] ? Number(match[2]) : info.size - 1;
        if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start || end >= info.size) {
          res.writeHead(416, {'Content-Range':`bytes */${info.size}`}); res.end(); return;
        }
        res.writeHead(206, {
          'Content-Range':`bytes ${start}-${end}/${info.size}`,
          'Content-Length':String(end - start + 1),
        });
        if (method === 'HEAD') { res.end(); return; }
        createReadStream(file, {start,end}).pipe(res);
        return;
      }
      res.setHeader('Content-Length', String(info.size));
      res.writeHead(200);
      if (method === 'HEAD') { res.end(); return; }
      createReadStream(file).pipe(res);
    } catch (error) {
      res.writeHead(500);
      res.end(String(error?.message ?? error));
    }
  });
}

function listen(server) {
  return new Promise((resolvePromise, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolvePromise(address.port);
    });
  });
}

export async function findChrome() {
  const candidates = [
    process.env.CHROME_BIN,
    process.env.CHROMIUM_BIN,
    process.env.CHROME_PATH,
    process.env.EDGE_BIN,
    process.platform === 'win32' ? 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe' : null,
    process.platform === 'win32' ? 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe' : null,
    process.platform === 'win32' ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' : null,
    process.platform === 'win32' ? 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe' : null,
    process.platform === 'win32' ? 'C:\\Program Files\\Chromium\\Application\\chrome.exe' : null,
    'google-chrome',
    'google-chrome-stable',
    'chromium',
    'chromium-browser',
  ].filter(Boolean);
  for (const candidate of candidates) {
    // Installed Windows browsers can hand off "--version" to an existing
    // session and exit non-zero. Path existence is sufficient here: the
    // actual CDP browser startup is verified by the subsequent E2E gate.
    if (candidate.includes('/') || candidate.includes('\\')) {
      if (!existsSync(candidate)) continue;
      try { if ((await stat(candidate)).isFile()) return candidate; }
      catch {}
      continue;
    }
    try {
      await execFileAsync(candidate, ['--version'], {timeout:5000, maxBuffer:1024*1024});
      return candidate;
    } catch {}
  }
  throw new Error('A Chromium-based browser (Chrome, Edge or Chromium) is required for the real npm browser gate, but none was found on this runner.');
}

async function writeZipFixture(path, entries) {
  const {writeZip} = await importFile(join(toolkitRoot,'dist','core','zip.js'));
  const encoded = entries.map(([name,text])=>({
    path:name,
    data:encoder.encode(text),
    mediaType:mediaType(name),
    method:8,
  }));
  await writeFile(path, writeZip(encoded));
}

async function synthesizeExternalPackages() {
  const {convertExternalPackage} = await importFile(join(toolkitRoot,'dist','creator','external.js'));

  const fixtures = [
    {
      name:'common-cartridge.p2lrn',
      source:'common-cartridge.imscc',
      entries:[
        ['imsmanifest.xml',`<?xml version="1.0" encoding="UTF-8"?>
<manifest xmlns="http://www.imsglobal.org/xsd/imsccv1p3/imscp_v1p1" identifier="cc-browser">
  <metadata><schema>IMS Common Cartridge</schema><schemaversion>1.3.0</schemaversion></metadata>
  <organizations default="org1"><organization identifier="org1"><title>CC Browser</title><item identifier="i1" identifierref="r1"><title>Page</title></item></organization></organizations>
  <resources><resource identifier="r1" type="webcontent" href="index.html"><file href="index.html"/></resource></resources>
</manifest>`],
        ['index.html','<!doctype html><html><body><h1 id="cc-ok">Common Cartridge browser OK</h1></body></html>'],
      ],
    },
    {
      name:'ims-content-package.p2lrn',
      source:'ims-content.zip',
      entries:[
        ['imsmanifest.xml',`<?xml version="1.0" encoding="UTF-8"?>
<manifest xmlns="http://www.imsglobal.org/xsd/imscp_v1p1" identifier="ims-browser">
  <metadata><schema>IMS Content</schema><schemaversion>1.1.4</schemaversion></metadata>
  <organizations default="org1"><organization identifier="org1"><title>IMS Browser</title><item identifier="i1" identifierref="r1"><title>Lesson</title></item></organization></organizations>
  <resources><resource identifier="r1" type="webcontent" href="lesson.html"><file href="lesson.html"/></resource></resources>
</manifest>`],
        ['lesson.html','<!doctype html><html><body><h1 id="ims-ok">IMS browser OK</h1></body></html>'],
      ],
    },
    {
      name:'tincan-package.p2lrn',
      source:'tincan.zip',
      entries:[
        ['tincan.xml',`<?xml version="1.0" encoding="UTF-8"?>
<tincan><activities><activity id="https://example.invalid/tincan/browser"><name>Tin Can Browser</name><launch>index.html</launch></activity></activities></tincan>`],
        ['index.html','<!doctype html><html><body><h1 id="tincan-ok">Tin Can browser OK</h1></body></html>'],
      ],
    },
    {
      name:'qti3-interactive.p2lrn',
      source:'qti3-interactive.zip',
      entries:[
        ['imsmanifest.xml',`<?xml version="1.0" encoding="UTF-8"?>
<manifest xmlns="http://www.imsglobal.org/xsd/imscp_v1p1" identifier="qti-browser">
  <metadata><schema>QTI Package</schema><schemaversion>3.0</schemaversion></metadata>
  <organizations/>
  <resources><resource identifier="ITEM1" type="imsqti_item_xmlv3p0" href="item.xml"><file href="item.xml"/></resource></resources>
</manifest>`],
        ['item.xml',`<?xml version="1.0" encoding="UTF-8"?>
<qti-assessment-item xmlns="http://www.imsglobal.org/xsd/imsqtiasi_v3p0" identifier="item-1" title="QTI Browser">
  <qti-response-declaration identifier="RESPONSE" cardinality="single" base-type="identifier">
    <qti-correct-response><qti-value>A</qti-value></qti-correct-response>
  </qti-response-declaration>
  <qti-item-body>
    <p>Which planet is red?</p>
    <qti-choice-interaction response-identifier="RESPONSE" max-choices="1">
      <qti-prompt>Select one</qti-prompt>
      <qti-simple-choice identifier="A">Mars</qti-simple-choice>
      <qti-simple-choice identifier="B">Venus</qti-simple-choice>
    </qti-choice-interaction>
  </qti-item-body>
</qti-assessment-item>`],
      ],
    },
    {
      name:'scorm12-interactive.p2lrn',
      source:'scorm12-interactive.zip',
      entries:[
        ['imsmanifest.xml',`<?xml version="1.0" encoding="UTF-8"?>
<manifest identifier="scorm-browser" version="1"
 xmlns="http://www.imsproject.org/xsd/imscp_rootv1p1p2"
 xmlns:adlcp="http://www.adlnet.org/xsd/adlcp_rootv1p2">
  <metadata><schema>ADL SCORM</schema><schemaversion>1.2</schemaversion></metadata>
  <organizations default="ORG1"><organization identifier="ORG1"><title>SCORM Browser</title><item identifier="ITEM1" identifierref="RES1"><title>Lesson</title></item></organization></organizations>
  <resources><resource identifier="RES1" type="webcontent" adlcp:scormtype="sco" href="index.html"><file href="index.html"/></resource></resources>
</manifest>`],
        ['index.html',`<!doctype html><html><body><h1>SCORM browser OK</h1><script>
(function(){var api=null;try{api=window.API||(window.parent&&window.parent.API)||null;}catch(e){}if(!api)throw new Error('SCORM API missing');if(api.LMSInitialize('')!=='true')throw new Error('SCORM init failed');api.LMSSetValue('cmi.core.lesson_status','incomplete');api.LMSCommit('');})();
<\/script></body></html>`],
      ],
    },
  ];

  for (const fixture of fixtures) {
    const source = join(browserRoot, fixture.source);
    const output = join(coursesRoot, fixture.name);
    await writeZipFixture(source, fixture.entries);
    convertExternalPackage(source, output);
  }
}

async function prepareCourses() {
  await rm(browserRoot, {recursive:true, force:true});
  await mkdir(coursesRoot, {recursive:true});
  const canonical = join(root,'examples','canonical','external');
  const copies = [
    ['h5p-crossword.p2lrn','h5p-crossword.p2lrn'],
    ['cmi5-catapult-pre-post.p2lrn','cmi5-catapult-pre-post.p2lrn'],
  ];
  for (const [from,to] of copies) await cp(join(canonical,from), join(coursesRoot,to));
  await cp(join(root,'examples','canonical','native-questionnaire-course.p2lrn'), join(coursesRoot,'native-questionnaire-course.p2lrn'));
  await synthesizeExternalPackages();

  const {createMultipartPackage} = await importFile(join(toolkitRoot,'dist','tools','multipart.js'));
  createMultipartPackage(
    join(coursesRoot,'cmi5-catapult-pre-post.p2lrn'),
    join(coursesRoot,'cmi5-multipart.p2lrn'),
    {partSize:1024*1024},
  );
}

async function writeHarness(runtimeOrigin) {
  const html=`<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>P2LRN npm browser gate</title>
<style>body{margin:0;padding:12px;background:#f3f5f8;font:14px system-ui,sans-serif}#result{display:none!important}p2lrn-player{display:block;width:100%;max-width:1320px;margin:0 auto;min-height:480px}</style>
</head><body>
<pre id="result" data-status="BOOT">BOOT</pre>
<script>
const result=document.getElementById('result');
const events=[];
let finished=false;
function finish(status,detail){
  if(finished)return;finished=true;
  result.dataset.status=status;
  result.textContent=JSON.stringify({status,detail,events},null,2);
}
addEventListener('error',e=>finish('FAIL',{phase:'window-error',message:e.message}));
addEventListener('unhandledrejection',e=>finish('FAIL',{phase:'unhandledrejection',message:String(e.reason?.message||e.reason)}));
</script>
<script src="${runtimeOrigin}/p2lrn.js"></script>
<script>
(async()=>{
  try{await window.P2LRNReady;}catch(e){finish('FAIL',{phase:'loader',message:String(e?.message||e)});return;}
  if(typeof window.P2LRN?.createHttpCollaborationProvider!=='function'||window.P2LRN?.COLLABORATION_HTTP_VERSION!=='1'){
    finish('FAIL',{phase:'collaboration-http-api-missing',version:window.P2LRN?.version});return;
  }
  const params=new URLSearchParams(location.search);
  const course=params.get('course');
  const authoredCourse=params.get('authored')==='1';
  const importedScorm=params.get('importedScorm')==='1';
  const importedReader=params.get('importedReader')==='1';
  const nativeGameKind=params.get('nativeGame');
  const commonCartridge=course==='common-cartridge.p2lrn';
  const p=document.createElement('p2lrn-player');
  p.id='player';
  p.setAttribute('src','/courses/'+course);
  const node=params.get('node');if(node)p.setAttribute('node',node);
  for(const name of ['p2lrn:ready','p2lrn:rendered','p2lrn:activityready','p2lrn:statechange','p2lrn:error']){
    p.addEventListener(name,e=>{
      let detail=e.detail;
      try{detail=JSON.parse(JSON.stringify(detail));}catch{detail=String(detail);}
      events.push({name,detail});
      if(name==='p2lrn:error')finish('FAIL',{phase:'p2lrn-error',detail});
      if(name==='p2lrn:rendered'&&(authoredCourse||importedReader)){
        const frame=p.shadowRoot?.querySelector('iframe.p2lrn-html');
        const srcdoc=frame?.getAttribute('srcdoc')||'';
        const marker=authoredCourse?'Este contenido fue editado a través del editor instalado con npm.':
          'Documento importado desde la interfaz.';
        if(!frame||!srcdoc.includes(marker)){
          finish('FAIL',{phase:'passive-render-contract',course,renderer:detail?.rendererId,marker,frame:!!frame});
          return;
        }
        finish('PASS',{course,renderer:detail?.rendererId,passiveContentVerified:true});
      }
      if(name==='p2lrn:activityready'){
        if(commonCartridge){
          const frame=p.shadowRoot?.querySelector('iframe.p2lrn-package-runtime');
          const sandbox=frame?.getAttribute('sandbox');
          if(!frame||sandbox!=='allow-scripts'){
            finish('FAIL',{phase:'common-cartridge-isolation-contract',course,sandbox,frame:!!frame});
            return;
          }
          // The driver separately asserts the fixture marker in the actual opaque frame.
          finish('PASS',{course,activity:detail,opaquePackageFrame:true});
          return;
        }
        if(nativeGameKind)return; // Dedicated native game visual inspector makes the pass/fail decision.
        if(importedScorm){
          if(detail?.runtime!=='scorm'||detail?.scormVersion!=='1.2'){
            finish('FAIL',{phase:'studio-imported-scorm-not-replayed',course,detail});
            return;
          }
          finish('PASS',{course,importedFromStudio:true,runtime:detail.runtime,version:detail.scormVersion});
          return;
        }
        if(course.includes('h5p')){
          const frame=p.shadowRoot?.querySelector('iframe.p2lrn-h5p-frame');
          const allow=frame?.getAttribute('allow')||'';
          if(!frame||!allow.toLowerCase().includes('fullscreen')){
            finish('FAIL',{phase:'fullscreen-contract',course,allow,frame:!!frame});
            return;
          }
        }
        if(course==='qti3-interactive.p2lrn'){
          const text=p.shadowRoot?.textContent||'';
          if(!text.includes('Mars')||!text.includes('Select one')){
            finish('FAIL',{phase:'qti3-render-contract',course,text:text.slice(0,1600)});
            return;
          }
        }
        if(course==='scorm12-interactive.p2lrn'){
          setTimeout(()=>{
            const stateEvent=[...events].reverse().find((item)=>item.name==='p2lrn:statechange');
            const lessonStatus=stateEvent?.detail?.state?.values?.['cmi.core.lesson_status'];
            if(!stateEvent||lessonStatus!=='incomplete'){
              finish('FAIL',{phase:'scorm-inline-script-contract',course,lessonStatus,events});
              return;
            }
            finish('PASS',{course,activity:detail,inlineScriptExecuted:true,lessonStatus});
          },100);
          return;
        }
        finish('PASS',{course,activity:detail,fullscreenContract:course.includes('h5p')?true:null});
      }
    });
  }
  document.body.append(p);
  if(nativeGameKind){
    const started=Date.now();
    const timer=setInterval(()=>{
      if(finished){clearInterval(timer);return;}
      const root=p.shadowRoot;
      const shell=root?.querySelector('.p2lrn-game-shell');
      if(!shell){
        if(Date.now()-started>11000){clearInterval(timer);finish('FAIL',{phase:'native-game-not-rendered',nativeGameKind});}
        return;
      }
      const bb=el=>el?.getBoundingClientRect();
      const overflow=Math.max(0,document.documentElement.scrollWidth-innerWidth);
      if(nativeGameKind==='rosco'){
        const letters=[...root.querySelectorAll('.p2lrn-rosco-letter')];
        if(letters.length<4)return;
        const positions=letters.map(el=>bb(el));
        const spreadY=Math.max(...positions.map(x=>x.top))-Math.min(...positions.map(x=>x.top));
        const circle=Boolean(root.querySelector('.p2lrn-rosco-center'))&&spreadY>75;
        clearInterval(timer);
        finish(circle&&overflow<=2?'PASS':'VISUAL_FAIL',{
          kind:'rosco',letters:letters.length,circle,spreadY,
          overflow,center:!!root.querySelector('.p2lrn-rosco-center'),
          content:root.textContent.slice(0,220),
        });return;
      }
      if(nativeGameKind==='crossword'){
        const grid=root.querySelector('.p2lrn-crossword-grid');
        const cells=[...root.querySelectorAll('.p2lrn-crossword-cell')];
        if(!grid||!cells.length)return;
        const rectangles=cells.slice(0,12).map(el=>bb(el));
        const ratios=rectangles.filter(x=>x.width&&x.height).map(x=>x.width/x.height);
        const square=ratios.length&&ratios.every(x=>Math.abs(x-1)<0.18);
        const wrap=root.querySelector('.p2lrn-crossword-wrap');
        const scroll=wrap?Math.max(0,wrap.scrollWidth-wrap.clientWidth):0;
        clearInterval(timer);
        finish(square&&overflow<=2&&scroll<=2?'PASS':'VISUAL_FAIL',{
          kind:'crossword',cells:cells.length,gridWidth:bb(grid)?.width,
          square,ratios,overflow,internalScroll:scroll,
          hasClueButtons:root.querySelectorAll('.p2lrn-crossword-clue').length>0,
        });return;
      }
      clearInterval(timer);
      finish(overflow<=2?'PASS':'VISUAL_FAIL',{
        kind:nativeGameKind,overflow,actions:root.querySelectorAll('button').length,
        content:root.textContent.slice(0,320),
      });
    },160);
  }
  // This page is executed with Chrome virtual time. An in-page timeout can
  // expire while network/runtime IPC is still progressing and produce a false
  // failure. The outer Chrome timeout and virtual-time budget are the deadline;
  // runCourse still fails unless the page explicitly reaches PASS.
})();
</script>
</body></html>`;
  await writeFile(join(browserRoot,'index.html'),html);

  const questionnaireHtml=`<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>P2LRN questionnaire npm gate</title>
<style>body{margin:0;padding:12px;background:#f3f5f8;font:14px system-ui,sans-serif}#result{display:none!important}p2lrn-player{display:block;width:100%;max-width:1320px;margin:0 auto;min-height:480px}</style>
</head><body>
<pre id="result" data-status="BOOT">BOOT</pre>
<script>
const result=document.getElementById('result');
const events=[];
let finished=false;
let storedState=null;
let saveCount=0;
let loadCount=0;
let reportedScore=null;
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
function clone(value){return value==null?value:JSON.parse(JSON.stringify(value));}
function finish(status,detail){
  if(finished)return;finished=true;
  result.dataset.status=status;
  result.textContent=JSON.stringify({status,detail,events,saveCount,loadCount,reportedScore,storedState},null,2);
}
addEventListener('error',e=>finish('FAIL',{phase:'window-error',message:e.message}));
addEventListener('unhandledrejection',e=>finish('FAIL',{phase:'unhandledrejection',message:String(e.reason?.message||e.reason)}));
</script>
<script src="${runtimeOrigin}/p2lrn.js"></script>
<script>
(async()=>{
  let api;
  try{api=await window.P2LRNReady;}catch(e){finish('FAIL',{phase:'loader',message:String(e?.message||e)});return;}
  const adapter=api.createHostAdapter({
    async loadState(){loadCount++;return clone(storedState);},
    async saveState(state){saveCount++;storedState=clone(state);},
    async reportScore(score){reportedScore=clone(score);},
    async emitEvent(event){events.push({name:'adapter:'+String(event?.type||event?.name||'event'),detail:clone(event)});}
  });

  const attachEvents=(p)=>{
    for(const name of ['p2lrn:ready','p2lrn:rendered','p2lrn:progress','p2lrn:statechange','p2lrn:score','p2lrn:complete','p2lrn:error']){
      p.addEventListener(name,e=>{
        let detail=e.detail;
        try{detail=clone(detail);}catch{detail=String(detail);}
        events.push({name,detail});
        if(name==='p2lrn:error')finish('FAIL',{phase:'p2lrn-error',detail});
      });
    }
  };

  const makePlayer=()=>{
    const p=document.createElement('p2lrn-player');
    p.setAttribute('src','/courses/native-questionnaire-course.p2lrn');
    p.adapter=adapter;
    attachEvents(p);
    return p;
  };

  const waitFor=async(check,timeout=8000)=>{
    const started=Date.now();
    while(Date.now()-started<timeout){
      const value=check(); if(value)return value;
      await sleep(40);
    }
    return null;
  };

  const setInput=(input,value,eventName)=>{
    if(input.value!==undefined)input.value=value;
    if('checked' in input && typeof value==='boolean')input.checked=value;
    input.dispatchEvent(new Event(eventName,{bubbles:true}));
  };

  const answerVisible=async(p)=>{
    const root=p.shadowRoot;
    if(!root)return false;
    let changed=false;

    const radios=[...root.querySelectorAll('input[type="radio"]:not(:disabled)')];
    const radioGroups=new Map();
    for(const input of radios){
      const name=input.name||'__radio__';
      if(!radioGroups.has(name))radioGroups.set(name,[]);
      radioGroups.get(name).push(input);
    }
    for(const group of radioGroups.values()){
      if(!group.some(x=>x.checked)&&group[0]){setInput(group[0],true,'change');changed=true;}
    }

    for(const input of root.querySelectorAll('input[type="checkbox"]:not(:disabled)')){
      if(!input.checked){setInput(input,true,'change');changed=true;break;}
    }
    for(const input of root.querySelectorAll('input[type="text"]:not(:disabled), textarea:not(:disabled)')){
      if(!String(input.value||'').trim()){setInput(input,'respuesta','input');changed=true;}
    }
    for(const select of root.querySelectorAll('select:not(:disabled)')){
      const option=[...select.options].find(o=>o.value);
      if(option&&select.value!==option.value){setInput(select,option.value,'change');changed=true;}
    }

    const move=[...root.querySelectorAll('button[aria-label="Mover abajo"]:not(:disabled)')][0];
    if(move){move.click();changed=true;await sleep(60);}
    return changed;
  };

  const p=makePlayer();
  document.body.append(p);
  if(!await waitFor(()=>p.shadowRoot?.querySelector('.p2lrn-q-card'))){
    finish('FAIL',{phase:'questionnaire-mount',text:p.shadowRoot?.textContent||''});return;
  }

  for(let step=0;step<30;step++){
    await answerVisible(p);
    await sleep(100);
    const buttons=[...p.shadowRoot.querySelectorAll('button:not(:disabled)')];
    const finishButton=buttons.find(b=>b.textContent.trim()==='Finalizar');
    if(finishButton){finishButton.click();break;}
    const next=buttons.find(b=>b.textContent.trim()==='Siguiente');
    if(!next){finish('FAIL',{phase:'questionnaire-navigation',step,text:p.shadowRoot.textContent});return;}
    next.click();
    await sleep(100);
  }

  if(!await waitFor(()=>events.some(e=>e.name==='p2lrn:complete'),6000)){
    finish('FAIL',{phase:'completion-timeout',text:p.shadowRoot?.textContent||''});return;
  }
  await sleep(250);

  const requiredEvents=['p2lrn:progress','p2lrn:statechange','p2lrn:score','p2lrn:complete'];
  const missing=requiredEvents.filter(name=>!events.some(e=>e.name===name));
  if(missing.length){finish('FAIL',{phase:'events-missing',missing});return;}
  if(!storedState||storedState.completed!==true||saveCount<1){finish('FAIL',{phase:'state-not-saved',saveCount,storedState});return;}
  if(!reportedScore){finish('FAIL',{phase:'score-not-reported'});return;}

  p.remove();
  const resumed=makePlayer();
  document.body.append(resumed);
  if(!await waitFor(()=>resumed.shadowRoot?.textContent?.includes('Resultado')||resumed.shadowRoot?.textContent?.includes('Respuestas enviadas'),8000)){
    finish('FAIL',{phase:'resume-failed',loadCount,text:resumed.shadowRoot?.textContent||''});return;
  }
  if(loadCount<2){finish('FAIL',{phase:'load-state-not-reused',loadCount});return;}

  finish('PASS',{
    progress:true,
    statePersistence:true,
    scoreReporting:true,
    completion:true,
    resume:true,
    saveCount,
    loadCount,
    score:reportedScore
  });
})();
</script>
</body></html>`;
  await writeFile(join(browserRoot,'questionnaire.html'),questionnaireHtml);
}

const sleep = (ms) => new Promise((resolvePromise) => setTimeout(resolvePromise, ms));

async function prepareInstalledStudioBrowser(){
  await cp(join(installRoot,'node_modules','@p2lrn','studio','dist'),
    join(browserRoot,'studio','current','dist'),{recursive:true,force:true});
  await cp(join(installRoot,'node_modules','@p2lrn','player','dist'),
    join(browserRoot,'player','current','dist'),{recursive:true,force:true});
  const html=String.raw`<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Studio npm UI gate</title>
<style>body{background:#f4f5f7;padding:14px;font-family:system-ui,sans-serif}h1{font-size:19px}p2lrn-studio{display:block}#result{font-size:10px;white-space:pre-wrap}</style>
<script src="/studio/current/dist/p2lrn-studio.js"></script></head>
<body><h1>Studio npm: creación, importación y previsualización visual</h1>
<p2lrn-studio id="studio" save-endpoint="/api/p2lrn/studio/save" reader-endpoint="/api/p2lrn/studio/read" import-endpoint="/api/p2lrn/studio/import" course-path="courses"></p2lrn-studio>
<pre id="result" data-status="BOOT">BOOT</pre>
<script>
(function(){
const output=document.getElementById('result');
const events=[];
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const wait=async(fn,label,ms=13000)=>{
  const started=Date.now();
  while(Date.now()-started<ms){const value=fn();if(value)return value;await sleep(60);}
  throw new Error('Timeout at '+label);
};
const finish=(status,detail)=>{output.dataset.status=status;output.textContent=JSON.stringify({status,detail,events},null,2)};
(async()=>{
try{
  await wait(()=>window.P2LRNStudioReady,'npm Studio loader',15000);
  await window.P2LRNStudioReady;
  const studio=document.getElementById('studio');
  const root=studio.shadowRoot;
  if(!root)throw new Error('Installed npm Studio component has no shadow UI');
  for(const type of ['p2lrn-studio-save','p2lrn-studio-open','p2lrn-studio-download'])studio.addEventListener(type,e=>events.push({type,...(e.detail||{})}));
  const q=(selector)=>root.querySelector(selector);
  const click=(selector)=>{const el=q(selector);if(!el)throw new Error('No UI control '+selector);el.click();};
  click('[data-create]');
  await wait(()=>!q('[data-body]').hidden,'npm create course');
  click('.tree-actions button:first-child');
  await wait(()=>q('[data-tree]').textContent.includes('Unidad'),'npm unit');
  click('.tree-actions button:nth-child(2)');
  await wait(()=>q('.surface[contenteditable="true"]'),'npm lesson');
  q('[data-stage] .title-input[contenteditable="true"]').textContent='Lección creada con Studio npm';
  q('[data-stage] .title-input[contenteditable="true"]').dispatchEvent(new Event('input',{bubbles:true}));
  q('.surface').textContent='Este contenido fue editado a través del editor instalado con npm.';
  q('.surface').dispatchEvent(new Event('input',{bubbles:true}));
  const studioVersion=(await window.P2LRNStudioReady)?.P2LRN_STUDIO_VERSION||'unknown';
  const imageFeatureExpected=studioVersion!=='0.5.0-alpha.10';
  let imagePosition=null;
  if(imageFeatureExpected){
  const png=Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg=='),c=>c.charCodeAt(0));
  const imageTransfer=new DataTransfer();imageTransfer.items.add(new File([png],'e2e-image.png',{type:'image/png'}));
  const imageInput=await wait(()=>q('[data-lesson-image-file]'),'inline lesson image file input');
  imageInput.files=imageTransfer.files;imageInput.dispatchEvent(new Event('change',{bubbles:true}));
  const placed=await wait(()=>q('.surface img[data-p2lrn-lesson-image]'),'inline image inserted',8000);
  if(!placed.src.startsWith('data:image/png;base64,'))throw new Error('Lesson image was not embedded as raster data');
  await wait(()=>placed.complete&&placed.naturalWidth===2,'inline image decodes in Studio',8000);
  const surface=q('.surface'),beforeY=placed.dataset.p2lrnImageY,p=placed.getBoundingClientRect();
  placed.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerId:1,clientX:p.left+1,clientY:p.top+1}));
  surface.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,pointerId:1,clientX:p.left+31,clientY:p.top+31}));
  surface.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,pointerId:1,clientX:p.left+31,clientY:p.top+31}));
  if(!placed.dataset.p2lrnImageY||placed.dataset.p2lrnImageY===beforeY)throw new Error('Dragging an image did not update its saved flow position');
  imagePosition={x:placed.dataset.p2lrnImageX,y:placed.dataset.p2lrnImageY};
  }
  // The tree is fully recreated on every selection. Identify a newly added
  // activity from the real outline children, not from stale DOM node identity
  // (which would mistakenly match action buttons such as "+ Unidad").
  const treeButtons=()=>[...q('[data-tree]').querySelectorAll('button[data-entity-id]')];
  const selectedTreeNode=()=>q('[data-tree] button[data-entity-id][aria-current="true"]');
  const treeLabel=(button)=>String(button?.querySelector(':scope > span:not(.p2lrn-studio-icon)')?.textContent??button?.textContent??'').trim();
  const added=[];
  const visualDefects=[];
  for(const kind of ['questionnaire','memory','matching','ordering','classification','true-false','fill-blanks','word-search','crossword','rosco','3d','3d-matching','3d-classification','component','composite']){
    const priorCount=treeButtons().length;
    q('[data-add-menu]').open=true;
    if(!q('[data-add-kind="'+kind+'"]')){
      visualDefects.push({kind,code:'PUBLISHED_STUDIO_CONTENT_TYPE_MISSING'});
      q('[data-add-menu]').open=false;
      continue;
    }
    click('[data-add-kind="'+kind+'"]');
    if(kind==='component'){
      const picker=await wait(()=>root.querySelector('.studio-choice-dialog'),'npm component picker',1900).catch(()=>null);
      if(picker){
        const option=picker.querySelector('.studio-choice-card');
        if(!option)visualDefects.push({kind,code:'COMPONENT_PICKER_EMPTY'});
        else option.click();
      }else{
        const editorVisible=root.textContent.includes('Componente')&&root.querySelectorAll('input, textarea, select').length>0;
        visualDefects.push({kind,code:editorVisible?'PUBLISHED_COMPONENT_PICKER_NOT_AVAILABLE':'PUBLISHED_COMPONENT_EDITOR_NOT_AVAILABLE'});
      }
    }
    const created=await wait(()=>treeButtons().length>priorCount&&selectedTreeNode(),'npm add '+kind);
    const title=treeLabel(created);
    if(!title)throw new Error('Studio created an untitled tree node for '+kind);
    if(['3d','3d-matching','3d-classification'].includes(kind)){
      let kindOf=null;
      try{
        kindOf=await wait(()=>{
          const labels=[...root.querySelectorAll('.q-card .q-basic-grid label')];
          return labels.find(label=>label.querySelector('.q-label')?.textContent==='Tipo')?.querySelector('select');
        },'npm 3D type selector',1900);
      }catch{
        visualDefects.push({kind,code:'PUBLISHED_STUDIO_3D_SELECTOR_MISSING'});
      }
      if(kindOf){
        const modes=[...kindOf.options].map(option=>option.value);
        if(JSON.stringify(modes)!==JSON.stringify(['ordering','matching','classification']))
          visualDefects.push({kind,code:'PUBLISHED_STUDIO_3D_MODES_INCOMPLETE',modes});
        const mode={'3d':'ordering','3d-matching':'matching','3d-classification':'classification'}[kind];
        if(kindOf.value!==mode)
          visualDefects.push({kind,code:'PUBLISHED_STUDIO_3D_DEFAULT_INCORRECT',actual:kindOf.value,expected:mode});
      }
    }
    if(kind==='composite'){
      const groupButton=created;
      const beforeChild=treeButtons().length;
      q('[data-add-menu]').open=true;
      click('[data-add-kind="lesson"]');
      await wait(()=>treeButtons().length>beforeChild&&selectedTreeNode(),'npm add lesson inside composite');
      groupButton.click();
      const childList=await wait(()=>root.querySelector('.composite-list'),'npm composite child list',1900).catch(()=>null);
      if(!childList)visualDefects.push({kind,code:'PUBLISHED_COMPOSITE_CHILD_LIST_NOT_AVAILABLE'});
      else if(!root.querySelector('.composite-row'))visualDefects.push({kind,code:'PUBLISHED_COMPOSITE_CHILD_ROW_NOT_AVAILABLE'});
    }
    added.push({kind,title});
  }
  // Importing an entire SCORM package creates a unit, which must be placed
  // under a course or unit, never under the last selected composite activity.
  const unitButton=treeButtons().find(button=>button.querySelector('small')?.textContent==='unit');
  if(!unitButton)throw new Error('Could not select a unit before importing SCORM');
  unitButton.click();
  await wait(()=>selectedTreeNode()?.querySelector('small')?.textContent==='unit','select unit for imported package');
  let priorCount=treeButtons().length;
  q('[data-add-menu]').open=true;
  click('[data-add-kind="external"]');
  const scormResponse=await fetch('/scorm12-interactive.zip',{cache:'no-store'});
  if(!scormResponse.ok)throw new Error('No real SCORM ZIP fixture');
  const scormFile=new File([await scormResponse.arrayBuffer()],'scorm12-interactive.zip',{type:'application/zip'});
  const scormTransfer=new DataTransfer();scormTransfer.items.add(scormFile);
  q('[data-external-file]').files=scormTransfer.files;
  q('[data-external-file]').dispatchEvent(new Event('change',{bubbles:true}));
  const scormNode=await wait(()=>treeButtons().length>priorCount&&selectedTreeNode(),'npm import real SCORM via UI',25000);
  const scormTitle=treeLabel(scormNode);
  if(!scormTitle)throw new Error('Imported SCORM tree node has no title');
  if(q('[data-meta]').textContent.includes('failed'))throw new Error(q('[data-meta]').textContent);
  priorCount=treeButtons().length;
  q('[data-add-menu]').open=true;
  click('[data-add-kind="reader"]');
  const markdownFile=new File(['# Reader de Studio npm\n\nDocumento importado desde la interfaz.'],'learning-note.md',{type:'text/markdown'});
  const readerTransfer=new DataTransfer();readerTransfer.items.add(markdownFile);
  q('[data-reader-file]').files=readerTransfer.files;
  q('[data-reader-file]').dispatchEvent(new Event('change',{bubbles:true}));
  const readerNode=await wait(()=>treeButtons().length>priorCount&&selectedTreeNode(),'npm Reader import',25000);
  const readerTitle=treeLabel(readerNode);
  if(!readerTitle)throw new Error('Reader-imported tree node has no title');
  const exported=await studio.exportPackage();
  if(exported.bytes.byteLength<1000)throw new Error('npm Studio generated empty package');
  // Preserve the actual browser-authored .p2lrn before any later inspection:
  // failures in graph checks must not destroy the file needed for diagnosis.
  click('[data-save]');
  const saved=await wait(()=>events.find(e=>e.type==='p2lrn-studio-save'),'save through Host adapter',15000);
  const filename=saved.filename;
  if(!filename||!filename.endsWith('.p2lrn'))throw new Error('Invalid saved name '+filename);
  const api=await window.P2LRNReady;
  const pkg=await api.openPackageBytes(exported.bytes.buffer.slice(exported.bytes.byteOffset,exported.bytes.byteOffset+exported.bytes.byteLength));
  if(!pkg.manifest?.integrity?.contentRoot)throw new Error('npm Player rejected Studio export');
  const entities=[...pkg.entities.values()];
  const authoredLesson=entities.find(e=>e.type==='activity'&&e.title?.es==='Lección creada con Studio npm');
  if(!authoredLesson?.id)throw new Error('Exported graph is missing the authored lesson');
  const authoredRep=pkg.entities.get(authoredLesson.resource)?.representations?.[0];
  const authoredHtml=new TextDecoder().decode(await pkg.payload(authoredRep.location.path).read());
  const exportedLessonDoc=new DOMParser().parseFromString(authoredHtml,'text/html');
  const exportedLessonImage=exportedLessonDoc.querySelector('img[data-p2lrn-lesson-image]');
  if(imageFeatureExpected&&(!exportedLessonImage||!exportedLessonImage.src.startsWith('data:image/png;base64,')||
    exportedLessonImage.dataset.p2lrnImageX!==imagePosition.x||exportedLessonImage.dataset.p2lrnImageY!==imagePosition.y))
    throw new Error('Export lost embedded lesson image or dragged flow position');
  const titleText=(entity)=>Object.values(entity?.title??{}).map(value=>String(value)).join(' | ');
  // External SCORM import creates an actual UNIT wrapper. The SCORM activity
  // lives among its descendants and keeps the imported package's own title.
  const entityById=new Map(entities.map(entity=>[entity.id,entity]));
  const scormWrapper=entities.find(entity=>entity.type==='unit'&&titleText(entity)===scormTitle);
  const visit=(id,seen=new Set())=>{
    if(seen.has(id))return [];
    seen.add(id);
    const entity=entityById.get(id);
    return entity?[entity,...(entity.children??[]).flatMap(child=>visit(child,seen))]:[];
  };
  const nestedScormEntities=scormWrapper?visit(scormWrapper.id):[];
  const importedScormActivity=nestedScormEntities.find(entity=>{
    if(entity.type!=='activity'||!entity.resource)return false;
    const resource=entityById.get(entity.resource);
    return (resource?.representations??[]).some(rep=>
      String(rep.profile??'')==='https://p2lrn.org/profile/scorm');
  });
  const importedReaderActivity=entities.find(entity=>entity.type==='activity'&&titleText(entity)===readerTitle);
  if(!importedScormActivity?.id||!importedReaderActivity?.id){
    const overview=nestedScormEntities.map(entity=>({
      id:entity.id,type:entity.type,title:titleText(entity),
      profiles:(entity.representations??[]).map(rep=>rep.profile??null)
    }));
    throw new Error('Studio export missing imported launch activity: '+JSON.stringify({
      wrapper:scormWrapper?.id??null,scorm:!!importedScormActivity,
      reader:!!importedReaderActivity,overview
    }));
  }
  const authoredEntities=entities.filter(entity=>['course','unit','activity','resource'].includes(entity.type));
  const expectedExportedTitles=['Lección creada con Studio npm',...added.map(item=>item.title),scormTitle,readerTitle];
  const exportedTitles=authoredEntities.map(titleText);
  for(const title of expectedExportedTitles){
    if(!exportedTitles.includes(title))throw new Error('Studio export lost authored node: '+title);
  }
  const nativeVisualNodeIds={};
  for(const kind of ['rosco','crossword','word-search','matching','ordering','classification','3d']){
    const entry=added.find(item=>item.kind===kind);
    if(!entry)continue;
    const match=entities.find(entity=>entity.type==='activity'&&titleText(entity)===entry.title);
    if(match?.id)nativeVisualNodeIds[kind]=match.id;
  }
  const entityCounts={};
  for(const entity of entities)entityCounts[entity.type]=(entityCounts[entity.type]??0)+1;
  const representations=[];
  for(const entity of entities){
    if(entity.type!=='resource')continue;
    for(const rep of entity.representations??[])representations.push({
      resourceId:entity.id,
      representationId:rep.id,
      profile:rep.profile??null,
      role:rep.role??null,
      mediaType:rep.mediaType??null,
      locationType:rep.location?.type??null,
    });
  }
  const packageHashBytes=new Uint8Array(await crypto.subtle.digest('SHA-256',exported.bytes));
  const packageSha256='sha256:'+Array.from(packageHashBytes,byte=>byte.toString(16).padStart(2,'0')).join('');
  const manifestFiles=(pkg.manifest.files??[]).map(file=>({
    path:file.path,
    mediaType:file.mediaType,
    size:file.size,
    byteDigest:file.byteDigest,
    contentDigest:file.contentDigest,
  }));
  const lesson=treeButtons().find(button=>button.dataset.entityId===authoredLesson.id);
  if(!lesson)throw new Error('npm Studio lesson title lost before preview');
  lesson.click();
  await wait(()=>q('[data-stage] .title-input[contenteditable="true"]')?.textContent==='Lección creada con Studio npm','select lesson');
  click('[data-preview]');
  const frame=await wait(()=>q('p2lrn-player.preview')?.shadowRoot?.querySelector('.p2lrn-stage'),'npm Player preview',15000);
  if(!frame)throw new Error('Player did not render the exported package');
  click('[data-download]');
  await wait(()=>events.some(e=>e.type==='p2lrn-studio-download'),'download click');
  const savedResponse=await fetch('/courses/'+encodeURIComponent(filename),{cache:'no-store'});
  if(!savedResponse.ok)throw new Error('Studio server did not persist exported package');
  const savedBytes=await savedResponse.arrayBuffer();
  if(savedBytes.byteLength!==exported.bytes.byteLength)throw new Error('Saved bytes differ from exported package');
  const inputTransfer=new DataTransfer();
  inputTransfer.items.add(new File([savedBytes],filename,{type:'application/vnd.p2lrn+zip'}));
  q('[data-file]').files=inputTransfer.files;
  q('[data-file]').dispatchEvent(new Event('change',{bubbles:true}));
  await wait(()=>events.some(e=>e.type==='p2lrn-studio-open'),'reopen saved file via UI',15000);
  const reopenedTree=String(q('[data-tree]').textContent??'');
  for(const title of expectedExportedTitles){
    if(!reopenedTree.includes(title))throw new Error('Studio export/reimport lost activity: '+title);
  }
  if(imageFeatureExpected){
    // Reopening preserves the current Studio mode. The flow above intentionally
    // entered learner preview, so return to edit mode before asserting the
    // editable lesson DOM. Otherwise the image is present in the package but
    // the test looks for an editor surface while Studio is still rendering Player.
    click('[data-edit]');
    await wait(()=>q('[data-edit]').classList.contains('primary'),'return to edit mode after reopen');
    const lessonAfterReopen=treeButtons().find(button=>button.dataset.entityId===authoredLesson.id);
    if(!lessonAfterReopen)throw new Error('Reopened lesson is missing from Studio tree');
    lessonAfterReopen.click();
    const restored=await wait(()=>q('.surface img[data-p2lrn-lesson-image]'),'reopened embedded lesson image',5000);
    if(restored.dataset.p2lrnImageX!==imagePosition.x||restored.dataset.p2lrnImageY!==imagePosition.y||
      restored.style.position!=='relative'||restored.naturalWidth!==2)
      throw new Error('Imported lesson image lost flow position or raster data');
  }
  finish(visualDefects.length?'DEGRADED':'PASS',{
    channel:'installed-npm-tarballs',
    visualDefects,
    nativeVisualNodeIds,
    filename,
    bytes:savedBytes.byteLength,
    packageSha256,
    contentRoot:pkg.manifest.integrity.contentRoot,
    packageId:pkg.manifest.packageId,
    format:pkg.manifest.format,
    formatVersion:pkg.manifest.formatVersion,
    profiles:pkg.manifest.profiles,
    entrypoints:pkg.manifest.entrypoints,
    entityCounts,
    manifestFileCount:manifestFiles.length,
    manifestFiles,
    representations,
    activities:added,
    scormImport:{ok:true,title:scormTitle},
    readerImport:{ok:true,title:readerTitle},
    exportedActivityTitles:exportedTitles,
    verifiedAllAddedActivitiesInExport:true,
    verifiedAllAddedActivitiesAfterReopen:true,
    verifiedByPlayer:true,
    embeddedImage:imageFeatureExpected?{status:'PASS',studioVersion,inserted:true,decoded:true,dragged:true,restored:true,position:imagePosition,layout:'flow'}:{status:'NOT_AVAILABLE_IN_PUBLIC_LEGACY_RELEASE',studioVersion},
    reopenedFromFile:true,
    lessonId:authoredLesson.id,
    scormActivityId:importedScormActivity.id,
    readerActivityId:importedReaderActivity.id,
  });
}catch(error){finish('FAIL',{message:String(error?.stack||error)});}
})();
})();
</script></body></html>`;
  await writeFile(join(browserRoot,'studio-npm.html'),html);
}

async function runStudioFromNpm(chrome,appOrigin){
  const profile=join(gateRoot,'chrome-profile-studio-npm');
  const result=await runChromePageGate(chrome,appOrigin+'/studio-npm.html',profile,
    {timeoutMs:95000,screenshotName:'npm-studio-ui'});
  const detail=String(result.detail??'').trim();
  if(!['PASS','DEGRADED'].includes(result.status))throw new Error(
    'npm Studio UI E2E failed: '+detail+
    '\nBrowser logs: '+JSON.stringify(result.browserLogs)+
    '\nJS exceptions: '+JSON.stringify(result.runtimeExceptions)+
    '\nChrome stderr: '+String(result.stderr).slice(-5000)
  );
  const parsed=JSON.parse(detail);
  if((result.mobile?.overflow??0)>2||(result.mobile?.studioOverflow??0)>2){
    throw new Error('npm Studio has horizontal mobile overflow: '+JSON.stringify(result.mobile));
  }
  return {name:'studio-ui-npm',status:result.status,...parsed.detail,screenshot:result.screenshot,mobile:result.mobile,mobileScreenshot:result.mobileScreenshot};
}


async function runChromePageGateOnce(chrome, url, profileHint, {timeoutMs=35000, exerciseExpression=null, screenshotName=null, requireFrameMarker=null} = {}) {
  // Windows Chrome creates deep background-app paths even with extensions disabled.
  // Keep its real profile below Temp, never the deeply nested Actions workspace.
  const runId=String(process.env.GITHUB_RUN_ID??'manual').replace(/[^0-9a-z_-]/giu,'');
  const profile=join(tmpdir(),'p2lrn-qa-'+runId,basename(profileHint));
  await mkdir(dirname(profile),{recursive:true});
  await rm(profile,{recursive:true,force:true});
  const args=[
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-cache',
    '--disable-extensions',
    '--disable-default-apps',
    '--disable-background-networking',
    '--disable-component-update',
    '--window-size=1440,960',
    `--user-data-dir=${profile}`,
    '--remote-debugging-port=0',
    url,
  ];
  const child=spawn(chrome,args,{stdio:['ignore','ignore','pipe'],windowsHide:true});
  let stderr='';
  let devtoolsReject;
  const devtools=new Promise((resolvePromise,reject)=>{
    devtoolsReject=reject;
    let finished=false;
    let timer,portWatcher;
    const finish=(error,endpoint)=>{
      if(finished)return;
      finished=true;
      clearTimeout(timer);
      clearInterval(portWatcher);
      if(error)reject(error);
      else resolvePromise(endpoint);
    };
    // On Windows Chromium can publish the endpoint in DevToolsActivePort
    // without printing a "DevTools listening" line to stderr.
    portWatcher=setInterval(async()=>{
      try{
        const raw=await readFile(join(profile,'DevToolsActivePort'),'utf8');
        const [port,path]=raw.trim().split(/\r?\n/u);
        if(/^\d+$/u.test(port??'')&&/^\/devtools\/browser\//u.test(path??'')){
          finish(null,'ws://127.0.0.1:'+port+path);
        }
      }catch{}
    },200);
    timer=setTimeout(()=>finish(new Error(
      'Chrome DevTools endpoint did not start in time. Chrome stderr:\n'+stderr.slice(-4500)
    )),30000);
    child.stderr?.on('data',(chunk)=>{
      stderr=(stderr+String(chunk)).slice(-64000);
      const match=/DevTools listening on (ws:\/\/[^\s]+)/u.exec(stderr);
      if(match)finish(null,match[1]);
    });
    child.once('error',(error)=>finish(error));
    child.once('exit',(code)=>finish(new Error(
      'Chrome exited before DevTools was ready (code='+code+').\n'+stderr.slice(-4500)
    )));
  });
  let socket=null;
  try{
    const browserWs=await devtools;
    const endpoint=new URL(browserWs);
    const jsonOrigin=`http://${endpoint.hostname}:${endpoint.port}`;
    let target=null,fallbackTarget=null;
    const targetDeadline=Date.now()+10000;
    while(Date.now()<targetDeadline&&!target){
      try{
        const targets=await (await fetch(jsonOrigin+'/json/list')).json();
        target=targets.find((item)=>item.type==='page'&&item.url===url)??null;
        fallbackTarget=targets.find((item)=>item.type==='page'&&!item.url.startsWith('devtools://'))??fallbackTarget;
      }catch{}
      if(!target)await sleep(100);
    }
    target=target??fallbackTarget;
    if(!target?.webSocketDebuggerUrl)throw new Error('Chrome page target was not available.');

    socket=new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolvePromise,reject)=>{
      const timer=setTimeout(()=>reject(new Error('Chrome page DevTools socket did not open in time.')),5000);
      socket.addEventListener('open',()=>{clearTimeout(timer);resolvePromise();},{once:true});
      socket.addEventListener('error',()=>{clearTimeout(timer);reject(new Error('Chrome page DevTools socket failed.'));},{once:true});
    });
    let sequence=0;
    const pending=new Map();
    const browserLogs=[];
    const runtimeExceptions=[];
    const contexts=new Map();
    socket.addEventListener('message',(event)=>{
      const message=JSON.parse(event.data);
      const sessionId=message.sessionId ?? null;
      if(message.method==='Runtime.executionContextCreated' && message.params?.context?.auxData?.isDefault) {
        const contextId=message.params.context.id;
        contexts.set(`${sessionId ?? ''}:${contextId}`,{sessionId,contextId});
      }
      if(message.method==='Runtime.executionContextDestroyed') contexts.delete(`${sessionId ?? ''}:${message.params.executionContextId}`);
      if(message.method==='Target.attachedToTarget' && exerciseExpression) {
        const childSession=message.params.sessionId;
        void send('Runtime.enable',{},childSession).catch(()=>{});
        void send('Log.enable',{},childSession).catch(()=>{});
      }
      if(message.method==='Target.detachedFromTarget') {
        for(const [key,value] of contexts) if(value.sessionId===message.params.sessionId) contexts.delete(key);
      }
      if(message.method==='Log.entryAdded'){
        const entry=message.params?.entry;
        if(entry)browserLogs.push({level:entry.level,source:entry.source,text:entry.text,url:entry.url||null});
      }
      if(message.method==='Runtime.exceptionThrown'){
        const details=message.params?.exceptionDetails;
        runtimeExceptions.push({text:details?.text||'exception',url:details?.url||null,lineNumber:details?.lineNumber??null});
      }
      const wait=pending.get(message.id);
      if(!wait)return;
      pending.delete(message.id);
      if(message.error)wait.reject(new Error(JSON.stringify(message.error)));
      else wait.resolve(message.result);
    });
    // A CDP target can disappear during navigation or sandbox teardown.
    // Bound every request: without this, a lost Runtime.evaluate response
    // silently hangs the process until the GitHub job's 20-minute deadline.
    const send=(method,params={},sessionId=null,timeoutMs=6000)=>{
      const id=++sequence;
      return new Promise((resolvePromise,reject)=>{
        const timer=setTimeout(()=>{
          pending.delete(id);
          reject(new Error('CDP command timed out: '+method+' session='+String(sessionId??'main')+' id='+id));
        },timeoutMs);
        pending.set(id,{
          resolve:value=>{clearTimeout(timer);resolvePromise(value);},
          reject:error=>{clearTimeout(timer);reject(error);},
        });
        try{socket.send(JSON.stringify({id,method,params,...(sessionId ? {sessionId} : {})}));}
        catch(error){pending.delete(id);clearTimeout(timer);reject(error);}
      });
    };
    await send('Runtime.enable');
    await send('Log.enable');
    await send('Page.enable');
    // Chrome can initially expose an unrelated managed-app tab on the runner.
    // Always verify that DevTools is connected to the requested test document.
    const firstLocation=await send('Runtime.evaluate',{
      expression:'location.href',returnByValue:true,
    });
    const initialUrl=firstLocation.result?.value??null;
    if(initialUrl!==url){
      const navigation=await send('Page.navigate',{url},null,15000);
      if(navigation.errorText)throw Error('Chromium could not open expected test page: '+navigation.errorText);
      console.log('CHROME_QA_TARGET_RECOVERED='+JSON.stringify({requested:url,initial:initialUrl}));
    }
    if(exerciseExpression) await send('Target.setAutoAttach',{autoAttach:true,waitForDebuggerOnStart:false,flatten:true});
    let verifiedFrameMarker=false;

    const deadline=Date.now()+timeoutMs;
    let snapshot={status:'BOOT',detail:'BOOT',readyState:'loading'};
    let lastProgress=Date.now();
    while(Date.now()<deadline){
      if(exerciseExpression) {
        for(const [key,{contextId,sessionId}] of [...contexts.entries()]) {
          if(Date.now()>=deadline)break;
          try {
            const frameProbe=await send('Runtime.evaluate',{expression:exerciseExpression,contextId,returnByValue:true},sessionId,1200);
            if(requireFrameMarker&&frameProbe.result?.value===requireFrameMarker)verifiedFrameMarker=true;
          } catch {
            // The navigated/closed execution context will be re-announced by CDP.
            contexts.delete(key);
          }
        }
        if(Date.now()-lastProgress>7000){
          console.log(JSON.stringify({phase:'browser-isolation-progress',status:snapshot.status,contexts:contexts.size,remainingMs:Math.max(0,deadline-Date.now())}));
          lastProgress=Date.now();
        }
      }
      const evaluated=await send('Runtime.evaluate',{
        expression:`(()=>{const e=document.getElementById('result');return {status:e?.dataset?.status??'MISSING',detail:e?.textContent??'',readyState:document.readyState};})()`,
        returnByValue:true,
      },null,6000);
      snapshot=evaluated.result?.value??snapshot;
      if(snapshot.status!=='BOOT'&&snapshot.status!=='MISSING'&&
         (snapshot.status!=='PASS'||!requireFrameMarker||verifiedFrameMarker)){
        let screenshot=null;
        if(screenshotName){
          // Native/iframe media may finish its paint after the activityready event.
          await sleep(400);
          const shot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false,fromSurface:true});
          if(!shot.data)throw new Error('No Chrome screenshot captured for '+screenshotName);
          const folder=join(gateRoot,'visual-evidence');await mkdir(folder,{recursive:true});
          screenshot=screenshotName+'.png';
          const target=join(folder,screenshot);
          await writeFile(target,Buffer.from(shot.data,'base64'));
          if((await stat(target)).size<5000)throw new Error('Chrome screenshot appears empty: '+target);
        }
        let mobile=null;
        let mobileScreenshot=null;
        if(screenshotName){
          await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
          await sleep(300);
          const result=await send('Runtime.evaluate',{
            expression:'(()=>{const root=document.documentElement;const studio=document.querySelector("p2lrn-studio")?.shadowRoot;const player=document.querySelector("p2lrn-player");const shell=studio?.querySelector(".shell");return {width:innerWidth,documentWidth:root.scrollWidth,overflow:Math.max(0,root.scrollWidth-innerWidth),studioShell:shell?.getBoundingClientRect().width,studioOverflow:shell?Math.max(0,shell.scrollWidth-shell.clientWidth):null,playerWidth:player?.getBoundingClientRect().width,playerScroll:player?.scrollWidth,playerClient:player?.clientWidth};})()',
            returnByValue:true,
          });
          mobile=result.result?.value??null;
          const mobileShot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false,fromSurface:true});
          mobileScreenshot=screenshotName+'-mobile.png';
          const mobileTarget=join(gateRoot,'visual-evidence',mobileScreenshot);
          await writeFile(mobileTarget,Buffer.from(mobileShot.data,'base64'));
          if((await stat(mobileTarget)).size<5000)throw new Error('Empty mobile screenshot '+mobileTarget);
        }
        return {...snapshot,screenshot,mobile,mobileScreenshot,stderr,browserLogs,runtimeExceptions};
      }
      await sleep(100);
    }
    let diagnostic={};
    try{
      const probe=await send('Runtime.evaluate',{
        expression:'(()=>({url:location.href,title:document.title,readyState:document.readyState,body:document.body?.innerText?.slice(0,450)??null}))()',
        returnByValue:true,
      },null,3500);
      diagnostic=probe.result?.value??{};
    }catch(error){diagnostic={probeError:String(error?.message??error)}}
    return {...snapshot,
      detail:JSON.stringify({reason:'Timed out without an explicit harness PASS/FAIL',lastStatus:snapshot.status,diagnostic}),
      stderr,browserLogs,runtimeExceptions,timeout:true};
  } finally {
    try{socket?.close();}catch{}
    if(child.exitCode===null){
      child.kill();
      await Promise.race([
        new Promise((resolvePromise)=>child.once('exit',()=>resolvePromise())),
        sleep(2000),
      ]);
    }
    void devtoolsReject;
  }
}

export async function runChromePageGate(chrome,url,profile,options={}){
  for(let attempt=0;attempt<2;attempt++){
    try{
      const result=await runChromePageGateOnce(chrome,url,profile,options);
      // Retry only an uninitialized/wrong browser tab once, never a real
      // application FAIL or a visual regression.
      if(['BOOT','MISSING'].includes(result.status)&&attempt===0){
        console.warn('Retrying Chrome once after missing QA page: '+result.detail.slice(0,600));
        continue;
      }
      return result;
    }catch(error){
      const message=String(error?.message??error);
      const startupFailure=/Chrome DevTools endpoint did not start|Chrome exited before DevTools was ready|Chrome page target was not available/u.test(message);
      if(!startupFailure||attempt===1)throw error;
      console.warn('Retrying Chromium startup with isolated profile after:',message.slice(-1800));
      await sleep(1500);
    }
  }
}

async function runCourse(chrome, appOrigin, course, index, {authored=false,node=null,importedScorm=false,importedReader=false,nativeGame=null}={}) {
  const profile=join(gateRoot,`chrome-profile-${index}`);
  const url=`${appOrigin}/?course=${encodeURIComponent(course)}${authored?'&authored=1':''}${node?'&node='+encodeURIComponent(node):''}${importedScorm?'&importedScorm=1':''}${importedReader?'&importedReader=1':''}${nativeGame?'&nativeGame='+encodeURIComponent(nativeGame):''}`;
  const shotName='npm-player-'+course.replace(/[^a-z0-9-]+/giu,'-')
    +(node?'-'+(nativeGame|| (importedScorm?'scorm':importedReader?'reader':'lesson'))+'-'+node.slice(-8):'');
  const frameMarker=course==='common-cartridge.p2lrn'?'Common Cartridge browser OK':null;
  const frameProbe=frameMarker?`(()=>{const h=document.querySelector('h1#cc-ok');return self!==top&&h?.innerText===${JSON.stringify(frameMarker)}&&h.getBoundingClientRect().width>0?h.innerText:null})()`:null;
  const result=await runChromePageGate(chrome,url,profile,{timeoutMs:35000,screenshotName:shotName,exerciseExpression:frameProbe,requireFrameMarker:frameMarker});
  const status=result.status??'MISSING';
  const detail=String(result.detail??'').trim();
  if(status!=='PASS'){
    throw new Error(`Browser gate failed for ${course}: status=${status}\n${detail}\nBrowser logs:\n${JSON.stringify(result.browserLogs??[],null,2)}\nRuntime exceptions:\n${JSON.stringify(result.runtimeExceptions??[],null,2)}\nChrome stderr:\n${String(result.stderr??'').slice(-4000)}`);
  }
  if((result.mobile?.overflow??0)>2||((result.mobile?.playerScroll??0)>(result.mobile?.playerClient??0)+2)){
    throw new Error('Installed Player has horizontal mobile overflow for '+course+': '+JSON.stringify(result.mobile));
  }
  return {course,status,detail:detail.slice(0,1000),mobile:result.mobile,screenshot:result.screenshot,mobileScreenshot:result.mobileScreenshot};
}

async function runQuestionnaire(chrome, appOrigin) {
  const profile=join(gateRoot,'chrome-profile-questionnaire');
  const result=await runChromePageGate(chrome,`${appOrigin}/questionnaire.html`,profile,{timeoutMs:45000,screenshotName:'npm-player-questionnaire'});
  const status=result.status??'MISSING';
  const detail=String(result.detail??'').trim();
  if(status!=='PASS')throw new Error(`Questionnaire browser gate failed: status=${status}\n${detail}\nBrowser logs:\n${JSON.stringify(result.browserLogs??[],null,2)}\nRuntime exceptions:\n${JSON.stringify(result.runtimeExceptions??[],null,2)}\nChrome stderr:\n${String(result.stderr??'').slice(-4000)}`);
  if((result.mobile?.overflow??0)>2||((result.mobile?.playerScroll??0)>(result.mobile?.playerClient??0)+2)){
    throw new Error('Installed questionnaire Player has horizontal mobile overflow: '+JSON.stringify(result.mobile));
  }
  return {course:'native-questionnaire-course.p2lrn',status,detail:detail.slice(0,2000),mobile:result.mobile,screenshot:result.screenshot,mobileScreenshot:result.mobileScreenshot};
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
await stat(join(installRoot,'node_modules','@p2lrn','player','package.json'));
await stat(join(copiedRuntime,'runtime-host','h5p-libraries','H5P.Crossword-0.5','library.json'));
await prepareCourses();

const runtimeServer=createStaticServer(copiedRuntime,{cors:true});
const studioApi=await importFile(join(installRoot,'node_modules','@p2lrn','studio','server','index.mjs'));
const appServer=createStaticServer(browserRoot,{cors:false,studioApi});
const runtimePort=await listen(runtimeServer);
const appPort=await listen(appServer);
const runtimeOrigin=`http://127.0.0.1:${runtimePort}`;
const appOrigin=`http://127.0.0.1:${appPort}`;
await writeHarness(runtimeOrigin);
await prepareInstalledStudioBrowser();

const chrome=await findChrome();
const courses=[
  'h5p-crossword.p2lrn',
  'scorm12-interactive.p2lrn',
  'cmi5-catapult-pre-post.p2lrn',
  'qti3-interactive.p2lrn',
  'common-cartridge.p2lrn',
  'ims-content-package.p2lrn',
  'tincan-package.p2lrn',
  'cmi5-multipart.p2lrn',
];

const results=[];
try{
  for(let i=0;i<courses.length;i++) results.push(await runCourse(chrome,appOrigin,courses[i],i));
  results.push(await runQuestionnaire(chrome,appOrigin));
  const studioResult=await runStudioFromNpm(chrome,appOrigin);
  results.push(studioResult);
  const nativeVisualResults=[];
  for(const kind of ['rosco','crossword','word-search','matching','ordering','classification','3d']){
    const node=studioResult.nativeVisualNodeIds?.[kind];
    if(!node){nativeVisualResults.push({kind,status:'NOT_TESTED',reason:'Activity not found in exported graph'});continue;}
    try{
      const visual=await runCourse(chrome,appOrigin,studioResult.filename,courses.length+20+nativeVisualResults.length,
        {node,nativeGame:kind});
      nativeVisualResults.push({...visual,kind});
    }catch(error){
      nativeVisualResults.push({kind,status:'VISUAL_FAIL',error:String(error?.message??error).slice(0,1250)});
    }
  }
  results.push(...nativeVisualResults);
  results.push(await runCourse(chrome,appOrigin,studioResult.filename,courses.length,{authored:true,node:studioResult.lessonId}));
  // Test the real SCORM and Reader resources imported through Studio, rather
  // than only verifying that their names survive ZIP export/reimport.
  results.push(await runCourse(chrome,appOrigin,studioResult.filename,courses.length+1,
    {node:studioResult.scormActivityId,importedScorm:true}));
  results.push(await runCourse(chrome,appOrigin,studioResult.filename,courses.length+2,
    {node:studioResult.readerActivityId,importedReader:true}));
}finally{
  await new Promise((resolvePromise)=>runtimeServer.close(()=>resolvePromise()));
  await new Promise((resolvePromise)=>appServer.close(()=>resolvePromise()));
}

const defects=results.filter(item=>!['PASS'].includes(item.status));
console.log('PUBLIC_NPM_VISUAL_MATRIX='+JSON.stringify({results:defects.length?results:results.map(item=>({name:item.name??item.kind??item.course,status:item.status})),defects},null,2));
console.log(JSON.stringify({ok:defects.length===0,chrome,runtimeOrigin,appOrigin,results},null,2));
if(defects.length)process.exitCode=1;


}
