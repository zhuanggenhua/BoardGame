import {render, screen, fireEvent, waitFor, within} from '@testing-library/react';
import {useState} from 'react';
import {expect, it, vi} from 'vitest';
import {createReplayAdapter} from '../../../../engine/adapter';
import {FateDominationDomain} from '../../domain';
import {FATE_ATTACK_BY_ID, FATE_SERVANTS} from '../../data';
import { servantSkillsFor } from '../playerPresentation';
import {FateHandSurface} from '../FateHandSurface';
import { fateFixtureOpening } from '../../__tests__/fixtures/openingIdentities';

vi.mock('react-i18next', async () => {
 const {createInstance}=await import('i18next');
 const {default:zh}=await import('../../../../../public/locales/zh-CN/game-fate-domination.json');
 const i18n=createInstance();
 await i18n.init({lng:'zh-CN',interpolation:{escapeValue:false},resources:{'zh-CN':{'game-fate-domination':zh}}});
 return {useTranslation:()=>({t:i18n.getFixedT('zh-CN','game-fate-domination'),i18n})};
});

vi.mock('../../../../components/common/media/OptimizedImage', () => ({OptimizedImage: ({src, alt}: {src: string; alt: string}) => <img src={src} alt={alt}/> }));

it('不可用普通牌与技能仍响应拒绝原因，不能静默吞掉点击或改变草稿',()=>{
 const core=preparedHandCore('unavailable-card-input');
 const player=core.players['0'];
 const onRejectCard=vi.fn(),onSelect=vi.fn();
 const skill={id:'unavailable-skill',name:'未激活技能'};
 render(<FateHandSurface player={player} power={0} skills={[{skill,assetPath:'test-skill',available:false}]} canSelect={false} onSelect={onSelect} onPlaySkill={vi.fn()} onInspect={vi.fn()} onRejectCard={onRejectCard}/>);
 fireEvent.click(screen.getByTestId('fate-domination-hand').querySelector('button')!);
 expect(onRejectCard).toHaveBeenLastCalledWith(player.hand[0].id,false);
 fireEvent.click(screen.getByRole('button',{name:'选择 未激活技能'}));
 expect(onRejectCard).toHaveBeenLastCalledWith(skill.id,false);
 expect(onSelect).not.toHaveBeenCalled();expect(player.selectedAttackIds).toEqual([]);
});

it('暗置模式不能把技能牌静默改成明置选择，须报告拒绝原因',()=>{
 const player=preparedHandCore('skill-face-down-rejected').players['0'];
 const skill={id:'face-up-skill',name:'技能候选'};
 const onSelect=vi.fn(),onRejectCard=vi.fn();
 render(<FateHandSurface player={player} power={0} skills={[{skill,assetPath:'skill-art',available:true}]} canSelect onSelect={onSelect} onRejectCard={onRejectCard} onPlaySkill={vi.fn()} onInspect={vi.fn()}/>);
 fireEvent.click(screen.getByRole('button',{name:'暗置选牌'}));
 fireEvent.click(screen.getByRole('button',{name:'选择 技能候选'}));
 expect(onSelect).not.toHaveBeenCalled();expect(onRejectCard).toHaveBeenCalledExactlyOnceWith(skill.id,true);
});

it('卡牌换区时清除旧的鼠标预览，不让已离开来源的卡面滞留',()=>{
 const player=preparedHandCore('retire-hover-source').players['0'];
 const dismiss=vi.fn();
 const props={player,power:0,skills:[],canSelect:true,onSelect:vi.fn(),onPlaySkill:vi.fn(),onInspect:vi.fn(),onDismissHoverInspection:dismiss};
 const view=render(<FateHandSurface {...props}/>);dismiss.mockClear();
 view.rerender(<FateHandSurface {...props} player={{...player,hand:player.hand.slice(1)}}/>);
 expect(dismiss).toHaveBeenCalledOnce();
 dismiss.mockClear();view.rerender(<FateHandSurface {...props} player={{...player,hand:player.hand.slice(1)}}/>);
 expect(dismiss).not.toHaveBeenCalled();
});

