import { ModalBase } from '../../../components/common/overlays/ModalBase';
import { useTranslation } from 'react-i18next';

export function FateCreatorChoice({ maximum, onChoose, onCancel }: { maximum: number; onChoose: (amount: number) => void; onCancel: () => void }) {
    const { t } = useTranslation('game-fate-domination');
    return <ModalBase closeOnBackdrop={false} overlayClassName="!bg-black/75">
        <section className="fd-post-battle-choice fd-master-choice" role="dialog" aria-modal="true" aria-label={t('ui.creator.title')}>
            <header><h2>{t('ui.creator.title')}</h2></header>
            <div className="fd-post-battle-options">
                {Array.from({ length: maximum }, (_, index) => index + 1).map(amount =>
                    <button key={amount} type="button" onClick={() => onChoose(amount)}>{t('ui.creator.option', { amount, cost: amount * 2 })}</button>)}
                <button type="button" onClick={onCancel}>{t('ui.creator.cancel')}</button>
            </div>
        </section>
    </ModalBase>;
}
