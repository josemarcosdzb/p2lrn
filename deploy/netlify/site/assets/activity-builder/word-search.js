import {mountActivityBuilder} from './builder.js';
import {createP2LRNStudioDocument} from '/studio/runtime/new-document.js';
import {exportP2LRNPackage} from '/studio/runtime/package-export.js';
import {openP2LRNPackageBytes} from '/player/current/dist/p2lrn-player.js';
import {normalizeWord} from '/player/current/dist/questionnaire-games-core.js';
import {WORD_SEARCH_RENDERER} from '/player/current/dist/renderer-registry.js';
import {render as renderNativeWordSearch} from '/player/current/dist/renderers/questionnaire-word-search.js';

const lang=document.documentElement.lang==='en'?'en':'es';
const en=lang==='en';
const copy=en?{
  defaultTitle:'The water cycle',
  errorCount:n=>'Word search not generated. Review '+n+(n===1?' entry.':' entries.'),
  line:(line,entry,reason)=>'Line '+line+(entry?' (“'+entry+'”)':'')+': '+reason,
  blank:'enter a word or remove this line.',
  alphabet:'use letters only, with no spaces or punctuation.',
  length:'use 3 to 16 letters after normalization.',
  generic:'choose a specific word; the game does not use this generic answer.',
  duplicate:line=>'equivalent to line '+line+'.',
  minimum:'Add at least three valid, distinct words.',
  maximum:'Use no more than 24 words.',
  titleLength:'Use no more than 100 characters for the title.',
  stale:'Your draft changed. Generate again to download the updated activity.',
  generating:'Preparing and checking the activity…',
  ready:n=>'Grid ready. '+n+' words to find.',
  restored:'The current puzzle matches these words.',
  restarted:'Puzzle restarted. The grid and download are unchanged.',
  buildError:'The puzzle could not be generated. Your words are still here. Review them or try again.',
  downloading:'Download requested. Open the .p2lrn file in Player to play or in Studio to edit.',
  downloadError:'Could not start the download. Your puzzle is still here. Try again.',
  board:'Word search grid',
  touchHint:'Swipe to see more columns. To select a word, tap its first and last letters.',
  cell:(r,c,l)=>'Row '+r+', column '+c+', '+l,
  linear:'Linear view',
  readRow:'Row to read',
  col:c=>'Column '+c,
  controls:['Start row','Start column','End row','End column'],
  choose:'Select the two coordinates',
  same:'Choose two different cells.',
  straight:'Choose a horizontal, vertical or diagonal line.',
  cancelled:'Selection cancelled.',
  zero:n=>'0 of '+n+' found.',
}:{
  defaultTitle:'El ciclo del agua',
  errorCount:n=>'No se ha generado la sopa. Revisa '+n+(n===1?' entrada.':' entradas.'),
  line:(line,entry,reason)=>'Línea '+line+(entry?' («'+entry+'»)':'')+': '+reason,
  blank:'escribe una palabra o elimina esta línea.',
  alphabet:'usa solo letras, sin espacios ni signos.',
  length:'usa entre 3 y 16 letras después de normalizar.',
  generic:'elige una palabra concreta; el juego no usa esta respuesta genérica.',
  duplicate:line=>'equivale a la línea '+line+'.',
  minimum:'Añade al menos tres palabras válidas y distintas.',
  maximum:'Usa como máximo 24 palabras.',
  titleLength:'Usa como máximo 100 caracteres para el título.',
  stale:'Has cambiado el borrador. Genera de nuevo para descargar la actividad actualizada.',
  generating:'Preparando y comprobando la actividad…',
  ready:n=>'Cuadrícula lista. '+n+' palabras por encontrar.',
  restored:'La sopa coincide con estas palabras.',
  restarted:'Partida reiniciada. La cuadrícula y la descarga no han cambiado.',
  buildError:'No se ha podido generar este tablero. Tus palabras siguen aquí. Revísalas o vuelve a intentarlo.',
  downloading:'Descarga iniciada. Abre el .p2lrn en Player para jugar o en Studio para editar.',
  downloadError:'No se pudo iniciar la descarga. Tu tablero sigue aquí. Vuelve a intentarlo.',
  board:'Cuadrícula de la sopa de letras',
  touchHint:'Desliza para ver más columnas. Para seleccionar una palabra, toca su primera y última letra.',
  cell:(r,c,l)=>'Fila '+r+', columna '+c+', '+l,
  linear:'Vista lineal',
  readRow:'Fila para leer',
  col:c=>'Columna '+c,
  controls:['Fila de origen','Columna de origen','Fila de destino','Columna de destino'],
  choose:'Seleccionar las dos coordenadas',
  same:'Elige dos celdas distintas.',
  straight:'Elige una línea horizontal, vertical o diagonal.',
  cancelled:'Selección cancelada.',
  zero:n=>'0 de '+n+' encontradas.',
};

