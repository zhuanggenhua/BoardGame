import type { Command, GameEvent, MatchState } from '../../../engine/types';
import type { EngineSystem } from '../../../engine/systems/types';
import type { Opportunity, TimingPoint } from '../../../engine/TimingOpportunity';
import { INTERACTION_EVENTS, type InteractionDescriptor, type SimpleChoiceData } from '../../../engine/systems/InteractionSystem';
import { createSimpleChoiceFromTimingOpportunity } from '../../../engine/systems/TimingOpportunitySystem';
import { completeResolutionFrame, getResolutionFrameById } from '../../../engine/systems/resolutionStack';
import { canUseFateAbility } from './mechanics';
import { fateAbilityUsageKey } from './abilitySource';
import { resolveFatePlayerAbility } from './abilityRegistry';
import type {
    CardInstance,
    FateArmyChoiceRequestedEvent,
    FateDominationCore,
    FateDominationEvent,
} from './types';

export const FATE_ARMY_CHOICE = 'fate:army-choice';
export const FATE_ARMY_COUNT = 5;
const AI_SUPPORT = { status: 'game-policy' as const, policyId: 'baseline', reason: '按王之军势正式权限分配5张力量与迅捷临时基础攻击并支持取消。' };
const INTERACTION_AI = { status: 'adapter' as const, adapterId: 'fate-army', reason: AI_SUPPORT.reason };

export interface FateArmyChoiceContext extends Record<string, unknown> {
    playerId: string;
    skillId: string;
    round: number;
    generation: string;
    frameId: string;
}

export interface FateArmyChoiceData extends SimpleChoiceData<string> {
    fateContext: FateArmyChoiceContext;
}

const record = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};

export const fateArmyFrameId = (round: number, playerId: string, skillId: string, generation: string) =>
    `fate:army-frame:${round}:${playerId}:${skillId}:${generation}`;

export const fateArmyInteractionId = (round: number, playerId: string, skillId: string, generation: string) =>
    `${FATE_ARMY_CHOICE}:${round}:${playerId}:${skillId}:${generation}`;

export function isFateArmyChoice(interaction: InteractionDescriptor | undefined): interaction is InteractionDescriptor<FateArmyChoiceData> {
    return interaction?.kind === 'simple-choice' && record(interaction.data).sourceId === FATE_ARMY_CHOICE;
}

function contextFor(value: unknown): FateArmyChoiceContext | undefined {
    const data = record(value);
    const ctx = record(data.fateContext);
    if (data.sourceId !== FATE_ARMY_CHOICE || typeof ctx.playerId !== 'string' || typeof ctx.skillId !== 'string'
        || typeof ctx.round !== 'number' || typeof ctx.generation !== 'string'
        || !/^e\d+-u\d+$/.test(ctx.generation) || typeof ctx.frameId !== 'string') return undefined;
    return ctx as unknown as FateArmyChoiceContext;
}

function liveArmyContext(core: FateDominationCore, context: FateArmyChoiceContext): boolean {
    const player = core.players[context.playerId];
    if (!player || player.eliminated || core.currentPlayerId !== context.playerId || core.phase !== 'action'
        || core.round !== context.round || !player.activeSkills.includes(context.skillId)) return false;
    const ability = resolveFatePlayerAbility(core, context.playerId, context.skillId);
    if (!ability?.effects.some(effect => effect.type === 'create-temporary-attacks')) return false;
    const usageKey = fateAbilityUsageKey(context.skillId, 'action');
    return !player.usedAbilityIds.includes(context.skillId)
        && !player.usedAbilityIds.includes(usageKey)
        && canUseFateAbility(core, context.playerId, 'action').valid;
}

