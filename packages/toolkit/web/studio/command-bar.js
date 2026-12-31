import {chromeIcon} from './chrome-icons.js';
import {VISUAL_LAYOUT_BLOCKS,insertVisualLayoutBlock,STUDIO_SHAPES} from './visual-layout.js';
import {styleStudioShapeArt} from './studio-shapes.js';
import {addStudioDropPair,isStudioDropActivity,removeStudioDropPair,setStudioDropBackground,removeStudioDropBackground,mountStudioDropAuthoring,getStudioDropItemText,setStudioDropItemText,setStudioDropItemImage,setStudioDropItemImageAlt,removeStudioDropItemImage} from './studio-drop-activity.js';
import {mountAdvancedStudioTools} from './studio-advanced-tools.js';
import {studioUiText} from './studio-ui-i18n.js';

// Canonical Studio chrome. Both the hosted Studio and @p2lrn/studio mount
// this exact control tree and CSS; platform-specific commands stay adapters.
export const STUDIO_COMMAND_BAR_VERSION='1';
const PALETTE=Object.freeze([
  ['white','Blanco','#ffffff'],['fog','Niebla','#f1f5f9'],
  ['blue','Azul','#eff6ff'],['sand','Arena','#fef3c7']
]);

export const STUDIO_CONTENT_CATALOG=Object.freeze([
  {group:'Contenido',items:[
    ['lesson','Lección','Texto, imágenes, tablas y diseño visual'],
    ['interactive-video','Vídeo interactivo','Pausa el vídeo y plantea preguntas en una actividad con página propia'],
    ['attachment','Adjuntar archivo','Descarga directa en la actividad actual o en una página nueva'],
    ['file','Archivo o multimedia','Inserta imágenes, vídeo, audio y otros archivos'],
    ['url','Recurso web','Añade un enlace a una página o recurso'],
    ['reader','Importar documento','Reader para PDF, DOCX, PPTX y más'],
    ['external','Paquete educativo','SCORM, H5P, QTI, cmi5 y otros perfiles'],
    ['shared-resource','Recurso compartido','Vincula un recurso verificable'],
    ['shared-library','Biblioteca conectada','Selecciona recursos del host']
  ]},
  {group:'Evaluación',items:[
    ['questionnaire','Cuestionario','Preguntas, corrección y seguimiento'],
      ['drag-scored','Arrastrar con puntos','Pregunta de relacionar arrastrando, con puntuacion configurable']
  ]},
  {group:'Juegos',items:[
    ['memory','Memoria','Encuentra parejas'],
    ['matching','Relacionar','Une conceptos y respuestas'],
    ['ordering','Ordenar','Organiza elementos en secuencia'],
    ['classification','Clasificar','Asigna elementos a categorías'],
    ['true-false','Verdadero o falso','Valora afirmaciones'],
    ['fill-blanks','Completar huecos','Rellena espacios vacíos'],
    ['word-search','Sopa de letras','Encuentra términos ocultos'],
    ['crossword','Crucigrama','Resuelve pistas'],
    ['rosco','Rosco','Responde a las pistas del alfabeto'],
    ['3d','Juego 3D','Ordena objetos 3D'],
    ['3d-matching','Relacionar 3D','Conecta objetos 3D'],
    ['3d-classification','Clasificar 3D','Clasifica objetos 3D'],
    ['assembly-3d','Ensamblaje 3D','Monta estructuras y edita destinos por vértices XYZ']
  ]},
  {group:'Colaboración',items:[
    ['live-poll','Votación en directo','Participación conectada al host'],
    ['shared-board','Pizarra compartida','Trabajo colaborativo'],
    ['peer-review','Revisión entre pares','Comentarios entre alumnos']
  ]},
  {group:'Estructura avanzada',items:[
    ['component','Componente nativo','Avisos y líneas temporales'],
    ['composite','Grupo de actividades','Combina actividades existentes']
  ]}
]);

