import type { MageWarsCore, MageWarsArenaObjectState, MageWarsWallState } from './types';
import type { ArenaZoneId } from './ids';
import { getMageWarsSpellCardFromConfig } from '../data/configPackage';
import { getMageWarsZoneDistance } from './spellRules';
import { wallCenterBlocked, updateArenaObject } from './utils';

export function findWall(core: MageWarsCore, id?: string) {
    return id && !core.objects[id] ? Object.values(core.walls ?? {}).find(wall => wall.id === id) : undefined;
}

// 规则书第 20 页。墙没有所在区域，只在单体攻击中按射程选择一侧作为计算距离的参照。
export function wallTarget(core: MageWarsCore, wall: MageWarsWallState,
    from?: ArenaZoneId, minRange = 0): MageWarsArenaObjectState {
    const card = getMageWarsSpellCardFromConfig(wall.sourceSpellCardId)!;
    const distances = wall.zoneIds.map(zoneId => ({
        zoneId, distance: from ? getMageWarsZoneDistance(core, from, zoneId) ?? Infinity : 0,
    })).sort((a,b) => a.distance - b.distance);
    const side = distances.find(side => side.distance >= minRange) ?? distances[0];
    return {
        kind: 'conjuration', id: wall.id, ownerId: wall.ownerId, sourceSpellCardId: wall.sourceSpellCardId,
        sourceObjectId: wall.sourceObjectId, name: wall.name, zoneId: side.zoneId,
        armor: wall.armor ?? card.armor!, damage: wall.damage ?? 0, life: wall.life ?? card.life!,
        actionReady: false, guarding: false, statusTokens: wall.statusTokens ?? {},
        attackOrTraitLine: card.attackOrTraitLine, typeLine: card.typeLine, rulesText: card.rulesText,
    };
}

export function attackTarget(core: MageWarsCore, id: string, from?: ArenaZoneId, minRange = 0) {
    const wall = findWall(core,id);
    return wall ? wallTarget(core,wall,from,minRange) : core.objects[id];
}

export function attackSightBlocked(core: MageWarsCore, from: ArenaZoneId, id: string, blockedToZone: boolean) {
    const wall = findWall(core,id);
    return wall ? wallCenterBlocked(core,from,wall) : blockedToZone;
}

export function combatObjects(core: MageWarsCore, from?: ArenaZoneId) {
    return [...Object.values(core.objects), ...Object.values(core.walls ?? {}).map(w => wallTarget(core,w,from))];
}

export function updateCombatTarget(core: MageWarsCore, id: string,
    update: (target: MageWarsArenaObjectState) => MageWarsArenaObjectState) {
    const wall = findWall(core,id);
    if (!wall) return updateArenaObject(core,id,update);
    const { damage, statusTokens } = update(wallTarget(core,wall));
    return { ...core, walls: { ...core.walls, [wall.edgeId]: { ...wall, damage, statusTokens } } };
}