export function fateArmyChoiceOpportunities(
    event: FateArmyChoiceRequestedEvent,
    timing: TimingPoint,
    core: FateDominationCore,
): Opportunity<string>[] {
    const { playerId, skillId, round, generation, frameId } = event.payload;
    const metadata: FateArmyChoiceContext = { playerId, skillId, round, generation, frameId };
    if (!liveArmyContext(core, metadata) || frameId !== fateArmyFrameId(round, playerId, skillId, generation)) return [];
    const id = fateArmyInteractionId(round, playerId, skillId, generation);
    const sourceRef = { kind: 'event' as const, id: FATE_ARMY_CHOICE, ownerId: playerId, controllerId: playerId };
    const candidates = Array.from({ length: FATE_ARMY_COUNT + 1 }, (_, strength) => ({
        id: String(strength),
        label: `力量 ${strength} 张 · 迅捷 ${FATE_ARMY_COUNT - strength} 张`,
        value: String(strength),
    }));
    return [
        {
            id: `${id}:frame`,
            timing,
            sourceRef,
            controllerId: playerId,
            class: 'mandatory',
            condition: true,
            resolution: { type: 'child-frame', frameId, frameKind: FATE_ARMY_CHOICE, phase: 'action', phaseGate: 'block-advance-when-blocked', metadata },
            visibility: { scope: 'controller' },
            metadata: { ...metadata, priority: 100 },
        },
        {
            id,
            timing,
            sourceRef,
            controllerId: playerId,
            class: 'mandatory',
            condition: true,
            resolution: { type: 'choice-request' },
            visibility: { scope: 'controller' },
            choice: {
                requestId: id,
                playerId,
                ownerFrameId: frameId,
                kind: 'choose-option',
                candidates,
                selection: { min: 1, max: 1 },
                skipPolicy: 'cancel-only',
                recoveryAction: {
                    id: 'cancel-army-intent',
                    label: '取消',
                    kind: 'choice-request-cancel',
                    commands: [{ type: 'SYS_INTERACTION_CANCEL', payload: { interactionId: id } }],
                },
                resolution: { type: 'interaction-response' },
                ai: AI_SUPPORT,
                metadata,
            },
        },
    ];
}

export function createFateArmyInteraction(opportunity: Opportunity): InteractionDescriptor<FateArmyChoiceData> | undefined {
    if (opportunity.sourceRef.id !== FATE_ARMY_CHOICE) return undefined;
    const interaction = createSimpleChoiceFromTimingOpportunity<string>(opportunity as Opportunity<string>, {
        title: '王之军势',
        subtitle: '创造并激活 5 张临时的威力 2 力量或迅捷基础攻击直至回合结束',
        targetType: 'generic',
        autoResolveIfSingle: false,
        responseValidationMode: 'snapshot',
    });
    const fateContext = contextFor({ sourceId: FATE_ARMY_CHOICE, fateContext: opportunity.choice?.metadata });
    if (!fateContext) throw new Error('Fate army choice is missing its context');
    return { ...interaction, ai: INTERACTION_AI, data: { ...interaction.data, ai: INTERACTION_AI, fateContext } };
}

function hasBoundArmyFrame(state: MatchState<FateDominationCore>, interaction: InteractionDescriptor, context: FateArmyChoiceContext): boolean {
    const frame = getResolutionFrameById(state, context.frameId);
    return !!frame && frame.kind === FATE_ARMY_CHOICE
        && frame.phase === 'action' && frame.metadata?.round === context.round
        && frame.metadata?.playerId === context.playerId && frame.metadata?.skillId === context.skillId
        && frame.metadata?.generation === context.generation
        && interaction.id === fateArmyInteractionId(context.round, context.playerId, context.skillId, context.generation)
        && interaction.resolutionFrameId === context.frameId
        && state.sys.resolution?.activeFrameId === context.frameId;
}

export function validFateArmyResponse(state: MatchState<FateDominationCore>, command: Command): boolean {
    const interaction = state.sys.interaction.current;
    if (!isFateArmyChoice(interaction)) return false;
    const context = contextFor(interaction.data);
    const payload = record(command.payload);
    if (!context || !hasBoundArmyFrame(state, interaction, context)) return false;
    if (command.type === 'SYS_INTERACTION_CANCEL') {
        return command.playerId === context.playerId && interaction.playerId === context.playerId
            && payload.interactionId === interaction.id && Object.keys(payload).sort().join(',') === 'interactionId';
    }
    if (command.type !== 'SYS_INTERACTION_RESPOND' || command.playerId !== context.playerId || interaction.playerId !== context.playerId) return false;
    if (!liveArmyContext(state.core, context)) return false;
    if (payload.interactionId !== interaction.id || Object.keys(payload).sort().join(',') !== 'interactionId,optionId') return false;
    const optionId = payload.optionId;
    return typeof optionId === 'string' && /^[0-5]$/.test(optionId)
        && interaction.data.options.some(option => option.id === optionId && !option.disabled);
}

