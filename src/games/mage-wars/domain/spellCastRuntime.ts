import { combatObjects } from './wallTargets';
import { equipmentPlacements, type EquipmentSlot } from './equipment';
import {
    createAbilityChoiceContract,
    createAbilityOpportunity,
    type AbilityDef,
} from '../../../engine/primitives/ability';
import { createTimingPoint, type Opportunity } from '../../../engine/TimingOpportunity';
import type { MatchState } from '../../../engine/types';
import {
    getMageWarsSpellCardFromConfig,
    type MageWarsConfigSpellCard,
} from '../data/configPackage';
import { MAGE_WARS_COMMANDS, type MageWarsCastSpellCommand } from './commands';
import {
    getMageWarsWallEdgeId,
    MAGE_WARS_GAME_ID,
    STATUS_TOKEN_IDS,
    type ArenaZoneId,
    type MageWarsWallEdgeId,
    type StatusTokenId,
} from './ids';
import {
    isMageWarsLegalHiddenEnchantmentTarget,
    isMageWarsSpellBindingBindableSpell,
    isMageWarsSpellBindingStaffSpell,
    isMageWarsHiddenEnchantmentArenaObject,
    isMageWarsImplementedManaSiphonSpell,
    isMageWarsLivingCreatureSpellCard,
    isMageWarsLegalHiddenResponseEnchantmentTarget,
    isMageWarsDirectAttackTargetObject,
    isMageWarsLegalVisibleEnchantmentTarget,
    isMageWarsLegalStealEnchantmentNewTarget,
    isMageWarsLivingArenaObject,
    isMageWarsToxinEnchantmentArenaObject,
    isMageWarsToxinStatusToken,
    isMageWarsSameEnchantmentAnchor,
    isMageWarsVisibleAttachedEnchantmentArenaObject,
    isMageWarsWallEdgeTargetInRange,
    resolveMageWarsSpellCastChoiceFamily,
    resolveMageWarsEnchantmentTotalManaCost,
    resolveMageWarsEnchantmentRelocationManaCost,
    resolveMageWarsEquipmentManaCost,
    resolveMageWarsExplodeManaCostForTarget,
    resolveMageWarsRouseTheBeastManaCostForTarget,
    resolveMageWarsResurrectionManaCostForTarget,
    resolveMageWarsSleepSpellManaCostForTarget,
    resolveMageWarsSpellRawCostTotal,
    resolveMageWarsSpellCost,
    resolveMageWarsForcePushExtraManaCost,
    resolveMageWarsStealEnchantmentManaCost,
    resolveMageWarsStealEnchantmentNewTargetZoneId,
    resolveMageWarsToxinEnchantmentsAttachedToObject,
    resolveMageWarsTeleportSpellManaCostForTargetZone,
    type MageWarsSpellCastChoiceFamily,
} from './spellRules';
import { resolveMageWarsStatusRemovalCost } from './mageAbilityRuntime';
import { getStatusTokenAmount } from './statusTokens';
import type {
    MageWarsArenaObjectState,
    MageWarsCore,
    MageWarsPhase,
    MageWarsPlayerState,
} from './types';
import { areAdjacentZones, areMageWarsWallEdgesConnected } from './utils';
import { validateCommand } from './validate';
import { resolveMageWarsCastSpeed } from './spellCasting';
import { hasMageWarsStunStatus } from './spellRules';
import { getMageWarsPlayerSpellbookCardIds } from './spellbook';

type MageWarsSpellCastTrigger = 'spell:cast';
type MageWarsSpellCastTargetMode =
    | 'direct-object'
    | 'direct-player'
    | 'object-push-zone'
    | 'player-push-zone'
    | 'target-push-zone'
    | 'object-target-zone'
    | 'object-new-anchor'
    | 'player-target-zone'
    | 'zone-or-object'
    | 'zone'
    | 'no-target'
    | 'player-bound-spell'
    | 'resurrection-card'
    | 'wall-edge';

interface MageWarsSpellCastEffect {
    kind: 'spell-cast';
}

type MageWarsSpellCastAbilityDef = AbilityDef<MageWarsSpellCastEffect, MageWarsSpellCastTrigger> & {
    id: string;
    trigger: MageWarsSpellCastTrigger;
    meta: {
        spellCardId: number;
        spellType: string;
        targetMode: MageWarsSpellCastTargetMode;
    };
};

export interface MageWarsSpellCastChoiceValue {
    action: 'cast-spell';
    playerId: string;
    spellCardId: number;
    manaCost: number;
    casterObjectId?: string;
    boundSourceObjectId?: string;
    targetSpellCardId?: number;
    targetPlayerId?: string;
    targetObjectId?: string;
    targetZoneId?: ArenaZoneId;
    targetWallEdgeId?: MageWarsWallEdgeId;
    extensionWallEdgeId?: MageWarsWallEdgeId;
    newTargetPlayerId?: string;
    newTargetObjectId?: string;
    newTargetZoneId?: ArenaZoneId;
    pushToZoneId?: ArenaZoneId;
    equipmentSlot?: EquipmentSlot;
    boundSpellCardId?: number;
    statusTokenIds?: StatusTokenId[];
    statusTokenAmounts?: Partial<Record<StatusTokenId, number>>;
    selectedEnchantmentObjectIds?: string[];
}

function resolveMageWarsSpellCastBaseTargetMode(
    family: MageWarsSpellCastChoiceFamily,
): MageWarsSpellCastTargetMode {
    if (family === 'wall') return 'wall-edge';
    if (family === 'elemental-staff-binding') return 'player-bound-spell';
    if (family === 'self-equipment') return 'direct-player';
    if (family === 'mana-drain') return 'direct-player';
    if (family === 'mana-siphon') return 'player-target-zone';
    if (family === 'steal-enchantment' || family === 'move-enchantment') return 'object-new-anchor';
    if (family === 'jet-stream') return 'target-push-zone';
    if (family === 'force-push') return 'object-push-zone';
    if (
        family === 'summon-creature'
        || family === 'zone-attack'
        || family === 'zone-healing'
        || family === 'visible-area-enchantment'
    ) return 'zone';
    if (family === 'hidden-enchantment') return 'zone-or-object';
    if (family === 'call-of-the-wild') return 'no-target';
    if (family === 'resurrection') return 'resurrection-card';
    return 'direct-object';
}

function buildMageWarsSpellCastDef(
    spell: MageWarsConfigSpellCard,
    family: MageWarsSpellCastChoiceFamily,
): MageWarsSpellCastAbilityDef {
    const targetMode = resolveMageWarsSpellCastBaseTargetMode(family);
    return {
        id: `mw.spell.cast.${spell.spellCardId}`,
        name: spell.name,
        description: spell.rulesText,
        trigger: 'spell:cast',
        effects: [{ kind: 'spell-cast' }],
        meta: {
            spellCardId: spell.spellCardId,
            spellType: spell.spellType,
            targetMode,
        },
    };
}

