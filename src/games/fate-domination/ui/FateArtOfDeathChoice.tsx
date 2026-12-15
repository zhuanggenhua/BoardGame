import { useTranslation } from 'react-i18next';
import type { InteractionDescriptor, SimpleChoiceData } from '../../../engine/systems/InteractionSystem';
import { FateFocusChoiceModal } from './FateFocusChoiceModal';

export function FateArtOfDeathChoice({ interaction, manaGain, onChoose, onCancel }: { interaction: InteractionDescriptor<SimpleChoiceData>; manaGain: number; onChoose: (optionId: string) => void; onCancel?: () => void }) {
    const { t } = useTranslation('game-fate-domination');
    return <FateFocusChoiceModal
        useModalBase
        title={t('ui.artOfDeath.title')}
        className="fd-death"
        cardAsset="fate-domination/master-components/m_ryuunosuke/art-of-death"
        onCancel={onCancel}
    >
        {interaction.data.options.map(option =>
            <button key={option.id} aria-label={t(option.id === 'score' ? 'ui.artOfDeath.score' : 'ui.artOfDeath.mana', { amount: manaGain })} type="button" disabled={option.disabled} onClick={() => onChoose(option.id)}><span aria-hidden="true" className="fd-decision-icon">{option.id==='score'?'✦':'◈'}</span><strong>{t(option.id === 'score' ? 'ui.artOfDeath.shortScore' : 'ui.artOfDeath.shortMana', { amount: manaGain })}</strong></button>)}
    </FateFocusChoiceModal>;
}
