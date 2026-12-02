/** 七大恨方案 B（`02` 布局骨架 + Stitch UI 精工控件 + 真实桌游资产底座）在 1920×1080 舞台上的唯一几何合同。 */
export const QIDAHEN_OPTION_B_GEOMETRY = {
    stageWidth: 1920,
    stageHeight: 1080,
    topBarHeight: 58,
    topBarChipHeight: 40,
    koreaZoneRight: 148,
    viewportControlsRight: 16,
    wheel: {
        left: 18,
        top: 80,
        size: 328,
    },
    chronologyDrawer: {
        left: 364,
        top: 68,
        pillHeight: 38,
    },
    bottomDock: {
        deckInsetX: 28,
        deckBottom: 14,
        deckWidth: 148,
        deckHeight: 206,
        handWidth: 182,
        handHeight: 251,
        handDockWidth: 1260,
        handHiddenBottomPx: 50,
        handSelectedLift: 44,
        handInteractionTrayBottom: 214,
    },
    lowerRightDock: {
        right: 76,
        bottom: 234,
        width: 368,
        battleWidth: 518,
        maxHeight: 744,
        buttonRailWidth: 184,
    },
} as const;
