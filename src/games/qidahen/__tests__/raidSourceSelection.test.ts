import { describe, expect, it, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useArmyOrders } from '../ui/useArmyOrders';
import { createSeededRandom } from '../../../engine';
import { QidahenDomain } from '../domain';
import { buildQidahenTutorialSetupData } from '../tutorialSetup';
import { getExplicitRaidTargetAction, getQidahenRaidSourceCandidateIds } from '../domain/pendingTargetActionBuilder';
import { reduceQidahenRegionSelected } from '../domain/regionSelectionReducer';
import { resolveQidahenPreviewActionConfirmedEvent, resolveQidahenPreviewActionCancelledEvent } from '../domain/previewActionReducer';
import { getQidahenMapSelectionCandidateIds } from '../ui/mapSelectionCandidates';

// 本文件只验证大明行动窗口内的合法选择；完整开局顺位由年度自然链验证。
const opening = () => ({ ...QidahenDomain.setup(['0','1','2'], createSeededRandom('81'), buildQidahenTutorialSetupData('basic-opening', true)!.setupData), currentPlayer: '0' });
const preview = () => resolveQidahenPreviewActionConfirmedEvent(opening(), { type: 'PREVIEW_ACTION_CONFIRMED', timestamp: 1, payload: { playerId: '0', actionId: 'raid' } });
describe('突袭的军源与目标属于玩家决定', () => {
    it('先显示己方军源，未选来源不能通过目标反推军队', () => {
        const core=preview();
        const ids=getQidahenMapSelectionCandidateIds(core, {raidPreview:true,regularTroopPlacement:false,actionCandidateIds:[]});
        expect(ids).toContain('city-region-15');
        expect(ids).not.toContain('city-region-7');
        expect(getExplicitRaidTargetAction({...core,explicitRegionId:'city-region-7'}, 'ming')).toBeNull();
        expect(reduceQidahenRegionSelected(core,'city-region-7',2).regionFocusState.lockedSourceRegionId).toBeNull();
    });
    it('明确选择辽北后，只能从辽北进攻叶赫；重选军源清掉目标', () => {
        let core=reduceQidahenRegionSelected(preview(),'city-region-15',2);
        expect(core.regionFocusState.lockedSourceRegionId).toBe('city-region-15');
        expect(core.explicitRegionId).toBeNull();
        core=reduceQidahenRegionSelected(core,'city-region-7',3);
        expect(getExplicitRaidTargetAction(core,'ming')).toMatchObject({sourceRegionId:'city-region-15',targetRegionId:'city-region-7'});
        core=reduceQidahenRegionSelected(core,getQidahenRaidSourceCandidateIds(core)[0]!,4);
        expect(core.explicitRegionId).toBeNull();
    });
    it('点兵和点目标只预览，按服务端确认顺序转交选择，不会擅自支付或重发',()=>{
        const select=vi.fn(), cancel=vi.fn(), choose=vi.fn();
        const menu={canAct:true,step:'menu',choose,handOptions:[{id:'order',value:{actionId:'raid'}}]} as unknown as Parameters<typeof useArmyOrders>[1];
        const first=opening();
        const hook=renderHook(({core,open})=>useArmyOrders(core,{...menu,canAct:!open},true,open,select,cancel),
            {initialProps:{core:first,open:false}});
        act(()=>hook.result.current.choose('city-region-7'));
        expect(hook.result.current.source).toBeNull();
        act(()=>hook.result.current.choose('city-region-15'));
        expect(hook.result.current.targets).toContain('city-region-7');
        act(()=>hook.result.current.dismiss());
        expect(hook.result.current.targets).toEqual([]);
        expect(choose).not.toHaveBeenCalled();
        act(()=>hook.result.current.choose('city-region-15'));
        act(()=>hook.result.current.choose('city-region-7'));
        expect(choose.mock.calls).toEqual([['order']]);
        expect(select).not.toHaveBeenCalled();
        const core=preview();
        hook.rerender({core,open:true});
        hook.rerender({core:{...core},open:true});
        expect(select.mock.calls).toEqual([['city-region-15']]);
        const locked=reduceQidahenRegionSelected(core,'city-region-15',2);
        hook.rerender({core:locked,open:true});
        hook.rerender({core:{...locked},open:true});
        expect(select.mock.calls).toEqual([['city-region-15'],['city-region-7']]);
        hook.unmount();
    });
    it('取消后不残留来源，下一次必须重新选择', () => {
        const core=reduceQidahenRegionSelected(preview(),'city-region-15',2);
        const cancelled=resolveQidahenPreviewActionCancelledEvent(core,{type:'PREVIEW_ACTION_CANCELLED',timestamp:3,payload:{playerId:'0'}});
        expect(cancelled.regionFocusState.lockedSourceRegionId).toBeNull();
    });
});
