import { useCallback, useEffect, useState } from 'react';
import { track } from '../analytics.js';
import { api } from '../api.js';

const DAY_MS = 24 * 60 * 60 * 1000;

function todayIso() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

function daysUntil(isoDate) {
  const due = new Date(`${isoDate}T00:00:00`);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((due - today) / DAY_MS);
}

function dueLabel(task) {
  if (task.done) return 'Done';
  const days = daysUntil(task.dueDate);
  if (days < 0) return `Overdue by ${-days} day${days === -1 ? '' : 's'}`;
  if (days === 0) return 'Due today';
  if (days === 1) return 'Due tomorrow';
  return `Due in ${days} days`;
}

export default function Tasks() {
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [form, setForm] = useState({ course: '', title: '', dueDate: todayIso() });
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      setTasks(await api.listTasks());
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const update = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));

  async function addTask(e) {
    e.preventDefault();
    setSaving(true);
    try {
      await api.createTask(form);
      track('task_created', {
        has_course: Boolean(form.course.trim()),
        days_until_due: daysUntil(form.dueDate),
      });
      setForm((f) => ({ ...f, title: '' }));
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function toggleDone(task) {
    setTasks((all) => all.map((t) => (t.id === task.id ? { ...t, done: !t.done } : t)));
    try {
      await api.setTaskDone(task.id, !task.done);
      if (!task.done) track('task_completed');
    } catch (err) {
      setError(err.message);
    }
    await load();
  }

  async function removeTask(task) {
    if (!window.confirm(`Delete "${task.title}"?`)) return;
    try {
      await api.deleteTask(task.id);
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <section className="card">
      <h2>Tasks</h2>

      <form className="stack-form" onSubmit={addTask}>
        <div className="row">
          <input placeholder="Course, e.g. CSE415" value={form.course} maxLength={100} onChange={update('course')} />
          <input type="date" required value={form.dueDate} onChange={update('dueDate')} aria-label="Due date" />
        </div>
        <div className="row">
          <input
            placeholder="What needs to be done?"
            required
            value={form.title}
            maxLength={200}
            onChange={update('title')}
          />
          <button type="submit" className="primary" disabled={saving}>
            {saving ? 'Adding…' : 'Add task'}
          </button>
        </div>
      </form>

      {error && <p className="error">{error}</p>}

      {loading ? (
        <p className="muted">Loading…</p>
      ) : tasks.length === 0 ? (
        <p className="muted">No tasks yet. Add your first deadline above.</p>
      ) : (
        <ul className="list">
          {tasks.map((task) => {
            const overdue = !task.done && daysUntil(task.dueDate) < 0;
            return (
              <li key={task.id} className={task.done ? 'done' : ''}>
                <label className="check">
                  <input type="checkbox" checked={task.done} onChange={() => toggleDone(task)} />
                  <span className="title">{task.title}</span>
                </label>
                <div className="meta">
                  {task.course && <span className="badge">{task.course}</span>}
                  <span className={overdue ? 'due overdue' : 'due'}>
                    {dueLabel(task)} · {task.dueDate}
                  </span>
                </div>
                <button type="button" className="icon" title="Delete task" onClick={() => removeTask(task)}>
                  ✕
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
