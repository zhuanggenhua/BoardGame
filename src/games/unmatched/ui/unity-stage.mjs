import { resolveUnmatchedImages } from './asset-urls.mjs';
/**
 * Unity 1920×1080 CanvasScaler 等比舞台与原版 Prefab 原子构件。
 * 所有坐标与九宫格切片直接来源于 model-recovery/extracted-specs/phase4-exact-ui-blueprint.json。
 */

const assetRoot = '/assets/unmatched/extracted-ui/';

const spritePaths = {
  statsSubheader: assetRoot + 'stats/frm_SubHeader.png',
  whiteHeart: assetRoot + 'hud/playerHUD_Health_White.png',
  resultSlash: assetRoot + 'stinger/frm_Stinger_Stroke01.png',
  resultMask: assetRoot + 'stinger/frm_Stinger_Stroke03.png',
  deckFooterRight: assetRoot + 'deck_view/frm_DeckViewXtendRight_Footer.png',
  deckFooterLeft: assetRoot + 'deck_view/frm_DeckViewXtendLeft_Footer.png',
  abilitySplatter: assetRoot + 'game_config/frm_PlayerAbilityInfo_Splatter.png',
  openWaitingHeader: assetRoot + 'game_config/frm_OpenWaitingHeader.png',
  bannerSubheader: assetRoot + 'game_config/frm_BannerSubheader.png',
  bannerFilled: assetRoot + 'game_config/frm_BannerSingle_OpenFilled.png',
  bannerWaiting: assetRoot + 'game_config/frm_BannerSingle_OpenWaiting.png',
  flagBase: assetRoot + 'game_config/avatar_Flag_Base.png',
  localGlowReverse: assetRoot + 'local_play/fx_Line2.png',
  localGlow: assetRoot + 'local_play/fx_Line.png',
  inProgressIcon: assetRoot + 'game_config/Icon_Inprogress.png',
  sword: assetRoot + 'global/icon_Sword.png',
  grmIcon: assetRoot + 'hud/Icon_GRM.png',
  landingHighlight: assetRoot + 'global/btn_ControllerHighlight_Large.png',
  controllerIcon: assetRoot + 'global/btn_ControllerHighlight_BtnIcon.png',
  controllerDefault: assetRoot + 'global/btn_ControllerHighlight_Default.png',
  logo: '/assets/unmatched/extracted-ui/landing/logo_Unmatched.png',
  backdropTile: '/assets/unmatched/extracted-ui/global/frm_BackdropTile.png',
  backdropBlood: '/assets/unmatched/extracted-ui/global/frm_BackdropTileBlood.png',
  darkGradient: '/assets/unmatched/extracted-ui/global/frm_DarkGradient.png',
  tileTexture: '/assets/unmatched/extracted-ui/global/frm_TileTexture.png',
  dialogShadow: '/assets/unmatched/extracted-ui/global/frm_DialogEdge_Shadow.png',
  dialogMask: '/assets/unmatched/extracted-ui/global/frm_DialogEdgeMask.png',
  dialogEdgeHeader: '/assets/unmatched/extracted-ui/global/frm_DialogEdgeHeader.png',
  dialogEdge: '/assets/unmatched/extracted-ui/global/frm_DialogEdge.png',
  dialogTexGrey: '/assets/unmatched/extracted-ui/global/frm_DialogTexture_Grey.png',
  dialogTexBlue: '/assets/unmatched/extracted-ui/global/frm_DialogTexture_Blue.png',
  dialogTexRed: '/assets/unmatched/extracted-ui/global/frm_DialogTexture_Red.png',
  textBacker: '/assets/unmatched/extracted-ui/global/btn_TextBacker.png',
  iconBtnShadow: '/assets/unmatched/extracted-ui/global/btn_Icon_Shadow.png',
  iconBtnUp: '/assets/unmatched/extracted-ui/global/btn_Icon_Up.png',
  iconBtnOver: '/assets/unmatched/extracted-ui/global/btn_Icon_Over.png',
  iconSettings: '/assets/unmatched/extracted-ui/landing/icon_Settings.png',
  iconFriends: '/assets/unmatched/extracted-ui/landing/Icon_Friends.png',
  iconStats: '/assets/unmatched/extracted-ui/landing/icon_PlayerStats.png',
  iconDireBytes: '/assets/unmatched/extracted-ui/landing/Icon_DireBytes.png',
  backShadow: '/assets/unmatched/extracted-ui/global/btn_Back_Shadow.png',
  backUp: '/assets/unmatched/extracted-ui/global/btn_Back_Up.png',
  backOver: '/assets/unmatched/extracted-ui/global/btn_Back_Over.png',
  closeShadow: '/assets/unmatched/extracted-ui/global/btn_Close_Shadow.png',
  closeUp: '/assets/unmatched/extracted-ui/global/btn_Close_Up.png',
  closeOver: '/assets/unmatched/extracted-ui/global/btn_Close_Over.png',
  defaultShadow: '/assets/unmatched/extracted-ui/global/btn_Default_Shadow.png',
  defaultUp: '/assets/unmatched/extracted-ui/global/btn_Default_Up.png',
  defaultOver: '/assets/unmatched/extracted-ui/global/btn_Default_Over.png',
  defaultDisabled: '/assets/unmatched/extracted-ui/global/btn_Default_Disabled.png',
  defaultDesign: '/assets/unmatched/extracted-ui/global/btn_Default_Design.png',
  defaultDesign2: '/assets/unmatched/extracted-ui/global/btn_Default_Design2.png',
  blueUp: '/assets/unmatched/extracted-ui/online_config/btn_DefaultBlue_Up.png',
  blueOver: '/assets/unmatched/extracted-ui/online_config/btn_DefaultBlue_Over.png',
  blueDisabled: '/assets/unmatched/extracted-ui/online_config/btn_DefaultBlue_Disabled.png',
  yellowUp: '/assets/unmatched/extracted-ui/online_config/btn_DefaultYellow_Up.png',
  yellowOver: '/assets/unmatched/extracted-ui/online_config/btn_DefaultYellow_Over.png',
  yellowDisabled: '/assets/unmatched/extracted-ui/online_config/btn_DefaultYellow_Disabled.png',
  separatorBacker: '/assets/unmatched/extracted-ui/global/frm_SeparatorBacker.png',
  checkMark: '/assets/unmatched/extracted-ui/global/Icon_CheckMark.png',
  lockedIcon: '/assets/unmatched/extracted-ui/global/icon_Locked.png',
  saveIcon: '/assets/unmatched/extracted-ui/game_config/icon_Save.png',
  tabUp: '/assets/unmatched/extracted-ui/global/btn_Tab_Up.png',
  tabOver: '/assets/unmatched/extracted-ui/global/btn_Tab_Over.png',
  tabOn: '/assets/unmatched/extracted-ui/global/btn_Tab_On.png',
  settingsTabUp: '/assets/unmatched/extracted-ui/settings/btn_TabSettings_Up.png',
  settingsTabOn: '/assets/unmatched/extracted-ui/settings/btn_TabSettings_On.png',
  settingsEdge: '/assets/unmatched/extracted-ui/settings/frm_SettingsEdge.png',
  settingsEdgeMask: '/assets/unmatched/extracted-ui/settings/frm_SettingsEdgeMask.png',
  checkboxUp: '/assets/unmatched/extracted-ui/global/btn_Checkbox_Up.png',
  checkboxCheck: '/assets/unmatched/extracted-ui/global/btn_Checkbox_Check.png',
  dropdownUp: '/assets/unmatched/extracted-ui/global/btn_Dropdown_Up.png',
  dropdownArrow: '/assets/unmatched/extracted-ui/global/btn_Dropdown_Arrow.png',
  inputUp: '/assets/unmatched/extracted-ui/global/btn_InputField_Up.png',
  sliderTrack: '/assets/unmatched/extracted-ui/settings/frm_SliderAudio.png',
  sliderHandle: '/assets/unmatched/extracted-ui/settings/btn_SliderAudioHandle.png',
  localCardFrame: '/assets/unmatched/extracted-ui/local_play/frm_LocalPlayButton.png',
  localCardMask: '/assets/unmatched/extracted-ui/local_play/frm_LocalPlayButtonMask.png',
  localChallenges: '/assets/unmatched/extracted-ui/local_play/localPlay_Image_Challenges.png',
  localVersus: '/assets/unmatched/extracted-ui/local_play/localPlay_Image_Versus.png',
  localPassPlay: '/assets/unmatched/extracted-ui/local_play/localPlay_Image_PassAndPlay.png',
  mapBorderFilled: '/assets/unmatched/extracted-ui/game_config/frm_MapBorder_Filled.png',
  mapBorderCover: '/assets/unmatched/extracted-ui/game_config/frm_MapBorder_Cover.png',
  gameConfigRow: '/assets/unmatched/extracted-ui/game_config/frm_GameConfigRow.png',
  dropdownMapUp: '/assets/unmatched/extracted-ui/game_config/btn_DropdownMap2_Up.png',
  cpuIcon: '/assets/unmatched/extracted-ui/game_config/icon_PlayerType_CPU.png',
  humanIcon: '/assets/unmatched/extracted-ui/game_config/icon_PlayerType_Human.png',
  editIcon: '/assets/unmatched/extracted-ui/game_config/icon_Edit.png',
  magnifyIcon: '/assets/unmatched/extracted-ui/game_config/icon_Magnify.png',
  arrowLeft: '/assets/unmatched/extracted-ui/game_config/btn_ArrowLeft_Up.png',
  arrowRight: '/assets/unmatched/extracted-ui/global/btn_ArrowRight_Up.png',
  meleeIcon: '/assets/unmatched/extracted-ui/game_config/icon_Melee_Large.png',
  rangedIcon: '/assets/unmatched/extracted-ui/game_config/icon_Ranged_Large.png',
  moveSmallIcon: '/assets/unmatched/extracted-ui/game_config/icon_Move_Small.png',
  heroStatsBacker: '/assets/unmatched/extracted-ui/game_config/backer_HeroStats.png',
  sidekickStatsBacker: '/assets/unmatched/extracted-ui/game_config/backer_SidekickStats.png',
  abilityInfoBacker: '/assets/unmatched/extracted-ui/game_config/frm_PlayerAbilityInfo.png',
  abilityInfoIcon: '/assets/unmatched/extracted-ui/game_config/frm_PlayerAbilityInfo_Icon.png',
  playerListFrame: '/assets/unmatched/extracted-ui/game_config/frm_PlayerList.png',
  playerListMask: '/assets/unmatched/extracted-ui/game_config/frm_PlayerList_Mask.png',
  playerListSelected: '/assets/unmatched/extracted-ui/game_config/frm_PlayerList_Selected.png',
  vsShield: '/assets/unmatched/extracted-ui/game_config/icon_VS_Shield.png',
  vsIcon: '/assets/unmatched/extracted-ui/game_config/icon_VS.png',
  deckFooter: '/assets/unmatched/extracted-ui/deck_view/frm_DeckView_Footer.png',
  healthHeart: '/assets/unmatched/extracted-ui/hud/playerHUD_Health_White.png',
  winnerStroke: '/assets/unmatched/extracted-ui/stinger/frm_Stinger_Stroke03.png',
  tutorialAvatarAlice: '/assets/unmatched/extracted-ui/tutorial/tutorial_Avatar_Alice.png',
  onlineTab0: '/assets/unmatched/extracted-ui/online_config/frm_TabActive_OnlinePlay_0.png',
  onlineTab1: '/assets/unmatched/extracted-ui/online_config/frm_TabActive_OnlinePlay_1.png',
  onlineTabFooter: '/assets/unmatched/extracted-ui/online_config/frm_TabActive_OnlinePlay_Footer.png',
  timerLive: '/assets/unmatched/extracted-ui/online_config/icon_TimerLive.png',
  timerCasual: '/assets/unmatched/extracted-ui/online_config/icon_TimerCasual.png',
  rowDark: '/assets/unmatched/extracted-ui/online_config/row_Dark.png',
  rowLight: '/assets/unmatched/extracted-ui/online_config/row_Light.png',
  rowSelected: '/assets/unmatched/extracted-ui/online_config/row_Selected.png',
  statsSubHeader: '/assets/unmatched/extracted-ui/stats/frm_SubHeader.png',
  statsRow1: '/assets/unmatched/extracted-ui/stats/frm_StatsRow_1.png',
  statsRow2: '/assets/unmatched/extracted-ui/stats/frm_StatsRow_2.png',
  statsRow4: '/assets/unmatched/extracted-ui/stats/frm_StatsRow_4.png',
  statsRow5: '/assets/unmatched/extracted-ui/stats/frm_StatsRow_5.png',
  shopFeaturedDesc: '/assets/unmatched/extracted-ui/shop/frm_Shop_FeaturedDescription.png',
  shopExpansion: '/assets/unmatched/extracted-ui/shop/frm_Shop_Expansion.png',
};
export const FE_SPRITES = Object.freeze(Object.defineProperties({}, Object.fromEntries(
  Object.entries(spritePaths).map(([key, value]) => [key, { enumerable: true, get: () => resolveUnmatchedImages(value) }]),
)));