const generic=new Set(['VERDADERO','FALSO','TRUE','FALSE']);
function validate(raw){
  const words=[],problems=[],seen=new Map();
  const lines=raw.entries.split(/\r\n|\n|\r/);
  const title=raw.title.normalize('NFC').trim()||copy.defaultTitle;
  if([...title].length>100)problems.push({field:'title',message:copy.titleLength});
  if(lines.length>24)return {words,title,problems:[...problems,{field:'entries',message:copy.maximum}]};
  lines.forEach((value,i)=>{
    const word=value.normalize('NFC').trim(),key=normalizeWord(word),line=i+1;
    const excerpt=word.length>40?word.slice(0,40)+'…':word;
    let cause;
    if(!word)cause=copy.blank;
    else if(!/^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+$/u.test(word))cause=copy.alphabet;
    else if(key.length<3||key.length>16)cause=copy.length;
    else if(generic.has(key))cause=copy.generic;
    else if(seen.has(key))cause=copy.duplicate(seen.get(key));
    if(cause)problems.push({field:'entries',line,message:copy.line(line,excerpt,cause)});
    else{seen.set(key,line);words.push(word);}
  });
  if(words.length<3)problems.push({field:'entries',message:copy.minimum});
  return {title,words,problems};
}

async function build({title,words}){
  const course=createP2LRNStudioDocument({title,language:lang});
  const unit=course.children(course.rootId)[0];
  const starter=course.children(unit.id)[0];
  const activity=course.addQuestionnaire(unit.id,{
    title,language:lang,renderer:WORD_SEARCH_RENDERER,
    payload:{
      schema:'https://p2lrn.org/schema/native-questionnaire/0.4.0',
      version:'0.4.0',title,language:lang,grading:{mode:'embedded-key'},
      presentation:{questionMode:'one-at-a-time',shuffleQuestions:false,showFeedback:'after-submit'},
      questions:words.map((word,i)=>({id:'word-'+(i+1),type:'text',prompt:word,required:true,points:1,solution:{acceptedAnswers:[word]}})),
    },
  });
  course.removeActivity(starter.id);
  const {bytes,filename}=await exportP2LRNPackage(course);
  const verified=await openP2LRNPackageBytes(bytes.slice().buffer);
  const saved=verified.entities.get(activity.id);
  const resource=verified.entities.get(saved.resource);
  const receipt=resource.representations.find(rep=>rep.role==='primary');
  const content=await verified.payload(receipt.location.path).read();
  return {bytes,filename,content,activityId:saved.id,contentRoot:verified.manifest.integrity.contentRoot,wordCount:words.length};
}

