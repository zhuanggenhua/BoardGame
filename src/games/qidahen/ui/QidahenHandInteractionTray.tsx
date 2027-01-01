import React from 'react';
import { useTranslation } from 'react-i18next';
import { QIDAHEN_WHEEL_DISPATCH_PAYMENT_REQUIRED } from '../domain/wheelDispatchPayment';
import type { QidahenHandInteractionView } from './handInteractionView';
import { QIDAHEN_OPTION_B_GEOMETRY } from './hudOptionBLayout';
import { UI_STYLE, UI_SURFACE } from './qidahenTheme';

interface Props {
    interaction: QidahenHandInteractionView | null;
    bottom?: number;
    onResolveHandLimitDiscard: () => void;
    onConfirmSelectedAction: () => void;
    onCancelSelectedActionPreview: () => void;
    onResolveSunYuanhuaTech: (decision: 'confirm' | 'skip') => void;
    onConfirmWheelDispatchPayment: () => void;
    onConfirmWheelRecruitTrainPayment: () => void;
    onConfirmTurnChoice: () => void;
}

const BUTTON_CLASS = 'inline-flex min-h-[38px] min-w-[100px] items-center justify-center rounded-[5px] border px-3.5 text-[13px] font-black transition hover:brightness-110 active:translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-50';

