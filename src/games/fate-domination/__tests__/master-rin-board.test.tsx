import './helpers/i18n';
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { createSeededRandom } from '../../../engine';
import { FateDominationDomain } from '../domain';
import { FateRinGems } from '../ui/FateRinGems';

it('宝石徽章展示剩余量且不复述卡面规则，并进入手牌重抽选择',()=>{
 const core=FateDominationDomain.setup(['0','1','2'],createSeededRandom('rin-ui'));
 core.phase='action';core.currentPlayerId='0';const p=core.players['0'];p.masterId='m_rin';p.rinGems=10;p.locationId='miyama';
 p.hand=p.deck.slice(0,3);p.deck=p.deck.slice(3);
 const onUse=vi.fn(),onChooseRedraw=vi.fn(),onInspect=vi.fn();render(<FateRinGems core={core} actorId="0" blocked={false} onUse={onUse} onChooseRedraw={onChooseRedraw} onInspect={onInspect}/>);
 fireEvent.click(screen.getByLabelText('宝石剩余 10'));
 expect(screen.queryByText(/第一回合须使用令咒/)).toBeNull();
 expect(screen.queryByRole('button',{name:/^宝石[：:]/})).toBeNull();
 for(const name of ['获得 1 魔力','打出阴炁弹','弃牌重抽']) expect(screen.getByRole('button',{name,exact:true})).toBeTruthy();
 fireEvent.click(screen.getByRole('button',{name:'放大宝石'}));
 expect(onInspect).toHaveBeenCalledWith('fate-domination/master-components/m_rin/gems','宝石');
 expect(onUse).not.toHaveBeenCalled();
 for(const [name,option] of [['获得 1 魔力','mana'],['打出阴炁弹','gandr']] as const){
  fireEvent.click(screen.getByRole('button',{name,exact:true}));
  expect(onUse).toHaveBeenLastCalledWith({option});
  expect(screen.queryByRole('button',{name,exact:true})).toBeNull();
  fireEvent.click(screen.getByLabelText('宝石剩余 10'));
 }
 onUse.mockClear();
 fireEvent.click(screen.getByRole('button',{name:'弃牌重抽'}));
 expect(onChooseRedraw).toHaveBeenCalledOnce();expect(onUse).not.toHaveBeenCalled();
});