/** 计算当前视口下 1920×1080 Unity CanvasScaler 的等比缩放因子并更新 CSS 变量。 */
export function syncStageScale(rootEl) {
  if (!rootEl) return 1;
  const vw = rootEl.closest('.unmatched-board-root')?.clientWidth || 1920;
  const vh = rootEl.closest('.unmatched-board-root')?.clientHeight || 1080;
  const scale = Math.min(vw / 1920, vh / 1080);
  rootEl.style.setProperty('--fe-scale', String(scale));
  return scale;
}

export function renderBackdropLayers() {
  return `
    <div class="u-backdrop-default" data-prefab="backdrop_Default" aria-hidden="true">
      <div class="u-backdrop-tile"></div>
      <div class="u-backdrop-blood"></div>
      <img class="u-gradient-left" data-prefab="LeftGradient" src="${FE_SPRITES.darkGradient}" alt="" />
      <img class="u-gradient-right" data-prefab="RightGradient" src="${FE_SPRITES.darkGradient}" alt="" />
    </div>
  `;
}

// TitleBacker is shared; the two TitleText variants have separate TMP rectangles.
export function renderHeader(titleText, { showTitleBacker = true, compact = false, escapeHtml = s => s } = {}) {
  const [left, top, width] = compact ? [101, 21, 430] : [26, 13, 580];
  return `
    <header class="u-header">
      <div class="u-topbar">
        <div class="u-topbar-dark"></div>
        <div class="u-topbar-light"></div>
      </div>
      ${showTitleBacker ? `
        <div class="u-title-backer" data-prefab="TitleBacker">
          <div class="u-dialog-shadow"></div>
          <div class="u-dialog-tex u-tex-tile"></div>
          <div class="u-dialog-edge"></div>
          <h1 class="u-title-text" data-prefab="TitleText" style="left:${left}px;top:${top}px;width:${width}px;height:70px;">${escapeHtml(titleText)}</h1>
        </div>
      ` : ''}
    </header>
  `;
}

