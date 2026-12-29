import { expect, it } from 'vitest';
import { createReplayAdapter } from '../../../engine/adapter';
import { FATE_SERVANT_BY_ID, FATE_SITUATIONS, FATE_EVENTS } from '../data';
import { FateDominationDomain, type FateDominationCommand } from '../domain';
import { resolveFateAttack } from '../domain/attackSelection';
import { buildFateAiLegalActions, chooseFateAiAction } from '../ai';
import { applyPlayerViewToState, buildAiDecisionContext, resolveAiActionDecision } from '../../../engine/ai';
import { engineConfig } from '../game';

const adapter = createReplayAdapter(FateDominationDomain, 'babylon');
function fixture() {
    const state = adapter.setup(['0', '1', '2']);
    const core = state.core;
    core.phase = 'action';
    core.currentPlayerId = '0';
    core.situation = FATE_SITUATIONS.find(item => item.id === 'sit1')!;
    const servant = FATE_SERVANT_BY_ID['servant-gilgamesh'];
    Object.assign(core.players['0'], {
        servantId: servant.id, masterId: 'm_kirei', locationId: 'miyama', mana: 10,
        skills: servant.skillCards!.map(skill => ({...skill})),
        hand: [{id:'basic',definitionId:'cardB1'}, {id:'other',definitionId:'cardB2'}],
    });
    core.battlefield.miyama.playerIds = ['0'];
    return state;
}

function confirm(gateTraits: unknown, card = 'sc_gil_2') {
    return {type:'CONFIRM_ATTACK', playerId:'0', timestamp:1,
        payload:{cardIds:['basic',card],faceDownIds:[],round:fixture().core.round,gateTraits}} as FateDominationCommand;
}

it('巴比伦之门由服务端按不同属性计费，并保留宝具属性', () => {
    const state = fixture();
    const command = confirm(['力量', '魔术']);
    expect(FateDominationDomain.validate(state, command).valid).toBe(true);
    const player = adapter.execute(state, command).state.core.players['0'];
    expect(player.mana).toBe(8);
    expect(resolveFateAttack(player, 'sc_gil_2')?.definition.type).toBe('宝具/力量/魔术');
});

it('不能虚报属性、重复计费或在别的牌上附加属性', () => {
    const state = fixture();
    for (const traits of [['力量','力量'], ['特殊'], ['宝具'], ['未知'], '力量', null]) {
        expect(FateDominationDomain.validate(state, confirm(traits)).valid).toBe(false);
    }
    expect(FateDominationDomain.validate(state, confirm(['魔术'], 'other')).valid).toBe(false);
});

it('AI 可以从零到三种新增属性中合法选择', () => {
    const actions = buildFateAiLegalActions({state:fixture(), playerId:'0'});
    expect(new Set(actions.map(a => a.actionId)).size).toBe(actions.length);
    const choices = actions.flatMap(action => action.commands).filter(c => c.type === 'CONFIRM_ATTACK')
        .map(c => c.payload as {cardIds:string[];gateTraits?:string[]}).filter(p => p.cardIds.includes('sc_gil_2'));
    expect(new Set(choices.map(p => p.gateTraits?.length ?? 0))).toEqual(new Set([0,1,2,3]));
});

it('专家选出的魔术属性经公共动作 ID 反查并实付，不能误打成力量', () => {
    const state = fixture();
    const { core } = state;
    Object.assign(core, { round: 5, turnOrder: ['1', '2', '0'], currentTurnIndex: 2,
        situation: FATE_SITUATIONS.find(item => item.id === 'sit6')! });
    core.battlefield.miyama.playerIds = ['1', '2', '0'];
    core.currentEvents.miyama = [FATE_EVENTS.find(card => card.id === 'fuyuki_E3')!];
    core.battlefield.miyama.eventCards = core.currentEvents.miyama;
    Object.assign(core.players['0'], { masterId: 'm_ryuunosuke', mana: 8, commandSpells: 0, deploymentSlot: null });
    core.players['0'].hand.push({ id: 'quick', definitionId: 'cardQ1' });
    for (const id of ['1', '2']) {
        const hand = (id === '1' ? ['cardB2','cardB4'] : ['cardB1','cardB2']).map((definitionId, i) =>
            ({ id: id + i, definitionId }));
        Object.assign(core.players[id], { masterId: id === '1' ? 'm_shinji' : 'm_iliya', locationId: 'miyama',
            hand, activeAttackIds: hand.map(card => card.id), deploymentSlot: Number(id) - 1, hasPassedAction: true });
    }
    const ctx = buildAiDecisionContext({ gameId: engineConfig.gameId, playerId: '0', matchId: 'gate',
        source: 'local', rulesVersion: null, decisionBudgetMs: 0, visibleState: applyPlayerViewToState(engineConfig, state, '0'),
        seatController: { type: 'local-ai', difficulty: 'expert' } });
    const selected = resolveAiActionDecision(ctx, chooseFateAiAction(ctx))!;
    const command = selected.commands[0];
    expect(command).toMatchObject({ type: 'CONFIRM_ATTACK', payload: { gateTraits: ['魔术'] } });
    const next = adapter.execute(state, { ...command, playerId: '0' } as FateDominationCommand).state.core;
    expect(next.players['0'].gateTraits).toEqual(['魔术']);
    expect(next.players['0'].mana).toBe(7);
});
