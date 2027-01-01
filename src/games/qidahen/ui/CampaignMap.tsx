import React from 'react';
import { districtField } from './campaignAtlas';
import { useTranslation } from 'react-i18next';
import type { QidahenCore } from '../domain/types';
import { OptimizedImage } from '../../../components/common/media/OptimizedImage';
import { QIDAHEN_MAP_HEIGHT as H, QIDAHEN_MAP_WIDTH as W } from './mapRegions';
import { initialOrbit, pickGround, projectGround, type CampaignLens } from './campaignTerrain';
import type { FieldFigure, mountCampaignScene } from './campaignScene';

import type { BlockOrder } from './opponentPlayback';

function stageBlocks(before:readonly FieldFigure[],after:readonly FieldFigure[],orders:BlockOrder[]){
    const staged=[...after];
    for(const order of orders){
        const {from,to,faction,count,turns}=order;
        if (order.arrivals && to) {
            const slots = after.filter(f => f.region === to && f.faction === faction);
            const arrivals = slots.filter(f => f.pieceId && order.arrivals?.includes(f.pieceId));
            // 增援并入旧兵堆时保留下层兵牌。新堆只绘制移动中的棋子，避免先闪现终态。
            const destinations = arrivals.length ? arrivals : slots.slice(-1);
            let remaining = count;
            for (const dest of destinations) {
                const n = dest === destinations.at(-1) ? remaining : 1;
                const merge = (dest.count ?? 1) > n;
                if (!merge && staged.includes(dest)) staged.splice(staged.indexOf(dest), 1);
                for (let i = 0; i < n; i++) staged.push({ ...dest, travel: {
                    kind: 'raise', x: dest.x, y: dest.y, turns: 0, index: count - remaining + i,
                    count, split: false, merge,
                } });
                remaining -= n;
                if (!remaining) break;
            }
            continue;
        }
        const start=from?before.find(f=>f.region===from&&f.faction===faction):undefined;
        const end=to?after.find(f=>f.region===to&&f.faction===faction):undefined;
        if((from&&!start)||(to&&!end))continue;
        const block=start??end;
        if(!block)continue;
        const merge=end && (end.count??1)>count;
        if(end&&!merge&&staged.includes(end))staged.splice(staged.indexOf(end),1);
        for(let index=0;index<count;index++){
            staged.push({...block,travel:{
                kind:turns?'turn':!from?'raise':!to?'remove':'march',
                x:end?.x??block.x,y:end?.y??block.y,turns:turns??0,index,count,
                split:!!start&&(start.count??1)>count,merge:!!merge,
            }});
        }
    }
    return staged;
}

export type CampaignView = 'terrain' | 'control';

const controlColors = {
    ming: [222, 122, 97],
    mongol: [227, 186, 74],
    jin: [126, 148, 210],
    neutral: [179, 181, 155],
} as const;
function ControlMap({
    ownership,
    regions,
    ink,
    redraw,
}: {
    ownership: readonly (string | null)[];
    ink: React.RefObject<HTMLCanvasElement | null>;
    redraw: () => void;
    regions: QidahenCore['regions'];
}) {
    const ref = ink;
    const controllerKey = JSON.stringify(regions.map((r) => [r.id, r.controller]));
    React.useLayoutEffect(() => {
        const ctx = ref.current!.getContext('2d')!;
        const pixels = ctx.createImageData(W, H);
        const owners = new Map<string, keyof typeof controlColors>(JSON.parse(controllerKey));
        for (let i = 0; i < ownership.length; i++) {
            const id = ownership[i];
            if (!id) continue;
            const side = owners.get(id);
            if (!side) continue;
            const color = controlColors[side];
            const alpha = 255;
            pixels.data[i * 4] = color[0];
            pixels.data[i * 4 + 1] = color[1];
            pixels.data[i * 4 + 2] = color[2];
            pixels.data[i * 4 + 3] = alpha;
        }
        ctx.putImageData(pixels, 0, 0);
        redraw();
    }, [ownership, controllerKey, redraw, ref]);
    return (
        <canvas
            ref={ref}
            aria-hidden
            width={W}
            height={H}
            className="pointer-events-none absolute inset-0 h-full w-full opacity-0"
            data-testid="qidahen-control-map"
        />
    );
}

