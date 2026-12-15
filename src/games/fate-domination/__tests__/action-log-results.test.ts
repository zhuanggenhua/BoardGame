import { expect, it } from 'vitest';
import { createInitialSystemState, createSeededRandom, executePipeline } from '../../../engine';
import { applyPlayerViewToState } from '../../../engine/ai/playerView';
import { createRespondToPromptCommand, injectSimpleChoiceBlockingInteraction } from '../../../engine/testing/interactionTestFacade';
import { FateDominationDomain } from '../domain';
import { engineConfig } from '../game';
import { formatFateActionLog, projectFateLogEntry } from '../actionLog';
import { FATE_ATTACK_BY_ID } from '../data';

it('旧对局的自动流水不再出现在操作日志，既有玩家操作仍保留', () => {
    const ids = ['0', '1'];
    const core = FateDominationDomain.setup(ids, createSeededRandom('old-action-log'));
    const entry = { id: 'old', timestamp: 1, actorId: '0', kind: 'BATTLE_RESOLVED', segments: [] };
    expect(projectFateLogEntry(entry, core, '0')).toBeNull();
    expect(projectFateLogEntry({ ...entry, kind: 'FATE_CARDS_DRAWN' }, core, '0')).toBeNull();
    expect(projectFateLogEntry({ ...entry, kind: 'DEPLOY_MASTER' }, core, '0')?.kind).toBe('DEPLOY_MASTER');
    const oldSkill = projectFateLogEntry({ ...entry, kind: 'FATE_ART_OF_DEATH_RESOLVED', segments: [{ type: 'i18n', ns: 'game-fate-domination', key: 'log.artOfDeathScore', params: { terrain: '3', amount: '2' } }] }, core, '0');
    expect(oldSkill?.segments[0]).toMatchObject({ params: { name: 'log.artOfDeathName' }, paramI18nKeys: ['name'] });
    const sys = createInitialSystemState(ids, engineConfig.systems, 'old-action-log');
    sys.actionLog.entries = [entry, { ...entry, id: 'action', kind: 'DEPLOY_MASTER' }];
    expect(applyPlayerViewToState(engineConfig, { core, sys }, '0').sys.actionLog.entries.map(item => item.kind)).toEqual(['DEPLOY_MASTER']);
});

it('正式出牌只向对手公开明牌，且附卡牌预览', () => {
    const ids = ['0', '1', '2'], random = createSeededRandom('action-log-private-attack');
    const state = { core: FateDominationDomain.setup(ids, random), sys: createInitialSystemState(ids, engineConfig.systems, 'attack-log') };
    const player = state.core.players['0'];
    state.core.phase = 'action'; state.core.round = 4; state.core.currentPlayerId = '0';
    player.locationId = 'miyama'; player.mana = 20;
    player.hand = [{ id: 'public-instance', definitionId: 'cardB1' }, { id: 'secret-instance', definitionId: 'cardB2' }];
    state.core.battlefield.miyama.playerIds = ['0'];
    const result = executePipeline({ domain: FateDominationDomain, systems: engineConfig.systems }, state,
        { type: 'CONFIRM_ATTACK', playerId: '0', payload: { cardIds: ['public-instance', 'secret-instance'], faceDownIds: ['secret-instance'], round: 4 } }, random, ids);
    expect(result.success, String(result.error)).toBe(true);
    const view = applyPlayerViewToState(engineConfig, result.state, '1');
    const entry = view.sys.actionLog.entries.find(item => item.kind === 'ATTACKS_CONFIRMED');
    expect(entry).toBeDefined();
    expect(JSON.stringify(entry)).toContain(FATE_ATTACK_BY_ID.cardB1.name);
    expect(JSON.stringify(entry)).not.toContain(FATE_ATTACK_BY_ID.cardB2.name);
    expect(JSON.stringify(entry)).not.toContain('secret-instance');
    expect(entry?.segments.some(part => part.type === 'card' && !!part.previewRef)).toBe(true);
});

it('自动战场与战果结算不产生操作记录，命令日志只生成于第零轮', () => {
    const ids = ['0', '1', '2'], random = createSeededRandom('action-log-results');
    const state = { core: FateDominationDomain.setup(ids, random), sys: createInitialSystemState(ids, engineConfig.systems, 'battle-log') };
    const command = { type: 'ADVANCE_PHASE', playerId: '0', payload: {}, timestamp: 1 };
    const result = { playerId: '0', locationId: 'miyama', power: 8, eventVictoryPoints: 3, competitionVictoryPoints: 2, commandSpellVictoryPoints: 1, totalVictoryPoints: 4, status: 'representative-win' };
    const events = [{ type: 'LOCATION_RESOLVED', payload: { locationId: 'miyama', results: [result, { ...result, playerId: '1' }] }, timestamp: 1 },
        { type: 'BATTLE_RESOLVED', payload: { result, nextRound: 2, scoreChanges: { '0': { previousTotal: 2, locationDelta: 4, adjustmentDelta: -1, delta: 3, total: 5 } } }, timestamp: 1 }];
    const phaseEvent = { type: 'PHASE_ADVANCED', payload: { phase: 'action', round: 1, currentPlayerId: '0' }, timestamp: 1 };
    expect(formatFateActionLog({ command, state, events: [phaseEvent], afterEventsRound: 0 }).filter(entry => entry.kind === 'ADVANCE_PHASE')).toHaveLength(1);
    expect(formatFateActionLog({ command, state, events: [phaseEvent], afterEventsRound: 1 }).filter(entry => entry.kind === 'ADVANCE_PHASE')).toHaveLength(0);
    const entries = formatFateActionLog({ command, state, events, afterEventsRound: 1 });
    expect(entries.filter(entry => entry.kind === 'ADVANCE_PHASE')).toHaveLength(0);
    expect(entries).toEqual([]);
});
import { buildFatePublicLocationSnapshot, fateLocationResults } from '../domain/battleAwards';
import { calculateFatePower } from '../domain/power';

