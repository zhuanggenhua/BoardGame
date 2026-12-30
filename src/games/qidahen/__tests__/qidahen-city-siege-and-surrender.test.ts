import { getPassChoices, hasCityDefense } from '../domain/passDefense';
import { createQidahenStructuredBattleRolls } from '../domain/battleRollMath';
import { battlefield,dispatch,dispatchStart,fight,siegeBoard,source,target } from './helpers/dispatchPipeline';
import { applyPipeline } from './helpers/paymentSelectionHarness';
import { createRespondToPromptCommand } from '../../../engine/testing/interactionTestFacade';
import { syncQidahenRuntimeInteractionState } from '../domain/runtimeInteractions';
import { choose,ids,start } from './helpers/turnPipeline';
import { buildRegularTroopStack } from '../domain/troopStacks';
import { buildArtilleryTroopStack } from '../domain/troopStacks';
import { resolveBattle } from './helpers/paymentSelectionHarness';
import { mingTurn } from './helpers/paymentSelectionHarness';
import { describe, expect, it } from 'vitest';
import { QidahenDomain } from '../domain';

import { QIDAHEN_COMMANDS } from '../domain/commands';
import { getActionChoicesForFaction } from '../domain/factionActionWindow';
import { buildPendingTargetChoiceOptions } from '../domain/pendingTargetChoiceOptions';
import type { QidahenCore } from '../domain/types';
import { getExplicitRaidTargetAction } from '../domain/pendingTargetActionBuilder';
import { random, apply, getWheelDispatchSelection, setRegionCavalry } from './helpers/paymentSelectionHarness';

