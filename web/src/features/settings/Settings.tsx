import { useMsal } from '@azure/msal-react';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Icon, type IconName } from '../../components/brand/Icon';
import { Button } from '../../components/ui/Button';
import { Segmented, Switch } from '../../components/ui/Checkbox';
import { PageHeader, Sheet } from '../../components/ui/Page';
import { useToast } from '../../components/ui/Toast';
import { useI18n, type Locale, type MessageKey } from '../../i18n';
import { analyticsAvailable, EVENT_NAMES, hasConsent, setConsent } from '../../lib/analytics';
import { api } from '../../lib/api';
import { errorKey } from '../../lib/errors';
import { useToday } from '../../lib/useNow';
import './settings.css';

const CLOUD_STEPS: { key: MessageKey; icon: IconName }[] = [
  { key: 'settings.cloudSteps.hosting', icon: 'globe' },
  { key: 'settings.cloudSteps.auth', icon: 'shield' },
  { key: 'settings.cloudSteps.api', icon: 'cloud' },
  { key: 'settings.cloudSteps.data', icon: 'folder' },
  { key: 'settings.cloudSteps.files', icon: 'upload' },
  { key: 'settings.cloudSteps.ops', icon: 'repeat' },
];

export function Settings() {
  const { t, locale, setLocale } = useI18n();
  const toast = useToast();
  const client = useQueryClient();
  const { instance, accounts } = useMsal();
  const { today } = useToday();
  const account = instance.getActiveAccount() ?? accounts[0];
  const [consent, setConsentState] = useState(hasConsent);
  const [exporting, setExporting] = useState(false);

  async function exportData() {
    setExporting(true);
    try {
      const data = await api.exportAll();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `sevenly-${today}.json`;
      link.click();
      URL.revokeObjectURL(url);
      toast.success(t('settings.exported'));
    } catch (error) {
      toast.error(t(errorKey(error)));
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="page settings">
      <PageHeader title={t('settings.title')} lead={t('settings.lead')} />

      <div className="settings__grid">
        <Sheet title={t('settings.profile')} hint={t('settings.profileHint')}>
          <dl className="settings__facts">
            <div>
              <dt>{t('settings.name')}</dt>
              <dd>{account?.name ?? '—'}</dd>
            </div>
            <div>
              <dt>{t('settings.account')}</dt>
              <dd>{account?.username ?? '—'}</dd>
            </div>
          </dl>
        </Sheet>

        <Sheet title={t('settings.language')} hint={t('settings.languageHint')}>
          <Segmented<Locale>
            label={t('settings.language')}
            value={locale}
            onChange={setLocale}
            options={[
              { value: 'tr', label: t('settings.languages.tr') },
              { value: 'en', label: t('settings.languages.en') },
            ]}
          />
        </Sheet>

        <Sheet title={t('settings.analytics')} hint={t('settings.analyticsHint')}>
          <div className="settings__stack">
            {analyticsAvailable ? (
              <Switch
                checked={consent}
                onChange={(on) => {
                  setConsent(on);
                  setConsentState(on);
                }}
                label={t('settings.analyticsToggle')}
              />
            ) : (
              <p className="muted">{t('settings.analyticsUnavailable')}</p>
            )}
            <div>
              <p className="micro">{t('settings.events')}</p>
              <ul className="settings__events">
                {EVENT_NAMES.map((name) => (
                  <li key={name}>
                    <code>{name}</code>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </Sheet>

        <Sheet title={t('settings.week')}>
          <p className="settings__text">{t('settings.weekHint')}</p>
        </Sheet>

        <Sheet title={t('settings.data')} hint={t('settings.exportHint')}>
          <div className="settings__actions">
            <Button icon="download" busy={exporting} onClick={() => void exportData()}>
              {t('settings.export')}
            </Button>
            <Button
              variant="danger"
              icon="logout"
              onClick={() => {
                client.clear();
                void instance.logoutRedirect();
              }}
            >
              {t('settings.signOut')}
            </Button>
          </div>
        </Sheet>
      </div>

      <Sheet title={t('settings.cloud')} night>
        <p className="settings__lead">{t('settings.cloudLead')}</p>
        <ol className="cloud-path">
          {CLOUD_STEPS.map((step) => (
            <li key={step.key}>
              <span className="cloud-path__icon" aria-hidden="true">
                <Icon name={step.icon} size={18} />
              </span>
              <span>{t(step.key)}</span>
            </li>
          ))}
        </ol>
      </Sheet>
    </div>
  );
}
