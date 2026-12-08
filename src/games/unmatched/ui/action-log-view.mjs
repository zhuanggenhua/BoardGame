import { resolveUnmatchedImages } from './asset-urls.mjs';
import { avatarUrlForFighter, resolveHeroAssets } from './hero-theme.mjs';

const LOG_PATHS = {
  combat: '/assets/unmatched/extracted-ui/hud/playerHUD_Tracker_Icon_Combat.png',
  maneuver: '/assets/unmatched/extracted-ui/hud/playerHUD_Tracker_Icon_Maneuver.png',
  scheme: '/assets/unmatched/extracted-ui/hud/playerHUD_Tracker_Icon_Scheme.png',
  move: '/assets/unmatched/extracted-ui/game_config/icon_Move_Small.png',
  bullet: '/assets/unmatched/extracted-ui/hud/icon_ActionLog_Bullet.png',
  thumbFrame: '/assets/unmatched/extracted-ui/hud/frm_ActionLog_Thumbnail_Frame.png',
  heroFrame: '/assets/unmatched/extracted-ui/hud/frm_ActionLog_Hero_Frame.png',
};
const LOG_SPRITE = Object.freeze(Object.defineProperties({}, Object.fromEntries(
  Object.entries(LOG_PATHS).map(([key, value]) => [key, { enumerable: true, get: () => resolveUnmatchedImages(value) }]),
)));

const SUBENTRY_KEYS = new Set([
  'log.draw', 'log.damage', 'log.recover', 'log.discard', 'log.cancel',
  'log.combat.damage', 'log.combat.defend', 'log.combat.no_defend',
  'log.combat.cancel.immune', 'log.combat.ignore', 'log.combat.ignore_damage',
  'log.combat.value.mod', 'log.combat.value.lock', 'log.combat.value.locked',
  'log.combat.replace_attack', 'log.attack.boost', 'log.attack.boost.stage',
  'log.maneuver.boost', 'log.move.fog', 'log.door.open', 'log.door.close', 'log.shuffle',
  'log.return_to_hand', 'log.deck.top', 'log.deck.bottom', 'log.deck.shuffle',
  'log.defeat', 'log.eliminate', 'log.rage', 'log.stance', 'log.state.toggle',
  'log.become', 'log.swap', 'log.token.place', 'log.peek', 'log.resurrect',
  'log.gain_action',
]);

const ACTION_HEADER_ICONS = {
  'log.combat.attack': 'combat',
  'log.maneuver.boost': 'maneuver',
  'log.move': 'move',
  'log.scheme.play': 'scheme',
};

function heroAvatarSprite(deckId) {
  const key = String(deckId ?? '').replace(/Deck$/, '');
  return resolveUnmatchedImages(`/assets/unmatched/extracted-ui/avatars/avatar_${key || 'None'}.png`);
}

function cardArtPath(card) {
  if (!card) return null;
  const img = card.image || card.artwork;
  if (img && img.startsWith('./assets/')) return resolveUnmatchedImages(img.replace('./assets/', '/assets/unmatched/'));
  if (img && img.startsWith('./')) return img;
  const cid = card.cardId ?? card.id;
  return cid ? resolveUnmatchedImages(`/assets/unmatched/cards/${cid}.png`) : null;
}

export function resolveActionLogCard(id, match, cardTextIndex, visibleCards = new Map()) {
  if (!id) return null;
  const entity = match?.entitiesById?.get(id);
  const card = entity ?? visibleCards.get(id) ?? cardTextIndex?.get(id);
  if (!card) throw new Error(`日志引用的卡牌不存在：${id}`);
  return card;
}

