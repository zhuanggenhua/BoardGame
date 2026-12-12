import { expect, it } from 'vitest';
import { createReplayAdapter } from '../../../engine/adapter';
import { FateDominationDomain } from '../domain';
import { resolveFateMovement } from '../domain/movement';
import { calculateFatePower } from '../domain/power';
import { buildFateAiLegalActions } from '../ai';
import { fateLocationResults } from '../domain/battleAwards';
import { projectFatePlayerView } from '../domain/playerView';
import { createInitialSystemState, createSeededRandom, executePipeline } from '../../../engine';
import { engineConfig } from '../game';

it('宿敌在其行动回合受移动限制，淘汰后雁夜获得战果并崩坏', () => {
    const adapter = createReplayAdapter(FateDominationDomain, 'nemesis');
    let state = adapter.setup(['0', '1', '2']);
    state = adapter.execute(state, { type: 'SELECT_MASTER', playerId: '0', payload: { masterId: 'm_kariya' } }).state;
    expect(state.core.players['0'].nemesisPlayerId).toBe('1');
    state.core.phase = 'action'; state.core.currentPlayerId = '1';
    state.core.players['0'].locationId = 'miyama'; state.core.players['1'].locationId = 'miyama';
    state.core.battlefield.miyama.playerIds = ['0', '1'];
    expect(resolveFateMovement(state.core, '1', 'shinto', 'effect', { allowAnyDestination: true }).valid).toBe(false);
    state.core.currentPlayerId = '2';
    expect(resolveFateMovement(state.core, '1', 'shinto', 'effect', { allowAnyDestination: true }).valid).toBe(true);
    const before = state.core.players['0'].victoryPoints;
    const prevented = FateDominationDomain.reduce(state.core, { type: 'FATE_ELIMINATION_PREVENTED', payload: { playerId: '1', reason: 'first-elimination-protection', penalty: 'lose-all-mana' }, timestamp: 1 });
    expect(prevented.players['0'].collapseActive).not.toBe(true);
    const result = FateDominationDomain.reduce(state.core, { type: 'FATE_PLAYER_ELIMINATED', payload: { playerId: '1', reason: 'game-effect' }, timestamp: 1 });
    expect(result.players['0']).toMatchObject({ victoryPoints: before + 4, collapseActive: true });
});

it('雁夜与宿敌交战时自身威力减二，获胜才取得额外战果', () => {
    const adapter = createReplayAdapter(FateDominationDomain, 'nemesis-score');
    let state = adapter.setup(['0', '1', '2']);
    state = adapter.execute(state, { type: 'SELECT_MASTER', playerId: '0', payload: { masterId: 'm_kariya' } }).state;
    state.core.players['0'].locationId = 'miyama'; state.core.players['1'].locationId = 'miyama';
    state.core.battlefield.miyama.playerIds = ['0', '1'];
    const power = calculateFatePower(state.core, '0', []);
    state.core.players['0'].nemesisPlayerId = '2';
    expect(calculateFatePower(state.core, '0', []) - power).toBe(2);
    state.core.players['0'].nemesisPlayerId = '1';
    const results = fateLocationResults(state.core, 'miyama', id => id === '0' ? 5 : 3);
    expect(results.find(result => result.playerId === '0')?.nemesisVictoryPoints).toBe(3);
    const tied = fateLocationResults(state.core, 'miyama', () => 5);
    expect(tied.find(result => result.playerId === '0')?.nemesisVictoryPoints).toBe(0);
});

