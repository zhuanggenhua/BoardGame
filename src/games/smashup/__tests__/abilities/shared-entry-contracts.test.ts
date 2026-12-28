import { createScoringBaseRef, createScoringSession, setScoringSession } from '../../domain/scoringSession';
import { beforeAll, expect, it } from 'vitest';
import { initAllAbilities } from '../../abilities';
import { getCardDef } from '../../data/cards';
import { validate } from '../../domain/commands';
import { defaultTestRandom } from '../testRunner';
import { buildReactionOptions, getSmashUpReactionSession, resolveSmashUpReactionChoice, startSmashUpReactionSession } from '../../domain/reactionSession';
import { SU_COMMANDS, type SmashUpCommand } from '../../domain/types';
import { makeBase, makeCard, makeMatchState, makeMinion, makePlayer, makeState } from '../helpers';
import { activationOperations, handOperations } from '../helpers/handAudit';

beforeAll(() => initAllAbilities());

// 各条目标、来源和时机规则只取一个代表。现有可见操作证据与结算用例单独保留。
const representatives = [
    ['big_hero_6_yokai', 'special', 'afterScoring'],
    ['action_heroes_walk_away_slowly', 'PLAY_ACTION', 'afterScoring'],
    ['tornados_gone_with_the_wind', 'PLAY_ACTION', 'afterScoring'],
    ['pirate_full_sail', 'PLAY_ACTION', 'beforeScoring'],
    ['ninja_hidden_ninja_pod', 'PLAY_ACTION', 'beforeScoring'],
    ['masters_of_evil_a_portent_of_doom', 'PLAY_ACTION', 'playCards'],
    ['round_table_knights_the_grail', 'PLAY_ACTION', 'playCards'],
    ['cthulhu_complete_the_ritual', 'PLAY_ACTION', 'playCards'],
    ['mega_troopers_mega_attack', 'PLAY_ACTION', 'playCards'],
    ['goblins_bushwhacking', 'PLAY_ACTION', 'playCards'],
    ['geeks_control_minion', 'PLAY_ACTION', 'playCards'],
    ['big_hero_6_control_mask', 'PLAY_ACTION', 'playCards'],
    ['extramorphs_head_grabber', 'PLAY_ACTION', 'playCards'],
    ['ancient_egyptians_ancient_curse', 'PLAY_ACTION', 'playCards'],
    ['luchadors_pin', 'PLAY_ACTION', 'playCards'],
    ['luchadors_quick_set_up', 'PLAY_ACTION', 'playCards'],
    ['changerbots_flighterizer', 'PLAY_ACTION', 'playCards'],
    ['ghost_make_contact', 'PLAY_ACTION', 'playCards'],
    ['ninja_smoke_bomb', 'PLAY_ACTION', 'playCards'],
    ['diy_konoha_ninken', 'PLAY_ACTION', 'playCards'],
    ['trickster_pixie_pod', 'PLAY_ACTION', 'playCards'],
    ['mega_troopers_green_trooper_pod', 'PLAY_MINION', 'beforeScoring'],
    ['spider_verse_miles_morales', 'PLAY_MINION', 'beforeScoring'],
    ['elder_thing_shoggoth', 'PLAY_MINION', 'playCards'],
    ['mythic_greeks_argonaut', 'PLAY_MINION', 'playCards'],
    ['trickster_pixie_pod', 'PLAY_MINION', 'playCards'],
    ['extramorphs_head_grabber', 'talent', 'playCards'],
    ['extramorphs_nuke_it_from_orbit', 'talent', 'playCards'],
    ['huluwawa_purple_gold_gourd', 'talent', 'playCards'],
    ['beauty_and_the_beast_gaston', 'talent', 'playCards'],
    ['mega_troopers_beta_6_pod', 'special', 'beforeScoring'],
    ['big_hero_6_baymax', 'special', 'afterScoring'],
    ['nightmare_before_christmas_lock_shock_and_barrel', 'special', 'beforeScoring'],
    ['mega_troopers_pink_trooper_pod', 'special', 'afterScoring'],
    ['mega_troopers_blue_trooper', 'special', 'beforeScoring'],
    ['ninja_acolyte', 'special', 'playCards'],
    ['skeletons_revenant', 'special', 'playCards'],
    ['extramorphs_chestbreaker', 'talent', 'playCards'],
    ['penguins_emperor_penguin', 'ongoing', 'playCards'],
    ['huluwawa_little_king_kong', 'special', 'playCards'],
    ['dinosaurs_fort_titanosaurus', 'talent', 'playCards'],
    ['geckos_monet', 'ongoing', 'playCards'],
] as const;

