import { createContext, useEffect, useRef } from 'react';
import * as T from 'three';
import type { BetrayalRoomNode } from '../game';
import { resolveRoomCanvasLayout } from '../roomMapModel';
import { createManor } from './scene';
import { createManorRenderer } from './studio';
import { createImpact } from './impact';
import { preparedRoomProbe, warmRoomProbe } from './roomProbe';

function createStage(renderer: T.WebGLRenderer) {
    const scene = new T.Scene();
    const camera = new T.OrthographicCamera(-2200, 2200, 1650, -1650, .1, 8000);
    const impact = createImpact(scene);
    impact.hide();
    const manor = createManor(scene, renderer);
    const lighting = createManorRenderer(scene, camera, renderer, preparedRoomProbe());
    return { renderer, scene, camera, manor, lighting, impact };
}
export type Stage = ReturnType<typeof createStage>;
export const PreparedStage = createContext<{ current: Stage | null } | null>(null);

function release(stage: Stage) {
    stage.impact.dispose();
    stage.lighting.dispose();
    stage.manor.dispose();
    stage.renderer.dispose();
    stage.renderer.forceContextLoss();
}

// Only the static house exists during selection. The viewport takes ownership once,
// then loads the selected miniatures while the prologue plays.
export function usePreparedStage(selecting: boolean, rooms: BetrayalRoomNode[]) {
    const slot = useRef<Stage | null>(null);
    const initial = useRef(rooms);
    useEffect(() => () => {
        if (slot.current) release(slot.current);
        slot.current = null;
    }, []);
    useEffect(() => {
        if (!selecting || typeof WebGL2RenderingContext === 'undefined' || slot.current) return;
        let cancelled = false;
        let timer: number;
        const schedule = (job: () => void) => {
            timer = window.setTimeout(() => {
                if (cancelled) return;
                try { job(); } catch (error) {
                    console.warn('Betrayal stage preparation failed', error);
                    if (slot.current) release(slot.current);
                    slot.current = null;
                }
            }, 100);
        };
        const prepare = () => schedule(() => {
            const renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
            renderer.setSize(128, 96, false);
            let stage: Stage;
            try { stage = createStage(renderer); }
            catch (error) { renderer.dispose(); renderer.forceContextLoss(); throw error; }
            slot.current = stage;
            schedule(() => {
                const { manor, camera } = stage;
                const rooms = initial.current;
                const layout = resolveRoomCanvasLayout(rooms);
                manor.update({ rooms, layout, floor: 'ground', preparing: true, passengers: [],
                    neighbours: new Map(), stairs: new Map(), reduced: true });
                camera.position.set(600, 900, 1000);
                camera.lookAt(600, 0, 400);
                camera.updateMatrixWorld();
                manor.prepare(camera, performance.now(), true);
                manor.syncShadows();
                void stage.lighting.compile().then(() => {
                    if (!cancelled) schedule(() => stage.lighting.render());
                }).catch(error => console.warn('Betrayal program preparation failed', error));
            });
        });
        const stop = warmRoomProbe(prepare);
        if (!stop) prepare();
        return () => { cancelled = true; stop?.(); clearTimeout(timer); };
    }, [selecting]);
    return slot;
}
