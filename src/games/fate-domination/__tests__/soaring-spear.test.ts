import { expect, it } from 'vitest';
import { createInitialSystemState, createSeededRandom, executePipeline } from '../../../engine';
import type { Command } from '../../../engine/types';
import { FATE_EVENTS, FATE_SERVANT_BY_ID, FATE_SITUATIONS } from '../data';
import { FateDominationDomain } from '../domain';
import { fateLocationResults } from '../domain/battleAwards';
import { engineConfig } from '../game';

it.each([
    { round: 11, won: true, withChoice: false, initialScores: [12, 12, 12] },
    { round: 11, won: false, withChoice: false, initialScores: [12, 12, 12] },
    { round: 11, won: true, withChoice: true, initialScores: [12, 12, 12] },
    { round: 10, won: true, withChoice: false, initialScores: [5, 10, 8], expectedScores: [9, 8, 6] },
    { round: 11, won: true, withChoice: false, initialScores: [7, 13, 12], expectedScores: [11, 11, 10] },
])('突穿死翔之枪用扣分后的战果作第 $round 日结算（胜利=$won，战后选择=$withChoice，起始战果=$initialScores）', ({ round, won, withChoice, initialScores, expectedScores }) => {
    const playerIds = ['0', '1', '2'];
    const random = createSeededRandom('soaring-spear');
    const core = FateDominationDomain.setup(playerIds, random);
    let state = { core, sys: createInitialSystemState(playerIds, engineConfig.systems, 'soaring-spear') };
    core.round = round;
    core.phase = 'battle';
    core.currentPlayerId = '0';
    core.turnOrder = playerIds;
    core.situation = FATE_SITUATIONS.find(card => card.id === (round === 11 ? 'sit13' : 'sit12'))!;
    core.currentEvents = { miyama: [], shinto: [] };
    for (const location of Object.values(core.battlefield)) location.eventCards = [];
    core.battlefield.miyama.playerIds = playerIds;
    for (const [index, player] of Object.values(core.players).entries()) {
        player.locationId = 'miyama';
        player.masterId = ['m_waver', 'm_rin', 'm_iliya'][index];
        player.victoryPoints = initialScores[index];
        player.commandSpells = 2;
    }
    if (withChoice) {
        const event = FATE_EVENTS.find(card => card.id === 'fuyuki_E12')!;
        core.currentEvents.miyama = [event];
        core.battlefield.miyama.eventCards = [event];
    }
    const lancer = core.players['0'];
    lancer.servantId = 'servant-cu-chulainn';
    lancer.isRevealed = true;
    const printed = FATE_SERVANT_BY_ID[lancer.servantId].skillCards!.find(skill => skill.id === 'sc_cu_np')!;
    const spear = { ...printed, id: `${printed.id}:2` };
    lancer.skills = [spear];
    lancer.activeSkills = [spear.id];
    const opponent = core.players['1'];
    if (!won) {
        opponent.hand = Array.from({ length: 3 }, (_, i) => ({ id: `strong-${i}`, definitionId: 'cardB4' }));
        opponent.activeAttackIds = opponent.hand.map(card => card.id);
    }
    const expectedAwards = fateLocationResults(core, 'miyama');
    expect(expectedAwards.find(result => result.playerId === '0')?.status).toBe(won ? 'representative-win' : 'deferred');

    const submit = (command: Command) => {
        const result = executePipeline({ domain: FateDominationDomain, systems: engineConfig.systems }, state, command, random, playerIds);
        expect(result.success, result.error).toBe(true);
        state = result.state;
        return result.events;
    };
    const use = submit({ type: 'PLAY_SKILL', playerId: '0', payload: { skillId: spear.id } });
    expect(use.some(event => event.type === 'FATE_BATTLE_SCORE_ADJUSTED')).toBe(false);
    expect(state.core.players['0'].victoryPoints).toBe(initialScores[0]);
    const finish = playerIds.flatMap(playerId => submit({ type: 'ADVANCE_PHASE', playerId, payload: {} }));
    if (withChoice) {
        expect(state.core.battleResolution?.step).toBe('after-battle');
        expect(state.core.players['0'].victoryPoints).toBe(initialScores[0]);
        expect(finish.some(event => event.type === 'FATE_BATTLE_SCORE_ADJUSTED')).toBe(false);
        const choice = state.sys.interaction.current!;
        expect(choice.playerId).toBe('0');
        finish.push(...submit({ type: 'SYS_INTERACTION_RESPOND', playerId: '0', payload: { interactionId: choice.id, optionId: 'restore' } }));
        expect(state.core.players['0'].commandSpells).toBe(3);
    }

    expect(finish.filter(event => event.type === 'FATE_BATTLE_SCORE_ADJUSTED')).toEqual([expect.objectContaining({ payload: {
        sourceId: spear.id,
        changes: [{ playerId: '0', amount: 2 }, ...(won ? [{ playerId: '1', amount: -2 }, { playerId: '2', amount: -2 }] : [])],
    } })]);
    const scores = Object.fromEntries(playerIds.map((id, index) => [id,
        expectedScores?.[index] ?? initialScores[index] + (expectedAwards.find(result => result.playerId === id)?.totalVictoryPoints ?? 0)
        + (id === '0' ? 2 : won ? -2 : 0),
    ]));
    expect(Object.fromEntries(playerIds.map(id => [id, state.core.players[id].victoryPoints]))).toEqual(scores);
    expect(finish.find(event => event.type === 'BATTLE_RESOLVED')?.payload).toMatchObject({
        scoreChanges: Object.fromEntries(playerIds.map((id, index) => [id, {
            previousTotal: initialScores[index], adjustmentDelta: id === '0' ? 2 : won ? -2 : 0,
            delta: scores[id] - initialScores[index], total: scores[id],
        }])),
    });
    if (round === 10) {
        expect(state.core).toMatchObject({ phase: 'preparation', round: 11 });
        expect(playerIds.filter(id => state.core.players[id].eliminated)).toEqual(['2']);
    } else {
        expect(state.core.phase).toBe('complete');
        expect(state.core.gameResult?.scores).toEqual(scores);
        if (expectedScores) expect(state.core.gameResult).toMatchObject({ winner: '0', victoryCondition: 'miyama-tiebreak' });
    }
    expect(state.sys.actionLog.entries.filter(entry => entry.kind === 'FATE_BATTLE_SCORE_ADJUSTED').map(entry => entry.actorId))
        .toEqual(won ? playerIds : ['0']);
});

