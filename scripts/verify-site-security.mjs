import {readFileSync,readdirSync} from 'node:fs';
import {join,resolve,relative} from 'node:path';
import assert from 'node:assert/strict';
const root=resolve(import.meta.dirname,'..');
const site=join(root,'deploy','netlify','site');
const headers=readFileSync(join(site,'_headers'),'utf8');
for(const d of ['X-Content-Type-Options: nosniff','Referrer-Policy:','Permissions-Policy:','X-Frame-Options:','Content-Security-Policy:',"object-src 'none'","base-uri 'none'",'frame-ancestors'])assert.ok(headers.includes(d),'Missing: '+d);
assert.ok(headers.includes('/player/')===false,'Runtime headers must not inherit restrictive iframe policy');
assert.ok(headers.includes('/docs/*')&&headers.includes('/studio/*')&&headers.includes('/demo/*')&&headers.includes('/analytics/*'),'Missing protected web sections');
const sections=headers.replaceAll('\r\n','\n').split('\n');
function parseHeaderRules(lines){
  return lines.flatMap((line,index)=>{
    if(!line.startsWith('/'))return [];
    const end=lines.findIndex((entry,pos)=>pos>index&&entry.startsWith('/'));
    const pattern='^'+line.split('*').map(part=>part.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('.*')+'$';
    return [[new RegExp(pattern,'u'),lines.slice(index+1,end<0?undefined:end)]];
  });
}
const routeRules=parseHeaderRules(sections);
function verifyCanonicalHeaders(canonical,rules){
  const {origin,pathname}=new URL(canonical);
  assert.equal(origin,'https://p2lrn.org','Unexpected canonical origin: '+canonical);
  const covered=rules.some(([route,policy])=>route.test(pathname)
    &&policy.some(line=>line.startsWith('  Content-Security-Policy: '))
    &&policy.includes('  X-Frame-Options: SAMEORIGIN')
    &&policy.includes('  Cross-Origin-Opener-Policy: same-origin'));
  assert.ok(covered,'Missing security headers for canonical URL: '+pathname);
  return pathname;
}
// Netlify headers require explicit route coverage: never rely on a catch-all
// page CSP because executable Player iframes need their separate policies.
for(const route of ["/skills/*","/crear-cursos-interactivos/*","/cursos-offline/*","/juegos-educativos-3d/*","/en/","/en/docs/*","/en/analytics/*","/en/skills/*","/en/crear-cursos-interactivos/*","/en/cursos-offline/*","/en/juegos-educativos-3d/*","/en/aviso-legal/*","/en/cookies/*","/en/licencia/*","/en/privacidad/*","/en/terminos/*","/en/contacto/*","/en/contact/*","/en/create-interactive-courses/*","/en/offline-courses/*","/en/3d-educational-games/*","/cursos/ingenieria-software-con-ia/*","/en/courses/ai-software-engineering/*"]){
  assert.ok(headers.split(/\r?\n/u).includes(route),'Missing protected HTML route '+route);
}

const cspForRoute=(route)=>{
  const pos=sections.findIndex(line=>line===route);
  assert.ok(pos>=0,'Missing route '+route);
  const end=sections.findIndex((line,index)=>index>pos&&line.startsWith('/'));
  const policy=sections.slice(pos+1,end<0?undefined:end).find(line=>line.startsWith('  Content-Security-Policy: '));
  assert.ok(policy,'Missing policy for '+route);
  return policy;
};
for(const route of ["/skills/*","/crear-cursos-interactivos/*","/cursos-offline/*","/juegos-educativos-3d/*","/en/","/en/docs/*","/en/analytics/*","/en/skills/*","/en/crear-cursos-interactivos/*","/en/cursos-offline/*","/en/juegos-educativos-3d/*","/en/aviso-legal/*","/en/cookies/*","/en/licencia/*","/en/privacidad/*","/en/terminos/*","/en/contacto/*","/en/contact/*","/en/create-interactive-courses/*","/en/offline-courses/*","/en/3d-educational-games/*","/cursos/ingenieria-software-con-ia/*","/en/courses/ai-software-engineering/*"]){
  const policy=cspForRoute(route);
  assert.match(policy,/frame-ancestors 'self'/u,'Missing frame-ancestors '+route);
  assert.ok(!policy.includes("script-src 'unsafe-eval'"),'Executable CSP not allowed on information page: '+route);
  const connect=/connect-src ([^;]+)/u.exec(policy)?.[1]??'';
  if(route.includes('contact')){
    assert.equal(connect,"'self' https://yurtnmtesugykrqtujdx.supabase.co https://challenges.cloudflare.com");
    assert.doesNotMatch(policy,/script-src [^;]*(?:'unsafe-eval'|'wasm-unsafe-eval')/u,'Contact must never allow script evaluation');
    assert.doesNotMatch(policy,/(?:^|\s)https:(?:\s|;|$)/u,'Contact CSP must not allow arbitrary HTTPS origins');
  }
  else assert.equal(connect,"'self'");
}
for(const route of ['/studio/*','/demo/*']){
  const policy=cspForRoute(route);
  const connect=/connect-src ([^;]+)/u.exec(policy)?.[1]??'';
  assert.match(connect,/(?:^|\s)blob:(?:\s|$)/u,route+' must allow verified local Blob packages');
  assert.ok(!policy.includes("script-src 'unsafe-inline'"),'Authoring script CSP must remain strict');
}
for(const route of ['/','/contacto/*','/docs/*','/analytics/*']){
  const connect=/connect-src ([^;]+)/u.exec(cspForRoute(route))?.[1]??'';
  assert.ok(!connect.includes('blob:'),'Do not widen Blob connections beyond authoring/player: '+route);
}
const scripts=headers.split('script-src ')[1]?.split(';',1)[0]??'';
assert.ok(scripts.includes("'self'")&&!scripts.includes("'unsafe-inline'")&&!scripts.includes("'unsafe-eval'"),'Script CSP permits unsafe JS');
for(const [page,marker] of [['studio/index.html','data-studio-status'],['demo/index.html','data-viewer-status'],['analytics/index.html','p2lrn-analytics']]){
  const html=readFileSync(join(site,...page.split('/')),'utf8');
  assert.ok(html.includes('data-functional-status'),'Functional status marker missing from '+page);
  assert.ok(html.includes(marker),'Application status element missing from '+page);
}
let pages=0;
const canonicalPages=new Set();
function scan(dir){
  for(const e of readdirSync(dir,{withFileTypes:true})){
    const f=join(dir,e.name);
    if(e.isDirectory()){scan(f);continue}
    if(!e.name.endsWith('.html'))continue;
    pages++;
    const h=readFileSync(f,'utf8');
    // Translated URLs may be different from their source directory (e.g.
    // en/licencia → en/license). Check the public canonical, not that directory.
    const canonical=/<link\b[^>]*\brel=["']canonical["'][^>]*\bhref=["']([^"']+)["'][^>]*>/iu.exec(h)?.[1];
    if(canonical)canonicalPages.add(verifyCanonicalHeaders(canonical,routeRules));
    for(const m of h.matchAll(/<script\b([^>]*)>/gi)){
      if(/\bsrc\s*=/i.test(m[1]))continue;
      // application/ld+json is inert structured data, never executable JS.
      // Validate allowed public URLs and schema identity instead of widening script-src.
      assert.match(m[1],/^\s*type=["']application\/ld\+json["']\s*$/i,'Forbidden inline script: '+f);
      const rel=relative(site,f).replaceAll('\\','/');
      const allow=new Map([
        ['index.html',{kind:'root',type:'WebSite',name:'P2LRN',url:'https://p2lrn.org/'}],
        ['en/index.html',{kind:'root',type:'WebSite',name:'P2LRN',url:'https://p2lrn.org/en/'}],
        ['studio/index.html',{kind:'studio',type:'WebApplication',name:'P2LRN Studio',url:'https://p2lrn.org/studio/'}],
        ['en/studio/index.html',{kind:'studio',type:'WebApplication',name:'P2LRN Studio',url:'https://p2lrn.org/en/studio/'}],
        ['analytics/index.html',{kind:'analytics',type:'WebApplication',name:'P2LRN Analytics',url:'https://p2lrn.org/analytics/'}],
        ['en/analytics/index.html',{kind:'analytics',type:'WebApplication',name:'P2LRN Analytics',url:'https://p2lrn.org/en/analytics/'}],
        ['docs/analytics/index.html',{kind:'article',type:'TechArticle',headline:'P2LRN Analytics:',url:'https://p2lrn.org/docs/analytics/'}],
        ['en/docs/analytics/index.html',{kind:'article',type:'TechArticle',headline:'P2LRN Analytics:',url:'https://p2lrn.org/en/docs/analytics/'}],
        ['skills/index.html',{kind:'skills',type:'CollectionPage',name:'Descargar Skills P2LRN para asistentes de IA',url:'https://p2lrn.org/skills/'}],
        ['en/skills/index.html',{kind:'skills',type:'CollectionPage',name:'Download P2LRN Skills for AI Assistants',url:'https://p2lrn.org/en/skills/'}],
        ...['cursos/ingenieria-software-con-ia/index.html','en/cursos/ingenieria-software-con-ia/index.html'].map(path=>[path,{kind:'course',type:'Course',name:path.startsWith('en/')?'Software engineering with AI (Spanish-language course)':'Ingeniería de software con IA',url:'https://p2lrn.org/cursos/ingenieria-software-con-ia/'}])
      ]);
      assert.ok(allow.has(rel),'JSON-LD outside approved public pages: '+rel);
      const trailing=h.slice(m.index+m[0].length);
      const close=trailing.toLowerCase().indexOf('</script>');
      assert.ok(close>=0,'Unclosed JSON-LD: '+rel);
      const text=trailing.slice(0,close);
      assert.ok(!text.includes('<'),'JSON-LD must not embed markup: '+rel);
      let schema;
      try{schema=JSON.parse(text)}catch{assert.fail('Invalid JSON-LD: '+rel)}
      const expected=allow.get(rel);
      assert.equal(schema['@context'],'https://schema.org');
      assert.equal(schema['@type'],expected.type);
      if(expected.name)assert.equal(schema.name,expected.name);
      if(expected.headline)assert.ok(schema.headline?.startsWith(expected.headline),'Unrelated article schema on '+rel);
      assert.equal(schema.url,expected.url);
      if(expected.kind==='studio'){
        assert.equal(schema.applicationCategory,'EducationalApplication');
        assert.equal(schema.operatingSystem,'Web');
        assert.equal(schema.inLanguage,rel.startsWith('en/')?'en':'es');
        assert.ok(!('aggregateRating' in schema)&&!('review' in schema)&&!('offers' in schema),'Do not invent prices or reviews');
      }
      const validKeys=expected.kind==='root'
        ? ['@context','@type','@id','name','alternateName','url','inLanguage','description']
        : expected.kind==='studio'
          ? ['@context','@type','name','url','applicationCategory','operatingSystem','inLanguage','description']
        : expected.kind==='analytics'
          ? ['@context','@type','name','url','applicationCategory','operatingSystem','inLanguage','description']
          : expected.kind==='article'
            ? ['@context','@type','headline','description','url','inLanguage','about']
            : expected.kind==='course'
              ? ['@context','@type','@id','name','description','url','inLanguage','provider','isAccessibleForFree','timeRequired','coursePrerequisites','hasCourseInstance','offers']
              : ['@context','@type','name','description','url','inLanguage','isPartOf','mainEntity'];
      assert.ok(Object.keys(schema).every(key=>validKeys.includes(key)),'Unrecognized schema field: '+rel);
      if(expected.kind==='course'){
        assert.equal(schema['@id'],expected.url+'#course');
        assert.equal(schema.inLanguage,'es','English landing must not claim English course material');
        assert.equal(schema.isAccessibleForFree,true);assert.equal(schema.timeRequired,'PT16H');
        assert.deepEqual(schema.provider,{'@type':'Organization',name:'P2LRN',url:'https://p2lrn.org/'});
        assert.deepEqual(schema.hasCourseInstance,{'@type':'CourseInstance',courseMode:'online',courseWorkload:'PT16H',inLanguage:'es'});
        assert.deepEqual(schema.offers,{'@type':'Offer',price:'0',priceCurrency:'EUR',url:expected.url});
      }
      if(expected.kind==='skills'){
        assert.equal(schema.mainEntity?.['@type'],'ItemList');
        const links=schema.mainEntity?.itemListElement;
        const expectedFiles=['p2lrn-chatgpt-plugin.zip','p2lrn-codex-skill.zip','p2lrn-claude-skill.zip','p2lrn-gemini-skill.zip','p2lrn-grok-skill.zip'];
        assert.ok(Array.isArray(links)&&links.length===expectedFiles.length,'Skill JSON-LD must list all five downloadable Skills');
        for(let i=0;i<expectedFiles.length;i++){
          assert.equal(links[i].position,i+1);
          assert.equal(links[i].url,'https://p2lrn.org/downloads/skills/'+expectedFiles[i]);
          assert.equal(links[i]['@type'],'ListItem');
        }
      }
    }
    // Neither homepage may embed media or advertise a removed recording.
    const page=relative(site,f).replaceAll('\\','/');
    if(page==='index.html'||page==='en/index.html'){
      const main=/<main\b[^>]*>[\s\S]*?<\/main>/i.exec(h)?.[0]??'';
      assert.ok(main,'Missing homepage main content: '+page);
      assert.doesNotMatch(main,/<(?:video|img|picture|iframe|svg)\b/i,'Unexpected embedded homepage media: '+page);
      assert.doesNotMatch(h,/VideoObject/i,'Stale homepage video schema: '+page);
    }
    // Preserve the prohibition of all inline event handlers.
    assert.ok(!/\son(?:load|error|click|submit|change|input)\s*=/i.test(h),'Inline handler: '+f);
  }
}
scan(site);assert.ok(pages>=30&&canonicalPages.size>=10,'Unexpected HTML coverage');
console.log('Website CSP and '+pages+' HTML pages verified ('+canonicalPages.size+' canonical routes)');
if(process.argv[2]){
  const output=resolve(process.argv[2]);
  const builtRules=parseHeaderRules(readFileSync(join(output,'_headers'),'utf8').split(/\r?\n/u));
  const sitemap=readFileSync(join(output,'sitemap.xml'),'utf8');
  const urls=[...sitemap.matchAll(/<loc>([^<]+)<\/loc>/gu)];
  assert.ok(urls.length>=30,'Unexpected built sitemap coverage');
  for(const [,canonical] of urls)verifyCanonicalHeaders(canonical,builtRules);
  console.log('Built CSP and '+urls.length+' sitemap routes verified');
}
