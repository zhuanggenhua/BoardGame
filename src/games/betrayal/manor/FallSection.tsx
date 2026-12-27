import { loadManorModel } from './loadModel';
import React from 'react';
import { useTranslation } from 'react-i18next';
import * as T from 'three';
import { makeArchitecture } from './architecture';
import { buildRoom } from './rooms';
import { H } from './layout';
import { lightMiniature } from './triptych';
import { createManorRenderer } from './studio';
import { resources } from './scene';
import type { BetrayalRoomNode } from '../game';

export interface FallShot {
    source: BetrayalRoomNode;
    landing: BetrayalRoomNode;
    model: string;
    id: string;
}
const clamp = (x: number) => Math.max(0, Math.min(1, x));
function ease(x: number) {
    const u = clamp(x);
    return u * u * (3 - 2 * u);
}

// A temporary vertical section, independent of which floor the next player is viewing.
function createSection(canvas: HTMLCanvasElement, shot: FallShot, scene: T.Scene, renderer: T.WebGLRenderer) {
    const camera = new T.OrthographicCamera(-6, 6, 4, -4, 0.1, 70);
    const k = makeArchitecture(1),
        loose = new T.Group();
    const top = buildRoom(shot.source, k, new Set(), [], undefined, loose);
    const cellar = buildRoom(shot.landing, k, new Set(), []);
    cellar.root.position.y = -2 * H;
    top.cut(0.21, 1, true, 1);
    cellar.cut(0.21, 1, true, 0.54);
    cellar.cutaway.visible = false;
    scene.add(top.root, loose, cellar.root);
    const shaft = new T.Group();
    scene.add(shaft);
    shaft.position.y = -H;
    for (let i = 0; i < 10; i++)
        for (let j = 0; j < 9; j++) {
            const x = (j - 4) * 0.91 + (i % 2) * 0.455;
            if (Math.abs(x) < 3.65)
                k.box(shaft, k.stones[(i + j) % 4], x, 0.21 + i * 0.42, -3.47, 0.898, 0.412, 0.28, 0.012);
        }
    for (const s of [-1, 1]) {
        for (const z of [-3, 1.62]) {
            k.box(shaft, k.dark, s * 3.16, 2.05, z, 0.36, H, 0.36);
            for (const h of [0.2, 1, 3.51]) k.box(shaft, k.iron, s * 3.16, h, z, 0.42, 0.14, 0.42);
            k.rod(shaft, k.oak, [s * 3.12, 1.5, z], [s * 1.31, 4, z], 0.18, 0.18, 4);
        }
        k.box(shaft, k.dark, s * 3.14, 0.04, 0, 0.72, 0.3, 7.18);
        k.pipe(
            shaft,
            k.brass,
            [
                [s * 2.43, 4, -3.09],
                [s * 2.43, 1, -3.09],
                [s * 2, 0.55, -3.09],
                [s * 2, 0, -3.09],
            ],
            0.064,
        );
        k.sconce(shaft, s * 1.92, 2.22, -3.17);
    }
    for (const y of [0.07, 3.86]) k.box(shaft, k.dark, 0, y, -2.97, 7.2, 0.34, 0.47);
    k.batch(shaft);
    const actor = k.group(scene, 0, 0.78, 0),
        pivot = k.group(actor, 0, -0.78, 0);
    const debris = Array.from({ length: 46 }, (_, i) =>
        k.box(scene, k.boards[i % 6], 0, 0, 0, 0.024 + (i % 4) * 0.018, 0.039, 0.08 + (i % 5) * 0.065),
    );
    const dust = Array.from({ length: 26 }, (_, i) => k.bloom(scene, 0, 0, 0, 1.18, i % 2 ? 0xdec59f : 0x9db2ba, 0.2));
    const shadow = k.group(scene, 0, -2 * H + 0.014, 0);
    k.shade(shadow, 0, 0, 0, 2.3, 1.75);
    scene.background = new T.Color(0x09101a);
    scene.add(new T.HemisphereLight(0xc4dcff, 0xac8271, 1.36));
    const key = new T.DirectionalLight(0xffdfbb, 2.05);
    key.position.set(-4, 8, 5);
    scene.add(key);
    k.point(actor, -0.92, 1.92, 1.01, 3.7, 4.2, 0xffdbac);
    k.point(actor, 0.91, 1.18, -1.19, 5.8, 4.5, 0x84c6ff);
    k.point(scene, 2, 2.21, -2.63, 12, 6);
    k.point(scene, -2, -6, 0, 8, 6, 0x75bbf8);
    renderer.toneMapping = T.ACESFilmicToneMapping;
    let w = 0,
        h = 0;
    function resize() {
        if (w === window.innerWidth && h === window.innerHeight) return;
        w = window.innerWidth;
        h = window.innerHeight;
        const ratio = Math.min(1, 1600 / w);
        renderer.setSize(w * ratio, h * ratio, false);
    }
    resize();
    const pipeline = createManorRenderer(scene, camera, renderer);
    function draw(t: number) {
        resize();
        const fall = clamp((t - 0.205) / 0.51),
            impact = clamp((t - 0.715) / 0.285),
            swing = Math.sin(Math.PI * fall);
        const y = -2 * H * fall * fall;
        actor.position.y = y + 0.78 + 0.21 * Math.sin(impact * Math.PI * 3) * Math.exp(-impact * 5);
        actor.rotation.set(
            0.24 * swing,
            0.39 - 0.97 * fall,
            -0.23 * ease((t - 0.1) * 8) - 0.84 * swing + 0.23 * ease(impact * 2),
        );
        loose.children.forEach((plank, i) => {
            const p = clamp((t - 0.134 - Math.abs(i - 2) * 0.026) / 0.515);
            plank.position.y = -0.08 - 8.15 * p * p;
            plank.position.x = (i % 2 ? 1 : -1) * p * 1.17;
            plank.rotation.z = (i % 2 ? 1 : -1) * p * (1.2 + i * 0.45);
            plank.rotation.x = p * 3.2;
            plank.scale.setScalar(1 - ease((p - 0.65) / 0.35));
        });
        debris.forEach((o, i) => {
            const p = clamp((t - 0.175 - (i % 6) * 0.022) / 0.53),
                a = i * 2.4;
            o.visible = p > 0;
            o.position.set(
                Math.cos(a) * (0.41 + p * (1 + (i % 5) * 0.24)),
                0.05 - 8.39 * p * p,
                Math.sin(a) * (0.32 + p * 1.41),
            );
            o.rotation.set(a + p * 6, p * 4, a * p);
        });
        dust.forEach((o, i) => {
            const p = clamp((impact - (i % 5) * 0.024) * 1.25);
            o.position.set(
                Math.cos(i * 2.4) * (1 + 1.7 * p),
                -8.32 + p * (0.4 + (i % 4) * 0.24),
                Math.sin(i * 2.4) * (0.6 + p),
            );
            o.material.opacity = Math.sin(p * Math.PI) * 0.19;
        });
        shadow.scale.setScalar(ease(fall));
        // Frame the splitting boards, open the vertical section, then settle on the landing.
        const crack = ease(t / .19);
        const shaftView = ease((fall - .04) / .46);
        const settle = ease((t - .69) / .24);
        const angle = .89 - .32 * crack - .46 * shaftView + .62 * settle;
        const lead = .62 * Math.sin(Math.PI * ease((fall - .16) / .84));
        const focus = actor.position.y - lead + .085 * Math.sin(impact * 39) * Math.exp(-impact * 7);
        const height = Math.max(3.8 * h / w, 3.75 - 1.55 * crack + 1.83 * shaftView
            - 1.55 * settle + 1.4 * ease((impact - .55) / .45));
        camera.top = height;
        camera.bottom = -height;
        camera.right = (height * w) / h;
        camera.left = -camera.right;
        const yaw = .24 - .21 * shaftView + .14 * settle;
        camera.position.set(18 * Math.sin(yaw) * Math.cos(angle), focus + 18 * Math.sin(angle),
            18 * Math.cos(yaw) * Math.cos(angle));
        camera.lookAt(0, focus, 0);
        camera.updateProjectionMatrix();
        top.cutaway.visible = fall < .08;
        // Withdraw the upper floor before the sightline crosses the rim.
        // Loose boards are separate scene children and continue falling with the pawn.
        top.root.visible = fall < .34;
        shaft.visible = impact < 0.24;
        pipeline.render();
        const phase = t < 0.14 ? 'check' : t < 0.205 ? 'break' : fall < 1 ? 'fall' : 'land';
        if (canvas.dataset.phase !== phase) canvas.dataset.phase = phase;
    }
    return { pivot, draw, dispose: pipeline.dispose };
}

