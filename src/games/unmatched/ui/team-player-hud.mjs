import { resolveUnmatchedImages } from './asset-urls.mjs';

// view_AllyPlayer-Phone / PlayerHUD. Coordinates use the source 226x294
// RectTransform; placement is owned by AllyAnchor, independently of opponents.
export function createTeamPlayerHud(player, snap, { assets, name, relationship, ally, escapeHtml, mountDetails, tracker, applyMaterials }) {
  const hero = player.fighters.find(fighter => fighter.isHero) ?? player.fighters[0];
  const root = document.createElement('article');
  root.className = `team-hud-item source-team-hud ${ally ? 'ally' : 'enemy'}`;
  root.dataset.playerId = player.id;
  root.dataset.prefab = ally ? 'view_AllyPlayer-Phone' : 'view_OpponentPlayer-Phone';
  root.classList.toggle('active-turn', snap.currentPlayerId === player.id);
  root.setAttribute('aria-label', `${relationship} · ${name}`);
  root.title = `${relationship} · ${name}`;
  const stat = (key, icon, value) => `<div class="team-source-stat team-source-${key}"><img src="/assets/unmatched/verified-hud/global/${icon}.png" alt=""/><span>${value}</span></div>`;
  root.innerHTML = resolveUnmatchedImages(`
    <img class="team-source-texture" src="/assets/unmatched/verified-hud/global/playerHUD_Backer_Texture.png" alt=""/>
    <img class="team-source-backer" src="/assets/unmatched/ui-sprites/playerHUD_Backer_Phone_${assets.key}.png" alt=""/>
    <img class="team-source-portrait" src="${assets.hudPhonePortrait}" alt=""/>
    <div class="team-source-name">${escapeHtml(name)}</div>
    <div class="team-source-heart"><img src="/assets/unmatched/verified-hud/global/playerHUD_Health_${ally ? 'White' : 'Black'}.png" alt="HP"/><span>${hero?.health ?? 0}</span></div>
    ${stat('deck', 'icon_DrawDeck', player.deckCount)}
    ${stat('hand', 'icon_Hand', player.handCount)}
    ${stat('move', 'icon_Move', hero?.move ?? 0)}
  `);
  mountDetails(root, player, snap, assets);
  root.append(tracker(player, snap, assets));
  applyMaterials(root, player, hero);
  return root;
}
