import { resolveAiDifficultyProfile } from './difficulty';
import type { AiActionDecision, AiDecisionContext, AiLegalAction } from './types';

/** score 与 sample 都是从根局面衡量的路线总分。priority 只影响展开顺序。 */
export interface AiSearchStep<State> {
    score: number;
    next?: State;
    /** 游戏仍要求后续动作时，只用于展开，不能与已完成的路线比较。 */
    mustContinue?: boolean;
    /** 强制续招可优先试一条完整路线，返回值必须命中下一层合法候选。 */
    preferredContinuation?: (actions: readonly AiLegalAction[]) => string | undefined;
    priority?: number;
    sample?: (index: number, count: number) => number;
}

interface StaticOptions<State> {
    root: State;
    /** 静态策略只按固定数量评分。相同输入在实时对局和重演中检查同一组候选。 */
    maxRoots: number;
    score: (action: AiLegalAction) => number;
}

interface SequenceOptions<State> {
    root: State;
    /** 首层已按潜力排好序时，可给非常大的组合空间另设节点上限。 */
    maxRoots?: number;
    actions: (state: State) => readonly AiLegalAction[];
    project: (state: State, action: AiLegalAction) => AiSearchStep<State> | null;
    now?: () => number;
}

interface Node<State> {
    path: string[];
    score: number;
    next?: State;
    rank: number;
    complete: boolean;
    preferredContinuation?: AiSearchStep<State>['preferredContinuation'];
}

export function aiSearchBudget(context: AiDecisionContext) {
    const profile = context.difficulty ?? resolveAiDifficultyProfile(undefined);
    // 本地瞬时出招把等待时间传成 0。正数才是额外的计算上限。
    return context.decisionBudgetMs > 0
        ? Math.min(profile.simulationBudgetMs, context.decisionBudgetMs)
        : profile.simulationBudgetMs;
}

/**
 * 共享束搜索。在预算内比较合法首步，再逐层展开最有潜力的路线。
 * 每条路径只依赖席位可见状态，先跨假设取均值，再选择同一条路线。
 * 首层超时保留已算出的选择，后续半层不参与决策。实际执行只提交首步。
 */
export function chooseAiSequence<State>(
    context: AiDecisionContext, options: SequenceOptions<State> | StaticOptions<State>,
): AiActionDecision | null {
    const difficulty = context.difficulty ?? resolveAiDifficultyProfile(undefined);
    const { searchDepth, shortlistSize, beliefSampleCount } = difficulty;
    const search = 'project' in options ? options : undefined;
    const now = search?.now ?? Date.now;
    const budgetMs = search ? aiSearchBudget(context) : 0;
    const deadline = now() + budgetMs;
    let evaluated = 0;
    let samples = 0;
    let depth = 0;
    let truncated = false;
    function visit(state: State, action: AiLegalAction, path: string[]): Node<State> | undefined {
        const step: AiSearchStep<State> | null = 'score' in options
            ? { score: options.score(action) }
            : options.project(state, action);
        if (!step || !Number.isFinite(step.score)) return;
        evaluated++;
        let score = step.score;
        if (step.sample && beliefSampleCount > 0) {
            let sum = 0;
            for (let i = 0; i < beliefSampleCount; i++) sum += step.sample(i, beliefSampleCount);
            samples += beliefSampleCount;
            score = sum / beliefSampleCount;
            if (!Number.isFinite(score)) return;
        }
        return { path: [...path, action.actionId], score, rank: score + (step.priority ?? 0), next: step.next,
            complete: !step.mustContinue, preferredContinuation: step.preferredContinuation };
    }

    let layer: Node<State>[] = [];
    for (const [index, action] of context.legalActions.entries()) {
        if (options.maxRoots !== undefined && index >= options.maxRoots) { truncated = true; break; }
        const node = visit(options.root, action, []);
        if (node) layer.push(node);
        // 零模拟预算的简单策略只做首层排序，不截掉余下的静态候选。
        if (budgetMs > 0 && now() >= deadline) { truncated = true; break; }
    }
    if (!layer.length) return null;
    const rootCount = layer.length;
    const rootNodes = layer;
    let best: Node<State> | undefined;
    for (const node of layer) if (node.complete && (!best || node.score > best.score)) best = node;
    const fallback = layer.reduce((a, b) => a.score >= b.score ? a : b);
    // 只探一条强制路线，复用沿途的候选与投影。宽搜仍只采纳完整层，同分时保留原顺序。
    const probed = new Map<Node<State>, { actions: readonly AiLegalAction[]; action: AiLegalAction; child: Node<State> }>();
    let probe: Node<State> | undefined;
    for (const node of layer) {
        if (!node.complete && node.preferredContinuation && (!probe || node.rank > probe.rank)) probe = node;
    }
    while (search && !truncated && probe?.next !== undefined && !probe.complete && probe.preferredContinuation
        && probed.size < searchDepth && now() < deadline) {
        const actions = search.actions(probe.next);
        if (now() >= deadline) { truncated = true; break; }
        const preferred = probe.preferredContinuation(actions);
        const action = actions.find(candidate => candidate.actionId === preferred);
        if (!action || now() >= deadline) break;
        const child = visit(probe.next, action, probe.path);
        if (!child || now() >= deadline) break;
        probed.set(probe, { actions, action, child });
        probe = child;
    }
    expand: while (search && !truncated && depth < searchDepth) {
        const beam = layer.filter(node => node.next !== undefined)
            .sort((a, b) => b.rank - a.rank).slice(0, shortlistSize);
        if (!beam.length) break;
        const children: Node<State>[] = [];
        for (const node of beam) {
            if (now() >= deadline) { truncated = true; break expand; }
            const state = node.next!;
            const cached = probed.get(node);
            for (const action of cached?.actions ?? search.actions(state)) {
                if (now() >= deadline) { truncated = true; break expand; }
                const child = action === cached?.action ? cached.child : visit(state, action, node.path);
                if (child) children.push(child);
            }
        }
        if (now() >= deadline) { truncated = true; break; }
        if (!children.length) break;
        depth++;
        for (const child of children) if (child.complete && (!best || child.score > best.score)) best = child;
        layer = children;
    }
    if (probe?.complete && (!best || probe.score > best.score)) best = probe;
    best ??= fallback;
    // 回放记录只保留入选首步和有限的对照项，避免组合出牌时把数千条候选写入诊断。
    const roots = rootNodes.slice(0, 32);
    if (!roots.some(node => node.path[0] === best.path[0])) roots.push(rootNodes.find(node => node.path[0] === best.path[0])!);
    return {
        actionId: best.path[0],
        reasoningSummary: `比较 ${rootCount} 个首步，最佳路线 ${best.path.length} 步，估值 ${best.score.toFixed(2)}`,
        providerMetadata: { difficulty, budgetMs, maxRoots: options.maxRoots, rootCount, roots: roots.map(node => ({ actionId: node.path[0], score: node.score })),
            depth, probeDepth: probed.size, evaluated, samples, truncated, path: best.path, score: best.score },
    };
}