const FONT_FAMILIES=['Arial','Calibri','Georgia','Verdana','Times New Roman'];
const FONT_SIZES=[12,14,16,18,20,24,28,32,40,48,56,64,72,80,96];
const BLOCK_STYLES=[['p','Párrafo'],['h1','Título 1'],['h2','Título 2'],['h3','Título 3'],['blockquote','Cita']];
let instance=0;
const CSS=[
  '.p2lrn-studio-unified{display:block!important;padding:0!important;border:1px solid #dbe2eb!important;border-radius:13px!important;background:#fff!important;box-shadow:0 6px 22px rgba(15,23,42,.06)!important;overflow:visible!important;min-width:0!important;z-index:90!important;isolation:isolate}',
  // On small screens the hosted toolbar used position:static, making its
  // z-index ineffective and letting the lesson overlay the open editor menu.
  '.p2lrn-studio-unified:not(.studio-toolbar){position:relative!important}',
  // A relative hosted toolbar needs top:auto: the legacy sticky top:64px
  // otherwise shifts the toolbar over the Player preview at mobile widths.
  '@media(max-width:900px){.studio-toolbar.p2lrn-studio-unified{position:relative!important;top:auto!important}}',
  '.p2lrn-studio-unified :is(.p2lrn-file-menu,.p2lrn-import-menu,.p2lrn-context-menu)[open]{z-index:200!important}',
  '.p2lrn-studio-unified[hidden]{display:none!important}',
  '.p2lrn-studio-legacy-topbar{display:none!important}',
  '.p2lrn-studio-unified > :not(.p2lrn-studio-ribbon){display:none!important}',
  '.p2lrn-studio-ribbon,.p2lrn-studio-ribbon *{box-sizing:border-box}',
  '.p2lrn-multipart-dialog{width:min(92vw,520px);max-height:85dvh;overflow:auto;border:1px solid #cbd5e1;border-radius:14px;padding:24px;color:#1f2937;background:#fff;box-shadow:0 18px 60px #0f172a30}',
  '.p2lrn-multipart-dialog::backdrop{background:#101828a3}',
  '.p2lrn-multipart-dialog h2{font-size:20px;margin:0 0 12px}',
  '.p2lrn-multipart-dialog p{line-height:1.55;color:#475467}',
  '.p2lrn-multipart-form{display:grid;gap:14px}',
  '.p2lrn-multipart-field{display:grid;gap:7px;font-weight:650}',
  '.p2lrn-multipart-field input{width:100%;min-height:42px;border:1px solid #94a3b8;border-radius:7px;padding:7px 11px}',
  '.p2lrn-multipart-field input:focus-visible{outline:3px solid #2563eb;outline-offset:2px}',
  '.p2lrn-multipart-actions{display:flex;justify-content:flex-end;gap:9px;flex-wrap:wrap}',
  '.p2lrn-multipart-actions button{min-height:40px;padding:7px 14px;border:1px solid #cbd5e1;border-radius:7px;cursor:pointer}',
  '.p2lrn-multipart-actions .p2lrn-primary{background:#1f2937;color:#fff}',
  '.p2lrn-multipart-status{min-height:1.5em;margin:0}',
  '.p2lrn-studio-ribbon{font:500 13px/1.35 Inter,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#1f2937;min-width:0}',
  '.p2lrn-ribbon-top{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:12px 15px;border-bottom:1px solid #e8edf3}',
  '.p2lrn-ribbon-identity{display:flex;align-items:center;gap:10px;min-width:0}',
  '.p2lrn-ribbon-mark{display:grid;place-items:center;flex:none;width:33px;height:33px;border-radius:9px;background:#111827;color:#fff;font-weight:800;letter-spacing:-.08em;font-size:14px}',
  '.p2lrn-ribbon-name{display:grid;gap:1px;min-width:0}',
  '.p2lrn-ribbon-name strong,.p2lrn-ribbon-name h1{font-size:13px;letter-spacing:-.02em}.p2lrn-ribbon-name h1{margin:0;color:inherit;font-family:inherit;font-weight:700;line-height:inherit}',
  '.p2lrn-ribbon-name small{color:#667085;font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:330px}',
  '.p2lrn-ribbon-actions{display:flex;gap:7px;align-items:center;flex-wrap:wrap;justify-content:flex-end}',
  '.p2lrn-studio-ribbon button,.p2lrn-studio-ribbon select,.p2lrn-studio-ribbon input{font:inherit}',
  '.p2lrn-studio-ribbon button,.p2lrn-studio-ribbon .p2lrn-file-menu>summary,.p2lrn-studio-ribbon .p2lrn-import-menu>summary{min-height:34px;display:inline-flex;align-items:center;justify-content:center;gap:6px;border:1px solid #dbe2eb;border-radius:7px;background:#fff;color:#344054;padding:7px 10px;cursor:pointer;text-decoration:none;white-space:nowrap}',
  '.p2lrn-studio-ribbon button:hover:not(:disabled),.p2lrn-studio-ribbon summary:hover{background:#f4f7fa;border-color:#bac6d5}',
  '.p2lrn-studio-ribbon button:focus-visible,.p2lrn-studio-ribbon summary:focus-visible,.p2lrn-studio-ribbon select:focus-visible,.p2lrn-studio-ribbon input:focus-visible{outline:2px solid #4b77bf;outline-offset:2px}',
  '.p2lrn-studio-ribbon button:disabled{opacity:.48;cursor:not-allowed}',
  '.p2lrn-studio-ribbon button.p2lrn-primary{background:#1f2937;color:white;border-color:#1f2937;font-weight:650}',
  '.p2lrn-studio-ribbon button.p2lrn-primary:hover:not(:disabled){background:#344054}',
  '.p2lrn-studio-ribbon button[aria-pressed=true]{background:#eaf1fa;border-color:#b7c9e4;color:#1d4c83}',
  '.p2lrn-ribbon-tabs{display:flex;align-items:center;gap:5px;padding:6px 14px 0;border-bottom:1px solid #e8edf3;overflow-x:auto}',
  '.p2lrn-studio-ribbon .p2lrn-ribbon-tab{background:transparent;border:0;border-bottom:2px solid transparent;border-radius:0;min-height:36px;padding:8px 15px;color:#667085;font-weight:600}',
  '.p2lrn-studio-ribbon .p2lrn-ribbon-tab[aria-selected=true]{color:#243e64;border-bottom-color:#243e64}',
  '.p2lrn-ribbon-panel{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:11px 15px;min-height:64px}',
  '.p2lrn-ribbon-panel[hidden]{display:none!important}',
  '.p2lrn-ribbon-tab[hidden]{display:none!important}',
  '.p2lrn-ribbon-feedback{padding:6px 15px 8px;border-top:1px solid #edf0f4;min-height:28px;font-size:11px;color:#64748b}',
  '.p2lrn-ribbon-modes{display:flex;align-items:center;gap:3px;padding:3px;border:1px solid #dbe2eb;border-radius:9px;background:#f7f9fc;flex:none}',
  '.p2lrn-ribbon-modes button{min-height:32px;padding:7px 12px;border:1px solid transparent;border-radius:6px;background:transparent;color:#475467;white-space:nowrap;font-weight:650}',
  '.p2lrn-ribbon-modes button[aria-pressed=true]{background:#fff;border-color:#cbd6e4;color:#243e64;box-shadow:0 1px 3px rgba(15,23,42,.08)}',
  '.p2lrn-ribbon-group{display:flex;align-items:center;gap:6px;flex-wrap:wrap}',
  '.p2lrn-ribbon-divider{width:1px;height:28px;background:#e5e9f0;flex:none}',
  '.p2lrn-ribbon-field{display:grid;gap:3px;font-size:10px;font-weight:650;color:#667085}',
  '.p2lrn-studio-ribbon select{height:35px;min-width:85px;max-width:155px;border:1px solid #dbe2eb;border-radius:7px;background:#fff;color:#344054;padding:0 7px}',
  '.p2lrn-ribbon-icon{font-weight:750;min-width:34px;padding:6px!important}',
  '.p2lrn-ribbon-icon[data-italic=true]{font-style:italic}',
  '.p2lrn-ribbon-icon[data-underline=true]{text-decoration:underline}',
  '.p2lrn-ribbon-icon[data-strike=true]{text-decoration:line-through}',
  '.p2lrn-ribbon-color{display:flex;align-items:center;gap:4px;min-height:34px;padding:3px 7px;border:1px solid #dbe2eb;border-radius:7px;color:#344054}',
  '.p2lrn-ribbon-color input{width:25px;height:25px;border:0;background:transparent;padding:0;cursor:pointer}',
  '.p2lrn-ribbon-caption{font-size:11px;color:#667085}',
  '.p2lrn-file-menu,.p2lrn-import-menu{position:relative}',
  '.p2lrn-file-menu>summary,.p2lrn-import-menu>summary{list-style:none}',
  '.p2lrn-file-menu>summary::-webkit-details-marker,.p2lrn-import-menu>summary::-webkit-details-marker{display:none}',
  '.p2lrn-file-pop{position:absolute;z-index:100;top:calc(100% + 8px);left:0;display:grid;gap:5px;width:235px;max-width:calc(100vw - 30px);background:#fff;border:1px solid #dbe2eb;border-radius:10px;padding:8px;box-shadow:0 18px 35px rgba(15,23,42,.13)}',
  '.p2lrn-file-pop button{justify-content:flex-start!important;border:0!important;width:100%}',
  '.p2lrn-file-pop label{font-size:11px;color:#667085;display:grid;gap:5px;padding:5px}',
  '.p2lrn-file-pop input{width:100%;min-height:34px;border:1px solid #dbe2eb;border-radius:7px;padding:5px 8px}',
  '.p2lrn-drop-editor>.p2lrn-file-pop{width:min(300px,calc(100vw - 30px));max-height:min(70vh,520px);overflow-y:auto;overscroll-behavior:contain;z-index:300}',
  '.p2lrn-file-pop .p2lrn-menu-separator{border-top:1px solid #edf0f4;margin:3px 0}',
  '.p2lrn-import-menu .add-pop{position:absolute!important;top:calc(100% + 7px)!important;left:0!important;z-index:120!important;width:min(680px,calc(100vw - 38px))!important;max-height:min(76vh,650px);overflow:auto;background:white;border:1px solid #dbe2eb;border-radius:10px;box-shadow:0 20px 45px rgba(15,23,42,.16)}',
  '.p2lrn-activity-picker{width:min(880px,calc(100vw - 28px));max-height:min(86vh,850px);padding:0;border:1px solid #e2e7ee;border-radius:14px;background:#fff;color:#1f2937;box-shadow:0 24px 70px rgba(15,23,42,.22);font:500 13px/1.4 Inter,system-ui,sans-serif}',
  '.p2lrn-activity-picker::backdrop{background:rgba(15,23,42,.34)}',
  '.p2lrn-activity-placement{margin:0 24px 14px;border:1px solid #dbe2eb;border-radius:10px;padding:12px 14px;display:flex;flex-wrap:wrap;gap:8px 20px}',
  '.p2lrn-activity-placement legend{font-weight:700;color:#344054;padding:0 5px}',
  '.p2lrn-activity-placement-choice{display:inline-flex;align-items:center;gap:7px;cursor:pointer}',
  '.p2lrn-activity-placement-choice input{accent-color:#1d4ed8;width:18px;height:18px}',
  '.p2lrn-activity-placement-choice:has(input:disabled){opacity:.45;cursor:not-allowed}',
  '.p2lrn-activity-picker-head{display:flex;justify-content:space-between;align-items:flex-start;gap:14px;padding:22px 24px 14px}',
  '.p2lrn-activity-picker-head h2{margin:0 0 5px;font-size:22px;letter-spacing:-.03em}',
  '.p2lrn-activity-picker-head p{margin:0;color:#667085}',
  '.p2lrn-activity-picker-head button{min-height:35px;padding:7px 11px;border:1px solid #dbe2eb;background:#fff;border-radius:8px;cursor:pointer}',
  '.p2lrn-activity-picker-search{display:block;margin:0 24px 14px;width:calc(100% - 48px);min-height:42px;border:1px solid #dbe2eb;border-radius:8px;padding:8px 13px;font:inherit}',
  '.p2lrn-activity-picker-content{max-height:min(62vh,615px);overflow:auto;padding:0 24px 24px}',
  '.p2lrn-activity-picker-group{padding:13px 0 4px;border-top:1px solid #edf0f4}',
  '.p2lrn-activity-picker-group h3{font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:#64748b;margin:0 0 12px}',
  '.p2lrn-activity-picker-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:9px}',
  '.p2lrn-activity-picker-grid button{display:grid;align-content:start;gap:5px;min-height:81px;text-align:left;padding:12px;border:1px solid #e2e7ee;border-radius:9px;background:#fff;color:#1f2937;cursor:pointer;font:inherit}',
  '.p2lrn-activity-picker-grid button:hover:not(:disabled){border-color:#aabbd1;background:#f7f9fc}',
  '.p2lrn-activity-picker-grid button:focus-visible{outline:2px solid #4b77bf;outline-offset:2px}',
  '.p2lrn-activity-picker-grid button:disabled{opacity:.45;cursor:not-allowed}',
  '.p2lrn-activity-picker-grid button strong{font-size:13px;font-weight:650}',
  '.p2lrn-activity-picker-grid button small{font-size:11px;color:#667085;line-height:1.45}',
  '.p2lrn-activity-picker [hidden]{display:none!important}',
  '.p2lrn-import-menu .add-help{display:none!important}',
  '.p2lrn-shape-picker>.p2lrn-file-pop{width:min(395px,calc(100vw - 34px));grid-template-columns:repeat(6,minmax(0,1fr));max-height:360px;overflow:auto}',
  '.p2lrn-shape-picker .p2lrn-shape-button{display:grid!important;justify-items:center!important;gap:4px!important;padding:6px 2px!important;min-width:0;white-space:normal!important;color:#334155}',
  '.p2lrn-shape-picker .p2lrn-shape-button small{font:500 9px/1.2 system-ui,sans-serif;text-align:center}',
  '.p2lrn-shape-picker .p2lrn-shape-button>span{display:block;flex:none;max-width:100%}',
  '.p2lrn-ribbon-swatch{width:17px;height:17px;display:inline-block;border-radius:5px;border:1px solid #d0d5dd;flex:none}',
  '.p2lrn-studio-workspace{display:grid!important;grid-template-columns:minmax(230px,260px) minmax(0,1fr)!important;gap:12px!important;min-height:630px}',
  '.p2lrn-studio-workspace[hidden]{display:none!important}',
  '.p2lrn-studio-outline{min-width:0;border:1px solid #e2e7ee;border-radius:11px;background:#fff;overflow:auto}',
  '.p2lrn-studio-outline .tree-actions{display:none!important}',
  '.p2lrn-studio-outline nav,.p2lrn-studio-outline[data-tree]{padding:8px!important}',
  '.p2lrn-studio-outline nav button,.p2lrn-studio-outline[data-tree] > button{color:#344054;font-weight:500;font-size:13px;border:0;background:transparent;min-height:35px;border-radius:7px}',
  '.p2lrn-studio-outline nav button:hover,.p2lrn-studio-outline[data-tree] > button:hover{background:#f4f7fa}',
  '.p2lrn-studio-outline nav button[aria-current=true],.p2lrn-studio-outline[data-tree] > button[aria-current=true]{background:#eaf1fa;color:#243e64;font-weight:650}',
  '.p2lrn-studio-canvas{min-width:0;padding:0!important;border:1px solid #e2e7ee;border-radius:11px;background:#f0f3f7;overflow:hidden}',
  '.p2lrn-studio-stage{min-height:0!important;max-height:min(86dvh,1100px);padding:20px;background:#f0f3f7;overflow-x:clip;overflow-y:auto!important;overscroll-behavior-y:contain;scrollbar-gutter:stable}',
  '.p2lrn-studio-sheet{width:100%;max-width:1040px;min-height:520px;margin:0 auto;padding:30px;background:#fff;border:1px solid #e5e9ef;border-radius:9px;box-shadow:0 3px 13px rgba(15,23,42,.045);overflow:visible!important;overflow-wrap:anywhere}',
  '.p2lrn-studio-sheet-head{display:grid;gap:7px;padding-bottom:20px;margin-bottom:22px;border-bottom:1px solid #edf0f4}',
  '.p2lrn-studio-sheet-head h1{font-size:clamp(24px,3vw,35px);font-weight:700;letter-spacing:-.035em;line-height:1.16}',
  '.p2lrn-studio-sheet-head p{font-size:14px;color:#667085}',
  '.p2lrn-studio-sheet-head .studio-entity-type{font-size:10px;font-weight:700;letter-spacing:.07em;text-transform:uppercase;color:#667085}',
  '.p2lrn-studio-outline-title{padding:15px;border-bottom:1px solid #edf0f4;background:#fafbfd;display:grid;gap:4px}',
  '.p2lrn-studio-outline-title small,.p2lrn-studio-outline-title span{font-size:10px;font-weight:700;letter-spacing:.07em;text-transform:uppercase;color:#667085}',
  '.p2lrn-studio-outline-title strong{font-size:13px}',
  '.p2lrn-studio-sheet :is(.studio-wysiwyg,.surface){min-height:360px;font-size:16px;line-height:1.7;color:#253044}',
  '.p2lrn-studio-sheet :is(img,video,table){max-width:100%}',
  '@media(max-width:860px){.p2lrn-studio-workspace{grid-template-columns:minmax(0,1fr)!important}.p2lrn-studio-outline{max-height:260px}.p2lrn-ribbon-top{align-items:flex-start}.p2lrn-studio-stage{padding:12px}.p2lrn-studio-sheet{padding:18px}.p2lrn-ribbon-actions{justify-content:flex-start}}',
  '.p2lrn-outline-toggle{display:none!important}',
  '.p2lrn-ribbon-group[hidden]{display:none!important}',
  '.p2lrn-ribbon-context[hidden],.p2lrn-ribbon-context .p2lrn-ribbon-group[hidden]{display:none!important}',
  '.studio-warning[data-unsaved-warning],.warn[data-warn]{display:flex;align-items:center;gap:7px;margin:7px 0!important;padding:8px 12px!important;border:1px solid #e9dbb7;border-radius:8px;background:#fffaf1;color:#75531b;font-size:12px;line-height:1.35}',
  '.studio-warning[data-unsaved-warning] strong,.warn[data-warn] strong{font-weight:750;flex:none}',
  '.studio-warning[data-unsaved-warning][hidden],.warn[data-warn][hidden]{display:none!important}',
  '.p2lrn-ribbon-context:not([hidden]){overflow:visible!important;flex-wrap:wrap!important;align-items:center}',
  '.p2lrn-ribbon-context .p2lrn-ribbon-group{flex-wrap:wrap!important}',
  '.p2lrn-ribbon-context .p2lrn-context-menu-pop button{white-space:nowrap}',
  '.p2lrn-ribbon-context .p2lrn-context-menu{position:relative;flex:0 0 auto;min-width:0}',
  '.p2lrn-ribbon-context .p2lrn-context-menu>summary{display:inline-flex;align-items:center;justify-content:center;gap:5px;list-style:none;min-height:34px;padding:7px 11px;border:1px solid #d6e0ec;border-radius:7px;background:#fff;color:#344054;font-size:12px;font-weight:650;cursor:pointer;white-space:nowrap}',
  '.p2lrn-ribbon-context .p2lrn-context-menu>summary::-webkit-details-marker{display:none}',
  '.p2lrn-ribbon-context .p2lrn-context-menu>summary::after{content:"⌄";font-size:12px;color:#64748b}',
  '.p2lrn-ribbon-context .p2lrn-context-menu>summary:focus-visible{outline:2px solid #4776b6;outline-offset:2px}',
  '.p2lrn-ribbon-context .p2lrn-context-menu-pop{display:flex;flex-direction:column;gap:4px;position:absolute;top:calc(100% + 5px);left:0;min-width:170px;max-height:360px;overflow:auto;padding:7px;border:1px solid #dce4ef;border-radius:9px;background:#fff;box-shadow:0 14px 32px #14213d25;z-index:80}',
  '.p2lrn-ribbon-context .p2lrn-context-menu:not([open])>.p2lrn-context-menu-pop{display:none!important}',
  '.p2lrn-ribbon-context .p2lrn-context-menu-pop>button{width:100%;justify-content:flex-start;text-align:left;min-height:33px;font-size:12px}',
  '.p2lrn-ribbon-context .p2lrn-context-menu-pop .p2lrn-ribbon-color{width:100%}',
  '.p2lrn-ribbon-context .p2lrn-ribbon-group{flex-shrink:0}',
  '.p2lrn-ribbon-context{display:flex;align-items:center;flex-wrap:wrap;gap:9px;width:100%;flex:1 0 100%;padding:10px 12px;margin:-3px -2px 3px;border:1px solid #dfe6ef;border-radius:9px;background:#f7f9fc}',
  '.p2lrn-ribbon-context-heading{font-size:11px;font-weight:750;color:#344054;white-space:nowrap;margin-right:4px}',
  '.p2lrn-ribbon-context .p2lrn-ribbon-group{flex-wrap:wrap;gap:6px}',
  '.p2lrn-ribbon-context .p2lrn-ribbon-divider{height:25px}',
  '.p2lrn-ribbon-context [data-studio-advanced-action^=delete]{color:#a02d32}',
  '@media(max-width:1200px){.p2lrn-ribbon-panel[aria-labelledby$="-home"]{flex-wrap:wrap;overflow-x:visible}.p2lrn-ribbon-panel[aria-labelledby$="-home"]>.p2lrn-ribbon-group{flex-shrink:0}.p2lrn-ribbon-context{order:9;flex-basis:100%;flex-wrap:nowrap;overflow-x:auto;scrollbar-width:thin;margin:2px 0;padding:8px}.p2lrn-ribbon-context .p2lrn-ribbon-group{flex-wrap:nowrap;flex-shrink:0}}',
  '@media(max-width:740px){.p2lrn-ribbon-panel[aria-labelledby$="-home"]{gap:5px}.p2lrn-ribbon-context{gap:7px}.p2lrn-ribbon-context-heading{font-size:11px}.p2lrn-ribbon-context button{min-height:32px}}',
  '.p2lrn-ribbon-panel{scrollbar-width:thin;scrollbar-color:#c1cfdd transparent}',
  '@media(max-width:1200px){.p2lrn-ribbon-panel{display:flex;flex-wrap:nowrap;overflow-x:auto;overflow-y:hidden;min-height:66px;padding:9px 12px}.p2lrn-ribbon-panel>.p2lrn-ribbon-group,.p2lrn-ribbon-panel>.p2lrn-ribbon-divider,.p2lrn-ribbon-panel>.p2lrn-ribbon-caption{flex-shrink:0}.p2lrn-ribbon-panel .p2lrn-ribbon-group{flex-wrap:nowrap}.p2lrn-ribbon-panel::-webkit-scrollbar{height:6px}.p2lrn-ribbon-panel::-webkit-scrollbar-thumb{border-radius:6px;background:#c1cfdd}}',
  '@media(max-width:860px){.p2lrn-outline-toggle{display:inline-flex!important;margin-left:auto}.p2lrn-studio-workspace:not([data-p2lrn-host-outline=true],[data-outline-open=true]) .p2lrn-studio-outline{display:none!important}.p2lrn-ribbon-identity{width:100%}}',
  '@media(max-width:740px){.p2lrn-ribbon-top{padding:10px 11px;gap:8px}.p2lrn-ribbon-name small{max-width:min(180px,46vw)}.p2lrn-ribbon-identity{flex-basis:100%;width:100%}.p2lrn-ribbon-actions{display:flex;flex-wrap:wrap;justify-content:space-between!important;gap:5px;width:100%}.p2lrn-ribbon-actions>button[data-ui-action=create],.p2lrn-ribbon-actions>button[data-ui-action=open]{display:none!important}.p2lrn-ribbon-actions .p2lrn-ribbon-modes{margin-left:auto}.p2lrn-ribbon-actions>button,.p2lrn-ribbon-actions>details>summary,.p2lrn-ribbon-actions .p2lrn-ribbon-modes button{padding:7px 8px;font-size:12px}.p2lrn-ribbon-tabs{padding:0 8px;gap:1px}.p2lrn-studio-ribbon .p2lrn-ribbon-tab{padding:8px 10px;min-height:36px}.p2lrn-ribbon-panel{gap:8px;padding:8px 10px;min-height:62px}.p2lrn-ribbon-group{gap:5px}.p2lrn-ribbon-feedback{padding:5px 11px;min-height:23px}.p2lrn-studio-stage{padding:10px}.p2lrn-studio-sheet{padding:16px}}',
  // At 320 px the File/Save actions and both editor/learner buttons cannot fit
  // on a single row. Wrap the *actual controls* instead of clipping them.
  '@media(max-width:360px){.p2lrn-ribbon-actions{flex-wrap:wrap!important;justify-content:flex-start!important;min-width:0}.p2lrn-ribbon-actions .p2lrn-ribbon-modes{margin-left:0;max-width:100%;flex-shrink:1}.p2lrn-ribbon-actions .p2lrn-ribbon-modes button{min-height:34px}}',
  '.p2lrn-studio-lesson-properties{margin:0 0 15px;border:1px solid #e3e8f0;border-radius:9px;background:#fafbfd;overflow:hidden}',
  '.p2lrn-studio-lesson-properties>summary{display:flex;align-items:center;gap:9px;flex-wrap:wrap;padding:10px 13px;font:500 12px/1.3 Inter,system-ui,sans-serif;color:#475467;cursor:pointer}',
  '.p2lrn-studio-lesson-properties>summary:focus-visible{outline:2px solid #4776b6;outline-offset:-2px}',
  '.p2lrn-studio-property-label{font-size:10px;text-transform:uppercase;letter-spacing:.045em;font-weight:700;color:#64748b}',
  '.p2lrn-studio-property-name{font-size:12px;font-weight:650;color:#344054;min-width:0;max-width:34ch;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
  '.p2lrn-studio-property-edit{margin-left:auto;font-size:11px;color:#3264a1}',
  '.p2lrn-studio-lesson-properties .p2lrn-studio-sheet-head{padding:13px 15px;margin:0;border-top:1px solid #e3e8f0;border-bottom:0;background:#fff}',
  '.p2lrn-studio-lesson-properties .p2lrn-studio-sheet-head h1{font-size:23px;line-height:1.2}',
  '.p2lrn-ribbon-panel[aria-labelledby$="-home"]{display:flex;flex-direction:column;align-items:stretch;gap:4px;min-width:0}',
  '.p2lrn-core-format-strip{display:flex;align-items:center;flex-wrap:nowrap;gap:9px;max-width:100%;min-width:0;overflow-x:auto;overflow-y:hidden;padding:4px 2px 6px;scrollbar-width:thin;scrollbar-color:#c3cfdd transparent}',
  '.p2lrn-core-format-strip>.p2lrn-ribbon-group{display:flex;flex:0 0 auto;flex-wrap:nowrap;align-items:center}',
  '.p2lrn-core-format-strip>.p2lrn-ribbon-divider{flex:0 0 auto}',
  '.p2lrn-ribbon-context{order:2;min-width:0;max-width:100%;flex:0 0 auto;margin:2px 0 1px}',
  '@media(max-width:1200px){.p2lrn-ribbon-panel[aria-labelledby$="-home"]{flex-wrap:nowrap;overflow:visible}.p2lrn-core-format-strip{width:100%;flex-wrap:nowrap;overflow-x:auto}}',
  '@media(max-width:740px){.p2lrn-ribbon-panel[aria-labelledby$="-home"]{gap:3px;min-height:0}.p2lrn-core-format-strip{gap:7px;padding:2px 0 5px;min-height:44px}.p2lrn-ribbon-context{width:100%;min-height:44px}}',
  '.p2lrn-format-more-toggle{display:none!important}',
  '.p2lrn-format-more-panel{display:flex;align-items:center;gap:7px;min-width:0;flex:0 0 auto}',
  '.p2lrn-format-more-panel>.p2lrn-ribbon-field{flex:0 0 auto}',
  '.p2lrn-format-more-panel>.p2lrn-ribbon-group{display:flex;align-items:center;flex-wrap:nowrap;gap:5px}',
  '@media(max-width:740px){.p2lrn-core-format-strip{display:flex;flex-wrap:wrap;overflow:visible;align-items:center;gap:7px}.p2lrn-core-format-strip>.p2lrn-ribbon-group{flex-shrink:0}.p2lrn-core-format-strip .p2lrn-ribbon-field:first-child select{max-width:105px;min-width:86px}.p2lrn-format-more-toggle{display:inline-flex!important;margin-left:auto;font-size:12px;min-height:34px}.p2lrn-format-more-panel{flex:1 0 100%;width:100%;flex-wrap:wrap;gap:8px;padding:9px 0 2px;border-top:1px solid #e4eaf1}.p2lrn-format-more-panel[data-expanded=false]{display:none!important}.p2lrn-format-more-panel>.p2lrn-ribbon-group{flex-wrap:wrap}.p2lrn-format-more-panel>.p2lrn-ribbon-field{max-width:155px}}',
  '@media(max-width:520px){.p2lrn-ribbon-top{padding:10px}.p2lrn-ribbon-panel{padding:10px}.p2lrn-ribbon-name small{max-width:180px}.p2lrn-ribbon-group{gap:4px}.p2lrn-ribbon-divider{display:none}}'
].join('\n');

