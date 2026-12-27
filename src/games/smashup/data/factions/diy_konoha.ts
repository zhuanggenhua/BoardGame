import type { BaseCardDef, CardDef } from '../../domain/types';
import { SMASHUP_ATLAS_IDS, SMASHUP_FACTION_IDS } from '../../domain/ids';

const FACTION = SMASHUP_FACTION_IDS.DIY_KONOHA;
const CARD_ATLAS = SMASHUP_ATLAS_IDS.DIY_KONOHA_CARDS;
const BASE_ATLAS = SMASHUP_ATLAS_IDS.DIY_KONOHA_BASES;
const cardRef = (index: number) => ({ type: 'atlas' as const, atlasId: CARD_ATLAS, index });
const baseRef = (index: number) => ({ type: 'atlas' as const, atlasId: BASE_ATLAS, index });

// Participation is controlled by the shared implementation status and DIY room settings.
export const DIY_KONOHA_CARDS: CardDef[] = [
    { id: 'diy_konoha_kakashi', type: 'minion', faction: FACTION, name: '旗木卡卡西', nameEn: 'Kakashi Hatake', power: 5, count: 1, abilityTags: ['talent'], activatableAbilities: [{ kind: 'talent', zone: 'board' }], previewRef: cardRef(0) },
    { id: 'diy_konoha_naruto', type: 'minion', faction: FACTION, name: '漩涡鸣人', nameEn: 'Naruto Uzumaki', power: 2, count: 4, abilityTags: ['onPlay'], previewRef: cardRef(1) },
    { id: 'diy_konoha_sasuke', type: 'minion', faction: FACTION, name: '宇智波佐助', nameEn: 'Sasuke Uchiha', power: 3, count: 2, abilityTags: ['talent'], activatableAbilities: [{ kind: 'talent', zone: 'board' }], previewRef: cardRef(2) },
    { id: 'diy_konoha_sakura', type: 'minion', faction: FACTION, name: '春野樱', nameEn: 'Sakura Haruno', power: 2, count: 2, abilityTags: ['ongoing'], previewRef: cardRef(3) },
    { id: 'diy_konoha_ninken', type: 'fusion', faction: FACTION, name: '八忍犬', nameEn: 'Eight Ninja Hounds', count: 1, minionPower: 3, actionSubtype: 'ongoing', actionOngoingTarget: 'minion', actionPlayNeedsMinion: true, actionAbilityTags: ['ongoing'], minionAbilityTags: ['onPlay'], previewRef: cardRef(4) },
    { id: 'diy_konoha_substitution', type: 'action', subtype: 'standard', faction: FACTION, name: '替身术', nameEn: 'Substitution Technique', count: 1, abilityTags: ['onPlay', 'special'], activatableAbilities: [{ kind: 'special', zone: 'hand', window: 'beforeScoring' }], responseWindowTiming: 'beforeScoring', previewRef: cardRef(5) },
    { id: 'diy_konoha_final_valley_battle', type: 'action', subtype: 'standard', faction: FACTION, name: '终末谷之战', nameEn: 'Battle at the Final Valley', count: 1, abilityTags: ['onPlay'], previewRef: cardRef(6) },
    { id: 'diy_konoha_fireball', type: 'action', subtype: 'standard', faction: FACTION, name: '豪火球术', nameEn: 'Great Fireball Technique', count: 1, abilityTags: ['onPlay'], previewRef: cardRef(7) },
    { id: 'diy_konoha_sakura_resolve', type: 'action', subtype: 'standard', faction: FACTION, name: '小樱的决心', nameEn: "Sakura's Resolve", count: 1, abilityTags: ['onPlay'], previewRef: cardRef(8) },
    { id: 'diy_konoha_graffiti', type: 'action', subtype: 'ongoing', faction: FACTION, name: '鸣人的涂鸦', nameEn: "Naruto's Graffiti", ongoingTarget: 'base', playNeedsBase: true, abilityTags: ['ongoing'], count: 1, previewRef: cardRef(9) },
    { id: 'diy_konoha_nine_tails', type: 'action', subtype: 'standard', faction: FACTION, name: '九尾之力', nameEn: 'Power of the Nine-Tails', count: 1, abilityTags: ['onPlay'], previewRef: cardRef(10) },
    { id: 'diy_konoha_ninja_way', type: 'action', subtype: 'special', specialTiming: 'triggered', abilityTags: ['special'], faction: FACTION, name: '这就是我的忍道', nameEn: 'This Is My Ninja Way', count: 1, previewRef: cardRef(11) },
    { id: 'diy_konoha_kunai', type: 'action', subtype: 'ongoing', faction: FACTION, name: '苦无', nameEn: 'Kunai', ongoingTarget: 'minion', playNeedsMinion: true, count: 2, abilityTags: ['ongoing', 'talent'], activatableAbilities: [{ kind: 'talent', zone: 'board', window: 'playCards' }], previewRef: cardRef(12) },
    { id: 'diy_konoha_explosive_tag', type: 'action', subtype: 'ongoing', faction: FACTION, name: '起爆符', nameEn: 'Explosive Tag', ongoingTarget: 'minion', playNeedsMinion: true, count: 1, abilityTags: ['ongoing'], previewRef: cardRef(13) },
];

export const DIY_KONOHA_BASES: BaseCardDef[] = [
    { id: 'base_diy_konoha_final_valley', faction: FACTION, name: '终末谷', nameEn: 'Final Valley', breakpoint: 20, vpAwards: [3, 1, 1], previewRef: baseRef(0) },
    { id: 'base_diy_konoha_village', faction: FACTION, name: '木叶村', nameEn: 'Hidden Leaf Village', breakpoint: 23, vpAwards: [4, 2, 1], previewRef: baseRef(1) },
];
