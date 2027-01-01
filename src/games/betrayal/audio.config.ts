import { resolveInventoryEffectId } from './possessionEffects';
import type { BetrayalUseEffectSeed } from './scenarioConfig';
import type { AudioEvent, AudioRuntimeContext, GameAudioConfig, SoundKey } from '../../lib/audio/types';
import type { BetrayalCore } from './game';
import { resolveBetrayalRoomSoundSurface, type BetrayalRoomSoundSurface } from './roomSurfaceConfig';

// Keep the original library IDs for provenance, without overriding shared sounds.
export const manorSources: Record<string, string> = {};
const sounds: NonNullable<GameAudioConfig['sounds']> = {};
function foley(source: string): SoundKey {
    const name = source.slice(source.lastIndexOf('.') + 1);
    const key = 'betrayal.' + name;
    if (manorSources[key] && manorSources[key] !== source) throw new Error('Duplicate foley ID ' + key);
    manorSources[key] = source;
    sounds[key] = { src: 'betrayal/foley/' + name + '.ogg' };
    return key;
}

export const MANOR_SFX = {
    rotate: foley('ambient.khron_studio_sound_of_survival_vol_1_assets.crafting.crafting_stone_item.rockmisc_crafting_stone_item_01_krst'),
    flip: foley('card.handling.decks_and_cards_sound_fx_pack.card_take_002'),
    place: foley('card.handling.decks_and_cards_sound_fx_pack.card_placing_001'),
    open: foley('ambient.khron_studio_sound_of_survival_vol_1_assets.home.doors.wood_door.open_wood_door.doorwood_open_wood_door_03_krst'),
    monster: foley('ambient.khron_studio_sound_of_survival_vol_1_assets.crafting.crafting_stone_item.rockmisc_crafting_stone_item_05_krst'),
    damage: foley('combat.general.fight_fury_vol_2.body_hitting_the_ground_with_blood.fghtbf_body_hitting_the_ground_with_blood_01_krst'),
    death: foley('ambient.khron_studio_sound_of_survival_vol_1_assets.enviroment.tree.tree_hit_when_falling.vegetree_tree_hit_when_falling_01_krst'),
    gain: foley('card.fx.decks_and_cards_sound_fx_pack.fx_magic_deck_001'),
    loss: foley('ambient.khron_studio_sound_of_survival_vol_1_assets.inventory.moving_items.moving_cloth_in_inventory.clothmisc_moving_cloth_in_inventory_01_krst'),
    win: foley('card.fx.decks_and_cards_sound_fx_pack.fx_magic_deck_002'),
    lose: foley('ambient.khron_studio_sound_of_survival_vol_1_assets.enviroment.rock.rockcrsh_break_rock_02_krst'),
    stone: foley('ambient.khron_studio_sound_of_survival_vol_1_assets.enviroment.rock.rockcrsh_break_rock_01_krst'),
    shatter: foley('ambient.khron_studio_sound_of_survival_vol_1_assets.construction.demolition_objects.demolition_rock_wood_object.destrcrsh_demolition_rock_wood_object_01_krst'),
    mirror: foley('dark_fantasy_studio.broken_glass.broken_glass_1'),
    hint: foley('ambient.khron_studio_sound_of_survival_vol_1_assets.inventory.moving_items.moving_paper_in_inventory.paprmisc_moving_paper_in_inventory_01_krst'),
    spell: foley('card.fx.decks_and_cards_sound_fx_pack.fx_magic_deck_003'),
} as const satisfies Record<string, SoundKey>;

export const BETRAYAL_TURN_BELL_KEY =
    foley('ui.general.ui_menu_sound_fx_pack_vol.signals.update.update_chime_a');

export const BETRAYAL_HAUNT_KEY =
    foley('system.computers_machinery_sound_fx_pack_vol.foley_and_impacts.rattling.wood_rattling_003');
export const BETRAYAL_GUN_KEY =
    'combat.guns_sound_fx_pack.38_spl_revolver.gunshots.38_spl_revolver_gunshot_a_001';
export const BETRAYAL_ATTACK_KEY =
    foley('combat.general.mini_games_sound_effects_and_music_pack.body_hit.sfx_body_hit_generic_small_1');
