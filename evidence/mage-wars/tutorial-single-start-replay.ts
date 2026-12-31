import assert from 'node:assert/strict';
import { FLOW_COMMANDS } from '../../src/engine/systems/FlowSystem';
import { INTERACTION_COMMANDS } from '../../src/engine/systems/InteractionSystem';
import { createMatchSetupState } from '../../src/engine/transport/matchSetupStateFactory';
import type { Command, MatchState, RandomFn } from '../../src/engine/types';
import { MAGE_WARS_COMMANDS as MW } from '../../src/games/mage-wars/domain';
import { MAGE_WARS_EVENTS } from '../../src/games/mage-wars/domain/events';
import { MAGE_WARS_MAGE_ABILITY_IDS, MAGE_WARS_OBJECT_ABILITY_IDS, STATUS_TOKEN_IDS } from '../../src/games/mage-wars/domain/ids';
import { calculateMageWarsSpellbookBuildSummary } from '../../src/games/mage-wars/domain/spellbookBuilder';
import type { MageWarsCore } from '../../src/games/mage-wars/domain/types';
import { engineConfig } from '../../src/games/mage-wars/game';
import { buildMageWarsTutorialSetupData, MAGE_WARS_TUTORIAL_UNICORN as unicorn, MAGE_WARS_TUTORIAL_WOLF as wolf } from '../../src/games/mage-wars/tutorialStart';
import { fixedRandom, getPromptInteractionId, getPromptOptions, runCommand } from '../../src/games/mage-wars/__tests__/helpers/domainFlowHarness';

// 从正常设局开始重建前史。此脚本覆盖领域管线，不启动浏览器或代替玩家教程。
const setupData = buildMageWarsTutorialSetupData();
const playerIds = ['0', '1'];
const base = createMatchSetupState({
    engineConfig,
    matchID: 'mage-wars:single-start-replay',
    playerIds,
    seed: 'mage-wars:single-start-replay',
    setupData,
}).state as MatchState<MageWarsCore>;
assert.equal(calculateMageWarsSpellbookBuildSummary(base.core.players['1'].mageId, base.core.players['1'].spellbookEntries).pointsUsed, 118);
let state = engineConfig.prepareLocalTutorialMatch(base, playerIds);
const actor = () => state.core.phaseActorId ?? state.core.currentPlayerId;
function command(type: string, playerId: string, payload: Record<string, unknown> = {}, random = fixedRandom) {
    const result = runCommand(state, { type, playerId, payload } as Command, random);
    assert(result.success, JSON.stringify({ type, playerId, payload, phase: state.sys.phase, actor: actor(), error: result.error }));
    state = result.state;
    console.log(JSON.stringify({ round: state.core.turnNumber, phase: state.sys.phase, actor: actor(), type, playerId, payload, events: result.events.map(event => event.type) }));
    return result;
}
function advance(playerId = actor()) { command(FLOW_COMMANDS.ADVANCE_PHASE, playerId); }
function planRound(ours: number[], theirs: number[], nextPhase = 'creatureAction') {
    assert.equal(state.sys.phase, 'planning');
    command(MW.PLAN_SPELLS, '0', { spellCardIds: ours });
    command(MW.PLAN_SPELLS, '1', { spellCardIds: theirs });
    for (let i = 0; i < 8 && state.sys.phase !== nextPhase; i++) advance();
    assert.equal(state.sys.phase, nextPhase);
}
function prepareRound(ours: number[], theirs: number[]) {
    planRound(ours, theirs);
}
function waitCreature(playerId: string, objectId?: string) {
    command(MW.CREATURE_NO_ACTION, playerId, objectId ? { objectId } : {});
    advance(playerId);
}
function returnToPlanning() {
    for (let i = 0; i < 5 && state.sys.phase !== 'planning'; i++) {
        if (state.sys.phase !== 'upkeep') {
            advance();
            continue;
        }
        const beforeMana = state.core.players['0'].mana;
        const optionId = state.core.turnNumber === 14 ? 'pay' : 'destroy';
        command(INTERACTION_COMMANDS.RESPOND, '0', {
            interactionId: getPromptInteractionId(state, 'mw.upkeep-cost.choice'),
            optionId,
        });
        assert.equal(state.core.players['0'].mana, beforeMana - (optionId === 'pay' ? 2 : 0));
        assert.equal(Boolean(state.core.objects[newWolf]), optionId === 'pay');
        console.log('UPKEEP ' + JSON.stringify({ round: state.core.turnNumber, optionId, mana: state.core.players['0'].mana }));
    }
    assert.equal(state.sys.phase, 'planning');
}

