import { startSmashUpReactionSession } from '../../domain/reactionSession';
import { beforeAll, expect, it } from 'vitest';
import { initAllAbilities } from '../../abilities';
import { getCardDef } from '../../data/cards';
import { getEffectivePower, getEffectivePowerBreakdown } from '../../domain/ongoingModifiers';
import { SU_COMMANDS, SU_EVENTS } from '../../domain/types';
import { getOptionalSimpleChoicePrompt, getPromptOptions, makeBase, makeCard, makeMatchState, makeMinion, makePlayer, makeState, respondToPrompt, respondToPromptOptions } from '../helpers';
import { defaultTestRandom, runCommand } from '../testRunner';

beforeAll(() => initAllAbilities());

type Setup = {
    target?: string;
    destination?: number;
    before?: boolean;
    pinkerton?: string;
    tails?: boolean;
    chaos?: boolean;
    destroyed?: boolean;
    selectAll?: boolean;
    allyPower?: number;
    enemyPower?: number;
    emptyFar?: boolean;
    counters?: number;
    oppDiscard?: boolean;
    oppMadness?: boolean;
    oppExtra?: boolean;
    copies?: number;
    opponentTop?: string;
    stolen?: boolean;
    attach?: boolean;
    top?: string[];
    discard?: string[];
    hand?: string[];
    talent?: boolean;
    choose?: string[];
};

function resolve(id: string, params: Setup = {}) {
    const cards = (ids: string[]) => ids.map((key, i) => makeCard(key + '-' + i, key, getCardDef(key)?.type === 'minion' ? 'minion' : 'action', '0'));
    const def = getCardDef(id);
    if (!def) throw new Error(id);
    const talent = params.talent && def.type === 'minion';
    const ally = makeMinion('ally', 'robot_zapbot', '0', 2);
    if (params.allyPower) ally.basePower = params.allyPower;
    ally.powerCounters = params.counters ?? 0;
    if (params.stolen) ally.controller = '1';
    const local = [ally, makeMinion('enemy', 'test_minion', '1', params.enemyPower ?? 2)];
    for (let n = 1; n < (params.copies ?? 1); n++) local.push({ ...ally, uid: 'copy-' + n });
    if (params.chaos) local.push(makeMinion('chaos', 'goblins_chaos_lord', '0', 5));
    if (params.pinkerton) local.push(makeMinion('pinkerton', params.pinkerton, '0', 2));
    if (talent) local.push(makeMinion('played', id, '0', def.power));
    const base = makeBase('base_the_jungle', local);
    if (params.attach) base.ongoingActions = [{ uid: 'attachment', defId: 'alien_jammed_signal', ownerId: '1' }];
    let start = makeMatchState(makeState({
        players: {
            '0': makePlayer('0', {
                hand: [...(talent ? [] : [makeCard('played', id, def.type === 'minion' ? 'minion' : 'action', '0')]), ...cards(params.hand ?? [])],
                deck: cards(params.top ?? Array(8).fill('dino_king_rex')),
                discard: cards(params.discard ?? []),
            }),
            '1': makePlayer('1', { deck: cards([params.opponentTop ?? 'robot_zapbot', 'wizard_portal', 'dino_king_rex']).map(c => ({ ...c, uid: 'opp-' + c.uid, owner: '1' })),
                discard: params.oppDiscard || id.startsWith('vikings_valkyrie') ? [makeCard('opp-discard', 'robot_warbot', 'minion', '1')] : [],
                hand: cards(['wizard_portal']).map(c => ({ ...c, uid: 'opp-hand', owner: '1' })) }),
        },
        bases: [base, makeBase('base_b', params.emptyFar ? [] : [makeMinion('far', 'robot_warbot', '0', 4)])],
        madnessDeck: Array(10).fill('special_madness'),
        baseDeck: ['base_central_brain', 'base_the_jungle'],
    }));
    if (params.destroyed) start.core.destroyedMinionByPlayersThisTurn = ['0'];
    if (params.oppMadness) start.core.players['1'].hand.push(makeCard('mad', 'special_madness', 'action', '1'));
    if (params.oppExtra) start.core.players['1'].hand.push(makeCard('extra', 'wizard_portal', 'action', '1'));
    if (id.startsWith('hydra_baron_strucker')) start.core.bases[1].minions.push(makeMinion('second', 'robot_zapbot', '0', 2));
    if (id.startsWith('masters_of_evil_absorbing_man')) start.core.bases[1].minions.push(makeMinion('other', id, '0', 3));
    if (params.before) {
        start = startSmashUpReactionSession(start, {
            frameId: 'score-before:0:shared', frameKind: 'score-before', phase: 'optional',
            activePlayerId: '0', currentPlayerId: '0', consecutivePasses: 0,
            sourceBaseIndex: 0, responseWindowType: 'meFirst',
        });
        start.sys.phase = 'scoreBases';
    }
    if (id === 'changerbots_change_up_and_roll_on') {
        start.core.bases[1].minions.unshift(makeMinion('stay', 'robot_zapbot', '0', 2));
    }
    const random = { ...defaultTestRandom, random: () => params.tails ? 0.1 : 0.9 };
    const first = runCommand(start, talent
        ? { type: SU_COMMANDS.USE_TALENT, playerId: '0', payload: { minionUid: 'played', baseIndex: 0 } }
        : def.type === 'minion'
            ? { type: SU_COMMANDS.PLAY_MINION, playerId: '0', payload: { cardUid: 'played', baseIndex: 0 } }
            : { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'played', targetBaseIndex: params.target === 'far' ? 1 : 0, targetMinionUid: params.target } }, random);
    expect(first.success, id + ':' + first.error).toBe(true);
    let state = first.finalState;
    for (let step = 0; step < 16; step++) {
        const prompt = getOptionalSimpleChoicePrompt(state);
        if (!prompt) return state.core;
        const options = getPromptOptions(prompt);
        if (id === 'star_roamers_hyperspeed_10') expect(options.some(o => o.value?.baseIndex === 0)).toBe(false);
        if (id === 'ignobles_aunt_of_drakes' && step === 0) expect(prompt.sourceId).toBe('ignobles_choose_give_minion');
        const wanted = prompt.sourceId === 'smashup_duel_pinkerton' ? 'pinkerton-1'
            : prompt.sourceId === 'smashup_duel_card' ? 'skip'
            : params.choose?.[step] ?? params.target;
        const match = options.find(o => wanted === 'skip' && o.value?.skip)
            ?? options.find(o => wanted !== undefined && o.value?.baseIndex === Number(wanted))
            ?? options.find(o => wanted && (o.id === wanted || Object.values(o.value ?? {}).includes(wanted)))
            ?? options.find(o => o.value?.baseIndex === (params.destination ?? 1) || o.value?.toBaseIndex === (params.destination ?? 1))
            ?? options.find(o => !o.value?.skip && o.id !== 'skip')
            ?? options.find(o => o.value?.skip);
        if (id === 'ignobles_aunt_of_drakes' && step === 0) expect(match?.value?.minionUid,JSON.stringify(options.map(o=>o.value))).toBe('far');
        if (!match) throw new Error(id + ' ' + prompt.sourceId + ' ' + JSON.stringify(options.map(o => o.id)));
        const selected = params.selectAll && prompt.multi ? options.filter(o => !o.value?.skip && !o.disabled).slice(0, prompt.multi.max).map(o => o.id) : prompt.multi?.min > 1 ? options.filter(o => !o.value?.skip).slice(0, prompt.multi.min).map(o => o.id) : [match.id];
        if (id.startsWith('hydra_baron_strucker') && step === 1) {
            expect(prompt.multi?.max, id).toBe(2);
            selected.push(options.find(o => o.value?.minionUid === 'second')!.id);
        }
        const result = prompt.multi ? respondToPromptOptions(state, selected, prompt.playerId, random) : respondToPrompt(state, match.id, prompt.playerId, random);
        expect(result.success, id + ' ' + prompt.sourceId + ' ' + result.error).toBe(true);
        if (id === 'changerbots_change_up_and_roll_on') {
            // 最后一个响应结束后引擎可以在同一命令中结束回合并清空临时力量。
            expect(result.events.filter(e => e.type === SU_EVENTS.TEMP_POWER_ADDED)).toMatchObject([
                { payload: { minionUid: 'far', amount: -1, baseIndex: 0 } },
            ]);
        }
        state = result.finalState;
    }
    throw new Error(id + ' ' + getOptionalSimpleChoicePrompt(state)?.sourceId);
}

