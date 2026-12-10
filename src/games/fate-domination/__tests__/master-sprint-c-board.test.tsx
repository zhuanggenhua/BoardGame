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
 const option=screen.getByRole('button',{name:/关闭.+激活起源弹/});
 fireEvent.click(option);
 expect(dispatch).toHaveBeenCalledWith('PLAY_SKILL',expect.objectContaining({skillId:'s3:2',targetCardId:'basic',replacementCardId:'origin'}));
});
