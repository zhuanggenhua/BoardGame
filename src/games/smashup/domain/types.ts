/**
 * 大杀四方 (Smash Up) - 领域类型定义
 *
 * 核心概念：
 * - 每位玩家选 2 个派系混搭成 40 张牌库
 * - 回合制：出牌 → 基地记分 → 抽牌
 * - 基地力量达到临界点时记分，前三名获 VP
 * - 默认先到 15 VP 胜出；可选 2v2 模式下按团队 25 VP 胜出
 */

import type { Command, GameEvent, GameOverResult, PlayerId } from '../../../engine/types';
import type { PhaseChangedEvent } from '../../../engine/systems/FlowSystem';
import type { CardPreviewRef } from '../../../core';
import { SMASHUP_FACTION_IDS } from './ids';
// ✅ 重要：这里将 SU_EVENT_TYPES 重命名为 SU_EVENTS 导入
// 原因：历史代码中所有地方都使用 SU_EVENTS.XXX 访问事件类型常量
// 实际上访问的是 SU_EVENT_TYPES.XXX（字符串常量，如 'su:faction_selected'）
// 而不是 SU_EVENTS['su:faction_selected']（对象，包含 type/audio/sound）
import { SU_EVENT_TYPES as SU_EVENTS } from './events';

// ============================================================================
// 游戏阶段
// ============================================================================

/** 游戏阶段（按规则顺序） */
export type GamePhase =
    | 'factionSelect' // 0. 派系选择
    | 'startTurn'    // 1. 回合开始
    | 'playCards'    // 2. 出牌阶段
    | 'scoreBases'   // 3. 基地记分
    | 'draw'         // 4. 抽牌阶段
    | 'endTurn';     // 5. 回合结束

export const PHASE_ORDER: GamePhase[] = [
    'factionSelect', 'startTurn', 'playCards', 'scoreBases', 'draw', 'endTurn',
];

export type SmashUpTeamMode = 'ffa' | '2v2';
export type SmashUpTeamId = 'team_13' | 'team_24';
export type SmashUpFactionSelectionMode =
    | 'snakeDraft'
    | 'straightDraft'
    | 'openDraft'
    | 'freePick'
    | 'individualPools';
export type SmashUpBanPolicy =
    | 'none'
    | 'preDraft'
    | 'afterFirstRound'
    | 'preAndAfterFirstRound';
export type SmashUpBanStage = 'preDraft' | 'afterFirstRound';
export type SmashUpFactionSelectionPhase =
    | 'banPreDraft'
    | 'selecting'
    | 'banAfterFirstRound'
    | 'ready';
export type SmashUpFirstPlayerPolicy =
    | 'sameDraftAndPlay'
    | 'nextSeatPlaysFirst';
export type SmashUpBasePoolPolicy =
    | 'selectedFactionBases'
    | 'selectedExpansionBases'
    | 'allRegularBases';

// ============================================================================
// 卡牌定义（静态数据）
// ============================================================================

/** 卡牌类别 */
export type CardType = 'minion' | 'action' | 'fusion' | 'titan';

/** 行动卡子类型 */
export type ActionSubtype = 'standard' | 'ongoing' | 'special';

/** 派系 ID */
export type FactionId = string;

/** 能力标签 */
export type AbilityTag = 'onPlay' | 'ongoing' | 'special' | 'talent' | 'extra' | 'onDestroy' | 'onUncover' | 'ongoingActivation';

export type SmashUpActivationKind = 'special' | 'talent' | 'ongoing';
export type SmashUpActivationZone = 'board' | 'discard' | 'setaside' | 'hand';
export type SmashUpActivationWindow = 'playCards' | 'beforeScoring' | 'afterScoring';
export type SmashUpActivationSourceScope = 'scoringBase' | 'anyBase';
export type SmashUpActivationUseRequirement =
    | 'sourceInPlayAtStartOfTurn'
    | 'attachedToOwnMinionOrSourceInPlayAtStartOfTurn';
export type SmashUpActivationUserScope = 'controller' | 'currentPlayer';
export type SmashUpActivationUseLimit = 'oncePerTurn' | 'repeatable';

export interface SmashUpActivatableAbility {
    kind: SmashUpActivationKind;
    zone: SmashUpActivationZone;
    window?: SmashUpActivationWindow;
    /** 计分窗口中，承载此能力的对象必须位于计分基地，还是可以位于任意基地。 */
    sourceScope?: SmashUpActivationSourceScope;
    /** 该能力除大窗口外的发动前提。 */
    useRequirement?: SmashUpActivationUseRequirement;
    /** 能力发动者：默认由承载卡控制者发动；currentPlayer 用于规则明确写明“该玩家”的持续能力。 */
    userScope?: SmashUpActivationUserScope;
    /** 默认天赋每回合一次；repeatable 用于可在本回合再次尝试且跳过不消费的能力。 */
    useLimit?: SmashUpActivationUseLimit;
}

/**
 * 卡牌打出约束（数据驱动）。
 * - 'requireOwnMinion'：目标基地上必须有自己的至少一个随从
 * - 'requireNoCharacters'：目标基地上不能有任何角色
 * - { type: 'requireOwnPower', minPower: N }：目标基地上己方力量必须 ≥ N
 * - 'onlyCardInHand'：本卡必须是手牌中的唯一一张
 * - 'requireNoOwnActionsOnBase'：目标基地上不能有你的行动牌
 */
export type PlayConstraint =
    | 'requireOwnMinion'
    | 'requireNoCharacters'
    | 'onlyCardInHand'
    | 'requireNoOwnActionsOnBase'
    | { type: 'requireOwnPower'; minPower: number };

export type PlayTargetMinionController = 'self' | 'opponent' | 'any';

/** 随从卡定义 */
export interface MinionCardDef {
    id: string;
    type: 'minion';
    name: string;
    /** @deprecated 历史英文名，已由 i18n 接管，待清理 */
    nameEn?: string;
    faction: FactionId;
    power: number;
    abilityTags?: AbilityTag[];
    /** 牌组中的数量 */
    count: number;
    previewRef?: CardPreviewRef;
    /** 打出约束（数据驱动），如修格斯只能打到己方≥6力量的基地 */
    playConstraint?: PlayConstraint;
    /**
     * special 能力限制组：同组的 special 能力共享"每基地每回合一次"限制。
     * 例如忍者派系所有 special 随从共享 'ninja_special' 组。
     */
    specialLimitGroup?: string;
    /** 显式声明可手动发动的能力入口。 */
    activatableAbilities?: SmashUpActivatableAbility[];
    /**
     * 是否可在 Me First! 窗口中从手牌打出到即将计分的基地。
     * 如影舞者：基地计分前可从手牌打出到该基地。
     */
    beforeScoringPlayable?: boolean;
    /** 计分前特殊打出前，目标基地必须已有一名由打出者控制的角色。 */
    beforeScoringPlayableRequiresOwnMinion?: boolean;
    /** 可在行动打出机会内发动持续能力替代该次行动。 */
    actionPlayReplacement?: boolean;
    /** 是否可以替代本回合的普通行动额度打出这张随从牌。 */
    playAsAction?: boolean;
    /**
     * 打出时的音效 key（可选）。
     * 如果指定，优先使用此音效；否则 fallback 到派系默认音效池。
     */
    soundKey?: string;
}

/** 融合卡打出模式 */
export type FusionPlayAs = 'minion' | 'action';

/** 融合卡定义（在牌库/手牌中同时视为随从与战术；打出时声明一种类型） */
export interface FusionCardDef {
    id: string;
    type: 'fusion';
    name: string;
    /** @deprecated 历史英文名，已由 i18n 接管，待清理 */
    nameEn?: string;
    faction: FactionId;
    /** 牌组中的数量 */
    count: number;
    previewRef?: CardPreviewRef;

    // --- 作为随从打出 ---
    minionPower: number;
    minionAbilityTags?: AbilityTag[];
    minionPlayConstraint?: PlayConstraint;
    minionSpecialLimitGroup?: string;
    minionActivatableAbilities?: SmashUpActivatableAbility[];
    minionBeforeScoringPlayable?: boolean;

    // --- 作为战术打出 ---
    actionSubtype: ActionSubtype;
    actionAbilityTags?: AbilityTag[];
    actionOngoingTarget?: 'base' | 'minion';
    actionPlayConstraint?: PlayConstraint;
    actionActivatableAbilities?: SmashUpActivatableAbility[];
    /** action 面在正常打出时是否需要显式选择目标基地 */
    actionPlayNeedsBase?: boolean;
    /** action 面在正常打出时是否需要显式选择目标随从（并隐含需要目标基地） */
    actionPlayNeedsMinion?: boolean;
    /** action 面显式选择随从时，该目标随从的控制者约束 */
    actionPlayTargetMinionController?: PlayTargetMinionController;
    actionSpecialNeedsBase?: boolean;
    actionSpecialLimitGroup?: string;
    actionSpecialTiming?: SpecialTiming;
    /**
     * 非 special 的行动面是否也可在响应窗口中打出。
     */
    actionResponseWindowTiming?: SpecialTiming;
    /**
     * 当通过 actionResponseWindowTiming 在响应窗口中打出时，是否需要选择基地。
     */
    actionResponseWindowNeedsBase?: boolean;
}

/** 泰坦打出模式 */
export type TitanSummonMode =
    | 'explicit'
    | 'insteadOfRegularMinion'
    | 'insteadOfRegularAction'
    | 'insteadOfRegularMinionAndAction';
export type TitanPlayAsKind = 'minion' | 'action';

export interface CardOrTitanChoiceValue {
    cardUid?: string;
    titanUid?: string;
    defId: string;
    playKind?: TitanPlayAsKind;
    skip?: boolean;
}

/** 泰坦卡定义 */
export interface TitanCardDef {
    id: string;
    type: 'titan';
    name: string;
    /** @deprecated 历史英文名，已由 i18n 接管，待清理 */
    nameEn?: string;
    faction: FactionId;
    abilityTags?: AbilityTag[];
    /** 显式声明哪些能力会作为玩家可点击入口暴露在 UI 上。 */
    activatableAbilities?: SmashUpActivatableAbility[];
    /** @deprecated 使用 activatableAbilities 代替 */
    activatableAbilityKinds?: SmashUpActivationKind[];
    previewRef?: CardPreviewRef;
    summonMode: TitanSummonMode;
    /** 仅影响“作为哪种牌被打出/选择”的语义，不改变真实牌种 */
    playAsKinds?: TitanPlayAsKind[];
}

/** Special 技能触发时机 */
export type SpecialTiming = 'beforeScoring' | 'afterScoring' | 'triggered';

/** 行动卡定义 */
export interface ActionCardDef {
    id: string;
    type: 'action';
    subtype: ActionSubtype;
    /** 打出时进入场上（例如自行埋葬）；这类行动不属于规则中的标准行动。 */
    entersPlayOnPlay?: boolean;
    /** 牌面规定结算后此牌的去向，而非通常的弃牌堆。 */
    postPlayDestination?: 'other-player-hand' | 'deck-bottom' | 'shuffle-into-deck';
    name: string;
    /** @deprecated 历史英文名，已由 i18n 接管，待清理 */
    nameEn?: string;
    faction: FactionId;
    abilityTags?: AbilityTag[];
    count: number;
    previewRef?: CardPreviewRef;
    /** ongoing 行动卡的附着目标：'base'（默认）或 'minion'（附着到随从上） */
    ongoingTarget?: 'base' | 'minion';
    /** 持续行动卡的通用生命周期；由运行时按来源实例 UID 执行。 */
    lifecycle?: OngoingCardLifecycle;
    /** 附着行动离场时对仍在场的宿主执行，场内移动不触发。 */
    onAttachmentLeavePlay?: 'returnControlToOwner';
    /**
     * ongoing 行动卡的打出约束（数据驱动）。
     * @see PlayConstraint
     */
    playConstraint?: PlayConstraint;
    /** 正常打出时是否需要显式选择目标基地 */
    playNeedsBase?: boolean;
    /** 正常打出时是否需要显式选择目标随从（并隐含需要目标基地） */
    playNeedsMinion?: boolean;
    /** 正常打出时显式选择随从的控制者约束 */
    playTargetMinionController?: PlayTargetMinionController;
    /** 正常打出时不能选择的目标随从定义 ID。 */
    playTargetMinionExcludedDefIds?: string[];
    /** 目标随从上须已有由出牌玩家控制的行动。 */
    playTargetMinionRequiresOwnAction?: boolean;
    /** 特殊行动卡是否需要选择目标基地（Me First! 窗口中高亮可选基地） */
    specialNeedsBase?: boolean;
    /**
     * special 能力限制组：同组的 special 能力共享"每基地每回合一次"限制。
     * 仅对 subtype='special' 的行动卡有效。
     */
    specialLimitGroup?: string;
    /** 显式声明可手动发动的能力入口。 */
    activatableAbilities?: SmashUpActivatableAbility[];
    /**
     * special 技能的显式触发时机（仅对 subtype='special' 有效）：
     * - 'beforeScoring': 在 Me First! 窗口打出时立即执行
     * - 'afterScoring': 生成 ARMED 事件，延迟到基地计分后执行
     * - 'triggered': 不能进入通用计分响应窗口，只允许由特定 trigger / provider 驱动
     */
    specialTiming?: SpecialTiming;
    /**
     * 非 special 行动卡是否也可在响应窗口中打出。
     */
    responseWindowTiming?: SpecialTiming;
    /**
     * 当通过 responseWindowTiming 在响应窗口中打出时，是否需要选择基地。
     */
    responseWindowNeedsBase?: boolean;
    /**
     * 打出时的音效 key（可选）。
     * 如果指定，优先使用此音效；否则 fallback 到派系默认音效池。
     */
    soundKey?: string;
}

/** 卡牌定义联合类型 */
export type CardDef = MinionCardDef | ActionCardDef | FusionCardDef | TitanCardDef;

/** 基地限制规则（数据驱动） */
export interface BaseRestriction {
    /** 限制类型 */
    type: 'play_minion' | 'play_action';
    /** 条件（可选，不填表示无条件禁止） */
    condition?: {
        /** 随从力量上限（包含），力量 <= maxPower 的随从被禁止 */
        maxPower?: number;
        /**
         * 额外出牌力量上限：仅在使用额外出牌机会（minionsPlayed >= 1）时生效，
         * 力量 > extraPlayMinionPowerMax 的随从被禁止。
         * 用于母星（The Homeworld）、神秘花园（Secret Garden）等基地。
         */
        extraPlayMinionPowerMax?: number;
        /**
         * 每回合每位玩家在此基地打出随从的上限。
         * 用于北极基地（North Pole）：每回合只能打出一个随从到这。
         */
        minionPlayLimitPerTurn?: number;
        /** 禁止把与此基地已有仆从同名的随从打到此基地。 */
        sameNameAlreadyAtBase?: boolean;
    };
}

/** 基地卡定义 */
export interface BaseCardDef {
    id: string;
    name: string;
    /** @deprecated 历史英文名，已由 i18n 接管，待清理 */
    nameEn?: string;
    breakpoint: number;
    /** VP 奖励：[1st, 2nd, 3rd] */
    vpAwards: [number, number, number];
    /** 关联派系 */
    faction?: FactionId;
    podFactions?: FactionId[];
    previewRef?: CardPreviewRef;
    /** 基地限制规则（如禁止打出随从/行动） */
    restrictions?: BaseRestriction[];
    /** 基地持续力量加成：在此基地上的所有随从获得该值的力量修正 */
    minionPowerBonus?: number;
    /** 设置期间翻到此基地时，替换它并重洗基地牌库 */
    replaceOnSetup?: boolean;
    /** 显式允许多个泰坦共存（如未来 Kaiju Island） */
    allowMultipleTitans?: boolean;
    /** Munchkin 基地翻开时需要从公共怪物牌堆补到基地下方的怪物数量。 */
    monsterCount?: number;
}

/** 持续行动卡生命周期合同（数据驱动）。 */
export interface OngoingCardLifecycle {
    expires: {
        timing: 'onTurnStart' | 'onTurnEnd';
        actor: 'sourceController' | 'owner';
        effect: 'detach';
        destination?: 'discard' | 'hand';
        reason?: string;
        /** 可选的实例状态门槛，例如天赋激活后才在下回合到期。 */
        condition?: { talentUsed?: boolean };
    };
}

// ============================================================================
// 运行时卡牌实例
// ============================================================================

/** 卡牌实例（运行时唯一） */
export interface SmashUpCardZoneDestination {
    zone: 'discard';
    playerId: PlayerId;
}

export interface SmashUpCardProvenanceSnapshot {
    ownerId: PlayerId;
    defaultDestination: SmashUpCardZoneDestination;
    sourceControllerId?: PlayerId;
}

