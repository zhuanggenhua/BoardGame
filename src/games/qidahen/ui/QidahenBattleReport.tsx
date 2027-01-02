import { defenseCalculation } from './battleCalculation';
import React from 'react';
import { useTranslation } from 'react-i18next';
import type { QidahenBattleRolls } from '../domain/types';

/** 历史骰果按需阅读，不在战后决策旁重复播放或常显骰盘。 */
export function QidahenBattleReport({ battleRolls, compact = false }: { battleRolls: QidahenBattleRolls; compact?: boolean }) {
    const { t } = useTranslation('game-qidahen');
    const content = (
        <div data-testid="qidahen-post-battle-dice-summary" className={compact ? 'space-y-2 py-0.5' : 'max-h-[42vh] overflow-y-auto py-2'}>
            {battleRolls.stages.filter(s => s.attackerRolls.length || s.defenderRolls.length).map((stage, index) => (
                <section
                    key={`${stage.phase}-${index}`}
                    className={compact ? 'overflow-hidden rounded-[6px] border border-[#6e4633]/85 bg-[#102324]/85' : 'mb-3'}
                >
                    <h4 className={`px-2.5 py-1 text-[16px] font-black tracking-wide ${compact ? 'bg-[#29443f] text-[#ffe5ae]' : 'sticky top-0 z-10 bg-[#29443f] font-bold'}`}>
                        {t(`board.battleRoll.phase.${stage.phase}`)}
                    </h4>
                    <div className={`grid grid-cols-2 gap-3 ${compact ? 'px-2.5 py-1.5 text-[12px]' : ''}`}>
                        {(['attacker', 'defender'] as const).map(side => {
                            const rolls = side === 'attacker' ? stage.attackerRolls : stage.defenderRolls;
                            const total = side === 'attacker' ? stage.attackerTotal : stage.defenderTotal;
                            const damage = side === 'attacker' ? stage.attackerDamage : stage.defenderDamage;
                            if (!rolls.length) return null;
                            const threshold = stage.blockedBy?.[side];
                            return <div key={side} className="col-span-2 text-[15px] leading-6">
                                <strong style={{ marginInlineEnd: "1em" }}>{t(`board.battleRoll.${side}`)}</strong>
                                {rolls.map(roll => 'D' + roll.dieSides + '·' + roll.raw +
                                    (roll.raw === roll.value ? '' : '→' + roll.value)).join(' + ')}
                                {rolls.length > 1 && ' = ' + total}
                                <div className="text-[#ead09d]">
                                    {threshold && !stage.defensesPaid?.[side]?.length
                                        ? t('board.battleRoll.short', {value:threshold})
                                        : defenseCalculation(stage,side)}
                                    {' · '}{t('board.battleRoll.inflictedDamage', { damage })}
                                </div>
                            </div>;
                        })}
                    </div>
                </section>
            ))}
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
