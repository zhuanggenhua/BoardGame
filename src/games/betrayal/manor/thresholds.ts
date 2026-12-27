import * as T from 'three';
import { ROOM_EDGE_VECTOR, ROOM_TILE_SIZE, resolveRoomCenterPoint } from '../roomMapModel';
import type { SceneHighlight } from '../threeRoomOutline';
import type { ManorView } from './layout';

// The legal destination is owned by the map button. Each portal is a second hit surface for it.
export function createThresholds(scene:T.Scene) {
    const geometry = new T.PlaneGeometry(1,1);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    ctx.translate(64,64);
    ctx.beginPath();
    ctx.moveTo(0,-60);ctx.lineTo(51,0);ctx.lineTo(0,60);ctx.lineTo(-51,0);ctx.closePath();
    ctx.fillStyle='#0c171b';ctx.fill();
    ctx.strokeStyle='#fff2cf';ctx.lineWidth=4;ctx.stroke();
    ctx.beginPath();ctx.moveTo(-21,6);ctx.lineTo(0,-18);ctx.lineTo(21,6);
    ctx.lineWidth=9;ctx.stroke();
    ctx.beginPath();ctx.moveTo(-11,22);ctx.lineTo(0,10);ctx.lineTo(11,22);ctx.lineWidth=4;ctx.stroke();
    const texture=new T.CanvasTexture(canvas);
    texture.colorSpace=T.SRGBColorSpace;
    const portals = Object.values(ROOM_EDGE_VECTOR).map(v=>{
        const mat=new T.MeshBasicMaterial({map:texture,transparent:true,depthTest:false,depthWrite:false,toneMapped:false});
        const icon=new T.Mesh(geometry,mat);
        icon.visible=false;icon.renderOrder=14;
        scene.add(icon);
        return {v,icon,id:''};
    });
    function update(view:ManorView, legal:ReadonlySet<string>) {
        const from=view.rooms.find(r=>r.id===view.originId && r.floor===view.floor);
        for(const portal of portals){
            const {v,icon}=portal;
            portal.id='';
            icon.visible=false;
            if(!from || !from.doorways.some(d=>ROOM_EDGE_VECTOR[d.edge]===v && !d.leadsToFloor))continue;
            const dest=view.rooms.find(r=>r.floor===from.floor && r.x===from.x+v.x && r.y===from.y+v.y && legal.has(r.id));
            if(!dest)continue;
            const p=resolveRoomCenterPoint(from,view.layout);
            portal.id=dest.id;
            icon.position.set(p.x+v.x*ROOM_TILE_SIZE*.5,17,p.y+v.y*ROOM_TILE_SIZE*.5);
        }
    }
    return {
        update,
        draw(camera:T.OrthographicCamera, highlights:Map<string,SceneHighlight>, hovered:string|undefined, blocked:boolean){
            for(const {v,id,icon} of portals){
                icon.visible=!!id && !blocked && highlights.get(id)==='candidate';
                if(!icon.visible)continue;
                icon.quaternion.copy(camera.quaternion);
                const delta=new T.Vector3(v.x,0,v.y).applyQuaternion(camera.quaternion.clone().invert());
                icon.rotateZ(Math.atan2(-delta.x,delta.y));
                icon.scale.setScalar((hovered===id?46:35)/camera.zoom);
                icon.material.color.set(hovered===id?0xffd17c:0xabefda);
                icon.updateMatrixWorld();
            }
        },
        has(id:string) {
            return portals.some(p=>p.id===id && p.icon.visible);
        },
        project(id:string,camera:T.Camera) {
            return portals.find(p=>p.id===id && p.icon.visible)?.icon.position.clone().project(camera);
        },
        pick(ray:T.Raycaster){
            return portals.find(p=>p.icon.visible && ray.intersectObject(p.icon,false).length)?.id;
        },
        dispose(){
            geometry.dispose();texture.dispose();
            for(const {icon} of portals){icon.removeFromParent();icon.material.dispose()}
        }
    };
}