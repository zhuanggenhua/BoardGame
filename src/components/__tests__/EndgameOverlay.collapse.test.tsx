/* @vitest-environment happy-dom */
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { EndgameOverlay } from '../game/framework/widgets/EndgameOverlay';
import commonLocale from '../../../public/locales/zh-CN/common.json';

type TranslationTree = Record<string, string | TranslationTree>;

function makeTranslate(bundle: TranslationTree) {
    return function translate(key: string): string {
        const resolved = key.split('.').reduce<string | TranslationTree | undefined>((value, segment) => {
            if (!value || typeof value === 'string') return undefined;
            return value[segment];
        }, bundle);
        return typeof resolved === 'string' ? resolved : key;
    };
}

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: makeTranslate(commonLocale as TranslationTree),
        i18n: { language: 'zh-CN' },
    }),
    initReactI18next: { type: '3rdParty', init: vi.fn() },
}));

vi.mock('../common/animations', () => ({
    VictoryParticles: () => null,
}));

describe('EndgameOverlay 隐藏与展开复盘控制', () => {
    it('终局弹窗支持隐藏查看棋盘并可再次展开，且重开重置后恢复默认展开态', async () => {
        const { rerender } = render(
            <MemoryRouter>
                <EndgameOverlay isGameOver={true} result={{ winner: '0' }} playerID="0" />
            </MemoryRouter>,
        );

        await waitFor(() => {
            expect(screen.getByTestId('endgame-overlay')).toBeInTheDocument();
            expect(screen.getByTestId('endgame-overlay-collapse')).toBeInTheDocument();
        });

        fireEvent.click(screen.getByTestId('endgame-overlay-collapse'));

        await waitFor(() => {
            expect(screen.queryByTestId('endgame-overlay')).not.toBeInTheDocument();
            expect(screen.getByTestId('endgame-overlay-collapsed-bar')).toBeInTheDocument();
            expect(screen.getByTestId('endgame-overlay-expand')).toBeInTheDocument();
        });
        expect(screen.getByTestId('endgame-overlay-collapsed-bar').className).toContain('pointer-events-none');

        fireEvent.click(screen.getByTestId('endgame-overlay-expand'));

        await waitFor(() => {
            expect(screen.getByTestId('endgame-overlay')).toBeInTheDocument();
            expect(screen.queryByTestId('endgame-overlay-collapsed-bar')).not.toBeInTheDocument();
        });

        // 隐藏后再重开一局，下一局终局必须恢复默认展开态
        fireEvent.click(screen.getByTestId('endgame-overlay-collapse'));
        await waitFor(() => {
            expect(screen.getByTestId('endgame-overlay-collapsed-bar')).toBeInTheDocument();
        });

        rerender(
            <MemoryRouter>
                <EndgameOverlay isGameOver={false} result={undefined} playerID="0" />
            </MemoryRouter>,
        );
        await waitFor(() => {
            expect(screen.queryByTestId('endgame-overlay-collapsed-bar')).not.toBeInTheDocument();
        });

        rerender(
            <MemoryRouter>
                <EndgameOverlay isGameOver={true} result={{ winner: '1' }} playerID="0" />
            </MemoryRouter>,
        );
        await waitFor(() => {
            expect(screen.getByTestId('endgame-overlay')).toBeInTheDocument();
        });
    });

    it('allowCollapse=false 时不展示隐藏按钮', async () => {
        render(
            <MemoryRouter>
                <EndgameOverlay isGameOver={true} result={{ winner: '0' }} playerID="0" allowCollapse={false} />
            </MemoryRouter>,
        );

        await waitFor(() => {
            expect(screen.getByTestId('endgame-overlay-content')).toBeInTheDocument();
        });
        expect(screen.queryByTestId('endgame-overlay-collapse')).not.toBeInTheDocument();
    });
});
