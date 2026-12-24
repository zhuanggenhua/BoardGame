import { BLACK_MUD_SOURCE, blackMudError } from './blackMudChoice';
import { fateKireiForm, resolveFateAbilitySource, fateAbilityUsageKey } from './abilitySource';
import { canPayFateMana } from './mana';
import { legalFateDeploymentSlots, fateKaynethDeployment } from './deployment';
import { fateIdentityTaken, getFateIdentityCapacityError, isFateIdentityInPlayerDraftPool, resolveAvailableFateIdentities } from './setup';
import { fateLateClimax, fateNoblePhantasmsForbidden, fateSituationClosesLocation } from './environmentRules';
import type { MatchState, ValidationResult } from '../../../engine/types';
import { FATE_ATTACK_BY_ID, FATE_MASTERS, FATE_SERVANT_BY_ID } from '../data';
import { FATE_BATTLE_LOCATION_ORDER } from './types';
import type { FateDominationCommand, FateDominationCore, LocationId } from './types';
import { canPlayAttack, movementFailureToError, resolveFateMovement } from './movement';
import { canUseFateAbility } from './mechanics';
import { resolveFatePlayerAbility, resolveFateAbilityDefinition } from './abilityRegistry';
import {resolveFateAttack,resolveFateAttackConfirmation,fateAttackManaCost,selectedFateAttackCost,hasLegalFateNormalPlay,canSelectFateAttack,hasAffordableFateFaceUpAttack,fateNormalAttackCount,fateNormalAttackRange,fateNormalSelectionIds} from './attackSelection';
import { fateChariotTargets } from './chariotEvents';
import { fateBattleOpponents } from './battleAwards';
import { fateCopyCandidates } from './copyEffects';
import { validateFateRinGem } from './rinGem';
import { validateFateTokiomiItem } from './tokiomiItems';
import { isFateBasicAttackDefinition } from './ridingChoice';

const ok = (): ValidationResult => ({ valid: true });
const fail = (error: string): ValidationResult => ({ valid: false, error });

const isCurrentPlayer = (core: FateDominationCore, command: FateDominationCommand) =>
    command.skipValidation === true || command.playerId === core.currentPlayerId;

const locationExists = (locationId: string): locationId is LocationId =>
    ['workshop', 'miyama', 'shinto', 'recon'].includes(locationId);

const abilityPhaseFor = (phase: FateDominationCore['phase']) =>
    phase === 'preparation' || phase === 'outpost' || phase === 'action' || phase === 'battle' ? phase : undefined;

