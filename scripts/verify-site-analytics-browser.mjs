// Exercise the compiled site in a real browser, intercepting every request.
// This sends no synthetic visit to production. Optionally use the downloaded
// genuine Google tag in P2LRN_GA4_TEST_TAG_FILE instead of the deterministic stub.
import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
import {join,resolve,extname,relative} from 'node:path';
import {pathToFileURL} from 'node:url';
import {isAnalyticsRoute} from '../deploy/netlify/site-analytics.mjs';
const repo=resolve(import.meta.dirname,'..'),site=join(repo,'.netlify-cdn');
const {chromium}=await import(pathToFileURL(join(repo,'.p2lrn-i18n-ci/node_modules/playwright-core/index.mjs')).href);
const tagFile=process.env.P2LRN_GA4_TEST_TAG_FILE;
const tagBody=tagFile?await readFile(tagFile):'window.mockGoogleTagLoaded=(window.mockGoogleTagLoaded||0)+1;';
const headers=await readFile(join(site,'_headers'),'utf8'),policies=new Map();let rule='';
for(const line of headers.split('\n')){
  if(line.startsWith('/'))rule=line.trim();
  else if(line.trim().startsWith('Content-Security-Policy:'))policies.set(rule,line.slice(line.indexOf(':')+1).trim());
}
const policyFor=path=>[...policies].filter(([p])=>new RegExp('^'+p.split('*').map(x=>x.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('.*')+'$').test(path)).map(([,v])=>v).join(', ');
const mime={'.html':'text/html;charset=utf-8','.js':'application/javascript','.mjs':'application/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.svg':'image/svg+xml','.wasm':'application/wasm','.woff2':'font/woff2'};
const gaRequests=[],collectors=[];
const browser=await chromium.launch({headless:true,executablePath:process.env.P2LRN_CHROMIUM_EXECUTABLE||undefined,args:['--disable-dev-shm-usage','--no-sandbox']});
const context=await browser.newContext({viewport:{width:390,height:844},acceptDownloads:true});
try{
  await context.route('**/*',async r=>{
    const request=r.request(),url=new URL(request.url());
    if(url.hostname==='www.googletagmanager.com'&&url.pathname==='/gtag/js'){
      gaRequests.push(url.href);await r.fulfill({status:200,contentType:'application/javascript',body:tagBody});return;
    }
    if(url.origin!=='https://p2lrn.org'){
      collectors.push({url:url.href,body:request.postData()});await r.fulfill({status:204});return;
    }
    if(url.pathname==='/__qa/axe.js'){
      await r.fulfill({status:200,contentType:'application/javascript',body:await readFile(join(repo,'.p2lrn-i18n-ci/node_modules/axe-core/axe.min.js'))});return;
    }
    const rel=url.pathname.replace(/^\//u,'')+(url.pathname.endsWith('/')?'index.html':'');
    const path=resolve(site,rel);
    if(relative(site,path).startsWith('..')||!(await stat(path).catch(()=>null))?.isFile()){await r.fulfill({status:404});return;}
    const csp=extname(path)==='.html'?policyFor(url.pathname):'';
    await r.fulfill({status:200,body:await readFile(path),contentType:mime[extname(path)]||'application/octet-stream',headers:{'Referrer-Policy':'strict-origin-when-cross-origin',...(csp?{'Content-Security-Policy':csp}:{})}});
  });
  const wait=async(fn,description)=>{for(let i=0;i<100;i++){if(await fn())return;await new Promise(r=>setTimeout(r,100));}throw Error('Missing: '+description);};
  const report=[];const pass=(name)=>{report.push(name);console.log('PASS '+report.length+': '+name);};
  const view=async(path)=>{const page=await context.newPage();await page.goto('https://p2lrn.org'+path,{waitUntil:'domcontentloaded'});return page;};
  const queue=page=>page.evaluate(()=>Array.from(window.dataLayer||[],x=>Array.from(x)));
  const events=async page=>(await queue(page)).filter(x=>x[0]==='event').map(x=>x[1]);
  let page=await view('/');await page.locator('.p2lrn-analytics-consent').waitFor({state:'visible'});
  assert.equal(gaRequests.length,0);assert.equal((await queue(page)).length,0);pass('No analytics before affirmative consent');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.addScriptTag({url:'https://p2lrn.org/__qa/axe.js'});
  let axe=await page.evaluate(async()=>{const r=await axe.run('.p2lrn-analytics-consent',{runOnly:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']});return r.violations.map(v=>({id:v.id,impact:v.impact}));});
  assert.deepEqual(axe,[]);pass('Mobile 390px, scoped accessibility checks and no horizontal overflow');
  await page.getByRole('button',{name:'Rechazar analítica',exact:true}).click();
  assert.equal(gaRequests.length,0);assert.equal(await page.evaluate(()=>document.activeElement.tagName),'MAIN');
  await page.goto('https://p2lrn.org/en/',{waitUntil:'domcontentloaded'});assert.equal(await page.locator('.p2lrn-analytics-consent').isVisible(),false);pass('Reject persists in English without loading Google');
  await page.goto('https://p2lrn.org/en/cookies/#configuracion',{waitUntil:'domcontentloaded'});
  await page.getByRole('button',{name:'Accept analytics',exact:true}).click();assert.equal(gaRequests.length,0);pass('Cookie settings update choice and exclude fragment URL');
  const home=await view('/');await wait(()=>gaRequests.length===1,'accepted tag');
  await wait(async()=>tagFile?collectors.some(r=>r.url.includes('en=page_view')):(await events(home)).includes('page_view'),'page view');
  assert.equal((await events(home)).filter(x=>x==='page_view').length,1);pass('Accepted canonical page loads one tag and queues one page_view');
  let query=await view('/?private=qa-secret#private-fragment');
  assert.equal(gaRequests.length,1);assert.equal((await queue(query)).length,0);pass('Private/parameterized URL never loads Google even with consent');
  if(tagFile){
    const cookies=(await context.cookies('https://p2lrn.org')).filter(c=>c.name==='_ga'||c.name==='_ga_K8R3XRWJ85');
    const days=cookies.map(c=>Math.round((c.expires-Date.now()/1000)/86400));
    assert.equal(cookies.length,2,'Expected both Analytics cookies');assert.ok(days.every(n=>n>=175&&n<=186),'Cookie expiry not six months: '+days);
    pass('Real Google cookies expire after six months: '+days.join(', ')+' days');
  }
  for(const route of ['/docs/questionnaires/word-search/','/en/docs/questionnaires/word-search/']){
    const puzzle=await view(route);await puzzle.setViewportSize({width:1366,height:768});
    const button=puzzle.locator('[data-builder-generate]'),save=puzzle.locator('[data-builder-download]');
    await wait(async()=>await save.isEnabled(),'initial verified activity '+route);
    assert.ok(!(await events(puzzle)).includes('activity_generated'),'Initial default preview must not inflate metrics');
    await puzzle.locator('[data-builder-title]').fill('QA private title');
    await puzzle.locator('[data-builder-entries]').fill('SOL\nLUNA\nCIELO');
    await button.click();await wait(async()=>await save.isEnabled(),'successful generated activity '+route);
    await wait(async()=>(await events(puzzle)).includes('activity_generated'),'generation event');
    const downloadPromise=puzzle.waitForEvent('download');await save.click();const file=await downloadPromise;
    assert.ok(file.suggestedFilename().endsWith('.p2lrn'));
    const bytes=await readFile(await file.path());assert.equal(bytes.subarray(0,2).toString(),'PK');
    assert.ok((await events(puzzle)).includes('activity_download_started'));assert.ok(!(JSON.stringify(await queue(puzzle))).includes('QA private title'));
    if(tagFile){
      await wait(()=>{const hits=collectors.filter(r=>decodeURIComponent(r.url).includes('dl=https://p2lrn.org'+route));
        const payload=decodeURIComponent(JSON.stringify(hits));return payload.includes('activity_generated')&&payload.includes('activity_download_started');},'real collector events '+route);
    }
    pass('Real generation and ZIP download '+route+' with no content in analytics queue');await puzzle.close();
  }
  await page.getByRole('button',{name:'Reject analytics',exact:true}).click();
  await wait(()=>home.evaluate(()=>window['ga-disable-G-K8R3XRWJ85']===true),'cross-tab revocation');
  let count=(await events(home)).length;await home.evaluate(()=>window.dispatchEvent(new Event('p2lrn:website-activity-generated')));
  assert.equal((await events(home)).length,count);pass('Withdrawal in English stops measurement in another tab');
  for(const route of ['/studio/','/en/studio/','/demo/','/en/demo/','/analytics/','/en/analytics/','/contacto/','/en/contact/']){
    const html=await readFile(join(site,route.slice(1),'index.html'),'utf8');assert.ok(!html.includes('/assets/site-analytics/consent.js'),route);
  }
  pass('Eight authoring/viewer/learning analytics/contact pages are uninstrumented');
  const sitemap=await readFile(join(site,'sitemap.xml'),'utf8');const urls=[...sitemap.matchAll(/<url>\s*<loc>(.*?)<\/loc>/gs)].map(m=>new URL(m[1]).pathname);
  assert.equal(urls.length,130);let tracked=0;
  for(const route of urls){const html=await readFile(join(site,route.slice(1),'index.html'),'utf8');const enabled=isAnalyticsRoute(route);assert.equal(html.includes('/assets/site-analytics/consent.js'),enabled,route);if(enabled)tracked++;}
  pass('130 sitemap URLs intact; '+tracked+' have optional consent instrumentation');
  if(tagFile){
    const observed=decodeURIComponent(JSON.stringify(collectors));assert.match(observed,/en=page_view/);assert.doesNotMatch(observed,/qa-secret|private-fragment|QA private title/);
    pass('Real Google collector requests captured and intercepted; no test traffic sent');
  }
  console.log(JSON.stringify({ok:true,checks:report.length,mode:tagFile?'real-tag-intercepted':'mock-tag',gaRequests:gaRequests.length,collectorRequests:collectors.length,trackedIndexable:tracked}));
}finally{await browser.close();}
