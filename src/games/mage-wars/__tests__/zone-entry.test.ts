import { getCurrentPrompt as readCurrentMageWarsPrompt } from './helpers/domainFlowHarness';
import { expect, it, describe } from 'vitest';
import { prepared, cast, place, respond } from './helpers/cardScenario';
import { runCommand } from './helpers/domainFlowHarness';
import { MAGE_WARS_COMMANDS as CMD } from '../domain';
import { moveArenaOccupant } from '../domain/utils';

function trapped(id: number) {
    const s = prepared(3410);
    s.core = moveArenaOccupant(s.core,'1',s.core.players['1'].mageZoneId,'d1');
    s.core.players['1'].mageZoneId = 'd1';
    s.core.players['1'].mana = 10;
    place(s,'trap',id,'1',{anchoredToZoneId:'a2',zoneId:'a2',revealed:false});
    place(s,'pain',1807,'1',{anchoredToPlayerId:'0',revealed:true});
    return s;
}
describe('陷阱关注进入区域，剧痛锁链只关注移动行动', () => {
    it.each(['pay','decline-payment'])('法师移动进入狱火陷阱，控制者选择 %s', option => {
        const s = trapped(1823);
        const move = runCommand(s,{type:CMD.MOVE_MAGE,playerId:'0',payload:{toZoneId:'a2'}});
        expect(move.state.core.players['0'].damage).toBe(1);
        const r = respond(move.state, option);
        expect(r.success,r.error).toBe(true);
        expect(r.state.core.players['0'].damage).toBe(option==='pay'?5:1);
        expect(r.state.core.players['1'].mana).toBe(option==='pay'?8:10);
        expect(r.state.core.objects.trap).toBeUndefined();
    });
    it('法师被传送进入传送陷阱，能再次传送，锁链两次都不扣血', () => {
        const s = trapped(1907);
        const move = cast(s,{targetPlayerId:'0',targetZoneId:'a2',manaCost:3});
        expect(readCurrentMageWarsPrompt(move.state)?.playerId).toBe('1');
        const r = respond(move.state,'zone-a1');
        expect(r.success,r.error).toBe(true);
        expect(r.state.core.players['0']).toMatchObject({damage:0,mageZoneId:'a1'});
        expect(r.state.core.objects.pain.zoneId).toBe('a1');
        expect(r.state.core.objects.trap).toBeUndefined();
    });
    it('推斥进区会触发陷阱，不触发锁链', () => {
        const s = trapped(1907);
        s.core.players['0'].preparedSpellCardIds=[3425];
        s.core.players['0'].spellbookEntries=[{spellCardId:3425,count:1}];
        const push = cast(s,{targetPlayerId:'0',pushToZoneId:'a2'});
        expect(push.success,push.error).toBe(true);
        expect(readCurrentMageWarsPrompt(push.state)?.playerId).toBe('1');
        const r = respond(push.state,'decline-payment');
        expect(r.state.core.players['0']).toMatchObject({damage:0,mageZoneId:'a2'});
        expect(r.state.core.objects.trap).toBeUndefined();
    });
});

it.each(['fire','teleport'])('第22页 同区陷阱由控制者选择先结算 %s，剧痛锁链只结算一次',first=>{
    const s=trapped(1823);
    place(s,'warp',1907,'1',{anchoredToZoneId:'a2',zoneId:'a2',revealed:false});
    const move=runCommand(s,{type:CMD.MOVE_MAGE,playerId:'0',payload:{toZoneId:'a2'}});
    expect(move.state.core.players['0'].damage).toBe(1);
    expect(readCurrentMageWarsPrompt(move.state)?.playerId).toBe('1');
    const choice=respond(move.state,first==='fire'?'first:trap':'first:warp');
    expect(choice.success,choice.error).toBe(true);
    const paid=first==='fire'?respond(choice.state,'pay'):choice;
    expect(paid.success,paid.error).toBe(true);
    const r=respond(paid.state,'zone-a1');
    expect(r.success,r.error).toBe(true);
    expect(r.state.core.players['0']).toMatchObject({mageZoneId:'a1',damage:first==='fire'?5:1});
    expect(r.state.core.players['1'].mana).toBe(first==='fire'?6:8);
    expect(r.state.core.objects.trap).toBeUndefined();
    expect(r.state.core.objects.warp).toBeUndefined();
    expect(r.state.core.pendingTraps).toBeUndefined();
    expect(readCurrentMageWarsPrompt(r.state)).toBeFalsy();
});
