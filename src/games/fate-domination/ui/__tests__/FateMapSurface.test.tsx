import {act, render, screen, fireEvent} from '@testing-library/react';
import {expect, it, vi} from 'vitest';
import {createReplayAdapter} from '../../../../engine/adapter';
import {FateDominationDomain} from '../../domain';
import {FATE_EVENTS,FATE_SERVANT_BY_ID,FATE_SITUATIONS} from '../../data';
import {FateMapSurface} from '../FateMapSurface';
const cameraProps = vi.hoisted(() => vi.fn());
const resizeLifecycle = vi.hoisted(() => ({ created: 0, observed: 0, disconnected: 0 }));
vi.mock('../../../../engine/mapRenderer', () => ({PixiMapSceneHost: (props: unknown) => { cameraProps(props); return <div data-testid="pixi-camera"/>; }}));
vi.mock('../../../../core/AssetLoader', () => ({getRuntimeImageCandidateUrls: (asset: string) => [asset]}));
vi.mock('../../../../components/common/media/OptimizedImage', () => ({OptimizedImage: ({src,alt}: {src:string;alt:string}) => <img src={src} alt={alt}/>}));
vi.stubGlobal('ResizeObserver', class {constructor(){resizeLifecycle.created++;} observe(){resizeLifecycle.observed++;} disconnect(){resizeLifecycle.disconnected++;}});
it('地图资源缓慢加载时提示，完成或失败后消失', () => {
 vi.useFakeTimers();
 try {
  const core=createReplayAdapter(FateDominationDomain,'map-loading').setup(['0','1','2']).core;
  render(<FateMapSurface core={core} locale="zh-CN" legalLocations={[]} onLocation={vi.fn()} onInspect={vi.fn()}/>);
  act(() => vi.advanceTimersByTime(300));
  expect(screen.getByRole('status')).toBeInTheDocument();
  act(() => cameraProps.mock.lastCall![0].onResourceStateChange({status:'ready',resourceUrl:''}));
  expect(screen.queryByRole('status')).toBeNull();
  act(() => cameraProps.mock.lastCall![0].onResourceStateChange({status:'loading',resourceUrl:'/card'}));
  act(() => vi.advanceTimersByTime(300));
  expect(screen.getByRole('status')).toBeInTheDocument();
  act(() => cameraProps.mock.lastCall![0].onResourceStateChange({status:'error',resourceUrl:'/card',error:new Error('failed')}));
  expect(screen.queryByRole('status')).toBeNull();
 } finally { vi.useRealTimers(); }
});
it('局势和事件改变时只遮住变化牌位，等当前版本绘制后恢复', () => {
 const core=createReplayAdapter(FateDominationDomain,'situation-transition').setup(['0','1','2']).core;
 core.currentEvents.miyama=[FATE_EVENTS.find(card=>card.id==='fuyuki_E3')!,FATE_EVENTS.find(card=>card.id==='fuyuki_E4')!];
 const props={core,locale:'zh-CN',legalLocations:[],onLocation:vi.fn(),onInspect:vi.fn()};
 const view=render(<FateMapSurface {...props}/>);
 const masks=()=>view.container.querySelectorAll('[data-fate-card-loading]');
 const version=()=>cameraProps.mock.lastCall![0].presentationVersion as string;
 const report=(value:string)=>act(()=>cameraProps.mock.lastCall![0].onPresentationReady(value));
 const first=version();report(first);expect(masks()).toHaveLength(0);
 core.situation=FATE_SITUATIONS.find(card=>card.id!==core.situation.id)!;
 core.currentEvents={...core.currentEvents,miyama:[...core.currentEvents.miyama].reverse()};
 view.rerender(<FateMapSurface {...props}/>);
 expect(masks()).toHaveLength(3);
 report(first);expect(masks()).toHaveLength(3);
 report(version());expect(masks()).toHaveLength(0);
 view.rerender(<FateMapSurface {...props} locale="en"/>);
 expect(masks().length).toBeGreaterThanOrEqual(5);
 report(version());expect(masks()).toHaveLength(0);
});
it('连续切换时保留中间版本的牌位遮罩，直到最新版本绘制', () => {
 const core=createReplayAdapter(FateDominationDomain,'rapid-card-transition').setup(['0','1','2']).core;
 const events=FATE_EVENTS.filter(card=>['fuyuki_E3','fuyuki_E4','fuyuki_E5'].includes(card.id));
 expect(events).toHaveLength(3);
 core.currentEvents={...core.currentEvents,miyama:events.slice(0,2)};
 const props={core,locale:'zh-CN',legalLocations:[],onLocation:vi.fn(),onInspect:vi.fn()};
 const view=render(<FateMapSurface {...props}/>);
 const version=()=>cameraProps.mock.lastCall![0].presentationVersion as string;
 const report=(value:string)=>act(()=>cameraProps.mock.lastCall![0].onPresentationReady(value));
 const masks=()=>Array.from(view.container.querySelectorAll<HTMLElement>('[data-fate-card-loading]'));
 report(version());
 core.currentEvents={...core.currentEvents,miyama:events};
 view.rerender(<FateMapSurface {...props}/>);
 const intermediate=version();
 expect(masks().some(mask=>mask.style.left==='889px' && mask.style.top==='430px')).toBe(true);
 core.currentEvents={...core.currentEvents,miyama:events.slice(0,1)};
 view.rerender(<FateMapSurface {...props}/>);
 expect(masks().some(mask=>mask.style.left==='889px' && mask.style.top==='430px')).toBe(true);
 report(intermediate);
 expect(masks().some(mask=>mask.style.left==='889px' && mask.style.top==='430px')).toBe(true);
 report(version());
 expect(masks()).toHaveLength(0);
});
it('按中文规则准备牌堆：事件牌库暗置于板面B1 Objectives，检视不泄露牌库正面', () => {
 const core=createReplayAdapter(FateDominationDomain,'map-slots').setup(['0','1','2']).core;
 const inspect=vi.fn();
 render(<FateMapSurface core={core} locale="zh-CN" legalLocations={[]} onLocation={vi.fn()} onInspect={inspect}/>);
 const deck=screen.getByRole('button',{name:/检视事件牌库/});
 // CHM 准备牌堆：事件暗置 B1；棋盘合同：B1 为左列第二行 Objectives。
 expect(deck.style.left).toBe('130px');expect(deck.style.top).toBe('430px');
 expect(document.querySelector<HTMLElement>('.fd-event-deck-count:not(.fd-situation-deck-count)')?.style.top).toBe('704px');
 fireEvent.click(deck);expect(inspect).toHaveBeenCalledWith('fate-domination/events/back',expect.stringContaining('事件牌库'));
 const situation=screen.getByRole('button',{name:`检视${core.situation.name}`});expect(situation.style.left).toBe('418px');expect(situation.style.top).toBe('50px');
 const situationDeck=screen.getByRole('button',{name:/检视局势牌库/});expect(situationDeck.style.left).toBe('130px');expect(situationDeck.style.top).toBe('50px');
});
it('棋盘战果标记跟随公开分数，七人同分时都在同一印刷圆位内', () => {
 const ids = ['0', '1', '2', '3', '4', '5', '6'];
 const core = createReplayAdapter(FateDominationDomain, 'map-victory-track').setup(ids).core;
 const props = { core, locale: 'zh-CN', legalLocations: [], onLocation: vi.fn(), onInspect: vi.fn() };
 const view = render(<FateMapSurface {...props}/>);
 const marks = () => Array.from(view.container.querySelectorAll<HTMLElement>('[data-fate-victory-seat]'));
 const initial = marks();
 expect(initial.map(mark => mark.dataset.fateVictorySeat)).toEqual(ids);
 expect(new Set(initial.map(mark => `${mark.style.left}/${mark.style.top}`)).size).toBe(7);
 expect(initial.every(mark => Math.hypot(parseFloat(mark.style.left) - 1512, parseFloat(mark.style.top) - 1091) + parseFloat(mark.style.width) / 2 <= 41.001)).toBe(true);

 core.players['0'].victoryPoints = 12;
 core.players['1'].victoryPoints = -2;
 core.players['2'].victoryPoints = 42;
 core.players['3'].victoryPoints = 39;
 core.players['3'].eliminated = true;
 view.rerender(<FateMapSurface {...props}/>);
 const seat = (id: string) => marks().find(mark => mark.dataset.fateVictorySeat === id)!;
 expect([seat('0').style.left, seat('0').style.top]).toEqual(['1624px', '868px']);
 expect([seat('3').style.left, seat('3').style.top, seat('3').dataset.eliminated]).toEqual(['1846px', '86px', 'true']);
 expect([seat('1').textContent, seat('2').textContent]).toEqual(['-2', '42']);
 expect(parseFloat(seat('1').style.top)).toBeGreaterThan(1091);
 expect(parseFloat(seat('2').style.top)).toBeLessThan(86);
});

