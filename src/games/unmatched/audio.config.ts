import type { GameAudioConfig } from '../../lib/audio/types';

const CARD_TAKE = 'card.handling.decks_and_cards_sound_fx_pack.card_take_001';
const CARD_PLACE = 'card.handling.decks_and_cards_sound_fx_pack.card_placing_001';

/** 复用平台的短促通用摸牌、出牌音，不绑定角色专属音效。 */
export const UNMATCHED_AUDIO_CONFIG: GameAudioConfig = {
    warmSounds: [CARD_TAKE, CARD_PLACE],
    feedbackResolver: event => {
        if (event.type !== 'UNMATCHED_CHOICE_APPLIED') return null;
        const summary = (event.payload as { actionSummary?: string } | undefined)?.actionSummary;
        if (summary === 'maneuver') return CARD_TAKE;
        if (summary === 'attack' || summary === 'scheme' || summary === 'boostCard') return CARD_PLACE;
        return null;
    },
};
