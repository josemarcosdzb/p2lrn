// The assembly mode plugs into the existing questionnaire 3D renderer/runtime.
// Classification answers remain the authoritative, resumable grading contract.
import {toWorld,evaluateAssemblyPlacement,inspectAssemblyGLB,validateAssembly,assemblyPlacementTransform,assemblyVisualCenterOffset,scatterAssemblyStarts,stagedAssemblyVisualTransform} from '../assembly-3d-core.js';
import {playerUiText} from './ui-i18n.js';
import {el} from './game-common.js';

function quaternionTurn(q,axis,degrees){
  const a=degrees*Math.PI/360,c=Math.cos(a),s=Math.sin(a);
  const r=axis==='x'?[s,0,0,c]:axis==='y'?[0,s,0,c]:[0,0,s,c];
  const [x,y,z,w]=q,[a1,b1,c1,d1]=r;
  const result=[w*a1+x*d1+y*c1-z*b1,w*b1-x*c1+y*d1+z*a1,w*c1+x*b1-y*a1+z*d1,w*d1-x*a1-y*b1-z*c1];
  const len=Math.hypot(...result);
  return result.map(v=>v/len);
}
const fromJson=(o)=>structuredClone(o);
const boxId=(id)=>'assembly:'+id;
const zoneId=(id)=>'assembly-target:'+id;
const reasonText={
  'wrong-target':'La pieza no corresponde a ese destino.',
  'prerequisite':'Antes hay que colocar las piezas previas de este montaje.',
  'outside':'La pieza debe situarse dentro de la zona indicada.',
  'rotation':'La orientación de la pieza no coincide con el montaje.',
  'misaligned':'Ajusta el centro de la pieza dentro de la caja de encaje.',
  'outside-volume':'Parte de la pieza queda fuera del volumen de encaje.',
  'scale':'La pieza tiene un tamaño distinto del configurado por el profesor.',
  'invalid-transform':'La posición de la pieza no es válida.',
};