it('移动己方随从到另一基地，保留控制者与归属', () => {
    for (const id of ['ultimates_lift_and_carry_pod', 'ninja_way_of_deception', 'bear_cavalry_bear_rides_you', 'pirate_dinghy', 'pirate_dinghy_pod']) {
        const core = resolve(id, { target: 'ally' });
        expect(core.bases[0].minions.map(m => m.uid), id).not.toContain('ally');
        expect(core.bases[1].minions.find(m => m.uid === 'ally'), id).toMatchObject({ controller: '0', owner: '0' });
    }
});

it('强制对手移动时仅移动对方随从', () => {
    for (const id of ['pirate_shanghai', 'pirate_shanghai_pod', 'bear_cavalry_bear_cavalry', 'bear_cavalry_bear_cavalry_pod', 'bear_cavalry_youre_screwed', 'bear_cavalry_youre_pretty_much_borscht', 'bear_cavalry_youre_pretty_much_borscht_pod', 'star_roamers_teleport_error']) {
        const core = resolve(id, { target: 'enemy', choose: id.includes('borscht') ? ['0', '1'] : undefined });
        expect(core.bases[0].minions.map(m => m.uid), id).toContain('ally');
        expect(core.bases[1].minions.find(m => m.uid === 'enemy'), id).toMatchObject({ controller: '1', owner: '1' });
    }
});

it('超空间将同基地所有随从送往同一个目的地', () => {
    const core = resolve('star_roamers_hyperspeed_10', { choose: ['1'] });
    expect(core.bases[0].minions).toHaveLength(0);
    expect(core.bases[1].minions.map(m => m.uid).sort()).toEqual(['ally', 'enemy', 'far']);
});

it('粉碎战术与替换基地都移除原基地行动，保留随从', () => {
    for (const id of ['itty_critters_super_effective', 'miskatonic_those_meddling_kids', 'tornados_not_in_kansas']) {
        const core = resolve(id, { attach: true, target: undefined, choose: ['attachment'] });
        expect(core.bases[0].ongoingActions, id).toHaveLength(0);
        expect(core.players['1'].discard.map(c => c.uid), id).toContain('attachment');
        expect(core.bases[0].minions.map(m => m.uid), id).toEqual(['ally', 'enemy']);
        if (id === 'tornados_not_in_kansas') expect(core.bases[0].defId).toBe('base_central_brain');
    }
});

it('弃牌堆战术按效果进入手牌、牌顶或洗回，随从留在弃牌堆', () => {
    for (const id of ['steampunk_scrap_diving', 'steampunk_scrap_diving_pod', 'time_travelers_repeater_perfect', 'cthulhu_it_begins_again']) {
        const core = resolve(id, { discard: ['wizard_portal', 'ninja_master'] });
        const p = core.players['0'];
        expect(p.discard.map(c => c.uid), id).toContain('ninja_master-1');
        if (id.startsWith('steampunk_scrap_diving')) expect(p.hand.map(c => c.uid)).toContain('wizard_portal-0');
        else if (id === 'time_travelers_repeater_perfect') expect(p.deck[0].uid).toBe('wizard_portal-0');
        else expect(p.deck.map(c => c.uid)).toContain('wizard_portal-0');
    }
});

it('从弃牌堆回收随从不带走战术', () => {
    for (const id of ['innsmouth_new_acolytes', 'itty_critters_gotta_get_em_all', 'cthulhu_recruit_by_force', 'cthulhu_recruit_by_force_pod', 'ghost_across_the_divide']) {
        const p = resolve(id, { discard: ['robot_zapbot', 'wizard_portal'] }).players['0'];
        expect(p.discard.map(c => c.uid), id).toContain('wizard_portal-1');
        if (id === 'ghost_across_the_divide') expect(p.hand.map(c => c.uid)).toContain('robot_zapbot-0');
        else if (id.startsWith('cthulhu_recruit_by_force')) expect(p.deck[0].uid).toBe('robot_zapbot-0');
        else expect(p.deck.map(c => c.uid), id).toContain('robot_zapbot-0');
    }
});

it('收回自己拥有但由对手控制的随从，不夺取其他随从', () => {
    for (const id of ['ignobles_activate_the_spy', 'ignobles_banner_call']) {
        const core = resolve(id, { stolen: true, target: 'ally' });
        expect(core.bases[0].minions.map(m => m.controller), id).toEqual(['0', '1']);
        if (id === 'ignobles_activate_the_spy') expect(core.players['0'].actionLimit).toBe(2);
    }
});

it('授予临时力量与额外行动，克里额外抽一张', () => {
    for (const id of ['astroknights_yield_to_rage', 'kree_it_begins']) {
        const core = resolve(id, { target: 'ally' });
        expect(core.bases[0].minions[0].tempPowerModifier, id).toBe(id === 'kree_it_begins' ? 1 : 2);
        expect(core.players['0'].actionLimit, id).toBe(2);
        expect(core.players['0'].hand, id).toHaveLength(id === 'kree_it_begins' ? 1 : 0);
    }
});

it('牺牲己方随从后分别核对抽牌、同基地消灭与自身加力', () => {
    for (const id of ['hydra_hail_hydra', 'pirate_powderkeg', 'pirate_powderkeg_pod', 'hydra_madame_hydra']) {
        const core = resolve(id, { target: 'ally', talent: id === 'hydra_madame_hydra' });
        expect(core.players['0'].discard.map(c => c.uid), id).toContain('ally');
        if (id.startsWith('pirate_powderkeg')) expect(core.players['1'].discard.map(c => c.uid)).toContain('enemy');
        if (id === 'hydra_hail_hydra') expect(core.players['0'].hand).toHaveLength(2);
        if (id === 'hydra_madame_hydra') expect(core.bases[0].minions.find(m => m.uid === 'played')?.tempPowerModifier).toBe(2);
    }
});

it('低手牌补至五张，时间漫步抽二并增加两类额度，结算后置底', () => {
    expect(resolve('ghost_seance').players['0'].hand).toHaveLength(5);
    const p = resolve('time_travelers_time_walk').players['0'];
    expect(p.hand).toHaveLength(2);
    expect([p.actionLimit, p.minionLimit, p.deck.at(-1)?.uid]).toEqual([2, 2, 'played']);
});

it('本地人只拿回前三张中的同名随从，其余置底', () => {
    const p = resolve('innsmouth_the_locals', { top: ['innsmouth_the_locals', 'wizard_portal', 'innsmouth_the_locals', 'ninja_master'] }).players['0'];
    expect(p.hand.map(c => c.uid).sort()).toEqual(['innsmouth_the_locals-0', 'innsmouth_the_locals-2']);
    expect(p.deck.map(c => c.uid)).toEqual(['ninja_master-3', 'wizard_portal-1']);
});

it('展示顶牌的随从天赋按战术和随从两种牌型分支处理', () => {
    for (const id of ['astroknights_mannersbot', 'princesses_marie_degraw', 'princesses_marie_degraw_pod']) {
        for (const first of ['wizard_portal', 'robot_zapbot']) {
            const p = resolve(id, { top: [first, 'ninja_master'], talent: true }).players['0'];
            const take = (id === 'astroknights_mannersbot') === (first === 'wizard_portal');
            expect(p.hand.length, id).toBe(Number(take));
            if (!take) expect(p.deck[id === 'astroknights_mannersbot' ? 0 : 1].uid).toBe(first + '-0');
        }
    }
});

