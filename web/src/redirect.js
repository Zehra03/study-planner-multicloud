import { broadcastResponseToMainFrame } from '@azure/msal-browser/redirect-bridge';

broadcastResponseToMainFrame().catch((err) => {
  console.error('MSAL redirect bridge failed', err);
});
