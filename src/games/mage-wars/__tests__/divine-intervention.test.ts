import { cast, place, prepared, respond } from './helpers/cardScenario';
import { describe, expect, it } from 'vitest';
import { INTERACTION_COMMANDS } from '../../../engine/systems/InteractionSystem';
import { MAGE_WARS_COMMANDS } from '../domain/commands';
import { buildMageWarsAiLegalActions } from '../ai';
import { MAGE_WARS_EVENTS } from '../domain/events';
import { ARENA_ZONE_IDS } from '../domain/ids';
import { getCurrentPrompt, makeArenaObject, runCommand, setupState, withArenaObject } from './helpers/domainFlowHarness';
import { getMageWarsSpellCardFromConfig } from '../data/configPackage';
import { isMageWarsLegalVisibleEnchantmentTarget } from '../domain/spellRules';

describe('Divine Intervention reveal', () => {
    it('can target and teleport a living mage without spending its action', () => {
        const base = setupState('creatureAction');
        expect(isMageWarsLegalVisibleEnchantmentTarget(base.core, getMageWarsSpellCardFromConfig(1812)!, { targetPlayerId: '0' })).toBe(true);
        const enchantment = makeArenaObject('mage-divine', '0', base.core.players['0'].mageZoneId, {
            kind: 'enchantment', sourceSpellCardId: 1812, revealed: false, anchoredToPlayerId: '0',
        });
        const core = withArenaObject(base.core, enchantment);
        const state = { ...base, core: { ...core, players: { ...core.players, '0': { ...core.players['0'], mana: 20, actionReady: true } } } };
        const reveal = runCommand(state, { type: MAGE_WARS_COMMANDS.REVEAL_ENCHANTMENT, playerId: '0', payload: { objectId: enchantment.id } });
        expect(reveal.success, reveal.error).toBe(true);
        const prompt = getCurrentPrompt(reveal.state)!;
        const result = runCommand(reveal.state, { type: INTERACTION_COMMANDS.RESPOND, playerId: '0', payload: { interactionId: prompt.id, optionId: `teleport:${ARENA_ZONE_IDS.D3}` } } as never);
        expect(result.success, result.error).toBe(true);
        expect(result.state.core.players['0'].mageZoneId).toBe(ARENA_ZONE_IDS.D3);
        expect(result.state.core.players['0'].actionReady).toBe(true);
        expect(result.state.core.objects[enchantment.id]).toBeUndefined();
    });
    it.each(['skip', `teleport:${ARENA_ZONE_IDS.D3}`])('resolves %s after an active reveal and destroys the enchantment', (optionId) => {
        const base = setupState('creatureAction');
        const target = makeArenaObject('divine-target', '0', ARENA_ZONE_IDS.A2);
        const enchantment = makeArenaObject('divine', '0', ARENA_ZONE_IDS.A2, { kind: 'enchantment', sourceSpellCardId: 1812, revealed: false, anchoredToObjectId: target.id });
        let core = withArenaObject(withArenaObject(base.core, target), enchantment);
        core = { ...core, players: { ...core.players, '0': { ...core.players['0'], mana: 20 } } };
        const reveal = runCommand({ ...base, core }, { type: MAGE_WARS_COMMANDS.REVEAL_ENCHANTMENT, playerId: '0', payload: { objectId: enchantment.id } });
        expect(reveal.success, reveal.error).toBe(true);
        expect(reveal.state.core.players['0'].mana).toBe(10);
        const prompt = getCurrentPrompt(reveal.state)!;
        const actions = buildMageWarsAiLegalActions({ state: reveal.state, playerId: '0' });
        expect(actions.some((action) => action.commands[0]?.payload && (action.commands[0].payload as { optionId?: string }).optionId === optionId)).toBe(true);
        const resolved = runCommand(reveal.state, { type: INTERACTION_COMMANDS.RESPOND, playerId: '0', payload: { interactionId: prompt.id, optionId } } as never);
        expect(resolved.success, resolved.error).toBe(true);
        expect(resolved.state.core.objects[enchantment.id]).toBeUndefined();
        expect(resolved.state.core.objects[target.id].zoneId).toBe(optionId === 'skip' ? ARENA_ZONE_IDS.A2 : ARENA_ZONE_IDS.D3);
    });

    it.each(['pass','reveal'])('lets the owner decide again after the roll (%s)', choice => {
        const base = setupState('creatureAction');
        const attacker = makeArenaObject('pass-attacker', '0', ARENA_ZONE_IDS.A2);
        const target = makeArenaObject('pass-target', '1', ARENA_ZONE_IDS.A2);
        const enchantment = makeArenaObject('pass-divine', '1', ARENA_ZONE_IDS.A2, { kind: 'enchantment', sourceSpellCardId: 1812, revealed: false, anchoredToObjectId: target.id });
        let core = [attacker, target, enchantment].reduce(withArenaObject, base.core);
        core = { ...core, players: { ...core.players, '1': { ...core.players['1'], mana: 20 } } };
        const attack = runCommand({ ...base, core }, { type: MAGE_WARS_COMMANDS.DECLARE_OBJECT_ATTACK, playerId: '0', payload: { attackerObjectId: attacker.id, attackProfileId: 'attack-0', targetObjectId: target.id } });
        const prompt = getCurrentPrompt(attack.state)!;
        const result = runCommand(attack.state, { type: INTERACTION_COMMANDS.RESPOND, playerId: '1', payload: { interactionId: prompt.id, optionId: 'pass' } } as never);
        expect(result.success, result.error).toBe(true);
        expect(result.state.core.objects[enchantment.id].revealed).toBe(false);
        expect(result.state.core.objects[target.id].damage).toBe(0);
        const afterRoll = getCurrentPrompt(result.state)!;
        expect(afterRoll.id).toContain('-rolled');
        const decision = respond(result.state, choice);
        expect(decision.success, decision.error).toBe(true);
        if (choice === 'pass') {
            expect(decision.state.core.objects[enchantment.id].revealed).toBe(false);
            expect(decision.state.core.objects[target.id].damage).toBeGreaterThan(0);
        } else {
            const end = respond(decision.state, 'teleport:a2');
            expect(end.success, end.error).toBe(true);
            expect(end.state.core.objects[enchantment.id]).toBeUndefined();
            expect(end.state.core.objects[target.id].damage).toBe(0);
            expect(end.state.core.objects[attacker.id].actionReady).toBe(false);
        }
    });

    it('waits for teleport before resuming an attack and checks the new distance', () => {
        const base = setupState('creatureAction');
        const attacker = makeArenaObject('divine-attacker', '0', ARENA_ZONE_IDS.A2);
        const target = makeArenaObject('divine-defender', '1', ARENA_ZONE_IDS.A2);
        const enchantment = makeArenaObject('divine-response', '1', ARENA_ZONE_IDS.A2, { kind: 'enchantment', sourceSpellCardId: 1812, revealed: false, anchoredToObjectId: target.id });
        let core = [attacker, target, enchantment].reduce(withArenaObject, base.core);
        core = { ...core, players: { ...core.players, '1': { ...core.players['1'], mana: 20 } } };
        const attack = runCommand({ ...base, core }, { type: MAGE_WARS_COMMANDS.DECLARE_OBJECT_ATTACK, playerId: '0', payload: { attackerObjectId: attacker.id, attackProfileId: 'attack-0', targetObjectId: target.id } });
        expect(attack.success, attack.error).toBe(true);
        let prompt = getCurrentPrompt(attack.state)!;
        const reveal = runCommand(attack.state, { type: INTERACTION_COMMANDS.RESPOND, playerId: '1', payload: { interactionId: prompt.id, optionId: 'reveal' } } as never);
        expect(reveal.success, reveal.error).toBe(true);
        expect(reveal.events.some((event) => event.type === MAGE_WARS_EVENTS.ARENA_OBJECT_ATTACK_DECLARED)).toBe(false);
        prompt = getCurrentPrompt(reveal.state)!;
        const teleport = runCommand(reveal.state, { type: INTERACTION_COMMANDS.RESPOND, playerId: '1', payload: { interactionId: prompt.id, optionId: `teleport:${ARENA_ZONE_IDS.D3}` } } as never);
        expect(teleport.success, teleport.error).toBe(true);
        expect(teleport.state.core.objects[enchantment.id]).toBeUndefined();
        expect(teleport.state.core.objects[target.id].zoneId).toBe(ARENA_ZONE_IDS.D3);
        expect(teleport.state.core.objects[target.id].damage).toBe(0);
    });
});

