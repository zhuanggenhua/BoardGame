import './helpers/i18n';
import { act, render, screen, fireEvent } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { createReplayAdapter } from '../../../engine/adapter';
import { createSimpleChoice, queueInteraction } from '../../../engine/systems/InteractionSystem';
import { FateDominationDomain } from '../domain';
import { FateDominationBoard } from '../Board';
import {fateTokenAsset} from '../data/identityArtwork';
import {FATE_MASTERS,FATE_SERVANTS} from '../data';
import {validate} from '../domain/commands';
import { fateFixtureOpening } from './fixtures/openingIdentities';
const preparedBoardState = (seed: string, playerIds = ['0', '1', '2']) => {
    const adapter = createReplayAdapter(FateDominationDomain, seed);
    let state = adapter.setup(playerIds);
    for (const playerId of playerIds) {
        state = adapter.execute(state, { type: 'ADVANCE_PHASE', playerId, payload: fateFixtureOpening[playerId] }).state;
        expect(state.core.players[playerId].hand).toHaveLength(3);
    }
    expect(state.core.phase).toBe('outpost');
    return state;
};
const withPeerAttack = (state: ReturnType<typeof preparedBoardState>) => {
    const peer = state.core.players['1'];
    peer.activeAttackIds = [peer.hand[0].id];
    return state;
};
it('本人确认准备后不再用选角弹窗遮住前哨之前的牌桌与他席准备', () => {
    const adapter=createReplayAdapter(FateDominationDomain,'confirmed-identity-ui');
    let state=adapter.setup(['0','1','2']);
    state=adapter.execute(state,{type:'ADVANCE_PHASE',playerId:'0',payload:{}}).state;
    expect(state.core.phase).toBe('preparation');
    render(<FateDominationBoard {...({G:state,dispatch:vi.fn(),playerID:'0',isMultiplayer:true,matchData:[]} as never)}/>);
    expect(screen.queryByRole('region',{name:'选择御主与从者'})).toBeNull();
});
it('部署点位点击立即执行一次，不再提供待确认与取消控件',()=>{
    const state=preparedBoardState('deployment-direct-ui');
    const dispatch=vi.fn();
    render(<FateDominationBoard {...({G:state,dispatch,playerID:'0',isMultiplayer:true,matchData:[]} as never)}/>);
    fireEvent.click(screen.getByRole('button',{name:'地点workshop'}));
    expect(dispatch).toHaveBeenCalledExactlyOnceWith('DEPLOY_MASTER',{locationId:'workshop'});
    expect(screen.queryByRole('button',{name:'取消部署'})).toBeNull();
    expect(screen.queryByRole('button',{name:'确认部署至魔术工房'})).toBeNull();
});
vi.mock('../../../contexts/RematchContext', () => ({ useRematch: () => ({ state: { votes: {}, ready: false, revision: 0 }, vote: vi.fn(), registerReset: vi.fn() }) }));
const toastSpies = vi.hoisted(() => ({ warning: vi.fn() }));
vi.mock('../../../contexts/ToastContext', () => ({useToast: () => ({warning:toastSpies.warning})}));
vi.mock('../../../lib/audio/useGameAudio', () => ({ useGameAudio: vi.fn(), playDeniedSound: vi.fn(), playSound: vi.fn() }));
vi.mock('../../../contexts/UndoContext', () => ({ UndoProvider: ({ children }: {
        children: React.ReactNode;
    }) => <>{children}</> }));
vi.mock('../../../components/common/media/OptimizedImage', () => ({ OptimizedImage: ({ src, alt }: {
        src: string;
        alt: string;
    }) => <img src={src} alt={alt}/> }));
vi.mock('../ui/FateMapSurface', () => ({ FateMapSurface: ({ legalLocations, onPawn, onLocation, chariotTargetIds=[],onChariotTarget }: { legalLocations: string[]; onPawn: () => void; onLocation:(id:string)=>void;chariotTargetIds?:string[];onChariotTarget?:(id:string)=>void }) => <div data-testid="shared-map" data-legal-locations={legalLocations.join(',')}><button onClick={onPawn}>本人棋子</button>{legalLocations.map(id=><button key={id} onClick={()=>onLocation(id)}>地点{id}</button>)}{chariotTargetIds.map(id=><button key={id} onClick={()=>onChariotTarget?.(id)}>事件{id}</button>)}</div> }));
vi.mock('../ui/FatePlayerDetail', () => ({ FatePlayerDetail: ({ playerId, onInspect, onClose }: any) => <div data-testid="detail" onKeyDown={event => {if(event.key==='Escape'){event.stopPropagation();onClose();}}}>{playerId}<button onClick={() => onInspect('fate-domination/skills/sc_saber_1','测试卡')}>检视测试卡</button></div> }));
it('正式对局使用新手牌与地图表面，选中席位展开出牌，头像打开该玩家详情', () => {
    const G = withPeerAttack(preparedBoardState('runtime-board', ['0', '1', '2']));
    G.core.phase = 'action';
    G.core.players['0'].locationId = 'miyama';
    const dispatch = vi.fn();
    render(<FateDominationBoard {...({ G, dispatch, playerID: '0', isMultiplayer: true, matchData: [] } as never)}/>);
    expect(screen.getByTestId('shared-map')).toBeTruthy();
    expect(screen.getByTestId('fate-hand-zones')).toBeTruthy();
    const seatAvatar=screen.getByRole('button',{name:'查看玩家 2详情'});
    expect(seatAvatar.querySelector('img')?.getAttribute('src')).toBe(fateTokenAsset(G.core.players['1'].masterId));
    expect(seatAvatar.querySelectorAll('img')).toHaveLength(2);
    fireEvent.pointerEnter(seatAvatar);
    expect(screen.getByLabelText('玩家 2已打出')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '查看玩家 2详情' }));
    expect(screen.getByTestId('detail').textContent).toContain('1');
    fireEvent.click(screen.getByTestId('fate-domination-hand').querySelector('button')!);
    expect(dispatch).not.toHaveBeenCalled();
    expect(screen.getByTestId('fate-play-area').querySelector(`[data-card-id="${G.core.players['0'].hand[0].id}"]`)).toBeTruthy();
});