export function renderFooterBar() {
  return `
    <div class="u-footer-bar" aria-hidden="true">
      <div class="u-footer-dark"></div>
      <div class="u-footer-light"></div>
    </div>
  `;
}

export function renderBackBtn(action, title, { x = 113, y = 981, escapeHtml = s => s } = {}) {
  return `
    <button type="button" class="u-back-btn" data-prefab="btn_Back_withControllerCue" style="left:${x}px;top:${y}px;" data-fe-action="${action}" title="${escapeHtml(title)}" aria-label="${escapeHtml(title)}">
      <img class="u-btn-layer u-btn-shadow-abs" data-prefab="Shadow" src="${FE_SPRITES.backShadow}" alt="" />
      <img class="u-btn-layer u-btn-up" data-prefab="Up" src="${FE_SPRITES.backUp}" alt="" />
      <img class="u-btn-layer u-btn-over" data-prefab="Over" src="${FE_SPRITES.backOver}" alt="" />
      <img class="u-back-design" src="${FE_SPRITES.defaultDesign2}" alt="" />
    </button>
  `;
}

export function renderCloseBtn(action, title, { x = 1167, y = 62.3, w = 102, h = 86, escapeHtml = s => s } = {}) {
  return `
    <button type="button" class="u-close-btn" data-prefab="btn_Close_withControllerCue" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;" data-fe-action="${action}" title="${escapeHtml(title)}" aria-label="${escapeHtml(title)}">
      <img class="u-btn-layer u-btn-shadow-abs" data-prefab="Shadow" src="${FE_SPRITES.closeShadow}" alt="" />
      <img class="u-btn-layer u-btn-up" data-prefab="Up" src="${FE_SPRITES.closeUp}" alt="" />
      <img class="u-btn-layer u-btn-over" data-prefab="Over" src="${FE_SPRITES.closeOver}" alt="" />
    </button>
  `;
}