const preparedHandCore = (seed: string, servantId?: string) => {
 const adapter=createReplayAdapter(FateDominationDomain,seed);
 let state=adapter.setup(['0','1','2']);
 for(const playerId of ['0','1','2']) {
  const identity=fateFixtureOpening[playerId].identities;
  state=adapter.execute(state,{type:'SELECT_MASTER',playerId,payload:{masterId:identity.masterId}}).state;
  state=adapter.execute(state,{type:'SELECT_SERVANT',playerId,payload:{servantId:playerId==='0' && servantId ? servantId : identity.servantId}}).state;
  state=adapter.execute(state,{type:'ADVANCE_PHASE',playerId,payload:{}}).state;
  expect(state.core.players[playerId].hand).toHaveLength(3);
 }
 expect(state.core.phase).toBe('outpost');
 return state.core;
};

it('战场攻击牌区直接显示暂选与已打出实例，零张时仍显示合计威力', () => {
 const core=preparedHandCore('inline-played-cards');
 const player={...core.players['0'],locationId:'miyama' as const};
 const first=player.hand[0];
 const second=player.hand[1];
 const props={power:7,player,skills:[],canSelect:true,onSelect:vi.fn(),onPlaySkill:vi.fn(),onInspect:vi.fn()};
 const view=render(<FateHandSurface {...props}/>);
 expect(screen.getByTestId('fate-play-area').previousElementSibling?.getAttribute('data-testid')).not.toBe('fate-played-browser-trigger');
 expect(screen.queryByText('已打出 · 0')).toBeNull();
 expect(screen.getByText('合计威力 7')).toBeTruthy();

 view.rerender(<FateHandSurface {...props} player={{...player,selectedAttackIds:[first.id],activeAttackIds:[second.id]}}/>);
 const playArea=screen.getByTestId('fate-play-area');
 expect(playArea.querySelectorAll('[data-card-id]')).toHaveLength(2);
 expect(playArea.querySelector(`[data-card-id="${first.id}"]`)?.getAttribute('data-card-zone')).toBe('staged');
 expect(playArea.querySelector(`[data-card-id="${second.id}"]`)?.getAttribute('data-card-zone')).toBe('active');
 expect(screen.queryByRole('dialog')).toBeNull();
 expect(screen.queryByTestId('fate-played-browser-trigger')).toBeNull();
});

it('待打出攻击由卡牌本体撤回到原手牌，检视不会更改选择，随后可再次选择', () => {
 const core=preparedHandCore('staged-card-retract');
 const player=core.players['0'];
 const stagedCard=player.hand[0];
 const definition=FATE_ATTACK_BY_ID[stagedCard.definitionId];
 const onInspect=vi.fn();
 function StatefulHand() {
  const [selectedIds,setSelectedIds]=useState([stagedCard.id]);
  return <FateHandSurface power={definition.basePower} player={{...player,selectedAttackIds:selectedIds}} skills={[]} canSelect onSelect={id=>setSelectedIds(previous=>previous.includes(id)?previous.filter(value=>value!==id):[...previous,id])} onPlaySkill={vi.fn()} onInspect={onInspect}/>;
 }
 render(<StatefulHand/>);
 const original=screen.getByTestId('fate-play-area').querySelector<HTMLButtonElement>(`[data-card-id="${stagedCard.id}"]`)!;
 expect(original.getAttribute('data-card-zone')).toBe('staged');
 fireEvent.contextMenu(original);
 expect(onInspect).toHaveBeenLastCalledWith(definition.assetPath,definition.name,true);
 expect(screen.getByTestId('fate-play-area').querySelector(`[data-card-id="${stagedCard.id}"]`)).not.toBeNull();
 fireEvent.click(original);
 const restored=screen.getByTestId('fate-domination-hand').querySelector<HTMLButtonElement>(`[data-card-id="${stagedCard.id}"]`)!;
 expect(restored.getAttribute('data-card-zone')).toBe('hand');
 fireEvent.click(restored);
 expect(screen.getByTestId('fate-play-area').querySelector(`[data-card-id="${stagedCard.id}"]`)?.getAttribute('data-card-zone')).toBe('staged');
});

