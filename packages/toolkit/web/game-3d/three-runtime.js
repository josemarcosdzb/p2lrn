import {makeStand,makeTile,makePicture,makeLetters,fitModel,mountainSky} from './presentation.js';
import * as THREE from '../vendor/three.module.js';
import {GLTFLoader} from '../vendor/loaders/GLTFLoader.js';
import {clone as cloneRig} from '../vendor/utils/SkeletonUtils.js';
import {createRapierPhysicsWorld} from './physics/rapier-adapter.js';
import {createNoPhysicsWorld} from './physics/no-physics.js';

const PALETTE=['#38bdf8','#a78bfa','#34d399','#f59e0b','#fb7185','#22d3ee','#c084fc'];

function createRopeState(from,to,total=24){
  const count=Math.max(12,Math.floor(total));
  const current=new Float32Array(count*3);
  const previous=new Float32Array(count*3);
  const distance=from.distanceTo(to);
  const segment=Math.max(0.12,(distance*1.06)/(count-1));
  const sag=Math.min(0.75,Math.max(0.16,distance*0.045));
  for(let i=0;i<count;i+=1){
    const t=i/(count-1);
    const x=from.x+(to.x-from.x)*t;
    const y=Math.max(0.07,from.y+(to.y-from.y)*t-Math.sin(Math.PI*t)*sag);
    const z=from.z+(to.z-from.z)*t;
    const o=i*3;
    current[o]=previous[o]=x;
    current[o+1]=previous[o+1]=y;
    current[o+2]=previous[o+2]=z;
  }
  return {current,previous,count,segment};
}

function simulateRope(state,from,to,delta){
  const dt=Math.min(1/30,Math.max(1/240,delta));
  const {current,previous,count}=state;
  const setPoint=(index,p)=>{
    const o=index*3;
    current[o]=p.x;current[o+1]=p.y;current[o+2]=p.z;
  };
  const setPrevious=(index,p)=>{
    const o=index*3;
    previous[o]=p.x;previous[o+1]=p.y;previous[o+2]=p.z;
  };
  setPoint(0,from);setPrevious(0,from);
  setPoint(count-1,to);setPrevious(count-1,to);
  const wanted=Math.max(0.12,(from.distanceTo(to)*1.065)/(count-1));
  state.segment+=(wanted-state.segment)*(1-Math.exp(-dt*7));
  for(let i=1;i<count-1;i+=1){
    const o=i*3;
    const vx=(current[o]-previous[o])*0.985;
    const vy=(current[o+1]-previous[o+1])*0.985;
    const vz=(current[o+2]-previous[o+2])*0.985;
    previous[o]=current[o];previous[o+1]=current[o+1];previous[o+2]=current[o+2];
    current[o]+=vx;current[o+1]+=vy-6.8*dt*dt;current[o+2]+=vz;
    if(current[o+1]<0.065) current[o+1]=0.065;
  }
  for(let iteration=0;iteration<8;iteration+=1){
    setPoint(0,from);setPoint(count-1,to);
    for(let i=0;i<count-1;i+=1){
      const a=i*3,b=(i+1)*3;
      const dx=current[b]-current[a],dy=current[b+1]-current[a+1],dz=current[b+2]-current[a+2];
      const d=Math.hypot(dx,dy,dz)||1e-6;
      const correction=(d-state.segment)/d;
      const firstFixed=i===0,secondFixed=i+1===count-1;
      if(firstFixed&&!secondFixed){
        current[b]-=dx*correction;current[b+1]-=dy*correction;current[b+2]-=dz*correction;
      }else if(!firstFixed&&secondFixed){
        current[a]+=dx*correction;current[a+1]+=dy*correction;current[a+2]+=dz*correction;
      }else if(!firstFixed&&!secondFixed){
        const half=correction*0.5;
        current[a]+=dx*half;current[a+1]+=dy*half;current[a+2]+=dz*half;
        current[b]-=dx*half;current[b+1]-=dy*half;current[b+2]-=dz*half;
      }
      if(i>0&&current[a+1]<0.065) current[a+1]=0.065;
      if(i+1<count-1&&current[b+1]<0.065) current[b+1]=0.065;
    }
  }
  setPoint(0,from);setPoint(count-1,to);
}

function labelTexture(text,{background='#f8fafc',foreground='#0f172a',border='#38bdf8',square=false}={}) {
  // High-resolution opaque ink laid directly onto the geometry's vertical
  // faces, not a camera-facing sprite floating above the game piece.
  const canvas=document.createElement('canvas');
  canvas.width=square?480:1280;
  canvas.height=480;
  const ctx=canvas.getContext('2d');
  if(!ctx)return null;
  if(background){
    ctx.fillStyle=background;
    ctx.beginPath();
    ctx.roundRect(0,0,canvas.width,canvas.height,65);
    ctx.fill();
    if(border){ctx.lineWidth=16;ctx.strokeStyle=border;ctx.stroke();}
  }
  const content=String(text??'').trim()||'—';
  const words=content.split(/\s+/u);
  const maxWidth=canvas.width-74;
  let fontSize=310;
  let lines=[];
  // Preserve whole authored labels and expand short words substantially.
  for(let size=310;size>=45;size-=5){
    ctx.font=`800 ${size}px system-ui, sans-serif`;
    const candidate=[];
    let line='';
    for(const word of words){
      const next=line?line+' '+word:word;
      if(!line||ctx.measureText(next).width<=maxWidth)line=next;
      else{candidate.push(line);line=word;}
    }
    if(line)candidate.push(line);
    fontSize=size;
    lines=candidate;
    const longest=Math.max(...candidate.map(line=>ctx.measureText(line).width));
    if(longest<=maxWidth*1.4&&candidate.length<=4&&candidate.length*size*1.12<=canvas.height-54)break;
  }
  ctx.font=`800 ${fontSize}px system-ui, sans-serif`;
  if(lines.length>7){
    lines=lines.slice(0,7);
    lines[6]+='…';
  }
  ctx.fillStyle=foreground;
  ctx.textAlign='center';
  ctx.textBaseline='middle';
  const lineHeight=fontSize*1.12;
  const start=(canvas.height-(lines.length-1)*lineHeight)/2;
  lines.forEach((line,index)=>ctx.fillText(line,canvas.width/2,start+index*lineHeight,maxWidth));
  const texture=new THREE.CanvasTexture(canvas);
  texture.colorSpace=THREE.SRGBColorSpace;
  texture.minFilter=THREE.LinearFilter;
  texture.magFilter=THREE.LinearFilter;
  texture.anisotropy=4;
  texture.needsUpdate=true;
  return texture;
}

function disposeObject(object) {
  object.traverse?.((child)=>{
    child.geometry?.dispose?.();
    if (Array.isArray(child.material)) child.material.forEach((material)=>{material.map?.dispose?.();material.dispose?.();});
    else { child.material?.map?.dispose?.(); child.material?.dispose?.(); }
  });
}

function normalizePosition(value=[0,0,0]) {
  return [Number(value[0])||0,Number(value[1])||0,Number(value[2])||0];
}

