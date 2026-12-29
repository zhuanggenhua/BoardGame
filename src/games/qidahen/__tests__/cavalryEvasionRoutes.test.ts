import { expect, it } from 'vitest';
import { getCavalryEvasionDestinations } from '../domain/pendingBattleCombatSupport';
import { getQidahenDirectedPassageRule } from '../domain/movement';
import { battlefield, dispatch, target } from './helpers/dispatchPipeline';
import { setRegionCavalry } from './helpers/paymentSelectionHarness';
import { choose, ids } from './helpers/turnPipeline';

it('守方从宣告阶段经建州避战到长白，原战场不可选且不领战败标记', () => {
    const core = setRegionCavalry(battlefield(), target, 'jin', 2, 2);
    for (const id of ['city-region-13', 'city-region-11']) {
        core.regions.find(r => r.id === id)!.controller = 'jin';
    }
    const battle = dispatch(core);
    const riders = battle.core.pieces.filter(p => p.regionId === target).map(p => p.id);
    expect(riders).toHaveLength(2);
    expect(ids(battle)).not.toContain('cavalry-evasion:' + target);
    const resolved = choose(battle, 'cavalry-evasion:city-region-11').core;
    expect(resolved.pieces.filter(p => riders.includes(p.id)).map(p => p.regionId))
        .toEqual(['city-region-11', 'city-region-11']);
    expect(resolved.factions.jin.defeatMarkers).toBe(0);
    expect(resolved.pendingTargetAction).toBeNull();
});

it('即使是大明也无法用平壤至咸兴的水路避战', () => {
    const core = setRegionCavalry(battlefield(), 'city-region-18', 'ming', 1, 2);
    const from = core.regions.find(r => r.id === 'city-region-18')!;
    core.regions.find(r => r.id === 'xian-xing')!.controller = 'ming';
    expect(getQidahenDirectedPassageRule(core, from.id, 'xian-xing', 'ming')).toMatchObject({ usesCoast: true, usable: true });
    expect(getCavalryEvasionDestinations(core, from, 'ming').map(r => r.id)).not.toContain('xian-xing');
});
