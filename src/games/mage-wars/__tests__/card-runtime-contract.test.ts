import { getCurrentPrompt as readCurrentMageWarsPrompt } from './helpers/domainFlowHarness';
import { buildMageWarsAiLegalActions } from '../ai';
import { buildMageWarsSpellCastActions } from '../domain/spellCastRuntime';
import { describe, it, expect } from 'vitest';
import { getMageWarsSpellCardsFromConfig } from '../data/configPackage';
import { STATUS_TOKEN_IDS as S, MAGE_IDS as M } from '../domain/ids';
import { MAGE_WARS_COMMANDS as C } from '../domain/commands';
import { MAGE_WARS_EVENTS as E } from '../domain/events';
import { getMageWarsObjectAttackProfiles, resolveMageWarsEnchantmentRevealManaCost } from '../domain/spellRules';
import { prepared, place, cast } from './helpers/cardScenario';
import * as rule from '../domain/spellRules';
import { removeArenaObject } from '../domain/utils';
import { validateCommand, runCommand } from './helpers/domainFlowHarness';

// 数字按原卡顺序录入，不从运行时配置推导预期值。
const warlock = M.WARLOCK_APPRENTICE, priestess = M.PRIESTESS_APPRENTICE;
const beastmaster = M.BEASTMASTER_APPRENTICE, wizard = M.WIZARD_APPRENTICE;
function scenario(id: number) {
    const mage = [1801,2209,2804,2818,3400,3401,3700,3701,3720,3726,3803].includes(id) ? warlock
        : [1812,2203,2813,2817,3415,3423,3706,3712,3714,3801].includes(id) ? priestess
        : [2218,2821,2905,3710,3802].includes(id) ? beastmaster : wizard;
    return prepared(id,mage);
}

type State = ReturnType<typeof scenario>;
type Payload = NonNullable<Parameters<typeof cast>[1]>;
function play(state: State, cost: number, target: Payload) {
    const spellCardId=state.core.players['0'].preparedSpellCardIds[0];
    const bad = {type:C.CAST_SPELL,playerId:'0',payload:{...target,spellCardId,manaCost:cost+1}} as const;
    expect(validateCommand(state,bad),'多付一法力不可执行').toBeTruthy();
    const exact = {...bad,payload:{...bad.payload,manaCost:cost}};
    expect(validateCommand(state,{...bad,payload:{...bad.payload,manaCost:cost-1}}),'少付一法力不可执行').toBeTruthy();
    expect(validateCommand(state,{...exact,playerId:'1'}),'对手不能替自己施法').toBeTruthy();
    const withoutCard = {...state,core:{...state.core,players:{...state.core.players,
        '0':{...state.core.players['0'],preparedSpellCardIds:[],preparedSpellSlots:0}}}};
    expect(validateCommand(withoutCard,exact),'不能重放已不在准备区的牌').toBeTruthy();
    const expected = expect.objectContaining({...target,spellCardId,manaCost:cost});
    const args = {state,playerId:'0',spellCardId};
    const board = buildMageWarsSpellCastActions(args).flatMap(action=>action.opportunity.choice?.candidates ?? []);
    const enabled = board.filter(c=>!c.disabled && !c.stale).flatMap(c=>c.commands ?? []);
    expect(enabled.map(c=>c.payload),'棋盘缺少合法目标 '+spellCardId).toContainEqual(expected);
    const actions = buildMageWarsAiLegalActions(args).flatMap(a=>a.commands)
        .filter(c=>c.type===C.CAST_SPELL && (c.payload as Payload)?.spellCardId===spellCardId);
    expect(actions.map(c=>c.payload),'AI 缺少合法目标 '+spellCardId).toContainEqual(expected);
    for (const candidate of board.filter(c=>c.disabled)) {
        expect(candidate.disabledReason).toBeTruthy();
        for (const command of candidate.commands ?? []) {
            expect(validateCommand(state,{type:C.CAST_SPELL,playerId:args.playerId,payload:command.payload as Payload & typeof bad.payload}),
                '禁用原因应与服务端一致').toBe(candidate.disabledReason);
            expect(actions.map(c=>c.payload)).not.toContainEqual(command.payload);
        }
    }
    for (const action of actions) expect(enabled.map(c=>c.payload),'AI 不应额外构造目标').toContainEqual(action.payload);
    for (const command of enabled) {
        expect(validateCommand(state,{type:C.CAST_SPELL,playerId:args.playerId,payload:command.payload as typeof bad.payload}),'候选必须通过服务端校验').toBeFalsy();
        expect(actions.map(c=>c.payload)).toContainEqual(command.payload);
    }
    const result=cast(state,{...target,manaCost:cost});
    expect(result.success,result.error).toBe(true);
    expect(result.state.core.players['0'].preparedSpellCardIds).not.toContain(spellCardId);
    return result;
}

