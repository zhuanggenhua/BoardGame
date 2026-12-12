import './helpers/i18n';
import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { createReplayAdapter } from '../../../engine/adapter';
import { FateDominationDomain } from '../domain';
import { FateSelfDock } from '../ui/FateSelfDock';
import { createSeededRandom } from '../../../engine';
import { finishFateRoundEvents, reduceFateRound } from '../domain/roundLifecycle';

it('御主切换后本人面板随权威身份更新立绘与令咒数量', () => {
    const state = createReplayAdapter(FateDominationDomain, 'shinji-board').setup(['0', '1']);
    let core = FateDominationDomain.reduce(state.core, { type: 'MASTER_SELECTED', payload: { playerId: '0', masterId: 'm_shinji' }, timestamp: 0 });
    const props = { playerId: '0', name: '玩家', sealEnabled: false, onDetail: vi.fn(), onSeal: vi.fn(), onPile: vi.fn(), canActivateAbility: () => false, onActivateAbility: vi.fn(), onAbilityTipChange: vi.fn() };
    const view = render(<FateSelfDock core={core} {...props} />);
    expect(screen.getByLabelText('间桐慎二')).toBeTruthy();
    core.players['0'].commandSpells = 0;
    core.players['1'].masterId = 'm_waver';
    const event = finishFateRoundEvents(core, [], createSeededRandom('shinji-board'), { timestamp: 1 }).find(value => value.type === 'BATTLE_RESOLVED');
    if (!event || event.type !== 'BATTLE_RESOLVED') throw new Error('missing round event');
    core = reduceFateRound(core, event);
    view.rerender(<FateSelfDock core={core} {...props} />);
    expect(screen.getByLabelText('间桐樱')).toBeTruthy();
    expect(screen.queryByLabelText('间桐慎二')).toBeNull();
    expect(view.container.querySelectorAll('.fd-self-seal-card')).toHaveLength(2);
});
