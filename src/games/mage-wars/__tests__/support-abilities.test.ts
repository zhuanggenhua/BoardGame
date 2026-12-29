import { it, expect, describe } from 'vitest';
import { prepared, place } from './helpers/cardScenario';
import { runCommand, withPlayerInZone } from './helpers/domainFlowHarness';
import { MAGE_WARS_COMMANDS as CMD } from '../domain';
import { MAGE_WARS_OBJECT_ABILITY_IDS as A } from '../domain/ids';
import { resolveMageWarsMageEquipmentArmor } from '../domain/damageRules';
import { resolveMageWarsMageMeleeModifier } from '../domain/spellRules';
import { buildMageWarsObjectAbilityActivationOpportunity } from '../domain/objectAbilityRuntime';

describe('治疗与神殿必须能直接选择法师', () => {
    it.each(['armor-bonus','melee-bonus','heal'] as const)('2219 远处法师可选 %s，三种能力共用标记', mode => {
        const state = prepared(3410);
        place(state,'hand',2219,'0',{anchoredToZoneId:'d1',zoneId:'d1'});
        state.core.players['0'].damage=2;
        const source = {objectId:'hand',abilityId:A.BINSARA_HAND};
        const choices=buildMageWarsObjectAbilityActivationOpportunity({state,playerId:'0',...source,timestamp:2});
        expect(choices?.choice?.candidates.filter(c=>!c.disabled && c.value?.targetPlayerId==='0').map(c=>c.value?.mode).sort())
            .toEqual(['armor-bonus','heal','melee-bonus']);
        const cmd={type:CMD.USE_ARENA_OBJECT_ABILITY,playerId:'0',payload:{...source,manaCost:0,targetPlayerId:'0',mode}} as const;
        const r=runCommand(state,cmd);
        expect(r.success,r.error).toBe(true);
        const core=r.state.core;
        expect(core.players['0'].damage).toBe(mode==='heal'?1:2);
        expect(resolveMageWarsMageEquipmentArmor(core,'0')).toBe(mode==='armor-bonus'?1:0);
        expect(resolveMageWarsMageMeleeModifier(core,core.players['0'])).toBe(mode==='melee-bonus'?1:0);
        expect(runCommand(r.state,cmd).success).toBe(false);
    });
    it.each([2811,2907])('%s 治疗法师，只有牧师受距离限制且天使在治疗后牺牲', id => {
        const state = prepared(3410);
        place(state,'healer',id);
        state.core.players['1'].damage=14;
        const cmd={type:CMD.USE_ARENA_OBJECT_ABILITY,playerId:'0',payload:{objectId:'healer',manaCost:0,targetPlayerId:'1',
            abilityId:id===2811?A.ASYRAN_CLERIC_HEALING_LIGHT:A.GREY_ANGEL_REDEMPTION_SACRIFICE}} as const;
        const far=runCommand({...state,core:withPlayerInZone(state.core,'1','d1')},cmd);
        expect(far.success).toBe(id===2907);
        const r=runCommand(state,cmd);
        expect(r.success,r.error).toBe(true);
        expect(r.state.core.players['1'].damage).toBe(id===2811?12:2);
        if(id===2907) expect(r.state.core.objects.healer).toBeUndefined();
        else expect(r.state.core.objects.healer.actionReady).toBe(false);
    });
});
