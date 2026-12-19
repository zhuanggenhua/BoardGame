import { resolveUnmatchedImages } from './asset-urls.mjs';
import { UNMATCHED_DEFAULT_BOARD, UNMATCHED_DEFAULT_DECKS } from '../data/setupDefaults';
import { loadAssetImage } from '../../../core/AssetLoader';
import { challenges, challengeConfig, challengeUnlocked, completeChallenge } from '../domain/engine/engine/challenges.mjs';
import { tutorialConfig } from '../domain/engine/engine/tutorial.mjs';
import { localeEntries } from './locale-entries.mjs';
import { loadSettings, saveSettings, readStored, recordResult, summarizeStats, getAchievements } from './profile-store.mjs';
import { mountHeroStage } from './hero-stage.mjs';
import { ATTACK_TYPES } from '../domain/engine/engine/game-data.mjs';
import { heroKeyForDeck } from './hero-theme.mjs';
import {
  FE_SPRITES,
  renderBackdropLayers,
  renderBackBtn,
  renderCloseBtn,
  renderDefaultBtn,
  renderDialogBox,
  renderFooterBar,
  renderHeader,
  renderHexIconBtn,
  syncStageScale,
} from './unity-stage.mjs';

const ART_BOARD_IDS = new Set([
  'Marmoreal', 'Sarpedon', 'Soho', 'Heorot', 'BaskervilleManor',
  'Yukon', 'SherwoodForest', 'TsingShanMonastery', 'ThrillaInManila',
]);

const SIDEKICK_ART_HEROES = new Set([
  'Alice', 'Beowulf', 'Bigfoot', 'Dracula', 'KingArthur',
  'LittleRed', 'Medusa', 'RobinHood', 'SherlockHolmes', 'Sinbad',
]);

const STAT_IMAGE_HEROES = new Set([
  'Alice', 'Beowulf', 'Bigfoot', 'Dracula', 'InvisibleMan', 'JekyllAndHyde',
  'KingArthur', 'LittleRed', 'Medusa', 'RobinHood', 'SherlockHolmes', 'Sinbad',
]);

/** 来自 prompt_Landing/Root/widget_LandingCharacters 的精确 1920×1080 图层坐标。 */
const createLandingRotations = () => [
  {
    id: 'LRvB',
    bg: { src: resolveUnmatchedImages('/assets/unmatched/extracted-ui/landing_chars/landingCharacters_LRvB_BG.png'), left: 625, top: -130, width: 1390, height: 1390 },
    layers: [
      { src: resolveUnmatchedImages('/assets/unmatched/extracted-ui/landing_chars/landingCharacters_LRvB_LittleRed_patch.png'), left: 1400, top: 654, width: 118, height: 132 },
      { src: resolveUnmatchedImages('/assets/unmatched/extracted-ui/landing_chars/landingCharacters_LRvB_LittleRed.png'), left: 619.5, top: 301.5, width: 866, height: 961 },
      { src: resolveUnmatchedImages('/assets/unmatched/extracted-ui/landing_chars/landingCharacters_LRvB_Beowulf_patch.png'), left: 1399, top: 653, width: 118, height: 132 },
      { src: resolveUnmatchedImages('/assets/unmatched/extracted-ui/landing_chars/landingCharacters_LRvB_Beowulf.png'), left: 1065, top: -4, width: 960, height: 1098 },
    ],
  },
  {
    id: 'BoLv1',
    bg: { src: resolveUnmatchedImages('/assets/unmatched/extracted-ui/landing_chars/landingCharacters_BoLv1_BG.png'), left: 641, top: -155, width: 1390, height: 1390 },
    layers: [
      { src: resolveUnmatchedImages('/assets/unmatched/extracted-ui/landing_chars/landingCharacters_BoLv1_Alice.png'), left: 1319, top: 243.7, width: 594, height: 597 },
      { src: resolveUnmatchedImages('/assets/unmatched/extracted-ui/landing_chars/landingCharacters_BoLv1_KingArthur.png'), left: 1036, top: -41, width: 764, height: 593 },
      { src: resolveUnmatchedImages('/assets/unmatched/extracted-ui/landing_chars/landingCharacters_BoLv1_Medusa.png'), left: 792, top: 168, width: 553, height: 678 },
      { src: resolveUnmatchedImages('/assets/unmatched/extracted-ui/landing_chars/landingCharacters_BoLv1_Sinbad.png'), left: 887, top: 530, width: 902, height: 594 },
    ],
  },
  {
    id: 'RHvBF',
    bg: { src: resolveUnmatchedImages('/assets/unmatched/extracted-ui/landing_chars/landingCharacters_RHvBF_BG.png'), left: 660, top: -155, width: 1390, height: 1390 },
    layers: [
      { src: resolveUnmatchedImages('/assets/unmatched/extracted-ui/landing_chars/landingCharacters_RHvBF_RobinHood.png'), left: 813, top: -77, width: 788, height: 1199 },
      { src: resolveUnmatchedImages('/assets/unmatched/extracted-ui/landing_chars/landingCharacters_RHvBF_Bigfoot.png'), left: 767, top: 17, width: 1148, height: 1196 },
    ],
  },
  {
    id: 'CaF',
    bg: { src: resolveUnmatchedImages('/assets/unmatched/extracted-ui/landing_chars/landingCharacters_CaF_BG.png'), left: 600, top: -155, width: 1390, height: 1390 },
    layers: [
      { src: resolveUnmatchedImages('/assets/unmatched/extracted-ui/landing_chars/landingCharacters_CaF_JekyllAndHyde.png'), left: 930.5, top: -155, width: 746, height: 670 },
      { src: resolveUnmatchedImages('/assets/unmatched/extracted-ui/landing_chars/landingCharacters_CaF_InvisibleMan.png'), left: 683, top: 52, width: 663, height: 1007 },
      { src: resolveUnmatchedImages('/assets/unmatched/extracted-ui/landing_chars/landingCharacters_CaF_SherlockHolmes.png'), left: 884.5, top: 554, width: 988, height: 743 },
      { src: resolveUnmatchedImages('/assets/unmatched/extracted-ui/landing_chars/landingCharacters_CaF_Dracula.png'), left: 1323.5, top: 56, width: 663, height: 898 },
    ],
  },
];

function boardMechanicsKey(gameData, boardId) {
  const b = gameData?.getBoard?.(boardId);
  if (!b) return 'fe.mechanicsNone';
  if ((b.doors?.length ?? 0) > 0) return 'fe.mechanicsDoors';
  if (b.lines?.some(l => l.secretPassage)) return 'fe.mechanicsPassages';
  return 'fe.mechanicsNone';
}

function getHeroMeta(gameData, deckId) {
  const deck = gameData?.getDeck?.(deckId);
  const heroType = deck?.roster?.heroes?.[0];
  const sidekickType = deck?.roster?.sidekicks?.[0];
  const heroEnt = heroType ? gameData.getEntity(heroType) : null;
  const sidekickEnt = sidekickType ? gameData.getEntity(sidekickType) : null;
  const attrs = heroEnt?.attributes ?? {};
  const key = heroKeyForDeck(deckId);
  return {
    key,
    heroShort: (heroType ?? '').split('.').pop() || key,
    sidekickShort: (sidekickType ?? '').split('.').pop() || null,
    sidekickCount: deck?.roster?.sidekicks?.length ?? 0,
    health: attrs.Health ?? 15,
    move: attrs.Move ?? 2,
    isRanged: attrs.AttackType === ATTACK_TYPES.Ranged,
    sidekickHealth: sidekickEnt?.attributes?.Health ?? null,
    cards: deck?.cards ?? [],
  };
}

function statHeroImagePath(key) {
  return STAT_IMAGE_HEROES.has(key)
    ? resolveUnmatchedImages(`/assets/unmatched/extracted-ui/stats/statImage_Hero_${key}.png`)
    : resolveUnmatchedImages(`/assets/unmatched/extracted-ui/avatars/avatar_${key}.png`);
}

function readPlayerName() {
  return localStorage.getItem('unmatched.playerName') || 'Player';
}

