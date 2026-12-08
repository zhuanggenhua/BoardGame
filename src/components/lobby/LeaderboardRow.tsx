import type { ReactNode } from 'react';
import clsx from 'clsx';
import './leaderboard-modern.css';

/** 原生与外部游戏共用排行榜行，分数含义由调用方提供。 */
export function LeaderboardRow({ index, name, subtitle, value, detail }: { index: number; name: string; subtitle?: ReactNode; value: ReactNode; detail: ReactNode }) {
    return <div className="platform-leaderboard-row flex min-w-0 justify-between items-center gap-2 py-2 border-b border-[#e5e0d0]/50 text-sm">
        <div className="flex min-w-0 flex-1 items-center gap-3">
            <span className={clsx('platform-leaderboard-rank w-5 h-5 shrink-0 flex items-center justify-center rounded-full text-[10px] font-bold',
                index === 0 ? 'bg-yellow-400 text-yellow-900' : index === 1 ? 'bg-gray-300 text-gray-800' : index === 2 ? 'bg-orange-300 text-orange-900' : 'bg-[#f3f0e6] text-[#8c7b64]')}>{index + 1}</span>
            <div className="min-w-0"><div className="platform-leaderboard-name truncate font-bold text-[#433422]">{name}</div>
                {subtitle && <div className="platform-leaderboard-subtitle mt-0.5 truncate text-[11px] font-semibold text-[#8c7b64]">{subtitle}</div>}</div>
        </div>
        <div className="platform-leaderboard-detail shrink-0 text-right text-[#8c7b64] text-xs font-mono"><div className="platform-leaderboard-value text-sm font-bold text-[#433422]">{value}</div><div>{detail}</div></div>
    </div>;
}
