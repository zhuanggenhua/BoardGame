import { getQidahenPrintedLevel } from '../domain/troopCompat';
import { QidahenArmyBlock } from './QidahenArmyBlock';
import type { QidahenMapToken, QidahenTroopKind } from '../domain/types';

export type QidahenBattleSide = 'attacker' | 'defender';

export function QidahenBattleRoster({
    tokens,
    kinds,
    side,
    damage = 0,
    levels,
    remaining,
    strike,
}: {
    tokens: readonly QidahenMapToken[];
    kinds?: ReadonlySet<QidahenTroopKind>;
    side: QidahenBattleSide;
    damage?: number;
    levels?: ReadonlyMap<string, number>;
    remaining?: Readonly<Record<string, number>>;
    strike?: boolean;
}) {
    // 同组中有的棋子会溃散，有的仅降级。按每枚棋子的最终去向拆组。
    const groups = new Map<string, { tokens: QidahenMapToken[]; before?: number; after?: number }>();
    for (const token of tokens) {
        const before = token.troopKind
            ? ((token.pieceId ? levels?.get(token.pieceId) : undefined) ?? getQidahenPrintedLevel(token.rotationDeg))
            : undefined;
        const after = token.troopKind && token.pieceId ? remaining?.[token.pieceId] : undefined;
        const key = JSON.stringify([token.faction, token.troopKind, token.imageSrc, before, after]);
        const group = groups.get(key);
        if (group) group.tokens.push(token);
        else groups.set(key, { tokens: [token], before, after });
    }
    return (
        <div
            data-impact={damage > 0 ? 'hit' : undefined}
            className="qh-ranks flex min-h-[82px] shrink-0 gap-1.5 overflow-x-auto px-1.5 py-1.5 [justify-content:safe_center]"
            data-testid={`qidahen-battle-roster-${side}`}
        >
            {[...groups].map(
                ([
                    key,
                    {
                        tokens: [token, ...rest],
                        before,
                        after,
                    },
                ]) => {
                    const changed = before != null && after != null && after !== before;
                    const active = kinds != null && token.troopKind != null && kinds.has(token.troopKind);
                    return (
                        <div
                            key={key}
                            className={`relative flex w-[82px] shrink-0 flex-col items-center gap-0.5 ${kinds && !active && !changed ? 'opacity-65' : ''}`}
                            data-rank-from={before}
                            data-rank-to={after}
                            data-strike={active && strike ? token.troopKind : undefined}
                            data-qidahen-arena-unit={side}
                            data-qidahen-arena-active={active ? 'true' : 'false'}
                            data-piece-ids={[token, ...rest].map((piece) => piece.pieceId).join(' ')}
                        >
                            <QidahenArmyBlock
                                imageSrc={token.imageSrc}
                                faction={token.faction}
                                kind={token.troopKind ?? 'standard'}
                                level={after === 0 ? undefined : (after ?? before)}
                                rotation={token.rotationDeg}
                                quantity={rest.length + 1}
                                className={`isolate size-[82px] rounded-full ${active ? 'ring-2 ring-amber-200' : ''}`}
                            />
                            {(rest.length > 0 || changed) && (
                                <span className="flex items-center gap-2 text-base font-black leading-5 tabular-nums">
                                    {rest.length > 0 && (
                                        <span>
                                            ×{rest.length + 1}
                                            {changed ? ' ·' : ''}
                                        </span>
                                    )}
                                    {changed && (
                                        <span className="text-[#ffac85]">
                                            {before} → {after}
                                        </span>
                                    )}
                                </span>
                            )}
                        </div>
                    );
                },
            )}
        </div>
    );
}
