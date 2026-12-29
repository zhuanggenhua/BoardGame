import type { Command, MatchState } from '../../../engine/types';
import type { Opportunity, TimingPoint } from '../../../engine/TimingOpportunity';
import type { EngineSystem } from '../../../engine/systems/types';
import { INTERACTION_EVENTS, type InteractionDescriptor, type SimpleChoiceData } from '../../../engine/systems/InteractionSystem';
import { createSimpleChoiceFromTimingOpportunity } from '../../../engine/systems/TimingOpportunitySystem';
import { completeResolutionFrame, getResolutionFrameById } from '../../../engine/systems/resolutionStack';
import { capFateMana } from './rules';
import type { FateArtOfDeathRequestedEvent, FateArtOfDeathResolvedEvent, FateDominationCore } from './types';

const SOURCE = 'fate:art-of-death';
type Context = FateArtOfDeathRequestedEvent['payload'];
export function fateArtOfDeathResult(core: FateDominationCore, context: Context, choice: 'score' | 'mana',
    timestamp: number): FateArtOfDeathResolvedEvent {
    const player = core.players[context.playerId];
    const amount = choice === 'score' ? 2 : capFateMana(player.masterId, player.mana + context.terrain + 2) - player.mana;
    return { type: 'FATE_ART_OF_DEATH_RESOLVED', payload: {
        playerId: player.id, skillId: context.skillId, choice, amount, terrain: context.terrain,
    }, timestamp };
}
type ChoiceData = SimpleChoiceData & { artContext: Context };
const record = (value: unknown) => (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
export const isFateArtOfDeathChoice = (interaction: InteractionDescriptor | undefined): interaction is InteractionDescriptor<ChoiceData> =>
    interaction?.kind === 'simple-choice' && record(interaction.data).sourceId === SOURCE;

export function fateArtOfDeathOpportunities(event: FateArtOfDeathRequestedEvent, timing: TimingPoint): Opportunity[] {
    const context = event.payload;
    const sourceRef = { kind: 'event' as const, id: SOURCE, ownerId: context.playerId, controllerId: context.playerId };
    const base = { timing, sourceRef, controllerId: context.playerId, class: 'optional' as const, condition: true, visibility: { scope: 'controller' as const } };
    const id = `${context.frameId}:choice`;
    return [
        { ...base, id: `${id}:frame`, resolution: { type: 'child-frame', frameId: context.frameId, frameKind: SOURCE, phase: 'action', phaseGate: 'block-advance-when-blocked', metadata: { ...context } }, metadata: { priority: 100 } },
        { ...base, id, resolution: { type: 'choice-request' }, choice: { requestId: id, playerId: context.playerId, ownerFrameId: context.frameId,
            kind: 'choose-option', candidates: [
                { id: 'score', label: '获得2点战果', labelKey: 'ui.artOfDeath.score', value: 'score' },
                { id: 'mana', label: '获得魔力', labelKey: 'ui.artOfDeath.mana', value: 'mana' },
            ], selection: { min: 1, max: 1 }, skipPolicy: 'cancel-only',
            recoveryAction: {
                id: 'cancel-art-of-death',
                label: '取消',
                kind: 'choice-request-cancel',
                commands: [{ type: 'SYS_INTERACTION_CANCEL', payload: { interactionId: id } }],
            },
            resolution: { type: 'interaction-response' },
            ai: { status: 'game-policy', policyId: 'baseline', reason: '选择战果或魔力。' }, metadata: { ...context } } },
    ];
}

export function createFateArtOfDeathInteraction(opportunity: Opportunity) {
    if (opportunity.sourceRef.id !== SOURCE) return;
    const interaction = createSimpleChoiceFromTimingOpportunity(opportunity, { title: '死之艺术', titleKey: 'ui.artOfDeath.title', targetType: 'generic', autoResolveIfSingle: false, responseValidationMode: 'snapshot' });
    const ai = { status: 'adapter' as const, adapterId: SOURCE, reason: '选择战果或魔力。' };
    return { ...interaction, ai, data: { ...interaction.data, ai, artContext: opportunity.choice!.metadata as unknown as Context } };
}

export function validFateArtOfDeathResponse(state: MatchState<FateDominationCore>, command: Command): boolean {
    const interaction = state.sys.interaction.current;
    if (!isFateArtOfDeathChoice(interaction)) return false;
    const context = interaction.data.artContext;
    const payload = record(command.payload);
    const frame = getResolutionFrameById(state, context.frameId);
    if (frame === undefined || frame.id !== state.sys.resolution?.activeFrameId || frame.kind !== SOURCE) return false;
    if (command.type === 'SYS_INTERACTION_CANCEL') {
        return command.playerId === context.playerId && payload.interactionId === interaction.id
            && Object.keys(payload).sort().join(',') === 'interactionId';
    }
    return command.type === 'SYS_INTERACTION_RESPOND' && command.playerId === context.playerId
        && state.core.phase === 'action' && state.core.round === context.round && state.core.currentPlayerId === context.playerId
        && state.core.players[context.playerId]?.activeSkills.includes(context.skillId)
        && payload.interactionId === interaction.id && Object.keys(payload).sort().join(',') === 'interactionId,optionId'
        && (payload.optionId === 'score' || payload.optionId === 'mana');
}

export function createFateArtOfDeathSystems(): EngineSystem<FateDominationCore>[] {
    return [{ id: 'fate-art-of-death-guard', name: '死之艺术选择权限', priority: 9,
        beforeCommand: ({ state, command }) => {
            if (isFateArtOfDeathChoice(state.sys.interaction.current) && !validFateArtOfDeathResponse(state, command)) return { halt: true, error: '请先完成死之艺术的选择。' };
        },
    }, { id: 'fate-art-of-death-resolution', name: '死之艺术选择结算', priority: 32,
        beforeCommand: ({ state, command }) => {
            const frame = getResolutionFrameById(state, state.sys.resolution?.activeFrameId ?? '');
            if (frame?.kind === SOURCE && (command.type === 'SYS_INTERACTION_RESPOND' || command.type === 'SYS_INTERACTION_CANCEL')) return { halt: true };
        },
        afterEvents: ({ state, events }) => {
            const resolved = events.find(event => event.type === INTERACTION_EVENTS.RESOLVED && record(event.payload).sourceId === SOURCE);
            if (resolved) {
                const payload = record(resolved.payload);
                const context = (payload.interactionData as ChoiceData).artContext;
                const choice = payload.optionId as 'score' | 'mana';
                return { state: completeResolutionFrame(state, context.frameId),
                    events: [fateArtOfDeathResult(state.core, context, choice, resolved.timestamp)] };
            }
            const cancelled = events.find(event => event.type === INTERACTION_EVENTS.CANCELLED && record(event.payload).sourceId === SOURCE);
            if (!cancelled) return;
            const context = (record(cancelled.payload).interactionData as ChoiceData | undefined)?.artContext;
            if (!context?.frameId) return;
            return { state: completeResolutionFrame(state, context.frameId), events: [] };
        },
    }];
}
