import { expect, it } from 'vitest';
import { createInitialSystemState } from '../../pipeline';
import { resolveAiDifficultyProfile } from '../difficulty';
import type { AiDecisionContext, AiDifficultyLevel } from '../types';
import { chooseAiSequence } from '../sequenceSearch';

const action = (id: string) => ({ actionId: id, kind: id, label: id, commands: [{ type: id, payload: {} }] });
function context(level: AiDifficultyLevel): AiDecisionContext {
    return {
        gameId: 'sequence', matchId: 'same', playerId: '0', source: 'local', rulesVersion: null,
        visibleState: { core: {}, sys: createInitialSystemState(['0'], [], 'same') },
        responseWindow: null, interaction: null, decisionBudgetMs: 0,
        legalActions: [action('take'), action('save')], difficulty: resolveAiDifficultyProfile(level),
    };
}

it('静态排序按尝试次数限制候选，无效分数也消耗名额，不能继续扩展', () => {
    const seen: string[] = [];
    const choice = chooseAiSequence({ ...context('normal'), legalActions: [action('invalid'), action('save'), action('late')] }, {
        root: 0, maxRoots: 2,
        score(action) {
            seen.push(action.actionId);
            return action.kind === 'invalid' ? NaN : action.kind === 'save' ? 1 : 100;
        },
    });
    expect(seen).toEqual(['invalid', 'save']);
    expect(choice).toMatchObject({ actionId: 'save', providerMetadata: { maxRoots: 2, rootCount: 1, truncated: true, depth: 0 } });
});

it('零展示延迟仍可推演连续投入，深度不足只拿眼前分，返回合法首步', () => {
    const choose = (level: AiDifficultyLevel) => chooseAiSequence(context(level), {
        root: 0,
        actions: () => [action('invest')],
        project: (step, a) => a.kind === 'take' ? { score: 10 }
            : step === 2 ? { score: 30 } : { score: -1, next: step + 1 },
    });
    expect(choose('easy')?.actionId).toBe('take');
    expect(choose('normal')?.actionId).toBe('take');
    expect(choose('expert')).toMatchObject({ actionId: 'save', providerMetadata: { path: ['save', 'invest', 'invest'] } });
});

it('先对同一选择的未知局面取期望，不能按样本分别挑选事后最优动作', () => {
    const choice = chooseAiSequence(context('expert'), {
        root: 0, actions: () => [],
        project: (_, a) => a.kind === 'take' ? { score: 10 } : { score: 20, sample: i => i === 0 ? 20 : 0 },
    });
    expect(choice?.actionId).toBe('take');
});

it('必须继续行动的中间局面不能凭临时高分胜出', () => {
    const decision = chooseAiSequence(context('expert'), {
        root: 0, actions: () => [action('cost')],
        project: (step, a) => step ? { score: 2 } : a.kind === 'take'
            ? { score: 50, next: 1, mustContinue: true } : { score: 8 },
    });
    expect(decision?.actionId).toBe('save');
});

it('拒绝的预演不会被当作高分，空候选不生成指令，预算耗尽不会提交半层结果', () => {
    const ctx = context('expert');
    let now = 0;
    const options = {
        root: 0, actions: () => [action('risk'), action('finish')],
        project: (step: number, a: {kind: string}) => {
            if (a.kind === 'risk') { now += 1000; return { score: 99 }; }
            return step > 0 ? null : a.kind === 'take' ? { score: 8 } : { score: 0, next: 1 };
        },
        now: () => now,
    };
    expect(chooseAiSequence(ctx, options)).toMatchObject({ actionId: 'take', providerMetadata: { truncated: true } });
    expect(chooseAiSequence({ ...ctx, legalActions: [] }, options)).toBeNull();
    expect(chooseAiSequence(ctx, { ...options, project: () => null })).toBeNull();
});

it('首层预演也遵守正数预算，保留已算完的首步，简单档零预算仍比较全部首步', () => {
    for (const level of ['expert', 'easy'] as const) {
        let now = 0;
        const choice = chooseAiSequence({ ...context(level), decisionBudgetMs: 5 }, {
            root: 0, actions: () => [], now: () => now,
            project: (_, action) => {
                now += 6;
                return { score: action.kind === 'take' ? 1 : 2 };
            },
        });
        expect(choice).toMatchObject(level === 'expert'
            ? { actionId: 'take', providerMetadata: { truncated: true, evaluated: 1 } }
            : { actionId: 'save', providerMetadata: { truncated: false, evaluated: 2 } });
    }
});

it('先核算完整的强制续招，后续宽搜超时仍保留这条路线，未收口时不能用中间得分', () => {
    const decide = (finishCost: number) => {
        let time = 0;
        return chooseAiSequence({ ...context('hard'), decisionBudgetMs: 10 }, {
            now: () => time, root: 0,
            actions: (step: number) => [action('slow'), action(step === 1 ? 'fund' : 'strike')],
            project: (step: number, a) => {
                if (a.kind === 'take') return { score: 8 };
                if (a.kind === 'slow') { time += 15; return { score: 100 }; }
                if (a.kind === 'strike') { time += finishCost; return { score: 20 }; }
                return { score: 50, next: step + 1, mustContinue: true,
                    preferredContinuation: () => step === 0 ? 'fund' : 'strike' };
            },
        });
    };
    expect(decide(1)).toMatchObject({ actionId: 'save', providerMetadata: {
        path: ['save', 'fund', 'strike'], truncated: true, probeDepth: 2,
    } });
    expect(decide(12)).toMatchObject({ actionId: 'take', providerMetadata: { truncated: true } });
});

it('强制续招枚举完已经超时，不再为大手牌逐一算战力', () => {
    let time = 0;
    let scanned = false;
    const choice = chooseAiSequence(context('expert'), {
        now: () => time, root: 0,
        actions: () => { time += 100; return [action('strike')]; },
        project: (_, a) => a.kind === 'take' ? { score: 5 } : {
            score: 10, next: 1, mustContinue: true,
            preferredContinuation: () => { scanned = true; return 'strike'; },
        },
    });
    expect(scanned).toBe(false);
    expect(choice).toMatchObject({ actionId: 'take', providerMetadata: { truncated: true, probeDepth: 0 } });
});
