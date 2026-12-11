import '@fontsource-variable/inter';
import '@fontsource-variable/newsreader/opsz.css';
import '@fontsource-variable/newsreader/opsz-italic.css';
import './design/tokens.css';
import './design/base.css';
import './design/components.css';

import { EventType, type AccountInfo, type AuthenticationResult } from '@azure/msal-browser';
import { MsalProvider } from '@azure/msal-react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { msalInstance } from './auth/msal';
import { initAnalytics, track } from './lib/analytics';
import { retryPolicy } from './lib/queries';

initAnalytics();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, retry: retryPolicy, refetchOnWindowFocus: true },
    mutations: { retry: false },
  },
});

function accountOf(payload: unknown): AccountInfo | null {
  if (!payload || typeof payload !== 'object') return null;
  // MSAL v5 sends the AccountInfo itself; older versions wrapped it in { account }.
  if ('homeAccountId' in payload) return payload as AccountInfo;
  return (payload as AuthenticationResult).account ?? null;
}

void msalInstance.initialize().then(() => {
  const accounts = msalInstance.getAllAccounts();
  if (!msalInstance.getActiveAccount() && accounts.length > 0) {
    msalInstance.setActiveAccount(accounts[0]);
  }

  msalInstance.addEventCallback((event) => {
    if (event.eventType !== EventType.LOGIN_SUCCESS) return;
    const account = accountOf(event.payload);
    if (account) {
      msalInstance.setActiveAccount(account);
      track('login', { method: 'Microsoft Entra ID' });
    }
  });

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <MsalProvider instance={msalInstance}>
        <QueryClientProvider client={queryClient}>
          <App />
        </QueryClientProvider>
      </MsalProvider>
    </StrictMode>,
  );
});
