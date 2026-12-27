import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
type BoardThrow = {
    width: number; height: number; size: number;
    faces: Record<number, HTMLCanvasElement>;
    dice: readonly {motion: {x: number; y: number; z: number; rotateX: number; rotateY: number; rotateZ: number}}[];
};

// DiceBox D6 local normals in Three's BoxGeometry order (+X,-X,+Y,-Y,+Z,-Z).
export const D6_SIDES = [2,5,4,3,6,1] as const;

// A felt surface at physics Z=0, with the same aspect and extents as the simulated table.
function makeMat() {
    const canvas=document.createElement('canvas');
    canvas.width=1024;
    canvas.height=640;
    const ctx=canvas.getContext('2d')!;
    const grain=ctx.createImageData(1024,640);
    let seed=7;
    for(let y=0;y<640;y++)for(let x=0;x<1024;x++){
        seed=Math.imul(seed,1664525)+1013904223|0;
        const r=Math.hypot((x-512)/590,(y-320)/435);
        const f=1.12-.46*r*r+seed/8200000000;
        const i=(y*1024+x)*4;
        grain.data[i]=25*f;
        grain.data[i+1]=60*f;
        grain.data[i+2]=56*f;
        grain.data[i+3]=255;
    }
    ctx.putImageData(grain,0,0);
    ctx.strokeStyle='#b99960';
    for(const margin of [12,24,36]) {
        ctx.beginPath();
        ctx.roundRect(margin,margin,1024-2*margin,640-2*margin,54-margin);
        ctx.lineWidth=margin===24?3:1.5;
        ctx.setLineDash(margin===12?[9,6]:[]);
        ctx.stroke();
    }
    for(const x of [1,-1])for(const y of [1,-1]){
        ctx.save();
        ctx.translate(x===1?0:1024,y===1?0:640);
        ctx.scale(x,y);
        ctx.beginPath();
        ctx.moveTo(36,140);
        ctx.quadraticCurveTo(48,48,140,36);
        ctx.stroke();
        ctx.translate(55,55);
        ctx.rotate(Math.PI/4);
        ctx.strokeRect(-9,-9,18,18);
        ctx.restore();
    }
    const map=new T.CanvasTexture(canvas);
    map.colorSpace=T.SRGBColorSpace;
    map.anisotropy=4;
    const cloth=new T.MeshBasicMaterial({map});
    const edge=new T.MeshStandardMaterial({color:0x552b19,roughness:.54});
    const trim=new T.MeshStandardMaterial({color:0xbc8849,roughness:.38,metalness:.52});
    const base=new RoundedBoxGeometry(2,2,.18,4,.075);
    const mat=new T.Group();
    for(const [material,width,z] of [[edge,1.055,-.15],[trim,1.044,-.123],[edge,1.033,-.10],[cloth,1,-.09]] as const){
        const layer=new T.Mesh(base,material);
        layer.position.z=z;
        layer.scale.set(width,width,1);
        mat.add(layer);
    }
    return {mat,dispose(){map.dispose();base.dispose();cloth.dispose();edge.dispose();trim.dispose()}};
}

export function boardDice(scene:T.Scene) {
    const pool=new T.Group();
    scene.add(pool);
    // The source world has Z up. Keep the complete body rotation, including spin.
    const ground=new T.Vector3(),direction=new T.Vector3();
    const geometry=new RoundedBoxGeometry(1,1,1,3,.114);
    const quad=new T.PlaneGeometry(1,1);
    const shade=new T.ShaderMaterial({
        vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader:'varying vec2 v;void main(){gl_FragColor=vec4(.012,.004,.003,.77*(1.-smoothstep(.08,.51,length(v-.5))));}',
        transparent:true,depthWrite:false
    });
    const bodies:{body:T.Mesh;shadow:T.Mesh}[]=[];
    let table:ReturnType<typeof makeMat>|undefined;
    let surfaces:T.MeshStandardMaterial[]=[];
    function update(frame:BoardThrow|undefined,camera:T.OrthographicCamera){
        pool.visible=!!frame?.dice.length;
        if(!pool.visible||!frame)return;
        if(!table){
            table=makeMat();
            pool.add(table.mat);
        }
        table.mat.scale.set(frame.width,frame.height,frame.size);
        if(!surfaces.length){
            surfaces=D6_SIDES.map(side=>{
                const map=new T.CanvasTexture(frame.faces[side]);
                map.colorSpace=T.SRGBColorSpace;
                map.anisotropy=4;
                return new T.MeshStandardMaterial({map,roughness:.36,emissive:0xffffff,emissiveMap:map,emissiveIntensity:.48});
            });
        }
        const width=camera.right-camera.left, height=camera.top-camera.bottom;
        const px=Math.min(width*.414/(2*frame.width),height*.51/(2*frame.height));
        const scale=px/camera.zoom;
        camera.getWorldDirection(direction);
        ground.set(-.47,.034,0).unproject(camera);
        // The rolling plane sits above railings and door lintels so no top face is occluded.
        pool.position.copy(ground.addScaledVector(direction,(118-ground.y)/direction.y));
        pool.rotation.set(-Math.PI/2,Math.atan2(-direction.x,-direction.z),0,'YXZ');
        pool.scale.setScalar(scale);
        while(bodies.length<frame.dice.length){
            const body=new T.Mesh(geometry,surfaces);
            const shadow=new T.Mesh(quad,shade);
            pool.add(body,shadow);bodies.push({body,shadow});
        }
        const size=frame.size*1.04;
        bodies.forEach(({body,shadow},i)=>{
            const die=frame.dice[i];
            body.visible=shadow.visible=!!die;
            if(!die)return;
            const {x,y,z,rotateX,rotateY,rotateZ}=die.motion;
            body.position.set(x,y,z);
            body.rotation.set(rotateX,rotateY,rotateZ);
            body.scale.setScalar(size);
            shadow.position.set(x+z*.13,y-z*.16,.24);
            shadow.scale.setScalar(size*1.8+z*.39);
        });
    }
    return {update,dispose(){
        pool.removeFromParent();geometry.dispose();quad.dispose();shade.dispose();
        table?.dispose();
        for(const m of surfaces){m.map?.dispose();m.dispose()}
    }};
}
