/* @vitest-environment happy-dom */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import {
    FantasyRealmsRematchButton,
    resolveFantasyRealmsEndgameOutcome,
} from '../ui/EndgameContent';
import { RematchActions } from '../../../components/game/framework/widgets/RematchActions';
import commonLocale from '../../../../public/locales/zh-CN/common.json';

type TranslationTree = Record<string, string | TranslationTree>;

function makeTranslate(bundle: TranslationTree) {
    return function translate(key: string, options?: Record<string, unknown>): string {
        const resolved = key.split('.').reduce<string | TranslationTree | undefined>((value, segment) => {
            if (!value || typeof value === 'string') return undefined;
            return value[segment];
        }, bundle);
        if (typeof resolved !== 'string') return key;
        return resolved.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, token: string) => String(options?.[token] ?? ''));
    };
}

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: makeTranslate(commonLocale as TranslationTree),
        i18n: { language: 'zh-CN' },
    }),
    initReactI18next: { type: '3rdParty', init: vi.fn() },
}));

function makeResult(overrides?: Partial<{ winner: string; winners: string[]; draw: boolean }>) {
    return { winner: '0', winners: ['0'], draw: false, ...overrides };
}

describe('幻想国度终局胜负语义（resolveFantasyRealmsEndgameOutcome）', () => {
    it('按玩家视角返回 victory / defeat / draw / gameOver', () => {
        expect(resolveFantasyRealmsEndgameOutcome(makeResult(), '0')).toBe('victory');
        expect(resolveFantasyRealmsEndgameOutcome(makeResult({ winner: '1', winners: ['1'] }), '0')).toBe('defeat');
        expect(resolveFantasyRealmsEndgameOutcome(makeResult({ draw: true, winner: '', winners: [] }), '0')).toBe('draw');
        expect(resolveFantasyRealmsEndgameOutcome(makeResult(), null)).toBe('gameOver');
    });
});

describe('幻想国度终局内联按钮（FantasyRealmsRematchButton）', () => {
    function renderActions(options?: {
        isMultiplayer?: boolean;
        reset?: () => void;
        onVote?: () => void;
        rematchState?: { votes: Record<string, boolean>; ready: boolean; revision: number };
    }) {
        return render(
            <MemoryRouter>
                <RematchActions
                    playerID="0"
                    reset={options?.reset}
                    isMultiplayer={options?.isMultiplayer ?? false}
                    totalPlayers={2}
                    rematchState={options?.rematchState}
                    onVote={options?.onVote}
                    renderButton={(button) => <FantasyRealmsRematchButton {...button} />}
                />
            </MemoryRouter>,
        );
    }

    it('单人模式：再来一局调用 reset', () => {
        const reset = vi.fn();
        renderActions({ reset });
        fireEvent.click(screen.getByTestId('fantasyrealms-endgame-playAgain'));
        expect(reset).toHaveBeenCalledTimes(1);
    });

    it('多人模式：投票调用 onVote 而非 reset', () => {
        const reset = vi.fn();
        const onVote = vi.fn();
        renderActions({
            isMultiplayer: true,
            reset,
            onVote,
            rematchState: { votes: {}, ready: false, revision: 0 },
        });
        fireEvent.click(screen.getByTestId('fantasyrealms-endgame-vote'));
        expect(onVote).toHaveBeenCalledTimes(1);
        expect(reset).not.toHaveBeenCalled();
    });

    it('已投票后显示取消投票并调用 onVote', () => {
        const onVote = vi.fn();
        renderActions({
            isMultiplayer: true,
            onVote,
            rematchState: { votes: { '0': true }, ready: false, revision: 1 },
        });
        fireEvent.click(screen.getByTestId('fantasyrealms-endgame-cancelVote'));
        expect(onVote).toHaveBeenCalledTimes(1);
    });
});
