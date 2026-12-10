import { describe, expect, it } from 'vitest';
import { INTERACTION_COMMANDS } from '../../../engine/systems/InteractionSystem';
import { buildMageWarsAiLegalActions } from '../ai';
import { MAGE_WARS_COMMANDS } from '../domain/commands';
import { MAGE_WARS_EVENTS } from '../domain/events';
import { ARENA_ZONE_IDS } from '../domain/ids';
import { getCurrentPrompt, getPromptOptions, makeArenaObject, runCommand, setupState, withArenaObject, withPlayerInZone } from './helpers/domainFlowHarness';

describe('hidden Block on a mage', () => {
    it.each(['reveal', 'pass'])('lets its controller choose %s before the attack resumes', (optionId) => {
        const base = setupState('creatureAction');
        const attacker = makeArenaObject('mage-block-attacker', '0', ARENA_ZONE_IDS.A2);
        const block = makeArenaObject('mage-block', '1', ARENA_ZONE_IDS.A2, { kind: 'enchantment', sourceSpellCardId: 1806, combatProfilesSource: 'config', revealed: false, anchoredToPlayerId: '1' });
        let core = withPlayerInZone(base.core, '1', ARENA_ZONE_IDS.A2);
        core = withArenaObject(withArenaObject(core, attacker), block);
        core = { ...core, players: { ...core.players, '1': { ...core.players['1'], mana: 20 } } };
        const attack = runCommand({ ...base, core }, { type: MAGE_WARS_COMMANDS.DECLARE_OBJECT_ATTACK, playerId: '0', payload: { attackerObjectId: attacker.id, attackProfileId: 'attack-0', targetPlayerId: '1' } });
        expect(attack.success, attack.error).toBe(true);
        const prompt = getCurrentPrompt(attack.state)!;
        const aiActions = buildMageWarsAiLegalActions({ state: attack.state, playerId: '1' });
        expect(aiActions.some((action) => (action.commands[0]?.payload as { optionId?: string })?.optionId === optionId)).toBe(true);
        const decision = runCommand(attack.state, { type: INTERACTION_COMMANDS.RESPOND, playerId: '1', payload: { interactionId: prompt.id, optionId } } as never);
        expect(decision.success, decision.error).toBe(true);
        if (optionId === 'pass') {
            expect(decision.state.core.objects[block.id]).toBeUndefined();
            expect(decision.state.core.players['1'].mana).toBe(20);
            expect(decision.state.core.players['1'].damage).toBeGreaterThan(0);
        } else {
            expect(decision.state.core.players['1'].mana).toBe(18);
            const defense = getCurrentPrompt(decision.state)!;
            const option = getPromptOptions(decision.state)[0];
            const resolved = runCommand(decision.state, { type: INTERACTION_COMMANDS.RESPOND, playerId: '1', payload: { interactionId: defense.id, optionId: option.id } } as never);
            expect(resolved.success, resolved.error).toBe(true);
            expect(resolved.state.core.objects[block.id]).toBeUndefined();
            expect(resolved.state.core.players['1'].damage).toBe(0);
        }
    });
    it('destroys an unaffordable Block and resolves the original creature attack', () => {
        const base = setupState('creatureAction');
        const attacker = makeArenaObject('block-mage-attacker', '0', ARENA_ZONE_IDS.A2);
        const block = makeArenaObject('block-mage-enchantment', '1', ARENA_ZONE_IDS.A2, {
            kind: 'enchantment', sourceSpellCardId: 1806, revealed: false, anchoredToPlayerId: '1',
        });
        let core = withPlayerInZone(base.core, '1', ARENA_ZONE_IDS.A2);
        core = withArenaObject(withArenaObject(core, attacker), block);
        core = { ...core, players: { ...core.players, '1': { ...core.players['1'], mana: 0 } } };
        const result = runCommand({ ...base, core }, { type: MAGE_WARS_COMMANDS.DECLARE_OBJECT_ATTACK, playerId: '0',
            payload: { attackerObjectId: attacker.id, attackProfileId: 'attack-0', targetPlayerId: '1' } });
        expect(result.success, result.error).toBe(true);
        expect(result.state.core.objects[block.id]).toBeUndefined();
        expect(result.state.core.players['1'].mana).toBe(0);
        expect(result.events.some((event) => event.type === MAGE_WARS_EVENTS.ARENA_OBJECT_ATTACK_DECLARED)).toBe(true);
        expect(result.state.core.players['1'].damage).toBeGreaterThan(0);
    });
});
