import { useTranslation } from 'react-i18next';
import { useEffect, useRef, useState } from 'react';
import { OptimizedImage } from '../../../components/common/media/OptimizedImage';
import type { QidahenMapToken } from '../domain/types';
import type { Miniature } from './armySculpture';

type Props = {
    faction: QidahenMapToken['faction'];
    kind: Miniature;
    imageSrc?: string;
    rotation?: number;
    level?: number;
    quantity?: number;
    className: string;
    showcase?: boolean;
};

export function QidahenArmyBlock({
    faction,
    kind,
    imageSrc,
    rotation,
    level,
    quantity = 1,
    className,
    showcase = false,
}: Props) {
    const { t } = useTranslation('game-qidahen');
    const ref = useRef<HTMLCanvasElement>(null);
    const [failed, setFailed] = useState(false);
    const visibleLevel = kind === 'standard' || kind === 'population' ? undefined : level;
    useEffect(() => {
        const target = ref.current;
        if (!target) return;
        let alive = true,
            release: (() => void) | undefined;
        import('./armySculpture')
            .then(({ mountFigure }) => {
                if (!alive) return;
                release = mountFigure(target, kind, faction, showcase, visibleLevel, imageSrc);
            })
            .catch((error) => {
                if (alive) {
                    console.error('七大恨棋子渲染失败', error);
                    setFailed(true);
                }
            });
        return () => {
            alive = false;
            release?.();
            delete target.dataset.rendered;
        };
    }, [kind, faction, showcase, visibleLevel, imageSrc]);
    const size = showcase ? 480 : 192;
    return (
        <span
            className={`qh-piece relative isolate block shrink-0 ${className}`}
            data-qidahen-army-block={failed ? 'unavailable' : 'miniature'}
            aria-hidden="true"
        >
            {quantity > 1 && <span data-qidahen-army-stack-layers="true" className="qh-base" />}
            {!failed ? (
                <canvas
                    key={faction + kind}
                    ref={ref}
                    data-figure={kind}
                    data-model-level={visibleLevel}
                    width={size}
                    height={size}
                    className="size-full"
                />
            ) : imageSrc && kind !== 'standard' ? (
                <OptimizedImage
                    src={imageSrc}
                    alt=""
                    placeholder={false}
                    draggable={false}
                    className="absolute inset-0 size-full object-contain"
                    style={{ transform: `rotate(${rotation ?? 0}deg)` }}
                />
            ) : (
                <span className="qh-insignia">{{ ming: '明', jin: '金', mongol: '蒙', neutral: '兵' }[faction]}</span>
            )}
            {visibleLevel != null && <span className="qh-rank">{t('releaseUi.rank', { level: visibleLevel })}</span>}
        </span>
    );
}