export interface SmashUpCardObjectRef {
    uid: string;
    defId: string;
    type?: CardType;
    provenance: SmashUpCardProvenanceSnapshot;
}

export interface CardInstance {
    uid: string;
    defId: string;
    type: CardType;
    owner: PlayerId;
    provenance?: SmashUpCardProvenanceSnapshot;
}

/** 被其他卡牌/机制暂存的卡牌（如踢拳兄弟、返时者停滞区）。 */
export interface StoredCardInstance extends CardInstance {
    storedByPlayerId: PlayerId;
    storedUnderUid?: string;
    storedUnderDefId?: string;
    counters?: number;
    /** 当前回合内移除了最后一个停滞指示物，用于返时者后续天赋/特殊能力判断。 */
    lastStasisCounterRemovedTurn?: number;
    reason: string;
}

/** 基地上的随从 */
export interface MinionOnBase {
    uid: string;
    defId: string;
    controller: PlayerId;
    owner: PlayerId;
    /** 印刷力量（冗余，避免频繁查表） */
    basePower: number;
    /** +1 力量指示物数量（独立可追踪实体，可放置/移除/转移，仅指示物派系使用） */
    powerCounters: number;
    /** 永久力量修正（非指示物的永久加力量，如密斯卡托尼克"最好不知道的事"） */
    powerModifier: number;
    /** 临时力量修正（回合结束自动清零，用于嚎叫/增强等"直到回合结束"效果） */
    tempPowerModifier: number;
    /** 本回合是否已使用天赋 */
    talentUsed: boolean;
    /** 本回合是否为刚打出的随从（回合结束清零） */
    playedThisTurn?: boolean;
    /** 本回合最近一次被移动到的基地；每回合开始时清除。 */
    movedToBaseThisTurn?: { turnNumber: number; baseIndex: number };
    /** 这个在场实例本回合是否实际消灭过随从；换回合或离场后清除。 */
    destroyedMinionThisTurn?: boolean;
    /** 附着的行动卡列表（带 owner 追踪） */
    attachedActions: AttachedActionOnMinion[];
    /** 额外元数据（用于 POD 等复杂状态追踪） */
    metadata?: Record<string, unknown>;
}

/** 随从上附着的行动卡 */
export interface AttachedActionOnMinion {
    uid: string;
    defId: string;
    ownerId: PlayerId;
    provenance?: SmashUpCardProvenanceSnapshot;
    /** 本回合是否已使用天赋（ongoing+talent 行动卡，每回合一次） */
    talentUsed?: boolean;
    metadata?: Record<string, unknown>;
}

/** 基地上附着的持续行动卡 */
export interface OngoingActionOnBase {
    uid: string;
    defId: string;
    ownerId: PlayerId;
    provenance?: SmashUpCardProvenanceSnapshot;
    /** 本回合是否已使用天赋（ongoing 行动卡天赋，每回合一次） */
    talentUsed?: boolean;
    /** 额外元数据（如 block_the_path 存储被限制的派系） */
    metadata?: Record<string, unknown>;
}

/** 埋葬在基地旁的面朝下卡牌（在场上但不可用） */
export interface BuriedCardOnBase {
    uid: string;
    /** 真正的卡牌 defId（对非控制者应隐藏） */
    defId: string;
    /** 真正所有者（用于基地离场时弃置到正确弃牌堆） */
    trueOwnerId: PlayerId;
    /** 控制者：埋葬该卡的玩家 */
    controllerId: PlayerId;
    /** 来源：用于规则/日志调试 */
    buriedFrom: 'hand' | 'discard' | 'play' | 'deck';
}

/** Munchkin 公共怪物在基地下方的运行时实例。 */
export interface MonsterOnBase {
    uid: string;
    defId: string;
    /** 被玩家临时/永久控制后，力量会算入该玩家；未受控时增加基地临界点。 */
    controllerId?: PlayerId;
    metadata?: Record<string, unknown>;
}

/** 场上的基地 */
export interface BaseInPlay {
    /** 运行时基地实例身份；槽位编号只表示当前位置，不表示长期身份。 */
    instanceId?: string;
    defId: string;
    /** 各玩家本回合首次打到此基地的行动序号；随基地实例离场。 */
    firstActionPlayedHere?: Record<PlayerId, { turnNumber: number; actionOrdinal: number }>;
    minions: MinionOnBase[];
    /** 持续行动卡列表 */
    ongoingActions: OngoingActionOnBase[];
    /** Munchkin 公共怪物，UI 显示在基地下方，不属于普通随从/行动卡区域。 */
    monsters?: MonsterOnBase[];
    /** 埋葬卡列表（面朝下） */
    buriedCards?: BuriedCardOnBase[];
    /** 额外元数据（用于临时基地级状态，如“我们上，你们下”） */
    metadata?: Record<string, unknown>;
}

export type TitanLocation =
    | { zone: 'setaside' }
    | { zone: 'base'; baseIndex: number; enteredAt: number };

export interface TitanState {
    uid: string;
    defId: string;
    faction: FactionId;
    ownerId: PlayerId;
    controllerId: PlayerId;
    powerCounters: number;
    talentUsed: boolean;
    location: TitanLocation;
    metadata?: Record<string, unknown>;
}

// ============================================================================
// 玩家状态
// ============================================================================

export interface PlayerState {
    id: PlayerId;
    vp: number;
    hand: CardInstance[];
    /** 牌库（索引 0 为顶部） */
    deck: CardInstance[];
    discard: CardInstance[];
    /** 被特定来源暂存、仍可由规则重新打出的卡牌。 */
    storedCards?: StoredCardInstance[];
    /** 本回合最后一个返时者停滞指示物被移除的回合号，即使那张牌随后离开停滞区也保留。 */
    backtimersLastStasisCounterRemovedTurn?: number;
    /** 移出游戏（放入盒中）的卡牌 */
    removedFromGame?: CardInstance[];
    /** 本回合已打出随从数 */
    minionsPlayed: number;
    /** 本回合可打出随从额度（默认 1） */
    minionLimit: number;
    /** 本回合已打出行动数 */
    actionsPlayed: number;
    /** 本回合已打出的行动牌张数（包含额外行动；不包含作为行动额度打出的随从） */
    actionCardsPlayedThisTurn?: number;
    /** 本回合按实体卡 uid 记录的行动打出次数；与行动事件在同一归约中更新。 */
    actionCardPlayCountsThisTurn?: Record<string, number>;
    /** 当前回合该玩家首次打出的标准行动及其事件身份。 */
    firstStandardActionThisTurn?: { turnNumber: number; cardUid: string; timestamp: number; actionOrdinal: number };
    /** 本回合可打出行动额度（默认 1） */
    actionLimit: number;
    /** 多类型通用额外牌额度；每消费一次，随从或行动的另一侧可用额度同步扣减。 */
    flexibleExtraCardQuotas?: Array<{
        remaining: number;
        excludedCardDefIds?: string[];
    }>;
    /** 本回合作为“额外牌”打出的牌总数（Eliza 等效果使用） */
    extraCardsPlayedThisTurn?: number;
    /** 起手无随从时“可”重抽一次；用于防止重复重抽 */
    startingHandMulliganUsed?: boolean;
    /** 本回合每个基地已打出随从数（baseIndex → count），用于北极基地等限制 */
    minionsPlayedPerBase?: Record<number, number>;
    /** 本回合已使用的弃牌堆出牌能力 sourceId 集合（用于每回合限制） */
    usedDiscardPlayAbilities?: string[];
    /** 基地限定额外随从额度（baseIndex → 额外额度），只能打到指定基地 */
    baseLimitedMinionQuota?: Record<number, number>;
    /** 基地限定且带力量上限的额外随从额度集合（baseIndex → 每个元素代表 1 次受限额度） */
    baseLimitedMinionPowerCaps?: Record<number, number[]>;
    /** 基地限定额外随从额度的逐次限制（baseIndex → 每个元素代表 1 次受限额度） */
    baseLimitedMinionQuotaRestrictions?: Record<number, Array<{
        powerMax?: number;
        excludedDefIds?: string[];
    }>>;
    /** 基地限定额度是否要求同名（baseIndex → true），与 baseLimitedMinionQuota 配合 */
    baseLimitedSameNameRequired?: Record<number, boolean>;
    /** 基地限定额度的同名 defId（baseIndex → defId），与 baseLimitedSameNameRequired 配合 */
    baseLimitedSameNameDefId?: Record<number, string>;
    /**
     * 当前出牌阶段暂存的“只能打出指定这张随从”的额外随从机会。
     *
     * 这类机会不能并入普通 minionLimit / baseLimitedMinionQuota，否则玩家可以用它打任意随从。
     */
    specificExtraMinionPlays?: Array<{
        cardUid: string;
        reason: string;
        restrictToBase?: number;
        powerMax?: number;
        sameNameOnly?: boolean;
        sameNameDefId?: string;
    }>;
    /** 当前出牌阶段暂存的“只能打出指定这张行动”的额外行动机会。 */
    specificExtraActionPlays?: Array<{
        cardUid: string;
        reason: string;
        restrictToBase?: number;
        restrictToMinionUid?: string;
        restrictToCardDefId?: string;
        destroyAttachedActionAtTurnEnd?: boolean;
    }>;
    /** 额外出牌的力量上限（如家园给的额外出牌只能打力量≤2的随从），回合结束清零 */
    extraMinionPowerMax?: number;
    /** 带力量上限的全局额外随从额度集合（每个元素代表 1 次受限额度），回合结束清零 */
    extraMinionPowerCaps?: number[];
    /** 同名额外随从约束：剩余额度数 */
    sameNameMinionRemaining?: number;
    /** 同名额外随从约束：已锁定的 defId（null = 尚未锁定，string = 已锁定） */
    sameNameMinionDefId?: string | null;
    /** 待消费的随从打出后效果队列（如 crack_of_dusk/its_alive 的打出后+1指示物） */
    pendingMinionPlayEffects?: Array<{ effect: 'addPowerCounter' | 'addTempPower' | 'grantExtraActionForPlayedMinion'; amount: number; reason?: string }>;
    /** 本回合已消耗的“额外第二次 talent”次数（如 Great Wolf Spirit） */
    extraTalentUsesConsumed?: number;
    /** 选择的派系 */
    factions: [FactionId, FactionId];
}

// ============================================================================
// 核心游戏状态
// ============================================================================

/** 常量 */
export const HAND_LIMIT = 10;
export const STARTING_HAND_SIZE = 5;
export const DRAW_PER_TURN = 2;
export const VP_TO_WIN = 15;
export const TEAM_VP_TO_WIN_2V2 = 25;
/** 疯狂牌库初始数量 */
export const MADNESS_DECK_SIZE = 30;
/** 疯狂卡 defId */
export const MADNESS_CARD_DEF_ID = 'special_madness';
/** 疯狂卡 faction */
export const MADNESS_FACTION = SMASHUP_FACTION_IDS.MADNESS;
/** 克苏鲁扩展派系（使用疯狂牌库的派系） */
export const CTHULHU_EXPANSION_FACTIONS = [
    SMASHUP_FACTION_IDS.MINIONS_OF_CTHULHU,
    SMASHUP_FACTION_IDS.ELDER_THINGS,
    SMASHUP_FACTION_IDS.INNSMOUTH,
    SMASHUP_FACTION_IDS.MISKATONIC_UNIVERSITY,
] as const;

/** 计分后触发的 special 延迟记录（Me First! 窗口打出，afterScoring 时兑现） */
export interface PendingAfterScoringSpecial {
    sourceDefId: string;
    playerId: PlayerId;
    baseIndex: number;
    /** 卡牌 UID（用于后续执行时的上下文） */
    cardUid: string;
    // 随从快照（可选）：用于计分后随从已离场的场景（如 giant_ant_we_are_the_champions）
    minionSnapshots?: Array<{
        uid: string;
        defId: string;
        baseIndex: number;
        counterAmount: number;
    }>;
    /** 能力在计分前保存的后续选择上下文。 */
    metadata?: Record<string, unknown>;
}

/**
 * 计分后需要等基地清场/替换完成后再执行的动作。
 * 典型场景：效果目标是“替换后的基地”而不是已计分的旧基地。
 */
export type PendingPostScoringAction =
    | {
        kind: 'playMinionOnReplacementBase';
        playerId: PlayerId;
        cardUid: string;
        defId: string;
        ownerId?: PlayerId;
        /** 默认从牌库打出；少数计分后效果会从手牌预约到替换基地。 */
        fromZone?: 'deck' | 'hand';
        /** 允许来源已被同一计分 frame 预约移出，最终落地时跳过当前位置检查。 */
        allowImplicitSource?: boolean;
        baseIndex: number;
        targetBaseDefId: string;
        power: number;
    }
    | {
        kind: 'moveMinionToReplacementBase';
        minionUid: string;
        minionDefId: string;
        fromBaseIndex: number;
        toBaseIndex: number;
        targetBaseDefId: string;
        reason: string;
        sourcePlayerId?: PlayerId;
        sourceDefId?: string;
        sourceControllerId?: PlayerId;
        sourceBaseIndex?: number;
        sourceKind?: 'action' | 'nonAction';
    }
    | {
        kind: 'playTitanOnReplacementBase';
        titanUid: string;
        defId: string;
        ownerId: PlayerId;
        controllerId: PlayerId;
        baseIndex: number;
        targetBaseDefId: string;
        reason: string;
    };

// ============================================================================
// Trigger queue (Wiki reaction ordering / witness / LKI)
// ============================================================================

export type WitnessRequirement = 'inPlayAtTriggerTime' | 'inPlayAtResolveTime';

export interface MinionLkiSnapshot {
    uid: string;
    defId: string;
    owner: PlayerId;
    controller: PlayerId;
    baseIndex: number;
    basePower: number;
    powerCounters: number;
    powerModifier: number;
    tempPowerModifier: number;
    attachedActionDefIds?: string[];
    attachedActions?: Array<{
        uid: string;
        defId: string;
        ownerId: PlayerId;
        metadata?: Record<string, unknown>;
    }>;
    metadata?: Record<string, unknown>;
}

export interface BaseLkiSnapshot {
    baseIndex: number;
    defId: string;
}

export type SmashUpReactionResourceRef =
    | { kind: 'minion'; uid: string }
    | { kind: 'base'; index: number }
    | { kind: 'cardInstance'; uid: string }
    | { kind: 'sourceInstance'; uid: string }
    | { kind: 'titan'; uid: string }
    | { kind: 'playerHand'; playerId: PlayerId }
    | { kind: 'playerDeck'; playerId: PlayerId }
    | { kind: 'playerDiscard'; playerId: PlayerId }
    | { kind: 'playerRemoved'; playerId: PlayerId }
    | { kind: 'playerPlayLimit'; playerId: PlayerId }
    | { kind: 'playerVp'; playerId: PlayerId }
    | { kind: 'playerControl'; playerId: PlayerId }
    | { kind: 'turnFlag'; key: string; playerId?: PlayerId }
    | { kind: 'baseDeck' }
    | { kind: 'madnessDeck' }
    | { kind: 'monsterDeck' }
    | { kind: 'scoring'; baseIndex?: number }
    | { kind: 'targetAvailability'; baseIndex?: number }
    | { kind: 'global'; key: string };

export interface SmashUpReactionResourceFootprint {
    reads: SmashUpReactionResourceRef[];
    writes: SmashUpReactionResourceRef[];
    opensInteraction?: boolean;
    fallbackReason?: string;
    /** 独立持续行动同时进入同一弃牌区时，写入顺序不影响结果。 */
    commutativeOperation?: 'ongoing_detach_discard';
}

/**
 * 历史命名兼容：旧调用方把显式 reaction 资源合同称为 TriggerEffectContract。
 * 语义上等同于显式的 reaction resource footprint。
 */
export type TriggerEffectContract = SmashUpReactionResourceFootprint;

export interface TriggerInstance {
    /** 引起本次触发的行动实例，用于跨触发和交互追踪同一结算。 */
    actionEffectOrigin?: import('./actionEffectProvenance').ActionEffectOrigin;
    /** stable id for interaction selection */
    id: string;
    timing: import('./ongoingEffects').TitanAwareTriggerTiming;
    /** queued trigger 回放时用于恢复 ctx.playerId 的语义来源 */
    playerContext?: 'eventPlayer' | 'sourceController' | 'sourceHostController';
    /** defId of the triggering source (minion/action/base) */
    sourceDefId: string;
    /** concrete source card uid when the trigger comes from an in-play card instance */
    sourceCardUid?: string;
    /** who controls the source at trigger time (best-effort) */
    sourceControllerId?: PlayerId;
    /** true owner of the source at trigger time when it differs from controller */
    sourceOwnerPlayerId?: PlayerId;
    /** base index where source is located at trigger time (best-effort) */
    sourceBaseIndex?: number;

