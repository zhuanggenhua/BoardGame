import type {
    TimingPoint,
    TimingOpportunityDiscoveryArgs,
    TimingOpportunityDiscoveryResult,
} from './TimingOpportunity';

/**
 * 引擎层核心类型定义
 * 
 * 设计原则：
 * - 游戏无关的抽象
 * - 确定性与可序列化
 * - 支持撤销/回放/审计
 */

// ============================================================================
// 基础类型
// ============================================================================

/**
 * 玩家 ID
 */
export type PlayerId = string;

/**
 * 命令基础接口（玩家意图）
 */
export interface Command<TType extends string = string, TPayload = unknown> {
    type: TType;
    playerId: PlayerId;
    payload: TPayload;
    timestamp?: number;
    /** 本地同屏可跳过领域校验（由适配层注入） */
    skipValidation?: boolean;
    /** 本地自动执行不单独建立普通撤回点；属于引擎元数据，不进入领域 payload。 */
    skipUndoSnapshot?: boolean;
}

/**
 * 事件基础接口（权威后果）
 */
export interface GameEvent<TType extends string = string, TPayload = unknown> {
    type: TType;
    payload: TPayload;
    sourceCommandType?: string;
    timestamp: number;
    /**
     * 可序列化的系统续接请求。领域事件只声明由哪个系统接管以及恢复参数；
     * 运行中的结算游标由对应 ResolutionFrame 持有。
     */
    resolutionContinuation?: {
        ownerGame: string;
        ownerSystem: string;
        action: string;
        payload: unknown;
    };
    /** 可选的音效 key（用于音频系统自定义播放） */
    sfxKey?: string;
    /** 事件级音效 key（优先级最高） */
    audioKey?: string;
}

/**
 * 随机事件（特殊事件，记录随机结果）
 */
export interface RandomEvent extends GameEvent<'RANDOM'> {
    payload: {
        seed?: string;
        results: number[];
    };
}

// ============================================================================
// 系统状态（G.sys）
// ============================================================================

/**
 * 撤销系统状态
 */
export interface UndoState {
    /** 历史快照栈 */
    snapshots: unknown[];
    /** 最大快照数 */
    maxSnapshots: number;
    /**
     * 权威撤回版本。
     *
     * 仅在真正恢复快照时递增，且不会随快照恢复回退。
     * UI / transport 消费它来失效撤回前的本地展示投影。
     */
    rollbackRevision?: number;
    /** 撤销请求（多人握手） */
    pendingRequest?: {
        requesterId: PlayerId;
        approvals: PlayerId[];
        requiredApprovals: number;
    };
    /**
     * 每个快照对应的随机数游标，与 snapshots 一一对应。
     * 撤回恢复时用于重建随机序列，确保撤回后重新操作得到相同的随机结果。
     */
    snapshotCursors?: number[];
    /** AI 座位列表；多人撤回握手会跳过这些自动席位。 */
    aiSeatIds?: PlayerId[];
    /**
     * 撤回恢复后需要重置的随机数游标。
     * 由 UndoSystem 在恢复快照时写入，服务端读取后重建 trackedRandom 并清除此字段。
     */
    restoredRandomCursor?: number;
}

/**
 * @deprecated LogSystem 已移除，保留类型定义仅用于向后兼容（旧快照/存储迁移）
 */
export interface LogEntry {
    timestamp: number;
    type: 'command' | 'event' | 'system';
    data: Command | GameEvent | { message: string };
}

/**
 * @deprecated LogSystem 已移除，保留类型定义仅用于向后兼容
 */
export interface LogState {
    entries: LogEntry[];
    maxEntries: number;
}

/**
 * 事件流条目
 */
export interface EventStreamEntry {
    id: number;
    event: GameEvent;
}

/**
 * 事件流系统状态
 */
export interface EventStreamState {
    entries: EventStreamEntry[];
    maxEntries: number;
    nextId: number;
}

/**
 * 数值分解明细行（用于 breakdown tooltip）
 */
export interface BreakdownLine {
    /** 显示标签（纯文本或 i18n key） */
    label: string;
    /** 标签是否为 i18n key（需要翻译） */
    labelIsI18n?: boolean;
    /** i18n namespace（labelIsI18n 为 true 时必填） */
    labelNs?: string;
    /** 数值（正数显示 +，负数显示 -） */
    value: number;
    /** 颜色提示：positive=绿色增益, negative=红色减益, neutral=默认 */
    color?: 'positive' | 'negative' | 'neutral';
}

