import React from 'react';
import { useTranslation } from 'react-i18next';
import { HudPortal, UI_Z_INDEX } from '../../../core';
import { OptimizedImage } from '../../../components/common/media/OptimizedImage';
import type { QidahenMapToken, QidahenPiece, QidahenPostBattleSelection, QidahenTroopKind } from '../domain/types';
import { QIDAHEN_FACTION_MARKER_ASSET } from './factionSelectionCopy';
import { QidahenArmyBlock } from './QidahenArmyBlock';
import { QidahenBattleReport } from './QidahenBattleReport';
import { UI_STYLE, UI_SURFACE } from './qidahenTheme';

type Props = {
    selection: QidahenPostBattleSelection;
    attackerName: string;
    onResolve: (choiceId: string) => void;
    isAllowed?: (choiceId: string) => boolean;
};

type GroupedPostBattleUnit = {
    key: string;
    troopKind: QidahenTroopKind;
    level: number;
    count: number;
    imageSrc?: string;
    rotation?: number;
};

const TROOP_KIND_LABEL: Record<QidahenTroopKind, string> = {
    infantry: '步兵',
    cavalry: '骑兵',
    artillery: '炮兵',
};

function groupBattlePieces(pieces: readonly QidahenPiece[], tokens: readonly QidahenMapToken[] | undefined): GroupedPostBattleUnit[] {
    const groups = new Map<string, GroupedPostBattleUnit>();
    for (const piece of pieces) {
        const token = tokens?.find(item => item.pieceId === piece.id);
        const key = `${piece.troopKind}:${piece.level}:${token?.imageSrc ?? ''}:${token?.rotationDeg ?? 0}`;
        const existing = groups.get(key);
        if (existing) {
            existing.count += 1;
        } else {
            groups.set(key, {
                key,
                troopKind: piece.troopKind,
                level: piece.level,
                count: 1,
                imageSrc: token?.imageSrc,
                rotation: token?.rotationDeg,
            });
        }
    }
    const order: Record<QidahenTroopKind, number> = { artillery: 0, cavalry: 1, infantry: 2 };
    return [...groups.values()].sort((a, b) => order[a.troopKind] - order[b.troopKind] || b.level - a.level);
}

