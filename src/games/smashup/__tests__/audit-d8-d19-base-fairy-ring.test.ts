/**
 * D8 / D19 仙灵之环。见 evidence/smashup/2026-04-28-fairies-intake-contract.md。
 * 首次打出后选择基地限定随从或额外行动。丛林之灵的升级路径另见 abilities/fairies.test.ts。
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { initAllAbilities } from '../abilities';
import { SU_COMMANDS } from '../domain/types';
import { getFirstPrompt, getSimpleChoicePrompt, makeBase, makeCard, makeMatchState, makePlayer, makeState, respondToPromptOption } from './helpers';
import { defaultTestRandom, runCommand } from './testRunner';

beforeAll(() => { initAllAbilities(); });

function initial(minionLimit = 1) {
    return makeMatchState(makeState({
        bases: [makeBase('base_fairy_ring'), makeBase('test_other')],
        players: {
            '0': makePlayer('0', {
                minionLimit,
                hand: ['a', 'b', 'c'].map(uid => makeCard(uid, 'robot_microbot_alpha', 'minion', '0')),
            }),
            '1': makePlayer('1'),
        },
    }));
}

function play(state: ReturnType<typeof initial>, cardUid: string, baseIndex = 0) {
    return runCommand(state, { type: SU_COMMANDS.PLAY_MINION, playerId: '0', payload: { cardUid, baseIndex } }, defaultTestRandom);
}

function grant(branchId = 'extra_minion', minionLimit = 1) {
    const first = play(initial(minionLimit), 'a');
    expect(first.success, first.error).toBe(true);
    getSimpleChoicePrompt(first.finalState, 'base_fairy_ring');
    expect(first.finalState.core.players['0'].baseLimitedMinionQuota).toBeUndefined();
    expect(first.finalState.core.players['0'].actionLimit).toBe(1);
    const chosen = respondToPromptOption(first.finalState, option => option.value?.branchId === branchId,
        branchId, '0', defaultTestRandom);
    expect(chosen.success, chosen.error).toBe(true);
    return chosen.finalState;
}

describe('仙灵之环首次打出与额外额度', () => {
    it('选择随从后立即可在此基地打出第二个随从，不同时获得行动', () => {
        const state = grant();
        expect(state.core.players['0'].baseLimitedMinionQuota?.[0]).toBe(1);
        expect(state.core.players['0'].actionLimit).toBe(1);
        const next = play(state, 'b');
        expect(next.success, next.error).toBe(true);
        expect(next.finalState.core.bases[0].minions.map(m => m.uid)).toEqual(['a', 'b']);
        expect(next.finalState.core.players['0'].minionsPlayed).toBe(1);
        expect(next.finalState.core.players['0'].baseLimitedMinionQuota?.[0]).toBe(0);
    });

    it('第二次打出不再提供奖励，第三张不能继续打出', () => {
        const second = play(grant(), 'b');
        expect(second.success, second.error).toBe(true);
        expect(getFirstPrompt(second.finalState)).toBeFalsy();
        expect(play(second.finalState, 'c').success).toBe(false);
    });

    it('回到自己下一回合时清理剩余奖励并恢复首次选择', () => {
        let state = grant();
        for (const playerId of ['0', '1']) {
            const advance = runCommand(state, { type: 'ADVANCE_PHASE', playerId, payload: {} }, defaultTestRandom);
            expect(advance.success, advance.error).toBe(true);
            state = advance.finalState;
        }
        const p = state.core.players['0'];
        expect(p.baseLimitedMinionQuota).toBeUndefined();
        expect(p.actionLimit).toBe(1);
        expect(p.minionsPlayed).toBe(0);
        const next = play(state, 'b');
        expect(next.success, next.error).toBe(true);
        getSimpleChoicePrompt(next.finalState, 'base_fairy_ring');
    });

    it('全局额度可以在另一基地使用，并保留本地额外额度', () => {
        const state = grant('extra_minion', 2);
        const other = play(state, 'b', 1);
        expect(other.success, other.error).toBe(true);
        expect(other.finalState.core.players['0'].minionsPlayed).toBe(2);
        expect(other.finalState.core.players['0'].baseLimitedMinionQuota?.[0]).toBe(1);
        const local = play(other.finalState, 'c');
        expect(local.success, local.error).toBe(true);
        expect(local.finalState.core.players['0'].minionsPlayed).toBe(2);
        expect(local.finalState.core.players['0'].baseLimitedMinionQuota?.[0]).toBe(0);
        expect(local.finalState.core.bases.flatMap(b => b.minions)).toHaveLength(3);
    });

    it('不能将限定额度用于其他基地，失败不扣次数', () => {
        const reject = play(grant(), 'b', 1);
        expect(reject.success).toBe(false);
        expect(reject.finalState.core.players['0'].baseLimitedMinionQuota?.[0]).toBe(1);
        expect(reject.finalState.core.bases[1].minions).toHaveLength(0);
    });

    it('同名额度优先消耗，两种额度相互独立', () => {
        const state = grant();
        state.core.players['0'] = { ...state.core.players['0'], sameNameMinionRemaining: 1, sameNameMinionDefId: 'robot_microbot_alpha' };
        const same = play(state, 'b');
        expect(same.success, same.error).toBe(true);
        expect(same.finalState.core.players['0'].sameNameMinionRemaining).toBe(0);
        expect(same.finalState.core.players['0'].baseLimitedMinionQuota?.[0]).toBe(1);
        const local = play(same.finalState, 'c');
        expect(local.success, local.error).toBe(true);
        expect(local.finalState.core.players['0'].minionsPlayed).toBe(1);
        expect(local.finalState.core.players['0'].sameNameMinionRemaining).toBe(0);
        expect(local.finalState.core.players['0'].baseLimitedMinionQuota?.[0]).toBe(0);
    });

    it('选行动只增加行动次数，不能继续打随从', () => {
        const state = grant('extra_action');
        expect(state.core.players['0'].actionLimit).toBe(2);
        expect(state.core.players['0'].baseLimitedMinionQuota).toBeUndefined();
        expect(play(state, 'b').success).toBe(false);
    });
});