export async function createThreeGameScene(canvas,{onInteraction=()=>{},onDrag=()=>false,physics='rapier',authoring=false}={}) {
  let physicsWorld;
  try {
    physicsWorld=physics==='none'?await createNoPhysicsWorld():await createRapierPhysicsWorld();
  } catch (error) {
    console.warn('P2LRN 3D physics fallback:',error);
    physicsWorld=await createNoPhysicsWorld();
  }

  let renderer;
  try{
    renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
  }catch(error){
    physicsWorld.destroy?.();
    throw error;
  }
  renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio||1,2));
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=THREE.PCFShadowMap;
  renderer.outputColorSpace=THREE.SRGBColorSpace;

  const scene=new THREE.Scene();
  const horizon=authoring?'#050b16':'#102741';
  scene.background=new THREE.Color(horizon);
  const sky=authoring?null:mountainSky();
  if(sky)scene.add(sky);
  scene.fog=authoring?null:new THREE.Fog(horizon,24,62);

  const camera=new THREE.PerspectiveCamera(48,2,0.1,120);
  camera.position.set(0,8.2,15.5);
  camera.lookAt(0,0.9,0);

  scene.add(new THREE.HemisphereLight(authoring?'#b9dcff':'#c9e6ff',authoring?'#08111f':'#526886',authoring?1.5:1.62));
  const key=new THREE.DirectionalLight('#ffffff',2.1);
  key.position.set(7,14,9);
  key.castShadow=true;
  key.shadow.mapSize.set(2048,2048);
  scene.add(key);

  const ground=new THREE.Mesh(
    new THREE.BoxGeometry(24,0.3,26),
    new THREE.MeshStandardMaterial({color:authoring?'#111c2f':'#203c55',roughness:0.88,metalness:0.08}),
  );
  ground.position.set(0,-0.15,0);
  ground.receiveShadow=true;
  scene.add(ground);
  physicsWorld.createGround?.({position:[0,-0.15,0],halfExtents:[12,0.15,13]});
  // Invisible perimeter colliders stop movable boxes falling beyond the floor.
  for(const [position,halfExtents] of [
    [[-12,2,0],[0.3,2,13]],[[12,2,0],[0.3,2,13]],
    [[0,2,-13],[12,2,0.3]],[[0,2,13],[12,2,0.3]],
  ])physicsWorld.createGround?.({position,halfExtents});

  const stage=new THREE.Group();
  scene.add(stage);

  const player=new THREE.Group();
  player.name='p2lrn-3d-student-avatar';
  const playerBody=new THREE.Mesh(
    new THREE.CylinderGeometry(0.42,0.52,1.15,18),
    new THREE.MeshStandardMaterial({color:'#e2e8f0',roughness:0.7,metalness:0.05}),
  );
  playerBody.position.y=0.78;
  playerBody.castShadow=true;
  const playerHead=new THREE.Mesh(
    new THREE.SphereGeometry(0.3,18,14),
    new THREE.MeshStandardMaterial({color:'#38bdf8',roughness:0.58,metalness:0.12}),
  );
  playerHead.position.y=1.55;
  playerHead.castShadow=true;
  player.add(playerBody,playerHead);
  // A small explorer with a helmet band, shoulder pods and a lit backpack.
  const band=new THREE.Mesh(new THREE.CylinderGeometry(.31,.31,.16,24),new THREE.MeshStandardMaterial({color:'#123259'}));
  band.position.y=1.56;
  const pack=new THREE.Mesh(new THREE.BoxGeometry(.52,.63,.24),new THREE.MeshStandardMaterial({color:'#2550aa'}));
  pack.position.set(0,.84,.42);
  const lamp=new THREE.Mesh(new THREE.BoxGeometry(.32,.08,.04),new THREE.MeshBasicMaterial({color:'#8affec'}));
  lamp.position.set(0,.98,.55);
  player.add(band,pack,lamp);
  for(const sign of [-1,1]){
    const arm=new THREE.Mesh(new THREE.CapsuleGeometry(.145,.36,5,12),new THREE.MeshStandardMaterial({color:'#c6ecff'}));
    arm.position.set(sign*.51,.85,0);
    arm.rotation.z=sign*.12;
    player.add(arm);
  }
  player.position.set(0,0,6.5);
  player.visible=!authoring;
  scene.add(player);
  // Decorative only: keep the guide grid out of physics and picking.
  const grid=authoring?new THREE.GridHelper(40,40,'#42728c','#1f3447'):
    new THREE.GridHelper(24,12,'#40657a','#33526a');
  grid.position.y=0.005;
  scene.add(grid);

  const movement={forward:false,back:false,left:false,right:false};
  // Analog movement comes from the touch joystick; keyboard remains available on desktop.
  const analogMovement={x:0,y:0};
  function setMovementVector(x=0,y=0){
    analogMovement.x=Number.isFinite(x)?Math.max(-1,Math.min(1,x)):0;
    analogMovement.y=Number.isFinite(y)?Math.max(-1,Math.min(1,y)):0;
  }
  let assemblyMode=false;
  let cameraYaw=authoring?0.55:0;
  let cameraPitch=authoring?0.51:-0.05;
  let cameraDrag=null;
  let assemblyPickup=null;
  const pickupForward=new THREE.Vector3();
  const orbitFocus=new THREE.Vector3(0,1,0);
  let orbitDistance=14;
  let assemblyZoom=1;
  const authorDragPlane=new THREE.Plane();

  const meshes=new Map();
  const modelCache=new Map();
  const bodies=new Set();
  const interactables=[];
  const connectors=[];
  const carried=new Map();
  // A freshly released object must stop following the player and must not
  // receive the walk-collision impulse until the player moves away from it.
  const releasedCarried=new Set();
  const raycaster=new THREE.Raycaster();
  const pointer=new THREE.Vector2();
  const dragPlane=new THREE.Plane(new THREE.Vector3(0,1,0),-0.78);
  const dragWorld=new THREE.Vector3();
  const dragPointer=new THREE.Vector3();
  let alive=true;
  let sceneEpoch=0;
  let raf=0;
  let last=performance.now();
  let canvasResizeObserver=null;
  function requestFrame(){if(alive&&!raf)raf=requestAnimationFrame(frame);}

  const clamp=(value,min,max)=>Math.min(max,Math.max(min,value));
  function playerDistanceTo(id){
    const mesh=meshes.get(String(id));
    if(!mesh)return Infinity;
    return Math.hypot(mesh.position.x-player.position.x,mesh.position.z-player.position.z);
  }
  function resetPlayer(){
    player.position.set(0,0,6.5);
    cameraYaw=0;
    cameraPitch=-0.05;
  }
  function nudgePlayer(direction,amount=0.85){
    const forward=new THREE.Vector3(-Math.sin(cameraYaw),0,-Math.cos(cameraYaw));
    const right=new THREE.Vector3(Math.cos(cameraYaw),0,-Math.sin(cameraYaw));
    const delta=new THREE.Vector3();
    if(direction==='forward')delta.add(forward);
    if(direction==='back')delta.sub(forward);
    if(direction==='left')delta.sub(right);
    if(direction==='right')delta.add(right);
    if(delta.lengthSq()>0)delta.normalize().multiplyScalar(amount);
    player.position.add(delta);
    player.position.x=clamp(player.position.x,-10.2,10.2);
    player.position.z=clamp(player.position.z,-7.8,11.8);
  }
  function updateAuthoringCamera(){
    const elevation=clamp(cameraPitch,-1.38,1.38),slope=Math.cos(elevation);
    camera.position.set(
      orbitFocus.x+Math.sin(cameraYaw)*orbitDistance*slope,
      orbitFocus.y+Math.sin(elevation)*orbitDistance,
      orbitFocus.z+Math.cos(cameraYaw)*orbitDistance*slope,
    );
    camera.lookAt(orbitFocus);
    camera.updateMatrixWorld(true);
  }
  function updatePlayer(delta){
    if(authoring){updateAuthoringCamera();return;}
    const forward=new THREE.Vector3(-Math.sin(cameraYaw),0,-Math.cos(cameraYaw));
    const right=new THREE.Vector3(Math.cos(cameraYaw),0,-Math.sin(cameraYaw));
    const velocity=new THREE.Vector3();
    if(movement.forward)velocity.add(forward);
    if(movement.back)velocity.sub(forward);
    if(movement.left)velocity.sub(right);
    if(movement.right)velocity.add(right);
    velocity.addScaledVector(forward,analogMovement.y);
    velocity.addScaledVector(right,analogMovement.x);
    // All four student games share the same visible avatar and third-person
    // movement. Assembly mode changes picking/placement only, not locomotion.
    const previous=player.position.clone();
    if(velocity.lengthSq()>0){
      // Preserve the stick's analog speed and never make diagonals faster.
      velocity.clampLength(0,1).multiplyScalar(4.3*delta);
      player.position.add(velocity);
      player.position.x=clamp(player.position.x,-10.2,10.2);
      player.position.z=clamp(player.position.z,-7.8,11.8);
      player.rotation.y=Math.atan2(-velocity.x,-velocity.z);
    }
    const playerDelta=player.position.clone().sub(previous);
    const playerSpeed=delta>0?playerDelta.length()/delta:0;
    if(playerSpeed>0.01){
      for(const id of bodies){
        const mesh=meshes.get(String(id));
        if(!mesh)continue;
        const dx=mesh.position.x-player.position.x;
        const dz=mesh.position.z-player.position.z;
        const distance=Math.hypot(dx,dz);
        if(releasedCarried.has(id)){
          if(distance<1.7)continue;
          releasedCarried.delete(id);
        }
        if(distance>=1.12)continue;
        const inv=distance>0.0001?1/distance:1;
        const nx=distance>0.0001?dx*inv:1;
        const nz=distance>0.0001?dz*inv:0;
        const impulse=Math.min(7.2,0.9+playerSpeed*0.78+(1.12-distance)*4.5);
        physicsWorld.applyImpulse?.(id,[nx*impulse,0,nz*impulse],(playerDelta.x*nz-playerDelta.z*nx)*0.09);
      }
    }
    const forwardLook=new THREE.Vector3(-Math.sin(cameraYaw),0,-Math.cos(cameraYaw));
    const height=5.4+Math.sin(Math.abs(cameraPitch))*2.6;
    const distance=9.8-Math.sin(Math.abs(cameraPitch))*1.8;
    const zoom=assemblyMode?assemblyZoom:1;
    const targetCamera=player.position.clone().add(new THREE.Vector3(0,height*zoom,0)).add(forwardLook.clone().multiplyScalar(-distance*zoom));
    camera.position.lerp(targetCamera,1-Math.exp(-delta*7.5));
    const lookAt=player.position.clone().add(forwardLook.multiplyScalar(4.2)).add(new THREE.Vector3(0,1.2+cameraPitch*1.8,0));
    camera.lookAt(lookAt);
  }

  function resize() {
    const width=Math.max(320,canvas.clientWidth||720);
    const height=Math.max(260,canvas.clientHeight||420);
    const pixelRatio=renderer.getPixelRatio();
    const expectedWidth=Math.floor(width*pixelRatio);
    const expectedHeight=Math.floor(height*pixelRatio);
    if (canvas.width!==expectedWidth || canvas.height!==expectedHeight) {
      renderer.setSize(width,height,false);
      camera.aspect=width/height;
      camera.updateProjectionMatrix();
    }
  }

  function clearStage() {
    sceneEpoch+=1;
    assemblyPickup=null;
    for (const object of [...stage.children]) {
      stage.remove(object);
      disposeObject(object);
    }
    for (const id of bodies) physicsWorld.remove(id);
    bodies.clear();
    meshes.clear();
    modelCache.clear();
    interactables.length=0;
    connectors.length=0;
    carried.clear();
    releasedCarried.clear();
    dragPointer.set(0,0.78,0);
    if(authoring)requestFrame();
  }

  function addFaceLabel(parent,text,size,options={}) {
    const texture=labelTexture(text,options);
    if(!texture)return;
    const material=new THREE.MeshBasicMaterial({
      map:texture,alphaTest:.5,side:THREE.DoubleSide,toneMapped:false,
      polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,
    });
    const add=(width,height,x,y,z,angleY=0)=>{
      const face=new THREE.Mesh(new THREE.PlaneGeometry(width,height),material);
      face.position.set(x,y,z);
      face.rotation.y=angleY;
      face.name='p2lrn-box-face-label';
      face.renderOrder=1;
      parent.add(face);
    };
    const surface=0.016;
    // Keep the text attached to the front and side faces when blocks rotate.
    add(size[0]*0.93,size[1]*0.82,0,0,size[2]/2+surface);
    add(size[0]*0.93,size[1]*0.82,0,0,-size[2]/2-surface,Math.PI);
    add(size[2]*0.90,size[1]*0.82,size[0]/2+surface,0,0,Math.PI/2);
    add(size[2]*0.90,size[1]*0.82,-size[0]/2-surface,0,0,-Math.PI/2);
  }

  function addPlatformLabel(parent,text,size,options={}) {
    const ordered=parent.userData.p2lrnInteraction?.kind==='ordering-slot';
    const texture=labelTexture(ordered?String(parent.userData.p2lrnInteraction.index+1):text,{...options,square:ordered});
    if(!texture)return;
    const face=new THREE.Mesh(
      new THREE.PlaneGeometry(ordered?1.1:size[0]*.91,ordered?1.1:1.04),
      new THREE.MeshBasicMaterial({map:texture,alphaTest:.5,side:THREE.DoubleSide,toneMapped:false}),
    );
    face.rotation.x=-.37;
    face.position.set(0,size[1]/2+.51,-size[2]*.4);
    face.name='p2lrn-platform-surface-label';
    face.renderOrder=1;
    parent.add(face);
  }

  function addBox({id,text,position=[0,1,0],size=[2.05,1.12,1.55],color=null,dynamic=true,physicsEnabled=true,interaction=null}={}) {
    const keyId=String(id);
    const p=normalizePosition(position);
    const geometry=new THREE.BoxGeometry(size[0],size[1],size[2]);
    const material=new THREE.MeshStandardMaterial({color:color??PALETTE[meshes.size%PALETTE.length],roughness:0.58,metalness:0.1});
    const mesh=new THREE.Mesh(geometry,material);
    mesh.position.set(...p);
    mesh.castShadow=true;
    mesh.receiveShadow=true;
    mesh.userData.p2lrnInteraction=interaction;
    if(!authoring&&['ordering-object','classification-object'].includes(interaction?.kind)){
      decoratePiece(mesh,text,size,material.color);
    }else{
      addFaceLabel(mesh,text,size);
      if(['assembly-piece','assembly-editor-piece'].includes(interaction?.kind))
        mesh.userData.piece={assembly:true,size,color:material.color,text};
    }
    stage.add(mesh);
    meshes.set(keyId,mesh);
    if (interaction) interactables.push(mesh);
    if(physicsEnabled){
      physicsWorld.createBox?.({id:keyId,position:p,halfExtents:[size[0]/2,size[1]/2,size[2]/2],dynamic});
      bodies.add(keyId);
    }
    return mesh;
  }

  function addZone({id,text,position=[0,0.12,0],size=[3.2,0.22,2.5],color='#1d4ed8',interaction=null}={}) {
    const material=new THREE.MeshStandardMaterial({color,roughness:0.8,metalness:0.12,transparent:true,opacity:0.88});
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(...size),material);
    mesh.position.set(...normalizePosition(position));
    mesh.receiveShadow=true;
    mesh.userData.p2lrnInteraction=interaction;
    addPlatformLabel(mesh,text,size,{border:color});
    if(interaction?.kind==='classification-category'){
      mesh.userData.piece={zone:true,size:[3,1.12,1],color,text};
    }
    stage.add(mesh);
    meshes.set(String(id),mesh);
    if (interaction) interactables.push(mesh);
    return mesh;
  }

  function addNode({id,text,position=[0,1,0],color='#334155',interaction=null}={}) {
    // Matching endpoints are anchors for ropes, not movable answer pieces.
    // Give them the same immovable kinematic treatment as destination zones,
    // so walking past them cannot drag the rope or move an answer inadvertently.
    const size=[2.55,1.12,1.5];
    const mesh=new THREE.Mesh(
      new THREE.BoxGeometry(...size),
      new THREE.MeshStandardMaterial({color,roughness:0.48,metalness:0.16}),
    );
    mesh.position.set(...normalizePosition(position));
    mesh.castShadow=true;
    mesh.receiveShadow=true;
    mesh.userData.p2lrnInteraction=interaction;
    decoratePiece(mesh,text,size,color);
    stage.add(mesh);
    meshes.set(String(id),mesh);
    if (interaction) interactables.push(mesh);
    physicsWorld.createBox?.({id:String(id),position:normalizePosition(position),halfExtents:[size[0]/2,size[1]/2,size[2]/2],dynamic:false});
    bodies.add(String(id));
    return mesh;
  }


  function decoratePiece(mesh,text,size,color) {
    // The original box is retained solely for interaction and physics.
    mesh.material.visible=false;
    mesh.castShadow=false;
    const stand=makeStand(size,color);
    const tile=makeTile(labelTexture(text,{border:null}),size,color);
    mesh.add(stand,tile);
    mesh.userData.piece={stand,tile,size,color,text};
  }

  async function setPieceVisual(id,visual,bytes) {
    const mesh=meshes.get(String(id));
    const piece=mesh?.userData.piece;
    if(!piece)return;
    const {size,color,text,tile,zone}=piece;
    let art;
    if(visual.kind==='letters'){
      const map=labelTexture(text,{background:null,foreground:'#ffffff',border:null});
      art=makeLetters(map,size,color);
    }else if(visual.kind==='image'){
      art=await makePicture(bytes,size);
    }else{
      const model=await loadModel(visual.path,bytes,null);
      if(!model)return;
      art=fitModel(model,size);
    }
    if(!alive||meshes.get(id)!==mesh){disposeObject(art);return;}
    if(zone){
      art.position.y+=size[1]/2+1.18;
      art.position.z=-.97;
    }else if(piece.assembly){
      // Keep the original bounds, authored transform and picking shape.
      mesh.material.visible=false;
      mesh.castShadow=false;
      for(const face of mesh.children)face.visible=false;
      art.position.y=0;
      art.rotation.x=0;
    }else{
      mesh.remove(tile);
      disposeObject(tile);
    }
    // The existing proxy owns picking, including when a GLB contains metadata.
    art.traverse(child=>{child.raycast=()=>{};});
    mesh.add(art);
    if(authoring)requestFrame();
  }

  async function loadModel(assetId,bytes,nodeId){
    const requestedEpoch=sceneEpoch;
    if(!bytes || !assetId)throw new Error('Modelo 3D no disponible dentro del paquete');
    let loading=modelCache.get(assetId);
    if(!loading){
      const buffer=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
      loading=(new GLTFLoader()).parseAsync(buffer,'');
      modelCache.set(assetId,loading);
      loading.catch(()=>{if(modelCache.get(assetId)===loading)modelCache.delete(assetId);});
    }
    const gltf=await loading;
    if(!alive||requestedEpoch!==sceneEpoch)return null;
    const source=nodeId===null?gltf.scene:await gltf.parser.getDependency('node',Number(nodeId));
    if(!source)throw new Error('Submalla GLB inexistente: '+String(nodeId));
    if(!alive||requestedEpoch!==sceneEpoch)return null;
    // SkeletonUtils preserves the internal skeleton references for skinned GLBs.
    const visible=cloneRig(source);
    visible.traverse((part)=>{if(part.isMesh){
      part.castShadow=true;part.receiveShadow=true;
      // Keep GPU geometry and texture buffers shared, but material state
      // independent so highlighting a piece never recolors every instance.
      part.material=Array.isArray(part.material)?part.material.map(m=>m.clone()):part.material.clone();
    }});
    visible.updateMatrixWorld(true);
    return visible;
  }

  async function addModel({id,assetId,bytes,nodeId=null,position=[0,0.9,0],rotation=[0,0,0,1],scale=[1,1,1],interaction=null,opacity=1}={}) {
    const visible=await loadModel(assetId,bytes,nodeId);
    if(!visible)return null;
    const root=new THREE.Group();
    const localBox=new THREE.Box3().setFromObject(visible);
    if(!localBox.isEmpty()&&[...localBox.min,...localBox.max].every(Number.isFinite)){
      root.userData.p2lrnLocalBounds={min:localBox.min.toArray(),max:localBox.max.toArray()};
    }
    root.add(visible);
    root.position.fromArray(normalizePosition(position));
    root.quaternion.fromArray(rotation);
    root.scale.fromArray(scale);
    root.userData.p2lrnInteraction=interaction;
    if(opacity<1)visible.traverse(part=>{if(part.isMesh){const materials=Array.isArray(part.material)?part.material:[part.material];materials.forEach(m=>{m.transparent=true;m.opacity=opacity;m.depthWrite=false;});}});
    stage.add(root);
    meshes.set(String(id),root);
    if(interaction)interactables.push(root);
    if(authoring)requestFrame();
    return root;
  }

  function addCage({id,vertices,position=[0,1,0],rotation=[0,0,0,1],scale=[1,1,1],interaction=null,visibility='outline',editable=false}={}){
    const group=new THREE.Group();
    const edges=[[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]];
    const coords=edges.flatMap(([a,b])=>[...vertices[a],...vertices[b]]);
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(coords,3));
    const line=new THREE.LineSegments(geo,new THREE.LineBasicMaterial({color:'#5eead4',transparent:true,opacity:visibility==='hidden'?0:visibility==='hint'?0.2:0.68,depthTest:!authoring}));
    line.renderOrder=authoring?8:0;
    line.visible=visibility!=='hidden';
    group.add(line);
    // Invisible volume for pointer picking; the actual acceptance test uses
    // the authored oriented convex polyhedron, never this rough AABB.
    const lows=[0,1,2].map(i=>Math.min(...vertices.map(p=>p[i]))),highs=[0,1,2].map(i=>Math.max(...vertices.map(p=>p[i])));
    const box=new THREE.Mesh(new THREE.BoxGeometry(...highs.map((v,i)=>Math.max(0.02,v-lows[i]))),new THREE.MeshBasicMaterial({transparent:true,opacity:0,depthWrite:false,side:THREE.DoubleSide}));
    box.position.fromArray(highs.map((v,i)=>(v+lows[i])/2));
    group.add(box);
    const handles=[];
    if(editable){
      const geometry=new THREE.SphereGeometry(0.075,10,8);
      const material=new THREE.MeshBasicMaterial({color:'#22d3ee',depthTest:false});
      vertices.forEach((point,index)=>{
        const handle=new THREE.Mesh(geometry,material);
        handle.position.fromArray(point);
        handle.renderOrder=4;
        handle.userData.p2lrnInteraction={kind:'assembly-editor-vertex',id:String(id),index};
        group.add(handle);
        handles.push(handle);
      });
    }
    group.userData.p2lrnCage={line,box,handles,vertexSignature:vertices.flat().join(',')};
    group.position.fromArray(normalizePosition(position));
    group.quaternion.fromArray(rotation);
    group.scale.fromArray(scale);
    group.userData.p2lrnInteraction=interaction;
    stage.add(group);
    meshes.set(String(id),group);
    if(interaction)interactables.push(group);
    if(authoring)requestFrame();
    return group;
  }


  function updateCage(id,vertices,transform=null){
    const group=meshes.get(String(id)),data=group?.userData?.p2lrnCage;
    if(!data||!Array.isArray(vertices)||vertices.length!==8)return false;
    const signature=vertices.flat().join(',');
    if(data.vertexSignature!==signature){
      const edges=[[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]];
      const attr=data.line.geometry.getAttribute('position');
      edges.forEach(([a,b],i)=>{attr.setXYZ(i*2,...vertices[a]);attr.setXYZ(i*2+1,...vertices[b]);});
      attr.needsUpdate=true;
      data.line.geometry.computeBoundingSphere();
      data.handles.forEach((handle,index)=>handle.position.fromArray(vertices[index]));
      const lows=[0,1,2].map(i=>Math.min(...vertices.map(p=>p[i]))),highs=[0,1,2].map(i=>Math.max(...vertices.map(p=>p[i])));
      data.box.geometry.dispose();
      data.box.geometry=new THREE.BoxGeometry(...highs.map((v,i)=>Math.max(0.02,v-lows[i])));
      data.box.position.fromArray(highs.map((v,i)=>(v+lows[i])/2));
      data.vertexSignature=signature;
    }
    if(transform)setTransform(id,transform);
    if(authoring)requestFrame();
    return true;
  }

  function setObjectVisibility(id,visible=true){
    const object=meshes.get(String(id));
    if(!object)return false;
    const next=Boolean(visible);
    if(object.visible!==next){object.visible=next;if(authoring)requestFrame();}
    return true;
  }

  function setCageHandlesVisible(id,visible=true){
    const data=meshes.get(String(id))?.userData?.p2lrnCage;
    if(!data)return false;
    const next=Boolean(visible);
    let changed=false;
    for(const handle of data.handles){
      if(handle.visible!==next){handle.visible=next;changed=true;}
    }
    if(changed&&authoring)requestFrame();
    return true;
  }

  function setTransform(id,transform){
    const mesh=meshes.get(String(id));
    if(!mesh||!transform)return false;
    if(transform.position)mesh.position.fromArray(normalizePosition(transform.position));
    if(transform.rotation)mesh.quaternion.fromArray(transform.rotation);
    if(transform.scale)mesh.scale.fromArray(transform.scale);
    if(authoring)requestFrame();
    return true;
  }

  function getObjectLocalBounds(id){
    const root=meshes.get(String(id));
    if(!root)return null;
    if(root.userData?.p2lrnLocalBounds){
      const b=root.userData.p2lrnLocalBounds;
      return {min:[...b.min],max:[...b.max]};
    }
    if(root.isMesh&&root.geometry){
      if(!root.geometry.boundingBox)root.geometry.computeBoundingBox();
      const b=root.geometry.boundingBox;
      if(b)return {min:b.min.toArray(),max:b.max.toArray()};
    }
    return null;
  }

  function focusOn(position=[0,1,0],radius=14){
    if(!authoring&&!assemblyMode)return false;
    orbitFocus.fromArray(normalizePosition(position));
    orbitDistance=clamp(Number(radius)||14,2.5,350);
    camera.far=Math.max(120,orbitDistance*12);
    camera.updateProjectionMatrix();
    // Framing must take effect in the same browser task as selection. A
    // queued RAF can otherwise render stale camera coordinates during GLB
    // imports and resize, leaving the cage below the visible viewport.
    updateAuthoringCamera();
    if(authoring)requestFrame();
    return true;
  }

  // Frame every authored piece and destination at ONCE in the one Three
  // viewport. Fit against the true world-space AABBs, for any current orbit
  // angle and aspect ratio; never substitute a single selected cage.
  function frameObjects(ids=null,{padding=1.18}={}){
    if(!authoring&&!assemblyMode)return false;
    const targets=Array.isArray(ids)?ids.map(id=>meshes.get(String(id))).filter(Boolean):[...meshes.values()];
    const box=new THREE.Box3(),part=new THREE.Box3();
    stage.updateMatrixWorld(true);
    let found=0;
    for(const object of targets){
      part.setFromObject(object);
      if(part.isEmpty()||![...part.min,...part.max].every(Number.isFinite))continue;
      box.union(part);found++;
    }
    if(!found||box.isEmpty())return false;
    const focus=box.getCenter(new THREE.Vector3());
    if(assemblyMode&&!authoring){
      // 'Center assembly' repositions the same third-person player/camera.
      // It must never switch into the orbit-only view that hides the avatar.
      const bounds=box.getSize(new THREE.Vector3());
      const approach=Math.max(2.2,Math.min(5.5,bounds.z*0.15+1));
      player.position.set(clamp(focus.x,-9.5,9.5),0,clamp(box.max.z+approach,-6,11));
      cameraYaw=0;cameraPitch=-0.05;
      // The near row must fit even in a narrow portrait viewport. Check
      // the actual projection of all eight corners, including offset GLBs.
      resize();
      const eyeAt=zoom=>camera.position.set(player.position.x,
        (5.4+Math.sin(0.05)*2.6)*zoom,player.position.z+(9.8-Math.sin(0.05)*1.8)*zoom);
      const corner=new THREE.Vector3();
      const fits=zoom=>{
        eyeAt(zoom);
        camera.lookAt(player.position.x,1.11,player.position.z-4.2);
        camera.updateMatrixWorld(true);
        for(const x of [box.min.x,box.max.x])
          for(const y of [box.min.y,box.max.y])
            for(const z of [box.min.z,box.max.z]){
              corner.set(x,y,z).project(camera);
              if(Math.max(Math.abs(corner.x),Math.abs(corner.y))>0.92||Math.abs(corner.z)>1)return false;
            }
        return true;
      };
      assemblyZoom=1;
      if(!fits(1)){
        let lo=1,hi=2.5;
        for(let i=0;i<8;i++){
          const mid=(lo+hi)/2;
          if(fits(mid))hi=mid;else lo=mid;
        }
        assemblyZoom=hi;
      }
      player.rotation.y=0;
      eyeAt(assemblyZoom);
      camera.lookAt(player.position.x,1.11,player.position.z-4.2);
      camera.updateMatrixWorld(true);
      return {center:focus.toArray(),distance:camera.position.distanceTo(focus),objectCount:found};
    }
    const elevation=clamp(cameraPitch,-1.38,1.38);
    const ce=Math.cos(elevation),se=Math.sin(elevation),cy=Math.cos(cameraYaw),sy=Math.sin(cameraYaw);
    const towardCamera=new THREE.Vector3(sy*ce,se,cy*ce);
    const right=new THREE.Vector3(cy,0,-sy);
    const up=new THREE.Vector3(-sy*se,ce,-cy*se);
    const aspect=Math.max(320,canvas.clientWidth||720)/Math.max(260,canvas.clientHeight||420);
    const tanV=Math.tan(THREE.MathUtils.degToRad(camera.fov)/2);
    const tanH=tanV*aspect;
    const corners=[];
    for(const x of [box.min.x,box.max.x])
      for(const y of [box.min.y,box.max.y])
        for(const z of [box.min.z,box.max.z])
          corners.push(new THREE.Vector3(x,y,z));
    let required=2.5;
    for(const corner of corners){
      corner.sub(focus);
      const forward=corner.dot(towardCamera);
      required=Math.max(required,
        forward+Math.abs(corner.dot(right))/tanH,
        forward+Math.abs(corner.dot(up))/tanV);
    }
    const safePadding=Number.isFinite(padding)?clamp(padding,1.05,2):1.18;
    const distance=clamp(required*safePadding+0.5,2.5,350);
    focusOn(focus.toArray(),distance);
    return {center:focus.toArray(),distance,objectCount:found};
  }

  function setAssemblyMode(enabled=true){
    assemblyMode=Boolean(enabled);
    assemblyPickup=null;
    // Student avatar stays visible exactly as in ordering/classification.
    player.visible=!authoring;
    assemblyZoom=1;
    if(!authoring)resetPlayer();
    requestFrame();
    return assemblyMode;
  }

  function playerHandPosition(distance=0.82,height=1.18) {
    const forward=new THREE.Vector3(-Math.sin(cameraYaw),0,-Math.cos(cameraYaw));
    return player.position.clone().add(forward.multiplyScalar(distance)).add(new THREE.Vector3(0,height,0));
  }

  function releaseCarried(keyId){
    if(!carried.delete(keyId))return;
    releasedCarried.add(keyId);
    // The deterministic fallback has no gravity. Rest a released box on the
    // floor there instead of leaving it floating at hand height.
    if(physicsWorld.kind==='none'){
      const mesh=meshes.get(keyId);
      // Ground-only boxes settle vertically when Rapier is unavailable.
      // Assembly pieces occupy authored 3D volumes: grounding them here
      // teleports them away from the exact point where the user released.
      if(mesh?.isMesh&&mesh.geometry&&
        mesh.userData?.p2lrnInteraction?.kind!=='assembly-piece'){
        if(!mesh.geometry.boundingBox)mesh.geometry.computeBoundingBox();
        const bounds=mesh.geometry.boundingBox;
        const halfHeight=Math.max(0.1,(bounds.max.y-bounds.min.y)*Math.abs(mesh.scale.y)/2);
        setTranslation(keyId,[mesh.position.x,halfHeight,mesh.position.z]);
      }
    }
  }
  function carry(id,active=true,{distance=1.18,height=1.42,center=null,minY=0}={}) {
    const keyId=String(id);
    if(!active){releaseCarried(keyId);return false;}
    if(!meshes.has(keyId))return false;
    // Exclusivity is enforced at the physics/scene boundary, not only in UI.
    for(const previous of [...carried.keys()])releaseCarried(previous);
    releasedCarried.delete(keyId);
    carried.set(keyId,{distance,height,center,minY});
    return true;
  }

  function syncCarried(delta) {
    for(const [id,options] of carried){
      const mesh=meshes.get(id);if(!mesh){carried.delete(id);continue;}
      const target=playerHandPosition(options.distance,options.height);
      if(options.center){
        const [x,y,z]=options.center;
        target.x-=x;target.y=Math.max(options.minY,target.y-y);target.z-=z;
      }
      mesh.position.lerp(target,1-Math.exp(-delta*20));
      physicsWorld.setTranslation?.(id,[mesh.position.x,mesh.position.y,mesh.position.z]);
    }
  }

  function connectorTarget(connector) {
    if(connector.toPlayer)return playerHandPosition();
    if(connector.toPointer)return dragPointer;
    return meshes.get(connector.toId)?.position??null;
  }

  function createConnector(fromId,toId,{color='#34d399',toPlayer=false,toPointer=false}={}) {
    const from=meshes.get(String(fromId));
    const to=toPlayer?playerHandPosition():toPointer?dragPointer:meshes.get(String(toId))?.position;
    if(!from||!to)return null;
    const state=createRopeState(from.position,to);
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.BufferAttribute(state.current,3));
    const line=new THREE.Line(geometry,new THREE.LineBasicMaterial({color}));
    line.userData.fromId=String(fromId);
    line.userData.toId=toId===null||toId===undefined?null:String(toId);
    line.userData.toPlayer=toPlayer;
    stage.add(line);
    connectors.push({line,fromId:String(fromId),toId:line.userData.toId,toPlayer,toPointer,state});
    return line;
  }

  function connect(fromId,toId,{color='#34d399'}={}) {
    return createConnector(fromId,toId,{color,toPlayer:false});
  }

  function connectToPlayer(fromId,{color='#c0a270'}={}) {
    return createConnector(fromId,null,{color,toPlayer:true});
  }
  function connectToPointer(fromId,{color='#c0a270'}={}) {
    dragPointer.copy(playerHandPosition());
    return createConnector(fromId,null,{color,toPointer:true});
  }
  function setPointerTarget(position) {
    dragPointer.set(...normalizePosition(position));
  }

  function disconnect(line) {
    const index=connectors.findIndex((item)=>item.line===line);
    if(index<0)return false;
    const [connector]=connectors.splice(index,1);
    stage.remove(connector.line);
    disposeObject(connector.line);
    return true;
  }

  function syncConnectors(delta){
    for(const connector of connectors){
      const from=meshes.get(connector.fromId);
      const to=connectorTarget(connector);
      if(!from||!to) continue;
      simulateRope(connector.state,from.position,to,delta);
      connector.line.geometry.attributes.position.needsUpdate=true;
      connector.line.geometry.computeBoundingSphere();
    }
  }
  function getTranslation(id){
    const mesh=meshes.get(String(id));
    return mesh?[mesh.position.x,mesh.position.y,mesh.position.z]:null;
  }
  function setTranslation(id,position) {
    const mesh=meshes.get(String(id));
    if (!mesh) return false;
    const p=normalizePosition(position);
    mesh.position.set(...p);
    physicsWorld.setTranslation?.(id,p);
    return true;
  }

  function highlight(id,active=true) {
    const mesh=meshes.get(String(id));
    const piece=mesh?.userData.piece;
    if(piece?.stand){
      piece.stand.children[0].material.color.set(active?'#ffcd42':'#c6f4ff');
      piece.stand.material.emissive.set(active?'#f59e0b':'#000000');
    }
    const material=mesh?.material;
    if(material&&!Array.isArray(material)&&'emissive' in material){material.emissive.set(active?'#1d4ed8':'#000000');material.emissiveIntensity=active?0.55:0;}
    else mesh?.traverse?.(part=>{if(!part.isMesh)return;for(const mat of (Array.isArray(part.material)?part.material:[part.material])){if(mat?.emissive){mat.emissive.set(active?'#0e7490':'#000000');mat.emissiveIntensity=active?0.35:0;}}});
  }

  function syncPhysics() {
    for (const id of bodies) {
      const transform=physicsWorld.transform?.(id);
      const mesh=meshes.get(String(id));
      if (!transform || !mesh) continue;
      const t=transform.translation;
      const r=transform.rotation;
      mesh.position.set(t.x,t.y,t.z);
      mesh.quaternion.set(r.x,r.y,r.z,r.w);
    }
  }

  function frame(now) {
    raf=0;
    if (!alive) return;
    resize();
    const delta=Math.min(0.05,Math.max(1/240,(now-last)/1000));
    last=now;
    updatePlayer(delta);
    physicsWorld.step?.(delta);
    syncPhysics();
    syncCarried(delta);
    if(assemblyPickup?.follow)syncAssemblyPickup();
    syncConnectors(delta);
    renderer.render(scene,camera);
    if(!authoring)requestFrame();
  }

  function raycastInteraction(event,{dispatch=true,exclude=null,targetKind=null,collectTargets=false}={}) {
    const rect=canvas.getBoundingClientRect();
    if(!rect.width||!rect.height)return null;
    pointer.x=((event.clientX-rect.left)/rect.width)*2-1;
    pointer.y=-((event.clientY-rect.top)/rect.height)*2+1;
    raycaster.setFromCamera(pointer,camera);
    const hits=raycaster.intersectObjects(interactables,true);
    // While authoring an assembly, the invisible cage volume MUST NOT mask
    // a model placed INSIDE it. Vertex handles have first priority, the
    // actual piece second, and the zone volume remains selectable last.
    let picked=null,best=-1;
    const targets=collectTargets?new Map():null;
    for(const hit of hits){
      let node=hit.object;
      while(node&&!node.userData?.p2lrnInteraction)node=node.parent;
      const meta=node?.userData?.p2lrnInteraction;
      if(!meta)continue;
      if(exclude&&meta.kind===exclude.kind&&meta.id===exclude.id)continue;
      // While dragging an assembly piece, identify its destination cage
      // rather than an unrelated piece in front of that cage.
      if(targetKind&&meta.kind!==targetKind)continue;
      if(targets){
        // Decorative wire edges have a generous Three.js hit threshold;
        // require the actual cage volume when deciding the drop depth.
        if(hit.object===node.userData.p2lrnCage?.box&&!targets.has(meta.id))targets.set(meta.id,meta);
        continue;
      }
      const priority=authoring?
        (meta.kind==='assembly-editor-vertex'?30:meta.kind==='assembly-editor-piece'?20:meta.kind==='assembly-editor-target'?10:15):
        assemblyMode?(meta.kind==='assembly-piece'?20:meta.kind==='assembly-target'?10:0):0;
      if(picked&&priority<=best)continue;
      best=priority;
      picked={meta,point:hit.point,event,playerDistance:player.position.distanceTo(hit.point)};
      if(priority===30)break;
      if(!authoring&&!assemblyMode)break;
    }
    if(targets)return [...targets.values()];
    if(picked&&dispatch)onInteraction(picked.meta,picked);
    return picked;
  }
  function projectAssemblyDepth(position,destination){
    // Follow the camera ray through the moved mesh's visual centre; do not
    // replace its x/y alignment with the authored solution.
    const toward=camera.getWorldDirection(new THREE.Vector3());
    const ray=new THREE.Vector3(...position).sub(camera.position);
    const actualDepth=ray.dot(toward);
    const targetDepth=new THREE.Vector3(...destination).sub(camera.position).dot(toward);
    if(!(actualDepth>1e-6&&targetDepth>1e-6))return null;
    return ray.multiplyScalar(targetDepth/actualDepth).add(camera.position).toArray();
  }
  function pointerWorldPosition(event){
    const rect=canvas.getBoundingClientRect();
    if(!rect.width||!rect.height)return null;
    pointer.x=((event.clientX-rect.left)/rect.width)*2-1;
    pointer.y=-((event.clientY-rect.top)/rect.height)*2+1;
    raycaster.setFromCamera(pointer,camera);
    const hit=raycaster.ray.intersectPlane(authoring?authorDragPlane:dragPlane,dragWorld);
    if(!hit)return null;
    return authoring?[hit.x,hit.y,hit.z]:[clamp(hit.x,-11.2,11.2),0.78,clamp(hit.z,-12,12)];
  }
  function updatePickupPointer(pickup,event){
    const rect=canvas.getBoundingClientRect();
    if(!rect.width||!rect.height)return;
    pickup.pointer.set(
      clamp((event.clientX-rect.left)/rect.width,0,1)*2-1,
      1-clamp((event.clientY-rect.top)/rect.height,0,1)*2,
    );
  }
  function pickupPosition(pickup){
    // Use a plane facing the CURRENT camera at the depth of the point
    // grabbed. Both screen axes track precisely, including while walking.
    camera.updateMatrixWorld(true);
    camera.getWorldDirection(pickupForward);
    raycaster.setFromCamera(pickup.pointer,camera);
    const along=raycaster.ray.direction.dot(pickupForward);
    if(!(along>1e-6&&pickup.depth>0))return null;
    return raycaster.ray.at(pickup.depth/along,dragWorld).toArray();
  }
  function syncAssemblyPickup(event){
    const pickup=assemblyPickup;
    if(!pickup)return;
    if(event)updatePickupPointer(pickup,event);
    onDrag(pickup.source,'move',{position:pickupPosition(pickup),eye:camera.position.toArray(),event});
  }
  function stopAssemblyPickup(){
    const pickup=assemblyPickup;
    if(!pickup)return false;
    assemblyPickup=null;
    if(cameraDrag?.mode==='assembly-grab'||cameraDrag?.mode==='assembly-drop')cameraDrag=null;
    onDrag(pickup.source,'cancel',{});
    return true;
  }
  function dropAssemblyPickup(event){
    const pickup=assemblyPickup;
    if(!pickup)return;
    updatePickupPointer(pickup,event);
    const position=pickupPosition(pickup);
    const rect=canvas.getBoundingClientRect();
    const inCanvas=event.clientX>=rect.left&&event.clientX<rect.right&&
      event.clientY>=rect.top&&event.clientY<rect.bottom;
    const hits=inCanvas?raycastInteraction(event,{dispatch:false,exclude:pickup.source,
      targetKind:'assembly-target',collectTargets:true}):[];
    assemblyPickup=null;
    onDrag(pickup.source,'end',{position,eye:camera.position.toArray(),target:hits?.[0]??null,targetAlternatives:hits??[],event});
  }
  function onPointerDown(event){
    if(event.button!==0&&event.pointerType==='mouse')return;
    // Clicking the scene enters keyboard mode without pointer lock, so users
    // can still select, drag and connect objects directly.
    canvas.focus({preventScroll:true});
    if(cameraDrag)return;
    if(assemblyPickup?.follow){
      // A second click/tap drops the already selected part, even if its own
      // mesh is now underneath the pointer.
      cameraDrag={pointerId:event.pointerId,mode:'assembly-drop'};
      syncAssemblyPickup(event);
      canvas.setPointerCapture?.(event.pointerId);
      return;
    }
    let hit=raycastInteraction(event,{dispatch:false});
    // A small screen-space allowance helps grab thin limbs. A drop still
    // requires an exact cage ray, and direct hits always take precedence.
    if(!hit&&assemblyMode&&!authoring){
      const radius=event.pointerType==='touch'?10:4;
      for(const [x,y] of [[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[1,-1],[-1,1],[1,1]]){
        hit=raycastInteraction({clientX:event.clientX+x*radius,clientY:event.clientY+y*radius},
          {dispatch:false,targetKind:'assembly-piece'});
        if(hit)break;
      }
    }
    const draggable=hit&&(
      ['ordering-object','classification-object','matching-left'].includes(hit.meta.kind)||
      (authoring&&['assembly-editor-piece','assembly-editor-target','assembly-editor-vertex'].includes(hit.meta.kind))
    );
    if(!authoring&&assemblyMode&&hit?.meta.kind==='assembly-piece'){
      const depth=hit.point.clone().sub(camera.position).dot(camera.getWorldDirection(pickupForward));
      const pickup={source:hit.meta,depth,pointer:new THREE.Vector2(),follow:false};
      updatePickupPointer(pickup,event);
      if(onDrag(hit.meta,'start',{position:pickupPosition(pickup),event,hit})){
        assemblyPickup=pickup;
        cameraDrag={pointerId:event.pointerId,startX:event.clientX,startY:event.clientY,moved:false,mode:'assembly-grab'};
        canvas.setPointerCapture?.(event.pointerId);
        return;
      }
    }
    if(authoring&&hit)authorDragPlane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()),hit.point);
    if(authoring)requestFrame();
    const objectDrag=Boolean(draggable&&onDrag(hit.meta,'start',{position:pointerWorldPosition(event),event,hit}));
    cameraDrag={pointerId:event.pointerId,startX:event.clientX,startY:event.clientY,x:event.clientX,y:event.clientY,moved:false,
      mode:objectDrag?'object':'camera',source:objectDrag?hit.meta:null};
    canvas.setPointerCapture?.(event.pointerId);
  }
  function onPointerMove(event){
    const drag=cameraDrag;
    if(!drag||drag.pointerId!==event.pointerId){
      if(!drag&&assemblyPickup?.follow&&event.pointerType!=='touch')syncAssemblyPickup(event);
      return;
    }
    if(drag.mode==='assembly-drop'){
      syncAssemblyPickup(event);
      return;
    }
    if(drag.mode==='assembly-grab'){
      if(Math.hypot(event.clientX-drag.startX,event.clientY-drag.startY)>4)drag.moved=true;
      if(drag.moved&&assemblyPickup){
        assemblyPickup.follow=true;
        syncAssemblyPickup(event);
      }
      return;
    }
    const dx=event.clientX-drag.x,dy=event.clientY-drag.y;
    if(Math.hypot(event.clientX-drag.startX,event.clientY-drag.startY)>6)drag.moved=true;
    if(drag.mode==='object'){
      if(drag.moved)onDrag(drag.source,'move',{position:pointerWorldPosition(event),event});
    } else if(drag.moved) {
      cameraYaw-=dx*(authoring?0.008:0.006);
      cameraPitch=authoring?clamp(cameraPitch+dy*0.006,-1.38,1.38):clamp(cameraPitch-dy*0.004,-0.58,0.24);
      if(authoring)requestFrame();
    }
    drag.x=event.clientX;drag.y=event.clientY;
  }
  function onPointerUp(event){
    const drag=cameraDrag;
    if(!drag||drag.pointerId!==event.pointerId)return;
    if(drag.mode==='assembly-drop'||(drag.mode==='assembly-grab'&&drag.moved)){
      dropAssemblyPickup(event);
    }else if(drag.mode==='assembly-grab'){
      if(assemblyPickup){
        assemblyPickup.follow=true;
        onDrag(assemblyPickup.source,'pick',{event});
      }
    }else if(drag.mode==='object'){
      if(drag.moved){
        const destinationKinds={
          'ordering-object':'ordering-slot',
          'classification-object':'classification-category',
          'matching-left':'matching-right',
        };
        // A dragged box can overlap its destination or another box. On drop,
        // raycast only the expected target type, never the obstructing object.
        const hit=raycastInteraction(event,{dispatch:false,exclude:drag.source,
          targetKind:destinationKinds[drag.source.kind]??null});
        onDrag(drag.source,'end',{position:pointerWorldPosition(event),target:hit?.meta??null,event});
      }else{
        onDrag(drag.source,'cancel',{event});
        raycastInteraction(event);
      }
    }else if(!drag.moved){
      const picked=raycastInteraction(event);
      // Clicking empty ground releases the current object just like releasing
      // a drag. No scorer or destination is invoked by a blank click.
      if(!picked&&!authoring)onInteraction({kind:'scene-empty'},{event});
    }
    cameraDrag=null;
    try{canvas.releasePointerCapture?.(event.pointerId);}catch{}
  }
  function onWheel(event){
    if(!authoring&&!assemblyMode)return;
    event.preventDefault();
    if(!authoring){
      if(assemblyPickup){
        // Move along the grabbed ray without moving the entire camera.
        const unit=event.deltaMode===1?16:event.deltaMode===2?canvas.clientHeight:1;
        const step=clamp(event.deltaY*unit,-160,160)*(event.shiftKey?0.001:0.003);
        assemblyPickup.depth=clamp(assemblyPickup.depth+step,1,65);
        assemblyPickup.follow=true;
        if(cameraDrag?.mode==='assembly-grab')cameraDrag.moved=true;
        syncAssemblyPickup();
        return;
      }
      assemblyZoom=clamp(assemblyZoom*Math.exp(event.deltaY*0.001),0.5,2.5);
      return;
    }
    orbitDistance=clamp(orbitDistance*Math.exp(event.deltaY*0.001),2.5,350);
    camera.far=Math.max(120,orbitDistance*12);
    camera.updateProjectionMatrix();
    requestFrame();
  }
  function onPointerCancel(event){
    if(!cameraDrag||cameraDrag.pointerId!==event.pointerId)return;
    if(cameraDrag.mode==='assembly-grab'||cameraDrag.mode==='assembly-drop')stopAssemblyPickup();
    else if(cameraDrag.mode==='object')onDrag(cameraDrag.source,'cancel',{event});
    cameraDrag=null;
  }
  function onKeyDown(event){
    const code=event.code;
    if(code==='Escape'&&stopAssemblyPickup()){event.preventDefault();return;}
    if(!['KeyW','KeyS','KeyA','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(code))return;
    event.preventDefault();
    if(code==='KeyW'||code==='ArrowUp')movement.forward=true;
    if(code==='KeyS'||code==='ArrowDown')movement.back=true;
    if(code==='KeyA'||code==='ArrowLeft')movement.left=true;
    if(code==='KeyD'||code==='ArrowRight')movement.right=true;
  }
  function onKeyUp(event){
    const code=event.code;
    if(code==='KeyW'||code==='ArrowUp')movement.forward=false;
    if(code==='KeyS'||code==='ArrowDown')movement.back=false;
    if(code==='KeyA'||code==='ArrowLeft')movement.left=false;
    if(code==='KeyD'||code==='ArrowRight')movement.right=false;
  }

  function clearKeys(){for(const key of Object.keys(movement))movement[key]=false;}
  canvas.tabIndex=0;
  canvas.addEventListener('blur',clearKeys);
  globalThis.addEventListener?.('blur',clearKeys);
  canvas.addEventListener('pointerdown',onPointerDown);
  canvas.addEventListener('pointermove',onPointerMove);
  canvas.addEventListener('pointerup',onPointerUp);
  canvas.addEventListener('pointercancel',onPointerCancel);
  canvas.addEventListener('lostpointercapture',onPointerCancel);
  canvas.addEventListener('wheel',onWheel,{passive:false});
  canvas.addEventListener('keydown',onKeyDown);
  canvas.addEventListener('keyup',onKeyUp);
  if(authoring&&typeof ResizeObserver==='function'){
    canvasResizeObserver=new ResizeObserver(()=>requestFrame());
    canvasResizeObserver.observe(canvas);
  }
  requestFrame();

  return {
    physics:physicsWorld.kind,
    scene,
    camera,
    reset:clearStage,
    stopAssemblyPickup,
    addBox,
    addZone,
    addNode,
    addCage,
    addModel,
    setPieceVisual,
    pieceAt:event=>raycastInteraction(event,{dispatch:false})?.meta,
    setTransform,
    updateCage,
    getObjectLocalBounds,
    setObjectVisibility,
    setCageHandlesVisible,
    focusOn,
    frameObjects,
    setAssemblyMode,
    projectAssemblyDepth,
    connect,
    connectToPlayer,
    connectToPointer,
    setPointerTarget,
    disconnect,
    carry,
    getTranslation,
    setTranslation,
    highlight,
    playerDistanceTo,
    playerPosition:()=>[player.position.x,player.position.y,player.position.z],
    resetPlayer,
    nudgePlayer,
    setMovementVector,
    destroy() {
      alive=false;
      cancelAnimationFrame(raf);
      canvasResizeObserver?.disconnect();
      canvasResizeObserver=null;
      canvas.removeEventListener('pointerdown',onPointerDown);
      canvas.removeEventListener('pointermove',onPointerMove);
      canvas.removeEventListener('pointerup',onPointerUp);
      canvas.removeEventListener('pointercancel',onPointerCancel);
      canvas.removeEventListener('lostpointercapture',onPointerCancel);
      canvas.removeEventListener('wheel',onWheel);
      canvas.removeEventListener('keydown',onKeyDown);
      canvas.removeEventListener('keyup',onKeyUp);
      canvas.removeEventListener('blur',clearKeys);
      globalThis.removeEventListener?.('blur',clearKeys);
      setMovementVector(0,0);
      clearKeys();
      clearStage();
      physicsWorld.destroy?.();
      renderer.dispose();
      if(sky)disposeObject(sky);
      disposeObject(ground);
      disposeObject(grid);
      disposeObject(player);
    },
  };
}
