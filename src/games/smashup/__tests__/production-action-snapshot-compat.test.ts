import { beforeAll, expect, it } from 'vitest';
import { initAllAbilities, resetAbilityInit } from '../abilities';
import { getFirstPrompt, getPromptRuntimeContinuation, getPromptSourceId, respondToPromptOption } from './helpers';
import productionSnapshot from './fixtures/production-60aa7dea-loop-synthetic.json';
import productionGhostSnapshot from './fixtures/production-60aa7dea-ghost-synthetic.json';

beforeAll(() => { resetAbilityInit(); initAllAbilities(); });

// 此夹具由线上 60aa7dea 程序包在隔离容器中执行合成对局生成，不包含真人对局数据。
it('线上旧版非无限循环中断在子行动选择时，升级后可完成回手且不复制牌', () => {
    const snapshot = JSON.parse(JSON.stringify(productionSnapshot));
    expect(getPromptSourceId(getFirstPrompt(snapshot))).toBe('geeks_banned_list');
    const named = respondToPromptOption(snapshot, option => !!option.value?.defId, '完成旧版禁卡表', '0');
    expect(named.success, named.error).toBe(true);
    expect(getPromptSourceId(getFirstPrompt(named.finalState))).toBe('geeks_non_infinite_loop_return');
    const returned = respondToPromptOption(JSON.parse(JSON.stringify(named.finalState)), option => option.value?.returnToHand, '收回旧版子行动', '0');
    expect(returned.success, returned.error).toBe(true);
    expect(returned.finalState.core.players['0'].hand.filter(card => card.uid === 'banned')).toHaveLength(1);
    expect(returned.finalState.core.players['0'].discard.filter(card => card.uid === 'banned')).toHaveLength(0);
    expect(returned.finalState.core.players['0'].discard.filter(card => card.uid === 'loop')).toHaveLength(1);
});

it('线上旧版随从正文选择保留的旧续接标识可在升级后恢复', () => {
    const snapshot = JSON.parse(JSON.stringify(productionGhostSnapshot));
    const ghostPrompt = getFirstPrompt(snapshot);
    expect(getPromptSourceId(ghostPrompt)).toBe('ghost_ghost');
    expect(getPromptRuntimeContinuation(ghostPrompt)?.nextProgramId).toBe('effect:n2uk6v');
    const resolved = respondToPromptOption(snapshot, option => option.value?.cardUid === 'fodder', '完成旧版幽灵选择', '0');
    expect(resolved.success, resolved.error).toBe(true);
    expect(resolved.finalState.core.players['0'].discard.filter(card => card.uid === 'fodder')).toHaveLength(1);
    expect(resolved.finalState.core.players['0'].hand.some(card => card.uid === 'fodder')).toBe(false);
    expect(resolved.finalState.core.bases[0].minions.filter(minion => minion.uid === 'hover')).toHaveLength(1);
});
