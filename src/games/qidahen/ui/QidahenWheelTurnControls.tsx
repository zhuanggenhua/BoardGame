import { useTranslation } from 'react-i18next';
import type { useQidahenTurnInput } from './useQidahenTurnInput';
import { UI_STYLE, UI_SURFACE } from './qidahenTheme';

type TurnInput = Pick<ReturnType<typeof useQidahenTurnInput>, 'active' | 'step' | 'season' | 'options' | 'handOptions' | 'canAct' | 'choose'>;

/** 普通落点直接操作印刷行动名；季节格未印出各项行动或有结束轮盘选项时，收敛进轮盘底座底栏。 */
export function QidahenWheelTurnControls({ input, labelPoint, labelCount }: {
    input: TurnInput; labelPoint: { x: number; y: number }; labelCount: number;
}) {
    const { t } = useTranslation('game-qidahen');
    if (!input.active || input.step !== 'menu') return null;
    const actions = input.options.filter(option => option.value.kind !== 'choose-hand' && option.id !== 'finish-slot');
    const finish = input.options.find(option => option.id === 'finish-slot');
    const hasFooterControls = (input.season && actions.length > 0) || finish != null;
    // 与轮盘同一384单位坐标；两个独立印刷行动对应各自竖排文字，复合行动共用整组文字。
    const labelIndex = (id: string) => id === 'reclaim' || id === 'diplomacy' ? 0 : id === 'military-farm' || id === 'hire' ? 1 : null;
    return <>
        {!input.season ? actions.map(option => {
            const index = labelIndex(option.id);
            const width = index == null ? labelCount * 19 + 6 : 23;
            const x = labelPoint.x + (index == null ? 0 : (index - (labelCount - 1) / 2) * 19);
            return <button key={option.id} type="button" aria-label={option.label}
                data-testid={`qidahen-turn-option-${option.id}`} data-tutorial-id={`qidahen-turn-option-${option.id}`}
                disabled={!input.canAct || option.disabled} onClick={() => input.choose(option.id)}
                className="pointer-events-auto absolute z-20 rounded border border-green-900/70 bg-green-300/15 hover:bg-green-300/35 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-400 disabled:opacity-40"
                style={{ left: `${(x - width / 2) / 384 * 100}%`, top: `${(labelPoint.y - 25) / 384 * 100}%`, width: `${width / 384 * 100}%`, height: `${50 / 384 * 100}%` }}>
                <span className="sr-only">{option.label}</span>
            </button>;
        }) : null}
        {hasFooterControls ? (
            <div
                className="pointer-events-auto absolute left-1/2 top-full z-20 mt-2 flex w-[240px] flex-col gap-1.5"
                style={{ transform: 'translateX(-50%)' }}
            >
                {input.season ? actions.map(option => (
                    <button key={option.id} type="button"
                        data-testid={`qidahen-turn-option-${option.id}`} data-tutorial-id={`qidahen-turn-option-${option.id}`}
                        disabled={!input.canAct || option.disabled} onClick={() => input.choose(option.id)}
                        className="min-h-10 w-full whitespace-nowrap rounded-[6px] border px-3.5 text-[13.5px] font-bold tracking-[0.05em] backdrop-blur-md transition hover:brightness-115 disabled:opacity-40"
                        style={{
                            borderColor: 'rgba(197,160,96,0.45)',
                            background: UI_SURFACE.lacquerPanel,
                            color: '#f5ebd2',
                            boxShadow: '0 8px 20px rgba(0,0,0,0.52), inset 0 1px 0 rgba(255,236,196,0.1)',
                        }}>
                        {option.label}
                    </button>
                )) : null}
                {finish ? (
                    <button type="button" data-testid="qidahen-turn-option-finish-slot" data-tutorial-id="qidahen-turn-option-finish-slot"
                        disabled={!input.canAct} onClick={() => input.choose(finish.id)}
                        className="min-h-10 w-full whitespace-nowrap rounded-[6px] border px-3.5 text-[13px] font-semibold tracking-[0.04em] backdrop-blur-md transition hover:border-[#dfba7a] hover:text-[#f5ebd2] disabled:opacity-40"
                        style={{
                            borderColor: 'rgba(197,160,96,0.38)',
                            background: 'rgba(20,12,9,0.92)',
                            color: '#decaa3',
                            boxShadow: '0 6px 16px rgba(0,0,0,0.45)',
                        }}>
                        {input.season ? finish.label : t(actions.length ? 'board.turnChoice.skipRemainingWheel' : input.handOptions.length ? 'board.turnChoice.finishWheel' : 'board.turnChoice.endTurn')}
                    </button>
                ) : null}
            </div>
        ) : null}
    </>;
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
