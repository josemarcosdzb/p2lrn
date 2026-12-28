// A one-time web-only delta over the *exact* previously published alpha.17
// tree. The baseline compiler and historical archive gate run first. Never
// regenerate or modify a versioned package, source snapshot, runtime or ZIP.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,readdir,mkdir,writeFile,stat} from 'node:fs/promises';
import {join,resolve,dirname} from 'node:path';
import {isAnalyticsRoute,allowSiteAnalyticsHeaders} from './site-analytics.mjs';

const output=resolve(process.argv[2]??'.netlify-cdn');
const manifest=JSON.parse(await readFile(process.argv[3]??new URL('./alpha17-ga4.json',import.meta.url),'utf8'));
const repo=resolve(import.meta.dirname,'../..');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const validHash=s=>typeof s==='string'&&/^[0-9a-f]{64}$/u.test(s);
assert.equal(manifest.schema,'https://p2lrn.org/schema/alpha17-website-delta/1');
assert.equal(manifest.publishedBase,'4ab49f806d407374ac8efd755b49a1f83b1655a5');
assert.equal(manifest.sourceBase,'5890e1f09c4ac3b0fa9e6876e0ffb78ea9d307a8');
const old=JSON.parse(await readFile(join(output,'deployment-verification.json'),'utf8'));
assert.equal(old.sourceBase,manifest.sourceBase);assert.equal(old.runtimeVersion,'0.5.0-alpha.17');
async function inventory(root){
  const files=[];
  async function visit(dir,prefix=''){
    for(const entry of await readdir(dir,{withFileTypes:true})){
      const p=prefix+entry.name,full=join(dir,entry.name);
      if(entry.isDirectory())await visit(full,p+'/');
      else if(entry.isFile())files.push([p,hash(await readFile(full))]);
      else throw new Error('Unapproved nonregular release path '+p);
    }
  }
  await visit(root);files.sort((a,b)=>Buffer.compare(Buffer.from(a[0]),Buffer.from(b[0])));
  return {files:files.length,sha256:hash(files.map(([p,h])=>p+'\0'+h+'\n').join(''))};
}
assert.deepEqual(await inventory(output),manifest.baselineTree,'Baseline must be byte-identical to approved editorial release');
const assets=new Set(['assets/site-analytics/consent.js','assets/site-analytics/consent.css']);
const entries=Object.entries(manifest.outputs);assert.equal(entries.length,140,'Unexpected website delta size');
let pages=0,added=0,replaced=0;
for(const [path,change] of entries){
  assert.ok(path.split('/').every(part=>part&&part!=='.'&&part!=='..'&&/^[\w.-]+$/u.test(part)),path);
  const route=path.endsWith('index.html')?'/'+path.replace(/index\.html$/u,''):null;
  const allowedHtml=route!==null&&isAnalyticsRoute(route);
  assert.ok(allowedHtml||path==='_headers'||path==='assets/activity-builder/builder.js'||assets.has(path),'Refusing non-web delta '+path);
  assert.ok(validHash(change.after));
  const full=join(output,...path.split('/'));let bytes;
  if(assets.has(path)){
    assert.equal(change.before,null);assert.equal(change.kind,'source');
    assert.equal(await stat(full).then(()=>true).catch(()=>false),false,'New asset was already present');
    bytes=await readFile(join(repo,'deploy/netlify/site',...path.split('/')));added++;
  }else{
    assert.ok(validHash(change.before));const prior=await readFile(full);assert.equal(hash(prior),change.before,'Baseline file changed: '+path);
    if(path==='_headers'){
      assert.equal(change.kind,'headers');bytes=Buffer.from(allowSiteAnalyticsHeaders(prior.toString('utf8')),'utf8');
    }else{
      assert.equal(change.kind,'patch');assert.ok(Number.isSafeInteger(change.offset)&&change.offset>=0&&Number.isSafeInteger(change.remove)&&change.remove>=0&&change.offset+change.remove<=prior.length);
      const insert=Buffer.from(change.insert,'base64');assert.equal(insert.toString('base64'),change.insert,'Invalid encoded delta');
      bytes=Buffer.concat([prior.subarray(0,change.offset),insert,prior.subarray(change.offset+change.remove)]);
      if(allowedHtml){assert.equal((bytes.toString('utf8').match(/data-analytics-route=/g)||[]).length,1);pages++;}
    }
    replaced++;
  }
  assert.equal(hash(bytes),change.after,'Output does not match tested candidate: '+path);
  await mkdir(dirname(full),{recursive:true});await writeFile(full,bytes);
}
assert.equal(pages,136);assert.equal(added,2);assert.equal(replaced,138);
const result=await inventory(output);assert.deepEqual(result,manifest.finalTree,'Unexpected changes outside the approved web delta');
console.log(JSON.stringify({websiteAnalytics:'GA4',publicDocuments:pages,added,replaced,...result}));