function resolveDirectObjectSpellManaCost(
    spell: MageWarsConfigSpellCard,
    family: MageWarsSpellCastChoiceFamily,
    targetObject: MageWarsArenaObjectState,
): number | undefined {
    switch (family) {
        case 'rouse-the-beast':
            return resolveMageWarsRouseTheBeastManaCostForTarget(targetObject);
        case 'sleep':
            return resolveMageWarsSleepSpellManaCostForTarget(targetObject);
        case 'dissolve':
            return resolveMageWarsEquipmentManaCost(targetObject);
        case 'dispel':
            return spell.manaCost ?? resolveMageWarsEnchantmentTotalManaCost(targetObject);
        case 'explode':
            return resolveMageWarsExplodeManaCostForTarget(targetObject);
        case 'bloodstrike':
        case 'banish':
        case 'battle-fury':
        case 'charge-on':
        case 'tanglevine':
        case 'temporary-trait':
            return resolveMageWarsSpellRawCostTotal(spell);
        case 'visible-object-enchantment':
            return resolveMageWarsSpellCost(spell.spellCardId, 0, { timing: 'cast' })?.manaCost;
        default:
            return undefined;
    }
}

export function resolveMageWarsRedirectedSpellManaCost(
    spell: MageWarsConfigSpellCard,
    targetObject: MageWarsArenaObjectState,
): number | undefined {
    const family = resolveMageWarsSpellCastChoiceFamily(spell);
    if (!family) return undefined;
    return resolveDirectObjectSpellManaCost(spell, family, targetObject);
}

function createMageWarsSpellCastCommand(args: {
    playerId: string;
    spellCardId: number;
    casterObjectId?: string;
    boundSourceObjectId?: string;
    manaCost: number;
    targetSpellCardId?: number;
    targetPlayerId?: string;
    targetObjectId?: string;
    targetZoneId?: ArenaZoneId;
    targetWallEdgeId?: MageWarsWallEdgeId;
    extensionWallEdgeId?: MageWarsWallEdgeId;
    newTargetPlayerId?: string;
    newTargetObjectId?: string;
    newTargetZoneId?: ArenaZoneId;
    pushToZoneId?: ArenaZoneId;
    equipmentSlot?: EquipmentSlot;
    boundSpellCardId?: number;
    statusTokenIds?: StatusTokenId[];
    statusTokenAmounts?: Partial<Record<StatusTokenId, number>>;
    selectedEnchantmentObjectIds?: string[];
    timestamp?: number;
}): MageWarsCastSpellCommand {
    return {
        type: MAGE_WARS_COMMANDS.CAST_SPELL,
        playerId: args.playerId,
        payload: {
            spellCardId: args.spellCardId,
            manaCost: args.manaCost,
            ...(args.casterObjectId ? { casterObjectId: args.casterObjectId } : {}),
            ...(args.boundSourceObjectId ? { boundSourceObjectId: args.boundSourceObjectId } : {}),
            ...(args.targetSpellCardId !== undefined ? { targetSpellCardId: args.targetSpellCardId } : {}),
            ...(args.targetPlayerId ? { targetPlayerId: args.targetPlayerId } : {}),
            ...(args.targetObjectId ? { targetObjectId: args.targetObjectId } : {}),
            ...(args.targetZoneId ? { targetZoneId: args.targetZoneId } : {}),
            ...(args.targetWallEdgeId ? { targetWallEdgeId: args.targetWallEdgeId } : {}),
            ...(args.extensionWallEdgeId ? { extensionWallEdgeId: args.extensionWallEdgeId } : {}),
            ...(args.newTargetPlayerId ? { newTargetPlayerId: args.newTargetPlayerId } : {}),
            ...(args.newTargetObjectId ? { newTargetObjectId: args.newTargetObjectId } : {}),
            ...(args.newTargetZoneId ? { newTargetZoneId: args.newTargetZoneId } : {}),
            ...(args.pushToZoneId ? { pushToZoneId: args.pushToZoneId } : {}),
            ...(args.equipmentSlot ? { equipmentSlot: args.equipmentSlot } : {}),
            ...(args.boundSpellCardId !== undefined ? { boundSpellCardId: args.boundSpellCardId } : {}),
            ...(args.statusTokenIds && args.statusTokenIds.length > 0 ? { statusTokenIds: [...args.statusTokenIds] } : {}),
            ...(args.statusTokenAmounts ? { statusTokenAmounts: { ...args.statusTokenAmounts } } : {}),
            ...(args.selectedEnchantmentObjectIds && args.selectedEnchantmentObjectIds.length > 0
                ? { selectedEnchantmentObjectIds: [...args.selectedEnchantmentObjectIds] }
                : {}),
        },
        ...(typeof args.timestamp === 'number' ? { timestamp: args.timestamp } : {}),
    };
}

function buildMageWarsSubsets<T>(items: readonly T[]): T[][] {
    const selections: T[][] = [[]];
    for (const item of items) {
        selections.push(...selections.map((selection) => [...selection, item]));
    }
    return selections;
}

function buildMageWarsToxinStatusSelections(targetObject: MageWarsArenaObjectState | MageWarsPlayerState): Array<{
    statusTokenIds: StatusTokenId[];
    statusTokenAmounts: Partial<Record<StatusTokenId, number>>;
}> {
    const toxinStatusTokenIds = [STATUS_TOKEN_IDS.ROT, STATUS_TOKEN_IDS.CRIPPLE, STATUS_TOKEN_IDS.WEAK]
        .filter(isMageWarsToxinStatusToken)
        .filter((statusTokenId) => getStatusTokenAmount(targetObject, statusTokenId) > 0);
    const selections: Array<{
        statusTokenIds: StatusTokenId[];
        statusTokenAmounts: Partial<Record<StatusTokenId, number>>;
    }> = [{ statusTokenIds: [], statusTokenAmounts: {} }];

    for (const statusTokenId of toxinStatusTokenIds) {
        const currentAmount = getStatusTokenAmount(targetObject, statusTokenId);
        const nextSelections = [...selections];
        for (const selection of selections) {
            for (let amount = 1; amount <= currentAmount; amount += 1) {
                nextSelections.push({
                    statusTokenIds: [...selection.statusTokenIds, statusTokenId],
                    statusTokenAmounts: {
                        ...selection.statusTokenAmounts,
                        [statusTokenId]: amount,
                    },
                });
            }
        }
        selections.splice(0, selections.length, ...nextSelections);
    }
    return selections;
}

