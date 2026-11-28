import { beforeAll, describe, expect, it } from 'vitest';
import { replayMatchStateEvents } from '../../../../engine/pipeline';
import { SmashUpDomain } from '../../domain';
import { initAllAbilities, resetAbilityInit } from '../../abilities';
import { clearRegistry } from '../../domain/abilityRegistry';
import { clearBaseAbilityRegistry } from '../../domain/baseAbilities';
import { clearInteractionHandlers } from '../../domain/abilityInteractionHandlers';
import { clearOngoingEffectRegistry } from '../../domain/ongoingEffects';
import { SU_COMMANDS, SU_EVENTS } from '../../domain/types';
import { expectNoPrompt, getFirstPrompt, getPromptHandlerData, getPromptSourceId, makeBase, makeCard, makeMatchState, makeMinion, makePlayer, makeState, respondToPromptOption } from '../helpers';
import { runCommand } from '../testRunner';

beforeAll(() => {
    clearRegistry();
    clearBaseAbilityRegistry();
    clearOngoingEffectRegistry();
    clearInteractionHandlers();
    resetAbilityInit();
    initAllAbilities();
});

describe('地狱魔盒摧毁触发', () => {
    it('单目标消灭核弹后，爆炸的替代选择在 JSON 恢复和事件回放后保持批次', () => {
        const state = makeMatchState(makeState({ players: {
            '0': makePlayer('0', { hand: [makeCard('action', 'bear_cavalry_bear_necessities', 'action', '0')], deck: [
                makeCard('draw-1', 'wizard_neophyte', 'minion', '0'), makeCard('draw-2', 'wizard_neophyte', 'minion', '0'),
                makeCard('draw-3', 'wizard_neophyte', 'minion', '0')] }), '1': makePlayer('1'),
        }, bases: [makeBase('base_a', [makeMinion('nuke', 'robot_nukebot', '1', 5),
            makeMinion('ally-1', 'ninja_acolyte', '0', 2), makeMinion('ally-2', 'ninja_acolyte', '0', 2)]),
            makeBase('base_b', [makeMinion('host', 'diy_killers_jason', '0', 5, {
                attachedActions: [{ uid: 'box', defId: 'diy_killers_hell_puzzle_box', ownerId: '0' }],
            }), makeMinion('drone', 'giant_ant_drone', '0', 3, { powerCounters: 2 })])] }));
        const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'action' } });
        const destroyed = respondToPromptOption(played.finalState, option => option.value?.uid === 'nuke', '选择核弹机器人');
        expect(destroyed.success, destroyed.error).toBe(true);
        const first = respondToPromptOption(destroyed.finalState, option => option.value?.skip, '不防止第一个', '0');
        expect(first.success, first.error).toBe(true);
        const snapshot = JSON.parse(JSON.stringify(first.finalState));
        const second = respondToPromptOption(snapshot, option => option.value?.droneUid === 'drone', '防止第二个', '0');
        expect(second.success, second.error).toBe(true);
        expect(second.finalState.core.players['0'].hand.map(card => card.uid)).toEqual(['draw-1', 'draw-2']);
        expect(second.finalState.core.bases[0].minions.map(minion => minion.uid)).toEqual(['ally-2']);
        expectNoPrompt(second.finalState);
        const replayed = replayMatchStateEvents(SmashUpDomain, snapshot, second.events);
        expect(replayed.core.players['0'].hand.map(card => card.uid)).toEqual(['draw-1', 'draw-2']);
        expect(replayed.sys.resolution?.frames.filter(frame => frame.kind === 'smashup-destroy-batch') ?? []).toHaveLength(0);
    });

    it('单目标消灭核弹机器人后，其爆炸作为一次多目标效果触发魔盒', () => {
        const state = makeMatchState(makeState({ players: {
            '0': makePlayer('0', { hand: [makeCard('action', 'bear_cavalry_bear_necessities', 'action', '0')], deck: [
                makeCard('draw-1', 'wizard_neophyte', 'minion', '0'), makeCard('draw-2', 'wizard_neophyte', 'minion', '0'),
                makeCard('draw-3', 'wizard_neophyte', 'minion', '0'), makeCard('draw-4', 'wizard_neophyte', 'minion', '0')] }),
            '1': makePlayer('1'),
        }, bases: [makeBase('base_a', [makeMinion('nuke', 'robot_nukebot', '1', 5),
            makeMinion('ally-1', 'ninja_acolyte', '0', 2), makeMinion('ally-2', 'ninja_acolyte', '0', 2)]),
            makeBase('base_b', [makeMinion('host', 'diy_killers_jason', '0', 5, {
                attachedActions: [{ uid: 'box', defId: 'diy_killers_hell_puzzle_box', ownerId: '0' }],
            })])] }));
        const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'action' } });
        expect(played.success, played.error).toBe(true);
        const snapshot = JSON.parse(JSON.stringify(played.finalState));
        const destroyed = respondToPromptOption(snapshot, option => option.value?.uid === 'nuke', '选择核弹机器人');
        expect(destroyed.success, destroyed.error).toBe(true);
        expect(destroyed.finalState.core.players['0'].hand.map(card => card.uid)).toEqual(['draw-1', 'draw-2']);
        expect(destroyed.finalState.core.bases[0].minions).toHaveLength(0);
        expectNoPrompt(destroyed.finalState);
        const replayed = replayMatchStateEvents(SmashUpDomain, snapshot, destroyed.events);
        expect(replayed.core.players['0'].hand.map(card => card.uid)).toEqual(['draw-1', 'draw-2']);
        expect(replayed.sys.resolution?.frames.filter(frame => frame.kind === 'smashup-destroy-batch') ?? []).toHaveLength(0);
    });

    it.each([true, false])('非无限循环额外打出齐射时，父行动回手=%s 先于消灭触发，旧格式快照可回放', (takeBack) => {
        const state = makeMatchState(makeState({ players: {
            '0': makePlayer('0', { hand: [makeCard('loop', 'geeks_non_infinite_loop', 'action', '0'),
                makeCard('broadside', 'pirate_broadside', 'action', '0')], deck: [makeCard('draw', 'wizard_neophyte', 'minion', '0')] }),
            '1': makePlayer('1'),
        }, bases: [makeBase('base_a', [makeMinion('host', 'diy_killers_jason', '0', 5, {
            attachedActions: [{ uid: 'box', defId: 'diy_killers_hell_puzzle_box', ownerId: '0' }],
        }), makeMinion('enemy-1', 'ninja_acolyte', '1', 2), makeMinion('enemy-2', 'ninja_acolyte', '1', 2)])] }));
        const loop = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'loop' } });
        const action = respondToPromptOption(loop.finalState, option => option.value?.cardUid === 'broadside', '额外打出齐射');
        const base = respondToPromptOption(action.finalState, option => option.value?.baseIndex === 0, '选择基地');
        const target = respondToPromptOption(base.finalState, option => option.value?.targetPlayerId === '1', '选择对手');
        expect(target.success, target.error).toBe(true);
        expect(target.finalState.core.players['0'].hand.map(card => card.uid)).not.toContain('draw');
        expect(getPromptSourceId(getFirstPrompt(target.finalState))).toBe('geeks_non_infinite_loop_return');
        const snapshot = JSON.parse(JSON.stringify(target.finalState));
        expect(getPromptHandlerData(getFirstPrompt(snapshot)).actionInteractionId).toBeUndefined();
        const returned = respondToPromptOption(snapshot, option => option.value?.returnToHand === takeBack, '选择齐射去向', '0');
        expect(returned.success, returned.error).toBe(true);
        expect(returned.finalState.core.players['0'].hand.map(card => card.uid)).toContain('draw');
        expect(returned.finalState.core.players['0'].hand.some(card => card.uid === 'broadside')).toBe(takeBack);
        expect(returned.finalState.core.players['0'].discard.some(card => card.uid === 'broadside')).toBe(!takeBack);
        expectNoPrompt(returned.finalState);
        const replayed = replayMatchStateEvents(SmashUpDomain, snapshot, returned.events);
        expect(replayed.core.players['0'].hand.map(card => card.uid).sort()).toEqual(takeBack ? ['broadside', 'draw'] : ['draw']);
        expect(replayed.core.players['0'].discard.some(card => card.uid === 'broadside')).toBe(!takeBack);
        expect(replayed.sys.resolution?.frames.filter(frame => frame.kind === 'smashup-destroy-batch') ?? []).toHaveLength(0);
    });

    it('核弹机器人子批次经过三次防止选择及 JSON 恢复，两个效果各触发一次', () => {
        const state = makeMatchState(makeState({ players: {
            '0': makePlayer('0', { hand: [makeCard('broadside', 'pirate_broadside', 'action', '0')], deck: [
                makeCard('draw-1', 'wizard_neophyte', 'minion', '0'), makeCard('draw-2', 'wizard_neophyte', 'minion', '0'),
                makeCard('draw-3', 'wizard_neophyte', 'minion', '0') ] }), '1': makePlayer('1'),
        }, bases: [makeBase('base_a', [
            makeMinion('host', 'diy_killers_jason', '0', 5, { attachedActions: [{ uid: 'box', defId: 'diy_killers_hell_puzzle_box', ownerId: '0' }] }),
            makeMinion('ally-1', 'ninja_acolyte', '0', 2), makeMinion('ally-2', 'ninja_acolyte', '0', 2),
            makeMinion('nuke', 'robot_nukebot', '1', 5, { tempPowerModifier: -3 }), makeMinion('victim', 'ninja_acolyte', '1', 2),
        ]), makeBase('base_b', [makeMinion('drone', 'giant_ant_drone', '0', 3, { powerCounters: 2 })])] }));
        const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'broadside' } });
        const base = respondToPromptOption(played.finalState, option => option.value?.baseIndex === 0, '选择基地');
        const target = respondToPromptOption(base.finalState, option => option.value?.targetPlayerId === '1', '选择对手');
        expect(target.success, target.error).toBe(true);
        const first = respondToPromptOption(target.finalState, option => option.value?.skip, '不防止第一个', '0');
        expect(first.success, first.error).toBe(true);
        const second = respondToPromptOption(JSON.parse(JSON.stringify(first.finalState)), option => option.value?.skip, '不防止第二个', '0');
        expect(second.success, second.error).toBe(true);
        const snapshot = JSON.parse(JSON.stringify(second.finalState));
        const third = respondToPromptOption(snapshot, option => option.value?.droneUid === 'drone', '防止第三个', '0');
        expect(third.success, third.error).toBe(true);
        expect(third.finalState.core.players['0'].hand.map(card => card.uid)).toEqual(['draw-1', 'draw-2']);
        expect(third.finalState.core.bases[0].minions.map(minion => minion.uid)).toEqual(['ally-2']);
        expect(third.finalState.sys.resolution?.frames.filter(frame => frame.kind === 'smashup-destroy-batch') ?? []).toHaveLength(0);
        expectNoPrompt(third.finalState);
        const replayed = replayMatchStateEvents(SmashUpDomain, snapshot, third.events);
        expect(replayed.core.players['0'].hand.map(card => card.uid)).toEqual(['draw-1', 'draw-2']);
        expect(replayed.sys.resolution?.frames.filter(frame => frame.kind === 'smashup-destroy-batch') ?? []).toHaveLength(0);
    });

    it('核弹机器人因齐射被消灭后，爆炸作为独立多目标效果各触发一次', () => {
        const state = makeMatchState(makeState({ players: {
            '0': makePlayer('0', { hand: [makeCard('broadside', 'pirate_broadside', 'action', '0')], deck: [
                makeCard('draw-1', 'wizard_neophyte', 'minion', '0'), makeCard('draw-2', 'wizard_neophyte', 'minion', '0'),
                makeCard('draw-3', 'wizard_neophyte', 'minion', '0'), makeCard('draw-4', 'wizard_neophyte', 'minion', '0') ] }),
            '1': makePlayer('1'),
        }, bases: [makeBase('base_a', [
            makeMinion('host', 'diy_killers_jason', '0', 5, { attachedActions: [{ uid: 'box', defId: 'diy_killers_hell_puzzle_box', ownerId: '0' }] }),
            makeMinion('ally-1', 'ninja_acolyte', '0', 2), makeMinion('ally-2', 'ninja_acolyte', '0', 2),
            makeMinion('nuke', 'robot_nukebot', '1', 5, { tempPowerModifier: -3 }), makeMinion('victim', 'ninja_acolyte', '1', 2),
        ])] }));
        const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'broadside' } });
        const base = respondToPromptOption(played.finalState, option => option.value?.baseIndex === 0, '选择基地');
        const resolved = respondToPromptOption(base.finalState, option => option.value?.targetPlayerId === '1', '选择对手');
        expect(resolved.success, resolved.error).toBe(true);
        expect(resolved.finalState.core.players['0'].hand.map(card => card.uid)).toEqual(['draw-1', 'draw-2']);
        expect(resolved.finalState.core.bases[0].minions).toHaveLength(0);
        expectNoPrompt(resolved.finalState);
    });

    it('两张魔盒各自见证同一批消灭，分别抽一张', () => {
        const state = makeMatchState(makeState({ players: {
            '0': makePlayer('0', { hand: [makeCard('broadside', 'pirate_broadside', 'action', '0')], deck: [
                makeCard('draw-1', 'wizard_neophyte', 'minion', '0'), makeCard('draw-2', 'wizard_neophyte', 'minion', '0'),
                makeCard('draw-3', 'wizard_neophyte', 'minion', '0') ] }),
            '1': makePlayer('1'),
        }, bases: [makeBase('base_a', [
            makeMinion('host-1', 'diy_killers_jason', '0', 5, { attachedActions: [{ uid: 'box-1', defId: 'diy_killers_hell_puzzle_box', ownerId: '0' }] }),
            makeMinion('host-2', 'diy_killers_jason', '0', 5, { attachedActions: [{ uid: 'box-2', defId: 'diy_killers_hell_puzzle_box', ownerId: '0' }] }),
            makeMinion('enemy-1', 'ninja_acolyte', '1', 2), makeMinion('enemy-2', 'ninja_acolyte', '1', 2),
        ])] }));
        const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'broadside' } });
        const base = respondToPromptOption(played.finalState, option => option.value?.baseIndex === 0, '选择基地');
        const resolved = respondToPromptOption(base.finalState, option => option.value?.targetPlayerId === '1', '选择对手');
        expect(resolved.success, resolved.error).toBe(true);
        const ordered = respondToPromptOption(resolved.finalState, option => option.value?.triggerId?.includes('box-1'), '选择首先结算的魔盒', '0');
        expect(ordered.success, ordered.error).toBe(true);
        expect(ordered.finalState.core.players['0'].hand.map(card => card.uid)).toEqual(['draw-1', 'draw-2']);
        expectNoPrompt(ordered.finalState);
    });

    it('同一时间戳的两次独立齐射具有不同批次身份', () => {
        const state = makeMatchState(makeState({
            players: {
                '0': makePlayer('0', { actionLimit: 2, hand: [makeCard('shot-1', 'pirate_broadside', 'action', '0'),
                    makeCard('shot-2', 'pirate_broadside', 'action', '0')] }),
                '1': makePlayer('1'),
            },
            bases: [0, 1].map(index => makeBase(`base_${index}`, [
                makeMinion(`ally-${index}`, 'pirate_buccaneer', '0', 4),
                makeMinion(`enemy-${index}-1`, 'ninja_acolyte', '1', 2),
                makeMinion(`enemy-${index}-2`, 'ninja_acolyte', '1', 2),
            ])),
        }));
        let current = state;
        const batches: Array<{ id: string; memberUids: string[] }> = [];
        for (const [cardUid, baseIndex] of [['shot-1', 0], ['shot-2', 1]] as const) {
            const played = runCommand(current, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid } });
            const base = respondToPromptOption(played.finalState, option => option.value?.baseIndex === baseIndex, '选择基地');
            const resolved = respondToPromptOption(base.finalState, option => option.value?.targetPlayerId === '1', '选择对手');
            expect(resolved.success, resolved.error).toBe(true);
            const events = resolved.events.filter(event => event.type === SU_EVENTS.MINION_DESTROYED);
            expect(events).toHaveLength(2);
            expect(events[0].payload.destroyBatch).toEqual(events[1].payload.destroyBatch);
            expect(events[0].payload.destroyBatch?.memberUids).toEqual([`enemy-${baseIndex}-1`, `enemy-${baseIndex}-2`]);
            batches.push(events[0].payload.destroyBatch!);
            current = resolved.finalState;
        }
        expect(batches[0].id).not.toBe(batches[1].id);
    });

    it('同批两个小鬼各自执行被消灭能力，魔盒只为该批抽一次', () => {
        const state = makeMatchState(makeState({
            players: {
                '0': makePlayer('0', { hand: [makeCard('broadside', 'pirate_broadside', 'action', '0'),
                    makeCard('hand-1', 'ninja_acolyte', 'minion', '0'), makeCard('hand-2', 'ninja_acolyte', 'minion', '0')],
                    deck: [makeCard('box-draw-1', 'wizard_neophyte', 'minion', '0'), makeCard('box-draw-2', 'wizard_neophyte', 'minion', '0')] }),
                '1': makePlayer('1', { deck: [makeCard('gremlin-draw-1', 'wizard_neophyte', 'minion', '1'),
                    makeCard('gremlin-draw-2', 'wizard_neophyte', 'minion', '1')] }),
            },
            bases: [makeBase('base_a', [makeMinion('host', 'diy_killers_jason', '0', 5, {
                attachedActions: [{ uid: 'box', defId: 'diy_killers_hell_puzzle_box', ownerId: '0' }],
            })]), makeBase('base_b', [makeMinion('ally', 'pirate_buccaneer', '0', 4), makeMinion('gremlin-1', 'trickster_gremlin', '1', 2),
                makeMinion('gremlin-2', 'trickster_gremlin', '1', 2)])],
        }));
        const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'broadside' } });
        const base = respondToPromptOption(played.finalState, option => option.value?.baseIndex === 1, '选择基地');
        const resolved = respondToPromptOption(base.finalState, option => option.value?.targetPlayerId === '1', '选择对手');
        expect(resolved.success, resolved.error).toBe(true);
        expect(resolved.finalState.core.players['1'].hand.map(card => card.uid)).toEqual(['gremlin-draw-1', 'gremlin-draw-2']);
        expect(resolved.finalState.core.players['0'].discard.filter(card => card.uid.startsWith('hand-'))).toHaveLength(2);
        expect(resolved.finalState.core.players['0'].hand.map(card => card.uid)).toEqual(['box-draw-1']);
    });

    it('两次独立行动各摧毁一个随从，应各抽一张牌', () => {
        const state = makeMatchState(makeState({
            players: {
                '0': makePlayer('0', {
                    actionLimit: 2,
                    hand: [makeCard('broadside-1', 'pirate_broadside', 'action', '0'), makeCard('broadside-2', 'pirate_broadside', 'action', '0')],
                    deck: [makeCard('draw-1', 'wizard_neophyte', 'minion', '0'), makeCard('draw-2', 'wizard_neophyte', 'minion', '0')],
                }),
                '1': makePlayer('1'),
            },
            bases: [
                makeBase('base_a', [makeMinion('host', 'diy_killers_jason', '0', 5, {
                    attachedActions: [{ uid: 'box', defId: 'diy_killers_hell_puzzle_box', ownerId: '0' }],
                })]),
                makeBase('base_b', [makeMinion('ally-1', 'pirate_buccaneer', '0', 4), makeMinion('enemy-1', 'ninja_acolyte', '1', 2)]),
                makeBase('base_c', [makeMinion('ally-2', 'pirate_buccaneer', '0', 4), makeMinion('enemy-2', 'ninja_acolyte', '1', 2)]),
            ],
        }));
        let current = state;
        for (const [cardUid, baseIndex] of [['broadside-1', 1], ['broadside-2', 2]] as const) {
            const played = runCommand(current, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid } });
            expect(played.success, played.error).toBe(true);
            const base = respondToPromptOption(played.finalState, option => option.value?.baseIndex === baseIndex, '选择被攻击基地');
            expect(base.success, base.error).toBe(true);
            const target = respondToPromptOption(base.finalState, option => option.value?.targetPlayerId === '1', '选择对手');
            expect(target.success, target.error).toBe(true);
            current = target.finalState;
        }
        expect(current.core.players['0'].hand.map(card => card.uid)).toEqual(['draw-1', 'draw-2']);
    });

    it('魔盒宿主与另一随从同时被摧毁时，魔盒仍见证该次摧毁并只抽一张', () => {
        const state = makeMatchState(makeState({
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('broadside', 'pirate_broadside', 'action', '0')],
                    deck: [makeCard('draw-1', 'wizard_neophyte', 'minion', '0'), makeCard('draw-2', 'wizard_neophyte', 'minion', '0')],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_a', [
                makeMinion('host', 'ninja_acolyte', '0', 2, { attachedActions: [{ uid: 'box', defId: 'diy_killers_hell_puzzle_box', ownerId: '0' }] }),
                makeMinion('ally', 'ninja_acolyte', '0', 2),
            ])],
        }));
        const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'broadside' } });
        expect(played.success, played.error).toBe(true);
        const base = respondToPromptOption(played.finalState, option => option.value?.baseIndex === 0, '选择基地');
        expect(base.success, base.error).toBe(true);
        const resolved = respondToPromptOption(base.finalState, option => option.value?.targetPlayerId === '0', '选择自己');
        expect(resolved.success, resolved.error).toBe(true);
        expect(resolved.finalState.core.bases[0].minions).toHaveLength(0);
        expect(resolved.finalState.core.players['0'].hand.map(card => card.uid)).toEqual(['draw-1']);
        expectNoPrompt(resolved.finalState);
    });

    it('另一个基地同一次效果摧毁两个随从，只抽一张牌', () => {
        const state = makeMatchState(makeState({
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('broadside', 'pirate_broadside', 'action', '0')],
                    deck: [makeCard('draw-1', 'wizard_neophyte', 'minion', '0'), makeCard('draw-2', 'wizard_neophyte', 'minion', '0')],
                }),
                '1': makePlayer('1'),
            },
            bases: [
                makeBase('base_a', [makeMinion('host', 'diy_killers_jason', '0', 5, {
                    attachedActions: [{ uid: 'box', defId: 'diy_killers_hell_puzzle_box', ownerId: '0' }],
                })]),
                makeBase('base_b', [
                    makeMinion('ally', 'pirate_buccaneer', '0', 4),
                    makeMinion('enemy-1', 'ninja_acolyte', '1', 2),
                    makeMinion('enemy-2', 'ninja_acolyte', '1', 2),
                ]),
            ],
        }));
        const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'broadside' } });
        expect(played.success, played.error).toBe(true);
        const base = respondToPromptOption(played.finalState, option => option.value?.baseIndex === 1, '选择被攻击基地');
        expect(base.success, base.error).toBe(true);
        const resolved = respondToPromptOption(base.finalState, option => option.value?.targetPlayerId === '1', '选择对手');
        expect(resolved.success, resolved.error).toBe(true);
        expect(resolved.finalState.core.players['1'].discard.map(card => card.uid).sort()).toEqual(['enemy-1', 'enemy-2']);
        expect(resolved.finalState.core.players['0'].hand.map(card => card.uid)).toEqual(['draw-1']);
        expectNoPrompt(resolved.finalState);
        expect(resolved.finalState.core.triggerQueue ?? []).toHaveLength(0);
    });
});

