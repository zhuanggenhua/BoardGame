import type { Command, GameEvent, MatchState } from '../../../engine/types';
import type { Opportunity, TimingPoint } from '../../../engine/TimingOpportunity';
import type { EngineSystem } from '../../../engine/systems/types';
import { INTERACTION_EVENTS, type InteractionDescriptor, type SimpleChoiceData } from '../../../engine/systems/InteractionSystem';
import { createSimpleChoiceFromTimingOpportunity } from '../../../engine/systems/TimingOpportunitySystem';
import { completeResolutionFrame, getResolutionFrameById } from '../../../engine/systems/resolutionStack';
import { canPayFateMana } from './mana';
import type { FateBlackMudRequestedEvent, FateDominationCore } from './types';

export const BLACK_MUD_SOURCE = 'fate:black-mud';
export function blackMudError(core: FateDominationCore, playerId: string) {
    const player = core.players[playerId];
    if (core.phase !== 'preparation') return 'wrongPhase';
    if (core.currentPlayerId !== playerId || core.phaseCompletedPlayerIds?.includes(playerId)) return 'notYourTurn';
    if (!player || player.eliminated || player.masterId !== 'm_sakura' || player.blackMudActive !== true || player.corruptedGrailActive) return 'skillNotActive';
    if (player.usedAbilityIds.includes(BLACK_MUD_SOURCE)) return 'abilityAlreadyUsed';
    if (!canPayFateMana(player, 2)) return 'notEnoughMana';
}

type Context = FateBlackMudRequestedEvent['payload'];
type ChoiceData = SimpleChoiceData & { mudContext: Context };
const record = (value: unknown) => (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
export const isFateBlackMudChoice = (value: InteractionDescriptor | undefined): value is InteractionDescriptor<ChoiceData> =>
    value?.kind === 'simple-choice' && record(value.data).sourceId === BLACK_MUD_SOURCE;

export function fateBlackMudOpportunities(event: FateBlackMudRequestedEvent, timing: TimingPoint): Opportunity[] {
    const context = event.payload;
    const sourceRef = { kind: 'event' as const, id: BLACK_MUD_SOURCE, ownerId: context.playerId, controllerId: context.playerId };
    const base = { timing, sourceRef, controllerId: context.playerId, class: 'mandatory' as const, condition: true, visibility: { scope: 'controller' as const } };
    const id = `${context.frameId}:choice`;
    return [
        { ...base, id: `${id}:frame`, resolution: { type: 'child-frame', frameId: context.frameId, frameKind: BLACK_MUD_SOURCE, phase: 'preparation', phaseGate: 'block-advance-when-blocked', metadata: { ...context } }, metadata: { priority: 100 } },
        { ...base, id, resolution: { type: 'choice-request' }, choice: { requestId: id, playerId: context.playerId, ownerFrameId: context.frameId,
            kind: 'choose-option', candidates: [
                { id: 'use', label: '花费2魔力获得2战果', labelKey: 'ui.blackMud.use', value: 'use', disabled: !context.canPay },
                { id: 'skip', label: '跳过', labelKey: 'ui.blackMud.skip', value: 'skip' },
            ], selection: { min: 1, max: 1 }, skipPolicy: 'forbidden', resolution: { type: 'interaction-response' },
            ai: { status: 'game-policy', policyId: 'baseline', reason: '选择使用黑泥或跳过。' }, metadata: { ...context } } },
    ];
}

export function createFateBlackMudInteraction(opportunity: Opportunity) {
    if (opportunity.sourceRef.id !== BLACK_MUD_SOURCE) return;
    const interaction = createSimpleChoiceFromTimingOpportunity(opportunity, { title: '黑泥', titleKey: 'ui.blackMud.title', targetType: 'generic', autoResolveIfSingle: false, responseValidationMode: 'snapshot' });
    const ai = { status: 'adapter' as const, adapterId: BLACK_MUD_SOURCE, reason: '选择使用黑泥或跳过。' };
    return { ...interaction, ai, data: { ...interaction.data, ai, mudContext: opportunity.choice!.metadata as unknown as Context } };
}

export function validFateBlackMudResponse(state: MatchState<FateDominationCore>, command: Command): boolean {
    const interaction = state.sys.interaction.current;
    if (!isFateBlackMudChoice(interaction)) return false;
    const context = interaction.data.mudContext;
    const payload = record(command.payload);
    const player = state.core.players[context.playerId];
    const frame = getResolutionFrameById(state, context.frameId);
    return command.type === 'SYS_INTERACTION_RESPOND' && command.playerId === context.playerId
        && state.core.phase === 'preparation' && state.core.round === context.round && state.core.currentPlayerId === context.playerId
        && player?.blackMudActive === true && !player.corruptedGrailActive
        && payload.interactionId === interaction.id && Object.keys(payload).sort().join(',') === 'interactionId,optionId'
        && (payload.optionId === 'skip' || (payload.optionId === 'use' && canPayFateMana(player, 2)))
        && frame !== undefined && frame.id === state.sys.resolution?.activeFrameId && frame.kind === BLACK_MUD_SOURCE;
}

export function createFateBlackMudSystems(): EngineSystem<FateDominationCore>[] {
    return [{ id: 'fate-black-mud-guard', name: '黑泥选择权限', priority: 9,
        beforeCommand: ({ state, command }) => {
            if (isFateBlackMudChoice(state.sys.interaction.current) && !validFateBlackMudResponse(state, command)) return { halt: true, error: '请先完成黑泥选择。' };
        },
    }, { id: 'fate-black-mud-resolution', name: '黑泥选择结算', priority: 32,
        beforeCommand: ({ state, command }) => {
            const frame = getResolutionFrameById(state, state.sys.resolution?.activeFrameId ?? '');
            if (frame?.kind === BLACK_MUD_SOURCE && command.type === 'SYS_INTERACTION_RESPOND') return { halt: true };
        },
        afterEvents: ({ state, events }) => {
            const resolved = events.find(event => event.type === INTERACTION_EVENTS.RESOLVED && record(event.payload).sourceId === BLACK_MUD_SOURCE);
            if (!resolved) return;
            const payload = record(resolved.payload);
            const context = (payload.interactionData as ChoiceData).mudContext;
            return { state: completeResolutionFrame(state, context.frameId), events: [{ type: 'FATE_BLACK_MUD_RESOLVED', payload: { playerId: context.playerId, use: payload.optionId === 'use' }, timestamp: resolved.timestamp } satisfies GameEvent] };
        },
    }];
}
