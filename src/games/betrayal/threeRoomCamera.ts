import { MathUtils, OrthographicCamera, Vector2, Vector3 } from 'three';
import type { ZoomPanViewportFitInsets } from '../../components/game/framework/ZoomPanViewport';
import type { MapScenePoint } from '../../engine/mapRenderer/types';

import { createShotTrack, type ManorShot } from './manor/shotTrack';

const MIN_ZOOM = .55;
const MAX_ZOOM = 2.4;
const DRAG_THRESHOLD = 6;
const INSPECT_HOLD_MS = 480;
const INITIAL_BEARING = .24;
const INITIAL_TILT = MathUtils.degToRad(34);
const DISTANCE = 1800;

export function createBetrayalRoomCamera(
    host: HTMLDivElement,
    overlay: HTMLDivElement,
    options: {
        initialZoom: () => number | undefined;
        onManualInteraction: () => void;
        onZoomChange: (zoom: number) => void;
        onChange: (width: number, height: number) => void;
        onTapObject: (point: Vector2, target: EventTarget | null) => boolean;
        onHoverObject: (point: Vector2 | undefined, target?: EventTarget | null) => void;
        onInspectObject: (point: Vector2, target: EventTarget | null) => boolean;
    },
    camera = new OrthographicCamera(-1, 1, 1, -1, .1, 8000),
) {
    const center = new Vector3();
    const pointers = new Map<number, { start: Vector2; screen: Vector2; point: Vector2 }>();
    let viewport = { width: 0, height: 0 };
    let insets = { left: 0, right: 0, top: 0, bottom: 0 };
    let bearing = INITIAL_BEARING;
    let tilt = INITIAL_TILT;
    let dragging = false;
    let rotating = false;
    let secondary = false;
    let suppressClick = false;
    let inspectTimer = 0;
    let consumeInspectClick = false;

    function cancelInspect() {
        window.clearTimeout(inspectTimer);
        inspectTimer = 0;
    }

    function syncCamera() {
        const altitude = Math.cos(tilt) * DISTANCE;
        const radius = Math.sin(tilt) * DISTANCE;
        camera.position.set(center.x + Math.sin(bearing) * radius, altitude, center.z + Math.cos(bearing) * radius);
        camera.lookAt(center);
        camera.updateMatrixWorld();
        camera.updateProjectionMatrix();
    }

    function toScreen(x: number, z: number) {
        const point = new Vector3(x, 0, z).project(camera);
        return new Vector2((point.x + 1) * viewport.width / 2, (1 - point.y) * viewport.height / 2);
    }

    function toNdc(point: Vector2) {
        return new Vector2(2 * point.x / viewport.width - 1, 1 - 2 * point.y / viewport.height);
    }

    function toGround(point: Vector2) {
        const ndc = toNdc(point);
        const start = new Vector3(ndc.x, ndc.y, -1).unproject(camera);
        const direction = camera.getWorldDirection(new Vector3());
        return start.addScaledVector(direction, -start.y / direction.y);
    }

    function show() {
        syncCamera();
        const origin = toScreen(0, 0);
        const east = toScreen(1, 0).sub(origin);
        const south = toScreen(0, 1).sub(origin);
        overlay.style.transform = `matrix(${east.x},${east.y},${south.x},${south.y},${origin.x},${origin.y})`;
        host.dataset.zoom = String(camera.zoom);
        host.dataset.panX = String(origin.x);
        host.dataset.panY = String(origin.y);
        host.dataset.cameraBearing = String(bearing);
        options.onChange(viewport.width, viewport.height);
    }

    const shots = createShotTrack(
        () => ({ x: center.x, z: center.z, zoom: camera.zoom, bearing, tilt }),
        pose => {
            center.set(pose.x, 0, pose.z);
            camera.zoom = pose.zoom;
            bearing = pose.bearing;
            tilt = pose.tilt;
            show();
        },
    );
    function present(shot?: ManorShot) {
        if (shot) interrupt();
        shots.play(shot, viewport.width, viewport.height);
    }

    function useBounds(mapWidth: number, mapHeight: number, fitInsets?: ZoomPanViewportFitInsets) {
        const width = host.clientWidth;
        const height = host.clientHeight;
        if (!width || !height) return;
        const firstSize = viewport.width === 0;
        viewport = { width, height };
        const horizontal = Math.min(1, width / 1000);
        insets = {
            left: (fitInsets?.left ?? 0) * horizontal, right: (fitInsets?.right ?? 0) * horizontal,
            top: fitInsets?.top ?? 0, bottom: fitInsets?.bottom ?? 0,
        };
        camera.left = -width / 2;
        camera.right = width / 2;
        camera.top = height / 2;
        camera.bottom = -height / 2;
        shots.resize(width, height);
        if (firstSize) {
            const availableWidth = Math.max(1, width - insets.left - insets.right);
            const availableHeight = Math.max(1, height - insets.top - insets.bottom);
            const fit = Math.min(1.82, availableWidth / (mapWidth * .72), availableHeight / (mapHeight * .65));
            camera.zoom = MathUtils.clamp(options.initialZoom() ?? fit, MIN_ZOOM, MAX_ZOOM);
            center.set(mapWidth / 2, 0, mapHeight / 2);
            syncCamera();
            pan(new Vector2(width / 2, height / 2),
                new Vector2(insets.left + availableWidth / 2, insets.top + availableHeight * .56));
        }
        show();
    }

    let glide = 0;
    function interrupt() {
        cancelAnimationFrame(glide);
        glide = 0;
    }

    function follow(point: MapScenePoint, reduced: boolean, explicit = false) {
        if (shots.active()) return;
        interrupt();
        if (!viewport.width) return;
        const goal = new Vector2((viewport.width + insets.left - insets.right) / 2,
            (viewport.height + insets.top - insets.bottom) / 2 + Math.min(45, viewport.height * .07));
        const start = center.clone();
        const end = start.clone().add(toGround(toScreen(point.x,point.y)).sub(toGround(goal)));
        // Frame the entire floor when it fits without losing the active explorer.
        center.copy(end);
        if (!explicit) balanceBoard(true);
        end.copy(center);
        center.copy(start);
        const began = performance.now();
        function tick(now: number) {
            const t = reduced ? 1 : MathUtils.clamp((now - began) / 460, 0, 1);
            center.lerpVectors(start, end, t*t*(3-2*t));
            show();
            glide = t < 1 ? requestAnimationFrame(tick) : 0;
        }
        tick(began);
    }

    function focus(point: MapScenePoint, explicit: boolean, smooth = false) {
        if (!viewport.width) return;
        interrupt();
        if (shots.active() && !explicit) return;
        if (explicit && smooth) {
            if (shots.returnTo(point)) return;
            shots.cancel();
            follow(point, false, true);
            return;
        }
        shots.cancel(true);
        const current = toScreen(point.x, point.y);
        const left = insets.left + 48;
        const top = insets.top + 48;
        const right = Math.max(left, viewport.width - insets.right - 48);
        const bottom = Math.max(top, viewport.height - insets.bottom - 48);
        const destination = explicit
            ? new Vector2((left + right) / 2, (top + bottom) / 2)
            : new Vector2(MathUtils.clamp(current.x, left, right), MathUtils.clamp(current.y, top, bottom));
        if (!current.equals(destination)) {
            pan(current, destination);
            show();
        }
    }

    function localPoint(event: MouseEvent) {
        const rect = host.getBoundingClientRect();
        // The landscape shell can scale a fixed-size board to the physical viewport.
        return new Vector2(
            (event.clientX - rect.left) * viewport.width / rect.width,
            (event.clientY - rect.top) * viewport.height / rect.height,
        );
    }

    function pan(from: Vector2, to: Vector2) {
        center.add(toGround(from).sub(toGround(to)));
    }

    let footprint: MapScenePoint[] = [];
    // Constrain the empty margin only while an entire axis fits. Drag remains free.
    function balanceBoard(onlyWhenFitting = false) {
        if (!footprint.length || shots.active() || !viewport.width || !viewport.height) return;
        syncCamera();
        const pts = footprint.map(p => toScreen(p.x,p.y));
        const xs = pts.map(p=>p.x), ys = pts.map(p=>p.y);
        const left = Math.min(...xs), right = Math.max(...xs);
        const top = Math.min(...ys)-42*camera.zoom, bottom = Math.max(...ys);
        const {width,height} = viewport;
        const delta = (a:number,b:number,lo:number,hi:number) => {
            const space = hi-lo-(b-a);
            if (space < 0) return onlyWhenFitting ? 0 : MathUtils.clamp(0,hi-b,lo-a);
            const margin = Math.min(space/2,(hi-lo)*.07);
            const offset = (lo+hi-a-b)/2;
            return offset - MathUtils.clamp(offset,-margin,margin);
        };
        const dx = delta(left,right,insets.left,width-insets.right);
        const dy = delta(top,bottom,Math.max(insets.top,70),height-Math.max(insets.bottom,144));
        if (dx || dy) pan(new Vector2(),new Vector2(dx,dy));
    }
    function setFootprint(points: MapScenePoint[]) {
        if (points.length === footprint.length && points.every((p,i)=>p.x === footprint[i].x && p.y === footprint[i].y)) return;
        const lostRoom = footprint.some(old => !points.some(p => p.x === old.x && p.y === old.y));
        footprint = points;
        if (lostRoom) {
            balanceBoard();
            show();
        }
    }

    function zoomAt(from: Vector2, to: Vector2, ratio: number, turn = 0) {
        const anchor = toGround(from);
        camera.zoom = MathUtils.clamp(camera.zoom * ratio, MIN_ZOOM, Math.max(MAX_ZOOM, camera.zoom));
        bearing += turn;
        syncCamera();
        center.add(anchor.sub(toGround(to)));
        if (ratio < 1) balanceBoard();
        options.onZoomChange(camera.zoom);
    }

    function pointerDown(event: PointerEvent) {
        interrupt();
        if (!viewport.width || (event.button !== 0 && event.button !== 1 && event.button !== 2)) return;
        const point = localPoint(event);
        const screen = new Vector2(event.clientX, event.clientY);
        cancelInspect();
        if (!pointers.size) {
            suppressClick = false;
            dragging = false;
            secondary = event.button === 2;
            rotating = secondary || event.button === 1 || (event.button === 0 && (event.shiftKey || event.altKey));
            if (event.pointerType === 'touch') {
                const target = event.target;
                inspectTimer = window.setTimeout(() => {
                    if (!dragging && pointers.size === 1 && options.onInspectObject(toNdc(point), target)) {
                        suppressClick = true;
                        consumeInspectClick = true;
                        host.setPointerCapture(event.pointerId);
                    }
                }, INSPECT_HOLD_MS);
            }
        }
        pointers.set(event.pointerId, { start: screen, screen, point });
    }

    function pointerMove(event: PointerEvent) {
        const pointer = pointers.get(event.pointerId);
        if (!viewport.width) return;
        if (!pointer) {
            if (event.pointerType === 'mouse') options.onHoverObject(toNdc(localPoint(event)), event.target);
            return;
        }
        const next = localPoint(event);
        const screen = new Vector2(event.clientX, event.clientY);
        const previous = pointer.point;
        const screenDelta = screen.clone().sub(pointer.screen);
        if (!dragging && (screen.distanceTo(pointer.start) >= DRAG_THRESHOLD || pointers.size > 1)) {
            shots.cancel();
            dragging = true;
            suppressClick = true;
            cancelInspect();
            options.onHoverObject(undefined);
            options.onManualInteraction();
        }
        if (dragging && !host.hasPointerCapture(event.pointerId)) host.setPointerCapture(event.pointerId);
        pointer.point = next;
        pointer.screen = screen;
        if (!dragging) return;
        const other = [...pointers.values()].find(candidate => candidate !== pointer);
        if (other) {
            const from = previous.clone().lerp(other.point, .5);
            const to = next.clone().lerp(other.point, .5);
            const before = previous.clone().sub(other.point);
            const after = next.clone().sub(other.point);
            const angle = before.length() > 20 && after.length() > 20
                ? Math.atan2(before.cross(after), before.dot(after))
                : 0;
            zoomAt(from, to, Math.max(8, after.length()) / Math.max(8, before.length()), angle);
        } else if (rotating) {
            bearing += screenDelta.x * (secondary ? .007 : -.007);
            tilt = MathUtils.clamp(tilt + screenDelta.y * .004, .02, 1.38);
        } else {
            pan(previous, next);
        }
        show();
    }

    function pointerEnd(event: PointerEvent) {
        cancelInspect();
        if (event.type === 'pointerup' && event.button === 2 && pointers.has(event.pointerId) && !dragging) {
            options.onInspectObject(toNdc(localPoint(event)), event.target);
        }
        pointers.delete(event.pointerId);
    }

    function pointerLeave(event: PointerEvent) {
        if (!host.hasPointerCapture(event.pointerId)) pointerEnd(event);
        options.onHoverObject(undefined);
    }

    function wheel(event: WheelEvent) {
        interrupt();
        if (!viewport.width || event.deltaY === 0) return;
        event.preventDefault();
        shots.cancel();
        options.onManualInteraction();
        const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? viewport.height : 1);
        const point = localPoint(event);
        zoomAt(point, point, Math.exp(-delta * .0017));
        show();
    }

    function click(event: MouseEvent) {
        if (!event.detail) return;
        if (suppressClick || options.onTapObject(toNdc(localPoint(event)), event.target)) {
            suppressClick = false;
            event.preventDefault();
            event.stopPropagation();
        }
    }

    const preventMenu = (event: MouseEvent) => {
        event.preventDefault();
        if (dragging) event.stopPropagation();
    };
    const clearInspectClick = () => { consumeInspectClick = false; };
    const blockReleaseClick = (event: MouseEvent) => {
        if (!consumeInspectClick || !event.detail) return;
        clearInspectClick();
        event.preventDefault();
        event.stopImmediatePropagation();
    };
    host.ownerDocument.addEventListener('pointerdown', clearInspectClick, true);
    host.ownerDocument.addEventListener('click', blockReleaseClick, true);
    host.addEventListener('pointerdown', pointerDown, true);
    host.addEventListener('pointermove', pointerMove, true);
    host.addEventListener('pointerup', pointerEnd, true);
    host.addEventListener('pointercancel', pointerEnd, true);
    host.addEventListener('pointerleave', pointerLeave);
    host.addEventListener('wheel', wheel, { passive: false });
    host.addEventListener('contextmenu', preventMenu, true);
    host.addEventListener('dragstart', preventMenu, true);
    host.addEventListener('click', click, true);

    return {
        camera, useBounds, setFootprint, focus, follow, present,
        dispose() {
            shots.cancel();
            interrupt();
            cancelInspect();
            host.ownerDocument.removeEventListener('pointerdown', clearInspectClick, true);
            host.ownerDocument.removeEventListener('click', blockReleaseClick, true);
            host.removeEventListener('pointerdown', pointerDown, true);
            host.removeEventListener('pointermove', pointerMove, true);
            host.removeEventListener('pointerup', pointerEnd, true);
            host.removeEventListener('pointercancel', pointerEnd, true);
            host.removeEventListener('pointerleave', pointerLeave);
            host.removeEventListener('wheel', wheel);
            host.removeEventListener('contextmenu', preventMenu, true);
            host.removeEventListener('dragstart', preventMenu, true);
            host.removeEventListener('click', click, true);
        },
    };
}
