import { FateContextActionBar } from './FateContextActionBar';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { InteractionDescriptor, SimpleChoiceData } from '../../../engine/systems/InteractionSystem';

/** The player seat supplies the target; this control supplies the remaining amount decision. */
export function FateZoukenDrainChoice({ interaction, nameFor, onChoose, children }: {
    interaction: InteractionDescriptor<SimpleChoiceData>;
    nameFor: (id: string) => string;
    onChoose: (id: string) => void;
    children: (targetIds: string[], selectTarget: (id: string) => void, selectedTarget: string | null, controls: React.ReactNode) => React.ReactNode;
}) {
    const { t } = useTranslation('game-fate-domination');
    const [target, setTarget] = useState<string | null>(null);
    const options = interaction.data.options.filter(option => !option.disabled && option.id !== 'skip');
    const skip = interaction.data.options.find(option => option.id === 'skip' && !option.disabled);
    const targets = [...new Set(options.map(option => option.id.split(':')[0]))];
    const amounts = options.filter(option => option.id.split(':')[0] === target);
    const controls = <FateContextActionBar testId="fate-drain-choice"
            hint={target ? t('ui.zoukenDrain.chooseAmount', { name: nameFor(target) }) : t('ui.zoukenDrain.chooseTarget')}
            actions={<>
                {amounts.map(option => <button type="button" key={option.id} onClick={() => onChoose(option.id)}>{t('ui.zoukenDrain.amount', { amount: option.id.split(':')[1] })}</button>)}
                {skip && <button type="button" onClick={() => onChoose(skip.id)}>{t('ui.zoukenDrain.skip')}</button>}
            </>}/>;
    return <>{children(targets, setTarget, target, controls)}</>;
}
