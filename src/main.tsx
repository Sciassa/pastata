import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router';
import './styles/fonts.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/app.css';
import './styles/social.css';
import './lib/gift-link';
import { router } from './router';
import { AuthProvider } from './state/auth';
import { CatalogProvider } from './state/catalog';
import { CollectionsProvider } from './state/collections';
import { ToastProvider } from './state/toast';
import { applyTheme, themeStore } from './state/theme';
import './lib/install';

applyTheme(themeStore.get());

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ToastProvider>
      <AuthProvider>
        <CatalogProvider>
          <CollectionsProvider>
            <RouterProvider router={router} />
          </CollectionsProvider>
        </CatalogProvider>
      </AuthProvider>
    </ToastProvider>
  </StrictMode>,
);
