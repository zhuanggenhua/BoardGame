import { canViewFateHiddenShinto, projectFateSkillCards } from '../domain/playerView';
import { constrainFateTableCamera, fitFateDesktopScoreTrack, fitFateTableCamera, fitFateTargetsCamera, projectFateMapBounds, resizeFateTableCamera } from './tableCameraLayout';
import React from 'react';
import { OptimizedImage } from '../../../components/common/media/OptimizedImage';
import { CardInspectButton } from '../../../components/common/overlays/CardInspectButton';
import { useTouchLongPress } from '../../../hooks/ui/useTouchLongPress';
import { PixiMapSceneHost, type MapSceneSprite, type MapViewportState } from '../../../engine/mapRenderer';
import { getRuntimeImageCandidateUrls } from '../../../core/AssetLoader';
import type { FateDominationCore, LocationId } from '../domain/types';
import './map-surface.css';
import { fateTokenAsset } from './identityArtwork';
import { projectFatePlayer } from './playerPresentation';
import {legalFateDeploymentSlots,nextFateDeploymentSlot} from '../domain/deployment';
import {useTranslation} from 'react-i18next';
import { FateVictoryTrack, FateVictoryTrackDock } from './FateVictoryTrack';
import { FATE_BOARD_SIZE, FATE_VICTORY_TRACK_LEFT, FATE_DEPLOYMENT_SLOTS as DEPLOYMENT_SLOTS, FATE_MAP_ROOMS as ROOMS, fateFieldAttackFallbackBounds, fateFieldAttackSlotBounds, fateFieldAttackSlots, fatePawnPosition } from './fateMapGeometry';
const { width: WIDTH, height: HEIGHT } = FATE_BOARD_SIZE;
const BATTLEFIELD_IDS = ['miyama', 'shinto'] as const;
const MAP_FOREGROUND = [
    '.fd-runtime-hand-grid .fd-runtime-card-shell', '.fd-play-summary', '.fd-phase-control',
    '.fd-self-piles > button', '.fd-self-pile-info', '.fd-self-seal-card', '.fd-self-identity',
    '.fd-master-ability > button', '.fd-runtime-seat-row', '.fd-runtime-camera-controls',
    '.fd-chariot-choice', '.fd-victory-dock',
].join(',');

function measureInMap(host: HTMLElement, elements: Iterable<Element>) {
    const origin = host.getBoundingClientRect();
    return Array.from(elements).filter(node => getComputedStyle(node).visibility !== 'hidden')
        .map(node => node.getBoundingClientRect())
        .filter(rect => rect.width > 0 && rect.height > 0)
        .map(rect => ({ left: rect.left - origin.left, top: rect.top - origin.top, right: rect.right - origin.left, bottom: rect.bottom - origin.top }));
}

function fitVisibleMapBounds(host: HTMLElement, camera: MapViewportState, mapWidth: number, target: { x: number; y: number; width: number; height: number }) {
    return fitVisibleMapTargets(host, camera, mapWidth, [target]);
}

function fitVisibleMapTargets(host: HTMLElement, camera: MapViewportState, mapWidth: number, targets: readonly { x: number; y: number; width: number; height: number }[], alignRight = false) {
    const blockers = measureInMap(host, host.closest('.fd-runtime-table')?.querySelectorAll(MAP_FOREGROUND) ?? []);
    const scoreDock = host.querySelector('.fd-victory-dock');
    const mapViewWidth = scoreDock ? scoreDock.getBoundingClientRect().left - host.getBoundingClientRect().left : host.clientWidth;
    const viewport = { width: mapViewWidth, height: host.clientHeight };
    const map = { width: mapWidth, height: HEIGHT };
    const fitted = fitFateTargetsCamera(camera, viewport, map, targets, blockers, Boolean(scoreDock));
    if (!alignRight || !scoreDock) return fitted;
    return fitFateTargetsCamera({ ...fitted, panX: mapViewWidth - mapWidth * fitted.zoom }, viewport, map, targets, blockers, true);
}

function fitVisibleMapCards(host: HTMLElement, camera: MapViewportState, mapWidth: number, targets: readonly HTMLElement[], extraBounds: readonly { x: number; y: number; w: number; h: number }[] = [], separate = false): MapViewportState {
    if (!targets.length || !host.clientWidth || !host.clientHeight) return camera;
    const bounds = [...extraBounds, ...targets.map(node => ({ x: node.offsetLeft, y: node.offsetTop, w: node.offsetWidth, h: node.offsetHeight }))];
    if (separate) return fitVisibleMapTargets(host, camera, mapWidth, bounds.map(({ x, y, w, h }) => ({ x, y, width: w, height: h })), true);
    const left = Math.min(...bounds.map(rect => rect.x));
    const top = Math.min(...bounds.map(rect => rect.y));
    const right = Math.max(...bounds.map(rect => rect.x + rect.w));
    const bottom = Math.max(...bounds.map(rect => rect.y + rect.h));
    // 只避让真实控件。席位列表和本人区的透明留白仍可承载地图。
    return fitVisibleMapBounds(host, camera, mapWidth, { x: left, y: top, width: right - left, height: bottom - top });
}

