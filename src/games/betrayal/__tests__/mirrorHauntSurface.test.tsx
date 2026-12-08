/* @vitest-environment happy-dom */
import React from 'react';
import { cleanup, fireEvent, render as renderUi, screen } from '@testing-library/react';
import i18next from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import betrayalZh from '../../../../public/locales/zh-CN/game-betrayal.json';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BetrayalMirrorHauntSurface } from '../mirrorHauntSurface';
import { BETRAYAL_COMMANDS } from '../commands';
import { applyBetrayalCommand } from '../testing/firstScenarioTestUtils';
import { activateTestExplorer, BetrayalDomain, prepareMirrorCurseBreaker, triggerUponReflectionHaunt, type BetrayalCore } from './helpers/firstScenarioRuntimeHarness';

afterEach(cleanup);
const testI18n = i18next.createInstance();
await testI18n.use(initReactI18next).init({ lng: 'zh-CN', resources: { 'zh-CN': { 'game-betrayal': betrayalZh } }, initImmediate: false });
const render = (element: React.ReactElement) => renderUi(element, { wrapper: ({ children }) => <I18nextProvider i18n={testI18n}>{children}</I18nextProvider> });

describe('镜中作祟页面操作', () => {
  it('只给揭秘者显示秘密并可将牌交给存活英雄', () => {
    const core = triggerUponReflectionHaunt();
    activateTestExplorer(core, '0');
    core.eventOrder = [{ name: '阴影扑面', description: '测试事件内容' }];
    core.deckCounts.event = 1;
    const onHint = vi.fn();
    render(<BetrayalMirrorHauntSurface core={core} viewerPlayerId="0" explorers={[core.currentExplorer, ...core.otherExplorers]} canAct onHint={onHint} onBreakCurse={vi.fn()} />);
    expect(screen.getByTestId('betrayal-mirror-secret').textContent).toContain(core.scenarioRuntime.uponReflection!.secretCombination!.roomName);
    fireEvent.change(screen.getByLabelText('镜中提示事件牌'), { target: { value: '阴影扑面' } });
    expect(screen.getByText('测试事件内容')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('镜中提示目标'), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: '给予镜中提示' }));
    expect(onHint).toHaveBeenCalledWith('阴影扑面', '1');
    expect(screen.queryByRole('option', { name: core.currentExplorer.displayName })).toBeNull();
  });

  it('英雄视角不显示秘密，选择属性和持有的预兆后提交', () => {
    const core = triggerUponReflectionHaunt();
    const attempt = prepareMirrorCurseBreaker(core);
    const heroView = BetrayalDomain.playerView?.(core, '1') as BetrayalCore;
    const onBreakCurse = vi.fn();
    render(<BetrayalMirrorHauntSurface core={heroView} viewerPlayerId="1" explorers={[heroView.currentExplorer, ...heroView.otherExplorers]} canAct onHint={vi.fn()} onBreakCurse={onBreakCurse} />);
    expect(screen.queryByTestId('betrayal-mirror-secret')).toBeNull();
    fireEvent.change(screen.getByLabelText('破咒属性'), { target: { value: attempt.trait } });
    const omen = heroView.currentExplorer.inventory.find((card) => card.kind === 'omen')!;
    fireEvent.change(screen.getByLabelText('破咒预兆'), { target: { value: omen.id } });
    fireEvent.click(screen.getByRole('button', { name: '破咒' }));
    expect(onBreakCurse).toHaveBeenCalledWith(attempt.trait, omen.id);
  });

  it('收到提示的英雄即使不在自己回合也能读到事件内容', () => {
    let core = triggerUponReflectionHaunt();
    activateTestExplorer(core, '0');
    core.eventOrder = [{ name: '阴影扑面', description: '这是一张镜中提示。' }];
    core.deckCounts.event = 1;
    core = applyBetrayalCommand(core, BETRAYAL_COMMANDS.GIVE_MIRROR_HINT, '0', { eventName: '阴影扑面', targetPlayerId: '1' });
    const view = BetrayalDomain.playerView!(core, '1');
    const { rerender } = render(<BetrayalMirrorHauntSurface core={view} viewerPlayerId="1" explorers={[view.currentExplorer, ...view.otherExplorers]} canAct={false} onHint={vi.fn()} onBreakCurse={vi.fn()} />);
    expect(screen.getByTestId('betrayal-mirror-received-hint').textContent).toContain('这是一张镜中提示。');
    const otherView = BetrayalDomain.playerView!(core, '2');
    rerender(<BetrayalMirrorHauntSurface core={otherView} viewerPlayerId="2" explorers={[otherView.currentExplorer, ...otherView.otherExplorers]} canAct={false} onHint={vi.fn()} onBreakCurse={vi.fn()} />);
    expect(screen.queryByTestId('betrayal-mirror-received-hint')).toBeNull();
  });
});
