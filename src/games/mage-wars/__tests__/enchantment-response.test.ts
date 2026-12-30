import { isMageEvent } from './helpers/domainFlowHarness';
import { getCurrentPrompt as readCurrentMageWarsPrompt, getPromptSourceId } from './helpers/domainFlowHarness';
import { describe, expect, it } from 'vitest';
import { applyPlayerViewToState } from '../../../engine/ai/playerView';
import { stripStateForTransport } from '../../../engine/transport/stateProjection';
import {
    buildAiLegalActionsFromInteractionDecision,
    type AiDecisionDescriptor,
} from '../../../engine/ai/decisionSemantics';
import { createInitialSystemState, executePipeline } from '../../../engine/pipeline';
import { INTERACTION_COMMANDS } from '../../../engine/systems/InteractionSystem';
import { FLOW_COMMANDS } from '../../../engine/systems/FlowSystem';
import { RESPONSE_WINDOW_COMMANDS } from '../../../engine/systems/ResponseWindowSystem';
import { completeResolutionFrame, updateResolutionFrame } from '../../../engine/systems/resolutionStack';
import type { Command, MatchState, RandomFn } from '../../../engine/types';
import { getMageWarsSpellCardFromConfig, getPresetSpellbookEntriesFromConfig } from '../data/configPackage';
import { MAGE_WARS_EVENTS } from '../domain/events';
import { MAGE_WARS_COMMANDS } from '../domain/commands';
import { MageWarsDomain } from '../domain';
import { ARENA_ZONE_IDS, MAGE_IDS } from '../domain/ids';
import type { MageWarsArenaObjectState, MageWarsCommand, MageWarsCore } from '../domain/types';
import { engineConfig } from '../game';
import { getCurrentPrompt, withPlayerInZone } from './helpers/domainFlowHarness';

const fixedRandom: RandomFn = {
    random: () => 0.5,
    d: () => 3,
    range: (min: number) => min,
    shuffle: <T,>(array: T[]) => [...array],
};

function createWarlockSpellbookEntriesWith(spellCardId: number): Array<{ spellCardId: number; count: number }> {
    const entries = getPresetSpellbookEntriesFromConfig(MAGE_IDS.WARLOCK_APPRENTICE).map(({spellCardId,count})=>({spellCardId,count}));
    if (!entries.some((entry) => entry.spellCardId === spellCardId)) {
        entries.push({ spellCardId, count: 1 });
    }
    return entries;
}

function countSpellbookEntries(entries: readonly { count: number }[]): number {
    return entries.reduce((total, entry) => total + entry.count, 0);
}

function setupState(phase: 'initiativeQuickcast' | 'creatureAction'): MatchState<MageWarsCore> {
    const playerIds = ['0', '1'];
    return {
        core: MageWarsDomain.setup(playerIds, fixedRandom),
        sys: {
            ...createInitialSystemState(playerIds, engineConfig.systems, 'local:mage-wars-enchantment-response'),
            phase,
        },
    };
}

function addObject(core: MageWarsCore, object: MageWarsArenaObjectState): MageWarsCore {
    return {
        ...core,
        objects: { ...core.objects, [object.id]: object },
        arena: core.arena.map((zone) => zone.id !== object.zoneId
            ? zone
            : {
                ...zone,
                objectIds: zone.objectIds.includes(object.id)
                    ? zone.objectIds
                    : [...zone.objectIds, object.id],
            }),
    };
}

function makeCreature(
    id: string,
    ownerId: string,
    zoneId: typeof ARENA_ZONE_IDS[keyof typeof ARENA_ZONE_IDS],
    attackOrTraitLine = '利爪：快速近战 2 骰',
): MageWarsArenaObjectState {
    return {
        id,
        kind: 'creature',
        ownerId,
        sourceSpellCardId: 2906,
        sourceObjectId: `spell-card-2906-${id}`,
        name: id,
        zoneId,
        life: 20,
        damage: 0,
        armor: 0,
        actionReady: true,
        guarding: false,
        statusTokens: {},
        attackOrTraitLine,
    };
}

function makeHiddenResponse(
    id: string,
    ownerId: string,
    zoneId: typeof ARENA_ZONE_IDS[keyof typeof ARENA_ZONE_IDS],
    targetObjectId: string | undefined,
    spellCardId: 1812 | 1825 | 1901 | 1904 | 1905,
    targetPlayerId?: string,
): MageWarsArenaObjectState {
    return {
        id,
        kind: 'enchantment',
        ownerId,
        sourceSpellCardId: spellCardId,
        sourceObjectId: `spell-card-${spellCardId}`,
        name: `response-${spellCardId}`,
        zoneId,
        life: 1,
        damage: 0,
        armor: 0,
        actionReady: false,
        guarding: false,
        statusTokens: {},
        revealed: false,
        ...(targetObjectId ? { anchoredToObjectId: targetObjectId } : { anchoredToPlayerId: targetPlayerId }),
    };
}

function makeFamiliar(
    id: string,
    ownerId: string,
    zoneId: typeof ARENA_ZONE_IDS[keyof typeof ARENA_ZONE_IDS],
): MageWarsArenaObjectState {
    const spellcastingSource = getMageWarsSpellCardFromConfig(2908)?.spellcastingSource;
    if (!spellcastingSource) throw new Error('missing familiar spellcasting source');
    return {
        id,
        kind: 'creature',
        ownerId,
        sourceSpellCardId: 2908,
        sourceObjectId: `spell-card-2908-${id}`,
        name: '乌鸦魔宠胡金',
        zoneId,
        life: 5,
        damage: 0,
        armor: 0,
        actionReady: true,
        guarding: false,
        statusTokens: {},
        mana: 3,
        spellcastingSource,
        preparedSpellCardId: 3411,
        preparedSpellCount: 1,
    };
}

function withWizardSpellbook(state: MatchState<MageWarsCore>): MatchState<MageWarsCore> {
    const spellbookEntries = getPresetSpellbookEntriesFromConfig(MAGE_IDS.WIZARD_APPRENTICE);
    return {
        ...state,
        core: {
            ...state.core,
            players: {
                ...state.core.players,
                '0': {
                    ...state.core.players['0'],
                    mageId: MAGE_IDS.WIZARD_APPRENTICE,
                    spellbookCount: countSpellbookEntries(spellbookEntries),
                    spellbookEntries,
                    mana: 20,
                    preparedSpellCardIds: [],
                    preparedSpellSlots: 0,
                },
                '1': {
                    ...state.core.players['1'],
                    mana: 20,
                },
            },
        },
    };
}

function runCommand(
    state: MatchState<MageWarsCore>,
    command: MageWarsCommand | Command<string, unknown>,
) {
    return executePipeline(
        {
            domain: engineConfig.domain,
            systems: engineConfig.systems,
            systemsConfig: engineConfig.systemsConfig,
        },
        state,
        command as MageWarsCommand,
        fixedRandom,
        ['0', '1'],
    );
}

function withPreparedSpell(
    state: MatchState<MageWarsCore>,
    spellCardId: number,
): MatchState<MageWarsCore> {
    const spellbookEntries = createWarlockSpellbookEntriesWith(spellCardId);
    return {
        ...state,
        core: {
            ...state.core,
            players: {
                ...state.core.players,
                '0': {
                    ...state.core.players['0'],
                    mageId: MAGE_IDS.WARLOCK_APPRENTICE,
                    spellbookCount: countSpellbookEntries(spellbookEntries),
                    spellbookEntries,
                    mana: 20,
                    preparedSpellCardIds: [spellCardId],
                    preparedSpellSlots: 1,
                },
            },
        },
    };
}

function responseCommand(
    state: MatchState<MageWarsCore>,
    overrides: { interactionId?: string; playerId?: string; optionId?: string } = {},
): Command<string, unknown> {
    return {
        type: INTERACTION_COMMANDS.RESPOND,
        playerId: overrides.playerId ?? '1',
        payload: {
            interactionId: overrides.interactionId ?? readCurrentMageWarsPrompt(state)?.id,
            optionId: overrides.optionId ?? 'reveal',
        },
    };
}

