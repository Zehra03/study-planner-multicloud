import { useState } from 'react';
import { Link } from '../../app/router';
import { Icon } from '../../components/brand/Icon';
import { Button, IconButton } from '../../components/ui/Button';
import { ErrorState, SaveState, SkeletonRows } from '../../components/ui/Feedback';
import { PageHeader, Sheet } from '../../components/ui/Page';
import { useI18n } from '../../i18n';
import { byOrder, longGoals } from '../../lib/planning';
import { useGoals, useProfile, useProfilePatch, useRoles } from '../../lib/queries';
import type { Profile, Value } from '../../lib/types';
import { useAutosave } from '../../lib/useAutosave';
import './mission.css';

type TextKey = 'mission' | 'vision' | 'mattersMost';

/** A long text that saves itself while the user writes. */
function Writing({
  field,
  initial,
  label,
  placeholder,
  max,
  large = false,
}: {
  field: TextKey;
  initial: string;
  label: string;
  placeholder: string;
  max: number;
  large?: boolean;
}) {
  const patch = useProfilePatch();
  const [text, setText] = useState(initial);
  const autosave = useAutosave((value: string) => patch.mutateAsync({ [field]: value }));
  const id = `mission-${field}`;

  return (
    <div className={`writing ${large ? 'writing--large' : ''}`}>
      <div className="writing__head">
        <label className="micro" htmlFor={id}>
          {label}
        </label>
        <SaveState status={autosave.status} onRetry={autosave.retry} />
      </div>
      <textarea
        id={id}
        className="writing__text"
        value={text}
        maxLength={max}
        rows={large ? 6 : 4}
        placeholder={placeholder}
        onChange={(event) => {
          setText(event.target.value);
          autosave.schedule(event.target.value);
        }}
        onBlur={autosave.flush}
      />
    </div>
  );
}

function Values({ initial }: { initial: Value[] }) {
  const { t } = useI18n();
  const patch = useProfilePatch();
  const [values, setValues] = useState<Value[]>(initial);
  const autosave = useAutosave((list: Value[]) =>
    patch.mutateAsync({
      values: list.filter((v) => v.name.trim()).map((v) => ({ name: v.name.trim(), note: v.note?.trim() ?? '' })),
    }),
  );

  function change(next: Value[], now = false) {
    setValues(next);
    autosave.schedule(next);
    if (now) autosave.flush();
  }

  return (
    <Sheet
      title={t('mission.values')}
      meta={
        <>
          <SaveState status={autosave.status} onRetry={autosave.retry} />
          <span className="counter">{t('common.ratio', { done: values.length, total: 12 })}</span>
        </>
      }
      hint={t('mission.valuesHint')}
      flush
    >
      {values.length === 0 && <p className="list-editor__empty">{t('mission.valuesEmpty')}</p>}
      <ul className="list-editor">
        {values.map((value, i) => (
          <li key={i} className="list-editor__row list-editor__row--pair">
            <input
              className="inline-add__input list-editor__name"
              value={value.name}
              maxLength={40}
              placeholder={t('mission.valueNamePlaceholder')}
              aria-label={`${t('mission.valueName')} ${i + 1}`}
              onChange={(event) => change(values.map((v, j) => (j === i ? { ...v, name: event.target.value } : v)))}
              onBlur={autosave.flush}
            />
            <input
              className="inline-add__input"
              value={value.note ?? ''}
              maxLength={200}
              placeholder={t('mission.valueNotePlaceholder')}
              aria-label={`${t('mission.valueNote')} ${i + 1}`}
              onChange={(event) => change(values.map((v, j) => (j === i ? { ...v, note: event.target.value } : v)))}
              onBlur={autosave.flush}
            />
            <IconButton
              icon="close"
              size="sm"
              label={`${t('mission.removeValue')}: ${value.name}`}
              onClick={() => change(values.filter((_, j) => j !== i), true)}
            />
          </li>
        ))}
      </ul>
      {values.length < 12 && (
        <div className="sheet__foot">
          <Button size="sm" variant="ghost" icon="plus" onClick={() => setValues([...values, { name: '', note: '' }])}>
            {t('mission.addValue')}
          </Button>
        </div>
      )}
    </Sheet>
  );
}

