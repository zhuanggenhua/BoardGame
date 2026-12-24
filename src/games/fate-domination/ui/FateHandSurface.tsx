import { FateCardCost } from './FateCardCost';
import {CardInspectButton} from '../../../components/common/overlays/CardInspectButton';
import {CardPreview} from '../../../components/common/media/CardPreview';
import {fateCardPreview} from '../data/cardArtwork';
import './identityArtwork';
import {useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode} from 'react';
import {motion} from 'framer-motion';
import {OptimizedImage} from '../../../components/common/media/OptimizedImage';
import {FATE_ATTACK_BY_ID} from '../data';
import type { FateCopyRecord } from '../domain/mechanics';
import { activeCopyRecordFor, resolveFatePrintedCard, type FateCopyCandidate } from '../domain/copyEffects';
import type {CardInstance, PlayerState, SkillDefinition} from '../domain/types';
import {projectFateHand} from '../domain/handView';
import {isBabylonGate, fateAttackManaCost, fateBaseAttackManaCost, resolveFateAttack} from '../domain/attackSelection';
import {resolveLocationKind} from '../domain/movement';
import {isFateResidualSkill, isFateTerritoryCreation} from '../domain/battlefieldAttacks';
import './hand-surface.css';
import {useTouchLongPress} from '../../../hooks/ui/useTouchLongPress';
import {useTranslation} from 'react-i18next';
import {resolveFateAbilityDefinition} from '../domain/abilityRegistry';
import {resolveFateAbilitySource} from '../domain/abilitySource';

const inspectSize = 'clamp(18px, calc(var(--fd-hand-card-width) - var(--fd-card-overlap, 0px) - 8px), 32px)';

export type FateCardAbilityAction = {
    onActivate?: () => void;
    id: string;
    label: string;
};

export type FateSkillCardView = {
    skill: SkillDefinition;
    assetPath: string;
    available: boolean;
    abilityAvailable?: boolean;
    abilityActions?: readonly FateCardAbilityAction[];
};

interface Props {
    playedActions?: ReactNode;
    detachPlayedActions?: boolean;
    round?: number;
    player: PlayerState;
    power: number;
    skills: readonly FateSkillCardView[];
    canSelect: boolean;
    rollbackRevision?: number;
    requestedCardId?: string;
    canSelectCard?: (id: string, faceDown?: boolean) => boolean;
    onSelect: (id: string, faceDown?: boolean) => void;
    onRejectCard?: (id:string,faceDown?:boolean,ability?:boolean)=>void;
    onReject?: (reason:string)=>void;
    onPlaySkill: (id: string) => void;
    onAutoAbilityChange?: (abilityId:string,enabled:boolean)=>void;
    canPlayAbility?: (id: string) => boolean;
    getAbilityActions?: (cardId: string) => readonly FateCardAbilityAction[];
    getCardPower?: (cardId: string, faceDown?: boolean) => { base: number; current: number } | undefined;
    copies?: readonly FateCopyRecord[];
    activeTriggerId?: string | null;
    onCancelTrigger?: () => void;
    copyChoice?: {
        skillId: string;
        candidatesById: ReadonlyMap<string, FateCopyCandidate>;
        onSelectTarget: (targetCardId: string) => void;
        onCancel: () => void;
    };
    onInspect: (assetPath: string, name: string, pinned?: boolean) => void;
    onDismissHoverInspection?: () => void;
    shouldSuppressFocusPreview?: () => boolean;
    handChoice?: {
        candidateIds: readonly string[];
        selectedIds: readonly string[];
        maxSelections: number;
        onToggle: (id: string) => void;
        onConfirm?: () => void;
        onCancel?: () => void;
        canConfirm?: boolean;
    };
    activeCardChoice?: {
        candidateIds: readonly string[];
        onSelect: (id: string) => void;
        onCancel: () => void;
    };
    ridingChoice?: {
        interactionId: string;
        round: number;
        candidateIds: readonly string[];
        onConfirm: (cardIds: string[]) => void;
        onCancel: () => void;
        onSelectionCountChange?: (count: number) => void;
        onSelectionChange?: (ids: string[]) => void;
        sourceSkillId?: string;
    };
}

