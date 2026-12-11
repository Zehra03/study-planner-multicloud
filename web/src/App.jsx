import { AuthenticatedTemplate, UnauthenticatedTemplate, useMsal } from '@azure/msal-react';
import { isConfigured, loginRequest } from './auth/msal.js';
import Notes from './components/Notes.jsx';
import Tasks from './components/Tasks.jsx';

export default function App() {
  const { instance, accounts } = useMsal();
  const account = instance.getActiveAccount() ?? accounts[0];

  if (!isConfigured) {
    return (
      <main className="centered">
        <div className="card narrow">
          <h1>Study Planner</h1>
          <p className="error">
            Missing configuration. Copy <code>web/.env.example</code> to <code>web/.env.local</code> and fill in the
            values from the Terraform outputs.
          </p>
        </div>
      </main>
    );
  }

  return (
    <>
      <header className="topbar">
        <div className="brand">
          <img src="/favicon.svg" alt="" width="28" height="28" />
          <span>Study Planner</span>
        </div>
        <AuthenticatedTemplate>
          <div className="user">
            <span title={account?.username}>{account?.name ?? account?.username}</span>
            <button type="button" className="ghost" onClick={() => instance.logoutRedirect()}>
              Sign out
            </button>
          </div>
        </AuthenticatedTemplate>
      </header>

      <UnauthenticatedTemplate>
        <main className="centered">
          <div className="card narrow hero">
            <h1>Plan your coursework.</h1>
            <p>Keep deadlines and lecture notes for every course in one place.</p>
            <button type="button" className="primary" onClick={() => instance.loginRedirect(loginRequest)}>
              Sign in with Microsoft
            </button>
          </div>
        </main>
      </UnauthenticatedTemplate>

      <AuthenticatedTemplate>
        <main className="grid">
          <Tasks />
          <Notes />
        </main>
      </AuthenticatedTemplate>

      <footer className="footer">
        Front end on Firebase Hosting (Google Cloud) · API, files and processing on AWS · data in Firestore (Google Cloud) ·
        sign-in with Microsoft Entra ID
      </footer>
    </>
  );
}
