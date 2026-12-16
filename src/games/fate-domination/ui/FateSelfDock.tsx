import type { ReactNode } from 'react';
import { Archive, Layers } from 'lucide-react';
import { OptimizedImage } from '../../../components/common/media/OptimizedImage';
import { CardPreview } from '../../../components/common/media/CardPreview';
import type { FateDominationCore } from '../domain';
import { projectFatePlayer } from './playerPresentation';
import { fateCommandSealPreview, fateTokenAsset } from './identityArtwork';
import {resolveFatePlayerAbility} from '../domain/abilityRegistry';
import {FateMasterAbilities} from './FateMasterAbilities';
import {useTranslation} from 'react-i18next';
import { hasInfiniteFateMana } from '../domain/mana';
import { FateSeatStatusBadges } from './FateSeatStatusBadges';
import { FateKariyaCollapseDraw } from './FateKariyaStatus';
import { FateFirstPlayerIcon } from './FateFirstPlayerIcon';
import { BLACK_MUD_SOURCE } from '../domain/blackMudChoice';
interface Props {
    resourceAbility?: ReactNode;
    core: FateDominationCore;
    playerId: string;
    name: string;
    nameFor?: (id: string) => string;
    onInspect?: (asset: string, name: string) => void;
    sealEnabled: boolean;
    pileInfo?: string;
    draftManaCost?: number;
    onDetail: () => void;
    onSeal: () => void;
    onPile: (pile: 'deck' | 'discard') => void;
    activeAbilityId?: string|null;
    canActivateAbility: (id: string) => boolean;
    onActivateAbility: (id: string) => void;
    onAbilityTipChange: (open: boolean) => void;
    investigationTarget?: boolean;
}
/** Identity and physical objects remain the action owners in the lower-left play area. */
export function FateSelfDock({resourceAbility,core, playerId, name, nameFor = id => id, onInspect, sealEnabled, pileInfo, draftManaCost = 0, onDetail, onSeal, onPile,canActivateAbility,activeAbilityId,onActivateAbility,onAbilityTipChange,investigationTarget=false}: Props) {
    const { t } = useTranslation('game-fate-domination');
    const view = projectFatePlayer(core, playerId, playerId);
    const isCurrent = core.currentPlayerId === playerId && !view.player.eliminated;
    const isFirstPlayer = core.turnOrder.find(id => !core.players[id]?.eliminated) === playerId;
    const mercurySkill = view.player.masterId === 'm_kayneth' ? view.player.skills.find(skill => skill.isMasterSkill && skill.id.split(':')[0] === 's2') : undefined;
    return <aside data-tutorial-id="fate-self" className={`fd-self-dock${isCurrent ? ' is-current' : ' is-idle'}`} aria-label={t('ui.selfDock.playerSeat')}>
        <div className="fd-self-objects">
            <div className="fd-self-piles">
                <button type="button" aria-label={t('ui.selfDock.drawPileCount', { count: view.deckCount })} onClick={() => onPile('deck')}><Layers className="board-shell-fixed-icon" size={22}/><b>{view.deckCount}</b></button>
                <button type="button" data-tutorial-id="fate-self-discard" aria-label={t('ui.selfDock.discardPileCount', { count: view.discardCount })} onClick={() => onPile('discard')}><Archive className="board-shell-fixed-icon" size={22}/><b>{view.discardCount}</b></button>
                {mercurySkill && <button type="button" aria-label={t('ui.selfDock.mercuryPileCount', { count: view.player.mercuryDeckCount ?? view.player.mercuryDeck?.length ?? 0 })} disabled={!canActivateAbility(mercurySkill.id)} onClick={() => onActivateAbility(mercurySkill.id)}><Layers className="board-shell-fixed-icon" size={22}/><b>{view.player.mercuryDeckCount ?? view.player.mercuryDeck?.length ?? 0}</b></button>}
                {pileInfo && <div className="fd-self-pile-info" role="status">{pileInfo}</div>}
            </div>
            <button type="button" data-tutorial-id="fate-self-seals" className="fd-self-seals" aria-label={t('ui.selfDock.useCommandSeal')} disabled={!sealEnabled} onClick={onSeal}>
                {Array.from({length: view.player.commandSpells}, (_, index) => <span key={index} className="fd-self-seal-card" style={{position:'absolute',top:(view.player.commandSpells - 1 - index) * 5,left:index * 18,width:78,zIndex:view.player.commandSpells-index}}><CardPreview previewRef={fateCommandSealPreview(view.player.masterId)} alt={t('ui.selfDock.commandSealAlt')} style={{width:'100%',display:'block'}}/></span>)}
            </button>
        </div>
        <div className="fd-self-character"><button type="button" className={`fd-self-identity${investigationTarget?' is-investigation-target':''}`} aria-description={view.player.eliminated ? t('ui.selfDock.eliminatedSpectating') : isCurrent ? t('ui.playerRail.acting') : undefined} aria-label={investigationTarget?t('ui.investigationChoice.target',{name}):t('ui.selfDock.viewPlayerDetails', { name })} onClick={onDetail}>
            <span data-fate-drag-source={playerId} data-tutorial-id="fate-self-avatar" className="fd-runtime-avatar"><OptimizedImage draggable={false} className="fd-runtime-master-avatar" src={fateTokenAsset(view.player.masterId)} alt={view.master?.name ?? ''}/><OptimizedImage draggable={false} className="fd-runtime-servant-avatar" src={view.servant?.assetPath ?? 'fate-domination/backs/servant'} alt={view.servant?.name ?? ''}/>{view.player.eliminated && <span className="fd-avatar-elimination" aria-hidden="true"/>}</span>
            {isFirstPlayer && <FateFirstPlayerIcon />}<span className="fd-self-copy"><strong><span>{name}</span></strong><small>{view.master?.name} · {view.servant?.name ?? t('ui.selfDock.servant')}</small><span className="fd-self-stats">
                <span data-testid="fate-self-mana" aria-live="polite">
                    {t('ui.selfDock.mana')} <b>{hasInfiniteFateMana(view.player) ? '∞' : Math.max(0, view.player.mana - draftManaCost)}</b>
                    {!hasInfiniteFateMana(view.player) && draftManaCost > 0 && <small>{t('ui.selfDock.manaDraft', { cost: draftManaCost })}</small>}
                </span>
                <span>{t('ui.selfDock.victoryPoints')} <b>{view.player.victoryPoints}</b></span>
            </span><FateSeatStatusBadges core={core} seatId={playerId} nameFor={nameFor}/></span>
        </button>{onInspect && <FateKariyaCollapseDraw core={core} seatId={playerId} onInspect={onInspect}/>}{resourceAbility}<FateMasterAbilities abilities={[
            ...(view.player.masterId === 'm_sakura' && view.player.blackMudActive && !view.player.corruptedGrailActive ? [{
                id: BLACK_MUD_SOURCE, name: t('ui.blackMud.title'), description: t('ui.blackMud.rule'),
                actionable: true, enabled: canActivateAbility(BLACK_MUD_SOURCE),
            }] : []),
            ...(view.master?.skills??[]).map(ability=>{
            const source=view.player.skills.find(skill=>skill.isMasterSkill&&skill.id.split(':')[0]===ability.id);
            const definition=source&&resolveFatePlayerAbility(core,playerId,source.id);
            return {id:source?.id??ability.id,name:ability.name,description:ability.desc,actionable:Boolean(definition&&['outpost','action','battle'].includes(definition.trigger ?? '')),active:source?.id===activeAbilityId,enabled:Boolean(source&&(source.id===activeAbilityId||canActivateAbility(source.id)))};
        })]} onActivate={onActivateAbility} onReadingChange={onAbilityTipChange}/></div>
    </aside>;
}
