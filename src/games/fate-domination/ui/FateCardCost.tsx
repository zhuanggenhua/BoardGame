import { useTranslation } from 'react-i18next';

export function FateCardCost({ base, current, showBase = false }: { base: number; current: number; showBase?: boolean }) {
    const { t } = useTranslation('game-fate-domination');
    const direction = current > base ? 'increase' : current < base ? 'decrease' : 'base';
    if (direction === 'base' && !showBase) return null;
    const label = t(`ui.hand.cost.${direction}`, { current });
    return <span className="fd-card-cost-adjustment" data-cost-change={direction} aria-label={label} title={label}>
        <span className="fd-card-cost-value" aria-hidden="true">
            {direction !== 'base' && <span className="fd-card-cost-direction">{direction === 'increase' ? '↑' : '↓'}</span>}
            {current}
        </span>
    </span>;
}
