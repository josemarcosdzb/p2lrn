// Checks media indexing from real bilingual site HTML, without shipping a
// separate crawl/indexing implementation or inventing video publication dates.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {cp,mkdir,readFile,rm,stat,writeFile,readdir} from 'node:fs/promises';
import {join,resolve,relative,basename,dirname} from 'node:path';
import {normalizeSeoAndAccessibility,routeOf} from '../deploy/netlify/site-seo-a11y.mjs';
import {canonicalRoute,englishRouteFor} from '../deploy/netlify/site-routes.mjs';

const root=resolve(import.meta.dirname,'..');
const sourceRoot=join(root,'deploy','netlify','site');
const staging=join(root,'.p2lrn-i18n-ci','media-seo-staging');
const evidence=join(root,'.p2lrn-i18n-ci','evidence');
await mkdir(evidence,{recursive:true});
const report={source:'Actual static ES/EN pages, copied to an ephemeral compile folder',
  verified:false,checks:[],errors:[]};
try{
  // A committed static sitemap is a dangerous stale alternative to the
  // production-generated index (especially for images and videos).
  const guideManifest=JSON.parse(await readFile(join(sourceRoot,'assets/studio-guide/capture-manifest.json'),'utf8'));
  const currentGuide=guideManifest.alpha17Refresh;
  assert.equal(currentGuide.runtimeVersion,'0.5.0-alpha.17','Current complementary screenshots must state the candidate runtime');
  assert.equal(new Set(currentGuide.screens.map(s=>s.name)).size,currentGuide.screens.length,'Duplicate refreshed screenshot path');
  for(const entry of currentGuide.screens){
    assert.match(entry.name,/^[a-z0-9._-]+$/i,'Invalid capture filename');
    const data=await readFile(join(sourceRoot,'assets/studio-guide',entry.name));
    assert.equal(data.length,entry.bytes,'Capture size mismatch: '+entry.name);
    assert.equal(createHash('sha256').update(data).digest('hex'),entry.publicationSha256,'Capture digest mismatch: '+entry.name);
  }
  report.checks.push({complementaryImages:currentGuide.screens.length,integrity:'verified',scope:'hash and size, not visual certification'});
  const social=currentGuide.socialEnglish;
  for(const [name,digest] of [[social.source,social.sourceSha256],[social.convertedSource,social.convertedSha256]]){
    assert.match(name,/^[a-z0-9._-]+$/i,'Invalid social source filename');
    assert.equal(createHash('sha256').update(await readFile(join(sourceRoot,'assets/studio-guide',name))).digest('hex'),digest,'Social source digest mismatch: '+name);
  }
  const staleSourceSitemap=await stat(join(sourceRoot,'sitemap.xml')).then(()=>true).catch(()=>false);
  assert.equal(staleSourceSitemap,false,'Remove obsolete source sitemap; only the production compiler creates it');
  await rm(staging,{recursive:true,force:true});
  await cp(sourceRoot,staging,{recursive:true,force:true});
  // Netlify's full compiler maps several English source filenames to their
  // final canonical routes. Prepare those output paths in the temporary build
  // before running the exact production sitemap normalizer.
  async function scan(dir){
    const found=[];
    for(const entry of await readdir(dir,{withFileTypes:true})){
      const full=join(dir,entry.name);
      if(entry.isDirectory())found.push(...await scan(full));
      else if(entry.isFile()&&basename(full)==='index.html')found.push(full);
    }
    return found;
  }
  for(const sourcePage of await scan(sourceRoot)){
    const route=canonicalRoute(routeOf(sourceRoot,sourcePage));
    const target=route==='/'?join(staging,'index.html'):
      join(staging,...route.slice(1).split('/').filter(Boolean),'index.html');
    if(!await stat(target).catch(()=>null)){
      await mkdir(dirname(target),{recursive:true});
      await cp(sourcePage,target);
    }
  }
  const build=await normalizeSeoAndAccessibility(staging,{sourceRoot,strict:true});
  const xml=await readFile(join(staging,'sitemap.xml'),'utf8');
  assert.ok(xml.includes('xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"'),'Image namespace missing');
  assert.ok(xml.includes('xmlns:video="http://www.google.com/schemas/sitemap-video/1.1"'),'Video namespace missing');
  const routes=[...xml.matchAll(/<url>\s*<loc>([^<]+)<\/loc>([\s\S]*?)<\/url>/g)]
    .map(m=>({url:m[1],xml:m[2]}));
  assert.equal(routes.length,build.indexable,'One sitemap URL per indexable page');
  const esc=s=>String(s).replaceAll('&amp;','&').replaceAll('&lt;','<').replaceAll('&gt;','>');
  const images=routes.flatMap(page=>[...page.xml.matchAll(/<image:loc>([^<]+)<\/image:loc>/g)]
    .map(m=>({page:page.url,url:esc(m[1])})));
  const videos=routes.flatMap(page=>[...page.xml.matchAll(/<video:video>([\s\S]*?)<\/video:video>/g)]
    .map(m=>({page:page.url,markup:m[1]})));
  assert.equal(images.length,build.imageEntries,'Image sitemap count mismatch');
  assert.equal(videos.length,build.videoEntries,'Video sitemap count mismatch');
  assert.ok(build.imageEntries>=80,'Too few meaningful site images in sitemap');
  const required=new Map([
    ['/crear-cursos-interactivos/','earth'],[englishRouteFor('/crear-cursos-interactivos/'),'earth'],
    ['/docs/studio/','canvas'],[englishRouteFor('/docs/studio/'),'canvas']
  ]);
  assert.equal(required.size,4,'Four separate bilingual practice guides are required');
  const mediaRoutes=routes.filter(page=>page.xml.includes('<image:image>')||page.xml.includes('<video:video>'));
  assert.ok(mediaRoutes.length>=25,'Images or videos missing from documentation routes');
  for(const page of routes){
    const route=new URL(page.url).pathname;
    const html=await readFile(join(staging,...route.split('/').filter(Boolean),'index.html'),'utf8');
    for(const archived of guideManifest.historicalUnreferencedMedia.paths)
      assert.ok(!html.includes('/'+archived),'Historical media referenced as current: '+route+' '+archived);
    const pageMain=html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1]??html;
    const structured=[...html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)]
      .flatMap(match=>{const payload=JSON.parse(match[1]);return Array.isArray(payload)?payload:payload['@graph']??[payload];})
      .filter(item=>item['@type']==='VideoObject');
    const entries=videos.filter(row=>row.page===page.url);
    const embedded=[...pageMain.matchAll(/<video\b/gi)];
    assert.equal(entries.length,embedded.length,'Sitemap video count does not match visible embeds: '+route);
    assert.equal(structured.length,entries.length,'Orphaned or missing VideoObject: '+route);
    if(required.has(route)){
      assert.ok(html.includes('data-practice-guide="'+required.get(route)+'"'),'Replacement practice guide missing: '+route);
      assert.equal(embedded.length,0,'Recording without verified publication date returned: '+route);
      required.delete(route);
    }
    for(const entry of entries){
      const content=/<video:content_loc>([^<]+)<\/video:content_loc>/.exec(entry.markup)?.[1];
      assert.match(content??'',/^https:\/\/p2lrn\.org\/assets\//);
      assert.match(entry.markup,/<video:thumbnail_loc>https:\/\/p2lrn\.org\/assets\//);
      assert.match(entry.markup,/<video:title>[^<]+<\/video:title>/);
      assert.match(entry.markup,/<video:description>[^<]+<\/video:description>/);
      const video=structured.find(item=>item.contentUrl===esc(content));
      assert.ok(video,'Missing matching VideoObject: '+route+' '+content);
      // A repository/mtime/build date is not a first publication date.
      assert.match(video.uploadDate??'',/^\d{4}-\d{2}-\d{2}(?:T.+)?$/,'Missing valid first publication date: '+route);
      assert.ok(Number.isFinite(Date.parse(video.uploadDate)),'Unparseable first publication date: '+route);
    }
  }
  assert.equal(required.size,0,'Practice guide routes missing from sitemap: '+[...required.keys()].join(', '));
  for(const [route,file] of [['/','index.html'],['/en/','en/index.html']]){
    const entry=routes.find(x=>x.url==='https://p2lrn.org'+route);
    assert.ok(entry,'Homepage missing from sitemap: '+route);
    assert.doesNotMatch(entry.xml,/<(?:video:video|image:image)>/,'Homepage advertised removed media: '+route);
    const html=await readFile(join(staging,file),'utf8');
    assert.doesNotMatch(html,/<(?:video|img|picture|iframe|svg)[\\s>]|VideoObject/i);
    assert.match(html,/class="home-route"/);
  }
  report.verified=true;
  report.summary={pages:build.indexable,videoEntries:build.videoEntries,
    imageEntries:build.imageEntries,distinctAssets:build.mediaAssets,mediaRoutes:mediaRoutes.length,
    googleVideoRichResults:{annotatedVideos:videos.length,missingVerifiedUploadDate:[]},
    indexationClaim:'Sitemap is eligible for crawling; Search Console indexation is unverified'};
  report.checks.push('Bilingual sitemap','Indexable landing pages','Image URLs',
    'Visible video ↔ sitemap ↔ structured data parity','Replacement guides on four routes',
    'Local assets exist and are nonempty','No stale redirect or noindex media URLs');
  console.log('P2LRN_MEDIA_SEO_VERIFIED='+JSON.stringify(report.summary));
}catch(error){
  report.errors.push(String(error?.stack||error));
  console.error('P2LRN_MEDIA_SEO_FAILED='+report.errors[0]);
  process.exitCode=1;
}finally{
  await writeFile(join(evidence,'media-indexing-report.json'),JSON.stringify(report,null,2)+'\n','utf8');
  await rm(staging,{recursive:true,force:true});
}
