import { beforeAll, expect, it } from 'vitest';
import { initAllAbilities } from '../../abilities';
import { SU_COMMANDS } from '../../domain/types';
import { getFirstPrompt, getPromptOptions, makeBase, makeCard, makeMatchState, makeMinion, makePlayer, makeState, respondToPromptOption } from '../helpers';
import { runCommand } from '../testRunner';
beforeAll(() => initAllAbilities());

function setup(actions = 1) {
    return makeMatchState(makeState({
        players: {
            '0': makePlayer('0', { actionLimit: actions, deck: Array.from({ length: 7 }, (_, i) => makeCard('draw-' + i, 'robot_zapbot', 'minion', '0')) }),
            '1': makePlayer('1'),
        },
        bases: [makeBase('base_the_jungle', [makeMinion('monet', 'geckos_monet', '0', 4)])],
    }));
}
const replace = (state: ReturnType<typeof setup>, playerId = '0') => runCommand(state, {
    type: SU_COMMANDS.ACTIVATE_MINION_ONGOING, playerId, payload: { minionUid: 'monet', baseIndex: 0 },
});

it('莫奈可消费通常或后续行动额度抓牌，按行动次数计数且不移动实体牌', () => {
    let state = setup(2);
    for (let n = 1; n <= 2; n++) {
        const result = replace(state);
        expect(result.success, result.error).toBe(true);
        state = result.finalState;
        expect(state.core.players['0'].actionsPlayed).toBe(n);
        expect(state.core.players['0'].actionCardsPlayedThisTurn).toBe(n);
        expect(state.core.players['0'].hand).toHaveLength(n);
        expect(state.core.bases[0].minions[0].uid).toBe('monet');
        expect(state.core.players['0'].discard).toHaveLength(0);
        expect(state.core.resolvingActions ?? []).toHaveLength(0);
    }
    expect(replace(state).success).toBe(false);
    expect(replace(setup(), '1').success).toBe(false);
});

it('替代抓牌也触发小丑夫人的行动后抽牌，但莫奈不被当成实际行动存放', () => {
    const state = setup();
    state.core.bases[0].minions.push(makeMinion('mrs', 'diy_clowns_mrs_clown', '0', 4), makeMinion('vangogh', 'geckos_van_gogh', '0', 4));
    const result = replace(state);
    expect(result.success, result.error).toBe(true);
    expect(result.finalState.core.players['0'].hand).toHaveLength(1);
    const option = getPromptOptions(getFirstPrompt(result.finalState)).find(o => String(o.value?.triggerId).includes('diy_clowns_mrs_clown'));
    expect(option).toBeDefined();
    const accepted = respondToPromptOption(result.finalState, o => o.id === option!.id, '小丑夫人接受');
    expect(accepted.success, accepted.error).toBe(true);
    expect(accepted.finalState.core.players['0'].hand).toHaveLength(2);
    expect(accepted.finalState.core.players['0'].storedCards ?? []).toHaveLength(0);
});

it('即时额外行动窗口允许用莫奈替代并消费本次机会', () => {
    const state = setup();
    state.core.players['0'].hand = [makeCard('over', 'diy_killers_is_it_over', 'action', '0')];
    state.core.players['0'].discard = [makeCard('machete', 'diy_killers_machete', 'action', '0')];
    const result = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'over' } });
    expect(result.success, result.error).toBe(true);
    const recovered = respondToPromptOption(result.finalState, o => o.value?.cardUid === 'machete', '取回附着行动');
    expect(recovered.success, recovered.error).toBe(true);
    let active = recovered.finalState;
    for (let n = 0; n < 4; n++) {
        const prompt = getFirstPrompt(active);
        const opts = getPromptOptions(prompt);
        const replacement = opts.find(o => o.value?.replacementMinionUid === 'monet');
        if (replacement) {
            const draw = respondToPromptOption(active, o => o.id === replacement.id, '莫奈替代即时行动');
            expect(draw.success, draw.error).toBe(true);
            expect(draw.finalState.core.players['0'].hand.map(c => c.uid)).toContain('draw-0');
            expect(draw.finalState.core.players['0'].actionCardsPlayedThisTurn).toBe(2);
            expect(draw.finalState.core.players['0'].actionsPlayed).toBe(1);
            expect(draw.finalState.core.players['0'].actionLimit).toBe(1);
            expect(draw.finalState.core.players['0'].hand.map(c => c.uid)).toContain('machete');
            expect(getFirstPrompt(draw.finalState)).toBeUndefined();
            return;
        }
        const skip = opts.find(o => o.value?.skip);
        expect(skip).toBeDefined();
        const next = respondToPromptOption(active, o => o.id === skip!.id, '放弃额外随从');
        expect(next.success, next.error).toBe(true);
        active = next.finalState;
    }
    throw new Error('未提供替代即时行动的入口');
});