it('战场威力明细来自正式战力计算并与结算总值一致', () => {
    const ids = ['0', '1', '2'], random = createSeededRandom('power-breakdown');
    const core = FateDominationDomain.setup(ids, random);
    const player = core.players['0'];
    player.locationId = 'miyama';
    player.hand = [{ id: 'face-up', definitionId: 'cardB1' }, { id: 'face-down', definitionId: 'cardB2' }];
    player.activeAttackIds = ['face-up', 'face-down'];
    player.faceDownAttackIds = ['face-down'];
    core.battlefield.miyama.playerIds = ['0'];
    const results = fateLocationResults(core, 'miyama');
    const snapshot = buildFatePublicLocationSnapshot(core, 'miyama', results);
    const detail = snapshot.participants[0].powerBreakdown!;
    expect(detail.cards + detail.terrain + detail.environment + detail.modifier).toBe(detail.total);
    expect(detail.total).toBe(calculateFatePower(core, '0', player.activeAttackIds));
    expect(detail.total).toBe(results[0].power);
    const state = { core, sys: createInitialSystemState(ids, engineConfig.systems, 'power-breakdown') };
    const entries = formatFateActionLog({ command: { type: 'RESOLVE_LOCATION', playerId: '0', payload: {} }, state,
        events: [{ type: 'LOCATION_RESOLVED', payload: { locationId: 'miyama', results, snapshot }, timestamp: 0 }], afterEventsRound: 0 });
    expect(entries).toEqual([]);
    expect(JSON.stringify(entries)).not.toContain('face-down');
});


it('令咒结果使用真实恢复量、战斗奖励与实际目的地', () => {
    const ids = ['0','1','2'], random = createSeededRandom('spell-log');
    const makeState = () => {
        const state = { core: FateDominationDomain.setup(ids, random), sys: createInitialSystemState(ids, engineConfig.systems, 'spell-log') };
        state.core.phase = 'action'; state.core.currentPlayerId = '0';
        state.core.players['0'].locationId = 'miyama'; state.core.players['0'].commandSpells = 3;
        state.core.battlefield.miyama.playerIds = ['0'];
        return state;
    };
    const state = makeState();
    const player = state.core.players['0'];
    player.mana = 11;
    const result = executePipeline({ domain: FateDominationDomain, systems: engineConfig.systems }, state, { type:'USE_COMMAND_SPELL', playerId:'0', payload:{ effect:'mana' } }, random, ids);
    expect(result.success, String(result.error)).toBe(true);
    const actual = result.state.core.players['0'].mana - player.mana;
    expect(result.state.sys.actionLog.entries.find(entry => entry.kind === 'USE_COMMAND_SPELL')?.segments[0]).toMatchObject({ key:'log.commandSpellMana', params:{ amount:String(actual) } });
    expect(result.state.sys.actionLog.entries.find(entry => entry.kind === 'USE_COMMAND_SPELL')?.segments[0]).toMatchObject({
        interactiveParams: { amount: { breakdown: [
            { label: 'log.commandSpellManaBase', value: 4 },
            { label: 'log.commandSpellManaCap', value: -3 },
        ] } },
    });
    for (const [effect, events, key] of [
        ['battle', [{type:'COMMAND_SPELL_USED',payload:{playerId:'0',effect:'battle'},timestamp:0}], 'log.commandSpellBattle'],
        ['move', [{type:'COMMAND_SPELL_USED',payload:{playerId:'0',effect:'move'},timestamp:0}, {type:'PLAYER_MOVED',payload:{playerId:'0',to:'shinto'},timestamp:0}], 'log.commandSpellMove'],
    ] as const) {
        const logs = formatFateActionLog({ command:{type:'USE_COMMAND_SPELL',playerId:'0',payload:{effect}}, state, events:[...events], afterEventsRound:0 });
        expect(logs[0].segments[0]).toMatchObject({ key });
        if (effect === 'battle') expect(logs[0].segments[0]).toMatchObject({ interactiveParams: { power: { breakdown: [{ value: 2 }] }, reward: { breakdown: [{ value: 2 }] } } });
        if (effect === 'move') expect(logs[0].segments[0]).toMatchObject({params:{location:'log.locations.shinto'}});
    }
});

