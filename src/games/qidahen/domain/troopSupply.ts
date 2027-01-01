import { collapseCompatPiecesToSpecialTroopStacks, expandSpecialTroopStacksToCompatPieces } from './troopCompat';
import { getRegularTroopKindForFaction } from './troopStacks';
import type { QidahenCore, QidahenFactionId, QidahenRecruitChoice, QidahenSpecialTroopStack } from './types';

// 规则 p8。川兵是独立的四枚，不占明军普通步兵库存。
export const troopLimits = {
    ming: { regular: { infantry:12, cavalry:5, artillery:10 }, auxiliary: { infantry:4, cavalry:4, artillery:1 } },
    jin: { regular: { infantry:8, cavalry:5, artillery:5 }, auxiliary: { infantry:6, cavalry:6, artillery:0 } },
    mongol: { regular: { infantry:2, cavalry:13, artillery:3 }, auxiliary: { infantry:4, cavalry:8, artillery:0 } },
};

export function placementSupply(core: QidahenCore, faction: QidahenFactionId, hire: boolean, count: number) {
    const kind = hire ? 'infantry' : getRegularTroopKindForFaction(faction);
    return troopStock(core, faction, kind, hire, count);
}

export function troopStock(core: QidahenCore, faction: QidahenFactionId, kind: QidahenSpecialTroopStack['troopKind'], hire: boolean, count: number) {
    const category = hire ? 'auxiliary' : 'regular';
    const candidates = core.pieces.filter(p => p.faction === faction && p.troopKind === kind
        && (p.troopClass === 'secondary' ? 'auxiliary' : p.troopClass ?? 'regular') === category && !p.label.includes('川兵') && !p.sourceStackId.includes('chuanbing'));
    const assigned = core.scenarioId === 'dingmao-rebellion-1627' && hire && faction !== 'mongol'
        ? troopLimits.mongol[faction === 'ming' ? 'auxiliary' : 'regular'][kind] : 0;
    const capacity = troopLimits[faction][category][kind] + assigned;
    const required = Math.min(count, Math.max(0, candidates.length + count - capacity));
    return { candidates, required, capacity };
}

/** 选兵前展示的代价与结算从同一份在场兵牌计算。 */
export function recruitSupply(state: QidahenCore, faction: QidahenFactionId, choice: QidahenRecruitChoice) {
    if (choice.id === 'level-2-troops') {
        const { candidates, capacity } = placementSupply(state, faction, false, choice.troopDelta);
        return { candidates, capacity, required: Math.max(0, candidates.length + choice.troopDelta - capacity) };
    }
    const chuan = choice.id === 'level-4-chuanbing';
    const candidates = state.pieces.filter(p => p.faction === faction && p.troopClass !== 'auxiliary'
        && (chuan ? p.label.includes('川兵') : p.troopKind === 'artillery'));
    const capacity = chuan ? 4 : troopLimits.ming.regular.artillery;
    return { candidates, capacity, required: Math.max(0, candidates.length + choice.troopDelta - capacity) };
}

export function returnTroopsToSupply(core: QidahenCore, ids: string[]) {
    const selected = new Set(ids);
    function remove(stacks: QidahenSpecialTroopStack[], count: number) {
        const pieces = expandSpecialTroopStacksToCompatPieces(stacks);
        const kept = pieces.filter(p => !selected.delete(p.id));
        return { specialTroops: collapseCompatPiecesToSpecialTroopStacks(kept), troops: count - pieces.length + kept.length };
    }
    const regions = core.regions.map(r => {
        if (r.isLogicalRegion || !core.pieces.some(p => p.regionId === r.id && selected.has(p.id))) return r;
        const gate = r.siegeState;
        const outside = gate && remove(gate.attackerSpecialTroops, gate.attackerTroops);
        return { ...r, ...remove(r.specialTroops, r.troops),
            cityState: r.cityState && { ...r.cityState, ...remove(r.cityState.specialTroops, r.cityState.troops) },
            siegeState: gate && outside && outside.troops > 0
                ? { ...gate, attackerTroops: outside.troops, attackerSpecialTroops: outside.specialTroops } : null };
    });
    if (selected.size) throw new Error('所选兵牌已不在场上');
    return { ...core, regions };
}
