import type { ReactNode } from 'react';
import { OptimizedImage } from '../../../components/common/media/OptimizedImage';
import type { QidahenFactionId } from '../domain/types';
import { QIDAHEN_FACTION_MARKER_ASSET } from './factionSelectionCopy';

// 三方的虚构使者，不对应任何武将或未公开的棋子。
export function Envoy({ faction }: { faction: QidahenFactionId }) {
    return <span aria-hidden="true" className="qh-portrait" data-realm={faction} />;
}

export function DecisionHeading({ title, kicker, faction }: {
    title: ReactNode; kicker?: ReactNode; faction?: QidahenFactionId;
}) {
    return <header>
        {faction && <OptimizedImage src={QIDAHEN_FACTION_MARKER_ASSET[faction]} alt="" className="qh-envoy" />}
        <div>{kicker && <small>{kicker}</small>}<h2>{title}</h2></div>
    </header>;
}

export function DecisionOptions<T extends {id: string; label: string; detail?: string}>({
    prefix, choices, onChoose, disabled, recommended,
}: {
    prefix: string; choices: readonly T[]; onChoose: (choice: T) => void;
    disabled?: (choice: T) => boolean; recommended?: readonly string[];
}) {
    return <div className="qh-alternatives">{choices.map(choice =>
        <button type="button" key={choice.id} className="qh-alternative"
            data-testid={prefix + choice.id} disabled={disabled?.(choice)}
            data-qidahen-tutorial-recommended={recommended?.includes(choice.id) || undefined}
            onClick={() => onChoose(choice)}>
            <strong>{choice.label}</strong>
            {choice.detail && <span>{choice.detail}</span>}
        </button>)}</div>;
}
