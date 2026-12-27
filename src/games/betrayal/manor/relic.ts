import * as T from "three";

// One engraving for the outer bezel and one for the recessed face. These
// textures are generated per performance, never fetched during a shot.
export function engraving(egypt: boolean, bezel: boolean) {
  const canvas = document.createElement("canvas");
  const size = canvas.width = canvas.height = 1024;
  const ink = canvas.getContext("2d")!;
  let seed = 58;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  ink.translate(512,512);
  const wash = ink.createRadialGradient(0,0,0,0,0,512);
  wash.addColorStop(0, egypt ? "#144b49" : "#341a27");
  wash.addColorStop(.59, "#121e1f");
  wash.addColorStop(.86, bezel ? "#714623" : "#091114");
  wash.addColorStop(1, "#191516");
  ink.fillStyle = wash;
  ink.fillRect(-512,-512,size,size);
  ink.lineWidth=2;
  ink.strokeStyle="#ac8744";
  function ring(radius: number) {
    ink.beginPath(); ink.arc(0,0,radius,0,Math.PI*2); ink.stroke();
  }
  for (const r of [120,130,194,256,269,305,344,360,372,393,403,409,463,478,480,507]) ring(r);
  for (let i=0; i<120; i++) {
    ink.rotate(Math.PI / 60);
    ink.fillStyle=i%5 ? "#c78a42" : "#f4d991";
    ink.fillRect(-1,475,i%5 ? 2 : 4,i%5 ? 14 : 27);
    if (i%2) continue;
    ink.beginPath(); ink.moveTo(0,172); ink.lineTo(-19,348); ink.lineTo(0,312);
    ink.lineTo(19,348); ink.closePath(); ink.stroke();
    if(egypt) {
      ink.save(); ink.translate(0,-434); ink.strokeStyle="#ffda89"; ink.lineWidth=3;
      ink.beginPath();
      if (i%8===0) {
        ink.arc(0,-7,8,0,Math.PI*2);ink.moveTo(0,1);ink.lineTo(0,20);
        ink.moveTo(-13,4);ink.lineTo(13,4);
      } else if(i%6===0) {
        ink.moveTo(-17,0);ink.quadraticCurveTo(0,-16,17,0);ink.quadraticCurveTo(0,16,-17,0);
        ink.moveTo(4,0);ink.arc(0,0,4,0,Math.PI*2);
      } else {
        for(let k=-1;k<2;k++){ink.moveTo(-13,k*8);ink.lineTo(0,k*8-6);ink.lineTo(13,k*8);}
      }
      ink.stroke(); ink.restore();
    }
  }
  if(!egypt) {
    ink.fillStyle="#fce2ae"; ink.font="bold 50px Georgia, serif"; ink.textAlign="center";
    for(const n of ["XII","I","II","III","IV","V","VI","VII","VIII","IX","X","XI"]){
      ink.fillText(n,0,-418);ink.rotate(Math.PI/6);
    }
  }
  for (let i=0; i<43000; i++) {
    ink.fillStyle=i%3 ? "#15110e3d" : "#ffdfa832";
    ink.fillRect(random()*1024-512,random()*1024-512,random()*4,random()*3);
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=4;
  return map;
}

export function makeRelic(egypt: boolean) {
  const root = new T.Group();
  const brass = new T.MeshPhongMaterial({color:0xb27936,specular:0xffedb1,shininess:36});
  const edge = new T.MeshPhongMaterial({color:0xe1ac57,specular:0xffedd4,shininess:75});
  const enamel = new T.MeshPhongMaterial({color:egypt ? 0x008a89 : 0x930619,specular:0xbff5ec,shininess:64});
  const lapis = new T.MeshPhongMaterial({color:egypt ? 0x143c5b : 0x401628,specular:0x92c7f1,shininess:44});
  const rim = new T.MeshPhongMaterial({color:0x251915,specular:0xe5aa62,shininess:21});
  const crystal = new T.MeshPhongMaterial({color:0xb6220f,specular:0xffc967,emissive:0x731300,shininess:40});
  function solid(parent:T.Object3D, geometry:T.BufferGeometry, material:T.Material, x=0,y=0,z=0) {
    const object=new T.Mesh(geometry,material);
    object.position.set(x,y,z);
    parent.add(object);
    return object;
  }
  const disc = solid(root,new T.CircleGeometry(2.43,128),new T.MeshPhongMaterial({
    map:engraving(egypt,false),specular:0x5f482c,shininess:20
  }),0,0,-.25);
  const bezel = solid(root,new T.RingGeometry(2.02,2.51,160),new T.MeshPhongMaterial({
    map:engraving(egypt,true),specular:0xaf8856,shininess:28
  }),0,0,-.1);
  for (const [r,thickness,z] of [[2.54,.11,-.19],[2.49,.032,-.04],[2.31,.013,-.052],[2.02,.055,-.06],
    [1.95,.015,-.11],[1.6,.023,-.15],[1.55,.012,-.15],[1.07,.018,-.14],[.65,.032,-.12]]) {
    solid(root,new T.TorusGeometry(r,thickness,12,144),r===2.54?rim:brass,0,0,z);
  }
  const orb = new T.SphereGeometry(1,32,20);
  function jewel(parent: T.Object3D, mat:T.Material,x:number,y:number,z:number,w:number,h:number,d:number) {
    const object=solid(parent,orb,mat,x,y,z);
    object.scale.set(w,h,d);
    return object;
  }
  for(let i=0;i<24;i++){
    const a=i*Math.PI/12;
    jewel(bezel, i%3?edge:crystal,1.993*Math.cos(a),1.993*Math.sin(a),.13,.049,.049,.046);
  }
  // A worn surface breaks up the moving highlights on the metalwork.
  const grain = new Uint8Array(256 * 256);
  for(let i=0;i<grain.length;i++) grain[i] = (Math.sin(i*138.24)*64459 % 1 + 1)*127;
  const patina = new T.DataTexture(grain,256,256,T.RedFormat);
  patina.wrapS = patina.wrapT = T.RepeatWrapping;
  patina.magFilter = T.LinearFilter;
  patina.minFilter = T.LinearMipmapLinearFilter;
  patina.generateMipmaps=true;
  patina.needsUpdate=true;
  for(const material of [brass,edge,rim,disc.material,bezel.material] as T.MeshPhongMaterial[]) {
    material.bumpMap=patina;
    material.bumpScale=.008;
  }
  const fans:T.Group[]=[];
  const hands:T.Group[]=[];
  if(egypt) {
    // Each feather is bevelled along its own curved contour, with a raised
    // inset of alternating turquoise and blue enamel.
    const blade = new T.Shape();
    blade.moveTo(-.062,0); blade.lineTo(-.102,.7);
    blade.quadraticCurveTo(-.106,.91,-.018,1.04);
    blade.quadraticCurveTo(.087,.93,.096,.78);
    blade.lineTo(.062,0);blade.closePath();
    const plume = new T.ExtrudeGeometry(blade,{depth:.043,bevelSegments:3,steps:1,bevelThickness:.02,bevelSize:.017});
    for(const side of [1,-1]){
      const wing=new T.Group();
      wing.position.set(side*.26,.1,.15);
      root.add(wing); fans.push(wing);
      for(let i=0;i<12;i++){
        const t=i/11;
        const spread=1.16+t*.92;
        const feather = solid(wing,plume,brass,0,0,i*.004);
        feather.rotation.z=-side*(2.55-t*1.39);
        feather.scale.y=spread;
        const inset=solid(feather,plume,i%3 ? enamel:lapis,0,.14,.063);
        inset.scale.set(.68,.815,.37);
        const stripe=solid(feather,plume,lapis,0,.16,.087);
        stripe.scale.set(.58,.2,.24);
      }
      for(let i=0;i<6;i++){
        const feather=solid(wing,plume,edge,0,.04,.13);
        feather.scale.set(.92,.63+i*.113,.85);
        feather.rotation.z=-side*(2.34-i*.211);
        solid(feather,plume,lapis,0,.08,.059).scale.set(.7,.84,.52);
      }
      // Curved beetle legs, articulated around the central stone.
      for(let i=0;i<3;i++) {
        const endY=[1.13,-.15,-1.08][i];
        const points = [new T.Vector3(side*.21,.22-i*.28,.36),new T.Vector3(side*.6,.47-i*.47,.4),
          new T.Vector3(side*(i===0?.46:.76),endY*.8,.37),new T.Vector3(side*(i===0?.21:.56),endY,.32)];
        solid(root,new T.TubeGeometry(new T.CatmullRomCurve3(points),22,.035,8),edge);
      }
    }
    jewel(root,brass,0,-.14,.37,.47,.71,.29);
    for(const side of [1,-1])jewel(root,lapis,.195*side,-.23,.535,.183,.49,.13).rotation.z=-side*.16;
    jewel(root,edge,0,.24,.52,.456,.285,.18);
    jewel(root,enamel,0,.24,.595,.385,.21,.158);
    jewel(root,brass,0,.525,.4,.266,.205,.18);
    jewel(root,lapis,0,.56,.5,.21,.145,.14);
    for(const side of [1,-1])jewel(root,crystal,.141*side,.598,.596,.048,.048,.052);
    solid(root,new T.TorusGeometry(.33,.036,12,60),edge,0,1.033,.31);
    jewel(root,crystal,0,1.033,.31,.299,.299,.18);
    jewel(root,edge,0,-.965,.25,.076,.1,.076);
    jewel(root,enamel,0,-1.2,.25,.126,.176,.1);
  } else {
    for (const size of [1.84,1.35,.97]) {
      const hand=new T.Group();
      hands.push(hand);root.add(hand);
      const shaft = new T.Shape();
      shaft.moveTo(0,-.35);shaft.lineTo(-.06,.22);shaft.lineTo(-.025,size*.73);
      shaft.lineTo(-.1,size*.78);shaft.lineTo(0,size);shaft.lineTo(.1,size*.78);
      shaft.lineTo(.025,size*.73);shaft.lineTo(.06,.22);shaft.closePath();
      solid(hand,new T.ExtrudeGeometry(shaft,{depth:.025,bevelThickness:.016,bevelSize:.006}),size===1.84?crystal:edge,0,0,hands.length*.07);
    }
    jewel(root,brass,0,0,.36,.21,.21,.102);
    jewel(root,crystal,0,0,.44,.125,.125,.087);
    for(const side of [1,-1]){
      solid(root,new T.TorusGeometry(.18,.035,8,42),brass,side*.96,-.67,.016);
    }
  }
  return { root, disc, bezel, fans, hands, crystal, enamel };
}
