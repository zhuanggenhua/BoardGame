import { resolveNextLocalAiAction } from '../../../engine/ai';
import { createInitialSystemState } from '../../../engine/pipeline';
import { engineConfig } from '../game';
import { describe, expect, it } from 'vitest';
import type { MatchState, RandomFn } from '../../../engine/types';
import { UnmatchedDomain } from '../domain';
import { projectMatch, replay } from '../domain/replay';
import { buildUnmatchedAiLegalActions } from '../ai';
import { unmatchedPrivacySystem } from '../domain/privacySystem';
import { loadGameData } from '../data/gameDataLoader';
import { advanceMatch, createMatch } from '../domain/engine/engine/match.mjs';
import type { UnmatchedCommand, UnmatchedCore } from '../domain/core-types';

const random: RandomFn = { random: () => 0.5, d: () => 1, range: min => min, shuffle: array => array };
const state = (core: UnmatchedCore) => ({ core, sys: {} }) as MatchState<UnmatchedCore>;
function apply(core: UnmatchedCore, command: UnmatchedCommand): UnmatchedCore {
    expect(UnmatchedDomain.validate(state(core), command)).toEqual({ valid: true });
    const before = JSON.stringify(core);
    const events = UnmatchedDomain.execute(state(core), command, random);
    expect(JSON.stringify(core)).toBe(before);
    return events.reduce(UnmatchedDomain.reduce, core);
}

