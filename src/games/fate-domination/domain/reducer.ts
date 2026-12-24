import { executeFateRinGem, reduceFateRinGem } from './rinGem';
import { afterFateLocationResolved, fateResidualDeploymentRewards, isFateFieldAttack, fateBattlefieldSkillIds } from './battlefieldAttacks';
import { changeFateMana, hasInfiniteFateMana } from './mana';
import { BLACK_MUD_SOURCE, blackMudError } from './blackMudChoice';
import { activateFateArtOfDeath, recordHeavenDressPresence } from './masterState';
import { prepareFatePostBattleEvents } from './postBattleChoice';
import { resolveFateAbilitySource, fateAbilityUsageKey } from './abilitySource';
import { applyFateHeraclesTrial } from './heraclesTrials';
import { reduceFateRound } from './roundLifecycle';
import { applyFateBattleScoreAdjustment, buildFatePublicLocationSnapshot, fateBattleOpponents, fateExcaliburWasInvoked, fateLocationResults } from './battleAwards';
import {nextFateDeploymentSlot,fateDeploymentManaGain,fateOccupiedDeploymentSlots,fateDeploymentTerrain} from './deployment';
import {fateNormalAttackRange,hasFateSpecialAttack,isFateUnlimitedBladeWorksActive,resolveFateAttack,resolveFateAttackConfirmation,selectedFateAttackCost,fateSasakiTsubameAvailable} from './attackSelection';
import { fatePreBattleDefeatEvents } from './preBattleEffects';
import { fatePostPowerDefeatEvents } from './battleEffects';
import { FATE_DEFAULT_HAND_LIMIT, FATE_MANA_PER_COMMAND_SPELL, capFateMana } from './rules';
import { calculateFatePower } from './power';
import type { RandomFn, MatchState } from '../../../engine/types';
import { FATE_MASTER_BY_ID, FATE_SERVANT_BY_ID } from '../data';
import { FATE_BATTLE_LOCATION_ORDER } from './types';
import type { BattleResult, FateDominationCommand, FateDominationCore, FateDominationEvent, LocationId, PlayerState } from './types';
import { reduceFateTokiomiItem, reduceFateGrimoireStep } from './tokiomiItems';
import { resolveFateMovement } from './movement';
import { executeFateAbility, resolveFatePlayerAbility } from './abilityRegistry';
import { fateCopyCandidates, hasLancelotPassiveNoExternalReveal } from './copyEffects';
import { fateRidingFrameId, fateRidingGeneration, isFateBasicAttackDefinition } from './ridingChoice';
import { fateArmyFrameId } from './armyChoice';
import { fateChariotFrameId } from './chariotChoice';
import { prepareFateChariotDraw } from './chariotEvents';
import { fateInvestigationFrameId } from './investigationChoice';
import { projectFateHand } from './handView';
import { createFateAttackDeck, createFateMercuryDeck, resolveAvailableFateIdentities } from './setup';
import {
    addFateRuleModifier,
    canSufferFateDefeat,
    createFateDefeatMarker,
    fateEliminationOutcome,
    normalizeFateRuleState,
    removeFateRuleModifier,
} from './mechanics';

const eventMeta = (command: FateDominationCommand) => ({ sourceCommandType: command.type, timestamp: typeof command.timestamp === 'number' ? command.timestamp : 0 });

function handForForcedReveal(player: PlayerState) {
    return player.hand.filter(card => !player.activeAttackIds.includes(card.id));
}

function revealLancelotAfterSealLoss(player: PlayerState, commandSpells: number) {
    const releases = commandSpells === 0 && player.commandSpells > 0 && player.skills.some(skill => skill.id.split(':')[0] === 'sc_lance_2');
    const ids = releases ? (FATE_SERVANT_BY_ID[player.servantId]?.skillCards ?? []).flatMap(definition => player.skills
        .filter(skill => skill.id.split(':')[0] === definition.id).map(skill => skill.id)) : [];
    return { isRevealed: player.isRevealed || releases, revealedSkillIds: releases ? [...new Set([...player.revealedSkillIds, ...ids])] : player.revealedSkillIds };
}

function fateActionTurnAfterPass(core: FateDominationCore, passingId: string) {
    const activeIds = core.turnOrder.filter(id => core.players[id].locationId && !core.players[id].eliminated);
    return {
        nextActionId: activeIds.find(id => id !== passingId && !core.players[id].hasPassedAction),
        firstBattleId: activeIds[0] ?? core.currentPlayerId,
    };
}

const removePlayerFromBattlefield = (
    battlefield: FateDominationCore['battlefield'],
    playerId: string,
): FateDominationCore['battlefield'] => Object.fromEntries(
    Object.entries(battlefield).map(([locationId, location]) => [
        locationId,
        { ...location, playerIds: location.playerIds.filter((id) => id !== playerId) },
    ]),
) as FateDominationCore['battlefield'];


