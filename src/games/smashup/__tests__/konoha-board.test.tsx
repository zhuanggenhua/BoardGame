import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { initAllAbilities, resetAbilityInit } from '../abilities';
import Board from '../Board';
import { DebugProvider } from '../../../contexts/DebugContext';
import { ToastProvider } from '../../../contexts/ToastContext';
import { TutorialProvider } from '../../../contexts/TutorialContext';
import { SmashUpOverlayProvider } from '../ui/SmashUpOverlayContext';
import type { SmashUpCommand } from '../domain/types';
import { getFirstPrompt, getPromptSourceId, getPromptPlayerId, makeBase, makeCard, makeMatchState, makeMinion, makePlayer, makeState } from './helpers';
import { runCommand } from './testRunner';

vi.mock('../../../lib/audio/useGameAudio', async importOriginal => ({
    ...await importOriginal<typeof import('../../../lib/audio/useGameAudio')>(),
    useGameAudio: vi.fn(), playSound: vi.fn(), playDeniedSound: vi.fn(),
}));
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ user: null, token: null }) }));

it('木叶牌桌代表态：卡卡西复制佐助并交换，打出终末谷之战，双方让过后回手', async () => {
    resetAbilityInit();
    initAllAbilities();
    let state = makeMatchState(makeState({
        players: {
            '0': makePlayer('0', { factions: ['diy_konoha','dinosaurs'], hand: [
                makeCard('fight','diy_konoha_final_valley_battle','action','0'),
                makeCard('clone','diy_konoha_naruto','0'),
            ] }),
            '1': makePlayer('1', { factions: ['wizards','aliens'], hand: [makeCard('alien','alien_scout','1')] }),
        },
        bases: [
            makeBase('base_the_jungle', [makeMinion('k','diy_konoha_kakashi','0',5)]),
            makeBase('base_the_mothership', [makeMinion('s','diy_konoha_sasuke','0',3),makeMinion('m','wizard_chronomage','1',3)]),
            makeBase('base_the_homeworld'),
        ],
    }));
    let playerID = '0';
    let now = 1;
    const dispatch = (type: string, payload: unknown) => {
        const result = runCommand(state, { type, playerId: playerID, payload, timestamp: now++ } as SmashUpCommand);
        if (!result.success) throw new Error(result.error);
        state = result.finalState;
    };
    const view = () => <MemoryRouter><DebugProvider><ToastProvider><TutorialProvider><SmashUpOverlayProvider>
        <Board G={state} dispatch={dispatch} playerID={playerID} isMultiplayer />
    </SmashUpOverlayProvider></TutorialProvider></ToastProvider></DebugProvider></MemoryRouter>;
    const { rerender } = render(view());
    const unit = (uid: string) => document.querySelector(`[data-minion-uid="${uid}"]`)!;
    const hand = (uid: string) => screen.getByTestId('su-hand-area').querySelector(`[data-card-uid="${uid}"]`)!;
    const click = async (el: Element, next: string | null) => {
        expect(el).toBeInTheDocument();
        fireEvent.click(el);
        await waitFor(() => expect(getPromptSourceId(getFirstPrompt(state)) ?? null).toBe(next));
        rerender(view());
    };
    await click(unit('k'), 'diy_konoha_kakashi');
    expect(unit('s')).toHaveAttribute('data-highlighted','true');
    await click(unit('s'), null);
    expect(state.core.bases[0].minions[0].metadata?.grantedAbility).toBe('diy_konoha_sasuke');
    await click(unit('k'), 'diy_konoha_sasuke');
    await click(unit('s'), null);
    expect(state.core.bases[0].minions[0].uid).toBe('s');
    await click(hand('fight'), null);
    expect(state.core.players['0'].actionsPlayed).toBe(0);
    await click(hand('fight'), 'diy_konoha_final_valley_battle');
    expect(unit('s')).not.toHaveAttribute('data-highlighted','true');
    await click(unit('k'), 'diy_konoha_final_valley_battle_second');
    await click(unit('m'), 'smashup_duel_card');
    await click(screen.getByTestId('su-hand-prompt-skip-option'), 'smashup_duel_card');
    expect(getPromptPlayerId(getFirstPrompt(state))).toBe('1');
    playerID = '1';
    rerender(view());
    await click(screen.getByTestId('su-hand-prompt-skip-option'), null);
    playerID = '0';
    rerender(view());
    expect(state.core.activeDuel).toBeFalsy();
    expect(state.core.players['0'].hand.find(c => c.uid === 'm')?.owner).toBe('1');
    expect(hand('m')).toBeInTheDocument();
    expect(unit('m')).toBeNull();
}, 30000);
