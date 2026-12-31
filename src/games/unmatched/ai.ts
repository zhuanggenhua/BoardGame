import type { AiLegalAction, GameAiRuntime } from '../../engine/ai';
import type { MatchState } from '../../engine/types';
import { loadGameData } from './data/gameDataLoader';
import type { UnmatchedCore, UnmatchedSeatId } from './domain/core-types';

function action(kind: string, payload: Record<string, unknown>, index: number): AiLegalAction {
    return { actionId: `${kind}-${index}`, kind, label: kind, commands: [{ type: kind, payload }] };
}

/** 只读取调用座位自己的快照，不读取另一座位快照或命令历史。 */
export function buildUnmatchedAiLegalActions({ playerId, state }: { playerId: string; state: MatchState<unknown> }): AiLegalAction[] {
    const core = state.core as UnmatchedCore;
    if (playerId !== '0' && playerId !== '1') return [];
    const seat = core.seats[Number(playerId)];
    if (core.phase === 'configure') {
        if (seat.ready) return [];
        return loadGameData().listDeckIds().filter((hero: string) => hero !== core.seats[1 - Number(playerId)].hero && loadGameData().getDeck(hero)?.roster)
            .map((hero: string, i: number) => action('UNMATCHED_SELECT_HERO', { hero }, i));
    }
    if (core.phase !== 'playing') return [];
    const snapshot = core.views[playerId as UnmatchedSeatId] as any;
    const p = snapshot?.pendingSelection;
    if (!p || p.playerId !== seat.playerId) return [];
    if (p.tutorialChoice) return [action('UNMATCHED_SUBMIT_CHOICE', { choice: p.tutorialChoice }, 0)];
    const choices: Record<string, unknown>[] = [];
    if (p.type === 'TutorialMessage') choices.push({ tutorialNext: true });
    if (p.type === 'PlaceSidekick') for (const o of p.options) choices.push({ spaceId: o.spaceId });
    if (p.type === 'ChooseDefense') {
        for (const o of [...p.options].sort((a: any, b: any) => b.defenseValue - a.defenseValue)) choices.push({ cardId: o.cardId });
        if (p.canPass) choices.push({ cardId: null });
    }
    if (p.type === 'ChooseAction') for (const o of [...p.options].sort((a: any, b: any) => Number(b.kind === 'attack') - Number(a.kind === 'attack'))) {
        if (o.kind === 'attack') for (const t of o.targets) for (const attackerId of t.attackerIds) choices.push({ kind: 'attack', cardId: o.cardId, attackerId, defenderId: t.defenderId });
        else if (o.kind === 'scheme') for (const casterId of o.casterIds ?? []) choices.push({ kind: 'scheme', cardId: o.cardId, casterId });
        else if (o.kind === 'maneuver') choices.push({ kind: 'maneuver' });
    }
    if (p.type === 'ManeuverStep' || p.type === 'FreeMoveStep') {
        for (const f of p.movableFighters) for (const spaceId of f.spaceIds) choices.push({ kind: 'moveFighter', fighterId: f.fighterId, spaceId });
        for (const card of p.boostCards ?? []) choices.push({ kind: 'boostCard', cardId: card.cardId });
        if (p.canFinishFighter) choices.push({ kind: 'finishDoorFighter' });
        for (const door of p.doorOptions ?? []) choices.push({ kind: 'toggleDoor', doorId: door.doorId, fighterId: door.fighterId });
        if (p.canConfirm) choices.push({ kind: p.type === 'ManeuverStep' ? 'confirmManeuver' : 'confirmMove' });
    }
    if (p.type === 'ChoicePrompt') for (const o of p.options) choices.push({ optionId: o.id });
    if (p.type === 'SelectEntities') choices.push(p.min === 0 ? { selectedIds: [], ...(p.canSkip ? { skip: true } : {}) } : { selectedIds: p.options.slice(0, p.min).map((o: any) => o.id) });
    if (p.type === 'ReorderCards') choices.push({ cardIds: p.cards.map((c: any) => c.cardId) });
    if (p.type === 'DiscardExtras') choices.push({ cardIds: p.options.slice(0, p.requiredCount).map((o: any) => o.cardId) });
    if (p.type === 'ConfirmEndTurn') choices.push({ confirm: true });
    return choices.map((choice, i) => action('UNMATCHED_SUBMIT_CHOICE', { choice }, i));
}

export const unmatchedAiRuntime: GameAiRuntime = {
    setupSelection(state) {
        const core = state.core as UnmatchedCore;
        // configure 已有默认英雄，只有 ready 表示执行过选人。
        return core.phase === 'configure' ? core.seats.filter(seat => !seat.ready).map(seat => seat.seatId) : [];
    },
    gameId: 'unmatched', buildLegalActions: buildUnmatchedAiLegalActions,
    resolveCurrentDecisionPlayerId: ({ state, fallbackPlayerId }) => {
        const core = state.core as UnmatchedCore;
        if (core.phase === 'configure') return core.seats[1].isBot && !core.seats[1].ready ? '1' : fallbackPlayerId;
        return core.activeSeatId ?? fallbackPlayerId;
    },
    defaultMinimumActionDelayMs: 1000, defaultLocalPolicyId: 'baseline',
    localPolicies: { baseline: { id: 'baseline', decide: context => context.legalActions[0] ? { actionId: context.legalActions[0].actionId } : null } },
};
