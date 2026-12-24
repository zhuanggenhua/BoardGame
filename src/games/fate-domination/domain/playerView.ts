import { activeCopyRecordFor, resolveFatePrintedCard } from './copyEffects';
import { fateKireiForm } from './abilitySource';
import { projectFateHand } from './handView';
import {FATE_SERVANT_BY_ID} from '../data';
import { calculateFateAttackCardPower, calculateFatePower } from './power';
import type { FateDominationCore, PlayerState } from './types';
import { normalizeFateRuleState, type FateCopyRecord } from './mechanics';
import { fatePlayedSpecialAttackThisRound, resolveFateAttack } from './attackSelection';
import { fateArtOfDeathId, fateHeavenDressId } from './masterState';

/** The same visibility contract serves transport and local/spectator UI. */
export function projectFateSkillCards(player:PlayerState,viewerId:string|null|undefined,copies?:readonly FateCopyRecord[]):NonNullable<PlayerState['publicView']>['skillCards'] {
    if(player.publicView) return player.publicView.skillCards;
    const cards = player.skills.flatMap(skill=>{
        if (skill.isMasterSkill) return [];
        const proxy = activeCopyRecordFor(copies, skill.id);
        const original = resolveFatePrintedCard(skill.id);
        const printed = resolveFatePrintedCard(proxy?.printedDefinitionId ?? skill.id);
        if (!printed || original?.kind !== 'skill') return [];
        if (!(player.id===viewerId || player.isRevealed || player.revealedSkillIds.includes(skill.id) || player.activeSkills.includes(skill.id) || player.collapseDraw?.id === skill.id)) {
            return [null];
        }
        return [{ id: skill.id, name: printed.name, assetPath: printed.assetPath }];
    });
    const projected = player.skills.find(skill => ['kanshou-bakuya', 'fireball'].includes(skill.id.split(':')[0]));
    if (projected) cards.push({id:projected.id,name:projected.name,assetPath:`fate-domination/master-components/${player.masterId}/${projected.id.split(':')[0]}`});
    return cards;
}


/** Face-down identities must not leak through instance IDs either. */
export function projectFatePlayedCards(player: PlayerState, viewerId: string | null | undefined) {
    return projectFateHand(player).active.map((card,index) => player.id !== viewerId && (player.faceDownAttackIds ?? []).includes(card.id) ? {id:`hidden-played-${index}`,definitionId:'hidden'} : card);
}

export const canViewFateHiddenShinto = (state:FateDominationCore,viewerId:string|null|undefined) => state.publicView ? state.publicView.canViewHiddenShinto === true : Boolean(viewerId && state.players[viewerId]?.masterId === 'm_waver');

const visiblePowerState = (state:FateDominationCore,playerId:string,viewerId:string|null|undefined):FateDominationCore => {
    if(!state.shintoEventFaceDown||canViewFateHiddenShinto(state,viewerId)||state.players[playerId].locationId!=='shinto')return state;
    const eventCards=state.publicView?state.battlefield.shinto.eventCards:state.battlefield.shinto.eventCards.slice(1);
    return {...state,battlefield:{...state.battlefield,shinto:{...state.battlefield.shinto,eventCards}}};
};

/** Preview only uses information visible to this viewer; battle settlement uses the authoritative core. */
export function visibleFatePower(state:FateDominationCore,playerId:string,viewerId:string|null|undefined,cardIds=state.players[playerId].activeAttackIds):number {
    return calculateFatePower(visiblePowerState(state,playerId,viewerId),playerId,cardIds);
}

/** Per-card visible power for card-face overlays, aligned with visibleFatePower. */
export function visibleFateCardPower(
    state:FateDominationCore,
    playerId:string,
    viewerId:string|null|undefined,
    cardId:string,
    faceDown=false,
):{base:number;current:number}|undefined {
    const player=state.players[playerId];
    if(!player || faceDown || (player.faceDownAttackIds??[]).includes(cardId) || (player.selectedFaceDownIds??[]).includes(cardId)) return undefined;
    const attack=resolveFateAttack(player,cardId,normalizeFateRuleState(state.ruleState).copies);
    if(!attack)return undefined;
    return {
        base:attack.definition.basePower,
        current:calculateFateAttackCardPower(visiblePowerState(state,playerId,viewerId),playerId,attack.definition),
    };
}

