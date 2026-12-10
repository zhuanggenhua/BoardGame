import { capFateMana } from './rules';
import type { PlayerState } from './types';

/** 无限魔力只作为规则状态表示，避免 Infinity 进入存档或网络消息。 */
export const hasInfiniteFateMana = (player: PlayerState): boolean =>
    player.masterId === 'm_sakura' && player.corruptedGrailActive === true;

export const canPayFateMana = (player: PlayerState, amount: number): boolean =>
    Number.isFinite(amount) && amount >= 0 && (hasInfiniteFateMana(player) || player.mana >= amount);

/** 增量按实际到账计数；消费不抵消本回合曾获得的魔力。 */
export function changeFateMana(player: PlayerState, delta: number): Pick<PlayerState, 'mana' | 'manaGainedThisRound'> {
    if (hasInfiniteFateMana(player)) return { mana: player.mana };
    const mana = Math.max(0, capFateMana(player.masterId, player.mana + delta));
    return { mana, ...(player.masterId === 'm_zouken' ? { manaGainedThisRound: (player.manaGainedThisRound ?? 0) + Math.max(0, mana - player.mana) } : {}) };
}
