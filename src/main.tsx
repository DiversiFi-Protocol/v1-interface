import { StrictMode } from 'react';

import { Loader2 } from 'lucide-react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { BrowserRouter } from 'react-router-dom';
import { PersistGate } from 'redux-persist/integration/react';
import { Toaster } from 'sonner';

import { store, persistor } from '@/state/store';

import App from './App.tsx';
import { reportPageError } from './design/reportPageError';
import './index.css';
import { ChainProvider } from './providers/ChainProvider.tsx';
import { ComplianceProvider } from './providers/ComplianceProvider.tsx';
import { ThemeProvider } from './providers/ThemeProvider.tsx';
import Web3Provider from './providers/Web3Provider';

// Set dark mode by default
document.documentElement.classList.add('dark');

// An error no page boundary caught (in the providers or the shell) still reaches the dev server's log.
createRoot(document.getElementById('root')!, {
  onUncaughtError: (error, info) => reportPageError(error, info.componentStack ?? undefined),
}).render(
  <StrictMode>
    <Provider store={store}>
      <PersistGate
        loading={
          <div className="flex items-center justify-center h-screen">
            <Loader2 className="w-10 h-10 animate-spin" />
          </div>
        }
        persistor={persistor}
      >
        <ThemeProvider>
          <Web3Provider>
            <ChainProvider>
              <ComplianceProvider>
                <BrowserRouter>
                  <App />
                  <Toaster richColors />
                </BrowserRouter>
              </ComplianceProvider>
            </ChainProvider>
          </Web3Provider>
        </ThemeProvider>
      </PersistGate>
    </Provider>
  </StrictMode>
);
