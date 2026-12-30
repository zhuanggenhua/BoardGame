import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createInitialLocalProviderState, createLocalProviderRandom } from '../../../engine/transport/localProviderBootstrap';
import type { GameEngineConfig } from '../../../engine/transport/engineConfig';
import { TUTORIAL_COMMANDS as tutorial } from '../../../engine/systems/TutorialSystem';
import { FLOW_COMMANDS } from '../../../engine/systems/FlowSystem';
import { buildAiDecisionContext } from '../../../engine/ai';
import { INTERACTION_COMMANDS } from '../../../engine/systems/InteractionSystem';
import type { MatchState } from '../../../engine/types';
import { isTutorialFreePlay } from '../../../engine/tutorialStepPlan';
import { engineConfig } from '../game';
import { mageWarsAiRuntime } from '../ai';
import MageWarsTutorialCatalog, { MageWarsTutorial, getMageWarsTutorialAttackSummary, getMageWarsTutorialPlan, getMageWarsTutorialPresentation } from '../tutorial';
import { buildMageWarsTutorialSetupData, MAGE_WARS_TUTORIAL_WOLF as wolf, MAGE_WARS_TUTORIAL_UNICORN as unicorn } from '../tutorialStart';
import { getPromptInteractionId, getPromptOptions, runCommand } from './helpers/domainFlowHarness';
import { MAGE_WARS_COMMANDS as mw, MAGE_WARS_EVENTS, type MageWarsCommand, type MageWarsCore } from '../domain';
import { MAGE_WARS_OBJECT_ABILITY_IDS } from '../domain/ids';
import { MAGE_IDS } from '../domain/ids';
import { calculateMageWarsSpellbookBuildSummary } from '../domain/spellbookBuilder';

