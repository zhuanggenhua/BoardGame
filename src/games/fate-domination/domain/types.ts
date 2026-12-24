import type { Command, GameEvent, GameOverResult, PlayerId } from '../../../engine/types';
import type { CopyExecutionContext, MovementMode } from '../../../engine/primitives';
import type { FateDefeatMarker, FateRuleState } from './mechanics';

export const FATE_DOMINATION_COMMANDS = {
    SELECT_MASTER: 'SELECT_MASTER',
    SELECT_SERVANT: 'SELECT_SERVANT',
    DEPLOY_MASTER: 'DEPLOY_MASTER',
    SELECT_ATTACK_CARD: 'SELECT_ATTACK_CARD',
    CONFIRM_ATTACK: 'CONFIRM_ATTACK',
    INSPECT_CARD: 'INSPECT_CARD',
    ADVANCE_PHASE: 'ADVANCE_PHASE',
    MOVE_PLAYER: 'MOVE_PLAYER',
    PASS_ACTION: 'PASS_ACTION',
    RESOLVE_LOCATION: 'RESOLVE_LOCATION',
    PLAY_SKILL: 'PLAY_SKILL',
    SET_AUTO_ABILITY: 'SET_AUTO_ABILITY',
    USE_COMMAND_SPELL: 'USE_COMMAND_SPELL',
    USE_TOKIOMI_ITEM: 'USE_TOKIOMI_ITEM',
    USE_RIN_GEM: 'USE_RIN_GEM',
} as const;

export type FateDominationCommandType = typeof FATE_DOMINATION_COMMANDS[keyof typeof FATE_DOMINATION_COMMANDS];
export type FatePhase = 'preparation' | 'outpost' | 'action' | 'battle' | 'complete';
export type LocationId = 'workshop' | 'miyama' | 'shinto' | 'recon';
export const FATE_BATTLE_LOCATION_ORDER: readonly LocationId[] = ['miyama', 'shinto', 'recon'];
export type SourceStatus = 'verified' | 'partial' | 'unverified';

export interface AttackCardDefinition {
    id: string;
    name: string;
    kind: 'attack' | 'skill';
    assetPath: string;
    manaCost: number;
    basePower: number;
    sourceStatus: SourceStatus;
    effectSummary?: string;
    type?: string;
    cost?: number;
    power?: number;
    desc?: string;
}

export interface CardInstance {
    id: string;
    definitionId: string;
    /** 复制/代理卡牌保留来源，不改变实例 UID 或打印定义。 */
    provenance?: {
        sourceCardId?: string;
        sourceDefinitionId?: string;
        copyContext?: CopyExecutionContext;
    };
}

export interface MasterDefinition {
    id: string;
    name: string;
    assetPath: string;
    sourceStatus: SourceStatus;
    implementationStatus?: 'in-progress';
    initMana?: number;
    manaLimit?: number;
    initialCommandSpells?: number;
    skills?: SkillDefinition[];
    ascensionSkill?: SkillDefinition;
}

export interface ServantDefinition {
    id: string;
    name: string;
    assetPath: string;
    skillAssetPaths: string[];
    sourceStatus: SourceStatus;
    implementationStatus?: 'in-progress';
    class?: string;
    trueName?: string;
    deck?: string[];
    skillCards?: SkillDefinition[];
}

export interface SkillDefinition {
    id: string;
    name: string;
    type?: string;
    cost?: number;
    req?: number;
    power?: number;
    desc?: string;
    isMasterSkill?: boolean;
    oncePerGame?: boolean;
}

export interface SituationCardDefinition {
    id: string;
    name: string;
    assetPath: string;
    printedMana: number;
    sourceStatus: SourceStatus;
    effectSummary?: string;
    climax?: boolean;
}

export interface EventCardDefinition {
    id: string;
    name: string;
    assetPath: string;
    victoryPoints: number;
    sourceStatus: SourceStatus;
    effectSummary?: string;
    type?: string;
    desc?: string;
}

