import { defenseCalculation } from './battleCalculation';
import React from 'react';
import { fieldLevel, strikeKind, type Engagement } from './campaignBattle';
import { battleCue } from '../audio.config';
import { useTranslation } from 'react-i18next';
import { DiceBoxPhysicsSource } from '../../../lib/dice-physics/DiceBoxPhysicsSource';
import type { DiceBoxDieType, DiceBoxDieSkin } from '../../../lib/dice-box-threejs/engine';
import type { QidahenBattleRoll, QidahenBattleRolls, QidahenMapToken, QidahenTroopKind } from '../domain/types';
import { createQidahenD6Skin, QIDAHEN_BATTLE_DICE_STYLES } from './battleDiceAppearance';
import { OptimizedImage } from '../../../components/common/media/OptimizedImage';
import { QidahenBattleRoster } from './QidahenBattleRoster';

export const QIDAHEN_BATTLE_DAMAGE_HOLD_MS = 1800;
const floatingLabelStyle: React.CSSProperties = { background: 'rgba(10,21,21,0.84)', padding: '2px 8px' };
export type QidahenBattleActor = { name: string; markerSrc?: string };

type Props = {
    rolls: QidahenBattleRolls;
    sourceName: string;
    targetName: string;
    attacker: QidahenBattleActor;
    defender: QidahenBattleActor;
    onComplete: () => void;
    fixedSides?: boolean;
    field?: Engagement;
    onCue?: (key: string) => void;
    rosters?: Record<'attacker' | 'defender', readonly QidahenMapToken[]>;
};

