import type { ActionLogEntry, ActionLogSegment, Command, GameEvent, MatchState } from '../../engine/types';
import { fateCardPreview } from './data/cardArtwork';
import { FATE_MASTER_REFERENCE_COMPONENTS } from './data/masterReferenceComponents';
import { resolveFateAttack } from './domain/attackSelection';
import { resolveFateAbilitySource } from './domain/abilitySource';
import { resolveFatePrintedCard } from './domain/copyEffects';
import { resolveFatePlayerAbility } from './domain/abilityRegistry';
import type { FateDominationCore, LocationId } from './domain/types';
import { FATE_MANA_PER_COMMAND_SPELL } from './domain/rules';

export const FATE_LOG_COMMANDS = [
    'DEPLOY_MASTER', 'CONFIRM_ATTACK',
    'ADVANCE_PHASE', 'MOVE_PLAYER', 'PASS_ACTION', 'RESOLVE_LOCATION', 'PLAY_SKILL', 'USE_COMMAND_SPELL', 'USE_TOKIOMI_ITEM', 'USE_RIN_GEM', 'SYS_INTERACTION_RESPOND',
] as const;

// 确认攻击提交的是尚未写入权威状态的两张牌，因此是独立决策点。
export const FATE_UNDO_COMMANDS = [
    'SELECT_MASTER', 'SELECT_SERVANT', 'DEPLOY_MASTER', 'CONFIRM_ATTACK', 'MOVE_PLAYER', 'PLAY_SKILL', 'USE_COMMAND_SPELL', 'USE_RIN_GEM',
] as const;

function segment(key: string, params?: Record<string, string>, paramI18nKeys?: string[]): ActionLogSegment {
    return { type: 'i18n', ns: 'game-fate-domination', key: `log.${key}`, ...(params && { params }), ...(paramI18nKeys && { paramI18nKeys }) };
}