it('本人棋子直接选择移动，合法地点按钮直接提交目的地', () => {
 const core=createReplayAdapter(FateDominationDomain,'map-pawn').setup(['0','1','2']).core;
 core.battlefield.miyama.playerIds=['0','1'];core.players['0'].locationId='miyama';core.players['1'].locationId='miyama';
 const onPawn=vi.fn(), onLocation=vi.fn();
 render(<FateMapSurface core={core} locale="zh-CN" movablePlayerId="0" moving legalLocations={['shinto']} onPawn={onPawn} onLocation={onLocation} onInspect={vi.fn()}/>);
 const pawn=screen.getByRole('button',{name:/玩家1位于/});fireEvent.click(pawn);expect(onPawn).toHaveBeenCalledOnce();expect(pawn.getAttribute('aria-pressed')).toBe('true');
 expect(screen.getByRole('button',{name:/玩家2位于/}).hasAttribute('disabled')).toBe(true);
 fireEvent.click(screen.getByTestId('fate-domination-location-shinto'));expect(onLocation).toHaveBeenCalledExactlyOnceWith('shinto');
});
it('教程限制移动地点时，未允许的工房和侦察不显示目标标签', () => {
 const core=createReplayAdapter(FateDominationDomain,'tutorial-move-targets').setup(['0','1','2']).core;
 core.phase='action';
 const props={core,locale:'zh-CN',moving:true,legalLocations:['workshop','recon','shinto'] as const,onLocation:vi.fn(),onInspect:vi.fn()};
 const view=render(<FateMapSurface {...props} canUseLocation={id=>id==='recon'}/>);
 expect(screen.getByTestId('fate-domination-location-workshop').querySelector('.fd-recon-target-label')).toBeNull();
 expect(screen.getByTestId('fate-domination-location-workshop')).toHaveClass('is-tutorial-unavailable');
 expect(screen.getByTestId('fate-domination-location-recon').querySelector('.fd-recon-target-label')).toHaveTextContent('侦察');
 view.rerender(<FateMapSurface {...props} canUseLocation={id=>id==='workshop'}/>);
 expect(screen.getByTestId('fate-domination-location-recon').querySelector('.fd-recon-target-label')).toBeNull();
 expect(screen.getByTestId('fate-domination-location-workshop').querySelector('.fd-recon-target-label')).toHaveTextContent('魔术工房');
});
it('神威车轮只高亮指定的事件卡并直接点击目标',()=>{
 const core=createReplayAdapter(FateDominationDomain,'chariot-map-target').setup(['0','1','2']).core;
 const event=core.currentEvents.miyama[0],choose=vi.fn(),inspect=vi.fn();
 render(<FateMapSurface core={core} locale="zh-CN" legalLocations={[]} onLocation={vi.fn()} onInspect={inspect} chariotTargetIds={[event.id]} onChariotTarget={choose}/>);
 const target=screen.getByRole('button',{name:`选择事件 ${event.name}`});
 expect(target.classList.contains('is-chariot-target')).toBe(true);
 fireEvent.contextMenu(target);expect(inspect).toHaveBeenCalledExactlyOnceWith(event.assetPath,event.name);
 fireEvent.click(target);expect(choose).toHaveBeenCalledExactlyOnceWith(event.id);expect(inspect).toHaveBeenCalledOnce();
});