it('0/2/5/10/20 张牌都留在同一直接牌区中，不复制成弹窗牌册', () => {
 const core=preparedHandCore('inline-played-density');
 const props={power:0,player:{...core.players['0'],locationId:'miyama' as const},skills:[],canSelect:false,onSelect:vi.fn(),onPlaySkill:vi.fn(),onInspect:vi.fn()};
 const view=render(<FateHandSurface {...props}/>);
 expect(screen.getByTestId('fate-played-cards').querySelectorAll('[data-card-id]')).toHaveLength(0);
 for (const count of [2,5,10,20]) {
  const cards=Array.from({length:count},(_,index)=>({id:`played-${index+1}`,definitionId:'cardA1'}));
  view.rerender(<FateHandSurface {...props} player={{...props.player,hand:cards,activeAttackIds:cards.map(card=>card.id)}} power={count*2}/>);
  const row=screen.getByTestId('fate-played-cards');
  expect(row.querySelectorAll('[data-card-id]')).toHaveLength(count);
  expect(Array.from(row.querySelectorAll<HTMLElement>('[data-card-id]')).map(card=>card.dataset.cardId)).toEqual(cards.map(card=>card.id));
  expect(screen.getByText(`合计威力 ${count*2}`)).toBeTruthy();
  expect(screen.queryByRole('dialog')).toBeNull();
 }
});

it('普通技能继续在技能牌区选择，已激活技能在原位牌面发动',async()=>{
 const core=preparedHandCore('inline-active-skill');
 const player=core.players['0'];
 const skills=[{skill:{id:'skill-a',name:'技能甲'},assetPath:'skill-a',available:true,abilityAvailable:true},{skill:{id:'skill-b',name:'技能乙'},assetPath:'skill-b',available:true}];
 const onPlaySkill=vi.fn();
 const props={power:7,player,skills,canSelect:false,onSelect:vi.fn(),onPlaySkill,onInspect:vi.fn()};
 const view=render(<FateHandSurface {...props}/>);
 expect(view.container.querySelectorAll('[data-card-zone="skill"]')).toHaveLength(2);
 view.rerender(<FateHandSurface {...props} player={{...player,activeSkills:['skill-a']}}/>);
 await waitFor(()=>expect(view.container.querySelectorAll('[data-card-zone="skill"]')).toHaveLength(1));
 const active=screen.getByRole('button',{name:'发动 技能甲'});
 expect(screen.getByTestId('fate-play-area').contains(active)).toBe(true);
 fireEvent.click(active);
 expect(onPlaySkill).toHaveBeenCalledExactlyOnceWith('skill-a');
});

it('骑乘在原手牌中选择和撤回，费用选择不直接提交',()=>{
 const core=preparedHandCore('riding-inline-hand');
 const player={...core.players['0'],mana:2,hand:[{id:'remote-instance',definitionId:'cardPreparation'}]};
 const onSelectionChange=vi.fn();
 const ridingChoice={interactionId:'riding-1',round:2,candidateIds:['remote-instance'],onConfirm:vi.fn(),onCancel:vi.fn(),onSelectionChange};
 render(<FateHandSurface power={0} player={player} skills={[]} canSelect onSelect={vi.fn()} onPlaySkill={vi.fn()} onInspect={vi.fn()} ridingChoice={ridingChoice}/>);
 fireEvent.click(screen.getByRole('button',{name:'选择坐骑召唤 远隔操作'}));
 expect(onSelectionChange).toHaveBeenLastCalledWith(['remote-instance']);
 expect(ridingChoice.onConfirm).not.toHaveBeenCalled();
 expect(screen.queryByTestId('fate-riding-controls')).toBeNull();
 fireEvent.click(screen.getByRole('button',{name:'取消骑乘选择 远隔操作'}));
 expect(onSelectionChange).toHaveBeenLastCalledWith([]);
});