it('自动抓牌不生成记录，暗置出牌仍保留玩家操作且不暴露卡牌', () => {
    const ids=['0','1','2'], random=createSeededRandom('details');
    const state={ core:FateDominationDomain.setup(ids,random), sys:createInitialSystemState(ids,engineConfig.systems,'details') };
    const command={type:'CONFIRM_ATTACK',playerId:'0',payload:{}};
    const draw={type:'FATE_CARDS_DRAWN',payload:{playerId:'0',drawn:[{id:'hidden-draw',definitionId:'cardB1'}],deck:[],discard:[]},timestamp:0};
    const attack={type:'ATTACKS_CONFIRMED',payload:{playerId:'0',cardIds:['a','b'],faceDownIds:['a','b'],manaSpent:0,power:0},timestamp:0};
    const logs=formatFateActionLog({command,state,events:[draw,attack],afterEventsRound:1});
    expect(logs.some(entry=>entry.kind==='FATE_CARDS_DRAWN')).toBe(false);
    expect(JSON.stringify(logs)).not.toContain('hidden-draw');
    const segments=logs.find(entry=>entry.kind==='ATTACKS_CONFIRMED')!.segments;
    expect(segments).toContainEqual(expect.objectContaining({key:'log.attackHidden',params:{count:'2'}}));
    expect(segments.some(part=>part.type==='i18n' && part.key==='log.attackFaceUp')).toBe(false);
    expect(segments[0]).toMatchObject({key:'log.attackPlayed'});
});

it('调查选择日志不读取王之军势的牌列表', () => {
    const ids = ['0', '1', '2'];
    const state = { core: FateDominationDomain.setup(ids, createSeededRandom('investigation-log')), sys: createInitialSystemState(ids, engineConfig.systems, 'investigation-log') };
    injectSimpleChoiceBlockingInteraction(state, { id: 'investigation', playerId: '0' });
    const entries = formatFateActionLog({ command: createRespondToPromptCommand(state, { playerId: '0', optionId: 'ok' }), state,
        events: [{ type: 'FATE_INVESTIGATION_RESOLVED', payload: { playerId: '0', targetPlayerId: '1', cardId: 'hidden' }, timestamp: 1 }], afterEventsRound: 0 });
    expect(entries[0]?.kind).toBe('FATE_INVESTIGATION_RESOLVED');
    expect(JSON.stringify(entries)).not.toContain('hidden');
    expect(entries[0]?.segments[0]).toMatchObject({ params: { count: '1' }, interactiveParams: { count: { breakdown: [{ value: 1 }] } } });
});

it('主动技能的消耗与抽牌数量并入动作，且不暴露抽到的牌', () => {
    const ids = ['0', '1', '2'];
    const state = { core: FateDominationDomain.setup(ids, createSeededRandom('skill-details')), sys: createInitialSystemState(ids, engineConfig.systems, 'skill-details') };
    const events = [
        { type: 'FATE_ABILITY_USED', payload: { playerId: '0', skillId: 's2:0', manaSpent: 1 }, timestamp: 1 },
        { type: 'FATE_CARDS_DRAWN', payload: { playerId: '0', drawn: [{ id: 'private-card-1' }, { id: 'private-card-2' }] }, timestamp: 1 },
    ];
    const entries = formatFateActionLog({ command: { type: 'PLAY_SKILL', playerId: '0', payload: { skillId: 's2:0' } }, state, events, afterEventsRound: 0 });
    expect(entries).toHaveLength(1);
    expect(entries[0].segments).toEqual(expect.arrayContaining([
        expect.objectContaining({ key: 'log.actionManaCost', params: { amount: '1' } }),
        expect.objectContaining({ key: 'log.actionDrawCount', params: { count: '2' } }),
    ]));
    expect(JSON.stringify(entries)).not.toContain('private-card');
});

it('黑泥日志按无限魔力状态显示实际消耗', () => {
    const ids = ['0', '1', '2'];
    const state = { core: FateDominationDomain.setup(ids, createSeededRandom('black-mud-log')), sys: createInitialSystemState(ids, engineConfig.systems, 'black-mud-log') };
    Object.assign(state.core.players['0'], { masterId: 'm_sakura', corruptedGrailActive: true });
    injectSimpleChoiceBlockingInteraction(state, { id: 'black-mud', playerId: '0' });
    const entries = formatFateActionLog({ command: createRespondToPromptCommand(state, { playerId: '0', optionId: 'ok' }), state,
        events: [{ type: 'FATE_BLACK_MUD_RESOLVED', payload: { playerId: '0', use: true }, timestamp: 1 }], afterEventsRound: 0 });
    expect(entries[0]?.segments[0]).toMatchObject({ params: { cost: '0', score: '2' } });
});
