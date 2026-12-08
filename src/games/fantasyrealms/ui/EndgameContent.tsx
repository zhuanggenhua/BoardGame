import React from 'react';
import { RotateCcw } from 'lucide-react';
import type { GameOverResult } from '../../../components/game/framework/widgets/EndgameOverlay';
import type { RematchButtonProps } from '../../../components/game/framework/widgets/RematchActions';
import './endgame.css';

export type FantasyRealmsEndgameOutcome = 'victory' | 'defeat' | 'draw' | 'gameOver';

export function resolveFantasyRealmsEndgameOutcome(
    result?: GameOverResult,
    playerID?: string | null,
): FantasyRealmsEndgameOutcome {
    const winners = result?.winners?.map(String)
        ?? (result?.winner !== undefined ? [String(result.winner)] : []);
    const isDraw = result?.draw === true;
    const me = playerID != null ? String(playerID) : undefined;
    const isWinner = me !== undefined && winners.includes(me);
    const isLoser = me !== undefined && winners.length > 0 && !isWinner;
    return isDraw ? 'draw' : isWinner ? 'victory' : isLoser ? 'defeat' : 'gameOver';
}

export function FantasyRealmsRematchButton({ role, label, onClick, disabled }: RematchButtonProps): React.ReactNode {
    if (role === 'restarting') {
        return (
            <div data-testid="rematch-restarting" role="status" className="fr-endgame__button">
                {label}
            </div>
        );
    }

    const isPrimary = role === 'playAgain' || role === 'vote';
    return (
        <button
            type="button"
            data-testid={'fantasyrealms-endgame-' + role}
            onClick={onClick}
            disabled={disabled}
            className={isPrimary ? 'fr-endgame__button fr-endgame__button--primary' : 'fr-endgame__button'}
        >
            {isPrimary && <RotateCcw size={14} className="shrink-0" aria-hidden="true" />}
            {label}
        </button>
    );
}
