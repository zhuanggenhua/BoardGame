import React from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { QidahenCore } from '../domain/types';
import { CardPreviewFit, type QidahenMagnifyTarget } from './CardPreviewFit';
import { QIDAHEN_OPTION_B_GEOMETRY } from './hudOptionBLayout';
import { UI_STYLE, UI_SURFACE } from './qidahenTheme';

type QidahenYearCardSlot = QidahenCore['yearCards'][number];

const YEAR_CARD_DIM = { width: 154, height: 214, rawWidth: 476, rawHeight: 661 } as const;

const YearCardSlot: React.FC<{
    card: QidahenYearCardSlot;
    locale?: string;
    onMagnify?: (target: QidahenMagnifyTarget) => void;
}> = ({ card, locale, onMagnify }) => (
    <button
        type="button"
        className="relative overflow-hidden transition-transform duration-150 hover:-translate-y-0.5 focus:outline-none focus-visible:ring-4 focus-visible:ring-[#b83b27]/30"
        data-testid={`qidahen-year-card-slot-${card.id}`}
        data-tutorial-id={`qidahen-year-card-slot-${card.id}`}
        onClick={() => onMagnify?.({
            previewRef: card.previewRef,
            title: card.label,
            rawWidth: YEAR_CARD_DIM.rawWidth,
            rawHeight: YEAR_CARD_DIM.rawHeight,
        })}
        style={{
            width: YEAR_CARD_DIM.width,
            height: YEAR_CARD_DIM.height,
            background: 'transparent',
            boxShadow: '0 8px 16px rgba(56,35,15,0.18)',
            borderRadius: 7,
        }}
    >
        <CardPreviewFit
            previewRef={card.previewRef}
            locale={locale}
            title={card.label}
            width={YEAR_CARD_DIM.width}
            height={YEAR_CARD_DIM.height}
            rawWidth={YEAR_CARD_DIM.rawWidth}
            rawHeight={YEAR_CARD_DIM.rawHeight}
        />
    </button>
);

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
    const { left, top, pillHeight } = QIDAHEN_OPTION_B_GEOMETRY.chronologyDrawer;
    const primaryCard = cards[0];

    return (
        <div
            className="pointer-events-auto absolute z-30"
            data-testid="qidahen-chronology-zone"
            data-tutorial-id="qidahen-chronology-zone"
            data-chronology-expanded={expanded ? 'true' : 'false'}
            data-ui-anchor="left-top"
            style={{
                left,
                top: `calc(${top}px + var(--qidahen-mobile-top-inset, 0px))`,
            }}
        >
            <button
                type="button"
                data-testid="qidahen-chronology-toggle"
                aria-expanded={expanded}
                onClick={() => setUserExpanded((open) => !open)}
                className="inline-flex items-center gap-2 rounded-[6px] border px-3.5 backdrop-blur-md transition hover:brightness-115"
                style={{
                    height: pillHeight,
                    borderColor: expanded ? '#dfba7a' : 'rgba(197,160,96,0.42)',
                    background: UI_SURFACE.lacquerPanel,
                    color: '#f5ebd2',
                    boxShadow: '0 8px 24px rgba(0,0,0,0.52), inset 0 1px 0 rgba(255,236,196,0.1)',
                }}
            >
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: '#b93b2a', boxShadow: '0 0 6px #b93b2a' }} />
                <span className="whitespace-nowrap text-[12.5px] font-bold tracking-[0.06em]" style={{ color: '#f5ebd2' }}>
                    {t('board.chronology.toggleLabel', {
                        count: cards.length,
                        defaultValue: '纪年卡 ({{count}})',
                    })}
                </span>
                {primaryCard ? (
                    <span
                        className="max-w-[144px] truncate border-l pl-2 text-[12px] font-medium"
                        style={{
                            borderColor: 'rgba(197,160,96,0.3)',
                            color: 'rgba(197,160,96,0.88)',
                        }}
                    >
                        {primaryCard.label}
                    </span>
                ) : null}
                {expanded
                    ? <ChevronUp className="h-3.5 w-3.5 shrink-0 text-[#c5a060]" />
                    : <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#c5a060]" />}
            </button>
            {expanded ? (
                <div className="relative mt-1.5">
                    <div
                        className="flex items-end gap-2 rounded-[8px] border p-2"
                        style={{
                            borderColor: UI_STYLE.goldRimSoft,
                            background: UI_SURFACE.imperialRibbon,
                            boxShadow: '0 12px 26px rgba(10,6,3,0.52), inset 0 1px 0 rgba(255,236,196,0.14)',
                        }}
                    >
                        {cards.slice(0, 2).map((card) => (
                            <YearCardSlot key={card.id} card={card} locale={locale} onMagnify={onMagnify} />
                        ))}
                    </div>
                    {children ? (
                        <div className="absolute left-full top-0 ml-3" data-testid="qidahen-chronology-choice" style={{ width: YEAR_CARD_DIM.width * 2 + 12 }}>
                            {children}
                        </div>
                    ) : null}
                </div>
            ) : null}
        </div>
    );
};
