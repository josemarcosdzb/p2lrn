
import test from 'node:test';
import assert from 'node:assert/strict';
import {computeAnalyticsSnapshot,filterAnalyticsDataset,scopeAnalyticsSnapshot,analyticsToCsv} from '../src/model.js';

const now=Date.parse('2026-12-19T13:00:00Z');
const data={
  learners:[{id:'one',name:'Ana Díez'},{id:'two',name:'Bob'},{id:'three',name:'Cara'}],
  courses:[{id:'a',title:'Alpha'},{id:'b',title:'Beta'}],
  enrollments:[{learnerId:'one',courseId:'a',progress:.6},{learnerId:'two',courseId:'a',progress:1},{learnerId:'three',courseId:'b',progress:1}],
  grades:[{id:'g-one',learnerId:'one',courseId:'a',value:55,maxValue:100,authoritative:true},
    {id:'g-two',learnerId:'two',courseId:'a',value:99,maxValue:100,authoritative:true}],
  events:[{id:'today',learnerId:'one',courseId:'a',timestamp:'2026-12-19T01:00:00+01:00'},
    {id:'outside',learnerId:'one',courseId:'a',timestamp:'2026-12-12T23:59:59Z'},
    {id:'other',learnerId:'two',courseId:'a',timestamp:'2026-12-19T11:00:00Z'},
    {id:'anon',courseId:'a',timestamp:'2026-12-19T11:00:00Z'}],
};
test('dashboard cohort applies to totals, course detail, grades, activity and CSV',()=>{
  const base=computeAnalyticsSnapshot(filterAnalyticsDataset(data,{courseId:'a'}),{now,activityDays:7});
  const risk=base.learners.find(x=>x.id==='one').risk.level;
  assert.notEqual(risk,'none');
  const panel=scopeAnalyticsSnapshot(base,{query:'  ANA DIEZ ',risk,locale:'es-ES'});
  assert.deepEqual(panel.learners.map(x=>x.id),['one']);
  assert.deepEqual(panel.courses.map(x=>[x.id,x.enrolled]),[['a',1]]);
  assert.equal(panel.overview.learners,1);
  assert.equal(panel.overview.averageGrade,.55);
  assert.deepEqual(panel.dataset.grades.map(x=>x.id),['g-one']);
  assert.deepEqual(panel.dataset.events.map(x=>x.id),['today','outside']);
  assert.equal(panel.activity.length,7);
  assert.equal(panel.activity.reduce((n,x)=>n+x.events,0),1);
  assert.doesNotMatch(analyticsToCsv(panel,{kind:'grades'}),/Bob|g-two/);
  const none=scopeAnalyticsSnapshot(base,{query:'Ana',risk:'none'});
  assert.deepEqual([none.overview.learners,none.overview.courses,none.overview.events],[0,0,0]);
  assert.equal(analyticsToCsv(none,{kind:'grades'}).trim().split('\n').length,1);
});
test('stable raw CSV schema and localized interactive CSV headers',()=>{
  const opts={kind:'grades',locale:'en-US'};
  assert.match(analyticsToCsv(data,opts),/^id,alumno,curso,/);
  assert.match(analyticsToCsv(data,{...opts,localizedHeaders:true}),/^id,learner,course,/);
  assert.match(analyticsToCsv(data,{...opts,locale:'es-ES',localizedHeaders:true}),/^id,alumno,curso,/);
});
