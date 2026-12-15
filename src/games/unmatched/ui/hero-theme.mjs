import { resolveUnmatchedImages } from './asset-urls.mjs';
import { defaultLocale, fighterName, uiText } from './locales.mjs';

/**
 * Extensible hero/card asset resolver for Unmatched Web Edition.
 * Custom heroes added to data/decks.json can register overrides here or fall back automatically.
 */

const BUILTIN_HERO_KEYS = new Set([
  'KingArthur',
  'Medusa',
  'Alice',
  'Bigfoot',
  'Sinbad',
  'RobinHood',
  'InvisibleMan',
  'JekyllAndHyde',
  'Dracula',
  'SherlockHolmes',
  'LittleRed',
  'Beowulf',
  'BruceLee',
  'MuhammadAli',
]);


export const CUSTOM_HERO_THEMES = {};

export function heroKeyForDeck(deckId) {
  return String(deckId ?? '').replace(/Deck$/, '');
}

export function resolveHeroAssets(deckId) {
  if (CUSTOM_HERO_THEMES[deckId]) {
    return { key: heroKeyForDeck(deckId), hasNative: false, ...CUSTOM_HERO_THEMES[deckId] };
  }
  const key = heroKeyForDeck(deckId);
  const hasNative = BUILTIN_HERO_KEYS.has(key);
  return {
    key,
    hasNative,
    hudBacker: hasNative ? resolveUnmatchedImages(`/assets/unmatched/verified-hud/${key}/backer.png`) : null,
    hudPortrait: hasNative ? resolveUnmatchedImages(`/assets/unmatched/verified-hud/${key}/portrait.png`) : null,
    hudPhonePortrait: hasNative ? resolveUnmatchedImages(`/assets/unmatched/ui-sprites/avatar_HUD_Phone_${key === 'Bigfoot' ? 'BigFoot' : key}.png`) : null,
    tracker: hasNative ? resolveUnmatchedImages(`/assets/unmatched/ui-sprites/playerHUD_Tracker_${key}.png`) : null,
    timerBacker: hasNative ? resolveUnmatchedImages(`/assets/unmatched/ui-sprites/playerHUD_Backer_Timer_${key}.png`) : null,
    largeAvatar: hasNative ? resolveUnmatchedImages(`/assets/unmatched/stinger-avatars/avatar_Large_${key}.png`) : resolveUnmatchedImages(`/assets/unmatched/avatars/avatar_HUD_${key}.png`),
    hudBar: hasNative ? resolveUnmatchedImages(`/assets/unmatched/playmat/${key}/hud_bar.png`) : resolveUnmatchedImages('/assets/unmatched/playmat/KingArthur/hud_bar.png'),
    emblemDiamond: hasNative ? resolveUnmatchedImages(`/assets/unmatched/playmat/${key}/emblem_diamond.png`) : resolveUnmatchedImages('/assets/unmatched/playmat/KingArthur/emblem_diamond.png'),
    heroSplash: hasNative ? resolveUnmatchedImages(`/assets/unmatched/playmat/${key}/hero_splash.png`) : resolveUnmatchedImages(`/assets/unmatched/avatars/avatar_HUD_${key}.png`),
    cardBack: resolveUnmatchedImages(`/assets/unmatched/card-backs/${deckId}.png`),
  };
}

export function avatarUrlForFighter(archId, fighterId = '') {
  const short = (archId ?? '').split('.').pop();
  if (short === 'TheJackalope') return resolveUnmatchedImages('/assets/unmatched/avatars/avatar_HUD_TheJackolope.png');
  if (short === 'TheHuntsman') return resolveUnmatchedImages('/assets/unmatched/avatars/avatar_HUD_Huntsman.png');
  if (short === 'DrJekyll' || short === 'MrHyde') return resolveUnmatchedImages('/assets/unmatched/avatars/avatar_HUD_JekyllAndHyde.png');
  if (short === 'Sister') {
    const m = String(fighterId).match(/(\d+)$/);
    const idx = ((m ? Number(m[1]) : 1) % 3) + 1;
    return resolveUnmatchedImages(`/assets/unmatched/avatars/avatar_HUD_Sister${idx}.png`);
  }
  return resolveUnmatchedImages(`/assets/unmatched/avatars/avatar_HUD_${short}.png`);
}

