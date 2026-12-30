import { isQidahenCityRuntimeRegion, isQidahenRuleRegionEquivalent } from './regionConfig';
import { expandSpecialTroopStacksToCompatPieces, collapseCompatPiecesToSpecialTroopStacks, subtractSpecialTroopStacks } from './troopCompat';
import { materializeNonSiegedCityActionSourceRegion } from './actionSourceRegionState';
import type { QidahenCore, QidahenPendingTargetAction } from './types';

const pass = 'city-region-25';
const district = 'city-region-28-jizhen';
const sites: Record<string, string> = { [pass]: 'shanhaiguan', 'city-region-24': 'ningyuan', jinzhou: 'jinzhou' };

export function hasCityDefense(core: QidahenCore, id: string) {
    return isQidahenCityRuntimeRegion(id) && !core.fortifications.some(f => f.id === sites[id] && f.ruined);
}

export function getPassReserve(core: QidahenCore, pending: QidahenPendingTargetAction) {
    if (pending.targetRuntimeRegionId !== pass || !hasCityDefense(core, pass)
        || pending.targetKind === 'siege-attacker' || pending.defenderFactionId === 'neutral') return null;
    const region = core.regions.find(r => r.id === district);
    return region && region.controller === pending.defenderFactionId && !region.siegeState
        ? materializeNonSiegedCityActionSourceRegion(region) : null;
}

export function getPassChoices(core: QidahenCore, pending: QidahenPendingTargetAction) {
    const reserve = getPassReserve(core, pending);
    const gate = core.regions.find(r => r.id === pass);
    if (!gate || !reserve || gate.siegeState || !pending.sourceRegionId
        || !isQidahenRuleRegionEquivalent(pending.attackerPositionRegionId ?? pending.sourceRegionId, 'liao-xi')) return [];
    const room = 2 - gate.troops - (gate.cityState?.troops ?? 0);
    const pieces = expandSpecialTroopStacksToCompatPieces(reserve.specialTroops);
    if (room <= 0) return [];
    return pieces.flatMap((p, i) => room === 1 ? [[p]] : [...pieces.slice(i + 1).map(q => [p, q]), [p]]);
}

export function reinforcePass(core: QidahenCore, pending: QidahenPendingTargetAction, index: number) {
    if (pending.battleStep !== 'defender-declaration' || !Number.isInteger(index)) return null;
    const reserve = getPassReserve(core, pending);
    const selected = getPassChoices(core, pending)[index];
    if (!selected || !reserve) return null;
    const moved = collapseCompatPiecesToSpecialTroopStacks(selected);
    const regions = core.regions.map(r => {
        if (r.id === district) return { ...reserve, troops: reserve.troops - selected.length,
            specialTroops: subtractSpecialTroopStacks(reserve.specialTroops, moved) };
        if (r.id !== pass) return r;
        const gate = materializeNonSiegedCityActionSourceRegion(r);
        return { ...gate, troops: gate.troops + selected.length, specialTroops: [...gate.specialTroops, ...moved] };
    });
    return { ...core, regions };
}

export function shelterChoices(core: QidahenCore, p: QidahenPendingTargetAction) {
    const gate = core.regions.find(r => r.id === pass);
    const target = core.regions.find(r => r.id === p.targetRuntimeRegionId);
    if (!target || !gate || p.battleMode !== 'field' || p.battleStep !== 'defender-declaration'
        || !isQidahenRuleRegionEquivalent(target.id, 'liao-xi') || gate.siegeState || !hasCityDefense(core, pass)
        || p.defenderFactionId === 'neutral' || gate.controller !== p.defenderFactionId || target.controller !== gate.controller) return [];
    const options: { key: string; label: string }[] = [];
    if (gate.population + (gate.cityState?.population ?? 0) < 2 && target.population > 0)
        options.push({ key: 'population', label: '人口 ×1' });
    if (gate.troops + (gate.cityState?.troops ?? 0) < 2)
        for (const piece of expandSpecialTroopStacksToCompatPieces(target.specialTroops))
            options.push({ key: piece.id, label: piece.label + ' ' + piece.level + '级' });
    return options;
}

export function shelterInPass(core: QidahenCore, p: QidahenPendingTargetAction, key: string) {
    if (!shelterChoices(core, p).some(o => o.key === key)) return null;
    const from = core.regions.find(r => r.id === p.targetRuntimeRegionId)!;
    const moved = collapseCompatPiecesToSpecialTroopStacks(expandSpecialTroopStacksToCompatPieces(from.specialTroops).filter(u => u.id === key));
    const people = key === 'population' ? 1 : 0;
    return { ...core, regions: core.regions.map(r => {
        if (r.id === from.id) return { ...r, population: r.population - people, troops: r.troops - moved.length,
            specialTroops: subtractSpecialTroopStacks(r.specialTroops, moved) };
        if (r.id !== pass) return r;
        const g = materializeNonSiegedCityActionSourceRegion(r);
        return { ...g, population: g.population + people, troops: g.troops + moved.length, specialTroops: [...g.specialTroops, ...moved] };
    }) };
}