export function QidahenPostBattleReportPanel({ selection, attackerName, onResolve, isAllowed }: Props) {
    const { t } = useTranslation('game-qidahen');
    const [mode, setMode] = React.useState<QidahenPostBattleSelection['choices'][number]['mode'] | null>(null);
    const [choiceId, setChoiceId] = React.useState<string | null>(null);
    React.useEffect(() => { setMode(null); setChoiceId(null); }, [selection]);
    const report = selection.battleReport;
    const rolls = selection.battleRolls ?? report?.rolls;
    const choice = selection.choices.find(item => item.id === choiceId);
    const descriptions = {
        occupy: t('board.actions.postBattle.occupyConsequence', { defaultValue: '取得控制权并留驻幸存部队，可按规则劫掠人口。' }),
        besiege: t('board.actions.postBattle.besiegeConsequence', { defaultValue: '部队留在城外围城，行动受到围城规则限制。' }),
        withdraw: t('board.actions.postBattle.withdrawConsequence', { defaultValue: '退回友方地区，目标控制权不变。' }),
    };
    const availableModes = (['occupy', 'besiege', 'withdraw'] as const)
        .filter(item => selection.choices.some(choiceItem => choiceItem.mode === item));
    const modeGridCols = availableModes.length <= 1 ? 'grid-cols-1' : availableModes.length === 2 ? 'grid-cols-2' : 'grid-cols-3';
    const defenderFaction = report?.defenderFactionId;
    const defenderName = report?.defenderLabel ?? selection.originalControlLabel;

    return (
        <HudPortal>
            <section
                data-testid="qidahen-post-battle-selection"
                data-tutorial-id="qidahen-post-battle-selection"
                className="pointer-events-auto fixed left-1/2 top-[46%] max-h-[84vh] w-[620px] max-w-[92vw] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[10px] border p-4 text-[#fff3d6]"
                style={{
                    zIndex: UI_Z_INDEX.overlay,
                    borderColor: UI_STYLE.goldRim,
                    background: UI_SURFACE.ebonyDrawer,
                    boxShadow: '0 18px 42px rgba(0,0,0,0.82), inset 0 1px 0 rgba(255,236,196,0.16)',
                }}
            >
                <header className="border-b pb-3" style={{ borderColor: UI_STYLE.goldRimSoft }}>
                    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
                        <div className="flex items-center gap-2">
                            <OptimizedImage
                                src={QIDAHEN_FACTION_MARKER_ASSET[selection.attackerFactionId]}
                                alt=""
                                className="size-7 shrink-0 object-contain [clip-path:circle(48%)]"
                                placeholder={false}
                            />
                            <div className="min-w-0">
                                <div className="truncate text-[14px] font-black text-[#fff3d6]">{attackerName}</div>
                                <div className="text-[11px] font-bold text-[#d8b878]">{t('board.battleRoll.attacker')}</div>
                            </div>
                        </div>
                        <div className="text-center" data-testid="qidahen-post-battle-result-header" data-tutorial-id="qidahen-post-battle-result-header">
                            <div className="inline-flex items-center rounded border border-[#c5a060]/60 bg-[#3a1611] px-2.5 py-0.5 text-[12px] font-black tracking-[0.06em] text-[#ffe29e]">
                                {selection.targetKind === 'siege-attacker'
                                    ? t('board.actions.postBattle.reliefSuccess', { defaultValue: '解围成功' })
                                    : t('board.actions.postBattle.attackerBreakthrough', { defaultValue: '攻方突破' })}
                            </div>
                            <div className="mt-1 text-[16px] font-black tracking-wide text-[#fff7e2]">
                                {selection.battleMode === 'city'
                                    ? t('board.actions.postBattle.cityBattle', { defaultValue: '城战' })
                                    : t('board.actions.postBattle.fieldBattle', { defaultValue: '野战' })} · {selection.sourceRegionName} → {selection.targetRegionName}
                            </div>
                        </div>
                        <div className="flex items-center justify-end gap-2 text-right">
                            <div className="min-w-0">
                                <div className="truncate text-[14px] font-black text-[#fff3d6]">{defenderName}</div>
                                <div className="text-[11px] font-bold text-[#d8b878]">{t('board.battleRoll.defender')}</div>
                            </div>
                            {defenderFaction && defenderFaction !== 'neutral' ? (
                                <OptimizedImage
                                    src={QIDAHEN_FACTION_MARKER_ASSET[defenderFaction]}
                                    alt=""
                                    className="size-7 shrink-0 object-contain [clip-path:circle(48%)]"
                                    placeholder={false}
                                />
                            ) : (
                                <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-full border border-[#8f744c] bg-[#2a1f15] text-[12px] font-black text-[#e6cf9f]">{t('releaseUi.defenderMark')}</span>
                            )}
                        </div>
                    </div>
                    <p data-testid="qidahen-post-battle-result-summary" className="mt-2 text-center text-[13px] font-semibold text-[#e6cf9f]">
                        {selection.summary}
                    </p>
                </header>

                <div className="grid grid-cols-2 gap-3 py-3 text-sm">
                    {(['attacker', 'defender'] as const).map(side => {
                        const faction = side === 'attacker' ? report?.attackerFactionId : report?.defenderFactionId;
                        const units = report?.battlefield?.pieces.filter(piece => piece.faction === faction && (side !== 'attacker' || report.selectedPieceIds.includes(piece.id))) ?? [];
                        const grouped = groupBattlePieces(units, report?.battlefield?.mapTokens);
                        const morale = side === 'attacker' ? rolls?.attackerMorale : rolls?.defenderMorale;
                        const metrics = side === 'attacker'
                            ? [
                                { label: '出兵', value: String(selection.committedTroops), tone: 'text-[#fff3d6]' },
                                { label: '损失', value: String(selection.attackerLosses), tone: selection.attackerLosses > 0 ? 'text-[#ff9c8a]' : 'text-[#d9cbb3]' },
                                { label: '幸存', value: String(selection.survivingTroops), tone: 'text-[#9ee6a7]' },
                            ]
                            : [
                                { label: '参战', value: units.length > 0 ? String(units.length) : '—', tone: 'text-[#fff3d6]' },
                                { label: '损失', value: morale ? String(morale.destroyedTroops) : '—', tone: (morale?.destroyedTroops ?? 0) > 0 ? 'text-[#ff9c8a]' : 'text-[#d9cbb3]' },
                                { label: '幸存步骑', value: morale ? String(morale.survivingCombatTroops) : '—', tone: morale && morale.survivingCombatTroops > 0 ? 'text-[#9ee6a7]' : 'text-[#d9cbb3]' },
                            ];
                        return (
                            <div key={side} className="rounded-[7px] border border-[#806343]/80 bg-[#18110b]/70 p-2.5">
                                <div className="grid grid-cols-3 gap-1.5 rounded border border-[#5e462d]/70 bg-[#231910] px-2 py-1.5 text-center">
                                    {metrics.map(metric => (
                                        <div key={metric.label}>
                                            <div className="text-[11px] font-semibold text-[#bba278]">{metric.label}</div>
                                            <div className={`text-[15px] font-black leading-tight ${metric.tone}`}>{metric.value}</div>
                                        </div>
                                    ))}
                                </div>
                                {grouped.length > 0 ? (
                                    <div className="mt-2.5 flex flex-wrap gap-2">
                                        {grouped.map(group => (
                                            <div
                                                key={group.key}
                                                className="flex min-w-[78px] flex-col items-center gap-1 rounded border border-[#6e5336]/60 bg-[#241a11]/85 px-2 py-1.5"
                                            >
                                                {group.imageSrc ? (
                                                    <QidahenArmyBlock
                                                        imageSrc={group.imageSrc}
                                                        rotation={group.rotation}
                                                        quantity={group.count}
                                                        className="size-10"
                                                    />
                                                ) : null}
                                                <span className="whitespace-nowrap text-[11px] font-bold text-[#f3e1b9]">
                                                    {t('releaseUi.troopLevel', { troop: TROOP_KIND_LABEL[group.troopKind], level: group.level })}{group.count > 1 ? ` ×${group.count}` : ''}
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                ) : null}
                            </div>
                        );
                    })}
                </div>

                {rolls ? (
                    <QidahenBattleReport battleRolls={rolls} compact />
                ) : selection.battleRollSummary ? (
                    <p data-testid="qidahen-post-battle-roll-summary" className="mb-3 text-sm text-[#e6cf9f]">
                        {selection.battleRollSummary}
                    </p>
                ) : null}

                {mode == null ? (
                    <div className={`mt-3 grid ${modeGridCols} gap-2.5`} data-testid="qidahen-post-battle-mode-selection">
                        {availableModes.map(item => (
                            <button
                                key={item}
                                type="button"
                                data-testid={`qidahen-post-battle-mode-${item}`}
                                data-tutorial-id={item === 'besiege' ? 'qidahen-post-battle-choice-entry' : undefined}
                                onClick={() => setMode(item)}
                                className="rounded-[6px] border border-[#b59b73] px-3 py-2.5 text-left transition hover:brightness-105"
                                style={{ background: UI_SURFACE.parchmentOption, color: UI_STYLE.ink, boxShadow: '0 2px 6px rgba(10,6,3,0.28)' }}
                            >
                                <strong className="block text-[15px] font-black">
                                    {item === 'occupy' ? t('board.actions.postBattle.modeOccupy') : item === 'besiege' ? t('board.actions.postBattle.modeBesiege') : t('board.actions.postBattle.modeWithdraw')}
                                </strong>
                                <small className="mt-1 block text-[12px] font-semibold leading-4" style={{ color: UI_STYLE.mutedInk }}>
                                    {descriptions[item]}
                                </small>
                            </button>
                        ))}
                    </div>
                ) : (
                    <div className="mt-3" data-testid={`qidahen-post-battle-mode-options-${mode}`}>
                        <button
                            type="button"
                            onClick={() => { setMode(null); setChoiceId(null); }}
                            className="mb-2 inline-flex min-h-8 items-center rounded border border-[#8f744c] px-2.5 py-1 text-[12px] font-bold text-[#f3e1b9] hover:brightness-110"
                            style={{ background: UI_SURFACE.ghostBronzeBtn }}
                        >
                            {t('board.actions.postBattle.back', { defaultValue: '返回' })}
                        </button>
                        <p data-testid="qidahen-post-battle-scroll-hint" className="mb-1.5 text-[12px] text-[#cbb387]">
                            {t('board.actions.postBattle.scrollHint', { defaultValue: '滚动列表查看全部选项。' })}
                        </p>
                        <div data-testid="qidahen-post-battle-choice-list" className="grid max-h-40 gap-2 overflow-y-auto">
                            {selection.choices.filter(item => item.mode === mode).map(item => (
                                <button
                                    key={item.id}
                                    type="button"
                                    aria-pressed={item.id === choiceId}
                                    data-testid={`qidahen-post-battle-choice-${item.id}`}
                                    data-tutorial-id={item.id === 'besiege' ? 'qidahen-post-battle-choice-entry' : undefined}
                                    onClick={() => setChoiceId(item.id)}
                                    className="rounded-[6px] border border-[#b59b73] px-3 py-2 text-left transition hover:brightness-105"
                                    style={{
                                        background: item.id === choiceId ? UI_SURFACE.parchmentOptionSelected : UI_SURFACE.parchmentOption,
                                        color: UI_STYLE.ink,
                                    }}
                                >
                                    <strong className="block text-[14px] font-black">{item.label}</strong>
                                    <small className="mt-0.5 block text-[12px] font-semibold" style={{ color: UI_STYLE.mutedInk }}>
                                        {item.detail}
                                    </small>
                                </button>
                            ))}
                        </div>
                        <button
                            type="button"
                            data-testid="qidahen-post-battle-confirm"
                            disabled={!choice || !(isAllowed?.(choice.id) ?? true)}
                            onClick={() => choice && onResolve(choice.id)}
                            className="mt-2.5 w-full rounded-[6px] border px-3 py-2.5 text-[14px] font-black text-[#fff6e2] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
                            style={{ borderColor: UI_STYLE.cinnabarRim, background: UI_SURFACE.cinnabarCta }}
                        >
                            {t('board.actions.postBattle.confirm', { defaultValue: '确认战后处理' })}
                        </button>
                    </div>
                )}
            </section>
        </HudPortal>
    );
}