describe('Unmatched 领域合同', () => {
    it('真人优先，预置英雄不算真人已选，确认后 AI 只能选其他英雄', async () => {
        const core = UnmatchedDomain.setup(['0', '1'], random);
        const sys = createInitialSystemState(['0','1'], []);
        const decide = (current: UnmatchedCore) => resolveNextLocalAiAction({
            engineConfig, state: { core: current, sys }, matchId: 'unmatched-pick',
            seatControllers: { '0': { type: 'human' }, '1': { type: 'local-ai' } },
        });
        expect(await decide(core)).toBeNull();
        const hero = core.seats[1].hero;
        const selected = apply(core, { type: 'UNMATCHED_SELECT_HERO', playerId: '0', payload: { hero }, timestamp: 1 });
        const result = await decide(selected);
        expect(result?.action.kind).toBe('UNMATCHED_SELECT_HERO');
        expect(result?.action.commands[0].payload).not.toEqual({ hero });
    });

    it('普通局先配置，教程按源教程进入 Sarpedon', () => {
        expect(UnmatchedDomain.setup(['0', '1'], random).phase).toBe('configure');
        const tutorial = UnmatchedDomain.setup(['0', '1'], random, undefined, { mode: 'tutorial' });
        expect(tutorial).toMatchObject({ phase: 'playing', boardId: 'Sarpedon', tutorial: true });
        expect((tutorial.views['0'] as any).pendingSelection.type).toBe('TutorialMessage');
        expect(JSON.stringify(UnmatchedDomain.playerView!(tutorial, '0'))).not.toContain('nextHumanCard');
    });

    it('配置阶段校验房主、英雄和设置，再由房主开局', () => {
        let core = UnmatchedDomain.setup(['0', '1'], random);
        expect(UnmatchedDomain.validate(state(core), { type: 'UNMATCHED_UPDATE_CONFIG', playerId: '1', payload: { boardId: 'Sarpedon' } }).valid).toBe(false);
        expect(UnmatchedDomain.validate(state(core), { type: 'UNMATCHED_SELECT_HERO', playerId: '0', payload: { hero: 'missing' } }).valid).toBe(false);
        expect(UnmatchedDomain.validate(state(core), { type: 'UNMATCHED_UPDATE_CONFIG', playerId: '0', payload: { challengeId: 'missing' } }).valid).toBe(false);
        core = apply(core, { type: 'UNMATCHED_SELECT_HERO', playerId: '0', payload: { hero: 'AliceDeck' } });
        expect(UnmatchedDomain.validate(state(core), { type: 'UNMATCHED_SELECT_HERO', playerId: '1', payload: { hero: 'AliceDeck' } }).valid).toBe(false);
        core = apply(core, { type: 'UNMATCHED_SELECT_HERO', playerId: '1', payload: { hero: 'MedusaDeck' } });
        core = apply(core, { type: 'UNMATCHED_START_MATCH', playerId: '0', payload: {} });
        expect(core.phase).toBe('playing');
    });

    it('按种子与命令确定性重放，并保持 JSON 无损', () => {
        let core = UnmatchedDomain.setup(['0', '1'], random, { quickStart: true });
        const pending = (core.views['0'] as any).pendingSelection;
        const cmd = { type: 'UNMATCHED_SUBMIT_CHOICE', playerId: '0', payload: { choice: { spaceId: pending.options[0].spaceId } } } as const;
        expect(UnmatchedDomain.validate(state(core), { ...cmd, playerId: '1' }).valid).toBe(false);
        core = apply(core, cmd);
        expect(JSON.parse(JSON.stringify(core))).toEqual(core);
        expect(replay(core)).toEqual(replay(JSON.parse(JSON.stringify(core))));
    });

    it('视图不暴露对手手牌、随机种子和命令历史', () => {
        const core = UnmatchedDomain.setup(['0', '1'], random, { quickStart: true });
        const own = UnmatchedDomain.playerView!(core, '0');
        const spectator = UnmatchedDomain.spectatorView!(core);
        expect(Object.keys(own.views!)).toEqual(['0']);
        expect(Object.keys(spectator.views!)).toEqual(['spectator']);
        expect(own.seed).toBe(0);
        expect(own.commandHistory).toEqual([]);
        expect((own.views!['0'] as any).players.find((p: any) => p.id === 'P2').hand).toEqual([]);
        expect((spectator.views!.spectator as any).players.every((p: any) => p.hand.length === 0)).toBe(true);
    });

    it('教程检查点和撤回快照不会绕过系统视角泄露完整状态', () => {
        const core = UnmatchedDomain.setup(['0', '1'], random, undefined, { mode: 'tutorial' });
        const fake = { core, sys: { tutorial: { checkpoints: [{ state: { core } }] }, undo: { snapshots: [{ core }], maxSnapshots: 10 } } } as unknown as MatchState<UnmatchedCore>;
        const projected = unmatchedPrivacySystem.playerView!(fake, '0');
        expect(projected.tutorial?.checkpoints).toEqual([]);
        expect(projected.undo?.snapshots).toEqual([]);
        expect((projected.undo as any).snapshotCount).toBe(1);
        expect(JSON.stringify(projected)).not.toContain('commandHistory');
    });

    it('未揭示的战斗牌不出现在防守者与观众视角，也不出现在日志或待选项', () => {
        const match = createMatch({ gameData: loadGameData(), boardId: 'Marmoreal', seed: 5, autoPlaceFighters: true,
            players: [{ id: 'P1', deckId: 'AliceDeck' }, { id: 'P2', deckId: 'MedusaDeck' }] });
        advanceMatch(match);
        const attacker = [...match.entitiesById.values()].find((e: any) => e.ownerId === 'P1' && e.entityName === 'Hero');
        const defender = [...match.entitiesById.values()].find((e: any) => e.ownerId === 'P2' && e.entityName === 'Hero');
        const card = match.entitiesById.get((match.playersById.get('P1').children.find((e: any) => e.entityName === 'Hand').children[0]).id);
        match.currentCombat = { attacker, defender, attackerId: attacker.id, defenderId: defender.id, attackingPlayerId: 'P1', defendingPlayerId: 'P2', attackCardId: card.id, attackCard: card, defenseCardId: null, defenseCard: null };
        match.phase = 'CombatPreDefense';
        match.pendingSelection = { type: 'ChooseDefense', playerId: 'P2', attackCardId: card.id, options: [] };
        match.logs.push({ key: 'log.combat.attack', cardId: card.id });
        for (const viewer of ['P2', null] as const) {
            const serialized = JSON.stringify(projectMatch(match, viewer));
            expect(serialized).not.toContain(card.id);
            expect(serialized).not.toContain(card.cardId);
        }
    });

    it('AI 生成的当前动作可通过验证，认输产生胜者', () => {
        let core = UnmatchedDomain.setup(['0', '1'], random, { quickStart: true });
        const ai = buildUnmatchedAiLegalActions({ playerId: '0', state: state(core) });
        expect(ai.length).toBeGreaterThan(0);
        const command = { ...ai[0].commands[0], playerId: '0' } as UnmatchedCommand;
        core = apply(core, command);
        core = apply(core, { type: 'UNMATCHED_RESIGN', playerId: '1', payload: {} });
        expect(UnmatchedDomain.isGameOver!(core)).toEqual({ winner: '0' });
    });

    it('教程进入 AI 回合后，AI 根据自己快照内的引导选择连续提交合法动作', () => {
        let core = UnmatchedDomain.setup(['0', '1'], random, undefined, { mode: 'tutorial' });
        let aiActions = 0;
        for (let i = 0; i < 90 && aiActions < 2; i++) {
            const seat = core.activeSeatId!;
            const visible = { ...core, ...UnmatchedDomain.playerView!(core, seat) };
            const actions = buildUnmatchedAiLegalActions({ playerId: seat, state: state(visible) });
            expect(actions.length).toBeGreaterThan(0);
            const command = { ...actions[0].commands[0], playerId: seat } as UnmatchedCommand;
            core = apply(core, command);
            if (seat === '1') aiActions++;
        }
        expect(aiActions).toBe(2);
    });

    it('普通对局中的 AI 可连续根据最新视角推进多个决策', () => {
        let core = UnmatchedDomain.setup(['0', '1'], random, { quickStart: true });
        for (let i = 0; i < 35 && core.phase === 'playing'; i++) {
            const seat = core.activeSeatId!;
            const visible = { ...core, ...UnmatchedDomain.playerView!(core, seat) };
            const actions = buildUnmatchedAiLegalActions({ playerId: seat, state: state(visible) });
            expect(actions.length).toBeGreaterThan(0);
            core = apply(core, { ...actions[0].commands[0], playerId: seat } as UnmatchedCommand);
        }
        expect(core.turn).toBeGreaterThan(1);
    });

    it('setup 支持独立主页传入的战场、双端英雄、挑战与快速开局参数', () => {
        const custom = UnmatchedDomain.setup(['0', '1'], random, {
            boardId: 'Sarpedon',
            decks: ['SinbadDeck', 'BeowulfDeck'],
            p2Bot: true,
            quickStart: true,
        });
        expect(custom.phase).toBe('playing');
        expect(custom.boardId).toBe('Sarpedon');
        expect(custom.seats[0].hero).toBe('SinbadDeck');
        expect(custom.seats[1].hero).toBe('BeowulfDeck');
        expect(custom.seats[1].isBot).toBe(true);

        const challenge = UnmatchedDomain.setup(['0', '1'], random, {
            challengeId: 'endlessvoyage',
            difficulty: 'normal',
            quickStart: true,
        });
        expect(challenge.phase).toBe('playing');
        expect(challenge.challengeId).toBe('endlessvoyage');
        expect(challenge.seats[1].isBot).toBe(true);
    });
});
