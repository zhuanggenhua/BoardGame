import { MAGE_WARS_EVENTS as E } from './events';
import { isMageWarsPentagramArenaObject, isMageWarsLivingArenaObject } from './spellRules';
import type { MageWarsCore, MageWarsEvent } from './types';

// 仅由攻击掷骰后的实际伤害驱动。维持、屏障和陷阱都不是生物攻击。
export function appendCreatureAttackTriggers(
    events: MageWarsEvent[], core: MageWarsCore, attackerId: string, targetId: string,
    damage: number, lethal: boolean, sourceCommandType: string | undefined, timestamp: number,
): void {
    if (damage <= 0) return;
    const attacker = core.players[attackerId] ?? core.objects[attackerId];
    const target = core.players[targetId] ?? core.objects[targetId];
    if (!attacker || !target || ('kind' in attacker && attacker.kind !== 'creature')
        || ('kind' in target && target.kind !== 'creature')) return;
    const owner = 'ownerId' in attacker ? attacker.ownerId : attacker.id;
    const enemy = 'ownerId' in target ? target.ownerId : target.id;
    const reaper = core.objects[attackerId];
    if (reaper?.bond?.kind === 'reaper' && reaper.reaperStrikeRound !== core.turnNumber
        && (!core.objects[targetId] || isMageWarsLivingArenaObject(core.objects[targetId]))
        && !events.some(e => e.type === E.MAGE_GIFT_AVAILABLE && e.payload.kind === 'heal' && e.payload.objectId === attackerId)) {
        events.push({ type:E.MAGE_GIFT_AVAILABLE, payload:{kind:'heal', objectId:attackerId, playerId:reaper.bond.playerId},
            sourceCommandType, timestamp });
    }
    if (owner === enemy) return;

    const roundNumber = core.turnNumber;
    const meta = { sourceCommandType, timestamp };
    const pending = events.filter(event => event.type === E.ATTACK_MARKER_GAINED);
    if (core.objects[targetId]?.sourceSpellCardId === 2903
        && (core.objects[targetId].rageMarkers ?? 0) + pending.filter(e => e.payload.objectId === targetId).length < 3) {
        events.push({ type: E.ATTACK_MARKER_GAINED, payload: { objectId: targetId, marker: 'rage', roundNumber }, ...meta });
    }
    for (const source of Object.values(core.objects)) {
        if (lethal && source.ownerId === enemy && source.sourceSpellCardId === 2817 && source.id !== targetId
            && source.wrathRoundNumber !== roundNumber && (source.wrathMarkers ?? 0) < 4
            && !pending.some(e => e.payload.objectId === source.id)) {
            events.push({ type: E.ATTACK_MARKER_GAINED, payload: { objectId: source.id, marker: 'wrath', roundNumber }, ...meta });
        }
        if (source.ownerId !== owner || !isMageWarsPentagramArenaObject(source)) continue;
        const credited = new Set(source.pentagramRoundNumber === roundNumber ? source.pentagramTargetObjectIdsThisRound : []);
        for (const event of events) {
            if (event.type === E.AREA_CONJURATION_MANA_GAINED && event.payload.objectId === source.id) {
                credited.add(event.payload.targetObjectId);
            }
        }
        if (credited.size < 2 && !credited.has(targetId)) {
            events.push({ type: E.AREA_CONJURATION_MANA_GAINED, payload: { objectId: source.id,
                attackerObjectId: attackerId, targetObjectId: targetId, amount: 1, roundNumber }, ...meta });
        }
    }
}
