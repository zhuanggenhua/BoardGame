import './helpers/i18n';
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { createSeededRandom } from '../../../engine';
import { FateDominationDomain } from '../domain';
import { FateRinGems } from '../ui/FateRinGems';

it('宝石界面展示剩余量和首回合提示，并进入手牌重抽选择',()=>{
 const core=FateDominationDomain.setup(['0','1','2'],createSeededRandom('rin-ui'));
 core.phase='action';core.currentPlayerId='0';const p=core.players['0'];p.masterId='m_rin';p.rinGems=10;p.locationId='miyama';
 p.hand=p.deck.slice(0,3);p.deck=p.deck.slice(3);
 const onUse=vi.fn(),onChooseRedraw=vi.fn();render(<FateRinGems core={core} actorId="0" blocked={false} onUse={onUse} onChooseRedraw={onChooseRedraw}/>);
 fireEvent.click(screen.getByText('宝石剩余 10'));
 expect(screen.getByText(/第一回合须使用令咒/)).toBeTruthy();
 fireEvent.click(screen.getByRole('button',{name:'宝石：弃牌重抽'}));
 expect(onChooseRedraw).toHaveBeenCalledOnce();expect(onUse).not.toHaveBeenCalled();
});
