import { beforeAll, expect, it } from 'vitest';
import { initAllAbilities } from '../../abilities';
import { startSmashUpReactionSession } from '../../domain/reactionSession';
import { SU_COMMANDS } from '../../domain/types';
import { getSimpleChoicePrompt, getPromptOptions, makeBase, makeCard, makeMatchState, makeMinion, makePlayer, makeState, respondToPromptOption } from '../helpers';
import { runCommand } from '../testRunner';
beforeAll(() => initAllAbilities());

it('逆转允许选择已由自己控制的 Set-Up 宿主并继续摧毁自己的行动', () => {
    const base = makeBase('base_the_jungle', [
        makeMinion('host', 'robot_warbot', '0', 4, { attachedActions: [{ uid: 'setup', defId: 'luchadors_quick_set_up', ownerId: '0' }] }),
        makeMinion('opponent', 'dino_king_rex', '1', 7),
    ]);
    let state = makeMatchState(makeState({ players: {
        '0': makePlayer('0', { hand: [makeCard('reversal', 'luchadors_reversal', 'action', '0'), makeCard('keep', 'truckers_rally', 'action', '0')] }),
        '1': makePlayer('1'),
    }, bases: [base] }));
    state = startSmashUpReactionSession(state, { frameId: 'score-before:0:test', frameKind: 'score-before',
        phase: 'optional', activePlayerId: '0', currentPlayerId: '0', consecutivePasses: 0, sourceBaseIndex: 0, responseWindowType: 'meFirst' });
    state.sys.phase = 'scoreBases';
    const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'reversal', targetBaseIndex: 0 } });
    expect(played.success, played.error).toBe(true);
    const prompt = getSimpleChoicePrompt(played.finalState, 'luchadors_reversal_target');
    expect(getPromptOptions(prompt).some(o => o.value?.minionUid === 'host')).toBe(true);
    const target = respondToPromptOption(played.finalState, o => o.value?.minionUid === 'host', '选择己方宿主');
    expect(target.success, target.error).toBe(true);
    const destroyed = respondToPromptOption(target.finalState, o => o.value?.cardUid === 'setup' || o.value?.actionUid === 'setup', '摧毁己方行动');
    expect(destroyed.success, destroyed.error).toBe(true);
    expect(destroyed.finalState.core.players['0'].discard.map(c => c.uid)).toContain('setup');
    const host = destroyed.finalState.core.bases[0].minions.find(m => m.uid === 'host')!;
    expect(host.controller).toBe('0');
    expect(host.metadata?.internationalIncidentReversalControl).toBeUndefined();
});
