import * as T from 'three';
import type {Kit} from './rooms';

const benchDepth=2.38;

// The table and its fittings are batched with the room.
export function southBench(root:T.Group,k:Kit) {
    const {group,box,oak,dark,brass,gold,velvet,turn,orb,rod}=k;
    const table=group(root,0,0,benchDepth);
    for(const s of [-1,1]) {
        for(const end of [-1,1]) {
            turn(table,dark,s*2.01,0,end*.68,.89,.108);
            orb(table,brass,s*2.18,1.045,end*.82,.045);
        }
        box(table,dark,0,.72,s*.72,4.25,.34,.12);
        box(table,brass,0,.78,s*.79,4.3,.025,.026);
        box(table,oak,s*1.05,.67,.8,1.95,.24,.04,.013);
        orb(table,gold,s*1.05,.67,.86,.07);
    }
    k.shade(table,0,.019,0,5.65,2.45);
    box(table,dark,0,.89,0,4.68,.16,1.96,.045);
    box(table,brass,0,.97,0,4.58,.044,1.88,.012);
    box(table,oak,0,1,0,4.51,.05,1.82,.022);
    for(const x of [-1.44,0,1.44]){
        box(table,brass,x,1.027,0,1.381,.012,1.54,.005);
        box(table,velvet,x,1.035,0,1.35,.01,1.505);
        for(const s of [-1,1])for(const h of [-1,1]){
            const c=group(table,x+s*.598,1.043,h*.676,s*h*Math.PI/4);
            box(c,brass,0,0,0,.031,.01,.19);
        }
    }
    // Powder tins and bound cartridges at the end of the bench.
    for(const side of [-1,1]){
        const x=2.15*side;
        rod(table,brass,[x,1.03,-.72],[x,1.14,-.72],.078);
        orb(table,gold,x,1.14,-.72,.066,.034,.066);
    }
}
