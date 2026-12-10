import { ModalBase } from '../../../components/common/overlays/ModalBase';
import { useTranslation } from 'react-i18next';

export function FateQuadrupleSpeedChoice({choices,onChoose,onCancel}:{choices:Array<{closedId:string;originId:string;closedName:string}>;onChoose:(closedId:string,originId:string)=>void;onCancel:()=>void}) {
 const {t}=useTranslation('game-fate-domination');
 return <ModalBase closeOnBackdrop={false} overlayClassName="!bg-black/75">
  <section className="fd-post-battle-choice" role="dialog" aria-modal="true" aria-label={t('ui.quadrupleSpeed.title')}>
   <header><h2>{t('ui.quadrupleSpeed.title')}</h2></header>
   <div className="fd-post-battle-options">
    {choices.map(choice=><button key={`${choice.closedId}:${choice.originId}`} type="button" onClick={()=>onChoose(choice.closedId,choice.originId)}>{t('ui.quadrupleSpeed.option',{name:choice.closedName})}</button>)}
    <button type="button" onClick={onCancel}>{t('ui.quadrupleSpeed.cancel')}</button>
   </div>
  </section>
 </ModalBase>;
}