export const BETRAYAL_SCENARIO_PAGE_TURN_KEY =
    foley('foley.analogue_gear_sound_fx_pack_vol.handling.wooden_component_handle_e');
export const BETRAYAL_SELECT_EXPLORER_KEY =
    foley('foley.analogue_gear_sound_fx_pack_vol.audio_devices.handheld_radio_buttons_a');
export const BETRAYAL_CONFIRM_EXPLORER_KEY =
    foley('foley.analogue_gear_sound_fx_pack_vol.triggers.spring_button_a');
export const BETRAYAL_START_SCENARIO_KEY =
    foley('foley.analogue_gear_sound_fx_pack_vol.misc_items.rattle_latch_a');
export const BETRAYAL_USE_POSSESSION_KEY =
    foley('foley.analogue_gear_sound_fx_pack_vol.handling.rubber_component_handle_c');
export const BETRAYAL_USE_HOLY_WATER_POSSESSION_KEY =
    foley('ambient.water_sound_fx_pack_vol.designed.water_ball_spell_small');
export const BETRAYAL_REROLL_KEY =
    foley('dice.decks_and_cards_sound_fx_pack.dice_handling_001');
export const BETRAYAL_DICE_ROLL_KEYS = [
    foley('dice.decks_and_cards_sound_fx_pack.few_dice_roll_001'),
    foley('dice.decks_and_cards_sound_fx_pack.few_dice_roll_005'),
] as const satisfies readonly SoundKey[];
export const BETRAYAL_DICE_MANY_ROLL_KEY =
    foley('dice.decks_and_cards_sound_fx_pack.dice_roll_velvet_001');
export const BETRAYAL_EVENT_CHOICE_KEY =
    foley('foley.analogue_gear_sound_fx_pack_vol.triggers.spring_button_d');
export const BETRAYAL_ROOM_EFFECT_KEY =
    foley('foley.analogue_gear_sound_fx_pack_vol.misc_items.rattle_twist');
export const BETRAYAL_TRADE_KEY =
    foley('foley.analogue_gear_sound_fx_pack_vol.handling.wooden_component_handle_a');
export const BETRAYAL_LOOT_CORPSE_KEY =
    foley('foley.analogue_gear_sound_fx_pack_vol.handling.handling_metal_equipment_b');
export const BETRAYAL_END_TURN_KEY =
    foley('foley.analogue_gear_sound_fx_pack_vol.triggers.spring_button_f');
export const BETRAYAL_JACK_LEARNED_KEY =
    foley('foley.analogue_gear_sound_fx_pack_vol.home_media.vhs_player_buttons_pressing_c');
export const BETRAYAL_EXORCISM_STUDIED_KEY =
    foley('ambient.water_sound_fx_pack_vol.designed.water_ball_spell_small');
export const BETRAYAL_EXORCISE_SUCCESS_KEY =
    foley('card.fx.decks_and_cards_sound_fx_pack.fx_dispel_001');
export const BETRAYAL_EXORCISE_FAILURE_KEY =
    foley('ambient.khron_studio_sound_of_survival_vol_1_assets.crafting.crafting_stone_item.rockmisc_crafting_stone_item_08_krst');
export const BETRAYAL_SCENARIO_COMPLETED_KEY = MANOR_SFX.win;

export const BETRAYAL_FOOTSTEP_CARPET_KEYS = [
    foley('footsteps.kenney_impact_sounds.footstep_carpet_000'),
    foley('footsteps.kenney_impact_sounds.footstep_carpet_001'),
] as const satisfies readonly SoundKey[];
export const BETRAYAL_FOOTSTEP_HARD_GROUND_KEYS = [
    foley('footsteps.kenney_impact_sounds.footstep_concrete_000'),
    foley('footsteps.kenney_impact_sounds.footstep_concrete_001'),
] as const satisfies readonly SoundKey[];
export const BETRAYAL_FOOTSTEP_WOOD_KEYS = [
    foley('footsteps.kenney_impact_sounds.footstep_wood_000'),
    foley('footsteps.kenney_impact_sounds.footstep_wood_001'),
] as const satisfies readonly SoundKey[];