it('崩坏抽中的攻击必须占常规名额，AI 也能提交合法选择', () => {
    const adapter = createReplayAdapter(FateDominationDomain, 'collapse');
    const state = adapter.setup(['0', '1']);
    const player = state.core.players['0'];
    player.masterId = 'm_kariya'; player.collapseActive = true;
    player.hand = player.deck.slice(0, 3); player.skills = [];
    state.core.phase = 'preparation'; state.core.round = 2; state.core.currentPlayerId = '0';
    const prepared = adapter.execute(state, { type: 'ADVANCE_PHASE', playerId: '0', payload: {} }).state;
    const revealed = prepared.core.players['0'].collapseDraw;
    expect(revealed?.attack).toBe(true);
    expect(projectFatePlayerView(prepared.core, '1').players['0'].collapseDraw?.name).toBe(revealed?.name);
    prepared.core.phase = 'action'; prepared.core.currentPlayerId = '0';
    prepared.core.players['0'].locationId = 'workshop';
    const ids = prepared.core.players['0'].hand.map(card => card.id);
    const without = ids.filter(id => id !== revealed!.id).slice(0, 2);
    const rejected = FateDominationDomain.validate(prepared, { type: 'CONFIRM_ATTACK', playerId: '0', payload: { cardIds: without, faceDownIds: without, round: 2 } });
    expect(rejected.valid).toBe(false);
    const actions = buildFateAiLegalActions({ state: prepared, playerId: '0' });
    expect(actions.some(action => action.commands[0].type === 'CONFIRM_ATTACK' && (action.commands[0].payload as { cardIds: string[] }).cardIds.includes(revealed!.id))).toBe(true);
    const withCard = [revealed!.id, ids.find(id => id !== revealed!.id)!];
    const beforePower = calculateFatePower(prepared.core, '0', withCard);
    prepared.core.players['0'].collapseDraw = undefined;
    expect(beforePower - calculateFatePower(prepared.core, '0', withCard)).toBe(3);
});

it('崩坏攻击暗置后不向他人暴露暗牌实例，也不计算额外威力', () => {
    const core = createReplayAdapter(FateDominationDomain, 'collapse-private').setup(['0', '1']).core;
    const player = core.players['0'];
    player.masterId = 'm_kariya'; player.locationId = 'workshop';
    player.hand = player.deck.slice(0, 2);
    const card = player.hand[0];
    player.collapseActive = true;
    player.collapseDraw = { id: card.id, name: '公开牌', assetPath: 'test', attack: true };
    player.activeAttackIds = [card.id]; player.faceDownAttackIds = [card.id];
    const withCollapse = calculateFatePower(core, '0', player.activeAttackIds);
    const otherView = projectFatePlayerView(core, '1').players['0'];
    expect(otherView.collapseDraw?.id).not.toBe(card.id);
    expect(otherView.publicView?.playedCards[0].definitionId).toBe('hidden');
    player.collapseDraw = undefined;
    expect(calculateFatePower(core, '0', player.activeAttackIds)).toBe(withCollapse);
});

it('回合末实际淘汰宿敌时记录四点战果与崩坏', () => {
    const ids = ['0', '1', '2', '3', '4'];
    const random = createSeededRandom('kariya-elimination-log');
    const state = { core: FateDominationDomain.setup(ids, random), sys: createInitialSystemState(ids, engineConfig.systems, 'kariya-elimination-log') };
    state.core.round = 8; state.core.phase = 'battle'; state.core.currentPlayerId = '4';
    state.core.turnOrder = ['4', '0', '1', '2', '3'];
    state.core.battleResolution = { frameId: 'end', round: 8, locationIds: ['miyama', 'shinto', 'recon'], resolvedLocationIds: ['miyama', 'shinto', 'recon'], step: 'awards' };
    Object.assign(state.core.players['0'], { masterId: 'm_kariya', nemesisPlayerId: '1', victoryPoints: 10 });
    Object.assign(state.core.players['1'], { masterId: 'm_waver', victoryPoints: 0 });
    for (const id of ['2', '3', '4']) state.core.players[id].victoryPoints = 10;
    const result = executePipeline({ domain: FateDominationDomain, systems: engineConfig.systems }, state,
        { type: 'ADVANCE_PHASE', playerId: '4', payload: {} }, random, ids);
    expect(result.success, String(result.error)).toBe(true);
    expect(result.state.core.players['0']).toMatchObject({ victoryPoints: 14, collapseActive: true });
    expect(result.state.sys.actionLog.entries.some(entry => entry.actorId === '0' && entry.segments.some(segment => segment.type === 'i18n' && segment.key === 'log.collapseActivated'))).toBe(false);
});