/** 所有手牌确认共用同一个托盘；规则判定由只读投影和原命令入口负责。 */
export const QidahenHandInteractionTray: React.FC<Props> = ({ interaction, bottom, ...actions }) => {
    const { t } = useTranslation('game-qidahen');
    if (!interaction) return null;

    let title: string;
    let status: string;
    let statusTestId: string | undefined;
    let selectedCardsTestId: string | undefined;
    let panelTestId: string;
    let confirmTestId: string;
    let confirmLabel = t('board.handInteraction.confirmDiscard', { defaultValue: '确认弃牌' });
    let onConfirm: () => void;
    let secondary: { testId: string; label: string; onClick: () => void } | undefined;

    switch (interaction.kind) {
        case 'turn-resolution':
            panelTestId = 'qidahen-turn-hand-payment';
            statusTestId = 'qidahen-turn-selected-count';
            selectedCardsTestId = 'qidahen-turn-selected-card-summary';
            confirmTestId = 'qidahen-turn-confirm';
            if (!interaction.discard) confirmLabel = t('board.turnChoice.confirm');
            title = interaction.title;
            status = interaction.selectedUnits.length > 0
                ? t('board.turnChoice.selectedSupport', { cards: interaction.selectedCount, units: interaction.selectedUnits.length })
                : t('board.turnChoice.selectedCards', { cards: interaction.selectedCount });
            onConfirm = actions.onConfirmTurnChoice;
            break;
        case 'wheel-dispatch':
            panelTestId = 'qidahen-wheel-dispatch-payment-panel';
            statusTestId = 'qidahen-wheel-dispatch-payment-status';
            selectedCardsTestId = 'qidahen-wheel-dispatch-payment-selected-cards';
            confirmTestId = 'qidahen-wheel-dispatch-payment-confirm';
            title = t('board.handInteraction.wheelDispatchPaymentTitle', { defaultValue: '进攻调度 · 弃牌' });
            status = t('board.handInteraction.wheelDispatchPaymentStatus', {
                required: QIDAHEN_WHEEL_DISPATCH_PAYMENT_REQUIRED, selected: interaction.selectedCount,
                defaultValue: '需弃 {{required}} 张 · 已选 {{selected}} 张',
            });
            onConfirm = actions.onConfirmWheelDispatchPayment;
            break;
        case 'wheel-recruit-train':
            panelTestId = 'qidahen-wheel-recruit-train-payment-panel';
            statusTestId = 'qidahen-wheel-recruit-train-payment-status';
            selectedCardsTestId = 'qidahen-wheel-recruit-train-selected-card';
            confirmTestId = 'qidahen-wheel-recruit-train-payment-confirm';
            title = interaction.extraTraining
                ? t('board.wheelRecruitTrain.extraPaymentTitle', { defaultValue: '额外训练 · 弃牌' })
                : t('board.wheelRecruitTrain.paymentTitle', { defaultValue: '征兵训练 · 弃牌' });
            status = interaction.extraTraining
                ? t('board.wheelRecruitTrain.extraPaymentStatus', { defaultValue: '额外弃 1 张手牌，增加 1 次训练。' })
                : t('board.wheelRecruitTrain.paymentStatus', { defaultValue: '弃 1 张手牌，最多进行 4 次征兵或训练。' });
            onConfirm = actions.onConfirmWheelRecruitTrainPayment;
            break;
        case 'action':
            panelTestId = 'qidahen-action-payment-panel';
            statusTestId = 'qidahen-action-payment-status';
            selectedCardsTestId = 'qidahen-action-payment-selected-cards';
            confirmTestId = 'qidahen-action-payment-confirm';
            title = interaction.action.label;
            status = interaction.action.id === 'upgrade-armament'
                ? t('board.handInteraction.armamentPaymentStatus', {
                    cost: interaction.action.cost, selected: interaction.selectedCount,
                    defaultValue: '已选 {{selected}} / 2 · 含 1 张军备牌 + 弃 1 张手牌',
                })
                : t('board.handInteraction.actionPaymentStatus', {
                    cost: interaction.action.cost, selected: interaction.selectedCount,
                    defaultValue: '需弃 {{cost}} 张 · 已选 {{selected}} 张',
                });
            confirmLabel = interaction.action.id==='raid' ? '发起突袭' : interaction.action.id === 'upgrade-armament'
                ? t('board.handInteraction.confirmUseArmament', { defaultValue: '使用并升级' })
                : t('board.handInteraction.confirmExecute', { defaultValue: '确认执行' });
            if(interaction.playedCard){
                title=interaction.playedCard;
                const upgrade=interaction.action.id==='upgrade-armament';
                const remaining=interaction.action.cost-interaction.selectedCount;
                status=upgrade ? (interaction.canConfirm?'军备留场，另弃一张牌':'再选一张手牌弃置')
                    : remaining>0 ? `还需弃 ${remaining} 张手牌` : interaction.action.cost>1 ? '费用已选齐' : '事件牌';
                if(interaction.regionHint) status=interaction.regionHint;
                confirmLabel=upgrade?'确认研发':'打出事件';
            } else if (interaction.selectedCount > interaction.selectedCardLabels.length) {
                status = `已选 ${interaction.selectedCardLabels.length} 张，抵 ${interaction.selectedCount} / ${interaction.action.cost} 张`;
            }
            onConfirm = actions.onConfirmSelectedAction;
            secondary = {
                testId: 'qidahen-action-payment-cancel',
                label: t('board.handInteraction.cancelAction', { defaultValue: '取消本次行动' }),
                onClick: actions.onCancelSelectedActionPreview,
            };
            break;
        case 'hand-limit':
            panelTestId = 'qidahen-hand-limit-discard-selection';
            confirmTestId = 'qidahen-resolve-hand-limit-discard';
            if (interaction.selection.pairsLeft) {
                title = '劫掠 · 选一张保留';
                status = `另 1 张弃置 · 剩余 ${interaction.selection.pairsLeft} 组`;
                confirmLabel = '确认保留';
                onConfirm = actions.onResolveHandLimitDiscard;
                break;
            }
            title = '弃牌至 ' + interaction.selection.handLimit + ' 张';
            status = interaction.canConfirm ? '已选足，确认弃牌' :
                '还需点选 ' + (interaction.selection.requiredDiscardCount - interaction.selectedCount) + ' 张手牌';
            onConfirm = actions.onResolveHandLimitDiscard;
            break;
        case 'sun-yuanhua':
            panelTestId = 'qidahen-sun-yuanhua-tech-selection';
            confirmTestId = 'qidahen-sun-yuanhua-tech-confirm';
            title = interaction.title;
            status = t('board.handInteraction.sunYuanhuaStatus', {
                requiredCardCount: interaction.requiredCardCount, selected: interaction.selectedCount,
                defaultValue: '需弃 {{requiredCardCount}} 张 · 已择 {{selected}}',
            });
            confirmLabel = t('board.handInteraction.confirmSunYuanhua', { defaultValue: '确认打科技' });
            onConfirm = () => actions.onResolveSunYuanhuaTech('confirm');
            secondary = {
                testId: 'qidahen-sun-yuanhua-tech-skip',
                label: t('board.handInteraction.skipSunYuanhua', { defaultValue: '跳过孙元化科技' }),
                onClick: () => actions.onResolveSunYuanhuaTech('skip'),
            };
            break;
    }

    const payment = 'selectedCardLabels' in interaction;
    const trayBottom = bottom ?? QIDAHEN_OPTION_B_GEOMETRY.bottomDock.handInteractionTrayBottom;
    return (
        <div
            className="pointer-events-auto absolute left-1/2 z-[75] w-[740px] max-w-[calc(100%-400px)]"
            data-testid="qidahen-hand-interaction-tray"
            data-tutorial-id="qidahen-hand-interaction-tray"
            data-hand-interaction-kind={interaction.kind}
            data-hand-interaction-action={interaction.kind === 'action' ? interaction.action.id : undefined}
            style={{
                bottom: `calc(${trayBottom}px + var(--qidahen-mobile-bottom-inset, 0px))`,
                transform: 'translateX(-50%)',
            }}
        >
            <div
                key={interaction.kind} className="qh-payment flex items-center justify-between gap-4 border px-6 py-3 backdrop-blur-md"
                data-testid={panelTestId}
                data-discard={(interaction.kind === 'hand-limit' || (interaction.kind === 'turn-resolution' && interaction.discard)) || undefined}
                data-tutorial-id={interaction.kind === 'wheel-recruit-train' ? panelTestId : undefined}
                data-ui-anchor="bottom-hand"
                style={{
                    width: '100%',
                    borderColor: payment ? 'rgba(197,160,96,0.52)' : 'rgba(197,160,96,0.4)',
                    background: UI_SURFACE.lacquerPanel,
                    color: '#f5ebd2',
                    boxShadow: '0 8px 30px rgba(0,0,0,0.72), inset 0 1px 1px rgba(197,160,96,0.28)',
                }}
            >
                <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[19px] font-bold tracking-[0.04em]" style={{ color: '#dfba7a' }}>{title}</span>
                        <span className="text-[12.5px]" style={{ color: 'rgba(122,94,48,0.85)' }}>·</span>
                        <span className="text-[13px] font-semibold" aria-live="polite" data-testid={statusTestId} style={{ color: '#decaa3' }}>
                            {status}
                        </span>
                    </div>
                    {payment && !(interaction.kind==='action' && interaction.playedCard) && interaction.selectedCardLabels.length > 0 ? (
                        <div className="mt-0.5 text-[12.5px] font-bold" data-testid={selectedCardsTestId} style={{ color: '#dfba7a' }}>
                            {t('board.handInteraction.actionPaymentSelectedCards', {
                                cards: interaction.selectedCardLabels.join('、'), defaultValue: '已选：{{cards}}',
                            })}
                        </div>
                    ) : null}
                    {interaction.kind === 'turn-resolution' && interaction.selectedUnits.length > 0 ? <div className="mt-0.5 pl-4 text-[12px]" data-testid="qidahen-turn-selected-unit-summary" style={{ color: '#decaa3' }}>
                        {interaction.selectedUnits.map(unit => t('board.turnChoice.selectedUnit', unit)).join('、')}
                    </div> : null}
                    {interaction.kind === 'action' && interaction.action.id === 'raid' ? (
                        <div className="mt-0.5 pl-4 text-[12px]" data-testid="qidahen-action-payment-hint" style={{ color: '#c5b188' }}>
                            {interaction.raidTarget
                                ? interaction.raidTarget.resolutionHint
                                : t(interaction.raidSourceSelected ? 'board.handInteraction.raidPaymentInvalidTarget' : 'board.handInteraction.raidPaymentSelectSource', {
                                    defaultValue: interaction.raidSourceSelected ? '在地图上选择目标地区' : '在地图上选择出兵地区',
                                })}
                        </div>
                    ) : null}
                </div>
                <div className="flex shrink-0 items-center justify-end gap-2">
                    {secondary ? (
                        <button
                            type="button"
                            data-testid={secondary.testId}
                            className={BUTTON_CLASS}
                            onClick={secondary.onClick}
                            style={{
                                borderColor: 'rgba(197,160,96,0.34)',
                                background: '#1f1712',
                                color: '#c5b188',
                            }}
                        >
                            {secondary.label}
                        </button>
                    ) : null}
                    <button
                        type="button"
                        data-testid={confirmTestId}
                        disabled={!interaction.canConfirm}
                        className={BUTTON_CLASS}
                        onClick={onConfirm}
                        style={{
                            borderColor: '#dfba7a',
                            background: UI_SURFACE.cinnabarStitchActive,
                            color: '#f5ebd2',
                            boxShadow: '0 0 12px rgba(185,59,42,0.55), inset 0 1px 0 rgba(255,236,196,0.2)',
                        }}
                    >
                        {confirmLabel}
                    </button>
                </div>
            </div>
        </div>
    );
};