it('入场只增加同基地指定角色的力量', () => {
    for (const id of ['world_champs_rainbow_girl', 'itty_critters_krakatoad']) {
        const core = resolve(id, { target: 'ally' });
        expect(core.bases[0].minions[0].tempPowerModifier, id).toBe(id === 'world_champs_rainbow_girl' ? 1 : 2);
        expect(core.bases[1].minions[0].tempPowerModifier, id).toBe(0);
        expect(core.bases[0].minions[1].tempPowerModifier, id).toBe(0);
    }
});

it('微型机阿尔法把异地友军也视为微型机，力量只计其他友军', () => {
    const core = resolve('robot_microbot_alpha');
    const alpha = core.bases[0].minions.find(m => m.uid === 'played')!;
    expect(getEffectivePower(core, alpha, 0)).toBe(alpha.basePower + 2);
});

it('精灵芭蕾与魔法橡果分别执行两条分支', () => {
    for (const id of ['fairies_fairy_ballet', 'fairies_magic_acorns', 'fairies_fairy_ballet_pod', 'fairies_magic_acorns_pod']) {
        const ballet = id.startsWith('fairies_fairy_ballet');
        const first = resolve(id, { choose: [ballet ? 'draw-two' : 'discard-others'] });
        if (ballet) expect(first.players['0'].hand).toHaveLength(2);
        else expect(first.players['1'].discard.map(c => c.uid)).toEqual(['opp-hand']);
        const second = resolve(id, { choose: [ballet ? 'draw-one-action' : 'draw-and-action'] });
        expect(second.players['0'].hand, id).toHaveLength(1);
        expect(second.players['0'].actionLimit, id).toBe(2);
    }
});

it('米斯卡塔尼克天赋弃疯狂卡换取额度或抽牌', () => {
    for (const id of ['miskatonic_professor', 'miskatonic_professor_pod', 'miskatonic_librarian']) {
        const p = resolve(id, { talent: true, hand: ['special_madness'] }).players['0'];
        expect(p.discard.map(c => c.defId), id).toContain('special_madness');
        if (id.startsWith('miskatonic_professor')) expect([p.minionLimit, p.actionLimit]).toEqual([2, 2]);
        else expect(p.hand.map(c => c.defId)).toEqual(['dino_king_rex']);
    }
});

it('检索战术与展示至第二张战术分别保留牌库顺序', () => {
    const top = ['robot_zapbot', 'wizard_portal', 'wizard_mystic_studies', 'ninja_master'];
    const p = resolve('cthulhu_fhtagn', { top }).players['0'];
    expect(p.hand.map(c => c.defId).sort()).toEqual(['wizard_mystic_studies', 'wizard_portal']);
    expect(p.deck.map(c => c.defId)).toEqual(['ninja_master', 'robot_zapbot']);
    const found = resolve('world_champs_stoneford', { top, choose: ['wizard_portal-1'] }).players['0'];
    expect(found.hand.map(c => c.defId)).toEqual(['wizard_portal']);
    expect(found.deck).toHaveLength(3);
});

it('仆从与手牌数满足条件时激活基地加力，其他基地及对手不受影响', () => {
    const core = resolve('ghost_door_to_the_beyond');
    expect(getEffectivePower(core, core.bases[0].minions[0], 0)).toBe(4);
    expect(getEffectivePower(core, core.bases[0].minions[1], 0)).toBe(2);
    expect(getEffectivePower(core, core.bases[1].minions[0], 1)).toBe(4);
    core.players['0'].hand = core.players['0'].deck.splice(0, 3);
    expect(getEffectivePower(core, core.bases[0].minions[0], 0)).toBe(2);
});

it('交出控制权后获得额度，卡牌所有权保留', () => {
    for (const id of ['ignobles_sneaky_squire', 'ignobles_aunt_of_drakes']) {
        const talent = id === 'ignobles_aunt_of_drakes';
        const core = resolve(id, { talent, target: talent ? 'far' : undefined });
        const transferred = core.bases[talent ? 1 : 0].minions.find(m => m.uid === (talent ? 'far' : 'played'));
        expect(transferred, id + JSON.stringify(core.bases.flatMap(b => b.minions.map(m => [m.uid,m.controller])))).toMatchObject({ owner: '0', controller: '1' });
        if (talent) {
            expect(core.players['0'].actionLimit).toBe(2);
            expect(core.players['0'].hand).toHaveLength(1);
        } else expect(core.players['0'].minionLimit).toBe(2);
    }
});

it('对同一目标放置指示物或增加持续力量', () => {
    for (const id of ['polynesian_voyagers_sun_tattoo', 'polynesian_voyagers_shark_tattoo', 'fairies_leaf_armor']) {
        const core = resolve(id, { target: 'ally' });
        const m = core.bases[0].minions[0];
        expect(m.attachedActions.map(a => a.defId), id).toContain(id);
        expect(getEffectivePower(core, m, 0), id + JSON.stringify(getEffectivePowerBreakdown(core,m,0))).toBe(id === 'polynesian_voyagers_sun_tattoo' ? 4 : 3);
        expect(m.powerCounters ?? 0, id).toBe(id === 'polynesian_voyagers_shark_tattoo' ? 1 : 0);
    }
});

it('幽灵弃掉一张手牌，维京人的狂暴将手牌放顶再增加力量', () => {
    const ghost = resolve('ghost_ghost', { hand: ['wizard_portal'] }).players['0'];
    expect(ghost.discard.map(c => c.defId)).toContain('wizard_portal');
    for (const id of ['vikings_berserk', 'vikings_berserk_pod']) {
        const core = resolve(id, { hand: ['wizard_portal'], target: 'ally' });
        expect(core.players['0'].deck[0].defId, id).toBe('wizard_portal');
        expect(core.bases[0].minions[0].tempPowerModifier, id).toBe(4);
    }
});

it('低力量与高力量加成分别按随从门槛结算，敌方力量不变', () => {
    for (const id of ['innsmouth_the_deep_ones', 'innsmouth_the_deep_ones_pod', 'werewolf_frenzy', 'polynesian_voyagers_unity_of_the_tribes', 'cowboys_form_a_posse']) {
        const core = resolve(id, { choose: ['0'] });
        const both = id.includes('unity') ? 2 : id.includes('posse') ? 1 : 0;
        expect(core.bases.map((b, index) => b.minions.map(m => getEffectivePower(core, m, index))), id)
            .toEqual([[2 + (both || Number(id.includes('deep'))), 2], [4 + (both || Number(id.includes('frenzy')))]]);
    }
});

it('增幅选择己方目标，普通情形只加两点', () => {
    for (const id of ['ancient_egyptians_mummy_strength', 'ancient_egyptians_mummy_strength_pod', 'cowboys_quick_draw', 'cowboys_quick_draw_pod', 'world_champs_fast_as_lightning']) {
        const core = resolve(id, { target: 'ally' });
        expect(getEffectivePower(core, core.bases[0].minions[0], 0), id).toBe(4);
    }
});

it('借用目标时改变控制者，保留真实拥有者', () => {
    for (const id of ['kitty_cats_cats_paw', 'ghost_make_contact']) {
        const core = resolve(id, { target: 'enemy' });
        expect(core.bases[0].minions[1], id).toMatchObject({ owner: '1', controller: '0' });
    }
});

it('同名搜索只取出目标随从的副本', () => {
    for (const id of ['killer_plant_budding', 'killer_plant_budding_pod']) {
        const core = resolve(id, { target: 'ally', top: ['wizard_portal', 'robot_zapbot'] });
        expect(core.players['0'].hand.map(c => c.defId)).toEqual(['robot_zapbot']);
        expect(core.players['0'].deck.map(c => c.defId)).toEqual(['wizard_portal']);
    }
});

it('对手抓疯狂牌时只消耗对应数量的公共牌库', () => {
    for (const id of ['elder_thing_insanity', 'elder_thing_byakhee', 'elder_thing_byakhee_pod']) {
        const core = resolve(id);
        const count = id.endsWith('insanity') ? 2 : 1;
        expect(core.players['1'].hand.filter(c => c.defId === 'special_madness'), id).toHaveLength(count);
        expect(core.madnessDeck).toHaveLength(10 - count);
        expect(core.players['0'].hand).toHaveLength(0);
    }
});

