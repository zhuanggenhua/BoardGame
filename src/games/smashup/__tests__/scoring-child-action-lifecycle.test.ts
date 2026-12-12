import { describe, expect, it } from 'vitest';
import { smashUpFlowHooks } from '../domain';
import { defaultTestRandom } from './testRunner';

describe('计分期间的子行动结算', () => {
    it('行动事务尚未结束时不离开计分阶段，结束后继续自动推进', () => {
        const score = { id: 'smashup:score-bases', kind: 'smashup:score-bases', ownerGame: 'smashup', ordering: 'explicit-order', status: 'running', step: 'idle', metadata: { lockedBaseRefs: [], completedBaseRefs: [] } };
        const action = { id: 'action', parentFrameId: score.id, kind: 'smashup-action-resolution', ownerGame: 'smashup', ordering: 'nested-body', status: 'running', step: 'body' };
        const state = { core: { turnOrder: ['0', '1'], currentPlayerIndex: 0, players: {}, bases: [] }, sys: { phase: 'scoreBases', interaction: { queue: [] }, resolution: { activeFrameId: action.id, frames: [score, action] } } } as any;
        const check = () => smashUpFlowHooks.onAutoContinueCheck!({ state, events: [], random: defaultTestRandom });
        expect(check()).toBeUndefined();
        state.sys.resolution.frames = [score];
        state.sys.resolution.activeFrameId = score.id;
        expect(check()).toEqual({ autoContinue: true, playerId: '0' });
    });
});
