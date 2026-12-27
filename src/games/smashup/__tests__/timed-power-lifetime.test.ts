import { expect, it } from 'vitest';
import { reduce } from '../domain/reduce';
import { SU_EVENTS, type SmashUpCore } from '../domain/types';
import { makeBase, makeMinion, makePlayer, makeState } from './helpers';

function boosted() {
    const core = makeState({
        turnNumber: 2,
        players: { '0': makePlayer('0'), '1': makePlayer('1') },
        bases: [makeBase({ minions: [makeMinion('host', 'truckers_good_buddy', '0', 5)] }), makeBase()],
    });
    return reduce(core, {
        type: SU_EVENTS.PERMANENT_POWER_ADDED, timestamp: 1,
        payload: { minionUid: 'host', baseIndex: 0, amount: 3, reason: 'vigilantes_tough_it_out_pod',
            expiresOnTurnNumber: 2, expiresOnPlayerId: '0', expiresAtTurnEnd: true },
    });
}

function endTurn(core: SmashUpCore) {
    return reduce(core, { type: SU_EVENTS.TURN_ENDED, timestamp: 4, payload: { playerId: '0', nextPlayerIndex: 1 } });
}

it('回手重打的同一张牌不再承担上一次在场的限时力量回退', () => {
    const returned = reduce(boosted(), {
        type: SU_EVENTS.MINION_RETURNED, timestamp: 2,
        payload: { minionUid: 'host', minionDefId: 'truckers_good_buddy', fromBaseIndex: 0, toPlayerId: '0', reason: 'test' },
    });
    const replayed = reduce(returned, {
        type: SU_EVENTS.MINION_PLAYED, timestamp: 3,
        payload: { playerId: '0', cardUid: 'host', defId: 'truckers_good_buddy', power: 5, baseIndex: 1 },
    });
    expect(replayed.bases[1].minions[0].powerModifier).toBe(0);
    expect(endTurn(replayed).bases[1].minions[0].powerModifier).toBe(0);
});

it('场内移动保留限时力量并在原时点回退', () => {
    const moved = reduce(boosted(), {
        type: SU_EVENTS.MINION_MOVED, timestamp: 2,
        payload: { minionUid: 'host', minionDefId: 'truckers_good_buddy', fromBaseIndex: 0, toBaseIndex: 1, reason: 'test' },
    });
    expect(moved.bases[1].minions[0].powerModifier).toBe(3);
    expect(endTurn(moved).bases[1].minions[0].powerModifier).toBe(0);
});