/**
 * 操作日志片段
 * - text: 纯文本
 * - card: 卡牌片段（用于 hover 预览）
 * - i18n: 延迟翻译片段（存储 key + params，渲染时翻译，支持服务端无 i18n 环境）
 * - breakdown: 带 tooltip 的数值片段（hover 显示构成明细，虚线下划线）
 */
export interface ActionLogInteractiveParam {
    text: string;
    tooltip?: string;
    /** 可选：数值的实际构成，使用共享明细浮层。 */
    breakdown?: BreakdownLine[];
    /** 可选：悬停时显示对象预览（房间、事件牌或持有物） */
    previewRef?: import('../core').CardPreviewRef;
}

export type ActionLogSegment =
    | { type: 'text'; text: string }
    | {
          type: 'card';
          cardId: string;
          previewText?: string;
          /** 可选：previewText 为 i18n key 时的 namespace，渲染时延迟翻译 */
          previewTextNs?: string;
          /** 可选：直接内联 previewRef，优先于 cardPreviewRegistry 查找 */
          previewRef?: import('../core').CardPreviewRef;
      }
    | {
          type: 'i18n';
          /** i18n namespace（如 'game-example'） */
          ns: string;
          /** i18n key（如 'actionLog.advancePhase'） */
          key: string;
          /** 插值参数 */
          params?: Record<string, string | number>;
          /** 需要先翻译的 params key 列表（值为同 ns 下的 i18n key） */
          paramI18nKeys?: string[];
          /** 将指定插值文本渲染为可悬浮查看的交互片段 */
          interactiveParams?: Record<string, ActionLogInteractiveParam>;
      }
    | {
          type: 'breakdown';
          /** 显示的数值文本（如 "5"） */
          displayText: string;
          /** 分解明细行 */
          lines: BreakdownLine[];
      }
    | {
          type: 'diceResult';
          /** 精灵图资源路径（不含扩展名，如 'game/images/asset'） */
          spriteAsset: string;
          /** 精灵图网格列数 */
          spriteCols: number;
          /** 精灵图网格行数 */
          spriteRows: number;
          /** 每个骰子的点数 (1-6) 和在精灵图中的位置 */
          dice: Array<{ value: number; col: number; row: number }>;
      };

/**
 * 操作日志条目
 */
export interface ActionLogEntry {
    id: string;
    timestamp: number;
    actorId: PlayerId;
    /** 行为类型（通常为 command type） */
    kind: string;
    segments: ActionLogSegment[];
}

/**
 * 操作日志系统状态
 */
export interface ActionLogState {
    entries: ActionLogEntry[];
    maxEntries: number;
}

/**
 * 重赛系统状态
 */
export interface RematchState {
    /** 各玩家投票状态 */
    votes: Record<PlayerId, boolean>;
    /** 双方是否都已投票 */
    ready: boolean;
}

/**
 * 响应窗口类型（引擎层为通用 string，由各游戏自定义具体值）
 */
export type ResponseWindowType = string;

/**
 * 响应窗口状态
 * 支持多玩家响应队列
 */
export interface ResponseWindowState {
    /** 当前响应窗口 */
    current?: {
        /** 窗口唯一 ID */
        id: string;
        /** 窗口类型 */
        windowType: ResponseWindowType;
        /** 来源卡牌/技能 ID（可选） */
        sourceId?: string;
        /** 响应者队列（按顺序轮询） */
        responderQueue: PlayerId[];
        /** 当前响应者索引 */
        currentResponderIndex: number;
        /** 所属 resolution frame（可选；未提供时由系统回退到当前 active frame） */
        resolutionFrameId?: string;
        /** 已跳过的玩家 */
        passedPlayers: PlayerId[];
        /** 交互锁：阻止推进直到交互完成（存储交互 ID） */
        pendingInteractionId?: string;
        /** 强制交互：在该交互完成前不得 pass 或关闭窗口 */
        requiredInteractionId?: string;
        /** 本轮是否有人执行了响应动作（用于 loopUntilAllPass 循环判定） */
        actionTakenThisRound?: boolean;
        /** 连续所有人都 pass 的轮数（用于 loopUntilAllPass 循环判定） */
        consecutivePassRounds?: number;
    };
}

/**
 * 连续结算阻塞来源
 */
export interface ResolutionBlocker {
    type: 'interaction' | 'response-window' | 'post-reduce' | 'external' | 'child-frame';
    id?: string;
    reason?: string;
}

