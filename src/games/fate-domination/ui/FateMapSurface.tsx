import { canViewFateHiddenShinto, projectFateSkillCards } from '../domain/playerView';
import { constrainFateTableCamera, fitFateTableCamera, resizeFateTableCamera } from './tableCameraLayout';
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
import { FateVictoryTrack } from './FateVictoryTrack';
import { FATE_BOARD_SIZE, FATE_VICTORY_TRACK_LEFT, FATE_DEPLOYMENT_SLOTS as DEPLOYMENT_SLOTS, FATE_MAP_ROOMS as ROOMS, fateFieldAttackFallbackBounds, fateFieldAttackSlots, fatePawnPosition } from './fateMapGeometry';
const { width: WIDTH, height: HEIGHT } = FATE_BOARD_SIZE;
// Printed E movement-cost/arrow rectangles, measured on the original Fuyuki board.
const MOVEMENT_EXITS: Partial<Record<LocationId, {x:number;y:number;w:number;h:number}>> = {
    workshop:{x:1216,y:318,w:199,h:51},
    miyama:{x:1216,y:697,w:199,h:53},
    shinto:{x:1216,y:1077,w:199,h:53},
};
// Victory-track anchor covers the printed track on the board for tutorial focus/highlighting.
const VICTORY_TRACK_ANCHOR = { left: FATE_VICTORY_TRACK_LEFT, top: 0, width: WIDTH - FATE_VICTORY_TRACK_LEFT, height: HEIGHT };
interface Props {
    core: FateDominationCore;
    locale: string;
    viewerId?: string | null;
    movablePlayerId?: string | null;
    moving?: boolean;
    movementOrigin?: LocationId | null;
    onPawn?: () => void;
    legalLocations: readonly LocationId[];
    onLocation: (id: LocationId, slot?:number|null) => void;
    canUseLocation?: (id:LocationId,slot?:number|null)=>boolean;
    onInspect: (assetPath: string, name: string) => void;
    onBattleAnchorChange?: (locationId: LocationId, element: HTMLDivElement | null) => void;
    chariotTargetIds?: readonly string[];
    onChariotTarget?: (id:string)=>boolean;
}
/** Shared Pixi camera owns world transforms. Accessible controls consume that displayed pose. */
export function FateMapSurface({ core, locale, viewerId, legalLocations, onLocation, canUseLocation=()=>true, onInspect, movablePlayerId, moving, onPawn, movementOrigin, onBattleAnchorChange, chariotTargetIds=[], onChariotTarget }: Props) {
    const { t } = useTranslation('game-fate-domination');
    const targetInspection=useTouchLongPress<string,{asset:string;name:string}>({enabled:true,durationMs:500,moveCancelPx:10,clickBlockMs:500,onLongPress:(_id,card)=>onInspect(card.asset,card.name)});
    const canInspectHiddenShinto=canViewFateHiddenShinto(core,viewerId);
    const [host, setHost] = React.useState<HTMLDivElement | null>(null);
    const overlay = React.useRef<HTMLDivElement>(null);
    const miyamaAnchor = React.useCallback((element: HTMLDivElement | null) => onBattleAnchorChange?.('miyama', element), [onBattleAnchorChange]);
    const shintoAnchor = React.useCallback((element: HTMLDivElement | null) => onBattleAnchorChange?.('shinto', element), [onBattleAnchorChange]);
    const [size, setSize] = React.useState({ w: 0, h: 0 });
    const mapWidth = WIDTH;
    const defaultViewWidth = size.w;
    const defaultPose = React.useMemo(() => fitFateTableCamera(defaultViewWidth, size.h, mapWidth, HEIGHT), [defaultViewWidth, size.h, mapWidth]);
    const [{pose, revision}, setCameraRequest] = React.useState({
        pose: { zoom: .65, panX: 0, panY: 0 }, revision: 0,
    });
    const livePose = React.useRef(pose);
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
    const previousFit = React.useRef<MapViewportState | null>(null);
    const reset = React.useCallback(() => {
        if (!size.w || !size.h) return;
        requestCamera(defaultPose);
    }, [size, requestCamera, defaultPose]);
    React.useLayoutEffect(() => {
        if (!host) return;
        const measure = () => setSize({ w: host.clientWidth, h: host.clientHeight });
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
            requestCamera(constrainViewport(resizeFateTableCamera(livePose.current, before, nextFit)));
        }
    }, [size, defaultPose, constrainViewport, requestCamera]);
    const project = React.useCallback((display: MapViewportState) => {
        if (overlay.current)
            overlay.current.style.transform = `translate(${display.panX}px, ${display.panY}px) scale(${display.zoom})`;
    }, []);
    const reconTargetY = ROOMS.recon.y + 80;
    const workshopTargetY = ROOMS.workshop.y + ROOMS.workshop.h - 50;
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
    const sprites = React.useMemo<MapSceneSprite[]>(() => [
        { id: 'board', textureUrls: getRuntimeImageCandidateUrls('fate-domination/board/fuyuki-city', locale), x: 0, y: 0, width: WIDTH, height: HEIGHT },
        ...cards.map(card => ({ id: `${card.id}:${card.assetPath}`, textureUrls: getRuntimeImageCandidateUrls(card.assetPath, locale), x: card.x, y: card.y, width: card.w, height: card.h, imageFit: 'contain' as const })),
    ], [cards, locale]);
    return <div className="fd-runtime-map" data-tutorial-id="fate-map" ref={setHost}>
        <PixiMapSceneHost inputElement={host} sprites={sprites} mapWidth={mapWidth} mapHeight={HEIGHT} viewport={pose} viewportRevision={revision} onViewportChange={observeCamera} constrainViewport={constrainViewport} onDisplayViewportChange={project} onResourceStateChange={state => setMapResourceStatus(state.status)} presentationVersion={cardPresentationVersion} onPresentationReady={onCardsPresented} minimumZoom={.25} maximumZoom={2.5} inertiaEnabled={false} interactive regionSelectionEnabled={false} canvasTestId="fate-pixi-map-canvas" ariaLabel="冬木市地图，可拖动和缩放"/>
        <div ref={overlay} className="fd-runtime-map-overlay" data-moving={moving ? 'true' : undefined} style={{ width: mapWidth, height: HEIGHT }}>
            {changedCardMasks.map(card => <span key={`${card.x}:${card.y}:${card.w}:${card.h}`} className="fd-map-card-transition-mask" data-fate-card-loading aria-hidden="true" style={{left:card.x,top:card.y,width:card.w,height:card.h}}/>)}
            {(['miyama', 'shinto'] as const).map(id => <div key={`battle-${id}`} ref={id === 'miyama' ? miyamaAnchor : shintoAnchor}
                className="fd-fgo-battle-anchor" data-testid={`fate-fgo-anchor-${id}`}
                style={{ left: ROOMS[id].x, top: ROOMS[id].y, width: ROOMS[id].w, height: ROOMS[id].h }} />)}
            <span aria-hidden="true" data-tutorial-id="fate-victory-track" data-tutorial-map-landmark="battle-track" className="fd-runtime-map-landmark" style={VICTORY_TRACK_ANCHOR}/>
            <FateVictoryTrack playerIds={core.playerIds} players={core.players}/>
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
            const freeFieldSlots = fieldAttacks.length ? fateFieldAttackSlots(core, id, legalLocations.includes(id) ? legalSlots : []) : [];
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
                        onContextMenu={event=>{event.preventDefault();onInspect(card.assetPath,card.name);}} onClick={()=>{if(!targetInspection.shouldBlockClick(eventId))onChariotTarget?.(eventId);}}/>
                    <CardInspectButton ariaLabel={t('ui.hand.enlargeCard',{name:card.name})} sourceCardId={eventId} buttonSize={`${Math.max(32,32/Math.max(.25,zoomPercent/100))}px`} onInspect={()=>onInspect(card.assetPath,card.name)}/>
                </div>;
                return <button key={card.id} type="button" className="fd-runtime-map-card-hit" data-fate-shinto-event={shintoEvent} style={{ left: card.x, top: card.y, width: card.w, height: card.h }} aria-label={`检视${card.name}`} onClick={() => onInspect(card.assetPath, card.name)}/>;
            })}
        </div>
        <div className="fd-runtime-camera-controls"><span>{zoomPercent}%</span><button type="button" onClick={reset}>{t('ui.map.reset')}</button>{showLoading && <span className="fd-map-loading" role="status">{t('ui.map.loading')}</span>}</div>
    </div>;
}
