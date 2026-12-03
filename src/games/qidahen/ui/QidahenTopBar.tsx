import React from 'react';
import { useTranslation } from 'react-i18next';
import { OptimizedImage } from '../../../components/common/media/OptimizedImage';
import { getQidahenEffectiveVpByFaction, getQidahenPrestigeBonusByFaction } from '../domain';
import type { QidahenCore, QidahenFactionId } from '../domain/types';
import { QIDAHEN_OPTION_B_GEOMETRY } from './hudOptionBLayout';
import { UI_SURFACE } from './qidahenTheme';
import type { CardPreviewRef } from '../../../core/types';

export interface QidahenFactionTone {
    bg: string;
    border: string;
    text: string;
    chip: string;
}

const FACTION_CHIP_HEIGHT = QIDAHEN_OPTION_B_GEOMETRY.topBarChipHeight;
const TOP_BAR_HEIGHT = QIDAHEN_OPTION_B_GEOMETRY.topBarHeight;

const FACTION_CHIP_IDLE_PALETTE: Record<QidahenFactionId, { bg: string; border: string; crestBorder: string }> = {
    ming: { bg: 'rgba(34,20,16,0.9)', border: 'rgba(185,59,42,0.48)', crestBorder: '#dfba7a' },
    mongol: { bg: 'rgba(31,23,16,0.9)', border: 'rgba(163,121,44,0.48)', crestBorder: '#e4c27a' },
    jin: { bg: 'rgba(16,23,33,0.9)', border: 'rgba(74,107,140,0.52)', crestBorder: '#89b4e3' },
};

const PlayerChip: React.FC<{
    faction: QidahenCore['factions'][QidahenFactionId];
    tone: QidahenFactionTone;
    current: boolean;
    currentLabel?: string;
    effectiveVp: number;
    prestigeBonus: number;
    onInspect: () => void;
}> = ({ faction, tone, current, currentLabel, effectiveVp, prestigeBonus, onInspect }) => {
    const { t } = useTranslation('game-qidahen');
    const idlePalette = FACTION_CHIP_IDLE_PALETTE[faction.id];
    const markedCharacters = faction.characters.filter((character) => character.defeatMarkers > 0);
    const characterSummary = markedCharacters.length > 0
        ? markedCharacters.map((character) => t('board.player.characterDefeatMarkers', {
            name: character.name,
            number: character.number,
            count: character.defeatMarkers,
            defaultValue: '{{name}}({{number}})败×{{count}}',
        })).join(' / ')
        : null;

    return (
        <button
            type="button"
            className="relative flex min-w-[162px] max-w-[310px] items-center gap-2.5 overflow-hidden rounded-[6px] border px-3 text-left transition hover:brightness-115"
            data-testid={`qidahen-player-${faction.id}`}
            data-current={current ? 'true' : undefined}
            onClick={onInspect}
            style={{
                minHeight: FACTION_CHIP_HEIGHT,
                paddingBlock: characterSummary ? 3 : 0,
                borderColor: current ? '#dfba7a' : idlePalette.border,
                background: current ? UI_SURFACE.cinnabarStitchActive : idlePalette.bg,
                color: '#f5ebd2',
                boxShadow: current
                    ? '0 0 14px rgba(185,59,42,0.52), inset 0 1px 0 rgba(255,236,196,0.22)'
                    : 'inset 0 1px 0 rgba(255,236,196,0.06)',
            }}
        >
            <OptimizedImage
                src={tone.chip}
                alt={faction.name}
                className="h-[26px] w-[26px] shrink-0 rounded-full border object-cover"
                style={{
                    borderColor: current ? '#f5ebd2' : idlePalette.crestBorder,
                    boxShadow: '0 2px 5px rgba(10,6,3,0.45)',
                }}
                draggable={false}
                placeholder={false}
            />
            <div className="min-w-0 flex-1 overflow-hidden leading-none tracking-[0.01em]">
                <div className="flex items-baseline gap-2 whitespace-nowrap">
                    <span className="text-[14px] font-black tracking-[0.04em]" style={{ color: '#f5ebd2' }}>{faction.name}</span>
                    <span className="text-[12.5px] font-bold tabular-nums" style={{ color: current ? '#fff0cc' : '#c5b188' }}>
                        VP {effectiveVp}
                    </span>
                    <span className="text-[12px] font-semibold tabular-nums" style={{ color: current ? 'rgba(245,235,210,0.88)' : 'rgba(222,202,163,0.72)' }}>
                        {faction.handCount}/{faction.handLimit}
                    </span>
                    {prestigeBonus > 0 ? (
                        <span className="text-[10.5px] font-bold" style={{ color: '#dfba7a' }}>
                            {t('board.player.prestigeBonus', {
                                bonus: prestigeBonus,
                                defaultValue: '汉城+{{bonus}}',
                            })}
                        </span>
                    ) : null}
                </div>
                {characterSummary ? (
                    <div
                        className="mt-0.5 truncate text-[10px] leading-none"
                        data-testid={`qidahen-character-markers-${faction.id}`}
                        style={{ color: current ? 'rgba(245,235,210,0.9)' : 'rgba(234,215,167,0.84)' }}
                    >
                        {characterSummary}
                    </div>
                ) : null}
            </div>
            <div className="flex shrink-0 items-center gap-1">
                {faction.defeatMarkers > 0 ? (
                    <span
                        className="grid h-[18px] min-w-[26px] shrink-0 place-items-center rounded-[3px] border px-1 text-[10px] font-black"
                        style={{
                            borderColor: 'rgba(197,160,96,0.42)',
                            background: 'rgba(20,12,9,0.78)',
                            color: '#dfba7a',
                        }}
                    >
                        {t('board.player.defeatMarkers', {
                            count: faction.defeatMarkers,
                            defaultValue: '败×{{count}}',
                        })}
                    </span>
                ) : null}
                {current ? (
                    <span
                        className="inline-flex h-[18px] shrink-0 items-center justify-center rounded-[3px] border px-1.5 text-[10px] font-bold whitespace-nowrap"
                        style={{
                            background: 'rgba(20,12,9,0.72)',
                            borderColor: 'rgba(223,186,122,0.58)',
                            color: '#dfba7a',
                        }}
                    >
                        {currentLabel ?? t('board.player.current', { defaultValue: '当前回合' })}
                    </span>
                ) : null}
            </div>
        </button>
    );
};