console.log('START ' + JSON.stringify({ wolf: state.core.objects[wolf], unicorn: state.core.objects[unicorn], mana: Object.values(state.core.players).map(player => player.mana) }));

const die = Number(process.argv[2] ?? 3);
assert(Number.isInteger(die) && die >= 1 && die <= 6);
const sampleRandom: RandomFn = { ...fixedRandom, d: sides => sides === 6 ? die : sides === 3 ? [1, 1, 2, 2, 3, 3][die - 1] : 1 };
command(MW.GUARD, '0', { objectId: wolf });
const healingDice = process.argv[7] === 'four-three' ? [2, 2, 2, 2, 1] : undefined;
const healingRandom: RandomFn = {
    ...sampleRandom,
    d: (sides) => sides === 3 && healingDice ? healingDice.shift() ?? 1 : sampleRandom.d(sides),
};
const healed = command(MW.CAST_SPELL, '0', { spellCardId: 3402, manaCost: 5, targetObjectId: wolf }, healingRandom);
const healingRoll = healed.events.find(event => event.type === MAGE_WARS_EVENTS.SPELL_HEALING_ROLLED);
assert(healingRoll);
if (process.argv[7] === 'four-three') {
    assert.equal(healingRoll.payload.healing, 4);
    assert.equal(healingRoll.payload.actualHealing, 3);
}
advance('0');
command(MW.DECLARE_OBJECT_ATTACK, '1', { attackerObjectId: unicorn, attackProfileId: 'attack-0', targetObjectId: wolf }, sampleRandom);
assert.equal(state.core.objects[wolf].guarding, true);
command(INTERACTION_COMMANDS.RESPOND, '0', {
    interactionId: getPromptInteractionId(state, 'mw.counterstrike.choice'),
    optionId: process.argv[3] ?? 'counterstrike',
}, sampleRandom);
assert.equal(state.core.objects[wolf].guarding, false);
advance('1');
returnToPlanning();
console.log('ROUND6 ' + JSON.stringify({ healing: healingRoll.payload, wolfDamage: state.core.objects[wolf].damage, unicornDamage: state.core.objects[unicorn].damage }));
prepareRound([2819, 3403], []);
command(MW.MOVE_ARENA_OBJECT, '1', { objectId: unicorn, toZoneId: 'a2' });
advance('1');
command(MW.MOVE_ARENA_OBJECT, '0', { objectId: wolf, toZoneId: 'a2' });
command(MW.DECLARE_OBJECT_ATTACK, '0', { attackerObjectId: wolf, attackProfileId: 'attack-0', targetObjectId: unicorn }, sampleRandom);
advance('0');
command(MW.MOVE_MAGE, '1', { toZoneId: 'c1' });
advance('1');
command(MW.CAST_SPELL, '0', { spellCardId: 2819, manaCost: 9, targetZoneId: 'a3' });
const newWolf = Object.values(state.core.objects).find(o => o.sourceSpellCardId === 2819 && o.id !== wolf)!.id;
assert.equal(state.core.objects[newWolf].actionReady, false);
command(MW.CAST_SPELL, '0', { spellCardId: 3403, manaCost: 2, targetObjectId: newWolf });
assert.equal(state.core.objects[newWolf].actionReady, true);
advance('0');
assert.equal(state.sys.phase, 'creatureAction');
command(MW.MOVE_ARENA_OBJECT, '0', { objectId: newWolf, toZoneId: 'b3' });
advance('0');
assert.equal(state.core.players['0'].mana, 45);
console.log('ROUND6_END ' + JSON.stringify({ phase: state.sys.phase, newWolf: state.core.objects[newWolf], unicornAlive: Boolean(state.core.objects[unicorn]) }));

