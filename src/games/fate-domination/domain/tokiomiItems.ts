import { FATE_ATTACK_BY_ID } from '../data';
import { fateOccupiedDeploymentSlots, FATE_DEPLOYMENT_BONUSES } from './deployment';
import { isFateBasicAttackDefinition } from './ridingChoice';
import { changeFateMana } from './mana';
import type { FateDominationCore, FateDominationEvent, FateTokiomiItem, UseTokiomiItemCommand } from './types';

export const FATE_TOKIOMI_ITEMS: readonly FateTokiomiItem[] = ['mercury-sword', 'grimoire', 'gem', 'mana-meter'];

export function fateTokiomiAvailableCards(core: FateDominationCore, playerId: string) {
    const player = core.players[playerId];
    return player.hand.filter(card => !player.activeAttackIds.includes(card.id) && !player.selectedAttackIds.includes(card.id));
}
export function fateTokiomiSwordCards(core: FateDominationCore, playerId: string) {
    return core.players[playerId].hand.filter(card => {
        const definition = FATE_ATTACK_BY_ID[card.definitionId];
        return definition && isFateBasicAttackDefinition(definition);
    });
}
export function fateTokiomiMeterSlots(core: FateDominationCore, playerId: string): number[] {
    const player = core.players[playerId], location = player.locationId;
    if (location !== 'miyama' && location !== 'shinto') return [];
    const occupied = new Set(core.battlefield[location].playerIds.flatMap(id => fateOccupiedDeploymentSlots(core.players[id])));
    return FATE_DEPLOYMENT_BONUSES[location].map((_, slot) => slot).filter(slot => !occupied.has(slot));
}
export function validateFateTokiomiItem(core: FateDominationCore, command: UseTokiomiItemCommand): string | undefined {
    const { ownerId, item, cardId, deploymentSlot } = command.payload ?? {};
    const player = core.players[command.playerId], owner = core.players[ownerId];
    if (!player || !owner || owner.masterId !== 'm_tokiomi' || owner.eliminated || !FATE_TOKIOMI_ITEMS.includes(item)) return 'invalidTokiomiItem';
    if (core.phase !== 'action' || core.currentPlayerId !== player.id || player.hasPassedAction) return 'wrongPhase';
    const order = core.turnOrder.filter(id => !core.players[id].eliminated);
    if (!order.slice(-2).includes(player.id)) return 'invalidTokiomiItem';
    if (core.tokiomiItems?.[ownerId]?.[item] || Object.values(core.tokiomiItems ?? {}).some(items => Object.values(items).includes(player.id))) return 'invalidTokiomiItem';
    if (item === 'mercury-sword' && !fateTokiomiSwordCards(core, player.id).some(card => card.id === cardId)) return 'cardTargetRequired';
    if (item === 'grimoire' && (fateTokiomiAvailableCards(core, player.id).length < 2 || !(player.publicView?.deckCount ?? player.deck.length))) return 'invalidTokiomiItem';
    if (item === 'mana-meter' && (deploymentSlot === undefined || !fateTokiomiMeterSlots(core, player.id).includes(deploymentSlot))) return 'invalidDeploymentSlot';
    return undefined;
}
export function reduceFateTokiomiItem(core: FateDominationCore, event: Extract<FateDominationEvent, {type:'FATE_TOKIOMI_ITEM_USED'}>): FateDominationCore {
    const { playerId, ownerId, item, cardId, deploymentSlot } = event.payload;
    const player = core.players[playerId], owner = core.players[ownerId];
    let nextPlayer = player;
    let nextOwner = owner;
    if (item === 'mercury-sword' && cardId) nextPlayer = { ...nextPlayer, attackPowerBonuses: { ...nextPlayer.attackPowerBonuses, [cardId]: (nextPlayer.attackPowerBonuses?.[cardId] ?? 0) + 2 } };
    if (item === 'gem') nextPlayer = { ...nextPlayer, tokiomiGemActive: true };
    if (item === 'mana-meter' && deploymentSlot !== undefined) nextPlayer = { ...nextPlayer, deploymentSlot, secondaryDeploymentSlot: undefined };
    if (playerId === ownerId) nextOwner = nextPlayer;
    if (item === 'gem') nextOwner = { ...nextOwner, ...changeFateMana(nextOwner, -1) };
    if (playerId !== ownerId) nextOwner = { ...nextOwner, victoryPoints: nextOwner.victoryPoints + 1 };
    return { ...core, players: { ...core.players, [playerId]: nextPlayer, [ownerId]: nextOwner }, tokiomiItems: { ...core.tokiomiItems, [ownerId]: { ...core.tokiomiItems?.[ownerId], [item]: playerId } } };
}
export function reduceFateGrimoireStep(core: FateDominationCore, event: Extract<FateDominationEvent,{type:'FATE_TOKIOMI_GRIMOIRE_STEP'}>): FateDominationCore {
    const {playerId, ownerId, stage, cardIds} = event.payload;
    const id = stage === 'owner-discard' ? ownerId : playerId;
    const player = core.players[id], ids = new Set(cardIds);
    if (stage === 'search') {
        const cards = player.deck.filter(card => ids.has(card.id));
        return { ...core, players: { ...core.players, [id]: { ...player, deck: player.deck.filter(card => !ids.has(card.id)), hand: [...player.hand, ...cards] } } };
    }
    const cards = player.hand.filter(card => ids.has(card.id));
    return { ...core, players: { ...core.players, [id]: { ...player, hand: player.hand.filter(card => !ids.has(card.id)), discard: [...player.discard, ...cards] } } };
}