it('首轮已完成准备的玩家收起选角弹窗，未准备的玩家仍可自行选择', () => {
 const G=createReplayAdapter(FateDominationDomain,'setup-identity-lock-ui').setup(['0','1','2']);
 G.core.phase='preparation';G.core.round=1;G.core.currentPlayerId='0';G.core.phaseCompletedPlayerIds=['0'];
 const dispatch=vi.fn();
 const base={G,dispatch,isMultiplayer:true,matchData:[]};
 const {rerender}=render(<FateDominationBoard {...({...base,playerID:'0'} as never)}/>);
 expect(screen.queryByRole('region',{name:'选择御主与从者'})).toBeNull();
 expect(screen.queryByLabelText('御主')).toBeNull();
 expect(screen.queryByLabelText('从者')).toBeNull();

 // Setup ownership is per player: player 1 may choose while player 0 remains the current turn owner.
 rerender(<FateDominationBoard {...({...base,playerID:'1'} as never)}/>);
 expect(G.core.currentPlayerId).toBe('0');
 expect(screen.queryByTestId('fate-identity-confirmed')).toBeNull();
 expect(screen.getByRole('tab',{name:'御主'})).toBeTruthy();
 expect(screen.getByRole('tab',{name:'从者'})).toBeTruthy();
 expect(screen.queryByRole('combobox')).toBeNull();
 expect((screen.getByTestId('fate-domination-primary-action') as HTMLButtonElement).disabled).toBe(true);
 fireEvent.click(screen.getByTestId(`fate-setup-master-m_waver`));
 expect(dispatch).not.toHaveBeenCalledWith('SELECT_MASTER',expect.anything());
 fireEvent.click(screen.getByRole('tab',{name:'从者',exact:true}));
 expect(screen.getByRole('tab',{name:'从者'}).getAttribute('aria-selected')).toBe('true');
 expect((screen.getByTestId('fate-domination-primary-action') as HTMLButtonElement).disabled).toBe(true);
 fireEvent.click(screen.getByTestId(`fate-setup-servant-${FATE_SERVANTS[1].id}`));
 expect(dispatch).not.toHaveBeenCalledWith('SELECT_SERVANT',expect.anything());
 expect((screen.getByTestId('fate-domination-primary-action') as HTMLButtonElement).disabled).toBe(true);
 const ready = {...G,core:{...G.core,currentPlayerId:'1'}};
 rerender(<FateDominationBoard {...({...base,G:ready,playerID:'1'} as never)}/>);
 fireEvent.click(screen.getByTestId('fate-domination-primary-action'));
 expect(dispatch).toHaveBeenCalledWith('ADVANCE_PHASE',{identities:{masterId:'m_waver',servantId:FATE_SERVANTS[1].id}});
});

it('骑乘由 Board 从技能入口接入内联手牌事务，并在待选时锁住阶段/地图动作', () => {
 const G=preparedBoardState('riding-board-choice', ['0','1','2']);
 G.core.round=4;G.core.phase='action';G.core.currentPlayerId='0';
 const rider=FATE_SERVANTS.find(servant=>servant.trueName==='伊斯坎达尔')!;
 const actor=G.core.players['0'];actor.servantId=rider.id;actor.skills=(rider.skillCards??[]).map((skill,index)=>({...skill,id:`${skill.id}:${index}`}));
 const ridingSkillId=actor.skills.find(skill=>skill.id.startsWith('sc_iskandar_1:'))!.id;
 actor.activeSkills=[ridingSkillId];actor.usedAbilityIds=[];actor.locationId='miyama';actor.mana=5;
 actor.hand=[{id:'remote2',definitionId:'cardPreparation'},{id:'power4',definitionId:'cardB3'}];
 G.core.currentEvents={miyama:[],shinto:[]};for(const location of Object.values(G.core.battlefield))location.eventCards=[];
 G.core.battlefield.miyama.playerIds=['0'];
 const dispatch=vi.fn();const props={G,dispatch,playerID:'0',isMultiplayer:true,matchData:[]};
 const view=render(<FateDominationBoard {...(props as never)}/>);
 fireEvent.click(screen.getByRole('button',{name:'发动 骑乘'}));
 expect(dispatch).toHaveBeenCalledExactlyOnceWith('PLAY_SKILL',{skillId:ridingSkillId});

 const first=createSimpleChoice('fate:riding-choice:4:0:sc_iskandar_1:0','0','坐骑召唤',[
  {id:'remote2',label:'远隔操作',value:'remote2'},
 ],{sourceId:'fate:riding-choice',fateContext:{skillId:ridingSkillId},multi:{min:0,max:3},targetType:'hand'});
 const pending=queueInteraction(structuredClone(G),{...first,data:{...first.data,fateContext:{skillId:ridingSkillId}},resolutionFrameId:'riding-frame'});
 view.rerender(<FateDominationBoard {...({...props,G:pending} as never)}/>);
 expect(screen.getByTestId('fate-domination-primary-action')).toHaveAttribute('aria-label','确认坐骑召唤');
 expect(screen.queryByRole('button',{name:'确认并继续行动'})).not.toBeInTheDocument();
 expect(screen.queryByRole('button',{name:'确认并结束行动'})).not.toBeInTheDocument();
 expect(screen.getByTestId('shared-map').getAttribute('data-legal-locations')).toBe('');
 expect(screen.getByRole('button',{name:'选择坐骑召唤 浑身的一击'})).toHaveAttribute('aria-disabled','true');
 fireEvent.click(screen.getByRole('button',{name:'取消骑乘'}));
 expect(dispatch).toHaveBeenLastCalledWith('SYS_INTERACTION_CANCEL',{interactionId:first.id});

 const second=createSimpleChoice('fate:riding-choice:4:0:sc_iskandar_1:0','0','坐骑召唤',[
  {id:'remote2',label:'远隔操作',value:'remote2'},
 ],{sourceId:'fate:riding-choice',fateContext:{skillId:ridingSkillId},multi:{min:0,max:3},targetType:'hand'});
 const renewed=queueInteraction(structuredClone(G),{...second,data:{...second.data,fateContext:{skillId:ridingSkillId}},resolutionFrameId:'riding-frame'});
 view.rerender(<FateDominationBoard {...({...props,G:renewed} as never)}/>);
 fireEvent.click(screen.getByRole('button',{name:'选择坐骑召唤 远隔操作'}));
 fireEvent.click(screen.getByTestId('fate-domination-primary-action'));
 expect(dispatch).toHaveBeenLastCalledWith('SYS_INTERACTION_RESPOND',{interactionId:second.id,optionIds:['remote2']});

});

