import * as T from "three";
import { makeRelic } from "./relic";

const ease = (low:number, high:number, t:number) => T.MathUtils.smootherstep(t, low, high);

// Render from normalized story time, not wall-clock deltas. Seeking, pausing
// and replaying must land on exactly the same pose and field of dust.
export function createPrologue(canvas: HTMLCanvasElement, egypt: boolean, illustrated = false) {
  const gl = new T.WebGLRenderer({canvas, alpha:true, antialias:true, powerPreference:"low-power"});
  gl.toneMapping = T.ACESFilmicToneMapping;
  gl.toneMappingExposure = .84;
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(38,1,.05,60);
  const {root,disc,bezel,hands,fans,crystal,enamel} = makeRelic(egypt);
  root.visible = !illustrated;
  scene.add(root,new T.HemisphereLight(0xbacde4,0x634531,1.22));
  const rim = new T.DirectionalLight(egypt?0x99e6ff:0x9bb9ed,2.2);
  rim.position.set(-5,3,-.5);
  const lamp = new T.PointLight(0xffcd84,23,14,2);
  const face = new T.DirectionalLight(0xead2b8,1.17);
  face.position.set(3,5,4);
  const fire = new T.PointLight(0xff471b,0,4,2);
  scene.add(rim,lamp,face,fire);
  const focus = new T.Group();
  focus.position.set(0,egypt?1.033:0,.66);
  root.add(focus);
  const brush = document.createElement("canvas");
  brush.width=brush.height=128;
  const ink=brush.getContext("2d")!;
  const glow = ink.createRadialGradient(64,64,0,64,64,64);
  for(const [r,a] of [[0,1],[.09,.8],[.24,.34],[.60,.07],[1,0]]) glow.addColorStop(r,"rgba(255,255,255,"+a+")");
  ink.fillStyle=glow;
  ink.fillRect(0,0,128,128);
  const map=new T.CanvasTexture(brush);
  const flare = new T.Sprite(new T.SpriteMaterial({
    map,transparent:true,opacity:0,color:0xff7e38,depthWrite:false,blending:T.AdditiveBlending
  }));
  flare.scale.setScalar(2.4);
  focus.add(flare);
  const seed = (n:number) => (Math.sin(n*197.57+7)*19643.7%1+1)%1;
  const grit = Array.from({length:3},(_,layer)=>{
    const initial=Array.from({length:[960,148,44][layer]},(_,i)=>[
      seed(3*i+layer*48)*16-8,seed(3*i+1)*10-5,seed(3*i+2)*5-2+layer*.41,
    ]);
    const positions=new T.BufferAttribute(new Float32Array(initial.length*3),3);
    const points=new T.Points(new T.BufferGeometry().setAttribute("position",positions),
      new T.PointsMaterial({color:layer===1?0xffdd96:0xffdfb8,map,transparent:true,
        size:[.058,.148,.36][layer],opacity:[.94,.66,.19][layer],depthWrite:false,blending:T.AdditiveBlending}));
    points.frustumCulled=false;
    scene.add(points);
    return {positions,initial};
  });
  let w=0,h=0;
  function draw(t:number) {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if(!width || !height) return;
    if(width!==w || height!==h){
      w=width; h=height;
      gl.setPixelRatio(Math.min(devicePixelRatio,1650/width,1040/height));
      gl.setSize(width,height,false);
      camera.aspect = w/h;
      camera.setViewOffset(w,h,w/h>1.14 ? -w*.204:0,w/h>1.14 ? 0:h*.207,w,h);
      camera.updateProjectionMatrix();
    }
    const reveal=ease(0,.43,t), awaken=ease(.23,.60,t);
    const pulse=ease(.55,.75,t)-ease(.78,.96,t);
    const push=ease(.76,1,t);
    camera.position.set(1.78*(1-reveal)-.53*t, .23+Math.sin(t*5)*.64,
      (5.4+4.15*reveal-.96*push) * Math.max(1,1.51/(w/h)));
    camera.lookAt(0,.45*(1-reveal)+.08*t,0);
    root.rotation.set(.31*(1-reveal)-.16*t,-.62*(1-reveal)+.11*Math.sin(t*6),-.58*(1-reveal)-.07*Math.sin(t*4));
    disc.rotation.z=.09*t;
    bezel.rotation.z=-(.34*t+.54*awaken);
    fans.forEach((wing,i)=>{
      wing.rotation.z=(i===0?1:-1)*(-.65*(1-awaken)+.085*pulse);
      wing.rotation.y=(i===0?-1:1)*(.59*(1-awaken)+.089*pulse);
    });
    hands.forEach((hand,i)=>{
      const beats=t*12;
      hand.rotation.z=i===0 ? -Math.PI*(Math.floor(beats)+ease(0,.24,beats%1))/6 :
        (i===1?-1:1)*(.46+1.1*(1-awaken))*(1-push);
    });
    const intensity=.065+awaken*.34+.62*pulse+.06*Math.sin(37*t);
    crystal.emissive.setRGB(1,.084,.012).multiplyScalar(intensity*1.35);
    enamel.emissive.setRGB(.008,.078,.089).multiplyScalar(awaken);
    flare.material.opacity=intensity*.94;
    focus.getWorldPosition(fire.position);fire.position.z+=.46;fire.intensity=intensity*.83;
    lamp.position.set(4.3-6.9*t,1.5+1.2*Math.cos(6.5*t),2.7+Math.sin(t*4));
    for(const {positions,initial} of grit) {
      initial.forEach(([x,y,z],i)=>{
        positions.setXYZ(i,x+1.2*t+Math.sin(t*5+i)*.31+.25*pulse*Math.sign(x),
          y+.84*t+Math.cos(t*4+i)*.35,z+.38*awaken);
      });
      positions.needsUpdate=true;
    }
    gl.render(scene,camera);
  }
  function dispose() {
    const resources = new Set<{dispose(): void}>();
    scene.traverse(object=>{
      if(object instanceof T.Mesh || object instanceof T.Points || object instanceof T.Sprite) {
        if(!(object instanceof T.Sprite)) resources.add(object.geometry);
        resources.add(object.material);
        if(object.material.map) resources.add(object.material.map);
        if(object.material.bumpMap) resources.add(object.material.bumpMap);
      }
    });
    resources.forEach(resource=>resource.dispose());
    gl.dispose();
  }
  return {draw,dispose};
}
