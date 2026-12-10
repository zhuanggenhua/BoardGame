import type { ActionLogEntry, ActionLogSegment, Command, GameEvent, MatchState } from '../../engine/types';
import { fateCardPreview } from './data/cardArtwork';
import { FATE_MASTER_REFERENCE_COMPONENTS } from './data/masterReferenceComponents';
import { resolveFateAttack } from './domain/attackSelection';
import { resolveFateAbilitySource } from './domain/abilitySource';
import { resolveFatePrintedCard } from './domain/copyEffects';
import { resolveFatePlayerAbility } from './domain/abilityRegistry';
import { FATE_SMALL_GRAIL_SOURCE } from './domain/rules';
import type { FateBattleScoreAdjustedEvent, FateDefeatDeclaredEvent, FateDefeatPreventedEvent, FateDominationCore, LocationId } from './domain/types';

export const FATE_LOG_COMMANDS = [
    'DEPLOY_MASTER', 'CONFIRM_ATTACK',
    'ADVANCE_PHASE', 'MOVE_PLAYER', 'PASS_ACTION', 'RESOLVE_LOCATION', 'PLAY_SKILL', 'USE_COMMAND_SPELL', 'SYS_INTERACTION_RESPOND',
] as const;

// 确认攻击提交的是尚未写入权威状态的两张牌，因此是独立决策点。
export const FATE_UNDO_COMMANDS = [
    'SELECT_MASTER', 'SELECT_SERVANT', 'DEPLOY_MASTER', 'CONFIRM_ATTACK', 'MOVE_PLAYER', 'PLAY_SKILL', 'USE_COMMAND_SPELL',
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
    const spellLabel = spellEvent?.effect === 'mana' && spellEvent.manaGained !== undefined
        ? segment('commandSpellMana', { amount: String(spellEvent.manaGained) })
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
        if (event.type === 'FATE_BLACK_MUD_RESOLVED') {
            const { playerId, use } = event.payload as import('./domain/types').FateBlackMudResolvedEvent['payload'];
            if (use) appendComponent(`black-mud-${eventId}`, playerId, event.type, segment('blackMudUsed'), 'm_sakura', 'black-mud');
        }
        if (event.type === 'FATE_ZOUKEN_DRAIN_RESOLVED') {
            const { playerId, targetPlayerId, amount } = event.payload as import('./domain/types').FateZoukenDrainResolvedEvent['payload'];
            if (targetPlayerId && amount) appendComponent(`zouken-drain-${eventId}`, playerId, event.type, segment('zoukenDrain', { targetPlayerId, amount: String(amount) }), 'm_zouken', 'five-hundred-years');
        }
        if (event.type === 'FATE_MANA_GAINED' && (event.payload as { sourceId?: string }).sourceId === 'm_zouken_s4') {
            const { playerId, amount } = event.payload as import('./domain/types').FateManaGainedEvent['payload'];
            appendComponent(`zouken-mana-${eventId}`, playerId, event.type, segment('zoukenMana', { amount: String(amount) }), 'm_zouken', 'five-hundred-years');
        }
        if (event.type === 'FATE_ABILITY_USED') {
            const { playerId, skillId, manaSpent } = event.payload as import('./domain/types').FateAbilityUsedEvent['payload'];
            const player = (args.state.core as FateDominationCore).players[playerId];
            if (player?.masterId === 'm_zouken' && skillId.split(':')[0] === 's3' && manaSpent)
                appendComponent(`creator-${eventId}`, playerId, event.type, segment('creatorUsed', { mana: String(manaSpent), amount: String(manaSpent / 2) }), 'm_zouken', 'creator');
        }
        if (event.type === 'FATE_HEAVEN_DRESS_CHECKED') {
            const { playerId, amount } = event.payload as { playerId: string; amount: number };
            if (amount) append(`heaven-dress-${eventId}`, playerId, event.type, segment('heavenDressScore', { amount: String(amount) }));
        }
        if (event.type === 'FATE_ART_OF_DEATH_RESOLVED') {
            const { playerId, choice, amount, terrain } = event.payload as { playerId: string; choice: 'score' | 'mana'; amount: number; terrain: number };
            append(`art-of-death-${eventId}`, playerId, event.type, segment(choice === 'score' ? 'artOfDeathScore' : 'artOfDeathMana', { amount: String(amount), terrain: String(terrain) }));
        }
        if (event.type === 'MASTER_DEPLOYED') {
            const { playerId, manaGain } = event.payload as import('./domain/types').MasterDeployedEvent['payload'];
            if (manaGain) append(`deploy-mana-${eventId}`, playerId, event.type, segment('deploymentMana', { amount: String(manaGain) }));
        }
        if (event.type === 'PLAYER_MOVED') {
            const { playerId, manaSpent } = event.payload as import('./domain/types').PlayerMovedEvent['payload'];
            if (manaSpent) append(`move-mana-${eventId}`, playerId, event.type, segment('movementMana', { amount: String(manaSpent) }));
        }
        if (event.type === 'ATTACKS_CONFIRMED') {
            const { playerId, cardIds, faceDownIds = [], manaSpent, power } = event.payload as import('./domain/types').AttacksConfirmedEvent['payload'];
            const player = (args.state.core as FateDominationCore).players[playerId];
            const segments: ActionLogSegment[] = [segment('attackDetails', { mana: String(manaSpent), power: String(power) })];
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
        if (event.type === 'FATE_COLLAPSE_REVEALED') {
            const { playerId, card } = event.payload as { playerId: string; card?: { id: string; name: string; assetPath: string } };
            if (card) entries.push({ id: `collapse-${eventId}`, timestamp, actorId: playerId, kind: event.type, segments: [segment('collapseRevealed'), { type: 'card', cardId: card.id, previewText: card.name, previewRef: fateCardPreview(card.assetPath) }] });
        }
        if (event.type === 'FATE_CARDS_DRAWN') {
            const { playerId, drawn } = event.payload as import('./domain/types').FateCardsDrawnEvent['payload'];
            if (drawn.length) append(`draw-${eventId}-${playerId}`, playerId, event.type, segment('cardsDrawn', { count: String(drawn.length) }));
        }
        if (event.type === 'FATE_MERCURY_DRAWN') {
            const { playerId } = event.payload as import('./domain/types').FateMercuryDrawnEvent['payload'];
            append(`mercury-draw-${eventId}`, playerId, event.type, segment('cardsDrawn', { count: '1' }));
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
        if (event.type === 'FATE_MERCURY_PLAYED' || event.type === 'FATE_MERCURY_EFFECT') {
            const {playerId,cardId} = event.payload as import('./domain/types').FateMercuryPlayedEvent['payload'];
            const card=resolveFateAttack((args.state.core as FateDominationCore).players[playerId],cardId)?.definition;
            const component=card?.id==='Card_Volumen_Slash'?'mercury-cleave':card?.id==='Card_Volumen_Track'?'mercury-track':'mercury-boil';
            const effect=event.type==='FATE_MERCURY_EFFECT' ? (event.payload as import('./domain/types').FateMercuryEffectEvent['payload']).effect : undefined;
            const mana=event.type==='FATE_MERCURY_PLAYED' ? String((event.payload as import('./domain/types').FateMercuryPlayedEvent['payload']).manaSpent) : '0';
            appendComponent(`mercury-${eventId}`,playerId,event.type,segment(effect==='slash'?'mercurySlash':effect==='boil'?'mercuryBoil':'mercuryPlayed',{mana}),'m_kayneth',component);
        }
        if (event.type === 'FATE_RULE_MODIFIER_ATTACHED') {
            const {modifier} = event.payload as import('./domain/types').FateRuleModifierAttachedEvent['payload'];
            const playerId=modifier.source.controllerId;
            const card=resolveFateAttack((args.state.core as FateDominationCore).players[playerId],modifier.source.sourceId)?.definition;
            if(card?.id==='Card_Volumen_Track') appendComponent(`mercury-track-${eventId}`,playerId,event.type,segment('mercuryTrack'),'m_kayneth','mercury-track');
        }
        if (event.type === 'LOCATION_RESOLVED') {
            const { locationId, results, snapshot } = event.payload as import('./domain/types').LocationResolvedEvent['payload'];
            const winners = results.filter(result => result.status === 'representative-win').length;
            for (const result of results) {
                const outcome = result.status === 'recon' ? 'recon' : result.status === 'representative-win' ? (winners > 1 ? 'tie' : 'win') : 'loss';
                append(`location-${eventId}-${result.playerId}`, result.playerId, event.type,
                    segment(result.status === 'recon' ? 'reconDetails' : result.status === 'deferred' ? 'lossDetails' : 'locationDetails', { location: `log.locations.${locationId}`, outcome: `log.outcomes.${outcome}`, power: String(result.power), event: String(result.eventVictoryPoints), competition: String(result.competitionVictoryPoints), winners: String(Math.max(1, winners)), bonus: String((result.commandSpellVictoryPoints ?? 0) + (result.nemesisVictoryPoints ?? 0)), total: String(result.totalVictoryPoints) }, ['location', 'outcome']));
                if (result.nemesisVictoryPoints) append(`nemesis-win-${eventId}-${result.playerId}`, result.playerId, event.type, segment('nemesisWin'));
            }
            for (const participant of snapshot?.participants ?? []) {
                if (participant.powerBreakdown) {
                    const detail = participant.powerBreakdown;
                    const segments: ActionLogSegment[] = [segment('powerDetails', { total: String(detail.total) })];
                    for (const key of ['cards', 'terrain', 'environment', 'modifier'] as const) {
                        if (detail[key] !== 0) segments.push(segment('powerComponent', { kind: `log.powerComponents.${key}`, amount: String(detail[key]) }, ['kind']));
                    }
                    entries.push({ id: `power-${eventId}-${participant.playerId}`, timestamp, actorId: participant.playerId, kind: event.type, segments });
                }
                if (participant.defeated) append(`defeated-${eventId}-${participant.playerId}`, participant.playerId, event.type,
                    segment('locationDefeated', { location: `log.locations.${locationId}` }, ['location']));
            }
        }
        if (event.type === 'BATTLE_RESOLVED') {
            const { scoreChanges, gameResult, sakuraActivations } = event.payload as import('./domain/types').BattleResolvedEvent['payload'];
            for (const [playerId, score] of Object.entries(scoreChanges ?? {})) {
                append(`round-score-${eventId}-${playerId}`, playerId, event.type, segment('roundScore', { previous: String(score.previousTotal), location: String(score.locationDelta), adjustment: String(score.adjustmentDelta), total: String(score.total) }));
                if (score.roundPenalty) appendComponent(`zouken-penalty-${eventId}-${playerId}`, playerId, event.type, segment('zoukenPenalty', { amount: String(score.roundPenalty) }), 'm_zouken', 'five-hundred-years');
            }
            if (gameResult?.winner) append(`winner-${eventId}`, String(gameResult.winner), event.type, segment('gameWinner'));
            for (const activation of sakuraActivations ?? []) {
                if (activation.blackMud) appendComponent(`black-mud-active-${eventId}-${activation.playerId}`, activation.playerId, event.type, segment('blackMudActivated'), 'm_sakura', 'black-mud');
                if (activation.corruptedGrail) appendComponent(`grail-active-${eventId}-${activation.playerId}`, activation.playerId, event.type, segment('corruptedGrailActivated'), 'm_sakura', 'corrupted-grail');
            }
        }
        if (event.type === 'FATE_MANA_GAINED' && (event.payload as { sourceId?: string }).sourceId === FATE_SMALL_GRAIL_SOURCE) {
            const { playerId } = event.payload as { playerId: string };
            append(`fate-small-grail-${playerId}-${sequence}`, playerId, event.type, segment('smallGrailMana'));
        }
        if (event.type === 'FATE_PLAYER_ELIMINATED' || event.type === 'FATE_ELIMINATION_PREVENTED') {
            const { playerId, manaLost } = event.payload as { playerId: string; manaLost?: number };
            append(`elimination-${eventId}-${playerId}`, playerId, event.type,
                event.type === 'FATE_ELIMINATION_PREVENTED' && manaLost !== undefined
                    ? segment('eliminationPreventedMana', { amount: String(manaLost) })
                    : segment(event.type === 'FATE_PLAYER_ELIMINATED' ? 'eliminated' : 'eliminationPrevented'));
            if (event.type === 'FATE_PLAYER_ELIMINATED') {
                for (const player of Object.values((args.state.core as FateDominationCore).players)) {
                    if (player.masterId === 'm_kariya' && player.nemesisPlayerId === playerId && player.collapseActive)
                        append(`collapse-activated-${eventId}-${player.id}`, player.id, event.type, segment('collapseActivated'));
                }
            }
        }
        if (event.type === 'FATE_DEFEAT_DECLARED') {
            const { playerId, markerId } = (event as FateDefeatDeclaredEvent).payload;
            append(`fate-defeat-${markerId}-${sequence}`, playerId, event.type, segment('battleDefeat'));
        }
        if (event.type === 'FATE_DEFEAT_PREVENTED') {
            const { playerId, sourceId } = (event as FateDefeatPreventedEvent).payload;
            append(`fate-defeat-prevented-${sourceId}-${playerId}-${sequence}`, playerId, event.type, segment('battleDefeatPrevented'));
        }
        if (event.type === 'FATE_BATTLE_SCORE_ADJUSTED') {
            const { sourceId, changes } = (event as FateBattleScoreAdjustedEvent).payload;
            const core = args.state.core as FateDominationCore;
            const owner = Object.values(core.players).find(player => player.skills.some(skill => skill.id === sourceId));
            const source = owner && resolveFateAttack(owner, sourceId, core.ruleState?.copies)?.definition;
            for (const { playerId, amount } of changes) {
                const segments: ActionLogSegment[] = [segment(amount > 0 ? 'battleScoreGain' : 'battleScoreLoss', { amount: String(Math.abs(amount)) })];
                if (source) segments.push(segment('scoreSource'), { type: 'card', cardId: source.id, previewText: source.name, previewRef: fateCardPreview(source.assetPath) });
                entries.push({ id: `fate-score-${eventId}-${playerId}`, timestamp, actorId: playerId, kind: event.type, segments });
            }
        }
    }
    return entries;
}

export function projectFateLogEntry(entry: ActionLogEntry, core: FateDominationCore, viewerId: string): ActionLogEntry {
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
