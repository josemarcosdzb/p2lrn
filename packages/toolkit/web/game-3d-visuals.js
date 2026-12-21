// Optional presentation metadata lives outside questions and answer keys.
import {ASSEMBLY_MAX_ASSET_BYTES, inspectAssemblyGLB} from './assembly-3d-core.js';

export const VISUALS_3D = 'https://p2lrn.org/extension/game-3d/visuals/1';
export const IMAGE_LIMIT = 8 * 1024 * 1024;

export function pieceGroups(question) {
  if (question.assembly3d) return ['items'];
  switch (question.type) {
    case 'ordering': return ['items'];
    case 'matching': return ['left', 'right'];
    case 'classification': return ['items', 'categories'];
    default: return [];
  }
}

export function visualsFor(payload, question) {
  const list = payload.extensions?.[VISUALS_3D];
  if (!Array.isArray(list)) return [];
  const groups = pieceGroups(question);
  return list.filter(v => v?.questionId === question.id && groups.includes(v.group)
    && question[v.group]?.some(item => item.id === v.itemId)
    && ['letters', 'image', 'model'].includes(v.kind));
}

export function updateVisual(payload, question, group, itemId, visual) {
  const existing = payload.extensions?.[VISUALS_3D];
  const list = Array.isArray(existing) ? existing : [];
  const next = list.filter(v => v?.questionId !== question.id || v.group !== group || v.itemId !== itemId);
  if (visual) next.push({...visual, questionId: question.id, group, itemId});
  if (next.length) {
    payload.extensions ??= {};
    payload.extensions[VISUALS_3D] = next;
  } else if (payload.extensions) delete payload.extensions[VISUALS_3D];
}

export function checkGamePng(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const valid = bytes.length >= 33 && bytes.length <= IMAGE_LIMIT
    && view.getUint32(0) === 0x89504e47 && view.getUint32(4) === 0x0d0a1a0a
    && view.getUint32(12) === 0x49484452
    && [16,20].every(offset => view.getUint32(offset) > 0 && view.getUint32(offset) <= 1024);
  if (!valid) throw new Error('Invalid 3D game image');
}

// Only consume bounded, local resources through the package's verified reader.
export async function readPieceAsset(pkg, visual) {
  const {kind,path,size} = visual;
  const types = {image: 'image/png', model: 'model/gltf-binary'};
  if (!['image','model'].includes(kind) || typeof path !== 'string'
      || !/^content\/resources\/[a-f0-9-]+\.(png|glb)$/.test(path)
      || !path.endsWith(kind === 'image' ? '.png' : '.glb')
      || !Number.isInteger(size) || size <= 0 || size > (kind === 'image' ? IMAGE_LIMIT : ASSEMBLY_MAX_ASSET_BYTES))
    throw new Error('Invalid game resource');
  const file = pkg.manifest.files.find(entry => entry.path === path);
  if (file?.mediaType !== types[kind] || file.size !== size) throw new Error('Missing game resource');
  const bytes = await pkg.payload(path).read();
  if (bytes.byteLength !== size) throw new Error('Invalid game resource size');
  if (kind === 'model') inspectAssemblyGLB(bytes);
  else checkGamePng(bytes);
  return bytes;
}
