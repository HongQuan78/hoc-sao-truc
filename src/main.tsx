import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './ui/fonts.css';
import './ui/tokens.css';
import './ui/base.css';
import { App } from './App';
import { ErrorBoundary } from './app/error-boundary';
import { registerPwa } from './app/pwa/register';
import { bootStorage } from './app/storage/boot';
import { useSettingsStore } from './app/stores/settings-store';
import { applyTheme } from './app/theme/theme';

// Set data-theme once before first paint, without subscribing (the cleanup runs immediately);
// useDocumentSync owns the OS-change listener after mount.
applyTheme(useSettingsStore.getState().settings.theme)();

void bootStorage();
registerPwa();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