it('自己抓疯狂卡与加力及额外行动或胜利点分别入账', () => {
    for (const id of ['cthulhu_seal_is_broken', 'miskatonic_psychological_profiling', 'miskatonic_thats_so_crazy_pod']) {
        const core = resolve(id);
        expect(core.players['0'].hand.filter(c => c.defId === 'special_madness'), id).toHaveLength(1);
        expect(core.players['0'].hand).toHaveLength(1);
        if (id.startsWith('miskatonic')) {
            expect(core.bases.flatMap(b => b.minions.map(m => m.tempPowerModifier))).toEqual([1, 0, 1]);
            expect(core.players['0'].actionLimit - core.players['0'].actionsPlayed).toBe(1);
        }
        expect(core.players['0'].vp).toBe(id.startsWith('cthulhu') ? 1 : 0);
    }
});

it('从手牌或弃牌堆将疯狂卡退回公共牌库', () => {
    for (const zone of ['hand', 'discard']) {
        const core = resolve('miskatonic_psychologist', { [zone]: ['special_madness'] });
        expect(core.madnessDeck).toHaveLength(11);
        expect([...core.players['0'].hand, ...core.players['0'].discard].some(c => c.defId === 'special_madness')).toBe(false);
    }
});

it('盾女展示对手顶牌，按战力和类型决定去留并保留拥有者', () => {
    for (const id of ['vikings_shield_maiden', 'world_champs_shield_maiden']) {
        for (const opponentTop of ['wizard_portal', 'robot_zapbot', 'dino_king_rex']) {
            const core = resolve(id, { opponentTop });
            const zone = opponentTop === 'dino_king_rex' ? core.players['1'].deck : core.players['0'].hand;
            expect(zone[0], id).toMatchObject({ defId: opponentTop, owner: '1' });
        }
    }
});

it('从对手弃牌区取得随从并保留归属', () => {
    for (const id of ['vikings_valkyrie', 'vikings_valkyrie_pod']) {
        const core = resolve(id);
        expect(core.players['0'].hand[0]).toMatchObject({ uid: 'opp-discard', owner: '1' });
        expect(core.players['1'].discard).toHaveLength(0);
    }
});

it('统一选择目的地后只移动己方目标并放两枚指示物', () => {
    for (const id of ['giant_ant_headlong', 'giant_ant_headlong_pod']) {
        const core = resolve(id, { target: 'ally' });
        expect(core.bases[1].minions.find(m => m.uid === 'ally')).toMatchObject({ powerCounters: 2 });
    }
});

it('已有的指示物额外贡献临时力量，指示物数量不变', () => {
    const core = resolve('giant_ant_we_will_rock_you', { counters: 2 });
    expect(core.bases[0].minions[0]).toMatchObject({ powerCounters: 2, tempPowerModifier: 2 });
    expect(core.bases[1].minions[0].powerModifier).toBe(0);
});

it('将目标随从移往空基地并增加一个指示物', () => {
    const core = resolve('polynesian_voyagers_wayfinder', { talent: true, emptyFar: true });
    expect(core.bases[1].minions).toMatchObject([{ uid: 'played', powerCounters: 1 }]);
});

it('选择空基地后可移入已有随从', () => {
    const core = resolve('polynesian_voyagers_growth_of_the_tribes', { emptyFar: true, choose: ['move-0'] });
    expect(core.bases[1].minions.map(m => m.uid)).toEqual(['ally']);
});

it('消灭符合门槛的敌方力量二随从，保留己方随从', () => {
    for (const id of ['dino_laser_triceratops_pod', 'ninja_seeing_stars_pod', 'vigilantes_make_my_day_pod', 'pirate_broadside_pod']) {
        const core = resolve(id, { target: 'enemy', choose: id.includes('broadside') ? ['0', '1'] : ['enemy'] });
        expect(core.players['1'].discard.map(c => c.uid), id).toContain('enemy');
        expect(core.bases[0].minions[0].uid).toBe('ally');
    }
});

it('将拥有者手牌交给对方后自己抓两张', () => {
    const core = resolve('world_champs_akye_the_turtle', { hand: ['robot_warbot'] });
    expect(core.players['1'].hand.some(c => c.defId === 'robot_warbot' && c.owner === '0')).toBe(true);
    expect(core.players['0'].hand.map(c => c.defId)).toEqual(['dino_king_rex', 'dino_king_rex']);
});

it('抓两张牌并在己方随从上共放置两枚指示物', () => {
    const core = resolve('world_champs_fighting_spirit_prize', { choose: ['ally', 'far'] });
    expect(core.players['0'].hand).toHaveLength(2);
    expect(core.bases.flatMap(b => b.minions).filter(m => m.controller === '0').reduce((n, m) => n + m.powerCounters, 0)).toBe(2);
});

it('模仿者取全场最高印制力量，不计力量指示物', () => {
    const core = resolve('shapeshifters_mimic', { counters: 5 });
    expect(getEffectivePower(core, core.bases[0].minions.find(m => m.uid === 'played')!, 0)).toBe(4);
});

it('计分前从手牌将特殊随从额外打到该基地', () => {
    for (const id of ['ninja_shinobi', 'ninja_shinobi_pod', 'mega_troopers_green_trooper_pod']) {
        const core = resolve(id, { before: true });
        expect(core.bases[0].minions.find(m => m.uid === 'played')?.defId, id).toBe(id);
        expect(core.players['0'].minionsPlayed).toBe(0);
    }
});

it('计分前把异地的己方随从调入计分基地', () => {
    for (const id of ['tornados_over_the_rainbow', 'tornados_over_the_rainbow_pod', 'changerbots_change_up_and_roll_on']) {
        const core = resolve(id, { before: true, choose: ['far'] });
        expect(core.bases[0].minions.map(m => m.uid), id).toContain('far');
        expect(core.bases[1].minions.map(m => m.uid)).toEqual(id.includes('changerbots') ? ['stay'] : []);
    }
});

it('计分前把计分基地的对手随从转移到其他基地', () => {
    for (const id of ['tornados_picked_up', 'tornados_picked_up_pod']) {
        const core = resolve(id, { before: true, choose: ['enemy', '1'] });
        expect(core.bases[1].minions.map(m => m.uid), id).toContain('enemy');
        expect(core.bases[0].minions.map(m => m.uid)).toEqual(['ally']);
    }
});

it('计分前夺回自己拥有但由他人控制的随从', () => {
    const core = resolve('ignobles_inevitable_betrayal', { before: true, stolen: true });
    expect(core.bases[0].minions.map(m => m.controller)).toEqual(['0', '1']);
});

it('计分前消灭最高力量的随从', () => {
    const core = resolve('miskatonic_old_man_jenkins_pod', { before: true, enemyPower: 5 });
    expect(core.players['1'].discard.map(c => c.uid)).toContain('enemy');
    expect(core.bases[1].minions).toHaveLength(1);
});

it('计分前不领先的基地可以消灭力量四的随从', () => {
    for (const id of ['cowboys_dynamite_surprise', 'cowboys_dynamite_surprise_pod']) {
        const core = resolve(id, { before: true, enemyPower: 4, choose: ['enemy'] });
        expect(core.players['1'].discard.map(c => c.uid), id).toContain('enemy');
    }
});

it('计分前将选中的手牌随从直接打到计分基地', () => {
    const core = resolve('ninja_hidden_ninja_pod', { before: true, hand: ['robot_warbot'] });
    expect(core.bases[0].minions.find(m => m.defId === 'robot_warbot')).toBeDefined();
});

it('手牌打出且对手领先时经典吸血鬼得一枚标记，POD 从手牌打出不加', () => {
    for (const id of ['vampire_fledgling_vampire', 'vampire_fledgling_vampire_pod']) {
        const core = resolve(id, { enemyPower: 10 });
        expect(core.bases[0].minions.find(m => m.uid === 'played')?.powerCounters, id).toBe(id.endsWith('_pod') ? 0 : 1);
    }
});

