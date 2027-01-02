import type { MatchState, TutorialAiAction, TutorialStepSnapshot } from '../../engine/types';
import { isQidahenTacticCardPlayableForPendingBattle } from './domain/commands';
import { getQidahenPendingBattleActingFaction } from './domain/battleState';
import { QIDAHEN_DISPATCH_QUANTITY_ANCHOR_ID, QIDAHEN_DISPATCH_ROSTER_ID } from './ui/dispatchRosterAnchor';
import { getQidahenPendingTargetActionForCore, getQidahenPostBattleSelectionForCore } from './domain/interactionSelectionAccessors';
import { QIDAHEN_PENDING_TARGET_INTERACTION_SOURCE_ID } from './domain/interactionSources';
import { buildPendingTargetChoiceOptions } from './domain/pendingTargetChoiceOptions';
import { buildQidahenTurnChoice } from './domain/turnResolutionChoices';
import { getQidahenTurnResolutionFrame } from './domain/turnResolutionOpportunities';
import { getQidahenDispatchSourcePieces } from './domain/wheelDispatchDraft';
import type { QidahenCore, QidahenPendingTargetAction } from './domain/types';

const RESPONSE = 'SYS_INTERACTION_RESPOND';
const TEXT = 'game-qidahen:tutorial.annual.steps.';
const BATTLE_HUD = [
    '.qh-dispatch', '.qh-orders[data-aftermath]', '[data-qidahen-tutorial-recommended="true"][data-qidahen-map-piece-id]',
];

/** 正式战术可能带有后续选择，仍由游戏交互本身确定合法输入。 */
const BATTLE_COMMANDS = [RESPONSE, 'SELECT_REGION', 'PLAY_TACTIC_CARD', 'PLAY_BATTLE_RESPONSE_EVENT_CARD',
    'TOGGLE_PINCER_ADVANCE_TROOP', 'RESOLVE_PINCER_ADVANCE', 'CANCEL_PINCER_ADVANCE',
    'RESOLVE_INFANTRY_CAVALRY_COMBINED', 'RESOLVE_INSTIGATE_DEFECTION', 'CANCEL_INSTIGATE_DEFECTION',
    'RESOLVE_WUZHEN_CHAOHA', 'CANCEL_WUZHEN_CHAOHA', 'RESOLVE_PENDING_ACTION'];

function pendingBattle(state: MatchState<QidahenCore>): QidahenPendingTargetAction | null {
    const pending = getQidahenPendingTargetActionForCore(state.core, state.sys.interaction?.current);
    return pending?.actionId === 'wheel-dispatch' ? pending : null;
}

function postBattle(state: MatchState<QidahenCore>) {
    const post = getQidahenPostBattleSelectionForCore(state.core, state.sys.interaction?.current);
    return post?.actionId === 'wheel-dispatch' ? post : null;
}

function actingPlayer(state: MatchState<QidahenCore>, pending: QidahenPendingTargetAction): string {
    return state.core.factions[getQidahenPendingBattleActingFaction(pending)].playerId;
}

function opponentResponse(state: MatchState<QidahenCore>, pending: QidahenPendingTargetAction, preferred: string[]): TutorialAiAction[] {
    const playerId = actingPlayer(state, pending);
    if (playerId === state.core.factions.ming.playerId) return [];
    const interaction = state.sys.interaction?.current;
    const data = interaction?.data as { sourceId?: string; options?: Array<{ id: string; disabled?: boolean }> } | undefined;
    const matchingPrompt = data?.sourceId === QIDAHEN_PENDING_TARGET_INTERACTION_SOURCE_ID && interaction?.playerId === playerId;
    const options = matchingPrompt ? data.options ?? [] : buildPendingTargetChoiceOptions(state.core, pending);
    const optionId = preferred.find(id => options.some(option => option.id === id && !('disabled' in option && option.disabled)));
    if (!optionId) throw new Error(`年度教程无法为对手当前战斗请求选择合法响应: ${pending.battleStep}`);
    return [{ commandType: RESPONSE, playerId, payload: { ...(matchingPrompt ? { interactionId: interaction!.id } : {}), optionId }, waitForBoardSyncAfter: true }];
}

