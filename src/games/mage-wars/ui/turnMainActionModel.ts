import { MAGE_WARS_MAX_PREPARED_SPELLS } from '../domain';
import type { MageWarsPhase } from '../domain/core-types';

export type MageWarsTurnMainActionMode = 'plan-spells' | 'advance-phase' | 'creature-no-action';

export interface MageWarsTurnMainActionModel {
    mode: MageWarsTurnMainActionMode;
    phase: MageWarsPhase;
    testId: 'mage-wars-plan-spells' | 'mage-wars-turn-end';
    tutorialId: 'mw-plan-spells' | 'mw-turn-end';
    labelKey: string;
    labelParams?: Record<string, number>;
    disabled: boolean;
    emphasized: boolean;
    planProgress?: string;
}

export const MAGE_WARS_AUTOMATIC_PHASES = new Set<MageWarsPhase>(['reset', 'channel', 'upkeep']);

export function resolveMageWarsPhaseAdvanceActionLabelKey(phase: MageWarsPhase): string {
    switch (phase) {
        case 'reset':
        case 'channel':
        case 'upkeep':
            throw new Error(`Mage Wars automatic phase cannot expose a manual action: ${phase}`);
        case 'planning':
            throw new Error('Mage Wars planning phase must use the spell planning submit action.');
        case 'deployment':
            return 'actions.passDeployment';
        case 'initiativeQuickcast':
        case 'finalQuickcast':
            return 'actions.passQuickcast';
        case 'creatureAction':
            return 'actions.endAction';
    }
}

export function getMageWarsTurnMainActionModel(args: {
    phase: MageWarsPhase;
    canAdvance: boolean;
    canSubmitPlanningSpells: boolean;
    planSpellCount: number;
    planSpellTotal?: number;
    canTakeNoAction?: boolean;
    waitingForOpponent?: boolean;
}): MageWarsTurnMainActionModel | null {
    if (MAGE_WARS_AUTOMATIC_PHASES.has(args.phase)) return null;

    if (args.phase === 'planning') {
        const planSpellTotal = args.planSpellTotal ?? MAGE_WARS_MAX_PREPARED_SPELLS;
        return {
            mode: 'plan-spells',
            phase: args.phase,
            testId: 'mage-wars-plan-spells',
            tutorialId: 'mw-plan-spells',
            labelKey: args.waitingForOpponent ? 'actionDock.waiting' : 'spellbook.planSelected',
            labelParams: {
                count: args.planSpellCount,
                total: planSpellTotal,
            },
            disabled: !args.canSubmitPlanningSpells || Boolean(args.waitingForOpponent),
            emphasized: args.canSubmitPlanningSpells && !args.waitingForOpponent,
            planProgress: `${args.planSpellCount}/${planSpellTotal}`,
        };
    }

    return {
        mode: args.phase === 'creatureAction' && args.canTakeNoAction ? 'creature-no-action' : 'advance-phase',
        phase: args.phase,
        testId: 'mage-wars-turn-end',
        tutorialId: 'mw-turn-end',
        labelKey: args.waitingForOpponent ? 'actionDock.waiting' : args.phase === 'creatureAction' && args.canTakeNoAction
            ? 'actions.noAction'
            : resolveMageWarsPhaseAdvanceActionLabelKey(args.phase),
        disabled: !args.canAdvance || Boolean(args.waitingForOpponent),
        emphasized: false,
    };
}
