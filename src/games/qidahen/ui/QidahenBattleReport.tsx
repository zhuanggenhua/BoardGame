import { defenseCalculation } from './battleCalculation';
import React from 'react';
import { useTranslation } from 'react-i18next';
import type { QidahenBattleRolls } from '../domain/types';

type Stages = QidahenBattleRolls['stages'];

/** 演出只传已停稳阶段，战后传完整记录。 */
export function BattleResultsTable({ stages }: { stages: Stages }) {
    const { t } = useTranslation('game-qidahen');
    return (
        <table className="qh-results-table" aria-label={t('board.battleRoll.report')}>
            <thead><tr>
                <th scope="col">{t('board.battleRoll.stage')}</th>
                <th scope="col">{t('board.battleRoll.attacker')}</th>
                <th scope="col">{t('board.battleRoll.defender')}</th>
            </tr></thead>
            <tbody>{stages.filter(s => s.attackerRolls.length || s.defenderRolls.length).map((stage, index) => (
                <tr key={index}>
                    <th scope="row">{t(`board.battleRoll.phase.${stage.phase}`)}</th>
                    {(['attacker', 'defender'] as const).map(side => {
                        const attack = side === 'attacker';
                        const dice = attack ? stage.attackerRolls : stage.defenderRolls;
                        if (!dice.length) return <td key={side}>—</td>;
                        const total = attack ? stage.attackerTotal : stage.defenderTotal;
                        const damage = attack ? stage.attackerDamage : stage.defenderDamage;
                        return <td key={side}>
                            <div>{dice.map((die, i) => (
                                <React.Fragment key={i}>
                                    {i > 0 && ' + '}
                                    <span>D{die.dieSides}·{die.raw}{die.raw !== die.value && '→' + die.value}</span>
                                </React.Fragment>
                            ))}{dice.length > 1 && <b> = {total}</b>}</div>
                            <div>{defenseCalculation(stage, side, t)}</div>
                            <b>{t('board.battleRoll.inflictedDamage', { damage })}</b>
                        </td>;
                    })}
                </tr>
            ))}</tbody>
        </table>
    );
}

/** 历史骰果按需阅读，不在战后决策旁重复播放或常显骰盘。 */
export function QidahenBattleReport({ battleRolls, compact = false }: { battleRolls: QidahenBattleRolls; compact?: boolean }) {
    const { t } = useTranslation('game-qidahen');
    const content = (
        <div data-testid="qidahen-post-battle-dice-summary" className={compact ? 'space-y-2 py-0.5' : 'max-h-[42vh] overflow-y-auto py-2'}>
            <BattleResultsTable stages={battleRolls.stages} />
        </div>
    );
    if (compact) return <div data-testid="qidahen-battle-report" data-report-mode="expanded" className="text-[14px] leading-5" style={{ color: '#f6d5a8' }}>{content}</div>;
    return (
        <details data-testid="qidahen-battle-report" className="mt-3 text-[14px] leading-5" style={{ color: '#f6d5a8' }}>
            <summary className="w-fit cursor-pointer py-2 underline underline-offset-4">{t('board.battleRoll.report')}</summary>
            {content}
        </details>
    );
}