const secondWolf = 'mwobj-0-2819-2';
const wand = 'mwobj-0-3725-1';
const lair = 'mwobj-0-2218-1';
const cast = (spellCardId: number, manaCost: number, target: Record<string, unknown>) => (
    [mw.CAST_SPELL, { spellCardId, manaCost, ...target }] as const
);
const move = (toZoneId: string) => [mw.MOVE_MAGE, { toZoneId }] as const;
const moveObject = (objectId: string, toZoneId: string) => [mw.MOVE_ARENA_OBJECT, { objectId, toZoneId }] as const;
const playerActions: Record<string, readonly [string, Record<string, unknown>]> = {
    'opening-summon-wolf': cast(2819, 9, { targetZoneId: 'a3' }),
    'opening-wolf-moves': moveObject(wolf, 'a2'),
    'opening-wolf-retreats': moveObject(wolf, 'a3'),
    'opening-wolf-attacks': [mw.DECLARE_OBJECT_ATTACK, { attackerObjectId: wolf, attackProfileId: 'attack-0', targetObjectId: unicorn }],
    'guard-wolf': [mw.GUARD, { objectId: wolf }],
    'heal-wolf': cast(3402, 5, { targetObjectId: wolf }),
    'pursue-unicorn': moveObject(wolf, 'a2'),
    'bite-unicorn': [mw.DECLARE_OBJECT_ATTACK, { attackerObjectId: wolf, attackProfileId: 'attack-0', targetObjectId: unicorn }],
    'summon-second-wolf': cast(2819, 9, { targetZoneId: 'a3' }),
    'rouse-second-wolf': cast(3403, 2, { targetObjectId: secondWolf }),
    'move-new-wolf': moveObject(secondWolf, 'b3'),
    'move-for-wall': move('a2'),
    'place-wall': cast(25700, 11, { targetWallEdgeId: 'b1-b2', extensionWallEdgeId: 'b2-c2' }),
    'skip-wolf-action': [mw.CREATURE_NO_ACTION, { objectId: wolf }],
    'move-for-push': move('a1'),
    'push-through-wall': cast(3425, 6, { targetPlayerId: '1', pushToZoneId: 'b2' }),
    'set-ward': cast(1901, 2, { targetObjectId: wolf }),
    'equip-armor': cast(3711, 6, { targetPlayerId: '0' }),
    'approach-cleric': move('a2'),
    'cast-fountain': cast(1710, 4, { targetObjectId: 'mwobj-1-2811-1' }),
    'bind-wand': cast(3725, 5, { targetPlayerId: '0', boundSpellCardId: 3408 }),
    'cast-bound-major-heal': cast(3408, 9, { targetObjectId: wolf }),
    'rebind-wand': [mw.USE_ARENA_OBJECT_ABILITY, {
        objectId: wand, abilityId: MAGE_WARS_OBJECT_ABILITY_IDS.MAGE_STAFF_BIND, manaCost: 3, boundSpellCardId: 3402,
    }],
    'place-lair': cast(2218, 15, { targetZoneId: 'a2' }),
    'plan-lair-fox': [mw.PLAN_OBJECT_SPELL, { objectId: lair, spellCardId: 2812 }],
    'deploy-fox': cast(2812, 5, { casterObjectId: lair, targetZoneId: 'a2' }),
    'cast-bound-heal': cast(3402, 5, { targetObjectId: wolf }),
    'grant-wolf-defense': cast(1809, 2, { targetObjectId: wolf }),
    'approach-priestess': move('b2'),
    'equip-arcane-staff': cast(3704, 8, { targetPlayerId: '0' }),
    'arcane-staff-attack': [mw.DECLARE_EQUIPMENT_ATTACK, {
        equipmentObjectId: 'mwobj-0-3704-1', attackProfileId: 'attack-0', targetPlayerId: '1',
    }],
    'bind-unicorn': cast(2224, 5, { targetObjectId: unicorn }),
    'summon-falcon': cast(2820, 6, { targetZoneId: 'b2' }),
    'burn-priestess': cast(1702, 5, { targetPlayerId: '1' }),
    'summon-hydra': cast(2901, 16, { targetZoneId: 'b2' }),
    'teleport-hydra': cast(3410, 3, { targetObjectId: 'mwobj-0-2901-1', targetZoneId: 'a2' }),
    'summon-familiar': cast(2905, 12, { targetZoneId: 'b2' }),
    'hydra-triple-strike': [mw.DECLARE_OBJECT_ATTACK, { attackerObjectId: 'mwobj-0-2901-1', attackProfileId: 'attack-1', targetObjectId: unicorn }],
    'plan-familiar-spell': [mw.PLAN_OBJECT_SPELL, { objectId: 'mwobj-0-2905-1', spellCardId: 1914 }],
    'stunned-fox-pass': [mw.CREATURE_NO_ACTION, { objectId: 'mwobj-0-2812-1' }],
    'cast-familiar-spell': cast(1914, 2, { casterObjectId: 'mwobj-0-2905-1', targetObjectId: wolf }),
};

function loadMatch() {
    const random = createLocalProviderRandom('mage-wars-single-match-course');
    let state = createInitialLocalProviderState({
        config: engineConfig as GameEngineConfig,
        setupContext: { mode: 'tutorial' },
        setupPlayerIds: ['0', '1'],
        setupData: buildMageWarsTutorialSetupData(),
        initialRandom: random,
        aiSeatIds: [],
        persistedState: null,
    }) as MatchState<MageWarsCore>;
    const submit = (type: string, payload: unknown = {}, playerId = '0') => {
        const context = `${state.core.turnNumber}/${state.sys.phase} ${state.sys.tutorial.step?.id} ${type} by ${playerId}`;
        const result = runCommand(state, { type, playerId, payload } as MageWarsCommand, random);
        expect(result.success, `${context}: ${result.error ?? ''}`).toBe(true);
        state = result.state;
        return result.events;
    };
    submit(tutorial.START, { manifest: MageWarsTutorial });
    return { get state() { return state; }, submit };
}

