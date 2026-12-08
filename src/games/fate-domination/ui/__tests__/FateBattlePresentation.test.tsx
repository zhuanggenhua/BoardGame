import '../../__tests__/helpers/i18n';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createReplayAdapter } from '../../../../engine/adapter';
import { EventStreamRollbackContext } from '../../../../engine/hooks/EventStreamRollbackContext';
import type { MatchState } from '../../../../engine/types';
import { FATE_BATTLE_IMPACT } from '../../audio.config';
import { FateDominationDomain } from '../../domain';
import type { BattleResolvedEvent, FateDominationCore, LocationResolvedEvent } from '../../domain/types';
import { FateBattlePresentation } from '../FateBattlePresentation';
import { FateMapSurface } from '../FateMapSurface';
import { useFateBattlePresentation } from '../useFateBattlePresentation';

const audioMocks = vi.hoisted(() => ({ playSound: vi.fn() }));
vi.mock('../../../../lib/audio/useGameAudio', () => ({
    useGameAudio: vi.fn(),
    playDeniedSound: vi.fn(),
    playSound: audioMocks.playSound,
}));
vi.mock('../../../../engine/mapRenderer', () => ({
    PixiMapSceneHost: () => <div data-testid="pixi-camera" />,
}));
vi.mock('../../../../core/AssetLoader', () => ({
    getRuntimeImageCandidateUrls: (asset: string) => [asset],
}));
vi.mock('../../../../components/common/media/OptimizedImage', () => ({
    OptimizedImage: ({ src, alt }: { src: string; alt: string }) => <img data-asset={src} alt={alt} />,
}));

function PresentationHarness({
    state,
    fgoAnimationPlaying = false,
    enabled = true,
}: {
    state: MatchState<FateDominationCore>;
    fgoAnimationPlaying?: boolean;
    enabled?: boolean;
}) {
    const presentation = useFateBattlePresentation(state, { fgoAnimationPlaying, enabled });
    return (
        <div>
            <div
                data-testid="displayed-board-state"
                data-round={presentation.displayCore.round}
                data-phase={presentation.displayCore.phase}
                data-resolving={presentation.resolvingLocationId ?? ''}
                data-active={String(presentation.active)}
                data-p0-vp={presentation.displayCore.players['0'].victoryPoints}
            />
            <FateMapSurface
                core={presentation.displayCore}
                locale="zh-CN"
                viewerId="0"
                legalLocations={[]}
                onLocation={vi.fn()}
                onInspect={vi.fn()}
                resolvingLocationId={presentation.resolvingLocationId}
                battleStep={presentation.activeStep}
                fgoAnimationPlaying={fgoAnimationPlaying}
            />
            <FateBattlePresentation
                step={presentation.activeStep}
                fgoAnimationPlaying={fgoAnimationPlaying}
                onSkip={presentation.skip}
            />
        </div>
    );
}

const buildBattleState = (seed: string) => {
    const adapter = createReplayAdapter(FateDominationDomain, seed);
    const state = adapter.setup(['0', '1', '2']);
    state.core.round = 1;
    state.core.phase = 'battle';
    state.core.players['0'] = {
        ...state.core.players['0'],
        masterId: 'm_shirou_emiya',
        servantId: 'servant-saber',
        isRevealed: true,
        locationId: 'miyama',
        deploymentSlot: 0,
    };
    state.core.players['1'] = {
        ...state.core.players['1'],
        masterId: 'm_kariya',
        servantId: 'servant-berserker',
        isRevealed: false,
        locationId: 'miyama',
        deploymentSlot: 1,
    };
    state.core.battlefield.miyama = {
        ...state.core.battlefield.miyama,
        playerIds: ['0', '1'],
    };
    state.core.battlefield.workshop = {
        ...state.core.battlefield.workshop,
        playerIds: ['2'],
    };
    return state;
};

const miyamaEvent = (id: number, overrides: Partial<LocationResolvedEvent['payload']> = {}) => ({
    id,
    event: {
        type: 'LOCATION_RESOLVED',
        timestamp: id * 1000,
        payload: {
            locationId: 'miyama',
            round: 1,
            results: [
                {
                    playerId: '0',
                    locationId: 'miyama',
                    power: 9,
                    eventVictoryPoints: 3,
                    competitionVictoryPoints: 0,
                    totalVictoryPoints: 3,
                    status: 'representative-win',
                },
                {
                    playerId: '1',
                    locationId: 'miyama',
                    power: 4,
                    eventVictoryPoints: 0,
                    competitionVictoryPoints: 0,
                    totalVictoryPoints: 0,
                    status: 'deferred',
                },
            ],
            snapshot: {
                outcome: 'win',
                winnerPlayerIds: ['0'],
                eventCardIds: ['fuyuki_E3'],
                battlefieldAttacks: [],
                participants: [
                    {
                        playerId: '0',
                        masterId: 'm_shirou_emiya',
                        servantId: 'servant-saber',
                        deploymentSlot: 0,
                        defeated: false,
                        power: 9,
                        playedCards: [{ id: 'a1', definitionId: 'cardB1' }],
                        playedSkills: [],
                    },
                    {
                        playerId: '1',
                        masterId: 'm_kariya',
                        deploymentSlot: 1,
                        defeated: true,
                        power: 4,
                        playedCards: [{ id: 'hidden-played-0', definitionId: 'hidden' }],
                        playedSkills: [],
                    },
                ],
            },
            ...overrides,
        },
    } satisfies LocationResolvedEvent,
});

