import { describe, expect, it } from 'vitest';
import { createHelpingHandsHauntCore } from '../testing/firstScenarioTestUtils';
import { resolveRecentRollAcknowledgementPresentation } from '../recentRollPresentation';

describe('头骨骰盘确认', () => {
    it('存在待处理终局时显示可提交的确认，而不是仅关闭骰盘', () => {
        const core = createHelpingHandsHauntCore();
        core.activePlayerId = '0';
        core.scenarioRuntime.pendingHelpingHandsDefeat = true;
        core.recentRoll = {
            id: 'skull-result', kind: 'deathPrevention', playerId: '0', sourceTitle: '头骨死亡保护',
            dice: [2, 0, 0], passiveBonus: 0, latestLabel: '正常死亡', consumedRabbitFootCardIds: [],
        };
        expect(resolveRecentRollAcknowledgementPresentation(core, '0')).toMatchObject({
            hasAcknowledgeableRecentRoll: true, canViewerAcknowledge: true,
        });
    });

    it('普通头骨结果也需确认以交还行动', () => {
        const core = createHelpingHandsHauntCore();
        core.activePlayerId = '0';
        core.recentRoll = {
            id: 'skull-display', kind: 'deathPrevention', playerId: '0', sourceTitle: '头骨死亡保护',
            dice: [2, 2, 0], passiveBonus: 0, latestLabel: '阻止死亡', consumedRabbitFootCardIds: [],
        };
        expect(resolveRecentRollAcknowledgementPresentation(core, '0').hasAcknowledgeableRecentRoll).toBe(true);
    });
});