function playOpening(match: ReturnType<typeof loadMatch>) {
    for (let i = 0; i < 100 && match.state.sys.tutorial.step?.id !== 'guard-wolf'; i += 1) {
        const { step, pendingAnimationAdvance } = match.state.sys.tutorial;
        if (!step) throw new Error('Tutorial ended before the guard lesson');
        if (pendingAnimationAdvance) {
            match.submit(tutorial.ANIMATION_COMPLETE);
        } else if (step.id === 'opening-inspect-wolf') {
            match.submit(tutorial.NEXT, { reason: 'auto' });
        } else if (step.aiActions?.length) {
            for (const ai of step.aiActions) match.submit(ai.commandType, ai.payload, ai.playerId);
            if (match.state.sys.tutorial.step?.id === step.id && !match.state.sys.tutorial.pendingAnimationAdvance) {
                match.submit(tutorial.AI_CONSUMED, { stepId: step.id, batchId: step.aiBatchId });
            }
        } else if (playerActions[step.id]) {
            match.submit(...playerActions[step.id]);
        } else if (getMageWarsTutorialPlan(step.id)) {
            match.submit(mw.PLAN_SPELLS, { spellCardIds: getMageWarsTutorialPlan(step.id) });
        } else if (step.allowedCommands?.includes(FLOW_COMMANDS.ADVANCE_PHASE)) {
            match.submit(FLOW_COMMANDS.ADVANCE_PHASE);
        } else if (step.infoStep) {
            match.submit(tutorial.NEXT, { reason: 'manual' });
        } else {
            throw new Error(`Missing opening action for ${step.id}`);
        }
    }
    expect(match.state.sys.tutorial.step?.id).toBe('guard-wolf');
}

