import type { EngineSystem } from '../../../engine/systems/types';
import { isSpectatorPlayerId } from '../../../engine/playerView';
import { getUndoSnapshotCount } from '../../../engine/systems/UndoSystem';
import { MAGE_WARS_INTERACTION_SOURCE_IDS } from './systems';
import { getMageWarsSpellCardFromConfig } from '../data/configPackage';
import { MAGE_WARS_EVENTS } from './events';
import { MAGE_GIFT_SOURCE, type MageGiftChoice } from './standardMageChoices';
import type { MageWarsCore } from './types';

/** 绑定选择在首次施放前仅对施法者可见，历史事件保留当时的可见范围。 */
function hideBindingChoice(payload: Record<string, unknown>) {
    const { boundSpellCardId: _binding, ...visible } = payload;
    return visible;
}

function projectResponse(originalContext: Record<string, unknown>, playerId: string) {
    const { otherMandatory: _pending, ...context } = originalContext;
    const casterId = context.originalSpellOwnerId ?? context.triggeringPlayerId;
    const original = context.originalPayload as Record<string, unknown> | undefined;
    if (casterId === playerId || original?.boundSpellCardId === undefined) return context;
    return { ...context, originalPayload: hideBindingChoice(original) };
}

/** 隐藏计划与尚未展示的结界身份不能从事件流恢复。 */
function privatePrompt(prompt: {data?:unknown}) {
    const source = (prompt.data as {sourceId?:string} | undefined)?.sourceId;
    const ids = MAGE_WARS_INTERACTION_SOURCE_IDS;
    return source === MAGE_GIFT_SOURCE || [ids.ENCHANTMENT_REVEAL_WINDOW, ids.ENCHANTMENT_RESPONSE_REVEAL, ids.TRAP_ORDER, ids.COUNTER_ORDER,
        ids.INFERNO_TRAP_CHOICE, ids.TELEPORT_TRAP_CHOICE].some(id=>id===source);
}

