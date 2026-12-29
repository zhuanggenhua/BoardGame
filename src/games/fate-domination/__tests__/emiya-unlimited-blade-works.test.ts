import { expect, it } from 'vitest';
import { createReplayAdapter } from '../../../engine/adapter';
import { FateDominationDomain } from '../domain';
import type { FateDominationCommand } from '../domain';
import { buildFateAiLegalActions } from '../ai';
import { FATE_ATTACK_BY_ID, FATE_EVENTS, FATE_SERVANTS, FATE_SITUATIONS } from '../data';
import { emptyFateBattleResult } from '../domain/battleAwards';
import { fateNormalAttackRange } from '../domain/attackSelection';
import { calculateFateAttackCardPower, calculateFatePowerBreakdown } from '../domain/power';

const adapter = createReplayAdapter(FateDominationDomain, 'emiya-unlimited-blade-works');
const command = (type: string, payload: unknown): FateDominationCommand => ({ type, playerId: '0', payload, timestamp: 1 } as FateDominationCommand);

function fixture() {
    const state = adapter.setup(['0', '1', '2']);
    const core = state.core;
    const player = core.players['0'];
    const servant = FATE_SERVANTS.find(item => item.skillCards?.some(skill => skill.id === 'sc_emiya_np'))!;
    core.phase = 'action';
    core.currentPlayerId = '0';
    core.round = 3;
    core.situation = FATE_SITUATIONS.find(item => item.id === 'sit1')!;
    core.currentEvents = { miyama: [], shinto: [] };
    core.battlefield.miyama = { ...core.battlefield.miyama, playerIds: ['0'], eventCards: [] };
    player.locationId = 'miyama';
    player.servantId = servant.id;
    player.skills = servant.skillCards!.map(skill => ({ ...skill }));
    player.mana = 12;
    player.hand = [
        { id: 'first', definitionId: 'cardB1' },
        { id: 'second', definitionId: 'cardB2' },
        { id: 'third', definitionId: 'cardQ1' },
        { id: 'fourth', definitionId: 'cardQ2' },
        { id: 'fifth', definitionId: 'cardQ3' },
    ];
    player.deck = [{ id: 'deck-card', definitionId: 'cardA1' }];
    player.discard = [{ id: 'discard-card', definitionId: 'cardA2' }];
    return state;
}

function battleEnds(core: ReturnType<typeof fixture>['core']) {
    return FateDominationDomain.reduce(core, {
        type: 'BATTLE_RESOLVED',
        payload: { result: emptyFateBattleResult('0'), nextRound: core.round + 1 },
        timestamp: 2,
    });
}

it('官方体验会投影片已锁定心眼（真）的印刷基础威力为 3，稳定 ID 保持不变', () => {
    const servant = FATE_SERVANTS.find(item => item.id === 'servant-archer')!;
    expect(servant.skillCards?.find(skill => skill.id === 'sc_emiya_1')).toMatchObject({
        id: 'sc_emiya_1',
        name: '心眼（真）',
        cost: 3,
        req: 8,
        power: 3,
    });
});

it('无限剑制本回合仍只能常规两张，战后收回全部从者攻击牌', () => {
    const state = fixture();
    const overLimit = command('CONFIRM_ATTACK', { cardIds: ['sc_emiya_np', 'first', 'second'], faceDownIds: [], round: state.core.round });
    expect(FateDominationDomain.validate(state, overLimit).valid).toBe(false);

    const activate = command('CONFIRM_ATTACK', { cardIds: ['sc_emiya_np', 'first'], faceDownIds: [], round: state.core.round });
    expect(FateDominationDomain.validate(state, activate).valid).toBe(true);
    const activated = adapter.execute(state, activate).state;
    const nextCore = battleEnds(activated.core);
    const player = nextCore.players['0'];

    expect(player.activeSkills).toContain('sc_emiya_np');
    expect(player.unlimitedBladeWorksActivatedRound).toBe(3);
    expect(player.hand.map(card => card.id).sort()).toEqual(['deck-card', 'discard-card', 'fifth', 'first', 'fourth', 'second', 'third']);
    expect(player.deck).toEqual([]);
    expect(player.discard).toEqual([]);
});

