import '../external/platform-external-status.css';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { getExternalGame, getExternalLeaderboard } from '../../api/external-games';
import { useAuth } from '../../contexts/AuthContext';
import { ExternalGameText } from '../external/ExternalGameText';
import { GameRulesButton } from './GameRulesButton';
import { isSandboxedWebGame, playerOptionsFromRange, resolveExternalEmbed } from '../../shared/externalGames';
import { HomeGameDetailsPresentation } from './HomeGameDetailsPresentation';
import { PlatformGameDetails } from './PlatformGameDetails';
import { PlatformFavoriteButton } from './PlatformFavoriteButton';
import { PlatformLikeButton } from './PlatformLikeButton';
import { PlatformExternalCover } from './PlatformExternalCover';
import { ExternalGameAuthor } from './GameAuthorInfo';
import { writeSessionStorageItem } from '../../lib/browserStorage';
import { canOpenExternalBrowser, openExternalBrowser } from '../../lib/mobile/externalBrowser';
import { isNativeAndroidRuntime } from '../../lib/mobile/androidRuntime';
import { requestAndroidNativeUpdateCheck } from '../../lib/mobile/androidNativeUpdates';
import { DetailsPrimaryButton } from '../common/DetailsPrimaryButton';
import { CreateExternalRoomDialog } from '../external/CreateExternalRoomDialog';
import { ExternalRoomList } from '../external/ExternalRoomList';
import { GameReviews } from '../review/GameReviewSection';
import { GameDetailsChangelogSection } from '../lobby/GameDetailsChangelogSection';
import { LeaderboardRow } from '../lobby/LeaderboardRow';

interface ExternalGameDetailsProps {
    gameId: string;
    onClose: () => void;
    closeOnBackdrop?: boolean;
    presentation?: 'modal' | 'inline';
    onRequireLogin?: () => void;
    onNavigate?: () => void;
}

function ExternalLeaderboard({ gameId }: { gameId: string }) {
    const { t } = useTranslation('lobby');
    const query = useQuery({ queryKey: ['external-leaderboard', gameId], queryFn: () => getExternalLeaderboard(gameId) });
    if (query.isPending) return <p className="platform-external-status" role="status">{t('externalLeaderboard.loading')}</p>;
    if (query.isError) return <p className="platform-external-status" role="alert">{t('externalLeaderboard.failed')}</p>;
    if (!query.data.leaderboard.length) return <p className="platform-external-status">{t('externalLeaderboard.empty')}</p>;
    return <div className="space-y-1">{query.data.leaderboard.map((row, index) => <LeaderboardRow key={`${row.name}-${index}`} index={index} name={row.name} value={t('externalLeaderboard.bestScore', { score: row.score })} detail={t('externalLeaderboard.games', { count: row.games })} />)}</div>;
}