/** 对应真实交互的条件步骤：友军调度和全灭不伪造一场战斗或战后占领。 */
export function validateAnnualDispatchTutorialStep(state: MatchState<QidahenCore>, step: TutorialStepSnapshot): boolean | undefined {
    const pending = pendingBattle(state);
    const playerId = state.core.factions.ming.playerId;
    const current = state.sys.tutorial.step?.id === step.id;
    switch (step.id) {
        case 'dispatch-target': {
            const phase = getQidahenTurnResolutionFrame(state)?.metadata.qidahenTurn.step;
            return phase === 'dispatch-target' || (current && phase === 'dispatch-source');
        }
        case 'defender-response':
            return current || Boolean(pending?.battleStep === 'defender-declaration' && actingPlayer(state, pending) !== playerId);
        case 'tactic-card': return false;
        case 'battle-roll':
        case 'battle-roll-followup':
            return Boolean(pending && (pending.battleStep === 'tactics' || pending.battleStep == null)
                && (current || actingPlayer(state, pending) === playerId));
        case 'opponent-retreat':
        case 'opponent-retreat-followup':
            return current || Boolean(pending?.battleStep === 'retreat' && actingPlayer(state, pending) !== playerId);
        case 'player-retreat':
        case 'player-retreat-followup':
            return Boolean(pending?.battleStep === 'retreat' && actingPlayer(state, pending) === playerId);
        case 'occupy': {
            const post = postBattle(state);
            return Boolean(post && state.core.factions[post.attackerFactionId].playerId === playerId);
        }
        default: return undefined;
    }
}

/** 对局只保留一个战斗节点，战术牌可选；开始战斗后等待真实骰子动画。 */
export function createAnnualBattleTutorialSteps(): TutorialStepSnapshot[] {
    return [
        { id: 'defender-response', content: `${TEXT}defender-response-dynamic`, infoStep: true, highlightTarget: 'qidahen-raid-intent',
            position: 'left', autoAdvanceAfterAi: false },
        { id: 'battle-roll', content: `${TEXT}battle-roll-dynamic`, requireAction: true, hideActionHint: true,
            highlightTarget: 'qidahen-raid-intent', position: 'left',
            allowedCommands: BATTLE_COMMANDS, advanceOnEvents: [{ type: 'SYS_INTERACTION_RESOLVED', match: { optionId: 'fight' } }, { type: 'QIDAHEN_BATTLE_ROLLED' }], waitForAnimation: true },
        { id: 'opponent-retreat', content: `${TEXT}opponent-retreat-dynamic`, infoStep: true, highlightTarget: 'qidahen-raid-intent',
            position: 'left', autoAdvanceAfterAi: false },
        { id: 'player-retreat', content: `${TEXT}player-retreat`, requireAction: true, hideActionHint: true,
            highlightTarget: 'qidahen-raid-intent', position: 'left', allowedCommands: [RESPONSE] },
        { id: 'battle-roll-followup', content: `${TEXT}battle-roll-dynamic`, requireAction: true, hideActionHint: true,
            highlightTarget: 'qidahen-raid-intent', position: 'left',
            allowedCommands: BATTLE_COMMANDS, advanceOnEvents: [{ type: 'SYS_INTERACTION_RESOLVED', match: { optionId: 'fight' } }, { type: 'QIDAHEN_BATTLE_ROLLED' }], waitForAnimation: true },
        { id: 'opponent-retreat-followup', content: `${TEXT}opponent-retreat-dynamic`, infoStep: true, highlightTarget: 'qidahen-raid-intent',
            position: 'left', autoAdvanceAfterAi: false },
        { id: 'player-retreat-followup', content: `${TEXT}player-retreat`, requireAction: true, hideActionHint: true,
            highlightTarget: 'qidahen-raid-intent', position: 'left', allowedCommands: [RESPONSE] },
        { id: 'occupy', content: `${TEXT}post-battle-dynamic`, requireAction: true, hideActionHint: true,
            highlightTarget: 'qidahen-post-battle-selection', position: 'left', tooltipMaxWidth: 270, compactTooltipWidth: 260,
            compactAvoidOverlapSelectors: BATTLE_HUD,
            allowedCommands: [RESPONSE, 'SELECT_REGION'] },
    ];
}

