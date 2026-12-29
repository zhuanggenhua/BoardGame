import { expect, it, vi } from 'vitest';
import { createInitialSystemState, createSeededRandom, executePipeline } from '../../../engine';
import { getCurrentInteractionSummary } from '../../../engine/testing/interactionTestFacade';
import { buildAiDecisionContext, applyPlayerViewToState, type AiDifficultyLevel } from '../../../engine/ai';
import { FATE_EVENTS, FATE_SERVANT_BY_ID, FATE_SITUATIONS } from '../data';
import { chooseFateAiAction } from '../ai';
import { engineConfig } from '../game';
import { FateDominationDomain, type FateDominationCommand } from '../domain';
import { fateFixtureOpening, lockFateFixtureMasters } from './fixtures/openingIdentities';
import { prepareSaberDayTen } from './fixtures/saberDayTen';

function fixture(medusa = false) {
    const ids = ['0','1','2'];
    const rng = createSeededRandom(medusa ? 'fate-ai-riding-plan' : 'fate-ai-study');
    let state = { core: FateDominationDomain.setup(ids, rng), sys: createInitialSystemState(ids, engineConfig.systems, 'study') };
    function send(playerId: string, type: string, payload: unknown) {
        const res = executePipeline({ domain: FateDominationDomain, systems: engineConfig.systems }, state,
            { playerId, type, payload } as FateDominationCommand, rng, ids);
        expect(res.success, res.error).toBe(true);
        state = res.state;
    }
    if (medusa) state.core = lockFateFixtureMasters(state.core);
    for (const id of ids) send(id, 'ADVANCE_PHASE', medusa
        ? id === '0' ? { identities: { masterId: 'm_shinji', servantId: 'servant-medusa' } } : {}
        : id === '0' ? { identities: { masterId: 'm_ryuunosuke', servantId: 'servant-saber' } } : fateFixtureOpening[id]);
    for (const id of ids) {
        send(id, 'DEPLOY_MASTER', { locationId: !medusa && id === '0' ? 'shinto' : 'miyama' });
        send(id, 'ADVANCE_PHASE', {});
    }
    const { core } = state;
    core.round = 5;
    core.situation = FATE_SITUATIONS.find(card => card.id === 'sit1')!;
    core.currentEvents.shinto = [FATE_EVENTS.find(card => card.id === 'fuyuki_E15')!];
    core.battlefield.shinto.eventCards = core.currentEvents.shinto;
    core.turnOrder = ['1','2','0'];
    core.currentTurnIndex = 2;
    for (const id of ids.slice(1)) Object.assign(core.players[id], { hasPassedAction: true, commandSpells: 0 });
    const player = core.players['0'];
    if (medusa) {
        core.currentEvents.miyama = [FATE_EVENTS.find(card => card.id === 'fuyuki_E0')!];
        core.battlefield.miyama.eventCards = core.currentEvents.miyama;
        const cards = [...player.hand, ...player.deck];
        player.hand = ['cardB1','cardB2','cardQ2','cardSurveil'].map(id => cards.find(card => card.definitionId === id)!);
        player.deck = cards.filter(card => !player.hand.includes(card));
        // 配对触发抽牌时抽到不可骑乘的 B4，必须靠出牌前已知的追加牌完成反超。
        const high = player.deck.find(card => card.definitionId === 'cardB4')!;
        player.deck = [high, ...player.deck.filter(card => card.id !== high.id)];
        Object.assign(player, { mana: 8, commandSpells: 0 });
        for (const id of ids.slice(1)) {
            const hand = [id === '1' ? 'cardB4' : 'cardB1', 'cardB2'].map((definitionId, i) => ({ id: id + i, definitionId }));
            Object.assign(core.players[id], { hand, activeAttackIds: hand.map(card => card.id), mana: 0, normalAttackPlayed: true });
        }
    } else {
        Object.assign(player, { mana: 12, commandSpells: 0, victoryPoints: 17,
            hand: [{ id: 'rush', definitionId: 'cardSurveil' }, { id: 'power', definitionId: 'cardB4' }] });
        player.activeSkills = [player.skills.find(skill => skill.id.startsWith('s2:'))!.id];
    }
    function decide(difficulty: AiDifficultyLevel) {
        const context = buildAiDecisionContext({ gameId: engineConfig.gameId, matchId: 'study', playerId: '0',
            visibleState: applyPlayerViewToState(engineConfig, state, '0'), rulesVersion: null, decisionBudgetMs: 0,
            source: 'local', seatController: { type: 'local-ai', difficulty } });
        const decision = chooseFateAiAction(context)!;
        return { decision, command: context.legalActions.find(a => a.actionId === decision.actionId)!.commands[0] };
    }
    return { get state() { return state; }, decide, send };
}

