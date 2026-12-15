import {box,group,rod,orb,frame,brass,dark,iron,gold,bulb,oak,point,bloom,batch} from './joinery.js';
import {H,levels} from './house.js';
// A separate mechanical study. A fixed shaft does not resolve the game's moving tile.
export function makeLift(scene){
  const stops=[],car=group(scene,0,0,-4.62),leaves=[];
  for(const level of levels){
    const q=group(scene,0,level*H,-4.62),header=group(scene,0,level*H,-4.62);
    if(level===1)box(q,dark,0,H+.01,0,2.16,.085,2.15);
    box(q,iron,0,H/2,-.99,2.15,H,.14);
    for(const s of [-1,1]){
      box(q,iron,s*1.01,H/2,0,.128,H,2);
      for(const z of [-.88,.79])box(q,brass,s*.945,H/2,z,.06,H,.072);
      box(q,dark,s*.846,1.49,1.07,.175,2.98,.27);
      box(q,brass,s*.782,1.47,1.225,.037,2.94,.05);
      for(let i=0;i<5;i++)box(q,oak,s*.87,.52*i+.32,1.215,.13,.045,.05);
    }
    box(header,dark,0,3.52,1,1.83,1.36,.25);
    box(header,brass,0,2.89,1.13,2.09,.084,.234);
    frame(header,brass,0,3.28,1.14,1.31,.48,.045,.09);
    for(let j=-1;j<=1;j++)orb(header,j===level?bulb:iron,j*.32,3.28,1.19,.081);
    batch(header);
    for(let i=0;i<7;i++)box(q,iron,0,.14+i*.54,-.9,2,.088,.11);
    batch(q);
    const gate=group(scene,0,level*H,-3.57);
    for(const s of [-1,1]){
      const half=group(gate);
      for(let j=0;j<7;j++){
        const x=s*(.02+j*.122);
        rod(half,brass,[x,.02,0],[x,2.86,0],.019);
        if(j<6)for(let k=0;k<4;k++){
          const y=.12+k*.67;
          for(const sign of [-1,1])rod(half,iron,[x,y+(sign>0?.64:0),.026],[x+s*.122,y+(sign>0?0:.64),.026],.014);
        }
      }
      for(const y of [.115,1.46,2.78])box(half,gold,s*.38,y,0,.77,.058,.073);
      batch(half);leaves.push({level,s,half});
    }
    stops.push({q,gate,header,level});
  }
  box(car,oak,0,-.071,0,1.81,.14,1.95);
  box(car,dark,0,1.34,-.815,1.76,2.68,.08);
  box(car,dark,0,2.72,0,1.87,.12,1.89);
  for(const s of [-1,1]){
    for(const y of [.075,2.58])box(car,brass,0,y,s*.84,1.8,.089,.084);
    rod(car,gold,[s*.83,.07,.84],[s*.83,2.6,.84],.048);
  }
  const cables=[-.49,.49].map(x=>rod(scene,iron,[x,0,-4.68],[x,1,-4.68],.034));
  frame(car,brass,0,1.38,-.76,1.48,2.37,.041,.061);
  for(const s of [-1,1]){
    for(let j=-4;j<=4;j++)rod(car,brass,[s*.85,0,j*.215],[s*.85,2.7,j*.215],.021);
    box(car,brass,s*.85,1,0,.084,.09,1.72);
  }
  orb(car,bulb,0,2.46,-.66,.173,.126,.134);bloom(car,0,2.41,-.43,1.38);
  point(car,0,2.12,.18,3.9,3.45);batch(car);
  return {stops,car,cables,move(y,open){
    for(const rope of cables){rope.scale.y=2*H-y-2.76;rope.position.y=2*H-rope.scale.y/2}
    car.position.y=y;
    for(const {level,s,half} of leaves)half.position.x=Math.abs(level*H-y)<.001?s*.815*open:0;
  }};
}
