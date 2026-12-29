import { expect, it } from 'vitest';
import { createInitialSystemState, createSeededRandom, executePipeline } from '../../../engine';
import { applyPlayerViewToState, buildAiDecisionContext, resolveAiActionDecision, type AiDifficultyLevel } from '../../../engine/ai';
import { getCurrentInteractionSummary } from '../../../engine/testing/interactionTestFacade';
import { chooseFateAiAction } from '../ai';
import { fateForecasts } from '../aiForecast';
import { FATE_EVENTS, FATE_SITUATIONS } from '../data';
import { FateDominationDomain, type FateDominationCommand, type FateDominationCore } from '../domain';
import { engineConfig } from '../game';

function atCut() {
    const ids = ['0', '1', '2', '3', '4'];
    const seed = 'fate-5-recon';
    const identities = [['m_waver', 'servant-archer'], ['m_ryuunosuke', 'servant-heracles'],
        ['m_iliya', 'servant-medusa'], ['m_sakura', 'servant-saber'], ['m_rin', 'servant-gilgamesh']];
    const rng = createSeededRandom(seed);
    let state = { core: FateDominationDomain.setup(ids, rng), sys: createInitialSystemState(ids, engineConfig.systems, seed) };
    function send(playerId: string, type: string, payload: unknown) {
        const result = executePipeline({ domain: FateDominationDomain, systems: engineConfig.systems }, state,
            { playerId, type, payload } as FateDominationCommand, rng, ids);
        expect(result.success, result.error).toBe(true);
        state = result.state;
    }
    for (const id of ids) {
        const [masterId, servantId] = identities[Number(id)];
        send(id, 'ADVANCE_PHASE', { identities: { masterId, servantId } });
    }
    const { core } = state;
    Object.assign(core, { round: 8, phase: 'outpost', turnOrder: ['1', '2', '3', '4', '0'],
        currentPlayerId: '0', currentTurnIndex: 4, phaseCompletedPlayerIds: ids.slice(1),
        situation: FATE_SITUATIONS.find(card => card.id === 'sit5'), shintoEventFaceDown: true });
    for (const [locationId, seats, event] of [['miyama', ['1', '2'], 'fuyuki_E0'], ['shinto', ['3', '4'], 'fuyuki_E10']] as const) {
        const location = core.battlefield[locationId];
        location.playerIds = [...seats];
        core.currentEvents[locationId] = [FATE_EVENTS.find(card => card.id === event)!];
        location.eventCards = core.currentEvents[locationId];
        seats.forEach((id, deploymentSlot) => Object.assign(core.players[id], { locationId, deploymentSlot,
            isRevealed: true, commandSpells: 0, mana: 12, victoryPoints: [10, 20, 12, 23, 14][Number(id)] }));
    }
    const me = core.players['0'];
    const full = [...me.hand, ...me.deck];
    me.hand = ['cardB1', 'cardB2', 'cardQ1'].map(id => full.find(card => card.definitionId === id)!);
    me.deck = full.filter(card => !me.hand.includes(card));
    Object.assign(me, { locationId: null, deploymentSlot: null, mana: 5, commandSpells: 0, victoryPoints: 10 });
    function pick(playerId: string, difficulty: AiDifficultyLevel) {
        const context = buildAiDecisionContext({ gameId: engineConfig.gameId, matchId: seed, playerId,
            visibleState: applyPlayerViewToState(engineConfig, state, playerId), rulesVersion: null, decisionBudgetMs: 250,
            source: 'local', seatController: { type: 'local-ai', difficulty } });
        return resolveAiActionDecision(context, chooseFateAiAction(context))!.commands[0];
    }
    return { get state() { return state; }, send, pick };
}

it('五人第八天两处都打不过，专家先占工房再到侦察区，实际拿两分以并列第四晋级', () => {
    const game = atCut();
    expect(game.pick('0', 'expert')).toMatchObject({ type: 'DEPLOY_MASTER', payload: { locationId: 'workshop' } });
    const moves = [];
    for (let i = 0; i < 100 && game.state.core.round === 8; i++) {
        const id = getCurrentInteractionSummary(game.state).playerId ?? game.state.core.currentPlayerId;
        const command = game.pick(id, id === '0' ? 'expert' : 'normal');
        if (id === '0' && command.type === 'MOVE_PLAYER') moves.push(command.payload);
        game.send(id, command.type, command.payload);
    }
    expect(moves).toContainEqual({ locationId: 'recon' });
    const { core } = game.state;
    expect(core.round).toBe(9);
    expect(core.players['0']).toMatchObject({ victoryPoints: 12, eliminated: false });
    expect(core.players['2'].victoryPoints).toBe(12);
});

it.each([8, 10])('第%i天士郎首次被淘汰时会失去魔力，专家不会把保护当作出局或保留原魔力', round => {
    const { state } = atCut();
    state.core.round = round;
    if (round === 10) {
        state.core.situation = FATE_SITUATIONS.find(card => card.id === 'sit12')!;
        state.core.battlefield.shinto.playerIds = [];
        for (const id of ['3', '4']) Object.assign(state.core.players[id], { locationId: null, eliminated: true });
    }
    const actor = state.core.players['0'];
    actor.masterId = 'm_shirou_emiya';
    function score() {
        const core = applyPlayerViewToState(engineConfig, state, '0').core as FateDominationCore;
        return fateForecasts(core, '0', 3, true)(core)[0];
    }
    const protectedScore = score();
    actor.mana = 0;
    expect(score()).toBe(protectedScore);
    actor.eliminationProtectionUsed = true;
    expect(score()).toBeLessThan(protectedScore);
});

it('四名尚未出牌的对手挤在同一战场时，专家不会假定他们一起抽弱牌', () => {
    const { state } = atCut();
    const { core } = state;
    Object.assign(core, { round: 7, phase: 'action', situation: FATE_SITUATIONS.find(card => card.id === 'sit4') });
    core.currentEvents.miyama = [FATE_EVENTS.find(card => card.id === 'fuyuki_E8')!];
    core.battlefield.miyama.eventCards = core.currentEvents.miyama;
    core.battlefield.shinto.playerIds = [];
    for (const player of Object.values(core.players)) Object.assign(player, { mana: 4, commandSpells: 2,
        isRevealed: false, victoryPoints: 15, locationId: 'miyama', deploymentSlot: null });
    const actor = core.players['0'];
    Object.assign(actor, { normalAttackPlayed: true, activeAttackIds: actor.hand.slice(0, 2).map(c => c.id) });
    function expectation() {
        const visible = applyPlayerViewToState(engineConfig, state, '0').core as FateDominationCore;
        const values = fateForecasts(visible, '0', 3, true)(visible);
        return values.reduce((a, b) => a + b) / values.length;
    }
    core.battlefield.miyama.playerIds = [...core.playerIds];
    const crowded = expectation();
    core.battlefield.miyama.playerIds = ['0', '1'];
    core.battlefield.workshop.playerIds = ['2', '3', '4'];
    for (const id of core.battlefield.workshop.playerIds) core.players[id].locationId = 'workshop';
    expect(crowded).toBeLessThan(expectation());
});