const creatures = [
    // 编号、费用、护甲、生命、各攻击栏基础骰
    [2800,13,2,14,4],[2801,5,0,6,2],[2802,17,3,15,5,7],[2803,13,2,9,3,4],
    [2804,15,3,12,4,3],[2806,16,3,12,5],[2807,8,1,8,2,3],[2808,9,3,8,3],
    [2809,12,2,10,2,4],[2810,16,1,13,4,2],[2811,5,1,6,2],[2812,5,0,5,3],
    [2813,15,4,11,4],[2814,13,2,9,3],[2816,12,1,9,4,2],[2817,21,1,14,4],
    [2818,24,3,14,6,4],[2819,9,2,10,4],[2820,6,0,5,3],[2821,7,0,5,2],
    [2822,7,1,7,3],[2824,15,2,11,4],[2825,5,0,4,2],[2826,8,0,11,4],
    [2901,16,1,15,4,3],[2902,16,2,15,5],[2903,16,2,16,4],[2904,8,0,5,2],
    [2905,12,0,6,2],[2906,5,0,4,2],[2907,12,2,10,4],[2908,11,0,5,1],
    [2909,13,3,10,5],[2910,16,3,13,4],
];
const conjurations = [
    [2203,10,3,9],[2206,7,2,7],[2207,7,2,7],[2208,8,0,5],[2209,14,0,10],
    [2212,8,4,6],[2218,15,3,13],[2219,5,2,5],[2221,5,2,6],[2222,5,0,6],
    [2223,12,0,9],[2224,5,0,8],[2303,8,2,8],[2500,7,0,8],[25700,5,0,6],
];
const equipment: [number,number,string][] = [
    [3700,8,'chest'],[3701,8,'weapon'],[3702,2,'hands'],[3703,6,'chest'],[3704,8,'weapon'],
    [3705,8,'cloak'],[3706,9,'weapon'],[3707,6,'belt'],[3708,6,'chest'],[3709,6,'cloak'],
    [3710,7,'weapon'],[3711,6,'chest'],[3712,1,'head'],[3713,2,'ring1'],[3714,3,'ring1'],
    [3715,6,'hands'],[3716,5,'weapon'],[3719,3,'ring1'],[3720,8,'head'],[3721,2,'feet'],
    [3722,8,'both'],[3725,5,'weapon'],[3726,3,'neck'],[3800,6,'neck'],[3801,2,'ring1'],
    [3802,2,'ring1'],[3803,2,'ring1'],
];
const enchantments = [
    [1800,3],[1801,6],[1804,3],[1806,2],[1807,1],[1808,3],[1809,5],[1810,4],[1811,0],
    [1812,10],[1813,2],[1814,4],[1815,4],[1816,4],[1818,3],[1819,3],[1820,4],[1821,4],
    [1822,1],[1823,2],[1824,3],[1825,1],[1826,2],[1900,3],[1901,2],[1902,3],[1903,2],
    [1904,5],[1905,5],[1907,2],[1908,2],[1910,4],[1911,2],[1912,2],[1913,4],[1914,3],
    [1915,3],[1916,3],[1917,2],
];
const attacks = [
    [1700,8,6],[1701,11,5],[1702,5,4],[1703,12,5],[1704,9,4],[1705,8,5],
    [1706,5,2],[1707,9,5],[1708,10,6],[1709,7,2],[1710,4,3],[1711,4,2],
];
describe('逐卡从正式命令进入结算',()=>{
    it.each(creatures)('生物 %i 召唤、攻防与入场行动', (id,cost,armor,life,...dice)=>{
        const r=play(scenario(id),cost,{targetZoneId:'a3'});
        const o=Object.values(r.state.core.objects).find(x=>x.sourceSpellCardId===id)!;
        expect(o).toMatchObject({kind:'creature',armor,life,actionReady:false,damage:0,zoneId:'a3'});
        const profiles=getMageWarsObjectAttackProfiles(o);
        expect(profiles.map(x=>x.diceCount)).toEqual(dice);
        expect(profiles.map(x=>x.strikeCount)).toEqual(dice.map((_,i)=>!i?1:id===2804?2:id===2901?3:1));
    });
    it.each(conjurations)('魔物 %i 放置与耐久', (id,cost,armor,life)=>{
        const state=scenario(id);
        if(id===2224) place(state,'wolf',2819);
        const r=play(state,cost,id===2224?{targetObjectId:'wolf'}:id===2500||id===25700?{targetWallEdgeId:'a3-b3'}
            :id===2223?{targetZoneId:'a3',targetPlayerId:'1'}:{targetZoneId:'a3'});
        if(id===2500||id===25700) {
            expect(Object.values(r.state.core.walls)).toContainEqual(expect.objectContaining({sourceSpellCardId:id,edgeId:'a3-b3',life,armor}));
        } else {
            const o=Object.values(r.state.core.objects).find(x=>x.sourceSpellCardId===id);
            expect(o).toMatchObject({kind:'conjuration',armor,life,zoneId:'a3'});
        }
    });
    it.each(equipment)('装备 %i 穿戴到正确槽位', (id,cost,equipmentSlot)=>{
        const r=play(scenario(id),cost,{targetPlayerId:'0'});
        expect(Object.values(r.state.core.objects)).toContainEqual(expect.objectContaining({
            sourceSpellCardId:id,anchoredToPlayerId:'0',equipmentSlot,kind:'equipment',
        }));
    });
    it.each(enchantments)('结界 %i 暗置、宿主及展示费', (id,revealCost)=>{
        const state=scenario(id);
        const area=[1823,1907,1913].includes(id);
        if(!area) place(state,'wolf',id===1824?2820:2819,'0',{combatProfilesSource:'config'});
        else if (id===1913) place(state,'wolf',2819,'0',{zoneId:'a2'});
        const r=play(state,2,id===1821?{targetPlayerId:'0'}:area?{targetZoneId:'a2'}:{targetObjectId:'wolf'});
        const o=Object.values(r.state.core.objects).find(x=>x.sourceSpellCardId===id)!;
        expect(o).toMatchObject({kind:'enchantment',revealed:false,...(id===1821?{anchoredToPlayerId:'0'}:area?{anchoredToZoneId:'a2'}:{anchoredToObjectId:'wolf'})});
        expect(r.state.core.players['0'].mana).toBe(58);
        expect(resolveMageWarsEnchantmentRevealManaCost(r.state.core,o)).toBe(revealCost);
        const reveal = { type:C.REVEAL_ENCHANTMENT,playerId:'0',payload:{objectId:o.id} } as const;
        expect(validateCommand(r.state,{...reveal,playerId:'1'})).toBeTruthy();
        if ([1806,1823,1825,1901,1904,1905,1907].includes(id)) {
            expect(validateCommand(r.state,reveal)).toBe('invalidTargetObject');
            return;
        }
        const shown=runCommand(r.state,reveal);
        expect(shown.success,shown.error).toBe(true);
        const core=shown.state.core;
        expect(core.players['0'].mana).toBe(58-revealCost+(id===1811?2:0));
        if(id===1811) {
            expect(core.objects[o.id]).toBeUndefined();
            return;
        }
        expect(core.objects[o.id].revealed).toBe(true);
        expect(validateCommand(shown.state,reveal)).toBeTruthy();
        if(id===1812) {
            expect(readCurrentMageWarsPrompt(shown.state)?.playerId).toBe('0');
            return;
        }
        // 从隐藏到生效再到移除，宿主的属性和可用能力必须还原。
        const hidden=r.state.core;
        const read=(c:State['core'])=>{
            const w=c.objects.wolf, profile=w && getMageWarsObjectAttackProfiles(w)[0];
            switch(id) {
                case 1800: return rule.resolveMageWarsObjectAttackDiceModifier(c,w).value;
                case 1801: return rule.resolveMageWarsAttachedVisibleEnchantmentUpkeepHealTransfers(c,w)[0]?.maxHealing??0;
                case 1804: return c.objects[o.id] ? rule.resolveMageWarsMagebaneCurseDamageSource(c.objects[o.id],w)?.amount??0 : 0;
                case 1807: return rule.resolveMageWarsAttachedVisibleEnchantmentMovementDirectDamage(c,w)[0]?.effect.amount??0;
                case 1808: return rule.resolveMageWarsObjectEffectiveLife(c,w);
                case 1809: case 1818: case 1819: return rule.getMageWarsObjectDefenseProfiles(w,c).length;
                case 1810: return Number(!!rule.resolveMageWarsDamageBarrierSource(c,'0','1',w.id));
                case 1813: case 1911: case 1913: return rule.resolveMageWarsObjectAegisValue(c,w);
                case 1814: case 1824: return Number(rule.isMageWarsFlyingArenaObject(w,c));
                case 1815: return rule.resolveMageWarsAttachedVisibleEnchantmentUpkeepManaCosts(c,w)[0]?.amount??0;
                case 1816: return Number(rule.isMageWarsSlowArenaObject(c,w));
                case 1820: return rule.resolveMageWarsAttachedVisibleEnchantmentUpkeepDirectDamage(c,w)[0]?.effect.amount??0;
                case 1821: return rule.resolveMageWarsPlayerChanneling(c,'0');
                case 1822: return rule.resolveMageWarsObjectRangedDiceModifier(c,w).value;
                case 1826: return rule.resolveMageWarsAttachedVisibleEnchantmentTraitSources(c,w,'death-mark').length;
                case 1900: return Number(rule.isMageWarsElusiveArenaObject(w,c));
                case 1902: return Number(rule.isMageWarsLimitedLifeArenaObject(c,w));
                case 1903: return Number(!!rule.resolveMageWarsObjectCounterstrikeEligibility(c,c.players['1'],w,profile));
                case 1908: return Number(w.restrainedByObjectId===o.id);
                case 1910: return Number(rule.hasMageWarsObjectVampiricEnchantment(c,w,profile));
                case 1912: return rule.resolveMageWarsObjectMentalCalmSources(c,w).length;
                case 1914: return rule.resolveMageWarsObjectMeleeDiceModifier(c,w,profile);
                case 1915: return Number(rule.isMageWarsSwiftArenaObject(w,c));
                case 1916: return rule.resolveMageWarsObjectRegeneration(c,w).value;
                case 1917: return rule.resolveMageWarsObjectEffectiveArmor(c,w);
                default: throw new Error('未核对结界 '+id);
            }
        };
        const expected=id===1800?-2:id===1824?-1:id===1808?4:[1801,1815,1820,1914,1916,1917].includes(id)?2:1;
        expect(read(core)-read(hidden)).toBe(expected);
        expect(read(removeArenaObject(core,o.id))).toBe(read(hidden));
    });
    it.each(attacks)('攻击 %i 实掷骰与伤害', (id,cost,dice)=>{
        const state=scenario(id);
        place(state,'wolf',2819,'1',{life:20});
        const r=play(state,cost,id===1711?{targetObjectId:'wolf',pushToZoneId:'a2'}:[1701,1704,1707,1709].includes(id)?{targetZoneId:'a3'}:{targetObjectId:'wolf'});
        const hit=r.events.find(e=>e.type===E.SPELL_ATTACK_ROLLED && (e.payload as { targetObjectId?: string }).targetObjectId==='wolf');
        expect(hit?.payload).toMatchObject({spellCardId:id,diceResults:Array(dice).fill(1)});
        expect(r.state.core.objects.wolf.damage).toBe(dice);
    });
});