/** Generic means neutral hard-ground footsteps; it does not assert a room's material. */
export const BETRAYAL_FOOTSTEP_SOUND_POOLS: Record<BetrayalRoomSoundSurface, readonly SoundKey[]> = {
    carpet: BETRAYAL_FOOTSTEP_CARPET_KEYS,
    wood: BETRAYAL_FOOTSTEP_WOOD_KEYS,
    'hard-ground': BETRAYAL_FOOTSTEP_HARD_GROUND_KEYS,
    generic: BETRAYAL_FOOTSTEP_HARD_GROUND_KEYS,
};

export const BETRAYAL_FOOTSTEP_KEYS: readonly SoundKey[] = [
    ...BETRAYAL_FOOTSTEP_CARPET_KEYS,
    ...BETRAYAL_FOOTSTEP_HARD_GROUND_KEYS,
    ...BETRAYAL_FOOTSTEP_WOOD_KEYS,
];

export function selectBetrayalFootstepKey(roomId: string, visualId: string, variantIndex = 0): SoundKey {
    const surface = resolveBetrayalRoomSoundSurface(roomId, visualId);
    const pool = BETRAYAL_FOOTSTEP_SOUND_POOLS[surface];
    const integerIndex = Number.isFinite(variantIndex) ? Math.trunc(variantIndex) : 0;
    const index = ((integerIndex % pool.length) + pool.length) % pool.length;
    return pool[index];
}

export const BETRAYAL_BGM_PRE_HAUNT_KEY =
    'bgm.horror_music_pack_vol.tip_toe_rt_5.horror_vol9_tip_toe_main';
export const BETRAYAL_BGM_HAUNT_KEY =
    'bgm.horror_music_pack_vol.hostile_hotel_rt_7.horror_vol9_hostile_hotel_main';

type HauntTriggerPayload = {
    hauntTriggered?: boolean;
};

type SuccessPayload = {
    success?: boolean;
};

type PossessionUsedPayload = {
    cardId?: string;
};

type AttackRewardPayload = {
    choice?: 'damage' | 'steal';
};

const POSSESSION_SOUND_BY_CARD_ID: Record<string, SoundKey> = {
    'holy-water': BETRAYAL_USE_HOLY_WATER_POSSESSION_KEY,
};

const resolvePossessionBaseCardId = (cardId: string): string => cardId
    .replace(/-preview-\d+$/, '')
    .replace(/-armory-\d+-\d+$/, '')
    .replace(/-\d+$/, '');

const didTriggerHaunt = (event: AudioEvent): boolean => {
    const payload = event.payload as HauntTriggerPayload | undefined;
    return payload?.hauntTriggered === true;
};

const resolvePossessionSound = (event: AudioEvent) => {
    const payload = event.payload as PossessionUsedPayload | undefined;
    const cardId = payload?.cardId;
    if (!cardId) return BETRAYAL_USE_POSSESSION_KEY;
    return POSSESSION_SOUND_BY_CARD_ID[resolvePossessionBaseCardId(cardId)] ?? BETRAYAL_USE_POSSESSION_KEY;
};

const resolveAttackRewardSound = (event: AudioEvent) => {
    const payload = event.payload as AttackRewardPayload | undefined;
    return payload?.choice === 'steal' ? BETRAYAL_LOOT_CORPSE_KEY : BETRAYAL_ATTACK_KEY;
};

