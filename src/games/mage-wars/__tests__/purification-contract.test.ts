import { describe, it, expect } from 'vitest';
import { cast, prepared, place, respond } from './helpers/cardScenario';
import { STATUS_TOKEN_IDS } from '../domain/ids';
import { requireMageWarsStatusTokenFromConfig } from '../data/configPackage';

describe('净化和法师绑定费用', () => {
    it.each([3606,3419])('驱散 %i 对法师身上的犀牛兽皮须支付 2+2+1', id => {
        const s = prepared(id);
        place(s,'ward',1917,'1',{anchoredToPlayerId:'1',revealed:true});
        const payload = {targetObjectId:'ward',manaCost:5};
        expect(cast(s,{...payload,manaCost:4}).error).toBe('manaCostMismatch');
        const r = cast(s,payload);
        expect(r.success,r.error).toBe(true);
        expect(r.state.core.objects.ward).toBeUndefined();
    });

    it('结界窃取分别算原宿主和新宿主的展示费', () => {
        const s = prepared(3409);
        place(s,'animal',2819,'1');
        place(s,'ward',1917,'1',{anchoredToObjectId:'animal',revealed:true});
        const r = cast(s,{targetObjectId:'ward',newTargetPlayerId:'0',manaCost:9});
        expect(r.success,r.error).toBe(true);
        expect(r.state.core.objects.ward).toMatchObject({anchoredToPlayerId:'0',ownerId:'0'});
    });

    it('魔法净化只摧毁目标法师的所有结界', () => {
        const s = prepared(3420);
        place(s,'visible',1917,'0',{anchoredToPlayerId:'0',revealed:true});
        place(s,'hidden',1800,'1',{anchoredToPlayerId:'0',revealed:false});
        place(s,'other',1917,'1',{anchoredToPlayerId:'1',revealed:true});
        place(s,'belt',3707);
        const attempt = cast(s,{targetPlayerId:'0'});
        expect(attempt.success,attempt.error).toBe(true);
        const r = respond(attempt.state, 'pass');
        expect(r.success,r.error).toBe(true);
        expect(Object.keys(r.state.core.objects).sort()).toEqual(['belt','other']);
    });

    it('毒素净化移除指定数量状态和可见毒素结界，保留其他结界', () => {
        const s = prepared(3418);
        const rot = STATUS_TOKEN_IDS.ROT;
        s.core.players['0'].statusTokens[rot] = 2;
        place(s,'poison',1820,'1',{anchoredToPlayerId:'0',revealed:true});
        place(s,'other',1917,'0',{anchoredToPlayerId:'0',revealed:true});
        const manaCost = 8 + requireMageWarsStatusTokenFromConfig(rot).removalCost!;
        const payload = {targetPlayerId:'0',statusTokenIds:[rot],statusTokenAmounts:{[rot]:1},manaCost, selectedEnchantmentObjectIds:['poison']};
        expect(cast(s,{...payload, selectedEnchantmentObjectIds:['other']}).error).toBe('invalidToxinEnchantment');
        const r = cast(s,payload);
        expect(r.success,r.error).toBe(true);
        expect(r.state.core.players['0'].statusTokens[rot]).toBe(1);
        expect(r.state.core.objects.poison).toBeUndefined();
        expect(r.state.core.objects.other).toBeDefined();
    });
});