describe('Mage Wars single-match tutorial', () => {
    it('召唤结算时改为观察提示而不是重复要求选区域', () => {
        const step = MageWarsTutorial.steps.find((entry) => entry.id === 'summon-second-wolf');
        const selection = {
            selectedObjectId: null, selectedMageId: null, selectedSpellCardId: 2819,
            plannedSpells: [], pendingAnimation: true,
        };
        expect(getMageWarsTutorialPresentation(step, selection)).toMatchObject({
            content: 'game-mage-wars:tutorial.singleMatch.observe-summon',
            hideActionHint: true,
        });
    });
    it('传送选定目标后，在动画期间改为观察提示', () => {
        const step = MageWarsTutorial.steps.find((entry) => entry.id === 'teleport-hydra');
        const base = {
            selectedObjectId: null, selectedMageId: null, selectedSpellCardId: 3410,
            plannedSpells: [], pendingAnimation: false, pendingSpellTargetObjectId: 'mwobj-0-2901-1',
        };
        expect(getMageWarsTutorialPresentation(step, base)?.content)
            .toBe('game-mage-wars:tutorial.singleMatch.teleport-hydra-destination');
        expect(getMageWarsTutorialPresentation(step, { ...base, pendingAnimation: true })).toMatchObject({
            content: 'game-mage-wars:tutorial.singleMatch.observe-teleport',
            hideActionHint: true,
        });
    });
    it('教学步骤与动态表现均不启用避让保护区选择器', () => {
        expect(MageWarsTutorial.steps.every((step) => step.avoidOverlapSelectors === undefined)).toBe(true);
        expect(MageWarsTutorial.steps.every((step) => step.compactAvoidOverlapSelectors === undefined)).toBe(true);
    });
    it.each([['cast-bound-major-heal', 3408], ['cast-bound-heal', 3402]] as const)(
        '魔杖施法 %s 在选中治疗后提示选择受伤灰狼', (id, spellCardId) => {
            const step = MageWarsTutorial.steps.find((entry) => entry.id === id);
            const base = { selectedObjectId: null, selectedMageId: null, selectedSpellCardId: null, plannedSpells: [], pendingAnimation: false };
            expect(getMageWarsTutorialPresentation(step, base)).toBeUndefined();
            const presentation = getMageWarsTutorialPresentation(step, { ...base, selectedSpellCardId: spellCardId });
            expect(presentation?.avoidOverlapSelectors).toBeUndefined();
            expect(presentation).toMatchObject({
                content: 'game-mage-wars:tutorial.singleMatch.bound-heal-select-wolf',
                highlightTarget: `mw-arena-object-${wolf}`,
            });
        },
    );
    it('exposes one localized tutorial with distinct step ids', () => {
        expect(MageWarsTutorialCatalog.defaultTutorialId).toBe('mage-wars-basic');
        expect(Object.keys(MageWarsTutorialCatalog.tutorials)).toEqual(['mage-wars-basic']);
        expect(MageWarsTutorial.playerId).toBe('0');
        const book = buildMageWarsTutorialSetupData().mageWarsSeat0SpellbookEntries;
        expect(calculateMageWarsSpellbookBuildSummary(MAGE_IDS.BEASTMASTER_APPRENTICE, book).pointsUsed).toBeLessThanOrEqual(120);
        expect(book.some(({ spellCardId }) => spellCardId === 3704)).toBe(true);
        for (const id of ['opening-inspect-wolf', 'check-discard', 'opponent-public-view', 'back-to-self-view']) {
            expect(MageWarsTutorial.steps.find((step) => step.id === id)).toMatchObject({ requireAction: true, allowManualSkip: false });
        }
        const spellReadingIndex = MageWarsTutorial.steps.findIndex((step) => step.id === 'spell-card-reading');
        const openingPlanIndex = MageWarsTutorial.steps.findIndex((step) => step.id === 'opening-plan-wolf');
        expect(spellReadingIndex).toBeGreaterThan(-1);
        expect(spellReadingIndex).toBeLessThan(openingPlanIndex);
        const ids = MageWarsTutorial.steps.map(({ id }) => id);
        expect(new Set(ids).size).toBe(ids.length);
        for (const locale of ['zh-CN', 'en']) {
            const resources = JSON.parse(readFileSync(`public/locales/${locale}/game-mage-wars.json`, 'utf8'));
            expect(resources.rulesReference).toBeUndefined();
            for (const step of MageWarsTutorial.steps) {
                const content = step.content.split('.').at(-1)!;
                expect(resources.tutorial.singleMatch[content], `${locale} ${step.id}`).toBeTruthy();
            }
            for (const key of [
                'opening-summon-wolf-zone', 'opening-wolf-moves-zone', 'opening-wolf-retreats-zone',
                'pursue-unicorn-zone', 'bite-unicorn-target', 'rouse-second-wolf-target', 'move-new-wolf-zone',
                'move-for-wall-zone', 'place-wall-edge', 'move-for-push-zone', 'set-ward-target',
                'equip-armor-target', 'approach-cleric-zone', 'cast-fountain-target', 'grant-wolf-defense-target',
                'approach-priestess-zone', 'duel-18-target', 'bind-unicorn-target', 'summon-falcon-zone',
                'burn-priestess-target', 'summon-hydra-zone', 'summon-familiar-zone',
            ]) {
                expect(resources.tutorial.singleMatch[key], `${locale} ${key}`).toBeTruthy();
            }
        }
    });
    it('选中移动或施法源后切换目标阶段文案与锚点，避免提示仍停留在先选源对象', () => {
        const moveStep = MageWarsTutorial.steps.find((entry) => entry.id === 'opening-wolf-moves');
        const movePresentation = getMageWarsTutorialPresentation(moveStep, {
            selectedObjectId: wolf, selectedMageId: null, selectedSpellCardId: null, plannedSpells: [], pendingAnimation: false,
        });
        expect(movePresentation).toMatchObject({
            content: 'game-mage-wars:tutorial.singleMatch.opening-wolf-moves-zone',
            highlightTarget: 'mw-zone-a2',
            tooltipAnchorTarget: 'mw-zone-a2',
            tooltipArrow: 'anchor',
            hideActionHint: true,
        });
        const summonStep = MageWarsTutorial.steps.find((entry) => entry.id === 'opening-summon-wolf');
        const summonPresentation = getMageWarsTutorialPresentation(summonStep, {
            selectedObjectId: null, selectedMageId: null, selectedSpellCardId: 2819, plannedSpells: [], pendingAnimation: false,
        });
        expect(summonPresentation).toMatchObject({
            content: 'game-mage-wars:tutorial.singleMatch.opening-summon-wolf-zone',
            highlightTarget: 'mw-zone-a3',
            tooltipAnchorTarget: 'mw-zone-a3',
            tooltipArrow: 'anchor',
            hideActionHint: true,
        });
    });

    it('waits on the healing effect and restores the fifth-round guard state on previous', () => {
        const match = loadMatch();
        playOpening(match);
        const original = match.state.core;
        match.submit(mw.GUARD, { objectId: wolf });
        const events = match.submit(mw.CAST_SPELL, { spellCardId: 3402, manaCost: 5, targetObjectId: wolf });
        expect(events).toContainEqual(expect.objectContaining({
            type: MAGE_WARS_EVENTS.SPELL_HEALING_ROLLED,
            payload: expect.objectContaining({ healing: 4, actualHealing: 3 }),
        }));
        expect(match.state.sys.tutorial.step?.id).toBe('heal-wolf');
        expect(match.state.sys.tutorial.pendingAnimationAdvance).toBe(true);
        match.submit(tutorial.ANIMATION_COMPLETE);
        expect(match.state.sys.tutorial.step?.id).toBe('healing-result');
        match.submit(tutorial.PREVIOUS);
        match.submit(tutorial.PREVIOUS);
        expect(match.state.sys.tutorial.step?.id).toBe('guard-wolf');
        expect(match.state.core).toEqual(original);
    });

    it.each([
        { guard: 'counterstrike', counter: 'reveal', upkeep: 'pay', defense: 'defend', repeatUpkeep: true },
        { guard: 'pass', counter: 'decline-payment', upkeep: 'destroy', defense: 'pass', repeatUpkeep: false },
    ])('continues one match after $guard / $counter / $upkeep / $defense', async ({ guard, counter, upkeep, defense, repeatUpkeep }) => {
        const match = loadMatch();
        const visited = new Set<string>();
        const compressed = new Set<string>();
        const options: Record<string, string> = {
            'guard-response': guard, 'pay-counter': counter, 'first-upkeep': upkeep,
            'second-upkeep': 'destroy', 'bow-reveal-defense': 'reveal', 'bow-defense': defense,
        };
        for (let i = 0; match.state.sys.tutorial.active && i < 350; i += 1) {
            const { step, pendingAnimationAdvance } = match.state.sys.tutorial;
            if (!step) throw new Error('Expected an active course step');
            visited.add(step.id);
            if (step.id === 'plan-wand') {
                expect(match.state.core.objects[wolf].damage).toBeGreaterThanOrEqual(5);
            }
            if (step.id === 'opening-enemy-attack-result') {
                const result = getMageWarsTutorialAttackSummary(match.state.sys.eventStream.entries, unicorn, wolf);
                expect(result).toMatchObject({ damage: 3, armorBlocked: 0 });
                expect(result?.dice).toBeTruthy();
            }
            if (step.id === 'opening-end-attack') {
                expect(getMageWarsTutorialAttackSummary(match.state.sys.eventStream.entries, wolf, unicorn))
                    .toMatchObject({ total: 4, damage: 2, armorBlocked: 2 });
            }
            if (step.id === 'stunned-fox') {
                expect(match.state.core.objects['mwobj-0-2812-1'].statusTokens.stun).toBe(1);
            }
            if (step.id === 'cast-familiar-spell') {
                expect(match.state.core.objects['mwobj-0-2812-1'].statusTokens.stun ?? 0).toBe(0);
            }
            if (pendingAnimationAdvance) {
                match.submit(tutorial.ANIMATION_COMPLETE);
                continue;
            }
            if (['opening-inspect-wolf', 'check-discard', 'opponent-public-view', 'back-to-self-view'].includes(step.id)) {
                match.submit(tutorial.NEXT, { reason: 'auto' });
                continue;
            }
            if (step.aiActions?.length) {
                if (step.hiddenAutomation?.kind === 'compressed-repeat') {
                    compressed.add(step.id);
                    expect(step.aiActions.filter(({ playerId }) => playerId === '0').map(({ commandType }) => commandType))
                        .not.toContain(mw.PLAN_SPELLS);
                    expect(step.aiActions.filter(({ playerId }) => playerId === '0').map(({ commandType }) => commandType))
                        .not.toContain(mw.CREATURE_NO_ACTION);
                    expect(step.hiddenAutomation.equivalentStepIds?.every((id) => visited.has(id))).toBe(true);
                }
                for (const ai of step.aiActions) match.submit(ai.commandType, ai.payload, ai.playerId);
                if (match.state.sys.tutorial.step?.id === step.id && !match.state.sys.tutorial.pendingAnimationAdvance) {
                    match.submit(tutorial.AI_CONSUMED, { stepId: step.id, batchId: step.aiBatchId });
                }
                continue;
            }
            const selectedOption = options[step.id];
            if (selectedOption) {
                const optionId = selectedOption === 'defend'
                    ? getPromptOptions(match.state).find(({ id }) => id.startsWith('defend-'))?.id
                    : selectedOption;
                expect(getPromptOptions(match.state).some(({ id }) => id === optionId), `${step.id}: ${JSON.stringify(getPromptOptions(match.state).map(({ id }) => id))}`).toBe(true);
                match.submit(INTERACTION_COMMANDS.RESPOND, { interactionId: getPromptInteractionId(match.state), optionId });
            } else if (playerActions[step.id]) {
                const resultEvents = match.submit(...playerActions[step.id]);
                if (step.id === 'bind-unicorn') {
                    expect(match.state.core.objects[unicorn].restrainedByObjectId).toBeTruthy();
                }
                if (step.id === 'burn-priestess') {
                    expect(match.state.core.players['1'].statusTokens.burn).toBeGreaterThan(0);
                }
                if (step.id === 'teleport-hydra') {
                    expect(match.state.core.objects['mwobj-0-2901-1'].zoneId).toBe('a2');
                }
                if (step.id === 'hydra-triple-strike') {
                    expect(resultEvents.filter((event) => event.type === MAGE_WARS_EVENTS.ARENA_OBJECT_ATTACK_DECLARED)).toHaveLength(3);
                }
                if (step.id === 'cast-familiar-spell') {
                    expect(resultEvents.some((event) => event.type === MAGE_WARS_EVENTS.SPELL_CAST_RESOLVED)).toBe(true);
                }
            } else if (/^duel-\d+$/.test(step.id)) {
                match.submit(mw.DECLARE_ATTACK, { targetPlayerId: '1' });
            } else if (getMageWarsTutorialPlan(step.id)) {
                match.submit(mw.PLAN_SPELLS, { spellCardIds: getMageWarsTutorialPlan(step.id) });
            } else if (step.allowedCommands?.includes(FLOW_COMMANDS.ADVANCE_PHASE)) {
                match.submit(FLOW_COMMANDS.ADVANCE_PHASE);
            } else if (step.id === 'duel-finished') {
                expect(match.state.core.phaseActorId).toBe('0');
                expect(match.state.core.activeCreatureAction).toBeUndefined();
                const beforeClosing = match.state.core;
                match.submit(tutorial.NEXT, { reason: 'manual' });
                expect(match.state.core).toEqual(beforeClosing);
            } else if (step.infoStep) {
                match.submit(tutorial.NEXT, { reason: 'manual' });
            } else {
                throw new Error(`Missing test action for ${step.id}`);
            }
        }
        for (const id of ['guard-wolf', 'bite-unicorn', 'push-through-wall', 'pay-counter', 'first-upkeep', 'deploy-fox', 'bow-defense', 'arcane-staff-attack', 'duel-18', 'bind-unicorn', 'summon-falcon', 'burn-priestess', 'teleport-hydra', 'hydra-triple-strike', 'stunned-fox-pass', 'cast-familiar-spell']) {
            expect(visited.has(id), `${id}; visited=${[...visited].join(',')}; state=${JSON.stringify({ round: match.state.core.turnNumber, result: match.state.core.gameResult, step: match.state.sys.tutorial.step?.id })}`).toBe(true);
        }
        expect(visited.has('second-upkeep')).toBe(repeatUpkeep);
        expect(compressed.size).toBeGreaterThan(0);
        expect(visited.has('duel-finished')).toBe(true);
        expect(match.state.core.gameResult).toBeUndefined();
        expect(isTutorialFreePlay(match.state.sys.tutorial)).toBe(true);
        const actor = match.state.core.phaseActorId ?? match.state.core.currentPlayerId;
        const readyCreature = Object.values(match.state.core.objects).find((object) => (
            object.ownerId === actor && object.kind === 'creature' && object.actionReady
        ));
        if (match.state.core.players[actor].actionReady) {
            match.submit(mw.CREATURE_NO_ACTION, {}, actor);
        } else if (readyCreature) {
            match.submit(mw.CREATURE_NO_ACTION, { objectId: readyCreature.id }, actor);
        } else {
            match.submit(FLOW_COMMANDS.ADVANCE_PHASE, {}, actor);
        }
        expect(isTutorialFreePlay(match.state.sys.tutorial)).toBe(true);
        if (match.state.core.activeCreatureAction) {
            match.submit(FLOW_COMMANDS.ADVANCE_PHASE, {}, actor);
        }
        const makeAiContext = () => buildAiDecisionContext({
            gameId: 'mage-wars', matchId: 'local:tutorial-free-play', playerId: '1',
            visibleState: match.state, rulesVersion: null, decisionBudgetMs: 250,
            source: 'local', seatController: { type: 'local-ai', minimumActionDelayMs: 0 },
        });
        // 对手本轮可能已没有就绪生物；继续完成己方合法行动，直到对手真正获得选择。
        for (let i = 0; i < 16 && makeAiContext().legalActions.length === 0; i += 1) {
            const state = match.state;
            if (state.sys.phase === 'planning') {
                match.submit(mw.PLAN_SPELLS, { spellCardIds: [] }, '0');
            } else if (state.sys.phase === 'creatureAction' && !state.core.activeCreatureAction) {
                const ready = Object.values(state.core.objects).find((object) => (
                    object.ownerId === '0' && object.kind === 'creature' && object.actionReady
                ));
                if (state.core.players['0'].actionReady) match.submit(mw.CREATURE_NO_ACTION, {}, '0');
                else if (ready) match.submit(mw.CREATURE_NO_ACTION, { objectId: ready.id }, '0');
                else match.submit(FLOW_COMMANDS.ADVANCE_PHASE, {}, '0');
            } else {
                match.submit(FLOW_COMMANDS.ADVANCE_PHASE, {}, '0');
            }
        }
        const context = makeAiContext();
        expect(context.legalActions.length).toBeGreaterThan(0);
        const decision = await mageWarsAiRuntime.localPolicies?.baseline.decide(context);
        const selected = context.legalActions.find(({ actionId }) => actionId === decision?.actionId);
        expect(selected?.commands.length).toBeGreaterThan(0);
        for (const command of selected?.commands ?? []) {
            match.submit(command.type, command.payload, '1');
        }
    });
});
