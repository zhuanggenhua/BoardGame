import { useTranslation } from 'react-i18next';
import type { useQidahenTurnInput } from './useQidahenTurnInput';
import { UI_STYLE, UI_SURFACE } from './qidahenTheme';

type TurnInput = Pick<ReturnType<typeof useQidahenTurnInput>, 'active' | 'step' | 'season' | 'options' | 'handOptions' | 'canAct' | 'choose'>;

/** 同一落点的各项行动独立可点，季节结算和结束行动共享此入口。 */
export function QidahenWheelTurnControls({ input }: { input: TurnInput }) {
    const { t } = useTranslation('game-qidahen');
    if (!input.active || input.step !== 'menu') return null;
    const choices = input.options.filter(option => option.value.kind !== 'choose-hand');
    return <div className="qh-wheel-actions">
        {choices.map(option => <button key={option.id} type="button"
            data-testid={'qidahen-turn-option-' + option.id} data-tutorial-id={'qidahen-turn-option-' + option.id}
            disabled={!input.canAct || option.disabled} onClick={() => input.choose(option.id)}>
            {option.id !== 'finish-slot' || input.season ? option.label :
                t(choices.length > 1 ? 'board.turnChoice.skipRemainingWheel' : input.handOptions.length ? 'board.turnChoice.finishWheel' : 'board.turnChoice.endTurn')}
        </button>)}
    </div>;
}

/** 轮盘已收口但手牌尚未使用时，收纳在右下指令区上缘的放弃选择按钮，不再孤立悬在半空。 */
export function QidahenSkipHandAction({ input }: { input: TurnInput }) {
    const { t } = useTranslation('game-qidahen');
    if (!input.active || input.step !== 'finish-hand') return null;
    return <button type="button" data-testid="qidahen-turn-option-skip-hand" data-tutorial-id="qidahen-turn-option-skip-hand"
        disabled={!input.canAct} onClick={() => input.choose('skip-hand')}
        className="pointer-events-auto min-h-11 w-full whitespace-nowrap rounded-[6px] border px-3.5 text-[13.5px] font-black transition hover:brightness-110 disabled:opacity-40"
        style={{
            borderColor: UI_STYLE.goldRimSoft,
            background: UI_SURFACE.ghostBronzeBtn,
            color: UI_STYLE.mapIvory,
            boxShadow: '0 4px 10px rgba(10,6,3,0.34)',
        }}>
        {t('board.turnChoice.skipHandAndEndTurn')}
    </button>;
}
