import { syncQidahenCorePieceCollections } from '../domain/coreDerivedState';
import { buildRegularTroopStack } from '../domain/troopStacks';
import { placementSupply } from '../domain/troopSupply';
import { chooseReplacements } from './helpers/recruitSupply';
import { start,move,choose,frame,ids,respond } from './helpers/turnPipeline';
import { battlefield,dispatchStart,dispatch,fight,source,target } from './helpers/dispatchPipeline';
import { getQidahenTurnResolutionFrame } from '../domain/turnResolutionOpportunities';
import { mingTurn } from './helpers/paymentSelectionHarness';
import { describe, expect, it } from 'vitest';
import { getQidahenDriveTigerConsentSelectionForCore, QidahenDomain } from '../domain';

import { resolveQidahenInternalDispatchInteractionChoice, resolveQidahenWheelDispatchInteractionChoice } from '../domain/actionWindowDispatch';
import { resolveQidahenMaShiTradeInteractionChoice, resolveQidahenDriveTigerConsentInteractionChoice, resolveQidahenKhanEdictInteractionChoice, resolveQidahenRecruitInteractionChoice } from '../domain/actionWindowChoices';

import { syncQidahenCurrentCoreSelections } from '../domain/coreDerivedState';
import { QIDAHEN_COMMANDS } from '../domain/commands';
import { getQidahenCurrentWheelDispatchSelectionForCore } from '../domain/dispatchSelectionBuilders';

import { getActionChoicesForFaction } from '../domain/factionActionWindow';
import { resolveQidahenPostBattleInteractionChoice } from '../domain/pendingBattleFlow';
import { syncQidahenRuntimeInteractionState } from '../domain/runtimeInteractions';
import type { QidahenCore, QidahenDriveTigerConsentSelection, QidahenInternalDispatchSelection } from '../domain/types';
import type { MatchState } from '../../../engine/types';
import { createInitialSystemState } from '../../../engine/pipeline';
import { getPromptOptions } from '../../../engine/testing/interactionTestFacade';

import { engineConfig } from '../game';
import { random, apply, getDriveTigerConsentSelection, getRecruitSelection, getMaShiTradeSelection, getKhanEdictSelection, getDiplomacySelection, getInternalDispatchSelection, getWheelDispatchSelection, applyPipeline, getPromptSummary, getPromptData, getPromptSourceId, respondToPrompt, expectNoPrompt, factionHandCards, clearRuntimeBattleFixture, setRegionCavalry } from './helpers/paymentSelectionHarness';

function finishWheel(core: QidahenCore) {
    chooseReplacements(() => core, id => { core = resolveQidahenRecruitInteractionChoice(core,id as `return:${string}`,100); });
    let next=choose(move(start(core)), 'finish-slot');
    if(frame(next)?.step==='finish-hand') next=choose(next,'skip-hand');
    return next;
}

