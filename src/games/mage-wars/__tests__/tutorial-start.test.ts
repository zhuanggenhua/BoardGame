import { describe, expect, it, vi } from 'vitest';
import { createInitialLocalProviderState, createLocalProviderRandom } from '../../../engine/transport/localProviderBootstrap';
import type { GameEngineConfig } from '../../../engine/transport/engineConfig';
import type { DomainSetupContext, MatchState } from '../../../engine/types';
import type { MageWarsCore } from '../domain';
import { MAGE_IDS } from '../domain/ids';
import { calculateMageWarsSpellbookBuildSummary } from '../domain/spellbookBuilder';
import { engineConfig } from '../game';
import { buildMageWarsTutorialSetupData } from '../tutorialStart';

function open(mode: DomainSetupContext['mode'], persistedState?: MatchState<MageWarsCore>) {
    const prepareLocalTutorialMatch = vi.fn(engineConfig.prepareLocalTutorialMatch);
    const state = createInitialLocalProviderState({
        config: { ...engineConfig, prepareLocalTutorialMatch } as GameEngineConfig,
        setupContext: { mode },
        setupPlayerIds: ['0', '1'],
        initialRandom: createLocalProviderRandom('mage-wars-start-test'),
        setupData: mode === 'tutorial' ? buildMageWarsTutorialSetupData() : undefined,
        aiSeatIds: [],
        persistedState,
    }) as MatchState<MageWarsCore>;
    return { state, prepareLocalTutorialMatch };
}

describe('Mage Wars tutorial match start', () => {
    it('loads one legal first-round planning start with 120-point spellbooks before showing the board', () => {
        const setupData = buildMageWarsTutorialSetupData();
        const bookSummary = calculateMageWarsSpellbookBuildSummary(
            MAGE_IDS.BEASTMASTER_APPRENTICE,
            setupData.mageWarsSeat0SpellbookEntries,
        );
        expect(bookSummary.pointsUsed).toBeLessThanOrEqual(120);

        const { state, prepareLocalTutorialMatch } = open('tutorial');
        expect(prepareLocalTutorialMatch).toHaveBeenCalledOnce();
        expect(state.sys.phase).toBe('planning');
        expect(state.core.turnNumber).toBe(1);
        expect(state.core.phaseActorId).toBe('0');
        expect(state.core.players['0']).toMatchObject({
            mana: 20, mageZoneId: 'a3', actionReady: true, quickcastReady: true, preparedSpellCardIds: [],
        });
        expect(state.core.players['1']).toMatchObject({
            mana: 20, mageZoneId: 'd1', actionReady: true, quickcastReady: true, preparedSpellCardIds: [],
        });
        expect(Object.keys(state.core.objects)).toHaveLength(0);
        expect(state.sys.actionLog.entries).toEqual([]);
    });

    it('keeps standard local setup and resumes a tutorial without replaying its history', () => {
        const ordinary = open('local');
        expect(ordinary.prepareLocalTutorialMatch).not.toHaveBeenCalled();
        expect(ordinary.state.sys.phase).toBe('reset');
        expect(Object.keys(ordinary.state.core.objects)).toHaveLength(0);

        const original = open('tutorial').state;
        const resumed = open('tutorial', original);
        expect(resumed.prepareLocalTutorialMatch).not.toHaveBeenCalled();
        expect(resumed.state.core).toEqual(original.core);
        expect(resumed.state.sys.phase).toBe(original.sys.phase);
    });
});