returnToPlanning();
prepareRound([25700, 3425], []);
command(MW.MOVE_MAGE, '0', { toZoneId: 'a2' });
command(MW.CAST_SPELL, '0', { spellCardId: 25700, manaCost: 5, targetWallEdgeId: 'b1-b2' });
advance('0');
command(MW.MOVE_MAGE, '1', { toZoneId: 'b1' });
advance('1');
while (state.sys.phase === 'creatureAction') {
    const id = actor();
    const next = Object.values(state.core.objects).find(o => o.ownerId === id && o.kind === 'creature' && o.actionReady);
    assert(next);
    waitCreature(id, next.id);
}
returnToPlanning();
prepareRound([3425], []);
waitCreature('1');
command(MW.MOVE_MAGE, '0', { toZoneId: 'a1' });
const pushed = command(MW.CAST_SPELL, '0', { spellCardId: 3425, manaCost: 6, targetPlayerId: '1', pushToZoneId: 'b2' }, sampleRandom);
assert.equal(state.core.players['1'].mageZoneId, 'b2');
assert.equal(state.core.players['0'].mana, 54);
assert.equal(pushed.events.filter(event => event.type === MAGE_WARS_EVENTS.SPELL_ATTACK_ROLLED).length, 5);
console.log('ROUND8_PUSH ' + JSON.stringify({ mageZone: state.core.players['1'].mageZoneId, mageDamage: state.core.players['1'].damage, mana: state.core.players['0'].mana }));

function finishRemainingCreatures() {
    for (let i = 0; i < 10 && state.sys.phase === 'creatureAction'; i++) {
        const id = actor();
        const active = state.core.activeCreatureAction;
        if (active?.playerId === id) {
            advance(id);
        } else if (state.core.players[id].actionReady) {
            waitCreature(id);
        } else {
            const next = Object.values(state.core.objects).find(o => o.ownerId === id && o.kind === 'creature' && o.actionReady);
            if (next) waitCreature(id, next.id);
            else advance(id);
        }
    }
    assert.equal(state.sys.phase, 'finalQuickcast');
    returnToPlanning();
}
finishRemainingCreatures();
planRound([1901], [3411], 'initiativeQuickcast');
const beforePlacement = state.core.players['0'].mana;
command(MW.CAST_SPELL, '0', { spellCardId: 1901, manaCost: 2, targetObjectId: wolf });
assert.equal(state.core.players['0'].mana, beforePlacement - 2);
assert(Object.values(state.core.objects).some(o => o.sourceSpellCardId === 1901 && o.revealed === false));
advance('0');
command(MW.CAST_SPELL, '1', { spellCardId: 3411, manaCost: 5, targetObjectId: wolf });
const paymentOption = process.argv[4] ?? 'reveal';
const revealed = command(INTERACTION_COMMANDS.RESPOND, '0', {
    interactionId: getPromptInteractionId(state, 'mw.enchantment-response.reveal'),
    optionId: paymentOption,
});
const shouldCounter = paymentOption === 'reveal';
assert.equal(revealed.events.some(e => e.type === MAGE_WARS_EVENTS.SPELL_COUNTERED), shouldCounter);
assert.equal(state.core.players['0'].mana, beforePlacement - (shouldCounter ? 4 : 2));
console.log('ROUND9_COUNTER ' + JSON.stringify({ countered: shouldCounter, mana: state.core.players['0'].mana, wolfStatus: state.core.objects[wolf].statusTokens }));
advance('1');
finishRemainingCreatures();

