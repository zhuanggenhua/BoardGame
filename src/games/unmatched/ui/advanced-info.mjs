import { resolveUnmatchedImages } from './asset-urls.mjs';
import { image, extracted } from './ingame-prefabs.mjs';
import { heroKeyForDeck, avatarUrlForFighter, resolveHeroAssets } from './hero-theme.mjs';
import { getLocaleStrings, uiText } from './locales.mjs';
import { renderBackdropLayers, renderBackBtn, renderFooterBar, syncStageScale } from './unity-stage.mjs';

// prompt_AdvancedInfo / -Phone in fa8e28ad; own this surface instead of the playmat controller.
export function renderAdvancedInfo({ root, snap, viewer, playerId, tab, locale, t, localizedFighter, cardElement, gameData, onOpen, escapeHtml }) {
  const p = snap.players.find(player => player.id === playerId);
  if (!p) return;
  let panel = root.querySelector('#advanced-info');
  if (!panel) {
    panel = document.createElement('dialog');
    panel.id = 'advanced-info';
    panel.className = 'advanced-info';
    panel.dataset.prefab = 'prompt_AdvancedInfo';
    const resize = new ResizeObserver(() => syncStageScale(panel));
    panel.onclose = () => {
      resize.disconnect();
      panel.remove();
    };
    root.querySelector('.playmat-root').append(panel);
    resize.observe(panel);
  }
  const title = localizedFighter(heroKeyForDeck(p.deckId));
  panel.setAttribute('aria-label', title);
  const pages = document.createElement('nav');
  pages.className = 'advanced-tabs';
  const activeArt = (name, footer = false) =>
    extracted('advanced_info', 'frm_TabActive_AdvancedInfo' + name + (footer ? '_Footer' : ''));
  const edge = (name, footer) => image(activeArt(name, footer), 'advanced-extension');

  const pageNames = { hero: 'Hero', deck: 'Deck', hand: 'Hand', discard: 'Discard' };
  for (const key of Object.keys(pageNames)) {
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('aria-pressed', String(key === tab));
    button.textContent = t('phase.' + key);
    button.onclick = () => onOpen(playerId, key);
    pages.append(button);
  }
  pages.prepend(image(activeArt(pageNames[tab]), 'advanced-tab-art'));
  const view = document.createElement('section');
  view.className = 'advanced-content';
  view.dataset.tab = tab;
  view.dataset.prefab = 'scrollview_Default';
  view.tabIndex = 0;
  view.setAttribute('aria-label', t('phase.' + tab));
  const footer = document.createElement('footer');
  footer.className = 'advanced-footer';
  footer.append(edge('XtendLeft', true), image(activeArt(pageNames[tab], true), 'advanced-footer-art'), edge('XtendRight', true));
  const closeHost = document.createElement('div');
  closeHost.innerHTML = resolveUnmatchedImages(renderBackBtn('close-info', t('button.close'), { x: 113, y: 981, escapeHtml }));
  const close = closeHost.firstElementChild;
  close.onclick = () => panel.close();
  if (tab === 'hero') {
    const key = heroKeyForDeck(p.deckId);
    view.append(image(resolveUnmatchedImages(`/assets/unmatched/stinger-avatars/avatar_Large_${key}.png`), 'advanced-hero-art'));
    if (p.fighters.some(f => !f.isHero)) view.append(image(resolveUnmatchedImages(`/assets/unmatched/extracted-ui/banners/sidekick_Art_${key}.png`), 'advanced-sidekick-art'));
    const fighterList = document.createElement('div');
    fighterList.className = 'advanced-fighter-list';
    const fighters = p.fighters.filter(f => f.isHero || f.inPlay || f.defeated);
    const abilityPanel = document.createElement('article');
    abilityPanel.className = 'advanced-hero-card';
    abilityPanel.dataset.prefab = 'unitView_Hero_AdvancedInfo';
    const emblem = resolveUnmatchedImages('/assets/unmatched/extracted-ui/game_config/frm_PlayerAbilityInfo_Icon.png');
    const abilityIcon = document.createElement('div');
    abilityIcon.className = 'advanced-ability-emblem';
    abilityIcon.append(image(emblem, 'advanced-ability-frame'),
      image(resolveUnmatchedImages(`/assets/unmatched/extracted-ui/game_config/configPlayerIcon_${key}.png`), 'advanced-ability-portrait'));
    abilityPanel.append(abilityIcon);
    const buildFighterBanner = members => {
      const fighter = members[0];
      const banner = document.createElement('div');
      banner.className = 'advanced-fighter-banner';
      const bar = resolveHeroAssets(p.deckId).hudBar;
      if (bar) banner.style.backgroundImage = `url("${bar}")`;
      const heading = document.createElement('strong');
      heading.textContent = localizedFighter(fighter.archId) + (members.length > 1 ? ` ×${members.length}` : '');
      const stats = document.createElement('span');
      const range = fighter.attackType === 1 ? uiText('fe.melee', locale) : fighter.attackType === 2 ? uiText('fe.ranged', locale) : '';
      const healthCounts = new Map();
      for (const member of members) {
        const health = member.health + '/' + member.maxHealth;
        healthCounts.set(health, (healthCounts.get(health) ?? 0) + 1);
      }
      const health = [...healthCounts].map(([value, count]) => value + (count > 1 ? ` ×${count}` : '')).join(' · ');
      stats.textContent = [health, range, t('ui.moveValue') + ' ' + fighter.move].filter(Boolean).join(' · ');
      banner.append(heading, stats);
      return banner;
    };
    const heroes = document.createElement('div');
    heroes.className = 'advanced-fighter-side advanced-heroes';
    const sidekicks = document.createElement('div');
    sidekicks.className = 'advanced-fighter-side advanced-sidekicks';
    const groups = new Map();
    for (const fighter of fighters) {
      const members = groups.get(fighter.archId) ?? [];
      members.push(fighter);
      groups.set(fighter.archId, members);
    }
    for (const members of groups.values()) {
      const fighter = members[0];
      (fighter.isHero ? heroes : sidekicks).append(buildFighterBanner(members));
      const ability = document.createElement('p');
      ability.innerHTML = getLocaleStrings(locale).fighterAbilities[fighter.name] ?? '';
      if (ability.textContent.trim()) abilityPanel.append(ability);
    }
    fighterList.append(heroes, abilityPanel, sidekicks);
    view.append(fighterList);
  } else {
    const hidden = tab === 'hand' && p.id !== viewer;
    if (hidden) view.append(t('phase.hiddenHand') + ' · ' + p.handCount);
    const cards = tab === 'deck' ? gameData.getDeck(p.deckId).cards : (hidden ? p.knownHand : p[tab]);
    const handCounts = new Map();
    for (const card of p.id === viewer ? p.hand : p.knownHand) {
      const id = card.cardId ?? card.id;
      handCounts.set(id, (handCounts.get(id) ?? 0) + 1);
    }
    for (const card of cards ?? []) {
      const id = card.cardId ?? card.id;
      const copies = tab === 'deck' ? card.count : 1;
      for (let i = 0; i < copies; i++) {
        const tile = document.createElement('article');
        tile.className = 'advanced-card-tile';
        tile.append(cardElement(card));
        if (tab === 'deck' && i < (handCounts.get(id) ?? 0)) {
          tile.classList.add('advanced-card-in-hand');
          const badge = document.createElement('span');
          badge.className = 'advanced-hand-badge';
          badge.textContent = 'HAND';
          tile.append(badge);
        }
        view.append(tile);
      }
    }
    if (tab === 'discard') {
      for (const fighter of p.fighters.filter(f => f.defeated)) {
        const chip = document.createElement('div');
        chip.className = 'defeated-chip';
        chip.append(image(avatarUrlForFighter(fighter.archId, fighter.id), ''),
          t('ui.defeatedFighter', { fighter: localizedFighter(fighter.archId) }));
        view.append(chip);
      }
    }
    if (!view.childNodes.length) {
      const empty = document.createElement('p');
      empty.className = 'advanced-empty';
      empty.textContent = locale.startsWith('zh') ? '暂无卡牌' : 'No cards';
      view.append(empty);
    }
  }
  const stage = document.createElement('div');
  stage.className = 'u-stage advanced-stage';
  stage.innerHTML = resolveUnmatchedImages(renderBackdropLayers() + renderFooterBar());
  stage.append(pages, view, footer, close);
  panel.replaceChildren(stage);
  syncStageScale(panel);
  if (!panel.open) panel.showModal();
}