it('移交随从后取得对方等力量随从，归属不变', () => {
    const core = resolve('ignobles_hostage_exchange', { target: 'ally', choose: ['enemy'] });
    expect(core.bases[0].minions).toMatchObject([{ controller: '1', owner: '0' }, { controller: '0', owner: '1' }]);
    const remote = resolve('ignobles_hostage_exchange', { target: 'far', enemyPower: 4, choose: ['enemy'] });
    expect(remote.bases[0].minions.map(m => m.controller)).toEqual(['0', '0']);
    expect(remote.bases[1].minions[0]).toMatchObject({ controller: '1', owner: '0' });
});

it('放指示物并消灭同基地小随从', () => {
    const core = resolve('vampire_dinner_date', { choose: ['ally', 'enemy'] });
    expect(core.bases[0].minions).toMatchObject([{ uid: 'ally', powerCounters: 1 }]);
    expect(core.players['1'].discard.map(c => c.uid)).toContain('enemy');
});

it('消灭对手最低力量随从并保留己方', () => {
    const core = resolve('bear_cavalry_bear_hug_pod');
    expect(core.players['1'].discard.map(c => c.uid)).toContain('enemy');
    expect(core.bases[0].minions.map(m => m.uid)).toEqual(['ally']);
});

it('消灭至多两个低力量目标，保留异地力量四的随从', () => {
    for (const id of ['pirate_cannon', 'pirate_cannon_pod']) {
        const core = resolve(id, { choose: ['enemy', 'ally'] });
        expect(core.bases[0].minions, id).toHaveLength(0);
        expect(core.bases[1].minions.map(m => m.uid)).toEqual(['far']);
    }
});

it('在不同基地的己方随从间分配力量标记', () => {
    for (const id of ['mythic_greeks_favor_of_hera_pod', 'giant_ant_claim_the_prize']) {
        const core = resolve(id, { choose: ['ally', 'far'] });
        expect(core.bases[0].minions[0].powerCounters, id).toBe(1);
        expect(core.bases[0].minions[1].powerCounters).toBe(0);
    }
});

it('天赋选择其他随从并移动到另一基地', () => {
    for (const id of ['round_table_knights_guinevere', 'sheep_little_bo_peep']) {
        const incoming = id.startsWith('sheep');
        const core = resolve(id, { talent: true, choose: incoming ? ['far'] : ['ally', '1'] });
        expect(core.bases[incoming ? 0 : 1].minions.map(m => m.uid), id).toContain(incoming ? 'far' : 'ally');
    }
});

it('牌库检索低力量随从后在本基地额外打出', () => {
    for (const id of ['killer_plant_venus_man_trap', 'itty_critters_critter_champion', 'itty_critters_i_select_you']) {
        const core = resolve(id, { talent: !id.endsWith('you'), top: ['dino_king_rex', 'robot_zapbot'], choose: ['robot_zapbot', '0'] });
        expect(core.bases[0].minions.map(m => m.uid), id).toContain('robot_zapbot-1');
        expect(core.players['0'].deck.map(c => c.defId)).toEqual(['dino_king_rex']);
    }
});

it('压制附着目标的力量，力量下限为零', () => {
    for (const id of ['ninja_poison_pod', 'ancient_egyptians_ancient_curse', 'kitty_cats_mr_grumpers_pod']) {
        const core = resolve(id, { target: 'enemy' });
        expect(getEffectivePower(core, core.bases[0].minions[1], 0), id).toBe(0);
    }
});

it('回收双方弃牌区中的随从，各回拥有者手牌', () => {
    for (const id of ['magical_girls_lunar_healing_love_spell', 'magical_girls_lunar_healing_love_spell_pod']) {
        const core = resolve(id, { discard: ['robot_zapbot'], oppDiscard: true });
        expect(core.players['0'].hand.map(c => c.uid), id).toContain('robot_zapbot-0');
        expect(core.players['1'].hand.map(c => c.uid), id).toContain('opp-discard');
    }
});

it('弃牌堆随从置顶并获得额外行动', () => {
    for (const id of ['elder_thing_begin_the_summoning_pod', 'all_stars_begin_the_summoning_pod']) {
        const core = resolve(id, { discard: ['robot_warbot'] });
        expect(core.players['0'].deck[0].uid, id).toBe('robot_warbot-0');
        expect(core.players['0'].actionLimit).toBe(2);
    }
});

it('酒神加持增强选中的己方随从并额外授予行动', () => {
    for (const id of ['all_stars_favor_of_dionysus', 'all_stars_favor_of_dionysus_pod']) {
        const core = resolve(id, { target: 'ally' });
        expect(core.bases[0].minions[0].tempPowerModifier, id).toBe(1);
        expect(core.players['0'].actionLimit).toBe(2);
    }
});

it('选择额外行动或抽牌，两项不同时生效', () => {
    for (const id of ['all_stars_puck', 'all_stars_puck_pod']) {
        const core = resolve(id, { choose: [id.endsWith('_pod') ? 'draw-card' : 'draw'] });
        expect(core.players['0'].hand, id).toHaveLength(1);
        expect(core.players['0'].actionLimit).toBe(1);
        const extra = resolve(id, { choose: [id.endsWith('_pod') ? 'extra-action' : 'action'] });
        expect(extra.players['0'].actionLimit, id).toBe(2);
        expect(extra.players['0'].hand).toHaveLength(0);
    }
});

it('天赋将牌库顶牌放到底部，保持其余顺序', () => {
    for (const id of ['all_stars_granny', 'all_stars_granny_pod']) {
        const core = resolve(id, { talent: true, top: ['robot_warbot', 'robot_zapbot', 'wizard_portal'], choose: ['bottom'] });
        expect(core.players['0'].deck.map(c => c.defId), id).toEqual(['robot_zapbot', 'wizard_portal', 'robot_warbot']);
    }
});

it('三名同名随从满足条件，抓三张后可另抓两张及两张疯狂卡', () => {
    for (const id of ['innsmouth_mysteries_of_the_deep', 'innsmouth_mysteries_of_the_deep_pod']) {
        const core = resolve(id, { copies: 3 });
        expect(core.players['0'].hand.filter(c => c.defId === 'special_madness'), id).toHaveLength(2);
        expect(core.players['0'].hand).toHaveLength(7);
        expect(resolve(id).players['0'].hand, id).toHaveLength(0);
    }
});

it('按指定基地的己方随从数抽牌', () => {
    const core = resolve('robot_tech_center_pod', { copies: 3, choose: ['0'] });
    expect(core.players['0'].hand).toHaveLength(3);
});

it('强制对手随机弃两张或弃到非疯狂卡', () => {
    for (const id of ['trickster_take_the_shinies_pod', 'elder_thing_spreading_horror']) {
        const core = resolve(id, { oppExtra: true });
        expect(core.players['1'].discard, id).toHaveLength(id.startsWith('trickster') ? 2 : 1);
    }
});

it('对手弃掉所有疯狂卡并把整个弃牌堆洗回牌库', () => {
    const core = resolve('elder_thing_power_of_madness', { oppMadness: true, oppDiscard: true });
    const opponent = core.players['1'];
    expect(opponent.hand.map(c => c.uid)).toEqual(['opp-hand']);
    expect(opponent.discard).toHaveLength(0);
    expect(opponent.deck.map(c => c.uid)).toEqual(expect.arrayContaining(['mad', 'opp-discard']));
});

it('将自己弃牌区中选择的牌洗回牌库', () => {
    const core = resolve('extramorphs_time_to_go', { discard: ['robot_zapbot'] });
    expect(core.players['0'].deck.map(c => c.uid)).toContain('robot_zapbot-0');
});