export const QidahenTopBar: React.FC<{
    core: QidahenCore;
    factionTones: Record<QidahenFactionId, QidahenFactionTone>;
    yearOpening?: boolean;
    onInspectFaction: (factionId: QidahenFactionId) => void;
}> = ({ core, factionTones, yearOpening = false, onInspectFaction }) => {
    const { t } = useTranslation('game-qidahen');
    const prestigeBonusByFaction = getQidahenPrestigeBonusByFaction(core);

    return (
        <>
            <div
                aria-hidden="true"
                className="pointer-events-none absolute left-0 right-0 top-0 z-[35] border-b backdrop-blur-md"
                style={{
                    height: TOP_BAR_HEIGHT,
                    top: 'var(--qidahen-mobile-top-inset, 0px)',
                    borderColor: 'rgba(197,160,96,0.32)',
                    background: UI_SURFACE.lacquerPanel,
                    boxShadow: '0 8px 24px rgba(0,0,0,0.55), inset 0 -1px 0 rgba(197,160,96,0.08)',
                }}
            />
            <div
                className="pointer-events-auto absolute left-[16px] right-[380px] top-[10px] z-40 flex items-center gap-3"
                data-testid="qidahen-player-float"
                data-tutorial-id="qidahen-player-float"
                data-ui-anchor="top-right"
                style={{
                    left: 'calc(16px + var(--qidahen-mobile-edge-pull, 0px))',
                    top: 'calc(10px + var(--qidahen-mobile-top-inset, 0px))',
                }}
            >
                <div
                    className="flex shrink-0 items-center gap-2 rounded-[6px] border px-3.5"
                    data-testid="qidahen-imperial-year-badge"
                    style={{
                        height: FACTION_CHIP_HEIGHT,
                        borderColor: 'rgba(197,160,96,0.45)',
                        background: '#1a120e',
                        color: '#f5ebd2',
                        boxShadow: 'inset 0 2px 6px rgba(0,0,0,0.45)',
                    }}
                >
                    <span className="whitespace-nowrap text-[13.5px] font-bold tracking-[0.05em]" style={{ color: '#f5ebd2' }}>
                        {t('board.player.yearRoundBadge', { round: core.roundNumber, defaultValue: '第 {{round}} 年度' })}
                    </span>
                    <span className="text-[12px]" style={{ color: 'rgba(197,160,96,0.5)' }}>·</span>
                    <span className="whitespace-nowrap text-[12.5px] font-semibold tracking-[0.03em]" style={{ color: '#decaa3' }}>
                        {t('board.player.victoryGoalHint', { defaultValue: '威望/霸权计分' })}
                    </span>
                </div>
                <div className="flex min-w-0 flex-1 items-center justify-center gap-3">
                    {(['ming', 'mongol', 'jin'] as QidahenFactionId[]).map((id) => (
                        <PlayerChip
                            key={id}
                            faction={core.factions[id]}
                            tone={factionTones[id]}
                            current={yearOpening ? core.currentFactionOrder[0] === id : core.currentPlayer === core.factions[id].playerId}
                            currentLabel={yearOpening ? t('board.player.yearFirst') : undefined}
                            effectiveVp={getQidahenEffectiveVpByFaction(core, id)}
                            prestigeBonus={prestigeBonusByFaction[id]}
                            onInspect={() => onInspectFaction(id)}
                        />
                    ))}
                </div>
            </div>
        </>
    );
};