it('第十天遇到两张力量时，简单按眼前威力和费用选牌，普通预判风王结界能保住决赛席位', () => {
    const game = fixture();
    prepareSaberDayTen(game.state.core, 'counter', { saberId: '0', rivalId: '1', workshopId: '2' });
    const choices = (level: AiDifficultyLevel) => {
        const { command, decision } = game.decide(level);
        expect(command.type, JSON.stringify(decision.providerMetadata)).toBe('CONFIRM_ATTACK');
        return (command.payload as { cardIds: string[] }).cardIds.map(id => id.split(':')[0]);
    };
    expect(choices('easy')).not.toContain('sc_saber_2');
    expect(choices('normal')).toContain('sc_saber_2');
});

it('普通档重演同一手牌，候选评分之间的调度停顿不改变出牌', () => {
    const game = fixture();
    prepareSaberDayTen(game.state.core, 'counter', { saberId: '0', rivalId: '1', workshopId: '2' });
    let elapsed = 0;
    const clock = vi.spyOn(Date, 'now').mockImplementation(() => elapsed);
    try {
        const expected = game.decide('normal');
        clock.mockImplementation(() => elapsed += 25);
        const replay = game.decide('normal');
        expect(replay.command).toEqual(expected.command);
        expect(replay.decision.providerMetadata).toEqual(expected.decision.providerMetadata);
    } finally {
        clock.mockRestore();
    }
});

it('第五天独占新都时保留宝具，死之艺术取得额外战果，行动能正常结束', () => {
    const game = fixture();
    for (let i = 0; i < 6 && !game.state.core.players['0'].hasPassedAction; i++) {
        const { command } = game.decide('expert');
        game.send('0', command.type, command.payload);
    }
    const p = game.state.core.players['0'];
    expect(p.victoryPoints).toBe(19);
    expect(p.mana).toBeGreaterThanOrEqual(11);
    expect(p.hasPassedAction).toBe(true);
    expect(game.state.core.phase).toBe('battle');
});

it('专家能预见骑乘可追加的明置牌，把深山町的平局变为独赢', () => {
    const game = fixture(true);
    const first = game.decide('expert');
    expect(first.command.type).toBe('CONFIRM_ATTACK');
    expect((first.command.payload as { cardIds: string[] }).cardIds.some(id => id.startsWith('sc_medusa_1:'))).toBe(true);
    game.send('0', first.command.type, first.command.payload);
    for (let i = 0; i < 16 && game.state.core.round === 5; i++) {
        const playerId = getCurrentInteractionSummary(game.state).playerId ?? game.state.core.currentPlayerId;
        if (playerId !== '0') game.send(playerId, 'ADVANCE_PHASE', {});
        else {
            const { command } = game.decide('expert');
            game.send('0', command.type, command.payload);
        }
    }
    expect(game.state.core.round).toBe(6);
    expect(game.state.core.playerIds.map(id => game.state.core.players[id].victoryPoints)).toEqual([7, 0, 0]);
});