it('部署目标包含魔术工房，不能误用仅战斗地点的列表', () => {
 const G=preparedBoardState('deployment-ui', ['0','1','2']);
 G.core.phase='outpost';
 render(<FateDominationBoard {...({G,dispatch:vi.fn(),playerID:'0',isMultiplayer:true,matchData:[]} as never)}/>);
 expect(screen.getByTestId('shared-map').getAttribute('data-legal-locations')?.split(',')).toEqual(['workshop','miyama','shinto']);
});
it('神威车轮从已打出牌进入目标选择，点击所在地点事件直接提交',()=>{
 const G=preparedBoardState('chariot-board',['0','1','2']);G.core.phase='action';G.core.currentPlayerId='0';
 G.core.situation={...G.core.situation,id:'sit1'};
 const rider=FATE_SERVANTS.find(servant=>servant.trueName==='伊斯坎达尔')!;
 const actor=G.core.players['0'];actor.servantId=rider.id;actor.skills=rider.skillCards!.map((skill,index)=>({...skill,id:`${skill.id}:${index}`}));
 const skill=actor.skills.find(item=>item.id.startsWith('sc_iskandar_2:'))!;
 actor.activeSkills=[skill.id];actor.usedAbilityIds=[];actor.locationId='miyama';actor.mana=8;
 const target=G.core.currentEvents.miyama[0];const dispatch=vi.fn();
 expect(validate(G,{type:'PLAY_SKILL',playerId:'0',payload:{skillId:skill.id,targetCardId:target.id}})).toEqual({valid:true});
 render(<FateDominationBoard {...({G,dispatch,playerID:'0',isMultiplayer:true,matchData:[]} as never)}/>);
 fireEvent.click(screen.getByRole('button',{name:'发动 神威车轮'}));
 expect(dispatch).not.toHaveBeenCalled();
 expect(screen.queryByTestId('fate-domination-primary-action')).toBeNull();
 fireEvent.click(screen.getByRole('button',{name:`事件${target.id}`}));
 expect(dispatch).toHaveBeenCalledExactlyOnceWith('PLAY_SKILL',{skillId:skill.id,targetCardId:target.id});
});
it('调查先高亮可选玩家，点击头像才提交目标',()=>{
 const G=preparedBoardState('investigation-board',['0','1','2']);G.core.phase='outpost';G.core.currentPlayerId='0';
 const actor=G.core.players['0'],waver=FATE_MASTERS.find(master=>master.id==='m_waver')!;
 actor.masterId=waver.id;actor.skills=waver.skills!.map((skill,index)=>({...skill,id:`${skill.id}:${index}`}));actor.usedAbilityIds=[];
 const skill=actor.skills.find(item=>item.id.startsWith('s3:'))!;const dispatch=vi.fn();
 render(<FateDominationBoard {...({G,dispatch,playerID:'0',isMultiplayer:true,matchData:[]} as never)}/>);
 fireEvent.click(screen.getByRole('button',{name:'发动调查'}));
 expect(dispatch).not.toHaveBeenCalled();
 expect(screen.getByRole('button',{name:'调查 玩家 1'})).toHaveClass('is-investigation-target');
 const target=screen.getByRole('button',{name:'调查 玩家 2'});expect(target).toHaveClass('is-investigation-target');
 fireEvent.click(target);
 expect(dispatch).toHaveBeenCalledExactlyOnceWith('PLAY_SKILL',{skillId:skill.id,targetPlayerId:'1'});
});
it('从事件目标切换到急行时关闭旧目标并展示移动地点',()=>{
 const G=preparedBoardState('chariot-switch-move',['0','1','2']);G.core.phase='action';G.core.currentPlayerId='0';
 G.core.situation={...G.core.situation,id:'sit1'};
 const rider=FATE_SERVANTS.find(servant=>servant.trueName==='伊斯坎达尔')!;
 const actor=G.core.players['0'];actor.servantId=rider.id;actor.skills=rider.skillCards!.map((skill,index)=>({...skill,id:`${skill.id}:${index}`}));
 actor.activeSkills=[actor.skills.find(item=>item.id.startsWith('sc_iskandar_2:'))!.id];actor.usedAbilityIds=[];actor.locationId='miyama';actor.mana=8;
 actor.hand.push({id:'chariot-switch-surveil',definitionId:'cardSurveil'});actor.activeAttackIds=['chariot-switch-surveil'];
 G.core.battlefield.miyama.playerIds=['0'];
 render(<FateDominationBoard {...({G,dispatch:vi.fn(),playerID:'0',isMultiplayer:true,matchData:[]} as never)}/>);
 fireEvent.click(screen.getByRole('button',{name:'发动 神威车轮'}));
 expect(screen.getByRole('button',{name:`事件${G.core.currentEvents.miyama[0].id}`})).toBeInTheDocument();
 fireEvent.click(screen.getByRole('button',{name:'发动 急行'}));
 expect(screen.queryByRole('button',{name:`事件${G.core.currentEvents.miyama[0].id}`})).not.toBeInTheDocument();
 expect(screen.getByRole('button',{name:'地点shinto'})).toBeInTheDocument();
 fireEvent.click(screen.getByRole('button',{name:'发动 神威车轮'}));
 expect(screen.getByRole('button',{name:`事件${G.core.currentEvents.miyama[0].id}`})).toBeInTheDocument();
 fireEvent.click(screen.getByRole('button',{name:'使用令咒'}));
 expect(screen.queryByRole('button',{name:`事件${G.core.currentEvents.miyama[0].id}`})).not.toBeInTheDocument();
 expect(screen.getByRole('dialog',{name:'使用令咒'})).toBeInTheDocument();
});
it('本人草稿暂存实付费用，撤回恢复读数，确认才交给游戏服', () => {
    const G=preparedBoardState('draft-mana-readout');
    G.core.phase='action';
    const actor=G.core.players['0'];
    actor.locationId='workshop';
    actor.mana=8;
    actor.hand=[{id:'rushing',definitionId:'cardSurveil'},{id:'basic',definitionId:'cardB1'}];
    const dispatch=vi.fn();
    render(<FateDominationBoard {...({G,dispatch,playerID:'0',isMultiplayer:true,matchData:[]} as never)}/>);
    const mana=screen.getByTestId('fate-self-mana');
    const hand=screen.getByTestId('fate-domination-hand');
    const play=screen.getByTestId('fate-play-area');
    expect(mana.querySelector('b')).toHaveTextContent('8');
    fireEvent.click(hand.querySelector('[data-card-id="rushing"]')!);
    expect(mana.querySelector('b')).toHaveTextContent('7');
    expect(mana).toHaveTextContent('预计 −1');
    expect(actor.mana).toBe(8);
    expect(actor.selectedAttackIds).toEqual([]);
    expect(dispatch).not.toHaveBeenCalled();
    fireEvent.click(play.querySelector('[data-card-id="rushing"]')!);
    expect(mana.querySelector('b')).toHaveTextContent('8');
    fireEvent.click(hand.querySelector('[data-card-id="rushing"]')!);
    fireEvent.click(hand.querySelector('[data-card-id="basic"]')!);
    fireEvent.click(screen.getByTestId('fate-domination-primary-action'));
    expect(dispatch).toHaveBeenCalledExactlyOnceWith('CONFIRM_ATTACK', {
        cardIds:['rushing','basic'],faceDownIds:[],round:G.core.round,
    });
});
it('令咒先选择效果，唯一确认才发送一次领域命令', () => {
 const G=preparedBoardState('seal-ui', ['0','1','2']);G.core.phase='action';
 const dispatch=vi.fn();
 render(<FateDominationBoard {...({G,dispatch,playerID:'0',isMultiplayer:true,matchData:[]} as never)}/>);
 fireEvent.click(screen.getByRole('button',{name:'使用令咒'}));
 fireEvent.click(screen.getByRole('button',{name:/恢复魔力/}));
 expect(dispatch).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole('button',{name:'确认使用'}));
 expect(dispatch).toHaveBeenCalledExactlyOnceWith('USE_COMMAND_SPELL',{effect:'mana'});
});
it.each(['current','queue'] as const)('令咒入口在 %s 交互阻塞时不可开启',slot=>{
 const G=preparedBoardState('seal-blocked-entry');G.core.phase='action';
 const choice=createSimpleChoice('seal-block','0','等待选择',[{id:'ok',label:'确认',value:'ok'}],{sourceId:'test:seal-block'});
 if(slot==='current')G.sys.interaction.current=choice;else G.sys.interaction.queue=[choice];
 const dispatch=vi.fn();
 render(<FateDominationBoard {...({G,dispatch,playerID:'0',isMultiplayer:true,matchData:[]} as never)}/>);
 const entry=screen.getByRole('button',{name:'使用令咒'});
 expect(entry).toBeDisabled();fireEvent.click(entry);
 expect(screen.queryByRole('dialog',{name:'使用令咒'})).toBeNull();
 expect(dispatch).not.toHaveBeenCalled();
});
it('令咒打开并选择后新增交互队列，禁止确认及移动，解除后可继续',()=>{
 const G=preparedBoardState('seal-queued-after-open');G.core.phase='action';
 G.core.players['0'].locationId='miyama';
 const dispatch=vi.fn();const props={G,dispatch,playerID:'0',isMultiplayer:true,matchData:[]};
 const view=render(<FateDominationBoard {...(props as never)}/>);
 fireEvent.click(screen.getByRole('button',{name:'使用令咒'}));
 fireEvent.click(screen.getByRole('button',{name:/恢复魔力/}));
 const blocked=structuredClone(G);
 blocked.sys.interaction.queue=[createSimpleChoice('seal-queued','0','等待选择',[{id:'ok',label:'确认',value:'ok'}],{sourceId:'test:seal-block'})];
 view.rerender(<FateDominationBoard {...({...props,G:blocked} as never)}/>);
 const confirm=screen.getByRole('button',{name:'确认使用'});
 const move=screen.getByRole('button',{name:/令咒移动.*从深山町/});
 expect(confirm).toBeDisabled();expect(move).toBeDisabled();
 expect(screen.getByRole('button',{name:/恢复魔力/})).toBeDisabled();
 fireEvent.click(confirm);fireEvent.click(move);
 expect(dispatch).not.toHaveBeenCalled();
 expect(screen.getByRole('dialog',{name:'使用令咒'})).toBeTruthy();
 view.rerender(<FateDominationBoard {...(props as never)}/>);
 fireEvent.click(screen.getByRole('button',{name:'确认使用'}));
 expect(dispatch).toHaveBeenCalledExactlyOnceWith('USE_COMMAND_SPELL',{effect:'mana'});
});
it('回合移交即取消移动选择，下一次轮到自己不能沿用旧移动入口', () => {
 const G=preparedBoardState('movement-owner', ['0','1','2']);
 G.core.phase='action';G.core.players['0'].locationId='miyama';
 G.core.players['0'].mana=12;
 // Interaction ownership only; random event locks are covered by movement contracts.
 G.core.battlefield.miyama.eventCards=[];G.core.battlefield.shinto.eventCards=[];G.core.currentEvents={miyama:[],shinto:[]};
 const props={G,dispatch:vi.fn(),playerID:'0',isMultiplayer:true,matchData:[]};
 const {rerender}=render(<FateDominationBoard {...(props as never)}/>);
 fireEvent.click(screen.getByRole('button',{name:'本人棋子',exact:true}));
 expect(screen.getByTestId('shared-map').getAttribute('data-legal-locations')).not.toBe('');
 const next=structuredClone(G);next.core.currentPlayerId='1';
 rerender(<FateDominationBoard {...({...props,G:next} as never)}/>);
 expect(screen.getByTestId('shared-map').getAttribute('data-legal-locations')).toBe('');
 rerender(<FateDominationBoard {...(props as never)}/>);
 expect(screen.getByTestId('shared-map').getAttribute('data-legal-locations')).toBe('');
});
it('跳过整个行动的按钮明确叫结束行动，不伪装成只跳过能力', () => {
 const G=preparedBoardState('pass-copy', ['0','1','2']);G.core.phase='action';
 const dispatch=vi.fn();render(<FateDominationBoard {...({G,dispatch,playerID:'0',isMultiplayer:true,matchData:[]} as never)}/>);
 expect(screen.queryByRole('button',{name:'不使用能力'})).toBeNull();
 fireEvent.click(screen.getByRole('button',{name:'结束行动',exact:true}));
 expect(dispatch).toHaveBeenCalledExactlyOnceWith('PASS_ACTION',{});
});

