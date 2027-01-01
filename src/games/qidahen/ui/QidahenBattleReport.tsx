import { defenseCalculation } from './battleCalculation';
import React from 'react';
import { useTranslation } from 'react-i18next';
import type { QidahenBattleRolls } from '../domain/types';

/** 历史骰果按需阅读，不在战后决策旁重复播放或常显骰盘。 */
export function QidahenBattleReport({ battleRolls, compact = false }: { battleRolls: QidahenBattleRolls; compact?: boolean }) {
    const { t } = useTranslation('game-qidahen');
    const content = (
        <div data-testid="qidahen-post-battle-dice-summary" className={compact ? 'space-y-2 py-0.5' : 'max-h-[42vh] overflow-y-auto py-2'}>
            {battleRolls.stages.map((stage, index) => (
                <section
                    key={`${stage.phase}-${index}`}
                    className={compact ? 'overflow-hidden rounded-[6px] border border-[#6e4633]/85 bg-[#102324]/85' : 'mb-3'}
                >
                    <h4 className={`px-2.5 py-1 text-[12px] font-black tracking-wide ${compact ? 'bg-[#29443f] text-[#ffe5ae]' : 'sticky top-0 z-10 bg-[#29443f] font-bold'}`}>
                        {t(`board.battleRoll.phase.${stage.phase}`)}
                    </h4>
                    <div className={`grid grid-cols-2 gap-3 ${compact ? 'px-2.5 py-1.5 text-[12px]' : ''}`}>
                        {(['attacker', 'defender'] as const).map(side => {
                            const rolls = side === 'attacker' ? stage.attackerRolls : stage.defenderRolls;
                            const total = side === 'attacker' ? stage.attackerTotal : stage.defenderTotal;
                            const damage = side === 'attacker' ? stage.attackerDamage : stage.defenderDamage;
                            if (!compact) {
                                return (
                                    <p key={side}>
                                        {t(`board.battleRoll.${side}`)}：{rolls.map(roll => roll.raw === roll.value ? `${roll.raw}` : `${roll.raw}→${roll.value}`).join(' / ') || '—'}
                                        {' · '}{t('board.battleRoll.total', { total })}{defenseCalculation(stage, side) && ' · ' + defenseCalculation(stage, side)}{' · '}{t('board.battleRoll.inflictedDamage', { damage })}
                                    </p>
                                );
                            }
                            return (
                                <div key={side} className="flex flex-wrap items-center justify-between gap-1.5">
                                    <div className="flex flex-wrap items-center gap-1">
                                        <span className="font-bold text-[#cbb289]">{t(`board.battleRoll.${side}`)}：</span>
                                        {rolls.length > 0 ? rolls.map((roll, rollIdx) => (
                                            <span
                                                key={`${side}-${rollIdx}`}
                                                className={`inline-flex min-w-[22px] items-center justify-center rounded border px-1.5 py-0.5 text-[11px] font-black leading-none ${
                                                    roll.raw !== roll.value
                                                        ? 'border-[#e0b86d]/70 bg-[#523919] text-[#ffe9a8]'
                                                        : 'border-[#7a6042]/80 bg-[#1e150e] text-[#fff3d6]'
                                                }`}
                                            >
                                                {roll.raw === roll.value ? `${roll.raw}` : `${roll.raw}→${roll.value}`}
                                            </span>
                                        )) : <span className="text-[#9e8969]">—</span>}
                                    </div>
                                    <div className="flex items-center gap-1.5 text-[11px] font-bold">
                                        <span className="text-[#e6cf9f]">{t('board.battleRoll.total', { total })}</span>
                                        <span className={`rounded px-1.5 py-0.5 ${damage > 0 ? 'bg-[#7b2319] text-[#ffded6]' : 'bg-[#211811] text-[#b49d79]'}`}>
                                            {t('board.battleRoll.inflictedDamage', { damage })}
                                        </span>
                                    </div>
                                </div>
                            );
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
