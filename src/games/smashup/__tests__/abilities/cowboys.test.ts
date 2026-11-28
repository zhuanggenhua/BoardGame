import { beforeAll, describe, expect, it } from 'vitest';
import { initAllAbilities, resetAbilityInit } from '../../abilities';
import { clearRegistry } from '../../domain/abilityRegistry';
import { clearBaseAbilityRegistry } from '../../domain/baseAbilities';
import { clearInteractionHandlers } from '../../domain/abilityInteractionHandlers';
import { clearOngoingEffectRegistry, collectTriggers } from '../../domain/ongoingEffects';
import { maybeResolveReactionQueue } from '../../domain/reactionQueue';
import { defaultTestRandom } from '../testRunner';
import {
    expectNoPrompt,
    getPromptOption,
    getSimpleChoicePrompt,
    getReactionPrompt,
    makeBase,
    makeCard,
    makeMatchState,
    makeMinion,
    makePlayer,
    makeState,
    respondToPrompt,
    respondToPromptOption,
    respondToPromptOptions,
} from '../helpers';
import { runCommand } from '../testRunner';
import { SU_COMMANDS, SU_EVENTS } from '../../domain/types';

beforeAll(() => {
    clearRegistry();
    clearBaseAbilityRegistry();
    clearOngoingEffectRegistry();
    clearInteractionHandlers();
    resetAbilityInit();
    initAllAbilities();
});