export type ResolutionOrdering =
    | 'stack'
    | 'queue'
    | 'explicit'
    | 'nested-body'
    | 'explicit-order'
    | 'responder-round';

export type ResolutionStatus =
    | 'running'
    | 'blocked'
    | 'suspended'
    | 'completed';

export interface ResolutionOwnerRef {
    system: 'interaction' | 'response-window' | 'modal' | 'game' | 'external';
    id: string;
    kind?: string;
    gameId?: string;
    namespace?: string;
    resolutionFrameId?: string;
    blocksProgress?: boolean;
}

/**
 * 连续结算帧
 *
 * 用于表达一条跨事件批 / 交互 / 响应窗口的长事务。
 * 当前先作为通用引擎骨架存在，允许游戏渐进式迁移接入。
 */
export interface ResolutionFrame {
    id: string;
    kind: string;
    ownerGame?: string;
    ownerSystem?: string;
    /** 供 UI / Interaction / ResponseWindow 对齐 owner 时使用的稳定 token */
    ownerToken?: string;
    /** 当前前台阻塞 owner；仅表达前台 ownership，不表达业务完成 */
    foregroundOwner?: ResolutionOwnerRef;
    /** 父 frame；child 完成后优先恢复该父 frame */
    parentFrameId?: string;
    /** 当当前 frame 让父 frame 挂起时，记录被当前 frame 挂起的来源 */
    suspendedByFrameId?: string;
    ordering: ResolutionOrdering;
    status: ResolutionStatus;
    step?: string;
    phase?: string;
    phaseGate?: 'none' | 'block-advance-when-blocked';
    blockedBy?: ResolutionBlocker;
    deferredEvents?: Array<{ type: string; payload: unknown; timestamp: number }>;
    deferredActions?: unknown[];
    metadata?: Record<string, unknown>;
}

/**
 * 连续结算栈状态
 */
export interface ResolutionState {
    frames: ResolutionFrame[];
    activeFrameId?: string;
}

// ============================================================================
// 教程系统
// ============================================================================

export type TutorialStepPosition = 'top' | 'bottom' | 'left' | 'right' | 'center';
export type TutorialHighlightFrame = 'ring' | 'none';

export interface TutorialEventMatcher {
    type: string;
    match?: Record<string, unknown>;
}

export interface TutorialRandomPolicy {
    mode: 'fixed' | 'sequence';
    values: number[];
    cursor?: number;
}

export interface TutorialAiAction {
    commandType: string;
    payload?: unknown;
    /** 覆盖执行者 playerId（教程模式下默认使用 coreCurrentPlayer，此字段可强制指定） */
    playerId?: string;
    /** 该自动命令会改运行态；消费 AI / 进入下一步前必须等 Board 同步到新状态 */
    waitForBoardSyncAfter?: boolean;
}

export interface TutorialHiddenAutomationContract {
    /**
     * `setup-precondition` 只能用于首张玩家可见教程卡之前建立合法教程起点；
     * 它不是玩家流程里的已教学步骤，中途分段预设必须显示为玩家可见分段或拆成独立教程。
     *
     * `compressed-repeat` 只能用于压缩已经通过可见步骤教学过的同类正式动作；
     * 不同阶段、不同权限、不同结果或首次出现的机制不得标成重复。
     * `branch-recovery` 只能用于合法但不属于当前示范主线的分支恢复，
     * 必须通过教程系统恢复到分支前的完整检查点，不得要求玩家阅读或操作导航。
     */
    kind: 'setup-precondition' | 'compressed-repeat' | 'branch-recovery';
    /** 人能读懂的压缩依据，写明为什么这不是新的玩家教学动作。 */
    reason: string;
    /** `compressed-repeat` 对应的已教学步骤 ID，用于审计和测试。 */
    equivalentStepIds?: string[];
    /** `branch-recovery` 要恢复到的分支前可见步骤 ID。 */
    recoveryStepId?: string;
}

export interface TutorialStepVisual {
    /** 逻辑资源路径；运行时由统一图片链解析，不手写 /assets 或 compressed。 */
    src: string;
    /** 纯文本或 i18n key。 */
    alt: string;
    /** 可选的短说明，纯文本或 i18n key。 */
    caption?: string;
}