function buildMageWarsSpellCastTiming(args: {
    state: MatchState<MageWarsCore>;
    player: MageWarsPlayerState;
    spell: MageWarsConfigSpellCard;
    family: MageWarsSpellCastChoiceFamily;
    casterObject?: MageWarsArenaObjectState;
    boundSourceObjectId?: string;
    timestamp?: number;
}) {
    const phase = args.state.sys.phase as MageWarsPhase;
    const command = createMageWarsSpellCastCommand({
        playerId: args.player.id,
        spellCardId: args.spell.spellCardId,
        manaCost: 0,
        casterObjectId: args.casterObject?.id,
        boundSourceObjectId: args.boundSourceObjectId,
        timestamp: args.timestamp,
    });
    const targetMode = resolveMageWarsSpellCastBaseTargetMode(args.family);

    return createTimingPoint<MageWarsCastSpellCommand>({
        gameId: MAGE_WARS_GAME_ID,
        position: 'before',
        factKind: 'command',
        command,
        source: {
            kind: 'card',
            id: `spell:${args.spell.spellCardId}`,
            ownerId: args.player.id,
            controllerId: args.player.id,
            zoneId: args.casterObject?.zoneId ?? args.player.mageZoneId,
            metadata: {
                spellCardId: args.spell.spellCardId,
                spellType: args.spell.spellType,
            },
        },
        controllerId: args.player.id,
        timestamp: args.timestamp,
        metadata: {
            phase,
            playerId: args.player.id,
            spellCardId: args.spell.spellCardId,
            targetMode,
        },
    });
}

