import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {std,wood,glow,tau,halo} from './surfaces.js';
export const brass=std(0xe6a755,.31,.64),gold=std(0xffce79,.28,.48),oak=wood(0x965939),dark=wood(0x512e26),rim=wood(0x3d2522),iron=std(0x29272b,.42,.47),red=wood(0xac4331),bulb=glow(new T.Color(5,2.55,.86));
export function put(parent,obj,x=0,y=0,z=0,angle=0){
  obj.position.set(x,y,z);obj.rotation.y=angle;parent.add(obj);return obj;
}
export const group=(p,...pos)=>put(p,new T.Group(),...pos);
export function mesh(p,geo,mat,...pos){
  const o=put(p,new T.Mesh(geo,mat),...pos);
  o.castShadow=!mat.isMeshBasicMaterial && !mat.transparent;o.receiveShadow=true;return o;
}
const cube=new T.BoxGeometry(),sphere=new T.SphereGeometry(1,14,10);
export function box(p,m,x,y,z,w,h,d,r=0){
  const obj=mesh(p,r?new RoundedBoxGeometry(w,h,d,1,r):cube,m,x,y,z);
  if(!r)obj.scale.set(w,h,d);
  return obj;
}
export function orb(p,m,x,y,z,w,h=w,d=w){
  const o=mesh(p,sphere,m,x,y,z);o.scale.set(w,h,d);return o;
}
export function rod(p,m,a,b,r,s=r,n=12){
  const start=new T.Vector3(...a),end=new T.Vector3(...b),v=end.clone().sub(start);
  const o=mesh(p,new T.CylinderGeometry(s,r,v.length(),n),m,...start.lerp(end,.5).toArray());
  o.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),v.normalize());return o;
}
export function pipe(p,m,path,r,n=24){
  return mesh(p,new T.TubeGeometry(new T.CatmullRomCurve3(path.map(v=>new T.Vector3(...v))),n,r,8,false),m);
}
export function ring(p,m,x,y,z,R,r){
  return mesh(p,new T.TorusGeometry(R,r,8,40),m,x,y,z);
}
export function turn(p,m,x,y,z,h,r){
  const profile=[[.9,0],[.9,.06],[.55,.1],[.44,.28],[.95,.37],[1,.44],[.67,.53],[.4,.58],[.36,.78],[.7,.86],[.56,.91],[.8,.96],[.8,1]];
  mesh(p,new T.LatheGeometry(profile.map(([a,b])=>new T.Vector2(a*r,b*h)),12),m,x,y,z);
}
export function frame(p,m,x,y,z,w,h,t,d){
  for(const side of [-1,1]){
    box(p,m,x+side*(w-t)/2,y,z,t,h,d);
    box(p,m,x,y+side*(h-t)/2,z,w-t*2,t,d);
  }
}
export function point(p,x,y,z,power,reach,color=0xffa052){
  return put(p,new T.PointLight(color,power,reach,1.65),x,y,z);
}
export function bloom(p,x,y,z,size,color=0xff892e,opacity=.6){
  const mat=new T.SpriteMaterial({map:halo,color,blending:T.AdditiveBlending,transparent:true,opacity,depthWrite:false});
  const o=put(p,new T.Sprite(mat),x,y,z);o.scale.set(size,size,1);return o;
}
export function shade(p,x,y,z,w,d){
  const mat=new T.MeshBasicMaterial({map:halo,transparent:true,opacity:.96,depthWrite:false,color:0});
  mesh(p,new T.PlaneGeometry(w,d),mat,x,y,z).rotation.x=-Math.PI/2;
}
export function sconce(parent,x,y,z,lit=true){
  const p=group(parent,x,y,z);
  orb(p,brass,0,0,0,.125,.21,.054);
  pipe(p,brass,[[0,0,0],[0,-.09,.14],[0,-.055,.23],[0,.11,.25]],.025);
  rod(p,brass,[0,.08,.25],[0,.17,.25],.03,.115);
  orb(p,bulb,0,.285,.25,.093,.155,.093);
  rod(p,gold,[0,.415,.25],[0,.46,.25],.075,.031);
  bloom(p,0,.3,.31,1.7);
  if(lit)point(p,0,.31,.46,3.6,3.9);
}
export function chandelier(parent,x,y,z,r){
  const p=group(parent,x,y,z);
  rod(p,iron,[0,.09,0],[0,1.32,0],.025);turn(p,brass,0,-.28,0,.98,.14);
  for(let i=0;i<8;i++){
    const q=group(p,0,0,0,i*tau/8);
    pipe(q,brass,[[0,.08,0],[r*.38,-.055,0],[r*.89,-.08,0],[r,.14,0]],.026);
    pipe(q,gold,[[0,.55,0],[r*.65,.05,0],[r*.79,.18,0],[r*.66,.19,0]],.013);
    rod(q,gold,[r,.12,0],[r,.17,0],.035,.108);
    rod(q,bulb,[r,.17,0],[r,.32,0],.031);
    orb(q,bulb,r,.36,0,.033,.074,.033);bloom(q,r,.37,0,.75);
    orb(q,gold,r*.72,-.17,0,.036,.091,.036);
  }
  ring(p,brass,0,-.044,0,r*.84,.028).rotation.x=Math.PI/2;
  point(p,0,.06,0,13,5.8);bloom(p,0,.15,0,3.3,0xff993e,.28);
}
// Merge static surfaces per material and cutaway section. Moving gates and lights stay independent.
export function batch(root){
  root.updateWorldMatrix(true,true);
  const inverse=root.matrixWorld.clone().invert(),sets=new Map();
  root.traverse(o=>{
    if(!o.isMesh||o.material.transparent)return;
    const list=sets.get(o.material)??[];list.push(o);sets.set(o.material,list);
  });
  for(const [m,objects] of sets){
    if(objects.length<2)continue;
    const parts=objects.map(o=>{
      const g=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone();
      g.applyMatrix4(new T.Matrix4().multiplyMatrices(inverse,o.matrixWorld));o.removeFromParent();
      return g;
    });
    mesh(root,mergeGeometries(parts),m);
    parts.forEach(g=>g.dispose());
  }
}
