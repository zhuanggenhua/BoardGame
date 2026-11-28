import { createInitialSystemState, createSeededRandom, executePipeline } from '../../src/engine';
import { FateDominationDomain } from '../../src/games/fate-domination/domain';
import { engineConfig } from '../../src/games/fate-domination/game';
import { buildFateTutorialPlan, FATE_TUTORIAL_SEED } from '../../src/games/fate-domination/tutorial';

// 教程提示布局诊断的前置状态；不得作为自然教程链。
const ids = ['1', '0', '2'];
const random = createSeededRandom(FATE_TUTORIAL_SEED);
let state = { core: FateDominationDomain.setup(ids, random), sys: createInitialSystemState(ids, engineConfig.systems, FATE_TUTORIAL_SEED) };
const plan = buildFateTutorialPlan();
for (const command of plan.commands) {
    const result = executePipeline({ domain: FateDominationDomain, systems: engineConfig.systems }, state, command, random, ids);
    if (!result.success) throw new Error(`教程复演失败：${command.type} ${result.error}`);
    state = result.state;
    if (result.events.some(event => event.type === 'BATTLE_RESOLVED' && (event.payload as { nextRound?: number }).nextRound === 11)) {
        const stepIndex = plan.steps.findIndex(step => step.id === 'elimination-observe');
        if (stepIndex < 0) throw new Error('教程缺少淘汰说明');
        process.stdout.write(JSON.stringify({ core: state.core, step: plan.steps[stepIndex], stepIndex }));
        process.exit(0);
    }
}
throw new Error('教程复演未找到第十日结算');
