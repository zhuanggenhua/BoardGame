import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HiddenEnchantmentControls } from '../ui/HiddenEnchantmentControls';
import { ARENA_ZONE_IDS } from '../domain/ids';
import { makeArenaObject, setupState, withArenaObject } from './helpers/domainFlowHarness';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ i18n: { language: 'zh-CN' }, t: (key: string, options?: { cost?: number }) => `${key}${options?.cost === undefined ? '' : `:${options.cost}`}` }) }));
afterEach(cleanup);

describe('hidden enchantment controls', () => {
    it('shows only the controlling player their cost and dispatches their legal reveal', () => {
        const base = setupState('creatureAction');
        const own = makeArenaObject('own-enchantment', '0', ARENA_ZONE_IDS.A2, { kind: 'enchantment', sourceSpellCardId: 1917, name: 'Own secret', revealed: false, anchoredToPlayerId: '0' });
        const opponent = makeArenaObject('other-enchantment', '1', ARENA_ZONE_IDS.A2, { kind: 'enchantment', sourceSpellCardId: 1914, name: 'Opponent secret', revealed: false });
        const core = withArenaObject(withArenaObject(base.core, own), opponent);
        const onReveal = vi.fn();
        render(<HiddenEnchantmentControls state={{ ...base, core }} playerId="0" onReveal={onReveal} />);
        expect(screen.getByText(/Own secret/)).toBeTruthy();
        expect(screen.queryByText(/Opponent secret/)).toBeNull();
        expect(screen.getByText('privateZones.revealCost:3')).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: 'privateZones.reveal' }));
        expect(onReveal).toHaveBeenCalledWith(own.id);
    });

    it('explains insufficient mana without dispatching a reveal', () => {
        const base = setupState('creatureAction');
        const own = makeArenaObject('unaffordable', '0', ARENA_ZONE_IDS.A2, { kind: 'enchantment', sourceSpellCardId: 1917, revealed: false, anchoredToPlayerId: '0' });
        const core = withArenaObject(base.core, own);
        core.players['0'] = { ...core.players['0'], mana: 0 };
        const onReveal = vi.fn();
        render(<HiddenEnchantmentControls state={{ ...base, core }} playerId="0" onReveal={onReveal} />);
        expect(screen.getByText('privateZones.revealInsufficient')).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: 'privateZones.reveal' }));
        expect(onReveal).not.toHaveBeenCalled();
    });
});
