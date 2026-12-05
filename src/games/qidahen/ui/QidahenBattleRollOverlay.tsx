import React from 'react';
import { createPortal } from 'react-dom';
import type { QidahenBattleRolls } from '../domain/types';
import { QidahenBattleRollSequence, type QidahenBattleActor } from './QidahenBattleRollSequence';
import { QidahenBattleReport } from './QidahenBattleReport';
import { useTranslation } from 'react-i18next';
import { getHudPortalRoot, UI_Z_INDEX } from '../../../core';
import { routeArmyGroupConnector } from './armyGroupConnector';

export type QidahenBattleDiceFrame = { left: number; top: number; width: number; height: number };
/** 骰盘排座与地图取景共用常驻界面的实际占位。 */
interface Props {
    rolls: QidahenBattleRolls;
    sourceName: string;
    targetName: string;
    sourceRegionId: string | null;
    targetRegionId: string | null;
    committedPieceIds?: readonly string[];
    attacker: QidahenBattleActor;
    defender: QidahenBattleActor;
    onFrameChange: (frame: QidahenBattleDiceFrame | null) => void;
    layoutReady: boolean;
    onComplete: () => void;
}

function measureReportFrame(): QidahenBattleDiceFrame {
    return { left: 8, top: 8, width: Math.max(0, Math.min(620, window.innerWidth - 16)),
        height: Math.max(0, window.innerHeight - 16) };
}

function BattleLayoutReport({ rolls, attacker, defender, onComplete }: Pick<Props, 'rolls' | 'attacker' | 'defender' | 'onComplete'>) {
    const { t } = useTranslation('game-qidahen');
    const [bounds, setBounds] = React.useState(measureReportFrame);
    const contentRef = React.useRef<HTMLDivElement>(null);
    const [scrollable, setScrollable] = React.useState(false);
    React.useLayoutEffect(() => {
        const content = contentRef.current;
        if (!content) return;
        const measure = () => setScrollable(content.scrollHeight > content.clientHeight);
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(content);
        return () => observer.disconnect();
    }, [bounds, rolls, t]);
    React.useLayoutEffect(() => {
        const measure = () => setBounds(measureReportFrame());
        window.addEventListener('resize', measure);
        return () => window.removeEventListener('resize', measure);
    }, []);
    return createPortal(<section role="alert" data-testid="qidahen-battle-layout-report"
        className="fixed flex flex-col overflow-hidden rounded-lg border border-amber-200 bg-[#4e2117] p-3 text-amber-50 [--spacing:4px]"
        style={{ zIndex: UI_Z_INDEX.modalContent, left: bounds.left, top: bounds.top, width: bounds.width, maxHeight: bounds.height }}>
        <header className="flex shrink-0 flex-wrap items-center gap-x-2 text-sm leading-5">
            <span>{attacker.name} → {defender.name}</span><span>{t('board.battleRoll.layoutUnavailable')}</span>
        </header>
        {scrollable ? <p className="shrink-0 text-xs leading-4">{t('board.battleRoll.scrollReport')}</p> : null}
        <div ref={contentRef} tabIndex={0} aria-label={t('board.battleRoll.report')}
            data-testid="qidahen-battle-layout-report-content" className="min-h-0 overflow-y-auto"
            style={{ scrollbarGutter: 'stable', scrollbarColor: '#eadab5 #5a2f20' }}>
            <QidahenBattleReport battleRolls={rolls} compact />
        </div>
        <button type="button" data-testid="qidahen-battle-layout-continue" className="mt-2 min-h-11 shrink-0 rounded border border-amber-200 px-4 py-1 text-sm" onClick={onComplete}>
            {t('board.battleRoll.continueResolution')}
        </button>
    </section>, getHudPortalRoot() ?? document.body);
}