export function buildArmyTemporaryCards(skillId: string, generation: string, strengthCount: number): CardInstance[] {
    const clamped = Math.max(0, Math.min(FATE_ARMY_COUNT, strengthCount));
    const agilityCount = FATE_ARMY_COUNT - clamped;
    return [
        ...Array.from({ length: clamped }, (_, index) => ({
            id: `${skillId}:temp:${generation}:str:${index}`,
            definitionId: 'cardB1',
        })),
        ...Array.from({ length: agilityCount }, (_, index) => ({
            id: `${skillId}:temp:${generation}:agi:${index}`,
            definitionId: 'cardQ1',
        })),
    ];
}

export function createFateArmyChoiceSystems(): EngineSystem<FateDominationCore>[] {
    return [
        {
            id: 'fate-army-guard',
            name: 'Fate 王之军势权限',
            priority: 9,
            beforeCommand: ({ state, command }) => {
                if (state.sys.tutorial.active && command.type.startsWith('SYS_TUTORIAL_')) return;
                if (!isFateArmyChoice(state.sys.interaction.current)) return;
                if (!validFateArmyResponse(state, command)) return { halt: true, error: '请先完成或取消当前王之军势分配。' };
            },
        },
        {
            id: 'fate-army-resolution',
            name: 'Fate 王之军势结算',
            priority: 32,
            beforeCommand: ({ state, command }) => {
                const frame = state.sys.resolution?.frames?.find(item => item.id === state.sys.resolution?.activeFrameId && item.kind === FATE_ARMY_CHOICE);
                const meta = frame?.metadata;
                const expectedInteractionId = frame && meta && typeof meta.round === 'number' && typeof meta.playerId === 'string'
                    && typeof meta.skillId === 'string' && typeof meta.generation === 'string'
                    ? fateArmyInteractionId(meta.round, meta.playerId, meta.skillId, meta.generation)
                    : undefined;
                if (expectedInteractionId && ['SYS_INTERACTION_RESPOND', 'SYS_INTERACTION_CANCEL'].includes(command.type)
                    && record(command.payload).interactionId === expectedInteractionId && command.playerId === meta?.playerId) {
                    return { halt: true };
                }
            },
            afterEvents: ({ state, events }) => {
                const resolved = events.filter(event => event.type === INTERACTION_EVENTS.RESOLVED && record(event.payload).sourceId === FATE_ARMY_CHOICE);
                if (resolved.length) {
                    let nextState = state;
                    const generated: FateDominationEvent[] = [];
                    for (const event of resolved) {
                        const payload = record(event.payload);
                        const context = contextFor(payload.interactionData);
                        const optionId = payload.optionId;
                        if (!context || payload.playerId !== context.playerId || typeof optionId !== 'string' || !/^[0-5]$/.test(optionId)) {
                            throw new Error('Invalid committed Fate Army choice');
                        }
                        const timestamp = typeof event.timestamp === 'number' ? event.timestamp : 0;
                        const cards = buildArmyTemporaryCards(context.skillId, context.generation, Number(optionId));
                        generated.push(
                            {
                                type: 'FATE_ABILITY_USED',
                                payload: { playerId: context.playerId, skillId: context.skillId, usageKey: fateAbilityUsageKey(context.skillId, 'action'), manaSpent: 0 },
                                sourceCommandType: 'SYS_INTERACTION_RESPOND',
                                timestamp,
                            },
                            {
                                type: 'FATE_TEMPORARY_ATTACKS_CREATED',
                                payload: { playerId: context.playerId, skillId: context.skillId, cards },
                                sourceCommandType: 'SYS_INTERACTION_RESPOND',
                                timestamp,
                            },
                        );
                        nextState = completeResolutionFrame(nextState, context.frameId);
                    }
                    return { state: nextState, events: generated as GameEvent[] };
                }

                const cancelled = events.filter(event => event.type === INTERACTION_EVENTS.CANCELLED && record(event.payload).sourceId === FATE_ARMY_CHOICE);
                if (!cancelled.length) return;
                let nextState = state;
                for (const event of cancelled) {
                    const payload = record(event.payload);
                    const context = contextFor(payload.interactionData);
                    if (context?.frameId) {
                        const frame = getResolutionFrameById(nextState, context.frameId);
                        if (frame && frame.kind === FATE_ARMY_CHOICE) nextState = completeResolutionFrame(nextState, frame.id);
                    }
                }
                return { state: nextState };
            },
        },
    ];
}
