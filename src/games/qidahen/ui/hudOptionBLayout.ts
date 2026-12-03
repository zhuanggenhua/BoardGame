/** 七大恨方案 B（规则原词 + 清爽可读桌面比例 + 真实桌游资产）在 1920×1080 舞台上的唯一几何合同。 */
export const QIDAHEN_OPTION_B_GEOMETRY = {
    stageWidth: 1920,
    stageHeight: 1080,
    topBarHeight: 60,
    topBarChipHeight: 40,
    koreaZoneRight: 158,
    viewportControlsRight: 16,
    wheel: {
        left: 16,
        top: 78,
        size: 312,
    },
    chronologyDrawer: {
        left: 344,
        top: 78,
        pillHeight: 40,
    },
    bottomDock: {
        deckInsetX: 20,
        deckBottom: 10,
        deckWidth: 136,
        deckHeight: 190,
        handWidth: 164,
        handHeight: 226,
        handDockWidth: 1310,
        handHiddenBottomPx: 50,
        handSelectedLift: 38,
        handInteractionTrayBottom: 262,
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