import type { CampaignPopulation } from './campaignLayout';
type CampaignProps = {
    orderClock?: import('./opponentPlayback').OrderClock;
    engagement?: import('./campaignBattle').Engagement;
    population?: readonly CampaignPopulation[];
    src: string;
    locale?: string;
    lens?: CampaignLens;
    figures?: readonly FieldFigure[];
    ink?: React.RefObject<HTMLCanvasElement | null>;
    feedback?: React.RefObject<HTMLCanvasElement | null>;
    mapScale?: number;
    motion?: React.MutableRefObject<((next:CampaignLens|null)=>void)|null>;
    refresh?: React.MutableRefObject<(() => void) | null>;
    onUnavailable?: (lost: boolean) => void;
    targets?: readonly [string, number][];
    hoveredId?: string | null;
    view: CampaignView;
    regions: QidahenCore['regions'];
    fortifications: QidahenCore['fortifications'];
    ownership: readonly (string | null)[] | null;
};

const backdrop = { ...initialOrbit, x: W / 2, y: H / 2, width: W, height: H };
const noPopulation: readonly CampaignPopulation[] = [];
const noTargets: [string, number][] = [];
const noArmies: FieldFigure[] = [];
export function CampaignMap({
    src,
    locale,
    lens = backdrop,
    figures = noArmies, orderClock,
    engagement,
    population = noPopulation,
    ink,
    feedback,
    refresh,
    motion,
    mapScale=1,
    view,
    targets = noTargets,
    hoveredId = null,
    regions,
    fortifications,
    ownership,
    onUnavailable,
}: CampaignProps) {
    const { t } = useTranslation('game-qidahen');
    const [unavailable, setUnavailable] = React.useState(false);
    const ref = React.useRef<HTMLCanvasElement>(null);
    const control = React.useRef<HTMLCanvasElement>(null);
    const scene = React.useRef<ReturnType<typeof mountCampaignScene>>(null);
    // 镜头对准后保留原堆的真实排布。目标使用落定后的排布，避免飞向地名或重新猜位置。
    const origin=React.useRef({figures,population});
    React.useLayoutEffect(()=>{ if(!orderClock)origin.current={figures,population}; },[orderClock,figures,population]);
    if(orderClock){
        figures=stageBlocks(origin.current.figures,figures,orderClock.blocks);
        // 减员时保留原阵列至离场结束，避免最后一枚棋子提前消失。
        const departing = origin.current.population.filter(p => orderClock.census[p.regionId] < 0);
        population = [...population.filter(p => !departing.some(old => old.regionId === p.regionId)), ...departing];
    }
    const formKey = JSON.stringify(figures);
    // 平移/旋转过程中，兵棋与悬停触发的重绘也必须使用当前帧镜头。
    const liveLens = React.useRef<CampaignLens | null>(null);
    const latest = React.useRef({ lens, figures, formKey, population });
    const currentClock=React.useRef(orderClock);
    const ruins = fortifications
        .filter((f) => f.ruined)
        .map((f) => f.id)
        .join('|');
    const latestRuins = React.useRef(ruins);
    latestRuins.current = ruins;
    React.useLayoutEffect(() => {
        scene.current?.setRuins(ruins);
        scene.current?.draw(latest.current.lens);
    }, [ruins]);
    const field = React.useMemo(() => (ownership ? districtField(ownership) : null), [ownership]);
    const currentDisplay = React.useRef({ field, hoveredId, view, targets });
    currentDisplay.current = { field, hoveredId, view, targets };
    // 战后同一次提交会同时恢复势力、军队、人口和镜头。等这些变化都就位再提交一张地图。
    const requested = React.useRef<number | null>(null);
    const requestDraw = React.useCallback(() => {
        if (requested.current !== null) return;
        requested.current = requestAnimationFrame(() => {
            requested.current = null;
            scene.current?.draw(liveLens.current ?? latest.current.lens);
        });
    }, []);
    React.useLayoutEffect(
        () => () => {
            if (requested.current !== null) cancelAnimationFrame(requested.current);
            requested.current = null;
        },
        [],
    );
    const redraw = React.useCallback(() => {
        scene.current?.updateInk(ink?.current, feedback?.current);
        requestDraw();
    }, [ink, feedback, requestDraw]);
    const paint = React.useCallback(() => {
        const display = currentDisplay.current;
        scene.current?.setDistricts(display.field);
        scene.current?.setControl(display.view === 'control' ? control.current : null);
        scene.current?.select(display.targets);
        scene.current?.hover(display.hoveredId);
        requestDraw();
    }, [requestDraw]);
    React.useLayoutEffect(() => {
        if (view === 'terrain') paint();
    }, [field, view, paint]);
    React.useLayoutEffect(() => {
        scene.current?.select(targets);
        scene.current?.hover(hoveredId);
        requestDraw();
    }, [hoveredId, targets, requestDraw]);
    React.useLayoutEffect(() => {
        if (refresh) refresh.current = redraw;
        redraw();
        return () => {
            if (refresh) refresh.current = null;
        };
    }, [view, refresh, redraw]);
    React.useLayoutEffect(() => {
        const changed = latest.current.formKey !== formKey;
        if (changed) scene.current?.updateArmy(figures);
        const censusChanged = latest.current.population !== population;
        if (censusChanged) scene.current?.updatePopulation(population);
        if (!changed && !censusChanged && latest.current.lens === lens) return;
        latest.current = { lens, figures, formKey, population };
        requestDraw();
    }, [lens, figures, formKey, population, requestDraw]);
    React.useLayoutEffect(()=>{
        currentClock.current=orderClock;
        scene.current?.setClock(orderClock);
        let handle=0;
        const tick=()=>{
            if(requested.current===null)scene.current?.draw(liveLens.current ?? latest.current.lens);
            if(orderClock?.playing && orderClock.progress()<1)handle=requestAnimationFrame(tick);
        };
        if(orderClock)handle=requestAnimationFrame(tick);
        else requestDraw();
        return ()=>cancelAnimationFrame(handle);
    },[orderClock,requestDraw,unavailable]);
    // 拖动期间复用已经排好的地名和兵棋，只更新相机与屏幕投影。松手后重新做一次避让。
    React.useLayoutEffect(()=>{
        const canvas=ref.current, root=canvas?.parentElement;
        if(!motion || !canvas || !root || unavailable || engagement) return;
        const marks=new Map<HTMLElement,{x:number;y:number;ground:{x:number;y:number};transform:string}>();
        let moving=false;
        const clear=()=>{
            if(!moving)return;
            moving=false;
            liveLens.current=null;
            for(const [node,p] of marks)node.style.transform=p.transform;
            marks.clear();
            root.style.translate='';
            canvas.style.translate='';
        };
        motion.current=(next)=>{
            const renderer=scene.current;
            if(!next || !renderer){clear();requestDraw();return;}
            if(requested.current!==null){cancelAnimationFrame(requested.current);requested.current=null;}
            moving=true;
            const base=latest.current.lens;
            const rotate=next.yaw!==base.yaw || next.tilt!==base.tilt;
            if(rotate && !marks.size){
                root.querySelectorAll<HTMLElement>('[data-qh-label],[data-qidahen-map-token-type],[data-qidahen-map-population]').forEach(node=>{
                    const x=node.offsetLeft,y=node.offsetTop;
                    marks.set(node,{x,y,ground:pickGround(base,{x,y}),transform:node.style.transform});
                });
            }
            const u=base.x-next.x,v=base.y-next.y;
            const c=Math.cos(next.yaw),s=Math.sin(next.yaw);
            const dx=c*u-s*v,dy=(s*u+c*v)*Math.cos(next.tilt);
            // 内容层自身已经缩放；translate 在父坐标系内，画布则反向补偿。
            const ratio=mapScale;
            root.style.translate=rotate?'':dx*ratio+'px '+dy*ratio+'px';
            canvas.style.translate=rotate?'':-dx+'px '+-dy+'px';
            for(const [node,p] of marks){
                const pos=projectGround(next,p.ground);
                node.style.transform='translate('+ (pos.x-p.x)+'px,'+(pos.y-p.y)+'px) '+p.transform;
            }
            liveLens.current=next;
            renderer.draw(next);
        };
        return ()=>{clear();motion.current=null;};
    },[motion,mapScale,lens,engagement,unavailable,requestDraw]);
    const combat = React.useRef(engagement);
    React.useLayoutEffect(() => {
        combat.current = engagement;
        scene.current?.setEngagement(engagement, latest.current.lens);
        requestDraw();
        if (!engagement || unavailable) return;
        let frame = 0,
            last = 0;
        const start = performance.now();
        let previousIndex = -1,
            previousMove = 0,
            previousImpact = 0,
            wasAnimating = true;
        const tick = (now: number) => {
            const { index, movingAt, impactAt, reduced } = engagement;
            const changed = index !== previousIndex || movingAt !== previousMove || impactAt !== previousImpact;
            const animating =
                !reduced &&
                (now - start < 665 ||
                    (impactAt
                        ? now - impactAt < (index === engagement.stages.length - 1 ? 1540 : 1060)
                        : movingAt > 0 && now - movingAt < 1250));
            // 骰子仍在自己的画布上滚动时，静止地形与待命兵不必每帧重画。
            if ((changed || animating || wasAnimating) && now - last >= 1000 / 60 - 1) {
                if (requested.current === null) scene.current?.draw(liveLens.current ?? latest.current.lens);
                last = now;
                previousIndex = index;
                previousMove = movingAt;
                previousImpact = impactAt;
                wasAnimating = animating;
            }
            frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(frame);
    }, [engagement, unavailable, requestDraw]);
    React.useEffect(() => {
        const canvas = ref.current!;
        let disposed = false;
        const fallback = (lost: boolean) => {
            canvas.dataset.rendered = String(!lost);
            setUnavailable(lost);
            onUnavailable?.(lost);
        };
        const lost = (event: Event) => {
            event.preventDefault();
            fallback(true);
        };
        const start = async () => {
            try {
                const { mountCampaignScene } = await import('./campaignScene');
                if (disposed) return;
                scene.current?.dispose();
                scene.current = mountCampaignScene(canvas, latestRuins.current);
                if (!scene.current) {
                    fallback(true);
                    return;
                }
                scene.current.setClock(currentClock.current);
                scene.current.updateArmy(latest.current.figures);
                scene.current.updatePopulation(latest.current.population);
                scene.current.setEngagement(combat.current, latest.current.lens);
                scene.current.updateInk(ink?.current, feedback?.current);
                // 初始/恢复帧必须在宣布就绪前完成，避免只有地名和手牌先出现。
                paint();
                scene.current.draw(liveLens.current ?? latest.current.lens);
                fallback(false);
            } catch (error) {
                if (disposed) return;
                console.error('七大恨三维战场初始化失败', error);
                fallback(true);
            }
        };
        const resize = new ResizeObserver(requestDraw);
        resize.observe(canvas);
        document.addEventListener('visibilitychange', requestDraw);
        window.addEventListener('pageshow', requestDraw);
        canvas.addEventListener('webglcontextlost', lost);
        canvas.addEventListener('webglcontextrestored', start);
        void start();
        return () => {
            disposed = true;
            resize.disconnect();
            document.removeEventListener('visibilitychange', requestDraw);
            window.removeEventListener('pageshow', requestDraw);
            canvas.removeEventListener('webglcontextlost', lost);
            canvas.removeEventListener('webglcontextrestored', start);
            scene.current?.dispose();
            scene.current = null;
        };
    }, [redraw, onUnavailable, ink, feedback, paint, requestDraw]);
    return (
        <>
            <canvas
                data-testid="qidahen-campaign-relief"
                data-highlight-region={hoveredId ?? ''}
                ref={ref}
                aria-label={t('board.map.mainMapAlt')}
                className="pointer-events-none absolute"
                style={{
                    left: lens.x - lens.width / 2,
                    top: lens.y - lens.height / 2,
                    width: lens.width,
                    height: lens.height,
                    visibility: unavailable ? 'hidden' : undefined,
                }}
            />
            {view === 'control' && ownership && (
                <ControlMap ownership={ownership} regions={regions} ink={control} redraw={paint} />
            )}
            {unavailable && (
                <>
                    <OptimizedImage
                        src={src}
                        locale={locale}
                        alt={t('board.map.mainMapAlt')}
                        className="pointer-events-none absolute inset-0 h-full w-full"
                        data-testid="qidahen-main-map-image"
                        draggable={false}
                        placeholder={false}
                    />
                    <span
                        role="status"
                        className="absolute left-1/2 top-1/2 bg-black/80 px-3 py-1 text-white pointer-events-none"
                    >
                        {t('board.map.webglUnavailable')}
                    </span>
                </>
            )}
        </>
    );
}