it('两个玩家依次展示到第一张随从，已展示的牌全部弃掉', () => {
    const core = resolve('super_spies_discards_are_forever', { top: ['wizard_portal', 'robot_zapbot', 'robot_warbot'] });
    expect(core.players['0'].deck.map(c => c.defId)).toEqual(['robot_warbot']);
    expect(core.players['1'].deck.map(c => c.defId)).toEqual(['wizard_portal', 'dino_king_rex']);
    expect(core.players['0'].discard.map(c => c.uid)).toEqual(expect.arrayContaining(['wizard_portal-0', 'robot_zapbot-1']));
    expect(core.players['1'].discard.map(c => c.uid)).toContain('opp-robot_zapbot-0');
});

it('把手牌置于牌库顶换取等量临时力量', () => {
    for (const id of ['vikings_raider', 'vikings_raider_pod']) {
        const core = resolve(id, { talent: true, hand: ['robot_zapbot'] });
        expect(core.players['0'].deck[0].uid, id).toBe('robot_zapbot-0');
        expect(core.bases[0].minions.find(m => m.uid === 'played')?.tempPowerModifier).toBe(1);
    }
});

it('跨基地移动到已有三名己方随从的基地后计一分', () => {
    for (const id of ['masters_of_evil_convergence', 'masters_of_evil_convergence_pod']) {
        const core = resolve(id, { copies: 3, target: 'far', choose: ['far', '0'] });
        expect(core.bases[0].minions.map(m => m.uid), id).toContain('far');
        expect(core.players['0'].vp, id).toBe(1);
    }
});

it('消灭一个随从，拥有者无可用手牌时不额外打出', () => {
    for (const id of ['shapeshifters_bacta_the_future', 'shapeshifters_bacta_the_future_pod']) {
        const core = resolve(id, { target: 'enemy' });
        expect(core.players['1'].discard.map(c => c.uid), id).toContain('enemy');
        expect(core.bases[0].minions.map(m => m.uid)).toEqual(['ally']);
    }
});

it('斯特拉克男爵消灭指定己方随从后可从异地调入两个随从', () => {
    for (const id of ['hydra_baron_strucker', 'hydra_baron_strucker_pod']) {
        const core = resolve(id, { talent: true, choose: ['ally', 'far'] });
        expect(core.players['0'].discard.map(c => c.uid), id).toContain('ally');
        expect(core.bases[0].minions.map(m => m.uid), id).toEqual(expect.arrayContaining(['far', 'second']));
    }
});

it('取而代之消灭己方角色后可以在原基地打出低力量随从', () => {
    for (const id of ['hydra_two_more_shall_take_its_place', 'hydra_two_more_shall_take_its_place_pod']) {
        const core = resolve(id, { target: 'ally', hand: ['robot_zapbot', 'robot_warbot'] });
        expect(core.players['0'].discard.map(c => c.uid), id).toContain('ally');
        expect(core.bases[0].minions.map(m => m.uid), id).toContain('robot_zapbot-0');
        expect(core.players['0'].hand.map(c => c.defId)).toEqual(['robot_warbot']);
    }
});

it('己方随从只消灭同基地力量较小的对手', () => {
    for (const id of ['itty_critters_coach_combat', 'itty_critters_coach_combat_pod']) {
        const core = resolve(id, { target: 'ally', allyPower: 4, choose: ['ally', 'enemy'] });
        expect(core.players['1'].discard.map(c => c.uid), id).toContain('enemy');
        expect(core.bases[0].minions[0].uid).toBe('ally');
    }
});

it('消灭己方随从后从弃牌堆打出符合力量上限的随从', () => {
    for (const id of ['shapeshifters_really', 'shapeshifters_really_pod']) {
        const core = resolve(id, { target: 'ally', discard: ['robot_zapbot', 'dino_king_rex'], choose: ['robot_zapbot-0', '0'] });
        expect(core.players['0'].discard.map(c => c.uid), id).toContain('ally');
        expect(core.bases.flatMap(b => b.minions.map(m => m.uid)), id).toContain('robot_zapbot-0');
    }
});

it('展示随从可以额外打出，展示行动则留在牌库顶', () => {
    for (const id of ['robot_hoverbot', 'robot_hoverbot_pod']) {
        const core = resolve(id, { top: ['robot_warbot', 'wizard_portal'] });
        expect(core.bases.flatMap(b => b.minions.map(m => m.uid)), id).toContain('robot_warbot-0');
        const other = resolve(id, { top: ['wizard_portal', 'robot_warbot'] });
        expect(other.players['0'].deck[0].uid).toBe('wizard_portal-0');
    }
});

it('金字塔工程师将手牌埋在自己所在基地', () => {
    for (const id of ['ancient_egyptians_pyramid_engineer', 'ancient_egyptians_pyramid_engineer_pod']) {
        const core = resolve(id, { talent: true, hand: ['robot_warbot'] });
        expect(core.bases[0].buriedCards?.map(c => c.uid), id).toEqual(['robot_warbot-0']);
        expect(core.players['0'].hand).toHaveLength(0);
    }
});

it('失落知识可以在通常出牌阶段埋葬选中的手牌', () => {
    for (const id of ['ancient_egyptians_lost_knowledge', 'ancient_egyptians_lost_knowledge_pod']) {
        const core = resolve(id, { hand: ['robot_warbot'], choose: ['bury', 'robot_warbot-0', '0'] });
        expect(core.bases.flatMap(b => b.buriedCards ?? []).map(c => c.uid), id).toEqual(['robot_warbot-0']);
    }
});

it('行动本身埋葬，不能同时进入弃牌堆', () => {
    for (const id of ['ancient_egyptians_you_can_take_it_with_you', 'ancient_egyptians_you_can_take_it_with_you_pod']) {
        const core = resolve(id, { choose: ['0'] });
        expect(core.bases.flatMap(b => b.buriedCards ?? []).map(c => c.uid), id).toEqual(['played']);
        expect(core.resolvingActions?.some(entry => entry.card.uid === 'played')).not.toBe(true);
        expect(core.players['0'].discard).toHaveLength(0);
    }
});

it('额外打出的随从获得一枚力量指示物', () => {
    for (const id of ['frankenstein_its_alive', 'frankenstein_its_alive_pod', 'vampire_crack_of_dusk_pod']) {
        const fromDiscard = id.startsWith('vampire');
        const core = resolve(id, { [fromDiscard ? 'discard' : 'hand']: ['robot_zapbot'], choose: ['robot_zapbot-0', '0'] });
        expect(core.bases.flatMap(b => b.minions).find(m => m.uid === 'robot_zapbot-0')?.powerCounters, id).toBe(1);
    }
});

it('把选中的手牌放到牌库底并为指定随从放置同量标记', () => {
    for (const id of ['frankenstein_angry_mob', 'frankenstein_angry_mob_pod']) {
        const core = resolve(id, { target: 'ally', hand: ['wizard_portal'], choose: ['ally', 'wizard_portal-0'] });
        expect(core.players['0'].deck.at(-1)?.uid, id).toBe('wizard_portal-0');
        expect(core.bases[0].minions[0].powerCounters).toBe(1);
    }
});

it('摧毁此基地上的对手持续行动', () => {
    const core = resolve('astroknights_astro_robot', { attach: true });
    expect(core.bases[0].ongoingActions).toHaveLength(0);
    expect(core.players['1'].discard.map(c => c.uid)).toContain('attachment');
});

it('从牌库与弃牌堆候选中取出所选行动', () => {
    for (const id of ['polynesian_voyagers_tattoo_artist', 'huluwawa_jade_ruyi']) {
        const core = resolve(id, { discard: ['dino_upgrade'], choose: ['dino_upgrade-0', 'hand'] });
        expect(core.players['0'].hand.map(c => c.uid), id).toContain('dino_upgrade-0');
    }
});

it('主动消灭自身并将弃牌堆行动置顶', () => {
    const core = resolve('all_stars_servitor_of_cthulhu_pod', { talent: true, discard: ['wizard_portal'] });
    expect(core.players['0'].deck[0].uid).toBe('wizard_portal-0');
    expect(core.players['0'].discard.map(c => c.uid)).toContain('played');
});

