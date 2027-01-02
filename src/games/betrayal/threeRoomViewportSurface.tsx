import { PublicTraitor, SideMark } from './publicSide';
import { resolveRoomCenterPoint, ROOM_TILE_SIZE } from './roomMapModel';
import { landings, type ManorView } from './manor/layout';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { SRGBColorSpace, Vector2, WebGLRenderer } from 'three';
import { scenarioArt } from "./scenarioArt";
import { OptimizedImage } from '../../components/common/media/OptimizedImage';
import { buildPossessionAtlasImageStyle, resolvePossessionAtlasVisual } from './possessionAtlas';
import { BetrayalPixiRoomViewport } from './pixiRoomViewportSurface';
import { createBetrayalRoomCamera } from './threeRoomCamera';
import { PreparedStage } from './manor/preparedStage';
import { createBetrayalThreeScene, type GirlMarkerTransfer, type SceneCombatMotion, type SceneFigureAsset, type SceneMarker, type ScenePath } from './threeRoomScene';
import type { SceneHighlight } from './threeRoomOutline';
import './threeRoomInteraction.css';

type Props = React.ComponentPropsWithoutRef<typeof BetrayalPixiRoomViewport> & {
    manor: ManorView;
    previewSlot?: string;
    rollDuel?: { id: string; sourceId: string; targetId: string };
    checkRoom?: string;
    discoveryShot?: boolean;
    rollShot?: boolean;
    figures: ReadonlyMap<string, SceneFigureAsset>;
    paths: readonly ScenePath[];
    markers: readonly SceneMarker[];
    girlTransfer?: GirlMarkerTransfer;
    combatMotion?: SceneCombatMotion;
    combatRevision?: number;
    hauntFocusRoomId?: string;
    interactionBlocked: boolean;
    onPresentationReadyChange?: (ready: boolean) => void;
};