function buildEntryRichHtml(entry, ctx) {
  const { match, cardTextIndex, locale, t, escapeHtml, cardTitle, playerName, localizedFighter, displayCardName } = ctx;
  const eventLabel = t(entry.key) || t('log.event');
  const tokens = [];
  if (entry.playerId) tokens.push(`<b>${escapeHtml(playerName(entry.playerId))}</b>`);
  if (entry.fighterId) {
    const ent = match?.entitiesById?.get(entry.fighterId);
    const fn = localizedFighter(ent?.archId ?? ent?.name ?? entry.fighterId);
    tokens.push(`<b>${escapeHtml(fn)}</b>`);
  }
  if (entry.targetFighterId) {
    const targetEnt = match?.entitiesById?.get(entry.targetFighterId);
    tokens.push(`vs <b>${escapeHtml(localizedFighter(targetEnt?.archId ?? entry.targetFighterId))}</b>`);
  }
  const cId = entry.cardId ?? entry.boostCardId ?? entry.attackCardId;
  if (cId) {
    const cName = displayCardName(cId);
    tokens.push(`<b class="al-card-ref">${escapeHtml(cName)}</b>`);
  }
  if (entry.from !== undefined && entry.to !== undefined) {
    tokens.push(escapeHtml(t('log.moveRange', entry)));
  } else if (entry.spaceIndex !== undefined) {
    tokens.push(escapeHtml(t('log.space', { index: entry.spaceIndex })));
  }
  if (entry.amount !== undefined) tokens.push(escapeHtml(t('log.amount', entry)));
  if (entry.damage !== undefined) tokens.push(`<b class="al-dmg">${escapeHtml(t('log.damageAmount', entry))}</b>`);
  if (entry.winnerPlayerIds?.length) {
    tokens.push(`<b>${escapeHtml(t('log.winners', { winners: entry.winnerPlayerIds.map(playerName).join(', ') }))}</b>`);
  }
  const detail = tokens.length ? ` ${tokens.join(' · ')}` : '';
  return `<span class="al-event-name">${escapeHtml(eventLabel)}</span>${detail}`;
}

/**
 * 渲染原版 scroll_ActionLog_Panel 结构化日志与弃牌堆查看区。
 */
