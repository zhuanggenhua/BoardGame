import { reduceTurnStartedEvent, reduceTurnEndedEvent } from '../../domain/reduce';
import { buildValidatedMoveEvents } from '../../domain/abilityHelpers';
import { beforeAll, expect, it } from 'vitest';
import { initAllAbilities } from '../../abilities';
import { getCardDef } from '../../data/cards';
import { getPlayerEffectivePowerOnBase, getEffectiveBreakpoint, getEffectivePower } from '../../domain/ongoingModifiers';
import { isCardSuppressed, isMinionProtected } from '../../domain/ongoingEffects';
import { SU_COMMANDS, SU_EVENTS } from '../../domain/types';
import { getOptionalSimpleChoicePrompt, getPromptOption, makeBase, makeMatchState, makeMinion, makePlayer, makeState, respondToPrompt } from '../helpers';
import { runCommand } from '../testRunner';

beforeAll(() => initAllAbilities());

function startTurn(core: ReturnType<typeof makeState>, playerId: string) {
    const ended = reduceTurnEndedEvent(core, { type: SU_EVENTS.TURN_ENDED, timestamp: 99,
        payload: { playerId: core.turnOrder[core.currentPlayerIndex], nextPlayerIndex: core.turnOrder.indexOf(playerId) } });
    return reduceTurnStartedEvent(ended, { type: SU_EVENTS.TURN_STARTED,
        payload: { playerId, turnNumber: core.turnNumber + 1 }, timestamp: 100 });
}

function fixture(id: string) {
    const def = getCardDef(id);
    if (!def) throw new Error(id);
    const source = { uid: 'action', defId: id, ownerId: '0' };
    const host = def.type === 'minion'
        ? makeMinion('host', id, '0', def.power)
        : makeMinion('host', 'dino_king_rex', '0', 7);
    const base = makeBase('base_the_jungle', [host, makeMinion('friend', 'dino_king_rex', '0', 7), makeMinion('enemy', 'dino_king_rex', '1', 7)]);
    if (def.type === 'action') {
        if (def.ongoingTarget !== 'minion' && !['teddy_bears_cuddle', 'werewolf_leader_of_the_pack'].includes(id)) base.ongoingActions = [source];
        else host.attachedActions = [source];
    }
    return makeState({
        players: { '0': makePlayer('0'), '1': makePlayer('1') },
        bases: [base, makeBase('base_b', [makeMinion('far', 'robot_warbot', '0', 4)])],
    });
}

function talent(id: string, choices: string[] = []) {
    const core = fixture(id);
    if (id === 'werewolf_leader_of_the_pack') core.bases[0].minions[0].powerCounters = 1;
    const source = getCardDef(id)?.type === 'minion' ? { minionUid: 'host' } : { ongoingCardUid: 'action' };
    const command = { type: SU_COMMANDS.USE_TALENT, playerId: '0', payload: { ...source, baseIndex: 0 } } as const;
    let result = runCommand(makeMatchState(core), command);
    expect(result.success, id + ' ' + result.error).toBe(true);
    for (const key of choices) {
        const prompt = getOptionalSimpleChoicePrompt(result.finalState);
        if (!prompt) break;
        const option = getPromptOption(prompt, o => o.value?.minionUid === key || o.value?.baseIndex === Number(key) || o.id === key, id);
        result = respondToPrompt(result.finalState, option.id, '0');
        expect(result.success, id + ' ' + result.error).toBe(true);
    }
    expect(getOptionalSimpleChoicePrompt(result.finalState), id).toBeFalsy();
    return result.finalState.core;
}

it('同基地高力量友军提供一点力量，不计算自身、敌人和异地随从', () => {
    const core = fixture('round_table_knights_gawain');
    const host = core.bases[0].minions[0];
    expect(getEffectivePower(core, host, 0)).toBe(host.basePower + 1);
});

it('有附着时获得两点力量，多张附着不叠加', () => {
    for (const id of ['polynesian_voyagers_tiki', 'luchadors_flor_loca_pod']) {
        const core = fixture(id);
        const host = core.bases[0].minions[0];
        const target = id.startsWith('luchadors') ? core.bases[0].minions[2] : host;
        expect(getEffectivePower(core, host, 0), id).toBe(host.basePower);
        target.attachedActions = ['a', 'b'].map(uid => ({ uid, ownerId: '0', defId: 'test_action' }));
        expect(getEffectivePower({ ...core }, host, 0), id).toBe(host.basePower + 2);
    }
});

it('装甲剑龙需先发动天赋，且只在别人回合加二', () => {
    const core = fixture('dino_armor_stego_pod');
    const host = core.bases[0].minions[0];
    expect(getEffectivePower(core, host, 0)).toBe(host.basePower);
    expect(getEffectivePower({ ...core, currentPlayerIndex: 1 }, host, 0)).toBe(host.basePower);
    const active = talent('dino_armor_stego_pod');
    const other = startTurn(active, '1');
    expect(getEffectivePower(other, other.bases[0].minions[0], 0)).toBe(host.basePower + 2);
    const again = startTurn(startTurn(other, '0'), '1');
    expect(getEffectivePower(again, again.bases[0].minions[0], 0)).toBe(host.basePower);
});

