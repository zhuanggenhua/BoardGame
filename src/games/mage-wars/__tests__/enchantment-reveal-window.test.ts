import { describe, expect, it } from 'vitest';
import { INTERACTION_COMMANDS } from '../../../engine/systems/InteractionSystem';
import { applyPlayerViewToState } from '../../../engine/ai/playerView';
import type { GameEngineConfig } from '../../../engine/transport/engineConfig';
import { engineConfig } from '../game';
import { MAGE_WARS_COMMANDS } from '../domain/commands';
import { MAGE_WARS_EVENTS } from '../domain/events';
import { ARENA_ZONE_IDS, MAGE_IDS } from '../domain/ids';
import { getMageWarsSpellCardFromConfig } from '../data/configPackage';
import { getCurrentPrompt, makeArenaObject, runCommand, setupState, withArenaObject, withPlayerInZone, withPreparedPlayerMage } from './helpers/domainFlowHarness';
import { getMageWarsObjectDefenseProfiles, getMageWarsObjectAttackProfile, resolveMageWarsObjectAegisValue, resolveMageWarsObjectEffectiveArmor, resolveMageWarsObjectMeleeDiceModifier, resolveMageWarsObjectRegeneration } from '../domain/spellRules';

describe('enchantment attack reveal window', () => {
    it.each(['pass', 'reveal'] as const)('1912 only affects an attack after its owner chooses %s', (choice) => {
        const base = setupState('creatureAction');
        const attacker = makeArenaObject('calm-attacker', '0', ARENA_ZONE_IDS.A2, { life: 20 });
        const defender = makeArenaObject('calm-defender', '1', ARENA_ZONE_IDS.A2, { life: 20 });
        const calm = makeArenaObject('hidden-calm', '1', ARENA_ZONE_IDS.A2, {
            kind: 'enchantment', sourceSpellCardId: 1912, revealed: false, anchoredToObjectId: attacker.id,
        });
        let core = [attacker, defender, calm].reduce(withArenaObject, base.core);
        core = { ...core, players: { ...core.players, '0': { ...core.players['0'], mana: 0 }, '1': { ...core.players['1'], mana: 20 } } };
        const attack = runCommand({ ...base, core }, { type: MAGE_WARS_COMMANDS.DECLARE_OBJECT_ATTACK, playerId: '0',
            payload: { attackerObjectId: attacker.id, attackProfileId: 'attack-0', targetObjectId: defender.id } });
        expect(attack.success, attack.error).toBe(true);
        const prompt = getCurrentPrompt(attack.state)!;
        const result = runCommand(attack.state, { type: INTERACTION_COMMANDS.RESPOND, playerId: '1',
            payload: { interactionId: prompt.id, optionId: choice } } as never);
        expect(result.success, result.error).toBe(true);
        expect(result.state.core.objects[calm.id].revealed).toBe(choice === 'reveal');
        expect(result.events.some((event) => event.type === MAGE_WARS_EVENTS.ATTACK_MISSED)).toBe(choice === 'reveal');
        expect(result.state.core.objects[defender.id].damage).toBe(choice === 'reveal' ? 0 : 2);
    });

    it('offers the defender a private reveal and applies armor to the same attack', () => {
        const base = setupState('creatureAction');
        const attacker = makeArenaObject('attacker', '0', ARENA_ZONE_IDS.A2, { life: 20 });
        const defender = makeArenaObject('defender', '1', ARENA_ZONE_IDS.A2, { life: 20 });
        const spell = getMageWarsSpellCardFromConfig(1917)!;
        const hidden = makeArenaObject('hidden-rhino', '1', ARENA_ZONE_IDS.A2, { kind: 'enchantment', sourceSpellCardId: 1917, sourceObjectId: spell.objectId, name: spell.name, revealed: false, anchoredToObjectId: defender.id });
        let core = withArenaObject(withArenaObject(withArenaObject(base.core, attacker), defender), hidden);
        core = { ...core, players: { ...core.players, '1': { ...core.players['1'], mana: 20 } } };
        const state = { ...base, core };
        expect(resolveMageWarsObjectEffectiveArmor(core, defender)).toBe(0);
        const attack = runCommand(state, { type: MAGE_WARS_COMMANDS.DECLARE_OBJECT_ATTACK, playerId: '0', payload: { attackerObjectId: attacker.id, attackProfileId: 'attack-0', targetObjectId: defender.id } });
        expect(attack.success, attack.error).toBe(true);
        expect(attack.events.map((event) => event.type)).toContain(MAGE_WARS_EVENTS.ENCHANTMENT_REVEAL_WINDOW);
        const prompt = getCurrentPrompt(attack.state)!;
        expect(prompt.playerId).toBe('1');
        expect(JSON.stringify(prompt.data)).toContain(spell.name);
        for (const viewer of ['0', null]) {
            const view = applyPlayerViewToState(engineConfig as unknown as GameEngineConfig, attack.state, viewer);
            const serialized = JSON.stringify({ object: (view.core as typeof core).objects[hidden.id], interaction: view.sys.interaction, eventStream: view.sys.eventStream, resolution: view.sys.resolution, actionLog: view.sys.actionLog });
            expect(serialized).not.toContain('1917');
            expect(serialized).not.toContain(spell.name);
        }
        const result = runCommand(attack.state, { type: INTERACTION_COMMANDS.RESPOND, playerId: '1', payload: { interactionId: prompt.id, optionId: 'reveal' } } as never);
        expect(result.success, result.error).toBe(true);
        expect(result.state.core.objects[hidden.id].revealed).toBe(true);
        expect(resolveMageWarsObjectEffectiveArmor(result.state.core, result.state.core.objects[defender.id])).toBe(2);
        expect(result.events.map((event) => event.type)).toContain(MAGE_WARS_EVENTS.ARENA_OBJECT_ATTACK_DECLARED);
        expect(result.state.core.objects[defender.id].damage).toBe(0);
    });
    it.each([1809, 1914, 1913])('isolates hidden card %i before reveal', (cardId) => {
        const base = setupState('creatureAction');
        const creature = makeArenaObject('test-creature', '0', ARENA_ZONE_IDS.A2);
        const spell = getMageWarsSpellCardFromConfig(cardId)!;
        const hidden = makeArenaObject('hidden-effect', '0', ARENA_ZONE_IDS.A2, {
            kind: 'enchantment', sourceSpellCardId: cardId, name: spell.name,
            attackOrTraitLine: spell.attackOrTraitLine, combatProfilesSource: 'config', revealed: false,
            ...(cardId === 1913 ? { anchoredToZoneId: creature.zoneId } : { anchoredToObjectId: creature.id }),
        });
        const core = withArenaObject(withArenaObject(base.core, creature), hidden);
        const revealed = { ...core, objects: { ...core.objects, [hidden.id]: { ...hidden, revealed: true } } };
        if (cardId === 1809) {
            expect(getMageWarsObjectDefenseProfiles(creature, core)).toHaveLength(0);
            expect(getMageWarsObjectDefenseProfiles(creature, revealed).length).toBeGreaterThan(0);
        } else if (cardId === 1914) {
            const profile = getMageWarsObjectAttackProfile(creature, 'attack-0')!;
            expect(resolveMageWarsObjectMeleeDiceModifier(core, creature, profile)).toBe(0);
            expect(resolveMageWarsObjectMeleeDiceModifier(revealed, creature, profile)).toBeGreaterThan(0);
        } else {
            expect(resolveMageWarsObjectAegisValue(core, creature)).toBe(0);
            expect(resolveMageWarsObjectAegisValue(revealed, creature)).toBeGreaterThan(0);
        }
    });

    it.each([1809, 1914])('activates card %i during the current attack', (cardId) => {
        const base = setupState('creatureAction');
        const attacker = makeArenaObject('attacker', '0', ARENA_ZONE_IDS.A2, { life: 20 });
        const defender = makeArenaObject('defender', '1', ARENA_ZONE_IDS.A2, { life: 20 });
        const spell = getMageWarsSpellCardFromConfig(cardId)!;
        const ownerId = cardId === 1914 ? '0' : '1';
        const hidden = makeArenaObject('hidden-effect', ownerId, ARENA_ZONE_IDS.A2, {
            kind: 'enchantment', sourceSpellCardId: cardId, name: spell.name,
            attackOrTraitLine: spell.attackOrTraitLine, combatProfilesSource: 'config', revealed: false,
            anchoredToObjectId: cardId === 1914 ? attacker.id : defender.id,
        });
        let core = withArenaObject(withArenaObject(withArenaObject(base.core, attacker), defender), hidden);
        core = { ...core, players: { ...core.players, [ownerId]: { ...core.players[ownerId], mana: 20 } } };
        const attack = runCommand({ ...base, core }, { type: MAGE_WARS_COMMANDS.DECLARE_OBJECT_ATTACK, playerId: '0', payload: { attackerObjectId: attacker.id, attackProfileId: 'attack-0', targetObjectId: defender.id } });
        expect(attack.success, attack.error).toBe(true);
        const prompt = getCurrentPrompt(attack.state)!;
        expect(prompt.playerId).toBe(ownerId);
        const result = runCommand(attack.state, { type: INTERACTION_COMMANDS.RESPOND, playerId: ownerId, payload: { interactionId: prompt.id, optionId: 'reveal' } } as never);
        expect(result.success, result.error).toBe(true);
        if (cardId === 1809) {
            expect(result.events.map((event) => event.type)).toContain(MAGE_WARS_EVENTS.DEFENSE_AVAILABLE);
        } else {
            const declared = result.events.find((event) => event.type === MAGE_WARS_EVENTS.ARENA_OBJECT_ATTACK_DECLARED);
            expect((declared?.payload as { diceResults?: number[] } | undefined)?.diceResults).toHaveLength(4);
        }
    });

    it('casts a hidden enchantment, keeps its identity private, and reveals it during an attack', () => {
        const base = setupState('creatureAction');
        const defender = makeArenaObject('friendly', '0', ARENA_ZONE_IDS.A2, { life: 20 });
        const attacker = makeArenaObject('enemy', '1', ARENA_ZONE_IDS.A2, { life: 20 });
        let core = withArenaObject(withArenaObject(base.core, defender), attacker);
        core = withPreparedPlayerMage(core, '0', MAGE_IDS.BEASTMASTER_APPRENTICE, [1917], 20);
        const cast = runCommand({ ...base, core }, { type: MAGE_WARS_COMMANDS.CAST_SPELL, playerId: '0', payload: { spellCardId: 1917, manaCost: 2, targetObjectId: defender.id } });
        expect(cast.success, cast.error).toBe(true);
        const hidden = Object.values(cast.state.core.objects).find((object) => object.sourceSpellCardId === 1917)!;
        expect(hidden.revealed).toBe(false);
        expect(hidden.id).not.toContain('1917');
        const spellName = getMageWarsSpellCardFromConfig(1917)!.name;
        for (const viewer of ['1', null]) {
            const view = applyPlayerViewToState(engineConfig as unknown as GameEngineConfig, cast.state, viewer);
            const visible = JSON.stringify({ object: (view.core as typeof core).objects[hidden.id], eventStream: view.sys.eventStream, actionLog: view.sys.actionLog });
            expect(visible).not.toContain('1917');
            expect(visible).not.toContain(spellName);
        }
        const next = { ...cast.state, core: { ...cast.state.core, currentPlayerId: '1', phaseActorId: '1', activeCreatureAction: undefined } };
        const attack = runCommand(next, { type: MAGE_WARS_COMMANDS.DECLARE_OBJECT_ATTACK, playerId: '1', payload: { attackerObjectId: attacker.id, attackProfileId: 'attack-0', targetObjectId: defender.id } });
        expect(attack.success, attack.error).toBe(true);
        const prompt = getCurrentPrompt(attack.state)!;
        expect(prompt.playerId).toBe('0');
        for (const viewer of ['1', null]) {
            const view = applyPlayerViewToState(engineConfig as unknown as GameEngineConfig, attack.state, viewer);
            const visible = JSON.stringify({ object: (view.core as typeof core).objects[hidden.id], interaction: view.sys.interaction, eventStream: view.sys.eventStream, resolution: view.sys.resolution, actionLog: view.sys.actionLog });
            expect(visible).not.toContain('1917');
            expect(visible).not.toContain(spellName);
        }
        const result = runCommand(attack.state, { type: INTERACTION_COMMANDS.RESPOND, playerId: '0', payload: { interactionId: prompt.id, optionId: 'reveal' } } as never);
        expect(result.success, result.error).toBe(true);
        expect(result.state.core.objects[hidden.id].revealed).toBe(true);
        expect(resolveMageWarsObjectEffectiveArmor(result.state.core, result.state.core.objects[defender.id])).toBe(2);
    });

    it('offers both owners in sequence and resumes after a pass', () => {
        const base = setupState('creatureAction');
        const attacker = makeArenaObject('attacker', '0', ARENA_ZONE_IDS.A2, { life: 20 });
        const defender = makeArenaObject('defender', '1', ARENA_ZONE_IDS.A2, { life: 20 });
        const bear = makeArenaObject('hidden-bear', '0', ARENA_ZONE_IDS.A2, { kind: 'enchantment', sourceSpellCardId: 1914, name: 'bear', revealed: false, anchoredToObjectId: attacker.id });
        const rhino = makeArenaObject('hidden-rhino', '1', ARENA_ZONE_IDS.A2, { kind: 'enchantment', sourceSpellCardId: 1917, name: 'rhino', revealed: false, anchoredToObjectId: defender.id });
        let core = [attacker, defender, bear, rhino].reduce(withArenaObject, base.core);
        core = { ...core, players: { '0': { ...core.players['0'], mana: 20 }, '1': { ...core.players['1'], mana: 20 } } };
        const attack = runCommand({ ...base, core }, { type: MAGE_WARS_COMMANDS.DECLARE_OBJECT_ATTACK, playerId: '0', payload: { attackerObjectId: attacker.id, attackProfileId: 'attack-0', targetObjectId: defender.id } });
        const first = getCurrentPrompt(attack.state)!;
        expect(first.playerId).toBe('0');
        const pass = runCommand(attack.state, { type: INTERACTION_COMMANDS.RESPOND, playerId: '0', payload: { interactionId: first.id, optionId: 'pass' } } as never);
        expect(pass.success, pass.error).toBe(true);
        const second = getCurrentPrompt(pass.state)!;
        expect(second.playerId).toBe('1');
        const reveal = runCommand(pass.state, { type: INTERACTION_COMMANDS.RESPOND, playerId: '1', payload: { interactionId: second.id, optionId: 'reveal' } } as never);
        expect(reveal.success, reveal.error).toBe(true);
        expect(reveal.state.core.objects[bear.id].revealed).toBe(false);
        expect(reveal.state.core.objects[rhino.id].revealed).toBe(true);
        expect(reveal.events.map((event) => event.type)).not.toContain(MAGE_WARS_EVENTS.ARENA_OBJECT_ATTACK_DECLARED);
        const again = getCurrentPrompt(reveal.state)!;
        expect(again.playerId).toBe('0');
        expect(again.id).not.toBe(first.id);
        const finish = runCommand(reveal.state, { type: INTERACTION_COMMANDS.RESPOND, playerId: '0',
            payload: { interactionId: again.id, optionId: 'pass' } });
        expect(finish.success, finish.error).toBe(true);
        expect(finish.events.map((event) => event.type)).toContain(MAGE_WARS_EVENTS.ARENA_OBJECT_ATTACK_DECLARED);
        expect(finish.state.core.objects[defender.id].damage).toBe(0);
    });

    it('pays for a hidden spell before the reveal window, protects identity and pays only once', () => {
        const base = setupState('creatureAction');
        const target = makeArenaObject('enemy', '1', ARENA_ZONE_IDS.A2, { life: 20 });
        const prior = makeArenaObject('hidden-rhino', '1', ARENA_ZONE_IDS.A2, { kind: 'enchantment', sourceSpellCardId: 1917, name: 'rhino', revealed: false, anchoredToObjectId: target.id });
        let core = withArenaObject(withArenaObject(base.core, target), prior);
        core = withPreparedPlayerMage(core, '0', MAGE_IDS.BEASTMASTER_APPRENTICE, [1800], 20);
        core = { ...core, players: { ...core.players, '0': { ...core.players['0'], spellbookEntries: [...(core.players['0'].spellbookEntries ?? []), { spellCardId: 1800, count: 1 }] }, '1': { ...core.players['1'], mana: 20 } } };
        const cast = runCommand({ ...base, core }, { type: MAGE_WARS_COMMANDS.CAST_SPELL, playerId: '0', payload: { spellCardId: 1800, manaCost: 2, targetObjectId: target.id } });
        expect(cast.success, cast.error).toBe(true);
        expect(cast.state.core.players['0'].mana).toBe(18);
        expect(cast.events.map((event) => event.type)).toContain(MAGE_WARS_EVENTS.ENCHANTMENT_REVEAL_WINDOW);
        const prompt = getCurrentPrompt(cast.state)!;
        expect(prompt.playerId).toBe('1');
        const spellName = getMageWarsSpellCardFromConfig(1800)!.name;
        for (const viewer of ['1', null]) {
            const view = applyPlayerViewToState(engineConfig as unknown as GameEngineConfig, cast.state, viewer);
            const serialized = JSON.stringify({ interaction: view.sys.interaction, eventStream: view.sys.eventStream, resolution: view.sys.resolution, actionLog: view.sys.actionLog });
            expect(serialized).not.toContain('1800');
            expect(serialized).not.toContain(spellName);
        }
        const result = runCommand(cast.state, { type: INTERACTION_COMMANDS.RESPOND, playerId: '1', payload: { interactionId: prompt.id, optionId: 'pass' } } as never);
        expect(result.success, result.error).toBe(true);
        expect(result.state.core.players['0'].mana).toBe(18);
        expect(Object.values(result.state.core.objects).find((object) => object.sourceSpellCardId === 1800)?.revealed).toBe(false);
    });

    it('does not pause an attack for an unrelated or unaffordable enchantment', () => {
        const base = setupState('creatureAction');
        const attacker = makeArenaObject('attacker', '0', ARENA_ZONE_IDS.A2, { life: 20 });
        const defender = makeArenaObject('defender', '1', ARENA_ZONE_IDS.A2, { life: 20 });
        const unrelated = makeArenaObject('unrelated', '1', ARENA_ZONE_IDS.D3, { kind: 'enchantment', sourceSpellCardId: 1917, revealed: false, anchoredToZoneId: ARENA_ZONE_IDS.D3 });
        const poor = makeArenaObject('poor', '1', ARENA_ZONE_IDS.A2, { kind: 'enchantment', sourceSpellCardId: 1917, revealed: false, anchoredToObjectId: defender.id });
        let core = [attacker, defender, unrelated, poor].reduce(withArenaObject, base.core);
        core = { ...core, players: { ...core.players, '1': { ...core.players['1'], mana: 0 } } };
        const attack = runCommand({ ...base, core }, { type: MAGE_WARS_COMMANDS.DECLARE_OBJECT_ATTACK, playerId: '0', payload: { attackerObjectId: attacker.id, attackProfileId: 'attack-0', targetObjectId: defender.id } });
        expect(attack.success, attack.error).toBe(true);
        expect(attack.events.map((event) => event.type)).not.toContain(MAGE_WARS_EVENTS.ENCHANTMENT_REVEAL_WINDOW);
        expect(attack.events.map((event) => event.type)).toContain(MAGE_WARS_EVENTS.ARENA_OBJECT_ATTACK_DECLARED);
    });

    it('reveals a defense before an attack spell and preserves the defense choice', () => {
        const base = setupState('initiativeQuickcast');
        const defender = makeArenaObject('spell-target', '1', ARENA_ZONE_IDS.A2, { life: 20 });
        const spell = getMageWarsSpellCardFromConfig(1809)!;
        const hidden = makeArenaObject('hidden-defense', '1', ARENA_ZONE_IDS.A2, {
            kind: 'enchantment', sourceSpellCardId: 1809, sourceObjectId: spell.objectId, name: spell.name,
            attackOrTraitLine: spell.attackOrTraitLine, combatProfilesSource: 'config', revealed: false, anchoredToObjectId: defender.id,
        });
        let core = withArenaObject(withArenaObject(base.core, defender), hidden);
        core = withPreparedPlayerMage(core, '0', MAGE_IDS.BEASTMASTER_APPRENTICE, [1711], 20);
        core = { ...core, players: { ...core.players, '1': { ...core.players['1'], mana: 20 } } };
        const cast = runCommand({ ...base, core }, { type: MAGE_WARS_COMMANDS.CAST_SPELL, playerId: '0', payload: { spellCardId: 1711, manaCost: 4, targetObjectId: defender.id, pushToZoneId: ARENA_ZONE_IDS.B2 } });
        expect(cast.success, cast.error).toBe(true);
        const prompt = getCurrentPrompt(cast.state)!;
        expect(prompt.playerId).toBe('1');
        const reveal = runCommand(cast.state, { type: INTERACTION_COMMANDS.RESPOND, playerId: '1', payload: { interactionId: prompt.id, optionId: 'reveal' } } as never);
        expect(reveal.success, reveal.error).toBe(true);
        expect(reveal.events.map((event) => event.type)).toContain(MAGE_WARS_EVENTS.DEFENSE_AVAILABLE);
        const defensePrompt = getCurrentPrompt(reveal.state)!;
        const pass = runCommand(reveal.state, { type: INTERACTION_COMMANDS.RESPOND, playerId: '1', payload: { interactionId: defensePrompt.id, optionId: 'pass' } } as never);
        expect(pass.success, pass.error).toBe(true);
        expect(pass.events.map((event) => event.type)).toContain(MAGE_WARS_EVENTS.SPELL_ATTACK_ROLLED);
    });

    it('keeps Regrowth inactive until revealed', () => {
        const base = setupState('upkeep');
        const target = makeArenaObject('target', '0', ARENA_ZONE_IDS.A2);
        const spell = getMageWarsSpellCardFromConfig(1916)!;
        const hidden = makeArenaObject('hidden-regrowth', '0', ARENA_ZONE_IDS.A2, {
            kind: 'enchantment', sourceSpellCardId: 1916, revealed: false,
            name: spell.name, rulesText: spell.rulesText, anchoredToObjectId: target.id,
        });
        const core = withArenaObject(withArenaObject(base.core, target), hidden);
        expect(resolveMageWarsObjectRegeneration(core, target).value).toBe(0);
        const revealed = { ...core, objects: { ...core.objects, [hidden.id]: { ...hidden, revealed: true } } };
        expect(resolveMageWarsObjectRegeneration(revealed, target).value).toBeGreaterThan(0);
    });

    it('offers a mage-anchored enchantment during a basic mage attack', () => {
        const base = setupState('creatureAction');
        let core = withPlayerInZone(base.core, '1', base.core.players['0'].mageZoneId);
        const spell = getMageWarsSpellCardFromConfig(1821)!;
        const hidden = makeArenaObject('hidden-mage', '1', core.players['1'].mageZoneId, {
            kind: 'enchantment', sourceSpellCardId: 1821, name: spell.name, revealed: false, anchoredToPlayerId: '1',
        });
        core = withArenaObject(core, hidden);
        core = { ...core, players: { ...core.players, '1': { ...core.players['1'], mana: 20 } } };
        const attack = runCommand({ ...base, core }, { type: MAGE_WARS_COMMANDS.DECLARE_ATTACK, playerId: '0', payload: { targetPlayerId: '1' } });
        expect(attack.success, attack.error).toBe(true);
        const prompt = getCurrentPrompt(attack.state)!;
        expect(prompt.playerId).toBe('1');
        const pass = runCommand(attack.state, { type: INTERACTION_COMMANDS.RESPOND, playerId: '1', payload: { interactionId: prompt.id, optionId: 'pass' } } as never);
        expect(pass.success, pass.error).toBe(true);
        expect(pass.events.map((event) => event.type)).toContain(MAGE_WARS_EVENTS.ATTACK_DECLARED);
    });

    it('casts an area enchantment face down for its cast cost', () => {
        const base = setupState('initiativeQuickcast');
        let core = withPreparedPlayerMage(base.core, '0', MAGE_IDS.BEASTMASTER_APPRENTICE, [1913], 20);
        core = { ...core, players: { ...core.players, '0': { ...core.players['0'], spellbookEntries: [...(core.players['0'].spellbookEntries ?? []), { spellCardId: 1913, count: 1 }] } } };
        const cast = runCommand({ ...base, core }, { type: MAGE_WARS_COMMANDS.CAST_SPELL, playerId: '0', payload: { spellCardId: 1913, manaCost: 2, targetZoneId: ARENA_ZONE_IDS.A2 } });
        expect(cast.success, cast.error).toBe(true);
        const object = Object.values(cast.state.core.objects).find((item) => item.sourceSpellCardId === 1913)!;
        expect(object).toMatchObject({ kind: 'enchantment', revealed: false, anchoredToZoneId: ARENA_ZONE_IDS.A2 });
        expect(object.id).not.toContain('1913');
        expect(cast.state.core.players['0'].mana).toBe(18);
    });

});