it('观察他席部署时仍能锚定地图上的下一合法点位，但不开放本席输入',()=>{
 const core=createReplayAdapter(FateDominationDomain,'map-observe-deployment').setup(['0','1','2']).core;
 core.phase='outpost';
 render(<FateMapSurface core={core} locale="zh-CN" legalLocations={[]} onLocation={vi.fn()} onInspect={vi.fn()}/>);
 expect(document.querySelector('[data-tutorial-id="fate-deployment-shinto"]')).toBeTruthy();
 expect(screen.queryByRole('button',{name:/部署到新都/})).toBeNull();
});

it('场地牌按事件槽位同规格入槽，满槽时重叠在最后一张事件卡下方，不占部署点', () => {
 const core = createReplayAdapter(FateDominationDomain, 'field-attack-slots').setup(['0', '1', '2']).core;
 const servant = FATE_SERVANT_BY_ID['servant-gilles'];
 const skill = servant.skillCards!.find(card => card.id === 'sc_gilles_np')!;
 core.players['0'] = { ...core.players['0'], servantId: servant.id, skills: [skill] };
 core.battlefieldAttacks = [{ playerId: '0', skillId: skill.id, locationId: 'miyama' }];
 const onInspect = vi.fn(), onLocation = vi.fn();
 const props = { core, viewerId: '0', locale: 'zh-CN', legalLocations: [] as const, onInspect, onLocation };
 const view = render(<FateMapSurface {...props}/>);
 const fieldCard = () => view.container.querySelector<HTMLButtonElement>('[data-fate-field-attack]')!;
 expect([fieldCard().style.left, fieldCard().style.top, fieldCard().style.width, fieldCard().style.height]).toEqual(['653px', '430px', '226px', '316px']);

 core.phase = 'outpost';
 core.battlefield.miyama.playerIds = ['1', '2'];
 core.players['1'] = { ...core.players['1'], locationId: 'miyama', deploymentSlot: 0 };
 core.players['2'] = { ...core.players['2'], locationId: 'miyama', deploymentSlot: 1 };
 view.rerender(<FateMapSurface {...props} legalLocations={['miyama']}/>);
 const freeDeployment = screen.getByTestId('fate-domination-location-miyama');
 expect(freeDeployment.dataset.fateSlot).toBe('none');
 expect(parseFloat(fieldCard().style.left) + parseFloat(fieldCard().style.width)).toBeLessThan(parseFloat(freeDeployment.style.left));
 fireEvent.click(freeDeployment);
 expect(onLocation).toHaveBeenLastCalledWith('miyama', null);
 fireEvent.click(fieldCard());
 expect(onInspect).toHaveBeenCalledExactlyOnceWith(servant.skillAssetPaths[servant.skillCards!.indexOf(skill)], skill.name);

 // 三个事件槽全满时，重叠到第三张事件卡下方
 core.currentEvents = { ...core.currentEvents, miyama: [core.miyamaEvent, core.miyamaEvent, core.miyamaEvent] };
 view.rerender(<FateMapSurface {...props}/>);
 expect([fieldCard().style.left, fieldCard().style.top]).toEqual(['873px', '476px']);
});