export const BETRAYAL_AUDIO_CONFIG: GameAudioConfig = {
    sounds,
    criticalSounds: [
        ...BETRAYAL_FOOTSTEP_KEYS,
        BETRAYAL_HAUNT_KEY,
        BETRAYAL_ATTACK_KEY, BETRAYAL_GUN_KEY,
        BETRAYAL_SCENARIO_PAGE_TURN_KEY,
        BETRAYAL_SELECT_EXPLORER_KEY,
        BETRAYAL_CONFIRM_EXPLORER_KEY,
        BETRAYAL_START_SCENARIO_KEY,
        BETRAYAL_USE_POSSESSION_KEY,
        BETRAYAL_REROLL_KEY,
        ...BETRAYAL_DICE_ROLL_KEYS,
        BETRAYAL_DICE_MANY_ROLL_KEY,
        BETRAYAL_EVENT_CHOICE_KEY,
        BETRAYAL_ROOM_EFFECT_KEY,
        BETRAYAL_TRADE_KEY,
        BETRAYAL_LOOT_CORPSE_KEY,
        BETRAYAL_END_TURN_KEY,
        BETRAYAL_JACK_LEARNED_KEY,
        BETRAYAL_EXORCISM_STUDIED_KEY,
        BETRAYAL_EXORCISE_SUCCESS_KEY,
        BETRAYAL_EXORCISE_FAILURE_KEY,
        BETRAYAL_SCENARIO_COMPLETED_KEY,
    ],
    warmSounds: [
        ...Object.values(MANOR_SFX).filter(key => key !== MANOR_SFX.win),
        BETRAYAL_USE_HOLY_WATER_POSSESSION_KEY,
    ],
    bgm: [
        {
            key: BETRAYAL_BGM_PRE_HAUNT_KEY,
            name: 'Tip Toe',
            src: '',
            volume: 0.16,
        },
        {
            key: BETRAYAL_BGM_HAUNT_KEY,
            name: 'Hostile Hotel',
            src: '',
            volume: 0.18,
        },
    ],
    bgmGroups: {
        normal: [BETRAYAL_BGM_PRE_HAUNT_KEY],
        battle: [BETRAYAL_BGM_HAUNT_KEY],
    },
    feedbackResolver: (event) => {
        switch (event.type) {
            case 'EXPLORER_SELECTED':
                return BETRAYAL_SELECT_EXPLORER_KEY;
            case 'EXPLORER_CONFIRMED':
                return BETRAYAL_CONFIRM_EXPLORER_KEY;
            case 'SCENARIO_STARTED':
                return BETRAYAL_START_SCENARIO_KEY;
            case 'EXPLORER_MOVED':
            case 'MONSTER_MOVED':
            case 'HELPING_HANDS_TROLL_HAND_MOVED':
                return null;
            case 'ROOM_EXPLORED':
                return didTriggerHaunt(event) ? BETRAYAL_HAUNT_KEY : null;
            case 'EVENT_CHOICE_RESOLVED':
                return didTriggerHaunt(event) ? BETRAYAL_HAUNT_KEY : BETRAYAL_EVENT_CHOICE_KEY;
            case 'EVENT_ROLLED': {
                // The physical tray owns the throw. Only label checks with an explicit rule outcome.
                const result = event.payload as { deathPrevention?: { prevented: boolean }; eventEffect?: BetrayalUseEffectSeed } | undefined;
                if (result?.deathPrevention) return result.deathPrevention.prevented ? MANOR_SFX.gain : BETRAYAL_EXORCISE_FAILURE_KEY;
                const effect = result?.eventEffect;
                if (effect && (effect.mode === 'fixedDamage' || effect.mode === 'generalDamage'
                    || effect.mode === 'generalDamageChoice') && effect.amount > 0) return BETRAYAL_EXORCISE_FAILURE_KEY;
                return null;
            }
            case 'POSSESSION_USED':
                return resolvePossessionSound(event);
            case 'RABBIT_FOOT_USED':
                return null; // The selected die plays this when the reroll actually starts.
            case 'ROOM_EFFECT_USED':
                return BETRAYAL_ROOM_EFFECT_KEY;
            case 'POSSESSION_TRADED':
                return BETRAYAL_TRADE_KEY;
            case 'CORPSE_LOOTED':
                return BETRAYAL_LOOT_CORPSE_KEY;
            case 'TURN_ENDED':
                return BETRAYAL_END_TURN_KEY;
            case 'HAUNT_TRIGGERED':
                return BETRAYAL_HAUNT_KEY;
            case 'HAUNT_ATTACK_RESOLVED':
                // Gunfire is synchronized to the shot after dice settle.
                return resolveInventoryEffectId((event.payload as { weaponCardId?: string } | undefined)?.weaponCardId ?? '') === 'gun'
                    ? null : BETRAYAL_ATTACK_KEY;
            case 'DYNAMITE_ATTACK_RESOLVED':
            case 'MONSTER_DAMAGE_RESOLVED':
            case 'MONSTER_ATTACK_HERO_RESOLVED':
            case 'HELPING_HANDS_TROLL_HAND_ATTACK_RESOLVED':
                return BETRAYAL_ATTACK_KEY;
            case 'BLOOD_FROM_STONE_EXTRA_STONE_CHERUBS_PLACED':
                return MANOR_SFX.stone;
            case 'BLOOD_FROM_STONE_PEEKABOO_RESOLVED':
                return (event.payload as SuccessPayload)?.success ? MANOR_SFX.shatter : MANOR_SFX.damage;
            case 'UPON_REFLECTION_EVENT_HINT_GIVEN':
                return MANOR_SFX.hint;
            case 'UPON_REFLECTION_CURSE_BREAK_ATTEMPTED':
                return (event.payload as { combinationCorrect?: boolean })?.combinationCorrect
                    ? MANOR_SFX.mirror : BETRAYAL_EXORCISE_FAILURE_KEY;
            case 'DAMAGE_ALLOCATION_RESOLVED':
                return MANOR_SFX.damage;
            case 'SCENARIO_CARD_PROPOSED':
            case 'CARD_RESOLUTION_ACKNOWLEDGED':
                return MANOR_SFX.flip;
            case 'MONSTER_TURN_START_RESOLVED':
            case 'HELPING_HANDS_MONSTER_TURN_STARTED':
                return BETRAYAL_HAUNT_KEY;
            case 'MONSTER_MOVEMENT_GROUP_ROLLED':
                return BETRAYAL_REROLL_KEY;
            case 'BLOOD_FROM_STONE_MONSTER_TURN_ENDED':
            case 'HELPING_HANDS_MONSTER_TURN_ENDED':
                return BETRAYAL_END_TURN_KEY;
            case 'HELPING_HANDS_ATTACK_REWARD_RESOLVED':
                return resolveAttackRewardSound(event);
            case 'MUMMY_NAME_STUDIED':
                return (event.payload as SuccessPayload)?.success ? MANOR_SFX.gain : BETRAYAL_EXORCISE_FAILURE_KEY;
            case 'JACK_LEARNED':
                return BETRAYAL_JACK_LEARNED_KEY;
            case 'MUMMY_BANISHMENT_LEARNED':
                return (event.payload as SuccessPayload)?.success ? MANOR_SFX.spell : BETRAYAL_EXORCISE_FAILURE_KEY;
            case 'EXORCISM_STUDIED':
                return BETRAYAL_EXORCISM_STUDIED_KEY;
            case 'JACK_EXORCISED': {
                const payload = event.payload as SuccessPayload | undefined;
                return payload?.success ? BETRAYAL_EXORCISE_SUCCESS_KEY : BETRAYAL_EXORCISE_FAILURE_KEY;
            }
            case 'MUMMY_BANISHED': {
                const payload = event.payload as SuccessPayload | undefined;
                return payload?.success ? BETRAYAL_EXORCISE_SUCCESS_KEY : BETRAYAL_EXORCISE_FAILURE_KEY;
            }
            case 'MUMMY_GIRL_PICKED_UP':
                return BETRAYAL_USE_POSSESSION_KEY;
            case 'MUMMY_GIRL_GIVEN':
            case 'MUMMY_OMEN_GIVEN':
                return BETRAYAL_TRADE_KEY;
            case 'MUMMY_ATTACK_REWARD_RESOLVED':
                return resolveAttackRewardSound(event);
            // The final cue belongs to the visible ending after the last dice review.
            default:
                return null;
        }
    },
    bgmRules: [
        {
            when: (context) => {
                const runtime = context as AudioRuntimeContext<BetrayalCore>;
                return runtime.G.phase === 'haunt' || runtime.G.phase === 'endgame';
            },
            key: BETRAYAL_BGM_HAUNT_KEY,
            group: 'battle',
        },
        {
            when: () => true,
            key: BETRAYAL_BGM_PRE_HAUNT_KEY,
            group: 'normal',
        },
    ],
};

export default BETRAYAL_AUDIO_CONFIG;
