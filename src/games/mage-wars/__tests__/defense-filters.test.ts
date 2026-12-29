import { expect, it } from 'vitest';
import { MAGE_WARS_COMMANDS as C } from '../domain';
import { MAGE_WARS_EVENTS as E } from '../domain/events';
import { cast, place, prepared } from './helpers/cardScenario';
import { runCommand } from './helpers/domainFlowHarness';

it.each([[1818, true], [1819, false], [3715, true]] as const)('%i 防御标识对法师的近战和远程法术分别生效', (card, melee) => {
    for (const basic of [true, false]) {
        const s = prepared(1700);
        place(s, 'def', card, '1', { anchoredToPlayerId: '1', revealed: true, combatProfilesSource: 'config' });
        const result = basic
            ? runCommand(s, { type: C.DECLARE_ATTACK, playerId: '0', payload: { targetPlayerId: '1' } })
            : cast(s, { targetPlayerId: '1' });
        expect(result.success, result.error).toBe(true);
        expect(result.events.some(e => e.type === E.DEFENSE_AVAILABLE), basic ? '近战' : '远程').toBe(basic === melee);
    }
});
