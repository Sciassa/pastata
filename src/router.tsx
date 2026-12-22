import { createBrowserRouter, createHashRouter, redirect, type RouteObject } from 'react-router';
import { AppShell } from './components/AppShell';
import { RouteError } from './pages/RouteError';
import HomePage from './pages/Home';
import { Loading } from './components/States';

import { loadStaticCatalog } from './state/catalog';

// Ogni pagina (tranne la home, che disegna subito la scena) si monta quando anche il catalogo statico è pronto.
// Se il catalogo non arriva la pagina si apre lo stesso e mostra il suo stato d'errore.
const lazy = (load: () => Promise<{ default: React.ComponentType }>) => async () => {
  const [m] = await Promise.all([load(), loadStaticCatalog().catch(() => null)]);
  return { Component: m.default };
};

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
      { path: 'le-ricette-di-seppia', lazy: lazy(() => import('./pages/SeppiaRecipes')) },
      { path: 'le-ricette-di-seppia/nuova', lazy: lazy(() => import('./pages/SeppiaEditor')) },
      { path: 'le-ricette-di-seppia/:id/modifica', lazy: lazy(() => import('./pages/SeppiaEditor')) },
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
      { path: 'guida', lazy: lazy(() => import('./pages/Guide')) },
      // Pagina tolta: chi ha ancora il vecchio indirizzo arriva alla home.
      { path: 'la-nostra-storia', loader: () => redirect('/') },
      { path: 'regalo', lazy: lazy(() => import('./pages/Gift')) },
      { path: 'profilo', lazy: lazy(() => import('./pages/Profile')) },
      { path: 'benvenuto', lazy: lazy(() => import('./pages/Welcome')) },
      { path: 'amici', lazy: lazy(() => import('./pages/Friends')) },
      { path: 'notifiche', lazy: lazy(() => import('./pages/Notifications')) },
      { path: 'privacy', lazy: lazy(() => import('./pages/Privacy')) },
      { path: 'crediti', lazy: lazy(() => import('./pages/Credits')) },
      { path: 'auth/callback', lazy: lazy(() => import('./pages/AuthCallback')) },
      // Solo nel build demo: nel build live la route non esiste e la pagina non entra nel bundle.
      ...(__DEMO__ ? [{ path: 'demo', lazy: lazy(() => import('./pages/Demo')) }] : []),
      { path: '*', lazy: lazy(() => import('./pages/NotFound')) },
    ],
  },
];

// Demo su GitHub Pages: niente riscritture lato server, quindi gli indirizzi stanno dopo il # (deep link sempre validi).
export const router = __DEMO__ ? createHashRouter(routes) : createBrowserRouter(routes);
