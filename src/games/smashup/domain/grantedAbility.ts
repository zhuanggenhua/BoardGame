import type { MinionOnBase, SmashUpCore } from './types';

/** An ability grant never replaces the physical card, its printed power or its name. */
export function grantedAbility(state: SmashUpCore, minion: MinionOnBase): string | undefined {
    const metadata = minion.metadata;
    return metadata?.grantedAbilityTurn === state.turnNumber && typeof metadata?.grantedAbility === 'string'
        ? metadata.grantedAbility : undefined;
}

export function providesAbility(state: SmashUpCore, minion: MinionOnBase, sourceId: string): boolean {
    return minion.defId === sourceId || grantedAbility(state, minion) === sourceId;
}

/** Legacy modifier callbacks locate providers by defId. Only the read-only calculation
 * for the granted rule sees this projection. Never pass it to commands or reducers. */
const physicalCards = new WeakMap<MinionOnBase, MinionOnBase>();
export function physicalMinion(minion: MinionOnBase): MinionOnBase {
    return physicalCards.get(minion) ?? minion;
}

const modifierViews = new WeakMap<SmashUpCore, Map<string, SmashUpCore>>();
export function modifierAbilityView(state: SmashUpCore, sourceId: string): SmashUpCore {
    let views = modifierViews.get(state);
    if (!views) {
        views = new Map();
        modifierViews.set(state, views);
        for (const base of state.bases) {
            for (const minion of base.minions) {
                const id = grantedAbility(state, minion);
                if (!id || views.has(id)) continue;
                views.set(id, { ...state, bases: state.bases.map(b => ({
                    ...b, minions: b.minions.map(m => {
                        if (grantedAbility(state, m) !== id) return m;
                        const provider = { ...m, defId: id };
                        physicalCards.set(provider, physicalMinion(m));
                        return provider;
                    }),
                })) });
            }
        }
    }
    return views.get(sourceId) ?? state;
}
