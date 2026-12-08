import type { ActionLogEntry, Command, GameEvent } from '../../engine/types';
import { UNMATCHED_COMMANDS } from './domain';

export const ACTION_ALLOWLIST = UNMATCHED_COMMANDS;
export const UNDO_ALLOWLIST = ['UNMATCHED_SELECT_HERO', 'UNMATCHED_UPDATE_CONFIG', 'UNMATCHED_SUBMIT_CHOICE'] as const;
export function formatUnmatchedActionEntry({ command, afterEventsRound, events }: { command: Command; afterEventsRound: number; events: GameEvent[] }): ActionLogEntry | null {
    if (afterEventsRound !== 0) return null;
    if (command.type === 'UNMATCHED_SUBMIT_CHOICE') {
        const summary = (events.find(event => event.type === 'UNMATCHED_CHOICE_APPLIED')?.payload as { actionSummary?: string } | undefined)?.actionSummary;
        if (summary === 'TutorialMessage' || summary === 'ConfirmEndTurn') return null;
    }
    const keys: Record<string, string> = { UNMATCHED_SELECT_HERO: 'heroSelected', UNMATCHED_UPDATE_CONFIG: 'configUpdated', UNMATCHED_START_MATCH: 'matchStarted', UNMATCHED_SUBMIT_CHOICE: 'choiceApplied', UNMATCHED_RESIGN: 'resigned' };
    const key = keys[command.type];
    if (!key) return null;
    return { id: `${command.type}-${command.playerId}-${command.timestamp ?? 0}`, timestamp: command.timestamp ?? 0,
        actorId: command.playerId, kind: command.type, segments: [{ type: 'i18n', ns: 'game-unmatched', key: `actionLog.${key}` }] };
}
