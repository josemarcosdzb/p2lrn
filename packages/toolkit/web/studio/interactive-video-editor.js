import {INTERACTIVE_VIDEO_TYPES, INTERACTIVE_VIDEO_MEDIA, INTERACTIVE_VIDEO_IMAGES, INTERACTIVE_VIDEO_SOURCE_ROLE,
  INTERACTIVE_VIDEO_IMAGE_ROLE, MAX_VIDEO_BYTES, MAX_VIDEO_IMAGE_BYTES, MAX_VIDEO_CUES, MAX_VIDEO_TIME, cueTime,
  checkInteractiveVideoFile, markerQuestionnaire} from '../interactive-video-core.js';
import {renderQuestionnaireVisualEditor} from './questionnaire-editor.js';
import {chromeIcon} from './chrome-icons.js';

function node(tag,text){const value=document.createElement(tag);if(text!=null)value.textContent=text;return value;}
function field(label,input){const box=node('label');box.className='q-field';box.append(node('span',label),input);return box;}
function control(label,action){const button=node('button',label);button.type='button';button.className='q-mini';button.addEventListener('click',action);return button;}
function number(value,max=MAX_VIDEO_TIME,step='0.001'){const input=node('input');input.type='number';input.min='0';input.max=String(max);input.step=step;input.value=value??'';return input;}
function check(value){const input=node('input');input.type='checkbox';input.checked=value;return input;}
function timeLabel(value){
  const total=Math.round(Math.max(0,Number(value)||0)*1000);
  const fraction=String(total%1000).padStart(3,'0').replace(/0+$/,'');
  const minutes=String(Math.floor(total/60000)).padStart(2,'0');
  const seconds=String(Math.floor(total/1000)%60).padStart(2,'0');
  return minutes+':'+seconds+(fraction?'.'+fraction:'');
}
const mimeByExt={mp4:'video/mp4',m4v:'video/mp4',webm:'video/webm',ogv:'video/ogg',ogg:'video/ogg',jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',gif:'image/gif',webp:'image/webp',avif:'image/avif'};

async function readFile(file,role){
  const max=role===INTERACTIVE_VIDEO_SOURCE_ROLE?MAX_VIDEO_BYTES:MAX_VIDEO_IMAGE_BYTES;
  if(file.size<12||file.size>max)throw new Error('El tamaño del archivo no es válido.');
  const mediaType=mimeByExt[file.name.split('.').at(-1).toLowerCase()]??file.type;
  const bytes=new Uint8Array(await file.arrayBuffer());checkInteractiveVideoFile(bytes,mediaType,role);
  return {bytes,filename:file.name,mediaType,role};
}

function videoLength(blob) {
  return new Promise((resolve,reject)=>{
    const video=node('video');video.preload='metadata';
    const url=URL.createObjectURL(blob);
    const timer=setTimeout(()=>done(false),10000);
    function done(ok) {
      const duration=video.duration;
      clearTimeout(timer);video.onloadedmetadata=null;video.onerror=null;video.removeAttribute('src');video.load();URL.revokeObjectURL(url);
      if(!ok||!Number.isFinite(duration)||duration<=0)reject(new Error('Este navegador no puede abrir el vídeo o leer su duración.'));
      else resolve(duration);
    }
    video.onloadedmetadata=()=>done(video.videoWidth>0);video.onerror=()=>done(false);video.src=url;
  });
}

export function mountInteractiveVideoEditor(root,{model,activityId,payload,onChange,onStatus}) {
  const language=payload.language||'es',en=/^en(?:-|$)/i.test(language);
  const t=(es,english)=>en?english:es;
  const data=payload.data;
  const section=node('section');section.className='q-list p2lrn-video-author';
  const theme=node('link');theme.rel='stylesheet';theme.href=new URL('./interactive-video-editor.css',import.meta.url).href;
  const header=node('header');header.className='p2lrn-video-author-head';
  const icon=node('span');icon.className='p2lrn-video-author-icon';icon.append(chromeIcon(section.ownerDocument,'video'));
  const intro=node('div');
  intro.append(node('h3',t('Vídeo interactivo','Interactive video')),
    node('p',t('Añade preguntas en momentos concretos del vídeo.','Add questions at specific moments in the video.')));
  header.append(icon,intro);
  const video=node('video');video.controls=true;video.preload='metadata';video.width=640;video.style.maxWidth='100%';
  video.setAttribute('data-interactive-video-preview','');
  video.hidden=true;
  const info=node('p');info.className='p2lrn-video-author-status';info.setAttribute('role','status');
  const media=node('div');media.className='p2lrn-video-preview-card';
  const clipName=node('p');clipName.className='p2lrn-video-author-clip';clipName.hidden=true;
  const description=node('p',t('Elige un archivo para ver la vista previa y añadir marcadores.','Choose a file to preview it and add markers.'));
  description.className='p2lrn-video-upload-hint';
  const file=node('input');file.type='file';file.accept=INTERACTIVE_VIDEO_MEDIA.join(',');file.setAttribute('data-interactive-video-file','');
  const time=number(0);time.setAttribute('data-interactive-video-time','');
  const add=control(t('Insertar pregunta','Insert question'),addMarker);add.setAttribute('data-interactive-video-add','');
  add.disabled=true;
  const useCurrent=control(t('Usar instante actual','Use current time'),()=>{time.value=cueTime(video.currentTime);});
  const markers=node('div');markers.className='q-card-actions';
  markers.setAttribute('role','group');markers.setAttribute('aria-label',t('Marcadores de preguntas','Question markers'));
  const timeline=node('div');timeline.setAttribute('data-interactive-video-timeline','');
  const timelineCard=node('section');timelineCard.className='p2lrn-video-author-timeline';
  const timelineHead=node('div');timelineHead.className='p2lrn-video-author-timeline-head';
  const clock=node('output','00:00 / –');clock.className='p2lrn-video-author-clock';clock.setAttribute('aria-live','off');
  const markerCount=node('span');markerCount.className='p2lrn-video-author-count';
  timelineHead.append(node('strong',t('Línea de tiempo','Timeline')),clock,markerCount);
  const details=node('div');details.className='q-list';
  const actions=node('div');actions.className='q-card-actions p2lrn-video-author-actions';
  add.classList.add('p2lrn-video-author-primary');
  actions.append(field(t('Instante en segundos','Time in seconds'),time),useCurrent,add);
  const source=field(t('Archivo de vídeo','Video file'),file);source.classList.add('p2lrn-video-author-source');
  const formats=node('small',t('MP4, WebM u Ogg · hasta 128 MiB','MP4, WebM or Ogg · up to 128 MiB'));source.append(formats);
  media.append(source,description,video,clipName,info);
  timelineCard.append(timelineHead,timeline,markers,actions);
  details.classList.add('p2lrn-video-author-settings');
  section.append(theme,header,media,timelineCard,details);
  root.append(section);

  let videoUrl=null,imageUrl=null,activeId=data.markers[0]?.id??null,duration=0,stopped=false,attached=false,revision=0;
  let observer=null;
  function updateClock(){clock.textContent=timeLabel(video.currentTime)+' / '+(duration?timeLabel(duration):'–');}
  function notify(message){info.textContent=message;onStatus?.(message);}
  function save() {model.setStructuredJson(activityId,payload);onChange?.();}
  function currentTimeAllowed(value){return Number.isFinite(value)&&value>=0&&value<=MAX_VIDEO_TIME&&(!duration||value<duration);}
  function updateButtons(){add.disabled=!duration||data.markers.length>=MAX_VIDEO_CUES;useCurrent.disabled=!duration;time.max=String(duration?Math.max(0,duration-.001):MAX_VIDEO_TIME);}
  function cleanup(){
    if(stopped)return;stopped=true;observer?.disconnect();
    for(const url of [videoUrl,imageUrl])if(url)URL.revokeObjectURL(url);
    video.pause();video.removeAttribute('src');video.load();
  }
  observer=new MutationObserver(()=>{
    if(section.isConnected)attached=true;
    else if(attached)cleanup();
  });
  const doc=document.documentElement;
  observer.observe(doc,{childList:true,subtree:true});
  // A separate observer is necessary for the npm Studio's Shadow DOM.
  queueMicrotask(()=>{if(section.isConnected){attached=true;const scope=section.getRootNode();if(scope!==document)observer.observe(scope,{childList:true,subtree:true});}else cleanup();});
  updateButtons();

  async function renderVideo(){
    const attempt=++revision;
    if(!data.video)return;
    const asset=await model.readInteractiveVideoAsset(activityId,data.video,INTERACTIVE_VIDEO_SOURCE_ROLE);
    if(stopped||attempt!==revision)return;
    if(videoUrl)URL.revokeObjectURL(videoUrl);
    videoUrl=URL.createObjectURL(asset.blob);video.src=videoUrl;video.hidden=false;description.hidden=true;
    clipName.textContent=t('Incluido en el curso: ','Included in the course: ')+(asset.representation.originalName||t('Vídeo','Video'));
    clipName.hidden=false;
  }
  video.addEventListener('loadedmetadata',()=>{
    duration=Number.isFinite(video.duration)?video.duration:0;
    updateButtons();refreshMarkers();updateClock();
    if(data.markers.some(marker=>marker.time>=duration))notify(t('Hay preguntas fuera de la duración del vídeo. Ajusta sus instantes.','Some questions are beyond the end of the video. Change their times.'));
    else notify(t('Duración: ','Duration: ')+timeLabel(duration));
  });
  video.addEventListener('error',()=>{duration=0;updateButtons();notify(t('El navegador no puede reproducir este archivo.','This browser cannot play this file.'));});
  const capturePosition=()=>{if(duration)time.value=cueTime(video.currentTime);};
  video.addEventListener('seeked',capturePosition);video.addEventListener('pause',capturePosition);
  video.addEventListener('timeupdate',updateClock);
  if(data.video)renderVideo().catch(error=>notify(error.message));
  else notify(t('Selecciona el vídeo y pausa la vista previa en el momento de la pregunta.','Select the video and pause the preview where the question should appear.'));
  file.addEventListener('change',async()=>{
    const chosen=file.files?.[0];file.value='';if(!chosen)return;file.disabled=true;
    try{
      const asset=await readFile(chosen,INTERACTIVE_VIDEO_SOURCE_ROLE);
      const length=await videoLength(new Blob([asset.bytes],{type:asset.mediaType}));
      if(stopped)return;
      if(data.markers.some(marker=>marker.time>=length||marker.correctTo>=length||marker.incorrectTo>=length))throw new Error(t('El nuevo vídeo es demasiado corto para los marcadores y saltos actuales.','The new video is too short for the current markers and branches.'));
      data.video=(await model.addInteractiveVideoAsset(activityId,asset)).id;
      save();await renderVideo();
    }catch(error){if(!stopped)notify(error.message);}finally{file.disabled=false;}
  });
  function addMarker(){
    const value=cueTime(Number(time.value));
    if(!duration||!time.value||!currentTimeAllowed(value)||data.markers.length>=MAX_VIDEO_CUES){
      notify(t('Elige un instante dentro del vídeo.','Choose a time within the video.'));return;
    }
    const at=cueTime(value);
    if(data.markers.some(marker=>marker.time===at)){notify(t('Ya hay una pregunta en ese instante.','There is already a question at that time.'));return;}
    const id='urn:uuid:'+crypto.randomUUID();
    data.markers.push({id,time:at,required:true,feedback:true,maxAttempts:1,question:{
      id,type:'single-choice',prompt:t('Escribe la pregunta','Write the question'),points:1,
      choices:[{id:'a',text:t('Respuesta correcta','Correct answer')},{id:'b',text:t('Otra respuesta','Another answer')}],solution:{choiceIds:['a']},
    }});
    save();activeId=id;refreshMarkers();renderMarker();
    details.querySelector('.q-prompt-input')?.focus();
  }
  function refreshMarkers(){
    markers.replaceChildren();timeline.replaceChildren();
    const count=data.markers.length;
    markerCount.textContent=count+' '+(count===1?t('pregunta','question'):t('preguntas','questions'));
    if(!count){
      const empty=node('p',t('Todavía no hay preguntas en el vídeo.','No questions in the video yet.'));
      empty.className='p2lrn-video-author-empty';markers.append(empty);
    }
    for(const [index,marker] of [...data.markers].sort((a,b)=>a.time-b.time).entries()){
      const label=timeLabel(marker.time)+' · '+(index+1);
      const selectMarker=focus=>{activeId=marker.id;if(currentTimeAllowed(marker.time)&&duration){video.pause();video.currentTime=marker.time;}refreshMarkers();renderMarker();if(focus)markers.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});};
      const choose=control(label,()=>selectMarker(true));choose.setAttribute('aria-pressed',String(activeId===marker.id));
      choose.title=marker.question.prompt;markers.append(choose);
      if(duration&&marker.time<duration){
        const pin=control('',()=>selectMarker(false));pin.tabIndex=-1;pin.setAttribute('aria-hidden','true');
        pin.classList.add('p2lrn-video-timeline-pin');
        pin.setAttribute('data-active',String(activeId===marker.id));
        pin.style.left=Math.min(98,marker.time/duration*100)+'%';
        timeline.append(pin);
      }
    }
  }
  function renderMarker(){
    if(imageUrl){URL.revokeObjectURL(imageUrl);imageUrl=null;}
    details.replaceChildren();
    const marker=data.markers.find(item=>item.id===activeId);
    if(!marker)return;
    const row=node('div');row.className='q-settings';
    const timing=number(marker.time),tries=number(marker.maxAttempts,20,'1');tries.min='1';
    const correct=number(marker.correctTo),incorrect=number(marker.incorrectTo);
    const required=check(marker.required),feedback=check(marker.feedback);
    const set=(input,key,fn)=>input.addEventListener('change',()=>{
      const next=fn();
      if(next===undefined){input.value=marker[key]??'';notify(t('Valor inválido o instante repetido.','Invalid value or duplicate time.'));return;}
      marker[key]=next;save();refreshMarkers();
    });
    set(timing,'time',()=>{const v=cueTime(Number(timing.value));return timing.value&&currentTimeAllowed(v)&&!data.markers.some(o=>o!==marker&&o.time===v)?v:undefined;});
    for(const [input,key] of [[correct,'correctTo'],[incorrect,'incorrectTo']])set(input,key,()=>!input.value?null:currentTimeAllowed(Number(input.value))?cueTime(Number(input.value)):undefined);
    set(tries,'maxAttempts',()=>Number.isInteger(Number(tries.value))&&Number(tries.value)>=1&&Number(tries.value)<=20?Number(tries.value):undefined);
    required.addEventListener('change',()=>{marker.required=required.checked;save();});
    feedback.addEventListener('change',()=>{marker.feedback=feedback.checked;save();});
    const explanation=node('textarea');explanation.value=marker.question.explanation??'';explanation.maxLength=1000;
    explanation.addEventListener('change',()=>{if(explanation.value.trim())marker.question.explanation=explanation.value.trim();else delete marker.question.explanation;save();});
    row.append(field(t('Explicación para el alumno','Learner feedback text'),explanation),field(t('Instante (s)','Time (s)'),timing),field(t('Intentos','Attempts'),tries),field(t('Respuesta obligatoria','Required answer'),required),field(t('Mostrar retroalimentación','Show feedback'),feedback),field(t('Saltar si acierta (s)','Jump on correct answer (s)'),correct),field(t('Saltar si falla (s)','Jump on incorrect answer (s)'),incorrect));
    const alt=node('input');alt.type='text';alt.maxLength=500;alt.value=marker.image?.alt??'';
    const image=node('input');image.type='file';image.accept=INTERACTIVE_VIDEO_IMAGES.join(',');
    image.addEventListener('change',async()=>{
      const chosen=image.files?.[0];image.value='';if(!chosen)return;
      try{
        const description=alt.value.trim();
        if(!description)throw new Error(t('Describe la imagen antes de añadirla.','Describe the image before adding it.'));
        const asset=await readFile(chosen,INTERACTIVE_VIDEO_IMAGE_ROLE);
        if(stopped||!data.markers.includes(marker))return;
        marker.image={id:(await model.addInteractiveVideoAsset(activityId,asset)).id,alt:description};
        save();if(activeId===marker.id)renderMarker();
      }catch(error){if(!stopped)notify(error.message);}
    });
    alt.addEventListener('change',()=>{if(marker.image&&alt.value.trim()){marker.image.alt=alt.value.trim();save();}});
    row.append(field(t('Descripción de la imagen','Image description'),alt),field(t('Imagen de la pregunta','Question image'),image));
    if(marker.image)row.append(control(t('Quitar imagen de la pregunta','Remove question image'),()=>{marker.image=null;save();renderMarker();}));
    details.append(row);
    if(marker.image){
      const imageId=marker.image.id;
      const preview=node('img');preview.alt=marker.image.alt;preview.width=240;preview.style.maxWidth='100%';details.append(preview);
      model.readInteractiveVideoAsset(activityId,imageId,INTERACTIVE_VIDEO_IMAGE_ROLE).then(asset=>{
        if(!stopped&&preview.isConnected&&activeId===marker.id&&marker.image?.id===imageId){imageUrl=URL.createObjectURL(asset.blob);preview.src=imageUrl;}
      }).catch(error=>notify(error.message));
    }
    const editor=node('div');details.append(editor);
    renderQuestionnaireVisualEditor(editor,{model:{setQuestionnaire(_activity,next){
      const before=marker.question;
      marker.question=next.questions[0];
      if(before.explanation)marker.question.explanation=before.explanation;else delete marker.question.explanation;
      try{save();refreshMarkers();}
      catch(error){marker.question=before;notify(error.message);}
    }},activityId,payload:markerQuestionnaire(marker,language,t('Pregunta del vídeo','Video question')),
      singleQuestion:true,allowedTypes:INTERACTIVE_VIDEO_TYPES,onStatus:notify});
    details.append(control(t('Quitar marcador','Remove marker'),()=>{
      const index=data.markers.indexOf(marker);
      if(index<0)return;data.markers.splice(index,1);activeId=data.markers[0]?.id??null;save();refreshMarkers();renderMarker();
    }));
  }
  refreshMarkers();renderMarker();
}
