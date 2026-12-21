import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {buildDocExamples} from '../build-doc-examples.mjs';
import {ZipArchive} from '../../../packages/toolkit/dist/core/zip.js';
import {buildQuestionnaireGame} from '../../../packages/toolkit/web/questionnaire-games-core.js';
import {CROSSWORD_RENDERER,STANDARD_QUESTIONNAIRE_RENDERER} from '../../../packages/toolkit/web/renderer-registry.js';

test('build emits complete language-matched pairs, with correct solutions and unchanged identifiers',async(t)=>{
  const root=await mkdtemp(join(tmpdir(),'p2lrn-bilingual-examples-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const catalog=await buildDocExamples({outputRoot:root});
  const byUrl=new Map(catalog.map(x=>[x.url,x]));
  const advanced=catalog.filter(x=>x.category==='generated-questionnaire');
  const es=advanced.filter(x=>x.contentLanguage==='es');
  const en=advanced.filter(x=>x.contentLanguage==='en');
  assert.equal(advanced.length,20);
  assert.equal(es.length,10);
  assert.equal(en.length,10);
  const dec=new TextDecoder();
  const open=async(entry)=>{
    const zip=ZipArchive.open(await readFile(join(root,'generated',entry.url.split('/').at(-1))));
    const decode=name=>JSON.parse(dec.decode(zip.read(name)));
    return {graph:decode('content/graph.json'),manifest:decode('META-INF/manifest.json'),
      payload:decode(zip.names().find(name=>name.startsWith('assets/questionnaires/')))};
  };
  for(const entry of es){
    const variant=byUrl.get(entry.localizedUrls.en);
    assert.deepEqual(variant.localizedUrls,entry.localizedUrls);
    assert.equal(variant.rendererId,entry.rendererId);
    const original=await open(entry);
    const english=await open(variant);
    assert.equal(original.payload.language,'es');
    assert.equal(english.payload.language,'en');
    assert.deepEqual(english.graph.entities[0].languages,['en']);
    assert.equal(english.graph.entities[0].title.en,variant.title);
    assert.notEqual(english.manifest.packageId,original.manifest.packageId);
    const anatomy=({questions})=>questions.map(q=>[q.id,q.type,q.points]);
    assert.deepEqual(anatomy(english.payload),anatomy(original.payload));
    for(let i=0;i<original.payload.questions.length;i+=1){
      const o=original.payload.questions[i],n=english.payload.questions[i];
      assert.notEqual(n.prompt,o.prompt);
      if(o.type!=='text')assert.deepEqual(n.solution,o.solution);
      for(const field of ['choices','items','categories','left','right','blanks'])
        assert.deepEqual(n[field]?.map(x=>x.id),o[field]?.map(x=>x.id));
    }
    if(variant.rendererId!==STANDARD_QUESTIONNAIRE_RENDERER){
      const game=buildQuestionnaireGame(english.payload,variant.rendererId,{seedSource:'p2lrn-docs'});
      assert.equal(game.compatible,true,variant.url);
      if(variant.rendererId===CROSSWORD_RENDERER)
        assert.deepEqual(game.data.entries.map(x=>x.word).sort(),['EARTH','HEAT','RAIN','WATER']);
    }
  }
  const quick=await open(byUrl.get('/examples/generated/quick-practice-en.p2lrn'));
  assert.equal(quick.payload.language,'en');
  assert.equal(quick.payload.questions[0].items[0].text,'Evaporation');
});
