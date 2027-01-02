import type { QidahenBattleRolls } from '../domain/types';

export function defenseCalculation(stage: QidahenBattleRolls['stages'][number], side: 'attacker' | 'defender', t: import('i18next').TFunction<'game-qidahen'>) {
    const costs = stage.defensesPaid?.[side];
    if (!costs) return null;
    const total = side === 'attacker' ? stage.attackerTotal : stage.defenderTotal;
    if (!total) return null;
    const remainder = total - costs.reduce((sum, cost) => sum + cost, 0);
    if (costs.length) return t('board.battleRoll.spent', {cost: costs.join(' + '), left: remainder});
    const value = stage.blockedBy?.[side];
    return value ? t('board.battleRoll.short', {value}) : null;
}