it('只剩指定牌额外机会时，莫奈消费该机会且不会打出或弃掉指定牌', () => {
    const state = setup(2);
    const p = state.core.players['0'];
    p.actionsPlayed = 1;
    p.actionCardsPlayedThisTurn = 1;
    p.specificExtraActionPlays = [{ cardUid: 'reserved', reason: 'diy_killers_is_it_over' }];
    p.hand = [makeCard('reserved', 'diy_killers_machete', 'action', '0')];
    const result = replace(state);
    expect(result.success, result.error).toBe(true);
    const next = result.finalState.core.players['0'];
    expect(next.specificExtraActionPlays).toHaveLength(0);
    expect(next.actionLimit).toBe(1);
    expect(next.actionsPlayed).toBe(1);
    expect(next.actionCardsPlayedThisTurn).toBe(2);
    expect(next.hand.map(c => c.uid)).toEqual(['reserved', 'draw-0']);
    expect(replace(result.finalState).success).toBe(false);
});

it('莫奈消费行动与随从共用的额外额度，不能再把同一额度用于随从', () => {
    const state = setup(2);
    const p = state.core.players['0'];
    p.actionsPlayed = 1;
    p.actionCardsPlayedThisTurn = 1;
    p.minionLimit = 2;
    p.flexibleExtraCardQuotas = [{ remaining: 1 }];
    const result = replace(state);
    expect(result.success, result.error).toBe(true);
    const next = result.finalState.core.players['0'];
    expect(next.actionsPlayed).toBe(2);
    expect((next.flexibleExtraCardQuotas ?? []).reduce((sum, q) => sum + q.remaining, 0)).toBe(0);
    expect(next.minionLimit).toBe(1);
    expect(next.firstStandardActionThisTurn?.cardUid).toContain('action-replacement:monet:');
    expect(replace(result.finalState).success).toBe(false);
});

it('卡卡西复制莫奈后，使用本体UID消费行动替代抓牌', () => {
    const state = setup();
    state.core.bases[0].minions.push(makeMinion('copy', 'diy_konoha_kakashi', '0', 5));
    const copied = runCommand(state,{type:SU_COMMANDS.USE_TALENT,playerId:'0',payload:{minionUid:'copy',baseIndex:0}});
    expect(copied.success,copied.error).toBe(true);
    const selected = respondToPromptOption(copied.finalState,o=>o.value?.minionUid==='monet','复制莫奈');
    expect(selected.success,selected.error).toBe(true);
    expect(selected.finalState.core.players['0'].hand).toHaveLength(1);
    const result=runCommand(selected.finalState,{type:SU_COMMANDS.ACTIVATE_MINION_ONGOING,playerId:'0',payload:{minionUid:'copy',baseIndex:0}});
    expect(result.success,result.error).toBe(true);
    expect(result.finalState.core.players['0'].hand).toHaveLength(2);
    expect(result.finalState.core.players['0'].actionsPlayed).toBe(1);
    expect(result.finalState.core.bases[0].minions.find(m=>m.uid==='copy')?.defId).toBe('diy_konoha_kakashi');
});

it.each(['backtimers_help_from_the_past','backtimers_letter_from_another_time'])('%s 的暂存机会改用莫奈时，未打出的暂存牌按原合同弃置',defId=>{
    const state=setup();
    state.core.players['0'].storedCards=[{
        ...makeCard('past',defId,'action','0'),storedByPlayerId:'0',counters:0,reason:'backtimers_stasis',
    },{
        ...makeCard('tucked','backtimers_will_have_to_do','action','0'),storedByPlayerId:'0',
        storedUnderUid:'past',storedUnderDefId:defId,reason:defId,
    }] as any;
    const played=runCommand(state,{type:SU_COMMANDS.PLAY_ACTION,playerId:'0',payload:{cardUid:'past',fromStored:true}} as any);
    expect(played.success,played.error).toBe(true);
    const result=respondToPromptOption(played.finalState,o=>o.value?.replacementMinionUid==='monet','替代暂存行动');
    expect(result.success,result.error).toBe(true);
    expect(result.finalState.core.players['0'].storedCards??[]).toHaveLength(0);
    expect(result.finalState.core.players['0'].discard.map(c=>c.uid)).toContain('tucked');
    expect(result.finalState.core.players['0'].hand.map(c=>c.uid)).toContain('draw-0');
    expect(getFirstPrompt(result.finalState)).toBeFalsy();
});