/** 只使用正式 frame 和战斗状态；不将推荐对象变成唯一本轮合法输入。 */
export function resolveAnnualDispatchTutorialStep(state: MatchState<QidahenCore>, step: TutorialStepSnapshot): TutorialStepSnapshot {
    const frame = getQidahenTurnResolutionFrame(state)?.metadata.qidahenTurn;
    if (['dispatch-source', 'dispatch-troops', 'dispatch-target'].includes(step.id) && frame
        && ['dispatch-source', 'dispatch-troops', 'dispatch-target'].includes(frame.step)) {
        const choice = buildQidahenTurnChoice(state.core, frame);
        if (!choice) return step;
        const candidates = choice.candidates.filter(candidate => !candidate.disabled);
        if (frame.step === 'dispatch-source') {
            const regionId = candidates.find(candidate => candidate.id === 'city-region-15')?.id ?? candidates[0]?.id;
            return { ...step, content: `${TEXT}dispatch-source-dynamic`, allowedTargets: undefined,
                position: 'bottom', tooltipArrow: 'anchor',
                highlightTarget: regionId ? `qidahen-map-region-focus-${regionId}` : undefined,
                tooltipAnchorTarget: regionId ? 'qidahen-map-region-focus-name' : undefined };
        }
        if (frame.step === 'dispatch-troops') {
            const regionId = frame.sourceRegionId;
            const available = new Set(candidates.map(c => c.id));
            const force = regionId ? getQidahenDispatchSourcePieces(state.core, frame.factionId, regionId)
                .filter(piece => available.has(piece.id)) : [];
            const recommend = (kind: 'infantry' | 'artillery', count: number) => force
                .filter(piece => piece.troopKind === kind).sort((a,b) => b.level - a.level)
                .slice(0,count).map(piece => piece.id);
            return { ...step, content: `${TEXT}dispatch-troops-dynamic`, allowedTargets: undefined,
                recommendedTargets: [...recommend('infantry',2), ...recommend('artillery',1)],
                highlightTarget: QIDAHEN_DISPATCH_ROSTER_ID, highlightFrame: 'none', position: 'left', tooltipArrow: 'anchor',
                tooltipAnchorTarget: QIDAHEN_DISPATCH_QUANTITY_ANCHOR_ID, tooltipMaxWidth: 156,
                avoidOverlapSelectors: [...(step.avoidOverlapSelectors ?? []),
                    '.qh-dispatch', '.qh-place-order', '[data-qidahen-dispatch-source="true"]',
                    '[data-testid^="qidahen-map-guide-route-foreground-"]',
                    ...[regionId, frame.targetRegionId].filter(Boolean).map(id => '[data-qh-label="' + id + '"]')],
                compactAvoidOverlapSelectors: [...(step.compactAvoidOverlapSelectors ?? []), '.qh-hand', '.qh-bar', ...BATTLE_HUD],
                ...(step.id === 'dispatch-target' ? { advanceOnEvents: undefined } : {}) };
        }
        const regionId = candidates.find(candidate => candidate.id === 'city-region-7')?.id
            ?? candidates.find(candidate => candidate.id !== 'back')?.id;
        return { ...step, content: `${TEXT}dispatch-target-dynamic`, allowedTargets: undefined,
            avoidOverlapSelectors: [...(step.avoidOverlapSelectors ?? []), '.qh-dispatch', '.qh-bar'],
            highlightTarget: regionId ? `qidahen-map-region-focus-${regionId}` : undefined,
            tooltipAnchorTarget: regionId ? 'qidahen-map-region-focus-name' : undefined };
    }

    const pending = pendingBattle(state);
    const loot = state.core.handLimitDiscardSelection;
    if (step.id === 'battle-finish' && loot?.remainingPlunderPairs) {
        return {...step, content: TEXT + 'plunder-keep', highlightTarget: 'qidahen-hand-zone',
            tooltipAnchorTarget: 'qidahen-hand-zone', position: 'top', highlightFrame: 'none',
            avoidOverlapSelectors: ['[data-testid="qidahen-hand-interaction-tray"]', '[data-testid="qidahen-hand-row"]'],
            allowedTargets: loot.candidateCardIds };
    }
    if (step.id === 'battle-finish') {
        const report = state.core.lastSeasonSummary?.battleReport;
        const target = report && state.core.regions.find(region => region.id === report.targetRuntimeRegionId);
        if (report && target && target.controller !== report.attackerFactionId) {
            return { ...step, content: TEXT + 'battle-finish-no-control' };
        }
    }
    if (step.id === 'defender-response') return { ...step,
        aiActions: pending?.battleStep === 'defender-declaration' ? opponentResponse(state, pending, ['defender-fight']) : undefined };
    if (step.id === 'opponent-retreat' || step.id === 'opponent-retreat-followup') return { ...step,
        aiActions: pending?.battleStep === 'retreat' ? opponentResponse(state, pending, ['rear-guard', 'rout']) : undefined };
    if ((step.id === 'battle-roll' || step.id === 'battle-roll-followup') && pending) {
        if (pending.tacticWindow?.phase === 'reveal') {
            const human = actingPlayer(state,pending) === state.core.factions.ming.playerId;
            return { ...step, content: TEXT + (human ? 'battle-reveal' : 'battle-wait'),
                highlightTarget: human ? 'qidahen-resolve-pending-action-tactic-reveal' : 'qidahen-raid-intent',
                tooltipAnchorTarget: 'qidahen-raid-intent', allowedTargets: undefined,
                ...(!human ? { aiActions: opponentResponse(state,pending,['tactic-reveal']),
                    aiBatchId: 'defender-reveal-' + step.id, autoAdvanceAfterAi:false } : {}) };
        }
        if (pending.tacticWindow?.phase === 'commit' && actingPlayer(state,pending)!==state.core.factions.ming.playerId) {
            return {...step,content: TEXT+'battle-wait',aiActions:opponentResponse(state,pending,['tactic-pass']),autoAdvanceAfterAi:false,
                aiBatchId:'defender-tactics-'+step.id,allowedTargets:undefined};
        }
        const playableTactic = (!pending.tacticWindow || pending.tacticWindow.phase === 'commit') && state.core.handCards.find(card => card.faction === pending.attackerFactionId && card.cardKind === 'tactic'
            && card.status !== 'disabled' && isQidahenTacticCardPlayableForPendingBattle(state.core, card, pending, 'attacker'));
        return { ...step, content: `${TEXT}${playableTactic ? 'battle-roll-dynamic' : 'battle-roll-no-tactic'}`,
            ...(playableTactic ? { highlightTarget: `qidahen-hand-card-${playableTactic.id}`,
                tooltipAnchorTarget: `qidahen-hand-guide-${playableTactic.id}`, tooltipArrow: 'anchor' as const, position: 'top' as const } : {}),
            allowedTargets: undefined, allowedCommands: BATTLE_COMMANDS };
    }
    if (step.id === 'occupy') {
        const target = postBattle(state)?.targetRuntimeRegionId;
        return { ...step, allowedTargets: undefined,
            avoidOverlapSelectors: [...(step.avoidOverlapSelectors ?? []), ...(target ? [`[data-qh-label="${target}"]`] : [])] };
    }
    if (step.id === 'player-retreat' || step.id === 'player-retreat-followup') return { ...step, allowedTargets: undefined };
    return step;
}
