import { getCurrentPrompt } from './helpers/domainFlowHarness';
import { expect, it } from 'vitest';
import { FLOW_COMMANDS } from '../../../engine/systems/FlowSystem';
import { buildMageWarsAiLegalActions } from '../ai';
import { MageWarsDomain, MAGE_WARS_COMMANDS as C } from '../domain';
import { MAGE_IDS } from '../domain/ids';
import { buildMageWarsMageSetupData } from '../roomSetup';
import { respond } from './helpers/cardScenario';
import { fixedRandom, playerIds, runCommand, setupState } from './helpers/domainFlowHarness';

const mages = Object.values(MAGE_IDS);

// 只从两座位的合法候选中选行动，全程不用预置残血、直接改阶段或强制结束回合。
it.each(mages)('标准对局从开局走到胜负，首座 %s', first => {
    const second = mages[(mages.indexOf(first) + 1) % mages.length];
    const setup = buildMageWarsMageSetupData([first, second]);
    let state = { ...setupState('reset'), core: MageWarsDomain.setup(playerIds, fixedRandom, setup) };
    const random = { ...fixedRandom, d: (sides: number) => sides === 6 ? 5 : 3 };
    const attacks: string[] = [];
    const phases = new Set<string>();
    let moves = 0;
    for (let i = 0; i < 220 && !state.sys.gameover; i++) {
        const { sys, core } = state;
        const phase = sys.phase!;
        phases.add(phase);
        const actor = getCurrentPrompt(state)?.playerId
            ?? (phase === 'planning' ? playerIds.find(id => !core.phaseReadyPlayerIds?.includes(id)) : undefined)
            ?? core.phaseActorId ?? core.currentPlayerId;
        const advance = { type: FLOW_COMMANDS.ADVANCE_PHASE, playerId: actor, payload: {} } as const;
        const play = () => {
            if (getCurrentPrompt(state)) return respond(state, 'skip', actor);
            if (phase === 'planning') return runCommand(state, {
                type: C.PLAN_SPELLS, playerId: actor, payload: { spellCardIds: [] },
            }, random);
            if (phase !== 'creatureAction') return runCommand(state, advance, random);
            const actions = buildMageWarsAiLegalActions({ state, playerId: actor });
            const action = actions.find(a => a.kind === 'attack')
                ?? actions.find(a => a.kind === 'move-mage'
                    && Number(a.metadata?.distanceToEnemyMageAfter) < Number(a.metadata?.distanceToEnemyMageBefore))
                ?? actions.find(a => a.kind === 'advance-phase');
            expect(action, JSON.stringify([phase, actor, actions.map(a=>a.kind)])).toBeDefined();
            if (action!.kind === 'attack') attacks.push(actor);
            if (action!.kind === 'move-mage') moves++;
            return runCommand(state, { ...action!.commands[0], playerId: actor, timestamp: i + 1 } as Parameters<typeof runCommand>[1], random);
        };
        const result = play();
        expect(result.success, [i, phase, actor, result.error].join(' ')).toBe(true);
        state = result.state;
        if (i % 9 === 8) state = JSON.parse(JSON.stringify(state));
        for (const p of Object.values(state.core.players)) {
            expect(p.mana).toBeGreaterThanOrEqual(0);
            expect(state.core.arena.filter(z=>z.occupantIds.includes(p.id)).map(z=>z.id)).toEqual([p.mageZoneId]);
        }
    }
    // 巫师额外停留在维持阶段选择护盾，其他无待决事项的维持阶段自动通过。
    const stops = ['reset','planning','deployment','initiativeQuickcast','creatureAction','finalQuickcast'];
    if ([first,second].includes(MAGE_IDS.WIZARD_APPRENTICE)) stops.push('upkeep');
    expect(phases).toEqual(new Set(stops));
    expect(moves).toBe(5);
    expect(state.core.turnNumber).toBeGreaterThan(3);
    expect(new Set(attacks)).toEqual(new Set(playerIds));
    expect(state.sys.gameover).toEqual({winner:attacks.at(-1)});
    expect(state.core.gameResult).toEqual(state.sys.gameover);
    expect(buildMageWarsAiLegalActions({state,playerId:'0'})).toEqual([]);
    expect(buildMageWarsAiLegalActions({state,playerId:'1'})).toEqual([]);
});
