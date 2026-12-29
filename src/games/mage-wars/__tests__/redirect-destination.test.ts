import { expect, it } from 'vitest';
import { prepared, cast, respond, place } from './helpers/cardScenario';

function reflected(card:number, mana:number, wall=false) {
    const s=prepared(card);
    if (wall) s.core.walls=cast(prepared(2500),{targetWallEdgeId:'a3-b3'}).state.core.walls;
    s.core.players['1'].mana=mana;
    place(s,'reverse',1905,'1',{anchoredToPlayerId:'1',revealed:false});
    const r=cast(s,{targetPlayerId:'1',manaCost:3,...(card===3410?{targetZoneId:'a2' as const}:{pushToZoneId:'a2' as const})});
    expect(r.success,r.error).toBe(true);
    expect(r.state.sys.responseWindow.current?.windowType).toBe('spell-redirect');
    return r.state;
}

it.each([3425,3523])('逆转 %i 重新指定推移方向，穿越火墙补 3 法力',card=>{
    const s=reflected(card,8,true);
    expect(respond(s,'redirect:c3').success).toBe(false);
    const r=respond(s,'redirect:b3');
    expect(r.success,r.error).toBe(true);
    expect(r.state.core.players['0']).toMatchObject({mageZoneId:'b3',mana:57});
    expect(r.state.core.players['1']).toMatchObject({mageZoneId:'a3',mana:0});
});
it('逆转传送可以选择两格外落点，补差额，没有原落点残留',()=>{
    const s=reflected(3410,8);
    expect(respond(s,'redirect:d3').success).toBe(false);
    const r=respond(s,'redirect:c3');
    expect(r.success,r.error).toBe(true);
    expect(r.state.core.players['0']).toMatchObject({mageZoneId:'c3',mana:57});
    expect(r.state.core.players['1']).toMatchObject({mageZoneId:'a3',mana:0});
});
it('逆转支付得起展示费用但不能补差时，仍可取消',()=>{
    const s=reflected(3425,5,true);
    expect(respond(s,'redirect:b3').success).toBe(false);
    const r=respond(s,'redirect:cancel');
    expect(r.success,r.error).toBe(true);
    expect(r.state.core.players['0']).toMatchObject({mageZoneId:'a3',mana:57,discardSpellCardIds:[3425]});
    expect(r.state.core.players['1']).toMatchObject({mageZoneId:'a3',mana:0});
});
