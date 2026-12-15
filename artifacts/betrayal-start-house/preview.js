import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import figure from '../../public/assets/betrayal/models/father-warren-leung.glb';
import {H,makeHouse,rooms,roomX,stepPoint,steps} from './house.js';
import {makeLift} from './lift.js';
import {put,group,ring,brass,shade,point} from './joinery.js';
const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,.1,140);
const renderer=new T.WebGLRenderer({alpha:true,antialias:true,powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(devicePixelRatio,1.75));
renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;
renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.1;
document.body.prepend(renderer.domElement);
const controls=new OrbitControls(camera,renderer.domElement);
controls.minPolarAngle=.29;controls.maxPolarAngle=1.33;controls.minZoom=.55;controls.maxZoom=5;
const sun=put(scene,new T.DirectionalLight(0xffd9a4,.96),1,15,8);
sun.target=put(scene,new T.Object3D(),6,0,0);
sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);sun.shadow.normalBias=.022;sun.shadow.bias=-.00024;sun.shadow.radius=3;
Object.assign(sun.shadow.camera,{left:-16,right:16,top:15,bottom:-15,near:.5,far:45});
put(scene,new T.HemisphereLight(0xc1d0e8,0x675264,.72));
put(scene,new T.DirectionalLight(0x8dbaff,.39),-4,6,-12);
const house=makeHouse(scene),lift=makeLift(scene),player=group(scene);
// A vertical section through the centre of the lift exposes the moving cabin.
renderer.localClippingEnabled=true;
const slot=[new T.Plane(new T.Vector3(1,0,0),50), new T.Plane(new T.Vector3(-1,0,0),50)];
const cutMaterials=new Map();
for(const section of Object.values(house)){
  section.traverse(o=>{
    if(!o.isMesh)return;
    if(!cutMaterials.has(o.material)){
      const mat=o.material.clone();
      mat.clippingPlanes=slot;mat.clipIntersection=true;
      cutMaterials.set(o.material,mat);
    }
    o.material=cutMaterials.get(o.material);
  });
}
const nav=document.querySelector('nav'),label=document.querySelector('output');
const V=(...a)=>new T.Vector3(...a);
const ground=roomX('hallway'),door=roomX('entrance-hall');
const poses={
  all:[[6.6,2.87,0],[.277,.6,1],29.6],
  'entrance-hall':[[door,1.37,0],[-.64,.84,1],12.6],
  hallway:[[ground,1.27,0],[.34,.9,1],13],
  'grand-staircase':[[0,1.6,0],[-.17,.96,1],15.4],
  'upper-landing':[[0,H+.86,0],[.54,1.09,1],13.8],
  'basement-landing':[[0,-H+1.63,0],[.43,.9,1],14.1],
};
const ids=['entrance-hall','hallway','grand-staircase','upper-landing','basement-landing'];
const names=Object.fromEntries(rooms.map(r=>[r.id,r.name.replace('起始点','平台')]));
const nodes={
  'entrance-hall':[door,0,0],hallway:[ground,0,0],'grand-staircase':[3.2,0,-.27],
  'upper-landing':[-1.58,H,-2.38],'basement-landing':[.04,-H,.15],
  g:[2.94,0,-2.32],w:[-2.85,0,-2.32],u:[-2.92,H,-.27],b:[2.9,-H,.14],
  '0':[0,0,-2.34],'1':[0,H,-2.34],'-1':[0,-H,-2.34],
};
const edges={};
function link(a,b,via=[]){
  (edges[a]??={})[b]=[...via,nodes[b]];
  (edges[b]??={})[a]=[...via.slice().reverse(),nodes[a]];
}
link(ids[0],ids[1]);link(ids[1],ids[2]);
const flight=up=>Array.from({length:steps+1},(_,i)=>stepPoint(up,i/steps));
link(ids[2],'u',flight(true));link('u',ids[3],[[-2.92,H,-2.38]]);link(ids[3],'1');
link(ids[2],'g');link('g','0');link('0','w');
link('w','b',[[-2.85,0,2.37],...flight(false),[2.9,-H,2.37]]);
link('b',ids[4]);link(ids[4],'-1');
function route(a,b,previous){
  if(a===b)return [];
  for(const [to,path] of Object.entries(edges[a])){
    if(to===previous)continue;
    const rest=route(to,b,a);
    if(rest)return path.concat(rest);
  }
}
let here=ids[0],mode='all',carLevel=0,span=26,busy=false,manual=false,job=null,frame=0;
let target,offset,desiredSpan;
function cameraTo(center,angle,width){
  target=V(...center);offset=V(...angle).normalize().multiplyScalar(44);desiredSpan=width;manual=false;
}
function view(id){
  mode=id;cameraTo(...poses[id]);label.textContent=id==='all'?'小黑屋　·　初始宅邸':names[id];
  highlight(id);request();
}
function highlight(id){for(const b of nav.children)b.setAttribute('aria-current',String(b.dataset.id===id))}
function resize(){
  const aspect=innerWidth/innerHeight,w=Math.max(span,span*.648*aspect);
  camera.left=-w/2;camera.right=w/2;camera.top=w/2/aspect;camera.bottom=-camera.top;
  camera.updateProjectionMatrix();
}
function size(){renderer.setSize(innerWidth,innerHeight);resize();request()}
function request(){if(!frame)frame=requestAnimationFrame(render)}
let last=0,dirty=true;
function render(now){
  frame=0;const dt=Math.min(.1,(now-last)/1000);last=now;
  if(job){
    const f=T.MathUtils.clamp((now-job.start)/job.duration,0,1);
    job.draw(f);
    if(f===1){const finish=job.finish;job=null;finish()}else request();
  }
  if(!manual&&target){
    const f=1-Math.exp(-dt*7);
    controls.target.lerp(target,f);camera.position.lerp(offset.clone().add(target),f);
    span+=(desiredSpan-span)*f;camera.zoom+=(1-camera.zoom)*f;resize();controls.update();
    if(controls.target.distanceTo(target)>.001||camera.position.distanceTo(offset.clone().add(target))>.001||Math.abs(span-desiredSpan)>.001||Math.abs(camera.zoom-1)>.001)request();
  }
  const from=camera.position.clone().sub(controls.target).normalize();
  const overview=mode==='all';
  const riding=mode==="shaft";
  for(const plane of slot)plane.constant=riding?-1.06:50;
  const basement=!overview&&!riding&&player.position.y<-.55;
  const atLift=riding||mode==='lift'||mode==='walk'&&player.position.z<-.7;
  const back=from.z<-.23;
  const high=overview||riding||player.position.y>3.77;
  house.hatch.visible=!basement;
  house.highHatch.visible=high;
  house.pipes.visible=true;
  house.base.visible=!basement;
  house.upper.visible=high;
  house.upperLip.visible=high&&!overview&&!riding;
  house.front.visible=back&&!basement;
  house.topFront.visible=back&&high;
  house.highWest.visible=high&&from.x>-.28;
  house.highBack.visible=high&&!back;
  house.westWall.visible=!basement&&from.x>-.28;
  house.endWall.visible=!basement&&from.x<.2;
  house.farWall.visible=!basement&&!back;
  house.cutCellar.visible=back;
  house.eastCellar.visible=from.x<.22;
  house.westCellar.visible=from.x>-.22;
  house.flight.visible=!riding&&!basement&&(!atLift||high);
  house.bridge.visible=high||(house.flight.visible&&!(mode==='walk'&&player.position.x<-1.65&&player.position.y<=0));
  house.down.visible=!basement||mode==='walk'&&player.position.z>1.6;
  for(const stop of lift.stops){
    stop.q.visible=stop.level<0||(stop.level===0?!basement:high);
    stop.gate.visible=stop.header.visible=stop.q.visible&&!riding;
  }
  lift.car.visible=riding||lift.car.position.y<(high?10:basement?-2.9:1.2);
  for(const rope of lift.cables)rope.visible=riding;
  renderer.render(scene,camera);
  if(dirty){
    console.info('宅邸',renderer.info.render.calls,renderer.info.render.triangles,renderer.info.memory.textures);dirty=false;
  }
}
const ease=f=>f*f*(3-2*f);
function animate(duration,draw){return new Promise(finish=>{job={duration,draw,finish,start:performance.now()};request()})}
function follow(){
  if(!manual)target.copy(player.position).add(V(0,1.1,0));
}
async function walk(points){
  if(!points.length)return;
  let start=player.position.clone(),length=0;
  const segments=points.map(a=>{
    const end=V(...a),dist=end.distanceTo(start);
    const seg={start,end,dist,at:length};
    length+=dist;start=end;return seg;
  });
  await animate(1000*length/3.65,t=>{
    const d=t*length;
    const {start,end,at,dist}=segments.find(s=>s.at+s.dist>=d)??segments.at(-1);
    const f=Math.min(1,(d-at)/dist);
    player.rotation.y=Math.PI/2+Math.atan2(end.x-start.x,end.z-start.z);
    player.position.lerpVectors(start,end,f);
    if(start.y!==end.y)player.position.y=start.y+(end.y-start.y)*(end.y>start.y?Math.min(f*2,1):Math.max(f*2-1,0));
    follow();
  });
}
async function go(id){
  if(busy)return;
  if(id==='all'||here===id){view(id);return}
  busy=true;mode='walk';highlight(id);label.textContent='前往'+names[id];
  cameraTo(player.position.toArray(),[.15,1.13,1],14);
  await walk(route(here,id));here=id;busy=false;view(id);
}
async function ride(){
  if(busy)return;
  busy=true;mode='lift';highlight('lift');
  const floor=Math.round(player.position.y/H),next=floor===1?-1:floor+1;
  label.textContent='试乘电梯　·　候梯';
  cameraTo(player.position.toArray(),[.32,.9,1],13);
  await walk(route(here,String(floor)));
  cameraTo([0,floor*H+1.2,-2.48],[.16,.48,1],10.4);
  if(carLevel!==floor)await animate(1450*Math.abs(floor-carLevel),f=>lift.move(H*T.MathUtils.lerp(carLevel,floor,ease(f)),0));
  await animate(650,f=>lift.move(floor*H,ease(f)));
  await walk([[0,floor*H,-4.54]]);
  player.rotation.y=1.68;
  await animate(650,f=>lift.move(floor*H,1-ease(f)));
  label.textContent='试乘电梯　·　'+(next>floor?'上行':'下行');
  mode='shaft';
  cameraTo([0,floor*H+1.18,-3.75],[0,.45,1],11.2);
  await animate(2950*Math.abs(next-floor),f=>{
    const y=H*T.MathUtils.lerp(floor,next,ease(f));lift.move(y,0);player.position.y=y;
    if(!manual)target.set(0,y+1.13,-3.75);
  });
  carLevel=next;mode='lift';
  cameraTo([0,next*H+1.2,-2.48],[.16,.48,1],10.4);
  await animate(650,f=>lift.move(next*H,ease(f)));
  await walk([nodes[next]]);here=String(next);
  await animate(650,f=>lift.move(next*H,1-ease(f)));
  label.textContent='试乘电梯　·　'+['地下室','地面层','上层'][next+1]+'到站';
  cameraTo([0,next*H+1,-.45],[.37,.86,1],13.4);busy=false;request();
}
async function run(){
  const gltf=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(figure.buffer,'');
  const model=gltf.scene;model.scale.setScalar(1.57);
  model.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true}});
  put(player,model,0,.032,0);
  ring(player,brass,0,.053,0,.567,.024).rotation.x=Math.PI/2;
  shade(player,0,.025,0,2.6,2.6);
  point(player,0,2.15,.7,2.3,2.86,0xffdfaa);
  player.position.set(...nodes[here]);player.rotation.y=1.93;
  for(const id of ['all',...ids,'lift']){
    const b=document.createElement('button');b.dataset.id=id;b.textContent=names[id]??(id==='all'?'全景':'试乘电梯');
    b.onclick=id==='lift'?ride:()=>go(id);nav.appendChild(b);
  }
  addEventListener('keydown',e=>{
    if(e.key.toLowerCase()==='h')for(const el of document.querySelectorAll('nav,small,output'))el.hidden=!el.hidden;
    if('0123456'.includes(e.key))nav.children[Number(e.key)]?.click();
  });
  controls.addEventListener('start',()=>manual=true);controls.addEventListener('change',request);
  addEventListener('resize',size);
  view('all');controls.target.copy(target);camera.position.copy(target).add(offset);span=desiredSpan;size();controls.update();
}
run().catch(err=>{label.textContent=err.message;console.error(err)});