    /** Wiki ordering */
    mandatory: boolean;
    resolutionClass: 'mandatory' | 'optional';
    /** 同一张牌/同一时点产生的反应 frame */
    frameId?: string;
    /** 触发源事件快照 id */
    sourceEventId?: string;
    /** who decides / is credited */
    ownerPlayerId: PlayerId;
    /** 原始触发事件关联玩家；queued trigger 执行时用于恢复 ctx.playerId 语义 */
    eventPlayerId?: PlayerId;
    witnessRequirement: WitnessRequirement;
    witnessed: boolean;

    /** minimal context */
    /** “一个或更多”触发对同一明确消灭批次只产生一次。 */
    destroyBatchCardinality?: 'oncePerBatch';
    /** 消灭事实所属批次，用于在延迟响应中识别同一次效果。 */
    destroyBatch?: { id: string; memberUids: string[] };
    baseIndex?: number;
    moveFromBaseIndex?: number;
    moveToBaseIndex?: number;
    simultaneousMoveBatchMinionUids?: string[];
    duel?: ActiveDuel;
    duelSourceId?: string;
    duelOutcome?: DuelOutcomeKind;
    duelChallenger?: MinionOnBase;
    duelChallenged?: MinionOnBase;
    duelWinner?: MinionOnBase;
    duelLoser?: MinionOnBase;
    duelTie?: boolean;
    triggerMinionUid?: string;
    triggerMinionDefId?: string;
    triggerMinionPower?: number;
    /** Munchkin 怪物被击败时的公开快照，用于 onMonsterDestroyed 触发回放。 */
    destroyedMonsterUid?: string;
    destroyedMonsterDefId?: string;
    destroyedMonsterPower?: number;
    /** onMinionPlayed 时：本次随从是否从牌库打出 */
    triggerMinionFromDeck?: boolean;
    triggerCardUid?: string;
    triggerCardDefId?: string;
    triggerCardOwnerId?: PlayerId;
    triggerCardKind?: 'ongoing' | 'attached_action';
    transferredCardUid?: string;
    transferredCardDefId?: string;
    transferredCardOwnerId?: PlayerId;
    transferredFromPlayerId?: PlayerId;
    transferredToPlayerId?: PlayerId;
    discardedCards?: Array<{ uid: string; defId: string; ownerId: PlayerId }>;
    discardedFromZone?: 'hand' | 'deck';
    /** destroyer (for onMinionDestroyed "after you destroy" checks) */
    destroyerId?: PlayerId;
    /** 被影响/被消灭随从的控制者等事件控制者上下文 */
    controllerId?: PlayerId;
    reason?: string;
    affectType?: import('./ongoingEffects').AffectType;
    counterChangeKind?: 'added' | 'removed';
    counterDelta?: number;
    affectEvent?: SmashUpEvent;
    affectBatchTargets?: Array<{ minionUid: string; baseIndex: number; controllerId: PlayerId }>;
    rankings?: { playerId: PlayerId; power: number; vp: number }[];
    triggerBaseControllersAtTrigger?: PlayerId[];
    actionTargetBaseIndex?: number;
    actionTargetType?: 'base' | 'minion';
    actionTargetMinionUid?: string;
    actionDestinationOverride?: 'hand' | 'deckBottom';
    actionPlayOrdinal?: number;
    /** Backtimers stasis counter change context. */
    storedCardUid?: string;
    stasisCounterDelta?: number;
    buriedCardUid?: string;
    buriedCardDefId?: string;
    buriedCardControllerId?: PlayerId;
    buriedFrom?: 'hand' | 'discard' | 'play' | 'deck';
    inspectionCards?: Array<{ uid: string; defId: string }>;
    inspectionZone?: 'deck' | 'hand';
    inspectionTargetPlayerIds?: PlayerId[];
    inspectionCausePlayerId?: PlayerId;
    /**
     * Explicit, auditable fallback used only when runtime artifact probing cannot
     * derive a concrete resource footprint. Normal ordering must come from
     * emitted events / structured interactions instead of this field.
     */
    fallbackFootprint?: SmashUpReactionResourceFootprint & { fallbackReason: string };
    derivedFootprint?: SmashUpReactionResourceFootprint;

    /** LKI snapshots captured at queue time */
    lkiMinion?: MinionLkiSnapshot;
    lkiBase?: BaseLkiSnapshot;
}

export type SmashUpReactionPhase = 'mandatory' | 'optional';

export type SmashUpReactionFrameKind =
    | 'generic'
    | 'turn-start'
    | 'turn-end'
    | 'score-before'
    | 'score-when'
    | 'score-after';

export interface SmashUpReactionSession {
    frameId: string;
    frameKind: SmashUpReactionFrameKind;
    phase: SmashUpReactionPhase;
    activePlayerId: PlayerId;
    currentPlayerId: PlayerId;
    consecutivePasses: number;
    passedPlayerIds?: PlayerId[];
    sourceBaseIndex?: number;
    responseWindowType?: 'meFirst' | 'afterScoring';
    consumedSpecialCardUids?: string[];
    consumedTriggerIds?: string[];
}

export type DuelOutcomeKind =
    | 'destroy_loser'
    | 'return_loser_to_source'
    | 'vp_to_winner'
    | 'draw2_to_winner'
    | 'high_noon'
    | 'run_em_off';

export interface ActiveDuel {
    id: string;
    baseIndex: number;
    sourceId: string;
    sourcePlayerId: PlayerId;
    challengerPlayerId: PlayerId;
    challengerMinionUid: string;
    challengedPlayerId: PlayerId;
    challengedMinionUid: string;
    outcome: DuelOutcomeKind;
    destroyReason?: string;
}

export interface PendingMunchkinTreasureReward {
    baseIndex: number;
    baseDefId: string;
    baseInstanceId?: string;
    treasureCards: Array<{ uid: string; defId: string; type: 'minion' | 'action' }>;
    eligiblePlayerIds: PlayerId[];
    nextRecipientIndex: number;
    reason: string;
}

export interface SmashUpCore {
    /** 亮出后暂离牌库、等待本次出牌结算完成再洗回的牌。 */
    heldDeckReveals?: Array<{ id: string; playerId: PlayerId; cards: CardInstance[]; playedCardUid?: string; afterPlayedContinuation?: GameEvent }>;
    /** 已离开来源牌区、尚未完成最终去向的行动牌。 */
    resolvingActions?: Array<{ card: CardInstance; playerId: PlayerId; instanceId: string; parentInstanceId?: string; finalDestination?: 'deckBottom' | 'shuffleDeck' | 'treasureBottom' | 'treasureShuffle'; destinationPlayerId?: PlayerId }>;
    /** 已实际额外打出的借用牌，在借用者回合结束时归还。 */
    borrowedActions?: Array<{ cardUid: string; defId: string; borrowerId: PlayerId; ownerId: PlayerId; turnNumber: number; reason: string }>;
    players: Record<PlayerId, PlayerState>;
    /** 固定座位顺序（不随先手/轮转变化），用于 2v2 队伍推导。 */
    seatOrder?: PlayerId[];
    /** 玩家回合顺序 */
    turnOrder: PlayerId[];
    /** 当前玩家索引 */
    currentPlayerIndex: number;
    /** 对局规则模式 */
    teamMode?: SmashUpTeamMode;
    /** 房间预设：选种族模式 */
    factionSelectionMode?: SmashUpFactionSelectionMode;
    /** 房间预设：每位玩家候选池规模（个人随机池/后续选秀池使用） */
    factionCandidatePoolSize?: number;
    /** 房间预设：Ban Pick 阶段策略 */
    banPolicy?: SmashUpBanPolicy;
    /** 房间预设：先选玩家与先玩玩家关系 */
    firstPlayerPolicy?: SmashUpFirstPlayerPolicy;
    /** 房间预设：选完派系后构建基地池的策略 */
    basePoolPolicy?: SmashUpBasePoolPolicy;
    /** 场上基地 */
    bases: BaseInPlay[];
    /** 全局泰坦状态（牌库旁 / 在场） */
    titans?: TitanState[];
    /** 房间创建时启用的扩展集合 */
    enabledExpansions?: string[];
    /** 房间创建时圈定的本局参与派系身份（POD/普通版共用同一身份） */
    includedFactionIds?: string[];
    /** 是否允许查看牌库剩余牌详情 */
    deckQueryEnabled?: boolean;
    /** 本局胜利所需 VP。默认 15；20 分模式覆盖为 20；2v2 默认由团队模式使用 25。 */
    victoryTarget?: number;
    /** 基地牌库（defId 列表） */
    baseDeck: string[];
    /** 基地弃牌堆（defId 列表）。当基地牌库用尽时，会将弃牌堆洗回牌库继续补充。 */
    baseDiscard: string[];
    /** 回合数 */
    turnNumber: number;
    /** 最近一次通过 SYS_PHASE_CHANGED 同步到 core 的阶段。 */
    turnPhase?: string;
    /** UID 自增计数器 */
    nextUid: number;
    /** 运行时基地实例 id 自增计数器。 */
    nextBaseInstanceId?: number;
    /** 游戏结果 */
    gameResult?: GameOverResult;

    // === 新增字段 ===
    /** 派系选择阶段状态（选择完成后置为 undefined） */
    factionSelection?: FactionSelectionState;
    /** 疯狂牌库（克苏鲁扩展，defId 列表） */
    madnessDeck?: string[];
    /** Munchkin 公共怪物牌库（defId 列表，索引 0 为牌库顶）。 */
    monsterDeck?: string[];
    /** Munchkin 公共怪物弃牌堆（defId 列表）。 */
    monsterDiscard?: string[];
    /** Munchkin 公共宝藏牌库（defId 列表，索引 0 为牌库顶）。 */
    treasureDeck?: string[];
    /** Munchkin 公共宝藏弃牌堆（defId 列表）。 */
    treasureDiscard?: string[];
    /** 计分后已翻开、等待玩家按奖励顺序分配的 Munchkin 宝藏。 */
    pendingMunchkinTreasureReward?: PendingMunchkinTreasureReward;
    cardsPlayedThisTurn?: number;
    /** 本回合每位玩家从手牌弃牌的数量。TURN_STARTED 时清空。 */
    cardsDiscardedFromHandThisTurn?: Record<PlayerId, number>;
    powerCountersPlacedOnMinionsThisTurn?: number;
    /** 本回合被消灭的随从记录（用于 cthulhu_furthering_the_cause 等能力判定，并阻止过期移动把它们从弃牌堆拉回场上） */
    turnDestroyedMinions?: { uid: string; defId: string; baseIndex: number; owner: string; controller?: string }[];
    /** 本回合曾“消灭过随从”的玩家列表（用于 Nightstalker POD 等判定）。TURN_STARTED 时清空。 */
    destroyedMinionByPlayersThisTurn?: PlayerId[];
    /**
     * 本回合各基地上“玩家力量减少”的记录（baseIndex → playerIds[]）。
     * 主要用于 Stakeout POD 的判定。TURN_STARTED 时清空。
     */
    basePowerDecreasedPlayersThisTurn?: Record<number, PlayerId[]>;
    /**
     * Stakeout POD 的临时限制：其他玩家不能在指定基地打出力量≥3的随从，直到 ownerId 的下回合开始。
     */
    stakeoutPodBlocks?: Array<{ baseIndex: number; ownerId: PlayerId; expiresOnTurnNumber: number }>;
    /**
     * 持续到未来某个 TURN_STARTED 才回退的永久力量修正。
     * 例如 The Count POD 天赋的“直到你的下回合开始时 -1 力量”。
     */
    timedPowerModifiers?: Array<{
        minionUid: string;
        amount: number;
        expiresOnTurnNumber: number;
        expiresOnPlayerId?: PlayerId;
        expiresAtTurnEnd?: boolean;
        reason: string;
    }>;
    /**
     * 本回合暂时失去持续能力的泰坦 UID 列表。
     * 用于 Mergacon 这类“移动后直到回合结束失去 ongoing”效果。
     */
    titanOngoingSuppressedUntilTurnEnd?: string[];
    /**
     * 彩虹鸟本轮“首次低战力随从进场”触发记录。
     * key = titanUid, value = 触发时的 turnNumber。
     */
    rainborocTriggeredTurnByTitan?: Record<string, number>;
    /**
     * 硕大圆石本轮“随从移离后触发”记录。
     * key = titanUid, value = 触发时的 turnNumber。
     */
    veryLargeBoulderTriggeredTurnByTitan?: Record<string, number>;
    /**
     * 三号空间站本轮“首次查看/展示/检索牌库”触发记录。
     * key = titanUid, value = 触发时的 turnNumber。
     */
    moonZeroThreeTriggeredTurnByTitan?: Record<string, number>;
    /**
     * 泰坦最近一次移动发生的 turnNumber。
     * 用于“若此泰坦本回合未移动过”类判定。
     */
    titanMovedTurnByTitanUid?: Record<string, number>;
    // （保留扩展字段位于此处）
    /** 被沉睡印记标记的玩家（下回合不能打行动卡） */
    sleepMarkedPlayers?: PlayerId[];
    /**
     * 持续到施加者下个回合开始的玩家限制（如睡眠印记 POD）
     *
     * - play_action: 目标玩家在效果持续期间不能打出战术/行动卡
     * - move_minion: 目标玩家在效果持续期间不能移动随从
     */
    playerRestrictionsUntilTurnStart?: PlayerTurnRestriction[];
    /** 本回合每位玩家移动随从到各基地的次数（用于牧场等"首次移动"触发） */
    minionsMovedToBaseThisTurn?: Record<string, Record<number, number>>;
    /** 本回合每个基地被移动到/离开的随从总次数（Category 5 等按基地累计移动数计算） */
    minionMoveEventsByBaseThisTurn?: Record<number, number>;
    /** 本回合各玩家发起的随从移动总次数（用于 Category 5 的进场条件） */
    minionMovesThisTurnByPlayer?: Record<PlayerId, number>;
    /**
     * 本回合禁止某玩家再次打出的行动 defId。
     *
     * 用于蜘蛛阿南西：“你本回合不能再打出该行动的任意复制”。
     * 生命周期：任意 TURN_STARTED 时清空，因为规则限定为当前玩家回合。
     */
    blockedActionDefIdsThisTurn?: Record<PlayerId, string[]>;
    /**
     * 本回合各玩家是否曾把对手随从移动到各基地（你们已经完蛋 POD）
     * key1 = baseIndex, key2 = playerId, value = true
     *
     * 生命周期：在 TURN_STARTED 时清空
     */
    movedToBasesThisTurn?: Record<number, Record<PlayerId, boolean>>;
    /** 海盗 POD：私掠者每回合一次触发追踪（minionUid 列表） */
    buccaneerPodUsedUids?: string[];
    /** 临时临界点修正（回合结束自动清零，旧存档兼容：baseIndex → delta） */
    tempBreakpointModifiers?: Record<number, number>;
    /** 临时临界点修正（运行时基地实例 id → delta） */
    tempBreakpointModifiersByBaseId?: Record<string, number>;
    /** 临时玩家-基地总力量修正（回合开始自动清零，旧存档兼容：baseIndex → playerId → delta） */
    opposingMinionPowerUntilTurnStart?: Array<{
        baseId: string; playerId: PlayerId; amount: number; reason: string;
    }>;
    tempBasePowerModifiers?: Record<number, Record<PlayerId, number>>;
    /** 临时玩家-基地总力量修正（运行时基地实例 id → playerId → delta） */
    tempBasePowerModifiersByBaseId?: Record<string, Record<PlayerId, number>>;
    /** 怨灵捕手总部：计分冠军在其下个回合待领取的一次“额外行动或额外随从”选择。 */
    wraithrustlersHqPendingBonus?: Record<PlayerId, boolean>;
    /**
     * 本回合各限制组在各基地的 special 能力使用记录
     * key = limitGroup（如 'ninja_special'），value = 已使用的 baseIndex 列表
     * 用于"每个基地每回合只能使用一次 X 能力"类规则
     */
    specialLimitUsed?: Record<string, number[]>;
    /** 巨石阵：本回合已使用双才能的随从 UID（每回合只有一个随从可用才能两次） */
    standingStonesDoubleTalentMinionUid?: string;
    /** 巨狼之灵：本回合已使用过额外一次天赋的同基地卡牌 UID */
    greatWolfSpiritDoubleTalentCardUids?: string[];
    /** 计分后触发的 special 延迟记录（回合开始自动清空） */
    pendingAfterScoringSpecials?: PendingAfterScoringSpecial[];
    /** 仪式场所把计分基地上的随从放回牌库后，仍可由大副触发恢复移动的随从 UID。 */
    afterScoringRitualSiteDeckedMinionUids?: string[];
    /**
     * 进入 scoreBases 阶段时锁定的 eligible 基地索引列表。
     * 规则：一旦基地在进入计分阶段时达到 breakpoint，即使 Me First! 响应窗口中
     * 力量被降低到 breakpoint 以下，该基地仍然必定计分。
     * @see https://smashup.fandom.com/wiki/Rules — Phase 3 Step 4
     */
    scoringEligibleBaseIndices?: number[];
    /**
     * 本次计分阶段中已触发过 beforeScoring 的基地索引列表。
     * 用于防止交互解决后重新进入 scoreBase 时重复触发 beforeScoring。
     * 在 scoreBases 阶段结束时清空。
     */
    beforeScoringTriggeredBases?: number[];
    /**
     * 本次计分阶段中已触发过 whenScoring 的基地索引列表。
     * 用于防止交互解决后重新进入 scoreBase 时重复触发 whenScoring。
     * 在 scoreBases 阶段结束时清空。
     */
    whenScoringTriggeredBases?: number[];
    /**
     * 本次计分阶段中已触发过 afterScoring 的基地索引列表。
     * 用于防止交互解决后重新进入 scoreBase 时重复触发 afterScoring。
     * 在 scoreBases 阶段结束时清空。
     */
    afterScoringTriggeredBases?: number[];