export interface PlayerState {
    /** Derived transport projection only; authoritative core never writes this field. */
    publicView?: { servantClass?: string; power: number; handCount: number; deckCount: number; discardCount: number; playedCards: CardInstance[]; playedSkills: Array<{id:string;name:string;assetPath:string}>; skillCards:Array<{id:string;name:string;assetPath:string}|null> };
    id: PlayerId;
    masterId: string;
    servantId: string;
    /** 独立选角命令明确选中的身份，首轮确认时与系统预览区分。 */
    manualIdentitySelection?: Partial<Record<'masterId' | 'servantId', true>>;
    /** 本人数字辅助偏好；关闭只影响后续自动提交，不撤销已生效的能力。 */
    autoAbilityPreferences?: Record<string, boolean>;
    /** 房主开启随机选角时分配给该玩家的御主候选池（仅本人可见）。 */
    masterDraftPool?: string[];
    /** 房主开启随机选角时分配给该玩家的从者候选池（仅本人可见）。 */
    servantDraftPool?: string[];
    locationId: LocationId | null;
    deploymentSlot: number | null;
    secondaryDeploymentSlot?: number;
    mana: number;
    /** 本回合实际到账的魔力，不因后续消费减少。 */
    manaGainedThisRound?: number;
    blackMudActive?: boolean;
    corruptedGrailActive?: boolean;
    victoryPoints: number;
    commandSpells: number;
    burnMarkers?: number;
    shinjiBookUsed?: boolean;
    tokiomiGemActive?: boolean;
    rinGems?: number;
    rinGemUses?: Partial<Record<'mana' | 'gandr' | 'redraw', number>>;
    rinFirstRoundSealUsed?: boolean;
    rinManaSealDebt?: number;
    hand: CardInstance[];
    selectedAttackIds: string[];
    selectedFaceDownIds: string[];
    faceDownAttackIds: string[];
    gateTraits?: string[];
    forcedRevealedHand: CardInstance[];
    activeAttackIds: string[];
    discard: CardInstance[];
    deck: CardInstance[];
    mercuryDeck?: CardInstance[];
    mercuryDeckCount?: number;
    attackPowerBonuses?: Record<string, number>;
    waterAttackTypes?: Record<string, '力量' | '迅捷'>;
    /** 已被移出技能区的技能，由明确规则效果按原实例归还。 */
    removedSkills?: SkillDefinition[];
    ruleBreakerUsed?: boolean;
    ignoreDefeatThisRound?: boolean;
    hasPassedAction: boolean;
    eliminated: boolean;
    defeatMarkers: FateDefeatMarker[];
    /** 上一回合在战场战败，用于跨回合技能。 */
    lostPreviousBattle?: boolean;
    eliminationProtectionUsed: boolean;
    heavenDressMetPlayerIds?: PlayerId[];
    heavenDressEliminated?: boolean;
    nemesisPlayerId?: PlayerId;
    collapseActive?: boolean;
    collapseDraw?: { id: string; name: string; assetPath: string; attack: boolean };
    isRevealed: boolean;
    activeSkills: string[];
    /** 技能最近一次作为攻击加入本局面时所在回合。用于区分跨轮残留与本轮出牌。 */
    activeSkillRounds?: Record<string, number>;
    usedAbilityIds: string[];
    revealedSkillIds: string[];
    normalAttackPlayed: boolean;
    normalMoveCompleted: boolean;
    /** 本轮曾明置打出或加入特殊属性攻击，牌离场后仍保留该事实。 */
    playedSpecialAttackThisRound?: boolean;
    /** 本轮是否曾明置打出攻击；旧快照缺失时不能推断已经关闭的牌。 */
    playedFaceUpAttackThisRound?: boolean;
    /** 无限剑制首次生效的回合，用于在该场战斗结束时回收从者攻击牌。 */
    unlimitedBladeWorksActivatedRound?: number;
    /** 黄蔷薇暂时移除的技能。来源被淘汰时按记录归还给原持有者。 */
    yellowRoseRemovedSkills?: Array<{ targetPlayerId: PlayerId; skill: SkillDefinition }>;
    piercingSpearPlays?: number;
    /** 调查选择放回牌库后，下一回合不能再使用调查。 */
    investigationBlockedRound?: number;
    /** 本回合通过王之军势等创造并激活的临时卡牌实例ID；回合结束自动清除不进弃牌堆。 */
    temporaryAttackIds?: string[];
    skills: SkillDefinition[];
}

export interface BattlefieldState {
    id: LocationId;
    label: string;
    movementCost: number;
    terrainPower: number;
    competitionVictoryPoints: number;
    capacity: number | null;
    playerIds: PlayerId[];
    eventCards: EventCardDefinition[];
}

