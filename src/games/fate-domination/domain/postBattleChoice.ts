import type { Command, MatchState, GameEvent, RandomFn } from '../../../engine/types';
import type { Opportunity, TimingPoint } from '../../../engine/TimingOpportunity';
import { createSimpleChoiceFromTimingOpportunity } from '../../../engine/systems/TimingOpportunitySystem';
import type { EngineSystem } from '../../../engine/systems/types';
import type { InteractionDescriptor, SimpleChoiceData } from '../../../engine/systems/InteractionSystem';
import { FATE_MASTER_BY_ID } from '../data';
import { changeFateMana, hasInfiniteFateMana } from './mana';
import { fateAfterBattleManaAwards } from './environmentRules';
import { finishFateRoundEvents } from './roundLifecycle';
import { fateAngraRecipients, fateAngraWinners } from './angra';
import type { BattleResult, FateDominationCore, FateDominationEvent, FatePostBattleStartedEvent } from './types';

export const FATE_SEAL_RESTORE_CHOICE = 'fate:post-battle-seal';
export const FATE_ZOUKEN_DRAIN_CHOICE = 'fate:zouken-drain';
export const FATE_ANGRA_DISCARD_CHOICE = 'fate:angra-curse-discard';
export const FATE_ANGRA_STEAL_CHOICE = 'fate:angra-curse-steal';
export function isFatePostBattleChoice(interaction:InteractionDescriptor|undefined):interaction is InteractionDescriptor<SimpleChoiceData> {
    return interaction?.kind==='simple-choice' && record(interaction.data).sourceId===FATE_SEAL_RESTORE_CHOICE;
}
export function isFateZoukenDrainChoice(interaction:InteractionDescriptor|undefined):interaction is InteractionDescriptor<SimpleChoiceData> {
    return interaction?.kind==='simple-choice' && record(interaction.data).sourceId===FATE_ZOUKEN_DRAIN_CHOICE;
}
export function isFateAngraDiscardChoice(interaction:InteractionDescriptor|undefined):interaction is InteractionDescriptor<FatePostBattleChoiceData> {
    return interaction?.kind === 'simple-choice' && record(interaction.data).sourceId === FATE_ANGRA_DISCARD_CHOICE;
}
export function isFateAngraStealChoice(interaction:InteractionDescriptor|undefined):interaction is InteractionDescriptor<FatePostBattleChoiceData> {
    return interaction?.kind === 'simple-choice' && record(interaction.data).sourceId === FATE_ANGRA_STEAL_CHOICE;
}
const AI_SUPPORT = { status: 'game-policy' as const, policyId: 'baseline', reason: 'Fate AI 使用当前交互的恢复或放弃选项及正式战后权限校验。' };
const INTERACTION_AI_SUPPORT = { status: 'adapter' as const, adapterId: 'fate-post-battle', reason: AI_SUPPORT.reason };
interface ChoiceContext { round: number; frameId: string; recipient: string; winnerIds?: string[] }
export interface FatePostBattleChoiceData extends SimpleChoiceData {
    fateContext: ChoiceContext;
    metadata?: { remainingSteals?: number; ordinal?: number; total?: number };
}
const record = (value: unknown): Record<string, unknown> => value && typeof value === 'object' ? value as Record<string, unknown> : {};
function parseChoiceContext(value: unknown): ChoiceContext | undefined {
    const metadata = record(value);
    return typeof metadata.round === 'number' && typeof metadata.frameId === 'string' && typeof metadata.recipient === 'string'
        ? { round: metadata.round, frameId: metadata.frameId, recipient: metadata.recipient,
            ...(Array.isArray(metadata.winnerIds) && metadata.winnerIds.every(value => typeof value === 'string') ? { winnerIds: metadata.winnerIds as string[] } : {}) } : undefined;
}
function choiceContext(data: unknown): ChoiceContext | undefined {
    const source = record(data);
    return [FATE_SEAL_RESTORE_CHOICE, FATE_ZOUKEN_DRAIN_CHOICE, FATE_ANGRA_DISCARD_CHOICE, FATE_ANGRA_STEAL_CHOICE].includes(String(source.sourceId)) ? parseChoiceContext(source.fateContext) : undefined;
}
const matchesBattle = (core: FateDominationCore, context: ChoiceContext) => core.phase === 'battle'
    && core.battleResolution?.step === 'after-battle' && core.round === context.round && core.battleResolution.frameId === context.frameId;