it('交出刚打出的未婚妻，保留其他己方随从的控制权', () => {
    const core = resolve('ignobles_betrothed');
    expect(core.bases[0].minions.find(m => m.uid === 'played')?.controller).toBe('1');
    expect(core.bases[0].minions[0].controller).toBe('0');
});

it('从弃牌堆回收相同名称的随从，保留其他名称', () => {
    const core = resolve('zombie_not_enough_bullets_pod', { discard: ['robot_zapbot', 'robot_zapbot', 'robot_warbot'], choose: ['robot_zapbot'] });
    expect(core.players['0'].hand.map(c => c.defId)).toEqual(['robot_zapbot', 'robot_zapbot']);
    expect(core.players['0'].discard.map(c => c.defId)).toContain('robot_warbot');
});

it('吸收人消灭自身和另一名同名随从获得一分，不消灭其他随从', () => {
    for (const id of ['masters_of_evil_absorbing_man', 'masters_of_evil_absorbing_man_pod']) {
        const core = resolve(id, { talent: true, choose: ['other'] });
        expect(core.players['0'].discard.map(c => c.uid).sort(), id).toEqual(['other', 'played']);
        expect(core.players['0'].vp, id).toBe(1);
    }
});

it('声波冲击消灭低于己方总力量的五力量对手后加一分', () => {
    for (const id of ['masters_of_evil_sonic_shockwave', 'masters_of_evil_sonic_shockwave_pod']) {
        const core = resolve(id, { target: 'enemy', allyPower: 6, enemyPower: 5 });
        expect(core.players['1'].discard.map(c => c.uid), id).toContain('enemy');
        expect(core.players['0'].vp, id).toBe(1);
    }
});

it('牛仔和武士选择同基地决斗，胜者留下，败者按牌文被消灭或移走', () => {
    for (const id of ['cowboys_run_em_off', 'cowboys_run_em_off_pod', 'cowboys_high_noon', 'cowboys_high_noon_pod', 'samurai_heart_of_the_battle', 'samurai_heart_of_the_battle_pod']) {
        const core = resolve(id, { before: id.startsWith('samurai'), allyPower: 4, choose: ['ally', 'enemy'] });
        expect(core.activeDuel, id).toBeFalsy();
        expect(core.bases[0].minions.map(m => m.uid), id).toEqual(['ally']);
        if (id.includes('run_em_off')) {
            expect(core.bases[1].minions.map(m => m.uid)).toContain('enemy');
            expect(core.bases[0].minions[0].tempPowerModifier).toBe(3);
        } else expect(core.players['1'].discard.map(c => c.uid), id).toContain('enemy');
    }
});

it('平克顿为己方决斗随从放一枚指示物，打破同力量平局', () => {
    for (const pinkerton of ['cowboys_pinkerton', 'cowboys_pinkerton_pod']) {
        const core = resolve('cowboys_high_noon', { pinkerton, choose: ['ally', 'enemy'] });
        expect(core.bases[0].minions[0], pinkerton).toMatchObject({ uid: 'ally', powerCounters: 1 });
        expect(core.players['1'].discard.map(c => c.uid)).toContain('enemy');
    }
});

it('幽灵弃置与目标力量相同数量的手牌消灭目标', () => {
    for (const id of ['ghost_spirit', 'ghost_spirit_pod']) {
        const core = resolve(id, { enemyPower: 1, hand: ['wizard_portal'], choose: ['enemy', 'wizard_portal-0'] });
        expect(core.players['0'].discard.map(c => c.uid), id).toContain('wizard_portal-0');
        expect(core.players['1'].discard.map(c => c.uid)).toContain('enemy');
    }
});

it('同派系目标选择后仅所选随从获得两点临时力量', () => {
    const core = resolve('world_champs_mouse_bird_and_sausage', { choose: ['ally'] });
    expect(core.bases[0].minions[0].tempPowerModifier).toBe(2);
    expect(core.bases[1].minions[0].tempPowerModifier).toBe(0);
});

it('普通打出派对时仅指定基地的己方随从获得标记', () => {
    const core = resolve('vampire_mad_monster_party_pod', { choose: ['0'] });
    expect(core.bases[0].minions.map(m => m.powerCounters)).toEqual([1, 0]);
    expect(core.bases[1].minions[0].powerCounters).toBe(0);
});

it('对手随从移往其他基地并获得首个行动奖励', () => {
    const core = resolve('vigilantes_scared_straight_pod', { target: 'enemy', choose: ['enemy', '1'] });
    expect(core.bases[1].minions.map(m => m.uid)).toContain('enemy');
    expect(core.players['0'].actionLimit).toBe(2);
});

it('选择对手随从洗回其拥有者牌库', () => {
    const core = resolve('vigilantes_dusty_henry_pod', { choose: ['enemy'] });
    expect(core.players['1'].deck.map(c => c.uid)).toContain('enemy');
    expect(core.bases[0].minions.map(m => m.uid)).not.toContain('enemy');
});

it('在选中随从上放置至多三枚标记', () => {
    for (const amount of [0, 1, 2, 3]) {
        const core = resolve('vigilantes_a_whole_lot_meaner_pod', { choose: [String(amount), 'ally'] });
        expect(core.bases[0].minions[0].powerCounters).toBe(amount);
    }
});

it('从手牌或弃牌堆把疯狂卡退回公共牌库', () => {
    for (const id of ['miskatonic_psychologist_pod', 'miskatonic_jinkies_pod']) {
        const core = resolve(id, { hand: ['special_madness'] });
        expect(core.madnessDeck, id).toHaveLength(11);
        expect(core.players['0'].hand).toHaveLength(0);
    }
});

it('弃一张疯狂牌使各基地己方随从各加一点力量', () => {
    const core = resolve('miskatonic_it_just_might_work_pod', { hand: ['special_madness'], choose: ['discard-1'] });
    expect(core.bases.flatMap(b => b.minions.map(m => m.tempPowerModifier))).toEqual([1, 0, 1]);
    expect(core.players['0'].discard.map(c => c.defId)).toContain('special_madness');
});

it('从弃牌堆取回行动到手牌', () => {
    const core = resolve('luchadors_senor_muchoslam_pod', { discard: ['wizard_portal'] });
    expect(core.players['0'].hand.map(c => c.uid)).toContain('wizard_portal-0');
});

it('魔法头盔立即为宿主提供四点力量', () => {
    const core = resolve('goblins_magic_helmet', { target: 'ally' });
    expect(getEffectivePower(core, core.bases[0].minions[0], 0)).toBe(6);
});

it('毛伊从基地牌库增加新基地', () => {
    const core = resolve('polynesian_voyagers_maui', { choose: ['2'] });
    expect(core.bases).toHaveLength(4);
    expect(core.baseDeck).toHaveLength(0);
});

it('菲利精灵的附魔对同基地全部随从生效', () => {
    const core = resolve('fairies_enchantment_pod', { choose: ['plus'] });
    expect(core.bases[0].minions.map(m => getEffectivePower(core, m, 0))).toEqual([3, 3]);
});

it('选定较低力量随从消灭并加两枚标记', () => {
    const core = resolve('vampire_heavy_drinker_pod', { choose: ['enemy'] });
    expect(core.players['1'].discard.map(c => c.uid)).toContain('enemy');
    expect(core.bases[0].minions.find(m => m.uid === 'played')?.powerCounters).toBe(2);
});

it('自助餐可在普通行动阶段直接抽两张牌', () => {
    const core = resolve('vampire_buffet_pod');
    expect(core.players['0'].hand).toHaveLength(2);
    expect(core.players['0'].actionsPlayed).toBe(1);
});

it('睡眠印记的两个分支分别阻止移动或打出行动', () => {
    for (const [key, restrictionType] of [['combo-0', 'move_minion'], ['combo-1', 'play_action']]) {
        const core = resolve('trickster_mark_of_sleep_pod', { choose: [key] });
        expect(core.playerRestrictionsUntilTurnStart).toMatchObject([{ sourcePlayerId: '0', targetPlayerId: '1', restrictionType }]);
    }
});