describe('七大恨运行时交互合同', () => {
it('轮盘和势力行动都完成后会推进到下一位势力玩家', () => {
        const recruiting = apply(mingTurn(random), {
            type: QIDAHEN_COMMANDS.EXECUTE_ACTION,
            playerId: '0',
            payload: { actionId: 'recruit' },
        });
        const recruited = apply(recruiting, {
            type: QIDAHEN_COMMANDS.RESOLVE_RECRUIT_CHOICE,
            playerId: '0',
            payload: { choiceId: 'level-2-troops' },
        });

        expect(recruited.currentPlayer).toBe('0');
        expect(recruited.factionActionUsed).toBe(true);
        expect(recruited.wheelActionUsed).toBe(false);

        const next = finishWheel(recruited).core;

        expect(next.currentPlayer).toBe('1');
        expect(next.roundNumber).toBe(2);
        expect(next.turnPhase).toBe('action-window');
        expect(next.selectedRegionId).toBe('city-region-14');
        expect(next.factionActionUsed).toBe(false);
        expect(next.wheelActionUsed).toBe(false);
        expect(next.actionChoices.map((action) => action.label)).toEqual([
            '突袭作战',
            '马市贸易',
            '大汗令箭',
        ]);
        expect(next.turnLabel).toContain('蒙古');
    });

it('进入势力行动窗口时会要求玩家选择超限弃牌', () => {
        const core = mingTurn(random);
        const mongolCards = factionHandCards(core, 'mongol');
        const extraMongolCards = Array.from({ length: 6 }, (_, index) => ({
            ...mongolCards[index % mongolCards.length],
            id: `mongol-over-limit-${index + 1}`,
            label: `蒙古超限手牌 ${index + 1}`,
            status: 'payable' as const,
        }));
        const overloadedCore: QidahenCore = {
            ...core,
            factions: {
                ...core.factions,
                mongol: {
                    ...core.factions.mongol,
                    handCount: 12,
                    discardPileCount: 1,
                },
            },
            handCards: [...core.handCards, ...extraMongolCards],
        };

        expect(factionHandCards(overloadedCore, 'mongol')).toHaveLength(12);

        const recruiting = apply(overloadedCore, {
            type: QIDAHEN_COMMANDS.EXECUTE_ACTION,
            playerId: '0',
            payload: { actionId: 'recruit' },
        });
        const recruited = apply(recruiting, {
            type: QIDAHEN_COMMANDS.RESOLVE_RECRUIT_CHOICE,
            playerId: '0',
            payload: { choiceId: 'level-2-troops' },
        });
        const next = finishWheel(recruited).core;

        expect(next.currentPlayer).toBe('1');
        expect(next.turnPhase).toBe('hand-limit-discard');
        expect(next.selectedRegionId).toBe('city-region-14');
        expect(next.handLimitDiscardSelection).toMatchObject({
            factionId: 'mongol',
            handLimit: 10,
            handCount: 12,
            requiredDiscardCount: 2,
            selectedCardIds: [],
        });
        expect(factionHandCards(next, 'mongol')).toHaveLength(12);
        expect(next.actionLog.map((log) => log.text).join(' | ')).toContain('手牌超过上限 10，需要选择弃掉 2 张牌');

        const [firstCard, secondCard] = next.handLimitDiscardSelection?.candidateCardIds ?? [];
        expect(firstCard).toBeTruthy();
        expect(secondCard).toBeTruthy();
        const selectedOne = apply(next, {
            type: QIDAHEN_COMMANDS.SELECT_HAND_LIMIT_DISCARD_CARD,
            playerId: '1',
            payload: { cardId: firstCard },
        });
        expect(selectedOne.handLimitDiscardSelection?.selectedCardIds).toEqual([firstCard]);
        const selectedTwo = apply(selectedOne, {
            type: QIDAHEN_COMMANDS.SELECT_HAND_LIMIT_DISCARD_CARD,
            playerId: '1',
            payload: { cardId: secondCard },
        });
        expect(selectedTwo.handLimitDiscardSelection?.selectedCardIds).toEqual([firstCard, secondCard]);
        const resolved = apply(selectedTwo, {
            type: QIDAHEN_COMMANDS.RESOLVE_HAND_LIMIT_DISCARD,
            playerId: '1',
            payload: {},
        });

        expect(resolved.turnPhase).toBe('action-window');
        expect(resolved.selectedRegionId).toBe('city-region-14');
        expect(resolved.handLimitDiscardSelection).toBeNull();
        expect(resolved.factions.mongol.handCount).toBe(10);
        expect(resolved.factions.mongol.discardPileCount).toBe(2);
        expect(factionHandCards(resolved, 'mongol')).toHaveLength(10);
        expect(factionHandCards(resolved, 'mongol').some((card) => card.id === firstCard || card.id === secondCard)).toBe(false);
        expect(resolved.actionLog.map((log) => log.text).join(' | ')).toContain('已按手牌上限弃掉 2 张牌');
    });

it('超限弃牌现在会正式挂到交互提示，并通过提示响应收口', () => {
        const core = mingTurn(random);
        const mongolCards = factionHandCards(core, 'mongol');
        const extraMongolCards = Array.from({ length: 6 }, (_, index) => ({
            ...mongolCards[index % mongolCards.length],
            id: `mongol-over-limit-runtime-${index + 1}`,
            label: `蒙古超限运行时手牌 ${index + 1}`,
            status: 'payable' as const,
        }));
        const overloadedCore: QidahenCore = {
            ...core,
            factions: {
                ...core.factions,
                mongol: {
                    ...core.factions.mongol,
                    handCount: 12,
                    discardPileCount: 1,
                },
            },
            handCards: [...core.handCards, ...extraMongolCards],
        };
        let state: MatchState<QidahenCore> = {
            core: overloadedCore,
            sys: createInitialSystemState(['0', '1', '2'], engineConfig.systems as any),
        };

        state = applyPipeline(state, {
            type: QIDAHEN_COMMANDS.EXECUTE_ACTION,
            playerId: '0',
            payload: { actionId: 'recruit' },
        }).state;
        const recruitInteraction = getPromptSummary(state);
        expect(recruitInteraction.kind).toBe('simple-choice');
        expect(recruitInteraction.sourceId).toBe('qidahen:recruit');
        state = respondToPrompt(state, '0', { optionId: 'level-2-troops' });
        state = finishWheel(state.core);

        const interaction = getPromptSummary(state);
        expect(interaction.kind).toBe('simple-choice');
        expect(interaction.sourceId).toBe('qidahen:hand-limit-discard');
        const optionIds = getPromptOptions(state).slice(0, 2).map((option) => option.id);
        expect(optionIds).toHaveLength(2);

        state = respondToPrompt(state, '1', { optionIds });

        expectNoPrompt(state);
        expect(state.core.handLimitDiscardSelection).toBeNull();
        expect(state.core.factions.mongol.handCount).toBe(10);
        expect(factionHandCards(state.core, 'mongol').some((card) => optionIds.includes(card.id))).toBe(false);
    });

it('征召军队选择现在会正式挂到交互提示，并通过提示响应收口', () => {
        let state: MatchState<QidahenCore> = {
            core: mingTurn(random),
            sys: createInitialSystemState(['0', '1', '2'], engineConfig.systems as any),
        };

        state = applyPipeline(state, {
            type: QIDAHEN_COMMANDS.SELECT_REGION,
            playerId: '0',
            payload: { regionId: 'song-jin' },
        }).state;
        state = applyPipeline(state, {
            type: QIDAHEN_COMMANDS.EXECUTE_ACTION,
            playerId: '0',
            payload: { actionId: 'recruit' },
        }).state;

        const interaction = getPromptSummary(state);
        expect(interaction.kind).toBe('simple-choice');
        expect(interaction.sourceId).toBe('qidahen:recruit');
        expect(getPromptOptions(state).map((option) => option.id)).toEqual([
            'level-2-troops',
            'level-4-chuanbing',
        ]);
        expect(getRecruitSelection(state.core)).toMatchObject({
            targetRegionId: 'song-jin',
        });

        state = respondToPrompt(state, '0', { optionId: 'level-2-troops' });
        chooseReplacements(()=>state.core, id=>{ state=respondToPrompt(state,'0',{optionId:id}); });

        expect(frame(state)?.step).toBe('menu');
        expect(state.core.recruitSelection).toBeNull();
        expect(state.core.selectedRegionId).toBe('song-jin');
        expect(state.core.turnPhase).toBe('action-window');
        expect(state.core.regions.find((region) => region.id === 'song-jin')).toMatchObject({
            troops: 6,
            specialTroops: expect.arrayContaining([
                expect.objectContaining({
                    id: 'ming-recruit-regular-infantry-lv2',
                    label: '大明步兵',
                    faction: 'ming',
                    troopKind: 'infantry',
                    count: 6,
                    level: 2,
                }),
            ]),
        });
        expect(state.core.pieces.filter((piece) => piece.regionId === 'song-jin' && piece.location === 'field')).toHaveLength(6);
    });

it('征召军队选择挂到 sys.interaction 后，仍可继续点地图切换建军目标区', () => {
        const core = mingTurn(random);
        core.selectedRegionId = 'song-jin';
        core.regions = core.regions.map((region) => {
            if (region.isLogicalRegion) {
                return region;
            }
            if (region.id === 'song-jin') {
                return {
                    ...region,
                    controller: 'ming',
                    controlLabel: '大明',
                    troops: 2,
                    population: 0,
                    specialTroops: [],
                    cityState: null,
                    siegeState: null,
                    diplomacyMarkerFaction: null,
                    diplomacyMarkerSide: null,
                };
            }
            if (region.id === 'city-region-24') {
                return {
                    ...region,
                    controller: 'ming',
                    controlLabel: '大明',
                    troops: 3,
                    population: 1,
                    specialTroops: [],
                    cityState: null,
                    siegeState: null,
                    diplomacyMarkerFaction: null,
                    diplomacyMarkerSide: null,
                };
            }
            return region;
        });

        let state: MatchState<QidahenCore> = {
            core,
            sys: createInitialSystemState(['0', '1', '2'], engineConfig.systems as any),
        };

        state = applyPipeline(state, {
            type: QIDAHEN_COMMANDS.SELECT_REGION,
            playerId: '0',
            payload: { regionId: 'song-jin' },
        }).state;
        state = applyPipeline(state, {
            type: QIDAHEN_COMMANDS.EXECUTE_ACTION,
            playerId: '0',
            payload: { actionId: 'recruit' },
        }).state;

        state = applyPipeline(state, {
            type: QIDAHEN_COMMANDS.SELECT_REGION,
            playerId: '0',
            payload: { regionId: 'ning-yuan' },
        }).state;

        expect(getPromptSourceId(state)).toBe('qidahen:recruit');
        expect(state.core.selectedRegionId).toBe('song-jin');
        expect(state.core.explicitRegionId).toBe('ning-yuan');
        expect(getRecruitSelection(state.core)).toMatchObject({
            targetRegionId: 'city-region-24',
            targetRegionName: '宁远',
        });
    });

it('征召军队 resolver 现在可以直接吃 interaction 快照，而不是硬依赖 core.recruitSelection 留在宿主上', () => {
        let state: MatchState<QidahenCore> = {
            core: mingTurn(random),
            sys: createInitialSystemState(['0', '1', '2'], engineConfig.systems as any),
        };

        state = applyPipeline(state, {
            type: QIDAHEN_COMMANDS.SELECT_REGION,
            playerId: '0',
            payload: { regionId: 'song-jin' },
        }).state;
        state = applyPipeline(state, {
            type: QIDAHEN_COMMANDS.EXECUTE_ACTION,
            playerId: '0',
            payload: { actionId: 'recruit' },
        }).state;

        const interactionData = getPromptData(state) as {
            sourceId?: string;
            qidahenRecruitSelection?: QidahenCore['recruitSelection'];
        } | undefined;
        expect(interactionData?.sourceId).toBe('qidahen:recruit');
        expect(interactionData?.qidahenRecruitSelection).toMatchObject({
            targetRegionId: 'song-jin',
        });

        let resolved = resolveQidahenRecruitInteractionChoice(
            {
                ...state.core,
                recruitSelection: null,
            },
            'level-2-troops',
            100,
            interactionData?.qidahenRecruitSelection ?? null,
        );

        chooseReplacements(()=>resolved, id=>{resolved=resolveQidahenRecruitInteractionChoice(resolved,id as `return:${string}`,101);});
        expect(resolved.turnPhase).toBe('action-window');
        expect(resolved.selectedRegionId).toBe('song-jin');
        expect(resolved.explicitRegionId).toBeNull();
        expect(resolved.regionFocusState).toMatchObject({
            defaultFocusRegionId: 'song-jin',
            lockedSourceRegionId: null,
            currentTargetRegionId: null,
            displayAnchorRegionId: 'song-jin',
        });
        expect(resolved.regions.find((region) => region.id === 'song-jin')).toMatchObject({
            troops: 6,
            specialTroops: expect.arrayContaining([
                expect.objectContaining({
                    id: 'ming-recruit-regular-infantry-lv2',
                    label: '大明步兵',
                    faction: 'ming',
                    troopKind: 'infantry',
                    count: 6,
                    level: 2,
                }),
            ]),
        });
    });

it('征召军队 runtime interaction 在 core.recruitSelection 为空时，仍会按当前等待态重建', () => {
        let state: MatchState<QidahenCore> = {
            core: mingTurn(random),
            sys: createInitialSystemState(['0', '1', '2'], engineConfig.systems as any),
        };

        state = applyPipeline(state, {
            type: QIDAHEN_COMMANDS.SELECT_REGION,
            playerId: '0',
            payload: { regionId: 'song-jin' },
        }).state;
        state = applyPipeline(state, {
            type: QIDAHEN_COMMANDS.EXECUTE_ACTION,
            playerId: '0',
            payload: { actionId: 'recruit' },
        }).state;

        const rebuilt = syncQidahenRuntimeInteractionState({
            ...state,
            core: {
                ...state.core,
                recruitSelection: null,
            },
        });
        const interactionData = getPromptData(rebuilt) as {
            sourceId?: string;
            qidahenRecruitSelection?: QidahenCore['recruitSelection'];
        } | undefined;

        expect(interactionData?.sourceId).toBe('qidahen:recruit');
        expect(interactionData?.qidahenRecruitSelection?.targetRegionId).toBe('song-jin');
        expect(interactionData?.qidahenRecruitSelection?.choices.map((choice) => choice.id)).toEqual([
            'level-2-troops',
            'level-4-chuanbing',
        ]);
    });

it('征召军队 legacy host 字段单独残留时，不会再被当成正式等待态重开 interaction', () => {
        let state: MatchState<QidahenCore> = {
            core: mingTurn(random),
            sys: createInitialSystemState(['0', '1', '2'], engineConfig.systems as any),
        };

        state = applyPipeline(state, {
            type: QIDAHEN_COMMANDS.SELECT_REGION,
            playerId: '0',
            payload: { regionId: 'song-jin' },
        }).state;
        state = applyPipeline(state, {
            type: QIDAHEN_COMMANDS.EXECUTE_ACTION,
            playerId: '0',
            payload: { actionId: 'recruit' },
        }).state;

        const legacySelection = getRecruitSelection(state.core);
        expect(legacySelection?.targetRegionId).toBe('song-jin');

        const rebuilt = syncQidahenRuntimeInteractionState({
            core: {
                ...state.core,
                turnPhase: 'action-window',
                selectedActionId: 'recruit',
                recruitSelection: legacySelection,
            },
            sys: createInitialSystemState(['0', '1', '2'], engineConfig.systems as any),
        });

        expect(getRecruitSelection(rebuilt.core)).toBeNull();
        expect(getPromptSummary(rebuilt).id).toBeUndefined();
    });


    it.each(['source','target','pieces','battle','occupation'] as const)('在 %s 保存再恢复，只保留当前命令的交互对象', step=>{
        const restore = (input: MatchState<QidahenCore>) => JSON.parse(JSON.stringify(input)) as typeof input;
        let state = dispatchStart(battlefield());
        expect(frame(state)?.step).toBe('dispatch-source');
        if(step==='source') state=restore(state);
        state=choose(state,source);
        if(step==='target') state=restore(state);
        expect(frame(state)).toMatchObject({step:'dispatch-target',sourceRegionId:source});
        expect(getPromptSourceId(state)).toBe('qidahen:turn-resolution-choice');
        expect(state.core.wheelDispatchProgress).toBeNull();
        state=choose(state,target);
        if(step==='pieces') state=restore(state);
        expect(frame(state)).toMatchObject({step:'dispatch-troops',targetRegionId:target});
        const pieces=state.core.pieces.filter(p=>p.regionId===source).map(p=>p.id);
        expect(pieces).toHaveLength(2);
        state=choose(state,pieces);
        if(step==='battle') state=restore(state);
        expect(state.core.pendingTargetAction).toMatchObject({sourceRegionId:source,targetRuntimeRegionId:target,committedTroops:2});
        expect(getPromptSourceId(state)).toBe('qidahen:pending-target');
        state=fight(state);
        if(step==='occupation') state=restore(state);
        expect(getPromptSourceId(state)).toBe('qidahen:post-battle');
        expect(state.core.postBattleSelection).toMatchObject({targetRuntimeRegionId:target,committedTroops:2});
        const occupy=state.core.postBattleSelection!.choices.find(c=>c.mode==='occupy'&&!c.plunderPopulation)!;
        const next=choose(state,occupy.id);
        expect(next.core.postBattleSelection).toBeNull();
        expect(next.core.regions.find(r=>r.id===target)?.controller).toBe('ming');
        expect(next.core.pieces.filter(p=>p.regionId===target).map(p=>p.id).sort()).toEqual(pieces.sort());
        expect(frame(next)?.step).toBe('menu');
    });
    it.each(['source','target','pieces','battle','occupation'] as const)('%s 拒绝越权、过期和不属于当前步骤的回复',step=>{
        let state=dispatchStart(battlefield());
        if(step!=='source') state=choose(state,source);
        if(step==='pieces') state=choose(state,target);
        if(step==='battle'||step==='occupation') state=dispatch();
        if(step==='occupation') state=fight(state);
        const before=JSON.stringify(state.core);
        expect(respond(state,ids(state)[0],'2').success).toBe(false);
        expect(respond(state,'not-a-current-option').success).toBe(false);
        expect(JSON.stringify(state.core)).toBe(before);
    });
    it.each(['target','pieces'])('从 %s 返回上一步清空对应目标，不会二次扣费',step=>{
        let state=choose(dispatchStart(battlefield()),source);
        if(step==='pieces')state=choose(state,target);
        const next=choose(state,'back');
        expect(frame(next)?.step).toBe(step==='pieces'?'dispatch-target':'dispatch-source');
        expect(frame(next)?.targetRegionId).toBeUndefined();
        expect(next.core.factions.ming.discardPileCount).toBe(1);
        expect(next.core.pendingTargetAction).toBeNull();
    });
    it('守方先声明，攻方才可以掷骰，过期待结算快照不能替代当前席位',()=>{
        const battle=dispatch(battlefield(1));
        expect(getPromptSummary(battle).playerId).toBe('2');
        expect(respond(battle,'fight','0').success).toBe(false);
        const declared=choose(battle,'defender-fight');
        expect(getPromptSummary(declared).playerId).toBe('0');
        expect(respond(declared,'defender-fight','2').success).toBe(false);
        expect(declared.core.pendingTargetAction?.battleStep).toBe('tactics');
        expect(fight(declared).core.postBattleSelection).not.toBeNull();
    });

it('马市贸易选择现在会正式挂到交互提示，并通过提示响应收口', () => {
        let state: MatchState<QidahenCore> = {
            core: {
                ...QidahenDomain.setup(['0', '1', '2'], random, { scenario: 'post-sarhu-1619' }),
                currentPlayer: '1',
                selectedRegionId: 'song-jin',
                selectedActionId: 'ma-shi-trade',
                actionChoices: getActionChoicesForFaction('mongol'),
            },
            sys: createInitialSystemState(['0', '1', '2'], engineConfig.systems as any),
        };

        const rear = state.core.regions.find(r => !r.isLogicalRegion && r.controller === 'ming' && r.id !== 'song-jin' && r.troops > 0)!;
        const supply = placementSupply(state.core, 'ming', false, 0);
        const extra = supply.capacity - supply.candidates.length;
        if (extra) {
            rear.specialTroops.push(buildRegularTroopStack('ming', 'trade-supply', extra, 2));
            rear.troops += extra;
            state.core = syncQidahenCorePieceCollections(state.core);
        }
        state = applyPipeline(state, {
            type: QIDAHEN_COMMANDS.EXECUTE_ACTION,
            playerId: '1',
            payload: { actionId: 'ma-shi-trade' },
        }).state;

        expect(getPromptSourceId(state)).toBe('qidahen:ma-shi-trade');
        expect(getPromptOptions(state).map((option) => option.id)).toEqual(['1', '2', '3']);

        const before = state.core.factions.mongol.handCount;
        const initial = state.core.regions.find(r => r.id === 'song-jin')?.troops ?? 0;
        const required = placementSupply(state.core, 'ming', false, 3).required;
        expect(required).toBe(3);
        const ming = state.core.factions.ming.playerId;
        expect(ming).not.toBe('1');
        state = respondToPrompt(state, ming, { optionId: '3' });
        for (let i = 0; i < required; i++) {
            expect(state.core.factions.mongol.handCount).toBe(before);
            const optionId = getPromptOptions(state).find(o => state.core.pieces.some(p => 'return:' + p.id === o.id && p.regionId !== 'song-jin'))!.id;
            expect(optionId).toMatch(/^return:/);
            state = respondToPrompt(state, ming, { optionId });
            expect(getPromptOptions(state).some(o => o.id === optionId)).toBe(false);
        }

        expect(frame(state)?.step).toBe('menu');
        expect(state.core.maShiTradeSelection).toBeNull();
        expect(state.core.turnPhase).toBe('action-window');
        expect(state.core.regions.find((region) => region.id === 'song-jin')).toMatchObject({ troops: initial + 3 });
        expect(state.core.factions.mongol.handCount).toBe(before + 6);
    });

it('马市贸易 resolver 现在可以直接吃 interaction 快照，而不是硬依赖 core.maShiTradeSelection 留在宿主上', () => {
        let state: MatchState<QidahenCore> = {
            core: {
                ...QidahenDomain.setup(['0', '1', '2'], random),
                currentPlayer: '1',
                selectedRegionId: 'song-jin',
                selectedActionId: 'ma-shi-trade',
                actionChoices: getActionChoicesForFaction('mongol'),
            },
            sys: createInitialSystemState(['0', '1', '2'], engineConfig.systems as any),
        };

        state = applyPipeline(state, {
            type: QIDAHEN_COMMANDS.EXECUTE_ACTION,
            playerId: '1',
            payload: { actionId: 'ma-shi-trade' },
        }).state;

        const interactionData = getPromptData(state) as {
            sourceId?: string;
            qidahenMaShiTradeSelection?: QidahenCore['maShiTradeSelection'];
        } | undefined;
        expect(interactionData?.sourceId).toBe('qidahen:ma-shi-trade');

        const resolved = resolveQidahenMaShiTradeInteractionChoice(
            {
                ...state.core,
                maShiTradeSelection: null,
            },
            3,
            100,
            interactionData?.qidahenMaShiTradeSelection ?? null,
        );

        expect(resolved.maShiTradeSelection).toBeNull();
        expect(resolved.selectedRegionId).toBe('song-jin');
        expect(resolved.explicitRegionId).toBeNull();
        expect(resolved.regionFocusState).toMatchObject({
            defaultFocusRegionId: 'song-jin',
            lockedSourceRegionId: null,
            currentTargetRegionId: null,
            displayAnchorRegionId: 'song-jin',
        });
        expect(resolved.regions.find((region) => region.id === 'song-jin')).toMatchObject({ troops: 3 });
        expect(resolved.factions.mongol.handCount).toBe(11);
    });

it('马市贸易 runtime interaction 在 core.maShiTradeSelection 为空时，仍会按当前等待态重建', () => {
        let state: MatchState<QidahenCore> = {
            core: {
                ...QidahenDomain.setup(['0', '1', '2'], random),
                currentPlayer: '1',
                selectedRegionId: 'song-jin',
                selectedActionId: 'ma-shi-trade',
                actionChoices: getActionChoicesForFaction('mongol'),
            },
            sys: createInitialSystemState(['0', '1', '2'], engineConfig.systems as any),
        };

        state = applyPipeline(state, {
            type: QIDAHEN_COMMANDS.EXECUTE_ACTION,
            playerId: '1',
            payload: { actionId: 'ma-shi-trade' },
        }).state;

        const rebuilt = syncQidahenRuntimeInteractionState({
            ...state,
            core: {
                ...state.core,
                maShiTradeSelection: null,
            },
        });
        const interactionData = getPromptData(rebuilt) as {
            sourceId?: string;
            qidahenMaShiTradeSelection?: QidahenCore['maShiTradeSelection'];
        } | undefined;

        expect(interactionData?.sourceId).toBe('qidahen:ma-shi-trade');
        expect(interactionData?.qidahenMaShiTradeSelection?.targetRegionId).toBe('song-jin');
        expect(interactionData?.qidahenMaShiTradeSelection?.choices.map((choice) => choice.troopCount)).toEqual([1, 2, 3]);
    });

it('马市贸易 legacy host 字段单独残留时，不会再被当成正式等待态重开 interaction', () => {
        let state: MatchState<QidahenCore> = {
            core: {
                ...QidahenDomain.setup(['0', '1', '2'], random),
                currentPlayer: '1',
                selectedRegionId: 'song-jin',
                selectedActionId: 'ma-shi-trade',
                actionChoices: getActionChoicesForFaction('mongol'),
            },
            sys: createInitialSystemState(['0', '1', '2'], engineConfig.systems as any),
        };

        state = applyPipeline(state, {
            type: QIDAHEN_COMMANDS.EXECUTE_ACTION,
            playerId: '1',
            payload: { actionId: 'ma-shi-trade' },
        }).state;

        const legacySelection = getMaShiTradeSelection(state.core);
        expect(legacySelection?.targetRegionId).toBe('song-jin');

        const rebuilt = syncQidahenRuntimeInteractionState({
            core: {
                ...state.core,
                turnPhase: 'action-window',
                selectedActionId: 'recruit',
                maShiTradeSelection: legacySelection,
            },
            sys: createInitialSystemState(['0', '1', '2'], engineConfig.systems as any),
        });

        expect(getMaShiTradeSelection(rebuilt.core)).toBeNull();
        expect(getPromptSummary(rebuilt).id).toBeUndefined();
    });

it('大汗令箭选择现在会正式挂到交互提示，并通过提示响应进入外交雇佣链', () => {
        const core = QidahenDomain.setup(['0', '1', '2'], random);
        core.currentPlayer = '1';
        core.selectedRegionId = 'city-region-25';
        core.actionChoices = getActionChoicesForFaction('mongol');
        core.selectedActionId = 'khan-edict';
        core.payment = {
            required: 1,
            selected: 0,
            prompt: '需弃 1 / 已选 0',
        };
        core.regions = core.regions.map((region) => {
            if (region.isLogicalRegion) {
                return region;
            }
            if (region.id === 'city-region-25') {
                return { ...region, controller: 'mongol', controlLabel: '蒙古', troops: 2 };
            }
            if (region.id === 'city-region-24') {
                return { ...region, controller: 'ming', controlLabel: '大明', troops: 1 };
            }
            return region;
        });
        let state: MatchState<QidahenCore> = {
            core,
            sys: createInitialSystemState(['0', '1', '2'], engineConfig.systems as any),
        };

        state = applyPipeline(state, {
            type: QIDAHEN_COMMANDS.EXECUTE_ACTION,
            playerId: '1',
            payload: { actionId: 'khan-edict' },
        }).state;

        expect(getPromptSourceId(state)).toBe('qidahen:khan-edict');

        state = respondToPrompt(state, '1', { optionId: 'hire-dispatch' });

        expect((getPromptData(state) as { sourceId?: string } | undefined)?.sourceId).toBe('qidahen:diplomacy');
        expect(state.core.khanEdictSelection).toBeNull();
        expect(state.core.diplomacyProgress).toBeNull();
        expect(getDiplomacySelection(state.core)?.source).toBe('khan-edict');
    });

it('大汗令箭 resolver 现在可以直接吃 interaction 快照，而不是硬依赖 core.khanEdictSelection 留在宿主上', () => {
        const core = QidahenDomain.setup(['0', '1', '2'], random);
        core.currentPlayer = '1';
        core.selectedRegionId = 'city-region-25';
        core.actionChoices = getActionChoicesForFaction('mongol');
        core.selectedActionId = 'khan-edict';
        core.payment = {
            required: 1,
            selected: 0,
            prompt: '需弃 1 / 已选 0',
        };
        core.regions = core.regions.map((region) => {
            if (region.isLogicalRegion) {
                return region;
            }
            if (region.id === 'city-region-25') {
                return { ...region, controller: 'mongol', controlLabel: '蒙古', troops: 2 };
            }
            if (region.id === 'city-region-24') {
                return { ...region, controller: 'ming', controlLabel: '大明', troops: 1 };
            }
            return region;
        });
        let state: MatchState<QidahenCore> = {
            core,
            sys: createInitialSystemState(['0', '1', '2'], engineConfig.systems as any),
        };

        state = applyPipeline(state, {
            type: QIDAHEN_COMMANDS.EXECUTE_ACTION,
            playerId: '1',
            payload: { actionId: 'khan-edict' },
        }).state;

        const interactionData = getPromptData(state) as {
            sourceId?: string;
            qidahenKhanEdictSelection?: QidahenCore['khanEdictSelection'];
        } | undefined;
        expect(interactionData?.sourceId).toBe('qidahen:khan-edict');

        const resolved = resolveQidahenKhanEdictInteractionChoice(
            {
                ...state.core,
                khanEdictSelection: null,
            },
            'hire-dispatch',
            100,
            interactionData?.qidahenKhanEdictSelection ?? null,
        );

        expect(resolved.khanEdictSelection).toBeNull();
        expect(resolved.diplomacyProgress).toBeNull();
        expect(getDiplomacySelection(resolved)?.source).toBe('khan-edict');
        expect(resolved.turnPhase).toBe('diplomacy-choice');
        expect(resolved.regionFocusState.lockedSourceRegionId).toBe('city-region-25');
        expect(resolved.regionFocusState.displayAnchorRegionId).toBe('city-region-25');
    });

it('大汗令箭进入外交雇佣后，current core selection 同步不会把可派生外交等待态重新写回 core.diplomacySelection', () => {
        const core = QidahenDomain.setup(['0', '1', '2'], random);
        core.currentPlayer = '1';
        core.selectedRegionId = 'city-region-25';
        core.actionChoices = getActionChoicesForFaction('mongol');
        core.selectedActionId = 'khan-edict';
        core.payment = {
            required: 1,
            selected: 0,
            prompt: '需弃 1 / 已选 0',
        };
        core.regions = core.regions.map((region) => {
            if (region.isLogicalRegion) {
                return region;
            }
            if (region.id === 'city-region-25') {
                return { ...region, controller: 'mongol', controlLabel: '蒙古', troops: 2 };
            }
            if (region.id === 'city-region-24') {
                return { ...region, controller: 'ming', controlLabel: '大明', troops: 1 };
            }
            return region;
        });
        let state: MatchState<QidahenCore> = {
            core,
            sys: createInitialSystemState(['0', '1', '2'], engineConfig.systems as any),
        };

        state = applyPipeline(state, {
            type: QIDAHEN_COMMANDS.EXECUTE_ACTION,
            playerId: '1',
            payload: { actionId: 'khan-edict' },
        }).state;
        state = respondToPrompt(state, '1', { optionId: 'hire-dispatch' });

        expect(state.core.turnPhase).toBe('diplomacy-choice');
        expect(state.core.diplomacyProgress).toBeNull();
        expect(getDiplomacySelection(state.core)).toMatchObject({
            source: 'khan-edict',
            sourceRegionId: 'city-region-25',
            sourceRegionName: '山海关',
        });

        const synced = syncQidahenCurrentCoreSelections(state.core);

        expect(synced.turnPhase).toBe('diplomacy-choice');
        expect(synced.diplomacyProgress).toBeNull();
        expect(getDiplomacySelection(synced)).toMatchObject({
            source: 'khan-edict',
            sourceRegionId: 'city-region-25',
            sourceRegionName: '山海关',
        });
    });

it('大汗令箭 runtime interaction 在 core.khanEdictSelection 为空时，仍会按当前等待态重建', () => {
        const core = QidahenDomain.setup(['0', '1', '2'], random);
        core.currentPlayer = '1';
        core.selectedRegionId = 'city-region-25';
        core.actionChoices = getActionChoicesForFaction('mongol');
        core.selectedActionId = 'khan-edict';
        core.payment = {
            required: 1,
            selected: 0,
            prompt: '需弃 1 / 已选 0',
        };
        core.regions = core.regions.map((region) => {
            if (region.isLogicalRegion) {
                return region;
            }
            if (region.id === 'city-region-25') {
                return { ...region, controller: 'mongol', controlLabel: '蒙古', troops: 2 };
            }
            if (region.id === 'city-region-24') {
                return { ...region, controller: 'ming', controlLabel: '大明', troops: 1 };
            }
            return region;
        });
        let state: MatchState<QidahenCore> = {
            core,
            sys: createInitialSystemState(['0', '1', '2'], engineConfig.systems as any),
        };

        state = applyPipeline(state, {
            type: QIDAHEN_COMMANDS.EXECUTE_ACTION,
            playerId: '1',
            payload: { actionId: 'khan-edict' },
        }).state;

        const rebuilt = syncQidahenRuntimeInteractionState({
            ...state,
            core: {
                ...state.core,
                khanEdictSelection: null,
            },
        });
        const interactionData = getPromptData(rebuilt) as {
            sourceId?: string;
            qidahenKhanEdictSelection?: QidahenCore['khanEdictSelection'];
        } | undefined;

        expect(interactionData?.sourceId).toBe('qidahen:khan-edict');
        expect(interactionData?.qidahenKhanEdictSelection?.sourceRegionId).toBe('city-region-25');
        expect(interactionData?.qidahenKhanEdictSelection?.choices.map((choice) => choice.id)).toEqual(['recruit-train', 'hire-dispatch']);
    });

it('大汗令箭 legacy host 字段单独残留时，不会再被当成正式等待态重开 interaction', () => {
        const core = QidahenDomain.setup(['0', '1', '2'], random);
        core.currentPlayer = '1';
        core.selectedRegionId = 'city-region-25';
        core.actionChoices = getActionChoicesForFaction('mongol');
        core.selectedActionId = 'khan-edict';
        core.payment = {
            required: 1,
            selected: 0,
            prompt: '需弃 1 / 已选 0',
        };
        core.regions = core.regions.map((region) => {
            if (region.isLogicalRegion) {
                return region;
            }
            if (region.id === 'city-region-25') {
                return { ...region, controller: 'mongol', controlLabel: '蒙古', troops: 2 };
            }
            if (region.id === 'city-region-24') {
                return { ...region, controller: 'ming', controlLabel: '大明', troops: 1 };
            }
            return region;
        });
        let state: MatchState<QidahenCore> = {
            core,
            sys: createInitialSystemState(['0', '1', '2'], engineConfig.systems as any),
        };

        state = applyPipeline(state, {
            type: QIDAHEN_COMMANDS.EXECUTE_ACTION,
            playerId: '1',
            payload: { actionId: 'khan-edict' },
        }).state;

        const legacySelection = getKhanEdictSelection(state.core);
        expect(legacySelection?.sourceRegionId).toBe('city-region-25');

        const rebuilt = syncQidahenRuntimeInteractionState({
            core: {
                ...state.core,
                turnPhase: 'action-window',
                selectedActionId: 'recruit',
                khanEdictSelection: legacySelection,
            },
            sys: createInitialSystemState(['0', '1', '2'], engineConfig.systems as any),
        });

        expect(getKhanEdictSelection(rebuilt.core)).toBeNull();
        expect(getPromptSummary(rebuilt).id).toBeUndefined();
    });

it('驱虎吞狼同意选择现在会正式挂到交互提示，并通过提示响应进入指挥调度', () => {
        const core = setRegionCavalry(mingTurn(random), 'jinzhou', 'jin', 2, 2);
        core.selectedRegionId = 'jinzhou';
        let state: MatchState<QidahenCore> = {
            core,
            sys: createInitialSystemState(['0', '1', '2'], engineConfig.systems as any),
        };

        state = applyPipeline(state, {
            type: QIDAHEN_COMMANDS.EXECUTE_ACTION,
            playerId: '0',
            payload: { actionId: 'drive-tiger' },
        }).state;

        expect(getPromptSourceId(state)).toBe('qidahen:drive-tiger-consent');

        state = respondToPrompt(state, '2', { optionId: 'accept' });

        expect((getPromptData(state) as { sourceId?: string } | undefined)?.sourceId).toBe('qidahen:dispatch-targeting');
        expect(getQidahenDriveTigerConsentSelectionForCore(state.core)).toBeNull();
        expect(state.core.wheelDispatchProgress).toBeNull();
        expect(getWheelDispatchSelection(state.core)?.attackerFactionId).toBe('jin');
    });

it('驱虎吞狼同意等待现在可以只靠当前 core 重建，而不是硬依赖 core.wheelDispatchProgress 留在宿主上', () => {
        const core = setRegionCavalry(mingTurn(random), 'jinzhou', 'jin', 2, 2);
        core.selectedRegionId = 'jinzhou';
        let state: MatchState<QidahenCore> = {
            core,
            sys: createInitialSystemState(['0', '1', '2'], engineConfig.systems as any),
        };

        state = applyPipeline(state, {
            type: QIDAHEN_COMMANDS.EXECUTE_ACTION,
            playerId: '0',
            payload: { actionId: 'drive-tiger' },
        }).state;

        expect(state.core.turnPhase).toBe('drive-tiger-consent');
        expect(state.core.wheelDispatchProgress).toBeNull();
        expect(getWheelDispatchSelection(state.core)).toBeNull();
        expect(getQidahenDriveTigerConsentSelectionForCore(state.core)?.dispatchSelection).toMatchObject({
            attackerFactionId: 'jin',
            sourceRegionId: 'jinzhou',
            sourceActionId: 'drive-tiger',
        });
        expect(getQidahenDriveTigerConsentSelectionForCore(state.core)).toMatchObject({
            commanderFactionId: 'ming',
            targetFactionId: 'jin',
            targetFactionName: '后金',
        });

        const rebuilt = syncQidahenRuntimeInteractionState({
            core: state.core,
            sys: createInitialSystemState(['0', '1', '2'], engineConfig.systems as any),
        });
        const interactionData = getPromptData(rebuilt) as {
            sourceId?: string;
            qidahenDriveTigerConsentSelection?: QidahenDriveTigerConsentSelection;
        } | undefined;

        expect(interactionData?.sourceId).toBe('qidahen:drive-tiger-consent');
        expect(interactionData?.qidahenDriveTigerConsentSelection).toMatchObject({
            commanderFactionId: 'ming',
            targetFactionId: 'jin',
            targetFactionName: '后金',
            dispatchSelection: {
                attackerFactionId: 'jin',
                sourceRegionId: 'jinzhou',
                sourceActionId: 'drive-tiger',
            },
        });
    });

it('驱虎吞狼同意 resolver 现在可以直接吃 interaction 快照，而不是硬依赖 core.driveTigerConsentSelection 留在宿主上', () => {
        const core = setRegionCavalry(mingTurn(random), 'jinzhou', 'jin', 2, 2);
        core.selectedRegionId = 'jinzhou';
        let state: MatchState<QidahenCore> = {
            core,
            sys: createInitialSystemState(['0', '1', '2'], engineConfig.systems as any),
        };

        state = applyPipeline(state, {
            type: QIDAHEN_COMMANDS.EXECUTE_ACTION,
            playerId: '0',
            payload: { actionId: 'drive-tiger' },
        }).state;

        const interactionData = getPromptData(state) as {
            sourceId?: string;
            qidahenDriveTigerConsentSelection?: QidahenDriveTigerConsentSelection;
        } | undefined;
        expect(interactionData?.sourceId).toBe('qidahen:drive-tiger-consent');

        const resolved = resolveQidahenDriveTigerConsentInteractionChoice(
            state.core,
            'accept',
            100,
            interactionData?.qidahenDriveTigerConsentSelection ?? null,
        );

        expect(getQidahenDriveTigerConsentSelectionForCore(resolved)).toBeNull();
        expect(resolved.wheelDispatchProgress).toBeNull();
        expect(getWheelDispatchSelection(resolved)?.attackerFactionId).toBe('jin');
        expect(resolved.turnPhase).toBe('dispatch-targeting');
        expect(resolved.explicitRegionId).toBeNull();
        expect(resolved.regionFocusState).toMatchObject({
            defaultFocusRegionId: 'jinzhou',
            lockedSourceRegionId: 'jinzhou',
            currentTargetRegionId: null,
            displayAnchorRegionId: 'jinzhou',
        });
    });

it('驱虎吞狼同意后进入 dispatch-targeting 时，current core selection 同步不会把可派生调度态重新写回 core.wheelDispatchProgress', () => {
        const core = setRegionCavalry(mingTurn(random), 'jinzhou', 'jin', 2, 2);
        core.selectedRegionId = 'jinzhou';
        let state: MatchState<QidahenCore> = {
            core,
            sys: createInitialSystemState(['0', '1', '2'], engineConfig.systems as any),
        };

        state = applyPipeline(state, {
            type: QIDAHEN_COMMANDS.EXECUTE_ACTION,
            playerId: '0',
            payload: { actionId: 'drive-tiger' },
        }).state;

        const interactionData = getPromptData(state) as {
            qidahenDriveTigerConsentSelection?: QidahenDriveTigerConsentSelection;
        } | undefined;

        const targeting = resolveQidahenDriveTigerConsentInteractionChoice(
            state.core,
            'accept',
            100,
            interactionData?.qidahenDriveTigerConsentSelection ?? null,
        );

        expect(targeting.turnPhase).toBe('dispatch-targeting');
        expect(targeting.wheelDispatchProgress).toBeNull();
        expect(getWheelDispatchSelection(targeting)?.sourceActionId).toBe('drive-tiger');

        const synced = syncQidahenCurrentCoreSelections(targeting);

        expect(synced.turnPhase).toBe('dispatch-targeting');
        expect(synced.wheelDispatchProgress).toBeNull();
        expect(getWheelDispatchSelection(synced)?.sourceActionId).toBe('drive-tiger');
        expect(getWheelDispatchSelection(synced)?.sourceRegionId).toBe('jinzhou');
    });

it('驱虎吞狼同意后误点重建 dispatch-targeting 时，不会把可派生调度态写回 core.wheelDispatchProgress', () => {
        const core = mingTurn(random);
        core.selectedRegionId = 'city-region-14';
        core.regions = core.regions.map((region) => {
            if (region.isLogicalRegion) {
                return region;
            }
            if (region.id === 'city-region-14') {
                return {
                    ...region,
                    controller: 'jin',
                    controlLabel: '后金',
                    troops: 2,
                    population: 0,
                    specialTroops: [
                        {
                            id: 'jin-city-region-14-infantry-lv2',
                            label: '后金步兵',
                            faction: 'jin',
                            troopKind: 'infantry',
                            count: 2,
                            level: 2,
                        },
                    ],
                    diplomacyMarkerFaction: null,
                    diplomacyMarkerSide: null,
                    cityState: null,
                    siegeState: null,
                };
            }
            if (region.id === 'jinzhou') {
                return {
                    ...region,
                    controller: 'jin',
                    controlLabel: '后金',
                    troops: 2,
                    population: 0,
                    specialTroops: [
                        {
                            id: 'jin-jinzhou-cavalry-lv2',
                            label: '后金骑兵',
                            faction: 'jin',
                            troopKind: 'cavalry',
                            count: 2,
                            level: 2,
                        },
                    ],
                    diplomacyMarkerFaction: null,
                    diplomacyMarkerSide: null,
                    cityState: null,
                    siegeState: null,
                };
            }
            if (region.controller === 'jin') {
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

        const consenting = apply(core, {
            type: QIDAHEN_COMMANDS.EXECUTE_ACTION,
            playerId: '0',
            payload: { actionId: 'drive-tiger' },
        });
        const targeting = apply(consenting, {
            type: QIDAHEN_COMMANDS.RESOLVE_DRIVE_TIGER_CONSENT,
            playerId: '2',
            payload: { choiceId: 'accept' },
        });

        expect(targeting.turnPhase).toBe('dispatch-targeting');
        expect(targeting.wheelDispatchProgress).toBeNull();
        expect(getWheelDispatchSelection(targeting)).toMatchObject({
            sourceActionId: 'drive-tiger',
            sourceRegionId: 'jinzhou',
            sourceRegionName: '锦州',
        });

        const rebound = apply(targeting, {
            type: QIDAHEN_COMMANDS.SELECT_REGION,
            playerId: '0',
            payload: { regionId: 'city-region-14' },
        });

        expect(rebound.turnPhase).toBe('dispatch-targeting');
        expect(rebound.selectedRegionId).toBe('jinzhou');
        expect(rebound.explicitRegionId).toBe('city-region-14');
        expect(rebound.wheelDispatchProgress).toBeNull();
        expect(getWheelDispatchSelection(rebound)).toMatchObject({
            sourceActionId: 'drive-tiger',
            sourceRegionId: 'jinzhou',
            sourceRegionName: '锦州',
        });
    });

it('驱虎吞狼同意 runtime interaction 在 core 宿主清空后，仍会按当前 interaction data 重建', () => {
        const core = setRegionCavalry(mingTurn(random), 'jinzhou', 'jin', 2, 2);
        core.selectedRegionId = 'jinzhou';
        let state: MatchState<QidahenCore> = {
            core,
            sys: createInitialSystemState(['0', '1', '2'], engineConfig.systems as any),
        };

        state = applyPipeline(state, {
            type: QIDAHEN_COMMANDS.EXECUTE_ACTION,
            playerId: '0',
            payload: { actionId: 'drive-tiger' },
        }).state;

        const rebuilt = syncQidahenRuntimeInteractionState({
            ...state,
            core: {
                ...state.core,
                wheelDispatchProgress: null,
            },
        });

        const interactionData = getPromptData(rebuilt) as {
            sourceId?: string;
            qidahenDriveTigerConsentSelection?: QidahenDriveTigerConsentSelection;
        } | undefined;

        expect(interactionData?.sourceId).toBe('qidahen:drive-tiger-consent');
        expect(interactionData?.qidahenDriveTigerConsentSelection?.targetFactionId).toBe('jin');
        expect(interactionData?.qidahenDriveTigerConsentSelection?.dispatchSelection.sourceRegionId).toBe('jinzhou');
    });

it('驱虎吞狼同意 legacy host 字段单独残留时，不会再被当成正式等待态重开 interaction', () => {
        const core = setRegionCavalry(mingTurn(random), 'jinzhou', 'jin', 2, 2);
        core.selectedRegionId = 'jinzhou';
        let state: MatchState<QidahenCore> = {
            core,
            sys: createInitialSystemState(['0', '1', '2'], engineConfig.systems as any),
        };

        state = applyPipeline(state, {
            type: QIDAHEN_COMMANDS.EXECUTE_ACTION,
            playerId: '0',
            payload: { actionId: 'drive-tiger' },
        }).state;

        const legacySelection = getDriveTigerConsentSelection(state.core);
        expect(legacySelection?.targetFactionId).toBe('jin');

        const legacyCore: QidahenCore & {
            driveTigerConsentSelection?: QidahenDriveTigerConsentSelection | null;
        } = {
            ...state.core,
            turnPhase: 'action-window',
            selectedActionId: 'recruit',
            driveTigerConsentSelection: legacySelection,
            wheelDispatchProgress: null,
        };

        const rebuilt = syncQidahenRuntimeInteractionState({
            core: legacyCore,
            sys: createInitialSystemState(['0', '1', '2'], engineConfig.systems as any),
        });

        expect(getQidahenDriveTigerConsentSelectionForCore(rebuilt.core)).toBeNull();
        expect(getPromptSummary(rebuilt).id).toBeUndefined();
    });

it('新年各防线按顺序维护，选择放弃只破败当前防线',()=>{
        const core=mingTurn();
        core.actionWheelPosition='wheel-diplomacy-hire-2';
        const before=choose(move(start(core)),'finish-slot');
        expect(frame(before)?.step).toBe('maintenance');
        const after=choose(before,'abandon');
        expect(after.core.fortifications[0].ruined).toBe(true);
        expect(after.core.fortifications.slice(1)).toEqual(before.core.fortifications.slice(1));
        expect(frame(after)?.maintenanceIndex).toBe(1);
    });

it('新年防线维护在 action-window 空壳态下不会误重开 interaction', () => {
        const core = mingTurn(random);
        core.actionWheelPosition = 'wheel-midyear';
        core.factions = {
            ...core.factions,
            ming: {
                ...core.factions.ming,
                handCount: 6,
            },
        };
        let state: MatchState<QidahenCore> = {
            core,
            sys: createInitialSystemState(['0', '1', '2'], engineConfig.systems as any),
        };

        state = applyPipeline(state, {
            type: QIDAHEN_COMMANDS.EXECUTE_WHEEL_MOVE,
            playerId: '0',
            payload: { moveId: 'move-1-free' },
        }).state;

        const rebuilt = syncQidahenRuntimeInteractionState({
            core: {
                ...state.core,
                turnPhase: 'action-window',
                selectedActionId: 'recruit',
            },
            sys: createInitialSystemState(['0', '1', '2'], engineConfig.systems as any),
        });

        expect(getQidahenTurnResolutionFrame(rebuilt)).toBeNull();
        expect(getPromptSummary(rebuilt).id).toBeUndefined();
    });

it('王化贞内部调度现在会正式挂到交互提示，并通过提示响应收口', () => {
        const core = QidahenDomain.setup(['0', '1', '2'], random);
        core.currentPlayer = '0';
        core.selectedRegionId = 'city-region-25';
        core.factions = {
            ...core.factions,
            ming: {
                ...core.factions.ming,
                characters: core.factions.ming.characters.map((character) => ({
                    ...character,
                    inPlay: character.id === 'ming-wang-huazhen',
                })),
            },
        };
        core.regions = core.regions.map((region) => {
            if (region.isLogicalRegion) {
                return region;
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
                            { id: 'ming-shanhaiguan-artillery-lv2', label: '大明炮兵', faction: 'ming', troopKind: 'artillery', count: 1, level: 2 },
                            { id: 'ming-shanhaiguan-infantry-lv1', label: '大明步兵', faction: 'ming', troopKind: 'infantry', count: 1, level: 1 },
                        ],
                    },
                };
            }
            if (region.id === 'city-region-24') {
                return {
                    ...region,
                    controller: 'ming',
                    controlLabel: '大明',
                    troops: 1,
                    specialTroops: [],
                };
            }
            return region;
        });
        let state: MatchState<QidahenCore> = {
            core,
            sys: createInitialSystemState(['0', '1', '2'], engineConfig.systems as any),
        };

        state = applyPipeline(state, {
            type: QIDAHEN_COMMANDS.SELECT_REGION,
            playerId: '0',
            payload: { regionId: 'city-region-25' },
        }).state;

        expect(getPromptSourceId(state)).toBe('qidahen:internal-dispatch');
        const optionId = getPromptOptions(state).find((option) => option.id.includes('city-region-24'))?.id;
        expect(optionId).toBeTruthy();

        state = respondToPrompt(state, '0', { optionId });

        expect(getPromptSummary(state).id).toBeUndefined();
        expect('internalDispatchSelection' in state.core).toBe(false);
        expect(state.core.regions.find((region) => region.id === 'city-region-24')).toMatchObject({ troops: 3 });
    });

it('内部调度 resolver 现在可以直接吃 interaction 快照，而不是硬依赖 core.internalDispatchSelection 留在宿主上', () => {
        const core = QidahenDomain.setup(['0', '1', '2'], random);
        core.currentPlayer = '0';
        core.selectedRegionId = 'city-region-25';
        core.factions = {
            ...core.factions,
            ming: {
                ...core.factions.ming,
                characters: core.factions.ming.characters.map((character) => ({
                    ...character,
                    inPlay: character.id === 'ming-wang-huazhen',
                })),
            },
        };
        core.regions = core.regions.map((region) => {
            if (region.isLogicalRegion) {
                return region;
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
                            { id: 'ming-shanhaiguan-artillery-lv2', label: '大明炮兵', faction: 'ming', troopKind: 'artillery', count: 1, level: 2 },
                            { id: 'ming-shanhaiguan-infantry-lv1', label: '大明步兵', faction: 'ming', troopKind: 'infantry', count: 1, level: 1 },
                        ],
                    },
                };
            }
            if (region.id === 'city-region-24') {
                return {
                    ...region,
                    controller: 'ming',
                    controlLabel: '大明',
                    troops: 1,
                    specialTroops: [],
                };
            }
            return region;
        });
        let state: MatchState<QidahenCore> = {
            core,
            sys: createInitialSystemState(['0', '1', '2'], engineConfig.systems as any),
        };

        state = applyPipeline(state, {
            type: QIDAHEN_COMMANDS.SELECT_REGION,
            playerId: '0',
            payload: { regionId: 'city-region-25' },
        }).state;

        const interactionData = getPromptData(state) as {
            sourceId?: string;
            options?: Array<{ id: string }>;
            qidahenInternalDispatchSelection?: QidahenInternalDispatchSelection;
        } | undefined;
        const optionId = interactionData?.options?.find((option) => option.id.includes('city-region-24'))?.id;
        expect(interactionData?.sourceId).toBe('qidahen:internal-dispatch');
        expect(optionId).toBeTruthy();

        const resolved = resolveQidahenInternalDispatchInteractionChoice(
            state.core,
            optionId!,
            100,
            interactionData?.qidahenInternalDispatchSelection ?? null,
        );

        expect('internalDispatchSelection' in resolved).toBe(false);
        expect(resolved.explicitRegionId).toBeNull();
        expect(resolved.regionFocusState).toMatchObject({
            defaultFocusRegionId: 'city-region-24',
            lockedSourceRegionId: null,
            currentTargetRegionId: null,
            displayAnchorRegionId: 'city-region-24',
        });
        expect(resolved.regions.find((region) => region.id === 'city-region-24')).toMatchObject({ troops: 3 });
    });