it('无限剑制残留允许零张至四张，零张不受明置攻击门槛阻断', () => {
    const state = fixture();
    state.core.players['0'].activeSkills = ['sc_emiya_np'];
    state.core.players['0'].unlimitedBladeWorksActivatedRound = state.core.round - 1;
    expect(fateNormalAttackRange(state.core.players['0'])).toEqual({ minimum: 0, maximum: 4 });

    const zero = command('CONFIRM_ATTACK', { cardIds: [], faceDownIds: [], round: state.core.round });
    expect(FateDominationDomain.validate(state, zero)).toEqual({ valid: true });
    const zeroPlayed = adapter.execute(state, zero).state;
    expect(zeroPlayed.core.players['0'].normalAttackPlayed).toBe(true);
    expect(zeroPlayed.core.players['0'].activeAttackIds).toEqual([]);

    const four = command('CONFIRM_ATTACK', { cardIds: ['first', 'second', 'third', 'fourth'], faceDownIds: [], round: state.core.round });
    const five = command('CONFIRM_ATTACK', { cardIds: ['first', 'second', 'third', 'fourth', 'fifth'], faceDownIds: [], round: state.core.round });
    expect(FateDominationDomain.validate(state, four).valid).toBe(true);
    expect(FateDominationDomain.validate(state, five).valid).toBe(false);
});

it('AI 会枚举无限剑制的零张确认', () => {
    const state = fixture();
    state.core.players['0'].activeSkills = ['sc_emiya_np'];
    state.core.players['0'].unlimitedBladeWorksActivatedRound = state.core.round - 1;
    const actions = buildFateAiLegalActions({ state, playerId: '0' });
    expect(actions.some(candidate => candidate.commands[0]?.type === 'CONFIRM_ATTACK'
        && Array.isArray((candidate.commands[0].payload as { cardIds?: string[] }).cardIds)
        && (candidate.commands[0].payload as { cardIds: string[] }).cardIds.length === 0)).toBe(true);
});

it('无限剑制收回整副牌时，预算优先覆盖零至四张的组合，保留合法首步', () => {
    const state = fixture();
    const player = state.core.players['0'];
    const servant = FATE_SERVANTS.find(s => s.id === player.servantId)!;
    player.activeSkills = ['sc_emiya_np'];
    player.unlimitedBladeWorksActivatedRound = state.core.round - 1;
    player.hand = servant.deck!.map((definitionId, i) => ({ id: 'hand-' + i, definitionId }));
    player.deck = [];
    player.discard = [];
    const commands = buildFateAiLegalActions({ state, playerId: '0' }).flatMap(a => a.commands)
        .filter(c => c.type === 'CONFIRM_ATTACK');
    const first = commands.slice(0, 24);
    expect(new Set(first.map(c => (c.payload as { cardIds: string[] }).cardIds.length))).toEqual(new Set([0,1,2,3,4]));
    for (const c of first) expect(FateDominationDomain.validate(state, { ...c, playerId: '0' } as FateDominationCommand).valid).toBe(true);
});

