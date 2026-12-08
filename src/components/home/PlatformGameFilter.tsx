import { PlatformButton, PlatformChip } from '../common/ui';
import { SlidersHorizontal } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { GAME_MODES, type GameMode } from '../../shared/gameCategories';

type PlayerCount = number | null;

interface PlatformGameFilterTriggerProps {
    open: boolean;
    mode: GameMode | '';
    count: PlayerCount;
    onToggle: () => void;
}

export function PlatformGameFilterTrigger({ open, mode, count, onToggle }: PlatformGameFilterTriggerProps) {
    const { t } = useTranslation('lobby');
    const activeCount = (mode ? 1 : 0) + (count ? 1 : 0);
    return (
        <PlatformButton
            type="button"
            className="platform-filter-trigger"
            aria-label={t('platform.gameFilter.open')}
            aria-expanded={open}
            data-active={activeCount > 0 || open}
            onClick={onToggle}
        >
            <SlidersHorizontal size={16} aria-hidden="true" />
            <span>
                {activeCount > 0
                    ? t('platform.gameFilter.activeOpen', { count: activeCount, defaultValue: `高级筛选 · ${activeCount}` })
                    : t('platform.gameFilter.open', { defaultValue: '高级筛选' })}
            </span>
        </PlatformButton>
    );
}

interface PlatformGameFilterPanelProps {
    mode: GameMode | '';
    count: PlayerCount;
    matchedCount: number;
    onModeChange: (mode: GameMode | '') => void;
    onCountChange: (count: PlayerCount) => void;
    onClear: () => void;
    onClose: () => void;
}

export function PlatformGameFilterPanel({
    mode,
    count,
    matchedCount,
    onModeChange,
    onCountChange,
    onClear,
    onClose,
}: PlatformGameFilterPanelProps) {
    const { t } = useTranslation('lobby');

    return (
        <section
            className="platform-inline-filter"
            data-testid="platform-inline-filter-panel"
            aria-label={t('platform.gameFilter.dialogLabel')}
        >
            <div className="platform-inline-filter-rows">
                <div className="platform-inline-filter-group">
                    <span className="platform-inline-filter-label">{t('platform.gameFilter.mode')}</span>
                    <div className="platform-filter-modes" role="group" aria-label={t('platform.gameFilter.mode')}>
                        <PlatformChip
                            type="button"
                            aria-pressed={mode === ''}
                            onClick={() => onModeChange('')}
                        >
                            {t('platform.gameFilter.unlimited', { defaultValue: '不限' })}
                        </PlatformChip>
                        {GAME_MODES.map(([id, label]) => (
                            <PlatformChip
                                key={id}
                                type="button"
                                aria-pressed={mode === id}
                                onClick={() => onModeChange(mode === id ? '' : id)}
                            >
                                {t(`platform.gameModes.${id}`, { defaultValue: label })}
                            </PlatformChip>
                        ))}
                    </div>
                </div>

                <div className="platform-inline-filter-group">
                    <span className="platform-inline-filter-label">{t('platform.gameFilter.players')}</span>
                    <div className="platform-filter-counts" role="group" aria-label={t('platform.gameFilter.playersAria')}>
                        <PlatformChip
                            type="button"
                            className="is-unlimited"
                            aria-pressed={count === null}
                            onClick={() => onCountChange(null)}
                        >
                            {t('platform.gameFilter.unlimited', { defaultValue: '不限' })}
                        </PlatformChip>
                        {Array.from({ length: 12 }, (_, i) => i + 1).map(n => (
                            <PlatformChip
                                key={n}
                                type="button"
                                aria-label={t(n === 1 ? 'platform.gameFilter.playerCountOne' : 'platform.gameFilter.playerCountMany', { count: n })}
                                aria-pressed={count === n}
                                onClick={() => onCountChange(count === n ? null : n)}
                            >
                                {n}
                            </PlatformChip>
                        ))}
                    </div>
                </div>
            </div>

            <div className="platform-inline-filter-actions">
                <span className="platform-inline-filter-count">
                    {t('platform.gameFilter.matchCount', { count: matchedCount, defaultValue: `匹配 ${matchedCount} 款` })}
                </span>
                <PlatformButton type="button" className="is-clear" onClick={onClear}>
                    {t('platform.gameFilter.clear')}
                </PlatformButton>
                <PlatformButton type="button" className="is-collapse" onClick={onClose}>
                    {t('platform.gameFilter.collapse', { defaultValue: '收起' })}
                </PlatformButton>
            </div>
        </section>
    );
}
