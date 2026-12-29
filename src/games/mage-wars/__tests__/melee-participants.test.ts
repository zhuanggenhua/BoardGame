import { getCurrentPrompt as readCurrentMageWarsPrompt } from './helpers/domainFlowHarness';
import { describe, expect, it } from 'vitest';
import { INTERACTION_COMMANDS } from '../../../engine/systems/InteractionSystem';
import { buildMageWarsAiLegalActions } from '../ai';
import { MAGE_WARS_COMMANDS as CMD } from '../domain';
import type { MageWarsCommand } from '../domain/types';
import { MAGE_WARS_EVENTS as EVT } from '../domain/events';
import { STATUS_TOKEN_IDS } from '../domain/ids';
import {
    setupState, runCommand, getSimpleChoicePrompt, withArenaObject, makeArenaObject,
    withPlayerInZone, fixedRandom, PLAYER_ZERO_START_ZONE as zone,
} from './helpers/domainFlowHarness';

function arena() {
    const state = setupState('creatureAction');
    state.core = withPlayerInZone(state.core, '1', zone);
    return state;
}

function respond(state: ReturnType<typeof arena>, playerId: string, optionId: string, source = 'mw.counterstrike.choice') {
    const prompt = getSimpleChoicePrompt(state, source);
    expect(prompt.playerId).toBe(playerId);
    const result = runCommand(state, {
        type: INTERACTION_COMMANDS.RESPOND, playerId, payload: { interactionId: prompt.id, optionId },
    });
    expect(result.success).toBe(true);
    return result.state;
}

describe('近战双方的身份与反击步骤', () => {
    it.each(['counterstrike', 'pass'])('法师徒手攻击守卫生物，防守方选择 %s', option => {
        const state = arena();
        const guard = makeArenaObject('guard', '1', zone, { life: 30, guarding: true });
        state.core = withArenaObject(state.core, guard);
        const legal = buildMageWarsAiLegalActions({ state, playerId: '0' }).flatMap(a => a.commands);
        const attack = legal.find(c => c.type === CMD.DECLARE_ATTACK && (c.payload as { targetObjectId?: string }).targetObjectId === guard.id);
        expect(attack).toBeDefined();
        const hit = runCommand(state, { ...attack, playerId: '0' } as MageWarsCommand);
        expect(hit.success).toBe(true);
        expect(hit.state.core.players['0'].actionReady).toBe(false);
        expect(hit.state.core.objects.guard.damage).toBeGreaterThan(0);
        expect(hit.state.core.objects.guard.guarding).toBe(true);
        const result = respond(hit.state, '1', option);
        expect(result.core.objects.guard).toMatchObject({ guarding: false, actionReady: true });
        expect(result.core.players['0'].damage > 0).toBe(option === 'counterstrike');
        expect(readCurrentMageWarsPrompt(result)).toBeFalsy();
    });

    it.each(['mage', 'creature'])('法师守卫反击 %s，不扣其后续正常行动', actor => {
        const state = arena();
        state.core.players['1'].guarding = true;
        state.core = withArenaObject(state.core, makeArenaObject('cat', '0', zone, { life: 30 }));
        const hit = runCommand(state, actor === 'mage'
            ? { type: CMD.DECLARE_ATTACK, playerId: '0', payload: { targetPlayerId: '1' } }
            : { type: CMD.DECLARE_OBJECT_ATTACK, playerId: '0', payload: { attackerObjectId: 'cat', attackProfileId: 'attack-0', targetPlayerId: '1' } });
        expect(hit.success).toBe(true);
        const result = respond(hit.state, '1', 'counterstrike');
        expect(result.core.players['1']).toMatchObject({ guarding: false, actionReady: true });
        expect((actor === 'mage' ? result.core.players['0'] : result.core.objects.cat).damage).toBeGreaterThan(0);
        expect(readCurrentMageWarsPrompt(result)).toBeFalsy();
    });

    it('眩晕的三连击每击都重新检定，首击失手不会取消余下打击', () => {
        const state = arena();
        state.core = withArenaObject(state.core, makeArenaObject('hydra', '0', zone, {
            sourceSpellCardId: 2901, combatProfilesSource: 'config', statusTokens: { [STATUS_TOKEN_IDS.DAZE]: 1 },
        }));
        const rolls = [1, 12, 1];
        const result = runCommand(state, { type: CMD.DECLARE_OBJECT_ATTACK, playerId: '0',
            payload: { attackerObjectId: 'hydra', attackProfileId: 'attack-1', targetPlayerId: '1' },
        }, { ...fixedRandom, d: sides => sides === 12 ? rolls.shift()! : 3 });
        expect(result.success).toBe(true);
        expect(result.events.filter(e => e.type === EVT.ATTACK_MISSED)).toHaveLength(2);
        expect(result.state.core.players['1'].damage).toBeGreaterThan(0);
        expect(rolls).toEqual([]);
    });
});

it.each(['pass','counterstrike'])('1903 未守卫的法师可反击，选择 %s 后只在实际反击时消耗',option=>{
    const state=arena();
    state.core=withArenaObject(state.core, makeArenaObject('riposte','1',zone,{
        kind:'enchantment',sourceSpellCardId:1903,revealed:true,anchoredToPlayerId:'1',
    }));
    const a=runCommand(state,{type:CMD.DECLARE_ATTACK,playerId:'0',payload:{targetPlayerId:'1'}});
    expect(a.success,a.error).toBe(true);
    const next=respond(a.state,'1',option);
    expect(!!next.core.objects.riposte).toBe(option==='pass');
    expect(next.core.players['0'].damage>0).toBe(option==='counterstrike');
    expect(next.core.players['1'].actionReady).toBe(true);
});
