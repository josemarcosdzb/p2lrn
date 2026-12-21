import assert from 'node:assert/strict';
import test from 'node:test';
import {createP2LRNStudioDocument} from '../web/studio/new-document.js';
import {exportP2LRNPackage} from '../web/studio/package-export.js';
import {P2LRNStudioDocument} from '../web/studio/authoring-document.js';
import {openP2LRNPackageBytes} from '../web/p2lrn-player.js';
import {buildQuestionnaireGame} from '../web/questionnaire-games-core.js';
import {THREE_D_RENDERER} from '../web/renderer-registry.js';
import {checkGamePng,readPieceAsset,updateVisual,visualsFor} from '../web/game-3d-visuals.js';

test('3D visuals follow IDs across shuffles without altering the compiled trials or answers',async()=>{
  const doc=createP2LRNStudioDocument();
  for(const kind of ['3d','3d-matching','3d-classification','assembly-3d']){
    const activity=doc.addGame(doc.rootId,{kind});
    const {payload}=await doc.readQuestionnaire(activity.id);
    const question=payload.questions[0];
    const group=question.items?'items':'left';
    const item=question[group][0];
    const initial=buildQuestionnaireGame(payload,THREE_D_RENDERER);
    assert.ok(initial.compatible);
    assert.deepEqual(visualsFor(payload,question),[]);
    updateVisual(payload,question,group,item.id,{kind:'letters'});
    assert.deepEqual(buildQuestionnaireGame(payload,THREE_D_RENDERER),initial);
    question[group].reverse();
    assert.equal(visualsFor(payload,question)[0].itemId,item.id);
    updateVisual(payload,question,group,item.id,null);
    assert.deepEqual(visualsFor(payload,question),[]);
  }
});

test('a visual and its embedded PNG survive a real Studio export and reopen',async()=>{
  const doc=createP2LRNStudioDocument();
  const activity=doc.addGame(doc.rootId,{kind:'3d'});
  const {payload}=await doc.readQuestionnaire(activity.id);
  const question=payload.questions[0];
  const data=new Uint8Array(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64'));
  checkGamePng(data);
  const {path,size}=await doc.addGamePng(data,'test.png');
  assert.equal((await doc.addGamePng(data,'test.png')).path,path);
  updateVisual(payload,question,'items',question.items[0].id,{kind:'image',path,size});
  doc.setQuestionnaire(activity.id,payload);
  const {bytes}=await exportP2LRNPackage(doc);
  const pkg=await openP2LRNPackageBytes(bytes.slice().buffer);
  const reopened=await new P2LRNStudioDocument(pkg).readQuestionnaire(activity.id);
  assert.deepEqual(reopened.payload,payload);
  const [visual]=visualsFor(reopened.payload,question);
  assert.deepEqual(new Uint8Array(await readPieceAsset(pkg,visual)),data);
  await assert.rejects(readPieceAsset(pkg,{...visual,size:size+1}));
  await assert.rejects(readPieceAsset(pkg,{...visual,kind:'model'}));
});

test('invalid game resources are rejected before use',async()=>{
  let reads=0;
  const pkg={manifest:{files:[]},payload(){reads++;throw Error('unexpected read');}};
  for(const path of ['https://example.org/a.png','content/resources/../a.png','content/resources/a.svg']){
    await assert.rejects(readPieceAsset(pkg,{path,kind:'image',size:48}),/Invalid game resource/);
  }
  assert.equal(reads,0);
  assert.throws(()=>checkGamePng(new Uint8Array(50)),/Invalid/);
  assert.throws(()=>checkGamePng(new Uint8Array(4)),/Invalid/);
});
