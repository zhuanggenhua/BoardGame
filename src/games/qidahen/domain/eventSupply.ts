import { getEffectiveHomelandController } from './regionRuleSemantics';
import { QIDAHEN_RUNTIME_REGION_BY_ID } from '../ui/mapGraph';
import { hasQidahenHorseSymbol } from './populationRules';
import { syncQidahenCorePieceCollections } from './coreDerivedState';
import { refreshRuntimeRegionRules } from './runtimeRegionRules';
import { returnTroopsToSupply, troopStock } from './troopSupply';
import { addSpecialTroopStackToRegion } from './troopCompat';
import type { QidahenCore, QidahenSpecialTroopStack } from './types';

function stock(core: QidahenCore, stack: QidahenSpecialTroopStack) {
    return troopStock(core, stack.faction, stack.troopKind,
        stack.troopClass === 'secondary' || stack.troopClass === 'auxiliary', 1);
}

export function supplyOptions(core: QidahenCore) {
    const head = core.supplyQueue?.[0];
    if (!head) return [];
    if (head.homeland) {
        const options = core.regions.filter(r => !r.isLogicalRegion && r.controller === 'jin'
            && QIDAHEN_RUNTIME_REGION_BY_ID.get(r.id)?.mapRole !== 'city'
            && getEffectiveHomelandController(core,r.id) === 'jin').map(r=>({id:r.id,label:r.name}));
        if (head.homeland === 'bonus') options.push({id:'skip',label:'放弃余下增兵'});
        return options;
    }
    if (head.chooseBanner) {
        const choices = [{ id: 'infantry', label: '次级步兵' }];
        if (hasQidahenHorseSymbol(head.regionId)) choices.push({ id: 'cavalry', label: '次级骑兵' });
        return [...choices, { id: 'skip', label: '此地不建' }];
    }
    const eligible = stock(core, head.stack).candidates;
    const original = eligible.filter(p => head.originalIds.includes(p.id));
    return (original.length ? original : eligible).map(p => ({
        id: p.id, label: (core.regions.find(r => r.id === p.regionId)?.name ?? p.regionId) + ' · ' + p.label + ' ' + p.level + '级',
    }));
}

function refresh(core: QidahenCore) {
    return syncQidahenCorePieceCollections({ ...core, regions: refreshRuntimeRegionRules(core.regions, core.fortifications) });
}

function deploy(core: QidahenCore) {
    const queue = [...(core.supplyQueue ?? [])];
    while (queue.length) {
        const {regionId, stack} = queue[0];
        if (queue[0].homeland || queue[0].chooseBanner || stock(core, stack).required) break;
        queue.shift();
        const unit = { ...stack, pieceIds: ['qidahen-piece-' + core.nextPieceSerial] };
        core = refresh({ ...core, nextPieceSerial: core.nextPieceSerial + 1, regions: core.regions.map(r => r.id !== regionId ? r :
            addSpecialTroopStackToRegion({ ...r, troops: r.troops + 1 }, unit)) });
    }
    return { ...core, supplyQueue: queue.length ? queue : undefined };
}

export function replaceEventPiece(core: QidahenCore, id: string) {
    if (!supplyOptions(core).some(o => o.id === id)) return core;
    const [head, ...tail] = core.supplyQueue!;
    if (head.homeland) {
        if (id === 'skip') return {...core,supplyQueue:undefined};
        return deploy({...core,supplyQueue:[{regionId:id,stack:head.stack,originalIds:head.originalIds},...tail]});
    }
    if (head.chooseBanner) {
        if (id === 'skip') return deploy({ ...core, supplyQueue: tail });
        const stack: QidahenSpecialTroopStack = { ...head.stack, id: head.stack.id.replace('-secondary-infantry-', '-secondary-' + id + '-'), troopKind: id === 'cavalry' ? 'cavalry' : 'infantry',
            label: id === 'cavalry' ? '后金次级骑兵' : '后金次级步兵' };
        const originalIds = head.originalIds;
        return deploy({ ...core, supplyQueue: [{ regionId: head.regionId, stack, originalIds }, ...tail] });
    }
    return deploy(refresh(returnTroopsToSupply(core, [id])));
}

// 只暂存新建的兵牌。事件已经支付，补齐前不推进轮盘、不把超额部队放到棋盘。
export function stageEventSupply(before: QidahenCore, after: QidahenCore) {
    if (before === after || before.regions === after.regions || before.supplyQueue || after.supplyQueue) return after;
    const queue: NonNullable<QidahenCore['supplyQueue']> = [];
    const prior = new Map(before.pieces.map(p => [p.id, p]));
    const next = syncQidahenCorePieceCollections(after);
    const defer: string[] = [];
    for (const piece of next.pieces) {
        if (prior.has(piece.id)) continue;
        const stack: QidahenSpecialTroopStack = {
            id: piece.sourceStackId, label: piece.label, troopKind: piece.troopKind, troopClass: piece.troopClass,
            faction: piece.faction, originalFaction: piece.originalFaction, level: piece.level, count: 1,
        };
        const { candidates, capacity } = stock(next, stack);
        if (candidates.length - candidates.filter(p => defer.includes(p.id)).length <= capacity) continue;
        queue.push({ regionId: piece.regionId, stack, originalIds: candidates.filter(p => prior.has(p.id)).map(p => p.id) });
        defer.push(piece.id);
    }
    return defer.length ? refresh({ ...returnTroopsToSupply(next, defer), supplyQueue: queue }) : after;
}
