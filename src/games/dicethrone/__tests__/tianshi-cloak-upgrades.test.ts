import { describe, expect, it } from 'vitest';
import { executePipeline } from '../../../engine/pipeline';
import { DiceThroneDomain } from '../domain';
import { TOKEN_IDS } from '../domain/ids';
import { RESOURCE_IDS } from '../domain/resources';
import type { DiceThroneCommand } from '../domain/types';
import { ANGELIC_CLOAK_2, ANGELIC_CLOAK_3 } from '../heroes/tianshi/abilities';
import { createHeroMatchup, createQueuedRandom, testSystems } from './test-utils';

describe('天使斗篷升级防御', () => {
    it.each([
        { ability: ANGELIC_CLOAK_2, die: 4, flight: 1, hpLoss: 8 },
        { ability: ANGELIC_CLOAK_3, die: 4, flight: 1, hpLoss: 8 },
        { ability: ANGELIC_CLOAK_2, die: 5, flight: 0, hpLoss: 6 },
        { ability: ANGELIC_CLOAK_3, die: 5, flight: 0, hpLoss: 6 },
        { ability: ANGELIC_CLOAK_2, die: 6, flight: 0, hpLoss: 5 },
        { ability: ANGELIC_CLOAK_3, die: 6, flight: 0, hpLoss: 4 },
        { ability: ANGELIC_CLOAK_2, die: 1, flight: 0, hpLoss: 8 },
        { ability: ANGELIC_CLOAK_3, die: 1, flight: 0, hpLoss: 8 },
    ])('$ability.name 骰面 $die 按升级牌结算', ({ ability, die, flight, hpLoss }) => {
        const playerIds = ['0', '1'];
        let state = createHeroMatchup('monk', 'tianshi')(playerIds, createQueuedRandom([1]));
        state.core.players['1'].abilities = [ability];
        const hp = state.core.players['1'].resources[RESOURCE_IDS.HP];
        const attackerHp = state.core.players['0'].resources[RESOURCE_IDS.HP];
        const run = (type: DiceThroneCommand['type'], playerId: string, payload: Record<string, unknown> = {}, rolls = [1]) => {
            const command = { type, playerId, payload, timestamp: 100 } as DiceThroneCommand;
            const result = executePipeline({ domain: DiceThroneDomain, systems: testSystems }, state, command, createQueuedRandom(rolls), playerIds);
            expect(result.success, type).toBe(true);
            if (!result.success) throw new Error(`${type}: ${result.error}`);
            state = result.state;
        };
        run('ADVANCE_PHASE', '0');
        run('ROLL_DICE', '0', {}, [1, 1, 1, 1, 1]);
        run('CONFIRM_ROLL', '0');
        run('SELECT_ABILITY', '0', { abilityId: 'fist-technique-5' });
        run('ADVANCE_PHASE', '0');
        expect(state.sys.phase).toBe('defensiveRoll');
        run('ROLL_DICE', '1', {}, [die]);
        run('CONFIRM_ROLL', '1');
        run('ADVANCE_PHASE', '1');
        expect(state.core.players['1'].tokens[TOKEN_IDS.FLIGHT]).toBe(flight);
        if (flight) run('SKIP_TOKEN_RESPONSE', '1', { pendingDamageId: state.core.pendingDamage?.id });
        expect(state.core.players['1'].resources[RESOURCE_IDS.HP]).toBe(hp - hpLoss);
        expect(state.core.players['0'].resources[RESOURCE_IDS.HP]).toBe(attackerHp - (die === 1 ? 3 : 0));
        expect(state.core.pendingAttack).toBeNull();
    });

    it('II 级防御骰确认后不能免费重投', () => {
        const playerIds = ['0', '1'];
        let state = createHeroMatchup('monk', 'tianshi')(playerIds, createQueuedRandom([1]));
        state.core.players['1'].abilities = [ANGELIC_CLOAK_2];
        const run = (type: DiceThroneCommand['type'], playerId: string, payload: Record<string, unknown> = {}) => {
            const result = executePipeline({ domain: DiceThroneDomain, systems: testSystems }, state,
                { type, playerId, payload, timestamp: 100 } as DiceThroneCommand, createQueuedRandom([1]), playerIds);
            expect(result.success, type).toBe(true);
            if (!result.success) throw new Error(`${type}: ${result.error}`);
            state = result.state;
        };
        run('ADVANCE_PHASE', '0');
        run('ROLL_DICE', '0');
        run('CONFIRM_ROLL', '0');
        run('SELECT_ABILITY', '0', { abilityId: 'fist-technique-5' });
        run('ADVANCE_PHASE', '0');
        run('ROLL_DICE', '1');
        run('CONFIRM_ROLL', '1');
        const retry = executePipeline({ domain: DiceThroneDomain, systems: testSystems }, state,
            { type: 'ROLL_DICE', playerId: '1', payload: {}, timestamp: 101 } as DiceThroneCommand,
            createQueuedRandom([1]), playerIds);
        expect(retry.success).toBe(false);
    });
});