it('内部调度 runtime interaction 在 core.internalDispatchSelection 为空时，仍会按当前 interaction data 重建', () => {
        const core = QidahenDomain.setup(['0', '1', '2'], random);
        core.currentPlayer = '0';
        core.selectedRegionId = 'city-region-25';
        core.factions = {
            ...core.factions,
            ming: {
                ...core.factions.ming,
                characters: core.factions.ming.characters.map((character) => ({
                    ...character,
                    inPlay: character.id === 'ming-wang-huazhen',
                })),
            },
        };
        core.regions = core.regions.map((region) => {
            if (region.isLogicalRegion) {
                return region;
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
                            { id: 'ming-shanhaiguan-artillery-lv2', label: '大明炮兵', faction: 'ming', troopKind: 'artillery', count: 1, level: 2 },
                            { id: 'ming-shanhaiguan-infantry-lv1', label: '大明步兵', faction: 'ming', troopKind: 'infantry', count: 1, level: 1 },
                        ],
                    },
                };
            }
            if (region.id === 'city-region-24') {
                return {
                    ...region,
                    controller: 'ming',
                    controlLabel: '大明',
                    troops: 1,
                    specialTroops: [],
                };
            }
            return region;
        });
        let state: MatchState<QidahenCore> = {
            core,
            sys: createInitialSystemState(['0', '1', '2'], engineConfig.systems as any),
        };

        state = applyPipeline(state, {
            type: QIDAHEN_COMMANDS.SELECT_REGION,
            playerId: '0',
            payload: { regionId: 'city-region-25' },
        }).state;

        const rebuilt = syncQidahenRuntimeInteractionState({
            ...state,
            core: state.core,
        });

        const interactionData = getPromptData(rebuilt) as {
            sourceId?: string;
            options?: Array<{ id: string }>;
            qidahenInternalDispatchSelection?: QidahenInternalDispatchSelection;
        } | undefined;

        expect(interactionData?.sourceId).toBe('qidahen:internal-dispatch');
        expect(interactionData?.qidahenInternalDispatchSelection?.sourceRegionId).toBe('city-region-25');
        expect(interactionData?.options?.some((option) => option.id.includes('city-region-24'))).toBe(true);
    });