export interface TutorialStepSnapshot {
    id: string;
    /** Optional course branch selected by a completed authored lesson action. */
    branch?: string;
    content: string;
    /** 仅保留教程状态推进，不渲染重复文字浮层；适用于地图结果动画等自解释反馈。 */
    hideOverlay?: boolean;
    /** 正式控件已承接操作时，不再显示浮层底部的重复操作状态；默认保留。 */
    hideActionHint?: boolean;
    /** 可选的教程内参考图，用于首次讲清卡面、图标或帮助卡读法。 */
    visual?: TutorialStepVisual;
    highlightTarget?: string;
    /** 说明贴近的真实阅读对象；省略时沿用高亮目标，不改变场景聚焦与输入权限。 */
    tooltipAnchorTarget?: string;
    /** 显式锚点在避让后仍需直接指认时，按实际几何绘制短箭头；省略时保留原放置箭头。 */
    tooltipArrow?: 'anchor';
    /**
     * CSS selectors for continuous reading surfaces or other protected regions
     * that the tutorial card must avoid covering when choosing a placement.
     */
    avoidOverlapSelectors?: string[];
    /** Additional protected regions used only by the compact landscape layout. */
    compactAvoidOverlapSelectors?: string[];
    /**
     * Optional maximum width for dense layouts where the tooltip must fit
     * beside a protected reading surface without covering it.
     */
    tooltipMaxWidth?: number;
    /** Fixed width for this step in compact layouts, before the compact scale is applied. */
    compactTooltipWidth?: number;
    /** Optional vertical nudge applied after placement, in CSS pixels. */
    tooltipOffsetY?: number;
    /** Center a targetless card in the viewport instead of pinning it to an edge. */
    targetlessPlacement?: 'center';
    /**
     * Controls only the tutorial-drawn frame around the target.
     * Use `none` when the target is already a self-explanatory game object
     * and an extra rectangle would read as fake UI.
     */
    highlightFrame?: TutorialHighlightFrame;
    position?: TutorialStepPosition;
    requireAction?: boolean;
    showMask?: boolean;
    allowedCommands?: string[];
    /**
     * 允许交互的目标 ID 列表（UI 层卡牌/单位级门控）
     *
     * 设置后，只有 ID 在此列表中的目标可交互，其余置灰。
     * 各游戏自行定义 "目标" 含义（如 cardUid、cellId 等）。
     * 引擎不感知此字段，门控逻辑在 Board 组件中实现。
     */
    allowedTargets?: string[];
    /** 仅用于视觉推荐，不限制其他合法输入。 */
    recommendedTargets?: string[];
    advanceOnEvents?: TutorialEventMatcher[];
    randomPolicy?: TutorialRandomPolicy;
    aiActions?: TutorialAiAction[];
    /** 同一动态步骤内的一批正式自动输入；有值时以步骤 ID 与批次 ID 联合去重。 */
    aiBatchId?: string;
    /**
     * 允许此步骤在玩家教程流程中隐藏并由教程自动命令执行的显式合同。
     * 没有该字段时，`aiActions` 只表示“这一步有教程代执行命令”，
     * 不再自动意味着可隐藏、可从上一步回退中跳过，或可自动消费后推进。
     */
    hiddenAutomation?: TutorialHiddenAutomationContract;
    /**
     * Delay before tutorial-authored automatic actions run.
     *
     * Used when the current visible step must stay readable before an AI/system
     * action advances public state.
     */
    aiDelayMs?: number;
    /**
     * AI actions 执行完成后是否自动推进。
     *
     * 只有声明 hiddenAutomation 的自动步骤才会在 AI actions 消费后自动推进；
     * 没有 hiddenAutomation 时，AI actions 只表示教程代执行了命令，步骤仍是玩家可见步骤。
     * 某些教程步骤需要 AI 先补齐桌面状态，但仍停留在当前说明页等待玩家阅读。
     */
    autoAdvanceAfterAi?: boolean;
    allowManualSkip?: boolean;
    /** 是否等待动画完成后才推进到下一步 */
    waitForAnimation?: boolean;
    /** 匹配事件后等待动画，再按真实局面继续当前步骤。 */
    waitForAnimationInStep?: TutorialEventMatcher[];
    /**
     * 纯说明步骤模式：自动禁止所有游戏命令（除了系统命令）
     * 
     * 设置为 true 时，等同于 `allowedCommands: []`，但更语义化。
     * 优先级：allowedCommands > infoStep
     */
    infoStep?: boolean;
    /**
     * 教程视角切换：指定此步骤期间以哪个玩家的视角观看
     *
     * 设置后，MatchRoom 会自动切换 debugPlayerID 到指定玩家。
     * 步骤结束（推进到下一步）时，MatchRoom 自动恢复到玩家自己的视角（'0'）。
     * 只适用于只读观察或明确独立的视角章节；不得用于在当前玩家自然主线中
     * 让玩家代替其它座位执行正式操作。
     */
    viewAs?: string;
}