it('骑乘交互更新时清理旧选择',async()=>{
 const core=preparedHandCore('riding-zero-choice');
 const player={...core.players['0'],mana:4,hand:[{id:'b1-instance',definitionId:'cardB1'}]};
 const first={interactionId:'riding-1',round:2,candidateIds:['b1-instance'],onConfirm:vi.fn(),onCancel:vi.fn()};
 const props={power:0,player,skills:[],canSelect:false,onSelect:vi.fn(),onPlaySkill:vi.fn(),onInspect:vi.fn()};
 const view=render(<FateHandSurface {...props} ridingChoice={first}/>);
 fireEvent.click(screen.getByRole('button',{name:'选择坐骑召唤 追击'}));
 view.rerender(<FateHandSurface {...props} ridingChoice={{...first,interactionId:'riding-2',round:3}}/>);
 await waitFor(()=>expect(screen.getByRole('button',{name:'选择坐骑召唤 追击'})).toHaveAttribute('aria-pressed','false'));
});

it('选牌焦点随实例从手牌移动到原位出牌区',()=>{
 const core=preparedHandCore('focus-inline-play-area');
 const player=core.players['0'];
 const props={power:7,player,skills:[],canSelect:true,onSelect:vi.fn(),onPlaySkill:vi.fn(),onInspect:vi.fn()};
 const view=render(<FateHandSurface {...props}/>);
 const handCard=view.container.querySelector<HTMLButtonElement>('[data-card-zone="hand"]')!;
 handCard.focus();
 view.rerender(<FateHandSurface {...props} player={{...player,selectedAttackIds:[player.hand[0].id]}}/>);
 expect(document.activeElement?.getAttribute('data-card-zone')).toBe('staged');
});

const preparePlayer = (seed: string, servantId = 'servant-saber') => preparedHandCore(seed, servantId).players['0'];
it('直选手牌时读屏提示选择与取消选择，并派发正确牌实例',()=>{
 const player=preparePlayer('hand-choice-accessible');
 const card=player.hand[0], name=FATE_ATTACK_BY_ID[card.definitionId].name;
 const onToggle=vi.fn();
 const props={power:0,player,skills:[],canSelect:false,onSelect:vi.fn(),onPlaySkill:vi.fn(),onInspect:vi.fn()};
 const choice={candidateIds:[card.id],selectedIds:[],maxSelections:1,onToggle};
 const view=render(<FateHandSurface {...props} handChoice={choice}/>);
 fireEvent.click(screen.getByRole('button',{name:`选择 ${name}`}));
 expect(onToggle).toHaveBeenCalledWith(card.id);
 view.rerender(<FateHandSurface {...props} handChoice={{...choice,selectedIds:[card.id]}}/>);
 expect(screen.getByRole('button',{name:`取消选择 ${name}`})).toHaveAttribute('aria-pressed','true');
});
it('焦点主动移到地图后，手牌状态更新不会抢回焦点',()=>{
 const player=preparePlayer('focus-map-does-not-steal');
 const props={power:7,player,skills:[],canSelect:true,onSelect:vi.fn(),onPlaySkill:vi.fn(),onInspect:vi.fn()};
 const view=render(<><div data-testid="fate-map-focus-target" tabIndex={0}>地图</div><FateHandSurface {...props}/></>);
 const handCard=view.container.querySelector<HTMLButtonElement>('[data-card-zone="hand"]')!;
 const mapTarget=screen.getByTestId('fate-map-focus-target');
 handCard.focus();
 mapTarget.focus();
 view.rerender(<><div data-testid="fate-map-focus-target" tabIndex={0}>地图</div><FateHandSurface {...props} player={{...player,selectedAttackIds:[player.hand[0].id]}}/></>);
 expect(document.activeElement).toBe(mapTarget);
});

