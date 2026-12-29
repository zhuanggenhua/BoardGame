import React from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { QidahenCore } from '../domain/types';
import { CardPreviewFit, type QidahenMagnifyTarget } from './CardPreviewFit';
import { QIDAHEN_OPTION_B_GEOMETRY } from './hudOptionBLayout';

type QidahenYearCardSlot = QidahenCore['yearCards'][number];

const YEAR_CARD_DIM = { width: 156, height: 218, rawWidth: 476, rawHeight: 661 } as const;

const YearCardSlot: React.FC<{
    card: QidahenYearCardSlot;
    compact?: boolean;
    locale?: string;
    onMagnify?: (target: QidahenMagnifyTarget) => void;
}> = ({ card, locale, onMagnify, compact = false }) => {
    const { width, height } = compact ? { width: 32, height: 44 } : YEAR_CARD_DIM;
    return (
        <button
            type="button"
            className="qh-year-card"
            aria-label={card.label}
            data-testid={`qidahen-year-card-${compact ? 'thumbnail' : 'slot'}-${card.id}`}
            data-tutorial-id={compact ? undefined : `qidahen-year-card-slot-${card.id}`}
            onClick={() =>
                onMagnify?.({
                    previewRef: card.previewRef,
                    title: card.label,
                    rawWidth: YEAR_CARD_DIM.rawWidth,
                    rawHeight: YEAR_CARD_DIM.rawHeight,
                })
            }
            style={{ width, height }}
        >
            <CardPreviewFit
                previewRef={card.previewRef}
                locale={locale}
                title={card.label}
                width={width}
                height={height}
                rawWidth={YEAR_CARD_DIM.rawWidth}
                rawHeight={YEAR_CARD_DIM.rawHeight}
            />
        </button>
    );
};

export const QidahenChronologyDrawer: React.FC<{
    cards: QidahenYearCardSlot[];
    locale?: string;
    forceExpanded?: boolean;
    onMagnify?: (target: QidahenMagnifyTarget) => void;
    children?: React.ReactNode;
}> = ({ cards, locale, forceExpanded = false, onMagnify, children }) => {
    const { t } = useTranslation('game-qidahen');
    const [userExpanded, setUserExpanded] = React.useState(false);
    const expanded = forceExpanded || userExpanded;
    const { chronologyDrawer, topBarHeight, wheel } = QIDAHEN_OPTION_B_GEOMETRY;
    const visibleCards = cards.slice(0, 2);

    return (
        <div
            className="qh-calendar"
            data-testid="qidahen-chronology-zone"
            data-tutorial-id={expanded ? undefined : 'qidahen-chronology-zone'}
            data-chronology-expanded={expanded}
            data-ui-anchor="left-top"
            style={{
                left: `calc(${chronologyDrawer.left}px + var(--qidahen-mobile-edge-pull, 0px))`,
                height: topBarHeight,
            }}
        >
            <button
                type="button"
                data-testid="qidahen-chronology-toggle"
                aria-expanded={expanded}
                disabled={forceExpanded}
                onClick={() => setUserExpanded((open) => !open)}
                className="qh-year-toggle"
            >
                {t('board.chronology.toggleLabel', { count: cards.length })}
                {!forceExpanded && (expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />)}
            </button>
            <div
                className="qh-years"
                data-tutorial-id={expanded ? 'qidahen-chronology-zone' : undefined}
                style={expanded ? { left: wheel.left + wheel.size + 16 - chronologyDrawer.left, top: wheel.top } : undefined}
            >
                {visibleCards.map((card) => (
                    <YearCardSlot key={card.id} compact={!expanded} card={card} locale={locale} onMagnify={onMagnify} />
                ))}
                {expanded && children && (
                    <div
                        data-testid="qidahen-chronology-choice"
                        style={{ width: YEAR_CARD_DIM.width * 2 + 12 }}
                    >
                        {children}
                    </div>
                )}
            </div>
        </div>
    );
};
