import { playSound } from '../../../lib/audio/useGameAudio';
import { MANOR_SFX } from '../audio.config';
vi.mock('../../../lib/audio/useGameAudio', () => ({ playSound: vi.fn() }));
/* @vitest-environment happy-dom */
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { EndgameScreen } from '../endgameScreen';
import { playFirstScenarioToSurvivorVictory, playMummyScenarioToTraitorVictory } from '../testing/firstScenarioTestUtils';
import betrayalLocale from '../../../../public/locales/zh-CN/game-betrayal.json';

type TranslationTree = Record<string, string | TranslationTree>;

function translate(key: string, options?: Record<string, unknown>): string {
    const resolved = key.split('.').reduce<string | TranslationTree | undefined>((value, segment) => {
        if (!value || typeof value === 'string') return undefined;
        return value[segment];
    }, betrayalLocale as TranslationTree);
    if (typeof resolved !== 'string') return key;
    return resolved.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, token: string) => String(options?.[token] ?? ''));
}

vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: translate, i18n: { language: 'zh-CN' } }),
    initReactI18next: { type: '3rdParty', init: vi.fn() },
}));

function renderScreen(options?: {
    rematch?: { label: string; onClick: () => void; disabled?: boolean; hint?: string } | null;
    onBackToLobby?: () => void;
}) {
    return render(
        <EndgameScreen
            core={playFirstScenarioToSurvivorVictory()}
            viewerPlayerId="0"
            effectiveLocale="zh-CN"
            rematch={options && 'rematch' in options ? options.rematch : { label: '再来一局', onClick: vi.fn() }}
            onBackToLobby={options?.onBackToLobby}
        />,
    );
}