it('己方随从在本基地受对手消灭保护，敌方不受保护', () => {
    for (const id of ['superheroes_awesome_guy_pod', 'kaiju_the_folly_of_men', 'kaiju_the_folly_of_men_pod', 'grannies_dont_mess_with_my_babies']) {
        const core = fixture(id);
        const [, friend, enemy] = core.bases[0].minions;
        expect(isMinionProtected(core, friend, 0, '1', 'destroy'), id).toBe(true);
        expect(isMinionProtected(core, enemy, 0, '0', 'destroy'), id).toBe(false);
        if (id.startsWith('kaiju')) {
            expect(getPlayerEffectivePowerOnBase(core, core.bases[0], 0, '0'), id).toBe(16);
            expect(isMinionProtected(core, friend, 0, '1', 'move'), id).toBe(false);
        }
    }
});

it('石像免疫其他玩家移动，但可以自己移动', () => {
    const core = fixture('polynesian_voyagers_moai');
    const host = core.bases[0].minions[0];
    const allowed = (sourcePlayerId: string) => buildValidatedMoveEvents(core, {
        minionUid: host.uid, minionDefId: host.defId, fromBaseIndex: 0, toBaseIndex: 1, now: 1, reason: 'test', sourcePlayerId,
    }).some(e => e.type === 'su:minion_moved');
    expect(allowed('1')).toBe(false);
    expect(allowed('0')).toBe(true);
    const other = makeMinion('other', 'robot_zapbot', '1', 2);
    core.bases[1].minions.push(other);
    const incoming = (sourcePlayerId: string) => buildValidatedMoveEvents(core, {
        minionUid: other.uid, minionDefId: other.defId, fromBaseIndex: 1, toBaseIndex: 0, now: 2, reason: 'test', sourcePlayerId,
    }).some(e => e.type === SU_EVENTS.MINION_MOVED);
    expect(incoming('1')).toBe(false);
    expect(incoming('0')).toBe(true);
});

it('拥抱只取消宿主能力', () => {
    const core = fixture('teddy_bears_cuddle');
    expect(isCardSuppressed(core, 'host')).toBe(true);
    expect(isCardSuppressed(core, 'friend')).toBe(false);
});

it('创世发动前免疫消灭，发动后加二并暂时失去保护直到下回合开始', () => {
    const id = 'changerbots_bruiser';
    const before = fixture(id);
    expect(isMinionProtected(before, before.bases[0].minions[0], 0, '1', 'destroy')).toBe(true);
    const core = talent(id);
    const host = core.bases[0].minions[0];
    expect(getEffectivePower(core, host, 0)).toBe(host.basePower + 2);
    expect(isMinionProtected(core, host, 0, '1', 'destroy')).toBe(false);
    expect(core.timedPowerModifiers).toMatchObject([{ minionUid: 'host', amount: 2, expiresOnPlayerId: '0' }]);
    const next = startTurn(core, '1');
    expect(getEffectivePower(next, next.bases[0].minions[0], 0)).toBe(host.basePower + 2);
    expect(isCardSuppressed(next, 'host')).toBe(true);
    const own = startTurn(next, '0');
    expect(getEffectivePower(own, own.bases[0].minions[0], 0)).toBe(host.basePower);
    expect(isMinionProtected(own, own.bases[0].minions[0], 0, '1', 'destroy')).toBe(true);
});

it('触动为宿主加三并取消其余能力至回合结束', () => {
    const core = talent('changerbots_the_touch');
    expect(getEffectivePower(core, core.bases[0].minions[0], 0)).toBe(10);
    expect(core.suppressedCardUidsUntilTurnEnd).toContain('host');
    const other = startTurn(core, '1');
    expect(isCardSuppressed(other, 'host')).toBe(false);
    expect(getEffectivePower(other, other.bases[0].minions[0], 0)).toBe(7);
});

it('飞行组件与海洋纹身移动所附随从，各自结算临时减力或永久标记', () => {
    for (const id of ['changerbots_flighterizer', 'polynesian_voyagers_ocean_tattoo']) {
        const core = talent(id, ['1']);
        const host = core.bases[1].minions.find(m => m.uid === 'host');
        expect(host, id).toMatchObject(id.startsWith('changerbots') ? { tempPowerModifier: -1 } : { powerCounters: 1 });
    }
});

it('基地行动天赋按本基地随从总数降低临界点', () => {
    const core = talent('sinister_six_pressure_from_all_sides');
    expect(getEffectiveBreakpoint(core, 0)).toBe(9);
});

it('宿主力量最高时可以额外打出行动', () => {
    const core = talent('werewolf_leader_of_the_pack');
    expect(core.players['0'].actionLimit).toBe(2);
});

it('基地移动天赋可以选择异地随从移入', () => {
    for (const id of ['huluwawa_pangolin', 'steampunk_zeppelin_pod']) {
        const core = talent(id, ['far', '0']);
        expect(core.bases[0].minions.map(m => m.uid), id).toContain('far');
    }
});
