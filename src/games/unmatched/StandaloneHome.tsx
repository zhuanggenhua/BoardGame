import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import type { GameStandaloneHomeProps } from '../gameRuntimeAdapter';
import { readStoredMatchCredentials } from '../../hooks/match/useMatchStatus';
import { createUnmatchedOnlineClient } from './onlineClientAdapter';
import { mountUnmatchedUi } from './ui/app.mjs';
import { FriendsChatModal } from '../../components/social/FriendsChatModal';
import { FeedbackModal } from '../../components/system/FeedbackModal';

type UnmatchedStartConfig = {
    boardId: string;
    decks: string[];
    bot: boolean;
    playerCount?: 2 | 4;
    challenge?: { slug: string; difficulty?: string };
};

export default function UnmatchedStandaloneHome({ onExitToLobby }: GameStandaloneHomeProps) {
    const { t, i18n } = useTranslation(['game-unmatched', 'lobby']);
    const { token, user } = useAuth();
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const entry = searchParams.get('entry');
    const host = useRef<HTMLDivElement>(null);
    const [friendsOpen, setFriendsOpen] = useState(false);
    const [feedbackOpen, setFeedbackOpen] = useState(false);
    const controller = useRef<ReturnType<typeof mountUnmatchedUi> | null>(null);
    const authRef = useRef({ userId: user?.id ?? null, token, username: user?.username ?? null, t });
    authRef.current = { userId: user?.id ?? null, token, username: user?.username ?? null, t };

    useEffect(() => {
        if (!host.current) return;
        const homeReturn = encodeURIComponent('/play/unmatched/home');
        const onlineClient = createUnmatchedOnlineClient({
            getAuth: () => authRef.current,
            onNavigateToMatch: (matchId, playerId) => {
                controller.current?.dispose();
                controller.current = null;
                navigate(`/play/unmatched/match/${matchId}?playerID=${encodeURIComponent(playerId)}&returnTo=${homeReturn}`);
            },
        });
        controller.current = mountUnmatchedUi(host.current, {
            initialScreen: entry === 'create-online' ? 'create_online' : entry === 'single' ? 'game_setup' : 'landing',
            openFriends: () => setFriendsOpen(true),
            openFeedback: () => setFeedbackOpen(true),
            locale: i18n.language,
            onlineClient,
            choice: () => {},
            configure: () => {},
            start: (config: UnmatchedStartConfig) => {
                const params = new URLSearchParams();
                if (config.boardId) params.set('boardId', config.boardId);
                if (config.decks?.[0]) params.set('p1', config.decks[0]);
                if (config.decks?.[1]) params.set('p2', config.decks[1]);
                if (config.decks?.[2]) params.set('p3', config.decks[2]);
                if (config.decks?.[3]) params.set('p4', config.decks[3]);
                if (config.playerCount) params.set('players', String(config.playerCount));
                params.set('bot', config.bot ? '1' : '0');
                params.set('seat1', config.bot ? 'local-ai' : 'human');
                params.set('quickStart', '1');
                params.set('returnTo', '/play/unmatched/home');
                if (config.challenge?.slug) {
                    params.set('challenge', config.challenge.slug);
                    if (config.challenge.difficulty) {
                        params.set('difficulty', config.challenge.difficulty);
                    }
                }
                controller.current?.dispose();
                controller.current = null;
                navigate(`/play/unmatched/local?${params.toString()}`);
            },
            resign: () => {},
            exit: onExitToLobby,
            quitLanding: () => {
                controller.current?.dispose();
                controller.current = null;
                onExitToLobby();
            },
            startTutorial: () => {
                controller.current?.dispose();
                controller.current = null;
                navigate(`/play/unmatched/tutorial?returnTo=${homeReturn}`);
            },
            reconnectActiveMatch: (matchId: string) => {
                const stored = readStoredMatchCredentials(matchId);
                const playerId = stored?.playerID || '0';
                controller.current?.dispose();
                controller.current = null;
                navigate(`/play/unmatched/match/${matchId}?playerID=${encodeURIComponent(playerId)}&returnTo=${homeReturn}`);
            },
            reset: () => {},
            onlineHero: () => {},
            onlineStart: () => {},
            tutorialNext: () => {},
        });
        return () => {
            controller.current?.dispose();
            controller.current = null;
            onlineClient.dispose();
        };
    }, [entry, i18n.language, navigate, onExitToLobby]);

    return <><div ref={host} className="unmatched-board-root" />{friendsOpen && <FriendsChatModal isOpen onClose={() => setFriendsOpen(false)} />}{feedbackOpen && <FeedbackModal onClose={() => setFeedbackOpen(false)} />}</>;
}