/** 外部游戏详情复用平台抽屉，支持房间的游戏优先展示建房入口。 */
export function ExternalGameDetails({ gameId, onClose, closeOnBackdrop = true, presentation = 'modal', onRequireLogin, onNavigate }: ExternalGameDetailsProps) {
    const { t } = useTranslation('lobby');
    const navigate = useNavigate();
    const { user } = useAuth();
    const [tab, setTab] = useState<'lobby' | 'changelog' | 'reviews' | 'leaderboard'>('lobby');
    const [showRoomDialog, setShowRoomDialog] = useState(false);
    const game = useQuery({ queryKey: ['external-game', gameId], queryFn: () => getExternalGame(gameId), enabled: Boolean(gameId) });
    const item = game.data;
    const embed = item ? resolveExternalEmbed(item, window.location.origin, window.location.protocol) : null;
    const supportsRooms = Boolean(item?.roomProtocol && embed?.canEmbed);
    const activeTab = !supportsRooms && (tab === 'lobby' || tab === 'leaderboard') ? 'changelog' : tab;
    const nativeBrowser = item ? !isSandboxedWebGame(item) && canOpenExternalBrowser(item.url) : false;
    const startPlay = () => {
        const from = `${window.location.pathname}${window.location.search}`;
        const scroller = document.querySelector('.platform-home-main');
        const scroll = scroller && scroller.scrollHeight > scroller.clientHeight ? scroller.scrollTop : window.scrollY;
        writeSessionStorageItem('bg-external-return', JSON.stringify({ url: from, scroll }));
        onNavigate?.();
        navigate(`/external/${encodeURIComponent(gameId)}?from=${encodeURIComponent(from)}`);
    };
    const thumbnail = item && <PlatformExternalCover name={item.name} coverUrl={item.coverUrl} />;
    return <HomeGameDetailsPresentation presentation={presentation} onClose={onClose} closeOnBackdrop={closeOnBackdrop} containerClassName="p-0 home-game-details-layer">
        {game.isError ? <div className="platform-game-details" role="alert">{t('platform.externalGamePage.loadFailed', { message: game.error instanceof Error ? game.error.message : t('platform.retry') })}
                <button type="button" onClick={onClose}>{t('common:close')}</button></div>
            : game.isPending || !item ? <div className="platform-game-details" role="status">{t('platform.externalGamePage.loading')}</div>
            : <PlatformGameDetails presentation={presentation} title={item.name} description={<ExternalGameText text={item.description} />}
                thumbnail={thumbnail} playerOptions={item.roomSetup?.playerCounts ?? playerOptionsFromRange(item.minPlayers, item.maxPlayers)} bestPlayers={item.bestPlayers ?? []}
                onClose={onClose} tabs={[
                    ...(supportsRooms ? [{ id: 'lobby' as const, label: t('tabs.lobby'), mobileLabel: t('tabs.lobbyCompact', { defaultValue: t('tabs.lobby') }) }] : []),
                    { id: 'changelog' as const, label: t('tabs.changelog'), mobileLabel: t('tabs.changelogCompact', { defaultValue: t('tabs.changelog') }) },
                    { id: 'reviews' as const, label: t('tabs.reviews'), mobileLabel: t('tabs.reviewsCompact', { defaultValue: t('tabs.reviews') }) },
                    ...(supportsRooms ? [{ id: 'leaderboard' as const, label: t('tabs.leaderboard'), mobileLabel: t('tabs.leaderboardCompact', { defaultValue: t('tabs.leaderboard') }) }] : []),
                ]} selectedTab={activeTab} onTab={setTab}
                primaryActions={supportsRooms
                    ? <DetailsPrimaryButton data-testid="external-game-create-room" onClick={() => setShowRoomDialog(true)}>{t('actions.createRoom')}</DetailsPrimaryButton>
                    : embed?.canEmbed
                    ? <DetailsPrimaryButton data-testid="external-game-play" onClick={startPlay}>{t('platform.externalGamePage.start')}</DetailsPrimaryButton>
                    : nativeBrowser
                    ? <DetailsPrimaryButton data-testid="external-game-native-play" onClick={() => void openExternalBrowser(item!.url, item!.preferredOrientation).catch(() => window.alert(t('platform.externalGamePage.loadFailed', { message: t('platform.retry') })))}>{t('platform.externalGamePage.openOriginal')} ↗</DetailsPrimaryButton>
                    : isNativeAndroidRuntime()
                    ? <button type="button" onClick={() => requestAndroidNativeUpdateCheck({ interactive: true })}>{t('platform.externalGamePage.updateAppForBrowser')}</button>
                    : <a data-testid="external-game-open-site" className="platform-details-open-site" href={item.url} target="_blank" rel="noopener noreferrer" onClick={event => { if (!window.confirm(t('platform.externalGamePage.externalNavigationConfirm'))) event.preventDefault(); }}>{t('platform.externalGamePage.openOriginal')} ↗</a>}
                secondaryActions={<>
                    {supportsRooms && <button type="button" data-testid="external-game-play"
                        onClick={startPlay}>{t('platform.externalGamePage.start')}</button>}
                    <PlatformFavoriteButton gameId={item.gameId} title={item.name} />
                    <PlatformLikeButton gameId={item.gameId} title={item.name} onRequireLogin={onRequireLogin} />
                    <GameRulesButton title={item.name} document={item.rulesDocument} documents={item.rulesDocuments} text={item.rules} />
                </>}
                author={<ExternalGameAuthor author={item.author} authorProfileUrl={item.authorProfileUrl} gameId={item.gameId} gameName={item.name}
                    uploaderName={item.uploaderName} isOwner={Boolean(user && item.ownerUserId === user.id)}
                    onManageWorks={() => { onNavigate?.(); navigate('/?section=profile&tab=works'); }} />}>
                {embed?.restricted && !nativeBrowser && <p className="platform-details-notice" role="status">{item.embedReason || t(embed.externalOnly ? 'platform.externalGamePage.externalSiteOnly' : 'platform.externalGamePage.embedRestricted')}</p>}
                {embed && !embed.safeHttps && <p className="platform-details-notice">{t('platform.externalGamePage.insecureHttp')}</p>}
                {embed?.sameOrigin && <p className="platform-details-notice">{t('platform.externalGamePage.sameOrigin')}</p>}
                {supportsRooms && activeTab === 'lobby' ? <ExternalRoomList gameId={item.gameId} /> : null}
                {activeTab === 'changelog' && <GameDetailsChangelogSection gameId={item.gameId} />}
                {activeTab === 'reviews' && <GameReviews gameId={item.gameId} />}
                {activeTab === 'leaderboard' && supportsRooms && <ExternalLeaderboard gameId={item.gameId} />}
            </PlatformGameDetails>}
        {item && supportsRooms && showRoomDialog && <CreateExternalRoomDialog key={item.url} game={item} onClose={() => setShowRoomDialog(false)} />}
    </HomeGameDetailsPresentation>;
}
