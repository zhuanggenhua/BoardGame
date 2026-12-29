import React from 'react';
import { useTranslation } from 'react-i18next';
import { HudPortal, UI_Z_INDEX } from '../../../core';
import { OptimizedImage } from '../../../components/common/media/OptimizedImage';
import type { QidahenPostBattleSelection } from '../domain/types';
import { QIDAHEN_FACTION_MARKER_ASSET } from './factionSelectionCopy';
import { QidahenBattleRoster } from './QidahenBattleRoster';
import { QidahenBattleReport } from './QidahenBattleReport';
import './campaignDecisions.css';

type Props = {
    selection: QidahenPostBattleSelection;
    attackerName: string;
    onResolve: (choiceId: string) => void;
    isAllowed?: (choiceId: string) => boolean;
};

export function QidahenPostBattleReportPanel({ selection, attackerName, onResolve, isAllowed }: Props) {
    const { t } = useTranslation('game-qidahen');
    const [details, setDetails] = React.useState(false);
    const [mode, setMode] = React.useState<QidahenPostBattleSelection['choices'][number]['mode'] | null>(null);
    const [choiceId, setChoiceId] = React.useState<string | null>(null);
    React.useEffect(() => {
        setMode(null);
        setChoiceId(null);
        setDetails(false);
    }, [selection]);
    const report = selection.battleReport;
    const rolls = selection.battleRolls ?? report?.rolls;
    const choice = selection.choices.find((item) => item.id === choiceId);
    const descriptions = {
        occupy: t('board.actions.postBattle.occupyConsequence', {
            defaultValue: '取得控制权并留驻幸存部队，可按规则劫掠人口。',
        }),
        besiege: t('board.actions.postBattle.besiegeConsequence', {
            defaultValue: '部队留在城外围城，行动受到围城规则限制。',
        }),
        withdraw: t('board.actions.postBattle.withdrawConsequence', { defaultValue: '退回友方地区，目标控制权不变。' }),
    };
    const availableModes = (['occupy', 'besiege', 'withdraw'] as const).filter((item) =>
        selection.choices.some((choiceItem) => choiceItem.mode === item),
    );
    const modeLabels = {
        occupy: t('board.actions.postBattle.modeOccupy'),
        besiege: t('board.actions.postBattle.modeBesiege'),
        withdraw: t('board.actions.postBattle.modeWithdraw'),
    };
    const options = selection.choices.filter((item) => item.mode === mode);
    const defender = rolls?.defenderMorale;
    const attackerIds = new Set(report?.selectedPieceIds);
    const defenderIds = new Set(Object.keys(defender?.remainingLevels ?? {}));
    const levels = new Map(report?.battlefield?.pieces.map((piece) => [piece.id, piece.level] as const));
    const relief = selection.targetKind === 'siege-attacker';

    return (
        <HudPortal>
            <section
                data-testid="qidahen-post-battle-selection"
                data-tutorial-id="qidahen-post-battle-selection"
                aria-labelledby="qidahen-result-title"
                className="qh-command-sheet qh-aftermath"
                style={{ zIndex: UI_Z_INDEX.overlay }}
            >
                <header
                    data-testid="qidahen-post-battle-result-header"
                    data-tutorial-id="qidahen-post-battle-result-header"
                >
                    <p>
                        {selection.battleMode === 'city'
                            ? t('board.actions.postBattle.cityBattle')
                            : t('board.actions.postBattle.fieldBattle')}
                        {' · '}
                        {selection.sourceRegionName} → {selection.targetRegionName}
                    </p>
                    <h2 id="qidahen-result-title">
                        {relief
                            ? t('board.actions.postBattle.reliefSuccess')
                            : t('board.actions.postBattle.attackerBreakthrough')}
                    </h2>
                    <div className="qh-outcome" data-testid="qidahen-post-battle-result-summary">
                        {selection.summary}
                    </div>
                </header>

                {rolls && (
                    <button
                        type="button"
                        className="qh-report-toggle"
                        data-testid="qidahen-review-battle"
                        aria-expanded={details}
                        onClick={() => setDetails(!details)}
                    >
                        {t('board.battleRoll.report')} <span aria-hidden="true">{details ? '⌃' : '⌄'}</span>
                    </button>
                )}
                {details && (
                    <div className="qh-survivors">
                        {(['attacker', 'defender'] as const).map((side) => {
                            const attacking = side === 'attacker';
                            const faction = attacking
                                ? selection.attackerFactionId
                                : (report?.defenderFactionId ?? selection.originalController);
                            const name = attacking
                                ? attackerName
                                : (report?.defenderLabel ?? selection.originalControlLabel);
                            const ids = attacking ? attackerIds : defenderIds;
                            const tokens = report?.battlefield?.mapTokens.filter(
                                (token) =>
                                    token.type === 'army' && token.pieceId && token.imageSrc && ids.has(token.pieceId),
                            );
                            const remaining = attacking
                                ? rolls?.attackerMorale?.remainingLevels
                                : defender?.remainingLevels;
                            return (
                                <div key={side}>
                                    <div className="qh-force-name">
                                        {faction !== 'neutral' && (
                                            <OptimizedImage
                                                src={QIDAHEN_FACTION_MARKER_ASSET[faction]}
                                                alt=""
                                                className="size-6 shrink-0 object-contain [clip-path:circle(48%)]"
                                                placeholder={false}
                                            />
                                        )}
                                        <strong>
                                            {t('board.battleRoll.sideOwner', {
                                                faction: name,
                                                role: t(`board.battleRoll.${side}`),
                                            })}
                                        </strong>
                                        {attacking ? (
                                            <small>
                                                {t('board.turnChoice.dispatchCommitted', {
                                                    units: selection.committedTroops,
                                                })}
                                            </small>
                                        ) : defender ? (
                                            <small>
                                                {t('board.actions.postBattle.defenderOutcome', {
                                                    destroyed: defender.destroyedTroops,
                                                    survivors: defender.survivingCombatTroops,
                                                })}
                                            </small>
                                        ) : null}
                                    </div>
                                    {!!tokens?.length && (
                                        <QidahenBattleRoster
                                            side={side}
                                            tokens={tokens}
                                            levels={levels}
                                            remaining={remaining}
                                        />
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}

                {details &&
                    (rolls?.stages.length ? (
                        <QidahenBattleReport battleRolls={rolls} compact />
                    ) : selection.battleRollSummary ? (
                        <p data-testid="qidahen-post-battle-roll-summary">{selection.battleRollSummary}</p>
                    ) : null)}

                {mode == null ? (
                    <div className="qh-battle-orders" data-testid="qidahen-post-battle-mode-selection">
                        {availableModes.map((item) => (
                            <button
                                key={item}
                                type="button"
                                data-testid={`qidahen-post-battle-mode-${item}`}
                                data-tutorial-id={item === 'besiege' ? 'qidahen-post-battle-choice-entry' : undefined}
                                onClick={() => {
                                    setMode(item);
                                    setDetails(false);
                                }}
                            >
                                <strong>{modeLabels[item]}</strong>
                                <small>{descriptions[item]}</small>
                            </button>
                        ))}
                    </div>
                ) : (
                    <div className="qh-resolutions" data-testid={`qidahen-post-battle-mode-options-${mode}`}>
                        <small data-testid="qidahen-post-battle-scroll-hint" hidden={options.length < 3}>
                            {t('board.actions.postBattle.scrollHint')}
                        </small>
                        <div className="qh-resolution-list" data-testid="qidahen-post-battle-choice-list">
                            {options.map((item) => (
                                <button
                                    key={item.id}
                                    type="button"
                                    aria-pressed={item.id === choiceId}
                                    data-testid={`qidahen-post-battle-choice-${item.id}`}
                                    data-tutorial-id={
                                        item.id === 'besiege' ? 'qidahen-post-battle-choice-entry' : undefined
                                    }
                                    onClick={() => setChoiceId(item.id)}
                                >
                                    <strong>{item.label}</strong>
                                    <small>{item.detail}</small>
                                </button>
                            ))}
                        </div>
                        <footer>
                            <button
                                type="button"
                                onClick={() => {
                                    setMode(null);
                                    setChoiceId(null);
                                }}
                            >
                                {t('board.actions.postBattle.back')}
                            </button>
                            <button
                                type="button"
                                data-testid="qidahen-post-battle-confirm"
                                disabled={!choice || !(isAllowed?.(choice.id) ?? true)}
                                onClick={() => choice && onResolve(choice.id)}
                                className="qh-commit"
                            >
                                {t('board.actions.postBattle.confirm')}
                            </button>
                        </footer>
                    </div>
                )}
            </section>
        </HudPortal>
    );
}
