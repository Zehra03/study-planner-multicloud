import { EventType } from '@azure/msal-browser';
import { MsalProvider } from '@azure/msal-react';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { initAnalytics, track } from './analytics.js';
import { msalInstance } from './auth/msal.js';
import './styles.css';

initAnalytics();

msalInstance.initialize().then(() => {
  const accounts = msalInstance.getAllAccounts();
  if (!msalInstance.getActiveAccount() && accounts.length > 0) {
    msalInstance.setActiveAccount(accounts[0]);
  }

  msalInstance.addEventCallback((event) => {
    if (event.eventType !== EventType.LOGIN_SUCCESS || !event.payload) return;
    // MSAL v5 sends the AccountInfo itself; older versions wrapped it in { account }.
    const account = 'homeAccountId' in event.payload ? event.payload : event.payload.account;
    if (account) {
      msalInstance.setActiveAccount(account);
      track('login', { method: 'Microsoft Entra ID' });
    }
  });

  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <MsalProvider instance={msalInstance}>
        <App />
      </MsalProvider>
    </StrictMode>,
  );
});
