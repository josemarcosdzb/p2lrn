import RAPIER from '../../vendor/rapier3d.mjs';

let readyPromise = null;

async function ready() {
  if (!readyPromise) readyPromise = RAPIER.init().then(() => RAPIER);
  return readyPromise;
}

export async function createRapierPhysicsWorld({gravity = [0,-9.81,0]} = {}) {
  const api = await ready();
  const world = new api.World({x:gravity[0],y:gravity[1],z:gravity[2]});
  const bodies = new Map();
  const extents=new Map();
  // Pointer teleports bypass the solver. Use the actual rotated cuboid
  // support on Y, including a box that has fallen onto its side.
  function confine(p,half,{x,y,z,w}){
    const [a,b,c]=half;
    const dx=Math.abs(1-2*(y*y+z*z))*a+2*Math.abs(x*y-z*w)*b+2*Math.abs(x*z+y*w)*c;
    const dy=2*Math.abs(x*y+z*w)*a+Math.abs(1-2*(x*x+z*z))*b+2*Math.abs(y*z-x*w)*c;
    const dz=2*Math.abs(x*z-y*w)*a+2*Math.abs(y*z+x*w)*b+Math.abs(1-2*(x*x+y*y))*c;
    const limitX=Math.max(0,11.7-dx),limitZ=Math.max(0,12.7-dz);
    return {x:Math.max(-limitX,Math.min(limitX,p.x)),y:Math.max(p.y,dy),z:Math.max(-limitZ,Math.min(limitZ,p.z))};
  }

  return {
    kind:'rapier',
    createGround({position=[0,-0.15,0], halfExtents=[12,0.15,12]}={}) {
      const body=world.createRigidBody(api.RigidBodyDesc.fixed().setTranslation(position[0],position[1],position[2]));
      const collider=api.ColliderDesc.cuboid(halfExtents[0],halfExtents[1],halfExtents[2]).setFriction(0.9);
      world.createCollider(collider,body);
      return body;
    },
    createBox({id,position=[0,1,0],halfExtents=[0.75,0.45,0.75],dynamic=true}={}) {
      const desc=(dynamic?api.RigidBodyDesc.dynamic():api.RigidBodyDesc.kinematicPositionBased())
        .setTranslation(position[0],Math.max(position[1],halfExtents[1]),position[2]);
      if(dynamic)desc.setCcdEnabled(true);
      extents.set(String(id),[...halfExtents]);
      const body=world.createRigidBody(desc);
      const collider=api.ColliderDesc.cuboid(halfExtents[0],halfExtents[1],halfExtents[2])
        .setFriction(0.82)
        .setRestitution(0.08);
      world.createCollider(collider,body);
      bodies.set(String(id),body);
      return body;
    },
    setTranslation(id,position,{wake=true}={}) {
      const body=bodies.get(String(id));
      if (!body) return false;
      const p={x:position[0],y:position[1],z:position[2]};
      body.setTranslation(confine(p,extents.get(String(id)),body.rotation()),wake);
      body.setLinvel({x:0,y:0,z:0},wake);
      body.setAngvel({x:0,y:0,z:0},wake);
      return true;
    },
    transform(id) {
      const body=bodies.get(String(id));
      if (!body) return null;
      return {translation:body.translation(),rotation:body.rotation()};
    },
    applyImpulse(id, impulse, torqueY = 0) {
      const body=bodies.get(String(id));
      if (!body || !body.isDynamic?.()) return false;
      body.applyImpulse({x:Number(impulse[0])||0,y:Number(impulse[1])||0,z:Number(impulse[2])||0},true);
      if (torqueY) body.applyTorqueImpulse({x:0,y:Number(torqueY)||0,z:0},true);
      return true;
    },
    step(delta=1/60) {
      world.timestep=Math.max(1/240,Math.min(1/20,Number(delta)||1/60));
      world.step();
      for(const [key,body] of bodies){
        if(!body.isDynamic()||body.isSleeping())continue;
        const p=body.translation(),safe=confine(p,extents.get(key),body.rotation());
        if(Math.max(Math.abs(p.x-safe.x),safe.y-p.y,Math.abs(p.z-safe.z))>0.00001){
          body.setTranslation(safe,false);
          const v=body.linvel();
          for(const axis of ['x','y','z']){
            if((p[axis]-safe[axis])*v[axis]>0)v[axis]=0;
          }
          body.setLinvel(v,false);
        }
      }
    },
    remove(id) {
      const key=String(id);
      const body=bodies.get(key);
      if (!body) return;
      world.removeRigidBody(body);
      bodies.delete(key);extents.delete(key);
    },
    destroy() {
      bodies.clear();extents.clear();
      world.free?.();
    },
  };
}
