import { beforeAll, expect, it } from 'vitest';
import { initAllAbilities } from '../../abilities';
import { getCardDef } from '../../data/cards';
import { getEffectivePower } from '../../domain/ongoingModifiers';
import { isMinionProtected } from '../../domain/ongoingEffects';
import { SU_COMMANDS } from '../../domain/types';
import { expectNoPrompt, getOptionalSimpleChoicePrompt, getPromptOption, makeBase, makeCard, makeMatchState, makeMinion, makePlayer, makeState, respondToPrompt } from '../helpers';
import { runCommand } from '../testRunner';

beforeAll(() => initAllAbilities());

function board(id: string) {
    const def = getCardDef(id);
    if (!def) throw new Error(id);
    const host = def.type === 'minion'
        ? makeMinion('host', id, '0', def.power)
        : makeMinion('host', 'dino_king_rex', '0', 7, { attachedActions: [{ uid: 'attached', defId: id, ownerId: '0' }] });
    return makeState({
        players: {
            '0': makePlayer('0', { deck: [makeCard('top', 'dino_king_rex', 'minion', '0')] }),
            '1': makePlayer('1'),
        },
        bases: [
            makeBase('base_the_jungle', [host, makeMinion('friend', 'robot_warbot', '0', 4), makeMinion('enemy', 'robot_zapbot', '1', 2)]),
            makeBase('base_b', [makeMinion('remote', 'dino_king_rex', '0', 7)]),
        ],
    });
}

function activate(id: string, target?: string) {
    const state = makeMatchState(board(id));
    const source = getCardDef(id)?.type === 'minion' ? { minionUid: 'host' } : { ongoingCardUid: 'attached' };
    const command = { type: SU_COMMANDS.USE_TALENT, playerId: '0', payload: { ...source, baseIndex: 0 } } as const;
    let result = runCommand(state, command);
    expect(result.success, id + ' ' + result.error).toBe(true);
    const prompt = getOptionalSimpleChoicePrompt(result.finalState);
    if (prompt) {
        const option = getPromptOption(prompt, o => target === 'move' ? o.value?.baseIndex === 1 : o.value?.minionUid === target, id);
        result = respondToPrompt(result.finalState, option.id, '0');
        expect(result.success, id + ' ' + result.error).toBe(true);
    }
    expectNoPrompt(result.finalState);
    expect(runCommand(result.finalState, command).success, id).toBe(false);
    return result.finalState.core;
}

it('附着与随从天赋各自授予一次额外行动', () => {
    for (const id of ['kree_relentless_attack', 'kree_relentless_attack_pod', 'wizard_archmage_pod', 'changerbots_solarshout']) {
        const core = activate(id);
        expect(core.players['0'].actionLimit, id).toBe(2);
        if (id === 'changerbots_solarshout') expect(core.bases[0].minions[0].tempPowerModifier).toBe(-2);
    }
});

it('自身临时加力与强化另一个己方随从的天赋按目标分别结算', () => {
    for (const id of ['werewolf_teenage_wolf', 'werewolf_teenage_wolf_pod']) {
        const core = activate(id);
        expect(core.bases[0].minions[0].tempPowerModifier, id).toBe(1);
    }
    expect(activate('changerbots_leader_two', 'friend').bases[0].minions[1].tempPowerModifier).toBe(2);
});

it('博士天赋给另一己方随从一枚指示物', () => {
    for (const id of ['frankenstein_herr_doktor', 'frankenstein_herr_doktor_pod']) {
        expect(activate(id, 'friend').bases[0].minions.map(m => m.powerCounters ?? 0), id).toEqual([0, 1, 0]);
    }
});

it('杏子天赋消灭同基地力量为二的对手随从', () => {
    for (const id of ['princesses_apricot', 'princesses_apricot_pod']) {
        expect(activate(id, 'enemy').players['1'].discard.map(c => c.uid), id).toEqual(['enemy']);
    }
});

it('移动自身天赋须离开原基地且仅到达所选基地一次', () => {
    for (const id of ['ultimates_spectrum', 'ultimates_spectrum_pod', 'changerbots_huffie']) {
        const core = activate(id, 'move');
        expect(core.bases[0].minions.some(m => m.uid === 'host')).toBe(false);
        const moved = core.bases[1].minions.filter(m => m.uid === 'host');
        expect(moved, id).toHaveLength(1);
        if (id === 'changerbots_huffie') expect(moved[0].tempPowerModifier).toBe(-1);
    }
});

it('月光照耀与彩虹的抓牌天赋在条件满足时抽取顶牌', () => {
    for (const id of ['werewolf_moontouched', 'werewolf_moontouched_pod', 'mythic_horses_rainbow_pod']) {
        expect(activate(id).players['0'].hand.map(c => c.uid), id).toEqual(['top']);
    }
});

it('防止摧毁只保护宿主', () => {
    for (const id of ['werewolf_unstoppable', 'werewolf_unstoppable_pod']) {
        const core = board(id);
        expect(isMinionProtected(core, core.bases[0].minions[0], 0, '1', 'destroy'), id).toBe(true);
        expect(isMinionProtected(core, core.bases[1].minions[0], 1, '1', 'destroy')).toBe(false);
    }
});

it('剑龙只在其他玩家回合增加两点力量', () => {
    const core = board('dino_armor_stego');
    const host = core.bases[0].minions[0];
    expect(getEffectivePower(core, host, 0)).toBe(host.basePower);
    expect(getEffectivePower({ ...core, currentPlayerIndex: 1 }, host, 0)).toBe(host.basePower + 2);
});

it('迅猛龙同基地同控制者计数包括自身，不计算对手和异地', () => {
    for (const id of ['dino_war_raptor', 'dino_war_raptor_pod']) {
        const core = board(id);
        const host = core.bases[0].minions[0];
        core.bases[0].minions.push(makeMinion('other', id, '1', host.basePower));
        core.bases[1].minions.push(makeMinion('far', id, '0', host.basePower));
        expect(getEffectivePower(core, host, 0), id).toBe(host.basePower + 1);
        core.bases[0].minions.push(makeMinion('same', id, '0', host.basePower));
        expect(getEffectivePower(core, host, 0), id).toBe(host.basePower + 2);
    }
});
