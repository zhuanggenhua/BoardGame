import {southBench} from './weaponBench';
import type { Group } from 'three';
import type { Kit } from './rooms';

/** Native tile orientation: exits north and east, long weapons to the south. */
export function armory(root: Group, k: Kit, shield: Group, seat: Group, rack: Group, cabinet: Group) {
    const { group, box, orb, rod, ring, iron, brass, gold, oak, dark, velvet, plaster, leaf } = k;
    // Rust palmettes and double guard borders on the diagonal rug in frame 39.
    const weave=k.paint(768,448,(c,w,h)=>{
        c.fillStyle='#381d18'; c.fillRect(0,0,w,h);
        for(const rim of [6,14,37,41]){
            c.strokeStyle=rim===14?'#963e24':'#d49756';
            c.lineWidth=rim===14?10:2; c.strokeRect(rim,rim,w-2*rim,h-2*rim);
        }
        function rose(x:number,y:number,r:number){
            c.save();c.translate(x,y);
            for(let i=0;i<8;i++){
                c.rotate(Math.PI/4);
                c.fillStyle=i%2?'#c36536':'#943620';c.strokeStyle='#c89452';
                c.beginPath();c.ellipse(0,r*.54,r*.196,r*.46,0,0,Math.PI*2);c.fill();c.stroke();
            }
            c.fillStyle='#ebac55';c.beginPath();c.arc(0,0,r*.21,0,Math.PI*2);c.fill();
            c.restore();
        }
        for(let i=0;i<7;i++)for(let j=0;j<4;j++){
            const x=96+96*i,y=89+90*j;
            c.strokeStyle='#aa743e';c.lineWidth=2;c.beginPath();c.moveTo(x-48,y);
            c.quadraticCurveTo(x-9,y-1,x,y-45);c.quadraticCurveTo(x+6,y-1,x+48,y);
            c.quadraticCurveTo(x+7,y+1,x,y+45);c.quadraticCurveTo(x-7,y+1,x-48,y);c.stroke();
            // The vines follow the diagonal long axis of the printed runner.
            for (const sign of [-1,1]) {
                c.save();
                c.translate(x,y);c.scale(sign,sign);
                c.strokeStyle='#a05c35';
                c.beginPath();c.moveTo(-45,-30);c.bezierCurveTo(-17,-47,-17,-3,8,2);c.stroke();
                for (let k=0;k<4;k++) {
                    c.fillStyle=k%2?'#965235':'#bc7b4a';
                    c.beginPath();c.ellipse(-34+k*6,-32+k*4,6,2.2,k%2?.2:1.37,0,Math.PI*2);c.fill();
                }
                c.restore();
            }
            rose(x,y,(i+j)%2?22:30);
            if(i<6&&j<3)rose(x+48,y+45,15);
        }
        for(let i=28;i<w;i+=24)for(const y of [28,h-28])rose(i,y,6);
        for(let i=44;i<h-25;i+=24)for(const x of [28,w-28])rose(x,i,6);
    },.35);
    const rug=group(root,.12,.022,-.29,.89);
    box(rug,k.std(0xffffff,.97,0,weave),0,0,0,4.73,.021,2.68);
    southBench(root,k);
    function blade(p: Group, x: number, y: number, z: number) {
        rod(p, oak, [x, y, z], [x, y + 0.47, z], 0.064);
        orb(p, gold, x, y, z, 0.084);
        box(p, brass, x, y + 0.45, z, 0.52, 0.078, 0.09, 0.025);
        box(p, plaster, x, y + 1.03, z, 0.147, 1.12, 0.043);
        rod(p, plaster, [x, y + 1.58, z], [x, y + 1.89, z], 0.086, 0.001, 4);
        box(p, iron, x, y + 1, z + 0.026, 0.014, 1.03, 0.01);
    }
    shield.rotation.y = 0.74;
    box(shield, dark, 0, 1.37, -0.46, 1.96, 2.72, 0.14, 0.04);
    for (const sign of [-1, 1]) {
        const sword = group(shield, 0, 1.5, -0.29);
        sword.rotation.z = sign * 0.81;
        blade(sword, 0, -1.06, 0);
    }
    orb(shield, velvet, 0, 1.53, -0.16, 0.64, 0.72, 0.17);
    ring(shield, brass, 0, 1.53, -0.09, 0.61, 0.04);
    orb(shield, gold, 0, 1.53, 0.025, 0.16);
    box(shield, brass, 0, 1.53, 0.01, 0.053, 1.12, 0.047);
    box(shield, brass, 0, 1.53, 0.01, 1.13, 0.053, 0.047);
    k.shade(shield, 0, 0.02, 0, 2.6, 1.6);
    seat.rotation.y = -0.66;
    for (const x of [-0.47, 0.47]) for (const z of [-0.42, 0.42]) k.turn(seat, oak, x, 0, z, 0.51, 0.082);
    box(seat, leaf, 0, 0.59, 0, 1.22, 0.29, 1.09, 0.11);
    box(seat, leaf, 0, 1.09, -0.46, 1.22, 1.18, 0.23, 0.11);
    for (const x of [-0.57, 0.57]) box(seat, dark, x, 0.84, 0, 0.16, 0.49, 1.02, 0.07);
    k.shade(seat, 0, 0.02, 0, 2.38, 2.14);
    rack.position.set(-2.91,0,2.13);
    rack.rotation.y=Math.PI/2;
    cabinet.position.set(2.91,0,2.13);
    cabinet.rotation.y=-Math.PI/2;
    for (const q of [rack, cabinet]) {
        box(q, dark, 0, 1.24, -0.6, 1.87, 2.48, 0.15);
        for (const x of [-0.91, 0.91]) box(q, oak, x, 1.26, -0.38, 0.11, 2.52, 0.48);
        for (const y of [0.15, 1.18, 2.43]) box(q, oak, 0, y, -0.37, 1.94, 0.128, 0.58);
        for (const y of [0.32, 1.38]) rod(q, brass, [-0.94, y, -0.02], [0.94, y, -0.02], 0.034);
        k.shade(q, 0, 0.02, 0, 2.6, 1.75);
    }
    for (let i = -2; i <= 2; i++) {
        const x = i * 0.335;
        box(rack, oak, x, 0.61, -0.24, 0.16, 0.83, 0.16, 0.04);
        box(rack, iron, x, 1.24, -0.24, 0.107, 0.64, 0.13);
        rod(rack, iron, [x, 1.38, -0.24], [x, 2.29, -0.24], 0.048);
        for (const y of [0.91, 1.49, 2.24]) box(rack, brass, x, y, -0.24, 0.14, 0.05, 0.16);
    }
    for (const x of [-0.52, 0, 0.52]) blade(cabinet, x, 0.28, -0.2);
    const armor = group(root, -2.95, 0, 0, Math.PI / 2);
    rod(armor, oak, [0, 0, 0], [0, 1.9, 0], 0.105);
    rod(armor, dark, [0, 0, 0], [0, 0.18, 0], 0.52, 0.43, 12);
    orb(armor, iron, 0, 1.24, 0, 0.46, 0.59, 0.28);
    for (const s of [-1, 1]) orb(armor, brass, 0.46 * s, 1.58, 0, 0.24, 0.16, 0.29);
    orb(armor, k.stones[1], 0, 2.03, 0, 0.32, 0.37, 0.34);
    box(armor, iron, 0, 2.06, 0.315, 0.48, 0.086, 0.066);
    for (let i = -2; i <= 2; i++) box(armor, brass, i * 0.071, 1.91, 0.322, 0.029, 0.19, 0.028);
    k.bloom(armor, 0, 2.52, 0.15, 1.8);
    return armor;
}