    /**
     * 临时基地能力压制（直到压制者的下个回合开始）
     *
     * 用于实现类似“渗透 POD 天赋”这种“即使牌已离场，压制仍持续到下回合开始”的规则。
     */
    suppressedBasesUntilTurnStart?: Array<{ baseIndex: number; suppressorPlayerId: PlayerId }>;
    /** 临时卡牌能力压制（直到压制者的下个回合开始） */
    suppressedCardsUntilTurnStart?: Array<{
        cardUid: string;
        baseIndex: number;
        suppressorPlayerId: PlayerId;
        cardType: 'minion' | 'ongoing' | 'attached' | 'titan';
    }>;
    /** 本回合失去能力的卡牌/随从 UID 列表；任意 TURN_STARTED 时清空。 */
    suppressedCardUidsUntilTurnEnd?: string[];

    /**
     * 本回合已触发过“每回合一次”的持续行动卡 UID 列表。
     *
     * 用于实现类似 Altar to Cthulhu POD 等“每回合一次触发”的效果。
     * 生命周期：在 TURN_STARTED 时清空。
     */
    turnUsedOngoingUids?: string[];
    /**
     * 本回合已使用过的主动基地能力。
     *
     * 用于实现“During your turn, once each turn”类基地能力。
     * 生命周期：在对应玩家的 TURN_STARTED 时清空该玩家记录。
     */
    usedBaseAbilitiesThisTurn?: Array<{
        playerId: PlayerId;
        baseIndex: number;
        baseDefId: string;
    }>;
    /** 等待插入的额外回合队列。 */
    pendingExtraTurns?: Array<{
        playerId: PlayerId;
        returnToPlayerIndex: number;
        reason: string;
    }>;
    /** 当前正在执行的额外回合；该回合结束后回到 returnToPlayerIndex。 */
    activeExtraTurn?: {
        playerId: PlayerId;
        returnToPlayerIndex: number;
        reason: string;
    };

    /** 全局触发队列：用于按 Wiki 规则统一“同时触发”的反应排序与 witness/LKI */
    triggerQueue?: TriggerInstance[];
    /** 当前进行中的决斗。用于官方 Oops duel 流程期间的全局门控与 UI 展示。 */
    activeDuel?: ActiveDuel;
}

export interface FactionSelectionState {
    /** 当前选种族模式；缺省按 snakeDraft 兼容旧存档 */
    mode?: SmashUpFactionSelectionMode;
    /** 每位玩家最终需要选择的派系数；当前正式规则默认 2 */
    factionsPerPlayer?: number;
    /** 个人随机池/后续候选池规模 */
    candidatePoolSize?: number;
    /** Ban Pick 阶段策略 */
    banPolicy?: SmashUpBanPolicy;
    /** 房主原始请求的 Ban Pick 策略；当容量不足降级时用于审计 */
    requestedBanPolicy?: SmashUpBanPolicy;
    /** Ban Pick 被降级/禁用时展示给玩家的 i18n 原因 key */
    banPolicyDowngradeReason?: string;
    /** 当前赛前状态机阶段 */
    phase?: SmashUpFactionSelectionPhase;
    /** 当前 Ban 阶段；仅 phase 为 banPreDraft/banAfterFirstRound 时使用 */
    banStage?: SmashUpBanStage;
    /** 已完成的 Ban 阶段 */
    completedBanStages?: SmashUpBanStage[];
    /** 每个 Ban 阶段中，各玩家已经 Ban 的派系 */
    banSelections?: Partial<Record<SmashUpBanStage, Record<PlayerId, string[]>>>;
    /** 已被 Ban 的派系 */
    bannedFactions?: string[];
    /** 直线/蛇形选秀的共享草案池 */
    sharedCandidatePool?: string[];
    /** 每位玩家可见候选池；individualPools 模式会使用 */
    playerCandidatePools?: Record<PlayerId, string[]>;
    /** 已确认 ready 的玩家；individualPools 模式会使用 */
    readyPlayers?: PlayerId[];
    /** 已锁定候选池/选择的玩家；后续 Redraw/Ready 流程使用 */
    lockedPlayers?: PlayerId[];
    /** 选种族起点与正式游戏先玩关系 */
    firstPlayerPolicy?: SmashUpFirstPlayerPolicy;
    /** 选种族阶段使用的轮转顺序 */
    draftTurnOrder?: PlayerId[];
    /** 选完种族后正式游戏使用的轮转顺序 */
    playTurnOrder?: PlayerId[];
    /** 选完派系后使用的基地池策略 */
    basePoolPolicy?: SmashUpBasePoolPolicy;
    /** 已被选择的派系 */
    takenFactions: string[];
    /** 每位玩家已选的派系 */
    playerSelections: Record<PlayerId, string[]>;
    /** 选择完成的玩家 */
    completedPlayers: PlayerId[];
}

export type PlayerTurnRestrictionType = 'play_action' | 'play_minion' | 'move_minion';

export interface PlayerTurnRestriction {
    targetPlayerId: PlayerId;
    sourcePlayerId: PlayerId;
    sourceDefId?: string;
    restrictionType: PlayerTurnRestrictionType;
}


// ============================================================================
// 辅助函数
// ============================================================================

export function getCurrentPlayerId(state: SmashUpCore): PlayerId {
    return state.turnOrder[state.currentPlayerIndex];
}

export function getPlayerPowerOnBase(
    base: BaseInPlay,
    playerId: PlayerId,
    state?: SmashUpCore,
    baseIndex?: number
): number {
    // 随从级别的力量总和（不包含 ongoing 修正）
    const minionPower = base.minions
        .filter(m => m.controller === playerId)
        .reduce((sum, m) => sum + m.basePower + m.powerCounters + m.powerModifier, 0);
    
    return minionPower;
}

export function getTotalPowerOnBase(base: BaseInPlay): number {
    return base.minions.reduce((sum, m) => sum + m.basePower + m.powerCounters + m.powerModifier, 0);
}

// ============================================================================
// 命令类型
// ============================================================================

export const SU_COMMANDS = {
    PLAY_MINION: 'su:play_minion',
    PLAY_ACTION: 'su:play_action',
    DISCARD_TO_LIMIT: 'su:discard_to_limit',
    /** Smash Up 反应轮让过：由 ReactionSession 作为唯一规则权威推进。 */
    REACTION_PASS: 'su:reaction_pass',
    // === 新增 ===
    SELECT_FACTION: 'su:select_faction',
    SELECT_RANDOM_FACTION: 'su:select_random_faction',
    DESELECT_FACTION: 'su:deselect_faction',
    BAN_FACTION: 'su:ban_faction',
    CONFIRM_FACTION_READY: 'su:confirm_faction_ready',
    SWAP_SEAT: 'su:swap_seat',
    USE_BASE_ABILITY: 'su:use_base_ability',
    USE_TALENT: 'su:use_talent',
    /** 激活场上随从的 special 能力（如忍者侍从回手+额外随从） */
    ACTIVATE_SPECIAL: 'su:activate_special',
    /** 激活在场泰坦的主动 ongoing 能力 */
    ACTIVATE_TITAN_ONGOING: 'su:activate_titan_ongoing',
    ACTIVATE_MINION_ONGOING: 'su:activate_minion_ongoing',
    /** 手动点击并击败 Munchkin 公共怪物。 */
    DEFEAT_MUNCHKIN_MONSTER: 'su:defeat_munchkin_monster',
} as const;

/** 打出随从 */
export interface PlayMinionCommand extends Command<typeof SU_COMMANDS.PLAY_MINION> {
    payload: {
        cardUid: string;
        baseIndex: number;
        /** 从弃牌堆打出（而非手牌）。由"它们为你而来"等持续效果启用 */
        fromDiscard?: boolean;
        /** 内部额外打出来源：仅由受限 immediate extra 使用。 */
        discardPlaySourceId?: string;
        /** false 表示本次从弃牌堆打出不消耗常规随从额度。 */
        consumesNormalLimit?: boolean;
        /** 从牌库打出（如异形变体、普通企鹅等牌库顶额外打出）。 */
        fromDeck?: boolean;
        /** 从暂存区打出（如返时者停滞区）。 */
        fromStored?: boolean;
        /** 替代普通行动额度打出这张随从牌，不消耗普通随从额度。 */
        playAsAction?: boolean;
        /** 跳舞企鹅：用手牌中的跳舞企鹅替代本次普通手牌随从打出。 */
        replacementHandCardUid?: string;
    };
}

/** 打出行动卡 */
export interface PlayActionCommand extends Command<typeof SU_COMMANDS.PLAY_ACTION> {
    payload: {
        cardUid: string;
        targetBaseIndex?: number;
        targetMinionUid?: string;
        /** 从弃牌堆打出行动卡（如 Cyberback 允许打到自己身上） */
        fromDiscard?: boolean;
        /** 内部额外打出来源：仅由受限 immediate extra 使用。 */
        discardPlaySourceId?: string;
        /** false 表示本次从弃牌堆打出不消耗常规行动额度。 */
        consumesNormalLimit?: boolean;
        /** 从暂存区打出行动卡（如踢拳兄弟储存的行动）。 */
        fromStored?: boolean;
        /** 用行动额度发动仍处于停滞区的闪电打击 Special。 */
        useStasisAction?: boolean;
    };
}

/** 弃牌至手牌上限 */
export interface DiscardToLimitCommand extends Command<typeof SU_COMMANDS.DISCARD_TO_LIMIT> {
    payload: {
        cardUids: string[];
    };
}

/** 当前响应者在 Smash Up 反应轮中让过 */
export interface ReactionPassCommand extends Command<typeof SU_COMMANDS.REACTION_PASS> {
    payload: {
        reason?: 'player_pass' | 'ai_pass' | 'recovery_pass';
    };
}

/** 选择派系 */
export interface SelectFactionCommand extends Command<typeof SU_COMMANDS.SELECT_FACTION> {
    payload: {
        factionId: string;
    };
}

/** 随机选择一个当前合法派系 */
export interface SelectRandomFactionCommand extends Command<typeof SU_COMMANDS.SELECT_RANDOM_FACTION> {
    payload: Record<string, never>;
}

/** 取消已选派系 */
export interface DeselectFactionCommand extends Command<typeof SU_COMMANDS.DESELECT_FACTION> {
    payload: {
        factionId: string;
    };
}

/** Ban 派系 */
export interface BanFactionCommand extends Command<typeof SU_COMMANDS.BAN_FACTION> {
    payload: {
        factionId: string;
    };
}

/** 确认个人随机池选择已锁定 */
export interface ConfirmFactionReadyCommand extends Command<typeof SU_COMMANDS.CONFIRM_FACTION_READY> {
    payload: Record<string, never>;
}

/** 调整选秀阶段座位顺序（影响先后手） */
export interface SwapSeatCommand extends Command<typeof SU_COMMANDS.SWAP_SEAT> {
    payload: {
        targetPlayerId: PlayerId;
    };
}

/** 使用基地的主动能力 */
export interface UseBaseAbilityCommand extends Command<typeof SU_COMMANDS.USE_BASE_ABILITY> {
    payload: {
        baseIndex: number;
        /** 可选目标基地，供主动基地能力透传给能力实现。 */
        targetBaseIndex?: number;
        /** 可选目标随从，供主动基地能力透传给能力实现。 */
        targetMinionUid?: string;
    };
}

/** 使用天赋（随从天赋或 ongoing 行动卡天赋） */
export interface UseTalentCommand extends Command<typeof SU_COMMANDS.USE_TALENT> {
    payload: {
        /** 随从天赋时必填 */
        minionUid?: string;
        /** ongoing 行动卡天赋时必填 */
        ongoingCardUid?: string;
        titanUid?: string;
        baseIndex: number;
        /** 可选目标基地，供需要转移/选择基地的天赋透传给能力实现。 */
        targetBaseIndex?: number;
        /** 可选目标随从，供需要选择随从的天赋透传给能力实现。 */
        targetMinionUid?: string;
    };
}

/** 激活场上随从的 special 能力（如忍者侍从回手+额外随从） */
export interface ActivateSpecialCommand extends Command<typeof SU_COMMANDS.ACTIVATE_SPECIAL> {
    payload: {
        minionUid?: string;
        titanUid?: string;
        ongoingCardUid?: string;
        discardCardUid?: string;
        handCardUid?: string;
        baseIndex: number;
        /** 可选目标基地，供需要移动/转移到另一基地的特殊能力透传给能力实现。 */
        targetBaseIndex?: number;
        targetMinionUid?: string;
    };
}

/** 激活在场泰坦的主动 ongoing 能力 */
export interface ActivateMinionOngoingCommand extends Command<typeof SU_COMMANDS.ACTIVATE_MINION_ONGOING> {
    payload: { minionUid: string; baseIndex: number };
}

export interface ActivateTitanOngoingCommand extends Command<typeof SU_COMMANDS.ACTIVATE_TITAN_ONGOING> {
    payload: {
        titanUid: string;
        baseIndex: number;
    };
}

/** 击败 Munchkin 公共怪物 */
export interface DefeatMunchkinMonsterCommand extends Command<typeof SU_COMMANDS.DEFEAT_MUNCHKIN_MONSTER> {
    payload: {
        baseIndex: number;
        monsterUid: string;
    };
}

export type SmashUpCommand =
    | PlayMinionCommand
    | PlayActionCommand
    | DiscardToLimitCommand
    | ReactionPassCommand
    | SelectFactionCommand
    | SelectRandomFactionCommand
    | DeselectFactionCommand
    | BanFactionCommand
    | ConfirmFactionReadyCommand
    | SwapSeatCommand
    | UseBaseAbilityCommand
    | UseTalentCommand
    | ActivateSpecialCommand
    | ActivateMinionOngoingCommand
    | ActivateTitanOngoingCommand
    | DefeatMunchkinMonsterCommand;

// ============================================================================
// 事件类型
// ============================================================================

// 事件定义已迁移到 domain/events.ts，使用 defineEvents() 框架
// 
// ⚠️ 命名说明：
// - SU_EVENTS：在本文件顶部通过 `import { SU_EVENT_TYPES as SU_EVENTS }` 导入
//   实际上是 SU_EVENT_TYPES 的别名，用于访问事件类型字符串常量
//   例如：SU_EVENTS.FACTION_SELECTED = 'su:faction_selected'
// 
// - SU_EVENT_TYPES：从 events.ts 导出的原始常量对象
//   包含所有事件类型的字符串常量（FACTION_SELECTED, MINION_PLAYED 等）
// 
// ❌ 不要导出原始的 SU_EVENTS 对象（defineEvents 返回值）
//   那是包含 { type, audio, sound } 的对象，不是字符串常量
//   会导致 SU_EVENTS.FACTION_SELECTED 变成 undefined
// 
// ✅ 为了向后兼容，重新导出 SU_EVENTS 作为 SU_EVENT_TYPES 的别名
export { SU_EVENT_TYPES, SU_EVENT_TYPES as SU_EVENTS } from './events';