it.each(representatives)('%s %s %s 交接合法且拒绝其他席位', (id, kind, timing) => {
    const def = getCardDef(id)!;
    const fromHand = kind === 'PLAY_ACTION' || kind === 'PLAY_MINION';
    const keys = fromHand ? handOperations(def) : activationOperations(def);
    const entries = keys.map(key => JSON.parse(key)).filter(row => {
        if (fromHand) return row[1] === kind && row[2] === timing && (id !== 'mythic_greeks_argonaut' || row[4].playAsAction);
        const activation = Object.fromEntries(row[2]);
        return activation.kind === kind && activation.window === timing;
    });
    expect(entries).toHaveLength(1);
    const [, , fields, target, rules] = entries[0];
    const meta = fromHand ? {} : Object.fromEntries(fields);
    const ally = makeMinion('ally', 'dino_king_rex', '0', 7);
    if (id === 'big_hero_6_yokai') ally.powerCounters = 1;
    const enemy = makeMinion('enemy', 'robot_zapbot', '1', 2);
    const base = makeBase('base_the_jungle', [ally, enemy]);
    const core = makeState({
        players: {
            '0': makePlayer('0', { deck: [makeCard('draw', 'robot_zapbot', 'minion', '0')] }),
            '1': makePlayer('1'),
        }, bases: [base, makeBase('base_the_mothership', [])],
    });
    const card = { uid: 'test', defId: id, owner: '0', type: def.type };
    const player = core.players['0'];
    let payload: Record<string, unknown> = { baseIndex: 0 };
    if (fromHand) {
        player.hand = [card as typeof player.hand[number]];
        if (rules.ownAction) enemy.attachedActions.push({ uid: 'affix', defId: 'dino_upgrade', ownerId: '0' });
        if (kind === 'PLAY_ACTION') {
            payload = { cardUid: 'test' };
            if (target !== 'none') payload.targetBaseIndex = id === 'masters_of_evil_a_portent_of_doom' ? 1 : 0;
            if (target === 'minion') payload.targetMinionUid = rules.controller === 'self' ? 'ally' : 'enemy';
        } else {
            payload.cardUid = 'test';
            if (rules.playAsAction) payload.playAsAction = true;
        }
    } else if (meta.zone === 'discard') {
        player.discard = [makeCard('test', id, 'minion', '0')];
        payload.discardCardUid = 'test';
    } else if (def.type === 'titan') {
        core.titans = [{ uid: 'test', defId: id, faction: def.faction, ownerId: '0', controllerId: '0', powerCounters: 4, talentUsed: false,
            location: meta.zone === 'setaside' ? { zone: 'setaside' } : { zone: 'base', baseIndex: 0, enteredAt: 0 } }];
        payload.titanUid = 'test';
        if (meta.zone === 'setaside') payload.baseIndex = 1;
    } else if (def.type === 'action') {
        (def.ongoingTarget === 'minion' ? ally.attachedActions : base.ongoingActions).push({ uid: 'test', defId: id, ownerId: '0', talentUsed: false });
        payload.ongoingCardUid = 'test';
    } else if (def.type === 'minion') {
        base.minions.push(makeMinion('test', id, '0', def.power));
        payload.minionUid = 'test';
    }
    let state = makeMatchState(core);
    if (timing !== 'playCards') {
        const before = timing === 'beforeScoring';
        if (id === 'ninja_hidden_ninja_pod') player.hand.push(makeCard('extra', 'robot_zapbot', 'minion', '0'));
        const ref = createScoringBaseRef(core, 0)!;
        state = setScoringSession(state, {
            ...createScoringSession(core, [0]), lockedBaseRefs: [ref], currentBaseRef: ref, currentStep: 'awaiting-response-window',
        });
        state = startSmashUpReactionSession(state, {
            frameId: before ? 'score-before:0:shared' : 'score-after:0:shared', frameKind: before ? 'score-before' : 'score-after',
            phase: 'optional', activePlayerId: '0', currentPlayerId: '0', consecutivePasses: 0,
            sourceBaseIndex: 0, responseWindowType: before ? 'meFirst' : 'afterScoring',
        });
        state.sys.phase = 'scoreBases';
    }
    const type = fromHand ? SU_COMMANDS[kind] : kind === 'talent' ? SU_COMMANDS.USE_TALENT
        : kind === 'ongoing' ? (def.type === 'minion' ? SU_COMMANDS.ACTIVATE_MINION_ONGOING : SU_COMMANDS.ACTIVATE_TITAN_ONGOING) : SU_COMMANDS.ACTIVATE_SPECIAL;
    const command = { type, playerId: '0', payload } as SmashUpCommand;
    if (id === 'big_hero_6_yokai') {
        const session = getSmashUpReactionSession(state)!;
        ally.powerCounters = 0;
        expect(validate(state, command).valid).toBe(false);
        ally.powerCounters = 1;
        const option = buildReactionOptions(state, session, 10).find(o => o.value.kind === 'activate_special' && o.value.ongoingCardUid === 'test');
        expect(option).toBeDefined();
        const response = resolveSmashUpReactionChoice(state, defaultTestRandom, 10, option!.value);
        expect(response.state.sys.interaction?.current?.data).toMatchObject({ sourceId: 'disney_four_factions_prompt', title: expect.stringContaining('妖怪') });
        expect(buildReactionOptions(state, { ...session, consumedSpecialCardUids: ['test'] }, 11).some(o => o.id === option!.id)).toBe(false);
    }
    const result = validate(state, command);
    expect(result.valid, result.error).toBe(true);
    expect(validate(state, { ...command, playerId: '1' }).valid).toBe(false);
});