const WORKSPACE_CHROME=String.raw`
/* Shared visual workspace in the real hosted and installed editors. */
.p2lrn-ribbon-top{background:linear-gradient(112deg,#0b284a 20%,#123f69 73%,#0b4054);color:#fff;border-radius:12px 12px 0 0;border-bottom-color:#183d60}
.p2lrn-ribbon-mark{background:linear-gradient(135deg,#246cd1,#007e94);border-color:#6fb7d2}
.p2lrn-ribbon-name small{color:#d4e6f9;font-size:12px}
.p2lrn-ribbon-actions>button,.p2lrn-ribbon-actions .p2lrn-file-menu>summary,.p2lrn-ribbon-actions .p2lrn-ribbon-modes>button{color:#eaf4ff;background:#153b5c;border-color:#426889}
.p2lrn-ribbon-actions>button:hover:not(:disabled),.p2lrn-ribbon-actions .p2lrn-file-menu>summary:hover,.p2lrn-ribbon-actions .p2lrn-ribbon-modes>button:hover:not(:disabled){background:#224e72;color:#fff}
.p2lrn-ribbon-actions>button[data-studio-export-shortcut]{background:#6743b8;border-color:#b9a2ff;color:#fff}
.p2lrn-ribbon-actions>button[data-studio-export-shortcut]:hover:not(:disabled){background:#5c31a4}
.p2lrn-ribbon-actions .p2lrn-ribbon-modes>button[aria-pressed=true]{background:#73ebdc;color:#08364b;border-color:#a1f2eb}
.p2lrn-ribbon-actions .p2lrn-ribbon-modes>button[aria-pressed=true]:hover:not(:disabled){background:#6ed8f3;color:#082747}
.p2lrn-ribbon-top :is(button,summary):focus-visible{outline-color:#a9d8ff}
.p2lrn-ribbon-actions .p2lrn-ribbon-modes{background:#103453;border-color:#284e70}
.p2lrn-ribbon-tabs{background:#f6f9fe}
.p2lrn-studio-ribbon .p2lrn-ribbon-tab[aria-selected=true]{color:#10498b;border-bottom-color:#1765c9;background:#e8f2ff}
.p2lrn-studio-icon{display:inline-grid;place-items:center;vertical-align:middle;flex:none;width:24px;height:24px;border-radius:7px;background:#e9f2ff;color:#185ab5}
.p2lrn-studio-icon[data-icon=quiz],.p2lrn-studio-icon[data-icon=puzzle],.p2lrn-studio-icon[data-icon=export]{background:#efe8ff;color:#6235aa}
.p2lrn-studio-icon[data-icon=audio],.p2lrn-studio-icon[data-icon=video],.p2lrn-studio-icon[data-icon=image]{background:#e2f5fb;color:#087285}
.p2lrn-studio-icon[data-icon=package]{background:#fff1df;color:#874800}
.p2lrn-studio-icon .p2lrn-chrome-icon{width:16px;height:16px}
.p2lrn-ribbon-top .p2lrn-ribbon-actions>button>.p2lrn-studio-icon,.p2lrn-ribbon-top .p2lrn-ribbon-actions .p2lrn-ribbon-modes>button>.p2lrn-studio-icon,.p2lrn-ribbon-top .p2lrn-file-menu>summary>.p2lrn-studio-icon{width:17px;height:17px;background:transparent;color:inherit}
.p2lrn-activity-picker-grid button{grid-template-columns:29px minmax(0,1fr);align-content:start;align-items:start;gap:8px;border-color:#d6e2ef;box-shadow:0 2px 5px #163f7008}
.p2lrn-catalog-label{display:grid;min-width:0;gap:4px}
.p2lrn-activity-placement-hint{margin:4px 0 0;color:#475569;font-size:12px}
.p2lrn-activity-picker-grid .p2lrn-studio-icon{width:29px;height:29px;border-radius:9px}
.p2lrn-studio-workspace[data-p2lrn-design] .p2lrn-studio-outline,.p2lrn-studio-workspace[data-p2lrn-design] .p2lrn-studio-canvas{border-color:#dbe7f3;border-radius:15px}
.p2lrn-studio-workspace[data-p2lrn-design] .p2lrn-studio-outline{background:#fff}
.p2lrn-studio-outline :is(.studio-outline-head,.p2lrn-studio-outline-title){background:#f3f8ff;color:#112d4d}
.p2lrn-studio-outline[data-tree] button[data-entity-id],.p2lrn-studio-outline nav button[data-entity-id]{display:flex;align-items:center;gap:6px;min-width:0;padding:6px 7px!important;text-align:start}
.p2lrn-studio-outline[data-tree] button[data-entity-id][aria-current=true],.p2lrn-studio-outline nav button[data-entity-id][aria-current=true]{background:#d6e8ff;color:#123e79;box-shadow:inset 3px 0 #2970ce}
.p2lrn-studio-outline button[data-entity-id]>:is(.title,span:not(.p2lrn-studio-icon)){min-width:0;overflow-wrap:anywhere}
.p2lrn-studio-outline button[data-entity-id]>:is(small,.type){position:absolute!important;width:1px!important;height:1px!important;padding:0!important;overflow:hidden!important;clip-path:inset(50%);white-space:nowrap}
.p2lrn-studio-outline details[data-module-id]>summary{color:var(--studio-ink);font-weight:720;background:#f2f6fc}
.p2lrn-studio-outline details[data-module-id]>summary>.p2lrn-studio-icon{background:transparent;margin-inline:2px 5px}
.p2lrn-studio-workspace[data-p2lrn-design] .p2lrn-studio-stage{background:#edf4fc}
.p2lrn-studio-workspace[data-p2lrn-design] .p2lrn-studio-sheet{border-color:#dce7f3;border-radius:14px;box-shadow:0 1px 3px #18385610,0 10px 24px #1838560d}
.p2lrn-studio-rail,.p2lrn-studio-side{min-width:0}
.p2lrn-studio-rail[hidden],.p2lrn-studio-side[hidden]{display:none!important}
.p2lrn-studio-ribbon[data-p2lrn-insert-home=sidebar] [data-p2lrn-insert-shared]{display:none!important}
.p2lrn-studio-workspace:not([data-p2lrn-insert-home=sidebar]) .p2lrn-studio-side [data-p2lrn-side-duplicate]{display:none!important}
.p2lrn-studio-rail{display:none}
.p2lrn-studio-side{display:grid;align-content:start;gap:8px;grid-column:1/-1}
.p2lrn-studio-side-card{display:grid;align-content:start;gap:10px;padding:11px;background:#fff;border:1px solid #dce8f5;border-radius:13px;font:550 12px/1.35 Inter,system-ui,sans-serif}
.p2lrn-studio-side-card h2{color:var(--studio-ink);font-size:14px;margin:0;padding:2px 3px}
.p2lrn-studio-ribbon[data-p2lrn-hosted=true] .p2lrn-ribbon-panel[aria-labelledby$="-insert"]{display:flex;flex-direction:column;align-items:stretch;overflow:visible}
.p2lrn-studio-ribbon[data-p2lrn-hosted=true] .p2lrn-ribbon-panel[hidden]{display:none!important}
.p2lrn-insertion-line{display:flex;align-items:center;gap:7px;flex-wrap:wrap;min-width:0}
.p2lrn-studio-ribbon .p2lrn-insertion-line .p2lrn-ribbon-group{flex-wrap:wrap;min-width:0}
.p2lrn-studio-ribbon .p2lrn-insertion-line .p2lrn-ribbon-divider{height:25px}
.p2lrn-studio-ribbon[data-p2lrn-hosted=true] .p2lrn-ribbon-context{margin:4px 0 0;padding:8px 10px}
.p2lrn-studio-ribbon[data-p2lrn-hosted=true] .p2lrn-ribbon-context-heading{font-size:12px;font-weight:750}
.p2lrn-inspector-hint{display:none;margin:0;padding:2px 0;color:#52637a;font-size:12px}
.p2lrn-studio-ribbon[data-p2lrn-hosted=true] .p2lrn-ribbon-context[hidden]+.p2lrn-inspector-hint{display:block}
.p2lrn-studio-ribbon[data-p2lrn-hosted=true] [data-p2lrn-diagram-mode=false] [data-p2lrn-diagram-size]{display:none!important}
@media(max-width:740px){
  .p2lrn-studio-ribbon[data-p2lrn-hosted=true] .p2lrn-ribbon-context .p2lrn-ribbon-group{min-width:0}
  .p2lrn-studio-ribbon[data-p2lrn-hosted=true] .p2lrn-context-menu-pop{position:static;max-width:100%;margin-top:4px;box-shadow:none}
}
.p2lrn-studio-shortcuts{display:grid;grid-template-columns:repeat(auto-fit,minmax(125px,1fr));gap:5px}
.p2lrn-studio-side-card button{display:flex;align-items:center;gap:7px;min-width:0;min-height:35px;padding:5px 7px;border:1px solid transparent;border-radius:8px;background:#f8fbff;color:#223f60;font:inherit;text-align:start;cursor:pointer;border-color:#e4edf7;line-height:1.35}
.p2lrn-studio-workspace[data-p2lrn-host-outline=true][data-p2lrn-wide=false]>.p2lrn-studio-rail:not([hidden]):has(.p2lrn-side-catalog-opener){display:flex;grid-column:1/-1;align-items:center;padding:0 2px}
.p2lrn-studio-workspace[data-p2lrn-host-outline=true][data-p2lrn-wide=false]>.p2lrn-studio-rail>button:not(.p2lrn-side-catalog-opener){display:none}
.p2lrn-studio-workspace[data-p2lrn-host-outline=true][data-p2lrn-wide=false] .p2lrn-side-catalog-opener{display:inline-flex;align-items:center;gap:7px;min-height:44px;padding:5px 12px;color:#123d77;background:#e8f2ff;border:1px solid #afc9e6;border-radius:9px;font:700 13px/1.2 system-ui,sans-serif;cursor:pointer}
.p2lrn-studio-side-card button:hover:not(:disabled){border-color:#b4cfed;background:#edf5ff;color:#123d77}
.p2lrn-studio-side-card button:disabled,.p2lrn-studio-rail button:disabled{opacity:.55;cursor:not-allowed}
:is(.p2lrn-studio-rail,.p2lrn-studio-side-card) button:focus-visible{outline:2px solid #2970ce;outline-offset:2px}
@media(min-width:1120px){
  .p2lrn-studio-workspace[data-p2lrn-design][data-p2lrn-preview=false][data-p2lrn-wide=true]{grid-template-columns:90px minmax(155px,215px) minmax(0,1fr) minmax(150px,193px)!important}
  .p2lrn-studio-workspace[data-p2lrn-wide=true]>.p2lrn-studio-rail{display:flex;flex-direction:column;align-self:stretch;gap:5px;min-height:210px;padding:8px 4px;background:#0a2747;border-radius:13px}
  .p2lrn-studio-rail button{display:grid;justify-items:center;align-content:center;gap:4px;padding:7px 3px;min-height:56px;min-width:0;border:1px solid transparent;border-radius:9px;background:transparent;color:#e5f1ff;font:650 10px/1.15 system-ui,sans-serif;text-align:center;overflow-wrap:anywhere;cursor:pointer}
  .p2lrn-studio-rail button:hover:not(:disabled){background:#164a77;border-color:#47759b}
  .p2lrn-studio-rail button:focus-visible{outline-color:#a9d8ff}
  .p2lrn-studio-rail .p2lrn-studio-icon{background:#1d4970;color:#d4eaff}
  .p2lrn-studio-workspace[data-p2lrn-wide=true][data-p2lrn-preview=false]>.p2lrn-studio-rail{grid-column:1}
  .p2lrn-studio-workspace[data-p2lrn-wide=true][data-p2lrn-preview=false]>.p2lrn-studio-outline{grid-column:2}
  .p2lrn-studio-workspace[data-p2lrn-wide=true][data-p2lrn-preview=false]>.p2lrn-studio-canvas{grid-column:3}
  .p2lrn-studio-workspace[data-p2lrn-wide=true][data-p2lrn-preview=false]>.p2lrn-studio-side{grid-column:4}
  .p2lrn-studio-workspace[data-p2lrn-wide=true][data-p2lrn-preview=false]:has(>.p2lrn-studio-outline[hidden])>.p2lrn-studio-canvas{grid-column:2/4}
  .p2lrn-studio-shortcuts{grid-template-columns:minmax(0,1fr)}
}
@media(max-width:740px){
  .p2lrn-ribbon-actions .p2lrn-studio-icon{display:none}
  .p2lrn-studio-side-card button{min-height:40px}
}

.p2lrn-studio-ribbon,.p2lrn-studio-workspace[data-p2lrn-design]{
  --studio-ink:#102f50;
  --studio-line:#d4e2f0;
  --studio-shadow:0 2px 4px #163f7006,0 8px 24px #163f7009;
}
.p2lrn-studio-ribbon{border-color:var(--studio-line);box-shadow:var(--studio-shadow)}
.p2lrn-ribbon-panel .p2lrn-ribbon-field{color:#34516e;font-size:11px}
.p2lrn-ribbon-panel :is(button,select):not(:disabled):hover{border-color:#83add9}
.p2lrn-ribbon-feedback{font-size:12px;color:#405c79;background:#f7fbff}
.p2lrn-ribbon-context,.p2lrn-studio-lesson-properties{background:#f4f9ff;border-color:#d4e4f6}
.p2lrn-studio-lesson-properties>summary{color:#25547f}
.p2lrn-studio-lesson-properties .p2lrn-studio-property-label{color:#395b7e;font-size:12px}
.p2lrn-studio-lesson-properties>summary:hover{background:#e8f3ff}
.p2lrn-studio-lesson-properties>summary:focus-visible{outline:2px solid #1661c5;outline-offset:-3px}
.p2lrn-activity-picker-grid button:hover:not(:disabled){border-color:#80adde;background:#f1f8ff;box-shadow:0 4px 10px #0f467614}
.p2lrn-activity-picker-grid button small{font-size:12px;color:#46627f;line-height:1.45}
.p2lrn-studio-workspace[data-p2lrn-design] :is(.p2lrn-studio-outline,.p2lrn-studio-canvas,.p2lrn-studio-side-card){
  border-color:var(--studio-line);box-shadow:var(--studio-shadow)
}
.p2lrn-studio-workspace[data-p2lrn-design] .p2lrn-studio-stage{
  background-color:#ebf2fa;
  background-image:radial-gradient(#bacfe57a .85px,transparent 1px);
  background-size:16px 16px
}
.p2lrn-studio-outline button[data-entity-id]{line-height:1.38;border-radius:8px}
.p2lrn-studio-outline button[data-entity-id]:hover:not([aria-current=true],:disabled){background:#eff6ff;color:#15467d}
.p2lrn-studio-outline button[data-entity-id][aria-current=true]>.p2lrn-studio-icon{background:#fff;color:#1658b0}
.p2lrn-studio-outline :is(button[data-entity-id],summary):focus-visible{outline:2px solid #185ec1;outline-offset:-2px}
@media(min-width:1120px){
  .p2lrn-studio-workspace[data-p2lrn-wide=true]>.p2lrn-studio-rail{background:linear-gradient(165deg,#0a2747,#123c65 60%,#0b4352)}
  .p2lrn-studio-rail button{font-size:11px;gap:6px;min-height:64px}
  .p2lrn-studio-rail .p2lrn-studio-icon{background:#ffffff18;color:#b1f1f4;width:29px;height:29px;border-radius:9px}
  .p2lrn-studio-rail .p2lrn-chrome-icon{width:18px;height:18px}
}
`;