export function execute(state: MatchState<FateDominationCore>, command: FateDominationCommand, random: RandomFn): FateDominationEvent[] {
    const core = state.core;
    const meta = eventMeta(command);
    switch (command.type) {
        case 'SET_AUTO_ABILITY': return [{type:'FATE_AUTO_ABILITY_PREFERENCE_SET',payload:{playerId:command.playerId,...command.payload},...meta}];
        case 'USE_RIN_GEM': return executeFateRinGem(core, command, random, meta);
        case 'USE_TOKIOMI_ITEM': {
            const owner=core.players[command.payload.ownerId];
            const manaLost=command.payload.item==='gem' ? owner.mana-changeFateMana(owner,-1).mana : undefined;
            return [{type:'FATE_TOKIOMI_ITEM_USED',payload:{...command.payload,playerId:command.playerId,round:core.round,...(manaLost !== undefined ? {manaLost} : {})},...meta}];
        }
        case 'USE_COMMAND_SPELL': {
            const player = core.players[command.playerId];
            const events: FateDominationEvent[] = [{ type: 'COMMAND_SPELL_USED', payload: { playerId: player.id, effect: command.payload.effect, ...(command.payload.effect === 'mana' ? { manaGained: changeFateMana(player, FATE_MANA_PER_COMMAND_SPELL).mana - player.mana } : {}) }, ...meta }];
            if (command.payload.effect === 'battle') {
                const source = { sourceId: 'command-spell', sourceKind: 'rule' as const, ownerId: player.id, controllerId: player.id };
                const id = `command-spell:${core.round}:${player.id}:${player.commandSpells}`;
                events.push({ type: 'FATE_RULE_MODIFIER_ATTACHED', payload: { modifier: { id: `${id}:power`, source, duration: 'round-end', kind: 'power-transform', selector: 'total', target: 'self', operation: 'add', value: 2 } }, ...meta });
                events.push({ type: 'FATE_RULE_MODIFIER_ATTACHED', payload: { modifier: { id: `${id}:win`, source, duration: 'round-end', kind: 'battle-win-reward', playerId: player.id, victoryPoints: 2 } }, ...meta });
            }
            if (command.payload.effect === 'move' && command.payload.targetLocationId && player.locationId) {
                // Preserve rule-owned context through EventCommit revalidation.
                const context = { allowAnyDestination: true, ignoreEngagement: true, free: true };
                const resolution = resolveFateMovement(core, player.id, command.payload.targetLocationId, 'effect', context);
                if (resolution.valid && resolution.path) events.push({ type: 'PLAYER_MOVED', payload: { playerId: player.id, from: player.locationId, to: command.payload.targetLocationId, path: [...resolution.path], mode: 'effect', manaSpent: 0, context }, ...meta });
            }
            return events;
        }
        case 'SELECT_MASTER': return [{ type: 'MASTER_SELECTED', payload: { playerId: command.playerId, masterId: command.payload.masterId }, ...meta }];
        case 'SELECT_SERVANT': { const servant = FATE_SERVANT_BY_ID[command.payload.servantId]; return [{ type: 'SERVANT_SELECTED', payload: { playerId: command.playerId, servantId: servant.id }, ...meta }]; }
        case 'DEPLOY_MASTER': {
            const locationId = command.payload.locationId;
            const deploymentSlot = command.payload.deploymentSlot === undefined ? nextFateDeploymentSlot(core, locationId) : command.payload.deploymentSlot;
            const player = core.players[command.playerId];
            const masterId = player.masterId;
            const printedGain = locationId === 'miyama' && masterId === 'm_shinji' ? 1 : locationId !== 'workshop' ? 0 : masterId === 'm_ryuunosuke' ? 0
                : fateDeploymentManaGain(locationId, deploymentSlot) + (masterId === 'm_kariya' ? 2 : 0);
            const manaGain = Math.max(0, changeFateMana(player, printedGain).mana - player.mana);
            return [{ type: 'MASTER_DEPLOYED', payload: { playerId: command.playerId, locationId, deploymentSlot, manaGain }, ...meta }];
        }
        case 'MOVE_PLAYER': {
            const from = core.players[command.playerId].locationId!;
            const resolution = resolveFateMovement(core, command.playerId, command.payload.locationId, 'normal');
            if (!resolution.valid || !resolution.path || resolution.cost === null) return [];
            return [{ type: 'PLAYER_MOVED', payload: { playerId: command.playerId, from, to: command.payload.locationId, path: [...resolution.path], mode: resolution.mode, manaSpent: resolution.cost }, ...meta }];
        }
        case 'PASS_ACTION': {
            const player = core.players[command.playerId];
            const revealHand = !player.normalAttackPlayed && (player.locationId === 'miyama' || player.locationId === 'shinto')
                && handForForcedReveal(player).length > 0;
            const pass: FateDominationEvent = { type: 'ACTION_PASSED', payload: { playerId: player.id, ...(revealHand && { revealHand: true }) }, ...meta };
            return fateActionTurnAfterPass(core, command.playerId).nextActionId
                ? [pass] : [...fatePreBattleDefeatEvents(core, meta), pass];
        }
        case 'PLAY_SKILL': {
            if (command.payload.skillId === BLACK_MUD_SOURCE) {
                return blackMudError(core, command.playerId) ? [] : [
                    { type: 'FATE_BLACK_MUD_RESOLVED', payload: { playerId: command.playerId, use: true }, ...meta },
                ];
            }
            if(command.payload.playMercury) return [{type:'FATE_MERCURY_PLAYED',payload:{playerId:command.playerId,cardId:command.payload.skillId,manaSpent:hasInfiniteFateMana(core.players[command.playerId])?0:core.players[command.playerId].tokiomiGemActive?1:2},...meta}];
            const skill = resolveFateAbilitySource(core.players[command.playerId],command.payload.skillId, normalizeFateRuleState(core.ruleState).copies)!.skill;
            const definition = resolveFatePlayerAbility(core,command.playerId,skill.id);
            if (!definition) {
                return [{ type: 'FATE_ABILITY_UNIMPLEMENTED', payload: { playerId: command.playerId, skillId: skill.id }, ...meta }];
            }
            if (command.payload.abilityMode === 'yellow-rose') {
                const yellow = core.players[command.playerId].skills.find(item =>
                    item.id.split(':')[0] === 'sc_diarmuid_1' && !core.players[command.playerId].activeSkills.includes(item.id));
                if (!yellow) throw new Error('Validated yellow-rose exchange has no inactive yellow rose');
                return [
                    {
                        type: 'FATE_ABILITY_USED',
                        payload: {
                            playerId: command.playerId,
                            skillId: skill.id,
                            usageKey: fateAbilityUsageKey(skill.id, 'yellow-rose'),
                            manaSpent: 6,
                        },
                        ...meta,
                    },
                    {
                        type: 'FATE_ROSE_EXCHANGED',
                        payload: { playerId: command.playerId, redId: skill.id, yellowId: yellow.id, manaSpent: 0 },
                        ...meta,
                    },
                ];
            }
            if (definition.effects.some(effect => effect.type === 'gilles-water')) {
                const cards = command.payload.waterCards!;
                const manaSpent = fateWaterSelectionCost(core, command.playerId, cards);
                if (manaSpent === undefined) throw new Error('Invalid water attack selection');
                return [
                    { type: 'FATE_ABILITY_USED', payload: { playerId: command.playerId, skillId: skill.id, usageKey: fateAbilityUsageKey(skill.id, 'action'), manaSpent: 0 }, ...meta },
                    { type: 'FATE_WATER_CARDS_PLAYED', payload: { playerId: command.playerId, cards, manaSpent }, ...meta },
                ];
            }
            if (definition.effects.some(effect => effect.type === 'rule-breaker')) {
                const targetPlayerId = command.payload.targetPlayerId!;
                const target = core.players[targetPlayerId];
                const source = { sourceId: skill.id, sourceKind: 'ability' as const, ownerId: command.playerId, controllerId: command.playerId, holderId: command.playerId };
                const events: FateDominationEvent[] = [
                    { type: 'FATE_ABILITY_USED', payload: { playerId: command.playerId, skillId: skill.id, usageKey: fateAbilityUsageKey(skill.id, 'action'), manaSpent: 0 }, ...meta },
                    { type: 'FATE_RULE_BREAKER_USED', payload: { playerId: command.playerId, targetPlayerId }, ...meta },
                ];
                if (target.commandSpells <= 1) events.push({ type: 'FATE_DEFEAT_DECLARED', payload: { playerId: targetPlayerId, sourceId: skill.id, direct: true, markerId: `${core.round}:${skill.id}:${targetPlayerId}` }, ...meta });
                if (target.commandSpells === 0) events.push({ type: 'FATE_RULE_MODIFIER_ATTACHED', payload: { modifier: { id: `${skill.id}:rule-breaker`, source, kind: 'power-transform', selector: 'total', target: 'self', operation: 'add', value: 10, duration: 'round-end' } }, ...meta });
                return events;
            }
            if (definition.effects.some(effect => effect.type === 'sasaki-first-strike')) {
                const powerCardId = command.payload.powerCardId;
                if (!powerCardId) throw new Error('Validated Sasaki first strike has no power basic attack');
                const targetPlayerId = command.payload.targetCardId === undefined ? undefined : fateBattleOpponents(core, command.playerId)
                    .find(id => {
                        const target = core.players[id];
                        const targetAttack = resolveFateAttack(target, command.payload.targetCardId!);
                        return target.activeAttackIds.includes(command.payload.targetCardId!)
                            && !target.faceDownAttackIds.includes(command.payload.targetCardId!)
                            && targetAttack?.kind === 'hand' && isFateBasicAttackDefinition(targetAttack.definition);
                    });
                return [
                    { type: 'FATE_ABILITY_USED', payload: { playerId: command.playerId, skillId: skill.id,
                        usageKey: fateAbilityUsageKey(skill.id, 'battle'), manaSpent: 0 }, ...meta },
                    { type: 'FATE_SASAKI_FIRST_STRIKE_RESOLVED', payload: { playerId: command.playerId, skillId: skill.id,
                        powerCardId, ...(targetPlayerId ? { targetPlayerId, targetCardId: command.payload.targetCardId } : {}) }, ...meta },
                ];
            }
            if (definition.effects.some(effect => effect.type === 'art-of-death')) {
                const player = core.players[command.playerId];
                return [{ type: 'FATE_ART_OF_DEATH_REQUESTED', payload: { playerId: player.id, skillId: skill.id, round: core.round,
                    frameId: `fate:art-of-death:${core.round}:${player.id}:${state.sys.eventStream.nextId}`, terrain: fateDeploymentTerrain(player) }, ...meta }];
            }
            if (definition.effects.some(effect => effect.type === 'riding')) {
                const generation = fateRidingGeneration(state.sys.eventStream.nextId, state.sys.undo.rollbackRevision ?? 0);
                return [{
                    type: 'FATE_RIDING_CHOICE_REQUESTED',
                    payload: {
                        playerId: command.playerId, skillId: skill.id, round: core.round, generation,
                        frameId: fateRidingFrameId(core.round, command.playerId, skill.id, generation),
                    },
                    ...meta,
                }];
            }
            if (definition.effects.some(effect => effect.type === 'create-temporary-attacks')) {
                const generation = fateRidingGeneration(state.sys.eventStream.nextId, state.sys.undo.rollbackRevision ?? 0);
                return [{
                    type: 'FATE_ARMY_CHOICE_REQUESTED',
                    payload: {
                        playerId: command.playerId, skillId: skill.id, round: core.round, generation,
                        frameId: fateArmyFrameId(core.round, command.playerId, skill.id, generation),
                    },
                    ...meta,
                }];
            }
            if (definition.effects.some(effect => effect.type === 'replace-event')) {
                if(!random || !command.payload.targetCardId)throw new Error('Chariot requires a target and authoritative random source');
                const draw=prepareFateChariotDraw(core,command.playerId,command.payload.targetCardId,random);
                if(!draw)throw new Error('Validated chariot target no longer has two drawable events');
                const generation=fateRidingGeneration(state.sys.eventStream.nextId,state.sys.undo.rollbackRevision??0);
                return [{type:'FATE_ABILITY_USED',payload:{playerId:command.playerId,skillId:skill.id,usageKey:fateAbilityUsageKey(skill.id,core.phase),manaSpent:0},...meta},
                    {type:'FATE_CHARIOT_DRAWN',payload:{playerId:command.playerId,skillId:skill.id,round:core.round,generation,frameId:fateChariotFrameId(core.round,command.playerId,skill.id,generation),locationId:draw.locationId,targetId:draw.discarded.id,offered:draw.offered,deck:draw.deck,discard:draw.discard},...meta}];
            }
            if (definition.effects.some(effect => effect.type === 'investigate-hand')) {
                const targetPlayerId=command.payload.targetPlayerId!;
                const offered=projectFateHand(core.players[targetPlayerId]).available;
                const generation=fateRidingGeneration(state.sys.eventStream.nextId,state.sys.undo.rollbackRevision??0);
                return [{type:'FATE_ABILITY_USED',payload:{playerId:command.playerId,skillId:skill.id,usageKey:fateAbilityUsageKey(skill.id,core.phase),manaSpent:0},...meta},
                    {type:'FATE_INVESTIGATION_VIEWED',payload:{playerId:command.playerId,targetPlayerId,skillId:skill.id,round:core.round,generation,frameId:fateInvestigationFrameId(core.round,command.playerId,skill.id,generation),offered},...meta}];
            }
            if (definition.effects.some(effect => effect.type === 'zouken-creator')) {
                const player = core.players[command.playerId];
                const value = command.payload.amount!;
                const source = { sourceId: skill.id, sourceKind: 'ability' as const, ownerId: player.id, controllerId: player.id, holderId: player.id };
                const id = `${player.id}:${skill.id}:${core.phase}`;
                return [
                    { type: 'FATE_ABILITY_USED', payload: { playerId: player.id, skillId: skill.id, usageKey: fateAbilityUsageKey(skill.id, core.phase), manaSpent: value * 2 }, ...meta },
                    { type: 'FATE_RULE_MODIFIER_ATTACHED', payload: { modifier: { id: `${id}:power`, source, kind: 'power-transform', selector: 'total', target: 'self', operation: 'add', value, duration: 'round-end' } }, ...meta },
                    { type: 'FATE_RULE_MODIFIER_ATTACHED', payload: { modifier: { id: `${id}:reward`, source, kind: 'battle-win-reward', playerId: player.id, victoryPoints: value, duration: 'round-end' } }, ...meta },
                ];
            }
            if (definition.effects.some(effect => effect.type === 'copy-proxy')) {
                const baseId = skill.id.split(':')[0];
                const candidate = fateCopyCandidates(core, command.playerId, skill.id).find(item => item.cardId === command.payload.targetCardId);
                const copyEvents = executeFateAbility({
                    sourceId: skill.id, ownerId: command.playerId, playerId: command.playerId,
                    timestamp: typeof command.timestamp === 'number' ? command.timestamp : 0,
                    core, random, skill, targetCardId: command.payload.targetCardId,
                }).events;
                const isGlory = baseId === 'sc_lance_3';
                const events: FateDominationEvent[] = [];
                if (isGlory) events.push({ type: 'COMMAND_SPELL_USED', payload: { playerId: command.playerId, effect: 'copy' }, ...meta });
                events.push({
                    type: 'FATE_ABILITY_USED',
                    payload: {
                        playerId: command.playerId, skillId: skill.id,
                        usageKey: isGlory ? fateAbilityUsageKey(skill.id, 'glory-copy') : fateAbilityUsageKey(skill.id, core.phase),
                        manaSpent: candidate?.manaCost ?? 0,
                    },
                    ...meta,
                });
                return [...events, ...copyEvents];
            }
            const skillEvent: FateDominationEvent = { type: 'FATE_ABILITY_USED', payload: { playerId: command.playerId, skillId: skill.id, usageKey:fateAbilityUsageKey(skill.id,core.phase), manaSpent:resolveFatePlayerAbility(core,command.playerId,skill.id)?.activationCost??0 }, ...meta };
            const abilityEvents = executeFateAbility({
                sourceId: skill.id,
                ownerId: command.playerId,
                playerId: command.playerId,
                timestamp: typeof command.timestamp === 'number' ? command.timestamp : 0,
                core,
                random,
                skill,
                targetPlayerId: command.payload.targetPlayerId,
                targetLocationId: command.payload.targetLocationId,
                targetCardId: command.payload.targetCardId,
                replacementCardId: command.payload.replacementCardId,
            }).events;
            return [skillEvent, ...abilityEvents];
        }
        case 'SELECT_ATTACK_CARD': { const selected = core.players[command.playerId].selectedAttackIds.includes(command.payload.cardId); return [{ type: 'ATTACK_CARD_SELECTED', payload: { playerId: command.playerId, cardId: command.payload.cardId, selected: !selected, faceDown: command.payload.faceDown }, ...meta }]; }
        case 'CONFIRM_ATTACK': {
            const attackCore=resolveFateAttackConfirmation(core,command.playerId,command.payload);
            if(!attackCore)throw new Error('CONFIRM_ATTACK reached execute without a valid selection');
            const player=attackCore.players[command.playerId];
            const cardIds=[...player.selectedAttackIds];
            const faceDownIds=[...(player.selectedFaceDownIds??[])];
            const publicCards=cardIds.filter(id=>!faceDownIds.includes(id)).flatMap(id=>{
                const attack=resolveFateAttack(player,id,normalizeFateRuleState(core.ruleState).copies);
                return attack ? [{id,name:attack.definition.name,assetPath:attack.definition.assetPath}] : [];
            });
            return [{type:'ATTACKS_CONFIRMED',payload:{playerId:player.id,cardIds,faceDownIds,
                publicCards,
                revealHand:['miyama','shinto'].includes(player.locationId??'')&&cardIds.every(id=>faceDownIds.includes(id)),
                ...(command.payload.gateTraits && {gateTraits:command.payload.gateTraits}),
                power:calculateFatePower(attackCore,player.id,cardIds),manaSpent:selectedFateAttackCost(player,core.round), ...(command.payload.removeBurn ? { removeBurn: true } : {}),
            },...meta}];
        }
        case 'INSPECT_CARD': return [{ type: 'CARD_INSPECTED', payload: { playerId: command.playerId, cardId: command.payload.cardId }, ...meta }];
        case 'RESOLVE_LOCATION': {
            const locationId = command.payload.locationId;
            const initialResults = fateLocationResults(core, locationId);
            const defeatEvents = fatePostPowerDefeatEvents(core, locationId, initialResults, meta);
            const postPowerCore = defeatEvents.reduce(reduce, core);
            const results = defeatEvents.length ? fateLocationResults(postPowerCore, locationId) : initialResults;
            const noblePlayerIds = results.filter(result => {
                const player = postPowerCore.players[result.playerId];
                return player.isRevealed && fateExcaliburWasInvoked(player);
            }).map(result => result.playerId);
            const events: FateDominationEvent[] = [...defeatEvents, {
                type: 'LOCATION_RESOLVED',
                payload: {
                    locationId, results, noblePlayerIds, round: core.round, frameId: core.battleResolution?.frameId,
                    shinjiSealLosses: results.filter(result => result.status === 'deferred' && postPowerCore.players[result.playerId].masterId === 'm_shinji' && postPowerCore.players[result.playerId].commandSpells > 0).map(result => result.playerId),
                    snapshot: buildFatePublicLocationSnapshot(postPowerCore, locationId, results),
                },
                ...meta,
            }];
            const projectedResults = [...postPowerCore.resolvedResults, ...results];
            const resolvedCount = core.resolvedLocations.includes(locationId)
                ? core.resolvedLocations.length
                : core.resolvedLocations.length + 1;
            const battleLocationCount = core.battleResolution?.locationIds.length ?? FATE_BATTLE_LOCATION_ORDER.length;
            if (resolvedCount < battleLocationCount) return events;
            return [...events,...prepareFatePostBattleEvents(events.reduce(reduce, core),projectedResults,random,meta)];
        }
        case 'ADVANCE_PHASE': {
            const events: FateDominationEvent[] = [];
            const preparing = core.players[command.playerId];
            if (core.phase === 'preparation' && preparing.collapseActive && !(core.phaseCompletedPlayerIds ?? []).includes(command.playerId)) {
                const hand = preparing.hand.map(card => ({ id: card.id, definition: resolveFateAttack(preparing, card.id)?.definition }));
                const servant = FATE_SERVANT_BY_ID[preparing.servantId];
                const skills = (servant?.skillCards ?? []).flatMap((definition, index) => {
                    const skill = preparing.skills.find(item => item.id.split(':')[0] === definition.id);
                    return skill && !preparing.activeSkills.includes(skill.id) && !fateBattlefieldSkillIds(core, preparing.id).includes(skill.id) ? [{ id: skill.id, definition: { name: skill.name, assetPath: servant.skillAssetPaths[index], attack: typeof skill.power === 'number' && skill.type !== '被动' } }] : [];
                });
                const pool = [...hand.flatMap(({id,definition}) => definition ? [{ id, name: definition.name, assetPath: definition.assetPath, attack: true }] : []), ...skills.map(({id,definition}) => ({id,...definition}))];
                events.push({ type: 'FATE_COLLAPSE_REVEALED', payload: { playerId: preparing.id, card: random.shuffle(pool)[0] }, ...meta });
            }
            if (core.phase === 'preparation' && core.round === 1 && !(core.phaseCompletedPlayerIds ?? []).includes(command.playerId)) {
                const player = core.players[command.playerId];
                const initialHandAlreadyDealt = (core.initialAttackHandDealtPlayerIds ?? []).includes(command.playerId)
                    || (Array.isArray(player?.hand) && player.hand.length > 0);
                if (!initialHandAlreadyDealt) {
                    const identities = command.payload?.identities ?? resolveAvailableFateIdentities(core, command.playerId, state.sys?.undo?.aiSeatIds);
                    if (!identities.masterId || !identities.servantId) throw new Error('Fate preparation reached execute without available identities');
                    if (identities.masterId !== player.masterId)
                        events.push({ type: 'MASTER_SELECTED', payload: { playerId: command.playerId, masterId: identities.masterId }, ...meta });
                    if (identities.servantId !== player.servantId)
                        events.push({ type: 'SERVANT_SELECTED', payload: { playerId: command.playerId, servantId: identities.servantId }, ...meta });
                    events.push({
                        type: 'INITIAL_ATTACK_HAND_DEALT',
                        payload: { playerId: command.playerId, deck: random.shuffle(createFateAttackDeck(command.playerId, identities.servantId, identities.masterId)),
                            ...(identities.masterId === 'm_kayneth' ? { mercuryDeck: random.shuffle(createFateMercuryDeck(command.playerId)) } : {}) },
                        ...meta,
                    });
                }
            }
            if (core.phase === 'preparation' || core.phase === 'outpost' || (core.phase === 'battle' && !core.battleResolution)) {
                const nextPlayerId = core.turnOrder.find(id => !core.players[id].eliminated && id !== command.playerId && !(core.phaseCompletedPlayerIds ?? []).includes(id));
                if (nextPlayerId) return [...events, { type: 'FATE_PHASE_PLAYER_FINISHED', payload: { playerId: command.playerId, nextPlayerId }, ...meta }];
            }
            if (core.phase === 'battle') {
                if (!core.battleResolution) {
                    const frameId = `fate:battle:${core.round}`;
                    const locationEvents: FateDominationEvent[] = [];
                    const allResults: BattleResult[] = [...core.resolvedResults];
                    let locationCore = core;
                    for (const locationId of FATE_BATTLE_LOCATION_ORDER) {
                        if (locationCore.resolvedLocations.includes(locationId)) continue;
                        const initialResults = fateLocationResults(locationCore, locationId);
                        const defeatEvents = fatePostPowerDefeatEvents(locationCore, locationId, initialResults, meta);
                        locationCore = defeatEvents.reduce(reduce, locationCore);
                        const results = defeatEvents.length ? fateLocationResults(locationCore, locationId) : initialResults;
                        const noblePlayerIds = results.filter(result => {
                            const player = locationCore.players[result.playerId];
                            return player.isRevealed && fateExcaliburWasInvoked(player);
                        }).map(result => result.playerId);
                        allResults.push(...results);
                        const locationEvent: FateDominationEvent = {
                            type: 'LOCATION_RESOLVED',
                            payload: {
                                locationId,
                                results,
                                noblePlayerIds,
                                shinjiSealLosses: results.filter(result => result.status === 'deferred' && locationCore.players[result.playerId].masterId === 'm_shinji' && locationCore.players[result.playerId].commandSpells > 0).map(result => result.playerId),
                                round: locationCore.round,
                                frameId,
                                snapshot: buildFatePublicLocationSnapshot(locationCore, locationId, results),
                            },
                            ...meta,
                        };
                        locationEvents.push(...defeatEvents, locationEvent);
                        locationCore = reduce(locationCore, locationEvent);
                    }
                    const battleCore: FateDominationCore = {
                        ...locationCore,
                        battleResolution: {
                            frameId,
                            round: core.round,
                            locationIds: [...FATE_BATTLE_LOCATION_ORDER],
                            resolvedLocationIds: [...FATE_BATTLE_LOCATION_ORDER],
                            step: 'awards',
                        },
                        resolvedLocations: [...FATE_BATTLE_LOCATION_ORDER],
                        resolvedResults: allResults,
                    };
                    return [
                        {
                            type: 'FATE_BATTLE_RESOLUTION_STARTED',
                            payload: {
                                frameId,
                                round: core.round,
                                locationIds: [...FATE_BATTLE_LOCATION_ORDER],
                            },
                            ...meta,
                        },
                        ...locationEvents,
                        ...prepareFatePostBattleEvents(battleCore, allResults, random, meta),
                    ];
                }
                if (core.battleResolution.step !== 'awards') return [];
                return prepareFatePostBattleEvents(core,core.resolvedResults,random,meta);
            }
            return [...events, { type: 'PHASE_ADVANCED', payload: { phase: core.phase === 'preparation' ? 'outpost' : 'action', round: core.round, currentPlayerId: core.turnOrder.find(id => !core.players[id].eliminated) ?? core.currentPlayerId }, ...meta }];
        }
        default: return [];
    }
}

