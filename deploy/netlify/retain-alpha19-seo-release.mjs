// One-time editorial release: retain the already-published alpha.19 runtime
// and native launcher. No runtime, package or executable update is authorized.
// This helper is called only by the exact SEO release marker in netlify.toml.
import {createHash} from 'node:crypto';
import {readFile, writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import assert from 'node:assert/strict';

const output = resolve('.netlify-cdn');
const previous = 'https://6b36388ff39423a6b27a50bd--p2lrn.netlify.app';
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const parityPath=join(output,'distribution-parity.json');
assert.equal(sha256(await readFile(parityPath)), '23deb616ed87a088f7e47f391a5a7347ac6220f1c816bac0203a72a648f02bec', 'Published alpha.19 runtime bytes must remain immutable');

const pins = new Map([
  ['downloads/p2lrn-offline-launcher.json', [871,'1b3a5beef7b8f938f1400a64086e6ccd0d1dab78df7625adf905b11152fb7ef1']],
  ['downloads/p2lrn-offline-launcher-windows-amd64.exe', [6566912,'515642e74f54db7507718729d65f915995e5e740a78376cf5cd6c693e06648c1']],
  ['downloads/p2lrn-offline-launcher-source.tar.gz', [20868,'97b6f8e8aac744e0814954f94155db22e2e3cbd5741de05cfe708b1534a47672']],
  ['downloads/source/SOURCE-MANIFEST.json', [1836,'0a9f273aaf07201d1e04f0d6fbdf3e2b0779ded02f07d083c55445ae00e9d65e']],
]);
const verified = new Map(await Promise.all([...pins].map(async ([path,[length,digest]])=>{
  const response=await fetch(previous+'/'+path,{redirect:'error',signal:AbortSignal.timeout(90000)});
  assert.ok(response.ok, 'Pinned download failed: '+path+' '+response.status);
  const bytes=Buffer.from(await response.arrayBuffer());
  assert.equal(bytes.length,length,'Pinned download size mismatch: '+path);
  assert.equal(sha256(bytes),digest,'Pinned download hash mismatch: '+path);
  return [path,bytes];
})));
const manifest=JSON.parse(verified.get('downloads/p2lrn-offline-launcher.json'));
const source=JSON.parse(verified.get('downloads/source/SOURCE-MANIFEST.json'));
assert.equal(source.version,'0.5.0-alpha.19');
assert.equal(manifest.filename,'p2lrn-offline-launcher-windows-amd64.exe');
assert.equal(manifest.sha256,'sha256:'+pins.get('downloads/'+manifest.filename)[1]);
assert.equal(manifest.bytes,pins.get('downloads/'+manifest.filename)[0]);
assert.equal(manifest.correspondingSource.archive,'/downloads/p2lrn-offline-launcher-source.tar.gz');
assert.equal(manifest.correspondingSource.archiveBytes,pins.get('downloads/p2lrn-offline-launcher-source.tar.gz')[0]);
assert.equal(manifest.correspondingSource.archiveSha256,'sha256:'+pins.get('downloads/p2lrn-offline-launcher-source.tar.gz')[1]);
assert.equal(manifest.correspondingSource.manifest,'/downloads/source/SOURCE-MANIFEST.json');
assert.equal(source.files.length,8);
// Prove the rebuilt source itself matches the pinned corresponding source.
for (const f of source.files){
  assert.match(f.path,/^(?:[\w.-]+\/)*[\w.-]+$/);
  assert.ok(!f.path.split('/').some(p=>p==='.'||p==='..'));
  const bytes=await readFile(join(output,'downloads/source',f.path));
  assert.equal(bytes.length,f.bytes,f.path);
  assert.equal('sha256:'+sha256(bytes),f.sha256,f.path);
}
const deploymentPath=join(output,'deployment-verification.json');
const deployment=JSON.parse(await readFile(deploymentPath));
assert.equal(deployment.runtimeVersion,'0.5.0-alpha.19');
// The build runs without commit env variables so the immutable runtime
// manifests remain byte-identical. Record the real new editorial SHA here.
const sourceRef=process.env.COMMIT_REF;
if(sourceRef!==undefined){assert.match(sourceRef,/^[0-9a-f]{40}$/);deployment.sourceBase=sourceRef;}
else if(process.env.NETLIFY==='true') throw new Error('Production commit SHA missing');
for(const [path,bytes] of verified){
  const dest=join(output,path); await writeFile(dest,bytes);
  assert.equal(sha256(await readFile(dest)),pins.get(path)[1]);
}
await writeFile(deploymentPath,JSON.stringify(deployment,null,2)+'\n');
console.log('P2LRN_ALPHA19_SEO_RELEASE: immutable distribution and previous native launcher preserved; 8 source files verified.');
