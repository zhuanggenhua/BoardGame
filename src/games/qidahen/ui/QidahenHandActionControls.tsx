import type React from 'react';
import { useTranslation } from 'react-i18next';
import type { useQidahenTurnInput } from './useQidahenTurnInput';
import { getActionChoiceById } from '../domain/factionActionWindow';
import { ActionButton } from './QidahenFactionActionButton';
/** 手牌实体仍在手中选择，通用军令与轮盘共用左侧操作带。 */
export function QidahenHandActionControls({ input, recommendedOptionIds = [], footer, army }: {
    army?:{name:string;cancel:()=>void};
    input: ReturnType<typeof useQidahenTurnInput>;
    recommendedOptionIds?: readonly string[];
    footer?: React.ReactNode;
}) {
    const { t } = useTranslation('game-qidahen');
    if (!input.active || input.step !== 'menu' && input.step !== 'finish-hand') return null;
    const directOptions = input.handOptions.filter(option => !option.value.sourceHandCardId);
    if (directOptions.length === 0 && !footer) return null;
    return <div className="qh-commands" data-testid="qidahen-faction-actions" data-ui-anchor="left-top">
        {army ? <button type="button" className="qh-army-choice" data-testid="qidahen-army-choice" onClick={army.cancel}>
            {t('board.turnChoice.raidTarget', { army: army.name })}{'\u3000'}×
        </button> : directOptions.length>0 && <h3>{t('board.turnChoice.factionActions')}</h3>}
        {directOptions.map(option => {
            const action = getActionChoiceById(option.value.actionId);
            return action ? <ActionButton key={option.id} action={action} focused={!!army && action.id==='raid'} disabled={!input.canAct || option.disabled}
                recommended={recommendedOptionIds.includes(option.id)}
                onClick={() => input.choose(option.id)} /> : null;
        })}
        {footer}
    </div>;
}