/** Restore a spent seal from this master's printed starting supply, not a new fourth seal. */
const canRestoreSeal = (core: FateDominationCore, playerId: string) => core.players[playerId].masterId === 'm_zouken'
    || core.players[playerId].commandSpells < (FATE_MASTER_BY_ID[core.players[playerId].masterId]?.initialCommandSpells ?? 3);

export function prepareFatePostBattleEvents(core: FateDominationCore, results: BattleResult[], random: RandomFn, meta: { timestamp: number; sourceCommandType?: string }): FateDominationEvent[] {
    const gains: FateDominationEvent[] = fateAfterBattleManaAwards(core).map(payload => ({ type: 'FATE_MANA_GAINED', payload, ...meta }));
    const drains: NonNullable<FatePostBattleStartedEvent['payload']['drains']> = [];
    const angraDiscards = fateAngraRecipients(core).flatMap(playerId => {
        const cardIds = core.players[playerId].hand.map(card => card.id);
        return cardIds.length ? [{ playerId, cardIds, winnerIds: fateAngraWinners(core, results, playerId) }] : [];
    });
    for (const result of results) {
        const player = core.players[result.playerId];
        if (player.masterId !== 'm_zouken' || player.eliminated) continue;
        const participants = core.battlefield[result.locationId].playerIds.filter(id => !core.players[id].eliminated);
        if (result.status === 'recon' || (result.status === 'representative-win' && participants.length === 1)) {
            gains.push({ type: 'FATE_MANA_GAINED', payload: { playerId: player.id, amount: 3, sourceId: 'm_zouken_s4' }, ...meta });
        } else if (result.status === 'representative-win') {
            const winners = new Set(results.filter(item => item.locationId === result.locationId && item.status === 'representative-win').map(item => item.playerId));
            const targets = participants.filter(id => !winners.has(id)).map(id => ({ playerId: id, max: hasInfiniteFateMana(core.players[id]) ? 0 : Math.min(3, core.players[id].mana) })).filter(target => target.max > 0);
            if (targets.length) drains.push({ playerId: player.id, targets });
        }
    }
    const recipients = core.turnOrder.filter(playerId => canRestoreSeal(core, playerId) && results.some(result => result.playerId === playerId
        && result.status === 'representative-win' && core.battlefield[result.locationId].eventCards.some(card => card.id === 'fuyuki_E12')));
    if (!recipients.length && !drains.length && !angraDiscards.length) {
        const projected = { ...core, players: { ...core.players } };
        for (const gain of gains) {
            if (gain.type !== 'FATE_MANA_GAINED') continue;
            const player = projected.players[gain.payload.playerId];
            projected.players[player.id] = { ...player, ...changeFateMana(player, gain.payload.amount) };
        }
        return [...gains, ...finishFateRoundEvents(projected, results, random, meta)];
    }
    if (!core.battleResolution) throw new Error('Post-battle rewards require a battle frame');
    return [...gains, { type: 'FATE_POST_BATTLE_STARTED', payload: { round: core.round, frameId: core.battleResolution.frameId, recipients, drains, angraDiscards }, ...meta }];
}

