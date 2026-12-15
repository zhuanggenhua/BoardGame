/* @vitest-environment happy-dom */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RoomInviteFloatingBanner } from '../RoomInviteFloatingBanner';
import * as matchStatusModule from '../../../../../hooks/match/useMatchStatus';
import * as matchApi from '../../../../../services/matchApi';
import * as utilsModule from '../../../../../lib/utils';

const mockSuccess = vi.fn();
const mockError = vi.fn();

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, params?: Record<string, unknown>) => {
            if (key === 'matchRoom.inviteBanner.waiting') {
                return `等待玩家加入 ${params?.occupied}/${params?.total}`;
            }
            return key;
        },
    }),
}));

vi.mock('../../../../../contexts/ToastContext', () => ({
    useToast: () => ({
        success: mockSuccess,
        error: mockError,
    }),
}));

describe('RoomInviteFloatingBanner', () => {
    beforeEach(() => {
        vi.restoreAllMocks();
        mockSuccess.mockReset();
        mockError.mockReset();
    });

    it('人数未满时显示悬浮条，点击可一键复制免密邀请链接', async () => {
        vi.spyOn(matchStatusModule, 'readStoredMatchCredentials').mockReturnValue({
            matchID: 'match-1',
            playerID: '0',
            credentials: 'cred-0',
            inviteToken: 'tok-abc',
        });
        const copySpy = vi.spyOn(utilsModule, 'copyToClipboard').mockResolvedValue(true);

        render(
            <RoomInviteFloatingBanner
                gameId="smashup"
                matchId="match-1"
                playerId="0"
                credentials="cred-0"
                isSpectatorRoute={false}
                players={[
                    { id: 0, name: 'Host', isConnected: true },
                    { id: 1 },
                ]}
            />,
        );

        expect(screen.getByTestId('room-invite-floating-banner')).toBeTruthy();
        expect(screen.getByText('等待玩家加入 1/2')).toBeTruthy();

        fireEvent.click(screen.getByTestId('room-invite-copy-button'));

        await waitFor(() => {
            expect(copySpy).toHaveBeenCalledWith(
                `${window.location.origin}/play/smashup/match/match-1?join=true&invite=tok-abc`,
            );
            expect(mockSuccess).toHaveBeenCalledWith('matchRoom.inviteBanner.copiedToast');
        });
    });

    it('本地无 inviteToken 时自动向服务端拉取并缓存后复制', async () => {
        vi.spyOn(matchStatusModule, 'readStoredMatchCredentials').mockReturnValue({
            matchID: 'match-2',
            playerID: '0',
            credentials: 'cred-0',
        });
        const persistSpy = vi.spyOn(matchStatusModule, 'persistMatchCredentials').mockImplementation(() => {});
        const fetchSpy = vi.spyOn(matchApi, 'getMatchInviteToken').mockResolvedValue({ inviteToken: 'fetched-tok' });
        const copySpy = vi.spyOn(utilsModule, 'copyToClipboard').mockResolvedValue(true);

        render(
            <RoomInviteFloatingBanner
                gameId="dicethrone"
                matchId="match-2"
                playerId="0"
                credentials="cred-0"
                isSpectatorRoute={false}
                players={[
                    { id: 0, name: 'Host', isConnected: true },
                    { id: 1 },
                ]}
            />,
        );

        fireEvent.click(screen.getByTestId('room-invite-copy-button'));

        await waitFor(() => {
            expect(fetchSpy).toHaveBeenCalledWith('dicethrone', 'match-2', {
                playerID: '0',
                credentials: 'cred-0',
            });
            expect(persistSpy).toHaveBeenCalledWith('match-2', expect.objectContaining({
                inviteToken: 'fetched-tok',
            }));
            expect(copySpy).toHaveBeenCalledWith(
                `${window.location.origin}/play/dicethrone/match/match-2?join=true&invite=fetched-tok`,
            );
        });
    });

    it('人数坐满或观战模式时不渲染悬浮条，点击关闭可收起', () => {
        const { rerender } = render(
            <RoomInviteFloatingBanner
                gameId="smashup"
                matchId="match-1"
                playerId="0"
                credentials="cred-0"
                isSpectatorRoute={false}
                players={[
                    { id: 0, name: 'Host', isConnected: true },
                    { id: 1, name: 'Guest', isConnected: true },
                ]}
            />,
        );
        expect(screen.queryByTestId('room-invite-floating-banner')).toBeNull();

        rerender(
            <RoomInviteFloatingBanner
                gameId="smashup"
                matchId="match-1"
                playerId="0"
                credentials="cred-0"
                isSpectatorRoute={true}
                players={[
                    { id: 0, name: 'Host', isConnected: true },
                    { id: 1 },
                ]}
            />,
        );
        expect(screen.queryByTestId('room-invite-floating-banner')).toBeNull();

        rerender(
            <RoomInviteFloatingBanner
                gameId="smashup"
                matchId="match-1"
                playerId="0"
                credentials="cred-0"
                isSpectatorRoute={false}
                players={[
                    { id: 0, name: 'Host', isConnected: true },
                    { id: 1 },
                ]}
            />,
        );
        expect(screen.getByTestId('room-invite-floating-banner')).toBeTruthy();

        fireEvent.click(screen.getByTestId('room-invite-dismiss-button'));
        expect(screen.queryByTestId('room-invite-floating-banner')).toBeNull();
    });
});
