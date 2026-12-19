import {NATIVE_QUESTIONNAIRE_SCHEMA, validateQuestionnaire} from './questionnaire-core.js';

export const INTERACTIVE_VIDEO_COMPONENT = 'https://p2lrn.org/component/interactive-video';
export const INTERACTIVE_VIDEO_SOURCE_ROLE = 'interactive-video-source';
export const INTERACTIVE_VIDEO_IMAGE_ROLE = 'interactive-video-question-image';
export const INTERACTIVE_VIDEO_TYPES = Object.freeze(['single-choice','multiple-choice','true-false','text','fill-blanks']);
export const INTERACTIVE_VIDEO_MEDIA = Object.freeze(['video/mp4','video/webm','video/ogg']);
export const INTERACTIVE_VIDEO_IMAGES = Object.freeze(['image/jpeg','image/png','image/webp','image/avif','image/gif']);
export const MAX_VIDEO_CUES = 100;
export const MAX_VIDEO_TIME = 172800;
export const MAX_VIDEO_BYTES = 128 * 1024 * 1024;
export const MAX_VIDEO_IMAGE_BYTES = 5 * 1024 * 1024;

const id = value => typeof value === 'string' && /^urn:uuid:[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value);
const seconds = value => Number.isFinite(value) && value >= 0 && value <= MAX_VIDEO_TIME;
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const fields = (value, allowed) => object(value) && Object.keys(value).every(key=>allowed.includes(key));
export const cueTime = value => Math.round(value * 1000) / 1000;

export function markerQuestionnaire(marker, language='es', title='') {
  return {
    schema:NATIVE_QUESTIONNAIRE_SCHEMA,version:'0.4.0',title:title || marker.question?.prompt || 'Pregunta',
    language,grading:{mode:'embedded-key'},
    presentation:{questionMode:'all',showFeedback:marker.feedback?'after-submit':'never'},
    attemptPolicy:{maxAttempts:marker.maxAttempts},
    questions:[{...marker.question,id:marker.id,required:true}],
  };
}

export function validateInteractiveVideoData(value) {
  if (!fields(value,['video','markers']) || (value.video !== null && !id(value.video)) ||
      !Array.isArray(value.markers) || value.markers.length > MAX_VIDEO_CUES) return false;
  const seen=new Set(), times=new Set();
  try {
    for (const mark of value.markers) {
      if (!fields(mark,['id','time','question','required','feedback','maxAttempts','correctTo','incorrectTo','image']) ||
          !id(mark.id) || !seconds(mark.time) || seen.has(mark.id) || times.has(cueTime(mark.time)) ||
          typeof mark.required !== 'boolean' || typeof mark.feedback !== 'boolean' ||
          !Number.isInteger(mark.maxAttempts) || mark.maxAttempts < 1 || mark.maxAttempts > 20 ||
          (mark.correctTo != null && !seconds(mark.correctTo)) || (mark.incorrectTo != null && !seconds(mark.incorrectTo)) ||
          !object(mark.question) || !INTERACTIVE_VIDEO_TYPES.includes(mark.question.type) ||
          (mark.image != null && (!fields(mark.image,['id','alt']) || !id(mark.image.id) ||
            typeof mark.image.alt !== 'string' || !mark.image.alt.trim() || mark.image.alt.length > 500))) return false;
      validateQuestionnaire(markerQuestionnaire(mark));
      seen.add(mark.id);times.add(cueTime(mark.time));
    }
  } catch { return false; }
  return true;
}

export function checkInteractiveVideoFile(bytes, mediaType, role) {
  const video=role===INTERACTIVE_VIDEO_SOURCE_ROLE;
  const types=video?INTERACTIVE_VIDEO_MEDIA:INTERACTIVE_VIDEO_IMAGES;
  const max=video?MAX_VIDEO_BYTES:MAX_VIDEO_IMAGE_BYTES;
  if (!(bytes instanceof Uint8Array) || bytes.length < 12 || bytes.length > max || !types.includes(mediaType))
    throw new Error(video?'Selecciona un vídeo MP4, WebM u Ogg válido de hasta 128 MiB.':'Selecciona una imagen válida de hasta 5 MiB.');
  const at=(s,start=0)=>Array.from(s,(ch,index)=>bytes[start+index]===ch.charCodeAt(0)).every(Boolean);
  const ok=({
    'video/mp4':()=>at('ftyp',4),
    'video/webm':()=>bytes[0]===0x1a&&bytes[1]===0x45&&bytes[2]===0xdf&&bytes[3]===0xa3,
    'video/ogg':()=>at('OggS'),
    'image/jpeg':()=>bytes[0]===255&&bytes[1]===216&&bytes[2]===255,
    'image/png':()=>bytes[0]===137&&at('PNG',1),
    'image/webp':()=>at('RIFF')&&at('WEBP',8),
    'image/avif':()=>at('ftyp',4)&&(at('avif',8)||at('avis',8)),
    'image/gif':()=>at('GIF87a')||at('GIF89a'),
  })[mediaType]();
  if (!ok) throw new Error('El encabezado del archivo no corresponde a su formato multimedia.');
}

export function interactiveVideoAsset(resource, representationId, role) {
  const rep = resource?.representations?.find(item=>item.id===representationId && item.role===role);
  const allow = role===INTERACTIVE_VIDEO_SOURCE_ROLE?INTERACTIVE_VIDEO_MEDIA:INTERACTIVE_VIDEO_IMAGES;
  if (!rep || rep.location?.type!=='embedded' || !allow.includes(rep.mediaType))
    throw new Error('The interactive video asset must be embedded and use a supported format.');
  return rep;
}

export function pendingVideoCue(cues, handled, to, {requiredOnly=false}={}) {
  if (!Number.isFinite(to)) return null;
  return cues.find(cue=>!handled[cue.id]&&cue.time<=to+0.002&&(!requiredOnly||cue.required))??null;
}