it('准备阶段手牌为空时关闭，普通抽牌恢复，宝石换牌仍可穿透残留禁抽', () => {
    const state = fixture();
    const player = state.core.players['0'];
    player.activeSkills = ['sc_emiya_np'];
    player.unlimitedBladeWorksActivatedRound = state.core.round - 1;
    player.hand = [{ id: 'last', definitionId: 'cardB1' }];
    player.activeAttackIds = ['last'];
    player.deck = [];
    player.discard = [];

    const closed = battleEnds(state.core).players['0'];
    expect(closed.activeSkills).not.toContain('sc_emiya_np');
    expect(closed.unlimitedBladeWorksActivatedRound).toBeUndefined();
    const afterCloseDraw = FateDominationDomain.reduce({ ...state.core, players: { ...state.core.players, ['0']: closed } }, {
        type: 'FATE_CARDS_DRAWN',
        payload: { playerId: '0', drawn: [{ id: 'ordinary-draw', definitionId: 'cardB2' }], deck: [], discard: [] },
        timestamp: 3,
    });
    expect(afterCloseDraw.players['0'].hand.map(card => card.id)).toEqual(['ordinary-draw']);

    const blocked = FateDominationDomain.reduce(state.core, {
        type: 'FATE_CARDS_DRAWN',
        payload: { playerId: '0', drawn: [{ id: 'blocked', definitionId: 'cardB2' }], deck: [], discard: [] },
        timestamp: 3,
    });
    expect(blocked.players['0'].hand.map(card => card.id)).toEqual(['last']);
    const allowed = FateDominationDomain.reduce(state.core, {
        type: 'FATE_CARDS_DRAWN',
        payload: { playerId: '0', drawn: [{ id: 'rin-redraw', definitionId: 'cardB2' }], deck: [], discard: [], allowDuringUnlimitedBladeWorks: true },
        timestamp: 3,
    });
    expect(allowed.players['0'].hand.map(card => card.id)).toEqual(['last', 'rin-redraw']);
});

it('现有 sc_emiya_1 的迅捷归零只改变基础威力，场景和事件加成仍保留', () => {
    const state = fixture();
    const { core } = state;
    core.phase = 'battle';
    core.battlefield.miyama = {
        ...core.battlefield.miyama,
        playerIds: ['0', '1'],
        eventCards: [
            FATE_EVENTS.find(e => e.id === 'fuyuki_E4')!,
            FATE_EVENTS.find(e => e.id === 'fuyuki_E6')!,
        ],
    };
    core.situation = FATE_SITUATIONS.find(item => item.id === 'sit5')!;
    Object.assign(core.players['1'], {
        locationId: 'miyama',
        hand: [{ id: 'quick', definitionId: 'cardQ1' }],
        activeAttackIds: ['quick'],
    });
    const skill = { ...core.players['0'].skills.find(item => item.id === 'sc_emiya_1')!, id: 'sc_emiya_1:audit' };
    core.players['0'].skills = [skill];
    core.players['0'].activeSkills = [skill.id];
    const quick = FATE_ATTACK_BY_ID.cardQ1;
    expect(calculateFateAttackCardPower(core, '1', quick)).toBe(10);

    const play = command('PLAY_SKILL', { skillId: skill.id });
    expect(FateDominationDomain.validate(state, play).valid).toBe(true);
    const activated = adapter.execute(state, play).state;
    expect(calculateFateAttackCardPower(activated.core, '1', quick)).toBe(5);
});

it('现有 sc_emiya_2 在行动阶段将地利乘三，在战斗阶段登记四点胜利奖励', () => {
    const action = fixture();
    const actionSkill = { ...action.core.players['0'].skills.find(item => item.id === 'sc_emiya_2')!, id: 'sc_emiya_2:action-audit' };
    action.core.players['0'].skills = [actionSkill];
    action.core.players['0'].activeSkills = [actionSkill.id];
    const before = calculateFatePowerBreakdown(action.core, '0', []).terrain;
    const playAction = command('PLAY_SKILL', { skillId: actionSkill.id });
    expect(FateDominationDomain.validate(action, playAction).valid).toBe(true);
    const afterAction = adapter.execute(action, playAction).state;
    expect(calculateFatePowerBreakdown(afterAction.core, '0', []).terrain).toBe(before * 3);

    const battle = fixture();
    battle.core.phase = 'battle';
    const battleSkill = { ...battle.core.players['0'].skills.find(item => item.id === 'sc_emiya_2')!, id: 'sc_emiya_2:battle-audit' };
    battle.core.players['0'].skills = [battleSkill];
    battle.core.players['0'].activeSkills = [battleSkill.id];
    const playBattle = command('PLAY_SKILL', { skillId: battleSkill.id });
    expect(FateDominationDomain.validate(battle, playBattle).valid).toBe(true);
    const afterBattle = adapter.execute(battle, playBattle).state;
    expect(afterBattle.core.ruleState.modifiers).toContainEqual(expect.objectContaining({
        kind: 'battle-win-reward', playerId: '0', victoryPoints: 4, duration: 'round-end',
    }));
});