function formatFateCommandLog({ command, state, events, afterEventsRound }: {
    command: Command; state: MatchState<unknown>; events: GameEvent[]; afterEventsRound: number;
}): ActionLogEntry | null {
    const core = state.core as FateDominationCore;
    const payload = (command.payload ?? {}) as Record<string, unknown>;
    const skillId = typeof payload.skillId === 'string' ? payload.skillId : '';
    const ability = skillId ? resolveFatePlayerAbility(core, command.playerId, skillId) : undefined;
    const rawAbility = !ability && skillId ? resolveFateAbilitySource(core.players[command.playerId], skillId, core.ruleState?.copies) : undefined;
    const locationId = typeof payload.locationId === 'string' ? payload.locationId as LocationId : undefined;
    const location = locationId && core.battlefield[locationId] ? `log.locations.${locationId}` : 'log.unknownLocation';
    const resolved = command.type === 'SYS_INTERACTION_RESPOND' ? events.find(event => [
        'FATE_RIDING_CARDS_PLAYED', 'FATE_TEMPORARY_ATTACKS_CREATED', 'FATE_CHARIOT_RESOLVED', 'FATE_INVESTIGATION_RESOLVED',
        'FATE_POST_BATTLE_SEAL_CHOSEN', 'FATE_BATTLEFIELD_ATTACK_DECIDED',
    ].includes(event.type)) : undefined;
    const timestamp = typeof command.timestamp === 'number' ? command.timestamp : 0;
    const sequence = state.sys.eventStream?.nextId ?? 0;
    if (resolved) {
        const result = resolved.payload as { cardIds?: string[]; restore?: boolean; placed?: boolean };
        const labels: Record<string, ActionLogSegment | undefined> = {
            FATE_RIDING_CARDS_PLAYED: result.cardIds?.length ? segment('ridingPlayed') : undefined,
            FATE_TEMPORARY_ATTACKS_CREATED: segment('armyResolved'),
            FATE_CHARIOT_RESOLVED: segment('chariotResolved'),
            FATE_INVESTIGATION_RESOLVED: (() => {
                const investigation = resolved.payload as import('./domain/types').FateInvestigationResolvedEvent['payload'];
                return segment(investigation.cardId ? 'investigationPlaced' : 'investigationKept', { targetPlayerId: investigation.targetPlayerId });
            })(),
            FATE_POST_BATTLE_SEAL_CHOSEN: result.restore ? segment(core.players[command.playerId]?.masterId === 'm_zouken' ? 'zoukenSealGain' : 'restoreSeal') : undefined,
            FATE_BATTLEFIELD_ATTACK_DECIDED: segment(result.placed ? 'fieldPlaced' : 'fieldClosed'),
        };
        const label = labels[resolved.type];
        if (!label) return null;
        const segments: ActionLogSegment[] = [label];
        if (resolved.type === 'FATE_RIDING_CARDS_PLAYED') {
            const riding = resolved.payload as import('./domain/types').FateRidingCardsPlayedEvent['payload'];
            segments.push(segment('ridingCost', { mana: String(riding.manaSpent) }));
            for (const id of riding.cardIds) {
                const card = resolveFateAttack(core.players[riding.playerId], id, core.ruleState?.copies)?.definition;
                if (card) segments.push({ type: 'card', cardId: card.id, previewText: card.name, previewRef: fateCardPreview(card.assetPath) });
            }
        }
        if (resolved.type === 'FATE_BATTLEFIELD_ATTACK_DECIDED' && result.placed) {
            const field = resolved.payload as { playerId: string; skillId: string };
            const card = resolveFateAttack(core.players[field.playerId], field.skillId, core.ruleState?.copies)?.definition;
            if (card) segments.push({ type: 'card', cardId: card.id, previewText: card.name, previewRef: fateCardPreview(card.assetPath) });
        }
        if (resolved.type === 'FATE_CHARIOT_RESOLVED') {
            const chosen = (resolved.payload as import('./domain/types').FateChariotResolvedEvent['payload']).selected;
            segments.push({ type: 'card', cardId: chosen.id, previewText: chosen.name, previewRef: fateCardPreview(chosen.assetPath) });
        }
        return { id: `${resolved.type}-${command.playerId}-${timestamp}-${sequence}`, timestamp,
            actorId: command.playerId, kind: resolved.type, segments };
    }
    if (afterEventsRound !== 0 || command.type === 'SYS_INTERACTION_RESPOND') return null;
    const revealedHand = events.some(event => (event.type === 'ATTACKS_CONFIRMED' || event.type === 'ACTION_PASSED')
        && (event.payload as { revealHand?: boolean }).revealHand === true);
    const moved = events.find(event => event.type === 'PLAYER_MOVED' && (event.payload as { playerId?: string }).playerId === command.playerId);
    const movedTo = (moved?.payload as { to?: LocationId } | undefined)?.to;
    const skillName = ability?.name ?? rawAbility?.skill.name;
    const spellEvent = events.find(event => event.type === 'COMMAND_SPELL_USED')?.payload as import('./domain/types').CommandSpellUsedEvent['payload'] | undefined;
    const spellLabel: ActionLogSegment | undefined = spellEvent?.effect === 'mana' && spellEvent.manaGained !== undefined
        ? { type: 'i18n', ns: 'game-fate-domination', key: 'log.commandSpellMana', params: { amount: String(spellEvent.manaGained) },
            interactiveParams: { amount: { text: String(spellEvent.manaGained), breakdown: [
                { label: 'log.commandSpellManaBase', labelIsI18n: true, labelNs: 'game-fate-domination', value: FATE_MANA_PER_COMMAND_SPELL },
                ...(spellEvent.manaGained < FATE_MANA_PER_COMMAND_SPELL ? [{ label: 'log.commandSpellManaCap', labelIsI18n: true, labelNs: 'game-fate-domination', value: spellEvent.manaGained - FATE_MANA_PER_COMMAND_SPELL }] : []),
            ] } } }
        : spellEvent?.effect === 'battle' ? segment('commandSpellBattle')
        : spellEvent?.effect === 'move' && movedTo ? segment('commandSpellMove', { location: `log.locations.${movedTo}` }, ['location'])
        : undefined;
    const labels: Record<string, ActionLogSegment | undefined> = {
        DEPLOY_MASTER: segment('deploy', { location }, ['location']),
        ...(events.some(event => event.type === 'INITIAL_ATTACK_HAND_DEALT') ? { ADVANCE_PHASE: segment('finishSetup') } :
            events.some(event => event.type === 'PHASE_ADVANCED') ? { ADVANCE_PHASE: segment('advance', { phase: `phases.${core.phase}` }, ['phase']) } : {}),
        MOVE_PLAYER: segment('move', { location }, ['location']),
        PASS_ACTION: segment(revealedHand ? 'passWithRevealedHand' : 'pass'),
        PLAY_SKILL: ability?.effects.some(effect => effect.type === 'riding') ? undefined
            : events.some(event => event.type === 'FATE_COPY_PROXY_CREATED')
                ? (() => {
                    const copyEvent = events.find(event => event.type === 'FATE_COPY_PROXY_CREATED');
                    const printedId = (copyEvent?.payload as { record?: { printedDefinitionId?: string } } | undefined)?.record?.printedDefinitionId ?? '';
                    const name = resolveFatePrintedCard(printedId)?.name ?? ability?.name ?? '';
                    return segment('copyResolved', { name });
                })()
                : skillName && movedTo ? segment('playSkillMove', { name: skillName, location: `log.locations.${movedTo}` }, ['location'])
                : ability ? segment('playSkill', { name: ability.name })
                    : rawAbility ? segment('playSkill', { name: rawAbility.skill.name }) : segment('playAbility'),
        USE_COMMAND_SPELL: spellLabel,
    };
    const label = labels[command.type];
    if (!label || (command.type === 'PLAY_SKILL' && events.some(event => event.type === 'FATE_ABILITY_UNIMPLEMENTED'))) return null;
    const entry: ActionLogEntry & { fatePrivateInspection?: boolean } = {
        id: `${command.type}-${command.playerId}-${timestamp}-${sequence}`, timestamp,
        actorId: command.playerId, kind: command.type, segments: [label],
    };
    return entry;
}

