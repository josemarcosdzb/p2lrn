import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createP2LRNStudioDocument} from '../web/studio/new-document.js';
import {P2LRNStudioDocument} from '../web/studio/authoring-document.js';
import {exportP2LRNPackage} from '../web/studio/package-export.js';
import {openP2LRNPackageBytes} from '../web/p2lrn-player.js';
import {createDefaultComponentRegistry} from '../web/component-registry.js';
import {RendererRegistry} from '../web/renderer-registry.js';
import {registerBuiltInRenderers} from '../web/built-in-renderers.js';
import {inspectOfflineAssignmentCompatibility} from '../web/studio/offline-assignment.js';
import {scoreQuestionnaire} from '../web/questionnaire-core.js';
import {
  INTERACTIVE_VIDEO_COMPONENT, INTERACTIVE_VIDEO_SOURCE_ROLE, INTERACTIVE_VIDEO_IMAGE_ROLE, markerQuestionnaire,
  validateInteractiveVideoData, pendingVideoCue, interactiveVideoAsset,
} from '../web/interactive-video-core.js';

const toArrayBuffer=bytes=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
const makeCue=(time,type='single-choice',properties={})=>{
  const id='urn:uuid:'+crypto.randomUUID();
  return {id,time,required:true,feedback:true,maxAttempts:2,question:{
    id,type,prompt:'How should the video continue?',points:2,
    choices:[{id:'a',text:'Continue'},{id:'b',text:'Pause'}],solution:{choiceIds:['a']},...properties,
  }};
};
const mediaFile=new URL('../../../scripts/studio-media-test.webm',import.meta.url);

test('Studio exports and reopens the existing WebM bytes and portable bookmark/branch data', async()=>{
  const doc=createP2LRNStudioDocument({title:'Video course',language:'en'});
  const activity=doc.addInteractiveVideo(doc.rootId,{language:'en'});
  assert.equal(activity.activityType,'https://p2lrn.org/type/component');
  assert.equal(activity.title.en,'Interactive video');
  const bytes=new Uint8Array(await readFile(mediaFile));
  await assert.rejects(doc.addInteractiveVideoAsset(activity.id,{filename:'fake.webm',mediaType:'video/webm',bytes:new Uint8Array(32)}),/encabezado/);
  const rep=await doc.addInteractiveVideoAsset(activity.id,{filename:'course.webm',mediaType:'video/webm',bytes});
  const image=new Uint8Array(await readFile(new URL('../../../deploy/netlify/site/assets/hero/video-reference.jpg',import.meta.url)));
  const art=await doc.addInteractiveVideoAsset(activity.id,{filename:'prompt.jpg',mediaType:'image/jpeg',bytes:image,role:INTERACTIVE_VIDEO_IMAGE_ROLE});
  const state=(await doc.readStructuredJson(activity.id)).payload;
  const marker=makeCue(.125);marker.image={id:art.id,alt:'Geographical reference'};marker.correctTo=.2;marker.incorrectTo=0;
  state.data={video:rep.id,markers:[marker]};
  assert.doesNotThrow(()=>doc.setStructuredJson(activity.id,state));
  assert.equal(inspectOfflineAssignmentCompatibility(doc).ok,true);
  const exported=await exportP2LRNPackage(doc);
  const pkg=await openP2LRNPackageBytes(toArrayBuffer(exported.bytes));
  const reopened=new P2LRNStudioDocument(pkg);
  const target=await reopened.readStructuredJson(activity.id);
  assert.deepEqual(target.payload.data,state.data);
  const prepared=await createDefaultComponentRegistry().prepare(target.payload);
  assert.equal(prepared.descriptor.id,INTERACTIVE_VIDEO_COMPONENT);
  const renderers=new RendererRegistry();
  registerBuiltInRenderers(renderers);
  assert.ok(renderers.get(prepared.descriptor.rendererId));
  const represented=interactiveVideoAsset(target.resource,state.data.video,INTERACTIVE_VIDEO_SOURCE_ROLE);
  const payload=pkg.payload(represented.location.path);
  assert.deepEqual(new Uint8Array(await payload.read()),bytes);
  const imageResource=await reopened.readInteractiveVideoAsset(activity.id,art.id,INTERACTIVE_VIDEO_IMAGE_ROLE);
  assert.deepEqual(new Uint8Array(await imageResource.blob.arrayBuffer()),image);
  assert.throws(()=>interactiveVideoAsset(target.resource,art.id,INTERACTIVE_VIDEO_SOURCE_ROLE),/embedded/);
  const next=await exportP2LRNPackage(reopened);
  assert.equal(next.manifest.integrity.contentRoot,exported.manifest.integrity.contentRoot);
});

