import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App, AppErrorBoundary } from './App';
import { DraftProvider } from './draft';
import { FilesProvider } from './files';
import { initPwa } from './pwa';
import { ToastProvider } from './toast';
import './styles.css';

initPwa();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ToastProvider>
      <AppErrorBoundary>
        <DraftProvider>
          <FilesProvider>
            <App />
          </FilesProvider>
        </DraftProvider>
      </AppErrorBoundary>
    </ToastProvider>
  </StrictMode>,
);
