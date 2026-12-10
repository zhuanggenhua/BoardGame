import { describe, expect, it } from 'vitest';
import { getMageWarsSpellCardFromConfig } from '../data/configPackage';
import { isMageWarsLegalVisibleEnchantmentTarget, resolveMageWarsEnchantmentCosts, resolveMageWarsEnchantmentRevealManaCost, resolveMageWarsSpellCost } from '../domain/spellRules';
import { ARENA_ZONE_IDS, MAGE_IDS } from '../domain/ids';
import { makeArenaObject, setupState, withArenaObject, fixedRandom, playerIds, withPreparedPlayerMage, runCommand } from './helpers/domainFlowHarness';
import { executePipeline } from '../../../engine/pipeline';
import { MageWarsDomain, MAGE_WARS_COMMANDS } from '../domain';
import { engineConfig } from '../game';

describe('enchantment cost fields', () => {
    it.each([1801, 1814, 1815, 1912])('does not allow non-mage card %i on a mage', (cardId) => {
        const spell = getMageWarsSpellCardFromConfig(cardId)!;
        expect(isMageWarsLegalVisibleEnchantmentTarget(setupState('creatureAction').core, spell, { targetPlayerId: '0' })).toBe(false);
    });
    it('casts on a mage and charges magebind with the reveal ring', () => {
        const base = setupState('creatureAction');
        let core = withPreparedPlayerMage(base.core, '0', MAGE_IDS.BEASTMASTER_APPRENTICE, [1821], 20);
        core = { ...core, players: { ...core.players, '0': { ...core.players['0'], spellbookEntries: [...(core.players['0'].spellbookEntries ?? []), { spellCardId: 1821, count: 1 }] } } };
        const ring = makeArenaObject('reveal-ring', '0', core.players['0'].mageZoneId, {
            kind: 'equipment', sourceSpellCardId: 3713, anchoredToPlayerId: '0',
        });
        core = withArenaObject(core, ring);
        const cast = runCommand({ ...base, core }, { type: MAGE_WARS_COMMANDS.CAST_SPELL, playerId: '0', payload: { spellCardId: 1821, manaCost: 2, targetPlayerId: '0' } });
        expect(cast.success, cast.error).toBe(true);
        const enchantment = Object.values(cast.state.core.objects).find((object) => object.sourceSpellCardId === 1821)!;
        expect(enchantment.anchoredToPlayerId).toBe('0');
        expect(enchantment.revealed).toBe(false);
        expect(resolveMageWarsEnchantmentRevealManaCost(cast.state.core, enchantment)).toBe(3);
        const revealed = runCommand(cast.state, { type: MAGE_WARS_COMMANDS.REVEAL_ENCHANTMENT, playerId: '0', payload: { objectId: enchantment.id } });
        expect(revealed.success, revealed.error).toBe(true);
        expect(revealed.state.core.players['0'].mana).toBe(15);
        expect(revealed.state.core.objects[enchantment.id].revealed).toBe(true);
    });
    it.each([
        [1914, 2, 3], // 巨熊力量：附着对象
        [1823, 2, 2], // 狱火陷阱：附着区域
        [1901, 2, 2], // 法力失效：强制响应
        [1811, 2, 0], // 诱饵：零揭示费
    ])('splits card %i into casting and reveal costs', (id, cast, reveal) => {
        const spell = getMageWarsSpellCardFromConfig(id);
        expect(spell).toBeDefined();
        expect(resolveMageWarsEnchantmentCosts(spell!)).toEqual({ cast, reveal });
    });

    it('does not interpret non-enchantment or invalid costs as enchantment costs', () => {
        expect(resolveMageWarsEnchantmentCosts({ spellType: '咒语', rawCost: '2 + 3' })).toBeUndefined();
        expect(resolveMageWarsEnchantmentCosts({ spellType: '结界', rawCost: '2 + X' })).toBeUndefined();
    });

    it('charges Doom separately when cast and revealed', () => {
        expect(resolveMageWarsSpellCost(1825, 0, { timing: 'cast' })?.manaCost).toBe(2);
        expect(resolveMageWarsSpellCost(1825, 0, { timing: 'reveal' })?.manaCost).toBe(1);
    });

    it('charges Spell Reversal separately when cast and revealed', () => {
        expect(resolveMageWarsSpellCost(1905, 0, { timing: 'cast' })?.manaCost).toBe(2);
        expect(resolveMageWarsSpellCost(1905, 0, { timing: 'reveal' })?.manaCost).toBe(5);
    });

    it.each([[1813, 2], [1916, 1], [1917, 1]])(
        'applies card %i magebind %i only when attached to a mage', (id, magebind) => {
            const spell = getMageWarsSpellCardFromConfig(id)!;
            const cost = resolveMageWarsEnchantmentCosts(spell)!;
            const core = setupState('creatureAction').core;
            const enchantment = makeArenaObject('hidden', '0', ARENA_ZONE_IDS.A2, {
                kind: 'enchantment', sourceSpellCardId: id, revealed: false, anchoredToObjectId: 'creature',
            });
            expect(spell.semantics?.magebind).toBe(magebind);
            expect(resolveMageWarsEnchantmentRevealManaCost(core, enchantment)).toBe(cost.reveal);
            expect(resolveMageWarsEnchantmentRevealManaCost(core, {
                ...enchantment, anchoredToObjectId: undefined, anchoredToPlayerId: '1',
            })).toBe(cost.reveal + magebind);
        },
    );
    it('reveals force grip between actions for the non-active controller and restrains its target', () => {
        const base = setupState('creatureAction');
        const target = makeArenaObject('target', '0', ARENA_ZONE_IDS.A2, { kind: 'creature' });
        const grip = makeArenaObject('hidden-grip', '1', ARENA_ZONE_IDS.A2, {
            kind: 'enchantment', sourceSpellCardId: 1908, revealed: false, anchoredToObjectId: target.id,
        });
        const core = withArenaObject(withArenaObject(base.core, target), grip);
        const state = { ...base, core: { ...core, phaseActorId: '0', players: { ...core.players, '1': { ...core.players['1'], mana: 20 } } } };
        const command = { type: MAGE_WARS_COMMANDS.REVEAL_ENCHANTMENT, playerId: '1', payload: { objectId: grip.id } } as const;
        expect(MageWarsDomain.validate(state, command).valid).toBe(true);
        const cost = resolveMageWarsEnchantmentRevealManaCost(state.core, grip)!;
        const result = executePipeline({ domain: engineConfig.domain, systems: engineConfig.systems, systemsConfig: engineConfig.systemsConfig }, state, command, fixedRandom, playerIds);
        expect(result.success, result.error).toBe(true);
        expect(result.state.core.players['1'].mana).toBe(20 - cost);
        expect(result.state.core.objects[grip.id].revealed).toBe(true);
        expect(result.state.core.objects[target.id].restrainedByObjectId).toBe(grip.id);
    });

    it.each(['mage', 'creature'] as const)('charges magebind and uses the reveal ring once on a %s', (targetKind) => {
        const base = setupState('creatureAction');
        const creature = makeArenaObject('target', '0', ARENA_ZONE_IDS.A2);
        const enchantment = makeArenaObject('hidden-mana', '0', ARENA_ZONE_IDS.A2, {
            kind: 'enchantment', sourceSpellCardId: 1821, revealed: false,
            ...(targetKind === 'mage' ? { anchoredToPlayerId: '0' } : { anchoredToObjectId: creature.id }),
        });
        const ring = makeArenaObject('ring', '0', ARENA_ZONE_IDS.A2, {
            kind: 'equipment', sourceSpellCardId: 3713, anchoredToPlayerId: '0',
        });
        let core = withArenaObject(withArenaObject(withArenaObject(base.core, creature), enchantment), ring);
        core = { ...core, players: { ...core.players, '0': { ...core.players['0'], mana: 20 } } };
        const state = { ...base, core };
        expect(resolveMageWarsSpellCost(1821, 0, { core, playerId: '0', timing: 'cast' })?.manaCost).toBe(2);
        expect(resolveMageWarsEnchantmentRevealManaCost(core, enchantment)).toBe(targetKind === 'mage' ? 3 : 1);
        const result = executePipeline({ domain: engineConfig.domain, systems: engineConfig.systems, systemsConfig: engineConfig.systemsConfig }, state,
            { type: MAGE_WARS_COMMANDS.REVEAL_ENCHANTMENT, playerId: '0', payload: { objectId: enchantment.id } }, fixedRandom, playerIds);
        expect(result.success, result.error).toBe(true);
        expect(result.state.core.players['0'].mana).toBe(targetKind === 'mage' ? 17 : 19);
        expect(result.state.core.objects[ring.id].abilityUseRoundNumbers?.['mw.equipment.3713.spell-cost-reduction']).toBe(core.turnNumber);
    });

});