it('技能跨区后保留焦点，但不抢走已转移到外部操作的焦点',()=>{
 const player=preparePlayer('focus-skill-cross-zone');
 const skill=player.skills[0];
 expect(skill).toBeDefined();
 const skills=[{skill:skill!,assetPath:'skill-a',available:true,abilityAvailable:true}];
 const props={power:7,player,skills,canSelect:false,onSelect:vi.fn(),onPlaySkill:vi.fn(),onInspect:vi.fn()};
 const view=render(<><button type="button">外部操作</button><FateHandSurface {...props}/></>);
 view.container.querySelector<HTMLButtonElement>('[data-card-zone="skill"]')!.focus();
 view.rerender(<><button type="button">外部操作</button><FateHandSurface {...props} player={{...player,activeSkills:[skill!.id]}}/></>);
 const activeSkill=screen.getByRole('button',{name:`发动 ${skill!.name}`});
 expect(document.activeElement).toBe(activeSkill);
 const outside=screen.getByRole('button',{name:'外部操作'});
 outside.focus();
 view.rerender(<><button type="button">外部操作</button><FateHandSurface {...props}/></>);
 expect(document.activeElement).toBe(outside);
});

it('点击骑乘来源取消选择后重开，不保留旧选牌',()=>{
 const player=preparePlayer('riding-cancel-reopen-same-id','servant-rider');
 const skill=player.skills.find(item=>item.id.startsWith('sc_iskandar_1'))!;
 const activePlayer={...player,activeSkills:[skill.id]};
 const card=player.hand.find(item=>(FATE_ATTACK_BY_ID[item.definitionId]?.manaCost??Infinity)<=player.mana)!;
 const onCancel=vi.fn();
 function ControlledRiderChoice() {
  const [open,setOpen]=useState(true);
  const ridingChoice=open?{interactionId:'same-id',round:2,candidateIds:[card.id],sourceSkillId:skill.id,onConfirm:vi.fn(),onCancel:()=>{onCancel();setOpen(false);}}:undefined;
  return <><button type="button" onClick={()=>setOpen(true)}>重开骑乘选择</button><FateHandSurface power={0} player={activePlayer} skills={[{skill,assetPath:'riding',available:false}]} canSelect={false} onSelect={vi.fn()} onPlaySkill={vi.fn()} onInspect={vi.fn()} ridingChoice={ridingChoice}/></>;
 }
 render(<ControlledRiderChoice/>);
 const cardName=FATE_ATTACK_BY_ID[card.definitionId].name;
 fireEvent.click(screen.getByRole('button',{name:`选择坐骑召唤 ${cardName}`}));
 fireEvent.click(screen.getByRole('button',{name:'取消骑乘'}));
 expect(onCancel).toHaveBeenCalledOnce();
 fireEvent.click(screen.getByRole('button',{name:'重开骑乘选择'}));
 expect(screen.getByRole('button',{name:`选择坐骑召唤 ${cardName}`})).toHaveAttribute('aria-pressed','false');
});

it('技能复制手牌攻击后通过 CardPreview 渲染原卡图，加威力直接贴卡面且上方仅保留干净复制标记',()=>{
 const player=preparePlayer('skill-copy-hand-attack-preview','servant-berserker');
 const skill=player.skills.find(item=>item.id.startsWith('sc_lance_1'))!;
 const activePlayer={...player,activeSkills:[skill.id]};
 const copies=[{proxyCardId:skill.id,sourceCardId:'0:cardQ2:1',sourceOwnerId:'0',printedDefinitionId:'cardQ2',createdBySkillId:skill.id,bonusPower:3}];
 const {container}=render(<FateHandSurface power={6} player={activePlayer} skills={[{skill,assetPath:'fate-domination/servants/lancelot-s1',available:false}]} copies={copies} canSelect={false} onSelect={vi.fn()} onPlaySkill={vi.fn()} onInspect={vi.fn()}/>);
 expect(screen.getByTestId('fate-played-cards').querySelector('[title="高速移动"]')).toBeTruthy();
 expect(screen.getByText('复制')).toBeInTheDocument();
 expect(screen.queryByText(/威\+3/)).toBeNull();
 const powerOverlay=container.querySelector('.fd-card-power-adjustment');
 expect(powerOverlay).toHaveAttribute('data-power-change','increase');
 expect(powerOverlay?.textContent).toBe('↑6');
 expect(screen.queryByRole('img',{name:'高速移动'})).toBeNull();
});