const COMMAND_ICONS=Object.freeze({create:'plus',open:'unit',openUrl:'link',save:'save',saveDraft:'save',recoverDraft:'unit',
  export:'export',multipart:'package',offline:'export',review:'quiz',edit:'edit',preview:'preview',
  addUnit:'unit',addLesson:'lesson',insertImage:'image',insertVideo:'video'});
const CONTENT_ICONS=Object.freeze({lesson:'lesson',attachment:'file',file:'audio',url:'link',reader:'lesson',external:'package',
  'interactive-video':'video','shared-resource':'link','shared-library':'unit',questionnaire:'quiz',
  'drag-scored':'quiz','live-poll':'people','shared-board':'people','peer-review':'people'});
function withStudioIcon(el,key){
  const badge=el.ownerDocument.createElement('span');
  badge.className='p2lrn-studio-icon';badge.dataset.icon=key;
  badge.append(chromeIcon(el.ownerDocument,key));el.prepend(badge);return el;
}

function node(doc,tag,cls,text){
  const el=doc.createElement(tag);
  if(cls)el.className=cls;
  if(text!==undefined)el.textContent=studioUiText(text,doc);
  return el;
}
function button(doc,label,{title,cls,action,pressed,icon=COMMAND_ICONS[action]}={}){
  const el=node(doc,'button',cls||'',label);
  el.type='button';if(title)el.title=studioUiText(title,doc);if(action)el.dataset.uiAction=action;
  if(pressed!==undefined)el.setAttribute('aria-pressed',String(pressed));
  if(icon)withStudioIcon(el,icon);
  return el;
}
function select(doc,items,label){
  const el=node(doc,'select');el.setAttribute('aria-label',studioUiText(label,doc));
  for(const [key,text] of items){
    const o=node(doc,'option','',text);o.value=String(key);el.append(o);
  }
  return el;
}
export function collapseStudioLessonProperties({header,title}={}){
  if(!header?.parentNode||!title)return null;
  const doc=header.ownerDocument;
  const details=doc.createElement('details');details.className='p2lrn-studio-lesson-properties';
  const summary=doc.createElement('summary');
  withStudioIcon(summary,'settings');
  // <summary> gets its accessible name from the visible lesson label,
  // title and editing hint. Overriding it with an aria-label omitted "Lección"
  // and failed WCAG 2.5.3 (label in name) in both languages.
  const label=doc.createElement('span');label.className='p2lrn-studio-property-label';label.textContent='Propiedades de lección';
  const name=doc.createElement('strong');name.className='p2lrn-studio-property-name';
  const sync=()=>{name.textContent=title.textContent?.trim()||'Lección sin título';};
  sync();title.addEventListener('input',sync);
  const affordance=doc.createElement('span');affordance.className='p2lrn-studio-property-edit';affordance.textContent='Editar título y descripción';
  label.textContent=studioUiText('Lección',doc);affordance.textContent=studioUiText('Editar título y descripción',doc);
  summary.append(label,affordance);
  header.replaceWith(details);details.append(summary,header);
  return details;
}
export function applyUnifiedStudioWorkspace({workspace,outline,canvas,stage,sheet}={}){
  for(const [item,cls] of [[workspace,'p2lrn-studio-workspace'],[outline,'p2lrn-studio-outline'],[canvas,'p2lrn-studio-canvas'],[stage,'p2lrn-studio-stage'],[sheet,'p2lrn-studio-sheet']])
    if(item)item.classList.add(cls);
}
export function mountStudioCommandBar({mount,resolveSurface,actions={},onStatus=()=>{},addContentElement=null,hostOutlineToggle=null}={}){
  if(!mount||typeof resolveSurface!=='function')throw new TypeError('Studio necesita un contenedor y un editor activo.');
  const doc=mount.ownerDocument;
  const root=mount.getRootNode();
  // Hosted Studio consolidates insertion; standalone hosts keep their existing controls.
  const singleInsert=Boolean(hostOutlineToggle);
  const local=(es,en)=>/^en(?:-|$)/i.test(doc.documentElement?.lang??'')?en:es;
  const styleHost=root.nodeType===9?doc.head:root;
  if(!styleHost.querySelector('[data-p2lrn-shared-studio-style]')){
    const style=node(doc,'style');style.dataset.p2lrnSharedStudioStyle=STUDIO_COMMAND_BAR_VERSION;style.textContent=CSS+'\n'+WORKSPACE_CHROME;styleHost.append(style);
  }
  mount.classList.add('p2lrn-studio-unified');
  const bar=node(doc,'div','p2lrn-studio-ribbon');
  if(singleInsert)bar.dataset.p2lrnHosted='true';
  const top=node(doc,'div','p2lrn-ribbon-top');
  const identity=node(doc,'div','p2lrn-ribbon-identity');
  const mark=node(doc,'div','p2lrn-ribbon-mark');mark.append(chromeIcon(doc,'book'));
  const name=node(doc,'div','p2lrn-ribbon-name');
  name.append(node(doc,singleInsert?'h1':'strong','', 'P2LRN Studio'));
  const documentName=node(doc,'small','', 'Editor visual de cursos');
  name.append(documentName);identity.append(mark,name);
  const outlineToggle=button(doc,'Esquema',{title:'Mostrar la estructura del curso',cls:'p2lrn-outline-toggle',icon:'outline'});
  const workspace=root.querySelector('.p2lrn-studio-workspace');
  const outline=workspace?.querySelector('.p2lrn-studio-outline');
  let workspaceChrome=null,outlineObserver=null,workspaceObserver=null;
  if(outline&&workspace&&hostOutlineToggle){
    workspace.dataset.p2lrnHostOutline='true';
  }else if(outline&&workspace){
    if(!outline.id)outline.id='p2lrn-studio-outline';
    outlineToggle.setAttribute('aria-controls',outline.id);
    const sync=()=>outlineToggle.setAttribute('aria-expanded',String(workspace.dataset.outlineOpen==='true'));
    outlineToggle.addEventListener('click',()=>{workspace.dataset.outlineOpen=String(workspace.dataset.outlineOpen!=='true');sync();});
    sync();identity.append(outlineToggle);
  }
  top.append(identity);
  const topActions=node(doc,'div','p2lrn-ribbon-actions');
  const fileMenu=node(doc,'details','p2lrn-file-menu');
  fileMenu.append(withStudioIcon(node(doc,'summary','','Archivo'),'unit'));
  const filePop=node(doc,'div','p2lrn-file-pop');
  const fileItems=[
    ['create','Nuevo curso'],['open','Abrir .p2lrn'],
    ['saveDraft','Guardar borrador local'],
    ['recoverDraft','Recuperar borrador'],['clearDraft','Eliminar borrador…'],
    ['export','Descargar .p2lrn'],
    ['multipart','Dividir paquete (multipart)…'],
    ['offline','Entrega offline'],['review','Revisar entrega']
  ];
  for(const [id,label] of fileItems){
    if(!actions[id])continue;
    if(id==='multipart'){
      const entry=button(doc,studioUiText(label,doc));
      entry.dataset.studioMultipartEntry='true';
      entry.addEventListener('click',openMultipartDialog);
      filePop.append(entry);
    }else filePop.append(button(doc,label,{action:id}));
  }
  if(actions.openUrl){
    const field=node(doc,'label','','Abrir desde URL');
    const url=node(doc,'input');url.type='url';url.placeholder='https://.../curso.p2lrn';
    url.setAttribute('aria-label','URL del curso P2LRN');
    const openUrl=button(doc,'Abrir URL',{action:'openUrl'});
    openUrl.addEventListener('click',()=>{if(url.value.trim())void run('openUrl',url.value.trim());else onStatus('Introduce primero una URL válida.');});
    // Open URL bypasses the generic action router to pass its input.
    openUrl.removeAttribute('data-ui-action');
    field.append(url,openUrl);filePop.append(field);
  }
  fileMenu.append(filePop);
  function openMultipartDialog(){
    fileMenu.open=false;
    if(!hasDocument){onStatus('Abre o crea un curso primero.');return;}
    const t=value=>studioUiText(value,doc);
    const dialog=node(doc,'dialog','p2lrn-multipart-dialog');
    const title=node(doc,'h2','',t('Dividir un recurso grande en partes'));
    title.id='p2lrn-multipart-heading-'+(++instance);
    dialog.setAttribute('aria-labelledby',title.id);
    const info=node(doc,'p','',t('Se descargará un ZIP con el curso .p2lrn y sus partes. Extrae todos los archivos y publícalos juntos. Las partes no son cursos independientes.'));
    const form=node(doc,'form','p2lrn-multipart-form');
    form.noValidate=true;
    const field=node(doc,'label','p2lrn-multipart-field');
    field.append(node(doc,'span','',t('Tamaño de cada parte (MiB)')));
    const size=node(doc,'input');
    size.type='number';size.min='1';size.max='64';size.step='1';size.value='25';size.required=true;
    size.dataset.studioMultipartPartSize='true';
    field.append(size);
    const limits=node(doc,'p','',t('Límites del Player: 256 MiB por recurso, 64 MiB por parte y 512 partes. Requiere publicación HTTP(S) de todas las partes.'));
    const status=node(doc,'p','p2lrn-multipart-status');
    status.setAttribute('role','status');status.setAttribute('aria-live','polite');
    size.addEventListener('input',()=>{status.textContent='';});
    const row=node(doc,'div','p2lrn-multipart-actions');
    const cancel=button(doc,t('Cancelar'));cancel.addEventListener('click',()=>dialog.close());
    const submit=button(doc,t('Generar ZIP multipart'),{cls:'p2lrn-primary'});submit.type='submit';
    row.append(cancel,submit);form.append(field,limits,status,row);
    form.addEventListener('submit',async event=>{
      event.preventDefault();
      const mib=Number(size.value);
      if(!size.checkValidity()||!Number.isSafeInteger(mib)){
        status.textContent=t('Introduce un número entero entre 1 y 64 MiB.');size.focus();return;
      }
      submit.disabled=true;status.textContent=t('Generando y verificando partes…');
      try{await actions.multipart({partSizeMiB:mib});dialog.close();}
      catch(error){status.textContent=String(error?.message??error);onStatus(status.textContent);submit.disabled=false;}
    });
    dialog.append(title,info,form);
    (root.nodeType===9?doc.body:root).append(dialog);
    dialog.addEventListener('close',()=>{dialog.remove();fileMenu.querySelector('summary')?.focus();},{once:true});
    dialog.showModal();size.focus();
  }
  topActions.append(fileMenu);
  const save=button(doc,'Guardar',{action:'save'});
  if(actions.save)topActions.append(save);
  let exportShortcut=null;
  if(actions.export){
    // One Archivo command owns the action; this visible shortcut delegates to it.
    exportShortcut=withStudioIcon(button(doc,'Exportar',{title:'Descargar .p2lrn'}),'export');
    exportShortcut.dataset.studioExportShortcut='true';
    exportShortcut.addEventListener('click',()=>filePop.querySelector('[data-ui-action=export]')?.click());
    topActions.append(exportShortcut);
  }
  // Keep both explicit modes visible. A single toggling label used to make
  // 'Vista alumno' disappear as soon as the student view was selected.
  const edit=button(doc,'Editar',{action:'edit',pressed:true,title:'Volver al editor del curso'});
  const preview=button(doc,'Vista alumno',{action:'preview',pressed:false,title:'Ver el contenido con el Player del alumno'});
  const modes=node(doc,'div','p2lrn-ribbon-modes');
  modes.setAttribute('role','group');modes.setAttribute('aria-label','Modo de visualización');
  if(actions.edit)modes.append(edit);
  if(actions.preview)modes.append(preview);
  if(modes.childElementCount)topActions.append(modes);
  top.append(topActions);bar.append(top);
  const tabs=node(doc,'div','p2lrn-ribbon-tabs');tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','Herramientas de edición');
  const panels=node(doc,'div');
  const tabDefs=[['home','Formato'],['insert','Insertar']];
  const tabControls=[];
  const panelMap=new Map();
  const uid=++instance;
  const activateTab=(id)=>{
    for(const [key,tab] of tabControls){const active=key===id;tab.setAttribute('aria-selected',String(active));tab.tabIndex=active?0:-1;panelMap.get(key).hidden=!active;}
  };
  for(const [id,title] of tabDefs){
    const tab=button(doc,title,{cls:'p2lrn-ribbon-tab',icon:id==='home'?'edit':'plus'});
    tab.setAttribute('role','tab');tab.id='p2lrn-studio-tab-'+uid+'-'+id;
    tab.setAttribute('aria-controls','p2lrn-studio-panel-'+uid+'-'+id);
    const panel=node(doc,'div','p2lrn-ribbon-panel');
    panel.id='p2lrn-studio-panel-'+uid+'-'+id;panel.setAttribute('role','tabpanel');
    panel.setAttribute('aria-labelledby',tab.id);
    tab.addEventListener('click',()=>activateTab(id));
    tab.addEventListener('keydown',(event)=>{
      if(event.key!=='ArrowRight'&&event.key!=='ArrowLeft')return;
      event.preventDefault();
      const index=tabDefs.findIndex(([key])=>key===id);
      const next=tabControls[(index+(event.key==='ArrowRight'?1:-1)+tabDefs.length)%tabDefs.length][1];
      next.focus();next.click();
    });
    tabs.append(tab);panels.append(panel);tabControls.push([id,tab]);panelMap.set(id,panel);
  }
  activateTab('home');bar.append(tabs,panels);
  const feedback=node(doc,'div','p2lrn-ribbon-feedback','Selecciona una lección para editarla.');
  feedback.setAttribute('role','status');feedback.setAttribute('aria-live','polite');bar.append(feedback);
  const home=panelMap.get('home'),insert=panelMap.get('insert');
  const formatStrip=node(doc,'div','p2lrn-core-format-strip');home.append(formatStrip);
  const context=node(doc,'section','p2lrn-ribbon-context');
  context.dataset.studioContextTools='true';context.hidden=true;
  context.setAttribute('aria-label','Propiedades del elemento seleccionado');
  const contextHead=node(doc,'div','p2lrn-ribbon-context-heading','Elemento seleccionado');
  context.append(contextHead);
  const insertionLine=singleInsert?node(doc,'div','p2lrn-insertion-line'):insert;
  if(singleInsert){
    const hint=node(doc,'p','p2lrn-inspector-hint',local('Selecciona un bloque del lienzo para ver sus propiedades.','Select a block on the canvas to see its properties.'));
    insert.append(insertionLine,context,hint);
  }else home.append(context);
  const group=(parent)=>{
    const g=node(doc,'div','p2lrn-ribbon-group');parent.append(g);return g;
  };
  const field=(parent,label,control)=>{
    const f=node(doc,'label','p2lrn-ribbon-field');
    f.append(node(doc,'span','',label),control);parent.append(f);return control;
  };
  const styleGroup=group(formatStrip);
  const block=field(styleGroup,'Párrafo',select(doc,BLOCK_STYLES,'Estilo de párrafo'));
  const font=field(styleGroup,'Fuente',select(doc,FONT_FAMILIES.map(v=>[v,v]),'Tipo de letra'));font.value='Calibri';
  const size=field(styleGroup,'Tamaño',select(doc,FONT_SIZES.map(v=>[v,String(v)]),'Tamaño de letra'));size.value='20';
  formatStrip.append(node(doc,'span','p2lrn-ribbon-divider'));
  const formatGroup=group(formatStrip);
  const formatButtons=[
    ['bold','B','Negrita'],['italic','I','Cursiva'],['underline','U','Subrayado'],['strikeThrough','S','Tachado'],
    ['justifyLeft','≡','Alinear a la izquierda'],['justifyCenter','≣','Centrar'],
    ['justifyRight','☷','Alinear a la derecha'],['insertUnorderedList','• Lista','Lista con viñetas'],
    ['insertOrderedList','1. Lista','Lista numerada'],['undo','↶','Deshacer'],['redo','↷','Rehacer']
  ];
  const commandButtons=new Map();
  for(const [id,label,title] of formatButtons){
    const b=button(doc,label,{title,cls:'p2lrn-ribbon-icon'});
    b.dataset.uiCommand=id;
    if(id==='italic')b.dataset.italic='true';
    if(id==='underline')b.dataset.underline='true';
    if(id==='strikeThrough')b.dataset.strike='true';
    b.addEventListener('mousedown',(event)=>event.preventDefault());
    b.addEventListener('click',()=>applyCommand(id));
    formatGroup.append(b);commandButtons.set(id,b);
  }
  formatStrip.append(node(doc,'span','p2lrn-ribbon-divider'));
  const colorGroup=group(formatStrip);
  for(const [label,value,cmd] of [['Texto','#1f2937','foreColor'],['Resaltar','#fff2ae','hiliteColor']]){
    const wrapper=node(doc,'label','p2lrn-ribbon-color');
    wrapper.append(node(doc,'span','',label));
    const input=node(doc,'input');input.type='color';input.value=value;input.title=label;input.setAttribute('aria-label','Color: '+label);
    input.addEventListener('input',()=>applyCommand(cmd,input.value));
    wrapper.append(input);colorGroup.append(wrapper);
  }
  // One location for ALL text formatting, with an explicit responsive overflow.
  // Move existing control nodes rather than making duplicate command buttons.
  const morePanel=node(doc,'div','p2lrn-format-more-panel');
  const moreToggle=button(doc,'Más formato',{title:'Fuente, tamaño, alineación, listas, colores y deshacer'});
  moreToggle.classList.add('p2lrn-format-more-toggle');
  moreToggle.setAttribute('aria-expanded','false');
  moreToggle.setAttribute('aria-controls','p2lrn-studio-more-'+uid);
  morePanel.id='p2lrn-studio-more-'+uid;morePanel.dataset.expanded='false';
  morePanel.append(font.closest('.p2lrn-ribbon-field'),size.closest('.p2lrn-ribbon-field'));
  for(const [command,control] of commandButtons){
    if(!['bold','italic','underline'].includes(command))morePanel.append(control);
  }
  morePanel.append(colorGroup);
  for(const separator of formatStrip.querySelectorAll(':scope > .p2lrn-ribbon-divider'))separator.remove();
  moreToggle.addEventListener('click',()=>{
    const next=moreToggle.getAttribute('aria-expanded')!=='true';
    moreToggle.setAttribute('aria-expanded',String(next));morePanel.dataset.expanded=String(next);
  });
  formatStrip.append(moreToggle,morePanel);
  const structure=group(insertionLine);
  if(!singleInsert){
  for(const [action,title] of [['addUnit','+ Unidad'],['addLesson','+ Lección']])
    if(actions[action]){
      const control=button(doc,title,{action});control.dataset.p2lrnInsertShared='true';structure.append(control);
    }
  for(const [id,label] of [['insertImage','Imagen'],['insertVideo','Vídeo']]){
    if(actions[id]){
      const control=button(doc,label,{action:id,title:'Insertar '+label.toLowerCase()+' en la lección'});
      control.dataset.p2lrnInsertShared='true';structure.append(control);
    }
  }
  }
  const directInsert=singleInsert?new Map([
    ['unit',{action:'addUnit',label:'Insertar m\u00f3dulo',description:local('Crea una unidad en la estructura del curso.','Add a unit to the course outline.'),icon:'unit'}],
    ['inline-image',{action:'insertImage',label:'Imagen',description:'Insertar imagen en la lecci\u00f3n',icon:'image',needsLesson:true}],
    ['inline-video',{action:'insertVideo',label:'V\u00eddeo',description:'Insertar v\u00eddeo en la lecci\u00f3n',icon:'video',needsLesson:true}]
  ]):new Map();
  let activityDialog=null;
  function openActivityPicker(preferredKind=null){
    if(!hasDocument){onStatus('Crea o abre un curso primero.');return;}
    if(!activityDialog){
      const dialog=node(doc,'dialog','p2lrn-activity-picker');
      dialog.setAttribute('aria-label',studioUiText('Añadir contenido al curso',doc));
      const header=node(doc,'header','p2lrn-activity-picker-head');
      const heading=node(doc,'div');
      heading.append(node(doc,'h2','','Añadir contenido'),node(doc,'p','','Elige una actividad o un recurso para el curso.'));
      const close=button(doc,'Cerrar',{title:'Cerrar el selector de contenido'});
      close.addEventListener('click',()=>dialog.close());
      header.append(heading,close);
      const search=node(doc,'input','p2lrn-activity-picker-search');
      search.type='search';search.placeholder=studioUiText('Buscar lecciones, juegos, preguntas…',doc);
      search.setAttribute('aria-label',studioUiText('Buscar contenido',doc));
      const placement=node(doc,'fieldset','p2lrn-activity-placement');
    const legend=node(doc,'legend','',singleInsert?local('Ubicaci\u00f3n de la actividad','Activity placement'):'\u00bfD\u00f3nde quieres a\u00f1adirlo?');
    placement.append(legend);
    for(const [value,text] of [['same-page','En esta misma p\u00e1gina'],['new-page','En una p\u00e1gina nueva']]){
      const label=node(doc,'label','p2lrn-activity-placement-choice');
      const radio=node(doc,'input');radio.type='radio';radio.name='p2lrn-placement-'+uid;
      radio.value=value;
      label.append(radio,node(doc,'span','',text));placement.append(label);
    }
    if(singleInsert)placement.append(node(doc,'p','p2lrn-activity-placement-hint',local('Imagen y V\u00eddeo se insertan en la lecci\u00f3n abierta.','Image and Video go directly into the open lesson.')));
    const content=node(doc,'div','p2lrn-activity-picker-content');
      const groups=[];
      const directItems=[...directInsert].filter(([,entry])=>typeof actions[entry.action]==='function');
      const catalog=singleInsert?STUDIO_CONTENT_CATALOG.map((category,index)=>{
        // The scored shortcut creates a matching game with a different default
        // point value. Keep that editable in Matching rather than listing twice.
        const items=category.items.filter(([id])=>id!=='drag-scored').map(([id,label,description])=>
          [id,label,id==='matching'?local('Une conceptos y respuestas y ajusta los puntos en el editor.','Match concepts and answers and set the points in the editor.'):description]);
        return {...category,items:index?items:[...directItems.map(([id,item])=>[id,item.label,item.description]),...items]};
      }):STUDIO_CONTENT_CATALOG;
      for(const category of catalog){
        const section=node(doc,'section','p2lrn-activity-picker-group');
        section.append(node(doc,'h3','',category.group));
        const grid=node(doc,'div','p2lrn-activity-picker-grid');
        for(const [id,label,description] of category.items){
          const item=button(doc,'',{title:description});
          item.dataset.activityKind=id;
          const itemText=node(doc,'span','p2lrn-catalog-label');
          itemText.append(node(doc,'strong','',label),node(doc,'small','',description));
          item.replaceChildren(itemText);
          const direct=directInsert.get(id);
          withStudioIcon(item,direct?.icon||CONTENT_ICONS[id]||'puzzle');
          item.addEventListener('click',async()=>{
            if(direct){
              if(direct.needsLesson&&(!surface()||previewMode))return;
              dialog.close();await run(direct.action);return;
            }
            if(typeof actions.addKind!=='function')return;
            const choice=placement.querySelector('input[type=radio]:checked');
            if(id==='interactive-video'&&choice?.value!=='new-page'){
              placement.querySelector('input[value=new-page]').checked=true;
              placement.querySelector('input[value=new-page]').focus();
              onStatus('El v\u00eddeo interactivo se a\u00f1ade en una p\u00e1gina nueva.');return;
            }
            if(!choice){onStatus('Indica si quieres a\u00f1adir el contenido en la p\u00e1gina actual o en una nueva.');return;}
            dialog.close();
            if(id==='attachment'){
              const input=doc.createElement('input');
              input.type='file';
              input.multiple=true;
              const selectedPlacement=choice.value;
              input.addEventListener('change',async()=>{
                try{
                  const files=[...input.files];
                  if(files.length)await actions.addKind(id,{placement:selectedPlacement,files});
                }catch(error){onStatus(String(error?.message??error));}
              },{once:true});
              input.click();
              return;
            }
            try{await actions.addKind(id,{placement:choice.value});}
            catch(error){onStatus(String(error?.message??error));}
          });
          grid.append(item);
        }
        section.append(grid);content.append(section);groups.push(section);
      }
      search.addEventListener('input',()=>{
        const query=search.value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
        for(const section of groups){
          for(const item of section.querySelectorAll('[data-activity-kind]')){
            const name=item.textContent.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
            item.hidden=!name.includes(query);
          }
          section.hidden=![...section.querySelectorAll('[data-activity-kind]')].some(item=>!item.hidden);
        }
      });
      dialog.append(header,placement,search,content);
      (root===doc?doc.body:root).append(dialog);
      activityDialog=dialog;
    }
    for(const item of activityDialog.querySelectorAll('[data-activity-kind]')){
      const direct=directInsert.get(item.dataset.activityKind);
      item.disabled=previewMode||(direct?Boolean(direct.needsLesson&&!surface()):
        typeof actions.canAddKind==='function'&&!actions.canAddKind(item.dataset.activityKind));
    }
    for(const radio of activityDialog.querySelectorAll('input[type=radio]')){
      radio.checked=false;
      radio.disabled=radio.value==='same-page'&&typeof actions.canAddSamePage==='function'&&!actions.canAddSamePage();
    }
    const preferredLabel=directInsert.get(preferredKind)?.label??STUDIO_CONTENT_CATALOG.flatMap(category=>category.items).find(([id])=>id===preferredKind)?.[1];
    if(preferredKind==='interactive-video')activityDialog.querySelector('input[value=new-page]').checked=true;
    activityDialog.querySelector('input[type=search]').value=preferredLabel?studioUiText(preferredLabel,doc):'';
    activityDialog.querySelector('input[type=search]').dispatchEvent(new Event('input',{bubbles:true}));
    activityDialog.showModal();
    activityDialog.querySelector('input[type=search]').focus();
  }
  const catalogInSidebar=Boolean(singleInsert&&workspace&&outline);
  let contentButton=null;
  if(actions.addKind){
    contentButton=button(doc,catalogInSidebar?'Actividades':'A\u00f1adir contenido',{title:catalogInSidebar?'A\u00f1adir contenido al curso':'Lecciones, cuestionarios, juegos y recursos',icon:catalogInSidebar?'puzzle':'plus'});
    if(!singleInsert)contentButton.dataset.p2lrnInsertShared='true';
    else contentButton.dataset.p2lrnOpenCatalog='true';
    contentButton.addEventListener('click',()=>openActivityPicker());
    if(!catalogInSidebar)structure.append(contentButton);
  }else if(addContentElement){
    addContentElement.classList.add('p2lrn-import-menu');
    for(const el of addContentElement.querySelectorAll('[data-help]'))if(!el.title)el.title=el.dataset.help;
    structure.append(addContentElement);
  }else if(actions.addContent)structure.append(button(doc,'Añadir actividad',{action:'addContent'}));
  if(structure.childElementCount)insertionLine.append(node(doc,'span','p2lrn-ribbon-divider'));
  else structure.remove();
  const layouts=group(insertionLine);
  for(const item of VISUAL_LAYOUT_BLOCKS){
    if(item.id==='shape'){
      // Keep the existing one-click Forma command for old courses and UI QA.
      const defaultShape=button(doc,'Forma',{title:'Insertar rectángulo redimensionable'});
      defaultShape.dataset.uiLayout='shape';
      defaultShape.addEventListener('mousedown',event=>event.preventDefault());
      defaultShape.addEventListener('click',()=>addLayout('shape'));
      if(!singleInsert)layouts.append(defaultShape);
      const picker=node(doc,'details','p2lrn-file-menu p2lrn-shape-picker');
      picker.append(node(doc,'summary','',singleInsert?'Forma':'Formas'));
      const grid=node(doc,'div','p2lrn-file-pop');
      grid.setAttribute('role','group');
      grid.setAttribute('aria-label','Tipos de formas geométricas');
      for(const shape of STUDIO_SHAPES){
        const b=button(doc,'',{title:'Insertar '+shape.label,cls:'p2lrn-shape-button'});
        b.dataset.uiLayout='shape:'+shape.id;
        const art=node(doc,'span');
        styleStudioShapeArt(art,shape.id);
        Object.assign(art.style,{width:'26px',height:'21px',minHeight:'21px',maxHeight:'21px',flex:'none',borderBottomWidth:'3px'});
        b.append(art,node(doc,'small','',shape.label));
        b.addEventListener('mousedown',event=>event.preventDefault());
        b.addEventListener('click',()=>{addLayout('shape:'+shape.id);picker.open=false;});
        grid.append(b);
      }
      picker.append(grid);layouts.append(picker);
      continue;
    }
    const b=button(doc,item.label,{title:'Insertar '+item.label.toLowerCase()});
    b.dataset.uiLayout=item.id;
    b.addEventListener('mousedown',(event)=>event.preventDefault());
    b.addEventListener('click',()=>addLayout(item.id));
    layouts.append(b);
  }
  const dropMenu=node(doc,'details','p2lrn-file-menu p2lrn-drop-editor');
  dropMenu.append(node(doc,'summary','','Zonas de arrastre'));
  const dropActions=node(doc,'div','p2lrn-file-pop');
  dropActions.append(node(doc,'p','p2lrn-drop-editor-tip','Selecciona una ficha o un destino para editar su texto e imagen.'));
  for(const [action,label] of [
    ['add','Añadir zona y ficha'],['remove','Eliminar zona seleccionada'],
    ['image','Elegir imagen de fondo'],['remove-image','Quitar imagen de fondo'],
    ['item-image','Poner imagen en la ficha'],['remove-item-image','Quitar imagen de la ficha'],
  ]){
    const b=button(doc,label,{title:label});
    b.addEventListener('mousedown',event=>event.preventDefault());
    b.addEventListener('click',()=>{
      if(action==='image')dropFile.click();
      else if(action==='item-image')dropItemFile.click();
      else void runDropAction(action);
      if(action!=='item-image'&&action!=='image')dropMenu.open=false;
    });
    dropActions.append(b);
  }
  const dropFile=node(doc,'input');dropFile.type='file';
  dropFile.accept='image/png,image/jpeg,image/webp,image/gif,image/avif';
  dropFile.setAttribute('aria-label','Imagen de fondo del ejercicio de arrastre');
  dropFile.hidden=true;
  dropFile.addEventListener('change',async()=>{
    const file=dropFile.files?.[0];dropFile.value='';
    if(file)await runDropAction('image',file);
  });
  const dropItemFile=node(doc,'input');dropItemFile.type='file';
  dropItemFile.accept='image/png,image/jpeg,image/webp,image/gif,image/avif';
  dropItemFile.dataset.p2lrnDropImage='item';
  dropItemFile.setAttribute('aria-label','Imagen de la ficha seleccionada');
  dropItemFile.hidden=true;
  dropItemFile.addEventListener('change',async()=>{
    const file=dropItemFile.files?.[0];dropItemFile.value='';
    if(file)await runDropAction('item-image',file);
  });
  // In-menu labels let the teacher name exact hotspots and their matching
  // draggable items without accidental text editing while moving a zone.
  const dropNameFields=[];
  for(const [key,label] of [['zone','Texto de la zona'],['item','Texto de la ficha'],['alt','Descripción de imagen de la ficha']]){
    const field=node(doc,'label','',label);
    const input=node(doc,'input');input.type='text';input.maxLength=120;
    input.dataset.p2lrnDropName=key;
    input.placeholder='Selecciona una zona de destino';
    input.disabled=true;
    field.append(input);dropActions.append(field);dropNameFields.push(input);
    input.addEventListener('change',()=>{
      const zone=dropAuthoring?.selectedZone;
      const s=surface();
      if(!zone||!s)return;
      const activity=zone.closest('[data-p2lrn-dnd="1"]');
      const tile=[...(activity?.querySelectorAll('[data-p2lrn-dnd-item]')??[])]
        .find(item=>item.dataset.p2lrnDndItem===zone.dataset.p2lrnDndAccept);
      const text=input.value.trim();
      try{
        if(key==='zone'){
          if(!text)throw new Error('El texto de la zona no puede quedar vacío.');
          const label=zone.querySelector('[data-p2lrn-dnd-label]');
          if(!label)throw new Error('Falta la etiqueta de la zona.');
          label.textContent=text;
        }else if(key==='item')setStudioDropItemText(activity,tile,text);
        else setStudioDropItemImageAlt(activity,tile,text);
        changed(s);
      }catch(error){onStatus(error.message);updateDropNameFields(zone);}
    });
  }
  const updateDropNameFields=zone=>{
    for(const input of dropNameFields){
      const activity=zone?.closest?.('[data-p2lrn-dnd="1"]');
      const item=[...(activity?.querySelectorAll('[data-p2lrn-dnd-item]')??[])]
        .find(tile=>tile.dataset.p2lrnDndItem===zone?.dataset.p2lrnDndAccept);
      const kind=input.dataset.p2lrnDropName;
      const image=item?.querySelector('[data-p2lrn-dnd-item-image]');
      const label=zone?.querySelector('[data-p2lrn-dnd-label]');
      input.disabled=kind==='zone'?!label:kind==='item'?!item:!image;
      input.value=kind==='zone'?label?.textContent||'':kind==='item'?getStudioDropItemText(item):image?.alt||'';
    }
  };
  dropMenu.addEventListener('toggle',()=>{if(dropMenu.open)updateDropNameFields(dropAuthoring?.selectedZone);});
  dropActions.append(dropFile,dropItemFile);dropMenu.append(dropActions);layouts.append(dropMenu);
  const colors=group(context);colors.classList.add('p2lrn-object-colors');
  const colorMenu=node(doc,'details','p2lrn-context-menu');colorMenu.dataset.studioContextMenu='fondo';
  const backgroundText=value=>studioUiText(value,doc);
  const colorSummary=node(doc,'summary','',backgroundText('Fondo'));colorSummary.setAttribute('aria-label',backgroundText('Color de fondo del bloque'));
  const colorPop=node(doc,'div','p2lrn-context-menu-pop');
  colorMenu.append(colorSummary,colorPop);colors.append(colorMenu);
  // The preset colors are shortcuts, not a restriction. Native color + hex
  // + alpha permit the full RGB gamut, including a completely clear fill.
  const customColor=node(doc,'div','p2lrn-background-custom');
  const colorLabel=node(doc,'label','p2lrn-ribbon-caption',backgroundText('Color personalizado'));
  const colorPicker=node(doc,'input');colorPicker.type='color';colorPicker.value='#ffffff';
  colorPicker.title=backgroundText('Elegir cualquier color del fondo');
  colorPicker.setAttribute('aria-label',backgroundText('Elegir cualquier color de fondo'));
  colorLabel.append(colorPicker);
  const hexLabel=node(doc,'label','p2lrn-ribbon-caption',backgroundText('Hexadecimal'));
  const hexColor=node(doc,'input');hexColor.type='text';hexColor.value='#ffffff';
  hexColor.maxLength=7;hexColor.spellcheck=false;hexColor.placeholder='#RRGGBB';
  hexColor.setAttribute('aria-label',backgroundText('Color hexadecimal del fondo'));
  hexLabel.append(hexColor);
  const alphaLabel=node(doc,'label','p2lrn-ribbon-caption',backgroundText('Opacidad'));
  const alpha=node(doc,'input');alpha.type='range';alpha.min='0';alpha.max='100';alpha.step='1';alpha.value='100';
  alpha.setAttribute('aria-label',backgroundText('Opacidad del fondo, porcentaje'));
  const alphaText=node(doc,'output','', '100 %');
  alphaLabel.append(alpha,alphaText);
  const commitColor=()=>{
    const hex=hexColor.value.trim();
    if(!/^#[0-9a-f]{6}$/i.test(hex)){onStatus('Utiliza un color hexadecimal válido, como #12ABEF.');return;}
    colorPicker.value=hex;
    const opacity=Number(alpha.value);
    const rgb=[1,3,5].map(index=>parseInt(hex.slice(index,index+2),16));
    const value=opacity===0?'transparent':opacity===100?hex:
      'rgba('+rgb.join(',')+','+(opacity/100)+')';
    colorBlock(value);
    colorMenu.open=false;
  };
  colorPicker.addEventListener('input',()=>{hexColor.value=colorPicker.value;});
  colorPicker.addEventListener('change',commitColor);
  hexColor.addEventListener('change',commitColor);
  alpha.addEventListener('input',()=>{alphaText.textContent=alpha.value+' %';});
  alpha.addEventListener('change',commitColor);
  const clearFill=button(doc,backgroundText('Sin fondo'),{title:backgroundText('Eliminar el fondo del bloque y mostrar lo que hay detrás')});
  clearFill.addEventListener('click',()=>{colorBlock('transparent');colorMenu.open=false;});
  const chooseColor=button(doc,backgroundText('Aplicar color'),{title:backgroundText('Aplicar color y opacidad personalizados')});
  chooseColor.addEventListener('click',commitColor);
  customColor.append(colorLabel,hexLabel,alphaLabel,chooseColor,clearFill);
  colorPop.append(customColor);
  for(const [,label,color] of PALETTE){
    const b=button(doc,label,{title:'Aplicar fondo '+label.toLowerCase()});
    const swatch=node(doc,'span','p2lrn-ribbon-swatch');swatch.style.backgroundColor=color;
    b.prepend(swatch);b.addEventListener('mousedown',(e)=>e.preventDefault());
    b.addEventListener('click',()=>{colorBlock(color);colorMenu.open=false;});colorPop.append(b);
  }

  let savedRange=null,savedSurface=null,lastVisualBlock=null,previewMode=false,hasDocument=false;
  let dropSurface=null,dropAuthoring=null;
  const allowedWithoutDocument=new Set(['create','open','openUrl','recoverDraft','clearDraft','review']);
  function surface(){
    const value=resolveSurface();
    return value?.isContentEditable&&value.dataset?.studioHtmlSurface==='true'?value:null;
  }
  function selection(){
    const rootSelection=root!==doc&&typeof root.getSelection==='function'?root.getSelection():null;
    return rootSelection??doc.getSelection();
  }
  function remember(){
    const s=surface(),sel=selection();
    if(!s||!sel?.rangeCount||!sel.anchorNode||!s.contains(sel.anchorNode))return;
    savedSurface=s;savedRange=sel.getRangeAt(0).cloneRange();
  }
  function restore(s){
    const prior=savedRange&&savedSurface===s&&s.contains(savedRange.commonAncestorContainer)?savedRange.cloneRange():null;
    s.focus();
    const sel=selection();
    if(prior&&sel){sel.removeAllRanges();sel.addRange(prior);}
    return sel;
  }
  function changed(s){
    s.dispatchEvent(new Event('input',{bubbles:true}));
    remember();
  }
  function applyCommand(name,value=null){
    const s=surface();
    if(!s){onStatus('Selecciona una lección HTML para aplicar formato.');return;}
    restore(s);
    const commandDoc=s.ownerDocument;
    if(typeof commandDoc.execCommand!=='function'){onStatus('El navegador no permite aplicar este formato.');return;}
    if(['fontName','fontSize','foreColor','hiliteColor'].includes(name))
      commandDoc.execCommand('styleWithCSS',false,true);
    const ok=commandDoc.execCommand(name,false,name==='fontSize'?'7':value);
    if(!ok){onStatus('No se pudo aplicar '+name+'. Selecciona texto e inténtalo de nuevo.');return;}
    if(name==='fontSize'){
      for(const element of s.querySelectorAll('[style]'))
        if(element.style.fontSize==='xxx-large')element.style.fontSize=value+'px';
      for(const element of [...s.querySelectorAll('font[size="7"]')]){
        const span=commandDoc.createElement('span');span.style.fontSize=value+'px';span.append(...element.childNodes);
        element.replaceWith(span);
      }
    }
    changed(s);
    refreshButtons();
  }
  function ensureDropAuthoring(next){
    // Student preview is read-only, but must not serialize a different lesson.
    // Disposing and remounting the editor changed the ordering of temporary
    // contenteditable/keyboard attributes inside the saved lesson DOM.
    if(previewMode&&dropAuthoring&&dropSurface===surface()){
      dropAuthoring.setEnabled(false);
      return;
    }
    if(dropSurface===next){
      dropAuthoring?.setEnabled(true);
      return;
    }
    dropAuthoring?.dispose();dropAuthoring=null;dropSurface=next;
    if(next)dropAuthoring=mountStudioDropAuthoring({
      surface:next,
      onSelected:updateDropNameFields,
      onChange:()=>{
        dropAuthoring?.selectedZone?.removeAttribute('data-p2lrn-studio-zone-selected');
        changed(next);
      },
    });
  }
  function refreshButtons(){
    const enabled=Boolean(surface())&&!previewMode;
    syncWorkspaceChrome();
    ensureDropAuthoring(enabled?surface():null);
    for(const button of bar.querySelectorAll('[data-ui-action=insertImage],[data-ui-action=insertVideo]'))button.disabled=!enabled;
    for(const b of commandButtons.values())b.disabled=!enabled;
    for(const cmd of ['bold','italic','underline','strikeThrough']){
      const b=commandButtons.get(cmd);if(!b)continue;
      let selected=false;
      try{selected=enabled&&doc.queryCommandState?.(cmd)===true;}catch{}
      b.setAttribute('aria-pressed',String(selected));
    }
    advanced.refresh();
  }
  function addLayout(kind){
    const s=surface();
    if(!s){onStatus('Selecciona una lección HTML para insertar un bloque visual.');return;}
    const anchor=savedSurface===s&&savedRange&&s.contains(savedRange.commonAncestorContainer)?savedRange.commonAncestorContainer:null;
    try{
      const previousTarget=advanced.insertionTarget()||s.__p2lrnMediaInsertionTarget?.()||null;
      const caret=anchor?.nodeType===3?anchor.parentElement:anchor;
      // A selected object must not override a caret that has since moved to
      // another block (especially the trailing paragraph below the activity).
      const targetElement=caret&&previousTarget&&
        !(previousTarget===caret||previousTarget.contains(caret))?null:previousTarget;
      lastVisualBlock=insertVisualLayoutBlock(s,kind,{anchorNode:anchor,targetElement});
      advanced.selectObject(lastVisualBlock);
      onStatus(targetElement?'Elemento insertado dentro del bloque seleccionado.':'Bloque insertado. Selecciónalo para editarlo.');
    }
    catch(error){onStatus(error.message);}
  }
  async function runDropAction(action,file=null){
    const s=surface();
    if(!s){onStatus('Selecciona una lección HTML editable.');return;}
    const zone=dropAuthoring?.selectedZone||null;
    const selection=advanced.current();
    const activity=isStudioDropActivity(selection)?selection:
      zone?.closest?.('[data-p2lrn-dnd="1"]')||
      (isStudioDropActivity(lastVisualBlock)?lastVisualBlock:null);
    if(!activity||!s.contains(activity)){
      onStatus('Primero inserta o selecciona una actividad de arrastrar y soltar.');return;
    }
    try{
      if(action==='add'){
        const count=activity.querySelectorAll('[data-p2lrn-dnd-zone]').length;
        const {zone:newZone}=addStudioDropPair(activity,{x:9+(count%3)*26,y:10+(count%4)*18,width:24,height:22});
        dropAuthoring?.select(newZone);
      }else if(action==='remove'){
        if(!zone){onStatus('Selecciona primero una zona de destino.');return;}
        removeStudioDropPair(activity,zone);dropAuthoring?.select(null);
      }else if(action==='image')await setStudioDropBackground(activity,file);
      else if(action==='remove-image')removeStudioDropBackground(activity);
      else if(action==='item-image'||action==='remove-item-image'){
        const selectedItem=[...activity.querySelectorAll('[data-p2lrn-dnd-item]')]
          .find(item=>item.dataset.p2lrnDndItem===zone?.dataset.p2lrnDndAccept);
        if(!selectedItem)throw new Error('Selecciona una ficha o su zona antes de editar la imagen.');
        if(action==='item-image')await setStudioDropItemImage(activity,selectedItem,file);
        else removeStudioDropItemImage(activity,selectedItem);
        updateDropNameFields(zone);
      }else throw new RangeError('Acción de zonas no reconocida.');
      changed(s);onStatus(action.includes('item-image')?'Imagen de la ficha actualizada.':'Actividad actualizada. Arrastra los bordes de una zona para redimensionarla.');
    }catch(error){onStatus(error.message);}
  }
  function colorBlock(color){
    const s=surface();
    if(!s){onStatus('Selecciona una lección con un bloque visual.');return;}
    let anchor=savedSurface===s&&savedRange&&s.contains(savedRange.commonAncestorContainer)?savedRange.commonAncestorContainer:null;
    if(anchor?.nodeType===3)anchor=anchor.parentElement;
    const block=advanced.current()||anchor?.closest?.('[data-p2lrn-layout]')||lastVisualBlock;
    if(!block||!s.contains(block)){onStatus('Selecciona un bloque visual antes de cambiar su fondo.');return;}
    const art=block.querySelector?.('[data-p2lrn-shape-art]');
    if(art){
      if(['line','curve','wave','curved-arrow'].includes(art.dataset.p2lrnShapeArt)){
        art.style.borderBottomColor=color;
        if(art.dataset.p2lrnShapeArt==='curved-arrow'){
          art.style.borderRightColor=color;
          const tip=art.querySelector('[data-p2lrn-connector-tip]');
          if(tip)tip.style.backgroundColor=color;
        }
      }else art.style.backgroundColor=color;
    }else block.style.backgroundColor=color;
    changed(s);
    onStatus('Diseño del bloque actualizado.');
  }
  async function run(name,...args){
    if(!hasDocument&&!allowedWithoutDocument.has(name)){onStatus('Abre o crea un curso primero.');return;}
    if(typeof actions[name]!=='function')return;
    try{await actions[name](...args);if(name==='preview')setPreviewMode(true);if(name==='edit')setPreviewMode(false);fileMenu.open=false;}
    catch(error){onStatus(String(error?.message??error));}
  }
  bar.addEventListener('click',(event)=>{
    const target=event.target.closest?.('[data-ui-action]');
    if(!target||!bar.contains(target))return;
    const action=target.dataset.uiAction;
    void run(action);
  });
  block.addEventListener('change',()=>applyCommand('formatBlock',block.value));
  font.addEventListener('change',()=>applyCommand('fontName',font.value));
  size.addEventListener('change',()=>applyCommand('fontSize',size.value));
  bar.addEventListener('pointerenter',refreshButtons);
  bar.addEventListener('focusin',refreshButtons);
  doc.addEventListener('selectionchange',remember);
  if(root!==doc)root.addEventListener('selectionchange',remember);
  mount.append(bar);
  const advanced=mountAdvancedStudioTools({bar,root,resolveSurface,onStatus});
  const dismissFileMenu=event=>{if(fileMenu.open&&!fileMenu.contains(event.target))fileMenu.open=false;};
  const dismissFileKeys=event=>{if(event.key==='Escape'&&fileMenu.open){fileMenu.open=false;fileMenu.querySelector('summary')?.focus();event.stopPropagation();}};
  root.addEventListener('pointerdown',dismissFileMenu,true);
  root.addEventListener('keydown',dismissFileKeys,true);
  function setPreviewMode(value){
    previewMode=Boolean(value);
    preview.setAttribute('aria-pressed',String(previewMode));
    edit.setAttribute('aria-pressed',String(!previewMode));
    refreshButtons();
  }
  function setDocument(value,label=''){
    hasDocument=Boolean(value);
    documentName.textContent=label||'Editor visual de cursos';
    for(const b of bar.querySelectorAll('[data-ui-action]')){
      const action=b.dataset.uiAction;
      b.disabled=!hasDocument&&!allowedWithoutDocument.has(action);
    }
    if(contentButton)contentButton.disabled=!hasDocument;
    if(exportShortcut)exportShortcut.disabled=!hasDocument;
    const multipartEntry=filePop.querySelector('[data-studio-multipart-entry]');
    if(multipartEntry)multipartEntry.disabled=!hasDocument;
    refreshButtons();
  }
  if(workspace&&outline){
    const controls=[];
    const option=(parent,label,icon,callback,{kind=null,needsLesson=false,duplicate=false}={})=>{
      const entry=button(doc,label,{icon});if(duplicate)entry.dataset.p2lrnSideDuplicate='true';
      entry.addEventListener('click',callback);parent.append(entry);
      controls.push({entry,kind,needsLesson});return entry;
    };
    const rail=node(doc,'nav','p2lrn-studio-rail');rail.setAttribute('aria-label',studioUiText('Accesos del curso',doc));
    option(rail,'Curso','book',()=>{
      if(hostOutlineToggle){if(outline.hidden)hostOutlineToggle.click();}
      else{
        if(outline.hidden)workspace.querySelector('[data-toggle-outline]')?.click();
        if(workspace.dataset.outlineOpen!=='true')outlineToggle.click();
      }
      (outline.querySelector('[aria-current=true]')??outline.querySelector('button'))?.focus();
    });
    if(actions.addKind){
      if(catalogInSidebar&&contentButton){
        contentButton.classList.add('p2lrn-side-catalog-opener');
        rail.append(contentButton);
      }else if(!singleInsert)option(rail,'Actividades','puzzle',()=>openActivityPicker());
      option(rail,'Cuestionarios','quiz',()=>openActivityPicker('questionnaire'),{kind:'questionnaire'});
      option(rail,'Multimedia','video',()=>openActivityPicker('file'),{kind:'file'});
      option(rail,'Documentos','lesson',()=>openActivityPicker('reader'),{kind:'reader'});
    }
    const panel=node(doc,'aside','p2lrn-studio-side');panel.setAttribute('aria-label',studioUiText('Herramientas de la lecci\u00f3n',doc));
    const content=node(doc,'section','p2lrn-studio-side-card');
    content.append(node(doc,'h2','',singleInsert?local('Atajos','Shortcuts'):'A\u00f1adir contenido'));
    const shortcuts=node(doc,'div','p2lrn-studio-shortcuts');content.append(shortcuts);
    if(actions.addLesson)option(shortcuts,'Lecci\u00f3n de texto','lesson',()=>void run('addLesson'),{duplicate:true});
    if(actions.insertImage)option(shortcuts,'Imagen','image',()=>void run('insertImage'),{needsLesson:true,duplicate:true});
    if(actions.insertVideo)option(shortcuts,'V\u00eddeo','video',()=>void run('insertVideo'),{needsLesson:true,duplicate:true});
    if(actions.addKind){
      option(shortcuts,'V\u00eddeo interactivo','video',()=>openActivityPicker('interactive-video'),{kind:'interactive-video'});
      option(shortcuts,'Audio o archivo','audio',()=>openActivityPicker('file'),{kind:'file'});
      option(shortcuts,'Cuestionario','quiz',()=>openActivityPicker('questionnaire'),{kind:'questionnaire'});
      option(shortcuts,'Paquete educativo','package',()=>openActivityPicker('external'),{kind:'external'});
      if(!singleInsert)option(shortcuts,'M\u00e1s actividades','puzzle',()=>openActivityPicker(),{duplicate:true});
    }
    if(actions.addUnit)option(shortcuts,'Insertar m\u00f3dulo','unit',()=>void run('addUnit'),{duplicate:true});
    let propertyButton=null;
    if(singleInsert){
      for(const entry of shortcuts.querySelectorAll('[data-p2lrn-side-duplicate]'))delete entry.dataset.p2lrnSideDuplicate;
      panel.append(content);
    }else{
      const properties=node(doc,'section','p2lrn-studio-side-card');
      properties.dataset.p2lrnSideDuplicate='true';properties.append(node(doc,'h2','','Propiedades'));
      propertyButton=option(properties,'Propiedades de lecci\u00f3n','settings',()=>{
        const details=workspace.querySelector('.p2lrn-studio-lesson-properties');
        if(!details)return;
        details.open=true;details.querySelector('summary')?.focus();details.scrollIntoView?.({block:'nearest'});
      });
      panel.append(content,properties);
    }
    outline.before(rail);workspace.append(panel);workspace.dataset.p2lrnDesign='true';
    workspaceChrome={rail,panel,controls,propertyButton};
    const resize=()=>{workspace.dataset.p2lrnWide=String(workspace.clientWidth>=1000&&doc.defaultView.matchMedia('(min-width:1120px)').matches);syncWorkspaceChrome();};
    resize();
    if(doc.defaultView?.ResizeObserver){
      workspaceObserver=new doc.defaultView.ResizeObserver(resize);
      workspaceObserver.observe(workspace);
    }
    const decorateOutline=()=>{
      for(const row of outline.querySelectorAll('button[data-entity-id],details[data-module-id]>summary')){
        if(row.firstElementChild?.classList.contains('p2lrn-studio-icon'))continue;
        const type=row.tagName==='SUMMARY'?'unit':row.querySelector('small,.type')?.textContent?.trim();
        withStudioIcon(row,type==='course'?'book':type==='unit'?'unit':'lesson');
      }
    };
    decorateOutline();
    if(doc.defaultView?.MutationObserver){
      outlineObserver=new doc.defaultView.MutationObserver(decorateOutline);
      outlineObserver.observe(outline,{childList:true,subtree:true});
    }
  }
  function syncWorkspaceChrome(){
    if(!workspaceChrome)return;
    const {rail,panel,controls,propertyButton}=workspaceChrome;
    const wide=hasDocument&&!previewMode&&workspace.dataset.p2lrnWide==='true';
    rail.hidden=!hasDocument||previewMode;
    panel.hidden=!hasDocument||previewMode;
    workspace.dataset.p2lrnPreview=String(previewMode);
    const home=!singleInsert&&wide?'sidebar':'ribbon';
    workspace.dataset.p2lrnInsertHome=home;bar.dataset.p2lrnInsertHome=home;
    for(const {entry,kind,needsLesson} of controls){
      entry.disabled=!hasDocument||previewMode||(needsLesson&&!surface())||
        (kind&&typeof actions.canAddKind==='function'&&!actions.canAddKind(kind));
    }
    if(propertyButton)propertyButton.disabled=propertyButton.disabled||!workspace.querySelector('.p2lrn-studio-lesson-properties');
  }
  setDocument(false);
  return {
    element:bar,
    setDocument,
    setPreviewMode,
    setMessage:(message)=>{feedback.textContent=String(message??'');},
    refresh:refreshButtons,
    openTab:activateTab,
    openActivities:openActivityPicker,
    recordChange:advanced.recordChange,
    resetHistory:advanced.resetHistory,
    selectObject:advanced.selectObject,
    selectedObject:()=>advanced.insertionTarget(),
    performObject:advanced.performObject,
    get history(){return advanced.history;},
    dispose(){
      root.removeEventListener('pointerdown',dismissFileMenu,true);
      root.removeEventListener('keydown',dismissFileKeys,true);
      dropAuthoring?.dispose();dropAuthoring=null;dropSurface=null;
      advanced.dispose();
      activityDialog?.remove();
      outlineObserver?.disconnect();workspaceObserver?.disconnect();
      workspaceChrome?.rail.remove();workspaceChrome?.panel.remove();
      if(workspace){delete workspace.dataset.p2lrnDesign;delete workspace.dataset.p2lrnPreview;delete workspace.dataset.p2lrnWide;delete workspace.dataset.p2lrnInsertHome;delete workspace.dataset.p2lrnHostOutline;}
      doc.removeEventListener('selectionchange',remember);
      if(root!==doc)root.removeEventListener('selectionchange',remember);
      bar.remove();
    }
  };
}
