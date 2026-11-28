import { beforeEach, describe, expect, it } from 'vitest';
import { initAllAbilities, resetAbilityInit } from '../../abilities';
import { startSmashUpReactionSession } from '../../domain/reactionSession';
import { createScoringBaseRef, createScoringSession, setScoringSession } from '../../domain/scoringSession';
import {
    canCardBePlayedInResponseWindowForMatchState,
    getResponseWindowPlayableBaseIndicesForMatchState,
} from '../../domain/utils';
import { SU_COMMANDS, SU_EVENTS } from '../../domain/types';
import {
    getSimpleChoicePrompt,
    invokeRegisteredAbilityContract,
    makeBase,
    makeCard,
    makeMatchState,
    makeMinion,
    makePlayer,
    makeState,
    respondToPromptOption,
} from '../helpers';
import { runCommand } from '../testRunner';

const FIXED_RANDOM = {
    random: () => 0,
    d: () => 1,
    range: (min: number) => min,
    shuffle: <T>(items: T[]) => [...items],
};

function activateSpiderSearch(
    core: ReturnType<typeof makeState>,
    declaredType: 'minion' | 'action',
    random = FIXED_RANDOM,
    defId = 'spider_verse_view_from_above',
) {
    const started = invokeRegisteredAbilityContract(defId, 'onPlay', {
        state: core,
        matchState: makeMatchState(core),
        playerId: '0',
        cardUid: 'view-from-above',
        defId,
        baseIndex: 0,
        random,
        now: 1,
    });
    return respondToPromptOption(
        started.matchState!,
        option => option.value?.cardType === declaredType,
        'declare search type',
        '0',
        random,
    );
}

function attachScoringReaction(
    matchState: ReturnType<typeof makeMatchState>,
    baseIndex: number,
    windowType: 'meFirst' | 'afterScoring',
) {
    matchState.sys.phase = 'scoreBases';
    if (windowType === 'afterScoring') {
        const baseRef = createScoringBaseRef(matchState.core, baseIndex);
        if (!baseRef) throw new Error('无法构造 Spider-Verse 计分基地引用');
        matchState = setScoringSession(matchState, {
            ...createScoringSession(matchState.core, [baseIndex]),
            lockedBaseRefs: [baseRef],
            currentBaseRef: baseRef,
            currentStep: 'awaiting-response-window',
        });
    }
    return startSmashUpReactionSession(matchState, {
        frameId: windowType === 'meFirst'
            ? `score-before:${baseIndex}:spider-verse-scoring-test`
            : `score-after:${baseIndex}:spider-verse-scoring-test`,
        frameKind: windowType === 'meFirst' ? 'score-before' : 'score-after',
        phase: 'optional',
        activePlayerId: '0',
        currentPlayerId: '0',
        consecutivePasses: 0,
        sourceBaseIndex: baseIndex,
        responseWindowType: windowType,
    });
}

