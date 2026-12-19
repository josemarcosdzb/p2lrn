#!/usr/bin/env node
// Verify the lightweight homepage media, PNG fallback and bounded cache policy.
import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(fileURLToPath(new URL('../deploy/netlify/site/',import.meta.url)));
const imgs=['player','studio','games','questionnaires','docs'];
for(const lang of ['','en/']){
 const html=await readFile(join(root,lang,'index.html'),'utf8');
 assert.doesNotMatch(html,/data-hero-carousel-root|data-hero-slide/);
 assert.equal((html.match(/class="home-showcase"/g)||[]).length,1);
 assert.doesNotMatch(html,/<(?:video|img|picture|iframe|svg)[\s>]|VideoObject/i);
 assert.match(html,/class="home-route"/);
 const locale=lang?'en':'es';
 const links=lang?['/en/studio/','/en/demo/','/en/skills/#descargar','/en/offline-courses/']:['/studio/','/demo/','/skills/#descargar','/cursos-offline/'];
 for(const href of links)assert.ok(html.includes('href="'+href+'"'));
 assert.match(html,/p2lrn\.css\?v=typographic-course-path-20261219/);
 assert.equal((html.match(/class="home-text-panel"/g)||[]).length,2);
 console.log(locale+' media-free homepage, course path and entry routes verified');
}
let original=0,optimized=0;
for(const name of imgs){
 const base=join(root,'assets','hero');
 const [oldFile,newFile]=await Promise.all([stat(join(base,name+'.png')),stat(join(base,'optimized',name+'-20261106.webp'))]);
 const data=await readFile(join(base,'optimized',name+'-20261106.webp'));
 assert.equal(data.subarray(0,4).toString('ascii'),'RIFF');
 assert.equal(data.subarray(8,12).toString('ascii'),'WEBP');
 assert.ok(newFile.size>3000&&newFile.size<oldFile.size,'Bad WebP asset '+name);
 original+=oldFile.size;optimized+=newFile.size;
}
const headers=await readFile(join(root,'_headers'),'utf8');
for(const expected of [
 '/assets/hero/optimized/*\n  Cache-Control: public, max-age=31536000, immutable',
 '/p2lrn.css\n  Cache-Control: public, max-age=300, must-revalidate',
 '/p2lrn.js\n  Cache-Control: public, max-age=300, must-revalidate',
 '/en/p2lrn.js\n  Cache-Control: public, max-age=300, must-revalidate'
])assert.ok(headers.includes(expected),'Missing cache policy '+expected.slice(0,38));
console.log(JSON.stringify({ok:true,originalBytes:original,optimizedBytes:optimized,savedBytes:original-optimized,percentSaved:Number(((1-optimized/original)*100).toFixed(1))}));
