import './helpers/i18n';
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { createSeededRandom } from '../../../engine';
import { FateDominationDomain } from '../domain';
import { FateTokiomiItems } from '../ui/FateTokiomiItems';

vi.mock('../../../components/common/media/CardPreview',()=>({CardPreview:({title}:{title:string})=><span>{title}</span>}));

it('道具区展示四件道具，并按合法目标发送借用命令',()=>{
    const core=FateDominationDomain.setup(['0','1','2'],createSeededRandom('tokiomi-ui'));
    core.turnOrder=['0','1','2'];core.phase='action';core.currentPlayerId='1';
    core.players['0'].masterId='m_tokiomi';
    core.players['1'].hand=core.players['1'].deck.slice(0,3);core.players['1'].deck=core.players['1'].deck.slice(3);
    const onUse=vi.fn();
    const view=render(<FateTokiomiItems core={core} actorId="1" blocked={false} nameFor={id=>`席位${id}`} onUse={onUse} onChooseSword={vi.fn()} onChooseMeter={vi.fn()} onInspect={vi.fn()}/>);
    fireEvent.click(screen.getByLabelText('时臣的道具 · 席位0'));
    expect(screen.getByRole('button',{name:'宝石'})).toBeTruthy();
    expect(view.container.querySelector('.fd-item-name')).toBeNull();
    fireEvent.click(screen.getByRole('button',{name:'宝石'}));
    expect(onUse).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button',{name:'购买'}));
    expect(onUse).toHaveBeenCalledWith({ownerId:'0',item:'gem'});
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByLabelText('时臣的道具 · 席位0'));
    expect(screen.getByRole('button',{name:'水银剑'})).toBeTruthy();
    expect(screen.getByRole('button',{name:'魔导书'})).toBeTruthy();
    expect(screen.getByRole('button',{name:'魔力计'}).hasAttribute('disabled')).toBe(true);
});
