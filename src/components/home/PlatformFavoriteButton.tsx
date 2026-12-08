import { PlatformButton } from '../common/ui';
import { PLATFORM_POP_SPRING } from '../common/ui/motion';
import { motion, useReducedMotion } from 'framer-motion';
import { Star } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useToast } from '../../contexts/ToastContext';
import { useGameLibrary } from './useGameLibrary';

/** Reuses the collection's query owner so catalog and details cannot diverge. */
export function PlatformFavoriteButton({ gameId, title }: { gameId: string; title: string }) {
    const { t } = useTranslation('lobby');
    const toast = useToast();
    const reduced = useReducedMotion();
    const library = useGameLibrary();
    const favorite = library.gameIds.includes(gameId);
    return <PlatformButton variant="surface" type="button" className="platform-details-favorite" aria-pressed={favorite}
        disabled={library.isLoading || library.isSaving} aria-label={t(favorite ? 'platform.removeFavorite' : 'platform.addFavorite', { game: t(title, { defaultValue: title }) })}
        onClick={() => void library.setFavorite({ gameId, favorite: !favorite }).catch(error => {
            toast.error(error instanceof Error ? error.message : t('platform.favoriteError'));
        })}>
        <motion.span
            className="inline-flex items-center"
            initial={false}
            animate={reduced ? undefined : favorite ? { scale: [1, 1.32, 0.92, 1], rotate: [0, -10, 6, 0] } : { scale: 1, rotate: 0 }}
            transition={PLATFORM_POP_SPRING}
        >
            <Star size={18} aria-hidden="true" fill={favorite ? 'currentColor' : 'none'} />
        </motion.span>
        <span className="platform-details-favorite-label">{t(favorite ? 'platform.saved' : 'platform.save')}</span>
    </PlatformButton>;
}