const KoreaRailItem: React.FC<{
    label: string;
    count: number;
    tone?: 'ink' | 'red';
    testId: string;
}> = ({ label, count, tone = 'ink', testId }) => (
    <div
        className="flex items-center gap-1.5 whitespace-nowrap"
        data-testid={testId}
        data-qidahen-korea-rail-item
        aria-label={`${label} ${count}`}
    >
        <span className="text-[12.5px] font-semibold" style={{ color: tone === 'red' ? '#e59a8c' : '#c5a060' }}>
            {label}
        </span>
        <span className="text-[13px] font-bold tabular-nums text-white">
            {count}
        </span>
    </div>
);

export const QidahenKoreaZone: React.FC<{
    koreaDeckCount: number;
    koreaDiscardCount: number;
    koreaDiscardPreviewRef?: CardPreviewRef;
    koreaCardBackSrc: string;
    locale?: string;
}> = ({ koreaDeckCount, koreaDiscardCount }) => {
    const { t } = useTranslation('game-qidahen');

    return (
        <div
            className="pointer-events-none absolute right-[158px] top-[10px] z-40 flex items-center gap-2.5 rounded-[6px] border px-3.5"
            data-testid="qidahen-korea-zone"
            data-ui-anchor="right-deck-slot"
            data-qidahen-korea-zone-layout="desktop-rail"
            style={{
                height: FACTION_CHIP_HEIGHT,
                top: 'calc(10px + var(--qidahen-mobile-top-inset, 0px))',
                borderColor: 'rgba(197,160,96,0.35)',
                background: '#1a120e',
                boxShadow: 'inset 0 1px 0 rgba(255,236,196,0.06)',
            }}
        >
            <KoreaRailItem
                label={t('board.korea.drawPile', { defaultValue: '朝鲜牌库' })}
                count={koreaDeckCount}
                testId="qidahen-korea-draw-pile"
            />
            <span aria-hidden="true" className="text-[11px]" style={{ color: 'rgba(122,94,48,0.85)' }}>|</span>
            <KoreaRailItem
                label={t('board.korea.discardPile', { defaultValue: '弃牌' })}
                count={koreaDiscardCount}
                tone="red"
                testId="qidahen-korea-discard-pile"
            />
        </div>
    );
};
