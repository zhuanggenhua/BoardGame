import * as T from 'three';
import {BETRAYAL_SHARED_PRE_HAUNT_SETUP as setup} from '../../src/games/betrayal/scenarioConfig.ts';
import {pick,rand,rock,wood,std,tau,wallpaper,carpet,art,cloud,paint} from './surfaces.js';
import {box,mesh,group,orb,pipe,rod,ring,turn,brass,oak,dark,rim,iron,red,gold,bulb,frame,shade,batch,sconce,chandelier,point,bloom} from './joinery.js';
export const H=4.2,half=3.6,levels=[-1,0,1],steps=22;
export const rooms=setup.startingRoomLayout.filter(r=>r.startingTile&&r.state==='discovered');
const origin=rooms.find(r=>r.id==='grand-staircase');
export const roomX=id=>(rooms.find(r=>r.id===id).x-origin.x)*2*half;
const boards=[0x99604a,0x9f6347,0xa56745,0x89543b,0xb67950,0x895036].map(wood);
const stones=[0x998e81,0x77787b,0x737978,0x727577,0x948d7f,0x64635f].map(rock);
const plaster=rock(0xab9b84),mortar=std(0x322f32),velvet=std(0x662127,.91),leaf=std(0x345438);
const stairRug=std(0x1c5b59,.93);
const sides=[-1,1];
function floor(p,x1,x2,z1,z2,basement=false){
  const w=x2-x1,d=z2-z1,x=(x1+x2)/2,z=(z1+z2)/2;
  box(p,basement?mortar:rim,x,-.167,z,w,.28,d);
  const rows=Math.ceil(d/(basement?.59:.235)),depth=d/rows;
  for(let j=0;j<rows;j++){
    let left=x1;
    while(left<x2-.001){
      const length=Math.min(x2-left,(basement?1.02:1.75)*(left===x1?(j%3+1)/3:.89+rand()*.22));
      box(p,pick(basement?stones:boards),left+length/2,-.019,z1+depth*(j+.5),length-.009,.038,depth-.009,basement?.016:0);
      left+=length;
    }
  }
  for(const face of sides){
    box(p,basement?stones[2]:dark,x,-.117,z+face*d/2,w,.19,.028);
    box(p,basement?iron:brass,x,-.055,z+face*d/2,w,.019,.033);
  }
}
function carpetRun(p,x,z,len,width,angle=0){
  const q=group(p,x,.014,z,angle);
  const mat=carpet.clone();mat.map=carpet.map.clone();mat.map.repeat.x=len/(width*1.7);mat.bumpMap=mat.map;
  mesh(q,new T.PlaneGeometry(len,width),mat).rotation.x=-Math.PI/2;
  for(const s of sides)box(q,dark,0,-.008,width*.5*s,len,.013,.012);
}
function panel(p,x,y,z,w,h){
  box(p,dark,x,y,z,w,h,.064);
  frame(p,oak,x,y,z+.042,w-.07,h-.08,.052,.065);
  frame(p,brass,x,y,z+.062,w-.2,h-.21,.012,.016);
}
function wall(p,a,b,cellar=false,height=H){
  const w=b-a,x=(a+b)/2;
  box(p,cellar?mortar:wallpaper,x,height/2,-.11,w,height,.22);
  if(cellar){
    for(let j=0;j<10;j++){
      let left=a;
      while(left<b-.01){
        const l=Math.min(b-left,(left===a&&j%2)?.45:.95);
        box(p,pick(stones),left+l/2,j*.42+.207,.024,l-.012,.405,.09+rand()*.042,.023);left+=l;
      }
    }
    return;
  }
  const n=Math.max(1,Math.round(w/.66));
  for(let i=0;i<n;i++)panel(p,a+(i+.5)*w/n,.55,.025,w/n,1.04);
  for(const [y,h,d,m] of [[.095,.19,.16,rim],[.204,.031,.18,oak],[1.07,.07,.16,oak],[1.13,.053,.18,dark],[1.17,.016,.185,brass],[height-.32,.12,.13,dark],[height-.245,.025,.175,brass],[height-.16,.135,.21,oak],[height-.05,.095,.26,rim]]){
    box(p,m,x,y,d/2,w,h,d);
  }
}
function door(p,wide=false,cellar=false){
  const width=wide?2.4:1.56,top=wide?3:2.67;
  box(p,cellar?stones[2]:wallpaper,0,(top+H)/2,-.105,width,H-top,.21);
  for(const side of sides){
    const q=group(p,side*width/4,0,0);
    box(q,cellar?dark:red,0,top/2,-.045,width/2-.016,top,.106);
    for(const [y,h] of [[.58,.77],[top/2+.51,top-1.41]]){
      frame(q,cellar?iron:oak,0,y,.045,width/2-.18,h,.048,.065);
      frame(q,brass,0,y,.082,width/2-.265,h-.09,.012,.015);
    }
    const x=-side*(width/4-.115);
    orb(q,brass,x,1.16,.053,.054,.15,.017);orb(q,gold,x,1.16,.119,.055);
    for(const [off,w,d,m] of [[.08,.185,.22,cellar?stones[0]:rim],[.018,.055,.26,brass],[.165,.059,.24,oak]]){
      box(p,m,side*(width/2+off),top/2,d/2,w,top,d);
    }
    box(p,oak,side*(width/2+.08),.17,.108,.27,.34,.3,.015);
  }
  box(p,dark,0,top+.105,.1,width+.47,.23,.27);
  box(p,brass,0,top+.21,.13,width+.56,.045,.32);
  box(p,oak,0,top+.28,.133,width+.61,.1,.35,.02);
  orb(p,brass,0,top+.1,.251,.123,.156,.049);
  box(p,brass,0,.025,.055,width,.045,.29);
}
// Pattern of the leaded windows projected onto floorboards and into the dusty air.
const moon=paint(384,640,(c,w,h)=>{
  c.filter='blur(5px)';
  c.fillStyle='#c7ecff';
  for(let i=0;i<8;i++)for(let j=0;j<4;j++)c.fillRect(16+44*i,22+j*108,38,100);
  for(let i=0;i<12;i++){
    c.beginPath();c.moveTo(192,455);
    c.arc(192,455,174,i*Math.PI/12+.018,(i+1)*Math.PI/12-.018);
    c.fill();
  }
  c.globalCompositeOperation='destination-in';
  const g=c.createLinearGradient(0,0,0,h);g.addColorStop(0,'#fffa');g.addColorStop(.45,'#fffc');g.addColorStop(1,'#fff2');
  c.fillStyle=g;c.fillRect(0,0,w,h);
});
function moonlight(q,r,y,h){
  const light=new T.MeshBasicMaterial({map:moon,blending:T.AdditiveBlending,transparent:true,depthWrite:false,opacity:.225,color:0x75bee7,side:T.DoubleSide});
  const streak=new T.PlaneGeometry(2*r,3.16),v=streak.attributes.position;
  for(let i=0;i<v.count;i++){
    const t=.5-v.getY(i)/3.16;
    v.setXYZ(i,v.getX(i)-t*1.31,-y+.033,1.36+t*3.16);
  }
  mesh(q,streak,light);
  const scatter=light.clone();scatter.opacity=.016;
  for(let j=0;j<16;j++){
    const g=new T.PlaneGeometry(2*r,4.55),a=g.attributes.position;
    const k=(j+.5)/16;
    for(let i=0;i<a.count;i++){
      const dist=(.5-a.getY(i)/4.55)*(y+k*(h+r));
      a.setXYZ(i,a.getX(i)-dist*.47,k*(h+r)-dist,.14+dist*1.19);
    }
    mesh(q,g,scatter);
  }
}
function windowBay(p,x,y,r,h){
  const q=group(p,x,y,.066),profile=new T.Shape();
  profile.moveTo(-r,0);profile.lineTo(r,0);profile.lineTo(r,h);profile.absarc(0,h,r,0,Math.PI,false);profile.closePath();
  const g=new T.ShapeGeometry(profile,38),uv=g.attributes.uv;
  for(let i=0;i<uv.count;i++)uv.setXY(i,.5+uv.getX(i)/(2*r),uv.getY(i)/(h+r));
  mesh(q,g,cloud);
  for(const [t,m,rad] of [[.105,dark,.114],[.01,brass,.035],[-.087,iron,.023]]){
    mesh(q,new T.TorusGeometry(r+t,rad,8,48,Math.PI),m,0,h,.07);
    for(const s of sides)box(q,m,(r+t)*s,h/2,.07,rad*2,h,rad*2);
  }
  for(let i=-3;i<=3;i++)box(q,iron,r*i/4,h/2,.083,i%2?.023:.05,h,.055);
  for(let j=0;j<=4;j++)box(q,iron,0,h*j/4,.09,2*r,.04,.05);
  for(let i=1;i<12;i++)rod(q,iron,[0,h,.08],[r*Math.cos(i*Math.PI/12),h+r*Math.sin(i*Math.PI/12),.08],.015);
  for(const f of [.32,.68])mesh(q,new T.TorusGeometry(r*f,.024,6,36,Math.PI),brass,0,h,.1);
  box(q,oak,0,-.06,.072,2*r+.48,.14,.33,.022);
  for(const s of sides){
    const curtain=new T.PlaneGeometry(1,1,30,36),v=curtain.attributes.position;
    for(let i=0;i<v.count;i++){
      const u=v.getX(i)+.5,t=v.getY(i)+.5,k=1-Math.exp(-((t-.28)**2)/.023);
      v.setXYZ(i,s*(r+.17+(.14+.47*k)*(u-.68)-.1*t),t*(h+r+.24)-.2+.045*Math.sin(u*21),.26+.075*Math.cos(u*29)*(.4+k));
    }
    curtain.computeVertexNormals();velvet.side=T.DoubleSide;mesh(q,curtain,velvet);
    rod(q,gold,[s*(r+.03),(h+r)*.28-.15,.35],[s*(r+.29),(h+r)*.28-.1,.32],.025);
  }
  moonlight(q,r,y,h);
  bloom(q,0,h,.25,r*3.4,0x83cfff,.31);
}
function crest(p,x,y){
  const q=group(p,x,y,.09);
  orb(q,dark,0,0,0,.43,.6,.099);
  ring(q,brass,0,0,.089,.43,.022).scale.y=1.37;
  orb(q,oak,0,.04,.23,.194,.26,.25);
  orb(q,oak,0,-.093,.43,.124,.141,.181);
  orb(q,iron,0,-.098,.591,.096,.056,.047);
  for(const s of sides){
    orb(q,gold,s*.136,.082,.408,.029);
    orb(q,oak,s*.22,.14,.24,.173,.083,.064).rotation.z=s*.4;
    pipe(q,brass,[[s*.08,.15,.24],[s*.31,.32,.25],[s*.56,.47,.31],[s*.69,.81,.39]],.026);
    for(let j=0;j<3;j++){
      const u=.23+j*.147;
      rod(q,brass,[s*u,.249+j*.092,.272],[s*(u-.058),.475+j*.156,.326],.022,.004);
    }
  }
}
function picture(p,x,y,w,h){
  mesh(p,new T.PlaneGeometry(w,h),art,x,y,.062);
  frame(p,rim,x,y,.05,w+.2,h+.2,.12,.1);frame(p,brass,x,y,.111,w+.13,h+.13,.065,.067);
  frame(p,gold,x,y,.134,w-.025,h-.025,.016,.026);
}
function pillar(p,x,z,height=H){
  const q=group(p,x,0,z);
  box(q,dark,0,height/2,0,.31,height,.31,.024);
  for(const sx of sides)for(const sz of sides)rod(q,oak,[sx*.15,.36,sz*.15],[sx*.15,height-.34,sz*.15],.062);
  for(const [y,w,h,m] of [[.09,.58,.18,rim],[.32,.45,.32,oak],[.5,.5,.07,brass],[height-.47,.44,.12,brass],[height-.31,.52,.22,oak],[height-.105,.65,.19,rim]]){
    box(q,m,0,y,0,w,h,w,.018);
  }
}
function portal(p,x){
  for(const s of sides){
    pillar(p,x,s*2.28);
    const q=group(p,x,0,s*2.28,s>0?0:Math.PI);
    pipe(q,oak,[[0,2.48,0],[0,3.27,-.28],[0,3.76,-.94],[0,3.94,-1.63]],.119);
    pipe(q,brass,[[0,2.33,0],[0,3.18,-.39],[0,3.64,-.99],[0,3.85,-1.69]],.029);
    ring(q,brass,0,3.61,-.36,.183,.026).rotation.y=Math.PI/2;
  }
  box(p,dark,x,H-.105,0,.35,.21,7.2);
  box(p,brass,x,H-.21,0,.37,.038,7.2);
}
function newel(q,x,y,z){
  box(q,dark,x,y+.38,z,.17,.76,.17,.014);
  for(const h of [.07,.75,.85])box(q,h===.75?brass:oak,x,y+h,z,.228,.09,.228,.012);
  orb(q,gold,x,y+1.01,z,.113);
}
function rail(p,a,b){
  const [x,y,z]=a,[X,Y,Z]=b,n=Math.ceil(Math.hypot(x-X,z-Z)/.228);
  for(let j=1;j<n;j++){
    const t=j/n;
    turn(p,oak,x+(X-x)*t,y+(Y-y)*t,z+(Z-z)*t,.8,.053);
  }
  for(const [h,r,m] of [[.04,.073,dark],[.815,.078,dark],[.867,.032,brass]])rod(p,m,[x,y+h,z],[X,Y+h,Z],r);
}
export function stepPoint(up,t){
  return up?[2.62-4.85*t,H*t,-.27]:[-2.13+4.72*t,-H*t,2.37];
}
function stairs(p,up){
  const width=up?2.18:1.34,direction=up?-1:1,run=(up?4.85:4.72)/steps,rise=H/steps;
  for(let i=0;i<steps;i++){
    const [x,y,z]=stepPoint(up,(i+.5)/steps),top=y+rise*.5;
    box(p,up?dark:stones[2],x,y-.075,z,run+.004,rise+.141,width);
    box(p,up?boards[i%6]:stones[i%6],x,top-.033,z,run+.052,.066,width+.058,.013);
    if(up){
      box(p,brass,x-direction*(run/2+.026),top-.042,z,.014,.016,width+.04);
      box(p,stairRug,x,top+.005,z,run+.017,.01,1.28);
      box(p,stairRug,x+run*.5+.012,top-.085,z,.027,.186,1.28);
      for(const a of sides)box(p,oak,x,top+.011,z+a*.49,run+.016,.01,.047);
      for(const s of sides)box(p,brass,x,top+.013,z+s*.6,run+.025,.012,.023);
    }
  }
  for(const s of sides){
    const a=stepPoint(up,0),b=stepPoint(up,1);
    a[2]=b[2]=a[2]+s*width/2;
    rail(p,a,b);newel(p,...a);newel(p,...b);
    rod(p,dark,[a[0],a[1]-.11,a[2]],[b[0],b[1]-.11,b[2]],.147,.147,8);
  }
}
function gramophone(parent,x,z){
  const q=group(parent,x,0,z,-.38);
  for(const a of sides)for(const b of sides)turn(q,oak,a*.36,0,b*.34,.36,.08);
  box(q,dark,0,.62,0,.9,.69,.84,.032);
  for(const h of [.3,.91])box(q,oak,0,h,0,.98,.085,.91,.021);
  frame(q,brass,0,.61,.431,.7,.412,.028,.032);
  rod(q,iron,[0,.95,0],[0,1.01,0],.306,.306,36);
  rod(q,red,[0,1.01,0],[0,1.018,0],.104,.104,24);
  rod(q,gold,[-.34,.955,-.25],[-.15,1.05,.11],.017);
  pipe(q,brass,[[.28,.93,-.3],[.28,1.42,-.3],[.18,1.61,-.22],[-.07,1.64,-.11]],.056);
  const bell=group(q,-.07,1.64,-.11,-.79);
  bell.rotation.order='YXZ';bell.rotation.x=-.49;
  const shape=[[0,.056],[.12,.079],[.28,.14],[.38,.208],[.49,.355],[.53,.433]];
  for(let i=1;i<shape.length;i++){
    const [z0,r0]=shape[i-1],[z1,r1]=shape[i];
    mesh(bell,new T.CylinderGeometry(r1,r0,z1-z0,14,1,true),brass,0,0,(z1+z0)/2).rotation.x=Math.PI/2;
    mesh(bell,new T.CylinderGeometry(r1*.989,r0*.989,z1-z0,14,1,true),horn,0,0,(z0+z1)/2).rotation.x=Math.PI/2;
  }
  ring(bell,gold,0,0,.534,.436,.018);
  shade(q,0,.012,0,2.7,2.4);
}
const horn=std(0x9a5c23,.42,.47);horn.side=T.BackSide;
function consoleTable(p,x,z){
  const q=group(p,x,0,z);
  for(const a of sides)for(const b of sides)turn(q,dark,a*.68,0,b*.21,.78,.082);
  box(q,oak,0,.78,0,1.57,.21,.56,.025);
  box(q,rim,0,.92,0,1.69,.098,.64,.022);
  for(const a of sides){frame(q,brass,a*.374,.785,.284,.7,.16,.012,.022);orb(q,gold,a*.375,.79,.332,.038)}
  for(let i=0;i<4;i++)box(q,i%2?red:dark,.38,.998+.065*i,0,.42,.063,.28).rotation.y=i*.32;
  turn(q,brass,-.49,.97,.016,.34,.085);
  rod(q,bulb,[-.49,1.3,0],[-.49,1.55,0],.196,.104,12);
  bloom(q,-.49,1.4,.1,1.28);point(q,-.48,1.6,.14,1.68,2.2);
  shade(q,0,.011,0,3.4,1.23);
}
function fern(p,x,z){
  const q=group(p,x,0,z);
  rod(q,red,[0,0,0],[0,.48,0],.19,.29,18);rod(q,brass,[0,.415,0],[0,.46,0],.304);
  for(let i=0;i<23;i++){
    const a=group(q,0,.46,0,i*2.4);
    const h=.43+rand()*.61,b=rand()*.43;
    pipe(a,leaf,[[0,0,0],[b*.34,h*.69,0],[b,h,0]],.012,7);
    orb(a,leaf,b*.86,h*.83,0,.09,.25,.032).rotation.z=-.25-b;
  }shade(q,0,.012,0,1.7,1.7);
}
function clock(p,x){
  const q=group(p,x,0,.42);
  shade(q,0,.012,.12,2.72,1.7);
  box(q,dark,0,1.29,0,.65,2.58,.36,.032);
  for(const y of [.13,.51,1.96,2.61])box(q,oak,0,y,0,.81,.14,.51,.02);
  frame(q,brass,0,1.2,.195,.5,1.33,.032,.03);
  rod(q,brass,[0,.94,.26],[0,1.86,.26],.022);orb(q,gold,0,.93,.25,.156,.156,.032);
  ring(q,brass,0,2.29,.23,.262,.04);orb(q,plaster,0,2.29,.21,.25,.25,.018);
  for(let i=0;i<12;i++){
    const a=group(q,0,2.29,.24);a.rotation.z=i*tau/12;
    box(a,iron,0,.205,0,.014,.05,.021);
  }
  rod(q,iron,[0,2.29,.259],[-.12,2.38,.259],.018);rod(q,iron,[0,2.29,.253],[.04,2.47,.253],.012);
  orb(q,brass,0,2.78,0,.115);
}
function barrel(p,x,z){
  const q=group(p,x,0,z);
  for(let i=0;i<16;i++){
    const a=group(q,0,0,0,tau*i/16);
    box(a,pick(boards),.36,.49,0,.056,.98,.138,.01);
  }
  rod(q,dark,[0,.02,0],[0,.94,0],.35,.35,16);
  for(const y of [.12,.29,.74,.88])ring(q,iron,0,y,0,.389,.028).rotation.x=Math.PI/2;
  shade(q,0,.014,0,1.9,1.9);
}
function basement(p,pipes){
  floor(p,-half,half,-half,half,true);
  for(const [x,z,a] of [[0,-half,0],[half,0,-tau/4],[0,half,tau/2],[-half,0,tau/4]]){
    const wallRoot=group(p,x,0,z,a);
    if(x===-half)wall(wallRoot,-half,half,true);
    else{
      wall(wallRoot,-half,-.88,true);wall(wallRoot,.88,half,true);
      if(z!==-half)door(wallRoot,false,true);
    }
    for(const u of sides){
      const X=u*1.47;
      for(let i=0;i<9;i++)box(wallRoot,pick(stones),X,i*.45+.22,.16,.49,.443,.43,.022);
      if(z===-half||x===-half)sconce(wallRoot,X,1.56,.39,u===1);
    }
    const utility=z===-half?group(pipes,x,0,z,a):wallRoot;
    for(const h of [3.63,3.93]){
      rod(utility,iron,[-3.6,h,.26],[3.6,h,.26],.113);
      for(let j=-3;j<=3;j++)rod(utility,brass,[j,h,.26],[j+.066,h,.26],.129);
    }
  }
  barrel(p,-2.87,-2.8);barrel(p,-1.95,-2.66);barrel(p,-2.74,-1.84);
  for(const [x,z,a] of [[2.47,-2.56,.16],[1.4,-2.65,-.07],[-2.55,1.44,.34]]){
    const q=group(p,x,0,z,a);
    box(q,dark,0,.47,0,.93,.94,.93);
    frame(q,oak,0,.47,.484,.94,.94,.09,.069);box(q,oak,0,.47,.49,.081,1.13,.08).rotation.z=.784;
    for(const s of sides)box(q,iron,s*.31,.954,0,.054,.025,.98);
  }
  for(let j=0;j<48;j++){
    const x=(rand()-.5)*6,z=pick(sides)*(1.8+rand()*1.47);
    box(p,pick(stones),x,.036,z,.06+rand()*.17,.04+rand()*.095,.05+rand()*.11,.019).rotation.y=rand()*tau;
  }
  point(p,.4,2.56,-.66,9,6,0x68babe);
}
export function makeHouse(scene){
  const cellar=group(scene,0,-H,0),base=group(scene),front=group(scene),upper=group(scene,0,H,0),topFront=group(scene,0,H,0);
  // South side is sliced open for the dollhouse camera.
  const hatch=group(scene),highHatch=group(scene,0,H,0),pipes=group(scene,0,-H,0);
  const cutCellar=group(scene,0,-H,0),eastCellar=group(scene,0,-H,0),westCellar=group(scene,0,-H,0);
  const bridge=group(scene,0,H,0);
  const upperLip=group(scene,0,H,0),flight=group(scene);
  const farWall=group(scene),endWall=group(scene),westWall=group(scene),highWest=group(scene,0,H,0),highBack=group(scene,0,H,0);
  basement(cellar,pipes);
  for(const obj of [...cellar.children])if(obj.isGroup){
    if(obj.position.z===half)cutCellar.add(obj);
    if(obj.position.x===half)eastCellar.add(obj);
    if(obj.position.x===-half)westCellar.add(obj);
  }
  function lobbyFloor(level,cover,x1,endZ){
    floor(level,x1,-1.13,-half,endZ);floor(level,1.13,half,-half,endZ);
    floor(cover,-1.13,1.13,-half,-1.51);floor(level,-1.13,1.13,-1.51,endZ);
  }
  lobbyFloor(base,hatch,-half,1.68);floor(base,-half,-2.13,1.68,3.06);
  floor(base,2.59,half,1.68,3.06);floor(base,-half,half,3.06,half);
  floor(base,half,18,-half,half);
  carpetRun(base,10.02,0,14.75,2.12);
  stairs(flight,true);
  const down=group(scene);stairs(down,false);
  floor(bridge,-half,-2.23,-half,half);
  lobbyFloor(upper,highHatch,-2.23,-1.43);
  floor(upper,-2.23,half,.89,1.16);
  floor(upperLip,-2.23,half,1.16,half);
  floor(upper,2.3,half,-1.43,.89);
  for(const z of [-1.43,.89]){
    rail(upper,[-2.23,0,z],[2.3,0,z]);newel(upper,2.3,0,z);
  }
  rail(upper,[2.3,0,-1.43],[2.3,0,.89]);
  carpetRun(highHatch,.42,-2.39,5.55,1.28);
  for(const level of [base,upper]){
    const back=group(level===base?farWall:highBack,0,0,-half);
    wall(back,-half,-.88);wall(back,.88,half);
    for(const s of sides){
      if(s===-1)picture(back,s*2.54,2.43,1.18,1.7);else crest(back,2.46,2.44);sconce(back,s*1.36,2.02,0,s===-1);
    }
    const west=group(level===base?westWall:highWest,-half,0,0,tau/4);
    if(level===base){wall(west,-half,half);windowBay(west,.24,1.23,1.04,1.39)}
    else {wall(west,-half,-.78);wall(west,.78,half);door(west)}
    for(const s of sides)sconce(west,s*2.38,1.95,.04,s===-1);
    point(level,-2.72,2.66,-.2,6.7,5.3,0x8bcaff);
  }
  const south=group(topFront,0,0,half,Math.PI);
  wall(south,-half,half);picture(south,0,2.4,2,1.36);
  const side=group(topFront,half,0,0,-tau/4);
  wall(side,-half,-.78);wall(side,.78,half);door(side);
  fern(upperLip,-2.75,2.84);consoleTable(upperLip,1.96,2.91);
  for(const id of ['hallway','entrance-hall']){
    const x=roomX(id);
    for(const s of sides){
      const wallRoot=group(s===-1?farWall:front,x,0,s*half,s===1?Math.PI:0);
      if(id==='hallway'){
        wall(wallRoot,-half,-.78);wall(wallRoot,.78,half);door(wallRoot);
        picture(wallRoot,-2.26,2.38,1.26,1.65);windowBay(wallRoot,2.35,1.32,.72,1.63);
        consoleTable(wallRoot,-2.21,.55);
        sconce(wallRoot,-1.19,1.95,0,false);sconce(wallRoot,1.22,1.95,0,s===-1);
      }else{
        wall(wallRoot,-half,half);
        windowBay(wallRoot,0,1.16,1.04,1.52);
        clock(wallRoot,2.39);crest(wallRoot,-2.3,2.51);
        sconce(wallRoot,1.64,1.88,.02,s===-1);
        fern(wallRoot,-2.58,.69);
      }
    }
    portal(base,x-half);
    chandelier(base,x+.22,2.91,.04,.62);
    point(base,x+1.7,2.88,-2.67,7.2,5.45,0x80caff);
    for(let j=0;j<8;j++){
      const sheet=box(base,plaster,x-1.65+rand()*1.05,.014+.003*j,-1.68-rand()*.72,.23,.005,.328);
      sheet.rotation.y=rand()*tau;
    }
  }
  gramophone(base,16.55,2.49);
  for(const x of [3.6,10.8]){
    for(const z of [-2.28,2.28])shade(base,x,.014,z,2.92,2.67);
  }
  const entry=group(endWall,18,0,0,-tau/4);
  wall(entry,-half,-1.2);wall(entry,1.2,half);door(entry,true);
  for(const s of sides){sconce(entry,1.88*s,1.92,.01,s===1);pillar(base,17.68,3.27*s)}
  for(const x of [-3.38,3.39,10.81,17.76])pillar(base,x,-3.32);
  for(const x of [3.6,10.8])for(const s of sides)box(base,brass,x,.018,s*2.36,.029,.018,2.41);
  for(const s of sides) {
    const z=s*3.57;
    box(base,dark,7.2,.078,z,21.6,.156,.108);
    box(base,brass,7.2,.167,z,21.6,.018,.125);
    box(s===1?upperLip:upper,dark,0,.077,z,7.2,.154,.105);
  }
  // Low cut reveals the floor beneath, without blocking a view of the stair nosings.
  point(base,1.6,2.05,1.48,6.4,5.75,0xffbf78);
  point(cellar,1.32,1.98,2.32,6.4,4.95,0x97cbc6);
  point(upper,-1,2.32,.25,5.3,5.8,0xffc777);
  const parts={bridge,pipes,hatch,highHatch,cellar,base,front,upper,cutCellar,topFront,down,upperLip,eastCellar,westCellar,flight,farWall,endWall,westWall,highWest,highBack};
  for(const p of Object.values(parts)){
    batch(p);
    // Keep the lighting rig stable when a wall is cut away.
    const lights=[];
    p.traverse(o=>{if(o.isLight)lights.push(o)});
    for(const light of lights)scene.attach(light);
  }
  return parts;
}