describe('同批摧毁的其他杀人狂装备', () => {
    it.each([
        ['爪子手套', 'diy_killers_clawed_glove', 'powerCounters'],
        ['大砍刀', 'diy_killers_machete', 'tempPowerModifier'],
    ] as const)('%s 对同时被摧毁的两个随从只触发一次', (_name, attachment, field) => {
        const state = makeMatchState(makeState({
            players: {
                '0': makePlayer('0', { hand: [makeCard('broadside', 'pirate_broadside', 'action', '0')] }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_a', [
                makeMinion('host', 'diy_killers_jason', '0', 5, {
                    attachedActions: [{ uid: 'weapon', defId: attachment, ownerId: '0' }],
                }),
                makeMinion('enemy-1', 'ninja_acolyte', '1', 2),
                makeMinion('enemy-2', 'ninja_acolyte', '1', 2),
            ])],
        }));
        const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'broadside' } });
        expect(played.success, played.error).toBe(true);
        const base = respondToPromptOption(played.finalState, option => option.value?.baseIndex === 0, '选择基地');
        expect(base.success, base.error).toBe(true);
        const resolved = respondToPromptOption(base.finalState, option => option.value?.targetPlayerId === '1', '选择对手');
        expect(resolved.success, resolved.error).toBe(true);
        expect(resolved.finalState.core.players['1'].discard.map(card => card.uid).sort()).toEqual(['enemy-1', 'enemy-2']);
        expect(resolved.finalState.core.bases[0].minions.find(minion => minion.uid === 'host')?.[field]).toBe(1);
    });
});

