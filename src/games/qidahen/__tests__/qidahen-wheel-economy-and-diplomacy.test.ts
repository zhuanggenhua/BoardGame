import { mingTurn } from './helpers/paymentSelectionHarness';
import { describe, expect, it } from 'vitest';
import { QidahenDomain } from '../domain';
import { start, move, choose, frame, respond, ids } from './helpers/turnPipeline';
import { buildMercenaryTroopStack } from '../domain/troopStacks';
import { applyQidahenWheelDiplomacy } from '../domain/wheelSlotActions';

import { QIDAHEN_COMMANDS } from '../domain/commands';
import { getActionChoicesForFaction } from '../domain/factionActionWindow';
import type { QidahenCore } from '../domain/types';
import type { MatchState } from '../../../engine/types';
import { createInitialSystemState } from '../../../engine/pipeline';

import { engineConfig } from '../game';
import { random, type QidahenDiplomacySelectionSnapshot, getDiplomacySelection, applyPipeline, getPromptData, respondToPrompt } from './helpers/paymentSelectionHarness';

describe('七大恨轮盘经济与外交雇佣', () => {
it('正式开局把共用轮盘标记放在新年位置', () => {
        const core = QidahenDomain.setup(['0', '1', '2'], random);

        expect(core.actionWheelPosition).toBe('wheel-new-year');
    });

it('大汗令箭进入外交雇佣后误点重建 diplomacy-choice 时，不会把可派生外交等待态写回 core.diplomacySelection', () => {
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
                return {
                    ...region,
                    controller: 'mongol',
                    controlLabel: '蒙古',
                    troops: 2,
                };
            }
            if (region.id === 'city-region-22' || region.id === 'city-region-19-liaoxi') {
                return {
                    ...region,
                    controller: 'neutral',
                    controlLabel: '中立',
                    troops: 0,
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
            type: QIDAHEN_COMMANDS.EXECUTE_ACTION,
            playerId: '1',
            payload: { actionId: 'khan-edict' },
        }).state;
        state = respondToPrompt(state, '1', { optionId: 'hire-dispatch' });
        state = applyPipeline(state, {
            type: QIDAHEN_COMMANDS.SELECT_REGION,
            playerId: '1',
            payload: { regionId: 'city-region-22' },
        }).state;

        const interactionData = getPromptData(state) as {
            sourceId?: string;
            qidahenDiplomacySelection?: QidahenDiplomacySelectionSnapshot;
        } | undefined;
        expect(interactionData?.sourceId).toBe('qidahen:diplomacy');
        expect(interactionData?.qidahenDiplomacySelection).toMatchObject({
            source: 'khan-edict',
            sourceRegionId: 'city-region-25',
            targetRegionId: 'city-region-22',
            remainingTargetCount: 3,
        });

        const rebuilt = applyPipeline({
            ...state,
            core: {
                ...state.core,
                diplomacyProgress: null,
            },
        }, {
            type: QIDAHEN_COMMANDS.SELECT_REGION,
            playerId: '1',
            payload: { regionId: 'liao-xi' },
        }).state;

        expect(rebuilt.core.turnPhase).toBe('diplomacy-choice');
        expect(rebuilt.core.selectedRegionId).toBe('city-region-25');
        expect(rebuilt.core.explicitRegionId).toBe('liao-xi');
        expect(rebuilt.core.diplomacyProgress).toMatchObject({
            source: 'khan-edict',
            sourceRegionId: 'city-region-25',
            remainingTargetCount: 3,
        });
        expect(getDiplomacySelection(rebuilt.core)).toMatchObject({
            source: 'khan-edict',
            sourceRegionId: 'city-region-25',
            sourceRegionName: '山海关',
            displayAnchorRegionId: 'city-region-25',
            displayAnchorRegionName: '山海关',
            targetRegionId: 'city-region-19-liaoxi',
            targetRegionName: '辽西',
            remainingTargetCount: 3,
        });
        expect(getDiplomacySelection(rebuilt.core)?.resolvedSteps).toHaveLength(0);
    });

it.each(['wheel-new-year','wheel-recruit-train'])('从 %s 进入开垦军屯，两项可分别执行一次', position => {
        const core = mingTurn();
        core.actionWheelPosition = position;
        const menu = move(start(core));
        const land = 'city-region-1';
        const before = core.regions.find(r => r.id === land)!;
        const reclaim = choose(menu,'reclaim');
        expect(ids(reclaim)).not.toContain('city-region-28');
        expect(ids(reclaim)).not.toContain('city-region-29');
        expect(respond(reclaim,[land,land]).success).toBe(false);
        expect(respond(reclaim,ids(reclaim).slice(0,6)).success).toBe(false);
        const reclaimed = choose(reclaim,[land]);
        expect(reclaimed.core.regions.find(r=>r.id===land)?.population).toBe(before.population+1);
        expect(reclaimed.core.lastSeasonSummary).toMatchObject({title:'开垦',lines:[expect.stringContaining('大同')]});
        expect(ids(reclaimed)).not.toContain('reclaim');
        const farm = choose(reclaimed,'military-farm',land);
        expect(farm.core.regions.find(r=>r.id===land)?.troops).toBe(before.troops+1);
        expect(farm.core.pieces.some(p=>p.regionId===land && p.level===2 && p.troopClass==='regular')).toBe(true);
        expect(farm.core.factions.ming.handCount).toBe(core.factions.ming.handCount+2);
        expect(farm.core.factions.ming.drawPileCount).toBe(core.factions.ming.drawPileCount-2);
        expect(farm.core.lastSeasonSummary?.lines.join()).toContain('获得 2 张手牌');
        expect(ids(farm)).not.toContain('military-farm');
    });
    it.each(['song-jin','ning-yuan','city-region-24','city-region-15','duoyan'])('征兵训练选中 %s 时付款前不改变驻军、附庸或炮兵', selectedRegionId=>{
        const core = mingTurn();
        core.actionWheelPosition = 'wheel-reclaim';
        core.selectedRegionId = selectedRegionId;
        const state = choose(move(start(core)), 'recruit-train');
        expect(state.core.actionWheelPosition).toBe('wheel-recruit-train');
        expect(state.core.wheelRecruitTrainProgress).toMatchObject({source:'wheel',phase:'payment',paymentPurpose:'initial'});
        expect(state.core.pieces).toEqual(core.pieces);
        expect(state.core.regions.map(r=>[r.id,r.cityState,r.troops,r.controller])).toEqual(core.regions.map(r=>[r.id,r.cityState,r.troops,r.controller]));
        expect(state.core.factions.ming.handCount).toBe(core.factions.ming.handCount);
    });

    function diplomacy(selectedRegionId = 'city-region-22') {
        const core = mingTurn();
        core.selectedRegionId = selectedRegionId;
        core.actionWheelPosition = 'wheel-hire';
        return choose(move(start(core)), 'diplomacy');
    }
    it.each(['liao-dong','ji-zhen','liao-xi','city-region-22','shou-cheng','city-region-20'])('点击焦点 %s 不替代实际控制地邻接关系，恢复后不会重复外交', anchor => {
        const state = diplomacy(anchor);
        expect(frame(state)?.step).toBe('diplomacy-targets');
        expect(ids(state)).toEqual(expect.arrayContaining(['city-region-26','city-region-20','city-region-21']));
        for (const id of ['city-region-29','city-region-13','city-region-22']) expect(ids(state)).not.toContain(id);
        expect(respond(state,'city-region-26','2').success).toBe(false);
        const one = choose(state,'city-region-26');
        const restored = JSON.parse(JSON.stringify(one)) as typeof one;
        expect(frame(restored)?.diplomacyRegionIds).toEqual(['city-region-26']);
        expect(restored.core.regions.find(r=>r.id==='city-region-26')).toMatchObject({controller:'neutral', diplomacyMarkerFaction:'ming',diplomacyMarkerSide:'friendly'});
        expect(ids(restored)).not.toContain('city-region-26');
        expect(respond(restored,'city-region-26').success).toBe(false);
        const done = choose(restored,'city-region-20','city-region-21');
        expect(frame(done)?.step).toBe('menu');
        expect(ids(done)).not.toContain('diplomacy');
        expect(ids(done)).toContain('hire');
        expect(done.core.factions.ming.handCount).toBe(state.core.factions.ming.handCount);
    });
    it('主动结束外交后可重复雇佣，每次弃一张，首次两支其后各一支',()=>{
        let state = choose(diplomacy(),'finish-diplomacy');
        const land = 'city-region-1';
        for(const count of [2,1,1]) {
            const before = state.core;
            const prompt = choose(state,'hire');
            const card = ids(prompt)[0];
            state = choose(prompt,card,land);
            expect(state.core.factions.ming.handCount).toBe(before.factions.ming.handCount-1);
            expect(state.core.factions.ming.discardPile.some(c=>c.id===card)).toBe(true);
            expect(state.core.regions.find(r=>r.id===land)?.troops).toBe(before.regions.find(r=>r.id===land)!.troops+count);
        }
        expect(ids(state)).not.toContain('hire');
    });
    it.each(['field','city'])('移除反面标记时一并移除 %s 雇佣军，翻面时不移除', location=>{
        const core = diplomacy().core;
        const target = core.regions.find(r=>r.id==='city-region-26')!;
        const garrison = {troops:1,population:1,specialTroops:[buildMercenaryTroopStack('mongol','foreign',1)]};
        Object.assign(target,{controller:'mongol',diplomacyMarkerFaction:'mongol',diplomacyMarkerSide:'vassal'},location==='city'?{cityState:garrison}:garrison);
        const first = applyQidahenWheelDiplomacy(core,'ming',target.id);
        const friendly = first.regions.find(r=>r.id===target.id)!;
        expect(friendly).toMatchObject({controller:'neutral', diplomacyMarkerSide:'friendly'});
        expect(friendly.troops+(friendly.cityState?.troops??0)).toBe(1);
        const second = applyQidahenWheelDiplomacy(first,'ming',target.id);
        const removed = second.regions.find(r=>r.id===target.id)!;
        expect(removed.diplomacyMarkerFaction).toBeNull();
        expect(removed.troops+(removed.cityState?.troops??0)).toBe(0);
    });
});
