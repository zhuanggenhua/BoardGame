import { useTranslation } from 'react-i18next';
import type { FateBattlePresentationStep } from './useFateBattlePresentation';
import './battle-presentation.css';

interface Props {
    step: FateBattlePresentationStep | null;
    fgoAnimationPlaying?: boolean;
    onSkip: () => void;
}

/** Lightweight map-first transition ribbon + non-blocking skip pill (zero opaque report boxes). */
export function FateBattlePresentation({
    step,
    fgoAnimationPlaying = false,
    onSkip,
}: Props) {
    const { t } = useTranslation('game-fate-domination');
    if (!step) {
        return null;
    }

    return (
        <>
            {!fgoAnimationPlaying && (
                <button
                    type="button"
                    className="fd-battle-skip"
                    data-testid="fate-battle-presentation-skip"
                    onClick={onSkip}
                >
                    {t('ui.battlePresentation.skip')} »
                </button>
            )}
            {step.kind === 'round-transition' && (
                <div
                    className="fd-round-horizon-ribbon"
                    data-testid="fate-round-transition"
                    aria-live="polite"
                    aria-label={step.gameOver
                        ? t('ui.battlePresentation.roundBannerGameOver')
                        : t('ui.battlePresentation.roundBannerTitle', { to: step.nextRound })}
                >
                    <span className="fd-round-horizon-kicker">
                        {t('ui.battlePresentation.roundBannerKicker', { from: step.fromRound })}
                    </span>
                    <strong className="fd-round-horizon-title">
                        {step.gameOver
                            ? t('ui.battlePresentation.roundBannerGameOver')
                            : t('ui.battlePresentation.roundBannerTitle', { to: step.nextRound })}
                    </strong>
                </div>
            )}
        </>
    );
}
