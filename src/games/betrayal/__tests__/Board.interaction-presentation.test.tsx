/* @vitest-environment happy-dom */
import React from 'react';
import type { PixiMapSceneHostProps } from '../../../engine/mapRenderer';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import type { MatchState } from '../../../engine/types';
import { TutorialProvider } from '../../../contexts/TutorialContext';
import { GameModeProvider } from '../../../contexts/GameModeContext';
import { ToastProvider } from '../../../contexts/ToastContext';
import { CardPreviewTooltip } from '../../../components/game/framework/widgets/CardPreviewTooltip';
import { getBetrayalEventPreviewRef } from '../cardPreviewRef';
import '../cardPreview';
import Board from '../Board';
import { RecentRollPanel } from '../recentRollSurface';
import { BetrayalRoomMarkerLayerSurface } from '../roomMarkerSurface';
import {
  BETRAYAL_DICE_ROLL_KEYS,
  BETRAYAL_REROLL_KEY,
} from '../audio.config';
import {
  resolveActorEventCardResolutionRequiredPlayerIds,
} from '../acknowledgementReadModel';
import {
  BetrayalDomain,
  createBetrayalFoundationCore,
  type BetrayalCore,
} from '../game';
import { BETRAYAL_COMMANDS } from '../commands';
import { BETRAYAL_DISCOVERY_POOLS } from '../scenarioConfig';
import {
  BETRAYAL_FIXED_RANDOM,
  applyBetrayalCommand,
  createBetrayalScriptedRandom,
  createStartedFirstScenarioCore,
} from '../testing/firstScenarioTestUtils';
import gameLocale from '../../../../public/locales/zh-CN/game-betrayal.json';
import commonLocale from '../../../../public/locales/zh-CN/common.json';

type TranslationTree = Record<string, string | TranslationTree>;

function resolveTranslation(tree: TranslationTree, key: string): string | undefined {
  return key.split('.').reduce<string | TranslationTree | undefined>((value, segment) => {
    if (!value || typeof value === 'string') return undefined;
    return value[segment];
  }, tree) as string | undefined;
}

function interpolate(template: string, options?: Record<string, unknown>): string {
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, token: string) => String(options?.[token] ?? ''));
}

const audioSpies = vi.hoisted(() => ({ playSound: vi.fn() }));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) => {
      const [namespace, plainKey] = key.includes(':') ? key.split(':', 2) : ['game-betrayal', key];
      const tree = namespace === 'common' ? commonLocale as TranslationTree : gameLocale as TranslationTree;
      const resolved = resolveTranslation(tree, plainKey);
      return typeof resolved === 'string' ? interpolate(resolved, options) : key;
    },
    i18n: { language: 'zh-CN' },
  }),
  initReactI18next: { type: '3rdParty', init: vi.fn() },
}));

vi.mock('../../../components/common/media/OptimizedImage', () => ({
  OptimizedImage: ({ src, alt, ...rest }: React.ImgHTMLAttributes<HTMLImageElement> & { src: string }) => (
    <img alt={alt} data-src={src} {...rest} />
  ),
}));

vi.mock('../useBetrayalAmbience', () => ({ useBetrayalAmbience: vi.fn() }));
vi.mock('../../../lib/audio/useGameAudio', () => ({
  playSound: audioSpies.playSound,
  useGameAudio: vi.fn(),
}));

vi.mock('../discoveryMistSurface', () => ({ BetrayalDiscoveryMist: () => null }));
vi.mock('../roomLightingSurface', () => ({ BetrayalRoomLighting: () => null }));
vi.mock('../explorerLightSurface', () => ({ BetrayalExplorerLight: () => null }));

vi.mock('../../../engine/mapRenderer', async () => {
  const ReactActual = await vi.importActual<typeof import('react')>('react');
  const PixiMapSceneHost = (props: PixiMapSceneHostProps) => {
    const resourceCallbackRef = ReactActual.useRef(props.onResourceStateChange);
    const displayCallbackRef = ReactActual.useRef(props.onDisplayViewportChange);
    ReactActual.useLayoutEffect(() => {
      resourceCallbackRef.current = props.onResourceStateChange;
      displayCallbackRef.current = props.onDisplayViewportChange;
    }, [props]);
    ReactActual.useEffect(() => {
      resourceCallbackRef.current?.({ status: 'ready', resourceUrl: props.backgroundUrl ?? '' });
    }, [props.backgroundUrl]);
    ReactActual.useEffect(() => {
      displayCallbackRef.current?.(props.viewport);
    }, [props.viewport.zoom, props.viewport.panX, props.viewport.panY]);
    return ReactActual.createElement('div', {
      'data-testid': `${props.canvasTestId ?? 'pixi-map-scene-canvas'}-host`,
      'data-map-renderer': 'pixi-test-double',
      'aria-label': props.ariaLabel,
    });
  };
  return { PixiMapSceneHost };
});

