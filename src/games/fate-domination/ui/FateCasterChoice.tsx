import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CardPreview } from '../../../components/common/media/CardPreview';
import { fateCardPreview } from '../data/cardArtwork';
import { FATE_ATTACK_BY_ID } from '../data';
import { fateWaterSelectionCost } from '../domain/gillesWater';
import type { FateDominationCore, PlaySkillCommand } from '../domain/types';
import { FateFocusChoiceModal } from './FateFocusChoiceModal';

type Payload = PlaySkillCommand['payload'];
type WaterCards = NonNullable<Payload['waterCards']>;
export type CasterIntent = { skillId: string; kind: 'rule-breaker' | 'gilles-water' };

export function FateCasterChoice({core, playerId, intent, nameFor, legal, submit, cancel, inspect}: {
    core: FateDominationCore;
    playerId: string;
    intent: CasterIntent;
    nameFor: (id: string) => string;
    legal: (payload: Payload) => boolean;
    submit: (payload: Payload) => void;
    cancel: () => void;
    inspect: (asset: string, name: string) => void;
}) {
    const { t } = useTranslation('game-fate-domination');
    const [cards, setCards] = useState<WaterCards>([]);
    const { skillId, kind } = intent;
    const player = core.players[playerId];
    const skill = player.skills.find(item => item.id === skillId)!;
    if (kind === 'rule-breaker') {
        return <FateFocusChoiceModal title={skill.name} testId="fate-breaker" useModalBase
            cardAsset="fate-domination/skills/sc_medea_np" optionsClassName="fd-breaker-options" onCancel={cancel}>
            <p className="fd-breaker-prompt">{t('ui.caster.chooseTarget')}</p>
            {core.playerIds.filter(targetPlayerId => legal({skillId, targetPlayerId})).map(targetPlayerId =>
                <button key={targetPlayerId} type="button" className="fd-cut" onClick={() => submit({skillId, targetPlayerId})}>
                    {targetPlayerId === playerId ? t('ui.caster.selfTarget') : nameFor(targetPlayerId)}
                </button>)}
        </FateFocusChoiceModal>;
    }
    const eligible = player.hand.filter(card => !player.activeAttackIds.includes(card.id)
        && ['魔法','魔术'].includes(FATE_ATTACK_BY_ID[card.definitionId]?.type ?? ''));
    return <FateFocusChoiceModal title={skill.name} testId="fate-water" useModalBase
        className="fd-water-choice" optionsClassName="fd-water-actions" onCancel={cancel}
        cardNode={<div className="fd-water-cards">
            {!eligible.length && <span>{t('ui.caster.empty')}</span>}
            {eligible.map(card => {
                const definition = FATE_ATTACK_BY_ID[card.definitionId];
                const selected = cards.find(item => item.cardId === card.id);
                return <div key={card.id} className="fd-water-card">
                    <button type="button" aria-label={t('ui.hand.enlargeCard',{name:definition.name})}
                        onClick={() => inspect(definition.assetPath,definition.name)}>
                        <CardPreview previewRef={fateCardPreview(definition.assetPath)} title={definition.name} style={{width:'100%'}}/>
                    </button>
                    {(['力量','迅捷'] as const).map(type => {
                        const rest = cards.filter(item => item.cardId !== card.id);
                        const next = selected?.type === type ? rest : [...rest,{cardId:card.id,type}];
                        return <button key={type} type="button" className="fd-cut" aria-pressed={selected?.type === type}
                            disabled={!legal({skillId,waterCards:next})} onClick={() => setCards(next)}>
                            {t(type === '力量' ? 'ui.gate.strength' : 'ui.gate.agility')}
                        </button>;
                    })}
                </div>;
            })}
        </div>}>
        <span>{t('ui.caster.cost',{count:cards.length, cost:fateWaterSelectionCost(core,playerId,cards)})}</span>
        <button type="button" className="fd-cut is-primary" disabled={!legal({skillId,waterCards:cards})}
            onClick={() => submit({skillId,waterCards:cards})}>{t('ui.board.confirmAttack')}</button>
    </FateFocusChoiceModal>;
}
