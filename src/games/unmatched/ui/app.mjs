import { createTeamPlayerHud } from './team-player-hud.mjs';
import { createPlaymatLoading } from './playmat-loading.mjs';
import { waitForLiveFighters } from './live-fighter.mjs';
import teamHudStyles from './team-player-hud.css?raw';
import { createHudMaterials } from './hud-materials.mjs';
import worldBoards from '../data/board-world-spaces.json';
import { resolveUnmatchedImages } from './asset-urls.mjs';
import { createAssetImageElement } from '../../../core/AssetLoader';
import { generateUUID } from '../../../lib/uuid';
import { playbackSpeed } from './runtime-settings.mjs';
import { createCombatIntro } from './combat-intro.mjs';
import { combatCardFaces, combatPresentationDuration, projectCombatPresentation, combatEffectOrder } from './combat-presentation.mjs';
import { presentationDelta, resumedImpacts, createPresentationQueue, DEFEAT_PRESENTATION_MS } from './presentation-queue.mjs';
import { createTutorialGuide, tutorialRecommendedChoice } from '../domain/engine/engine/tutorial.mjs';
import { loadSettings, saveSettings } from './profile-store.mjs';
import { loadGameData } from '../data/gameDataLoader';
import boardSpaceData from '../data/board-space-art.json';
import boardArtAppearance from '../data/board-art-appearance.json';
import combatTimesData from '../data/combat-event-times.json';
import sidekickTimesData from '../data/sidekick-combat-event-times.json';
import defeatTimingData from '../data/defeat-timing.json';
import stingerFramesData from '../data/stinger-frames.json';
import {
  advanceMatch,
  createMatch,
  emitEvent,
  getMatchSnapshot,
  submitChoice,
} from '../domain/engine/engine/match.mjs';
import { colorForZone, computeBoardLayout } from './board-layout.mjs';
import { mountPlaymatScene } from './playmat-scene-3d.mjs';
import { attachLiveFighter, hasLiveFighterModel, retainLiveFighters, playLiveFighterAction, finishLiveFighterAction, setLiveFightersPaused, refreshLiveFighterOutlines } from './live-fighter.mjs';
import {
  boardName, cardTypeName, choiceLabel, defaultLocale, fighterName, getLocaleStrings, localizedCardValue, pendingPromptTitle,
  supportedLocales, uiText,
} from './locales.mjs';
import {
  avatarUrlForFighter,
  basketEmblemUrl,
  heroKeyForDeck,
  heroStatusEmblems,
  resolveHeroAssets,
  typeIconUrl,
} from './hero-theme.mjs';
import { renderActionLogDrawer, updateActionLogScrollbar } from './action-log-view.mjs';
import { createSelectionDialog, dialogSkin, extracted, image, prefabButton, sprite } from './ingame-prefabs.mjs';
import { mountTutorial, queueTutorialEffectLayout, setTutorialEffects, showOpeningHints } from './tutorial-prefab-ui.mjs';
import { createFrontEndController } from './frontend-screens.mjs';
import { renderAdvancedInfo } from './advanced-info.mjs';
import advancedInfoStyles from './advanced-info.css?raw';
import markup from './playmat.html?raw';
import baseStyles from './styles.css?raw';
import frontendStyles from './frontend-unity.css?raw';
import platformStyles from './platform.css?raw';
import knockoutFont from './fonts/Knockout-JuniorMiddleWeight.otf?url';
import notoFont from './fonts/NotoSansSC-Regular.ttf?url';
import oswaldFont from './fonts/Oswald-Medium.ttf?url';

// 平台本地热座会按座位重挂载 Board；仅保存当前页面已揭示的视角。
const handoffMemory = { route: '', viewer: null };

