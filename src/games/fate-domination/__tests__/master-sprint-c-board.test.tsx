import './helpers/i18n';
import {fireEvent,render,screen} from '@testing-library/react';
import {expect,it,vi} from 'vitest';
import {createReplayAdapter} from '../../../engine/adapter';
import {FateDominationDomain} from '../domain';
import {FateDominationBoard} from '../Board';
import {FATE_MASTER_BY_ID} from '../data';

vi.mock('../../../contexts/RematchContext',()=>({useRematch:()=>({state:{votes:{},ready:false,revision:0},vote:vi.fn(),registerReset:vi.fn()})}));
vi.mock('../../../contexts/ToastContext',()=>({useToast:()=>({warning:vi.fn()})}));
vi.mock('../../../lib/audio/useGameAudio',()=>({useGameAudio:vi.fn(),playDeniedSound:vi.fn(),playSound:vi.fn()}));
vi.mock('../ui/FateMapSurface',()=>({FateMapSurface:()=>null}));

it('固有时制御通过能力按钮和手牌提交目标',()=>{
 const adapter=createReplayAdapter(FateDominationDomain,'time-control-board');
 const G=adapter.setup(['0','1','2']);
 G.core.phase='action';G.core.currentPlayerId='0';
 const player=G.core.players['0'];player.masterId='m_kiritsugu';player.locationId='miyama';
 player.skills=FATE_MASTER_BY_ID.m_kiritsugu.skills!.map((skill,index)=>({...skill,id:`${skill.id}:${index}`}));
 player.hand=[{id:'target-card',definitionId:'cardB1'}];player.activeAttackIds=[];
 const dispatch=vi.fn();
 const view=render(<FateDominationBoard {...({G,dispatch,playerID:'0',isMultiplayer:true,matchData:[]} as never)}/>);
 fireEvent.click(screen.getByRole('button',{name:'发动固有时制御'}));
 fireEvent.click(screen.getByRole('button',{name:'取消',exact:true}));
 expect(dispatch).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole('button',{name:'发动固有时制御'}));
 expect(screen.getByRole('button',{name:'发动固有时制御'}).getAttribute('aria-pressed')).toBe('true');
 const card=view.container.querySelector('[data-card-id="target-card"]');
 expect(card).not.toBeNull();
 fireEvent.click(card!);
 expect(dispatch).toHaveBeenCalledWith('PLAY_SKILL',expect.objectContaining({skillId:'s2:1',targetCardId:'target-card'}));
});

it('四倍速允许选择已激活攻击并提交起源弹',()=>{
 const G=createReplayAdapter(FateDominationDomain,'quadruple-board').setup(['0','1','2']);
 G.core.phase='battle';G.core.currentPlayerId='0';
 const player=G.core.players['0'];player.masterId='m_kiritsugu';player.locationId='miyama';
 player.skills=FATE_MASTER_BY_ID.m_kiritsugu.skills!.map((skill,index)=>({...skill,id:`${skill.id}:${index}`}));
 player.hand=[{id:'origin',definitionId:'Card_Origin'},{id:'basic',definitionId:'cardB1'}];player.activeAttackIds=['origin','basic'];player.faceDownAttackIds=['origin'];
 const dispatch=vi.fn();
 render(<FateDominationBoard {...({G,dispatch,playerID:'0',isMultiplayer:true,matchData:[]} as never)}/>);
 fireEvent.click(screen.getByRole('button',{name:'发动四倍速'}));
 const option=screen.getByRole('button',{name:'选择 追击'});
 fireEvent.click(option);
 expect(dispatch).toHaveBeenCalledWith('PLAY_SKILL',expect.objectContaining({skillId:'s3:2',targetCardId:'basic',replacementCardId:'origin'}));
});

it('多张起源弹通过已出牌本体两步选择，返回与取消不发命令',()=>{
 const G=createReplayAdapter(FateDominationDomain,'quadruple-two-step').setup(['0','1','2']);
 G.core.phase='battle';G.core.currentPlayerId='0';
 const player=G.core.players['0'];player.masterId='m_kiritsugu';player.locationId='miyama';
 player.skills=FATE_MASTER_BY_ID.m_kiritsugu.skills!.map((skill,index)=>({...skill,id:`${skill.id}:${index}`}));
 player.hand=[{id:'origin-a',definitionId:'Card_Origin'},{id:'origin-b',definitionId:'Card_Origin'},{id:'basic',definitionId:'cardB1'}];
 player.activeAttackIds=['origin-a','origin-b','basic'];player.faceDownAttackIds=['origin-a','origin-b'];
 const dispatch=vi.fn();const view=render(<FateDominationBoard {...({G,dispatch,playerID:'0',isMultiplayer:true,matchData:[]} as never)}/>);
 const begin=()=>fireEvent.click(screen.getByRole('button',{name:'发动四倍速'}));
 const select=(id:string)=>fireEvent.click(view.container.querySelector(`[data-card-id="${id}"][data-card-zone="active"]`)!);
 begin();fireEvent.click(screen.getByRole('button',{name:'取消',exact:true}));expect(dispatch).not.toHaveBeenCalled();
 begin();select('basic');fireEvent.click(screen.getByRole('button',{name:'返回'}));expect(dispatch).not.toHaveBeenCalled();
 select('basic');select('origin-b');
 expect(dispatch).toHaveBeenCalledWith('PLAY_SKILL',expect.objectContaining({targetCardId:'basic',replacementCardId:'origin-b'}));
});