planRound([3711], [2811], 'initiativeQuickcast');
advance('1');
command(MW.CAST_SPELL, '0', { spellCardId: 3711, manaCost: 6, targetPlayerId: '0' });
const armor = Object.values(state.core.objects).find(o => o.sourceSpellCardId === 3711);
assert.equal(armor?.anchoredToPlayerId, '0');
console.log('ROUND10_EQUIPMENT ' + JSON.stringify({ armor: armor?.name, mana: state.core.players['0'].mana }));
advance('0');
command(MW.CAST_SPELL, '1', { spellCardId: 2811, manaCost: 5, targetZoneId: 'b2' });
const cleric = Object.values(state.core.objects).find(o => o.sourceSpellCardId === 2811)!.id;
advance('1');
command(MW.MOVE_MAGE, '0', { toZoneId: 'a2' });
advance('0');
finishRemainingCreatures();

planRound([1710], [], 'initiativeQuickcast');
const effectRoll = Number(process.argv[5] ?? 11);
const spellAttack = command(MW.CAST_SPELL, '0', { spellCardId: 1710, manaCost: 4, targetObjectId: cleric }, {
    ...sampleRandom, d: sides => sides === 12 ? effectRoll : sampleRandom.d(sides),
});
assert.equal(spellAttack.events.filter(e => e.type === MAGE_WARS_EVENTS.SPELL_ATTACK_ROLLED).length, 1);
assert.equal(state.core.gameResult, undefined);
console.log('ROUND11_SPELL_ATTACK ' + JSON.stringify({
    target: state.core.objects[cleric] ? { damage: state.core.objects[cleric].damage, status: state.core.objects[cleric].statusTokens } : 'defeated',
    phase: state.sys.phase,
}));
advance('0');
if (state.core.objects[cleric]?.statusTokens[STATUS_TOKEN_IDS.DAZE] === 1) {
    const beforeRestore = state.core.players['1'].mana;
    command(MW.USE_MAGE_ABILITY, '1', {
        abilityId: MAGE_WARS_MAGE_ABILITY_IDS.PRIESTESS_RESTORE_QUICK,
        manaCost: 2,
        targetObjectId: cleric,
        statusTokenIds: [STATUS_TOKEN_IDS.DAZE],
    });
    assert(!state.core.objects[cleric].statusTokens[STATUS_TOKEN_IDS.DAZE]);
    assert.equal(state.core.players['1'].mana, beforeRestore - 2);
    console.log('ROUND11_RESTORE ' + JSON.stringify({ target: cleric, mana: state.core.players['1'].mana }));
}
advance('1');
finishRemainingCreatures();

planRound([3725], [], 'initiativeQuickcast');
advance('1');
command(MW.CAST_SPELL, '0', { spellCardId: 3725, manaCost: 5, targetPlayerId: '0', boundSpellCardId: 3408 });
const wand = Object.values(state.core.objects).find(o => o.sourceSpellCardId === 3725)!.id;
assert.equal(state.core.objects[wand].boundSpellCardId, 3408);
advance('0');
finishRemainingCreatures();

planRound([], [1815], 'initiativeQuickcast');
command(MW.USE_ARENA_OBJECT_ABILITY, '0', {
    objectId: wand, abilityId: MAGE_WARS_OBJECT_ABILITY_IDS.MAGE_STAFF_BIND, manaCost: 3, boundSpellCardId: 3402,
});
assert.equal(state.core.objects[wand].boundSpellCardId, 3402);
console.log('ROUND13_REBIND ' + JSON.stringify({ staff: wand, card: state.core.objects[wand].boundSpellCardId }));
advance('0');
command(MW.CAST_SPELL, '1', { spellCardId: 1815, manaCost: 6, targetObjectId: newWolf });
advance('1');
finishRemainingCreatures();

planRound([2218], [], 'initiativeQuickcast');
advance('1');
command(MW.CAST_SPELL, '0', { spellCardId: 2218, manaCost: 15, targetZoneId: 'a2' });
const lair = Object.values(state.core.objects).find(o => o.sourceSpellCardId === 2218)!.id;
assert.equal(state.core.objects[lair].mana, 0);
advance('0');
finishRemainingCreatures();

