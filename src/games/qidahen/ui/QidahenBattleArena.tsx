import type { ComponentProps } from 'react';
import { playSound } from '../../../lib/audio/useGameAudio';
import { HudPortal } from '../../../core/ui/portal';
import { UI_Z_INDEX } from '../../../core';
import { QidahenBattleRollSequence } from './QidahenBattleRollSequence';
import './campaignBattle.css';

type Props = Omit<ComponentProps<typeof QidahenBattleRollSequence>, 'fixedSides' | 'onCue'>;

/** 原地图占满视口。仅将边缘读数和投骰画布提到不随镜头缩放的层。 */
export function QidahenBattleArena(props: Props) {
    return (
        <HudPortal>
            <div className="qh-battle" data-testid="qidahen-battle-arena" style={{ zIndex: UI_Z_INDEX.modalContent }}>
                <div data-testid="qidahen-battle-roll-overlay">
                    <QidahenBattleRollSequence {...props} onCue={playSound} fixedSides />
                </div>
            </div>
        </HudPortal>
    );
}