it('检视大图先消费退出键，回到原详情按钮，再次退出才关闭详情', () => {
 const G=withPeerAttack(preparedBoardState('inspect-layers', ['0','1','2']));
 render(<FateDominationBoard {...({G,dispatch:vi.fn(),playerID:'0',isMultiplayer:true,matchData:[]} as never)}/>);
 fireEvent.click(screen.getByRole('button',{name:'查看玩家 2详情'}));
 const source=screen.getByRole('button',{name:'检视测试卡'});source.focus();fireEvent.click(source);
 const inspection=screen.getByRole('button',{name:'关闭测试卡大图'});
 expect(document.activeElement).toBe(inspection);
 fireEvent.keyDown(inspection,{key:'Escape'});
 expect(screen.queryByRole('button',{name:'关闭测试卡大图'})).toBeNull();
 expect(screen.getByTestId('detail')).toBeTruthy();expect(document.activeElement).toBe(source);
 fireEvent.keyDown(source,{key:'Escape'});expect(screen.queryByTestId('detail')).toBeNull();
 expect(screen.getByLabelText('玩家 2已打出')).toBeTruthy();
});
it('来自原牌长按的抬手兼容点击不关闭新检视，重新按遮罩仍能关闭',()=>{
 const G=preparedBoardState('inspect-opening-gesture',['0','1','2']);
 render(<FateDominationBoard {...({G,dispatch:vi.fn(),playerID:'0',isMultiplayer:true,matchData:[]} as never)}/>);
 fireEvent.click(screen.getByRole('button',{name:'查看玩家 2详情'}));
 fireEvent.click(screen.getByRole('button',{name:'检视测试卡'}));
 const backdrop=screen.getByRole('dialog',{name:'测试卡卡牌检视'});
 fireEvent.pointerUp(backdrop);fireEvent.click(backdrop);
 expect(screen.getByRole('button',{name:'关闭测试卡大图'})).toBeTruthy();
 fireEvent.pointerDown(backdrop);fireEvent.pointerUp(backdrop);fireEvent.click(backdrop);
 expect(screen.queryByRole('button',{name:'关闭测试卡大图'})).toBeNull();
});
it('展开出牌不移动席位列表，收起后保留完整席位入口', () => {
 const G=withPeerAttack(preparedBoardState('seat-drawer', ['0','1','2','3','4','5','6']));
 render(<FateDominationBoard {...({G,dispatch:vi.fn(),playerID:'0',isMultiplayer:true,matchData:[]} as never)}/>);
 fireEvent.pointerEnter(screen.getByRole('button',{name:'查看玩家 2详情'}));
 const drawer=screen.getByLabelText('玩家 2已打出');
 expect(drawer.closest('.fd-runtime-seat')).toBeNull();
 expect(document.querySelectorAll('.fd-runtime-seat-list .fd-runtime-seat')).toHaveLength(6);
 fireEvent.keyDown(screen.getByLabelText('玩家 2已打出'),{key:'Escape'});
 expect(screen.queryByLabelText('玩家 2已打出')).toBeNull();
 expect(document.querySelectorAll('.fd-runtime-seat-list .fd-runtime-seat')).toHaveLength(6);
});