export interface FateBattlefieldAttack {
    playerId: PlayerId;
    skillId: string;
    locationId: 'miyama' | 'shinto';
    /** 落在战场的回合。旧存档缺失时按未知来源处理。 */
    placedRound?: number;
}

export interface BattleResult {
    playerId: PlayerId;
    locationId: LocationId;
    power: number;
    eventVictoryPoints: number;
    competitionVictoryPoints: number;
    totalVictoryPoints: number;
    commandSpellVictoryPoints?: number;
    nemesisVictoryPoints?: number;
    status: 'representative-win' | 'recon' | 'deferred';
}

export interface FatePublicBattleLocationSnapshot {
    outcome: 'win' | 'tie' | 'recon' | 'no-winner';
    winnerPlayerIds: PlayerId[];
    eventCardIds: string[];
    battlefieldAttacks: FateBattlefieldAttack[];
    participants: Array<{
        playerId: PlayerId;
        masterId: string;
        servantId?: string;
        deploymentSlot: number | null;
        secondaryDeploymentSlot?: number;
        defeated: boolean;
        /** 未参与战力比较时为 null。 */
        power: number | null;
        powerBreakdown?: { cards: number; terrain: number; environment: number; modifier: number; total: number };
        playedCards: CardInstance[];
        playedSkills: NonNullable<PlayerState['publicView']>['playedSkills'];
    }>;
}

export interface FateBattleScoreChange {
    previousTotal: number;
    locationDelta: number;
    adjustmentDelta: number;
    delta: number;
    total: number;
    roundPenalty?: number;
}

export interface PendingChoice {
    kind: 'identity' | 'location' | 'attack-cards' | 'battle' | null;
    playerId?: PlayerId;
    minimum?: number;
    maximum?: number;
}

export type FateBattleResolutionStep = 'locations' | 'awards' | 'after-battle' | 'cleanup';

export interface FateBattleResolutionState {
    frameId: string;
    round: number;
    locationIds: LocationId[];
    resolvedLocationIds: LocationId[];
    step: FateBattleResolutionStep;
}

export interface FateGameResult extends GameOverResult {
    victoryCondition?: 'excalibur' | 'miyama-tiebreak';
}

export interface FateDominationCore {
    /** 道具使用事实按回合轮次清理；道具身份和使用者均为公开信息。 */
    tokiomiItems?: Record<PlayerId, Partial<Record<FateTokiomiItem, PlayerId>>>;
    /** Public transport projection: hidden zones expose counts, never card identities. */
    publicView?: { shintoEventCount: number; canViewHiddenShinto?: boolean };
    gameId: 'fate-domination';
    round: number;
    phase: FatePhase;
    currentPlayerId: PlayerId;
    playerIds: PlayerId[];
    players: Record<PlayerId, PlayerState>;
    battlefield: Record<LocationId, BattlefieldState>;
    battlefieldAttacks?: FateBattlefieldAttack[];
    situation: SituationCardDefinition;
    miyamaEvent: EventCardDefinition;
    shintoEventFaceDown: boolean;
    /** Actual remaining ordinary situations. Absent only in legacy snapshots. */
    situationDeck?: SituationCardDefinition[];
    situationDeckCount: number;
    eventDeckCount: number;
    eventDiscardCount: number;
    pendingChoice: PendingChoice;
    battleResult: BattleResult | null;
    actionNotice: string;
    turnOrder: PlayerId[];
    phaseCompletedPlayerIds: PlayerId[];
    /** Players whose round-one starting hand already exists, including legacy save migrations. */
    initialAttackHandDealtPlayerIds?: PlayerId[];
    currentTurnIndex: number;
    actionLimit: number;
    actionCount: number;
    resolvedLocations: LocationId[];
    resolvedResults: BattleResult[];
    eventDeck: EventCardDefinition[];
    eventDiscard: EventCardDefinition[];
    currentEvents: Record<'miyama' | 'shinto', EventCardDefinition[]>;
    /** 规则事实：持续限制、保护、战力修正、延迟与复制代理。 */
    ruleState: FateRuleState;
    /** 业务层的战斗结算帧事实；与 sys.resolution 的系统帧一一对应。 */
    battleResolution?: FateBattleResolutionState;
    gameResult?: FateGameResult;
}