/** The attack and skill hands stay separate; played cards remain direct card objects. */
export function FateHandSurface({player, round, power, skills, canSelect, canSelectCard, onSelect, onRejectCard, onReject, onPlaySkill, onAutoAbilityChange, canPlayAbility, getAbilityActions, getCardPower, copies, activeTriggerId, onCancelTrigger, copyChoice, handChoice, activeCardChoice, playedActions, detachPlayedActions, onInspect, onDismissHoverInspection, shouldSuppressFocusPreview, ridingChoice, requestedCardId, rollbackRevision = 0}: Props) {
    const { t } = useTranslation('game-fate-domination');
    const interactionScope = JSON.stringify([player.id, canSelect, ridingChoice?.interactionId ?? null, ridingChoice?.round ?? null, rollbackRevision]);
    const [faceDownState, setFaceDownState] = useState<{scope: string; value: boolean}>({scope: '', value: false});
    const [ridingSelectionState, setRidingSelectionState] = useState<{scope: string; ids: string[]}>({scope: '', ids: []});
    const surface = useRef<HTMLDivElement>(null);
    const focusedCard = useRef<{key: string; element: HTMLElement} | null>(null);
    const dismissPreview=useRef(onDismissHoverInspection);
    dismissPreview.current=onDismissHoverInspection;
    const touchInspection = useTouchLongPress<string,{assetPath:string;name:string}>({
        enabled:true,durationMs:500,moveCancelPx:10,clickBlockMs:500,
        onLongPress:(_key,card)=>onInspect(card.assetPath,card.name,true),
    });
    const clearTouchInspection=touchInspection.clearLongPressState;
    useLayoutEffect(()=>clearTouchInspection(),[interactionScope,clearTouchInspection]);

    useLayoutEffect(() => {
        if (!ridingChoice) setRidingSelectionState({scope: interactionScope, ids: []});
    }, [interactionScope, ridingChoice]);

    // React remounts a card as it moves between hand and play areas. Keep keyboard
    // focus on that same live card when its owning state changes.
    useLayoutEffect(() => {
        // 只恢复换区后真正卸载的实例。检视重渲染恰逢 Tab 的 blur/focus 之间时，
        // 原按钮仍在 DOM，不能把焦点重新拉回刚离开的卡牌。
        if (!focusedCard.current || focusedCard.current.element.isConnected || document.activeElement !== document.body) return;
        const cards = surface.current?.querySelectorAll<HTMLButtonElement>('[data-focus-card]');
        Array.from(cards ?? []).find(card => card.dataset.focusCard === focusedCard.current?.key)?.focus({preventScroll: true});
    }, [player.hand, player.selectedAttackIds, player.activeAttackIds, player.activeSkills]);
    // 卡牌换区或来源消失后，旧 hover 不能滞留；持久检视由 Board 独立保留。
    const previewScope=JSON.stringify([player.hand.map(card=>card.id),player.selectedAttackIds,player.activeAttackIds,player.activeSkills]);
    useLayoutEffect(()=>dismissPreview.current?.(),[previewScope]);

    const faceDownMode = faceDownState.scope === interactionScope && faceDownState.value;
    const ridingSelection = ridingSelectionState.scope === interactionScope ? ridingSelectionState.ids : [];
    const onRidingSelectionCountChange=ridingChoice?.onSelectionCountChange;
    useLayoutEffect(()=>onRidingSelectionCountChange?.(ridingSelection.length),[onRidingSelectionCountChange,ridingSelection.length]);
    const onRidingSelectionChange=ridingChoice?.onSelectionChange;
    useLayoutEffect(()=>onRidingSelectionChange?.(ridingSelection),[onRidingSelectionChange,ridingSelectionState,interactionScope]);
    const toggleRidingSelection = (id: string) => setRidingSelectionState(previous => {
        const ids = previous.scope === interactionScope ? previous.ids : [];
        return {scope: interactionScope, ids: ids.includes(id) ? ids.filter(candidate => candidate !== id) : [...ids, id]};
    });
    const zones = projectFateHand(player);
    const ridingCandidateIds = new Set(ridingChoice?.candidateIds ?? []);
    const ridingCost = ridingSelection.reduce((sum, id) => sum + (fateAttackManaCost(player, id) ?? Infinity), 0);
    const playedIds = [...new Set([...player.activeAttackIds, ...player.activeSkills, ...player.selectedAttackIds])];
    const carriedBladeWorks = round !== undefined && player.unlimitedBladeWorksActivatedRound !== undefined
        && player.unlimitedBladeWorksActivatedRound < round;
    const playedThisRound = playedIds.filter(id => {
        const activatedRound = player.activeSkillRounds?.[id];
        if (round !== undefined && activatedRound !== undefined && player.activeSkills.includes(id)) return activatedRound === round;
        if (carriedBladeWorks && id.split(':')[0] === 'sc_emiya_np') return false;
        return player.normalAttackPlayed || !isFateTerritoryCreation(id);
    }).length;
    const tempAttackIds = new Set(player.temporaryAttackIds ?? []);
    const staged = player.selectedAttackIds.length > 0;
    const showPower = !player.eliminated && player.locationId !== null && resolveLocationKind(player.locationId) === 'battlefield';
    const showSelectionMode = canSelect && !ridingChoice && !copyChoice && !handChoice && !activeCardChoice;
    const readySkillIds = new Set(skills.filter(item => !player.activeSkills.includes(item.skill.id) && !player.selectedAttackIds.includes(item.skill.id)).map(item=>item.skill.id));
    const canUseHoverPreview = () => typeof window !== 'undefined'
        && typeof window.matchMedia === 'function'
        && window.matchMedia('(hover: hover) and (pointer: fine)').matches;

    const costAdjustment = (id: string, faceDown = false) => {
        const attack = resolveFateAttack(player, id, copies);
        const current = fateAttackManaCost(player, id, faceDown, round);
        if (!attack || current === undefined) return null;
        const base = Math.max(0, fateBaseAttackManaCost(attack, round));
        return <FateCardCost base={base} current={current} showBase={isFateTerritoryCreation(id)} />;
    };

    const powerAdjustment = (id: string, faceDown = false, copyCandidate?: FateCopyCandidate) => {
        if (faceDown) return null;
        if (copyCandidate && copyCandidate.bonusPower > 0) {
            const label = t('ui.hand.power.bonus', { bonus: copyCandidate.bonusPower });
            return <span className="fd-card-power-adjustment" data-power-change="bonus" aria-label={label} title={label}>
                <span className="fd-card-power-value" aria-hidden="true">+{copyCandidate.bonusPower}</span>
            </span>;
        }
        const attack = resolveFateAttack(player, id, copies);
        if (!attack) return null;
        const computed = getCardPower?.(id, faceDown);
        const base = computed?.base ?? attack.definition.basePower;
        const current = computed?.current ?? (attack.definition.basePower + (attack.definition.bonusPower ?? 0));
        if (current === base) return null;
        const direction = current > base ? 'increase' : 'decrease';
        const label = t(`ui.hand.power.${direction}`, { current });
        return <span className="fd-card-power-adjustment" data-power-change={direction} aria-label={label} title={label}>
            <span className="fd-card-power-value" aria-hidden="true">
                <span className="fd-card-power-direction">{direction === 'increase' ? '↑' : '↓'}</span>
                {current}
            </span>
        </span>;
    };

    const resolveAboveActions = (
        cardId: string,
        enabled: boolean,
        abilityAvailable?: boolean,
        explicitActions?: readonly FateCardAbilityAction[],
    ): readonly FateCardAbilityAction[] => {
        if (!enabled) return [];
        const configured = explicitActions ?? getAbilityActions?.(cardId);
        if (configured && configured.length > 0) return configured;
        return abilityAvailable ? [{ id: cardId, label: t('ui.hand.actions.activate') }] : [];
    };

    const renderAboveOverlay = ({
        cancel,
        actions,
        note,
        accessory,
        cardName,
        actionKey,
        focusKey,
        focusOnFirstAction,
    }: {
        cancel?: { ariaLabel: string; onClick: () => void };
        actions: readonly FateCardAbilityAction[];
        note?: { label: string; cls: string };
        accessory?: ReactNode;
        cardName: string;
        actionKey: 'ui.hand.skillAction' | 'ui.hand.attackAction';
        focusKey: string;
        focusOnFirstAction: boolean;
    }) => {
        if (cancel) {
            return <div className="fd-card-above-actions">
                <button type="button" className="fd-card-above-btn is-cancel" aria-label={cancel.ariaLabel} onClick={cancel.onClick}>
                    {t('ui.hand.aboveCancel')}
                </button>
            </div>;
        }
        if (actions.length > 0 || accessory) {
            return <div className="fd-card-above-actions">
                {actions.map((action, index) => <button
                    key={action.id}
                    type="button"
                    className="fd-card-above-btn"
                    data-focus-card={focusOnFirstAction && index === 0 ? focusKey : undefined}
                    aria-label={actionKey === 'ui.hand.skillAction' ? t('ui.hand.skillAction', { action: action.label, name: cardName }) : t('ui.hand.attackAction', { action: action.label, name: cardName })}
                    onClick={action.onActivate ?? (() => onPlaySkill(action.id))}
                >{action.label}</button>)}
                {accessory}
            </div>;
        }
        return note ? <span className={`fd-card-above-note ${note.cls}`}>{note.label}</span> : null;
    };

    const renderAutoControl = (definitionId:string, name:string) => {
        const ability=resolveFateAbilityDefinition(definitionId);
        if(!ability?.defaultAutoUse||!onAutoAbilityChange||ridingChoice||copyChoice||handChoice||activeCardChoice)return undefined;
        const enabled=player.autoAbilityPreferences?.[ability.id]!==false;
        return <button type="button" className="fd-card-above-btn is-auto" aria-pressed={enabled}
            aria-label={t('ui.hand.autoAbility',{name,state:t(enabled?'ui.hand.autoOn':'ui.hand.autoOff')})}
            title={t('ui.hand.autoAbilityHint')} data-auto-ability={ability.id}
            onClick={()=>onAutoAbilityChange(ability.id,!enabled)}>{t(enabled?'ui.hand.autoOn':'ui.hand.autoOff')}</button>;
    };

    const renderSkill = ({skill, assetPath, available, abilityAvailable, abilityActions}: FateSkillCardView, active = false, stagedSkill = false) => {
        const proxyRecord = activeCopyRecordFor(copies, skill.id);
        const copiedPrinted = proxyRecord ? resolveFatePrintedCard(proxyRecord.printedDefinitionId) : undefined;
        const effectiveAsset = copiedPrinted?.assetPath ?? assetPath;
        const effectiveName = copiedPrinted?.name ?? skill.name;
        const isRidingSource = ridingChoice?.sourceSkillId === skill.id;
        const isCopySource = copyChoice?.skillId === skill.id;
        const isOtherTrigger = Boolean(activeTriggerId && activeTriggerId === skill.id);
        const showAboveCancel = ((isRidingSource || isCopySource) && !playedActions) || isOtherTrigger;
        const activeCandidate = Boolean(activeCardChoice?.candidateIds.includes(skill.id));
        const canShowActions = !showAboveCancel && !ridingChoice && !copyChoice && !handChoice && !activeCardChoice && (active || skill.id.split(':')[0] === 'sc_lance_3');
        const aboveActions = resolveAboveActions(skill.id, canShowActions, abilityAvailable, abilityActions);
        const copyCandidate = copyChoice?.candidatesById.get(skill.id);
        const isCopyCandidate = Boolean(copyCandidate?.affordable);
        const aboveNote = !showAboveCancel && aboveActions.length === 0 && !copyCandidate
            ? proxyRecord
                    ? { label: t('ui.copyChoice.copied'), cls: 'is-proxy' }
                    : active && isFateResidualSkill(skill.id)
                        ? { label: t('ui.hand.residual'), cls: 'is-residual' }
                        : undefined
            : undefined;
        const focusOnAboveBtn = aboveActions.length > 0 && active;
        const cardAriaLabel = activeCandidate
            ? t('ui.hand.skillAction', { action: t('ui.hand.actions.select'), name: effectiveName })
            : isCopyCandidate
            ? t('ui.copyChoice.selectTarget', { name: effectiveName })
            : showAboveCancel || aboveActions.length > 0
                ? t('ui.hand.skillAction', { action: t('ui.hand.actions.inspect'), name: effectiveName })
                : t('ui.hand.skillAction', { action: stagedSkill ? t('ui.hand.actions.retract') : active ? t('ui.hand.actions.inspect') : t('ui.hand.actions.select'), name: effectiveName });
        return (
        <div key={skill.id} className="fd-runtime-card-shell group">
        {renderAboveOverlay({
            cancel: showAboveCancel ? {
                ariaLabel: isRidingSource ? t('ui.hand.cancelRide') : t('ui.copyChoice.cancel'),
                onClick: () => isRidingSource ? ridingChoice!.onCancel() : isCopySource ? copyChoice!.onCancel() : onCancelTrigger?.(),
            } : undefined,
            actions: aboveActions,
            note: aboveNote,
            cardName: effectiveName,
            accessory: renderAutoControl(resolveFateAbilitySource(player,skill.id,copies)?.definitionId??'',effectiveName),
            actionKey: 'ui.hand.skillAction',
            focusKey: `skill-${player.id}-${skill.id}`,
            focusOnFirstAction: focusOnAboveBtn,
        })}
        <motion.button
            layout="position"
            layoutId={`fate-skill-${player.id}-${skill.id}`}
            key={skill.id}
            type="button"
            className={`fd-runtime-card${requestedCardId===skill.id?' is-requested':''}${stagedSkill ? ' is-staged' : isCopyCandidate || activeCandidate ? ' is-copy-candidate' : showAboveCancel || aboveActions.length > 0 ? ' is-available' : ''}`}
            aria-label={cardAriaLabel}
            aria-disabled={activeCardChoice ? !activeCandidate : handChoice ? true : ridingChoice ? !isRidingSource : copyChoice ? (!isCopySource && !isCopyCandidate) : (active ? false : !stagedSkill&&(!available||faceDownMode))}
            data-focus-card={focusOnAboveBtn ? undefined : `skill-${player.id}-${skill.id}`}
            data-tutorial-id={`fate-card-${skill.id}`}
            data-context-candidate={activeCardChoice ? activeCandidate : handChoice ? false : undefined}
            data-card-zone={stagedSkill ? 'staged-skill' : active ? 'active-skill' : 'skill'}
            onPointerDown={event=>touchInspection.handlePointerDown(event,`skill-${skill.id}`,{assetPath:effectiveAsset,name:effectiveName})}
            onPointerMove={event=>touchInspection.handlePointerMove(event,`skill-${skill.id}`)}
            onPointerUp={()=>touchInspection.handlePointerUp(`skill-${skill.id}`)}
            onPointerCancel={()=>touchInspection.handlePointerUp(`skill-${skill.id}`)}
            onMouseEnter={() => {if ((active || stagedSkill) && canUseHoverPreview()) onInspect(effectiveAsset, effectiveName);}}
            onMouseLeave={() => {if (active || stagedSkill) onDismissHoverInspection?.();}}
            onFocus={event => {if ((active || stagedSkill) && canUseHoverPreview() && !shouldSuppressFocusPreview?.() && event.currentTarget.matches(':focus-visible')) onInspect(effectiveAsset, effectiveName);}}
            onBlur={() => {if (active || stagedSkill) onDismissHoverInspection?.();}}
            onContextMenu={event => {event.preventDefault(); onInspect(effectiveAsset, effectiveName, true);}}
            onClick={() => {
                if(touchInspection.shouldBlockClick(`skill-${skill.id}`))return;
                if (activeCardChoice) {if(activeCandidate)activeCardChoice.onSelect(skill.id);return;}
                if (handChoice) return;
                if (isCopyCandidate && copyChoice) { copyChoice.onSelectTarget(skill.id); return; }
                if (copyChoice) { if (isCopySource) copyChoice.onCancel(); return; }
                if (ridingChoice) {if(isRidingSource) ridingChoice.onCancel();else onReject?.(t('feedback.ridingOnlyAttacks'));return;}
                if (active) {
                    onInspect(effectiveAsset, effectiveName, true);
                } else if (stagedSkill || (available&&!faceDownMode)) {
                    onSelect(skill.id);
                } else onRejectCard?.(skill.id,faceDownMode);
            }}
        >
            {copiedPrinted?.kind === 'hand'
                ? <CardPreview previewRef={fateCardPreview(effectiveAsset)} title={effectiveName} className="fd-runtime-card-art" style={{width: '100%'}}/>
                : <OptimizedImage src={effectiveAsset} alt={effectiveName} className="fd-runtime-card-art"/>}
            {copyCandidate && copyCandidate.originalCost !== copyCandidate.manaCost
                ? <FateCardCost base={copyCandidate.originalCost} current={copyCandidate.manaCost} />
                : proxyRecord?.copyMode === 'glory-copy' && copiedPrinted && proxyRecord.manaSpent != null
                    ? <FateCardCost base={copiedPrinted.manaCost} current={proxyRecord.manaSpent} />
                    : active && isBabylonGate(skill.id) && player.gateTraits
                        ? <FateCardCost base={player.gateTraits.length} current={fateAttackManaCost(player, skill.id, false, round)!} showBase/>
                        : !active && costAdjustment(skill.id)}
            {active && isBabylonGate(skill.id) && !!player.gateTraits?.length &&
                <span className="fd-gate-traits">{player.gateTraits.join(' · ')}</span>}
            {powerAdjustment(skill.id, false, copyCandidate)}
        </motion.button>
        <CardInspectButton ariaLabel={t('ui.hand.enlargeCard',{name:effectiveName})} sourceCardId={skill.id} onInspect={()=>onInspect(effectiveAsset,effectiveName,true)} buttonSize={inspectSize} variant="filled" className="fd-card-inspect"/>
        </div>
        );
    };

    const renderAttack = (card: CardInstance, isStaged = false, committed = false) => {
        const definition = FATE_ATTACK_BY_ID[card.definitionId];
        if (!definition) return null;
        const autoControl=renderAutoControl(card.definitionId,definition.name);
        const abilityAvailable = Boolean(canPlayAbility?.(card.id));
        const ridingSelected = Boolean(ridingChoice && ridingSelection.includes(card.id));
        const handSelected = Boolean(handChoice?.selectedIds.includes(card.id));
        const handCandidate = Boolean(handChoice?.candidateIds.includes(card.id));
        const activeCandidate = Boolean(activeCardChoice?.candidateIds.includes(card.id));
        const copyCandidate = copyChoice?.candidatesById.get(card.id);
        const isCopyCandidate = Boolean(copyCandidate?.affordable);
        const showAboveCancel = Boolean(activeTriggerId && activeTriggerId === card.id);
        const aboveActions = resolveAboveActions(card.id, !showAboveCancel && (committed || abilityAvailable) && !ridingChoice && !copyChoice && !handChoice && !activeCardChoice, abilityAvailable);
        const isTemporary = committed && tempAttackIds.has(card.id);
        const aboveNote = !showAboveCancel && aboveActions.length === 0 && !copyCandidate
            ? isTemporary
                    ? { label: t('ui.hand.temporaryBadge'), cls: '' }
                    : undefined
            : undefined;
        const action = activeCandidate
            ? t('ui.hand.actions.select')
            : handCandidate
                ? t(handSelected ? 'ui.hand.actions.cancelSelection' : 'ui.hand.actions.select')
                : isCopyCandidate
            ? t('ui.copyChoice.selectTarget', { name: definition.name })
            : ridingChoice
                ? ridingSelected ? t('ui.hand.actions.cancelRideSelection') : t('ui.hand.actions.selectRide')
                : isStaged ? t('ui.hand.actions.retract')
                    : committed ? t('ui.hand.actions.inspect')
                        : t('ui.hand.actions.select');
        const ridingCardCost = fateAttackManaCost(player, card.id) ?? Infinity;
        const faceDown = isStaged ? Boolean(player.selectedFaceDownIds?.includes(card.id)) : faceDownMode && !ridingChoice;
        const isFaceDown = committed ? Boolean((player.faceDownAttackIds ?? []).includes(card.id)) : faceDown;
        const adjustment = copyCandidate ? <FateCardCost base={copyCandidate.originalCost} current={copyCandidate.manaCost} /> : !committed ? costAdjustment(card.id, faceDown) : null;
        const powerBadge = powerAdjustment(card.id, isFaceDown, copyCandidate);
        const canToggleRiding = Boolean(ridingChoice && ridingCandidateIds.has(card.id) && (ridingSelected
            || (ridingSelection.length < 3 && ridingCost + ridingCardCost <= player.mana)));
        const selectable = handChoice ? handCandidate && (handSelected || handChoice.selectedIds.length < handChoice.maxSelections) : ridingChoice ? canToggleRiding : copyChoice ? isCopyCandidate : canSelect && (canSelectCard?.(card.id, faceDownMode) ?? true);
        const focusOnAboveBtn = aboveActions.length > 0;
        return (
            <div key={card.id} className="fd-runtime-card-shell group">
            {renderAboveOverlay({
                cancel: showAboveCancel ? {
                    ariaLabel: t('ui.copyChoice.cancel'),
                    onClick: () => onCancelTrigger?.(),
                } : undefined,
                actions: aboveActions,
                note: aboveNote,
                cardName: definition.name,
                accessory: autoControl,
                actionKey: 'ui.hand.attackAction',
                focusKey: `attack-${player.id}-${card.id}`,
                focusOnFirstAction: focusOnAboveBtn,
            })}
            <motion.button
                layout="position"
                layoutId={`fate-card-${card.id}`}
                key={card.id}
                type="button"
                className={`fd-runtime-card${requestedCardId === card.id ? ' is-requested' : ''}${isStaged ? ' is-staged' : ridingSelected || handSelected ? ' is-riding-selected' : isCopyCandidate || activeCandidate || (handChoice && selectable) ? ' is-copy-candidate' : !ridingChoice && !copyChoice && !handChoice && !activeCardChoice && aboveActions.length > 0 ? ' is-available' : ''}`}
                initial={{opacity: 0, y: 14}}
                animate={{opacity: 1, y: 0}}
                exit={{opacity: 0, y: -28}}
                transition={{duration: .2}}
                data-focus-card={focusOnAboveBtn ? undefined : `attack-${player.id}-${card.id}`}
                data-tutorial-id={`fate-card-${card.id}`}
                data-card-id={card.id}
                data-context-candidate={handChoice ? handCandidate : ridingChoice ? ridingCandidateIds.has(card.id) : activeCardChoice ? activeCandidate : undefined}
                data-card-zone={isStaged ? 'staged' : committed ? 'active' : 'hand'}
                onPointerDown={event=>touchInspection.handlePointerDown(event,card.id,{assetPath:definition.assetPath,name:definition.name})}
                onPointerMove={event=>touchInspection.handlePointerMove(event,card.id)}
                onPointerUp={()=>touchInspection.handlePointerUp(card.id)}
                onPointerCancel={()=>touchInspection.handlePointerUp(card.id)}
                aria-label={isCopyCandidate ? action : t('ui.hand.attackAction', { action, name: definition.name })}
                aria-pressed={handChoice ? handSelected : ridingChoice ? ridingSelected : undefined}
                onMouseEnter={() => {if ((isStaged || committed) && canUseHoverPreview()) onInspect(definition.assetPath, definition.name);}}
                onMouseLeave={() => {if (isStaged || committed) onDismissHoverInspection?.();}}
                onFocus={event => {if ((isStaged || committed) && canUseHoverPreview() && !shouldSuppressFocusPreview?.() && event.currentTarget.matches(':focus-visible')) onInspect(definition.assetPath, definition.name);}}
                onBlur={() => {if (isStaged || committed) onDismissHoverInspection?.();}}
                onContextMenu={event => {event.preventDefault(); onInspect(definition.assetPath, definition.name, true);}}
                onClick={() => {
                    if(touchInspection.shouldBlockClick(card.id))return;
                    if (activeCardChoice) {if(activeCandidate)activeCardChoice.onSelect(card.id);return;}
                    if (handChoice) { if (selectable) handChoice.onToggle(card.id); return; }
                    if (isCopyCandidate && copyChoice) { copyChoice.onSelectTarget(card.id); return; }
                    if (copyChoice) return;
                    if (ridingChoice) {
                        if (ridingCandidateIds.has(card.id) && (ridingSelected || canToggleRiding)) toggleRidingSelection(card.id);
                        else onReject?.(t(!ridingCandidateIds.has(card.id)?'feedback.ridingOnlyAttacks':ridingSelection.length>=3?'feedback.ridingMaximum':'error.notEnoughMana'));
                        return;
                    }
                    if (committed) {
                        onInspect(definition.assetPath, definition.name, true);
                    } else if (isStaged || selectable) {
                        onSelect(card.id, faceDownMode || undefined);
                    } else onRejectCard?.(card.id,faceDownMode);
                }}
                aria-disabled={activeCardChoice ? !activeCandidate : handChoice ? !selectable : ridingChoice ? !selectable : copyChoice ? !isCopyCandidate : !isStaged && !committed && !selectable}
            >
                <CardPreview previewRef={fateCardPreview(definition.assetPath)} title={definition.name} className="fd-runtime-card-art" style={{width: '100%'}}/>
                {(handSelected || ridingSelected) && <span className="fd-context-selection-check" aria-hidden="true">✓</span>}
                {adjustment}
                {powerBadge}
                {committed && !isFaceDown && player.waterAttackTypes?.[card.id] &&
                    <span className="fd-gate-traits">{t(player.waterAttackTypes[card.id] === '力量' ? 'ui.gate.strength' : 'ui.gate.agility')}</span>}
                {((player.faceDownAttackIds ?? []).includes(card.id) || (player.selectedFaceDownIds ?? []).includes(card.id)) && <span className="fd-face-down-label">{t('ui.hand.faceDown')}</span>}
            </motion.button>
            <CardInspectButton ariaLabel={t('ui.hand.enlargeCard',{name:definition.name})} sourceCardId={card.id} onInspect={()=>onInspect(definition.assetPath,definition.name,true)} buttonSize={inspectSize} variant="filled" className="fd-card-inspect"/>
            </div>
        );
    };

    const renderPlayed = (id: string) => {
        const card = player.hand.find(candidate => candidate.id === id);
        if (card) return renderAttack(card, player.selectedAttackIds.includes(id), player.activeAttackIds.includes(id));
        const skill = skills.find(item => item.skill.id === id);
        return skill ? renderSkill(skill, player.activeSkills.includes(id), player.selectedAttackIds.includes(id)) : null;
    };

    return (
        <div
            ref={surface}
            className="fd-runtime-hand-grid"
            data-selecting-cards={canSelect || Boolean(ridingChoice) || Boolean(handChoice)}
            data-tutorial-id="fate-hand" data-testid="fate-hand-zones"
            data-played-count={playedIds.length}
            data-riding-choice={ridingChoice ? 'true' : undefined}
            onFocusCapture={event => {
                const element = (event.target as HTMLElement).closest<HTMLElement>('[data-focus-card]');
                focusedCard.current = element?.dataset.focusCard ? {key: element.dataset.focusCard, element} : null;
            }}
            onBlurCapture={event => {
                if ((!event.relatedTarget && (event.target as HTMLElement).isConnected) || (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget as Node))) focusedCard.current = null;
            }}
        >
            <section className="fd-runtime-hand-zone fd-attack-hand-zone" aria-label={t('ui.hand.attackHand')}>
                <div className="fd-runtime-play-area" data-testid="fate-play-area">
                    {playedActions && <div className="fd-play-choice-heading" data-detached={detachPlayedActions}>{playedActions}</div>}
                    <div className="fd-play-summary" data-testid="fate-play-summary">
                        {!staged && (playedThisRound > 0 || player.normalAttackPlayed) && <span>{t('ui.hand.played')} · {playedThisRound}</span>}
                        {(showSelectionMode || showPower) && <div className="fd-play-summary-heading">
                            {showSelectionMode && <button type="button" className="fd-hand-mode" aria-label={t('ui.hand.selectionMode')} aria-pressed={faceDownMode} onClick={() => setFaceDownState(previous => ({scope: interactionScope, value: !(previous.scope === interactionScope && previous.value)}))}>{faceDownMode ? t('ui.hand.faceDownSelection') : t('ui.hand.faceUpSelection')}</button>}
                            {showPower && <strong className="fd-play-power">{staged ? t('ui.hand.expectedTotalPower') : t('ui.hand.totalPower')} {power}</strong>}
                        </div>}
                    </div>
                    <div className="fd-runtime-card-row fd-hand-parallel fd-played-cards" data-testid="fate-played-cards" data-context-selection={Boolean(activeCardChoice)} data-dense={playedIds.length > 4 ? 'true' : undefined} style={{'--card-count': Math.max(1, playedIds.length)} as CSSProperties}>
                        {playedIds.map(renderPlayed)}
                    </div>
                </div>
                <div className="fd-runtime-card-row fd-hand-parallel fd-attack-cards" data-testid="fate-domination-hand" style={{'--card-count': Math.max(1, zones.available.length)} as CSSProperties}>
                    {zones.available.map(card => renderAttack(card))}
                    {!zones.available.length && <span className="fd-runtime-empty-hand">{t('ui.hand.noAttackCards')}</span>}
                </div>
            </section>
            <section data-tutorial-id="fate-skills" className="fd-runtime-hand-zone fd-skill-hand-zone" aria-label={t('ui.hand.skillCards')}>
                <div className="fd-runtime-card-row fd-hand-parallel fd-skill-cards" style={{'--card-count': Math.max(3, skills.length)} as CSSProperties}>
                    {skills.map(item=><div key={item.skill.id} className="fd-skill-slot" data-skill-slot={item.skill.id}>{readySkillIds.has(item.skill.id)?renderSkill(item):null}</div>)}
                    {Array.from({length:Math.max(0,3-skills.length)},(_,index)=><div key={`empty-${index}`} className="fd-skill-slot" aria-hidden="true"/>)}
                </div>
            </section>
        </div>
    );
}