export function fatePostBattleOpportunities(event: FatePostBattleStartedEvent, timing: TimingPoint): Opportunity[] {
    const seals: Opportunity[] = event.payload.recipients.map((recipient, index) => ({
        id: `${FATE_SEAL_RESTORE_CHOICE}:${event.payload.round}:${recipient}`,
        timing, sourceRef: { kind: 'event', id: FATE_SEAL_RESTORE_CHOICE, ownerId: recipient, controllerId: recipient },
        controllerId: recipient, class: 'mandatory', condition: true,
        resolution: { type: 'choice-request' }, visibility: { scope: 'controller' },
        metadata: { priority: -index },
        choice: {
            ownerFrameId: event.payload.frameId, kind: 'choose-option', selection: { min: 1, max: 1 }, skipPolicy: 'forbidden',
            candidates: [
                { id: 'restore', label: '恢复一枚令咒', labelKey: 'ui.postBattleChoice.restore', value: 'restore' },
                { id: 'decline', label: '不恢复', labelKey: 'ui.postBattleChoice.decline', value: 'decline' },
            ],
            resolution: { type: 'interaction-response' }, ai: AI_SUPPORT,
            metadata: { round: event.payload.round, frameId: event.payload.frameId, recipient },
        },
    }));
    const drains: Opportunity[] = (event.payload.drains ?? []).map(({ playerId, targets }, index) => ({
        id: `${FATE_ZOUKEN_DRAIN_CHOICE}:${event.payload.round}:${playerId}`,
        timing, sourceRef: { kind: 'event', id: FATE_ZOUKEN_DRAIN_CHOICE, ownerId: playerId, controllerId: playerId },
        controllerId: playerId, class: 'mandatory', condition: true,
        resolution: { type: 'choice-request' }, visibility: { scope: 'controller' }, metadata: { priority: -index - event.payload.recipients.length },
        choice: { ownerFrameId: event.payload.frameId, kind: 'choose-option', selection: { min: 1, max: 1 }, skipPolicy: 'forbidden',
            candidates: [{ id: 'skip', label: '不吸取', labelKey: 'ui.zoukenDrain.skip', value: 'skip' },
                ...targets.flatMap(target => Array.from({ length: target.max }, (_, i) => ({ id: `${target.playerId}:${i + 1}`, label: `吸取 ${i + 1} 魔力`, value: `${target.playerId}:${i + 1}` })))],
            resolution: { type: 'interaction-response' }, ai: AI_SUPPORT,
            metadata: { round: event.payload.round, frameId: event.payload.frameId, recipient: playerId },
        },
    }));
    const angraDiscards: Opportunity[] = (event.payload.angraDiscards ?? []).map(({ playerId, winnerIds, cardIds }, index) => {
        const count = Math.min(4, cardIds.length);
        return {
            id: `${FATE_ANGRA_DISCARD_CHOICE}:${event.payload.round}:${playerId}`,
            timing, sourceRef: { kind: 'event' as const, id: FATE_ANGRA_DISCARD_CHOICE, ownerId: playerId, controllerId: playerId },
            controllerId: playerId, class: 'mandatory' as const, condition: true,
            resolution: { type: 'choice-request' as const }, visibility: { scope: 'controller' as const },
            metadata: { priority: -event.payload.recipients.length - (event.payload.drains?.length ?? 0) - index },
            choice: { ownerFrameId: event.payload.frameId, kind: 'choose-option' as const, selection: { min: count, max: count }, skipPolicy: 'forbidden' as const,
                candidates: cardIds.map(cardId => ({ id: cardId, label: cardId, value: cardId })),
                resolution: { type: 'interaction-response' as const }, ai: AI_SUPPORT,
                metadata: { round: event.payload.round, frameId: event.payload.frameId, recipient: playerId, winnerIds },
            },
        };
    });
    return [...seals, ...drains, ...angraDiscards];
}

export function fateAngraStealOpportunities(event: Extract<FateDominationEvent, { type: 'FATE_ANGRA_CURSE_DISCARDED' }>, timing: TimingPoint): Opportunity[] {
    if (!event.payload.avengerCount || !event.payload.winnerIds.length) return [];
    return Array.from({ length: event.payload.avengerCount }, (_, index) => ({
        id: `${FATE_ANGRA_STEAL_CHOICE}:${event.payload.round}:${event.payload.playerId}:${index}`,
        timing, sourceRef: { kind: 'event' as const, id: FATE_ANGRA_STEAL_CHOICE, ownerId: event.payload.playerId, controllerId: event.payload.playerId },
        controllerId: event.payload.playerId, class: 'mandatory' as const, condition: true,
        resolution: { type: 'choice-request' as const }, visibility: { scope: 'controller' as const },
        metadata: { priority: -index },
        choice: { ownerFrameId: event.payload.frameId, kind: 'choose-option' as const, selection: { min: 1, max: 1 }, skipPolicy: 'forbidden' as const,
            candidates: [
                { id: 'decline', label: '不偷取', labelKey: 'ui.angra.skip', value: 'decline' },
                ...event.payload.winnerIds.map(winnerId => ({
                    id: `winner:${winnerId}`, label: `偷取玩家 ${winnerId} 的战果`,
                    labelKey: 'ui.angra.target', labelParams: { name: winnerId }, value: winnerId,
                })),
            ],
            resolution: { type: 'interaction-response' as const }, ai: AI_SUPPORT,
            metadata: { round: event.payload.round, frameId: event.payload.frameId, recipient: event.payload.playerId, winnerIds: event.payload.winnerIds, ordinal: index + 1, total: event.payload.avengerCount, remainingSteals: event.payload.avengerCount - index },
        },
    }));
}

