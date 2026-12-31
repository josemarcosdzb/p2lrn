// Browser regression for the public builders. All requests are intercepted;
// generated inputs/packages stay in this temporary Chromium context.
import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
import {join,resolve,extname,relative} from 'node:path';
import {pathToFileURL} from 'node:url';
const repo=resolve(import.meta.dirname,'..'),site=join(repo,'.netlify-cdn');
const {chromium}=await import(pathToFileURL(join(repo,'.p2lrn-i18n-ci/node_modules/playwright-core/index.mjs')).href);
const headers=await readFile(join(site,'_headers'),'utf8'),policies=new Map();let rule='';
for(const line of headers.split('\n')){
  if(line.startsWith('/'))rule=line.trim();
  else if(line.trim().startsWith('Content-Security-Policy:'))policies.set(rule,line.slice(line.indexOf(':')+1).trim());
}
const policyFor=path=>[...policies].filter(([p])=>new RegExp('^'+p.split('*').map(x=>x.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('.*')+'$').test(path)).map(([,v])=>v).join(', ');
const mime={'.html':'text/html;charset=utf-8','.js':'application/javascript','.mjs':'application/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.svg':'image/svg+xml','.wasm':'application/wasm','.woff2':'font/woff2'};
const browser=await chromium.launch({headless:true,executablePath:process.env.P2LRN_CHROMIUM_EXECUTABLE||undefined,args:['--disable-dev-shm-usage','--no-sandbox']});
const context=await browser.newContext({viewport:{width:390,height:844},acceptDownloads:true});
let external=0,passed=0;
try{
  await context.route('**/*',async r=>{
    const url=new URL(r.request().url());
    if(url.origin!=='https://p2lrn.org'){external++;await r.fulfill({status:204});return;}
    if(url.pathname==='/__qa/axe.js'){await r.fulfill({status:200,contentType:'application/javascript',body:await readFile(join(repo,'.p2lrn-i18n-ci/node_modules/axe-core/axe.min.js'))});return;}
    const rel=url.pathname.replace(/^\//u,'')+(url.pathname.endsWith('/')?'index.html':'');
    const path=resolve(site,rel);
    if(relative(site,path).startsWith('..')||!(await stat(path).catch(()=>null))?.isFile()){await r.fulfill({status:404});return;}
    const csp=extname(path)==='.html'?policyFor(url.pathname):'';
    await r.fulfill({status:200,body:await readFile(path),contentType:mime[extname(path)]||'application/octet-stream',headers:{'Referrer-Policy':'strict-origin-when-cross-origin',...(csp?{'Content-Security-Policy':csp}:{})}});
  });
  const clean=await context.newPage();await clean.goto('https://p2lrn.org/',{waitUntil:'domcontentloaded'});
  await clean.getByRole('button',{name:'Rechazar analítica',exact:true}).click();
  await clean.close();
  async function bytes(page){const result=page.waitForEvent('download');await page.locator('[data-builder-download]').click();const file=await result;assert.match(file.suggestedFilename(),/\.p2lrn$/);return readFile(await file.path());}
  for(const lang of ['es','en'])for(const kind of ['crossword','rosco','memory','standard']){
    const en=lang==='en',page=await context.newPage();
    await page.setViewportSize({width:en?1366:390,height:844});
    const errors=[];page.on('pageerror',err=>errors.push(err.message));
    const route=(en?'/en':'')+'/docs/questionnaires/'+kind+'/';
    await page.goto('https://p2lrn.org'+route,{waitUntil:'domcontentloaded'});
    const root=page.locator('[data-p2lrn-activity-editor]'),stage=page.locator('[data-builder-stage]'),save=page.locator('[data-builder-download]'),title=page.locator('[data-builder-title]'),entries=page.locator('[data-builder-entries]'),status=page.locator('[data-builder-status]');
    await root.waitFor({state:'visible'});
    try{await stage.waitFor({state:'visible',timeout:15000});}catch(err){throw Error(route+' initial: '+await status.textContent()+' '+errors.join('; '));}
    assert.ok(await save.isEnabled(),route+' initial save');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),route+' overflow');
    assert.equal(await root.getAttribute('data-p2lrn-activity-editor'),kind);
    const original=await entries.inputValue();
    await entries.fill('bad invalid line');await page.locator('[data-builder-generate]').click();
    assert.ok(await save.isDisabled());assert.equal(await entries.getAttribute('aria-invalid'),'true');
    await page.locator('[data-builder-restore]').click();assert.equal(await entries.inputValue(),original);assert.ok(await save.isEnabled());
    await title.fill('QA private activity '+kind);
    assert.ok(await save.isDisabled());await page.locator('[data-builder-generate]').click();
    try{await save.waitFor({state:'visible',timeout:15000});await page.waitForFunction(()=>!document.querySelector('[data-builder-download]').disabled,{timeout:15000});}catch(err){throw Error(route+' generation: '+await status.textContent()+' '+errors.join('; '));}
    const first=await bytes(page);
    const receipt=await page.evaluate(async({data,lang,kind})=>{
      const {openP2LRNPackageBytes}=await import('/player/current/dist/p2lrn-player.js');
      const {P2LRNStudioDocument}=await import('/studio/runtime/authoring-document.js');
      const {exportP2LRNPackage}=await import('/studio/runtime/package-export.js');
      const {buildQuestionnaireGame}=await import('/player/current/dist/questionnaire-games-core.js');
      const pkg=await openP2LRNPackageBytes(Uint8Array.from(data).buffer);
      const doc=new P2LRNStudioDocument(pkg),unit=doc.children(doc.rootId)[0],activity=doc.children(unit.id)[0];
      const resource=pkg.entities.get(activity.resource),rep=resource.representations.find(x=>x.role==='primary');
      const payload=JSON.parse(new TextDecoder().decode(await pkg.payload(rep.location.path).read()));
      const renderer='https://p2lrn.org/renderer/questionnaire/'+kind;
      const game=kind==='standard'?null:buildQuestionnaireGame(payload,renderer,{seedSource:pkg.manifest.integrity.contentRoot});
      doc.setTitle(activity.id,'Edited QA activity',lang);
      const edited=await exportP2LRNPackage(doc),reopened=await openP2LRNPackageBytes(edited.bytes.slice().buffer);
      return {locale:payload.language,title:payload.title,questions:payload.questions,game:game?.data,compatible:game?.compatible,edited:reopened.entities.get(activity.id).title[lang]};
    },{data:[...first],lang,kind});
    assert.equal(receipt.locale,lang);assert.equal(receipt.title,'QA private activity '+kind);assert.equal(receipt.edited,'Edited QA activity');
    if(kind!=='standard')assert.equal(receipt.compatible,true);
    if(kind==='crossword'){
      assert.equal(receipt.questions.length,receipt.game.entries.length);
      for(const entry of receipt.game.entries){
        for(let i=0;i<entry.word.length;i++){
          const r=entry.row+(entry.direction==='V'?i:0),c=entry.col+(entry.direction==='H'?i:0);
          await stage.locator('.p2lrn-crossword-grid tr').nth(r).locator('td').nth(c).locator('input').fill(entry.word[i]);
        }
      }
      await stage.locator('.p2lrn-game-actions button').first().click();await page.waitForFunction(n=>document.querySelector('.p2lrn-game-status')?.textContent.includes(n+'/'+n),receipt.questions.length);
    }else if(kind==='rosco'){
      for(const item of receipt.game.elements){
        await stage.locator('.p2lrn-rosco-letter').filter({hasText:new RegExp('^'+item.letter+'$')}).click();
        await stage.locator('.p2lrn-game-input').fill(item.answer);
        await stage.locator('.p2lrn-game-actions button').first().click();
      }
      await page.waitForFunction(n=>document.querySelector('.p2lrn-game-status')?.textContent.includes(n+'/'+n),receipt.questions.length);
    }else if(kind==='memory'){
      // Restart, record briefly shown cards and then play each matching pair.
      await page.locator('[data-builder-restart]').click();
      const cards=stage.locator('.p2lrn-game-card'),names=await cards.allTextContents();
      assert.equal(new Set(names).size,receipt.game.pairs.length*2);
      await page.waitForFunction(()=>Array.from(document.querySelectorAll('.p2lrn-game-card')).every(x=>!x.disabled));
      assert.ok((await cards.first().getAttribute('aria-label')).includes('1'));
      for(const pair of receipt.game.pairs){await cards.nth(names.indexOf(pair.left)).click();await cards.nth(names.indexOf(pair.right)).click();}
      await page.waitForFunction(n=>document.querySelector('.p2lrn-game-status')?.textContent.includes(n+'/'+n),receipt.questions.length);
    }else{
      await stage.getByRole('radio',{name:en?'Lisbon':'Lisboa',exact:true}).check();
      await stage.getByRole('checkbox',{name:'2',exact:true}).check();
      await stage.getByRole('checkbox',{name:'4',exact:true}).check();
      await stage.getByRole('button',{name:en?'Finish':'Finalizar',exact:true}).click();
      assert.equal(await stage.locator('.p2lrn-q-results .is-correct').count(),2);
    }
    await page.locator('[data-builder-restart]').click();
    assert.deepEqual(await bytes(page),first,route+' restart changed download');
    await page.addScriptTag({url:'https://p2lrn.org/__qa/axe.js'});
    const axe=await page.evaluate(async()=>{const r=await window.axe.run('[data-p2lrn-activity-editor]',{runOnly:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']});return r.violations.map(v=>({id:v.id,targets:v.nodes.map(n=>n.target)}));});
    assert.deepEqual(axe,[],route+' scoped axe');
    assert.deepEqual(errors,[],route+' JS errors');
    console.log('PASS '+(++passed)+' '+route+' generate, solve, download, Studio edit/reopen, stale/invalid, stable restart, scoped axe @ '+(en?1366:390)+'px');
    await page.close();
  }
  assert.equal(external,0,'External network seen after rejecting measurement');
  for(const path of ['/cursos/ingenieria-software-con-ia/','/en/courses/ai-software-engineering/']){
    const course=await context.newPage();await course.goto('https://p2lrn.org'+path,{waitUntil:'domcontentloaded'});
    const preview=course.locator('a[href*="ingenieria-software-ia-autonomo.p2lrn"][href*="demo/"]').first();
    await preview.click();
    try{await course.waitForFunction(()=>document.querySelector('[data-runtime-state]')?.dataset.state==='rendered',{timeout:30000});}
    catch(err){throw Error(path+' viewer state '+await course.locator('[data-runtime-state]').textContent()+' '+await course.locator('[data-event-log]').textContent());}
    assert.match(await course.locator('[data-package-label]').textContent(),/ingenier|software|IA/i);
    console.log('PASS course preview '+path+' rendered via official demo');await course.close();
  }
  console.log(JSON.stringify({ok:true,pages:passed,coursePreviews:2,externalRequests:external}));
}finally{await browser.close();}
