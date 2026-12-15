import { createBrowserRouter, createHashRouter, type RouteObject } from 'react-router';
import { AppShell } from './components/AppShell';
import { RouteError } from './pages/RouteError';
import HomePage from './pages/Home';
import { Loading } from './components/States';

const lazy = (load: () => Promise<{ default: React.ComponentType }>) => async () => ({ Component: (await load()).default });

const routes: RouteObject[] = [
  {
    path: '/',
    Component: AppShell,
    ErrorBoundary: RouteError,
    HydrateFallback: Loading,
    children: [
      { index: true, Component: HomePage },
      { path: 'ricette', lazy: lazy(() => import('./pages/Catalog')) },
      { path: 'ricette/:slug', lazy: lazy(() => import('./pages/RecipeDetail')) },
      { path: 'ricette/:slug/cucina', lazy: lazy(() => import('./pages/CookMode')) },
      { path: 'estrai', lazy: lazy(() => import('./pages/Draw')) },
      { path: 'spesa', lazy: lazy(() => import('./pages/Shopping')) },
      { path: 'in-casa', lazy: lazy(() => import('./pages/Pantry')) },
      { path: 'diario', lazy: lazy(() => import('./pages/Diary')) },
      { path: 'diario/nuova', lazy: lazy(() => import('./pages/DiaryEditor')) },
      { path: 'diario/:id', lazy: lazy(() => import('./pages/DiaryEntry')) },
      { path: 'diario/:id/modifica', lazy: lazy(() => import('./pages/DiaryEditor')) },
      { path: 'hall-of-fame', lazy: lazy(() => import('./pages/HallOfFame')) },
      { path: 'admin', lazy: lazy(() => import('./pages/Admin')) },
      { path: 'admin/ricette/nuova', lazy: lazy(() => import('./pages/RecipeEditor')) },
      { path: 'admin/ricette/:id', lazy: lazy(() => import('./pages/RecipeEditor')) },
      { path: 'la-nostra-storia', lazy: lazy(() => import('./pages/Story')) },
      { path: 'regalo', lazy: lazy(() => import('./pages/Gift')) },
      { path: 'profilo', lazy: lazy(() => import('./pages/Profile')) },
      { path: 'auth/callback', lazy: lazy(() => import('./pages/AuthCallback')) },
      // Solo nel build demo: nel build live la route non esiste e la pagina non entra nel bundle.
      ...(__DEMO__ ? [{ path: 'demo', lazy: lazy(() => import('./pages/Demo')) }] : []),
      { path: '*', lazy: lazy(() => import('./pages/NotFound')) },
    ],
  },
];

// Demo su GitHub Pages: niente riscritture lato server, quindi gli indirizzi stanno dopo il # (deep link sempre validi).
export const router = __DEMO__ ? createHashRouter(routes) : createBrowserRouter(routes);
