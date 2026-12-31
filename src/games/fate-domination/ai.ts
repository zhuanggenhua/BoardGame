import { buildDeterministicAiNoise, chooseAiSequence, resolveAiDifficultyProfile } from '../../engine/ai';
import type { AiDecisionContext, AiLegalAction, AiSearchStep, GameAiRuntime } from '../../engine/ai';
import { createSeededRandom } from '../../engine/pipeline';
import type { MatchState } from '../../engine/types';
import { FateDominationDomain, type FateDominationCommand, type FateDominationCore } from './domain';
import { resolveFatePlayerAbility } from './domain/abilityRegistry';
import { fateArtOfDeathResult, isFateArtOfDeathChoice } from './domain/artOfDeathChoice';
import { fateRidingCandidates, isFateRidingChoice } from './domain/ridingChoice';
import { FATE_ARMY_COUNT, isFateArmyChoice } from './domain/armyChoice';
import { applyFateAiPreview, previewFateArmy, previewFateBattleBuffs, previewFateRiding, projectFateAiActionOutcome, scoreFateAction } from './aiEvaluation';
import { buildFateAiLegalActions, subsets } from './aiLegalActions';
import { fateForecasts } from './aiForecast';
import { legalMoveTargets } from './domain/movement';
import { FATE_MIN_MANA_TO_PLAY_SKILL_ATTACK, fateAttackManaCost } from './domain/attackSelection';
import { visibleFatePower } from './domain/playerView';

export { buildFateAiLegalActions, projectFateAiActionOutcome };

type State = MatchState<FateDominationCore>;

/** 只决定先验哪条路线。侦察优先低费用，末日筹资后先验高战力，最终仍按正式结算评分。 */
function priorityPlay(core: FateDominationCore, id: string, actions: readonly AiLegalAction[]) {
    const actor = core.players[id];
    const recon = actor.locationId === 'recon';
    if (!recon && actor.mana < FATE_MIN_MANA_TO_PLAY_SKILL_ATTACK) {
        const refill = actions.find(({ commands: [cmd] }) => cmd.type === 'USE_COMMAND_SPELL'
            && (cmd.payload as { effect: string }).effect === 'mana');
        if (refill) return refill.actionId;
    }
    let best: string | undefined;
    let highest = -Infinity;
    let compared = 0;
    for (const action of actions) {
        const command = action.commands[0] as FateDominationCommand;
        if (command.type !== 'CONFIRM_ATTACK') continue;
        // 无限剑制等大手牌已按张数和潜力交错排序，优先探查只扫描前段，完整候选仍交给宽搜。
        if (++compared > 32) break;
        const { cardIds = [], faceDownIds = [] } = command.payload;
        const value = recon
            ? -cardIds.reduce((sum, card) => sum + (fateAttackManaCost(actor, card, faceDownIds.includes(card), core.round) ?? 0), 0)
            : visibleFatePower(core, id, id, cardIds.filter(card => !faceDownIds.includes(card)));
        if (value > highest) { highest = value; best = action.actionId; }
        if (recon && value === 0) break;
    }
    return best;
}

function canPreviewCommand(core: FateDominationCore, command: FateDominationCommand) {
    if (command.type === 'PLAY_SKILL') {
        const ability = resolveFatePlayerAbility(core, command.playerId, command.payload.skillId);
        return ability?.effects.every(effect => [
            'riding', 'create-temporary-attacks', 'gilles-water', 'movement', 'power-transform', 'battle-win-reward', 'post-battle-score-per-opponent',
            'pre-battle-defeat-without-special', 'direct-defeat-sole-opponent', 'sasaki-first-strike', 'art-of-death', 'rule-breaker',
        ].includes(effect.type));
    }
    return ['CONFIRM_ATTACK', 'MOVE_PLAYER', 'USE_COMMAND_SPELL', 'DEPLOY_MASTER'].includes(command.type);
}

