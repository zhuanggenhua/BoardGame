import { resolveUgcAssetUrl } from '../lib/ugcAssetUrl';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { getExternalGame, getOwnedGame } from '../api/external-games';
import { useAuth } from '../contexts/AuthContext';
import { ExternalGameText } from '../components/external/ExternalGameText';
import { GameRulesDocumentLink } from '../components/external/GameRulesDocumentLink';
import { useExternalPlay } from '../components/external/useExternalPlay';
import { ExternalGameAuthor } from '../components/home/GameAuthorInfo';
import { hasControlCharacters, isSandboxedWebGame, parseExternalUrl, resolveExternalEmbed, type ExternalGame } from '../shared/externalGames';
import { canOpenExternalBrowser, openExternalBrowser } from '../lib/mobile/externalBrowser';
import { SandboxedWebGameFrame } from '../components/external/SandboxedWebGameFrame';
import { NativeExternalRoomGame } from '../components/external/NativeExternalRoomGame';
import { ExternalRoomSession } from '../components/external/ExternalRoomSession';
import { NativeExternalRoomSession } from '../components/external/NativeExternalRoomSession';
import { GameHUD } from '../components/game/framework/widgets/GameHUD';
import './external-game-page.css';

function safeReturnPath(value: string | null) {
    if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\') || hasControlCharacters(value)) return '/';
    try { return new URL(value, window.location.origin).origin === window.location.origin ? value : '/'; }
    catch { return '/'; }
}
// 已核验的游戏依赖原站来源；网址改变后不再授予额外权限。
function externalFrame({ gameId, url, webZipName }: ExternalGame) {
    const verifiedAlice = gameId === 'external-queen-alice' && url === 'https://queen-alice.onwardtool.com/';
    const verifiedMageKnight = gameId === 'external-mage-knight-web' && url === 'http://e7-auto.7skyun.com:41956/';
    const verifiedBoardolBurgundy = gameId === 'external-link-burgundy-boardol' && url === 'http://e7-auto.7skyun.com:10000/';
    const verifiedBoardolGames: Record<string, string> = {
        'external-link-drillers': 'http://e7-auto.7skyun.com:27908/',
        'external-link-kingdom-come': 'http://e7-auto.7skyun.com:15974/',
        'external-link-endeavor-deep-sea': 'http://e7-auto.7skyun.com:30623/',
    };
    const verifiedBoardolGame = verifiedBoardolGames[gameId] === url;
    const verifiedHall = gameId === 'external-link-bghall' && url === 'https://bghall.cn/';
    const hallGames: Record<string, string> = {
        'wonderland-war': 'image', apocalypse: 'image', catan: 'image', terrorscape: 'image', 'little-dark-room': 'image',
        'magical-athlete': 'image', scout: 'image', 'love-letter': 'image', mindbug: 'image', manila: 'image',
        'lifeboat-big-box': 'image', 'dig-your-way-out': 'image', 'fantasy-exploration': 'text', 'pet-hunter': 'text',
    };
    const hallId = gameId.startsWith('external-link-') ? gameId.slice('external-link-'.length) : '';
    const verifiedWonderland = Boolean(hallGames[hallId] && url === `https://bghall.cn/games/${hallId}/${hallGames[hallId]}`);
    const verifiedDune = gameId === 'external-link-dune-imperium' && url === 'https://dune.huangjunhao.xyz/';
    const verifiedSites = (gameId === 'external-link-stellar-echo' && url === 'https://bg.ender-wiggin.com:8443/auth') || (gameId === 'external-link-boardverse' && url === 'https://boardgamesociety.cn/') || (gameId === 'external-link-seven-wonders-duel' && url === 'https://boardgamesociety.cn/online/lobby?game=seven-wonders-duel') || (gameId === 'external-link-world-order' && url === 'https://playworldorder.com/') || (gameId === 'external-link-netrunner' && url === 'https://play.sneakdoorbeta.net/play');
    const verifiedBoardverseVariants = (gameId === 'external-link-splendor-pokemon' && url === 'https://boardgamesociety.cn/online/lobby?game=splendor-pokemon') || (gameId === 'external-link-splendor-duel' && url === 'https://boardgamesociety.cn/online/lobby?game=splendor-duel');
    const verifiedGrail = gameId === 'external-link-asteriated-grail' && url === 'https://ag.ssyy.tech:50000/';
    const verifiedFriends = (gameId === 'external-link-iki' && url === 'https://skfriends.asia:666/games/iki/')
        || (gameId === 'external-link-arknights-splendor' && url === 'https://skfriends.asia:666/games/arknights-splendor/game/')
        || (gameId === 'external-link-camel-race' && url === 'https://skfriends.asia:666/games/camel-race/')
        || (gameId === 'external-link-royal-port' && url === 'https://skfriends.asia:666/games/royal-port/')
        || (gameId === 'external-link-detective' && url === 'https://skfriends.asia:666/?game=crime')
        || (gameId === 'external-link-skfriends' && url === 'https://skfriends.asia:666/');
    const friendsPaths: Record<string, string> = {
        'machi-koro': 'machi-koro', 'classic-chess': 'classic-chess', 'kanto-monopoly': 'kanto-monopoly',
        durian: 'durian', mansions: 'mansions', 'nemesis-lockdown': 'nemesis', root: 'root',
        'alpine-lakes': 'alpine-lakes', cascadia: 'cascadia',
    };
    const friendsId = gameId.startsWith('external-link-') ? gameId.slice('external-link-'.length) : '';
    const verifiedFriendsGame = Boolean(friendsPaths[friendsId] && url === `https://skfriends.asia:666/games/${friendsPaths[friendsId]}/`);
    const ihafSlug = gameId.startsWith('external-link-ihaf-') ? gameId.slice('external-link-ihaf-'.length) : '';
    const verifiedIhaf = Boolean(ihafSlug && /^[a-z0-9-]+$/.test(ihafSlug) && url === `https://ihaf.ai/games/${ihafSlug}`)
        || (gameId === 'external-link-ihaf' && url === 'https://ihaf.ai/')
        || (gameId === 'external-link-sky-team' && url === 'https://ihaf.ai/games/sky-team')
        || (gameId === 'external-link-forest-shuffle' && url === 'https://ihaf.ai/games/forest-shuffle')
        || (gameId === 'external-link-ark-nova' && url === 'https://ihaf.ai/games/ark-nova-base')
        || (gameId === 'external-link-burgundy' && url === 'https://ihaf.ai/games/castles-of-burgundy');
    return {
        src: verifiedAlice ? 'https://onwardtool.com/queen-alice/' : url,
        sandbox: `allow-scripts allow-forms allow-popups${verifiedAlice || verifiedMageKnight || verifiedBoardolBurgundy || verifiedBoardolGame || verifiedHall || verifiedWonderland || verifiedDune || verifiedSites || verifiedBoardverseVariants || verifiedGrail || verifiedFriends || verifiedFriendsGame || verifiedIhaf || webZipName ? ' allow-same-origin' : ''}${verifiedGrail ? ' allow-modals' : ''}`,
    };
}
export default function ExternalGamePage() {
    const { gameId = '' } = useParams();
    const [search] = useSearchParams();
    const roomId = search.get('room');
    if (!roomId) return <ExternalGameLaunch />;
    return <main className="external-page">
        {search.get('native') === '1'
            ? <NativeExternalRoomSession key={roomId} gameId={gameId} roomId={roomId} />
            : <ExternalRoomSession key={roomId} gameId={gameId} roomId={roomId} />}
    </main>;
}

