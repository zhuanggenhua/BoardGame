import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { INTERACTION_COMMANDS } from '../../../engine/systems/InteractionSystem';
import { createQidahenChoiceRequestInteraction } from '../domain/choiceRequestInteractionBuilder';
import {
    QIDAHEN_SUPPLY_SOURCE, QIDAHEN_EVENT_CHARACTER_TARGET_INTERACTION_SOURCE_ID,
    QIDAHEN_EVENT_OPPONENT_HAND_CHOICE_INTERACTION_SOURCE_ID, QIDAHEN_OPEN_GATE_SURRENDER_INTERACTION_SOURCE_ID,
    QIDAHEN_RAID_AND_AMBUSH_INTERACTION_SOURCE_ID, QIDAHEN_FEIGNED_RETREAT_INTERACTION_SOURCE_ID,
} from '../domain/interactionSources';
import { useFieldDecision } from '../ui/useFieldDecision';
import { useQidahenTurnInput } from '../ui/useQidahenTurnInput';
import { mingTurn } from './helpers/paymentSelectionHarness';
import { start, move, choose } from './helpers/turnPipeline';

describe('七大恨决策输入', () => {
    it.each([
        QIDAHEN_SUPPLY_SOURCE, QIDAHEN_EVENT_CHARACTER_TARGET_INTERACTION_SOURCE_ID,
        QIDAHEN_EVENT_OPPONENT_HAND_CHOICE_INTERACTION_SOURCE_ID, QIDAHEN_OPEN_GATE_SURRENDER_INTERACTION_SOURCE_ID,
        QIDAHEN_RAID_AND_AMBUSH_INTERACTION_SOURCE_ID, QIDAHEN_FEIGNED_RETREAT_INTERACTION_SOURCE_ID,
    ])('%s 只向应答席展示候选，不代选，不跨请求保留草稿', sourceId => {
        const core = mingTurn();
        const dispatch = vi.fn();
        const current = createQidahenChoiceRequestInteraction({
            sourceId, requestId: 'first', playerId:'1', title:'选择',
            candidates: ['a','b','c'].map(id=>({id,label:id,value:id,disabled:id==='c'})),
        });
        const hook = renderHook(({seat,id})=>useFieldDecision(core,{...current,id},seat,dispatch),
            {initialProps:{seat:'0',id:'first'}});
        expect(hook.result.current).toBeNull();
        hook.rerender({seat:'1',id:'first'});
        act(()=>hook.result.current!.confirm());
        act(()=>hook.result.current!.toggle('c'));
        expect(hook.result.current!.canConfirm).toBe(false);
        act(()=>hook.result.current!.toggle('a'));
        act(()=>hook.result.current!.toggle('b'));
        expect(hook.result.current!.selected).toEqual(['b']);
        expect(dispatch).not.toHaveBeenCalled();
        act(()=>hook.result.current!.confirm());
        expect(dispatch).toHaveBeenCalledWith(INTERACTION_COMMANDS.RESPOND, {interactionId:'first',optionId:'b'});
        hook.rerender({seat:'1',id:'second'});
        expect(hook.result.current!.selected).toEqual([]);
        hook.unmount();
    });

    it('外交预览按本次关系变更显示，撤选不改变规则状态', () => {
        const core = mingTurn();
        core.actionWheelPosition='wheel-hire';
        const state = choose(move(start(core)), 'diplomacy');
        const dispatch = vi.fn();
        const hook = renderHook(()=>useQidahenTurnInput(state,'0',dispatch,false));
        const region = state.core.regions.find(r=>r.id==='city-region-26')!;
        act(()=>hook.result.current.selectRegion(region.id));
        expect(hook.result.current.diplomacy?.preview).toMatchObject({name:region.name,before:'中立',after:'大明友好',losses:0});
        act(()=>hook.result.current.clear());
        expect(hook.result.current.diplomacy?.preview).toBeNull();
        expect(region.diplomacyMarkerFaction).toBeNull();
        expect(dispatch).not.toHaveBeenCalled();
        hook.unmount();
    });
});
