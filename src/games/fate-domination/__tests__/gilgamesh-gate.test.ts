import { expect, it } from 'vitest';
import { createReplayAdapter } from '../../../engine/adapter';
import { FATE_SERVANT_BY_ID, FATE_SITUATIONS } from '../data';
import { FateDominationDomain, type FateDominationCommand } from '../domain';
import { resolveFateAttack } from '../domain/attackSelection';
import { buildFateAiLegalActions } from '../ai';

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
    const choices = actions.flatMap(action => action.commands).filter(c => c.type === 'CONFIRM_ATTACK')
        .map(c => c.payload as {cardIds:string[];gateTraits?:string[]}).filter(p => p.cardIds.includes('sc_gil_2'));
    expect(new Set(choices.map(p => p.gateTraits?.length ?? 0))).toEqual(new Set([0,1,2,3]));
});