export function renderActionLogDrawer(ctx) {
  const {
    els, snap, t, escapeHtml, playerName, cardTextIndex,
  } = ctx;

  // 头部标题随当前语言更新
  const headerTitle = els.sideDrawer.querySelector('.al-header-title');
  if (headerTitle) headerTitle.textContent = t('log.actionLogTitle');

  // 结构化对局日志流（SectionHeader / PlayerTurnHeader / ActionHeader / Entry-Hero / Entry / Subentry）
  const logs = [...(snap.logs ?? [])];
  const oldTop = els.logBox.scrollTop;
  const atEnd = !els.logBox.childElementCount || oldTop + els.logBox.clientHeight >= els.logBox.scrollHeight - 3;
  els.logBox.replaceChildren();
  let lastTurnHeader = null;
  let inCombat = false;

  const nodes = [];
  for (const entry of logs) {
    if (entry.key === 'log.setup.superheader') {
      const el = document.createElement('div');
      el.className = 'al-row al-section-header';
      el.innerHTML = `<div class="al-section-bg"></div><div class="al-section-text">${escapeHtml(t('log.sectionSetup'))}</div>`;
      nodes.push(el);
      continue;
    }

    if (entry.key === 'log.turn.start') {
      inCombat = false;
      const turnPl = snap.players.find(pl => pl.id === entry.playerId) ?? snap.players[0];
      const turnKey = `${entry.turn}:${turnPl.id}`;
      if (lastTurnHeader !== turnKey) {
        lastTurnHeader = turnKey;
        const row = document.createElement('div');
        row.className = 'al-row al-player-turn-header';
        row.innerHTML = `
          <div class="al-turn-backer"></div>
          <div class="al-turn-avatar">
            <div class="al-avatar-mask"><img class="al-avatar-img" src="${heroAvatarSprite(turnPl.deckId)}" alt="" /></div>
            <img class="al-avatar-frame" src="${LOG_SPRITE.heroFrame}" alt="" />
          </div>
          <div class="al-turn-title">${escapeHtml(t('log.playerTurnHeader', { player: playerName(turnPl.id) }))} <span class="al-turn-num">(${escapeHtml(t('log.sectionTurn', { turn: entry.turn ?? snap.turnNumber }))})</span></div>
        `;
        nodes.push(row);
      }
      continue;
    }

    if (entry.key === 'log.combat.attack') {
      if (!inCombat) {
        inCombat = true;
        const sec = document.createElement('div');
        sec.className = 'al-row al-section-header al-section-combat';
        sec.innerHTML = `<div class="al-section-bg"></div><div class="al-section-text">${escapeHtml(t('log.sectionCombat'))}</div>`;
        nodes.push(sec);
      }
    } else if (entry.key === 'log.gameover' || entry.key === 'log.move' || entry.key === 'log.scheme.play') {
      if (inCombat && entry.key !== 'log.combat.damage') inCombat = false;
    }

    const richHtml = buildEntryRichHtml(entry, ctx);
    const cId = entry.cardId ?? entry.boostCardId ?? entry.attackCardId;
    const cardObj = resolveActionLogCard(cId, ctx.match, cardTextIndex, ctx.visibleCards);

    if (ACTION_HEADER_ICONS[entry.key]) {
      const row = document.createElement('div');
      row.className = 'al-row al-entry-action-header';
      row.innerHTML = `
        <div class="al-action-icon-wrap">
          <img class="al-action-icon" src="${LOG_SPRITE[ACTION_HEADER_ICONS[entry.key]]}" alt="" />
        </div>
        <div class="al-entry-text">${richHtml}</div>
      `;
      nodes.push(row);
    } else if (cardObj) {
      const row = document.createElement('div');
      row.className = `al-row al-entry-hero${SUBENTRY_KEYS.has(entry.key) ? ' al-is-sub' : ''}`;
      const art = cardArtPath(cardObj);
      row.innerHTML = `
        <div class="al-card-thumb">
          <img class="al-card-thumb-img" src="${escapeHtml(art)}" alt="" />
          <img class="al-card-thumb-frame" src="${LOG_SPRITE.thumbFrame}" alt="" />
        </div>
        <div class="al-entry-text">${richHtml}</div>
      `;
      nodes.push(row);
    } else if (SUBENTRY_KEYS.has(entry.key)) {
      const row = document.createElement('div');
      row.className = 'al-row al-subentry';
      row.innerHTML = `
        <img class="al-bullet-icon" src="${LOG_SPRITE.bullet}" alt="" />
        <div class="al-entry-text">${richHtml}</div>
      `;
      nodes.push(row);
    } else {
      const row = document.createElement('div');
      row.className = 'al-row al-entry';
      row.innerHTML = `
        <img class="al-bullet-icon" src="${LOG_SPRITE.bullet}" alt="" />
        <div class="al-entry-text">${richHtml}</div>
      `;
      nodes.push(row);
    }
  }

  // 默认按时间顺序展示并滚动至最新一条（保留 log-line class 兼容测试选择）
  for (const node of nodes) {
    node.classList.add('log-line');
    els.logBox.appendChild(node);
  }
  els.logBox.scrollTop = atEnd ? els.logBox.scrollHeight : oldTop;
  updateActionLogScrollbar(els);
}

export function updateActionLogScrollbar({ logBox, sideDrawer }) {
  const slider = sideDrawer.querySelector('.al-slider');
  if (!slider) return;
  const sync = () => {
    const max = Math.max(0, logBox.scrollHeight - logBox.clientHeight);
    slider.max = max;
    slider.value = logBox.scrollTop;
    slider.hidden = max === 0;
  };
  slider.oninput = () => { logBox.scrollTop = slider.valueAsNumber; };
  logBox.onscroll = sync;
  sync();
}
