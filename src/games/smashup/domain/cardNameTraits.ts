import type { PlayerId } from '../../../engine/types';
import { getCardDef } from '../data/cards';
import type { BaseInPlay, OngoingActionOnBase, SmashUpCore } from './types';
import { isSameNameDefId } from './utils';
import { isCardSuppressed } from './ongoingEffects';

export const GRIMMS_BLESSING = 'grimms_fairy_tales_grimms_blessing';
const PROJECTED_NAMES = 'publicEffectiveMinionNames';

function actionController(action: OngoingActionOnBase): PlayerId {
    return (action.metadata?.sourceControllerId as PlayerId | undefined) ?? action.ownerId;
}

/** 权威状态中玩家拥有的随从牌名；不含已移出游戏的牌。 */
export function ownedMinionNames(core: SmashUpCore, ownerId: PlayerId): string[] {
    const names = new Set<string>();
    const add = (defId: string, owner: PlayerId) => {
        const def = getCardDef(defId);
        if (owner === ownerId && (def?.type === 'minion' || def?.type === 'fusion')) names.add(defId);
    };
    for (const player of Object.values(core.players)) {
        for (const card of [...player.hand, ...player.deck, ...player.discard, ...(player.storedCards ?? [])]) add(card.defId, card.owner);
    }
    for (const base of core.bases) {
        for (const minion of base.minions) add(minion.defId, minion.owner);
        for (const card of base.buriedCards ?? []) add(card.defId, card.trueOwnerId);
    }
    return [...names];
}

/** 格林兄弟的祝福生效时，其公开名称可被基地上的任意牌引用。 */
export function blessingHasMinionName(core: SmashUpCore, base: BaseInPlay, action: OngoingActionOnBase, defId: string): boolean {
    if (!isSameNameDefId(action.defId, GRIMMS_BLESSING) || isCardSuppressed(core, action.uid)) return false;
    const controller = actionController(action);
    if (base.minions.filter(minion => minion.controller === controller).length < 2) return false;
    const projected = action.metadata?.[PROJECTED_NAMES];
    const names = Array.isArray(projected) ? projected.filter((value): value is string => typeof value === 'string') : ownedMinionNames(core, controller);
    return names.some(name => isSameNameDefId(name, defId));
}

/** 同基地、同控制者且具有指定名称的持续行动；随从由调用方另行计数。 */
export function countNamedBaseActions(core: SmashUpCore, baseIndex: number, defId: string, controllerId: PlayerId): number {
    const base = core.bases[baseIndex];
    if (!base) return 0;
    return base.ongoingActions.filter(action => actionController(action) === controllerId
        && (isSameNameDefId(action.defId, defId) || blessingHasMinionName(core, base, action, defId))).length;
}

/** 仅向玩家视图投影已生效的公开牌名，不包含卡牌所在的私密区域。 */
export function projectPublicCardNames(core: SmashUpCore, bases: BaseInPlay[]): BaseInPlay[] {
    return bases.map(base => ({
        ...base,
        minions: base.minions.map(minion => {
            const owner = minion.metadata?.teensAbeFrohmanPlayerId;
            if (typeof owner !== 'string') return minion;
            return {
                ...minion,
                metadata: { ...minion.metadata, teensAbeFrohmanProjectedNames: ownedMinionNames(core, owner) },
            };
        }),
        ongoingActions: base.ongoingActions.map(action => {
            if (!isSameNameDefId(action.defId, GRIMMS_BLESSING) || isCardSuppressed(core, action.uid)) return action;
            const controller = actionController(action);
            if (base.minions.filter(minion => minion.controller === controller).length < 2) return action;
            return {
                ...action,
                metadata: { ...action.metadata, [PROJECTED_NAMES]: ownedMinionNames(core, controller) },
            };
        }),
    }));
}
