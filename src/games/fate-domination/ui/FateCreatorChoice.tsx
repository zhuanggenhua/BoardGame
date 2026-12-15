import { useTranslation } from 'react-i18next';
import { FateFocusChoiceModal } from './FateFocusChoiceModal';

export function FateCreatorChoice({ maximum, onChoose, onCancel }: { maximum: number; onChoose: (amount: number) => void; onCancel: () => void }) {
    const { t } = useTranslation('game-fate-domination');
    return <FateFocusChoiceModal
        title={t('ui.creator.title')}
        className="fd-invest"
        cardAsset="fate-domination/master-components/m_zouken/creator"
        onCancel={onCancel}
    >
        {Array.from({ length: maximum }, (_, index) => index + 1).map(amount =>
            <button key={amount} aria-label={t('ui.creator.option',{amount,cost:amount*2})} type="button" onClick={() => onChoose(amount)}><span className="fd-creator-cost">{t('ui.creator.cost',{amount:amount*2})}</span></button>)}
    </FateFocusChoiceModal>;
}