export interface MinionPlayedEvent extends GameEvent<'su:minion_played'> {
    payload: {
        playerId: PlayerId;
        cardUid: string;
        defId: string;
        baseIndex: number;
        ownerId?: PlayerId;
        /** 直接从另一玩家手牌打出时，记录该手牌所属玩家。 */
        fromHandOfPlayerId?: PlayerId;
        /** 基地 defId（事件发生时的基地，用于日志显示）。可选，用于向后兼容测试代码。 */
        baseDefId?: string;
        power: number;
        /** 从弃牌堆打出（而非手牌） */
        fromDiscard?: boolean;
        /** 从牌库打出（而非手牌） */
        fromDeck?: boolean;
        /** 从埋葬区打出（揭开时使用） */
        fromBuried?: boolean;
        /** 从暂存区打出（如返时者停滞区）。 */
        fromStored?: boolean;
        targetBaseIndex?: number;
        targetType?: 'base' | 'minion';
        targetMinionUid?: string;
        /** 弃牌堆出牌来源能力 ID（用于每回合限制追踪） */
        discardPlaySourceId?: string;
        /** 是否消耗正常随从额度 */
        consumesNormalLimit?: boolean;
        /** 是否替代普通行动额度打出 */
        playAsAction?: boolean;
        /** 允许隐式来源：跳过卡牌位置检查（用于动态牌源如"亡者崛起"的临时牌源） */
        allowImplicitSource?: boolean;
        /** 强制打出但不触发 onPlay（如最后的歌声） */
        skipOnPlayAbility?: boolean;
    };
    /** 来源命令类型（用于去重：只有来自 PLAY_MINION 命令的事件才在 pipeline 步骤 4.5 触发 onPlay） */
    sourceCommandType?: string;
}

export interface ActionPlayedEvent extends GameEvent<'su:action_played'> {
    payload: {
        /** 持续能力替代行动时只发布行动事实，没有实体行动牌。 */
        replacementSourceUid?: string;
        replacedSpecificCardUid?: string;
        playerId: PlayerId;
        cardUid: string;
        defId: string;
        /** 在打出时锁定的本回合行动序号。 */
        actionPlayOrdinal?: number;
        ownerId?: PlayerId;
        /** 直接从另一玩家手牌打出时，记录该手牌所属玩家。 */
        fromHandOfPlayerId?: PlayerId;
        /** 效果要求在回合末归还其他玩家拥有的行动，值为效果来源。 */
        returnToOwnerAtTurnEnd?: string;
        /** 是否为额外行动（不消耗行动次数） */
        isExtraAction?: boolean;
        /** 从埋葬区打出（揭开时使用） */
        fromBuried?: boolean;
        /** 从弃牌堆打出 */
        fromDiscard?: boolean;
        /** 从另一位玩家的弃牌堆打出时，记录实际牌区持有者。 */
        fromDiscardOfPlayerId?: PlayerId;
        /** 从暂存区打出 */
        fromStored?: boolean;
        /** 从弃牌堆打出的能力来源，用于 once/turn 与替代去向结算。 */
        discardPlaySourceId?: string;
        /** false 表示不消耗常规行动额度。 */
        consumesNormalLimit?: boolean;
        /** 行动本身已声明的替代去向；例如蜘蛛阿南西结算后改放其他玩家手牌。 */
        destinationOverride?: 'hand' | 'deckBottom';
        /** 行动原牌直接从出牌者牌库进入结算区。 */
        fromDeck?: boolean;
        /** 行动目标基地（持续行动、特殊行动、目标随从行动均可携带） */
        targetBaseIndex?: number;
        targetType?: 'base' | 'minion';
        /** 行动目标随从 */
        targetMinionUid?: string;
    };
}

/** 同一提交中登记新增工作并结束已完成工作，避免两者之间出现虚假的空档。 */
export interface ActionResolutionWorkUpdatedEvent extends GameEvent<'su:action_resolution_work_updated'> {
    payload: { instanceId: string; opened: Array<{ id: string; kind: 'body' | 'batch' | 'reaction' | 'continuation' | 'child-body' }>; completed: string[] };
}

/** 同时消灭的原始尝试由正式事务帧持有，直至每个替代结果明确。 */
export interface DestroyBatchOpenedEvent extends GameEvent<'su:destroy_batch_opened'> {
    payload: { id: string; parentFrameId?: string; members: MinionDestroyedEvent[] };
}
export interface DestroyBatchMemberResolvedEvent extends GameEvent<'su:destroy_batch_member_resolved'> {
    payload: { id: string; minionUid: string; outcome: 'destroy' | 'prevented' };
}
export interface DestroyBatchReplacementResolvedEvent extends GameEvent<'su:destroy_batch_replacement_resolved'> {
    payload: { id: string; interactionId: string };
}
export interface DestroyBatchCommittedEvent extends GameEvent<'su:destroy_batch_committed'> {
    payload: { id: string };
}
export interface DestroyBatchBodyStartedEvent extends GameEvent<'su:destroy_batch_body_started'> {
    payload: { id: string; minionUid: string };
}
export interface DestroyBatchBodyFinishedEvent extends GameEvent<'su:destroy_batch_body_finished'> {
    payload: { id: string; minionUid: string };
}
export interface DestroyBatchBodyInteractionResolvedEvent extends GameEvent<'su:destroy_batch_body_interaction_resolved'> {
    payload: { id: string; interactionId: string };
}
export interface DestroyBatchReactionsReadyEvent extends GameEvent<'su:destroy_batch_reactions_ready'> {
    payload: { id: string };
}
export interface DestroyBatchClosedEvent extends GameEvent<'su:destroy_batch_closed'> {
    payload: { id: string };
}

/** 响应中的行动正文已结束，将尚待归位的行动交还给外层事务。 */
export interface ActionBodyReleasedEvent extends GameEvent<'su:action_body_released'> {
    payload: { instanceId: string; reactionFrameId: string; parentFrameId: string };
}
export interface ActionInteractionResolvedEvent extends GameEvent<'su:action_interaction_resolved'> {
    payload: { interactionId: string; sourceId: string };
}
export interface ActionHandDestroyFactConsumedEvent extends GameEvent<'su:action_hand_destroy_fact_consumed'> {
    payload: { instanceId: string; factId: string };
}
/** 外层规则在行动正文结束后恢复；续接随事务保存和回放。 */
export interface ActionBodyContinuationRegisteredEvent extends GameEvent<'su:action_body_continuation_registered'> {
    payload: { instanceId: string; continuation: GameEvent; cancelOnCounter?: boolean; resumeInBody?: boolean };
}
export interface ActionBodyContinuationReleasedEvent extends GameEvent<'su:action_body_continuation_released'> {
    payload: { instanceId: string; continuationId: string; continuation: GameEvent };
}
export interface SleepMarkAppliedEvent extends GameEvent<'su:sleep_mark_applied'> {
    payload: { targetPlayerId: PlayerId };
}
export interface PlayerTurnRestrictionsReplacedEvent extends GameEvent<'su:player_turn_restrictions_replaced'> {
    payload: { sourceDefId: string; sourcePlayerId: PlayerId; restrictions: PlayerTurnRestriction[] };
}

export interface ReactionFrameClosedEvent extends GameEvent<'su:reaction_frame_closed'> {
    payload: { frameId: string };
}

/** 正文及所有登记工作完成后，事务进入最终去向阶段。 */
export interface ActionResolutionReadyEvent extends GameEvent<'su:action_resolution_ready'> {
    payload: { instanceId: string };
}

/** 仅修改结算中原牌的最终去向，不提前移动实体。 */
export interface ActionResolutionDestinationChangedEvent extends GameEvent<'su:action_resolution_destination_changed'> {
    payload: { instanceId: string; destination: 'deckBottom' | 'shuffleDeck' | 'treasureBottom' | 'treasureShuffle'; destinationPlayerId?: PlayerId };
}

/** 完成一张行动牌的结算，将仍由本事务持有的原始牌放入拥有者弃牌堆。 */
export interface ActionResolutionFinalizedEvent extends GameEvent<'su:action_resolution_finalized'> {
    payload: { instanceId: string; shuffledDeckUids?: string[] };
}

/** 两层反制窗口结束，保留两张行动牌的独立正文和最终去向事务。 */
export interface ActionCounterWindowsResolvedEvent extends GameEvent<'su:action_counter_windows_resolved'> {
    payload: { counterFrameId: string; targetCounterFrameId: string; counterActionId: string; targetActionId: string };
}

/** 服务端权威反制窗口事实；pending 包含私有续接，不得直接投影到玩家事件流。 */
export interface ActionCounterWindowOpenedEvent extends GameEvent<'su:action_counter_window_opened'> {
    payload: { frameId: string; actionInstanceId: string; pending: unknown };
}

export interface ActionCounterWindowClosedEvent extends GameEvent<'su:action_counter_window_closed'> {
    payload: { frameId: string; actionInstanceId: string };
}

export interface ActionCounterWindowPassedEvent extends GameEvent<'su:action_counter_window_passed'> {
    payload: { frameId: string; playerId: PlayerId; nextResponderOffset: number };
}

/** 服务端私有事实，选中的随从在正式打出前不可公开。 */
export interface ActionCounterMinionSelectedEvent extends GameEvent<'su:action_counter_minion_selected'> {
    payload: { frameId: string; playerId: PlayerId; cardUid: string; defId: string; nextResponderOffset: number };
}

export interface TitanPlayedEvent extends GameEvent<typeof SU_EVENTS.TITAN_PLAYED> {
    payload: {
        titanUid: string;
        defId: string;
        ownerId: PlayerId;
        controllerId: PlayerId;
        baseIndex: number;
        /** 基地 defId（事件发生时的基地） */
        baseDefId?: string;
        /** 本次打出是否消耗常规随从/行动额度；仅用于额度结算，不改变泰坦真实牌种 */
        consumesRegularPlayKind?: TitanPlayAsKind;
        /** 同时消耗多个常规额度（如 Spirit of the Forest） */
        consumesRegularPlayKinds?: TitanPlayAsKind[];
        reason: string;
    };
}

export interface TitanMovedEvent extends GameEvent<typeof SU_EVENTS.TITAN_MOVED> {
    payload: {
        titanUid: string;
        defId: string;
        fromBaseIndex: number;
        toBaseIndex: number;
        /** 目标基地 defId（可选） */
        toBaseDefId?: string;
        metadata?: Record<string, unknown>;
        reason: string;
    };
}

export interface TitanRemovedFromPlayEvent extends GameEvent<typeof SU_EVENTS.TITAN_REMOVED_FROM_PLAY> {
    payload: {
        titanUid: string;
        defId: string;
        ownerId: PlayerId;
        controllerId: PlayerId;
        reason: string;
        fromBaseIndex?: number;
    };
}

export interface TitanPowerCounterAddedEvent extends GameEvent<typeof SU_EVENTS.TITAN_POWER_COUNTER_ADDED> {
    payload: {
        titanUid: string;
        amount: number;
        reason: string;
    };
}

export interface TitanPowerCounterRemovedEvent extends GameEvent<typeof SU_EVENTS.TITAN_POWER_COUNTER_REMOVED> {
    payload: {
        titanUid: string;
        amount: number;
        reason: string;
    };
}

export interface TitanOngoingSuppressedEvent extends GameEvent<typeof SU_EVENTS.TITAN_ONGOING_SUPPRESSED> {
    payload: {
        titanUid: string;
        reason: string;
    };
}

/** 埋葬卡事件：将一张卡面朝下放到基地旁 */
export interface CardBuriedEvent extends GameEvent<typeof SU_EVENTS.CARD_BURIED> {
    payload: {
        playerId: PlayerId;
        cardUid: string;
        defId: string;
        baseIndex: number;
        /** 真正所有者（用于基地离场清算） */
        trueOwnerId: PlayerId;
        buriedFrom: 'hand' | 'discard' | 'play' | 'deck';
        reason: string;
    };
}

/** 揭开埋葬卡事件：从埋葬区移除并立即“打出为额外卡” */
export interface BuriedCardUncoveredEvent extends GameEvent<typeof SU_EVENTS.BURIED_CARD_UNCOVERED> {
    payload: {
        playerId: PlayerId;
        cardUid: string;
        baseIndex: number;
        reason: string;
        discardWithoutPlay?: boolean;
    };
}

export interface BuriedCardReturnedToHandEvent extends GameEvent<typeof SU_EVENTS.BURIED_CARD_RETURNED_TO_HAND> {
    payload: {
        playerId: PlayerId;
        cardUid: string;
        defId: string;
        baseIndex: number;
        baseDefId: string;
        source: 'sphinx-start-turn' | 'sphinx-after-scoring';
        discardInstead?: boolean;
    };
}

/** 基地离场时丢弃其上的所有埋葬卡（翻开弃置，不触发能力） */
export interface BuriedCardsDiscardedWithBaseEvent extends GameEvent<typeof SU_EVENTS.BURIED_CARDS_DISCARDED_WITH_BASE> {
    payload: { baseIndex: number; reason: string };
}

/** 单个随从的力量 breakdown（用于 ActionLog 展示） */
export interface MinionPowerBreakdown {
    /** 随从 defId */
    defId: string;
    /** 基础力量 */
    basePower: number;
    /** 最终力量 */
    finalPower: number;
    /** 非零修正列表（永久/临时/ongoing） */
    modifiers: { sourceDefId: string; sourceName: string; value: number }[];
}

export interface BaseScoredEvent extends GameEvent<'su:base_scored'> {
    payload: {
        baseIndex: number;
        baseDefId: string;
        /** 排名与 VP：按力量降序 */
        rankings: { playerId: PlayerId; power: number; vp: number }[];
        /** 每位玩家的随从力量 breakdown（可选，用于 ActionLog 展示） */
        minionBreakdowns?: Record<PlayerId, MinionPowerBreakdown[]>;
        /** 计分当下的总力量（含非随从来源的力量） */
        totalPower?: number;
        /** 基地原始破坏点（卡面值） */
        baseBreakpoint?: number;
        /** 计分当下有效破坏点（含持续/临时修正） */
        effectiveBreakpoint?: number;
        /**
         * 是否属于“锁定计分”：
         * 进入 scoreBases 阶段时已达标，后续窗口中被移走/减力后仍按规则计分。
         */
        scoredByLockedEligibility?: boolean;
    };
}

export interface BaseClearedEvent extends GameEvent<'su:base_cleared'> {
    payload: {
        /** 基地行动弃置替代，按拥有者记录洗回后的牌库顺序。 */
        baseActionDeckOrders?: Record<string, string[]>;
        baseIndex: number;
        baseDefId: string;
        baseInstanceId?: string;
    };
}

export interface ReactionPassRequestedEvent extends GameEvent<typeof SU_EVENTS.REACTION_PASS_REQUESTED> {
    payload: {
        playerId: PlayerId;
        reason?: 'player_pass' | 'ai_pass' | 'recovery_pass';
    };
}

export interface VpAwardedEvent extends GameEvent<'su:vp_awarded'> {
    payload: {
        playerId: PlayerId;
        amount: number;
        reason: string;
    };
}

export interface CardsDrawnEvent extends GameEvent<'su:cards_drawn'> {
    payload: {
        playerId: PlayerId;
        count: number;
        cardUids: string[];
        drawPhase?: 'draw_two_cards';
        /** Cards barred from hand by an ongoing restriction are placed in discard instead. */
        discardCardUids?: string[];
        discardInstead?: boolean;
        /** 提交时被改投弃牌的牌面快照，供后续牌库弃牌触发读取。 */
        redirectedDiscardCards?: Array<{ uid: string; defId: string; ownerId: PlayerId }>;
    };
}

export interface CardsDiscardedEvent extends GameEvent<'su:cards_discarded'> {
    payload: {
        playerId: PlayerId;
        cardUids: string[];
    };
}

/**
 * 从牌库“磨牌/弃牌”（mill）：将指定 uid 的牌从 deck 移入 discard。
 *
 * 语义区分：
 * - CARDS_DISCARDED：只允许从手牌弃置
 * - CARDS_MILLED：只允许从牌库移入弃牌堆
 */
export interface CardsMilledEvent extends GameEvent<'su:cards_milled'> {
    payload: {
        playerId: PlayerId;
        cardUids: string[];
        /** 触发来源（可选，用于 actionLog/FX 识别） */
        reason?: string;
    };
}

/** 入队一个或多个 TriggerInstance（silent / deterministic) */
export interface TriggerQueuedEvent extends GameEvent<'su:trigger_queued'> {
    payload: {
        triggers: TriggerInstance[];
    };
}

/** 消费（执行）了一个 TriggerInstance */
export interface TriggerConsumedEvent extends GameEvent<'su:trigger_consumed'> {
    payload: {
        triggerId: string;
    };
}

export interface TurnStartedEvent extends GameEvent<'su:turn_started'> {
    payload: {
        playerId: PlayerId;
        turnNumber: number;
    };
}

export interface TurnEndedEvent extends GameEvent<'su:turn_ended'> {
    payload: {
        playerId: PlayerId;
        nextPlayerIndex: number;
        extraTurnPlayerId?: PlayerId;
        extraTurnReturnToPlayerIndex?: number;
        extraTurnReason?: string;
        completedExtraTurn?: boolean;
    };
}

export interface ExtraTurnQueuedEvent extends GameEvent<typeof SU_EVENTS.EXTRA_TURN_QUEUED> {
    payload: {
        playerId: PlayerId;
        returnToPlayerIndex: number;
        reason: string;
    };
}

export interface DuelStartedEvent extends GameEvent<typeof SU_EVENTS.DUEL_STARTED> {
    payload: { duel: ActiveDuel };
}

