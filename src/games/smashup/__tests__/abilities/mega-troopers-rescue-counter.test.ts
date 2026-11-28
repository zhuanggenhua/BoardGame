import { beforeAll, describe, expect, it } from 'vitest';
import { replayMatchStateEvents } from '../../../../engine/pipeline';
import { initAllAbilities, resetAbilityInit } from '../../abilities';
import { SmashUpDomain } from '../../domain';
import { startSmashUpReactionSession } from '../../domain/reactionSession';
import { createScoringBaseRef, createScoringSession, setScoringSession } from '../../domain/scoringSession';
import { SU_COMMANDS, SU_EVENTS } from '../../domain/types';
import { getFirstPrompt, getPromptSourceId, makeBase, makeCard, makeMatchState, makeMinion, makePlayer, makeState, respondToPromptOption } from '../helpers';
import { runCommand } from '../testRunner';

beforeAll(() => { resetAbilityInit(); initAllAbilities(); });

describe('闪电救援额外行动反制', () => {
    it.each(['mega_troopers_lightning_rescue', 'mega_troopers_lightning_rescue_pod'])('%s 的额外行动正文前开放反制', (rescueDefId) => {
        const core = makeState({ players: {
            '0': makePlayer('0', { hand: [makeCard('rescue', rescueDefId, 'action', '0'),
                makeCard('conflict', 'kaiju_kaiju_conflict', 'action', '0')] }),
            '1': makePlayer('1', { hand: [makeCard('counter', 'geeks_force_of_wil', 'action', '1')] }),
        }, bases: [makeBase('base_juice_bar', [makeMinion('ally', 'mega_troopers_beta_6', '0', 2),
            makeMinion('leader', 'mega_troopers_red_trooper', '1', 20)])] });
        const match = makeMatchState(core);
        match.sys.phase = 'scoreBases';
        const scoring = setScoringSession(match, { ...createScoringSession(core, [0]),
            currentBaseRef: createScoringBaseRef(core, 0)!, currentStep: 'awaiting-response-window' });
        const window = startSmashUpReactionSession(scoring, { frameId: 'score-before:0:rescue-test', frameKind: 'score-before',
            phase: 'optional', activePlayerId: '0', currentPlayerId: '0', consecutivePasses: 0,
            sourceBaseIndex: 0, responseWindowType: 'meFirst' });
        const activated = runCommand(window, { type: SU_COMMANDS.ACTIVATE_SPECIAL, playerId: '0', payload: { handCardUid: 'rescue', baseIndex: 0 } });
        expect(activated.success, activated.error).toBe(true);
        const passed = respondToPromptOption(activated.finalState, option => option.value?.pass, '让过闪电救援反制', '1');
        expect(passed.success, passed.error).toBe(true);
        const selected = respondToPromptOption(passed.finalState, option => option.value?.cardUid === 'conflict', '选择额外行动', '0');
        expect(selected.success, selected.error).toBe(true);
        expect(getPromptSourceId(getFirstPrompt(selected.finalState))).toBe('smashup_action_counter_choose');
        expect(selected.finalState.core.players['0'].actionLimit).toBe(core.players['0'].actionLimit);
        expect(selected.finalState.core.resolvingActions?.map(item => item.card.uid)).toContain('conflict');
        const snapshot = JSON.parse(JSON.stringify(selected.finalState));
        const countered = respondToPromptOption(snapshot, option => option.value?.cardUid === 'counter', '反制额外行动', '1');
        expect(countered.success, countered.error).toBe(true);
        expect(countered.finalState.core.players['0'].actionLimit).toBe(core.players['0'].actionLimit);
        expect(countered.finalState.core.players['0'].discard.filter(card => card.uid === 'conflict')).toHaveLength(1);
        expect(countered.finalState.core.resolvingActions?.some(item => item.card.uid === 'conflict') ?? false).toBe(false);
        const replayed = replayMatchStateEvents(SmashUpDomain, snapshot, countered.events);
        expect(replayed.core.players['0'].discard.filter(card => card.uid === 'conflict')).toHaveLength(1);
        const allowed = respondToPromptOption(JSON.parse(JSON.stringify(selected.finalState)), option => option.value?.pass, '让过额外行动', '1');
        expect(allowed.success, allowed.error).toBe(true);
        expect(allowed.events.filter(event => event.type === SU_EVENTS.LIMIT_MODIFIED && event.payload.reason === 'kaiju_kaiju_conflict')).toHaveLength(2);
        let resolved = allowed;
        for (let i = 0; i < 2 && getPromptSourceId(getFirstPrompt(resolved.finalState)) === 'smashup_immediate_extra_action'; i++) {
            resolved = respondToPromptOption(resolved.finalState, option => option.value?.skip, '跳过额外行动', '0');
            expect(resolved.success, resolved.error).toBe(true);
        }
        expect(resolved.finalState.core.players['0'].discard.filter(card => card.uid === 'conflict')).toHaveLength(1);
    });
});
