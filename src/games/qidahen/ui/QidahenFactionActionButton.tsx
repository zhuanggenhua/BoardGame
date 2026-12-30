import React from 'react';
import { useTranslation } from 'react-i18next';
import type { QidahenActionChoice } from '../domain/types';
import { Swords, Users, ScrollText, Flag, Layers } from 'lucide-react';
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
    const Icon = action.id==='raid' ? Swords : action.id==='recruit' ? Users : action.id==='grant-pardon' ? ScrollText : Flag;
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
                aria-pressed={engaged || focused}
                disabled={disabled}
                className="qidahen-faction-action qh-command"
                onClick={onClick}
                onMouseEnter={(event) => showTip(event.currentTarget)}
                onMouseLeave={hideTip}
                onFocus={(event) => showTip(event.currentTarget)}
                onBlur={hideTip}
            >
                <Icon size={21} aria-hidden="true"/>
                <span>{action.label}</span>
                {action.cost>0 && <small aria-label={t('board.actions.tooltipCost',{cost:action.cost})}><Layers size={15}/>{action.cost}</small>}
            </button>
            <QidahenHoverTip
                open={tipOpen && !disabled}
                anchor={tipAnchor}
                placement="right"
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
