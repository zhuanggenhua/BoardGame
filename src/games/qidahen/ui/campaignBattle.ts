import type { QidahenBattleRolls, QidahenMapToken, QidahenTroopKind } from '../domain/types';
import { getQidahenPrintedLevel } from '../domain/troopCompat';
import { QIDAHEN_MAP_WIDTH as W, QIDAHEN_MAP_HEIGHT as H } from './mapRegions';

export type BattleSide = 'attacker' | 'defender';
type Stage = QidahenBattleRolls['stages'][number];
export type FieldUnit = {
    id: string;
    side: BattleSide;
    kind: QidahenTroopKind;
    imageSrc:string;
    level?: number;
    faction: QidahenMapToken['faction'];
    x: number;
    y: number;
    tag?: HTMLElement | null;
};
export type Engagement = {
    units: FieldUnit[];
    stages: Stage[];
    rolls: QidahenBattleRolls;
    index: number;
    movingAt: number;
    impactAt: number;
    holdForInput?: boolean;
    guided?: boolean;
    reduced: boolean;
};

// 秒。镜头、棋子和教学用同一个落弹时刻，普通对局在阶段停留时间内完成。
export const flightSeconds = (stage: Stage) => stage.phase === 'artillery' ? 0.36 : 0;
export const lessonBeat = 1.65;
export function guidedDuration(field: Engagement) {
    const stage = field.stages[field.index];
    return 1000 * (flightSeconds(stage) + Math.max(1, stage.attackerDamage, stage.defenderDamage) * lessonBeat);
}
export function lossFrame(from: number, to: number, elapsed: number, guided: boolean) {
    const count = from - to;
    if (elapsed < 0 || count <= 0) return { rank: from, turn: 0, fall: 0 };
    const duration = guided ? lessonBeat : 0.68 / count;
    const step = Math.min(count - 1, Math.floor(elapsed / duration));
    const progress = Math.min(1, (elapsed - step * duration) / Math.min(0.58, duration * 0.83));
    const smooth = progress * progress * (3 - 2 * progress);
    const rank = from - step;
    return { rank: progress === 1 ? rank - 1 : rank,
        turn: rank > 1 && progress < 1 ? -smooth * Math.PI / 2 : 0,
        fall: rank === 1 ? smooth : 0 };
}

// 画布逐帧读取同一个战斗对象。切换阶段时清空上一阶段的两个时间戳。
export function beginFieldStage(field: Engagement, index: number, guided: boolean) {
    field.guided = guided;
    field.index = index;
    field.movingAt = field.impactAt = 0;
}

export function markFieldCue(field: Engagement, cue: 'roll' | 'strike') {
    if (cue === 'roll') field.movingAt = performance.now();
    else field.impactAt = performance.now();
}

export function setFieldHold(field: Engagement, hold: boolean) {
    field.holdForInput = hold;
}

export function makeEngagement(
    rolls: QidahenBattleRolls,
    roster: Record<BattleSide, readonly QidahenMapToken[]> & { levels: ReadonlyMap<string, number> },
    reduced: boolean,
): Engagement {
    const units: FieldUnit[] = [];
    const stages = rolls.stages.filter((s) => s.attackerRolls.length + s.defenderRolls.length > 0);
    const included = new Set<string>();
    for (const side of ['attacker', 'defender'] as const) {
        for (const token of roster[side]) {
            const id = token.pieceId;
            if (!id || !token.troopKind || !token.imageSrc || included.has(id)) continue;
            included.add(id);
            units.push({
                id,
                side,
                kind: token.troopKind,
                imageSrc: token.imageSrc,
                level: roster.levels.get(id) ?? getQidahenPrintedLevel(token.rotationDeg),
                faction: token.faction,
                x: token.x * W,
                y: token.y * H,
            });
        }
    }
    return { units, rolls, stages, index: 0, movingAt: 0, impactAt: 0, reduced };
}

export function strikeKind(stage: Stage, unit: FieldUnit) {
    const dice = unit.side === 'attacker' ? stage.attackerRolls : stage.defenderRolls;
    return dice.find((d) => d.pieceId === unit.id)?.troopKind;
}

// 旧存档只有最终士气。中间段绝不提前揭示末段损失。
export function fieldLevel(field: Engagement, unit: FieldUnit, through: number) {
    if (through >= field.stages.length - 1) {
        const morale = unit.side === 'attacker' ? field.rolls.attackerMorale : field.rolls.defenderMorale;
        const final = morale?.remainingLevels[unit.id];
        if (final != null) return final;
    }
    for (let i = through; i >= 0; i--) {
        const lost = field.stages[i]?.losses?.[unit.id];
        if (lost != null) return lost;
    }
    return unit.level;
}
