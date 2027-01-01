import type { QidahenBattleRolls } from '../domain/types';

export function defenseCalculation(stage: QidahenBattleRolls['stages'][number], side: 'attacker' | 'defender') {
    const costs = stage.defensesPaid?.[side];
    if (!costs) return null;
    const total = side === 'attacker' ? stage.attackerTotal : stage.defenderTotal;
    if (!total) return null;
    const remainder = total - costs.reduce((sum, cost) => sum + cost, 0);
    return costs.length ? '扣防御 ' + costs.join(' + ') + '，余 ' + remainder + ' 点' : total + ' 点未造成损伤';
}