export function validate(state: MatchState<FateDominationCore>, command: FateDominationCommand): ValidationResult {
    const core = state.core;
    if (!core.playerIds.includes(command.playerId)) return fail('unknownPlayer');
    if (core.phase === 'complete') return fail('gameOver');
    if (core.players[command.playerId].eliminated) return fail('playerEliminated');

    switch (command.type) {
        case 'SET_AUTO_ABILITY': {
            const payload=command.payload;
            if (!payload || typeof payload.abilityId!=='string' || typeof payload.enabled!=='boolean'
                || Object.keys(payload).some(key=>key!=='abilityId'&&key!=='enabled')) return fail('unknownAbility');
            const definition=resolveFateAbilityDefinition(payload.abilityId);
            return definition?.defaultAutoUse && definition.id===payload.abilityId ? ok() : fail('unknownAbility');
        }
        case 'USE_RIN_GEM': {
            const error = validateFateRinGem(core, command);
            return error ? fail(error) : ok();
        }
        case 'USE_TOKIOMI_ITEM': {
            const error = validateFateTokiomiItem(core, command);
            return error ? fail(error) : ok();
        }
        case 'USE_COMMAND_SPELL': {
            if (core.phase !== 'action') return fail('wrongPhase');
            if (!isCurrentPlayer(core, command)) return fail('notYourTurn');
            const player = core.players[command.playerId];
            if (player.eliminated) return fail('playerEliminated');
            if (!canUseFateAbility(core, player.id, 'action').valid) return fail('abilitySuppressed');
            if (player.commandSpells < 1) return fail('noCommandSpells');
            if (!['mana', 'battle', 'move'].includes(command.payload.effect)) return fail('unknownCommandSpellEffect');
            if (command.payload.effect !== 'move') return ok();
            if (player.locationId !== 'miyama' && player.locationId !== 'shinto') return fail('commandSpellMoveOrigin');
            const target = command.payload.targetLocationId;
            if (!target || !locationExists(target)) return fail('unknownLocation');
            const resolution = resolveFateMovement(core, command.playerId, target, 'effect', { allowAnyDestination: true, ignoreEngagement: true, free: true });
            return resolution.valid ? ok() : fail(movementFailureToError(resolution) ?? 'moveNotAllowed');
        }
        case 'SELECT_MASTER':
            if (core.round !== 1 || core.phase !== 'preparation') return fail('identityLocked');
            if ((core.phaseCompletedPlayerIds ?? []).includes(command.playerId)
                || (core.initialAttackHandDealtPlayerIds ?? []).includes(command.playerId)
                || (core.players[command.playerId]?.hand?.length ?? 0) > 0) return fail('identityLocked');
            if (!FATE_MASTERS.some((master) => master.id === command.payload.masterId)) return fail('unknownMaster');
            return isFateIdentityInPlayerDraftPool(core, command.playerId, 'masterId', command.payload.masterId)
                ? ok() : fail('masterNotInDraftPool');
        case 'SELECT_SERVANT':
            if (core.round !== 1 || core.phase !== 'preparation') return fail('identityLocked');
            if ((core.phaseCompletedPlayerIds ?? []).includes(command.playerId)
                || (core.initialAttackHandDealtPlayerIds ?? []).includes(command.playerId)
                || (core.players[command.playerId]?.hand?.length ?? 0) > 0) return fail('identityLocked');
            if (!FATE_SERVANT_BY_ID[command.payload.servantId]) return fail('unknownServant');
            return isFateIdentityInPlayerDraftPool(core, command.playerId, 'servantId', command.payload.servantId)
                ? ok() : fail('servantNotInDraftPool');
        case 'DEPLOY_MASTER': {
            if (fateSituationClosesLocation(core.situation, command.payload.locationId)) return fail('cannotEnterLocation');
            if (command.payload.locationId === 'recon') return fail('cannotDeployToRecon');
            if (core.phase !== 'outpost') return fail('wrongPhase');
            if (!isCurrentPlayer(core, command)) return fail('notYourTurn');
            if (core.players[command.playerId].locationId) return fail('alreadyDeployed');
            const obligation=fateKaynethDeployment(core,command.playerId);
            if (obligation.blocked || (obligation.required.length && !obligation.required.includes(command.payload.locationId))) return fail('kaynethDeploymentRequired');
            if (!locationExists(command.payload.locationId)) return fail('unknownLocation');
            const location = core.battlefield[command.payload.locationId];
            const capacity=command.payload.locationId==='workshop'&&fateLateClimax(core.situation)?1:location.capacity;
            if (capacity !== null && location.playerIds.length >= capacity) return fail('locationFull');
            if (command.payload.deploymentSlot !== undefined && !legalFateDeploymentSlots(core, command.payload.locationId).includes(command.payload.deploymentSlot)) return fail('invalidDeploymentSlot');
            return ok();
        }
        case 'MOVE_PLAYER': {
            if (core.phase !== 'action') return fail('wrongPhase');
            if (!isCurrentPlayer(core, command)) return fail('notYourTurn');
            const player = core.players[command.playerId];
            if (!player.locationId) return fail('notDeployed');
            if (!locationExists(command.payload.locationId)) return fail('unknownLocation');
            const resolution = resolveFateMovement(core, command.playerId, command.payload.locationId, 'normal');
            return resolution.valid ? ok() : fail(movementFailureToError(resolution) ?? 'moveNotAllowed');
        }
        case 'PASS_ACTION': {
            if (core.phase !== 'action') return fail('wrongPhase');
            if (!isCurrentPlayer(core, command)) return fail('notYourTurn');
            const player=core.players[command.playerId];
            if(!player.normalAttackPlayed && hasLegalFateNormalPlay(core,player.id)) return fail('normalAttackRequired');
            return ok();
        }
        case 'PLAY_SKILL': {
            if (command.payload.skillId === BLACK_MUD_SOURCE) {
                const error = blackMudError(core, command.playerId);
                return error ? fail(error) : ok();
            }
            if (core.battleResolution) return fail('battleAlreadyResolving');
            if (core.phase !== 'outpost' && core.phase !== 'action' && core.phase !== 'battle') return fail('wrongPhase');
            // 战斗阶段能力在全员完成战斗操作、开始战力结算前都可发动。
            if (core.phase !== 'battle' && !isCurrentPlayer(core, command)) return fail('notYourTurn');
            const player=core.players[command.playerId];
            if (command.payload.playMercury) {
                if (core.phase!=='battle') return fail('wrongPhase');
                const card=player.hand.find(item=>item.id===command.payload.skillId);
                if (!card || !['Card_Volumen_Slash','Card_Volumen_Track','Card_Volumen_Boil'].includes(card.definitionId) || player.activeAttackIds.includes(card.id)) return fail('staleCard');
                if (!canPayFateMana(player,player.tokiomiGemActive ? 1 : 2)) return fail('notEnoughMana');
                return canPlayAttack(core,player.id,FATE_ATTACK_BY_ID[card.definitionId]);
            }
            const source = resolveFateAbilitySource(player, command.payload.skillId, core.ruleState?.copies);
            if (!source) return fail('unknownSkill');
            const { skill } = source;
            if (fateNoblePhantasmsForbidden(core.situation, player.masterId) && skill.type?.includes('宝具')) return fail('noblePhantasmForbidden');
            const definition = resolveFatePlayerAbility(core, player.id, skill.id);
            if (!definition) return fail('abilityNotImplemented');
            if (!source.active) return fail('skillNotActive');
            if (command.payload.abilityMode !== undefined) {
                if (command.payload.abilityMode !== 'yellow-rose' || skill.id.split(':')[0] !== 'sc_diarmuid_2') return fail('unknownAbility');
                if (core.phase !== 'battle') return fail('wrongPhase');
                const yellow = player.skills.find(item => item.id.split(':')[0] === 'sc_diarmuid_1' && !player.activeSkills.includes(item.id));
                if (!yellow) return fail('cardTargetRequired');
                if (!canPayFateMana(player, 6)) return fail('notEnoughMana');
                if (player.usedAbilityIds.includes(fateAbilityUsageKey(skill.id, 'yellow-rose'))) return fail('abilityAlreadyUsed');
                if (!canUseFateAbility(core, player.id, 'battle').valid) return fail('abilitySuppressed');
                return ok();
            }
            if (definition.effects.some(effect => effect.type === 'draw-mercury') && !(player.mercuryDeckCount ?? player.mercuryDeck?.length ?? 0)) return fail('deckEmpty');
            if (definition.effects.some(effect => effect.type === 'time-control') && !player.hand.some(card=>card.id===command.payload.targetCardId && !player.activeAttackIds.includes(card.id))) return fail('cardTargetRequired');
            if (definition.effects.some(effect => effect.type === 'origin-bullet') && (!command.payload.targetPlayerId || !fateBattleOpponents(core,player.id).includes(command.payload.targetPlayerId))) return fail('battleTargetRequired');
            if (definition.effects.some(effect => effect.type === 'gilles-water') && fateWaterSelectionCost(core, player.id, command.payload.waterCards) === undefined) return fail('cardTargetRequired');
            if (definition.effects.some(effect => effect.type === 'rule-breaker')) {
                if (player.ruleBreakerUsed) return fail('abilityAlreadyUsed');
                const location = player.locationId;
                const target = command.payload.targetPlayerId && core.players[command.payload.targetPlayerId];
                if ((location !== 'miyama' && location !== 'shinto') || !target || target.eliminated || !core.battlefield[location].playerIds.includes(target.id)) return fail('battleTargetRequired');
            }
            if (definition.effects.some(effect => effect.type === 'sasaki-first-strike')) {
                const powerCard = player.hand.find(card => card.id === command.payload.powerCardId);
                const powerAttack = powerCard && resolveFateAttack(player, powerCard.id);
                if (!powerAttack || powerAttack.kind !== 'hand' || !isFateBasicAttackDefinition(powerAttack.definition)
                    || !powerAttack.definition.type?.split('/').includes('力量')
                    || !canPlayAttack(core, player.id, powerAttack.definition).valid) return fail('powerBasicAttackRequired');
                if (command.payload.targetCardId === undefined) return ok();
                const targetPlayerId = fateBattleOpponents(core, player.id).find(id => {
                    const target = core.players[id];
                    const targetAttack = resolveFateAttack(target, command.payload.targetCardId!);
                    return target.activeAttackIds.includes(command.payload.targetCardId!)
                        && !target.faceDownAttackIds.includes(command.payload.targetCardId!)
                        && targetAttack?.kind === 'hand' && isFateBasicAttackDefinition(targetAttack.definition);
                });
                return targetPlayerId ? ok() : fail('battleTargetRequired');
            }
            if (definition.effects.some(effect => effect.type === 'quadruple-speed')) {
                const {targetCardId,replacementCardId}=command.payload;
                const active=targetCardId && [...player.activeAttackIds,...player.activeSkills].includes(targetCardId) && !player.faceDownAttackIds.includes(targetCardId) && resolveFateAttack(player,targetCardId);
                const origin=player.hand.find(card=>card.id===replacementCardId && card.definitionId==='Card_Origin' && player.faceDownAttackIds.includes(card.id));
                if(!active || !origin)return fail('cardTargetRequired');
            }
            if (definition.effects.some(effect => effect.type === 'zouken-creator')) {
                const amount = command.payload.amount;
                if (core.phase !== 'action' && core.phase !== 'battle') return fail('wrongPhase');
                if (!Number.isInteger(amount) || (amount ?? 0) < 1) return fail('invalidAmount');
                if (!canPayFateMana(player, 2 * amount!)) return fail('notEnoughMana');
                if (player.usedAbilityIds.includes(fateAbilityUsageKey(skill.id, core.phase))) return fail('abilityAlreadyUsed');
                if (!canUseFateAbility(core, player.id, core.phase).valid) return fail('abilitySuppressed');
                return ok();
            }
            if (definition.effects.some(effect => effect.type === 'art-of-death') &&
                ((player.locationId !== 'miyama' && player.locationId !== 'shinto') || player.deploymentSlot === null)) return fail('artOfDeathRequiresTerrain');
            if (definition.effects.some(effect => effect.type === 'copy-proxy')) {
                const baseId = skill.id.split(':')[0];
                const isGlory = baseId === 'sc_lance_3';
                if (isGlory && (player.masterId === 'm_zouken' ? !canPayFateMana(player, 4) : player.commandSpells < 1)) return fail('noCommandSpells');
                const copyUsageKey = isGlory ? fateAbilityUsageKey(skill.id, 'glory-copy') : fateAbilityUsageKey(skill.id, core.phase);
                if (player.usedAbilityIds.includes(skill.id) || player.usedAbilityIds.includes(copyUsageKey)) return fail('abilityAlreadyUsed');
                const abilityPhase = abilityPhaseFor(core.phase);
                if (definition.trigger && abilityPhase && definition.trigger !== abilityPhase) return fail('wrongPhase');
                if (abilityPhase && !canUseFateAbility(core, command.playerId, abilityPhase).valid) return fail('abilitySuppressed');
                const candidates = fateCopyCandidates(core, player.id, skill.id);
                if (!command.payload.targetCardId) return fail('copyTargetRequired');
                const target = candidates.find(candidate => candidate.cardId === command.payload.targetCardId);
                if (!target) return fail('copyTargetInvalid');
                if (!target.affordable) return fail('notEnoughMana');
                return ok();
            }
            if (definition.masterForm && fateKireiForm(player) !== definition.masterForm) return fail('wrongMasterForm');
            if(!canPayFateMana(player, definition.activationCost??0))return fail('notEnoughMana');
            if(player.usedAbilityIds.includes(skill.id)||player.usedAbilityIds.includes(fateAbilityUsageKey(skill.id,core.phase)))return fail('abilityAlreadyUsed');
            const abilityPhase = abilityPhaseFor(core.phase);
            if (definition?.trigger && abilityPhase && definition.trigger !== abilityPhase) return fail('wrongPhase');
            if (definition.climaxOnly && core.round < 9) return fail('climaxRoundRequired');
            if (definition.effects.some(effect => effect.type === 'direct-defeat-sole-opponent')
                && fateBattleOpponents(core, player.id).length !== 1) return fail('soleBattleOpponentRequired');
            if (definition.effects.some(effect=>effect.type==='replace-event') && (!command.payload.targetCardId || !fateChariotTargets(core,command.playerId).includes(command.payload.targetCardId))) return fail('eventTargetRequired');
            if (definition.effects.some(effect=>effect.type==='investigate-hand')) {
                const target=command.payload.targetPlayerId && core.players[command.payload.targetPlayerId];
                if(player.investigationBlockedRound===core.round)return fail('investigationUnavailable');
                if(!target || target.eliminated)return fail('investigationTargetRequired');
            }
            const movement = definition?.effects.find(effect => effect.type === 'movement');
            if (movement?.type === 'movement') {
                const target = command.payload.targetLocationId;
                if (!target || !locationExists(target)) return fail('movementTargetRequired');
                const resolution = resolveFateMovement(core, command.playerId, target, movement.mode, {
                    allowAnyDestination: movement.allowAnyDestination,
                    ignoreEngagement: movement.ignoreEngagement,
                    excludedLocations: movement.excludedLocations,
                });
                if (!resolution.valid) return fail(movementFailureToError(resolution) ?? 'moveNotAllowed');
                if (movement.nextOnly && resolution.path?.length !== 2) return fail('nextLocationRequired');
            }

            if (abilityPhase && !canUseFateAbility(core, command.playerId, abilityPhase).valid) return fail('abilitySuppressed');
            return ok();
        }
        case 'RESOLVE_LOCATION': {
            if (core.phase !== 'battle') return fail('wrongPhase');
            if (!isCurrentPlayer(core, command)) return fail('notYourTurn');
            if (!locationExists(command.payload.locationId)) return fail('unknownLocation');
            if (!core.battleResolution) return fail('battleResolutionNotStarted');
            if (core.battleResolution.step !== 'locations') return fail('battleResolutionComplete');
            if (core.resolvedLocations.includes(command.payload.locationId)) return fail('locationAlreadyResolved');
            const nextLocation = FATE_BATTLE_LOCATION_ORDER.find((locationId) => !core.resolvedLocations.includes(locationId));
            if (nextLocation !== command.payload.locationId) return fail('wrongResolutionOrder');
            return ok();
        }
        case 'SELECT_ATTACK_CARD': {
            if (core.phase !== 'action') return fail('wrongPhase');
            if (!isCurrentPlayer(core, command)) return fail('notYourTurn');
            const player = core.players[command.playerId];
            if (player.normalAttackPlayed) return fail('normalAttackAlreadyPlayed');
            const attack = resolveFateAttack(player, command.payload.cardId);
            if (!attack) return fail('staleCard');
            if (player.selectedAttackIds.includes(command.payload.cardId)) return ok();
            if (fateNormalSelectionIds(player, [...player.selectedAttackIds, command.payload.cardId], [...player.selectedFaceDownIds, ...(command.payload.faceDown ? [command.payload.cardId] : [])]).length > fateNormalAttackCount(player)) return fail('tooManyAttackCards');
            const selection = canSelectFateAttack(core, command.playerId, command.payload.cardId, command.payload.faceDown);
            if (!selection.valid) return fail(selection.error ?? 'attackNotAllowed');
            if (!canPayFateMana(player, selectedFateAttackCost(player, core.round) + (fateAttackManaCost(player, command.payload.cardId, command.payload.faceDown, core.round) ?? Infinity))) return fail('notEnoughMana');
            return ok();
        }
        case 'CONFIRM_ATTACK': {
            if (core.phase !== 'action') return fail('wrongPhase');
            if (!isCurrentPlayer(core, command)) return fail('notYourTurn');
            const attackCore=resolveFateAttackConfirmation(core,command.playerId,command.payload);
            if(!attackCore)return fail('invalidAttackSelection');
            const player = attackCore.players[command.playerId];
            if (command.payload.removeBurn !== undefined && typeof command.payload.removeBurn !== 'boolean') return fail('invalidAttackSelection');
            if (command.payload.removeBurn && (!(player.burnMarkers ?? 0) || (player.selectedFaceDownIds ?? []).length < 2)) return fail('invalidAttackSelection');
            const normalCount = fateNormalSelectionIds(player, player.selectedAttackIds, player.selectedFaceDownIds).length;
            const range = fateNormalAttackRange(player);
            if (normalCount < range.minimum) return fail(range.minimum === 3 ? 'needExactlyThreeCards' : 'needExactlyTwoCards');
            if (normalCount > range.maximum) return fail('tooManyAttackCards');
            if (player.collapseDraw?.attack && !fateNormalSelectionIds(player, player.selectedAttackIds, player.selectedFaceDownIds).includes(player.collapseDraw.id)) return fail('collapseAttackRequired');
            if (player.normalAttackPlayed) return fail('normalAttackAlreadyPlayed');
            if (!canPayFateMana(player, selectedFateAttackCost(player, core.round))) return fail('notEnoughMana');
            for (const cardId of player.selectedAttackIds) {
                const check = canSelectFateAttack(attackCore, command.playerId, cardId, (player.selectedFaceDownIds ?? []).includes(cardId));
                if (!check.valid) return fail(check.error ?? 'attackNotAllowed');
            }
            if (normalCount > 0 && ['miyama', 'shinto'].includes(player.locationId ?? '') && fateNormalSelectionIds(player, player.selectedAttackIds, player.selectedFaceDownIds).every(id => (player.selectedFaceDownIds ?? []).includes(id)) && hasAffordableFateFaceUpAttack(attackCore, player.id)) return fail('faceUpAttackRequired');
            return ok();
        }
        case 'INSPECT_CARD': {
            if (core.situation.id === command.payload.cardId || core.miyamaEvent.id === command.payload.cardId) return ok();
            const ownHand = core.players[command.playerId].hand.some((card) => card.id === command.payload.cardId);
            return ownHand ? ok() : fail('cardNotVisible');
        }
        case 'ADVANCE_PHASE':
            if (!isCurrentPlayer(core, command)) return fail('notYourTurn');
            if (command.payload?.identities !== undefined) {
                const { identities } = command.payload;
                if (!identities || typeof identities.masterId !== 'string') return fail('unknownMaster');
                if (typeof identities.servantId !== 'string') return fail('unknownServant');
                const master = validate(state, { ...command, type: 'SELECT_MASTER', payload: { masterId: identities.masterId } });
                if (!master.valid) return master;
                const servant = validate(state, { ...command, type: 'SELECT_SERVANT', payload: { servantId: identities.servantId } });
                if (!servant.valid) return servant;
                if (fateIdentityTaken(core, command.playerId, 'masterId', identities.masterId)) return fail('masterTaken');
                if (fateIdentityTaken(core, command.playerId, 'servantId', identities.servantId)) return fail('servantTaken');
            }
            if (core.phase === 'preparation') {
                const player = core.players[command.playerId];
                const identityAlreadyDealt = core.initialAttackHandDealtPlayerIds?.includes(player.id) || player.hand.length > 0;
                if (core.round === 1 && !identityAlreadyDealt && !core.phaseCompletedPlayerIds?.includes(player.id)) {
                    const aiSeatIds = state.sys.undo.aiSeatIds ?? [];
                    const identities = command.payload?.identities ?? resolveAvailableFateIdentities(core, player.id, aiSeatIds);
                    const error = getFateIdentityCapacityError(identities);
                    if (error) return fail(error);
                }
                return ok();
            }
            if (core.phase === 'outpost') {
                return core.players[command.playerId].locationId || fateKaynethDeployment(core,command.playerId).blocked ? ok() : fail('deploymentRequired');
            }
            if (core.phase === 'battle') {
                if (core.battleResolution && core.battleResolution.step !== 'awards') return fail('battleResolutionIncomplete');
                return ok();
            }
            return fail('actionMustBeConfirmed');
        default:
            return fail('unknownCommand');
    }
}
import { fateWaterSelectionCost } from './gillesWater';
