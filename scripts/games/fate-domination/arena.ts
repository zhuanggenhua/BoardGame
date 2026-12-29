/** 对手可以统一指定一档，也可依座次填满。例如 expert hard,normal,easy 10 fate-mixed 4。 */
import { argv } from 'node:process';
import { createInitialSystemState, createSeededRandom, executePipeline } from '../../../src/engine';
import { resolveCurrentDecisionPlayerId } from '../../../src/engine/sessionContext';
import { applyPlayerViewToState, buildAiDecisionContext, isAiDifficultyLevel, resolveAiActionDecision, resolveLocalAiPolicy } from '../../../src/engine/ai';
import type { AiDifficultyLevel } from '../../../src/engine/ai';
import { engineConfig } from '../../../src/games/fate-domination/game';
import manifest from '../../../src/games/fate-domination/manifest';
import { fateDominationAiRuntime } from '../../../src/games/fate-domination/ai';
import { FateDominationDomain, type FateDominationCommand } from '../../../src/games/fate-domination/domain';

const [challenger = 'expert', opponent = 'normal', groups = '3', prefix = 'fate-arena', size = '3'] = argv.slice(2);
const rounds = Number(groups);
const players = Number(size);
if (!manifest.playerOptions?.includes(players)) {
    throw new Error('人数须为 3–7。');
}
const ids = Array.from({ length: players }, (_, i) => String(i));
const stepLimit = 200 * players;
const rivals = opponent.split(',');
if (!isAiDifficultyLevel(challenger) || !rivals.every(isAiDifficultyLevel) || (rivals.length !== 1 && rivals.length !== players - 1)
    || !Number.isInteger(rounds) || rounds < 1 || rounds > 100) {
    throw new Error('输入挑战档、对手档或逐席对手列表、1–100 组种子，每组轮换所有座位。');
}
const lineup: AiDifficultyLevel[] = [challenger, ...ids.slice(1).map((_, i) => rivals[i % rivals.length])];
const winsByLevel = Object.fromEntries(lineup.map(level => [level, 0]));
const times: number[] = [];
let wins = 0, noWinner = 0, finalists = 0, maxSteps = 0, games = 0, truncated = 0, plans = 0;
function play(seed: string, seat: string) {
    const seatControllers = Object.fromEntries(ids.map((id, i) => [id, {
        type: 'local-ai' as const, difficulty: lineup[(i + players - Number(seat)) % players],
    }]));
    const rng = createSeededRandom(seed);
    const core = FateDominationDomain.setup(ids, rng, { enableAi: true, seatControllers });
    let state = { core, sys: createInitialSystemState(ids, engineConfig.systems, seed) };
    for (let step = 0; step < stepLimit; step++) {
        if (state.sys.gameover && state.core.gameResult) {
            if (state.core.round !== 11 || state.core.phase !== 'complete') throw new Error(`${seed} 席${seat} 末日未结算`);
            const { winner } = state.core.gameResult;
            if (winner != null) winsByLevel[seatControllers[winner].difficulty]++;
            if (!state.core.players[seat].eliminated) finalists++;
            maxSteps = Math.max(maxSteps, step);
            return state.core.gameResult;
        }
        const playerId = resolveCurrentDecisionPlayerId({ state,
            resolveCurrentDecisionPlayerId: fateDominationAiRuntime.resolveCurrentDecisionPlayerId });
        if (playerId == null) throw new Error(`${seed} 席${seat} 第${step}步缺少决策者`);
        const seatController = seatControllers[playerId];
        const start = performance.now();
        const context = buildAiDecisionContext({ gameId: engineConfig.gameId, matchId: seed, playerId,
            visibleState: applyPlayerViewToState(engineConfig, state, playerId),
            rulesVersion: null, decisionBudgetMs: 250, source: 'local', seatController });
        const decision = resolveLocalAiPolicy(fateDominationAiRuntime, seatController)!.decide(context);
        if (decision instanceof Promise) throw new Error('评测仅支持同步本地策略');
        const action = resolveAiActionDecision(context, decision);
        if (!action) throw new Error(`${seed} 席${seat} 第${step}步 ${playerId} ${state.core.phase} 无合法决策`);
        if (playerId === seat && context.legalActions.length > 1) {
            times.push(performance.now() - start);
            if (decision?.providerMetadata?.truncated) truncated++;
            if (Array.isArray(decision?.providerMetadata?.path) && decision.providerMetadata.path.length > 1) plans++;
        }
        for (const command of action.commands) {
            const result = executePipeline({ domain: FateDominationDomain, systems: engineConfig.systems }, state,
                { ...command, playerId } as FateDominationCommand, rng, ids);
            if (!result.success) throw new Error(`${seed} 席${seat} 第${step}步 ${playerId} ${command.type} 被拒绝 ${result.error}`);
            state = result.state;
        }
    }
    throw new Error(`${seed} 席${seat} 超过 ${stepLimit} 步仍未完成`);
}
for (let n = 0; n < rounds; n++) {
    const seed = `${prefix}-${n}`;
    const winners = ids.map(seat => {
        const { winner } = play(seed, seat);
        games++;
        if (winner === seat) wins++;
        if (winner == null) noWinner++;
        return winner ?? '-';
    });
    console.log(seed, winners.join(' '), wins, '/', games);
}
times.sort((a,b) => a - b);
console.log(JSON.stringify({ challenger, opponent, players, prefix, games, wins, winsByLevel, noWinner, finalists, maxSteps, decisions: times.length, plans, truncated,
    p95Ms: times[Math.floor(times.length * .95)], maxMs: times.at(-1) }));
