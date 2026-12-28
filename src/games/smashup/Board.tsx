import { getMinionOngoingActivationDefId } from './domain/activationMetadata';
/**
 * 大杀四方 (Smash Up) - "Paper Chaos" Aesthetic
 * 
 * Style Guide:
 * - Theme: "Basement Board Game Night" / American Comic Spoof
 * - Background: Warm wooden table surface, cluttered but cozy.
 * - Cards: Physical objects with white printed borders, slight imperfections (rotations).
 * - UI: "Sticky notes", "Scrap paper", "Tokens" - nothing digital.
 * - Font: Thick, bold, informal.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type FC } from 'react';
import { createPortal } from 'react-dom';
import type { GameBoardProps } from '../../engine/transport/protocol';
import { toast } from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { isUiHintOnlyError } from '../../engine/transport/errorI18n';
import { hasDistinctSelectionValues } from '../../engine/selectionConstraints';
import type { GameEvent, MatchState } from '../../engine/types';
import type { SmashUpCore, CardInstance, ActionCardDef, FusionCardDef, CardOrTitanChoiceValue, StoredCardInstance } from './domain/types';
import { SU_COMMANDS, SU_EVENTS, HAND_LIMIT, getCurrentPlayerId } from './domain/types';
import { FLOW_COMMANDS } from '../../engine/systems/FlowSystem';
import { asSimpleChoice, INTERACTION_COMMANDS } from '../../engine/systems/InteractionSystem';
import { getCardDef, getBaseDef, getMinionDef, resolveCardName, resolveCardText } from './data/cards';
import { getScoringEligibleBaseIndices } from './domain/ongoingModifiers';
import { useGameAudio, playDeniedSound, playSound } from '../../lib/audio/useGameAudio';
import { AnimatePresence, motion } from 'framer-motion';
import { initSmashUpAtlases } from './ui/cardAtlas';
import { getReactionHandTriggerOptions } from './ui/reactionHandTriggers';

// 同步注册所有图集（cards1-4 + base1-4，懒解析模式），确保首次渲染时 atlas 注册已就绪
initSmashUpAtlases();
import { SMASH_UP_MANIFEST } from './manifest';
import { getLayoutConfig, layoutInlineSize } from './ui/layoutConfig';
import './cursor';
import './ui/smashupTheme.css';
import { HandArea, type HandAreaDragPreview, type HandAreaDropTarget } from './ui/HandArea';

const END_TURN_THROTTLE_MS = 800;
import { useGameEvents } from './ui/useGameEvents';
import { useFxBus, FxLayer } from '../../engine/fx';
import { useRenderPipelineSettings } from '../../engine/renderPipeline';
import { smashUpFxRegistry } from './ui/fxSetup';
import { FactionSelection } from './ui/FactionSelection';
import { PromptOverlay, resolveI18nKeys, resolveI18nParams, resolvePromptText } from './ui/PromptOverlay';
import { getFactionMeta } from './ui/factionMeta';
import { PLAYER_CONFIG } from './ui/playerConfig';
import { BaseZone } from './ui/BaseZone';
import { MeFirstOverlay, type MeFirstPendingCard } from './ui/MeFirstOverlay';
import { CardMagnifyController, type CardMagnifyControllerHandle, type CardMagnifyTarget } from './ui/CardMagnifyOverlay';
import { GameButton as SmashUpGameButton } from './ui/GameButton';
import { DeckDiscardZone } from './ui/DeckDiscardZone';
import { getDiscardPlayOptions } from './domain/discardPlayability';
import { getDiscardActionPlayOptions } from './domain/discardActionPlayability';
import { getDiscardSpecialOptions } from './domain/discardSpecialAbilities';
import {
    actionLikeNeedsResponseWindowBase,
    canCardBePlayedInResponseWindowForMatchState,
    getResponseWindowPlayableBaseIndicesForMatchState,
    getMaxRemainingBaseLimitedPowerQuota,
    getMaxRemainingGlobalPowerLimitedQuota,
    isActionLikeRespondableInWindow,
    mustUseBaseLimitedMinionQuota,
    mustUseGlobalPowerLimitedMinionQuota,
    canUseBaseLimitedMinionQuota,
    findSpecificExtraMinionPlay,
    isSameNameDefId,
    isCardActionLike,
    isCardMinionLike,
    isMinionLikeRespondableInWindow,
} from './domain/utils';
import { validate } from './domain/commands';
import { canPlayerActivateBoardTalent } from './domain/activationMetadata';
import {
    SMASHUP_TEAM_IDS,
    getSmashUpSeatOrder,
    getSmashUpTeamScores,
    getSmashUpVictoryTarget,
    isSmashUpTwoVsTwoMode,
} from './domain/teamMode';
import { SMASHUP_AUDIO_CONFIG } from './audio.config';
import { useTutorialBridge, useTutorial } from '../../contexts/TutorialContext';
import { UndoProvider } from '../../contexts/UndoContext';
import { CardSpotlightQueue, MobileBattlefieldViewport, TutorialSelectionGate, useCardSpotlightQueue, useMatchPlayerViewModel, type SpotlightItem } from '../../components/game/framework';
import type { BuildMatchPlayerViewModelOptions } from '../../components/game/framework/useMatchPlayerViewModel';
import { LoadingScreen } from '../../components/system/LoadingScreen';
import { GameDebugPanel } from '../../components/game/framework/widgets/GameDebugPanel';
import { SmashUpDebugConfig } from './debug-config';
import { UI_Z_INDEX } from '../../core';
import { EndgameOverlay } from '../../components/game/framework/widgets/EndgameOverlay';
import { useEndgame } from '../../hooks/game/useEndgame';
import { SmashUpEndgameContent, SmashUpEndgameActions } from './ui/SmashUpEndgame';
import { resolveRuntimeLayoutScaleMetrics } from '../../shared/mobileSupport';
import { getEventStreamEntries } from '../../engine/systems/EventStreamSystem';
import { RevealOverlay, resolveRevealSuppressionRules } from './ui/RevealOverlay';
import { CardPreview } from '../../components/common/media/CardPreview';
import { getSmashUpRendererPreviewRef } from './ui/cardPreviewHelper';
import { useSmashUpOverlay } from './ui/SmashUpOverlayContext';
import {
    getSmashUpDirectHandPromptCardState,
    getSmashUpDirectPromptExtraOptions,
    isSmashUpPromptOwnedByPlayer,
    resolveSmashUpHandInteractionMode,
    resolveSmashUpHandPromptUiMode,
    shouldForceSmashUpPromptOverlay,
} from './ui/interactionMode';
import {
    getHandSpecialPlayableBaseIndices,
    shouldOfferHandSpecialActionChoice,
    shouldPreferHandSpecialSelection,
} from './ui/handSpecialSelection';
import {
    getMinionReplacementPlayableBaseIndices,
    getRegularMinionPlayableBaseIndices,
    resolveMinionUiPlayPlan,
    shouldOfferMinionReplacementActionChoice,
    shouldPreferMinionReplacementSelection,
    type MinionUiPlayIntent,
} from './ui/resolveMinionUiPlayPlan';
import { useMobileViewport } from '../../hooks/ui/useMobileViewport';
import { useRuntimeViewport } from '../../hooks/ui/useRuntimeViewport';
import { getSmashUpReactionWindowPresentation } from './domain/reactionWindowState';
import {
    getSmashUpReactionChoiceBaseIndex,
    getSmashUpReactionChoiceTargetMinionUid,
    isSmashUpReactionHandPlayValue,
    matchesSmashUpReactionHandPlayTarget,
} from './domain/reactionChoiceInteraction';
import { normalizeSmashUpCoreForUi } from './ui/normalizeRuntimeState';
import { reportClientAutoFeedbackOnce } from '../../lib/feedback/clientAutoReport';
import { collectLegalActionPlayTargets, getActionPlayTargetMode } from './domain/playLegality';
import { buildDiscardStripCards } from './ui/discardStripCards';
import {
    buildFieldSourceActionPromptModel,
    buildFieldSourceTargetPromptModel,
    isFieldSourceActionValue,
    isFieldSourceTargetValue,
    resolveFieldSourceTargetSelectionState,
} from './ui/fieldSourceTargetInteraction';

const ABILITY_FEEDBACK_DEFAULT_MESSAGES: Record<string, string> = {
    'ui.extra_minion_granted': '获得{{count}}次额外随从机会',
    'ui.extra_minion_granted_after_interaction': '获得{{count}}次额外随从机会，处理完当前交互流程后可使用',
    'ui.extra_action_granted': '获得{{count}}次额外行动机会',
    'ui.extra_action_granted_after_interaction': '获得{{count}}次额外行动机会，处理完当前交互流程后可使用',
    'feedback.deck_search_no_match': '牌库中未找到符合条件的卡牌，已重洗牌库',
    'feedback.deck_search_skipped': '跳过选择，已重洗牌库',
    'feedback.no_valid_targets': '场上没有符合条件的目标',
    'feedback.discard_empty': '弃牌堆中没有符合条件的卡牌',
    'feedback.deck_empty': '牌库为空',
    'feedback.hand_empty': '手牌中没有符合条件的卡牌',
    'feedback.condition_not_met': '条件不满足，能力未生效',
    'feedback.target_protected': '目标受到保护，能力未生效',
    'feedback.all_protected': '所有目标都受到保护，能力未生效',
    'feedback.not_highest_power': '本随从不是这里力量最高的，能力未生效',
    'feedback.no_power_counters': '没有可移除的+1力量指示物',
};

type Props = GameBoardProps<SmashUpCore>;
type SmashUpActionSpotlightData = {
    defId: string;
};
type BuriedPromptOptionValue = {
    cardUid?: string;
    defId?: string;
    baseIndex?: number;
    baseDefId?: string;
    skip?: boolean;
    done?: boolean;
};

const EMPTY_PLAYERS = {} as SmashUpCore['players'];
const EMPTY_BASES = [] as SmashUpCore['bases'];
const EMPTY_TURN_ORDER = [] as SmashUpCore['turnOrder'];
const EMPTY_TITANS = [] as NonNullable<SmashUpCore['titans']>;
const EMPTY_EVENT_ENTRIES: MatchState<SmashUpCore>['sys']['eventStream']['entries'] = [];
const SMASHUP_MOBILE_BOARD_SHELL_DESIGN_WIDTH = 1160;
const SMASHUP_FACTION_SELECTION_SHELL_DESIGN_WIDTH = 1500;
const TURN_NOTICE_DURATION_MS = 1200;
const BACKTIMERS_STASIS_REASON = 'backtimers_stasis';

type DragGuidePoint = { x: number; y: number };

type BacktimersStasisDisplayCard = {
    playerId: string;
    playerName: string;
    card: StoredCardInstance;
};

function isVisibleBacktimersStasisCard(card: StoredCardInstance): boolean {
    return card.reason === BACKTIMERS_STASIS_REASON
        && !card.storedUnderUid
        && card.defId !== 'hidden_private_card';
}

function cubicBezierPoint(t: number, p0: DragGuidePoint, p1: DragGuidePoint, p2: DragGuidePoint, p3: DragGuidePoint): DragGuidePoint {
    const oneMinusT = 1 - t;
    return {
        x: (oneMinusT ** 3) * p0.x + 3 * (oneMinusT ** 2) * t * p1.x + 3 * oneMinusT * (t ** 2) * p2.x + (t ** 3) * p3.x,
        y: (oneMinusT ** 3) * p0.y + 3 * (oneMinusT ** 2) * t * p1.y + 3 * oneMinusT * (t ** 2) * p2.y + (t ** 3) * p3.y,
    };
}

function cubicBezierTangent(t: number, p0: DragGuidePoint, p1: DragGuidePoint, p2: DragGuidePoint, p3: DragGuidePoint): DragGuidePoint {
    const oneMinusT = 1 - t;
    return {
        x: 3 * (oneMinusT ** 2) * (p1.x - p0.x) + 6 * oneMinusT * t * (p2.x - p1.x) + 3 * (t ** 2) * (p3.x - p2.x),
        y: 3 * (oneMinusT ** 2) * (p1.y - p0.y) + 6 * oneMinusT * t * (p2.y - p1.y) + 3 * (t ** 2) * (p3.y - p2.y),
    };
}

function splitCubicBezier(
    t: number,
    p0: DragGuidePoint,
    p1: DragGuidePoint,
    p2: DragGuidePoint,
    p3: DragGuidePoint,
): { left: [DragGuidePoint, DragGuidePoint, DragGuidePoint, DragGuidePoint]; right: [DragGuidePoint, DragGuidePoint, DragGuidePoint, DragGuidePoint] } {
    const p01 = { x: p0.x + (p1.x - p0.x) * t, y: p0.y + (p1.y - p0.y) * t };
    const p12 = { x: p1.x + (p2.x - p1.x) * t, y: p1.y + (p2.y - p1.y) * t };
    const p23 = { x: p2.x + (p3.x - p2.x) * t, y: p2.y + (p3.y - p2.y) * t };
    const p012 = { x: p01.x + (p12.x - p01.x) * t, y: p01.y + (p12.y - p01.y) * t };
    const p123 = { x: p12.x + (p23.x - p12.x) * t, y: p12.y + (p23.y - p12.y) * t };
    const p0123 = { x: p012.x + (p123.x - p012.x) * t, y: p012.y + (p123.y - p012.y) * t };
    return {
        left: [p0, p01, p012, p0123],
        right: [p0123, p123, p23, p3],
    };
}

function buildArrowHeadPath(
    center: DragGuidePoint,
    tangent: DragGuidePoint,
    length: number,
    width: number,
): string {
    const tangentLength = Math.hypot(tangent.x, tangent.y) || 1;
    const unitX = tangent.x / tangentLength;
    const unitY = tangent.y / tangentLength;
    const normalX = -unitY;
    const normalY = unitX;
    const tip = { x: center.x + unitX * (length * 0.78), y: center.y + unitY * (length * 0.78) };
    const leftShoulder = {
        x: center.x + normalX * width + unitX * (length * 0.08),
        y: center.y + normalY * width + unitY * (length * 0.08),
    };
    const rightShoulder = {
        x: center.x - normalX * width + unitX * (length * 0.08),
        y: center.y - normalY * width + unitY * (length * 0.08),
    };
    const leftTail = {
        x: center.x + normalX * (width * 0.36) - unitX * (length * 0.46),
        y: center.y + normalY * (width * 0.36) - unitY * (length * 0.46),
    };
    const rightTail = {
        x: center.x - normalX * (width * 0.36) - unitX * (length * 0.46),
        y: center.y - normalY * (width * 0.36) - unitY * (length * 0.46),
    };
    const tail = {
        x: center.x - unitX * (length * 0.5),
        y: center.y - unitY * (length * 0.5),
    };
    return [
        `M ${leftTail.x} ${leftTail.y}`,
        `Q ${leftShoulder.x} ${leftShoulder.y} ${tip.x} ${tip.y}`,
        `Q ${rightShoulder.x} ${rightShoulder.y} ${rightTail.x} ${rightTail.y}`,
        `Q ${tail.x} ${tail.y} ${leftTail.x} ${leftTail.y}`,
        'Z',
    ].join(' ');
}

function buildDragArrowGuide(
    start: DragGuidePoint,
    control1: DragGuidePoint,
    control2: DragGuidePoint,
    end: DragGuidePoint,
): { linePath: string; headPath: string; hintPoint: DragGuidePoint; hintTangent: DragGuidePoint } {
    const { left } = splitCubicBezier(0.915, start, control1, control2, end);
    const [, lineControl1, lineControl2, lineEnd] = left;
    const headCenter = cubicBezierPoint(0.952, start, control1, control2, end);
    const headTangent = cubicBezierTangent(0.986, start, control1, control2, end);
    const hintPoint = cubicBezierPoint(0.56, start, control1, control2, end);
    const hintTangent = cubicBezierTangent(0.56, start, control1, control2, end);

    return {
        linePath: `M ${start.x} ${start.y} C ${lineControl1.x} ${lineControl1.y} ${lineControl2.x} ${lineControl2.y} ${lineEnd.x} ${lineEnd.y}`,
        headPath: buildArrowHeadPath(headCenter, headTangent, 18, 6.8),
        hintPoint,
        hintTangent,
    };
}

const getPhaseNameKey = (phase: string) => `phases.${phase}`;

const SmashUpBoard: FC<Props> = ({ G, dispatch, playerID: rawPlayerID, reset, matchData, isMultiplayer }) => {
    const { t, i18n } = useTranslation('game-smashup');
    const { setSelectedFactions, interactionMode } = useSmashUpOverlay();

    const runtimeStateNormalization = useMemo(() => normalizeSmashUpCoreForUi(G?.core), [G?.core]);
    const core = runtimeStateNormalization.core;
    const matchState = useMemo(() => (G && core ? { ...G, core } : G), [G, core]);
    const phase = G?.sys?.phase;
    const corePlayers = core?.players ?? EMPTY_PLAYERS;
    const coreBases = core?.bases ?? EMPTY_BASES;
    const coreTurnOrder = core?.turnOrder ?? EMPTY_TURN_ORDER;
    const coreTitans = core?.titans ?? EMPTY_TITANS;
    const playerID = rawPlayerID;
    const isSpectator = isMultiplayer && playerID === null;
    const playerViewOptions = useMemo<BuildMatchPlayerViewModelOptions<SmashUpCore>>(() => ({
        core,
        playerID,
        matchData,
        getFallbackName: (playerId) => `P${Number(playerId) + 1}`,
        resolvePreferredOrder: ({ core: smashCore }) => smashCore ? getSmashUpSeatOrder(smashCore) : undefined,
        resolveFallbackOrder: ({ core: smashCore }) => smashCore?.turnOrder,
        resolveTurnPlayerId: ({ core: smashCore }) => smashCore ? getCurrentPlayerId(smashCore) : undefined,
    }), [core, playerID, matchData]);
    const playerView = useMatchPlayerViewModel(playerViewOptions);
    const currentPid = playerView.turnPlayerId ?? '0';
    const isMyTurn = playerID === currentPid;
    let turnPlayerLabel = t('ui.opp');
    if (isSpectator) {
        turnPlayerLabel = t('ui.current_player');
    } else if (isMyTurn) {
        turnPlayerLabel = t('ui.you');
    }
    const rootPid = playerView.selfPlayerId ?? '0';
    // 观战默认跟随当前行动玩家；真实玩家仍以自己的座位为默认视角。
    const myPlayer = corePlayers[rootPid];
    const isGameOver = G?.sys?.gameover;
    const winningPlayerIds = useMemo(
        () => (
            isGameOver?.winners?.map(String)
            ?? (isGameOver?.winner !== undefined ? [String(isGameOver.winner)] : [])
        ),
        [isGameOver],
    );
    const activeDuelParticipantUids = useMemo(() => {
        const duel = core?.activeDuel;
        if (!duel) return new Set<string>();
        return new Set([duel.challengerMinionUid, duel.challengedMinionUid]);
    }, [core?.activeDuel]);
    const activeDuelBanner = useMemo(() => {
        const duel = core?.activeDuel;
        if (!duel) return null;
        const challenger = core.bases.flatMap(base => base.minions).find(minion => minion.uid === duel.challengerMinionUid);
        const challenged = core.bases.flatMap(base => base.minions).find(minion => minion.uid === duel.challengedMinionUid);
        const challengerName = challenger ? resolveCardName(getCardDef(challenger.defId), t) ?? challenger.defId : t('ui.card_placeholder');
        const challengedName = challenged ? resolveCardName(getCardDef(challenged.defId), t) ?? challenged.defId : t('ui.card_placeholder');
        return {
            title: `${challengerName} VS ${challengedName}`,
            subtitle: t('ui.duel_in_progress'),
        };
    }, [core, t]);
    const isWinner = winningPlayerIds.includes(rootPid);
    const isTeamMode = !!core && isSmashUpTwoVsTwoMode(core);
    const victoryTarget = core ? getSmashUpVictoryTarget(core) : 15;
    const teamScores = useMemo(
        () => (core && isTeamMode ? getSmashUpTeamScores(core, Object.fromEntries(
            core.turnOrder.map((pid) => [pid, core.players[pid]?.vp ?? 0]),
        )) : null),
        [core, isTeamMode],
    );
    const isMobileViewport = useMobileViewport();
    const runtimeViewport = useRuntimeViewport({ syncCssVars: false });
    const playerDisplayOrder = playerView.orderedPlayerIds;
    const playerNames = playerView.playerNames;
    const [isNonEssentialUiHidden, setIsNonEssentialUiHidden] = useState(false);
    const lastSyncedSelectedFactionsSignatureRef = useRef('');
    
    // 响应式布局配置
    const playerCount = playerDisplayOrder.length || coreTurnOrder.length || 2;
    const layout = getLayoutConfig(playerCount, { isMobileViewport });
    const topHudScale = layout.topHudScale;
    const endTurnHudScale = layout.endTurnHudScale;
    const mobileEndTurnHintReserve = Math.round(92 * endTurnHudScale);
    const turnTrackerStyle = isMobileViewport && topHudScale !== 1
        ? { transform: `scale(${topHudScale})`, transformOrigin: 'top left' as const }
        : undefined;
    const scoreboardStyle = isMobileViewport && topHudScale !== 1
        ? { transform: `scale(${topHudScale})`, transformOrigin: 'top right' as const }
        : undefined;
    const endTurnButtonStyle = isMobileViewport
        ? {
            right: `${Math.max(layout.boardHorizontalPadding, 48) + mobileEndTurnHintReserve}px`,
            bottom: `${layout.floatingActionBottom}px`,
            ...(endTurnHudScale !== 1 ? {
                transform: `scale(${endTurnHudScale})`,
                transformOrigin: 'bottom right' as const,
            } : {}),
        }
        : undefined;
    const endTurnQuotaBadgeClassName = isMobileViewport
        ? 'flex items-center gap-1 px-1.5 py-0.5 rounded border-2 shadow-md text-[10px] font-black whitespace-nowrap cursor-default'
        : 'flex items-center gap-1.5 px-2 py-1 rounded border-2 shadow-md text-xs font-black whitespace-nowrap cursor-default';
    const endTurnQuotaIconClassName = isMobileViewport ? 'w-3 h-3 fill-current shrink-0' : 'w-3.5 h-3.5 fill-current shrink-0';
    const endTurnQuotaExtraIconClassName = isMobileViewport
        ? 'w-3 h-3 fill-amber-300 shrink-0 drop-shadow-[0_0_2px_rgba(252,211,77,0.6)]'
        : 'w-3.5 h-3.5 fill-amber-300 shrink-0 drop-shadow-[0_0_2px_rgba(252,211,77,0.6)]';
    const floatingHintClassName = isMobileViewport
        ? 'absolute inset-x-0 flex justify-center pointer-events-auto'
        : 'fixed inset-x-0 flex justify-center pointer-events-auto';
    const floatingHintStyle = { zIndex: UI_Z_INDEX.hint, bottom: `${layout.floatingActionBottom}px` };
    const handActionChoiceStyle = {
        ...floatingHintStyle,
        bottom: `${layout.floatingActionBottom + (isMobileViewport ? 76 : 96)}px`,
    };
    const battlefieldBottomInset = layout.handAreaHeight;
    const battlefieldBaseTopPadding = `max(${layout.boardPaddingTop}px, calc(${layoutInlineSize((layout.minionCardWidth / 0.714) - 0.6, layout)} + 4px))`;
    const topFloatingBannerClassName = isMobileViewport
        ? 'absolute inset-x-0 z-30 flex justify-center pointer-events-none'
        : 'fixed inset-x-0 z-30 flex justify-center pointer-events-none';
    const duelBannerTopOffset = isMobileViewport ? 10 : 14;
    const stackedTopBannerGap = isMobileViewport ? 40 : 48;
    const turnNoticeClassName = isMobileViewport
        ? 'absolute inset-x-0 top-[5rem] z-30 flex justify-center pointer-events-none'
        : 'fixed inset-x-0 top-[6rem] z-30 flex justify-center pointer-events-none';
    const resolvePromptOptionLabel = useCallback((opt: { label: string; labelKey?: string; labelParams?: Record<string, string | number> }) => {
        if (typeof opt.labelKey === 'string') {
            return t(opt.labelKey, {
                ...(resolveI18nParams(opt.labelParams, t) ?? {}),
                defaultValue: resolveI18nKeys(opt.label, t),
            });
        }
        return resolveI18nKeys(opt.label, t);
    }, [t]);

    useEffect(() => {
        const anomalies = runtimeStateNormalization.anomalies;
        if (!core || anomalies.length === 0) return;

        const summarized = anomalies.slice(0, 8).map((item) => `${item.path}:${item.actual}`);
        const extraCount = anomalies.length - summarized.length;
        const summaryText = extraCount > 0 ? `${summarized.join(', ')} (+${extraCount})` : summarized.join(', ');
        const signature = `smashup-runtime-state-normalized:${summaryText}`;

        void reportClientAutoFeedbackOnce(signature, {
            content: `[auto][smashup-runtime-guard] 大杀四方运行时状态被强制规范化：${summaryText}`,
            autoReportKind: 'smashup-runtime-state-normalized',
            source: 'client-runtime-guard',
            gameId: 'smashup',
            gameName: 'smashup',
            playerId: playerID ?? rootPid,
            errorName: 'SmashUpRuntimeStateNormalized',
            errorMessage: `大杀四方运行时状态存在空数组合同破坏：${summaryText}`,
            errorSource: 'smashup.runtime_state_guard',
            stack: JSON.stringify({
                phase,
                turnNumber: core.turnNumber,
                anomalies,
            }),
        });
    }, [core, phase, playerID, rootPid, runtimeStateNormalization.anomalies]);
    
    // 更新选择的派系到 Context（游戏开始后）
    useEffect(() => {
        if (phase !== 'factionSelect') {
            const allFactions: string[] = [];
            for (const player of Object.values(corePlayers)) {
                if (player.factions) {
                    allFactions.push(...player.factions);
                }
            }
            const signature = Array.from(new Set(allFactions)).sort().join('|');
            if (signature === lastSyncedSelectedFactionsSignatureRef.current) {
                return;
            }
            lastSyncedSelectedFactionsSignatureRef.current = signature;
            setSelectedFactions(allFactions);
        }
    }, [phase, corePlayers, setSelectedFactions]);

    useEffect(() => {
        if (typeof document === 'undefined') {
            return;
        }

        const isLandscapeMobileShellViewport = isMobileViewport
            && runtimeViewport.width > runtimeViewport.height
            && runtimeViewport.width > 0
            && runtimeViewport.height > 0;
        if (!isLandscapeMobileShellViewport) {
            return;
        }

        const designWidth = phase === 'factionSelect' && core?.factionSelection
            ? SMASHUP_FACTION_SELECTION_SHELL_DESIGN_WIDTH
            : SMASHUP_MOBILE_BOARD_SHELL_DESIGN_WIDTH;
        const metrics = resolveRuntimeLayoutScaleMetrics(
            { width: runtimeViewport.width, height: runtimeViewport.height },
            designWidth,
        );
        const rootStyle = document.documentElement.style;
        rootStyle.setProperty('--mobile-board-shell-design-width', `${metrics.designWidth}px`);
        rootStyle.setProperty('--mobile-board-shell-scale', metrics.scale.toFixed(6));
        rootStyle.setProperty('--mobile-board-shell-inverse-scale', metrics.inverseScale.toFixed(6));
        rootStyle.setProperty('--mobile-board-shell-logical-height', `${metrics.logicalHeight.toFixed(3)}px`);
        rootStyle.setProperty('--mobile-board-shell-inline-unit', `${metrics.inlineUnit.toFixed(4)}px`);
        rootStyle.setProperty('--mobile-board-shell-block-unit', `${metrics.blockUnit.toFixed(4)}px`);
        rootStyle.setProperty('--mobile-layout-inline-unit', `${metrics.inlineUnit.toFixed(4)}px`);
        rootStyle.setProperty('--mobile-layout-block-unit', `${metrics.blockUnit.toFixed(4)}px`);
    }, [
        core?.factionSelection,
        isMobileViewport,
        phase,
        runtimeViewport.height,
        runtimeViewport.width,
    ]);
    
    // 多人局/观战时允许直接切到任意玩家的公开牌区，而不是只在“自己/首个对手”之间二选一。
    const [viewTargetPlayerId, setViewTargetPlayerId] = useState<string | null>(null);
    const opponentScoreTouchHandledAtRef = useRef(0);
    const defaultViewedPlayerId = isSpectator ? currentPid : (playerID ?? rootPid);
    const displayedDeckPlayerId = viewTargetPlayerId && corePlayers[viewTargetPlayerId]
        ? viewTargetPlayerId
        : defaultViewedPlayerId;
    const isAlternateView = displayedDeckPlayerId !== defaultViewedPlayerId;
    const displayedDeckPlayer = corePlayers[displayedDeckPlayerId];
    const setViewedPlayerId = useCallback((targetPlayerId: string | null) => {
        setViewTargetPlayerId((prev) => {
            if (!targetPlayerId || targetPlayerId === defaultViewedPlayerId) {
                return null;
            }
            return prev === targetPlayerId ? null : targetPlayerId;
        });
    }, [defaultViewedPlayerId]);
    const triggerAlternateViewFromTouch = useCallback((targetPlayerId: string) => {
        const now = Date.now();
        if (now - opponentScoreTouchHandledAtRef.current < 400) {
            return;
        }
        opponentScoreTouchHandledAtRef.current = now;
        setViewedPlayerId(targetPlayerId);
    }, [setViewedPlayerId]);
    
    // 根据视角模式选择显示的玩家数据
    // 重赛系统（通用 hook）
    const { overlayProps: endgameProps } = useEndgame({
        result: isGameOver || undefined,
        playerID,
        reset,
        matchData,
        isMultiplayer,
    });

    const [selectedCardUid, setSelectedCardUid] = useState<string | null>(null);
    const [spectatorSelectedHandCardUid, setSpectatorSelectedHandCardUid] = useState<string | null>(null);
    const [selectedCardMode, setSelectedCardMode] = useState<'minion' | 'minion-replacement' | 'action' | 'ongoing' | 'ongoing-minion' | 'action-minion' | 'hand-special' | null>(null);
    const [selectedDeckExtraCardUid, setSelectedDeckExtraCardUid] = useState<string | null>(null);
    const [selectedSetAsideTitanUid, setSelectedSetAsideTitanUid] = useState<string | null>(null);
    const [selectedFieldPromptSourceUid, setSelectedFieldPromptSourceUid] = useState<string | null>(null);
    const pendingReactionFieldTriggerSourceUidRef = useRef<string | null>(null);
    const [pendingFusionChoiceUid, setPendingFusionChoiceUid] = useState<string | null>(null);
    const [pendingHandActionChoiceUid, setPendingHandActionChoiceUid] = useState<string | null>(null);
    const [pendingHandActionSpecialMode, setPendingHandActionSpecialMode] = useState<'hand-special' | 'minion-replacement' | null>(null);
    const [discardSelection, setDiscardSelection] = useState<Set<string>>(new Set());
    const [meFirstPendingCard, setMeFirstPendingCard] = useState<MeFirstPendingCard | null>(null);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [endTurnCooldownUntil, setEndTurnCooldownUntil] = useState(0);
    const endTurnCooldownUntilRef = useRef(0);
    const [handDragPreview, setHandDragPreview] = useState<HandAreaDragPreview | null>(null);

    // 弃牌判断：抽牌阶段 + 是我的回合 + 手牌超限
    // 使用 useMemo 确保使用最新的依赖值（避免时序问题）
    const needDiscard = useMemo(() => {
        return phase === 'draw' && isMyTurn && !!myPlayer && myPlayer.hand.length > HAND_LIMIT;
    }, [phase, isMyTurn, myPlayer]);

    const discardCount = needDiscard && myPlayer ? myPlayer.hand.length - HAND_LIMIT : 0;

    // 弃牌堆可打出卡牌选项（仅在出牌阶段且是自己回合时计算）
    // 随从额度已满时，过滤掉消耗正常额度的选项（不消耗额度的额外打出仍然可用）
    // 但需要考虑基地限定额度和同名额度：如果有额度，则保留可以打到对应基地的选项
    const discardPlayOptions = useMemo(() => {
        if (!core || !isMyTurn || phase !== 'playCards' || !playerID) return [];
        const all = getDiscardPlayOptions(core, playerID);
        const globalQuotaFull = myPlayer ? myPlayer.minionsPlayed >= myPlayer.minionLimit : false;
        if (!globalQuotaFull) return all;

        // 全局额度已满，检查同名额度和基地限定额度
        const sameNameRemaining = myPlayer?.sameNameMinionRemaining ?? 0;
        const sameNameDefId = myPlayer?.sameNameMinionDefId;
        const baseQuota = myPlayer?.baseLimitedMinionQuota ?? {};
        const baseSameNameRequired = myPlayer?.baseLimitedSameNameRequired ?? {};
        const hasBaseQuota = Object.values(baseQuota).some(v => v > 0);

        return all.filter(opt => {
            // 不消耗正常额度的选项（额外打出）始终保留
            if (!opt.consumesNormalLimit) return true;
            // 同名额度可用时，检查 defId 是否匹配
            if (sameNameRemaining > 0) {
                // 尚未锁定 defId 或 defId 匹配时可用
                if (sameNameDefId === null || sameNameDefId === undefined || isSameNameDefId(opt.defId, sameNameDefId)) {
                    return true;
                }
            }
            // 消耗正常额度的选项：只有当有基地限定额度且可以打到对应基地时才保留
            if (!hasBaseQuota) return false;
            if (opt.allowedBaseIndices === 'all') {
                // 可以打到任意基地，检查是否有任何基地有额度
                return Object.keys(baseQuota).some(baseIdx => {
                    const idx = Number(baseIdx);
                    if (baseQuota[idx] <= 0) return false;
                    // 检查同名约束
                    if (baseSameNameRequired[idx]) {
                        // 必须与该基地上已有随从同名（运行时检查）
                        return true;
                    }
                    return true;
                });
            }
            // 只能打到特定基地，检查这些基地是否有额度
            return opt.allowedBaseIndices.some(baseIdx => {
                if ((baseQuota[baseIdx] ?? 0) <= 0) return false;
                // 检查同名约束
                if (baseSameNameRequired[baseIdx]) {
                    // 必须与该基地上已有随从同名（运行时检查）
                    return true;
                }
                return true;
            });
        });
    }, [core, isMyTurn, phase, playerID, myPlayer]);
    const discardSpecialOptions = useMemo(() => {
        if (!core || !isMyTurn || phase !== 'playCards' || !playerID) return [];
        return getDiscardSpecialOptions(core, playerID);
    }, [core, isMyTurn, phase, playerID]);
    const discardActionPlayOptions = useMemo(() => {
        if (!core || !isMyTurn || phase !== 'playCards' || !playerID) return [];
        return getDiscardActionPlayOptions(core, playerID);
    }, [core, isMyTurn, phase, playerID]);

    const deckExtraMinionOptions = useMemo(() => {
        if (!isMyTurn || phase !== 'playCards' || !playerID || !myPlayer) return [];
        const topCard = myPlayer.deck[0];
        if (!topCard || !isCardMinionLike(topCard)) return [];
        const entries = myPlayer.specificExtraMinionPlays ?? [];
        if (!entries.some(entry => entry.cardUid === topCard.uid)) return [];

        const allowedBaseIndices = coreBases
            .map((_base, baseIndex) => baseIndex)
            .filter(baseIndex => {
                const power = getMinionDef(topCard.defId)?.power ?? 0;
                if (!findSpecificExtraMinionPlay(myPlayer, {
                    cardUid: topCard.uid,
                    defId: topCard.defId,
                    baseIndex,
                    basePower: power,
                })) {
                    return false;
                }
                return validate(G, {
                    type: SU_COMMANDS.PLAY_MINION,
                    playerId: playerID,
                    payload: { cardUid: topCard.uid, baseIndex, fromDeck: true },
                }).valid;
            });
        if (allowedBaseIndices.length === 0) return [];

        const def = getCardDef(topCard.defId);
        return [{
            uid: topCard.uid,
            defId: topCard.defId,
            label: resolveCardName(def, t) || def?.name || topCard.defId,
            allowedBaseIndices,
        }];
    }, [G, coreBases, isMyTurn, myPlayer, phase, playerID, t]);

    const selectedDeckExtraOption = useMemo(
        () => deckExtraMinionOptions.find(option => option.uid === selectedDeckExtraCardUid) ?? null,
        [deckExtraMinionOptions, selectedDeckExtraCardUid],
    );

    const deckExtraDeployableBaseIndices = useMemo(
        () => new Set(selectedDeckExtraOption?.allowedBaseIndices ?? []),
        [selectedDeckExtraOption],
    );

    useEffect(() => {
        if (!selectedDeckExtraCardUid) return;
        if (deckExtraMinionOptions.some(option => option.uid === selectedDeckExtraCardUid)) return;
        setSelectedDeckExtraCardUid(null);
    }, [deckExtraMinionOptions, selectedDeckExtraCardUid]);

    // 手牌交互语义分流：
    // - direct: 当前手牌本体能承接的 hand prompt，由手牌区直接点击/多选确认
    // - overlay: 选项不全在当前手牌本体上，继续走 PromptOverlay
    const currentInteraction = G?.sys?.interaction?.current;
    const currentPrompt = useMemo(() => asSimpleChoice(currentInteraction), [currentInteraction]);
    const respondCurrentPrompt = useCallback((payload: Record<string, unknown>) => {
        if (!currentPrompt?.id) return;
        dispatch(INTERACTION_COMMANDS.RESPOND, {
            interactionId: currentPrompt.id,
            ...payload,
        });
    }, [currentPrompt?.id, dispatch]);
    const cancelCurrentPrompt = useCallback((reason?: string) => {
        if (!currentPrompt?.id) return;
        dispatch(INTERACTION_COMMANDS.CANCEL, {
            interactionId: currentPrompt.id,
            ...(reason ? { reason } : {}),
        });
    }, [currentPrompt?.id, dispatch]);
    const currentPromptData = currentInteraction?.data as Record<string, unknown> | undefined;
    const currentPromptTargetType = currentPromptData?.targetType;
    const shouldRenderPromptInOverlay = useMemo(() => shouldForceSmashUpPromptOverlay(currentPrompt), [currentPrompt]);
    const isCurrentPromptForPlayer = useMemo(() => {
        return isSmashUpPromptOwnedByPlayer({ currentPrompt, playerID });
    }, [currentPrompt, playerID]);
    const fieldSourceTargetPrompt = useMemo(() => {
        return buildFieldSourceTargetPromptModel({
            isCurrentPromptForPlayer,
            targetType: currentPromptData?.targetType,
            options: currentPrompt?.options,
        });
    }, [currentPrompt?.options, currentPromptData?.targetType, isCurrentPromptForPlayer]);
    const fieldSourceActionPrompt = useMemo(() => {
        return buildFieldSourceActionPromptModel({
            isCurrentPromptForPlayer,
            targetType: currentPromptData?.targetType,
            options: currentPrompt?.options,
        });
    }, [currentPrompt?.options, currentPromptData?.targetType, isCurrentPromptForPlayer]);
    const fieldSourceTargetSelection = useMemo(() => {
        return resolveFieldSourceTargetSelectionState(fieldSourceTargetPrompt, selectedFieldPromptSourceUid);
    }, [fieldSourceTargetPrompt, selectedFieldPromptSourceUid]);
    useEffect(() => {
        const pendingSourceUid = pendingReactionFieldTriggerSourceUidRef.current;
        if (!pendingSourceUid) return;
        if (fieldSourceTargetPrompt) {
            if (fieldSourceTargetPrompt.sourceTargetOptions.has(pendingSourceUid)) {
                setSelectedFieldPromptSourceUid(pendingSourceUid);
            }
            pendingReactionFieldTriggerSourceUidRef.current = null;
            return;
        }
        if (
            currentPrompt
            && currentPromptData?.sourceId !== 'smashup_reaction_choose'
            && currentPromptData?.targetType !== 'field-source-target'
        ) {
            pendingReactionFieldTriggerSourceUidRef.current = null;
        }
    }, [currentPrompt, currentPromptData?.sourceId, currentPromptData?.targetType, fieldSourceTargetPrompt]);
    const isFieldSourceTargetReady = fieldSourceTargetSelection.isReady;
    const selectedFieldSourceTargetEntry = fieldSourceTargetSelection.selectedEntry;
    const fieldSourceTargetExtraOptions = useMemo(() => {
        if (!fieldSourceTargetPrompt || !currentPrompt) return [];
        return getSmashUpDirectPromptExtraOptions(currentPrompt.options, 'field-source-target')
            .map(opt => ({
                ...opt,
                label: resolvePromptOptionLabel(opt),
            }));
    }, [currentPrompt, fieldSourceTargetPrompt, resolvePromptOptionLabel]);
    const fieldSourceActionExtraOptions = useMemo(() => {
        if (!fieldSourceActionPrompt || !currentPrompt) return [];
        return getSmashUpDirectPromptExtraOptions(currentPrompt.options, 'field-source-action')
            .map(opt => ({
                ...opt,
                label: resolvePromptOptionLabel(opt),
            }));
    }, [currentPrompt, fieldSourceActionPrompt, resolvePromptOptionLabel]);
    const fieldSourceTargetOptionIdsByBaseIndex = fieldSourceTargetSelection.targetOptionIdsByBaseIndex;
    const fieldSourceTargetOptionIdsByMinionUid = fieldSourceTargetSelection.targetOptionIdsByMinionUid;
    const fieldSourceTargetSelectableMinionUids = fieldSourceTargetSelection.selectableMinionUids;
    const fieldSourceTargetSelectableOngoingUids = fieldSourceTargetSelection.selectableOngoingUids;
    const fieldSourceTargetSelectableTitanUids = fieldSourceTargetSelection.selectableTitanUids;
    const fieldSourceActionOptionIdsBySourceUid = fieldSourceActionPrompt?.sourceOptionIdsByUid;
    const fieldSourceActionSelectableMinionUids = fieldSourceActionPrompt?.sourceMinionUids;
    const fieldSourceActionSelectableOngoingUids = fieldSourceActionPrompt?.sourceOngoingUids;
    const fieldSourceActionSelectableTitanUids = fieldSourceActionPrompt?.sourceTitanUids;
    const handPromptUiMode = useMemo(() => {
        return resolveSmashUpHandPromptUiMode({
            currentPrompt,
            playerID,
            targetType: currentPromptTargetType,
            hand: myPlayer?.hand,
        });
    }, [currentPrompt, currentPromptTargetType, myPlayer?.hand, playerID]);
    const isDirectHandSelectPrompt = handPromptUiMode === 'direct';
    const isReactionChoicePrompt = currentPrompt?.sourceId === 'smashup_reaction_choose';
    const reactionHandTriggerOptions = useMemo(() => {
        const optionIds = new Set<string>();
        const optionIdsByCardUid = new Map<string, string>();
        if (!isReactionChoicePrompt || !isCurrentPromptForPlayer || !currentPrompt || !myPlayer || !core) {
            return { optionIds, optionIdsByCardUid };
        }
        return getReactionHandTriggerOptions(currentPrompt.options, core.triggerQueue ?? [], myPlayer.hand);
    }, [core?.triggerQueue, currentPrompt, isCurrentPromptForPlayer, isReactionChoicePrompt, myPlayer]);
    const reactionChoicePlayableCardUids = useMemo<Set<string>>(() => {
        const result = new Set<string>(reactionHandTriggerOptions.optionIdsByCardUid.keys());
        if (!isReactionChoicePrompt || !isCurrentPromptForPlayer || !currentPrompt) return result;
        for (const opt of currentPrompt.options) {
            if (opt.disabled) continue;
            if (isSmashUpReactionHandPlayValue(opt.value)) {
                result.add(opt.value.cardUid);
            }
        }
        return result;
    }, [currentPrompt, isCurrentPromptForPlayer, isReactionChoicePrompt, reactionHandTriggerOptions]);
    const reactionChoiceTargetStateByCardUid = useMemo<Map<string, {
        baseIndices: Set<number>;
        minionUids: Set<string>;
        hasUntargetedAction: boolean;
    }>>(() => {
        const result = new Map<string, {
            baseIndices: Set<number>;
            minionUids: Set<string>;
            hasUntargetedAction: boolean;
        }>();
        if (!isReactionChoicePrompt || !isCurrentPromptForPlayer || !currentPrompt) return result;

        for (const opt of currentPrompt.options) {
            if (opt.disabled || !isSmashUpReactionHandPlayValue(opt.value)) continue;
            const entry = result.get(opt.value.cardUid) ?? {
                baseIndices: new Set<number>(),
                minionUids: new Set<string>(),
                hasUntargetedAction: false,
            };
            const baseIndex = getSmashUpReactionChoiceBaseIndex(opt.value);
            if (typeof baseIndex === 'number') {
                entry.baseIndices.add(baseIndex);
            }
            const targetMinionUid = getSmashUpReactionChoiceTargetMinionUid(opt.value);
            if (targetMinionUid) {
                entry.minionUids.add(targetMinionUid);
            }
            if (opt.value.kind === 'play_action' && typeof baseIndex !== 'number' && !targetMinionUid) {
                entry.hasUntargetedAction = true;
            }
            result.set(opt.value.cardUid, entry);
        }

        return result;
    }, [currentPrompt, isCurrentPromptForPlayer, isReactionChoicePrompt]);
    const selectedReactionChoiceTargetState = useMemo(() => {
        if (!selectedCardUid) return undefined;
        return reactionChoiceTargetStateByCardUid.get(selectedCardUid);
    }, [reactionChoiceTargetStateByCardUid, selectedCardUid]);
    const reactionChoiceDisabledCardUids = useMemo<Set<string> | undefined>(() => {
        if (!isReactionChoicePrompt || !isCurrentPromptForPlayer || !myPlayer) return undefined;
        const disabled = new Set<string>();
        for (const card of myPlayer.hand) {
            if (!reactionChoicePlayableCardUids.has(card.uid)) {
                disabled.add(card.uid);
            }
        }
        return disabled.size > 0 ? disabled : undefined;
    }, [isCurrentPromptForPlayer, isReactionChoicePrompt, myPlayer, reactionChoicePlayableCardUids]);
    const findReactionPlayOptionId = useCallback((params: {
        kind: 'play_action' | 'play_minion';
        cardUid: string;
        baseIndex?: number;
        targetMinionUid?: string;
    }): string | undefined => {
        if (currentPrompt?.sourceId !== 'smashup_reaction_choose') return undefined;
        const option = currentPrompt.options.find(opt => {
            if (opt.disabled) return false;
            return matchesSmashUpReactionHandPlayTarget(opt.value, params);
        });
        return option?.id;
    }, [currentPrompt]);
    const respondReactionPlayOption = useCallback((params: {
        kind: 'play_action' | 'play_minion';
        cardUid: string;
        baseIndex?: number;
        targetMinionUid?: string;
    }): boolean => {
        const optionId = findReactionPlayOptionId(params);
        if (!optionId) return false;
        respondCurrentPrompt({ optionId });
        return true;
    }, [findReactionPlayOptionId, respondCurrentPrompt]);

    // 手牌交互中不可选的 uid 集合（置灰）
    // 框架层已支持通用刷新（所有交互自动刷新），此处只处理明确禁用的选项
    const handPromptCardState = useMemo(() => {
        if (!currentPrompt || !myPlayer) {
            return { selectableCardUids: new Set<string>(), disabledCardUids: undefined as Set<string> | undefined };
        }
        return getSmashUpDirectHandPromptCardState({
            currentPrompt,
            playerID,
            targetType: currentPromptTargetType,
            hand: myPlayer.hand,
        });
    }, [currentPrompt, currentPromptTargetType, myPlayer, playerID]);
    const handPromptSelectableUids = handPromptCardState.selectableCardUids;
    const handPromptDisabledUids = handPromptCardState.disabledCardUids;

    const handPromptTitanUids = useMemo<Set<string>>(() => {
        if (!isDirectHandSelectPrompt || !currentPrompt) return new Set();
        const titanUids = new Set<string>();
        for (const opt of currentPrompt.options) {
            const val = opt.value as CardOrTitanChoiceValue | undefined;
            if (val?.titanUid) titanUids.add(val.titanUid);
        }
        return titanUids;
    }, [isDirectHandSelectPrompt, currentPrompt]);

    const reactionTitanTriggerOptionIdsByUid = useMemo<Map<string, string>>(() => {
        const result = new Map<string, string>();
        if (!isCurrentPromptForPlayer || !currentPrompt) return result;
        if (currentPrompt.sourceId !== 'smashup_reaction_choose') return result;

        if (!core) return result;
        const queuedTriggers = core.triggerQueue ?? [];
        for (const opt of currentPrompt.options) {
            const val = opt.value as { kind?: string; triggerId?: string } | undefined;
            if (val?.kind !== 'trigger' || !val.triggerId) continue;
            const trigger = queuedTriggers.find(candidate => candidate.id === val.triggerId);
            if (!trigger || trigger.resolutionClass !== 'optional' || !trigger.sourceCardUid) continue;
            const titan = coreTitans.find(candidate => candidate.uid === trigger.sourceCardUid);
            if (!titan) continue;
            result.set(titan.uid, opt.id);
        }
        return result;
    }, [core?.triggerQueue, coreTitans, currentPrompt, isCurrentPromptForPlayer]);

    const reactionFieldTriggerSourceOptions = useMemo(() => {
        const result = {
            optionIds: new Set<string>(),
            optionIdsByBaseIndex: new Map<number, string>(),
            optionIdsByMinionUid: new Map<string, string>(),
            optionIdsByOngoingUid: new Map<string, string>(),
            optionIdsByTitanUid: new Map<string, string>(),
            sourceByOptionId: new Map<string, { kind: 'base' | 'minion' | 'ongoing' | 'titan'; key: string | number }>(),
        };
        if (!isCurrentPromptForPlayer || !currentPrompt) return result;
        if (currentPrompt.sourceId !== 'smashup_reaction_choose') return result;

        const candidates: Array<{
            optionId: string;
            kind: 'base' | 'minion' | 'ongoing' | 'titan';
            key: string | number;
        }> = [];
        if (!core) return result;
        const queuedTriggers = core.triggerQueue ?? [];

        for (const opt of currentPrompt.options) {
            if (opt.disabled) continue;
            const val = opt.value as { kind?: string; triggerId?: string } | undefined;
            if (val?.kind !== 'trigger' || !val.triggerId) continue;
            const trigger = queuedTriggers.find(candidate => candidate.id === val.triggerId);
            if (!trigger || trigger.resolutionClass !== 'optional') continue;

            if (trigger.sourceCardUid) {
                let mapped = false;
                for (const base of coreBases) {
                    if (base.minions.some(minion => minion.uid === trigger.sourceCardUid)) {
                        candidates.push({ optionId: opt.id, kind: 'minion', key: trigger.sourceCardUid });
                        mapped = true;
                        break;
                    }
                    if (base.ongoingActions.some(action => action.uid === trigger.sourceCardUid)) {
                        candidates.push({ optionId: opt.id, kind: 'ongoing', key: trigger.sourceCardUid });
                        mapped = true;
                        break;
                    }
                    if (base.minions.some(minion => minion.attachedActions?.some(action => action.uid === trigger.sourceCardUid))) {
                        candidates.push({ optionId: opt.id, kind: 'ongoing', key: trigger.sourceCardUid });
                        mapped = true;
                        break;
                    }
                }
                if (mapped) continue;

                const titan = coreTitans.find(candidate => candidate.uid === trigger.sourceCardUid);
                if (titan) {
                    candidates.push({ optionId: opt.id, kind: 'titan', key: titan.uid });
                    continue;
                }
            }

            const sourceBaseIndex = trigger.sourceBaseIndex ?? trigger.baseIndex;
            if (
                typeof sourceBaseIndex === 'number'
                && coreBases[sourceBaseIndex]?.defId === trigger.sourceDefId
                && getBaseDef(trigger.sourceDefId)
            ) {
                candidates.push({ optionId: opt.id, kind: 'base', key: sourceBaseIndex });
            }
        }

        const sourceCounts = new Map<string, number>();
        for (const candidate of candidates) {
            const key = `${candidate.kind}:${String(candidate.key)}`;
            sourceCounts.set(key, (sourceCounts.get(key) ?? 0) + 1);
        }

        for (const candidate of candidates) {
            const uniqueKey = `${candidate.kind}:${String(candidate.key)}`;
            if (sourceCounts.get(uniqueKey) !== 1) continue;
            result.optionIds.add(candidate.optionId);
            if (candidate.kind === 'base') {
                result.optionIdsByBaseIndex.set(candidate.key as number, candidate.optionId);
            } else if (candidate.kind === 'minion') {
                result.optionIdsByMinionUid.set(candidate.key as string, candidate.optionId);
            } else if (candidate.kind === 'ongoing') {
                result.optionIdsByOngoingUid.set(candidate.key as string, candidate.optionId);
            } else {
                result.optionIdsByTitanUid.set(candidate.key as string, candidate.optionId);
            }
            result.sourceByOptionId.set(candidate.optionId, { kind: candidate.kind, key: candidate.key });
        }

        return result;
    }, [core?.triggerQueue, coreBases, coreTitans, currentPrompt, isCurrentPromptForPlayer]);

    const reactionTitanPromptUids = useMemo(
        () => new Set(reactionTitanTriggerOptionIdsByUid.keys()),
        [reactionTitanTriggerOptionIdsByUid],
    );
    const isTitanReactionPrompt = useMemo(() => {
        if (!currentPrompt || reactionTitanTriggerOptionIdsByUid.size === 0) return false;
        const nonPassOptions = currentPrompt.options.filter(opt => {
            const val = opt.value as { kind?: string } | undefined;
            return val?.kind !== 'pass';
        });
        return nonPassOptions.length > 0 && nonPassOptions.every(opt => {
            const val = opt.value as { kind?: string; triggerId?: string } | undefined;
            if (val?.kind !== 'trigger' || !val.triggerId) return false;
            return [...reactionTitanTriggerOptionIdsByUid.values()].includes(opt.id);
        });
    }, [currentPrompt, reactionTitanTriggerOptionIdsByUid]);
    const reactionTitanExtraOptions = useMemo(() => {
        if (!isTitanReactionPrompt || !currentPrompt) return [];
        return currentPrompt.options.filter(opt => {
            const val = opt.value as { kind?: string } | undefined;
            return val?.kind === 'pass';
        }).map(opt => ({
            ...opt,
            label: resolvePromptOptionLabel(opt),
        }));
    }, [currentPrompt, isTitanReactionPrompt, resolvePromptOptionLabel]);

    const titanPromptBaseSelection = useMemo(() => {
        if (!isCurrentPromptForPlayer || !currentPrompt || currentPromptTargetType !== 'base') return null;
        if (!currentPrompt.sourceId?.startsWith('titan_')) return null;

        const continuation = currentPromptData?.continuationContext as { titanUid?: unknown } | undefined;
        if (typeof continuation?.titanUid !== 'string') return null;

        const titan = coreTitans.find(candidate => candidate.uid === continuation.titanUid);
        if (!titan || titan.location.zone !== 'setaside') return null;

        const baseIndices = new Set<number>();
        for (const opt of currentPrompt.options) {
            if (opt.disabled) continue;
            const val = opt.value as { baseIndex?: unknown } | undefined;
            if (typeof val?.baseIndex === 'number' && val.baseIndex >= 0) {
                baseIndices.add(val.baseIndex);
            }
        }
        if (baseIndices.size === 0) return null;

        return { titanUid: continuation.titanUid, baseIndices };
    }, [coreTitans, currentPrompt, currentPromptData, currentPromptTargetType, isCurrentPromptForPlayer]);

    const reactionChoiceExtraOptions = useMemo(() => {
        if (!isReactionChoicePrompt || !isCurrentPromptForPlayer || !currentPrompt) return [];
        return currentPrompt.options.filter(opt => !reactionFieldTriggerSourceOptions.optionIds.has(opt.id) && !reactionHandTriggerOptions.optionIds.has(opt.id) && !isSmashUpReactionHandPlayValue(opt.value) && !isFieldSourceTargetValue(opt.value) && !isFieldSourceActionValue(opt.value)).map(opt => ({
            ...opt,
            label: resolvePromptOptionLabel(opt),
        }));
    }, [currentPrompt, isCurrentPromptForPlayer, isReactionChoicePrompt, reactionFieldTriggerSourceOptions.optionIds, reactionHandTriggerOptions.optionIds, resolvePromptOptionLabel]);

    // 手牌选择中的非手牌选项（如"跳过"/"完成"），需要作为浮动按钮显示
    const handSelectExtraOptions = useMemo(() => {
        if (!isDirectHandSelectPrompt || !currentPrompt) return [];
        return getSmashUpDirectPromptExtraOptions(currentPrompt.options, 'hand').map(opt => ({
            ...opt,
            label: resolvePromptOptionLabel(opt),
        }));
    }, [isDirectHandSelectPrompt, currentPrompt, resolvePromptOptionLabel]);

    // 基地选择交互检测：当前 interaction 的选项包含有效 baseIndex 时，用基地区直接点击选择
    const isBaseSelectPrompt = useMemo(() => {
        if (titanPromptBaseSelection) return false;
        if (!isCurrentPromptForPlayer || !currentPrompt || shouldRenderPromptInOverlay) return false;
        // 多选交互不走棋盘点击模式，交给 PromptOverlay 卡牌多选面板处理
        if (currentPrompt.multi) return false;
        return currentPromptData?.targetType === 'base';
    }, [currentPrompt, currentPromptData, isCurrentPromptForPlayer, shouldRenderPromptInOverlay, titanPromptBaseSelection]);

    const _baseSelectPromptTitle = isBaseSelectPrompt && currentPrompt ? currentPrompt.title : '';

    // 可选基地索引集合（只高亮候选基地，baseIndex≥0）
    const selectableBaseIndices = useMemo<Set<number>>(() => {
        if (!isBaseSelectPrompt || !currentPrompt) return new Set();
        const indices = new Set<number>();
        for (const opt of currentPrompt.options) {
            if (opt.disabled) continue;
            const val = opt.value as { baseIndex?: number } | undefined;
            if (val != null && typeof val.baseIndex === 'number' && val.baseIndex >= 0) {
                indices.add(val.baseIndex);
            }
        }
        return indices;
    }, [isBaseSelectPrompt, currentPrompt]);

    // 基地选择中的非基地选项（如"完成"/"跳过"），需要作为浮动按钮显示
    const baseSelectExtraOptions = useMemo(() => {
        if (!isBaseSelectPrompt || !currentPrompt) return [];
        return getSmashUpDirectPromptExtraOptions(currentPrompt.options, 'base').map(opt => ({
            ...opt,
            label: resolvePromptOptionLabel(opt),
        }));
    }, [isBaseSelectPrompt, currentPrompt, resolvePromptOptionLabel]);

    // 埋葬牌选择交互检测：generic 交互中的卡牌选项全部映射到场上的埋葬牌
    const isBuriedSelectPrompt = useMemo(() => {
        if (!isCurrentPromptForPlayer || !currentPrompt) return false;
        const data = currentInteraction?.data as Record<string, unknown> | undefined;
        if (data?.targetType !== 'generic') return false;

        let buriedOptionCount = 0;
        for (const opt of currentPrompt.options) {
            const val = opt.value as BuriedPromptOptionValue | undefined;
            if (!val) return false;
            if (val.skip === true || val.done === true) continue;
            if (typeof val.cardUid !== 'string' || typeof val.baseIndex !== 'number' || val.baseIndex < 0) {
                return false;
            }
            const buriedCards = coreBases[val.baseIndex]?.buriedCards ?? [];
            if (!buriedCards.some(card => card.uid === val.cardUid)) {
                return false;
            }
            buriedOptionCount += 1;
        }

        return buriedOptionCount > 0;
    }, [coreBases, currentInteraction, currentPrompt, isCurrentPromptForPlayer]);

    const buriedPromptOptionsByUid = useMemo(() => {
        const optionsByUid = new Map<string, { optionId: string; disabled: boolean }>();
        if (!isBuriedSelectPrompt || !currentPrompt) return optionsByUid;
        for (const opt of currentPrompt.options) {
            const val = opt.value as BuriedPromptOptionValue | undefined;
            if (!val?.cardUid || typeof val.baseIndex !== 'number' || val.baseIndex < 0) continue;
            optionsByUid.set(val.cardUid, { optionId: opt.id, disabled: !!opt.disabled });
        }
        return optionsByUid;
    }, [isBuriedSelectPrompt, currentPrompt]);

    const selectableBuriedCardUids = useMemo<Set<string>>(() => {
        const uids = new Set<string>();
        if (!isBuriedSelectPrompt || !currentPrompt) return uids;
        for (const opt of currentPrompt.options) {
            const val = opt.value as BuriedPromptOptionValue | undefined;
            if (opt.disabled || val?.skip === true || val?.done === true) continue;
            if (typeof val?.cardUid === 'string') {
                uids.add(val.cardUid);
            }
        }
        return uids;
    }, [isBuriedSelectPrompt, currentPrompt]);

    const buriedSelectExtraOptions = useMemo(() => {
        if (!isBuriedSelectPrompt || !currentPrompt) return [];
        return getSmashUpDirectPromptExtraOptions(currentPrompt.options, 'buried').map(opt => ({
            ...opt,
            label: resolvePromptOptionLabel(opt),
        }));
    }, [isBuriedSelectPrompt, currentPrompt, resolvePromptOptionLabel]);

    const isMultiBuriedSelect = useMemo(() => {
        return isBuriedSelectPrompt && !!currentPrompt?.multi;
    }, [isBuriedSelectPrompt, currentPrompt]);

    // 随从选择交互检测：targetType === 'minion' 或有随从选项（跳过选项不影响判断）
    const isMinionSelectPrompt = useMemo(() => {
        if (!isCurrentPromptForPlayer || !currentPrompt || shouldRenderPromptInOverlay) return false;
        const data = currentInteraction?.data as Record<string, unknown> | undefined;
        return data?.targetType === 'minion';
    }, [currentInteraction, currentPrompt, isCurrentPromptForPlayer, shouldRenderPromptInOverlay]);

    // 怪物选择交互直接复用基地下方的怪物行，避免同一只怪物同时出现在棋盘和中央卡牌弹窗。
    // `monster` 是怪物专用目标类型，`generic` 是历史兼容格式，两者都必须走场上怪物本体。
    const isMonsterSelectPrompt = useMemo(() => {
        if (!isCurrentPromptForPlayer || !currentPrompt) return false;
        const data = currentInteraction?.data as Record<string, unknown> | undefined;
        if (data?.targetType !== 'generic' && data?.targetType !== 'monster') return false;

        let monsterOptionCount = 0;
        for (const option of currentPrompt.options) {
            if (option.disabled) continue;
            const value = option.value as { monsterUid?: unknown; baseIndex?: unknown; skip?: unknown; done?: unknown } | undefined;
            if (value?.skip === true || value?.done === true) continue;
            if (typeof value?.monsterUid !== 'string' || typeof value.baseIndex !== 'number' || value.baseIndex < 0) {
                return false;
            }
            const monster = coreBases[value.baseIndex]?.monsters?.find(candidate => candidate.uid === value.monsterUid);
            if (!monster) return false;
            monsterOptionCount += 1;
        }
        return monsterOptionCount > 0;
    }, [coreBases, currentInteraction, currentPrompt, isCurrentPromptForPlayer]);

    const selectableMonsterUids = useMemo<Set<string>>(() => {
        if (!isMonsterSelectPrompt || !currentPrompt) return new Set();
        const uids = new Set<string>();
        for (const option of currentPrompt.options) {
            if (option.disabled) continue;
            const value = option.value as { monsterUid?: unknown; skip?: unknown; done?: unknown } | undefined;
            if (value?.skip === true || value?.done === true) continue;
            if (typeof value?.monsterUid === 'string') uids.add(value.monsterUid);
        }
        return uids;
    }, [currentPrompt, isMonsterSelectPrompt]);

    // 可选随从 UID 集合（只高亮候选随从，排除跳过选项）
    const selectableMinionUids = useMemo<Set<string>>(() => {
        if (!isMinionSelectPrompt || !currentPrompt) return new Set();
        const uids = new Set<string>();
        for (const opt of currentPrompt.options) {
            if (opt.disabled) continue;
            const val = opt.value as { minionUid?: string; skip?: boolean } | undefined;
            // 排除跳过选项（不高亮）
            if (val?.skip === true) continue;
            if (val?.minionUid) uids.add(val.minionUid);
        }
        return uids;
    }, [isMinionSelectPrompt, currentPrompt]);

    const getBaseLimitedQuotaMeta = useCallback((player: SmashUpCore['players'][string], baseIndex: number) => {
        const baseDef = getBaseDef(coreBases[baseIndex]?.defId);
        const baseName = baseDef?.name
            ? t(`cards.${baseDef.id}.name`, { defaultValue: baseDef.name })
            : `#${baseIndex + 1}`;
        const sameNameRequired = player.baseLimitedSameNameRequired?.[baseIndex] === true;
        const requiredDefId = player.baseLimitedSameNameDefId?.[baseIndex];
        const requiredMinionDef = requiredDefId ? getMinionDef(requiredDefId) : undefined;
        const requiredName = requiredDefId
            ? t(`cards.${requiredDefId}.name`, { defaultValue: requiredMinionDef?.name ?? requiredDefId })
            : null;
        const maxPowerCap = getMaxRemainingBaseLimitedPowerQuota(player, baseIndex);

        return {
            baseName,
            sameNameRequired,
            requiredName,
            maxPowerCap,
        };
    }, [coreBases, t]);

    const formatBaseLimitedQuotaLabel = useCallback((player: SmashUpCore['players'][string], baseIndex: number, count: number) => {
        const meta = getBaseLimitedQuotaMeta(player, baseIndex);
        const constraints: string[] = [];
        if (meta.sameNameRequired) {
            constraints.push(meta.requiredName
                ? t('ui.base_limited_same_name_exact', {
                    name: meta.requiredName,
                })
                : t('ui.base_limited_same_name_generic'));
        }
        if (meta.maxPowerCap !== undefined) {
            constraints.push(t('ui.minion_power_cap', {
                max: meta.maxPowerCap,
            }));
        }

        const suffix = constraints.length > 0 ? `（${constraints.join('，')}）` : '';
        return `+${count} → ${meta.baseName}${suffix}`;
    }, [getBaseLimitedQuotaMeta, t]);

    // 随从选择中的非随从选项（如"跳过"/"完成"），需要作为浮动按钮显示
    const minionSelectExtraOptions = useMemo(() => {
        if (!isMinionSelectPrompt || !currentPrompt) return [];
        return getSmashUpDirectPromptExtraOptions(currentPrompt.options, 'minion').map(opt => ({
            ...opt,
            label: resolvePromptOptionLabel(opt),
        }));
    }, [isMinionSelectPrompt, currentPrompt, resolvePromptOptionLabel]);

    // 持续行动卡选择交互检测：targetType === 'ongoing'
    const isOngoingSelectPrompt = useMemo(() => {
        if (!isCurrentPromptForPlayer || !currentPrompt) return false;
        const data = currentInteraction?.data as Record<string, unknown> | undefined;
        return data?.targetType === 'ongoing';
    }, [currentInteraction, currentPrompt, isCurrentPromptForPlayer]);

    const isBoardSelectPrompt = useMemo(() => {
        if (!isCurrentPromptForPlayer || !currentPrompt) return false;
        const data = currentInteraction?.data as Record<string, unknown> | undefined;
        return data?.targetType === 'board';
    }, [currentInteraction, currentPrompt, isCurrentPromptForPlayer]);

    // 多选随从模式检测
    const isMultiMinionSelect = useMemo(() => {
        return isMinionSelectPrompt && !!currentPrompt?.multi;
    }, [isMinionSelectPrompt, currentPrompt]);

    const isMultiOngoingSelect = useMemo(() => {
        return isOngoingSelectPrompt && !!currentPrompt?.multi;
    }, [isOngoingSelectPrompt, currentPrompt]);

    const isMultiBoardSelect = useMemo(() => {
        return isBoardSelectPrompt && !!currentPrompt?.multi;
    }, [isBoardSelectPrompt, currentPrompt]);

    // 多选交互模式：已选中的 optionId 集合
    const [multiSelectedOptionIds, setMultiSelectedOptionIds] = useState<Set<string>>(new Set());

    // 多选交互模式：约束
    const multiMinionConstraints = useMemo(() => {
        if (!currentPrompt?.multi) {
            return { min: 0, max: Infinity };
        }
        const multi = currentPrompt.multi as { min?: number; max?: number };
        return { min: multi.min ?? 0, max: multi.max ?? Infinity };
    }, [currentPrompt]);
    const hasValidMultiSelection = hasDistinctSelectionValues(
        (currentPrompt?.options ?? []).filter(option => multiSelectedOptionIds.has(option.id)),
        currentPrompt?.multi?.distinctValueKeys,
    );
    const isMultiDirectHandSelect = isDirectHandSelectPrompt
        && !!currentPrompt?.multi
        && multiMinionConstraints.max !== 1;

    // 多选随从已选中的 UID 集合（用于 BaseZone 高亮已选随从）
    const multiSelectedMinionUids = useMemo<Set<string>>(() => {
        if (!currentPrompt?.multi) return new Set();
        const uids = new Set<string>();
        for (const optId of multiSelectedOptionIds) {
            const opt = currentPrompt?.options.find(o => o.id === optId);
            const val = opt?.value as { minionUid?: string; cardUid?: string; targetType?: string } | undefined;
            const minionUid = val?.minionUid ?? (val?.targetType === 'minion' ? val.cardUid : undefined);
            if (minionUid) uids.add(minionUid);
        }
        return uids;
    }, [multiSelectedOptionIds, currentPrompt]);

    const multiSelectedOngoingUids = useMemo<Set<string>>(() => {
        if (!currentPrompt?.multi) return new Set();
        const uids = new Set<string>();
        for (const optId of multiSelectedOptionIds) {
            const opt = currentPrompt?.options.find(o => o.id === optId);
            const val = opt?.value as { cardUid?: string } | undefined;
            if (val?.cardUid) uids.add(val.cardUid);
        }
        return uids;
    }, [multiSelectedOptionIds, currentPrompt]);

    const multiSelectedHandCardUids = useMemo<Set<string>>(() => {
        if (!isMultiDirectHandSelect || !currentPrompt) return new Set();
        const uids = new Set<string>();
        for (const optId of multiSelectedOptionIds) {
            const opt = currentPrompt.options.find(o => o.id === optId);
            const val = opt?.value as { cardUid?: string } | undefined;
            if (val?.cardUid) uids.add(val.cardUid);
        }
        return uids;
    }, [isMultiDirectHandSelect, multiSelectedOptionIds, currentPrompt]);

    const handAreaCards = useMemo(() => {
        return isDirectHandSelectPrompt && !isSpectator
            ? (myPlayer?.hand ?? [])
            : (displayedDeckPlayer?.hand ?? []);
    }, [
        displayedDeckPlayer?.hand,
        isDirectHandSelectPrompt,
        isSpectator,
        myPlayer?.hand,
    ]);
    const multiSelectedBuriedCardUids = useMemo<Set<string>>(() => {
        if (!isMultiBuriedSelect) return new Set();
        const uids = new Set<string>();
        for (const optId of multiSelectedOptionIds) {
            const opt = currentPrompt?.options.find(o => o.id === optId);
            const val = opt?.value as BuriedPromptOptionValue | undefined;
            if (val?.cardUid) uids.add(val.cardUid);
        }
        return uids;
    }, [isMultiBuriedSelect, multiSelectedOptionIds, currentPrompt]);

    // 可选持续行动卡 UID 集合（高亮候选行动卡）
    const selectableOngoingUids = useMemo<Set<string>>(() => {
        if (!isOngoingSelectPrompt || !currentPrompt) return new Set();
        const uids = new Set<string>();
        for (const opt of currentPrompt.options) {
            const val = opt.value as { cardUid?: string; skip?: boolean } | undefined;
            if (val?.skip === true) continue;
            if (val?.cardUid) uids.add(val.cardUid);
        }
        return uids;
    }, [isOngoingSelectPrompt, currentPrompt]);

    const boardSelectableMinionUids = useMemo<Set<string>>(() => {
        if (!isBoardSelectPrompt || !currentPrompt) return new Set();
        const uids = new Set<string>();
        for (const opt of currentPrompt.options) {
            const val = opt.value as { minionUid?: string; cardUid?: string; targetType?: string; skip?: boolean } | undefined;
            if (val?.skip === true) continue;
            const minionUid = val?.minionUid ?? (val?.targetType === 'minion' ? val.cardUid : undefined);
            if (minionUid) uids.add(minionUid);
        }
        return uids;
    }, [isBoardSelectPrompt, currentPrompt]);

    const boardSelectableOngoingUids = useMemo<Set<string>>(() => {
        if (!isBoardSelectPrompt || !currentPrompt) return new Set();
        const uids = new Set<string>();
        for (const opt of currentPrompt.options) {
            const val = opt.value as { cardUid?: string; skip?: boolean } | undefined;
            if (val?.skip === true) continue;
            if (val?.cardUid) uids.add(val.cardUid);
        }
        return uids;
    }, [isBoardSelectPrompt, currentPrompt]);

    // 持续行动卡选择中的非行动卡选项（如"跳过"），需要作为浮动按钮显示
    const ongoingSelectExtraOptions = useMemo(() => {
        if (!isOngoingSelectPrompt || !currentPrompt) return [];
        return getSmashUpDirectPromptExtraOptions(currentPrompt.options, 'ongoing').map(opt => ({
            ...opt,
            label: resolvePromptOptionLabel(opt),
        }));
    }, [isOngoingSelectPrompt, currentPrompt, resolvePromptOptionLabel]);

    const boardSelectExtraOptions = useMemo(() => {
        if (!isBoardSelectPrompt || !currentPrompt) return [];
        return getSmashUpDirectPromptExtraOptions(currentPrompt.options, 'board').map(opt => ({
            ...opt,
            label: resolvePromptOptionLabel(opt),
        }));
    }, [isBoardSelectPrompt, currentPrompt, resolvePromptOptionLabel]);

    // 响应窗口状态判断（meFirst 或 afterScoring）
    const reactionWindow = useMemo(() => getSmashUpReactionWindowPresentation(G), [G]);
    const isMeFirstResponse = useMemo(() => {
        return reactionWindow?.windowType === 'meFirst' && playerID === reactionWindow.activePlayerId;
    }, [reactionWindow, playerID]);

    const isAfterScoringResponse = useMemo(() => {
        return reactionWindow?.windowType === 'afterScoring' && playerID === reactionWindow.activePlayerId;
    }, [reactionWindow, playerID]);

    // 交互驱动的选择提示标题（基地/随从/手牌/行动卡选择统一）
    const interactionSelectTitle = useMemo(() => {
        let raw = '';
        if (isBaseSelectPrompt && currentPrompt) raw = currentPrompt.title;
        else if (isBuriedSelectPrompt && currentPrompt) raw = currentPrompt.title;
        else if ((isMinionSelectPrompt || fieldSourceTargetPrompt || fieldSourceActionPrompt) && currentPrompt) raw = currentPrompt.title;
        else if (isMonsterSelectPrompt && currentPrompt) raw = currentPrompt.title;
        else if (isDirectHandSelectPrompt && currentPrompt) raw = currentPrompt.title;
        else if (isOngoingSelectPrompt && currentPrompt) raw = currentPrompt.title;
        else if (isBoardSelectPrompt && currentPrompt) raw = currentPrompt.title;
        else if (isTitanReactionPrompt) raw = 'ui.titan_reaction_click_prompt';
        return raw
            ? resolvePromptText(raw, currentPrompt?.titleKey, currentPrompt?.titleParams, t)
            : '';
    }, [isBaseSelectPrompt, isBuriedSelectPrompt, isMinionSelectPrompt, fieldSourceTargetPrompt, fieldSourceActionPrompt, isMonsterSelectPrompt, isDirectHandSelectPrompt, isOngoingSelectPrompt, isBoardSelectPrompt, isTitanReactionPrompt, currentPrompt, t]);

    const interactionSelectSubtitle = useMemo(() => {
        let raw = '';
        if (isBaseSelectPrompt && currentPrompt) raw = currentPrompt.subtitle ?? '';
        else if (isBuriedSelectPrompt && currentPrompt) raw = currentPrompt.subtitle ?? '';
        else if ((isMinionSelectPrompt || fieldSourceTargetPrompt || fieldSourceActionPrompt) && currentPrompt) raw = currentPrompt.subtitle ?? '';
        else if (isMonsterSelectPrompt && currentPrompt) raw = currentPrompt.subtitle ?? '';
        else if (isDirectHandSelectPrompt && currentPrompt) raw = currentPrompt.subtitle ?? '';
        else if (isOngoingSelectPrompt && currentPrompt) raw = currentPrompt.subtitle ?? '';
        else if (isBoardSelectPrompt && currentPrompt) raw = currentPrompt.subtitle ?? '';
        return raw
            ? resolvePromptText(raw, currentPrompt?.subtitleKey, currentPrompt?.subtitleParams, t)
            : '';
    }, [isBaseSelectPrompt, isBuriedSelectPrompt, isMinionSelectPrompt, fieldSourceTargetPrompt, fieldSourceActionPrompt, isMonsterSelectPrompt, isDirectHandSelectPrompt, isOngoingSelectPrompt, isBoardSelectPrompt, currentPrompt, t]);

    // 弃牌堆随从选择交互检测（僵尸领主等）：targetType === 'discard_minion'
    const isDiscardMinionPrompt = useMemo(() => {
        if (!isCurrentPromptForPlayer || !currentPrompt) return false;
        const data = currentInteraction?.data as Record<string, unknown> | undefined;
        return data?.targetType === 'discard_minion';
    }, [currentInteraction, currentPrompt, isCurrentPromptForPlayer]);

    // 弃牌堆静态选牌交互（回手/回牌库/埋葬等）：targetType === 'discard'
    const isDiscardCardPrompt = useMemo(() => {
        if (!isCurrentPromptForPlayer || !currentPrompt || !playerID) return false;
        const data = currentInteraction?.data as Record<string, unknown> | undefined;
        if (data?.targetType !== 'discard') return false;

        const discard = corePlayers[playerID]?.discard ?? [];
        let discardOptionCount = 0;
        for (const opt of currentPrompt.options) {
            const value = opt.value as { cardUid?: unknown; skip?: unknown; done?: unknown } | undefined;
            if (value?.skip === true || value?.done === true) continue;
            if (typeof value?.cardUid !== 'string') return false;
            if (!discard.some(card => card.uid === value.cardUid)) return false;
            discardOptionCount += 1;
        }

        return discardOptionCount > 0;
    }, [corePlayers, currentInteraction, currentPrompt, isCurrentPromptForPlayer, playerID]);

    const isMultiDiscardCardSelect = useMemo(() => {
        return isDiscardCardPrompt && !!currentPrompt?.multi;
    }, [isDiscardCardPrompt, currentPrompt]);

    const multiSelectedDiscardCardUids = useMemo<Set<string>>(() => {
        if (!isMultiDiscardCardSelect) return new Set();
        const uids = new Set<string>();
        for (const optId of multiSelectedOptionIds) {
            const opt = currentPrompt?.options.find(o => o.id === optId);
            const val = opt?.value as { cardUid?: string } | undefined;
            if (val?.cardUid) uids.add(val.cardUid);
        }
        return uids;
    }, [isMultiDiscardCardSelect, multiSelectedOptionIds, currentPrompt]);

    const activePromptSurface = useMemo<'none' | 'hand' | 'board' | 'overlay'>(() => {
        if (!isCurrentPromptForPlayer || !currentPrompt) return 'none';
        if (isDirectHandSelectPrompt) return 'hand';
        if (isBaseSelectPrompt || isBuriedSelectPrompt || isMinionSelectPrompt || isMonsterSelectPrompt || fieldSourceTargetPrompt || fieldSourceActionPrompt || isOngoingSelectPrompt || isBoardSelectPrompt || isDiscardMinionPrompt || isDiscardCardPrompt || isTitanReactionPrompt || titanPromptBaseSelection) {
            return 'board';
        }
        return 'overlay';
    }, [
        currentPrompt,
        isBaseSelectPrompt,
        isBuriedSelectPrompt,
        isDiscardCardPrompt,
        isDiscardMinionPrompt,
        isDirectHandSelectPrompt,
        isTitanReactionPrompt,
        fieldSourceTargetPrompt,
        fieldSourceActionPrompt,
        isMinionSelectPrompt,
        isMonsterSelectPrompt,
        isOngoingSelectPrompt,
        isBoardSelectPrompt,
        isCurrentPromptForPlayer,
        titanPromptBaseSelection,
    ]);

    const shouldLockNormalHandInteraction = activePromptSurface !== 'none'
        && activePromptSurface !== 'hand'
        && !isReactionChoicePrompt;

    // 手牌区交互模式需要额外门禁：
    // - 用户全局偏好可以是 drag
    // - 但只要进入任意 prompt / 弃牌态，当前就已经不是“正常打牌语义”
    // - 此时必须统一退回 click，避免把 hand/base/minion/generic 等 prompt 误吃成拖拽偏好。
    const handInteractionMode = useMemo<'click' | 'drag'>(() => {
        return resolveSmashUpHandInteractionMode({
            preferredMode: interactionMode,
            needDiscard,
            activePromptSurface,
        });
    }, [activePromptSurface, interactionMode, needDiscard]);



    // 弃牌堆随从选择：可选基地索引（从 interaction data 中读取）
    const discardMinionAllowedBases = useMemo<Set<number>>(() => {
        if (!isDiscardMinionPrompt) return new Set();
        const data = currentInteraction?.data as Record<string, unknown> | undefined;
        const indices = data?.allowedBaseIndices as number[] | undefined;
        return new Set(indices ?? []);
    }, [isDiscardMinionPrompt, currentInteraction]);

    const discardCardPromptCards = useMemo(() => {
        if (!isDiscardCardPrompt || !currentPrompt) return [];
        return currentPrompt.options.flatMap(opt => {
            const value = opt.value as { cardUid?: unknown; defId?: unknown; skip?: unknown; done?: unknown } | undefined;
            if (value?.skip === true || value?.done === true) return [];
            if (typeof value?.cardUid !== 'string' || typeof value?.defId !== 'string') return [];
            return [{
                uid: value.cardUid,
                defId: value.defId,
                label: resolvePromptOptionLabel(opt),
            }];
        });
    }, [currentPrompt, isDiscardCardPrompt, resolvePromptOptionLabel]);

    // 弃牌堆出牌横排选中的卡 uid（统一状态）
    const [discardStripSelectedUid, setDiscardStripSelectedUid] = useState<string | null>(null);

    // interaction 切换时重置手牌/弃牌区选中状态。
    // 这里必须监听 currentPrompt 对象引用，而不是 currentPrompt?.id，
    // 否则同 id 的新交互复用时会残留上一轮移动端选中态。
    const preserveFieldSourceSelectionOnPromptSwitch = currentPromptData?.targetType === 'field-source-target';
    useEffect(() => {
        let cancelled = false;
        queueMicrotask(() => {
            if (cancelled) return;
            if (currentPrompt) {
                setSelectedCardUid(null);
                setSelectedCardMode(null);
                setPendingFusionChoiceUid(null);
                setSelectedSetAsideTitanUid(null);
                if (!preserveFieldSourceSelectionOnPromptSwitch) {
                    setSelectedFieldPromptSourceUid(null);
                }
            }
            setDiscardStripSelectedUid(null);
            setMultiSelectedOptionIds((current) => current.size === 0 ? current : new Set());
        });
        return () => {
            cancelled = true;
        };
    }, [currentPrompt, preserveFieldSourceSelectionOnPromptSwitch]);

    // 统一弃牌堆出牌：合并正常弃牌堆出牌 + interaction 驱动的弃牌堆随从选择
    const discardStripCards = useMemo(() => buildDiscardStripCards({
        isDiscardMinionPrompt,
        currentPromptOptions: currentPrompt?.options,
        discardPlayOptions,
        discardActionPlayOptions,
        discardSpecialOptions,
    }), [isDiscardMinionPrompt, currentPrompt, discardPlayOptions, discardActionPlayOptions, discardSpecialOptions]);

    // 弃牌堆出牌横排的"完成"选项（interaction 模式下的 done 选项）
    const discardStripDoneOption = useMemo(() => {
        if (!isDiscardMinionPrompt || !currentPrompt) return null;
        return currentPrompt.options.find(opt => (opt.value as Record<string, unknown>)?.done) ?? null;
    }, [isDiscardMinionPrompt, currentPrompt]);

    const discardCardPromptCloseOption = useMemo(() => {
        if (!isDiscardCardPrompt || !currentPrompt) return null;
        return currentPrompt.options.find(opt => {
            const value = opt.value as { skip?: unknown; done?: unknown } | undefined;
            return value?.skip === true || value?.done === true;
        }) ?? null;
    }, [currentPrompt, isDiscardCardPrompt]);

    const handleDiscardCardPromptSelect = useCallback((cardUid: string | null) => {
        if (!cardUid || !isDiscardCardPrompt || !currentPrompt) return;
        const option = currentPrompt.options.find(opt => {
            if (opt.disabled) return false;
            const value = opt.value as { cardUid?: unknown } | undefined;
            return value?.cardUid === cardUid;
        });
        if (!option) return;
        if (isMultiDiscardCardSelect) {
            setMultiSelectedOptionIds(prev => {
                const next = new Set(prev);
                if (next.has(option.id)) {
                    next.delete(option.id);
                } else if (next.size < multiMinionConstraints.max) {
                    next.add(option.id);
                }
                return next;
            });
            return;
        }
        respondCurrentPrompt({ optionId: option.id });
    }, [currentPrompt, isDiscardCardPrompt, isMultiDiscardCardSelect, multiMinionConstraints.max, respondCurrentPrompt]);

    const confirmDiscardCardPromptSelection = useCallback(() => {
        if (!isMultiDiscardCardSelect || !currentPrompt) return;
        respondCurrentPrompt({ optionIds: Array.from(multiSelectedOptionIds) });
    }, [currentPrompt, isMultiDiscardCardSelect, multiSelectedOptionIds, respondCurrentPrompt]);

    const discardPanelCards = useMemo(
        () => (isDiscardCardPrompt ? discardCardPromptCards : discardStripCards),
        [discardCardPromptCards, discardStripCards, isDiscardCardPrompt],
    );

    const handleDeckExtraCardSelect = useCallback((cardUid: string | null) => {
        setSelectedDeckExtraCardUid(current => current === cardUid ? null : cardUid);
        setSelectedCardUid(null);
        setSelectedCardMode(null);
        setDiscardStripSelectedUid(null);
        setSelectedSetAsideTitanUid(null);
    }, []);

    // 横排消失时重置
    useEffect(() => {
        if (discardStripCards.length !== 0) return;
        let cancelled = false;
        queueMicrotask(() => {
            if (cancelled) return;
            setDiscardStripSelectedUid(null);
        });
        return () => {
            cancelled = true;
        };
    }, [discardStripCards.length]);

    // 弃牌堆出牌横排可选基地集合
    const discardStripAllowedBases = useMemo<Set<number>>(() => {
        if (!discardStripSelectedUid) return new Set();
        // interaction 模式：从 interaction data 读取
        if (isDiscardMinionPrompt) return discardMinionAllowedBases;
        // 正常弃牌堆出牌：从 discardPlayOptions 读取
        const discardCard = discardStripCards.find(card => card.uid === discardStripSelectedUid);
        if (!discardCard) return new Set();
        const allowedBaseIndices = discardCard.mode === 'activate_special_base'
            ? discardSpecialOptions.find(option => option.card.uid === discardStripSelectedUid)?.allowedBaseIndices
            : discardCard.mode === 'play_action_minion'
                ? discardActionPlayOptions.find(option => option.card.uid === discardStripSelectedUid)?.allowedBaseIndices
                : discardPlayOptions.find(option => option.card.uid === discardStripSelectedUid)?.allowedBaseIndices;
        if (!allowedBaseIndices) return new Set();
        if (allowedBaseIndices === 'all') {
            return new Set(coreBases.map((_, i) => i));
        }
        return new Set(allowedBaseIndices);
    }, [discardStripSelectedUid, isDiscardMinionPrompt, discardMinionAllowedBases, discardPlayOptions, discardActionPlayOptions, discardSpecialOptions, discardStripCards, coreBases]);

    const discardStripAllowedMinionUids = useMemo<Set<string>>(() => {
        if (!discardStripSelectedUid || isDiscardMinionPrompt) return new Set();
        const specialOption = discardSpecialOptions.find(candidate => candidate.card.uid === discardStripSelectedUid);
        if (specialOption?.allowedMinionUids?.length) {
            return new Set(specialOption.allowedMinionUids);
        }
        const option = discardActionPlayOptions.find(candidate => candidate.card.uid === discardStripSelectedUid);
        return new Set(option?.allowedMinionUids ?? []);
    }, [discardStripSelectedUid, isDiscardMinionPrompt, discardActionPlayOptions, discardSpecialOptions]);


    // 响应窗口期间禁用不匹配的卡牌（置灰）
    // 但当有普通 hand prompt 直选交互时，不禁用手牌（交互自己控制可选项）
    const meFirstDisabledUids = useMemo<Set<string> | undefined>(() => {
        // 只在响应窗口期间且轮到我时生效
        const isMyResponseTurn = isMeFirstResponse || isAfterScoringResponse;
        if (!isMyResponseTurn || !myPlayer) return undefined;
        // 有手牌选择交互时，不应用响应窗口禁用规则（交互自己控制可选项）
        if (isDirectHandSelectPrompt) return undefined;
        
        const disabled = new Set<string>();
        const windowType = reactionWindow?.windowType;
        
        for (const card of myPlayer.hand) {
            if (!windowType) {
                disabled.add(card.uid);
                continue;
            }
            if (!canCardBePlayedInResponseWindowForMatchState(G, card, windowType)) {
                disabled.add(card.uid);
            }
        }
        return disabled.size > 0 ? disabled : undefined;
    }, [G, isMeFirstResponse, isAfterScoringResponse, myPlayer, isDirectHandSelectPrompt, reactionWindow?.windowType]);

    // Me First! 可选基地集合（达到临界点的基地索引）
    // 使用统一查询函数：优先使用进入 scoreBases 阶段时锁定的列表（Wiki Phase 3 Step 4）
    const meFirstEligibleBaseIndices = useMemo<Set<number>>(() => {
        if (!meFirstPendingCard || !core) return new Set();
        return new Set(getScoringEligibleBaseIndices(core));
    }, [meFirstPendingCard, core]);

    const setAsideTitansForDisplay = useMemo(() => {
        return coreTitans.filter((titan) =>
            titan.ownerId === displayedDeckPlayerId && titan.location.zone === 'setaside',
        );
    }, [coreTitans, displayedDeckPlayerId]);

    const setAsideTitanActivationState = useMemo(() => {
        const result = new Map<string, { baseIndices: Set<number>; firstError: string | null }>();
        if (!playerID) return result;

        const ownedSetAsideTitans = coreTitans.filter((titan) =>
            titan.ownerId === playerID && titan.location.zone === 'setaside',
        );

        for (const titan of ownedSetAsideTitans) {
            const baseIndices = new Set<number>();
            let firstError: string | null = null;

            for (let i = 0; i < coreBases.length; i++) {
                const validation = validate(G, {
                    type: SU_COMMANDS.ACTIVATE_SPECIAL,
                    playerId: playerID,
                    payload: { titanUid: titan.uid, baseIndex: i },
                });
                if (validation.valid) {
                    baseIndices.add(i);
                } else if (!firstError && validation.error) {
                    firstError = validation.error;
                }
            }

            result.set(titan.uid, { baseIndices, firstError });
        }

        return result;
    }, [G, coreBases.length, coreTitans, playerID]);

    const activatableSetAsideTitanUids = useMemo(() => {
        const next = new Set<string>();
        if (displayedDeckPlayerId !== playerID) return next;
        for (const [titanUid, activation] of setAsideTitanActivationState.entries()) {
            if (activation.baseIndices.size > 0) {
                next.add(titanUid);
            }
        }
        return next;
    }, [displayedDeckPlayerId, playerID, setAsideTitanActivationState]);

    const reactionFieldTriggerSourcesAreActive = isReactionChoicePrompt
        && isCurrentPromptForPlayer
        && !selectedCardUid
        && !meFirstPendingCard
        && !discardStripSelectedUid
        && !selectedSetAsideTitanUid;

    const reactionFieldTriggerSourceMinionUids = useMemo(
        () => new Set(reactionFieldTriggerSourceOptions.optionIdsByMinionUid.keys()),
        [reactionFieldTriggerSourceOptions.optionIdsByMinionUid],
    );
    const reactionFieldTriggerSourceOngoingUids = useMemo(
        () => new Set(reactionFieldTriggerSourceOptions.optionIdsByOngoingUid.keys()),
        [reactionFieldTriggerSourceOptions.optionIdsByOngoingUid],
    );
    const reactionFieldTriggerSourceTitanUids = useMemo(
        () => new Set(reactionFieldTriggerSourceOptions.optionIdsByTitanUid.keys()),
        [reactionFieldTriggerSourceOptions.optionIdsByTitanUid],
    );

    const selectableSetAsideTitanUids = useMemo(() => {
        const next = new Set<string>(activatableSetAsideTitanUids);
        if (displayedDeckPlayerId !== playerID) return next;
        if (titanPromptBaseSelection) {
            next.add(titanPromptBaseSelection.titanUid);
        }
        for (const titanUid of handPromptTitanUids) {
            next.add(titanUid);
        }
        if (isTitanReactionPrompt) {
            for (const titanUid of reactionTitanPromptUids) {
                next.add(titanUid);
            }
        }
        if (reactionFieldTriggerSourcesAreActive) {
            for (const titanUid of reactionFieldTriggerSourceTitanUids) {
                next.add(titanUid);
            }
        }
        return next;
    }, [activatableSetAsideTitanUids, displayedDeckPlayerId, handPromptTitanUids, isTitanReactionPrompt, playerID, reactionFieldTriggerSourceTitanUids, reactionFieldTriggerSourcesAreActive, reactionTitanPromptUids, titanPromptBaseSelection]);

    const selectedTitanDeployableBaseIndices = useMemo(() => {
        if (!selectedSetAsideTitanUid) return new Set<number>();
        if (titanPromptBaseSelection?.titanUid === selectedSetAsideTitanUid) {
            return new Set(titanPromptBaseSelection.baseIndices);
        }
        return new Set(setAsideTitanActivationState.get(selectedSetAsideTitanUid)?.baseIndices ?? []);
    }, [selectedSetAsideTitanUid, setAsideTitanActivationState, titanPromptBaseSelection]);
    const activeSelectedSetAsideTitanUid = selectedSetAsideTitanUid && selectedTitanDeployableBaseIndices.size > 0
        ? selectedSetAsideTitanUid
        : null;

    const usableTitanTalentUids = useMemo(() => {
        const next = new Set<string>();
        if (!playerID) return next;

        if (!G || !core) return next;
        for (const titan of coreTitans) {
            if (titan.location.zone !== 'base' || titan.controllerId !== playerID) continue;
            const validation = validate(G, {
                type: SU_COMMANDS.USE_TALENT,
                playerId: playerID,
                payload: { titanUid: titan.uid, baseIndex: titan.location.baseIndex },
            });
            if (validation.valid) {
                next.add(titan.uid);
            }
        }

        return next;
    }, [G, core, coreTitans, playerID]);

    const usableMinionTalentUids = useMemo(() => {
        const next = new Set<string>();
        if (!playerID || !G || !core) return next;

        for (let baseIndex = 0; baseIndex < coreBases.length; baseIndex += 1) {
            for (const minion of coreBases[baseIndex].minions) {
                if (minion.controller !== playerID) continue;
                const validation = validate(G, {
                    type: SU_COMMANDS.USE_TALENT,
                    playerId: playerID,
                    payload: { minionUid: minion.uid, baseIndex },
                });
                if (validation.valid) {
                    next.add(minion.uid);
                }
            }
        }

        return next;
    }, [G, core, coreBases, playerID]);

    const usableSpecialMinionUids = useMemo(() => {
        const next = new Set<string>();
        if (!playerID || !G || !core) return next;

        for (let baseIndex = 0; baseIndex < coreBases.length; baseIndex += 1) {
            for (const minion of coreBases[baseIndex].minions) {
                if (minion.controller !== playerID) continue;
                const validation = validate(G, {
                    type: getMinionOngoingActivationDefId(core, minion)
                        ? SU_COMMANDS.ACTIVATE_MINION_ONGOING : SU_COMMANDS.ACTIVATE_SPECIAL,
                    playerId: playerID,
                    payload: { minionUid: minion.uid, baseIndex },
                });
                if (validation.valid) {
                    next.add(minion.uid);
                }
            }
        }

        return next;
    }, [G, core, coreBases, playerID]);

    const usableOngoingTalentUids = useMemo(() => {
        const next = new Set<string>();
        if (!playerID || !G || !core) return next;

        for (let baseIndex = 0; baseIndex < coreBases.length; baseIndex += 1) {
            const base = coreBases[baseIndex];

            for (const ongoing of base.ongoingActions ?? []) {
                const ongoingControllerId =
                    (ongoing.metadata as { sourceControllerId?: string } | undefined)?.sourceControllerId
                    ?? ongoing.ownerId;
                if (!canPlayerActivateBoardTalent(ongoing.defId, playerID, ongoingControllerId)) continue;
                const validation = validate(G, {
                    type: SU_COMMANDS.USE_TALENT,
                    playerId: playerID,
                    payload: { ongoingCardUid: ongoing.uid, baseIndex },
                });
                if (validation.valid) {
                    next.add(ongoing.uid);
                }
            }

            for (const minion of base.minions) {
                for (const attachedAction of minion.attachedActions ?? []) {
                    const attachedControllerId =
                        (attachedAction.metadata as { sourceControllerId?: string } | undefined)?.sourceControllerId
                        ?? attachedAction.ownerId;
                    if (!canPlayerActivateBoardTalent(attachedAction.defId, playerID, attachedControllerId)) continue;
                    const validation = validate(G, {
                        type: SU_COMMANDS.USE_TALENT,
                        playerId: playerID,
                        payload: { ongoingCardUid: attachedAction.uid, baseIndex },
                    });
                    if (validation.valid) {
                        next.add(attachedAction.uid);
                    }
                }
            }
        }

        return next;
    }, [G, core, coreBases, playerID]);

    const usableTitanOngoingUids = useMemo(() => {
        const next = new Set<string>();
        if (!playerID) return next;

        if (!G || !core) return next;
        for (const titan of coreTitans) {
            if (titan.location.zone !== 'base' || titan.controllerId !== playerID) continue;
            const validation = validate(G, {
                type: SU_COMMANDS.ACTIVATE_TITAN_ONGOING,
                playerId: playerID,
                payload: { titanUid: titan.uid, baseIndex: titan.location.baseIndex },
            });
            if (validation.valid) {
                next.add(titan.uid);
            }
        }

        return next;
    }, [G, core, coreTitans, playerID]);

    const resolvePlayableCardMode = useCallback((card: CardInstance): 'minion' | 'minion-replacement' | 'action' | 'ongoing' | 'ongoing-minion' | 'action-minion' | 'hand-special' | null => {
        if (card.uid === selectedCardUid && selectedCardMode) return selectedCardMode;
        if (card.type === 'minion') return 'minion';
        if (card.type !== 'action') return null;
        const actionDef = getCardDef(card.defId) as ActionCardDef | FusionCardDef | undefined;
        if (!actionDef) return null;
        const targetMode = getActionPlayTargetMode(actionDef);
        const isOngoing = 'subtype' in actionDef && actionDef.subtype === 'ongoing';
        if (targetMode === 'minion') return isOngoing ? 'ongoing-minion' : 'action-minion';
        if (targetMode === 'base') return 'ongoing';
        return 'action';
    }, [selectedCardMode, selectedCardUid]);

    const getDeployableBaseStateForCard = useCallback((card: CardInstance, cardMode: 'minion' | 'minion-replacement' | 'action' | 'ongoing' | 'ongoing-minion' | 'action-minion' | 'hand-special' | null): { deployableBaseIndices: Set<number>; deployBlockReason: string | null } => {
        const indices = new Set<number>();
        if (!playerID || !cardMode) return { deployableBaseIndices: indices, deployBlockReason: null };
        if (!G || !core) return { deployableBaseIndices: indices, deployBlockReason: null };
        let firstValidationError: string | null = null;

        if (isReactionChoicePrompt && isCurrentPromptForPlayer) {
            const reactionTargetState = reactionChoiceTargetStateByCardUid.get(card.uid);
            if (!reactionTargetState) {
                return { deployableBaseIndices: indices, deployBlockReason: t('ui.card_not_in_options') };
            }
            return {
                deployableBaseIndices: new Set(reactionTargetState.baseIndices),
                deployBlockReason: null,
            };
        }
        // 响应窗口中的可打出卡：若需要基地，则只允许即将计分的基地
        if ((isMeFirstResponse || isAfterScoringResponse) && reactionWindow?.windowType) {
            const responseWindowEligible = getResponseWindowPlayableBaseIndicesForMatchState(
                G,
                card.defId,
                reactionWindow.windowType,
                playerID,
            );
            if (responseWindowEligible.length > 0) {
                for (const idx of responseWindowEligible) {
                    indices.add(idx);
                }
                return { deployableBaseIndices: indices, deployBlockReason: null };
            }
        }

        const player = core.players[playerID];
        if (!player) return { deployableBaseIndices: indices, deployBlockReason: null };
        const isStored = player.storedCards?.some(entry => entry.uid === card.uid) === true;
        const storedCard = player.storedCards?.find(entry => entry.uid === card.uid);
        if (
            cardMode === 'ongoing'
            && storedCard?.defId === 'backtimers_lightning_strike'
            && (storedCard.counters ?? 0) > 0
        ) {
            for (let baseIndex = 0; baseIndex < core.bases.length; baseIndex += 1) {
                const validation = validate(G, {
                    type: SU_COMMANDS.PLAY_ACTION,
                    playerId: playerID,
                    payload: { cardUid: card.uid, targetBaseIndex: baseIndex, fromStored: true, useStasisAction: true },
                });
                if (validation.valid) indices.add(baseIndex);
                else if (!firstValidationError && validation.error) firstValidationError = validation.error;
            }
            return { deployableBaseIndices: indices, deployBlockReason: firstValidationError };
        }

        // 同名额度检查：全局额度用完且只剩同名额度时，defId 必须匹配
        if (cardMode === 'minion' && !isStored) {
            const globalRemaining = player.minionLimit - player.minionsPlayed;
            const sameNameRemaining = player.sameNameMinionRemaining ?? 0;
            const baseQuotaTotal = Object.values(player.baseLimitedMinionQuota ?? {}).reduce((s, v) => s + v, 0);
            if (globalRemaining <= 0 && sameNameRemaining > 0 && baseQuotaTotal <= 0) {
                if (
                    player.sameNameMinionDefId !== null
                    && player.sameNameMinionDefId !== undefined
                    && !isSameNameDefId(card.defId, player.sameNameMinionDefId)
                ) {
                    return {
                        deployableBaseIndices: indices,
                        deployBlockReason: t('ui.same_name_only'),
                    };
                }
            }
        }

        for (let i = 0; i < core.bases.length; i++) {
            if (cardMode === 'minion' || cardMode === 'minion-replacement') {
                if (isStored) {
                    const validation = validate(G, { type: SU_COMMANDS.PLAY_MINION, playerId: playerID,
                        payload: { cardUid: card.uid, baseIndex: i, fromStored: true } });
                    if (validation.valid) indices.add(i);
                    else if (!firstValidationError && validation.error) firstValidationError = validation.error;
                    continue;
                }
                const playPlan = resolveMinionUiPlayPlan(matchState, playerID, card, i, {
                    intent: cardMode === 'minion-replacement' ? 'replacement' : 'auto',
                });
                if (playPlan.validation.valid) {
                    indices.add(i);
                } else if (!firstValidationError && playPlan.validation.error) {
                    firstValidationError = playPlan.validation.error;
                }
            } else if (cardMode === 'ongoing-minion' || cardMode === 'action-minion') {
                const targets = collectLegalActionPlayTargets(core, playerID, {
                    defId: card.defId,
                    effectiveHandSize: player.hand.length,
                });
                for (const baseIndex of targets.baseIndices) {
                    indices.add(baseIndex);
                }
                if (!firstValidationError && targets.firstError) {
                    firstValidationError = targets.firstError;
                }
                break;
            } else if (cardMode === 'ongoing') {
                const targets = collectLegalActionPlayTargets(core, playerID, {
                    defId: card.defId,
                    effectiveHandSize: player.hand.length,
                });
                for (const baseIndex of targets.baseIndices) {
                    indices.add(baseIndex);
                }
                if (!firstValidationError && targets.firstError) {
                    firstValidationError = targets.firstError;
                }
                break;
            }
        }
        if (cardMode === 'minion' && indices.size === 0) {
            const minionDef = getMinionDef(card.defId);
            const basePower = minionDef?.power ?? 0;
            const globalRemaining = player.minionLimit - player.minionsPlayed;
            const sameNameRemaining = player.sameNameMinionRemaining ?? 0;
            const quotaEntries = Object.entries(player.baseLimitedMinionQuota ?? {})
                .map(([baseIndex, count]) => ({ baseIndex: Number(baseIndex), count }))
                .filter(({ baseIndex, count }) => count > 0 && Number.isInteger(baseIndex) && baseIndex >= 0);

            if (globalRemaining <= 0 && sameNameRemaining <= 0 && quotaEntries.length > 0) {
                const sameNameBlockedBase = quotaEntries.find(({ baseIndex }) => {
                    const meta = getBaseLimitedQuotaMeta(player, baseIndex);
                    return meta.sameNameRequired && !canUseBaseLimitedMinionQuota(core, player, baseIndex, card.defId, basePower);
                });
                if (sameNameBlockedBase) {
                    const meta = getBaseLimitedQuotaMeta(player, sameNameBlockedBase.baseIndex);
                    return {
                        deployableBaseIndices: indices,
                        deployBlockReason: meta.requiredName
                            ? t('ui.base_limited_same_name_block_exact', {
                                name: meta.requiredName,
                                base: meta.baseName,
                            })
                            : t('ui.base_limited_same_name_block', {
                                base: meta.baseName,
                            }),
                    };
                }

                const powerBlockedBase = quotaEntries.find(({ baseIndex }) => {
                    const maxPowerCap = getMaxRemainingBaseLimitedPowerQuota(player, baseIndex);
                    return maxPowerCap !== undefined
                        && basePower > maxPowerCap
                        && !canUseBaseLimitedMinionQuota(core, player, baseIndex, card.defId, basePower);
                });
                if (powerBlockedBase) {
                    const meta = getBaseLimitedQuotaMeta(player, powerBlockedBase.baseIndex);
                    return {
                        deployableBaseIndices: indices,
                        deployBlockReason: t('ui.base_limited_power_cap_block', {
                            base: meta.baseName,
                            max: meta.maxPowerCap ?? 0,
                        }),
                    };
                }
            }
        }
        return {
            deployableBaseIndices: indices,
            deployBlockReason: cardMode === 'minion' || cardMode === 'minion-replacement' ? firstValidationError : null,
        };
    }, [G, core, getBaseLimitedQuotaMeta, isAfterScoringResponse, isCurrentPromptForPlayer, isMeFirstResponse, isReactionChoicePrompt, matchState, playerID, reactionChoiceTargetStateByCardUid, reactionWindow?.sourceBaseIndex, reactionWindow?.windowType, t]);

    const collectMinionTargetUids = useCallback((baseIndices: Set<number>, card?: CardInstance) => {
        const uids = new Set<string>();
        if (!card || !playerID || !G || !core) return uids;
        const player = core.players[playerID];
        if (!player) return uids;
        const targets = collectLegalActionPlayTargets(core, playerID, {
            defId: card.defId,
            effectiveHandSize: player.hand.length,
        });
        const legalMinionUids = new Set(targets.minionUids);
        for (let i = 0; i < coreBases.length; i++) {
            if (!baseIndices.has(i)) continue;
            for (const minion of coreBases[i].minions) {
                if (legalMinionUids.has(minion.uid)) {
                    uids.add(minion.uid);
                }
            }
        }
        return uids;
    }, [G, core, coreBases, playerID]);

    const getCardPlayTargetState = useCallback((card: CardInstance, cardMode: 'action' | 'ongoing' | 'ongoing-minion' | 'action-minion') => {
        if (cardMode === 'action') {
            return {
                hasValidTargets: true,
                deployableBaseIndices: new Set<number>(),
                deployBlockReason: null,
                minionTargetUids: new Set<string>(),
            };
        }

        const { deployableBaseIndices: nextDeployableBaseIndices, deployBlockReason: nextDeployBlockReason } = getDeployableBaseStateForCard(card, cardMode);
        if (cardMode === 'ongoing-minion' || cardMode === 'action-minion') {
            const minionTargetUids = collectMinionTargetUids(nextDeployableBaseIndices, card);
            return {
                hasValidTargets: minionTargetUids.size > 0,
                deployableBaseIndices: nextDeployableBaseIndices,
                deployBlockReason: nextDeployBlockReason,
                minionTargetUids,
            };
        }

        return {
            hasValidTargets: nextDeployableBaseIndices.size > 0,
            deployableBaseIndices: nextDeployableBaseIndices,
            deployBlockReason: nextDeployBlockReason,
            minionTargetUids: new Set<string>(),
        };
    }, [collectMinionTargetUids, getDeployableBaseStateForCard]);

    // 手牌选中卡牌的有效部署基地集合（排除被 ongoing 限制的基地）
    // deployBlockReason: 当所有基地都不可选时的原因（用于 toast 提示）
    const { deployableBaseIndices, deployBlockReason } = useMemo<{ deployableBaseIndices: Set<number>; deployBlockReason: string | null }>(() => {
        if (!selectedCardUid || !myPlayer) return { deployableBaseIndices: new Set(), deployBlockReason: null };
        const card = myPlayer.hand.find(c => c.uid === selectedCardUid) ?? myPlayer.storedCards?.find(c => c.uid === selectedCardUid);
        if (!card) return { deployableBaseIndices: new Set(), deployBlockReason: null };
        if (selectedCardMode === 'hand-special') {
            return {
                deployableBaseIndices: getHandSpecialPlayableBaseIndices(G, rootPid, selectedCardUid),
                deployBlockReason: null,
            };
        }
        return getDeployableBaseStateForCard(card, selectedCardMode);
    }, [G, getDeployableBaseStateForCard, myPlayer, rootPid, selectedCardMode, selectedCardUid]);

    // ongoing-minion 模式下的有效随从 UID 集合（只包含未被限制基地上的随从）
    const ongoingMinionTargetUids = useMemo<Set<string>>(() => {
        if ((selectedCardMode !== 'ongoing-minion' && selectedCardMode !== 'action-minion') || !playerID) return new Set();
        if (isReactionChoicePrompt && isCurrentPromptForPlayer && selectedCardUid) {
            return new Set(reactionChoiceTargetStateByCardUid.get(selectedCardUid)?.minionUids ?? []);
        }
        const card = myPlayer?.hand.find(entry => entry.uid === selectedCardUid) ?? myPlayer?.storedCards?.find(entry => entry.uid === selectedCardUid);
        return collectMinionTargetUids(deployableBaseIndices, card);
    }, [collectMinionTargetUids, deployableBaseIndices, isCurrentPromptForPlayer, isReactionChoicePrompt, myPlayer?.hand, myPlayer?.storedCards, playerID, reactionChoiceTargetStateByCardUid, selectedCardMode, selectedCardUid]);

    const usableActiveBaseAbilityIndices = useMemo(() => {
        if (!playerID || !isMyTurn || phase !== 'playCards') return new Set<number>();
        if (selectedCardUid || discardStripSelectedUid || activeSelectedSetAsideTitanUid || isBaseSelectPrompt || isBuriedSelectPrompt || meFirstPendingCard) {
            return new Set<number>();
        }
        const usable = new Set<number>();
        coreBases.forEach((base, baseIndex) => {
            const validation = validate(G, {
                type: SU_COMMANDS.USE_BASE_ABILITY,
                playerId: playerID,
                payload: { baseIndex },
            });
            if (validation.valid) {
                usable.add(baseIndex);
            }
        });
        return usable;
    }, [G, playerID, isMyTurn, phase, selectedCardUid, discardStripSelectedUid, activeSelectedSetAsideTitanUid, isBaseSelectPrompt, isBuriedSelectPrompt, meFirstPendingCard, coreBases]);

    const defeatableMonsterUids = useMemo(() => {
        const next = new Set<string>();
        if (!playerID || !isMyTurn || phase !== 'playCards' || !matchState) return next;
        if (
            selectedCardUid ||
            discardStripSelectedUid ||
            activeSelectedSetAsideTitanUid ||
            currentPrompt ||
            meFirstPendingCard ||
            shouldLockNormalHandInteraction
        ) {
            return next;
        }

        coreBases.forEach((base, baseIndex) => {
            for (const monster of base.monsters ?? []) {
                const validation = validate(matchState, {
                    type: SU_COMMANDS.DEFEAT_MUNCHKIN_MONSTER,
                    playerId: playerID,
                    payload: { baseIndex, monsterUid: monster.uid },
                });
                if (validation.valid) {
                    next.add(monster.uid);
                }
            }
        });

        return next;
    }, [
        activeSelectedSetAsideTitanUid,
        coreBases,
        currentPrompt,
        discardStripSelectedUid,
        isMyTurn,
        matchState,
        meFirstPendingCard,
        phase,
        playerID,
        selectedCardUid,
        shouldLockNormalHandInteraction,
    ]);

    const draggedCard = useMemo(() => {
        if (!handDragPreview || !myPlayer) return null;
        return myPlayer.hand.find((card) => card.uid === handDragPreview.cardUid) ?? null;
    }, [handDragPreview, myPlayer]);

    const draggedCardMode = useMemo(() => {
        if (!draggedCard) return null;
        return resolvePlayableCardMode(draggedCard);
    }, [draggedCard, resolvePlayableCardMode]);

    const dragDeployableBaseIndices = useMemo<Set<number>>(() => {
        if (!draggedCard) return new Set();
        return getDeployableBaseStateForCard(draggedCard, draggedCardMode).deployableBaseIndices;
    }, [draggedCard, draggedCardMode, getDeployableBaseStateForCard]);

    const dragOngoingMinionTargetUids = useMemo<Set<string>>(() => {
        if (!draggedCard || (draggedCardMode !== 'ongoing-minion' && draggedCardMode !== 'action-minion')) return new Set();
        return collectMinionTargetUids(dragDeployableBaseIndices, draggedCard);
    }, [collectMinionTargetUids, dragDeployableBaseIndices, draggedCard, draggedCardMode]);

    // 基地 DOM 引用（用于 FX 特效定位）
    const baseRefsMap = useRef<Map<number, HTMLElement>>(new Map());

    const renderPipelineSettings = useRenderPipelineSettings();

    // FX 系统
    const fxBus = useFxBus(smashUpFxRegistry, {
        playSound,
        quality: renderPipelineSettings.fxQuality,
        reduceWhenHighCostActiveAt: renderPipelineSettings.reduceWhenHighCostActiveAt,
        dropWhenHighCostActiveAt: renderPipelineSettings.dropWhenHighCostActiveAt,
        maxDpr: renderPipelineSettings.maxDpr,
        reducedMaxDpr: renderPipelineSettings.reducedMaxDpr,
    });
    // 事件流消费 → FX 特效驱动
    const myPid = playerID || '0';
    const gameEvents = useGameEvents({
        G: (matchState ?? G) as MatchState<SmashUpCore>,
        myPlayerId: myPid,
        fxBus,
        baseRefs: baseRefsMap,
        playerNames,
    });
    const { feedbacks: gameFeedbacks, removeFeedback: removeGameFeedback } = gameEvents;

    // 事件流条目（统一获取，避免重复调用）
    const eventStreamEntries = getEventStreamEntries(G);
    const revealViewerId = isMultiplayer ? playerID : rootPid;
    const actionSpotlightExtractCard = useCallback((event: GameEvent) => {
        const payload = event.payload as { playerId?: string; defId?: string } | undefined;
        if (!payload?.playerId || !payload.defId) return null;
        return {
            playerId: payload.playerId,
            cardData: { defId: payload.defId },
        };
    }, []);
    const actionSpotlightViewerId = playerID ?? rootPid;
    const actionSpotlight = useCardSpotlightQueue<SmashUpActionSpotlightData>({
        entries: eventStreamEntries,
        currentPlayerId: actionSpotlightViewerId,
        consumeOnReconcile: true,
        triggerEventTypes: [SU_EVENTS.ACTION_PLAYED],
        extractCard: actionSpotlightExtractCard,
        maxQueue: 5,
    });
    const renderActionSpotlightCard = useCallback((item: SpotlightItem<SmashUpActionSpotlightData>) => {
        const defId = item.cardData.defId;
        const def = getCardDef(defId);
        const resolvedName = resolveCardName(def, t) || defId;
        const resolvedText = resolveCardText(def, t);
        const previewRef = getSmashUpRendererPreviewRef(defId);

        return (
            <div
                data-testid="smashup-action-spotlight-card"
                data-card-def-id={defId}
                className="smashup-card-frame relative aspect-[0.714/1] w-[min(18vw,18rem)] overflow-hidden rounded-lg border-2 shadow-2xl"
            >
                {previewRef ? (
                    <CardPreview
                        previewRef={previewRef}
                        className="h-full w-full object-cover"
                        title={resolvedName}
                    />
                ) : (
                    <div className="smashup-paper-muted absolute inset-0 flex flex-col items-center justify-center p-4">
                        <div className="smashup-text-main mb-2 text-center text-[1.2vw] font-black uppercase">{resolvedName}</div>
                        <div className="smashup-text-muted text-center font-mono text-[0.7vw]">{resolvedText}</div>
                    </div>
                )}
                <div className="absolute right-2 top-2 rounded bg-red-500 px-2 py-0.5 text-[0.7vw] font-black text-white shadow-md">
                    {t('ui.played')}
                </div>
            </div>
        );
    }, [t]);

    const revealSuppressionRules = useMemo(() => {
        if (!currentPrompt) return [];
        return resolveRevealSuppressionRules(
            { ...currentPrompt, ...(currentPromptData ?? {}) },
            isCurrentPromptForPlayer,
        );
    }, [currentPrompt, currentPromptData, isCurrentPromptForPlayer]);

    // 能力反馈 toast：失败提示，以及成功获得额外出牌额度的明确反馈。
    useEffect(() => {
        if (gameFeedbacks.length === 0) return;
        for (const fb of gameFeedbacks) {
            if (fb.playerId === playerID) {
                const defaultMessage = ABILITY_FEEDBACK_DEFAULT_MESSAGES[fb.messageKey] ?? '能力未生效';
                toast(t(fb.messageKey, { defaultValue: defaultMessage, ...fb.messageParams }));
            }
            removeGameFeedback(fb.id);
        }
    }, [gameFeedbacks, removeGameFeedback, playerID, t]);

    // 音效系统
    useGameAudio({
        config: SMASHUP_AUDIO_CONFIG,
        gameId: SMASH_UP_MANIFEST.id,
        G: core,
        ctx: {
            currentPhase: phase,
            isGameOver: !!isGameOver,
            isWinner,
        },
        meta: {
            currentPlayerId: currentPid,
        },
        eventEntries: G?.sys?.eventStream?.entries ?? EMPTY_EVENT_ENTRIES,
    });

    // 教学系统集成
    useTutorialBridge(G?.sys?.tutorial, dispatch);
    const { isActive: isTutorialActive, currentStep: tutorialStep } = useTutorial();
    const isTutorialMode = isTutorialActive;

    // 教学模式下的命令权限检查
    const isTutorialCommandAllowed = useCallback((commandType: string): boolean => {
        if (!isTutorialActive || !tutorialStep) return true;
        // 系统命令不受限制
        if (commandType.startsWith('SYS_')) return true;
        // 有 allowedCommands 白名单时，只允许白名单内的命令
        if (tutorialStep.allowedCommands && tutorialStep.allowedCommands.length > 0) {
            return tutorialStep.allowedCommands.includes(commandType);
        }
        return true;
    }, [isTutorialActive, tutorialStep]);

    // 教学模式下的目标级门控（卡牌/单位粒度）
    const isTutorialTargetAllowed = useCallback((targetId: string): boolean => {
        if (!isTutorialActive || !tutorialStep) return true;
        if (!tutorialStep.allowedTargets || tutorialStep.allowedTargets.length === 0) return true;
        return tutorialStep.allowedTargets.includes(targetId);
    }, [isTutorialActive, tutorialStep]);

    // 教学模式下被禁用的手牌 uid 集合
    const tutorialDisabledUids = useMemo<Set<string> | undefined>(() => {
        if (!isTutorialActive || !tutorialStep?.allowedTargets?.length) return undefined;
        const allowed = tutorialStep.allowedTargets;
        return new Set(
            myPlayer?.hand.filter(c => !allowed.includes(c.uid)).map(c => c.uid) ?? []
        );
    }, [isTutorialActive, tutorialStep, myPlayer?.hand]);

    let handAreaDiscardSelection: Set<string> | undefined;
    if (isMultiDirectHandSelect) {
        handAreaDiscardSelection = multiSelectedHandCardUids;
    } else {
        handAreaDiscardSelection = discardSelection;
    }
    if (isSpectator) {
        handAreaDiscardSelection = undefined;
    }
    let handAreaHighlightCardUids: Set<string> | undefined;
    if (!isSpectator && isDirectHandSelectPrompt) {
        handAreaHighlightCardUids = handPromptSelectableUids;
    } else if (!isSpectator && isReactionChoicePrompt && isCurrentPromptForPlayer) {
        handAreaHighlightCardUids = reactionChoicePlayableCardUids;
    }
    let handAreaDisabledCardUids: Set<string> | undefined;
    if (!isSpectator) {
        if (isDirectHandSelectPrompt) {
            handAreaDisabledCardUids = handPromptDisabledUids;
        } else {
            handAreaDisabledCardUids = reactionChoiceDisabledCardUids
                ?? meFirstDisabledUids
                ?? tutorialDisabledUids;
        }
    }

    // 回合切换提示
    const [showTurnNotice, setShowTurnNotice] = useState(false);
    const prevCurrentPidRef = useRef(currentPid);
    useEffect(() => {
        let timer: ReturnType<typeof setTimeout> | null = null;
        let cancelled = false;
        if (prevCurrentPidRef.current !== currentPid) {
            prevCurrentPidRef.current = currentPid;
            if (currentPid === playerID) {
                queueMicrotask(() => {
                    if (cancelled) return;
                    setShowTurnNotice(true);
                    timer = setTimeout(() => setShowTurnNotice(false), TURN_NOTICE_DURATION_MS);
                });
            }
        }
        return () => {
            cancelled = true;
            if (timer) clearTimeout(timer);
        };
    }, [currentPid, playerID]);

    // --- State Management ---
    useEffect(() => {
        let cancelled = false;
        queueMicrotask(() => {
            if (cancelled) return;
            setSelectedCardUid(null);
            setSelectedCardMode(null);
            setSelectedDeckExtraCardUid(null);
            setDiscardSelection((current) => current.size === 0 ? current : new Set());
            setMeFirstPendingCard(null);
            setIsSubmitting(false);
            setIsNonEssentialUiHidden(false);
            setHandDragPreview(null);
        });
        return () => {
            cancelled = true;
        };
    }, [phase, currentPid]);

    useEffect(() => {
        if (handInteractionMode === 'drag' && !isAlternateView) return;
        let cancelled = false;
        queueMicrotask(() => {
            if (cancelled) return;
            setHandDragPreview(null);
        });
        return () => {
            cancelled = true;
        };
    }, [handInteractionMode, isAlternateView]);

    useEffect(() => {
        if (endTurnCooldownUntil <= Date.now()) return;
        const timeout = window.setTimeout(() => {
            setEndTurnCooldownUntil(0);
        }, Math.max(0, endTurnCooldownUntil - Date.now()));
        return () => window.clearTimeout(timeout);
    }, [endTurnCooldownUntil]);

    useEffect(() => {
        let cancelled = false;
        queueMicrotask(() => {
            if (cancelled) return;
            setSelectedCardUid(null);
            setSelectedCardMode(null);
            setSelectedDeckExtraCardUid(null);
            setPendingFusionChoiceUid(null);
            setPendingHandActionChoiceUid(null);
            setPendingHandActionSpecialMode(null);
            setMeFirstPendingCard(null);
            setSelectedSetAsideTitanUid(null);
        });
        return () => {
            cancelled = true;
        };
    }, [interactionMode]);

    // 卡牌和基地图集已在模块顶层 initSmashUpAtlases() 同步注册，无需异步加载

    // --- Handlers ---
    const handlePlayMinion = useCallback((cardUid: string, baseIndex: number, intent: MinionUiPlayIntent = 'auto') => {
        if (!isTutorialCommandAllowed(SU_COMMANDS.PLAY_MINION)) {
            playDeniedSound();
            return;
        }
        const stored = myPlayer?.storedCards?.some(entry => entry.uid === cardUid) === true;
        const card = myPlayer?.hand.find(entry => entry.uid === cardUid);
        const playPlan = card ? resolveMinionUiPlayPlan(G, rootPid, card, baseIndex, { intent }) : null;
        const playAsAction = playPlan?.playAsAction === true;
        if (!playAsAction && respondReactionPlayOption({ kind: 'play_minion', cardUid, baseIndex })) {
            setSelectedCardUid(null);
            setSelectedCardMode(null);
            return;
        }
        if (!playAsAction && isReactionChoicePrompt && isCurrentPromptForPlayer) {
            playDeniedSound();
            toast(t('ui.invalid_base_target'));
            setSelectedCardUid(null);
            setSelectedCardMode(null);
            return;
        }
        dispatch(SU_COMMANDS.PLAY_MINION, {
            cardUid,
            baseIndex,
            ...(stored ? { fromStored: true } : {}),
            ...(playAsAction ? { playAsAction: true } : {}),
            ...(playPlan?.replacementHandCardUid ? { replacementHandCardUid: playPlan.replacementHandCardUid } : {}),
        });
        setSelectedCardUid(null);
        setSelectedCardMode(null);
    }, [G, dispatch, isCurrentPromptForPlayer, isReactionChoicePrompt, isTutorialCommandAllowed, myPlayer?.hand, myPlayer?.storedCards, respondReactionPlayOption, rootPid, t]);

    const handlePlayOngoingAction = useCallback((cardUid: string, baseIndex: number) => {
        if (!isTutorialCommandAllowed(SU_COMMANDS.PLAY_ACTION)) {
            playDeniedSound();
            return;
        }
        if (respondReactionPlayOption({ kind: 'play_action', cardUid, baseIndex })) {
            setSelectedCardUid(null);
            setSelectedCardMode(null);
            return;
        }
        // 二次防御：行动额度检查（正常流程在 handleCardClick 已拦截）
        const storedCard = myPlayer?.storedCards?.find(entry => entry.uid === cardUid);
        const stored = storedCard !== undefined;
        const useStasisAction = storedCard?.defId === 'backtimers_lightning_strike'
            && (storedCard.counters ?? 0) > 0;
        if ((!stored || useStasisAction) && myPlayer && myPlayer.actionsPlayed >= myPlayer.actionLimit) {
            playDeniedSound();
            toast(t('ui.action_limit_reached'));
            setSelectedCardUid(null);
            setSelectedCardMode(null);
            return;
        }
        if (isReactionChoicePrompt && isCurrentPromptForPlayer) {
            playDeniedSound();
            toast(t('ui.invalid_base_target'));
            setSelectedCardUid(null);
            setSelectedCardMode(null);
            return;
        }
        dispatch(SU_COMMANDS.PLAY_ACTION, {
            cardUid,
            targetBaseIndex: baseIndex,
            ...(stored ? { fromStored: true } : {}),
            ...(useStasisAction ? { useStasisAction: true } : {}),
        });
        setSelectedCardUid(null);
        setSelectedCardMode(null);
    }, [dispatch, isCurrentPromptForPlayer, isReactionChoicePrompt, isTutorialCommandAllowed, myPlayer, respondReactionPlayOption, t]);

    /** 持续行动卡附着到随从：点击随从时触发 */
    const handlePlayOngoingToMinion = useCallback((cardUid: string, baseIndex: number, minionUid: string) => {
        if (!isTutorialCommandAllowed(SU_COMMANDS.PLAY_ACTION)) {
            playDeniedSound();
            return;
        }
        if (respondReactionPlayOption({ kind: 'play_action', cardUid, baseIndex, targetMinionUid: minionUid })) {
            setSelectedCardUid(null);
            setSelectedCardMode(null);
            return;
        }
        // 二次防御：行动额度检查
        const stored = myPlayer?.storedCards?.some(entry => entry.uid === cardUid) === true;
        if (!stored && myPlayer && myPlayer.actionsPlayed >= myPlayer.actionLimit) {
            playDeniedSound();
            toast(t('ui.action_limit_reached'));
            setSelectedCardUid(null);
            setSelectedCardMode(null);
            return;
        }
        if (isReactionChoicePrompt && isCurrentPromptForPlayer) {
            playDeniedSound();
            toast(t('ui.invalid_base_target'));
            setSelectedCardUid(null);
            setSelectedCardMode(null);
            return;
        }
        dispatch(SU_COMMANDS.PLAY_ACTION, { cardUid, targetBaseIndex: baseIndex, targetMinionUid: minionUid, ...(stored ? { fromStored: true } : {}) });
        setSelectedCardUid(null);
        setSelectedCardMode(null);
    }, [dispatch, isCurrentPromptForPlayer, isReactionChoicePrompt, isTutorialCommandAllowed, myPlayer, respondReactionPlayOption, t]);

    const validateImmediateActionPlay = useCallback((card: CardInstance) => {
        return validate(G, {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: rootPid,
            payload: { cardUid: card.uid, ...(myPlayer?.storedCards?.some(entry => entry.uid === card.uid) ? { fromStored: true } : {}) },
        });
    }, [G, rootPid, myPlayer?.storedCards]);

    const toastCommandFeedback = useCallback((message?: string | null) => {
        if (!message) return;
        if (isUiHintOnlyError(message, i18n, 'smashup')) return;
        toast(message);
    }, [i18n]);

    const handlePlayActionWithoutTarget = useCallback((card: CardInstance) => {
        if (!isTutorialCommandAllowed(SU_COMMANDS.PLAY_ACTION) || !isTutorialTargetAllowed(card.uid)) {
            playDeniedSound();
            return false;
        }

        const validation = validateImmediateActionPlay(card);
        if (!validation.valid) {
            playDeniedSound();
            toastCommandFeedback(validation.error || t('ui.no_valid_targets'));
            setSelectedCardUid(null);
            setSelectedCardMode(null);
            return false;
        }

        const cardDef = getCardDef(card.defId) as ActionCardDef | FusionCardDef | undefined;
        const isSpecialAction = cardDef != null && ('actionSubtype' in cardDef
            ? cardDef.actionSubtype === 'special'
            : cardDef.subtype === 'special');
        const isResponseWindowAction = !!reactionWindow
            && !!cardDef
            && isActionLikeRespondableInWindow(cardDef, reactionWindow.windowType);
        const stored = myPlayer?.storedCards?.some(entry => entry.uid === card.uid) === true;
        if (!stored && !isSpecialAction && !isResponseWindowAction && myPlayer && myPlayer.actionsPlayed >= myPlayer.actionLimit) {
            playDeniedSound();
            toast(t('ui.action_limit_reached'));
            setSelectedCardUid(null);
            setSelectedCardMode(null);
            return false;
        }

        if (respondReactionPlayOption({ kind: 'play_action', cardUid: card.uid })) {
            setSelectedCardUid(null);
            setSelectedCardMode(null);
            return true;
        }
        if (isReactionChoicePrompt && isCurrentPromptForPlayer) {
            playDeniedSound();
            toastCommandFeedback(t('ui.no_valid_targets'));
            setSelectedCardUid(null);
            setSelectedCardMode(null);
            return false;
        }
        dispatch(SU_COMMANDS.PLAY_ACTION, { cardUid: card.uid, ...(stored ? { fromStored: true } : {}) });
        setSelectedCardUid(null);
        setSelectedCardMode(null);
        return true;
    }, [dispatch, isCurrentPromptForPlayer, isReactionChoicePrompt, isTutorialCommandAllowed, isTutorialTargetAllowed, myPlayer, reactionWindow, respondReactionPlayOption, t, validateImmediateActionPlay, toastCommandFeedback]);
    const handleDefeatMunchkinMonster = useCallback((baseIndex: number, monsterUid: string) => {
        if (!playerID || !matchState) {
            playDeniedSound();
            return;
        }
        if (!isTutorialCommandAllowed(SU_COMMANDS.DEFEAT_MUNCHKIN_MONSTER)) {
            playDeniedSound();
            return;
        }

        const command = {
            type: SU_COMMANDS.DEFEAT_MUNCHKIN_MONSTER,
            playerId: playerID,
            payload: { baseIndex, monsterUid },
        };
        const validation = validate(matchState, command);
        if (!validation.valid) {
            playDeniedSound();
            toastCommandFeedback(validation.error || t('ui.no_valid_targets'));
            return;
        }

        dispatch(SU_COMMANDS.DEFEAT_MUNCHKIN_MONSTER, { baseIndex, monsterUid });
    }, [dispatch, isTutorialCommandAllowed, matchState, playerID, t, toastCommandFeedback]);
    const handleDiscardStripSelectCard = useCallback((cardUid: string | null) => {
        setSelectedDeckExtraCardUid(null);
        if (!cardUid) {
            setDiscardStripSelectedUid(null);
            return;
        }
        const discardCard = discardStripCards.find(card => card.uid === cardUid);
        if (discardCard?.mode === 'play_action') {
            if (!isTutorialCommandAllowed(SU_COMMANDS.PLAY_ACTION)) {
                playDeniedSound();
                return;
            }
            dispatch(SU_COMMANDS.PLAY_ACTION, { cardUid, fromDiscard: true });
            setDiscardStripSelectedUid(null);
            return;
        }
        setDiscardStripSelectedUid(cardUid);
    }, [discardStripCards, dispatch, isTutorialCommandAllowed]);
    const enterActionTargetSelection = useCallback((card: CardInstance, cardMode: 'action' | 'ongoing' | 'ongoing-minion' | 'action-minion') => {
        setSelectedDeckExtraCardUid(null);
        if (cardMode !== 'action') {
            const { hasValidTargets, deployBlockReason } = getCardPlayTargetState(card, cardMode);
            if (!hasValidTargets) {
                playDeniedSound();
                toastCommandFeedback(deployBlockReason || t('ui.no_valid_targets'));
                setSelectedCardUid(null);
                setSelectedCardMode(null);
                return false;
            }
        }

        setSelectedCardUid(card.uid);
        setSelectedCardMode(cardMode);
        return true;
    }, [getCardPlayTargetState, t]);

    const handleTitanReactionTrigger = useCallback((titanUid: string) => {
        const optionId = reactionTitanTriggerOptionIdsByUid.get(titanUid);
        if (!optionId) {
            playDeniedSound();
            return;
        }
        respondCurrentPrompt({ optionId });
    }, [reactionTitanTriggerOptionIdsByUid, respondCurrentPrompt]);

    const respondReactionFieldTriggerSource = useCallback((optionId?: string): boolean => {
        if (!reactionFieldTriggerSourcesAreActive || !optionId) return false;
        const source = reactionFieldTriggerSourceOptions.sourceByOptionId.get(optionId);
        pendingReactionFieldTriggerSourceUidRef.current = source && source.kind !== 'base'
            ? String(source.key)
            : null;
        setSelectedCardUid(null);
        setSelectedCardMode(null);
        setSelectedDeckExtraCardUid(null);
        setSelectedFieldPromptSourceUid(null);
        setSelectedSetAsideTitanUid(null);
        respondCurrentPrompt({ optionId });
        return true;
    }, [reactionFieldTriggerSourceOptions.sourceByOptionId, reactionFieldTriggerSourcesAreActive, respondCurrentPrompt]);

    const handleSetAsideTitanSelect = useCallback((titanUid: string) => {
        if (!playerID) return;
        if (respondReactionFieldTriggerSource(reactionFieldTriggerSourceOptions.optionIdsByTitanUid.get(titanUid))) {
            return;
        }
        if (isTitanReactionPrompt && reactionTitanTriggerOptionIdsByUid.has(titanUid)) {
            handleTitanReactionTrigger(titanUid);
            return;
        }
        if (isDirectHandSelectPrompt && currentPrompt && handPromptTitanUids.has(titanUid)) {
            const option = currentPrompt.options.find(
                opt => (opt.value as CardOrTitanChoiceValue | undefined)?.titanUid === titanUid,
            );
            if (option) {
                respondCurrentPrompt({ optionId: option.id });
            } else {
                playDeniedSound();
            }
            return;
        }
        if (titanPromptBaseSelection?.titanUid === titanUid) {
            setSelectedCardUid(null);
            setSelectedCardMode(null);
            setSelectedDeckExtraCardUid(null);
            setPendingFusionChoiceUid(null);
            setDiscardStripSelectedUid(null);
            setMeFirstPendingCard(null);
            setSelectedSetAsideTitanUid((prev) => (prev === titanUid ? null : titanUid));
            return;
        }
        if (shouldLockNormalHandInteraction) {
            playDeniedSound();
            return;
        }
        const activation = setAsideTitanActivationState.get(titanUid);
        if (!activation || activation.baseIndices.size === 0) {
            playDeniedSound();
            if (activation?.firstError) {
                toastCommandFeedback(activation.firstError);
            }
            return;
        }

        setSelectedCardUid(null);
        setSelectedCardMode(null);
        setSelectedDeckExtraCardUid(null);
        setPendingFusionChoiceUid(null);
        setDiscardStripSelectedUid(null);
        setMeFirstPendingCard(null);
        setSelectedSetAsideTitanUid((prev) => (prev === titanUid ? null : titanUid));
    }, [playerID, respondReactionFieldTriggerSource, reactionFieldTriggerSourceOptions.optionIdsByTitanUid, isTitanReactionPrompt, reactionTitanTriggerOptionIdsByUid, shouldLockNormalHandInteraction, isDirectHandSelectPrompt, currentPrompt, handPromptTitanUids, respondCurrentPrompt, titanPromptBaseSelection, setAsideTitanActivationState, toastCommandFeedback, handleTitanReactionTrigger]);

    // VIEWING STATE
    const cardMagnifyRef = useRef<CardMagnifyControllerHandle>(null);
    const setViewingCard = useCallback((target: CardMagnifyTarget | null) => {
        cardMagnifyRef.current?.setTarget(target);
    }, []);

    const backtimersStasisCards = useMemo<BacktimersStasisDisplayCard[]>(() => {
        const orderedPlayerIds = playerDisplayOrder.length > 0
            ? playerDisplayOrder
            : Object.keys(corePlayers);
        return orderedPlayerIds.flatMap((pid) => {
            const player = corePlayers[pid];
            if (!player) return [];
            return (player.storedCards ?? [])
                .filter(isVisibleBacktimersStasisCard)
                .map(card => ({
                    playerId: pid,
                    playerName: playerNames[pid] ?? `P${Number(pid) + 1}`,
                    card,
            }));
        });
    }, [corePlayers, playerDisplayOrder, playerNames]);

    const [isBacktimersStasisOpen, setBacktimersStasisOpen] = useState(false);
    useEffect(() => {
        if (backtimersStasisCards.length === 0 && isBacktimersStasisOpen) {
            setBacktimersStasisOpen(false);
        }
    }, [backtimersStasisCards.length, isBacktimersStasisOpen]);

    const backtimersStasisDock = backtimersStasisCards.length > 0 ? (
        <div
            className="relative pointer-events-auto"
            data-testid="su-backtimers-stasis-dock"
            data-stasis-card-count={backtimersStasisCards.length}
        >
            <button
                type="button"
                data-testid="su-backtimers-stasis-entry"
                data-stasis-card-count={backtimersStasisCards.length}
                aria-expanded={isBacktimersStasisOpen}
                className={`smashup-note-surface flex items-center gap-2 rounded-full border-2 px-3 py-1.5 shadow-[0_8px_18px_rgba(31,20,10,0.32)] transition hover:-translate-y-0.5 ${isBacktimersStasisOpen ? 'ring-2 ring-amber-300' : ''}`}
                title={t('ui.backtimers_stasis_zone_title')}
                onClick={(event) => {
                    event.stopPropagation();
                    setBacktimersStasisOpen(prev => !prev);
                }}
            >
                <span className="text-xs font-black uppercase tracking-[0.04em]">{t('ui.backtimers_stasis_zone_title')}</span>
                <span className="smashup-chip-inverse rounded-full px-2 py-0.5 text-[11px] font-black">
                    {t('ui.card_count_short', { count: backtimersStasisCards.length })}
                </span>
            </button>
            {isBacktimersStasisOpen && (
                <div
                    data-testid="su-backtimers-stasis-zone"
                    data-stasis-card-count={backtimersStasisCards.length}
                    data-stasis-anchor="top-left-hud"
                    className={`absolute top-[calc(100%+0.55rem)] z-50 w-max min-w-[8.5rem] max-w-[min(92vw,36rem)] pointer-events-auto ${isMobileViewport ? 'left-0' : 'left-0'}`}
                    onClick={(event) => event.stopPropagation()}
                >
                    <div className="smashup-paper-panel rounded-lg border-2 p-3 shadow-[0_12px_28px_rgba(31,20,10,0.42)] backdrop-blur-sm">
                        <div className="flex items-center justify-between gap-3">
                            <div className="smashup-text-main text-sm font-black uppercase tracking-[0.04em]">
                                {t('ui.backtimers_stasis_zone_title')}
                            </div>
                            <div className="flex items-center gap-2">
                                <div className="smashup-chip rounded-full border px-2 py-0.5 text-[11px] font-black">
                                    {t('ui.card_count_short', { count: backtimersStasisCards.length })}
                                </div>
                                <button
                                    type="button"
                                    data-testid="su-backtimers-stasis-close"
                                    className="smashup-chip rounded-full border px-2 py-0.5 text-[11px] font-black"
                                    onClick={(event) => {
                                        event.stopPropagation();
                                        setBacktimersStasisOpen(false);
                                    }}
                                >
                                    {t('ui.close')}
                                </button>
                            </div>
                        </div>
                        <div className="mt-2 flex max-w-full gap-2 overflow-x-auto overflow-y-hidden pb-1 pr-1">
                            {backtimersStasisCards.map(({ playerId: ownerPlayerId, playerName, card }) => {
                                const def = getCardDef(card.defId);
                                const cardName = resolveCardName(def, t) || card.defId;
                                const counters = Math.max(0, card.counters ?? 0);
                                const statusLabel = counters > 0
                                    ? t('ui.backtimers_stasis_counters', { count: counters })
                                    : t('ui.backtimers_stasis_ready');
                                const previewRef = getSmashUpRendererPreviewRef(card.defId, {
                                    cardUid: card.uid,
                                    disableHoverOverlay: true,
                                });
                                const magnifyType: CardMagnifyTarget['type'] = def?.type === 'minion' ? 'minion' : 'action';
                                return (
                                    <button
                                        key={`${ownerPlayerId}-${card.uid}`}
                                        type="button"
                                        data-testid={`su-backtimers-stasis-card-${card.uid}`}
                                        data-stasis-card-uid={card.uid}
                                        data-stasis-owner-id={ownerPlayerId}
                                        data-stasis-counters={counters}
                                        data-stasis-ready={counters <= 0 ? 'true' : 'false'}
                                        className={`smashup-card-frame ${isMobileViewport ? 'w-[4.75rem]' : 'w-[4.45rem]'} group/stasis relative shrink-0 rounded-md border p-1 text-left shadow-[0_5px_12px_rgba(67,43,20,0.24)] transition-transform hover:-translate-y-1 hover:shadow-[0_10px_20px_rgba(67,43,20,0.28)]`}
                                        title={`${playerName} · ${cardName} · ${statusLabel}`}
                                        onClick={(event) => {
                                            event.stopPropagation();
                                            if (ownerPlayerId === playerID
                                                && card.defId === 'backtimers_lightning_strike'
                                                && counters > 0
                                                && isMyTurn
                                                && phase === 'playCards'
                                                && !shouldLockNormalHandInteraction) {
                                                if (myPlayer && myPlayer.actionsPlayed >= myPlayer.actionLimit) {
                                                    playDeniedSound();
                                                    toast(t('ui.action_limit_reached'));
                                                    return;
                                                }
                                                if (!isTutorialCommandAllowed(SU_COMMANDS.PLAY_ACTION)) {
                                                    playDeniedSound();
                                                    return;
                                                }
                                                setSelectedCardUid(card.uid);
                                                setSelectedCardMode('ongoing');
                                                setBacktimersStasisOpen(false);
                                                return;
                                            }
                                            if (ownerPlayerId === playerID && counters === 0 && isMyTurn && phase === 'playCards'
                                                && !shouldLockNormalHandInteraction) {
                                                if (card.type === 'fusion') {
                                                    setSelectedCardUid(card.uid);
                                                    setSelectedCardMode(null);
                                                    setPendingFusionChoiceUid(card.uid);
                                                    setBacktimersStasisOpen(false);
                                                    return;
                                                }
                                                const mode = resolvePlayableCardMode(card);
                                                if (mode === 'action') {
                                                    if (handlePlayActionWithoutTarget(card)) setBacktimersStasisOpen(false);
                                                    return;
                                                }
                                                if (mode === 'minion' || mode === 'ongoing' || mode === 'ongoing-minion' || mode === 'action-minion') {
                                                    setSelectedCardUid(card.uid);
                                                    setSelectedCardMode(mode);
                                                    setBacktimersStasisOpen(false);
                                                    return;
                                                }
                                            }
                                            setViewingCard({ defId: card.defId, type: magnifyType });
                                        }}
                                    >
                                        <div className="smashup-card-inner relative aspect-[0.714] overflow-hidden rounded-sm">
                                            {previewRef ? (
                                                <CardPreview
                                                    previewRef={previewRef}
                                                    className="h-full w-full"
                                                    title={cardName}
                                                />
                                            ) : (
                                                <div className="flex h-full w-full items-center justify-center p-1 text-center text-[10px] font-black text-white">
                                                    {cardName}
                                                </div>
                                            )}
                                            <div
                                                data-testid={`su-backtimers-stasis-badge-${card.uid}`}
                                                className={`absolute left-1 top-1 rounded px-1.5 py-0.5 text-[9px] font-black shadow ${counters > 0 ? 'bg-violet-700 text-white' : 'bg-emerald-500 text-emerald-950'}`}
                                            >
                                                {counters > 0 ? t('ui.backtimers_stasis_overlay') : t('ui.backtimers_stasis_ready_short')}
                                            </div>
                                            <div
                                                data-testid={`su-backtimers-stasis-counter-${card.uid}`}
                                                className={`absolute right-1 top-1 rounded-full px-1.5 py-0.5 text-[10px] font-black shadow ${counters > 0 ? 'bg-slate-950 text-white' : 'bg-emerald-500 text-emerald-950'}`}
                                            >
                                                {counters > 0 ? counters : t('ui.backtimers_stasis_ready_short')}
                                            </div>
                                            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/45 to-transparent px-1 pb-1 pt-4">
                                                <div className="truncate text-center text-[9px] font-black text-white drop-shadow">
                                                    {playerName}
                                                </div>
                                            </div>
                                        </div>
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                </div>
            )}
        </div>
    ) : null;

    useEffect(() => {
        if (currentPrompt && !shouldRenderPromptInOverlay) {
            setViewingCard(null);
        }
    }, [currentPrompt, currentPrompt?.id, shouldRenderPromptInOverlay, setViewingCard]);

    const handleBaseClick = useCallback((index: number) => {
        if (!G || !core) return;
        // Me First! 基地选择模式：打出需要基地目标的 Special 卡
        if (meFirstPendingCard) {
            if (!meFirstEligibleBaseIndices.has(index)) {
                toast(t('ui.invalid_base_target'));
                return;
            }
            const shouldShowImmediateNoTargetFeedback = (() => {
                if (meFirstPendingCard.defId !== 'giant_ant_we_are_the_champions' && meFirstPendingCard.defId !== 'giant_ant_we_are_the_champions_pod') {
                    return false;
                }
                const sourceCandidates = (core.bases[index]?.minions ?? []).filter(
                    minion => minion.controller === rootPid && minion.powerCounters > 0,
                );
                if (sourceCandidates.length === 0) {
                    return false;
                }
                const ownMinions = core.bases.flatMap(base => base.minions).filter(minion => minion.controller === rootPid);
                return !sourceCandidates.some(source => ownMinions.some(target => target.uid !== source.uid));
            })();
            if (shouldShowImmediateNoTargetFeedback) {
                toast(t('ui.no_valid_targets'));
            }
            if (respondReactionPlayOption({ kind: 'play_action', cardUid: meFirstPendingCard.cardUid, baseIndex: index })) {
                setMeFirstPendingCard(null);
                return;
            }
            if (isReactionChoicePrompt && isCurrentPromptForPlayer) {
                playDeniedSound();
                toast(t('ui.invalid_base_target'));
                setMeFirstPendingCard(null);
                return;
            }
            dispatch(SU_COMMANDS.PLAY_ACTION, { cardUid: meFirstPendingCard.cardUid, targetBaseIndex: index });
            setMeFirstPendingCard(null);
            return;
        }
        // 弃牌堆出牌模式：选中随从后点基地
        if (discardStripSelectedUid) {
            if (!discardStripAllowedBases.has(index)) {
                toast(t('ui.invalid_base_target'));
                return;
            }
            const discardCard = discardStripCards.find(card => card.uid === discardStripSelectedUid);
            if (!discardCard) {
                setDiscardStripSelectedUid(null);
                return;
            }
            // interaction 驱动模式（僵尸领主等）：合并 cardUid + baseIndex 响应
            if (isDiscardMinionPrompt && currentPrompt) {
                if (discardCard.optionId) {
                    respondCurrentPrompt({ optionId: discardCard.optionId, mergedValue: { ...discardCard.optionValue as Record<string, unknown>, baseIndex: index } });
                }
                setDiscardStripSelectedUid(null);
                return;
            }
            if (discardCard.mode === 'activate_special_base') {
                dispatch(SU_COMMANDS.ACTIVATE_SPECIAL, { discardCardUid: discardStripSelectedUid, baseIndex: index });
                setDiscardStripSelectedUid(null);
                return;
            }
            if (discardCard.mode === 'activate_special_minion') {
                toast(t('ui.select_target_minion_hint'));
                return;
            }
            if (discardCard.mode === 'play_action_minion') {
                if (discardStripAllowedMinionUids.size === 0) {
                    dispatch(SU_COMMANDS.PLAY_ACTION, { cardUid: discardStripSelectedUid, targetBaseIndex: index, fromDiscard: true });
                    setDiscardStripSelectedUid(null);
                    return;
                }
                toast(t('ui.select_target_minion_hint'));
                return;
            }
            // 正常弃牌堆出牌模式
            dispatch(SU_COMMANDS.PLAY_MINION, { cardUid: discardStripSelectedUid, baseIndex: index, fromDiscard: true });
            setDiscardStripSelectedUid(null);
            return;
        }
        if (activeSelectedSetAsideTitanUid && playerID) {
            if (!selectedTitanDeployableBaseIndices.has(index)) {
                toast(t('ui.invalid_base_target'));
                return;
            }
            if (titanPromptBaseSelection?.titanUid === activeSelectedSetAsideTitanUid && currentPrompt) {
                const option = currentPrompt.options.find(
                    opt => !opt.disabled && (opt.value as { baseIndex?: number })?.baseIndex === index
                );
                if (option) {
                    respondCurrentPrompt({ optionId: option.id });
                }
                setSelectedSetAsideTitanUid(null);
                return;
            }
            dispatch(SU_COMMANDS.ACTIVATE_SPECIAL, { titanUid: activeSelectedSetAsideTitanUid, baseIndex: index });
            setSelectedSetAsideTitanUid(null);
            return;
        }
        if (respondReactionFieldTriggerSource(reactionFieldTriggerSourceOptions.optionIdsByBaseIndex.get(index))) {
            return;
        }
        if (reactionFieldTriggerSourcesAreActive && reactionFieldTriggerSourceOptions.optionIdsByBaseIndex.size > 0) {
            playDeniedSound();
            return;
        }
        if (fieldSourceTargetPrompt) {
            if (!selectedFieldPromptSourceUid || !fieldSourceTargetPrompt.sourceTargetOptions.has(selectedFieldPromptSourceUid)) {
                playDeniedSound();
                return;
            }
            const optionId = fieldSourceTargetOptionIdsByBaseIndex.get(index);
            if (!optionId) {
                toast(t('ui.invalid_base_target'));
                return;
            }
            setSelectedCardUid(null);
            setSelectedCardMode(null);
            setSelectedFieldPromptSourceUid(null);
            respondCurrentPrompt({ optionId });
            return;
        }
        // 基地选择交互模式：直接响应 interaction
        if (isBaseSelectPrompt && currentPrompt) {
            if (!selectableBaseIndices.has(index)) {
                toast(t('ui.invalid_base_target'));
                return;
            }
            const option = currentPrompt.options.find(
                opt => !opt.disabled && (opt.value as { baseIndex?: number })?.baseIndex === index
            );
            if (option) {
                setSelectedCardUid(null);
                setSelectedCardMode(null);
                respondCurrentPrompt({ optionId: option.id });
            }
            return;
        }
        if (selectedDeckExtraCardUid) {
            if (!deckExtraDeployableBaseIndices.has(index)) {
                toast(t('ui.invalid_base_target'));
                return;
            }
            dispatch(SU_COMMANDS.PLAY_MINION, {
                cardUid: selectedDeckExtraCardUid,
                baseIndex: index,
                fromDeck: true,
            });
            setSelectedDeckExtraCardUid(null);
            return;
        }
        if (selectedCardUid) {
            if (shouldLockNormalHandInteraction) {
                playDeniedSound();
                setSelectedCardUid(null);
                setSelectedCardMode(null);
                return;
            }
            if (selectedCardMode === 'ongoing-minion' || selectedCardMode === 'action-minion') {
                // 需要选择随从，点击基地无效
                toast(t(selectedCardMode === 'action-minion' ? 'ui.select_target_minion_hint' : 'ui.select_minion_hint'));
                return;
            }
            
            // Me First! 响应窗口期间打出 beforeScoringPlayable 随从：检查响应窗口状态
            if (reactionWindow?.windowType === 'meFirst') {
                const card = myPlayer?.hand.find(c => c.uid === selectedCardUid);
                if (card && isMinionLikeRespondableInWindow(card.defId, 'meFirst')) {
                    // 检查是否还是当前响应者
                    if (playerID !== reactionWindow.activePlayerId) {
                        toast(t('ui.wait_for_your_turn'));
                        setSelectedCardUid(null);
                        setSelectedCardMode(null);
                        return;
                    }
                }
            }
            
            // 被限制的基地不可部署
            if (!deployableBaseIndices.has(index)) {
                toastCommandFeedback(deployBlockReason || t('ui.invalid_base_target'));
                return;
            }
            if (selectedCardMode === 'action') {
                playDeniedSound();
                return;
            }
            if (selectedCardMode === 'hand-special') {
                dispatch(SU_COMMANDS.ACTIVATE_SPECIAL, { handCardUid: selectedCardUid, baseIndex: index });
                setSelectedCardUid(null);
                setSelectedCardMode(null);
                return;
            }
            if (selectedCardMode === 'ongoing') {
                handlePlayOngoingAction(selectedCardUid, index);
            } else if (selectedCardMode === 'minion-replacement') {
                handlePlayMinion(selectedCardUid, index, 'replacement');
            } else {
                handlePlayMinion(selectedCardUid, index);
            }
            return;
        }
        if (usableActiveBaseAbilityIndices.has(index)) {
            if (!isTutorialCommandAllowed(SU_COMMANDS.USE_BASE_ABILITY)) {
                playDeniedSound();
                return;
            }
            dispatch(SU_COMMANDS.USE_BASE_ABILITY, { baseIndex: index });
        }
    }, [selectedCardUid, selectedCardMode, selectedDeckExtraCardUid, deckExtraDeployableBaseIndices, activeSelectedSetAsideTitanUid, selectedTitanDeployableBaseIndices, titanPromptBaseSelection, currentPrompt, respondCurrentPrompt, respondReactionPlayOption, respondReactionFieldTriggerSource, reactionFieldTriggerSourceOptions.optionIdsByBaseIndex, reactionFieldTriggerSourcesAreActive, handlePlayMinion, handlePlayOngoingAction, t, isBaseSelectPrompt, selectableBaseIndices, dispatch, meFirstPendingCard, deployableBaseIndices, deployBlockReason, discardStripSelectedUid, discardStripAllowedBases, isDiscardMinionPrompt, discardStripCards, meFirstEligibleBaseIndices, reactionWindow, playerID, myPlayer, usableActiveBaseAbilityIndices, isTutorialCommandAllowed, shouldLockNormalHandInteraction, toastCommandFeedback, toast, isReactionChoicePrompt, isCurrentPromptForPlayer, fieldSourceTargetPrompt, selectedFieldPromptSourceUid, fieldSourceTargetOptionIdsByBaseIndex]);

    const handleBuriedCardSelect = useCallback((cardUid: string) => {
        if (!isBuriedSelectPrompt || !currentPrompt) return;
        const optionMeta = buriedPromptOptionsByUid.get(cardUid);
        if (!optionMeta || optionMeta.disabled) return;

        if (isMultiBuriedSelect) {
            setMultiSelectedOptionIds(prev => {
                const next = new Set(prev);
                if (next.has(optionMeta.optionId)) {
                    next.delete(optionMeta.optionId);
                } else if (next.size < multiMinionConstraints.max) {
                    next.add(optionMeta.optionId);
                }
                return next;
            });
            return;
        }

        respondCurrentPrompt({ optionId: optionMeta.optionId });
    }, [buriedPromptOptionsByUid, currentPrompt, dispatch, isBuriedSelectPrompt, isMultiBuriedSelect, multiMinionConstraints.max]);

    const handleCardClick = useCallback((card: CardInstance) => {
        setSelectedDeckExtraCardUid(null);
        if (activeSelectedSetAsideTitanUid) {
            setSelectedSetAsideTitanUid(null);
        }
        if (shouldLockNormalHandInteraction) {
            playDeniedSound();
            return;
        }
        if (isDirectHandSelectPrompt && currentPrompt) {
            const option = currentPrompt.options.find(
                opt => !opt.disabled && (opt.value as { cardUid?: string })?.cardUid === card.uid
            );
            if (option) {
                if (isMultiDirectHandSelect) {
                    setMultiSelectedOptionIds(prev => {
                        const next = new Set(prev);
                        if (next.has(option.id)) {
                            next.delete(option.id);
                        } else if (next.size < multiMinionConstraints.max) {
                            next.add(option.id);
                        }
                        return next;
                    });
                    return;
                }
                respondCurrentPrompt({ optionId: option.id });
            } else {
                playDeniedSound();
                toast(t('ui.card_not_in_options'));
            }
            return;
        }

        if (needDiscard) {
            setDiscardSelection(prev => {
                const next = new Set(prev);
                if (next.has(card.uid)) {
                    next.delete(card.uid);
                } else if (next.size < discardCount) {
                    next.add(card.uid);
                }
                return next;
            });
            return;
        }

        if (isReactionChoicePrompt && isCurrentPromptForPlayer) {
            const triggerOptionId = reactionHandTriggerOptions.optionIdsByCardUid.get(card.uid);
            if (triggerOptionId) {
                respondCurrentPrompt({ optionId: triggerOptionId });
                return;
            }
            const targetState = reactionChoiceTargetStateByCardUid.get(card.uid);
            if (!targetState || !reactionChoicePlayableCardUids.has(card.uid)) {
                playDeniedSound();
                return;
            }

            if (selectedCardUid === card.uid) {
                setSelectedCardUid(null);
                setSelectedCardMode(null);
                setPendingFusionChoiceUid(null);
                return;
            }

            if (isCardMinionLike(card)) {
                setSelectedCardUid(card.uid);
                setSelectedCardMode('minion');
                setPendingFusionChoiceUid(null);
                return;
            }

            if (!isCardActionLike(card)) {
                playDeniedSound();
                return;
            }

            if (targetState.minionUids.size > 0) {
                const cardDef = getCardDef(card.defId) as ActionCardDef | FusionCardDef | undefined;
                const isOngoing = cardDef != null && 'subtype' in cardDef && cardDef.subtype === 'ongoing';
                setSelectedCardUid(card.uid);
                setSelectedCardMode(isOngoing ? 'ongoing-minion' : 'action-minion');
                setPendingFusionChoiceUid(null);
                return;
            }

            if (targetState.baseIndices.size > 0) {
                setSelectedCardUid(card.uid);
                setSelectedCardMode('ongoing');
                setPendingFusionChoiceUid(null);
                return;
            }

            if (targetState.hasUntargetedAction && respondReactionPlayOption({ kind: 'play_action', cardUid: card.uid })) {
                setSelectedCardUid(null);
                setSelectedCardMode(null);
                setPendingFusionChoiceUid(null);
                return;
            }

            playDeniedSound();
            toastCommandFeedback(t('ui.no_valid_targets'));
            return;
        }

        const isInResponseWindow = isMeFirstResponse || isAfterScoringResponse;
        if (isInResponseWindow) {
            if (isReactionChoicePrompt && isCurrentPromptForPlayer && !reactionChoicePlayableCardUids.has(card.uid)) {
                playDeniedSound();
                return;
            }

            const windowType = reactionWindow?.windowType;
            if (!windowType || !canCardBePlayedInResponseWindowForMatchState(G, card, windowType)) {
                playDeniedSound();
                return;
            }

            if (isCardMinionLike(card)) {
                if (selectedCardUid === card.uid) {
                    setSelectedCardUid(null);
                    setSelectedCardMode(null);
                    setPendingFusionChoiceUid(null);
                } else {
                    setSelectedCardUid(card.uid);
                    setSelectedCardMode('minion');
                    setPendingFusionChoiceUid(null);
                }
                return;
            }

            if (!isCardActionLike(card)) {
                playDeniedSound();
                return;
            }
            const cardDef = getCardDef(card.defId) as ActionCardDef | FusionCardDef | undefined;
            if (!cardDef || !isActionLikeRespondableInWindow(cardDef, windowType)) {
                playDeniedSound();
                return;
            }

            // A response-window action may expose a separate hand Special. Resolve that
            // activation through ACTIVATE_SPECIAL so it uses the special effect and timing.
            if (card.type === 'action' && getHandSpecialPlayableBaseIndices(G, rootPid, card.uid).size > 0) {
                setSelectedCardUid(card.uid);
                setSelectedCardMode('hand-special');
                setPendingFusionChoiceUid(null);
                return;
            }

            if (actionLikeNeedsResponseWindowBase(cardDef)) {
                if (getResponseWindowPlayableBaseIndicesForMatchState(G, card.defId, windowType, rootPid).length === 0) {
                    playDeniedSound();
                    toast(t('ui.no_valid_targets'));
                    return;
                }
                setMeFirstPendingCard({ cardUid: card.uid, defId: card.defId });
                setSelectedCardUid(null);
                setSelectedCardMode(null);
                return;
            }

            if (selectedCardUid === card.uid && selectedCardMode === 'action') {
                handlePlayActionWithoutTarget(card);
            } else {
                const actionValidation = validateImmediateActionPlay(card);
                if (!actionValidation.valid) {
                    playDeniedSound();
                    toastCommandFeedback(actionValidation.error || t('ui.no_valid_targets'));
                    setSelectedCardUid(null);
                    setSelectedCardMode(null);
                    return;
                }
                setSelectedCardUid(card.uid);
                setSelectedCardMode('action');
                setPendingFusionChoiceUid(null);
            }
            return;
        }

        if (!isMyTurn || phase !== 'playCards') {
            playDeniedSound();
            toast(t('ui.invalid_play'));
            return;
        }

        const commandType = isCardActionLike(card) ? SU_COMMANDS.PLAY_ACTION : SU_COMMANDS.PLAY_MINION;
        if (!isTutorialCommandAllowed(commandType)) {
            playDeniedSound();
            return;
        }

        if (!isTutorialTargetAllowed(card.uid)) {
            playDeniedSound();
            return;
        }

        if (card.type === 'minion') {
            const regularMinionBaseIndices = getRegularMinionPlayableBaseIndices(matchState, rootPid, card.uid);
            if (shouldOfferHandSpecialActionChoice({
                matchState,
                playerId: rootPid,
                card,
                normalPlayableBaseIndices: regularMinionBaseIndices,
            })) {
                setPendingHandActionChoiceUid(card.uid);
                setPendingHandActionSpecialMode('hand-special');
                setPendingFusionChoiceUid(null);
                setSelectedCardUid(card.uid);
                setSelectedCardMode(null);
                return;
            }
            if (shouldPreferHandSpecialSelection({
                matchState,
                playerId: rootPid,
                card,
                normalPlayableBaseIndices: regularMinionBaseIndices,
            })) {
                if (selectedCardUid === card.uid && selectedCardMode === 'hand-special') {
                    setSelectedCardUid(null);
                    setSelectedCardMode(null);
                    setPendingHandActionChoiceUid(null);
                    setPendingHandActionSpecialMode(null);
                } else {
                    setSelectedCardUid(card.uid);
                    setSelectedCardMode('hand-special');
                    setPendingHandActionChoiceUid(null);
                    setPendingHandActionSpecialMode(null);
                }
                return;
            }
            if (shouldOfferMinionReplacementActionChoice({
                matchState,
                playerId: rootPid,
                card,
                regularPlayableBaseIndices: regularMinionBaseIndices,
            })) {
                setPendingHandActionChoiceUid(card.uid);
                setPendingHandActionSpecialMode('minion-replacement');
                setPendingFusionChoiceUid(null);
                setSelectedCardUid(card.uid);
                setSelectedCardMode(null);
                return;
            }
            if (shouldPreferMinionReplacementSelection({
                matchState,
                playerId: rootPid,
                card,
                regularPlayableBaseIndices: regularMinionBaseIndices,
            })) {
                if (selectedCardUid === card.uid && selectedCardMode === 'minion-replacement') {
                    setSelectedCardUid(null);
                    setSelectedCardMode(null);
                } else {
                    setSelectedCardUid(card.uid);
                    setSelectedCardMode('minion-replacement');
                }
                setPendingHandActionChoiceUid(null);
                setPendingHandActionSpecialMode(null);
                return;
            }
        }

        if (card.type === 'fusion') {
            if (selectedCardUid === card.uid && !pendingFusionChoiceUid) {
                setSelectedCardUid(null);
                setSelectedCardMode(null);
                return;
            }
            setPendingFusionChoiceUid(card.uid);
            setPendingHandActionChoiceUid(null);
            setPendingHandActionSpecialMode(null);
            setSelectedCardUid(card.uid);
            setSelectedCardMode(null);
            return;
        }

        if (card.type === 'action') {
            const cardDef = getCardDef(card.defId) as ActionCardDef | undefined;
            if (cardDef?.subtype !== 'special' && myPlayer && myPlayer.actionsPlayed >= myPlayer.actionLimit) {
                playDeniedSound();
                toast(t('ui.action_limit_reached'));
                return;
            }

            const cardMode = resolvePlayableCardMode(card);
            if (cardMode === 'ongoing' || cardMode === 'ongoing-minion' || cardMode === 'action-minion') {
                if (selectedCardUid === card.uid && selectedCardMode === cardMode) {
                    setSelectedCardUid(null);
                    setSelectedCardMode(null);
                } else {
                    enterActionTargetSelection(card, cardMode);
                }
                return;
            }

            if (selectedCardUid === card.uid && selectedCardMode === 'action') {
                handlePlayActionWithoutTarget(card);
            } else {
                const actionValidation = validateImmediateActionPlay(card);
                if (!actionValidation.valid) {
                    playDeniedSound();
                    toastCommandFeedback(actionValidation.error || t('ui.no_valid_targets'));
                    setSelectedCardUid(null);
                    setSelectedCardMode(null);
                    return;
                }
                setSelectedCardUid(card.uid);
                setSelectedCardMode('action');
            }
            return;
        }

        if (selectedCardUid === card.uid) {
            setSelectedCardUid(null);
            setSelectedCardMode(null);
            setPendingHandActionChoiceUid(null);
            setPendingHandActionSpecialMode(null);
        } else {
            setSelectedCardUid(card.uid);
            setSelectedCardMode('minion');
            setPendingHandActionChoiceUid(null);
            setPendingHandActionSpecialMode(null);
        }
    }, [activeSelectedSetAsideTitanUid, currentPrompt, discardCount, enterActionTargetSelection, G, getDeployableBaseStateForCard, handlePlayActionWithoutTarget, isAfterScoringResponse, isCurrentPromptForPlayer, isDirectHandSelectPrompt, isMeFirstResponse, isMyTurn, isMultiDirectHandSelect, isReactionChoicePrompt, isTutorialCommandAllowed, isTutorialTargetAllowed, matchState, multiMinionConstraints.max, myPlayer, needDiscard, pendingFusionChoiceUid, phase, reactionChoicePlayableCardUids, reactionChoiceTargetStateByCardUid, reactionHandTriggerOptions.optionIdsByCardUid, reactionWindow, resolvePlayableCardMode, respondReactionPlayOption, rootPid, selectedCardMode, selectedCardUid, shouldLockNormalHandInteraction, t, validateImmediateActionPlay, toastCommandFeedback, respondCurrentPrompt]);

    const confirmFusionPlayAs = useCallback((playAs: 'minion' | 'action') => {
        if (!pendingFusionChoiceUid || !myPlayer) return;
        const card = myPlayer.hand.find(c => c.uid === pendingFusionChoiceUid) ?? myPlayer.storedCards?.find(c => c.uid === pendingFusionChoiceUid);
        if (!card || card.type !== 'fusion') return;
        const isStored = myPlayer.storedCards?.some(entry => entry.uid === card.uid) === true;
        const def = getCardDef(card.defId) as FusionCardDef | undefined;
        if (!def) return;

        setPendingFusionChoiceUid(null);

        if (playAs === 'minion') {
            setSelectedCardUid(card.uid);
            setSelectedCardMode('minion');
            return;
        }

        if (!isStored && phase === 'playCards' && def.actionSubtype !== 'special' && myPlayer.actionsPlayed >= myPlayer.actionLimit) {
            playDeniedSound();
            toast(t('ui.action_limit_reached'));
            setSelectedCardUid(null);
            setSelectedCardMode(null);
            return;
        }

        const targetMode = getActionPlayTargetMode(def);
        if (targetMode === 'minion' || targetMode === 'base') {
            enterActionTargetSelection(
                card,
                targetMode === 'minion' && def.actionSubtype === 'ongoing' ? 'ongoing-minion'
                    : targetMode === 'minion' ? 'action-minion'
                        : 'ongoing',
            );
            return;
        }

        if (isStored) {
            handlePlayActionWithoutTarget(card);
        } else {
            setSelectedCardUid(card.uid);
            setSelectedCardMode('action');
        }
    }, [enterActionTargetSelection, handlePlayActionWithoutTarget, myPlayer, pendingFusionChoiceUid, phase, t]);

    const closeHandActionChoice = useCallback(() => {
        setPendingHandActionChoiceUid(null);
        setPendingHandActionSpecialMode(null);
        setSelectedCardUid(null);
        setSelectedCardMode(null);
    }, []);

    const confirmHandActionChoice = useCallback((mode: 'minion' | 'hand-special') => {
        if (!pendingHandActionChoiceUid || !myPlayer) return;
        const card = myPlayer.hand.find(c => c.uid === pendingHandActionChoiceUid);
        const specialMode = pendingHandActionSpecialMode ?? 'hand-special';
        setPendingHandActionChoiceUid(null);
        setPendingHandActionSpecialMode(null);
        if (!card || card.type !== 'minion') {
            setSelectedCardUid(null);
            setSelectedCardMode(null);
            return;
        }

        if (mode === 'minion') {
            const normalPlayableBaseIndices = getRegularMinionPlayableBaseIndices(G, rootPid, card.uid);
            if (normalPlayableBaseIndices.size === 0) {
                playDeniedSound();
                toastCommandFeedback(t('ui.no_valid_targets'));
                setSelectedCardUid(null);
                setSelectedCardMode(null);
                return;
            }
        } else if (
            specialMode === 'hand-special'
                ? getHandSpecialPlayableBaseIndices(G, rootPid, card.uid).size === 0
                : getMinionReplacementPlayableBaseIndices(G, rootPid, card).size === 0
        ) {
            playDeniedSound();
            toastCommandFeedback(t('ui.no_valid_targets'));
            setSelectedCardUid(null);
            setSelectedCardMode(null);
            return;
        }

        setSelectedCardUid(card.uid);
        setSelectedCardMode(mode === 'minion' ? 'minion' : specialMode);
    }, [G, myPlayer, pendingHandActionChoiceUid, pendingHandActionSpecialMode, rootPid, t, toastCommandFeedback]);

    const pendingHandActionChoiceCard = useMemo(() => {
        if (!pendingHandActionChoiceUid || !myPlayer) return null;
        return myPlayer.hand.find(card => card.uid === pendingHandActionChoiceUid) ?? null;
    }, [myPlayer, pendingHandActionChoiceUid]);

    const handleMonsterSelect = useCallback((baseIndex: number, monsterUid: string) => {
        if (!isMonsterSelectPrompt || !currentPrompt) return;
        const option = currentPrompt.options.find((candidate) => {
            if (candidate.disabled) return false;
            const value = candidate.value as { monsterUid?: unknown; baseIndex?: unknown } | undefined;
            return value?.monsterUid === monsterUid && value.baseIndex === baseIndex;
        });
        if (!option) return;

        respondCurrentPrompt({ optionId: option.id });
    }, [currentPrompt, isMonsterSelectPrompt, respondCurrentPrompt]);

    /** 随从点击回调：ongoing-minion 模式下附着行动卡到随从，或交互驱动的随从选择 */
    const handleMinionSelect = useCallback((minionUid: string, baseIndex: number) => {
        if (fieldSourceActionPrompt) {
            const optionId = fieldSourceActionOptionIdsBySourceUid?.get(minionUid);
            if (optionId) {
                setSelectedCardUid(null);
                setSelectedCardMode(null);
                setSelectedFieldPromptSourceUid(null);
                respondCurrentPrompt({ optionId });
                return;
            }
            playDeniedSound();
            return;
        }
        if (fieldSourceTargetPrompt) {
            const selectedSourceEntry = selectedFieldPromptSourceUid
                ? fieldSourceTargetPrompt.sourceTargetOptions.get(selectedFieldPromptSourceUid)
                : undefined;
            const targetOptionId = selectedSourceEntry?.targetOptionIdsByMinionUid.get(minionUid);
            if (targetOptionId) {
                setSelectedCardUid(null);
                setSelectedCardMode(null);
                setSelectedFieldPromptSourceUid(null);
                respondCurrentPrompt({ optionId: targetOptionId });
                return;
            }
            if (fieldSourceTargetPrompt.sourceMinionUids.has(minionUid)) {
                setSelectedCardUid(null);
                setSelectedCardMode(null);
                setSelectedFieldPromptSourceUid((current) => current === minionUid ? null : minionUid);
                return;
            }
            playDeniedSound();
            return;
        }
        if (respondReactionFieldTriggerSource(reactionFieldTriggerSourceOptions.optionIdsByMinionUid.get(minionUid))) {
            return;
        }
        if (reactionFieldTriggerSourcesAreActive && reactionFieldTriggerSourceOptions.optionIdsByMinionUid.size > 0) {
            playDeniedSound();
            return;
        }
        // 交互驱动的随从选择
        if ((isMinionSelectPrompt || isBoardSelectPrompt) && currentPrompt) {
            const promptSelectableMinionUids = isBoardSelectPrompt ? boardSelectableMinionUids : selectableMinionUids;
            if (!promptSelectableMinionUids.has(minionUid)) return;
            const option = currentPrompt.options.find((opt) => {
                if (opt.disabled) return false;
                const value = opt.value as { minionUid?: string; cardUid?: string; targetType?: string } | undefined;
                const optionMinionUid = value?.minionUid ?? (value?.targetType === 'minion' ? value.cardUid : undefined);
                return optionMinionUid === minionUid;
            });
            if (!option) return;

            // 多选模式：toggle 选中状态
            if (isMultiMinionSelect || isMultiBoardSelect) {
                setMultiSelectedOptionIds(prev => {
                    const next = new Set(prev);
                    if (next.has(option.id)) {
                        next.delete(option.id);
                    } else {
                        if (next.size >= multiMinionConstraints.max) return prev;
                        next.add(option.id);
                    }
                    return next;
                });
                return;
            }

            // 单选模式：立即提交
            setSelectedCardUid(null);
            setSelectedCardMode(null);
            respondCurrentPrompt({ optionId: option.id });
            return;
        }
        // 需要随从目标的行动卡：点击随从后直接打出
        if (selectedCardUid && (selectedCardMode === 'ongoing-minion' || selectedCardMode === 'action-minion')) {
            if (!ongoingMinionTargetUids.has(minionUid)) return;
            handlePlayOngoingToMinion(selectedCardUid, baseIndex, minionUid);
            return;
        }
        if (discardStripSelectedUid) {
            const discardCard = discardStripCards.find(card => card.uid === discardStripSelectedUid);
            if (discardCard?.mode === 'play_action_minion') {
                if (!discardStripAllowedMinionUids.has(minionUid)) return;
                if (!isTutorialCommandAllowed(SU_COMMANDS.PLAY_ACTION)) {
                    playDeniedSound();
                    return;
                }
                dispatch(SU_COMMANDS.PLAY_ACTION, {
                    cardUid: discardStripSelectedUid,
                    targetBaseIndex: baseIndex,
                    targetMinionUid: minionUid,
                    fromDiscard: true,
                });
                setDiscardStripSelectedUid(null);
                return;
            }
            if (discardCard?.mode === 'activate_special_minion') {
                if (!discardStripAllowedMinionUids.has(minionUid)) return;
                dispatch(SU_COMMANDS.ACTIVATE_SPECIAL, {
                    discardCardUid: discardStripSelectedUid,
                    baseIndex,
                    targetMinionUid: minionUid,
                });
                setDiscardStripSelectedUid(null);
            }
        }
    }, [selectedCardUid, selectedCardMode, handlePlayOngoingToMinion, isMinionSelectPrompt, isBoardSelectPrompt, isMultiMinionSelect, isMultiBoardSelect, multiMinionConstraints, selectableMinionUids, boardSelectableMinionUids, currentPrompt, dispatch, ongoingMinionTargetUids, discardStripSelectedUid, discardStripCards, discardStripAllowedMinionUids, isTutorialCommandAllowed, fieldSourceActionPrompt, fieldSourceActionOptionIdsBySourceUid, fieldSourceTargetPrompt, selectedFieldPromptSourceUid, respondCurrentPrompt, respondReactionFieldTriggerSource, reactionFieldTriggerSourceOptions.optionIdsByMinionUid, reactionFieldTriggerSourcesAreActive, playDeniedSound]);

    /** 持续行动卡点击回调：交互驱动的行动卡选择 */
    const handleOngoingSelect = useCallback((ongoingUid: string) => {
        if (fieldSourceActionPrompt) {
            const optionId = fieldSourceActionOptionIdsBySourceUid?.get(ongoingUid);
            if (optionId) {
                setSelectedCardUid(null);
                setSelectedCardMode(null);
                setSelectedFieldPromptSourceUid(null);
                respondCurrentPrompt({ optionId });
                return;
            }
            playDeniedSound();
            return;
        }
        if (fieldSourceTargetPrompt) {
            if (fieldSourceTargetPrompt.sourceOngoingUids.has(ongoingUid)) {
                setSelectedCardUid(null);
                setSelectedCardMode(null);
                setSelectedFieldPromptSourceUid((current) => current === ongoingUid ? null : ongoingUid);
                return;
            }
            playDeniedSound();
            return;
        }
        if (respondReactionFieldTriggerSource(reactionFieldTriggerSourceOptions.optionIdsByOngoingUid.get(ongoingUid))) {
            return;
        }
        if (reactionFieldTriggerSourcesAreActive && reactionFieldTriggerSourceOptions.optionIdsByOngoingUid.size > 0) {
            playDeniedSound();
            return;
        }
        if ((!isOngoingSelectPrompt && !isBoardSelectPrompt) || !currentPrompt) return;
        const promptSelectableOngoingUids = isBoardSelectPrompt ? boardSelectableOngoingUids : selectableOngoingUids;
        if (!promptSelectableOngoingUids.has(ongoingUid)) return;
        const option = currentPrompt.options.find(
            opt => (opt.value as { cardUid?: string })?.cardUid === ongoingUid
        );
        if (option) {
            if (isMultiOngoingSelect || isMultiBoardSelect) {
                setMultiSelectedOptionIds(prev => {
                    const next = new Set(prev);
                    if (next.has(option.id)) {
                        next.delete(option.id);
                    } else if (next.size < multiMinionConstraints.max) {
                        next.add(option.id);
                    }
                    return next;
                });
                return;
            }
            setSelectedCardUid(null);
            setSelectedCardMode(null);
            respondCurrentPrompt({ optionId: option.id });
        }
    }, [currentPrompt, fieldSourceActionPrompt, fieldSourceActionOptionIdsBySourceUid, fieldSourceTargetPrompt, isOngoingSelectPrompt, isBoardSelectPrompt, isMultiOngoingSelect, isMultiBoardSelect, selectableOngoingUids, boardSelectableOngoingUids, multiMinionConstraints.max, respondCurrentPrompt, respondReactionFieldTriggerSource, reactionFieldTriggerSourceOptions.optionIdsByOngoingUid, reactionFieldTriggerSourcesAreActive, setSelectedCardMode, setSelectedCardUid, playDeniedSound]);

    const handleFieldSourceTitanSelect = useCallback((titanUid: string) => {
        if (fieldSourceActionPrompt) {
            const optionId = fieldSourceActionOptionIdsBySourceUid?.get(titanUid);
            if (optionId) {
                setSelectedCardUid(null);
                setSelectedCardMode(null);
                setSelectedFieldPromptSourceUid(null);
                respondCurrentPrompt({ optionId });
                return;
            }
            playDeniedSound();
            return;
        }
        if (respondReactionFieldTriggerSource(reactionFieldTriggerSourceOptions.optionIdsByTitanUid.get(titanUid))) {
            return;
        }
        if (reactionFieldTriggerSourcesAreActive && reactionFieldTriggerSourceOptions.optionIdsByTitanUid.size > 0) {
            playDeniedSound();
            return;
        }
        if (!fieldSourceTargetPrompt) return;
        if (fieldSourceTargetPrompt.sourceTitanUids.has(titanUid)) {
            setSelectedCardUid(null);
            setSelectedCardMode(null);
            setSelectedFieldPromptSourceUid((current) => current === titanUid ? null : titanUid);
            return;
        }
        playDeniedSound();
    }, [fieldSourceActionPrompt, fieldSourceActionOptionIdsBySourceUid, respondReactionFieldTriggerSource, reactionFieldTriggerSourceOptions.optionIdsByTitanUid, reactionFieldTriggerSourcesAreActive, fieldSourceTargetPrompt, playDeniedSound, respondCurrentPrompt]);

    const handleViewCardDetail = useCallback((card: CardInstance) => {
        const nextTarget = { defId: card.defId, type: card.type === 'minion' ? 'minion' : 'action' } as const;
        if (typeof window !== 'undefined') {
            window.setTimeout(() => {
                setViewingCard(nextTarget);
            }, 0);
            return;
        }
        setViewingCard(nextTarget);
    }, [setViewingCard]);
    const handleSpectatorHandCardSelect = useCallback((card: CardInstance) => {
        setSpectatorSelectedHandCardUid((current) => current === card.uid ? null : card.uid);
    }, []);
    const isEndTurnCoolingDown = endTurnCooldownUntil > Date.now();

    const resolveHandDropTarget = useCallback((card: CardInstance, clientX: number, clientY: number): HandAreaDropTarget | null => {
        const cardMode = resolvePlayableCardMode(card);
        if (!cardMode) return null;
        if (cardMode === 'action') {
            if (typeof document === 'undefined' || typeof window === 'undefined') return null;
            const handAreaElement = document.querySelector<HTMLElement>('[data-testid="su-hand-area"]');
            const handAreaTop = handAreaElement?.getBoundingClientRect().top ?? window.innerHeight;
            return clientY < handAreaTop - 16 ? { kind: 'board' } : null;
        }
        let dragDeployableBaseIndices: Set<number>;
        if (card.type === 'minion' && cardMode === 'minion') {
            const normalMinionBaseState = getDeployableBaseStateForCard(card, 'minion');
            const handSpecialBaseIndices = getHandSpecialPlayableBaseIndices(G, rootPid, card.uid);
            if (handSpecialBaseIndices.size > 0 && normalMinionBaseState.deployableBaseIndices.size === 0) {
                dragDeployableBaseIndices = handSpecialBaseIndices;
            } else if (handSpecialBaseIndices.size > 0) {
                dragDeployableBaseIndices = new Set([
                    ...normalMinionBaseState.deployableBaseIndices,
                    ...handSpecialBaseIndices,
                ]);
            } else {
                dragDeployableBaseIndices = normalMinionBaseState.deployableBaseIndices;
            }
        } else {
            dragDeployableBaseIndices = getDeployableBaseStateForCard(card, cardMode).deployableBaseIndices;
        }
        const elements = typeof document !== 'undefined' ? document.elementsFromPoint(clientX, clientY) : [];
        let hoveredBaseIndex: number | null = null;

        for (const element of elements) {
            if (!(element instanceof HTMLElement)) continue;

            const baseIndexText = element.dataset.baseIndex;
            if (baseIndexText != null && hoveredBaseIndex == null) {
                const baseIndex = Number(baseIndexText);
                if (Number.isFinite(baseIndex)) {
                    hoveredBaseIndex = baseIndex;
                }
            }

            if (cardMode === 'ongoing-minion' || cardMode === 'action-minion') {
                const minionUid = element.dataset.minionUid;
                if (!minionUid) continue;
                if (hoveredBaseIndex == null || !dragDeployableBaseIndices.has(hoveredBaseIndex)) return null;
                if (!coreBases[hoveredBaseIndex]?.minions.some((minion) => minion.uid === minionUid)) return null;
                return { kind: 'minion', baseIndex: hoveredBaseIndex, minionUid };
            }

            if (hoveredBaseIndex != null) {
                if (!dragDeployableBaseIndices.has(hoveredBaseIndex)) return null;
                return { kind: 'base', baseIndex: hoveredBaseIndex };
            }
        }
        return null;
    }, [G, coreBases, getDeployableBaseStateForCard, resolvePlayableCardMode, rootPid]);

    const handleCardDragPlay = useCallback((card: CardInstance, dropTarget: HandAreaDropTarget) => {
        if (handInteractionMode !== 'drag') return;
        if (needDiscard || activePromptSurface !== 'none' || shouldLockNormalHandInteraction) return;

        const cardMode = resolvePlayableCardMode(card);
        if (!cardMode) {
            playDeniedSound();
            return;
        }

        if (!isMyTurn || phase !== 'playCards') {
            playDeniedSound();
            return;
        }

        const commandType = cardMode === 'minion' || cardMode === 'minion-replacement' ? SU_COMMANDS.PLAY_MINION : SU_COMMANDS.PLAY_ACTION;
        if (!isTutorialCommandAllowed(commandType) || !isTutorialTargetAllowed(card.uid)) {
            playDeniedSound();
            return;
        }

        if (card.type === 'minion' && cardMode === 'minion') {
            const regularMinionBaseIndices = getRegularMinionPlayableBaseIndices(G, rootPid, card.uid);
            if (shouldOfferHandSpecialActionChoice({
                matchState: G,
                playerId: rootPid,
                card,
                normalPlayableBaseIndices: regularMinionBaseIndices,
            })) {
                setPendingHandActionChoiceUid(card.uid);
                setPendingHandActionSpecialMode('hand-special');
                setPendingFusionChoiceUid(null);
                setSelectedCardUid(card.uid);
                setSelectedCardMode(null);
                return;
            }

            if (shouldPreferHandSpecialSelection({
                matchState: G,
                playerId: rootPid,
                card,
                normalPlayableBaseIndices: regularMinionBaseIndices,
            })) {
                const handSpecialBaseIndices = getHandSpecialPlayableBaseIndices(G, rootPid, card.uid);
                if (dropTarget.kind !== 'base' || !handSpecialBaseIndices.has(dropTarget.baseIndex)) {
                    playDeniedSound();
                    return;
                }
                dispatch(SU_COMMANDS.ACTIVATE_SPECIAL, { handCardUid: card.uid, baseIndex: dropTarget.baseIndex });
                setSelectedCardUid(null);
                setSelectedCardMode(null);
                setPendingHandActionChoiceUid(null);
                setPendingHandActionSpecialMode(null);
                return;
            }

            if (shouldOfferMinionReplacementActionChoice({
                matchState: G,
                playerId: rootPid,
                card,
                regularPlayableBaseIndices: regularMinionBaseIndices,
            })) {
                setPendingHandActionChoiceUid(card.uid);
                setPendingHandActionSpecialMode('minion-replacement');
                setPendingFusionChoiceUid(null);
                setSelectedCardUid(card.uid);
                setSelectedCardMode(null);
                return;
            }

            if (shouldPreferMinionReplacementSelection({
                matchState: G,
                playerId: rootPid,
                card,
                regularPlayableBaseIndices: regularMinionBaseIndices,
            })) {
                const replacementBaseIndices = getMinionReplacementPlayableBaseIndices(G, rootPid, card);
                if (dropTarget.kind !== 'base' || !replacementBaseIndices.has(dropTarget.baseIndex)) {
                    playDeniedSound();
                    return;
                }
                handlePlayMinion(card.uid, dropTarget.baseIndex, 'replacement');
                setPendingHandActionChoiceUid(null);
                setPendingHandActionSpecialMode(null);
                return;
            }
        }

        if (cardMode === 'action') {
            if (dropTarget.kind !== 'board') {
                playDeniedSound();
                return;
            }
            handlePlayActionWithoutTarget(card);
            return;
        }

        const { deployableBaseIndices: dragDeployableBaseIndices, deployBlockReason: dragDeployBlockReason } = getDeployableBaseStateForCard(card, cardMode);
        if (dropTarget.kind === 'board' || !dragDeployableBaseIndices.has(dropTarget.baseIndex)) {
            if (dragDeployBlockReason) {
                toastCommandFeedback(dragDeployBlockReason);
            } else {
                playDeniedSound();
            }
            return;
        }

        if (cardMode === 'ongoing-minion' || cardMode === 'action-minion') {
            if (dropTarget.kind !== 'minion') {
                playDeniedSound();
                return;
            }
            handlePlayOngoingToMinion(card.uid, dropTarget.baseIndex, dropTarget.minionUid);
            return;
        }

        if (cardMode === 'ongoing') {
            if (dropTarget.kind !== 'base') {
                playDeniedSound();
                return;
            }
            handlePlayOngoingAction(card.uid, dropTarget.baseIndex);
            return;
        }

        if (dropTarget.kind !== 'base') {
            playDeniedSound();
            return;
        }
        handlePlayMinion(card.uid, dropTarget.baseIndex, cardMode === 'minion-replacement' ? 'replacement' : 'auto');
    }, [G, activePromptSurface, dispatch, getDeployableBaseStateForCard, handlePlayActionWithoutTarget, handlePlayMinion, handlePlayOngoingAction, handlePlayOngoingToMinion, handInteractionMode, isMyTurn, isTutorialCommandAllowed, isTutorialTargetAllowed, needDiscard, phase, resolvePlayableCardMode, rootPid, shouldLockNormalHandInteraction]);



    const handleViewAction = useCallback((defId: string) => {
        setViewingCard({ defId, type: 'action' });
    }, [setViewingCard]);

    const visibleActivatableTitanUids = useMemo<Set<string>>(() => {
        if (shouldLockNormalHandInteraction && !isTitanReactionPrompt && !titanPromptBaseSelection) return new Set();
        return selectableSetAsideTitanUids;
    }, [isTitanReactionPrompt, selectableSetAsideTitanUids, shouldLockNormalHandInteraction, titanPromptBaseSelection]);

    const dragGuideTarget = useMemo(() => {
        if (!handDragPreview?.dropTarget || typeof document === 'undefined') return null;
        const { dropTarget } = handDragPreview;
        if (dropTarget.kind === 'board') {
            return { x: handDragPreview.clientX, y: handDragPreview.clientY };
        }
        if (dropTarget.kind === 'minion') {
            const minionElement = Array.from(document.querySelectorAll<HTMLElement>('[data-minion-uid]'))
                .find((element) => element.dataset.minionUid === dropTarget.minionUid);
            if (minionElement) {
                const rect = minionElement.getBoundingClientRect();
                return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
            }
        }
        if (dropTarget.kind !== 'base') return null;
        const baseElement = document.querySelector<HTMLElement>(`[data-base-index="${dropTarget.baseIndex}"]`);
        if (!baseElement) return null;
        const rect = baseElement.getBoundingClientRect();
        return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    }, [handDragPreview]);

    const dragGuideEnd = useMemo(() => {
        if (!handDragPreview) return null;
        if (!dragGuideTarget) {
            return { x: handDragPreview.clientX, y: handDragPreview.clientY };
        }
        const dx = dragGuideTarget.x - handDragPreview.originX;
        const dy = dragGuideTarget.y - handDragPreview.originY;
        const distance = Math.hypot(dx, dy) || 1;
        const unitX = dx / distance;
        const unitY = dy / distance;
        const endOffset = handDragPreview.dropTarget?.kind === 'minion' ? 28 : 40;
        return {
            x: dragGuideTarget.x - unitX * endOffset,
            y: dragGuideTarget.y - unitY * endOffset,
        };
    }, [dragGuideTarget, handDragPreview]);

    const dragGuideGeometry = useMemo(() => {
        if (!handDragPreview || !dragGuideEnd) return null;
        const startX = handDragPreview.originX;
        const startY = handDragPreview.originY;
        const endX = dragGuideEnd.x;
        const endY = dragGuideEnd.y;
        const deltaX = endX - startX;
        const deltaY = endY - startY;
        const distance = Math.hypot(deltaX, deltaY) || 1;
        const unitX = deltaX / distance;
        const unitY = deltaY / distance;
        let normalX = -unitY;
        let normalY = unitX;
        if (normalY > 0) {
            normalX *= -1;
            normalY *= -1;
        }
        // 旧实现把前段抬得过高、尾段又几乎贴直线，容易形成“前鼓后折”的怪曲线。
        // 这里改成更平顺的双控制点抬升：前段抬升更克制，尾段保留较小弧度，让箭头更像自然的拖拽引导。
        const curveLift = Math.min(108, Math.max(34, distance * 0.14));
        const startInset = 18;
        const visibleStartX = startX + unitX * startInset;
        const visibleStartY = startY + unitY * startInset;
        const trailingLift = Math.max(14, curveLift * 0.42);
        const control1X = visibleStartX + deltaX * 0.24 + normalX * curveLift;
        const control1Y = visibleStartY + deltaY * 0.18 + normalY * curveLift;
        const control2X = visibleStartX + deltaX * 0.78 + normalX * trailingLift;
        const control2Y = visibleStartY + deltaY * 0.84 + normalY * trailingLift;
        return {
            startX: visibleStartX,
            startY: visibleStartY,
            endX,
            endY,
            control1X,
            control1Y,
            control2X,
            control2Y,
            path: `M ${visibleStartX} ${visibleStartY} C ${control1X} ${control1Y} ${control2X} ${control2Y} ${endX} ${endY}`,
        };
    }, [dragGuideEnd, handDragPreview]);

    const dragGuidePaths = useMemo(() => {
        if (!dragGuideGeometry) return null;
        return buildDragArrowGuide(
            { x: dragGuideGeometry.startX, y: dragGuideGeometry.startY },
            { x: dragGuideGeometry.control1X, y: dragGuideGeometry.control1Y },
            { x: dragGuideGeometry.control2X, y: dragGuideGeometry.control2Y },
            { x: dragGuideGeometry.endX, y: dragGuideGeometry.endY },
        );
    }, [dragGuideGeometry]);

    const dragGuideHint = useMemo(() => {
        if (!dragGuidePaths) return null;
        const tangentLength = Math.hypot(dragGuidePaths.hintTangent.x, dragGuidePaths.hintTangent.y) || 1;
        let normalX = -dragGuidePaths.hintTangent.y / tangentLength;
        let normalY = dragGuidePaths.hintTangent.x / tangentLength;
        if (normalY > 0) {
            normalX *= -1;
            normalY *= -1;
        }
        return {
            x: dragGuidePaths.hintPoint.x + normalX * 18,
            y: dragGuidePaths.hintPoint.y + normalY * 18,
        };
    }, [dragGuidePaths]);

    // 等待状态就绪
    if (!G || !core) {
        return <LoadingScreen anchor="container" title={t('ui.loading')} />;
    }

    // 防御性检查：HMR 或 client 重建时 core 可能不完整
    if (!core.turnOrder || !core.bases) {
        return (
            <UndoProvider value={{ G: (matchState ?? G) as MatchState<SmashUpCore>, dispatch, playerID, isGameOver: !!isGameOver, isLocalMode: !isMultiplayer }}>
                <LoadingScreen
                    anchor="container"
                    description={t('ui.loading')}
                    className="smashup-table-surface"
                />
            </UndoProvider>
        );
    }

    // EARLY RETURN: Faction Selection
    if (phase === 'factionSelect') {
        return (
            <UndoProvider value={{ G: (matchState ?? G) as MatchState<SmashUpCore>, dispatch, playerID, isGameOver: !!isGameOver, isLocalMode: !isMultiplayer }}>
                <TutorialSelectionGate
                    isTutorialMode={isTutorialMode}
                    isTutorialActive={isTutorialActive}
                    containerClassName="smashup-table-surface"
                    textClassName="text-lg"
                >
                    <div className="smashup-table-surface relative w-full h-full overflow-hidden font-sans select-none">
                        <div className="smashup-table-texture absolute inset-0 z-0 pointer-events-none">
                            <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/wood-pattern.png')]" />
                        </div>
                        <FactionSelection
                            core={core}
                            dispatch={dispatch}
                            playerID={playerID}
                            playerNames={playerNames}
                            playerOrder={playerDisplayOrder}
                            getPlayerOrderLabel={playerView.getPlayerOrderLabel}
                        />
                    </div>
                </TutorialSelectionGate>
                <GameDebugPanel
                    G={G}
                    dispatch={dispatch}
                    playerID={playerID}
                    autoSwitch={false}
                    aiSupport={SMASH_UP_MANIFEST.ai}
                    playerOptions={SMASH_UP_MANIFEST.playerOptions}
                />
            </UndoProvider>
        );
    }

    return (
        <UndoProvider value={{ G: (matchState ?? G) as MatchState<SmashUpCore>, dispatch, playerID, isGameOver: !!isGameOver, isLocalMode: !isMultiplayer }}>
            {/* BACKGROUND: A warm, dark wooden table texture. */}
            <div className="smashup-table-surface relative w-full h-full overflow-hidden font-sans select-none">

                {/* Table Texture Layer */}
                <div className="smashup-table-texture absolute inset-0 z-0 pointer-events-none">
                    <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/wood-pattern.png')]" />
                </div>
                {/* Vignette for focus: keep desktop mood, but do not add a translucent cover on mobile battlefield baseline. */}
                {!isMobileViewport && (
                    <div className="smashup-table-vignette absolute inset-0 z-0 pointer-events-none" />
                )}

                {/* --- TOP HUD: "Sticky Notes" Style --- */}
                <div className="relative z-20 flex justify-between items-start pt-6 px-[2vw] pointer-events-none">

                    <div className="flex flex-col items-start gap-2 pointer-events-none">
                        {/* Left: Turn Tracker (Yellow Notepad) */}
                        {isNonEssentialUiHidden ? (
                            <div
                                aria-hidden="true"
                                className="min-w-[140px] pointer-events-none"
                                style={turnTrackerStyle}
                            />
                        ) : (
                            <div
                                className={`smashup-note-surface p-3 pt-4 -rotate-1 min-w-[140px] clip-path-jagged ${isMobileViewport ? 'pointer-events-none' : 'pointer-events-auto'}`}
                                data-testid="su-turn-tracker"
                                data-tutorial-id="su-turn-tracker"
                                style={turnTrackerStyle}
                            >
                                <div className="w-3 h-3 rounded-full bg-red-400 absolute top-1 left-1/2 -translate-x-1/2 opacity-50 shadow-inner" /> {/* Pin */}
                                <motion.div
                                    key={`turn-${core.turnNumber}`}
                                    initial={{ scale: 0.9, rotate: -3 }}
                                    animate={{ scale: 1, rotate: 0 }}
                                    transition={{ type: 'spring', stiffness: 400, damping: 20 }}
                                    className="text-center font-black uppercase text-xl leading-none tracking-tighter mb-1 border-b-2 pb-1"
                                    style={{ borderColor: 'var(--smashup-note-rule)' }}
                                >
                                    {t('ui.turn')} {core.turnNumber}
                                </motion.div>
                                <div className="flex justify-between items-center text-sm font-bold font-mono">
                                    <span>{turnPlayerLabel}</span>
                                    <motion.span
                                        key={phase}
                                        initial={{ scale: 0.7, opacity: 0 }}
                                        animate={{ scale: 1, opacity: 1 }}
                                        transition={{ type: 'spring', stiffness: 500, damping: 25 }}
                                        className="smashup-info-note-surface px-1 rounded transform rotate-2 inline-block"
                                    >
                                        {t(getPhaseNameKey(phase))}
                                    </motion.span>
                                </div>
                            </div>
                        )}
                        {backtimersStasisDock}
                    </div>

                    {/* Right: Score Sheet + Player Info */}
                    <div
                        className={`relative pointer-events-auto ${isNonEssentialUiHidden ? 'h-9 w-9' : ''}`}
                        data-tutorial-id="su-scoreboard"
                        style={scoreboardStyle}
                    >
                        <AnimatePresence initial={false}>
                            {!isNonEssentialUiHidden && (
                                <motion.div
                                    key="scoreboard-panel"
                                    data-testid="su-scoreboard-panel"
                                    initial={{ opacity: 0, y: -8, rotate: 1 }}
                                    animate={{ opacity: 1, y: 0, rotate: 1 }}
                                    exit={{ opacity: 0, y: -8, scale: 0.96 }}
                                    transition={{ type: 'spring', stiffness: 360, damping: 28 }}
                                    className="smashup-paper-panel relative p-4 max-w-[500px] rounded-sm"
                                >
                                    <div className="smashup-text-faint smashup-rule-border text-xs font-bold uppercase tracking-widest text-center mb-2 border-b">{t('ui.score_sheet')}</div>
                                    {isTeamMode && teamScores && (
                                        <div className="mb-2 flex flex-wrap justify-center gap-2 text-[10px] font-black uppercase tracking-wide">
                                            {SMASHUP_TEAM_IDS.map((teamId) => (
                                                <div
                                                    key={teamId}
                                                    className="smashup-chip rounded-full border px-2 py-1"
                                                >
                                                    {t(teamId === 'team_13' ? 'ui.team_13' : 'ui.team_24')}
                                                    {' · '}
                                                    {t('ui.team_total', {
                                                        score: teamScores[teamId],
                                                        target: victoryTarget,
                                                        defaultValue: '{{score}} / {{target}}',
                                                    })}
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                    <div className="flex gap-5">
                                        {playerDisplayOrder.map(pid => {
                                            const conf = PLAYER_CONFIG[parseInt(pid) % PLAYER_CONFIG.length];
                                            const isCurrent = pid === currentPid;
                                            const player = core.players[pid];
                                            const isMe = pid === playerID;
                                            const isOpponent = !isMe;
                                            const displayName = playerNames[pid] ?? `P${Number(pid) + 1}`;
                                            // 派系图标
                                            const factionIcons = (player.factions ?? [])
                                                .map(fid => getFactionMeta(fid))
                                                .filter(Boolean);
                                            return (
                                                <motion.div
                                                    key={pid}
                                                    className={`flex flex-col items-center relative group ${isCurrent ? 'scale-110' : 'opacity-60 grayscale'}`}
                                                    animate={isCurrent ? { scale: 1.1 } : { scale: 1 }}
                                                    transition={{ type: 'spring', stiffness: 300, damping: 20 }}
                                                    data-player-seat-anchor={pid}
                                                    onMouseEnter={() => {
                                                        // 悬浮在对手区域时显示眼睛图标
                                                    }}
                                                >
                                                    <span className="mb-1 max-w-[6rem] truncate text-xs font-black">
                                                        {displayName}
                                                    </span>
                                                    <motion.div
                                                        key={`vp-${pid}-${core.players[pid]?.vp ?? 0}`}
                                                        data-testid={`su-score-vp-${pid}`}
                                                        data-tutorial-id={isOpponent ? 'su-opponent-view-toggle' : undefined}
                                                        className={`w-10 h-10 rounded-full flex items-center justify-center text-xl font-black text-white shadow-md border-2 border-white ${conf.bg} ${isOpponent ? 'cursor-pointer relative' : ''}`}
                                                        initial={{ scale: 1 }}
                                                        animate={{ scale: [1, 1.3, 1] }}
                                                        transition={{ duration: 0.4, ease: 'easeOut' }}
                                                        onPointerUp={(event) => {
                                                            if (!isOpponent || event.pointerType !== 'touch') {
                                                                return;
                                                            }
                                                            event.preventDefault();
                                                            event.stopPropagation();
                                                            triggerAlternateViewFromTouch(pid);
                                                        }}
                                                        onTouchEnd={(event) => {
                                                            if (!isOpponent) {
                                                                return;
                                                            }
                                                            event.preventDefault();
                                                            event.stopPropagation();
                                                            triggerAlternateViewFromTouch(pid);
                                                        }}
                                                        onClick={() => {
                                                            if (isOpponent) {
                                                                if (Date.now() - opponentScoreTouchHandledAtRef.current < 400) {
                                                                    return;
                                                                }
                                                                setViewedPlayerId(pid);
                                                            }
                                                        }}
                                                    >
                                                        {core.players[pid]?.vp ?? 0}
                                                        {/* 对手区域悬浮时显示眼睛图标（无背景，直接叠加在圆球上） */}
                                                        {isOpponent && !isMobileViewport && (
                                                            <svg
                                                                viewBox="0 0 24 24"
                                                                className={`absolute inset-0 m-auto w-5 h-5 fill-white/80 drop-shadow-[0_0_4px_rgba(0,0,0,0.8)] transition-opacity duration-300 pointer-events-none ${displayedDeckPlayerId === pid ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}
                                                            >
                                                                <path d="M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-2.135-4.695-6.305-7.5-11-7.5zm0 12.5c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z" />
                                                            </svg>
                                                        )}
                                                    </motion.div>
                                                    {/* 派系图标 */}
                                                    <div className="flex gap-0.5 mt-1">
                                                        {factionIcons.map(meta => {
                                                            if (!meta) return null;
                                                            const Icon = meta.icon;
                                                            return (
                                                                <span key={meta.id} title={t(meta.nameKey)}>
                                                                    <Icon className="w-4 h-4" style={{ color: meta.color }} />
                                                                </span>
                                                            );
                                                        })}
                                                    </div>
                                                    {/* 自己的牌库/弃牌信息已移至下方 DeckDiscardZone */}
                                                </motion.div>
                                            );
                                        })}
                                    </div>
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </div>
                </div>
                <button
                    type="button"
                    data-testid="su-scoreboard-visibility-toggle"
                    aria-label={isNonEssentialUiHidden
                        ? t('ui.show_nonessential_controls')
                        : t('ui.hide_nonessential_controls')}
                    onClick={() => setIsNonEssentialUiHidden(prev => !prev)}
                    className={`absolute right-2 top-2 z-50 flex items-center justify-center rounded-full border-solid border-2 border-white/95 ring-1 ring-slate-950/15 bg-slate-900/95 text-white shadow-[0_6px_14px_rgba(0,0,0,0.45)] transition-all hover:scale-105 active:scale-95 ${isMobileViewport ? 'h-9 w-9 text-sm' : 'h-10 w-10 text-base'}`}
                >
                    <span className="font-black leading-none">
                        {isNonEssentialUiHidden ? t('ui.show_nonessential_controls_short') : t('ui.hide_nonessential_controls_short')}
                    </span>
                </button>

                {/* 对手视角指示器 */}
                <AnimatePresence>
                    {isAlternateView && (
                        <motion.div
                            initial={{ y: -20, opacity: 0 }}
                            animate={{ y: 0, opacity: 1 }}
                            exit={{ y: -20, opacity: 0 }}
                            className="absolute top-[120px] inset-x-0 z-30 flex justify-center pointer-events-none"
                        >
                            <div className="bg-amber-900/95 backdrop-blur-sm text-amber-100 px-6 py-3 rounded-lg border-2 border-amber-500/50 shadow-[0_0_20px_rgba(245,158,11,0.3)] flex items-center gap-3">
                                <svg viewBox="0 0 24 24" className="w-6 h-6 fill-current">
                                    <path d="M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-2.135-4.695-6.305-7.5-11-7.5zm0 12.5c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z" />
                                </svg>
                                <span className="font-black text-lg uppercase tracking-wider">
                                    {t('ui.opponent_view')}
                                </span>
                                <button
                                    data-tutorial-id="su-back-to-self"
                                    onClick={() => setViewedPlayerId(null)}
                                    className="ml-2 px-3 py-1 bg-amber-500 hover:bg-amber-400 text-slate-900 font-bold text-sm rounded transition-colors pointer-events-auto"
                                >
                                    {t('ui.back_to_self')}
                                </button>
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>
                <div
                    className={isMobileViewport
                        ? 'absolute z-50 flex pointer-events-none w-24 h-24'
                        : 'fixed right-[8vw] bottom-[28vh] z-50 flex pointer-events-none w-24 h-24'}
                    style={endTurnButtonStyle}
                    data-tutorial-id="su-end-turn-btn"
                >
                    <AnimatePresence>
                        {isMyTurn && (phase === 'playCards' || (phase === 'scoreBases' && !reactionWindow && !G.sys.interaction?.current)) && (
                            <motion.div
                                initial={{ y: 100, opacity: 0, scale: 0.5 }}
                                animate={{ y: 0, opacity: 1, scale: 1 }}
                                exit={{ y: 100, opacity: 0, scale: 0.5 }}
                                transition={{ type: 'spring', stiffness: 300, damping: 20 }}
                                className="pointer-events-auto relative h-24 w-24"
                            >
                                {!isNonEssentialUiHidden && (
                                    <>
                                <button
                                    data-testid="su-end-turn-action-button"
                                    onClick={() => {
                                        const isBlocked = G.sys.interaction?.isBlocked || !isTutorialCommandAllowed(FLOW_COMMANDS.ADVANCE_PHASE);
                                        const now = Date.now();
                                        if (isBlocked || isSubmitting || now < endTurnCooldownUntilRef.current) {
                                            playDeniedSound();
                                            return;
                                        }
                                        const nextCooldownUntil = now + END_TURN_THROTTLE_MS;
                                        endTurnCooldownUntilRef.current = nextCooldownUntil;
                                        setEndTurnCooldownUntil(nextCooldownUntil);
                                        setIsSubmitting(true);
                                        dispatch(FLOW_COMMANDS.ADVANCE_PHASE, {});
                                        // 超时兜底：3秒后强制重置（防止命令失败导致按钮永久禁用）
                                        setTimeout(() => setIsSubmitting(false), 3000);
                                    }}
                                    disabled={!!G.sys.interaction?.isBlocked || !isTutorialCommandAllowed(FLOW_COMMANDS.ADVANCE_PHASE) || isSubmitting || isEndTurnCoolingDown}
                                    className={`group w-24 h-24 rounded-full border-solid border-4 border-white/95 ring-1 ring-white/55 shadow-[0_10px_20px_rgba(0,0,0,0.4)] flex flex-col items-center justify-center transition-all text-white relative overflow-hidden ${G.sys.interaction?.isBlocked || !isTutorialCommandAllowed(FLOW_COMMANDS.ADVANCE_PHASE) || isSubmitting || isEndTurnCoolingDown
                                            ? 'bg-slate-600 opacity-50 cursor-not-allowed'
                                            : 'bg-slate-900 hover:scale-110 hover:rotate-3 active:scale-95'
                                        }`}
                                >
                                    <div className="absolute inset-0 opacity-10 pointer-events-none bg-[url('https://www.transparenttextures.com/patterns/pinstriped-suit.png')]" />

                                    {G.sys.interaction?.isBlocked ? (
                                        <span className="text-xs font-bold text-amber-300 text-center leading-tight">
                                            {t('ui.waiting_opponent')}
                                        </span>
                                    ) : t('ui.finish_turn').includes(' ') ? (
                                        <>
                                            <span className="text-[10px] font-bold opacity-70 uppercase tracking-tighter leading-tight">
                                                {t('ui.finish_turn').split(' ')[0]}
                                            </span>
                                            <span className="text-lg font-black uppercase italic leading-none">
                                                {t('ui.finish_turn').split(' ')[1]}
                                            </span>
                                        </>
                                    ) : (
                                        <span className="text-lg font-black uppercase italic leading-none tracking-tighter">
                                            {t('ui.finish_turn')}
                                        </span>
                                    )}

                                    <div className="absolute -inset-1 bg-white/5 blur-xl group-hover:bg-white/10 transition-colors" />
                                </button>

                                {/* 剩余出牌额度指示器 - 绝对定位在按钮右侧 */}
                                {myPlayer && (
                                    <div
                                        className="absolute left-full top-1/2 -translate-y-1/2 ml-3 flex flex-col gap-2"
                                        data-testid="su-end-turn-hints"
                                    >
                                        {/* 随从额度（含基地限定额度 + 力量限制 tooltip） */}
                                        {(() => {
                                            const baseQuota = myPlayer.baseLimitedMinionQuota ?? {};
                                            const baseQuotaTotal = Object.values(baseQuota).reduce((s, v) => s + v, 0);
                                            const sameNameRemaining = myPlayer.sameNameMinionRemaining ?? 0;
                                            const specificExtraMinionPlays = myPlayer.specificExtraMinionPlays ?? [];
                                            const specificExtraTotal = specificExtraMinionPlays.length;
                                            const globalRemaining = Math.max(0, myPlayer.minionLimit - myPlayer.minionsPlayed);
                                            const totalRemaining = globalRemaining + baseQuotaTotal + sameNameRemaining + specificExtraTotal;
                                            const hasExtra = baseQuotaTotal > 0 || myPlayer.extraMinionPowerMax !== undefined || sameNameRemaining > 0 || specificExtraTotal > 0;
                                            return (
                                                <div className="relative group/minion" data-testid="su-end-turn-minion-quota">
                                                    <div className={`${endTurnQuotaBadgeClassName} ${totalRemaining > 0
                                                            ? 'bg-emerald-600 border-emerald-400 text-white'
                                                            : 'bg-slate-700 border-slate-500 text-slate-300'
                                                        }`}>
                                                        <svg className={endTurnQuotaIconClassName} viewBox="0 0 20 20">
                                                            <path d="M10 9a3 3 0 100-6 3 3 0 000 6zm-7 9a7 7 0 1114 0H3z" />
                                                        </svg>
                                                        <span>{t('ui.minion_short')}</span>
                                                        <span>{totalRemaining}</span>
                                                        {hasExtra && (
                                                            <svg className={endTurnQuotaExtraIconClassName} viewBox="0 0 20 20">
                                                                <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                                                            </svg>
                                                        )}
                                                    </div>
                                                    {/* Tooltip：紧凑纯文本，无图标 */}
                                                    <div className="absolute right-0 bottom-full mb-2 hidden group-hover/minion:block z-50 pointer-events-none">
                                                        <div className="bg-slate-900/95 backdrop-blur-sm text-white text-[11px] leading-tight rounded border border-slate-600 shadow-xl px-2 py-1.5 whitespace-nowrap space-y-0.5">
                                                            <div className="flex justify-between gap-3">
                                                                <span className="text-slate-300">{t('ui.minion_global_quota')}</span>
                                                                <span className="font-bold">{globalRemaining}/{myPlayer.minionLimit}</span>
                                                            </div>
                                                            {Object.entries(baseQuota).map(([baseIdx, count]) => {
                                                                if (count <= 0) return null;
                                                                return (
                                                                    <div key={baseIdx} className="text-amber-300">
                                                                        {formatBaseLimitedQuotaLabel(myPlayer, Number(baseIdx), count)}
                                                                    </div>
                                                                );
                                                            })}
                                                            {myPlayer.extraMinionPowerMax !== undefined && (
                                                                <div className="text-orange-300 border-t border-slate-700 pt-0.5">{t('ui.minion_power_cap', { max: myPlayer.extraMinionPowerMax })}</div>
                                                            )}
                                                            {specificExtraTotal > 0 && (
                                                                <div className="text-lime-300 border-t border-slate-700 pt-0.5">
                                                                    {t('ui.specific_extra_minion_quota', { defaultValue: '指定随从机会 {{count}}', count: specificExtraTotal })}
                                                                </div>
                                                            )}
                                                            {sameNameRemaining > 0 && (
                                                                <div className="text-cyan-300 border-t border-slate-700 pt-0.5">
                                                                    {t('ui.same_name_quota', { count: sameNameRemaining })}
                                                                    {myPlayer.sameNameMinionDefId && (() => {
                                                                        const def = getMinionDef(myPlayer.sameNameMinionDefId);
                                                                        const name = def ? t(`cards.${myPlayer.sameNameMinionDefId}.name`, { defaultValue: def.name }) : myPlayer.sameNameMinionDefId;
                                                                        return <span className="text-cyan-200 ml-1">({name})</span>;
                                                                    })()}
                                                                </div>
                                                            )}
                                                        </div>
                                                        <div className="absolute right-3 top-full w-0 h-0 border-l-[5px] border-l-transparent border-r-[5px] border-r-transparent border-t-[5px] border-t-slate-600" />
                                                    </div>
                                                </div>
                                            );
                                        })()}
                                        {/* 行动额度（含 tooltip） */}
                                        {(() => {
                                            const actionRemaining = Math.max(0, myPlayer.actionLimit - myPlayer.actionsPlayed);
                                            const hasExtraAction = myPlayer.actionLimit > 1;
                                            return (
                                                <div className="relative group/action" data-testid="su-end-turn-action-quota">
                                                    <div className={`${endTurnQuotaBadgeClassName} ${actionRemaining > 0
                                                            ? 'bg-blue-600 border-blue-400 text-white'
                                                            : 'bg-slate-700 border-slate-500 text-slate-300'
                                                        }`}>
                                                        <svg className={endTurnQuotaIconClassName} viewBox="0 0 20 20">
                                                            <path fillRule="evenodd" d="M11.3 1.046A1 1 0 0112 2v5h4a1 1 0 01.82 1.573l-7 10A1 1 0 018 18v-5H4a1 1 0 01-.82-1.573l7-10a1 1 0 011.12-.38z" clipRule="evenodd" />
                                                        </svg>
                                                        <span>{t('ui.action_short')}</span>
                                                        <span>{actionRemaining}</span>
                                                        {hasExtraAction && (
                                                            <svg className={endTurnQuotaExtraIconClassName} viewBox="0 0 20 20">
                                                                <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                                                            </svg>
                                                        )}
                                                    </div>
                                                    {/* Tooltip：紧凑纯文本，与随从额度 tooltip 风格一致 */}
                                                    <div className="absolute right-0 bottom-full mb-2 hidden group-hover/action:block z-50 pointer-events-none">
                                                        <div className="bg-slate-900/95 backdrop-blur-sm text-white text-[11px] leading-tight rounded border border-slate-600 shadow-xl px-2 py-1.5 whitespace-nowrap space-y-0.5">
                                                            <div className="flex justify-between gap-3">
                                                                <span className="text-slate-300">{t('ui.action_global_quota')}</span>
                                                                <span className="font-bold">{actionRemaining}/{myPlayer.actionLimit}</span>
                                                            </div>
                                                            {hasExtraAction && (
                                                                <div className="text-amber-300">{t('ui.action_extra_hint', { extra: myPlayer.actionLimit - 1 })}</div>
                                                            )}
                                                        </div>
                                                        <div className="absolute right-3 top-full w-0 h-0 border-l-[5px] border-l-transparent border-r-[5px] border-r-transparent border-t-[5px] border-t-slate-600" />
                                                    </div>
                                                </div>
                                            );
                                        })()}
                                    </div>
                                )}
                                    </>
                                )}
                            </motion.div>
                        )}
                    </AnimatePresence>

                    {/* 弃牌模式：继续按钮（复用结束回合按钮位置） */}
                    <AnimatePresence>
                        {needDiscard && (
                            <motion.div
                                initial={{ y: 100, opacity: 0, scale: 0.5 }}
                                animate={{ y: 0, opacity: 1, scale: 1 }}
                                exit={{ y: 100, opacity: 0, scale: 0.5 }}
                                transition={{ type: 'spring', stiffness: 300, damping: 20 }}
                                className="pointer-events-auto"
                            >
                                <button
                                    onClick={() => {
                                        if (discardSelection.size === discardCount) {
                                            dispatch(SU_COMMANDS.DISCARD_TO_LIMIT, { cardUids: Array.from(discardSelection) });
                                            setDiscardSelection(new Set());
                                        }
                                    }}
                                    disabled={discardSelection.size !== discardCount}
                                    className={`group w-24 h-24 rounded-full border-solid border-4 border-white/95 ring-1 ring-white/55 shadow-[0_10px_20px_rgba(0,0,0,0.4)] flex flex-col items-center justify-center transition-all text-white relative overflow-hidden ${discardSelection.size !== discardCount
                                            ? 'bg-slate-600 opacity-50 cursor-not-allowed'
                                            : 'bg-slate-900 hover:scale-110 hover:rotate-3 active:scale-95'
                                        }`}
                                >
                                    <div className="absolute inset-0 opacity-10 pointer-events-none bg-[url('https://www.transparenttextures.com/patterns/pinstriped-suit.png')]" />
                                    <span className="text-lg font-black uppercase italic leading-none tracking-tighter">
                                        {t('ui.continue')}
                                    </span>
                                    <div className="absolute -inset-1 bg-white/5 blur-xl group-hover:bg-white/10 transition-colors" />
                                </button>
                            </motion.div>
                        )}
                    </AnimatePresence>
                </div>

                {/* --- 交互选择提示横幅（基地/随从/手牌选择） --- */}
                <AnimatePresence>
                    {(isBaseSelectPrompt || isBuriedSelectPrompt || isMinionSelectPrompt || !!fieldSourceTargetPrompt || !!fieldSourceActionPrompt || isMonsterSelectPrompt || isDirectHandSelectPrompt || isOngoingSelectPrompt || isBoardSelectPrompt || isTitanReactionPrompt) && (
                        <motion.div
                            initial={{ y: -20, opacity: 0, scale: 0.95 }}
                            animate={{ y: 0, opacity: 1, scale: 1 }}
                            // 交互切换时旧横幅不能与新 PromptOverlay 同屏残留。
                            exit={{ y: 0, opacity: 0, scale: 1, transition: { duration: 0 } }}
                            transition={{ type: 'spring', stiffness: 400, damping: 25 }}
                            className="absolute inset-x-0 z-30 flex justify-center pointer-events-none"
                            style={{ top: `${layout.hudTopOffset}px` }}
                        >
                            <div data-testid="su-interaction-select-banner" className="bg-slate-900/95 backdrop-blur-sm text-white px-8 py-3 rounded border border-slate-600 shadow-[0_4px_0_#334155,0_8px_24px_rgba(0,0,0,0.5)]">
                                <div className="flex max-w-[min(92vw,52rem)] flex-col items-center text-center">
                                    <span className="font-black text-lg uppercase tracking-tighter">
                                        {interactionSelectTitle}
                                    </span>
                                    {interactionSelectSubtitle && (
                                        <span className="mt-1 text-xs font-semibold tracking-normal text-slate-200">
                                            {interactionSelectSubtitle}
                                        </span>
                                    )}
                                </div>
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>

                {/* --- 场上来源-目标交互浮动操作栏（跳过/不发动按钮） --- */}
                <AnimatePresence>
                    {((fieldSourceTargetPrompt && fieldSourceTargetExtraOptions.length > 0) || (fieldSourceActionPrompt && fieldSourceActionExtraOptions.length > 0)) && (
                        <motion.div
                            initial={{ y: 40, opacity: 0 }}
                            animate={{ y: 0, opacity: 1 }}
                            exit={{ y: 40, opacity: 0 }}
                            className={floatingHintClassName}
                            style={floatingHintStyle}
                        >
                            <div className="flex gap-3 pointer-events-auto">
                                {(fieldSourceTargetPrompt ? fieldSourceTargetExtraOptions : fieldSourceActionExtraOptions).map(opt => (
                                    <SmashUpGameButton
                                        key={opt.id}
                                        variant="secondary"
                                        size="md"
                                        onClick={() => {
                                            setSelectedFieldPromptSourceUid(null);
                                            respondCurrentPrompt({ optionId: opt.id });
                                        }}
                                    >
                                        {opt.label}
                                    </SmashUpGameButton>
                                ))}
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>

                {/* --- 基地选择浮动操作栏（完成/跳过按钮） --- */}
                <AnimatePresence>
                    {isBaseSelectPrompt && baseSelectExtraOptions.length > 0 && (
                        <motion.div
                            initial={{ y: 40, opacity: 0 }}
                            animate={{ y: 0, opacity: 1 }}
                            exit={{ y: 40, opacity: 0 }}
                            className={floatingHintClassName}
                            style={floatingHintStyle}
                        >
                            <div className="flex gap-3 pointer-events-auto">
                                {baseSelectExtraOptions.map(opt => (
                                    <SmashUpGameButton
                                        key={opt.id}
                                        variant="secondary"
                                        size="md"
                                        onClick={() => respondCurrentPrompt({ optionId: opt.id })}
                                    >
                                        {opt.label}
                                    </SmashUpGameButton>
                                ))}
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>

                {/* --- 随从选择浮动操作栏（多选确认 + 跳过按钮） --- */}
                <AnimatePresence>
                    {isMinionSelectPrompt && (isMultiMinionSelect || minionSelectExtraOptions.length > 0) && (
                        <motion.div
                            initial={{ y: 40, opacity: 0 }}
                            animate={{ y: 0, opacity: 1 }}
                            exit={{ y: 40, opacity: 0 }}
                            className={floatingHintClassName}
                            style={floatingHintStyle}
                        >
                            <div className="flex gap-3 items-center pointer-events-auto">
                                {isMultiMinionSelect && (
                                    <>
                                        <div className="bg-slate-900/90 backdrop-blur-sm text-white px-4 py-2 rounded border border-slate-600 shadow-lg">
                                            <span className="font-bold text-sm">
                                                {multiMinionConstraints.max !== Infinity
                                                    ? t('ui.selected_count_with_max', {
                                                        count: multiSelectedOptionIds.size,
                                                        max: multiMinionConstraints.max,
                                                    })
                                                    : t('ui.selected_count', { count: multiSelectedOptionIds.size })}
                                            </span>
                                        </div>
                                        <SmashUpGameButton
                                            variant="primary"
                                            size="md"
                                            disabled={multiSelectedOptionIds.size < multiMinionConstraints.min || !hasValidMultiSelection}
                                            onClick={() => respondCurrentPrompt({ optionIds: Array.from(multiSelectedOptionIds) })}
                                        >
                                            {t('ui.confirm_selection')}
                                        </SmashUpGameButton>
                                    </>
                                )}
                                {minionSelectExtraOptions.map(opt => (
                                    <SmashUpGameButton
                                        key={opt.id}
                                        variant="secondary"
                                        size="md"
                                        onClick={() => {
                                            if (isMultiMinionSelect) {
                                                respondCurrentPrompt({ optionIds: [opt.id] });
                                            } else {
                                                respondCurrentPrompt({ optionId: opt.id });
                                            }
                                        }}
                                    >
                                        {opt.label}
                                    </SmashUpGameButton>
                                ))}
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>

                {/* --- 埋葬牌选择浮动操作栏（多选确认 + 跳过按钮） --- */}
                <AnimatePresence>
                    {isBuriedSelectPrompt && (isMultiBuriedSelect || buriedSelectExtraOptions.length > 0) && (
                        <motion.div
                            initial={{ y: 40, opacity: 0 }}
                            animate={{ y: 0, opacity: 1 }}
                            exit={{ y: 40, opacity: 0 }}
                            className={floatingHintClassName}
                            style={floatingHintStyle}
                        >
                            <div className="flex gap-3 items-center pointer-events-auto">
                                {isMultiBuriedSelect && (
                                    <>
                                        <div className="bg-slate-900/90 backdrop-blur-sm text-white px-4 py-2 rounded border border-slate-600 shadow-lg">
                                            <span className="font-bold text-sm">
                                                {multiMinionConstraints.max !== Infinity
                                                    ? t('ui.selected_count_with_max', {
                                                        count: multiSelectedOptionIds.size,
                                                        max: multiMinionConstraints.max,
                                                    })
                                                    : t('ui.selected_count', { count: multiSelectedOptionIds.size })}
                                            </span>
                                        </div>
                                        <SmashUpGameButton
                                            variant="primary"
                                            size="md"
                                            disabled={multiSelectedOptionIds.size < multiMinionConstraints.min || !hasValidMultiSelection}
                                            onClick={() => respondCurrentPrompt({ optionIds: Array.from(multiSelectedOptionIds) })}
                                        >
                                            {t('ui.confirm_selection')}
                                        </SmashUpGameButton>
                                    </>
                                )}
                                {buriedSelectExtraOptions.map(opt => (
                                    <SmashUpGameButton
                                        key={opt.id}
                                        variant="secondary"
                                        size="md"
                                        onClick={() => {
                                            if (isMultiBuriedSelect) {
                                                respondCurrentPrompt({ optionIds: [opt.id] });
                                            } else {
                                                respondCurrentPrompt({ optionId: opt.id });
                                            }
                                        }}
                                    >
                                        {opt.label}
                                    </SmashUpGameButton>
                                ))}
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>

                {/* --- 手牌选择浮动操作栏（多选确认 + 跳过按钮） --- */}
                <AnimatePresence>
                    {isDirectHandSelectPrompt && (isMultiDirectHandSelect || handSelectExtraOptions.length > 0) && (
                        <motion.div
                            initial={{ y: 40, opacity: 0 }}
                            animate={{ y: 0, opacity: 1 }}
                            exit={{ y: 40, opacity: 0 }}
                            className={floatingHintClassName}
                            style={floatingHintStyle}
                        >
                            <div className="flex gap-3 items-center pointer-events-auto">
                                {isMultiDirectHandSelect && (
                                    <>
                                        <div className="bg-slate-900/90 backdrop-blur-sm text-white px-4 py-2 rounded border border-slate-600 shadow-lg">
                                            <span className="font-bold text-sm">
                                                {multiMinionConstraints.max !== Infinity
                                                    ? t('ui.selected_count_with_max', {
                                                        count: multiSelectedOptionIds.size,
                                                        max: multiMinionConstraints.max,
                                                    })
                                                    : t('ui.selected_count', { count: multiSelectedOptionIds.size })}
                                            </span>
                                        </div>
                                        <SmashUpGameButton
                                            variant="primary"
                                            size="md"
                                            disabled={multiSelectedOptionIds.size < multiMinionConstraints.min || !hasValidMultiSelection}
                                            onClick={() => respondCurrentPrompt({ optionIds: Array.from(multiSelectedOptionIds) })}
                                        >
                                            {t('ui.confirm_selection')}
                                        </SmashUpGameButton>
                                        {multiSelectedOptionIds.size > 0 && (
                                            <SmashUpGameButton
                                                variant="secondary"
                                                size="md"
                                                onClick={() => setMultiSelectedOptionIds(new Set())}
                                            >
                                                {t('ui.clear_selection')}
                                            </SmashUpGameButton>
                                        )}
                                    </>
                                )}
                                {handSelectExtraOptions.map(opt => (
                                    <SmashUpGameButton
                                        key={opt.id}
                                        variant="secondary"
                                        size="md"
                                        data-testid={opt.id === 'skip' ? 'su-hand-prompt-skip-option' : undefined}
                                        data-tutorial-id={opt.id === 'skip' ? 'su-hand-prompt-skip-option' : undefined}
                                        onClick={() => {
                                            if (isMultiDirectHandSelect) {
                                                respondCurrentPrompt({ optionIds: [opt.id] });
                                            } else {
                                                respondCurrentPrompt({ optionId: opt.id });
                                            }
                                        }}
                                    >
                                        {opt.label}
                                    </SmashUpGameButton>
                                ))}
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>

                {/* --- 手牌多动作仲裁浮动操作栏（打出/使用能力/取消） --- */}
                <AnimatePresence>
                    {pendingHandActionChoiceCard && (
                        <motion.div
                            initial={{ y: 40, opacity: 0 }}
                            animate={{ y: 0, opacity: 1 }}
                            exit={{ y: 40, opacity: 0 }}
                            className={floatingHintClassName}
                            style={handActionChoiceStyle}
                        >
                            <div data-testid="su-hand-action-choice-bar" className="flex flex-wrap justify-center gap-3 pointer-events-auto">
                                <SmashUpGameButton
                                    variant="primary"
                                    size="md"
                                    data-testid="su-hand-action-play-minion"
                                    onClick={() => confirmHandActionChoice('minion')}
                                >
                                    {t('ui.hand_action_play_minion')}
                                </SmashUpGameButton>
                                <SmashUpGameButton
                                    variant="primary"
                                    size="md"
                                    data-testid="su-hand-action-use-special"
                                    onClick={() => confirmHandActionChoice('hand-special')}
                                >
                                    {t('ui.hand_action_use_special')}
                                </SmashUpGameButton>
                                <SmashUpGameButton
                                    variant="secondary"
                                    size="md"
                                    data-testid="su-hand-action-cancel"
                                    onClick={closeHandActionChoice}
                                >
                                    {t('ui.hand_action_cancel')}
                                </SmashUpGameButton>
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>

                {/* --- 响应窗口浮动操作栏（让过/场上能力；手牌响应由手牌本体承接） --- */}
                <AnimatePresence>
                    {isReactionChoicePrompt && !isTitanReactionPrompt && (reactionChoicePlayableCardUids.size > 0 || reactionChoiceExtraOptions.length > 0) && (
                        <motion.div
                            initial={{ y: 40, opacity: 0 }}
                            animate={{ y: 0, opacity: 1 }}
                            exit={{ y: 40, opacity: 0 }}
                            className={floatingHintClassName}
                            style={floatingHintStyle}
                        >
                            <div className="flex gap-3 items-center pointer-events-auto">
                                {reactionChoicePlayableCardUids.size > 0 && (
                                    <div
                                        data-testid="su-reaction-hand-status"
                                        className="rounded border border-emerald-300/70 bg-slate-900/90 px-4 py-2 text-sm font-black text-emerald-100 shadow-lg"
                                    >
                                        {selectedReactionChoiceTargetState
                                            && (selectedReactionChoiceTargetState.baseIndices.size > 0 || selectedReactionChoiceTargetState.minionUids.size > 0)
                                            ? t('ui.reaction_select_target_after_hand')
                                            : t('ui.reaction_select_hand_or_pass')}
                                    </div>
                                )}
                                {reactionChoiceExtraOptions.map(opt => (
                                    <SmashUpGameButton
                                        key={opt.id}
                                        variant="secondary"
                                        size="md"
                                        disabled={!!opt.disabled}
                                        data-testid={opt.id === 'pass' ? 'su-reaction-pass-button' : 'su-reaction-option-button'}
                                        data-option-id={opt.id}
                                        onClick={() => respondCurrentPrompt({ optionId: opt.id })}
                                    >
                                        {opt.label}
                                    </SmashUpGameButton>
                                ))}
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>

                {/* --- 泰坦可选反应浮动操作栏（跳过按钮） --- */}
                <AnimatePresence>
                    {isTitanReactionPrompt && reactionTitanExtraOptions.length > 0 && (
                        <motion.div
                            initial={{ y: 40, opacity: 0 }}
                            animate={{ y: 0, opacity: 1 }}
                            exit={{ y: 40, opacity: 0 }}
                            className={floatingHintClassName}
                            style={floatingHintStyle}
                        >
                            <div className="flex gap-3 pointer-events-auto">
                                {reactionTitanExtraOptions.map(opt => (
                                    <SmashUpGameButton
                                        key={opt.id}
                                        variant="secondary"
                                        size="md"
                                        data-testid={opt.id === 'pass' ? 'su-titan-reaction-pass-button' : undefined}
                                        onClick={() => respondCurrentPrompt({ optionId: opt.id })}
                                    >
                                        {opt.label}
                                    </SmashUpGameButton>
                                ))}
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>

                {/* --- 持续行动卡选择浮动操作栏（跳过按钮） --- */}
                <AnimatePresence>
                    {isOngoingSelectPrompt && (isMultiOngoingSelect || ongoingSelectExtraOptions.length > 0) && (
                        <motion.div
                            initial={{ y: 40, opacity: 0 }}
                            animate={{ y: 0, opacity: 1 }}
                            exit={{ y: 40, opacity: 0 }}
                            className={floatingHintClassName}
                            style={floatingHintStyle}
                        >
                            <div className="flex gap-3 pointer-events-auto">
                                {isMultiOngoingSelect && (
                                    <>
                                        <div className="bg-slate-900/90 backdrop-blur-sm text-white px-4 py-2 rounded border border-slate-600 shadow-lg">
                                            <span className="font-bold text-sm">
                                                {multiMinionConstraints.max !== Infinity
                                                    ? t('ui.selected_count_with_max', {
                                                        count: multiSelectedOptionIds.size,
                                                        max: multiMinionConstraints.max,
                                                    })
                                                    : t('ui.selected_count', { count: multiSelectedOptionIds.size })}
                                            </span>
                                        </div>
                                        <SmashUpGameButton
                                            variant="primary"
                                            size="md"
                                            disabled={multiSelectedOptionIds.size < multiMinionConstraints.min || !hasValidMultiSelection}
                                            onClick={() => respondCurrentPrompt({ optionIds: Array.from(multiSelectedOptionIds) })}
                                        >
                                            {t('ui.confirm_selection')}
                                        </SmashUpGameButton>
                                    </>
                                )}
                                {ongoingSelectExtraOptions.map(opt => (
                                    <SmashUpGameButton
                                        key={opt.id}
                                        variant="secondary"
                                        size="md"
                                        onClick={() => {
                                            if (isMultiOngoingSelect) {
                                                respondCurrentPrompt({ optionIds: [opt.id] });
                                            } else {
                                                respondCurrentPrompt({ optionId: opt.id });
                                            }
                                        }}
                                    >
                                        {opt.label}
                                    </SmashUpGameButton>
                                ))}
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>

                {/* --- 棋盘混合选择浮动操作栏（多选确认 + 跳过按钮） --- */}
                <AnimatePresence>
                    {isBoardSelectPrompt && ((isMultiBoardSelect && (boardSelectableMinionUids.size > 0 || boardSelectableOngoingUids.size > 0)) || boardSelectExtraOptions.length > 0) && (
                        <motion.div
                            initial={{ y: 40, opacity: 0 }}
                            animate={{ y: 0, opacity: 1 }}
                            exit={{ y: 40, opacity: 0 }}
                            className={floatingHintClassName}
                            style={floatingHintStyle}
                        >
                            <div className="flex gap-3 items-center pointer-events-auto">
                                {isMultiBoardSelect && (
                                    <>
                                        <div className="bg-slate-900/90 backdrop-blur-sm text-white px-4 py-2 rounded border border-slate-600 shadow-lg">
                                            <span className="font-bold text-sm">
                                                {multiMinionConstraints.max !== Infinity
                                                    ? t('ui.selected_count_with_max', {
                                                        count: multiSelectedOptionIds.size,
                                                        max: multiMinionConstraints.max,
                                                    })
                                                    : t('ui.selected_count', { count: multiSelectedOptionIds.size })}
                                            </span>
                                        </div>
                                        <SmashUpGameButton
                                            variant="primary"
                                            size="md"
                                            disabled={multiSelectedOptionIds.size < multiMinionConstraints.min || !hasValidMultiSelection}
                                            onClick={() => respondCurrentPrompt({ optionIds: Array.from(multiSelectedOptionIds) })}
                                        >
                                            {t('ui.confirm_selection')}
                                        </SmashUpGameButton>
                                    </>
                                )}
                                {boardSelectExtraOptions.map(opt => (
                                    <SmashUpGameButton
                                        key={opt.id}
                                        variant="secondary"
                                        size="md"
                                        onClick={() => {
                                            if (isMultiBoardSelect) {
                                                respondCurrentPrompt({ optionIds: [opt.id] });
                                            } else {
                                                respondCurrentPrompt({ optionId: opt.id });
                                            }
                                        }}
                                    >
                                        {opt.label}
                                    </SmashUpGameButton>
                                ))}
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>

                {/* --- MAIN BOARD --- */}
                {/* Scrollable table area */}
                <MobileBattlefieldViewport
                    zoomMode={SMASH_UP_MANIFEST.mobileBattlefieldZoom}
                    transformTarget="content"
                    visibleInsets={{
                        top: layout.hudTopOffset,
                        bottom: battlefieldBottomInset,
                    }}
                    className="absolute inset-0 z-10"
                    testId="su-battlefield-viewport"
                >
                    <div
                        className={`absolute inset-0 flex ${playerDisplayOrder.length >= 4 ? 'justify-start' : 'justify-center'} overflow-x-auto overflow-y-hidden no-scrollbar`}
                        data-tutorial-id="su-base-area"
                        style={{
                            alignItems: 'safe center',
                            paddingTop: battlefieldBaseTopPadding,
                            paddingBottom: `${battlefieldBottomInset}px`,
                        }}
                    >
                        <div
                            className="flex items-start min-w-max"
                            data-testid="su-battlefield-zoom-target"
                            data-mobile-battlefield-zoom-target="true"
                            style={{
                                gap: layoutInlineSize(layout.baseGap, layout),
                                paddingInline: `${layout.boardHorizontalPadding}px`,
                            }}
                        >
                            {core.bases.map((base, idx) => (
                                <BaseZone
                                    key={`${base.defId}-${idx}`}
                                    base={base}
                                    baseIndex={idx}
                                    core={core}
                                    turnOrder={playerDisplayOrder}
                                    playerNames={playerNames}
                                    isMobileViewport={isMobileViewport}
                                    isDeployMode={
                                        (!!selectedCardUid && selectedCardMode !== 'action' && deployableBaseIndices.has(idx))
                                        || (!!selectedDeckExtraCardUid && deckExtraDeployableBaseIndices.has(idx))
                                        || (!!meFirstPendingCard && meFirstEligibleBaseIndices.has(idx))
                                        || (!!activeSelectedSetAsideTitanUid && selectedTitanDeployableBaseIndices.has(idx))
                                        || (isFieldSourceTargetReady && fieldSourceTargetOptionIdsByBaseIndex.size > 0 && fieldSourceTargetOptionIdsByBaseIndex.has(idx))
                                        || (!!handDragPreview && draggedCardMode !== 'action' && dragDeployableBaseIndices.has(idx))
                                    }
                                    isMinionSelectMode={!(isOngoingSelectPrompt && !isBoardSelectPrompt && !fieldSourceTargetPrompt && !fieldSourceActionPrompt) && (
                                        ((selectedCardMode === 'ongoing-minion' || selectedCardMode === 'action-minion') && ongoingMinionTargetUids.size > 0)
                                        || (discardStripSelectedUid != null && discardStripAllowedMinionUids.size > 0)
                                        || ((fieldSourceActionSelectableMinionUids?.size ?? 0) > 0)
                                        || ((fieldSourceTargetSelectableMinionUids?.size ?? 0) > 0)
                                        || (reactionFieldTriggerSourcesAreActive && reactionFieldTriggerSourceMinionUids.size > 0)
                                        || (isMinionSelectPrompt && selectableMinionUids.size > 0)
                                        || (isBoardSelectPrompt && boardSelectableMinionUids.size > 0)
                                        || (!!handDragPreview && (draggedCardMode === 'ongoing-minion' || draggedCardMode === 'action-minion') && dragOngoingMinionTargetUids.size > 0)
                                    )}
                                    selectableMinionUids={
                                        fieldSourceActionSelectableMinionUids
                                            ? fieldSourceActionSelectableMinionUids
                                        : fieldSourceTargetSelectableMinionUids
                                            ? fieldSourceTargetSelectableMinionUids
                                        : reactionFieldTriggerSourcesAreActive && reactionFieldTriggerSourceMinionUids.size > 0
                                            ? reactionFieldTriggerSourceMinionUids
                                        : isBoardSelectPrompt
                                            ? boardSelectableMinionUids
                                            : isMinionSelectPrompt
                                            ? selectableMinionUids
                                            : discardStripSelectedUid != null && discardStripAllowedMinionUids.size > 0
                                                ? discardStripAllowedMinionUids
                                            : (selectedCardMode === 'ongoing-minion' || selectedCardMode === 'action-minion')
                                                ? ongoingMinionTargetUids
                                                : !!handDragPreview && (draggedCardMode === 'ongoing-minion' || draggedCardMode === 'action-minion')
                                                    ? dragOngoingMinionTargetUids
                                                    : undefined
                                    }
                                    multiSelectedMinionUids={isMultiMinionSelect || isMultiBoardSelect ? multiSelectedMinionUids : undefined}
                                    selectedMinionUids={isFieldSourceTargetReady && selectedFieldPromptSourceUid && selectedFieldSourceTargetEntry?.sourceType === 'minion' ? new Set([selectedFieldPromptSourceUid]) : undefined}
                                    duelParticipantMinionUids={activeDuelParticipantUids.size > 0 ? activeDuelParticipantUids : undefined}
                                    isBuriedSelectMode={isBuriedSelectPrompt}
                                    selectableBuriedCardUids={isBuriedSelectPrompt ? selectableBuriedCardUids : undefined}
                                    multiSelectedBuriedCardUids={isMultiBuriedSelect ? multiSelectedBuriedCardUids : undefined}
                                    isSelectable={(isBaseSelectPrompt && selectableBaseIndices.has(idx)) || (!!selectedCardUid && selectedCardMode !== 'action' && deployableBaseIndices.has(idx)) || (!!selectedDeckExtraCardUid && deckExtraDeployableBaseIndices.has(idx)) || (!!meFirstPendingCard && meFirstEligibleBaseIndices.has(idx)) || (isFieldSourceTargetReady && fieldSourceTargetOptionIdsByBaseIndex.size > 0 && fieldSourceTargetOptionIdsByBaseIndex.has(idx)) || (reactionFieldTriggerSourcesAreActive && reactionFieldTriggerSourceOptions.optionIdsByBaseIndex.has(idx)) || (discardStripSelectedUid != null && discardStripAllowedMinionUids.size === 0 && discardStripAllowedBases.has(idx))}
                                    isDimmed={
                                        (isBaseSelectPrompt && !selectableBaseIndices.has(idx))
                                        || (isFieldSourceTargetReady && fieldSourceTargetOptionIdsByBaseIndex.size > 0 && !fieldSourceTargetOptionIdsByBaseIndex.has(idx))
                                        || (reactionFieldTriggerSourcesAreActive && reactionFieldTriggerSourceOptions.optionIdsByBaseIndex.size > 0 && !reactionFieldTriggerSourceOptions.optionIdsByBaseIndex.has(idx))
                                        || (discardStripSelectedUid != null && !discardStripAllowedBases.has(idx))
                                        || (!!selectedDeckExtraCardUid && !deckExtraDeployableBaseIndices.has(idx))
                                        || (!!selectedCardUid && selectedCardMode !== 'ongoing-minion' && selectedCardMode !== 'action-minion' && selectedCardMode !== 'action' && !deployableBaseIndices.has(idx))
                                        || (!!meFirstPendingCard && !meFirstEligibleBaseIndices.has(idx))
                                        || (!!activeSelectedSetAsideTitanUid && !selectedTitanDeployableBaseIndices.has(idx))
                                        || (!!handDragPreview && draggedCardMode !== 'ongoing-minion' && draggedCardMode !== 'action-minion' && draggedCardMode !== 'action' && !dragDeployableBaseIndices.has(idx))
                                    }
                                    isMyTurn={isMyTurn}
                                    myPlayerId={playerID}
                                    dispatch={dispatch}
                                    onClick={() => handleBaseClick(idx)}
                                    onMinionSelect={handleMinionSelect}
                                    onOngoingSelect={handleOngoingSelect}
                                    onBuriedCardSelect={handleBuriedCardSelect}
                                    selectableOngoingUids={fieldSourceActionSelectableOngoingUids ? fieldSourceActionSelectableOngoingUids : fieldSourceTargetSelectableOngoingUids ? fieldSourceTargetSelectableOngoingUids : reactionFieldTriggerSourcesAreActive && reactionFieldTriggerSourceOngoingUids.size > 0 ? reactionFieldTriggerSourceOngoingUids : isBoardSelectPrompt ? boardSelectableOngoingUids : isOngoingSelectPrompt ? selectableOngoingUids : undefined}
                                    selectedOngoingUids={isFieldSourceTargetReady && selectedFieldPromptSourceUid && (selectedFieldSourceTargetEntry?.sourceType === 'ongoing' || selectedFieldSourceTargetEntry?.sourceType === 'action') ? new Set([selectedFieldPromptSourceUid]) : undefined}
                                    multiSelectedOngoingUids={isMultiOngoingSelect || isMultiBoardSelect ? multiSelectedOngoingUids : undefined}
                                    onViewMinion={(defId, options) => setViewingCard({ defId, type: 'minion', overlayDefId: options?.overlayDefId })}
                                    onViewAction={handleViewAction}
                                    onViewBase={(defId) => setViewingCard({ defId, type: 'base' })}
                                    onViewMonster={(defId) => setViewingCard({ defId, type: 'monster' })}
                                    onViewTitan={(defId) => setViewingCard({ defId, type: 'titan' })}
                                    usableMinionTalentUids={usableMinionTalentUids}
                                    usableSpecialMinionUids={usableSpecialMinionUids}
                                    usableOngoingTalentUids={usableOngoingTalentUids}
                                    usableTitanTalentUids={usableTitanTalentUids}
                                    usableTitanOngoingUids={usableTitanOngoingUids}
                                    reactionTitanTriggerUids={isTitanReactionPrompt ? reactionTitanPromptUids : undefined}
                                    onResolveTitanReaction={handleTitanReactionTrigger}
                                    selectableTitanUids={fieldSourceActionSelectableTitanUids ?? fieldSourceTargetSelectableTitanUids ?? (reactionFieldTriggerSourcesAreActive && reactionFieldTriggerSourceTitanUids.size > 0 ? reactionFieldTriggerSourceTitanUids : undefined)}
                                    selectedTitanUids={isFieldSourceTargetReady && selectedFieldPromptSourceUid && selectedFieldSourceTargetEntry?.sourceType === 'titan' ? new Set([selectedFieldPromptSourceUid]) : undefined}
                                    onTitanSelect={handleFieldSourceTitanSelect}
                                    isMonsterSelectMode={isMonsterSelectPrompt}
                                    selectableMonsterUids={isMonsterSelectPrompt ? selectableMonsterUids : undefined}
                                    onMonsterSelect={handleMonsterSelect}
                                    defeatableMonsterUids={defeatableMonsterUids}
                                    onDefeatMonster={handleDefeatMunchkinMonster}
                                    canUseBaseAbility={usableActiveBaseAbilityIndices.has(idx)}
                                    tokenRef={(el) => {
                                        if (el) baseRefsMap.current.set(idx, el);
                                        else baseRefsMap.current.delete(idx);
                                    }}
                                />

                            ))}
                        </div>
                    </div>
                </MobileBattlefieldViewport>

                {/* --- BOTTOM: HAND & CONTROLS --- */}
                {/* Not a bar, but floating elements */}

                {/* 弃牌提示横幅（顶部，不遮挡手牌） */}
                {myPlayer && needDiscard && (
                    <motion.div
                        initial={{ y: -20, opacity: 0 }}
                        animate={{ y: 0, opacity: 1 }}
                        className={topFloatingBannerClassName}
                        style={{ top: `${layout.hudTopOffset}px` }}
                    >
                        <div className="bg-red-900/90 backdrop-blur-sm text-white px-6 py-2 rounded border border-red-500 shadow-lg">
                            <span className="font-black text-base uppercase tracking-tight">
                                {t('ui.discard_desc', { count: discardCount })}（{discardSelection.size}/{discardCount}）
                            </span>
                        </div>
                    </motion.div>
                )}

                {activeDuelBanner && (
                    <motion.div
                        initial={{ y: -20, opacity: 0 }}
                        animate={{ y: 0, opacity: 1 }}
                        className={topFloatingBannerClassName}
                        style={{
                            top: `${duelBannerTopOffset + (myPlayer && needDiscard ? stackedTopBannerGap : 0)}px`,
                        }}
                    >
                        <div className="bg-amber-950/92 text-amber-50 px-5 py-2 rounded border-2 border-amber-400 shadow-lg max-w-[min(92vw,680px)]">
                            <div className="font-black text-sm tracking-tight text-center">{activeDuelBanner.title}</div>
                            <div className="text-[11px] md:text-xs text-amber-100/90 text-center mt-0.5">{activeDuelBanner.subtitle}</div>
                        </div>
                    </motion.div>
                )}
                {handInteractionMode === 'drag' && handDragPreview && !isAlternateView && typeof document !== 'undefined' && createPortal(
                    <div className="fixed inset-0 z-[58] pointer-events-none">
                        <svg className="absolute inset-0 w-full h-full overflow-visible">
                            {dragGuidePaths && (
                                <g data-testid="su-drag-arrow">
                                    <path
                                        d={dragGuidePaths.linePath}
                                        fill="none"
                                        stroke={dragGuideTarget ? '#d97706' : '#dc6b5f'}
                                        strokeWidth="8"
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                    />
                                    <path
                                        d={dragGuidePaths.headPath}
                                        fill={dragGuideTarget ? '#d97706' : '#dc6b5f'}
                                    />
                                </g>
                            )}
                        </svg>
                        {dragGuideHint && (
                            <div
                                className="smashup-chip-soft absolute -translate-x-1/2 -translate-y-1/2 rounded-full border px-3 py-[5px] text-[11px] font-bold tracking-[0.04em] shadow-[0_8px_18px_rgba(62,39,24,0.18)]"
                                style={{
                                    left: `${dragGuideHint.x}px`,
                                    top: `${dragGuideHint.y}px`,
                                }}
                            >
                                {dragGuideTarget
                                    ? t(
                                        handDragPreview.dropTarget?.kind === 'minion'
                                            ? 'ui.drag_release_to_minion'
                                            : handDragPreview.dropTarget?.kind === 'board'
                                                ? 'ui.drag_release_to_board'
                                                : 'ui.drag_release_to_base',
                                        {},
                                    )
                                    : t('ui.drag_no_target')}
                            </div>
                        )}
                    </div>,
                    document.body,
                )}
                {/* 手牌区：z-60，在弃牌遮罩之上 */}
                {myPlayer && (
                    <>
                        {!isNonEssentialUiHidden && (
                            <div
                                className="absolute bottom-0 inset-x-0 z-60 pointer-events-none"
                                style={{ height: `${layout.handAreaHeight}px` }}
                            >
                                <HandArea
                                    hand={handAreaCards}
                                    selectedCardUid={isSpectator ? spectatorSelectedHandCardUid : selectedCardUid}
                                    onCardSelect={isSpectator ? handleSpectatorHandCardSelect : handleCardClick}
                                    compactLayout={isMobileViewport}
                                    isDiscardMode={!isSpectator && needDiscard}
                                    discardSelection={handAreaDiscardSelection}
                                    highlightCardUids={handAreaHighlightCardUids}
                                    // 教学模式下，当不允许打出随从和行动时禁用手牌交互（摇头反馈）
                                    disableInteraction={!isSpectator && (
                                        shouldLockNormalHandInteraction ||
                                        isTutorialActive &&
                                        !isDirectHandSelectPrompt &&
                                        !isTutorialCommandAllowed(SU_COMMANDS.PLAY_MINION) &&
                                        !isTutorialCommandAllowed(SU_COMMANDS.PLAY_ACTION)
                                    )}
                                    disabledCardUids={handAreaDisabledCardUids}
                                    onCardView={handleViewCardDetail}
                                    // 观战可以切换并查看任意玩家的完整手牌；只有真实玩家切换到对手视角时才显示牌背。
                                    isOpponentView={isAlternateView && !isDirectHandSelectPrompt && !isSpectator}
                                    interactionMode={isSpectator ? 'click' : handInteractionMode}
                                    onResolveDropTarget={!isSpectator ? resolveHandDropTarget : undefined}
                                    onCardDragPlay={!isSpectator ? handleCardDragPlay : undefined}
                                    onDragStateChange={!isSpectator ? setHandDragPreview : undefined}
                                />
                            </div>
                        )}

                        {/* Fusion card playAs selector */}
                        <AnimatePresence>
                            {pendingFusionChoiceUid && (
                                <motion.div
                                    className="fixed inset-0 flex items-center justify-center"
                                    style={{ zIndex: UI_Z_INDEX.overlayRaised }}
                                    initial={{ opacity: 0 }}
                                    animate={{ opacity: 1 }}
                                    exit={{ opacity: 0 }}
                                    onClick={() => {
                                        setPendingFusionChoiceUid(null);
                                        setSelectedCardUid(null);
                                        setSelectedCardMode(null);
                                    }}
                                >
                                    <div className="absolute inset-0 bg-black/45 backdrop-blur-[2px]" />
                                    <motion.div
                                        className="smashup-paper-panel relative w-[92vw] max-w-[520px] rounded-lg border-2 p-4 pointer-events-auto"
                                        initial={{ y: 16, scale: 0.98 }}
                                        animate={{ y: 0, scale: 1 }}
                                        exit={{ y: 10, scale: 0.98 }}
                                        onClick={(e) => e.stopPropagation()}
                                    >
                                        <div className="smashup-text-main font-black text-lg mb-3">
                                            {t('ui.fusion_choose_playas')}
                                        </div>
                                        <div className="smashup-text-muted text-sm mb-4">
                                            {t('ui.fusion_choose_playas_desc')}
                                        </div>
                                        <div className="flex gap-3">
                                            <SmashUpGameButton
                                                variant="primary"
                                                className="flex-1"
                                                onClick={() => confirmFusionPlayAs('minion')}
                                            >
                                                {t('ui.play_as_minion')}
                                            </SmashUpGameButton>
                                            <SmashUpGameButton
                                                variant="secondary"
                                                className="flex-1"
                                                onClick={() => confirmFusionPlayAs('action')}
                                            >
                                                {t('ui.play_as_action')}
                                            </SmashUpGameButton>
                                        </div>
                                    </motion.div>
                                </motion.div>
                            )}
                        </AnimatePresence>

                        {/* NEW: Deck & Discard Zone */}
                        <DeckDiscardZone
                            deckCount={displayedDeckPlayer?.deck.length ?? 0}
                            deckQueryEnabled={core.deckQueryEnabled === true}
                            deckCards={displayedDeckPlayer?.deck ?? []}
                            deckFactions={displayedDeckPlayer?.factions ?? []}
                            madnessSupplyCount={core.madnessDeck !== undefined ? core.madnessDeck.length : undefined}
                            monsterDeckCount={core.monsterDeck !== undefined ? core.monsterDeck.length : undefined}
                            treasureDeckCount={core.treasureDeck !== undefined ? core.treasureDeck.length : undefined}
                            discard={displayedDeckPlayer?.discard ?? []}
                            compactLayout={isMobileViewport}
                            isMyTurn={isMyTurn}
                            hasPlayableFromDeck={!isSpectator && !isAlternateView && deckExtraMinionOptions.length > 0}
                            playableDeckCards={!isSpectator && !isAlternateView ? deckExtraMinionOptions.map(card => ({ uid: card.uid, defId: card.defId, label: card.label })) : undefined}
                            selectedDeckUid={!isSpectator && !isAlternateView ? selectedDeckExtraCardUid : null}
                            onSelectDeckCard={!isSpectator && !isAlternateView ? handleDeckExtraCardSelect : undefined}
                            deckSelectHint={selectedDeckExtraCardUid ? t('ui.click_base_to_deploy') : undefined}
                            hasPlayableFromDiscard={discardPlayOptions.length > 0 || discardActionPlayOptions.length > 0 || discardSpecialOptions.length > 0 || isDiscardMinionPrompt || isDiscardCardPrompt}
                            autoOpenPanel={isDiscardMinionPrompt || isDiscardCardPrompt}
                            selectionTitle={(isDiscardMinionPrompt || isDiscardCardPrompt) && currentPrompt
                                ? resolvePromptText(currentPrompt.title, currentPrompt.titleKey, currentPrompt.titleParams, t)
                                : undefined}
                            playableCards={discardPanelCards.map(c => ({ uid: c.uid, defId: c.defId, label: c.label }))}
                            selectedUid={isDiscardCardPrompt ? null : discardStripSelectedUid}
                            selectedUids={isMultiDiscardCardSelect ? multiSelectedDiscardCardUids : undefined}
                            onSelectCard={isDiscardCardPrompt ? handleDiscardCardPromptSelect : handleDiscardStripSelectCard}
                            onConfirmSelection={isMultiDiscardCardSelect ? confirmDiscardCardPromptSelection : undefined}
                            confirmDisabled={isMultiDiscardCardSelect ? multiSelectedOptionIds.size < multiMinionConstraints.min || !hasValidMultiSelection : undefined}
                            minSelections={isMultiDiscardCardSelect ? multiMinionConstraints.min : undefined}
                            maxSelections={isMultiDiscardCardSelect && multiMinionConstraints.max !== Infinity ? multiMinionConstraints.max : undefined}
                            selectHint={isDiscardCardPrompt
                                ? undefined
                                : discardStripSelectedUid
                                ? (() => {
                                    const selected = discardStripCards.find(card => card.uid === discardStripSelectedUid);
                                    if (selected?.mode === 'activate_special_base') {
                                        return t('ui.click_base_to_activate_discard_special');
                                    }
                                    if (selected?.mode === 'activate_special_minion') {
                                        return t('ui.select_target_minion_hint');
                                    }
                                    if (selected?.mode === 'play_action') {
                                        return t('ui.discard_action_play_direct_option');
                                    }
                                    if (selected?.mode === 'play_action_minion') {
                                        return discardStripAllowedMinionUids.size === 0
                                            ? t('ui.click_base_to_deploy')
                                            : t('ui.select_target_minion_hint');
                                    }
                                    return t('ui.click_base_to_deploy');
                                })()
                                : undefined}
                            onClosePanel={isDiscardMinionPrompt
                                ? (discardStripDoneOption
                                    ? () => respondCurrentPrompt({ optionId: discardStripDoneOption!.id })
                                    : () => cancelCurrentPrompt())
                                : isDiscardCardPrompt
                                    ? (discardCardPromptCloseOption
                                        ? () => respondCurrentPrompt({ optionId: discardCardPromptCloseOption.id })
                                        : () => cancelCurrentPrompt())
                                : () => { setDiscardStripSelectedUid(null); }
                            }
                            setAsideTitans={setAsideTitansForDisplay}
                            activatableTitanUids={visibleActivatableTitanUids}
                            reactionTitanUids={isTitanReactionPrompt ? reactionTitanPromptUids : undefined}
                            selectedTitanUid={activeSelectedSetAsideTitanUid}
                            onSelectTitan={handleSetAsideTitanSelect}
                            onViewTitan={(defId) => setViewingCard({ defId, type: 'titan' })}
                            onViewCard={handleViewCardDetail}
                            dispatch={dispatch}
                            playerID={playerID}
                            playerNames={playerNames}
                        />
                    </>
                )}

                {/* FX 特效层 */}
                <FxLayer
                    bus={fxBus}
                    getCellPosition={() => ({ left: 0, top: 0, width: 0, height: 0 })}
                    // 阻塞性交互优先于瞬时视觉反馈，避免 VP/卡牌飞行动画盖住可操作按钮。
                    className={isCurrentPromptForPlayer && currentPrompt ? 'invisible' : undefined}
                />

                {/* 回合切换提示 */}
                <AnimatePresence>
                    {showTurnNotice && (
                        <motion.div
                            className={turnNoticeClassName}
                            style={{ zIndex: UI_Z_INDEX.hint }}
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.3 }}
                        >
                            <motion.div
                                className="smashup-note-surface px-5 py-2.5 shadow-xl border-4 border-dashed"
                                initial={{ scale: 0.86, y: -10, rotate: -6 }}
                                animate={{ scale: 1, y: 0, rotate: 1.5 }}
                                exit={{ scale: 0.92, y: -8, opacity: 0 }}
                                transition={{ type: 'spring', stiffness: 420, damping: 24 }}
                                style={{ fontFamily: "'Caveat', 'Comic Sans MS', cursive" }}
                            >
                                <span className="text-[clamp(18px,1.5vw,28px)] font-black uppercase tracking-tight">{t('ui.your_turn')}</span>
                            </motion.div>
                        </motion.div>
                    )}
                </AnimatePresence>

                {/* DEBUG PANEL */}
                <GameDebugPanel
                    G={G}
                    dispatch={dispatch}
                    playerID={playerID}
                    autoSwitch={false}
                    aiSupport={SMASH_UP_MANIFEST.ai}
                    playerOptions={SMASH_UP_MANIFEST.playerOptions}
                >
                    <SmashUpDebugConfig G={G} dispatch={dispatch} />
                </GameDebugPanel>

                {/* 卡牌展示浮层（非阻塞，明确关闭按钮关闭） */}
                <RevealOverlay
                    key={G.sys.undo?.rollbackRevision ?? 0}
                    entries={eventStreamEntries}
                    currentPlayerId={revealViewerId}
                    playerNames={playerNames}
                    suppressionRules={revealSuppressionRules}
                />

                <CardSpotlightQueue
                    queue={actionSpotlight.queue}
                    onDismiss={actionSpotlight.dismiss}
                    renderCard={renderActionSpotlightCard}
                />

                {/* PREVIEW OVERLAY */}
                <CardMagnifyController ref={cardMagnifyRef} />

                {/* PROMPT OVERLAY（手牌弃牌/基地选择/随从选择/行动卡选择/弃牌堆交互时隐藏，由对应区域直接处理） */}
                {(() => {
                    const shouldRender = isSpectator
                        ? Boolean(currentInteraction)
                        : !isDirectHandSelectPrompt
                        && !isReactionChoicePrompt
                        && !isBaseSelectPrompt
                        && !isBuriedSelectPrompt
                        && !isMinionSelectPrompt
                        && !fieldSourceTargetPrompt
                        && !fieldSourceActionPrompt
                        && !isMonsterSelectPrompt
                        && !isOngoingSelectPrompt
                        && !isBoardSelectPrompt
                        && !isDiscardCardPrompt
                        && !isDiscardMinionPrompt
                        && !isTitanReactionPrompt
                        && !titanPromptBaseSelection;
                    return shouldRender ? (
                        <PromptOverlay
                            interaction={G.sys.interaction?.current}
                            dispatch={dispatch}
                            playerID={playerID}
                            isSpectator={isSpectator}
                            playerNames={playerNames}
                            core={core}
                        />
                    ) : null;
                })()}

                {/* ME FIRST! 响应窗口 */}
                <MeFirstOverlay
                    G={(matchState ?? G) as MatchState<SmashUpCore>}
                    dispatch={dispatch}
                    playerID={playerID}
                    isSpectator={isSpectator}
                    pendingCard={meFirstPendingCard}
                    onSelectCard={setMeFirstPendingCard}
                    playerNames={playerNames}
                />

                {/* 自定义结束页面（计分轨风格） */}
                <EndgameOverlay
                    {...endgameProps}
                    collapsedBarClassName="top-[max(0.75rem,var(--safe-area-top,0px))] justify-center px-4"
                    renderContent={(props) => (
                        <SmashUpEndgameContent
                            {...props}
                            core={core}
                            myPlayerId={playerID}
                            playerNames={playerNames}
                        />
                    )}
                    renderActions={(actionsProps) => (
                        <SmashUpEndgameActions {...actionsProps} />
                    )}
                />
            </div>
        </UndoProvider>
    );
};

export default SmashUpBoard;