it('点击已打出的攻击牌与已激活技能卡面本体直接放大检视，不再误触发发动效果',()=>{
 const core=preparedHandCore('click-active-inspects-only');
 const cardDef=FATE_ATTACK_BY_ID.cardPreparation;
 const player={...core.players['0'],hand:[{id:'prep-1',definitionId:'cardPreparation'}],activeAttackIds:['prep-1'],activeSkills:['skill-active-1','skill-passive-1']};
 const skills=[
  {skill:{id:'skill-active-1',name:'可发动技能'},assetPath:'skill-1',available:false,abilityAvailable:true},
  {skill:{id:'skill-passive-1',name:'无主动技能'},assetPath:'skill-2',available:false,abilityAvailable:false},
 ];
 const onPlaySkill=vi.fn(),onInspect=vi.fn(),onRejectCard=vi.fn();
 const {container}=render(<FateHandSurface power={0} player={player} skills={skills} canSelect={false} onSelect={vi.fn()} onPlaySkill={onPlaySkill} canPlayAbility={id=>id==='prep-1'} onInspect={onInspect} onRejectCard={onRejectCard}/>);

 fireEvent.click(container.querySelector('[data-card-zone="active"][data-card-id="prep-1"]')!);
 expect(onInspect).toHaveBeenLastCalledWith(cardDef.assetPath,cardDef.name,true);
 expect(onPlaySkill).not.toHaveBeenCalled();

 fireEvent.click(container.querySelector('[data-tutorial-id="fate-card-skill-active-1"]')!);
 expect(onInspect).toHaveBeenLastCalledWith('skill-1','可发动技能',true);
 expect(onPlaySkill).not.toHaveBeenCalled();

 fireEvent.click(container.querySelector('[data-tutorial-id="fate-card-skill-passive-1"]')!);
 expect(onInspect).toHaveBeenLastCalledWith('skill-2','无主动技能',true);
 expect(onPlaySkill).not.toHaveBeenCalled();
 expect(onRejectCard).not.toHaveBeenCalled();
});

it('支持单张卡牌上方多效果按钮选择，并各自派发对应效果 id',()=>{
 const core=preparedHandCore('multi-effect-above-buttons');
 const player={...core.players['0'],hand:[{id:'atk-multi',definitionId:'cardPreparation'}],activeAttackIds:['atk-multi'],activeSkills:['skill-multi']};
 const skills=[{
  skill:{id:'skill-multi',name:'双效果技能'},
  assetPath:'skill-multi',
  available:false,
  abilityActions:[
   {id:'skill-multi:effect-a',label:'效果甲'},
   {id:'skill-multi:effect-b',label:'效果乙'},
  ],
 }];
 const onPlaySkill=vi.fn(),onInspect=vi.fn();
 const {container}=render(<FateHandSurface
  power={0}
  player={player}
  skills={skills}
  canSelect={false}
  onSelect={vi.fn()}
  onPlaySkill={onPlaySkill}
  getAbilityActions={id=>id==='atk-multi'?[{id:'atk-multi:action',label:'地利翻倍'},{id:'atk-multi:battle',label:'战果+2'}]:[]}
  onInspect={onInspect}
 />);

 const actionGroups=container.querySelectorAll('.fd-card-above-actions');
 expect(actionGroups).toHaveLength(2);
 fireEvent.click(screen.getByRole('button',{name:'效果甲 双效果技能'}));
 fireEvent.click(screen.getByRole('button',{name:'效果乙 双效果技能'}));
 fireEvent.click(screen.getByRole('button',{name:'地利翻倍 远隔操作'}));
 fireEvent.click(screen.getByRole('button',{name:'战果+2 远隔操作'}));
 expect(onPlaySkill.mock.calls).toEqual([
  ['skill-multi:effect-a'],
  ['skill-multi:effect-b'],
  ['atk-multi:action'],
  ['atk-multi:battle'],
 ]);
 expect(onInspect).not.toHaveBeenCalled();
});