export interface DuelEndedEvent extends GameEvent<typeof SU_EVENTS.DUEL_ENDED> {
    payload: {
        duelId: string;
        reason: 'resolved' | 'invalid';
    };
}

export interface BaseReplacedEvent extends GameEvent<'su:base_replaced'> {
    payload: {
        baseIndex: number;
        oldBaseDefId: string;
        newBaseDefId: string;
        oldBaseInstanceId?: string;
        newBaseInstanceId?: string;
        /** 为 true 时保留基地上的随从和 ongoing，仅替换 defId（如 Terraforming）。 */
        keepCards?: boolean;
        /** 随 keepCards 保留基地上的泰坦；默认沿用一般基地替换规则将泰坦移出。 */
        keepTitans?: boolean;
        /** 某些效果会在后续事件里显式重写 baseDeck/baseDiscard，允许跳过 newBaseDefId 不在 baseDeck 的告警。 */
        allowMissingFromBaseDeck?: boolean;
    };
}

export interface ActionCounteredEvent extends GameEvent<'su:action_countered'> {
    payload: {
        /** 被反制的出牌实例；旧存档中的历史事件可能没有此字段。 */
        actionResolutionInstanceId?: string;
        playerId: PlayerId;
        cardUid: string;
        defId: string;
        ownerId: PlayerId;
        counteredByPlayerId: PlayerId;
        counteredByDefId: string;
        reason: string;
    };
}

export interface DeckReshuffledEvent extends GameEvent<'su:deck_reshuffled'> {
    payload: {
        playerId: PlayerId;
        deckUids: string[];
    };
}

/** 玩家牌库重排事件（仅重排牌库中的卡，不碰弃牌堆） */
export interface DeckReorderedEvent extends GameEvent<'su:deck_reordered'> {
    payload: {
        playerId: PlayerId;
        /** 若与 playerId 不同，表示被重排进牌库的卡当前来源于另一位玩家的牌区 */
        sourcePlayerId?: PlayerId;
        /** 重排后的牌库 UID 顺序 */
        deckUids: string[];
    };
}

export interface DeckRevealHeldEvent extends GameEvent<'su:deck_reveal_held'> {
    payload: { id: string; playerId: PlayerId; cardUids: string[]; playedCardUid?: string; afterPlayedContinuation?: GameEvent };
}

/** 展示牌所属的出牌正文完成，恢复放回牌库的选择。 */
export interface DeckRevealReorderRequiredEvent extends GameEvent<'su:deck_reveal_reorder_required'> {
    payload: { id: string; continuation: GameEvent };
}

export interface DeckRevealReturnedEvent extends GameEvent<'su:deck_reveal_returned'> {
    payload: { id: string; playerId: PlayerId; deckUids: string[] };
}

/** 随从被收回手牌 */
export interface MinionReturnedEvent extends GameEvent<'su:minion_returned'> {
    payload: {
        minionUid: string;
        minionDefId: string;
        fromBaseIndex: number;
        /** 回到谁的手牌（所有者） */
        toPlayerId: PlayerId;
        /** 触发来源 */
        reason: string;
        /** 效果来源玩家（可选，用于保护检查） */
        sourcePlayerId?: PlayerId;
        sourceCardUid?: string;
        sourceDefId?: string;
        sourceControllerId?: PlayerId;
        sourceBaseIndex?: number;
        /** Internal guard used when an optional return replacement is declined. */
        skipReturnReplacement?: boolean;
        /** 只把列出的附着行动随宿主一起回手，其它附着行动按原规则离场。 */
        returnAttachedActionUids?: string[];
        /** 少尉重定向时阻止同一替换效果再次处理该事件。 */
        skipEnsignRedirect?: boolean;
        /** A restricted hand return is redirected to the owner's discard pile. */
        discardInstead?: boolean;
    };
}

/** 出牌额度修改 */
export interface LimitModifiedEvent extends GameEvent<'su:limit_modified'> {
    payload: {
        playerId: PlayerId;
        limitType: 'minion' | 'action' | 'flexibleCard';
        delta: number;
        reason: string;
        /** 额外出牌时机：banked=可在当前出牌阶段暂存；immediate=必须立刻打出或放弃 */
        playTiming?: 'banked' | 'immediate';
        /** 限定额度只能用于指定基地（不设则为全局额度） */
        restrictToBase?: number;
        /** 立即额外随从额度不能用于指定基地。 */
        excludedBaseIndex?: number;
        /** 仅 immediate 额外行动：限定只能打到指定随从上。 */
        restrictToMinionUid?: string;
        /** 立即额外行动必须打在另一位玩家的随从上。 */
        restrictToOpponentMinionAction?: boolean;
        /** 仅 immediate 额外行动：按计分窗口特殊行动处理，用于保留基地限定和计分窗口限制。 */
        specialActionWindow?: 'meFirst' | 'afterScoring';
        /** 额外行动限定只能打出指定卡牌实例；immediate 直接校验，banked 写入指定额外行动机会 */
        restrictToCardUid?: string;
        /** 额外行动限定只能打出指定卡牌定义 */
        restrictToCardDefId?: string;
        /** 回合结束时销毁本次指定的附着行动卡。 */
        destroyAttachedActionAtTurnEnd?: boolean;
        /** 本次立即额外行动也可从已查看的另一位玩家手牌中打出。 */
        borrowActionFromPlayerId?: PlayerId;
        /** 立即额外行动限定只能打出基地修正（持续行动且目标为基地） */
        restrictToBaseModifier?: boolean;
        /** 额外出牌的力量上限（如家园：力量≤2），不设则无限制 */
        powerMax?: number;
        /** 额外随从不能打出的随从 defId 列表 */
        excludedMinionDefIds?: string[];
        /** 本次立即额外出牌不得选择的角色实例。 */
        excludedMinionUid?: string;
        /** 通用额外牌额度不能打出的卡牌 defId 列表 */
        excludedCardDefIds?: string[];
        /** 同名限制：这些额度只能用于打出同一 defId 的随从（第一个打出时锁定） */
        sameNameOnly?: boolean;
        /** 预锁定的 defId（与 sameNameOnly 配合使用，跳过首次锁定直接限定） */
        sameNameDefId?: string;
        /** 指定牌额外随从：限定只能打出指定的卡牌 uid；banked 时进入 specificExtraMinionPlays。 */
        specificCardUid?: string;
        /** 仅 immediate：允许本次受限额外出牌从弃牌堆选择指定卡牌。 */
        allowFromDiscard?: boolean;
        /** 仅 immediate：是否允许玩家放弃这次额外出牌；默认允许。 */
        allowSkip?: boolean;
        /** 仅 immediate：放弃本次额外机会时，将这张仍储存的牌弃置。 */
        discardStoredCardOnSkipUid?: string;
        /**
         * 仅 immediate 额外随从：若玩家选择“放弃这次额外随从”，是否需要消费掉 pendingMinionPlayEffects 的队列首项。
         * 用于避免“本应绑定本次额外随从的效果”泄漏到后续普通随从。
         */
        consumePendingMinionPlayEffectOnSkip?: boolean;
    };
}

export type SmashUpEvent =
    | MinionPlayedEvent
    | ActionPlayedEvent
    | ActionResolutionWorkUpdatedEvent
    | DestroyBatchOpenedEvent
    | DestroyBatchMemberResolvedEvent
    | DestroyBatchReplacementResolvedEvent
    | DestroyBatchCommittedEvent
    | DestroyBatchBodyStartedEvent
    | DestroyBatchBodyFinishedEvent
    | DestroyBatchBodyInteractionResolvedEvent
    | DestroyBatchReactionsReadyEvent
    | DestroyBatchClosedEvent
    | ActionBodyReleasedEvent
    | ActionInteractionResolvedEvent
    | ActionHandDestroyFactConsumedEvent
    | ActionBodyContinuationRegisteredEvent
    | ActionBodyContinuationReleasedEvent
    | SleepMarkAppliedEvent
    | PlayerTurnRestrictionsReplacedEvent
    | ReactionFrameClosedEvent
    | ActionResolutionReadyEvent
    | ActionResolutionDestinationChangedEvent
    | ActionCounterWindowsResolvedEvent
    | ActionCounterWindowOpenedEvent
    | ActionCounterWindowClosedEvent
    | ActionCounterWindowPassedEvent
    | ActionCounterMinionSelectedEvent
    | ActionCounteredEvent
    | PhaseChangedEvent
    | TitanPlayedEvent
    | ActionResolutionFinalizedEvent
    | TitanMovedEvent
    | TitanRemovedFromPlayEvent
    | TitanPowerCounterAddedEvent
    | TitanPowerCounterRemovedEvent
    | TitanOngoingSuppressedEvent
    | CardBuriedEvent
    | BuriedCardUncoveredEvent
    | BuriedCardReturnedToHandEvent
    | BuriedCardsDiscardedWithBaseEvent
    | BaseScoredEvent
    | VpAwardedEvent
    | CardsDrawnEvent
    | CardsDiscardedEvent
    | CardsMilledEvent
    | TriggerQueuedEvent
    | TriggerConsumedEvent
    | TurnStartedEvent
    | TurnEndedEvent
    | ExtraTurnQueuedEvent
    | DuelStartedEvent
    | DuelEndedEvent
    | BaseReplacedEvent
    | DeckReshuffledEvent
    | DeckReorderedEvent
    | DeckRevealHeldEvent
    | DeckRevealReorderRequiredEvent
    | DeckRevealReturnedEvent
    | MinionReturnedEvent
    | LimitModifiedEvent
    | FactionSelectedEvent
    | FactionDeselectedEvent
    | FactionBannedEvent
    | FactionReadyConfirmedEvent
    | SeatSwappedEvent
    | AllFactionsSelectedEvent
    | MinionDestroyedEvent
    | MinionMovedEvent
    | MinionSwappedEvent
    | MinionControlChangedEvent
    | MinionMetadataUpdatedEvent
    | BaseMetadataUpdatedEvent
    | ActionDefBlockedThisTurnEvent
    | PowerCounterAddedEvent
    | PowerCounterRemovedEvent
    | OngoingAttachedEvent
    | OngoingDetachedEvent
    | OngoingMetadataUpdatedEvent
    | OngoingCardCounterChangedEvent
    | TalentUsedEvent
    | DiscardAbilityUsedEvent
    | TitanMetadataUpdatedEvent
    | CardRemovedFromDeckEvent
    | CardRemovedFromGameEvent
    | CardBoxedEvent
    | StakeoutPodBlockAddedEvent
    | CardToDeckTopEvent
    | CardToDeckBottomEvent
    | CardTransferredEvent
    | CardRecoveredFromDiscardEvent
    | CardStoredEvent
    | StoredCardCounterChangedEvent
    | StoredCardReleasedEvent
    | WraithrustlersHqBonusUpdatedEvent
    | HandShuffledIntoDeckEvent
    | StartingHandMulliganUsedEvent
    | MadnessDrawnEvent
    | MadnessReturnedEvent
    | MunchkinMonsterDefeatedEvent
    | MunchkinMonsterPlayedEvent
    | MunchkinMonsterToDeckBottomEvent
    | MunchkinMonsterControlChangedEvent
    | MunchkinTreasuresDrawnEvent
    | MunchkinTreasuresMilledEvent
    | MunchkinTreasureRecoveredFromDiscardEvent
    | MunchkinTreasureFoundFromDeckEvent
    | MunchkinTreasureRewardRevealedEvent
    | MunchkinTreasureRewardClaimedEvent
    | MunchkinTreasureRewardDistributedEvent
    | MunchkinTreasureDeckShuffledEvent
    | MunchkinTreasureToDeckBottomEvent
    | BaseDeckReorderedEvent
    | RevealHandEvent
    | RevealDeckTopEvent
    | DeckInspectedEvent
    | TempPowerAddedEvent
    | TempBasePowerModifiedEvent
    | PermanentPowerAddedEvent
    | TimedPowerModifierCancelledEvent
    | BreakpointModifiedEvent
    | BaseDeckShuffledEvent
    | SpecialLimitUsedEvent
    | SpecialAfterScoringArmedEvent
    | SpecialAfterScoringConsumedEvent
    | ActionReturnToHandOptionArmedEvent
    | AbilityFeedbackEvent
    | AbilityTriggeredEvent
    | BaseAbilitySuppressedEvent
    | BaseAbilityUsedEvent
    | CardSuppressedEvent
    | CardsSuppressedUntilTurnEndEvent
    | ReactionPassRequestedEvent
    | MinionPlayEffectQueuedEvent
    | MinionPlayEffectConsumedEvent
    | ScoringEligibleBasesLockedEvent
    | BeforeScoringTriggeredEvent
    | BeforeScoringClearedEvent
    | WhenScoringTriggeredEvent
    | WhenScoringClearedEvent
    | AfterScoringTriggeredEvent
    | AfterScoringClearedEvent
    | GameEvent<'SYS_SMASHUP_ABILITY_RUNTIME_CONTINUE', {
        sourceId?: string;
        continuation: {
            context?: unknown;
            contextHasMatchState?: boolean;
            contextHasRandom?: boolean;
            nextProgramId: string;
        };
    }>
    | BaseClearedEvent;

// ============================================================================
// 新增事件接口
// ============================================================================

export interface FactionSelectedEvent extends GameEvent<'su:faction_selected'> {
    payload: {
        playerId: PlayerId;
        factionId: string;
    };
}

export interface FactionDeselectedEvent extends GameEvent<'su:faction_deselected'> {
    payload: {
        playerId: PlayerId;
        factionId: string;
    };
}

export interface FactionBannedEvent extends GameEvent<'su:faction_banned'> {
    payload: {
        playerId: PlayerId;
        factionId: string;
        stage: SmashUpBanStage;
    };
}

export interface FactionReadyConfirmedEvent extends GameEvent<'su:faction_ready_confirmed'> {
    payload: {
        playerId: PlayerId;
    };
}

export interface AllFactionsSelectedEvent extends GameEvent<'su:all_factions_selected'> {
    payload: {
        readiedPlayers: Record<PlayerId, {
            deck: CardInstance[];
            hand: CardInstance[];
        }>;
        /** 开局时实际用于组牌的最终派系列表；兼容旧事件，缺省时回读 factionSelection。 */
        selectedFactionsByPlayer?: Record<PlayerId, string[]>;
        nextUid: number;
        /** 按派系筛选后的场上基地 */
        bases?: BaseInPlay[];
        /** 按派系筛选后的基地牌库 */
        baseDeck?: string[];
        /** 场上基地初始化后下一个运行时基地实例序号 */
        nextBaseInstanceId?: number;
        /** 起手无随从的玩家列表（规则：若无随从“可”重抽一次） */
        mulliganPlayers?: PlayerId[];
    };
}

export interface SeatSwappedEvent extends GameEvent<'su:seat_swapped'> {
    payload: {
        requesterId: PlayerId;
        targetPlayerId: PlayerId;
    };
}

export interface StartingHandMulliganUsedEvent extends GameEvent<typeof SU_EVENTS.STARTING_HAND_MULLIGAN_USED> {
    payload: { playerId: PlayerId; used: boolean };
}

// PromptCreatedEvent 和 PromptResolvedEvent 已移除
// 统一使用引擎层 InteractionSystem 的 SYS_INTERACTION_* 事件

// ============================================================================
// 新增事件接口（能力系统）
// ============================================================================

export interface MinionDestroyedEvent extends GameEvent<typeof SU_EVENTS.MINION_DESTROYED> {
    payload: {
        /** Last known granted ability, separate from the identity sent to discard. */
        grantedDestroyDefId?: string;
        minionUid: string;
        minionDefId: string;
        fromBaseIndex: number;
        ownerId: PlayerId;
        controllerId?: PlayerId; // 被消灭随从的控制者；live minion 缺失时供 reducer/ledger 继续保留 controller provenance
        destroyerId?: PlayerId;  // 消灭者（可选；缺失时按“无明确消灭者”或由事件流程回退推断处理）
        sourcePlayerId?: PlayerId;
        sourceCardUid?: string;
        sourceDefId?: string;
        sourceControllerId?: PlayerId;
        sourceBaseIndex?: number;
        sourceKind?: 'action' | 'nonAction';
        reason: string;
        /** 一次明确的同时消灭效果及其经过保护校验的成员。 */
        destroyBatch?: { id: string; memberUids: string[] };
        /** 已让过的消灭替代效果，随同一次消灭尝试跨交互恢复。 */
        declinedReplacementSources?: string[];
        /** 少尉重定向时阻止同一替换效果再次处理该事件。 */
        skipEnsignRedirect?: boolean;
    };
}

