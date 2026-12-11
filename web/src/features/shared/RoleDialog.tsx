import { useState } from 'react';
import { Dialog } from '../../components/ui/Dialog';
import { TextAreaField, TextField } from '../../components/ui/Field';
import { useI18n, type MessageKey } from '../../i18n';
import { nextOrder } from '../../lib/planning';
import { useCreate, useRoles, useUpdate } from '../../lib/queries';
import type { Role } from '../../lib/types';
import { FormFrame } from './FormFrame';

export const ROLE_SUGGESTIONS: MessageKey[] = [
  'welcome.suggestions.student',
  'welcome.suggestions.friend',
  'welcome.suggestions.family',
  'welcome.suggestions.self',
  'welcome.suggestions.teammate',
  'welcome.suggestions.employee',
  'welcome.suggestions.volunteer',
  'welcome.suggestions.mentor',
];

function RoleForm({ role, onDone }: { role?: Role; onDone: () => void }) {
  const { t } = useI18n();
  const roles = useRoles();
  const create = useCreate('roles');
  const update = useUpdate('roles');
  const [name, setName] = useState(role?.name ?? '');
  const [description, setDescription] = useState(role?.description ?? '');
  const [error, setError] = useState<string | null>(null);

  const taken = new Set((roles.data ?? []).map((r) => r.name.toLocaleLowerCase()));
  const suggestions = ROLE_SUGGESTIONS.map((key) => t(key)).filter((label) => !taken.has(label.toLocaleLowerCase()));

  async function submit() {
    const clean = name.trim();
    if (!clean) {
      setError(t('common.required'));
      return;
    }
    try {
      if (role) await update.mutateAsync({ id: role.id, patch: { name: clean, description: description.trim() } });
      else await create.mutateAsync({ name: clean, description: description.trim(), order: nextOrder(roles.data ?? []) });
      onDone();
    } catch {
      // the mutation shows the error
    }
  }

  return (
    <FormFrame onSubmit={submit} onCancel={onDone} busy={create.isPending || update.isPending}>
      <TextField
        label={t('roles.name')}
        placeholder={t('roles.namePlaceholder')}
        value={name}
        maxLength={60}
        autoFocus
        error={error}
        onChange={(event) => {
          setName(event.target.value);
          setError(null);
        }}
      />
      {!role && suggestions.length > 0 && (
        <div className="field">
          <span className="field__label">{t('roles.suggestions')}</span>
          <div className="chip-row">
            {suggestions.map((label) => (
              <button
                key={label}
                type="button"
                className="toggle-chip"
                aria-pressed={name === label}
                onClick={() => {
                  setName(label);
                  setError(null);
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}
      <TextAreaField
        label={t('roles.description')}
        placeholder={t('roles.descriptionPlaceholder')}
        optional
        value={description}
        maxLength={300}
        rows={3}
        onChange={(event) => setDescription(event.target.value)}
      />
    </FormFrame>
  );
}

export function RoleDialog({ open, onClose, role }: { open: boolean; onClose: () => void; role?: Role }) {
  const { t } = useI18n();
  return (
    <Dialog open={open} onClose={onClose} title={role ? t('roles.edit') : t('roles.new')} bare>
      <RoleForm role={role} onDone={onClose} />
    </Dialog>
  );
}
