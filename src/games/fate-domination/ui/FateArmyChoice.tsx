import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CardPreview } from '../../../components/common/media/CardPreview';
import { CardInspectButton } from '../../../components/common/overlays/CardInspectButton';
import type { InteractionDescriptor } from '../../../engine/systems/InteractionSystem';
import { useTouchLongPress } from '../../../hooks/ui/useTouchLongPress';
import { FATE_ATTACK_BY_ID } from '../data';
import { fateCardPreview } from '../data/cardArtwork';
import { FATE_ARMY_COUNT, type FateArmyChoiceData } from '../domain/armyChoice';
import { FateFocusChoiceModal } from './FateFocusChoiceModal';
import './army-choice.css';

interface Props {
    interaction: InteractionDescriptor<FateArmyChoiceData>;
    onConfirm: (optionId: string) => void;
    onCancel: () => void;
    onInspect: (asset: string, name: string) => void;
}

/** 必须直接展示力量 2 与迅捷 2 真实卡牌本体，再配极简数量控制与确认。 */
export function FateArmyChoice({ interaction, onConfirm, onCancel, onInspect }: Props) {
    const { t } = useTranslation('game-fate-domination');
    const [strengthCount, setStrengthCount] = useState(3);
    const agilityCount = FATE_ARMY_COUNT - strengthCount;
    const strengthCard = FATE_ATTACK_BY_ID.cardB1;
    const agilityCard = FATE_ATTACK_BY_ID.cardQ1;
    const touch = useTouchLongPress<string, { asset: string; name: string }>({
        enabled: true,
        durationMs: 500,
        moveCancelPx: 10,
        clickBlockMs: 500,
        onLongPress: (_id, card) => onInspect(card.asset, card.name),
    });

    const cards = [
        {
            key: 'strength' as const,
            card: strengthCard,
            count: strengthCount,
            canAdd: strengthCount < FATE_ARMY_COUNT,
            canRemove: strengthCount > 0,
            add: () => setStrengthCount(current => Math.min(FATE_ARMY_COUNT, current + 1)),
            remove: () => setStrengthCount(current => Math.max(0, current - 1)),
        },
        {
            key: 'agility' as const,
            card: agilityCard,
            count: agilityCount,
            canAdd: agilityCount < FATE_ARMY_COUNT,
            canRemove: agilityCount > 0,
            add: () => setStrengthCount(current => Math.max(0, current - 1)),
            remove: () => setStrengthCount(current => Math.min(FATE_ARMY_COUNT, current + 1)),
        },
    ];

    const optionDisabled = Boolean(interaction.data.options.find(option => option.id === String(strengthCount))?.disabled);

    return (
        <FateFocusChoiceModal
            className="fd-army-choice"
            title={t('ui.armyChoice.label')}
            testId="fate-army-choice"
            onCancel={onCancel}
            useModalBase
            optionsClassName="fd-collection-actions fd-army-choice-actions"
            cardNode={
            <div className="fd-army-choice-cards">
                {cards.map(({ key, card, count, canAdd, canRemove, add, remove }) => (
                    <div key={card.id} className="fd-army-choice-col">
                        <div className="fd-army-card-shell group">
                            <button
                                type="button"
                                className="fd-army-card-btn"
                                aria-label={t('ui.armyChoice.addCard', { name: card.name })}
                                onPointerDown={event => touch.handlePointerDown(event, card.id, { asset: card.assetPath, name: card.name })}
                                onPointerMove={event => touch.handlePointerMove(event, card.id)}
                                onPointerUp={() => touch.handlePointerUp(card.id)}
                                onPointerCancel={() => touch.handlePointerUp(card.id)}
                                onContextMenu={event => { event.preventDefault(); onInspect(card.assetPath, card.name); }}
                                onClick={() => { if (!touch.shouldBlockClick(card.id) && canAdd) add(); }}
                            >
                                <CardPreview previewRef={fateCardPreview(card.assetPath)} title={card.name} style={{ width: '100%' }} />
                            </button>
                            <CardInspectButton
                                ariaLabel={t('ui.hand.enlargeCard', { name: card.name })}
                                sourceCardId={card.id}
                                buttonSize="32px"
                                onInspect={() => onInspect(card.assetPath, card.name)}
                            />
                        </div>
                        <div className="fd-army-stepper" data-army-type={key}>
                            <button
                                type="button"
                                className="fd-army-step-btn"
                                aria-label={t('ui.armyChoice.decrease', { name: card.name })}
                                disabled={!canRemove}
                                onClick={remove}
                            >
                                −
                            </button>
                            <span className="fd-army-step-count" data-testid={`fate-army-count-${key}`}>
                                {t('ui.armyChoice.cardCount', { count })}
                            </span>
                            <button
                                type="button"
                                className="fd-army-step-btn"
                                aria-label={t('ui.armyChoice.increase', { name: card.name })}
                                disabled={!canAdd}
                                onClick={add}
                            >
                                +
                            </button>
                        </div>
                    </div>
                ))}
            </div>}
        >
                <span className="fd-army-total" role="status">{strengthCount + agilityCount} / {FATE_ARMY_COUNT}</span>
                <button
                    type="button"
                    className="fd-cut is-primary"
                    disabled={optionDisabled}
                    data-testid="fate-army-confirm"
                    onClick={() => onConfirm(String(strengthCount))}
                >
                    {t('ui.rin.confirm')}
                </button>
        </FateFocusChoiceModal>
    );
}