describe('山屋惊魂终局操作', () => {
    it('结局播放不展示时间轴，点按唤出操作，暂停保留操作，播完自动进入战报', () => {
        vi.useFakeTimers();
        try {
            const { container } = render(<EndgameScreen core={playMummyScenarioToTraitorVictory()} viewerPlayerId="0" effectiveLocale="zh-CN" />);
            const video = container.querySelector('video') ?? document.querySelector('video')!;
            const stage = video.closest<HTMLElement>('.crypt-film')!;
            fireEvent.play(video);
            fireEvent.playing(video);
            expect(stage.querySelector('input[type=range]')).toBeNull();
            expect(stage.dataset.controls).toBe('hidden');
            fireEvent.pointerDown(stage);
            expect(stage.dataset.controls).toBe('shown');
            act(() => { vi.advanceTimersByTime(2000); });
            expect(stage.dataset.controls).toBe('hidden');
            fireEvent.pause(video);
            expect(stage.dataset.controls).toBe('shown');
            fireEvent.play(video);
            Object.defineProperty(video, 'ended', { value: true, configurable: true });
            fireEvent.ended(video);
            expect(screen.getByTestId('betrayal-endgame-result-report')).toBeInTheDocument();
        } finally {
            vi.useRealTimers();
        }
    });

    it.each(['0', '1', '2'])('只在战报出现时按玩家 %s 的阵营播放一次胜负音', viewer => {
        const core = playFirstScenarioToSurvivorVictory();
        vi.mocked(playSound).mockClear();
        render(<EndgameScreen core={core} viewerPlayerId={viewer} effectiveLocale="zh-CN" />);
        expect(playSound).not.toHaveBeenCalled();
        fireEvent.click(screen.getByTestId('betrayal-endgame-ending-continue'));
        expect(playSound).toHaveBeenCalledExactlyOnceWith(core.endgameResult!.winners.includes(viewer) ? MANOR_SFX.win : MANOR_SFX.lose);
    });
    it('切换结算人物后显示对应档案，且没有提交重开', () => {
        const onClick = vi.fn();
        renderScreen({ rematch: { label: '再来一局', onClick } });
        fireEvent.click(screen.getByTestId('betrayal-endgame-ending-continue'));
        const roster = screen.getByRole('navigation', { name: '探索者' });
        const original = screen.getByTestId('betrayal-final-explorer');
        const next = roster.querySelector<HTMLButtonElement>('button[aria-pressed="false"]');
        expect(next).toBeTruthy();
        fireEvent.click(next!);
        expect(next!.getAttribute('aria-pressed')).toBe('true');
        expect(screen.getByTestId('betrayal-final-explorer')).not.toBe(original);
        expect(roster.querySelectorAll('[aria-pressed="true"]')).toHaveLength(1);
        expect(onClick).not.toHaveBeenCalled();
    });

    it('同一结局的胜负标题以当前座位为准，旁观者看到胜方', () => {
        const core = playMummyScenarioToTraitorVictory();
        const winner = core.endgameResult!.winners[0];
        const loser = core.playerIds.find(id => !core.endgameResult!.winners.includes(id))!;
        const { rerender } = render(<EndgameScreen core={core} effectiveLocale="zh-CN" viewerPlayerId={winner} />);
        fireEvent.click(screen.getByTestId('betrayal-endgame-ending-continue'));
        expect(screen.getAllByText('胜利', { exact: true })).toHaveLength(2);
        expect(core.endgameResult?.survivorsEscaped).toEqual([]);
        expect(screen.getByTestId(`betrayal-endgame-survivor-${loser}`)).toBeTruthy();
        expect(screen.queryByTestId(`betrayal-endgame-survivor-${winner}`)).toBeNull();
        rerender(<EndgameScreen core={core} effectiveLocale="zh-CN" viewerPlayerId={loser} />);
        expect(screen.getAllByText('失败', { exact: true })).toHaveLength(2);
        rerender(<EndgameScreen core={core} effectiveLocale="zh-CN" viewerPlayerId={null} />);
        expect(screen.queryByText('失败', { exact: true })).toBeNull();
        expect(screen.getAllByText('叛徒得逞', { exact: true }).length).toBeGreaterThan(0);
    });
    it('再来一局与返回大厅按钮接通回调', () => {
        const onRematch = vi.fn();
        const onBackToLobby = vi.fn();
        renderScreen({ rematch: { label: '再来一局', onClick: onRematch }, onBackToLobby });

        fireEvent.click(screen.getByTestId('betrayal-endgame-ending-continue'));
        fireEvent.click(screen.getByTestId('betrayal-endgame-rematch'));
        expect(onRematch).toHaveBeenCalledTimes(1);
        fireEvent.click(screen.getByTestId('betrayal-endgame-lobby'));
        expect(onBackToLobby).toHaveBeenCalledTimes(1);
    });

    it('日志按钮重新打开终局朗读', () => {
        renderScreen();

        fireEvent.click(screen.getByTestId('betrayal-endgame-ending-continue'));
        expect(screen.queryByTestId('betrayal-endgame-ending-stage')).toBeNull();
        fireEvent.click(screen.getByTestId('betrayal-endgame-logs'));
        expect(screen.getByTestId('betrayal-endgame-ending-stage')).toBeTruthy();
    });

    it('多人投票等待时展示提示并支持取消投票', () => {
        const onVote = vi.fn();
        renderScreen({ rematch: { label: '取消投票', onClick: onVote, hint: '等待对手确认…' } });

        fireEvent.click(screen.getByTestId('betrayal-endgame-ending-continue'));
        expect(screen.getByTestId('betrayal-endgame-rematch-hint').textContent).toBe('等待对手确认…');
        fireEvent.click(screen.getByTestId('betrayal-endgame-rematch'));
        expect(onVote).toHaveBeenCalledTimes(1);
    });

    it('旁观者隐藏重赛按钮但保留返回大厅', () => {
        const onBackToLobby = vi.fn();
        renderScreen({ rematch: null, onBackToLobby });

        fireEvent.click(screen.getByTestId('betrayal-endgame-ending-continue'));
        expect(screen.queryByTestId('betrayal-endgame-rematch')).toBeNull();
        fireEvent.click(screen.getByTestId('betrayal-endgame-lobby'));
        expect(onBackToLobby).toHaveBeenCalledTimes(1);
    });

    it('支持在结局朗读与战报弹窗阶段隐藏查看棋盘并重新展开', () => {
        renderScreen();

        expect(screen.getByTestId('betrayal-endgame-ending-stage')).toBeInTheDocument();
        fireEvent.click(screen.getByTestId('endgame-overlay-collapse'));
        expect(screen.queryByTestId('betrayal-endgame-screen')).toBeNull();
        expect(screen.getByTestId('betrayal-endgame-collapsed-bar').className).toContain('pointer-events-none');

        fireEvent.click(screen.getByTestId('endgame-overlay-expand'));
        expect(screen.getByTestId('betrayal-endgame-ending-stage')).toBeInTheDocument();

        fireEvent.click(screen.getByTestId('betrayal-endgame-ending-continue'));
        expect(screen.getByTestId('betrayal-endgame-result-report')).toBeInTheDocument();
        fireEvent.click(screen.getByTestId('endgame-overlay-collapse'));
        expect(screen.queryByTestId('betrayal-endgame-screen')).toBeNull();

        fireEvent.click(screen.getByTestId('endgame-overlay-expand'));
        expect(screen.getByTestId('betrayal-endgame-result-report')).toBeInTheDocument();
    });
    it.each([
        [true, 'ring', 'sand-ring'],
        [false, 'holy-symbol', 'sand-fall'],
    ] as const)('按返棺状态选片，带女孩 %s，信物 %s', (girl, offering, film) => {
        const core = playMummyScenarioToTraitorVictory();
        const mummy = core.scenarioRuntime.mummy!;
        mummy.girlHeldByMummy = girl;
        mummy.mummyCarriedOmenIds = [offering];
        if (!girl) core.scenarioRuntime.deadExplorerPlayerIds = ['0', '1', '2'].filter(id => id !== core.scenarioRuntime.traitorPlayerId);
        render(<EndgameScreen core={core} effectiveLocale="zh-CN" viewerPlayerId="0" />);
        const stage = screen.getByTestId('betrayal-endgame-ending-narration');
        expect(stage.querySelector('video')?.getAttribute('src')).toContain('/narrated/' + film + '.mp4');
        if (!girl) expect(stage.textContent).not.toContain('女孩');
    });
    it.each([
        ['mummy-rampage', 'survivors', 'sand-freed'],
        ['mummy-rampage', 'traitor', 'sand-lost'],
        ['blood-from-a-stone', 'survivors', 'stone-freed'],
        ['blood-from-a-stone', 'haunt', 'stone-lost'],
        ['upon-reflection', 'survivors', 'mirror-freed'],
        ['upon-reflection', 'haunt', 'mirror-lost'],
    ] as const)('实际结果决定影片 %s %s', (hauntId, outcome, movie) => {
        const core = outcome === 'traitor' ? playMummyScenarioToTraitorVictory() : playFirstScenarioToSurvivorVictory();
        core.endgameResult = { ...core.endgameResult!, hauntId, outcome };
        const cover = vi.fn();
        render(<EndgameScreen core={core} effectiveLocale="zh-CN" viewerPlayerId="0" onFilmCoverChange={cover} />);
        expect(cover).toHaveBeenLastCalledWith(true);
        const stage = screen.getByTestId('betrayal-endgame-ending-narration');
        expect(stage.querySelector('video')?.getAttribute('src')).toContain('/' + movie + '.mp4');
        fireEvent.click(screen.getByTestId('betrayal-endgame-ending-continue'));
        expect(screen.getByTestId('betrayal-endgame-result-report')).toBeVisible();
        expect(cover).toHaveBeenLastCalledWith(false);
    });
});