it('绽放授予三个同名额外随从额度', () => {
    for (const id of ['killer_plant_blossom', 'killer_plant_blossom_pod']) {
        const core = resolve(id);
        expect(core.players['0'].sameNameMinionRemaining, id).toBe(3);
    }
});

it('弃掉两张手牌后从弃牌堆打出低于二力量的随从', () => {
    for (const id of ['ghost_the_dead_rise', 'ghost_the_dead_rise_pod']) {
        const core = resolve(id, { hand: ['wizard_portal', 'wizard_portal'], discard: ['robot_microbot_alpha'], selectAll: true });
        expect(core.bases.flatMap(b => b.minions.map(m => m.uid)), id).toContain('robot_microbot_alpha-0');
    }
});

it('全速航行在通常行动阶段可以只移动选中的一名随从', () => {
    const core = resolve('pirate_full_sail_pod', { choose: ['ally', '1', 'skip'] });
    expect(core.bases[1].minions.map(m => m.uid)).toContain('ally');
    expect(core.bases[0].minions.map(m => m.uid)).toEqual(['enemy']);
});

it('手牌下置后抓比下置数多一张的牌', () => {
    const core = resolve('ultimates_cosmic_knowledge_pod', { hand: ['wizard_portal'] });
    expect(core.players['0'].hand).toHaveLength(2);
    expect(core.players['0'].deck.at(-1)?.defId).toBe('wizard_portal');
});

it('消灭随从后夜行者天赋抽一张并临时加二', () => {
    const core = resolve('vampire_nightstalker_pod', { talent: true, destroyed: true });
    expect(core.players['0'].hand).toHaveLength(1);
    expect(core.bases[0].minions.find(m => m.uid === 'played')?.tempPowerModifier).toBe(2);
});

it('蝗灾只降低选中基地其他玩家随从的力量', () => {
    const core = resolve('ancient_egyptians_plague_of_locusts_pod', { choose: ['0'] });
    expect(core.bases[0].minions.map(m => m.tempPowerModifier)).toEqual([0, -1]);
});

it('极地突击队天赋可给另一较低力量随从一枚标记', () => {
    const core = resolve('bear_cavalry_polar_commando_pod', { talent: true, choose: ['ally'] });
    expect(core.bases[0].minions[0].powerCounters).toBe(1);
});

it('从弃牌区作为额外行动打出并执行其抓牌效果', () => {
    for (const id of ['all_stars_its_astounding_pod']) {
        const core = resolve(id, { discard: ['vampire_buffet_pod'], choose: ['vampire_buffet_pod-0'] });
        expect(core.players['0'].hand.filter(c => c.defId === 'dino_king_rex'), id).toHaveLength(2);
    }
});

it('把选中随从移动到已有友军的另一基地', () => {
    const core = resolve('all_stars_friendship_power_pod', { target: 'ally', choose: ['ally', '1'] });
    expect(core.bases[1].minions.map(m => m.uid)).toContain('ally');
});

it('凝胶精灵天赋把自身洗回并将牌库中的低力量随从打到原基地', () => {
    const core = resolve('all_stars_gelf_pod', { talent: true, top: ['robot_zapbot', 'dino_king_rex'] });
    expect(core.bases[0].minions.map(m => m.uid)).toContain('robot_zapbot-0');
    expect(core.players['0'].deck.map(c => c.uid)).toContain('played');
});

it('把另一名玩家在选定基地的所有随从和指定友军一起移走', () => {
    const core = resolve('sheep_on_the_lamb', { choose: ['0', '1', '1'] });
    expect(core.bases[1].minions.map(m => m.uid)).toEqual(expect.arrayContaining(['ally', 'enemy']));
});

it('查看对手手牌并将牌库顶两张按选择的顺序放回，给予额外行动', () => {
    for (const id of ['vikings_cast_the_runes', 'vikings_cast_the_runes_pod']) {
        const core = resolve(id, { choose: ['1', 'opp-wizard_portal-1', 'opp-robot_zapbot-0'] });
        expect(core.players['0'].actionLimit, id).toBe(2);
        expect(core.players['1'].deck.map(c => c.defId)).toEqual(['wizard_portal', 'robot_zapbot', 'dino_king_rex']);
    }
});

it('仙女教母可以在直接抓一张与选择随从加二之间选择', () => {
    const id = 'princesses_fairy_godmother';
    expect(resolve(id, { choose: ['draw'] }).players['0'].hand).toHaveLength(1);
    expect(resolve(id, { choose: ['buff', 'ally'] }).bases[0].minions[0].tempPowerModifier).toBe(2);
});

it('选取打在基地上的行动置顶，其他牌仍在牌库', () => {
    const core = resolve('round_table_knights_galahad', { top: ['robot_warbot', 'alien_jammed_signal'] });
    expect(core.players['0'].deck.map(c => c.defId)).toEqual(['alien_jammed_signal', 'robot_warbot']);
});

it('踏上征途可将宿主移到另一基地并保留附着', () => {
    const core = resolve('round_table_knights_a_questing', { target: 'ally', choose: ['move', '1'] });
    expect(core.bases[1].minions.find(m => m.uid === 'ally')?.attachedActions.map(a => a.uid)).toContain('played');
});

it('选择摧毁模式可清除基地上的对手行动', () => {
    const core = resolve('miskatonic_those_meddling_kids_pod', { attach: true, choose: ['destroy', '0', 'attachment'] });
    expect(core.bases[0].ongoingActions).toHaveLength(0);
});

it('四力量随从被展示后可以抓到手牌或额外打出', () => {
    const core = resolve('vigilantes_who_loves_ya_baby_pod', { top: ['robot_warbot'], choose: ['draw'] });
    expect(core.players['0'].hand.map(c => c.uid)).toContain('robot_warbot-0');
    const played = resolve('vigilantes_who_loves_ya_baby_pod', { top: ['robot_warbot'], choose: ['play', '1'] });
    expect(played.bases[1].minions.map(c => c.uid)).toContain('robot_warbot-0');
    expect(played.players['0'].deck).toHaveLength(0);
    expect(played.players['0'].minionsPlayed).toBe(0);
});


it('从手牌额外打出标准行动并在抓牌结算后收回', () => {
    const core = resolve('all_stars_non_infinite_loop_pod', { hand: ['wizard_mystic_studies'], choose: ['wizard_mystic_studies-0'] });
    expect(core.players['0'].hand.map(c => c.defId)).toEqual(expect.arrayContaining(['wizard_mystic_studies', 'dino_king_rex']));
});

it('伏击正面消灭、反面移动选中的随从', () => {
    const id = 'goblins_bushwhacking';
    expect(resolve(id, { target: 'enemy', choose: ['enemy'] }).bases.flatMap(b => b.minions).some(m => m.uid === 'enemy')).toBe(false);
    expect(resolve(id, { tails: true, target: 'enemy', choose: ['1'] }).bases[1].minions.some(m => m.uid === 'enemy')).toBe(true);
});

it('每枚硬币各触发一次混沌领主的加标记或抓弃', () => {
    const id = 'goblins_chaos_lord';
    expect(getCardDef(id)).toBeDefined();
    const heads = resolve('goblins_revving_up', { chaos: true, choose: ['0', 'ally', 'ally'] });
    expect(heads.bases[0].minions[0].powerCounters).toBe(3);
    const tails = resolve('goblins_revving_up', { tails: true, chaos: true, choose: ['0'] });
    expect(tails.bases[0].minions[0].tempPowerModifier).toBe(2);
    expect(tails.players['0'].discard.filter(c => c.defId === 'dino_king_rex')).toHaveLength(2);
});

it('爆破三枚硬币正面可叠加三枚标记，反面可摧毁行动', () => {
    const id = 'goblins_demolition';
    expect(resolve(id, { choose: ['ally', 'ally', 'ally'] }).bases[0].minions[0].powerCounters).toBe(3);
    expect(resolve(id, { attach: true, tails: true }).bases[0].ongoingActions).toHaveLength(0);
});