it('突穿死翔之枪扣除对手战果时最低封底为 0，不会扣成负数', () => {
    const playerIds = ['0', '1', '2'];
    const random = createSeededRandom('soaring-spear-floor');
    const core = FateDominationDomain.setup(playerIds, random);
    let state = { core, sys: createInitialSystemState(playerIds, engineConfig.systems, 'soaring-spear-floor') };
    core.round = 11;
    core.phase = 'battle';
    core.currentPlayerId = '0';
    core.turnOrder = playerIds;
    core.situation = FATE_SITUATIONS.find(card => card.id === 'sit13')!;
    core.currentEvents = { miyama: [], shinto: [] };
    for (const location of Object.values(core.battlefield)) location.eventCards = [];
    core.battlefield.miyama.playerIds = playerIds;
    for (const [index, player] of Object.values(core.players).entries()) {
        player.locationId = 'miyama';
        player.masterId = ['m_waver', 'm_rin', 'm_iliya'][index];
        player.victoryPoints = [3, 1, 0][index];
    }
    const lancer = core.players['0'];
    lancer.servantId = 'servant-cu-chulainn';
    lancer.isRevealed = true;
    const printed = FATE_SERVANT_BY_ID[lancer.servantId].skillCards!.find(skill => skill.id === 'sc_cu_np')!;
    const spear = { ...printed, id: `${printed.id}:2` };
    lancer.skills = [spear];
    lancer.activeSkills = [spear.id];

    const submit = (command: Command) => {
        const result = executePipeline({ domain: FateDominationDomain, systems: engineConfig.systems }, state, command, random, playerIds);
        expect(result.success, result.error).toBe(true);
        state = result.state;
        return result.events;
    };
    submit({ type: 'PLAY_SKILL', playerId: '0', payload: { skillId: spear.id } });
    const finish = playerIds.flatMap(playerId => submit({ type: 'ADVANCE_PHASE', playerId, payload: {} }));

    expect(finish.filter(event => event.type === 'FATE_BATTLE_SCORE_ADJUSTED')).toEqual([expect.objectContaining({
        payload: {
            sourceId: spear.id,
            changes: [{ playerId: '0', amount: 2 }, { playerId: '1', amount: -1 }],
        },
    })]);
    expect(state.core.players['1'].victoryPoints).toBe(0);
    expect(state.core.players['2'].victoryPoints).toBe(0);
    expect(state.sys.actionLog.entries.filter(entry => entry.kind === 'FATE_BATTLE_SCORE_ADJUSTED').map(entry => entry.actorId))
        .toEqual(['0', '1']);
});
