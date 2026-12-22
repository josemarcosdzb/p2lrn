import test from 'node:test';
import assert from 'node:assert/strict';
import {createP2LRNStudioDocument} from '../web/studio/new-document.js';
import {buildQuestionnaireGame,presentOrderingItems} from '../web/questionnaire-games-core.js';
const preference='https://p2lrn.org/ext/renderer-preference/1';
const ids=items=>items.map(item=>item.id);
const sample=Array.from({length:12},(_,i)=>'package-'+i);
async function fixture(kind,language='es'){
  const doc=createP2LRNStudioDocument({title:'Games',language});
  const activity=doc.addGame(doc.rootId,{kind,language});
  const {payload}=await doc.readQuestionnaire(activity.id);
  const renderer=activity.extensions[preference].preferred;
  return {payload,renderer};
}
function game(payload,renderer,seedSource){
  const g=buildQuestionnaireGame(payload,renderer,{seedSource});
  assert.equal(g.compatible,true,JSON.stringify(g.reasons));
  return g.data;
}
test('word-search placement varies across packages but reopens identically with the same seed',async()=>{
  for(const lang of ['es','en']){
    const {payload,renderer}=await fixture('word-search',lang);
    const grids=sample.map(seed=>game(payload,renderer,seed));
    assert.deepEqual(grids[0],game(payload,renderer,sample[0]));
    for(const grid of grids)assert.equal(grid.words.length,payload.questions.length);
    assert.ok(new Set(grids.map(g=>JSON.stringify(g.words.map(w=>[w.word,w.cells])))).size>1);
  }
});
test('crossword positions are derived by the engine without author-supplied coordinates',async()=>{
  for(const lang of ['es','en']){
    const {payload,renderer}=await fixture('crossword',lang);
    const layout=game(payload,renderer,sample[0]);
    assert.deepEqual(layout,game(payload,renderer,sample[0]));
    assert.equal(layout.entries.length,payload.questions.length);
    for(const {row,col} of layout.entries)assert.ok(layout.grid[row][col]);
  }
});
test('memory, matching, and classification vary presentation, not the authored solution',async()=>{
  for(const kind of ['memory','matching','classification']){
    const {payload,renderer}=await fixture(kind);
    const original=structuredClone(payload);
    const layouts=sample.map(seed=>game(payload,renderer,seed));
    const visible=kind==='classification'?x=>ids(x.trials[0].objects):x=>ids(x.pairs);
    const first=visible(layouts[0]);
    const sortedLayout=first.slice().sort();
    for(const layout of layouts)assert.deepEqual(visible(layout).slice().sort(),sortedLayout);
    assert.ok(new Set(layouts.map(g=>JSON.stringify(visible(g)))).size>1,kind);
    assert.deepEqual(visible(game(payload,renderer,sample[0])),first);
    assert.deepEqual(payload,original);
  }
});
test('ordering starts automatically shuffled, never pre-solved, and re-shuffles without editing the solution',async()=>{
  const {payload,renderer}=await fixture('ordering');
  const sequence=game(payload,renderer,sample[0]).sequences[0];
  const answer=ids(sequence.items);
  const arranged=sample.map(seed=>ids(presentOrderingItems(sequence.items,seed)));
  assert.ok(new Set(arranged.map(list=>list.join(','))).size>1);
  for(const order of arranged){
    assert.notDeepEqual(order,answer);
    assert.deepEqual(order.slice().sort(),answer.slice().sort());
  }
  const first=presentOrderingItems(sequence.items,sample[0]);
  assert.deepEqual(first,presentOrderingItems(sequence.items,sample[0]));
  const next=presentOrderingItems(sequence.items,sample[0],1,first);
  assert.notDeepEqual(ids(next),ids(first));
  assert.notDeepEqual(ids(next),answer);
  assert.deepEqual(sequence.patch.order,answer);
});\n