function node(tag,text){const el=document.createElement(tag);if(text)el.textContent=text;return el;}
function addAccess(mount){
  const table=mount.querySelector('.p2lrn-word-grid');
  const scroll=table.closest('.p2lrn-grid-scroll');
  const status=mount.querySelector('.p2lrn-game-status');
  const rows=Array.from(table.rows,row=>Array.from(row.cells,cell=>cell.querySelector('button')));
  table.setAttribute('role','grid');table.setAttribute('aria-label',copy.board);
  let current=rows[0][0];
  function moveFocus(button,focus=true){
    current.tabIndex=-1;current=button;button.tabIndex=0;
    if(focus)button.focus();
  }
  for(const [r,row] of rows.entries())for(const [c,button] of row.entries()){
    button.tabIndex=button===current?0:-1;
    button.setAttribute('aria-label',copy.cell(r+1,c+1,button.textContent));
    button.setAttribute('aria-pressed','false');
    button.addEventListener('focus',()=>moveFocus(button,false));
  }
  let previousState=new Set();
  function syncSelection(){
    const next=new Set(table.querySelectorAll('.is-start,.is-solved'));
    for(const button of new Set([...previousState,...next])){
      const solved=button.classList.contains('is-solved');
      button.setAttribute('aria-pressed',String(button.classList.contains('is-start')));
      button.setAttribute('aria-label',copy.cell(Number(button.dataset.row)+1,Number(button.dataset.col)+1,button.textContent)+(solved?(en?', found':', encontrada'):''));
    }
    previousState=next;
  }
  const watcher=new MutationObserver(syncSelection);
  watcher.observe(table,{subtree:true,attributes:true,attributeFilter:['class']});
  // Adapt accessible activation to the native renderer's existing two-endpoint
  // interaction. Validation, selected coordinates and scoring remain native.
  function activate(button){
    const init={bubbles:true,composed:true,pointerType:'mouse',clientX:-1,clientY:-1};
    button.dispatchEvent(new PointerEvent('pointerdown',init));
    button.dispatchEvent(new PointerEvent('pointerup',init));
  }
  function clear(){
    const anchor=table.querySelector('.is-start');
    if(anchor){activate(anchor);status.textContent=copy.cancelled;}
  }
  table.addEventListener('click',event=>{
    const button=event.target.closest('button[data-p2lrn-cell]');
    if(button&&event.detail===0)activate(button);
  });
  table.addEventListener('pointerdown',event=>{
    const button=event.target.closest('button[data-p2lrn-cell]');
    if(button&&event.isTrusted)moveFocus(button,event.pointerType!=='touch');
  });
  table.addEventListener('keydown',event=>{
    const button=event.target.closest('button[data-p2lrn-cell]');
    if(!button)return;
    let row=Number(button.dataset.row),col=Number(button.dataset.col);
    switch(event.key){
      case 'ArrowUp':row--;break;
      case 'ArrowDown':row++;break;
      case 'ArrowLeft':col--;break;
      case 'ArrowRight':col++;break;
      case 'Home':col=0;if(event.ctrlKey)row=0;break;
      case 'End':col=rows[row].length-1;if(event.ctrlKey)row=rows.length-1;break;
      case 'Escape':
        if(table.querySelector('.is-start')){
          event.preventDefault();
          event.stopPropagation();
          clear();
        }
        return;
      default:return;
    }
    event.preventDefault();
    row=Math.max(0,Math.min(rows.length-1,row));
    col=Math.max(0,Math.min(rows[row].length-1,col));
    moveFocus(rows[row][col]);
  });
  function select(label,count){
    const l=node('label',label),s=node('select');
    for(let i=1;i<=count;i++){const o=node('option',String(i));o.value=String(i-1);s.append(o);}
    l.append(s);return [l,s];
  }
  const details=node('details'),summary=node('summary',copy.linear);
  const [readerLabel,reader]=select(copy.readRow,rows.length);
  const list=node('p');list.setAttribute('aria-live','polite');
  function readRow(){
    list.textContent=rows[Number(reader.value)].map((button,i)=>copy.col(i+1)+': '+button.textContent).join('; ');
  }
  reader.addEventListener('change',readRow);readRow();
  const controls=node('div');controls.className='p2lrn-builder-coordinates';
  const fields=copy.controls.map((label,i)=>select(label,i%2?rows[0].length:rows.length));
  controls.append(...fields.map(([label])=>label));
  const selectWord=node('button',copy.choose);selectWord.type='button';
  selectWord.addEventListener('click',()=>{
    const [r1,c1,r2,c2]=fields.map(([,input])=>Number(input.value));
    const dr=Math.abs(r2-r1),dc=Math.abs(c2-c1);
    if(!dr&&!dc){status.textContent=copy.same;return;}
    if(dr&&dc&&dr!==dc){status.textContent=copy.straight;return;}
    clear();
    activate(rows[r1][c1]);activate(rows[r2][c2]);
  });
  details.append(summary,readerLabel,list,controls,selectWord);
  const touchHint=node('p',copy.touchHint);touchHint.className='p2lrn-builder-touch-hint';
  scroll.before(details,touchHint);
  return ()=>watcher.disconnect();
}

const decoder=new TextDecoder('utf-8',{fatal:true});
async function render(container,data){
  const runtime=await renderNativeWordSearch({
    container,bytes:data.content,decodeJson:value=>JSON.parse(decoder.decode(value)),
    // Match Player's native seed: the content root verified from this exact archive.
    context:{contentRoot:data.contentRoot,activityId:data.activityId},
  });
  let accessible;
  try{
    accessible=addAccess(container);
    container.querySelector('.p2lrn-game-status').textContent=copy.zero(data.wordCount);
    container.querySelector('.p2lrn-clues h3').textContent=en?'Words to find':'Palabras por encontrar';
  }catch(error){runtime.destroy();throw error;}
  return ()=>{accessible();runtime.destroy();};
}

const root=document.querySelector('[data-p2lrn-word-search]');
if(root)mountActivityBuilder(root,{copy,validate,build,render,focusPreview:stage=>stage.querySelector('[data-p2lrn-cell][tabindex="0"]')?.focus()});