vi.mock('../../../lib/dice-physics/DiceBoxPhysicsSource', async () => {
  const ReactActual = await vi.importActual<typeof import('react')>('react');
  const actual = await vi.importActual<typeof import('../../../lib/dice-physics/DiceBoxPhysicsSource')>(
    '../../../lib/dice-physics/DiceBoxPhysicsSource',
  );
  const TestDiceBoxPhysicsSource = (
    props: React.ComponentProps<typeof actual.DiceBoxPhysicsSource>,
  ) => {
    const motionKey = props.motion.type === 'settled' ? 'settled' : `${props.motion.type}:${props.motion.id}`;
    const diceKey = props.dice.map((die) => `${die.id}:${die.value}:${die.isKept ? '1' : '0'}`).join('|');
    ReactActual.useEffect(() => {
      props.onSettledChange?.(true, props.settledIdentity);
    }, [diceKey, motionKey, props.onSettledChange, props.settledIdentity]);
    return ReactActual.createElement('div', {
      'data-testid': props.canvasTestId ?? props.testId,
    });
  };
  return { ...actual, DiceBoxPhysicsSource: TestDiceBoxPhysicsSource };
});

const defaultMatchData = [
  { id: 0, name: '测试玩家', isConnected: true },
  { id: 1, name: 'AI 1 号位', isConnected: true },
  { id: 2, name: 'AI 2 号位', isConnected: true },
];

function stateOf(core: BetrayalCore): MatchState<BetrayalCore> {
  return { core, sys: {} as MatchState<BetrayalCore>['sys'] };
}

function HarnessBoard({
  core,
  playerID = '0',
  onDispatchCommand,
}: {
  core: BetrayalCore;
  playerID?: string;
  onDispatchCommand?: (type: string, payload: unknown) => void;
}) {
  const dispatch = React.useCallback((type: string, payload?: unknown) => {
    onDispatchCommand?.(type, payload);
  }, [onDispatchCommand]);

  return (
    <ToastProvider>
      <GameModeProvider mode={{ isMultiplayer: false }}>
        <TutorialProvider>
          <div style={{ width: 1600, height: 900 }}>
            <Board
              G={stateOf(core)}
              dispatch={dispatch as never}
              playerID={playerID}
              matchData={defaultMatchData}
              locale="zh-CN"
            />
          </div>
        </TutorialProvider>
      </GameModeProvider>
    </ToastProvider>
  );
}