describe('Spider-Verse search and scoring specials', () => {
    beforeEach(() => {
        resetAbilityInit();
        initAllAbilities();
    });

    it('高处不胜寒把未命中牌与未翻牌一起洗回牌库，再抽中目标牌', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    deck: [
                        makeCard('miss-action', 'shield_together', 'action', '0'),
                        makeCard('target-minion', 'shield_agent', 'minion', '0'),
                        makeCard('unseen-action', 'spider_verse_spider_sense', 'action', '0'),
                    ],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_juice_bar')],
        });
        const random = {
            ...FIXED_RANDOM,
            shuffle: <T>(items: T[]) => [...items].reverse(),
        };

        const result = activateSpiderSearch(core, 'minion', random);

        expect(result.finalState.core.players['0'].hand.map(card => card.uid)).toEqual(['target-minion']);
        expect(result.finalState.core.players['0'].deck.map(card => card.uid).sort()).toEqual(['miss-action', 'unseen-action']);
    });

    it('牌库开始为空时先洗弃牌堆；未翻到的弃牌也回到牌库', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    discard: [
                        makeCard('miss-action', 'shield_together', 'action', '0'),
                        makeCard('target-minion', 'shield_agent', 'minion', '0'),
                        makeCard('unseen-action', 'spider_verse_spider_sense', 'action', '0'),
                    ],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_juice_bar')],
        });

        const result = activateSpiderSearch(core, 'minion');

        expect(result.events.map(event => event.type)).toEqual(expect.arrayContaining([
            SU_EVENTS.DECK_RESHUFFLED,
            SU_EVENTS.DECK_INSPECTED,
            SU_EVENTS.REVEAL_DECK_TOP,
            SU_EVENTS.DECK_REORDERED,
            SU_EVENTS.CARDS_DRAWN,
        ]));
        expect(result.events.findIndex(event => event.type === SU_EVENTS.DECK_RESHUFFLED))
            .toBeLessThan(result.events.findIndex(event => event.type === SU_EVENTS.DECK_INSPECTED));
        expect(result.finalState.core.players['0'].hand.map(card => card.uid)).toEqual(['target-minion']);
        expect(result.finalState.core.players['0'].deck.map(card => card.uid).sort()).toEqual(['miss-action', 'unseen-action']);
        expect(result.finalState.core.players['0'].discard).toEqual([]);
    });

    it('搜索中牌库见底时停止，不把弃牌堆洗入搜索', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    deck: [makeCard('last-action', 'shield_together', 'action', '0')],
                    discard: [makeCard('discard-minion', 'shield_agent', 'minion', '0')],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_juice_bar')],
        });

        const result = activateSpiderSearch(core, 'minion');

        expect(result.events.some(event => event.type === SU_EVENTS.CARDS_DRAWN)).toBe(false);
        expect(result.events.find(event => event.type === SU_EVENTS.DECK_INSPECTED)).toEqual(
            expect.objectContaining({ payload: expect.objectContaining({ count: 1 }) }),
        );
        expect(result.finalState.core.players['0'].deck.map(card => card.uid)).toEqual(['last-action']);
        expect(result.finalState.core.players['0'].discard.map(card => card.uid)).toEqual(['discard-minion']);
    });

    it('好邻居英雄让玩家选择计分基地上受其控制的角色并回到真正拥有者的牌库顶', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('hero', 'spider_verse_friendly_neighborhood_hero', 'action', '0')],
                }),
                '1': makePlayer('1', {
                    deck: [makeCard('owner-deck', 'shield_troop_drop', 'action', '1')],
                }),
            },
            bases: [makeBase('base_juice_bar', [
                makeMinion('ally-owned-here', 'shield_agent', '0', 2),
                makeMinion('ally-owned-by-opponent', 'shield_phil_coulson', '0', 3, '1'),
                makeMinion('opponent-minion', 'shield_nick_fury', '1', 5),
            ])],
        });
        const afterScoring = attachScoringReaction(makeMatchState(core), 0, 'afterScoring');
        const started = runCommand(afterScoring, {
            type: SU_COMMANDS.ACTIVATE_SPECIAL,
            playerId: '0',
            payload: { handCardUid: 'hero', baseIndex: 0 },
        } as any, FIXED_RANDOM);

        expect(started.success, started.error).toBe(true);
        const prompt = getSimpleChoicePrompt(started.finalState, 'spider_verse_friendly_neighborhood_hero');
        expect(prompt.options.map(option => option.value?.minionUid).sort()).toEqual([
            'ally-owned-by-opponent',
            'ally-owned-here',
        ]);
        const returned = respondToPromptOption(
            started.finalState,
            option => option.value?.minionUid === 'ally-owned-by-opponent',
            'return borrowed controlled character',
            '0',
            FIXED_RANDOM,
        );

        expect(returned.events).toEqual(expect.arrayContaining([
            expect.objectContaining({
                type: SU_EVENTS.CARD_TO_DECK_TOP,
                payload: expect.objectContaining({ cardUid: 'ally-owned-by-opponent', ownerId: '1' }),
            }),
        ]));
        expect(returned.finalState.core.players['1'].deck.map(card => card.uid)).toEqual([
            'ally-owned-by-opponent',
            'owner-deck',
        ]);
        expect(returned.finalState.core.players['0'].deck.map(card => card.uid)).toEqual([]);
    });

    it('责任越大的特殊打出要求计分基地上有你控制的角色', () => {
        const makeResponsibilityState = (minions: ReturnType<typeof makeMinion>[]) => makeState({
            scoringEligibleBaseIndices: [0],
            players: {
                '0': makePlayer('0', {
                    hand: [
                        makeCard('responsibility', 'spider_verse_great_responsibility', 'action', '0'),
                        makeCard('extra-minion', 'spider_verse_ghost_spider', 'minion', '0'),
                    ],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_juice_bar', minions)],
        });
        const illegal = runCommand(
            attachScoringReaction(
                makeMatchState(makeResponsibilityState([
                    makeMinion('enemy', 'shield_agent', '1', 2),
                ])),
                0,
                'meFirst',
            ),
            {
                type: SU_COMMANDS.ACTIVATE_SPECIAL,
                playerId: '0',
                payload: { handCardUid: 'responsibility', baseIndex: 0 },
            } as any,
            FIXED_RANDOM,
        );

        expect(illegal.success).toBe(false);
        expect(illegal.finalState.core.players['0'].hand.map(card => card.uid)).toContain('responsibility');

        const legalCore = makeResponsibilityState([
            makeMinion('controlled-ally', 'shield_agent', '0', 2),
        ]);
        const legal = runCommand(
            attachScoringReaction(makeMatchState(legalCore), 0, 'meFirst'),
            {
                type: SU_COMMANDS.ACTIVATE_SPECIAL,
                playerId: '0',
                payload: { handCardUid: 'responsibility', baseIndex: 0 },
            } as any,
            FIXED_RANDOM,
        );
        expect(legal.success, legal.error).toBe(true);
        expect(legal.events).toEqual(expect.arrayContaining([
            expect.objectContaining({
                type: SU_EVENTS.MINION_PLAY_EFFECT_QUEUED,
                payload: expect.objectContaining({ amount: -1, reason: 'spider_verse_great_responsibility' }),
            }),
        ]));
        const extraCardPrompt = getSimpleChoicePrompt(legal.finalState, 'smashup_immediate_extra_minion');
        expect(extraCardPrompt.options.map(option => option.value?.cardUid)).toContain('extra-minion');
        const cardSelected = respondToPromptOption(
            legal.finalState,
            option => option.value?.cardUid === 'extra-minion',
            'choose responsibility bonus character',
            '0',
            FIXED_RANDOM,
        );
        const basePrompt = getSimpleChoicePrompt(cardSelected.finalState, 'smashup_immediate_extra_minion_base');
        expect(basePrompt.options.map(option => option.value?.baseIndex)).toContain(0);
        const response = respondToPromptOption(
            cardSelected.finalState,
            option => option.value?.baseIndex === 0,
            'play responsibility bonus character on the scoring base',
            '0',
            FIXED_RANDOM,
        );
        expect(response.events).toEqual(expect.arrayContaining([
            expect.objectContaining({
                type: SU_EVENTS.TEMP_POWER_ADDED,
                payload: expect.objectContaining({ minionUid: 'extra-minion', amount: -1 }),
            }),
        ]));
        expect(response.finalState.core.bases[0].minions.some(minion => minion.uid === 'extra-minion')).toBe(true);
    });

    it('迈尔斯的计分前打出只在基地已有己控角色时可用，基础版和 POD 共用该资格', () => {
        for (const defId of ['spider_verse_miles_morales', 'spider_verse_miles_morales_pod']) {
            const makeMilesState = (minions: ReturnType<typeof makeMinion>[]) => makeState({
                scoringEligibleBaseIndices: [0],
                players: {
                    '0': makePlayer('0', {
                        hand: [makeCard('miles', defId, 'minion', '0')],
                    }),
                    '1': makePlayer('1'),
                },
                bases: [makeBase('base_juice_bar', minions)],
            });
            const enemyOnlyState = makeMatchState(makeMilesState([
                makeMinion('enemy', 'shield_agent', '1', 2),
            ]));
            const enemyOnlyWindow = attachScoringReaction(enemyOnlyState, 0, 'meFirst');
            const milesCard = enemyOnlyWindow.core.players['0'].hand[0];

            expect(getResponseWindowPlayableBaseIndicesForMatchState(
                enemyOnlyWindow,
                defId,
                'meFirst',
                '0',
            )).toEqual([]);
            expect(canCardBePlayedInResponseWindowForMatchState(enemyOnlyWindow, milesCard, 'meFirst')).toBe(false);
            const rejected = runCommand(enemyOnlyWindow, {
                type: SU_COMMANDS.PLAY_MINION,
                playerId: '0',
                payload: { cardUid: 'miles', baseIndex: 0 },
            } as any, FIXED_RANDOM);
            expect(rejected.success).toBe(false);
            expect(rejected.finalState.core.players['0'].hand.map(card => card.uid)).toContain('miles');

            const legalState = attachScoringReaction(
                makeMatchState(makeMilesState([
                    makeMinion('controlled-ally', 'shield_agent', '0', 2),
                    makeMinion('enemy', 'shield_agent', '1', 2),
                ])),
                0,
                'meFirst',
            );
            expect(getResponseWindowPlayableBaseIndicesForMatchState(
                legalState,
                defId,
                'meFirst',
                '0',
            )).toEqual([0]);
            const played = runCommand(legalState, {
                type: SU_COMMANDS.PLAY_MINION,
                playerId: '0',
                payload: { cardUid: 'miles', baseIndex: 0 },
            } as any, FIXED_RANDOM);

            expect(played.success, `${defId}: ${played.error ?? ''}`).toBe(true);
            expect(played.events).toEqual(expect.arrayContaining([
                expect.objectContaining({
                    type: SU_EVENTS.TEMP_POWER_ADDED,
                    payload: expect.objectContaining({ minionUid: 'miles', amount: -1 }),
                }),
            ]));
            expect(played.finalState.core.bases[0].minions.some(minion => minion.uid === 'miles')).toBe(true);
        }
    });

    it('蜘蛛感应的计分后特殊要求该基地有己控角色，基础版和 POD 均抽两张', () => {
        for (const defId of ['spider_verse_spider_sense', 'spider_verse_spider_sense_pod']) {
            const makeSenseState = (minions: ReturnType<typeof makeMinion>[]) => makeState({
                players: {
                    '0': makePlayer('0', {
                        hand: [makeCard('sense', defId, 'action', '0')],
                        deck: [
                            makeCard('draw-one', 'shield_together', 'action', '0'),
                            makeCard('draw-two', 'shield_agent', 'minion', '0'),
                            makeCard('turn-draw-one', 'shield_troop_drop', 'action', '0'),
                            makeCard('turn-draw-two', 'shield_superior_firepower', 'action', '0'),
                            makeCard('turn-draw-three', 'shield_agent', 'minion', '0'),
                        ],
                    }),
                    '1': makePlayer('1'),
                },
                bases: [makeBase('base_juice_bar', minions)],
            });
            const illegal = runCommand(
                attachScoringReaction(
                    makeMatchState(makeSenseState([makeMinion('enemy', 'shield_agent', '1', 2)])),
                    0,
                    'afterScoring',
                ),
                {
                    type: SU_COMMANDS.ACTIVATE_SPECIAL,
                    playerId: '0',
                    payload: { handCardUid: 'sense', baseIndex: 0 },
                } as any,
                FIXED_RANDOM,
            );
            expect(illegal.success).toBe(false);
            expect(illegal.finalState.core.players['0'].hand.map(card => card.uid)).toContain('sense');

            const legal = runCommand(
                attachScoringReaction(
                    makeMatchState(makeSenseState([
                        makeMinion('controlled-ally', 'shield_agent', '0', 2),
                        makeMinion('enemy', 'shield_agent', '1', 2),
                    ])),
                    0,
                    'afterScoring',
                ),
                {
                    type: SU_COMMANDS.ACTIVATE_SPECIAL,
                    playerId: '0',
                    payload: { handCardUid: 'sense', baseIndex: 0 },
                } as any,
                FIXED_RANDOM,
            );

            expect(legal.success, `${defId}: ${legal.error ?? ''}`).toBe(true);
            expect(legal.events).toEqual(expect.arrayContaining([
                expect.objectContaining({
                    type: SU_EVENTS.ACTION_PLAYED,
                    payload: expect.objectContaining({ cardUid: 'sense', defId }),
                }),
            ]));
            expect(legal.events).toEqual(expect.arrayContaining([
                expect.objectContaining({
                    type: SU_EVENTS.CARDS_DRAWN,
                    payload: expect.objectContaining({ playerId: '0', count: 2, cardUids: ['draw-one', 'draw-two'] }),
                }),
            ]));
            expect(legal.finalState.core.players['0'].hand.map(card => card.uid)).toEqual([
                'draw-one',
                'draw-two',
                'turn-draw-one',
                'turn-draw-two',
            ]);
            expect(legal.finalState.core.players['0'].discard.map(card => card.uid)).toEqual(['sense']);
        }
    });
});