describe('同批摧毁经过雄蜂防止选择', () => {
    it('同时间戳两次独立齐射在荣誉之地各得一次胜利分', () => {
        const state = makeMatchState(makeState({ turnOrder: ['0', '1', '2'], players: {
            '0': makePlayer('0', { actionLimit: 2, hand: [makeCard('shot-1', 'pirate_broadside', 'action', '0'), makeCard('shot-2', 'pirate_broadside', 'action', '0')] }),
            '1': makePlayer('1'), '2': makePlayer('2'),
        }, bases: [makeBase('base_the_field_of_honor', [makeMinion('ally', 'pirate_buccaneer', '0', 4),
            makeMinion('a1', 'ninja_acolyte', '1', 2), makeMinion('a2', 'ninja_acolyte', '1', 2),
            makeMinion('b1', 'ninja_acolyte', '2', 2), makeMinion('b2', 'ninja_acolyte', '2', 2)])] }));
        let current = state;
        for (const [shot, victim, vp] of [['shot-1', '1', 1], ['shot-2', '2', 2]] as const) {
            const played = runCommand(current, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: shot } });
            const base = respondToPromptOption(played.finalState, option => option.value?.baseIndex === 0, '选择基地');
            const target = respondToPromptOption(base.finalState, option => option.value?.targetPlayerId === victim, '选择对手');
            expect(target.success, target.error).toBe(true);
            expect(target.finalState.core.players['0'].vp).toBe(vp);
            current = target.finalState;
        }
    });

    it('第一张坚持住离场后，同名第二张仍能替代同批另一个目标', () => {
        const state = makeMatchState(makeState({ players: {
            '0': makePlayer('0', { hand: [makeCard('broadside', 'pirate_broadside', 'action', '0')] }), '1': makePlayer('1'),
        }, bases: [makeBase('base_a', [makeMinion('ally', 'pirate_buccaneer', '0', 4),
            makeMinion('one', 'ninja_acolyte', '1', 2, { attachedActions: [{ uid: 'hang-1', defId: 'kitty_cats_hang_in_there', ownerId: '1' }] }),
            makeMinion('two', 'ninja_acolyte', '1', 2, { attachedActions: [{ uid: 'hang-2', defId: 'kitty_cats_hang_in_there', ownerId: '1' }] })]),
        makeBase('base_b', [])] }));
        const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'broadside' } });
        const base = respondToPromptOption(played.finalState, option => option.value?.baseIndex === 0, '选择基地');
        const target = respondToPromptOption(base.finalState, option => option.value?.targetPlayerId === '1', '选择对手');
        const first = respondToPromptOption(target.finalState, option => option.value?.baseIndex === 1, '第一张坚持住', '1');
        expect(first.success, first.error).toBe(true);
        const second = respondToPromptOption(JSON.parse(JSON.stringify(first.finalState)), option => option.value?.baseIndex === 1, '第二张坚持住', '1');
        expect(second.success, second.error).toBe(true);
        expect(second.finalState.core.bases[1].minions.map(minion => minion.uid).sort()).toEqual(['one', 'two']);
        expect(second.finalState.core.players['1'].discard.map(card => card.uid).sort()).toEqual(['hang-1', 'hang-2']);
        expectNoPrompt(second.finalState);
        expect(second.finalState.sys.resolution?.frames.some(frame => frame.kind === 'smashup-destroy-batch') ?? false).toBe(false);
    });

    it('坚持住移动替代与另一目标消灭完成后，再处理批次触发并支持回放', () => {
        const state = makeMatchState(makeState({ players: {
            '0': makePlayer('0', { hand: [makeCard('broadside', 'pirate_broadside', 'action', '0')], deck: [makeCard('draw', 'wizard_neophyte', 'minion', '0')] }),
            '1': makePlayer('1'),
        }, bases: [makeBase('base_a', [makeMinion('host', 'diy_killers_jason', '0', 5, {
            attachedActions: [{ uid: 'box', defId: 'diy_killers_hell_puzzle_box', ownerId: '0' }],
        }), makeMinion('saved', 'ninja_acolyte', '1', 2, { attachedActions: [
            { uid: 'hang', defId: 'kitty_cats_hang_in_there', ownerId: '1' },
        ] }), makeMinion('victim', 'ninja_acolyte', '1', 2)]), makeBase('base_b', [])] }));
        const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'broadside' } });
        const base = respondToPromptOption(played.finalState, option => option.value?.baseIndex === 0, '选择基地');
        const target = respondToPromptOption(base.finalState, option => option.value?.targetPlayerId === '1', '选择对手');
        expect(target.success, target.error).toBe(true);
        expect(target.finalState.core.players['0'].hand).toHaveLength(0);
        const before = JSON.parse(JSON.stringify(target.finalState));
        const moved = respondToPromptOption(before, option => option.value?.baseIndex === 1, '坚持住移动', '1');
        expect(moved.success, moved.error).toBe(true);
        expect(moved.finalState.core.bases[1].minions.some(minion => minion.uid === 'saved')).toBe(true);
        expect(moved.finalState.core.players['1'].discard.map(card => card.uid).sort()).toEqual(['hang', 'victim']);
        expect(moved.finalState.core.players['0'].hand.map(card => card.uid)).toEqual(['draw']);
        expectNoPrompt(moved.finalState);
        expect(moved.finalState.sys.resolution?.frames.some(frame => frame.kind === 'smashup-destroy-batch') ?? false).toBe(false);
        const replayed = replayMatchStateEvents(SmashUpDomain, before, moved.events);
        expect(replayed.core.players['0'].hand.map(card => card.uid)).toEqual(['draw']);
        expect(replayed.sys.resolution?.frames.some(frame => frame.kind === 'smashup-destroy-batch') ?? false).toBe(false);
    });

    it('荣誉之地在同批替代选择全部完成后仅给一次胜利分', () => {
        const state = makeMatchState(makeState({ players: {
            '0': makePlayer('0', { hand: [makeCard('broadside', 'pirate_broadside', 'action', '0')] }), '1': makePlayer('1'),
        }, bases: [makeBase('base_the_field_of_honor', [makeMinion('ally', 'pirate_buccaneer', '0', 4),
            makeMinion('enemy-1', 'ninja_acolyte', '1', 2), makeMinion('enemy-2', 'ninja_acolyte', '1', 2)]),
        makeBase('base_b', [makeMinion('drone', 'giant_ant_drone', '1', 3, { powerCounters: 2 })])] }));
        const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'broadside' } });
        const base = respondToPromptOption(played.finalState, option => option.value?.baseIndex === 0, '选择基地');
        const target = respondToPromptOption(base.finalState, option => option.value?.targetPlayerId === '1', '选择对手');
        const first = respondToPromptOption(target.finalState, option => option.value?.skip, '第一次让过', '1');
        expect(first.success, first.error).toBe(true);
        expect(first.finalState.core.players['0'].vp).toBe(0);
        const second = respondToPromptOption(JSON.parse(JSON.stringify(first.finalState)), option => option.value?.skip, '第二次让过', '1');
        expect(second.success, second.error).toBe(true);
        expect(second.finalState.core.players['0'].vp).toBe(1);
        expectNoPrompt(second.finalState);
    });

    it('海盗移动替代和另一目标的消灭共同完成后才触发魔盒，可从选择前快照回放', () => {
        const state = makeMatchState(makeState({ players: {
            '0': makePlayer('0', { hand: [makeCard('broadside', 'pirate_broadside', 'action', '0')], deck: [makeCard('draw', 'wizard_neophyte', 'minion', '0')] }),
            '1': makePlayer('1'),
        }, bases: [makeBase('base_a', [makeMinion('host', 'diy_killers_jason', '0', 5, {
            attachedActions: [{ uid: 'box', defId: 'diy_killers_hell_puzzle_box', ownerId: '0' }],
        }), makeMinion('buccaneer', 'pirate_buccaneer', '1', 2), makeMinion('victim', 'ninja_acolyte', '1', 2)]),
        makeBase('base_b', [])] }));
        const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'broadside' } });
        const base = respondToPromptOption(played.finalState, option => option.value?.baseIndex === 0, '选择基地');
        const target = respondToPromptOption(base.finalState, option => option.value?.targetPlayerId === '1', '选择对手');
        expect(target.success, target.error).toBe(true);
        expect(target.finalState.core.players['0'].hand).toHaveLength(0);
        const before = JSON.parse(JSON.stringify(target.finalState));
        const moved = respondToPromptOption(before, option => option.value?.toBaseIndex === 1, '海盗移动', '1');
        expect(moved.success, moved.error).toBe(true);
        expect(moved.finalState.core.bases[1].minions.some(minion => minion.uid === 'buccaneer')).toBe(true);
        expect(moved.finalState.core.players['1'].discard.map(card => card.uid)).toEqual(['victim']);
        expect(moved.finalState.core.players['0'].hand.map(card => card.uid)).toEqual(['draw']);
        expectNoPrompt(moved.finalState);
        expect(moved.finalState.sys.resolution?.frames.some(frame => frame.kind === 'smashup-destroy-batch') ?? false).toBe(false);
        const replayed = replayMatchStateEvents(SmashUpDomain, before, moved.events);
        expect(replayed.core.players['0'].hand.map(card => card.uid)).toEqual(['draw']);
        expect(replayed.sys.resolution?.frames.some(frame => frame.kind === 'smashup-destroy-batch') ?? false).toBe(false);
    });

    it('同批两个科学小怪蛋的正文选择依次恢复并各执行一次', () => {
        const state = makeMatchState(makeState({ players: {
            '0': makePlayer('0', { hand: [makeCard('broadside', 'pirate_broadside', 'action', '0')] }), '1': makePlayer('1'),
        }, bases: [makeBase('base_a', [makeMinion('ally', 'pirate_buccaneer', '0', 4),
            makeMinion('igor-1', 'frankenstein_igor', '1', 2), makeMinion('igor-2', 'frankenstein_igor', '1', 2)]),
        makeBase('base_b', [makeMinion('recipient-1', 'diy_killers_jason', '1', 5), makeMinion('recipient-2', 'diy_killers_jason', '1', 5)])] }));
        const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'broadside' } });
        const base = respondToPromptOption(played.finalState, option => option.value?.baseIndex === 0, '选择基地');
        const target = respondToPromptOption(base.finalState, option => option.value?.targetPlayerId === '1', '选择对手');
        expect(target.success, target.error).toBe(true);
        const first = respondToPromptOption(JSON.parse(JSON.stringify(target.finalState)), option => option.value?.minionUid === 'recipient-1', '第一次放置', '1');
        expect(first.success, first.error).toBe(true);
        const second = respondToPromptOption(JSON.parse(JSON.stringify(first.finalState)), option => option.value?.minionUid === 'recipient-2', '第二次放置', '1');
        expect(second.success, second.error).toBe(true);
        expect(second.finalState.core.bases[1].minions.map(minion => minion.powerCounters)).toEqual([1, 1]);
        expect(second.finalState.sys.resolution?.frames.some(frame => frame.kind === 'smashup-destroy-batch') ?? false).toBe(false);
        expectNoPrompt(second.finalState);
        const replayed = replayMatchStateEvents(SmashUpDomain, JSON.parse(JSON.stringify(first.finalState)), second.events);
        expect(replayed.core.bases[1].minions.map(minion => minion.powerCounters)).toEqual([1, 1]);
        expect(replayed.sys.resolution?.frames.some(frame => frame.kind === 'smashup-destroy-batch') ?? false).toBe(false);
    });

    it('同批第二个目标尚待防止选择时，第一个小鬼的被消灭能力尚不执行', () => {
        const state = makeMatchState(makeState({ players: {
            '0': makePlayer('0', { hand: [makeCard('broadside', 'pirate_broadside', 'action', '0'), makeCard('hand-1', 'ninja_acolyte', 'minion', '0')] }),
            '1': makePlayer('1', { deck: [makeCard('draw-1', 'wizard_neophyte', 'minion', '1'), makeCard('draw-2', 'wizard_neophyte', 'minion', '1')] }),
        }, bases: [makeBase('base_a', [makeMinion('ally', 'pirate_buccaneer', '0', 4),
            makeMinion('g1', 'trickster_gremlin', '1', 2), makeMinion('g2', 'trickster_gremlin', '1', 2)]),
        makeBase('base_b', [makeMinion('drone', 'giant_ant_drone', '1', 3, { powerCounters: 2 })])] }));
        const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'broadside' } });
        const base = respondToPromptOption(played.finalState, option => option.value?.baseIndex === 0, '选择基地');
        const target = respondToPromptOption(base.finalState, option => option.value?.targetPlayerId === '1', '选择对手');
        const first = respondToPromptOption(target.finalState, option => option.value?.skip, '第一次让过', '1');
        expect(first.success, first.error).toBe(true);
        expect(first.finalState.core.players['1'].hand).toHaveLength(0);
        const second = respondToPromptOption(JSON.parse(JSON.stringify(first.finalState)), option => option.value?.skip, '第二次让过', '1');
        expect(second.success, second.error).toBe(true);
        expect(second.finalState.core.players['1'].hand.map(card => card.uid)).toEqual(['draw-1', 'draw-2']);
    });

    it('雄蜂与九命之屋依次让过时，批次身份跨每次 JSON 恢复保留', () => {
        const state = makeMatchState(makeState({
            players: { '0': makePlayer('0', { hand: [makeCard('broadside', 'pirate_broadside', 'action', '0')] }), '1': makePlayer('1') },
            bases: [makeBase('base_a', [makeMinion('ally', 'pirate_buccaneer', '0', 4),
                makeMinion('enemy-1', 'ninja_acolyte', '1', 2), makeMinion('enemy-2', 'ninja_acolyte', '1', 2)]),
            makeBase('base_b', [makeMinion('drone', 'giant_ant_drone', '1', 3, { powerCounters: 2 })]),
            makeBase('base_house_of_nine_lives', [])],
        }));
        const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'broadside' } });
        const base = respondToPromptOption(played.finalState, option => option.value?.baseIndex === 0, '选择基地');
        const target = respondToPromptOption(base.finalState, option => option.value?.targetPlayerId === '1', '选择对手');
        let current = target.finalState;
        const destroyed: string[] = [];
        for (let step = 0; step < 4; step++) {
            const source = getPromptSourceId(getFirstPrompt(current));
            const response = respondToPromptOption(JSON.parse(JSON.stringify(current)),
                option => source === 'giant_ant_drone_prevent_destroy' ? option.value?.skip : option.value?.move === false,
                '让过替代效果', '1');
            expect(response.success, response.error).toBe(true);
            for (const event of response.events) if (event.type === SU_EVENTS.MINION_DESTROYED) {
                expect(event.payload.destroyBatch).toEqual({ id: 'broadside:0:0:1:destroy:pirate_broadside', memberUids: ['enemy-1', 'enemy-2'] });
                destroyed.push(event.payload.minionUid);
            }
            current = response.finalState;
        }
        expect(destroyed.sort()).toEqual(['enemy-1', 'enemy-2']);
        expectNoPrompt(current);
    });

    it.each([
        ['两次都不防止', false, false, 2],
        ['只防止第一次', true, false, 1],
        ['只防止第二次', false, true, 1],
        ['两次都防止', true, true, 0],
    ])('%s 并经过 JSON 恢复时，地狱魔盒按批次触发', (_name, preventFirst, preventSecond, expectedDestroyed) => {
        const state = makeMatchState(makeState({
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('broadside', 'pirate_broadside', 'action', '0')],
                    deck: [makeCard('draw-1', 'wizard_neophyte', 'minion', '0'), makeCard('draw-2', 'wizard_neophyte', 'minion', '0')],
                }),
                '1': makePlayer('1'),
            },
            bases: [
                makeBase('base_a', [makeMinion('host', 'diy_killers_jason', '0', 5, {
                    attachedActions: [{ uid: 'box', defId: 'diy_killers_hell_puzzle_box', ownerId: '0' }],
                })]),
                makeBase('base_b', [
                    makeMinion('ally', 'pirate_buccaneer', '0', 4),
                    makeMinion('enemy-1', 'ninja_acolyte', '1', 2),
                    makeMinion('enemy-2', 'ninja_acolyte', '1', 2),
                ]),
                makeBase('base_c', [makeMinion('drone', 'giant_ant_drone', '1', 3, { powerCounters: 2 })]),
            ],
        }));
        const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'broadside' } });
        expect(played.success, played.error).toBe(true);
        const base = respondToPromptOption(played.finalState, option => option.value?.baseIndex === 1, '选择被攻击基地');
        expect(base.success, base.error).toBe(true);
        const target = respondToPromptOption(base.finalState, option => option.value?.targetPlayerId === '1', '选择对手');
        expect(target.success, target.error).toBe(true);
        const first = respondToPromptOption(target.finalState, option => preventFirst ? option.value?.droneUid === 'drone' : option.value?.skip, '第一次防止选择', '1');
        expect(first.success, first.error).toBe(true);
        if (!preventFirst) expect(first.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.MINION_DESTROYED,
            payload: expect.objectContaining({ minionUid: 'enemy-1', sourcePlayerId: '0', sourceDefId: 'pirate_broadside', sourceControllerId: '0', sourceKind: 'action',
                destroyBatch: { id: 'broadside:0:0:1:destroy:pirate_broadside', memberUids: ['enemy-1', 'enemy-2'] } }),
        }));
        if (!preventFirst) expect(first.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.TRIGGER_QUEUED,
            payload: expect.objectContaining({ triggers: expect.arrayContaining([expect.objectContaining({
                sourceCardUid: 'box', destroyBatchCardinality: 'oncePerBatch',
                actionEffectOrigin: expect.objectContaining({ instanceId: 'broadside:0:0:1' }),
                destroyBatch: { id: 'broadside:0:0:1:destroy:pirate_broadside', memberUids: ['enemy-1', 'enemy-2'] },
            })]) }),
        }));
        expect(first.finalState.core.players['0'].hand).toHaveLength(0);
        const restored = JSON.parse(JSON.stringify(first.finalState)) as typeof first.finalState;
        const second = respondToPromptOption(restored, option => preventSecond ? option.value?.droneUid === 'drone' : option.value?.skip, '第二次防止选择', '1');
        expect(second.success, second.error).toBe(true);
        if (!preventSecond) expect(second.events).toContainEqual(expect.objectContaining({ type: SU_EVENTS.MINION_DESTROYED,
            payload: expect.objectContaining({ minionUid: 'enemy-2', destroyBatch: {
                id: 'broadside:0:0:1:destroy:pirate_broadside', memberUids: ['enemy-1', 'enemy-2'],
            } }) }));
        expect(second.finalState.core.players['1'].discard.filter(card => card.uid.startsWith('enemy-'))).toHaveLength(expectedDestroyed);
        expect(second.finalState.core.players['0'].hand.map(card => card.uid)).toEqual(expectedDestroyed ? ['draw-1'] : []);
        expect(second.finalState.sys.resolution?.frames.some(frame => frame.kind === 'smashup-destroy-batch') ?? false).toBe(false);
        const replayed = replayMatchStateEvents(SmashUpDomain, restored, second.events);
        expect(replayed.core.players['0'].hand.map(card => card.uid)).toEqual(expectedDestroyed ? ['draw-1'] : []);
        expect(replayed.sys.resolution?.frames.some(frame => frame.kind === 'smashup-destroy-batch') ?? false).toBe(false);
        expectNoPrompt(second.finalState);
    });
});
