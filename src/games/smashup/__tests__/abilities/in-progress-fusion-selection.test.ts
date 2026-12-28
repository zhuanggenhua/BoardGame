import { beforeAll, expect, it } from 'vitest';
import { initAllAbilities } from '../../abilities';
import { SU_COMMANDS, SU_EVENTS } from '../../domain/types';
import { getFirstPrompt, getPromptOptions, makeBase, makeCard, makeMatchState, makeMinion, makePlayer, makeState, respondToPromptOption } from '../helpers';
import { runCommand } from '../testRunner';
beforeAll(() => initAllAbilities());

it.each([
    ['grimms_fairy_tales_fairy_godmothers_blessing', 'deck'],
    ['grimms_fairy_tales_basket_of_goodies', 'deck'],
    ['diy_killers_good_boy', 'discard'],
    ['diy_killers_is_it_over', 'discard'],
    ['diy_killers_improvised_weapon', 'deck'],
    ['luchadors_senor_muchoslam', 'discard'],
    ['musketeers_token_of_affection', 'discard'],
    ['russian_fairy_tales_fetch_i_know_not_what', 'deck'],
    ['anansi_tales_ear_of_corn', 'discard'],
] as const)('%s 的 %s 选择包含融合卡', (source, zone) => {
    const minion = source === 'luchadors_senor_muchoslam';
    const player = makePlayer('0', {
        hand: [makeCard('source', source, minion ? 'minion' : 'action', '0')],
        [zone]: [makeCard('fusion', 'diy_konoha_ninken', 'fusion', '0')],
    });
    const state = makeMatchState(makeState({players: {'0': player, '1': makePlayer('1')},
        bases: [makeBase('base_the_factory', [makeMinion('host', 'diy_killers_jason', '0', 5)])]}));
    const result = runCommand(state, {type: minion ? SU_COMMANDS.PLAY_MINION : SU_COMMANDS.PLAY_ACTION,
        playerId: '0', payload: {cardUid: 'source', baseIndex: 0}} as any);
    expect(result.success, result.error).toBe(true);
    // Improvised Weapon draws the fusion first, then offers its action face.
    if (source === 'diy_killers_improvised_weapon') {
        expect(result.finalState.core.players['0'].hand.map(c => c.uid)).toContain('fusion');
    }
    expect(getPromptOptions(getFirstPrompt(result.finalState)).some(o => o.value?.cardUid === 'fusion')).toBe(true);
});

it('起源故事已有杀人狂在场时，普通随从抽取接受融合牌', () => {
    const state = makeMatchState(makeState({players: {
        '0': makePlayer('0', {hand:[makeCard('source','diy_killers_origin_story','action','0')],
            deck:[makeCard('fusion','diy_konoha_ninken','fusion','0')]}), '1':makePlayer('1'),
    }, bases:[makeBase('base_the_factory',[makeMinion('host','diy_killers_jason','0',5)])]}));
    const result=runCommand(state,{type:SU_COMMANDS.PLAY_ACTION,playerId:'0',payload:{cardUid:'source'}});
    expect(result.success,result.error).toBe(true);
    expect(result.finalState.core.players['0'].hand.map(c=>c.uid)).toEqual(['fusion']);
    expect(result.events.find(e=>e.type===SU_EVENTS.REVEAL_DECK_TOP)?.payload).toMatchObject({count:1});
});

it('方形拳击场从弃牌堆随机回收融合牌作为行动', () => {
    const state=makeMatchState(makeState({players:{'0':makePlayer('0',{
        hand:[makeCard('minion','dino_king_rex','minion','0')],discard:[makeCard('fusion','diy_konoha_ninken','fusion','0')]}),'1':makePlayer('1')},
        bases:[makeBase('base_the_squared_circle')]}));
    const result=runCommand(state,{type:SU_COMMANDS.PLAY_MINION,playerId:'0',payload:{cardUid:'minion',baseIndex:0}});
    expect(result.success,result.error).toBe(true);
    expect(result.finalState.core.players['0'].hand.map(c=>c.uid)).toContain('fusion');
    expect(result.finalState.core.players['0'].discard).toHaveLength(0);
});

it('好孩子选择融合牌后真实回手，清除弃牌引用', () => {
    const state=makeMatchState(makeState({players:{'0':makePlayer('0',{
        hand:[makeCard('source','diy_killers_good_boy','action','0')],discard:[makeCard('fusion','diy_konoha_ninken','fusion','0')]}),'1':makePlayer('1')},
        bases:[makeBase('base_the_factory')]}));
    const played=runCommand(state,{type:SU_COMMANDS.PLAY_ACTION,playerId:'0',payload:{cardUid:'source'}});
    const result=respondToPromptOption(played.finalState,o=>o.value?.cardUid==='fusion','回收融合牌');
    expect(result.success,result.error).toBe(true);
    expect(result.finalState.core.players['0'].hand.map(c=>c.uid)).toContain('fusion');
    expect(result.finalState.core.players['0'].discard.map(c=>c.uid)).not.toContain('fusion');
});