export function renderHexIconBtn(iconUrl, action, title, { escapeHtml = s => s, extraClass = '' } = {}) {
  return `
    <button type="button" class="u-hex-icon-btn ${extraClass}" data-fe-action="${action}" title="${escapeHtml(title)}" aria-label="${escapeHtml(title)}">
      <img class="u-btn-layer u-hex-shadow" data-prefab="Shadow" src="${FE_SPRITES.iconBtnShadow}" alt="" />
      <img class="u-btn-layer u-btn-up" data-prefab="Up" src="${FE_SPRITES.iconBtnUp}" alt="" />
      <img class="u-btn-layer u-btn-over" data-prefab="Over" src="${FE_SPRITES.iconBtnOver}" alt="" />
      <img class="u-hex-icon-fg" data-prefab="Icon" src="${iconUrl}" alt="" />
    </button>
  `;
}

export function renderDefaultBtn(label, action, {
  x = null, y = null, w = 320, h = 64, style = 'default', disabled = false, fontSize = 32,
  extraClass = '', prefab = 'btn_Default', icon = null, escapeHtml = s => s,
} = {}) {
  const posStyle = x !== null && y !== null
    ? `position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;`
    : `position:relative;width:${w}px;height:${h}px;`;
  const variantClass = style === 'blue' ? 'u-btn-blue' : style === 'yellow' ? 'u-btn-yellow' : 'u-btn-default-skin';
  return `
    <button type="button" class="u-default-btn ${variantClass} ${extraClass}" style="${posStyle}" data-prefab="${prefab}" data-fe-action="${action}" ${disabled ? 'disabled' : ''}>
      <span class="u-default-shadow" data-prefab="Shadow" aria-hidden="true"></span>
      <span class="u-default-face u-default-up" data-prefab="Up" aria-hidden="true"></span>
      <span class="u-default-face u-default-over" data-prefab="Over" aria-hidden="true"></span>
      <span class="u-default-face u-default-down" data-prefab="Down" aria-hidden="true"></span>
      <span class="u-default-face u-default-disabled" data-prefab="Disabled" aria-hidden="true"></span>
      <img class="u-default-design-l" src="${FE_SPRITES.defaultDesign}" alt="" />
      <img class="u-default-design-r" src="${FE_SPRITES.defaultDesign}" alt="" />
      <span class="u-default-label" data-prefab="Text" style="font-size:${fontSize}px;">${icon ? `<img src="${icon}" alt="${escapeHtml(label)}" />` : escapeHtml(label)}</span>
    </button>
  `;
}

export function renderDialogBox(x, y, w, h, texKind, innerHtml, { extraClass = '' } = {}) {
  const texClass = texKind === 'blue' ? 'u-tex-blue' : texKind === 'red' ? 'u-tex-red' : 'u-tex-grey';
  return `
    <div class="u-dialog-modal ${extraClass}" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;">
      <div class="u-dialog-shadow"></div>
      <div class="u-dialog-tex ${texClass}"></div>
      <div class="u-dialog-edge"></div>
      <div class="u-dialog-inner">${innerHtml}</div>
    </div>
  `;
}
