import { describe, expect, it } from 'vitest';
import type { MatchState, RandomFn } from '../../../engine/types';
import { UnmatchedDomain } from '../domain';
import { engineConfig } from '../game';
import type { UnmatchedCommand, UnmatchedCore } from '../domain/core-types';

const random: RandomFn = { random: () => 0.5, d: () => 1, range: min => min, shuffle: array => array };
const state = (core: UnmatchedCore) => ({ core, sys: {} }) as MatchState<UnmatchedCore>;
function apply(core: UnmatchedCore, command: UnmatchedCommand) {
    expect(UnmatchedDomain.validate(state(core), command)).toEqual({ valid: true });
    return UnmatchedDomain.execute(state(core), command, random).reduce(UnmatchedDomain.reduce, core);
}

describe('配置席位权限和控制者', () => {
    it('本地默认就绪，可调整对手英雄并切换 AI', () => {
        let core = UnmatchedDomain.setup(['0', '1'], random, undefined, { mode: 'local' });
        expect(core.seats.every(seat => seat.ready)).toBe(true);
        core = apply(core, { type: 'UNMATCHED_SELECT_HERO', playerId: '0', payload: { hero: 'KingArthurDeck', seatId: '1' } });
        expect(core.seats.map(seat => seat.hero)).toEqual(['AliceDeck', 'KingArthurDeck']);
        core = apply(core, { type: 'UNMATCHED_UPDATE_CONFIG', playerId: '0', payload: { p2Bot: true } });
        expect(core.seatControllers['1'].type).toBe('local-ai');
        core = apply(core, { type: 'UNMATCHED_UPDATE_CONFIG', playerId: '0', payload: { p2Bot: false } });
        expect(core.seatControllers['1'].type).toBe('human');
        core = apply(core, { type: 'UNMATCHED_START_MATCH', playerId: '0', payload: {} });
        expect(core.phase).toBe('playing');
    });
    it('在线人类席位不能替对手选角，机器人席位允许房主选择', () => {
        let core = UnmatchedDomain.setup(['0', '1'], random);
        const command: UnmatchedCommand = { type: 'UNMATCHED_SELECT_HERO', playerId: '0', payload: { hero: 'MedusaDeck', seatId: '1' } };
        expect(UnmatchedDomain.validate(state(core), command).valid).toBe(false);
        core = apply(core, { type: 'UNMATCHED_UPDATE_CONFIG', playerId: '0', payload: { p2Bot: true } });
        core = apply(core, command);
        expect(core.seats[1].ready).toBe(true);
    });
    it('教程的 AI 决策由对应席位提交，普通人机局保持人类视角', () => {
        const tutorial = UnmatchedDomain.setup(['0', '1'], random, undefined, { mode: 'tutorial' });
        const aiTurn = { ...tutorial, activeSeatId: '1' as const };
        const context = { state: state(aiTurn), fallbackPlayerId: '0', localPlayerId: '0', seatControllers: aiTurn.seatControllers };
        expect(engineConfig.resolveLocalRuntimeControlledPlayerId(context)).toBe('1');
        expect(engineConfig.resolveLocalRuntimeControlledPlayerId({ ...context, state: state({ ...aiTurn, tutorial: false }) })).toBe('0');
    });
});
