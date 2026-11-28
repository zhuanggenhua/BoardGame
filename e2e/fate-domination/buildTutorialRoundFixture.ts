import { createInitialSystemState, createSeededRandom, executePipeline } from '../../src/engine';
import { FateDominationDomain } from '../../src/games/fate-domination/domain';
import { engineConfig } from '../../src/games/fate-domination/game';
import { buildFateTutorialPlan, FATE_TUTORIAL_SEED } from '../../src/games/fate-domination/tutorial';

// 仅生成短诊断的前置代表态；后续命令仍由正式游戏服执行。
const ids = ['1', '0', '2'];
const random = createSeededRandom(FATE_TUTORIAL_SEED);
let state = { core: FateDominationDomain.setup(ids, random), sys: createInitialSystemState(ids, engineConfig.systems, FATE_TUTORIAL_SEED) };
for (const command of buildFateTutorialPlan().commands) {
    const result = executePipeline({ domain: FateDominationDomain, systems: engineConfig.systems }, state, command, random, ids);
    if (!result.success) throw new Error(`教程复演失败：${command.type} ${result.error}`);
    if (result.events.some(event => event.type === 'BATTLE_RESOLVED' && (event.payload as { nextRound?: number }).nextRound === 11)) {
        process.stdout.write(JSON.stringify({ state, command }));
        process.exit(0);
    }
    state = result.state;
}
throw new Error('教程复演未找到第十日结算');
