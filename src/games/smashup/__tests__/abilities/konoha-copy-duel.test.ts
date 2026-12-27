import { beforeEach, describe, expect, it } from 'vitest';
import { initAllAbilities, resetAbilityInit } from '../../abilities';
import { SU_COMMANDS, SU_EVENTS, type SmashUpEvent } from '../../domain/types';
import { getEffectivePower } from '../../domain/ongoingModifiers';
import { runCommand } from '../testRunner';
import { getFirstPrompt, getPromptPlayerId, applyEvents, makeBase, makeCard, makeMatchState, makeMinion, makePlayer, makeState, respondToPromptOption, getSimpleChoicePrompt, getPromptOptions } from '../helpers';

const random = { random: () => 0, d: () => 1, range: (min: number) => min, shuffle: <T>(items: T[]) => [...items] };
const copy = 'diy_konoha_kakashi';
const battle = 'diy_konoha_final_valley_battle';
const base = 'base_diy_konoha_village';
type State = ReturnType<typeof makeMatchState>;
function board(target: string, power = 3, controller = '1') {
    return makeMatchState(makeState({
        players: {
            '0': makePlayer('0', { hand: [makeCard('act', battle, 'action', '0')], deck: [makeCard('draw', 'dino_king_rex', '0')] }),
            '1': makePlayer('1'),
        },
        bases: [makeBase(base, [makeMinion('k', copy, '0', 5), makeMinion('t', target, controller, power)]),
            makeBase('base_diy_konoha_final_valley', [makeMinion('ally', 'dino_king_rex', '0', 7)]),
            makeBase('base_the_factory', [makeMinion('enemy', 'dino_king_rex', '1', 7), makeMinion('other', 'dino_king_rex', '1', 7)])],
    }));
}
function activateTalent(state: State) {
    return runCommand(state, { type: SU_COMMANDS.USE_TALENT, playerId: '0', payload: { minionUid: 'k', baseIndex: 0 }, timestamp: 10 }, random);
}
function choose(state: State, uid: string) {
    const selection = respondToPromptOption(state, o => uid === 'skip' ? o.value?.skip : o.value?.minionUid === uid, uid,
        getPromptPlayerId(getSimpleChoicePrompt(state))!, random);
    expect(selection.success, selection.error).toBe(true);
    return selection.finalState;
}
function imitate(state: State) {
    const result = activateTalent(state);
    expect(result.success, result.error).toBe(true);
    expect(getPromptOptions(getSimpleChoicePrompt(result.finalState, copy)).some(o => o.value?.minionUid === 'k')).toBe(false);
    return choose(result.finalState, 't');
}
function expire(state: State) {
    return applyEvents(state.core, [{ type: SU_EVENTS.TURN_ENDED, payload: { playerId: '0', nextPlayerIndex: 1 }, timestamp: 100 } as SmashUpEvent]);
}