export interface MinionMovedEvent extends GameEvent<typeof SU_EVENTS.MINION_MOVED> {
    payload: {
        minionUid: string;
        minionDefId: string;
        fromBaseIndex: number;
        toBaseIndex: number;
        /** 目标基地 defId（可选）。存在时 reducer 优先按活体基地定位目标索引。 */
        toBaseDefId?: string;
        /** 效果来源玩家（可选，用于保护检查与语义归因） */
        sourcePlayerId?: PlayerId;
        sourceCardUid?: string;
        sourceDefId?: string;
        sourceControllerId?: PlayerId;
        sourceBaseIndex?: number;
        /** 同批移动标记；同一批内的随从不应互相见证彼此的移动。 */
        batchId?: string;
        /** 原子移动批次在尾部 continuation 比较力量，忽略批次中途的临时场面。 */
        deferPowerObservation?: boolean;
        reason: string;
        /** 少尉重定向时阻止同一替换效果再次处理该事件。 */
        skipEnsignRedirect?: boolean;
    };
}

export type SmashUpSwapZone = 'hand' | 'deck' | 'discard';

export interface MinionSwappedEvent extends GameEvent<typeof SU_EVENTS.MINION_SWAPPED> {
    payload: {
        playerId: PlayerId;
        sourceMinionUid: string;
        sourceMinionDefId: string;
        sourceOwnerId: PlayerId;
        sourceBaseIndex: number;
        candidateCardUid: string;
        candidateDefId: string;
        candidateOwnerId: PlayerId;
        candidateZone: SmashUpSwapZone;
        sourceCardDestination?: 'hand' | 'discard';
        reason: string;
    };
}

export interface MinionControlChangedEvent extends GameEvent<typeof SU_EVENTS.MINION_CONTROL_CHANGED> {
    payload: {
        minionUid: string;
        minionDefId: string;
        baseIndex: number;
        ownerId: PlayerId;
        fromControllerId: PlayerId;
        toControllerId: PlayerId;
        sourcePlayerId: PlayerId;
        sourceCardUid?: string;
        sourceDefId?: string;
        sourceControllerId?: PlayerId;
        sourceBaseIndex?: number;
        reason: string;
    };
}

/** 随从元数据更新事件（用于 POD 等复杂状态追踪） */
export interface MinionMetadataUpdatedEvent extends GameEvent<typeof SU_EVENTS.MINION_METADATA_UPDATED> {
    payload: {
        /** A newly granted talent has its own first use. */
        readyGrantedTalent?: boolean;
        minionUid: string;
        /** 方便定位的基地索引（可选，reducer 会回退全场扫描） */
        baseIndex?: number;
        metadataUpdate: Record<string, unknown>;
        reason: string;
    };
}

/** 基地运行时 metadata 更新事件 */
export interface BaseMetadataUpdatedEvent extends GameEvent<typeof SU_EVENTS.BASE_METADATA_UPDATED> {
    payload: {
        baseIndex: number;
        baseInstanceId?: string;
        metadataUpdate: Record<string, unknown>;
        reason: string;
    };
}

export interface PowerCounterAddedEvent extends GameEvent<typeof SU_EVENTS.POWER_COUNTER_ADDED> {
    payload: {
        minionUid: string;
        baseIndex: number;
        amount: number;
        reason: string;
        sourcePlayerId?: PlayerId;
        sourceCardUid?: string;
        sourceDefId?: string;
        sourceControllerId?: PlayerId;
        sourceBaseIndex?: number;
        /** 少尉重定向时阻止同一替换效果再次处理该事件。 */
        skipEnsignRedirect?: boolean;
    };
}

export interface PowerCounterRemovedEvent extends GameEvent<typeof SU_EVENTS.POWER_COUNTER_REMOVED> {
    payload: {
        minionUid: string;
        baseIndex: number;
        amount: number;
        reason: string;
        sourcePlayerId?: PlayerId;
        sourceCardUid?: string;
        sourceDefId?: string;
        sourceControllerId?: PlayerId;
        sourceBaseIndex?: number;
        /** 少尉重定向时阻止同一替换效果再次处理该事件。 */
        skipEnsignRedirect?: boolean;
    };
}

export interface OngoingAttachedEvent extends GameEvent<typeof SU_EVENTS.ONGOING_ATTACHED> {
    payload: {
        cardUid: string;
        defId: string;
        ownerId: PlayerId;
        sourcePlayerId?: PlayerId;
        targetType: 'base' | 'minion';
        targetBaseIndex: number;
        targetMinionUid?: string;
        /** 为 true 时，会先从 owner 的手牌/牌库/弃牌堆移除该卡，再执行附着（用于持续行动转移） */
        removeFromDiscard?: boolean;
        /** 额外元数据（如 block_the_path 存储被限制的派系） */
        metadata?: Record<string, unknown>;
        /** 某些“发动天赋后立即转移自身”的持续行动需要保留本回合已用状态 */
        talentUsed?: boolean;
        /** 少尉重定向时阻止同一替换效果再次处理该事件。 */
        skipEnsignRedirect?: boolean;
    };
}

export interface OngoingDetachedEvent extends GameEvent<typeof SU_EVENTS.ONGOING_DETACHED> {
    payload: {
        /** 基地行动弃置替代，按拥有者记录洗回后的牌库顺序。 */
        baseActionDeckOrders?: Record<string, string[]>;
        cardUid: string;
        defId: string;
        ownerId: PlayerId;
        reason: string;
        /** false means the card is being transferred and must not trigger onCardDestroyed. */
        isDestruction?: boolean;
        /** Clyde 2.0 replacement choice: true = put into Clyde controller's hand, false/absent = normal discard. */
        clydeReturnToHand?: boolean;
        destination?: 'discard' | 'hand';
        targetBaseIndex?: number;
        targetKind?: 'ongoing' | 'attached_action';
        sourcePlayerId?: PlayerId;
        sourceCardUid?: string;
        sourceDefId?: string;
        sourceControllerId?: PlayerId;
        sourceBaseIndex?: number;
    };
}

/** ongoing 卡上的力量指示物变化（如 vampire_summon_wolves） */
export interface OngoingMetadataUpdatedEvent extends GameEvent<typeof SU_EVENTS.ONGOING_METADATA_UPDATED> {
    payload: { cardUid: string; baseIndex: number; metadataUpdate: Record<string, unknown> };
}

export interface OngoingCardCounterChangedEvent extends GameEvent<typeof SU_EVENTS.ONGOING_CARD_COUNTER_CHANGED> {
    payload: {
        cardUid: string;
        baseIndex: number;
        delta: number;
        reason: string;
        metadataUpdate?: Record<string, unknown>;
        replaceMode?: boolean;
    };
}

export interface TitanMetadataUpdatedEvent extends GameEvent<typeof SU_EVENTS.TITAN_METADATA_UPDATED> {
    payload: {
        titanUid: string;
        metadataUpdate: Record<string, unknown>;
        reason: string;
    };
}

export interface TalentUsedEvent extends GameEvent<typeof SU_EVENTS.TALENT_USED> {
    payload: {
        playerId: PlayerId;
        /** 随从天赋时为随从 uid，ongoing 行动卡天赋时为 undefined */
        minionUid?: string;
        /** ongoing 行动卡天赋时为卡牌 uid */
        ongoingCardUid?: string;
        titanUid?: string;
        defId: string;
        baseIndex: number;
    };
}

/** 卡牌放入牌库底 */
export interface CardRemovedFromDeckEvent extends GameEvent<typeof SU_EVENTS.CARD_REMOVED_FROM_DECK> {
    payload: {
        playerId: PlayerId;
        cardUid: string;
        defId: string;
        reason: string;
    };
}

/** 卡牌移出游戏（放入盒中） */
export interface CardRemovedFromGameEvent extends GameEvent<typeof SU_EVENTS.CARD_REMOVED_FROM_GAME> {
    payload: {
        playerId: PlayerId;
        cardUid: string;
        defId: string;
        reason: string;
    };
}

/** Stakeout POD：添加临时基地打随从限制 */
export interface CardBoxedEvent extends GameEvent<typeof SU_EVENTS.CARD_BOXED> {
    payload: {
        /** Source player whose zone currently contains the card. */
        playerId: PlayerId;
        /** True owner whose removed-from-game zone receives the card. Defaults to playerId for old events. */
        ownerId?: PlayerId;
        cardUid: string;
        defId: string;
        from: 'hand' | 'deck' | 'discard';
        reason: string;
    };
}

export interface StakeoutPodBlockAddedEvent extends GameEvent<typeof SU_EVENTS.STAKEOUT_POD_BLOCK_ADDED> {
    payload: {
        baseIndex: number;
        ownerId: PlayerId;
        expiresOnTurnNumber: number;
        reason: string;
    };
}

export interface CardToDeckBottomEvent extends GameEvent<typeof SU_EVENTS.CARD_TO_DECK_BOTTOM> {
    payload: {
        cardUid: string;
        defId: string;
        ownerId: PlayerId;
        reason: string;
        sourcePlayerId?: PlayerId;
        sourceCardUid?: string;
        sourceDefId?: string;
        sourceControllerId?: PlayerId;
        sourceBaseIndex?: number;
    };
}

/** 卡牌放入牌库顶 */
export interface CardToDeckTopEvent extends GameEvent<typeof SU_EVENTS.CARD_TO_DECK_TOP> {
    payload: {
        cardUid: string;
        defId: string;
        ownerId: PlayerId;
        reason: string;
        sourcePlayerId?: PlayerId;
        sourceCardUid?: string;
        sourceDefId?: string;
        sourceControllerId?: PlayerId;
        sourceBaseIndex?: number;
    };
}

/** 卡牌在玩家之间转移（通常从对手牌库/手牌到自己手牌） */
export interface CardTransferredEvent extends GameEvent<typeof SU_EVENTS.CARD_TRANSFERRED> {
    payload: {
        cardUid: string;
        defId: string;
        fromPlayerId: PlayerId;
        toPlayerId: PlayerId;
        ownerId?: PlayerId;
        objectRef?: SmashUpCardObjectRef;
        destination?: 'hand' | 'discard';
        reason: string;
    };
}

/** 从弃牌堆取回卡牌到手牌 */
export interface CardRecoveredFromDiscardEvent extends GameEvent<typeof SU_EVENTS.CARD_RECOVERED_FROM_DISCARD> {
    payload: {
        playerId: PlayerId;
        cardUids: string[];
        reason: string;
    };
}

/** 将卡牌暂存到某个来源之下/旁边。 */
export interface CardStoredEvent extends GameEvent<typeof SU_EVENTS.CARD_STORED> {
    payload: {
        playerId: PlayerId;
        cardUid: string;
        defId: string;
        ownerId: PlayerId;
        from: 'hand' | 'deck' | 'discard' | 'play' | 'resolution';
        /** from=play 时的来源基地索引。 */
        sourceBaseIndex?: number;
        /** from=play 时的来源实体类型。 */
        sourceCardKind?: 'minion' | 'baseOngoingAction' | 'attachedAction';
        /** from=play 且来源为附着行动时的宿主随从 uid。 */
        targetMinionUid?: string;
        storedUnderUid?: string;
        storedUnderDefId?: string;
        counters?: number;
        reason: string;
    };
}

/** 怨灵捕手总部：记录/消费下个回合额外出牌选择。 */
export interface WraithrustlersHqBonusUpdatedEvent extends GameEvent<typeof SU_EVENTS.WRAITHRUSTLERS_HQ_BONUS_UPDATED> {
    payload: {
        playerId: PlayerId;
        pending: boolean;
        reason: string;
    };
}

/** 调整暂存牌上的计数器。返时者用它表达停滞指示物增减。 */
export interface StoredCardCounterChangedEvent extends GameEvent<typeof SU_EVENTS.STORED_CARD_COUNTER_CHANGED> {
    payload: {
        playerId: PlayerId;
        cardUid: string;
        delta: number;
        reason: string;
    };
}

/** 从暂存区释放一张卡牌，通常紧接着被打出。 */
export interface StoredCardReleasedEvent extends GameEvent<typeof SU_EVENTS.STORED_CARD_RELEASED> {
    payload: {
        playerId: PlayerId;
        cardUid: string;
        reason: string;
        destination?: 'hand' | 'discard' | 'deck';
    };
}

/** 手牌洗入牌库 */
export interface HandShuffledIntoDeckEvent extends GameEvent<typeof SU_EVENTS.HAND_SHUFFLED_INTO_DECK> {
    payload: {
        playerId: PlayerId;
        /** 洗入后的牌库 uid 列表（确定性） */
        newDeckUids: string[];
        reason: string;
    };
}

/** 疯狂卡抽取事件 */
export interface MadnessDrawnEvent extends GameEvent<typeof SU_EVENTS.MADNESS_DRAWN> {
    payload: {
        playerId: PlayerId;
        /** 抽取数量 */
        count: number;
        /** 生成的疯狂卡实例 UID 列表 */
        cardUids: string[];
        discardInstead?: boolean;
        reason: string;
    };
}

/** 疯狂卡返回事件 */
export interface MadnessReturnedEvent extends GameEvent<typeof SU_EVENTS.MADNESS_RETURNED> {
    payload: {
        playerId: PlayerId;
        cardUid: string;
        reason: string;
    };
}

/** Munchkin 怪物被击败：移出基地并按怪物奖励给玩家宝藏 */
export interface MunchkinMonsterDefeatedEvent extends GameEvent<typeof SU_EVENTS.MUNCHKIN_MONSTER_DEFEATED> {
    payload: {
        playerId: PlayerId;
        baseIndex: number;
        monsterUid: string;
        /** 可选快照；reducer 以场上实际怪物为准，缺场上怪物时不生效 */
        monsterDefId?: string;
        /** 预分配宝藏实例 UID；不足时 reducer 用 nextUid 补足 */
        treasureUids?: string[];
        /** 骚乱的全怪物摧毁分支不产生宝藏奖励。 */
        suppressTreasureReward?: boolean;
        /** A barred hand reward is still taken from the treasure deck but goes to discard. */
        discardTreasureReward?: boolean;
        /** 斩杀：击败奖励进入手牌后，为这些宝藏逐张发放即时额外出牌机会。 */
        grantTreasureExtraPlay?: boolean;
        reason: string;
    };
}

/** 从公共怪物牌库将一张怪物打到基地。 */
export interface MunchkinMonsterPlayedEvent extends GameEvent<typeof SU_EVENTS.MUNCHKIN_MONSTER_PLAYED> {
    payload: {
        playerId: PlayerId;
        baseIndex: number;
        monsterDefId: string;
        monsterUid: string;
        reason: string;
    };
}

/** 临时控制一个怪物；回合结束时由归约器恢复原控制状态。 */
export interface MunchkinMonsterControlChangedEvent extends GameEvent<typeof SU_EVENTS.MUNCHKIN_MONSTER_CONTROL_CHANGED> {
    payload: {
        playerId: PlayerId;
        baseIndex: number;
        monsterUid: string;
        fromControllerId?: PlayerId;
        toControllerId?: PlayerId;
        temporaryUntilTurnEnd?: boolean;
        reason: string;
    };
}

/** Munchkin 公共宝藏牌库抽宝藏到玩家手牌。 */
export interface MunchkinTreasuresDrawnEvent extends GameEvent<typeof SU_EVENTS.MUNCHKIN_TREASURES_DRAWN> {
    payload: {
        playerId: PlayerId;
        count: number;
        /** 预分配宝藏实例 UID；不足时 reducer 用 nextUid 补足 */
        treasureUids?: string[];
        discardInstead?: boolean;
        reason: string;
        sourcePlayerId?: PlayerId;
        sourceCardUid?: string;
        sourceDefId?: string;
        sourceControllerId?: PlayerId;
        sourceBaseIndex?: number;
    };
}

/** Munchkin 公共宝藏牌库顶牌进入公共宝藏弃牌堆。 */
export interface MunchkinTreasuresMilledEvent extends GameEvent<typeof SU_EVENTS.MUNCHKIN_TREASURES_MILLED> {
    payload: {
        count: number;
        reason: string;
        sourcePlayerId?: PlayerId;
        sourceCardUid?: string;
        sourceDefId?: string;
        sourceControllerId?: PlayerId;
        sourceBaseIndex?: number;
    };
}

/** Munchkin 公共宝藏弃牌堆中的一张宝藏进入玩家手牌。 */
export interface MunchkinTreasureRecoveredFromDiscardEvent extends GameEvent<typeof SU_EVENTS.MUNCHKIN_TREASURE_RECOVERED_FROM_DISCARD> {
    payload: {
        playerId: PlayerId;
        defId: string;
        /** 预分配宝藏实例 UID；缺失时 reducer 用 nextUid 生成。 */
        treasureUid?: string;
        discardInstead?: boolean;
        reason: string;
        sourcePlayerId?: PlayerId;
        sourceCardUid?: string;
        sourceDefId?: string;
        sourceControllerId?: PlayerId;
        sourceBaseIndex?: number;
    };
}

