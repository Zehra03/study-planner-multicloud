import { InteractionStatus } from '@azure/msal-browser';
import { useIsAuthenticated, useMsal } from '@azure/msal-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { matchRoute, navigate, useLocation, type RouteId } from './app/router';
import { Shell } from './app/Shell';
import { isConfigured } from './auth/msal';
import { LogoMark } from './components/brand/Logo';
import { ToastProvider } from './components/ui/Toast';
import { Dashboard } from './features/dashboard/Dashboard';
import { Landing } from './features/landing/Landing';
import { Materials } from './features/materials/Materials';
import { Matrix } from './features/matrix/Matrix';
import { Mission } from './features/mission/Mission';
import { Planner } from './features/planner/Planner';
import { Renewal } from './features/renewal/Renewal';
import { DailyReview } from './features/reviews/DailyReview';
import { WeeklyReview } from './features/reviews/WeeklyReview';
import { Roles } from './features/roles/Roles';
import { Settings } from './features/settings/Settings';
import { I18nProvider, storedLocale, storeLocale, useI18n, type Locale } from './i18n';
import { api } from './lib/api';
import { qk } from './lib/queries';
import type { Profile } from './lib/types';

const PAGES: Record<RouteId, () => ReactNode> = {
  dashboard: Dashboard,
  mission: Mission,
  roles: Roles,
  planner: Planner,
  matrix: Matrix,
  renewal: Renewal,
  daily: DailyReview,
  weeklyReview: WeeklyReview,
  materials: Materials,
  settings: Settings,
};

function SignedIn() {
  const { path } = useLocation();
  const route = matchRoute(path);

  // Unknown addresses fall back to the dashboard.
  useEffect(() => {
    if (!route) navigate('/', { replace: true });
  }, [route]);

  const Page = PAGES[route?.id ?? 'dashboard'];
  return (
    <Shell current={route}>
      <Page key={route?.id} />
    </Shell>
  );
}

function ConfigMissing() {
  const { t } = useI18n();
  return (
    <main className="splash">
      <div className="splash__card">
        <LogoMark size={36} />
        <h1>{t('config.title')}</h1>
        <p>{t('config.body')}</p>
      </div>
    </main>
  );
}

function Splash() {
  const { t } = useI18n();
  return (
    <main className="splash" aria-busy="true" aria-label={t('common.loading')}>
      <LogoMark size={40} />
    </main>
  );
}

export default function App() {
  const client = useQueryClient();
  const isAuthenticated = useIsAuthenticated();
  const { inProgress } = useMsal();
  const [stored, setStored] = useState<Locale>(storedLocale);

  const signedIn = isConfigured && isAuthenticated;
  const profile = useQuery({ queryKey: qk.profile, queryFn: api.profile.get, enabled: signedIn });
  const locale: Locale = (signedIn && profile.data?.locale) || stored;

  const setLocale = useCallback(
    (next: Locale) => {
      storeLocale(next);
      setStored(next);
      if (!signedIn) return;
      client.setQueryData<Profile>(qk.profile, (p) => (p ? { ...p, locale: next } : p));
      api.profile
        .update({ locale: next })
        .then((saved) => client.setQueryData(qk.profile, saved))
        .catch(() => undefined); // the choice still applies on this device
    },
    [client, signedIn],
  );

  let content: ReactNode;
  if (!isConfigured) content = <ConfigMissing />;
  else if (isAuthenticated) content = <SignedIn />;
  else if (inProgress !== InteractionStatus.None) content = <Splash />;
  else content = <Landing />;

  return (
    <I18nProvider locale={locale} setLocale={setLocale}>
      <ToastProvider>{content}</ToastProvider>
    </I18nProvider>
  );
}
