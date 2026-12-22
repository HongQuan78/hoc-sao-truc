import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './ui/fonts.css';
import './ui/tokens.css';
import './ui/base.css';
import { App } from './App';
import { startSession, takeLinkResult } from './app/auth';
import { ErrorBoundary } from './app/error-boundary';
import { registerPwa } from './app/pwa/register';
import { bootStorage } from './app/storage/boot';

// The first paint's data-theme / data-text come from public/theme-boot.js (the paint hint);
// useDocumentSync takes over once the Settings hydrate.
takeLinkResult();
void bootStorage().then(startSession);
registerPwa();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