export interface TutorialManifest {
    id: string;
    /** 固定课程的随机场景；进度 revision 仅隔离存档，不必重新洗牌。 */
    randomSeed?: string;
    /** 固定的学习者座位；声明后不随热座回合或他人响应切换控制身份。 */
    playerId?: PlayerId;
    /**
     * 教程进度版本。
     *
     * 当教程步骤、交互承接或可恢复局面发生不兼容变化时递增。
     * 页面层用它隔离本地教程进度，避免旧快照恢复到新版提示里形成步骤错位。
     */
    revision?: number;
    /**
     * Keep the completed tutorial's local match open so the learner can continue playing it.
     * Defaults to the existing completion route for tutorials that teach an isolated scenario.
     */
    stayOnMatchAfterCompletion?: boolean;
    /** 完成引导后，保留此局并让本地 AI 接管其他座位。要求声明学习者座位。 */
    continueWithLocalAiAfterCompletion?: boolean;
    /** Close the active course when the authoritative match ends. */
    closeOnGameOver?: boolean;
    steps: TutorialStepSnapshot[];
    allowManualSkip?: boolean;
    randomPolicy?: TutorialRandomPolicy;
    /**
     * 教程运行时需要的真实玩家人数。
     *
     * 默认不填时回退到引擎最小人数；像 3 人教程这种不能再靠页面层硬编码猜测。
     */
    numPlayers?: number;
    /**
     * 步骤前置条件校验器（通用防卡住机制）
     *
     * 引擎在两个时机调用：
     * 1. 进入新步骤时 — 返回 false 则跳过该步骤
     * 2. 每次命令执行后 — 返回 false 则自动推进到下一步
     *
     * 注意：函数不可序列化，不会存入 TutorialState。
     */
    stepValidator?: (state: MatchState<unknown>, step: TutorialStepSnapshot) => boolean;
    /** 领域自动结算尚未完成时推迟快照，恢复旧进度时排除同类中间帧。 */
    canCheckpoint?: (state: MatchState<unknown>) => boolean;
    /** 根据正式对局状态解析当前步骤；函数不序列化，恢复时由绑定的 manifest 重建。 */
    resolveStep?: (state: MatchState<unknown>, step: TutorialStepSnapshot) => TutorialStepSnapshot;
    /** Select one course branch from a successfully completed visible step. */
    selectBranch?: (state: MatchState<unknown>, step: TutorialStepSnapshot, command: Command, events: GameEvent[]) => string | undefined;
    /** 根据已经成功执行的教程选择重建后续步骤；路径随教程状态和检查点保存。 */
    replanAfterCommand?: (state: MatchState<unknown>, step: TutorialStepSnapshot, command: Command) => { steps: TutorialStepSnapshot[]; route: unknown } | undefined;
}

/**
 * 教程可见步骤节点：由 TutorialSystem 自动记录，用于教程“上一步”恢复完整对局。
 * state 是去掉教程节点历史后的完整 MatchState 快照，避免递归膨胀。
 */
export interface TutorialCheckpoint {
    stepIndex: number;
    stepId: string | null;
    state: unknown;
    randomCursor?: number;
}

export interface TutorialCollectionEntry {
    title?: string;
    titleKey?: string;
    description?: string;
    descriptionKey?: string;
    /**
     * 是否从玩家可见的教程目录中隐藏。
     *
     * 适用于仍需保留直达路由、测试入口或补充分支案例，
     * 但不应作为玩家主章节平级暴露的教程。
     */
    hiddenFromCatalog?: boolean;
    /**
     * 当前教程完成后，自动衔接到的下一个教程路由。
     *
     * 用于把多个真实预设局面串成一个玩家章节，
     * 避免为了保留真实局面而把同一章拆成多个平级目录项。
     */
    nextTutorialId?: string;
    manifest: TutorialManifest;
}

export interface TutorialCollection {
    defaultTutorialId: string;
    tutorials: Record<string, TutorialCollectionEntry>;
}

export type GameTutorialSource = TutorialManifest | TutorialCollection;

