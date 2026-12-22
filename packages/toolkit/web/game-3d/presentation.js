import * as THREE from '../vendor/three.module.js';

// Rounded plaques and pedestals are decorative children of the original
// colliders. Their rotation and silhouette never change the hit volume.
function plaque(width,height,depth,color) {
  const x=width/2-.025,y=height/2-.025,r=Math.min(.18,y*.55);
  const shape=new THREE.Shape();
  shape.moveTo(-x+r,-y);
  shape.lineTo(x-r,-y); shape.quadraticCurveTo(x,-y,x,-y+r);
  shape.lineTo(x,y-r); shape.quadraticCurveTo(x,y,x-r,y);
  shape.lineTo(-x+r,y); shape.quadraticCurveTo(-x,y,-x,y-r);
  shape.lineTo(-x,-y+r); shape.quadraticCurveTo(-x,-y,-x+r,-y);
  const geometry=new THREE.ExtrudeGeometry(shape,{
    depth,bevelSegments:2,bevelSize:.025,bevelThickness:.025,curveSegments:5,
  });
  geometry.center();
  const mesh=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({color,roughness:.43,metalness:.1}));
  mesh.castShadow=true;
  return mesh;
}

function doubleFace(map,width,height,depth) {
  const group=new THREE.Group();
  const material=new THREE.MeshBasicMaterial({map,alphaTest:.47,toneMapped:false});
  const geometry=new THREE.PlaneGeometry(width,height);
  for(const sign of [-1,1]) {
    const face=new THREE.Mesh(geometry,material);
    face.position.z=sign*depth/2;
    if(sign<0)face.rotation.y=Math.PI;
    face.name='p2lrn-box-face-label';
    group.add(face);
  }
  return group;
}

export function makeStand(size,color) {
  const foot=new THREE.Mesh(
    new THREE.CylinderGeometry(.47,.5,.16,40),
    new THREE.MeshStandardMaterial({color,roughness:.38,metalness:.21}),
  );
  foot.scale.set(size[0],1,size[2]*.94);
  foot.position.y=.08-size[1]/2;
  foot.castShadow=true;
  const trim=new THREE.Mesh(new THREE.CylinderGeometry(.48,.48,.032,40),
    new THREE.MeshBasicMaterial({color:'#c6f4ff'}));
  trim.position.y=.026;
  foot.add(trim);
  return foot;
}

export function makeTile(map,size,color) {
  const body=plaque(size[0],size[1]*.91,.16,color);
  body.rotation.x=-.19;
  body.position.y=.095;
  body.add(doubleFace(map,size[0]*.94,size[1]*.81,.22));
  return body;
}

export async function makePicture(bytes,size) {
  const image=await createImageBitmap(new Blob([bytes],{type:'image/png'}));
  const canvas=document.createElement('canvas');
  canvas.width=image.width;
  canvas.height=image.height;
  try { canvas.getContext('2d').drawImage(image,0,0); }
  finally { image.close(); }
  const map=new THREE.CanvasTexture(canvas);
  map.colorSpace=THREE.SRGBColorSpace;
  const scale=Math.min(size[0]/canvas.width,size[1]/canvas.height);
  const picture=doubleFace(map,canvas.width*scale,canvas.height*scale,.012);
  picture.rotation.x=-.12;
  picture.position.y=.1;
  return picture;
}

// Extrude the actual system-font glyphs, including diacritics and counters.
// A small fixed mask bounds mesh cost regardless of the authored string.
// The high-resolution faces retain antialiasing at close range.
export function makeLetters(map,size,color) {
  const canvas=document.createElement('canvas');
  const w=canvas.width=320,h=canvas.height=120;
  const ctx=canvas.getContext('2d');
  ctx.drawImage(map.image,0,0,w,h);
  const data=ctx.getImageData(0,0,w,h).data;
  const ink=(x,y)=>x>=0&&y>=0&&x<w&&y<h&&data[(y*w+x)*4+3]>=120;
  const depth=.11,points=[];
  const X=x=>(x/w-.5)*size[0],Y=y=>(.5-y/h)*size[1];
  function edge(x,y,u,v) {
    const a=X(x),b=Y(y),c=X(u),d=Y(v);
    points.push(a,b,depth,c,d,depth,c,d,-depth,a,b,depth,c,d,-depth,a,b,-depth);
  }
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    if(!ink(x,y))continue;
    if(!ink(x-1,y))edge(x,y,x,y+1);
    if(!ink(x+1,y))edge(x+1,y+1,x+1,y);
    if(!ink(x,y-1))edge(x+1,y,x,y);
    if(!ink(x,y+1))edge(x,y+1,x+1,y+1);
  }
  const walls=new THREE.BufferGeometry();
  walls.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  walls.computeVertexNormals();
  const relief=doubleFace(map,size[0],size[1],depth*2);
  relief.name='p2lrn-extruded-letters';
  relief.add(new THREE.Mesh(walls,new THREE.MeshStandardMaterial({color,side:THREE.DoubleSide})));
  relief.position.y=.18;
  relief.rotation.x=-.16;
  return relief;
}

export function fitModel(model,size) {
  const bounds=new THREE.Box3().setFromObject(model);
  const extent=bounds.getSize(new THREE.Vector3());
  const scale=Math.min(...extent.toArray().map((n,i)=>size[i]/n));
  if(!Number.isFinite(scale)||scale<=0)throw new Error('Empty GLB bounds');
  const group=new THREE.Group();
  group.add(model);
  model.position.sub(bounds.getCenter(new THREE.Vector3()));
  group.scale.setScalar(scale);
  group.position.y=.16+(extent.y*scale-size[1])/2;
  return group;
}

// A single unlit panoramic backdrop, independent of collision and picking.
export function mountainSky() {
  const canvas=document.createElement('canvas');
  canvas.width=2048;canvas.height=512;
  const ctx=canvas.getContext('2d');
  const sky=ctx.createLinearGradient(0,0,0,512);
  for(const [at,color] of [[0,'#0c1937'],[.31,'#255398'],[.49,'#75cbe0'],[.54,'#ffd7af'],[1,'#0e2243']])
    sky.addColorStop(at,color);
  ctx.fillStyle=sky;ctx.fillRect(0,0,2048,512);
  ctx.fillStyle='#ffefd6';ctx.beginPath();ctx.arc(922,218,23,0,Math.PI*2);ctx.fill();
  ['#668aae','#3f6591','#233e66'].forEach((color,i)=>{
    ctx.beginPath();ctx.moveTo(0,512);
    for(let x=0;x<=2048;x+=16) {
      const t=x*Math.PI/1024;
      ctx.lineTo(x,243+i*19+18*Math.sin(t*7+i)+13*Math.cos(t*17+i)+6*Math.sin(t*43));
    }
    ctx.lineTo(2048,512);ctx.fillStyle=color;ctx.fill();
  });
  const map=new THREE.CanvasTexture(canvas);
  map.colorSpace=THREE.SRGBColorSpace;
  const skyMesh=new THREE.Mesh(new THREE.CylinderGeometry(56,56,94,64,1,true),
    new THREE.MeshBasicMaterial({map,side:THREE.BackSide,fog:false,depthWrite:false}));
  skyMesh.renderOrder=-1;
  return skyMesh;
}