function buildMageWarsSpellCastCandidates(args: {
    state: MatchState<MageWarsCore>;
    player: MageWarsPlayerState;
    spell: MageWarsConfigSpellCard;
    family: MageWarsSpellCastChoiceFamily;
    phase: MageWarsPhase;
    casterObject?: MageWarsArenaObjectState;
    boundSourceObjectId?: string;
    timestamp?: number;
    actionChoice?: 'normal' | 'quickSummon';
}) {
    const buildCandidate = (candidateArgs: {
        targetObject?: MageWarsArenaObjectState;
        targetPlayer?: MageWarsPlayerState;
        newTargetObject?: MageWarsArenaObjectState;
        newTargetPlayer?: MageWarsPlayerState;
        newTargetZoneId?: ArenaZoneId;
        manaCost: number;
        id?: string;
        targetZoneId?: ArenaZoneId;
        targetWallEdgeId?: MageWarsWallEdgeId;
        extensionWallEdgeId?: MageWarsWallEdgeId;
        pushToZoneId?: ArenaZoneId;
        equipmentSlot?: EquipmentSlot;
        boundSpellCardId?: number;
        statusTokenIds?: StatusTokenId[];
        statusTokenAmounts?: Partial<Record<StatusTokenId, number>>;
        selectedEnchantmentObjectIds?: string[];
        targetSpellCardId?: number;
        targetMode?: MageWarsSpellCastTargetMode;
        label?: string;
    }) => {
        const targetMode = candidateArgs.targetMode ?? (candidateArgs.targetSpellCardId !== undefined
            ? 'resurrection-card'
            : candidateArgs.pushToZoneId
            ? candidateArgs.targetPlayer ? 'player-push-zone' : 'object-push-zone'
            : candidateArgs.targetWallEdgeId
                ? 'wall-edge'
                : candidateArgs.targetPlayer && isMageWarsSpellBindingStaffSpell(args.spell)
                    ? 'player-bound-spell'
                    : candidateArgs.targetPlayer
                        ? 'direct-player'
                    : candidateArgs.targetObject && (
                    candidateArgs.newTargetObject
                    || candidateArgs.newTargetPlayer
                    || candidateArgs.newTargetZoneId
                )
                    ? 'object-new-anchor'
                    : candidateArgs.targetObject && candidateArgs.targetZoneId
                        ? 'object-target-zone'
                    : candidateArgs.targetZoneId
                        ? 'zone'
                            : 'direct-object');
        const zoneId = candidateArgs.pushToZoneId ?? candidateArgs.targetZoneId;
        const newTargetZoneId = candidateArgs.newTargetZoneId
            ?? candidateArgs.newTargetObject?.zoneId
            ?? candidateArgs.newTargetPlayer?.mageZoneId;
        const command = createMageWarsSpellCastCommand({
            playerId: args.player.id,
            spellCardId: args.spell.spellCardId,
            manaCost: candidateArgs.manaCost,
            casterObjectId: args.casterObject?.id,
            boundSourceObjectId: args.boundSourceObjectId,
            targetPlayerId: candidateArgs.targetPlayer?.id,
            targetObjectId: candidateArgs.targetObject?.id,
            targetZoneId: candidateArgs.targetZoneId,
            targetWallEdgeId: candidateArgs.targetWallEdgeId,
            extensionWallEdgeId: candidateArgs.extensionWallEdgeId,
            newTargetObjectId: candidateArgs.newTargetObject?.id,
            newTargetPlayerId: candidateArgs.newTargetPlayer?.id,
            newTargetZoneId: candidateArgs.newTargetZoneId,
            pushToZoneId: candidateArgs.pushToZoneId,
            equipmentSlot: candidateArgs.equipmentSlot,
            boundSpellCardId: candidateArgs.boundSpellCardId,
            targetSpellCardId: candidateArgs.targetSpellCardId,
            statusTokenIds: candidateArgs.statusTokenIds,
            statusTokenAmounts: candidateArgs.statusTokenAmounts,
            selectedEnchantmentObjectIds: candidateArgs.selectedEnchantmentObjectIds,
            timestamp: args.timestamp,
        });
        if (args.actionChoice === 'normal') command.payload.useMageAction = true;
        if (args.actionChoice === 'quickSummon') command.payload.useQuickSummon = true;
        const validation = validateCommand(args.state, command);
        const targetObjectId = candidateArgs.targetObject?.id;
        const targetPlayerId = candidateArgs.targetPlayer?.id;
        const targetSpellCardId = candidateArgs.targetSpellCardId;
        const targetZoneId = candidateArgs.targetZoneId
            ?? candidateArgs.targetObject?.zoneId
            ?? candidateArgs.targetPlayer?.mageZoneId;
        const newTargetLabel = candidateArgs.newTargetObject?.name
            ?? candidateArgs.newTargetPlayer?.mageId
            ?? candidateArgs.newTargetZoneId;
        const label = candidateArgs.label ?? (candidateArgs.targetObject
            ? newTargetLabel
                ? `${candidateArgs.targetObject.name} -> ${newTargetLabel}`
                : zoneId
                    ? `${candidateArgs.targetObject.name} -> ${zoneId}`
                    : candidateArgs.targetObject.name
            : candidateArgs.targetPlayer
                ? candidateArgs.boundSpellCardId !== undefined
                    ? `${candidateArgs.targetPlayer.mageId} -> ${getMageWarsSpellCardFromConfig(candidateArgs.boundSpellCardId)?.name ?? candidateArgs.boundSpellCardId}`
                    : targetMode === 'player-bound-spell'
                        ? `${candidateArgs.targetPlayer.mageId} -> 不绑定法术`
                        : candidateArgs.targetPlayer.mageId
            : targetSpellCardId !== undefined
                ? getMageWarsSpellCardFromConfig(targetSpellCardId)?.name ?? String(targetSpellCardId)
                : candidateArgs.targetWallEdgeId ?? candidateArgs.targetZoneId ?? 'zone');
        return {
            id: candidateArgs.id
                ?? (targetObjectId
                    ? `target:${targetObjectId}`
                    : targetPlayerId
                        ? `target-player:${targetPlayerId}`
                        : candidateArgs.targetWallEdgeId
                            ? `target-wall-edge:${candidateArgs.targetWallEdgeId}`
                            : targetSpellCardId !== undefined
                                ? `target-spell:${targetSpellCardId}`
                            : `target-zone:${candidateArgs.targetZoneId}`),
            label,
            value: {
                action: 'cast-spell' as const,
                playerId: args.player.id,
                spellCardId: args.spell.spellCardId,
                manaCost: candidateArgs.manaCost,
                ...(args.casterObject ? { casterObjectId: args.casterObject.id } : {}),
                ...(args.boundSourceObjectId ? { boundSourceObjectId: args.boundSourceObjectId } : {}),
                ...(targetPlayerId ? { targetPlayerId } : {}),
                ...(targetObjectId ? { targetObjectId } : {}),
                ...(candidateArgs.targetZoneId ? { targetZoneId: candidateArgs.targetZoneId } : {}),
                ...(candidateArgs.targetWallEdgeId ? { targetWallEdgeId: candidateArgs.targetWallEdgeId } : {}),
                ...(candidateArgs.extensionWallEdgeId ? { extensionWallEdgeId: candidateArgs.extensionWallEdgeId } : {}),
                ...(candidateArgs.newTargetObject ? { newTargetObjectId: candidateArgs.newTargetObject.id } : {}),
                ...(candidateArgs.newTargetPlayer ? { newTargetPlayerId: candidateArgs.newTargetPlayer.id } : {}),
                ...(candidateArgs.newTargetZoneId ? { newTargetZoneId: candidateArgs.newTargetZoneId } : {}),
                ...(candidateArgs.pushToZoneId ? { pushToZoneId: candidateArgs.pushToZoneId } : {}),
                ...(candidateArgs.equipmentSlot ? { equipmentSlot: candidateArgs.equipmentSlot } : {}),
                ...(candidateArgs.boundSpellCardId !== undefined ? { boundSpellCardId: candidateArgs.boundSpellCardId } : {}),
                ...(targetSpellCardId !== undefined ? { targetSpellCardId } : {}),
                ...(candidateArgs.statusTokenIds && candidateArgs.statusTokenIds.length > 0
                    ? { statusTokenIds: [...candidateArgs.statusTokenIds] }
                    : {}),
                ...(candidateArgs.statusTokenAmounts ? { statusTokenAmounts: { ...candidateArgs.statusTokenAmounts } } : {}),
                ...(candidateArgs.selectedEnchantmentObjectIds && candidateArgs.selectedEnchantmentObjectIds.length > 0
                    ? { selectedEnchantmentObjectIds: [...candidateArgs.selectedEnchantmentObjectIds] }
                    : {}),
            },
            displayMode: 'card' as const,
            commands: [{
                type: MAGE_WARS_COMMANDS.CAST_SPELL,
                payload: command.payload,
            }],
            metadata: {
                ...(targetPlayerId ? { targetPlayerId } : {}),
                ...(targetObjectId ? { targetObjectId } : {}),
                ...(candidateArgs.targetObject ? { targetOwnerId: candidateArgs.targetObject.ownerId } : {}),
                ...(candidateArgs.targetPlayer ? { targetOwnerId: candidateArgs.targetPlayer.id } : {}),
                ...(targetZoneId ? { targetZoneId } : {}),
                ...(candidateArgs.targetZoneId ? { destinationZoneId: candidateArgs.targetZoneId } : {}),
                ...(candidateArgs.targetWallEdgeId ? { targetWallEdgeId: candidateArgs.targetWallEdgeId } : {}),
                ...(candidateArgs.extensionWallEdgeId ? { extensionWallEdgeId: candidateArgs.extensionWallEdgeId } : {}),
                ...(candidateArgs.newTargetObject ? { newTargetObjectId: candidateArgs.newTargetObject.id } : {}),
                ...(candidateArgs.newTargetObject ? { newTargetOwnerId: candidateArgs.newTargetObject.ownerId } : {}),
                ...(candidateArgs.newTargetPlayer ? { newTargetPlayerId: candidateArgs.newTargetPlayer.id } : {}),
                ...(candidateArgs.newTargetZoneId ? { newTargetZoneId: candidateArgs.newTargetZoneId } : {}),
                ...(newTargetZoneId ? { newTargetResolvedZoneId: newTargetZoneId } : {}),
                ...(newTargetZoneId ? { destinationZoneId: newTargetZoneId } : {}),
                ...(candidateArgs.pushToZoneId ? { pushToZoneId: candidateArgs.pushToZoneId } : {}),
                ...(candidateArgs.equipmentSlot ? { equipmentSlot: candidateArgs.equipmentSlot } : {}),
                ...(candidateArgs.boundSpellCardId !== undefined ? { boundSpellCardId: candidateArgs.boundSpellCardId } : {}),
                ...(targetSpellCardId !== undefined ? { targetSpellCardId } : {}),
                spellCardId: args.spell.spellCardId,
                targetMode,
            },
            actionKind: 'mage-wars-spell-cast-target',
            actionKeyParts: [
                'spell',
                'cast',
                args.player.id,
                args.spell.spellCardId,
                ...(args.casterObject ? ['caster-object', args.casterObject.id] : []),
                targetObjectId
                    ? 'target'
                    : targetPlayerId
                        ? 'player'
                        : candidateArgs.targetWallEdgeId
                            ? 'wall-edge'
                            : targetSpellCardId !== undefined
                                ? 'resurrection-card'
                            : candidateArgs.targetZoneId
                                ? 'zone'
                                : 'confirm',
                targetObjectId ?? targetPlayerId ?? candidateArgs.targetWallEdgeId ?? candidateArgs.targetZoneId ?? candidateArgs.id,
                ...(candidateArgs.extensionWallEdgeId ? ['extension', candidateArgs.extensionWallEdgeId] : []),
                ...(candidateArgs.newTargetObject ? ['new-object', candidateArgs.newTargetObject.id] : []),
                ...(candidateArgs.newTargetPlayer ? ['new-player', candidateArgs.newTargetPlayer.id] : []),
                ...(candidateArgs.newTargetZoneId ? ['new-zone', candidateArgs.newTargetZoneId] : []),
                ...(candidateArgs.equipmentSlot ? ['slot', candidateArgs.equipmentSlot] : []),
                ...(zoneId ? ['zone', zoneId] : []),
                ...(targetMode === 'player-bound-spell'
                    ? ['bound-spell', candidateArgs.boundSpellCardId ?? 'none']
                    : []),
                ...(candidateArgs.statusTokenIds
                    ? ['status', ...candidateArgs.statusTokenIds]
                    : []),
                ...(candidateArgs.selectedEnchantmentObjectIds
                    ? ['enchantments', ...candidateArgs.selectedEnchantmentObjectIds]
                    : []),
                ...(targetSpellCardId !== undefined ? ['target-spell', targetSpellCardId] : []),
            ],
            ...(validation.valid
                ? {}
                : {
                    disabled: true,
                    disabledReason: validation.error ?? 'invalidSpellTarget',
                }),
        };
    };
    const targetObjects = (args.family === 'direct-attack' || args.family === 'chain-lightning' || args.family === 'jet-stream'
        ? combatObjects(args.state.core, args.player.mageZoneId) : Object.values(args.state.core.objects))
        .sort((left, right) => left.id.localeCompare(right.id));
    const players = Object.values(args.state.core.players)
        .sort((left, right) => left.id.localeCompare(right.id));
    const wallEdgeIds = args.state.core.arena.flatMap((zone) => {
        const right = args.state.core.arena.find((candidate) => candidate.row === zone.row && candidate.col === zone.col + 1);
        const down = args.state.core.arena.find((candidate) => candidate.row === zone.row + 1 && candidate.col === zone.col);
        return [
            ...(right ? [getMageWarsWallEdgeId(zone.id, right.id)] : []),
            ...(down ? [getMageWarsWallEdgeId(zone.id, down.id)] : []),
        ];
    }).sort((left, right) => left.localeCompare(right));
    const candidates = (() => {
        if (args.family === 'wall') {
            const manaCost = args.spell.manaCost ?? resolveMageWarsSpellRawCostTotal(args.spell) ?? 0;
            const origin = args.casterObject
                ? { ...args.player, mageZoneId: args.casterObject.zoneId }
                : args.player;
            return wallEdgeIds
                .filter((edgeId) => isMageWarsWallEdgeTargetInRange(args.state.core, origin, args.spell, edgeId))
                .flatMap((edgeId) => [
                    buildCandidate({ manaCost, id: `target-wall-edge:${edgeId}`, targetWallEdgeId: edgeId }),
                    ...(args.spell.wallExtendable ? wallEdgeIds
                        .filter((extension) => areMageWarsWallEdgesConnected(args.state.core, edgeId, extension))
                        .map((extension) => buildCandidate({
                            manaCost: manaCost + (args.spell.manaCost ?? 0) + (args.spell.level ?? 0),
                            id: `target-wall-edge:${edgeId}:extension:${extension}`,
                            targetWallEdgeId: edgeId,
                            extensionWallEdgeId: extension,
                        })) : []),
                ]);
        }
        if (args.family === 'self-equipment' || args.family === 'elemental-staff-binding') {
            const manaCost = args.spell.manaCost ?? resolveMageWarsSpellRawCostTotal(args.spell) ?? 0;
            const wand = args.family === 'elemental-staff-binding';
            const bindings = wand ? Array.from(new Set(getMageWarsPlayerSpellbookCardIds(args.player)))
                .sort((a, b) => a - b).filter(id => {
                    const spell = getMageWarsSpellCardFromConfig(id);
                    return spell && isMageWarsSpellBindingBindableSpell(args.spell.spellCardId, spell);
                }) : [];
            return players.flatMap(targetPlayer => {
                const self = targetPlayer.id === args.player.id;
                const placements = equipmentPlacements(args.state.core, targetPlayer.id, args.spell.spellCardId);
                return placements.flatMap(({ slot, replaced }, index) => {
                    // 两枚空戒位等价。已经占用的位置可由本人明确选择替换。
                    if (index && !replaced.length && !wand) return [];
                    return [undefined, ...(self ? bindings : [])].flatMap(boundSpellCardId => {
                        const id = `target-player:${targetPlayer.id}`
                            + (wand ? `:bound-spell:${boundSpellCardId ?? 'none'}` : '')
                            + (index ? `:slot:${slot}` : '');
                        const choice = buildCandidate({ targetPlayer, manaCost, id, boundSpellCardId,
                            ...(index ? { equipmentSlot: slot } : {}),
                            ...(wand && self ? { targetMode: 'player-bound-spell' as const } : {}),
                        });
                        if (!self && choice.disabled) return [];
                        const returns = replaced.map(id => args.state.core.objects[id].name);
                        return [{ ...choice, label: choice.label
                            + (slot === 'shield' ? '（盾手）' : slot === 'weapon' && wand ? '（武器手）' : '')
                            + (returns.length ? ' 归还 ' + returns.join('、') : '') }];
                    });
                });
            });
        }
        if (args.family === 'resurrection') {
            const targetSpellCardIds = Array.from(new Set(args.player.defeatedLivingCreatureCardIds ?? []))
                .sort((left, right) => left - right)
                .filter((spellCardId) => args.player.discardSpellCardIds.includes(spellCardId))
                .map((spellCardId) => getMageWarsSpellCardFromConfig(spellCardId))
                .filter((targetSpell): targetSpell is MageWarsConfigSpellCard => (
                    targetSpell !== undefined && isMageWarsLivingCreatureSpellCard(targetSpell)
                ));
            return targetSpellCardIds.flatMap((targetSpell) => {
                const manaCost = resolveMageWarsResurrectionManaCostForTarget(targetSpell);
                return manaCost === undefined
                    ? []
                    : [buildCandidate({
                        targetSpellCardId: targetSpell.spellCardId,
                        manaCost,
                        targetMode: 'resurrection-card',
                        id: `target-spell:${targetSpell.spellCardId}`,
                        label: targetSpell.name,
                    })];
            });
        }
        if (args.family === 'direct-attack' || args.family === 'chain-lightning') {
            const manaCost = args.spell.manaCost ?? resolveMageWarsSpellRawCostTotal(args.spell) ?? 0;
            return [
                ...targetObjects
                    .filter(isMageWarsDirectAttackTargetObject)
                    .map((targetObject) => buildCandidate({ targetObject, manaCost })),
                ...players
                    .map((targetPlayer) => buildCandidate({
                        targetPlayer,
                        manaCost,
                        id: `target-player:${targetPlayer.id}`,
                    })),
            ];
        }
        if (args.family === 'jet-stream') {
            const manaCost = args.spell.manaCost ?? resolveMageWarsSpellRawCostTotal(args.spell) ?? 0;
            return [
                ...targetObjects
                    .filter(isMageWarsDirectAttackTargetObject)
                    .flatMap((targetObject) => targetObject.kind === 'conjuration'
                        ? [buildCandidate({targetObject, manaCost})] : args.state.core.arena
                    .filter((zone) => areAdjacentZones(args.state.core, targetObject.zoneId, zone.id))
                    .map((zone) => buildCandidate({
                        targetObject,
                        manaCost,
                        id: `target:${targetObject.id}:push-zone:${zone.id}`,
                        pushToZoneId: zone.id,
                    }))),
                ...players
                    .flatMap((targetPlayer) => args.state.core.arena
                        .filter((zone) => areAdjacentZones(args.state.core, targetPlayer.mageZoneId, zone.id))
                        .map((zone) => buildCandidate({
                            targetPlayer,
                            manaCost,
                            id: `target-player:${targetPlayer.id}:push-zone:${zone.id}`,
                            pushToZoneId: zone.id,
                        }))),
            ];
        }
        if (args.family === 'hidden-response-enchantment' || args.family === 'visible-object-enchantment') {
            const manaCost = resolveMageWarsSpellCost(args.spell.spellCardId, 0, { timing: 'cast' })?.manaCost ?? 0;
            const isLegalTarget = args.family === 'hidden-response-enchantment'
                ? isMageWarsLegalHiddenResponseEnchantmentTarget : isMageWarsLegalVisibleEnchantmentTarget;
            return [
                ...targetObjects.flatMap((targetObject) => (
                    isLegalTarget(args.state.core, args.spell, {
                        targetObjectId: targetObject.id,
                    })
                        ? [buildCandidate({ targetObject, manaCost })]
                        : []
                )),
                ...players.flatMap((targetPlayer) => (
                    isLegalTarget(args.state.core, args.spell, {
                        targetPlayerId: targetPlayer.id,
                    })
                        ? [buildCandidate({
                            targetPlayer,
                            manaCost,
                            id: `target-player:${targetPlayer.id}`,
                        })]
                        : []
                )),
            ];
        }
        if (args.family === 'hidden-enchantment') {
            const manaCost = resolveMageWarsSpellCost(args.spell.spellCardId, 0, { timing: 'cast' })?.manaCost ?? 0;
            return [
                ...targetObjects.flatMap((targetObject) => (
                    isMageWarsLegalHiddenEnchantmentTarget(args.state.core, args.spell, {
                        targetObjectId: targetObject.id,
                    })
                        ? [buildCandidate({ targetObject, manaCost })]
                        : []
                )),
                ...players.flatMap((targetPlayer) => (
                    isMageWarsLegalHiddenEnchantmentTarget(args.state.core, args.spell, { targetPlayerId: targetPlayer.id })
                        ? [buildCandidate({ targetPlayer, manaCost, id: `target-player:${targetPlayer.id}` })] : []
                )),
                ...args.state.core.arena.flatMap((zone) => (
                    isMageWarsLegalHiddenEnchantmentTarget(args.state.core, args.spell, {
                        targetZoneId: zone.id,
                    })
                        ? [buildCandidate({
                            targetZoneId: zone.id,
                            manaCost,
                            id: `target-zone:${zone.id}`,
                        })]
                        : []
                )),
            ];
        }
        if (args.family === 'single-healing') {
            const manaCost = args.spell.manaCost ?? resolveMageWarsSpellRawCostTotal(args.spell) ?? 0;
            return [
                ...targetObjects
                    .filter(isMageWarsLivingArenaObject)
                    .map((targetObject) => buildCandidate({ targetObject, manaCost })),
                ...players.map((targetPlayer) => buildCandidate({
                    targetPlayer,
                    manaCost,
                    id: `target-player:${targetPlayer.id}`,
                })),
            ];
        }
        if (args.family === 'toxin-purification') {
            const baseManaCost = args.spell.manaCost ?? resolveMageWarsSpellRawCostTotal(args.spell) ?? 0;
            return [...targetObjects.filter(isMageWarsLivingArenaObject), ...players]
                .flatMap((targetObject) => {
                    const statusSelections = buildMageWarsToxinStatusSelections(targetObject);
                    const toxinEnchantments = resolveMageWarsToxinEnchantmentsAttachedToObject(
                        args.state.core,
                        targetObject,
                    ).filter(isMageWarsToxinEnchantmentArenaObject);
                    const enchantmentSelections = buildMageWarsSubsets(toxinEnchantments.map((enchantment) => enchantment.id));

                    return statusSelections.flatMap((statusSelection) => enchantmentSelections.flatMap((selectedEnchantmentObjectIds) => {
                        const statusCost = resolveMageWarsStatusRemovalCost(
                            targetObject,
                            statusSelection.statusTokenIds,
                            statusSelection.statusTokenAmounts,
                        );
                        if ('error' in statusCost) return [];
                        const enchantmentManaCost = selectedEnchantmentObjectIds.reduce((total, enchantmentObjectId) => {
                            const enchantment = toxinEnchantments.find((candidate) => candidate.id === enchantmentObjectId);
                            return total + (enchantment ? resolveMageWarsEnchantmentTotalManaCost(enchantment) ?? 0 : 0);
                        }, 0);
                        return [buildCandidate({
                            ...('kind' in targetObject ? { targetObject } : { targetPlayer: targetObject }),
                            manaCost: baseManaCost + statusCost.manaCost + enchantmentManaCost,
                            statusTokenIds: statusSelection.statusTokenIds,
                            statusTokenAmounts: statusSelection.statusTokenAmounts,
                            selectedEnchantmentObjectIds,
                            id: [
                                `target:${targetObject.id}`,
                                `status:${statusSelection.statusTokenIds.map((statusTokenId) => `${statusTokenId}:${statusSelection.statusTokenAmounts[statusTokenId]}`).join(',') || 'none'}`,
                                `enchantments:${selectedEnchantmentObjectIds.join(',') || 'none'}`,
                            ].join(':'),
                            label: 'kind' in targetObject ? targetObject.name : targetObject.mageId,
                        })];
                    }));
                });
        }
        if (args.family === 'life-drain') {
            const manaCost = args.spell.manaCost ?? resolveMageWarsSpellRawCostTotal(args.spell) ?? 0;
            return [
                ...targetObjects
                    .filter(isMageWarsLivingArenaObject)
                    .map((targetObject) => buildCandidate({ targetObject, manaCost })),
                ...players
                    .filter((targetPlayer) => targetPlayer.id !== args.player.id)
                    .map((targetPlayer) => buildCandidate({
                        targetPlayer,
                        manaCost,
                        id: `target-player:${targetPlayer.id}`,
                })),
            ];
        }
        if (args.family === 'mana-drain') {
            const manaCost = args.spell.manaCost ?? resolveMageWarsSpellRawCostTotal(args.spell) ?? 0;
            return players
                .filter((targetPlayer) => targetPlayer.id !== args.player.id)
                .map((targetPlayer) => buildCandidate({
                    targetPlayer,
                    manaCost,
                    id: `target-player:${targetPlayer.id}`,
                }));
        }
        if (args.family === 'mana-siphon') {
            const manaCost = args.spell.manaCost ?? resolveMageWarsSpellRawCostTotal(args.spell) ?? 0;
            if (!isMageWarsImplementedManaSiphonSpell(args.spell)) return [];
            return players.flatMap((targetPlayer) => args.state.core.arena.map((zone) => buildCandidate({
                targetPlayer,
                targetZoneId: zone.id,
                manaCost,
                targetMode: 'player-target-zone',
                id: `target-player:${targetPlayer.id}:target-zone:${zone.id}`,
                label: `${targetPlayer.mageId} -> ${zone.id}`,
            })));
        }
        if (args.family === 'force-push') {
            const manaCost = resolveMageWarsSpellCost(args.spell.spellCardId, 0, {
                core: args.state.core,
                playerId: args.player.id,
                timing: 'cast',
                allowEquipmentReduction: args.casterObject === undefined,
            })?.manaCost ?? 0;
            const objectCandidates = targetObjects.flatMap((targetObject) => args.state.core.arena
                .filter((zone) => areAdjacentZones(args.state.core, targetObject.zoneId, zone.id))
                .map((zone) => buildCandidate({
                    targetObject,
                    manaCost: manaCost + resolveMageWarsForcePushExtraManaCost(args.state.core, targetObject.zoneId, zone.id),
                    id: `target:${targetObject.id}:push-zone:${zone.id}`,
                    pushToZoneId: zone.id,
                })));
            const playerCandidates = players.flatMap((targetPlayer) => args.state.core.arena
                .filter((zone) => areAdjacentZones(args.state.core, targetPlayer.mageZoneId, zone.id))
                .map((zone) => buildCandidate({
                    targetPlayer,
                    manaCost: manaCost + resolveMageWarsForcePushExtraManaCost(args.state.core, targetPlayer.mageZoneId, zone.id),
                    id: `target-player:${targetPlayer.id}:push-zone:${zone.id}`,
                    pushToZoneId: zone.id,
                })));
            return [...objectCandidates, ...playerCandidates];
        }
        if (args.family === 'teleport') {
            const subjects = [
                ...targetObjects.filter(object => object.kind === 'creature').map(targetObject => ({
                    target: { targetObject }, origin: targetObject.zoneId, id: `target:${targetObject.id}`,
                })),
                ...players.map(targetPlayer => ({
                    target: { targetPlayer }, origin: targetPlayer.mageZoneId, id: `target-player:${targetPlayer.id}`,
                })),
            ];
            return subjects.flatMap(({ target, origin, id }) => args.state.core.arena.map(zone => buildCandidate({
                ...target,
                manaCost: resolveMageWarsTeleportSpellManaCostForTargetZone(args.state.core, origin, zone.id)?.manaCost ?? 0,
                id: `${id}:zone:${zone.id}`,
                targetZoneId: zone.id,
            })));
        }
        if (args.family === 'steal-enchantment' || args.family === 'move-enchantment') {
            const isMoveEnchantment = args.family === 'move-enchantment';
            return targetObjects
                .filter((targetObject) => isMoveEnchantment
                    ? targetObject.ownerId === args.player.id
                        && (isMageWarsHiddenEnchantmentArenaObject(targetObject)
                            || isMageWarsVisibleAttachedEnchantmentArenaObject(targetObject))
                    : isMageWarsVisibleAttachedEnchantmentArenaObject(targetObject))
                .flatMap((targetObject) => {
                    const manaCost = isMoveEnchantment
                        ? resolveMageWarsEnchantmentRelocationManaCost(targetObject) ?? 0
                        : resolveMageWarsStealEnchantmentManaCost(targetObject) ?? 0;
                    const canAttachToNewTarget = (payload: MageWarsCastSpellCommand['payload']): boolean => (
                        (!isMoveEnchantment || !isMageWarsSameEnchantmentAnchor(targetObject, payload))
                        && isMageWarsLegalStealEnchantmentNewTarget(args.state.core, targetObject, payload, args.player.id)
                        && resolveMageWarsStealEnchantmentNewTargetZoneId(args.state.core, payload) !== undefined
                    );
                    const newObjectCandidates = targetObjects.flatMap((newTargetObject) => {
                        const payload: MageWarsCastSpellCommand['payload'] = {
                            spellCardId: args.spell.spellCardId,
                            manaCost,
                            targetObjectId: targetObject.id,
                            newTargetObjectId: newTargetObject.id,
                        };
                        return canAttachToNewTarget(payload)
                            ? [buildCandidate({
                                targetObject,
                                newTargetObject,
                                manaCost,
                                id: `target:${targetObject.id}:new-object:${newTargetObject.id}`,
                            })]
                            : [];
                    });
                    const newPlayerCandidates = players.flatMap((newTargetPlayer) => {
                        const manaCost = isMoveEnchantment ? resolveMageWarsEnchantmentRelocationManaCost(targetObject) ?? 0
                            : resolveMageWarsStealEnchantmentManaCost(targetObject, true) ?? 0;
                        const payload: MageWarsCastSpellCommand['payload'] = {
                            spellCardId: args.spell.spellCardId,
                            manaCost,
                            targetObjectId: targetObject.id,
                            newTargetPlayerId: newTargetPlayer.id,
                        };
                        return canAttachToNewTarget(payload)
                            ? [buildCandidate({
                                targetObject,
                                newTargetPlayer,
                                manaCost,
                                id: `target:${targetObject.id}:new-player:${newTargetPlayer.id}`,
                            })]
                            : [];
                    });
                    const newZoneCandidates = args.state.core.arena.flatMap((zone) => {
                        const payload: MageWarsCastSpellCommand['payload'] = {
                            spellCardId: args.spell.spellCardId,
                            manaCost,
                            targetObjectId: targetObject.id,
                            newTargetZoneId: zone.id,
                        };
                        return canAttachToNewTarget(payload)
                            ? [buildCandidate({
                                targetObject,
                                newTargetZoneId: zone.id,
                                manaCost,
                                id: `target:${targetObject.id}:new-zone:${zone.id}`,
                            })]
                            : [];
                    });

                    return [
                        ...newObjectCandidates,
                        ...newPlayerCandidates,
                        ...newZoneCandidates,
                    ];
                });
        }
        if (
            args.family === 'summon-creature'
            || args.family === 'zone-attack'
            || args.family === 'zone-healing'
            || args.family === 'visible-area-conjuration'
            || args.family === 'visible-area-enchantment'
        ) {
            const manaCost = resolveMageWarsSpellCost(args.spell.spellCardId, 0, { timing: 'cast' })?.manaCost ?? 0;
            return args.state.core.arena.map((zone) => buildCandidate({
                manaCost,
                id: `target-zone:${zone.id}`,
                targetZoneId: zone.id,
            }));
        }
        if (args.family === 'call-of-the-wild') {
            const manaCost = args.spell.manaCost ?? resolveMageWarsSpellRawCostTotal(args.spell) ?? 0;
            return [buildCandidate({
                manaCost,
                id: `confirm:${args.spell.spellCardId}`,
                label: args.spell.name,
                targetMode: 'no-target',
            })];
        }
        const objectTargets = targetObjects.map((targetObject) => buildCandidate({
            targetObject,
            manaCost: resolveDirectObjectSpellManaCost(args.spell, args.family, targetObject) ?? args.spell.manaCost ?? 0,
        }));
        if (args.spell.spellCardId !== 3420 && !['tanglevine', 'temporary-trait', 'knockdown', 'bloodstrike', 'charge-on', 'battle-fury'].includes(args.family)) return objectTargets;
        return [...objectTargets, ...players.map(targetPlayer => buildCandidate({
            targetPlayer, manaCost: args.spell.manaCost!, id: `target-player:${targetPlayer.id}`,
        }))];
    })();
    const firstDisabledReason = candidates.find((candidate) => candidate.disabled)?.disabledReason;
    return {
        candidates,
        condition: candidates.some((candidate) => candidate.disabled !== true)
            ? { satisfied: true }
            : { satisfied: false, reason: firstDisabledReason ?? 'missingTarget' },
        aiPolicyId: args.family === 'call-of-the-wild'
            ? 'choice-request:confirm-current'
            : 'choice-request:simple-target',
    };
}

