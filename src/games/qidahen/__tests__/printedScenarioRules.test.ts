import { placementSupply } from '../domain/troopSupply';
import { describe, expect, it } from 'vitest';
import { createInitialCore } from '../domain/initialCoreSetup';
import { resolveQidahenWheelMoveExecuted } from '../domain/wheelMoveExecution';
import { isQidahenKoreaRuntimeRegionId } from '../domain/regionConfig';
import { applyQidahenVictoryStatus } from '../domain/victoryResolution';
import { reduceQidahenTurnResolutionFact } from '../domain/turnResolutionFacts';
import { applyQidahenChronologyTransition } from '../domain/chronologyResolution';

const duel = () => createInitialCore(['0', '1'], 'dingmao-rebellion-1627', true);
describe('正式规则 1.3 第 9、10 页剧本差异', () => {
    it.each([
        ['post-sarhu-1619', 3, 6, 10], ['shanhaiguan-1622', 2, 6, 6], ['dingmao-rebellion-1627', 5, 0, 6],
    ] as const)('%s 的三方手牌与实体数量', (scenario, ming, mongol, jin) => {
        const core = createInitialCore(mongol ? ['0','1','2'] : ['0','1'], scenario, true);
        for (const id of ['ming', 'mongol', 'jin'] as const) {
            const count = { ming, mongol, jin }[id];
            for (const hire of [false,true]) {
                const { candidates, capacity } = placementSupply(core,id,hire,0);
                expect(candidates.length, [scenario,id,hire].join('/')).toBeLessThanOrEqual(capacity);
            }
            expect(core.factions[id].troops).toBe(core.pieces.filter(piece => piece.faction === id).length);
            expect(core.factions[id].handCount).toBe(count);
            expect(core.handCards.filter(c => c.faction === id)).toHaveLength(count);
        }
        expect(new Set(core.pieces.map(p => p.id)).size).toBe(core.pieces.length);
    });
    it('丁卯走一格时只有对手拿一张，三人剧本仍为免费', () => {
        for (const base of [duel(), createInitialCore(['0','1','2'])]) {
            const moved = resolveQidahenWheelMoveExecuted(base, 'move-1-free', 10);
            const count = base.scenarioId === 'dingmao-rebellion-1627' ? 1 : 0;
            expect(moved.factions.jin.handCount).toBe(base.factions.jin.handCount + count);
            expect(moved.factions.ming.handCount).toBe(base.factions.ming.handCount);
            expect(moved.handCards.length).toBe(base.handCards.length + count);
            expect(moved.wheelMoveSummary).toContain(count ? '对手抽 1' : '不抽牌');
        }
    });
    it('丁卯不凭十六地取胜，新年才检查朝鲜三地', () => {
        const core = duel();
        const korea = core.regions.filter(r => !r.isLogicalRegion && isQidahenKoreaRuntimeRegionId(r.id));
        expect(korea).toHaveLength(3);
        for (const r of core.regions) if (r.controller === 'neutral' && !r.isLogicalRegion) r.controller = 'ming';
        expect(core.regions.filter(r => !r.isLogicalRegion && !isQidahenKoreaRuntimeRegionId(r.id) && r.controller === 'ming').length).toBeGreaterThanOrEqual(16);
        expect(applyQidahenVictoryStatus(core, { allowHegemony: true }).victoryStatus).toBeNull();
        for (const r of korea) r.controller = 'jin';
        expect(applyQidahenVictoryStatus(core).victoryStatus).toBeNull();
        expect(applyQidahenVictoryStatus(core, { allowHegemony: true }).victoryStatus)
            .toMatchObject({ condition: 'hegemony', winnerFactionId: 'jin' });
    });
    it('第三分在领取纪年时立即生效，不必等到下一次转轮', () => {
        const core = duel();
        core.factions.jin.vp = 2;
        const cardIds = core.handCards.filter(card => card.faction === 'jin').slice(0, 3).map(card => card.id);
        const next = reduceQidahenTurnResolutionFact(core, { type: 'TURN_RESOLUTION_APPLIED', timestamp: 42, payload: {
            frameId: 'claim', factionId: 'ming', fromStep: 'chronology-payment',
            fact: { kind: 'chronology', accept: true, factionId: 'jin', cardIds },
        } });
        expect(next.factions.jin.handCount).toBe(3);
        expect(next.victoryStatus).toMatchObject({ condition: 'prestige', winnerFactionId: 'jin' });
        expect(next.chronology.claimedCardIds.jin).toContain(core.chronology.currentCardId);
    });
    it('丁卯纪年不清除旱灾', () => {
        const core = duel();
        const before = core.regions.filter(r => !r.isLogicalRegion && r.eventMarkers.some(m => m.kind === 'drought'));
        expect(before).toHaveLength(2);
        for (const card of core.chronology.drawPile) {
            const next = applyQidahenChronologyTransition({ ...core, chronology: { ...core.chronology, drawPile: [card] } });
            expect(next.chronology.currentCardId).toBe(card);
            for (const region of before) expect(next.regions.find(r => r.id === region.id)?.eventMarkers).toEqual(region.eventMarkers);
        }
    });
});

it.each(['shanhaiguan-1622', 'dingmao-rebellion-1627'] as const)('%s 京畿驻军、旱灾和蒙古骑兵归属', scenario => {
    const two = scenario === 'dingmao-rebellion-1627';
    const core = two ? duel() : createInitialCore(['0','1','2'], scenario, true);
    const land = (id: string) => core.regions.find(region => region.id === id)!;
    for (const id of ['city-region-28', 'city-region-28-jizhen']) {
        expect(land(id).population).toBe(5);
        expect(land(id).troops).toBe(two ? 3 : 4);
    }
    for (const id of two ? ['city-region-11','city-region-13'] : ['city-region-15','city-region-15-liaodong']) {
        expect(land(id).eventMarkers.map(m => m.kind)).toContain('drought');
    }
    expect(land('city-region-10')).toMatchObject({controller:'neutral', diplomacyMarkerSide:'friendly', diplomacyMarkerFaction:two?'jin':'mongol'});
    if (two) {
        expect(land('duoyan').specialTroops[0]).toMatchObject({originalFaction:'mongol', faction:'ming', troopClass:'auxiliary', level:2});
        expect(core.pieces.some(piece => piece.faction === 'mongol')).toBe(false);
    }
    const taken = { ...core, regions: core.regions.map(r => r.id === 'city-region-14' ? { ...r, controller: 'jin' as const } : r) };
    expect(applyQidahenVictoryStatus(taken).victoryStatus?.condition === 'military').toBe(!two);
});
