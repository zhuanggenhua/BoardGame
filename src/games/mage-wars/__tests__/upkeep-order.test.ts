import { getCurrentPrompt as readCurrentMageWarsPrompt } from './helpers/domainFlowHarness';
import { expect,it } from 'vitest';
import { FLOW_COMMANDS } from '../../../engine/systems/FlowSystem';
import { INTERACTION_COMMANDS } from '../../../engine/systems/InteractionSystem';
import { MAGE_IDS, STATUS_TOKEN_IDS as S } from '../domain/ids';
import { MAGE_WARS_EVENTS as E } from '../domain/events';
import { prepared,place } from './helpers/cardScenario';
import { fixedRandom,getPromptOptions,runCommand } from './helpers/domainFlowHarness';

it.each(['burn','regenerate'])('规则书第9页 独角兽先选 %s，选择前不掷骰，死亡则不再重生',first=>{
    const s=prepared(3402,MAGE_IDS.BEASTMASTER_APPRENTICE);
    place(s,'unicorn',2814,'1',{life:9,damage:8,statusTokens:{[S.BURN]:1}});
    let rolls=0;
    const random={...fixedRandom,range:()=>{rolls++;return 2}};
    const r=runCommand({...s,sys:{...s.sys,phase:'channel'}},{type:FLOW_COMMANDS.ADVANCE_PHASE,playerId:'0',payload:{}},random);
    expect(r.success,r.error).toBe(true);
    expect(rolls).toBe(0);
    expect(readCurrentMageWarsPrompt(r.state)?.playerId).toBe('1');
    expect(getPromptOptions(r.state).map(o=>o.id)).toEqual(expect.arrayContaining(['regenerate/unicorn/','burn/unicorn/']));
    const saved=JSON.parse(JSON.stringify(r.state));
    const payload={interactionId:readCurrentMageWarsPrompt(saved)!.id,optionId:first+'/unicorn/'};
    const choose=(playerId:string)=>runCommand(saved,{type:INTERACTION_COMMANDS.RESPOND,playerId,payload},random);
    expect(choose('0').success).toBe(false);
    expect(rolls).toBe(0);
    const resolved=choose('1');
    expect(resolved.success,resolved.error).toBe(true);
    expect(rolls).toBe(1);
    expect(resolved.state.core.pendingUpkeep).toBeUndefined();
    expect(readCurrentMageWarsPrompt(resolved.state)).toBeFalsy();
    if(first==='burn'){
        expect(resolved.state.core.objects.unicorn).toBeUndefined();
        expect(resolved.events.some(e=>e.type===E.ARENA_OBJECT_REGENERATED)).toBe(false);
    }else expect(resolved.state.core.objects.unicorn.damage).toBe(8);
});
