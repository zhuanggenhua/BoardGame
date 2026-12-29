import { expect, it } from 'vitest';
import { createReplayAdapter } from '../../../engine/adapter';
import { FateDominationDomain, type FateDominationCommand } from '../domain';
import { FATE_SERVANTS, FATE_SITUATIONS } from '../data';
import { calculateFatePower } from '../domain/power';
import { buildFateAiLegalActions, chooseFateAiAction } from '../ai';
import { buildAiDecisionContext } from '../../../engine/ai';
import { applyPlayerViewToState } from '../../../engine/ai/playerView';
import { engineConfig } from '../game';

const adapter = createReplayAdapter(FateDominationDomain, 'assassin-attack-rules');
const fixture = (servantId: string) => {
    const state = adapter.setup(['0', '1', '2']);
    const player = state.core.players['0'];
    const servant = FATE_SERVANTS.find(item => item.id === servantId)!;
    Object.assign(player, { servantId, skills: servant.skillCards!.map(card => ({ ...card })), locationId: 'miyama', mana: 8,
        hand: [{ id: 'basic', definitionId: 'cardB1' }] });
    state.core.phase = 'action'; state.core.currentPlayerId = '0';
    state.core.situation = FATE_SITUATIONS.find(item => item.id === 'sit1')!;
    state.core.currentEvents = { miyama: [], shinto: [] }; state.core.battlefield.miyama.eventCards = [];
    state.core.battlefield.miyama.playerIds = ['0'];
    return state;
};
const confirm = (id: string, round: number) => ({ type: 'CONFIRM_ATTACK' as const, playerId: '0', payload: { cardIds: [id, 'basic'], faceDownIds: [] as string[], round } });

it('一之太刀允许低于八魔力出牌，但仍支付费用', () => {
    const state = fixture('servant-sasaki'); state.core.players['0'].mana = 7;
    const cmd = confirm('sc_sasaki_1', state.core.round);
    expect(FateDominationDomain.validate(state, cmd).valid).toBe(true);
    expect(adapter.execute(state, cmd).state.core.players['0'].mana).toBe(2);
});

it('一之太刀以原子命令追加力量基础攻击，关闭交战对手基础攻击并由 AI 枚举', () => {
    const state = fixture('servant-sasaki');
    const player = state.core.players['0'];
    const opponent = state.core.players['1'];
    state.core.phase = 'battle';
    state.core.battlefield.miyama.playerIds = ['0', '1'];
    player.activeSkills = ['sc_sasaki_1'];
    player.hand = [{ id: 'power-basic', definitionId: 'cardB1' }];
    opponent.locationId = 'miyama';
    opponent.hand = [{ id: 'enemy-basic', definitionId: 'cardB2' }];
    opponent.activeAttackIds = ['enemy-basic'];
    const command = { type: 'PLAY_SKILL' as const, playerId: '0', payload: {
        skillId: 'sc_sasaki_1', powerCardId: 'power-basic', targetCardId: 'enemy-basic',
    } };
    expect(FateDominationDomain.validate(state, command).valid).toBe(true);
    const next = adapter.execute(state, command).state.core;
    expect(next.players['0'].mana).toBe(10);
    expect(next.players['0'].activeAttackIds).toContain('power-basic');
    expect(next.players['0'].faceDownAttackIds).toContain('sc_sasaki_1');
    expect(next.players['1'].faceDownAttackIds).toContain('enemy-basic');
    expect(FateDominationDomain.validate({ ...state, core: next }, {
        ...command, payload: { skillId: 'sc_sasaki_1', powerCardId: 'power-basic' },
    }).valid).toBe(false);
    const actions = buildFateAiLegalActions({ playerId: '0', state });
    const action = actions.find(candidate => candidate.commands[0].type === 'PLAY_SKILL'
        && (candidate.commands[0].payload as { skillId?: string; powerCardId?: string; targetCardId?: string }).skillId === 'sc_sasaki_1'
        && (candidate.commands[0].payload as { targetCardId?: string }).targetCardId === 'enemy-basic');
    expect(action).toBeDefined();
    expect(action!.commands[0]).toEqual({ type: command.type, payload: command.payload });
    const seatTargets = () => {
        const view = applyPlayerViewToState(engineConfig, state, '0');
        return buildFateAiLegalActions({ playerId: '0', state: view })
            .flatMap(candidate => candidate.commands).map(item => item.payload);
    };
    expect(seatTargets()).toContainEqual(command.payload);
    opponent.faceDownAttackIds = ['enemy-basic'];
    expect(seatTargets()).not.toContainEqual(command.payload);
    expect(FateDominationDomain.validate(state, command).valid).toBe(false);
});