it('保留本人席位和唯一右下阶段入口，抽屉不重复姓名或展示解释按钮', () => {
 const G=withPeerAttack(preparedBoardState('object-contract', ['0','1','2']));G.core.phase='action';
 render(<FateDominationBoard {...({G,dispatch:vi.fn(),playerID:'0',isMultiplayer:true,matchData:[]} as never)}/>);
 expect(screen.getByLabelText('本人席位')).toBeTruthy();
 expect(screen.getByTestId('fate-domination-primary-action').closest('.fd-phase-control')).toBeTruthy();
 expect(screen.queryByRole('button',{name:'移动',exact:true})).toBeNull();
 expect(screen.queryByText('查看御主与从者')).toBeNull();
 fireEvent.pointerEnter(screen.getByRole('button',{name:'查看玩家 2详情'}));
 const drawer=screen.getByLabelText('玩家 2已打出');
 expect(drawer.querySelector('header')).toBeNull();expect(drawer.textContent).not.toContain('合计威力');expect(drawer.textContent).not.toContain('玩家 2');
 expect(document.querySelectorAll('.fd-phase-control button')).toHaveLength(1);
});
it('选中一张攻击时不能由阶段入口静默结束，清空选择才恢复结束行动', () => {
 const G=preparedBoardState('partial-selection', ['0','1','2']);G.core.phase='action';
 G.core.players['0'].selectedAttackIds=[G.core.players['0'].hand[0].id];
 render(<FateDominationBoard {...({G,dispatch:vi.fn(),playerID:'0',isMultiplayer:true,matchData:[]} as never)}/>);
 expect(screen.queryByTestId('fate-domination-primary-action')).toBeNull();
 expect(screen.queryByRole('button',{name:'结束行动',exact:true})).toBeNull();
});

it('本地行动权切换后不把新的本人保留在对手抽屉', () => {
 const G=withPeerAttack(preparedBoardState('hotseat-selection', ['0','1','2']));G.core.phase='action';
 const props={G,dispatch:vi.fn(),isMultiplayer:false,matchData:[]};
 const {rerender}=render(<FateDominationBoard {...(props as never)}/>);
 fireEvent.pointerEnter(screen.getByRole('button',{name:'查看玩家 2详情'}));
 expect(screen.getByLabelText('玩家 2已打出')).toBeTruthy();
 const next=structuredClone(G);next.core.currentPlayerId='1';rerender(<FateDominationBoard {...({...props,G:next} as never)}/>);
 expect(screen.queryByLabelText('玩家 2已打出')).toBeNull();
});

