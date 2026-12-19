import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {canonicalRoute} from '../site-routes.mjs';
import {renderPinnedPlayerSnippet} from '../player-cdn-snippet.mjs';

const url='https://p2lrn.org/player/0.5.0-alpha.15/dist/p2lrn.js';
const integrity='sha384-'+Buffer.alloc(48,7).toString('base64');
const authoredPages=[
  '/','/en/',
  '/docs/cdn/','/en/docs/cdn/',
  '/docs/cdn/analytics/','/en/docs/cdn/analytics/',
  '/docs/desarrolladores/primeros-pasos/','/en/docs/desarrolladores/primeros-pasos/',
];

test('CDN snippets in both homepages and all six docs receive paired versioned URL and SRI',async()=>{
  for(const source of authoredPages){
    const file=source.slice(1)+'index.html';
    const html=await readFile(new URL('../site/'+file,import.meta.url),'utf8');
    const pageRelative=canonicalRoute(source).slice(1)+'index.html';
    const rendered=renderPinnedPlayerSnippet(html,{pageRelative,url,integrity});
    assert.ok(!rendered.includes('__P2LRN_PINNED_PLAYER_'),file);
    assert.ok(rendered.includes('&lt;script src="'+url+'" integrity="'+integrity+
      '" crossorigin="anonymous" referrerpolicy="no-referrer"&gt;&lt;/script&gt;'),file);
  }
});

test('missing, unpaired and duplicated placeholders fail closed; unrelated pages remain unchanged',()=>{
  const text='ordinary page';
  assert.equal(renderPinnedPlayerSnippet(text,{pageRelative:'docs/cli/index.html',url,integrity}),text);
  const pageRelative='en/docs/developers/quickstart/index.html';
  for(const invalid of [text,'__P2LRN_PINNED_PLAYER_URL__','__P2LRN_PINNED_PLAYER_URL__ __P2LRN_PINNED_PLAYER_SRI__ __P2LRN_PINNED_PLAYER_URL__'])
    assert.throws(()=>renderPinnedPlayerSnippet(invalid,{pageRelative,url,integrity}),/unpaired Player CDN/);
});