export interface TutorialState {
    active: boolean;
    manifestId: string | null;
    /** 启动该教程状态时的 manifest revision，用于本地恢复兼容性校验。 */
    manifestRevision?: number;
    stepIndex: number;
    steps: TutorialStepSnapshot[];
    step: TutorialStepSnapshot | null;
    /** manifest 级别配置（用于步骤推进时复用） */
    manifestAllowManualSkip?: boolean;
    manifestRandomPolicy?: TutorialRandomPolicy;
    /** 完成后保留课程身份，用于同局续玩与恢复。 */
    manifestContinueWithLocalAiAfterCompletion?: boolean;
    /** Persisted policy copied from the bound manifest for terminal cleanup. */
    manifestCloseOnGameOver?: boolean;
    /** 派生值：结合 step + manifest 得出的有效随机策略 */
    randomPolicy?: TutorialRandomPolicy;
    /** 可变运行时：AI 动作队列（消费后清除） */
    aiActions?: TutorialAiAction[];
    /** 派生值：结合 step + manifest 得出的是否允许手动跳过 */
    allowManualSkip?: boolean;
    /** 动画等待：事件已匹配，正在等待动画完成 */
    pendingAnimationAdvance?: boolean;
    /** 本次推进中因当前局面不适用而跳过的步骤，供教程界面给出可见提示 */
    skippedStepIds?: string[];
    /** 每个可见教程步骤的完整状态节点，按步骤顺序排列。 */
    checkpoints?: TutorialCheckpoint[];
    selectedBranch?: string;
    /** 动态课程的真实玩家选择，用于后续重演和回退。 */
    route?: unknown;
}

export const DEFAULT_TUTORIAL_STATE: TutorialState = {
    active: false,
    manifestId: null,
    stepIndex: 0,
    steps: [],
    step: null,
    manifestCloseOnGameOver: false,
};

export interface RefereeTraceEntry {
    id: number;
    evidence: EventCommitEvidence;
}

export interface RefereeTraceState {
    entries: RefereeTraceEntry[];
    maxEntries: number;
    nextId: number;
}

/**
 * 系统状态（G.sys）
 */
export interface SystemState {
    /** Schema 版本（用于迁移） */
    schemaVersion: number;
    /** matchID */
    matchId?: string;
    /** 当前可决策面的显式版本号；交互/响应窗口等决策面变化时递增 */
    decisionEpoch?: number;
    /** 成功命令提交的状态版本号；引擎每条成功命令递增一次，独立于决策面版本 `decisionEpoch`。 */
    revision?: number;
    /** 撤销系统状态 */
    undo: UndoState;
    /** 交互系统状态（替代旧 PromptSystem） */
    interaction: import('./systems/InteractionSystem').InteractionState;
    /**
     * @deprecated LogSystem 已移除。保留空壳字段用于向后兼容旧快照/存储。
     * 生产日志由 Winston（server/logger.ts）独立记录。
     */
    log: LogState;
    /** 事件流系统状态 */
    eventStream: EventStreamState;
    /** 操作日志系统状态 */
    actionLog: ActionLogState;
    /** 重赛系统状态 */
    rematch: RematchState;
    /** 响应窗口状态 */
    responseWindow: ResponseWindowState;
    /** 连续结算栈（通用长事务骨架，游戏可渐进接入） */
    resolution?: ResolutionState;
    /** 裁判轨迹：只读审计 / 回放证据，不作为规则真相源。 */
    refereeTrace?: RefereeTraceState;
    /** 教程系统状态 */
    tutorial: TutorialState;
    /** 当前回合数 */
    turnNumber: number;
    /** 当前阶段（单一权威；没有阶段概念的游戏使用空字符串） */
    phase: string;
    /** FlowSystem: onPhaseExit 返回 halt 后置为 true，阶段成功推进后置为 false */
    flowHalted?: boolean;
    /** 游戏结束结果（由管线在每次命令执行后自动检测并写入） */
    gameover?: GameOverResult;
}

// ============================================================================
// 统一状态形状
// ============================================================================

/**
 * 统一游戏状态（G.sys + G.core）
 */
export interface MatchState<TCore = unknown> {
    sys: SystemState;
    core: TCore;
}

// ============================================================================
// 领域内核接口
// ============================================================================

/**
 * 命令验证结果
 */
export interface ValidationResult {
    valid: boolean;
    error?: string;
}

export interface PostProcessSystemEventsOptions {
    /**
     * 输入事件是否已经由 pipeline 正式 reduce 到传入的 state。
     *
     * true：命令主事件已经落地，领域后处理只能追加派生事件，不能把输入事件当作待落地事件再次补链。
     * false/undefined：afterEvents / beforeCommand 产生的领域事件尚未落地，领域后处理可按待落地事件生成补链。
     */
    inputEventsAlreadyReduced?: boolean;
}