describe('七大恨城战、围城与诱降', () => {
it('明确选择己方被围城作为突袭解围目标', () => {
        const core = QidahenDomain.setup(['0', '1', '2'], random);
        core.regions = core.regions.map((region) => {
            if (region.isLogicalRegion) return region;
            if (region.id === 'city-region-24') return { ...region, controller: 'ming', controlLabel: '大明', troops: 4, specialTroops: [] };
            if (region.id === 'city-region-25') return {
                ...region, controller: 'ming', controlLabel: '大明', troops: 0, population: 2, specialTroops: [],
                siegeState: { attackerFactionId: 'jin', attackerTroops: 2, attackerSpecialTroops: [], sourceRegionId: 'city-region-20' },
                cityState: { troops: 0, population: 2, specialTroops: [] },
            };
            return region;
        });
        expect(getExplicitRaidTargetAction({ ...core, explicitRegionId: 'city-region-25' }, 'ming')).toMatchObject({
            targetRuntimeRegionId: 'city-region-25', targetKind: 'siege-attacker',
        });
    });
it('从辽西攻山海关，守方指定蓟镇两枚兵入关，留在蓟镇的炮只参加炮击', () => {
    const core = QidahenDomain.setup(['0','1','2'], random);
    const at = (id: string) => core.regions.find(r => r.id === id)!;
    const district = at('city-region-28-jizhen');
    const gate = at('city-region-25');
    const source = at('city-region-19-liaoxi');
    Object.assign(district, { controller:'ming', troops:4, cityState:null, specialTroops:[
        buildRegularTroopStack('ming','first',1,1), buildRegularTroopStack('ming','chosen',2,3),
        buildArtilleryTroopStack('ming','support',1,2),
    ] });
    Object.assign(source,{controller:'jin', troops:2, specialTroops:[buildRegularTroopStack('jin','attack',2,3)]});
    Object.assign(gate,{controller:'ming', troops:0, specialTroops:[], cityState:null});
    core.currentPlayer = '2';
    const pending = core.pendingTargetAction = {
        actionId:'raid', battleMode:'city', battleStep:'defender-declaration', title:'山海关',
        attackerFactionId:'jin', sourceRegionId:source.id, sourceRegionName:source.name,
        targetRegionId:gate.id, targetRegionName:gate.name, targetRuntimeRegionId:gate.id,
        defenderFactionId:'ming', defenderLabel:'大明', restriction:'', battleWidth:3, boundaryUnitCap:null,
        sourceAvailableTroops:2, committedTroops:2, attackPressure:3, attackBoundaryType:'plain',
        resolutionHint:'', defenderPayCost:null,
    };
    const passDefenseIndex = getPassChoices(core,pending).findIndex(pair => pair.every(p => p.level === 3));
    expect(passDefenseIndex).toBeGreaterThan(0);
    const after = apply(core, {type:'RESOLVE_PENDING_ACTION', playerId:'0', payload:{passDefenseIndex}});
    expect(after.regions.find(r=>r.id===district.id)?.troops).toBe(2);
    expect(after.regions.find(r=>r.id===gate.id)?.specialTroops).toMatchObject([{level:3,count:2}]);
    const rolls = createQidahenStructuredBattleRolls(after,after.pendingTargetAction!,random,{
        defenderSortieBattle:false,defenderHoldCity:false,defenderCavalryEvasion:false,attackerCavalryPlunder:false,
    })!;
    expect(rolls.stages.find(s=>s.phase==='artillery')?.defenderRolls).toHaveLength(1);
    expect(Object.keys(rolls.defenderMorale.remainingLevels)).toHaveLength(2);
    for (const [site,id] of [['shanhaiguan',gate.id],['ningyuan','city-region-24'],['jinzhou','jinzhou']]) {
        core.fortifications.find(f=>f.id===site)!.ruined=true;
        expect(hasCityDefense(core,id)).toBe(false);
    }
    expect(getPassChoices(core,pending)).toEqual([]);
});
it('城市目标被攻击前会提供守城宣告入口，进入城战后不再重复提供', () => {
        const core = QidahenDomain.setup(['0', '1', '2'], random);
        const pendingTargetAction = {
            actionId: 'raid' as const,
            title: '山海关 守城宣告', battleStep:'defender-declaration' as const, battleMode:'city' as const,
            attackerFactionId: 'ming' as const,
            sourceRegionId: 'city-region-24',
            sourceRegionName: '宁远',
            targetRegionId: 'city-region-25',
            targetRegionName: '山海关',
            targetRuntimeRegionId: 'city-region-25',
            defenderFactionId: 'jin' as const,
            defenderLabel: '后金',
            restriction: '测试',
            battleWidth: 3,
            boundaryUnitCap: null,
            sourceAvailableTroops: 4,
            committedTroops: 4,
            attackPressure: 3,
            attackBoundaryType: 'plain' as const,
            resolutionHint: '测试',
            defenderPayCost: null,
        };

        expect(buildPendingTargetChoiceOptions(core, pendingTargetAction).map((option) => option.id)).toEqual(
            expect.arrayContaining(['defender-hold-city', 'defender-sortie']),
        );
        expect(buildPendingTargetChoiceOptions(core, {
            ...pendingTargetAction, targetKind: 'siege-attacker',
        }).map(option => option.id)).not.toContain('defender-hold-city');
        expect(buildPendingTargetChoiceOptions(core, {
            ...pendingTargetAction, battleStep:'tactics' as const,
            battleMode: 'city' as const,
        }).map((option) => option.id)).not.toEqual(
            expect.arrayContaining(['defender-hold-city', 'defender-sortie']),
        );
    });

it('城市守军可选择守城避战，把最多 2 部队与 2 人口收入城中并直接进入城战待结算', () => {
        const core = QidahenDomain.setup(['0', '1', '2'], random);
        core.pendingTargetAction = {
            actionId: 'raid',
            title: '突袭作战待结算',
            attackerFactionId: 'ming',
            sourceRegionId: 'city-region-24',
            sourceRegionName: '宁远',
            targetRegionId: 'city-region-25',
            targetRegionName: '山海关',
            targetRuntimeRegionId: 'city-region-25',
            defenderFactionId: 'jin',
            defenderLabel: '后金',
            restriction: '测试',
            battleWidth: 3,
            boundaryUnitCap: null,
            sourceAvailableTroops: 4,
            committedTroops: 4,
            attackPressure: 3,
            attackBoundaryType: 'plain',
            resolutionHint: '测试',
            defenderPayCost: null,
        };
        core.regions = core.regions.map((region) => {
            if (region.isLogicalRegion) {
                return region;
            }
            if (region.id === 'city-region-24') {
                return {
                    ...region,
                    controller: 'ming',
                    controlLabel: '大明',
                    troops: 4,
                    specialTroops: [],
                };
            }
            if (region.id === 'city-region-25') {
                return {
                    ...region,
                    controller: 'jin',
                    controlLabel: '后金',
                    troops: 2,
                    population: 4,
                    specialTroops: [],
                };
            }
            return region;
        });

        const resolved = resolveBattle(core, {
            type: QIDAHEN_COMMANDS.RESOLVE_PENDING_ACTION,
            playerId: '0',
            payload: { defenderHoldCity: true },
        });

        expect(resolved.turnPhase).toBe('resolve-pending');
        expect(resolved.selectedRegionId).toBe('city-region-25');
        expect(resolved.postBattleSelection).toBeNull();
        expect(resolved.pendingTargetAction).toMatchObject({
            title: '山海关 城战待结算',
            battleMode: 'city',
            targetRuntimeRegionId: 'city-region-25',
            committedTroops: 4,
        });
        expect(resolved.regions.find((region) => region.id === 'city-region-25')).toMatchObject({
            controller: 'jin',
            troops: 0,
            population: 2,
            cityState: {
                troops: 2,
                population: 2,
                specialTroops: [],
            },
        });
        expect(resolved.factions.jin.defeatMarkers).toBe(0);
        expect(resolved.actionLog[0]?.text).toContain('守方守城避战收入城中 2 部队与 2 人口');
        expect(resolved.actionLog[0]?.text).toContain('直接进入城战');
    });

it('旱灾城市守城避战时人口视为 0，不会把真实人口收入城中', () => {
        const core = QidahenDomain.setup(['0', '1', '2'], random);
        core.pendingTargetAction = {
            actionId: 'raid',
            title: '突袭作战待结算',
            attackerFactionId: 'ming',
            sourceRegionId: 'city-region-24',
            sourceRegionName: '宁远',
            targetRegionId: 'city-region-25',
            targetRegionName: '山海关',
            targetRuntimeRegionId: 'city-region-25',
            defenderFactionId: 'jin',
            defenderLabel: '后金',
            restriction: '测试',
            battleWidth: 3,
            boundaryUnitCap: null,
            sourceAvailableTroops: 4,
            committedTroops: 4,
            attackPressure: 3,
            attackBoundaryType: 'plain',
            resolutionHint: '测试',
            defenderPayCost: null,
        };
        core.regions = core.regions.map((region) => {
            if (region.isLogicalRegion) {
                return region;
            }
            if (region.id === 'city-region-24') {
                return {
                    ...region,
                    controller: 'ming',
                    controlLabel: '大明',
                    troops: 4,
                    specialTroops: [],
                };
            }
            if (region.id === 'city-region-25') {
                return {
                    ...region,
                    controller: 'jin',
                    controlLabel: '后金',
                    troops: 2,
                    population: 4,
                    eventMarkers: [{
                        id: 'drought-marker-city-region-25',
                        kind: 'drought' as const,
                        label: '旱灾标记',
                        sourceCardDefId: 'qidahen-atlas05-1613-northeast-drought',
                        imageSrc: 'qidahen/markers/drought-marker',
                    }],
                    specialTroops: [],
                };
            }
            return region;
        });

        const resolved = resolveBattle(core, {
            type: QIDAHEN_COMMANDS.RESOLVE_PENDING_ACTION,
            playerId: '0',
            payload: { defenderHoldCity: true },
        });

        expect(resolved.regions.find((region) => region.id === 'city-region-25')).toMatchObject({
            population: 4,
            cityState: {
                troops: 2,
                population: 0,
                specialTroops: [],
            },
        });
        expect(resolved.actionLog[0]?.text).toContain('守方守城避战收入城中 2 部队与 0 人口');
    });

it('城市守军守城避战后若仍有城外部队，攻方打赢野战会继续进入城战待结算', () => {
        const core = QidahenDomain.setup(['0', '1', '2'], random);
        core.pendingTargetAction = {
            actionId: 'raid',
            title: '突袭作战待结算',
            attackerFactionId: 'ming',
            sourceRegionId: 'city-region-24',
            sourceRegionName: '宁远',
            targetRegionId: 'city-region-25',
            targetRegionName: '山海关',
            targetRuntimeRegionId: 'city-region-25',
            defenderFactionId: 'jin',
            defenderLabel: '后金',
            restriction: '测试',
            battleWidth: 3,
            boundaryUnitCap: null,
            sourceAvailableTroops: 5,
            committedTroops: 5,
            attackPressure: 3,
            attackBoundaryType: 'plain',
            resolutionHint: '测试',
            defenderPayCost: null,
        };
        core.regions = core.regions.map((region) => {
            if (region.isLogicalRegion) {
                return region;
            }
            if (region.id === 'city-region-24') {
                return {
                    ...region,
                    controller: 'ming',
                    controlLabel: '大明',
                    troops: 5,
                    specialTroops: [],
                };
            }
            if (region.id === 'city-region-25') {
                return {
                    ...region,
                    controller: 'jin',
                    controlLabel: '后金',
                    troops: 4,
                    population: 4,
                    specialTroops: [],
                };
            }
            return region;
        });

        const resolved = resolveBattle(core, {
            type: QIDAHEN_COMMANDS.RESOLVE_PENDING_ACTION,
            playerId: '0',
            payload: { defenderHoldCity: true },
        });

        expect(resolved.turnPhase).toBe('resolve-pending');
        expect(resolved.selectedRegionId).toBe('city-region-25');
        expect(resolved.postBattleSelection).toBeNull();
        expect(resolved.pendingTargetAction).toMatchObject({
            title: '山海关 城战待结算',
            battleMode: 'city',
            targetRuntimeRegionId: 'city-region-25',
            committedTroops: 3,
            sourceAvailableTroops: 3,
        });
        expect(resolved.regions.find((region) => region.id === 'city-region-25')).toMatchObject({
            controller: 'jin',
            troops: 0,
            population: 2,
            cityState: {
                troops: 2,
                population: 2,
                specialTroops: [],
            },
        });
        expect(resolved.factions.jin.defeatMarkers).toBe(0);
        expect(resolved.actionLog[0]?.text).toContain('守方守城避战收入城中 2 部队与 2 人口');
        expect(resolved.actionLog[0]?.text).toContain('继续攻城');
    });

it('城市守军守城避战时会把收入城中的特殊部队写入 cityState', () => {
        const core = QidahenDomain.setup(['0', '1', '2'], random);
        core.pendingTargetAction = {
            actionId: 'raid',
            title: '突袭作战待结算',
            attackerFactionId: 'ming',
            sourceRegionId: 'city-region-24',
            sourceRegionName: '宁远',
            targetRegionId: 'city-region-25',
            targetRegionName: '山海关',
            targetRuntimeRegionId: 'city-region-25',
            defenderFactionId: 'jin',
            defenderLabel: '后金',
            restriction: '测试',
            battleWidth: 3,
            boundaryUnitCap: null,
            sourceAvailableTroops: 5,
            committedTroops: 5,
            attackPressure: 3,
            attackBoundaryType: 'plain',
            resolutionHint: '测试',
            defenderPayCost: null,
        };
        core.regions = core.regions.map((region) => {
            if (region.isLogicalRegion) {
                return region;
            }
            if (region.id === 'city-region-24') {
                return {
                    ...region,
                    controller: 'ming',
                    controlLabel: '大明',
                    troops: 5,
                    specialTroops: [],
                };
            }
            if (region.id === 'city-region-25') {
                return {
                    ...region,
                    controller: 'jin',
                    controlLabel: '后金',
                    troops: 3,
                    population: 4,
                    specialTroops: [
                        {
                            id: 'jin-shanghai-cavalry-lv3',
                            label: '后金骑兵',
                            faction: 'jin',
                            troopKind: 'cavalry',
                            count: 1,
                            level: 3,
                            pieceIds: ['jin-shanghai-piece-1'],
                        },
                        {
                            id: 'jin-shanghai-infantry-lv2',
                            label: '后金步兵',
                            faction: 'jin',
                            troopKind: 'infantry',
                            count: 1,
                            level: 2,
                            pieceIds: ['jin-shanghai-piece-2'],
                        },
                    ],
                };
            }
            return region;
        });

        const resolved = resolveBattle(core, {
            type: QIDAHEN_COMMANDS.RESOLVE_PENDING_ACTION,
            playerId: '0',
            payload: { defenderHoldCity: true },
        });

        expect(resolved.pendingTargetAction).toMatchObject({
            battleMode: 'city',
            targetRuntimeRegionId: 'city-region-25',
        });
        const shanhaiguan = resolved.regions.find((region) => region.id === 'city-region-25');
        expect(shanhaiguan).toMatchObject({
            controller: 'jin',
            troops: 0,
            population: 2,
            specialTroops: [],
            cityState: {
                troops: 2,
                population: 2,
                specialTroops: [
                    {
                        id: 'jin-shanghai-cavalry-lv3',
                        label: '后金骑兵',
                        faction: 'jin',
                        troopKind: 'cavalry',
                        count: 1,
                        level: 3,
                        pieceIds: ['jin-shanghai-piece-1'],
                    },
                    {
                        id: 'jin-shanghai-infantry-lv2',
                        label: '后金步兵',
                        faction: 'jin',
                        troopKind: 'infantry',
                        count: 1,
                        level: 2,
                        pieceIds: ['jin-shanghai-piece-2'],
                    },
                ],
            },
        });
        expect(
            resolved.pieces
                .filter((piece) => piece.regionId === 'city-region-25' && piece.location === 'city')
                .map((piece) => piece.id),
        ).toEqual(['jin-shanghai-piece-1', 'jin-shanghai-piece-2']);
    });

it('城战守军被突破后不会自动撤退或获得野战战败标记', () => {
        const core = mingTurn(random);
        core.selectedRegionId = 'city-region-25';
        core.selectedActionId = 'raid';
        core.regions = core.regions.map((region) => {
            if (region.isLogicalRegion) {
                return region;
            }
            if (region.id === 'city-region-24') {
                return {
                    ...region,
                    controller: 'ming',
                    controlLabel: '大明',
                    troops: 6,
                };
            }
            if (region.id === 'city-region-25') {
                return {
                    ...region,
                    controller: 'jin',
                    controlLabel: '后金',
                    troops: 4,
                    population: 0,
                };
            }
            if (region.id === 'city-region-28') {
                return {
                    ...region,
                    controller: 'jin',
                    controlLabel: '后金',
                    troops: 2,
                };
            }
            return region;
        });

        const pending = apply(core, {
            type: QIDAHEN_COMMANDS.EXECUTE_ACTION,
            playerId: '0',
            payload: { actionId: 'raid' },
        });
        const resolved = resolveBattle(pending, {
            type: QIDAHEN_COMMANDS.RESOLVE_PENDING_ACTION,
            playerId: '0',
            payload: {},
        });

        expect(resolved.turnPhase).toBe('post-battle-decision');
        expect(resolved.selectedRegionId).toBe('city-region-25');
        expect(resolved.regions.find((region) => region.id === 'city-region-25')).toMatchObject({
            controller: 'jin',
            troops: 0,
        });
        expect(resolved.regions.find((region) => region.id === 'city-region-28')?.troops).toBe(2);
        expect(resolved.factions.jin.defeatMarkers).toBe(0);
        expect(resolved.factions.ming.defeatMarkers).toBe(0);
        expect(resolved.regions.find((region) => region.id === 'city-region-25')?.note).toContain('等待决定是否占领');
        expect(resolved.actionLog[0]?.text).toContain('等待战后处理');
        expect(resolved.actionLog[0]?.text).not.toContain('撤至');
        expect(resolved.actionLog[0]?.text).not.toContain('战败标记');
    });

it('城市守军可选择出城野战，战败后会退回城市并继续进入城战待结算', () => {
        const core = QidahenDomain.setup(['0', '1', '2'], random);
        core.pendingTargetAction = {
            actionId: 'raid',
            title: '突袭作战待结算',
            attackerFactionId: 'ming',
            sourceRegionId: 'city-region-24',
            sourceRegionName: '宁远',
            targetRegionId: 'city-region-25',
            targetRegionName: '山海关',
            targetRuntimeRegionId: 'city-region-25',
            defenderFactionId: 'jin',
            defenderLabel: '后金',
            restriction: '测试',
            battleWidth: 3,
            boundaryUnitCap: null,
            sourceAvailableTroops: 5,
            committedTroops: 5,
            attackPressure: 3,
            attackBoundaryType: 'plain',
            resolutionHint: '测试',
            defenderPayCost: null,
        };
        core.regions = core.regions.map((region) => {
            if (region.isLogicalRegion) {
                return region;
            }
            if (region.id === 'city-region-24') {
                return {
                    ...region,
                    controller: 'ming',
                    controlLabel: '大明',
                    troops: 5,
                    specialTroops: [],
                };
            }
            if (region.id === 'city-region-25') {
                return {
                    ...region,
                    controller: 'jin',
                    controlLabel: '后金',
                    troops: 4,
                    population: 2,
                    specialTroops: [],
                };
            }
            return region;
        });

        const resolved = resolveBattle(core, {
            type: QIDAHEN_COMMANDS.RESOLVE_PENDING_ACTION,
            playerId: '0',
            payload: { defenderSortieBattle: true },
        });

        expect(resolved.turnPhase).toBe('resolve-pending');
        expect(resolved.selectedRegionId).toBe('city-region-25');
        expect(resolved.postBattleSelection).toBeNull();
        expect(resolved.pendingTargetAction).toMatchObject({
            title: '山海关 城战待结算',
            battleMode: 'city',
            committedTroops: 2,
            sourceAvailableTroops: 2,
            targetRuntimeRegionId: 'city-region-25',
        });
        expect(resolved.regions.find((region) => region.id === 'city-region-25')).toMatchObject({
            controller: 'jin',
            troops: 0,
            population: 0,
            cityState: {
                troops: 1,
                population: 2,
                specialTroops: [],
            },
        });
        expect(resolved.regions.find((region) => region.id === 'city-region-25')?.note).toContain('继续攻城');
        expect(resolved.factions.jin.defeatMarkers).toBe(1);
        expect(resolved.actionLog[0]?.text).toContain('守军出城野战');
        expect(resolved.actionLog[0]?.text).toContain('继续攻城');
    });

it('城战待结算会原生读取 cityState，而不是依赖顶层 troops 镜像', () => {
        const core = QidahenDomain.setup(['0', '1', '2'], random);
        core.pendingTargetAction = {
            actionId: 'raid',
            battleMode: 'city',
            title: '山海关 城战待结算',
            attackerFactionId: 'ming',
            sourceRegionId: 'city-region-24',
            sourceRegionName: '宁远',
            targetRegionId: 'city-region-25',
            targetRegionName: '山海关',
            targetRuntimeRegionId: 'city-region-25',
            defenderFactionId: 'jin',
            defenderLabel: '后金',
            restriction: '测试',
            battleWidth: 3,
            boundaryUnitCap: null,
            sourceAvailableTroops: 4,
            committedTroops: 4,
            attackPressure: 3,
            attackBoundaryType: 'plain',
            resolutionHint: '测试',
            defenderPayCost: null,
        };
        core.regions = core.regions.map((region) => {
            if (region.isLogicalRegion) {
                return region;
            }
            if (region.id === 'city-region-24') {
                return {
                    ...region,
                    controller: 'ming',
                    controlLabel: '大明',
                    troops: 4,
                    specialTroops: [],
                };
            }
            if (region.id === 'city-region-25') {
                return {
                    ...region,
                    controller: 'jin',
                    controlLabel: '后金',
                    troops: 0,
                    population: 2,
                    specialTroops: [],
                    cityState: {
                        troops: 2,
                        population: 2,
                        specialTroops: [],
                    },
                };
            }
            return region;
        });

        const resolved = resolveBattle(core, {
            type: QIDAHEN_COMMANDS.RESOLVE_PENDING_ACTION,
            playerId: '0',
            payload: {},
        });

        expect(resolved.turnPhase).toBe('post-battle-decision');
        expect(resolved.selectedRegionId).toBe('city-region-25');
        expect(resolved.pendingTargetAction).toBeNull();
        expect(resolved.postBattleSelection?.battleMode).toBe('city');
        expect(resolved.regions.find((region) => region.id === 'city-region-25')).toMatchObject({
            troops: 0,
            population: 2,
            cityState: {
                troops: 0,
                population: 2,
                specialTroops: [],
            },
        });
        expect(resolved.actionLog[0]?.text).toContain('等待战后处理');
    });

it('城战突破后占领可把城内外剩余人口合并到占领后的区域人口', () => {
        const core = QidahenDomain.setup(['0', '1', '2'], random);
        core.pendingTargetAction = {
            actionId: 'raid',
            battleMode: 'city',
            title: '山海关 城战待结算',
            attackerFactionId: 'ming',
            sourceRegionId: 'city-region-24',
            sourceRegionName: '宁远',
            targetRegionId: 'city-region-25',
            targetRegionName: '山海关',
            targetRuntimeRegionId: 'city-region-25',
            defenderFactionId: 'jin',
            defenderLabel: '后金',
            restriction: '测试',
            battleWidth: 3,
            boundaryUnitCap: null,
            sourceAvailableTroops: 4,
            committedTroops: 4,
            attackPressure: 3,
            attackBoundaryType: 'plain',
            resolutionHint: '测试',
            defenderPayCost: null,
        };
        core.regions = core.regions.map((region) => {
            if (region.isLogicalRegion) {
                return region;
            }
            if (region.id === 'city-region-24') {
                return {
                    ...region,
                    controller: 'ming',
                    controlLabel: '大明',
                    troops: 4,
                    specialTroops: [],
                };
            }
            if (region.id === 'city-region-25') {
                return {
                    ...region,
                    controller: 'jin',
                    controlLabel: '后金',
                    troops: 0,
                    population: 2,
                    specialTroops: [],
                    cityState: {
                        troops: 2,
                        population: 2,
                        specialTroops: [],
                    },
                };
            }
            return region;
        });

        const resolved = resolveBattle(core, {
            type: QIDAHEN_COMMANDS.RESOLVE_PENDING_ACTION,
            playerId: '0',
            payload: {},
        });

        expect(resolved.postBattleSelection?.choices.some((choice) => choice.id === 'occupy-plunder-4')).toBe(true);

        const occupied = apply(resolved, {
            type: QIDAHEN_COMMANDS.RESOLVE_POST_BATTLE_DECISION,
            playerId: '0',
            payload: { choiceId: 'occupy' },
        });

        expect(occupied.regions.find((region) => region.id === 'city-region-25')).toMatchObject({
            controller: 'ming',
            troops: 2,
            population: 4,
            cityState: null,
        });
    });

it('城战突破后可选择围城并保留守方控制权', () => {
        const core = mingTurn(random);
        core.selectedRegionId = 'city-region-25';
        core.selectedActionId = 'raid';
        core.regions = core.regions.map((region) => {
            if (region.isLogicalRegion) {
                return region;
            }
            if (region.id === 'city-region-24') {
                return {
                    ...region,
                    controller: 'ming',
                    controlLabel: '大明',
                    troops: 6,
                };
            }
            if (region.id === 'city-region-25') {
                return {
                    ...region,
                    controller: 'jin',
                    controlLabel: '后金',
                    troops: 4,
                    population: 2,
                };
            }
            return region;
        });

        const pending = apply(core, {
            type: QIDAHEN_COMMANDS.EXECUTE_ACTION,
            playerId: '0',
            payload: { actionId: 'raid' },
        });
        const resolved = resolveBattle(pending, {
            type: QIDAHEN_COMMANDS.RESOLVE_PENDING_ACTION,
            playerId: '0',
            payload: {},
        });

        expect(resolved.postBattleSelection?.choices.some((choice) => choice.id === 'besiege')).toBe(true);
        expect(resolved.postBattleSelection?.choices.some((choice) => choice.id === 'besiege-plunder-1')).toBe(false);

        const besieged = apply(resolved, {
            type: QIDAHEN_COMMANDS.RESOLVE_POST_BATTLE_DECISION,
            playerId: '0',
            payload: { choiceId: 'besiege' },
        });

        expect(besieged.postBattleSelection).toBeNull();
        expect(besieged.regions.find((region) => region.id === 'city-region-25')).toMatchObject({
            controller: 'jin',
            population: 0,
            troops: 0,
            siegeState: expect.objectContaining({
                attackerFactionId: 'ming',
                sourceRegionId: 'city-region-24',
            }),
            cityState: {
                troops: 0,
                population: 2,
                specialTroops: [],
            },
        });
        expect(besieged.regions.find((region) => region.id === 'city-region-25')?.note).toContain('围城');
        expect(besieged.actionLog[0]?.text).toContain('战后围城');
        expect(besieged.selectedRegionId).toBe('city-region-25');
    });

it('出城野战后若战后选择围城，会保留退回城市的守军 cityState', () => {
        const core = QidahenDomain.setup(['0', '1', '2'], random);
        core.postBattleSelection = {
            actionId: 'raid',
            battleMode: 'city',
            attackerFactionId: 'ming',
            sourceRegionId: 'city-region-24',
            sourceRegionName: '宁远',
            targetRegionId: 'city-region-25',
            targetRegionName: '山海关',
            targetRuntimeRegionId: 'city-region-25',
            committedTroops: 4,
            survivingTroops: 3,
            attackerLosses: 1,
            movementProfileId: null,
            attackerCasualtyPriority: 'highest-level',
            originalController: 'jin',
            originalControlLabel: '后金',
            title: '战后处理',
            summary: '测试',
            choices: [
                {
                    id: 'besiege',
                    mode: 'besiege',
                    regionId: 'city-region-25',
                    plunderPopulation: 0,
                    plunderSource: null,
                    label: '围城该区',
                    detail: '测试',
                },
            ],
        };
        core.regions = core.regions.map((region) => {
            if (region.isLogicalRegion) {
                return region;
            }
            if (region.id === 'city-region-24') {
                return {
                    ...region,
                    controller: 'ming',
                    controlLabel: '大明',
                    troops: 4,
                    specialTroops: [],
                };
            }
            if (region.id === 'city-region-25') {
                return {
                    ...region,
                    controller: 'jin',
                    controlLabel: '后金',
                    troops: 0,
                    population: 0,
                    specialTroops: [],
                    cityState: {
                        troops: 1,
                        population: 2,
                        specialTroops: [
                            {
                                id: 'jin-city-infantry-lv2',
                                label: '后金步兵',
                                faction: 'jin',
                                troopKind: 'infantry',
                                count: 1,
                                level: 2,
                                pieceIds: ['jin-city-infantry-piece-1'],
                            },
                        ],
                    },
                };
            }
            return region;
        });

        const besieged = apply(core, {
            type: QIDAHEN_COMMANDS.RESOLVE_POST_BATTLE_DECISION,
            playerId: '0',
            payload: { choiceId: 'besiege' },
        });

        expect(besieged.regions.find((region) => region.id === 'city-region-25')).toMatchObject({
            controller: 'jin',
            troops: 0,
            population: 0,
            siegeState: expect.objectContaining({
                attackerFactionId: 'ming',
                attackerTroops: 3,
            }),
            cityState: {
                troops: 1,
                population: 2,
                specialTroops: [
                    expect.objectContaining({
                        id: 'jin-city-infantry-lv2',
                        count: 1,
                    }),
                ],
            },
        });
        const besiegedCityPieceIds = besieged.regions.find((region) => region.id === 'city-region-25')
            ?.cityState?.specialTroops.flatMap((stack) => stack.pieceIds ?? []) ?? [];
        expect(besiegedCityPieceIds).toEqual(['jin-city-infantry-piece-1']);
        expect(
            besieged.pieces
                .filter((piece) => piece.regionId === 'city-region-25' && piece.location === 'city')
                .map((piece) => piece.id),
        ).toEqual(besiegedCityPieceIds);
        expect(besieged.selectedRegionId).toBe('city-region-25');
    });

it('城战突破后放弃占领会把剩余人口回写进 cityState', () => {
        const core = mingTurn(random);
        core.pendingTargetAction = {
            actionId: 'raid',
            battleMode: 'city',
            title: '山海关 城战待结算',
            attackerFactionId: 'ming',
            sourceRegionId: 'city-region-24',
            sourceRegionName: '宁远',
            targetRegionId: 'city-region-25',
            targetRegionName: '山海关',
            targetRuntimeRegionId: 'city-region-25',
            defenderFactionId: 'jin',
            defenderLabel: '后金',
            restriction: '测试',
            battleWidth: 3,
            boundaryUnitCap: null,
            sourceAvailableTroops: 4,
            committedTroops: 4,
            attackPressure: 3,
            attackBoundaryType: 'plain',
            resolutionHint: '测试',
            defenderPayCost: null,
        };
        core.regions = core.regions.map((region) => {
            if (region.isLogicalRegion) {
                return region;
            }
            if (region.id === 'city-region-24') {
                return {
                    ...region,
                    controller: 'ming',
                    controlLabel: '大明',
                    troops: 4,
                    specialTroops: [],
                };
            }
            if (region.id === 'city-region-25') {
                return {
                    ...region,
                    controller: 'jin',
                    controlLabel: '后金',
                    troops: 0,
                    population: 2,
                    specialTroops: [],
                    cityState: {
                        troops: 2,
                        population: 2,
                        specialTroops: [],
                    },
                };
            }
            return region;
        });

        const resolved = resolveBattle(core, {
            type: QIDAHEN_COMMANDS.RESOLVE_PENDING_ACTION,
            playerId: '0',
            payload: {},
        });

        const withdrawn = apply(resolved, {
            type: QIDAHEN_COMMANDS.RESOLVE_POST_BATTLE_DECISION,
            playerId: '0',
            payload: { choiceId: 'withdraw:city-region-24' },
        });

        expect(withdrawn.regions.find((region) => region.id === 'city-region-25')).toMatchObject({
            controller: 'jin',
            troops: 0,
            population: 0,
            cityState: {
                troops: 0,
                population: 4,
                specialTroops: [],
            },
        });
        expect(withdrawn.actionLog[0]?.text).toContain('放弃占领');
        expect(withdrawn.selectedRegionId).toBe('city-region-24');
        expect(withdrawn.selectedRegionId).toBe('city-region-24');
    });

it('出城野战后若战后放弃占领，会保留退回城市的守军 cityState', () => {
        const core = mingTurn(random);
        core.postBattleSelection = {
            actionId: 'raid',
            battleMode: 'city',
            attackerFactionId: 'ming',
            sourceRegionId: 'city-region-24',
            sourceRegionName: '宁远',
            targetRegionId: 'city-region-25',
            targetRegionName: '山海关',
            targetRuntimeRegionId: 'city-region-25',
            committedTroops: 4,
            survivingTroops: 3,
            attackerLosses: 1,
            movementProfileId: null,
            attackerCasualtyPriority: 'highest-level',
            originalController: 'jin',
            originalControlLabel: '后金',
            title: '战后处理',
            summary: '测试',
            choices: [
                {
                    id: 'withdraw:city-region-24',
                    mode: 'withdraw',
                    regionId: 'city-region-24',
                    plunderPopulation: 0,
                    plunderSource: null,
                    label: '回退宁远',
                    detail: '测试',
                },
            ],
        };
        core.regions = core.regions.map((region) => {
            if (region.isLogicalRegion) {
                return region;
            }
            if (region.id === 'city-region-24') {
                return {
                    ...region,
                    controller: 'ming',
                    controlLabel: '大明',
                    troops: 4,
                    specialTroops: [],
                };
            }
            if (region.id === 'city-region-25') {
                return {
                    ...region,
                    controller: 'jin',
                    controlLabel: '后金',
                    troops: 0,
                    population: 0,
                    specialTroops: [],
                    cityState: {
                        troops: 1,
                        population: 2,
                        specialTroops: [
                            {
                                id: 'jin-city-cavalry-lv2',
                                label: '后金骑兵',
                                faction: 'jin',
                                troopKind: 'cavalry',
                                count: 1,
                                level: 2,
                                pieceIds: ['jin-city-cavalry-piece-1'],
                            },
                        ],
                    },
                };
            }
            return region;
        });

        const withdrawn = apply(core, {
            type: QIDAHEN_COMMANDS.RESOLVE_POST_BATTLE_DECISION,
            playerId: '0',
            payload: { choiceId: 'withdraw:city-region-24' },
        });

        expect(withdrawn.regions.find((region) => region.id === 'city-region-25')).toMatchObject({
            controller: 'jin',
            troops: 0,
            population: 0,
            siegeState: null,
            cityState: {
                troops: 1,
                population: 2,
                specialTroops: [
                    expect.objectContaining({
                        id: 'jin-city-cavalry-lv2',
                        count: 1,
                    }),
                ],
            },
        });
        const withdrawnCityPieceIds = withdrawn.regions.find((region) => region.id === 'city-region-25')
            ?.cityState?.specialTroops.flatMap((stack) => stack.pieceIds ?? []) ?? [];
        expect(withdrawnCityPieceIds).toEqual(['jin-city-cavalry-piece-1']);
        expect(
            withdrawn.pieces
                .filter((piece) => piece.regionId === 'city-region-25' && piece.location === 'city')
                .map((piece) => piece.id),
        ).toEqual(withdrawnCityPieceIds);
        expect(withdrawn.actionLog[0]?.text).toContain('放弃占领');
        expect(withdrawn.selectedRegionId).toBe('city-region-24');
    });

it('战后撤回接兵时若友方目标城市守军仍在 cityState，会先并回再接收撤回部队', () => {
        const core = mingTurn(random);
        core.postBattleSelection = {
            actionId: 'raid',
            attackerFactionId: 'ming',
            sourceRegionId: 'city-region-20',
            sourceRegionName: '土默特部',
            targetRegionId: 'city-region-25',
            targetRegionName: '山海关',
            targetRuntimeRegionId: 'city-region-25',
            committedTroops: 4,
            survivingTroops: 2,
            attackerLosses: 2,
            movementProfileId: null,
            attackerCasualtyPriority: 'highest-level',
            originalController: 'jin',
            originalControlLabel: '后金',
            title: '战后处理',
            summary: '测试',
            choices: [
                {
                    id: 'withdraw:city-region-24',
                    mode: 'withdraw',
                    regionId: 'city-region-24',
                    plunderPopulation: 0,
                    plunderSource: null,
                    label: '回退宁远',
                    detail: '测试',
                },
            ],
        };
        core.regions = core.regions.map((region) => {
            if (region.isLogicalRegion) {
                return region;
            }
            if (region.id === 'city-region-24') {
                return {
                    ...region,
                    controller: 'ming',
                    controlLabel: '大明',
                    troops: 0,
                    population: 0,
                    specialTroops: [],
                    cityState: {
                        troops: 2,
                        population: 2,
                        specialTroops: [
                            { id: 'ming-ningyuan-infantry-lv2', label: '大明步兵', faction: 'ming', troopKind: 'infantry', count: 2, level: 2 },
                        ],
                    },
                };
            }
            if (region.id === 'city-region-25') {
                return {
                    ...region,
                    controller: 'jin',
                    controlLabel: '后金',
                    troops: 0,
                    population: 0,
                    specialTroops: [],
                    cityState: {
                        troops: 1,
                        population: 2,
                        specialTroops: [],
                    },
                };
            }
            return region;
        });

        const withdrawn = apply(core, {
            type: QIDAHEN_COMMANDS.RESOLVE_POST_BATTLE_DECISION,
            playerId: '0',
            payload: { choiceId: 'withdraw:city-region-24' },
        });

        expect(withdrawn.regions.find((region) => region.id === 'city-region-24')).toMatchObject({
            troops: 4,
            population: 2,
            cityState: null,
            specialTroops: expect.arrayContaining([
                expect.objectContaining({ id: 'ming-ningyuan-infantry-lv2', count: 2, level: 2 }),
            ]),
        });
        expect(withdrawn.regions.find((region) => region.id === 'city-region-25')).toMatchObject({
            controller: 'jin',
            troops: 0,
            population: 0,
            cityState: {
                troops: 1,
                population: 2,
                specialTroops: [],
            },
        });
        expect(withdrawn.actionLog[0]?.text).toContain('放弃占领');
    });

it('非围城 cityState 守军在下一轮仍可从城市发起突袭，并在出兵后清空 cityState', () => {
        const core = mingTurn(random);
        core.selectedRegionId = 'city-region-24';
        core.selectedActionId = 'raid';
        core.regions = core.regions.map((region) => {
            if (region.isLogicalRegion) {
                return region;
            }
            if (region.id === 'city-region-24') {
                return {
                    ...region,
                    controller: 'jin',
                    controlLabel: '后金',
                    troops: 0,
                    population: 0,
                    specialTroops: [],
                    cityState: null,
                };
            }
            if (region.id === 'city-region-25') {
                return {
                    ...region,
                    controller: 'ming',
                    controlLabel: '大明',
                    troops: 0,
                    population: 0,
                    specialTroops: [],
                    cityState: {
                        troops: 2,
                        population: 2,
                        specialTroops: [
                            {
                                id: 'ming-city-infantry-lv2',
                                label: '大明步兵',
                                faction: 'ming',
                                troopKind: 'infantry',
                                count: 2,
                                level: 2,
                            },
                        ],
                    },
                };
            }
            return region;
        });

        const pending = apply(core, {
            type: QIDAHEN_COMMANDS.EXECUTE_ACTION,
            playerId: '0',
            payload: { actionId: 'raid' },
        });

        expect(pending.pendingTargetAction).toMatchObject({
            actionId: 'raid',
            sourceRegionId: 'city-region-25',
            sourceRegionName: '山海关',
            targetRuntimeRegionId: 'city-region-24',
            sourceAvailableTroops: 2,
            committedTroops: 2,
            attackPressure: 2,
        });

        const resolved = resolveBattle(pending, {
            type: QIDAHEN_COMMANDS.RESOLVE_PENDING_ACTION,
            playerId: '0',
            payload: {},
        });

        const occupied = apply(resolved, {
            type: QIDAHEN_COMMANDS.RESOLVE_POST_BATTLE_DECISION,
            playerId: '0',
            payload: { choiceId: 'occupy' },
        });

        expect(occupied.regions.find((region) => region.id === 'city-region-25')).toMatchObject({
            controller: 'ming',
            troops: 0,
            population: 2,
            specialTroops: [],
            cityState: null,
        });
        expect(occupied.regions.find((region) => region.id === 'city-region-24')).toMatchObject({
            controller: 'ming',
            troops: 2,
            specialTroops: [
                expect.objectContaining({
                    id: 'ming-city-infantry-lv2',
                    count: 2,
                }),
            ],
        });
    });

it('未围城时，城市驻军可以出兵并只扣除指定棋子',()=>{
    const core=battlefield();
    const town=core.regions.find(r=>r.id==='jinzhou')!;
    town.controller='ming';
    town.cityState={troops:2,population:1,specialTroops:[buildRegularTroopStack('ming','town',2,2)]};
    const next=dispatch(core,'jinzhou',source,1);
    expect(next.core.regions.find(r=>r.id===source)?.troops).toBe(3);
    expect(next.core.regions.find(r=>r.id==='jinzhou')).toMatchObject({troops:1, cityState:null,population:1});
});

it('围城时只可劫掠城外人口，城内保留 2 人口', () => {
        const core = mingTurn(random);
        core.selectedRegionId = 'city-region-25';
        core.selectedActionId = 'raid';
        core.regions = core.regions.map((region) => {
            if (region.isLogicalRegion) {
                return region;
            }
            if (region.id === 'city-region-24') {
                return {
                    ...region,
                    controller: 'ming',
                    controlLabel: '大明',
                    troops: 6,
                };
            }
            if (region.id === 'city-region-25') {
                return {
                    ...region,
                    controller: 'jin',
                    controlLabel: '后金',
                    troops: 4,
                    population: 4,
                };
            }
            return region;
        });

        const pending = apply(core, {
            type: QIDAHEN_COMMANDS.EXECUTE_ACTION,
            playerId: '0',
            payload: { actionId: 'raid' },
        });
        const resolved = resolveBattle(pending, {
            type: QIDAHEN_COMMANDS.RESOLVE_PENDING_ACTION,
            playerId: '0',
            payload: {},
        });

        expect(resolved.postBattleSelection?.choices.some((choice) => choice.id === 'besiege-plunder-1')).toBe(true);
        expect(resolved.postBattleSelection?.choices.some((choice) => choice.id === 'besiege-plunder-2')).toBe(true);
        expect(resolved.postBattleSelection?.choices.some((choice) => choice.id === 'besiege-plunder-3')).toBe(false);

        const injected = {
            ...resolved,
            postBattleSelection: {
                ...resolved.postBattleSelection!,
                choices: [
                    ...resolved.postBattleSelection!.choices,
                    {
                        ...resolved.postBattleSelection!.choices.find((choice) => choice.id === 'besiege')!,
                        id: 'besiege-plunder-overflow',
                        plunderPopulation: 4,
                        plunderSource: 'attacker' as const,
                        label: '测试：围城超额劫掠',
                        detail: '测试注入：尝试绕过 UI 劫掠全部人口。',
                    },
                ],
            },
        };

        const besieged = apply(injected, {
            type: QIDAHEN_COMMANDS.RESOLVE_POST_BATTLE_DECISION,
            playerId: '0',
            payload: { choiceId: 'besiege-plunder-overflow' },
        });

        expect(besieged.regions.find((region) => region.id === 'city-region-25')).toMatchObject({
            controller: 'jin',
            population: 0,
            troops: 0,
            cityState: {
                troops: 0,
                population: 2,
                specialTroops: [],
            },
            siegeState: expect.objectContaining({
                attackerFactionId: 'ming',
                attackerTroops: resolved.postBattleSelection!.survivingTroops,
            }),
        });
        expect(besieged.regions.find((region) => region.id === 'city-region-25')?.note).toContain('城外人口被劫掠');
    });


    it.each(['jinzhou',source,target])('焦点 %s 不影响从围城军发起续攻，获胜后占领',anchor=>{
        const core=siegeBoard();
        core.selectedRegionId=anchor;
        const next=dispatch(core,'jinzhou','jinzhou');
        expect(next.core.pendingTargetAction).toMatchObject({sourceRegionId:source,attackerPositionRegionId:'jinzhou',battleMode:'city',committedTroops:2});
        const won=fight(next);
        expect(won.core.postBattleSelection,won.core.actionLog[0].text).not.toBeNull();
        const result=choose(won,'occupy');
        expect(result.core.regions.find(r=>r.id==='jinzhou')).toMatchObject({controller:'ming',siegeState:null,cityState:null,troops:2});
        expect(result.core.regions.find(r=>r.id===source)?.troops).toBe(2);
    });
    it('续攻胜利后可以撤回原始友方来源区，城中不留下围城军',()=>{
        const result=choose(fight(dispatch(siegeBoard(),'jinzhou','jinzhou')),'withdraw:'+source);
        expect(result.core.regions.find(r=>r.id===source)?.troops).toBe(4);
        expect(result.core.regions.find(r=>r.id==='jinzhou')?.siegeState).toBeNull();
    });
    it.each([true,false])('围城增援使用城内驻军=%s，续攻时使用更新后的围城军人数',inside=>{
        const core=siegeBoard();
        let from=source;
        if(inside){
            from='city-region-24';
            const origin=core.regions.find(r=>r.id===from)!;
            origin.controller='ming';
            origin.cityState={troops:2,population:1,specialTroops:[buildRegularTroopStack('ming','reserve',2,2)]};
        }
        const next=dispatch(core,from,'jinzhou',1);
        expect(next.core.pendingTargetAction).toBeNull();
        expect(next.core.regions.find(r=>r.id===from)?.troops).toBe(1);
        const siege=next.core.regions.find(r=>r.id==='jinzhou')!.siegeState!;
        expect(siege.attackerTroops).toBe(3);
        expect(siege.attackerSpecialTroops.reduce((sum,stack)=>sum+stack.count,0)).toBe(3);
        expect(next.core.pieces.filter(p=>p.regionId==='jinzhou' && p.faction==='ming')).toHaveLength(3);
    });
    it.each([1,3])('友军解围必须与城外 %i 支围城军野战，守城军不参战',count=>{
        const core=siegeBoard();
        const city=core.regions.find(r=>r.id==='jinzhou')!;
        city.controller='ming';
        city.cityState={troops:1,population:1,specialTroops:[buildRegularTroopStack('ming','guard',1)]};
        city.siegeState={attackerFactionId:'jin',attackerTroops:count,attackerSpecialTroops:[buildRegularTroopStack('jin','enemy',count,count===1?1:4)],sourceRegionId:'city-region-24'};
        const ready=dispatchStart(core);
        expect(ids(choose(ready,source))).toContain('jinzhou');
        const battle=dispatch(core,source,'jinzhou',1);
        expect(battle.core.pendingTargetAction).toMatchObject({targetKind:'siege-attacker',battleMode:'field',defenderFactionId:'jin'});
        const result=fight(battle);
        if(count===1) {
            const won=choose(result,'occupy');
            expect(won.core.regions.find(r=>r.id==='jinzhou')?.siegeState).toBeNull();
        } else {
            expect(result.core.regions.find(r=>r.id==='jinzhou')?.siegeState?.attackerFactionId).toBe('jin');
            expect(result.core.factions.ming.defeatMarkers).toBe(core.factions.ming.defeatMarkers+1);
        }
    });
    it('守军人数更多时进攻失败，不会进入占领阶段',()=>{
        const core=battlefield(3);
        core.regions.find(r=>r.id===target)!.specialTroops=[buildRegularTroopStack('jin','army',3,3)];
        const result=fight(dispatch(core,source,target,1));
        expect(result.core.postBattleSelection).toBeNull();
        expect(result.core.regions.find(r=>r.id===target)?.controller).toBe('jin');
        expect(result.core.factions.ming.defeatMarkers).toBe(core.factions.ming.defeatMarkers+1);
    });

it('联姻诱降经逻辑区蓟镇选中时，阻断提示会保留规则名而不是退回顺天', () => {
        const core = QidahenDomain.setup(['0', '1', '2'], random);
        core.currentPlayer = '2';
        core.selectedRegionId = 'ji-zhen';
        core.actionChoices = getActionChoicesForFaction('jin');
        core.selectedActionId = 'marriage-subjugation';
        core.regions = core.regions.map((region) => {
            if (region.isLogicalRegion) {
                return region;
            }
            if (region.id === 'city-region-28') {
                return {
                    ...region,
                    controller: 'ming',
                    controlLabel: '大明',
                    troops: 4,
                };
            }
            if (region.id === 'city-region-25') {
                return {
                    ...region,
                    controller: 'jin',
                    controlLabel: '后金',
                    troops: 2,
                };
            }
            if (region.controller === 'jin' && region.id !== 'city-region-25') {
                return {
                    ...region,
                    controller: 'neutral',
                    controlLabel: '中立',
                    troops: 0,
                    population: 0,
                    specialTroops: [],
                    cityState: null,
                    siegeState: null,
                    diplomacyMarkerFaction: null,
                    diplomacyMarkerSide: null,
                };
            }
            return region;
        });

        const pending = apply(core, {
            type: QIDAHEN_COMMANDS.EXECUTE_ACTION,
            playerId: '2',
            payload: { actionId: 'marriage-subjugation' },
        });

        expect(pending.selectedRegionId).toBe('ji-zhen');
        expect(pending.pendingTargetAction).toBeNull();
        expect(pending.lastSeasonSummary?.title).toBe('联姻诱降');
        expect(pending.lastSeasonSummary?.lines.join(' | ')).toContain('蓟镇');
        expect(pending.lastSeasonSummary?.lines.join(' | ')).not.toContain('顺天');
        expect(pending.actionLog[0]?.text).toContain('蓟镇');
    });

function marriage(targetId:string, count:number, city = false, ruined = false, siege = false) {
        const core = QidahenDomain.setup(['0','1','2'], random);
        core.currentPlayer = core.factions.jin.playerId;
        core.actionChoices = getActionChoicesForFaction('jin');
        core.selectedActionId = 'marriage-subjugation';
        core.selectedRegionId = targetId;
        const target = core.regions.find(r=>r.id===(targetId==='liao-xi'?'city-region-19-liaoxi':targetId))!;
        const source = core.regions.find(r=>r.id==='city-region-15-liaodong')!;
        expect(target.adjacentRegionIds).toContain(source.id);
        source.controller='jin';
        target.controller='ming';
        target.troops=city ? 0 : count;
        const troops = [buildArtilleryTroopStack('ming','defender',count,2)];
        target.specialTroops=city ? [] : troops;
        if (city) target.cityState={troops:count, population:1,specialTroops:troops};
        if (siege) target.siegeState={attackerFactionId:'mongol',attackerTroops:4,attackerSpecialTroops:[buildArtilleryTroopStack('mongol','outside',4,1)],sourceRegionId:'city-region-14'};
        core.fortifications.find(f=>f.id==='shanhaiguan')!.ruined=ruined;
        const pending=apply(core,{type:'EXECUTE_ACTION',playerId:core.currentPlayer,payload:{actionId:'marriage-subjugation'}});
        expect(pending.pendingTargetAction?.actionId).toBe('marriage-subjugation');
        const defender = siege ? 'mongol' : 'ming';
        const options = buildPendingTargetChoiceOptions(pending, pending.pendingTargetAction);
        const choice = options.at(-1)!.value;
        const hand = pending.handCards.filter(c => c.faction === defender);
        const payment = hand.slice(-(pending.pendingTargetAction!.defenderPayCost ?? 0)).map(c => c.id);
        const payload = choice.choiceId === 'marriage-pay' ? { marriageCardIds: payment } : { marriagePieceId: choice.marriagePieceId };
        const result=resolveBattle(pending,{type:'RESOLVE_PENDING_ACTION',playerId:core.factions[defender].playerId,payload});
        if (choice.choiceId === 'marriage-pay') expect(result.handCards.filter(c => payment.includes(c.id))).toHaveLength(0);
        else expect(result.pieces.some(p => p.id === choice.marriagePieceId && p.faction === 'jin')).toBe(true);
        expect(result.pendingTargetAction).toBeNull();
        expect(result.currentPlayer).toBe(core.currentPlayer);
        expect(result.lastSeasonSummary?.title).toBe('联姻诱降');
        return {core,pending,result,after:result.regions.find(r=>r.id===target.id)!};
    }
    it.each([['city-region-19-liaoxi',false,4],['liao-xi',false,4],['city-region-19-liaoxi',true,8]] as const)('辽西 %s 山海关破败=%s 时按实际豁免计费',(id,ruined,cost)=>{
        const {pending}=marriage(id,4,false,ruined);
        expect(pending.pendingTargetAction).toMatchObject({targetRuntimeRegionId:'city-region-19-liaoxi',targetRegionName:'辽西',defenderPayCost:cost});
    });
    it('联姻响应只接受守方选的足额、不同、己方手牌，并保留原有第一张', () => {
        const {pending} = marriage('jinzhou',1);
        const state = syncQidahenRuntimeInteractionState(start(pending));
        const hand = pending.handCards.filter(c => c.faction === 'ming').map(c => c.id);
        const submit = (playerId:string, marriageCardIds:string[]) => applyPipeline(state,
            createRespondToPromptCommand(state,{playerId,optionId:'marriage-pay',mergedValue:{marriageCardIds}}));
        expect(submit('2',hand.slice(-2)).success).toBe(false);
        expect(submit('0',[hand[1],hand[1]]).success).toBe(false);
        expect(submit('0',[hand[1]]).success).toBe(false);
        expect(submit('0',[hand[1],pending.handCards.find(c=>c.faction==='jin')!.id]).success).toBe(false);
        const paid = submit('0',hand.slice(-2));
        expect(paid.success).toBe(true);
        expect(paid.state.core.pendingTargetAction).toBeNull();
        expect(paid.state.core.handCards.filter(c=>c.faction==='ming').map(c=>c.id)).toEqual(hand.slice(0,-2));
    });
    it.each([true,false])('守军支付真实手牌，原防区和城内部队不变，城内=%s',city=>{
        const {core,pending,result,after}=marriage('jinzhou',1,city);
        expect(pending.pendingTargetAction?.defenderPayCost).toBe(2);
        expect(result.factions.ming.handCount).toBe(core.factions.ming.handCount-2);
        expect(result.handCards.filter(c=>c.faction==='ming')).toHaveLength(result.factions.ming.handCount);
        expect(result.factions.ming.discardPile).toHaveLength(2);
        expect(after.controller).toBe('ming');
        expect(after.troops).toBe(city?0:1);
        expect(after.cityState?.troops??0).toBe(city?1:0);
    });
    it.each([true,false])('守方支付不足时转降一门原等级炮兵，清除其他原军，城内=%s',city=>{
        const {core,pending,result,after}=marriage('jinzhou',2,city);
        expect(pending.pendingTargetAction?.defenderPayCost).toBe(4);
        expect(result.factions.ming.handCount).toBe(core.factions.ming.handCount);
        expect(after).toMatchObject({controller:'jin', troops:1,cityState:null});
        expect(after.specialTroops).toEqual([expect.objectContaining({faction:'jin',troopKind:'artillery',level:2,count:1})]);
        expect(result.pieces.filter(p=>p.regionId===after.id)).toHaveLength(1);
    });
    it('联姻诱降只结算敌方围城军，不能改动驻军、城内人口与城主',()=>{
        const {pending,after}=marriage('jinzhou',2,true,false,true);
        expect(pending.pendingTargetAction).toMatchObject({defenderFactionId:'mongol',defenderPayCost:8});
        expect(after).toMatchObject({controller:'ming',cityState:{troops:2,population:1},siegeState:{attackerFactionId:'jin',attackerTroops:1}});
    });
});
