import type { MatchState } from '../../../engine/types';
import type { MinionPlayedEvent, SmashUpCore } from './types';

/** 旧式随从选择完成后，才允许收集本次出牌的其他触发。 */
export interface MinionOnPlayContinuation {
    playedEvt: MinionPlayedEvent;
    preOnPlayTriggerBaseMinionUids: string[];
}

const KEY = 'smashupMinionOnPlayContinuation';

export function readMinionOnPlayContinuation(data: Record<string, unknown> | undefined): MinionOnPlayContinuation | undefined {
    return data?.[KEY] as MinionOnPlayContinuation | undefined;
}

export function markNewMinionOnPlayInteraction(
    state: MatchState<SmashUpCore>, beforeIds: ReadonlySet<string>, continuation: MinionOnPlayContinuation,
): { state: MatchState<SmashUpCore>; marked: boolean } {
    const interaction = state.sys.interaction;
    if (!interaction) return { state, marked: false };
    const all = [interaction.current, ...(interaction.queue ?? [])];
    const target = all.filter(item => item && !beforeIds.has(item.id)).at(-1);
    if (!target) return { state, marked: false };
    const mark = <T extends typeof target>(item: T): T => item?.id === target.id
        ? { ...item, data: { ...(item.data ?? {}), [KEY]: continuation } } as T : item;
    return { state: { ...state, sys: { ...state.sys, interaction: {
        ...interaction, current: interaction.current ? mark(interaction.current) : undefined,
        queue: (interaction.queue ?? []).map(mark),
    } } }, marked: true };
}
