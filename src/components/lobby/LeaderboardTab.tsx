import { useState } from 'react';
import { LEADERBOARD_TIERS } from '../../shared/leaderboardTiers';
import { X } from 'lucide-react';
import { ModalBase } from '../common/overlays/ModalBase';
import { PlatformDialogShell, PlatformIconButton } from '../common/ui';
import { useTranslation } from 'react-i18next';
import type { LeaderboardEntry } from './leaderboardTypes';
import { LeaderboardRow } from './LeaderboardRow';

interface LeaderboardTabProps {
    leaderboardData: {
        leaderboard: LeaderboardEntry[];
    } | null;
    error?: boolean;
    modern?: boolean;
}

export const LeaderboardTab = ({ leaderboardData, error, modern = false }: LeaderboardTabProps) => {
    const { t } = useTranslation('lobby');
    const [infoOpen, setInfoOpen] = useState<'points' | 'tiers' | null>(null);

    return (
        <div className="flex-1 overflow-y-auto custom-scrollbar pr-2">
            <section className={modern ? "platform-leaderboard" : undefined}>
                {!modern && <h4 className="mb-3 text-xs font-bold uppercase tracking-widest text-[#8c7b64]">
                    {t('leaderboard.title')}
                </h4>}
                {error ? (
                    <div className={`platform-leaderboard-state rounded-[6px] border border-dashed px-4 py-8 text-center ${modern ? "border-[#d8d8d0] bg-[#f4f4f0]" : "border-[#e5e0d0] bg-[#f8f4eb]/70"}`}>
                        <p className="text-sm italic text-[#8c7b64]">{t('leaderboard.error')}</p>
                    </div>
                ) : !leaderboardData ? (
                    <div className={`platform-leaderboard-state flex h-40 flex-col items-center justify-center gap-3 rounded-[6px] border border-dashed ${modern ? "border-[#d8d8d0] bg-[#f4f4f0]" : "border-[#e5e0d0] bg-[#f8f4eb]/70"}`}>
                        <div className={`h-8 w-8 animate-spin rounded-full border-2 ${modern ? "border-[#0b0c0e]/20 border-t-[#0b0c0e]" : "border-parchment-brown/20 border-t-parchment-brown"}`} />
                        <p className="text-xs italic tracking-wider text-[#8c7b64]">{t('leaderboard.loading')}</p>
                    </div>
                ) : leaderboardData.leaderboard.length === 0 ? (
                    <div className={`platform-leaderboard-state rounded-[6px] border border-dashed px-4 py-8 text-center ${modern ? "border-[#d8d8d0] bg-[#f4f4f0]" : "border-[#e5e0d0] bg-[#f8f4eb]/70"}`}>
                        <p className="text-sm italic text-[#433422]/60">{t('leaderboard.empty')}</p>
                    </div>
                ) : (
                    <div className="space-y-1">
                        {leaderboardData.leaderboard.map((player, idx) => (
                            <LeaderboardRow key={idx} index={idx} name={player.name}
                                subtitle={<>{modern ? <button type="button" className="platform-ui-chip" onClick={() => setInfoOpen('tiers')}>{t(`leaderboard.tiers.${player.tier}`, { defaultValue: player.tier })}</button> : t(`leaderboard.tiers.${player.tier}`, { defaultValue: player.tier })}{player.provisional ? ` · ${t('leaderboard.provisional')}` : ''}</>}
                                value={modern ? <button type="button" className="platform-ui-chip" onClick={() => setInfoOpen('points')}>{t('leaderboard.points', { rating: player.rating })}</button> : t('leaderboard.rating', { rating: player.rating })}
                                detail={t('leaderboard.record', { wins: player.wins, losses: player.losses, draws: player.draws, matches: player.matches, winRate: Math.round(player.winRate * 100) })} />
                        ))}
                    </div>
                )}
            </section>
            {modern && infoOpen && <ModalBase visualStyle="home-v2" onClose={() => setInfoOpen(null)}>
                <PlatformDialogShell role="dialog" aria-modal="true" aria-label={t(infoOpen === 'tiers' ? 'leaderboard.tiersTitle' : 'leaderboard.pointsTitle')} data-platform-dialog="ranking-info" className="pointer-events-auto w-[min(90vw,420px)] border-[3px] border-black bg-white p-5 text-black shadow-[6px_6px_0_#d5ff00]">
                    <div className="flex items-center justify-between gap-4"><h2 className="text-lg font-bold">{t(infoOpen === 'tiers' ? 'leaderboard.tiersTitle' : 'leaderboard.pointsTitle')}</h2><PlatformIconButton autoFocus aria-label={t('common:close')} onClick={() => setInfoOpen(null)}><X size={20} /></PlatformIconButton></div>
                    {infoOpen === 'points' ? <p className="mt-4 text-sm leading-6">{t('leaderboard.pointsHelp')}</p> : <ul className="mt-4 space-y-2 text-sm">{LEADERBOARD_TIERS.map((tier, index) => <li key={tier.id} className="flex justify-between gap-4"><span>{t(`leaderboard.tiers.${tier.id}`)}</span><span>{index === 0 ? t('leaderboard.tierAtLeast', { min: tier.min }) : index === LEADERBOARD_TIERS.length - 1 ? t('leaderboard.tierAtMost', { max: LEADERBOARD_TIERS[index - 1].min - 1 }) : t('leaderboard.tierRange', { min: tier.min, max: LEADERBOARD_TIERS[index - 1].min - 1 })}</span></li>)}</ul>}
                </PlatformDialogShell>
            </ModalBase>}
        </div>
    );
};
