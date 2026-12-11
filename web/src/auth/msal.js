import { PublicClientApplication } from '@azure/msal-browser';

export const clientId = import.meta.env.VITE_ENTRA_CLIENT_ID;
export const tenantId = import.meta.env.VITE_ENTRA_TENANT_ID;

export const isConfigured = Boolean(clientId && tenantId && import.meta.env.VITE_API_URL);

// One Entra app registration is both the SPA and the API, so the SPA asks for
// a token for its own exposed scope. The API checks aud = clientId and this scope.
export const loginRequest = {
  scopes: [`api://${clientId}/access_as_user`],
};

export const msalInstance = new PublicClientApplication({
  auth: {
    clientId: clientId ?? '00000000-0000-0000-0000-000000000000',
    authority: `https://login.microsoftonline.com/${tenantId ?? 'common'}`,
    // MSAL v5 returns auth responses through a small bridge page (redirect.html).
    redirectUri: `${window.location.origin}/redirect.html`,
    postLogoutRedirectUri: `${window.location.origin}/`,
  },
  cache: {
    cacheLocation: 'sessionStorage',
  },
});