it('卡面威力格按增减与复制加成直接贴卡面渲染，暗置牌不显示威力覆盖',()=>{
 const core=preparedHandCore('card-face-power-overlays');
 const player={
  ...core.players['0'],
  hand:[
   {id:'buffed-card',definitionId:'cardB1'},
   {id:'debuffed-card',definitionId:'cardA2'},
   {id:'facedown-card',definitionId:'cardQ1'},
  ],
  activeAttackIds:['buffed-card','debuffed-card','facedown-card'],
  faceDownAttackIds:['facedown-card'],
 };
 const powerMap=new Map<string,{base:number;current:number}>([
  ['buffed-card',{base:2,current:5}],
  ['debuffed-card',{base:3,current:0}],
 ]);
 const props={
  power:5,
  player,
  skills:[],
  canSelect:false,
  onSelect:vi.fn(),
  onPlaySkill:vi.fn(),
  onInspect:vi.fn(),
  getCardPower:(id:string,faceDown?:boolean)=>faceDown?undefined:powerMap.get(id),
 };
 const view=render(<FateHandSurface {...props}/>);
 const buffed=view.container.querySelector('[data-card-id="buffed-card"] .fd-card-power-adjustment')!;
 expect(buffed).toHaveAttribute('data-power-change','increase');
 expect(buffed.textContent).toBe('↑5');
 const debuffed=view.container.querySelector('[data-card-id="debuffed-card"] .fd-card-power-adjustment')!;
 expect(debuffed).toHaveAttribute('data-power-change','decrease');
 expect(debuffed.textContent).toBe('↓0');
 expect(view.container.querySelector('[data-card-id="facedown-card"] .fd-card-power-adjustment')).toBeNull();

 const candidatesById=new Map([
  ['buffed-card',{
   cardId:'buffed-card',
   ownerId:'0',
   definitionId:'cardB1',
   printed:{id:'cardB1',name:'追击',assetPath:FATE_ATTACK_BY_ID.cardB1.assetPath,manaCost:0,basePower:2,type:'力量',kind:'hand' as const},
   selfControlled:true,
   originalCost:0,
   manaCost:0,
   bonusPower:3,
   affordable:true,
   sourceZone:'active-attack' as const,
  }],
 ]);
 view.rerender(<FateHandSurface {...props} copyChoice={{skillId:'sc_lance_1:0',candidatesById,onSelectTarget:vi.fn(),onCancel:vi.fn()}}/>);
 const bonus=view.container.querySelector('[data-card-id="buffed-card"] .fd-card-power-adjustment')!;
 expect(bonus).toHaveAttribute('data-power-change','bonus');
 expect(bonus.textContent).toBe('+3');
 expect(screen.queryByText('+3 威力')).toBeNull();
});

it.each(FATE_SERVANTS)('$name 的三张技能牌可分别检视原图且不误发动', servant => {
 const adapter = createReplayAdapter(FateDominationDomain, 'servant-inspection-' + servant.id);
 const opening = adapter.setup(['0', '1', '2']);
 const state = adapter.execute(opening, {type: 'SELECT_SERVANT', playerId: '0', payload: { servantId: servant.id }}).state;
 const player = state.core.players['0'];
 expect(player.servantId).toBe(servant.id);
 const skills = servantSkillsFor(player).map(({skill, index}) => ({
   skill, assetPath: servant.skillAssetPaths[index], available: false,
 }));
 expect(skills).toHaveLength(3);
 const onInspect = vi.fn(), onPlaySkill = vi.fn(), onSelect = vi.fn();
 const {container} = render(<FateHandSurface player={player} power={0} skills={skills} canSelect={false}
   onSelect={onSelect} onPlaySkill={onPlaySkill} onInspect={onInspect}/>);
 for (const {skill} of skills) {
   const slot = container.querySelector<HTMLElement>(`[data-skill-slot="${skill.id}"]`)!;
   fireEvent.click(within(slot).getByRole('button', {name: '放大' + skill.name}));
   expect(onInspect).toHaveBeenLastCalledWith('fate-domination/skills/' + skill.id.split(':')[0], skill.name, true);
 }
 expect(onPlaySkill).not.toHaveBeenCalled();
 expect(onSelect).not.toHaveBeenCalled();
});
