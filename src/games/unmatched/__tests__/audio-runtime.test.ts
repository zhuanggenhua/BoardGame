import { expect, it, vi } from 'vitest';
import { playUnmatchedEffect, unmatchedVolume } from '../audio-runtime';

it('Unmatched 通道音量和静音独立组合', () => {
    const settings = { volume: 50, effectsVolume: 80, music: 30, ambienceVolume: 60 };
    expect(unmatchedVolume(settings, 'effectsVolume')).toBeCloseTo(0.4);
    expect(unmatchedVolume(settings, 'music')).toBeCloseTo(0.15);
    expect(unmatchedVolume(settings, 'ambienceVolume')).toBeCloseTo(0.3);
    expect(unmatchedVolume({ ...settings, effectsVolumeMuted: true }, 'effectsVolume')).toBe(0);
    expect(unmatchedVolume({ ...settings, volumeMuted: true }, 'music')).toBe(0);
});

it('游戏事件音效使用独立实例与 Unmatched 音量', async () => {
    const instance = { volume: 1, play: vi.fn().mockResolvedValue(undefined) };
    const AudioConstructor = vi.fn(function () { return instance; });
    vi.stubGlobal('Audio', AudioConstructor);
    localStorage.setItem('unmatched.settings', JSON.stringify({ volume: 50, effectsVolume: 80 }));
    try {
        await playUnmatchedEffect('card.handling.decks_and_cards_sound_fx_pack.card_take_001');
        expect(instance.volume).toBeCloseTo(0.4);
        expect(instance.play).toHaveBeenCalledOnce();
        localStorage.setItem('unmatched.settings', JSON.stringify({ volumeMuted: true }));
        await playUnmatchedEffect('card.handling.decks_and_cards_sound_fx_pack.card_take_001');
        expect(instance.play).toHaveBeenCalledOnce();
    } finally {
        localStorage.removeItem('unmatched.settings');
        vi.unstubAllGlobals();
    }
});