export type SelectMasterCommand = Command<'SELECT_MASTER', { masterId: string }>;
export type SelectServantCommand = Command<'SELECT_SERVANT', { servantId: string }>;
export type DeployMasterCommand = Command<'DEPLOY_MASTER', { locationId: LocationId; deploymentSlot?:number|null }>;
export type SelectAttackCardCommand = Command<'SELECT_ATTACK_CARD', { cardId: string; faceDown?: boolean }>;
export type ConfirmAttackCommand = Command<'CONFIRM_ATTACK', {
    /** Omitted together only for legacy replay clients. New clients submit one complete local draft. */
    cardIds?: string[];
    faceDownIds?: string[];
    round?: number;
    removeBurn?: boolean;
    gateTraits?: string[];
}>;
export type InspectCardCommand = Command<'INSPECT_CARD', { cardId: string }>;
export type AdvancePhaseCommand = Command<'ADVANCE_PHASE', { identities?: { masterId: string; servantId: string } }>;
export type MovePlayerCommand = Command<'MOVE_PLAYER', { locationId: LocationId }>;
export type PassActionCommand = Command<'PASS_ACTION', Record<string, never>>;
export type ResolveLocationCommand = Command<'RESOLVE_LOCATION', { locationId: LocationId }>;
export type PlaySkillCommand = Command<'PLAY_SKILL', { skillId: string; targetPlayerId?: PlayerId; targetLocationId?: LocationId; targetCardId?: string; powerCardId?: string; replacementCardId?: string; playMercury?: boolean; amount?: number; waterCards?: Array<{cardId:string;type:'力量'|'迅捷'}>; abilityMode?: 'yellow-rose' }>;
export type SetAutoAbilityCommand = Command<'SET_AUTO_ABILITY', { abilityId: string; enabled: boolean }>;

export type UseCommandSpellCommand = Command<'USE_COMMAND_SPELL', { effect: 'mana' | 'battle' | 'move'; targetLocationId?: LocationId }>;
export type FateTokiomiItem = 'mercury-sword' | 'grimoire' | 'gem' | 'mana-meter';
export type UseRinGemCommand = Command<'USE_RIN_GEM', { option: 'mana' | 'gandr' | 'redraw'; cardIds?: string[] }>;
export type UseTokiomiItemCommand = Command<'USE_TOKIOMI_ITEM', { ownerId: PlayerId; item: FateTokiomiItem; cardId?: string; deploymentSlot?: number }>;

export type FateDominationCommand =
    | SetAutoAbilityCommand
    | UseTokiomiItemCommand
    | UseRinGemCommand
    | UseCommandSpellCommand
    | SelectMasterCommand
    | SelectServantCommand
    | DeployMasterCommand
    | SelectAttackCardCommand
    | ConfirmAttackCommand
    | InspectCardCommand
    | AdvancePhaseCommand
    | MovePlayerCommand
    | PassActionCommand
    | ResolveLocationCommand
    | PlaySkillCommand;
    
    

export type FateDominationCommandMap = {
    SET_AUTO_ABILITY: SetAutoAbilityCommand['payload'];
    USE_TOKIOMI_ITEM: UseTokiomiItemCommand['payload'];
    USE_RIN_GEM: UseRinGemCommand['payload'];
    SELECT_MASTER: SelectMasterCommand['payload'];
    SELECT_SERVANT: SelectServantCommand['payload'];
    DEPLOY_MASTER: DeployMasterCommand['payload'];
    SELECT_ATTACK_CARD: SelectAttackCardCommand['payload'];
    CONFIRM_ATTACK: ConfirmAttackCommand['payload'];
    INSPECT_CARD: InspectCardCommand['payload'];
    ADVANCE_PHASE: AdvancePhaseCommand['payload'];
    MOVE_PLAYER: MovePlayerCommand['payload'];
    PASS_ACTION: PassActionCommand['payload'];
    RESOLVE_LOCATION: ResolveLocationCommand['payload'];
    PLAY_SKILL: PlaySkillCommand['payload'];
    USE_COMMAND_SPELL: UseCommandSpellCommand['payload'];
};

