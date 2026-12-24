import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useCardSpotlightQueue } from '../../../components/game/framework';
import { getEventStreamEntries } from '../../../engine/systems/EventStreamSystem';
import type { EventStreamEntry, MatchState } from '../../../engine/types';
import { resolveFateAttack } from '../domain/attackSelection';
import type { FateDominationCore, FatePublicCardSnapshot } from '../domain/types';
import { CardPreview } from '../../../components/common/media/CardPreview';
import { fateCardPreview } from '../data/cardArtwork';
import { AnimatePresence, motion } from 'framer-motion';
import { UI_Z_INDEX } from '../../../core';

type SpotlightCard = { id: string; name: string; assetPath: string };
type SpotlightData = { cards: SpotlightCard[] };

/** Keep newly played public cards readable until dismissed, below pinned inspection. */
export function FateOpponentCardSpotlight({
    state,
    core,
    viewerId,
}: {
    state: MatchState<FateDominationCore>;
    core: FateDominationCore;
    viewerId: string | null;
}) {
    const { t } = useTranslation('game-fate-domination');
    const entries = getEventStreamEntries(state);
    const extractCard = useCallback((event: EventStreamEntry['event']) => {
        const payload = event.payload as { playerId?: string; cardIds?: string[]; publicCards?: FatePublicCardSnapshot[]; skillId?: string };
        const playerId = payload.playerId;
        if (!playerId || playerId === viewerId) return null;
        const player = core.players[playerId];
        if (!player) return null;

        if (event.type === 'ATTACKS_CONFIRMED') {
            // New events retain the authoritative public artwork even after cards leave play.
            if (payload.publicCards) return payload.publicCards.length
                ? { playerId, cardData: { cards: payload.publicCards } } : null;
            // Older replay events predate snapshots; only their still-public objects can be shown.
            const visible = player.publicView?.playedCards ?? [];
            const cards = (payload.cardIds ?? []).flatMap(id => {
                const skill = player.publicView?.playedSkills?.find(card => card.id === id);
                if (skill) return [{ id: skill.id, name: skill.name, assetPath: skill.assetPath }];
                const instance = visible.find(card => card.id === id);
                if (!instance || instance.definitionId === 'hidden') return [];
                const attack = resolveFateAttack({ ...player, hand: visible }, instance.id);
                return attack?.kind === 'hand'
                    ? [{ id: instance.id, name: attack.definition.name, assetPath: attack.definition.assetPath }]
                    : [];
            });
            return cards.length ? { playerId, cardData: { cards } } : null;
        }

        if (event.type === 'SKILL_PLAYED' && payload.skillId) {
            const skill = player.publicView?.playedSkills?.find(card => card.id === payload.skillId);
            return skill ? { playerId, cardData: { cards: [{ id: skill.id, name: skill.name, assetPath: skill.assetPath }] } } : null;
        }
        return null;
    }, [core.players, viewerId]);
    const { queue, dismiss } = useCardSpotlightQueue<SpotlightData>({
        entries,
        currentPlayerId: viewerId,
        consumeOnReconcile: true,
        triggerEventTypes: ['ATTACKS_CONFIRMED', 'SKILL_PLAYED'],
        extractCard,
        maxQueue: 4,
    });

    const current = queue[0];
    const acknowledge = useCallback(() => {
        if (current) dismiss(current.id);
    }, [current, dismiss]);
    return <AnimatePresence>
        {current && <motion.div
            key={current.id}
            className="pointer-events-none fixed inset-0 flex items-start justify-center pt-[clamp(0.25rem,1vh,0.75rem)]"
            style={{ zIndex: UI_Z_INDEX.overlayRaised }}
            data-testid="fate-opponent-card-spotlight"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
        >
            <motion.div
                className="pointer-events-auto relative flex max-w-[92vw] items-center justify-center gap-2 pt-8"
                data-testid="fate-opponent-card-spotlight-cards"
                initial={{ scale: 0.55, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.82, opacity: 0 }}
                transition={{ type: 'spring', stiffness: 200, damping: 25 }}
            >
                {current.cardData.cards.map(card => <div key={card.id} className="w-[16vw] drop-shadow-2xl">
                    <CardPreview previewRef={fateCardPreview(card.assetPath)} title={card.name} style={{ width: '100%' }} />
                </div>)}
                <button type="button" aria-label={t('ui.board.closeOpponentCardSpotlight')} title={t('ui.board.closeOpponentCardSpotlight')}
                    className="absolute -right-3 -top-3 z-10 flex h-11 w-11 items-center justify-center rounded-full border border-white/65 bg-slate-950/90 text-xl font-bold text-white shadow-lg"
                    onClick={acknowledge}>×</button>
            </motion.div>
        </motion.div>}
    </AnimatePresence>;
}
