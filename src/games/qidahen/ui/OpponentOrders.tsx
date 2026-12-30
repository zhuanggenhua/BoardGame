import React from 'react';
import { useTranslation } from 'react-i18next';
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
        <div aria-live="polite">{step.text}</div>
        <span key={step.actor} className="qh-commander"><Envoy faction={step.actor}/></span>
        <ol aria-label={t('board.playback.order')}>{step.snapshot.currentFactionOrder.map(id=>
            <li key={id} aria-current={id===step.actor}>{step.snapshot.factions[id].name}</li>)}</ol>
        <i ref={progress} aria-hidden="true" />
        <nav aria-label={t('board.playback.label')}>
            <button type="button" aria-pressed={p.follow} onClick={()=>p.setFollow(!p.follow)}>{p.follow?t('board.playback.follow'):t('board.playback.free')}</button>
            <button type="button" onClick={()=>p.setSpeed(p.speed?0:1)}>{p.speed?t('board.playback.pause'):t('board.playback.resume')}</button>
            {[1,2,4].map(n=><button key={n} type="button" aria-pressed={p.speed===n} onClick={()=>p.setSpeed(n)}>{n}×</button>)}
            <button type="button" onClick={p.skip} data-testid="qidahen-watch-skip">{p.waiting?t('board.playback.takeOver'):t('board.playback.skip')} »</button>
        </nav>
    </section>;
}
