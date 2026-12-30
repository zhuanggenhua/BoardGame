import { getCurrentPrompt } from './helpers/domainFlowHarness';
import { expect, it } from 'vitest';
import { prepared, cast, respond } from './helpers/cardScenario';
import { getPromptOptions } from './helpers/domainFlowHarness';
import { getMageWarsAvailableSpellbookCopyCount as remaining } from '../domain/spellbook';
import { reduceEvent } from '../domain/reducer';
import { MAGE_WARS_EVENTS as E } from '../domain/events';
import { applyPlayerViewToState } from '../../../engine/ai/playerView';
import { engineConfig } from '../game';

it.each([[3716,1700,1701],[3725,3402,3417]])('%i 受赠者在自己的书内选择，法杖与绑定牌分属两人', (wand,id,inHand)=>{
    const s=prepared(wand);
    Object.assign(s.core.players['1'],{
        spellbookEntries:[1700,1701,3402,3417].map(spellCardId=>({spellCardId,count:1})),
        preparedSpellCardIds:[inHand],preparedSpellSlots:1,
    });
    const result=cast(s,{targetPlayerId:'1'});
    expect(result.success,result.error).toBe(true);
    expect(getCurrentPrompt(result.state)?.playerId).toBe('1');
    expect(getPromptOptions(result.state).map(o=>o.id).sort()).toEqual(['bind:'+id,'skip']);
    const saved=JSON.parse(JSON.stringify(result.state));
    const object=Object.values(result.state.core.objects).find(o=>o.sourceSpellCardId===wand)!;
    expect(respond(saved,'bind:'+id,'0').success).toBe(false);
    expect(respond(saved,'bind:'+inHand).success).toBe(false);
    const skipped=respond(saved,'skip');
    expect(skipped.success,skipped.error).toBe(true);
    expect(skipped.state.core.objects[object.id].boundSpellCardId).toBeUndefined();
    const bound=respond(saved,'bind:'+id);
    expect(bound.success,bound.error).toBe(true);
    expect(bound.state.core.objects[object.id]).toMatchObject({cardOwnerId:'0',ownerId:'1',boundSpellCardId:id});
    expect(remaining(bound.state.core,'1',id)).toBe(0);
    for (const viewer of ['0',null]) for (const state of [result.state,bound.state]) {
        const view = applyPlayerViewToState(engineConfig,state,viewer);
        expect(JSON.stringify(view)).not.toContain('bind:'+id);
        expect(JSON.stringify(view)).not.toContain('"boundSpellCardId":'+id);
        expect(JSON.stringify(view)).not.toContain('"amount":'+id);
    }
    const core=reduceEvent(bound.state.core,{type:E.ARENA_OBJECT_DEFEATED,timestamp:123,
        payload:{objectId:object.id,ownerId:'1',spellCardId:3605,sourceAbilityId:'mw.spell.3605'}});
    expect(core.players['0'].discardSpellCardIds).toEqual([wand]);
    expect(core.players['1'].discardSpellCardIds).toEqual([id]);
});