it('已打出牌鼠标预览不抢焦点，退出键仍关闭大图', () => {
 const originalMatchMedia=window.matchMedia;
 Object.defineProperty(window,'matchMedia',{configurable:true,value:vi.fn().mockReturnValue({matches:true})});
 try {
  const G=preparedBoardState('hover-escape', ['0','1','2']);G.core.phase='action';
  G.core.players['0'].activeAttackIds=[G.core.players['0'].hand[0].id];
  render(<FateDominationBoard {...({G,dispatch:vi.fn(),playerID:'0',isMultiplayer:true,matchData:[]} as never)}/>);
  fireEvent.mouseEnter(screen.getByTestId('fate-play-area').querySelector('[data-card-zone="active"]')!);
  expect(document.querySelector('.fd-inspection-hover')).toBeTruthy();
  fireEvent.keyDown(document.body,{key:'Escape'});
  expect(document.querySelector('.fd-inspection-hover')).toBeNull();
 } finally {
  Object.defineProperty(window,'matchMedia',{configurable:true,value:originalMatchMedia});
 }
});
it('桌面指针离开活动攻击牌后关闭临时预览', () => {
 const originalMatchMedia=window.matchMedia;
 Object.defineProperty(window,'matchMedia',{configurable:true,value:vi.fn().mockReturnValue({matches:true})});
 try {
  const G=preparedBoardState('hover-leave', ['0','1','2']);G.core.phase='action';
  G.core.players['0'].activeAttackIds=[G.core.players['0'].hand[0].id];
  render(<FateDominationBoard {...({G,dispatch:vi.fn(),playerID:'0',isMultiplayer:true,matchData:[]} as never)}/>);
  const card=screen.getByTestId('fate-play-area').querySelector('[data-card-zone="active"]')!;
  fireEvent.mouseEnter(card);
  expect(document.querySelector('.fd-inspection-hover')).toBeTruthy();
  fireEvent.mouseLeave(card);
  expect(document.querySelector('.fd-inspection-hover')).toBeNull();
 } finally {
  Object.defineProperty(window,'matchMedia',{configurable:true,value:originalMatchMedia});
 }
});
it('桌面关闭卡牌检视并恢复焦点时不把鼠标外的源牌重新悬停', () => {
 const originalMatchMedia=window.matchMedia;
 Object.defineProperty(window,'matchMedia',{configurable:true,value:vi.fn().mockReturnValue({matches:true})});
 const originalMatches=HTMLElement.prototype.matches;
 const matchesSpy=vi.spyOn(HTMLElement.prototype,'matches').mockImplementation(function(selector){
  return selector===':focus-visible'?true:originalMatches.call(this,selector);
 });
 try {
  const G=preparedBoardState('hover-focus-restore', ['0','1','2']);G.core.phase='action';
  G.core.players['0'].activeAttackIds=[G.core.players['0'].hand[0].id];
  render(<FateDominationBoard {...({G,dispatch:vi.fn(),playerID:'0',isMultiplayer:true,matchData:[]} as never)}/>);
  const card=screen.getByTestId('fate-play-area').querySelector<HTMLButtonElement>('[data-card-zone="active"]')!;
  act(()=>card.focus());
  fireEvent.contextMenu(card);
  expect(screen.getByRole('dialog',{name:/卡牌检视/})).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:/关闭.*大图/}));
  expect(document.activeElement).toBe(card);
  expect(document.querySelector('.fd-inspection-hover')).toBeNull();
 } finally {
  matchesSpy.mockRestore();
  Object.defineProperty(window,'matchMedia',{configurable:true,value:originalMatchMedia});
 }
});
it('触屏态卡牌焦点和关闭检视后不恢复桌面悬停预览', () => {
 const originalMatchMedia=window.matchMedia;
 Object.defineProperty(window,'matchMedia',{configurable:true,value:vi.fn().mockReturnValue({matches:false})});
 try {
  const G=preparedBoardState('touch-no-hover', ['0','1','2']);G.core.phase='action';
  G.core.players['0'].activeAttackIds=[G.core.players['0'].hand[0].id];
  render(<FateDominationBoard {...({G,dispatch:vi.fn(),playerID:'0',isMultiplayer:true,matchData:[]} as never)}/>);
  const card=screen.getByTestId('fate-play-area').querySelector<HTMLButtonElement>('[data-card-zone="active"]')!;
  card.focus();
  expect(document.querySelector('.fd-inspection-hover')).toBeNull();
  fireEvent.contextMenu(card);
  expect(screen.getByRole('button',{name:/关闭.*大图/})).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:/关闭.*大图/}));
  expect(document.querySelector('.fd-inspection-hover')).toBeNull();
 } finally {
  Object.defineProperty(window,'matchMedia',{configurable:true,value:originalMatchMedia});
 }
});
it('进入令咒选择前关闭持久预览，不能覆盖新弹层', () => {
 const G=preparedBoardState('hover-seal', ['0','1','2']);G.core.phase='action';
 render(<FateDominationBoard {...({G,dispatch:vi.fn(),playerID:'0',isMultiplayer:true,matchData:[]} as never)}/>);
 fireEvent.contextMenu(screen.getByTestId('fate-domination-hand').querySelector('button')!);
 expect(document.querySelector('.fd-runtime-inspection.is-pinned')).toBeTruthy();
 fireEvent.click(screen.getByRole('button',{name:'使用令咒'}));
 expect(document.querySelector('.fd-inspection-hover')).toBeNull();
 expect(screen.getByRole('button',{name:/恢复魔力/})).toBeTruthy();
});

it('固定卡牌检视跨过对手行动与阶段切换，直到本人关闭', () => {
 const G=preparedBoardState('pinned-preview-opponent-action', ['0','1','2']);G.core.phase='action';G.core.currentPlayerId='0';
 const props={G,dispatch:vi.fn(),playerID:'0',isMultiplayer:true,matchData:[]};
 const view=render(<FateDominationBoard {...(props as never)}/>);
 fireEvent.contextMenu(screen.getByTestId('fate-domination-hand').querySelector('button')!);
 expect(document.querySelector('.fd-runtime-inspection.is-pinned')).toBeTruthy();
 const opponentAction=structuredClone(G);opponentAction.core.currentPlayerId='1';opponentAction.core.players['1'].hasPassedAction=true;
 view.rerender(<FateDominationBoard {...({...props,G:opponentAction} as never)}/>);
 expect(document.querySelector('.fd-runtime-inspection.is-pinned')).toBeTruthy();
 const nextPhase=structuredClone(opponentAction);nextPhase.core.phase='battle';
 view.rerender(<FateDominationBoard {...({...props,G:nextPhase} as never)}/>);
 expect(document.querySelector('.fd-runtime-inspection.is-pinned')).toBeTruthy();
 fireEvent.click(screen.getByTestId('fate-inspection-close'));
 expect(document.querySelector('.fd-runtime-inspection.is-pinned')).toBeNull();
});

it('本人从未淘汰转为淘汰时显示本人观战提示', () => {
 const G=preparedBoardState('self-elimination-notice',['0','1','2']);
 G.core.phase='action';G.core.currentPlayerId='0';
 toastSpies.warning.mockClear();
 const props={G,dispatch:vi.fn(),playerID:'0',isMultiplayer:true,matchData:[]};
 const view=render(<FateDominationBoard {...(props as never)}/>);
 const eliminated=structuredClone(G);eliminated.core.players['0'].eliminated=true;
 view.rerender(<FateDominationBoard {...({...props,G:eliminated} as never)}/>);
 expect(toastSpies.warning).toHaveBeenCalledOnce();
});