export type MasterSelectedEvent = GameEvent<'MASTER_SELECTED', { playerId: PlayerId; masterId: string }>;
export type ServantSelectedEvent = GameEvent<'SERVANT_SELECTED', { playerId: PlayerId; servantId: string; deck?: CardInstance[] }>;
export type InitialAttackHandDealtEvent = GameEvent<'INITIAL_ATTACK_HAND_DEALT', { playerId: PlayerId; deck: CardInstance[]; mercuryDeck?: CardInstance[] }>;
export type MasterDeployedEvent = GameEvent<'MASTER_DEPLOYED', { playerId: PlayerId; locationId: LocationId; manaGain: number; deploymentSlot:number|null }>;
export type AttackCardSelectedEvent = GameEvent<'ATTACK_CARD_SELECTED', { playerId: PlayerId; cardId: string; selected: boolean; faceDown?: boolean }>;
export type FatePublicCardSnapshot = { id: string; name: string; assetPath: string };
export type AttacksConfirmedEvent = GameEvent<'ATTACKS_CONFIRMED', { playerId: PlayerId; cardIds: string[]; publicCards?: FatePublicCardSnapshot[]; power: number; manaSpent: number; faceDownIds?: string[]; revealHand?: boolean; gateTraits?: string[]; removeBurn?: boolean }>;
export type CardInspectedEvent = GameEvent<'CARD_INSPECTED', { playerId: PlayerId; cardId: string }>;
export type PhasePlayerFinishedEvent = GameEvent<'FATE_PHASE_PLAYER_FINISHED', { playerId: PlayerId; nextPlayerId: PlayerId }>;
export type PhaseAdvancedEvent = GameEvent<'PHASE_ADVANCED', { phase: FatePhase; round: number; currentPlayerId: PlayerId }>;
export type BattleResolvedEvent = GameEvent<'BATTLE_RESOLVED', {
    result: BattleResult;
    nextRound: number;
    /** 旧回放可能只保存代表性结果及下一轮。 */
    round?: number;
    frameId?: string;
    locationIds?: LocationId[];
    results?: BattleResult[];
    scoreChanges?: Record<PlayerId, FateBattleScoreChange>;
    rankingPlayerIds?: PlayerId[];
    sakuraActivations?: Array<{ playerId: PlayerId; blackMud: boolean; corruptedGrail: boolean }>;
    shinjiReplacements?: Array<{ playerId: PlayerId; servantId?: string; deck?: CardInstance[]; sakura?: true }>;
    gameResult?: FateGameResult;
    recycledAttackDecks?: Record<PlayerId, CardInstance[]>;
    recycledEventDeck?: EventCardDefinition[];
    eventDraw?: { drawn: EventCardDefinition[]; deck: EventCardDefinition[]; discard: EventCardDefinition[] };
}>;
export type BattleResolutionStartedEvent = GameEvent<'FATE_BATTLE_RESOLUTION_STARTED', {
    frameId: string;
    round: number;
    locationIds: LocationId[];
}>;
export type PlayerMovedEvent = GameEvent<'PLAYER_MOVED', {
    playerId: PlayerId;
    from: LocationId;
    to: LocationId;
    path: LocationId[];
    mode: MovementMode;
    manaSpent: number;
    shinjiManaGain?: number;
    claimBattlefieldTerrain?: true;
    abilityId?: string;
    context?: {
        allowAnyDestination?: boolean;
        ignoreEngagement?: boolean;
        free?: boolean;
        excludedLocations?: LocationId[];
    };
}>;
export type ActionPassedEvent = GameEvent<'ACTION_PASSED', { playerId: PlayerId; revealHand?: true }>;
export type LocationResolvedEvent = GameEvent<'LOCATION_RESOLVED', {
    locationId: LocationId;
    results: BattleResult[];
    shinjiSealLosses?: PlayerId[];
    noblePlayerIds?: PlayerId[];
    /** 旧回放可能缺少战区快照。 */
    round?: number;
    frameId?: string;
    snapshot?: FatePublicBattleLocationSnapshot;
}>;
export type SkillPlayedEvent = GameEvent<'SKILL_PLAYED', { playerId: PlayerId; skillId: string; manaSpent: number; targetPlayerId?: PlayerId; targetLocationId?: LocationId; targetCardId?: string }>;
export type FateAbilityUsedEvent = GameEvent<'FATE_ABILITY_USED', {playerId:PlayerId;skillId:string;usageKey?:string;manaSpent?:number}>;
export type FateRidingChoiceRequestedEvent = GameEvent<'FATE_RIDING_CHOICE_REQUESTED', {playerId:PlayerId;skillId:string;round:number;generation:string;frameId:string}>;
export type FateRidingCardsPlayedEvent = GameEvent<'FATE_RIDING_CARDS_PLAYED', {playerId:PlayerId;skillId:string;cardIds:string[];manaSpent:number}>;
export type FateWaterCardsPlayedEvent = GameEvent<'FATE_WATER_CARDS_PLAYED', {playerId:PlayerId;cards:Array<{cardId:string;type:'力量'|'迅捷'}>;manaSpent:number}>;
export type FateRuleBreakerUsedEvent = GameEvent<'FATE_RULE_BREAKER_USED', {playerId:PlayerId;targetPlayerId:PlayerId}>;
export type FateMedeaRuleBreakerRecoveredEvent = GameEvent<'FATE_MEDEA_RULE_BREAKER_RECOVERED', {playerId:PlayerId;skillId:string}>;
export type FateRoseExchangedEvent = GameEvent<'FATE_ROSE_EXCHANGED', {playerId:PlayerId;redId:string;yellowId:string;manaSpent:number}>;
export type FateYellowRoseSkillRemovedEvent = GameEvent<'FATE_YELLOW_ROSE_SKILL_REMOVED', {playerId:PlayerId;targetPlayerId:PlayerId;skillId:string}>;
export type FateSasakiFirstStrikeResolvedEvent = GameEvent<'FATE_SASAKI_FIRST_STRIKE_RESOLVED', {
    playerId: PlayerId;
    skillId: string;
    powerCardId: string;
    targetPlayerId?: PlayerId;
    targetCardId?: string;
}>;
export type FateArmyChoiceRequestedEvent = GameEvent<'FATE_ARMY_CHOICE_REQUESTED', {playerId:PlayerId;skillId:string;round:number;generation:string;frameId:string}>;
export type FateTemporaryAttacksCreatedEvent = GameEvent<'FATE_TEMPORARY_ATTACKS_CREATED', {playerId:PlayerId;skillId:string;cards:CardInstance[]}>;
export type FateChariotDrawnEvent = GameEvent<'FATE_CHARIOT_DRAWN', {playerId:PlayerId;skillId:string;round:number;generation:string;frameId:string;locationId:'miyama'|'shinto';targetId:string;offered:EventCardDefinition[];deck:EventCardDefinition[];discard:EventCardDefinition[]}>;
export type FateChariotResolvedEvent = GameEvent<'FATE_CHARIOT_RESOLVED', {playerId:PlayerId;locationId:'miyama'|'shinto';selected:EventCardDefinition;deck:EventCardDefinition[];discard:EventCardDefinition[]}>;
export type FateInvestigationViewedEvent = GameEvent<'FATE_INVESTIGATION_VIEWED', {playerId:PlayerId;targetPlayerId:PlayerId;skillId:string;round:number;generation:string;frameId:string;offered:CardInstance[]}>;
export type FateInvestigationResolvedEvent = GameEvent<'FATE_INVESTIGATION_RESOLVED', {playerId:PlayerId;targetPlayerId:PlayerId;round:number;cardId?:string}>;
export type FatePostBattleStartedEvent = GameEvent<'FATE_POST_BATTLE_STARTED', {round:number;frameId:string;recipients:PlayerId[];drains?:Array<{playerId:PlayerId;targets:Array<{playerId:PlayerId;max:number}>}>;angraDiscards?:Array<{playerId:PlayerId;winnerIds:PlayerId[];cardIds:string[]}>}>;
export type FatePostBattleSealChosenEvent = GameEvent<'FATE_POST_BATTLE_SEAL_CHOSEN', {playerId:PlayerId;restore:boolean}>;
export type FateZoukenDrainResolvedEvent = GameEvent<'FATE_ZOUKEN_DRAIN_RESOLVED', {playerId:PlayerId;targetPlayerId?:PlayerId;amount:number}>;
export type FateAngraCurseDiscardedEvent = GameEvent<'FATE_ANGRA_CURSE_DISCARDED', {playerId:PlayerId;cardIds:string[];winnerIds:PlayerId[];avengerCount:number;round:number;frameId:string}>;
export type FateAngraCurseResolvedEvent = GameEvent<'FATE_ANGRA_CURSE_RESOLVED', {playerId:PlayerId;winnerPlayerId?:PlayerId;amount:number}>;
export type FateManaGainedEvent = GameEvent<'FATE_MANA_GAINED', {playerId:PlayerId;amount:number;sourceId:string}>;
export type FateHeavenDressCheckedEvent = GameEvent<'FATE_HEAVEN_DRESS_CHECKED', {playerId:PlayerId;amount:number}>;
export type FateArtOfDeathRequestedEvent = GameEvent<'FATE_ART_OF_DEATH_REQUESTED', {playerId:PlayerId;skillId:string;round:number;frameId:string;terrain:number}>;
export type FateArtOfDeathResolvedEvent = GameEvent<'FATE_ART_OF_DEATH_RESOLVED', {playerId:PlayerId;skillId:string;choice:'score'|'mana';amount:number;terrain:number}>;
export type FateBlackMudRequestedEvent = GameEvent<'FATE_BLACK_MUD_REQUESTED', {playerId:PlayerId;round:number;frameId:string;canPay:boolean}>;
export type FateBlackMudResolvedEvent = GameEvent<'FATE_BLACK_MUD_RESOLVED', {playerId:PlayerId;use:boolean}>;
export type FateBattleScoreAdjustedEvent = GameEvent<'FATE_BATTLE_SCORE_ADJUSTED', {
    sourceId: string;
    changes: Array<{ playerId: PlayerId; amount: number }>;
}>;
export type FateCardsDrawnEvent = GameEvent<'FATE_CARDS_DRAWN', {playerId:PlayerId;drawn:CardInstance[];deck:CardInstance[];discard:CardInstance[];allowDuringUnlimitedBladeWorks?:boolean}>;
export type FateAvengersRecoveredEvent = GameEvent<'FATE_AVENGERS_RECOVERED', {playerId:PlayerId;cardIds:string[];asAttack:boolean}>;
export type FateMercuryDrawnEvent = GameEvent<'FATE_MERCURY_DRAWN', {playerId:PlayerId;drawn:CardInstance;deck:CardInstance[]}>;
export type FateTimeControlPlayedEvent = GameEvent<'FATE_TIME_CONTROL_PLAYED', {playerId:PlayerId;cardId:string}>;
export type FateOriginBulletHitEvent = GameEvent<'FATE_ORIGIN_BULLET_HIT', {playerId:PlayerId;targetPlayerId:PlayerId;cardId:string;manaLost:number}>;
export type FateQuadrupleSpeedEvent = GameEvent<'FATE_QUADRUPLE_SPEED', {playerId:PlayerId;closedCardId:string;originCardId:string}>;
export type FateMercuryPlayedEvent = GameEvent<'FATE_MERCURY_PLAYED', {playerId:PlayerId;cardId:string;manaSpent:number}>;
export type FateMercuryEffectEvent = GameEvent<'FATE_MERCURY_EFFECT', {playerId:PlayerId;cardId:string;effect:'slash'|'boil'}>;
export type FateAbilityUnimplementedEvent = GameEvent<'FATE_ABILITY_UNIMPLEMENTED', {
    playerId: PlayerId;
    skillId: string;
}>;
export type FateRuleModifierAttachedEvent = GameEvent<'FATE_RULE_MODIFIER_ATTACHED', { modifier: FateRuleState['modifiers'][number] }>;
export type FateRuleModifierRemovedEvent = GameEvent<'FATE_RULE_MODIFIER_REMOVED', { modifierId: string }>;
export type FateCopyProxyCreatedEvent = GameEvent<'FATE_COPY_PROXY_CREATED', { record: FateRuleState['copies'][number] }>;
export type FateDefeatDeclaredEvent = GameEvent<'FATE_DEFEAT_DECLARED', {
    playerId: PlayerId;
    sourceId?: string;
    direct: boolean;
    unpreventable?: boolean;
    markerId: string;
}>;
export type FateDefeatAppliedEvent = GameEvent<'FATE_DEFEAT_APPLIED', {
    playerId: PlayerId;
    marker: FateDefeatMarker;
}>;
export type FateDefeatPreventedEvent = GameEvent<'FATE_DEFEAT_PREVENTED', {
    playerId: PlayerId;
    sourceId?: string;
    reason: string;
}>;
export type FateEliminationRequestedEvent = GameEvent<'FATE_ELIMINATION_REQUESTED', {
    playerId: PlayerId;
    reason: 'round-cut' | 'game-effect';
    sourceId?: string;
}>;
export type FateEliminationPreventedEvent = GameEvent<'FATE_ELIMINATION_PREVENTED', {
    playerId: PlayerId;
    reason: 'first-elimination-protection';
    penalty: 'lose-all-mana';
    manaLost?: number;
}>;
export type FatePlayerEliminatedEvent = GameEvent<'FATE_PLAYER_ELIMINATED', {
    playerId: PlayerId;
    reason: 'round-cut' | 'game-effect';
    sourceId?: string;
}>;