export function typeIconUrl(entityName, playAsDefense = false) {
  if (entityName === 'Attack') return resolveUnmatchedImages('/assets/unmatched/ui/icon_CardType_Attack.png');
  if (entityName === 'Defense' || playAsDefense) return resolveUnmatchedImages('/assets/unmatched/ui/icon_CardType_Defense.png');
  if (entityName === 'Versatile') return resolveUnmatchedImages('/assets/unmatched/ui/icon_CardType_AttackDefense.png');
  return resolveUnmatchedImages('/assets/unmatched/ui/icon_CardType_Scheme.png');
}

export function basketEmblemUrl(tags = []) {
  if (tags.includes('trio')) return resolveUnmatchedImages('/assets/unmatched/ui/CardEmblem_trio.png');
  if (tags.includes('wolfsbane')) return resolveUnmatchedImages('/assets/unmatched/ui/CardEmblem_wolfsbane.png');
  if (tags.includes('blade')) return resolveUnmatchedImages('/assets/unmatched/ui/CardEmblem_blade.png');
  if (tags.includes('pelt')) return resolveUnmatchedImages('/assets/unmatched/ui/CardEmblem_pelt.png');
  return null;
}

export function heroStatusEmblems(status, archId = '', topDiscardTags = [], locale = defaultLocale) {
  const out = [];
  const short = (archId ?? '').split('.').pop();
  if (short === 'DrJekyll') out.push({ src: resolveUnmatchedImages('/assets/unmatched/ui/HeroEmblem_drjekyll.png'), tip: fighterName(short, locale) });
  if (short === 'MrHyde') out.push({ src: resolveUnmatchedImages('/assets/unmatched/ui/HeroEmblem_mrhyde.png'), tip: fighterName(short, locale) });
  if (status?.big === true) out.push({ src: resolveUnmatchedImages('/assets/unmatched/ui/HeroEmblem_big.png'), tip: uiText('ui.formBig', locale) });
  if (status?.big === false) out.push({ src: resolveUnmatchedImages('/assets/unmatched/ui/HeroEmblem_small.png'), tip: uiText('ui.formSmall', locale) });
  if (status?.butterfly === true) out.push({ src: resolveUnmatchedImages('/assets/unmatched/ui/HeroEmblem_butterfly.png'), tip: uiText('ui.stanceButterfly', locale) });
  if (status?.butterfly === false) out.push({ src: resolveUnmatchedImages('/assets/unmatched/ui/HeroEmblem_bee.png'), tip: uiText('ui.stanceBee', locale) });
  if (status?.vanished) out.push({ src: resolveUnmatchedImages('/assets/unmatched/avatars/playerHUD_Emblem_Vanished_InvisibleMan.png'), tip: uiText('ui.vanished', locale) });
  if (status?.movesBetweenFog) out.push({ src: resolveUnmatchedImages('/assets/unmatched/avatars/playerHUD_Emblem_Fog_InvisibleMan.png'), tip: uiText('ui.movesBetweenFog', locale) });
  if (short === 'LittleRed') {
    const bUrl = topDiscardTags.includes('trio') ? resolveUnmatchedImages('/assets/unmatched/ui/HeroEmblem_trio.png')
      : topDiscardTags.includes('wolfsbane') ? resolveUnmatchedImages('/assets/unmatched/ui/HeroEmblem_wolfsbane.png')
        : topDiscardTags.includes('blade') ? resolveUnmatchedImages('/assets/unmatched/ui/HeroEmblem_blade.png')
          : topDiscardTags.includes('pelt') ? resolveUnmatchedImages('/assets/unmatched/ui/HeroEmblem_pelt.png') : null;
    if (bUrl) out.push({ src: bUrl, tip: uiText('ui.basketItems', locale, { items: new Intl.ListFormat(locale).format(topDiscardTags) }) });
  }
  return out;
}
