import { useTranslation } from 'react-i18next';
import { ModalBase } from '../../../components/common/overlays/ModalBase';
import type { InteractionDescriptor, SimpleChoiceData } from '../../../engine/systems/InteractionSystem';

export function FateZoukenDrainChoice({ interaction, nameFor, onChoose }: { interaction: InteractionDescriptor<SimpleChoiceData>; nameFor: (id: string) => string; onChoose: (id: string) => void }) {
    const { t } = useTranslation('game-fate-domination');
    return <ModalBase closeOnBackdrop={false} overlayClassName="!bg-black/75">
        <section className="fd-post-battle-choice" role="dialog" aria-modal="true" aria-label={t('ui.zoukenDrain.title')}>
            <header><h2>{t('ui.zoukenDrain.title')}</h2></header>
            <div className="fd-post-battle-options">{interaction.data.options.map(option => {
                const [target, amount] = option.id.split(':');
                return <button key={option.id} type="button" disabled={option.disabled} onClick={() => onChoose(option.id)}>{option.id === 'skip' ? t('ui.zoukenDrain.skip') : t('ui.zoukenDrain.option', { name: nameFor(target), amount })}</button>;
            })}</div>
        </section>
    </ModalBase>;
}
