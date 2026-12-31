import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {join,relative} from 'node:path';
import {canonicalRoute} from '../site-routes.mjs';
import {isAnalyticsRoute,renderSiteAnalytics,allowSiteAnalyticsHeaders,SITE_ANALYTICS_HEADER_ROUTES,SITE_ANALYTICS_SCRIPT} from '../site-analytics.mjs';
const root=new URL('../site/',import.meta.url).pathname;
const headers=readFileSync(join(root,'_headers'),'utf8');
const blocks=(text)=>new Map(text.split(/\n(?=\/)/u).filter(s=>s.startsWith('/')).map(s=>[s.split('\n')[0],s]));
test('only public editorial documents receive external analytics consent code',()=>{
  const routes=['/','/en/','/docs/','/en/docs/questionnaires/word-search/','/docs/questionnaires/crossword/','/en/cookies/','/en/privacy/','/cursos/ingenieria-software-con-ia/','/en/courses/ai-software-engineering/'];
  for(const path of routes){assert.equal(isAnalyticsRoute(path),true);assert.match(renderSiteAnalytics('<head></head>',path),/data-analytics-route=/);}
  for(const path of ['/studio/','/en/studio/','/demo/','/en/demo/','/analytics/','/en/analytics/','/contacto/','/en/contact/','/player/current/dist/','/studio/current/source/','/googleabcdef.html','/assets/','/cursos/','/en/courses/','/cursos/otro-curso/']){
    assert.equal(isAnalyticsRoute(path),false,path);assert.equal(renderSiteAnalytics('<head></head>',path),'<head></head>');
  }
  assert.equal(renderSiteAnalytics('<head></head>','/docs/abc<script>/'),'<head></head>');
});
test('all authored pages use one canonical route and only eligible HTML contains consent script',()=>{
  let covered=0,excluded=0;
  for(const leaf of readdirSync(root,{recursive:true,withFileTypes:true})){
    if(!leaf.isFile()||leaf.name!=='index.html')continue;
    const file=join(leaf.parentPath,leaf.name);
    const rel=relative(root,file).replaceAll('\\','/');
    const path=canonicalRoute('/'+rel.replace(/index\.html$/u,''));
    const source=readFileSync(file,'utf8');const html=renderSiteAnalytics(source,path);
    if(isAnalyticsRoute(path)){covered++;assert.equal(html.split(SITE_ANALYTICS_SCRIPT).length,2,path);assert.ok(html.includes('data-analytics-route="'+path+'"'));}
    else{excluded++;assert.equal(html,source,path);}
  }
  assert.equal(covered,138);assert.equal(excluded,8);
});
test('generated CSP extends only public guide rules, never application or contact policies',()=>{
  const before=blocks(headers),after=blocks(allowSiteAnalyticsHeaders(headers));
  assert.equal(before.size,after.size);
  for(const [route,policy] of before){
    if(!SITE_ANALYTICS_HEADER_ROUTES.has(route)){assert.equal(after.get(route),policy,route);continue;}
    const next=after.get(route);assert.ok(next.includes('https://www.googletagmanager.com'),route);
    assert.ok(next.includes('https://*.google-analytics.com'),route);
    assert.equal(next.includes("'unsafe-eval'"),policy.includes("'unsafe-eval'"));
    assert.equal(next.includes("script-src 'unsafe-inline'"),policy.includes("script-src 'unsafe-inline'"));
    assert.equal(next.match(/frame-src [^;]+/)?.[0],policy.match(/frame-src [^;]+/)?.[0]);
  }
});