export const BetrayalRoomViewport = React.forwardRef<HTMLDivElement, Props>((props, forwardedRef) => {
    const { manor, rollDuel, checkRoom, previewSlot, discoveryShot, rollShot, figures, paths, markers, girlTransfer, combatMotion, combatRevision, hauntFocusRoomId, interactionBlocked, onPresentationReadyChange, ...shared } = props;
    const { t } = useTranslation('game-betrayal');
    const {
        sprites, lightingRooms, width, height, initialZoom, fitInsets, focusPoint, focusKey,
        focusTarget, focusMode, manualCameraOwned, onZoomChange, onManualCameraInteraction,
        onMotionComplete, onMotionPhase, children, ariaLabel,
    } = shared;
    const traitorId = React.useContext(PublicTraitor);
    const pennant = React.useRef<HTMLDivElement>(null);
    const [fallback, setFallback] = React.useState(() => typeof WebGL2RenderingContext === 'undefined');
    const [ready, setReady] = React.useState(false);
    const [figureError, setFigureError] = React.useState(false);
    const [figureRetry, setFigureRetry] = React.useState(0);
    const [cardError, setCardError] = React.useState(false);
    const [readyCardId, setReadyCardId] = React.useState<string>();
    const previousCombatRevision = React.useRef(combatRevision);
    React.useLayoutEffect(() => {
        if (previousCombatRevision.current !== combatRevision) {
            previousCombatRevision.current = combatRevision;
            setCardError(false);
        }
    }, [combatRevision]);
    React.useLayoutEffect(() => {
        onPresentationReadyChange?.(ready || fallback);
    }, [onPresentationReadyChange, ready, fallback]);
    React.useLayoutEffect(() => () => {
        onPresentationReadyChange?.(false);
    }, [onPresentationReadyChange]);
    React.useLayoutEffect(() => {
        if (fallback && girlTransfer) girlTransfer.onComplete(girlTransfer.id);
    }, [fallback, girlTransfer]);
    const hostRef = React.useRef<HTMLDivElement>(null);
    const slot = React.useContext(PreparedStage);
    const hintRef = React.useRef<HTMLSpanElement>(null);
    const overlayRef = React.useRef<HTMLDivElement>(null);
    const rendererOwner = React.useRef<{
        scene: ReturnType<typeof createBetrayalThreeScene>;
        camera: ReturnType<typeof createBetrayalRoomCamera>;
    } | null>(null);
    const callbacks = React.useRef({ onZoomChange, onManualCameraInteraction });
    const interactionBlockedRef = React.useRef(interactionBlocked);
    // Keep the renderer ticking while the pawn, door or combat target is in transit.
    const inputLocked = interactionBlocked || !!combatMotion || sprites.some(sprite => !!sprite.motion);
    React.useLayoutEffect(() => { interactionBlockedRef.current = inputLocked; }, [inputLocked]);
    React.useLayoutEffect(() => {
        callbacks.current = { onZoomChange, onManualCameraInteraction };
    }, [onZoomChange, onManualCameraInteraction]);
    const consumedFocus = React.useRef<{ key?: number } | null>(null);
    const setHost = React.useCallback((host: HTMLDivElement | null) => {
        hostRef.current = host;
        if (typeof forwardedRef === 'function') forwardedRef(host);
        else if (forwardedRef) forwardedRef.current = host;
    }, [forwardedRef]);

    // Wait for a committed host before allocating a GPU context and painting
    // all room textures. A discarded mount must not build a second manor.
    const [hostMounted, setHostMounted] = React.useState(false);
    React.useEffect(() => { setHostMounted(true); }, []);
    React.useLayoutEffect(() => {
        const host = hostRef.current;
        const overlay = overlayRef.current;
        if (!hostMounted || fallback || !host || !overlay) return;
        const stage = slot?.current ?? undefined;
        if (slot) slot.current = null;
        let renderer: WebGLRenderer;
        try {
            renderer = stage?.renderer ?? new WebGLRenderer({ antialias: true, alpha: true });
        } catch (error) {
            console.warn('Betrayal 3D renderer unavailable', error);
            setFallback(true);
            return;
        }
        const canvas = renderer.domElement;
        canvas.dataset.testid = 'betrayal-three-map-canvas';
        canvas.className = 'pointer-events-none absolute inset-0 h-full w-full';
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', ariaLabel);
        canvas.style.visibility = 'hidden';
        host.insertBefore(canvas, hintRef.current);
        renderer.outputColorSpace = SRGBColorSpace;
        const onContextLost = () => {
            console.warn('Betrayal 3D context lost');
            scene.completePendingGirlTransfer();
            setFallback(true);
        };
        canvas.addEventListener('webglcontextlost', onContextLost);
        let displayWidth = 0;
        let displayHeight = 0;
        let displayRatio = 0;
        let diagnosticsFrame = 0;
        let pickSequence = 0;
        const controls = new Map<string, HTMLButtonElement>();
        const sceneHighlights = new Map<string, SceneHighlight>();
        const publishHitPoints = () => {
            if (diagnosticsFrame) return;
            diagnosticsFrame = requestAnimationFrame(() => {
                diagnosticsFrame = 0;
                const hostBounds = host.getBoundingClientRect();
                const writeScreenBounds = (element: HTMLElement, bounds?: ReturnType<typeof scene.getFigureScreenBounds>) => {
                    if (!bounds) {
                        delete element.dataset.tutorialScreenBounds;
                        delete element.dataset.screenFeedbackAnchorY;
                        return;
                    }
                    if (element.dataset.sceneFigureId) {
                        element.dataset.screenFeedbackAnchorY = (hostBounds.top + bounds.headY * hostBounds.height).toFixed(1);
                    }
                    element.dataset.tutorialScreenBounds = [
                        hostBounds.left + bounds.min.x * hostBounds.width,
                        hostBounds.top + bounds.min.y * hostBounds.height,
                        hostBounds.left + bounds.max.x * hostBounds.width,
                        hostBounds.top + bounds.max.y * hostBounds.height,
                    ].map(value => value.toFixed(1)).join(',');
                };
                for (const marker of host.querySelectorAll<HTMLElement>('[data-scene-marker-visual]')) {
                    const bounds = scene.getMarkerScreenBounds(marker.dataset.sceneMarkerVisual!);
                    marker.toggleAttribute('data-three-marker-ready', Boolean(bounds));
                    writeScreenBounds(marker, bounds);
                }
                for (const [id, button] of controls) {
                    if (button.dataset.sceneRoomId && (button.dataset.sceneDoor || (button.dataset.sceneHighlight && button.dataset.sceneHighlight !== 'passive'))
                        && import.meta.env.VITE_E2E_LOCAL_ASSETS_ONLY === 'true') {
                        const point = scene.getRoomHitPoint(id);
                        if (point) button.dataset.threeHitPoint = JSON.stringify([(point.x + 1) / 2, (1 - point.y) / 2]);
                        else delete button.dataset.threeHitPoint;
                    }
                    if (button.dataset.sceneRoomId && !button.dataset.sceneDoor
                        && (!button.dataset.sceneHighlight || button.dataset.sceneHighlight === 'passive')) {
                        delete button.dataset.threeHitPoint;
                    }
                    if (!button.dataset.sceneFigureId) continue;
                    writeScreenBounds(button, scene.getFigureScreenBounds(id));
                    if (import.meta.env.VITE_E2E_LOCAL_ASSETS_ONLY !== 'true') continue;
                    const point = scene.getFigureHitPoint(id);
                    if (point) button.dataset.threeHitPoint = JSON.stringify([(point.x + 1) / 2, (1 - point.y) / 2]);
                    else delete button.dataset.threeHitPoint;
                }
            });
        };
        let hintTimer: number | undefined;
        let hintKey = "";
        const cursor = new Vector2();
        const clearHint = () => {
            window.clearTimeout(hintTimer);
            hintKey = "";
            scene.setTooltipRoom?.();
            if (hintRef.current) hintRef.current.hidden = true;
        };
        const showHint = (text: string, point: Vector2, roomId?: string) => {
            const hint = hintRef.current;
            const key = roomId + "\n" + text;
            cursor.copy(point);
            if (!hint || key === hintKey) return;
            clearHint();
            hintKey = key;
            hint.textContent = text;
            hintTimer = window.setTimeout(() => {
                if (interactionBlockedRef.current) return;
                scene.setTooltipRoom?.(roomId);
                hint.hidden = false;
                const w = host.clientWidth, h = host.clientHeight;
                const box = roomId ? scene.getRoomBounds?.(roomId) : undefined;
                const x = (1 + cursor.x)*w/2, y = (1 - cursor.y)*h/2;
                const left = box ? box.min.x*w : x;
                const right = box ? box.max.x*w : x;
                const tx = left + right > w ? left-hint.offsetWidth-14 : right+14;
                const ty = box ? (box.min.y+box.max.y)*h/2-hint.offsetHeight/2 : y-hint.offsetHeight-14;
                hint.style.left = Math.max(8,Math.min(w-hint.offsetWidth-8,tx))+"px";
                hint.style.top = Math.max(8,Math.min(h-hint.offsetHeight-8,ty))+"px";
            }, 300);
        };
        const refreshTargets = () => {
            clearHint();
            controls.clear();
            sceneHighlights.clear();
            const exits = new Set<string>();
            const renderedFigures: Record<string, SceneHighlight> = {};
            const renderedRooms: Record<string, SceneHighlight> = {};
            for (const button of host.querySelectorAll<HTMLButtonElement>('button[data-scene-figure-id], button[data-scene-room-id], button[data-scene-marker-id]')) {
                const { sceneFigureId, sceneRoomId } = button.dataset;
                const id = sceneFigureId ?? sceneRoomId ?? button.dataset.sceneMarkerId!;
                if (sceneFigureId) button.toggleAttribute('data-three-model', scene.hasFigure(id));
                if (button.disabled || button.hasAttribute('data-visual-transition-anchor-hidden')) continue;
                controls.set(id, button);
                if (button.tabIndex < 0) continue;
                const state = (sceneRoomId ? button.dataset.sceneHighlight
                    : button.querySelector<HTMLElement>('[data-scene-highlight]')?.dataset.sceneHighlight) as SceneHighlight | undefined;
                if (!state) continue;
                sceneHighlights.set(id, state);
                if (button.dataset.sceneDoor) exits.add(id);
                if (sceneRoomId) renderedRooms[id] = state;
                else if (scene.hasFigure(id)) renderedFigures[id] = state;
            }
            scene.setHighlights(new Map(sceneHighlights), exits);
            host.dataset.mapFigureHighlights = JSON.stringify(renderedFigures);
            host.dataset.mapRoomHighlights = JSON.stringify(renderedRooms);
            publishHitPoints();
        };
        const canPickFrom = (target: EventTarget | null | undefined) => {
            if (interactionBlockedRef.current) return false;
            const control = target instanceof Element ? target.closest('button, [role="button"], a') : null;
            return !control || control.hasAttribute('data-scene-room-id') || control.hasAttribute('data-three-model') ||
                control.hasAttribute('data-scene-room-inspect') ||
                Boolean(control.querySelector('[data-three-marker-ready]'));
        };
        const pickControl = (point: Vector2) => {
            const id = scene.pickObject(point);
            const button = id && controls.get(id);
            if (!button || getComputedStyle(button).visibility !== 'visible') return undefined;
            if (!button.hasAttribute('data-scene-action-blocked') && button.tabIndex >= 0) return { id, button };
            // A passive or tutorial-blocked figure inside an actionable room does not steal the room action.
            const roomId = scene.pickObject(point, 'room');
            const room = button.closest('[data-scene-room-shell]')?.querySelector<HTMLButtonElement>('button[data-scene-room-id]');
            if (roomId && room?.dataset.sceneRoomId === roomId && room.dataset.sceneHighlight &&
                room.dataset.sceneHighlight !== 'passive' && !room.hasAttribute('data-scene-action-blocked')) return { id: roomId, button: room };
            return undefined;
        };
        const roomPreviewButton = (id: string) => controls.get(id)?.closest('[data-scene-room-shell]')
            ?.querySelector<HTMLButtonElement>('[data-scene-room-inspect]');
        const publishPick = (id: string, kind: 'activate' | 'inspect') => {
            if (import.meta.env.VITE_E2E_LOCAL_ASSETS_ONLY !== 'true') return;
            host.dataset.lastScenePick = id;
            host.dataset.lastSceneInput = kind;
            host.dataset.scenePickSequence = String(++pickSequence);
        };
        const camera = createBetrayalRoomCamera(host, overlay, {
            initialZoom: () => initialZoom?.(),
            onZoomChange: zoom => callbacks.current.onZoomChange?.(zoom),
            onManualInteraction: () => callbacks.current.onManualCameraInteraction?.(),
            onChange: (width, height) => {
                clearHint();
                const ratio = Math.min(1.6, (window.devicePixelRatio || 1) * host.getBoundingClientRect().width / width);
                if (width !== displayWidth || height !== displayHeight || ratio !== displayRatio) {
                    displayWidth = width;
                    displayHeight = height;
                    displayRatio = ratio;
                    renderer.setPixelRatio(ratio);
                    renderer.setSize(width, height, false);
                }
                scene.renderSoon();
                publishHitPoints();
            },
            onTapObject: (point, target) => {
                clearHint();
                if (interactionBlockedRef.current) return true;
                const preview = target instanceof Element && target.closest<HTMLButtonElement>('[data-scene-room-inspect]');
                if (preview) {
                    const room = canPickFrom(target) && scene.pickObject(point, 'room');
                    if (room && room === preview.dataset.sceneRoomInspect && !preview.disabled) {
                        publishPick(room, 'inspect');
                        preview.click();
                    }
                    return true;
                }
                if (!canPickFrom(target)) return false;
                const hit = pickControl(point);
                if (!hit) return target instanceof Element && Boolean(target.closest('[data-scene-room-id], [data-three-model]'));
                publishPick(hit.id, 'activate');
                hit.button.click();
                return true;
            },
            onHoverObject: (point, target) => {
                const allowed = point && canPickFrom(target);
                const hit = allowed ? pickControl(point) : undefined;
                const roomId = allowed ? scene.pickMarkRoom?.(point) ?? scene.pickObject(point, 'room') : undefined;
                const room = roomId && host.querySelector<HTMLElement>(`[data-scene-room-id="${CSS.escape(roomId)}"]`);
                const label = room && room.dataset.roomTooltip || hit?.button.dataset.sceneHint;
                if (point && label) showHint(label, point, roomId);
                else clearHint();
                scene.setHovered(hit?.id);
                host.style.cursor = hit ? 'pointer' : '';
            },
            onInspectObject: (point, target) => {
                if (!canPickFrom(target)) return false;
                const id = scene.pickObject(point);
                const control = id && controls.get(id);
                if (!id || !control || getComputedStyle(control).visibility !== 'visible') return false;
                if (control.hasAttribute('data-scene-room-id')) {
                    const preview = roomPreviewButton(id);
                    if (!preview || preview.disabled) return false;
                    publishPick(id, 'inspect');
                    preview.click();
                } else {
                    if (!control.hasAttribute('data-scene-inspect')) return false;
                    publishPick(id, 'inspect');
                    control.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
                }
                return true;
            },
        }, stage?.camera);
        const scene = createBetrayalThreeScene(renderer, camera.camera, (status, models) => {
            host.dataset.mapResourceStatus = status;
            host.dataset.visibleExplorerModels = String(models.explorers);
            host.dataset.visibleMonsterModels = String(models.monsters);
            host.dataset.detailedFigureModels = String(models.detail);
            host.dataset.renderedFigureTriangles = String(models.triangles);
            if (status === 'ready') refreshTargets();
            if (status === 'ready') { canvas.style.visibility = 'visible'; setReady(true); }
            if (status === 'error') {
                scene.completePendingGirlTransfer();
                setFallback(true);
            }
        }, import.meta.env.VITE_E2E_LOCAL_ASSETS_ONLY === 'true' ? publishHitPoints : undefined, () => { setFigureError(true); refreshTargets(); }, stage, () => {
            const flag = pennant.current;
            if (!flag) return;
            const bounds = scene.getFigureScreenBounds(flag.dataset.figure!);
            flag.hidden = !bounds;
            if (!bounds) return;
            flag.style.left = ((bounds.min.x + bounds.max.x) * 50) + '%';
            flag.style.top = (bounds.headY * 100) + '%';
        });
        const observer = new MutationObserver(refreshTargets);
        observer.observe(overlay, { subtree: true, childList: true, attributes: true,
            attributeFilter: ['data-scene-door', 'data-scene-highlight', 'data-scene-figure-id', 'data-scene-room-id', 'data-visual-transition-anchor-hidden', 'tabindex', 'disabled'] });
        const highlightFocusedControl = (event: FocusEvent) => {
            if (!(event.target instanceof HTMLButtonElement)) return;
            scene.setHovered(event.target.dataset.sceneFigureId ?? event.target.dataset.sceneRoomId);
        };
        const clearFocus = () => scene.setHovered(undefined);
        overlay.addEventListener('focusin', highlightFocusedControl);
        overlay.addEventListener('focusout', clearFocus);
        refreshTargets();
        rendererOwner.current = { camera, scene };
        return () => {
            clearHint();
            rendererOwner.current = null;
            observer.disconnect();
            cancelAnimationFrame(diagnosticsFrame);
            overlay.removeEventListener('focusin', highlightFocusedControl);
            overlay.removeEventListener('focusout', clearFocus);
            canvas.removeEventListener('webglcontextlost', onContextLost);
            camera.dispose();
            scene.dispose();
            renderer.dispose();
            canvas.remove();
        };
    }, [hostMounted, fallback, initialZoom, figureRetry]);

    React.useLayoutEffect(() => {
        const host = hostRef.current;
        const owner = rendererOwner.current;
        if (!host || !owner) return;
        const resize = () => owner.camera.useBounds(width, height, fitInsets);
        resize();
        if (typeof ResizeObserver === 'undefined') return;
        const observer = new ResizeObserver(resize);
        observer.observe(host);
        window.addEventListener('resize', resize);
        return () => {
            observer.disconnect();
            window.removeEventListener('resize', resize);
        };
    }, [hostMounted, width, height, fitInsets, fallback, initialZoom, figureRetry]);

    React.useLayoutEffect(() => {
        const discoveredRoomIds = new Set(lightingRooms?.map(room => room.id));
        const half = ROOM_TILE_SIZE / 2;
        rendererOwner.current?.camera.setFootprint?.(manor.rooms.flatMap(room => {
            if (room.floor !== manor.floor || !discoveredRoomIds.has(room.id)) return [];
            const {x,y} = resolveRoomCenterPoint(room, manor.layout);
            return [-half,half].flatMap(dx => [-half,half].map(dy => ({x:x+dx,y:y+dy})));
        }));
        rendererOwner.current?.scene.update({
            manor, sprites, figures, paths, markers, girlTransfer, combatMotion, combatRevision, hauntFocusRoomId, interactionBlocked,
            discoveredRoomIds,
            onMotionComplete, onMotionPhase,
        });
    }, [hostMounted, initialZoom, manor, sprites, figures, paths, markers, girlTransfer, combatMotion, combatRevision, hauntFocusRoomId, interactionBlocked, lightingRooms, onMotionComplete, onMotionPhase, fallback, figureRetry]);

    const lastRide = React.useRef<string | undefined>(undefined);
    const previousFloor = React.useRef<string | undefined>(undefined);
    React.useLayoutEffect(() => {
        const camera = rendererOwner.current?.camera;
        if (!camera) return;
        const trip = manor.trip;
        if (!trip) lastRide.current = undefined;
        if (trip && lastRide.current !== trip.id && !interactionBlocked) {
            const destination = manor.rooms.find(room => room.floor === manor.floor && room.id === trip.roomId);
            if (destination) {
                lastRide.current = trip.id;
                previousFloor.current = manor.floor;
                camera.focus(resolveRoomCenterPoint(destination, manor.layout), true);
                return;
            }
        }
        if (previousFloor.current === manor.floor) return;
        const origin = manor.rooms.find(room => room.id === landings[manor.floor]);
        if (!origin) return;
        const point = resolveRoomCenterPoint(origin, manor.layout);
        if (manor.floor !== 'basement') point.x += ROOM_TILE_SIZE;
        if (previousFloor.current || manor.floor !== 'ground') camera.focus(point, true);
        previousFloor.current = manor.floor;
    }, [hostMounted, manor, fallback, figureRetry, interactionBlocked]);

    const followed = React.useRef<string | undefined>(undefined);
    React.useLayoutEffect(() => {
        const camera = rendererOwner.current?.camera;
        if (!ready || !camera || manualCameraOwned || manor.watchedFigure || interactionBlocked || !manor.originId || manor.trip || manor.stairs.size) return;
        const room = manor.rooms.find(r => r.id === manor.originId && r.floor === manor.floor);
        const key = manor.floor + '/' + manor.originId;
        if (!room || followed.current === key) return;
        followed.current = key;
        camera.follow?.(resolveRoomCenterPoint(room, manor.layout), manor.reduced);
    }, [ready, manor, interactionBlocked, manualCameraOwned]);

    const lastDuel = React.useRef<import('./manor/shotTrack').ManorShot | undefined>(undefined);
    React.useLayoutEffect(() => {
        const camera = rendererOwner.current?.camera;
        if (!ready || !camera?.present) return;
        const roomCenter = (id?: string) => {
            const room = manor.rooms.find(r => r.id === id && r.floor === manor.floor);
            return room && resolveRoomCenterPoint(room, manor.layout);
        };
        const figureCenter = (id: string) => {
            const s = sprites.find(sprite => sprite.id === id);
            return s && { x: s.x + s.width / 2, y: s.y + s.height / 2 };
        };
        const scope = manor.floor + '/' + combatRevision + '/';
        const clear = manor.reduced || !!manor.trip || manor.stairs.size > 0;
        if (clear || !rollShot || !lastDuel.current?.key.startsWith(scope)) lastDuel.current = undefined;
        if (clear) return camera.present();
        const duel = combatMotion?.kind === 'attack' ? combatMotion : rollDuel;
        if (duel) {
            const subject = figureCenter(duel.sourceId);
            const other = figureCenter(duel.targetId);
            if (subject && other) {
                lastDuel.current = { kind: 'duel', key: scope + 'attack/' + duel.sourceId + '/' + duel.targetId, subject, other };
            }
        }
        if (lastDuel.current) return camera.present(lastDuel.current);
        const entrance = roomCenter(manor.originId);
        const preview = roomCenter(previewSlot);
        if (preview && entrance) return camera.present({
            kind: 'threshold', key: scope + 'preview/' + previewSlot, subject: entrance, other: preview,
        });
        const loot = manor.originId;
        const subject = roomCenter(loot);
        if (discoveryShot && subject) return camera.present({
            kind: 'discovery', key: scope + 'loot/' + loot, subject,
        });
        const check = roomCenter(checkRoom) ?? entrance;
        if (rollShot && check) return camera.present({
            kind: 'check', key: scope + 'roll/' + (checkRoom ?? manor.originId), subject: check,
        });
        const actor = manor.watchedFigure;
        const pawn = actor && figureCenter(actor);
        if (actor && pawn && !manualCameraOwned && !combatMotion) return camera.present({
            kind: 'follow', key: scope + actor + '/' + manor.originId, subject: pawn,
        });
        camera.present();
    }, [ready, manor, manualCameraOwned, sprites, rollDuel, checkRoom, previewSlot, discoveryShot, rollShot, combatMotion, combatRevision, fallback, figureRetry]);

    const flightRef = React.useRef<HTMLDivElement>(null);
    const cardVisual = React.useMemo(() => combatMotion?.kind === 'steal' && combatMotion.itemId !== 'mummy-girl-token'
        ? resolvePossessionAtlasVisual({ id: combatMotion.itemId ?? '', name: '', kind: 'item' }) : null, [combatMotion]);
    const cardReady = Boolean(combatMotion && readyCardId === combatMotion.id);
    React.useEffect(() => {
        if (!combatMotion || combatMotion.kind !== 'steal' || combatMotion.itemId === 'mummy-girl-token') return;
        if (!fallback && cardReady) return;
        const timer = window.setTimeout(() => {
            setCardError(true);
            combatMotion.onPresentationComplete?.(combatMotion.id);
        }, fallback ? 0 : 25000);
        return () => window.clearTimeout(timer);
    }, [combatMotion, cardReady, fallback]);
    React.useLayoutEffect(() => {
        if (fallback || !combatMotion || combatMotion.kind !== 'steal' || combatMotion.itemId === 'mummy-girl-token' || !ready) return;
        if (!cardVisual) { setCardError(true); combatMotion.onPresentationComplete?.(combatMotion.id); return; }
        if (!cardReady) return;
        const scene = rendererOwner.current?.scene;
        const host = hostRef.current;
        const element = flightRef.current;
        const source = scene?.getFigureScreenBounds(combatMotion.sourceId);
        const target = scene?.getFigureScreenBounds(combatMotion.targetId);
        if (!host || !element || !source || !target) { setCardError(true); combatMotion.onPresentationComplete?.(combatMotion.id); return; }
        setCardError(false);
        const box = host.getBoundingClientRect();
        const point = (bounds: typeof source) => ({ x: (bounds.min.x + bounds.max.x) * box.width / 2, y: bounds.headY * box.height });
        const a = point(source), b = point(target);
        const transform = (x: number, y: number, scale: number) => `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${scale})`;
        const animation = element.animate([
            { transform: transform(a.x, a.y, .45), opacity: 0 },
            { transform: transform(a.x, a.y - 35, 1), opacity: 1, offset: .22 },
            { transform: transform((a.x + b.x) / 2, Math.min(a.y, b.y) - 75, 1), opacity: 1, offset: .58 },
            { transform: transform(b.x, b.y, .35), opacity: 0 },
        ], { duration: Math.max(1, combatMotion.durationMs), easing: 'ease-in-out', fill: 'both' });
        animation.onfinish = () => combatMotion.onPresentationComplete?.(combatMotion.id);
        return () => animation.cancel();
    }, [combatMotion, combatRevision, cardVisual, cardReady, ready, fallback]);

    React.useLayoutEffect(() => {
        const camera = rendererOwner.current?.camera;
        if (!ready || !camera || !focusPoint || (consumedFocus.current && consumedFocus.current.key === focusKey)) return;
        consumedFocus.current = { key: focusKey };
        if (focusMode !== 'explicit' && manualCameraOwned) return;
        camera.focus(focusPoint, focusMode === 'explicit', !manor.reduced);
    }, [ready, focusKey, focusPoint, focusMode, manualCameraOwned, manor.reduced]);

    if (fallback) return <div className="relative h-full min-h-0 w-full">
        <BetrayalPixiRoomViewport key={manor.floor} ref={forwardedRef} {...shared} />
        {cardError && <div role="alert" data-testid="betrayal-combat-model-error" className="absolute inset-x-0 top-[24%] z-50 mx-auto flex w-fit max-w-[calc(100%-32px)] items-center gap-3 rounded border border-amber-500 bg-black/90 px-4 py-2 text-sm text-amber-100">
            {t('combatModelError.message')}
            <button type="button" className="rounded border border-amber-400 px-2 py-1" onClick={() => setCardError(false)}>{t('combatModelError.close')}</button>
        </div>}
    </div>;

    return <div ref={setHost}
        data-testid="betrayal-room-grid"
        data-combat-motion={combatMotion?.kind}
        data-map-renderer="three"
        data-map-outline-renderer="mesh-depth-shader"
        data-map-resource-status="loading"
        data-room-focus-pan-target={focusTarget ?? undefined}
        className="relative h-full min-h-0 w-full overflow-hidden"
        style={{ touchAction: 'none', userSelect: 'none' }}
    >
        {!ready && !figureError && <div className="manor-arrival" role="status"
            style={{backgroundImage: `linear-gradient(#05131b70,#030b11c9),url("${scenarioArt()}")`}}>
            <span>{t("common:loading")}</span>
        </div>}
        <span hidden ref={hintRef} aria-hidden="true" data-testid="betrayal-scene-hint"
            className="pointer-events-none absolute z-40 w-max max-w-[290px] whitespace-pre-line border-l-2 border-[#d8b271] bg-[#071316f2] px-4 py-2 text-[15px] leading-6 text-[#eee4cc] shadow-lg first-line:text-[18px] first-line:font-bold first-line:text-[#ffe6ae]" />
        <div ref={overlayRef} data-testid="betrayal-room-canvas" inert={!ready} aria-hidden={!ready}
            className="pointer-events-none absolute left-0 top-0"
            style={{ width, height, transformOrigin: '0 0', visibility: ready ? 'visible' : 'hidden' }}
        >{children}</div>
        {traitorId && !manor.neighbours.has('player:' + traitorId) &&
          sprites.some(sprite => sprite.id === 'player:' + traitorId) &&
          <div key={traitorId} ref={pennant} hidden className="manor-pennant"
            data-figure={'player:' + traitorId} data-testid="betrayal-traitor-flag">
            <SideMark playerId={traitorId} />
        </div>}
        {figureError && <div role="alert" className="absolute left-3 bottom-20 z-50 flex items-center gap-3 rounded border border-amber-500 bg-black/90 px-4 py-2 text-sm text-amber-100">
            {t('figureLoadError.message')}
            <button type="button" className="rounded border border-amber-400 px-2 py-1" onClick={() => { setFigureError(false); setReady(false); setFigureRetry(value => value + 1); }}>{t('figureLoadError.retry')}</button>
        </div>}
        {cardVisual && <div ref={flightRef} data-testid="betrayal-steal-card-flight" className="pointer-events-none absolute left-0 top-0 z-30 h-[196px] w-[104px] overflow-hidden rounded shadow-lg" style={{ opacity: 0 }}>
            <OptimizedImage key={combatMotion?.id} src={cardVisual.image} alt="" data-asset-src={cardVisual.image} draggable={false} onReady={() => setReadyCardId(combatMotion?.id)} onError={() => { setCardError(true); if (combatMotion) combatMotion.onPresentationComplete?.(combatMotion.id); }} className="absolute left-0 top-0 max-w-none" style={buildPossessionAtlasImageStyle(cardVisual)} />
        </div>}
        {cardError && <div role="alert" data-testid="betrayal-combat-model-error" className="absolute inset-x-0 top-[24%] z-50 mx-auto flex w-fit max-w-[calc(100%-32px)] items-center gap-3 rounded border border-amber-500 bg-black/90 px-4 py-2 text-sm text-amber-100">
            {t('combatModelError.message')}
            <button type="button" className="rounded border border-amber-400 px-2 py-1" onClick={() => setCardError(false)}>{t('combatModelError.close')}</button>
        </div>}
        <div data-betrayal-screen-feedback="" className="pointer-events-none absolute inset-0 z-20" />
    </div>;
});
BetrayalRoomViewport.displayName = 'BetrayalRoomViewport';