describe('mage-wars enchantment response windows', () => {
    it('offers only discard when reveal and redirect difference exceed available mana', () => {
        const base = setupState('creatureAction');
        const familiar = makeFamiliar('redirect-poor-familiar', '0', ARENA_ZONE_IDS.A2);
        const target = makeCreature('redirect-poor-target', '1', ARENA_ZONE_IDS.A2);
        const response = makeHiddenResponse('redirect-poor-response', '1', target.zoneId, target.id, 1905);
        const state = withWizardSpellbook({ ...base, core: addObject(addObject(addObject(base.core, familiar), target), response) });
        state.core.players['1'].mana = 6;
        const cast = runCommand(state, { type: MAGE_WARS_COMMANDS.CAST_SPELL, playerId: '0', payload: {
            casterObjectId: familiar.id, spellCardId: 3411, manaCost: 4, targetObjectId: target.id,
        } });
        expect(cast.success).toBe(true);
        const prompt = getCurrentPrompt(cast.state);
        const aiActions = buildAiLegalActionsFromInteractionDecision(prompt!.data.ai!.decisions![0] as AiDecisionDescriptor);
        expect(aiActions.map((action) => (action.commands[0]?.payload as { optionId?: string }).optionId)).toEqual(['decline-payment']);
        const declined = runCommand(cast.state, responseCommand(cast.state, { optionId: 'decline-payment' }));
        expect(declined.success).toBe(true);
        expect(declined.state.core.players['1'].mana).toBe(6);
        expect(declined.state.core.objects[target.id].statusTokens.sleep).toBe(1);
        expect(declined.state.core.objects[familiar.id].statusTokens.sleep).toBeUndefined();
    });
    it('uses the arcane ring once for the 1905 reveal', () => {
        const base = setupState('initiativeQuickcast');
        const core = withPlayerInZone(base.core, '1', base.core.players['0'].mageZoneId);
        const target = makeCreature('redirect-ring-target', '1', core.players['1'].mageZoneId);
        const response = makeHiddenResponse('redirect-ring-response', '1', target.zoneId, target.id, 1905);
        const ring: MageWarsArenaObjectState = { ...makeCreature('redirect-ring', '1', target.zoneId),
            kind: 'equipment', sourceSpellCardId: 3713, sourceObjectId: 'spell-card-3713', anchoredToPlayerId: '1' };
        const state = withPreparedSpell({ ...base, core: addObject(addObject(addObject(core, target), response), ring) }, 1825);
        const cast = runCommand(state, { type: MAGE_WARS_COMMANDS.CAST_SPELL, playerId: '0',
            payload: { spellCardId: 1825, manaCost: 2, targetObjectId: target.id } });
        expect(cast.success).toBe(true);
        const result = runCommand(cast.state, responseCommand(cast.state, { optionId: 'redirect' }));
        expect(result.success).toBe(true);
        expect(result.events).toEqual(expect.arrayContaining([
            expect.objectContaining({ type: MAGE_WARS_EVENTS.MANA_SPENT,
                payload: expect.objectContaining({ spellCardId: 1905, amount: 4 }) }),
            expect.objectContaining({ type: MAGE_WARS_EVENTS.SPELL_COST_REDUCTION_USED,
                payload: expect.objectContaining({ sourceObjectId: ring.id, sourceAbilityId: 'mw.equipment.3713.spell-cost-reduction' }) }),
        ]));
        expect(result.state.core.objects[ring.id].abilityUseRoundNumbers?.['mw.equipment.3713.spell-cost-reduction']).toBe(core.turnNumber);
    });
    it.each([0, 10])('1905 can decline its reveal cost with %i mana and the original spell resolves', (mana) => {
        const base = setupState('initiativeQuickcast');
        const core = withPlayerInZone(base.core, '1', base.core.players['0'].mageZoneId);
        const target = makeCreature('redirect-decline-target', '1', core.players['1'].mageZoneId);
        const response = makeHiddenResponse('redirect-decline', '1', target.zoneId, target.id, 1905);
        const withObjects = addObject(addObject(core, target), response);
        const state = withPreparedSpell({ ...base, core: { ...withObjects, players: {
            ...withObjects.players, '1': { ...withObjects.players['1'], mana },
        } } }, 1825);
        const cast = runCommand(state, { type: MAGE_WARS_COMMANDS.CAST_SPELL, playerId: '0',
            payload: { spellCardId: 1825, manaCost: 2, targetObjectId: target.id } });
        expect(cast.success).toBe(true);
        const result = runCommand(cast.state, responseCommand(cast.state, { optionId: 'decline-payment' }));
        expect(result.success).toBe(true);
        expect(result.state.core.players['1'].mana).toBe(mana);
        expect(result.state.core.players['1'].discardSpellCardIds).toEqual([1905]);
        expect(result.state.core.objects[response.id]).toBeUndefined();
        expect(result.events.some((event) => event.type === MAGE_WARS_EVENTS.SPELL_REDIRECTED)).toBe(false);
        expect(Object.values(result.state.core.objects)).toEqual(expect.arrayContaining([
            expect.objectContaining({ sourceSpellCardId: 1825, anchoredToObjectId: target.id }),
        ]));
    });
    it.each(['creature', 'mage'] as const)('redirects a hidden enchantment targeting a %s using its casting cost', (targetKind) => {
        const base = setupState('initiativeQuickcast');
        const core = withPlayerInZone(base.core, '1', base.core.players['0'].mageZoneId);
        const target = makeCreature('redirect-hidden-target', '1', core.players['1'].mageZoneId);
        const response = makeHiddenResponse('redirect-hidden-cast', '1', target.zoneId, targetKind === 'creature' ? target.id : undefined, 1905, '1');
        const state = withPreparedSpell({ ...base, core: addObject(addObject(core, target), response) }, 1825);
        const cast = runCommand(state, {
            type: MAGE_WARS_COMMANDS.CAST_SPELL,
            playerId: '0',
            payload: { spellCardId: 1825, manaCost: 2, ...(targetKind === 'creature' ? { targetObjectId: target.id } : { targetPlayerId: '1' }) },
        });
        expect(cast.success).toBe(true);
        expect(cast.state.sys.responseWindow.current?.windowType).toBe('spell-redirect');
        const result = runCommand(cast.state, responseCommand(cast.state, { optionId: 'redirect' }));
        expect(result.success).toBe(true);
        expect(result.events).toEqual(expect.arrayContaining([
            expect.objectContaining({
                type: MAGE_WARS_EVENTS.SPELL_REDIRECTED,
                payload: expect.objectContaining({ spellCardId: 1825, originalManaCost: 2, newManaCost: 2, manaDifference: 0 }),
            }),
        ]));
    });
    it('places Doom face down for its casting cost', () => {
        const base = setupState('initiativeQuickcast');
        const inRange = withPlayerInZone(base.core, '1', base.core.players['0'].mageZoneId);
        const spellbookEntries = createWarlockSpellbookEntriesWith(1825);
        const state = {
            ...base,
            core: {
                ...inRange,
                players: {
                    ...inRange.players,
                    '1': {
                        ...inRange.players['1'], mageId: MAGE_IDS.WARLOCK_APPRENTICE,
                        spellbookEntries, spellbookCount: countSpellbookEntries(spellbookEntries),
                        mana: 5, preparedSpellCardIds: [1825], preparedSpellSlots: 1,
                    },
                },
            },
        };
        const beforePlacement = runCommand(state, { type: FLOW_COMMANDS.ADVANCE_PHASE, playerId: '0', payload: {} });
        expect(beforePlacement.success).toBe(true);
        const placed = runCommand(beforePlacement.state, {
            type: MAGE_WARS_COMMANDS.CAST_SPELL, playerId: '1',
            payload: { spellCardId: 1825, manaCost: 2, targetPlayerId: '0' },
        });
        expect(placed.success).toBe(true);
        expect(placed.state.core.players['1'].mana).toBe(3);
        expect(Object.values(placed.state.core.objects)).toEqual(expect.arrayContaining([
            expect.objectContaining({ sourceSpellCardId: 1825, revealed: false, anchoredToPlayerId: '0' }),
        ]));
    });
    it.each([
        { mana: 4, optionId: 'reveal', countered: true, remainingMana: 0 },
        { mana: 2, optionId: 'reveal', countered: false, remainingMana: 0 },
        { mana: 4, optionId: 'decline-payment', countered: false, remainingMana: 2 },
    ])('only counters when Mana Failure is paid ($mana mana, $optionId)', ({ mana, optionId, countered, remainingMana }) => {
        const base = setupState('initiativeQuickcast');
        const target = makeCreature('mana-failure-target', '1', ARENA_ZONE_IDS.A2);
        const inRange = addObject(withPlayerInZone(base.core, '1', ARENA_ZONE_IDS.B2), target);
        const state = withPreparedSpell({
            ...base,
            core: {
                ...inRange,
                players: {
                    ...inRange.players,
                    '1': { ...inRange.players['1'], mana, preparedSpellCardIds: [1901], preparedSpellSlots: 1 },
                },
            },
        }, 1800);
        const beforePlacement = runCommand(state, { type: FLOW_COMMANDS.ADVANCE_PHASE, playerId: '0', payload: {} });
        expect(beforePlacement.success).toBe(true);
        const placed = runCommand(beforePlacement.state, {
            type: MAGE_WARS_COMMANDS.CAST_SPELL,
            playerId: '1',
            payload: { spellCardId: 1901, manaCost: 2, targetObjectId: target.id },
        });
        expect(placed.success).toBe(true);
        const opponentView = applyPlayerViewToState(engineConfig, placed.state, '0');
        expect(JSON.stringify(opponentView.sys.eventStream.entries)).not.toContain('1901');
        expect(placed.state.core.players['1'].mana).toBe(mana - 2);
        const placementLog = placed.state.sys.actionLog.entries.find((entry) => entry.kind === MAGE_WARS_EVENTS.SPELL_CAST_RESOLVED);
        expect(placementLog?.segments).toContainEqual(expect.objectContaining({ key: 'actionLog.placeFaceDownEnchantment' }));
        expect(placementLog?.segments.some((segment) => segment.type === 'card')).toBe(false);
        expect(placed.state.sys.actionLog.entries.some((entry) => entry.kind === MAGE_WARS_EVENTS.ARENA_OBJECT_SUMMONED)).toBe(false);
        const response = Object.values(placed.state.core.objects).find((object) => object.sourceSpellCardId === 1901);
        expect(response).toMatchObject({ anchoredToObjectId: target.id, revealed: false });
        const beforeAttack = runCommand(placed.state, { type: FLOW_COMMANDS.ADVANCE_PHASE, playerId: '1', payload: {} });
        expect(beforeAttack.success).toBe(true);
        const attacked = runCommand(beforeAttack.state, {
            type: MAGE_WARS_COMMANDS.CAST_SPELL,
            playerId: '0',
            payload: { spellCardId: 1800, manaCost: 2, targetObjectId: target.id },
        });
        expect(attacked.success).toBe(true);
        const attackerView = stripStateForTransport(applyPlayerViewToState(engineConfig, attacked.state, '0')) as MatchState<MageWarsCore>;
        const leaks: string[] = [];
        const scan = (value: unknown, path: string) => {
            if (value && typeof value === 'object') Object.entries(value).forEach(([key, child]) => scan(child, `${path}.${key}`));
            else if (String(value).includes('1901')) leaks.push(path);
        };
        scan(attackerView.sys, 'sys');
        expect(leaks).toEqual([]);
        const resolved = runCommand(attacked.state, responseCommand(attacked.state, { optionId }));
        expect(resolved.success).toBe(true);
        expect(resolved.state.core.objects[response!.id]).toBeUndefined();
        expect(resolved.state.core.players['1'].mana).toBe(remainingMana);
        expect(resolved.state.core.players['1'].discardSpellCardIds).toEqual([1901]);
        expect(resolved.state.core.players['0'].mana).toBe(18);
        expect(resolved.events.some((event) => event.type === MAGE_WARS_EVENTS.SPELL_COUNTERED)).toBe(countered);
        const counterLogs = resolved.state.sys.actionLog.entries.filter((entry) => entry.kind === MAGE_WARS_EVENTS.SPELL_COUNTERED);
        expect(counterLogs).toHaveLength(countered ? 1 : 0);
        if (countered) {
            expect(counterLogs[0].segments).toEqual([
                expect.objectContaining({ key: 'actionLog.placeFaceDownEnchantment' }),
                expect.objectContaining({ key: 'actionLog.spellCountered' }),
                expect.objectContaining({ type: 'card', cardId: '1901' }),
            ]);
        }
        expect(Object.values(resolved.state.core.objects).some((object) => object.sourceSpellCardId === 1800)).toBe(!countered);
    });

    it('1812 prevents a targeted spell from resolving after teleporting its target out of range', () => {
        let state = setupState('initiativeQuickcast');
        const target = makeCreature('interference-target-creature', '1', ARENA_ZONE_IDS.A2);
        const response = makeHiddenResponse(
            'interference-response',
            '1',
            target.zoneId,
            target.id,
            1812,
        );
        state = withPreparedSpell({
            ...state,
            core: addObject(addObject(state.core, target), response),
        }, 1800);

        const blockedCast = runCommand(state, {
            type: MAGE_WARS_COMMANDS.CAST_SPELL,
            playerId: '0',
            payload: { spellCardId: 1800, manaCost: 2, targetObjectId: target.id },
        });
        const reveal = runCommand(blockedCast.state, responseCommand(blockedCast.state, { optionId: 'reveal' }));
        expect(reveal.success, reveal.error).toBe(true);
        expect(reveal.events.some((event) => event.type === MAGE_WARS_EVENTS.SPELL_CAST_RESOLVED)).toBe(false);
        const resolved = runCommand(
            reveal.state,
            responseCommand(reveal.state, { optionId: `teleport:${ARENA_ZONE_IDS.D3}` }),
        );
        expect(blockedCast.success).toBe(true);
        expect(resolved.success).toBe(true);
        expect(resolved.events.map((event) => event.type)).toEqual(expect.arrayContaining([
            MAGE_WARS_EVENTS.SPELL_TELEPORT_RESOLVED,
            MAGE_WARS_EVENTS.ARENA_OBJECT_DEFEATED,
        ]));
        expect(resolved.events.map((event) => event.type)).not.toContain(MAGE_WARS_EVENTS.SPELL_COUNTERED);
        expect(resolved.state.core.objects[target.id]?.zoneId).toBe(ARENA_ZONE_IDS.D3);
        expect(resolved.state.core.objects[response.id]).toBeUndefined();
        expect(resolved.events.some((event) => event.type === MAGE_WARS_EVENTS.SPELL_CAST_RESOLVED)).toBe(false);
        expect(Object.values(resolved.state.core.objects).some((object) => object.sourceSpellCardId === 1800)).toBe(false);
    });

    it('法力失效可贴在法师身上，反制敌方法师施放的剧痛难当', () => {
        const base = setupState('initiativeQuickcast');
        const state = withPreparedSpell({ ...base, core: withPlayerInZone(base.core, '1', ARENA_ZONE_IDS.B2) }, 1800);
        state.core.players['1'].preparedSpellCardIds = [1901];
        const start = runCommand(state, { type: FLOW_COMMANDS.ADVANCE_PHASE, playerId: '0', payload: {} });
        const placed = runCommand(start.state, { type: MAGE_WARS_COMMANDS.CAST_SPELL, playerId: '1',
            payload: { spellCardId: 1901, manaCost: 2, targetPlayerId: '1' } });
        expect(placed.success, placed.error).toBe(true);
        const next = runCommand(placed.state, { type: FLOW_COMMANDS.ADVANCE_PHASE, playerId: '1', payload: {} });
        const attacked = runCommand(next.state, { type: MAGE_WARS_COMMANDS.CAST_SPELL, playerId: '0',
            payload: { spellCardId: 1800, manaCost: 2, targetPlayerId: '1' } });
        expect(attacked.success, attacked.error).toBe(true);
        expect(readCurrentMageWarsPrompt(attacked.state)?.playerId).toBe('1');
        const result = runCommand(attacked.state, responseCommand(attacked.state, { optionId: 'reveal' }));
        expect(result.success, result.error).toBe(true);
        expect(result.events.some(event => event.type === MAGE_WARS_EVENTS.SPELL_COUNTERED)).toBe(true);
        expect(result.state.core.players['1'].discardSpellCardIds).toContain(1901);
        expect(Object.values(result.state.core.objects).some(object => object.sourceSpellCardId === 1800)).toBe(false);
    });

    it('1901 counters an opponent enchantment target and cannot be passed', () => {
        let state = setupState('initiativeQuickcast');
        const target = makeCreature('target-creature', '1', ARENA_ZONE_IDS.A2);
        const response = makeHiddenResponse(
            'hidden-mana-failure',
            '1',
            target.zoneId,
            target.id,
            1901,
        );
        state = withPreparedSpell({
            ...state,
            core: addObject(addObject(state.core, target), response),
        }, 1800);
        const blockedCast = runCommand(state, {
            type: MAGE_WARS_COMMANDS.CAST_SPELL,
            playerId: '0',
            payload: { spellCardId: 1800, manaCost: 2, targetObjectId: target.id },
        });

        expect(blockedCast.success).toBe(true);
        expect(blockedCast.events.map((event) => event.type)).toContain(MAGE_WARS_EVENTS.ENCHANTMENT_RESPONSE_REQUIRED);
        expect(blockedCast.events.map((event) => event.type)).not.toContain(MAGE_WARS_EVENTS.SPELL_CAST_RESOLVED);
        expect(blockedCast.state.core.players['0']).toMatchObject({
            mana: 18,
            preparedSpellCardIds: [],
            discardSpellCardIds: [],
        });
        for (const viewer of ['0', null]) {
            const projected = stripStateForTransport(applyPlayerViewToState(engineConfig, blockedCast.state, viewer)) as MatchState<MageWarsCore>;
            const visible = JSON.stringify({ interaction: projected.sys.interaction, eventStream: projected.sys.eventStream,
                resolution: projected.sys.resolution, actionLog: projected.sys.actionLog, responseWindow: projected.sys.responseWindow });
            expect(visible).not.toContain('1901');
            expect(visible).not.toContain(response.name);
        }
        for (const viewer of ['1', null]) {
            const projected = stripStateForTransport(applyPlayerViewToState(engineConfig, blockedCast.state, viewer)) as MatchState<MageWarsCore>;
            const visible = JSON.stringify({ interaction: projected.sys.interaction, eventStream: projected.sys.eventStream,
                resolution: projected.sys.resolution, actionLog: projected.sys.actionLog, responseWindow: projected.sys.responseWindow });
            expect(visible).not.toContain('1800');
            expect(visible).not.toContain(getMageWarsSpellCardFromConfig(1800)!.name);
        }
        const responseWindow = blockedCast.state.sys.responseWindow.current;
        expect(responseWindow?.requiredInteractionId).toBeDefined();
        const interaction = readCurrentMageWarsPrompt(blockedCast.state);
        expect(interaction).toMatchObject({
            id: responseWindow?.requiredInteractionId,
            kind: 'simple-choice',
            playerId: '1',
            data: {
                sourceId: 'mw.enchantment-response.reveal',
                targetType: 'button',
                choiceRequest: {
                    sourceId: 'mw.enchantment-response.reveal',
                    metadata: expect.objectContaining({
                        opportunityId: responseWindow?.requiredInteractionId,
                        mageWarsTimingOpportunity: 'mage-wars.enchantment-response',
                        responseId: responseWindow?.id,
                        responseObjectId: response.id,
                        responseCardId: 1901,
                    }),
                },
            },
        });
        expect(interaction?.data.ai).toMatchObject({ status: 'semantic' });
        expect((interaction?.data.ai?.decisions?.[0] as AiDecisionDescriptor | undefined)?.metadata)
            .toMatchObject({
                opportunityId: responseWindow?.requiredInteractionId,
                mageWarsTimingOpportunity: 'mage-wars.enchantment-response',
            });
        const aiActions = buildAiLegalActionsFromInteractionDecision(
            interaction!.data.ai!.decisions![0] as AiDecisionDescriptor,
        );
        expect(aiActions.map((action) => (action.commands[0]?.payload as { optionId?: string }).optionId))
            .toEqual(['reveal', 'decline-payment']);

        const passed = runCommand(blockedCast.state, {
            type: RESPONSE_WINDOW_COMMANDS.PASS,
            playerId: '1',
            payload: {},
        });
        expect(passed.success).toBe(false);
        expect(passed.error).toContain('无法跳过');

        const resolved = runCommand(blockedCast.state, responseCommand(blockedCast.state));
        expect(resolved.success).toBe(true);
        expect(resolved.events.map((event) => event.type)).toEqual(expect.arrayContaining([
            MAGE_WARS_EVENTS.ENCHANTMENT_REVEALED,
            MAGE_WARS_EVENTS.SPELL_COUNTERED,
            MAGE_WARS_EVENTS.ARENA_OBJECT_SOURCE_CONSUME_AVAILABLE,
            MAGE_WARS_EVENTS.ARENA_OBJECT_DEFEATED,
        ]));
        expect(resolved.events).toEqual(expect.arrayContaining([
            expect.objectContaining({
                type: MAGE_WARS_EVENTS.ARENA_OBJECT_SOURCE_CONSUME_AVAILABLE,
                payload: expect.objectContaining({
                    sourceObjectId: response.id,
                    sourceAbilityId: 'mw.spell.1901.response',
                }),
            }),
            expect.objectContaining({
                type: MAGE_WARS_EVENTS.ARENA_OBJECT_DEFEATED,
                payload: expect.objectContaining({
                    objectId: response.id,
                    sourceAbilityId: 'mw.spell.1901.response',
                }),
            }),
        ]));
        const consumeAvailableIndex = resolved.events.findIndex((event) => (
            isMageEvent(event, MAGE_WARS_EVENTS.ARENA_OBJECT_SOURCE_CONSUME_AVAILABLE)
            && event.payload.sourceObjectId === response.id
        ));
        const sourceDefeatedIndex = resolved.events.findIndex((event) => (
            isMageEvent(event, MAGE_WARS_EVENTS.ARENA_OBJECT_DEFEATED)
            && event.payload.objectId === response.id
        ));
        expect(consumeAvailableIndex).toBeGreaterThanOrEqual(0);
        expect(sourceDefeatedIndex).toBeGreaterThanOrEqual(0);
        expect(consumeAvailableIndex).toBeLessThan(sourceDefeatedIndex);
        expect(resolved.state.core.objects[response.id]).toBeUndefined();
        expect(resolved.state.core.players['0']).toMatchObject({
            mana: 18,
            preparedSpellCardIds: [],
            discardSpellCardIds: [1800],
        });
        expect(resolved.state.core.players['1'].discardSpellCardIds).toEqual([1901]);
        expect(resolved.state.sys.responseWindow.current).toBeUndefined();
        expect(resolved.state.sys.resolution).toBeUndefined();
    });

    it.each(['reveal', 'decline-payment'])('preserves the wand copy through Mana Failure %s', (optionId) => {
        const initial = withWizardSpellbook(setupState('creatureAction'));
        const target = makeCreature('bound-sleep-target', '1', ARENA_ZONE_IDS.A2);
        const response = makeHiddenResponse('bound-mana-failure', '1', target.zoneId, target.id, 1901);
        const wand = {
            ...makeCreature('bound-sleep-wand', '0', initial.core.players['0'].mageZoneId),
            kind: 'equipment' as const,
            sourceSpellCardId: 3725,
            anchoredToPlayerId: '0',
            boundSpellCardId: 3411,
        };
        const started = runCommand({
            ...initial,
            core: addObject(addObject(addObject(initial.core, target), response), wand),
        }, {
            type: MAGE_WARS_COMMANDS.CAST_SPELL,
            playerId: '0',
            payload: { spellCardId: 3411, manaCost: 4, targetObjectId: target.id },
        });
        expect(started.success).toBe(true);
        const resolved = runCommand(started.state, responseCommand(started.state, { optionId }));
        expect(resolved.success).toBe(true);
        expect(resolved.state.core.objects[wand.id].boundSpellCardId).toBe(3411);
        const repeat = runCommand(resolved.state, {
            type: MAGE_WARS_COMMANDS.CAST_SPELL, playerId: '0',
            payload: { spellCardId: 3411, manaCost: 4, targetObjectId: target.id },
        });
        expect(repeat.success).toBe(false);
        expect(repeat.error).toBe('boundSpellAlreadyCast');
        expect(resolved.state.core.players['0']).toMatchObject({
            mana: 16,
            preparedSpellCardIds: [],
            discardSpellCardIds: [],
        });
    });

    it('rejects stale, wrong-responder, and duplicate reveal commands', () => {
        let state = setupState('initiativeQuickcast');
        const target = makeCreature('stale-response-target', '1', ARENA_ZONE_IDS.A2);
        const response = makeHiddenResponse(
            'stale-response-enchantment',
            '1',
            target.zoneId,
            target.id,
            1901,
        );
        state = withPreparedSpell({
            ...state,
            core: addObject(addObject(state.core, target), response),
        }, 1800);

        const blockedCast = runCommand(state, {
            type: MAGE_WARS_COMMANDS.CAST_SPELL,
            playerId: '0',
            payload: { spellCardId: 1800, manaCost: 2, targetObjectId: target.id },
        });
        expect(blockedCast.success).toBe(true);

        const staleInteraction = runCommand(
            blockedCast.state,
            responseCommand(blockedCast.state, { interactionId: 'old-interaction' }),
        );
        expect(staleInteraction.success).toBe(false);

        const wrongResponder = runCommand(
            blockedCast.state,
            responseCommand(blockedCast.state, { playerId: '0' }),
        );
        expect(wrongResponder.success).toBe(false);

        const resolved = runCommand(blockedCast.state, responseCommand(blockedCast.state));
        expect(resolved.success).toBe(true);
        const duplicate = runCommand(resolved.state, responseCommand(resolved.state));
        expect(duplicate.success).toBe(false);
        expect(resolved.state.core.objects[response.id]).toBeUndefined();
    });

    it('rejects reveal when the active response frame points to another source', () => {
        let state = setupState('initiativeQuickcast');
        const target = makeCreature('wrong-frame-source-target', '1', ARENA_ZONE_IDS.A2);
        const response = makeHiddenResponse(
            'wrong-frame-source-enchantment',
            '1',
            target.zoneId,
            target.id,
            1901,
        );
        state = withPreparedSpell({
            ...state,
            core: addObject(addObject(state.core, target), response),
        }, 1800);

        const blockedCast = runCommand(state, {
            type: MAGE_WARS_COMMANDS.CAST_SPELL,
            playerId: '0',
            payload: { spellCardId: 1800, manaCost: 2, targetObjectId: target.id },
        });
        expect(blockedCast.success).toBe(true);

        const responseFrameId = blockedCast.state.sys.resolution?.activeFrameId;
        expect(responseFrameId).toBe(blockedCast.state.sys.responseWindow.current?.resolutionFrameId);
        const mismatchedFrameState = updateResolutionFrame(
            blockedCast.state,
            responseFrameId!,
            (frame) => ({
                ...frame,
                metadata: {
                    ...frame.metadata,
                    mageWarsResponse: {
                        ...(frame.metadata?.mageWarsResponse as Record<string, unknown>),
                        responseObjectId: 'another-response-source',
                    },
                },
            }),
        );

        const rejected = runCommand(mismatchedFrameState, responseCommand(mismatchedFrameState));
        expect(rejected.success).toBe(false);
        expect(rejected.error).toBe('该选项不可用');
        expect(readCurrentMageWarsPrompt(rejected.state)?.id)
            .toBe(readCurrentMageWarsPrompt(blockedCast.state)?.id);
        expect(rejected.state.core.objects[response.id]).toMatchObject({ revealed: false });
    });

    it('rejects reveal when the response frame has already been removed', () => {
        let state = setupState('initiativeQuickcast');
        const target = makeCreature('deleted-frame-target', '1', ARENA_ZONE_IDS.A2);
        const response = makeHiddenResponse(
            'deleted-frame-enchantment',
            '1',
            target.zoneId,
            target.id,
            1901,
        );
        state = withPreparedSpell({
            ...state,
            core: addObject(addObject(state.core, target), response),
        }, 1800);

        const blockedCast = runCommand(state, {
            type: MAGE_WARS_COMMANDS.CAST_SPELL,
            playerId: '0',
            payload: { spellCardId: 1800, manaCost: 2, targetObjectId: target.id },
        });
        expect(blockedCast.success).toBe(true);

        const responseFrameId = blockedCast.state.sys.resolution?.activeFrameId;
        expect(responseFrameId).toBeDefined();
        const deletedFrameState = completeResolutionFrame(blockedCast.state, responseFrameId);
        expect(deletedFrameState.sys.resolution).toBeUndefined();
        expect(readCurrentMageWarsPrompt(deletedFrameState)?.id)
            .toBe(readCurrentMageWarsPrompt(blockedCast.state)?.id);

        const rejected = runCommand(deletedFrameState, responseCommand(deletedFrameState));
        expect(rejected.success).toBe(false);
        expect(rejected.error).toBe('该选项不可用');
        expect(readCurrentMageWarsPrompt(rejected.state)?.id)
            .toBe(readCurrentMageWarsPrompt(blockedCast.state)?.id);
        expect(rejected.state.core.objects[response.id]).toMatchObject({ revealed: false });
    });

    it('does not let 1825 trigger merely because the attached creature is targeted', () => {
        let state = setupState('initiativeQuickcast');
        const target = makeCreature('target-with-doom', '1', ARENA_ZONE_IDS.A2);
        const response = makeHiddenResponse(
            'hidden-doom',
            '1',
            target.zoneId,
            target.id,
            1825,
        );
        state = withPreparedSpell({
            ...state,
            core: addObject(addObject(state.core, target), response),
        }, 1800);

        const cast = runCommand(state, {
            type: MAGE_WARS_COMMANDS.CAST_SPELL,
            playerId: '0',
            payload: { spellCardId: 1800, manaCost: 2, targetObjectId: target.id },
        });

        expect(cast.success).toBe(true);
        expect(cast.events.map((event) => event.type)).toContain(MAGE_WARS_EVENTS.SPELL_CAST_RESOLVED);
        expect(cast.events.map((event) => event.type)).not.toContain(MAGE_WARS_EVENTS.ENCHANTMENT_RESPONSE_REQUIRED);
        expect(cast.state.core.objects[response.id]).toMatchObject({ revealed: false });
    });

    it('1825 attached to a mage counters a quick spell and refunds mana without preparing the returned card', () => {
        let state = setupState('initiativeQuickcast');
        const target = makeCreature('target-for-mage-doom', '1', ARENA_ZONE_IDS.A2);
        const response = makeHiddenResponse(
            'hidden-doom-on-mage',
            '1',
            state.core.players['0'].mageZoneId,
            undefined,
            1825,
            '0',
        );
        state = withPreparedSpell({
            ...state,
            core: addObject(addObject(state.core, target), response),
        }, 1800);

        const blockedCast = runCommand(state, {
            type: MAGE_WARS_COMMANDS.CAST_SPELL,
            playerId: '0',
            payload: { spellCardId: 1800, manaCost: 2, targetObjectId: target.id },
        });

        expect(blockedCast.success).toBe(true);
        expect(blockedCast.events.map((event) => event.type)).toEqual(expect.arrayContaining([
            MAGE_WARS_EVENTS.SPELL_CAST_STARTED,
            MAGE_WARS_EVENTS.ENCHANTMENT_RESPONSE_REQUIRED,
        ]));
        expect(blockedCast.events.map((event) => event.type)).not.toContain(MAGE_WARS_EVENTS.SPELL_CAST_RESOLVED);
        expect(blockedCast.state.core.players['0']).toMatchObject({
            mana: 18,
            preparedSpellCardIds: [],
            discardSpellCardIds: [],
        });

        const resolved = runCommand(blockedCast.state, responseCommand(blockedCast.state));
        expect(resolved.success).toBe(true);
        expect(resolved.events.map((event) => event.type)).toEqual(expect.arrayContaining([
            MAGE_WARS_EVENTS.SPELL_COUNTERED,
            MAGE_WARS_EVENTS.SPELL_DISCARDED,
            MAGE_WARS_EVENTS.ARENA_OBJECT_DEFEATED,
        ]));
        expect(resolved.state.core.players['0']).toMatchObject({
            mana: 20,
            preparedSpellCardIds: [],
            discardSpellCardIds: [],
        });
        expect(resolved.state.core.players['1'].discardSpellCardIds).toEqual([1825]);
        expect(resolved.state.core.players['1'].mana).toBe(blockedCast.state.core.players['1'].mana - 1);
        expect(resolved.state.core.objects[response.id]).toBeUndefined();
    });

    it.each([
        { mana: 0, optionId: 'reveal' },
        { mana: 1, optionId: 'decline-payment' },
    ])('1825 is destroyed without countering when reveal is unpaid', ({ mana, optionId }) => {
        let state = setupState('initiativeQuickcast');
        const target = makeCreature('target-for-unpaid-doom', '1', ARENA_ZONE_IDS.A2);
        const response = makeHiddenResponse('unpaid-doom', '1', state.core.players['0'].mageZoneId, undefined, 1825, '0');
        state = withPreparedSpell({
            ...state,
            core: {
                ...addObject(addObject(state.core, target), response),
                players: { ...state.core.players, '1': { ...state.core.players['1'], mana } },
            },
        }, 1800);
        const blockedCast = runCommand(state, {
            type: MAGE_WARS_COMMANDS.CAST_SPELL,
            playerId: '0',
            payload: { spellCardId: 1800, manaCost: 2, targetObjectId: target.id },
        });
        expect(blockedCast.success).toBe(true);
        const resolved = runCommand(blockedCast.state, responseCommand(blockedCast.state, { optionId }));
        expect(resolved.success).toBe(true);
        expect(resolved.events.some((event) => event.type === MAGE_WARS_EVENTS.SPELL_COUNTERED)).toBe(false);
        expect(resolved.state.core.objects[response.id]).toBeUndefined();
        expect(resolved.state.core.players['1'].mana).toBe(mana);
        expect(Object.values(resolved.state.core.objects)).toEqual(expect.arrayContaining([
            expect.objectContaining({ sourceSpellCardId: 1800, anchoredToObjectId: target.id }),
        ]));
    });

    it('1825 attached to a mage does not trigger for a standard spell', () => {
        let state = setupState('creatureAction');
        const response = makeHiddenResponse(
            'hidden-doom-standard-spell',
            '1',
            state.core.players['0'].mageZoneId,
            undefined,
            1825,
            '0',
        );
        state = withPreparedSpell({
            ...state,
            core: addObject(state.core, response),
        }, 3405);
        const beastmasterSpellbookEntries = [...getPresetSpellbookEntriesFromConfig(MAGE_IDS.BEASTMASTER_APPRENTICE)];
        state = {
            ...state,
            core: {
                ...state.core,
                players: {
                    ...state.core.players,
                    '0': {
                        ...state.core.players['0'],
                        mageId: MAGE_IDS.BEASTMASTER_APPRENTICE,
                        spellbookCount: countSpellbookEntries(beastmasterSpellbookEntries),
                        spellbookEntries: beastmasterSpellbookEntries,
                    },
                },
            },
        };

        const cast = runCommand(state, {
            type: MAGE_WARS_COMMANDS.CAST_SPELL,
            playerId: '0',
            payload: { spellCardId: 3405, manaCost: 9, targetZoneId: state.core.players['0'].mageZoneId },
        });

        expect(cast.success).toBe(true);
        expect(cast.events.map((event) => event.type)).toContain(MAGE_WARS_EVENTS.SPELL_CAST_RESOLVED);
        expect(cast.events.map((event) => event.type)).not.toContain(MAGE_WARS_EVENTS.ENCHANTMENT_RESPONSE_REQUIRED);
        expect(cast.state.core.objects[response.id]).toMatchObject({ revealed: false });
        expect(cast.state.core.players['0'].discardSpellCardIds).toEqual([3405]);
    });

    it('1905 redirects an object-cast spell, recalculates target-dependent cost, and resolves it on the original caster', () => {
        let state = setupState('creatureAction');
        const familiar = makeFamiliar('redirecting-familiar', '0', ARENA_ZONE_IDS.A2);
        const target = makeCreature('redirect-target', '1', ARENA_ZONE_IDS.A2);
        const response = makeHiddenResponse(
            'hidden-redirect',
            '1',
            target.zoneId,
            target.id,
            1905,
        );
        state = withWizardSpellbook({
            ...state,
            core: addObject(addObject(addObject(state.core, familiar), target), response),
        });

        const blockedCast = runCommand(state, {
            type: MAGE_WARS_COMMANDS.CAST_SPELL,
            playerId: '0',
            payload: {
                casterObjectId: familiar.id,
                spellCardId: 3411,
                manaCost: 4,
                targetObjectId: target.id,
            },
        });

        expect(blockedCast.success).toBe(true);
        expect(blockedCast.events.map((event) => event.type)).toEqual(expect.arrayContaining([
            MAGE_WARS_EVENTS.SPELL_CAST_STARTED,
            MAGE_WARS_EVENTS.ENCHANTMENT_RESPONSE_REQUIRED,
        ]));
        expect(blockedCast.events.map((event) => event.type)).not.toContain(MAGE_WARS_EVENTS.SPELL_CAST_RESOLVED);
        expect(blockedCast.state.core.players['0'].mana).toBe(19);
        expect(blockedCast.state.core.objects[familiar.id]).toMatchObject({ mana: 0, preparedSpellCardId: undefined });
        expect(blockedCast.state.sys.responseWindow.current).toMatchObject({
            windowType: 'spell-redirect',
        });
        expect(getCurrentPrompt(blockedCast.state)?.data.ai?.decisions?.[0]).toMatchObject({
            metadata: expect.objectContaining({
                mageWarsTimingOpportunity: 'mage-wars.enchantment-response',
            }),
        });
        const responseContext = blockedCast.state.sys.resolution?.frames
            .find((frame) => frame.id === blockedCast.state.sys.responseWindow.current?.resolutionFrameId)
            ?.metadata?.mageWarsResponse as { kind?: string; originalCaster?: unknown; originalManaCost?: number } | undefined;
        expect(responseContext).toMatchObject({
            kind: 'spell-redirect',
            originalManaCost: 4,
            originalCaster: { kind: 'arena-object', objectId: familiar.id, ownerId: '0' },
        });

        const resolved = runCommand(blockedCast.state, responseCommand(blockedCast.state, { optionId: 'redirect' }));

        expect(resolved.success).toBe(true);
        expect(resolved.events).toEqual(expect.arrayContaining([
            expect.objectContaining({
                type: MAGE_WARS_EVENTS.MANA_SPENT,
                payload: expect.objectContaining({ playerId: '1', spellCardId: 1905, amount: 5, sourceAbilityId: 'mw.spell.1905.reveal' }),
            }),
            expect.objectContaining({
                type: MAGE_WARS_EVENTS.SPELL_REDIRECTED,
                payload: expect.objectContaining({
                    responseCardId: 1905,
                    responseObjectId: response.id,
                    spellCardId: 3411,
                    originalCaster: { kind: 'arena-object', objectId: familiar.id, ownerId: '0' },
                    redirectedCaster: { kind: 'mage', playerId: '1' },
                    targetObjectId: familiar.id,
                    originalManaCost: 4,
                    newManaCost: 6,
                    manaDifference: 2,
                }),
            }),
            expect.objectContaining({
                type: MAGE_WARS_EVENTS.SPELL_CAST_RESOLVED,
                payload: expect.objectContaining({
                    playerId: '1',
                    spellCardId: 3411,
                    paymentAlreadyApplied: true,
                    playerManaCost: 2,
                    targetObjectId: familiar.id,
                }),
            }),
            expect.objectContaining({
                type: MAGE_WARS_EVENTS.STATUS_TOKEN_PLACED,
                payload: expect.objectContaining({
                    targetObjectId: familiar.id,
                    statusTokenId: 'sleep',
                    amount: 1,
                }),
            }),
            expect.objectContaining({
                type: MAGE_WARS_EVENTS.ARENA_OBJECT_SOURCE_CONSUME_AVAILABLE,
                payload: expect.objectContaining({
                    sourceObjectId: response.id,
                    sourceAbilityId: 'mw.spell.1905.response',
                }),
            }),
            expect.objectContaining({
                type: MAGE_WARS_EVENTS.ARENA_OBJECT_DEFEATED,
                payload: expect.objectContaining({
                    objectId: response.id,
                    sourceAbilityId: 'mw.spell.1905.response',
                }),
            }),
        ]));
        expect(resolved.events.map((event) => event.type)).not.toContain(MAGE_WARS_EVENTS.SPELL_COUNTERED);
        expect(resolved.state.core.players['0'].mana).toBe(19);
        expect(resolved.state.core.players['1'].mana).toBe(13);
        expect(resolved.state.core.objects[familiar.id]?.statusTokens.sleep).toBe(1);
        expect(resolved.state.core.objects[target.id]?.statusTokens.sleep).toBeUndefined();
        expect(resolved.state.core.objects[response.id]).toBeUndefined();
        expect(resolved.state.core.players['0'].discardSpellCardIds).toEqual([3411]);
        expect(resolved.state.core.players['1'].discardSpellCardIds).toEqual([1905]);
    });

    it('1905 rejects wrong, stale, and duplicate redirect responses', () => {
        let state = setupState('creatureAction');
        const familiar = makeFamiliar('redirect-stale-familiar', '0', ARENA_ZONE_IDS.A2);
        const target = makeCreature('redirect-stale-target', '1', ARENA_ZONE_IDS.A2);
        const response = makeHiddenResponse(
            'hidden-stale-redirect',
            '1',
            target.zoneId,
            target.id,
            1905,
        );
        state = withWizardSpellbook({
            ...state,
            core: addObject(addObject(addObject(state.core, familiar), target), response),
        });

        const blockedCast = runCommand(state, {
            type: MAGE_WARS_COMMANDS.CAST_SPELL,
            playerId: '0',
            payload: {
                casterObjectId: familiar.id,
                spellCardId: 3411,
                manaCost: 4,
                targetObjectId: target.id,
            },
        });
        expect(blockedCast.success).toBe(true);

        const wrongResponder = runCommand(
            blockedCast.state,
            responseCommand(blockedCast.state, { playerId: '0', optionId: 'redirect' }),
        );
        expect(wrongResponder.success).toBe(false);

        const staleInteraction = runCommand(
            blockedCast.state,
            responseCommand(blockedCast.state, { interactionId: 'old-interaction', optionId: 'redirect' }),
        );
        expect(staleInteraction.success).toBe(false);

        const resolved = runCommand(
            blockedCast.state,
            responseCommand(blockedCast.state, { optionId: 'redirect' }),
        );
        expect(resolved.success).toBe(true);
        const duplicate = runCommand(
            resolved.state,
            responseCommand(resolved.state, { playerId: '1', optionId: 'redirect' }),
        );
        expect(duplicate.success).toBe(false);
        expect(resolved.state.core.objects[response.id]).toBeUndefined();
    });

    it('1905 can be placed through the normal hidden-enchantment cast entry', () => {
        let state = setupState('creatureAction');
        const target = makeCreature('placed-redirect-target', '0', ARENA_ZONE_IDS.A2);
        const coreWithTarget = addObject(state.core, target);
        state = withWizardSpellbook({
            ...state,
            core: coreWithTarget,
        });
        state = {
            ...state,
            core: {
                ...state.core,
                players: {
                    ...state.core.players,
                    '0': {
                        ...state.core.players['0'],
                        preparedSpellCardIds: [1905],
                        preparedSpellSlots: 1,
                    },
                },
            },
        };

        const cast = runCommand(state, {
            type: MAGE_WARS_COMMANDS.CAST_SPELL,
            playerId: '0',
            payload: {
                spellCardId: 1905,
                manaCost: 2,
                targetObjectId: target.id,
            },
        });

        expect(cast.success).toBe(true);
        expect(cast.events.map((event) => event.type)).toContain(MAGE_WARS_EVENTS.SPELL_CAST_RESOLVED);
        expect(cast.state.core.players['0'].mana).toBe(18);
        expect(cast.state.core.players['0'].discardSpellCardIds).toEqual([]);
        expect(Object.values(cast.state.core.objects)).toEqual(expect.arrayContaining([
            expect.objectContaining({
                kind: 'enchantment',
                sourceSpellCardId: 1905,
                revealed: false,
                anchoredToObjectId: target.id,
                rulesText: expect.stringContaining('重新指向施法者'),
            }),
        ]));
    });

    it('1904 reverses an avoidable object attack and keeps the original action cost', () => {
        let state = setupState('creatureAction');
        const attacker = makeCreature('original-attacker', '0', ARENA_ZONE_IDS.A2);
        const defender = makeCreature('original-defender', '1', ARENA_ZONE_IDS.A2);
        const response = makeHiddenResponse(
            'hidden-reversal',
            '1',
            defender.zoneId,
            defender.id,
            1904,
        );
        state = {
            ...state,
            core: addObject(addObject(addObject(state.core, attacker), defender), response),
        };

        const blockedAttack = runCommand(state, {
            type: MAGE_WARS_COMMANDS.DECLARE_OBJECT_ATTACK,
            playerId: '0',
            payload: {
                attackerObjectId: attacker.id,
                attackProfileId: 'attack-0',
                targetObjectId: defender.id,
            },
        });
        expect(blockedAttack.success).toBe(true);
        expect(blockedAttack.events.map((event) => event.type)).toContain(MAGE_WARS_EVENTS.ENCHANTMENT_RESPONSE_REQUIRED);
        expect(blockedAttack.state.core.players['0'].actionReady).toBe(true);
        expect(blockedAttack.state.core.objects[attacker.id]?.actionReady).toBe(false);

        const resolved = runCommand(blockedAttack.state, responseCommand(blockedAttack.state));
        expect(resolved.success).toBe(true);
        expect(resolved.events).toEqual(expect.arrayContaining([
            expect.objectContaining({
                type: MAGE_WARS_EVENTS.ATTACK_REVERSED,
                payload: expect.objectContaining({ reversed: true }),
            }),
            expect.objectContaining({
                type: MAGE_WARS_EVENTS.ARENA_OBJECT_SOURCE_CONSUME_AVAILABLE,
                payload: expect.objectContaining({
                    sourceObjectId: response.id,
                    sourceAbilityId: 'mw.spell.1904.response',
                }),
            }),
            expect.objectContaining({
                type: MAGE_WARS_EVENTS.ARENA_OBJECT_DEFEATED,
                payload: expect.objectContaining({
                    objectId: response.id,
                    sourceAbilityId: 'mw.spell.1904.response',
                }),
            }),
        ]));
        const consumeAvailableIndex = resolved.events.findIndex((event) => (
            isMageEvent(event, MAGE_WARS_EVENTS.ARENA_OBJECT_SOURCE_CONSUME_AVAILABLE)
            && event.payload.sourceObjectId === response.id
        ));
        const sourceDefeatedIndex = resolved.events.findIndex((event) => (
            isMageEvent(event, MAGE_WARS_EVENTS.ARENA_OBJECT_DEFEATED)
            && event.payload.objectId === response.id
        ));
        expect(consumeAvailableIndex).toBeGreaterThanOrEqual(0);
        expect(sourceDefeatedIndex).toBeGreaterThanOrEqual(0);
        expect(consumeAvailableIndex).toBeLessThan(sourceDefeatedIndex);
        expect(resolved.state.core.objects[response.id]).toBeUndefined();
        expect(resolved.state.core.objects[attacker.id]?.damage).toBe(2);
        expect(resolved.state.core.objects[defender.id]?.damage).toBe(0);
    });

    it('1904 redirects a weapon attack back to the mage rather than the weapon', () => {
        const base = setupState('creatureAction');
        const zone = base.core.players['0'].mageZoneId;
        const weapon = { ...makeCreature('reversal-weapon', '0', zone, '奥术击打：快速近战 4 骰，以太，法力流失+1'), kind: 'equipment' as const, sourceSpellCardId: 3704, anchoredToPlayerId: '0' };
        const defender = makeCreature('weapon-defender', '1', zone);
        const response = makeHiddenResponse('weapon-reversal', '1', zone, defender.id, 1904);
        const core = [weapon, defender, response].reduce(addObject, base.core);
        const attack = runCommand({ ...base, core }, { type: MAGE_WARS_COMMANDS.DECLARE_EQUIPMENT_ATTACK, playerId: '0', payload: { equipmentObjectId: weapon.id, attackProfileId: 'attack-0', targetObjectId: defender.id } });
        expect(attack.success, attack.error).toBe(true);
        const resolved = runCommand(attack.state, responseCommand(attack.state));
        expect(resolved.success, resolved.error).toBe(true);
        expect(resolved.state.core.players['0'].damage).toBeGreaterThan(0);
        expect(resolved.state.core.objects[weapon.id].damage).toBe(0);
    });

    it('1904 pays its reveal cost before reversing an attack', () => {
        const base = setupState('creatureAction');
        const attacker = makeCreature('reversal-ring-attacker', '0', ARENA_ZONE_IDS.A2);
        const defender = makeCreature('reversal-ring-defender', '1', ARENA_ZONE_IDS.A2);
        const response = makeHiddenResponse('reversal-ring-response', '1', defender.zoneId, defender.id, 1904);
        const ring: MageWarsArenaObjectState = { ...makeCreature('reversal-ring', '1', defender.zoneId),
            kind: 'equipment', sourceSpellCardId: 3713, sourceObjectId: 'spell-card-3713', anchoredToPlayerId: '1' };
        const core = [attacker, defender, response, ring].reduce(addObject, base.core);
        const attack = runCommand({ ...base, core }, { type: MAGE_WARS_COMMANDS.DECLARE_OBJECT_ATTACK, playerId: '0',
            payload: { attackerObjectId: attacker.id, attackProfileId: 'attack-0', targetObjectId: defender.id } });
        expect(attack.success, attack.error).toBe(true);
        const result = runCommand(attack.state, responseCommand(attack.state));
        expect(result.success, result.error).toBe(true);
        expect(result.events).toEqual(expect.arrayContaining([
            expect.objectContaining({ type: MAGE_WARS_EVENTS.MANA_SPENT, payload: expect.objectContaining({ spellCardId: 1904, amount: 5 }) }),
        ]));
        expect(result.state.core.objects[ring.id].abilityUseRoundNumbers?.['mw.equipment.3713.spell-cost-reduction']).toBeUndefined();
        expect(result.state.core.objects[attacker.id].damage).toBe(2);
    });

    it.each([0, 10])('1904 can discard without payment with %i mana and the original attack continues', (mana) => {
        const base = setupState('creatureAction');
        const attacker = makeCreature('reversal-decline-attacker', '0', ARENA_ZONE_IDS.A2);
        const defender = makeCreature('reversal-decline-defender', '1', ARENA_ZONE_IDS.A2);
        const response = makeHiddenResponse('reversal-decline', '1', defender.zoneId, defender.id, 1904);
        let core = [attacker, defender, response].reduce(addObject, base.core);
        core = { ...core, players: { ...core.players, '1': { ...core.players['1'], mana } } };
        const attack = runCommand({ ...base, core }, { type: MAGE_WARS_COMMANDS.DECLARE_OBJECT_ATTACK, playerId: '0',
            payload: { attackerObjectId: attacker.id, attackProfileId: 'attack-0', targetObjectId: defender.id } });
        expect(attack.success, attack.error).toBe(true);
        const result = runCommand(attack.state, responseCommand(attack.state, { optionId: mana ? 'decline-payment' : 'reveal' }));
        expect(result.success, result.error).toBe(true);
        expect(result.state.core.players['1'].mana).toBe(mana);
        expect(result.state.core.objects[response.id]).toBeUndefined();
        expect(result.state.core.objects[attacker.id].damage).toBe(0);
        expect(result.state.core.objects[defender.id].damage).toBe(2);
    });

    it('1904 on an unavoidable attack is destroyed without exchanging source and target', () => {
        let state = setupState('creatureAction');
        const attacker = makeCreature('unavoidable-attacker', '0', ARENA_ZONE_IDS.A2, '利爪：快速近战 2 骰（无法回避）');
        const defender = makeCreature('unavoidable-defender', '1', ARENA_ZONE_IDS.A2);
        const response = makeHiddenResponse(
            'hidden-unavoidable-reversal',
            '1',
            defender.zoneId,
            defender.id,
            1904,
        );
        state = {
            ...state,
            core: addObject(addObject(addObject(state.core, attacker), defender), response),
        };

        const blockedAttack = runCommand(state, {
            type: MAGE_WARS_COMMANDS.DECLARE_OBJECT_ATTACK,
            playerId: '0',
            payload: {
                attackerObjectId: attacker.id,
                attackProfileId: 'attack-0',
                targetObjectId: defender.id,
            },
        });
        expect(blockedAttack.success).toBe(true);
        const resolved = runCommand(blockedAttack.state, responseCommand(blockedAttack.state));

        expect(resolved.success).toBe(true);
        expect(resolved.events).toEqual(expect.arrayContaining([
            expect.objectContaining({
                type: MAGE_WARS_EVENTS.ATTACK_REVERSED,
                payload: expect.objectContaining({ reversed: false, unavoidable: true }),
            }),
        ]));
        expect(resolved.state.core.objects[response.id]).toBeUndefined();
        expect(resolved.state.core.objects[attacker.id]?.damage).toBe(0);
        expect(resolved.state.core.objects[defender.id]?.damage).toBe(2);
    });

    it('1904 reverses a creature attack against a mage back onto the attacking creature', () => {
        let state = setupState('creatureAction');
        const zone = state.core.players['1'].mageZoneId;
        const attacker = makeCreature('mage-target-attacker', '0', zone);
        const response = makeHiddenResponse(
            'mage-defender-reversal',
            '1',
            zone,
            undefined,
            1904,
            '1',
        );
        state = {
            ...state,
            core: {
                ...addObject(addObject(state.core, attacker), response),
                players: {
                    ...state.core.players,
                    '1': { ...state.core.players['1'], mana: 10 },
                },
            },
        };

        const blocked = runCommand(state, {
            type: MAGE_WARS_COMMANDS.DECLARE_OBJECT_ATTACK,
            playerId: '0',
            payload: {
                attackerObjectId: attacker.id,
                attackProfileId: 'attack-0',
                targetPlayerId: '1',
            },
        });
        expect(blocked.success).toBe(true);
        const resolved = runCommand(blocked.state, responseCommand(blocked.state));

        expect(resolved.success).toBe(true);
        expect(resolved.events).toEqual(expect.arrayContaining([
            expect.objectContaining({
                type: MAGE_WARS_EVENTS.ATTACK_REVERSED,
                payload: expect.objectContaining({
                    attackerObjectId: attacker.id,
                    defenderPlayerId: '1',
                    reversed: true,
                }),
            }),
        ]));
        expect(resolved.state.core.players['1'].mana).toBe(5);
        expect(resolved.state.core.players['1'].damage).toBe(0);
        expect(resolved.state.core.objects[attacker.id].damage).toBe(2);
        expect(resolved.state.core.objects[response.id]).toBeUndefined();
    });

    it('1904 reverses a mage basic attack back onto the attacking mage and preserves defender readiness', () => {
        let state = setupState('creatureAction');
        const zone = state.core.players['1'].mageZoneId;
        const response = makeHiddenResponse(
            'mage-basic-reversal',
            '1',
            zone,
            undefined,
            1904,
            '1',
        );
        state = {
            ...state,
            core: {
                ...addObject(state.core, response),
                players: {
                    ...state.core.players,
                    '0': { ...state.core.players['0'], mageZoneId: zone, damage: 0 },
                    '1': { ...state.core.players['1'], mana: 10, damage: 0, actionReady: true, guarding: true },
                },
            },
        };

        const blocked = runCommand(state, {
            type: MAGE_WARS_COMMANDS.DECLARE_ATTACK,
            playerId: '0',
            payload: { targetPlayerId: '1' },
        });
        expect(blocked.success).toBe(true);
        const resolved = runCommand(blocked.state, responseCommand(blocked.state));

        expect(resolved.success).toBe(true);
        expect(resolved.events).toEqual(expect.arrayContaining([
            expect.objectContaining({
                type: MAGE_WARS_EVENTS.ATTACK_REVERSED,
                payload: expect.objectContaining({
                    attackerPlayerId: '0',
                    defenderPlayerId: '1',
                    attackProfileId: 'mage-basic-melee',
                    reversed: true,
                }),
            }),
        ]));
        expect(resolved.state.core.players['0'].damage).toBeGreaterThan(0);
        expect(resolved.state.core.players['0'].actionReady).toBe(false);
        expect(resolved.state.core.players['1'].damage).toBe(0);
        expect(resolved.state.core.players['1'].mana).toBe(5);
        expect(resolved.state.core.players['1'].actionReady).toBe(true);
        expect(resolved.state.core.players['1'].guarding).toBe(true);
        expect(getPromptSourceId(resolved.state)).toBe('mw.counterstrike.choice');
        expect(resolved.state.core.objects[response.id]).toBeUndefined();
    });

    it('1904 on a mage basic attack can decline payment and continue the original mage attack', () => {
        let state = setupState('creatureAction');
        const zone = state.core.players['1'].mageZoneId;
        const response = makeHiddenResponse(
            'mage-basic-reversal-decline',
            '1',
            zone,
            undefined,
            1904,
            '1',
        );
        state = {
            ...state,
            core: {
                ...addObject(state.core, response),
                players: {
                    ...state.core.players,
                    '0': { ...state.core.players['0'], mageZoneId: zone, damage: 0 },
                    '1': { ...state.core.players['1'], mana: 10, damage: 0 },
                },
            },
        };

        const blocked = runCommand(state, {
            type: MAGE_WARS_COMMANDS.DECLARE_ATTACK,
            playerId: '0',
            payload: { targetPlayerId: '1' },
        });
        expect(blocked.success).toBe(true);
        const resolved = runCommand(blocked.state, responseCommand(blocked.state, { optionId: 'decline-payment' }));

        expect(resolved.success).toBe(true);
        expect(resolved.events).toEqual(expect.arrayContaining([
            expect.objectContaining({
                type: MAGE_WARS_EVENTS.ATTACK_REVERSED,
                payload: expect.objectContaining({ reversed: false }),
            }),
        ]));
        expect(resolved.state.core.players['1'].mana).toBe(10);
        expect(resolved.state.core.players['1'].damage).toBeGreaterThan(0);
        expect(resolved.state.core.players['0'].damage).toBe(0);
        expect(resolved.state.core.objects[response.id]).toBeUndefined();
    });
});