let tutorialCursor;
export function mountUnmatchedUi(root, callbacks) {
const style = document.createElement('style');
style.textContent = resolveUnmatchedImages(baseStyles + '\n' + frontendStyles + '\n' + platformStyles + '\n' + teamHudStyles + '\n' + advancedInfoStyles)
  .replace('/assets/unmatched/verified-hud/fonts/Knockout-JuniorMiddleWeight.otf', knockoutFont)
  .replace('/assets/unmatched/verified-hud/fonts/NotoSansSC-Regular.ttf', notoFont)
  .replace('/assets/unmatched/verified-hud/fonts/Oswald-Medium.ttf', oswaldFont);
document.head.append(style);
root.innerHTML = resolveUnmatchedImages(markup);
const entryLoading = createPlaymatLoading(root);
const listeners = [];
const boardArtFilterId = `unmatched-board-art-${generateUUID()}`;
const listen = (type, handler, options) => { window.addEventListener(type, handler, options); listeners.push(() => window.removeEventListener(type, handler, options)); };
let disposed = false;
let phase = null;
let allowHandoff = false;
const routeKey = window.location.pathname + window.location.search;
if (handoffMemory.route !== routeKey) { handoffMemory.route = routeKey; handoffMemory.viewer = null; }
let lastViewer = handoffMemory.viewer;
const assetUrl = value => typeof value === 'string' ? resolveUnmatchedImages(value.replace(/^(?:\.\.\/|\.\/)?assets\//, '/assets/unmatched/')) : value;
const hudMaterials = createHudMaterials(root, boardArtFilterId + '-defense',
  assetUrl('/assets/unmatched/extracted-ui/global/frm_CardGlow.png'));
// 原包模型的预渲染图，供实时模型加载期间显示。
const FIGHTER_STATIC_ART = Object.fromEntries([
  'Alice', 'Beowulf', 'Bigfoot', 'Dracula', 'InvisibleMan', 'LittleRed',
  'RobinHood', 'SherlockHolmes', 'Sinbad',
].map(name => [name, resolveUnmatchedImages(`/assets/unmatched/fighters/${name}.png`)]));
FIGHTER_STATIC_ART.Medusa = resolveUnmatchedImages('/assets/unmatched/fighters/medusa-idle.webp');
FIGHTER_STATIC_ART.KingArthur = resolveUnmatchedImages('/assets/unmatched/fighters/king-arthur-static.png');
FIGHTER_STATIC_ART.DrJekyll = resolveUnmatchedImages('/assets/unmatched/fighters/DrJekyll.png');
FIGHTER_STATIC_ART.MrHyde = resolveUnmatchedImages('/assets/unmatched/fighters/DrJekyll.png');
FIGHTER_STATIC_ART.BruceLee = resolveUnmatchedImages('/assets/unmatched/avatars/avatar_HUD_BruceLee.png');
FIGHTER_STATIC_ART.MuhammadAli = resolveUnmatchedImages('/assets/unmatched/avatars/avatar_HUD_MuhammadAli.png');
const SIDEKICK_STATIC_ART = Object.fromEntries([
  'Harpy', 'TheJabberwock', 'Wiglaf', 'TheJackalope', 'Sister',
  'TheHuntsman', 'Outlaw', 'DrWatson', 'ThePorter', 'Merlin',
].map(name => [name, resolveUnmatchedImages(`/assets/unmatched/sidekick-tokens/${name}.png`)]));

const els = {
  openSetupBtn: root.querySelector('#' + 'open-setup-btn'),
  statusBanner: root.querySelector('#' + 'status-banner'),
  toggleDrawerBtn: root.querySelector('#' + 'toggle-drawer-btn'),
  closeDrawerBtn: root.querySelector('#' + 'close-drawer-btn'),
  sideDrawer: root.querySelector('#' + 'side-drawer'),
  opponentHud: root.querySelector('#' + 'opponent-hud'),
  teamHud: root.querySelector('#' + 'team-hud'),
  selfHud: root.querySelector('#' + 'self-hud'),
  boardFrame: root.querySelector('.board-frame'),
  boardSvg: root.querySelector('#' + 'board-svg'),
  turnStinger: root.querySelector('#' + 'turn-stinger'),
  combatClash: root.querySelector('#' + 'combat-clash'),
  combatResultsBanner: root.querySelector('#' + 'combat-results-banner'),
  promptBanner: root.querySelector('#' + 'prompt-banner'),
  actionTitle: root.querySelector('#' + 'action-title'),
  actionSub: root.querySelector('#' + 'action-sub'),
  actionControls: root.querySelector('#' + 'action-controls'),
  primaryHexBtn: root.querySelector('#' + 'primary-hex-btn'),
  maneuverDeck: root.querySelector('#' + 'maneuver-deck'),
  maneuverCardBack: root.querySelector('#' + 'maneuver-card-back'),
  endTurnBtn: root.querySelector('#' + 'end-turn-btn'),
  undoBtn: root.querySelector('#' + 'cancel-attack-orb'),
  handList: root.querySelector('#' + 'hand-list'),
  cardZoom: root.querySelector('#' + 'card-zoom'),
  selectedCardPreview: root.querySelector('#' + 'selected-card-preview'),
  logBox: root.querySelector('#' + 'log-box'),
  frontendRoot: root.querySelector('#' + 'frontend-root'),
};

// 仅保留等待播放击败表现的画面节点，不改变权威棋盘状态。
const defeatVisuals = new Set();
// 仅保存正在播放的表现偏移，重绘棋盘时重新应用到同一权威棋子。
let activeMovement = null;
// 移动先采样，再在同一帧投影 HUD 和渲染模型。
function nextMoveFrame(callback) {
  if (playmatScene) playmatScene.nextMoveFrame(callback);
  else requestAnimationFrame(callback);
}
function applyActiveMovement() {
  if (!activeMovement) return;
  const node = [...els.boardSvg.querySelectorAll('[data-fighter-id]')]
    .find(item => item.getAttribute('data-fighter-id') === String(activeMovement.fighterId));
  if (!node) return;
  if (node.parentNode !== els.boardSvg) {
    activeMovement.parent = node.parentNode;
    activeMovement.next = node.nextSibling;
    els.boardSvg.appendChild(node);
    node.style.pointerEvents = 'none';
  }
  node.setAttribute('transform', `translate(${activeMovement.x} ${activeMovement.y})`);
  updateWorldFighterHuds();
}
let presentedCombatEvent = null;
const presentationQueue = createPresentationQueue(async change => {
  if (disposed) return;
  if (change.resumed) {
    await playmatMountPromise;
    if (disposed) return;
  }
  if (onlineSnapshot && presentationQueue.hasCombatOrDefeat()) {
    presentedCombatEvent = { ...presentedCombatEvent, ...change, combat: change.combat ?? presentedCombatEvent?.combat };
    render(onlineSnapshot);
    if (presentedCombatEvent.combat) renderCombatClash(projectCombatPresentation(onlineSnapshot, presentedCombatEvent));
  }
  if (change.kind === 'combatEnter') {
    els.combatClash.classList.add('hidden');
    combatIntro?.stop();
    combatIntro = null;
    await waitForVisual(combatPresentationDuration(change));
    if (!disposed) {
      renderCombatClash(projectCombatPresentation(onlineSnapshot, presentedCombatEvent));
      await waitForVisual(333);
    }
    return;
  }
  if (change.kind === 'draw') {
    // 等待权威快照完成渲染，再冻结实际牌堆和手牌位置。
    await new Promise(resolve => requestAnimationFrame(resolve));
    if (disposed || !onlineSnapshot) return;
    const self = change.playerId === onlineViewerId;
    const player = onlineSnapshot.players.find(item => item.id === change.playerId);
    const destination = self
      ? [...els.handList.children].find(node => node.dataset.instanceId === change.cardId)
      : [...els.opponentHud.querySelectorAll('.opp-cb-item')].find(node => node.style.visibility === 'hidden');
    const playmat = root.querySelector('.playmat-root');
    if (!player || !change.sourceBox || !destination || !playmat) return;
    const from = change.sourceBox, to = destination.getBoundingClientRect(), area = playmat.getBoundingClientRect();
    if (!from.width || !from.height || !to.width || !to.height || !area.width || !area.height) return;
    const sx = playmat.clientWidth / area.width, sy = playmat.clientHeight / area.height;
    const card = createAssetImageElement(resolveHeroAssets(player.deckId).cardBack);
    card.className = 'authoritative-draw-card';
    card.alt = '';
    card.style.left = `${(from.left + from.width / 2 - area.left) * sx}px`;
    card.style.top = `${(from.top + from.height / 2 - area.top) * sy}px`;
    const targetWidth = to.width * sx, targetHeight = to.height * sy;
    const flightScale = self ? 1 : Math.max(1, 90 / targetWidth);
    card.style.width = `${targetWidth * flightScale}px`;
    card.style.height = `${targetHeight * flightScale}px`;
    playmat.append(card);
    const dx = (to.left + to.width / 2 - from.left - from.width / 2) * sx;
    const dy = (to.top + to.height / 2 - from.top - from.height / 2) * sy;
    try {
      await new Promise(resolve => {
        let previous, elapsed = 0;
        const tick = now => {
          if (disposed) return resolve();
          if (previous != null && root.dataset.paused !== 'true') elapsed += now - previous;
          previous = now;
          const progress = Math.min(1, elapsed / (600 / playbackSpeed()));
          const eased = progress * progress * (3 - 2 * progress);
          const arc = self ? 0 : Math.sin(Math.PI * eased);
          const scale = self ? 1 : (1 + (flightScale - 1) * arc) / flightScale;
          card.style.transform = `translate(-50%, -50%) translate(${dx * eased - arc * 120}px, ${dy * eased + arc * 80}px) scale(${scale})`;
          if (progress >= 1) resolve(); else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
    } finally { card.remove(); }
    return;
  }
  if (change.kind === 'defeat') {
    root.classList.add('defeat-presentation');
    if (onlineSnapshot?.gameOver) renderCombatClash({ ...onlineSnapshot, combat: null });
    // 先让战斗遮罩退场并实际绘制，再开始碎裂。
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    if (disposed) return;
  }
  // 快照渲染会重建棋子节点，移动必须在本次渲染后取得节点。
  if (change.kind === 'move') await new Promise(resolve => requestAnimationFrame(resolve));
  const target = change.defeatVisual?.node ?? (change.fighterId
    ? ([...els.boardSvg.querySelectorAll('[data-fighter-id]')].find(node => node.getAttribute('data-fighter-id') === String(change.fighterId)) ?? els.boardSvg)
    : change.kind === 'combat' ? els.combatClash : els.handList);
  if (!target) return;
  if (change.kind === 'combat' && change.combat && onlineSnapshot) {
    clearTimeout(els.turnStinger._timer);
    els.turnStinger.classList.add('hidden');
    renderCombatClash({ ...onlineSnapshot, combat: { ...change.combat, combatTiming: change.timing, combatRole: change.role ?? null } });
  }
  if (change.kind === 'move' && !change.hasSecretPassage && change.path?.length > 1 && target !== els.boardSvg) {
    const points = change.path.map(index => layout?.get(index));
    if (points.every(Boolean)) {
      const end = points.at(-1);
      activeMovement = { fighterId: change.fighterId, x: points[0].x - end.x, y: points[0].y - end.y };
      applyActiveMovement();
      for (let i = 1; i < points.length; i++) {
        const from = points[i - 1], to = points[i];
        await new Promise(resolve => {
          let previous, elapsed = 0;
          const tick = now => {
            if (disposed) return resolve();
            if (previous != null && root.dataset.paused !== 'true') elapsed += now - previous;
            previous = now;
            const t = Math.min(1, elapsed / (1000 / 3 / playbackSpeed()));
            activeMovement.x = from.x + (to.x - from.x) * t - end.x;
            activeMovement.y = from.y + (to.y - from.y) * t - end.y;
            applyActiveMovement();
            if (t >= 1) resolve(); else nextMoveFrame(tick);
          };
          nextMoveFrame(tick);
        });
      }
      const node = [...els.boardSvg.querySelectorAll('[data-fighter-id]')]
        .find(item => item.getAttribute('data-fighter-id') === String(change.fighterId));
      node?.removeAttribute('transform');
      if (node && activeMovement.parent?.isConnected) {
        node.style.pointerEvents = '';
        activeMovement.parent.insertBefore(node, activeMovement.next?.parentNode === activeMovement.parent ? activeMovement.next : null);
      }
      activeMovement = null;
    }
    return;
  }
  const effect = document.createElement('span');
  effect.className = `authoritative-fx authoritative-fx-${change.kind}`;
  if (change.kind === 'defeat') {
    const emblem = document.createElement('span');
    emblem.className = 'defeat-emblem';
    effect.append(emblem);
    for (let i = 0; i < 8; i++) {
      const fragment = document.createElement('span');
      fragment.className = 'defeat-fragment';
      fragment.style.setProperty('--fragment-angle', `${i * 45}deg`);
      fragment.style.setProperty('--fragment-delay', `${i % 3 * 25}ms`);
      effect.append(fragment);
    }
  }
  if (change.kind === 'damage' && target !== els.boardSvg) target.classList.add('fighter-impact');
  if (change.kind === 'defeat' && target !== els.boardSvg) target.classList.add('fighter-defeat');
  if (change.kind === 'damage') effect.textContent = `−${change.amount}`;
  if (change.kind === 'recover') effect.textContent = `+${change.amount}`;
  const playmat = root.querySelector('.playmat-root');
  playmat.append(effect);
  const box = target.getBoundingClientRect(), parent = playmat.getBoundingClientRect();
  const defender = change.combat?.defenderId ?? change.defenderId;
  const fighter = defender ?? change.fighterId;
  const index = change.spaceIndex ?? (change.kind === 'defeat' ? change.from : undefined)
    ?? (fighter != null ? onlineSnapshot?.spaces.find(sp => sp.fighterId === fighter)?.index : undefined);
  const impact = change.kind === 'combat' && change.timing === 'clash';
  const blocked = change.kind === 'combatResolution' && change.amount === 0;
  if (index != null && (impact || blocked || change.kind === 'damage' || change.kind === 'defeat')) {
    if (playmatScene?.attachParticle(index, change.kind)) effect.style.backgroundImage = 'none';
  }
  function positionEffect() {
    const screen = index != null && playmatScene?.projectSpace(index);
    const x = screen ? screen.x : (box.left + box.width / 2 - parent.left) * playmat.clientWidth / parent.width;
    const y = screen ? screen.y : (box.top + box.height / 2 - parent.top) * playmat.clientHeight / parent.height;
    effect.style.left = x + 'px';
    effect.style.top = y + 'px';
  }
  positionEffect();
  await new Promise(resolve => {
    let previous, elapsed = 0;
    const tick = now => {
      if (disposed) return resolve();
      if (previous != null && root.dataset.paused !== 'true') elapsed += now - previous;
      previous = now;
      if (index != null) positionEffect();
      if (elapsed >= (change.kind === 'defeat' ? DEFEAT_PRESENTATION_MS : combatPresentationDuration(change)) / playbackSpeed()) resolve(); else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  effect.remove();
  if (change.kind === 'defeat') root.classList.remove('defeat-presentation');
  target.classList.remove('fighter-impact', 'fighter-defeat');
  if (change.defeatVisual) {
    change.defeatVisual.wrapper.remove();
    defeatVisuals.delete(change.defeatVisual);
    const visibleIds = [...els.boardSvg.querySelectorAll('[data-fighter-id]')].map(node => node.getAttribute('data-fighter-id'));
    retainLiveFighters(new Set([...visibleIds, ...[...defeatVisuals].map(visual => visual.fighterId)]));
  }
  if (change.kind === 'combat' && change.timing === 'resolved' && !onlineSnapshot?.combat) renderCombatClash(onlineSnapshot);
}, change => {
  if (change.kind === 'draw' && !disposed && onlineSnapshot) render(onlineSnapshot, { preserveBoard: true });
});
let frontEnd = null;
let playmatMountPromise = null;

function ensurePlaymatMounted() {
  if (!playmatMountPromise) {
    playmatMountPromise = mountPlaymatScene(root.querySelector('#' + 'playmat-3d-canvas')).then(scene => {
      if (disposed) { scene?.dispose(); return null; }
      if (!scene) throw new Error('WebGL2 unavailable');
      // 先建立投影平面再公开输入对象，避免首帧前的点击进入未初始化相机。
      updateBoardProjection(true, scene);
      playmatScene = scene;
      scene?.setPaused?.(root.dataset.paused === 'true');
      return scene;
    });
  } else {
    requestAnimationFrame(() => {
      if (disposed) return;
      updatePlayerHudScale();
      updateBoardProjection(true);
    });
  }
  return playmatMountPromise;
}

let currentLocale = loadSettings(localStorage).locale;
if (!supportedLocales.includes(currentLocale)) currentLocale = defaultLocale;
let displayedSnapshot = null;
let initializationError = null;
let boardLabelUpdates = [];
let activeCardZoom = null;
let renderedHandKey = null;
let cancelPendingCardTouch = null;
let touchCardZoom = false;
const t = (key, params) => uiText(key, currentLocale, params);
const localizedFighter = value => fighterName(value, currentLocale);
const localizedType = value => cardTypeName(value, currentLocale);
const listText = values => new Intl.ListFormat(currentLocale).format(values);

let gameData = null;
const cardTextIndex = new Map();
let visibleCards = new Map();
let match = null;
let matchHasBot = true;
let matchSettings;
let tutorialGuide = null;
let handedTo = null;
const handoff = root.querySelector('#' + 'pass-to-player');
let onlineClient = null;
let onlineSnapshot = null;
let onlineViewerId = null;
const isOnlineMode = () => Boolean(onlineSnapshot && onlineViewerId && !match);
function getRuntimeSnapshot() {
  if (onlineSnapshot) return onlineSnapshot;
  return match ? getMatchSnapshot(match, matchHasBot ? 'p1' : handedTo) : null;
}
let resultShown = false;
let deferGameResults = false;
let resultMatchId = generateUUID();
let resultMultiplayer = false;
let resultChallenge = null;
let resultSpectator = false;
let layout = null;
let boardSpaceArt = {};
let combatEventTimes = {};
let defeatTiming = {};
let stingerFrames = null;
let combatVisualQueue = [];
let beforeCombatDamage = null;
let boardDims = { width: 1536, height: 1014, background: null };
let playmatScene = null;
const fighterPoints = new Map();
let combatPair = null;
const worldFighterHudLayer = root.querySelector('.fighter-world-huds');
let worldFighterHuds = [];
function updateWorldFighterHuds(scene = playmatScene) {
  if (!scene?.projectFighterHud) return;
  for (const entry of worldFighterHuds) {
    const moving = activeMovement?.fighterId === entry.fighterId ? activeMovement : null;
    const transform = scene.projectFighterHud(boardDims.id, entry.fighterKey,
      entry.u + (moving?.x ?? 0) / boardDims.width,
      entry.v + (moving?.y ?? 0) / boardDims.height);
    if (!transform) continue;
    entry.node.style.transform = transform;
    entry.node.dataset.positioned = 'true';
    entry.legacyBadge.style.display = 'none';
  }
}
let boardDrag = null;
let suppressBoardClick = false;
const touchPointers = new Map();
const pinchSlopFactor = 0.10000000149011612;
let pinchGesture = null;
let pinchSamplePending = false;
let pinchHadMultiplePointers = false;

function updateBoardProjection(reset = false, scene = playmatScene) {
  const width = root.clientWidth, height = root.clientHeight;
  if (!scene || !width || !height || !worldBoards[boardDims.id]) return;
  root.classList.toggle('reference-sherwood-mobile', boardDims.id === 'SherwoodForest' && width / height > 2);
  els.boardFrame.style.width = boardDims.width + 'px';
  els.boardFrame.style.height = boardDims.height + 'px';
  scene.update({ boardId: boardDims.id, width, height, reset,
    artWidth: boardDims.width, artHeight: boardDims.height,
    fighterPoint(id) {
      const p = fighterPoints.get(id);
      if (!p) return null;
      const move = activeMovement?.fighterId === id ? activeMovement : null;
      return [(p.x + (move?.x ?? 0)) / boardDims.width, (p.y + (move?.y ?? 0)) / boardDims.height];
    },
    combatPair: () => combatPair,
    openingFocus() {
      const snap = displayedSnapshot;
      const pending = snap?.pendingSelection;
      if (!snap?.tutorial || snap.tutorial.summaryClosed || pending?.type !== 'TutorialMessage') return null;
      const key = pending.key;
      if (!['tutorial.setup2', 'tutorial.setup3', 'tutorial.setup4'].includes(key)) return null;
      const player = key === 'tutorial.setup4'
        ? snap.players.find(player => player.id !== pending.playerId)
        : snap.players.find(player => player.id === pending.playerId);
      return player?.fighters.find(fighter => fighter.isHero)?.id ?? null;
    },
    openingTutorial: () => !!root.querySelector('.tutorial-effect[data-opening]'),
    applyBoardTransform(transform, artTransform) {
      els.boardFrame.style.transform = transform;
      els.boardSvg.style.setProperty('--art-plane', artTransform);
      updateWorldFighterHuds(scene);
      queueTutorialEffectLayout();
    } });
}
const sourceHandPosition = { lowered: null, phone: null, combat: false, animation: null };
function syncSourceHandPosition(animate = true) {
  const dock = els.handList.parentElement;
  if (!dock) return;
  const phone = root.classList.contains('phone-prefab');
  const lowered = Boolean(loadSettings(localStorage).loweredHand) || sourceHandPosition.combat;
  if (sourceHandPosition.lowered === lowered && sourceHandPosition.phone === phone) return;
  const oldBottom = getComputedStyle(dock).bottom;
  sourceHandPosition.animation?.cancel();
  dock.style.setProperty('--source-hand-y', `${phone ? (lowered ? -46 : 15) : (lowered ? -5 : 56)}px`);
  if (animate && sourceHandPosition.lowered !== null && sourceHandPosition.phone === phone && sourceHandPosition.lowered !== lowered) {
    const newBottom = getComputedStyle(dock).bottom;
    // Unity clips use 0.5 s cubic polynomials with linear time.
    const easing = lowered ? 'cubic-bezier(.3333333333,.7883721858,.6666666667,1)' : 'cubic-bezier(.3333333333,.7433060601,.6666666667,1)';
    const animation = dock.animate([{ bottom: oldBottom }, { bottom: newBottom }], { duration: 500, easing });
    sourceHandPosition.animation = animation;
    animation.onfinish = () => { if (sourceHandPosition.animation === animation) sourceHandPosition.animation = null; };
  }
  sourceHandPosition.lowered = lowered;
  sourceHandPosition.phone = phone;
}
listen('unmatched-settings', () => { syncSourceHandPosition(); refreshLiveFighterOutlines(); });
// Playmat 的画布按高度缩放，PlayerAnchor 位于 1.7275542 的 FitInParent 内。
function updatePlayerHudScale() {
  const rootRect = root.getBoundingClientRect();
  root.style.setProperty('--unmatched-display-scale', `${rootRect.width / root.clientWidth}`);
  root.style.setProperty('--unmatched-visible-width', `${rootRect.width}px`);
  root.style.setProperty('--unmatched-visible-height', `${rootRect.height}px`);
  const phoneViewport = window.matchMedia('(pointer: coarse)').matches;
  // 教程沿用参考横屏的完整画布比例，窄屏也要给牌槽与发言头像留足间距。
  const tutorialPhone = phoneViewport && Boolean(root.querySelector('#tutorial-guide[data-opening]'));
  const scale = tutorialPhone ? Math.min(root.clientHeight / 1080, root.clientWidth / 2388) : root.clientHeight / 1080;
  root.classList.toggle('phone-prefab', phoneViewport);
  // 真机参考图左侧的黑色安全区为 1080 高度下 90 像素。
  root.classList.toggle('phone-reference-safe-area', tutorialPhone || phoneViewport &&
    Math.abs(root.clientWidth / root.clientHeight - 1194 / 540) < 0.03);
  const fitWidth = Math.min(root.clientWidth, root.clientHeight * 1.727554202079773);
  const fitHeight = fitWidth / 1.727554202079773;
  const insetX = (root.clientWidth - fitWidth) / 2;
  const insetY = (root.clientHeight - fitHeight) / 2;
  els.selfHud.style.setProperty('--source-hud-scale', scale);
  els.selfHud.style.setProperty('--source-hud-left', `${insetX}px`);
  els.selfHud.style.setProperty('--source-hud-bottom', `${insetY}px`);
  const hudScale = Math.min(scale, root.clientWidth / 800);
  const playmatRoot = root.querySelector('.playmat-root');
  playmatRoot.style.setProperty('--source-ui-scale', hudScale);
  els.undoBtn.style.setProperty('--undo-hit-size', `${44 / (hudScale * rootRect.width / root.clientWidth)}px`);
  const systemButtons = root.querySelector('.system-buttons');
  systemButtons.append(els.openSetupBtn);
  const visibleRect = root.closest('.game-page-viewport')?.getBoundingClientRect() ?? rootRect;
  const clippedRight = Math.max(0, rootRect.right - visibleRect.right) * root.clientWidth / rootRect.width;
  playmatRoot.style.setProperty('--source-visible-right-inset', `${clippedRight}px`);
  const handWidth = Math.min(960, root.clientWidth * 0.65 / Math.max(hudScale, 0.001));
  playmatRoot.style.setProperty('--source-hand-width', `${handWidth}px`);
  playmatRoot.style.setProperty('--source-opponent-scale', hudScale * 0.7);
  playmatRoot.style.setProperty('--source-opponent-top', `${insetY + 146 * hudScale}px`);
  playmatRoot.style.setProperty('--source-opponent-right', `${insetX - 20 * hudScale}px`);
  playmatRoot.style.setProperty('--source-ui-inset-x', `${insetX}px`);
  playmatRoot.style.setProperty('--source-ui-inset-y', `${insetY}px`);
  syncSourceHandPosition(false);
}
updatePlayerHudScale();
function boardPointerPosition(event) {
  const rect = root.getBoundingClientRect();
  return [(event.clientX - rect.left) * root.clientWidth / rect.width,
    (event.clientY - rect.top) * root.clientHeight / rect.height];
}
function currentPinchPair() {
  const pair = [...touchPointers.entries()].slice(0, 2);
  if (pair.length < 2) return null;
  const [[firstId, first], [secondId, second]] = pair;
  return {
    ids: [firstId, secondId],
    first: { ...first }, second: { ...second },
    distance: Math.hypot(first.x - second.x, first.y - second.y),
    center: { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 },
  };
}
function schedulePinchSample() {
  if (pinchSamplePending) return;
  pinchSamplePending = true;
  requestAnimationFrame(() => {
    pinchSamplePending = false;
    const next = currentPinchPair();
    if (!pinchGesture || !next || pinchGesture.ids[0] !== next.ids[0] || pinchGesture.ids[1] !== next.ids[1]) {
      pinchGesture = next;
      return;
    }
    const moveA = Math.hypot(next.first.x - pinchGesture.first.x, next.first.y - pinchGesture.first.y);
    const moveB = Math.hypot(next.second.x - pinchGesture.second.x, next.second.y - pinchGesture.second.y);
    const centerMove = Math.hypot(next.center.x - pinchGesture.center.x, next.center.y - pinchGesture.center.y);
    const meanFingerMove = (moveA + moveB) / 2;
    const distanceDelta = next.distance - pinchGesture.distance;
    // Match ManualCameraPinchInputReader's serialized 10% slop: reject two-finger
    // translation unless most movement changes the spacing between fingers.
    if (meanFingerMove > 0.5 && centerMove <= meanFingerMove * pinchSlopFactor && Math.abs(distanceDelta) > 0.5)
      playmatScene?.pinch(distanceDelta);
    pinchGesture = next;
  });
}
els.boardSvg.addEventListener('pointerdown', event => {
  if (!playmatScene) return;
  if (event.pointerType === 'touch') {
    touchPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (touchPointers.size >= 2) {
      boardDrag = null;
      delete els.boardSvg.dataset.dragging;
      pinchHadMultiplePointers = true;
      pinchGesture = currentPinchPair();
      for (const pointerId of pinchGesture?.ids ?? []) {
        try { els.boardSvg.setPointerCapture(pointerId); } catch { /* browser may already own touch capture */ }
      }
      event.preventDefault();
      return;
    }
  }
  if (event.button !== 0) return;
  boardDrag = { id: event.pointerId, startX: event.clientX, startY: event.clientY,
    drag: playmatScene.beginPan(...boardPointerPosition(event)), moved: false };
});
listen('pointermove', event => {
  if (event.pointerType === 'touch' && touchPointers.has(event.pointerId)) {
    touchPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (touchPointers.size >= 2) {
      schedulePinchSample();
      event.preventDefault();
      return;
    }
  }
  if (!boardDrag || event.pointerId !== boardDrag.id) return;
  if (!boardDrag.moved && Math.hypot(event.clientX - boardDrag.startX, event.clientY - boardDrag.startY) < 5) return;
  if (!boardDrag.moved) {
    boardDrag.moved = true;
    els.boardSvg.setPointerCapture(event.pointerId);
    els.boardSvg.dataset.dragging = 'true';
  }
  boardDrag.drag(...boardPointerPosition(event));
});
els.boardSvg.addEventListener('wheel', event => {
  if (!playmatScene || event.ctrlKey || !event.deltaY) return;
  event.preventDefault();
  const unit = [1, 16, root.clientHeight][event.deltaMode] ?? 1;
  playmatScene.wheel(event.deltaY * unit);
}, { passive: false });
listen('pointerup', event => {
  if (event.pointerType === 'touch') {
    touchPointers.delete(event.pointerId);
    if (touchPointers.size < 2) pinchGesture = null;
    if (pinchHadMultiplePointers && touchPointers.size === 0) {
      suppressBoardClick = true;
      setTimeout(() => { suppressBoardClick = false; }, 0);
      pinchHadMultiplePointers = false;
    }
    if (!boardDrag || event.pointerId !== boardDrag.id) return;
  }
  if (!boardDrag || event.pointerId !== boardDrag.id) return;
  if (boardDrag.moved) {
    suppressBoardClick = true;
    setTimeout(() => { suppressBoardClick = false; }, 0);
  }
  boardDrag = null;
  delete els.boardSvg.dataset.dragging;
});
listen('pointercancel', event => {
  if (event.pointerType === 'touch') {
    touchPointers.delete(event.pointerId);
    if (touchPointers.size < 2) pinchGesture = null;
    if (touchPointers.size === 0) pinchHadMultiplePointers = false;
  }
  if (!boardDrag || boardDrag.id === event.pointerId) {
    boardDrag = null;
    delete els.boardSvg.dataset.dragging;
  }
});
els.boardSvg.addEventListener('click', event => {
  if (suppressBoardClick) { event.preventDefault(); event.stopImmediatePropagation(); }
}, true);
let uiState = {
  selectedAttackOption: null,
  selectedAttackerId: null,
  selectedDefenseCardId: null,
  selectedFighterForMove: null,
  discardSelectionIds: new Set(),
  entitySelectionIds: new Set(),
  reorderIds: [],
  reorderPendingId: null,
  promptId: null,
  promptOptionId: null,
};

function resetUiSelection() {
  uiState.selectedAttackOption = null;
  uiState.selectedAttackerId = null;
  uiState.selectedDefenseCardId = null;
  uiState.selectedFighterForMove = null;
  uiState.discardSelectionIds.clear();
  uiState.entitySelectionIds.clear();
  uiState.reorderIds = [];
  uiState.reorderPendingId = null;
  uiState.promptId = null;
  uiState.promptOptionId = null;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function cardTitle(card) {
  return localizedCardValue(card, 'title', currentLocale) || card.cardId || card.id || '';
}

function playerName(id) {
  const remoteName = onlineSnapshot?.players?.find(p => p.id === id)?.name;
  if (remoteName) return remoteName;
  const number = /^p(\d+)$/i.exec(id)?.[1];
  return number ? t('ui.player', { number }) : id;
}

function fighterLabel(snap, id) {
  const space = snap.spaces.find(s => s.fighterId === id);
  const fighter = snap.players.flatMap(p => p.fighters).find(f => f.id === id);
  const name = localizedFighter(fighter?.archId ?? space?.fighterArchId ?? fighter?.name ?? id);
  return space ? t('ui.pieceSpace', { fighter: name, index: space.index }) : name;
}
function displayCardName(id) {
  const cardId = match?.entitiesById?.get(id)?.cardId ?? visibleCards.get(id)?.cardId ?? id;
  const card = cardTextIndex.get(cardId);
  return card ? cardTitle(card) : cardId;
}

function replaceSpritesToHtml(text) {
  const spriteMap = {
    Wolfsbane: resolveUnmatchedImages('/assets/unmatched/ui/CardEmblem_wolfsbane.png'),
    Pelt: resolveUnmatchedImages('/assets/unmatched/ui/CardEmblem_pelt.png'),
    Knife: resolveUnmatchedImages('/assets/unmatched/ui/CardEmblem_blade.png'),
    WildBasket: resolveUnmatchedImages('/assets/unmatched/ui/CardEmblem_trio.png'),
    Float: resolveUnmatchedImages('/assets/unmatched/ui/HeroEmblem_butterfly.png'),
    Melee: resolveUnmatchedImages('/assets/unmatched/ui-sprites/Melee.png'),
    Ranged: resolveUnmatchedImages('/assets/unmatched/ui-sprites/Ranged.png'),
    RightStick: resolveUnmatchedImages('/assets/unmatched/extracted-ui/game_config/gamepadIcon_RightStickScroll.png'),
  };
  return escapeHtml(text)
    .replace(/&lt;br\s*\/?&gt;/gi, '<br>')
    .replace(/&lt;(\/?)i&gt;/gi, '<$1i>')
    .replace(/&lt;(\/?)b&gt;/gi, '<$1b>')
    .replace(/&lt;size=(\d{1,3})%&gt;/gi, (_, size) => `<span style="font-size:${Number(size)}%">`)
    .replace(/&lt;\/size&gt;/gi, '</span>')
    .replace(/\\n|\n/g, '<br>')
    .replace(/&lt;sprite name=&quot;([^&]+)&quot;&gt;/g, (_, sName) => {
      const url = spriteMap[sName];
      return url ? `<img class="inline-sprite" src="${url}" alt="${sName}">` : `[${sName}]`;
    });
}

function formatCardEffectHtml(card) {
  const keys = Object.keys(card.localization ?? {});
  const timingOrder = [
    ['card.actiontiming.immediately', '.combatimmediate', 'immediately'],
    ['card.actiontiming.duringcombat', '.combatduring', 'duringCombat'],
    ['card.actiontiming.aftercombat', '.combatafter', 'afterCombat'],
    ['card.actiontiming.scheme', '.scheme', 'scheme'],
  ];
  const lines = [];
  const used = new Set();
  for (const [timingKey, suffix, fallback] of timingOrder) {
    const bodyKey = keys.find(key => key.endsWith(suffix));
    if (!bodyKey) continue;
    used.add(bodyKey);
    const body = localizedCardValue(card, bodyKey, currentLocale);
    if (!body) continue;
    const headerKey = keys.find(key => key.startsWith(timingKey));
    const header = localizedCardValue(card, headerKey, currentLocale).replace(/\{0\}/g, '').trim()
      || t('timing.' + fallback);
    const timing = { immediately: 'immediately', duringCombat: 'during', afterCombat: 'after', scheme: 'scheme' }[fallback];
    lines.push('<span class="card-effect-line" data-combat-effect="' + timing + '"><strong>' + replaceSpritesToHtml(header) + '</strong> ' + replaceSpritesToHtml(body) + '</span>');
  }
  for (const key of keys) {
    if (used.has(key) || key.endsWith('.title') || key.startsWith('card.actiontiming.')) continue;
    const body = localizedCardValue(card, key, currentLocale);
    if (body) lines.push(replaceSpritesToHtml(body));
  }
  return lines.join('<br>') || '<span class="muted">' + escapeHtml(t('ui.basicCard')) + '</span>';
}

function cardElement(card, { extraClass = '', inHand = false, sourceFace = false, clickable = false, selected = false, inspected = false, inspectionOrigin = null, faceDownDeckId = null } = {}) {
  const el = document.createElement('div');
  const modeClass = inHand ? 'in-hand' : 'full-card';
  el.className = `u-card ${modeClass}${extraClass ? ` ${extraClass}` : ''}${clickable ? ' clickable' : ''}${selected ? ' selected' : ''}`;
  el.dataset.prefab = faceDownDeckId ? 'subView_CardBack' : 'subView_Card';
  el.dataset.cardId = card.cardId ?? card.id;
  el.dataset.instanceId = card.id;
  if (faceDownDeckId) {
    const backUrl = resolveHeroAssets(faceDownDeckId).cardBack;
    el.innerHTML = `<div class="u-card-inner"><img src="${backUrl}" style="width:100%;height:100%;object-fit:cover;" alt="${escapeHtml(t('ui.cardBack'))}" /></div>`;
    return el;
  }
  const resolvedCardId = card?.cardId ?? card?.id ?? '';
  const displayType = card.playAsDefense && card.entityName !== 'Defense' ? 'Defense' : card.entityName;
  const val = card.effectiveValue ?? card.value;
  const bUrl = basketEmblemUrl(card.tags);
  const fShort = localizedFighter(card.fighter ?? 'Any');
  if (inHand || sourceFace) {
    el.setAttribute('aria-label', cardTitle(card));
    el.innerHTML = resolveUnmatchedImages(`
      <div class="source-hand-card" aria-hidden="true">
        <div class="source-hand-art"><img src="/assets/unmatched/cards/${resolvedCardId}.png" alt="" /></div>
        <img class="source-hand-frame" src="/assets/unmatched/ui/cardTemplateBaseFrame2.png" alt="" />
        <div class="source-hand-type ${displayType}"><img src="${typeIconUrl(card.entityName, card.playAsDefense)}" alt="" /></div>
        ${val !== null && val !== undefined ? `<span class="source-hand-value u-card-val">${val}</span>` : ''}
        <div class="source-hand-fighter"><span>${escapeHtml(fShort)}</span></div>
        <div class="source-hand-title u-card-title">${escapeHtml(cardTitle(card))}</div>
        <div class="source-hand-description u-card-text">${formatCardEffectHtml(card)}</div>
        ${card.boost !== null && card.boost !== undefined ? `<div class="source-card-boost">${card.boost}</div>` : ''}
      </div>
    `);
  } else {
    el.innerHTML = resolveUnmatchedImages(`
      <div class="u-card-inner">
        <img class="card-base-frame" src="/assets/unmatched/ui/cardTemplateBaseFrame2.png" alt="" />
        <div class="u-card-art">
          <img class="art-bg" src="/assets/unmatched/cards/${resolvedCardId}.png" alt="${escapeHtml(cardTitle(card))}" />
          <div class="u-card-corner ${displayType}">
            <img src="${typeIconUrl(card.entityName, card.playAsDefense)}" alt="${escapeHtml(localizedType(displayType))}" />
            ${val !== null && val !== undefined ? `<span class="u-card-val">${val}</span>` : ''}
          </div>
          ${card.boost !== null && card.boost !== undefined ? `<div class="u-card-boost">${card.boost}</div>` : ''}
          ${bUrl ? `<img class="u-card-basket" src="${bUrl}" alt="${escapeHtml(t('ui.basketIcon'))}" />` : ''}
        </div>
        <div class="u-card-body">
          <div class="u-card-title">${escapeHtml(cardTitle(card))}</div>
          <div class="u-card-fighter">${escapeHtml(fShort)}</div>
          <div class="u-card-text">${formatCardEffectHtml(card)}</div>
        </div>
      </div>
    `);
  }
  // 战斗翼/已选来源已经是完整原卡承载，不再因入场落到鼠标下而复制旧检视窗。
  if (sourceFace && !inHand) return el;
  const showZoom = () => {
    if (activeCardZoom?.owner !== el) activeCardZoom?.owner?.classList.remove('is-inspected');
    activeCardZoom = showZoom;
    if (inHand) {
      els.cardZoom.classList.add('hidden');
      el.classList.add('is-inspected');
      return;
    }
    els.cardZoom.innerHTML = resolveUnmatchedImages(`
      <div class="u-card-inner">
        <img class="card-base-frame" src="/assets/unmatched/ui/cardTemplateBaseFrame2.png" alt="" />
        <div class="u-card-art">
          <img class="art-bg" src="/assets/unmatched/cards/${resolvedCardId}.png" alt="${escapeHtml(cardTitle(card))}" />
          <div class="u-card-corner ${displayType}">
            <img src="${typeIconUrl(card.entityName, card.playAsDefense)}" alt="${escapeHtml(localizedType(displayType))}" />
            ${val !== null && val !== undefined ? `<span class="u-card-val">${val}</span>` : ''}
          </div>
          ${card.boost !== null && card.boost !== undefined ? `<div class="u-card-boost">${card.boost}</div>` : ''}
          ${bUrl ? `<img class="u-card-basket" src="${bUrl}" alt="${escapeHtml(t('ui.basketIcon'))}" />` : ''}
        </div>
        <div class="u-card-body">
          <div class="u-card-title">${escapeHtml(cardTitle(card))}</div>
          <div class="u-card-fighter">${escapeHtml(localizedFighter(card.fighter ?? 'Any'))} · ${escapeHtml(localizedType(displayType))}</div>
          <div class="u-card-text">${formatCardEffectHtml(card)}</div>
        </div>
      </div>
    `);
    els.cardZoom.classList.remove('hidden');
  };
  showZoom.owner = el;
  el.addEventListener('focusin', () => { if (!touchOrigin) showZoom(); });
  el.addEventListener('focusout', () => {
    // 新卡的触控按下先于旧卡失焦；失焦只关闭自身视觉，不终止新手势。
    if (!touchCardZoom && activeCardZoom === showZoom) hideCardZoom(false);
  });
  el.addEventListener('pointerenter', event => {
    // 布局变化也会产生鼠标边界事件；不能夺走尚未抬指的触控手势。
    if (event.pointerType === 'touch' || cancelPendingCardTouch) return;
    touchCardZoom = false;
    showZoom();
    if(inHand && match?.tutorial?.steps.length && match.tutorial.summaryClosed && (card.cardId??card.id)==='Regroup_Alice' && !match.tutorial.seenFTT.includes('tutorial.trigger.regroup')){
      emitEvent(match,'CardMoz',{cardId:card.id});advanceMatch(match);render();
    }
  });
  el.addEventListener('pointerleave', event => {
    if (event.pointerType === 'touch' || cancelPendingCardTouch) return;
    if (!touchCardZoom && activeCardZoom === showZoom) hideCardZoom();
  });
  let touchTimer = null;
  let touchOrigin = inspectionOrigin;
  showZoom.gestureOrigin = () => touchOrigin;
  let suppressTouchClick = inspected === 'touch';
  const cancelTouchPreview = () => {
    clearTimeout(touchTimer); touchTimer = null; touchOrigin = null;
    if (cancelPendingCardTouch === cancelTouchPreview) cancelPendingCardTouch = null;
  };
  if (touchOrigin) cancelPendingCardTouch = cancelTouchPreview;
  const cancelInspection = () => {
    cancelTouchPreview();
    if (activeCardZoom === showZoom) hideCardZoom();
  };
  el.addEventListener('pointerdown', event => {
    // 抑制只属于上一轮长按的合成点击；新鼠标/触摸手势都重新开始。
    suppressTouchClick = false;
    if (event.pointerType !== 'touch') return;
    cancelPendingCardTouch?.();
    cancelTouchPreview();
    cancelPendingCardTouch = cancelTouchPreview;
    touchOrigin = { x: event.clientX, y: event.clientY };
    touchTimer = setTimeout(() => {
      if (!el.isConnected) { cancelTouchPreview(); return; }
      suppressTouchClick = true;
      touchCardZoom = true;
      showZoom();
    }, 450);
  });
  el.addEventListener('pointermove', event => {
    if (touchOrigin && Math.hypot(event.clientX - touchOrigin.x, event.clientY - touchOrigin.y) > 12) {
      suppressTouchClick = true;
      cancelInspection();
    }
  });
  el.addEventListener('pointerup', cancelTouchPreview);
  el.addEventListener('pointercancel', () => { cancelInspection(); suppressTouchClick = false; });
  el.addEventListener('click', event => {
    if (!suppressTouchClick) return;
    suppressTouchClick = false;
    if (event.detail === 0) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
  el.addEventListener('contextmenu', event => { if (event.pointerType === 'touch') event.preventDefault(); });
  // 在挂入DOM前续接原卡检视，合法操作更新不能让同一卡面从底部重新抬起。
  if (inHand && inspected) showZoom();
  return el;
}

function hideCardZoom(cancelPendingTouch = true) {
  if (cancelPendingTouch) cancelPendingCardTouch?.();
  activeCardZoom?.owner?.classList.remove('is-inspected');
  activeCardZoom = null;
  touchCardZoom = false;
  els.cardZoom.classList.add('hidden');
}

listen('pointermove', event => {
  if (!cancelPendingCardTouch && !touchCardZoom && activeCardZoom && !event.target.closest?.('.u-card')) hideCardZoom();
});
listen('pointerdown', event => {
  if (event.pointerType === 'touch' && activeCardZoom && !event.target.closest?.('.u-card')) hideCardZoom();
});

function stepAndMaybeBot() {
  advanceMatch(match);
  while (
    matchHasBot &&
    !match.gameOver &&
    match.pendingSelection &&
    match.pendingSelection.playerId === 'p2'
  ) {
    const pending = match.pendingSelection;
    const scriptedChoice = tutorialRecommendedChoice(match);
    if (scriptedChoice && pending.type !== 'TutorialMessage') {
      submitChoice(match, scriptedChoice);
    } else if (pending.type === 'PlaceSidekick') {
      submitChoice(match, { spaceId: pending.options[0].spaceId });
    } else if (pending.type === 'ChooseDefense') {
      const bestDef = [...pending.options].sort((a, b) => b.defenseValue - a.defenseValue)[0];
      submitChoice(match, { cardId: bestDef ? bestDef.cardId : null });
    } else if (pending.type === 'ChooseAction') {
      const atk = pending.options.find(o => o.kind === 'attack');
      if (atk) {
        const t = atk.targets[0];
        submitChoice(match, {
          kind: 'attack',
          cardId: atk.cardId,
          attackerId: t.attackerIds[0],
          defenderId: t.defenderId,
        });
      } else {
        submitChoice(match, { kind: 'maneuver' });
      }
    } else if (pending.type === 'ManeuverStep') {
      const mf = pending.movableFighters[0];
      if (mf && mf.spaceIds.length > 0) {
        submitChoice(match, { kind: 'moveFighter', fighterId: mf.fighterId, spaceId: mf.spaceIds[0] });
      } else {
        submitChoice(match, { kind: 'confirmManeuver' });
      }
    } else if (pending.type === 'FreeMoveStep') {
      const mf = pending.movableFighters[0];
      if (mf && mf.spaceIds.length > 0) {
        submitChoice(match, { kind: 'moveFighter', fighterId: mf.fighterId, spaceId: mf.spaceIds[0] });
      } else if (pending.canConfirm) {
        submitChoice(match, { kind: 'confirmMove' });
      } else {
        break;
      }
    } else if (pending.type === 'ChoicePrompt') {
      submitChoice(match, { optionId: pending.options[0].id });
    } else if (pending.type === 'SelectEntities') {
      submitChoice(match, {
        selectedIds: pending.min > 0 ? pending.options.slice(0, pending.min).map(o => o.id) : [],
        skip: pending.min === 0,
      });
    } else if (pending.type === 'ReorderCards') {
      submitChoice(match, { cardIds: pending.cards.map(c => c.cardId) });
    } else if (pending.type === 'DiscardExtras') {
      submitChoice(match, { cardIds: pending.options.slice(0, pending.requiredCount).map(o => o.cardId) });
    } else if (pending.type === 'ConfirmEndTurn') {
      submitChoice(match, { confirm: true });
    } else {
      break;
    }
  }
  resetUiSelection();
  const p = match.pendingSelection;
  if ((p?.type === 'ManeuverStep' || p?.type === 'FreeMoveStep') && p.movableFighters.length === 1) {
    uiState.selectedFighterForMove = p.movableFighters[0].fighterId;
  }
  if (p?.type === 'ReorderCards') {
    uiState.reorderPendingId = p.id;
    uiState.reorderIds = p.cards.map(c => c.cardId);
  }
  if (combatVisualQueue.length) {
    const queue = combatVisualQueue.splice(0);
    playCombatVisuals(queue, match).catch(error => console.error(t('error.visualPlayback'), error));
  } else render();
}

function observeCombatEvent(event, observedMatch) {
  if (event.event === 'PreDamage' && event.isCombatDamage && observedMatch.currentCombat &&
      event.attackerId === observedMatch.currentCombat.attackerId && event.targetId === observedMatch.currentCombat.defenderId) {
    beforeCombatDamage = { attackerId: event.attackerId, defenderId: event.targetId, snapshot: getMatchSnapshot(observedMatch), defeats: [] };
  } else if (event.event === 'CombatDamageResolved' && beforeCombatDamage &&
      event.attackerId === beforeCombatDamage.attackerId && event.targetId === beforeCombatDamage.defenderId) {
    const { defeats, ...combat } = beforeCombatDamage;
    combatVisualQueue.push({ kind: 'combat', ...combat, after: getMatchSnapshot(observedMatch), damage: event.amount }, ...defeats);
    beforeCombatDamage = null;
  }
}

function observeVisualDefeat(defeat, observedMatch) {
  const visual = { kind: 'defeat', ...defeat, snapshot: getMatchSnapshot(observedMatch) };
  if (beforeCombatDamage) beforeCombatDamage.defeats.push(visual);
  else combatVisualQueue.push(visual);
}

function observeVisualCombatWinner(result) {
  const combat = combatVisualQueue.findLast(item => item.kind === 'combat' &&
    item.attackerId === result.attackerId && item.defenderId === result.defenderId && item.damageDealt === undefined);
  if (combat) combat.damageDealt = result.winnerId === result.attackerId;
}

const waitForVisual = milliseconds => new Promise(resolve => {
  let previous, elapsed = 0;
  const duration = Math.max(0, milliseconds / playbackSpeed());
  const tick = now => {
    if (disposed) return resolve();
    if (previous != null && root.dataset.paused !== 'true') elapsed += now - previous;
    previous = now;
    if (elapsed >= duration) resolve(); else requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});

function observeVisualMove(move, observedMatch) {
  // 秘密通道使用独立传送动画，未恢复前保持原有瞬时表现。
  if (move.hasSecretPassage || move.path.length < 2) return;
  combatVisualQueue.push({ kind: 'move', ...move, snapshot: getMatchSnapshot(observedMatch) });
}

function animateMoveSegment(group, start, end, origin, observedMatch) {
  // K_DefaultMove 的位置混合曲线从 1/0 线性变化到 0/1，片段为 20 帧、60 FPS。
  const duration = 1000 / 3 / playbackSpeed();
  return new Promise(resolve => {
    let previous, elapsed = 0;
    function frame(now) {
      if (match !== observedMatch || !group.isConnected) return resolve();
      if (previous != null && root.dataset.paused !== 'true') elapsed += now - previous;
      previous = now;
      const t = Math.min(1, elapsed / duration);
      const x = start.x + (end.x - start.x) * t - origin.x;
      const y = start.y + (end.y - start.y) * t - origin.y;
      activeMovement = { fighterId: group.dataset.fighterId, x, y };
      updateWorldFighterHuds();
      group.setAttribute('transform', `translate(${x} ${y})`);
      if (t < 1) nextMoveFrame(frame);
      else resolve();
    }
    nextMoveFrame(frame);
  });
}

async function playCombatVisuals(queue, observedMatch) {
  const inputLock = root.querySelector('#' + 'animation-input-lock');
  inputLock.classList.remove('hidden');
  try {
    for (const combat of queue) {
      if (match !== observedMatch) return;
      render(combat.snapshot);
      if (combat.kind === 'move') {
        const group = [...els.boardSvg.querySelectorAll('[data-fighter-id]')]
          .find(node => node.getAttribute('data-fighter-id') === String(combat.fighterId));
        const points = combat.path.map(index => layout.get(index));
        if (!group || points.some(point => !point)) continue;
        await playLiveFighterAction(combat.fighterId, 'Move', { loop: true });
        for (let i = 1; i < points.length; i++)
          await animateMoveSegment(group, points[i - 1], points[i], points[0], observedMatch);
        activeMovement = null;
        finishLiveFighterAction(combat.fighterId);
        continue;
      }
      if (combat.kind === 'defeat') {
        const space = combat.snapshot.spaces.find(item => item.fighterId === combat.fighterId);
        const fighterKey = space?.fighterArchId?.split('.').pop();
        const timing = defeatTiming[combat.isHero ? fighterKey : 'Sidekick'] ?? defeatTiming.default;
        if (!timing) throw new Error(t('error.missingDefeatTime'));
        await waitForVisual(timing.trigger * 1000);
        if (match !== observedMatch) return;
        const action = await playLiveFighterAction(combat.fighterId, 'Defeat');
        if (space) playmatScene?.attachParticle(space.index, 'defeat');
        if (!action) continue;
        await waitForVisual((timing.duration - timing.trigger) * 1000);
        finishLiveFighterAction(combat.fighterId);
        continue;
      }
      if (combat.damageDealt === undefined) throw new Error(t('error.missingCombatWinner'));
      const attackName = combat.damageDealt ? 'DealDamage' : 'AttackBlocked';
      const attack = await playLiveFighterAction(combat.attackerId, attackName);
      // 头像棋子的攻击没有模型动画，防守者仍然可以播放已有的格挡和受击片段。
      const hitTime = attack ? combatEventTimes[attack.fighterKey]?.[attackName] : 0;
      if (!Number.isFinite(hitTime)) throw new Error(t('error.missingHitTime', { fighter: localizedFighter(attack.fighterKey) }));
      await waitForVisual(hitTime * 1000);
      if (match !== observedMatch) return;
      // 若目标已被移出棋盘，先保留结算前位置以显示受击，随后再显示最终状态。
      const defenderStillVisible = combat.after.spaces.some(space => space.fighterId === combat.defenderId);
      const hitSpace = combat.snapshot.spaces.find(space => space.fighterId === combat.defenderId);
      if (hitSpace) playmatScene?.attachParticle(hitSpace.index, combat.damage > 0 ? 'damage' : 'combatResolution');
      if (defenderStillVisible) render(combat.after);
      const defense = await playLiveFighterAction(combat.defenderId, combat.damageDealt ? 'TakeDamage' : 'Block');
      const remaining = Math.max((attack?.duration ?? 0) - hitTime, defense?.duration ?? 0);
      await waitForVisual(remaining * 1000);
      finishLiveFighterAction(combat.attackerId);
      finishLiveFighterAction(combat.defenderId);
    }
  } finally {
    inputLock.classList.add('hidden');
    if (match === observedMatch) render();
  }
}

function dispatchChoice(choice) {
  if (handoff.open) return;
  resetUiSelection();
  callbacks.choice(choice);
}

function setupBoardGeometry(boardId) {
  const bl = gameData.getBoardLayout?.(boardId) ?? null;
  const boardObj = match?.board ?? gameData.getBoard(boardId);
  boardDims = {
    id: boardId,
    width: bl?.width ?? 1536,
    height: bl?.height ?? 1014,
    background: assetUrl(bl?.background ?? null),
  };
  els.boardSvg.setAttribute('viewBox', `0 0 ${boardDims.width} ${boardDims.height}`);
  els.boardFrame.style.aspectRatio = `${boardDims.width} / ${boardDims.height}`;
  updateBoardProjection(true);
  layout = computeBoardLayout(boardObj, {
    width: boardDims.width,
    height: boardDims.height,
    boardLayout: bl,
  });
  const { corners: [a, b, , d], spaces } = worldBoards[boardId];
  // SVG 仅作平面局部坐标，格心来自世界点在网格两条边上的逆变换。
  const dx = b[0] - a[0], dz = b[2] - a[2], ex = d[0] - a[0], ez = d[2] - a[2];
  const determinant = dx * ez - dz * ex;
  for (const [index, [x, , z]] of Object.entries(spaces)) {
    layout.set(Number(index), {
      x: ((x - a[0]) * ez - (z - a[2]) * ex) / determinant * boardDims.width,
      y: ((z - a[2]) * dx - (x - a[0]) * dz) / determinant * boardDims.height,
    });
  }
}

function startNewMatch(settings) {
  hideCardZoom();
  renderedHandKey = null;
  onlineSnapshot = null;
  onlineViewerId = null;
  handedTo = null;
  dismissedPeek = '';
  if (handoff.open) handoff.close();
  root.querySelector('#' + 'advanced-info')?.remove();
  resetEventStingers();
  const { boardId, decks, seed, bot } = settings;
  matchSettings = settings;
  tutorialGuide = settings.tutorial ? createTutorialGuide() : null;
  root.querySelector('#' + 'tutorial-guide')?.remove();
  matchHasBot = bot;
  resultShown = false;
  boardDrag = null;
  combatVisualQueue = []; beforeCombatDamage = null;
  lastStingerTurnKey = null;
  clearTimeout(els.turnStinger._timer);
  els.turnStinger.classList.add('hidden');
  match = createMatch({
    gameData,
    challenge: settings.challenge,
    tutorial: Boolean(settings.tutorial),
    firstTimeHints: loadSettings(localStorage).hints,
    boardId,
    players: [
      { id: 'p1', name: 'p1', deckId: decks[0] },
      { id: 'p2', name: 'p2', deckId: decks[1] },
    ],
    seed,
    autoPlaceFighters: false,
    autoConfirmManeuver: false,
    autoConfirmEndTurn: false,
  });
  match.eventObserver = observeCombatEvent;
  match.visualMoveObserver = observeVisualMove;
  match.visualCombatWinnerObserver = observeVisualCombatWinner;
  match.visualDefeatObserver = observeVisualDefeat;
  setupBoardGeometry(boardId);
  resetUiSelection();
  stepAndMaybeBot();
}

function wedgePath(cx, cy, r, a0Deg, a1Deg) {
  const a0 = (a0Deg * Math.PI) / 180;
  const a1 = (a1Deg * Math.PI) / 180;
  const x0 = cx + r * Math.cos(a0);
  const y0 = cy + r * Math.sin(a0);
  const x1 = cx + r * Math.cos(a1);
  const y1 = cy + r * Math.sin(a1);
  const large = a1Deg - a0Deg > 180 ? 1 : 0;
  return `M ${cx} ${cy} L ${x0.toFixed(1)} ${y0.toFixed(1)} A ${r} ${r} 0 ${large} 1 ${x1.toFixed(1)} ${y1.toFixed(1)} Z`;
}

function addWorldFighterHud(sp, snap, viewerId, position, legacyBadge) {
  const owner = snap.players.find(player => String(player.id).toLowerCase() === String(sp.fighterOwnerId).toLowerCase());
  if (!owner) return;
  const assets = resolveHeroAssets(owner.deckId);
  if (!assets.hasNative) return;
  const fighter = owner.fighters?.find(item => item.id === sp.fighterId);
  const rangeIcon = fighter?.attackType === 1 ? 'Melee' : fighter?.attackType === 2 ? 'Ranged' : null;
  const viewerTeam = snap.players.find(player => player.id === viewerId)?.team;
  const ally = viewerTeam != null && owner.team != null
    ? owner.team === viewerTeam
    : String(owner.id).toLowerCase() === String(viewerId).toLowerCase();
  const node = document.createElement('div');
  node.className = `fighter-world-hud${ally ? ' ally' : ''}`;
  node.dataset.prefab = 'PlaymatModelCanvas';
  if (snap.combat) node.classList.add(combatPair?.includes(sp.fighterId) ? 'in-combat' : 'bystander');
  node.innerHTML = resolveUnmatchedImages(`
    <div class="fighter-world-title">
      <img class="tile" src="/assets/unmatched/ui-sprites/frm_HeroBanner_Tile_${assets.key}.png" alt="" />
      <img class="end" src="/assets/unmatched/ui-sprites/frm_HeroBanner_End_${assets.key}.png" alt="" />
      <span>${escapeHtml(localizedFighter(sp.fighterArchId?.split('.').pop() ?? fighter?.name ?? ''))}</span>
    </div>
    <div class="fighter-world-range">
      <img class="range-back" src="/assets/unmatched/ui-sprites/frm_HeroBanner_Range.png" alt="" />
      ${rangeIcon ? `<img class="range-icon" src="/assets/unmatched/ui-sprites/${rangeIcon}.png" alt="" />` : ''}
    </div>
    <img class="fighter-world-heart-backer" src="/assets/unmatched/ui-sprites/frm_HeroBannerHeart_${assets.key}.png" alt="" />
    <img class="fighter-world-heart" src="/assets/unmatched/ui-sprites/playerHUD_Health_${ally ? 'White' : 'Black'}.png" alt="" />
    <span class="fighter-world-health">${escapeHtml(String(sp.fighterHealth))}</span>
  `);
  worldFighterHudLayer.append(node);
  worldFighterHuds.push({ node, legacyBadge, fighterId: sp.fighterId, fighterKey: sp.fighterArchId?.split('.').pop(), u: position.x / boardDims.width, v: position.y / boardDims.height });
}

function renderBoard(snap, viewerId, openingKey) {
  const svg = els.boardSvg;
  svg.innerHTML = '';
  worldFighterHudLayer.replaceChildren();
  worldFighterHuds = [];
  boardLabelUpdates = [];
  const liveFighterIds = new Set();
  const viewerTeam = snap.players.find(player => player.id === viewerId)?.team;
  const isAlly = ownerId => {
    const owner = snap.players.find(player => player.id === ownerId);
    return viewerTeam != null && owner?.team != null
      ? owner.team === viewerTeam
      : String(ownerId).toLowerCase() === String(viewerId).toLowerCase();
  };
  const priorPoints = new Map(fighterPoints);
  fighterPoints.clear();
  combatPair = snap.combat ? [snap.combat.attackerId, snap.combat.defenderId] : null;
  const ns = 'http://www.w3.org/2000/svg';
  const makeEl = (tag, attrs = {}) => {
    const el = document.createElementNS(ns, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
    return el;
  };

  const defs = makeEl('defs');
  svg.appendChild(defs);
  const appearance = boardArtAppearance[boardDims.id];
  if (appearance) {
    const filter = makeEl('filter', { id: boardArtFilterId, 'color-interpolation-filters': 'sRGB' });
    filter.appendChild(makeEl('feColorMatrix', { type: 'matrix', values: appearance.matrix.flat().join(' ') }));
    defs.appendChild(filter);
  }
  for (const visual of defeatVisuals) {
    if (visual.clip && !snap.spaces.some(space => space.fighterId === visual.fighterId)) defs.appendChild(visual.clip.cloneNode(true));
  }

  // 1. 原始彩绘地图底图
  if (boardDims.background) {
    svg.appendChild(makeEl('image', {
      href: boardDims.background,
      x: 0,
      y: 0,
      width: boardDims.width,
      height: boardDims.height,
      preserveAspectRatio: 'none',
      ...(appearance ? { filter: `url(#${boardArtFilterId})` } : {}),
    }));
  } else {
    svg.appendChild(makeEl('rect', {
      x: 0, y: 0, width: boardDims.width, height: boardDims.height, fill: '#2d2822',
    }));
  }

  const doorEdgeStatus = new Map();
  for (const door of snap.doors) {
    for (const edge of door.edges) {
      const key = edge.a <= edge.b ? `${edge.a}:${edge.b}` : `${edge.b}:${edge.a}`;
      doorEdgeStatus.set(key, door);
    }
  }

  // 连接线停在格位边缘，避免透过半透明格面穿过整枚圆盘。
  const points = [...layout.values()];
  let nearest = Infinity;
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      nearest = Math.min(nearest, Math.hypot(points[i].x - points[j].x, points[i].y - points[j].y));
    }
  }
  const R = boardSpaceArt[boardDims.id]?.radius ?? Math.min(55, nearest * 0.42);

  // 2. 细腻桌面连接线、门与秘密通道
  const boardDef = match?.board ?? gameData.getBoard(snap.boardId);
  for (const line of (boardDef?.lines ?? [])) {
    const p1 = layout.get(line.a);
    const p2 = layout.get(line.b);
    if (!p1 || !p2) continue;
    const length = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    if (!length) continue;
    const dx = (p2.x - p1.x) / length * R;
    const dy = (p2.y - p1.y) / length * R;
    const ends = { x1: p1.x + dx, y1: p1.y + dy, x2: p2.x - dx, y2: p2.y - dy };
    const key = line.a <= line.b ? `${line.a}:${line.b}` : `${line.b}:${line.a}`;
    const hasDoor = doorEdgeStatus.has(key);
    const door = doorEdgeStatus.get(key);
    const doorOpen = door?.open;

    if (line.secretPassage) {
      svg.appendChild(makeEl('line', {
        ...ends,
        stroke: '#581c87', 'stroke-width': 5.5, 'stroke-opacity': 0.5,
      }));
      svg.appendChild(makeEl('line', {
        ...ends,
        stroke: '#e879f9', 'stroke-width': 2.2, 'stroke-dasharray': '9 7',
      }));
    } else {
      svg.appendChild(makeEl('line', {
        ...ends,
        stroke: '#161310', 'stroke-width': 6, 'stroke-linecap': 'round', 'stroke-opacity': 0.92,
      }));
    }

    if (hasDoor) {
      const mx = (p1.x + p2.x) / 2;
      const my = (p1.y + p2.y) / 2;
      const marker = makeEl('rect', {
        x: mx - 11, y: my - 11, width: 22, height: 22, rx: 4,
        fill: doorOpen ? '#d97706' : '#991b1b',
        stroke: '#fbeddb', 'stroke-width': 2,
      });
      const doorChoices = (snap.pendingSelection?.doorOptions ?? []).filter(option => option.doorId === door.id);
      const choice = doorChoices.find(option => option.fighterId === uiState.selectedFighterForMove) ?? (doorChoices.length === 1 ? doorChoices[0] : null);
      if (choice) {
        marker.setAttribute('role', 'button'); marker.setAttribute('tabindex', '0');
        marker.setAttribute('aria-label', t(doorOpen ? 'button.closeDoor' : 'button.openDoor'));
        marker.dataset.doorId = door.id; marker.style.cursor = 'pointer';
        marker.addEventListener('click', () => dispatchChoice({ kind: 'toggleDoor', doorId: door.id, fighterId: choice.fighterId }));
        marker.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); marker.dispatchEvent(new MouseEvent('click')); } });
      }
      svg.appendChild(marker);
      const dt = makeEl('text', {
        x: mx, y: my + 4, 'text-anchor': 'middle', fill: '#fff', 'font-size': 11, 'font-weight': 800,
      });
      setBoardLabel(dt, () => t(doorOpen ? 'ui.doorOpenShort' : 'ui.doorShort'));
      dt.style.pointerEvents = 'none';
      svg.appendChild(dt);
    }
  }

  const pending = snap.pendingSelection;
  const selectableSpaces = new Set();
  let moveStepsByIndex;
  const spaceOptionByIndex = new Map();
  const attackableFighters = new Set();
  const selectableActionFighters = new Set();

  if (pending?.type === 'PlaceSidekick') {
    for (const idx of pending.options.map(o => o.spaceIndex)) selectableSpaces.add(idx);
  } else if ((pending?.type === 'ManeuverStep' || pending?.type === 'FreeMoveStep') && uiState.selectedFighterForMove) {
    const mf = pending.movableFighters.find(f => f.fighterId === uiState.selectedFighterForMove);
    for (const idx of mf?.spaceIndices ?? []) selectableSpaces.add(idx);
    moveStepsByIndex = mf?.stepsBySpaceIndex;
  } else if (pending?.type === 'SelectEntities' && pending.targetKind === 'space' && pending.min === 1 && pending.max === 1) {
    for (const opt of pending.options) {
      if (typeof opt.spaceIndex === 'number') {
        selectableSpaces.add(opt.spaceIndex);
        spaceOptionByIndex.set(opt.spaceIndex, opt);
      }
    }
  } else if (pending?.type === 'ChooseAction' && uiState.selectedAttackOption) {
    for (const t of uiState.selectedAttackOption.targets) {
      for (const id of t.attackerIds) selectableActionFighters.add(id);
      if (uiState.selectedAttackerId && t.attackerIds.includes(uiState.selectedAttackerId)) attackableFighters.add(t.defenderId);
    }
  }

  // 3. 格位圆盘（接近原版印刷级柔色分区圆盘，去掉多余格号干扰）
  const stagingEntrance = openingKey === 'tutorial.setup2' || openingKey === 'tutorial.setup3';
  for (const space of snap.spaces) {
    const hideFighter = stagingEntrance && space.fighterId && (
      space.fighterOwnerId !== viewerId ||
      (openingKey === 'tutorial.setup2' && space.fighterArchId?.split('.').pop() === 'TheJabberwock')
    );
    const sp = hideFighter ? { ...space, fighterId: null, fighterOwnerId: null } : space;
    const p = layout.get(sp.index);
    if (sp.fighterId) fighterPoints.set(sp.fighterId, p);
    if (!p) continue;
    const isSpaceSelectable = selectableSpaces.has(sp.index);
    const isAttackTarget = Boolean(sp.fighterId && attackableFighters.has(sp.fighterId));
    const isActionFighter = Boolean(sp.fighterId && selectableActionFighters.has(sp.fighterId));
    const isMovableFighter = Boolean(sp.fighterId && (pending?.type === 'ManeuverStep' || pending?.type === 'FreeMoveStep') &&
      pending.movableFighters.some(fighter => fighter.fighterId === sp.fighterId));
    const g = makeEl('g', {
      class: `space-node${isSpaceSelectable || isActionFighter ? ' selectable' : ''}${isAttackTarget ? ' attackable' : ''}${isMovableFighter ? ' movable-fighter' : ''}`,
      'data-space-index': sp.index,
      'data-fighter-owner': sp.fighterOwnerId ?? '',
    });

    g.appendChild(makeEl('circle', {
      cx: p.x, cy: p.y + 2.5, r: R + 1.5, fill: 'rgba(0,0,0,0.32)',
    }));
    const zones = sp.zones?.length ? sp.zones : ['Grey'];
    const originalSpaceArt = boardSpaceArt[boardDims.id]?.spaces[String(sp.index)];
    if (originalSpaceArt) {
      g.appendChild(makeEl('image', {
        href: assetUrl(originalSpaceArt.image),
        x: p.x - R, y: p.y - R, width: R * 2, height: R * 2,
        preserveAspectRatio: 'none', 'pointer-events': 'none',
      }));
      g.appendChild(makeEl('circle', {
        cx: p.x, cy: p.y, r: R, fill: 'none', stroke: '#171411', 'stroke-width': 2,
      }));
    } else if (zones.length === 1) {
      g.appendChild(makeEl('circle', {
        cx: p.x, cy: p.y, r: R,
        fill: colorForZone(zones[0]), 'fill-opacity': 0.24,
        stroke: '#171411', 'stroke-width': 2,
      }));
    } else {
      const step = 360 / zones.length;
      const startOffset = zones.length === 2 ? 180 : -90;
      for (let zi = 0; zi < zones.length; zi++) {
        g.appendChild(makeEl('path', {
          d: wedgePath(p.x, p.y, R, startOffset + zi * step, startOffset + (zi + 1) * step),
          fill: colorForZone(zones[zi]), 'fill-opacity': 0.26,
          stroke: '#171411', 'stroke-width': 1.4,
        }));
      }
      g.appendChild(makeEl('circle', {
        cx: p.x, cy: p.y, r: R, fill: 'none', stroke: '#171411', 'stroke-width': 2,
      }));
    }

    // 仅起始点位显示干净的 1/2 起始标记（不平铺全部 1..31 数字）
    if (!sp.fighterId && sp.startPlayerNumber && snap.phase === 'Setup') {
      const stTxt = makeEl('text', {
        x: p.x, y: p.y + 5, 'text-anchor': 'middle',
        fill: '#fbeddb', stroke: 'rgba(0,0,0,0.72)', 'stroke-width': 2.5, 'paint-order': 'stroke',
        'font-size': 14, 'font-weight': 900,
      });
      stTxt.textContent = String(sp.startPlayerNumber);
      g.appendChild(stTxt);
    }

    if (sp.fighterId && combatPair?.includes(sp.fighterId)) {
      const attacking = combatPair[0] === sp.fighterId;
      const color = attacking ? '#ff1510' : '#63edff';
      g.appendChild(makeEl('circle', {
        cx: p.x, cy: p.y, r: R + 2, fill: 'none', stroke: color, 'stroke-width': 5,
        style: 'filter:drop-shadow(0 0 5px ' + color + ')', 'pointer-events': 'none',
      }));
      if (attacking) for (let angle = 0; angle < 360; angle += 60) {
        g.appendChild(makeEl('path', {
          d: 'M-11 ' + (-R - 18) + 'L0 ' + (-R - 3) + 'L11 ' + (-R - 18) + 'Z',
          transform: 'translate(' + p.x + ' ' + p.y + ') rotate(' + angle + ')',
          fill: color, 'pointer-events': 'none',
        }));
      }
    }
    if (isSpaceSelectable || isAttackTarget || isActionFighter) {
      g.appendChild(makeEl('circle', {
        class: 'space-glow',
        cx: p.x, cy: p.y, r: R + 5, fill: 'none',
      }));
    }

    const labels = { beacon: '信标', clue: '线索', IsInCourtyard: '庭院', IsOnWalls: '城墙', IsOutsideCastle: '城外', IsOnShip: '船', IsOnLand: '陆地', IsOnBridge: '桥', IsInsideHeorot: '门内', IsOnRooftop: '屋顶' };
    for (const marker of (snap.challengeMarkers ?? []).filter(m => m.spaceIndex === sp.index)) {
      const token = marker.kind === 'beacon' || marker.kind === 'clue';
      const mark = makeEl('g', { class: `challenge-marker ${token ? 'challenge-token' : 'challenge-region'}`, 'data-marker-kind': marker.kind, 'data-marker-space': sp.index, 'pointer-events': 'none', 'aria-label': labels[marker.kind] });
      mark.appendChild(makeEl('circle', { cx: p.x, cy: p.y, r: R + 8, fill: 'none', stroke: marker.kind === 'clue' ? '#79dcff' : '#ffe095', 'stroke-width': token ? 5 : 3, 'stroke-dasharray': token ? 'none' : '6 4' }));
      const text = makeEl('text', { x: p.x, y: p.y - R - 12, 'text-anchor': 'middle', fill: '#fff4cd', stroke: '#111', 'stroke-width': 4, 'paint-order': 'stroke', 'font-size': 18, 'font-weight': 'bold' });
      text.textContent = labels[marker.kind]; mark.appendChild(text); g.appendChild(mark);
    }
    const hasFog = Boolean(sp.tokens?.some(t => t.archId?.includes('FogToken')));
    if (hasFog) {
      g.appendChild(makeEl('circle', {
        cx: p.x, cy: p.y, r: R + 3.5,
        fill: 'rgba(103, 232, 249, 0.2)',
        stroke: '#67e8f9', 'stroke-width': 2.5, 'stroke-dasharray': '5 3',
      }));
    }

    // 立体感圆形棋子底座 + 头像 + 原版黑底米白字血量角标
    const spaceGroup = g;
    if (sp.fighterId) {
      const fighterKey = sp.fighterArchId?.split('.').pop();
      const g = makeEl('g', {
        'data-fighter-id': sp.fighterId,
        role: 'img',
        'aria-label': `${localizedFighter(fighterKey)} · ${currentLocale.startsWith('zh') ? '生命' : 'Health'} ${sp.fighterHealth}`,
      });
      spaceGroup.appendChild(g);
      const Rt = R * (48 / 55);
      const tokenArt = SIDEKICK_STATIC_ART[fighterKey];
      const clipId = `clip_sp_${sp.index}`;
      const cp = makeEl('clipPath', { id: clipId });
      cp.appendChild(makeEl('circle', { cx: p.x, cy: p.y - 3, r: Rt - 2.5 }));
      defs.appendChild(cp);

      const fighterArt = FIGHTER_STATIC_ART[fighterKey];
      const live = hasLiveFighterModel(fighterKey);
      if (tokenArt || fighterArt || live) {
        const size = tokenArt ? R * 4 : R * 3.4;
        const modelX = p.x - size / 2;
        const modelY = p.y - R * (tokenArt ? 2 : 3);
        const fallback = makeEl('image', {
          href: tokenArt ?? fighterArt ?? avatarUrlForFighter(sp.fighterArchId, sp.fighterId),
          x: tokenArt ? p.x - R * 1.25 : modelX,
          y: tokenArt ? p.y - R * 1.25 : modelY,
          width: tokenArt ? R * 2.5 : size,
          height: tokenArt ? R * 2.5 : size,
          preserveAspectRatio: 'xMidYMid meet', 'pointer-events': 'none',
        });
        g.appendChild(fallback);
        if (live) {
          liveFighterIds.add(sp.fighterId);
          const isCombatant = snap.combat?.attackerId === sp.fighterId || snap.combat?.defenderId === sp.fighterId;
          attachLiveFighter(sp.fighterId, fighterKey, fallback, isCombatant, isAlly(sp.fighterOwnerId));
        }
      } else {
        g.appendChild(makeEl('image', {
          href: avatarUrlForFighter(sp.fighterArchId, sp.fighterId),
          x: p.x - (Rt - 2.5), y: p.y - 3 - (Rt - 2.5),
          width: (Rt - 2.5) * 2, height: (Rt - 2.5) * 2,
          preserveAspectRatio: 'xMidYMin slice',
          'clip-path': `url(#${clipId})`,
        }));
      }

      const legacyBadge = makeEl('g', { class: 'legacy-fighter-health', 'pointer-events': 'none' });
      legacyBadge.appendChild(makeEl('circle', {
        cx: p.x + Rt - 4, cy: p.y + Rt - 8, r: 12.5,
        fill: '#0b0a09', stroke: '#fbeddb', 'stroke-width': 2,
      }));
      const hpTxt = makeEl('text', {
        x: p.x + Rt - 4, y: p.y + Rt - 4,
        'text-anchor': 'middle', fill: '#fbeddb', 'font-size': 12, 'font-weight': 900,
      });
      hpTxt.textContent = String(sp.fighterHealth);
      legacyBadge.appendChild(hpTxt);
      g.appendChild(legacyBadge);
      addWorldFighterHud(sp, snap, viewerId, p, legacyBadge);

      const st = sp.fighterStatus;
      if (typeof st?.rage === 'number' && st.rage > 0) {
        g.appendChild(makeEl('circle', {
          cx: p.x - Rt + 4, cy: p.y + Rt - 8, r: 10.5,
          fill: '#b45309', stroke: '#fde047', 'stroke-width': 1.8,
        }));
        const rt = makeEl('text', {
          x: p.x - Rt + 4, y: p.y + Rt - 4, 'text-anchor': 'middle', fill: '#fff', 'font-size': 11, 'font-weight': 900,
        });
        rt.textContent = String(st.rage);
        g.appendChild(rt);
      }
      setBoardLabel(g.appendChild(makeEl('title')), () =>
        `${t('ui.pieceSpace', { fighter: localizedFighter(sp.fighterArchId ?? sp.fighterName), index: sp.index })} (${sp.fighterHealth}/${sp.fighterMaxHealth})`);
    } else {
      setBoardLabel(g.appendChild(makeEl('title')), () =>
        `${t('ui.space', { index: sp.index })} (${zones.join('/')})`);
    }

    if (hasFog) {
      g.appendChild(makeEl('image', {
        href: resolveUnmatchedImages('/assets/unmatched/avatars/playerHUD_Emblem_Fog_InvisibleMan.png'),
        x: p.x - R - 4, y: p.y - R - 5, width: 22, height: 22,
      }));
    }

    const moveSteps = moveStepsByIndex?.[sp.index];
    if (moveSteps > 0 && !pending.tutorialChoice) {
      const badge = makeEl('g', { class: 'move-step-badge', 'pointer-events': 'none' });
      badge.appendChild(makeEl('circle', { cx: p.x, cy: p.y, r: R * 0.43 }));
      const label = makeEl('text', {
        x: p.x, y: p.y, 'font-size': R * 0.61,
        'text-anchor': 'middle', 'dominant-baseline': 'central',
      });
      label.textContent = String(moveSteps);
      badge.appendChild(label);
      g.appendChild(badge);
    }

    if (isSpaceSelectable || isAttackTarget || isMovableFighter || isActionFighter) {
      // 图片或透明描边不应决定格子的可点击范围。
      g.appendChild(makeEl('circle', {
        cx: p.x, cy: p.y, r: R, fill: 'transparent', 'pointer-events': 'all',
      }));
      g.addEventListener('click', () => {
        if (isMovableFighter) {
          uiState.selectedFighterForMove = sp.fighterId;
          render();
        } else if (pending.type === 'PlaceSidekick') {
          const opt = pending.options.find(o => o.spaceIndex === sp.index);
          if (opt) {
            dispatchChoice({ spaceId: opt.spaceId });
          }
        } else if ((pending.type === 'ManeuverStep' || pending.type === 'FreeMoveStep') && uiState.selectedFighterForMove) {
          dispatchChoice({
            kind: 'moveFighter',
            fighterId: uiState.selectedFighterForMove,
            spaceIndex: sp.index,
          });
        } else if (pending.type === 'SelectEntities' && spaceOptionByIndex.has(sp.index)) {
          const opt = spaceOptionByIndex.get(sp.index);
          dispatchChoice({ selectedIds: [opt.id] });
        } else if (isActionFighter && uiState.selectedAttackOption) {
          uiState.selectedAttackerId = sp.fighterId;
          render();
        } else if (isAttackTarget && uiState.selectedAttackOption) {
          const targetGroup = uiState.selectedAttackOption.targets.find(t => t.defenderId === sp.fighterId);
          if (targetGroup) {
            const attackerId = uiState.selectedAttackerId;
            if (!attackerId || !targetGroup.attackerIds.includes(attackerId)) return;
            dispatchChoice({
              kind: 'attack',
              cardId: uiState.selectedAttackOption.cardId,
              attackerId,
              defenderId: sp.fighterId,
            });
          }
        }
      });
    }
    svg.appendChild(g);
  }
  applyActiveMovement();
  for (const visual of defeatVisuals) {
    if (snap.spaces.some(space => space.fighterId === visual.fighterId)) continue;
    liveFighterIds.add(visual.fighterId);
    fighterPoints.set(visual.fighterId, priorPoints.get(visual.fighterId));
    svg.appendChild(visual.wrapper);
  }
  retainLiveFighters(liveFighterIds);
  updateWorldFighterHuds();
}

function actionTracker(player, snap, assets) {
  const tracker = document.createElement('div');
  tracker.className = 'self-bottom-track prefab-tracker';
  tracker.dataset.prefab = 'ActionTracker';
  const current = snap.currentPlayerId === player.id;
  const used = current ? player.actionsTaken : player.totalActions;
  const remaining = Math.max(0, player.totalActions - used);
  tracker.title = t('ui.actionsRemaining', { remaining, total: player.totalActions });
  if (assets.tracker) tracker.append(image(assets.tracker, 'tracker-backer'));
  const slots = document.createElement('div');
  slots.className = 'tracker-slots';
  const icons = { 'log.combat.attack': 'Combat', 'log.scheme.play': 'Scheme', 'log.move': 'Maneuver', 'log.maneuver.boost': 'Maneuver' };
  // 教程在第一名战士移动前就显示已使用的机动，移动日志此时还不存在。
  const inputs = current ? snap.tutorial?.history?.filter(step => step.type === 'input' &&
    step.turn === snap.turnNumber && ['maneuver', 'attack', 'scheme'].includes(step.kind)) : null;
  const recorded = (snap.logs ?? []).filter(entry => entry.turn === snap.turnNumber &&
    (entry.playerId ?? entry.attackingPlayerId) === player.id && icons[entry.key]);
  for (let i = 0; i < player.totalActions; i++) {
    if (i) {
      const bridge = image(sprite('playerHUD_Tracker_SlotBridge'), 'tracker-bridge');
      bridge.style.setProperty('--tracker-index', i - 1);
      slots.append(bridge);
    }
    const slot = document.createElement('span');
    slot.className = 'tracker-slot';
    if (snap.combat && snap.combat.attackerPlayerId === player.id && i === Math.max(0, used - 1)) slot.classList.add('combat-active');
    slot.style.setProperty('--tracker-index', i);
    slot.append(image(sprite('playerHUD_Tracker_Slot'), 'tracker-slot-art'));
    const inCombat = snap.combat?.attackerPlayerId === player.id && i === used - 1;
    const maneuver = current && snap.pendingSelection?.type === 'ManeuverStep' && i === used - 1;
    const played = { maneuver: 'Maneuver', attack: 'Combat', scheme: 'Scheme' }[inputs?.[i]?.kind];
    const action = played ?? (inCombat ? 'Combat' : maneuver ? 'Maneuver' : icons[recorded[i]?.key]);
    if (i < used) slot.append(image(sprite('playerHUD_Tracker_Icon_' + (action ?? 'Ring')), 'tracker-action'));
    slots.append(slot);
  }
  tracker.append(slots);
  return tracker;
}

function mountHudDetails(container, player, snap, assets) {
  const details = document.createElement('button');
  details.type = 'button';
  details.className = 'hud-advanced-hitbox';
  details.dataset.prefab = 'AdvancedInfoButton';
  details.title = t('ui.advancedInfo');
  details.setAttribute('aria-label', details.title);
  details.onclick = () => openAdvancedInfo(player.id);
  container.append(details);
  const order = document.createElement('span');
  order.className = 'hud-turn-order';
  order.dataset.prefab = 'TurnOrder';
  order.textContent = snap.players.findIndex(item => item.id === player.id) + 1;
  container.append(order);
  const timer = document.createElement('div');
  timer.className = 'hud-timer';
  timer.dataset.prefab = 'widget_TurnTimer';
  timer.hidden = !assets.timerBacker || !Number.isFinite(snap.turnDeadline) || snap.currentPlayerId !== player.id;
  if (!timer.hidden) {
    timer.style.backgroundImage = 'url("' + assets.timerBacker + '")';
    const time = document.createElement('time');
    const seconds = Math.max(0, Math.ceil((snap.turnDeadline - Date.now()) / 1000));
    time.textContent = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
    const glow = document.createElement('i');
    glow.className = 'hud-timer-glow';
    timer.append(time, glow);
  }
  container.append(timer);
}

function renderOpponentCornerHud(player, snap) {
  const assets = resolveHeroAssets(player.deckId);
  els.opponentHud.classList.toggle('source-opponent-hud', assets.hasNative);
  const hero = player.fighters.find(f => f.isHero) ?? player.fighters[0];
  const sidekicks = player.fighters.filter(f => !f.isHero && f.health > 0);
  const isTurn = snap.currentPlayerId === player.id;
  const pendingDraws = presentationQueue.drawsFor(player.id).length;
  const fanCount = pendingDraws ? (onlineSnapshot?.players.find(item => item.id === player.id)?.handCount ?? player.handCount) : player.handCount;
  const fanGaps = Math.max(fanCount - 1, 1);
  const fanSpacing = Math.min(24, (300 - 40.15) / fanGaps);
  const fanRotation = Math.min(3, (24 * 2) / fanGaps);
  const sourceBack = ['BruceLee', 'Medusa'].includes(assets.key)
    ? resolveUnmatchedImages(`/assets/unmatched/verified-hud/${assets.key}/opponent-card-back.png`)
    : resolveUnmatchedImages(`/assets/unmatched/ui-sprites/Opponent_CardBack_${assets.key}.png`);
  const cbItems = Array.from({ length: fanCount }, (_, i) => {
    const offset = (i - (fanCount - 1) / 2) * fanSpacing;
    const angle = (i - (fanCount - 1) / 2) * fanRotation;
    const arc = 90 * (1 - Math.cos(Math.atan(offset / 90)));
    return `<img class="opp-cb-item" data-prefab="subView_CardBack_OpponentHand" style="--fan-x:${offset}px;--fan-y:${arc}px;--fan-angle:${angle}deg;${i >= fanCount - pendingDraws ? 'visibility:hidden;' : ''}" src="${assets.hasNative ? sourceBack : assets.cardBack}" alt="" />`;
  }).join('');
  const skStr = sidekicks.length > 0 ? ` · ${t('ui.sidekickCount', { count: sidekicks.length })}` : '';
  const botTag = player.id === 'P2' && matchHasBot ? t('ui.bot') : playerName(player.id);

  els.opponentHud.innerHTML = assets.hasNative ? resolveUnmatchedImages(`
    <div class="source-opponent-container" data-prefab="view_OpponentPlayer" title="${escapeHtml(botTag + skStr)}">
      <div class="opp-cardbacks-fan" data-prefab="OpponentHandView">${cbItems}</div>
      <img class="opponent-source-texture" src="/assets/unmatched/verified-hud/global/playerHUD_Backer_Texture.png" alt="" />
      <img class="opponent-source-backer" src="${assets.hudBacker}" alt="" />
      <img class="opponent-source-backer-phone" src="/assets/unmatched/ui-sprites/playerHUD_Backer_Phone_${assets.key}.png" alt="" />
      <img class="opponent-source-portrait opp-portrait" src="${assets.hudPortrait}" alt="" />
      <img class="opponent-source-portrait opponent-source-portrait-phone" src="${assets.hudPhonePortrait}" alt="" />
      <div class="opponent-source-name">${escapeHtml(localizedFighter(hero?.archId ?? hero?.name ?? player.name))}</div>
      <div class="opponent-source-heart" title="${escapeHtml(t('ui.heroHealth'))}"><img src="/assets/unmatched/verified-hud/global/playerHUD_Health_Black.png" alt="HP" /><span>${hero?.health ?? 0}</span></div>
      <div class="opponent-source-stat opponent-source-move" title="${escapeHtml(t('ui.moveValue'))}"><img src="/assets/unmatched/verified-hud/global/icon_Move.png" alt="${escapeHtml(t('ui.moveValue'))}" /><span>${hero?.move ?? 0}</span></div>
      <div class="opponent-source-stat opponent-source-hand" title="${escapeHtml(t('ui.handCount'))}"><img src="/assets/unmatched/verified-hud/global/icon_Hand.png" alt="${escapeHtml(t('ui.hand'))}" /><span>${player.handCount}</span></div>
      <div class="opponent-source-stat opponent-source-deck" data-inspect="${player.id}" title="${escapeHtml(t('ui.deckCount', { count: player.discardCount }))}"><img src="/assets/unmatched/verified-hud/global/icon_DrawDeck.png" alt="${escapeHtml(t('ui.deck'))}" /><span>${player.deckCount}</span></div>
    </div>
  `) : resolveUnmatchedImages(`
    <div class="opp-plate-wrap">
      <div class="opp-cardbacks-fan" data-prefab="OpponentHandView">${cbItems}</div>
      <img class="opp-emblem-diamond" src="${assets.emblemDiamond}" alt="" />
      <div class="opp-bar${isTurn ? ' active-turn' : ''}" style="background-image:url('${assets.hudBar}')">
        <div class="opp-info">
          <div class="opp-name">${escapeHtml(localizedFighter(hero?.archId ?? hero?.name ?? player.name))}</div>
          <div class="opp-sub">${botTag}${skStr}</div>
        </div>
        <div class="opp-metrics">
          <div class="hud-stat-chip" title="${escapeHtml(t('ui.handCount'))}">
            <img src="/assets/unmatched/verified-hud/global/icon_Hand.png" alt="${escapeHtml(t('ui.hand'))}" />
            <span>${player.handCount}</span>
          </div>
          <div class="hud-stat-chip" data-inspect="${player.id}" title="${escapeHtml(t('ui.deckCount', { count: player.discardCount }))}">
            <img src="/assets/unmatched/verified-hud/global/icon_DrawDeck.png" alt="${escapeHtml(t('ui.deck'))}" />
            <span>${player.deckCount}</span>
          </div>
          <div class="hud-heart-badge" title="${escapeHtml(t('ui.heroHealth'))}">
            <img src="/assets/unmatched/ui-sprites/playerHUD_Health_Black.png" alt="HP" />
            <span>${hero?.health ?? 0}</span>
          </div>
        </div>
      </div>
    </div>
  `);
  const container = els.opponentHud.firstElementChild;
  mountHudDetails(container, player, snap, assets);
  container.append(actionTracker(player, snap, assets));
  hudMaterials.update(container, player, hero);
  els.opponentHud.querySelector('[data-inspect]')?.addEventListener('click', () => openAdvancedInfo(player.id, 'deck'));
}

function renderSelfCornerHud(player, snap) {
  const assets = resolveHeroAssets(player.deckId);
  els.selfHud.classList.toggle('source-hud-root', assets.hasNative);
  const hero = player.fighters.find(f => f.isHero) ?? player.fighters[0];
  const isTurn = snap.currentPlayerId === player.id;
  const emblems = heroStatusEmblems(hero?.status, hero?.archId, player.discard?.at?.(-1)?.tags ?? [], currentLocale);
  const emHtml = emblems.map(e => `<img style="width:18px;height:18px;object-fit:contain" src="${e.src}" title="${escapeHtml(e.tip)}" alt="" />`).join('');

  els.selfHud.innerHTML = resolveUnmatchedImages(`
    <div data-prefab="view_LocalPlayer" class="self-hud-container${assets.hasNative ? ' source-player-hud' : ''}">
      ${assets.hasNative ? resolveUnmatchedImages(`<img class="self-source-texture" src="/assets/unmatched/verified-hud/global/playerHUD_Backer_Texture.png" alt="" />
      <img class="self-source-backer" src="${assets.hudBacker}" alt="" />
      <img class="self-source-backer-phone" src="/assets/unmatched/ui-sprites/playerHUD_Backer_Phone_${assets.key}.png" alt="" />`) : ''}
      <img class="self-splash self-portrait" src="${assets.hudPortrait ?? assets.heroSplash}" alt="" />
      ${assets.hasNative ? `<img class="self-splash self-portrait-phone" src="${assets.hudPhonePortrait}" alt="" />` : ''}
      ${assets.hasNative ? resolveUnmatchedImages(`<div class="self-source-move" title="${escapeHtml(t('ui.moveValue'))}"><img src="/assets/unmatched/verified-hud/global/icon_Move.png" alt="${escapeHtml(t('ui.moveValue'))}" /><span>${hero?.move ?? 0}</span></div>`) : ''}
      <div class="self-name-bar${isTurn ? ' active-turn' : ''}" ${assets.hasNative ? '' : `style="background-image:url('${assets.hudBar}')"`}>
        <div class="self-name-text">${escapeHtml(localizedFighter(hero?.archId ?? hero?.name ?? player.name))} ${emHtml}</div>
        <div class="self-stats-row">
          <div class="hud-stat-chip" title="${escapeHtml(t('ui.handCount'))}">
            <img src="/assets/unmatched/verified-hud/global/icon_Hand.png" alt="${escapeHtml(t('ui.hand'))}" />
            <span>${player.handCount}</span>
          </div>
          <div class="hud-stat-chip" data-inspect="${player.id}" title="${escapeHtml(t('ui.deckCount', { count: player.discardCount }))}">
            <img src="/assets/unmatched/verified-hud/global/icon_DrawDeck.png" alt="${escapeHtml(t('ui.deck'))}" />
            <span>${player.deckCount}</span>
          </div>
        </div>
      </div>
      <div class="self-heart" title="${escapeHtml(t('ui.health', { current: hero?.health ?? 0, max: hero?.maxHealth ?? 0 }))}${hero?.status?.rage ? ` · ${escapeHtml(t('ui.rage', { count: hero.status.rage }))}` : ''}">
        <img src="${assets.hasNative ? resolveUnmatchedImages('/assets/unmatched/verified-hud/global/playerHUD_Health_White.png') : resolveUnmatchedImages('/assets/unmatched/ui-sprites/playerHUD_Health_Black.png')}" alt="HP" />
        <span>${hero?.health ?? 0}</span>
      </div>

    </div>
  `);
  const container = els.selfHud.firstElementChild;
  mountHudDetails(container, player, snap, assets);
  container.append(actionTracker(player, snap, assets));
  hudMaterials.update(container, player, hero);
  els.selfHud.querySelector('[data-inspect]')?.addEventListener('click', () => openAdvancedInfo(player.id, 'deck'));
  els.undoBtn.classList.toggle('hidden', !uiState.selectedAttackOption && !uiState.selectedDefenseCardId);
  els.undoBtn.title = t('button.cancelCard');
  els.undoBtn.setAttribute('aria-label', els.undoBtn.title);
  els.undoBtn.onclick = () => { uiState.selectedAttackOption = null; uiState.selectedAttackerId = null; uiState.selectedDefenseCardId = null; render(); };
}

function renderTeamHud(snap, bottomPlayer, primaryOpponent) {
  const others = (snap.players ?? []).filter(player => player && player.id !== bottomPlayer?.id && player.id !== primaryOpponent?.id);
  els.teamHud.classList.toggle('hidden', others.length === 0);
  if (!others.length) {
    els.teamHud.replaceChildren();
    return;
  }
  const ownTeam = bottomPlayer?.team == null ? null : String(bottomPlayer.team);
  els.teamHud.replaceChildren(...others.map(player => {
    const assets = resolveHeroAssets(player.deckId);
    const hero = player.fighters.find(fighter => fighter.isHero) ?? player.fighters[0];
    const ally = ownTeam != null && player.team != null && String(player.team) === ownTeam;
    return createTeamPlayerHud(player, snap, {
      assets, ally,
      name: localizedFighter(hero?.archId ?? hero?.name ?? player.name),
      relationship: currentLocale === 'zh-CN' ? (ally ? '队友' : '对手') : (ally ? 'Ally' : 'Opponent'),
      escapeHtml, mountDetails: mountHudDetails, tracker: actionTracker,
      applyMaterials: hudMaterials.update,
    });
  }));
}

// 同一张战斗牌反复随快照重绘时，延续首次入场的动画进度。
const combatRevealStarted = new Map();
let combatIntro = null;
function combatCardElement(card, key, options = {}) {
  const node = cardElement(card, { ...options, sourceFace: !options.faceDownDeckId, extraClass: 'combat-wing-card' });
  const now = performance.now();
  if (!combatRevealStarted.has(key)) combatRevealStarted.set(key, now);
  const inner = node.querySelector('.u-card-inner, .source-hand-card');
  if (inner) inner.style.animationDelay = `${-Math.min(333, now - combatRevealStarted.get(key))}ms`;
  if (options.flipFromDeckId && combatRevealStarted.has(options.backKey)) {
    inner.classList.add('combat-flip-front');
    const back = image(resolveHeroAssets(options.flipFromDeckId).cardBack, 'combat-flip-back');
    const delay = `${-Math.min(600, now - combatRevealStarted.get(key))}ms`;
    inner.style.animationDelay = delay;
    back.style.animationDelay = delay;
    node.append(back);
  }
  return node;
}

function renderCombatClash(snap) {
  const c = snap.combat;
  sourceHandPosition.combat = Boolean(c) && !loadSettings(localStorage).noCombatCamera;
  syncSourceHandPosition();
  const banner = els.combatResultsBanner;
  const topMessages = root.querySelector('.top-messages');
  topMessages.querySelector(':scope > .combat-timing-bar')?.remove();
  topMessages.querySelector(':scope > .combat-winner')?.remove();
  banner.classList.toggle('hidden', !c?.combatTiming);
  if (!c) {
    combatIntro?.stop();
    combatIntro = null;
    if (!presentationQueue.hasCombatOrDefeat()) combatRevealStarted.clear();
    els.combatClash.classList.add('hidden');
    els.combatClash.innerHTML = '';
    banner.replaceChildren();
    return;
  }
  els.combatClash.classList.remove('hidden');
  els.combatClash.innerHTML = '';
  els.combatClash.dataset.timing = c.combatTiming ?? '';

  const timingBar = document.createElement('nav');
  timingBar.className = 'combat-timing-bar';
  timingBar.setAttribute('aria-label', currentLocale.startsWith('zh') ? '战斗时序' : 'Combat timing');
  const timings = currentLocale.startsWith('zh')
    ? [['immediately', '立即'], ['during', '战斗中'], ['clash', '⚔'], ['after', '战斗后'], ['resolved', '☨']]
    : [['immediately', 'Immediately'], ['during', 'During'], ['clash', '⚔'], ['after', 'After'], ['resolved', '☨']];
  for (const [key, label] of timings) {
    const item = document.createElement('span');
    item.className = 'combat-timing-item';
    item.textContent = label;
    if (c.combatTiming === key) item.classList.add('active');
    timingBar.append(item);
  }
  if (c.combatRole === 'attacker' || c.combatRole === 'defender') {
    const role = document.createElement('span');
    role.className = 'combat-timing-role';
    role.textContent = combatEffectOrder(c).find(effect => effect.role === c.combatRole && effect.timing === c.combatTiming)?.letter ?? '';
    timingBar.append(role);
  }
  if (c.combatTiming) topMessages.append(timingBar);

  const defenseRevealed = c.defenseRevealed && snap.pendingSelection?.type !== 'ChooseDefense';
  const viewerId = isOnlineMode() ? onlineViewerId : (matchHasBot ? 'p1' : (handedTo ?? snap.pendingSelection?.playerId ?? snap.currentPlayerId));
  const selectedDefense = snap.pendingSelection?.type === 'ChooseDefense'
    ? snap.players.find(player => player.id === viewerId)?.hand.find(card => card.id === uiState.selectedDefenseCardId) : null;
  const faces = combatCardFaces({ ...c, defenseRevealed }, viewerId, selectedDefense);
  const atkVal = faces.attack ? (c.attackValue ?? (c.ignoreAttackCard ? 0 : (faces.attack.effectiveValue ?? faces.attack.value ?? 0))) : '?';
  const defVal = defenseRevealed ? (c.defenseValue ?? (c.ignoreDefenseCard ? 0 : (faces.defense?.effectiveValue ?? faces.defense?.value ?? 0))) : '?';
  const attackerOwner = snap.players.find(player => player.fighters.some(fighter => fighter.id === c.attackerId));
  const attackerIsLocal = String(attackerOwner?.id).toLowerCase() === String(viewerId).toLowerCase();

  const strength = (role, fighterId, value) => {
    const side = document.createElement('div');
    side.className = 'combat-strength ' + role.toLowerCase();
    const fighter = snap.players.flatMap(player => player.fighters).find(item => item.id === fighterId);
    side.append(image(extracted('hud', 'frm_combat_' + role + '_Number'), 'combat-strength-backer'));
    if (fighter) side.append(image(avatarUrlForFighter(fighter.archId, fighter.id), 'combat-strength-portrait', localizedFighter(fighter.archId)));
    const number = document.createElement('span');
    number.textContent = value;
    side.append(number);
    return side;
  };
  banner.replaceChildren(image(extracted('hud', 'frm_combat_Attacker_Number_Shadow'), 'combat-strength-shadow'),
    image(extracted('stinger', 'frm_Stinger_Stroke03'), 'combat-result-stroke'),
    strength('Attacker', c.attackerId, atkVal), image(extracted('game_config', 'icon_VS'), 'combat-versus', 'VS'),
    strength('Defender', c.defenderId, defVal));
  if (c.combatTiming === 'resolved' && c.winnerId) {
    const winner = document.createElement('div');
    winner.className = 'combat-winner';
    winner.textContent = t('ui.combatWinner', { fighter: fighterLabel(snap, c.winnerId) });
    topMessages.append(winner);
  }

  const roleLabel = (role, fighterId) => {
    const fighter = snap.players.flatMap(player => player.fighters).find(item => item.id === fighterId);
    const label = document.createElement('div');
    label.className = `combat-role-label ${role}`;
    const backer = createAssetImageElement(`unmatched/extracted-ui/hud/frm_combat_${role === 'attacker' ? 'Attacker' : 'Defender'}`);
    backer.className = 'combat-role-backer';
    backer.alt = '';
    const name = document.createElement('span');
    name.className = 'combat-role-fighter';
    name.textContent = fighter ? localizedFighter(fighter.archId) : '';
    const title = document.createElement('span');
    title.className = 'combat-role-title';
    title.textContent = currentLocale.startsWith('zh') ? (role === 'attacker' ? '攻击者' : '防御方') : role.toUpperCase();
    label.append(backer, name, title);
    return label;
  };

  const leftWing = document.createElement('div');
  leftWing.className = `combat-side-wing ${attackerIsLocal ? 'left' : 'right'}`;
  leftWing.dataset.prefab = attackerIsLocal ? 'LocalCardArea' : 'OpponentCardArea';
  const attackSlot = document.createElement('div');
  attackSlot.className = 'combat-card-slot';
  leftWing.append(attackSlot);
  if (faces.attack) attackSlot.appendChild(combatCardElement({ ...faces.attack, effectiveValue: c.attackValue ?? faces.attack.effectiveValue }, `attack:${c.combatId}:face`, { flipFromDeckId: attackerOwner?.deckId, backKey: `attack:${c.combatId}:back` }));
  else if (attackerOwner) attackSlot.appendChild(combatCardElement({ id: 'hidden-attack' }, `attack:${c.combatId}:back`, { faceDownDeckId: attackerOwner.deckId }));
  leftWing.append(roleLabel('attacker', c.attackerId));
  if (c.attackCard?.cancelled) leftWing.innerHTML += `<div class="combat-flag">${escapeHtml(t('ui.effectsCanceled'))}</div>`;
  if (c.ignoreAttackCard) leftWing.innerHTML += `<div class="combat-flag">${escapeHtml(t('ui.valueIgnored'))}</div>`;

  const rightWing = document.createElement('div');
  rightWing.className = `combat-side-wing ${attackerIsLocal ? 'right' : 'left'}`;
  rightWing.dataset.prefab = attackerIsLocal ? 'OpponentCardArea' : 'LocalCardArea';
  const defenseSlot = document.createElement('div');
  defenseSlot.className = 'combat-card-slot combat-defender-slot';
  defenseSlot.dataset.prefab = 'frm_defenderBox';
  rightWing.append(defenseSlot);
  if (faces.defense || faces.defenseBack) {
    const defPlayer = snap.players.find(p => p.fighters.some(f => f.id === c.defenderId));
    if (faces.defenseBack && defPlayer) {
      defenseSlot.appendChild(combatCardElement({ id: 'hidden-defense' }, `defense:${c.combatId}:back`, { faceDownDeckId: defPlayer.deckId }));
    } else {
      defenseSlot.appendChild(combatCardElement({ ...faces.defense, effectiveValue: c.defenseValue ?? faces.defense.effectiveValue }, `defense:${c.combatId}:${faces.defense.id}:face`, { flipFromDeckId: defPlayer?.deckId, backKey: `defense:${c.combatId}:back` }));
    }
  } else {
    const emptySlot = document.createElement('div');
    emptySlot.className = 'combat-empty-shield';
    emptySlot.setAttribute('aria-label', defenseRevealed ? t('ui.noDefenseCard') : t('ui.waitingForDefense'));
    const shield = createAssetImageElement('unmatched/ui-sprites/frm_defenderBoxShield');
    shield.className = 'defender-shield';
    shield.alt = '';
    shield.dataset.prefab = 'Shield';
    emptySlot.append(shield);
    defenseSlot.append(emptySlot);
  }
  rightWing.append(roleLabel('defender', c.defenderId));
  if (c.defenseCard?.cancelled) rightWing.innerHTML += `<div class="combat-flag">${escapeHtml(t('ui.effectsCanceled'))}</div>`;
  if (c.ignoreDefenseCard) rightWing.innerHTML += `<div class="combat-flag">${escapeHtml(t('ui.valueIgnored'))}</div>`;

  els.combatClash.appendChild(leftWing);
  els.combatClash.appendChild(rightWing);
  for (const effect of combatEffectOrder(c)) {
    const wing = effect.role === 'attacker' ? leftWing : rightWing;
    const line = wing.querySelector(`[data-combat-effect="${effect.timing}"]`);
    if (!line) continue;
    line.dataset.order = effect.letter;
    line.classList.toggle('active', c.combatTiming === effect.timing && c.combatRole === effect.role);
  }
  if (!combatIntro) combatIntro = createCombatIntro(root, els.combatClash, attackerIsLocal, queueTutorialEffectLayout);
  combatIntro.apply();
  combatIntro.start();
}

function renderDrawer(snap) {
  renderActionLogDrawer({
    els, snap, match, locale: currentLocale, t, escapeHtml, cardTitle, playerName, localizedFighter, displayCardName, cardTextIndex, visibleCards,
  });
}

let lastStingerTurnKey = null;
let lastStingerLog = 0;
let hasStingerSnapshot = false;
let lastCombatStinger = '';
const phonePlaymat = matchMedia('(max-width: 680px), (max-height: 540px)');

function resetEventStingers() {
  lastStingerLog = 0;
  hasStingerSnapshot = false;
  lastCombatStinger = '';
  root.querySelector('#' + 'event-stingers').replaceChildren();
}

function renderEventStingers(snap) {
  const host = root.querySelector('#' + 'event-stingers');
  const combat = snap.combat;
  const fighters = snap.players.flatMap(player => player.fighters);
  const getFighter = id => fighters.find(fighter => fighter.id === id);
  const avatarFor = fighter => image(avatarUrlForFighter(fighter.archId, fighter.id), 'event-stinger-avatar');
  const append = (name, content, delay = 0) => {
    const element = document.createElement('div');
    element.className = 'event-stinger';
    element.dataset.prefab = name;
    element.append(...content);
    const duration = 1500 / playbackSpeed();
    element.style.animationDuration = duration + 'ms';
    element.style.animationDelay = delay + 'ms';
    host.append(element);
    setTimeout(() => element.remove(), delay + duration);
  };
  if (combat) {
    const key = combat.combatId ?? [snap.turnNumber, combat.attackerId, combat.defenderId].join(':');
    if (key !== lastCombatStinger) {
      lastCombatStinger = key;
      const portraits = [getFighter(combat.attackerId), getFighter(combat.defenderId)].filter(Boolean);
      const title = document.createElement('strong');
      title.textContent = t('ui.combatStart');
      const composition = portraits.map(fighter => {
        const player = snap.players.find(item => item.fighters.includes(fighter));
        const theme = resolveHeroAssets(player?.deckId);
        const portrait = document.createElement('div');
        portrait.className = 'combat-start-portrait';
        if (theme.hasNative) portrait.append(image(resolveUnmatchedImages('/assets/unmatched/stinger-colors/' + theme.key + '.png'), 'combat-start-color'));
        portrait.append(avatarFor(fighter));
        return portrait;
      });
      append('Stinger_CombatStart' + (phonePlaymat.matches ? '-Phone' : ''), [...composition, title]);
    }
  } else lastCombatStinger = '';

  const logs = snap.logs ?? [];
  const recent = logs.filter(entry => entry.seq > lastStingerLog);
  lastStingerLog = Math.max(lastStingerLog, logs.at(-1)?.seq ?? 0);
  if (!hasStingerSnapshot) {
    hasStingerSnapshot = true;
    return;
  }
  const kinds = {
    'log.combat.attack': 'PlayCard_Center', 'log.combat.defend': 'RevealCard',
    'log.scheme.play': 'PlayCard', 'log.attack.boost': 'PlayCard_CenterBoost',
    'log.maneuver.boost': 'PlayCard_Boost', 'log.draw': 'LocalToHand',
    'log.return_to_hand': 'LocalToHand', 'log.discard': 'Opponent_Discard',
    'log.peek': 'RevealCard', 'log.cancel': 'CombatText_General',
    'log.combat.ignore': 'CombatText_General', 'log.damage': 'CombatText_Damage',
    'log.combat.replace_attack': 'PlayCard_EffectOnly', 'log.attack.boost.stage': 'PlayCard_Boost',
    'log.recover': 'CombatText_Heal', 'log.stance': 'StatusText',
    'log.state.toggle': 'StatusText', 'log.become': 'StatusText',
  };
  let delay = 0;
  for (const entry of recent) {
    if (combat && (entry.key === 'log.combat.attack' || entry.key === 'log.combat.defend')) continue;
    let kind = kinds[entry.key];
    if (!kind) continue;
    if (kind === 'CombatText_Damage' && entry.amount >= 4) kind = 'CombatText_Damage_big';
    if (kind === 'Opponent_Discard' && entry.cardIds?.length > 1) kind = 'Discard_Multiple';
    const player = snap.players.find(item => item.id === (entry.playerId ?? entry.attackingPlayerId));
    const fighter = getFighter(entry.fighterId ?? entry.attackerId ?? entry.casterId ?? entry.defenderId) ??
      player?.fighters.find(item => item.isHero);
    const canSee = entry.key !== 'log.peek' && entry.key !== 'log.draw' &&
      (entry.key !== 'log.combat.defend' || Boolean(combat?.defenseRevealed) || !combat);
    const card = canSee && (entry.cardId ?? entry.boostCardId ?? entry.cardIds?.[0]);
    const title = document.createElement('strong');
    const label = t(entry.key);
    const name = card ? displayCardName(card) : '';
    title.textContent = [label, name || (entry.amount != null ? String(entry.amount) : '')].filter(Boolean).join(' · ');
    const content = fighter ? [avatarFor(fighter), title] : [title];
    const cardInfo = card && selectionCard(card, player);
    if (cardInfo && /^(PlayCard|RevealCard|Opponent_Discard|Discard_Multiple|LocalToHand)/.test(kind)) {
      content.push(image(resolveUnmatchedImages('/assets/unmatched/cards/' + (cardInfo.cardId ?? cardInfo.id) + '.png'), 'event-stinger-card'));
    }
    append('Stinger_' + kind, content, delay);
    delay += 390 / playbackSpeed();
  }
}

function maybeFlashTurnStinger(snap, bottomPlayer, pending) {
  if (!pending || pending.type !== 'ChooseAction' || pending.playerId !== bottomPlayer.id || pending.actionsRemaining !== 2 || snap.gameOver) return;
  const key = `${snap.turnNumber}:${pending.playerId}`;
  if (lastStingerTurnKey === key) return;
  lastStingerTurnKey = key;
  const assets = resolveHeroAssets(bottomPlayer.deckId);
  const avatar = assets.hasNative ? resolveUnmatchedImages(`/assets/unmatched/stinger-avatars/avatar_Large_${assets.key}.png`) : assets.heroSplash;
  const color = assets.hasNative ? resolveUnmatchedImages(`/assets/unmatched/stinger-colors/${assets.key}.png`) : assets.hudBar;
  els.turnStinger.innerHTML = `
    <div class="stinger-root" data-prefab="Stinger_YourTurn${phonePlaymat.matches ? '-Phone' : ''}">
      <div class="stinger-glow"></div>
      <div class="stinger-shadow"></div>
      <div class="stinger-darker"></div>
      <div class="stinger-mask">
        <img class="stinger-avatar" src="${avatar}" alt="" />
        <img class="stinger-player-color" src="${color}" alt="" />
        <div class="stinger-title">${escapeHtml(t('ui.yourTurn'))}</div>
      </div>
    </div>
  `;
  els.turnStinger.classList.remove('hidden');
  const stingerRoot = els.turnStinger.querySelector('.stinger-root');
  const title = els.turnStinger.querySelector('.stinger-title');
  const { duration, fps, alpha, rootX, rootY, titleX } = stingerFrames;
  const frames = alpha.map((opacity, i) => ({
    offset: Math.min(i / fps / duration, 1), opacity,
    transform: `translate(${rootX[i] - 100}px, ${-rootY[i]}px)`,
  }));
  stingerRoot.animate(frames, { duration: duration * 1000 / playbackSpeed(), fill: 'forwards' });
  title.animate(titleX.map((x, i) => ({ offset: Math.min(i / fps / duration, 1), transform: `translate(${x}px, 0)` })),
    { duration: duration * 1000 / playbackSpeed(), fill: 'forwards' });
  clearTimeout(els.turnStinger._timer);
  els.turnStinger._timer = setTimeout(() => els.turnStinger.classList.add('hidden'), duration * 1000 / playbackSpeed());
}

function setPrimaryHex(label, { visible = true, disabled = false, onClick = null, endTurn = false } = {}) {
  const active = endTurn ? els.endTurnBtn : els.primaryHexBtn;
  for (const button of [els.primaryHexBtn, els.endTurnBtn]) {
    button.classList.toggle('hidden', !visible || button !== active);
    button.disabled = disabled;
    button.onclick = null;
  }
  if (!visible) return;
  active.title = label;
  active.querySelector('.advance-label').textContent = label;
  active.onclick = onClick;
}

function promptPlayerPrefix(pending) {
  return !matchHasBot && pending.playerId === 'P2'
    ? t('ui.playerPrefix', { player: playerName(pending.playerId) }) + ' ' : '';
}

function setBoardLabel(node, label) {
  const refresh = () => { node.textContent = label(); };
  boardLabelUpdates.push(refresh);
  refresh();
}

function requireHandoff(snap) {
  if (!allowHandoff || !snap.pendingSelection || snap.gameOver) return false;
  const player = snap.players.find(item => item.id === snap.pendingSelection.playerId);
  if (!player || handedTo === player.id) return false;
  if (handoff.dataset.player === player.id && handoff.open) return true;
  hideCardZoom();
  handedTo = null;
  els.cardZoom.replaceChildren();
  els.selectedCardPreview.replaceChildren();
  els.selectedCardPreview.classList.add('hidden');
  els.handList.replaceChildren();
  renderedHandKey = null;
  els.combatClash.replaceChildren();
  els.combatResultsBanner.replaceChildren();
  els.logBox.replaceChildren();
  els.actionControls.replaceChildren();
  els.sideDrawer.classList.add('hidden');
  root.querySelector('#' + 'advanced-info')?.remove();
  root.querySelector('#' + 'event-stingers').replaceChildren();
  displayedSnapshot = null;
  handoff.dataset.prefab = 'prompt_PassToPlayerCurtain';
  handoff.dataset.player = player.id;
  const portrait = document.createElement('div');
  portrait.className = 'handoff-portrait';
  const theme = resolveHeroAssets(player.deckId);
  portrait.append(image(theme.largeAvatar ?? theme.heroSplash, 'handoff-avatar'));
  const title = document.createElement('h2');
  title.textContent = t('ui.passToPlayer', { player: playerName(player.id) });
  handoff.setAttribute('aria-label', title.textContent);
  handoff.replaceChildren(portrait, title, prefabButton(t('button.confirm'), 'Default', () => {
    handedTo = player.id;
    handoff.close();
    render();
  }));
  handoff.oncancel = event => event.preventDefault();
  if (!handoff.open) handoff.showModal();
  return true;
}

function openAdvancedInfo(playerId, tab = 'hero') {
  if (handoff.open || (!match && !isOnlineMode())) return;
  const viewer = onlineViewerId ?? (matchHasBot ? 'p1' : handedTo);
  renderAdvancedInfo({ root, snap: onlineSnapshot ?? getMatchSnapshot(match, viewer), viewer, playerId, tab,
    locale: currentLocale, t, localizedFighter, cardElement, gameData, onOpen: openAdvancedInfo, escapeHtml });
}

function renderTutorialGuide() {
  const pending = onlineSnapshot?.pendingSelection;
  const state = onlineSnapshot?.tutorial;
  const key = pending?.type === 'TutorialMessage' ? pending.key : state && !state.summaryClosed
    ? [...(state.history ?? [])].reverse().find(step => step.type === 'say')?.key : null;
  mountTutorial(root.querySelector('.playmat-root'), {
    key, pending, state, t, formatText: replaceSpritesToHtml,
    onContinue: () => { dispatchChoice({ tutorialNext: true }); callbacks.tutorialNext?.(Boolean(pending?.complete)); },
  });
}

function render(snapshot = null, { preserveBoard = false } = {}) {
  // 手牌检视由手牌模型的变化关闭；棋盘/对手入场更新不能重启抬升。
  if (!preserveBoard && activeCardZoom && !els.handList.contains(activeCardZoom.owner)) hideCardZoom();
  let snap = snapshot ?? (isOnlineMode() ? onlineSnapshot : getMatchSnapshot(match));
  if (!snap) return;
  // 回放期间权威快照可能已经进入下一次选择；等表现完成再开放该选择。
  const replayingCombat = isOnlineMode() && presentationQueue.hasCombatOrDefeat();
  if (replayingCombat) snap = { ...projectCombatPresentation(snap, presentedCombatEvent), pendingSelection: null, gameOver: false };
  visibleCards = new Map();
  for (const player of snap.players) for (const card of [...player.hand, ...player.discard, ...player.knownHand]) visibleCards.set(card.id, card);
  for (const card of [...(snap.lastPeek?.cards ?? []), snap.combat?.attackCard, snap.combat?.defenseCard]) if (card?.id) visibleCards.set(card.id, card);
  if (!preserveBoard && allowHandoff && lastViewer && lastViewer !== onlineViewerId && requireHandoff(snap)) return;
  if (handoff.open) return;
  lastViewer = onlineViewerId;
  if (allowHandoff) handoffMemory.viewer = lastViewer;
  const passAndPlay = false;
  if (passAndPlay) {
    snap = {
      ...snap,
      players: snap.players.map(player => player.id === handedTo ? player : { ...player, hand: [], knownHand: [] }),
      lastPeek: snap.lastPeek?.viewerPlayerId === handedTo ? snap.lastPeek : null,
      pendingSelection: snap.pendingSelection?.playerId === handedTo ? snap.pendingSelection : null,
    };
  }
  displayedSnapshot = snap;
  renderTutorialGuide();
  const pending = snap.pendingSelection;
  if (pending?.type !== 'ChooseDefense' || !pending.options.some(option => option.cardId === uiState.selectedDefenseCardId)) uiState.selectedDefenseCardId = null;

  els.statusBanner.classList.add('hidden');
  const winners = listText((snap.winnerPlayerIds ?? []).map(playerName));

  const bottomPlayerId = isOnlineMode() ? onlineViewerId : (matchHasBot ? 'p1' : (handedTo ?? pending?.playerId ?? snap.currentPlayerId));
  const bottomPlayer = snap.players.find(p => p.id === bottomPlayerId) ?? snap.players[0];
  const ownTeam = bottomPlayer?.team == null ? null : String(bottomPlayer.team);
  const topPlayer = snap.players.find(p => p.id !== bottomPlayer?.id && (ownTeam == null || p.team == null || String(p.team) !== ownTeam))
    ?? snap.players.find(p => p.id !== bottomPlayer?.id) ?? snap.players[1];

  // TutorialSetupStates places Alice, then Jabberwock, then reveals the opposing team.
  const openingKey = snap.tutorial && !snap.tutorial.summaryClosed && pending?.type === 'TutorialMessage' ? pending.key : null;
  els.opponentHud.classList.toggle('hidden', openingKey === 'tutorial.setup2' || openingKey === 'tutorial.setup3');
  renderOpponentCornerHud(topPlayer, snap);
  renderTeamHud(snap, bottomPlayer, topPlayer);
  renderSelfCornerHud(bottomPlayer, snap);
  if (preserveBoard) boardLabelUpdates.forEach(refresh => refresh());
  else renderBoard(snap, bottomPlayer.id, openingKey);
  // 战斗翼和时机条由队列逐事件更新，不能被领先的权威快照覆盖。
  if (!replayingCombat) renderCombatClash(snap);
  if (snap.combat || replayingCombat) {
    clearTimeout(els.turnStinger._timer);
    els.turnStinger.classList.add('hidden');
  } else maybeFlashTurnStinger(snap, bottomPlayer, pending);

  els.actionControls.innerHTML = '';
  els.actionTitle.textContent = '';
  els.actionSub.classList.add('hidden');
  els.actionSub.textContent = '';
  const chooseAttack = pending?.type === 'ChooseAction' && uiState.selectedAttackOption;
  const canManeuver = pending?.type === 'ChooseAction' && !chooseAttack &&
    pending.options.some(option => option.kind === 'maneuver');
  const hasPeek = snap.lastPeek?.cards?.length > 0;
  els.promptBanner.classList.toggle('hidden', !hasPeek && !isOnlineMode() &&
    (snap.gameOver || !pending || pending.type === 'ChooseAction' && !chooseAttack));
  if (isOnlineMode() && !hasPeek && (snap.gameOver || (pending && (pending.type !== 'ChooseAction' || chooseAttack)))) {
    els.promptBanner.classList.remove('hidden');
  } else if (isOnlineMode() && !hasPeek && !pending && !snap.gameOver) {
    els.promptBanner.classList.remove('hidden');
  }
  els.maneuverDeck.classList.toggle('hidden', !canManeuver);
  els.maneuverDeck.disabled = !canManeuver;
  const showPile = canManeuver || (snap.tutorial && !snap.tutorial.summaryClosed);
  els.maneuverDeck.parentElement.classList.toggle('hidden', !showPile);
  if (showPile) {
    els.maneuverCardBack.src = resolveHeroAssets(bottomPlayer.deckId).cardBack;
  }
  if (canManeuver) {
    els.maneuverDeck.title = t('button.maneuver');
    els.maneuverDeck.setAttribute('aria-label', els.maneuverDeck.title);
    els.maneuverDeck.onclick = () => dispatchChoice({ kind: 'maneuver' });
  }
  setPrimaryHex('', { visible: false });
  const passDefense = root.querySelector('#' + 'pass-defense-btn');
  passDefense.classList.add('hidden');
  els.primaryHexBtn.querySelector('img').src = sprite('btn_Advance_Check');

  if (snap.gameOver) {
    els.actionTitle.textContent = t(winners ? 'ui.gameOverTitle' : 'ui.drawnMatch', { winners });
    if (!snapshot || isOnlineMode()) {
      if (!resultShown && !deferGameResults && !(snap.tutorial && !snap.tutorial.summaryClosed)) {
        resultShown = true;
        const winId = (snap.winnerPlayerIds ?? [])[0] ?? snap.players[0]?.id;
        const winPl = snap.players.find(pl => pl.id === winId) ?? snap.players[0];
        const winnerIds = new Set(snap.winnerPlayerIds ?? []);
        const winnerTeam = winPl?.team == null ? null : String(winPl.team);
        const losingPlayers = snap.players.filter(pl => !winnerIds.has(pl.id) && (winnerTeam == null || pl.team == null || String(pl.team) !== winnerTeam));
        const losePl = losingPlayers[0] ?? snap.players.find(pl => pl.id !== winPl?.id) ?? snap.players[1];
        const winHero = (winPl?.fighters ?? []).find(f => f.isHero) ?? winPl?.fighters?.[0];
        const winningEntries = (snap.winnerPlayerIds ?? []).map(id => snap.players.find(pl => pl.id === id)).filter(Boolean).map(pl => ({
          deckId: pl.deckId,
          playerLabel: playerName(pl.id),
          heroLabel: localizedFighter(heroKeyForDeck(pl.deckId)),
          hp: (pl.fighters ?? []).find(f => f.isHero)?.health ?? pl.fighters?.[0]?.health ?? 0,
        }));
        const losingEntries = snap.players.filter(pl => !winnerIds.has(pl.id)).map(pl => ({
          deckId: pl.deckId,
          playerLabel: playerName(pl.id),
          heroLabel: localizedFighter(heroKeyForDeck(pl.deckId)),
          hp: (pl.fighters ?? []).find(f => f.isHero)?.health ?? pl.fighters?.[0]?.health ?? 0,
        }));
        frontEnd.showGameResults({
            matchId: resultMatchId,
            mode: resultMultiplayer ? 'online' : 'local',
            challenge: resultChallenge,
            spectator: resultSpectator,
            stats: snap.stats?.[onlineViewerId ?? 'P1'] ?? {},
            localPlayerWon: winnerIds.has(onlineViewerId ?? 'p1'),
            boardId: snap.boardId,
            tutorialCompleted: Boolean(snap.tutorial?.completed),
            winnerHp: winHero?.health ?? 0,
            winnerEntries: winningEntries.length > 1 ? winningEntries : undefined,
            loserEntries: losingEntries.length > 1 ? losingEntries : undefined,
            winner: {
              deckId: winPl?.deckId,
              playerLabel: playerName(winPl?.id),
              heroLabel: localizedFighter(heroKeyForDeck(winPl?.deckId)),
            },
            loser: {
              deckId: losePl?.deckId,
              playerLabel: playerName(losePl?.id),
              heroLabel: localizedFighter(heroKeyForDeck(losePl?.deckId)),
            },
        });
      }
    }
  } else if (!pending) {
    els.actionTitle.textContent = isOnlineMode() ? t('ui.waitOpponent') : t('ui.resolving');
  } else if (pending.type === 'PlaceSidekick') {
    els.actionTitle.textContent = t('ui.placeSidekick', { player: playerName(pending.playerId) });
  } else if (pending.type === 'ChooseAction') {
    const playerPrefix = !matchHasBot
      ? t('ui.playerPrefix', { player: playerName(pending.playerId) }) + ' ' : '';
    els.actionTitle.textContent = t('ui.turnActions', { playerPrefix, count: pending.actionsRemaining });
    if (uiState.selectedAttackOption) {
      const atkCard = bottomPlayer.hand.find(c => c.id === uiState.selectedAttackOption.cardId);
      els.actionSub.classList.remove('hidden');
      const cardName = atkCard ? cardTitle(atkCard) : displayCardName(uiState.selectedAttackOption.cardName);
      els.actionSub.textContent = uiState.selectedAttackerId
        ? t('ui.selectedAttackTarget', { card: cardName })
        : t('ui.selectedAttackFighter', { card: cardName });
      const attackerIds = [...new Set(uiState.selectedAttackOption.targets.flatMap(t => t.attackerIds))];
      if (attackerIds.length > 1) for (const aid of attackerIds) {
        const btn = document.createElement('button');
        btn.className = `ctx-btn${uiState.selectedAttackerId === aid ? ' primary' : ''}`;
        btn.textContent = t('ui.attacker', { fighter: fighterLabel(snap, aid) });
        btn.onclick = () => { uiState.selectedAttackerId = aid; render(); };
        els.actionControls.appendChild(btn);
      }
      for (const t of uiState.selectedAttackOption.targets) {
        if (uiState.selectedAttackerId && t.attackerIds.includes(uiState.selectedAttackerId)) {
          const btn = document.createElement('button');
          btn.className = 'ctx-btn primary';
          btn.innerHTML = resolveUnmatchedImages(`<img src="/assets/unmatched/ui-sprites/playerHUD_Tracker_Icon_Combat.png" alt=""> ${escapeHtml(uiText('ui.attackTarget', currentLocale, { fighter: fighterLabel(snap, t.defenderId) }))}`);
          btn.onclick = () => {
            dispatchChoice({ kind: 'attack', cardId: uiState.selectedAttackOption.cardId, attackerId: uiState.selectedAttackerId, defenderId: t.defenderId });
          };
          els.actionControls.appendChild(btn);
        }
      }
    }
  } else if (pending.type === 'ManeuverStep' || pending.type === 'FreeMoveStep') {
    const isMan = pending.type === 'ManeuverStep';
    els.actionTitle.textContent = isMan
      ? t(pending.boostAmount ? 'ui.maneuverMoveBoosted' : 'ui.maneuverMove', { boost: pending.boostAmount })
      : pendingPromptTitle(pending, currentLocale);
    els.actionSub.classList.remove('hidden');
    els.actionSub.textContent = isMan ? t('ui.maneuverHelp') :
      (pending.canConfirm ? t('ui.effectMoveConfirmHelp') : t('ui.effectMoveHelp'));
    for (const mf of pending.movableFighters) {
      const fBtn = document.createElement('button');
      fBtn.className = `ctx-btn move-fighter-choice${uiState.selectedFighterForMove === mf.fighterId ? ' primary' : ''}`;
      fBtn.textContent = t('ui.moveFighter', { fighter: fighterLabel(snap, mf.fighterId), count: mf.spaceIndices.length });
      fBtn.onclick = () => { uiState.selectedFighterForMove = mf.fighterId; render(); };
      els.actionControls.appendChild(fBtn);
    }
    for (const option of pending.doorOptions ?? []) {
      const button = document.createElement('button');
      button.className = 'ctx-btn';
      button.textContent = `${fighterLabel(snap, option.fighterId)} · ${t(option.open ? 'button.closeDoor' : 'button.openDoor')}`;
      button.onclick = () => dispatchChoice({ kind: 'toggleDoor', doorId: option.doorId, fighterId: option.fighterId });
      els.actionControls.append(button);
    }
    if (pending.canFinishFighter) {
      setPrimaryHex(t('button.finishDoorFighter'), { visible: true, onClick: () => dispatchChoice({ kind: 'finishDoorFighter' }) });
    }
    if (pending.canConfirm !== false && (isMan || pending.canConfirm)) {
      setPrimaryHex(isMan ? t('button.finishManeuver') : t('button.finishMove'), {
        visible: true,
        onClick: () => { dispatchChoice({ kind: isMan ? 'confirmManeuver' : 'confirmMove' }); },
      });
    }
  } else if (pending.type === 'ChoicePrompt') {
    els.actionTitle.textContent = promptPlayerPrefix(pending) + pendingPromptTitle(pending, currentLocale);
    for (const opt of pending.options) {
      const btn = prefabButton(choiceLabel(opt, currentLocale), 'SelectEntity', () => dispatchChoice({ optionId: opt.id }));
      btn.dataset.optionId = opt.id;
      els.actionControls.appendChild(btn);
    }
    if (pending.canCancel) {
      setPrimaryHex(t('button.cancel'), { visible: true, onClick: () => { dispatchChoice({ cancelled: true }); } });
    }
  } else if (pending.type === 'SelectEntities') {
    const title = pendingPromptTitle(pending, currentLocale);
    const count = pending.min === 1 && pending.max === 1 ? '' : t('ui.selectCount', pending);
    els.actionTitle.textContent = promptPlayerPrefix(pending) + title + count;
    const isSingle = pending.min === 1 && pending.max === 1;
    for (const opt of (pending.targetKind === 'space' && isSingle ? [] : pending.options)) {
      const btn = document.createElement('button');
      btn.className = 'prefab-button selection-option';
      btn.type = 'button';
      btn.dataset.family = pending.targetKind === 'fighter' ? 'FighterMode' : 'SelectEntity';
      btn.dataset.optionId = opt.id;
      if (!isSingle) btn.setAttribute('aria-pressed', String(uiState.entitySelectionIds.has(opt.id)));
      const rawLabel = opt.label ?? opt.cardName ?? opt.name ?? (opt.spaceIndex !== undefined ? t('ui.space', { index: opt.spaceIndex }) : opt.id);
      const label = pending.targetKind === 'card' ? displayCardName(opt.id ?? rawLabel)
        : pending.targetKind === 'fighter' ? fighterLabel(snap, opt.id)
          : pending.targetKind === 'player' ? playerName(opt.id) : choiceLabel(opt.labelKey ? opt : rawLabel, currentLocale);
      btn.textContent = opt.value != null ? t(opt.boost != null ? 'ui.cardValueBoost' : 'ui.cardValue', { label, value: opt.value, boost: opt.boost }) : label;
      if (pending.promptKey === 'PromptBuilders.CodedNotes' && uiState.entitySelectionIds.has(opt.id)) {
        btn.textContent += t('ui.cardOrder', { number: [...uiState.entitySelectionIds].indexOf(opt.id) + 1 });
      }
      if (isSingle) {
        btn.onclick = () => { dispatchChoice({ selectedIds: [opt.id] }); };
      } else {
        btn.onclick = () => {
          if (uiState.entitySelectionIds.has(opt.id)) uiState.entitySelectionIds.delete(opt.id);
          else if (uiState.entitySelectionIds.size < pending.max) uiState.entitySelectionIds.add(opt.id);
          render();
        };
      }
      els.actionControls.appendChild(btn);
    }
    if (!isSingle) {
      setPrimaryHex(t('button.confirmCount', { selected: uiState.entitySelectionIds.size, max: pending.max }), {
        visible: true,
        disabled: uiState.entitySelectionIds.size < pending.min || uiState.entitySelectionIds.size > pending.max,
        onClick: () => { dispatchChoice({ selectedIds: [...uiState.entitySelectionIds] }); },
      });
    }
    if (pending.canSkip) {
      const skip = document.createElement('button');
      skip.className = 'ctx-btn';
      skip.textContent = t('button.skip');
      skip.onclick = () => { dispatchChoice({ selectedIds: [], skip: true }); };
      els.actionControls.appendChild(skip);
    }
  } else if (pending.type === 'ReorderCards') {
    if (uiState.reorderPendingId !== pending.id) {
      uiState.reorderPendingId = pending.id;
      uiState.reorderIds = pending.cards.map(c => c.cardId);
    }
    els.actionTitle.textContent = pendingPromptTitle(pending, currentLocale);
    const cardById = new Map(pending.cards.map(c => [c.cardId, c]));
    for (let i = 0; i < uiState.reorderIds.length; i++) {
      const cid = uiState.reorderIds[i];
      const info = cardById.get(cid);
      const r = document.createElement('div');
      r.className = 'reorder-row';
      r.dataset.cardId = cid;
      r.innerHTML = `<span>#${i + 1} ${escapeHtml(displayCardName(info?.cardId ?? cid))}</span>`;
      const up = document.createElement('button');
      up.textContent = '↑';
      up.setAttribute('aria-label', t('button.moveUp'));
      up.disabled = i === 0;
      up.onclick = () => { [uiState.reorderIds[i - 1], uiState.reorderIds[i]] = [uiState.reorderIds[i], uiState.reorderIds[i - 1]]; render(); };
      const down = document.createElement('button');
      down.textContent = '↓';
      down.setAttribute('aria-label', t('button.moveDown'));
      down.disabled = i === uiState.reorderIds.length - 1;
      down.onclick = () => { [uiState.reorderIds[i], uiState.reorderIds[i + 1]] = [uiState.reorderIds[i + 1], uiState.reorderIds[i]]; render(); };
      r.appendChild(up);
      r.appendChild(down);
      els.actionControls.appendChild(r);
    }
    setPrimaryHex(t('button.confirmOrder'), {
      visible: true,
      onClick: () => { dispatchChoice({ cardIds: [...uiState.reorderIds] }); },
    });
  } else if (pending.type === 'ChooseDefense') {
    els.actionTitle.textContent = t('ui.defenseHelp');
    setPrimaryHex(t('button.confirmDefense'), {
      visible: true,
      disabled: !uiState.selectedDefenseCardId,
      onClick: () => { dispatchChoice({ cardId: uiState.selectedDefenseCardId }); },
    });
    els.primaryHexBtn.querySelector('img').src = sprite('frm_defenderBoxShield');
    passDefense.classList.toggle('hidden', pending.canPass === false);
    passDefense.textContent = t('button.noDefense');
    passDefense.onclick = () => dispatchChoice({ cardId: null });
  } else if (pending.type === 'DiscardExtras') {
    els.actionTitle.textContent = t('ui.discardLimitHelp', { limit: 7, count: pending.requiredCount });
    setPrimaryHex(t('button.confirmDiscard', { selected: uiState.discardSelectionIds.size, required: pending.requiredCount }), {
      visible: true,
      disabled: uiState.discardSelectionIds.size !== pending.requiredCount,
      onClick: () => { dispatchChoice({ cardIds: [...uiState.discardSelectionIds] }); },
    });
  } else if (pending.type === 'ConfirmEndTurn') {
    els.actionTitle.textContent = t('ui.endTurnHelp');
    setPrimaryHex(t('button.endTurn'), {
      visible: true,
      endTurn: true,
      onClick: () => { dispatchChoice({ confirm: true }); },
    });
  }

  // 底部中央扇形手牌
  const activeHandPlayer = isOnlineMode() || passAndPlay ? bottomPlayer
    : snap.players.find(p => p.id === (pending?.playerId ?? snap.currentPlayerId)) ?? bottomPlayer;
  els.handList.parentElement?.classList.toggle('lowered', pending?.type === 'PlaceSidekick');

  const attackByCard = new Map();
  const schemeByCard = new Map();
  if (pending?.type === 'ChooseAction') {
    for (const opt of pending.options) {
      if (opt.kind === 'attack') attackByCard.set(opt.cardId, opt);
      if (opt.kind === 'scheme') schemeByCard.set(opt.cardId, opt);
    }
  }
  const boostSet = new Set(pending?.type === 'ManeuverStep' ? pending.boostCards.map(b => b.cardId) : []);
  const defSet = new Set(pending?.type === 'ChooseDefense' ? pending.options.map(d => d.cardId) : []);

  const cards = activeHandPlayer.hand;
  // 仅缓存渲染输入；操作目标也属于输入，变化时重新绑定，避免沿用旧点击闭包。
  const handKey = JSON.stringify({
    viewer: onlineViewerId, player: activeHandPlayer.id, locale: currentLocale, cards,
    lowered: pending?.type === 'PlaceSidekick',
    actions: cards.map(card => ({
      attack: attackByCard.get(card.id), scheme: schemeByCard.get(card.id),
      boost: boostSet.has(card.id), defense: defSet.has(card.id),
      discard: pending?.type === 'DiscardExtras' ? pending.requiredCount : null,
      selected: uiState.selectedAttackOption?.cardId === card.id || uiState.selectedDefenseCardId === card.id || uiState.discardSelectionIds.has(card.id),
      hidden: presentationQueue.drawsFor(activeHandPlayer.id).some(change => change.cardId === card.id),
    })),
  });
  if (handKey !== renderedHandKey) {
    const inspection = activeCardZoom?.owner && els.handList.contains(activeCardZoom.owner)
      && pending?.type !== 'PlaceSidekick' && !uiState.selectedAttackOption
      && !uiState.selectedDefenseCardId && !uiState.discardSelectionIds.size
      ? { id: activeCardZoom.owner.dataset.instanceId, touch: touchCardZoom, origin: activeCardZoom.gestureOrigin() } : null;
    if (activeCardZoom?.owner && els.handList.contains(activeCardZoom.owner)) hideCardZoom();
    els.handList.innerHTML = '';
    const mid = (cards.length - 1) / 2;
    // DBGFanView.getFanTransform: source spacing is capped by maxArea / count.
    const phoneGap = Math.min(250, 1280 / Math.max(cards.length, 1));
    const desktopGap = Math.min(240, 1700 / Math.max(cards.length, 1));
    cards.forEach((card, idx) => {
      const atkOpt = attackByCard.get(card.id);
      const schOpt = schemeByCard.get(card.id);
      const canBoost = boostSet.has(card.id);
      const canDef = defSet.has(card.id);
      const canDiscard = pending?.type === 'DiscardExtras';
      const isClickable = Boolean(atkOpt || schOpt || canBoost || canDef || canDiscard);
      const isSelected = uiState.selectedAttackOption?.cardId === card.id || uiState.selectedDefenseCardId === card.id || uiState.discardSelectionIds.has(card.id);

      const inspected = inspection?.id === card.id ? (inspection.touch ? 'touch' : 'pointer') : false;
      const cardEl = cardElement(card, { inHand: true, clickable: isClickable, selected: isSelected, inspected,
        inspectionOrigin: inspected === 'touch' ? inspection.origin : null });
      if (presentationQueue.drawsFor(activeHandPlayer.id).some(change => change.cardId === card.id)) cardEl.style.visibility = 'hidden';
      const dist = idx - mid;
      const phonePositionAngle = dist * phoneGap / 9400;
      const phoneOffset = 9400 * Math.sin(phonePositionAngle);
      const phoneArc = 9400 * (1 - Math.cos(phonePositionAngle));
      const desktopPositionAngle = dist * desktopGap / 9400;
      cardEl.style.setProperty('--phone-fan-x', `${phoneOffset}px`);
      cardEl.style.setProperty('--phone-fan-y', `${phoneArc}px`);
      cardEl.style.setProperty('--phone-fan-angle', `${dist / 55 * 180 / Math.PI}deg`);
      cardEl.style.setProperty('--desktop-fan-x', `${9400 * Math.sin(desktopPositionAngle)}px`);
      cardEl.style.setProperty('--desktop-fan-y', `${9400 * (1 - Math.cos(desktopPositionAngle))}px`);
      cardEl.style.setProperty('--desktop-fan-angle', `${dist / 55 * 180 / Math.PI}deg`);
      cardEl.style.zIndex = String(10 + idx);

      const previewDefense = () => { uiState.selectedDefenseCardId = card.id; hideCardZoom(); render(); };
      if (canDef) hudMaterials.bindDefense(cardEl, previewDefense);
      if (isClickable) {
        cardEl.tabIndex = 0;
        cardEl.setAttribute('role', 'button');
        cardEl.onkeydown = event => {
          if (![' ', 'Enter'].includes(event.key)) return;
          event.preventDefault();
          cardEl.click();
        };
        cardEl.onclick = () => {
          if (atkOpt) {
            uiState.selectedAttackOption = atkOpt;
            const attackerIds = [...new Set(atkOpt.targets.flatMap(t => t.attackerIds))];
            uiState.selectedAttackerId = attackerIds.length === 1 ? attackerIds[0] : null;
            render();
          } else if (schOpt) {
            uiState.selectedAttackOption = null;
            uiState.selectedAttackerId = null;
            dispatchChoice({ kind: 'scheme', cardId: schOpt.cardId, casterId: schOpt.casterIds[0] });
          } else if (canBoost) {
            dispatchChoice({ kind: 'boostCard', cardId: card.id });
          } else if (canDef) {
            previewDefense();
          } else if (canDiscard) {
            if (uiState.discardSelectionIds.has(card.id)) uiState.discardSelectionIds.delete(card.id);
            else if (uiState.discardSelectionIds.size < pending.requiredCount) uiState.discardSelectionIds.add(card.id);
            render();
          }
        };
      }
      els.handList.appendChild(cardEl);
    });
    if (inspection && activeCardZoom?.owner && els.handList.contains(activeCardZoom.owner)) touchCardZoom = inspection.touch;
    renderedHandKey = handKey;
  }

  const selectedAttackCard = pending?.type === 'ChooseAction' && uiState.selectedAttackOption
    ? activeHandPlayer.hand.find(card => card.id === uiState.selectedAttackOption.cardId) : null;
  els.selectedCardPreview.classList.toggle('hidden', !selectedAttackCard || Boolean(snap.combat));
  els.selectedCardPreview.replaceChildren(...(selectedAttackCard ? [cardElement(selectedAttackCard, { sourceFace: true })] : []));

  renderSelectionPrefab(snap, pending);
  if (replayingCombat) {
    els.promptBanner.classList.remove('hidden');
    els.actionTitle.textContent = currentLocale.startsWith('zh') ? '战斗结算中' : 'Resolving combat';
    els.actionSub.classList.add('hidden');
  }
  renderDrawer(snap);
  renderEventStingers(snap);
  renderTutorialHighlights(snap);
}

function selectionCard(id, player) {
  return player?.hand.find(card => card.id === id || card.cardId === id)
    ?? visibleCards.get(id)
    ?? cardTextIndex.get(id)
    ?? cardTextIndex.get(match?.entitiesById.get(id)?.cardId);
}

function renderSelectionPrefab(snap, pending) {
  const host = els.actionControls;
  if (uiState.promptId !== pending?.id) {
    uiState.promptId = pending?.id ?? null;
    uiState.promptOptionId = null;
  }
  const player = snap.players.find(item => item.id === pending?.playerId);
  const options = pending?.options ?? [];
  const numericValue = opt => opt.metadata?.guess ?? opt.metadata?.value ?? opt.label;
  const numeric = pending?.type === 'ChoicePrompt' && options.length > 0 &&
    options.every(opt => /^-?\d+$/.test(String(numericValue(opt))));
  const entityChoices = pending?.type === 'SelectEntities' && pending.targetKind !== 'space';
  const cards = pending?.type === 'ReorderCards' || pending?.type === 'DiscardExtras' ||
    (entityChoices && pending.targetKind === 'card');
  const revealConfirmation = snap.lastPeek?.cards?.length && pending?.type === 'ChoicePrompt' && pending.promptKey === 'PromptBuilders.RevealHand';
  if (revealConfirmation) {
    // Peek.RevealHand -> FromReveal -> IDetailedRevealChoice -> DBGSelectEntityPrompt.
    // Reveal has maxToSelect=0: display the cards, then acknowledge without selecting.
    const group = createSelectionDialog(els.actionTitle.textContent, 'prompt_SelectionPrompt_SelectEntity_Card');
    for (const card of snap.lastPeek.cards) {
      const face = cardElement(card);
      face.dataset.prefab = 'unitView_Card_Prompt';
      group.grid.append(face);
    }
    group.footer.append(prefabButton(t('button.confirm'), 'Default', () => dispatchChoice({ optionId: pending.options[0].id })));
    host.replaceChildren(group.dialog);
    els.promptBanner.classList.add('hidden');
    setPrimaryHex('', { visible: false });
    group.dialog.show();
  } else if (pending?.type === 'ChoicePrompt' || entityChoices || cards) {
    const name = numeric ? 'SelectInteger' : 'SelectEntity_' + (cards ? 'Card' : 'Button');
    const group = createSelectionDialog(els.actionTitle.textContent, 'prompt_SelectionPrompt_' + name);
    els.promptBanner.classList.add('hidden');
    const contents = [...host.children];
    host.replaceChildren(group.dialog);
    if (numeric) {
      const values = document.createElement('div');
      values.className = 'selection-integer';
      const output = document.createElement('output');
      output.setAttribute('aria-live', 'polite');
      let index = Math.max(0, options.findIndex(option => option.id === uiState.promptOptionId));
      const decrease = prefabButton(t('ui.decreaseValue'), 'Default', () => {
        index--;
        refresh();
      }, 'icon_ArrowDown');
      const increase = prefabButton(t('ui.increaseValue'), 'Default', () => {
        index++;
        refresh();
      }, 'icon_ArrowUp');
      const refresh = () => {
        uiState.promptOptionId = options[index].id;
        decrease.disabled = index === 0;
        increase.disabled = index === options.length - 1;
        output.value = numericValue(options[index]);
      };
      refresh();
      values.append(decrease, output, increase);
      group.grid.append(values);
      group.footer.append(prefabButton(t('button.confirm'), 'Default', () => dispatchChoice({ optionId: options[index].id })));
    } else {
      const single = pending.type === 'ChoicePrompt' || (pending.type === 'SelectEntities' && pending.min === 1 && pending.max === 1);
      let selected = null;
      const submit = single ? prefabButton(t('button.confirm'), 'Default', () => selected?.()) : null;
      if (submit) { submit.disabled = true; submit.dataset.prefab = 'btn_Default'; group.footer.append(submit); }
      for (const control of contents) {
        const id = control.dataset.optionId ?? control.dataset.cardId;
        if (id) control.dataset.prefab = cards ? 'unitView_Card_Prompt' : 'unitView_Button';
        if (id && submit) {
          const commit = control.onclick;
          control.setAttribute('aria-pressed', 'false');
          control.onclick = () => {
            uiState.promptOptionId = id;
            for (const candidate of group.grid.querySelectorAll('[data-option-id]')) candidate.setAttribute('aria-pressed', String(candidate === control));
            selected = () => commit?.call(control);
            submit.disabled = false;
          };
          if (uiState.promptOptionId === id) {
            control.setAttribute('aria-pressed', 'true');
            selected = () => commit?.call(control);
            submit.disabled = false;
          }
        }
        if (id && cards) {
          const card = selectionCard(id, player);
          if (card) {
            const face = cardElement(card);
            face.dataset.prefab = 'unitView_Card_Prompt';
            control.prepend(face);
          }
        }
        if (pending.targetKind === 'fighter' && id) {
          const fighter = snap.players.flatMap(item => item.fighters).find(item => item.id === id);
          if (fighter) control.prepend(image(avatarUrlForFighter(fighter.archId, fighter.id), 'selection-fighter'));
        }
        (control.classList.contains('ctx-btn') && !id ? group.footer : group.grid).append(control);
      }
    }
    if (pending.type === 'DiscardExtras') {
      for (const card of player?.hand ?? []) {
        const button = prefabButton(cardTitle(card), 'SelectEntity', () => {
          if (uiState.discardSelectionIds.has(card.id)) uiState.discardSelectionIds.delete(card.id);
          else if (uiState.discardSelectionIds.size < pending.requiredCount) uiState.discardSelectionIds.add(card.id);
          render();
        });
        button.setAttribute('aria-pressed', String(uiState.discardSelectionIds.has(card.id)));
        const node = cardElement(card);
        node.dataset.prefab = 'unitView_Card_Prompt';
        button.replaceChildren(node);
        group.grid.append(button);
      }
    }
    const canCancel = pending.type === 'ChoicePrompt' && pending.canCancel;
    if (canCancel) {
      const cancel = prefabButton(t('button.cancel'), 'Undo', () => dispatchChoice({ cancelled: true }), 'icon_Undo');
      cancel.dataset.prefab = 'btn_Undo';
      group.footer.prepend(cancel);
    }
    if (!canCancel && !els.primaryHexBtn.classList.contains('hidden')) {
      const confirm = prefabButton(els.primaryHexBtn.title, 'Default', els.primaryHexBtn.onclick);
      confirm.dataset.prefab = 'btn_Default';
      confirm.disabled = els.primaryHexBtn.disabled;
      group.footer.append(confirm);
    }
    setPrimaryHex('', { visible: false });
    group.dialog.show();
  }

}

function renderTutorialHighlights(snap) {
  const layer = root.querySelector('#' + 'tutorial-effects');
  const key = root.querySelector('#' + 'tutorial-guide')?.dataset.tutorialKey ?? '';
  if (!snap.tutorial || (snap.tutorial.summaryClosed && !key.startsWith('tutorial.trigger.'))) {
    setTutorialEffects(layer, [], {});
    return;
  }
  if (root.querySelector('#tutorial-guide[data-opening]')) {
    updatePlayerHudScale();
    showOpeningHints(root, layer, key, t);
    return;
  }
  const choice = snap.pendingSelection?.tutorialChoice;
  let selector = '#action-controls button';
  if (/turn1\.(14|15|16|17|18)$|turn5\.[89]$|turn6\.[567]$/.test(key)) selector = '#combat-clash .u-card';
  else if (/turn3\.[3-7]$/.test(key)) selector = '#self-hud .self-portrait';
  else if (/turn2\.[123]$/.test(key)) selector = '#opponent-hud .opp-portrait';
  if (/turn1\.(15|16|17)$/.test(key)) selector = '.combat-side-wing .u-card-text';
  if (key==='tutorial.turn1.18') selector = '.combat-side-wing.left .u-card-text';
  if (key==='tutorial.turn2.7') selector = '.combat-side-wing.right .u-card-text';
  if (key==='tutorial.trigger.regroup') selector = '#hand-list [data-card-id="Regroup_Alice"]';
  if (key==='tutorial.trigger.medusa') selector = '#opponent-hud .opp-portrait';
  if (choice?.kind==='maneuver') selector = '#maneuver-deck';
  if (['confirmManeuver','confirmMove'].includes(choice?.kind)||choice?.confirm) selector = '#primary-hex-btn';
  if (choice?.spaceIndex) selector = `.space-node[data-space-index="${choice.spaceIndex}"]`;
  else if (choice?.cardId) selector = `.hand-list [data-instance-id="${choice.cardId}"],#hand-list [data-instance-id="${choice.cardId}"]`;
  const targets = [...root.querySelectorAll(selector)];
  const source = targets.find(node => node.dataset.cardId);
  const card = source && cardTextIndex.get(source.dataset.cardId);
  const labelKeys = {
    maneuver: 'maneuver', attack: 'attack', scheme: 'scheme', boostCard: 'boostvalue', moveFighter: 'movementvalue',
  };
  const label = labelKeys[choice?.kind];
  const pointing = Boolean(choice) || key.startsWith('tutorial.trigger.');
  setTutorialEffects(layer, targets, {
    direction: selector.includes('space-node') ? 'Right' : selector.includes('hand-list') ? 'Up' : 'Down',
    pointing,
    label: label ? t('tutorial.label.' + label) : '',
    card: card && cardElement(card),
    soloLabel: !pointing,
  });
}

function renderLocaleControls() {
  root.lang = currentLocale;
  for (const node of root.querySelectorAll('[data-text-key]')) node.textContent = t(node.dataset.textKey);
  for (const node of root.querySelectorAll('[data-title-key]')) node.title = t(node.dataset.titleKey);
  for (const node of root.querySelectorAll('[data-alt-key]')) node.alt = t(node.dataset.altKey);
  if (!displayedSnapshot) {
    els.statusBanner.textContent = initializationError
      ? t('error.init', { message: initializationError.message }) : t('ui.loading');
    els.actionTitle.textContent = t('ui.preparingMatch');
  }
}

function setLocale(locale) {
  if (!supportedLocales.includes(locale) || locale === currentLocale) return;
  currentLocale = locale;
  saveSettings(localStorage, {...loadSettings(localStorage), locale});
  renderLocaleControls();
  const stinger = els.turnStinger.querySelector('.stinger-title');
  if (stinger) stinger.textContent = t('ui.yourTurn');
  if (displayedSnapshot) {
    const scrollTop = els.logBox.scrollTop;
    render(displayedSnapshot, { preserveBoard: true });
    els.logBox.scrollTop = scrollTop;
  }
  frontEnd?.render();
  activeCardZoom?.();
}

function toggleLocale() {
  setLocale(currentLocale === defaultLocale ? 'en-US' : defaultLocale);
}

listen('keydown', event => {
  if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.repeat || event.code !== 'KeyL') return;
  event.preventDefault();
  toggleLocale();
});
renderLocaleControls();

const actionCorner = root.querySelector('.action-corner');
const actionResizeObserver = new ResizeObserver(() => {
  const rect = actionCorner.getBoundingClientRect();
  els.cardZoom.style.setProperty('--action-clearance', `${Math.ceil(root.clientHeight - rect.top) + 12}px`);
});
actionResizeObserver.observe(actionCorner);

gameData = loadGameData();
for (const deck of gameData.decksById.values()) for (const card of deck.cards) cardTextIndex.set(card.id, card);
boardSpaceArt = boardSpaceData;
combatEventTimes = { ...combatTimesData, ...sidekickTimesData, MrHyde: combatTimesData.DrJekyll };
defeatTiming = defeatTimingData;
stingerFrames = stingerFramesData;
els.openSetupBtn.onclick = () => {
  els.sideDrawer.classList.add('hidden');
  els.toggleDrawerBtn.setAttribute('aria-expanded', 'false');
  frontEnd.openModal('settings');
};
els.toggleDrawerBtn.onclick = () => { const opening = els.sideDrawer.classList.contains('hidden'); els.sideDrawer.classList.toggle('hidden'); els.toggleDrawerBtn.setAttribute('aria-expanded', String(opening)); if (opening) updateActionLogScrollbar(els); };
els.closeDrawerBtn.onclick = () => { els.sideDrawer.classList.add('hidden'); els.toggleDrawerBtn.setAttribute('aria-expanded', 'false'); };
frontEnd = createFrontEndController({ rootEl: els.frontendRoot, getGameData: () => gameData, getLocale: () => currentLocale, setLocale, t,
  boardName: id => boardName(id, currentLocale), localizedFighter, cardElement, escapeHtml,
  getLocaleAbilityHtml: heroKey => getLocaleStrings(currentLocale).fighterAbilities?.[heroKey] ?? '',
  onlineClient: callbacks.onlineClient ?? null,
  onStartMatch: callbacks.start, onConfigChange: callbacks.configure, syncLegacySelects: () => {},
  onEnterPlaymat: () => {}, onLeaveOnlinePlaymat: callbacks.exit, onExit: callbacks.exit,
  onResignOnlineMatch: callbacks.resign, onReset: callbacks.reset,
  onOnlineHero: callbacks.onlineHero, onOnlineStart: callbacks.onlineStart,
  onStartTutorial: callbacks.startTutorial ?? null,
  onReturnMainMenu: callbacks.returnMainMenu ?? null,
  onQuitLanding: callbacks.quitLanding ?? null,
  onReconnectActiveMatch: callbacks.reconnectActiveMatch ?? null,
  onEnterLanding: callbacks.enterLanding ?? null,
  onOpenFeedback: callbacks.openFeedback ?? null,
  onOpenFriends: callbacks.openFriends ?? null,
  onScreenRender: () => {
    const token = entryLoading.begin('frontend');
    void entryLoading.finish(token, Promise.resolve(), '.frontend-root');
  },
});
if (callbacks.locale) setLocale(callbacks.locale.startsWith('zh') ? 'zh-CN' : 'en-US');
if (callbacks.initialScreen) frontEnd.openScreen(callbacks.initialScreen);
const resize = () => {
  hideCardZoom();
  root.style.setProperty('--unmatched-width', `${root.clientWidth}px`);
  root.style.setProperty('--unmatched-height', `${root.clientHeight}px`);
  root.style.setProperty('--unmatched-vmin', `${Math.min(root.clientWidth, root.clientHeight)}px`);
  root.style.setProperty('--unmatched-vmax', `${Math.max(root.clientWidth, root.clientHeight)}px`);
  updatePlayerHudScale(); updateBoardProjection(); queueTutorialEffectLayout();
};
const rootObserver = new ResizeObserver(resize);
rootObserver.observe(root);
// BoardShell can resize/transform its fixed design canvas without changing the
// root's layout box. Measure clipping after the viewport's new layout is applied.
const pageViewport = root.closest('.game-page-viewport');
if (pageViewport && pageViewport !== root) rootObserver.observe(pageViewport);
listen('resize', resize);
resize();
return {
  update({ core, snapshot, viewer, isMultiplayer, matchId, locale, playerNames, paused }) {
    if (disposed) return;
    presentationQueue.setPaused(Boolean(paused));
    setLiveFightersPaused(paused);
    playmatScene?.setPaused?.(paused);
    root.dataset.paused = paused ? 'true' : 'false';
    root.dataset.phase = core.phase;
    root.dataset.board = core.boardId;
    root.dataset.activeSeat = core.activeSeatId ?? '';
    root.dataset.turn = String(core.turn);
    root.dataset.actions = String(core.commandHistory.length);
    root.dataset.heroes = core.seats.map(seat => seat.hero).join(',');
    if (locale) setLocale(locale.startsWith('zh') ? 'zh-CN' : 'en-US');
    allowHandoff = !isMultiplayer && !core.tutorial && !core.seats.some(seat => seat.isBot);
    resultMultiplayer = isMultiplayer;
    resultSpectator = viewer === 'spectator';
    resultChallenge = core.challengeId ? { slug: core.challengeId, difficulty: core.challengeDifficulty ?? 'normal' } : null;
    if (isMultiplayer && matchId) resultMatchId = `${matchId}:${viewer}`;
    matchHasBot = core.seats.some(seat => seat.isBot) || core.tutorial;
    if (core.phase === 'configure') {
      if (isMultiplayer) frontEnd.syncOnline(core, viewer, playerNames);
      if (phase !== 'configure') {
        onlineSnapshot = null;
        lastViewer = null;
        handoffMemory.viewer = null;
        handedTo = null;
        resultShown = false;
        if (!isMultiplayer) resultMatchId = generateUUID();
        resetUiSelection();
        resetEventStingers();
        frontEnd.syncConfig({ boardId: core.boardId, decks: core.seats.map(s => s.hero), bot: core.seats[1].isBot });
        frontEnd.openScreen(isMultiplayer ? 'waiting_room' : 'game_setup');
      }
      phase = core.phase; return;
    }
    if (!snapshot) return;
    const nextViewerId = viewer === 'spectator' ? null : `P${Number(viewer) + 1}`;
    const fresh = !onlineSnapshot || onlineSnapshot.boardId !== snapshot.boardId || !layout;
    const viewerChanged = onlineViewerId !== nextViewerId;
    onlineViewerId = nextViewerId;
    const localTutorial = core.tutorial && !isMultiplayer;
    const events = !fresh ? presentationDelta(onlineSnapshot, snapshot)
      : localTutorial ? resumedImpacts(tutorialCursor, core, viewer, snapshot).map(event => ({ ...event, resumed: true })) : [];
    // StrictMode 会立即销毁探测挂载，只有存活实例可以推进游标。
    queueMicrotask(() => {
      if (!disposed) tutorialCursor = localTutorial ? {
        viewer, seed: core.seed, boardId: snapshot.boardId, presentationSeq: snapshot.presentationSeq,
        length: core.commandHistory.length, history: JSON.stringify(core.commandHistory),
      } : undefined;
    });
    const visualChanges = events.map(change => {
      const defender = change.combat?.defenderId ?? change.defenderId;
      if ((change.kind === 'combat' || change.kind === 'combatResolution') && defender && change.spaceIndex == null) {
        const spaceIndex = snapshot.spaces.find(sp => sp.fighterId === defender)?.index
          ?? events.find(event => event.kind === 'defeat' && event.fighterId === defender)?.spaceIndex
          ?? onlineSnapshot?.spaces.find(sp => sp.fighterId === defender)?.index;
        return { ...change, spaceIndex };
      }
      if (change.kind === 'recover') return { ...change, spaceIndex: snapshot.spaces.find(space => space.fighterId === change.fighterId)?.index };
      if (change.kind === 'draw') {
        const self = change.playerId === nextViewerId;
        const deckButton = self ? els.maneuverDeck.parentElement.getBoundingClientRect() : null;
        const source = deckButton?.width && deckButton.height
          ? deckButton : (self ? els.selfHud : els.opponentHud).querySelector('[data-inspect]')?.getBoundingClientRect();
        const sourceBox = source && { left: source.left, top: source.top, width: source.width, height: source.height };
        return { ...change, sourceBox };
      }
      if (change.kind !== 'defeat') return change;
      const node = [...els.boardSvg.querySelectorAll('[data-fighter-id]')]
        .find(item => item.getAttribute('data-fighter-id') === String(change.fighterId));
      const previousSpace = onlineSnapshot?.spaces?.find(space => space.fighterId === change.fighterId);
      const from = layout?.get(previousSpace?.index), to = layout?.get(change.spaceIndex);
      if (!node || !from || !to) return change;
      const clip = els.boardSvg.querySelector(`[id="clip_sp_${previousSpace.index}"]`)?.cloneNode(true);
      const wrapper = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      wrapper.setAttribute('transform', `translate(${to.x - from.x} ${to.y - from.y})`);
      wrapper.setAttribute('pointer-events', 'none');
      wrapper.appendChild(node);
      const defeatVisual = { fighterId: change.fighterId, node, wrapper, clip };
      defeatVisuals.add(defeatVisual);
      return { ...change, defeatVisual };
    });
    const enteringCombat = snapshot.combat ?? visualChanges.find(change => change.combat)?.combat;
    if (!fresh && enteringCombat && enteringCombat.combatId !== onlineSnapshot?.combat?.combatId &&
        enteringCombat.combatId !== presentedCombatEvent?.combat?.combatId) {
      const firstCombatEvent = visualChanges.find(change => change.combat);
      visualChanges.unshift({ kind: 'combatEnter', combat: { ...enteringCombat, defenseRevealed: false },
        fighterStates: firstCombatEvent?.fighterStates ?? onlineSnapshot.players.flatMap(player => player.fighters.map(fighter => ({ ...fighter,
          spaceIndex: onlineSnapshot.spaces.find(space => space.fighterId === fighter.id)?.index ?? null }))),
        playerStates: firstCombatEvent?.playerStates,
        logSeq: firstCombatEvent?.logSeq ?? onlineSnapshot.logs.at(-1)?.seq ?? 0 });
    }
    const revealIndex = visualChanges.findIndex(change => change.combat?.defenseRevealed);
    if (revealIndex >= 0 && !onlineSnapshot?.combat?.defenseRevealed) {
      const reveal = visualChanges[revealIndex];
      visualChanges.splice(revealIndex, 0, { ...reveal, kind: 'combat', timing: null, role: null,
        combat: { ...reveal.combat, defenseRevealed: false } });
    }
    onlineSnapshot = snapshot;
    const entryToken = fresh ? entryLoading.begin() : null;
    if (fresh) setupBoardGeometry(snapshot.boardId);
    if (fresh || viewerChanged) {
      hideCardZoom();
      renderedHandKey = null;
      resetUiSelection();
    }
    if (phase === 'configure' || phase === null) frontEnd.openScreen('playmat');
    phase = core.phase;
    const deferResults = snapshot.gameOver && (deferGameResults || presentationQueue.hasCombatOrDefeat() || visualChanges.some(change => change.kind === 'combat' || change.kind === 'combatResolution' || change.kind === 'defeat'));
    deferGameResults = Boolean(deferResults);
    presentationQueue.enqueue(visualChanges);
    render(snapshot);
    if (fresh) void entryLoading.finish(entryToken, Promise.all([
      ensurePlaymatMounted().then(() => { if (!disposed) { updatePlayerHudScale(); updateBoardProjection(true); } }),
      waitForLiveFighters(),
    ]));
    if (presentationQueue.hasCombatOrDefeat()) void presentationQueue.whenIdle().then(() => {
      presentedCombatEvent = null;
      if (!disposed && onlineSnapshot) render(onlineSnapshot);
    });
    if (deferResults) void presentationQueue.whenIdle().then(() => {
      if (disposed || !onlineSnapshot?.gameOver) return;
      deferGameResults = false;
      render(onlineSnapshot);
    });
  },
  dispose() { disposed = true; hideCardZoom(); entryLoading.dispose(); hudMaterials.dispose(); sourceHandPosition.animation?.cancel(); setLiveFightersPaused(false); presentationQueue.dispose(); style.remove(); rootObserver.disconnect(); actionResizeObserver.disconnect(); listeners.forEach(off => off()); frontEnd.dispose(); playmatScene?.dispose?.(); retainLiveFighters(new Set()); root.replaceChildren(); },
};
}
