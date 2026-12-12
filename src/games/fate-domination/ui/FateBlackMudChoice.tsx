import { useTranslation } from 'react-i18next';
import { ModalBase } from '../../../components/common/overlays/ModalBase';
import type { InteractionDescriptor, SimpleChoiceData } from '../../../engine/systems/InteractionSystem';

export function FateBlackMudChoice({ interaction, onChoose }: { interaction: InteractionDescriptor<SimpleChoiceData>; onChoose: (id: string) => void }) {
    const { t } = useTranslation('game-fate-domination');
    return <ModalBase closeOnBackdrop={false} overlayClassName="!bg-black/75">
        <section className="fd-post-battle-choice fd-master-choice" role="dialog" aria-modal="true" aria-label={t('ui.blackMud.title')}>
            <header><h2>{t('ui.blackMud.title')}</h2></header>
            <div className="fd-post-battle-options">{interaction.data.options.map(option =>
                <button key={option.id} type="button" disabled={option.disabled} onClick={() => onChoose(option.id)}>{t(option.id === 'use' ? 'ui.blackMud.use' : 'ui.blackMud.skip')}</button>)}</div>
        </section>
    </ModalBase>;
}
