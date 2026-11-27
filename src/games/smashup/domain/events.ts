/**
 * 大杀四方事件定义
 * 
 * 使用框架层 defineEvents() 定义音频策略
 */

import { defineEvents } from '../../../lib/audio/defineEvents';

// 音效 key 常量
const SELECTION_KEY = 'ui.general.khron_studio_rpg_interface_essentials_inventory_dialog_ucs_system_192khz.dialog.dialog_choice.uiclick_dialog_choice_01_krst_none';
const POSITIVE_SIGNAL_KEY = 'ui.general.ui_menu_sound_fx_pack_vol.signals.positive.signal_positive_bells_a';
const UPDATE_CHIME_KEY = 'ui.general.ui_menu_sound_fx_pack_vol.signals.update.update_chime_a';
const TURN_NOTIFY_KEY = 'ui.fantasy_ui_sound_fx_pack_vol.notifications_pop_ups.popup_a_001';
const MINION_PLAY_KEY = 'card.handling.decks_and_cards_sound_fx_pack.card_placing_001';
const ACTION_PLAY_KEY = 'card.fx.decks_and_cards_sound_fx_pack.fx_magic_deck_001';
const CARD_DRAW_KEY = 'card.handling.decks_and_cards_sound_fx_pack.card_take_001';
const CARD_DISCARD_KEY = 'card.fx.decks_and_cards_sound_fx_pack.fx_discard_001';
const CARD_SHUFFLE_KEY = 'card.handling.decks_and_cards_sound_fx_pack.cards_shuffle_fast_001';
const CARD_SCROLL_KEY = 'card.handling.decks_and_cards_sound_fx_pack.cards_scrolling_001';
const BURY_KEY = 'magic.general.spells_variations_vol_3.stonebound_summon.magspel_stonebound_summon_01_krst_none';
const UNEARTH_KEY = 'system.general.casual_mobile_sound_fx_pack_vol.interactions.misc_interactions.shovel_and_dig';
const BURIED_RETURN_TO_HAND_KEY = 'magic.general.spells_variations_vol_1.close_temporal_rift_summoning.magspel_close_temporal_rift_summoning_01_krst';
const MOVE_KEY = 'card.handling.mini_games_sound_effects_and_music_pack.card.sfx_card_play_1';
const POWER_GAIN_KEY = 'status.general.player_status_sound_fx_pack_vol.positive_buffs_and_cures.charged_a';
const POWER_LOSE_KEY = 'status.general.player_status_sound_fx_pack_vol.positive_buffs_and_cures.purged_a';
const TALENT_KEY = 'magic.general.modern_magic_sound_fx_pack_vol.arcane_spells.arcane_spells_arcane_ripple_001';
const MADNESS_KEY = 'magic.dark.32.dark_spell_01';

/**
 * 大杀四方事件音频配置
 * 
 * 规则：
 * - 'ui': 本地 UI 交互音（选择阵营），只在本地播放
 * - 'immediate': 即时游戏反馈音（打牌/抽牌/回合切换），走 EventStream
 * - 'fx': 动画驱动音效（基地得分/随从摧毁），走 FX 系统
 * - 'silent': 静默事件（状态同步/内部更新），无音效
 */
