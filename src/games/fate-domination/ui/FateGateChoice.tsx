import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { OptimizedImage } from '../../../components/common/media/OptimizedImage';
import { GATE_TRAITS, fateAttackManaCost, selectedFateAttackCost } from '../domain/attackSelection';
import { canPayFateMana } from '../domain/mana';
import type { PlayerState } from '../domain/types';
import { FateCardCost } from './FateCardCost';
import { FateFocusChoiceModal } from './FateFocusChoiceModal';

const labels = { '力量': 'strength', '迅捷': 'agility', '魔术': 'magic' } as const;

export function FateGateChoice({ player, round, skillId, onCancel, onConfirm }: {
    player: PlayerState;
    round: number;
    skillId: string;
    onCancel: () => void;
    onConfirm: (traits: string[]) => void;
}) {
    const { t } = useTranslation('game-fate-domination');
    const [traits, setTraits] = useState<string[]>([]);
    const draft = { ...player, gateTraits: traits };
    const cost = fateAttackManaCost(draft, skillId, false, round)!;
    const canPay = (gateTraits: string[]) => canPayFateMana(player, selectedFateAttackCost({ ...player, gateTraits }, round));
    const title = t('ui.gate.title');
    return <FateFocusChoiceModal title={title} testId="fate-gate-choice" className="fd-gate-choice"
        useModalBase onCancel={onCancel} optionsClassName="fd-gate-options"
        cardNode={<div className="fd-focus-card fd-gate-card">
            <OptimizedImage src="fate-domination/skills/sc_gil_2" alt={title}/>
            <FateCardCost base={traits.length} current={cost} showBase/>
        </div>}>
        {GATE_TRAITS.map(trait => {
            const selected = traits.includes(trait);
            const next = selected ? traits.filter(item => item !== trait) : [...traits, trait];
            return <button key={trait} type="button" className="fd-cut" aria-pressed={selected}
                disabled={!selected && !canPay(next)} onClick={() => setTraits(next)}>
                {t(`ui.gate.${labels[trait]}`)}
            </button>;
        })}
        <button type="button" className="fd-cut is-primary" disabled={!canPay(traits)}
            onClick={() => onConfirm(traits)}>{t('ui.board.confirmAttack')}</button>
    </FateFocusChoiceModal>;
}