it('内部调度 legacy host 字段单独残留时，不会再被当成正式等待态重开 interaction', () => {
        const core = QidahenDomain.setup(['0', '1', '2'], random);
        core.currentPlayer = '0';
        core.selectedRegionId = 'city-region-25';
        core.factions = {
            ...core.factions,
            ming: {
                ...core.factions.ming,
                characters: core.factions.ming.characters.map((character) => ({
                    ...character,
                    inPlay: character.id === 'ming-wang-huazhen',
                })),
            },
        };
        core.regions = core.regions.map((region) => {
            if (region.isLogicalRegion) {
                return region;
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
                            { id: 'ming-shanhaiguan-artillery-lv2', label: '大明炮兵', faction: 'ming', troopKind: 'artillery', count: 1, level: 2 },
                            { id: 'ming-shanhaiguan-infantry-lv1', label: '大明步兵', faction: 'ming', troopKind: 'infantry', count: 1, level: 1 },
                        ],
                    },
                };
            }
            if (region.id === 'city-region-24') {
                return {
                    ...region,
                    controller: 'ming',
                    controlLabel: '大明',
                    troops: 1,
                    specialTroops: [],
                };
            }
            return region;
        });
        let state: MatchState<QidahenCore> = {
            core,
            sys: createInitialSystemState(['0', '1', '2'], engineConfig.systems as any),
        };

        state = applyPipeline(state, {
            type: QIDAHEN_COMMANDS.SELECT_REGION,
            playerId: '0',
            payload: { regionId: 'city-region-25' },
        }).state;

        const rebuilt = syncQidahenRuntimeInteractionState({
            ...state,
            core: {
                ...state.core,
                turnPhase: 'action-window',
                internalDispatchSelection: getInternalDispatchSelection(state.core),
            } as QidahenCore & { internalDispatchSelection: QidahenInternalDispatchSelection | null },
            sys: createInitialSystemState(['0', '1', '2'], engineConfig.systems as any),
        });

        expect(getPromptSummary(rebuilt).id).toBeUndefined();
    });

