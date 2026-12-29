import { getCurrentPrompt as readCurrentMageWarsPrompt } from './helpers/domainFlowHarness';
import { it, expect } from 'vitest';
import { cast, place, prepared, respond } from './helpers/cardScenario';
import { getPromptOptions } from './helpers/domainFlowHarness';

function battle(card: number, reaction: number) {
    const s = prepared(card);
    s.core.players['1'].mana = 15;
    place(s, 'defense', reaction, '1', { revealed: false, anchoredToPlayerId: '1', combatProfilesSource: 'config' });
    return s;
}
it.each(['reveal','decline-payment'])('1904 攻击法术允许支付或放弃，费用不重复 %s', choice => {
    const first = cast(battle(1700,1904), {targetPlayerId:'1'});
    const result = respond(first.state, choice);
    expect(result.success, result.error).toBe(true);
    const reverse = choice === 'reveal';
    expect(result.state.core.players['0']).toMatchObject({mana:52,damage:reverse?6:0});
    expect(result.state.core.players['1']).toMatchObject({mana:reverse?10:15,damage:reverse?0:6});
    expect(result.state.core.objects.defense).toBeUndefined();
});
it('1904 对继承闪电反转至上一受击者，保留骰数衰减',()=>{
    const s = battle(1703,1904);
    place(s,'first',2819,'1',{life:20,armor:0});
    const first = cast(s,{targetObjectId:'first'});
    const jump = respond(first.state,'jump:1','0');
    const result = respond(jump.state,'reveal');
    expect(result.success,result.error).toBe(true);
    expect(result.state.core.objects.first.damage).toBe(9);
    expect(result.state.core.players['0'].damage).toBe(0);
    expect(result.state.core.players['1'].damage).toBe(0);
    expect(respond(result.state,'jump:first','0').success).toBe(false);
    expect(respond(result.state,'stop','0').success).toBe(true);
});
it.each(['reveal','pass'])('1806 法术回避 %s', choice=>{
    const first = cast(battle(1703,1806),{targetPlayerId:'1'});
    let result = respond(first.state,choice);
    expect(result.success,result.error).toBe(true);
    if (choice==='reveal') {
        result = respond(result.state,getPromptOptions(result.state)[0].id);
        expect(result.success,result.error).toBe(true);
        expect(readCurrentMageWarsPrompt(result.state)).toBeFalsy();
    }
    expect(result.state.core.players['1']).toMatchObject(choice==='reveal'?{mana:13,damage:0}:{mana:15,damage:5});
    expect(result.state.core.objects.defense).toBeUndefined();
});