export function createFrontEndController({
  rootEl,
  getGameData,
  getLocale,
  setLocale,
  t,
  boardName,
  localizedFighter,
  cardElement,
  escapeHtml,
  getLocaleAbilityHtml,
  onStartMatch,
  onEnterPlaymat,
  syncLegacySelects,
  onlineClient = null,
  onLeaveOnlinePlaymat = null,
  onResignOnlineMatch = null,
  onConfigChange = () => {},
  onExit = () => {},
  onReset = () => {},
  onOnlineHero = () => {},
  onOnlineStart = () => {},
  onStartTutorial = null,
  onReturnMainMenu = null,
  onQuitLanding = null,
  onReconnectActiveMatch = null,
  onEnterLanding = null,
  onOpenFeedback = null,
}) {
  const LANDING_ROTATIONS = createLandingRotations();
  const preferences = loadSettings(localStorage);
  const loadOnlineFrames = () => Promise.all([
    resolveUnmatchedImages('/assets/unmatched/extracted-ui/global/frm_DialogTexture_Grey.png'),
    resolveUnmatchedImages('/assets/unmatched/extracted-ui/global/frm_DialogEdgeHeader.png'),
    resolveUnmatchedImages('/assets/unmatched/extracted-ui/global/frm_DialogEdge_Shadow.png'),
    resolveUnmatchedImages('/assets/unmatched/extracted-ui/global/btn_Checkbox_Up.png'),
    resolveUnmatchedImages('/assets/unmatched/extracted-ui/global/btn_Checkbox_Shadow.png'),
  ].map(src => loadAssetImage(src)));
  const nativeLabel = (key, fallback) => Object.hasOwn(localeEntries.ui, key)
    ? escapeHtml(t(key))
    : fallback ? escapeHtml(t(fallback)) : '';
  // Target URLs of the four P_ui_Rules_* button components in frontend-lobby-prefabs.json.
  const rulebooks = {
    bol1: 'https://restorationgames.com/wp-content/uploads/2019/07/UM-Battle_of_Legends_vol1_Rules-two-page.pdf',
    lrvb: 'https://restorationgames.com/wp-content/uploads/2020/11/UM-Little_Red_Riding_HoodvBeowulf-Rules-two-page.pdf',
    caf: 'https://restorationgames.com/wp-content/uploads/2020/05/UM-Cobble_and_Fog-rules-two-page.pdf',
    rhvbf: 'https://restorationgames.com/wp-content/uploads/2019/07/UM-RHvBF-rulebook-v6-Flattened.pdf',
  };
  const rulebookPrefabs = {
    bol1: 'P_ui_Rules_BoLV1', lrvb: 'P_ui_Rules_LRvBW', caf: 'P_ui_Rules_C&F', rhvbf: 'P_ui_Rules_RHvBF',
  };
  const boxIds = Object.keys(rulebooks);
  const shopCatalog = [
    { id: 'bol1', heroes: ['Alice', 'KingArthur', 'Medusa', 'Sinbad'], boards: ['Marmoreal', 'Sarpedon'] },
    { id: 'caf', heroes: ['Dracula', 'InvisibleMan', 'JekyllAndHyde', 'SherlockHolmes'], boards: ['Soho', 'BaskervilleManor'] },
    { id: 'rhvbf', heroes: ['RobinHood', 'Bigfoot'], boards: ['Yukon', 'SherwoodForest'] },
    { id: 'lrvb', heroes: ['LittleRed', 'Beowulf'], boards: ['Heorot'] },
  ];
  const renderSettingToggle = (prefab, setting, label, checked, disabled = false) => `
    <label class="u-set-row" data-prefab="${prefab}">${label}
      <span class="u-native-checkbox">
        <input type="checkbox" data-setting="${setting}" aria-label="${label}" ${checked ? 'checked' : ''} ${disabled ? 'disabled' : ''} />
        <span data-prefab="Shadow"></span><span data-prefab="Up"></span><span data-prefab="Over"></span>
        <span data-prefab="Checkmark"></span><span data-prefab="Disabled"></span>
      </span>
    </label>`;
  const state = {
    challengeSlug: null,
    difficulty: 'normal',
    screen: 'landing', // landing | tutorial_select | local_play | online_play | create_online | waiting_room | game_setup | configure_hero | challenges | deck_view | playmat | game_results
    subModal: null,    // null | settings | stats | rules | friends | shop | direbytes | confirm_exit | confirm_reconnect | confirm_resign | password_prompt
    configureReturnScreen: 'game_setup',
    setupMode: 'single',
    boardId: UNMATCHED_DEFAULT_BOARD,
    p1Deck: UNMATCHED_DEFAULT_DECKS[0],
    p2Deck: UNMATCHED_DEFAULT_DECKS[1],
    p3Deck: UNMATCHED_DEFAULT_DECKS[2],
    p4Deck: UNMATCHED_DEFAULT_DECKS[3],
    playerCount: 2,
    p2Bot: true,
    seed: 42,
    editingSlot: 1,
    heroBrowserDeck: 'MedusaDeck',
    deckViewDeck: 'MedusaDeck',
    deckReturnScreen: 'configure_hero',
    rotationIdx: 0,
    settingsTab: 'general',
    statsTab: 'stats',
    shopTab: 'featured',
    playerName: readPlayerName(),
    onlineTab: 'browser',
    onlinePage: 0,
    showPasswordGames: false,
    lobbyGames: [],
    selectedRoomId: null,
    joinRoomTarget: null,
    joinPasswordInput: '',
    joinCodeInput: '',
    onlineCreatePassword: '',
    onlineCreateTimer: 'live',
    onlineRoom: null,
    onlineChat: [],
    onlineError: null,
    onlineConnected: false,
    onlineSeat: 0,
    resultsShowBoard: false,
    lastResult: null,
    stats: summarizeStats(readStored(localStorage, 'unmatched.history', [])),
  };

  let disposeStage = null;
  let rotTimer = null;
  let resizeBound = false;
  let resizeObserver;
  let disposed = false;
  const onResize = () => syncStageScale(rootEl);

  function ensureScaleSync() {
    if (disposed || !rootEl.isConnected) return;
    syncStageScale(rootEl);
    if (resizeBound) return;
    const boardRoot = rootEl.closest('.unmatched-board-root');
    if (!boardRoot) return;
    resizeBound = true;
    window.addEventListener('resize', onResize);
    resizeObserver = new ResizeObserver(onResize);
    resizeObserver.observe(boardRoot);
  }

  function ensureRotationTimer() {
    if (rotTimer) return;
    rotTimer = setInterval(() => {
      if (state.screen === 'landing' && !state.subModal) {
        state.rotationIdx = (state.rotationIdx + 1) % LANDING_ROTATIONS.length;
        render();
      }
    }, 7000);
  }

  function listPlayableBoards() {
    const all = getGameData()?.listBoardIds?.() ?? [];
    const artBacked = all.filter(id => ART_BOARD_IDS.has(id));
    return artBacked.length ? artBacked : all;
  }

  function getConfig() {
    return {
      ...(state.challengeSlug ? challengeConfig(state.challengeSlug, state.difficulty, state.p1Deck) : {}),
      boardId: state.boardId,
      decks: [state.p1Deck, state.p2Deck, state.p3Deck, state.p4Deck].slice(0, state.playerCount),
      playerCount: state.playerCount,
      seed: Number(state.seed) || 42,
      bot: state.setupMode === 'single' ? Boolean(state.p2Bot) : false,
    };
  }

  async function ensureOnlineConnected() {
    if (!onlineClient) throw new Error('online_unavailable');
    onlineClient.playerName = state.playerName;
    const reg = await onlineClient.connect();
    state.onlineConnected = true;
    state.onlineError = null;
    if (reg?.roomId && !onlineClient.match?.snapshot?.gameOver && state.screen === 'landing') {
      state.reconnectRoomId = reg.roomId;
      state.subModal = 'confirm_reconnect';
    }
    return reg;
  }

  async function refreshLobbyGames() {
    try {
      await ensureOnlineConnected();
      const res = await onlineClient.request('get_lobby_games', { showPasswordGames: state.showPasswordGames });
      state.lobbyGames = res.games ?? [];
      if (!state.lobbyGames.some(g => g.roomId === state.selectedRoomId)) {
        state.selectedRoomId = state.lobbyGames[0]?.roomId ?? null;
      }
      render();
    } catch (err) {
      state.onlineError = err.message;
      render();
    }
  }

  if (onlineClient) {
    onlineClient.addEventListener('lobby_games_updated', () => {
      if (state.screen === 'online_play') void refreshLobbyGames();
    });
    onlineClient.addEventListener('user_registered', ev => {
      state.onlineConnected = true;
      if (ev.detail?.roomId && state.screen === 'landing' && !onlineClient.match?.snapshot?.gameOver) {
        state.subModal = 'confirm_reconnect';
        render();
      }
    });
    onlineClient.addEventListener('room_state', ev => {
      state.onlineRoom = ev.detail;
      state.onlineSeat = ev.detail.seat ?? 0;
      if (Array.isArray(ev.detail.chat)) state.onlineChat = ev.detail.chat;
      if (state.screen === 'online_play' || state.screen === 'create_online' || state.screen === 'waiting_room') {
        if (!onlineClient.match || onlineClient.match?.snapshot?.gameOver) {
          state.screen = 'waiting_room';
        }
        render();
      }
    });
    onlineClient.addEventListener('chat_message', ev => {
      if (ev.detail?.message) {
        state.onlineChat = [...state.onlineChat.slice(-49), ev.detail.message];
        if (state.screen === 'waiting_room' || state.screen === 'online_play') render();
      }
    });
    onlineClient.addEventListener('lobby_game_left', () => {
      state.onlineRoom = null;
      state.onlineChat = [];
      if (state.screen === 'waiting_room') {
        state.screen = 'online_play';
        refreshLobbyGames();
      }
    });
    onlineClient.addEventListener('disconnected', () => {
      state.onlineConnected = false;
    });
  }

  /**
   * 1:1 prompt_Landing (8432f0e2a40ef4fc8fb17f7ed37c27f2.bundle)
   * 仅保留原版节点：Logo、NavigationButtons(Tutorial/Local/Online/Store)、QuitGame(Exit)、TopRightMenu(4图标)、BottomLeftContent(Username)。
   */
  function renderLanding() {
    const rot = LANDING_ROTATIONS[state.rotationIdx % LANDING_ROTATIONS.length];
    const navItems = [
      { prefab: 'Tutorial', action: 'open-tutorial-select', label: t('fe.tutorial') },
      { prefab: 'Local', action: 'go-local-play', label: t('fe.localPlay') },
      { prefab: 'Online', action: 'go-online-play', label: t('fe.online') },
      { prefab: 'Store', action: 'open-shop', label: t('fe.store') },
    ];
    const renderNavButton = ({ prefab, action, label, quit = false }) => `
      <button type="button" class="u-landing-nav-btn ${quit ? 'u-landing-quit' : ''}" data-prefab="${prefab}" data-fe-action="${action}" aria-label="${escapeHtml(label)}">
        <img class="u-landing-nav-backer" data-prefab="Backer" src="${FE_SPRITES.textBacker}" alt="" />
        ${['Up', 'Over', 'Down', 'Disabled'].map(layer => `<span class="u-landing-nav-text" data-prefab="Text_${layer}" aria-hidden="true">${escapeHtml(label)}</span>`).join('')}
      </button>`;

    return `
      ${renderBackdropLayers()}
      <div class="u-landing-chars" aria-hidden="true">
        <img class="u-rot-img" src="${rot.bg.src}" style="left:${rot.bg.left}px;top:${rot.bg.top}px;width:${rot.bg.width}px;height:${rot.bg.height}px;" alt="" />
        ${rot.layers.map(l => `<img class="u-rot-img" src="${l.src}" style="left:${l.left}px;top:${l.top}px;width:${l.width}px;height:${l.height}px;" alt="" />`).join('')}
      </div>
      <div class="u-letterbox" data-prefab="LetterBox" aria-hidden="true">
        <div class="u-letterbox-top" data-prefab="TopBar">
          <span class="u-letterbox-dark" data-prefab="Dark"></span><span class="u-letterbox-light" data-prefab="Light"></span>
        </div>
        <div class="u-letterbox-bottom" data-prefab="BottomBar">
          <span class="u-letterbox-dark" data-prefab="Dark"></span><span class="u-letterbox-light" data-prefab="Light"></span>
        </div>
      </div>
      <img class="u-landing-logo" src="${FE_SPRITES.logo}" alt="Unmatched" />
      <nav class="u-landing-nav" data-prefab="NavigationButtons">
        ${navItems.map(renderNavButton).join('')}
      </nav>
      ${renderNavButton({ prefab: 'QuitGame', action: 'open-confirm-exit', label: t('fe.exit'), quit: true })}
      <div class="u-topright-menu" data-prefab="TopRightMenu">
        ${renderHexIconBtn(FE_SPRITES.iconSettings, 'open-settings', t('fe.settings'), { escapeHtml })}
        ${renderHexIconBtn(FE_SPRITES.iconFriends, 'open-friends', t('fe.friends'), { escapeHtml })}
        ${renderHexIconBtn(FE_SPRITES.iconStats, 'open-stats', t('fe.playerStats'), { escapeHtml })}
        ${renderHexIconBtn(FE_SPRITES.iconDireBytes, 'open-direbytes', t('fe.direbytes'), { escapeHtml })}
      </div>
      <div class="u-bottom-right-user" data-prefab="BottomLeftContent">
        <span class="u-username" data-prefab="Username">${escapeHtml(state.playerName)}</span>
        <img class="u-grm-icon" data-prefab="GRM_Button" src="${FE_SPRITES.grmIcon}" alt="" />
      </div>
    `;
  }

  /**
   * 1:1 prompt_Tutorial_Select (298d3668c4ce29e37eba49091042c39b.bundle)
   * P_ui_Header + Modal[460,190,1000x700] + P_ui_TutorialEntry[596x120] + P_ui_Separator + Back
   */
  function renderTutorialSelect() {
    const completedTut = readStored(localStorage, 'unmatched.tutorialCompleted', false);
    const body = `
      <div class="u-tut-scrollview" data-prefab="Scrollview">
        <button type="button" class="u-tut-entry" data-prefab="P_ui_TutorialEntry" data-fe-action="start-tutorial">
          <span class="u-tut-state u-tut-up" data-prefab="Up" aria-hidden="true"></span>
          <span class="u-tut-state u-tut-over" data-prefab="Over" aria-hidden="true"></span>
          <span class="u-tut-state u-tut-down" data-prefab="Down" aria-hidden="true"></span>
          <img data-prefab="Avatar" class="u-tut-avatar" src="${FE_SPRITES.tutorialAvatarAlice}" alt="" />
          <span class="u-tut-meta">
            <span class="u-tut-title" data-prefab="Title">${escapeHtml(t('tutorial.game1.title'))}</span>
            <span class="u-tut-break" data-prefab="Break"></span>
            <span class="u-tut-sub" data-prefab="Subtitle">${escapeHtml(t('tutorial.game1.subtitle'))}</span>
          </span>
          <img class="u-tut-done" data-prefab="Completed" src="${FE_SPRITES.checkMark}" alt="" ${completedTut ? '' : 'hidden'} />
          <img class="u-tut-done" data-prefab="Locked" src="${FE_SPRITES.lockedIcon}" alt="" hidden />
          <img class="u-tut-done" data-prefab="SaveIcon" src="${FE_SPRITES.saveIcon}" alt="" hidden />
        </button>
        <div class="u-tut-separator" data-prefab="P_ui_Separator">
          <img class="u-tut-sep-bg" src="${FE_SPRITES.separatorBacker}" alt="" />
          <span>${escapeHtml(t('tutorial.advanced.separator'))}</span>
        </div>
        <div class="u-tut-advanced">
          ${['ftt.doors.1', 'ftt.doors.2', 'ftt.doors.3', 'ftt.doors.4', 'ftt.secretpassage', 'ftt.exhaust', 'ftt.hand.limit', 'ftt.lastsidekick'].map(key => `<p>${escapeHtml(t(key).replace(/<[^>]*>/g, ''))}</p>`).join('')}
        </div>
      </div>
      <input class="u-native-scrollbar" type="range" min="0" max="100" value="0" data-scroll-target=".u-tut-scrollview" data-prefab="scrollbar_Default" aria-label="${escapeHtml(t('fe.tutorial'))}" />
      <img src="${FE_SPRITES.sword}" data-prefab="Anim_Spinner" alt="" hidden />
    `;
    return `
      ${renderBackdropLayers()}
      ${renderHeader(t('fe.tutorial'), { escapeHtml })}
      ${renderFooterBar()}
      ${renderDialogBox(460, 190, 1000, 700, 'red', body)}
      ${renderBackBtn('go-landing', t('fe.back'), { escapeHtml })}
    `;
  }

  /**
   * 1:1 prompt_SinglePlayer_Select (3cbdeacd7f969a048df65ba346542151.bundle)
   * 3张 324×680 卡片（pos -360 / 0 / +360），ImageMask 严格使用 frm_LocalPlayButtonMask 裁剪，无直角溢边。
   */
  function renderLocalPlay() {
    const cards = [
      { x: 438, action: 'pick-challenges', prefab: 'P_ui_ChallengesButton', art: FE_SPRITES.localChallenges, title: t('fe.challenges') },
      { x: 798, action: 'pick-single', prefab: 'P_ui_SinglePlayerButton ', art: FE_SPRITES.localVersus, title: t('fe.singlePlayer') },
      { x: 1158, action: 'pick-pass-play', prefab: 'P_ui_PassAndPlayButton', art: FE_SPRITES.localPassPlay, title: t('fe.passAndPlay') },
    ];
    return `
      ${renderBackdropLayers()}
      ${renderHeader(t('fe.localPlay'), { compact: true, escapeHtml })}
      ${renderFooterBar()}
      ${cards.map(c => `
        <button type="button" class="u-sp-card" style="left:${c.x}px;top:200px;" data-prefab="${c.prefab}" data-fe-action="${c.action}">
          <span class="u-sp-shadow" data-prefab="Shadow" aria-hidden="true"></span>
          <span class="u-sp-masked" data-prefab="ImageMask">
            <img class="u-sp-art" src="${c.art}" alt="" />
            <span class="u-sp-glow" data-prefab="GlowLines" aria-hidden="true">
              <img src="${FE_SPRITES.localGlow}" alt="" /><img src="${FE_SPRITES.localGlow}" alt="" />
              <img src="${FE_SPRITES.localGlowReverse}" alt="" /><img src="${FE_SPRITES.localGlowReverse}" alt="" />
              <img src="${FE_SPRITES.localGlowReverse}" alt="" />
            </span>
            <span class="u-sp-title-backer" data-prefab="TitleBacker"></span>
          </span>
          <img class="u-sp-frame" data-prefab="Up" src="${FE_SPRITES.localCardFrame}" alt="" />
          <span class="u-sp-state" data-prefab="Over"></span>
          <span class="u-sp-state" data-prefab="Down"></span>
          <img class="u-sp-design-l" src="${FE_SPRITES.defaultDesign}" alt="" />
          <img class="u-sp-design-r" src="${FE_SPRITES.defaultDesign}" alt="" />
          <span class="u-sp-label" data-prefab="TitleText">${escapeHtml(c.title)}</span>
          ${c.action === 'pick-challenges' ? '' : `<img hidden data-prefab="P_ui_SaveIcon" src="${c.action === 'pick-single' ? FE_SPRITES.inProgressIcon : FE_SPRITES.saveIcon}" alt="" />`}
        </button>
      `).join('')}
      ${renderBackBtn('go-landing', t('fe.back'), { escapeHtml })}
    `;
  }

  /**
   * 1:1 prompt_OnlinePlay_Select (d34603070ab45dc275fafc953bcbfb3f.bundle)
   */
  function renderChatPanel(waiting = false) {
    const messages = waiting ? state.onlineChat : [];
    const preview = messages.at(-1);
    return `
      <div class="u-chat-panel" data-prefab="scroll_Chat_Panel" style="left:${waiting ? 1380 : 1330}px;top:150px;width:${waiting ? 520 : 570}px;height:${waiting ? 821 : 803}px;">
        ${renderDialogBox(0, 0, waiting ? 520 : 570, waiting ? 821 : 803, 'grey', `
          <div class="u-chat-head">${escapeHtml(t('online.chatHeader'))}</div>
          <div class="u-chat-log" data-prefab="P_ui_ScrollView" role="log">
            ${messages.map(m => `<div class="u-chat-line" data-prefab="scroll_Chat_Entry"><strong>${escapeHtml(m.playerName)}</strong> ${escapeHtml(m.text)}</div>`).join('')}
          </div>
          <div data-prefab="widget_ChatMessagePreview" hidden>${preview ? escapeHtml(preview.text) : ''}</div>
          <form id="u-wfp-chat-form" class="u-chat-input-bar" data-prefab="ChatInputContainer">
            <input id="u-wfp-chat-input" class="u-chat-input u-native-input" type="text" aria-label="${escapeHtml(t('online.chatHeader'))}" placeholder="${escapeHtml(t('online.chatPlaceholder'))}" maxlength="300" ${waiting ? '' : 'disabled'} />
            <button type="submit" class="u-chat-send-btn" data-prefab="Send" aria-label="${escapeHtml(t('online.send'))}" ${waiting ? '' : 'disabled'}></button>
          </form>
        `)}
      </div>
    `;
  }

  function renderOnlinePlay() {
    const active = state.onlineTab === 'active';
    const matching = state.lobbyGames.filter(g => g.status === (active ? 'active' : 'waiting'));
    // Ten rows fit between the top of ServerPane and the pagination controls.
    const pageSize = 10;
    const pages = Math.max(1, Math.ceil(matching.length / pageSize));
    state.onlinePage = Math.min(state.onlinePage, pages - 1);
    const games = matching.slice(state.onlinePage * pageSize, (state.onlinePage + 1) * pageSize);
    const selected = games.find(g => g.roomId === state.selectedRoomId) ?? games[0];
    state.selectedRoomId = selected?.roomId ?? null;
    const columns = [
      ['Password', 'online.password'], ['Name', 'online.colName'], ['GameType', 'gameoptions.gametype'], ['RandomHeroes', 'gameoptions.randomheroes'],
      ['Timer', 'online.colTimer'], ['Map', 'online.colBoard'], ['PlayerSlots', 'online.colPlayers'],
    ];
    return `
      ${renderBackdropLayers()}
      ${renderHeader(t('online.title'), { showTitleBacker: false, escapeHtml })}
      ${renderFooterBar()}
      <div class="u-online-browser" data-prefab="Browser">
        <img class="u-online-tab-bg" src="${active ? FE_SPRITES.onlineTab1 : FE_SPRITES.onlineTab0}" alt="" />
        <button type="button" class="u-online-tab-btn u-tab-left ${active ? '' : 'active'}" data-fe-action="online-tab-browser">${escapeHtml(t('online.tabBrowser'))}</button>
        <button type="button" class="u-online-tab-btn u-tab-right ${active ? 'active' : ''}" data-fe-action="online-tab-active">${escapeHtml(t('online.tabActive'))}</button>
        <div class="u-online-pw-filter">
          <img class="u-online-pw-icon" src="${FE_SPRITES.lockedIcon}" alt="" />
          <span class="u-online-pw-label">${escapeHtml(t('online.showPassword'))}</span>
          <label class="u-native-checkbox u-online-pw-toggle" data-prefab="PasswordToggle" title="${escapeHtml(t('online.showPassword'))}">
            <input type="checkbox" id="u-online-show-pw" aria-label="${escapeHtml(t('online.showPassword'))}" ${state.showPasswordGames ? 'checked' : ''} />
            <span data-prefab="Shadow"></span><span data-prefab="Up"></span><span data-prefab="Over"></span>
            <span data-prefab="Checkmark"></span><span data-prefab="Disabled"></span>
          </label>
        </div>

        <div class="u-online-headers" data-prefab="Headers">
          ${columns.map(([name, key]) => `<span data-prefab="HeaderColumn${name}">${key ? nativeLabel(key) : ''}</span>`).join('')}
        </div>
        <div class="u-online-scroll ${pages > 1 ? 'paginated' : ''}" data-prefab="${active ? 'ActivePane' : 'ServerPane'}">
          ${games.length === 0 ? `<div class="u-online-empty">${escapeHtml(t('online.noGames'))}</div>` : games.map(g => `
            <button type="button" class="u-online-row ${g === selected ? 'selected' : ''}" data-prefab="${active ? 'scroll_ActiveGameEntry' : 'scroll_AvailableGameEntry'}" data-fe-action="select-room-${escapeHtml(g.roomId)}" aria-pressed="${g === selected}">
              <img class="u-online-row-state" data-prefab="ToggleGraphic" src="${FE_SPRITES.rowSelected}" alt="" />
              <span>${g.hasPassword ? `<img src="${FE_SPRITES.lockedIcon}" alt="${escapeHtml(t('online.password'))}" />` : ''}</span>
              <span>${escapeHtml(g.name)}</span><span>${escapeHtml(t('fe.online'))}</span><span></span>
              <span><img class="u-timer-ico" src="${g.timerMode === 'live' ? FE_SPRITES.timerLive : FE_SPRITES.timerCasual}" alt="${escapeHtml(t(g.timerMode === 'live' ? 'online.timerLive' : 'online.timerCasual'))}" /></span>
              <span>${escapeHtml(boardName(g.boardId))}</span><span>${g.playerCount}/${g.totalSeats ?? 2}</span>
            </button>`).join('')}
        </div>
        ${pages > 1 ? `<div data-prefab="Pagination" class="u-online-pagination">
          <button type="button" class="u-page-icon" data-prefab="btn_Decrement" data-fe-action="lobby-page-prev" aria-label="−" ${state.onlinePage === 0 ? 'disabled' : ''}><img src="${FE_SPRITES.arrowLeft}" alt="" /></button>
          <span data-prefab="PageText">${state.onlinePage + 1}/${pages}</span>
          <button type="button" class="u-page-icon" data-prefab="btn_Increment" data-fe-action="lobby-page-next" aria-label="+" ${state.onlinePage === pages - 1 ? 'disabled' : ''}><img src="${FE_SPRITES.arrowRight}" alt="" /></button>
        </div>` : ''}
        ${state.onlineError ? `<div class="u-online-err" role="alert">${escapeHtml(t('online.errorRoom', { code: state.onlineError }))}</div>` : ''}
        <img class="u-online-footer-tex" src="${FE_SPRITES.onlineTabFooter}" alt="" />
      </div>
      ${renderChatPanel()}
      ${renderBackBtn('go-landing', t('fe.back'), { escapeHtml })}
      ${renderDefaultBtn(t('online.createMatch'), 'go-create-online', { x: 300, y: 994, prefab: 'btn_Create', escapeHtml })}
      ${state.subModal === 'password_prompt' ? `
        <form id="u-password-form" class="u-password-form" data-prefab="inputfield_Password_Container">
          <input id="u-pw-modal-input" type="password" class="u-cfg-input u-native-input" aria-label="${escapeHtml(t('online.passwordPrompt'))}" placeholder="${escapeHtml(t('online.passwordPrompt'))}" value="${escapeHtml(state.joinPasswordInput)}" />
          ${renderDefaultBtn(t('online.joinBtn'), 'confirm-join-password', { prefab: 'btn_Join', escapeHtml })}
        </form>` : renderDefaultBtn(t('online.joinBtn'), 'join-selected-room', { x: 976, y: 994, prefab: 'btn_Join', disabled: !selected || active, escapeHtml })}
    `;
  }

  /**
   * 1:1 prompt_CreateGameOnline / prompt_CreateGameOffline / prompt_CreateGamePassAndPlay
   */
  function renderGameSetup({ isOnline = false } = {}) {
    const boards = listPlayableBoards();
    const deckForSlot = slot => [state.p1Deck, state.p2Deck, state.p3Deck, state.p4Deck][slot - 1];
    const title = isOnline
      ? t('online.createMatch')
      : (state.setupMode === 'single' ? t('fe.singlePlayer') : t('fe.passAndPlay'));

    const renderSlot = (slot, meta, isBot) => {
      const key = meta?.key ?? 'None';
      return resolveUnmatchedImages(`
        <div class="u-cfg-player-card" data-prefab="widget_PlayerEntry">
          <div class="u-cfg-player-frame" data-prefab="PlayerFrame">
            <img class="u-cfg-flag-base" src="${FE_SPRITES.flagBase}" data-prefab="FrameBacker" alt="" />
            <button type="button" class="u-cfg-slot-type" data-fe-action="toggle-player-type" data-prefab="PlayerTypeIcon" ${slot !== 2 || !meta || state.setupMode !== 'single' ? 'disabled' : ''}>
              <img src="${isBot ? FE_SPRITES.cpuIcon : FE_SPRITES.humanIcon}" alt="" />
              <span data-prefab="PlayerTypeText (TMP)">${escapeHtml(!meta ? t('online.waitingOpponent') : isBot ? t('fe.aiPlayer') : t('fe.humanPlayer'))}</span>
            </button>
          </div>
          <div class="u-cfg-avatar-frame" data-prefab="AvatarFrame">
            <img class="u-cfg-flag-art" src="/assets/unmatched/extracted-ui/avatars/avatar_Flag_${key}.png" data-prefab="AvatarImage" alt="" />
            ${meta?.sidekickShort && SIDEKICK_ART_HEROES.has(key) ? resolveUnmatchedImages(`<img class="u-cfg-slot-sidekick" src="/assets/unmatched/extracted-ui/banners/sidekick_Banner_${key}.png" data-prefab="Sidekick" alt="" />`) : ''}
            ${meta ? `<span class="u-cfg-hero-name" data-prefab="HeroName (TMP)">${escapeHtml(localizedFighter(key))}</span>` : ''}
          </div>
          ${meta ? `
            ${renderDefaultBtn(t('fe.selectHero'), `edit-hero-${slot}`, { x: 10, y: 120, w: 58, h: 52, prefab: 'EditButton', icon: FE_SPRITES.editIcon, escapeHtml })}
            <button type="button" class="u-cfg-arrow u-cfg-prev" data-fe-action="prev-hero-${slot}" data-prefab="LeftArrowButton" aria-label="${escapeHtml(t('fe.selectHero'))}"></button>
            <button type="button" class="u-cfg-arrow u-cfg-next" data-fe-action="next-hero-${slot}" data-prefab="RightArrowButton" aria-label="${escapeHtml(t('fe.selectHero'))}"></button>` : ''}
        </div>`);
    };

    return resolveUnmatchedImages(`
      ${renderBackdropLayers()}
      ${renderHeader(title, { escapeHtml })}
      ${renderFooterBar()}
      <div class="u-setup-left" data-prefab="LeftSide">
        <div class="u-setup-rows">
          <label class="u-config-row" data-prefab="dropdown_Map">
            <span>${escapeHtml(t('ui.battlefield'))}</span>
            <select id="fe-board-select" class="u-cfg-select u-native-select">
              ${boards.map(id => `<option value="${id}" ${id === state.boardId ? 'selected' : ''}>${escapeHtml(boardName(id))}</option>`).join('')}
            </select>
          </label>
          <label class="u-config-row" data-prefab="dropdown_GameType">
            <span>${escapeHtml(nativeLabel('gameoptions.gametype', isOnline ? 'fe.online' : 'fe.localPlay'))}</span>
            <select id="u-game-type" class="u-cfg-select u-native-select" aria-label="${nativeLabel('gameoptions.gametype', isOnline ? 'fe.online' : 'fe.localPlay')}" ${isOnline ? 'disabled' : ''}>
              ${isOnline ? `<option>${escapeHtml(t('fe.online'))}</option>` : [['single','fe.singlePlayer'], ['pass','fe.passAndPlay']].map(([mode, key]) =>
                `<option value="${mode}" ${state.setupMode === mode ? 'selected' : ''}>${escapeHtml(t(key))}</option>`).join('')}
            </select>
          </label>
          <label class="u-config-row" data-prefab="dropdown_PlayerCount">
            <span>${escapeHtml(t('online.colPlayers'))}</span>
            <select id="u-player-count" class="u-cfg-select u-native-select">
              <option value="2" ${state.playerCount === 2 ? 'selected' : ''}>2 players</option>
              <option value="4" ${state.playerCount === 4 ? 'selected' : ''}>2v2</option>
            </select>
          </label>
          ${!isOnline && state.p2Bot ? `<div class="u-config-row" data-prefab="dropdown_AIDifficulty">
            <span>${escapeHtml(t('fe.aiPlayer'))}</span>
            <select class="u-cfg-select u-native-select" aria-label="${escapeHtml(t('fe.aiPlayer'))}" disabled><option>${escapeHtml(t('fe.aiPlayer'))}</option></select>
          </div>` : ''}
          ${isOnline ? `
            <div data-prefab="OnlineSettings">
              <label class="u-native-checkbox u-unavailable-random" data-prefab="toggle_randomHeroes" hidden>
                <input type="checkbox" disabled /><span data-prefab="Up"></span><span data-prefab="Disabled"></span>
              </label>
              <label class="u-config-row" data-prefab="inputfield_Password_Container">
                <span>${escapeHtml(t('online.password'))}</span>
                <input id="u-online-room-pw" type="password" class="u-cfg-input u-native-input" value="${escapeHtml(state.onlineCreatePassword)}" maxlength="40" />
              </label>
              <label class="u-config-row" data-prefab="dropdown_Timer">
                <span>${escapeHtml(t('online.timerMode'))}</span>
                <select id="u-online-timer" class="u-cfg-select u-native-select">
                  <option value="live" ${state.onlineCreateTimer === 'live' ? 'selected' : ''}>${escapeHtml(t('online.timerLive'))}</option>
                  <option value="casual" ${state.onlineCreateTimer === 'casual' ? 'selected' : ''}>${escapeHtml(t('online.timerCasual'))}</option>
                </select>
              </label>
            </div>` : ''}
        </div>
        <div class="u-map-preview-frame" data-prefab="MapSelection">
          <img class="u-map-preview-art" src="/assets/unmatched/extracted-ui/maps/map_${state.boardId}.png" alt="${escapeHtml(boardName(state.boardId))}" />
          <div class="u-map-preview-border" data-prefab="MapBorder" aria-hidden="true"></div>
          <div class="u-cfg-mech-val" data-prefab="MechanicsRoot">${escapeHtml(t(boardMechanicsKey(getGameData(), state.boardId)))}</div>
        </div>
      </div>

      <div class="u-setup-right" data-prefab="RightSide">
        <div class="u-player-entry-layout" data-prefab="PlayerEntryLayout">
          ${isOnline ? '' : resolveUnmatchedImages('<img class="u-cfg-vs-center" data-prefab="VS_Center" src="/assets/unmatched/extracted-ui/game_config/icon_VS_CreateGame.png" alt="" />')}
          ${[1, 2, 3, 4].slice(0, state.playerCount).map(slot => renderSlot(slot, getHeroMeta(getGameData(), deckForSlot(slot)), !isOnline && slot === 2 && state.setupMode === 'single' && state.p2Bot)).join('')}
        </div>
      </div>

      ${renderBackBtn(isOnline ? 'go-online-play' : 'go-local-play', t('fe.back'), { escapeHtml })}
      ${renderDefaultBtn(t('fe.confirm'), isOnline ? 'confirm-create-online' : 'start-match-now', {
        x: 800, y: 994, prefab: 'btn_Confirm', escapeHtml,
      })}
    `);
  }

  /**
   * 1:1 Prompt_WaitingForPlayers (f1f9d0a678322d7ef366b54c71a27a7c.bundle)
   */
  function renderWaitingRoom() {
    const room = state.onlineRoom;
    const seat = state.onlineSeat ?? 0;
    const slots = room?.slots ?? Array.from({ length: room?.totalSeats ?? 2 }, () => null);
    const renderCol = (idx) => {
      const slot = slots[idx];
      const key = slot ? heroKeyForDeck(slot.deckId) : 'None';
      return resolveUnmatchedImages(`
        <div class="u-wfp-slot" data-prefab="${slot ? 'OpenSlot_Filled' : 'OpenSlot_Waiting'}">
          <div class="u-wfp-banner-mask">
            <img class="u-wfp-avatar" src="/assets/unmatched/extracted-ui/avatars/avatar_BannerHeader_${key}.png" alt="" />
          </div>
          <img class="u-wfp-backer" src="${slot ? FE_SPRITES.bannerFilled : FE_SPRITES.bannerWaiting}" alt="" />
          <div class="u-wfp-header-wrap">
            <img class="u-wfp-header" src="${slot ? resolveUnmatchedImages(`/assets/unmatched/extracted-ui/banners/frm_BannerHeader_${key}.png`) : FE_SPRITES.openWaitingHeader}" alt="" />
            <span class="u-wfp-header-title">${escapeHtml(slot ? localizedFighter(key) : t('online.waitingOpponent'))}</span>
          </div>
          ${slot ? `<div class="u-wfp-player-name" style="background-image:url('${FE_SPRITES.bannerSubheader}')">${escapeHtml(slot.playerName)}</div>` : ''}
          ${slot && SIDEKICK_ART_HEROES.has(key) ? resolveUnmatchedImages(`<div class="u-wfp-sidekick" data-prefab="Sidekick"><img src="/assets/unmatched/extracted-ui/game_config/token_Sidekick_${key}.png" alt="" /><span>${getHeroMeta(getGameData(), slot.deckId).sidekickCount}</span></div>`) : ''}
          ${slot && idx === seat ? renderDefaultBtn(t('online.changeHero'), 'edit-online-hero', { x: 119, y: 580, w: 74, h: 64, prefab: 'EditButton', icon: FE_SPRITES.editIcon, escapeHtml }) : ''}
        </div>
      `);
    };
    const bothSeated = slots.length > 0 && slots.every(Boolean);
    const allReady = bothSeated && slots.every(slot => slot.ready);
    const isHost = seat === 0;
    const board = room?.boardId ?? state.boardId;
    return resolveUnmatchedImages(`
      ${renderBackdropLayers()}
      ${renderHeader(room ? room.name : t('online.title'), { escapeHtml })}
      ${renderFooterBar()}
      <div class="u-wfp-content" data-prefab="Content_Players">
        <div class="u-wfp-players" data-prefab="Players">
          ${slots.map((_, idx) => `${idx ? `<img class="u-wfp-vs" src="${FE_SPRITES.vsShield}" alt="" data-prefab="VS" />` : ''}${renderCol(idx)}`).join('')}
        </div>
        <div class="u-wfp-config" data-prefab="GameConfiguration">
          ${!bothSeated ? `<div class="u-wfp-reminder" data-prefab="JoinGameReminder">${escapeHtml(t('online.waitingOpponent'))}</div>` : ''}
          <div class="u-config-row" data-prefab="Row_GameType"><span>${escapeHtml(nativeLabel('gameoptions.gametype', 'fe.online'))}</span><strong>${escapeHtml(t('fe.online'))}</strong></div>
          <div class="u-config-row" data-prefab="Row_AIDifficulty" hidden></div>
          <div class="u-config-row" data-prefab="Row_RandomHeroes" hidden></div>
          <div class="u-config-row" data-prefab="Row_Map"><span>${escapeHtml(t('ui.battlefield'))}</span><strong>${escapeHtml(boardName(board))}</strong></div>
          <div class="u-config-row" data-prefab="Row_Timer"><span>${escapeHtml(t('online.timerMode'))}</span><strong>${escapeHtml(t(room?.timerMode === 'casual' ? 'online.timerCasual' : 'online.timerLive'))}</strong></div>
          <div class="u-config-row" data-prefab="Row_Password" ${room?.hasPassword ? '' : 'hidden'}><span>${escapeHtml(t('online.password'))}</span><img src="${FE_SPRITES.lockedIcon}" alt="" /></div>
          <div class="u-wfp-map" data-prefab="Map">
            <img class="u-map-preview-art" src="/assets/unmatched/extracted-ui/maps/map_${board}.png" alt="" />
            <div class="u-map-preview-border" data-prefab="MapBorder" aria-hidden="true"></div>
          </div>
          ${state.onlineError ? `<div class="u-online-err" role="alert">${escapeHtml(t('online.errorRoom', { code: state.onlineError }))}</div>` : ''}
        </div>
      </div>
      ${renderChatPanel(true)}
      ${renderBackBtn('leave-online-room', t('fe.back'), { escapeHtml })}
      <div class="u-wfp-footer" data-prefab="BottomRightButtons">
        ${renderDefaultBtn(t('online.leaveRoom'), 'leave-online-room', { prefab: 'btn_Leave', escapeHtml })}
        ${seat >= 0 ? renderDefaultBtn(t(slots[seat]?.ready ? 'online.slotReady' : 'fe.confirm'), 'confirm-online-ready', { disabled: !slots[seat] || slots[seat].ready, prefab: 'btn_Ready', escapeHtml }) : ''}
        ${isHost ? renderDefaultBtn(t('online.startMatch'), 'start-online-match', { disabled: !allReady, prefab: 'btn_StartEarly', escapeHtml }) : ''}
      </div>
    `);
  }

  /**
   * 1:1 prompt_ConfigurePlayer (fea631c66a57009191717d96a2886c22.bundle)
   * 严格按 1920x1080 坐标摆放 HeroListContainer[76.8,203,652.8x674]、HeroArea[745,61.9,900x896.2]、HeroRotator[992.96,190,456x700]
   */
  function renderConfigureHero() {
    const decks = getGameData()?.listDeckIds?.() ?? [];
    const curDeck = state.editingSlot === 'online'
      ? (state.onlineRoom?.slots?.[state.onlineSeat]?.deckId ?? state.p1Deck)
      : state.editingSlot === 0
        ? state.heroBrowserDeck
        : (state.editingSlot === 1 ? state.p1Deck : state.p2Deck);
    const meta = getHeroMeta(getGameData(), curDeck);
    const key = meta.key;
    const abilityHtml = getLocaleAbilityHtml(key);

    return resolveUnmatchedImages(`
      ${renderBackdropLayers()}
      ${renderHeader(t('fe.selectHero'), { escapeHtml })}
      ${renderFooterBar()}

      <div class="u-cfg-hero-list" data-prefab="HeroList">
        ${decks.map(did => {
          const dk = heroKeyForDeck(did);
          const sel = did === curDeck;
          return resolveUnmatchedImages(`
            <button type="button" class="u-hero-tile ${sel ? 'selected' : ''}" data-fe-action="choose-hero-${did}" title="${escapeHtml(localizedFighter(dk))}">
              <img class="u-tile-bg" src="${FE_SPRITES.playerListFrame}" alt="" />
              <img class="u-tile-icon" src="/assets/unmatched/extracted-ui/game_config/configPlayerIcon_${dk}.png" alt="${escapeHtml(localizedFighter(dk))}" />
              ${sel ? `<img class="u-tile-sel" data-prefab="Checkmark" src="${FE_SPRITES.playerListSelected}" alt="" />` : ''}
            </button>
          `);
        }).join('')}
      </div>

      <div class="u-cfg-hero-area">
        <img class="u-hero-backer" src="/assets/unmatched/extracted-ui/game_config/configPlayerBacker_${key}.png" alt="" />
        <img class="u-hero-header-img" src="/assets/unmatched/extracted-ui/game_config/configPlayerHeader_${key}.png" alt="" />
        <div class="u-hero-header-title">${escapeHtml(localizedFighter(key))}</div>

        <div class="u-hero-stats-panel" data-prefab="HeroStats">
          <img class="u-stats-backer-img" src="${FE_SPRITES.heroStatsBacker}" alt="" />
          <img class="u-hero-fighting" data-prefab="Fighting" src="${meta.isRanged ? FE_SPRITES.rangedIcon : FE_SPRITES.meleeIcon}" alt="${escapeHtml(t(meta.isRanged ? 'fe.ranged' : 'fe.melee'))}" />
          <div class="u-hero-health" data-prefab="Health"><img src="${FE_SPRITES.healthHeart}" alt="" /><span>${meta.health}</span></div>
          <div class="u-hero-move" data-prefab="Move"><img src="${FE_SPRITES.moveSmallIcon}" alt="" /><span>${meta.move}</span></div>
        </div>

        <div class="u-hero-deck-preview" data-prefab="Deck">
          <img class="u-deck-cardback" data-prefab="DeckImage" src="/assets/unmatched/extracted-ui/game_config/configPlayer_CardBack_${key}.png" alt="" />
          ${renderDefaultBtn(t('fe.viewDeck'), 'open-hero-deck', { x: 39, y: 180, w: 74, h: 64, prefab: 'btn_ShowDeck', icon: FE_SPRITES.magnifyIcon, escapeHtml })}
        </div>

        ${meta.sidekickShort ? resolveUnmatchedImages(`
          <div class="u-hero-sidekick-panel" data-prefab="Sidekick">
            <div class="u-sk-header"><img src="/assets/unmatched/extracted-ui/game_config/configPlayerHeader_Sidekick_${key}.png" alt="" /><span>${escapeHtml(localizedFighter(meta.sidekickShort))}</span></div>
            <div class="u-sk-frame">
              <img class="u-sk-panel-bg" src="${FE_SPRITES.sidekickStatsBacker}" alt="" />
              ${SIDEKICK_ART_HEROES.has(key) ? resolveUnmatchedImages(`<img class="u-sk-token" src="/assets/unmatched/extracted-ui/game_config/token_Sidekick_${key}.png" alt="" />`) : ''}
              ${meta.sidekickHealth ? `<div class="u-sk-hp"><img src="${FE_SPRITES.healthHeart}" alt="" /><span>${meta.sidekickHealth}</span></div>` : ''}
            </div>
          </div>`) : ''}

        <div class="u-hero-ability-panel" data-prefab="Abilities">
          <img class="u-ability-splatter" src="${FE_SPRITES.abilitySplatter}" alt="" />
          <img class="u-ability-backer-img" src="${FE_SPRITES.abilityInfoBacker}" alt="" />
          <div class="u-ability-avatar" data-prefab="IconFrame">
            <img src="${FE_SPRITES.abilityInfoIcon}" alt="" />
            <img data-prefab="HeroIcon" src="/assets/unmatched/extracted-ui/game_config/configPlayerIcon_${key}.png" alt="" />
          </div>
          <div class="u-ability-text" data-prefab="AbilityText">${abilityHtml || ''}</div>
        </div>
      </div>

      <div class="u-hero-rotator-stage" data-prefab="HeroRotator" data-hero-stage="${key}"></div>

      ${renderBackBtn(state.configureReturnScreen === 'waiting_room' ? 'go-waiting-room' : 'go-setup', t('fe.back'), { escapeHtml })}
      ${renderDefaultBtn(t('fe.confirm'), 'confirm-hero-pick', { x: 1526, y: 991, w: 320, h: 64, style: 'default', escapeHtml })}
    `);
  }

  /**
   * 1:1 prompt_ChallengesSelect (005bff48652506e4bce9cf65caee738a.bundle)
   */
  function renderChallenges() {
    const completed = readStored(localStorage, 'unmatched.challenges', []);
    const c = challenges.find(x => x.slug === state.challengeSlug) ?? challenges[0];
    state.challengeSlug = c.slug;
    const m = c.modes[state.difficulty];
    const unlocked = challengeUnlocked(c, state.difficulty, completed);
    const hero = m.duelPlayers[0]?.deck;
    const enemy = m.duelPlayers[1]?.deck;
    return resolveUnmatchedImages(`
      ${renderBackdropLayers()}
      ${renderHeader(t('fe.challenges'), { escapeHtml })}
      ${renderFooterBar()}
      <div class="u-chal-selector"><select id="u-challenge-difficulty" class="u-native-select" data-prefab="dropdown_Default" aria-label="${escapeHtml(t('fe.challenges'))}">
        ${['normal', 'heroic'].map(d => `<option value="${d}" ${d === state.difficulty ? 'selected' : ''}>${escapeHtml(t('phase.' + d))}</option>`).join('')}
      </select></div>
      <div class="u-chal-list" data-prefab="ChallengeList">
        ${challenges.map(item => `
          <button type="button" data-prefab="widget_ChallengeBranch" class="u-chal-item ${state.challengeSlug === item.slug ? 'selected' : ''}" data-fe-action="challenge-${item.slug}">
            <div class="u-chal-item-meta">
              <span class="u-chal-item-name">${escapeHtml(t(item.categoryKey))}</span>
              ${completed.includes(item.modes[state.difficulty].scenarioName) ? `<img class="u-chal-check" src="${FE_SPRITES.checkMark}" alt="✓" />` : ''}
            </div>
          </button>
        `).join('')}
      </div>
      <div class="u-chal-detail" data-prefab="ChallengeDescription">
        <div class="u-chal-banner-wrap" data-prefab="ChallengeLayout">
          <img class="u-chal-hero-banner" src="/assets/unmatched/extracted-ui/challenges/challengeImage_${c.scenarioImage}.png" alt="" />
          <div class="u-chal-diff-tabs">
            ${['normal', 'heroic'].map(d => `
              <button type="button" class="u-chal-diff-btn ${state.difficulty === d ? 'active' : ''}" data-fe-action="difficulty-${d}" aria-pressed="${state.difficulty === d}">
                ${escapeHtml(t('phase.' + d))}
              </button>
            `).join('')}
          </div>
        </div>
        <h2 class="u-chal-title">${escapeHtml(t(c.categoryKey))}</h2>
        <p class="u-chal-flavor">${escapeHtml(t(c.flavorKey))}</p>
        <div class="u-chal-names" data-prefab="Names">
          <span data-prefab="HeroName">${getLocale() === 'zh-CN' ? '英雄' : 'Hero'} · ${hero ? escapeHtml(localizedFighter(heroKeyForDeck(hero))) : '—'}</span>
          <span data-prefab="EnemyName">${getLocale() === 'zh-CN' ? '对手' : 'Opponent'} · ${enemy ? escapeHtml(localizedFighter(heroKeyForDeck(enemy))) : '—'}</span>
          <span data-prefab="MapName">${getLocale() === 'zh-CN' ? '战场' : 'Arena'} · ${escapeHtml(boardName(c.battlefield))}</span>
        </div>
        <div class="u-chal-rules" data-difficulty="${state.difficulty}">${t(m.descriptionKey).replaceAll('\\n', '<br>')}</div>
      </div>
      ${renderBackBtn('go-local-play', t('fe.back'), { escapeHtml })}
      ${renderDefaultBtn(t('phase.start'), 'start-challenge', {
        x: 785, y: 992, w: 350, h: 64, style: 'default', disabled: !unlocked, escapeHtml,
      })}
    `);
  }

  /**
   * 1:1 prompt_DeckView (881b0d52685b225c190048cf6b8bb4a3.bundle)
   */
  function renderDeckView() {
    return `
      ${renderBackdropLayers()}
      ${renderHeader(t('fe.deckTitle'), { escapeHtml })}
      ${renderFooterBar()}
      <div class="u-deck-scroll" data-prefab="scrollview_Default"><div id="fe-deck-grid" class="u-deck-grid"></div></div>
      <img class="u-deck-footer-extend u-deck-footer-left" src="${FE_SPRITES.deckFooterLeft}" alt="" />
      <img class="u-deck-footer-extend u-deck-footer-right" src="${FE_SPRITES.deckFooterRight}" alt="" />
      <img class="u-deck-footer-ornament" src="${FE_SPRITES.deckFooter}" alt="" />
      ${renderBackBtn(state.deckReturnScreen === 'game_setup' ? 'go-setup' : 'back-to-hero-cfg', t('fe.back'), { escapeHtml })}
    `;
  }

  /**
   * 1:1 prompt_GameResults (698f4bb1af53955130c37f152ea9ddff.bundle)
   */
  function renderGameResults() {
    const confirm = renderDefaultBtn(t('fe.continue'), 'go-landing-from-results', {
      x: 1400, y: 996, prefab: 'btn_Confirm', escapeHtml,
    });
    if (state.resultsShowBoard) {
      return `
        ${renderDefaultBtn(t('fe.hideBoard'), 'toggle-results-board', { x: 1179, y: 981, w: 350, h: 80, prefab: 'btn_ViewResults', escapeHtml })}
        ${confirm}
      `;
    }

    const res = state.lastResult;
    const winnerEntries = res?.winnerEntries?.length ? res.winnerEntries : (res?.winner ? [res.winner] : []);
    const loserEntries = res?.loserEntries?.length ? res.loserEntries : (res?.loser ? [res.loser] : []);
    const winnerNames = winnerEntries.map(entry => entry?.playerLabel ?? entry?.heroLabel).filter(Boolean).join('、');
    const title = t('ui.gameOverTitle', { winners: winnerNames || t('ui.selfPlayer') });
    const renderEntry = (entry, deck, winner) => {
      const key = heroKeyForDeck(entry?.deckId ?? deck);
      return resolveUnmatchedImages(`
        <div class="u-result-col ${winner ? 'u-result-winner' : 'u-result-loser'}" data-prefab="${winner ? 'scroll_PlayerResultsEntry_Winner' : 'scroll_PlayerResultsEntry_Loser_1v1'}">
          <div class="u-result-frame" data-prefab="HeroArea">
            <div class="u-result-banner-mask" data-prefab="BannerMask">
              <img class="u-result-portrait" src="/assets/unmatched/extracted-ui/avatars/avatar_BannerHeader_${key}.png" alt="" />
            </div>
            ${winner ? `<div class="u-hero-stage-results" data-hero-stage="${key}"></div>` :
              resolveUnmatchedImages('<img class="u-result-glow" data-prefab="Glow" src="/assets/unmatched/extracted-ui/game_config/glow.png" alt="" />')}
          </div>
          <div class="u-result-plate" data-prefab="Banner">
            <img class="u-result-name-banner" src="/assets/unmatched/extracted-ui/game_config/configPlayerHeader_${key}.png" alt="" />
            ${winner ? `<img class="u-result-slash" src="${FE_SPRITES.resultSlash}" alt="" />
              <div class="u-result-heart"><img src="${FE_SPRITES.whiteHeart}" alt="" /><span>${entry?.hp ?? res?.winnerHp ?? 0}</span></div>` : ''}
            <div>
              <div class="u-result-title">${escapeHtml(entry?.playerLabel ?? '')}</div>
              <div class="u-result-hero">${escapeHtml(entry?.heroLabel ?? localizedFighter(key))}</div>
            </div>
          </div>
        </div>
      `);
    };
    return `
      ${renderBackdropLayers()}
      ${renderHeader(title, { escapeHtml })}
      ${renderFooterBar()}
      <div class="u-results-1v1${winnerEntries.length > 1 || loserEntries.length > 1 ? ' u-results-team' : ''}" data-prefab="prompt_GameResults">
        ${winnerEntries.map((entry, index) => renderEntry(entry, entry?.deckId ?? state[`p${index + 1}Deck`], true)).join('')}
        ${loserEntries.map((entry, index) => renderEntry(entry, entry?.deckId ?? state[`p${index + winnerEntries.length + 1}Deck`], false)).join('')}
      </div>
      ${renderDefaultBtn(t('fe.showBoard'), 'toggle-results-board', { x: 1400, y: 896, prefab: 'btn_ShowBoard', escapeHtml })}
      ${renderDefaultBtn(t('fe.playAgain'), 'platform-rematch', { x: 1010, y: 996, prefab: 'btn_PlayAgain', escapeHtml })}
      ${confirm}
    `;
  }

  /**
   * 1:1 次级弹窗（Settings[1218x700], PlayerStats[全屏3标签], Rules[600x538], FriendsList[600x840], Shop, DireBytes, ConfirmOrDeny[800x360]）
   */
  function renderSubModal() {
    if (!state.subModal) return '';
    const onPlaymat = state.screen === 'playmat';
    const tr = key => escapeHtml(t('phase.' + key));

    if (state.subModal === 'settings') {
      const tabs = ['general', 'gameplay', 'video', 'audio'];
      const tabTex = {
        general: resolveUnmatchedImages('/assets/unmatched/extracted-ui/settings/frm_TabActive_SettingsGeneral.png'),
        gameplay: resolveUnmatchedImages('/assets/unmatched/extracted-ui/settings/frm_TabActive_SettingsGameplay.png'),
        video: resolveUnmatchedImages('/assets/unmatched/extracted-ui/settings/frm_TabActive_SettingsVideo.png'),
        audio: resolveUnmatchedImages('/assets/unmatched/extracted-ui/settings/frm_TabActive_SettingsAudio.png'),
      }[state.settingsTab];
      const footTex = {
        general: resolveUnmatchedImages('/assets/unmatched/extracted-ui/settings/frm_TabActive_SettingsGeneral_Footer.png'),
        gameplay: resolveUnmatchedImages('/assets/unmatched/extracted-ui/settings/frm_TabActive_SettingsGameplay_Footer.png'),
        video: resolveUnmatchedImages('/assets/unmatched/extracted-ui/settings/frm_TabActive_SettingsVideo_Footer.png'),
        audio: resolveUnmatchedImages('/assets/unmatched/extracted-ui/settings/frm_TabActive_SettingsAudio_Footer.png'),
      }[state.settingsTab];

      let pageContent = '';
      if (state.settingsTab === 'general') {
        pageContent = `
          <label class="u-set-row" data-prefab="Dropdown_Languages">
            <span>${escapeHtml(t('ui.language'))}</span>
            <select id="fe-locale-select" class="u-cfg-select u-native-select">
              ${['zh-CN', 'en-US'].map(locale => `<option value="${locale}" ${getLocale() === locale ? 'selected' : ''}>${escapeHtml(new Intl.DisplayNames([locale], { type: 'language' }).of(locale))}</option>`).join('')}
            </select>
          </label>
          <div class="u-set-actions-row">
            ${renderDefaultBtn(t('settings.feedback'), 'open-feedback', { prefab: 'Button_Feedback', escapeHtml })}
            ${onPlaymat ? renderDefaultBtn(t('fe.mainMenu'), 'return-main-from-playmat', { w: 280, h: 56, fontSize: 24, escapeHtml }) : ''}
            ${onPlaymat ? renderDefaultBtn(t('online.resign'), 'open-confirm-resign', { w: 240, h: 56, fontSize: 24, escapeHtml }) : ''}
          </div>
        `;
      } else if (state.settingsTab === 'audio') {
        const sliders = [
          ['Master', 'volume', 'settings.audio.mastervolume', 'phase.volume'],
          ['Music', 'music', 'settings.audio.musicvolume', 'phase.music'],
          ['SFX', 'effectsVolume', 'settings.audio.effectsvolume'],
          ['Ambience', 'ambienceVolume', 'settings.audio.ambiencevolume'],
        ];
        pageContent = sliders.map(([type, setting, key, fallback]) => {
          const label = nativeLabel(key, fallback);
          const muted = Boolean(preferences[setting + 'Muted']);
          return `
            <div class="u-volume-setting" data-prefab="settings_VolumeSlider_${type}">
              <label for="volume-${type}">${label}</label>
              <input id="volume-${type}" data-setting="${setting}" type="range" min="0" max="100" value="${preferences[setting] ?? 75}" class="u-audio-slider" aria-label="${label || tr('audio')}" ${muted ? 'disabled' : ''} />
              <label class="u-native-checkbox u-volume-mute" data-prefab="Mute">
                <input type="checkbox" data-setting="${setting}Muted" aria-label="${label || tr('audio')}" ${muted ? 'checked' : ''} />
                <span data-prefab="Shadow"></span><span data-prefab="Up"></span><span data-prefab="Over"></span>
                <span data-prefab="Checkmark"></span>
              </label>
            </div>`;
        }).join('');
      } else if (state.settingsTab === 'gameplay') {
        const speeds = [0.5, 0.75, 1, 1.5, 2];
        pageContent = `
          <label class="u-set-row" data-prefab="settings_AnimationSpeedSlider">
            <span>${tr('speed')}</span>
            <input data-animation-speed type="range" min="0" max="4" step="1" value="${Math.max(0, speeds.indexOf(preferences.animationSpeed))}" class="u-audio-slider" list="u-speed-stops" />
            <datalist id="u-speed-stops">${speeds.map((_, i) => `<option value="${i}"></option>`).join('')}</datalist>
          </label>
          ${Object.hasOwn(localeEntries.ui, 'settings.disablewarnings')
            ? renderSettingToggle('Warnings', 'disableWarnings', nativeLabel('settings.disablewarnings'), !preferences.hints)
            : renderSettingToggle('Warnings', 'hints', tr('hints'), preferences.hints)}
          ${renderSettingToggle('CombatCamera', 'noCombatCamera', nativeLabel('settings.nocombatcamera'), preferences.noCombatCamera, true)}
          ${renderSettingToggle('LoweredHand', 'loweredHand', nativeLabel('settings.loweredhand'), preferences.loweredHand)}
          ${renderSettingToggle('FighterBorderHighlights', 'fighterBorderHighlights', nativeLabel('settings.fighterborderhighlights'), preferences.fighterBorderHighlights)}
          ${renderDefaultBtn(t('rules.openBtn'), 'open-rules', { prefab: 'P_ui_RulesButton', escapeHtml })}
        `;
      } else {
        const resolution = `${window.screen.width} × ${window.screen.height}`;
        pageContent = `
          ${[
            ['dropdown_Quality', 'settings.video.quality', getLocale() === 'zh-CN' ? '网页端自动适配' : 'Automatic (web)'],
            ['dropdown_Resolution', 'settings.video.resolution', resolution],
            ['dropdown_UIScale', 'settings.android.uiscale', '100%'],
          ].map(([prefab, key, value]) => `<label class="u-set-row" data-prefab="${prefab}">
            ${nativeLabel(key)}<select class="u-cfg-select u-native-select" disabled><option>${value}</option></select>
          </label>`).join('')}
          ${renderSettingToggle('Windowed', 'windowed', nativeLabel('settings.pc.windowed'), !document.fullscreenElement)}
          <p>${getLocale() === 'zh-CN' ? '垂直同步由浏览器自动管理。' : 'Vertical sync is managed by the browser.'}</p>
        `;
      }

      return `
        <div class="u-click-shield"></div>
        <div class="u-settings-modal" data-prefab="${onPlaymat ? 'prompt_Settings_Playmat' : 'prompt_Settings'}">
          <div class="u-settings-backer">
            <div class="u-dialog-shadow"></div>
            <div class="u-dialog-tex u-tex-grey"></div>
            <div class="u-settings-edge"></div>
          </div>
          <div class="u-settings-tabs" data-prefab="Container_Tabs">
            ${tabs.map(k => `
              <button type="button" class="u-settings-tab-btn ${state.settingsTab === k ? 'active' : ''}" data-fe-action="tab-${k}">${tr(k)}</button>
            `).join('')}
          </div>
          <div class="u-settings-page">
            <img class="u-settings-active-tex" data-prefab="TabActiveTexture" src="${tabTex}" alt="" />
            <div class="u-settings-body ${state.settingsTab === 'audio' ? 'u-settings-audio' : ''}">${pageContent}</div>
            <img class="u-settings-footer-tex" data-prefab="FooterTexture" src="${footTex}" alt="" />
          </div>
          ${renderCloseBtn('close-submodal', t('button.close'), { x: 1167, y: 62.3, escapeHtml })}
        </div>
        <div class="u-client-ver">${escapeHtml(t('fe.clientVersion'))}</div>
      `;
    }

    if (state.subModal === 'stats') {
      const st = state.stats;
      const tabTex = {
        stats: resolveUnmatchedImages('/assets/unmatched/extracted-ui/stats/frm_TabActive_PlayerStats.png'),
        history: resolveUnmatchedImages('/assets/unmatched/extracted-ui/stats/frm_TabActive_GameHistory.png'),
        achievements: resolveUnmatchedImages('/assets/unmatched/extracted-ui/stats/frm_TabActive_PlayerAchievements.png'),
      }[state.statsTab];
      const footTex = {
        stats: resolveUnmatchedImages('/assets/unmatched/extracted-ui/stats/frm_TabActive_PlayerStats_Footer.png'),
        history: resolveUnmatchedImages('/assets/unmatched/extracted-ui/stats/frm_TabActive_GameHistory_Footer.png'),
        achievements: resolveUnmatchedImages('/assets/unmatched/extracted-ui/stats/frm_TabActive_PlayerAchievements_Footer.png'),
      }[state.statsTab];

      let contentHtml = '';
      if (state.statsTab === 'stats') {
        contentHtml = `
          <div class="u-stats-overview" data-prefab="PlayerStats_Pane">
            <div class="u-stats-favorites">
              <div data-prefab="FavoriteHero"><div class="u-stat-subheader">${tr('favoriteHero')}</div>
                ${st.favoriteHero ? `<div class="u-fav-hero"><img src="${statHeroImagePath(st.favoriteHero)}" alt="" /><strong>${escapeHtml(localizedFighter(st.favoriteHero))}</strong></div>` : `<p>${getLocale() === 'zh-CN' ? '暂无记录' : 'No matches yet'}</p>`}
              </div>
              <div data-prefab="FavoriteMap"><div class="u-stat-subheader">${tr('favoriteMap')}</div>
                ${st.favoriteMap ? resolveUnmatchedImages(`<img class="u-stat-map" src="/assets/unmatched/extracted-ui/maps/map_${st.favoriteMap}.png" alt="${escapeHtml(boardName(st.favoriteMap))}" />`) : `<p>${getLocale() === 'zh-CN' ? '暂无记录' : 'No matches yet'}</p>`}
              </div>
            </div>
            <div class="u-stat-totals" data-prefab="Stats_TotalLocalOnline">
              <div class="u-stat-subheader">${tr('matches')}</div>
              <div class="u-stat-native-row"><span></span><span>${tr('matches')}</span><span>${tr('wins')}</span><span>${tr('losses')}</span></div>
              <div class="u-stat-native-row" data-prefab="Row_Total"><span>${tr('matches')}</span><span>${st.matches}</span><span>${st.wins}</span><span>${st.losses}</span></div>
              ${[['local','fe.localPlay'], ['online','fe.online']].map(([mode, key]) => {
                const results = st.history.filter(entry => entry.mode === mode);
                return `<div class="u-stat-native-row" data-prefab="Row_${mode === 'local' ? 'Local' : 'Online'}"><span>${escapeHtml(t(key))}</span><span>${results.length}</span><span>${results.filter(r => r.won).length}</span><span>${results.filter(r => !r.won).length}</span></div>`;
              }).join('')}
            </div>
          </div>
          <div class="u-stat-survival" data-prefab="Stats_Survival" hidden>
            <div data-prefab="Row_Survival">${nativeLabel('label.survival')}</div>
          </div>
          <div class="u-stat-fighter-totals" data-prefab="Stats_HeroesSidekicksCards">
            ${[['HeroesDefeated', 'label.heroesdefeated', st.heroesDefeated ?? 0], ['SidekicksDefeated', 'label.sidekicksdefeated', st.sidekicksDefeated ?? 0], ['CardsPlayed', 'label.cardsplayed', st.cardsPlayed ?? 0]]
              .map(([prefab, key, val]) => `<div data-prefab="Row_${prefab}" ${nativeLabel(key) ? '' : 'hidden'}><span>${nativeLabel(key)}</span><strong>${val}</strong></div>`).join('')}
          </div>
          <div class="u-stats-hero-grid" data-prefab="YourHeroes">
            ${st.matches ? '' : `<p class="u-stats-empty">${getLocale() === 'zh-CN' ? '暂无对局记录' : 'No matches yet'}</p>`}
            ${Object.entries(st.heroes).map(([hero, count]) => `<div class="u-stats-hero-chip">
              <img src="${statHeroImagePath(hero)}" alt="${escapeHtml(localizedFighter(hero))}" />
              <div data-prefab="WinRate">${Math.round(100 * count.wins / count.matches)}%</div>
            </div>`).join('')}
          </div>`;
      } else if (state.statsTab === 'history') {
        contentHtml = `<div class="u-stats-history-list" data-prefab="Scroll_GameHistory">
          ${st.history.map(r => `<div class="u-history-entry" data-prefab="Scroll_GameHistory">
            <span>${escapeHtml(r.date)}</span>
            <img src="${statHeroImagePath(r.hero)}" alt="${escapeHtml(localizedFighter(r.hero))}" />
            <span>${escapeHtml(boardName(r.board))}</span><span>${tr(r.won ? 'wins' : 'losses')}</span>
          </div>`).join('')}
          ${st.history.length ? '' : `<p class="u-stats-empty">${getLocale() === 'zh-CN' ? '暂无对局记录' : 'No match history yet'}</p>`}
        </div>`;
      } else {
        const labels = getLocale() === 'zh-CN'
          ? { 'first-match': '初次交锋', 'first-win': '首次胜利', wins: '百战不殆', heroes: '多面英雄', challenges: '挑战达人', cards: '熟练出牌', defeats: '击败对手' }
          : { 'first-match': 'First match', 'first-win': 'First victory', wins: 'Veteran', heroes: 'Many heroes', challenges: 'Challenger', cards: 'Card player', defeats: 'Defeated fighters' };
        const descriptions = getLocale() === 'zh-CN'
          ? { 'first-match': '完成一场对局', 'first-win': '赢得一场对局', wins: '累计赢得十场对局', heroes: '使用三位不同英雄获胜', challenges: '完成五项不同挑战', cards: '累计打出一百张牌', defeats: '累计击败十名英雄或随从' }
          : { 'first-match': 'Complete a match', 'first-win': 'Win a match', wins: 'Win ten matches', heroes: 'Win with three different heroes', challenges: 'Complete five different challenges', cards: 'Play one hundred cards', defeats: 'Defeat ten heroes or sidekicks' };
        contentHtml = `<div class="u-achievement-list" data-prefab="Container_PlayerAchievements">${getAchievements(st, readStored(localStorage, 'unmatched.challenges', [])).map(a => `<div class="u-achievement ${a.unlocked ? 'unlocked' : ''}"><div><strong>${escapeHtml(labels[a.id])}</strong><p>${escapeHtml(descriptions[a.id])}</p></div><span>${a.progress} / ${a.target}</span><span>${a.unlocked ? (getLocale() === 'zh-CN' ? '已解锁' : 'Unlocked') : (getLocale() === 'zh-CN' ? '进行中' : 'In progress')}</span></div>`).join('')}</div>`;
      }

      return `
        <div class="u-stats-fullscreen">
          ${renderBackdropLayers()}
          ${renderFooterBar()}
          <div class="u-stats-tabs">
            <button type="button" class="u-stats-tab-btn ${state.statsTab === 'stats' ? 'active' : ''}" data-fe-action="stats-tab-stats">${escapeHtml(t('fe.playerStats'))}</button>
            <button type="button" class="u-stats-tab-btn ${state.statsTab === 'history' ? 'active' : ''}" data-fe-action="stats-tab-history">${tr('history')}</button>
            <button type="button" class="u-stats-tab-btn ${state.statsTab === 'achievements' ? 'active' : ''}" data-fe-action="stats-tab-achievements">${escapeHtml(t('fe.achievements'))}</button>
          </div>
          <div class="u-stats-body">
            <img class="u-stats-tab-banner" src="${tabTex}" alt="" />
            <div class="u-stats-scroll">${contentHtml}</div>
            <img class="u-stats-footer-banner" src="${footTex}" alt="" />
          </div>
          ${renderBackBtn('close-submodal', t('fe.back'), { escapeHtml })}
        </div>
      `;
    }

    if (state.subModal === 'rules') {
      return `
        <div class="u-click-shield"></div>
        ${renderDialogBox(593.28, 292.15, 600, 538.43, 'red', `
          <div class="u-dlg-head">${escapeHtml(t('fe.rules'))}</div>
          <div class="u-rules-contents" data-prefab="Contents">
            ${boxIds.map(id => renderDefaultBtn(t('rules.box.' + id), 'rules-' + id, { prefab: rulebookPrefabs[id], w: 400, h: 64, fontSize: 26, escapeHtml })).join('')}
          </div>
          ${renderCloseBtn('close-submodal', t('button.close'), { x: 549, y: -31, escapeHtml })}
        `)}
      `;
    }

    if (state.subModal === 'friends') {
      return `
        <div class="u-click-shield"></div>
        <div class="u-friends-chat-anchor" data-prefab="ChatAnchor" hidden></div>
        ${renderDialogBox(1280, 120, 600, 840, 'red', `
          <div class="u-dlg-head">${escapeHtml(t('fe.friends'))}</div>
          <div class="u-friends-body" data-prefab="ScrollView"><p class="u-friends-help">${getLocale() === 'zh-CN' ? '输入好友提供的房间码，即可加入对局。' : 'Enter a room code shared by a friend to join a match.'}</p></div>
          <form class="u-friends-foot" data-prefab="SocialBottomButtons" id="u-code-join-form">
            <input id="u-friend-code-input" data-prefab="inputfield_Default" type="text" class="u-cfg-input u-native-input" value="${escapeHtml(state.joinCodeInput)}" placeholder="${escapeHtml(t('online.joinByCodePlaceholder'))}" maxlength="36" />
            ${renderDefaultBtn(t('online.joinBtn'), 'join-by-code-friend', { w: 156, h: 64, escapeHtml })}
          </form>
          ${renderCloseBtn('close-submodal', t('button.close'), { x: 548, y: -40, w: 88, h: 88, escapeHtml })}
        `)}
      `;
    }

    if (state.subModal === 'shop') {
      const featured = state.shopTab !== 'expansions';
      return `<div class="u-shop-fullscreen" data-prefab="prompt_Shop">
        ${renderBackdropLayers()}
        ${renderFooterBar()}
        <img class="u-shop-active" src="${featured ? FE_SPRITES.onlineTab0 : FE_SPRITES.onlineTab1}" alt="" />
        <div class="u-shop-tabs" data-prefab="Tabs">
          <button type="button" class="u-online-tab-btn ${featured ? 'active' : ''}" data-fe-action="shop-tab-featured">${nativeLabel('shop.featured', 'fe.store')}</button>
          <button type="button" class="u-online-tab-btn ${featured ? '' : 'active'}" data-fe-action="shop-tab-expansions">${nativeLabel('shop.expansions', 'shop.title')}</button>
        </div>
        <div class="u-shop-body" data-prefab="${featured ? 'FeaturedPage' : 'ExpansionPage'}">
          ${shopCatalog.map(({ id, heroes, boards }) => `
            <div class="u-shop-item" data-prefab="Expansion_${id}">
              <img class="u-shop-frame" src="${featured ? FE_SPRITES.shopFeaturedDesc : FE_SPRITES.shopExpansion}" alt="" />
              <div class="u-shop-content"><strong>${escapeHtml(t('rules.box.' + id))}</strong><div class="u-shop-heroes">${heroes.map(hero => `<div><img src="${statHeroImagePath(hero)}" alt="" /><span>${escapeHtml(localizedFighter(hero))}</span></div>`).join('')}</div><p>${getLocale() === 'zh-CN' ? '战场' : 'Arenas'}: ${boards.map(board => escapeHtml(boardName(board))).join(' · ')}</p><p>${getLocale() === 'zh-CN' ? '已包含 · 已解锁' : 'Included · Unlocked'}</p></div>
            </div>`).join('')}
          <div class="u-shop-map-list"><strong>${getLocale() === 'zh-CN' ? '全部已收录战场' : 'All included arenas'}</strong><div>${[...ART_BOARD_IDS].map(board => resolveUnmatchedImages(`<figure><img src="/assets/unmatched/extracted-ui/maps/map_${board}.png" alt="" /><figcaption>${escapeHtml(boardName(board))}</figcaption></figure>`)).join('')}</div></div>
        </div>
        ${renderBackBtn('close-submodal', t('fe.back'), { escapeHtml })}
      </div>`;
    }

    if (state.subModal === 'direbytes') {
      return `
        <div class="u-click-shield"></div>
        ${renderDialogBox(502, 200, 916, 680, 'red', `
          <div class="u-dlg-head" data-prefab="TMP_Header">${escapeHtml(t('fe.direbytes'))}</div>
          <div class="u-direbytes-body" data-prefab="scrollview_Default"><div class="u-no-alert" data-prefab="NoAlertText">${nativeLabel('direbytes.none')}</div></div>
          <div class="u-direbytes-divider" data-prefab="Divider"></div>
          ${renderDefaultBtn(t('button.close'), 'close-submodal', { x: 283, y: 590, w: 350, h: 80, prefab: 'btn_Confirm_withControllerCue', escapeHtml })}
        `)}
      `;
    }

    if (state.subModal === 'confirm_exit' || state.subModal === 'confirm_reconnect' || state.subModal === 'confirm_resign') {
      const cfg = state.subModal === 'confirm_reconnect'
        ? { title: t('online.reconnectTitle'), body: t('online.reconnectBody'), confirm: 'confirm-reconnect', tex: 'red' }
        : state.subModal === 'confirm_resign'
          ? { title: t('online.resignConfirmTitle'), body: t('online.resignConfirmBody'), confirm: 'confirm-resign', tex: 'red' }
          : { title: t('confirm.exitTitle'), body: t('confirm.exitBody'), confirm: 'confirm-exit', tex: 'red' };
      return `
        <div class="u-click-shield"></div>
        ${renderDialogBox(560, 360, 800, 360, cfg.tex, `
          <div class="u-confirm-header" data-prefab="TMP_Header">${escapeHtml(cfg.title)}</div>
          <div class="u-confirm-body" data-prefab="BodyText">${escapeHtml(cfg.body)}</div>
          ${renderDefaultBtn(t('fe.back'), 'close-submodal', { x: 16, y: 280, w: 320, h: 64, escapeHtml })}
          ${renderDefaultBtn(t('fe.confirm'), cfg.confirm, { x: 464, y: 280, w: 320, h: 64, escapeHtml })}
        `)}
      `;
    }
    return '';
  }

  function wireDomHandlers() {
    rootEl.querySelectorAll('[data-fe-action]').forEach(btn => {
      btn.onclick = async () => {
        const act = btn.dataset.feAction;
        if (act === 'open-tutorial-select' || act === 'open-tutorial') {
          state.subModal = null;
          state.screen = 'tutorial_select';
          render();
        } else if (act === 'start-tutorial') {
          state.subModal = null;
          if (onStartTutorial) {
            onStartTutorial();
            return;
          }
          state.challengeSlug = null;
          state.boardId = tutorialConfig.boardId;
          [state.p1Deck, state.p2Deck] = tutorialConfig.decks;
          state.screen = 'playmat';
          onEnterPlaymat();
          onStartMatch(tutorialConfig);
          render();
        } else if (act === 'go-landing-from-results') {
          onExit();
          return;
        } else if (act === 'go-landing') {
          state.subModal = null;
          state.resultsShowBoard = false;
          if (act === 'go-landing-from-results' && onlineClient?.room) {
            try { await onlineClient.request('leave_lobby_game'); } catch {}
            state.onlineRoom = null;
          }
          if (onEnterLanding) {
            onEnterLanding();
            return;
          }
          state.screen = 'landing';
          render();
        } else if (act === 'return-main-from-playmat') {
          (onReturnMainMenu ?? onExit)();
          return;
        } else if (act === 'legacy-return-main') {
          state.subModal = null;
          onLeaveOnlinePlaymat?.();
          state.screen = 'landing';
          render();
        } else if (act === 'go-local-play') {
          state.subModal = null;
          state.screen = 'local_play';
          render();
        } else if (act === 'go-online-play') {
          const originScreen = state.screen;
          const originModal = state.subModal;
          const setLabel = (target, text) => {
            target.querySelectorAll('[data-prefab^="Text_"]').forEach(label => { label.textContent = text; });
            target.setAttribute('aria-label', text);
          };
          btn.disabled = true;
          setLabel(btn, getLocale() === 'zh-CN' ? '正在加载…' : 'Loading…');
          try {
            await loadOnlineFrames();
          } catch {
            const current = rootEl.querySelector('[data-fe-action="go-online-play"]');
            if (current && state.screen === originScreen && state.subModal === originModal) {
              current.disabled = false;
              setLabel(current, getLocale() === 'zh-CN' ? '加载失败，点击重试' : 'Loading failed; retry');
            }
            return;
          }
          if (disposed || state.screen !== originScreen || state.subModal !== originModal) return;
          state.subModal = null;
          state.screen = 'online_play';
          render();
          refreshLobbyGames();
        } else if (act === 'online-tab-browser') {
          state.onlineTab = 'browser';
          state.onlinePage = 0;
          render();
        } else if (act === 'online-tab-active') {
          state.onlineTab = 'active';
          state.onlinePage = 0;
          render();
        } else if (act === 'lobby-page-prev' || act === 'lobby-page-next') {
          state.onlinePage += act === 'lobby-page-prev' ? -1 : 1;
          render();
        } else if (act === 'go-create-online') {
          state.screen = 'create_online';
          render();
        } else if (act.startsWith('select-room-')) {
          state.selectedRoomId = act.slice('select-room-'.length);
          if (state.subModal === 'password_prompt') state.subModal = null;
          render();
        } else if (act === 'join-selected-room') {
          const room = state.lobbyGames.find(g => g.roomId === state.selectedRoomId && g.status === 'waiting')
            ?? state.lobbyGames.find(g => g.status === 'waiting');
          if (!room) return;
          if (room.hasPassword) {
            state.joinRoomTarget = room;
            state.joinPasswordInput = '';
            state.subModal = 'password_prompt';
            render();
          } else {
            try {
              await ensureOnlineConnected();
              await onlineClient.request('join_lobby_game', { roomIdOrCode: room.roomId, deckId: state.p1Deck });
              state.screen = 'waiting_room';
              render();
            } catch (e) { state.onlineError = e.message; render(); }
          }
        } else if (act === 'confirm-join-password') {
          const room = state.joinRoomTarget;
          if (!room) return;
          try {
            await ensureOnlineConnected();
            await onlineClient.request('join_lobby_game', { roomIdOrCode: room.roomId, password: state.joinPasswordInput, deckId: state.p1Deck });
            state.subModal = null;
            state.screen = 'waiting_room';
            render();
          } catch (e) { state.onlineError = e.message; state.subModal = null; render(); }
        } else if (act === 'join-by-code' || act === 'join-by-code-friend') {
          const code = state.joinCodeInput.trim();
          if (!code) return;
          try {
            await ensureOnlineConnected();
            await onlineClient.request('join_lobby_game', { roomIdOrCode: code, deckId: state.p1Deck });
            state.subModal = null;
            state.screen = 'waiting_room';
            render();
          } catch (e) {
            if (e.message === 'wrong_password') {
              state.joinRoomTarget = { roomId: code, name: code };
              state.joinPasswordInput = '';
              state.screen = 'online_play';
              state.subModal = 'password_prompt';
              render();
            } else {
              state.onlineError = e.message;
              state.subModal = null;
              state.screen = 'online_play';
              render();
            }
          }
        } else if (act === 'confirm-create-online') {
          try {
            await ensureOnlineConnected();
            await onlineClient.request('create_lobby_game', {
              name: state.playerName,
              boardId: state.boardId,
              password: state.onlineCreatePassword,
              timerMode: state.onlineCreateTimer,
              deckId: state.p1Deck,
              numPlayers: state.playerCount,
            });
            state.screen = 'waiting_room';
            render();
          } catch (e) { state.onlineError = e.message; state.screen = 'online_play'; render(); }
        } else if (act === 'go-waiting-room') {
          state.screen = 'waiting_room';
          render();
        } else if (act === 'edit-online-hero') {
          state.editingSlot = 'online';
          state.configureReturnScreen = 'waiting_room';
          state.screen = 'configure_hero';
          render();
        } else if (act === 'toggle-online-ready') {
          try {
            const cur = Boolean(state.onlineRoom?.slots?.[state.onlineSeat]?.ready);
            await onlineClient.request('update_slot', { ready: !cur });
          } catch (e) { state.onlineError = e.message; render(); }
        } else if (act === 'confirm-online-ready') {
          onOnlineHero(state.onlineRoom?.slots?.[state.onlineSeat]?.deckId);
        } else if (act === 'start-online-match') {
          onOnlineStart();
        } else if (act === 'leave-online-room') {
          await onLeaveOnlinePlaymat?.();
          return;
        } else if (act === 'confirm-reconnect') {
          state.subModal = null;
          if (onlineClient?.match?.snapshot) {
            state.screen = 'playmat';
            onEnterPlaymat();
          } else if (onlineClient?.room) {
            state.screen = 'waiting_room';
          } else if (state.reconnectRoomId && onReconnectActiveMatch) {
            onReconnectActiveMatch(state.reconnectRoomId);
            return;
          }
          render();
        } else if (act === 'open-confirm-resign') {
          state.subModal = 'confirm_resign';
          render();
        } else if (act === 'confirm-resign') {
          state.subModal = null;
          await onResignOnlineMatch?.();
          render();
        } else if (act === 'pick-single') {
          state.setupMode = 'single';
          state.challengeSlug = null;
          state.p2Bot = true;
          state.screen = 'game_setup';
          render();
        } else if (act === 'pick-pass-play') {
          state.challengeSlug = null;
          state.setupMode = 'pass_play';
          state.p2Bot = false;
          state.screen = 'game_setup';
          render();
        } else if (act === 'pick-challenges') {
          state.screen = 'challenges';
          state.challengeSlug = null;
          render();
        } else if (act.startsWith('difficulty-')) {
          state.difficulty = act.slice(11);
          render();
        } else if (act.startsWith('challenge-')) {
          state.challengeSlug = act.slice(10);
          render();
        } else if (act === 'start-challenge') {
          const cfg = challengeConfig(state.challengeSlug, state.difficulty, state.p1Deck);
          const c = challenges.find(x => x.slug === state.challengeSlug);
          if (!challengeUnlocked(c, state.difficulty)) return;
          state.boardId = cfg.boardId;
          [state.p1Deck, state.p2Deck] = cfg.decks;
          state.setupMode = 'single';
          state.p2Bot = true;
          if (!c.modes[state.difficulty].duelPlayers[0].deck) {
            state.editingSlot = 1;
            state.configureReturnScreen = 'challenges';
            state.screen = 'configure_hero';
            render();
          } else {
            state.screen = 'playmat';
            onEnterPlaymat();
            onStartMatch(getConfig());
            render();
          }
        } else if (act === 'go-setup' || act === 'go-setup-from-results') {
          state.screen = 'game_setup';
          render();
        } else if (act === 'edit-hero-1' || act === 'edit-hero-2') {
          state.editingSlot = Number(act.slice(-1));
          state.configureReturnScreen = 'game_setup';
          state.screen = 'configure_hero';
          render();
        } else if (/^edit-hero-[34]$/.test(act)) {
          state.editingSlot = Number(act.slice(-1));
          state.configureReturnScreen = 'game_setup';
          state.screen = 'configure_hero';
          render();
        } else if (act.startsWith('choose-hero-')) {
          const deckId = act.slice('choose-hero-'.length);
          if (state.editingSlot === 'online') {
            state.onlineRoom.slots[state.onlineSeat].deckId = deckId;
            onOnlineHero(deckId);
          } else if (state.editingSlot === 0) state.heroBrowserDeck = deckId;
          else if (state.editingSlot === 1) state.p1Deck = deckId;
          else if (state.editingSlot === 2) state.p2Deck = deckId;
          else if (state.editingSlot === 3) state.p3Deck = deckId;
          else if (state.editingSlot === 4) state.p4Deck = deckId;
          if (state.editingSlot !== 'online') onConfigChange(getConfig());
          render();
        } else if (act === 'confirm-hero-pick') {
          if (state.configureReturnScreen === 'waiting_room') {
            state.screen = 'waiting_room';
          } else if (state.challengeSlug) {
            state.screen = 'playmat';
            onEnterPlaymat();
            onStartMatch(getConfig());
          } else {
            state.screen = 'game_setup';
          }
          render();
        } else if (act.startsWith('prev-hero-') || act.startsWith('next-hero-')) {
          const slot = Number(act.slice(-1));
          const delta = act.startsWith('next-') ? 1 : -1;
          const decks = getGameData()?.listDeckIds?.() ?? [];
          if (decks.length) {
            const cur = [state.p1Deck, state.p2Deck, state.p3Deck, state.p4Deck][slot - 1];
            const next = decks[(decks.indexOf(cur) + delta + decks.length) % decks.length];
            if (slot === 1) state.p1Deck = next;
            else if (slot === 2) state.p2Deck = next;
            else if (slot === 3) state.p3Deck = next;
            else state.p4Deck = next;
            onConfigChange(getConfig());
            render();
          }
        } else if (act === 'view-deck-1' || act === 'view-deck-2' || act === 'open-hero-deck') {
          if (act === 'open-hero-deck') {
            state.deckViewDeck = state.editingSlot === 'online'
              ? (state.onlineRoom?.slots?.[state.onlineSeat]?.deckId ?? state.p1Deck)
              : state.editingSlot === 0 ? state.heroBrowserDeck : (state.editingSlot === 1 ? state.p1Deck : state.p2Deck);
            state.deckReturnScreen = 'configure_hero';
          } else {
            const slot = Number(act.slice(-1));
            state.deckViewDeck = slot === 1 ? state.p1Deck : state.p2Deck;
            state.deckReturnScreen = 'game_setup';
          }
          state.screen = 'deck_view';
          render();
        } else if (act === 'back-to-hero-cfg') {
          state.screen = 'configure_hero';
          render();
        } else if (act === 'toggle-player-type') {
          state.p2Bot = !state.p2Bot;
          onConfigChange(getConfig());
          render();
        } else if (act === 'start-match-now') {
          syncLegacySelects(getConfig());
          onStartMatch(getConfig());
          render();
        } else if (act === 'platform-rematch') {
          onReset();
        } else if (act === 'toggle-results-board') {
          state.resultsShowBoard = !state.resultsShowBoard;
          render();
        } else if (act === 'open-settings') {
          state.subModal = 'settings';
          render();
        } else if (act === 'open-feedback') {
          onOpenFeedback?.();
        } else if (act === 'open-stats') {
          state.stats = summarizeStats(readStored(localStorage, 'unmatched.history', []));
          state.subModal = 'stats';
          render();
        } else if (act === 'open-rules') {
          state.subModal = 'rules';
          render();
        } else if (act === 'open-friends') {
          state.subModal = 'friends';
          render();
        } else if (act === 'open-shop') {
          state.subModal = 'shop';
          render();
        } else if (act === 'open-direbytes') {
          state.subModal = 'direbytes';
          render();
        } else if (act === 'open-confirm-exit') {
          state.subModal = 'confirm_exit';
          render();
        } else if (act === 'confirm-exit') {
          state.subModal = null;
          if (onQuitLanding) {
            onQuitLanding();
            return;
          }
          state.screen = 'landing';
          render();
        } else if (act === 'close-submodal') {
          state.subModal = null;
          render();
        } else if (act.startsWith('tab-')) {
          state.settingsTab = act.slice(4);
          render();
        } else if (act.startsWith('stats-tab-')) {
          state.statsTab = act.slice(10);
          render();
        } else if (act.startsWith('rules-') && Object.hasOwn(rulebooks, act.slice(6))) {
          window.open(rulebooks[act.slice(6)], '_blank', 'noopener,noreferrer');
        } else if (act.startsWith('shop-tab-')) {
          state.shopTab = act.slice('shop-tab-'.length);
          render();
        }
      };
    });

    const bSel = rootEl.querySelector('#fe-board-select');
    if (bSel) bSel.onchange = () => { state.boardId = bSel.value; onConfigChange(getConfig()); render(); };
    const playerCount = rootEl.querySelector('#u-player-count');
    if (playerCount) playerCount.onchange = () => { state.playerCount = Number(playerCount.value) === 4 ? 4 : 2; onConfigChange(getConfig()); render(); };
    const gameType = rootEl.querySelector('#u-game-type');
    if (gameType && !gameType.disabled) gameType.onchange = () => {
      state.setupMode = gameType.value;
      state.p2Bot = gameType.value === 'single';
      onConfigChange(getConfig());
      render();
    };
    const rPw = rootEl.querySelector('#u-online-room-pw');
    if (rPw) rPw.oninput = () => { state.onlineCreatePassword = rPw.value; };
    const rTimer = rootEl.querySelector('#u-online-timer');
    if (rTimer) rTimer.onchange = () => { state.onlineCreateTimer = rTimer.value; };
    const fjCode = rootEl.querySelector('#u-friend-code-input');
    if (fjCode) fjCode.oninput = () => { state.joinCodeInput = fjCode.value; };
    for (const [id, action] of [['u-code-join-form', 'join-by-code-friend'], ['u-password-form', 'confirm-join-password']]) {
      const form = rootEl.querySelector('#' + id);
      if (form) form.onsubmit = ev => {
        ev.preventDefault();
        form.querySelector(`[data-fe-action="${action}"]`).click();
      };
    }
    const pwMod = rootEl.querySelector('#u-pw-modal-input');
    if (pwMod) pwMod.oninput = () => { state.joinPasswordInput = pwMod.value; };
    const showPw = rootEl.querySelector('#u-online-show-pw');
    if (showPw) showPw.onchange = () => { state.showPasswordGames = showPw.checked; state.onlinePage = 0; refreshLobbyGames(); };

    const chatForm = rootEl.querySelector('#u-wfp-chat-form');
    if (chatForm) {
      chatForm.onsubmit = async ev => {
        ev.preventDefault();
        const inp = rootEl.querySelector('#u-wfp-chat-input');
        const txt = inp?.value?.trim();
        if (!txt) return;
        inp.value = '';
        try { await onlineClient.request('chat_message', { text: txt }); } catch {}
      };
    }

    const locSel = rootEl.querySelector('#fe-locale-select');
    if (locSel) locSel.onchange = () => { preferences.locale = locSel.value; saveSettings(localStorage, preferences); setLocale(locSel.value); };
    const setPreference = (key, value) => {
      preferences.locale = getLocale();
      preferences[key] = value;
      saveSettings(localStorage, preferences);
      rootEl.closest('.unmatched-board-root').style.setProperty('--animation-speed', preferences.animationSpeed);
      window.dispatchEvent(new CustomEvent('unmatched-settings', { detail: preferences }));
    };
    const animation = rootEl.querySelector('[data-animation-speed]');
    if (animation) animation.onchange = () => setPreference('animationSpeed', [0.5, 0.75, 1, 1.5, 2][Number(animation.value)]);

    const difficulty = rootEl.querySelector('#u-challenge-difficulty');
    if (difficulty) difficulty.onchange = () => { state.difficulty = difficulty.value; render(); };

    rootEl.querySelectorAll('[data-scroll-target]').forEach(slider => {
      const panel = rootEl.querySelector(slider.dataset.scrollTarget);
      if (!panel) return;
      const scrollRange = () => panel.scrollHeight - panel.clientHeight;
      slider.disabled = scrollRange() <= 0;
      slider.hidden = slider.disabled;
      slider.oninput = () => { panel.scrollTop = scrollRange() * Number(slider.value) / 100; };
      panel.onscroll = () => { slider.value = scrollRange() > 0 ? 100 * panel.scrollTop / scrollRange() : 0; };
    });
    rootEl.querySelectorAll('[data-setting]').forEach(el => {
      el.onchange = () => {
        if (el.dataset.setting === 'windowed') {
          const action = el.checked ? document.exitFullscreen() : document.documentElement.requestFullscreen();
          Promise.resolve(action).catch(() => { el.checked = !document.fullscreenElement; });
        } else if (el.dataset.setting === 'disableWarnings') {
          setPreference('hints', !el.checked);
        } else {
          setPreference(el.dataset.setting, el.type === 'checkbox' ? el.checked : Number(el.value));
        }
        if (el.dataset.setting.endsWith('Muted')) {
          el.closest('.u-volume-setting').querySelector('[type="range"]').disabled = el.checked;
        }
      };
    });

    if (state.screen === 'deck_view') {
      const grid = rootEl.querySelector('#fe-deck-grid');
      const deck = getGameData()?.getDeck?.(state.deckViewDeck);
      if (grid && deck) {
        for (const card of deck.cards) {
          for (let copy = 0; copy < card.count; copy++) {
            const wrap = document.createElement('div');
            wrap.className = 'fe-deck-card-slot';
            wrap.dataset.prefab = 'widget_CardTemplate';
            wrap.appendChild(cardElement(card));
            grid.appendChild(wrap);
          }
        }
      }
    }
  }

  function render() {
    if (disposed || !rootEl.isConnected) return;
    const boardRoot = rootEl.closest('.unmatched-board-root');
    if (!boardRoot) return;
    disposeStage?.();
    disposeStage = null;
    ensureScaleSync();
    ensureRotationTimer();
    const onPlaymat = state.screen === 'playmat';
    const boardResults = state.screen === 'game_results' && state.resultsShowBoard;
    rootEl.classList.toggle('fe-results-over-board', boardResults);
    rootEl.classList.toggle('hidden', onPlaymat && !state.subModal);
    rootEl.classList.toggle('fe-playmat-modal', onPlaymat && Boolean(state.subModal));
    boardRoot.querySelector('.playmat-root')?.classList.toggle('hidden', !onPlaymat && !boardResults);

    if (onPlaymat) {
      rootEl.innerHTML = `<div class="u-stage">${renderSubModal()}</div>`;
      wireDomHandlers();
      return;
    }

    let html = '';
    if (state.screen === 'landing') html = renderLanding();
    else if (state.screen === 'tutorial_select') html = renderTutorialSelect();
    else if (state.screen === 'local_play') html = renderLocalPlay();
    else if (state.screen === 'online_play') html = renderOnlinePlay();
    else if (state.screen === 'create_online') html = renderGameSetup({ isOnline: true });
    else if (state.screen === 'waiting_room') html = renderWaitingRoom();
    else if (state.screen === 'game_setup') html = renderGameSetup({ isOnline: false });
    else if (state.screen === 'configure_hero') html = renderConfigureHero();
    else if (state.screen === 'challenges') html = renderChallenges();
    else if (state.screen === 'deck_view') html = renderDeckView();
    else if (state.screen === 'game_results') html = renderGameResults();

    rootEl.innerHTML = `<div class="u-stage">${html}${renderSubModal()}</div>`;
    wireDomHandlers();
    const stage = rootEl.querySelector('[data-hero-stage]');
    if (stage) disposeStage = mountHeroStage(stage, stage.dataset.heroStage);
  }

  return {
    getScreen: () => state.screen,
    openModal(name) { state.subModal = name; render(); },
    openScreen(screenName) { state.screen = screenName; render(); },
    syncOnline(core, seat, playerNames = null) {
      state.onlineSeat = Number.isInteger(Number(seat)) ? Number(seat) : -1;
      state.onlineRoom = { name: t('online.title'), boardId: core.boardId,
        totalSeats: core.seats.length,
        slots: core.seats.map((s, idx) => playerNames?.[idx] || s.isBot
          ? { deckId: s.hero, ready: s.ready || s.isBot, playerName: playerNames?.[idx] || t('fe.aiPlayer') }
          : null) };
      if (state.screen === 'waiting_room') render();
    },
    showGameResults(resultInfo) {
      const boardForStat = resultInfo?.boardId ?? state.boardId;
      const myDeck = resultInfo?.localPlayerWon ? (resultInfo?.winner?.deckId ?? state.p1Deck) : (resultInfo?.loser?.deckId ?? state.p1Deck);
      if (!resultInfo?.spectator) state.stats = recordResult(localStorage, {
        hero: heroKeyForDeck(myDeck),
        board: boardForStat,
        won: Boolean(resultInfo?.localPlayerWon),
        mode: resultInfo?.mode ?? 'local',
        matchId: resultInfo?.matchId,
        ...resultInfo?.stats,
      });
      const challenge = resultInfo?.challenge ?? (state.challengeSlug ? { slug: state.challengeSlug, difficulty: state.difficulty } : null);
      if (challenge && resultInfo?.localPlayerWon && !resultInfo?.spectator) {
        completeChallenge(localStorage, challengeConfig(challenge.slug, challenge.difficulty).challenge.scenarioName);
      }
      if (!challenge && resultInfo?.tutorialCompleted) {
        localStorage.setItem('unmatched.tutorialCompleted', 'true');
      }
      state.resultsShowBoard = false;
      state.lastResult = resultInfo;
      state.screen = 'game_results';
      render();
    },
    syncConfig(cfg) {
      if (cfg.boardId) state.boardId = cfg.boardId;
      if (cfg.decks?.[0]) state.p1Deck = cfg.decks[0];
      if (cfg.decks?.[1]) state.p2Deck = cfg.decks[1];
      if (cfg.decks?.[2]) state.p3Deck = cfg.decks[2];
      if (cfg.decks?.[3]) state.p4Deck = cfg.decks[3];
      if (cfg.decks?.length === 4) state.playerCount = 4;
      if (cfg.seed) state.seed = cfg.seed;
      if (cfg.bot !== undefined) { state.p2Bot = Boolean(cfg.bot); state.setupMode = cfg.bot ? 'single' : 'pass'; }
    },
    render,
    dispose() { disposed = true; disposeStage?.(); clearInterval(rotTimer); resizeObserver?.disconnect(); window.removeEventListener('resize', onResize); },
  };
}