export function createFatePostBattleInteraction(opportunity: Opportunity):InteractionDescriptor<FatePostBattleChoiceData>|undefined {
    if (![FATE_SEAL_RESTORE_CHOICE, FATE_ZOUKEN_DRAIN_CHOICE, FATE_ANGRA_DISCARD_CHOICE, FATE_ANGRA_STEAL_CHOICE].includes(opportunity.sourceRef.id)) return undefined;
    const interaction = createSimpleChoiceFromTimingOpportunity(opportunity, {
        title: '战后恢复令咒', titleKey: 'ui.postBattleChoice.title', targetType: 'generic', autoResolveIfSingle: false, responseValidationMode: 'snapshot',
    });
    const fateContext=parseChoiceContext(opportunity.choice?.metadata);
    if(!fateContext)throw new Error('Fate post-battle opportunity is missing its rule context');
    return {...interaction,ai:INTERACTION_AI_SUPPORT,data:{...interaction.data,ai:INTERACTION_AI_SUPPORT,fateContext,metadata: opportunity.choice?.metadata as FatePostBattleChoiceData['metadata']}};
}

export function isValidFatePostBattleResponse(state: MatchState<FateDominationCore>, command: Command) {
            const current = state.sys.interaction.current;
            const context = choiceContext(current?.data);
            const payload = record(command.payload);
            const data = current?.data as SimpleChoiceData | undefined;
            return command.type === 'SYS_INTERACTION_RESPOND' && current?.kind === 'simple-choice' && context
                && matchesBattle(state.core, context) && current.resolutionFrameId === context.frameId
                && state.sys.resolution?.activeFrameId === context.frameId && context.recipient === current.playerId
                && command.playerId === current.playerId && payload.interactionId === current.id
                && payload.mergedValue === undefined
                && (isFateAngraDiscardChoice(current) ? (() => {
                    const optionIds = payload.optionIds;
                    const available = new Set(data?.options.filter(option => !option.disabled).map(option => option.id));
                    return payload.optionId === undefined && Array.isArray(optionIds)
                        && optionIds.length === (data?.multi?.min ?? 1) && new Set(optionIds).size === optionIds.length
                        && optionIds.every(optionId => typeof optionId === 'string' && available.has(optionId));
                })() : typeof payload.optionId === 'string' && payload.optionIds === undefined
                && data?.options.some(option => option.id === payload.optionId && !option.disabled)
                && (isFateAngraStealChoice(current) ? (payload.optionId === 'decline' || (() => {
                    const winnerId = payload.optionId!.slice('winner:'.length);
                    return payload.optionId!.startsWith('winner:') && context.winnerIds?.includes(winnerId) === true;
                })()) : isFateZoukenDrainChoice(current) ? (payload.optionId === 'skip' || (() => {
                    const [target, amountText] = payload.optionId!.toString().split(':');
                    const amount = Number(amountText); const victim = state.core.players[target];
                    return Number.isInteger(amount) && amount >= 1 && amount <= 3 && !!victim && !hasInfiniteFateMana(victim) && victim.mana >= amount;
                })()) : (['restore', 'decline'].includes(payload.optionId) && (payload.optionId !== 'restore' || canRestoreSeal(state.core, command.playerId)))));
}

