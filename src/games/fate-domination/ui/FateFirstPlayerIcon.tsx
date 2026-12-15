import { useId } from 'react';
import { useTranslation } from 'react-i18next';

/** FGO Saint Quartz prismatic crystal icon indicating the current round's first player. */
export function FateFirstPlayerIcon() {
    const { t } = useTranslation('game-fate-domination');
    const id = useId();
    const label = t('ui.playerRail.firstPlayerShort', { defaultValue: '先手' });
    return (
        <svg
            className="fd-first-player-icon"
            viewBox="0 0 24 24"
            width="32"
            height="32"
            role="img"
            aria-label={label}
            data-testid="fate-first-player-icon"
        >
            <title>{label}</title>
            <defs>
                <linearGradient id={`${id}-top`} x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#fff7d6" />
                    <stop offset="55%" stopColor="#8cecff" />
                    <stop offset="100%" stopColor="#9aa7ff" />
                </linearGradient>
                <linearGradient id={`${id}-left`} x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#ff9ce6" />
                    <stop offset="100%" stopColor="#8a7cff" />
                </linearGradient>
                <linearGradient id={`${id}-right`} x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#7cf5ff" />
                    <stop offset="100%" stopColor="#ffe28a" />
                </linearGradient>
            </defs>
            {/* Outer Saint Quartz hexagonal star silhouette */}
            <polygon
                points="12,1.2 15.6,7.2 22.2,9.2 17.5,14.5 18.8,21.4 12,18.4 5.2,21.4 6.5,14.5 1.8,9.2 8.4,7.2"
                fill={`url(#${id}-top)`}
                stroke="#fff6d1"
                strokeWidth="0.9"
                strokeLinejoin="round"
            />
            {/* Prismatic facets */}
            <polygon points="12,1.2 12,12 6.5,14.5 1.8,9.2 8.4,7.2" fill={`url(#${id}-left)`} opacity="0.82" />
            <polygon points="12,1.2 15.6,7.2 22.2,9.2 17.5,14.5 12,12" fill={`url(#${id}-right)`} opacity="0.82" />
            <polygon points="12,12 17.5,14.5 18.8,21.4 12,18.4" fill="#c792ff" opacity="0.78" />
            <polygon points="12,12 12,18.4 5.2,21.4 6.5,14.5" fill="#74d8ff" opacity="0.78" />
            {/* Luminous core */}
            <polygon points="12,5.6 15.2,10.5 12,15.6 8.8,10.5" fill="#ffffff" opacity="0.88" />
        </svg>
    );
}
