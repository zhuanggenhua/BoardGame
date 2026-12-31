import type { QidahenBattleRolls, QidahenCore } from './domain/types';
import type { CampaignStep } from './ui/opponentPlayback';
import type { GameAudioConfig } from '../../lib/audio/types';

export const QIDAHEN_SOUNDS = {
    place: 'token.decks_and_cards_sound_fx_pack.token_place_soft_001',
    dice: 'dice.decks_and_cards_sound_fx_pack.few_dice_roll_001',
    roll: 'dice.decks_and_cards_sound_fx_pack.few_dice_roll_005',
    blast: 'combat.explosives_sound_fx_pack.realistic.dynamite_close_001',
    steel: 'combat.general.khron_studio_fight_fury_vol_1_assets.sword_hit.weapswrd_sword_hit_01',
    paper: 'ambient.khron_studio_sound_of_survival_vol_1_assets.inventory.moving_items.moving_paper_in_inventory.paprmisc_moving_paper_in_inventory_01_krst',
    take: 'card.handling.decks_and_cards_sound_fx_pack.card_take_001',
    play: 'card.handling.decks_and_cards_sound_fx_pack.card_placing_001',
    wood: 'foley.analogue_gear_sound_fx_pack_vol.handling.wooden_component_handle_a',
} as const;

/** 一组同类棋子共用一次实物声。混合帧的印记和木块分别在各自落地时响。 */
export function orderCues(step: CampaignStep, reduced: boolean) {
    const cues: { ratio: number; key: string }[] = [];
    if (step.card) cues.push({ratio: .1, key: QIDAHEN_SOUNDS.play});
    else if (step.hands) cues.push({ratio: .15, key: Object.values(step.hands).some(n => n > 0)
        ? QIDAHEN_SOUNDS.take : QIDAHEN_SOUNDS.paper});
    if (step.stamps?.length) cues.push({ratio: step.stamps.some(s => !s.remove) ? .45 : .55, key: QIDAHEN_SOUNDS.place});
    else if (step.wheelFrom) cues.push({ratio: .25, key: QIDAHEN_SOUNDS.place});
    if (step.blocks?.length || Object.keys(step.census ?? {}).length)
        cues.push({ratio: reduced ? .35 : .8, key: QIDAHEN_SOUNDS.wood});
    return cues;
}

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
    'MA_SHI_TRADE_CHOICE_RESOLVED',
    'KHAN_EDICT_CHOICE_RESOLVED',
    'DRIVE_TIGER_CONSENT_RESOLVED',
    'SCENARIO_CHARACTER_CHOICE_RESOLVED',
    'SCENARIO_ARMAMENT_CHOICE_RESOLVED',
]);

type QidahenAudioCtx = {
    turnPhase?: string;
    battleActive?: boolean;
    replaying?: boolean;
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
        const ctx = context.ctx as QidahenAudioCtx | undefined;
        if (ctx?.battleActive || ctx?.replaying) return null;
        if (PAPER_EVENTS.has(event.type)) return QIDAHEN_SOUNDS.paper;
        if (PLACEMENT_EVENTS.has(event.type)) return QIDAHEN_SOUNDS.place;
        if (event.type === 'BATTLE_RESPONSE_EVENT_CARD_PLAYED') return QIDAHEN_SOUNDS.play;
        // SELECTED_ACTION_EXECUTED 也包含突袭等非出牌；主动手牌仅由落牌动画发声。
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
            // 客户端只收到公开的事件名，按可见棋盘的实际变化区分落子和放弃。
            condition: (prev, next) => prev.G !== next.G &&
                ![prev, next].some(({ctx}) => {
                    const c = ctx as QidahenAudioCtx;
                    return c.replaying || c.battleActive || c.isGameOver;
                }),
            resolveSound: (prev, next) => {
                const before = prev.G as QidahenCore, after = next.G as QidahenCore;
                if (before.scenarioId !== after.scenarioId || !before.regions?.length || !after.regions?.length) return null;
                const old = new Map(before.regions.map(r => [r.id, r]));
                let wood = after.trainedTroopPieceIdsThisTurn?.length > before.trainedTroopPieceIdsThisTurn?.length;
                for (const r of after.regions) {
                    const prior = old.get(r.id);
                    if (!prior || r.isLogicalRegion) continue;
                    if (prior.diplomacyMarkerFaction !== r.diplomacyMarkerFaction || prior.diplomacyMarkerSide !== r.diplomacyMarkerSide)
                        return QIDAHEN_SOUNDS.place;
                    if (prior.population !== r.population || prior.troops !== r.troops) wood = true;
                }
                return wood ? QIDAHEN_SOUNDS.wood : null;
            },
        },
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
