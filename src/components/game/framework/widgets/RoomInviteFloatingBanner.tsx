import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Link2, Loader2, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { HudPortal, UI_Z_INDEX } from '../../../../core';
import { useToast } from '../../../../contexts/ToastContext';
import { persistMatchCredentials, readStoredMatchCredentials } from '../../../../hooks/match/useMatchStatus';
import { copyToClipboard } from '../../../../lib/utils';
import * as matchApi from '../../../../services/matchApi';
import { buildMatchInviteUrl, isValidRoomInviteToken } from '../../../../shared/roomInvite';

export interface RoomInviteFloatingBannerPlayer {
    id: number;
    name?: string | null;
    isConnected?: boolean;
}

export interface RoomInviteFloatingBannerProps {
    gameId?: string;
    matchId?: string;
    playerId?: string;
    credentials?: string;
    isSpectatorRoute: boolean;
    players: RoomInviteFloatingBannerPlayer[];
}

export function RoomInviteFloatingBanner({
    gameId,
    matchId,
    playerId,
    credentials,
    isSpectatorRoute,
    players,
}: RoomInviteFloatingBannerProps) {
    const { t } = useTranslation('lobby');
    const toast = useToast();
    const [dismissed, setDismissed] = useState(false);
    const [copied, setCopied] = useState(false);
    const [isCopying, setIsCopying] = useState(false);
    const copiedTimerRef = useRef<number | null>(null);

    useEffect(() => {
        setDismissed(false);
        setCopied(false);
    }, [matchId]);

    useEffect(() => () => {
        if (copiedTimerRef.current !== null) {
            window.clearTimeout(copiedTimerRef.current);
            copiedTimerRef.current = null;
        }
    }, []);

    const totalSeats = players.length;
    const occupiedSeats = players.filter((player) => Boolean(player.name?.trim())).length;
    const shouldDisplay = Boolean(
        !dismissed
        && !isSpectatorRoute
        && gameId
        && matchId
        && playerId
        && credentials
        && totalSeats > 1
        && occupiedSeats > 0
        && occupiedSeats < totalSeats,
    );

    const handleCopyInvite = useCallback(async () => {
        if (!gameId || !matchId || !playerId || !credentials || isCopying) {
            return;
        }
        setIsCopying(true);
        try {
            const stored = readStoredMatchCredentials(matchId);
            let inviteToken = isValidRoomInviteToken(stored?.inviteToken) ? stored.inviteToken : undefined;
            if (!inviteToken) {
                const fetched = await matchApi.getMatchInviteToken(gameId, matchId, {
                    playerID: playerId,
                    credentials,
                });
                if (isValidRoomInviteToken(fetched?.inviteToken)) {
                    inviteToken = fetched.inviteToken;
                    persistMatchCredentials(matchId, {
                        ...(stored ?? { matchID: matchId }),
                        playerID: stored?.playerID ?? playerId,
                        credentials: stored?.credentials ?? credentials,
                        gameName: stored?.gameName ?? gameId,
                        inviteToken,
                    });
                }
            }

            const inviteUrl = buildMatchInviteUrl(window.location.origin, gameId, matchId, inviteToken);
            const ok = await copyToClipboard(inviteUrl);
            if (!ok) {
                toast.error(t('matchRoom.inviteBanner.copyFailed'));
                return;
            }
            setCopied(true);
            toast.success(t('matchRoom.inviteBanner.copiedToast'));
            if (copiedTimerRef.current !== null) {
                window.clearTimeout(copiedTimerRef.current);
            }
            copiedTimerRef.current = window.setTimeout(() => {
                copiedTimerRef.current = null;
                setCopied(false);
            }, 2200);
        } catch {
            toast.error(t('matchRoom.inviteBanner.copyFailed'));
        } finally {
            setIsCopying(false);
        }
    }, [credentials, gameId, isCopying, matchId, playerId, t, toast]);

    if (!shouldDisplay) {
        return null;
    }

    return (
        <HudPortal>
            <div
                className="fixed inset-x-0 flex justify-center pointer-events-none px-3"
                style={{
                    top: 'calc(env(safe-area-inset-top, 0px) + 12px)',
                    zIndex: UI_Z_INDEX.hud,
                }}
            >
                <div
                    data-testid="room-invite-floating-banner"
                    role="status"
                    aria-live="polite"
                    className="pointer-events-auto flex items-center gap-2 rounded-full border border-amber-300/35 bg-slate-950/85 px-3 py-1.5 text-xs text-slate-100 shadow-lg backdrop-blur-md max-w-full"
                >
                    <span className="h-2 w-2 shrink-0 rounded-full bg-amber-400 animate-pulse" aria-hidden="true" />
                    <span className="whitespace-nowrap font-medium text-slate-200">
                        {t('matchRoom.inviteBanner.waiting', { occupied: occupiedSeats, total: totalSeats })}
                    </span>
                    <button
                        type="button"
                        data-testid="room-invite-copy-button"
                        onClick={() => void handleCopyInvite()}
                        disabled={isCopying}
                        className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-400 px-2.5 py-1 text-xs font-semibold text-slate-950 transition hover:bg-amber-300 active:scale-95 disabled:opacity-60 cursor-pointer"
                    >
                        {isCopying ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        ) : copied ? (
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                            <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>
                            {copied
                                ? t('matchRoom.inviteBanner.copied')
                                : t('matchRoom.inviteBanner.copyAction')}
                        </span>
                    </button>
                    <button
                        type="button"
                        data-testid="room-invite-dismiss-button"
                        onClick={() => setDismissed(true)}
                        aria-label={t('matchRoom.inviteBanner.dismiss')}
                        className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-slate-400 transition hover:bg-white/10 hover:text-white cursor-pointer"
                    >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                </div>
            </div>
        </HudPortal>
    );
}