export function visibleFateServantClass(state:FateDominationCore,playerId:string,viewerId:string|null|undefined):string|undefined {
    const player=state.players[playerId];
    if(player.publicView)return player.publicView.servantClass;
    const viewer=viewerId ? state.players[viewerId] : undefined;
    return player.isRevealed || playerId===viewerId || (viewer?.masterId==='m_kirei' && fateKireiForm(viewer)==='supervisor') ? FATE_SERVANT_BY_ID[player.servantId]?.class : undefined;
}

/** Public projection retains counts and public played objects, not another player's private hand/deck. */
export function projectFatePlayerView(state: FateDominationCore, viewerId: string | null | undefined): FateDominationCore {
    const ruleState = normalizeFateRuleState(state.ruleState);
    const canViewHiddenShinto=canViewFateHiddenShinto(state,viewerId);
    const shinto=state.currentEvents.shinto.map((card,index)=>state.shintoEventFaceDown&&index===0&&!canViewHiddenShinto?{id:'hidden-shinto-event',name:'新都暗置事件',assetPath:'fate-domination/events/back',victoryPoints:0,sourceStatus:'unverified' as const}:card);
    return {
        ...state,
        eventDeck: [],
        situationDeck: [],
        publicView: { shintoEventCount: state.currentEvents.shinto.length, canViewHiddenShinto },
        currentEvents: { ...state.currentEvents, shinto },
        battlefield: { ...state.battlefield, shinto: { ...state.battlefield.shinto, eventCards: shinto } },
        ruleState: { ...ruleState, copies: ruleState.copies.filter(record => record.context.controllerId === viewerId || record.context.ownerId === viewerId || Boolean(state.players[record.context.controllerId]?.activeSkills.includes(record.proxyCardId))) },
        players: Object.fromEntries(state.playerIds.map(id => {
            const player = state.players[id];
            const hand = projectFateHand(player);
            const skillCards=projectFateSkillCards(player,viewerId,ruleState.copies);
            const publicView: NonNullable<PlayerState['publicView']> = {
                servantClass: visibleFateServantClass(state,id,viewerId),
                power: visibleFatePower(state, id, viewerId),
                handCount: hand.available.length + hand.staged.length,
                deckCount: player.deck.length,
                discardCount: player.discard.length,
                playedCards: projectFatePlayedCards(player, viewerId),
                skillCards,
                playedSkills: skillCards.flatMap(card=>card && player.activeSkills.includes(card.id) ? [card] : []),
            };
            if(id===viewerId)return [id,{...player,deck:[],mercuryDeck:[],mercuryDeckCount:player.mercuryDeckCount ?? player.mercuryDeck?.length,publicView}];
            return [id, { ...player, publicView, playedSpecialAttackThisRound: fatePlayedSpecialAttackThisRound(player),
                autoAbilityPreferences: undefined,
                attackPowerBonuses: Object.fromEntries(Object.entries(player.attackPowerBonuses ?? {}).filter(([cardId]) => player.activeAttackIds.includes(cardId) && !player.faceDownAttackIds.includes(cardId))),
                mercuryDeck: [], mercuryDeckCount: player.mercuryDeckCount ?? player.mercuryDeck?.length,
                collapseDraw: player.collapseDraw && (player.faceDownAttackIds ?? []).includes(player.collapseDraw.id) ? { ...player.collapseDraw, id: 'hidden-collapse-card' } : player.collapseDraw,
                hand: [], deck: [], discard: [], selectedAttackIds: [], selectedFaceDownIds: [], faceDownAttackIds: [], activeAttackIds: [],
                forcedRevealedHand: (player.forcedRevealedHand ?? []).map(({ definitionId }, index) => ({ id: `revealed-hand-${index}`, definitionId })),
                masterDraftPool: undefined,
                servantDraftPool: undefined,
                servantId: player.isRevealed ? player.servantId : '', skills: player.isRevealed ? player.skills : [],
                activeSkills: player.isRevealed ? player.activeSkills : player.activeSkills.filter(id => id === fateArtOfDeathId(player) || id === fateHeavenDressId(player)),
                piercingSpearPlays: player.isRevealed ? player.piercingSpearPlays : undefined,
            }];
        })),
    };
}
