import * as T from 'three';

const inks = {
    blessing: '#ffda83', obstacle: '#ff9266', passage: '#7aede0', research: '#a7d5ff',
};
export type RoomMark = { kind: keyof typeof inks; label: string; roomId: string };

function paint(size: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void) {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = height;
    const ctx = canvas.getContext('2d')!;
    ctx.translate(size / 2, height / 2);
    draw(ctx);
    const map = new T.CanvasTexture(canvas);
    map.colorSpace = T.SRGBColorSpace;
    return map;
}

function glint(c: CanvasRenderingContext2D, x: number, y: number, r: number) {
    c.save();
    c.translate(x,y);
    c.beginPath();
    c.moveTo(0,-r);
    for (let i = 0; i < 4; i++) {
        c.quadraticCurveTo(0,0,r,0);
        c.rotate(Math.PI / 2);
    }
    c.fill();
    c.restore();
}

function blessingLight() {
    return paint(512, 512, c => {
        const ink = inks.blessing;
        const glow = c.createRadialGradient(0,0,0,0,0,256);
        for (const [at,alpha] of [[0,'08'],[.55,'14'],[.76,'50'],[.82,'30'],[1,'00']] as const)
            glow.addColorStop(at,ink + alpha);
        c.fillStyle = glow;
        c.fillRect(-256,-256,512,512);
        c.strokeStyle = ink;
        c.fillStyle = '#fff6cc';
        c.shadowBlur = 12;
        c.shadowColor = ink;
        c.lineCap = 'round';
        const quarter = Math.PI / 2;
        for (let i=0; i<4; i++) {
            c.rotate(quarter);
            c.beginPath();
            c.arc(0,0,199,.14,quarter-.14);
            c.lineWidth = 4;
            c.stroke();
            c.beginPath();
            c.arc(0,0,180,.32,quarter-.32);
            c.lineWidth = 1.8;
            c.stroke();
            glint(c,199,0,23);

            for (let j=0;j<10;j++) {
                const a = j*quarter/10;
                const radius = 155 + 57 * Math.sin(j*73+i)**2;
                glint(c,radius*Math.cos(a),radius*Math.sin(a),3+j%4*2);
            }
        }
    });
}

// Reserve the occupied parts of the game's prompt rows, not their empty margins.
export function captionObstacles(canvas: HTMLCanvasElement) {
    const board = canvas.closest('[data-betrayal-visual-busy]');
    const prompts = board?.querySelectorAll('[data-board-caption-exclusion] > *');
    if (!prompts?.length) return;
    return { view: canvas.getBoundingClientRect(), rects: Array.from(prompts, p => p.getBoundingClientRect()) };
}

// Keep the label upright, and flip only its leader when the HUD covers the model top.
export function createMarkerCaption({kind,label}: RoomMark) {
    const w = Math.ceil(108 + Array.from(label).reduce((n,l)=>n+(l.charCodeAt(0)>127?52:31),0));
    const draw = (below: boolean) => paint(w, 184, c => {
        c.translate(0,below ? 45 : -45);
        const shade = c.createLinearGradient(-w/2,0,w/2,0);
        for (const t of [0,.15,.85,1]) shade.addColorStop(t, t===0 || t===1 ? '#10130f00' : '#10130fe8');
        c.fillStyle = shade;
        c.fillRect(-w/2,-42,w,84);
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.font = 'bold 49px "Microsoft YaHei",sans-serif';
        c.fillStyle = inks[kind];
        c.fillText(label,0,2,w-52);
        if (below) c.scale(1,-1);
        c.shadowColor = '#100d08';
        c.shadowBlur = 5;
        c.strokeStyle = inks[kind];
        c.lineWidth = 3;
        c.beginPath();
        c.moveTo(-w*.32,42);
        c.lineTo(w*.32,42);
        c.moveTo(0,42);
        c.lineTo(0,120);
        c.stroke();
        c.translate(0,120);
        c.rotate(Math.PI/4);
        c.fillRect(-7,-7,14,14);
    });
    const text = draw(false);
    let flipped: T.CanvasTexture | undefined;
    const point = new T.Vector3();
    const sprite = new T.Sprite(new T.SpriteMaterial({map:text,depthTest:false,depthWrite:false,toneMapped:false}));
    sprite.renderOrder = 10;
    sprite.center.set(.5,0);
    return {
        sprite,
        update(camera: T.OrthographicCamera, origin: T.Vector3, obstacles: ReturnType<typeof captionObstacles>) {
            const unit = .31/camera.zoom;
            let below = false;
            if (obstacles) {
                const {view,rects} = obstacles;
                point.copy(origin).add(sprite.position).project(camera);
                const x = view.left + (point.x + 1) * view.width / 2;
                const y = view.top + (1 - point.y) * view.height / 2;
                const px = view.height / (camera.top - camera.bottom);
                const half = w * .155 * px;
                below = rects.some(r => r.left < x+half && r.right > x-half && r.top < y-25*px && r.bottom > y-60*px);
            }
            sprite.material.map = below ? (flipped ??= draw(true)) : text;
            sprite.center.y = below ? 1 : 0;
            sprite.scale.set(w*unit,184*unit,1);
        },
        dispose() {
            sprite.removeFromParent();
            sprite.material.dispose();
            text.dispose();
            flipped?.dispose();
        },
    };
}

export function createBlessing(width: number) {
    const light = blessingLight();
    const floor = new T.Mesh(new T.PlaneGeometry(width,width), new T.MeshBasicMaterial({
        map: light, transparent:true, depthWrite:false, toneMapped:false, blending:T.AdditiveBlending,
    }));
    floor.rotation.x = -Math.PI/2;
    floor.position.y = 5;
    floor.renderOrder = 3;
    let start: number | undefined;
    return {
        floor,
        update(now: number, reduced: boolean) {
            start ??= now;
            const p = reduced ? 1 : Math.min(1,(now-start)/980);
            floor.scale.setScalar(1-.52*(1-p)**3);
            floor.material.opacity = .34 + .29*Math.sin(Math.PI*p);
            floor.rotation.z = -.34*(1-p)**2;
            return p<1;
        },
        dispose() {
            floor.geometry.dispose();
            floor.material.dispose();
            light.dispose();
        },
    };
}