it('令咒移动选择来源不消耗，点击目的地直接提交',()=>{
 const G=preparedBoardState('seal-map-choice', ['0','1','2']);G.core.phase='action';G.core.players['0'].locationId='miyama';
 G.core.players['0'].mana=12;
 // Interaction ownership only; random event locks are covered by movement contracts.
 G.core.battlefield.miyama.eventCards=[];G.core.battlefield.shinto.eventCards=[];G.core.currentEvents={miyama:[],shinto:[]};G.core.players['0'].mana=12;
 const dispatch=vi.fn();render(<FateDominationBoard {...({G,dispatch,playerID:'0',isMultiplayer:true,matchData:[]} as never)}/>);
 fireEvent.click(screen.getByRole('button',{name:'使用令咒'}));
 fireEvent.click(screen.getByRole('button',{name:/令咒移动.*从深山町/}));
 expect(screen.queryByRole('dialog',{name:'使用令咒'})).toBeNull();
 expect(dispatch).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole('button',{name:'地点workshop'}));
 expect(dispatch).toHaveBeenCalledExactlyOnceWith('USE_COMMAND_SPELL',{effect:'move',targetLocationId:'workshop'});
});
it('已激活移动技能点击合法目的地直接提交技能目标',()=>{
 const G=preparedBoardState('skill-map-choice', ['0','1','2']);G.core.phase='action';
 const servant=FATE_SERVANTS.find(s=>(s.skillCards??[]).some(card=>card.id==='sc_cu_2'))!;
 const actor=G.core.players['0'];actor.locationId='miyama';actor.mana=9;actor.servantId=servant.id;actor.skills=servant.skillCards!.map(s=>({...s}));actor.activeSkills=['sc_cu_2'];actor.normalAttackPlayed=true;
 const dispatch=vi.fn();render(<FateDominationBoard {...({G,dispatch,playerID:'0',isMultiplayer:true,matchData:[]} as never)}/>);
 fireEvent.click(screen.getByRole('button',{name:'发动 战斗续行'}));
 expect(screen.queryByRole('button',{name:'地点workshop'})).toBeNull();
 expect(dispatch).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole('button',{name:'地点recon'}));
 expect(dispatch).toHaveBeenCalledExactlyOnceWith('PLAY_SKILL',{skillId:'sc_cu_2',targetLocationId:'recon'});
});

it('已打出攻击牌本体点击只打开检视；通过上方发动按钮直接派发非移动能力，不打开移动选择',()=>{
 const G=preparedBoardState('active-card-ability', ['0','1','2']);
 G.core.phase='action';
 const actor=G.core.players['0'];actor.locationId='miyama';actor.mana=8;
 actor.hand=[{id:'remote-instance-0',definitionId:'cardPreparation'}];
 actor.activeAttackIds=['remote-instance-0'];actor.normalAttackPlayed=true;
 G.core.currentEvents={miyama:[],shinto:[]};
 for(const location of Object.values(G.core.battlefield))location.eventCards=[];
 const dispatch=vi.fn();
 render(<FateDominationBoard {...({G,dispatch,playerID:'0',isMultiplayer:true,matchData:[]} as never)}/>);
 fireEvent.click(screen.getByTestId('fate-play-area').querySelector('[data-card-zone="active"]')!);
 expect(dispatch).not.toHaveBeenCalled();
 expect(screen.getByRole('dialog',{name:'远隔操作卡牌检视'})).toBeTruthy();
 fireEvent.click(screen.getByRole('button',{name:'关闭远隔操作大图'}));
 fireEvent.click(screen.getByRole('button',{name:'发动 远隔操作'}));
 expect(dispatch).toHaveBeenCalledExactlyOnceWith('PLAY_SKILL',{skillId:'remote-instance-0'});
 expect(screen.queryByRole('button',{name:'取消移动'})).toBeNull();
});

it('战场有足够魔力明置却暗置选满两张牌时，顶部提示明置要求而不是继续误提示选择两张攻击牌',()=>{
 const G=preparedBoardState('faceup-required-hint', ['0','1','2']);
 G.core.phase='action';
 const actor=G.core.players['0'];
 actor.locationId='miyama';
 actor.mana=5;
 actor.hand=[{id:'a1',definitionId:'cardB1'},{id:'a2',definitionId:'cardB2'},{id:'a3',definitionId:'cardB3'}];
 render(<FateDominationBoard {...({G,dispatch:vi.fn(),playerID:'0',isMultiplayer:true,matchData:[]} as never)}/>);
 fireEvent.click(screen.getByRole('button',{name:'暗置选牌'}));
 const handButtons=screen.getByTestId('fate-domination-hand').querySelectorAll('button[data-card-zone="hand"]');
 fireEvent.click(handButtons[0]);
 fireEvent.click(handButtons[1]);
 expect(screen.getByTestId('fate-phase-target-hint')).toHaveTextContent('位于战场且魔力足够时至少需明置 1 张攻击牌，请点选一张暗置牌收回重选');
 expect(screen.queryByTestId('fate-domination-primary-action')).toBeNull();
});


it('保留场景实例时，换阶段仍关闭已打开的详情',()=>{
 const G=preparedBoardState('portal-phase-reset', ['0','1','2']);G.core.phase='action';
 const props={G,dispatch:vi.fn(),playerID:'0',isMultiplayer:true,matchData:[]};
 const view=render(<FateDominationBoard {...(props as never)}/>);
 fireEvent.click(screen.getByRole('button',{name:'查看玩家 1详情'}));
 expect(screen.getByTestId('detail')).toBeTruthy();
 const next=structuredClone(G);next.core.phase='battle';view.rerender(<FateDominationBoard {...({...props,G:next} as never)}/>);
 expect(screen.queryByTestId('detail')).toBeNull();
});


it.each(['inspection','seal','pile'] as const)('保留场景时阶段改变按玩家任务收口%s状态',kind=>{
 const G=preparedBoardState('transient-phase-reset', ['0','1','2']);G.core.phase='action';
 const props={G,dispatch:vi.fn(),playerID:'0',isMultiplayer:true,matchData:[]};
 const view=render(<FateDominationBoard {...(props as never)}/>);
 if(kind==='inspection')fireEvent.contextMenu(screen.getByTestId('fate-domination-hand').querySelector('button')!);
 else if(kind==='seal')fireEvent.click(screen.getByRole('button',{name:'使用令咒'}));
 else fireEvent.click(screen.getByRole('button',{name:/抽牌堆/}));
 const selector=kind==='inspection'?'.fd-inspection-backdrop':kind==='seal'?'.fd-runtime-seal-choice':'.fd-self-pile-info';
 expect(document.querySelector(selector)).toBeTruthy();
 const next=structuredClone(G);next.core.phase='battle';view.rerender(<FateDominationBoard {...({...props,G:next} as never)}/>);
 if(kind==='inspection')expect(document.querySelector(selector)).toBeTruthy();
 else expect(document.querySelector(selector)).toBeNull();
});
it('同玩家同阶段出现战后选择时关闭旧详情，避免遮住必要决策', async()=>{
 const {createSimpleChoice}=await import('../../../engine/systems/InteractionSystem');
 const {FATE_SEAL_RESTORE_CHOICE}=await import('../domain/postBattleChoice');
 const G=preparedBoardState('choice-modal-cleanup', ['0','1','2']);G.core.phase='battle';
 const props={G,dispatch:vi.fn(),playerID:'0',isMultiplayer:true,matchData:[]};
 const view=render(<FateDominationBoard {...(props as never)}/>);
 fireEvent.click(screen.getByRole('button',{name:'查看玩家 1详情'}));expect(screen.getByTestId('detail')).toBeTruthy();
 const next=structuredClone(G);next.sys.interaction.current=createSimpleChoice('new-reward','0','战后恢复令咒',[{id:'restore',label:'恢复一枚令咒',value:'restore'},{id:'decline',label:'不恢复',value:'decline'}],{sourceId:FATE_SEAL_RESTORE_CHOICE});
 view.rerender(<FateDominationBoard {...({...props,G:next} as never)}/>);
 expect(screen.queryByTestId('detail')).toBeNull();expect(screen.getByRole('dialog',{name:'战后恢复令咒'})).toBeTruthy();
});

