import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameModeProvider } from '../../../contexts/GameModeContext';
import { ToastProvider, useToast } from '../../../contexts/ToastContext';
import { TutorialProvider } from '../../../contexts/TutorialContext';
import MageWarsBoard from '../Board';
import { getMageWarsSpellCardFromConfig } from '../data/configPackage';
import { MAGE_WARS_COMMANDS, type MageWarsCore } from '../domain';
import type { MageWarsCommand } from '../domain/commands';
import { ARENA_ZONE_IDS } from '../domain/ids';
import { ObjectSpellFlowBanner } from '../ui/ObjectSpellFlowBanner';
import type { MatchState } from '../../../engine/types';
import { makeArenaObject, planCommand, runCommand, setupState, withArenaObject } from './helpers/domainFlowHarness';

beforeEach(() => {
    vi.stubGlobal('ResizeObserver', class {
        observe() {}
        unobserve() {}
        disconnect() {}
    });
});

afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
});

function ToastProbe() {
    const { toasts } = useToast();
    return (
        <div data-testid="test-toasts">
            {toasts.map((item) => (item.message.kind === 'text' ? item.message.text : JSON.stringify(item.message))).join('|')}
        </div>
    );
}

describe('Mage Wars spawn point board entry', () => {
    it('shows planning guidance when an unplanned lair remains selected', () => {
        const initial = setupState('planning');
        const lair = makeArenaObject('player-lair', '0', ARENA_ZONE_IDS.B2, {
            kind: 'conjuration',
            name: '巢穴',
            sourceSpellCardId: 2218,
            spellcastingSource: getMageWarsSpellCardFromConfig(2218)?.spellcastingSource,
        });
        const core = withArenaObject(initial.core, lair);
        render(<ObjectSpellFlowBanner hidden={false} phase="planning" canAct activePlayerId="0" core={core} selectedObject={lair} />);

        expect(screen.getByTestId('mage-wars-object-spell-banner').getAttribute('data-banner-mode')).toBe('planning-guidance');
    });

    it('plans for the lair from the spellbook and deploys from its own zone and mana', () => {
        const initial = setupState('planning');
        const lair = makeArenaObject('player-lair', '0', ARENA_ZONE_IDS.B2, {
            kind: 'conjuration',
            name: '巢穴',
            sourceSpellCardId: 2218,
            actionReady: false,
            mana: 4,
            spellcastingSource: getMageWarsSpellCardFromConfig(2218)?.spellcastingSource,
        });
        const state = { ...initial, core: withArenaObject(initial.core, lair) };
        const dispatch = vi.fn();
        const board = (G: MatchState<MageWarsCore>) => (
            <ToastProvider>
                <ToastProbe />
                <GameModeProvider mode="test">
                    <TutorialProvider>
                        <MageWarsBoard G={G} playerID="0" dispatch={dispatch} isMultiplayer={false} isConnected />
                    </TutorialProvider>
                </GameModeProvider>
            </ToastProvider>
        );
        const { container, rerender } = render(board(state));
        const lairCard = () => container.querySelector('[data-testid="mage-wars-zone-field-card"][data-object-id="player-lair"]')!;
        const readCommand = (): MageWarsCommand => {
            const [type, payload] = dispatch.mock.lastCall!;
            return { type, playerId: '0', payload } as MageWarsCommand;
        };

        expect(lairCard().querySelector('[data-testid="mage-wars-object-mana-badge"]')?.getAttribute('data-object-mana')).toBe('4');

        fireEvent.click(lairCard());
        expect(lairCard().getAttribute('data-field-card-role')).toBe('source');
        expect(screen.getByTestId('mage-wars-object-spell-banner').getAttribute('data-banner-mode')).toBe('planning');
        fireEvent.click(screen.getByTestId('mage-wars-spellbook-category-creature'));
        const fox = () => container.querySelector('[data-testid="mage-wars-desktop-spellbook-card"][data-source-card-id="2812"]');
        for (let page = 0; !fox() && page < 10; page += 1) {
            const nextPage = screen.getByTestId<HTMLButtonElement>('mage-wars-spellbook-next-page');
            if (nextPage.disabled) break;
            fireEvent.click(nextPage);
        }
        expect(fox()).not.toBeNull();
        fireEvent.click(fox()!);
        expect(dispatch).toHaveBeenCalledWith(MAGE_WARS_COMMANDS.PLAN_OBJECT_SPELL, {
            objectId: lair.id, spellCardId: 2812,
        });
        const planned = runCommand(state, readCommand());
        expect(planned.success).toBe(true);
        expect(planned.state.core.objects[lair.id].preparedSpellCardId).toBe(2812);
        rerender(board(planned.state));
        expect(lairCard().querySelector('[data-testid="mage-wars-object-prepared-spell-overlay"]')?.getAttribute('data-prepared-spell-card-id')).toBe('2812');

        const inspectBtn = lairCard().parentElement?.querySelector('[data-testid="mage-wars-card-inspect-button"]');
        if (inspectBtn) {
            fireEvent.click(inspectBtn);
            expect(screen.getByTestId('mage-wars-card-magnify-prepared-spell').getAttribute('data-prepared-spell-card-id')).toBe('2812');
            fireEvent.click(screen.getByTestId('mage-wars-card-magnify-overlay'));
        }

        const ours = runCommand(planned.state, planCommand([]));
        const both = runCommand(ours.state, planCommand([], '1'));
        expect(both.state.sys.phase).toBe('deployment');
        expect(both.state.core.players['0'].preparedSpellCardIds).toEqual([]);

        dispatch.mockClear();
        rerender(board(both.state));
        expect(lairCard().querySelector('[data-testid="mage-wars-object-prepared-spell-overlay"]')?.getAttribute('data-prepared-spell-card-id')).toBe('2812');
        expect(screen.getByTestId('mage-wars-object-spell-banner').getAttribute('data-banner-mode')).toBe('deployment-guidance');

        fireEvent.click(lairCard());
        expect(screen.getByTestId('mage-wars-object-spell-banner').getAttribute('data-banner-mode')).toBe('casting');
        const lairZone = screen.getByTestId('mage-wars-arena-zone-b2');
        expect(lairZone.getAttribute('data-legal-target-zone')).toBe('true');
        expect(screen.getByTestId('mage-wars-arena-zone-a3').getAttribute('data-legal-target-zone')).toBeNull();
        fireEvent.click(lairZone);
        expect(dispatch).toHaveBeenCalledOnce();
        expect(dispatch).toHaveBeenCalledWith(MAGE_WARS_COMMANDS.CAST_SPELL, {
            casterObjectId: lair.id, spellCardId: 2812, manaCost: 5, targetZoneId: ARENA_ZONE_IDS.B2,
        });
        const cast = runCommand(both.state, readCommand());
        expect(cast.success).toBe(true);
        expect(cast.state.core.objects[lair.id]).toMatchObject({ preparedSpellCardId: undefined, mana: 0 });
        expect(cast.state.core.players['0'].mana).toBe(both.state.core.players['0'].mana - 1);
        expect(Object.values(cast.state.core.objects)).toContainEqual(expect.objectContaining({
            kind: 'creature', sourceSpellCardId: 2812, zoneId: ARENA_ZONE_IDS.B2,
        }));
    });

    it('explains why mage-planned creatures cannot cast during deployment phase instead of generic wrongPhase', () => {
        const state = setupState('planning');
        const planned = runCommand(state, planCommand([2812])).state;
        const deployment = runCommand(planned, planCommand([], '1')).state;
        expect(deployment.sys.phase).toBe('deployment');
        const dispatch = vi.fn();
        const { container } = render(
            <ToastProvider>
                <ToastProbe />
                <GameModeProvider mode="test">
                    <TutorialProvider>
                        <MageWarsBoard G={deployment} playerID="0" dispatch={dispatch} isMultiplayer={false} isConnected />
                    </TutorialProvider>
                </GameModeProvider>
            </ToastProvider>,
        );
        expect(screen.getByTestId('mage-wars-object-spell-banner').getAttribute('data-banner-mode')).toBe('deployment-guidance');
        const preparedFox = container.querySelector('[data-testid="mage-wars-desktop-prepared-card"][data-source-card-id="2812"]')!;
        expect(preparedFox.getAttribute('data-primary-action-state')).toBe('disabled');
        fireEvent.click(preparedFox);
        expect(dispatch).not.toHaveBeenCalled();
        expect(screen.getByTestId('mage-wars-object-spell-banner').textContent).toContain('error.magePreparedInDeployment');
        expect(screen.getByTestId('test-toasts').textContent).not.toContain('error.magePreparedInDeployment');
    });
});