/** Guard precedes Undo. Handler follows SimpleChoice and Timing, but precedes ResolutionFrame. */
export function createFatePostBattleChoiceSystems(): EngineSystem<FateDominationCore>[] {
    return [{
        id: 'fate-post-battle-choice-guard', name: 'Fate 战后选择权限', priority: 9,
        beforeCommand: ({ state, command }) => {
            if (state.sys.tutorial.active && command.type.startsWith('SYS_TUTORIAL_')) return;
            if (state.core.battleResolution?.step !== 'after-battle') return;
            const valid = isValidFatePostBattleResponse(state, command);
            if (!valid) return { halt: true, error: '请由当前玩家确认战后选择，不能取消或绕过结算。' };
        },
    }, {
        id: 'fate-post-battle-choice-resolution', name: 'Fate 战后选择结算', priority: 32,
        beforeCommand: ({ state, command }) => {
            // The earlier guard and SimpleChoice own validation. preCommandEvents are not exposed in ctx.events here.
            if (state.core.battleResolution?.step === 'after-battle' && command.type === 'SYS_INTERACTION_RESPOND') return { halt: true };
        },
        afterEvents: ({ state, events, random, pendingAfterEventsToReduceCount }) => {
            const resolved = events.filter(event => event.type === 'SYS_INTERACTION_RESOLVED' && [FATE_SEAL_RESTORE_CHOICE, FATE_ZOUKEN_DRAIN_CHOICE, FATE_ANGRA_DISCARD_CHOICE, FATE_ANGRA_STEAL_CHOICE].includes(String(record(event.payload).sourceId)));
            if (resolved.length) return { events: resolved.map(event => {
                const payload = record(event.payload); const context = choiceContext(payload.interactionData);
                if (!context || !matchesBattle(state.core, context) || payload.playerId !== context.recipient) throw new Error('Invalid committed Fate post-battle choice');
                if (payload.sourceId === FATE_ZOUKEN_DRAIN_CHOICE) {
                    const [targetPlayerId, amountText] = String(payload.optionId).split(':');
                    return { type: 'FATE_ZOUKEN_DRAIN_RESOLVED', payload: { playerId: context.recipient, ...(payload.optionId === 'skip' ? {} : { targetPlayerId }), amount: payload.optionId === 'skip' ? 0 : Number(amountText) }, timestamp: event.timestamp } satisfies GameEvent;
                }
                if (payload.sourceId === FATE_ANGRA_DISCARD_CHOICE) {
                    const cardIds = Array.isArray(payload.optionIds) ? payload.optionIds.filter((value): value is string => typeof value === 'string') : [];
                    const avengerCount = cardIds.filter(cardId => state.core.players[context.recipient].hand.some(card => card.id === cardId && card.definitionId === 'Card_Avenger')).length;
                    return { type: 'FATE_ANGRA_CURSE_DISCARDED', payload: { playerId: context.recipient, cardIds, winnerIds: context.winnerIds ?? [], avengerCount, round: context.round, frameId: context.frameId }, timestamp: event.timestamp } satisfies GameEvent;
                }
                if (payload.sourceId === FATE_ANGRA_STEAL_CHOICE) {
                    const winnerPlayerId = payload.optionId === 'decline' ? undefined : String(payload.optionId).slice('winner:'.length);
                    return { type: 'FATE_ANGRA_CURSE_RESOLVED', payload: { playerId: context.recipient, winnerPlayerId, amount: winnerPlayerId ? 2 : 0 }, timestamp: event.timestamp } satisfies GameEvent;
                }
                if (!['restore', 'decline'].includes(String(payload.optionId))) throw new Error('Invalid committed Fate seal choice');
                return { type: 'FATE_POST_BATTLE_SEAL_CHOSEN', payload: { playerId: context.recipient, restore: payload.optionId === 'restore' }, timestamp: event.timestamp } satisfies GameEvent;
            }) };
            if (!events.some(event => event.type === 'FATE_POST_BATTLE_SEAL_CHOSEN' || event.type === 'FATE_ZOUKEN_DRAIN_RESOLVED' || event.type === 'FATE_ANGRA_CURSE_DISCARDED' || event.type === 'FATE_ANGRA_CURSE_RESOLVED') || pendingAfterEventsToReduceCount
                || state.sys.interaction.current || state.sys.interaction.queue.length || state.core.battleResolution?.step !== 'after-battle') return;
            return { events: finishFateRoundEvents(state.core, state.core.resolvedResults, random, { timestamp: events.at(-1)?.timestamp ?? 0 }) };
        },
    }];
}
