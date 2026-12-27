import * as T from 'three';

// The contact point is in board space. Sparks follow the line of attack and fall to the boards.
export function createImpact(scene: T.Scene) {
    const root = new T.Group();
    scene.add(root);
    const glow = document.createElement('canvas');
    glow.width = glow.height = 128;
    const ctx = glow.getContext('2d');
    if (ctx) {
        const g = ctx.createRadialGradient(64,64,0,64,64,64);
        g.addColorStop(0,'rgba(255,255,255,1)');
        g.addColorStop(.13,'rgba(255,246,195,.94)');
        g.addColorStop(.35,'rgba(255,182,84,.36)');
        g.addColorStop(1,'rgba(160,42,19,0)');
        ctx.fillStyle=g;
        ctx.fillRect(0,0,128,128);
    }
    const texture = new T.CanvasTexture(glow);
    const flame = new T.SpriteMaterial({map:texture, transparent:true, depthWrite:false, blending:T.AdditiveBlending});
    const flash = new T.Sprite(flame);
    root.add(flash);
    const hot = new T.MeshBasicMaterial({color:0xffeed0,transparent:true,depthWrite:false,blending:T.AdditiveBlending});
    const copper = hot.clone();
    copper.color.setHex(0xff822f);
    const shard = new T.OctahedronGeometry(1);
    const sparks = Array.from({length:42}, (_,i) => {
        const mesh = new T.Mesh(shard,i%3 ? copper : hot);
        root.add(mesh);
        const theta = i*2.39996, velocity = .64 + .96*Math.cos(79*i)**2;
        return {mesh, vx:velocity*(Math.cos(theta)+.49), vz:velocity*Math.sin(theta)*.77,
            vy:.39+1.24*Math.sin(7*i)**2, delay:i%6*.012, length:.054+.19*Math.sin(i*3.51)**2};
    });
    const light = new T.PointLight(0xffaf52,0,128,2);
    // Keep the light count constant so a hit does not recompile every room shader.
    scene.add(light);
    const up = new T.Vector3(0,1,0), velocity = new T.Vector3();
    return {
        hide(){root.visible=false;light.intensity=0},
        show(x:number,z:number,angle:number,size:number,t:number) {
            root.visible=true;
            root.position.set(x,size*.33,z);
            root.rotation.y=angle;
            const after = Math.exp(-10*t);
            flame.opacity=Math.min(1,after*2);
            flash.scale.setScalar(size*(1.35+1.15*t));
            light.position.copy(root.position);
            light.intensity=3100*after;
            hot.opacity=Math.min(1,(1-t)*2.4);
            copper.opacity=Math.min(1,(1-t)*1.4);
            for(const {mesh,vx,vy,vz,delay,length} of sparks){
                const u=(t-delay)/(1-delay), h=vy*u-2.05*u*u;
                mesh.visible=u>=0 && h>-.30;
                if(!mesh.visible) continue;
                const drag = 1-Math.exp(-3.15*u);
                mesh.position.set(vx*drag,h,vz*drag).multiplyScalar(size);
                velocity.set(vx*3.15*(1-drag),vy-4.1*u,vz*3.15*(1-drag));
                mesh.quaternion.setFromUnitVectors(up,velocity.normalize());
                mesh.scale.set(.017,length*(.3+1.4*(1-drag)),.017).multiplyScalar(size*(1-u));
            }
        },
        dispose(){light.removeFromParent();light.dispose();root.removeFromParent();texture.dispose();flame.dispose();hot.dispose();copper.dispose();shard.dispose();light.dispose()}
    };
}