describe('Betrayal UX fixes regression suite', () => {
  beforeEach(() => {
    audioSpies.playSound.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
    cleanup();
  });

  it('CardPreviewTooltip 使用随文本颜色继承的下划线样式且可悬浮预览事件图', () => {
    render(
      <div className="bg-[#f4f1eb] text-[#433422]">
        <CardPreviewTooltip previewRef={getBetrayalEventPreviewRef('无线电广播')} locale="zh-CN">
          无线电广播
        </CardPreviewTooltip>
      </div>,
    );

    const anchor = screen.getByTestId('card-preview-tooltip-anchor');
    expect(anchor).toHaveClass('border-b', 'border-dashed', 'border-current/75');
    expect(anchor.className).not.toContain('border-white');

    fireEvent.mouseEnter(anchor);
    expect(screen.getByTestId('card-preview-tooltip')).toBeInTheDocument();
  });

  it('天使之羽替代总点时不渲染假骰子并允许结果继续', () => {
    const onSettled = vi.fn();
    render(<RecentRollPanel roll={{
      id: 'feather-replacement', kind: 'eventTraitCheck', playerId: '0', sourceTitle: '摇曳灯光',
      dice: [4], passiveBonus: 0, totalWasReplaced: true, latestLabel: '无事发生', consumedRabbitFootCardIds: [],
    }} onDiceSettledChange={onSettled} />);
    expect(screen.queryByTestId('betrayal-house-dice-3d-group')).not.toBeInTheDocument();
    expect(screen.getByTestId('betrayal-replaced-roll-notice')).toBeInTheDocument();
    expect(onSettled).toHaveBeenCalledWith(expect.any(String), true);
    expect(audioSpies.playSound).not.toHaveBeenCalled();
  });

  it('骰子仍在滚动时保留结果区布局占位并隐藏可交互按钮与结果文案，且触发掷骰/重掷音效', () => {
    const baseRoll = {
      id: 'roll-ux-1',
      kind: 'eventTraitCheck' as const,
      playerId: '0',
      sourceTitle: '无线电广播',
      rollLabel: '投 2 颗骰子',
      dice: [2, 1],
      passiveBonus: 0,
      latestLabel: '获得 1 点知识',
      consumedRabbitFootCardIds: [],
    };

    const { rerender } = render(
      <RecentRollPanel
        roll={baseRoll}
        resultReadable={false}
        actionSlot={<button type="button" data-testid="dummy-roll-action">确认</button>}
      />,
    );

    expect(screen.getByTestId('betrayal-recent-roll-rolling-label')).toHaveTextContent('投 2 颗骰子');
    expect(screen.queryByTestId('betrayal-recent-roll-result-stage')).not.toBeInTheDocument();
    expect(screen.queryByTestId('betrayal-recent-roll-outcome')).not.toBeInTheDocument();
    expect(screen.queryByTestId('dummy-roll-action')).not.toBeInTheDocument();
    expect(audioSpies.playSound).toHaveBeenCalledWith(BETRAYAL_DICE_ROLL_KEYS[0]);

    const panel = screen.getByTestId('betrayal-recent-roll-panel');
    const reservedPlaceholder = panel.querySelector('[aria-hidden="true"].invisible');
    expect(reservedPlaceholder).not.toBeNull();

    rerender(
      <RecentRollPanel
        roll={{
          ...baseRoll,
          lastRabbitFootRerollDieIndex: 0,
          lastRabbitFootRerollPreviousDice: [0, 1],
          consumedRabbitFootCardIds: ['rabbit-foot'],
        }}
        resultReadable={true}
        actionSlot={<button type="button" data-testid="dummy-roll-action">确认</button>}
      />,
    );

    expect(screen.getByTestId('betrayal-recent-roll-result-stage')).toBeVisible();
    expect(screen.getByTestId('betrayal-recent-roll-outcome')).toHaveTextContent('获得 1 点知识');
    expect(screen.getByTestId('dummy-roll-action')).toBeVisible();
    expect(audioSpies.playSound).toHaveBeenCalledWith(BETRAYAL_REROLL_KEY);
  });

  it('房间不再渲染 3D 迷你发现牌堆标记', () => {
    render(
      <BetrayalRoomMarkerLayerSurface
        roomId="kitchen"
        markerTokens={[]}
        hauntTokens={[]}
        discoveryReward="event"
        locale="zh-CN"
      />,
    );

    expect(screen.queryByTestId('betrayal-room-discovery-card-kitchen')).not.toBeInTheDocument();
  });

  it('AI 触发事件掷骰收口后会生成必须由真人确认的卡面阻塞队列', () => {
    let core = createStartedFirstScenarioCore(['0', '1', '2']);
    core.seatControllers = {
      '0': { type: 'human' },
      '1': { type: 'local-ai' },
      '2': { type: 'remote-ai' },
    };
    const radioEvent = BETRAYAL_DISCOVERY_POOLS.events.find((event) => event.name === '无线电广播')!;
    core.drawOrder = ['event'];
    core.eventOrder = [radioEvent];
    core.deckCounts.event = 1;
    core.currentPlayer = '1';
    core.activePlayerId = '1';
    core.currentExplorer = core.otherExplorers.find((explorer) => explorer.playerId === '1')!;
    core.otherExplorers = [
      core.otherExplorers.find((explorer) => explorer.playerId === '0')!,
      core.otherExplorers.find((explorer) => explorer.playerId === '2')!,
    ].filter(Boolean);
    core.pendingEventRollStart = {
      playerId: '1',
      roomId: 'entrance-hall',
      sourceTitle: '无线电广播',
      eventDescription: radioEvent.description,
    };
    core.latestDiscovery = {
      kind: 'event',
      title: '无线电广播',
      summary: '事件牌已公开，等待投掷',
      detail: radioEvent.description,
      tone: 'accent',
      resolutionSteps: [],
    };
    core.latestDiscoveryOwnerPlayerId = '1';
    core.turnEndedByDiscovery = true;

    expect(resolveActorEventCardResolutionRequiredPlayerIds(core, '1')).toEqual(['0']);

    core = applyBetrayalCommand(
      core,
      BETRAYAL_COMMANDS.ROLL_EVENT,
      '1',
      { sourceTitle: '无线电广播' },
      110,
      createBetrayalScriptedRandom(3, 3),
      false,
    );
    core = applyBetrayalCommand(
      core,
      BETRAYAL_COMMANDS.FINALIZE_EVENT_ROLL,
      '1',
      { rollId: core.pendingEventRollResolution?.rollId },
      120,
      BETRAYAL_FIXED_RANDOM,
      false,
    );

    expect(core.pendingEventRollResolution).toBeNull();
    expect(core.pendingCardResolutionQueue).toHaveLength(1);
    expect(core.pendingCardResolutionQueue?.[0]).toMatchObject({
      playerId: '1',
      deckKind: 'event',
      requiredPlayerIds: ['0'],
      acknowledgedPlayerIds: ['1'],
    });
  });

  it('独立物品可点击空白直接确认并触发飞入动画，而事件选择容器高于 HUD 且保留阻塞确认', async () => {
    const coreWithChoice = createBetrayalFoundationCore(['0', '1', '2']);
    coreWithChoice.pendingEventChoice = {
      id: 'choice-z-test',
      playerId: '0',
      sourceTitle: '大宅饿了',
      acceptLabel: '确认',
      effect: { mode: 'chosenTrait', amount: 1, allowedTraits: ['might', 'speed', 'knowledge', 'sanity'] },
    };

    const choiceRender = render(<HarnessBoard core={coreWithChoice} playerID="0" />);
    const choicePanel = screen.getByTestId('betrayal-event-choice-panel');
    const centerSection = choicePanel.closest('section');
    expect(centerSection?.className).toContain('z-[130]');
    expect(screen.queryByTestId('betrayal-room-discovery-scene')).not.toBeInTheDocument();
    choiceRender.unmount();

    const itemCore = createStartedFirstScenarioCore(['0', '1', '2']);
    const medicalKit = BETRAYAL_DISCOVERY_POOLS.possessions.item.find((card) => card.id === 'medical-kit')!;
    itemCore.currentExplorer.inventory = [medicalKit];
    itemCore.currentExplorerInventory = [medicalKit];
    itemCore.latestDiscovery = {
      kind: 'item',
      title: medicalKit.name,
      summary: '已加入持有区',
      detail: '在你的回合内，你可以埋葬此急救包。',
      tone: 'accent',
      resolutionSteps: [{
        id: 'step-item-medical-kit',
        kind: 'drawn-card',
        text: `已加入持有区：${medicalKit.name}`,
        deckKind: 'item',
        cardId: medicalKit.id,
      }],
    };
    itemCore.latestDiscoveryOwnerPlayerId = '0';
    itemCore.pendingCardResolutionQueue = [{
      id: 'res-standalone-item',
      playerId: '0',
      roomId: 'hallway',
      deckKind: 'item',
      discoveryTitle: medicalKit.name,
      cardId: medicalKit.id,
      cardName: medicalKit.name,
      stepKind: 'drawn-card',
      stepIndex: 0,
      total: 1,
      requiredPlayerIds: ['0'],
      acknowledgedPlayerIds: [],
    }];

    const originalGetBoundingClientRect = HTMLElement.prototype.getBoundingClientRect;
    const rectSpy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (this.dataset.testid === 'betrayal-discovery-panel') {
        this.style.opacity = '1';
        return {
          x: 0,
          y: 0,
          top: 0,
          left: 0,
          bottom: 900,
          right: 1600,
          width: 1600,
          height: 900,
          toJSON: () => ({}),
        } as DOMRect;
      }
      return originalGetBoundingClientRect.call(this);
    });

    const dispatched: Array<{ type: string; payload: unknown }> = [];
    try {
      render(
        <HarnessBoard
          core={itemCore}
          playerID="0"
          onDispatchCommand={(type, payload) => dispatched.push({ type, payload })}
        />,
      );

      await waitFor(() => {
        expect(screen.getByTestId('betrayal-discovery-panel')).toHaveAttribute('data-backdrop-dismiss', 'enabled');
      });
      fireEvent.click(screen.getByTestId('betrayal-discovery-panel'));

      expect(dispatched).toContainEqual({
        type: BETRAYAL_COMMANDS.ACKNOWLEDGE_CARD_RESOLUTION,
        payload: { resolutionId: 'res-standalone-item' },
      });
    } finally {
      rectSpy.mockRestore();
    }
  });

  it('火炉房提示只在轮到本机玩家自身位于该房间时展示，且属性飘字计时器不会被后续无关状态更新取消', () => {
    vi.useFakeTimers();
    const baseCore = createStartedFirstScenarioCore(['0', '1', '2']);
    const player0 = { ...baseCore.currentExplorer, traits: { ...baseCore.currentExplorer.traits } };
    const player1 = { ...baseCore.otherExplorers.find((explorer) => explorer.playerId === '1')! };
    const player2 = { ...baseCore.otherExplorers.find((explorer) => explorer.playerId === '2')! };
    const furnaceRoom = baseCore.rooms.find((room) => room.id === 'entrance-hall')!;
    furnaceRoom.state = 'discovered';
    furnaceRoom.name = '火炉房';
    furnaceRoom.visualId = 'furnaceRoom';
    furnaceRoom.endTurnEffect = 'physicalDamage1';

    // AI 回合处于火炉房：本机观察视角('0')不应持续挂着火炉房底部警告
    const aiTurnCore: BetrayalCore = {
      ...baseCore,
      currentPlayer: '1',
      activePlayerId: '1',
      currentExplorer: { ...player1, roomId: furnaceRoom.id },
      otherExplorers: [{ ...player0, roomId: 'hallway' }, player2],
    };

    const { rerender } = render(<HarnessBoard core={aiTurnCore} playerID="0" />);
    expect(screen.queryByTestId('betrayal-room-end-turn-effect-hint')).not.toBeInTheDocument();

    // 切换到本机玩家处于火炉房且同时只有本机玩家属性变更（避免触发全局多角色初始化抑制）
    const selfTurnRooms = baseCore.rooms.map((room) => (
      room.id === 'hallway'
        ? { ...room, name: '火炉房', visualId: 'furnaceRoom', endTurnEffect: 'physicalDamage1' as const }
        : { ...room, endTurnEffect: undefined }
    ));
    const selfTurnCore: BetrayalCore = {
      ...baseCore,
      rooms: selfTurnRooms,
      currentPlayer: '0',
      activePlayerId: '0',
      currentExplorer: {
        ...player0,
        roomId: 'hallway',
        traits: { ...player0.traits, knowledge: player0.traits.knowledge + 1 },
      },
      otherExplorers: [{ ...player1, roomId: furnaceRoom.id }, player2],
    };
    rerender(<HarnessBoard core={selfTurnCore} playerID="0" />);

    const turnIntroTitle = screen.queryByTestId('betrayal-turn-intro-title');
    if (turnIntroTitle) {
      fireEvent.click(turnIntroTitle.closest('button')!);
    }

    expect(screen.getByTestId('betrayal-room-end-turn-effect-hint')).toHaveTextContent('结束回合受伤');
    expect(screen.getByTestId('betrayal-room-occupant-trait-change-hallway-0')).toHaveTextContent('+1 知识');

    // 500ms 后触发一次无关房间移动刷新（allExplorers 引用更新）
    act(() => {
      vi.advanceTimersByTime(500);
    });
    const movedWithoutTraitChange = {
      ...selfTurnCore,
      currentExplorer: { ...selfTurnCore.currentExplorer },
      otherExplorers: selfTurnCore.otherExplorers.map((explorer) => ({ ...explorer })),
    };
    rerender(<HarnessBoard core={movedWithoutTraitChange} playerID="0" />);
    expect(screen.getByTestId('betrayal-room-occupant-trait-change-hallway-0')).toBeInTheDocument();

    // 再过 2000ms（累计 2500ms >= 2400ms），飘字必须正常消失，不能卡死
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.queryByTestId('betrayal-room-occupant-trait-change-hallway-0')).not.toBeInTheDocument();
  });
});
