import React from 'react';
import { LoadingScreen } from '../components/system/LoadingScreen';
import { Route, Routes } from 'react-router-dom';
import {
  CONFIG_REVIEW_GAME_IDS,
  getGameConfigReviewPath,
} from '../config/gameConfigReviewRoutes';
import { requireLazyModuleExport } from '../lib/lazyModuleExport';

type ConfigReviewPageComponent = React.ComponentType;

// eslint-disable-next-line react-refresh/only-export-components
export function loadConfigReviewPageModule(
  loader: () => Promise<{ default?: ConfigReviewPageComponent | null } | null | undefined>,
  moduleId: string,
): Promise<{ default: ConfigReviewPageComponent }> {
  return loader().then((module) => ({
    default: requireLazyModuleExport(module, 'default', moduleId),
  }));
}

const CONFIG_REVIEW_PAGE_BY_GAME_ID = {
  summonerwars: React.lazy(() => loadConfigReviewPageModule(
    () => import('./SummonerWarsConfigReview'),
    './pages/SummonerWarsConfigReview',
  )),
  dicethrone: React.lazy(() => loadConfigReviewPageModule(
    () => import('./DiceThroneConfigReview'),
    './pages/DiceThroneConfigReview',
  )),
  betrayal: React.lazy(() => loadConfigReviewPageModule(
    () => import('./BetrayalConfigReview'),
    './pages/BetrayalConfigReview',
  )),
  smashup: React.lazy(() => loadConfigReviewPageModule(
    () => import('./SmashUpConfigReview'),
    './pages/SmashUpConfigReview',
  )),
} as const;

export const CONFIG_REVIEW_PAGE_ROUTES = CONFIG_REVIEW_GAME_IDS.map((gameId) => ({
  gameId,
  path: getGameConfigReviewPath(gameId),
  Component: CONFIG_REVIEW_PAGE_BY_GAME_ID[gameId],
}));

const ConfigReviewRouteLoading = () => <LoadingScreen platform />;

export function ConfigReviewRoutePage({ Component }: { Component: ConfigReviewPageComponent }) {
  return (
    <React.Suspense fallback={<ConfigReviewRouteLoading />}>
      <Component />
    </React.Suspense>
  );
}

export function ConfigReviewRoutes() {
  return (
    <Routes>
      {CONFIG_REVIEW_PAGE_ROUTES.flatMap(({ gameId, path, Component }) => [path, `/config-review/${gameId}`].map((route) => (
        <Route key={route} path={`${route}/*`} element={<ConfigReviewRoutePage Component={Component} />} />
      )))}
    </Routes>
  );
}
