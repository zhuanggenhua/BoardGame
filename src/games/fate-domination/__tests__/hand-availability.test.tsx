import './helpers/i18n';
import {fireEvent,render,screen} from '@testing-library/react';
import {expect,it,vi} from 'vitest';
import {createReplayAdapter} from '../../../engine/adapter';
import {FateDominationDomain} from '../domain';
import {FATE_ATTACK_CARDS} from '../data';
import {FateHandSurface} from '../ui/FateHandSurface';

vi.mock('../../../components/common/media/OptimizedImage',()=>({OptimizedImage:({alt}:{alt:string})=><span>{alt}</span>}));
vi.mock('../../../components/common/media/CardPreview',()=>({CardPreview:({title}:{title:string})=><span>{title}</span>}));

it('已打出且仍能发动的普通牌显示可用；进入骑乘后不能再提示或发动该能力',()=>{
 const player=createReplayAdapter(FateDominationDomain,'available-card').setup(['0','1','2']).core.players['0'];
 const card=FATE_ATTACK_CARDS[0];player.hand=[{id:'active-card',definitionId:card.id}];player.activeAttackIds=['active-card'];
 const activate=vi.fn();
 const props={player,power:0,skills:[],canSelect:false,onSelect:vi.fn(),onPlaySkill:activate,canPlayAbility:()=>true,onInspect:vi.fn()};
 const view=render(<FateHandSurface {...props}/>);
 const button=screen.getByRole('button',{name:`发动 ${card.name}`});
 fireEvent.click(button);expect(activate).toHaveBeenCalledExactlyOnceWith('active-card');activate.mockClear();
 view.rerender(<FateHandSurface {...props} ridingChoice={{interactionId:'riding',round:1,candidateIds:[],onConfirm:vi.fn(),onCancel:vi.fn()}}/>);
 expect(screen.queryByRole('button',{name:`发动 ${card.name}`})).toBeNull();
 const cardButton=view.container.querySelector<HTMLButtonElement>('[data-card-id="active-card"]')!;
 expect(cardButton.classList.contains('is-available')).toBe(false);fireEvent.click(cardButton);expect(activate).not.toHaveBeenCalled();
});

it('普通草稿可选合法技能，进入骑乘后右侧技能变为不可选',()=>{
 const player=createReplayAdapter(FateDominationDomain,'available-skills').setup(['0','1','2']).core.players['0'];
 const skills=player.skills.map(skill=>({skill,assetPath:'skills/'+skill.id,available:true}));
 const select=vi.fn();
 const props={player,power:0,skills,canSelect:true,onSelect:select,onPlaySkill:vi.fn(),onInspect:vi.fn()};
 const view=render(<FateHandSurface {...props}/>);
 for(const {skill} of skills)expect(screen.getByRole('button',{name:`选择 ${skill.name}`} )).toHaveAttribute('aria-disabled','false');
 view.rerender(<FateHandSurface {...props} ridingChoice={{interactionId:'riding',round:1,candidateIds:[],onConfirm:vi.fn(),onCancel:vi.fn()}}/>);
 for(const {skill} of skills){const button=screen.getByRole('button',{name:`选择 ${skill.name}`});expect(button).toHaveAttribute('aria-disabled','true');fireEvent.click(button);}
 expect(select).not.toHaveBeenCalled();
});

it('工房仍可切换暗置，只有战场显示合计威力',()=>{
 const player=createReplayAdapter(FateDominationDomain,'location-power').setup(['0','1','2']).core.players['0'];
 const props={player:{...player,locationId:'workshop' as const},power:0,skills:[],canSelect:true,onSelect:vi.fn(),onPlaySkill:vi.fn(),onInspect:vi.fn()};
 const view=render(<FateHandSurface {...props}/>);
 expect(screen.queryByText('合计威力 0')).toBeNull();
 const mode=screen.getByRole('button',{name:'暗置选牌'});
 fireEvent.click(mode);
 expect(mode).toHaveAttribute('aria-pressed','true');
 view.rerender(<FateHandSurface {...props} player={{...player,locationId:'miyama'}} power={3}/>);
 expect(screen.getByText('合计威力 3')).toBeVisible();
});