/** Munchkin 公共宝藏牌库检索：指定宝藏进入玩家手牌，剩余宝藏牌库按提供顺序重洗。 */
export interface MunchkinTreasureFoundFromDeckEvent extends GameEvent<typeof SU_EVENTS.MUNCHKIN_TREASURE_FOUND_FROM_DECK> {
    payload: {
        playerId: PlayerId;
        defId: string;
        deckIndex: number;
        /** 预分配宝藏实例 UID；缺失时 reducer 用 nextUid 生成。 */
        treasureUid?: string;
        /** 移除所选宝藏后的牌库顺序。 */
        shuffledDeckDefIds: string[];
        discardInstead?: boolean;
        reason: string;
        sourcePlayerId?: PlayerId;
        sourceCardUid?: string;
        sourceDefId?: string;
        sourceControllerId?: PlayerId;
        sourceBaseIndex?: number;
    };
}

/** Munchkin 基地计分后：展示待分发的宝藏奖励，但暂不进入任何玩家手牌。 */
export interface MunchkinTreasureRewardRevealedEvent extends GameEvent<typeof SU_EVENTS.MUNCHKIN_TREASURE_REWARD_REVEALED> {
    payload: {
        baseIndex: number;
        baseDefId: string;
        baseInstanceId?: string;
        count: number;
        eligiblePlayerIds: PlayerId[];
        nextRecipientIndex?: number;
        treasureUids?: string[];
        reason: string;
    };
}

/** Munchkin 基地计分后：玩家从已展示、未分发的宝藏里拿走一张。 */
export interface MunchkinTreasureRewardClaimedEvent extends GameEvent<typeof SU_EVENTS.MUNCHKIN_TREASURE_REWARD_CLAIMED> {
    payload: {
        playerId: PlayerId;
        treasureUid: string;
        discardInstead?: boolean;
        reason: string;
        sourcePlayerId?: PlayerId;
        sourceCardUid?: string;
        sourceDefId?: string;
        sourceControllerId?: PlayerId;
        sourceBaseIndex?: number;
    };
}

/** Munchkin 基地计分后：按战利品顺序分发剩余已展示宝藏并清理 pending 状态。 */
export interface MunchkinTreasureRewardDistributedEvent extends GameEvent<typeof SU_EVENTS.MUNCHKIN_TREASURE_REWARD_DISTRIBUTED> {
    payload: {
        reason: string;
        baseIndex?: number;
        baseInstanceId?: string;
    };
}

/** Munchkin 公共宝藏牌库重洗；用于探宝棒等把隐藏宝藏弃牌堆洗回牌库的效果。 */
export interface MunchkinTreasureDeckShuffledEvent extends GameEvent<typeof SU_EVENTS.MUNCHKIN_TREASURE_DECK_SHUFFLED> {
    payload: {
        deckDefIds: string[];
        cardUid: string;
        defId: string;
        ownerId: PlayerId;
        reason: string;
        sourcePlayerId?: PlayerId;
        sourceCardUid?: string;
        sourceDefId?: string;
        sourceControllerId?: PlayerId;
        sourceBaseIndex?: number;
    };
}

/** Munchkin 宝藏回到公共宝藏牌库底；不是玩家个人牌库。 */
export interface MunchkinTreasureToDeckBottomEvent extends GameEvent<typeof SU_EVENTS.MUNCHKIN_TREASURE_TO_DECK_BOTTOM> {
    payload: {
        cardUid: string;
        defId: string;
        ownerId: PlayerId;
        reason: string;
        sourcePlayerId?: PlayerId;
        sourceCardUid?: string;
        sourceDefId?: string;
        sourceControllerId?: PlayerId;
        sourceBaseIndex?: number;
    };
}

/** 基地牌库重排事件（巫师学院等能力） */
export interface BaseDeckReorderedEvent extends GameEvent<typeof SU_EVENTS.BASE_DECK_REORDERED> {
    payload: {
        /** 重排后的基地牌库顶部 defId 列表（按顺序） */
        topDefIds: string[];
        reason: string;
    };
}

/** 展示手牌事件（外星人 Probe / 密大 Book of Iter 等能力） */
export interface RevealHandEvent extends GameEvent<typeof SU_EVENTS.REVEAL_HAND> {
    payload: {
        /** 被查看的玩家（单人或多人） */
        targetPlayerId: string | string[];
        /** 查看者（'all' = 所有人，PlayerId = 指定玩家） */
        viewerPlayerId: string | 'all';
        /** 被展示的卡牌列表 */
        cards: { uid: string; defId: string }[];
        /** 触发展示的玩家（viewerPlayerId='all' 时由此玩家关闭展示） */
        sourcePlayerId?: string;
        /** 触发原因 */
        reason: string;
    };
}

/** 展示牌库顶事件（外星人 Scout Ship 等能力） */
export interface RevealDeckTopEvent extends GameEvent<typeof SU_EVENTS.REVEAL_DECK_TOP> {
    payload: {
        /** 牌库所有者（单人或多人） */
        targetPlayerId: string | string[];
        /** 查看者（'all' = 所有人，PlayerId = 指定玩家） */
        viewerPlayerId: string | 'all';
        /** 牌库顶卡牌 */
        cards: { uid: string; defId: string }[];
        /** 展示数量 */
        count: number;
        /** 触发展示的玩家（viewerPlayerId='all' 时由此玩家关闭展示） */
        sourcePlayerId?: string;
        /** 触发原因 */
        reason: string;
    };
}

/** 见证牌库被查看 / 展示 / 检索事件（用于“每回合第一次检查牌库”类能力） */
export interface DeckInspectedEvent extends GameEvent<typeof SU_EVENTS.DECK_INSPECTED> {
    payload: {
        /** 被查看的牌库拥有者 */
        targetPlayerId: string | string[];
        /** 实际进行查看/检索的玩家 */
        inspectorPlayerId: PlayerId;
        /** 本次见证到的牌数 */
        count: number;
        /** 触发原因 */
        reason: string;
    };
}

/** 临时力量修正事件（回合结束自动清零） */
export interface TempPowerAddedEvent extends GameEvent<typeof SU_EVENTS.TEMP_POWER_ADDED> {
    payload: {
        minionUid: string;
        baseIndex: number;
        amount: number;
        reason: string;
        sourcePlayerId?: PlayerId;
        sourceCardUid?: string;
        sourceDefId?: string;
        sourceControllerId?: PlayerId;
        sourceBaseIndex?: number;
        /** 少尉重定向时阻止同一替换效果再次处理该事件。 */
        skipEnsignRedirect?: boolean;
    };
}

/** 临时玩家-基地总力量修正事件（回合开始自动清零） */
export interface TempBasePowerModifiedEvent extends GameEvent<typeof SU_EVENTS.TEMP_BASE_POWER_MODIFIED> {
    payload: {
        scope?: 'opposingMinionsUntilTurnStart';
        playerId: PlayerId;
        baseIndex: number;
        baseInstanceId?: string;
        amount: number;
        reason: string;
    };
}

/** 永久力量修正事件（非指示物，不可移动/转移） */
export interface PermanentPowerAddedEvent extends GameEvent<typeof SU_EVENTS.PERMANENT_POWER_ADDED> {
    payload: {
        minionUid: string;
        baseIndex: number;
        amount: number;
        reason: string;
        expiresOnTurnNumber?: number;
        expiresOnPlayerId?: PlayerId;
        expiresAtTurnEnd?: boolean;
        sourcePlayerId?: PlayerId;
        sourceCardUid?: string;
        sourceDefId?: string;
        sourceControllerId?: PlayerId;
        sourceBaseIndex?: number;
        /** 少尉重定向时阻止同一替换效果再次处理该事件。 */
        skipEnsignRedirect?: boolean;
    };
}

/** 取消未来回退的永久力量修正记录，不直接修改当前力量 */
export interface TimedPowerModifierCancelledEvent extends GameEvent<typeof SU_EVENTS.TIMED_POWER_MODIFIER_CANCELLED> {
    payload: {
        minionUid: string;
        reason: string;
    };
}

/** 临界点临时修正事件（回合结束自动清零） */
export interface BreakpointModifiedEvent extends GameEvent<typeof SU_EVENTS.BREAKPOINT_MODIFIED> {
    payload: {
        baseIndex: number;
        baseInstanceId?: string;
        delta: number;
        reason: string;
    };
}

/** 基地运行时 metadata 更新事件 */
export interface BaseMetadataUpdatedEvent extends GameEvent<typeof SU_EVENTS.BASE_METADATA_UPDATED> {
    payload: {
        baseIndex: number;
        baseInstanceId?: string;
        metadataUpdate: Record<string, unknown>;
        reason: string;
    };
}

/** 本回合禁止某玩家再次打出某个行动 defId */
export interface ActionDefBlockedThisTurnEvent extends GameEvent<typeof SU_EVENTS.ACTION_DEF_BLOCKED_THIS_TURN> {
    payload: {
        playerId: PlayerId;
        defId: string;
        reason: string;
    };
}

/** 基地能力压制事件（直到压制者的下个回合开始） */
export interface BaseAbilitySuppressedEvent extends GameEvent<typeof SU_EVENTS.BASE_ABILITY_SUPPRESSED> {
    payload: {
        baseIndex: number;
        suppressorPlayerId: PlayerId;
        reason: string;
        sourcePlayerId?: PlayerId;
        sourceCardUid?: string;
        sourceDefId?: string;
        sourceControllerId?: PlayerId;
        sourceBaseIndex?: number;
    };
}

/** 主动基地能力已使用事件 */
export interface BaseAbilityUsedEvent extends GameEvent<typeof SU_EVENTS.BASE_ABILITY_USED> {
    payload: {
        playerId: PlayerId;
        baseIndex: number;
        baseDefId: string;
    };
}

export interface MinionPlayEffectQueuedEvent extends GameEvent<typeof SU_EVENTS.MINION_PLAY_EFFECT_QUEUED> {
    payload: {
        playerId: PlayerId;
        effect: 'addPowerCounter' | 'addTempPower' | 'grantExtraActionForPlayedMinion';
        amount: number;
        reason?: string;
    };
}

export interface MinionPlayEffectConsumedEvent extends GameEvent<typeof SU_EVENTS.MINION_PLAY_EFFECT_CONSUMED> {
    payload: { playerId: PlayerId };
}

export interface ScoringEligibleBasesLockedEvent extends GameEvent<typeof SU_EVENTS.SCORING_ELIGIBLE_BASES_LOCKED> {
    payload: { baseIndices: number[] };
}

export interface BeforeScoringTriggeredEvent extends GameEvent<typeof SU_EVENTS.BEFORE_SCORING_TRIGGERED> {
    payload: { baseIndex: number; baseDefId?: string };
}

export interface BeforeScoringClearedEvent extends GameEvent<typeof SU_EVENTS.BEFORE_SCORING_CLEARED> {
    payload: Record<string, never>;
}

export interface WhenScoringTriggeredEvent extends GameEvent<typeof SU_EVENTS.WHEN_SCORING_TRIGGERED> {
    payload: { baseIndex: number; baseDefId?: string };
}

export interface WhenScoringClearedEvent extends GameEvent<typeof SU_EVENTS.WHEN_SCORING_CLEARED> {
    payload: Record<string, never>;
}

export interface AfterScoringTriggeredEvent extends GameEvent<typeof SU_EVENTS.AFTER_SCORING_TRIGGERED> {
    payload: { baseIndex: number; baseDefId?: string };
}

export interface AfterScoringClearedEvent extends GameEvent<typeof SU_EVENTS.AFTER_SCORING_CLEARED> {
    payload: Record<string, never>;
}

/** 卡牌能力压制事件（直到压制者的下个回合开始） */
export interface CardSuppressedEvent extends GameEvent<typeof SU_EVENTS.CARD_SUPPRESSED> {
    payload: {
        cardUid: string;
        baseIndex: number;
        suppressorPlayerId: PlayerId;
        cardType: 'minion' | 'ongoing' | 'attached' | 'titan';
        reason: string;
        sourcePlayerId?: PlayerId;
        sourceCardUid?: string;
        sourceDefId?: string;
        sourceControllerId?: PlayerId;
        sourceBaseIndex?: number;
    };
}

/** 卡牌能力压制事件（直到当前回合结束，用于 Munchkin 麻痹药水等群体压制效果） */
export interface CardsSuppressedUntilTurnEndEvent extends GameEvent<typeof SU_EVENTS.CARDS_SUPPRESSED_UNTIL_TURN_END> {
    payload: {
        cardUids: string[];
        baseIndex: number;
        reason: string;
        sourcePlayerId?: PlayerId;
        sourceCardUid?: string;
        sourceDefId?: string;
        sourceControllerId?: PlayerId;
        sourceBaseIndex?: number;
    };
}

/** 基地牌库洗混事件 */
export interface BaseDeckShuffledEvent extends GameEvent<typeof SU_EVENTS.BASE_DECK_SHUFFLED> {
    payload: {
        /** 洗混后的基地牌库 defId 列表（确定性） */
        newBaseDeckDefIds: string[];
        reason: string;
        /** 显式指定新的基地弃牌堆内容；用于非计分换基地等需要同步修正 discard 的场景 */
        newBaseDiscardDefIds?: string[];
        /**
         * 是否将 baseDiscard 一并清空。
         * 用于“基地牌库见底 → 将弃牌堆洗回牌库”的确定性归约。
         */
        clearBaseDiscard?: boolean;
    };
}

/** special 能力限制组使用记录事件 */
export interface SpecialLimitUsedEvent extends GameEvent<typeof SU_EVENTS.SPECIAL_LIMIT_USED> {
    payload: {
        playerId: PlayerId;
        baseIndex: number;
        /** 限制组标识（如 'ninja_special'） */
        limitGroup: string;
        /** 触发的能力 defId */
        abilityDefId: string;
    };
}

export interface DiscardAbilityUsedEvent extends GameEvent<typeof SU_EVENTS.DISCARD_ABILITY_USED> {
    payload: {
        playerId: PlayerId;
        sourceId: string;
    };
}

/** 标记：某张 special 需要在本回合该基地计分后触发 */
export interface SpecialAfterScoringArmedEvent extends GameEvent<typeof SU_EVENTS.SPECIAL_AFTER_SCORING_ARMED> {
    payload: {
        sourceDefId: string;
        playerId: PlayerId;
        baseIndex: number;
        /** 卡牌 UID（用于后续执行时的上下文） */
        cardUid: string;
        // 随从快照（可选）：用于计分后随从已离场的场景（如 giant_ant_we_are_the_champions）
        minionSnapshots?: Array<{
            uid: string;
            defId: string;
            baseIndex: number;
            counterAmount: number;
        }>;
        metadata?: Record<string, unknown>;
    };
}

/** 将基地上的怪物放回公共怪物牌库底，不触发击败奖励。 */
export interface MunchkinMonsterToDeckBottomEvent extends GameEvent<typeof SU_EVENTS.MUNCHKIN_MONSTER_TO_DECK_BOTTOM> {
    payload: {
        baseIndex: number;
        monsterUid: string;
        monsterDefId: string;
        reason: string;
        sourcePlayerId?: PlayerId;
        sourceCardUid?: string;
        sourceDefId?: string;
        sourceControllerId?: PlayerId;
        sourceBaseIndex?: number;
    };
}

/** 清理：某条计分后 special 标记已消费 */
export interface SpecialAfterScoringConsumedEvent extends GameEvent<typeof SU_EVENTS.SPECIAL_AFTER_SCORING_CONSUMED> {
    payload: {
        sourceDefId: string;
        playerId: PlayerId;
        baseIndex: number;
        cardUid?: string;
    };
}

export interface ActionReturnToHandOptionArmedEvent extends GameEvent<typeof SU_EVENTS.ACTION_RETURN_TO_HAND_OPTION_ARMED> {
    payload: {
        playerId: PlayerId;
        cardUid: string;
        defId: string;
        ownerId: PlayerId;
        reason: string;
    };
}

/** 能力执行反馈事件（纯 UI 提示，reducer 不处理） */
export interface AbilityFeedbackEvent extends GameEvent<typeof SU_EVENTS.ABILITY_FEEDBACK> {
    payload: {
        playerId: PlayerId;
        /** i18n key（在 game-smashup namespace 下） */
        messageKey: string;
        /** i18n 插值参数 */
        messageParams?: Record<string, string | number>;
        /** 提示级别 */
        tone?: 'info' | 'warning';
    };
}

/** 持续效果/触发器激活事件（纯 FX 动画，reducer 不处理） */
export interface AbilityTriggeredEvent extends GameEvent<typeof SU_EVENTS.ABILITY_TRIGGERED> {
    payload: {
        /** 触发源卡牌 defId */
        sourceDefId: string;
        /** 触发时机 */
        timing: string;
        /** 触发发生的基地索引（可选） */
        baseIndex?: number;
    };
}