function ExternalGameLaunch() {
    const { t } = useTranslation('lobby');
    const { gameId = '' } = useParams();
    const [search] = useSearchParams();
    const navigate = useNavigate();
    const { token, user, isLoading: authLoading } = useAuth();
    const [playingGameId, setPlayingGameId] = useState<string | null>(null);
    const preview = search.get('preview') === '1';
    const direct = search.get('direct') === '1';
    const [session, setSession] = useState<{ item: ExternalGame; preview: boolean }>();
    const game = useQuery({ queryKey: ['external-game', gameId, preview ? token : null],
        queryFn: () => preview && token ? getOwnedGame(token, gameId) : getExternalGame(gameId),
        enabled: Boolean(gameId) && !authLoading, refetchOnMount: 'always' });
    const liveSession = session?.item.gameId === gameId && session.preview === preview ? session.item : undefined;
    const item = liveSession ?? game.data;
    const embed = item ? resolveExternalEmbed(item, window.location.origin, window.location.protocol) : null;
    const restricted = Boolean(embed?.restricted);
    const safeHttps = embed?.safeHttps ?? true;
    const sameOrigin = embed?.sameOrigin ?? false;
    const checkedDirect = !direct || game.isFetchedAfterMount;
    // Open Agricola 自身的启动代码在 iframe 中只显示原站链接，不启动应用。
    const refusesFrame = item?.gameId === 'external-link-open-agricola' && item.url === 'https://open-agricola.titanxxh.com/';
    const canEmbed = Boolean(embed?.canEmbed && !refusesFrame && checkedDirect && (!direct || (item?.embedStatus === 'allowed' && item.embedCheckedUrl === item.url)));
    const autoPlay = Boolean(item && canEmbed && !preview && game.isSuccess);
    const playing = Boolean(liveSession) || playingGameId === gameId || autoPlay;
    const ready = Boolean(liveSession || (game.isSuccess && (!item?.webZipName || game.isFetchedAfterMount)));
    useExternalPlay(gameId, token ?? null, playing && !authLoading && ready && canEmbed);
    const returnPath = safeReturnPath(search.get('from'));
    // 后台刷新收录详情时，已打开的网页包继续使用进场时的地址。
    if (!liveSession && playing && ready && canEmbed && item?.webZipName) setSession({ item, preview });
    if (!liveSession && playingGameId === gameId && (game.isError || (game.isSuccess && !canEmbed))) setPlayingGameId(null);
    useEffect(() => {
        if (preview || !game.isSuccess || !item || canEmbed || !checkedDirect) return;
        if (direct && item.directLink) {
            try {
                const url = parseExternalUrl(item.url).href;
                if (canOpenExternalBrowser(url)) {
                    void openExternalBrowser(url).then(() => navigate(returnPath, { replace: true })).catch(() => navigate(`/?game=${encodeURIComponent(gameId)}`, { replace: true }));
                } else window.location.assign(url);
            } catch { navigate(`/?game=${encodeURIComponent(gameId)}`, { replace: true }); }
            return;
        }
        navigate(`/?game=${encodeURIComponent(gameId)}`, { replace: true });
    }, [canEmbed, checkedDirect, direct, game.isSuccess, gameId, item, navigate, preview, returnPath]);
    const leave = () => {
        setSession(undefined);
        setPlayingGameId(null);
        navigate(returnPath);
    };
    if (!liveSession && (game.isPending || (direct && !checkedDirect && !game.isError) || (item?.webZipName && game.isSuccess && !ready))) return <main className="external-game-message" role="status">{t('platform.externalGamePage.loading')}</main>;
    if ((!liveSession && game.isError) || !item) return <main className="external-game-message"><p role="alert">{t('platform.externalGamePage.loadFailed', { message: game.error instanceof Error ? game.error.message : t('platform.retry') })}</p><button onClick={() => void game.refetch()}>{t('platform.retry')}</button><button onClick={leave}>{t('platform.externalGamePage.back')}</button></main>;
    if (!preview && !canEmbed) return <main className="external-game-message" role="status">{t('platform.externalGamePage.openingDetails')}</main>;
    return <main className="external-page">
        {!playing && <div className="external-details">
            <button className="external-back" type="button" onClick={leave}>← {t('platform.externalGamePage.back')}</button>
            <div className="external-details-grid">
                <div className="external-cover">{item.coverUrl ? <img src={resolveUgcAssetUrl(item.coverUrl)} alt={t('platform.externalGamePage.coverAlt', { name: item.name })} /> : <div className="external-cover-placeholder"><span>{t('platform.externalGamePage.externalGame')}</span><strong>{item.name}</strong><small>{item.author}</small></div>}</div>
                <section className="external-summary">
                    <span className="external-eyebrow">{t('platform.externalGamePage.externalGame')}</span><h1>{item.name}</h1>
                    {preview && !item.published && <p className="external-notice">{t('platform.externalGamePage.unpublishedPreview')}</p>}
                    <p className="external-author"><ExternalGameAuthor author={item.author} uploaderName={item.uploaderName} authorProfileUrl={item.authorProfileUrl} gameId={item.gameId} gameName={item.name}
                        isOwner={Boolean(user && item.ownerUserId === user.id)} onManageWorks={() => navigate('/?section=profile&tab=works')} /></p>
                    <p className="external-description"><ExternalGameText text={item.description} /></p>
                    <GameRulesDocumentLink document={item.rulesDocument} />
                    {item.rules && <details><summary>{t('platform.externalGamePage.rules')}</summary><p className="external-description"><ExternalGameText text={item.rules} /></p></details>}
                    <p className="external-meta">{item.minPlayers && item.maxPlayers ? t('platform.externalGamePage.playerRange', { min: item.minPlayers, max: item.maxPlayers }) : t('platform.externalGamePage.playersUnknown')}{item.durationMinutes ? ` · ${t('platform.externalGamePage.durationMinutes', { minutes: item.durationMinutes })}` : ''}</p>
                    {restricted && <p className="external-notice" role="status">{item.embedReason || t('platform.externalGamePage.embedRestricted')}</p>}
                    {!safeHttps && <p className="external-notice">{t('platform.externalGamePage.insecureHttp')}</p>}
                    {sameOrigin && <p className="external-notice">{t('platform.externalGamePage.sameOrigin')}</p>}
                    <div className="external-actions">
                        {canEmbed && <button className="external-primary" type="button" onClick={() => setPlayingGameId(gameId)}>{t('platform.externalGamePage.start')}</button>}
                    </div>
                </section>
            </div>
        </div>}
        {playing && canEmbed && <div className="external-player">
            {item.roomAdapter === 'vale-webrtc' && search.get('createRoom') === '1'
                ? <NativeExternalRoomGame key={gameId} gameId={gameId} entry={item.url}
                    title={t('platform.externalGamePage.iframeTitle', { name: item.name })} autoOpen={search.get('createRoom') === '1'} />
                : isSandboxedWebGame(item)
                ? <SandboxedWebGameFrame key={gameId} gameId={gameId} entry={item.url} title={t('platform.externalGamePage.iframeTitle', { name: item.name })} />
                : <iframe key={gameId} title={t('platform.externalGamePage.iframeTitle', { name: item.name })} {...externalFrame(item)} referrerPolicy="no-referrer" />}
            <GameHUD mode="external" gameId={gameId} onLeave={leave} />
        </div>}
    </main>;
}
