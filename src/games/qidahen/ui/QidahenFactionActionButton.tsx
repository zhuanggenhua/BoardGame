import React from 'react';
import { useTranslation } from 'react-i18next';
import type { QidahenActionChoice } from '../domain/types';
import { UI_STYLE, UI_SURFACE } from './qidahenTheme';
import { QidahenHoverTip, QidahenHoverTipBody } from './QidahenHoverTip';

export const ActionButton: React.FC<{
    action: QidahenActionChoice;
    focused: boolean;
    recommended?: boolean;
    engaged?: boolean;
    disabled?: boolean;
    onClick: () => void;
}> = ({ action, focused, recommended = false, engaged = false, disabled = false, onClick }) => {
    const { t } = useTranslation('game-qidahen');
    const [tipOpen, setTipOpen] = React.useState(false);
    const [tipAnchor, setTipAnchor] = React.useState<Element | null>(null);
    const borderColor = engaged ? '#dfba7a' : focused ? '#c5a060' : 'rgba(197,160,96,0.34)';
    const background = engaged
        ? UI_SURFACE.cinnabarStitchActive
        : focused
            ? UI_SURFACE.commandRailBtnFocused
            : '#1a120e';
    const textColor = engaged ? '#f5ebd2' : focused ? '#dfba7a' : '#f5ebd2';
    const dotColor = engaged ? '#f5ebd2' : focused ? '#dfba7a' : 'rgba(197,160,96,0.42)';
    const glowShadow = engaged
        ? '0 0 15px rgba(185,59,42,0.65), inset 0 1px 0 rgba(255,236,196,0.18)'
        : focused
            ? '0 0 0 1px rgba(197,160,96,0.28), 0 4px 12px rgba(0,0,0,0.45)'
            : '0 4px 10px rgba(0,0,0,0.42), inset 0 1px 0 rgba(255,236,196,0.04)';
    const showTip = (target: Element) => {
        setTipAnchor(target);
        setTipOpen(true);
    };
    const hideTip = () => setTipOpen(false);

    return (
        <>
            <button
                type="button"
                data-testid={`qidahen-action-${action.id}`}
                data-tutorial-id={`qidahen-action-${action.id}`}
                data-qidahen-tutorial-recommended={recommended ? 'true' : undefined}
                title={action.detail}
                disabled={disabled}
                className="qidahen-faction-action group relative inline-flex h-[48px] min-w-[132px] w-full items-center justify-between gap-2 overflow-visible rounded-[5px] border px-3.5 text-left text-[14px] font-semibold tracking-[0.12em] transition-all duration-150 hover:border-[#dfba7a] hover:bg-[#281b13] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#c5a060]/60 disabled:cursor-not-allowed disabled:opacity-45"
                onClick={onClick}
                onMouseEnter={(event) => showTip(event.currentTarget)}
                onMouseLeave={hideTip}
                onFocus={(event) => showTip(event.currentTarget)}
                onBlur={hideTip}
                style={{
                    borderColor,
                    background,
                    color: textColor,
                    boxShadow: glowShadow,
                    outline: recommended && !engaged ? '2px solid #f5ebd2' : undefined,
                    outlineOffset: 3,
                }}
            >
                {engaged ? (
                    <>
                        <span
                            aria-hidden="true"
                            className="pointer-events-none absolute -left-[2px] -top-[2px] h-[7px] w-[7px] border-l-2 border-t-2 border-[#c5a060]"
                        />
                        <span
                            aria-hidden="true"
                            className="pointer-events-none absolute -bottom-[2px] -right-[2px] h-[7px] w-[7px] border-b-2 border-r-2 border-[#c5a060]"
                        />
                    </>
                ) : null}
                <span className="min-w-0 whitespace-nowrap group-hover:text-[#dfba7a]">{action.label}</span>
                <span
                    aria-hidden="true"
                    className={`shrink-0 rounded-full transition-colors ${engaged ? 'h-2 w-2 shadow-[0_0_6px_#f5ebd2]' : 'h-1.5 w-1.5 group-hover:bg-[#dfba7a]'}`}
                    style={{ background: dotColor }}
                />
            </button>
            <QidahenHoverTip
                open={tipOpen && !disabled}
                anchor={tipAnchor}
                placement="left"
                testId={`qidahen-action-tooltip-${action.id}`}
            >
                <QidahenHoverTipBody
                    header={t('board.actions.tooltipHeader', { defaultValue: '功能说明' })}
                    cost={t('board.actions.tooltipCost', {
                        cost: action.cost,
                        defaultValue: '花费 {{cost}}',
                    })}
                    title={action.label}
                    detail={action.detail}
                />
            </QidahenHoverTip>
        </>
    );
};
