import { useMsal } from '@azure/msal-react';
import { useState } from 'react';
import { loginRequest } from '../../auth/msal';
import { Logo } from '../../components/brand/Logo';
import { Button } from '../../components/ui/Button';
import { Segmented } from '../../components/ui/Checkbox';
import { useI18n, type Locale, type MessageKey } from '../../i18n';
import { NightWindows } from './NightWindows';
import './landing.css';

const STEPS: MessageKey[] = ['landing.steps.mission', 'landing.steps.roles', 'landing.steps.rocks', 'landing.steps.review'];

export function Landing() {
  const { t, locale, setLocale } = useI18n();
  const { instance } = useMsal();
  const [redirecting, setRedirecting] = useState(false);

  function signIn() {
    setRedirecting(true);
    instance.loginRedirect(loginRequest).catch(() => setRedirecting(false));
  }

  return (
    <div className="landing">
      <div className="landing__text">
        <header className="landing__top">
          <Logo size={30} />
          <Segmented<Locale>
            label={t('settings.language')}
            value={locale}
            onChange={setLocale}
            options={[
              { value: 'tr', label: 'TR' },
              { value: 'en', label: 'EN' },
            ]}
          />
        </header>

        <main className="landing__main">
          <p className="micro">{t('landing.eyebrow')}</p>
          <h1 className="landing__title">{t('app.tagline')}</h1>
          <p className="landing__lead">{t('landing.lead')}</p>
          <div className="landing__cta">
            <Button variant="primary" icon="arrowRight" onClick={signIn} busy={redirecting}>
              {redirecting ? t('landing.signingIn') : t('landing.signIn')}
            </Button>
            <p className="landing__privacy">{t('landing.privacy')}</p>
          </div>

          <ol className="landing__steps">
            {STEPS.map((step, i) => (
              <li key={step}>
                <span className="landing__num" aria-hidden="true">
                  {['I', 'II', 'III', 'IV'][i]}
                </span>
                <span>{t(step)}</span>
              </li>
            ))}
          </ol>
        </main>

        <footer className="landing__foot">{t('landing.cloud')}</footer>
      </div>

      <figure className="landing__art">
        <NightWindows />
        <figcaption className="micro">{t('landing.windowsTitle')}</figcaption>
      </figure>
    </div>
  );
}
