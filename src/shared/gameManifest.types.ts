export type GameManifestType = 'game' | 'tool';

export type GameCategory = 'card' | 'dice' | 'abstract' | 'wargame' | 'casual' | 'tools';

export type GameMobileProfile = 'none' | 'landscape-adapted' | 'portrait-adapted' | 'tablet-only';

export type GameOrientationPreference = 'landscape' | 'portrait';

export type GameMobileLayoutPreset = 'board-shell' | 'portrait-simple' | 'map-shell';

export type GameMobileBattlefieldZoom = 'none' | 'shell-pinch-pan' | 'game-owned';

export type GameShellTarget = 'pwa' | 'app-webview' | 'mini-program-webview';

export type GameMobileDeliveryMode = 'builtin' | 'package-managed';

export interface GameMobileBoardShellLayout {
    /** 显式按PC参考画布适配；contain完整显示，单轴模式可能裁切。未指定时保留旧行为。 */
    fit?: 'contain' | 'width' | 'height';
    /** 旧模式的外层画布尺寸；显式fit使用reference画布，不将设备采样尺寸当PC坐标。 */
    designWidth?: number;
    designHeight?: number;
    /** 壳内布局单位来源；未配置时沿用 design 尺寸，避免破坏旧游戏。 */
    referenceWidth?: number;
    referenceHeight?: number;
    minLogicalHeight?: number;
    minReadableScale?: number;
}

export interface GameManifestMobileDelivery {
    mode: GameMobileDeliveryMode;
    runtimeChannel?: string;
    modulePackId?: string;
    assetPackId?: string;
    modulePackBytes?: number;
    assetPackBytes?: number;
    requiresAppUpdate?: boolean;
    requiredAppVersion?: string;
}

export interface GameSetupSelectOption {
    value: string;
    labelKey: string;
    /** 选择该选项后允许的游戏人数；用于通用开局壳层从 manifest 推导人数约束。 */
    playerOptions?: number[];
}

export interface GameSetupVisibilityCondition {
    field: string;
    equals: string | boolean | number;
}

export interface GameSetupSelectField {
    type: 'select';
    labelKey: string;
    options?: GameSetupSelectOption[];
    optionsByPlayerCount?: Partial<Record<number, GameSetupSelectOption[]>>;
    default?: string;
    /** 创建房间入口的默认值；用于重开弹窗时重置非持久化偏好。 */
    createRoomDefault?: string;
    presentation?: 'select' | 'segmented';
    visibleWhen?: GameSetupVisibilityCondition;
}

export interface GameSetupMultiSelectField {
    type: 'multi-select';
    labelKey: string;
    options: GameSetupSelectOption[];
    default?: string[];
    visibleWhen?: GameSetupVisibilityCondition;
}

export interface GameSetupBooleanField {
    type: 'boolean';
    labelKey: string;
    default?: boolean;
    createRoomDefault?: boolean;
    visibleWhen?: GameSetupVisibilityCondition;
}

export interface GameSetupStepperField {
    type: 'stepper';
    labelKey: string;
    min: number;
    max: number;
    step?: number;
    default?: number;
    createRoomDefault?: number;
    visibleWhen?: GameSetupVisibilityCondition;
}

export type GameSetupField =
    | GameSetupSelectField
    | GameSetupMultiSelectField
    | GameSetupBooleanField
    | GameSetupStepperField;

export interface GameManifestCreateRoomSetup {
    /**
     * 创建房间入口不展示也不保留的 setup selection key。
     *
     * 用于游戏把“正式对局建房”和“本地/教程/预设 setup”分开，而不让通用大厅组件识别具体游戏。
     */
    hiddenSelectionKeys?: string[];
    /** 创建房间入口必须写入的 setup selection。 */
    forcedSelections?: Record<string, string | string[]>;
    /** 是否展示通用 setupOptions 字段；未配置时默认展示。 */
    showSetupOptions?: boolean;
    /** 创建正式房间前是否先交给游戏自己的 setup gate 产出最终开局配置。 */
    preCreateSetupGate?: boolean;
}

