import { expect, it } from 'vitest';
import { createInitialSystemState, createSeededRandom, executePipeline } from '../../../engine';
import { FATE_SERVANT_BY_ID } from '../data';
import { FateDominationDomain } from '../domain';
import { canUseFateAbility, expireFateRuleModifiers } from '../domain/mechanics';
import { engineConfig } from '../game';

it('二之太刀发动者随后移动时，限制随同战场对手变化', () => {
    const players = ['0', '1', '2'];
    const random = createSeededRandom('sasaki-suppression-movement');
    const core = FateDominationDomain.setup(players, random);
    const sys = createInitialSystemState(players, engineConfig.systems, 'sasaki-suppression-movement');
    core.phase = 'action'; core.round = 4; core.currentPlayerId = '0';
    core.currentEvents = { miyama: [], shinto: [] };
    core.battlefield.miyama.eventCards = []; core.battlefield.shinto.eventCards = [];
    core.battlefield.miyama.playerIds = ['0', '1']; core.battlefield.shinto.playerIds = ['2'];
    core.players['0'].servantId = 'servant-sasaki';
    const card = FATE_SERVANT_BY_ID['servant-sasaki'].skillCards!.find(item => item.id === 'sc_sasaki_2')!;
    const skill = { ...card, id: `${card.id}:test` };
    Object.assign(core.players['0'], { locationId: 'miyama', skills: [skill], activeSkills: [skill.id],
        hand: [{ id: 'rush-test', definitionId: 'cardSurveil' }], activeAttackIds: ['rush-test'], usedAbilityIds: [], normalAttackPlayed: true });
    core.players['1'].locationId = 'miyama'; core.players['2'].locationId = 'shinto';
    const run = (state: { core: typeof core; sys: typeof sys }, type: string, payload: unknown) =>
        executePipeline({ domain: FateDominationDomain, systems: engineConfig.systems }, state,
            { type, playerId: '0', payload }, random, players);
    const activated = run({ core, sys }, 'PLAY_SKILL', { skillId: skill.id });
    expect(activated.success, activated.error).toBe(true);
    expect(canUseFateAbility(activated.state.core, '1', 'battle').valid).toBe(false);
    expect(canUseFateAbility(activated.state.core, '2', 'battle').valid).toBe(true);
    const moved = run(activated.state, 'PLAY_SKILL', { skillId: 'rush-test', targetLocationId: 'shinto' });
    expect(moved.success, moved.error).toBe(true);
    expect(moved.state.core.players['0'].locationId).toBe('shinto');
    expect(canUseFateAbility(moved.state.core, '0', 'action').valid).toBe(true);
    expect(canUseFateAbility(moved.state.core, '1', 'battle').valid).toBe(true);
    expect(canUseFateAbility(moved.state.core, '2', 'battle').valid).toBe(false);
    expect(canUseFateAbility(moved.state.core, '2', 'action').valid).toBe(false);
    const battle = structuredClone(moved.state);
    battle.core.phase = 'battle';
    const saberCard = FATE_SERVANT_BY_ID['servant-saber'].skillCards!.find(item => item.id === 'sc_saber_1')!;
    const saberSkill = { ...saberCard, id: `${saberCard.id}:test` };
    Object.assign(battle.core.players['2'], { servantId: 'servant-saber', skills: [saberSkill], activeSkills: [saberSkill.id], usedAbilityIds: [] });
    const attempt = executePipeline({ domain: FateDominationDomain, systems: engineConfig.systems }, battle,
        { type: 'PLAY_SKILL', playerId: '2', payload: { skillId: saberSkill.id } }, random, players);
    expect(attempt).toMatchObject({ success: false, error: 'abilitySuppressed' });
    expect(attempt.state.core.players['2'].usedAbilityIds).toEqual([]);
    const expired = { ...moved.state.core, ruleState: expireFateRuleModifiers(moved.state.core.ruleState!, 'round-end') };
    expect(canUseFateAbility(expired, '2', 'battle').valid).toBe(true);
});