it('地图上的可访问对象与画布共用一个输入面，拖动阈值由共享相机处理', () => {
 const core=createReplayAdapter(FateDominationDomain,'map-input-surface').setup(['0','1','2']).core;
 const {container}=render(<FateMapSurface core={core} locale="zh-CN" legalLocations={['miyama']} onLocation={vi.fn()} onInspect={vi.fn()}/>);
 const latest=cameraProps.mock.lastCall?.[0];
 expect(latest.inputElement).toBe(container.querySelector('.fd-runtime-map'));
 expect(latest.inputElement.contains(screen.getByTestId('fate-domination-location-miyama'))).toBe(true);
 expect(latest.regionSelectionEnabled).toBe(false);
});

it('只保留战果轨道高亮锚点，不再布设避让保护区',()=>{
 const core=createReplayAdapter(FateDominationDomain,'map-battle-track-landmark').setup(['0','1','2']).core;
 render(<FateMapSurface core={core} locale="zh-CN" legalLocations={[]} onLocation={vi.fn()} onInspect={vi.fn()}/>);
 const landmark=document.querySelector<HTMLElement>('[data-tutorial-map-landmark="battle-track"]');
 expect(landmark).toBeTruthy();
 expect([landmark!.style.left,landmark!.style.top,landmark!.style.width,landmark!.style.height]).toEqual(['1438px','0px','489px','1179px']);
 expect(document.querySelectorAll('.fd-runtime-map-landmark')).toHaveLength(1);
});

