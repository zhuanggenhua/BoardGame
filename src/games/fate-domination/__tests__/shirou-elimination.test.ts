import { expect, it } from 'vitest';
import { createInitialSystemState, createSeededRandom, executePipeline } from '../../../engine';
import { FateDominationDomain } from '../domain';
import { engineConfig } from '../game';

it.each([0, 9])('士郎零令咒且有 %i 魔力时仍可首次免淘汰，并记录代价', mana => {
    const ids = ['0', '1', '2', '3', '4'];
    const random = createSeededRandom('shirou-elimination-boundary');
    const state = { core: FateDominationDomain.setup(ids, random), sys: createInitialSystemState(ids, engineConfig.systems, 'shirou-elimination') };
    state.core.round = 8;
    state.core.phase = 'battle';
    state.core.battleResolution = { frameId: 'end', round: 8, locationIds: ['miyama', 'shinto', 'recon'], resolvedLocationIds: ['miyama', 'shinto', 'recon'], step: 'awards' };
    const shirou = state.core.players['0'];
    shirou.masterId = 'm_shirou_emiya';
    shirou.mana = mana;
    shirou.commandSpells = 0;
    for (const id of ids) state.core.players[id].victoryPoints = id === '0' ? 0 : 10;
    state.core.turnOrder = ['4', '0', '1', '2', '3'];
    state.core.currentPlayerId = '4';
    const result = executePipeline({ domain: FateDominationDomain, systems: engineConfig.systems }, state,
        { type: 'ADVANCE_PHASE', playerId: '4', payload: {} }, random, ids);
    expect(result.success, String(result.error)).toBe(true);
    expect(result.state.core.players['0']).toMatchObject({ eliminated: false, eliminationProtectionUsed: true, commandSpells: 0 });
    expect(result.state.core.players['0'].mana).toBe(result.state.core.situation.printedMana);
    expect(result.state.sys.actionLog.entries.some(entry => entry.actorId === '0' && entry.kind === 'FATE_ELIMINATION_PREVENTED'
        && entry.segments.some(segment => segment.type === 'i18n' && segment.key === 'log.eliminationPreventedMana'
            && segment.params?.amount === String(mana)))).toBe(true);
});

it.each([0, 5])('效果导致淘汰时士郎零令咒、%i 魔力也可首次继续游戏', mana => {
    const ids = ['0', '1'];
    const random = createSeededRandom('shirou-effect-elimination');
    let state = { core: FateDominationDomain.setup(ids, random), sys: createInitialSystemState(ids, engineConfig.systems, 'shirou-effect-elimination') };
    Object.assign(state.core.players['0'], { masterId: 'm_shirou_emiya', mana, commandSpells: 0 });
    const event = { type: 'FATE_ELIMINATION_REQUESTED' as const, payload: { playerId: '0', reason: 'game-effect' as const }, timestamp: 1 };
    const timing = { id: 'elimination', position: 'prevent' as const, factKind: 'gameover' as const };
    const first = FateDominationDomain.commitEvent!({ state, event, timing });
    expect(first?.type).toBe('FATE_ELIMINATION_PREVENTED');
    state = { ...state, core: FateDominationDomain.reduce(state.core, first!) };
    expect(state.core.players['0']).toMatchObject({ mana: 0, commandSpells: 0, eliminated: false, eliminationProtectionUsed: true });
    const second = FateDominationDomain.commitEvent!({ state, event, timing });
    expect(second?.type).toBe('FATE_PLAYER_ELIMINATED');
});