it('三连击第一击放弃防御后原地传送，余下两击也取消',()=>{
    const s=prepared(1700);
    s.core.players['1'].mana=20;
    place(s,'hydra',2901,'0',{combatProfilesSource:'config'});
    place(s,'ferret',2821,'1',{combatProfilesSource:'config', life:10});
    place(s,'divine',1812,'1',{anchoredToObjectId:'ferret',revealed:false});
    const start=runCommand(s,{type:MAGE_WARS_COMMANDS.DECLARE_OBJECT_ATTACK,playerId:'0',
        payload:{attackerObjectId:'hydra',attackProfileId:'attack-1',targetObjectId:'ferret'}});
    const first=respond(start.state,'pass');
    const declined=respond(first.state,'pass');
    const reveal=respond(declined.state,'reveal');
    const end=respond(reveal.state,'teleport:a3');
    expect(end.success,end.error).toBe(true);
    expect(getCurrentPrompt(end.state)).toBeFalsy();
    expect(end.state.core.activeCreatureAction?.strike).toBeUndefined();
    expect(end.state.core.objects.ferret.damage).toBe(0);
    expect(end.state.core.objects.hydra.actionReady).toBe(false);
});

it('区域攻击投骰后原地传送只让该目标失效，后面的目标仍被攻击',()=>{
    const s=prepared(1707);
    s.core.players['1'].mana=20;
    for (const id of ['a','b']) place(s,id,2819,'1',{life:10,armor:0});
    place(s,'divine',1812,'1',{anchoredToObjectId:'a',revealed:false});
    const first=cast(s,{targetZoneId:'a3'});
    const rolled=respond(first.state,'pass');
    const reveal=respond(rolled.state,'reveal');
    const end=respond(reveal.state,'teleport:a3');
    expect(end.success,end.error).toBe(true);
    expect(end.state.core.players['1'].damage).toBe(5);
    expect(end.state.core.objects.a.damage).toBe(0);
    expect(end.state.core.objects.b.damage).toBe(5);
});
