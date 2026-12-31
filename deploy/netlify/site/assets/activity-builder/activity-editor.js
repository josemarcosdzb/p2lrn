import {mountActivityBuilder} from './builder.js';
import {createP2LRNStudioDocument} from '/studio/runtime/new-document.js';
import {exportP2LRNPackage} from '/studio/runtime/package-export.js';
import {openP2LRNPackageBytes} from '/player/current/dist/p2lrn-player.js';
import {normalizeWord,buildQuestionnaireGame} from '/player/current/dist/questionnaire-games-core.js';
import {normalizeText,validateQuestionnaire,NATIVE_QUESTIONNAIRE_SCHEMA} from '/player/current/dist/questionnaire-core.js';
import {CROSSWORD_RENDERER,ROSCO_RENDERER,MEMORY_RENDERER,STANDARD_QUESTIONNAIRE_RENDERER} from '/player/current/dist/renderer-registry.js';
import {render as crossword} from '/player/current/dist/renderers/questionnaire-crossword.js';
import {render as rosco} from '/player/current/dist/renderers/questionnaire-rosco.js';
import {render as memory} from '/player/current/dist/renderers/questionnaire-memory.js';
import {render as standard} from '/player/current/dist/renderers/questionnaire-standard.js';

// Website UI only; native Studio serialization and Player renderers remain authoritative.
const language=document.documentElement.lang==='en'?'en':'es';
const en=language==='en';
const t=(es,english)=>en?english:es;
const config={
  crossword:{renderer:CROSSWORD_RENDERER,render:crossword,min:4,max:12,title:t('Crucigrama','Crossword'),
    layoutError:t('No se pudo colocar todas las palabras en un crucigrama conectado. Cambia las palabras para que compartan letras y vuelve a generar.','Not all words could fit in one connected crossword. Choose words with shared letters and generate again.')},
  rosco:{renderer:ROSCO_RENDERER,render:rosco,min:3,max:en?26:27,title:t('Rosco de palabras','Word wheel'),
    layoutError:t('No se pudo asignar una letra distinta a cada reto. Revisa las letras y las respuestas.','The challenges could not be assigned unique letters. Check the letters and answers.')},
  memory:{renderer:MEMORY_RENDERER,render:memory,min:3,max:12,title:t('Juego de memoria','Memory game'),
    layoutError:t('Las parejas deben ser inequívocas y no repetir pistas ni respuestas.','Pairs must be unambiguous, with no duplicate clues or answers.')},
  standard:{renderer:STANDARD_QUESTIONNAIRE_RENDERER,render:standard,min:1,max:24,title:t('Cuestionario','Quiz')},
};
const generic=new Set(['verdadero','falso','true','false','si','sí','no']);
const letters=/^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+$/u;
const unicodeLength=value=>[...value].length;
function textQuestion(id,prompt,answer,rest={}){return {id,type:'text',prompt,required:true,points:1,solution:{acceptedAnswers:[answer]},...rest};}
function makePayload(title,questions){return {schema:NATIVE_QUESTIONNAIRE_SCHEMA,version:'0.4.0',title,language,
  grading:{mode:'embedded-key'},presentation:{questionMode:'all',shuffleQuestions:false,showFeedback:'after-submit'},questions};}
