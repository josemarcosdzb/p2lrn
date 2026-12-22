import { createHash } from 'node:crypto';
import { readFile, readdir, mkdir, writeFile, copyFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

const version = '0.5.0-alpha.17';
const sourceBase = '5890e1f09c4ac3b0fa9e6876e0ffb78ea9d307a8';
const origins = ['https://p2lrn.org', 'https://6b2a471cd1e2bd9e756049cd--p2lrn.netlify.app'];
const paths = /^(?:player|studio|analytics|toolkit)\/0\.5\.0-alpha\.(15|16)\/[\w.@~+/-]+$/u;
const digest = data => createHash('sha256').update(data).digest('hex');
const snapshot = JSON.parse(await readFile(new URL('./alpha17-history.json', import.meta.url), 'utf8'));
const root = resolve(process.argv[2] ?? '.netlify-cdn');
const baseline = JSON.parse(await readFile(join(root, 'deployment-verification.json'), 'utf8'));
if (baseline.runtimeVersion !== version || baseline.sourceBase !== sourceBase) {
  throw new Error('Build is not the validated alpha.17 source');
}
const byHash = new Map();
async function index(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) await index(path);
    else if (entry.isFile()) byHash.set(digest(await readFile(path)), path);
    else throw new Error('Unexpected nonregular release entry: ' + path);
  }
}
for (const part of ['player', 'studio', 'analytics', 'toolkit']) await index(join(root, part, version));

const versions = { 15: 0, 16: 0 }, seen = new Set(), sources = new Map();
for (const [path, sha, size] of snapshot.files) {
  const match = paths.exec(path);
  if (!match || path.split('/').some(p => !p || p === '.' || p === '..') || seen.has(path) ||
      !/^[0-9a-f]{64}$/u.test(sha) || !Number.isSafeInteger(size) || size < 0 || size > (64 << 20))
    throw new Error('Invalid archive manifest entry: ' + path);
  versions[match[1]]++;
  seen.add(path);
}
if (versions[15] !== 5395 || versions[16] !== 5395) throw new Error('Incomplete archive manifest');
const headerPath = join(root, '_headers');
const original = await readFile(headerPath, 'utf8');
const headers = snapshot.headers.match(/^\/[^\r\n]+(?:\n[ \t][^\r\n]*)+/gmu) ?? [];
if (headers.length !== 26) throw new Error('Incomplete archive headers');
for (const block of headers) {
  const route = block.split('\n')[0];
  if (!/^\/(?:player|studio|analytics|toolkit)\/0\.5\.0-alpha\.(15|16)\//u.test(route) ||
      original.split('\n').includes(route)) throw new Error('Invalid or overlapping legacy rule: ' + route);
}

let reused = 0, downloaded = 0;
async function restore([path, sha, size]) {
  const target = join(root, ...path.split('/'));
  if (!sources.has(sha)) {
    const source = byHash.get(sha);
    if (source) sources.set(sha, Promise.resolve(source));
    else sources.set(sha, (async () => {
      const route = path.split('/').map(encodeURIComponent).join('/');
      let data;
      for (const origin of origins) {
        try {
          const response = await fetch(origin + '/' + route, {
            redirect: 'error', signal: AbortSignal.timeout(20000),
          });
          if (!response.ok) continue;
          const bytes = Buffer.from(await response.arrayBuffer());
          if (bytes.length !== size || digest(bytes) !== sha) continue;
          data = bytes;
          break;
        } catch { /* Try the other verified upstream for these pinned bytes. */ }
      }
      if (!data) throw new Error('Verified historic bytes unavailable: ' + path);
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, data, { flag: 'wx' });
      downloaded++;
      return target;
    })());
  }
  const source = await sources.get(sha);
  if (target !== source) {
    await mkdir(dirname(target), { recursive: true });
    await copyFile(source, target, 1); // COPYFILE_EXCL
    reused++;
  }
}
let cursor = 0;
await Promise.all(Array.from({ length: 10 }, async () => {
  while (cursor < snapshot.files.length) await restore(snapshot.files[cursor++]);
}));
await writeFile(headerPath, original.trimEnd() + '\n\n' + snapshot.headers.trimEnd() + '\n');
console.log(JSON.stringify({ retained: seen.size, reused, downloaded, archiveHeaderRules: headers.length }));
// The upstream TAR includes filesystem timestamps. Use the already reviewed
// corresponding-source archive, with the loose manifest checked by the full tree gate.
const archive = Buffer.from(snapshot.approvedNativeSourceArchive, 'base64');
const launcherManifest = join(root, 'downloads', 'p2lrn-offline-launcher.json');
const launcher = JSON.parse(await readFile(launcherManifest, 'utf8'));
launcher.correspondingSource.archiveBytes = archive.length;
launcher.correspondingSource.archiveSha256 = 'sha256:' + digest(archive);
await writeFile(join(root, 'downloads', 'p2lrn-offline-launcher-source.tar.gz'), archive);
await writeFile(launcherManifest, JSON.stringify(launcher, null, 2) + '\n');
const output = [];
async function collect(dir, prefix = '') {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const relative = prefix + entry.name;
    const target = join(dir, entry.name);
    if (entry.isDirectory()) await collect(target, relative + '/');
    else if (entry.isFile()) output.push([relative, digest(await readFile(target))]);
    else throw new Error('Unexpected nonregular release entry: ' + relative);
  }
}
await collect(root);
// Keep the full original tree gate and, separately, pin every editorial output.
if (process.argv[3]) {
  const { outputs } = JSON.parse(await readFile(process.argv[3], 'utf8'));
  const published = new Map(output);
  const original = new Map(published);
  let added = 0, replaced = 0;
  for (const [path, [before, after]] of Object.entries(outputs)) {
    if (!/^(?:(?:[\w.-]+\/)*index\.html|assets\/(?:[\w.-]+\/)*[\w.-]+\.webp|(?:en\/)?search-index\.json|sitemap\.xml)$/u.test(path) ||
        path.split('/').some(part => part === '.' || part === '..') ||
        !/^[0-9a-f]{64}$/u.test(after) || published.get(path) !== after) {
      throw new Error('Unapproved editorial output: ' + path);
    }
    if (before === null) {
      if (!path.endsWith('.webp')) throw new Error('Unexpected non-image addition: ' + path);
      original.delete(path);
      added++;
    } else {
      if (!/^[0-9a-f]{64}$/u.test(before) || before === after || path.endsWith('.webp')) {
        throw new Error('Unexpected editorial replacement: ' + path);
      }
      original.set(path, before);
      replaced++;
    }
  }
  if (added !== 73 || replaced !== 53 || output.length !== snapshot.validatedTree.files + added) {
    throw new Error('Editorial inventory differs from the audited scope');
  }
  output.splice(0, output.length, ...original);
  console.log(JSON.stringify({ editorialFilesAdded: added, editorialFilesReplaced: replaced }));
}
output.sort((a, b) => Buffer.compare(Buffer.from(a[0]), Buffer.from(b[0])));
const identity = digest(output.map(([path, hash]) => path + '\0' + hash + '\n').join(''));
if (output.length !== snapshot.validatedTree.files || identity !== snapshot.validatedTree.sha256) {
  throw new Error('Complete publication differs from the prevalidated alpha.17 tree: ' + identity);
}
console.log(JSON.stringify({ completeReleaseFiles: output.length, identity }));