export const SU_EVENTS = defineEvents({
  // ========== UI 交互（本地播放）==========
  'su:faction_selected': { audio: 'ui', sound: SELECTION_KEY },
  'su:faction_deselected': 'silent',
  'su:faction_banned': { audio: 'ui', sound: UPDATE_CHIME_KEY },
  'su:faction_ready_confirmed': { audio: 'ui', sound: POSITIVE_SIGNAL_KEY },
  'su:seat_swapped': { audio: 'ui', sound: UPDATE_CHIME_KEY },

  // ========== 即时反馈（EventStream）==========
  'su:minion_played': { audio: 'immediate', sound: MINION_PLAY_KEY },
  'su:action_played': 'fx',                                    // 行动卡展示（FX 系统 FeedbackPack）
  'su:action_resolution_work_updated': 'silent',
  'su:destroy_batch_opened': 'silent',
  'su:destroy_batch_member_resolved': 'silent',
  'su:destroy_batch_replacement_resolved': 'silent',
  'su:destroy_batch_committed': 'silent',
  'su:destroy_batch_body_started': 'silent',
  'su:destroy_batch_body_finished': 'silent',
  'su:destroy_batch_body_interaction_resolved': 'silent',
  'su:destroy_batch_reactions_ready': 'silent',
  'su:destroy_batch_closed': 'silent',
  'su:action_body_released': 'silent',
  'su:action_interaction_resolved': 'silent',
  'su:action_hand_destroy_fact_consumed': 'silent',
  'su:action_body_continuation_registered': 'silent',
  'su:action_body_continuation_released': 'silent',
  'su:sleep_mark_applied': 'silent',
  'su:player_turn_restrictions_replaced': 'silent',
  'su:reaction_frame_closed': 'silent',
  'su:action_resolution_ready': 'silent',
  'su:action_resolution_destination_changed': 'silent',
  'su:action_resolution_finalized': 'silent',
  'su:action_counter_windows_resolved': 'silent',
  'su:action_counter_window_opened': 'silent',
  'su:action_counter_window_closed': 'silent',
  'su:action_counter_window_passed': 'silent',
  'su:action_counter_minion_selected': 'silent',
  'su:action_countered': { audio: 'immediate', sound: CARD_DISCARD_KEY },
  'su:titan_played': { audio: 'immediate', sound: MINION_PLAY_KEY },
  'su:titan_moved': { audio: 'immediate', sound: MOVE_KEY },
  'su:titan_removed_from_play': { audio: 'immediate', sound: CARD_DISCARD_KEY },
  'su:titan_power_counter_added': { audio: 'immediate', sound: POWER_GAIN_KEY },
  'su:titan_power_counter_removed': { audio: 'immediate', sound: POWER_LOSE_KEY },
  'su:titan_ongoing_suppressed': 'silent',
  'su:titan_metadata_updated': 'silent',
  
  'su:cards_drawn': { audio: 'immediate', sound: CARD_DRAW_KEY },
  'su:cards_discarded': { audio: 'immediate', sound: CARD_DISCARD_KEY },
  'su:reaction_pass_requested': 'silent',
  // 从牌库顶“磨牌/弃牌”（mill）：牌从 deck 进入 discard（不是手牌弃置）
  'su:cards_milled': { audio: 'immediate', sound: CARD_DISCARD_KEY },
  // 触发队列（静默）：用于实现 Wiki 的同时触发排序/见证规则
  'su:trigger_queued': 'silent',
  'su:trigger_consumed': 'silent',
  'su:card_removed_from_deck': 'silent',
  'su:card_boxed': 'silent',
  'su:card_removed_from_game': 'silent',
  'su:stakeout_pod_block_added': 'silent',
  'su:card_buried': { audio: 'immediate', sound: BURY_KEY },
  'su:buried_card_uncovered': { audio: 'immediate', sound: UNEARTH_KEY },
  'su:buried_card_returned_to_hand': { audio: 'immediate', sound: BURIED_RETURN_TO_HAND_KEY },
  'su:buried_cards_discarded_with_base': 'silent',
  'su:card_to_deck_top': { audio: 'immediate', sound: CARD_SCROLL_KEY },
  'su:card_to_deck_bottom': { audio: 'immediate', sound: CARD_SCROLL_KEY },
  'su:card_transferred': { audio: 'immediate', sound: CARD_SCROLL_KEY },
  'su:card_recovered_from_discard': { audio: 'immediate', sound: CARD_DRAW_KEY },
  'su:card_stored': 'silent',
  'su:stored_card_counter_changed': { audio: 'immediate', sound: POWER_GAIN_KEY },
  'su:stored_card_released': 'silent',
  'su:wraithrustlers_hq_bonus_updated': 'silent',
  'su:hand_shuffled_into_deck': { audio: 'immediate', sound: CARD_SHUFFLE_KEY },
  
  'su:turn_started': { audio: 'immediate', sound: TURN_NOTIFY_KEY },
  'su:turn_ended': { audio: 'immediate', sound: UPDATE_CHIME_KEY },
  'su:extra_turn_queued': 'silent',
  'su:duel_started': 'silent',
  'su:duel_ended': 'silent',
  
  'su:base_replaced': { audio: 'immediate', sound: UPDATE_CHIME_KEY },  // 基地替换（本地 AnimatePresence 过渡）
  'su:deck_reshuffled': { audio: 'immediate', sound: CARD_SHUFFLE_KEY },
  'su:deck_reordered': { audio: 'immediate', sound: CARD_SCROLL_KEY },
  'su:deck_reveal_held': 'silent',
  'su:deck_reveal_reorder_required': 'silent',
  'su:deck_reveal_returned': { audio: 'immediate', sound: CARD_SHUFFLE_KEY },
  'su:base_deck_reordered': { audio: 'immediate', sound: CARD_SCROLL_KEY },
  'su:base_deck_shuffled': { audio: 'immediate', sound: CARD_SHUFFLE_KEY },
  
  'su:minion_returned': { audio: 'immediate', sound: CARD_SCROLL_KEY },
  'su:minion_moved': { audio: 'immediate', sound: MOVE_KEY },
  'su:minion_swapped': { audio: 'immediate', sound: CARD_SCROLL_KEY },
  'su:minion_control_changed': { audio: 'immediate', sound: CARD_SCROLL_KEY },
  'su:minion_metadata_updated': 'silent',
  'su:base_metadata_updated': 'silent',
  'su:action_def_blocked_this_turn': 'silent',
  'su:base_ability_suppressed': 'silent',
  'su:card_suppressed': 'silent',
  'su:cards_suppressed_until_turn_end': 'silent',
  
  'su:power_counter_added': { audio: 'immediate', sound: POWER_GAIN_KEY },
  'su:power_counter_removed': { audio: 'immediate', sound: POWER_LOSE_KEY },
  'su:permanent_power_added': { audio: 'immediate', sound: POWER_GAIN_KEY },
  'su:timed_power_modifier_cancelled': 'silent',
  'su:temp_power_added': { audio: 'immediate', sound: POWER_GAIN_KEY },
  'su:temp_base_power_modified': { audio: 'immediate', sound: POWER_GAIN_KEY },
  
  'su:ongoing_attached': { audio: 'immediate', sound: ACTION_PLAY_KEY },
  'su:ongoing_detached': { audio: 'immediate', sound: CARD_DISCARD_KEY },
  'su:ongoing_metadata_updated': 'silent',
  'su:ongoing_card_counter_changed': { audio: 'immediate', sound: POWER_GAIN_KEY },
  
  'su:base_ability_used': { audio: 'immediate', sound: UPDATE_CHIME_KEY },
  'su:talent_used': { audio: 'immediate', sound: TALENT_KEY },
  'su:discard_ability_used': { audio: 'immediate', sound: UPDATE_CHIME_KEY },
  'su:minion_play_effect_queued': 'silent',
  'su:minion_play_effect_consumed': 'silent',
  
  'su:madness_drawn': { audio: 'immediate', sound: MADNESS_KEY },
  'su:madness_returned': { audio: 'immediate', sound: MADNESS_KEY },
  'su:munchkin_monster_defeated': { audio: 'immediate', sound: POSITIVE_SIGNAL_KEY },
  'su:munchkin_monster_played': { audio: 'immediate', sound: MINION_PLAY_KEY },
  'su:munchkin_monster_to_deck_bottom': { audio: 'immediate', sound: CARD_SCROLL_KEY },
  'su:munchkin_monster_control_changed': { audio: 'immediate', sound: MOVE_KEY },
  'su:munchkin_treasures_drawn': { audio: 'immediate', sound: CARD_DRAW_KEY },
  'su:munchkin_treasures_milled': { audio: 'immediate', sound: CARD_DISCARD_KEY },
  'su:munchkin_treasure_recovered_from_discard': { audio: 'immediate', sound: CARD_DRAW_KEY },
  'su:munchkin_treasure_found_from_deck': { audio: 'immediate', sound: CARD_DRAW_KEY },
  'su:munchkin_treasure_reward_revealed': { audio: 'immediate', sound: CARD_SCROLL_KEY },
  'su:munchkin_treasure_reward_claimed': { audio: 'immediate', sound: CARD_DRAW_KEY },
  'su:munchkin_treasure_reward_distributed': { audio: 'immediate', sound: CARD_DRAW_KEY },
  'su:munchkin_treasure_deck_shuffled': { audio: 'immediate', sound: CARD_SHUFFLE_KEY },
  'su:munchkin_treasure_to_deck_bottom': { audio: 'immediate', sound: CARD_SCROLL_KEY },
  
  'su:reveal_hand': { audio: 'immediate', sound: CARD_SCROLL_KEY },
  'su:reveal_deck_top': { audio: 'immediate', sound: CARD_SCROLL_KEY },
  'su:deck_inspected': 'silent',
  
  'su:breakpoint_modified': { audio: 'immediate', sound: UPDATE_CHIME_KEY },
  'su:limit_modified': { audio: 'immediate', sound: POSITIVE_SIGNAL_KEY },
  'su:special_limit_used': { audio: 'immediate', sound: UPDATE_CHIME_KEY },
  'su:special_after_scoring_armed': 'silent',
  'su:special_after_scoring_consumed': 'silent',
  'su:action_return_to_hand_option_armed': 'silent',
  'su:scoring_eligible_bases_locked': 'silent',  // 进入 scoreBases 阶段时锁定 eligible 基地列表
  'su:before_scoring_triggered': 'silent',  // 标记基地已触发 beforeScoring（防止重复触发）
  'su:before_scoring_cleared': 'silent',  // 清空 beforeScoring 触发标记（计分阶段结束）
  'su:after_scoring_triggered': 'silent',  // 标记基地已触发 afterScoring（防止重复触发）
  'su:after_scoring_cleared': 'silent',  // 清空 afterScoring 触发标记（计分阶段结束）
  
  'su:when_scoring_triggered': 'silent',
  'su:when_scoring_cleared': 'silent',
  'su:ability_feedback': { audio: 'immediate', sound: UPDATE_CHIME_KEY },
  'su:ability_triggered': 'fx',        // 持续效果/触发器激活（FX 动画）

  // ========== 动画驱动（FX 系统）==========
  'su:base_scored': 'fx',             // 基地得分（飞行动画 onImpact）
  'su:base_cleared': 'silent',         // 基地清除（计分后弃置随从/ongoing，紧跟 afterScoring）
  'su:vp_awarded': 'fx',              // VP 授予（飞行动画 onImpact）
  'su:minion_destroyed': { audio: 'immediate', sound: 'dark_fantasy_studio.smashed.smashed_1' },  // 随从摧毁

  // ========== 静默事件 ==========
  'su:all_factions_selected': 'silent', // 所有阵营选择完成（内部状态）
  'su:starting_hand_mulligan_used': 'silent',
});