const emptyReconEvent = (id: number) => ({
    id,
    event: {
        type: 'LOCATION_RESOLVED',
        timestamp: id * 1000,
        payload: {
            locationId: 'recon',
            round: 1,
            results: [],
            snapshot: {
                outcome: 'no-winner',
                winnerPlayerIds: [],
                eventCardIds: [],
                battlefieldAttacks: [],
                participants: [],
            },
        },
    } satisfies LocationResolvedEvent,
});

const roundResolvedEvent = (id: number) => ({
    id,
    event: {
        type: 'BATTLE_RESOLVED',
        timestamp: id * 1000,
        payload: {
            round: 1,
            nextRound: 2,
            result: {
                playerId: '0',
                locationId: 'miyama',
                power: 9,
                eventVictoryPoints: 3,
                competitionVictoryPoints: 0,
                totalVictoryPoints: 3,
                status: 'representative-win',
            },
            scoreChanges: {
                '0': { previousTotal: 0, locationDelta: 3, adjustmentDelta: 0, delta: 3, total: 3 },
                '1': { previousTotal: 0, locationDelta: 0, adjustmentDelta: 0, delta: 0, total: 0 },
                '2': { previousTotal: 0, locationDelta: 0, adjustmentDelta: 0, delta: 0, total: 0 },
            },
        },
    } satisfies BattleResolvedEvent,
});

const withEntries = (
    base: MatchState<FateDominationCore>,
    entries: unknown[],
    patchCore?: (core: FateDominationCore) => FateDominationCore,
): MatchState<FateDominationCore> => ({
    ...base,
    core: patchCore ? patchCore(base.core) : base.core,
    sys: {
        ...base.sys,
        eventStream: {
            ...base.sys.eventStream,
            entries: entries as MatchState<FateDominationCore>['sys']['eventStream']['entries'],
        },
    },
});

const renderWrapped = (
    state: MatchState<FateDominationCore>,
    fgoAnimationPlaying = false,
) =>
    <EventStreamRollbackContext.Provider value={{ seq: 0, watermark: null, reconcileSeq: 0 }}>
        <PresentationHarness state={state} fgoAnimationPlaying={fgoAnimationPlaying} />
    </EventStreamRollbackContext.Provider>;

beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
    audioMocks.playSound.mockClear();
});

afterEach(() => {
    vi.useRealTimers();
});

it('初始静态挂载已有结算事件时不回放旧演出', () => {
    const initial = withEntries(buildBattleState('mount-ignore'), [miyamaEvent(1), roundResolvedEvent(2)], (core) => ({
        ...core,
        round: 2,
        phase: 'preparation',
    }));
    render(renderWrapped(initial));
    expect(screen.queryByTestId('fate-map-battle-banner')).toBeNull();
    expect(screen.queryByTestId('fate-round-transition')).toBeNull();
    expect(screen.getByTestId('displayed-board-state').getAttribute('data-round')).toBe('2');
});