export interface GameManifestTranslationLabel {
    labelKey: string;
    namespace?: string;
    defaultValue?: string;
}

export interface GameManifestPublicRoomSetupSummary {
    enabledExpansions?: Record<string, GameManifestTranslationLabel>;
    scenario?: {
        options?: Record<string, GameManifestTranslationLabel>;
        pendingLabel?: GameManifestTranslationLabel;
    };
}

export interface GamePreloadAssets {
    images?: string[];
    audio?: string[];
}

export interface GameManifestPageShell {
    /**
     * 本地/测试壳层跟随当前玩家视角时，是否保持同一个 Board 实例。
     *
     * 适用于 Board 自己维护跨视角 UI 上下文、相机或场景缓存的游戏；
     * 页面壳层只读取这个通用运行时合同，不按具体游戏 ID 分支。
     */
    keepBoardMountedOnPlayerViewChange?: boolean;
    /** 游戏自带完整内置菜单 / 设置 / 退出控制时设为 true，页面壳层不再叠加通用 GameHUD 悬浮球。 */
    hidePlatformHud?: boolean;
    tutorialCatalogTheme?: {
        className?: string;
        chapterAccents?: string[];
    };
}

export interface GameManifestAiSupport {
    capture: boolean;
    capturePolicy?: 'human-only' | 'all-seats';
    /** 正式训练数据允许提交的最低完整对局时长；未配置时使用服务端全局门槛。 */
    trainingMinCompletedDurationMs?: number;
    localAi: boolean;
    remoteAi: boolean;
    /** 是否存在可由真人替 AI 完成的开局派系 / 角色选择。 */
    manualSetupSelection?: boolean;
    defaultLocalAiSeats?: 'first-opponent' | 'all-opponents';
    /** 已实施角色池等开局规则可支持的最大 AI 席位数。 */
    maxAiSeats?: number;
}

export type GameStatusTag = 'under_construction';
export type GameAiSupportProfile = GameManifestAiSupport;

export interface GameManifestEntry {
    id: string;
    type: GameManifestType;
    enabled: boolean;
    listed?: boolean;
    statusTag?: GameStatusTag;
    titleKey: string;
    descriptionKey: string;
    authorName?: string;
    category: GameCategory;
    playersKey: string;
    icon: string;
    thumbnailPath?: string;
    /** 是否开放本地同屏入口，默认关闭。 */
    allowLocalMode?: boolean;
    /** 游戏自带独立主菜单 / 大厅主页入口时开放“开始游戏”与 /play/:id/home，默认关闭。 */
    standaloneHome?: boolean;
    playerOptions?: number[];
    tags?: string[];
    bestPlayers?: number[];
    criticalImages?: string[];
    warmImages?: string[];
    cursorTheme?: string;
    fontFamily?: {
        display: string;
        body?: string;
    };
    setupOptions?: Record<string, GameSetupField>;
    createRoomSetup?: GameManifestCreateRoomSetup;
    publicRoomSetupSummary?: GameManifestPublicRoomSetupSummary;
    preloadAssets?: GamePreloadAssets;
    theme?: {
        background?: string;
    };
    mobileProfile?: GameMobileProfile;
    preferredOrientation?: GameOrientationPreference;
    mobileLayoutPreset?: GameMobileLayoutPreset;
    mobileBattlefieldZoom?: GameMobileBattlefieldZoom;
    /** 通用运行时 HUD 的坐标归属；固定牌桌可显式脱离 board-shell。 */
    mobileHudPlacement?: 'in-shell' | 'portal';
    shellTargets?: GameShellTarget[];
    mobileDelivery?: GameManifestMobileDelivery;
    mobileBoardShellLayout?: GameMobileBoardShellLayout;
    pageShell?: GameManifestPageShell;
    ai?: GameManifestAiSupport;
}
