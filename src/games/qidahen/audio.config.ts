import type { QidahenBattleRolls } from './domain/types';
import type { GameAudioConfig } from '../../lib/audio/types';

export const QIDAHEN_SOUNDS = {
    place: 'token.decks_and_cards_sound_fx_pack.token_place_soft_001',
    dice: 'dice.decks_and_cards_sound_fx_pack.few_dice_roll_001',
    roll: 'dice.decks_and_cards_sound_fx_pack.few_dice_roll_005',
    blast: 'combat.explosives_sound_fx_pack.realistic.dynamite_close_001',
    steel: 'combat.general.khron_studio_fight_fury_vol_1_assets.sword_hit.weapswrd_sword_hit_01',
    paper: 'ambient.khron_studio_sound_of_survival_vol_1_assets.inventory.moving_items.moving_paper_in_inventory.paprmisc_moving_paper_in_inventory_01_krst',
    take: 'card.handling.decks_and_cards_sound_fx_pack.card_take_001',
} as const;

const WIN_KEY = 'stinger.mini_games_sound_effects_and_music_pack.stinger.stgr_action_win';
const LOSE_KEY = 'stinger.mini_games_sound_effects_and_music_pack.stinger.stgr_action_lose';

const BGM_NORMAL_KEY = 'bgm.ethereal.ethereal_music_pack.luminesce_rt_4.ethereal_luminesce_main';
const BGM_BATTLE_KEY = 'bgm.ethereal.ethereal_music_pack.luminesce_rt_4.ethereal_luminesce_intensity_2';

/** 只有实际参战的骰组能触发炮响。领域结算早于动画，不能在结算事件里预播。 */
export function battleCue(stage: QidahenBattleRolls['stages'][number], cue: 'roll' | 'strike') {
    const dice = [...stage.attackerRolls, ...stage.defenderRolls];
    if (!dice.length) return null;
    if (cue === 'roll') return dice.length === 1 ? QIDAHEN_SOUNDS.dice : QIDAHEN_SOUNDS.roll;
    if (stage.phase === 'artillery' && dice.some((die) => die.troopKind === 'artillery')) return QIDAHEN_SOUNDS.blast;
    return stage.attackerDamage + stage.defenderDamage > 0 ? QIDAHEN_SOUNDS.steel : null;
}

const PAPER_EVENTS = new Set([
    'PAYMENT_CARD_SELECTED',
    'HAND_LIMIT_DISCARD_CARD_SELECTED',
    'GAO_DI_DISPATCH_CARD_SELECTED',
    'SUN_YUANHUA_TECH_CARD_SELECTED',
    'SCENARIO_VOTE_CAST',
]);
const PLACEMENT_EVENTS = new Set([
    'REGION_SELECTED',
    'WHEEL_MOVE_EXECUTED',
    'WHEEL_RECRUIT_TRAIN_CHOICE_RESOLVED',
    'INTERNAL_DISPATCH_RESOLVED',
    'RECRUIT_CHOICE_RESOLVED',
    'MA_SHI_TRADE_CHOICE_RESOLVED',
    'KHAN_EDICT_CHOICE_RESOLVED',
    'DIPLOMACY_CHOICE_RESOLVED',
    'DRIVE_TIGER_CONSENT_RESOLVED',
    'SCENARIO_CHARACTER_CHOICE_RESOLVED',
    'SCENARIO_ARMAMENT_CHOICE_RESOLVED',
]);

type QidahenAudioCtx = {
    turnPhase?: string;
    battleActive?: boolean;
    isGameOver: boolean;
    isWinner?: boolean;
};

export const QIDAHEN_AUDIO_CONFIG: GameAudioConfig = {
    criticalSounds: [...Object.values(QIDAHEN_SOUNDS), WIN_KEY, LOSE_KEY],
    bgm: [
        {
            key: BGM_NORMAL_KEY,
            name: 'Luminesce',
            src: '',
            volume: 0.5,
            category: { group: 'bgm', sub: 'battle' },
        },
        {
            key: BGM_BATTLE_KEY,
            name: 'Luminesce (Intense)',
            src: '',
            volume: 0.5,
            category: { group: 'bgm', sub: 'battle_intense' },
        },
    ],
    bgmGroups: {
        normal: [BGM_NORMAL_KEY],
        battle: [BGM_BATTLE_KEY],
    },
    feedbackResolver: (event, context) => {
        // 服务器已进入下个行动时，当前玩家可能还在看骰子。只播放眼前的战斗。
        if ((context.ctx as QidahenAudioCtx | undefined)?.battleActive) return null;
        if (PAPER_EVENTS.has(event.type)) return QIDAHEN_SOUNDS.paper;
        if (PLACEMENT_EVENTS.has(event.type)) return QIDAHEN_SOUNDS.place;
        if (event.type === 'SELECTED_ACTION_EXECUTED') return QIDAHEN_SOUNDS.take;
        return null;
    },
    bgmRules: [
        {
            when: (context) => {
                const { turnPhase } = context.ctx as QidahenAudioCtx;
                return turnPhase === 'resolve-pending' || turnPhase === 'post-battle-decision';
            },
            key: BGM_BATTLE_KEY,
            group: 'battle',
        },
        {
            when: () => true,
            key: BGM_NORMAL_KEY,
            group: 'normal',
        },
    ],
    stateTriggers: [
        {
            condition: (prev, next) => {
                const prevOver = (prev.ctx as QidahenAudioCtx).isGameOver;
                const nextOver = (next.ctx as QidahenAudioCtx).isGameOver;
                return !prevOver && !!nextOver;
            },
            resolveSound: (_prev, next) => {
                const { isWinner } = next.ctx as QidahenAudioCtx;
                if (isWinner === undefined) {
                    return null;
                }
                return isWinner ? WIN_KEY : LOSE_KEY;
            },
        },
    ],
};

export default QIDAHEN_AUDIO_CONFIG;