export function buildMageWarsSpellCastOpportunity(args: {
    state: MatchState<MageWarsCore>;
    playerId: string;
    spellCardId: number;
    casterObjectId?: string;
    boundSourceObjectId?: string;
    timestamp?: number;
    actionChoice?: 'normal' | 'quickSummon';
}): Opportunity<MageWarsSpellCastChoiceValue> | null {
    const player = args.state.core.players[args.playerId];
    const spell = getMageWarsSpellCardFromConfig(args.spellCardId);
    if (!player || !spell) return null;
    const casterObject = args.casterObjectId ? args.state.core.objects[args.casterObjectId] : undefined;
    if (args.casterObjectId && !casterObject) return null;
    const family = resolveMageWarsSpellCastChoiceFamily(spell);
    if (!family) return null;

    const phase = args.state.sys.phase as MageWarsPhase;
    const targetMode = resolveMageWarsSpellCastBaseTargetMode(family);
    const usesMixedObjectPlayerTargets = (
        family === 'single-healing'
        || family === 'tanglevine'
        || family === 'life-drain'
        || family === 'direct-attack'
        || family === 'chain-lightning'
        || family === 'jet-stream'
        || family === 'resurrection'
        || family === 'visible-object-enchantment'
        || family === 'hidden-enchantment'
        || (
            family === 'hidden-response-enchantment'
            && spell.semantics?.attachment?.anchor === 'creature'
        )
    );
    const spellDef = buildMageWarsSpellCastDef(spell, family);
    const lifecycle = {
        sourceId: `spell:${spell.spellCardId}`,
        sourceKind: 'card' as const,
        controllerId: player.id,
        ownerId: player.id,
        phase: 'activation' as const,
        trigger: spellDef.trigger,
        metadata: {
            playerId: player.id,
            spellCardId: spell.spellCardId,
            spellType: spell.spellType,
        },
    };
    const timing = buildMageWarsSpellCastTiming({
        state: args.state,
        player,
        spell,
        family,
        casterObject,
        boundSourceObjectId: args.boundSourceObjectId,
        timestamp: args.timestamp,
    });
    const targetRequest = {
        kind: usesMixedObjectPlayerTargets
            ? 'choose-option' as const
            : targetMode === 'zone'
            ? 'select-zone' as const
            : targetMode === 'player-bound-spell'
                ? 'choose-option' as const
            : targetMode === 'direct-player' || targetMode === 'player-target-zone'
                ? 'select-player' as const
            : targetMode === 'wall-edge'
                ? 'select-position' as const
            : targetMode === 'no-target'
                ? 'confirm' as const
                : 'select-object' as const,
        min: 1,
        max: 1,
        description: spell.name,
        metadata: {
            targetMode,
            spellCardId: spell.spellCardId,
        },
    };
    const candidateContract = buildMageWarsSpellCastCandidates({
        actionChoice: args.actionChoice,
        state: args.state,
        player,
        spell,
        family,
        phase,
        casterObject,
        boundSourceObjectId: args.boundSourceObjectId,
        timestamp: args.timestamp,
    });

    return createAbilityOpportunity({
        def: spellDef,
        timing,
        lifecycle,
        condition: candidateContract.condition,
        targetRequest,
        resolution: { type: 'choice-request' },
        choice: createAbilityChoiceContract<MageWarsSpellCastEffect, MageWarsSpellCastTrigger, MageWarsSpellCastChoiceValue>({
            def: spellDef,
            lifecycle,
            targetRequest,
            candidates: candidateContract.candidates,
            selection: { min: 1, max: 1 },
            skipPolicy: 'forbidden',
            resolution: { type: 'candidate-commands' },
            ai: { status: 'shared-policy', policyId: candidateContract.aiPolicyId },
            metadata: {
                phase,
                playerId: player.id,
                spellCardId: spell.spellCardId,
                targetMode,
            },
        }),
        metadata: {
            phase,
            playerId: player.id,
            spellCardId: spell.spellCardId,
            targetMode,
        },
    });
}

