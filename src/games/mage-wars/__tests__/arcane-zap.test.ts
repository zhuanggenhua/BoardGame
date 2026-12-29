import { expect, it } from 'vitest';
import { prepared, place, cast, respond } from './helpers/cardScenario';
import { MAGE_IDS } from '../domain/ids';
import { ARCANE_ZAP, getMageWarsSpellCardsFromConfig } from '../data/configPackage';
import { getMageWarsSpellbookCopyLimitForCard } from '../domain/spellbookBuilder';
import { buildMageWarsAiLegalActions } from '../ai';

it.each([false,true])('天生攻击不入书、不占准备位、只用一次，可选普通行动 %s',useMageAction=>{
    const s=prepared(1700);
    const spellCardId=ARCANE_ZAP;
    expect(getMageWarsSpellCardsFromConfig().some(c=>c.spellCardId===spellCardId)).toBe(false);
    expect(getMageWarsSpellbookCopyLimitForCard(spellCardId)).toBe(0);
    expect(buildMageWarsAiLegalActions({state:s,playerId:'0'}).some(a=>a.commands.some(c=>
        (c.payload as {spellCardId?:number})?.spellCardId===spellCardId))).toBe(true);
    const r=cast(s,{spellCardId,manaCost:1,targetPlayerId:'1',useMageAction});
    expect(r.success,r.error).toBe(true);
    expect(r.state.core.players['0']).toMatchObject({mana:59,preparedSpellCardIds:[1700],discardSpellCardIds:[],
        actionReady:!useMageAction,quickcastReady:useMageAction});
    expect(r.state.core.players['1'].damage).toBe(3);
    expect(cast(r.state,{spellCardId,manaCost:1,targetPlayerId:'1'}).success).toBe(false);
    const other=prepared(1700,MAGE_IDS.WARLOCK_APPRENTICE);
    expect(cast(other,{spellCardId,manaCost:1,targetPlayerId:'1'}).success).toBe(false);
});
it('厄运退费，不产生实体牌或恢复本轮奥法电击次数',()=>{
    const s=prepared(1700);
    place(s,'jinx',1825,'1',{revealed:false,anchoredToPlayerId:'0'});
    const first=cast(s,{spellCardId:ARCANE_ZAP,manaCost:1,targetPlayerId:'1'});
    expect(first.success,first.error).toBe(true);
    const r=respond(first.state,'reveal');
    expect(r.success,r.error).toBe(true);
    expect(r.state.core.players['0']).toMatchObject({mana:60,preparedSpellCardIds:[1700],discardSpellCardIds:[],zapRound:1});
    expect(r.state.core.players['1'].damage).toBe(0);
});
