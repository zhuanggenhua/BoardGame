import * as T from 'three';
import type { QidahenMapToken, QidahenTroopKind } from '../domain/types';

export type Figure = QidahenTroopKind | 'standard';
export type Miniature = Figure | 'population';
import { getLocalizedAssetPath, getOptimizedImageUrls } from '../../../core/AssetLoader';
import { getQidahenPieceRotationDegForLevel } from '../domain/troopCompat';
import populationFace from '../../../assets/qidahen/tts-population.jpg';
type Faction = QidahenMapToken['faction'];
// Workshop 2228142777 主力兵块背面是纯色图。暗兵只依赖公开阵营。
const backs = { ming: 0x832e2b, jin: 0x504975, mongol: 0xa45b2e, neutral: 0x625248 };
export function miniatureKey(kind: Miniature, faction: Faction, level?: number) {
    return faction + ':' + kind + ':' + (kind === 'standard' || kind === 'population' ? 0 : (level ?? 0));
}

export function tileFace(kind: Miniature, faction: Faction, src?: string) {
    if (kind === 'standard') return '';
    if (kind === 'population') return populationFace;
    const path = src ?? 'qidahen/units/' + faction + (faction === 'neutral' ? '-' : '-regular-') + kind + '-unit';
    return getOptimizedImageUrls(getLocalizedAssetPath(path, 'zh-CN')).webp;
}

// 正面局部 +Z。实物四边依次印有 1 到 4 点，换级旋转同一块兵牌。
export function sculptArmy(kind: Miniature, faction: Faction, level?: number): T.BufferGeometry {
    const person = kind === 'population';
    const shape = new T.Shape();
    if (person) {
        shape.moveTo(-0.43, -0.94);
        shape.lineTo(0.43, -0.94);
        shape.lineTo(0.43, -0.59);
        shape.lineTo(0.53, -0.52);
        shape.lineTo(0.53, 0.29);
        shape.quadraticCurveTo(.53,.41,.17,.42);
        shape.absarc(0, .68, .305, -1.0, Math.PI + 1.0, false);
        shape.quadraticCurveTo(-.53,.41,-.53,.29);
        shape.lineTo(-0.53, -0.52);
        shape.lineTo(-0.43, -0.59);
    } else {
        const e = 0.955,
            t = 0.842;
        shape.moveTo(-t, -e);
        shape.lineTo(t, -e);
        shape.quadraticCurveTo(e, -e, e, -t);
        shape.lineTo(e, t);
        shape.quadraticCurveTo(e, e, t, e);
        shape.lineTo(-t, e);
        shape.quadraticCurveTo(-e, e, -e, t);
        shape.lineTo(-e, -t);
        shape.quadraticCurveTo(-e, -e, -t, -e);
    }
    shape.closePath();
    const depth = person ? 0.64 : 0.41;
    const g = new T.ExtrudeGeometry(shape, {
        depth,
        curveSegments: 6,
        bevelSegments: 3,
        bevelThickness: 0.045,
        bevelSize: person ? 0.036 : 0.045,
    });
    g.translate(0, 0, -depth / 2);
    const { position, uv, normal } = g.attributes;
    const colors = new T.BufferAttribute(new Float32Array(position.count * 3), 3);
    const tint = new T.Color(kind === 'standard' ? backs[faction] : 0xffffff);
    for (let i = 0; i < position.count; i++) {
        const face = normal.getZ(i) > 0.95;
        const light = face ? 1.22 : normal.getZ(i) > 0.15 ? 1.58 : 0.43;
        colors.setXYZ(i, tint.r * light, tint.g * light, tint.b * light);
        const u = position.getX(i) / (person ? 1.12 : 2) + 0.5,
            v = position.getY(i) / 2 + 0.5;
        // 实桌人口是整块白木。取 TTS 象牙色芯，印刷描边不延到切面上。
        if (person) {
            const wood = .74 + .3 * normal.getY(i) + .32 * normal.getZ(i);
            colors.setXYZ(i, wood, wood * .96, wood * .86);
            uv.setXY(i, .5 + (u-.5)*.48, .5 + (v-.5)*.38);
        } else uv.setXY(i,face ? u : .11,face ? v : .12);
    }
    g.setAttribute('color', colors);
    g.setIndex(Array.from({ length: position.count }, (_, i) => i));
    if (level && kind !== 'standard' && !person)
        g.rotateZ((-getQidahenPieceRotationDegForLevel(level) * Math.PI) / 180);
    return g;
}

// 暗面共用同一块木纹与清漆，不使用兵种、等级或编号作为纹理参数。
function lacquer() {
    const pixels=new Uint8Array(128*128*4);
    for(let y=0;y<128;y++)for(let x=0;x<128;x++){
        const band=y+3*Math.sin(x*.035+y*.06)+1.6*Math.sin(x*.06-y*.07);
        const edge=Math.min(x,127-x,y,127-y);
        const grain=7*Math.cos(band*2.1)+5*Math.cos(band*.61)+4*Math.sin(x*23+y*32);
        const value=Math.min(255,Math.round(231+grain+(edge===7 ? 15 : edge===8 ? -38 : 0)));
        pixels.set([value,value,value,255],(y*128+x)*4);
    }
    const map=new T.DataTexture(pixels,128,128);
    map.magFilter=T.LinearFilter;
    map.minFilter=T.LinearMipmapLinearFilter;
    map.generateMipmaps=true;
    map.needsUpdate=true;
    return map;
}