/** 保留每个目标的唯一选择。两个行动都可用时，由棋盘和 AI 共同枚举施法方式。 */
export function buildMageWarsSpellCastActions(args: Parameters<typeof buildMageWarsSpellCastOpportunity>[0]) {
    const primary = buildMageWarsSpellCastOpportunity(args);
    const mage = args.state.core.players[args.playerId];
    const spell = getMageWarsSpellCardFromConfig(args.spellCardId);
    if (!primary || !mage || !spell) return [];
    const actions = [{ mode: 'default' as 'default' | 'normal' | 'quickSummon', opportunity: primary }];
    if (args.casterObjectId || args.state.sys.phase !== 'creatureAction' || !mage.quickcastReady
        || !mage.actionReady || mage.temporaryTraits?.quickActionAfterMoveAvailable
        || args.state.core.activeCreatureAction?.objectId || hasMageWarsStunStatus(mage)) return actions;
    const speed = resolveMageWarsCastSpeed(args.state.core, {kind:'mage',playerId:mage.id}, spell, 'creatureAction', true);
    if (speed.spellActionSpeed !== 'quick') return actions;
    const mode = speed === spell ? 'normal' : 'quickSummon';
    const alternate = buildMageWarsSpellCastOpportunity({ ...args, actionChoice: mode });
    if (alternate?.choice?.candidates.some(c => !c.disabled && !c.stale)) actions.push({mode, opportunity: alternate});
    return actions;
}