export async function buildAssemblyControls({trial,runtime,scene,status,pkg,onProgress=()=>{}}){
  const config=validateAssembly(trial.scene);
  const expected=new Map(config.links.map(l=>[l.pieceId,l.targetId]));
  const targetById=new Map(config.targets.map(t=>[t.id,t]));
  const pieceById=new Map(config.pieces.map(p=>[p.id,p]));
  const stored=runtime.answer(trial.questionId)?.classifications??{};
  const placements=Object.fromEntries(Object.entries(stored).filter(([id,target])=>expected.get(id)===target));
  const attempt=Number(runtime.state.attemptsCompleted??0)+1;
  const scatterKey='3d:assembly:scatter:'+trial.questionId+':attempt-'+attempt;
  const previouslySaved=runtime.getGameState(scatterKey,null);
  const seed=Number.isInteger(previouslySaved?.seed)&&previouslySaved.seed>=0&&previouslySaved.seed<=0xffffffff
    ?previouslySaved.seed:
    (typeof globalThis.crypto?.getRandomValues==='function'
      ?globalThis.crypto.getRandomValues(new Uint32Array(1))[0]
      :Math.floor(Math.random()*0x100000000));
  if(!previouslySaved&&!runtime.state.completed)runtime.setGameState(scatterKey,{seed});
  const startPositions=scatterAssemblyStarts(config,seed);
  const transforms=new Map(config.pieces.map(p=>[p.id,fromJson(startPositions[p.id])]));
  // Same released-pose rule as ordering/classification. Assembly also keeps
  // the authored orientation and scale for custom glTF geometry.
  const poseKey=`3d:assembly:free-poses:${trial.questionId}:attempt-${attempt}`;
  const savedPoses=runtime.getGameState(poseKey,null);
  const freePoses=new Map();
  const finite=(values,n)=>Array.isArray(values)&&values.length===n&&values.every(Number.isFinite);
  const validPose=pose=>pose&&finite(pose.position,3)&&finite(pose.rotation,4)&&
    finite(pose.scale,3)&&pose.scale.every(value=>value>0&&value<=10000)&&
    pose.position.every(value=>Math.abs(value)<100000)&&
    Math.abs(Math.hypot(...pose.rotation)-1)<0.002;
  function persistFreePose(id,pose){
    if(!pieceById.has(id))return;
    if(validPose(pose))freePoses.set(id,fromJson(pose));
    else freePoses.delete(id);
    runtime.setGameState(poseKey,Object.fromEntries(freePoses));
  }
  let dragging=null;
  const modelBytes=new Map();
  // The GLB origin can be outside the visible part (e.g. the donkey's legs).
  // Cache local bounds once. The support point depends on rotation and scale.
  const boundsById=new Map();
  function support(id,pose){
    const bounds=boundsById.get(id);
    const local={...pose,position:[0,0,0]};
    const center=toWorld(bounds.min.map((v,i)=>(v+bounds.max[i])/2),local);
    const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
    for(const x of [bounds.min[0],bounds.max[0]])
      for(const y of [bounds.min[1],bounds.max[1]])
        for(const z of [bounds.min[2],bounds.max[2]])
        {
          const point=toWorld([x,y,z],local);
          for(let i=0;i<3;i++){
            min[i]=Math.min(min[i],point[i]);
            max[i]=Math.max(max[i],point[i]);
          }
        }
    return {center,minY:-min[1],min,max};
  }
  function aboveFloor(id,pose){
    const {minY}=support(id,pose);
    if(pose.position[1]>=minY)return pose;
    return {...pose,position:[pose.position[0],minY,pose.position[2]]};
  }
  // Match the visible 24 x 26 floor. Keep the centre of oversized
  // models on the platform even when their full bounds cannot fit.
  function onPlatform(position,{min,max,minY,center}){
    const next=[...position];
    next[1]=Math.max(minY,next[1]);
    for(const i of [0,2]){
      const edge=i===0?12:13;
      const lo=-edge-min[i],hi=edge-max[i];
      next[i]=lo>hi?-center[i]:Math.max(lo,Math.min(hi,next[i]));
    }
    return next;
  }
  function freeTransform(id,pose){
    return {...pose,position:onPlatform(pose.position,support(id,pose))};
  }
  function orient(id,pose,rotation){
    const before=support(id,pose).center;
    const next={...pose,rotation};
    const after=support(id,next).center;
    next.position=pose.position.map((v,i)=>v+(before[i]-after[i]));
    return freeTransform(id,next);
  }
  function pointerPosition(position,eye){
    if(!finite(position,3))return dragging.lastPosition;
    const next=position.map((n,i)=>n+dragging.offset[i]);
    if(next[1]<dragging.minY){
      // At ground contact slide along the viewing ray instead of losing
      // pointer alignment below the floor. Keep the original grab offset.
      const plane=dragging.minY-dragging.offset[1];
      if(eye&&eye[1]>plane){
        const t=(eye[1]-plane)/(eye[1]-position[1]);
        for(const i of [0,2])next[i]=eye[i]+t*(position[i]-eye[i])+dragging.offset[i];
      }
      next[1]=dragging.minY;
    }
    return onPlatform(next,dragging);
  }
  let selected=null;
  let sceneLoadWarning='';

  async function embeddedAsset(assetId){
    const asset=config.assets.find(a=>a.id===assetId);
    if(!asset||!pkg?.payload)throw new Error('Recurso de modelo 3D no incorporado al curso');
    if(!modelBytes.has(assetId)){
      modelBytes.set(assetId,(async()=>{
        const bytes=await pkg.payload(asset.path).read();
        const info=inspectAssemblyGLB(bytes);
        if(info.size!==asset.size)throw new Error('Los bytes del modelo no coinciden con los metadatos del curso');
        return bytes;
      })());
    }
    return modelBytes.get(assetId);
  }
  for(const dest of config.targets){
    scene.addCage({
      id:zoneId(dest.id),vertices:dest.vertices,
      position:dest.transform.position,rotation:dest.transform.rotation,scale:dest.transform.scale,
      visibility:dest.visibility,interaction:{kind:'assembly-target',id:dest.id},
    });
  }
  for(const piece of config.pieces){
    const id=boxId(piece.id),transform=transforms.get(piece.id);
    if(piece.assetId){
      try{
        const bytes=await embeddedAsset(piece.assetId);
        await scene.addModel({id,assetId:piece.assetId,bytes,nodeId:piece.nodeId??null,
          position:transform.position,rotation:transform.rotation,scale:transform.scale,
          interaction:{kind:'assembly-piece',id:piece.id}});
      }catch(error){
        sceneLoadWarning=playerUiText('Algún modelo 3D no se pudo cargar. Puedes completar el montaje con los controles accesibles.');
        scene.addBox({id,text:piece.text,position:transform.position,size:[1.2,0.8,1],dynamic:false,physicsEnabled:false,interaction:{kind:'assembly-piece',id:piece.id}});
        console.warn('P2LRN assembly 3D model load blocked:',error);
      }
    }else scene.addBox({id,text:piece.text,position:transform.position,size:[1.2,0.8,1],dynamic:false,physicsEnabled:false,interaction:{kind:'assembly-piece',id:piece.id}});
    const raw=scene.getObjectLocalBounds?.(id);
    const measured=finite(raw?.min,3)&&finite(raw?.max,3)&&raw.min.every((v,i)=>v<=raw.max[i])?raw:null;
    boundsById.set(piece.id,measured??{min:[-0.6,-0.4,-0.5],max:[0.6,0.4,0.5]});
    if(measured){
      try{
        const aligned=stagedAssemblyVisualTransform(transform,measured);
        transforms.set(piece.id,aligned);

      }catch(error){
        console.warn('P2LRN assembly staging pivot adjustment rejected:',error);
      }
    }
    const start=freeTransform(piece.id,transforms.get(piece.id));
    transforms.set(piece.id,start);
    startPositions[piece.id]=fromJson(start);
    scene.setTransform(id,start);
    // Restore free movement AFTER measuring the GLB/pivot; never overwrite
    // a completed placement or trust malformed saved transforms.
    const saved=savedPoses&&Object.hasOwn(savedPoses,piece.id)?savedPoses[piece.id]:null;
    if(!placements[piece.id]&&validPose(saved)){
      const rotation=saved.rotation.map(n=>n/Math.hypot(...saved.rotation));
      const pose=freeTransform(piece.id,{...fromJson(saved),rotation});
      freePoses.set(piece.id,pose);
      transforms.set(piece.id,pose);
      scene.setTransform(id,pose);
    }
  }
  if(config.referenceAssetId){
    try{
      const bytes=await embeddedAsset(config.referenceAssetId);
      await scene.addModel({id:'assembly-reference',assetId:config.referenceAssetId,bytes,
        position:config.referenceTransform?.position??[0,0,0],
        rotation:config.referenceTransform?.rotation??[0,0,0,1],
        scale:config.referenceTransform?.scale??[1,1,1],opacity:0.36});
    }catch(error){console.warn('P2LRN assembly reference model unavailable:',error);sceneLoadWarning=playerUiText('No se pudo cargar el modelo base de referencia.');}
  }

  const panel=el('div',{class:'p2lrn-3d-accessible'});
  const instruction=el('p',{class:'p2lrn-game-description'},playerUiText('Todas las piezas empiezan separadas y desordenadas fuera de las cajas. Arrastra cada pieza a su destino en esta misma vista 3D. Puedes girar la escena y acercar la cámara.'));
  const rows=el('div',{class:'p2lrn-q-fields'});
  const controls=el('div',{class:'p2lrn-game-actions'});
  const pieceSelect=el('select',{'aria-label':playerUiText('Pieza que vas a colocar')});
  const targetSelect=el('select',{'aria-label':playerUiText('Zona donde colocar la pieza')});
  for(const p of config.pieces)pieceSelect.append(el('option',{value:p.id},p.text));
  for(const t of config.targets)targetSelect.append(el('option',{value:t.id},t.text));
  const rotateInfo=el('p',{class:'p2lrn-game-description'},playerUiText('Gira la pieza por ejes de 15 grados:'));
  const rotateButtons=el('div',{class:'p2lrn-game-actions'});
  const progress=el('p',{class:'p2lrn-game-description',role:'status','aria-live':'polite'});
  const placeButton=el('button',{type:'button',class:'p2lrn-game-button'},playerUiText('Colocar pieza'));
  const resetButton=el('button',{type:'button',class:'p2lrn-game-button'},playerUiText('Restaurar orientación'));
  const restartButton=el('button',{type:'button',class:'p2lrn-game-button'},playerUiText('Reiniciar pieza'));
  const frameButton=el('button',{type:'button',class:'p2lrn-game-button'},playerUiText('Centrar montaje'));
  const allPlaced=()=>Object.keys(placements).length===config.pieces.length;
  const activeId=()=>selected??pieceSelect.value;
  function setText(value){status.textContent=playerUiText(value);}
  function update(){
    progress.textContent=playerUiText('Piezas colocadas: ')+Object.keys(placements).length+'/'+config.pieces.length;
    rows.replaceChildren();
    for(const p of config.pieces){
      const row=el('div',{class:'p2lrn-q-field'});
      row.append(el('span',{},p.text));
      row.append(el('strong',{},placements[p.id]?playerUiText('Encajada'):playerUiText('Pendiente')));
      rows.append(row);
    }
    const locked=runtime.state.completed||allPlaced();
    placeButton.disabled=locked||Boolean(placements[activeId()]);
    resetButton.disabled=locked||Boolean(placements[activeId()]);
    restartButton.disabled=locked||Boolean(placements[activeId()]);
    rotateButtons.querySelectorAll('button').forEach(b=>{b.disabled=locked||Boolean(placements[activeId()]);});
    if(allPlaced())setText('Montaje completado. Puedes finalizar la actividad.');
  }
  function releaseSelected(){
    if(selected===null)return;
    const id=selected,live=scene.getTranslation?.(boxId(id));
    scene.carry(boxId(id),false);
    if(!placements[id]&&finite(live,3)){
      // Use the last rendered position, not the old authored transform.
      // This is the same click-to-carry/release contract as ordering and
      // classification, but keeps the assembly mesh's rotation and scale.
      const next=freeTransform(id,{...transforms.get(id),position:[...live]});
      scene.setTransform(boxId(id),next);
      transforms.set(id,next);
      persistFreePose(id,next);
    }
    scene.highlight(boxId(id),false);
    selected=null;
  }
  function choosePiece(id,{carry=false}={}){
    if(!pieceById.has(id)||runtime.state.completed||placements[id])return false;
    if(selected!==null&&(selected!==id||!carry))releaseSelected();
    selected=id;pieceSelect.value=id;
    scene.highlight(boxId(id),true);
    if(carry)scene.carry(boxId(id),true,support(id,transforms.get(id)));
    setText('Pieza seleccionada. Oriéntala y selecciona su destino.');
    update();return true;
  }
  function place(id,targetId,{draggedPosition=null,projectedPosition=null}={}){
    if(runtime.state.completed||!pieceById.has(id)||placements[id])return false;
    const target=targetById.get(targetId);
    if(!target){setText('Selecciona un destino válido.');return false;}
    const desired=assemblyPlacementTransform(config,id);
    const current=transforms.get(id);
    // Accessible selection uses the authored visual fitting pose, with the
    // student's own orientation/scale. Physical dragging must validate its
    // ACTUAL released location; it may never teleport to the answer first.
    const placement={
      position:draggedPosition?[...draggedPosition]:[...desired.position],
      rotation:[...current.rotation],scale:[...current.scale],
    };
    let result=evaluateAssemblyPlacement(config,id,targetId,placement,placements);
    // A flat screen cannot supply depth. Only a pointer hit on the correct
    // cage supplies a second depth, while the actual screen alignment and
    // all existing orientation, size and prerequisite checks still apply.
    if(projectedPosition&&['outside','misaligned','outside-volume'].includes(result.reason))
      result=evaluateAssemblyPlacement(config,id,targetId,{...placement,position:projectedPosition},placements);
    if(!result.ok){setText(reasonText[result.reason]??'La pieza no encaja.');return false;}
    placements[id]=targetId;
    persistFreePose(id,null);
    const snap=aboveFloor(id,fromJson(result.snap));
    transforms.set(id,snap);
    runtime.applyPatch(trial.questionId,{kind:'classification-set',itemId:id,categoryId:targetId});
    onProgress();
    scene.carry(boxId(id),false);
    scene.highlight(boxId(id),false);
    scene.setTransform(boxId(id),snap);
    selected=null;
    const next=config.pieces.find(p=>!placements[p.id]);
    if(next)pieceSelect.value=next.id;
    setText('Pieza encajada correctamente.');
    update();return true;
  }
  function restore(id){
    const p=pieceById.get(id);if(!p||placements[id])return;
    const transform=transforms.get(id);
    scene.carry(boxId(id),false);
    scene.setTransform(boxId(id),transform);
  }

  for(const [axis,label] of [['x','X'],['y','Y'],['z','Z']]){
    for(const turn of [-15,15]){
      const button=el('button',{type:'button',class:'p2lrn-game-button'},label+(turn<0?' −15°':' +15°'));
      button.addEventListener('click',()=>{
        const id=activeId();if(!id||runtime.state.completed||placements[id])return;
        scene.stopAssemblyPickup?.();
        choosePiece(id);
        const transform=transforms.get(id);
        const next=orient(id,transform,quaternionTurn(transform.rotation,axis,turn));
        transforms.set(id,next);
        scene.setTransform(boxId(id),next);
        persistFreePose(id,next);
        setText('Orientación actualizada en eje '+label+'.');
      });
      rotateButtons.append(button);
    }
  }
  pieceSelect.addEventListener('change',()=>{
    scene.stopAssemblyPickup?.();
    choosePiece(pieceSelect.value);
  });
  placeButton.addEventListener('click',()=>{
    const id=activeId();
    scene.stopAssemblyPickup?.();
    if(id)place(id,targetSelect.value);
  });
  resetButton.addEventListener('click',()=>{
    const id=activeId(),piece=pieceById.get(id);if(!piece||placements[id])return;
    scene.stopAssemblyPickup?.();
    const current=transforms.get(id);
    // Reset orientation only. Moving a piece must never be undone by this action.
    const next=orient(id,current,[...startPositions[id].rotation]);
    transforms.set(id,next);scene.setTransform(boxId(id),next);
    persistFreePose(id,next);
    setText('Orientación restaurada.');
  });
  restartButton.addEventListener('click',()=>{
    const id=activeId();if(!pieceById.has(id)||placements[id])return;
    scene.stopAssemblyPickup?.();
    transforms.set(id,fromJson(startPositions[id]));
    scene.setTransform(boxId(id),transforms.get(id));
    persistFreePose(id,null); // The explicit restart discards the free pose.
    setText('Pieza reiniciada.');
  });
  const assemblyObjects=[
    ...config.targets.map(t=>zoneId(t.id)),
    ...config.pieces.map(p=>boxId(p.id)),
    ...(config.referenceAssetId?['assembly-reference']:[]),
  ];
  frameButton.addEventListener('click',()=>{
    scene.stopAssemblyPickup?.();
    scene.frameObjects?.(assemblyObjects,{padding:1.28});
    setText('Vista del montaje centrada.');
  });
  controls.append(pieceSelect,targetSelect,placeButton,resetButton,restartButton,frameButton);
  panel.append(instruction,controls,rotateInfo,rotateButtons,progress,rows);
  for(const [id,target] of Object.entries(placements)){
    const t=targetById.get(target);
    if(t)scene.setTransform(boxId(id),aboveFloor(id,assemblyPlacementTransform(config,id)??t.transform));
  }
  scene.frameObjects?.(assemblyObjects,{padding:1.28});
  if(sceneLoadWarning)panel.prepend(el('p',{class:'p2lrn-game-description',role:'alert'},sceneLoadWarning));
  update();
  return {
    panel,
    summary:sceneLoadWarning||playerUiText('Elige una pieza y colócala dentro de la estructura.'),
    drag(meta,phase,{position=null,eye=null,target=null,targetAlternatives=[]}={}){
      if(meta.kind!=='assembly-piece')return false;
      const id=meta.id;
      if(phase==='start'){
        if(!choosePiece(id))return false;
        const from=transforms.get(id);
        dragging={id,...support(id,from),original:fromJson(from),lastPosition:[...from.position],
          offset:position?from.position.map((n,i)=>n-position[i]):[0,0,0]};
        return true;
      }
      if(!dragging||dragging.id!==id)return false;
      if(phase==='pick'){
        setText('Pieza en mano. Mueve el cursor y vuelve a pulsar para soltarla.');
        return true;
      }
      if(phase==='move'){
        if(position){
          const moving=pointerPosition(position,eye);
          if(moving.every(Number.isFinite)&&moving.some((n,i)=>Math.abs(n-dragging.lastPosition[i])>1e-6)){
            dragging.lastPosition=moving;
            scene.setTranslation(boxId(id),moving);
          }
        }
        return true;
      }
      if(phase==='end'){
        // The piece stays where it was released. Only a valid physical
        // placement into a target can snap it; a missed drop is NOT a reset.
        const finalPosition=pointerPosition(position,eye);
        const current={...dragging.original,position:[...finalPosition]};
        transforms.set(id,current);
        scene.setTransform(boxId(id),current);
        persistFreePose(id,current);
        // The cages can overlap in perspective. A front cage must not
        // hide the correct cage when the actual pointer ray hits both.
        const expectedTarget=expected.get(id);
        const dropTarget=targetAlternatives.find(t=>t.id===expectedTarget)??target;
        const overTarget=dropTarget?.kind==='assembly-target';
        let projectedPosition=null;
        if(overTarget&&dropTarget.id===expectedTarget&&scene.projectAssemblyDepth){
          const desired=assemblyPlacementTransform(config,id);
          const currentOffset=assemblyVisualCenterOffset(config,id,current);
          const desiredOffset=assemblyVisualCenterOffset(config,id,desired);
          const worldCenter=finalPosition.map((n,i)=>n+currentOffset[i]);
          const targetCenter=desired.position.map((n,i)=>n+desiredOffset[i]);
          const centerAtDepth=scene.projectAssemblyDepth(worldCenter,targetCenter);
          if(finite(centerAtDepth,3))projectedPosition=centerAtDepth.map((n,i)=>n-currentOffset[i]);
        }
        const completed=overTarget&&place(id,dropTarget.id,{draggedPosition:finalPosition,projectedPosition});
        scene.highlight(boxId(id),false);
        selected=null;
        if(!completed&&!overTarget)setText('Pieza desplazada. Sigue acercándola a su destino.');
        // Every completed pointer gesture releases the piece; selecting
        // another may not move the old one or leave it attached to the hand.
        dragging=null;update();
        return true;
      }
      if(phase==='cancel'){
        // An interrupted pointer gesture is a release, NOT a teleport.
        const current={...dragging.original,position:[...dragging.lastPosition]};
        transforms.set(id,current);
        scene.setTransform(boxId(id),current);
        persistFreePose(id,current);
        scene.highlight(boxId(id),false);selected=null;dragging=null;
        setText('Pieza soltada donde la has dejado.');
        update();
        return true;
      }
      return false;
    },
    interact(meta){
      if(runtime.state.completed)return true;
      if(meta.kind==='scene-empty'){
        if(selected!==null){
          releaseSelected();
          setText('Pieza soltada donde la has dejado.');
          update();
        }
        return true;
      }
      if(meta.kind==='assembly-piece'){choosePiece(meta.id,{carry:true});return true;}
      if(meta.kind==='assembly-target'){
        if(!selected){setText('Selecciona una pieza antes de elegir destino.');return true;}
        place(selected,meta.id);return true;
      }
      return false;
    },
  };
}
