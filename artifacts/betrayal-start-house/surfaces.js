import * as T from 'three';
let seed=1258;
export const rand=()=> (seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296;
export const pick=a=>a[Math.floor(rand()*a.length)];
export const tau=Math.PI*2;
export function paint(w,h,draw,grain=0) {
  const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
  const c=canvas.getContext('2d');
  draw(c,w,h);
  if(grain){
    const data=c.getImageData(0,0,w,h);
    for(let i=0;i<data.data.length;i+=4){
      const k=1+(rand()-.5)*grain;
      for(let j=i;j<i+3;j++)data.data[j]*=k;
    }
    c.putImageData(data,0,0);
  }
  const t=new T.CanvasTexture(canvas);
  t.colorSpace=T.SRGBColorSpace;t.anisotropy=8;t.wrapS=t.wrapT=T.RepeatWrapping;
  return t;
}
export const std=(color,roughness=.65,metalness=0,map=null)=>new T.MeshStandardMaterial({color,roughness,metalness,map});
export const glow=color=>new T.MeshBasicMaterial({color});
const grain=paint(1024,256,(c,w,h)=>{
  c.fillStyle='#dcb998';c.fillRect(0,0,w,h);
  for(let i=0;i<3300;i++){
    const x=rand()*w,y=rand()*h,l=rand()*w;
    c.beginPath();c.moveTo(x-l/2,y);
    for(let u=x-l/2;u<x+l/2;u+=4)c.lineTo(u,y+4*Math.sin(u*.014+y*.023)+Math.sin(u*.035));
    c.strokeStyle=rand()<.55?'#48200b26':'#fff3cb1c';c.lineWidth=.2+rand()*1.2;c.stroke();
  }
},.16);
export function wood(color){const m=std(color,.67,.012,grain); m.bumpMap=grain;m.bumpScale=.0018;return m}
const stone=paint(512,512,(c,w,h)=>{
  c.fillStyle='#b7afa2';c.fillRect(0,0,w,h);
  for(let i=0;i<7000;i++){
    const r=rand()**6*60+1,x=rand()*w,y=rand()*h,g=c.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,pick(['#2924254a','#ffffff57','#5a462d39']));g.addColorStop(1,'#9990');
    c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2);
  }
},.34);
export function rock(color){const m=std(color,.88,0,stone);m.bumpMap=stone;m.bumpScale=.012;return m}
function flower(c,x,y,r,n,color,core){
  c.save();c.translate(x,y);
  for(let i=0;i<n;i++){
    c.rotate(tau/n);
    c.fillStyle=color;c.beginPath();c.moveTo(0,0);c.bezierCurveTo(.36*r,-.5*r,.17*r,-.6*r,0,-r);
    c.bezierCurveTo(-.17*r,-.6*r,-.36*r,-.5*r,0,0);c.fill();
  }
  c.fillStyle=core;c.beginPath();c.arc(0,0,r*.22,0,tau);c.fill();c.restore();
}
const runner=paint(1024,512,(c,w,h)=>{
  c.fillStyle='#185156';c.fillRect(0,0,w,h);
  for(let i=0;i<16;i++)for(let j=0;j<8;j++)flower(c,i*64+32,j*64+32,28,6,'#32605b','#be814e');
  for(let i=0;i<=4;i++){
    const x=256*i;
    c.save();c.translate(x,256);c.scale(.75,1);c.rotate(tau/8);
    for(const [r,col] of [[110,'#142d34'],[105,'#cca063'],[102,'#104148'],[90,'#b78c50'],[86,'#112e35']]){
      c.fillStyle=col;c.fillRect(-r,-r,2*r,2*r);
    }c.restore();
    flower(c,x,256,101,12,'#bf9859','#552624');flower(c,x,256,66,9,'#913e2d','#e0c879');
    flower(c,x+128,256,45,8,'#b1a175','#331c15');
    for(const y of [126,386])flower(c,x+128,y,60,8,'#092e32','#b37240');
  }
  for(let i=0;i<2;i++){
    for(const [y,k,col] of [[0,80,'#bc8e52'],[4,72,'#391f1c'],[10,60,'#cfac73'],[15,50,'#162e33']]){
      c.fillStyle=col;c.fillRect(0,y,w,k);
    }
    for(let x=0;x<w;x+=64){flower(c,x+16,40,25,8,'#d0a566','#963d26');flower(c,x+48,40,13,5,'#b46843','#daaf65')}
    c.translate(0,512);c.scale(1,-1);
  }
  for(let x=0;x<w;x+=3){c.fillStyle='#100a0933';c.fillRect(x,0,1,h)}
},.53);
export const carpet=std(0xffffff,.97,0,runner);carpet.bumpMap=runner;carpet.bumpScale=.003;
const damask=paint(256,512,c=>{
  c.fillStyle='#506054';c.fillRect(0,0,256,512);
  for(const [x,y] of [[128,256],[0,0],[0,512],[256,0],[256,512]]){
    c.save();c.translate(x,y);c.scale(1,1.65);
    flower(c,0,0,108,8,'#839078','#394139');flower(c,0,0,74,8,'#3f5043','#ac945c');
    for(let i=0;i<4;i++){
      c.rotate(Math.PI/2);c.strokeStyle='#b7ac7f';c.lineWidth=2;c.beginPath();
      c.moveTo(0,120);c.bezierCurveTo(17,59,92,87,120,0);c.stroke();
    }
    c.restore();
  }
},.28);damask.repeat.set(5,3);
export const wallpaper=std(0xe9d5bf,.94,0,damask);
export const night=paint(512,768,(c,w,h)=>{
  const g=c.createLinearGradient(0,0,0,h);g.addColorStop(0,'#25415c');g.addColorStop(.56,'#acd7eb');g.addColorStop(1,'#526e77');c.fillStyle=g;c.fillRect(0,0,w,h);
  c.fillStyle='#fff7cd';c.beginPath();c.arc(320,185,51,0,tau);c.fill();
  for(let j=0;j<4;j++){
    c.fillStyle=['#7893a2','#496779','#324852','#1e2e32'][j];
    c.beginPath();c.moveTo(0,h);
    for(let i=0;i<=w;i+=2)c.lineTo(i,390+j*95+Math.sin(i*.012+j*5)*46+Math.cos(i*.032)*12+rand()*18);
    c.lineTo(w,h);c.fill();
  }
  function branch(x,y,l,a,r){
    const X=x+Math.sin(a)*l,Y=y-Math.cos(a)*l;
    c.strokeStyle='#162834';c.lineWidth=r;c.beginPath();c.moveTo(x,y);c.lineTo(X,Y);c.stroke();
    if(r>.75){branch(X,Y,l*.78,a+rand()*.66,r*.66);branch(X,Y,l*.76,a-rand()*.68,r*.72)}
  }
  branch(33,800,191,.12,22);branch(501,755,148,-.26,17);
},.13);
export const cloud=new T.MeshBasicMaterial({map:night,color:new T.Color(1.55,1.95,2.4)});
export const art=std(0xecac78,.8,0,night);
export const halo=paint(128,128,c=>{
  const g=c.createRadialGradient(64,64,0,64,64,64);
  for(const [f,a] of [[0,1],[.08,.62],[.24,.23],[.5,.07],[1,0]])g.addColorStop(f,'rgba(255,255,255,'+a+')');
  c.fillStyle=g;c.fillRect(0,0,128,128);
});