it('超限弃牌等待选择时点逻辑区辽西，不会把 selectedRegionId 漂离当前焦点', () => {
        const core = mingTurn(random);
        const extraMongolCards = Array.from({ length: 4 }, (_, index) => ({
            ...core.handCards.find(card=>card.faction==='mongol')!, id: 'mongol-overflow-card-'+index,
        }));
        const overloadedCore: QidahenCore = {
            ...core,
            factions: {
                ...core.factions,
                mongol: {
                    ...core.factions.mongol,
                    handCount: 12,
                    discardPileCount: 1,
                },
            },
            handCards: [...core.handCards, ...extraMongolCards],
        };

        const recruiting = apply(overloadedCore, {
            type: QIDAHEN_COMMANDS.EXECUTE_ACTION,
            playerId: '0',
            payload: { actionId: 'recruit' },
        });
        const recruited = apply(recruiting, {
            type: QIDAHEN_COMMANDS.RESOLVE_RECRUIT_CHOICE,
            playerId: '0',
            payload: { choiceId: 'level-2-troops' },
        });
        const pending = finishWheel(recruited).core;

        expect(pending.turnPhase).toBe('hand-limit-discard');
        const anchoredRegionId = pending.selectedRegionId;

        const reselected = apply(pending, {
            type: QIDAHEN_COMMANDS.SELECT_REGION,
            playerId: '1',
            payload: { regionId: 'liao-xi' },
        });

        expect(reselected.turnPhase).toBe('hand-limit-discard');
        expect(reselected.selectedRegionId).toBe(anchoredRegionId);
        expect(reselected.handLimitDiscardSelection).toMatchObject({
            factionId: 'mongol',
            requiredDiscardCount: 2,
        });
    });

