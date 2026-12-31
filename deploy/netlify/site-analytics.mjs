import {englishRouteFor,spanishRouteFor} from './site-routes.mjs';

// Track the public editorial website only. Never include contact forms, the
// Studio, Player, learning analytics UI, downloadable runtimes or their assets.
const PUBLIC_ROOTS=new Set(['/', '/crear-cursos-interactivos/', '/juegos-educativos-3d/', '/cursos-offline/', '/cursos/ingenieria-software-con-ia/', '/skills/', '/cookies/', '/privacidad/', '/terminos/', '/aviso-legal/', '/licencia/']);
export const SITE_ANALYTICS_SCRIPT='/assets/site-analytics/consent.js';
export const SITE_ANALYTICS_STYLE='/assets/site-analytics/consent.css';
export function isAnalyticsRoute(route){
  const es=route.startsWith('/en/')?spanishRouteFor(route):route;
  return PUBLIC_ROOTS.has(es)||/^\/docs\/(?:[a-z0-9-]+\/)*$/u.test(es);
}
// Only callers with actual authored, canonical route paths may add the tag.
export function renderSiteAnalytics(html, route){
  if(!isAnalyticsRoute(route))return html;
  if(!/^\/(?:[a-z0-9-]+\/)*$/u.test(route)||!/<\/head>/i.test(html)||html.includes(SITE_ANALYTICS_SCRIPT))
    throw new Error('Invalid or already instrumented public page: '+route);
  return html.replace(/<\/head>/i,
    '<link rel="stylesheet" href="'+SITE_ANALYTICS_STYLE+'">\n'+
    '<script src="'+SITE_ANALYTICS_SCRIPT+'" data-analytics-route="'+route+'" defer></script>\n</head>');
}
export const SITE_ANALYTICS_HEADER_ROUTES=new Set([...PUBLIC_ROOTS].flatMap(route=>{
  const en=englishRouteFor(route);
  return [route==='/'?route:route+'*',en==='/en/'?en:en+'*'];
}).concat(['/docs/*','/en/docs/*']));
const GA_SCRIPT='https://www.googletagmanager.com';
const GA_CONNECT=[GA_SCRIPT,'https://*.google-analytics.com','https://*.analytics.google.com'];
const GA_IMG=[GA_SCRIPT,'https://*.google-analytics.com'];
export function allowSiteAnalyticsHeaders(headers){
  let route='';const touched=new Set();
  const out=headers.split('\n').map(line=>{
    if(line.startsWith('/')){route=line.trim();return line;}
    if(!SITE_ANALYTICS_HEADER_ROUTES.has(route)||!/^\s+Content-Security-Policy:/.test(line))return line;
    if(touched.has(route))throw new Error('Duplicate public analytics policy: '+route);
    touched.add(route);
    let next=line;
    for(const [directive,hosts] of [['script-src',[GA_SCRIPT]],['connect-src',GA_CONNECT],['img-src',GA_IMG]]){
      const pattern=new RegExp('(^|[;:]\\s*)('+directive+') ([^;]+)');
      if(!pattern.test(next))throw new Error('Missing '+directive+' on '+route);
      next=next.replace(pattern,(_,prefix,name,values)=>{
        const allowed=values.split(/\s+/u);
        for(const host of hosts)if(!allowed.includes(host))allowed.push(host);
        return prefix+name+' '+allowed.join(' ');
      });
    }
    return next;
  }).join('\n');
  for(const path of SITE_ANALYTICS_HEADER_ROUTES)if(!touched.has(path))throw new Error('Missing public analytics CSP: '+path);
  return out;
}
