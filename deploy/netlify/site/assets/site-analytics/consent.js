/* Measurement for the public website only. No analytics until affirmative consent. */
(()=>{'use strict';
  const ID='G-K8R3XRWJ85';
  const preference='p2lrn-web-analytics-v1';
  const duration=180*24*60*60*1000;
  const route=document.currentScript?.dataset.analyticsRoute;
  if(location.origin!=='https://p2lrn.org'||window.top!==window||!/^\/(?:[a-z0-9-]+\/)*$/u.test(route??''))return;
  // Match exactly the authored route (or its explicit index.html form). Never
  // forward URLs, search parameters, hashes, document titles or form values.
  if(location.pathname!==route&&location.pathname!==route+'index.html')return;
  const en=document.documentElement.lang==='en';
  const copy=en?{
    title:'Optional usage statistics',text:'Help improve P2LRN with Google Analytics. Optional statistics measure public pages and selected actions. No advertising. Rejecting does not limit any feature.',
    accept:'Accept analytics',reject:'Reject analytics',more:'Privacy and cookies',settings:'Analytics preference',on:'Analytics accepted.',off:'Analytics rejected.',unset:'Analytics has not been enabled.'
  }:{
    title:'Estadísticas de uso opcionales',text:'Ayuda a mejorar P2LRN con Google Analytics. Las estadísticas opcionales miden páginas públicas y algunas acciones. Sin publicidad. Rechazar no limita ninguna función.',
    accept:'Aceptar analítica',reject:'Rechazar analítica',more:'Privacidad y cookies',settings:'Preferencia de analítica',on:'Analítica aceptada.',off:'Analítica rechazada.',unset:'Analítica no activada.'
  };
  const courseRoutes=new Set(['/cursos/ingenieria-software-con-ia/','/en/courses/ai-software-engineering/']);
  const coursePackage='/examples/showcase/ingenieria-software-ia-autonomo.p2lrn';
  const disabled='ga-disable-'+ID;
  const consent=(granted)=>({analytics_storage:granted?'granted':'denied',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'});
  const url=location.origin+route;
  function readPreference(){
    try{const item=JSON.parse(localStorage.getItem(preference));
      return item&&['accepted','rejected'].includes(item.choice)&&Number.isFinite(item.at)&&item.at<=Date.now()&&Date.now()-item.at<duration?item.choice:null;
    }catch{return null;}
  }
  function savePreference(choice){try{localStorage.setItem(preference,JSON.stringify({choice,at:Date.now()}));}catch{/* consent remains valid for this document only */}}
  let state=readPreference(),tag=null,configured=false,viewSent=false;
  window[disabled]=true;
  function queue(){(window.dataLayer??=[]).push(arguments);}
  function referrer(){try{const u=new URL(document.referrer);return ['https:','http:'].includes(u.protocol)?u.origin+'/':'';}catch{return '';}}
  const pageFields=Object.freeze({page_location:url,page_referrer:referrer(),page_title:route});
  // The actual Google library can read the address bar and referrer itself,
  // even when page_location is explicitly supplied. Fail closed on URLs or
  // referrers which may include user-supplied values; never rewrite navigation.
  function safeToMeasure(){
    if(location.search||location.hash)return false;
    if(location.pathname!==route&&location.pathname!==route+'index.html')return false;
    if(!document.referrer)return true;
    try{const u=new URL(document.referrer);
      if(u.search||u.hash||!['https:','http:'].includes(u.protocol))return false;
      if(u.origin!==location.origin)return u.pathname==='/';
      return /^\/(?:[a-z0-9-]+\/)*$/u.test(u.pathname);
    }catch{return false;}
  }
  function send(name){if(state!=='accepted'||!safeToMeasure()||!configured||window[disabled])return;
    queue('event',name,{...pageFields,send_to:ID});
  }
  function start(){
    if(state!=='accepted'||!safeToMeasure())return;
    window[disabled]=false;
    if(!configured){
      configured=true;
      queue('consent','default',consent(false));
      queue('consent','update',consent(true));
      queue('js',new Date());
      queue('set',pageFields);
      queue('set','ads_data_redaction',true);
      queue('config',ID,{...pageFields,send_page_view:false,allow_google_signals:false,allow_ad_personalization_signals:false,cookie_expires:duration/1000,cookie_update:false});
      tag=document.createElement('script');
      tag.async=true;tag.referrerPolicy='origin';tag.src='https://www.googletagmanager.com/gtag/js?id='+encodeURIComponent(ID);
      tag.onerror=()=>{ /* no retries, analytics never blocks the website */ };
      document.head.append(tag);
    }else queue('consent','update',consent(true));
    if(!viewSent){viewSent=true;send('page_view');}
  }
  function clearCookies(){
    try{for(const cookie of ['_ga','_ga_'+ID.slice(2)])for(const domain of ['', '; Domain=p2lrn.org', '; Domain=.p2lrn.org'])
      document.cookie=cookie+'=; Max-Age=0; Path=/; Secure; SameSite=Lax'+domain;}catch{/* storage can be disabled by the browser */}
  }
  function stop(){
    window[disabled]=true;
    if(configured)queue('consent','update',consent(false));
    // Do not reload or discard any working draft. No future analytics events.
    if(tag&&!tag.isConnected)tag=null;
    clearCookies();
  }
  const create=(name,text)=>{const el=document.createElement(name);if(text)el.textContent=text;return el;};
  const banner=create('aside');banner.className='p2lrn-analytics-consent';banner.setAttribute('aria-label',copy.title);
  const title=create('p',copy.title);title.className='p2lrn-analytics-consent-title';
  const description=create('p',copy.text);
  const controls=create('div');controls.className='p2lrn-analytics-consent-actions';
  const link=create('a',copy.more);link.href=en?'/en/cookies/#configuracion':'/cookies/#configuracion';
  const makeButton=(label,choice)=>{const button=create('button',label);button.type='button';button.addEventListener('click',()=>choose(choice));return button;};
  controls.append(makeButton(copy.reject,'rejected'),makeButton(copy.accept,'accepted'),link);
  banner.append(title,description,controls);banner.hidden=true;
  const anchor=document.querySelector('[data-analytics-settings]');
  let status=null;
  if(anchor){
    const group=create('div');group.className='p2lrn-analytics-settings';group.setAttribute('role','group');group.setAttribute('aria-label',copy.settings);
    status=create('p');status.setAttribute('role','status');
    group.append(status,makeButton(copy.reject,'rejected'),makeButton(copy.accept,'accepted'));anchor.append(group);
  }
  function refresh(){banner.hidden=state!==null||Boolean(anchor);if(status)status.textContent=state==='accepted'?copy.on:state==='rejected'?copy.off:copy.unset;}
  function choose(choice){
    const hadBannerFocus=banner.contains(document.activeElement);
    state=choice;savePreference(choice);if(choice==='accepted')start();else stop();refresh();
    if(hadBannerFocus&&banner.hidden&&main){
      if(!main.hasAttribute('tabindex'))main.tabIndex=-1;
      main.focus({preventScroll:true});
    }
  }
  // Non-modal and in the document flow. No focus stealing, no obstruction.
  const main=document.querySelector('main');if(main)main.before(banner);else document.body.prepend(banner);
  refresh();if(state==='accepted')start();else stop();
  window.addEventListener('storage',event=>{if(event.key!==preference&&event.key!==null)return;const next=readPreference();if(next===state)return;state=next;if(next==='accepted')start();else stop();refresh();});
  for(const name of ['hashchange','popstate'])window.addEventListener(name,()=>{
    if(!safeToMeasure())window[disabled]=true;else if(state==='accepted')start();
  },{capture:true});
  window.addEventListener('pageshow',()=>{const next=readPreference();if(next!==state){state=next;if(next==='accepted')start();else stop();refresh();}});
  // Deliberate fixed vocabulary. No click target text, filename, course ID,
  // response, URL parameter, grade or user-provided content is included.
  document.addEventListener('click',event=>{
    const link=event.target instanceof Element?event.target.closest('a[href]'):null;
    if(!link||!event.isTrusted)return;
    let target;try{target=new URL(link.href);}catch{return;}
    if(target.origin!==location.origin)return;
    const path=target.pathname.replace(/^\/en(?=\/)/,'');
    if(path==='/studio/')send('studio_open_click');
    if(path==='/demo/')send('viewer_open_click');
    // Count only an explicit download of the authored, public course package.
    // No target URL, filename, free-form fields or synthetic events are sent.
    if(courseRoutes.has(route)&&link.hasAttribute('download')&&target.pathname===coursePackage&&!target.search&&!target.hash)
      send('course_download_click');
  },{capture:true});
  for(const [event,name] of [['p2lrn:website-activity-generated','activity_generated'],['p2lrn:website-activity-download','activity_download_started']])
    window.addEventListener(event,()=>send(name));
})();