it('专家在战力落后时实际发动一之太刀，关闭明置高威力牌逆转战斗', () => {
    const state = fixture('servant-sasaki');
    const { core } = state;
    core.phase = 'battle';
    core.battlefield.miyama.playerIds = ['0', '1'];
    Object.assign(core.players['0'], {
        activeSkills: ['sc_sasaki_1'], hand: [{ id: 'power', definitionId: 'cardB4' }],
    });
    Object.assign(core.players['1'], {
        locationId: 'miyama', activeAttackIds: ['target'], hand: [{ id: 'target', definitionId: 'cardB6' }],
    });
    const ctx = buildAiDecisionContext({ gameId: engineConfig.gameId, playerId: '0', matchId: 'first-strike',
        source: 'local', rulesVersion: null, decisionBudgetMs: 0, visibleState: applyPlayerViewToState(engineConfig, state, '0'),
        seatController: { type: 'local-ai', difficulty: 'expert' } });
    const selected = chooseFateAiAction(ctx)!;
    const command = ctx.legalActions.find(candidate => candidate.actionId === selected.actionId)!.commands[0];
    expect(command).toMatchObject({ type: 'PLAY_SKILL', payload: { targetCardId: 'target', powerCardId: 'power' } });
    const power = (position: typeof core) => ['0', '1'].map(id =>
        calculateFatePower(position, id, position.players[id].activeAttackIds));
    expect(power(core)).toEqual([5, 9]);
    const next = adapter.execute(state, { ...command, playerId: '0' } as FateDominationCommand).state.core;
    expect(power(next)).toEqual([3, 0]);
});

it('妄想心音仅在真名隐藏时可打出；自我改造打出时隐藏真名并获得两战果', () => {
    const state = fixture('servant-hassan'); const player = state.core.players['0'];
    player.isRevealed = true; player.victoryPoints = 3;
    expect(FateDominationDomain.validate(state, confirm('sc_hassan_np', state.core.round)).valid).toBe(false);
    const cmd = confirm('sc_hassan_2', state.core.round);
    expect(FateDominationDomain.validate(state, cmd).valid).toBe(true);
    const next = adapter.execute(state, cmd).state.core.players['0'];
    expect(next.isRevealed).toBe(false); expect(next.victoryPoints).toBe(5);
});

it('自我改造残留跨回合，交战对手淘汰时永久增加此牌威力', () => {
    const state = fixture('servant-hassan');
    const player = state.core.players['0'];
    player.activeSkills = ['sc_hassan_2'];
    state.core.players['1'].locationId = 'miyama';
    state.core.battlefield.miyama.playerIds = ['0', '1'];
    const eliminated = FateDominationDomain.reduce(state.core, { type: 'FATE_PLAYER_ELIMINATED', payload: { playerId: '1', reason: 'round-cut' }, timestamp: 1 });
    expect(eliminated.players['0'].skills.find(card => card.id === 'sc_hassan_2')?.power).toBe(3);
    const next = FateDominationDomain.reduce(eliminated, { type: 'BATTLE_RESOLVED', payload: { result: { playerId: '0', locationId: 'miyama', power: 0, eventVictoryPoints: 0, competitionVictoryPoints: 0, totalVictoryPoints: 0, status: 'deferred' }, round: 1, nextRound: 2, results: [] }, timestamp: 2 });
    expect(next.players['0'].activeSkills).toContain('sc_hassan_2');
    expect(next.players['0'].skills.find(card => card.id === 'sc_hassan_2')?.power).toBe(3);
});

it('自我改造未激活，或淘汰者不在同一战场时不增加威力', () => {
    const state = fixture('servant-hassan');
    state.core.players['1'].locationId = 'miyama';
    const event = { type: 'FATE_PLAYER_ELIMINATED' as const, payload: { playerId: '1', reason: 'game-effect' as const }, timestamp: 1 };
    expect(FateDominationDomain.reduce(state.core, event).players['0'].skills.find(card => card.id === 'sc_hassan_2')?.power).toBe(2);
    state.core.players['0'].activeSkills = ['sc_hassan_2'];
    state.core.players['1'].locationId = 'shinto';
    expect(FateDominationDomain.reduce(state.core, event).players['0'].skills.find(card => card.id === 'sc_hassan_2')?.power).toBe(2);
});

it('三之太刀可在两张迅捷攻击后追加，燕返满足时真名解放并加三威力', () => {
    const state = fixture('servant-sasaki');
    const player = state.core.players['0']; player.mana = 20; player.isRevealed = false;
    const cmd = { type: 'CONFIRM_ATTACK' as const, playerId: '0', payload: { cardIds: ['sc_sasaki_1', 'sc_sasaki_2', 'sc_sasaki_3'], faceDownIds: [] as string[], round: state.core.round } };
    expect(FateDominationDomain.validate(state, cmd).valid).toBe(true);
    const next = adapter.execute(state, cmd).state;
    expect(next.core.players['0'].isRevealed).toBe(true);
    expect(calculateFatePower(next.core, '0', [])).toBe(18);
    const invalid = { ...cmd, payload: { ...cmd.payload, cardIds: ['sc_sasaki_1', 'basic', 'sc_sasaki_3'] } };
    expect(FateDominationDomain.validate(state, invalid).valid).toBe(false);
});

it('三之太刀可作为普通出牌，缺少两张太刀时不解放真名', () => {
    const state = fixture('servant-sasaki');
    state.core.players['0'].mana = 10; state.core.players['0'].isRevealed = false;
    const cmd = confirm('sc_sasaki_3', state.core.round);
    expect(FateDominationDomain.validate(state, cmd).valid).toBe(true);
    expect(adapter.execute(state, cmd).state.core.players['0'].isRevealed).toBe(false);
});
