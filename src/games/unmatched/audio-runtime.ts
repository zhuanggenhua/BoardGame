import { assetsPath, getOptimizedAudioUrl } from '../../core/AssetLoader';
import { loadCommonAudioRegistry } from '../../lib/audio/commonRegistry';

type AudioChannel = 'music' | 'effectsVolume' | 'ambienceVolume';
type Settings = Record<string, number | boolean>;
export function unmatchedVolume(settings: Settings, channel: AudioChannel): number {
    if (settings.volumeMuted || settings[`${channel}Muted`]) return 0;
    const master = typeof settings.volume === 'number' ? settings.volume : 75;
    const level = typeof settings[channel] === 'number' ? settings[channel] : 75;
    return Math.max(0, Math.min(1, master / 100)) * Math.max(0, Math.min(1, level / 100));
}

/** 独立的单次音效实例，不修改平台或其他游戏的混音器。 */
export async function playUnmatchedEffect(key: string): Promise<void> {
    const registry = await loadCommonAudioRegistry();
    const entry = registry.entries.find(item => item.key === key && item.type === 'sfx');
    if (!entry) return;
    let settings: Settings = {};
    try { settings = JSON.parse(localStorage.getItem('unmatched.settings') ?? '{}'); } catch { /* 使用默认音量 */ }
    const volume = unmatchedVolume(settings, 'effectsVolume');
    if (!volume) return;
    const audio = new Audio(getOptimizedAudioUrl(entry.src, assetsPath('common/audio/')));
    audio.volume = volume;
    try {
        await audio.play();
    } catch (error) {
        console.warn('[Unmatched audio] playback failed', key, error);
    }
}
