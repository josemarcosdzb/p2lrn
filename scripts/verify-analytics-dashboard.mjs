
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {extname,resolve,sep} from 'node:path';
import {createRequire} from 'node:module';
import {createResultRecorder} from '../packages/toolkit/web/result-recorder.js';
const {chromium}=createRequire(import.meta.url)(process.env.P2LRN_PLAYWRIGHT||'playwright');
const root=resolve(process.env.P2LRN_SITE_ROOT||'.netlify-cdn');
const types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.json':'application/json','.css':'text/css'};
const server=createServer((req,res)=>void(async()=>{
  const path=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname);
  const target=resolve(root,'.'+path+(path.endsWith('/')?'index.html':''));
  if(!target.startsWith(root+sep)){res.writeHead(403).end();return;}
  res.writeHead(200,{'Content-Type':types[extname(target)]||'application/octet-stream'}).end(await readFile(target));
})().catch(()=>{if(!res.headersSent)res.writeHead(404);res.end();}));
const live=process.env.P2LRN_TEST_ORIGIN;
if(!live)await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
const origin=live||'http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:process.env.P2LRN_CHROME||undefined,headless:true});
async function check(locale,width){
  const en=locale==='en',context=await browser.newContext({viewport:{width,height:844},acceptDownloads:true,isMobile:width===390,hasTouch:width===390});
  try{
    const page=await context.newPage(),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto(origin+(en?'/en':'')+'/analytics/');
    await page.locator('[data-analytics-status][data-state=ready]').waitFor();
    const host=page.locator('p2lrn-analytics'),main=host.locator('.main'), filter=n=>host.locator('[data-'+n+']'),
      view=n=>host.locator('[data-view="'+n+'"]'), kpis=()=>main.locator('.kpi strong').allTextContents();
    assert.equal(await host.evaluate(e=>e.data.learners.length),12);
    assert.equal(await filter('import-offline').innerText(),en?'Open results':'Abrir resultados');
    assert.equal(await filter('import-folder').innerText(),en?'Open folder':'Abrir carpeta');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    const utc=new Date();utc.setUTCHours(0,0,0,0);
    const date=days=>new Date(utc.getTime()-86400000*days).toISOString();
    await host.evaluate((e,data)=>{e.data=data;},{
      learners:[{id:'one',name:'Ana Díez'},{id:'two',name:'Bob'},{id:'three',name:'Cara'}],
      courses:[{id:'a',title:'Alpha'},{id:'b',title:'Beta'}],
      enrollments:[{learnerId:'one',courseId:'a',progress:.6},{learnerId:'two',courseId:'a',progress:1},{learnerId:'three',courseId:'b',progress:1}],
      grades:[{id:'g-one',learnerId:'one',courseId:'a',value:55,maxValue:100,authoritative:true,updatedAt:date(0)},
        {id:'g-two',learnerId:'two',courseId:'a',value:99,maxValue:100,authoritative:true,updatedAt:date(0)}],
      events:[[0,'one','a','today'],[6,'one','a','edge'],[10,'one','a','two-weeks'],[40,'one','a','old'],[0,'two','a','bob'],[0,'three','b','cara']].map(([days,learnerId,courseId,id])=>({id,learnerId,courseId,timestamp:date(days),category:id+'-marker'})),
    });
    assert.equal((await kpis())[0],'3');
    await filter('course-filter').selectOption('a');
    assert.equal((await kpis())[0],'2');
    await view('learners').click();
    const selectedRisk=await main.locator('tr').filter({hasText:'Ana Díez'}).locator('.badge').evaluate(e=>
      ['high','watch','none'].find(x=>e.classList.contains(x)));
    assert.notEqual(selectedRisk,'none');
    await filter('risk-filter').selectOption(selectedRisk);
    await filter('query').fill('ana diez');
    assert.equal(await filter('query').evaluate(e=>e===e.getRootNode().activeElement),true);
    assert.deepEqual(await main.locator('[data-learner] strong').allTextContents(),['Ana Díez']);
    await view('overview').click();
    assert.deepEqual((await kpis()).slice(0,2),['1','1']);
    await filter('period').selectOption('7');
    assert.equal(await main.locator('svg.spark circle').count(),7);
    assert.doesNotMatch(await main.innerText(),/bob-marker|old-marker|two-weeks-marker/);
    await view('activity').click();
    const expected=[['7',2],['14',3],['30',3],['90',4]];
    for(const [days,count] of expected){
      await filter('period').selectOption(days);
      const markers=await main.locator('.category span').allTextContents();
      assert.equal(markers.length,count);
      assert.equal(await main.locator('.event-item').count(),count);
      assert.ok(markers.includes('edge-marker')&&!markers.includes('bob-marker'));
    }
    await view('courses').click();
    assert.equal(await main.locator('tbody tr').count(),1);
    assert.equal(await main.locator('tbody tr td').nth(1).innerText(),'1');
    await main.locator('[data-course=a]').click();
    assert.deepEqual(await main.locator('.detail [data-learner] strong').allTextContents(),['Ana Díez']);
    await filter('query').fill('NO-MATCH');
    assert.equal(await main.locator('tbody tr').count(),0);
    assert.equal(await main.locator('.detail').count(),0);
    await view('overview').click();
    assert.deepEqual((await kpis()).slice(0,2),['0','0']);
    await filter('query').fill('ANA DIEZ');
    await view('grades').click();
    assert.equal(await main.locator('tbody tr').count(),1);
    const exportGrades=async()=>{
      const wait=page.waitForEvent('download');
      await host.locator('.toolbar [data-export=grades]').click();
      const file=await wait;
      return (await readFile(await file.path(),'utf8')).trim().split(/\r?\n/);
    };
    const gradesCsv=await exportGrades();
    assert.equal(gradesCsv.length,2);
    assert.match(gradesCsv[0],en?/^id,learner,course,/:/^id,alumno,curso,/);
    assert.match(gradesCsv[1],/Ana Díez,Alpha,55/);
    await filter('query').fill('NO-MATCH');
    assert.equal((await exportGrades()).length,1);
    await filter('query').fill('');
    await filter('risk-filter').selectOption('all');
    await filter('course-filter').selectOption('');
    await view('overview').click();
    assert.equal((await kpis())[0],'3');
    await filter('offline-file').setInputFiles({name:'invalid.p2lrn-result',mimeType:'application/json',buffer:Buffer.from('{}')});
    await host.locator('.error').waitFor();
    assert.match(await host.locator('.error').innerText(),en?/did not pass.*SHA-256/:/no supera SHA-256/);
    assert.equal((await kpis())[0],'3');
    const files=await Promise.all(['A','B'].map(async id=>{
      const player=new EventTarget();
      player.packageId='qa-fixture';
      player.contentRoot='sha256:'+'1'.repeat(64);
      const result=createResultRecorder(player,{identity:{mode:'code',issuer:'qa',code:'qa-'+id,label:'Synthetic '+id},attemptId:'test-'+id});
      result.record({type:'p2lrn:score',detail:{score:8,maxScore:10}});
      const bytes=JSON.stringify(await result.finish());
      return {name:id+'.p2lrn-result',mimeType:'application/json',buffer:Buffer.from(bytes)};
    }));
    await filter('offline-file').setInputFiles(files);
    await page.waitForFunction(()=>document.querySelector('p2lrn-analytics').data.learners.some(l=>l.name==='Synthetic A'));
    await view('grades').click();
    assert.equal(await main.locator('tbody .badge.muted').count(),2);
    const duplicateSettled=page.evaluate(()=>new Promise(resolve=>document.querySelector('p2lrn-analytics').addEventListener('p2lrn-analytics-import',resolve,{once:true})).then(()=>true));
    await filter('offline-file').setInputFiles(files[0]);
    await duplicateSettled;
    await view('overview').click();
    assert.equal(await host.evaluate(e=>e.data.learners.length),2);
    await filter('refresh').click();
    await page.waitForFunction(()=>!document.querySelector('p2lrn-analytics').shadowRoot.querySelector('.loading'));
    assert.equal(await host.evaluate(e=>e.data.learners.length),2);
    assert.deepEqual(errors,[]);
    return {locale,width,periods:Object.fromEntries(expected),gradesAndCsv:true,importGuard:true};
  }finally{await context.close();}
}
try{
  const result=await Promise.all(['es','en'].flatMap(lang=>[390,1440].map(width=>check(lang,width))));
  console.log(JSON.stringify({ok:true,result},null,2));
}finally{await browser.close();if(server.listening)await new Promise(ok=>server.close(ok));}