function Principles({ initial }: { initial: string[] }) {
  const { t } = useI18n();
  const patch = useProfilePatch();
  const [items, setItems] = useState<string[]>(initial);
  const autosave = useAutosave((list: string[]) =>
    patch.mutateAsync({ principles: list.map((p) => p.trim()).filter(Boolean) }),
  );

  function change(next: string[], now = false) {
    setItems(next);
    autosave.schedule(next);
    if (now) autosave.flush();
  }

  return (
    <Sheet
      title={t('mission.principles')}
      meta={
        <>
          <SaveState status={autosave.status} onRetry={autosave.retry} />
          <span className="counter">{t('common.ratio', { done: items.length, total: 12 })}</span>
        </>
      }
      hint={t('mission.principlesHint')}
      flush
    >
      {items.length === 0 && <p className="list-editor__empty">{t('mission.principlesEmpty')}</p>}
      <ol className="list-editor">
        {items.map((item, i) => (
          <li key={i} className="list-editor__row">
            <span className="list-editor__num" aria-hidden="true">
              {i + 1}
            </span>
            <input
              className="inline-add__input list-editor__serif"
              value={item}
              maxLength={200}
              placeholder={t('mission.principlePlaceholder')}
              aria-label={`${t('mission.principles')} ${i + 1}`}
              onChange={(event) => change(items.map((p, j) => (j === i ? event.target.value : p)))}
              onBlur={autosave.flush}
            />
            <IconButton
              icon="close"
              size="sm"
              label={`${t('mission.removePrinciple')}: ${item}`}
              onClick={() => change(items.filter((_, j) => j !== i), true)}
            />
          </li>
        ))}
      </ol>
      {items.length < 12 && (
        <div className="sheet__foot">
          <Button size="sm" variant="ghost" icon="plus" onClick={() => setItems([...items, ''])}>
            {t('mission.addPrinciple')}
          </Button>
        </div>
      )}
    </Sheet>
  );
}

function LongGoals() {
  const { t } = useI18n();
  const roles = useRoles();
  const goals = useGoals();
  const long = longGoals(goals.data);
  const sorted = [...(roles.data ?? [])].sort(byOrder);
  const roleIds = new Set(sorted.map((r) => r.id));
  const groups = [
    ...sorted.map((role) => ({ key: role.id, name: role.name, items: long.filter((g) => g.roleId === role.id) })),
    { key: 'none', name: t('mission.noRole'), items: long.filter((g) => !g.roleId || !roleIds.has(g.roleId)) },
  ].filter((group) => group.items.length > 0);

  return (
    <Sheet
      title={t('mission.longGoals')}
      actions={
        <Link to="/roles" className="btn btn--ghost btn--sm">
          {t('mission.manageRoles')}
          <Icon name="arrowRight" size={14} />
        </Link>
      }
    >
      {groups.length === 0 ? (
        <p className="muted">{t('mission.longGoalsEmpty')}</p>
      ) : (
        <dl className="long-goals">
          {groups.map((group) => (
            <div key={group.key} className="long-goals__group">
              <dt>{group.name}</dt>
              {group.items.map((goal) => (
                <dd key={goal.id} className={goal.done ? 'is-done' : ''}>
                  <Icon name={goal.done ? 'check' : 'flag'} size={14} />
                  {goal.title}
                </dd>
              ))}
            </div>
          ))}
        </dl>
      )}
    </Sheet>
  );
}

function MissionEditor({ profile }: { profile: Profile }) {
  const { t } = useI18n();
  return (
    <>
      <section className="manuscript">
        <Writing
          field="mission"
          initial={profile.mission}
          label={t('mission.mission')}
          placeholder={t('mission.missionPlaceholder')}
          max={4000}
          large
        />
        <div className="manuscript__pair">
          <Writing field="vision" initial={profile.vision} label={t('mission.vision')} placeholder={t('mission.visionPlaceholder')} max={2000} />
          <Writing
            field="mattersMost"
            initial={profile.mattersMost}
            label={t('mission.mattersMost')}
            placeholder={t('mission.mattersMostPlaceholder')}
            max={2000}
          />
        </div>
      </section>
      <div className="mission__lists">
        <Values initial={profile.values} />
        <Principles initial={profile.principles} />
      </div>
    </>
  );
}

export function Mission() {
  const { t } = useI18n();
  const profile = useProfile();
  return (
    <div className="page mission">
      <PageHeader eyebrow={t('nav.groups.compass')} title={t('mission.title')} lead={t('mission.lead')} flow="mission" />
      {profile.isPending ? (
        <div className="sheet">
          <SkeletonRows rows={5} height={28} />
        </div>
      ) : profile.isError ? (
        <ErrorState error={profile.error} onRetry={() => void profile.refetch()} />
      ) : (
        <MissionEditor profile={profile.data} />
      )}
      <LongGoals />
    </div>
  );
}
