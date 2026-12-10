import { expect, it } from 'vitest';
import { createReplayAdapter } from '../../../engine/adapter';
import { FateDominationDomain } from '../domain';
import { calculateFatePower } from '../domain/power';
import { fateLocationResults } from '../domain/battleAwards';
import { finishFateRoundEvents } from '../domain/roundLifecycle';
import { createSeededRandom } from '../../../engine';

it('创造者投入魔力，实际提高威力及胜利战果，并拒绝无效投入', () => {
    const adapter = createReplayAdapter(FateDominationDomain, 'creator');
    let state = adapter.setup(['0', '1']);
    state = adapter.execute(state, { type: 'SELECT_MASTER', playerId: '0', payload: { masterId: 'm_zouken' } }).state;
    const player = state.core.players['0'];
    const skill = player.skills.find(item => item.isMasterSkill && item.id.split(':')[0] === 's3')!;
    player.locationId = 'miyama'; player.mana = 10;
    state.core.battlefield.miyama.playerIds = ['0'];
    state.core.phase = 'action'; state.core.currentPlayerId = '0';
    const command = (amount: number) => ({ type: 'PLAY_SKILL' as const, playerId: '0', payload: { skillId: skill.id, amount } });
    expect(FateDominationDomain.validate(state, command(6)).valid).toBe(false);
    expect(FateDominationDomain.validate(state, command(1.5)).valid).toBe(false);
    const initialPower = calculateFatePower(state.core, '0', []);
    expect(FateDominationDomain.validate(state, command(3)).valid).toBe(true);
    const result = adapter.execute(state, command(3));
    expect(result.state.core.players['0'].mana).toBe(4);
    expect(calculateFatePower(result.state.core, '0', [])).toBe(initialPower + 3);
    expect(fateLocationResults(result.state.core, 'miyama')[0].totalVictoryPoints).toBeGreaterThanOrEqual(3);
});

it('虫之身只在战斗阶段支付七魔力移动', () => {
    const adapter = createReplayAdapter(FateDominationDomain, 'worm-movement');
    let state = adapter.setup(['0', '1']);
    state = adapter.execute(state, { type: 'SELECT_MASTER', playerId: '0', payload: { masterId: 'm_zouken' } }).state;
    const player = state.core.players['0'];
    const skill = player.skills.find(item => item.isMasterSkill && item.id.split(':')[0] === 's4')!;
    player.locationId = 'miyama'; player.mana = 7;
    state.core.battlefield.miyama.playerIds = ['0'];
    state.core.phase = 'battle';
    const command = { type: 'PLAY_SKILL' as const, playerId: '0', payload: { skillId: skill.id, targetLocationId: 'shinto' as const } };
    expect(FateDominationDomain.validate(state, command).valid).toBe(true);
    const result = adapter.execute(state, command);
    expect(result.state.core.players['0']).toMatchObject({ locationId: 'shinto', mana: 0 });
});

it.each([[2, 3], [3, 5]])('本回合实际获得 %i 魔力时，5 点战果结算为 %i', (gained, expected) => {
    const random = createSeededRandom('zouken-round-end');
    const core = FateDominationDomain.setup(['0', '1'], random);
    Object.assign(core.players['0'], { masterId: 'm_zouken', manaGainedThisRound: gained, victoryPoints: 5 });
    const end = finishFateRoundEvents(core, [], random, { timestamp: 0 }).find(event => event.type === 'BATTLE_RESOLVED');
    expect(end?.type === 'BATTLE_RESOLVED' && end.payload.scoreChanges?.['0'].total).toBe(expected);
});

it('创造者把获得令咒转为实际获得魔力，其他能力消耗令咒改付四魔力', () => {
    const random = createSeededRandom('zouken-spell-conversion');
    const core = FateDominationDomain.setup(['0', '1'], random);
    Object.assign(core.players['0'], { masterId: 'm_zouken', mana: 15, manaGainedThisRound: 0, commandSpells: 0 });
    const gained = FateDominationDomain.reduce(core, { type: 'FATE_POST_BATTLE_SEAL_CHOSEN', payload: { playerId: '0', restore: true }, timestamp: 0 });
    expect(gained.players['0']).toMatchObject({ mana: 16, commandSpells: 0, manaGainedThisRound: 1 });
    const spent = FateDominationDomain.reduce(gained, { type: 'COMMAND_SPELL_USED', payload: { playerId: '0', effect: 'copy' }, timestamp: 0 });
    expect(spent.players['0']).toMatchObject({ mana: 12, commandSpells: 0, manaGainedThisRound: 1 });
});