export function formatFateActionLog(args: Parameters<typeof formatFateCommandLog>[0]): ActionLogEntry[] {
    const commandEntry = formatFateCommandLog(args);
    const entries = commandEntry ? [commandEntry] : [];
    const timestamp = args.command.timestamp ?? 0;
    const sequence = args.state.sys.eventStream?.nextId ?? 0;
    const append = (id: string, actorId: string, kind: string, label: ActionLogSegment) => {
        entries.push({ id, timestamp, actorId, kind, segments: [label] });
    };
    const appendComponent = (id: string, actorId: string, kind: string, label: ActionLogSegment, masterId: string, componentId: string) => {
        const component = FATE_MASTER_REFERENCE_COMPONENTS[masterId]?.find(item => item.id === componentId);
        const segments: ActionLogSegment[] = [label];
        if (component) segments.push({ type: 'card', cardId: component.id, previewText: component.name, previewRef: fateCardPreview(component.assetPath) });
        entries.push({ id, timestamp, actorId, kind, segments });
    };
    for (const [eventIndex, event] of args.events.entries()) {
        const eventId = `${sequence}-${args.afterEventsRound}-${eventIndex}`;
        if (event.type === 'FATE_RIN_GEM_USED') {
            const { playerId, option, manaGained } = event.payload as { playerId:string; option:string; manaGained?:number };
            appendComponent(`rin-gem-${eventId}`, playerId, event.type, segment(`rinGem${option === 'mana' ? 'Mana' : option === 'gandr' ? 'Gandr' : 'Redraw'}`, { amount: String(manaGained ?? 0) }), 'm_rin', option === 'gandr' ? 'gandr-shot' : 'gems');
        }
        if (event.type === 'FATE_TOKIOMI_ITEM_USED') {
            const {playerId,item} = event.payload as {playerId:string;item:string};
            appendComponent(`tokiomi-item-${eventId}`,playerId,event.type,segment('tokiomiItem'),'m_tokiomi',item);
        }
        if (event.type === 'FATE_TOKIOMI_GRIMOIRE_STEP') {
            const {playerId,ownerId,stage} = event.payload as {playerId:string;ownerId:string;stage:string};
            appendComponent(`tokiomi-grimoire-${eventId}`,stage==='owner-discard'?ownerId:playerId,event.type,segment(stage==='discard'?'tokiomiDiscardTwo':stage==='search'?'tokiomiSearch':'tokiomiDiscardOne'),'m_tokiomi','grimoire');
        }
        if (event.type === 'FATE_BLACK_MUD_RESOLVED') {
            const { playerId, use } = event.payload as import('./domain/types').FateBlackMudResolvedEvent['payload'];
            if (use) appendComponent(`black-mud-${eventId}`, playerId, event.type, segment('blackMudUsed'), 'm_sakura', 'black-mud');
        }
        if (event.type === 'FATE_ZOUKEN_DRAIN_RESOLVED') {
            const { playerId, targetPlayerId, amount } = event.payload as import('./domain/types').FateZoukenDrainResolvedEvent['payload'];
            if (targetPlayerId && amount) appendComponent(`zouken-drain-${eventId}`, playerId, event.type, segment('zoukenDrain', { targetPlayerId, amount: String(amount) }), 'm_zouken', 'five-hundred-years');
        }
        if (event.type === 'FATE_ART_OF_DEATH_RESOLVED') {
            const { playerId, choice, amount, terrain } = event.payload as { playerId: string; choice: 'score' | 'mana'; amount: number; terrain: number };
            append(`art-of-death-${eventId}`, playerId, event.type, segment(choice === 'score' ? 'artOfDeathScore' : 'artOfDeathMana', { amount: String(amount), terrain: String(terrain) }));
        }
        if (event.type === 'ATTACKS_CONFIRMED') {
            const { playerId, cardIds, faceDownIds = [] } = event.payload as import('./domain/types').AttacksConfirmedEvent['payload'];
            const player = (args.state.core as FateDominationCore).players[playerId];
            const segments: ActionLogSegment[] = [segment('attackPlayed')];
            if (faceDownIds.length) segments.push(segment('attackHidden', { count: String(faceDownIds.length) }));
            let visibleCount = 0;
            for (const id of cardIds.filter(id => !faceDownIds.includes(id))) {
                const card = resolveFateAttack(player, id, (args.state.core as FateDominationCore).ruleState?.copies)?.definition;
                if (card) {
                    segments.push(segment(visibleCount++ ? 'attackCardSeparator' : 'attackFaceUp'));
                    segments.push({ type: 'card', cardId: card.id, previewText: card.name, previewRef: fateCardPreview(card.assetPath) });
                }
            }
            entries.push({ id: `attack-${eventId}`, timestamp, actorId: playerId, kind: event.type, segments });
        }
        if (event.type === 'FATE_TIME_CONTROL_PLAYED') {
            const { playerId } = event.payload as import('./domain/types').FateTimeControlPlayedEvent['payload'];
            append(`time-control-${eventId}`, playerId, event.type, segment('timeControlPlayed'));
        }
        if (event.type === 'FATE_ORIGIN_BULLET_HIT') {
            const {playerId,targetPlayerId,manaLost} = event.payload as import('./domain/types').FateOriginBulletHitEvent['payload'];
            appendComponent(`origin-bullet-${eventId}`, playerId, event.type, segment('originBullet', {targetPlayerId, mana:String(manaLost), power:String(manaLost*2)}), 'm_kiritsugu', 'origin-bullet');
        }
        if (event.type === 'FATE_QUADRUPLE_SPEED') {
            const {playerId} = event.payload as import('./domain/types').FateQuadrupleSpeedEvent['payload'];
            appendComponent(`quadruple-speed-${eventId}`, playerId, event.type, segment('quadrupleSpeed'), 'm_kiritsugu', 'origin-bullet');
        }
        if (event.type === 'FATE_MERCURY_PLAYED') {
            const {playerId,cardId} = event.payload as import('./domain/types').FateMercuryPlayedEvent['payload'];
            const card=resolveFateAttack((args.state.core as FateDominationCore).players[playerId],cardId)?.definition;
            const component=card?.id==='Card_Volumen_Slash'?'mercury-cleave':card?.id==='Card_Volumen_Track'?'mercury-track':'mercury-boil';
            const mana=String((event.payload as import('./domain/types').FateMercuryPlayedEvent['payload']).manaSpent);
            appendComponent(`mercury-${eventId}`,playerId,event.type,segment('mercuryPlayed',{mana}),'m_kayneth',component);
        }
    }
    return entries;
}