export function FallSection({ shot, play, finish }: { shot: FallShot; play: boolean; finish: () => void }) {
    const { t } = useTranslation('game-betrayal');
    const dialog = React.useRef<HTMLDialogElement>(null),
        canvas = React.useRef<HTMLCanvasElement>(null);
    const done = React.useRef(finish);
    React.useLayoutEffect(() => {
        done.current = finish;
    }, [finish]);
    const [prepared, setPrepared] = React.useState<FallShot>();
    const playing = React.useRef(false);
    React.useLayoutEffect(() => {
        playing.current = play && prepared === shot;
        if (!play) return;
        if (prepared === shot) return;
        const loadingTimeout = window.setTimeout(() => done.current(), 30000);
        return () => window.clearTimeout(loadingTimeout);
    }, [play, prepared, shot]);
    // Make the board inert before the first render, including shader warmup.
    React.useLayoutEffect(() => {
        if (!play) return;
        const el = dialog.current!;
        el.showModal();
        return () => el.close();
    }, [play, shot]);
    React.useEffect(() => {
        let stopped = false,
            frame = 0,
            renderer: T.WebGLRenderer | undefined,
            section: ReturnType<typeof createSection> | undefined;
        const scene = new T.Scene();
        async function start() {
            const asset = await loadManorModel(shot.model, () => stopped);
            const figure = asset.scene;
            if (stopped) {
                resources(figure).forEach((r) => r.dispose());
                return;
            }
            const node = canvas.current!;
            renderer = new T.WebGLRenderer({ canvas: node, antialias: true });
            section = createSection(node, shot, scene, renderer);
            const bounds = new T.Box3().setFromObject(figure),
                center = bounds.getCenter(new T.Vector3()),
                scale = 1.87 / (bounds.max.y - bounds.min.y);
            figure.traverse((o) => {
                if (o instanceof T.Mesh) lightMiniature(o.material);
            });
            const anchor = new T.Group();
            anchor.add(figure);
            anchor.position.set(-center.x, -bounds.min.y, -center.z);
            section.pivot.add(anchor);
            section.pivot.scale.setScalar(scale);
            section.draw(0);
            setPrepared(shot);
            let elapsed = 0,
                last = 0;
            const tick = (now: number) => {
                if (stopped) return;
                if (playing.current && !document.hidden) {
                    elapsed += last ? Math.min(50, now - last) : 0;
                    last = now;
                    try {
                        section!.draw(Math.min(1, elapsed / 4200));
                    } catch (error) {
                        console.warn(error);
                        done.current();
                        return;
                    }
                    if (elapsed >= 4200) {
                        done.current();
                        return;
                    }
                } else last = 0;
                frame = requestAnimationFrame(tick);
            };
            frame = requestAnimationFrame(tick);
        }
        void start().catch((error) => {
            if (!stopped) {
                console.warn('Fall section unavailable', error);
                done.current();
            }
        });
        return () => {
            stopped = true;
            cancelAnimationFrame(frame);
            section?.dispose();
            resources(scene).forEach((r) => r.dispose());
            renderer?.dispose();
        };
    }, [shot]);
    return (
        <dialog
            ref={dialog}
            aria-label={shot.source.name + ' → ' + shot.landing.name}
            onCancel={() => done.current()}
            className="manor-drop"
            style={{ margin: 0, padding: 0, border: 0, maxWidth: '100vw', maxHeight: '100vh', background: '#09101a' }}
        >
            <button type="button" className="manor-skip-fall" onClick={() => done.current()}>{t("study.skipFall")}</button>
            {prepared !== shot && <div role="status" style={{
                position: 'absolute', inset: '42% 0 auto', textAlign: 'center',
                color: '#ecd3a5', fontSize: 'clamp(18px, 3vw, 36px)', letterSpacing: '0.17em',
            }}>{shot.source.name}</div>}
            <canvas
                ref={canvas}
                data-testid="betrayal-fall-section"
                style={{ display: 'block', width: '100vw', height: '100vh' }}
            />
            <div
                style={{
                    position: 'absolute',
                    bottom: '5%',
                    left: '6%',
                    fontSize: 'clamp(14px,1.4vw,28px)',
                    color: '#f9e8c8',
                    letterSpacing: 3,
                    textShadow: '0 2px 5px black',
                }}
            >
                {shot.source.name}{'\u3000↓\u3000'}{shot.landing.name}
            </div>
        </dialog>
    );
}