it('未开始移动时常规入口覆盖印刷费用箭头，选目标时移除入口并提供直接执行目标',()=>{
 const core=createReplayAdapter(FateDominationDomain,'movement-print-target').setup(['0','1','2']).core;
 const onPawn=vi.fn();const props={core,locale:'zh-CN',legalLocations:[] as const,onLocation:vi.fn(),onInspect:vi.fn(),onPawn,movementOrigin:'workshop' as const};
 const view=render(<FateMapSurface {...props}/>);
 const exit=screen.getByRole('button',{name:'从魔术工房开始常规移动'});
 expect([exit.style.left,exit.style.top,exit.style.width,exit.style.height]).toEqual(['1216px','318px','199px','51px']);
 fireEvent.click(exit);expect(onPawn).toHaveBeenCalledOnce();
 view.rerender(<FateMapSurface {...props} moving legalLocations={['miyama']}/>);
 expect(screen.queryByRole('button',{name:'从魔术工房开始常规移动'})).toBeNull();
 fireEvent.click(screen.getByTestId('fate-domination-location-miyama'));
 expect(props.onLocation).toHaveBeenCalledWith('miyama');
});

it('HUD交互状态变化不会重建地图观察或读取HUD安全边距',()=>{
 const core=createReplayAdapter(FateDominationDomain,'map-independent-camera').setup(['0','1','2']).core;
 resizeLifecycle.created=0;resizeLifecycle.observed=0;resizeLifecycle.disconnected=0;
 const props={core,locale:'zh-CN',legalLocations:[] as const,onLocation:vi.fn(),onInspect:vi.fn()};
 const view=render(<div data-riding-choice="false" style={{'--fd-map-safe-bottom':'380px'} as React.CSSProperties}><FateMapSurface {...props}/></div>);
 expect(resizeLifecycle.created).toBe(1);
 expect(resizeLifecycle.observed).toBe(1);
 view.rerender(<div data-riding-choice="true" style={{'--fd-map-safe-bottom':'420px'} as React.CSSProperties}><FateMapSurface {...props}/></div>);
 expect(resizeLifecycle.created).toBe(1);
 expect(resizeLifecycle.observed).toBe(1);
 expect(resizeLifecycle.disconnected).toBe(0);
});