it('普通选牌与撤回只预览本地，确认一次提交完整草稿，断线不丢选择',async()=>{
 const G=preparedBoardState('local-attack-draft');
 G.core.phase='action';G.core.currentPlayerId='0';
 const actor=G.core.players['0'];actor.locationId='workshop';actor.mana=12;
 actor.hand=[{id:'draft-a',definitionId:'cardB1'},{id:'draft-b',definitionId:'cardB2'}];
 const original=structuredClone(G);const dispatch=vi.fn();
 const props={G,dispatch,playerID:'0',isMultiplayer:true,isConnected:true,matchData:[]};
 const view=render(<FateDominationBoard {...(props as never)}/>);
 const card=(id:string)=>view.container.querySelector<HTMLButtonElement>(`[data-card-id="${id}"]`)!;
 fireEvent.click(card('draft-a'));
 expect(dispatch).not.toHaveBeenCalled();
 expect(card('draft-a').dataset.cardZone).toBe('staged');
 fireEvent.click(card('draft-a'));
 expect(card('draft-a').dataset.cardZone).toBe('hand');
 fireEvent.click(card('draft-a'));fireEvent.click(card('draft-b'));
 expect(dispatch).not.toHaveBeenCalled();expect(G).toEqual(original);
 view.rerender(<FateDominationBoard {...({...props,isConnected:false} as never)}/>);
 expect(screen.queryByTestId('fate-domination-primary-action')).toBeNull();
 expect(card('draft-a').dataset.cardZone).toBe('staged');
 view.rerender(<FateDominationBoard {...(props as never)}/>);
 fireEvent.click(screen.getByTestId('fate-domination-primary-action'));
 expect(dispatch).toHaveBeenCalledExactlyOnceWith('CONFIRM_ATTACK',{cardIds:['draft-a','draft-b'],faceDownIds:[],round:G.core.round});
 // A rejected/ignored command can leave the authoritative object unchanged.
 view.rerender(<FateDominationBoard {...(props as never)}/>);
 expect(card('draft-a').dataset.cardZone).toBe('staged');
 await act(async()=>{await Promise.resolve();});
 fireEvent.click(screen.getByTestId('fate-domination-primary-action'));
 expect(dispatch).toHaveBeenCalledTimes(2);
 const confirm={type:'CONFIRM_ATTACK',playerId:'0',payload:{cardIds:['draft-a','draft-b'],faceDownIds:[],round:G.core.round}} as const;
 expect(FateDominationDomain.validate(G,confirm as never).valid).toBe(true);
 const accepted=createReplayAdapter(FateDominationDomain,'draft-ack').execute(G,confirm as never).state;
 view.rerender(<FateDominationBoard {...({...props,G:accepted} as never)}/>);
 expect(card('draft-a').dataset.cardZone).toBe('active');
 view.rerender(<FateDominationBoard {...(props as never)}/>);
 expect(card('draft-a').dataset.cardZone).toBe('hand');
 fireEvent.click(card('draft-a'));fireEvent.click(card('draft-b'));
 const removed=structuredClone(G);removed.core.players['0'].hand=removed.core.players['0'].hand.filter(item=>item.id!=='draft-a');
 view.rerender(<FateDominationBoard {...({...props,G:removed} as never)}/>);
 view.rerender(<FateDominationBoard {...(props as never)}/>);
 expect(card('draft-a').dataset.cardZone).toBe('hand');
 expect(card('draft-b').dataset.cardZone).toBe('staged');
 const interrupted=structuredClone(G);
 interrupted.sys.interaction.current=createSimpleChoice('draft-interruption','0','等待选择',[{id:'ok',label:'确认',value:'ok'}],{sourceId:'test:interruption'});
 view.rerender(<FateDominationBoard {...({...props,G:interrupted} as never)}/>);
 view.rerender(<FateDominationBoard {...(props as never)}/>);
 expect(card('draft-a').dataset.cardZone).toBe('hand');
 expect(card('draft-b').dataset.cardZone).toBe('hand');
 expect(dispatch).toHaveBeenCalledTimes(2);
});


it('首轮选角与后续准备均保留右侧技能和唯一推进区，准备阶段不能选攻击', () => {
 const G=preparedBoardState('preparation-always-visible');G.core.phase='preparation';G.core.round=2;
 const dispatch=vi.fn();const props={G,dispatch,playerID:'0',isMultiplayer:true,matchData:[]};
 const view=render(<FateDominationBoard {...(props as never)}/>);
 expect(screen.getByLabelText('技能牌').querySelectorAll('[data-card-zone="skill"]').length).toBeGreaterThan(0);
 const card=screen.getByTestId('fate-domination-hand').querySelector('button')!;
 expect(card.getAttribute('aria-disabled')).toBe('true');fireEvent.click(card);
 expect(dispatch).not.toHaveBeenCalled();
 const initial=createReplayAdapter(FateDominationDomain,'initial-always-visible').setup(['0','1','2']);
 view.rerender(<FateDominationBoard {...({...props,G:initial} as never)}/>);
 expect(screen.getByLabelText('御主关联组件')).toBeTruthy();
 expect(screen.getAllByTestId('fate-domination-primary-action')).toHaveLength(1);
 expect(screen.getByTestId('fate-domination-primary-action').closest('.fd-runtime-setup')).toBeNull();
});
