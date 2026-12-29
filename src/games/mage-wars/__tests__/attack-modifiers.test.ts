import { it,expect } from 'vitest';
import { MAGE_WARS_COMMANDS as C, MAGE_WARS_EVENTS as E } from '../domain';
import { resolveMageWarsMageEquipmentArmor, resolveMageWarsMageEquipmentTraitText } from '../domain/damageRules';
import { resolveMageWarsDamageTypeAdjustment } from '../domain/spellRules';
import { prepared, place, cast } from './helpers/cardScenario';
import { runCommand } from './helpers/domainFlowHarness';

it.each([
    [3700,2,{}],[3702,1,{}],[3703,2,{火焰:-2}],[3708,2,{风力:-3}],
    [3709,1,{火焰:-2,霜冻:-2,闪电:-2}],[3711,2,{霜冻:-2}],[3712,0,{}],[3721,1,{}],
] as const)('装备 %i 的护甲和元素抗性只作用于穿戴者', (card,armor,expected)=>{
    const s=prepared(1700);
    place(s,'item',card,'1');
    expect(resolveMageWarsMageEquipmentArmor(s.core,'0')).toBe(0);
    expect(resolveMageWarsMageEquipmentArmor(s.core,'1')).toBe(armor);
    const attackOrTraitLine=resolveMageWarsMageEquipmentTraitText(s.core,'1');
    for(const type of ['火焰','霜冻','闪电','风力'] as const){
        const mod=(expected as Record<string,number>)[type]??0;
        expect(resolveMageWarsDamageTypeAdjustment([type],{attackOrTraitLine})).toMatchObject({
            attackDiceModifier:mod,effectDieModifier:mod,
        });
    }
});

it.each([1700,1701])('FAQ 9、规则 46 猎鹰之眼与塑火指环对 %i 的攻击骰和效果骰分开判定',card=>{
    const s=prepared(card);
    place(s,'eye',1822,'0',{anchoredToPlayerId:'0',revealed:true});
    place(s,'ring',3719,'0');
    const r=cast(s,card===1701?{targetZoneId:'a3'}:{targetPlayerId:'1'});
    expect(r.success,r.error).toBe(true);
    const hit=r.events.find(e=>e.type===E.SPELL_ATTACK_ROLLED && (e.payload as {targetPlayerId?:string}).targetPlayerId==='1');
    expect(hit?.payload).toMatchObject({diceResults:Array(card===1700?8:5).fill(1),effectDieResult:3});
});

it.each(['spell','staff','basic'])('法师的死亡印记奖励不因从 %s 改换攻击来源重复结算',first=>{
    const s=prepared(1700);
    place(s,'mark',1826,'0',{anchoredToPlayerId:'1',revealed:true});
    place(s,'staff',3704,'0',{combatProfilesSource:'config'});
    const targetPlayerId='1';
    for(const [i,source] of [first,...['spell','staff','basic'].filter(k=>k!==first)].entries()){
        const before=s.core.players['1'].damage;
        s.core.players['0'].actionReady=true;
        const r=source==='spell'?cast(s,{targetPlayerId}):source==='staff'
            ? runCommand(s,{type:C.DECLARE_EQUIPMENT_ATTACK,playerId:'0',
                payload:{equipmentObjectId:'staff',attackProfileId:'attack-0',targetPlayerId}})
            : runCommand(s,{type:C.DECLARE_ATTACK,playerId:'0',payload:{targetPlayerId}});
        expect(r.success,r.error).toBe(true);
        const base=source==='spell'?6:source==='staff'?4:3;
        expect(r.state.core.players['1'].damage-before,source).toBe(base+Number(i===0));
        s.core=r.state.core;
    }
    expect(s.core.objects.mark.deathMarkAttackerObjectIdsThisRound).toEqual(['0']);
});