export function blockMaterials(refresh: () => void) {
    const cache = new Map<string, T.MeshStandardMaterial>();
    const loader = new T.TextureLoader();
    let disposed = false;
    function material(kind: Miniature, faction: Faction, src?: string) {
        const url = tileFace(kind, faction, src);
        let mat = cache.get(url);
        if (mat) return mat;
        mat = new T.MeshStandardMaterial({ vertexColors:true, roughness:url ? .58 : .46,
            map:url ? null : lacquer() });
        cache.set(url, mat);
        if (url) {
            mat.color.setHex(backs[faction]);
            loader.load(
                url,
                (texture) => {
                    if (disposed) {
                        texture.dispose();
                        return;
                    }
                    texture.colorSpace = T.SRGBColorSpace;
                    texture.anisotropy = 4;
                    mat!.map = texture;
                    mat!.color.setHex(0xffffff);
                    mat!.needsUpdate = true;
                    refresh();
                },
                undefined,
                (error) => console.error('七大恨 TTS 牌面读取失败', url, error),
            );
        }
        return mat;
    }
    return {
        material,
        dispose() {
            disposed = true;
            for (const m of cache.values()) {
                m.map?.dispose();
                m.dispose();
            }
            cache.clear();
        },
    };
}

function createTable() {
    const renderer = new T.WebGLRenderer({ alpha: true, antialias: true });
    const scene = new T.Scene(),
        camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 40);
    const forms = new Map<string, T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>>();
    const listeners = new Set<() => void>();
    const materials = blockMaterials(() => {
        stills.clear();
        listeners.forEach((refresh) => refresh());
    });
    const key = new T.DirectionalLight(0xffedd1, 2.74),
        rim = new T.DirectionalLight(0xc3dcff, 3.1);
    key.position.set(-4, 6, 4);
    rim.position.set(1, 3, -4);
    scene.add(new T.HemisphereLight(0xfff7f0, 0xd5bcc2, 1.59), key, rim);
    let pixels = 0;
    const stills = new Map<string, HTMLCanvasElement>();
    function draw(
        target: HTMLCanvasElement,
        kind: Miniature,
        faction: Faction,
        turn: number,
        level?: number,
        src?: string,
    ) {
        const ctx = target.getContext('2d');
        if (!ctx || renderer.getContext().isContextLost()) return false;
        const id = miniatureKey(kind, faction, level) + tileFace(kind, faction, src),
            size = target.width,
            cacheKey = id + size;
        ctx.clearRect(0, 0, size, size);
        const still = stills.get(cacheKey);
        if (turn === 0 && still) {
            ctx.drawImage(still, 0, 0);
            target.dataset.rendered = 'true';
            return true;
        }
        let model = forms.get(id);
        if (!model) {
            model = new T.Mesh(sculptArmy(kind, faction, level), materials.material(kind, faction, src));
            forms.set(id, model);
        }
        if (pixels !== size) {
            renderer.setSize(size, size, false);
            pixels = size;
        }
        const [span, center, yaw, pitch] = [2.36, 0, -0.23, 0.32];
        camera.left = camera.bottom = -span / 2;
        camera.top = camera.right = span / 2;
        camera.position.set(0, center + 10 * Math.sin(pitch), 10 * Math.cos(pitch));
        camera.lookAt(0, center, 0);
        camera.updateProjectionMatrix();
        model.rotation.y = yaw + turn;
        scene.add(model);
        renderer.render(scene, camera);
        scene.remove(model);
        ctx.drawImage(renderer.domElement, 0, 0);
        target.dataset.rendered = String(!tileFace(kind, faction, src) || !!model.material.map);
        if (turn === 0 && target.dataset.rendered === 'true') {
            const copy = document.createElement('canvas');
            copy.width = copy.height = size;
            copy.getContext('2d')!.drawImage(target, 0, 0);
            stills.set(cacheKey, copy);
        }
        return true;
    }
    return {
        draw,
        listeners,
        dispose() {
            forms.forEach((model) => model.geometry.dispose());
            materials.dispose();
            renderer.dispose();
            renderer.forceContextLoss();
        },
    };
}

let table: ReturnType<typeof createTable> | undefined;
let clients = 0;
let cleanup: ReturnType<typeof setTimeout> | undefined;
export function mountFigure(
    target: HTMLCanvasElement,
    kind: Miniature,
    faction: Faction,
    interactive: boolean,
    level?: number,
    src?: string,
) {
    table ??= createTable();
    const active = table;
    const render = (turn: number) => {
        if (!active.draw(target, kind, faction, turn, level, src)) return false;
        target.dataset.angle = String(turn);
        return true;
    };
    if (!render(0)) throw Error('Army renderer unavailable');
    clearTimeout(cleanup);
    clients++;
    const host = target.closest('button, [role="button"]') ?? target;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0,
        angle = 0,
        goal = 0;
    const refresh = () => render(angle);
    active.listeners.add(refresh);
    function tick() {
        angle += (goal - angle) * 0.31;
        if (Math.abs(angle - goal) < 0.009) angle = goal;
        render(angle);
        frame = angle !== goal ? requestAnimationFrame(tick) : 0;
    }
    function turn(value: number) {
        goal = value;
        if (!frame && !motion.matches && goal !== angle) frame = requestAnimationFrame(tick);
    }
    function move(event: Event) {
        const r = host.getBoundingClientRect();
        if (!r.width) return;
        turn((((event as PointerEvent).clientX - r.left) / r.width - 0.5) * (interactive ? 2.5 : 1));
    }
    const leave = () => turn(0);
    host.addEventListener('pointermove', move);
    host.addEventListener('pointerleave', leave);
    return () => {
        active.listeners.delete(refresh);
        host.removeEventListener('pointermove', move);
        host.removeEventListener('pointerleave', leave);
        cancelAnimationFrame(frame);
        if (--clients === 0)
            cleanup = setTimeout(() => {
                active.dispose();
                table = undefined;
            }, 1500);
    };
}