const legacyAutomaticLogKinds = new Set([
    'FATE_RIN_SEAL_SETTLED', 'FATE_FIREBALL_RESOLVED', 'FATE_MANA_GAINED', 'FATE_ABILITY_USED',
    'FATE_HEAVEN_DRESS_CHECKED', 'MASTER_DEPLOYED', 'PLAYER_MOVED', 'FATE_COLLAPSE_REVEALED',
    'FATE_CARDS_DRAWN', 'FATE_MERCURY_DRAWN', 'FATE_MERCURY_EFFECT', 'FATE_RULE_MODIFIER_ATTACHED',
    'LOCATION_RESOLVED', 'BATTLE_RESOLVED', 'FATE_PLAYER_ELIMINATED', 'FATE_ELIMINATION_PREVENTED',
    'FATE_DEFEAT_DECLARED', 'FATE_DEFEAT_PREVENTED', 'FATE_BATTLE_SCORE_ADJUSTED',
]);

/** Older saved matches can still contain automatic-event rows produced by previous formatters. */
export function projectFateLogEntry(entry: ActionLogEntry, core: FateDominationCore, viewerId: string): ActionLogEntry | null {
    if (legacyAutomaticLogKinds.has(entry.kind) || entry.id.startsWith('burn-removed-')
        || ['tokiomi-score-', 'tokiomi-mana-', 'tokiomi-terrain-'].some(prefix => entry.id.startsWith(prefix))) return null;
    if (entry.kind === 'SELECT_SERVANT') return { ...entry, segments: [segment('selectServant')] };
    if (entry.kind === 'SELECT_ATTACK_CARD') return { ...entry, segments: [segment('legacySelection')] };
    if (entry.kind === 'INSPECT_CARD' && entry.actorId !== viewerId) {
        const publicNames = [core.situation.name, core.miyamaEvent.name];
        const isPublic = entry.segments.some(part => part.type === 'i18n'
            ? part.key === 'log.inspectNamed' && publicNames.some(name => part.params?.name === name)
            : part.type === 'text' && publicNames.some(name => part.text === `查看卡牌：${name}`));
        if ((entry as ActionLogEntry & { fatePrivateInspection?: boolean }).fatePrivateInspection !== false || !isPublic) {
            return { ...entry, segments: [segment('inspect')] };
        }
    }
    return entry;
}
