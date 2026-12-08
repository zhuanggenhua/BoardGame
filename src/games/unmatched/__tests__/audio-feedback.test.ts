import { expect, it } from 'vitest';
import { UNMATCHED_AUDIO_CONFIG } from '../audio.config';

it('机动与出牌使用对应的通用音效，其他选择不触发出牌音', () => {
    const resolve = (summary: string) => UNMATCHED_AUDIO_CONFIG.feedbackResolver(
        { type: 'UNMATCHED_CHOICE_APPLIED', payload: { actionSummary: summary } }, { G: {}, ctx: {} },
    );
    expect(resolve('maneuver')).toContain('card_take_001');
    expect(resolve('attack')).toContain('card_placing_001');
    expect(resolve('scheme')).toContain('card_placing_001');
    expect(resolve('moveFighter')).toBeNull();
});