it('地图棋子在战场直接交锋并触发斩击 FX，随后战果轨棋子移动且不铺设矩形 UI 战报卡', () => {
    const battleState = buildBattleState('map-native-clash');
    const view = render(renderWrapped(withEntries(battleState, [])));

    const round2State = withEntries(
        battleState,
        [miyamaEvent(1), emptyReconEvent(2), roundResolvedEvent(3)],
        (core) => ({
            ...core,
            round: 2,
            phase: 'preparation',
            battlefield: {
                ...core.battlefield,
                miyama: { ...core.battlefield.miyama, playerIds: [] },
            },
            players: {
                ...core.players,
                '0': { ...core.players['0'], victoryPoints: 3, locationId: null, deploymentSlot: null },
                '1': { ...core.players['1'], locationId: null, deploymentSlot: null },
            },
        }),
    );

    view.rerender(renderWrapped(round2State));

    // Step 1: Zero pasted box cards; map highlights Miyama, pawns lunge/react & fire canvas FX.
    expect(screen.queryByTestId('fate-battle-clash-card')).toBeNull();
    expect(screen.getByTestId('fate-resolving-location-miyama')).toBeTruthy();
    expect(screen.getByTestId('fate-map-battle-banner').textContent).toBe('深山町 · 战斗结算');
    expect(screen.getByTestId('fate-map-clash-fx')).toBeTruthy();
    const attackerPawn = screen.getByRole('button', { name: '玩家1位于深山町' });
    const victimPawn = screen.getByRole('button', { name: '玩家2位于深山町' });
    expect(attackerPawn.className).toContain('is-battle-attacker');
    expect(victimPawn.className).toContain('is-battle-victim');
    expect(screen.getByTestId('fate-map-vp-burst-0').textContent).toContain('+3 战果');
    expect(screen.getByTestId('displayed-board-state').getAttribute('data-round')).toBe('1');
    expect(screen.getByTestId('displayed-board-state').getAttribute('data-p0-vp')).toBe('0');

    // Triggers impact sound on pawn collision.
    act(() => {
        vi.advanceTimersByTime(400);
    });
    expect(audioMocks.playSound).toHaveBeenCalledWith(FATE_BATTLE_IMPACT);

    // Step 2: Advance past clash duration -> empty Recon skipped -> Victory Track glides + ribbon while pawns remain!
    act(() => {
        vi.advanceTimersByTime(1600);
    });
    const ribbon = screen.getByTestId('fate-round-transition');
    expect(ribbon.textContent).toContain('第 1 回合结算完成');
    expect(ribbon.textContent).toContain('进入第 2 回合');
    expect(screen.getByTestId('fate-victory-delta-0').textContent).toBe('+3');
    expect(document.querySelector('[data-fate-victory-seat="0"]')?.getAttribute('data-fate-victory-points')).toBe('3');
    expect(document.querySelector('[data-fate-victory-seat="0"]')?.className).toContain('is-scoring');
    expect(screen.getByRole('button', { name: '玩家1位于深山町' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '玩家2位于深山町' })).toBeTruthy();
    expect(screen.getByTestId('displayed-board-state').getAttribute('data-round')).toBe('1');

    // Step 3: Advance past transition -> pawns clear when Round 2 actually begins!
    act(() => {
        vi.advanceTimersByTime(1500);
    });
    expect(screen.queryByTestId('fate-round-transition')).toBeNull();
    expect(screen.queryByTestId('fate-victory-delta-0')).toBeNull();
    expect(screen.queryByRole('button', { name: '玩家1位于深山町' })).toBeNull();
    expect(screen.getByTestId('displayed-board-state').getAttribute('data-round')).toBe('2');
    expect(screen.getByTestId('displayed-board-state').getAttribute('data-active')).toBe('false');
});

it('FGO 动画播放期间让出地图舞台并等待不抢切，FGO 结束后顺滑进入战果轨移动', () => {
    const battleState = buildBattleState('fgo-wait');
    const view = render(renderWrapped(withEntries(battleState, []), false));

    const round2State = withEntries(battleState, [miyamaEvent(1), roundResolvedEvent(2)], (core) => ({
        ...core,
        round: 2,
        phase: 'preparation',
    }));

    view.rerender(renderWrapped(round2State, true));
    expect(screen.getByTestId('fate-resolving-location-miyama')).toBeTruthy();
    // Map token lunge & duplicate canvas FX do not overlap FGO 3D combat.
    expect(screen.queryByTestId('fate-map-clash-fx')).toBeNull();
    expect(screen.getByRole('button', { name: '玩家1位于深山町' }).className).not.toContain('is-battle-attacker');

    act(() => {
        vi.advanceTimersByTime(5000);
    });
    expect(screen.getByTestId('fate-resolving-location-miyama')).toBeTruthy();
    expect(screen.queryByTestId('fate-round-transition')).toBeNull();
    expect(audioMocks.playSound).not.toHaveBeenCalled();

    view.rerender(renderWrapped(round2State, false));
    act(() => {
        vi.advanceTimersByTime(500);
    });
    expect(screen.getByTestId('fate-round-transition')).toBeTruthy();
});

it('点击跳过按钮可立即结束动画并释放实时盘面', () => {
    const battleState = buildBattleState('skip-flow');
    const view = render(renderWrapped(withEntries(battleState, [])));
    const round2State = withEntries(battleState, [miyamaEvent(1), roundResolvedEvent(2)], (core) => ({
        ...core,
        round: 2,
        phase: 'preparation',
    }));

    view.rerender(renderWrapped(round2State));
    expect(screen.getByTestId('fate-resolving-location-miyama')).toBeTruthy();

    fireEvent.click(screen.getByTestId('fate-battle-presentation-skip'));
    expect(screen.queryByTestId('fate-resolving-location-miyama')).toBeNull();
    expect(screen.queryByTestId('fate-round-transition')).toBeNull();
    expect(screen.getByTestId('displayed-board-state').getAttribute('data-round')).toBe('2');
    expect(screen.getByTestId('displayed-board-state').getAttribute('data-active')).toBe('false');
});