function cameraChanged(before: MapViewportState, after: MapViewportState): boolean {
    return before.zoom !== after.zoom || before.panX !== after.panX || before.panY !== after.panY;
}
// Printed E movement-cost/arrow rectangles, measured on the original Fuyuki board.
const MOVEMENT_EXITS: Partial<Record<LocationId, {x:number;y:number;w:number;h:number}>> = {
    workshop:{x:1216,y:318,w:199,h:51},
    miyama:{x:1216,y:697,w:199,h:53},
    shinto:{x:1216,y:1077,w:199,h:53},
};
// Empty DOM bounds over printed map text let tutorial placement avoid covering the data being taught.
const TUTORIAL_MAP_LANDMARKS = [
    { id: 'workshop-title', left: 1010, top: 12, width: 410, height: 90 },
    { id: 'workshop-values', left: 990, top: 108, width: 445, height: 230 },
    { id: 'miyama-values', left: 1145, top: 485, width: 290, height: 265 },
    { id: 'shinto-values', left: 1145, top: 865, width: 290, height: 265 },
    { id: 'recon-values', left: 26, top: 784, width: 360, height: 360 },
    { id: 'battle-track', left: FATE_VICTORY_TRACK_LEFT, top: 0, width: WIDTH - FATE_VICTORY_TRACK_LEFT, height: HEIGHT },
] as const;
interface Props {
    core: FateDominationCore;
    locale: string;
    viewerId?: string | null;
    movablePlayerId?: string | null;
    moving?: boolean;
    movementSubmissionRef?: React.RefObject<LocationId | null>;
    movementOrigin?: LocationId | null;
    onPawn?: () => void;
    legalLocations: readonly LocationId[];
    onLocation: (id: LocationId, slot?:number|null) => void;
    canUseLocation?: (id:LocationId,slot?:number|null)=>boolean;
    onInspect: (assetPath: string, name: string) => void;
    onBattleAnchorChange?: (locationId: LocationId, element: HTMLDivElement | null) => void;
    chariotTargetIds?: readonly string[];
    chariotChoiceOpen?: boolean;
    onChariotTarget?: (id:string)=>boolean;
}
/** Shared Pixi camera owns world transforms. Accessible controls consume that displayed pose. */
export function FateMapSurface({ core, locale, viewerId, legalLocations, onLocation, canUseLocation=()=>true, onInspect, movablePlayerId, moving, movementSubmissionRef, onPawn, movementOrigin, onBattleAnchorChange, chariotTargetIds=[], chariotChoiceOpen=false, onChariotTarget }: Props) {
    const { t } = useTranslation('game-fate-domination');
    const targetInspection=useTouchLongPress<string,{asset:string;name:string}>({enabled:true,durationMs:500,moveCancelPx:10,clickBlockMs:500,onLongPress:(_id,card)=>onInspect(card.asset,card.name)});
    const canInspectHiddenShinto=canViewFateHiddenShinto(core,viewerId);
    const [host, setHost] = React.useState<HTMLDivElement | null>(null);
    const overlay = React.useRef<HTMLDivElement>(null);
    const miyamaAnchor = React.useCallback((element: HTMLDivElement | null) => onBattleAnchorChange?.('miyama', element), [onBattleAnchorChange]);
    const shintoAnchor = React.useCallback((element: HTMLDivElement | null) => onBattleAnchorChange?.('shinto', element), [onBattleAnchorChange]);
    const [size, setSize] = React.useState({ w: 0, h: 0 });
    // CSS 媒体查询依据视口宽度，牌桌实际宽度可能因滚动条小几像素。
    const scoreDock = fitFateDesktopScoreTrack(size.w, size.h, typeof window === 'undefined' ? size.w : window.innerWidth);
    const mapWidth = scoreDock ? FATE_VICTORY_TRACK_LEFT : WIDTH;
    const defaultViewWidth = scoreDock ? scoreDock.left - 16 : size.w;
    const defaultPose = React.useMemo(() => fitFateTableCamera(defaultViewWidth, size.h, mapWidth, HEIGHT), [defaultViewWidth, size.h, mapWidth]);
    const [{pose, revision}, setCameraRequest] = React.useState({
        pose: { zoom: .65, panX: 0, panY: 0 }, revision: 0,
    });
    const livePose = React.useRef(pose);
    const displayedPose = React.useRef(pose);
    const refreshFieldSlots = React.useRef<(() => void) | null>(null);
    const [obstructedFieldSlots, setObstructedFieldSlots] = React.useState('');
    const [zoomPercent, setZoomPercent] = React.useState(65);
    const [mapResourceStatus, setMapResourceStatus] = React.useState<'loading' | 'ready' | 'error'>('loading');
    const [showLoading, setShowLoading] = React.useState(false);
    React.useEffect(() => {
        if (mapResourceStatus !== 'loading') {
            setShowLoading(false);
            return;
        }
        const timer = window.setTimeout(() => setShowLoading(true), 300);
        return () => window.clearTimeout(timer);
    }, [mapResourceStatus]);
    const observeCamera = React.useCallback((next: MapViewportState) => {
        livePose.current = next;
        setZoomPercent(Math.round(next.zoom * 100));
    }, []);
    const requestCamera = React.useCallback((next: MapViewportState) => {
        observeCamera(next);
        setCameraRequest(current => ({ pose: next, revision: current.revision + 1 }));
    }, [observeCamera]);
    const constrainViewport = React.useCallback((next: MapViewportState) => constrainFateTableCamera(next, defaultViewWidth, size.h, mapWidth, HEIGHT), [defaultViewWidth, size.h, mapWidth]);
    const manualCamera = React.useRef(false);
    const manualRevision = React.useRef(0);
    const isCameraRevisionCurrent = React.useCallback((revision: number) => manualRevision.current === revision, []);
    const onManualCameraInteraction = React.useCallback(() => { manualCamera.current = true; manualRevision.current++; }, []);
    const previousFit = React.useRef<MapViewportState | null>(null);
    const fitDeployment = React.useRef((camera: MapViewportState) => camera);
    const reset = React.useCallback(() => {
        if (!size.w || !size.h)
            return;
        manualRevision.current++;
        manualCamera.current = false;
        requestCamera(fitDeployment.current(defaultPose));
    }, [size, requestCamera, defaultPose]);
    React.useLayoutEffect(() => {
        if (!host)
            return;
        const measure = () => {
            setSize({w:host.clientWidth,h:host.clientHeight});
        };
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(host);
        return () => observer.disconnect();
    }, [host]);
    React.useLayoutEffect(() => {
        if (size.w && size.h) {
            const nextFit = defaultPose;
            const before = previousFit.current;
            previousFit.current = nextFit;
            const next = constrainViewport(resizeFateTableCamera(livePose.current,before,nextFit));
            requestCamera(manualCamera.current ? next : fitDeployment.current(next));
        }
    }, [size, defaultPose, constrainViewport, requestCamera]);
    const needsDeploymentTargets = core.phase === 'outpost' && viewerId === core.currentPlayerId && legalLocations.includes('shinto');
    React.useLayoutEffect(() => {
        if (!host || !needsDeploymentTargets) return;
        // 用即将使用的镜头投影点位。复位时画布仍可能在渲染上一帧。
        const fit = (camera: MapViewportState) => {
            const target = host.querySelector<HTMLElement>('[data-testid="fate-domination-location-shinto"]');
            if (!target) return camera;
            const hostBounds = host.getBoundingClientRect();
            const left = hostBounds.left + camera.panX + target.offsetLeft * camera.zoom;
            const top = hostBounds.top + camera.panY + target.offsetTop * camera.zoom;
            const right = left + target.offsetWidth * camera.zoom;
            const bottom = top + target.offsetHeight * camera.zoom;
            const cards = Array.from(host.closest('.fd-runtime-table')?.querySelectorAll<HTMLElement>('.fd-runtime-hand-grid .fd-runtime-card') ?? []);
            const blockers = cards.map(card => card.getBoundingClientRect()).filter(card =>
                card.left < right && card.right > left && card.top < bottom && card.bottom > top);
            if (!blockers.length) return camera;
            const availableHeight = Math.min(...blockers.map(card => card.top)) - hostBounds.top - 12;
            const zoom = Math.max(.25, Math.min(camera.zoom, availableHeight / (target.offsetTop + target.offsetHeight)));
            return { zoom, panX: (defaultViewWidth - mapWidth * zoom) / 2, panY: 0 };
        };
        fitDeployment.current = fit;
        const frame = requestAnimationFrame(() => {
            if (manualCamera.current) return;
            const fitted = fit(livePose.current);
            if (fitted !== livePose.current) requestCamera(fitted);
        });
        return () => { cancelAnimationFrame(frame); fitDeployment.current = camera => camera; };
    }, [host, needsDeploymentTargets, requestCamera, defaultViewWidth, mapWidth]);
    const project = React.useCallback((display: MapViewportState) => {
        if (overlay.current)
            overlay.current.style.transform = `translate(${display.panX}px, ${display.panY}px) scale(${display.zoom})`;
        if (cameraChanged(displayedPose.current, display)) {
            displayedPose.current = display;
            refreshFieldSlots.current?.();
        }
    }, []);
    const viewer = viewerId ? core.players[viewerId] : undefined;
    const viewerLocation = React.useRef(viewer?.locationId);
    viewerLocation.current = viewer?.locationId;
    const narrowEventCameraApplied = React.useRef(false);
    React.useLayoutEffect(()=>{if(moving && movementSubmissionRef)movementSubmissionRef.current=null;},[moving,movementSubmissionRef]);
    const claimSlots = viewer?.locationId ? DEPLOYMENT_SLOTS[viewer.locationId] : undefined;
    const claimPrimary = viewer?.deploymentSlot != null ? claimSlots?.[viewer.deploymentSlot] : undefined;
    const claimSecondary = viewer?.secondaryDeploymentSlot !== undefined ? claimSlots?.[viewer.secondaryDeploymentSlot] : undefined;
    const shintoMovementTarget = Boolean(moving && legalLocations.includes('shinto') && canUseLocation('shinto', undefined));
    const reconMovementTarget = Boolean(moving && legalLocations.includes('recon') && canUseLocation('recon', undefined));
    const workshopMovementTarget = Boolean(moving && legalLocations.includes('workshop') && canUseLocation('workshop', undefined));
    const originPawn = viewerId && viewer?.locationId ? fatePawnPosition(core, viewer.locationId, viewerId) : undefined;
    const originX = originPawn?.x;
    const originY = originPawn?.y;
    const hasScoreDock = Boolean(scoreDock);
    const originTop = originY !== undefined && viewer?.locationId === 'workshop' ? Math.min(ROOMS.workshop.y, originY - 41) : (originY ?? 0) - 41;
    const reconTargetY = ROOMS.recon.y + 80;
    const workshopTargetY = ROOMS.workshop.y + ROOMS.workshop.h - 50;
    React.useLayoutEffect(() => {
        if (!host || !size.w || !size.h || !reconMovementTarget || manualCamera.current) return;
        const { pawnX } = ROOMS.recon;
        const before = livePose.current;
        const targets = [{ x: pawnX - 65, y: reconTargetY - 31, width: 130, height: 62 }];
        if (originX !== undefined && originY !== undefined) {
            targets.push({ x: originX - 41, y: originTop, width: 82, height: originY + 41 - originTop });
            if (hasScoreDock) targets.push({ x: mapWidth - 1, y: originY, width: 1, height: 1 });
        }
        for (const id of ['workshop', 'shinto'] as const) {
            if (!(id === 'workshop' ? workshopMovementTarget : shintoMovementTarget)) continue;
            const room = ROOMS[id];
            targets.push(id === 'workshop'
                ? { x: room.x + room.w / 2 - 70, y: workshopTargetY - 31, width: 140, height: 62 }
                : { x: room.x + room.w / 2 - 32, y: room.y + room.h / 2 - 36, width: 64, height: 72 });
        }
        if(shintoMovementTarget)for(const card of host.querySelectorAll<HTMLElement>('button[data-fate-shinto-event]'))
            targets.push({x:card.offsetLeft,y:card.offsetTop,width:card.offsetWidth,height:card.offsetHeight});
        const fitted = fitVisibleMapTargets(host, before, mapWidth, targets, true);
        if (!cameraChanged(before, fitted)) return;
        const cameraRevision = manualRevision.current;
        const origin = viewerLocation.current;
        requestCamera(fitted);
        return () => {
            if(!isCameraRevisionCurrent(cameraRevision))return;
            if(origin !== 'shinto' && (viewerLocation.current === 'shinto' || movementSubmissionRef?.current === 'shinto'))
                narrowEventCameraApplied.current=true;
            else requestCamera(before);
        };
    }, [host, size.w, size.h, reconMovementTarget, shintoMovementTarget, workshopMovementTarget, reconTargetY, workshopTargetY, requestCamera, movementSubmissionRef, mapWidth, originX, originY, originTop, hasScoreDock, isCameraRevisionCurrent]);
    React.useLayoutEffect(() => {
        if (!host || !size.w || !size.h || !shintoMovementTarget || reconMovementTarget || manualCamera.current) return;
        const { x, y, w, h } = ROOMS.shinto;
        const before = livePose.current;
        // 新都的事件牌仍可检视，选择地点的中心热区要避开右侧技能牌。
        const targets = [{ x: x + w / 2 - 32, y: y + h / 2 - 36, width: 64, height: 72 },
            ...Array.from(host.querySelectorAll<HTMLElement>('button[data-fate-shinto-event]'),card=>({x:card.offsetLeft,y:card.offsetTop,width:card.offsetWidth,height:card.offsetHeight}))];
        if (originX !== undefined && originY !== undefined) {
            targets.push({ x: originX - 41, y: originTop, width: 82, height: originY + 41 - originTop });
            if (hasScoreDock) targets.push({ x: mapWidth - 1, y: originY, width: 1, height: 1 });
        }
        const fitted = fitVisibleMapTargets(host, before, mapWidth, targets, true);
        if (!cameraChanged(before, fitted)) return;
        const cameraRevision = manualRevision.current;
        const origin = viewerLocation.current;
        requestCamera(fitted);
        return () => {
            if(!isCameraRevisionCurrent(cameraRevision))return;
            if(origin !== 'shinto' && (viewerLocation.current === 'shinto' || movementSubmissionRef?.current === 'shinto'))
                narrowEventCameraApplied.current=true;
            else requestCamera(before);
        };
    }, [host, size.w, size.h, shintoMovementTarget, reconMovementTarget, requestCamera, movementSubmissionRef, mapWidth, originX, originY, originTop, hasScoreDock, isCameraRevisionCurrent]);
    React.useLayoutEffect(() => {
        if (!host || !size.w || !size.h || moving || viewer?.locationId !== 'recon' || manualCamera.current) return;
        const { pawnX, pawnY } = ROOMS.recon;
        const before = livePose.current;
        const fitted = fitVisibleMapBounds(host, before, mapWidth, { x: pawnX - 42, y: pawnY - 42, width: 84, height: 84 });
        if (!cameraChanged(before, fitted)) return;
        const cameraRevision = manualRevision.current;
        requestCamera(fitted);
        return () => { if (isCameraRevisionCurrent(cameraRevision)) requestCamera(before); };
    }, [host, size.w, size.h, moving, viewer?.locationId, requestCamera, mapWidth, isCameraRevisionCurrent]);
    React.useLayoutEffect(() => {
        if (!host || !size.w || !size.h || !claimPrimary || !claimSecondary || manualCamera.current) return;
        const before = livePose.current;
        const left = Math.min(claimPrimary.pawnX, claimSecondary.pawnX) - 42;
        const right = Math.max(claimPrimary.pawnX, claimSecondary.pawnX) + 86;
        const top = Math.min(claimPrimary.pawnY, claimSecondary.pawnY) - 42;
        const bottom = Math.max(claimPrimary.pawnY, claimSecondary.pawnY) + 42;
        const fitted = fitVisibleMapBounds(host, before, mapWidth, { x: left, y: top, width: right - left, height: bottom - top });
        if (!cameraChanged(before, fitted)) return;
        const cameraRevision = manualRevision.current;
        requestCamera(fitted);
        return () => { if (isCameraRevisionCurrent(cameraRevision)) requestCamera(before); };
    }, [host, size.w, size.h, claimPrimary, claimSecondary, requestCamera, mapWidth, isCameraRevisionCurrent]);
    React.useLayoutEffect(() => {
        if (!host || !core.battlefieldAttacks?.length) {
            setObstructedFieldSlots('');
            return;
        }
        const measure = () => {
            if (!host.clientWidth || !host.clientHeight) return;
            const foreground = measureInMap(host, host.closest('.fd-runtime-table')?.querySelectorAll(MAP_FOREGROUND) ?? []);
            const blocked = BATTLEFIELD_IDS.flatMap(id => fateFieldAttackSlotBounds(id).flatMap((slot, index) => {
                const { left, top, right, bottom } = projectFateMapBounds(slot, displayedPose.current);
                const covered = left < 0 || top < 0 || right > host.clientWidth || bottom > host.clientHeight
                    || foreground.some(rect => rect.left < right && rect.right > left && rect.top < bottom && rect.bottom > top);
                return covered ? [`${id}:${index}`] : [];
            }));
            setObstructedFieldSlots(blocked.join(','));
        };
        refreshFieldSlots.current = measure;
        measure();
        return () => { refreshFieldSlots.current = null; };
    }, [host, core.battlefieldAttacks, core.players, core.phase, size.w, size.h]);
    const chariotTargetKey=chariotTargetIds.join('|');
    const chariotTargetSubmitted=React.useRef(false);
    const postChariotCamera=React.useRef<{before:MapViewportState;revision:number;playerId:string;choiceSeen:boolean}|null>(null);
    React.useLayoutEffect(()=>{
        if(!host || !chariotTargetKey)return;
        chariotTargetSubmitted.current=false;
        const targets=Array.from(host.querySelectorAll<HTMLElement>('.fd-map-target-shell'));
        const before=livePose.current,revision=manualRevision.current;
        const fitted = fitVisibleMapCards(host, before, mapWidth, targets);
        const changed = cameraChanged(before, fitted);
        if(changed)requestCamera(fitted);
        return ()=>{
            if(!changed || !isCameraRevisionCurrent(revision))return;
            if(chariotTargetSubmitted.current)postChariotCamera.current={before,revision,playerId:core.currentPlayerId,choiceSeen:false};
            else requestCamera(before);
        };
    },[host,chariotTargetKey,requestCamera,size.w,size.h,mapWidth,core.currentPlayerId,isCameraRevisionCurrent]);
    React.useLayoutEffect(()=>{
        const pending=postChariotCamera.current;
        if(!pending)return;
        if(chariotChoiceOpen){pending.choiceSeen=true;return;}
        if(!pending.choiceSeen && core.phase==='action' && core.currentPlayerId===pending.playerId)return;
        postChariotCamera.current=null;
        if(manualRevision.current===pending.revision)requestCamera(pending.before);
    },[chariotChoiceOpen,core.phase,core.currentPlayerId,requestCamera]);
    const cards = React.useMemo(() => {
        const list: Array<{id:string;eventId?:string;location?:'miyama'|'shinto';assetPath:string;name:string;x:number;y:number;w:number;h:number}> = [{id:'situation-deck',assetPath:'fate-domination/situations/back',name:`局势牌库，剩余 ${core.situationDeckCount} 张`,x:130,y:50,w:210,h:300}, { id: 'event-deck', assetPath: 'fate-domination/events/back', name: `事件牌库，剩余 ${core.eventDeckCount} 张`, x: 130, y: 430, w: 210, h: 300 }, { id: 'situation', assetPath: core.situation.assetPath, name: core.situation.name, x: 418, y: 50, w: 226, h: 316 }];
        for (const location of ['miyama', 'shinto'] as const) {
            const events = core.currentEvents?.[location] ?? (location === 'miyama' ? [core.miyamaEvent] : []);
            events.forEach((card, index) => list.push({ id: `${location}-${index}`, eventId: card.id, location, assetPath: location === 'shinto' && index === 0 && core.shintoEventFaceDown && !canInspectHiddenShinto ? 'fate-domination/events/back' : card.assetPath,
                name: location === 'shinto' && index === 0 && core.shintoEventFaceDown && !canInspectHiddenShinto ? '新都暗置事件' : card.name,
                x: 417 + index * 236, y: location === 'miyama' ? 430 : 806, w: 226, h: 316 }));
        }
        return list;
    }, [core.eventDeckCount, core.situationDeckCount, core.situation, core.currentEvents, core.miyamaEvent, core.shintoEventFaceDown, canInspectHiddenShinto]);
    // DOM 标题与 Pixi 场景分别提交；只遮住变更中的牌位，直到该版本真正参与地图绘制。
    const cardPresentationVersion = JSON.stringify([locale, cards.map(card => [card.id, card.assetPath, card.x, card.y, card.w, card.h])]);
    const [presentedCards, setPresentedCards] = React.useState<{ version: string; cards: typeof cards; locale: string } | null>(null);
    const desiredCards = React.useRef({ version: cardPresentationVersion, cards, locale });
    React.useLayoutEffect(() => { desiredCards.current = { version: cardPresentationVersion, cards, locale }; }, [cardPresentationVersion, cards, locale]);
    const [cardHistory, setCardHistory] = React.useState(() => ({
        version: cardPresentationVersion, cards, locale,
        pendingCards: [] as Array<typeof cards>, pendingLocales: [] as string[],
    }));
    if (cardHistory.version !== cardPresentationVersion) {
        setCardHistory({
            version: cardPresentationVersion, cards, locale,
            pendingCards: [...cardHistory.pendingCards, cardHistory.cards],
            pendingLocales: [...cardHistory.pendingLocales, cardHistory.locale],
        });
    } else if (presentedCards?.version === cardPresentationVersion && cardHistory.pendingCards.length > 0) {
        setCardHistory({ version: cardPresentationVersion, cards, locale, pendingCards: [], pendingLocales: [] });
    }
    const onCardsPresented = React.useCallback((version: string) => {
        const desired = desiredCards.current;
        if (version === desired.version) setPresentedCards(previous => previous?.version === version ? previous : desired);
    }, []);
    const changedCardMasks = React.useMemo(() => {
        if (presentedCards?.version === cardPresentationVersion) return [];
        const previous = [...(presentedCards?.cards ?? []), ...cardHistory.pendingCards.flat(), ...cardHistory.cards];
        const localeChanged = (presentedCards && presentedCards.locale !== locale) || cardHistory.locale !== locale || cardHistory.pendingLocales.some(value => value !== locale);
        const same = (a: typeof cards[number], b: typeof cards[number]) => a.assetPath === b.assetPath && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
        const currentById = new Map(cards.map(card => [card.id, card]));
        const previousById = new Map((presentedCards?.cards ?? []).map(card => [card.id, card]));
        const changed = previous.filter(card => localeChanged || !currentById.has(card.id) || !same(card, currentById.get(card.id)!));
        changed.push(...cards.filter(card => localeChanged || !previousById.has(card.id) || !same(card, previousById.get(card.id)!)));
        return [...new Map(changed.map(card => [`${card.x}:${card.y}:${card.w}:${card.h}`, card])).values()];
    }, [cards, cardPresentationVersion, locale, presentedCards, cardHistory]);
    const shintoEventCount = cards.filter(card => card.location === 'shinto').length;
    const visibleAttackCount = viewer ? viewer.activeAttackIds.length + viewer.activeSkills.length + viewer.selectedAttackIds.length : 0;
    const shintoPawnKey = JSON.stringify(core.battlefield.shinto.playerIds.map(id => ({ id, ...fatePawnPosition(core, 'shinto', id) })));
    const shintoPawns = React.useMemo(() => JSON.parse(shintoPawnKey) as Array<{ id: string; x: number; y: number }>, [shintoPawnKey]);
    React.useLayoutEffect(() => {
        if (core.phase === 'preparation' && narrowEventCameraApplied.current) {
            narrowEventCameraApplied.current = false;
            if (host && size.w && size.h && !manualCamera.current) {
                const fitted = defaultPose;
                if (cameraChanged(livePose.current, fitted)) requestCamera(fitted);
            }
            return;
        }
        if (!host || size.w <= 1023 || !shintoEventCount || manualCamera.current || shintoMovementTarget
            || (core.phase !== 'action' && core.phase !== 'battle') || chariotTargetKey || chariotChoiceOpen) return;
        const targets = Array.from(host.querySelectorAll<HTMLButtonElement>('button[data-fate-shinto-event]'));
        if(size.w >= 1440){
            const blockedEvent = viewer?.locationId === 'shinto' && targets.some(node=>{
                const rect=node.getBoundingClientRect();
                const hit=document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2);
                return !hit || !node.contains(hit);
            });
            const blockers = host.closest('.fd-runtime-table')?.querySelectorAll('.fd-runtime-hand-grid .fd-runtime-card-shell, .fd-victory-dock, .fd-runtime-seat-row') ?? [];
            const blockedPawn = shintoPawns.some(({ id }) => {
                const node = host.querySelector<HTMLElement>(`[data-tutorial-id="fate-pawn-${id}"]`);
                if (!node) return false;
                const rect = node.getBoundingClientRect();
                return rect.left < 0 || rect.top < 0 || rect.right > innerWidth || rect.bottom > innerHeight
                    || Array.from(blockers).some(blocker => {
                        const other = blocker.getBoundingClientRect();
                        return rect.left < other.right && rect.right > other.left && rect.top < other.bottom && rect.bottom > other.top;
                    });
            });
            if (!blockedEvent && !blockedPawn) return;
        }
        const before = livePose.current;
        // 新都事件、所有在场棋子与本人位置共用镜头，预留威力读数。
        const pawnBounds = shintoPawns.map(({ x, y }) => ({ x: x - 108, y: y - 41, w: 216, h: 82 }));
        if (viewer?.locationId !== 'shinto' && originX !== undefined && originY !== undefined)
            pawnBounds.push({ x: originX - 108, y: originY - 41, w: 216, h: 82 });
        if (pawnBounds.length && claimSecondary) pawnBounds.push({ x: claimSecondary.pawnX - 26, y: claimSecondary.pawnY - 26, w: 52, h: 52 });
        const fitted = fitVisibleMapCards(host, before, mapWidth, targets, pawnBounds, true);
        if (cameraChanged(before, fitted)) {
            narrowEventCameraApplied.current = true;
            requestCamera(fitted);
        }
    }, [host, size.w, size.h, core.phase, shintoEventCount, visibleAttackCount, shintoPawns, originX, originY, viewer?.locationId, claimSecondary, shintoMovementTarget, chariotTargetKey, chariotChoiceOpen, requestCamera, defaultPose, mapWidth]);
    const sprites = React.useMemo<MapSceneSprite[]>(() => [
        { id: 'board', textureUrls: getRuntimeImageCandidateUrls('fate-domination/board/fuyuki-city', locale), x: 0, y: 0, width: mapWidth, height: HEIGHT,
            ...(mapWidth < WIDTH && { frame: { x: 0, y: 0, width: mapWidth / WIDTH, height: 1 } }) },
        ...cards.map(card => ({ id: `${card.id}:${card.assetPath}`, textureUrls: getRuntimeImageCandidateUrls(card.assetPath, locale), x: card.x, y: card.y, width: card.w, height: card.h, imageFit: 'contain' as const })),
    ], [cards, locale, mapWidth]);
    return <div className="fd-runtime-map" data-tutorial-id="fate-map" ref={setHost}>
        <PixiMapSceneHost inputElement={host} sprites={sprites} mapWidth={mapWidth} mapHeight={HEIGHT} viewport={pose} viewportRevision={revision} onViewportChange={observeCamera} constrainViewport={constrainViewport} onDisplayViewportChange={project} onManualCameraInteraction={onManualCameraInteraction} onResourceStateChange={state => setMapResourceStatus(state.status)} presentationVersion={cardPresentationVersion} onPresentationReady={onCardsPresented} minimumZoom={.25} maximumZoom={2.5} inertiaEnabled={false} interactive regionSelectionEnabled={false} canvasTestId="fate-pixi-map-canvas" ariaLabel="冬木市地图，可拖动和缩放"/>
        {scoreDock && <FateVictoryTrackDock playerIds={core.playerIds} players={core.players} layout={scoreDock}/>}
        <div ref={overlay} className="fd-runtime-map-overlay" data-moving={moving ? 'true' : undefined} style={{ width: mapWidth, height: HEIGHT }}>
            {changedCardMasks.map(card => <span key={`${card.x}:${card.y}:${card.w}:${card.h}`} className="fd-map-card-transition-mask" data-fate-card-loading aria-hidden="true" style={{left:card.x,top:card.y,width:card.w,height:card.h}}/>)}
            {(['miyama', 'shinto'] as const).map(id => <div key={`battle-${id}`} ref={id === 'miyama' ? miyamaAnchor : shintoAnchor}
                className="fd-fgo-battle-anchor" data-testid={`fate-fgo-anchor-${id}`}
                style={{ left: ROOMS[id].x, top: ROOMS[id].y, width: ROOMS[id].w, height: ROOMS[id].h }} />)}
            {TUTORIAL_MAP_LANDMARKS.filter(({ id }) => !scoreDock || id !== 'battle-track').map(({id,...bounds}) => <span key={id} aria-hidden="true" data-tutorial-id={id === 'battle-track' ? 'fate-victory-track' : undefined} data-tutorial-map-landmark={id} className="fd-runtime-map-landmark" style={bounds}/>) }
            {!scoreDock && <FateVictoryTrack playerIds={core.playerIds} players={core.players}/>}
            {movementOrigin && !moving && MOVEMENT_EXITS[movementOrigin] && <button type="button" className="fd-runtime-movement-exit" aria-label={`从${core.battlefield[movementOrigin].label}开始常规移动`} onClick={onPawn} style={{left:MOVEMENT_EXITS[movementOrigin]!.x,top:MOVEMENT_EXITS[movementOrigin]!.y,width:MOVEMENT_EXITS[movementOrigin]!.w,height:MOVEMENT_EXITS[movementOrigin]!.h}}/>}
            {Object.entries(ROOMS).map(([key, rect]) => {
            const id = key as LocationId;
            const nextSlot = core.phase === 'outpost' ? nextFateDeploymentSlot(core,id) : null;
            const legalSlots = core.phase === 'outpost' ? legalFateDeploymentSlots(core,id) : [];
            const deployment = core.phase === 'outpost';
            const slots = deployment ? DEPLOYMENT_SLOTS[id] : undefined;
            const reconDestination = id === 'recon' && moving;
            const workshopDestination = id === 'workshop' && moving;
            const fieldAttacks = core.battlefieldAttacks?.filter(card => card.locationId === id) ?? [];
            const freeFieldSlots = fieldAttacks.length ? fateFieldAttackSlots(core, id, legalLocations.includes(id) ? legalSlots : [])
                .filter(slot => !obstructedFieldSlots.split(',').includes(`${id}:${slot.index}`)) : [];
            return <React.Fragment key={id}>
                    {slots && nextSlot !== null && <span aria-hidden="true" data-tutorial-id={`fate-deployment-${id}`} style={{position:'absolute',left:slots[nextSlot].x,top:slots[nextSlot].y,width:slots[nextSlot].w,height:slots[nextSlot].h}}/>}
                    {legalLocations.includes(id) && (slots && nextSlot !== null ? slots.map((slot,index) => <React.Fragment key={index}>
                        <button type="button" className={`fd-runtime-location fd-runtime-deployment-slot${canUseLocation(id,index)?'':' is-tutorial-unavailable'}`} data-tutorial-blocked={!canUseLocation(id,index)} disabled={!legalSlots.includes(index)} data-fate-destination={id} data-fate-slot={index} style={{left:slot.pawnX-44,top:slot.pawnY-44,width:88,height:88}} data-testid={index === nextSlot ? `fate-domination-location-${id}` : `fate-domination-slot-${id}-${index}`} aria-label={`部署到${core.battlefield[id].label}第${index+1}点位`} onClick={() => onLocation(id,index)}/></React.Fragment>)
                        : <button type="button"
                            className={`fd-runtime-location${deployment ? ' fd-runtime-deployment-slot' : ''}${reconDestination ? ' fd-runtime-location-recon' : ''}${canUseLocation(id,deployment?null:undefined)?'':' is-tutorial-unavailable'}`}
                            data-tutorial-blocked={!canUseLocation(id,deployment?null:undefined)}
                            data-fate-destination={id} data-fate-slot={deployment ? 'none' : undefined}
                            style={deployment ? { left: rect.x + 705, top: rect.y + 46, width: 88, height: 88 } : { left: rect.x, top: rect.y, width: rect.w, height: rect.h }}
                            data-tutorial-id={deployment ? `fate-deployment-${id}` : `fate-location-${id}`}
                            data-testid={`fate-domination-location-${id}`} aria-label={`选择${core.battlefield[id].label}`}
                            onClick={() => deployment ? onLocation(id, null) : onLocation(id)}>
                            {reconDestination && canUseLocation(id, undefined) && <span
                                className="fd-recon-target-label"
                                style={{ left: rect.pawnX - rect.x, top: reconTargetY - rect.y }}
                            >{core.battlefield[id].label}</span>}
                            {workshopDestination && canUseLocation(id, undefined) && <span
                                className="fd-recon-target-label"
                                style={{ left: rect.w / 2, top: workshopTargetY - rect.y }}
                            >{core.battlefield[id].label}</span>}
                        </button>) }
                    {core.battlefield[id].playerIds.map(playerId => {
                        const { masterId, deploymentSlot, secondaryDeploymentSlot } = core.players[playerId];
                        const { x: pawnX, y: pawnY } = fatePawnPosition(core,id,playerId);
                        const { power, defeated } = projectFatePlayer(core, playerId, viewerId ?? null);
                        const inBattlefield = id === 'miyama' || id === 'shinto';
                        const onTerrain = inBattlefield && deploymentSlot !== null;
                        const secondTerrain = secondaryDeploymentSlot === undefined ? undefined : DEPLOYMENT_SLOTS[id]?.[secondaryDeploymentSlot];
                        const token = fateTokenAsset(masterId);
                        return <React.Fragment key={playerId}>
                            <button type="button" data-fate-drag-source={playerId===movablePlayerId?playerId:undefined} data-tutorial-id={`fate-pawn-${playerId}`} className="fd-runtime-pawn" disabled={playerId !== movablePlayerId} aria-pressed={playerId === movablePlayerId && moving} onClick={onPawn} style={{ left: pawnX, top: pawnY }} aria-label={`玩家${Number(playerId) + 1}位于${core.battlefield[id].label}`} aria-description={defeated ? t('ui.map.defeated') : undefined}>
                                <OptimizedImage draggable={false} src={token} alt={`玩家${Number(playerId)+1}棋子`} />
                                {(inBattlefield || defeated) && <span className={`fd-pawn-power ${onTerrain ? 'is-right' : 'is-left'}${defeated ? ' is-defeated' : ''}`} aria-label={defeated ? undefined : `威力 ${power}`}>
                                    {defeated ? t('ui.map.defeated') : power}
                                </span>}
                            </button>
                            {secondTerrain && <span role="img" className="fd-runtime-pawn fd-terrain-claim" data-fate-terrain-owner={playerId}
                                aria-label={t('ui.map.terrainClaim', { seat: Number(playerId) + 1, location: core.battlefield[id].label })}
                                style={{ left: secondTerrain.pawnX, top: secondTerrain.pawnY }}>
                                <OptimizedImage draggable={false} src={token} alt="" />
                            </span>}
                        </React.Fragment>; })}
                    {fieldAttacks.map((card, index) => {
                        const owner = core.players[card.playerId];
                        const original = projectFateSkillCards(owner, viewerId).find(skill => skill?.id === card.skillId);
                        if (!original) return null;
                        const seat = core.playerIds.indexOf(card.playerId);
                        const label = t('ui.map.fieldAttack', { location: core.battlefield[id].label, name: original.name, seat: seat + 1 });
                        const slot = freeFieldSlots[index];
                        return <button key={`${card.playerId}:${card.skillId}`} type="button" className="fd-runtime-map-card-hit fd-field-attack" data-fate-field-attack={card.skillId}
                            data-fate-field-slot={slot?.index}
                            aria-label={label} onClick={() => onInspect(original.assetPath, original.name)}
                            style={slot ? { left: slot.x, top: slot.y, width: slot.w, height: slot.h }
                                : fateFieldAttackFallbackBounds(id, index - freeFieldSlots.length)}>
                            <OptimizedImage src={original.assetPath} alt="" />
                            <span>{t('ui.map.fieldAttackOwner', { seat: seat + 1 })}</span>
                        </button>;
                    })}
                </React.Fragment>;
        })}
            <span className="fd-event-deck-count fd-situation-deck-count" style={{left:285,top:324}}>{core.situationDeckCount}</span>
            <span className="fd-event-deck-count" style={{left: 285, top: 704}}>{core.eventDeckCount}</span>
            {cards.map(card => {
                const eventId=card.eventId;
                const target=Boolean(eventId && chariotTargetIds.includes(eventId));
                const shintoEvent = card.location === 'shinto' ? '' : undefined;
                if(target && eventId)return <div key={card.id} data-tutorial-id={`fate-chariot-target-${eventId}`} className="fd-map-target-shell group" data-fate-shinto-event={shintoEvent} style={{left:card.x,top:card.y,width:card.w,height:card.h}}>
                    <button type="button" className="fd-runtime-map-card-hit is-chariot-target" style={{left:0,top:0,width:'100%',height:'100%'}} aria-label={`选择事件 ${card.name}`}
                        onPointerDown={event=>targetInspection.handlePointerDown(event,eventId,{asset:card.assetPath,name:card.name})} onPointerMove={event=>targetInspection.handlePointerMove(event,eventId)}
                        onPointerUp={()=>targetInspection.handlePointerUp(eventId)} onPointerCancel={()=>targetInspection.handlePointerUp(eventId)}
                        onContextMenu={event=>{event.preventDefault();onInspect(card.assetPath,card.name);}} onClick={()=>{if(!targetInspection.shouldBlockClick(eventId))chariotTargetSubmitted.current=onChariotTarget?.(eventId)===true;}}/>
                    <CardInspectButton ariaLabel={t('ui.hand.enlargeCard',{name:card.name})} sourceCardId={eventId} buttonSize={`${Math.max(32,32/Math.max(.25,zoomPercent/100))}px`} onInspect={()=>onInspect(card.assetPath,card.name)}/>
                </div>;
                return <button key={card.id} type="button" className="fd-runtime-map-card-hit" data-fate-shinto-event={shintoEvent} style={{ left: card.x, top: card.y, width: card.w, height: card.h }} aria-label={`检视${card.name}`} onClick={() => onInspect(card.assetPath, card.name)}/>;
            })}
        </div>
        <div className="fd-runtime-camera-controls"><span>{zoomPercent}%</span><button type="button" onClick={reset}>{t('ui.map.reset')}</button>{showLoading && <span className="fd-map-loading" role="status">{t('ui.map.loading')}</span>}</div>
    </div>;
}
