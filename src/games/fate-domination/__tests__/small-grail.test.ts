import { expect, it } from 'vitest';
import { createInitialSystemState, createSeededRandom, executePipeline } from '../../../engine';
import type { Command } from '../../../engine/types';
import { FATE_MASTER_BY_ID, FATE_SERVANT_BY_ID, FATE_SITUATIONS } from '../data';
import { FateDominationDomain } from '../domain';
import { FATE_BATTLE_LOCATION_ORDER } from '../domain/types';
import { engineConfig } from '../game';

function playRound(faceDownIds: string[], mana = 5, closedSkill = false, useSeal = false) {
    const playerIds = ['0', '1', '2'];
    const random = createSeededRandom('small-grail-round-end');
    const core = FateDominationDomain.setup(playerIds, random);
    let state = { core, sys: createInitialSystemState(playerIds, engineConfig.systems, 'small-grail-round-end') };
    Object.assign(core, { phase: 'action', currentPlayerId: '0', currentTurnIndex: 2, turnOrder: ['1', '2', '0'],
        situation: FATE_SITUATIONS.find(situation => situation.id === 'sit1')!,
        situationDeck: [FATE_SITUATIONS.find(situation => situation.id === 'sit2')!], currentEvents: { miyama: [], shinto: [] } });
    for (const location of Object.values(core.battlefield)) { location.playerIds = []; location.eventCards = []; }
    Object.assign(core.players['0'], { masterId: 'm_iliya', servantId: 'servant-saber', mana, locationId: 'workshop',
        hand: [{ id: 'first', definitionId: 'cardB1' }, { id: 'second', definitionId: 'cardB2' }],
        skills: FATE_MASTER_BY_ID.m_iliya.skills!.map((skill, index) => ({ ...skill, id: `${skill.id}:${index}` })) });
    if (closedSkill) {
        const player = core.players['0'];
        player.servantId = 'servant-gilles';
        player.skills.push(...FATE_SERVANT_BY_ID[player.servantId].skillCards!.map(skill => ({ ...skill, id: `${skill.id}:0` })));
    }
    core.battlefield.workshop.playerIds = ['0'];
    for (const id of ['1', '2']) Object.assign(core.players[id], { hasPassedAction: true, normalAttackPlayed: true, locationId: null });
    const submit = (command: Command) => {
        const result = executePipeline({ domain: FateDominationDomain, systems: engineConfig.systems }, state, command, random, playerIds);
        expect(result.success, `${command.type}: ${result.error ?? ''}`).toBe(true);
        state = result.state;
        return result.events;
    };
    submit({ type: 'CONFIRM_ATTACK', playerId: '0', payload: { cardIds: closedSkill ? ['sc_gilles_np:0', 'first'] : ['first', 'second'], faceDownIds, round: core.round } });
    if (closedSkill) expect(state.core.players['0'].activeSkills).not.toContain('sc_gilles_np:0');
    if (useSeal) submit({ type: 'USE_COMMAND_SPELL', playerId: '0', payload: { effect: 'mana' } });
    submit({ type: 'PASS_ACTION', playerId: '0', payload: {} });
    for (let i = 0; i < playerIds.length && !state.core.battleResolution; i++) {
        submit({ type: 'ADVANCE_PHASE', playerId: state.core.currentPlayerId, payload: {} });
    }
    expect(state.core.battleResolution).toBeDefined();
    for (const locationId of FATE_BATTLE_LOCATION_ORDER.slice(0, -1)) {
        submit({ type: 'RESOLVE_LOCATION', playerId: state.core.currentPlayerId, payload: { locationId } });
    }
    const before = state.core.players['0'].mana;
    const events = submit({ type: 'RESOLVE_LOCATION', playerId: state.core.currentPlayerId, payload: { locationId: 'recon' } });
    return { before, after: state.core.players['0'].mana, nextSituationMana: state.core.situation.printedMana ?? 0, events, state };
}

it('小圣杯在两张牌均暗置的回合结束时获得魔力，换轮后结清', () => {
    const result = playRound(['first', 'second']);
    expect(result.events).toContainEqual(expect.objectContaining({ type: 'FATE_MANA_GAINED', payload: { playerId: '0', amount: 1, sourceId: 'm_iliya_s3' } }));
    expect(result.after).toBe(result.before + 1 + result.nextSituationMana);
    expect(result.state.core.players['0'].normalAttackPlayed).toBe(false);
    expect(result.state.sys.actionLog.entries.filter(entry => entry.kind === 'FATE_MANA_GAINED' && entry.actorId === '0')).toEqual([
        expect.objectContaining({ segments: [expect.objectContaining({ key: 'log.smallGrailMana' })] }),
    ]);
});

it.each([{ faceDownIds: [] }, { faceDownIds: ['first'] }])('小圣杯不在出现明置攻击的回合额外获得魔力（$faceDownIds）', ({ faceDownIds }) => {
    const result = playRound(faceDownIds);
    expect(result.events.some(event => event.type === 'FATE_MANA_GAINED' && event.payload.sourceId === 'm_iliya_s3')).toBe(false);
    expect(result.after).toBe(result.before + result.nextSituationMana);
});

it('小圣杯不会突破魔力上限', () => {
    const result = playRound(['first', 'second'], 12);
    expect(result.after).toBe(12);
    expect(result.events.some(event => event.type === 'FATE_MANA_GAINED' && event.payload.sourceId === 'm_iliya_s3')).toBe(false);
});

it('本回合明置的技能即使立即关闭，也不能当作全部暗置', () => {
    const result = playRound(['first'], 12, true);
    expect(result.events.some(event => event.type === 'FATE_MANA_GAINED' && event.payload.sourceId === 'm_iliya_s3')).toBe(false);
    expect(result.after).toBe(result.before + result.nextSituationMana);
});

it('暗置出牌后使用令咒不是明置攻击，不取消小圣杯回魔', () => {
    const result = playRound(['first', 'second'], 5, false, true);
    expect(result.before).toBe(9);
    expect(result.events).toContainEqual(expect.objectContaining({ type: 'FATE_MANA_GAINED', payload: { playerId: '0', amount: 1, sourceId: 'm_iliya_s3' } }));
    expect(result.after).toBe(12);
});