const incantations = [
    [3400,12],[3401,12],[3402,5],[3403,2],[3404,3],[3405,9],[3406,6],[3407,4],[3408,9],
    [3409,9],[3410,3],[3411,5],[3412,1],[3413,14],[3414,2],[3415,6],[3416,5],[3417,4],
    [3418,2],[3419,4],[3420,12],[3421,2],[3422,2],[3423,9],[3424,3],[3425,3],[3426,3],
    [3500,16],[3523,3],[3605,6],[3606,4],
];
it('每个配置编号必须且只能出现在一个行为用例中',()=>{
    const ids=[...creatures,...conjurations,...equipment,...enchantments,...attacks,...incantations].map(row=>row[0]);
    expect(ids.sort()).toEqual(getMageWarsSpellCardsFromConfig().map(card=>card.spellCardId).sort());
    expect(new Set(ids).size).toBe(ids.length);
});
it.each(incantations)('咒语 %i 费用与目标的实际变化',(id,cost)=>{
    const s=scenario(id);
    const self=s.core.players['0'];
    self.damage=15;
    s.core.players['1'].mana=18;
    place(s,'wolf',2819,'0',{damage:1,life:10,summonedTurnNumber:s.core.turnNumber,actionReady:false});
    let target:Payload={targetObjectId:'wolf'};
    if([3401,3406,3605].includes(id)){
        place(s,'belt',3707,'1');
        target={targetObjectId:'belt'};
    } else if([3409,3412,3414,3419,3606,3420].includes(id)){
        place(s,'ward',1917,id===3412?'0':'1',{anchoredToObjectId:'wolf',revealed:![3412,3414].includes(id)});
        if(id!==3420) target={targetObjectId:'ward'};
        if(id===3409||id===3412) target.newTargetPlayerId='0';
    } else if(id===3415){
        self.spellbookEntries=[...(self.spellbookEntries ?? []),{spellCardId:2811,count:1}];
        self.defeatedLivingCreatureCardIds=[2811];
        self.discardSpellCardIds=[2811];
        target={targetSpellCardId:2811};
    } else if(id===3418){
        self.statusTokens[S.ROT]=1;
        target={targetPlayerId:'0',statusTokenIds:[S.ROT],statusTokenAmounts:{[S.ROT]:1}};
    } else if(id===3417) target={};
    else if(id===3405) target={targetZoneId:'a3'};
    else if(id===3410) target.targetZoneId='a2';
    else if(id===3425||id===3523) target.pushToZoneId='a2';
    else if(id===3500||id===3400) target={targetPlayerId:'1'};
    else if(id===3402||id===3408) target={targetPlayerId:'0'};
    const result=play(s,cost,target);
    const {objects,players}=result.state.core;
    const wolf=objects.wolf;
    const traits=wolf?.temporaryTraits;
    switch(id){
        case 3400:
            expect(players['1'].damage).toBe(10);
            expect(players['0'].damage).toBe(5);
            break;
        case 3401: case 3406: case 3605:
            expect(objects.belt).toBeUndefined();
            expect(players['1'].damage).toBe(id===3401?4:0);
            break;
        case 3402: case 3405: case 3408:
            expect(players['0'].damage).toBe(id===3408?0:5);
            expect(wolf.damage).toBe(id===3405?0:1);
            break;
        case 3403: expect(wolf.actionReady).toBe(true); break;
        case 3404: expect(traits).toMatchObject({vampiricNextMelee:true,nextMeleePierceModifier:1}); break;
        case 3407: expect(traits).toMatchObject({swift:true,chargeDiceModifier:1}); break;
        case 3409: case 3412:
            expect(objects.ward).toMatchObject({anchoredToPlayerId:'0',ownerId:'0',revealed:id===3409});
            break;
        case 3410: case 3425: case 3523: expect(wolf.zoneId).toBe('a2'); break;
        case 3411: expect(wolf.statusTokens[S.SLEEP]).toBe(1); break;
        case 3413: expect(wolf.banished).toBeDefined(); break;
        case 3414: case 3419: case 3420: case 3606: expect(objects.ward).toBeUndefined(); break;
        case 3415:
            expect(Object.values(objects).some(o=>o.sourceSpellCardId===2811 && !o.actionReady)).toBe(true);
            expect(players['0'].discardSpellCardIds).not.toContain(2811);
            break;
        case 3416: expect(traits?.battleFuryRoundNumber).toBe(s.core.turnNumber); break;
        case 3417: expect(traits?.meleeDiceModifier).toBe(1); break;
        case 3418: expect(players['0'].statusTokens[S.ROT]??0).toBe(0); break;
        case 3421: expect(traits?.nextMeleePierceModifier).toBe(3); break;
        case 3422: expect(traits?.nextMeleeUnavoidable).toBe(true); break;
        case 3423: expect(wolf.damage).toBe(0); break;
        case 3424: expect(traits?.knockedDown).toBe(true); break;
        case 3426: expect(traits?.elusive).toBe(true); break;
        case 3500:
            expect(players['1'].mana).toBe(2);
            expect(players['0'].mana).toBe(60);
            break;
        default: throw new Error('未登记咒语效果 '+id);
    }
});