test('marker configuration rejects invalid attempts, duplicated timestamps, or unresolved resource IDs',async()=>{
  const cue=makeCue(.5);
  const data={video:null,markers:[cue]};
  assert.equal(validateInteractiveVideoData(data),true);
  assert.equal(validateInteractiveVideoData({video:'https://example.com/video.mp4',markers:[]}),false);
  assert.equal(validateInteractiveVideoData({video:null,markers:[cue,makeCue(.5)]}),false);
  assert.equal(validateInteractiveVideoData({video:null,markers:[{...cue,correctTo:-1}]}),false);
  assert.equal(validateInteractiveVideoData({video:null,markers:[{...cue,maxAttempts:0}]}),false);
  assert.equal(validateInteractiveVideoData({video:null,markers:[{...cue,time:NaN}]}),false);
  const doc=createP2LRNStudioDocument({title:'Missing asset'});
  const activity=doc.addInteractiveVideo();
  const raw=(await doc.readStructuredJson(activity.id)).payload;
  raw.data={video:'urn:uuid:'+crypto.randomUUID(),markers:[]};
  assert.throws(()=>doc.setStructuredJson(activity.id,raw),/embedded/);
});

test('seek respects earliest mandatory cue; completed, skipped and optional cues do not trap navigation',()=>{
  const optional={...makeCue(.2),required:false};
  const first=makeCue(.5),last=makeCue(1.5);
  const data=[optional,first,last];
  assert.equal(pendingVideoCue(data,{},.199).id,optional.id);
  assert.equal(pendingVideoCue(data,{},4,{requiredOnly:true}).id,first.id);
  assert.equal(pendingVideoCue(data,{[first.id]:'answered'},4,{requiredOnly:true}).id,last.id);
  assert.equal(pendingVideoCue(data,{[first.id]:'answered',[last.id]:'answered'},4,{requiredOnly:true}),null);
});

test('interactive markers reuse canonical questionnaire evaluation for the five authored question types',()=>{
  const cases=[
    [makeCue(1),{choiceIds:['a']}],
    [makeCue(2,'multiple-choice',{solution:{choiceIds:['a','b']}}),{choiceIds:['a','b']}],
    [makeCue(3,'true-false'),{choiceIds:['a']}],
    [makeCue(4,'text',{solution:{acceptedAnswers:['Norte']}}),{text:'Norte'}],
    [makeCue(5,'fill-blanks',{body:'Capital: {{b1}}',inputMode:'text',blanks:[{id:'b1'}],solution:{answers:{b1:['Lima']}}}),{blanks:{b1:'Lima'}}],
  ];
  for(const [cue,answer] of cases){
    assert.equal(validateInteractiveVideoData({video:null,markers:[cue]}),true,cue.question.type);
    const q=markerQuestionnaire(cue,'es','Pregunta nativa');
    assert.equal(q.presentation.showFeedback,'after-submit');assert.equal(q.attemptPolicy.maxAttempts,2);
    const result=scoreQuestionnaire(q,{[cue.id]:answer});
    assert.equal(result.normalized,1,cue.question.type);
  }
});
