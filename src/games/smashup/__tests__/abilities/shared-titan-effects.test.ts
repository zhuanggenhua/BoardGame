import { beforeAll, expect, it } from 'vitest';
import { initAllAbilities } from '../../abilities';
import { getTitanDef } from '../../data/cards';
import { SU_COMMANDS } from '../../domain/types';
import { isMinionProtected } from '../../domain/ongoingEffects';
import { getPlayerEffectivePowerOnBase } from '../../domain/ongoingModifiers';
import { getOptionalSimpleChoicePrompt, getPromptOptions, makeBase, makeCard, makeMatchState, makeMinion, makePlayer, makeState, respondToPrompt } from '../helpers';
import { runCommand } from '../testRunner';

beforeAll(() => initAllAbilities());

function start(id: string, count: number) {
    const def = getTitanDef(id)!;
    const base = makeBase('base_the_jungle', Array.from({ length: count }, (_, i) => makeMinion('own-' + i, 'dino_king_rex', '0', 7)));
    return makeState({
        players: {
            '0': makePlayer('0', { deck: [makeCard('draw', 'robot_warbot', 'minion', '0')] }),
            '1': makePlayer('1'),
        },
        bases: [base, makeBase('base_b', [])],
        madnessDeck: Array(10).fill('special_madness'),
        titans: [{ uid: 't', defId: id, faction: def.faction, ownerId: '0', controllerId: '0', powerCounters: 0, talentUsed: false, location: { zone: 'setaside' } }],
    });
}

function enter(core: ReturnType<typeof start>, legal = true) {
    const id = core.titans![0].defId;
    const command = { type: SU_COMMANDS.ACTIVATE_SPECIAL, playerId: '0', payload: { titanUid: 't', baseIndex: 0 } } as const;
    let result = runCommand(makeMatchState(core), command);
    expect(result.success, id + ' ' + result.error).toBe(legal);
    if (!legal) {
        expect(result.finalState.core.titans![0].location.zone).toBe('setaside');
        return core;
    }
    const prompt = getOptionalSimpleChoicePrompt(result.finalState);
    if (prompt) {
        const selected = getPromptOptions(prompt).find(o => o.value?.baseIndex === 0);
        if (!selected) throw new Error(id + ' ' + prompt.sourceId);
        result = respondToPrompt(result.finalState, selected.id, '0');
        expect(result.success, result.error).toBe(true);
    }
    const after = result.finalState.core;
    expect(after.titans![0].location, id).toMatchObject({ zone: 'base', baseIndex: 0 });
    return after;
}

it('替代通常随从时按目标基地的己方人数验资格，并扣除通常额度', () => {
    for (const id of ['magical_girls_walking_castle', 'mega_troopers_megabot']) {
        const required = id.startsWith('mega') ? 3 : 2;
        enter(start(id, required - 1), false);
        const after = enter(start(id, required));
        expect(after.players['0'].minionsPlayed, id).toBe(1);
        if (required === 2) expect(isMinionProtected(after, after.bases[0].minions[0], 0, '1', 'destroy')).toBe(true);
        else expect(getPlayerEffectivePowerOnBase(after, after.bases[0], 0, '0')).toBe(24);
    }
});

it('空基地才可替代通常随从进场，敌方随从也会阻止进场', () => {
    for (const id of ['explorers_very_large_boulder', 'tricksters_big_funny_giant']) {
        const occupied = start(id, 0);
        occupied.bases[0].minions.push(makeMinion('other', 'robot_zapbot', '1', 2));
        enter(occupied, false);
        expect(enter(start(id, 0)).players['0'].minionsPlayed, id).toBe(1);
    }
});

it('同一基地两个同名随从才能召唤达贡，并按同名随从数量加力', () => {
    const id = 'innsmouth_dagon';
    enter(start(id, 1), false);
    const after = enter(start(id, 2));
    expect(getPlayerEffectivePowerOnBase(after, after.bases[0], 0, '0')).toBe(16);
});

it('己方控制三个五力量以上随从才可打出手套', () => {
    const id = 'superheroes_the_everything_glove';
    enter(start(id, 2), false);
    const after = enter(start(id, 3));
    expect(isMinionProtected(after, after.bases[0].minions[1], 0, '1', 'affect')).toBe(true);
});

it('无手牌时可以进场并获得五点基地力量', () => {
    const id = 'ghosts_creampuff_man';
    const blocked = start(id, 0);
    blocked.players['0'].hand.push(makeCard('extra', 'robot_warbot', 'minion', '0'));
    enter(blocked, false);
    const after = enter(start(id, 0));
    expect(getPlayerEffectivePowerOnBase(after, after.bases[0], 0, '0')).toBe(5);
});

it('按本回合已打牌数或已移动随从次数判断，不消耗通常随从额度', () => {
    for (const id of ['wizards_arcane_protector', 'tornados_category_5']) {
        const setup = (n: number) => ({ ...start(id, 0), ...(id.startsWith('wizards') ? { cardsPlayedThisTurn: n } : { minionMovesThisTurnByPlayer: { '0': n } }) });
        const required = id.startsWith('wizards') ? 5 : 2;
        enter(setup(required - 1), false);
        expect(enter(setup(required)).players['0'].minionsPlayed, id).toBe(0);
    }
});

it('需要至少两个被别人控制的己方随从，按拥有者计数', () => {
    const id = 'ignobles_the_hill_that_strolls';
    const core = start(id, 2);
    core.bases[0].minions[0].controller = '1';
    enter(core, false);
    core.bases[0].minions[1].controller = '1';
    enter(core);
});

it('克苏鲁替代通常行动时在有己方随从的基地打出并抓两张疯狂牌', () => {
    const id = 'cthulhu_cthulhu_titan';
    enter(start(id, 0), false);
    const core = enter(start(id, 1));
    expect(core.players['0'].actionsPlayed).toBe(1);
    expect(core.players['0'].hand.filter(c => c.defId === 'special_madness')).toHaveLength(2);
    expect(core.madnessDeck).toHaveLength(8);
});

it('哥吉拉需要目标基地至少两张己方行动，进场替代通常随从', () => {
    const id = 'kaiju_gorgodzolla';
    const core = start(id, 0);
    core.bases[0].ongoingActions = [{ uid: 'first', ownerId: '0', defId: 'alien_jammed_signal' }];
    enter(core, false);
    core.bases[0].ongoingActions.push({ uid: 'second', ownerId: '0', defId: 'alien_jammed_signal' });
    expect(enter(core).players['0'].minionsPlayed).toBe(1);
});

it('两处基地领先才可把巨狼之灵打到其中一处', () => {
    const id = 'werewolves_great_wolf_spirit';
    const core = start(id, 1);
    enter(core, false);
    core.bases[1].minions.push(makeMinion('other', 'robot_zapbot', '0', 2));
    enter(core);
});