beforeEach(() => { resetAbilityInit(); initAllAbilities(); });
describe('旗木卡卡西', () => {
    it('立即触发跨派系打出能力，保留本体且不再打出随从', () => {
        const state = imitate(board('wizard_chronomage'));
        expect(state.core.players['0'].actionLimit).toBe(2);
        expect(state.core.players['0'].minionsPlayed).toBe(0);
        expect(state.core.bases[0].minions[0]).toMatchObject({ defId: copy, uid: 'k', basePower: 5, controller: '0' });
        expect(activateTalent(state).success).toBe(false);
        expect(expire(state).bases[0].minions[0].metadata?.grantedAbility).toBeUndefined();
    });
    it('复制天赋后用自己的位置发动一次，移动后也不可重用', () => {
        const state = imitate(board('diy_konoha_sasuke'));
        const result = activateTalent(state);
        expect(result.success, result.error).toBe(true);
        const moved = choose(result.finalState, 'ally');
        expect(moved.core.bases[1].minions[0]).toMatchObject({ uid: 'k', defId: copy, talentUsed: true });
        expect(moved.core.bases[0].minions.map(m => m.uid)).toEqual(['t','ally']);
        expect(runCommand(moved, { type: SU_COMMANDS.USE_TALENT, playerId: '0', payload: { minionUid: 'k', baseIndex: 1 }, timestamp: 20 }, random).success).toBe(false);
    });
    it('复制持续力量，结束时移除效果', () => {
        const state = imitate(board('dino_war_raptor', 2, '0'));
        const k = state.core.bases[0].minions[0];
        // Only the printed raptor counts toward this name-based bonus.
        expect(getEffectivePower(state.core, k, 0)).toBe(6);
        expect(getEffectivePower(state.core, state.core.bases[0].minions[1], 0)).toBe(3);
        expect(k.defId).toBe(copy);
        const end = expire(state);
        expect(getEffectivePower(end, end.bases[0].minions[0], 0)).toBe(5);
    });
    it('被消灭时以复制者的控制者结算，弃牌仍是卡卡西', () => {
        const initial = board('trickster_gremlin', 2);
        initial.core.bases[0].minions[0].attachedActions = [
            { uid: 'weak1', defId: 'diy_konoha_kunai', ownerId: '1' },
            { uid: 'weak2', defId: 'diy_konoha_kunai', ownerId: '1' },
        ];
        initial.core.players['0'].hand = [makeCard('burn', 'diy_konoha_fireball', 'action', '0')];
        const state = imitate(initial);
        const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'burn' }, timestamp: 20 }, random);
        expect(played.success, played.error).toBe(true);
        const result = choose(played.finalState, 'k');
        expect(result.core.players['0'].hand.map(c => c.uid)).toEqual(['draw']);
        expect(result.core.players['0'].discard.find(c => c.uid === 'k')?.defId).toBe(copy);
    });
    it('复制需要二次选择的打出效果时，用自己的弃牌堆结算', () => {
        const initial = board('diy_konoha_ninken');
        initial.core.players['0'].discard = [makeCard('recover', 'diy_konoha_fireball', 'action', '0'),
            makeCard('other-action', 'diy_konoha_kunai', 'action', '0')];
        const state = imitate(initial);
        const prompt = getSimpleChoicePrompt(state, 'diy_konoha_ninken');
        expect(getPromptOptions(prompt).map(o => o.value?.cardUid)).toContain('recover');
        const result = respondToPromptOption(state, o => o.value?.cardUid === 'recover', 'recover', '0', random);
        expect(result.success, result.error).toBe(true);
        expect(result.finalState.core.players['0'].deck.map(c => c.uid)).toContain('recover');
        expect(getFirstPrompt(result.finalState)).toBeFalsy();
    });
    it('复制小樱后只有复制者自身力量变化才为其控制者抽牌', () => {
        const initial = board('diy_konoha_sakura', 2);
        initial.core.players['0'].hand = [makeCard('boost','diy_konoha_nine_tails','action','0')];
        const state = imitate(initial);
        const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'boost' }, timestamp: 20 }, random);
        expect(played.success, played.error).toBe(true);
        const result = choose(played.finalState,'k');
        expect(result.core.players['0'].hand.map(c => c.uid)).toEqual(['draw']);
        expect(result.core.players['1'].hand).toHaveLength(0);
    });
});
describe('终末谷之战', () => {
    it.each([['1', 2, ['t']], ['0', 2, ['t']], ['1', 7, ['k']], ['1', 5, ['k','t']]] as const)('目标控制者 %s，力量 %d，完成双方响应并回手', (controller,power,returned) => {
        const start = board('dino_king_rex', power, controller);
        const played = runCommand(start, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'act' }, timestamp: 10 }, random);
        expect(played.success, played.error).toBe(true);
        const prompt = getSimpleChoicePrompt(played.finalState, battle);
        expect(getPromptOptions(prompt).map(o => o.value?.minionUid).sort()).toEqual(['k','t']);
        const first = choose(played.finalState,'k');
        const duel = choose(first,'t');
        expect(duel.core.activeDuel?.sourceId).toBe(battle);
        const response = choose(duel,'skip');
        expect(getPromptPlayerId(getFirstPrompt(response))).toBe(controller);
        const end = choose(response,'skip');
        expect(end.core.activeDuel).toBeFalsy();
        expect(end.core.players['0'].hand.map(c => c.uid).sort()).toEqual(returned);
        expect(end.core.players['0'].hand.find(c => c.uid === 't')?.owner).toBe(returned.some(uid => uid === 't') ? controller : undefined);
        expect(end.core.players['0'].discard.map(c => c.uid)).toEqual(['act']);
        expect(end.core.bases[0].minions).toHaveLength(2-returned.length);
    });
});
