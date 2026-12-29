import { isQidahenMongolRuntimeRegionId } from './regionEthnicity';
import type { QidahenCore, QidahenFactionId } from './types';

/** 规则第10页。独立牌堆只改变可劫掠的来源，不改变中立区控制权。 */
export function getPlunderOpponentDeck(core: QidahenCore, regionId: string,
    defender: QidahenFactionId | 'neutral', attacker: QidahenFactionId): QidahenFactionId | null {
    if (defender !== 'neutral') return defender === attacker ? null : defender;
    return core.scenarioId === 'dingmao-rebellion-1627' && isQidahenMongolRuntimeRegionId(regionId) ? 'mongol' : null;
}
