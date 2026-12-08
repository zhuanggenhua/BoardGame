// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { AudioControlSection } from '../AudioControlSection';

const mocks = vi.hoisted(() => ({ play: vi.fn(), toggle: vi.fn(), setMaster: vi.fn() }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../../../../../contexts/AudioContext', () => ({ useAudio: () => ({
    muted: false, toggleMute: mocks.toggle, masterVolume: 0.5, setMasterVolume: mocks.setMaster,
    sfxVolume: 0.5, setSfxVolume: vi.fn(), bgmVolume: 0.5, setBgmVolume: vi.fn(),
    playlist: [{ key: 'first', name: '第一首' }, { key: 'second', name: '第二首' }], currentBgm: 'first',
    singleTrackLoop: false, setSingleTrackLoop: vi.fn(), switchBgm: vi.fn(), switchBgmPrev: vi.fn(),
    playBgm: mocks.play, setBgmSelection: vi.fn(), activeGameId: null, activeBgmGroup: null,
}) }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });

it.each([false, true])('平台音频在昼夜 %s 状态可调主音量并选曲', (isDark) => {
    const { container } = render(<AudioControlSection isDark={isDark} visualStyle="platform" />);
    expect(container.querySelector('.platform-audio-controls')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('audio.masterVolume'), { target: { value: '0.7' } });
    expect(mocks.setMaster).toHaveBeenCalledWith(0.7);
    fireEvent.click(screen.getByRole('button', { name: /audio.trackList/ }));
    expect(screen.getByRole('button', { name: '第一首' }).getAttribute('data-playing')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: '第二首' }));
    expect(mocks.play).toHaveBeenCalledWith('second');
});

it('游戏默认音频不启用平台样式和主音量控件', () => {
    const { container } = render(<AudioControlSection />);
    expect(container.querySelector('.platform-audio-controls')).toBeNull();
    expect(screen.queryByLabelText('audio.masterVolume')).toBeNull();
});