assert.equal(state.core.objects[lair].mana, 4);
command(MW.PLAN_OBJECT_SPELL, '0', { objectId: lair, spellCardId: 2812 });
planRound([], [], 'deployment');
const beforeLair = state.core.players['0'].mana;
command(MW.CAST_SPELL, '0', { casterObjectId: lair, spellCardId: 2812, manaCost: 5, targetZoneId: 'a2' });
assert.equal(state.core.objects[lair].mana, 0);
assert.equal(state.core.players['0'].mana, beforeLair - 1);
assert(Object.values(state.core.objects).some(o => o.sourceSpellCardId === 2812 && o.zoneId === 'a2' && !o.actionReady));
console.log('ROUND15_SPAWN ' + JSON.stringify({ lairMana: 0, playerManaCost: 1 }));
advance('0');
advance('1');

const beforeBound = state.core.players['0'];
const castBound = command(MW.CAST_SPELL, '0', { spellCardId: 3402, manaCost: 5, targetObjectId: wolf }, sampleRandom);
assert(castBound.events.some(event => event.type === MAGE_WARS_EVENTS.SPELL_CAST_RESOLVED && event.payload.boundSourceObjectId === wand));
assert.deepEqual(state.core.players['0'].discardSpellCardIds, beforeBound.discardSpellCardIds);
assert.equal(state.core.objects[wand].boundSpellCardId, 3402);
console.log('ROUND15_BOUND ' + JSON.stringify({ mana: state.core.players['0'].mana, boundSpellCardId: 3402 }));
advance('0');
advance('1');
finishRemainingCreatures();

planRound([1809], [3722], 'initiativeQuickcast');
command(MW.CAST_SPELL, '1', { spellCardId: 3722, manaCost: 8, targetPlayerId: '1' });
const bow = Object.values(state.core.objects).find(o => o.sourceSpellCardId === 3722)!.id;
advance('1');
command(MW.CAST_SPELL, '0', { spellCardId: 1809, manaCost: 7, targetObjectId: wolf });
advance('0');
command(MW.DECLARE_EQUIPMENT_ATTACK, '1', { equipmentObjectId: bow, attackProfileId: 'attack-0', targetObjectId: wolf });
const defenseOption = getPromptOptions(state).find(option => option.id.startsWith('defend-'))?.id;
assert(defenseOption);
const defenseRoll = Number(process.argv[6] ?? 12);
assert(Number.isInteger(defenseRoll) && defenseRoll >= 0 && defenseRoll <= 12);
const defense = command(INTERACTION_COMMANDS.RESPOND, '0', {
    interactionId: getPromptInteractionId(state, 'mw.defense.choice'),
    optionId: defenseRoll === 0 ? 'pass' : defenseOption,
}, { ...sampleRandom, d: sides => sides === 12 ? defenseRoll : sampleRandom.d(sides) });
assert.equal(defense.events.some(event => event.type === MAGE_WARS_EVENTS.ARENA_OBJECT_DEFENSE_ROLLED), defenseRoll > 0);
console.log('ROUND16_DEFENSE ' + JSON.stringify({ defenseRoll, miss: defense.events.some(e => e.type === MAGE_WARS_EVENTS.ATTACK_MISSED) }));
advance('1');
command(MW.MOVE_MAGE, '0', { toZoneId: 'b2' });
advance('0');
finishRemainingCreatures();

const finishRandom: RandomFn = { ...fixedRandom, d: sides => sides === 6 ? 6 : 1 };
for (let i = 0; i < 12 && !state.core.gameResult; i++) {
    prepareRound([], []);
    if (actor() === '1') waitCreature('1');
    command(MW.DECLARE_ATTACK, '0', { targetPlayerId: '1' }, finishRandom);
    if (state.core.gameResult) break;
    advance('0');
    finishRemainingCreatures();
}
assert.equal(state.core.gameResult?.winner, '0');
console.log('VICTORY ' + JSON.stringify({ round: state.core.turnNumber, gameResult: state.core.gameResult }));
