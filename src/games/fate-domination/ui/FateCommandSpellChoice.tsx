import {useState} from 'react';
import {CardPreview} from '../../../components/common/media/CardPreview';
import {fateCommandSealPreview} from '../data/identityArtwork';
import {FateFocusChoiceModal} from './FateFocusChoiceModal';
import type {UseCommandSpellCommand, FateDominationCore} from '../domain';
import {FATE_LOCATION_ORDER} from '../domain';
import {useTranslation} from 'react-i18next';
interface Props {
 core: FateDominationCore;
 playerId: string;
 isLegal: (payload: UseCommandSpellCommand['payload']) => boolean;
 onConfirm: (payload: UseCommandSpellCommand['payload']) => void;
 onClose: () => void;
 onChooseMove: () => void;
}
const OPTIONS = ['mana', 'battle', 'move'] as const;
export function FateCommandSpellChoice({core,playerId,isLegal,onConfirm,onClose,onChooseMove}:Props){
 const { t } = useTranslation('game-fate-domination');
 const [effect,setEffect]=useState<UseCommandSpellCommand['payload']['effect']|null>(null);
 const targets=FATE_LOCATION_ORDER.filter(targetLocationId=>isLegal({effect:'move',targetLocationId}));
 const payload=effect ? {effect} : null;
 const sealPreview=fateCommandSealPreview(core.players[playerId].masterId);
 const optionCopy = {
  mana: `${t('ui.commandSpellChoice.manaTitle')} ${t('ui.commandSpellChoice.manaDescription')}`,
  battle: `${t('ui.commandSpellChoice.battleTitle')} ${t('ui.commandSpellChoice.battleDescription')}`,
  move: `${t('ui.commandSpellChoice.moveTitle')} ${t('ui.commandSpellChoice.moveDescription')}`,
 };
 const shortLabels = {
  mana: t('ui.commandSpellChoice.manaShort'),
  battle: t('ui.commandSpellChoice.battleShort'),
  move: t('ui.commandSpellChoice.moveShort'),
 };
 return <FateFocusChoiceModal title={t('ui.commandSpellChoice.dialogLabel')} tutorialId="fate-seal-choice"
  className="fd-runtime-seal-choice" optionsClassName="fd-decisions" useModalBase onCancel={onClose}
  cardNode={sealPreview && <div className="fd-focus-card"><CardPreview previewRef={sealPreview} title={t('ui.commandSpellChoice.title')} style={{width:'100%'}}/></div>}>
   <>{OPTIONS.map(effectId=><button className="fd-cut" key={effectId} type="button" aria-label={optionCopy[effectId]} aria-pressed={effect===effectId}
    disabled={effectId==='move'?targets.length===0:!isLegal({effect:effectId})} onClick={()=>{if(effectId==='move')onChooseMove();else setEffect(effectId);}}>
    {shortLabels[effectId]}
   </button>)}</>
   <button type="button" className="fd-cut is-primary" disabled={!payload || !isLegal(payload)} onClick={()=>{if(payload && isLegal(payload))onConfirm(payload);}}>{t('ui.commandSpellChoice.confirm')}</button>
 </FateFocusChoiceModal>;
}
