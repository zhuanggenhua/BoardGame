import type { MatchState, PlayerId } from '../../../engine/types';
import type { MageWarsCore, MageWarsEvent } from './types';
import type { MageWarsMoveMageCommand, MageWarsMoveArenaObjectCommand, MageWarsCastSpellCommand } from './commands';
import type { MageWarsObjectAttackResolutionParams, MageWarsBasicAttackResolutionParams } from './execute';
import { MAGE_WARS_EVENTS } from './events';
import { isMageWarsDefenseDisabledByStatus, isMageWarsMandatoryTriggerOnlyEnchantmentCardId, resolveMageWarsEnchantmentRevealManaCost } from './spellRules';

type ObjectAttack = Omit<MageWarsObjectAttackResolutionParams, 'state' | 'random'>;
type BasicAttack = Omit<MageWarsBasicAttackResolutionParams, 'state' | 'random'>;
export type MageWarsRevealContinuation =
    | { kind: 'activation'; command?: MageWarsMoveMageCommand | MageWarsMoveArenaObjectCommand; timestamp: number; sourceCommandType: string }
    | { kind: 'after-move'; timestamp: number; sourceCommandType: string }
    | { kind: 'phase-end'; phase: string; timestamp: number; sourceCommandType: string }
    | { kind: 'object-attack'; params: ObjectAttack }
    | { kind: 'basic-attack'; params: BasicAttack }
    | { kind: 'cast'; command: MageWarsCastSpellCommand; timestamp: number; payment?: import('./events').MageWarsSpellCastStartedEvent['payload'] }
    | { kind: 'spell-ability'; skipDefense?: boolean; dazeChecked?: boolean; selectedDefense?: string; chainPath?: import('./events').ChainPath; command: MageWarsCastSpellCommand; ownerId: string; cardOwnerId?: string; manaCost: number; timestamp: number };

/** 投骰步骤完成后只重新结算伤害。区域攻击只保留未处理的目标。 */
export interface MageWarsPendingRoll {
    roll: ReturnType<typeof import('./attackDice').summarizeMageWarsAttackDice>;
    rawEffectDieResult?: number;
    rolledTargetId?: string;
    remainingTargets?: string[];
}

export interface MageWarsRevealWindowContext {
    rolled?: MageWarsPendingRoll;
    continuation: MageWarsRevealContinuation;
    mandatoryPayment?: boolean;
    otherMandatory?: string[];
    objectIds: string[];
    playerIds: PlayerId[];
    zoneIds: string[];
    passedObjectIds: string[];
    priorityPlayerId?: PlayerId;
    promptIndex?: number;
}

export function createMageWarsRevealWindowEvent(
    state: MatchState<MageWarsCore>, context: MageWarsRevealWindowContext,
): MageWarsEvent | undefined {
    const candidates = Object.values(state.core.objects).filter((candidate) => {
        if (candidate.kind !== 'enchantment' || candidate.revealed === true
            || context.passedObjectIds.includes(candidate.id)
            || isMageWarsMandatoryTriggerOnlyEnchantmentCardId(candidate.sourceSpellCardId)) return false;
        // 已掷出的骰子不能再增减。此时检查护甲、生命、屏障和反击等伤害阶段效果。
        if (context.rolled && ![1808, 1810, 1812, 1903, 1917].includes(candidate.sourceSpellCardId)) return false;
        const relevant = context.continuation.kind === 'phase-end' || (candidate.anchoredToObjectId && context.objectIds.includes(candidate.anchoredToObjectId))
            || (candidate.anchoredToPlayerId && context.playerIds.includes(candidate.anchoredToPlayerId))
            || (candidate.anchoredToZoneId && context.zoneIds.includes(candidate.anchoredToZoneId));
        const cost = resolveMageWarsEnchantmentRevealManaCost(state.core, candidate);
        return Boolean(relevant && cost !== undefined && (state.core.players[candidate.ownerId]?.mana ?? -1) >= cost);
    });
    // 第 20–21 页。起始玩家先连续展示，同一方展示完才交给对方。
    const priority = context.priorityPlayerId ?? state.core.currentPlayerId;
    const object = candidates.find(candidate => candidate.ownerId === priority) ?? candidates[0];
    if (!object) return undefined;
    const c = context.continuation;
    const source = 'params' in c ? c.params : c;
    const { timestamp } = source;
    const sourceCommandType = 'sourceCommandType' in source ? source.sourceCommandType : source.command.type;
    return {
        type: MAGE_WARS_EVENTS.ENCHANTMENT_REVEAL_WINDOW,
        payload: { objectId: object.id, ownerId: object.ownerId, context },
        sourceCommandType,
        timestamp,
    };
}

// 第 26 页。格挡和攻击逆转同时触发时只能使用一个防御，按起始玩家优先。
export function evasionOrder(core: MageWarsCore, hostId: string, selected?: string) {
    const sources = Object.values(core.objects).filter(o => o.kind === 'enchantment' && !o.revealed
        && (o.anchoredToObjectId ?? o.anchoredToPlayerId) === hostId
        && (o.sourceSpellCardId === 1806 || o.sourceSpellCardId === 1904));
    // 第 45 页。瘫痪时强制展示仍触发，但该生物不能使用防御。
    const target = core.players[hostId] ?? core.objects[hostId];
    const disabled = sources.length && target && isMageWarsDefenseDisabledByStatus(target)
        ? sources.map(o => o.id) : [];
    const priority = sources.find(o => o.ownerId === core.currentPlayerId) ?? sources[0];
    const choices = sources.filter(o => o.ownerId === priority.ownerId).map(o => o.id);
    const first = sources.find(o => o.id === selected) ?? priority;
    return {
        first, disabled,
        order: !selected && choices.length > 1 ? { ownerId: priority.ownerId, sources: choices } : undefined,
        otherMandatory: sources.filter(o => o !== first).map(o => o.id),
    };
}

export function discardOtherMandatory(core: MageWarsCore, ids: string[] | undefined, sourceCommandType: string, timestamp: number) {
    const events: MageWarsEvent[] = [];
    for (const id of ids ?? []) {
        const other = core.objects[id];
        if (!other || other.revealed) continue;
        events.push({ type: MAGE_WARS_EVENTS.ENCHANTMENT_REVEALED,
            payload: { objectId: id, sourceSpellCardId: other.sourceSpellCardId },
            sourceCommandType, timestamp },
        { type: MAGE_WARS_EVENTS.ARENA_OBJECT_DEFEATED, payload: {
            objectId: id, ownerId: other.ownerId, sourceAbilityId: 'mw.enchantment.cancelled',
            spellCardId: other.sourceSpellCardId,
        }, sourceCommandType, timestamp });
    }
    return events;
}