describe('Cowboys queued source-controller runtime context', () => {
    it('那山里有金子额外打出的持续行动先等待反制，恢复后才决定是否附着', () => {
        const core = makeState({ players: {
            '0': makePlayer('0', { hand: [makeCard('gold', 'cowboys_gold_in_them_thar_hills', 'action', '0')],
                deck: [makeCard('chosen', 'all_stars_full_moon_pod', 'action', '0')] }),
            '1': makePlayer('1', { hand: [makeCard('counter', 'geeks_force_of_wil', 'action', '1')] }),
        }, bases: [makeBase('base_a')] });
        const played = runCommand(makeMatchState(core), { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'gold' } });
        const passed = respondToPromptOption(played.finalState, option => option.value?.pass === true, '让过外层反制', '1');
        const selected = respondToPromptOption(passed.finalState, option => option.value?.cardUid === 'chosen', '选择展示牌', '0');
        const mode = respondToPromptOption(selected.finalState, option => option.value?.mode === 'play', '立即打出', '0');
        const placed = respondToPromptOption(mode.finalState, option => option.value?.baseIndex === 0, '选择基地', '0');
        expect(placed.success, placed.error).toBe(true);
        expect(placed.finalState.core.bases[0].ongoingActions.some(card => card.uid === 'chosen')).toBe(false);
        expect(placed.finalState.core.resolvingActions?.filter(entry => entry.card.uid === 'chosen')).toHaveLength(1);
        const countered = respondToPromptOption(JSON.parse(JSON.stringify(placed.finalState)), option => option.value?.cardUid === 'counter', '反制额外行动', '1');
        expect(countered.success, countered.error).toBe(true);
        expect(countered.finalState.core.players['0'].discard.filter(card => card.uid === 'chosen')).toHaveLength(1);
        expect(countered.finalState.core.bases[0].ongoingActions.some(card => card.uid === 'chosen')).toBe(false);
        expect(countered.finalState.core.resolvingActions?.some(entry => entry.card.uid === 'chosen') ?? false).toBe(false);
        expect(countered.finalState.sys.resolution?.frames.some(frame => frame.metadata?.cardUid === 'gold' || frame.metadata?.cardUid === 'chosen') ?? false).toBe(false);
    });
    it.each([
        { defId: 'all_stars_full_moon_pod', type: 'action' as const, owner: '0' },
        { defId: 'wizard_neophyte', type: 'minion' as const, owner: '0' },
        { defId: 'wizard_neophyte', type: 'minion' as const, owner: '1' },
    ])('那山里有金子抽到拥有者 $owner 的 $type 被南瓜灯改投弃牌时不能继续打出', ({ defId, type, owner }) => {
        const core = makeState({
            players: {
                '0': makePlayer('0', { hand: [makeCard('gold', 'cowboys_gold_in_them_thar_hills', 'action', '0')],
                    deck: [makeCard('chosen', defId, type, owner)] }),
                '1': makePlayer('1'),
            },
            bases: [makeBase({ defId: 'base_a', ongoingActions: [], minions: [
                makeMinion('host', 'nightmare_before_christmas_sally', '0', 3, {
                    attachedActions: [{ uid: 'jack', defId: 'nightmare_before_christmas_jack_o_lantern_in_the_box', ownerId: '1' }],
                }),
            ] })],
        });
        const played = runCommand(makeMatchState(core), {
            type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'gold' },
        }, defaultTestRandom);
        expect(played.success, played.error).toBe(true);
        const selected = respondToPromptOption(played.finalState, option => option.value?.cardUid === 'chosen', '选择展示牌', '0');
        const mode = respondToPromptOption(selected.finalState, option => option.value?.mode === 'play', '选择立即打出', '0');
        const placed = respondToPromptOption(mode.finalState, option => option.value?.baseIndex === 0, '选择基地', '0');
        expect(placed.success, placed.error).toBe(true);
        expect(placed.events.some(event => (event.type === SU_EVENTS.ACTION_PLAYED || event.type === SU_EVENTS.MINION_PLAYED)
            && event.payload.cardUid === 'chosen')).toBe(false);
        expect(placed.finalState.core.bases[0].ongoingActions.some(card => card.uid === 'chosen')).toBe(false);
        expect(placed.finalState.core.bases[0].minions.some(card => card.uid === 'chosen')).toBe(false);
        expect(placed.finalState.core.players[owner].discard.filter(card => card.uid === 'chosen')).toHaveLength(1);
    });

    it('南瓜灯使借来的牌从牌库弃置时触发奥尼尼的牌库弃牌反应', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', { hand: [makeCard('gold', 'cowboys_gold_in_them_thar_hills', 'action', '0')],
                    deck: [makeCard('borrowed', 'wizard_neophyte', 'minion', '1')] }),
                '1': makePlayer('1'),
            },
            bases: [makeBase({ defId: 'base_a', ongoingActions: [], minions: [
                makeMinion('host', 'nightmare_before_christmas_sally', '0', 3, {
                    attachedActions: [{ uid: 'jack', defId: 'nightmare_before_christmas_jack_o_lantern_in_the_box', ownerId: '1' }],
                }),
                makeMinion('onini', 'anansi_tales_onini_the_python', '1', 4),
                makeMinion('sumo', 'sumo_wrestlers_top_tier', '0', 4),
            ] })],
        });
        const played = runCommand(makeMatchState(core), {
            type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'gold' },
        }, defaultTestRandom);
        const selected = respondToPromptOption(played.finalState, option => option.value?.cardUid === 'borrowed', '选择借来的牌', '0');
        const mode = respondToPromptOption(selected.finalState, option => option.value?.mode === 'play', '选择立即打出', '0');
        const placed = respondToPromptOption(mode.finalState, option => option.value?.baseIndex === 0, '选择基地', '0');
        expect(placed.success, placed.error).toBe(true);
        expect(placed.finalState.core.players['1'].discard.some(card => card.uid === 'borrowed')).toBe(true);
        const triggers = placed.events.filter(event => event.type === SU_EVENTS.TRIGGER_QUEUED)
            .flatMap(event => event.payload.triggers);
        expect(triggers).toContainEqual(expect.objectContaining({ sourceDefId: 'anansi_tales_onini_the_python', discardedFromZone: 'deck' }));
        expect(triggers.filter(trigger => trigger.sourceDefId === 'anansi_tales_onini_the_python')).toHaveLength(1);
        expect(triggers.some(trigger => trigger.sourceDefId === 'sumo_wrestlers_top_tier')).toBe(false);
    });

    it('那山里有金子打出随从目标行动时保留目标所在基地', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', { hand: [makeCard('gold', 'cowboys_gold_in_them_thar_hills', 'action', '0')],
                    deck: [makeCard('shield', 'avengers_caps_shield_pod', 'action', '0')] }),
                '1': makePlayer('1'),
            },
            bases: [makeBase({ defId: 'base_a', ongoingActions: [], minions: [] }),
                makeBase({ defId: 'base_b', ongoingActions: [], minions: [makeMinion('target', 'wizard_neophyte', '0', 2)] })],
        });
        const played = runCommand(makeMatchState(core), {
            type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'gold' },
        }, defaultTestRandom);
        expect(played.success, played.error).toBe(true);
        const selected = respondToPromptOption(played.finalState, option => option.value?.cardUid === 'shield', '选择盾牌', '0');
        const mode = respondToPromptOption(selected.finalState, option => option.value?.mode === 'play', '立即打出', '0');
        const resolved = respondToPromptOption(mode.finalState, option => option.value?.minionUid === 'target', '选择随从', '0');
        expect(resolved.success, resolved.error).toBe(true);
        expect(resolved.finalState.core.bases[1].minions[0].attachedActions.some(action => action.uid === 'shield')).toBe(true);
        expect(resolved.events).toContainEqual(expect.objectContaining({ type: SU_EVENTS.ACTION_PLAYED,
            payload: expect.objectContaining({ cardUid: 'shield', targetBaseIndex: 1, targetMinionUid: 'target' }) }));
    });

    it.each([
        { defId: 'all_stars_full_moon_pod', type: 'action' as const },
        { defId: 'wizard_neophyte', type: 'minion' as const },
    ])('那山里有金子正常抽到 $type 后仍可作为额外牌打出', ({ defId, type }) => {
        const core = makeState({
            players: {
                '0': makePlayer('0', { hand: [makeCard('gold', 'cowboys_gold_in_them_thar_hills', 'action', '0')],
                    deck: [makeCard('chosen', defId, type, '0')] }),
                '1': makePlayer('1'),
            }, bases: [makeBase({ defId: 'base_a', ongoingActions: [], minions: [] })],
        });
        const played = runCommand(makeMatchState(core), {
            type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'gold' },
        }, defaultTestRandom);
        expect(played.success, played.error).toBe(true);
        const selected = respondToPromptOption(played.finalState, option => option.value?.cardUid === 'chosen', '选择展示牌', '0');
        const mode = respondToPromptOption(selected.finalState, option => option.value?.mode === 'play', '选择立即打出', '0');
        const placed = respondToPromptOption(mode.finalState, option => option.value?.baseIndex === 0, '选择基地', '0');
        expect(placed.success, placed.error).toBe(true);
        expect(placed.events.some(event => (event.type === SU_EVENTS.ACTION_PLAYED || event.type === SU_EVENTS.MINION_PLAYED)
            && event.payload.cardUid === 'chosen')).toBe(true);
        const inPlay = type === 'action' ? placed.finalState.core.bases[0].ongoingActions : placed.finalState.core.bases[0].minions;
        expect(inPlay.some(card => card.uid === 'chosen')).toBe(true);
    });

    it('cowboys_sheriff 在对手计分前仍应把 queued beforeScoring 选择权交给随从控制者', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0'),
                '1': makePlayer('1'),
            },
            bases: [
                makeBase({
                    defId: 'base_a',
                    minions: [
                        makeMinion('cowboy-sheriff-1', 'cowboys_sheriff', '1', 4),
                        makeMinion('enemy-1', 'robot_microbot_alpha', '0', 2),
                    ],
                    ongoingActions: [],
                }),
                makeBase({
                    defId: 'base_b',
                    minions: [],
                    ongoingActions: [],
                }),
            ],
        });

        const queued = collectTriggers(core, 'beforeScoring', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            baseIndex: 0,
            rankings: [{ playerId: '0', power: 10, vp: 1 }],
            random: defaultTestRandom,
            now: 4301,
        });

        expect(queued).toBeDefined();
        const sheriffTrigger = (queued as any).payload.triggers.find((trigger: any) => trigger.sourceCardUid === 'cowboy-sheriff-1');
        expect(sheriffTrigger).toBeDefined();
        expect(sheriffTrigger.ownerPlayerId).toBe('1');

        const queuedState = maybeResolveReactionQueue(
            makeMatchState({ ...core, triggerQueue: (queued as any).payload.triggers }),
            defaultTestRandom,
            4301,
        );
        expect(queuedState).toBeDefined();
        expect(getReactionPrompt(queuedState!.state)?.playerId).toBe('1');
    });

    it('cowboys_sheriff_pod 在对手计分前仍应把 queued beforeScoring 选择权交给随从控制者', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0'),
                '1': makePlayer('1'),
            },
            bases: [
                makeBase({
                    defId: 'base_a',
                    minions: [
                        makeMinion('cowboy-sheriff-pod-1', 'cowboys_sheriff_pod', '1', 4),
                        makeMinion('enemy-pod-1', 'robot_microbot_alpha', '0', 2),
                    ],
                    ongoingActions: [],
                }),
                makeBase({
                    defId: 'base_b',
                    minions: [],
                    ongoingActions: [],
                }),
            ],
        });

        const queued = collectTriggers(core, 'beforeScoring', {
            state: core,
            matchState: makeMatchState(core),
            playerId: '0',
            baseIndex: 0,
            rankings: [{ playerId: '0', power: 10, vp: 1 }],
            random: defaultTestRandom,
            now: 4302,
        });

        expect(queued).toBeDefined();
        const sheriffTrigger = (queued as any).payload.triggers.find((trigger: any) => trigger.sourceCardUid === 'cowboy-sheriff-pod-1');
        expect(sheriffTrigger).toBeDefined();
        expect(sheriffTrigger.ownerPlayerId).toBe('1');
    });

    it('cowboys_stagecoach 应按控制者而不是真实 owner 搬运基地上的 borrowed 持续行动', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('stagecoach-1', 'cowboys_stagecoach', 'action', '0')],
                }),
                '1': makePlayer('1'),
            },
            bases: [
                makeBase({
                    defId: 'base_a',
                    minions: [],
                    ongoingActions: [{
                        uid: 'gold-1',
                        defId: 'cowboys_gold_strike',
                        ownerId: '1',
                        talentUsed: false,
                        metadata: {
                            sourcePlayerId: '0',
                            sourceControllerId: '0',
                        },
                    } as any],
                }),
                makeBase({
                    defId: 'base_b',
                    minions: [],
                    ongoingActions: [],
                }),
            ],
        });

        const played = runCommand(
            makeMatchState(core),
            { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'stagecoach-1' } },
            defaultTestRandom,
        );

        const sourcePrompt = getSimpleChoicePrompt(played.finalState, 'cowboys_stagecoach_source');
        const sourceBase = getPromptOption(sourcePrompt, option => option.value?.baseIndex === 0, 'source base option');
        const sourceResolved = respondToPrompt(played.finalState, sourceBase.id, '0', defaultTestRandom);

        const cardsPrompt = getSimpleChoicePrompt(sourceResolved.finalState, 'cowboys_stagecoach_cards');
        const ongoingOption = getPromptOption(cardsPrompt, option => option.value?.uid === 'gold-1', 'borrowed ongoing option');
        const cardsResolved = respondToPromptOptions(sourceResolved.finalState, [ongoingOption.id], '0', defaultTestRandom);

        const destinationPrompt = getSimpleChoicePrompt(cardsResolved.finalState, 'cowboys_stagecoach_destination');
        const targetBase = getPromptOption(destinationPrompt, option => option.value?.baseIndex === 1, 'destination base option');
        const resolved = respondToPrompt(cardsResolved.finalState, targetBase.id, '0', defaultTestRandom);

        expectNoPrompt(resolved.finalState);
        expect(resolved.finalState.core.bases[0].ongoingActions.find(action => action.uid === 'gold-1')).toBeUndefined();
        const moved = resolved.finalState.core.bases[1].ongoingActions.find(action => action.uid === 'gold-1');
        expect(moved).toBeDefined();
        expect(moved?.ownerId).toBe('1');
        expect(moved?.metadata?.sourcePlayerId).toBe('0');
        expect(moved?.metadata?.sourceControllerId).toBe('0');
    });

    it('cowboys_gold_in_them_thar_hills 未选中的 borrowed 揭示牌应回到拥有者牌库而不是当前玩家牌库', () => {
        const reverseRandom = {
            shuffle: <T,>(items: T[]) => [...items].reverse(),
            random: () => 0.5,
            d: () => 1,
            range: (min: number) => min,
        };
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('gold-1', 'cowboys_gold_in_them_thar_hills', 'action', '0')],
                    deck: [
                        makeCard('borrowed-top-a', 'ghosts_spectre', 'minion', '1'),
                        makeCard('top-b', 'sharks_mako', 'minion', '0'),
                        makeCard('top-c', 'sharks_great_white', 'minion', '0'),
                        makeCard('rest-1', 'pirate_first_mate', 'minion', '0'),
                    ],
                }),
                '1': makePlayer('1', {
                    deck: [makeCard('p1-deck-a', 'ghosts_apparition', 'minion', '1')],
                }),
            },
            bases: [makeBase({ defId: 'base_a', minions: [], ongoingActions: [] })],
        });

        const played = runCommand(makeMatchState(core), {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: 'gold-1' },
        } as any, reverseRandom);
        expect(played.success).toBe(true);

        const choseCard = respondToPromptOption(
            played.finalState,
            option => option.value?.cardUid === 'top-b',
            'gold chosen card',
            '0',
            reverseRandom,
        );
        const orderedRemaining = respondToPromptOption(
            choseCard.finalState,
            option => option.value?.topCardUid === 'top-c',
            'gold remaining top card order',
            '0',
            reverseRandom,
        );
        expectNoPrompt(orderedRemaining.finalState);
        expect(orderedRemaining.finalState.core.players['0'].hand.map(card => card.uid)).toContain('top-b');
        expect(orderedRemaining.finalState.core.players['0'].deck.map(card => card.uid)).toEqual(['top-c', 'rest-1']);
        expect(orderedRemaining.finalState.core.players['1'].deck.map(card => card.uid)).toEqual(['borrowed-top-a', 'p1-deck-a']);

        expect(orderedRemaining.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.DECK_REORDERED,
            payload: expect.objectContaining({
                playerId: '1',
                sourcePlayerId: '0',
                deckUids: ['borrowed-top-a', 'p1-deck-a'],
            }),
        }));
    });
});
