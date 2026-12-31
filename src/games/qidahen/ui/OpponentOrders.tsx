import React from 'react';
import { useTranslation } from 'react-i18next';
import { CardPreview } from '../../../components/common/media/CardPreview';
import { Envoy } from './CampaignDecision';
import type { useOpponentPlayback } from './opponentPlayback';

export function OpponentOrders({playback:p,prompt}:{playback:ReturnType<typeof useOpponentPlayback>;prompt?: string}) {
    const { t } = useTranslation('game-qidahen');
    const step=p.frame;
    const progress=React.useRef<HTMLElement>(null);
    const motion=React.useRef<Animation | null>(null);
    React.useLayoutEffect(()=>{
        if(!step || !progress.current || !progress.current.animate)return;
        const anim=progress.current.animate([{transform:'scaleX(0)'},{transform:'scaleX(1)'}],
            {duration:step.duration,fill:'both'});
        motion.current=anim;
        return ()=>{anim.cancel();motion.current=null;};
    },[step]);
    React.useLayoutEffect(()=>{
        if(motion.current) motion.current.playbackRate=p.speed;
    },[step,p.speed]);
    if(!step)return p.handoff && !prompt ? <section role="status" className="qh-handoff" data-testid="qidahen-handoff">
        <Envoy faction={p.handoff.faction.id} />
        <strong>{p.handoff.faction.name}</strong>{p.handoff.text}
    </section> : null;
    return <section className="qh-watch" data-testid="qidahen-watch" data-remaining={p.remaining} data-speed={p.speed} data-actor={step.actor}>
        <div aria-live="polite" aria-atomic="true">{step.text}</div>
        {step.card&&<aside key={step.text} className="qh-public-card" style={{animationPlayState:p.speed?'running':'paused'}}>
            <CardPreview previewRef={step.card} alt={step.text} style={{width:130}}/>
        </aside>}
        <i ref={progress} aria-hidden="true" />
        <nav aria-label={t('board.playback.label')}>
            <button type="button" aria-pressed={p.follow} onClick={()=>p.setFollow(!p.follow)}>{p.follow?t('board.playback.follow'):t('board.playback.free')}</button>
            <button type="button" onClick={()=>p.setSpeed(p.speed?0:1)}>{p.speed?t('board.playback.pause'):t('board.playback.resume')}</button>
            {[1,2,4].map(n=><button key={n} type="button" aria-pressed={p.speed===n} onClick={()=>p.setSpeed(n)}>{n}×</button>)}
            <button type="button" onClick={p.skip} data-testid="qidahen-watch-skip">{t('board.skipReplay')}</button>
        </nav>
    </section>;
}