it('地图相机与场地牌槽位无视前景手牌/HUD 遮挡，不因跨层重叠自动缩图或跳过槽位', () => {
 const core = createReplayAdapter(FateDominationDomain, 'map-ignore-cross-layer').setup(['0', '1', '2']).core;
 const servant = FATE_SERVANT_BY_ID['servant-gilles'];
 const skill = servant.skillCards!.find(card => card.id === 'sc_gilles_np')!;
 core.players['0'] = { ...core.players['0'], servantId: servant.id, skills: [skill], locationId: 'recon', deploymentSlot: null };
 core.battlefieldAttacks = [{ playerId: '0', skillId: skill.id, locationId: 'shinto' }];
 core.phase = 'outpost';
 core.currentPlayerId = '0';
 const shintoEvent = core.currentEvents.shinto[0];
 const props = { core, viewerId: '0', locale: 'zh-CN', legalLocations: ['shinto'] as const, onLocation: vi.fn(), onInspect: vi.fn() };
 const view = render(<div className="fd-runtime-table"><div className="fd-runtime-hand-grid"><div className="fd-runtime-card-shell"><button className="fd-runtime-card" /></div></div><FateMapSurface {...props}/></div>);
 const basePose = cameraProps.mock.lastCall?.[0].viewport;
 view.rerender(<div className="fd-runtime-table"><div className="fd-runtime-hand-grid"><div className="fd-runtime-card-shell"><button className="fd-runtime-card" /></div></div><FateMapSurface {...props} moving chariotTargetIds={shintoEvent ? [shintoEvent.id] : []}/></div>);
 expect(cameraProps.mock.lastCall?.[0].viewport).toEqual(basePose);
 expect(view.container.querySelector<HTMLButtonElement>('[data-fate-field-attack]')?.style.width).toBe('226px');
});

it('战斗演出依次推进深山町、新都与回合过渡时更新地图镜头焦点并退场回落', () => {
 const core = createReplayAdapter(FateDominationDomain, 'map-camera-focus-seq').setup(['0', '1', '2']).core;
 const props = { core, viewerId: '0', locale: 'zh-CN', legalLocations: [] as const, onLocation: vi.fn(), onInspect: vi.fn() };
 const view = render(<FateMapSurface {...props} battleStep={null} />);
 expect(view.container.querySelector('[data-tutorial-id="fate-map"]')?.getAttribute('data-camera-focus')).toBe('default');
 view.rerender(<FateMapSurface {...props} battleStep={{
  id: 'loc-miyama', eventId: 1, kind: 'location', round: 1, locationId: 'miyama',
  results: [], noblePlayerIds: [], snapshot: { outcome: 'win', winnerPlayerIds: ['0'], eventCardIds: [], battlefieldAttacks: [], participants: [] }, durationMs: 1350,
 }} />);
 expect(view.container.querySelector('[data-tutorial-id="fate-map"]')?.getAttribute('data-camera-focus')).toBe('miyama');
 view.rerender(<FateMapSurface {...props} battleStep={{
  id: 'loc-shinto', eventId: 2, kind: 'location', round: 1, locationId: 'shinto',
  results: [], noblePlayerIds: [], snapshot: { outcome: 'win', winnerPlayerIds: ['1'], eventCardIds: [], battlefieldAttacks: [], participants: [] }, durationMs: 1350,
 }} />);
 expect(view.container.querySelector('[data-tutorial-id="fate-map"]')?.getAttribute('data-camera-focus')).toBe('shinto');
 view.rerender(<FateMapSurface {...props} battleStep={{
  id: 'round-1-2', eventId: 3, kind: 'round-transition', fromRound: 1, nextRound: 2, scoreChanges: {}, gameOver: false, durationMs: 1450,
 }} />);
 expect(view.container.querySelector('[data-tutorial-id="fate-map"]')?.getAttribute('data-camera-focus')).toBe('victory-track');
 view.rerender(<FateMapSurface {...props} battleStep={null} />);
 expect(view.container.querySelector('[data-tutorial-id="fate-map"]')?.getAttribute('data-camera-focus')).toBe('default');
});
