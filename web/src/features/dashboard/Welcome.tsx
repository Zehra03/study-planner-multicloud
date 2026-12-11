import { useState, type FormEvent, type ReactNode } from 'react';
import { Link } from '../../app/router';
import { Icon } from '../../components/brand/Icon';
import { Button } from '../../components/ui/Button';
import { useToast } from '../../components/ui/Toast';
import { useI18n } from '../../i18n';
import { api } from '../../lib/api';
import { errorKey } from '../../lib/errors';
import { qk, useProfilePatch } from '../../lib/queries';
import { useQueryClient } from '@tanstack/react-query';
import { ROLE_SUGGESTIONS } from '../shared/RoleDialog';

/**
 * First steps for a new user: pick roles from suggestions (nothing is added
 * without a choice), write a mission, plan the week. Can be dismissed.
 */
export function Welcome({ hasRoles, hasMission }: { hasRoles: boolean; hasMission: boolean }) {
  const { t } = useI18n();
  const toast = useToast();
  const client = useQueryClient();
  const dismiss = useProfilePatch();
  const [chosen, setChosen] = useState<string[]>([]);
  const [custom, setCustom] = useState('');
  const [busy, setBusy] = useState(false);

  const suggestions = ROLE_SUGGESTIONS.map((key) => t(key));
  const extra = chosen.filter((name) => !suggestions.includes(name));

  function toggle(name: string) {
    setChosen((list) => (list.includes(name) ? list.filter((n) => n !== name) : list.length >= 7 ? list : [...list, name]));
  }

  function addCustom(event: FormEvent) {
    event.preventDefault();
    const name = custom.trim().slice(0, 60);
    if (name && !chosen.includes(name)) toggle(name);
    setCustom('');
  }

  async function addRoles() {
    setBusy(true);
    try {
      // One after another, so the order on the page follows the order chosen.
      for (const [order, name] of chosen.entries()) await api.create('roles', { name, description: '', order });
      toast.success(t('welcome.rolesAdded'));
      setChosen([]);
    } catch (error) {
      toast.error(t(errorKey(error)));
    } finally {
      setBusy(false);
      void client.invalidateQueries({ queryKey: qk.list('roles') });
    }
  }

  const step = (done: boolean, n: number, title: string, hint: string, body?: ReactNode) => (
    <li className={`welcome__step ${done ? 'is-done' : ''}`}>
      <span className="welcome__num" aria-hidden="true">
        {done ? <Icon name="check" size={16} /> : n}
      </span>
      <div className="welcome__body">
        <h3 className="welcome__title">{title}</h3>
        <p className="muted">{hint}</p>
        {body}
      </div>
    </li>
  );

  return (
    <section className="welcome sheet" aria-labelledby="welcome-title">
      <div className="welcome__head">
        <div>
          <p className="micro">{t('welcome.eyebrow')}</p>
          <h2 id="welcome-title" className="welcome__heading">
            {t('welcome.title')}
          </h2>
          <p className="muted">{t('welcome.lead')}</p>
        </div>
        <Button variant="ghost" size="sm" busy={dismiss.isPending} onClick={() => dismiss.mutate({ onboardingDone: true })}>
          {t('welcome.dismiss')}
        </Button>
      </div>
      <ol className="welcome__steps">
        {step(
          hasRoles,
          1,
          t('welcome.step1'),
          t('welcome.step1Hint'),
          !hasRoles && (
            <div className="welcome__roles">
              <div className="chip-row">
                {[...suggestions, ...extra].map((name) => (
                  <button key={name} type="button" className="toggle-chip" aria-pressed={chosen.includes(name)} onClick={() => toggle(name)}>
                    {chosen.includes(name) && <Icon name="check" size={14} />}
                    {name}
                  </button>
                ))}
              </div>
              <form className="inline-add" onSubmit={addCustom}>
                <input
                  className="inline-add__input"
                  value={custom}
                  maxLength={60}
                  placeholder={t('welcome.customRole')}
                  aria-label={t('welcome.customRole')}
                  onChange={(event) => setCustom(event.target.value)}
                />
                <Button type="submit" size="sm" variant="ghost" icon="plus" disabled={!custom.trim()}>
                  {t('common.add')}
                </Button>
              </form>
              <Button variant="primary" size="sm" disabled={chosen.length === 0} busy={busy} onClick={addRoles}>
                {chosen.length === 0 ? t('roles.add') : t('welcome.addRoles', { count: chosen.length })}
              </Button>
            </div>
          ),
        )}
        {step(
          hasMission,
          2,
          t('welcome.step2'),
          t('welcome.step2Hint'),
          !hasMission && (
            <Link to="/mission" className="btn btn--secondary btn--sm">
              {t('dashboard.writeMission')}
            </Link>
          ),
        )}
        {step(
          false,
          3,
          t('welcome.step3'),
          t('welcome.step3Hint'),
          <Link to="/planner" className="btn btn--secondary btn--sm">
            {t('dashboard.planWeek')}
          </Link>,
        )}
      </ol>
    </section>
  );
}