it('进入下一势力行动窗口时若该势力仍有 siegeState 围城军，会优先选中被围城城市', () => {
        const core = mingTurn(random);
        core.regions = core.regions.map((region) => {
            if (region.isLogicalRegion) {
                return region;
            }
            if (region.id === 'jinzhou') {
                return {
                    ...region,
                    controller: 'neutral',
                    controlLabel: '中立',
                    troops: 0,
                    population: 0,
                    specialTroops: [],
                    cityState: {
                        troops: 2,
                        population: 2,
                        specialTroops: [],
                    },
                    siegeState: {
                        attackerFactionId: 'mongol',
                        attackerTroops: 3,
                        attackerSpecialTroops: [],
                        sourceRegionId: 'city-region-14',
                    },
                };
            }
            if (region.controller === 'mongol') {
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

        const recruiting = apply(core, {
            type: QIDAHEN_COMMANDS.EXECUTE_ACTION,
            playerId: '0',
            payload: { actionId: 'recruit' },
        });
        const recruited = apply(recruiting, {
            type: QIDAHEN_COMMANDS.RESOLVE_RECRUIT_CHOICE,
            playerId: '0',
            payload: { choiceId: 'level-2-troops' },
        });
        const next = finishWheel(recruited).core;

        expect(next.currentPlayer).toBe('1');
        expect(next.turnPhase).toBe('action-window');
        expect(next.selectedRegionId).toBe('jinzhou');
        expect(next.actionChoices.map((choice) => choice.id)).toEqual([
            'raid',
            'ma-shi-trade',
            'khan-edict',
        ]);
    });

it('进入下一势力行动窗口时不会默认选中己方被围城市，而会优先落到可操作的非围城控制区', () => {
        const core = mingTurn(random);
        core.regions = core.regions.map((region) => {
            if (region.isLogicalRegion) {
                return region;
            }
            if (region.id === 'city-region-24') {
                return {
                    ...region,
                    controller: 'mongol',
                    controlLabel: '蒙古',
                    troops: 0,
                    population: 0,
                    specialTroops: [],
                    cityState: {
                        troops: 4,
                        population: 2,
                        specialTroops: [],
                    },
                    siegeState: {
                        attackerFactionId: 'jin',
                        attackerTroops: 2,
                        attackerSpecialTroops: [],
                        sourceRegionId: 'city-region-20',
                    },
                };
            }
            if (region.id === 'city-region-14') {
                return {
                    ...region,
                    controller: 'mongol',
                    controlLabel: '蒙古',
                    troops: 2,
                    population: 1,
                    specialTroops: [],
                    cityState: null,
                    siegeState: null,
                };
            }
            if (region.controller === 'mongol' && region.id !== 'city-region-24' && region.id !== 'city-region-14') {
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

        const recruiting = apply(core, {
            type: QIDAHEN_COMMANDS.EXECUTE_ACTION,
            playerId: '0',
            payload: { actionId: 'recruit' },
        });
        const recruited = apply(recruiting, {
            type: QIDAHEN_COMMANDS.RESOLVE_RECRUIT_CHOICE,
            playerId: '0',
            payload: { choiceId: 'level-2-troops' },
        });
        const next = finishWheel(recruited).core;

        expect(next.currentPlayer).toBe('1');
        expect(next.turnPhase).toBe('action-window');
        expect(next.selectedRegionId).toBe('city-region-14');
        expect(next.actionChoices.map((choice) => choice.id)).toEqual([
            'raid',
            'ma-shi-trade',
            'khan-edict',
        ]);
    });

it('进入下一势力行动窗口时不会默认选中己方附庸区，而会优先落到可建军的本土控制区', () => {
        const core = QidahenDomain.setup(['0', '1', '2'], random);
        core.currentPlayer = '2';
        core.factionActionUsed = true;
        core.selectedActionId = 'marriage-subjugation';
        core.actionChoices = getActionChoicesForFaction('jin');
        core.payment = {
            required: 1,
            selected: 0,
            prompt: '需弃 1 / 已选 0',
        };
        core.regions = core.regions.map((region) => {
            if (region.isLogicalRegion) {
                return region;
            }
            if (region.id === 'city-region-22') {
                return {
                    ...region,
                    controller: 'ming',
                    controlLabel: '大明附庸',
                    diplomacyMarkerFaction: 'ming',
                    diplomacyMarkerSide: 'vassal',
                    troops: 4,
                    population: 0,
                    specialTroops: [],
                };
            }
            if (region.id === 'song-jin') {
                return {
                    ...region,
                    controller: 'ming',
                    controlLabel: '大明',
                    diplomacyMarkerFaction: null,
                    diplomacyMarkerSide: null,
                    troops: 2,
                    population: 0,
                    specialTroops: [],
                };
            }
            if (region.controller === 'ming' && region.id !== 'city-region-22' && region.id !== 'song-jin') {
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

        const next = finishWheel(core).core;

        expect(next.currentPlayer).toBe('0');
        expect(next.turnPhase).toBe('action-window');
        expect(next.selectedRegionId).toBe('song-jin');
        expect(next.selectedActionId).toBe('grant-pardon');
        expect(next.actionChoices.map((choice) => choice.id)).toEqual([
            'raid',
            'recruit',
            'grant-pardon',
            'drive-tiger',
        ]);
    });

it('进入下一势力行动窗口时若该势力只剩被围城市，会按 cityState 守军优先选中较强控制区', () => {
        const core = mingTurn(random);
        core.factions = {
            ...core.factions,
            mongol: {
                ...core.factions.mongol,
                characters: core.factions.mongol.characters.map((character) => ({
                    ...character,
                    inPlay: false,
                })),
            },
        };
        core.regions = core.regions.map((region) => {
            if (region.isLogicalRegion) {
                return region;
            }
            if (region.id === 'city-region-24') {
                return {
                    ...region,
                    controller: 'mongol',
                    controlLabel: '蒙古',
                    troops: 0,
                    population: 0,
                    specialTroops: [],
                    cityState: {
                        troops: 4,
                        population: 2,
                        specialTroops: [],
                    },
                    siegeState: {
                        attackerFactionId: 'jin',
                        attackerTroops: 2,
                        attackerSpecialTroops: [],
                        sourceRegionId: 'city-region-20',
                    },
                };
            }
            if (region.id === 'city-region-25') {
                return {
                    ...region,
                    controller: 'mongol',
                    controlLabel: '蒙古',
                    troops: 0,
                    population: 0,
                    specialTroops: [],
                    cityState: {
                        troops: 1,
                        population: 1,
                        specialTroops: [],
                    },
                    siegeState: {
                        attackerFactionId: 'jin',
                        attackerTroops: 1,
                        attackerSpecialTroops: [],
                        sourceRegionId: 'city-region-20',
                    },
                };
            }
            if (region.controller === 'mongol' && region.id !== 'city-region-24' && region.id !== 'city-region-25') {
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

        const recruiting = apply(core, {
            type: QIDAHEN_COMMANDS.EXECUTE_ACTION,
            playerId: '0',
            payload: { actionId: 'recruit' },
        });
        const recruited = apply(recruiting, {
            type: QIDAHEN_COMMANDS.RESOLVE_RECRUIT_CHOICE,
            playerId: '0',
            payload: { choiceId: 'level-2-troops' },
        });
        const next = finishWheel(recruited).core;

        expect(next.currentPlayer).toBe('1');
        expect(next.turnPhase).toBe('action-window');
        expect(next.selectedRegionId).toBe('city-region-24');
    });
});
