/** 七大恨方案 B（规则原词 + 清爽可读桌面比例 + 真实桌游资产）在 1920×1080 舞台上的唯一几何合同。 */
export const QIDAHEN_OPTION_B_GEOMETRY = {
    stageWidth: 1920,
    stageHeight: 1080,
    topBarHeight: 56,
    koreaZoneRight: 18,
    viewportControlsRight: 16,
    wheel: {
        left: 16,
        top: 68,
        size: 266,
    },
    chronologyDrawer: {
        left: 168,
    },
    bottomDock: {
        deckInsetX: 20,
        deckBottom: 10,
        discardInsetX: 134,
        deckWidth: 80,
        deckHeight: 111,
        handWidth: 164,
        handHeight: 226,
        handDockWidth: 1310,
        handHiddenBottomPx: 86,
        handSelectedLift: 38,
        // 手牌完全抬起并放大后，支付说明仍需留在牌顶上方。
        handInteractionTrayBottom: 322,
    },
    lowerRightDock: {
        right: 72,
        bottom: 214,
        width: 368,
        battleWidth: 518,
        maxHeight: 800,
        buttonRailWidth: 192,
    },
} as const;