export interface EventCommitArgs<
    TState = unknown,
    TCommand extends Command = Command,
    TEvent extends GameEvent = GameEvent
> {
    /** 当前完整状态；用于读取 sys.resolution / interaction / response window 等裁判上下文。 */
    state: MatchState<TState>;
    /** 准备正式归约的原始事件。 */
    event: TEvent;
    /** 当前命令；afterEvents 派生事件沿用触发该轮管线的命令。 */
    command?: TCommand;
    /** 事件正式落地前的统一裁判时点。 */
    timing: TimingPoint<TCommand, TEvent>;
    /** 当前管线随机数；事件提交阶段若继续结算随机效果，必须复用同一随机源。 */
    random?: RandomFn;
}

export interface EventCommitEvidence {
    /** 事件正式提交前的裁判时点。 */
    timingPointId: string;
    gameId?: string;
    position: string;
    factKind: string;
    /** 被提交/改写/取消的原始事件。 */
    originalEventType: string;
    originalEventTimestamp?: number;
    /** 触发本轮提交的命令；系统派生事件可能没有独立命令。 */
    commandType?: string;
    /** 当前所属长事务 frame。 */
    parentFrameId?: string;
    /** 本次提交阶段发现的 replacement / prevention 机会。 */
    opportunityIds: string[];
    /** 机会自身所属的 replace / prevent 时点。 */
    opportunityTimingPointIds: string[];
    /** 实际参与提交计划的机会；none resolution 或未采用机会不会进入这里。 */
    appliedOpportunityIds: string[];
    diagnostics?: Array<{
        severity: 'error' | 'warning';
        code: string;
        message: string;
    }>;
}

export type EventCommitResult<TEvent extends GameEvent = GameEvent> =
    | TEvent
    | TEvent[]
    | { events: TEvent[]; evidence?: EventCommitEvidence | EventCommitEvidence[] }
    | null
    | undefined;

/** Runtime context for domain setup; local providers pass it explicitly because
 * React mode effects run after the provider's initial state is constructed. */
/** 玩家可通过调整开局选项解决的配置错误。 */
export class GameSetupError extends Error {}

export type DomainSetupContext = {
    mode: 'local' | 'online' | 'tutorial' | 'test';
};

/**
 * 领域内核定义（每个游戏实现）
 */
export interface DomainCore<
    TState = unknown,
    TCommand extends Command = Command,
    TEvent extends GameEvent = GameEvent