export function chooseFateAiAction(context: AiDecisionContext) {
    const difficulty = context.difficulty ?? resolveAiDifficultyProfile(undefined);
    const state = context.visibleState as State;
    const { core } = state;
    const { playerId } = context;
    const advanced = difficulty.level === 'hard' || difficulty.level === 'expert';
    const expert = difficulty.level === 'expert';
    const actor = core.players[playerId];
    const attackRequired = !context.legalActions.some(candidate => candidate.kind === 'pass_action');
    if (!advanced) {
        // 普通的专项预演也要能逐步重演。与简单共用固定候选上限，差异由评分决定。
        return chooseAiSequence(context, {
            root: core, maxRoots: 256,
            score(action) {
                const score = scoreFateAction(context, action, attackRequired);
                const noise = difficulty.level === 'easy' && score > 0
                    ? buildDeterministicAiNoise(context, action) * Math.min(difficulty.randomness, score * .4) : 0;
                return score + noise;
            },
        });
    }
    const mandatorySeal = actor.masterId === 'm_rin' && core.round === 1 && !actor.rinFirstRoundSealUsed;
    let forecasts: ReturnType<typeof fateForecasts> | undefined;
    let initial: number[] | undefined;
    const position = (after: FateDominationCore) => {
        forecasts ??= fateForecasts(core, playerId, Math.max(1, difficulty.beliefSampleCount), difficulty.evaluatorProfile === 'expert');
        const ready = after.phase === 'action' && after.players[playerId].normalAttackPlayed;
        return forecasts(ready ? previewFateBattleBuffs(state, after, playerId, expert) : after);
    };
    function assess(after: FateDominationCore, expand: boolean, priority = 0): AiSearchStep<FateDominationCore> {
        initial ??= position(core);
        const start = initial;
        const scores = position(after).map((value, i) => value - start[i]);
        return { score: scores[0], sample: i => scores[i], priority, next: expand ? after : undefined };
    }
    // 需要自己回应的技能用同一局势评价比较所有合法选项，跨样本固定选项。
    function bestChoice(outcomes: (FateDominationCore | undefined)[]) {
        let best: AiSearchStep<FateDominationCore> | null = null;
        let bestSum = -Infinity;
        for (const outcome of outcomes) {
            if (!outcome) continue;
            const step = assess(outcome, false);
            let sum = 0;
            for (let i = 0; i < difficulty.beliefSampleCount; i++) sum += step.sample!(i, difficulty.beliefSampleCount);
            if (sum > bestSum) { best = step; bestSum = sum; }
        }
        return best;
    }
    function project(current: FateDominationCore, action: AiLegalAction): AiSearchStep<FateDominationCore> | null {
        const command = { ...action.commands[0], playerId } as FateDominationCommand;
        const root = current === core;
        const player = current.players[playerId];
        const funding = command.type === 'USE_COMMAND_SPELL' && command.payload.effect === 'mana';
        const choice = state.sys.interaction.current;
        if (isFateArtOfDeathChoice(choice) && action.kind === 'art-of-death-choice') {
            const { optionId } = action.commands[0].payload as { optionId: 'score' | 'mana' };
            return assess(FateDominationDomain.reduce(core, fateArtOfDeathResult(core, choice.data.artContext, optionId, 0)), false);
        }
        if (isFateRidingChoice(choice) && action.kind === 'riding-confirm') {
            const { optionIds } = action.commands[0].payload as { optionIds: string[] };
            const after = previewFateRiding(core, playerId, choice.data.fateContext.skillId, optionIds);
            return after ? assess(after, false) : null;
        }
        if (isFateArmyChoice(choice) && action.kind === 'army-choice') {
            const { skillId, generation } = choice.data.fateContext;
            const { optionId } = action.commands[0].payload as { optionId: string };
            return assess(previewFateArmy(core, playerId, skillId, Number(optionId), generation), false);
        }
        if (mandatorySeal || !canPreviewCommand(current, command)) {
            if (!root) return null;
            return { score: scoreFateAction(context, action, attackRequired) };
        }
        const snapshot = { ...state, core: current };
        const events = FateDominationDomain.execute(snapshot, command, createSeededRandom('fate-ai-visible-preview'));
        if (!events.length) return null;
        for (const event of events) {
            if (event.type === 'FATE_ART_OF_DEATH_REQUESTED') {
                return bestChoice((['score', 'mana'] as const).map(option => FateDominationDomain.reduce(current,
                    fateArtOfDeathResult(current, event.payload, option, 0))));
            }
            if (event.type === 'FATE_RIDING_CHOICE_REQUESTED') {
                const ids = fateRidingCandidates(current, playerId).map(card => card.id);
                return bestChoice(subsets(ids, 3).map(cards => previewFateRiding(current, playerId, event.payload.skillId, cards)));
            }
            if (event.type === 'FATE_ARMY_CHOICE_REQUESTED') {
                const { skillId, generation } = event.payload;
                return bestChoice(Array.from({ length: FATE_ARMY_COUNT + 1 },
                    (_, n) => previewFateArmy(current, playerId, skillId, n, generation)));
            }
        }
        const after = applyFateAiPreview(current, events, playerId);
        const next = after.players[playerId];
        if (expert && command.type === 'DEPLOY_MASTER' && next.locationId === 'workshop') {
            // 工房补魔后可以转场。在同一条路线下比较样本均值，实际进入行动阶段还要重新校验。
            const action = { ...after, phase: 'action' as const };
            const projected = legalMoveTargets(action, next).map(locationId => {
                const move = { type: 'MOVE_PLAYER' as const, playerId, payload: { locationId } };
                const steps = FateDominationDomain.execute({ ...state, core: action }, move, createSeededRandom('fate-ai-visible-preview'));
                return applyFateAiPreview(after, steps, playerId);
            });
            return bestChoice([after, ...projected]);
        }
        if (funding && next.mana <= player.mana) return null;
        const setup = !next.normalAttackPlayed && (funding || next.locationId !== player.locationId
            || command.type === 'USE_COMMAND_SPELL');
        const expand = after.phase === 'action' && (setup || next.normalAttackPlayed)
            && !events.some(event => event.type.endsWith('_REQUESTED'));
        // 为尚未产生战果的移动和筹资保留展开机会，优先级不计入路线总分。
        const combo = command.type === 'CONFIRM_ATTACK' && next.activeSkills.some(id =>
            resolveFatePlayerAbility(after, playerId, id)?.effects.some(effect =>
                effect.type === 'riding' || effect.type === 'create-temporary-attacks'));
        const step = assess(after, expand, funding ? 400 : combo ? 150 : setup ? 100 : 0);
        if (setup && expand) {
            step.mustContinue = !FateDominationDomain.validate({ ...state, core: after },
                { type: 'PASS_ACTION', playerId, payload: {} }).valid;
            if (step.mustContinue && ((funding && after.round === 11) || (next.locationId === 'recon' && after.round >= 8))) {
                step.preferredContinuation = actions => priorityPlay(after, playerId, actions);
            }
        }
        return step;
    }
    return chooseAiSequence(context, {
        root: core, project,
        actions: current => buildFateAiLegalActions({ state: { ...state, core: current }, playerId })
            .filter(candidate => {
                const cmd = candidate.commands[0];
                if (cmd.type === 'USE_COMMAND_SPELL' && (cmd.payload as { effect: string }).effect === 'mana') {
                    return !current.players[playerId].normalAttackPlayed;
                }
                return cmd.type === 'MOVE_PLAYER' || cmd.type === 'CONFIRM_ATTACK' || cmd.type === 'USE_COMMAND_SPELL' || cmd.type === 'PLAY_SKILL';
            }),
    });
}

export const fateDominationAiRuntime: GameAiRuntime = {
    setupSelection: 'human-first-allocation',
    gameId: 'fate-domination', buildLegalActions: buildFateAiLegalActions,
    projectActionOutcome: projectFateAiActionOutcome,
    resolveOnlineDecisionVisibility: () => 'private-required',
    resolveCurrentDecisionPlayerId: ({ state, fallbackPlayerId }) => state.sys.interaction.current?.playerId ?? fallbackPlayerId,
    localPolicies: { baseline: { id: 'baseline', decide: chooseFateAiAction } }, defaultLocalPolicyId: 'baseline', defaultMinimumActionDelayMs: 850,
};