export type CommandSpellUsedEvent = GameEvent<'COMMAND_SPELL_USED', { playerId: PlayerId; effect: 'mana' | 'battle' | 'move' | 'copy'; manaGained?: number }>;

export type FateDominationEvent =
    | GameEvent<'FATE_AUTO_ABILITY_PREFERENCE_SET', { playerId: PlayerId; abilityId: string; enabled: boolean }>
    | GameEvent<'FATE_HERACLES_TRIAL', { playerId: PlayerId; sourceId: string; winnerPlayerIds: PlayerId[] }>
    | GameEvent<'FATE_RIN_GEM_USED', { playerId: PlayerId; option: 'mana' | 'gandr' | 'redraw'; cardIds?: string[]; shotId?: string; manaGained?: number }>
    | GameEvent<'FATE_RIN_SEAL_SETTLED', { playerId: PlayerId; manaLost: number; sealLost: number }>
    | GameEvent<'FATE_TOKIOMI_ITEM_USED', UseTokiomiItemCommand['payload'] & { playerId: PlayerId; round: number; manaLost?: number }>
    | GameEvent<'FATE_TOKIOMI_GRIMOIRE_STEP', { playerId: PlayerId; ownerId: PlayerId; round: number; stage: 'discard' | 'search' | 'owner-discard'; cardIds: string[] }>
    | GameEvent<'FATE_FIREBALL_RESOLVED', { playerId: PlayerId; targetPlayerIds: PlayerId[] }>
    | GameEvent<'FATE_COLLAPSE_REVEALED', { playerId: PlayerId; card?: { id: string; name: string; assetPath: string; attack: boolean } }>
    | GameEvent<'FATE_BATTLEFIELD_ATTACK_DECIDED', FateBattlefieldAttack & { placed: boolean }>
    | FateInvestigationViewedEvent
    | FateInvestigationResolvedEvent
    | FateChariotDrawnEvent
    | FateChariotResolvedEvent
    | PhasePlayerFinishedEvent
    | CommandSpellUsedEvent
    | MasterSelectedEvent
    | ServantSelectedEvent
    | InitialAttackHandDealtEvent
    | MasterDeployedEvent
    | AttackCardSelectedEvent
    | AttacksConfirmedEvent
    | CardInspectedEvent
    | PhaseAdvancedEvent
    | BattleResolutionStartedEvent
    | BattleResolvedEvent
    | PlayerMovedEvent
    | ActionPassedEvent
    | LocationResolvedEvent
    | SkillPlayedEvent
    | FatePostBattleStartedEvent
    | FatePostBattleSealChosenEvent
    | FateZoukenDrainResolvedEvent
    | FateAngraCurseDiscardedEvent
    | FateAngraCurseResolvedEvent
    | FateManaGainedEvent
    | FateHeavenDressCheckedEvent
    | FateArtOfDeathRequestedEvent
    | FateArtOfDeathResolvedEvent
    | FateBlackMudRequestedEvent
    | FateBlackMudResolvedEvent
    | FateBattleScoreAdjustedEvent
    | FateCardsDrawnEvent
    | FateAvengersRecoveredEvent
    | FateMercuryDrawnEvent
    | FateTimeControlPlayedEvent
    | FateOriginBulletHitEvent
    | FateQuadrupleSpeedEvent
    | FateMercuryPlayedEvent
    | FateMercuryEffectEvent
    | FateAbilityUsedEvent
    | FateRidingChoiceRequestedEvent
    | FateRidingCardsPlayedEvent
    | FateWaterCardsPlayedEvent
    | FateRuleBreakerUsedEvent
    | FateMedeaRuleBreakerRecoveredEvent
    | FateRoseExchangedEvent
    | FateYellowRoseSkillRemovedEvent
    | FateSasakiFirstStrikeResolvedEvent
    | FateArmyChoiceRequestedEvent
    | FateTemporaryAttacksCreatedEvent
    | FateAbilityUnimplementedEvent
    | FateRuleModifierAttachedEvent
    | FateRuleModifierRemovedEvent
    | FateCopyProxyCreatedEvent
    | FateDefeatDeclaredEvent
    | FateDefeatAppliedEvent
    | FateDefeatPreventedEvent
    | FateEliminationRequestedEvent
    | FateEliminationPreventedEvent
    | FatePlayerEliminatedEvent;
    
    
