import * as T from 'three';
import type { Engagement } from './campaignBattle';
import { mountCampaignBattle } from './campaignBattleRenderer';
import { districtNumber } from './campaignAtlas';
import { createCampaignGround, createCampaignLandmarks, createWoodland } from './campaignRelief';
import { campaignTerrain, COLS, ROWS, STEP, PAD, type CampaignLens } from './campaignTerrain';
import type { CampaignPopulation } from './campaignLayout';
import { blockMaterials, sculptArmy, miniatureKey, type Figure } from './armySculpture';
import type { QidahenMapToken } from '../domain/types';
import { QIDAHEN_MAP_WIDTH as W, QIDAHEN_MAP_HEIGHT as H } from './mapRegions';

const strokes = { candidate: 0x77f7e2, selected: 0xffbc37, recommended: 0xffe690, source: 0x9cdfff, hover: 0xfff9df };
export type FieldFigure = {
    region?:string;
    count?:number;
    travel?: {kind:'turn'|'raise'|'remove'|'march';x:number;y:number;turns:number;index:number;count:number;split:boolean;merge:boolean};
    emphasis?: keyof typeof strokes;
    pieceId?: string;
    imageSrc?: string;
    x: number;
    y: number;
    size: number;
    kind: Figure;
    level?: number;
    faction: QidahenMapToken['faction'];
};
export function mountCampaignScene(canvas: HTMLCanvasElement, ruins: string) {
    const context = canvas.getContext('webgl2', { alpha: false, antialias: true });
    if (!context) return null;
    const renderer = new T.WebGLRenderer({ canvas, context, antialias: true });
    const scene = new T.Scene(),
        camera = new T.OrthographicCamera(-1, 1, 1, -1, 1, 4100);
    camera.up.set(0, 0, 1);
    scene.background = new T.Color(0x2a4040);
    scene.fog = new T.Fog(0x9eb6cb, 1790, 2440);
    const ink = document.createElement('canvas');
    ink.width = W;
    ink.height = H;
    const ctx = ink.getContext('2d')!;
    const overlay = new T.CanvasTexture(ink);
    const ground = createCampaignGround(overlay),
        forest = createWoodland();
    // 蒙版可能晚于首帧到达。WebGL 2 纹理第一次上传即固定尺寸。
    const field = new T.DataTexture(new Uint8Array(W * H * 4), W, H);
    field.minFilter = field.magFilter = T.LinearFilter;
    field.needsUpdate = true;
    const blank = document.createElement('canvas');
    blank.width = W;
    blank.height = H;
    const tint = new T.CanvasTexture(blank);
    tint.generateMipmaps = false;
    tint.minFilter = T.LinearFilter;
    const uniforms = ground.material.uniforms;
    uniforms.districts.value = field;
    uniforms.paint.value = tint;
    const sun = new T.DirectionalLight(0xffebc7, 2.8),
        rim = new T.DirectionalLight(0xc4d9ff, 1.65);
    sun.position.set(-6, 4, 6);
    rim.position.set(3, -6, 4);
    const sky = new T.HemisphereLight(0xd1eafa, 0xc5a175, 1.65);
    sky.position.set(0, 0, 1);
    let architecture = createCampaignLandmarks(new Set(ruins.split('|')));
    scene.add(ground, architecture, forest, sun, rim, sky);
    // 军棋单独清深度。沿用同一投影和地表高度，后排旗帜不会被前景山体或树冠截断。
    const armyScene = new T.Scene(),
        army = new T.Group();
    armyScene.add(army, sun.clone(), rim.clone(), sky.clone());
    renderer.autoClear = false;
    const shadowGeometry = new T.PlaneGeometry(1, 1);
    const shadowMaterial = new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        vertexShader: `varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader: `varying vec2 vUv;void main(){gl_FragColor=vec4(.052,.04,.022,.61*(1.-smoothstep(.14,.51,length(vUv-.5))));}`,
    });
    const forms = new Map<string, T.BufferGeometry>();
    let lastLens: CampaignLens | undefined,
        frame = 0;
    const materials = blockMaterials(() => {
        if (!frame)
            frame = requestAnimationFrame(() => {
                frame = 0;
                if (lastLens) draw(lastLens);
            });
    });
    const positions = new Map<string, FieldFigure>();
    let engagement: Engagement | undefined;
    let action: ReturnType<typeof mountCampaignBattle> | undefined;
    function setEngagement(field: Engagement | undefined, lens: CampaignLens) {
        if (engagement === field) return;
        engagement = field;
        action?.dispose();
        army.visible = households.visible = !field;
        action = field
            ? mountCampaignBattle(
                  field,
                  lens,
                  armyScene,
                  positions,
                  (unit, level) => {
                      const key = miniatureKey(unit.kind, unit.faction, level);
                      if (!forms.has(key)) forms.set(key, sculptArmy(unit.kind, unit.faction, level));
                      return forms.get(key)!;
                  },
                  (unit) => materials.material(unit.kind, unit.faction, unit.imageSrc),
                  shadowGeometry,
                  shadowMaterial,
                  canvas,
              )
            : undefined;
    }
    // 反面外壳复用兵牌的倒角网格和深度缓冲，随视角转动，线宽以 CSS 像素计。
    const edges = new Map<number, T.MeshBasicMaterial>();
    const shells: { mesh: T.Mesh; radius: number; stroke: number }[] = [];
    function outline(model: T.Mesh, color: number, stroke: number, order: number) {
        if (!edges.has(color)) edges.set(color, new T.MeshBasicMaterial({
            color, side: T.BackSide, depthWrite: false, toneMapped: false,
        }));
        const mesh = new T.Mesh(model.geometry, edges.get(color)!);
        mesh.renderOrder = order;
        model.add(mesh);
        shells.push({ mesh, radius: model.scale.x, stroke });
    }
    let clock:import('./opponentPlayback').OrderClock|undefined;
    const travelling:{model:T.Mesh;shadow:T.Mesh;f:FieldFigure}[]=[];
    function updateArmy(figures: readonly FieldFigure[]) {
        army.clear();
        travelling.length=0;
        shells.length = 0;
        positions.clear();
        for (const f of figures) {
            if (f.pieceId) positions.set(f.pieceId, f);
            const key = miniatureKey(f.kind, f.faction, f.level);
            if (!forms.has(key)) forms.set(key, sculptArmy(f.kind, f.faction, f.level));
            const model = new T.Mesh(forms.get(key), materials.material(f.kind, f.faction, f.imageSrc));
            model.userData.block = true;
            model.userData.facing = f.faction === 'ming' ? -0.18 : 0.18;
            model.scale.setScalar(f.size * 0.47);
            if (f.travel) {
                if(f.travel.kind==='march'||f.travel.kind==='turn')outline(model,0xffd798,1.4,1);
            } else if (f.emphasis) {
                const stroke = f.emphasis === 'candidate' ? 1.65 : 2.8;
                outline(model, 0x19252b, stroke + 1, 1);
                outline(model, strokes[f.emphasis], stroke, 2);
            }
            model.position.set(f.x, -f.y, campaignTerrain().altitude(f.x, f.y) + f.size * 0.47);
            const shadow = new T.Mesh(shadowGeometry, shadowMaterial);
            shadow.position.copy(model.position);
            shadow.position.z -= f.size * 0.465;
            shadow.position.x += f.size * 0.09;
            shadow.position.y += f.size * 0.055;
            shadow.scale.set(f.size * 1.32, f.size * 0.72, 1);
            army.add(shadow, model);
            if(f.travel)travelling.push({model,shadow,f});
        }
        canvas.dataset.standards = String(figures.filter((f) => f.kind === 'standard').length);
        canvas.dataset.models = String(figures.length);
    }
    // 人口与兵棋共享光照、接触阴影和地形采样，不拦截地块命中。
    const households = new T.Group();
    armyScene.add(households);
    const people: { model: T.Mesh; shadow: T.Mesh }[] = [];
    let population: readonly CampaignPopulation[] = [];
    function updatePopulation(next: readonly CampaignPopulation[]) {
        population = next;
        const count = next.reduce((sum, p) => sum + p.feet.length, 0);
        if (next.length && !forms.has('population')) forms.set('population', sculptArmy('population', 'neutral'));
        while (people.length < count) {
            const model = new T.Mesh(forms.get('population')!, materials.material('population', 'neutral'));
            const shadow = new T.Mesh(shadowGeometry, shadowMaterial);
            people.push({ model, shadow });
            households.add(shadow, model);
        }
        people.forEach(({ model, shadow }, i) => {
            model.visible = shadow.visible = i < count;
        });
        canvas.dataset.households = String(next.length);
        canvas.dataset.people = String(count);
    }
    // PlaneGeometry 按行连续存放三角形。将视口反投影到最高峰和海平面，
    // 只提交二者覆盖的行，保持墙体、地面和命中使用相同的细网格。
    ground.geometry.computeBoundingBox();
    const elevation = Math.max(10, ground.geometry.boundingBox!.max.z - 10);
    const rowIndices = 6 * (COLS - 1);
    function draw(lens: CampaignLens) {
        if (context!.isContextLost()) return;
        lastLens = lens;
        if (action) lens = action.sample(performance.now());
        const { width, height, x, y, yaw, tilt } = lens;
        const reach =
            (width / 2) * Math.abs(Math.sin(yaw)) +
            (Math.abs(Math.cos(yaw)) * (height / 2 + elevation * Math.sin(tilt))) / Math.cos(tilt);
        const first = Math.max(0, Math.floor((y + PAD - reach) / STEP) - 1);
        const last = Math.min(ROWS - 1, Math.ceil((y + PAD + reach) / STEP) + 1);
        ground.geometry.setDrawRange(first * rowIndices, Math.max(0, last - first) * rowIndices);
        uniforms.overview.value = Math.min(1, Math.max(0, (width / W - 0.39) / 0.49));
        const cssWidth = Math.max(1, canvas.getBoundingClientRect().width);
        uniforms.unitsPerPixel.value = width / cssWidth;
        for (const { mesh, radius, stroke } of shells) {
            const delta = uniforms.unitsPerPixel.value * stroke / radius;
            mesh.scale.set(1 + delta, 1 + delta, 1 + delta * 4);
        }
        const pixels = Math.min(
            2176,
            Math.max(960, Math.round(cssWidth * window.devicePixelRatio)),
        );
        const rows = Math.round((pixels * height) / width);
        if (canvas.width !== pixels || canvas.height !== rows) renderer.setSize(pixels, rows, false);
        camera.left = -width / 2;
        camera.right = width / 2;
        camera.top = height / 2;
        camera.bottom = -height / 2;
        camera.position.set(
            x + 1800 * Math.sin(yaw) * Math.sin(tilt),
            -y - 1800 * Math.cos(yaw) * Math.sin(tilt),
            10 + 1800 * Math.cos(tilt),
        );
        camera.lookAt(x, -y, 10);
        camera.updateProjectionMatrix();
        if (army.visible)
            for (const block of army.children)
                if (block.userData.block) block.rotation.set(Math.PI / 2, 0, yaw + block.userData.facing, 'ZXY');
        const time=clock?.progress()??1;
        if(clock){
            const exchange=travelling.some(u=>u.f.travel?.kind==='raise')&&travelling.some(u=>u.f.travel?.kind==='remove');
            for(const {model,shadow,f} of travelling){
                const m=f.travel!;
                const delay=m.count>1 ? .25*m.index/(m.count-1):0;
                const phase=exchange&&m.kind==='remove'?time*2:exchange&&m.kind==='raise'?time*2-1:time;
                const t=T.MathUtils.clamp((phase-delay)/(m.count>1 ? .75:1),0,1);
                const smooth=t*t*(3-2*t), arc=Math.sin(Math.PI*t);
                const radius=f.size*.47;
                const enter=m.kind==='raise', leave=m.kind==='remove';
                const x0=T.MathUtils.lerp(f.x,m.x,smooth);
                const y0=T.MathUtils.lerp(f.y,m.y,smooth);
                const floor=campaignTerrain().altitude(x0,y0);
                const scale=enter?Math.min(1,t*4):leave?Math.min(1,(1-t)*3):1;
                const lift=enter ? 1.28*(1-smooth) : leave ? .68*smooth : arc*.42;
                const spread = enter ? (m.index - (m.count - 1) / 2) * f.size * .72 * (1 - smooth) : 0;
                model.position.set(x0 + spread,-y0,floor+radius+f.size*lift);
                model.scale.setScalar(radius*scale);
                if(m.turns)model.rotateZ(m.turns*Math.PI*.5*smooth);
                shadow.position.set(x0+spread+f.size*.09,-y0+f.size*.055,floor+.1);
                shadow.scale.set(f.size*1.32*scale,f.size*.72*scale,1);
                shadow.visible=model.visible=scale>.001&&!(m.split&&t===0)&&!(m.merge&&t===1);
            }
        }
        const moving=travelling[0];
        if(clock&&moving){
            const p=moving.model.position;
            canvas.dataset.order=moving.f.travel!.kind;
            canvas.dataset.pose=[p.x,p.y,p.z,moving.model.quaternion.z,moving.model.scale.x].map(v=>v.toFixed(3)).join(',');
        }else if(canvas.dataset.order){
            delete canvas.dataset.order;
            delete canvas.dataset.pose;
        }
        if (clock && Object.keys(clock.census).length) canvas.dataset.censusProgress = time.toFixed(3);
        else delete canvas.dataset.censusProgress;
        let index = 0;
        for (const { feet, radius, regionId } of population) {
            const change = clock?.census[regionId] ?? 0;
            for (let slot = 0; slot < feet.length; slot++) {
                const { model, shadow } = people[index++];
                const { x, y } = feet[slot];
                const floor = campaignTerrain().altitude(x, y);
                const moving = slot >= feet.length - Math.abs(change);
                const delay = change > 1 ? .32 * (slot - feet.length + change) / (change - 1) : 0;
                const phase = T.MathUtils.clamp((time - delay) / (change > 1 ? .68 : 1), 0, 1);
                const t = moving ? (change > 0 ? phase : 1 - time) : 1;
                const size = radius * Math.min(1, t * 3);
                model.rotation.set(Math.PI / 2, 0, yaw - .26, 'ZXY');
                model.scale.setScalar(size);
                model.position.set(x, -y, floor + size * .96 + radius * 4.5 * (1 - t) ** 2);
                shadow.position.set(x + size * .11, -y + size * .08, floor + .1);
                shadow.scale.set(size * 2.3, size * 1.62, 1);
            }
        }
        renderer.clear();
        renderer.render(scene, camera);
        renderer.clearDepth();
        renderer.render(armyScene, camera);
        canvas.dataset.yaw = String(yaw);
        canvas.dataset.tilt = String(tilt);
    }
    return {
        draw,
        setRuins(next: string) {
            if (next === ruins) return;
            const updated = createCampaignLandmarks(new Set(next.split('|')));
            scene.remove(architecture);
            architecture.geometry.dispose();
            architecture.material.dispose();
            architecture = updated;
            scene.add(architecture);
            ruins = next;
        },
        setClock(value:typeof clock){clock=value;},
        updateArmy,
        updatePopulation,
        setEngagement,
        setDistricts(data: Uint8Array | null) {
            if (data && field.image.data !== data) {
                field.image = { data, width: W, height: H };
                field.needsUpdate = true;
            }
        },
        setControl(layer: HTMLCanvasElement | null) {
            uniforms.political.value = layer ? 1 : 0;
            if (layer) {
                tint.image = layer;
                tint.needsUpdate = true;
            }
        },
        select(targets: readonly [string, number][]) {
            const values = uniforms.targets.value;
            values.fill(0);
            for (const [id, state] of targets) {
                const index = districtNumber(id);
                if (index) values[index] = state;
            }
            uniforms.targeting.value = values.some(Boolean) ? 1 : 0;
        },
        hover(id: string | null) {
            uniforms.hoverRegion.value = districtNumber(id);
        },
        updateInk(...layers: (HTMLCanvasElement | null | undefined)[]) {
            canvas.dataset.inkRevision = String(Number(canvas.dataset.inkRevision ?? 0) + 1);
            ctx.clearRect(0, 0, W, H);
            for (const layer of layers) if (layer) ctx.drawImage(layer, 0, 0);
            overlay.needsUpdate = true;
        },
        dispose() {
            action?.dispose();
            for (const item of [ground, forest, architecture]) {
                item.geometry.dispose();
                item.material.dispose();
            }
            for (const model of forms.values()) model.dispose();
            for (const edge of edges.values()) edge.dispose();
            shadowMaterial.dispose();
            shadowGeometry.dispose();
            cancelAnimationFrame(frame);
            materials.dispose();
            tint.dispose();
            field.dispose();
            overlay.dispose();
            renderer.dispose();
        },
    };
}
