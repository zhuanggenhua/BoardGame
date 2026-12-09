import React from 'react';
import { useTranslation } from 'react-i18next';
import { BrowserRouter, matchPath, Navigate, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { DebugProvider } from './contexts/DebugContext';
import { TutorialProvider } from './contexts/TutorialContext';
import { AuthProvider } from './contexts/AuthContext';
import { SocialProvider } from './contexts/SocialContext';
import { CursorPreferenceProvider } from './core/cursor/CursorPreferenceContext';
import { useTokenRefresh } from './hooks/useTokenRefresh';
import { ModalStackProvider, useModalStack } from './contexts/ModalStackContext';
import { ToastProvider, useToast } from './contexts/ToastContext';
import { EngineNotificationListener } from './components/system/EngineNotificationListener';
import { ViewportDebugProbe } from './components/system/ViewportDebugProbe';
import { Toaster } from 'react-hot-toast';
import { GlobalErrorBoundary } from './components/system/GlobalErrorBoundary';
import { BrowserCompatibilityGate } from './components/system/BrowserCompatibilityGate';
import { GamePageRescueGate } from './components/system/GamePageRescueGate';
import { LoadingScreen } from './components/system/LoadingScreen';
import { TextEntryAutoScrollAgent } from './components/system/TextEntryAutoScrollAgent';
import { MobileTextEntryProxyLayer } from './components/system/MobileTextEntryProxyLayer';
import { InteractionGuardProvider } from './components/game/framework/InteractionGuard';
import AdminGuard from './components/auth/AdminGuard';
import { MobileOrientationGuard, type GameMobileEntry } from './components/common/MobileOrientationGuard';
import { ModalStackRoot } from './components/system/ModalStackRoot';
import { installGlobalErrorContextCapture } from './lib/feedback/errorContext';
import { isNativeAndroidRuntime } from './lib/mobile/androidRuntime';
import { isNativeMobileRuntime } from './lib/mobile/mobileRuntime';
import { HOME_V2_PREVIEW_PATH } from './lib/homeV2Routing';
import { GAME_MANIFEST, GAME_MANIFEST_BY_ID } from './games/manifest';
import { AdminShellSkeleton } from './pages/admin/components/AdminSkeletons';
import { GlobalHUD } from './components/system/GlobalHUD';
import { PlatformRouteTheme } from './components/system/PlatformRouteTheme';
import { CONFIG_REVIEW_PAGE_ROUTES, ConfigReviewRoutePage } from './pages/ConfigReviewRoutes';
import { useOnlineMatchRouteMissingGuard } from './pages/useOnlineMatchRouteMissingGuard';
import { PcAltObjectMagnifier } from './components/system/PcAltObjectMagnifier';
import { isTestEnvironment } from './engine/testing/environment';

const ENABLE_INTERNAL_DEVTOOLS = import.meta.env.DEV;
const EXTERNAL_ROOM_SDK_GUIDE_PATH = '/developers/external-room-sdk';

// 页面级懒加载：首页是默认入口，保留同步加载避免首屏闪出路由级 loading 文案
const MatchRoom = React.lazy(() => import('./pages/MatchRoomWithAudio'));
const LocalMatchRoom = React.lazy(() => import('./pages/LocalMatchRoomWithAudio'));
const StandaloneGameHomePage = React.lazy(() => import('./pages/StandaloneGameHomePage'));
const TestMatchRoom = React.lazy(() => import('./pages/TestMatchRoomWithAudio'));
const LazyNotFound = React.lazy(() => import('./pages/NotFound').then(m => ({ default: m.NotFound })));
const LazyMaintenancePage = React.lazy(() => import('./pages/Maintenance').then(m => ({ default: m.MaintenancePage })));
const LazyHomeEntry = React.lazy(() => import('./pages/HomeEntry'));
const LazyFateDominationDev = React.lazy(() => import('./pages/FateDominationDev'));
// 旧的测试路由已废弃，使用新的 TestHarness 框架
const EmptyToastViewport: React.FC = () => null;

export const loadToastViewportModule = async (): Promise<{ default: React.ComponentType }> => {
  try {
    const toastModule = await import('./components/system/ToastViewport') as typeof import('./components/system/ToastViewport') | undefined;
    return { default: toastModule?.ToastViewport ?? EmptyToastViewport };
  } catch {
    return { default: EmptyToastViewport };
  }
};

const LazyToastViewport = React.lazy(loadToastViewportModule);
const LazyMobileLiveUpdateManager = React.lazy(() => import('./components/system/MobileLiveUpdateManager').then((module) => ({ default: module.MobileLiveUpdateManager })));
const LazyAndroidNativeUpdateManager = React.lazy(() => import('./components/system/AndroidNativeUpdateManager').then((module) => ({ default: module.AndroidNativeUpdateManager })));
const LazyAndroidBackNavigationBridge = React.lazy(() => import('./components/system/AndroidBackNavigationBridge').then((module) => ({ default: module.AndroidBackNavigationBridge })));

const OnlineMatchRoomRoute = ({ fallback }: { fallback: React.ReactNode }) => {
  const { gameId, matchId } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { closeAll } = useModalStack();

  useOnlineMatchRouteMissingGuard({
    gameId,
    matchId,
    navigate,
    closeAll,
    toastWarning: toast.warning,
  });

  return (
    <React.Suspense fallback={fallback}>
      <MatchRoom />
    </React.Suspense>
  );
};

const LocalMatchRoomRoute = ({ fallback }: { fallback: React.ReactNode }) => {
  const { gameId } = useParams();
  const game = gameId ? GAME_MANIFEST_BY_ID[gameId] : undefined;
  if (!game?.enabled || game.allowLocalMode !== true) return <Navigate to="/" replace />;

  return (
    <React.Suspense fallback={fallback}>
      <LocalMatchRoom />
    </React.Suspense>
  );
};

const StandaloneGameHomeRoute = ({ fallback }: { fallback: React.ReactNode }) => {
  const { gameId } = useParams();
  const game = gameId ? GAME_MANIFEST_BY_ID[gameId] : undefined;
  if (!game?.enabled || game.standaloneHome !== true) return <Navigate to="/" replace />;

  return (
    <React.Suspense fallback={fallback}>
      <StandaloneGameHomePage />
    </React.Suspense>
  );
};

const queryClient = new QueryClient();

const resolveBuiltInGameMobileEntry = (gameId: string): GameMobileEntry | undefined => (
  GAME_MANIFEST_BY_ID[gameId]
);

const loadDynamicGameMobileEntry = async (
  gameId: string,
  kind: 'play' | 'external' = 'play',
): Promise<GameMobileEntry | undefined> => {
  if (kind === 'external') {
    const cached = queryClient
      .getQueriesData<import('./shared/externalGames').ExternalGame>({ queryKey: ['external-game', gameId] })
      .find(([, data]) => Boolean(data))?.[1];
    const item = cached ?? await queryClient.fetchQuery({
      queryKey: ['external-game', gameId, null],
      queryFn: async () => {
        const { getExternalGame } = await import('./api/external-games');
        return getExternalGame(gameId);
      },
      staleTime: 30_000,
    }).catch(() => undefined);
    if (!item?.preferredOrientation) return undefined;
    const { resolveExternalEmbed } = await import('./shared/externalGames');
    if (typeof window !== 'undefined' && !resolveExternalEmbed(item, window.location.origin, window.location.protocol).canEmbed) {
      return undefined;
    }
    return {
      mobileProfile: item.preferredOrientation === 'portrait' ? 'portrait-adapted' : 'landscape-adapted',
      preferredOrientation: item.preferredOrientation,
    };
  }
  const { getGameById, refreshUgcGames } = await import('./config/games.config');
  await refreshUgcGames();
  return getGameById(gameId);
};

/**
 * 教程路由专用包装组件。
 * 与在线对局使用不同的组件类型，强制 React 在路由切换时完全卸载/重建 MatchRoom，
 * 防止从在线对局导航到教程时组件实例复用导致 state/ref 泄漏（教程卡在"初始化中"）。
 */
const TutorialMatchRoom = React.lazy(() => import('./pages/TutorialMatchRoomWithAudio'));

const DevToolsSlicer = ENABLE_INTERNAL_DEVTOOLS ? React.lazy(() => import('./pages/devtools/AssetSlicer')) : null;
const DevToolsFxPreview = ENABLE_INTERNAL_DEVTOOLS ? React.lazy(() => import('./pages/devtools/EffectPreview')) : null;
const DevToolsAudioBrowser = ENABLE_INTERNAL_DEVTOOLS ? React.lazy(() => import('./pages/devtools/AudioBrowser')) : null;
const DevToolsArchView = ENABLE_INTERNAL_DEVTOOLS ? React.lazy(() => import('./pages/devtools/ArchitectureView')) : null;
const DevToolsQidahenRegionMask = ENABLE_INTERNAL_DEVTOOLS ? React.lazy(() => import('./pages/devtools/QidahenRegionMaskTool')) : null;
const DevToolsQidahenRuntimePreview = ENABLE_INTERNAL_DEVTOOLS ? React.lazy(() => import('./pages/devtools/QidahenRuntimePreview')) : null;
const AdminLayout = React.lazy(() => import('./pages/admin/components/AdminLayout'));
const ExternalGamePage = React.lazy(() => import('./pages/ExternalGamePage'));
const ExternalRoomSdkGuidePage = React.lazy(() => import('./pages/ExternalRoomSdkGuidePage'));
const LegacyExternalRoomRedirect = React.lazy(() => import('./pages/LegacyExternalRoomRedirect'));
const AdminDashboard = React.lazy(() => import('./pages/admin/index'));
const CreatorReview = React.lazy(() => import('./pages/admin/CreatorReview'));
const UsersPage = React.lazy(() => import('./pages/admin/Users'));
const UserDetailPage = React.lazy(() => import('./pages/admin/UserDetail'));
const GameChangelogsPage = React.lazy(() => import('./pages/admin/GameChangelogs'));
const MatchesPage = React.lazy(() => import('./pages/admin/Matches'));
const RoomsPage = React.lazy(() => import('./pages/admin/Rooms'));
const FeedbackPage = React.lazy(() => import('./pages/admin/Feedback'));
const SystemHealthPage = React.lazy(() => import('./pages/admin/SystemHealth'));
const SponsorsPage = React.lazy(() => import('./pages/admin/Sponsors'));
const NotificationsPage = React.lazy(() => import('./pages/admin/Notifications'));
const MobileReleasePage = React.lazy(() => import('./pages/admin/MobileRelease'));
const SmashUp4PLayoutTest = ENABLE_INTERNAL_DEVTOOLS ? React.lazy(() => import('./pages/SmashUp4PLayoutTest')) : null;
const DevMobileEvidenceCaptureAgent = import.meta.env.DEV
  ? React.lazy(() =>
      import('./games/MobileEvidenceCaptureAgent'),
    )
  : null;

const AppRouteChrome = ({
  isNativeAndroid,
  isNativeMobile,
  feedbackGameOptions,
}: {
  isNativeAndroid: boolean;
  isNativeMobile: boolean;
  feedbackGameOptions: typeof GAME_MANIFEST;
}) => {
  const location = useLocation();
  const isPlayRoute = location.pathname.startsWith('/play/');
  const isSdkGuideRoute = Boolean(matchPath(EXTERNAL_ROOM_SDK_GUIDE_PATH, location.pathname) || matchPath('/docs/external-room-sdk', location.pathname));

  return (
    <>
      {isPlayRoute ? <PcAltObjectMagnifier enabled={!isNativeMobile} /> : null}
      {DevMobileEvidenceCaptureAgent ? (
        <React.Suspense fallback={null}>
          <DevMobileEvidenceCaptureAgent />
        </React.Suspense>
      ) : null}
      {isNativeAndroid ? (
        <React.Suspense fallback={null}>
          <LazyAndroidBackNavigationBridge />
        </React.Suspense>
      ) : null}
      <TextEntryAutoScrollAgent />
      <MobileTextEntryProxyLayer />
      <ViewportDebugProbe />
      {!isPlayRoute && !isSdkGuideRoute ? <GlobalHUD feedbackGameOptions={feedbackGameOptions} /> : null}
      <ModalStackRoot />
      <React.Suspense fallback={null}>
        <LazyToastViewport />
      </React.Suspense>
      <Toaster />
      {isNativeAndroid ? (
        <React.Suspense fallback={null}>
          <LazyAndroidNativeUpdateManager isPlayRoute={isPlayRoute || location.pathname.startsWith('/external/')} />
        </React.Suspense>
      ) : null}
      {isNativeMobile ? (
        <React.Suspense fallback={null}>
          <LazyMobileLiveUpdateManager isPlayRoute={isPlayRoute || location.pathname.startsWith('/external/')} />
        </React.Suspense>
      ) : null}
      <EngineNotificationListener />
      <GamePageRescueGate />
    </>
  );
};

const AppContent = () => {
  const { t } = useTranslation('lobby');
  const [nativeRuntime, setNativeRuntime] = useState(() => ({
    isNativeAndroid: isNativeAndroidRuntime(),
    isNativeMobile: isNativeMobileRuntime(),
  }));
  const { isNativeAndroid, isNativeMobile } = nativeRuntime;
  
  // Token 自动刷新
  useTokenRefresh();

  // 兜底：App 挂载时移除 index.html 的静态占位（LoadingScreen 不出现时的情况）
  useEffect(() => {
    installGlobalErrorContextCapture();
    const initialLoader = document.getElementById('initial-loader');
    const pathname = typeof window !== 'undefined' ? window.location.pathname : '';
    const shouldKeepBootstrapLoader = pathname.startsWith('/play/') || pathname.startsWith('/dev/');
    if (initialLoader && !shouldKeepBootstrapLoader) {
      initialLoader.remove();
    }
  }, []);

  useEffect(() => {
    const refreshNativeRuntime = () => {
      setNativeRuntime((current) => {
        const next = {
          isNativeAndroid: isNativeAndroidRuntime(),
          isNativeMobile: isNativeMobileRuntime(),
        };
        return current.isNativeAndroid === next.isNativeAndroid && current.isNativeMobile === next.isNativeMobile
          ? current
          : next;
      });
    };

    refreshNativeRuntime();
    const timeoutIds = [100, 300, 1000].map((delay) => window.setTimeout(refreshNativeRuntime, delay));
    window.addEventListener('focus', refreshNativeRuntime);
    document.addEventListener('visibilitychange', refreshNativeRuntime);

    return () => {
      for (const timeoutId of timeoutIds) {
        window.clearTimeout(timeoutId);
      }
      window.removeEventListener('focus', refreshNativeRuntime);
      document.removeEventListener('visibilitychange', refreshNativeRuntime);
    };
  }, []);

  const renderAdminOnly = (element: React.ReactNode) => (
    <AdminGuard allowedRoles={['admin']} fallbackPath="/admin/changelogs">
      {element}
    </AdminGuard>
  );

  const playRouteFallback = (
    <LoadingScreen
      description={t('matchRoom.preparingMatch')}
      progressText={t('matchRoom.loadingProgress.loadingGameModule')}
    />
  );

  return (
    <CursorPreferenceProvider>
      <SocialProvider>
        <InteractionGuardProvider>
          <DebugProvider>
            <TutorialProvider>
                <BrowserCompatibilityGate>
                <MobileOrientationGuard
                  resolveGameMobileEntry={resolveBuiltInGameMobileEntry}
                  loadGameMobileEntry={loadDynamicGameMobileEntry}
                >
                  <Routes>
                    {/* 独立开发版入口，保留旧地址兼容访问。 */}
                    <Route
                      path="/fate-domination-dev/index.html"
                      element={(
                        <React.Suspense fallback={playRouteFallback}>
                          <LazyFateDominationDev />
                        </React.Suspense>
                      )}
                    />
                    <Route
                      path="/dev/fate-domination"
                      element={(
                        <React.Suspense fallback={playRouteFallback}>
                          <LazyFateDominationDev />
                        </React.Suspense>
                      )}
                    />
                    <Route
                      path="/"
                      element={(
                        <React.Suspense fallback={<LoadingScreen platform className="platform-home-loading" title="易桌游" description="正在加载首页" />}>
                          <LazyHomeEntry />
                        </React.Suspense>
                      )}
                    />
                    <Route path="/external/:gameId" element={<React.Suspense fallback={<LoadingScreen platform />}><ExternalGamePage /></React.Suspense>} />
                    <Route path={EXTERNAL_ROOM_SDK_GUIDE_PATH} element={<React.Suspense fallback={<LoadingScreen platform />}><ExternalRoomSdkGuidePage /></React.Suspense>} />
                    <Route path="/docs/external-room-sdk" element={<React.Suspense fallback={<LoadingScreen platform />}><ExternalRoomSdkGuidePage /></React.Suspense>} />
                    <Route path="/external/rooms/:roomId" element={<React.Suspense fallback={null}><LegacyExternalRoomRedirect /></React.Suspense>} />
                    <Route path="/external/native-room/:roomId" element={<React.Suspense fallback={null}><LegacyExternalRoomRedirect /></React.Suspense>} />
                    <Route
                      path="/play/:gameId/match/:matchId"
                      element={(
                        <OnlineMatchRoomRoute fallback={playRouteFallback} />
                      )}
                    />
                    <Route
                      path="/play/:gameId/local"
                      element={<LocalMatchRoomRoute fallback={playRouteFallback} />}
                    />
                    <Route
                      path="/play/:gameId/home"
                      element={<StandaloneGameHomeRoute fallback={playRouteFallback} />}
                    />
                    {/* 旧直链只用于显式启动了测试环境的开发浏览器。 */}
                    <Route
                      path="/play/:gameId"
                      element={ENABLE_INTERNAL_DEVTOOLS && isTestEnvironment() ? (
                        <React.Suspense fallback={playRouteFallback}>
                          <TestMatchRoom />
                        </React.Suspense>
                      ) : <Navigate to="/" replace />}
                    />
                    {/* /test 路由已废弃，使用新的 TestHarness 框架（/play/:gameId + setupScene） */}
                    {ENABLE_INTERNAL_DEVTOOLS && DevToolsSlicer && (
                      <Route path="/dev/slicer" element={<React.Suspense fallback={null}><DevToolsSlicer /></React.Suspense>} />
                    )}
                    {ENABLE_INTERNAL_DEVTOOLS && DevToolsFxPreview && (
                      <Route path="/dev/fx" element={<React.Suspense fallback={null}><DevToolsFxPreview /></React.Suspense>} />
                    )}
                    {ENABLE_INTERNAL_DEVTOOLS && DevToolsAudioBrowser && (
                      <Route path="/dev/audio" element={<React.Suspense fallback={null}><DevToolsAudioBrowser /></React.Suspense>} />
                    )}
                    {ENABLE_INTERNAL_DEVTOOLS && DevToolsArchView && (
                      <Route path="/dev/arch" element={<React.Suspense fallback={null}><DevToolsArchView /></React.Suspense>} />
                    )}
                    {ENABLE_INTERNAL_DEVTOOLS && DevToolsQidahenRegionMask && (
                      <Route path="/dev/qidahen-region-mask" element={<React.Suspense fallback={null}><DevToolsQidahenRegionMask /></React.Suspense>} />
                    )}
                    {ENABLE_INTERNAL_DEVTOOLS && DevToolsQidahenRuntimePreview && (
                      <Route path="/dev/qidahen-runtime-preview" element={<React.Suspense fallback={null}><DevToolsQidahenRuntimePreview /></React.Suspense>} />
                    )}
                    {ENABLE_INTERNAL_DEVTOOLS && (
                      <Route path="/dev/home-v2-authoring" element={<Navigate to="/" replace />} />
                    )}
                    {ENABLE_INTERNAL_DEVTOOLS && (
                      <Route path={HOME_V2_PREVIEW_PATH} element={<Navigate to="/" replace />} />
                    )}
                    {ENABLE_INTERNAL_DEVTOOLS && SmashUp4PLayoutTest && (
                      <Route path="/dev/smashup-4p-layout" element={<React.Suspense fallback={null}><SmashUp4PLayoutTest /></React.Suspense>} />
                    )}
                    {/* 教程路由：使用 TutorialMatchRoom 包装组件（不同组件类型），
                        强制 React 在在线↔教程路由切换时完全卸载/重建，防止状态泄漏 */}
                    <Route
                      path="/play/:gameId/tutorial/:tutorialId"
                      element={(
                        <React.Suspense fallback={playRouteFallback}>
                          <TutorialMatchRoom />
                        </React.Suspense>
                      )}
                    />
                    <Route
                      path="/play/:gameId/tutorial"
                      element={(
                        <React.Suspense fallback={playRouteFallback}>
                          <TutorialMatchRoom />
                        </React.Suspense>
                      )}
                    />
                    <Route
                      path="/maintenance"
                      element={(
                        <React.Suspense fallback={null}>
                          <LazyMaintenancePage />
                        </React.Suspense>
                      )}
                    />
                    {CONFIG_REVIEW_PAGE_ROUTES.map(({ gameId, path, Component }) => (
                      <Route
                        key={gameId}
                        path={`${path}/*`}
                        element={<ConfigReviewRoutePage Component={Component} />}
                      />
                    ))}

                    {/* Admin Routes */}
                    <Route path="/admin" element={
                      <AdminGuard allowedRoles={['admin', 'developer', 'user']} allowGuest>
                        <React.Suspense fallback={<AdminShellSkeleton />}>
                          <AdminLayout />
                        </React.Suspense>
                      </AdminGuard>
                    }>
                      <Route
                        path="changelogs"
                        element={(
                          <AdminGuard allowedRoles={['admin', 'developer']} fallbackPath="/admin">
                            <GameChangelogsPage />
                          </AdminGuard>
                        )}
                      />
                      <Route
                        index
                        element={<AdminDashboard />}
                      />
                      <Route path="users" element={renderAdminOnly(<UsersPage />)} />
                      <Route path="creator-review" element={renderAdminOnly(<CreatorReview />)} />
                      <Route path="users/:id" element={renderAdminOnly(<UserDetailPage />)} />
                      <Route
                        path="matches"
                        element={(
                          <AdminGuard allowedRoles={['admin', 'developer', 'user']} allowGuest fallbackPath="/admin">
                            <MatchesPage />
                          </AdminGuard>
                        )}
                      />
                      <Route path="rooms" element={renderAdminOnly(<RoomsPage />)} />
                      <Route path="sponsors" element={renderAdminOnly(<SponsorsPage />)} />
                      <Route
                        path="feedback"
                        element={(
                          <AdminGuard allowedRoles={['admin', 'developer', 'user']} allowGuest fallbackPath="/admin">
                            <FeedbackPage />
                          </AdminGuard>
                        )}
                      />
                      <Route path="health" element={renderAdminOnly(<SystemHealthPage />)} />
                      <Route path="notifications" element={renderAdminOnly(<NotificationsPage />)} />
                      <Route path="release-center" element={renderAdminOnly(<MobileReleasePage />)} />
                      <Route path="mobile-release" element={renderAdminOnly(<MobileReleasePage />)} />
                    </Route>

                    <Route
                      path="*"
                      element={(
                        <React.Suspense fallback={null}>
                          <LazyNotFound />
                        </React.Suspense>
                      )}
                    />
                    </Routes>
                    <AppRouteChrome
                      isNativeAndroid={isNativeAndroid}
                      isNativeMobile={isNativeMobile}
                      feedbackGameOptions={GAME_MANIFEST}
                    />
                </MobileOrientationGuard>
                </BrowserCompatibilityGate>
            </TutorialProvider>
          </DebugProvider>
        </InteractionGuardProvider>
      </SocialProvider>
    </CursorPreferenceProvider>
  );
};

const App = () => {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <PlatformRouteTheme />
        <GlobalErrorBoundary>
          <ToastProvider>
            <ModalStackProvider>
              <AuthProvider>
                <AppContent />
              </AuthProvider>
            </ModalStackProvider>
          </ToastProvider>
        </GlobalErrorBoundary>
      </BrowserRouter>
    </QueryClientProvider>
  );
};

export default App;
