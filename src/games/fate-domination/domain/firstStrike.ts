import { fateBattleOpponents } from './battleAwards';
import { isFateBasicAttackDefinition } from './ridingChoice';
import { projectFatePlayedCards } from './playerView';
import { resolveFateAttack } from './attackSelection';
import type { FateDominationCore } from './types';

/** 一之太刀只允许关闭同场对手公开的基础攻击。席位视图不含对方的手牌区。 */
export function fateFirstStrikeTargets(core: FateDominationCore, actorId: string) {
    return fateBattleOpponents(core, actorId).flatMap(ownerId => {
        const owner = core.players[ownerId];
        const visible = owner.publicView?.playedCards ?? projectFatePlayedCards(owner, actorId);
        return visible.flatMap(instance => {
            if (instance.definitionId === 'hidden' || owner.faceDownAttackIds.includes(instance.id)) return [];
            const card = resolveFateAttack({ ...owner, hand: visible }, instance.id);
            if (card?.kind !== 'hand' || !isFateBasicAttackDefinition(card.definition)) return [];
            return [{ id: instance.id, name: card.definition.name, asset: card.definition.assetPath, ownerId }];
        });
    });
}
