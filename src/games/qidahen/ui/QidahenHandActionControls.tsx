import type React from 'react';
import { useTranslation } from 'react-i18next';
import type { useQidahenTurnInput } from './useQidahenTurnInput';
import { getActionChoiceById } from '../domain/factionActionWindow';
import { ActionButton } from './QidahenFactionActionButton';
import { QIDAHEN_OPTION_B_GEOMETRY } from './hudOptionBLayout';
import { UI_SURFACE } from './qidahenTheme';

/** 势力行动本来就是抽象命令；统一锚定于右下角弃牌堆上方，复刻军令枢要微质感。 */
export function QidahenHandActionControls({ input, recommendedOptionIds = [], footer }: {
    input: ReturnType<typeof useQidahenTurnInput>;
    recommendedOptionIds?: readonly string[];
    footer?: React.ReactNode;
}) {
    const { t } = useTranslation('game-qidahen');
    if (!input.active || input.step !== 'menu' && input.step !== 'finish-hand') return null;
    const directOptions = input.handOptions.filter(option => !option.value.sourceHandCardId);
    if (directOptions.length === 0 && !footer) return null;
    const { right, bottom, buttonRailWidth } = QIDAHEN_OPTION_B_GEOMETRY.lowerRightDock;
    return <div
        className="pointer-events-auto absolute z-[85] flex flex-col items-stretch gap-2 rounded-[8px] border p-2.5 backdrop-blur-md"
        data-testid="qidahen-faction-actions"
        data-ui-anchor="right-bottom"
        style={{
            right: `calc(${right}px - var(--qidahen-mobile-edge-pull, 0px))`,
            bottom: `calc(${bottom}px + var(--qidahen-mobile-bottom-inset, 0px))`,
            width: buttonRailWidth,
            borderColor: 'rgba(197,160,96,0.4)',
            background: UI_SURFACE.lacquerPanel,
            boxShadow: '0 8px 30px rgba(0,0,0,0.72), inset 0 1px 1px rgba(197,160,96,0.28)',
        }}>
        <div
            className="border-b pb-1 text-center text-[11px] font-bold tracking-[0.16em]"
            style={{ color: '#c5a060', borderColor: 'rgba(197,160,96,0.25)' }}
        >
            {t('board.actions.commandRailTitle', { defaultValue: '军令枢要' })}
        </div>
        {footer}
        {directOptions.map(option => {
            const action = getActionChoiceById(option.value.actionId);
            return action ? <ActionButton key={option.id} action={action} focused={false} disabled={!input.canAct || option.disabled}
                recommended={recommendedOptionIds.includes(option.id)}
                onClick={() => input.choose(option.id)} /> : null;
        })}
    </div>;
}
