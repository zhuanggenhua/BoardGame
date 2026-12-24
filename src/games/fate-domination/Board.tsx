import { FateContextActionBar } from './ui/FateContextActionBar';
import { useTutorialBridge } from '../../contexts/TutorialContext';
import { FateTutorialUiBridge, type FateInspectionSource } from './ui/FateTutorialUiBridge';
import { fateTutorialAllows, fateTutorialExpected } from './ui/tutorialContract';
import { fateTutorialAbilitySource, presentFateTutorial } from './ui/tutorialPresentation';
import { FateIdentitySetup } from './ui/FateIdentitySetup';
import { FateFgoEffects } from './ui/FateFgoEffects';
import { FateOpponentCardSpotlight } from './ui/FateOpponentCardSpotlight';
import { FateBattlePresentation } from './ui/FateBattlePresentation';
import { useFateBattlePresentation } from './ui/useFateBattlePresentation';
import { UI_Z_INDEX } from '../../core/ui/zIndex';
import { useFateDeploymentInteraction } from './ui/useFateDeploymentInteraction';
import {useFateMapDrag} from './ui/useFateMapDrag';
import {useToast} from '../../contexts/ToastContext';
import {fateTokenAsset} from './ui/identityArtwork';
import {OptimizedImage} from '../../components/common/media/OptimizedImage';
import {useFateAttackDraft} from './ui/useFateAttackDraft';
import { FatePostBattleChoice } from './ui/FatePostBattleChoice';
import { FateArtOfDeathChoice } from './ui/FateArtOfDeathChoice';
import { FateCreatorChoice } from './ui/FateCreatorChoice';
import { BLACK_MUD_SOURCE } from './domain/blackMudChoice';
import { isFateArtOfDeathChoice } from './domain/artOfDeathChoice';
import { capFateMana } from './domain/rules';
import { canPayFateMana } from './domain/mana';
import { fateKaynethDeployment } from './domain/deployment';
import { resolveFateAttack } from './domain/attackSelection';
import { fateBattleOpponents } from './domain/battleAwards';
import { isFateBasicAttackDefinition } from './domain/ridingChoice';
import { projectFatePlayedCards } from './domain/playerView';
import { FateEndgame } from './ui/FateEndgame';
import { useEndgame } from '../../hooks/game/useEndgame';
import { isFateAngraDiscardChoice, isFateAngraStealChoice, isFatePostBattleChoice, isFateZoukenDrainChoice } from './domain/postBattleChoice';
import { FateZoukenDrainChoice } from './ui/FateZoukenDrainChoice';
import { isFateRidingChoice } from './domain/ridingChoice';
import { isFateArmyChoice } from './domain/armyChoice';
import { isBabylonGate } from './domain/attackSelection';
import { FateCasterChoice, type CasterIntent } from './ui/FateCasterChoice';
import { FateGateChoice } from './ui/FateGateChoice';
import { FateArmyChoice } from './ui/FateArmyChoice';
import { canTriggerFateCopySkill, fateCopyCandidates } from './domain/copyEffects';
import { isFateChariotChoice } from './domain/chariotChoice';
import { fateChariotTargets } from './domain/chariotEvents';
import { FateChariotChoice } from './ui/FateChariotChoice';
import { isFateInvestigationChoice } from './domain/investigationChoice';
import { fateBattlefieldSkillIds, isFateFieldAttackChoice } from './domain/battlefieldAttacks';
import { FateInvestigationChoice } from './ui/FateInvestigationChoice';
import { isFateGrimoireChoice } from './domain/tokiomiGrimoireChoice';
import { FateRinGems } from './ui/FateRinGems';
import { validateFateRinGem } from './domain/rinGem';
import { fateTokiomiMeterSlots, fateTokiomiSwordCards, validateFateTokiomiItem } from './domain/tokiomiItems';
import { FateGrimoireChoice, FateTokiomiItems } from './ui/FateTokiomiItems';
import { visibleFateCardPower, visibleFatePower } from './domain/playerView';
import {CardPreview} from '../../components/common/media/CardPreview';
import {fateCardPreview} from './data/cardArtwork';
import './ui/identityArtwork';
import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Flame, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { GameBoardProps } from '../../engine/transport/protocol';
import type { MatchState } from '../../engine/types';
import { UndoProvider } from '../../contexts/UndoContext';
import { FATE_SERVANT_BY_ID } from './data';
import type { FateDominationCommandMap, FateDominationCommand, FateDominationCore, LocationId } from './domain';
import { calculateFatePower } from './domain/power';
import { validate } from './domain/commands';
import { fateLateClimax } from './domain/environmentRules';
import {resolveFateAbilityDefinition,resolveFatePlayerAbility} from './domain/abilityRegistry';
import {projectFateSkillCards} from './domain/playerView';
import {fateAttackManaCost, fateNormalAttackRange, hasLegalFateNormalPlay, selectedFateAttackCost} from './domain/attackSelection';
import {useFateMovementInteraction} from './ui/useFateMovementInteraction';
import { FateMapSurface } from './ui/FateMapSurface';
import { FateHandSurface, type FateSkillCardView } from './ui/FateHandSurface';
import { FatePlayerDetail } from './ui/FatePlayerDetail';
import { FateCommandSpellChoice } from './ui/FateCommandSpellChoice';
import { useFateAbilityFeedback } from './ui/useFateAbilityFeedback';
import { FateSelfDock } from './ui/FateSelfDock';
import {FateDiscardInspection} from './ui/FateDiscardInspection';
import { FatePlayerRail } from './ui/FatePlayerRail';
import { projectFateOpponentCards, servantSkillsFor } from './ui/playerPresentation';
import './ui/runtime-table.css';
import { resolveFateLayerIsolation } from './ui/layerIsolation';
import { effectiveFateDraftPool, fateIdentityTaken } from './domain/setup';
import { playDeniedSound, useGameAudio } from '../../lib/audio/useGameAudio';
import { FATE_DOMINATION_AUDIO_CONFIG } from './audio.config';
type Props = GameBoardProps<FateDominationCore, FateDominationCommandMap>;
type Inspection = {
    asset: string;
    name: string;
    pinned: boolean;
    source: FateInspectionSource;
};
export const FateDominationBoard: React.FC<Props> = ({ G, dispatch, playerID, matchData, isMultiplayer, isConnected, reset }) => {
    const { t, i18n } = useTranslation('game-fate-domination');
    const actorId = playerID ?? (isMultiplayer ? null : G.core.currentPlayerId);
    useGameAudio({ gameId: 'fate-domination', config: FATE_DOMINATION_AUDIO_CONFIG, G: G.core, ctx: { playerId: actorId }, eventEntries: G.sys.eventStream.entries });
    const expectedTutorialCommand = fateTutorialExpected(G.sys.tutorial);
    const {warning}=useToast();
    const reject=(reason:string)=>{ playDeniedSound(); warning(reason,undefined,{dedupeKey:`fate-input:${reason}`}); };
    const rejectTutorial=()=>reject(expectedTutorialCommand?.type==='DEPLOY_MASTER'?t('feedback.tutorialDeployment',{location:G.core.battlefield[expectedTutorialCommand.payload.locationId as LocationId]?.label}):t('feedback.tutorialTarget'));
    const send = (type: string, payload: unknown) => {
        if (!fateTutorialAllows(G.sys.tutorial,type,payload)){rejectTutorial();return false;}
        if(isMultiplayer&&isConnected===false){reject(t('feedback.offline'));return false;}
        (dispatch as (type: string, payload: unknown) => void)(type, payload);
        return true;
    };
    const attackDraft = useFateAttackDraft(G,actorId,send,!isMultiplayer || isConnected!==false);
    const core = attackDraft.state.core;
    const { overlayProps: endgameProps } = useEndgame({ result: G.sys.gameover, playerID: isMultiplayer ? playerID : null, reset, matchData, isMultiplayer });
    const postBattleChoice = isFatePostBattleChoice(G.sys.interaction.current) ? G.sys.interaction.current : undefined;
    const zoukenDrainChoice = isFateZoukenDrainChoice(G.sys.interaction.current) ? G.sys.interaction.current : undefined;
    const artOfDeathChoice = isFateArtOfDeathChoice(G.sys.interaction.current) ? G.sys.interaction.current : undefined;
    const ridingChoice = isFateRidingChoice(G.sys.interaction.current) ? G.sys.interaction.current : undefined;
    const armyChoice = isFateArmyChoice(G.sys.interaction.current) ? G.sys.interaction.current : undefined;
    const chariotChoice = isFateChariotChoice(G.sys.interaction.current) ? G.sys.interaction.current : undefined;
    const investigationChoice = isFateInvestigationChoice(G.sys.interaction.current) ? G.sys.interaction.current : undefined;
    const grimoireChoice = isFateGrimoireChoice(G.sys.interaction.current) ? G.sys.interaction.current : undefined;
    const ownGrimoireHandChoice = grimoireChoice?.playerId === actorId && grimoireChoice.data.fateContext.stage !== 'search' ? grimoireChoice : undefined;
    const [handRequestDraft,setHandRequestDraft] = useState<{scope:string;ids:string[]}>({scope:'',ids:[]});
    const fieldChoice = isFateFieldAttackChoice(G.sys.interaction.current) ? G.sys.interaction.current : undefined;
    const [rinDraft, setRinDraft] = useState<{scope:string;ids:string[]} | null>(null);
    const [swordDraft, setSwordDraft] = useState<{scope:string;ownerId:string} | null>(null);
    const [meterDraft, setMeterDraft] = useState<{scope:string;ownerId:string} | null>(null);
    const rinScope = JSON.stringify([actorId, core.currentPlayerId, core.phase, core.round, G.sys.undo.rollbackRevision]);
    const ruleInteractionBlocked=Boolean(G.sys.interaction.current || G.sys.interaction.queue.length);
    const rinChoosing = Boolean(rinDraft && rinDraft.scope === rinScope && !ruleInteractionBlocked);
    const swordChoosing = Boolean(swordDraft && swordDraft.scope === rinScope && !ruleInteractionBlocked);
    const meterChoosing = Boolean(meterDraft && meterDraft.scope === rinScope && !ruleInteractionBlocked);
    const [strikeDraft,setStrikeDraft] = useState<{scope:string;skillId:string;powerCardId?:string} | null>(null);
    const strike = strikeDraft?.scope === rinScope && !ruleInteractionBlocked ? strikeDraft : null;
    const interactionBlocked=ruleInteractionBlocked || Boolean(strike) || rinChoosing || swordChoosing || meterChoosing;
    const actor = actorId ? core.players[actorId] : undefined;
    const previousEliminatedRef = React.useRef(Boolean(actor?.eliminated));
    React.useEffect(() => {
        const eliminated = Boolean(actor?.eliminated);
        if (eliminated && !previousEliminatedRef.current) {
            warning(t('error.playerEliminated'), undefined, { dedupeKey: `fate-eliminated:${actorId}` });
        }
        previousEliminatedRef.current = eliminated;
    }, [actor?.eliminated, actorId, t, warning]);
    const rinCandidates = actor ? actor.hand.filter(card => !actor.activeAttackIds.includes(card.id) && !actor.selectedAttackIds.includes(card.id)).map(card => card.id) : [];
    const rinIds = rinChoosing ? rinDraft!.ids : [];
    const current = Boolean(actor && actorId === core.currentPlayerId);
    const playedCardCount = actor ? new Set([...actor.activeAttackIds, ...actor.activeSkills, ...actor.selectedAttackIds]).size : 0;
    useFateAbilityFeedback(core, actorId, G.sys?.eventStream?.entries);
    const [selectedSeat, setSelectedSeat] = useState<string | null>(null);
    const [removeBurn, setRemoveBurn] = useState(false);
    const [creatorSkill, setCreatorSkill] = useState<string | null>(null);
    const publicCardsOpen = Boolean(selectedSeat && projectFateOpponentCards(core.players[selectedSeat], actorId));
    const [detail, setDetail] = useState<string | null>(null);
    const [masterAbilityTip,setMasterAbilityTip]=useState(false);
    const [inspection, setInspection] = useState<Inspection | null>(null);
    const [fgoBattleAnchors, setFgoBattleAnchors] = useState<Partial<Record<LocationId, HTMLDivElement>>>({});
    const [fgoPlayback, setFgoPlayback] = useState<{ playing: boolean; locationId: LocationId | 'noble' | null }>({
        playing: false,
        locationId: null,
    });
    const fgoAnimationPlaying = fgoPlayback.playing;
    const handleFgoPlaybackChange = React.useCallback((playing: boolean, locationId: LocationId | 'noble' | null = null) => {
        setFgoPlayback({ playing, locationId });
    }, []);
    const registerFgoBattleAnchor = React.useCallback((locationId: LocationId, element: HTMLDivElement | null) => {
        setFgoBattleAnchors(current => current[locationId] === element ? current : { ...current, [locationId]: element ?? undefined });
    }, []);
    const battlePresentation = useFateBattlePresentation(G, {
        fgoAnimationPlaying,
        fgoActiveLocationId: fgoPlayback.locationId,
        enabled: !G.sys.tutorial.active && !resolveFateLayerIsolation()?.hideModal,
    });
    const displayCore = battlePresentation.displayCore;
    const directScorePulse = React.useMemo(() => {
        const entry = [...(G.sys.eventStream.entries ?? [])].reverse().find(item =>
            item.event.type === 'FATE_BATTLE_SCORE_ADJUSTED'
            || (item.event.type === 'FATE_ART_OF_DEATH_RESOLVED' && (item.event.payload as { choice?: string }).choice === 'score')
            || (item.event.type === 'FATE_ANGRA_CURSE_RESOLVED' && (item.event.payload as { amount?: number; winnerPlayerId?: string }).amount && (item.event.payload as { winnerPlayerId?: string }).winnerPlayerId)
            || (item.event.type === 'FATE_BLACK_MUD_RESOLVED' && (item.event.payload as { use?: boolean }).use),
        );
        if (!entry) return { changes: null, key: null, source: null };
        const changes = entry.event.type === 'FATE_BLACK_MUD_RESOLVED'
            ? [{ playerId: (entry.event.payload as { playerId: string }).playerId, amount: 2 }]
            : entry.event.type === 'FATE_ART_OF_DEATH_RESOLVED'
                ? [{ playerId: (entry.event.payload as { playerId: string; amount: number }).playerId,
                    amount: (entry.event.payload as { amount: number }).amount }]
                : entry.event.type === 'FATE_ANGRA_CURSE_RESOLVED'
                    ? (() => {
                        const payload = entry.event.payload as { playerId: string; winnerPlayerId: string; amount: number };
                        return [{ playerId: payload.playerId, amount: payload.amount }, { playerId: payload.winnerPlayerId, amount: -payload.amount }];
                    })()
                    : (entry.event.payload as { changes: Array<{ playerId: string; amount: number }> }).changes;
        const projected = Object.fromEntries(changes.map(change => {
            const total = core.players[change.playerId]?.victoryPoints ?? 0;
            return [change.playerId, { previousTotal: total - change.amount, locationDelta: 0, adjustmentDelta: change.amount, delta: change.amount, total }];
        }));
        return { changes: projected, key: entry.id, source: entry.event.type === 'FATE_BLACK_MUD_RESOLVED' ? BLACK_MUD_SOURCE : null };
    }, [G.sys.eventStream.entries, core.players]);
    const currentChoice = G.sys.interaction.current;
    const angraDiscard = !battlePresentation.active && isFateAngraDiscardChoice(currentChoice) ? currentChoice : undefined;
    const angraSteal = !battlePresentation.active && isFateAngraStealChoice(currentChoice) ? currentChoice : undefined;
    const angraChoice = angraDiscard ?? angraSteal;
    const ownAngra = angraChoice?.playerId === actorId ? angraChoice : undefined;
    const ownAngraDiscard = angraDiscard?.playerId === actorId ? angraDiscard : undefined;
    const ownAngraSteal = angraSteal?.playerId === actorId ? angraSteal : undefined;
    const handRequest = ownAngraDiscard ?? ownGrimoireHandChoice;
    const handRequestScope = `${handRequest?.id ?? ''}:${G.sys.undo.rollbackRevision ?? 0}`;
    const handRequestIds = handRequestDraft.scope === handRequestScope ? handRequestDraft.ids : [];
    const handRequestCount = ownAngraDiscard?.data.multi?.max ?? (ownGrimoireHandChoice?.data.fateContext.stage === 'discard' ? 2 : 1);
    const angraTargetIds = ownAngraSteal?.data.options
        .filter(option => !option.disabled && option.id.startsWith('winner:'))
        .map(option => option.id.slice('winner:'.length));
    const movement = useFateMovementInteraction(attackDraft.state, actorId);
    const deployment = useFateDeploymentInteraction(attackDraft.state, actorId);
    const [usingSeal, setUsingSeal] = useState(false);
    const [pile, setPile] = useState<'deck' | 'discard' | null>(null);
    const [ridingSelectionCount,setRidingSelectionCount]=useState(0);
    const [chariotIntent,setChariotIntent]=useState<string|null>(null);
    const [investigationIntent,setInvestigationIntent]=useState<string|null>(null);
    const [copyIntent,setCopyIntent]=useState<string|null>(null);
    const [timeControlIntent,setTimeControlIntent]=useState<string|null>(null);
    const [quadrupleClosed,setQuadrupleClosed]=useState<string|null>(null);
    const [quadrupleIntent,setQuadrupleIntent]=useState<string|null>(null);
    const allowHoverInspection = !movement.intent && !chariotIntent && !investigationIntent && !copyIntent && !usingSeal && !interactionBlocked;
    const [ridingDraft,setRidingDraft]=useState<{scope:string; ids:string[]}>({scope:'',ids:[]});
    const ridingScope = `${ridingChoice?.id ?? ''}:${G.sys.undo.rollbackRevision ?? 0}`;
    const onRidingSelectionChange=React.useCallback((ids:string[])=>setRidingDraft({scope:ridingScope,ids}),[ridingScope]);
    const ridingIds = ridingDraft.scope === ridingScope ? ridingDraft.ids : [];
    const ridingCost = actor ? ridingIds.reduce((sum,id)=>sum+(fateAttackManaCost(actor,id) ?? Infinity),0) : Infinity;
    const ownRidingChoice = Boolean(ridingChoice && ridingChoice.playerId === actorId);
    React.useEffect(() => {
        if (!allowHoverInspection) setInspection(current => current && !current.pinned ? null : current);
    }, [allowHoverInspection]);
    const tutorialDisplay = React.useMemo(() => presentFateTutorial(G.sys.tutorial, {
        inspection: inspection?.pinned ? inspection : null, detail, masterAbilityTip, viewerId:actorId, detailEliminated: Boolean(detail && core.players[detail]?.eliminated), seal: usingSeal, discard: pile === 'discard' && Boolean(actor?.discard.length), deck: pile === 'deck',
        movement: Boolean(movement.intent), postBattle:Boolean(postBattleChoice), chariotChoice: Boolean(chariotChoice && chariotChoice.playerId === actorId), chariotSelecting:Boolean(chariotIntent), attackStaged:Boolean(actor?.selectedAttackIds.length), ridingSelectionCount, publicCards:publicCardsOpen, animationPlaying:fgoAnimationPlaying,
        identity: core.phase === 'preparation' && core.round === 1 && Boolean(actorId && !(core.phaseCompletedPlayerIds ?? []).includes(actorId)),
    }), [G.sys.tutorial, inspection, detail, masterAbilityTip, core.players, usingSeal, pile, actor?.discard.length, actor?.selectedAttackIds.length, movement.intent, postBattleChoice, chariotChoice?.playerId, chariotIntent, ridingSelectionCount, publicCardsOpen, fgoAnimationPlaying, core.phase, core.round, actorId, core.phaseCompletedPlayerIds]);
    useTutorialBridge(tutorialDisplay, dispatch as (type: string, payload?: unknown) => void, `${G.sys.eventStream.nextId}:${G.sys.undo.rollbackRevision ?? 0}:${tutorialDisplay.step?.highlightTarget}:${tutorialDisplay.step?.content}`, undefined, G);
    React.useEffect(() => {
        setUsingSeal(false);
        // 固定卡牌检视属于玩家主动阅读状态；对手行动、回合切换或同步不能替玩家关闭。
        setInspection(current => current?.pinned ? current : null);
        setDetail(null);
        setPile(null);
        if (G.sys.tutorial.active) setSelectedSeat(null);
    }, [actorId, core.currentPlayerId, core.phase, G.sys.interaction.current?.id, G.sys.tutorial.active ? `${G.sys.tutorial.step?.id}:${G.sys.undo.rollbackRevision}` : undefined]);
    React.useEffect(()=>setChariotIntent(null),[actorId,core.currentPlayerId,core.phase,G.sys.interaction.current?.id,G.sys.undo.rollbackRevision]);
    React.useEffect(()=>setInvestigationIntent(null),[actorId,core.currentPlayerId,core.phase,G.sys.interaction.current?.id,G.sys.undo.rollbackRevision]);
    React.useEffect(()=>setCopyIntent(null),[actorId,core.currentPlayerId,core.phase,G.sys.interaction.current?.id,G.sys.undo.rollbackRevision]);
    React.useEffect(()=>setTimeControlIntent(null),[actorId,core.currentPlayerId,core.phase,G.sys.interaction.current?.id,G.sys.undo.rollbackRevision]);
    React.useEffect(()=>setQuadrupleIntent(null),[actorId,core.currentPlayerId,core.phase,G.sys.interaction.current?.id,G.sys.undo.rollbackRevision]);
    React.useEffect(()=>setRinDraft(null),[rinScope,ruleInteractionBlocked]);
    React.useEffect(()=>setSwordDraft(null),[rinScope,ruleInteractionBlocked]);
    React.useEffect(()=>setMeterDraft(null),[rinScope,ruleInteractionBlocked]);
    const inspectionSource = React.useRef<HTMLElement | null>(null);
    const inspectionBackdropPress = React.useRef(false);
    const inspectionCloseButton = React.useRef<HTMLButtonElement>(null);
    const restoreInspectionFocus = React.useRef(false);
    const suppressRestoredFocusPreview = React.useRef(false);
    const inspect = (asset: string, name: string, pinned = true, source: FateInspectionSource = 'hand') => {
        if (!pinned && !allowHoverInspection) return;
        inspectionBackdropPress.current = false;
        if (pinned) inspectionSource.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        setInspection({ asset, name, pinned, source });
    };
    const dismissHoverInspection = () => setInspection(current => current && !current.pinned ? null : current);
    const dismissInspection = () => {
        if (inspection?.pinned) restoreInspectionFocus.current = true;
        setInspection(null);
    };
    React.useLayoutEffect(() => {
        if (inspection?.pinned) {
            inspectionCloseButton.current?.focus({preventScroll:true});
            return;
        }
        if (!inspection && restoreInspectionFocus.current) {
            restoreInspectionFocus.current = false;
            suppressRestoredFocusPreview.current = true;
            try { inspectionSource.current?.focus({preventScroll:true}); }
            finally { suppressRestoredFocusPreview.current = false; }
        }
    }, [inspection]);
    React.useEffect(() => {
        if (!inspection) return;
        const closeOnEscape = (event: KeyboardEvent) => {
            if (event.key !== 'Escape') return;
            event.preventDefault(); event.stopPropagation(); dismissInspection();
        };
        window.addEventListener('keydown', closeOnEscape, true);
        return () => window.removeEventListener('keydown', closeOnEscape, true);
    }, [inspection]);
    const nameFor = (id: string) => matchData?.find(item => String(item.id) === id)?.name ?? `玩家 ${Number(id) + 1}`;
    const chariotTargets=(id:string,sourceId:string)=>fateChariotTargets(core,id).filter(targetCardId=>validate(attackDraft.state,{type:'PLAY_SKILL',playerId:id,payload:{skillId:sourceId,targetCardId}}).valid);
    const investigationTargets=(id:string,sourceId:string)=>core.playerIds.filter(targetPlayerId=>validate(attackDraft.state,{type:'PLAY_SKILL',playerId:id,payload:{skillId:sourceId,targetPlayerId}}).valid);
    const quadrupleChoices=(id:string,sourceId:string)=>{
        const player=core.players[id];
        return [...player.activeAttackIds,...player.activeSkills].flatMap(closedId=>player.hand.flatMap(card=>{
            const payload={skillId:sourceId,targetCardId:closedId,replacementCardId:card.id};
            if(!validate(attackDraft.state,{type:'PLAY_SKILL',playerId:id,payload}).valid)return [];
            return [{closedId,originId:card.id,closedName:resolveFateAttack(player,closedId,core.ruleState?.copies)?.definition.name ?? closedId}];
        }));
    };
    const quadruplePairs = quadrupleIntent && actorId ? quadrupleChoices(actorId,quadrupleIntent) : [];
    const quadrupleDirect = Boolean(quadrupleIntent && quadruplePairs.every(pair => quadruplePairs.filter(other=>other.closedId===pair.closedId).length===1));
    const copyCandidates = copyIntent && actorId
        ? fateCopyCandidates(core, actorId, copyIntent).filter(candidate => fateTutorialAllows(G.sys.tutorial, 'PLAY_SKILL', { skillId: copyIntent, targetCardId: candidate.cardId }))
        : [];
    const copyCandidateMap = React.useMemo(() => new Map(copyCandidates.map(candidate => [candidate.cardId, candidate])), [copyCandidates]);
    const selectCopyTarget = (targetCardId: string) => {
        if (!copyIntent || !actorId) return;
        const payload = { skillId: copyIntent, targetCardId };
        const result = validate(attackDraft.state, { type: 'PLAY_SKILL', playerId: actorId, payload });
        if (!result.valid) {
            reject(t(`error.${result.error}`, { defaultValue: t('feedback.unavailable') }));
            return;
        }
        if (send('PLAY_SKILL', payload)) setCopyIntent(null);
    };
    const [casterIntent,setCasterIntent] = useState<CasterIntent | null>(null);
    const casterOpen = casterIntent && actor && actorId === core.currentPlayerId && !interactionBlocked
        && core.phase === 'action' && actor.activeSkills.includes(casterIntent.skillId);
    if (casterIntent && !casterOpen) setCasterIntent(null);
    const strikeCards = (playerId:string, skillId:string) => core.players[playerId].hand.filter(card =>
        validate(attackDraft.state,{type:'PLAY_SKILL',playerId,payload:{skillId,powerCardId:card.id}}).valid).map(card=>card.id);
    const strikeIds = strike && actorId ? strikeCards(actorId,strike.skillId) : [];
    const powerCardId = strike?.powerCardId;
    const strikeValid = Boolean(strike && strikeIds.length && (!powerCardId || strikeIds.includes(powerCardId)));
    React.useEffect(()=>{if (strikeDraft && !strikeValid) setStrikeDraft(null);},[strikeDraft,strikeValid]);
    const strikeTargets = strike && actorId && powerCardId && strikeValid ? fateBattleOpponents(core,actorId).flatMap(ownerId=>{
        const owner = core.players[ownerId];
        const visible = owner.publicView?.playedCards ?? projectFatePlayedCards(owner,actorId);
        return visible.flatMap(instance=>{
            if (instance.definitionId === 'hidden') return [];
            const card = resolveFateAttack({...owner,hand:visible},instance.id);
            if (card?.kind !== 'hand' || !isFateBasicAttackDefinition(card.definition)) return [];
            return [{id:instance.id,name:card.definition.name,asset:card.definition.assetPath,ownerId}];
        });
    }) : [];
    const finishStrike = (targetCardId?:string) => {
        if (!strike || !strikeValid || !actorId || !powerCardId) return;
        if (targetCardId && !strikeTargets.some(card=>card.id===targetCardId)) return;
        const payload = {skillId:strike.skillId,powerCardId,...(targetCardId ? {targetCardId} : {})};
        if (send('PLAY_SKILL',payload)) setStrikeDraft(null);
    };
    const abilityAvailable = (id: string, sourceId: string) => {
        if (interactionBlocked || quadrupleIntent || id !== actorId) return false;
        if (validate(attackDraft.state,{type:'PLAY_SKILL',playerId:id,payload:{skillId:sourceId,playMercury:true}}).valid) return true;
        const effects = resolveFatePlayerAbility(core, id, sourceId)?.effects;
        if (effects?.some(effect => effect.type === 'sasaki-first-strike')) return strikeCards(id,sourceId).length > 0;
        if (effects?.some(effect => effect.type === 'gilles-water')) return validate(attackDraft.state, {type:'PLAY_SKILL',playerId:id,payload:{skillId:sourceId,waterCards:[]}}).valid;
        if (effects?.some(effect => effect.type === 'rule-breaker')) return investigationTargets(id, sourceId).length > 0;
        if (effects?.some(effect => effect.type === 'time-control')) return core.players[id].hand.some(card=>validate(attackDraft.state,{type:'PLAY_SKILL',playerId:id,payload:{skillId:sourceId,targetCardId:card.id}}).valid);
        if (effects?.some(effect => effect.type === 'quadruple-speed')) return quadrupleChoices(id,sourceId).length>0;
        if (effects?.some(effect => effect.type === 'zouken-creator')) return validate(attackDraft.state, { type: 'PLAY_SKILL', playerId: id, payload: { skillId: sourceId, amount: 1 } }).valid;
        if (effects?.some(effect => effect.type === 'copy-proxy')) return canTriggerFateCopySkill(core, id, sourceId);
        if (effects?.some(effect => effect.type === 'replace-event')) return chariotTargets(id, sourceId).length > 0;
        if (effects?.some(effect => effect.type === 'investigate-hand' || effect.type === 'origin-bullet')) return investigationTargets(id, sourceId).length > 0;
        if (effects?.some(effect => effect.type === 'movement')) return movement.legalTargets({ kind: 'skill', skillId: sourceId }).length > 0;
        return validate(attackDraft.state, { type: 'PLAY_SKILL', playerId: id, payload: { skillId: sourceId } }).valid;
    };
    const roseActions = (id: string, skillId: string) => {
        if (skillId.split(':')[0] !== 'sc_diarmuid_2') return undefined;
        if (id !== actorId || interactionBlocked || quadrupleIntent) return [];
        const exchange = { skillId, abilityMode: 'yellow-rose' as const };
        const actions = [];
        if (validate(attackDraft.state, {type:'PLAY_SKILL', playerId:id, payload:{skillId}}).valid) {
            actions.push({id:skillId, label:t('ui.hand.actions.suppress')});
        }
        if (validate(attackDraft.state, {type:'PLAY_SKILL', playerId:id, payload:exchange}).valid) {
            actions.push({id:exchange.abilityMode, label:t('ui.hand.actions.exchangeRose'), onActivate:() => {
                setInspection(null);
                setDetail(null);
                send('PLAY_SKILL', exchange);
            }});
        }
        return actions;
    };
    const activateAbility = (skillId: string) => {
        if (!actorId) return;
        if(skillId===timeControlIntent){setTimeControlIntent(null);return;}
        if(skillId===quadrupleIntent){setQuadrupleIntent(null);setQuadrupleClosed(null);return;}
        if(!abilityAvailable(actorId,skillId)){rejectCard(skillId,false,true);return;}
        if (skillId === BLACK_MUD_SOURCE) { send('PLAY_SKILL', { skillId }); return; }
        if(validate(attackDraft.state,{type:'PLAY_SKILL',playerId:actorId,payload:{skillId,playMercury:true}}).valid){send('PLAY_SKILL',{skillId,playMercury:true});return;}
        if(G.sys.tutorial.active&&(expectedTutorialCommand?.type!=='PLAY_SKILL'||expectedTutorialCommand.payload.skillId!==skillId)){rejectTutorial();return;}
        setInspection(null);
        setDetail(null);
        const ability = resolveFatePlayerAbility(core, actorId, skillId);
        if (ability?.effects.some(effect=>effect.type==='sasaki-first-strike')) {
            movement.cancel(); setCopyIntent(null); setChariotIntent(null); setInvestigationIntent(null);
            setTimeControlIntent(null); setStrikeDraft({scope:rinScope,skillId});
            return;
        }
        const caster = ability?.effects.find(effect => effect.type === 'gilles-water' || effect.type === 'rule-breaker');
        if (caster) {
            movement.cancel();setCopyIntent(null);setChariotIntent(null);setInvestigationIntent(null);
            setCasterIntent({skillId,kind:caster.type});
        } else if (ability?.effects.some(effect => effect.type === 'quadruple-speed')) {
            movement.cancel();setCopyIntent(null);setChariotIntent(null);setInvestigationIntent(null);setTimeControlIntent(null);setQuadrupleClosed(null);setQuadrupleIntent(skillId);
        } else if (ability?.effects.some(effect => effect.type === 'time-control')) {
            movement.cancel();setCopyIntent(null);setChariotIntent(null);setInvestigationIntent(null);setTimeControlIntent(previous=>previous===skillId?null:skillId);
        } else if (ability?.effects.some(effect => effect.type === 'zouken-creator')) {
            setCreatorSkill(skillId);
        } else if (ability?.effects.some(effect => effect.type === 'copy-proxy')) {
            movement.cancel();setChariotIntent(null);setInvestigationIntent(null);setCopyIntent(previous=>previous===skillId?null:skillId);
        } else if (ability?.effects.some(effect => effect.type === 'investigate-hand' || effect.type === 'origin-bullet')) {
            movement.cancel();setChariotIntent(null);setCopyIntent(null);setSelectedSeat(null);setInvestigationIntent(previous=>previous===skillId?null:skillId);
        } else if (ability?.effects.some(effect => effect.type === 'replace-event')) {
            setInvestigationIntent(null);setCopyIntent(null);
            movement.cancel();setChariotIntent(previous=>previous===skillId?null:skillId);
        } else if (ability?.effects.some(effect => effect.type === 'riding')) {
            setInvestigationIntent(null);
            setChariotIntent(null);setCopyIntent(null);
            movement.cancel();
            send('PLAY_SKILL', {skillId});
        } else if (ability?.effects.some(effect => effect.type === 'movement')) {
            setInvestigationIntent(null);
            setChariotIntent(null);setCopyIntent(null);
            movement.begin({kind:'skill',skillId});
        } else {
            setInvestigationIntent(null);
            setChariotIntent(null);setCopyIntent(null);
            movement.cancel();
            send('PLAY_SKILL', {skillId});
        }
    };
    const skillCards = (id: string): FateSkillCardView[] => {
        const player = core.players[id];
        const servant = FATE_SERVANT_BY_ID[player.servantId];
        if (id !== actorId) return projectFateSkillCards(player, actorId).map((card,index)=>({
            skill:{id:card?.id??`hidden-${index}`,name:card?.name??'暗置技能'},
            assetPath:card?.assetPath??'fate-domination/backs/skill',available:false,abilityAvailable:false,
        }));
        const placed = fateBattlefieldSkillIds(core, id);
        const normal = servantSkillsFor(player).filter(({ skill }) => !placed.includes(skill.id)).map(({ skill, index }) => ({ skill, assetPath: servant.skillAssetPaths[index],
            available: id===actorId && attackDraft.canSelect(skill.id),
            abilityActions: roseActions(id, skill.id), abilityAvailable: abilityAvailable(id,skill.id) }));
        const projected = player.skills.find(skill => ['kanshou-bakuya', 'fireball'].includes(skill.id.split(':')[0]));
        return projected ? [...normal, { skill: projected, assetPath: `fate-domination/master-components/${player.masterId}/${projected.id.split(':')[0]}`, available: attackDraft.canSelect(projected.id), abilityAvailable: abilityAvailable(id, projected.id) }] : normal;
    };
    const targets = interactionBlocked ? [] : movement.intent ? movement.targets : deployment.targets;
    const executeLocation=(id:LocationId,slot?:number|null)=>{
        if(interactionBlocked){reject(t('feedback.resolveChoice'));return;}
        const command=movement.intent?movement.commandFor(id):deployment.commandFor(id,slot);
        if(!command)return;
        const result=validate(attackDraft.state,command);
        if(!result.valid){reject(t(`error.${result.error}`,{defaultValue:t('feedback.unavailable')}));return;}
        if(send(command.type,command.payload)) movement.cancel();
    };
    const beginNormalMovement=()=>{
        if(G.sys.tutorial.active&&expectedTutorialCommand?.type!=='MOVE_PLAYER'){rejectTutorial();return;}
        setChariotIntent(null);
        setInvestigationIntent(null);
        movement.begin({kind:'normal'});
    };
    const mapDrag=useFateMapDrag({playerId:actorId,enabled:current&&!interactionBlocked&&Boolean(deployment.targets.length||movement.normalAvailable||movement.intent)&&(!G.sys.tutorial.active||Boolean(movement.intent)||['MOVE_PLAYER','DEPLOY_MASTER'].includes(expectedTutorialCommand?.type??'')),onBegin:()=>{if(actor?.locationId&&!movement.intent)beginNormalMovement();},onDrop:executeLocation,onCancel:movement.cancel});
    const rejectCard=(cardId:string,faceDown=false,ability=false)=>{
        if(G.sys.tutorial.active&&!expectedTutorialCommand){rejectTutorial();return;}
        if(interactionBlocked){reject(t('feedback.resolveChoice'));return;}
        if(!actorId)return;
        const command:FateDominationCommand=ability?{type:'PLAY_SKILL',playerId:actorId,payload:{skillId:cardId}}:{type:'SELECT_ATTACK_CARD',playerId:actorId,payload:{cardId,faceDown}};
        const result=validate(attackDraft.state,command);
        if(!ability && !result.valid && result.error==='wrongPhase'){reject(t('feedback.attackWrongPhase'));return;}
        if(ability && !result.valid && result.error==='movementTargetRequired'){
            reject(t(fateLateClimax(core.situation) ? 'feedback.noMoveDestinationClimax' : 'feedback.noMoveDestination'));
            return;
        }
        reject(result.valid?t('feedback.unavailable'):t(`error.${result.error}`,{defaultValue:t('feedback.unavailable')}));
    };
    const selectCard=(cardId:string,faceDown?:boolean)=>{
        if(interactionBlocked || quadrupleIntent){reject(t('feedback.resolveChoice'));return;}
        if(timeControlIntent && actorId){
            const payload={skillId:timeControlIntent,targetCardId:cardId};
            const result=validate(attackDraft.state,{type:'PLAY_SKILL',playerId:actorId,payload});
            if(!result.valid){reject(t(`error.${result.error}`,{defaultValue:t('feedback.unavailable')}));return;}
            if(send('PLAY_SKILL',payload))setTimeControlIntent(null);
            return;
        }
        if(!actor?.selectedAttackIds.includes(cardId)&&G.sys.tutorial.active&&(expectedTutorialCommand?.type!=='CONFIRM_ATTACK'||(!(expectedTutorialCommand.payload.cardIds as string[]).includes(cardId)||(expectedTutorialCommand.payload.faceDownIds as string[]).includes(cardId)!==Boolean(faceDown)))){rejectTutorial();return;}
        setChariotIntent(null);setInvestigationIntent(null);setCopyIntent(null);movement.cancel();attackDraft.toggle(cardId,faceDown);
    };
    const attackRange = actor ? fateNormalAttackRange(actor) : undefined;
    const selectionHint = attackRange?.maximum === 4 ? t('ui.board.selectUpToFourAttacks')
        : attackRange?.maximum === 3 ? t('ui.board.selectTwoOrThreeAttacks') : t('ui.board.selectTwoAttacks');
    const phasePrimary: FateDominationCommand = core.phase === 'action'
        ? actor?.selectedAttackIds.length || attackDraft.canConfirm
            ? { type: 'CONFIRM_ATTACK', playerId: actorId ?? '', payload: attackDraft.payload }
            : { type: 'PASS_ACTION', playerId: actorId ?? '', payload: {} }
        : { type: 'ADVANCE_PHASE', playerId: actorId ?? '', payload: {} };
    const primary = phasePrimary;
    const chariotTargetIds = chariotIntent && actorId
        ? chariotTargets(actorId, chariotIntent).filter(targetCardId => fateTutorialAllows(G.sys.tutorial, 'PLAY_SKILL', { skillId: chariotIntent, targetCardId }))
        : [];
    const investigationTargetIds = investigationIntent && actorId
        ? investigationTargets(actorId, investigationIntent).filter(targetPlayerId => fateTutorialAllows(G.sys.tutorial, 'PLAY_SKILL', { skillId: investigationIntent, targetPlayerId }))
        : investigationChoice ? [] : undefined;
    const selectInvestigationTarget=(targetPlayerId:string)=>{
        if (!investigationIntent || !actorId) return;
        const payload = { skillId: investigationIntent, targetPlayerId };
        const result = validate(attackDraft.state, { type: 'PLAY_SKILL', playerId: actorId, payload });
        if (!result.valid) {
            reject(t(`error.${result.error}`, { defaultValue: t('feedback.unavailable') }));
            return;
        }
        if (send('PLAY_SKILL', payload)) setInvestigationIntent(null);
    };
    const primaryLabel = ownRidingChoice ? t('ui.board.confirmRiding') : chariotIntent ? t('ui.board.chooseChariotTarget') : movement.intent
        ? t('ui.board.selectMoveTarget')
        : core.phase === 'action'
            ? primary.type === 'CONFIRM_ATTACK'
                ? attackDraft.selection.cardIds.length ? t('ui.board.confirmAttack') : t('ui.board.confirmZeroAttacks')
                : actor && !actor.normalAttackPlayed && hasLegalFateNormalPlay(core, actor.id) ? selectionHint : t('ui.board.endAction')
            : core.phase === 'preparation' ? t('ui.board.finishPreparation')
                : core.phase === 'outpost'
                    ? !actor?.locationId && actorId && fateKaynethDeployment(core,actorId).blocked ? t('ui.board.skipKaynethDeployment') : !actor?.locationId ? t('ui.board.selectDeploymentSpace') : t('ui.board.endOutpost')
                    : core.phase === 'battle'
                        ? core.battleResolution?.step === 'after-battle' ? t('ui.board.waitPostBattleChoice') : core.battleResolution ? t('ui.board.finishBattleResolution') : t('ui.board.endBattle')
                        : t('ui.board.continue');
    const selectingIdentity = !G.sys.tutorial.active && core.phase === 'preparation' && core.round === 1 && Boolean(actor) && !(actorId && (core.phaseCompletedPlayerIds ?? []).includes(actorId));
    const primaryEnabled = Boolean((!isMultiplayer || isConnected!==false) && actorId && current && core.phase !== 'complete' && (ownRidingChoice ? ridingIds.length <= 3 && ridingIds.every(id=>ridingChoice!.data.options.some(option=>option.id===id)) && actor && canPayFateMana(actor, ridingCost) : !interactionBlocked && !movement.intent && !chariotIntent && !investigationIntent && !copyIntent && !timeControlIntent && !quadrupleIntent && (selectingIdentity || (primary.type==='CONFIRM_ATTACK' ? attackDraft.canConfirm : validate(attackDraft.state, primary).valid))));
    const confirmCheck = primary.type === 'CONFIRM_ATTACK' && !attackDraft.canConfirm ? validate(attackDraft.state, primary) : null;
    const phaseHint = angraChoice ? (ownAngraDiscard ? t('ui.angra.discard', { count: handRequestCount })
        : ownAngraSteal ? (typeof ownAngraSteal.data.metadata?.remainingSteals === 'number'
            ? t('ui.angra.steal', { count: ownAngraSteal.data.metadata.remainingSteals })
            : t('ui.angra.chooseWinner'))
        : t('ui.board.waitForPlayer', { name: nameFor(angraChoice.playerId) })) : rinChoosing ? t('ui.rin.chooseCards') : swordChoosing ? t('ui.tokiomi.chooseAttack') : meterChoosing ? t('ui.tokiomi.chooseTerrain') : quadrupleIntent ? t('ui.quadrupleSpeed.selectClosed') : ownGrimoireHandChoice ? t(`ui.tokiomi.stage.${ownGrimoireHandChoice.data.fateContext.stage}`) : zoukenDrainChoice ? (zoukenDrainChoice.playerId === actorId ? null : t('ui.board.waitForPlayer', { name: nameFor(zoukenDrainChoice.playerId) })) : postBattleChoice ? (postBattleChoice.playerId === actorId ? null : t('ui.board.waitForPlayer', { name: nameFor(postBattleChoice.playerId) }))
        : !current ? t('ui.board.waitForPlayer', { name: nameFor(core.currentPlayerId) })
        : fieldChoice?.playerId === actorId ? t('ui.board.placeFieldAttackHint', { location: core.battlefield[fieldChoice.data.field.locationId].label })
        : timeControlIntent ? t('ui.board.selectTimeControlCard')
        : investigationIntent ? t(resolveFatePlayerAbility(core,actorId!,investigationIntent)?.effects.some(effect=>effect.type==='origin-bullet') ? 'ui.board.selectOriginTarget' : 'ui.investigationChoice.chooseTarget')
        : copyIntent ? t('ui.board.selectCopyTarget')
        : chariotIntent ? t('ui.board.chooseChariotTarget')
        : movement.intent ? t('ui.board.selectMoveTarget')
        : core.phase === 'battle' && core.battleResolution?.step === 'after-battle' ? t('ui.board.waitPostBattleChoice')
        : core.phase === 'outpost' && !actor?.locationId ? actorId && fateKaynethDeployment(core,actorId).blocked ? t('ui.board.skipKaynethDeployment') : t('ui.board.selectDeploymentSpace')
        : core.phase === 'action' && !interactionBlocked && (primary.type === 'CONFIRM_ATTACK' ? !attackDraft.canConfirm : Boolean(actor && !actor.normalAttackPlayed && hasLegalFateNormalPlay(core, actor.id)))
            ? (actor?.selectedAttackIds.length && confirmCheck && !confirmCheck.valid && confirmCheck.error
                ? t(`error.${confirmCheck.error}`, { defaultValue: selectionHint })
                : selectionHint)
        : null;
    const confirmIdentities = (identities: { masterId: string; servantId: string }) => {
        if (!actorId) return;
        const payload = { identities };
        const result = validate(attackDraft.state, { type: 'ADVANCE_PHASE', playerId: actorId, payload });
        if (!result.valid) {
            reject(t(`error.${result.error}`, { defaultValue: t('feedback.unavailable') }));
            return;
        }
        send('ADVANCE_PHASE', payload);
    };
    const layerIsolation = resolveFateLayerIsolation();
    const hideModalLayer = Boolean(layerIsolation?.hideModal);
    const ownDrainChoice = !hideModalLayer && zoukenDrainChoice?.playerId === actorId ? zoukenDrainChoice : undefined;
    const gateId = attackDraft.selection.cardIds.find(isBabylonGate);
    const [choosingGate, setChoosingGate] = useState(false);
    if (choosingGate && !gateId) setChoosingGate(false);
    const confirmCards = (traits?: string[]) => {
        attackDraft.confirm(removeBurn && (actor?.burnMarkers ?? 0) > 0 && attackDraft.selection.faceDownIds.length >= 2, traits);
        setChoosingGate(false);
        setRemoveBurn(false);
    };
    const phaseControl = (!phaseHint && primaryEnabled) ? (
<section className="fd-phase-control" aria-label={t('ui.board.turnActions')} data-tutorial-id="fate-phase">
    {primary.type === 'CONFIRM_ATTACK' && (actor?.burnMarkers ?? 0) > 0 && attackDraft.selection.faceDownIds.length >= 2 && <button type="button" role="switch" aria-checked={removeBurn} className="fd-burn-toggle" onClick={() => setRemoveBurn(value => !value)}><Flame size={14} aria-hidden="true"/><span>{t('ui.board.removeBurn')}</span></button>}
    <button type="button" aria-label={primaryLabel} className="fd-runtime-primary" data-testid="fate-domination-primary-action" onClick={() => {if(ownRidingChoice && ridingChoice)send('SYS_INTERACTION_RESPOND',{interactionId:ridingChoice.id,optionIds:ridingIds});else if(primary.type==='CONFIRM_ATTACK'){if(gateId)setChoosingGate(true);else confirmCards();}else send(primary.type, primary.payload);}}>
     {primaryLabel}
    </button>
   </section>
    ) : null;
    const fieldChoiceSecondaryOptions = fieldChoice ? fieldChoice.data.options.filter(option => option.id !== 'place') : [];
    const fieldChoiceControl = fieldChoice && fieldChoice.playerId === actorId && fieldChoiceSecondaryOptions.length > 0 ? (
<section className="fd-phase-control fd-field-attack-choice" aria-label={t('ui.map.fieldAttackChoice')} data-testid="fate-field-attack-choice">
    {fieldChoiceSecondaryOptions.map(option => <button key={option.id} type="button" className="fd-runtime-primary" disabled={isConnected===false} onClick={() => send('SYS_INTERACTION_RESPOND', { interactionId: fieldChoice.id, optionId: option.id })}>
     {t('ui.map.closeFieldAttack')}
    </button>)}
   </section>
    ) : null;
    const showPhaseControl = !battlePresentation.active && !selectingIdentity && !ownAngra && chariotChoice?.playerId !== actorId && investigationChoice?.playerId !== actorId && grimoireChoice?.playerId !== actorId && fieldChoice?.playerId !== actorId && armyChoice?.playerId !== actorId;
    const handChoice: React.ComponentProps<typeof FateHandSurface>['handChoice'] = rinChoosing && actorId ? {
       candidateIds:rinCandidates, selectedIds:rinIds, maxSelections:3,
       onToggle:id=>setRinDraft(previous=>previous && previous.scope===rinScope ? {...previous,ids:previous.ids.includes(id) ? previous.ids.filter(item=>item!==id) : previous.ids.length<3 ? [...previous.ids,id] : previous.ids} : previous),
       canConfirm:!validateFateRinGem(core,{type:'USE_RIN_GEM',playerId:actorId,payload:{option:'redraw',cardIds:rinIds}}),
       onConfirm:()=>{const payload={option:'redraw' as const,cardIds:rinIds};if(!validateFateRinGem(core,{type:'USE_RIN_GEM',playerId:actorId,payload}) && send('USE_RIN_GEM',payload))setRinDraft(null);},
       onCancel:()=>setRinDraft(null),
    } : swordChoosing && swordDraft && actorId ? {
       candidateIds:fateTokiomiSwordCards(core,actorId).filter(card=>!validateFateTokiomiItem(core,{type:'USE_TOKIOMI_ITEM',playerId:actorId,payload:{ownerId:swordDraft.ownerId,item:'mercury-sword',cardId:card.id}})).map(card=>card.id), selectedIds:[], maxSelections:1,
       onToggle:id=>{const payload={ownerId:swordDraft.ownerId,item:'mercury-sword' as const,cardId:id};if(!validateFateTokiomiItem(core,{type:'USE_TOKIOMI_ITEM',playerId:actorId,payload}) && send('USE_TOKIOMI_ITEM',payload))setSwordDraft(null);},
       onCancel:()=>setSwordDraft(null),
    } : handRequest ? {
       candidateIds: handRequest.data.options.filter(option => !option.disabled).map(option => option.id),
       selectedIds: handRequestIds, maxSelections: handRequestCount,
       onToggle: id => setHandRequestDraft(previous => {
           const ids = previous.scope === handRequestScope ? previous.ids : [];
           return {scope: handRequestScope, ids: ids.includes(id) ? ids.filter(item => item !== id)
               : ids.length < handRequestCount ? [...ids, id] : ids};
       }),
       canConfirm: handRequestIds.length === handRequestCount,
       onConfirm: () => {
           if (handRequestIds.length !== handRequestCount) return;
           send('SYS_INTERACTION_RESPOND', !ownAngraDiscard && handRequestCount === 1
               ? {interactionId: handRequest.id, optionId: handRequestIds[0]}
               : {interactionId: handRequest.id, optionIds: handRequestIds});
       },
    } : strike && strikeValid ? {
       candidateIds:strikeIds,selectedIds:powerCardId?[powerCardId]:[],maxSelections:1,
       onToggle:id=>setStrikeDraft({...strike,powerCardId:id===powerCardId?undefined:id}),
       onCancel:()=>setStrikeDraft(null),canConfirm:Boolean(powerCardId),onConfirm:()=>finishStrike(),
    } : timeControlIntent && actor && actorId ? {
       candidateIds:actor.hand.filter(card=>validate(attackDraft.state,{type:'PLAY_SKILL',playerId:actorId,payload:{skillId:timeControlIntent,targetCardId:card.id}}).valid).map(card=>card.id),
       selectedIds:[],maxSelections:1,onToggle:id=>selectCard(id),onCancel:()=>setTimeControlIntent(null),
    } : undefined;
    const activeCardChoice: React.ComponentProps<typeof FateHandSurface>['activeCardChoice'] = quadrupleIntent && actorId ? {
       candidateIds:[...new Set(quadruplePairs.filter(pair=>!quadrupleClosed||pair.closedId===quadrupleClosed).map(pair=>quadrupleClosed ? pair.originId : pair.closedId))],
       onSelect:cardId=>{
          if(!quadrupleDirect&&!quadrupleClosed){setQuadrupleClosed(cardId);return;}
          const pair=quadruplePairs.find(pair=>quadrupleClosed ? pair.closedId===quadrupleClosed&&pair.originId===cardId : pair.closedId===cardId);
          if(pair&&send('PLAY_SKILL',{skillId:quadrupleIntent,targetCardId:pair.closedId,replacementCardId:pair.originId})){setQuadrupleIntent(null);setQuadrupleClosed(null);}
       },
       onCancel:()=>{setQuadrupleIntent(null);setQuadrupleClosed(null);},
    } : undefined;
    const contextChoice=Boolean(ownAngraSteal||handChoice||activeCardChoice||timeControlIntent||meterChoosing||ownRidingChoice||copyIntent||movement.intent);
    const contextActions = contextChoice ? <FateContextActionBar
       hint={strike ? t(!powerCardId ? 'ui.board.strikePower' : strikeTargets.length ? 'ui.board.strikeTarget' : 'ui.board.strikeOnly') : ownRidingChoice?t('ui.board.selectRidingCards'):quadrupleClosed?t('ui.quadrupleSpeed.selectOrigin'):phaseHint}
       actions={ownAngraSteal && <button type="button" onClick={() => send('SYS_INTERACTION_RESPOND', { interactionId: ownAngraSteal.id, optionId: 'decline' })}>{t('ui.angra.skip')}</button>}
       kind={ownAngraSteal?'player-target':meterChoosing?'terrain':activeCardChoice?'played':undefined}
       selection={ownRidingChoice?{count:ridingIds.length,maximum:3}:handChoice?.onConfirm?{count:handChoice.selectedIds.length,maximum:handChoice.maxSelections}:undefined}
       onConfirm={ownRidingChoice&&ridingChoice?()=>send('SYS_INTERACTION_RESPOND',{interactionId:ridingChoice.id,optionIds:ridingIds}):handChoice?.onConfirm}
       canConfirm={ownRidingChoice?primaryEnabled:handChoice?.canConfirm}
       confirmTestId={strike?'fate-strike-confirm':ownRidingChoice?'fate-domination-primary-action':undefined}
       confirmAriaLabel={ownRidingChoice?primaryLabel:undefined}
       onBack={quadrupleClosed?()=>setQuadrupleClosed(null):undefined}
       onCancel={ownRidingChoice&&ridingChoice?()=>send('SYS_INTERACTION_CANCEL',{interactionId:ridingChoice.id}):copyIntent?()=>setCopyIntent(null):movement.intent?movement.cancel:handChoice?.onCancel ?? activeCardChoice?.onCancel ?? (timeControlIntent||meterChoosing?()=>{setTimeControlIntent(null);setMeterDraft(null);}:undefined)}
       cancelAriaLabel={ownRidingChoice?t('ui.hand.cancelRide'):movement.intent?t('ui.board.cancelMovement'):undefined}
   /> : null;
    const renderHandSurface = (playedActions?: React.ReactNode) => actor && <FateHandSurface round={core.round} requestedCardId={fateTutorialAbilitySource(G.sys.tutorial)} rollbackRevision={G.sys.undo.rollbackRevision} player={actor} power={visibleFatePower(core, actor.id, actorId, [...new Set([...actor.activeAttackIds, ...actor.selectedAttackIds])])} skills={skillCards(actorId!)} canSelect={Boolean(timeControlIntent)||attackDraft.eligible} canSelectCard={timeControlIntent ? (id => Boolean(actorId && validate(attackDraft.state,{type:'PLAY_SKILL',playerId:actorId,payload:{skillId:timeControlIntent,targetCardId:id}}).valid)) : attackDraft.canSelect} onSelect={selectCard} onRejectCard={rejectCard} onReject={reject} canPlayAbility={sourceId=>abilityAvailable(actor.id,sourceId)} getCardPower={(cardId, faceDown) => visibleFateCardPower(core, actor.id, actorId, cardId, faceDown)} onPlaySkill={activateAbility} onAutoAbilityChange={!ruleInteractionBlocked && !actor.eliminated ? (abilityId,enabled)=>send('SET_AUTO_ABILITY',{abilityId,enabled}) : undefined} copies={core.ruleState?.copies} activeTriggerId={armyChoice?.playerId === actorId ? armyChoice.data.fateContext.skillId : chariotIntent} onCancelTrigger={() => { if (armyChoice && armyChoice.playerId === actorId) send('SYS_INTERACTION_CANCEL', { interactionId: armyChoice.id }); else setChariotIntent(null); }} copyChoice={copyIntent ? { skillId: copyIntent, candidatesById: copyCandidateMap, onSelectTarget: selectCopyTarget, onCancel: () => setCopyIntent(null) } : undefined} handChoice={handChoice} activeCardChoice={activeCardChoice} playedActions={playedActions} detachPlayedActions={Boolean(ownRidingChoice||copyIntent||movement.intent||strike)} onInspect={(asset, name, pinned = false) => inspect(asset, name, pinned)} onDismissHoverInspection={dismissHoverInspection} shouldSuppressFocusPreview={() => suppressRestoredFocusPreview.current} ridingChoice={ownRidingChoice && ridingChoice ? {
       interactionId: ridingChoice.id,
       round: core.round,
       candidateIds: ridingChoice.data.options.map(option => option.id),
       onConfirm: optionIds => send('SYS_INTERACTION_RESPOND', { interactionId: ridingChoice.id, optionIds }),
       onCancel: () => send('SYS_INTERACTION_CANCEL', { interactionId: ridingChoice.id }),
       onSelectionCountChange:setRidingSelectionCount,
       onSelectionChange:onRidingSelectionChange,
       sourceSkillId:ridingChoice.data.fateContext.skillId,
   } : undefined}/>;
    return <UndoProvider value={{ G: G as MatchState<unknown>, dispatch: send, playerID, isGameOver: core.phase === 'complete', isLocalMode: !isMultiplayer }}>
  <div className="fd-runtime-table" {...(layerIsolation?.dataAttributes ?? {})} data-testid="fate-domination-board" data-played-count={playedCardCount} data-dragging-pawn={mapDrag.point?'true':undefined} onPointerDownCapture={mapDrag.onPointerDownCapture} onClickCapture={mapDrag.onClickCapture}>
   {casterOpen && casterIntent && actorId && <FateCasterChoice core={core} playerId={actorId} intent={casterIntent}
       nameFor={nameFor} cancel={() => setCasterIntent(null)} inspect={(asset,name) => inspect(asset,name,true)}
       legal={payload => validate(attackDraft.state,{type:'PLAY_SKILL',playerId:actorId,payload}).valid}
       submit={payload => {if(send('PLAY_SKILL',payload))setCasterIntent(null);}}/>}
   {choosingGate && gateId && actor && <FateGateChoice player={actor} skillId={gateId} round={core.round}
       onCancel={() => setChoosingGate(false)} onConfirm={confirmCards}/>}
   {!hideModalLayer && <FateFgoEffects state={G} displayCore={displayCore} viewerId={actorId} battleAnchors={fgoBattleAnchors} onPlaybackChange={handleFgoPlaybackChange}/>}
   {!hideModalLayer && <FateOpponentCardSpotlight state={G} core={core} viewerId={actorId}/>}
   {selectingIdentity && actor ? (!hideModalLayer ? <FateIdentitySetup key={actor.id} masterId={actor.masterId} servantId={actor.servantId}
    masterCandidateIds={effectiveFateDraftPool(core, actor.id, 'masterId')}
    servantCandidateIds={effectiveFateDraftPool(core, actor.id, 'servantId')}
    available={(kind,id) => kind === 'master'
      ? !fateIdentityTaken(core,actor.id,'masterId',id) && validate(attackDraft.state,{type:'SELECT_MASTER',playerId:actor.id,payload:{masterId:id}}).valid
      : validate(attackDraft.state,{type:'SELECT_SERVANT',playerId:actor.id,payload:{servantId:id}}).valid}
    onInspect={(asset,name) => inspect(asset,name,true,'detail')} onConfirm={confirmIdentities} confirmEnabled={primaryEnabled}/> : null)
    : <>
   <FateTokiomiItems core={G.core} actorId={actorId} blocked={interactionBlocked} nameFor={nameFor} ownerFilter={id=>id===actorId} onUse={payload=>send('USE_TOKIOMI_ITEM',payload)} onInspect={(asset,name)=>inspect(asset,name,true,'detail')} onChooseSword={ownerId=>{movement.cancel();setChariotIntent(null);setInvestigationIntent(null);setCopyIntent(null);setTimeControlIntent(null);setInspection(null);setSwordDraft({scope:rinScope,ownerId});}} onChooseMeter={ownerId=>{movement.cancel();setChariotIntent(null);setInvestigationIntent(null);setCopyIntent(null);setTimeControlIntent(null);setInspection(null);setMeterDraft({scope:rinScope,ownerId});}}/>
    <FateMapSurface core={displayCore} viewerId={actorId} locale={i18n.language} legalLocations={targets} canUseLocation={(id,slot)=>{const command=movement.intent?movement.commandFor(id):deployment.commandFor(id,slot);return Boolean(command&&fateTutorialAllows(G.sys.tutorial,command.type,command.payload));}} movablePlayerId={!interactionBlocked && (movement.normalAvailable||movement.intent) ? actorId : null} moving={Boolean(movement.intent && !interactionBlocked)} movementOrigin={!interactionBlocked && movement.normalAvailable ? actor?.locationId : null} onPawn={() => {if(interactionBlocked)return;setInspection(null); if(movement.intent)movement.cancel();else beginNormalMovement();}} onInspect={(asset,name) => inspect(asset,name,true,'map')} onLocation={executeLocation} onBattleAnchorChange={registerFgoBattleAnchor} resolvingLocationId={battlePresentation.resolvingLocationId} battleStep={battlePresentation.activeStep} scoreChanges={directScorePulse.changes} scorePulseKey={directScorePulse.key} scorePulseSource={directScorePulse.source} fgoAnimationPlaying={fgoAnimationPlaying} chariotTargetIds={chariotTargetIds} onChariotTarget={targetCardId=>{if(!chariotIntent||!send('PLAY_SKILL',{skillId:chariotIntent,targetCardId}))return false;setChariotIntent(null);return true;}} fieldPlaceTarget={fieldChoice && fieldChoice.playerId === actorId ? { locationId: fieldChoice.data.field.locationId, label: t('ui.map.placeFieldAttack', { location: core.battlefield[fieldChoice.data.field.locationId].label }), disabled: isConnected === false, onPlace: () => send('SYS_INTERACTION_RESPOND', { interactionId: fieldChoice.id, optionId: 'place' }) } : undefined} terrainChoice={meterChoosing && meterDraft && actorId && actor?.locationId ? {locationId:actor.locationId, slots:fateTokiomiMeterSlots(core,actorId), onChoose:deploymentSlot=>{const payload={ownerId:meterDraft.ownerId,item:'mana-meter' as const,deploymentSlot};if(!validateFateTokiomiItem(core,{type:'USE_TOKIOMI_ITEM',playerId:actorId,payload}) && send('USE_TOKIOMI_ITEM',payload))setMeterDraft(null);}} : undefined}/>
   {!hideModalLayer && mapDrag.point&&actor&&createPortal(<div className="fd-pawn-drag-ghost" style={{left:mapDrag.point.x,top:mapDrag.point.y}}><OptimizedImage src={fateTokenAsset(actor.masterId)} alt=""/></div>,document.body)}
   <header className="fd-runtime-top"><div aria-hidden="true"/><div className={`fd-runtime-round${battlePresentation.activeStep?.kind === 'round-transition' ? ' is-round-transitioning' : ''}`}>{t('ui.board.roundNumber', { round: displayCore.round })} <span>{t(`phases.${displayCore.phase}`)}</span></div></header>
   {fieldChoiceControl}
   {!creatorSkill && !ownDrainChoice && !contextChoice && (showPhaseControl || fieldChoice?.playerId === actorId) && phaseHint && <div className="fd-phase-target-hint" data-testid="fate-phase-target-hint"><span role="status">{phaseHint}</span></div>}
   {playedCardCount === 0 && contextActions}


   {!creatorSkill && !ownDrainChoice && !contextChoice && showPhaseControl && phaseControl}
   {ownDrainChoice ? <FateZoukenDrainChoice key={`${ownDrainChoice.id}:${G.sys.undo.rollbackRevision ?? 0}`} interaction={ownDrainChoice} nameFor={nameFor} onChoose={optionId=>send('SYS_INTERACTION_RESPOND',{interactionId:ownDrainChoice.id,optionId})}>{(targets,selectTarget,selectedTarget,controls)=><><FatePlayerRail core={displayCore} viewerId={actorId} selectedId={null} nameFor={nameFor} onSelect={setSelectedSeat} onDetail={id=>setDetail(id)} onInspect={(asset,name)=>inspect(asset,name,true,'opponent')} drainTargets={targets} onDrainTarget={selectTarget} selectedDrainTarget={selectedTarget}/>{renderHandSurface(controls)}</>}</FateZoukenDrainChoice> : <FatePlayerRail core={displayCore} viewerId={actorId} selectedId={selectedSeat} nameFor={nameFor} onSelect={setSelectedSeat} onDetail={id => { setInspection(null); setDetail(id); setSelectedSeat(id); }} onInspect={(asset,name) => inspect(asset,name,true,'opponent')} seatTargetChoice={ownAngraSteal && angraTargetIds ? {
       ids: angraTargetIds,
       label: id => t('ui.angra.target', { name: nameFor(id) }),
       onChoose: id => send('SYS_INTERACTION_RESPOND', { interactionId: ownAngraSteal.id, optionId: `winner:${id}` }),
   } : undefined} investigationTargets={investigationTargetIds} onInvestigateTarget={selectInvestigationTarget} strikeTargets={strikeTargets} onStrikeTarget={finishStrike} copyCandidates={copyCandidates} onSelectCopyTarget={selectCopyTarget} renderSeatAddon={seatId => G.core.players[seatId]?.masterId === 'm_tokiomi' ? <FateTokiomiItems core={G.core} actorId={actorId} blocked={interactionBlocked} nameFor={nameFor} ownerFilter={id=>id===seatId} seatDock onUse={payload=>send('USE_TOKIOMI_ITEM',payload)} onInspect={(asset,name)=>inspect(asset,name,true,'detail')} onChooseSword={ownerId=>{movement.cancel();setChariotIntent(null);setInvestigationIntent(null);setCopyIntent(null);setTimeControlIntent(null);setInspection(null);setSwordDraft({scope:rinScope,ownerId});}} onChooseMeter={ownerId=>{movement.cancel();setChariotIntent(null);setInvestigationIntent(null);setCopyIntent(null);setTimeControlIntent(null);setInspection(null);setMeterDraft({scope:rinScope,ownerId});}}/> : null}/>}
   {actor && actorId && <FateSelfDock resourceAbility={!rinChoosing && <FateRinGems core={attackDraft.state.core} actorId={actorId} blocked={interactionBlocked} onUse={payload=>send('USE_RIN_GEM',payload)} onInspect={(asset,name)=>inspect(asset,name,true,'detail')} onChooseRedraw={()=>{movement.cancel();setChariotIntent(null);setInvestigationIntent(null);setCopyIntent(null);setTimeControlIntent(null);setInspection(null);setRinDraft({scope:rinScope,ids:[]});}}/>} activeAbilityId={creatorSkill??timeControlIntent??quadrupleIntent} core={core} playerId={actorId} name={nameFor(actorId)} nameFor={nameFor} onInspect={(asset,name)=>inspect(asset,name,true,'detail')} draftManaCost={ownRidingChoice ? ridingCost : selectedFateAttackCost(actor,core.round)} canActivateAbility={id=>abilityAvailable(actorId,id)} onActivateAbility={activateAbility} onAbilityTipChange={setMasterAbilityTip} pileInfo={pile && (pile === 'deck' || !actor.discard.length) ? `${pile === 'deck' ? '抽牌堆' : '弃牌堆'}剩余 ${pile === 'deck' ? (actor.publicView?.deckCount ?? actor.deck.length) : actor.discard.length} 张` : undefined} sealEnabled={!interactionBlocked && current && core.phase === 'action' && actor.commandSpells > 0} investigationTarget={investigationTargetIds?.includes(actorId)} onDetail={() => {if(investigationIntent){selectInvestigationTarget(actorId);return;}if(investigationChoice)return;setInspection(null);setDetail(actorId);}} onSeal={() => {if(interactionBlocked)return;setInspection(null);setChariotIntent(null);setInvestigationIntent(null);setCopyIntent(null);movement.cancel();setUsingSeal(true);}} onPile={value => {setInspection(null);setPile(previous => previous === value ? null : value);}}/>}
   {!hideModalLayer && pile === 'discard' && actor && actor.discard.length > 0 && <FateDiscardInspection cards={actor.discard} onClose={()=>setPile(null)} onInspect={(asset,name) => inspect(asset,name,true,'discard')}/>}
   {!ownDrainChoice && renderHandSurface(playedCardCount > 0 ? contextActions : undefined)}
   {!hideModalLayer && armyChoice && armyChoice.playerId === actorId && <FateArmyChoice interaction={armyChoice} onConfirm={optionId => send('SYS_INTERACTION_RESPOND', { interactionId: armyChoice.id, optionId })} onCancel={() => send('SYS_INTERACTION_CANCEL', { interactionId: armyChoice.id })} onInspect={(asset, name) => inspect(asset, name, true, 'hand')}/>}
   {!hideModalLayer && chariotChoice && chariotChoice.playerId===actorId && <FateChariotChoice interaction={chariotChoice} canChoose={optionId=>fateTutorialAllows(G.sys.tutorial,'SYS_INTERACTION_RESPOND',{interactionId:chariotChoice.id,optionId})} onChoose={optionId=>send('SYS_INTERACTION_RESPOND',{interactionId:chariotChoice.id,optionId})} onInspect={(asset,name)=>inspect(asset,name,true,'map')}/>}
   {!hideModalLayer && investigationChoice && investigationChoice.playerId===actorId && <FateInvestigationChoice interaction={investigationChoice} targetName={nameFor(investigationChoice.data.fateContext.targetPlayerId)} canChoose={optionId=>fateTutorialAllows(G.sys.tutorial,'SYS_INTERACTION_RESPOND',{interactionId:investigationChoice.id,optionId})} onChoose={optionId=>send('SYS_INTERACTION_RESPOND',{interactionId:investigationChoice.id,optionId})} onInspect={(asset,name)=>inspect(asset,name,true,'opponent')}/>}
   {G.sys.tutorial.active && <FateTutorialUiBridge detail={detail} viewerId={actorId} inspection={Boolean(inspection?.pinned)} inspectionSource={inspection?.source ?? null} publicCards={publicCardsOpen} pile={pile} discardCount={actor?.discard.length ?? 0} seal={usingSeal} movement={Boolean(movement.intent)} movementTarget={false} rollbackRevision={G.sys.undo.rollbackRevision ?? 0}/>}
   {!hideModalLayer && <FateBattlePresentation step={battlePresentation.activeStep} fgoAnimationPlaying={fgoAnimationPlaying} onSkip={battlePresentation.skip}/>}
   {!hideModalLayer && !battlePresentation.active && postBattleChoice && <FatePostBattleChoice rollbackRevision={G.sys.undo.rollbackRevision} interaction={postBattleChoice} viewerId={actorId} onConfirm={(interactionId,optionId)=>send('SYS_INTERACTION_RESPOND',{interactionId,optionId})}/>}
   {!hideModalLayer && artOfDeathChoice && artOfDeathChoice.playerId === actorId && actor && <FateArtOfDeathChoice interaction={artOfDeathChoice} manaGain={capFateMana(actor.masterId, actor.mana + artOfDeathChoice.data.artContext.terrain + 2) - actor.mana} onChoose={optionId => send('SYS_INTERACTION_RESPOND', { interactionId: artOfDeathChoice.id, optionId })} onCancel={() => send('SYS_INTERACTION_CANCEL', { interactionId: artOfDeathChoice.id })}/>}
   {!hideModalLayer && creatorSkill && actor && <FateCreatorChoice maximum={Math.floor(actor.mana / 2)} onCancel={() => setCreatorSkill(null)} onChoose={amount => { if (send('PLAY_SKILL', { skillId: creatorSkill, amount })) setCreatorSkill(null); }}/>}
   {!hideModalLayer && grimoireChoice && grimoireChoice.playerId === actorId && grimoireChoice.data.fateContext.stage === 'search' && <FateGrimoireChoice key={grimoireChoice.id} interaction={grimoireChoice} onChoose={ids=>send('SYS_INTERACTION_RESPOND', ids.length===1 ? {interactionId:grimoireChoice.id,optionId:ids[0]} : {interactionId:grimoireChoice.id,optionIds:ids})} onInspect={(asset,name)=>inspect(asset,name,true,'hand')}/>}
   {!hideModalLayer && detail && <FatePlayerDetail core={core} playerId={detail} viewerId={actorId} servantBack="fate-domination/backs/servant" skillBack="fate-domination/backs/skill" onPlayer={setDetail} onClose={() => { setDetail(null); setInspection(null); }} onInspect={(asset,name) => inspect(asset,name,true,'detail')}/>}
   {!hideModalLayer && usingSeal && actorId && <FateCommandSpellChoice core={core} playerId={actorId}
    isLegal={payload => !interactionBlocked && validate(attackDraft.state, {type: 'USE_COMMAND_SPELL', playerId: actorId, payload}).valid}
    onChooseMove={() => {if(interactionBlocked)return;setUsingSeal(false);movement.begin({kind:'seal'});}} onClose={() => setUsingSeal(false)} onConfirm={payload => {if(interactionBlocked)return;send('USE_COMMAND_SPELL',payload);setUsingSeal(false);}}/>}
   </>}
   {!hideModalLayer && inspection && (inspection.pinned || allowHoverInspection) && typeof document !== 'undefined' && createPortal(<div style={{zIndex:UI_Z_INDEX.modalContent}} className={inspection.pinned ? 'fd-inspection-backdrop' : 'fd-inspection-hover'} data-opponent-open={publicCardsOpen} role={inspection.pinned ? 'dialog' : undefined} aria-modal={inspection.pinned ? true : undefined} aria-label={inspection.pinned ? `${inspection.name}卡牌检视` : undefined} onPointerDown={event => {inspectionBackdropPress.current=event.target===event.currentTarget;}} onClick={event => {
    // 长按原牌打开后，浏览器可能把抬手的兼容 click 发给新遮罩；只有起于遮罩的手势才关闭。
    const startedOnBackdrop=inspectionBackdropPress.current;inspectionBackdropPress.current=false;
    if(startedOnBackdrop && event.target===event.currentTarget)dismissInspection();
   }} onKeyDown={event => {if(event.key==='Tab' && inspection.pinned){event.preventDefault();inspectionCloseButton.current?.focus();}}}>
    <div data-tutorial-id="fate-inspection" className={`fd-runtime-inspection${inspection.pinned ? ' is-pinned' : ''}`} data-testid="fate-runtime-inspection" onClick={() => {if(!inspection.pinned)dismissInspection();}}>
     <div className="fd-inspection-card-face" data-testid="fate-inspection-card-face"><CardPreview previewRef={fateCardPreview(inspection.asset)} title={inspection.name} style={{width: '100%'}}/></div>
     {inspection.pinned && <button ref={inspectionCloseButton} type="button" className="fd-inspection-close" data-testid="fate-inspection-close" aria-label={`关闭${inspection.name}大图`} onClick={event => {event.stopPropagation();dismissInspection();}}><X className="board-shell-fixed-icon" size={20}/></button>}
    </div>
   </div>, document.body)}
   {!hideModalLayer && !battlePresentation.active && <FateEndgame {...endgameProps} nameFor={nameFor} victoryCondition={core.gameResult?.victoryCondition}/>}
  </div>
 </UndoProvider>;
};
export default FateDominationBoard;
