import type { QidahenCore, QidahenFactionId, QidahenTroopKind } from './types';
import { getQidahenScenarioPreset } from './scenarioPresets';
import { expandSpecialTroopStacksToCompatPieces as expand, collapseCompatPiecesToSpecialTroopStacks as collapse } from './troopCompat';
import { buildFactionTroopStack, buildMercenaryTroopStack } from './troopStacks';
import { troopLimits } from './troopSupply';
import { syncQidahenCorePieceCollections } from './coreDerivedState';

export type Deployment = Record<string, QidahenTroopKind>;
// 三张剧本设置卡允许未指定兵种的槽自由选兵。固定兵种按印刷剧本逐项排除。
function fixed(scenario: QidahenCore['scenarioId'], source: string, kind: QidahenTroopKind) {
    if (source.includes('-chahar-') || source.includes('-duoyan-') || source.includes('-jianzhou-elite-')) return true;
    if (source.includes('-liaobei-') || source.includes('-liaodong-')) return true;
    if (scenario === 'dingmao-rebellion-1627' && source.includes('jin-dingmao-1627-hamheung-')) return true;
    return scenario !== 'post-sarhu-1619' && kind === 'artillery' && !source.includes('-free-');
}

export function openingRoster(core: QidahenCore, faction: QidahenFactionId, draft: Deployment) {
    const options: QidahenTroopKind[] = ['infantry','cavalry'];
    if (getQidahenScenarioPreset(core.scenarioId).factions[faction]?.guaranteedArmamentLevels['artillery-tech']) options.push('artillery');
    const slots = core.regions.flatMap(region => !region.isLogicalRegion ? expand(region.specialTroops ?? []).flatMap((piece,index) => {
        if (piece.faction !== faction || piece.originalFaction !== faction) return [];
        const key = region.id + ':' + index;
        const locked = fixed(core.scenarioId,piece.sourceStackId,piece.troopKind);
        const kind = Object.hasOwn(draft,key) ? draft[key] : piece.troopKind;
        const level = kind === 'artillery' && !locked ? 1 : piece.sourceStackId.includes('1622-denglai-free') ? 2 : piece.level;
        return [{ key, region: region.name, locked, hire: piece.troopClass === 'auxiliary', kind, level }];
    }) : []);
    let error = '';
    if (Object.keys(draft).some(key => !slots.some(s => s.key === key && !s.locked) || !options.includes(draft[key]))) error = '请选择合法的起始部队';
    const limits = [false,true].flatMap(hire => options.map(kind => {
        const count = slots.filter(s => s.hire === hire && s.kind === kind).length;
        const max = core.scenarioId === 'shanhaiguan-1622' && faction === 'ming' && kind === 'cavalry'
            ? 3 : troopLimits[faction][hire ? 'auxiliary' : 'regular'][kind];
        const label = (hire ? '雇' : '正') + ({infantry:'步',cavalry:'骑',artillery:'炮'}[kind]);
        if (count > max) error = label + '超出上限 ' + (count-max) + ' 枚';
        return {label,count,max};
    }));
    return {slots,options,limits,error};
}

export function applyOpeningRoster(core: QidahenCore, faction: QidahenFactionId, draft: Deployment) {
    if (!Object.keys(draft).length) return core;
    const {slots,error} = openingRoster(core,faction,draft);
    if (error) return core;
    const regions = core.regions.map(region => {
        if (!slots.some(s => s.key.startsWith(region.id + ':') && Object.hasOwn(draft,s.key))) return region;
        const pieces = expand(region.specialTroops ?? []).map((piece,index) => {
            const key = region.id + ':' + index;
            const slot = slots.find(s => s.key === key);
            if (!slot || !Object.hasOwn(draft,key) || piece.troopKind === slot.kind) return piece;
            const unit = slot.hire ? buildMercenaryTroopStack(faction,key,1,slot.level,slot.kind)
                : buildFactionTroopStack(faction,key,slot.kind,1,slot.level);
            return {...piece,sourceStackId:unit.id, label:unit.label,troopKind:slot.kind,level:slot.level};
        });
        return {...region,specialTroops:collapse(pieces)};
    });
    return syncQidahenCorePieceCollections({...core,regions});
}