// 导出事件类型常量（用于 emit 和类型定义）
export const SU_EVENT_TYPES = {
  MINION_PLAYED: SU_EVENTS['su:minion_played'].type,
  ACTION_PLAYED: SU_EVENTS['su:action_played'].type,
  ACTION_RESOLUTION_WORK_UPDATED: SU_EVENTS['su:action_resolution_work_updated'].type,
  DESTROY_BATCH_OPENED: SU_EVENTS['su:destroy_batch_opened'].type,
  DESTROY_BATCH_MEMBER_RESOLVED: SU_EVENTS['su:destroy_batch_member_resolved'].type,
  DESTROY_BATCH_REPLACEMENT_RESOLVED: SU_EVENTS['su:destroy_batch_replacement_resolved'].type,
  DESTROY_BATCH_COMMITTED: SU_EVENTS['su:destroy_batch_committed'].type,
  DESTROY_BATCH_BODY_STARTED: SU_EVENTS['su:destroy_batch_body_started'].type,
  DESTROY_BATCH_BODY_FINISHED: SU_EVENTS['su:destroy_batch_body_finished'].type,
  DESTROY_BATCH_BODY_INTERACTION_RESOLVED: SU_EVENTS['su:destroy_batch_body_interaction_resolved'].type,
  DESTROY_BATCH_REACTIONS_READY: SU_EVENTS['su:destroy_batch_reactions_ready'].type,
  DESTROY_BATCH_CLOSED: SU_EVENTS['su:destroy_batch_closed'].type,
  ACTION_BODY_RELEASED: SU_EVENTS['su:action_body_released'].type,
  ACTION_INTERACTION_RESOLVED: SU_EVENTS['su:action_interaction_resolved'].type,
  ACTION_HAND_DESTROY_FACT_CONSUMED: SU_EVENTS['su:action_hand_destroy_fact_consumed'].type,
  ACTION_BODY_CONTINUATION_REGISTERED: SU_EVENTS['su:action_body_continuation_registered'].type,
  ACTION_BODY_CONTINUATION_RELEASED: SU_EVENTS['su:action_body_continuation_released'].type,
  SLEEP_MARK_APPLIED: SU_EVENTS['su:sleep_mark_applied'].type,
  PLAYER_TURN_RESTRICTIONS_REPLACED: SU_EVENTS['su:player_turn_restrictions_replaced'].type,
  REACTION_FRAME_CLOSED: SU_EVENTS['su:reaction_frame_closed'].type,
  ACTION_RESOLUTION_READY: SU_EVENTS['su:action_resolution_ready'].type,
  ACTION_RESOLUTION_DESTINATION_CHANGED: SU_EVENTS['su:action_resolution_destination_changed'].type,
  ACTION_RESOLUTION_FINALIZED: SU_EVENTS['su:action_resolution_finalized'].type,
  ACTION_COUNTER_WINDOWS_RESOLVED: SU_EVENTS['su:action_counter_windows_resolved'].type,
  ACTION_COUNTER_WINDOW_OPENED: SU_EVENTS['su:action_counter_window_opened'].type,
  ACTION_COUNTER_WINDOW_CLOSED: SU_EVENTS['su:action_counter_window_closed'].type,
  ACTION_COUNTER_WINDOW_PASSED: SU_EVENTS['su:action_counter_window_passed'].type,
  ACTION_COUNTER_MINION_SELECTED: SU_EVENTS['su:action_counter_minion_selected'].type,
  ACTION_COUNTERED: SU_EVENTS['su:action_countered'].type,
  TITAN_PLAYED: SU_EVENTS['su:titan_played'].type,
  TITAN_MOVED: SU_EVENTS['su:titan_moved'].type,
  TITAN_REMOVED_FROM_PLAY: SU_EVENTS['su:titan_removed_from_play'].type,
  TITAN_POWER_COUNTER_ADDED: SU_EVENTS['su:titan_power_counter_added'].type,
  TITAN_POWER_COUNTER_REMOVED: SU_EVENTS['su:titan_power_counter_removed'].type,
  TITAN_ONGOING_SUPPRESSED: SU_EVENTS['su:titan_ongoing_suppressed'].type,
  TITAN_METADATA_UPDATED: SU_EVENTS['su:titan_metadata_updated'].type,
  BASE_SCORED: SU_EVENTS['su:base_scored'].type,
  VP_AWARDED: SU_EVENTS['su:vp_awarded'].type,
  CARDS_DRAWN: SU_EVENTS['su:cards_drawn'].type,
  CARDS_DISCARDED: SU_EVENTS['su:cards_discarded'].type,
  REACTION_PASS_REQUESTED: SU_EVENTS['su:reaction_pass_requested'].type,
  CARDS_MILLED: SU_EVENTS['su:cards_milled'].type,
  TRIGGER_QUEUED: SU_EVENTS['su:trigger_queued'].type,
  TRIGGER_CONSUMED: SU_EVENTS['su:trigger_consumed'].type,
  CARD_REMOVED_FROM_DECK: SU_EVENTS['su:card_removed_from_deck'].type,
  CARD_BOXED: SU_EVENTS['su:card_boxed'].type,
  CARD_REMOVED_FROM_GAME: SU_EVENTS['su:card_removed_from_game'].type,
  STAKEOUT_POD_BLOCK_ADDED: SU_EVENTS['su:stakeout_pod_block_added'].type,
  CARD_BURIED: SU_EVENTS['su:card_buried'].type,
  BURIED_CARD_UNCOVERED: SU_EVENTS['su:buried_card_uncovered'].type,
  BURIED_CARD_RETURNED_TO_HAND: SU_EVENTS['su:buried_card_returned_to_hand'].type,
  BURIED_CARDS_DISCARDED_WITH_BASE: SU_EVENTS['su:buried_cards_discarded_with_base'].type,
  TURN_STARTED: SU_EVENTS['su:turn_started'].type,
  TURN_ENDED: SU_EVENTS['su:turn_ended'].type,
  EXTRA_TURN_QUEUED: SU_EVENTS['su:extra_turn_queued'].type,
  DUEL_STARTED: SU_EVENTS['su:duel_started'].type,
  DUEL_ENDED: SU_EVENTS['su:duel_ended'].type,
  BASE_REPLACED: SU_EVENTS['su:base_replaced'].type,
  DECK_RESHUFFLED: SU_EVENTS['su:deck_reshuffled'].type,
  DECK_REORDERED: SU_EVENTS['su:deck_reordered'].type,
  DECK_REVEAL_HELD: SU_EVENTS['su:deck_reveal_held'].type,
  DECK_REVEAL_REORDER_REQUIRED: SU_EVENTS['su:deck_reveal_reorder_required'].type,
  DECK_REVEAL_RETURNED: SU_EVENTS['su:deck_reveal_returned'].type,
  MINION_RETURNED: SU_EVENTS['su:minion_returned'].type,
  LIMIT_MODIFIED: SU_EVENTS['su:limit_modified'].type,
  FACTION_SELECTED: SU_EVENTS['su:faction_selected'].type,
  FACTION_DESELECTED: SU_EVENTS['su:faction_deselected'].type,
  FACTION_BANNED: SU_EVENTS['su:faction_banned'].type,
  FACTION_READY_CONFIRMED: SU_EVENTS['su:faction_ready_confirmed'].type,
  SEAT_SWAPPED: SU_EVENTS['su:seat_swapped'].type,
  ALL_FACTIONS_SELECTED: SU_EVENTS['su:all_factions_selected'].type,
  STARTING_HAND_MULLIGAN_USED: SU_EVENTS['su:starting_hand_mulligan_used'].type,
  MINION_DESTROYED: SU_EVENTS['su:minion_destroyed'].type,
  MINION_MOVED: SU_EVENTS['su:minion_moved'].type,
  MINION_SWAPPED: SU_EVENTS['su:minion_swapped'].type,
  MINION_CONTROL_CHANGED: SU_EVENTS['su:minion_control_changed'].type,
  MINION_METADATA_UPDATED: SU_EVENTS['su:minion_metadata_updated'].type,
  BASE_METADATA_UPDATED: SU_EVENTS['su:base_metadata_updated'].type,
  ACTION_DEF_BLOCKED_THIS_TURN: SU_EVENTS['su:action_def_blocked_this_turn'].type,
  BASE_ABILITY_SUPPRESSED: SU_EVENTS['su:base_ability_suppressed'].type,
  CARD_SUPPRESSED: SU_EVENTS['su:card_suppressed'].type,
  CARDS_SUPPRESSED_UNTIL_TURN_END: SU_EVENTS['su:cards_suppressed_until_turn_end'].type,
  POWER_COUNTER_ADDED: SU_EVENTS['su:power_counter_added'].type,
  POWER_COUNTER_REMOVED: SU_EVENTS['su:power_counter_removed'].type,
  PERMANENT_POWER_ADDED: SU_EVENTS['su:permanent_power_added'].type,
  TIMED_POWER_MODIFIER_CANCELLED: SU_EVENTS['su:timed_power_modifier_cancelled'].type,
  ONGOING_ATTACHED: SU_EVENTS['su:ongoing_attached'].type,
  ONGOING_DETACHED: SU_EVENTS['su:ongoing_detached'].type,
  ONGOING_METADATA_UPDATED: SU_EVENTS['su:ongoing_metadata_updated'].type,
  ONGOING_CARD_COUNTER_CHANGED: SU_EVENTS['su:ongoing_card_counter_changed'].type,
  BASE_ABILITY_USED: SU_EVENTS['su:base_ability_used'].type,
  TALENT_USED: SU_EVENTS['su:talent_used'].type,
  DISCARD_ABILITY_USED: SU_EVENTS['su:discard_ability_used'].type,
  CARD_TO_DECK_TOP: SU_EVENTS['su:card_to_deck_top'].type,
  CARD_TO_DECK_BOTTOM: SU_EVENTS['su:card_to_deck_bottom'].type,
  CARD_TRANSFERRED: SU_EVENTS['su:card_transferred'].type,
  CARD_RECOVERED_FROM_DISCARD: SU_EVENTS['su:card_recovered_from_discard'].type,
  CARD_STORED: SU_EVENTS['su:card_stored'].type,
  STORED_CARD_COUNTER_CHANGED: SU_EVENTS['su:stored_card_counter_changed'].type,
  STORED_CARD_RELEASED: SU_EVENTS['su:stored_card_released'].type,
  WRAITHRUSTLERS_HQ_BONUS_UPDATED: SU_EVENTS['su:wraithrustlers_hq_bonus_updated'].type,
  HAND_SHUFFLED_INTO_DECK: SU_EVENTS['su:hand_shuffled_into_deck'].type,
  MADNESS_DRAWN: SU_EVENTS['su:madness_drawn'].type,
  MADNESS_RETURNED: SU_EVENTS['su:madness_returned'].type,
  MUNCHKIN_MONSTER_DEFEATED: SU_EVENTS['su:munchkin_monster_defeated'].type,
  MUNCHKIN_MONSTER_PLAYED: SU_EVENTS['su:munchkin_monster_played'].type,
  MUNCHKIN_MONSTER_TO_DECK_BOTTOM: SU_EVENTS['su:munchkin_monster_to_deck_bottom'].type,
  MUNCHKIN_MONSTER_CONTROL_CHANGED: SU_EVENTS['su:munchkin_monster_control_changed'].type,
  MUNCHKIN_TREASURES_DRAWN: SU_EVENTS['su:munchkin_treasures_drawn'].type,
  MUNCHKIN_TREASURES_MILLED: SU_EVENTS['su:munchkin_treasures_milled'].type,
  MUNCHKIN_TREASURE_RECOVERED_FROM_DISCARD: SU_EVENTS['su:munchkin_treasure_recovered_from_discard'].type,
  MUNCHKIN_TREASURE_FOUND_FROM_DECK: SU_EVENTS['su:munchkin_treasure_found_from_deck'].type,
  MUNCHKIN_TREASURE_REWARD_REVEALED: SU_EVENTS['su:munchkin_treasure_reward_revealed'].type,
  MUNCHKIN_TREASURE_REWARD_CLAIMED: SU_EVENTS['su:munchkin_treasure_reward_claimed'].type,
  MUNCHKIN_TREASURE_REWARD_DISTRIBUTED: SU_EVENTS['su:munchkin_treasure_reward_distributed'].type,
  MUNCHKIN_TREASURE_DECK_SHUFFLED: SU_EVENTS['su:munchkin_treasure_deck_shuffled'].type,
  MUNCHKIN_TREASURE_TO_DECK_BOTTOM: SU_EVENTS['su:munchkin_treasure_to_deck_bottom'].type,
  BASE_DECK_REORDERED: SU_EVENTS['su:base_deck_reordered'].type,
  REVEAL_HAND: SU_EVENTS['su:reveal_hand'].type,
  REVEAL_DECK_TOP: SU_EVENTS['su:reveal_deck_top'].type,
  DECK_INSPECTED: SU_EVENTS['su:deck_inspected'].type,
  TEMP_POWER_ADDED: SU_EVENTS['su:temp_power_added'].type,
  TEMP_BASE_POWER_MODIFIED: SU_EVENTS['su:temp_base_power_modified'].type,
  BREAKPOINT_MODIFIED: SU_EVENTS['su:breakpoint_modified'].type,
  BASE_DECK_SHUFFLED: SU_EVENTS['su:base_deck_shuffled'].type,
  SPECIAL_LIMIT_USED: SU_EVENTS['su:special_limit_used'].type,
  SPECIAL_AFTER_SCORING_ARMED: SU_EVENTS['su:special_after_scoring_armed'].type,
  SPECIAL_AFTER_SCORING_CONSUMED: SU_EVENTS['su:special_after_scoring_consumed'].type,
  ACTION_RETURN_TO_HAND_OPTION_ARMED: SU_EVENTS['su:action_return_to_hand_option_armed'].type,
  SCORING_ELIGIBLE_BASES_LOCKED: SU_EVENTS['su:scoring_eligible_bases_locked'].type,
  BEFORE_SCORING_TRIGGERED: SU_EVENTS['su:before_scoring_triggered'].type,
  BEFORE_SCORING_CLEARED: SU_EVENTS['su:before_scoring_cleared'].type,
  WHEN_SCORING_TRIGGERED: SU_EVENTS['su:when_scoring_triggered'].type,
  WHEN_SCORING_CLEARED: SU_EVENTS['su:when_scoring_cleared'].type,
  AFTER_SCORING_TRIGGERED: SU_EVENTS['su:after_scoring_triggered'].type,
  AFTER_SCORING_CLEARED: SU_EVENTS['su:after_scoring_cleared'].type,
  ABILITY_FEEDBACK: SU_EVENTS['su:ability_feedback'].type,
  ABILITY_TRIGGERED: SU_EVENTS['su:ability_triggered'].type,
  MINION_PLAY_EFFECT_QUEUED: SU_EVENTS['su:minion_play_effect_queued'].type,
  MINION_PLAY_EFFECT_CONSUMED: SU_EVENTS['su:minion_play_effect_consumed'].type,
  BASE_CLEARED: SU_EVENTS['su:base_cleared'].type,
} as const;