> {
    /** 游戏 ID */
    gameId: string;

    /** 初始化游戏状态（仅返回 core，sys 由系统层 setup） */
    setup(playerIds: PlayerId[], random: RandomFn, setupData?: unknown, context?: DomainSetupContext): TState;

    /**
     * 可选：命令进入 pipeline 前的权威状态归一化。
     *
     * 用于兼容旧快照/线上脏数据，确保 systems.beforeCommand 与后续领域逻辑
     * 看到的是同一份语义稳定的 runtime state。
     */
    normalizeRuntimeState?(state: MatchState<TState>): MatchState<TState>;

    /** 验证命令合法性（允许读取 sys 状态，例如 sys.phase） */
    validate(state: MatchState<TState>, command: TCommand): ValidationResult;

    /** 执行命令，产生事件（允许读取 sys 状态，例如 sys.phase） */
    execute(state: MatchState<TState>, command: TCommand, random: RandomFn): TEvent[];

    /** 应用事件，返回新状态（确定性 reducer，仅作用于 core） */
    reduce(state: TState, event: TEvent): TState;

    /** 对需要跨领域牌区与结算帧原子迁移的事件执行确定性归约；启用时替代本次事件的 reduce。 */
    reduceMatchState?(state: MatchState<TState>, event: TEvent): MatchState<TState>;

    /** 单个事件完成拦截和归约后、同批下一事件之前发现后续事实。返回事件也经过正常提交和归约。 */
    afterEventReduced?(state: MatchState<TState>, event: TEvent, random: RandomFn, previousState: MatchState<TState>): TEvent[];

    /** 所有系统本轮均未产生事件或状态变化时，领域可提交已明确完成的后续事实。 */
    afterEventsIdle?(state: MatchState<TState>, command: TCommand, random: RandomFn): TEvent[];

    /** 返回本次管线中有限且不可重复的结算进度标识，用于有界自动推进。 */
    getAfterEventsProgressKeys?(initialState: MatchState<TState>, events: readonly GameEvent[]): readonly string[];

    /**
     * 可选：系统事件后处理（afterEvents 轮中，reduce 前）
     *
     * 典型用途：系统（如 PromptBridge）产生的领域事件需要触发领域层后处理
     * （如消灭→onDestroy 触发、移动→onMove 触发），但这些事件不经过 execute()。
     * pipeline 在每轮 afterEvents 收集完系统事件后、reduce 前调用此钩子，
     * 允许领域层追加派生事件（如 trigger 回调产生的额外事件）。
     * 返回值可以是事件数组（向后兼容），也可以是 { events, matchState } 对象（支持状态变更）。
     */
    postProcessSystemEvents?(
        state: TState,
        events: TEvent[],
        random: RandomFn,
        matchState?: MatchState<TState>,
        options?: PostProcessSystemEventsOptions,
    ): TEvent[] | { events: TEvent[]; matchState?: MatchState<TState> };

    /**
     * 可选：基于一个规则时点发现当前可触发、可响应、可替代或可防止的机会。
     *
     * 该入口只负责发现 Opportunity；是否转成 ChoiceRequest、response window
     * 或 ResolutionFrame，由调用方按机会合同继续处理。
     */
    discoverTimingOpportunities?(
        args: TimingOpportunityDiscoveryArgs<TState, TCommand, TEvent>,
    ): TimingOpportunityDiscoveryResult;

    /**
     * 可选：事件正式 reduce 前的提交入口。
     *
     * 用于替代 / 防止 / 取消 / 改写这类必须发生在事实落地前的规则。
     * 返回 undefined 或原事件表示不改写；返回 null 表示取消该事件；
     * 返回事件数组表示用一组已提交事件替代原事件。旧 interceptEvent 保留为兼容层。
     */
    commitEvent?(args: EventCommitArgs<TState, TCommand, TEvent>): EventCommitResult<TEvent>;

    /**
     * 可选：reduce 前的单事件拦截/替换
     * 
     * 典型用途：替代效果（Replacement Effects），如「若你将受到伤害，改为…」。
     * - 返回原事件：不拦截
     * - 返回新事件/事件数组：替换
     * - 返回 null：吞噬该事件
     */
    interceptEvent?(state: TState, event: TEvent): TEvent | TEvent[] | null;

    /** 玩家视图过滤（隐藏信息，仅作用于 core） */
    playerView?(state: TState, playerId: PlayerId): Partial<TState>;
    /** Optional game-specific public spectator projection; absent preserves the existing full spectator view. */
    spectatorView?(state: TState): Partial<TState>;

    /** 判断游戏是否结束（仅作用于 core） */
    isGameOver?(state: TState): GameOverResult | undefined;
}

/**
 * 游戏结束结果
 */
export interface GameOverResult {
    winner?: PlayerId;
    winners?: PlayerId[];
    draw?: boolean;
    scores?: Record<PlayerId, number>;
}

/**
 * 随机数生成函数
 */
export type RandomFn = {
    /** 返回 [0, 1) 的随机数 */
    random(): number;
    /** 返回 [1, max] 的随机整数（骰子） */
    d(max: number): number;
    /** 返回 [min, max] 的随机整数 */
    range(min: number, max: number): number;
    /** 洗牌 */
    shuffle<T>(array: T[]): T[];
    /** 获取当前随机数游标（可选，由 trackedRandom 提供，用于撤回时恢复随机序列） */
    getCursor?(): number;
};

// ============================================================================
// 管线上下文
// ============================================================================

/**
 * 管线执行上下文
 */
export interface PipelineContext<TCore = unknown> {
    /** 当前完整状态 */
    state: MatchState<TCore>;
    /** 当前命令 */
    command: Command;
    /** 产生的事件 */
    events: GameEvent[];
    /** 本轮事件提交阶段产生的裁判证据。 */
    eventCommitEvidence?: EventCommitEvidence[];
    /** 随机数生成器 */
    random: RandomFn;
    /** 玩家列表 */
    playerIds: PlayerId[];
    /** afterEvents 多轮迭代的当前轮次（0 = 首轮，>0 = 后续轮次） */
    afterEventsRound?: number;
    /**
     * 当前 afterEvents 轮中，优先级更早的系统已经产出但尚未 reduce 进 core 的事件数。
     * 系统只能把它当作只读管线事实；不能自行写入。
     */
    pendingAfterEventsToReduceCount?: number;
}

// ============================================================================
// 导出
// ============================================================================

export type {
    Command as EngineCommand,
    GameEvent as EngineEvent,
};