/** 领域已结算的骰值只播一次：双方同阶段同时投掷，全部停稳后显示损伤，再进下一阶段。 */
export function QidahenBattleRollSequence({
    rolls,
    sourceName,
    targetName,
    attacker,
    defender,
    onComplete,
    fixedSides = false,
    rosters,
    field,
    onCue,
}: Props) {
    const { t } = useTranslation('game-qidahen');
    const actors = { attacker, defender };
    const [index, setIndex] = React.useState(0);
    const [settled, setSettled] = React.useState<Set<string>>(() => new Set());
    const [showDamage, setShowDamage] = React.useState(false);
    const d6Skin = React.useMemo(() => createQidahenD6Skin(), []);
    const completeRef = React.useRef(onComplete);
    React.useEffect(() => {
        completeRef.current = onComplete;
    }, [onComplete]);
    const stages = React.useMemo(
        () => rolls.stages.filter((stage) => stage.attackerRolls.length + stage.defenderRolls.length > 0),
        [rolls],
    );
    const stage = stages[index];
    // 入队前可能先渲染到旧式战果。等骰子真正出现在物理场景后才发声。
    const played = React.useRef(new Set<string>());
    const playCue = React.useCallback(
        (cue: 'roll' | 'strike') => {
            if (!stage) return;
            const id = index + cue;
            if (played.current.has(id)) return;
            played.current.add(id);
            if (field) {
                if (cue === 'roll') field.movingAt = performance.now();
                else field.impactAt = performance.now();
            }
            const sound = battleCue(stage, cue);
            if (sound) onCue?.(sound);
        },
        [stage, index, onCue, field],
    );
    React.useLayoutEffect(() => {
        if (!field) return;
        field.index = index;
        field.movingAt = field.impactAt = 0;
    }, [field, index]);
    React.useEffect(() => {
        if (showDamage) playCue('strike');
    }, [showDamage, playCue]);

    const groups = React.useMemo(() => {
        if (!stage) return [];
        const result: Array<{
            id: string;
            side: 'attacker' | 'defender';
            dieType: DiceBoxDieType;
            dice: QidahenBattleRoll[];
            physicsDice: Array<{ id: number; value: number }>;
            skins?: DiceBoxDieSkin[];
        }> = [];
        for (const side of ['attacker', 'defender'] as const) {
            const bySides = new Map<number, QidahenBattleRoll[]>();
            for (const die of side === 'attacker' ? stage.attackerRolls : stage.defenderRolls) {
                if (![6, 8, 10, 12].includes(die.dieSides)) throw new Error(`Unsupported Qidahen die: ${die.dieSides}`);
                bySides.set(die.dieSides, [...(bySides.get(die.dieSides) ?? []), die]);
            }
            for (const [sides, dice] of bySides)
                result.push({
                    id: `${index}-${side}-${sides}`,
                    side,
                    dieType: `d${sides}` as DiceBoxDieType,
                    dice,
                    physicsDice: dice.map((die, id) => ({ id, value: die.raw })),
                    skins: sides === 6 ? dice.map((die) => ({ ...d6Skin, readableFaceValue: die.raw })) : undefined,
                });
        }
        return result;
    }, [stage, index, d6Skin]);
    const sides = (['attacker', 'defender'] as const).filter(
        (side) => fixedSides || groups.some((group) => group.side === side),
    );

    React.useEffect(() => {
        if (!stage) {
            completeRef.current();
            return;
        }
        if (!groups.every((group) => settled.has(group.id))) return;
        setShowDamage(true);
    }, [stage, groups, settled]);

    React.useEffect(() => {
        if (!showDamage) return;
        let timer: number | undefined;
        let secondFrame: number | undefined;
        // 先让停稳读数绘制，再计算阅读时间；繁忙帧不能吞掉结果展示。
        const firstFrame = window.requestAnimationFrame(() => {
            secondFrame = window.requestAnimationFrame(() => {
                timer = window.setTimeout(
                    () => {
                        // 末段直接交还棋盘，不先提交一次无阶段、无命令的空界面。
                        if (fixedSides && index === stages.length - 1) {
                            completeRef.current();
                            return;
                        }
                        setSettled(new Set());
                        setShowDamage(false);
                        setIndex((value) => value + 1);
                    },
                    fixedSides ? (index === stages.length - 1 ? 1500 : 1200) : QIDAHEN_BATTLE_DAMAGE_HOLD_MS,
                );
            });
        });
        return () => {
            window.cancelAnimationFrame(firstFrame);
            if (secondFrame != null) window.cancelAnimationFrame(secondFrame);
            if (timer != null) window.clearTimeout(timer);
        };
    }, [showDamage, fixedSides, index, stages.length]);

    if (!stage) return null;
    type Side = 'attacker' | 'defender';
    const battleLabelStyle = fixedSides ? undefined : floatingLabelStyle;
    const roleLabel = (side: Side) => (
        <span
            data-qidahen-battle-label={side}
            className="inline-flex items-center gap-1.5 rounded font-bold"
            style={battleLabelStyle}
        >
            {actors[side].markerSrc ? (
                <OptimizedImage
                    src={actors[side].markerSrc}
                    alt=""
                    className="h-5 w-5 shrink-0 object-contain"
                    style={{ clipPath: 'circle(48%)' }}
                    placeholder={false}
                />
            ) : null}
            {t('board.battleRoll.sideOwner', { faction: actors[side].name, role: t(`board.battleRoll.${side}`) })}
        </span>
    );
    const renderCalculation = (group: (typeof groups)[number]) => {
        const adjustedDice =
            fixedSides && group.dice.length <= 6
                ? group.dice
                : group.dice.filter((die) => die.raw !== die.value || (group.dieType === 'd10' && die.raw === 10));
        if (fixedSides && !adjustedDice.length) return null;
        return (
            <div
                key={group.id}
                className="min-h-6 shrink-0 text-[16px] font-bold leading-6"
                style={{ visibility: showDamage ? 'visible' : 'hidden' }}
                data-qidahen-battle-label={fixedSides ? `${group.side}-calculation-${group.dieType}` : undefined}
                data-testid={`qidahen-battle-dice-calculation-${group.id}`}
            >
                {adjustedDice.map((die, dieIndex) => {
                    // 原生十面骰以 0 表示 10。
                    const faceLabel = group.dieType === 'd10' && die.raw === 10 ? '0（10）' : `${die.raw}`;
                    return (
                        <span key={dieIndex} className="mx-1 inline-block">
                            {fixedSides && dieIndex > 0 && <span className="mr-2 text-[#c5b289]">·</span>}
                            {die.value === die.raw
                                ? faceLabel
                                : `${faceLabel} ${die.value > die.raw ? '+' : '−'} ${Math.abs(die.value - die.raw)} = ${die.value}`}
                        </span>
                    );
                })}
            </div>
        );
    };
    const result = (side: Side) =>
        groups.some((group) => group.side === side) ? (
            <div data-testid={`qidahen-battle-result-${side}`} className="justify-self-center" style={battleLabelStyle}>
                {fixedSides ? groups.filter((group) => group.side === side).map(renderCalculation) : null}
                <div data-qidahen-battle-label={`${side}-total`} className="text-[22px] leading-7">
                    {t('board.battleRoll.total', {
                        total: side === 'attacker' ? stage.attackerTotal : stage.defenderTotal,
                    })}
                </div>
                {defenseCalculation(stage, side) && <div className="text-[#ffe1a0]">{defenseCalculation(stage, side)}</div>}
                <div
                    data-qidahen-battle-label={`${side}-damage`}
                    className="text-[14px] leading-5 sm:text-[16px] sm:leading-6"
                >
                    {t('board.battleRoll.damageTo', {
                        damage: side === 'attacker' ? stage.attackerDamage : stage.defenderDamage,
                        target: t('board.battleRoll.regionFaction', {
                            region: side === 'attacker' ? targetName : sourceName,
                            faction: actors[side === 'attacker' ? 'defender' : 'attacker'].name,
                        }),
                    })}
                </div>
            </div>
        ) : null;
    const renderDice = (side: Side) => (
        <>
            {groups
                .filter((group) => group.side === side)
                .map((group) => (
                    <div
                        key={group.id}
                        data-testid={`qidahen-battle-dice-${group.id}`}
                        className="flex min-h-0 min-w-0 flex-1 flex-col"
                    >
                        <DiceBoxPhysicsSource
                            dice={group.physicsDice}
                            motion={{ type: 'roll', id: group.id }}
                            dieType={group.dieType}
                            styleProfile={QIDAHEN_BATTLE_DICE_STYLES[group.dieType]}
                            dieSkins={group.skins}
                            rendererMode="debug-visible"
                            testId={`qidahen-battle-dice-physics-${group.id}`}
                            canvasTestId={`qidahen-battle-dice-canvas-${group.id}`}
                            settledIdentity={group.id}
                            className="min-h-0 w-full flex-1"
                            style={{ height: 0 }}
                            onPhysicsStatesChange={(states) => {
                                if (!showDamage && states.some((state) => !state.settled)) playCue('roll');
                            }}
                            onSettledChange={(ready) =>
                                setSettled((current) => {
                                    if (current.has(group.id) === ready) return current;
                                    const next = new Set(current);
                                    if (ready) next.add(group.id);
                                    else next.delete(group.id);
                                    return next;
                                })
                            }
                        />
                        {!fixedSides ? <div className="text-center">{renderCalculation(group)}</div> : null}
                    </div>
                ))}
        </>
    );
    const kinds = {
        attacker: new Set(stage.attackerRolls.map((die) => die.troopKind)),
        defender: new Set(stage.defenderRolls.map((die) => die.troopKind)),
    };
    const classic = (
        <>
            <div className={`mt-2 grid min-h-0 flex-1 gap-6 ${sides.length === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}>
                {sides.map((side) => (
                    <div
                        key={side}
                        data-testid={`qidahen-battle-side-${side}`}
                        className="flex min-h-0 min-w-0 flex-col"
                    >
                        <div className="shrink-0 text-center text-[16px] leading-6">{roleLabel(side)}</div>
                        {rosters ? (
                            <QidahenBattleRoster
                                side={side}
                                tokens={rosters[side]}
                                kinds={kinds[side]}
                                damage={
                                    showDamage ? (side === 'attacker' ? stage.defenderDamage : stage.attackerDamage) : 0
                                }
                            />
                        ) : null}
                        <div className="flex min-h-0 flex-1 gap-2">{renderDice(side)}</div>
                    </div>
                ))}
            </div>
            <div
                className={`mt-1 grid min-h-[52px] shrink-0 gap-6 text-center font-bold ${sides.length === 1 ? 'grid-cols-1' : 'grid-cols-2'} ${showDamage ? 'qidahen-battle-result-enter' : ''}`}
                data-testid={showDamage ? 'qidahen-battle-stage-damage' : undefined}
                style={{ visibility: showDamage ? 'visible' : 'hidden' }}
            >
                {sides.map((side) => (
                    <React.Fragment key={side}>{result(side) ?? <div aria-hidden="true" />}</React.Fragment>
                ))}
            </div>
        </>
    );
    return (
        <section
            data-testid="qidahen-battle-roll-sequence"
            data-battle-roll-phase={stage.phase}
            data-battle-roll-state={showDamage ? 'damage' : 'rolling'}
            className="flex h-full flex-col"
            style={{
                height: fixedSides ? '100%' : 'var(--qidahen-battle-panel-height, 370px)',
                color: '#fff3dc',
                fontFamily: 'ui-serif, "STSong", "SimSun", serif',
                textShadow: '0 1px 2px #241309',
            }}
        >
            <div className="qh-battle-title flex shrink-0 flex-wrap items-baseline justify-center gap-x-3 text-center font-black leading-7">
                <span
                    data-testid="qidahen-battle-roll-context"
                    data-qidahen-battle-label="context"
                    className="text-[16px]"
                    style={battleLabelStyle}
                >
                    {sourceName} → {targetName}
                </span>
                <span data-qidahen-battle-label="phase" className="text-[22px]" style={battleLabelStyle}>
                    {t(`board.battleRoll.phase.${stage.phase}`)}
                </span>
                {fixedSides && (
                    <span className="text-[16px] tabular-nums text-[#e1c48b]">
                        {index + 1} / {stages.length}
                    </span>
                )}
            </div>
            {fixedSides ? (
                <div className="qh-field-readings" data-testid="qidahen-battle-table" data-table-renderer="miniatures">
                    {field?.units.map((unit) => {
                        const before = fieldLevel(field, unit, index - 1);
                        const after = showDamage ? fieldLevel(field, unit, index) : before;
                        const lost = before != null && after != null && after < before;
                        return (
                            <span
                                key={unit.id}
                                ref={(node) => {
                                    unit.tag = node;
                                }}
                                className="qh-field-rank"
                                data-faction={unit.faction}
                                data-lost={lost || undefined}
                                data-piece-ids={unit.id}
                                data-qidahen-arena-unit={unit.side}
                                data-figure={unit.kind}
                                data-model-level={after}
                                data-strike={strikeKind(stage, unit)}
                                data-qidahen-arena-active={!!strikeKind(stage, unit)}
                                data-rank-from={before}
                                data-rank-to={showDamage ? after : undefined}
                            >
                                {lost ? (
                                    <>
                                        <span className="qh-before-hit">{before}</span>
                                        <b>
                                            {before} → {after}
                                        </b>
                                    </>
                                ) : (
                                    after
                                )}
                            </span>
                        );
                    })}
                    {(['defender', 'attacker'] as const).map((side) => {
                        const dice = groups.filter((group) => group.side === side);
                        const damage = side === 'defender' ? stage.attackerDamage : stage.defenderDamage;
                        return (
                            <div key={side} data-testid={`qidahen-battle-side-${side}`} className="qh-flank">
                                <div
                                    data-testid={`qidahen-battle-roster-${side}`}
                                    className="qh-flank-title"
                                    data-impact={showDamage && damage > 0 ? 'hit' : undefined}
                                >
                                    {roleLabel(side)}
                                    {showDamage && damage > 0 && <strong>−{damage}</strong>}
                                </div>
                                {dice.length > 0 ? (
                                    <>
                                        <div className="qh-rolls">{renderDice(side)}</div>
                                        <div
                                            className="qh-roll-values"
                                            data-testid={showDamage ? `qidahen-battle-stage-damage-${side}` : undefined}
                                        >
                                            {showDamage
                                                ? result(side)
                                                : dice
                                                      .map(
                                                          (group) =>
                                                              `${group.dice.length} × ${group.dieType.toUpperCase()}`,
                                                      )
                                                      .join(' + ')}
                                        </div>
                                    </>
                                ) : (
                                    <span className="qh-wait">{t('board.battleRoll.noRoll')}</span>
                                )}
                            </div>
                        );
                    })}
                    <button
                        type="button"
                        className="qh-skip"
                        data-testid="qidahen-skip-clash"
                        onClick={() => completeRef.current()}
                    >
                        {t('board.battleRoll.skipAnimation')} <span aria-hidden="true">››</span>
                    </button>
                </div>
            ) : (
                classic
            )}
        </section>
    );
}