/** 战斗是当前结算主体，在地图空位投掷；双方军队、手牌和常驻HUD保持可见。 */
export function QidahenBattleRollOverlay({ onFrameChange, layoutReady, sourceRegionId, targetRegionId, committedPieceIds = [], ...sequence }: Props) {
    const [frame, setFrame] = React.useState<QidahenBattleDiceFrame | null>(null);
    const [links, setLinks] = React.useState<Array<{ side: string; pieceId: string; points: Array<{ x: number; y: number }> }>>([]);
    const [spaceUnavailable, setSpaceUnavailable] = React.useState(false);
    // 外层以战斗身份挂载；播放开始后，重排只改布局，不卸载物理序列重投。
    const [started, setStarted] = React.useState(false);
    React.useLayoutEffect(() => { if (layoutReady) setStarted(true); }, [layoutReady]);
    React.useLayoutEffect(() => {
        // 本次表现改为战报后由玩家确认退出，窗口恢复不重新挂载并重播骰子。
        if (spaceUnavailable) return;
        const measure = () => {
            const regionIds = new Set([...document.querySelectorAll('[data-qidahen-battle-region-space]')]
                .map(element => element.getAttribute('data-qidahen-battle-region-space')));
            // 人口此时不参与交战决策，不用它占满双方兵牌之间的投掷空地。
            const battleElements = [...document.querySelectorAll('[data-qidahen-map-token-region], [data-qidahen-army-group-region]')]
                .filter(element => regionIds.has(element.getAttribute('data-qidahen-map-token-region') ?? element.getAttribute('data-qidahen-army-group-region')))
            const regions = battleElements.map(element => element.getBoundingClientRect()).filter(rect => rect.width > 0 && rect.height > 0);
            const targetRects = battleElements
                .filter(element => (element.getAttribute('data-qidahen-map-token-region') ?? element.getAttribute('data-qidahen-army-group-region')) === targetRegionId)
                .map(element => element.getBoundingClientRect()).filter(rect => rect.width > 0 && rect.height > 0);
            const targetSpace = [...document.querySelectorAll('[data-qidahen-battle-region-space]')]
                .find(element => element.getAttribute('data-qidahen-battle-region-space') === targetRegionId)?.getBoundingClientRect();
            const focusRects = targetRects.length ? targetRects : targetSpace ? [targetSpace] : regions;
            const battlefield = focusRects.length ? {
                left: Math.min(...focusRects.map(rect => rect.left)), top: Math.min(...focusRects.map(rect => rect.top)),
                right: Math.max(...focusRects.map(rect => rect.right)), bottom: Math.max(...focusRects.map(rect => rect.bottom)),
            } : null;
            const inset = 8;
            const width = Math.min(420, window.innerWidth - inset * 2);
            const height = Math.min(300, window.innerHeight - inset * 2);
            if (width < 240 || height < 220) {
                setFrame(null);
                setSpaceUnavailable(true);
                return;
            }
            const centerX = battlefield ? (battlefield.left + battlefield.right) / 2 : window.innerWidth / 2;
            const centerY = battlefield ? (battlefield.top + battlefield.bottom) / 2 : window.innerHeight / 2;
            const next = {
                left: Math.max(inset, Math.min(centerX - width / 2, window.innerWidth - inset - width)),
                top: Math.max(inset, Math.min(centerY - height / 2, window.innerHeight - inset - height)),
                width,
                height,
            };
            setFrame(current => current && current.left === next.left && current.top === next.top && current.width === next.width && current.height === next.height ? current : next);
        };
        measure();
        let measurementFrame = 0;
        const scheduleMeasure = () => {
            window.cancelAnimationFrame(measurementFrame);
            measurementFrame = window.requestAnimationFrame(measure);
        };
        const mutationObserver = new MutationObserver(scheduleMeasure);
        mutationObserver.observe(document.body, { childList: true, subtree: true });
        const mapTransformObserver = new MutationObserver(scheduleMeasure);
        const mapContent = document.querySelector('[data-testid="qidahen-map-content"]');
        if (mapContent) mapTransformObserver.observe(mapContent, { attributes: true, attributeFilter: ['style'] });
        const resizeObserver = new ResizeObserver(scheduleMeasure);
        const mapLayer = document.querySelector('[data-testid="qidahen-map-layer"]');
        if (mapLayer) resizeObserver.observe(mapLayer);
        window.addEventListener('resize', scheduleMeasure);
        document.addEventListener('scroll', scheduleMeasure, true);
        return () => {
            window.removeEventListener('resize', scheduleMeasure);
            document.removeEventListener('scroll', scheduleMeasure, true);
            window.cancelAnimationFrame(measurementFrame);
            mutationObserver.disconnect(); mapTransformObserver.disconnect(); resizeObserver.disconnect();
        };
    }, [spaceUnavailable, targetRegionId]);
    React.useLayoutEffect(() => {
        if (!frame || spaceUnavailable) return;
        const measure = () => {
            const root = document.querySelector('[data-testid="qidahen-battle-roll-sequence"]');
            const damage = root?.getAttribute('data-battle-roll-state') === 'damage';
            const phase = root?.getAttribute('data-battle-roll-phase');
            const stage = sequence.rolls.stages.find(item => item.phase === phase);
            const next = (['attacker', 'defender'] as const).flatMap(side => {
                const label = root?.querySelector(damage ? `[data-testid="qidahen-battle-result-${side}"]` : `[data-qidahen-battle-label="${side}"]`);
                if (!label) return [];
                const targetSide = damage ? (side === 'attacker' ? 'defender' : 'attacker') : side;
                const pieceIds = new Set(targetSide === 'attacker'
                    ? [...committedPieceIds, ...Object.keys(sequence.rolls.attackerMorale.remainingLevels)]
                    : Object.keys(sequence.rolls.defenderMorale.remainingLevels));
                if (!pieceIds.size) return [];
                const from = label.getBoundingClientRect();
                const cx = (from.left + from.right) / 2, cy = (from.top + from.bottom) / 2;
                const kinds = new Set<string>((targetSide === 'attacker' ? stage?.attackerRolls : stage?.defenderRolls)?.map(roll => roll.troopKind) ?? []);
                const mapPieces = [...document.querySelectorAll('[data-qidahen-map-token-type="army"]')];
                const pieces = mapPieces
                    .filter(element => pieceIds.has(element.getAttribute('data-qidahen-map-piece-id') ?? ''));
                const phasePieces = pieces.filter(element => kinds.has(element.getAttribute('data-qidahen-map-token-troop-kind') ?? ''));
                const mapObstacles = [...mapPieces, ...document.querySelectorAll('[data-qidahen-map-population-region], [data-testid^="qidahen-army-stack-count-"]')]
                    .map(element => element.getBoundingClientRect()).filter(rect => rect.width > 0 && rect.height > 0);
                const targets = (phasePieces.length ? phasePieces : pieces)
                    .map(element => ({ rect: element.getBoundingClientRect(), pieceId: element.getAttribute('data-qidahen-map-piece-id')! }))
                    .filter(({ rect }) => rect.width > 0 && rect.height > 0)
                    .flatMap(({ rect, pieceId }) => [
                        { x: rect.left, y: (rect.top + rect.bottom) / 2, dx: -8, dy: 0, pieceId },
                        { x: rect.right, y: (rect.top + rect.bottom) / 2, dx: 8, dy: 0, pieceId },
                        { x: (rect.left + rect.right) / 2, y: rect.top, dx: 0, dy: -8, pieceId },
                        { x: (rect.left + rect.right) / 2, y: rect.bottom, dx: 0, dy: 8, pieceId },
                    ])
                    .sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy));
                const obstacles = [...(root?.querySelectorAll('[data-qidahen-battle-label], [data-testid^="qidahen-battle-result-"]') ?? [])]
                    .filter(element => element !== label && !label.contains(element) && !element.contains(label))
                    .filter(element => { const style = getComputedStyle(element); return style.visibility !== 'hidden' && style.display !== 'none'; })
                    .map(element => element.getBoundingClientRect()).filter(rect => rect.width > 0 && rect.height > 0);
                for (const target of targets) {
                    const approach = { x: target.x + target.dx, y: target.y + target.dy };
                    const dx = approach.x - cx, dy = approach.y - cy;
                    const edge = Math.min(dx === 0 ? Infinity : from.width / 2 / Math.abs(dx), dy === 0 ? Infinity : from.height / 2 / Math.abs(dy), 1);
                    const start = { x: cx + dx * edge, y: cy + dy * edge };
                    const points = routeArmyGroupConnector(start, approach, [...obstacles, ...mapObstacles]);
                    if (points) return [{ side: targetSide, pieceId: target.pieceId, points: [...points, { x: target.x, y: target.y }] }];
                }
                return [];
            });
            setLinks(current => JSON.stringify(current) === JSON.stringify(next) ? current : next);
        };
        let scheduled = 0;
        const schedule = () => { cancelAnimationFrame(scheduled); scheduled = requestAnimationFrame(measure); };
        const observer = new MutationObserver(schedule);
        observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-battle-roll-state', 'data-battle-roll-phase'] });
        schedule();
        return () => { cancelAnimationFrame(scheduled); observer.disconnect(); };
    }, [frame, sourceRegionId, targetRegionId, spaceUnavailable, committedPieceIds, sequence.rolls]);
    React.useLayoutEffect(() => { onFrameChange(frame); }, [frame, onFrameChange]);
    React.useLayoutEffect(() => () => onFrameChange(null), [onFrameChange]);
    if (spaceUnavailable) return <BattleLayoutReport {...sequence} />;
    return frame ? createPortal(<><svg aria-hidden="true" className="pointer-events-none fixed inset-0 z-[169] h-full w-full">
        {links.map((link, index) => {
            const points = link.points.map(point => `${point.x},${point.y}`).join(' '), end = link.points[link.points.length - 1];
            return <g key={index} data-qidahen-battle-link-side={link.side} data-qidahen-battle-link-piece-id={link.pieceId}><polyline points={points} fill="none" stroke="#2a160b" strokeWidth="5" /><polyline points={points} fill="none" stroke="#f6d48b" strokeWidth="2" /><circle cx={end.x} cy={end.y} r="4" fill="#f6d48b" stroke="#2a160b" /></g>;
        })}
    </svg><div data-testid="qidahen-battle-roll-overlay" className="pointer-events-none fixed z-[170] [--spacing:4px]"
        style={{ left: frame.left, top: frame.top, width: frame.width, height: frame.height, '--qidahen-battle-panel-height': `${frame.height}px` } as React.CSSProperties}>
        {started ? <QidahenBattleRollSequence {...sequence} /> : null}
    </div></>, document.body) : null;
}
