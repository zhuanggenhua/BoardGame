import { it, expect } from 'vitest';
import { QIDAHEN_COMMANDS } from '../domain/commands';
import { drawQidahenKoreaCards } from '../domain/koreaCardState';
import { buildQidahenActionWindowEntryState } from '../domain/actionWindowEntryState';
import { resolveQidahenHandInteraction } from '../ui/handInteractionView';
import { apply, factionHandCards, mingTurn, setFactionCharactersInPlay } from './helpers/paymentSelectionHarness';

it('后金以一张封贡敕书付足联姻诱降，撤选后不能提交', () => {
    const core = mingTurn();
    const state = {...core, ...buildQidahenActionWindowEntryState('jin', {selectedRegionId:'city-region-15-liaodong'}),
        currentPlayer:core.factions.jin.playerId};
    const [edict] = factionHandCards(state,'jin');
    Object.assign(edict,{label:'封贡敕书',cardDefId:'qidahen-atlas05-1633-tribute-edict',cardKind:'event',armamentId:null});
    const preview = apply(state,{type:QIDAHEN_COMMANDS.CONFIRM_PREVIEW_ACTION,playerId:state.currentPlayer,
        payload:{actionId:'marriage-subjugation'}});
    const toggle = {type:QIDAHEN_COMMANDS.SELECT_PAYMENT_CARD,playerId:state.currentPlayer,payload:{cardId:edict.id}} as const;
    const paid = apply(preview,toggle);
    expect(resolveQidahenHandInteraction(paid,true,null,[])).toMatchObject({canConfirm:true,selectedCount:2,selectedCardLabels:['封贡敕书']});
    expect(resolveQidahenHandInteraction(apply(paid,toggle),true,null,[])?.canConfirm).toBe(false);
});

it.each([
    ['反间计', 'qidahen-atlas05-1600-counter-spy-plot', 2],
    ['封贡敕书', 'qidahen-atlas05-1633-tribute-edict', 1],
] as const)('%s 使用排在主牌前面的朝鲜事件牌支付，费用归朝鲜，主牌按所选事件结算', (label, cardDefId, cost) => {
    const core = mingTurn();
    const korea = core.koreaDrawPile.find(card => card.cardDefId === 'qidahen-korea-1703')!;
    const state = drawQidahenKoreaCards({...core, koreaDrawPile:[korea,...core.koreaDrawPile.filter(c=>c!==korea)]}, 'ming', 1);
    const [source, other] = factionHandCards(state, 'ming');
    Object.assign(source,{label,cardDefId,cardKind:'event',armamentId:null});
    state.handCards = [...state.handCards.filter(c => c.id !== source.id), source];
    setFactionCharactersInPlay(state, 'jin', ['jin-eidu']);
    let paid = apply(state, {type: QIDAHEN_COMMANDS.CONFIRM_PREVIEW_ACTION, playerId:'0',
        payload:{actionId:'play-event-card',sourceHandCardId:source.id}});
    for (const cardId of [korea.id,other.id].slice(0,cost)) {
        expect(resolveQidahenHandInteraction(paid,true,null,[])?.canConfirm).toBe(false);
        paid = apply(paid,{type:QIDAHEN_COMMANDS.SELECT_PAYMENT_CARD,playerId:'0',payload:{cardId}});
    }
    expect(resolveQidahenHandInteraction(paid,true,null,[])?.canConfirm).toBe(true);
    const waiting = apply(paid,{type:QIDAHEN_COMMANDS.EXECUTE_SELECTED_ACTION,playerId:'0',payload:{}});
    const result = cost===2
        ? apply(waiting,{type:QIDAHEN_COMMANDS.RESOLVE_EVENT_CHARACTER_TARGET,playerId:'0',payload:{choiceId:'jin:jin-eidu'}})
        : apply(apply(waiting,{type:QIDAHEN_COMMANDS.RESOLVE_EVENT_OPPONENT_HAND_CHOICE,playerId:'0',payload:{choiceId:'jin'}}),
            {type:QIDAHEN_COMMANDS.RESOLVE_EVENT_OPPONENT_HAND_CHOICE,playerId:'2',payload:{choiceId:'drive-tiger'}});
    expect(result.koreaDiscardPile.at(-1)?.id).toBe(korea.id);
    expect(result.koreaDiscardCount).toBe(state.koreaDiscardCount+1);
    expect(result.factions.ming.discardPile.slice(state.factions.ming.discardPile.length).map(c=>c.id))
        .toEqual(cost===2?[other.id]:[]);
    expect(result.factions.ming.handCount).toBe(state.factions.ming.handCount-cost-1);
    expect(result.factions.jin.discardPile.some(c=>c.id===source.id)).toBe(cost===1);
    if(cost===2)expect(result.factions.jin.characters.find(c=>c.id==='jin-eidu')?.removedFromGame).toBe(true);
});

it.each([
    ['qidahen-atlas05-1608-mongol-drought','city-region-14'],
    ['qidahen-atlas05-1637-mongol-drought-alt','city-region-14'],
    ['qidahen-atlas05-1613-northeast-drought','city-region-13'],
    ['qidahen-atlas05-1631-northeast-army','city-region-13'],
] as const)('%s 付款不能沿用旧目标，玩家点合法区才可执行，新年不能确认',(cardDefId,regionId)=>{
    const core=mingTurn();
    const [source]=factionHandCards(core,'ming');
    Object.assign(source,{cardDefId,cardKind:'event',armamentId:null});
    const preview=apply({...core,explicitRegionId:regionId,selectedRegionId:regionId,actionWheelPosition:'wheel-midyear'},
        {type:QIDAHEN_COMMANDS.CONFIRM_PREVIEW_ACTION,playerId:'0',payload:{actionId:'play-event-card',sourceHandCardId:source.id}});
    const can=(s:typeof core)=>resolveQidahenHandInteraction(s,true,null,[])?.canConfirm;
    expect(can(preview)).toBe(false);
    const choose=(id:string)=>apply(preview,{type:QIDAHEN_COMMANDS.SELECT_REGION,playerId:'0',payload:{regionId:id}});
    expect(can(choose('song-jin'))).toBe(false);
    const picked=choose(regionId);
    expect(can(picked)).toBe(true);
    expect(can({...picked,actionWheelPosition:'wheel-new-year'})).toBe(false);
});