function validate(raw,type,settings){
  const problems=[],questions=[],seenClues=new Set(),seenAnswers=new Set(),seenLetters=new Set();
  const title=raw.title.normalize('NFC').trim()||settings.title;
  if(unicodeLength(title)>100)problems.push({field:'title',message:t('Usa un máximo de 100 caracteres.','Use at most 100 characters.')});
  const lines=raw.entries.split(/\r\n|\n|\r/);
  const issue=(line,msg)=>problems.push({field:'entries',line,message:t('Línea ','Line ')+line+': '+msg});
  if(lines.length>settings.max)return {title,words:questions,problems:[...problems,{field:'entries',message:t('Usa un máximo de ','Use at most ')+settings.max+t(' líneas.',' lines.')}]};
  lines.forEach((value,i)=>{
    const line=i+1,id='q-'+line;
    const parts=value.split('|').map(s=>s.normalize('NFC').trim());
    if(parts.some(s=>!s))return issue(line,t('Completa todos los campos o elimina la línea.','Complete every field or remove the line.'));
    if(parts.some(s=>unicodeLength(s)>180))return issue(line,t('Cada campo puede tener hasta 180 caracteres.','Each field can have at most 180 characters.'));
    if(type==='standard'){
      if(parts.length<4||parts.length>6)return issue(line,t('Escribe una pregunta, 2–4 opciones y el número o números correctos.','Enter a question, 2–4 options and the correct option number(s).'));
      const [prompt,...optionsAndKey]=parts,key=optionsAndKey.pop(),opts=optionsAndKey;
      const tokens=key.split(',').map(s=>s.trim());
      if(tokens.some(s=>!(/^[1-4]$/u.test(s)))||tokens.some(s=>Number(s)>opts.length)||new Set(tokens).size!==tokens.length)
        return issue(line,t('El último campo debe indicar números de opciones válidos y distintos, separados por comas.','The last field must contain distinct valid option numbers, separated by commas.'));
      if(new Set(opts.map(normalizeText)).size!==opts.length)return issue(line,t('Las opciones no pueden repetirse.','Options cannot repeat.'));
      if(seenClues.has(normalizeText(prompt)))return issue(line,t('La pregunta está repetida.','This question is repeated.'));
      seenClues.add(normalizeText(prompt));
      questions.push({id,type:tokens.length===1?'single-choice':'multiple-choice',prompt,required:true,points:1,
        choices:opts.map((text,j)=>({id:'c-'+(j+1),text})),solution:{choiceIds:tokens.map(s=>'c-'+s)}});return;
    }
    let prompt,answer,letter;
    if(type==='rosco'){
      if(parts.length!==3)return issue(line,t('Escribe letra | pista | respuesta.','Enter letter | clue | answer.'));
      [letter,prompt,answer]=parts;letter=letter.toLocaleUpperCase('es-ES');
      if(!(en?/^[A-Z]$/u:/^[A-ZÑ]$/u).test(letter))return issue(line,t('La primera columna debe ser una sola letra.','The first field must be a single letter.'));
      if(seenLetters.has(letter))return issue(line,t('La letra ya se utiliza.','This letter is already used.'));
    }else{
      if(parts.length!==2)return issue(line,t('Separa los dos campos con el símbolo |.','Separate the two fields with |.'));
      [prompt,answer]=parts;
    }
    const word=normalizeWord(answer),aKey=type==='memory'?normalizeText(answer):word,cKey=normalizeText(prompt);
    if(type==='crossword'&&(!letters.test(answer)||word.length<3||word.length>17))
      return issue(line,t('La respuesta debe tener 3–17 letras, sin espacios ni signos.','The answer must contain 3–17 letters without spaces or punctuation.'));
    if(type==='rosco'&&(!letters.test(answer)||word.length<2||word.length>30||!word.includes(letter)))
      return issue(line,t('La respuesta debe tener 2–30 letras y contener la letra indicada.','The answer must be 2–30 letters and contain the selected letter.'));
    if(word.length<2||generic.has(normalizeText(answer)))return issue(line,t('Escribe una respuesta concreta de al menos dos letras.','Enter a specific answer of at least two letters.'));
    if(seenClues.has(cKey)||seenAnswers.has(aKey)||(type==='memory'&&(cKey===aKey||seenClues.has(aKey)||seenAnswers.has(cKey))))
      return issue(line,t('No se admiten pistas ni respuestas repetidas.','Duplicate clues or answers are not allowed.'));
    seenClues.add(cKey);seenAnswers.add(aKey);if(letter)seenLetters.add(letter);
    questions.push(textQuestion(id,prompt,answer,letter?{roscoLetter:letter,roscoMode:word.startsWith(letter)?'starts':'contains'}:{}));
  });
  if(questions.length<settings.min)problems.push({field:'entries',message:t('Añade al menos ','Add at least ')+settings.min+t(' entradas válidas.',' valid entries.')});
  return {title,words:questions,problems};
}
const decoder=new TextDecoder('utf-8',{fatal:true});
const decodeJson=value=>JSON.parse(decoder.decode(value));
async function build({title,words:questions},settings,type){
  const payload=makePayload(title,questions);validateQuestionnaire(payload);
  const doc=createP2LRNStudioDocument({title,language});
  const unit=doc.children(doc.rootId)[0],starter=doc.children(unit.id)[0];
  const activity=doc.addQuestionnaire(unit.id,{title,language,renderer:settings.renderer,payload});
  doc.removeActivity(starter.id);
  const {bytes,filename}=await exportP2LRNPackage(doc);
  const verified=await openP2LRNPackageBytes(bytes.slice().buffer);
  const saved=verified.entities.get(activity.id),resource=verified.entities.get(saved.resource);
  const representation=resource.representations.find(rep=>rep.role==='primary');
  const content=await verified.payload(representation.location.path).read();
  const savedPayload=decodeJson(content);validateQuestionnaire(savedPayload);
  const contentRoot=verified.manifest.integrity.contentRoot;
  if(type!=='standard'&&!buildQuestionnaireGame(savedPayload,settings.renderer,{seedSource:contentRoot}).compatible){
    const error=new Error('Incompatible native game');error.publicMessage=settings.layoutError;throw error;
  }
  return {bytes,filename,content,representation,activityId:saved.id,contentRoot};
}
async function render(container,data,settings,type){
  const runtime=await settings.render({container,bytes:data.content,representation:data.representation,decodeJson,
    context:{contentRoot:data.contentRoot,activityId:data.activityId}});
  let watcher;
  if(type==='memory'){
    // Stable positions enable keyboard/screen-reader play without revealing hidden cards.
    const cards=[...container.querySelectorAll('.p2lrn-game-card')];
    function labelCards(){cards.forEach((card,i)=>{
      const name=t('Carta ','Card ')+(i+1)+': '+(card.textContent==='?'?t('oculta','hidden'):card.textContent);
      if(card.getAttribute('aria-label')!==name)card.setAttribute('aria-label',name);
    });}
    watcher=new MutationObserver(labelCards);watcher.observe(container,{subtree:true,childList:true,attributes:true,attributeFilter:['aria-label']});labelCards();
  }
  return ()=>{watcher?.disconnect();runtime.destroy();};
}
const root=document.querySelector('[data-p2lrn-activity-editor]');
if(root){
  const type=root.dataset.p2lrnActivityEditor,settings=config[type];
  if(settings){
    const copy={errorCount:n=>t('No se ha generado la actividad. Revisa ','Activity not generated. Review ')+n+t(' entradas.',' entries.'),
      stale:t('Has cambiado el borrador. Genera de nuevo para descargar la actividad actualizada.','Your draft changed. Generate again to download the updated activity.'),
      generating:t('Preparando y comprobando la actividad…','Preparing and checking the activity…'),
      ready:n=>t('Actividad preparada. Entradas verificadas: ','Activity ready. Verified entries: ')+n+'.',
      restored:t('La actividad coincide con estas entradas.','The activity matches these entries.'),
      restarted:t('Partida reiniciada. El archivo descargable no ha cambiado.','Game restarted. The downloadable file is unchanged.'),
      buildError:t('No se ha podido generar la actividad. Tus entradas siguen aquí. Revísalas o vuelve a intentarlo.','Could not generate the activity. Your entries are still here. Review them or try again.'),
      downloading:t('Descarga iniciada. Abre el .p2lrn en Player para jugar o Studio para editar.','Download requested. Open the .p2lrn in Player to play or Studio to edit.'),
      downloadError:t('No se pudo iniciar la descarga. Vuelve a intentarlo.','Could not start the download. Try again.')};
    mountActivityBuilder(root,{copy,validate:raw=>validate(raw,type,settings),build:checked=>build(checked,settings,type),render:(container,data)=>render(container,data,settings,type)});
  }
}