export function createMageWarsEventVisibilitySystem(): EngineSystem<MageWarsCore> {
    return {
        id: 'mage-wars-event-visibility',
        name: 'Mage Wars event visibility',
        playerView: (state, playerId) => ({
            undo: { ...state.sys.undo, snapshots: [], snapshotCount: getUndoSnapshotCount(state.sys.undo) },
            ...(isSpectatorPlayerId(playerId) && (
                (state.sys.interaction.current && privatePrompt(state.sys.interaction.current))
                || state.sys.interaction.queue.some(privatePrompt))
                ? { interaction: { ...state.sys.interaction, current: undefined, queue: [] } } : {}),
            ...(state.sys.resolution ? {
                resolution: {
                    ...state.sys.resolution,
                    frames: state.sys.resolution.frames.map((frame) => {
                        if (frame.kind === 'mage-wars.counter-order') return { ...frame, metadata: {} };
                        if (frame.kind === 'mage-wars.enchantment-reveal-window') {
                            const { revealWindow: _window, ...metadata } = frame.metadata ?? {};
                            return { ...frame, metadata };
                        }
                        if (frame.kind === 'mage-wars.divine-intervention') {
                            const { context: _context, ...metadata } = frame.metadata ?? {};
                            return { ...frame, metadata };
                        }
                        const context = frame.metadata?.mageWarsResponse as Record<string, unknown> | undefined;
                        if (!context) return frame;
                        const spell = typeof context.spellCardId === 'number' ? getMageWarsSpellCardFromConfig(context.spellCardId) : undefined;
                        const casterId = context.originalSpellOwnerId ?? context.triggeringPlayerId;
                        if (context.responseOwnerId === playerId && !(spell?.spellType === '结界' && casterId !== playerId)) {
                            return { ...frame, metadata: { ...frame.metadata, mageWarsResponse: projectResponse(context, playerId) } };
                        }
                        const { mageWarsResponse: _response, ...metadata } = frame.metadata ?? {};
                        return { ...frame, metadata };
                    }),
                },
            } : {}),
            eventStream: {
                ...state.sys.eventStream,
                entries: state.sys.eventStream.entries.map((entry) => {
                    const event = entry.event;
                    const payload = event.payload as Record<string, unknown> | undefined;
                    if (!payload) return entry;
                    if (event.type === MAGE_WARS_EVENTS.MAGE_GIFT_CHOSEN || payload.sourceId === MAGE_GIFT_SOURCE) {
                        const choice = (payload.value ?? payload) as Partial<MageGiftChoice>;
                        if (choice.gift?.kind === 'bind' && choice.gift.playerId !== playerId) {
                            return { ...entry, event: { ...event, payload: { gift: choice.gift } } };
                        }
                    }
                    if (event.type === MAGE_WARS_EVENTS.COUNTER_ORDER) {
                        return { ...entry, event: { ...event, payload: { ownerId: payload.ownerId } } };
                    }
                    if (event.type === MAGE_WARS_EVENTS.ENCHANTMENT_REVEAL_WINDOW) {
                        const { context: _context, ...visible } = payload;
                        return { ...entry, event: { ...event, payload: visible } };
                    }
                    const context = payload.context as Record<string, unknown> | undefined;
                    if (context?.responseCardId !== undefined) {
                        const { responseCardId: _cardId, ...withoutResponseCard } = context;
                        let visibleContext = context.responseOwnerId === playerId ? context : withoutResponseCard;
                        const casterId = context.originalSpellOwnerId ?? context.triggeringPlayerId;
                        const spell = typeof context.spellCardId === 'number' ? getMageWarsSpellCardFromConfig(context.spellCardId) : undefined;
                        if (spell?.spellType === '结界' && casterId !== playerId) {
                            const { spellCardId: _spellCardId, originalPayload: _originalPayload, ...withoutSpell } = visibleContext;
                            visibleContext = withoutSpell;
                        }
                        return { ...entry, event: { ...event, payload: { ...payload, context: projectResponse(visibleContext, playerId) } } };
                    }
                    if (event.type === MAGE_WARS_EVENTS.SPELL_COUNTERED && payload.spellOwnerId !== playerId
                        && typeof payload.spellCardId === 'number' && getMageWarsSpellCardFromConfig(payload.spellCardId)?.spellType === '结界') {
                        const { spellCardId: _spellCardId, ...visible } = payload;
                        return { ...entry, event: { ...event, payload: visible } };
                    }
                    if (event.type === MAGE_WARS_EVENTS.SPELLS_PLANNED && payload.playerId !== playerId) {
                        return { ...entry, event: { ...event, payload: { ...payload, spellCardIds: [] } } };
                    }
                    if ((event.type === MAGE_WARS_EVENTS.OBJECT_SPELL_PLANNED
                        || event.type === MAGE_WARS_EVENTS.OBJECT_SPELL_RETURNED) && payload.ownerId !== playerId) {
                        const { spellCardId: _spellCardId, ...visible } = payload;
                        return { ...entry, event: { ...event, payload: visible } };
                    }
                    if (payload.boundSpellCardId !== undefined && (payload.ownerId ?? payload.playerId) !== playerId) {
                        return { ...entry, event: { ...event, payload: hideBindingChoice(payload) } };
                    }
                    const object = payload.object as Record<string, unknown> | undefined;
                    if (event.type === MAGE_WARS_EVENTS.ARENA_OBJECT_SUMMONED && object?.boundSpellCardId !== undefined
                        && object.ownerId !== playerId) {
                        return { ...entry, event: { ...event, payload: { ...payload, object: hideBindingChoice(object) } } };
                    }
                    if (event.type === MAGE_WARS_EVENTS.ARENA_OBJECT_SUMMONED && object?.kind === 'enchantment'
                        && object.revealed === false && object.ownerId !== playerId) {
                        const { sourceSpellCardId: _cardId, sourceObjectId: _source, name: _name,
                            rulesText: _rules, typeLine: _type, schoolLine: _school, attackOrTraitLine: _traits, ...visible } = object;
                        return { ...entry, event: { ...event, payload: { ...payload, object: visible } } };
                    }
                    if ((event.type === MAGE_WARS_EVENTS.SPELL_CAST_STARTED || event.type === MAGE_WARS_EVENTS.SPELL_CAST_RESOLVED)
                        && payload.playerId !== playerId && typeof payload.spellCardId === 'number') {
                        const spell = getMageWarsSpellCardFromConfig(payload.spellCardId);
                        const hasHiddenInstance = Object.values(state.core.objects).some((candidate) => (
                            candidate.kind === 'enchantment' && candidate.revealed === false
                            && candidate.ownerId === payload.playerId && candidate.sourceSpellCardId === payload.spellCardId
                        )) || state.sys.eventStream.entries.some(({ event: recorded }) => {
                            if (recorded.type !== MAGE_WARS_EVENTS.ARENA_OBJECT_SUMMONED) return false;
                            const object = (recorded.payload as { object?: { kind?: string; revealed?: boolean; ownerId?: string; sourceSpellCardId?: number } }).object;
                            return object?.kind === 'enchantment' && object.revealed === false
                                && object.ownerId === payload.playerId && object.sourceSpellCardId === payload.spellCardId;
                        });
                        if (hasHiddenInstance || spell?.spellType === '结界' || spell?.semantics?.abilityKind === 'hidden-enchantment' || spell?.semantics?.abilityKind === 'hidden-response-enchantment') {
                            const { spellCardId: _cardId, ...visible } = payload;
                            return { ...entry, event: { ...event, payload: visible } };
                        }
                    }
                    return entry;
                }),
            },
        }),
    };
}