it('三人战力第二的哈桑搭配自我改造和气息遮断，刺杀第一名后独得七分，另得两分', () => {
    const game = fixture();
    const { core } = game.state;
    core.battlefield.shinto.playerIds = [];
    core.battlefield.miyama.playerIds = ['1','2','0'];
    core.currentEvents.miyama = [FATE_EVENTS.find(e => e.id === 'fuyuki_E0')!];
    core.battlefield.miyama.eventCards = core.currentEvents.miyama;
    const hassan = FATE_SERVANT_BY_ID['servant-hassan'];
    Object.assign(core.players['0'], { locationId: 'miyama', deploymentSlot: null, mana: 8, victoryPoints: 0,
        servantId: hassan.id, skills: hassan.skillCards!.map(skill => ({ ...skill })), activeSkills: [],
        hand: ['cardB1','cardB2','cardB3'].map(definitionId => ({ id: definitionId, definitionId })) });
    for (const id of ['1','2']) {
        const hand = (id === '1' ? ['cardB4','cardB6'] : ['cardB1','cardB2']).map((definitionId, i) =>
            ({ id: id + i, definitionId }));
        Object.assign(core.players[id], { hand, activeAttackIds: hand.map(card => card.id), mana: 0, normalAttackPlayed: true });
    }
    const first = game.decide('expert').command;
    expect(first.type).toBe('CONFIRM_ATTACK');
    expect((first.payload as { cardIds: string[] }).cardIds).toEqual(['sc_hassan_1', 'sc_hassan_2']);
    game.send('0', first.type, first.payload);
    expect(game.state.core.players['0'].victoryPoints).toBe(2);
    game.send('0', 'PASS_ACTION', {});
    for (const id of core.turnOrder) game.send(id, 'ADVANCE_PHASE', {});
    expect(game.state.core.round).toBe(6);
    expect(game.state.core.playerIds.map(id => game.state.core.players[id].victoryPoints)).toEqual([9, 0, 0]);
});

it('对手真名保密但气息遮断已明置，专家选择打平而非被刺杀', () => {
    const game = fixture();
    const { core } = game.state;
    core.battlefield.shinto.playerIds = [];
    core.battlefield.miyama.playerIds = ['1', '2', '0'];
    core.currentEvents.miyama = [FATE_EVENTS.find(e => e.id === 'fuyuki_E0')!];
    core.battlefield.miyama.eventCards = core.currentEvents.miyama;
    Object.assign(core.players['0'], { locationId: 'miyama', deploymentSlot: null, mana: 8, victoryPoints: 0,
        activeSkills: [], hand: ['cardB1','cardB3','cardB4'].map(definitionId => ({ id: definitionId, definitionId })) });
    for (const id of ['1', '2']) {
        const hand = (id === '1' ? ['cardB1'] : ['cardB1', 'cardB2']).map((definitionId, i) =>
            ({ id: id + i, definitionId }));
        const servant = FATE_SERVANT_BY_ID[id === '1' ? 'servant-hassan' : 'servant-medusa'];
        Object.assign(core.players[id], { hand, activeAttackIds: hand.map(card => card.id), mana: 0, normalAttackPlayed: true,
            skills: servant.skillCards!.map(skill => ({ ...skill })), servantId: servant.id, isRevealed: false,
            activeSkills: id === '1' ? ['sc_hassan_1'] : [], masterId: id === '1' ? 'm_shinji' : 'm_iliya' });
    }
    const { command } = game.decide('expert');
    expect(command).toMatchObject({ type: 'CONFIRM_ATTACK', payload: { cardIds: ['cardB3','cardB4'] } });
    game.send('0', command.type, command.payload);
    game.send('0', 'PASS_ACTION', {});
    for (const id of core.turnOrder) game.send(id, 'ADVANCE_PHASE', {});
    expect(core.playerIds.map(id => game.state.core.players[id].victoryPoints)).toEqual([4, 4, 0]);
});