export function reduce(state: FateDominationCore, event: FateDominationEvent): FateDominationCore {
    switch (event.type) {
        case 'FATE_AUTO_ABILITY_PREFERENCE_SET': {
            const {playerId,abilityId,enabled}=event.payload;
            const player=state.players[playerId];
            return {...state,players:{...state.players,[playerId]:{...player,autoAbilityPreferences:{...player.autoAbilityPreferences,[abilityId]:enabled}}}};
        }
        case 'FATE_HERACLES_TRIAL': return applyFateHeraclesTrial(state, event);
        case 'FATE_RIN_GEM_USED': return reduceFateRinGem(state, event);
        case 'FATE_RIN_SEAL_SETTLED': {
            const player = state.players[event.payload.playerId];
            return { ...state, players: { ...state.players, [player.id]: { ...player, ...changeFateMana(player, -event.payload.manaLost), commandSpells: Math.max(0, player.commandSpells - event.payload.sealLost), rinManaSealDebt: 0 } } };
        }
        case 'FATE_TOKIOMI_ITEM_USED': return reduceFateTokiomiItem(state, event);
        case 'FATE_TOKIOMI_GRIMOIRE_STEP': return reduceFateGrimoireStep(state, event);
        case 'FATE_FIREBALL_RESOLVED': {
            const players = { ...state.players };
            for (const id of event.payload.targetPlayerIds) players[id] = { ...players[id], burnMarkers: (players[id].burnMarkers ?? 0) + 1 };
            return { ...state, players };
        }
        case 'COMMAND_SPELL_USED': {
            const player = state.players[event.payload.playerId];
            const commandSpells = Math.max(0, player.commandSpells - 1);
            return { ...state, players: { ...state.players, [player.id]: {
                ...player,
                commandSpells,
                ...(player.masterId === 'm_rin' && state.round === 1 ? { rinFirstRoundSealUsed: true, rinManaSealDebt: (player.rinManaSealDebt ?? 0) + (event.payload.effect === 'mana' && (event.payload.manaGained ?? 0) > 0 ? 4 : 0) } : {}),
                ...changeFateMana(player, player.masterId === 'm_zouken' && event.payload.effect === 'copy'
                    ? -FATE_MANA_PER_COMMAND_SPELL : event.payload.effect === 'mana' ? FATE_MANA_PER_COMMAND_SPELL : 0),
                ...revealLancelotAfterSealLoss(player, commandSpells),
            } } };
        }
        case 'MASTER_SELECTED': {
            const player = state.players[event.payload.playerId];
            const master = FATE_MASTER_BY_ID[event.payload.masterId];
            if (!master) return state;
            const skills = [...(master.skills ?? []), ...(FATE_SERVANT_BY_ID[player.servantId]?.skillCards ?? [])]
                .map((skill, index) => ({ ...skill, id: `${skill.id ?? skill.name}:${index}` }));
            return {
                ...state,
                players: {
                    ...state.players,
                    [player.id]: {
                        ...player,
                        masterId: master.id,
                        nemesisPlayerId: master.id === 'm_kariya' ? state.playerIds[(state.playerIds.indexOf(player.id) + 1) % state.playerIds.length] : undefined,
                        collapseActive: false,
                        collapseDraw: undefined,
                        manualIdentitySelection: event.sourceCommandType === 'SELECT_MASTER'
                            ? { ...player.manualIdentitySelection, masterId: true } : player.manualIdentitySelection,
                        mana: capFateMana(master.id, (master.initMana ?? 4) + state.situation.printedMana),
                        manaGainedThisRound: master.id === 'm_zouken' ? capFateMana(master.id, (master.initMana ?? 4) + state.situation.printedMana) - (master.initMana ?? 4) : undefined,
                        rinGems: master.id === 'm_rin' ? 10 : undefined, rinGemUses: undefined, rinFirstRoundSealUsed: undefined, rinManaSealDebt: undefined,
                        blackMudActive: undefined,
                        corruptedGrailActive: undefined,
                        commandSpells: master.initialCommandSpells ?? 3,
                        skills,
                        activeSkills: [],
                    },
                },
            };
        }
        case 'SERVANT_SELECTED': {
            const player = state.players[event.payload.playerId];
            const servant = FATE_SERVANT_BY_ID[event.payload.servantId];
            if (!servant) return state;
            const hasLegacyDeck = Array.isArray(event.payload.deck);
            const deck = hasLegacyDeck ? event.payload.deck! : createFateAttackDeck(player.id, servant.id);
            const skills = [...(FATE_MASTER_BY_ID[player.masterId]?.skills ?? []), ...(servant.skillCards ?? [])]
                .map((skill, index) => ({ ...skill, id: `${skill.id ?? skill.name}:${index}` }));
            const initialAttackHandDealtPlayerIds = new Set(state.initialAttackHandDealtPlayerIds ?? []);
            if (hasLegacyDeck) initialAttackHandDealtPlayerIds.add(player.id);
            return {
                ...state,
                players: {
                    ...state.players,
                    [event.payload.playerId]: {
                        ...player,
                        servantId: event.payload.servantId,
                        manualIdentitySelection: !hasLegacyDeck && event.sourceCommandType === 'SELECT_SERVANT'
                            ? { ...player.manualIdentitySelection, servantId: true } : player.manualIdentitySelection,
                        hand: hasLegacyDeck ? deck.slice(0, FATE_DEFAULT_HAND_LIMIT) : [],
                        deck: hasLegacyDeck ? deck.slice(FATE_DEFAULT_HAND_LIMIT) : deck,
                        skills,
                        activeSkills: [],
                    },
                },
                initialAttackHandDealtPlayerIds: [...initialAttackHandDealtPlayerIds],
                pendingChoice: { kind: null },
                actionNotice: hasLegacyDeck ? '身份已确认，可以开始本轮准备。' : '身份已更新，完成准备时抽取起手牌。',
            };
        }
        case 'INITIAL_ATTACK_HAND_DEALT': {
            const player = state.players[event.payload.playerId];
            const initialAttackHandDealtPlayerIds = new Set(state.initialAttackHandDealtPlayerIds ?? []);
            initialAttackHandDealtPlayerIds.add(player.id);
            return {
                ...state,
                players: {
                    ...state.players,
                    [player.id]: {
                        ...player,
                        manualIdentitySelection: undefined,
                        mercuryDeck: event.payload.mercuryDeck,
                        hand: event.payload.deck.slice(0, FATE_DEFAULT_HAND_LIMIT),
                        deck: event.payload.deck.slice(FATE_DEFAULT_HAND_LIMIT),
                    },
                },
                initialAttackHandDealtPlayerIds: [...initialAttackHandDealtPlayerIds],
            };
        }
        case 'MASTER_DEPLOYED': {
            const deployedPlayer = state.players[event.payload.playerId];
            const player = event.payload.locationId === 'workshop' ? activateFateArtOfDeath(deployedPlayer) : deployedPlayer;
            const residual = event.payload.locationId === 'workshop' ? fateResidualDeploymentRewards(player) : 0;
            const battlefield = { ...state.battlefield };
            Object.keys(battlefield).forEach((id) => {
                battlefield[id as LocationId] = {
                    ...battlefield[id as LocationId],
                    playerIds: battlefield[id as LocationId].playerIds.filter((pid) => pid !== event.payload.playerId),
                };
            });
            battlefield[event.payload.locationId] = {
                ...battlefield[event.payload.locationId],
                playerIds: [...battlefield[event.payload.locationId].playerIds, event.payload.playerId],
            };
            const players = {
                ...state.players,
                [event.payload.playerId]: {
                    ...player,
                    locationId: event.payload.locationId,
                    deploymentSlot: event.payload.deploymentSlot,
                    secondaryDeploymentSlot: undefined,
                    ...changeFateMana(player, event.payload.manaGain + residual),
                    victoryPoints: player.victoryPoints + residual * 2,
                },
            };
            return {
                ...state,
                battlefield,
                players,
                pendingChoice: { kind: null },
                actionNotice: '已部署，仍可使用前哨能力；完成后结束本人的前哨阶段。',
            };
        }
        case 'PLAYER_MOVED': {
            const { playerId, from, to, mode, manaSpent, claimBattlefieldTerrain } = event.payload;
            const player = state.players[playerId];
            const battlefield = { ...state.battlefield };
            battlefield[from] = { ...battlefield[from], playerIds: battlefield[from].playerIds.filter(id => id !== playerId) };
            const destination = battlefield[to];
            battlefield[to] = { ...destination, playerIds: [...destination.playerIds, playerId] };
            const claim = claimBattlefieldTerrain && (to === 'miyama' || to === 'shinto');
            const players = { ...state.players, [playerId]: {
                ...player, locationId: to, deploymentSlot: claim ? 0 : null, secondaryDeploymentSlot: claim ? 1 : undefined,
                normalMoveCompleted: player.normalMoveCompleted || mode === 'normal', ...changeFateMana(player, -manaSpent + (event.payload.shinjiManaGain ?? 0)),
            } };
            if (claim) {
                for (const id of destination.playerIds) {
                    if (fateOccupiedDeploymentSlots(players[id]).length) {
                        players[id] = { ...players[id], deploymentSlot: null, secondaryDeploymentSlot: undefined };
                    }
                }
            }
            return { ...state, battlefield, players: state.phase === 'battle' ? recordHeavenDressPresence(players, battlefield) : players, actionCount: state.actionCount + 1, actionNotice: `已移动至${destination.label}。` };
        }
        case 'ACTION_PASSED': {
            const player = state.players[event.payload.playerId];
            const players = { ...state.players, [player.id]: { ...player, hasPassedAction: true, selectedAttackIds: [], selectedFaceDownIds: [],
                forcedRevealedHand: event.payload.revealHand ? handForForcedReveal(player) : player.forcedRevealedHand } };
            const { nextActionId, firstBattleId } = fateActionTurnAfterPass(state, event.payload.playerId);
            const currentPlayerId = nextActionId ?? firstBattleId;
            const range = nextActionId ? fateNormalAttackRange(players[nextActionId]) : undefined;
            return { ...state, players: nextActionId ? players : recordHeavenDressPresence(players, state.battlefield), phase: nextActionId ? state.phase : 'battle', currentPlayerId, phaseCompletedPlayerIds: nextActionId ? state.phaseCompletedPlayerIds : [], currentTurnIndex: state.turnOrder.indexOf(currentPlayerId), pendingChoice: nextActionId ? { kind: 'attack-cards', playerId: nextActionId, minimum: range!.minimum, maximum: range!.maximum } : { kind: 'battle' }, actionNotice: nextActionId ? '已结束行动，轮到下一位玩家。' : '所有玩家结束行动，进入战斗阶段。' };
        }
        case 'FATE_POST_BATTLE_STARTED':
            if(!state.battleResolution)throw new Error('Post-battle choice requires an active battle resolution');
            return {...state,battleResolution:{...state.battleResolution,step:'after-battle'}};
        case 'FATE_ART_OF_DEATH_REQUESTED':
            return state;
        case 'FATE_ART_OF_DEATH_RESOLVED': {
            const { playerId, skillId, choice, amount } = event.payload;
            const player = state.players[playerId];
            return { ...state, players: { ...state.players, [playerId]: { ...player,
                deploymentSlot: null,
                secondaryDeploymentSlot: undefined,
                activeSkills: player.activeSkills.filter(id => id !== skillId),
                ...changeFateMana(player, choice === 'mana' ? amount : 0),
                victoryPoints: player.victoryPoints + (choice === 'score' ? amount : 0),
            } } };
        }
        case 'FATE_BLACK_MUD_REQUESTED': return state;
        case 'FATE_BLACK_MUD_RESOLVED': {
            const player = state.players[event.payload.playerId];
            return { ...state, players: { ...state.players, [player.id]: { ...player,
                ...changeFateMana(player, event.payload.use ? -2 : 0),
                victoryPoints: player.victoryPoints + (event.payload.use ? 2 : 0),
                usedAbilityIds: [...player.usedAbilityIds, BLACK_MUD_SOURCE],
            } } };
        }
        case 'FATE_POST_BATTLE_SEAL_CHOSEN': {
            const player=state.players[event.payload.playerId];
            return {...state,players:{...state.players,[player.id]:{...player,
                ...(player.masterId === 'm_zouken' && event.payload.restore ? changeFateMana(player, FATE_MANA_PER_COMMAND_SPELL) : {}),
                commandSpells:player.commandSpells+(event.payload.restore && player.masterId !== 'm_zouken'?1:0)}}};
        }
        case 'FATE_ZOUKEN_DRAIN_RESOLVED': {
            const { playerId, targetPlayerId, amount } = event.payload;
            if (!targetPlayerId || amount <= 0) return state;
            const player = state.players[playerId];
            const target = state.players[targetPlayerId];
            return { ...state, players: { ...state.players,
                [playerId]: { ...player, ...changeFateMana(player, amount) },
                [targetPlayerId]: { ...target, ...changeFateMana(target, -amount) },
            } };
        }
        case 'FATE_ANGRA_CURSE_DISCARDED': {
            const player = state.players[event.payload.playerId];
            const ids = new Set(event.payload.cardIds);
            const discarded = player.hand.filter(card => ids.has(card.id));
            return { ...state, players: { ...state.players, [player.id]: { ...player,
                hand: player.hand.filter(card => !ids.has(card.id)), discard: [...player.discard, ...discarded],
            } } };
        }
        case 'FATE_ANGRA_CURSE_RESOLVED': {
            const { playerId, winnerPlayerId, amount } = event.payload;
            if (!winnerPlayerId || amount <= 0) return state;
            return applyFateBattleScoreAdjustment(state, {
                ...event,
                type: 'FATE_BATTLE_SCORE_ADJUSTED',
                payload: { sourceId: 'sc_angra_1', changes: [{ playerId, amount }, { playerId: winnerPlayerId, amount: -amount }] },
            });
        }
        case 'FATE_MANA_GAINED': {
            const player=state.players[event.payload.playerId];
            return {...state,players:{...state.players,[player.id]:{...player,...changeFateMana(player,event.payload.amount)}}};
        }
        case 'FATE_BATTLE_SCORE_ADJUSTED': return applyFateBattleScoreAdjustment(state, event);
        case 'FATE_CARDS_DRAWN': {
            const player=state.players[event.payload.playerId];
            if (isFateUnlimitedBladeWorksActive(player) && !event.payload.allowDuringUnlimitedBladeWorks) return state;
            return {...state,players:{...state.players,[player.id]:{...player,hand:[...player.hand,...event.payload.drawn],deck:event.payload.deck,discard:event.payload.discard}}};
        }
        case 'FATE_AVENGERS_RECOVERED': {
            const player = state.players[event.payload.playerId];
            const ids = new Set(event.payload.cardIds);
            const recovered = player.discard.filter(card => ids.has(card.id));
            return { ...state, players: { ...state.players, [player.id]: { ...player,
                hand: [...player.hand, ...recovered], discard: player.discard.filter(card => !ids.has(card.id)),
                activeAttackIds: event.payload.asAttack ? [...player.activeAttackIds, ...recovered.map(card => card.id)] : player.activeAttackIds,
                ...(event.payload.asAttack && recovered.length ? { playedSpecialAttackThisRound: true, playedFaceUpAttackThisRound: true } : {}),
            } } };
        }
        case 'FATE_MERCURY_DRAWN': {
            const player=state.players[event.payload.playerId];
            return {...state,players:{...state.players,[player.id]:{...player,hand:[...player.hand,event.payload.drawn],mercuryDeck:event.payload.deck}}};
        }
        case 'FATE_TIME_CONTROL_PLAYED': {
            const player=state.players[event.payload.playerId], cardId=event.payload.cardId;
            return {...state,players:{...state.players,[player.id]:{...player,activeAttackIds:[...player.activeAttackIds,cardId],faceDownAttackIds:[...player.faceDownAttackIds,cardId]}}};
        }
        case 'FATE_MERCURY_PLAYED': {
            const player=state.players[event.payload.playerId], cardId=event.payload.cardId;
            return {...state,players:{...state.players,[player.id]:{...player,...changeFateMana(player,-event.payload.manaSpent),activeAttackIds:[...player.activeAttackIds,cardId],playedFaceUpAttackThisRound:true,playedSpecialAttackThisRound:player.playedSpecialAttackThisRound || hasFateSpecialAttack(player,[cardId])}}};
        }
        case 'FATE_MERCURY_EFFECT': {
            const player=state.players[event.payload.playerId], {cardId,effect}=event.payload;
            return {...state,players:{...state.players,[player.id]:{...player,...(effect==='boil' ? {ignoreDefeatThisRound:true} : {attackPowerBonuses:{...player.attackPowerBonuses,[cardId]:(player.attackPowerBonuses?.[cardId]??0)+2}})}}};
        }
        case 'FATE_ORIGIN_BULLET_HIT': {
            const {playerId,targetPlayerId,cardId,manaLost}=event.payload;
            const player=state.players[playerId], target=state.players[targetPlayerId];
            return {...state,players:{...state.players,[targetPlayerId]:{...target,...changeFateMana(target,-manaLost)},[playerId]:{...player,attackPowerBonuses:{...player.attackPowerBonuses,[cardId]:(player.attackPowerBonuses?.[cardId]??0)+manaLost*2}}}};
        }
        case 'FATE_QUADRUPLE_SPEED': {
            const {playerId,closedCardId,originCardId}=event.payload, player=state.players[playerId];
            const closedSkill=player.activeSkills.includes(closedCardId);
            return {...state,players:{...state.players,[playerId]:{...player,
                activeSkills:closedSkill ? player.activeSkills.filter(id=>id!==closedCardId) : player.activeSkills,
                faceDownAttackIds:[...player.faceDownAttackIds.filter(id=>id!==originCardId),...(!closedSkill?[closedCardId]:[])],
                playedFaceUpAttackThisRound:true,
            }}};
        }
        case 'FATE_ABILITY_USED': {
            const player=state.players[event.payload.playerId];
            return {...state,players:{...state.players,[player.id]:{...player,...changeFateMana(player,-(event.payload.manaSpent??0)),usedAbilityIds:[...player.usedAbilityIds,event.payload.usageKey??event.payload.skillId]}}};
        }
        case 'FATE_ROSE_EXCHANGED': {
            const player = state.players[event.payload.playerId];
            const activeSkills = [
                ...player.activeSkills.filter(id => id !== event.payload.redId),
                ...(!player.activeSkills.includes(event.payload.yellowId) ? [event.payload.yellowId] : []),
            ];
            return {
                ...state,
                players: {
                    ...state.players,
                    [player.id]: {
                        ...player,
                        activeSkills,
                        activeSkillRounds: { ...(player.activeSkillRounds ?? {}), [event.payload.yellowId]: state.round },
                        playedSpecialAttackThisRound: true,
                        playedFaceUpAttackThisRound: true,
                    },
                },
                actionNotice: '破魔的红蔷薇已关闭，必灭的黄蔷薇加入攻击。',
            };
        }
        case 'FATE_YELLOW_ROSE_SKILL_REMOVED': {
            const owner = state.players[event.payload.playerId];
            const target = state.players[event.payload.targetPlayerId];
            const skill = target?.skills.find(item => item.id === event.payload.skillId);
            if (!owner || !target || !skill || target.activeSkills.includes(skill.id)) return state;
            return {
                ...state,
                players: {
                    ...state.players,
                    [owner.id]: {
                        ...owner,
                        yellowRoseRemovedSkills: [...(owner.yellowRoseRemovedSkills ?? []), { targetPlayerId: target.id, skill }],
                    },
                    [target.id]: {
                        ...target,
                        skills: target.skills.filter(item => item.id !== skill.id),
                    },
                },
            };
        }
        case 'FATE_SASAKI_FIRST_STRIKE_RESOLVED': {
            const player = state.players[event.payload.playerId];
            const target = event.payload.targetPlayerId ? state.players[event.payload.targetPlayerId] : undefined;
            const targetCardId = event.payload.targetCardId;
            return {
                ...state,
                players: {
                    ...state.players,
                    [player.id]: {
                        ...player,
                        ...changeFateMana(player, 2),
                        activeAttackIds: [...player.activeAttackIds, event.payload.powerCardId],
                        faceDownAttackIds: [...new Set([...player.faceDownAttackIds, event.payload.skillId])],
                        playedFaceUpAttackThisRound: true,
                    },
                    ...(target && targetCardId ? {
                        [target.id]: {
                            ...target,
                            faceDownAttackIds: [...new Set([...target.faceDownAttackIds, targetCardId])],
                        },
                    } : {}),
                },
                actionNotice: targetCardId ? '一之太刀：追加力量基础攻击并关闭一张对手基础攻击。' : '一之太刀：追加力量基础攻击。',
            };
        }
        case 'FATE_RIDING_CHOICE_REQUESTED': return state;
        case 'FATE_ARMY_CHOICE_REQUESTED': return state;
        case 'FATE_TEMPORARY_ATTACKS_CREATED': {
            const player = state.players[event.payload.playerId];
            const createdIds = event.payload.cards.map(card => card.id);
            return {
                ...state,
                players: {
                    ...state.players,
                    [player.id]: {
                        ...player,
                        hand: [...player.hand, ...event.payload.cards],
                        activeAttackIds: [...player.activeAttackIds, ...createdIds],
                        temporaryAttackIds: [...(player.temporaryAttackIds ?? []), ...createdIds],
                        playedFaceUpAttackThisRound: true,
                    },
                },
                actionNotice: `王之军势：创造并激活${createdIds.length}张临时基础攻击。`,
            };
        }
        case 'FATE_RIDING_CARDS_PLAYED': {
            const player = state.players[event.payload.playerId];
            return {
                ...state,
                players: {
                    ...state.players,
                    [player.id]: {
                        ...player,
                        ...changeFateMana(player, -event.payload.manaSpent),
                        activeAttackIds: [...player.activeAttackIds, ...event.payload.cardIds],
                        ...(hasFateSpecialAttack(player, event.payload.cardIds) && { playedSpecialAttackThisRound: true }),
                        ...(event.payload.cardIds.length > 0 && { playedFaceUpAttackThisRound: true }),
                    },
                },
                actionNotice: `坐骑召唤：明置打出${event.payload.cardIds.length}张手牌。`,
            };
        }
        case 'FATE_WATER_CARDS_PLAYED': {
            const player = state.players[event.payload.playerId];
            const waterAttackTypes = { ...player.waterAttackTypes, ...Object.fromEntries(event.payload.cards.map(card => [card.cardId, card.type])) };
            return { ...state, players: { ...state.players, [player.id]: { ...player,
                ...changeFateMana(player, -event.payload.manaSpent), waterAttackTypes,
                activeAttackIds: [...player.activeAttackIds, ...event.payload.cards.map(card => card.cardId)],
                ...(event.payload.cards.length > 0 && { playedFaceUpAttackThisRound: true }),
            } } };
        }
        case 'FATE_RULE_BREAKER_USED': {
            const actor = state.players[event.payload.playerId];
            const target = state.players[event.payload.targetPlayerId];
            const ruleBreaker = actor.skills.find(skill => skill.id.split(':')[0] === 'sc_medea_np');
            const players = {
                ...state.players,
                [actor.id]: {
                    ...actor,
                    ruleBreakerUsed: true,
                    ...(ruleBreaker ? {
                        skills: actor.skills.filter(skill => skill.id !== ruleBreaker.id),
                        activeSkills: actor.activeSkills.filter(skillId => skillId !== ruleBreaker.id),
                        removedSkills: [...(actor.removedSkills ?? []), ruleBreaker],
                    } : {}),
                },
            };
            const commandSpells = Math.max(0, target.commandSpells - 1);
            players[target.id] = { ...players[target.id], commandSpells, ...revealLancelotAfterSealLoss(target, commandSpells) };
            return { ...state, players };
        }
        case 'FATE_MEDEA_RULE_BREAKER_RECOVERED': {
            const player = state.players[event.payload.playerId];
            const skill = player?.removedSkills?.find(item => item.id === event.payload.skillId);
            if (!player || !skill || player.skills.some(item => item.id === skill.id)) return state;
            return {
                ...state,
                players: {
                    ...state.players,
                    [player.id]: {
                        ...player,
                        skills: [...player.skills, skill],
                        removedSkills: player.removedSkills?.filter(item => item.id !== skill.id),
                    },
                },
            };
        }
        // Historical events meant pay + activate + use. Keep replay semantics while new uses emit FATE_ABILITY_USED.
        case 'SKILL_PLAYED': {
            const player = state.players[event.payload.playerId];
            const skill = player.skills.find((item) => item.id === event.payload.skillId);
            const players = {
                ...state.players,
                [event.payload.playerId]: {
                    ...player,
                    ...changeFateMana(player, -event.payload.manaSpent),
                    activeSkills: [...player.activeSkills, event.payload.skillId],
                    ...(hasFateSpecialAttack(player, [event.payload.skillId]) && { playedSpecialAttackThisRound: true }),
                    ...(resolveFateAttack(player, event.payload.skillId) && { playedFaceUpAttackThisRound: true }),
                    usedAbilityIds: [...player.usedAbilityIds, event.payload.skillId],
                },
            };
            return { ...state, players, actionNotice: `已发动技能【${skill?.name ?? event.payload.skillId}】。` };
        }
        case 'FATE_ABILITY_UNIMPLEMENTED':
            return { ...state, actionNotice: `技能【${event.payload.skillId}】尚未接入权威效果，未扣除资源。` };
        case 'FATE_CHARIOT_DRAWN': {
            const {locationId,targetId,deck,discard}=event.payload;
            const events=state.currentEvents[locationId].filter(card=>card.id!==targetId);
            return {...state,currentEvents:{...state.currentEvents,[locationId]:events},battlefield:{...state.battlefield,[locationId]:{...state.battlefield[locationId],eventCards:events}},eventDeck:deck,eventDiscard:discard,eventDeckCount:deck.length,eventDiscardCount:discard.length};
        }
        case 'FATE_CHARIOT_RESOLVED': {
            const {locationId,selected,deck,discard}=event.payload;
            const events=[...state.currentEvents[locationId],selected];
            return {...state,currentEvents:{...state.currentEvents,[locationId]:events},battlefield:{...state.battlefield,[locationId]:{...state.battlefield[locationId],eventCards:events}},miyamaEvent:locationId==='miyama' ? events[0] : state.miyamaEvent,eventDeck:deck,eventDiscard:discard,eventDeckCount:deck.length,eventDiscardCount:discard.length};
        }
        case 'FATE_INVESTIGATION_VIEWED': return state;
        case 'FATE_INVESTIGATION_RESOLVED': {
            const {playerId,targetPlayerId,round,cardId}=event.payload;
            if(!cardId)return state;
            const target=state.players[targetPlayerId],card=target.hand.find(item=>item.id===cardId);
            if(!card)throw new Error('Investigated hand card no longer exists');
            const changedTarget={...target,hand:target.hand.filter(item=>item.id!==cardId),deck:[card,...target.deck]};
            const players={...state.players,[targetPlayerId]:changedTarget};
            players[playerId]={...players[playerId],investigationBlockedRound:round+1};
            return {...state,players};
        }
        case 'FATE_RULE_MODIFIER_ATTACHED':
            return { ...state, ruleState: addFateRuleModifier(normalizeFateRuleState(state.ruleState), event.payload.modifier) };
        case 'FATE_RULE_MODIFIER_REMOVED':
            return { ...state, ruleState: removeFateRuleModifier(normalizeFateRuleState(state.ruleState), event.payload.modifierId) };
        case 'FATE_COPY_PROXY_CREATED': {
            const record = event.payload.record;
            const controller = state.players[record.context.controllerId];
            const updatedPlayers = controller && record.copyMode === 'glory-copy'
                ? {
                    ...state.players,
                    [controller.id]: {
                        ...controller,
                        activeSkills: controller.activeSkills.includes(record.proxyCardId) ? controller.activeSkills : [...controller.activeSkills, record.proxyCardId],
                        revealedSkillIds: controller.revealedSkillIds.includes(record.proxyCardId) ? controller.revealedSkillIds : [...controller.revealedSkillIds, record.proxyCardId],
                    },
                }
                : state.players;
            return { ...state, players: updatedPlayers, ruleState: { ...normalizeFateRuleState(state.ruleState), copies: [...normalizeFateRuleState(state.ruleState).copies.filter((entry) => entry.id !== record.id), record] } };
        }
        case 'FATE_BATTLE_RESOLUTION_STARTED':
            return {
                ...state,
                battleResolution: {
                    frameId: event.payload.frameId,
                    round: event.payload.round,
                    locationIds: [...event.payload.locationIds],
                    resolvedLocationIds: [],
                    step: 'locations',
                },
            };
        case 'FATE_DEFEAT_DECLARED': {
            const player = state.players[event.payload.playerId];
            if (!player || player.eliminated || player.defeatMarkers.some((marker) => marker.id === event.payload.markerId)) return state;
            if (!canSufferFateDefeat(state, event.payload.playerId, event.payload.sourceId, event.payload.direct, event.payload.unpreventable).allowed) return state;
            const marker = createFateDefeatMarker({
                id: event.payload.markerId,
                sourceId: event.payload.sourceId,
                direct: event.payload.direct,
            });
            return {
                ...state,
                players: {
                    ...state.players,
                    [event.payload.playerId]: {
                        ...player,
                        defeatMarkers: [...player.defeatMarkers, marker],
                    },
                },
            };
        }
        case 'FATE_DEFEAT_APPLIED': {
            const player = state.players[event.payload.playerId];
            if (!player || player.eliminated || player.defeatMarkers.some((marker) => marker.id === event.payload.marker.id)) return state;
            return {
                ...state,
                players: {
                    ...state.players,
                    [event.payload.playerId]: {
                        ...player,
                        defeatMarkers: [...player.defeatMarkers, event.payload.marker],
                    },
                },
            };
        }
        case 'FATE_DEFEAT_PREVENTED':
            return state;
        case 'FATE_ELIMINATION_REQUESTED': {
            const player = state.players[event.payload.playerId];
            if (!player || player.eliminated) return state;
            if (fateEliminationOutcome(state, event.payload.playerId) === 'prevent') {
                return {
                    ...state,
                    players: {
                        ...state.players,
                        [event.payload.playerId]: {
                            ...player,
                            mana: 0,
                            eliminationProtectionUsed: true,
                            defeatMarkers: [],
                        },
                    },
                };
            }
            const battlefield = removePlayerFromBattlefield(state.battlefield, event.payload.playerId);
            return {
                ...state,
                battlefield,
                players: {
                    ...state.players,
                    [event.payload.playerId]: {
                        ...player,
                        eliminated: true,
                        locationId: null,
                        defeatMarkers: [],
                    },
                },
            };
        }
        case 'FATE_ELIMINATION_PREVENTED': {
            const player = state.players[event.payload.playerId];
            if (!player || player.eliminated) return state;
            return {
                ...state,
                players: {
                    ...state.players,
                    [event.payload.playerId]: {
                        ...player,
                        mana: 0,
                        eliminationProtectionUsed: true,
                        defeatMarkers: [],
                    },
                },
            };
        }
        case 'FATE_PLAYER_ELIMINATED': {
            const player = state.players[event.payload.playerId];
            if (!player || player.eliminated) return state;
            const battlefield = removePlayerFromBattlefield(state.battlefield, event.payload.playerId);
            const nextPlayerId = state.currentPlayerId === player.id ? state.turnOrder.find(id => id !== player.id && !state.players[id].eliminated) ?? state.currentPlayerId : state.currentPlayerId;
            const observed = state.phase === 'battle' ? recordHeavenDressPresence(state.players, state.battlefield) : state.players;
            const players = Object.fromEntries(Object.entries(observed).map(([id, candidate]) => {
                const residual = !candidate.eliminated && id !== player.id && (player.locationId === 'miyama' || player.locationId === 'shinto')
                    && candidate.locationId === player.locationId && candidate.activeSkills.some(skillId => skillId.split(':')[0] === 'sc_hassan_2');
                return [id, { ...candidate,
                    ...(residual ? { skills: candidate.skills.map(skill => candidate.activeSkills.includes(skill.id) && skill.id.split(':')[0] === 'sc_hassan_2' ? { ...skill, power: (skill.power ?? 0) + 1 } : skill) } : {}),
                    ...(candidate.masterId === 'm_kariya' && !candidate.eliminated && candidate.nemesisPlayerId === player.id ? { victoryPoints: candidate.victoryPoints + 4, collapseActive: true } : {}),
                    ...(candidate.masterId === 'm_iliya' && candidate.heavenDressMetPlayerIds?.includes(player.id) ? { heavenDressEliminated: true } : {}),
                }];
            }));
            for (const record of player.yellowRoseRemovedSkills ?? []) {
                const target = players[record.targetPlayerId];
                if (!target || target.eliminated || target.skills.some(skill => skill.id === record.skill.id)) continue;
                players[target.id] = { ...target, skills: [...target.skills, record.skill] };
            }
            return {
                ...state,
                battlefieldAttacks: state.battlefieldAttacks?.filter(card => card.playerId !== player.id),
                battlefield,
                currentPlayerId: nextPlayerId,
                currentTurnIndex: state.turnOrder.indexOf(nextPlayerId),
                pendingChoice: state.pendingChoice.playerId === player.id ? { kind: null } : state.pendingChoice,
                players: {
                    ...players,
                    [event.payload.playerId]: {
                        ...player,
                        eliminated: true,
                        locationId: null,
                        defeatMarkers: [],
                        yellowRoseRemovedSkills: [],
                    },
                },
            };
        }
        case 'FATE_HEAVEN_DRESS_CHECKED': {
            const player = state.players[event.payload.playerId];
            return { ...state, players: { ...state.players, [player.id]: { ...player, victoryPoints: player.victoryPoints + event.payload.amount, heavenDressEliminated: false } } };
        }
        case 'FATE_COLLAPSE_REVEALED': {
            const player = state.players[event.payload.playerId];
            return { ...state, players: { ...state.players, [player.id]: { ...player, collapseDraw: event.payload.card } } };
        }
        case 'ATTACK_CARD_SELECTED': {
            const player=state.players[event.payload.playerId];
            const selectedAttackIds=event.payload.selected?[...player.selectedAttackIds,event.payload.cardId]:player.selectedAttackIds.filter(id=>id!==event.payload.cardId);
            const selectedFaceDownIds=(player.selectedFaceDownIds??[]).filter(id=>id!==event.payload.cardId);
            if(event.payload.selected&&event.payload.faceDown)selectedFaceDownIds.push(event.payload.cardId);
            const range = fateNormalAttackRange(player);
            return {...state,players:{...state.players,[player.id]:{...player,selectedAttackIds,selectedFaceDownIds}},pendingChoice:{kind:'attack-cards',playerId:player.id,minimum:range.minimum,maximum:range.maximum}};
        }
        case 'ATTACKS_CONFIRMED': {
            const player = state.players[event.payload.playerId];
            const attacks=event.payload.cardIds.filter(id=>resolveFateAttack(player,id)?.kind==='hand');
            const skills=event.payload.cardIds.filter(id=>resolveFateAttack(player,id)?.kind==='skill');
            const revealsName=!hasLancelotPassiveNoExternalReveal(player) && skills.some(id=>player.skills.find(skill=>skill.id===id)?.desc?.includes('【真名解放】') && (id.split(':')[0] !== 'sc_sasaki_3' || fateSasakiTsubameAvailable(state, player.id, skills)));
            const selfModification = skills.some(id => id.split(':')[0] === 'sc_hassan_2');
            const playedPiercingSpear = skills.some(id => id.split(':')[0] === 'sc_cu_1');
            const updatedPlayer = { ...player, ...changeFateMana(player, -event.payload.manaSpent), ...(event.payload.removeBurn ? { burnMarkers: Math.max(0, (player.burnMarkers ?? 0) - 1) } : {}), selectedAttackIds: [], selectedFaceDownIds: [],
                ...(hasFateSpecialAttack(player, event.payload.cardIds, event.payload.faceDownIds) && { playedSpecialAttackThisRound: true }),
                ...(skills.some(id => id.split(':')[0] === 'sc_emiya_np') && { unlimitedBladeWorksActivatedRound: state.round }),
                ...(event.payload.cardIds.some(id => !(event.payload.faceDownIds ?? []).includes(id))
                    ? { playedFaceUpAttackThisRound: true }
                    : player.playedFaceUpAttackThisRound === undefined && !player.normalAttackPlayed
                        ? { playedFaceUpAttackThisRound: false } : {}),
                ...(event.payload.gateTraits && {gateTraits:event.payload.gateTraits}),
                ...(playedPiercingSpear && { piercingSpearPlays: (player.piercingSpearPlays ?? 0) + 1 }),
                faceDownAttackIds: [...(player.faceDownAttackIds ?? []), ...(event.payload.faceDownIds ?? [])],
                forcedRevealedHand: event.payload.revealHand ? handForForcedReveal(player) : player.forcedRevealedHand,
                activeAttackIds: [...player.activeAttackIds,...attacks], activeSkills:[...player.activeSkills,...skills.filter(id => !isFateFieldAttack(id) || player.locationId === 'miyama' || player.locationId === 'shinto')], activeSkillRounds: { ...(player.activeSkillRounds ?? {}), ...Object.fromEntries(skills.map(id => [id, state.round])) }, revealedSkillIds:[...new Set([...player.revealedSkillIds,...(revealsName ? player.skills.filter(skill=>resolveFateAttack(player,skill.id)?.kind==='skill').map(skill=>skill.id) : skills)])], isRevealed:selfModification ? false : player.isRevealed||revealsName, victoryPoints: player.victoryPoints + (selfModification ? 2 : 0), normalAttackPlayed:true };
            return { ...state, players:{...state.players,[player.id]:updatedPlayer}, pendingChoice:{kind:null},
                actionNotice:'已完成常规出牌，可使用已激活的行动能力或结束行动。' };
        }
        case 'FATE_BATTLEFIELD_ATTACK_DECIDED': {
            const { placed, ...card } = event.payload;
            const player = state.players[card.playerId];
            return {
                ...state,
                battlefieldAttacks: placed ? [...(state.battlefieldAttacks ?? []), { ...card, placedRound: card.placedRound ?? state.round }] : state.battlefieldAttacks,
                players: { ...state.players, [player.id]: {
                    ...player,
                    activeSkills: player.activeSkills.filter(id => id !== card.skillId),
                    activeSkillRounds: Object.fromEntries(Object.entries(player.activeSkillRounds ?? {}).filter(([id]) => id !== card.skillId)),
                } },
            };
        }
        case 'LOCATION_RESOLVED': {
            const resolvedLocations = [...new Set([...state.resolvedLocations, event.payload.locationId])];
            const battleResolution = state.battleResolution
                ? {
                    ...state.battleResolution,
                    resolvedLocationIds: [...new Set([...state.battleResolution.resolvedLocationIds, event.payload.locationId])],
                    step: resolvedLocations.length >= state.battleResolution.locationIds.length ? 'awards' as const : 'locations' as const,
                }
                : state.battleResolution;
            const players = { ...state.players };
            for (const result of event.payload.results) {
                if (result.status === 'representative-win') players[result.playerId] = activateFateArtOfDeath(players[result.playerId]);
                if (result.status === 'deferred' && players[result.playerId].masterId === 'm_shinji') {
                    const player = players[result.playerId];
                    players[result.playerId] = { ...player, commandSpells: Math.max(0, player.commandSpells - 1) };
                }
            }
            return {
                ...state,
                players,
                battlefieldAttacks: afterFateLocationResolved(state, event.payload),
                resolvedLocations,
                resolvedResults: [...state.resolvedResults, ...event.payload.results],
                battleResult: event.payload.results[0] ?? state.battleResult,
                battleResolution,
                actionNotice: `${state.battlefield[event.payload.locationId].label}战斗已结算。`,
            };
        }
        case 'CARD_INSPECTED': return state;
        case 'FATE_PHASE_PLAYER_FINISHED': return { ...state, phaseCompletedPlayerIds: [...(state.phaseCompletedPlayerIds ?? []), event.payload.playerId], currentPlayerId: event.payload.nextPlayerId, currentTurnIndex: state.turnOrder.indexOf(event.payload.nextPlayerId), pendingChoice: { kind: state.phase === 'preparation' && state.round === 1 ? 'identity' : state.phase === 'battle' ? 'battle' : state.phase === 'outpost' ? 'location' : null, playerId: event.payload.nextPlayerId }, actionNotice: '本阶段操作已完成，轮到下一位玩家。' };
        case 'PHASE_ADVANCED': {
            const player = state.players[event.payload.currentPlayerId];
            const range = fateNormalAttackRange(player);
            return { ...state, phaseCompletedPlayerIds: [], phase: event.payload.phase, shintoEventFaceDown: event.payload.phase === 'action' ? false : state.shintoEventFaceDown, currentPlayerId: event.payload.currentPlayerId, currentTurnIndex: state.turnOrder.indexOf(event.payload.currentPlayerId), actionCount: 0, pendingChoice: event.payload.phase === 'outpost' ? { kind: 'location', playerId: event.payload.currentPlayerId } : { kind: 'attack-cards', playerId: event.payload.currentPlayerId, minimum: range.minimum, maximum: range.maximum }, actionNotice: event.payload.phase === 'outpost' ? '部署阶段：选择一个地点。' : '行动阶段：可移动或出牌。' };
        }
        case 'BATTLE_RESOLVED': return reduceFateRound(state, event);
        default: return state;
    }
}
import { fateWaterSelectionCost } from './gillesWater';
