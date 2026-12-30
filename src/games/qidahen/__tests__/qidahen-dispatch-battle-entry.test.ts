import { createQidahenStructuredBattleRolls } from '../domain/battleRollMath';
import { battlefield, dispatch, dispatchStart, fight, source, target } from './helpers/dispatchPipeline';
import { move, start, choose, ids, frame, respond } from './helpers/turnPipeline';
import { buildRegularTroopStack, buildArtilleryTroopStack } from '../domain/troopStacks';
import { createInitialCore } from '../domain/initialCoreSetup';
import { getQidahenDispatchSourcePieces, getQidahenDispatchDraftTargets } from '../domain/wheelDispatchDraft';
import { resolveBattle } from './helpers/paymentSelectionHarness';
import { mingTurn } from './helpers/paymentSelectionHarness';
import { describe, expect, it } from 'vitest';
import { QidahenDomain } from '../domain';

import { QIDAHEN_COMMANDS } from '../domain/commands';
import { random, stateOf, apply, getWheelDispatchSelection, factionHandCards, clearRuntimeBattleFixture, setRegionCavalry } from './helpers/paymentSelectionHarness';

describe('七大恨调度进攻与战后入口', () => {
it('分路调度先预留各自的兵牌，进攻方可先结算第二处战场', () => {
    const core = battlefield();
    const land = core.regions.find(r=>r.id===target)!;
    land.controller = 'jin';
    let state = choose(dispatchStart(core),source,'split-dispatch');
    const soldiers = getQidahenDispatchSourcePieces(state.core,'ming',source);
    const other = getQidahenDispatchDraftTargets(state.core,'ming',source,[soldiers[1].id])
        .find(t=>!t.friendly && t.regionId!==target)!;
    state = choose(state,target,[soldiers[0].id]);
    expect(state.core.pendingTargetAction).toBeNull();
    expect(ids(state)).toContain('add-route');
    state = choose(state,'add-route',source,other.regionId);
    expect(respond(state,[soldiers[0].id]).success).toBe(false);
    state = choose(state,[soldiers[1].id]);
    expect(ids(state)).toEqual(expect.arrayContaining(['resolve:'+target,'resolve:'+other.regionId]));
    state = choose(state,'resolve:'+other.regionId);
    expect(state.core.pendingTargetAction?.targetRuntimeRegionId).toBe(other.regionId);
    expect(state.core.pendingTargetAction?.forceCommitments?.[0].selectedSpecialPieceIds).toEqual([soldiers[1].id]);
});
it('混编同级承伤由受损方决定，续算复用已经公开的骰子', () => {
    const core = battlefield(2);
    const land = core.regions.find(r=>r.id===target)!;
    land.specialTroops = [
        {...buildRegularTroopStack('jin','guard',1,3),troopKind:'infantry'},
        {...buildRegularTroopStack('jin','horse',1,3),troopKind:'cavalry'},
    ];
    const waiting = choose(dispatch(core,source,target,1),'defender-fight','fight');
    const pending = waiting.core.pendingTargetAction!;
    const damage = pending.damageChoice!;
    expect(damage).toMatchObject({factionId:'jin',phase:'cavalry',remaining:4});
    expect(ids(waiting)).toEqual(['absorb-0','absorb-1']);
    expect(respond(waiting,'absorb-1','0').success).toBe(false);
    const horse = damage.candidates.find(c=>c.troopKind==='cavalry')!;
    const fresh: number[] = [];
    const rolls = createQidahenStructuredBattleRolls(waiting.core,pending,{...random,d:sides=>{
        fresh.push(sides); return 1;
    }},{casualtyPieceId:horse.pieceId,defenderCavalryEvasion:false,attackerCavalryPlunder:false,
        defenderHoldCity:false,defenderSortieBattle:false})!;
    const stage = rolls.stages.find(s=>s.phase==='cavalry')!;
    expect(stage.attackerRolls[0].raw).toBe(4);
    expect(stage.losses?.[horse.pieceId]).toBe(2);
    expect(fresh.length).toBe(rolls.stages.flatMap(s=>[...s.attackerRolls,...s.defenderRolls]).length-damage.dice.length);
    const answered = choose(waiting, 'absorb-' + damage.candidates.indexOf(horse));
    expect(answered.core.pendingTargetAction?.damageChoice).toBeUndefined();
});
it('突袭待结算会阻塞轮转，直到完成当前结算后才能继续本回合', () => {
        const core = setRegionCavalry(
            clearRuntimeBattleFixture(mingTurn(random)),
            'city-region-24',
            'ming',
            2,
        );
        core.selectedRegionId = 'city-region-24';

        const pending = apply(core, {
            type: QIDAHEN_COMMANDS.EXECUTE_ACTION,
            playerId: '0',
            payload: { actionId: 'raid' },
        });

        expect(pending.pendingTargetAction).not.toBeNull();
        expect(pending.turnPhase).toBe('resolve-pending');
        expect(pending.selectedRegionId).toBe('city-region-24');
        expect(pending.currentPlayer).toBe('0');

        const resolved = resolveBattle(pending, {
            type: QIDAHEN_COMMANDS.RESOLVE_PENDING_ACTION,
            playerId: '0',
            payload: {},
        });

        expect(resolved.pendingTargetAction).toBeNull();
        expect(resolved.turnPhase).toBe('post-battle-decision');
        expect(resolved.currentPlayer).toBe('0');
        expect(resolved.postBattleSelection?.targetRuntimeRegionId).toBe(resolved.selectedRegionId);
        expect(resolved.factionActionUsed).toBe(true);

        expect(QidahenDomain.validate(stateOf(resolved), {
            type: QIDAHEN_COMMANDS.EXECUTE_WHEEL_MOVE,
            playerId: '0',
            payload: { moveId: 'move-1-free' },
        }).valid).toBe(false);

        const settled = apply(resolved, {
            type: QIDAHEN_COMMANDS.RESOLVE_POST_BATTLE_DECISION,
            playerId: '0',
            payload: { choiceId: 'occupy' },
        });

        expect(settled.postBattleSelection).toBeNull();
        expect(settled.turnPhase).toBe('action-window');
        expect(settled.selectedRegionId).toBe(resolved.selectedRegionId);

        const next = choose(move(start(settled)),'finish-slot').core;

        expect(next.currentPlayer).toBe('1');
        expect(next.turnLabel).toContain('蒙古');
    });
it('结构化区域没有骑兵时不会进入调骑 4 目标选择', () => {
        const core = clearRuntimeBattleFixture(mingTurn(random));
        core.selectedRegionId = 'city-region-16';
        core.regions = core.regions.map((region) => {
            if (region.isLogicalRegion) {
                return region;
            }
            if (region.id === 'city-region-16') {
                return {
                    ...region,
                    controller: 'ming',
                    controlLabel: '大明',
                    troops: 3,
                    specialTroops: [
                        {
                            id: 'ming-infantry-lv2',
                            label: '大明步兵',
                            faction: 'ming',
                            troopKind: 'infantry',
                            count: 3,
                            level: 2,
                        },
                    ],
                };
            }
            if (region.id === 'city-region-14') {
                return {
                    ...region,
                    controller: 'jin',
                    controlLabel: '后金',
                    troops: 1,
                    population: 0,
                };
            }
            return region;
        });

        const next = apply(core, {
            type: QIDAHEN_COMMANDS.EXECUTE_WHEEL_MOVE,
            playerId: '0',
            payload: { moveId: 'move-3-all-opponents' },
        });

        expect(next.turnPhase).toBe('action-window');
        expect(next.selectedRegionId).toBe('city-region-16');
        expect(next.wheelDispatchProgress).toBeNull();
        expect(next.pendingTargetAction).toBeNull();
    });
it('调度进攻打入旱灾中立区时不会按真实人口生成中立守军', () => {
        const core = setRegionCavalry(mingTurn(random), 'city-region-24', 'ming', 1);
        core.selectedRegionId = 'city-region-24';
        core.regions = core.regions.map((region) => {
            if (region.id === 'city-region-20') {
                return {
                    ...region,
                    controller: 'neutral',
                    controlLabel: '中立',
                    troops: 0,
                    population: 3,
                    eventMarkers: [{
                        id: 'drought-marker-city-region-20',
                        kind: 'drought' as const,
                        label: '旱灾标记',
                        sourceCardDefId: 'qidahen-atlas05-1608-mongol-drought',
                        imageSrc: 'qidahen/markers/drought-marker',
                    }],
                };
            }
            return region;
        });

        const targeting = apply(core, {
            type: QIDAHEN_COMMANDS.EXECUTE_WHEEL_MOVE,
            playerId: '0',
            payload: { moveId: 'move-3-all-opponents' },
        });
        const pending = apply(targeting, {
            type: QIDAHEN_COMMANDS.SELECT_REGION,
            playerId: '0',
            payload: { regionId: 'city-region-20' },
        });
        const resolved = resolveBattle(pending, {
            type: QIDAHEN_COMMANDS.RESOLVE_PENDING_ACTION,
            playerId: '0',
            payload: {},
        });

        const targetRegion = resolved.regions.find((region) => region.id === 'city-region-20');
        expect(targetRegion?.note).not.toContain('中立守军');
        expect(targetRegion?.population).toBe(3);
    });
it('战后放弃占领并退回己方围城城市时，会直接并入 siegeState 而不是落到城市顶层', () => {
        const core = mingTurn(random);
        core.postBattleSelection = {
            actionId: 'raid',
            attackerFactionId: 'ming',
            sourceRegionId: 'city-region-24',
            sourceRegionName: '宁远',
            targetRegionId: 'city-region-20',
            targetRegionName: '土默特部',
            targetRuntimeRegionId: 'city-region-20',
            committedTroops: 3,
            survivingTroops: 2,
            attackerLosses: 1,
            movementProfileId: null,
            attackerCasualtyPriority: 'highest-level',
            originalController: 'neutral',
            originalControlLabel: '中立',
            title: '战后处理',
            summary: '测试',
            choices: [
                {
                    id: 'withdraw:city-region-25',
                    mode: 'withdraw',
                    regionId: 'city-region-25',
                    plunderPopulation: 0,
                    plunderSource: null,
                    label: '回退山海关',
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
                    specialTroops: [
                        { id: 'ming-ningyuan-infantry-lv1', label: '大明步兵', faction: 'ming', troopKind: 'infantry', count: 3, level: 1, pieceIds: ['ming-ningyuan-infantry-piece-1', 'ming-ningyuan-infantry-piece-2', 'ming-ningyuan-infantry-piece-3'] },
                        { id: 'ming-ningyuan-cavalry-lv2', label: '大明骑兵', faction: 'ming', troopKind: 'cavalry', count: 1, level: 2, pieceIds: ['ming-ningyuan-cavalry-piece-1'] },
                    ],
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
                    siegeState: {
                        attackerFactionId: 'ming',
                        attackerTroops: 2,
                        attackerSpecialTroops: [
                            { id: 'ming-shanhaiguan-infantry-lv1', label: '大明步兵', faction: 'ming', troopKind: 'infantry', count: 2, level: 1, pieceIds: ['ming-shanhaiguan-infantry-piece-1', 'ming-shanhaiguan-infantry-piece-2'] },
                        ],
                        sourceRegionId: 'city-region-24',
                    },
                    cityState: {
                        troops: 2,
                        population: 2,
                        specialTroops: [],
                    },
                };
            }
            if (region.id === 'city-region-20') {
                return {
                    ...region,
                    controller: 'neutral',
                    controlLabel: '中立',
                    troops: 0,
                    population: 0,
                    specialTroops: [],
                };
            }
            return region;
        });

        const withdrawn = apply(core, {
            type: QIDAHEN_COMMANDS.RESOLVE_POST_BATTLE_DECISION,
            playerId: '0',
            payload: { choiceId: 'withdraw:city-region-25' },
        });

        expect(withdrawn.regions.find((region) => region.id === 'city-region-24')).toMatchObject({
            troops: 1,
        });
        expect(withdrawn.regions.find((region) => region.id === 'city-region-25')).toMatchObject({
            troops: 0,
            population: 0,
            siegeState: {
                attackerFactionId: 'ming',
                attackerTroops: 4,
                attackerSpecialTroops: [
                    expect.objectContaining({ id: 'ming-shanhaiguan-infantry-lv1', count: 2 }),
                    expect.objectContaining({ id: 'ming-ningyuan-infantry-lv1', count: 2 }),
                ],
            },
            cityState: {
                troops: 2,
                population: 2,
                specialTroops: [],
            },
        });
        const withdrawnSiegeRegion = withdrawn.regions.find((region) => region.id === 'city-region-25');
        const withdrawnSiegePieceIds = withdrawnSiegeRegion?.siegeState?.attackerSpecialTroops.flatMap((stack) => stack.pieceIds ?? []) ?? [];
        expect(withdrawnSiegePieceIds.sort()).toEqual([
            'ming-shanhaiguan-infantry-piece-1',
            'ming-shanhaiguan-infantry-piece-2',
            'ming-ningyuan-infantry-piece-1',
            'ming-ningyuan-infantry-piece-2',
        ].sort());
        expect(
            withdrawn.pieces
                .filter((piece) => piece.regionId === 'city-region-25' && piece.location === 'siege-attacker')
                .map((piece) => piece.id)
                .sort(),
        ).toEqual(withdrawnSiegePieceIds.slice().sort());
        expect(withdrawn.actionLog[0]?.text).toContain('撤回 山海关');
    });

it.each(['liao-xi','liao-dong','ji-zhen','city-region-24','jinzhou','city-region-3','city-region-15'])('初始焦点 %s 不会替玩家代选出兵地或改变已选来源',anchor=>{
        const core=battlefield();
        core.selectedRegionId=anchor;
        const ready=dispatchStart(core);
        expect(frame(ready)?.sourceRegionId).toBeUndefined();
        expect(ids(ready)).toEqual([source]);
        const selected=choose(ready,source);
        expect(frame(selected)?.sourceRegionId).toBe(source);
        expect(respond(selected,source).success).toBe(false);
        expect(frame(choose(selected,target))).toMatchObject({sourceRegionId:source,targetRegionId:target,step:'dispatch-troops'});
    });
    it.each(['infantry','cavalry','artillery'] as const)('混编来源中只派指定的 %s，不吞掉其他兵种',kind=>{
        const core=battlefield();
        const region=core.regions.find(r=>r.id===source)!;
        region.specialTroops.push(buildRegularTroopStack('ming','inf',1,3),buildArtilleryTroopStack('ming','gun',1,1));
        region.troops+=2;
        const state=choose(dispatchStart(core),source,target);
        const piece=getQidahenDispatchSourcePieces(state.core,'ming',source).find(p=>p.troopKind===kind)!;
        const battle=choose(state,[piece.id]);
        expect(battle.core.pendingTargetAction).toMatchObject({committedTroops:1,sourceAvailableTroops:kind==='cavalry'?2:4,attackPressure:1});
        expect(battle.core.pendingTargetAction!.forceCommitments![0].selectedSpecialPieceIds).toEqual([piece.id]);
        if(kind!=='artillery') {
            const after=choose(fight(battle),'occupy');
            expect(after.core.pieces.filter(p=>p.regionId===target).map(p=>p.id)).toEqual([piece.id]);
            expect(after.core.pieces.filter(p=>p.regionId===source)).toHaveLength(3);
        }
    });
    it.each([1,2])('占领空区的 %i 支兵按实体移动，不能超出实际投入兵力',count=>{
        const battle=dispatch(battlefield(),source,target,count);
        expect(battle.core.pendingTargetAction).toMatchObject({committedTroops:count,attackPressure:count});
        const won=fight(battle);
        expect(won.core.postBattleSelection).toMatchObject({survivingTroops:count,targetRuntimeRegionId:target});
        expect(choose(won,'occupy').core.regions.find(r=>r.id===target)?.troops).toBe(count);
        expect(choose(won,'withdraw:'+source).core.regions.find(r=>r.id===source)?.troops).toBe(2);
    });
    it.each(['ming','neutral'] as const)('调度到 %s 的己方或友好区域只移动棋子，不触发进攻',controller=>{
        const core=battlefield();
        Object.assign(core.regions.find(r=>r.id===target)!,{controller,diplomacyMarkerFaction:'ming',diplomacyMarkerSide:controller==='ming'?'vassal':'friendly'});
        const next=dispatch(core);
        expect(next.core.pendingTargetAction).toBeNull();
        expect(next.core.regions.find(r=>r.id===target)).toMatchObject({troops:2,controller});
    });
    it('未突破不改变中立控制权，不能越过防守地继续移动',()=>{
        const core=battlefield();
        core.regions.find(r=>r.id===target)!.population=2;
        const next=fight(dispatch(core,source,target,1));
        expect(next.core.regions.find(r=>r.id===target)?.controller).toBe('neutral');
        expect(next.core.postBattleSelection).toBeNull();
    });
    it('步兵不能跟随骑兵走两步进攻，友方移动和进攻分别计算',()=>{
        const core=battlefield();
        const region=core.regions.find(r=>r.id===source)!;
        region.specialTroops.push(buildRegularTroopStack('ming','inf',1));region.troops++;
        const state=dispatchStart(core);
        const troops=getQidahenDispatchSourcePieces(state.core,'ming',source);
        const routes=(selected:string[])=>getQidahenDispatchDraftTargets(state.core,'ming',source,selected);
        const horse=troops.find(p=>p.troopKind==='cavalry')!;
        const foot=troops.find(p=>p.troopKind==='infantry')!;
        expect(routes([horse.id,foot.id]).every(t=>t.friendly||t.totalTravelCost<=1)).toBe(true);
        expect(routes([horse.id]).some(t=>t.regionId===target)).toBe(true);
        expect(routes([horse.id,horse.id])).toEqual([]);
    });
    it.each(['attacker','defender'] as const)('战后按选择从 %s 抽牌并只移除一人口',deck=>{
        const core=battlefield();
        Object.assign(core.regions.find(r=>r.id===target)!,{controller:'jin',population:2});
        const won=fight(dispatch(core));
        const choice=won.core.postBattleSelection!.choices.find(c=>c.mode==='occupy'&&c.plunderSource===deck&&c.plunderPopulation===1)!;
        const drawn = choose(won, choice.id);
        let after = drawn.core;
        if (deck === 'attacker') {
            const pair = won.core.factions.ming.drawPile.slice(0, 2).map(c => c.id);
            expect(ids(drawn)).toEqual(pair);
            expect(respond(drawn, [won.core.handCards.find(c => c.faction === 'ming')!.id]).success).toBe(false);
            after = choose(drawn, [pair[1]]).core;
            expect(after.handCards.some(c => c.id === pair[1])).toBe(true);
            expect(after.factions.ming.discardPile.at(-1)?.id).toBe(pair[0]);
            expect(after.handLimitDiscardSelection).toBeNull();
        }
        const from=deck==='attacker'?'ming':'jin';
        expect(after.factions[from].drawPile.length).toBe(won.core.factions[from].drawPile.length-(deck==='attacker'?2:1));
        expect(after.factions.ming.handCount).toBe(won.core.factions.ming.handCount+1);
        expect(after.regions.find(r=>r.id===target)?.population).toBe(1);
    });
    it.each(['battle','cavalry'])('丁卯胡乱 %s 劫掠蒙古中立区可以抽独立牌堆',mode=>{
        const core=setRegionCavalry(clearRuntimeBattleFixture(createInitialCore(['0','1'],'dingmao-rebellion-1627',true)),source,'ming',2,4);
        core.actionWheelPosition='wheel-military-farm';
        const land='city-region-17';
        core.regions.find(r=>r.id===land)!.population=1;
        const battle=dispatch(core,source,land);
        const next=mode==='battle'?choose(fight(battle),'occupy-plunder-defender-1'):choose(battle,'cavalry-plunder-defender');
        expect(next.core.factions.mongol.drawPile.length).toBe(core.factions.mongol.drawPile.length-1);
        expect(next.core.factions.mongol.handCount).toBe(0);
        expect(next.core.handCards.find(c=>c.id===core.factions.mongol.drawPile[0].id)?.faction).toBe('ming');
        expect(next.core.regions.find(r=>r.id===land)?.population).toBe(0);
    });
    it.each([false,true])('朝鲜不能劫掠，阿敏在场=%s 时核对攻陷奖励',amin=>{
        const core=battlefield();
        const origin='city-region-11';
        setRegionCavalry(core,origin,'jin',2,3);
        core.currentPlayer=core.factions.jin.playerId;
        core.factions.jin.characters=core.factions.jin.characters.map(c=>({...c,inPlay:amin&&c.id==='jin-amin'}));
        const land='xian-xing';
        Object.assign(core.regions.find(r=>r.id===land)!,{controller:'ming',population:1});
        const ready=choose(dispatchStart(core),origin,land);
        const battle=choose(ready,getQidahenDispatchSourcePieces(ready.core,'jin',origin).slice(0,1).map(p=>p.id));
        const won=fight(battle);
        expect(won.core.postBattleSelection!.choices.every(c=>!c.plunderPopulation)).toBe(true);
        expect(choose(won,'occupy').core.koreaDeckCount).toBe(core.koreaDeckCount-(amin?2:1));
    });
});