it('落后二十二分时连续两次令咒回魔，重查合法动作后实付宝具逆转', () => {
    const game = fixture();
    const c = game.state.core;
    c.round = 11;
    c.situation = FATE_SITUATIONS.find(s => s.id === 'sit13')!;
    c.currentEvents = { miyama: [], shinto: [] };
    for (const location of Object.values(c.battlefield)) location.eventCards = [];
    c.battlefield.shinto.playerIds = [];
    c.battlefield.miyama.playerIds = ['0', '1'];
    Object.assign(c.players['2'], { eliminated: true, locationId: null });
    c.turnOrder = ['1', '0'];
    c.currentTurnIndex = 1;
    Object.assign(c.players['0'], { locationId: 'miyama', deploymentSlot: 0, mana: 2,
        commandSpells: 2, activeSkills: [], victoryPoints: 8 });
    Object.assign(c.players['1'], { locationId: 'miyama', deploymentSlot: 1, mana: 0,
        activeAttackIds: ['a', 'b'], normalAttackPlayed: true, victoryPoints: 30,
        hand: [{ id: 'a', definitionId: 'cardB4' }, { id: 'b', definitionId: 'cardB5' }] });
    expect(game.decide('normal').command.type).toBe('CONFIRM_ATTACK');
    for (const level of ['hard', 'expert'] as const) {
        const first = game.decide(level);
        expect(first.command).toEqual({ type: 'USE_COMMAND_SPELL', payload: { effect: 'mana' } });
        expect(first.decision.providerMetadata?.path).toHaveLength(3);
        expect(first.decision.providerMetadata?.probeDepth).toBe(2);
    }
    for (let i = 0; i < 12 && !game.state.sys.gameover; i++) {
        const id = game.state.core.currentPlayerId;
        if (id === '1') game.send(id, 'ADVANCE_PHASE', {});
        else {
            const { command } = game.decide('expert');
            game.send('0', command.type, command.payload);
        }
    }
    expect(game.state.core.players['0'].commandSpells).toBe(0);
    expect(game.state.core.gameResult).toMatchObject({ winner: '0', victoryCondition: 'excalibur', scores: { '0': 10, '1': 30 } });
});

it('对手未公开手牌与新都暗牌不同，同一席位看到的可选路线与预期收益不变', () => {
    const game = fixture();
    const { core } = game.state;
    core.shintoEventFaceDown = true;
    core.players['1'].hasPassedAction = false;
    const before = game.decide('expert');
    const rival = core.players['1'];
    [rival.hand[0], rival.deck[0]] = [rival.deck[0], rival.hand[0]];
    core.currentEvents.shinto[0] = FATE_EVENTS.find(event => event.id === 'fuyuki_E0')!;
    const after = game.decide('expert');
    expect(after.command).toEqual(before.command);
    expect(after.decision.providerMetadata?.roots).toEqual(before.decision.providerMetadata?.roots);
    expect(after.decision.providerMetadata?.samples).toBeGreaterThan(0);
});

it('风王结界已经明置时专家避开力量攻击，预判对方结界后用两张迅捷取胜', () => {
    const game = fixture();
    const { core } = game.state;
    core.battlefield.shinto.playerIds = [];
    core.battlefield.miyama.playerIds = ['2', '0'];
    core.battlefield.workshop.playerIds = ['1'];
    core.currentEvents.miyama = [FATE_EVENTS.find(e => e.id === 'fuyuki_E0')!];
    core.battlefield.miyama.eventCards = core.currentEvents.miyama;
    const medusa = FATE_SERVANT_BY_ID['servant-medusa'];
    const saber = FATE_SERVANT_BY_ID['servant-saber'];
    Object.assign(core.players['0'], { locationId: 'miyama', deploymentSlot: null, mana: 5, victoryPoints: 0,
        masterId: 'm_waver', servantId: medusa.id, skills: medusa.skillCards!.map(skill => ({ ...skill })),
        activeSkills: [], hand: ['cardB4','cardQ3','cardQ4'].map(definitionId => ({ id: definitionId, definitionId })) });
    Object.assign(core.players['1'], { locationId: 'workshop', deploymentSlot: 0 });
    Object.assign(core.players['2'], { masterId: 'm_shinji', servantId: saber.id, isRevealed: false,
        skills: saber.skillCards!.map(skill => ({ ...skill })), activeSkills: ['sc_saber_2'], deploymentSlot: 1,
        hand: [{ id: 'q', definitionId: 'cardQ2' }], activeAttackIds: ['q'], normalAttackPlayed: true });
    const first = game.decide('expert').command;
    expect(first).toMatchObject({ type: 'CONFIRM_ATTACK', payload: { cardIds: ['cardQ3', 'cardQ4'], faceDownIds: [] } });
    game.send('0', first.type, first.payload);
    game.send('0', 'PASS_ACTION', {});
    game.send('1', 'ADVANCE_PHASE', {});
    game.send('2', 'PLAY_SKILL', { skillId: 'sc_saber_2' });
    for (const id of ['2', '0']) game.send(id, 'ADVANCE_PHASE', {});
    expect(game.state.core.round).toBe(6);
    expect(game.state.core.players['0'].victoryPoints).toBe(7);
});
