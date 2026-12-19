import {INTERACTIVE_VIDEO_SOURCE_ROLE, INTERACTIVE_VIDEO_IMAGE_ROLE, MAX_VIDEO_BYTES, MAX_VIDEO_IMAGE_BYTES, interactiveVideoAsset, markerQuestionnaire, pendingVideoCue, cueTime} from '../interactive-video-core.js';
import {renderQuestionnaire} from '../questionnaire-runtime.js';
import {scoreQuestionnaire} from '../questionnaire-core.js';
import {dispatchRuntimeEvent} from '../runtime-events.js';

const STATE='p2lrn-interactive-video/1';
const record=value=>Boolean(value)&&typeof value==='object'&&!Array.isArray(value);
const make=(tag,text)=>{const el=document.createElement(tag);if(text!=null)el.textContent=text;return el;};

export async function render({container,package:pkg,resource,componentInstance,resolveResourceUrl,eventTarget,adapter,context={}}){
  const payload=componentInstance,data=payload.data,language=payload.language||'es',english=/^en(?:-|$)/i.test(language);
  const t=(es,en)=>english?en:es;
  const cues=[...data.markers].sort((a,b)=>a.time-b.time);
  const emit=(type,detail)=>dispatchRuntimeEvent(eventTarget,'p2lrn:'+type,detail,context,{adapter});
  const section=make('section');section.className='p2lrn-interactive-video';
  const heading=make('h2',payload.title||t('Vídeo interactivo','Interactive video'));
  const status=make('p');status.className='p2lrn-video-status';status.setAttribute('role','status');
  section.append(heading);container.append(section);
  if(!data.video){
    status.textContent=t('Esta actividad todavía no tiene un vídeo incorporado.','This activity does not contain a video yet.');
    section.append(status);return {destroy(){section.remove();}};
  }

  const ownedUrls=new Set();
  async function assetUrl(id,role){
    const rep=interactiveVideoAsset(resource,id,role);
    const media=pkg.payload(rep.location.path);
    const video=role===INTERACTIVE_VIDEO_SOURCE_ROLE;
    const allowance=video?MAX_VIDEO_BYTES:MAX_VIDEO_IMAGE_BYTES;
    if(media.size>allowance)throw new Error(t('El archivo multimedia es demasiado grande.','Media file is too large.'));
    if(video&&typeof resolveResourceUrl==='function'){
      const direct=await resolveResourceUrl({kind:'embedded',purpose:'seekable-media',path:media.path,requireSeekable:true,mediaType:rep.mediaType});
      if(direct?.seekable)return direct.url;
    }
    const url=URL.createObjectURL(await media.blob(rep.mediaType));ownedUrls.add(url);return url;
  }
  function forgetUrl(url){if(ownedUrls.delete(url))URL.revokeObjectURL(url);}
  const video=make('video');video.className='p2lrn-media';video.controls=true;video.preload='metadata';video.playsInline=true;
  const panel=make('section');panel.className='p2lrn-video-question';panel.hidden=true;
  const label=make('h3');label.tabIndex=-1;
  const imageArea=make('div'), questionArea=make('div'), controls=make('div');controls.className='p2lrn-video-actions';
  const next=make('button',t('Continuar vídeo','Continue video'));next.type='button';
  const skip=make('button',t('Saltar pregunta','Skip question'));skip.type='button';
  const workspace=make('div');workspace.className='p2lrn-video-workspace';
  const media=make('div');media.className='p2lrn-video-media';
  const body=make('div');body.className='p2lrn-video-question-body';
  imageArea.className='p2lrn-video-question-image';body.append(label,imageArea,questionArea);
  next.className='p2lrn-video-continue';skip.className='p2lrn-video-skip';
  controls.append(next,skip);panel.append(body,controls);
  media.append(video,status);workspace.append(media,panel);section.append(workspace);
  let snapshot={schema:STATE,time:0,active:null,completed:false,video:data.video,cues:{},handled:{}};
  try{
    const before=await adapter?.loadState?.(context);
    if(before?.schema===STATE&&before.video===data.video){
      snapshot.time=Number.isFinite(before.time)?Math.max(0,before.time):0;
      snapshot.completed=before.completed===true;
      snapshot.active=cues.find(mark=>mark.id===before.active)?.id??null;
      for(const mark of cues){
        if(record(before.cues?.[mark.id]))snapshot.cues[mark.id]=before.cues[mark.id];
        if(['answered','skipped'].includes(before.handled?.[mark.id]))snapshot.handled[mark.id]=before.handled[mark.id];
      }
      if(snapshot.handled[snapshot.active])snapshot.active=null;
    }
  }catch(error){emit('error',{phase:'interactive-video-load',error:String(error?.message??error)});}
  let dead=false,active=null,runtime=null,imageUrl=null,queued=Promise.resolve(),savedSecond=-1,ready=false,ending=false,seekRequest=false;
  const duration=()=>Number.isFinite(video.duration)?video.duration:0;
  // Flatten the canonical questionnaire answers for offline delivery review.
  function persist(){
    const answers={};
    for(const cue of cues){
      const answer=snapshot.cues[cue.id]?.answers?.[cue.id];
      if(record(answer))answers[cue.id]=answer;
    }
    if(typeof adapter?.saveState!=='function')return;
    const value=structuredClone({...snapshot,answers});
    queued=queued.catch(()=>undefined).then(()=>adapter.saveState(value,context)).catch(error=>emit('error',{phase:'interactive-video-save',error:String(error?.message??error)}));
  }
  function branchTime(value){
    const length=duration();
    return Number.isFinite(value)&&value>=0&&length>0&&value<length?value:null;
  }
  function updateButtons(){next.disabled=!snapshot.cues[active?.id]?.completed&&!runtime?.state?.completed;}
  function stopQuestion(){
    runtime?.destroy();runtime=null;
    if(imageUrl){forgetUrl(imageUrl);imageUrl=null;}
    imageArea.replaceChildren();questionArea.replaceChildren();panel.hidden=true;
    active=null;delete workspace.dataset.questionActive;video.controls=true;
  }
  function setTime(value){if(Math.abs(video.currentTime-value)>0.003)video.currentTime=value;}
  const focusedQuestionHeading=()=>label===document.activeElement||label.getRootNode()?.activeElement===label;
  function revealQuestion(){
    const rect=label.getBoundingClientRect();
    const available=label.ownerDocument.defaultView?.innerHeight??0;
    if(rect.top<16||rect.bottom>available-90)label.scrollIntoView?.({block:'center',behavior:'instant'});
  }
  async function showQuestion(cue,{restore=false}={}){
    if(dead||active||snapshot.handled[cue.id])return;
    video.pause();active=cue;video.controls=false;snapshot.active=cue.id;snapshot.time=cue.time;
    setTime(cue.time);persist();
    status.textContent=t('Vídeo pausado para responder.','Video paused for a question.');
    label.textContent=t('Pregunta en ','Question at ')+cue.time.toLocaleString(language)+' s';
    skip.hidden=cue.required;next.disabled=true;panel.hidden=false;
    panel.setAttribute('aria-label',label.textContent);workspace.dataset.questionActive='true';
    label.focus({preventScroll:true});revealQuestion();
    emit('interaction',{action:restore?'video-question-resume':'video-question-open',cueId:cue.id,time:cue.time});
    if(cue.image){
      void assetUrl(cue.image.id,INTERACTIVE_VIDEO_IMAGE_ROLE).then(url=>{
        if(dead||active!==cue){forgetUrl(url);return;}
        imageUrl=url;const img=make('img');img.alt=cue.image.alt;img.src=url;imageArea.append(img);
      }).catch(error=>{if(!dead&&active===cue){imageArea.append(make('p',cue.image.alt));emit('error',{phase:'video-question-image',cueId:cue.id,error:String(error.message)});}});
    }
    const question=markerQuestionnaire(cue,language,t('Pregunta del vídeo','Video question'));
    const isolated={
      loadState:()=>snapshot.cues[cue.id],
      saveState:value=>{
        if(dead&&snapshot.active!==cue.id)return;
        const previous=snapshot.cues[cue.id];
        snapshot.cues[cue.id]=value;
        if(value.completed&&(!previous?.completed||value.attemptsCompleted!==previous?.attemptsCompleted)){
          emit('interaction',{action:'video-question-attempt',cueId:cue.id,attempt:value.attemptsCompleted,time:cue.time,
            score:value.score?.normalized??null});
        }
        if(active===cue)updateButtons();persist();
      },
    };
    try{
      const mounted=await renderQuestionnaire(questionArea,question,{adapter:isolated,context});
      if(dead||active!==cue){mounted.destroy();return;}
      runtime=mounted;updateButtons();
      if(focusedQuestionHeading())revealQuestion();
    }catch(error){
      if(dead||active!==cue)return;
      questionArea.replaceChildren(make('p',t('No se pudo mostrar la pregunta.','Could not display the question.')));
      emit('error',{phase:'interactive-video-question',cueId:cue.id,error:String(error.message)});
    }
  }
  function skipOptionalBefore(to){
    for(const cue of cues)if(!cue.required&&!snapshot.handled[cue.id]&&cue.time<to-.002){
      snapshot.handled[cue.id]='skipped';
      emit('interaction',{action:'video-question-skip',cueId:cue.id,time:cue.time,reason:'seek'});
    }
  }
  function leaveQuestion({withoutAnswer=false}={}){
    const cue=active;
    if(!cue||dead||(withoutAnswer&&cue.required))return;
    const state=runtime?.state??snapshot.cues[cue.id];
    if(!withoutAnswer&&!state?.completed)return;
    if(state)snapshot.cues[cue.id]=structuredClone(state);
    const skipped=withoutAnswer&&!state?.completed;
    snapshot.handled[cue.id]=skipped?'skipped':'answered';
    snapshot.active=null;
    const score=skipped?null:scoreQuestionnaire(markerQuestionnaire(cue,language),state.answers);
    const correct=score?.questions?.[0]?.correct===true;
    const jump=!score?.graded?null:branchTime(correct?cue.correctTo:cue.incorrectTo);
    stopQuestion();
    if(jump!=null){skipOptionalBefore(pendingVideoCue(cues,snapshot.handled,jump,{requiredOnly:true})?.time??jump);seekRequest=true;setTime(jump);}
    snapshot.time=cueTime(jump??video.currentTime);persist();
    emit('interaction',{action:skipped?'video-question-skip':'video-question-answer',cueId:cue.id,time:cue.time,score:score?.normalized??null,jump});
    status.textContent='';video.focus({preventScroll:true});
    if(!active)void video.play().catch(()=>{if(!dead&&!active)status.textContent=t('Pulsa reproducir para seguir.','Press play to continue.');});
  }
  next.addEventListener('click',()=>leaveQuestion());
  skip.addEventListener('click',()=>leaveQuestion({withoutAnswer:true}));
  function monitor(){
    if(dead||!ready||active||video.seeking)return;
    const at=video.currentTime;
    const cue=!snapshot.completed?pendingVideoCue(cues,snapshot.handled,at,{requiredOnly:seekRequest}):null;
    seekRequest=false;
    if(cue&&cue.time<duration()){void showQuestion(cue);return;}
    snapshot.time=cueTime(at);
    const second=Math.floor(at);if(second!==savedSecond){savedSecond=second;persist();}
  }
  async function finish(){
    if(dead||!ready||active||ending||snapshot.completed)return;
    const pending=pendingVideoCue(cues,snapshot.handled,duration(),{requiredOnly:true});
    if(pending){
      if(pending.time<duration())void showQuestion(pending);
      else status.textContent=t('Hay preguntas configuradas fuera de la duración del vídeo.','Some questions are set beyond the end of the video.');
      return;
    }
    ending=true;
    const answered=cues.filter(cue=>snapshot.handled[cue.id]==='answered'&&snapshot.cues[cue.id]?.completed);
    const questions=answered.map(cue=>markerQuestionnaire(cue,language).questions[0]);
    const answers=Object.fromEntries(answered.map(cue=>[cue.id,snapshot.cues[cue.id]?.answers?.[cue.id]]));
    const score=questions.length
      ?scoreQuestionnaire({...markerQuestionnaire(answered[0],language,payload.title),questions},answers)
      :{graded:false,raw:0,max:0,normalized:null,questions:[]};
    snapshot.completed=true;snapshot.time=cueTime(video.currentTime);
    persist();
    if(score.graded&&score.normalized!==null){
      emit('score',score);
      try{await adapter?.reportScore?.(score,context);}catch(error){emit('error',{phase:'interactive-video-score',error:String(error?.message??error)});}
    }
    status.textContent=t('Vídeo completado.','Video completed.');
    emit('complete',{score,kind:'interactive-video'});
    emit('interaction',{action:'video-ended',time:video.currentTime});
  }

  const abort=new AbortController(), options={signal:abort.signal};
  label.ownerDocument.defaultView?.addEventListener('resize',()=>{if(active&&focusedQuestionHeading())revealQuestion();},options);
  video.addEventListener('loadedmetadata',()=>{
    if(dead||ready)return;
    ready=true;
    const restore=cues.find(mark=>mark.id===snapshot.active);
    const time=Math.min(duration(),snapshot.time);
    if(restore&&restore.time<duration())void showQuestion(restore,{restore:true});
    else if(!snapshot.completed){
      const pending=pendingVideoCue(cues,snapshot.handled,time,{requiredOnly:time>0});
      if(pending&&pending.time<duration())void showQuestion(pending,{restore:true});
      else setTime(time);
    }else{
      setTime(0);status.textContent=t('Vídeo completado.','Video completed.');
    }
    emit('activityready',{kind:'interactive-video',title:payload.title});
  },options);
  video.addEventListener('timeupdate',monitor,options);
  video.addEventListener('seeking',()=>{
    if(!ready||dead)return;
    if(active){setTime(active.time);return;}
    if(!snapshot.completed&&video.currentTime>snapshot.time+.25){
      seekRequest=true;
      const blocker=pendingVideoCue(cues,snapshot.handled,video.currentTime,{requiredOnly:true});
      skipOptionalBefore(blocker?.time??video.currentTime);
    }
  },options);
  video.addEventListener('seeked',monitor,options);
  video.addEventListener('play',()=>{
    if(active){video.pause();return;} if(ready){monitor();if(!active)emit('interaction',{action:'media-play',time:video.currentTime});}
  },options);
  video.addEventListener('pause',()=>{if(!active&&!video.ended){monitor();persist();}},options);
  video.addEventListener('ended',()=>{monitor();void finish();},options);
  video.addEventListener('error',()=>{
    status.textContent=t('No se puede reproducir el vídeo en este navegador.','This browser cannot play the video.');
    emit('error',{phase:'interactive-video-media',error:status.textContent});
  },options);
  try{video.src=await assetUrl(data.video,INTERACTIVE_VIDEO_SOURCE_ROLE);}
  catch(error){
    status.textContent=t('No se puede abrir el vídeo incorporado.','The embedded video could not be opened.');
    emit('error',{phase:'interactive-video-media',error:String(error?.message??error)});
  }
  return {destroy(){
    if(dead)return;persist();dead=true;abort.abort();stopQuestion();video.pause();video.removeAttribute('src');video.load();
    for(const url of [...ownedUrls])forgetUrl(url);section.remove();
  }};
}
