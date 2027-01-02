import { ChevronDown, Shield } from 'lucide-react';
import { getQidahenTroopDieSides } from '../domain/attackRules';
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
    guided?: boolean;
    nextDecision?: 'orders' | 'retreat' | 'damage';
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
    guided = false,
    nextDecision,
    rosters,
    field,
    onCue,
}: Props) {
    const { t } = useTranslation('game-qidahen');
    const actors = { attacker, defender };
    const [chartOpen, setChartOpen] = React.useState(false);
    const [details, setDetails] = React.useState<'attacker' | 'defender'>();
    const hold = guided || chartOpen || !!details;
    const [paid, setPaid] = React.useState(0);
    const [index, setIndex] = React.useState(0);
    const [settled, setSettled] = React.useState<Set<string>>(() => new Set());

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
        field.holdForInput = hold;
    }, [field, hold]);
    React.useLayoutEffect(() => {
        if (!field) return;
        field.index = index;
        field.movingAt = field.impactAt = 0;
    }, [field, index]);
    // 每个实际出手者各有一颗骰时，直接用它在战场上的投影点。多骰、混合编队保留合掷区。
    const rollingDice = stage ? [...stage.attackerRolls, ...stage.defenderRolls] : [];
    const attached = fixedSides && !!field && rollingDice.length <= 4 && field.units.length <= 6
        && new Set(rollingDice.map(d => d.pieceId)).size === rollingDice.length
        && rollingDice.every(d => d.pieceId && field.units.some(unit => unit.id === d.pieceId));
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
            const bySides = new Map<string, QidahenBattleRoll[]>();
            for (const die of side === 'attacker' ? stage.attackerRolls : stage.defenderRolls) {
                if (![6, 8, 10, 12].includes(die.dieSides)) throw new Error(`Unsupported Qidahen die: ${die.dieSides}`);
                const bucket = attached ? die.dieSides + '-' + die.pieceId : String(die.dieSides);
                bySides.set(bucket, [...(bySides.get(bucket) ?? []), die]);
            }
            for (const [bucket, dice] of bySides) {
                const sides = dice[0].dieSides;
                result.push({
                    id: `${index}-${side}-${bucket}`,
                    side,
                    dieType: `d${sides}` as DiceBoxDieType,
                    dice,
                    physicsDice: dice.map((die, id) => ({ id, value: die.raw })),
                    skins: sides === 6 ? dice.map((die) => ({ ...d6Skin, readableFaceValue: die.raw })) : undefined,
                });
            }
        }
        return result;
    }, [stage, index, d6Skin, attached]);
    const sides = (['attacker', 'defender'] as const).filter(
        (side) => fixedSides || groups.some((group) => group.side === side),
    );

    const stopped = !!stage && groups.every(group => settled.has(group.id));
    const steps = fixedSides && !field?.reduced
        ? Math.max(stage?.defensesPaid?.attacker.length ?? 0, stage?.defensesPaid?.defender.length ?? 0) : 0;
    const showDamage = stopped && paid >= steps;
    React.useEffect(() => {
        if (showDamage) playCue('strike');
    }, [showDamage, playCue]);

    React.useEffect(() => {
        if (!stage) return void completeRef.current();
        if (!stopped || showDamage) return;
        // 双方共用节拍，长队列也不拖慢普通对局。只读取规则已支付的防御。
        const timer = window.setTimeout(() => setPaid(n => n + 1), Math.min(guided ? 540 : 330, 1500 / steps));
        return () => window.clearTimeout(timer);
    }, [stage, stopped, showDamage, guided, steps, paid]);

    const advance = React.useCallback(() => {
        if (index === stages.length - 1) return completeRef.current();
        setChartOpen(false);
        setSettled(new Set());
        setPaid(0);
        setDetails(undefined);
        setIndex(value => value + 1);
    }, [index, stages.length]);

    React.useEffect(() => {
        if (!showDamage || hold) return;
        let timer: number | undefined;
        let secondFrame: number | undefined;
        // 先让停稳读数绘制，再计算阅读时间；繁忙帧不能吞掉结果展示。
        const firstFrame = window.requestAnimationFrame(() => {
            secondFrame = window.requestAnimationFrame(() => {
                timer = window.setTimeout(
                    advance,
                    fixedSides ? (index === stages.length - 1 ? 1500 : 1200) : QIDAHEN_BATTLE_DAMAGE_HOLD_MS,
                );
            });
        });
        return () => {
            window.cancelAnimationFrame(firstFrame);
            if (secondFrame != null) window.cancelAnimationFrame(secondFrame);
            if (timer != null) window.clearTimeout(timer);
        };
    }, [showDamage, fixedSides, index, stages.length, hold, advance]);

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
                    const modifiers = die.modifiers;
                    const sources = modifiers ? (['armament','character','tactic','melee','divisor'] as const)
                        .filter(key => key === 'divisor' ? modifiers[key] > 1 : modifiers[key] !== 0)
                        .map(key => t('board.battleRoll.adjust.' + key) +
                            (key === 'divisor' ? '÷' : modifiers[key] > 0 ? '+' : '') + modifiers[key]).join(' · ') : '';
                    return (
                        <span key={dieIndex} className="mx-1 inline-block">
                            {fixedSides && dieIndex > 0 && <span className="mr-2 text-[#c5b289]">·</span>}
                            {sources ? faceLabel + ' ' + sources + ' = ' + die.value : die.value === die.raw
                                ? faceLabel
                                : `${faceLabel} ${die.value > die.raw ? '+' : '−'} ${Math.abs(die.value - die.raw)} = ${die.value}`}
                        </span>
                    );
                })}
            </div>
        );
    };
    const finalStage = index === stages.length - 1;
    const solo = groups.every(group => group.side === groups[0].side);
    const fieldVictory = finalStage && showDamage && nextDecision === 'orders' && !rolls.cityBattle;
    const fieldResult = (side: Side) => {
        const dice = side === 'attacker' ? stage.attackerRolls : stage.defenderRolls;
        const total = side === 'attacker' ? stage.attackerTotal : stage.defenderTotal;
        const hits = side === 'attacker' ? stage.attackerDamage : stage.defenderDamage;
        const costs = stage.defensesPaid?.[side] ?? [];
        const threshold = stage.blockedBy?.[side];
        const target = actors[side === 'attacker' ? 'defender' : 'attacker'].name;
        const count = showDamage ? costs.length : Math.min(paid, costs.length);
        const balance = total - costs.slice(0,count).reduce((sum,n) => sum+n,0);
        const expanded = details === side;
        const formula = dice.length > 1 && dice.length <= 6;
        return <div data-testid={'qidahen-battle-result-' + side}>
            <button type="button" className="qh-defense" disabled={!showDamage}
                aria-expanded={expanded} aria-label={t('board.battleRoll.inspect', {name:actors[side].name,total})}
                onClick={() => setDetails(expanded ? undefined : side)}>
                <strong>{total}</strong>
                {count > 2 ? <span className="qh-spent">−{total - balance}</span>
                    : costs.slice(0,count).map((cost,i) => (
                        <span className="qh-shield" key={i} data-spent="true">
                            <Shield aria-hidden="true" /><span>{cost}</span>
                        </span>
                    ))}
                {count > 0 && <span key={balance} className="qh-balance">→ {balance}</span>}
                {count === costs.length && threshold != null && <>
                    <span> &lt; </span>
                    <span className="qh-shield" data-spent="false"><Shield aria-hidden="true" /><span>{threshold}</span></span>
                </>}
                {showDamage && <ChevronDown className="qh-expand" aria-hidden="true" />}
            </button>
            {expanded && <div className="qh-arithmetic">
                {groups.filter(group => group.side === side).map((group,_i,all) => {
                    const die = group.dice[0];
                    const sameRank = group.dice.every(d => d.baseLevel === die.baseLevel && d.level === die.level);
                    const adjusted = group.dice.some(d => d.value !== d.raw);
                    const matching = all.filter(g => g.dieType === group.dieType && g.dice[0].baseLevel === die.baseLevel);
                    const first = matching[0] === group;
                    return <React.Fragment key={group.id}>
                        {first && <div className="qh-die-profile">
                            {sameRank && t('board.battleRoll.rank', {level: die.baseLevel != null ? die.baseLevel + '→' + die.level : die.level})}
                            {' D' + die.dieSides + ' × ' + matching.reduce((n,g) => n + g.dice.length,0)}
                        </div>}
                        {adjusted && !attached && renderCalculation(group)}
                    </React.Fragment>;
                })}
                {(dice.length > 1 || (!attached && dice[0].raw === dice[0].value)) &&
                    <div data-qidahen-battle-label={side+'-total'}>{formula
                        ? dice.map(d => d.value).join(' + ') + ' = ' + total
                        : t('board.battleRoll.total', {total})}</div>}
                <div className="qh-hit-cost">
                    {costs.length > 0 && t('board.battleRoll.spent', {cost:costs.join(' + '), left:balance})}
                    {threshold != null && (costs.length
                        ? t('board.battleRoll.below', {value:threshold})
                        : t('board.battleRoll.short', {value:threshold}))}
                </div>
            </div>}
            {showDamage && <b className="sr-only" data-qidahen-battle-label={side+'-damage'}
                data-impact={hits ? 'hit' : undefined}
                data-hit-side={hits ? (side === 'attacker' ? 'defender' : 'attacker') : undefined}
                data-levels-lost={hits || undefined}>{t(hits ? 'board.battleRoll.hit' : 'board.battleRoll.held', {target,hits})}</b>}
        </div>;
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
                {guided && stage.blockedBy?.[side] != null
                    ? <div className="text-[#ffe1a0]">{t('board.battleRoll.block', {
                        points: (side === 'attacker' ? stage.attackerTotal : stage.defenderTotal)
                            - (stage.defensesPaid?.[side] ?? []).reduce((sum, cost) => sum + cost, 0),
                        defense: stage.blockedBy[side],
                    })}</div>
                    : defenseCalculation(stage, side) && <div className="text-[#ffe1a0]">{defenseCalculation(stage, side)}</div>}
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
    const renderDice = (side: Side, pieceId?: string) => (
        <>
            {groups
                .filter((group) => group.side === side && (!pieceId || group.dice[0].pieceId === pieceId))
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
                                if (!stopped && states.some((state) => !state.settled)) playCue('roll');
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
            data-battle-roll-state={showDamage ? 'damage' : stopped ? 'defense' : 'rolling'}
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
                <div data-attached={attached || undefined} data-solo={solo || undefined} data-verdict={fieldVictory || undefined} className="qh-field-readings" data-testid="qidahen-battle-table" data-table-renderer="miniatures">
                    {field?.units.map((unit) => {
                        const before = fieldLevel(field, unit, index - 1);
                        const after = showDamage ? fieldLevel(field, unit, index) : before;
                        const rollsHere = (unit.side === 'attacker' ? stage.attackerRolls : stage.defenderRolls)
                            .filter(d => d.pieceId === unit.id);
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
                                {!!rollsHere.length && (attached
                                    ? <span className="qh-throw" data-testid={'qidahen-field-die-' + unit.id}>
                                        <span className="qh-physical">{renderDice(unit.side,unit.id)}</span>
                                        {showDamage && (rollsHere[0].value !== rollsHere[0].raw || rollsHere[0].dieSides === 10 && rollsHere[0].raw === 10)
                                            && renderCalculation(groups.find(group => group.dice[0].pieceId === unit.id)!)}
                                    </span>
                                    : <span className="qh-unit-die" data-testid={'qidahen-field-die-' + unit.id}>
                                        {showDamage ? rollsHere.map(d => d.raw === d.value ? d.value : d.raw+'→'+d.value).join('+') : 'D' + rollsHere[0].dieSides}
                                    </span>) }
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
                    {(['defender', 'attacker'] as const).map(side => {
                        const dice = groups.filter(group => group.side === side);
                        if (!dice.length) return null;
                        return <div key={side} data-testid={'qidahen-battle-side-' + side} className="qh-flank">
                            <div data-testid={'qidahen-battle-roster-' + side} className="qh-flank-title">{roleLabel(side)}</div>
                            {!attached && <div className="qh-rolls">{renderDice(side)}</div>}
                            <div className="qh-roll-values" data-testid={showDamage ? 'qidahen-battle-stage-damage-' + side : undefined}>
                                {stopped ? fieldResult(side) : dice.map(g => g.dice.length + ' × ' + g.dieType.toUpperCase()).join(' + ')}
                            </div>
                        </div>;
                    })}
                    {fieldVictory && <div className="qh-field-win" data-testid="qidahen-field-win">
                        <strong>{t('board.battleRoll.breakthrough',{name:attacker.name})}</strong>
                        <span>{t('board.battleRoll.score', {attack:rolls.attackerMorale.survivingCombatTroops, defense:rolls.defenderMorale.survivingCombatTroops})}</span>
                    </div>}
                    <div className="qh-dice-guide" onKeyDown={e => {
                        if (chartOpen && e.key === 'Escape') {
                            e.stopPropagation();
                            setChartOpen(false);
                        }
                    }}>
                        <button type="button" aria-expanded={chartOpen} data-testid="qidahen-dice-guide"
                            onClick={() => setChartOpen(open => !open)}>
                            {t('board.battleRoll.scale')} <span aria-hidden="true">{chartOpen ? '▴' : '▾'}</span>
                        </button>
                        {chartOpen && <div className="qh-dice-sheet">
                            <table aria-label={t('board.battleRoll.scale')}>
                                {/* 《七大恨规则》Ver 1.3，第 2 页第 4 表。列值与结算共用等级映射。 */}
                                <thead><tr>
                                    <th aria-hidden="true" />
                                    {[1,2,3,4].map(level => <th scope="col" key={level}>
                                        {t('board.battleRoll.chart.level', {level})}
                                    </th>)}
                                </tr></thead>
                                <tbody><tr>
                                    <th scope="row">{t('board.battleRoll.chart.type')}</th>
                                    {[1,2,3,4].map(level => {
                                        const sides = getQidahenTroopDieSides(level);
                                        const active = groups.some(group => group.dice[0].dieSides === sides);
                                        return <td key={level} data-active={active || undefined}>
                                            {t('board.battleRoll.chart.die', {sides})}
                                        </td>;
                                    })}
                                </tr></tbody>
                            </table>
                        </div>}
                    </div>
                    {guided ? <div className="qh-roll-lesson" key={index} aria-live="polite">
                        {stopped && <span>{t('board.battleRoll.tip.' + stage.phase)}</span>}
                        {showDamage && <button type="button" data-testid={'qidahen-battle-lesson-' + stage.phase}
                            onClick={advance}>
                            {stages[index + 1] ? t('board.battleRoll.phase.' + stages[index + 1].phase)
                                : t('board.battleRoll.next.' + (nextDecision ?? 'continue'))} ›
                        </button>}
                    </div> : <button
                        type="button"
                        className="qh-skip"
                        data-testid="qidahen-skip-clash"
                        onClick={() => completeRef.current()}
                    >
                        {t('board.battleRoll.skipAnimation')} <span aria-hidden="true">››</span>
                    </button>}
                </div>
            ) : (
                classic
            )}
        </section>
    );
}
