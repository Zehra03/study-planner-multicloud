import { useState } from 'react';
import { setSearchParam, useLocation } from '../../app/router';
import { Icon } from '../../components/brand/Icon';
import { Button } from '../../components/ui/Button';
import { Checkbox } from '../../components/ui/Checkbox';
import { ConfirmDialog } from '../../components/ui/Dialog';
import { ErrorState, SaveState, SkeletonRows } from '../../components/ui/Feedback';
import { FlowRibbon, NightHeader, Sheet } from '../../components/ui/Page';
import { useToast } from '../../components/ui/Toast';
import { RenewalQuarters } from '../../components/viz/RenewalQuarters';
import { useI18n } from '../../i18n';
import { track } from '../../lib/analytics';
import { formatHours, formatWeekRange, isIsoDate, isoWeek, mondayOf } from '../../lib/dates';
import { plannedMinutes, quadrantMinutes, weekGoals } from '../../lib/planning';
import { useCarry, useGoals, useWeek, useWeekPatch } from '../../lib/queries';
import { QUADRANTS, REVIEW_QUESTIONS, type IsoDate, type ReviewQuestion, type Week } from '../../lib/types';
import { useAutosave } from '../../lib/useAutosave';
import { useToday } from '../../lib/useNow';
import { WeekNav } from '../planner/sections';
import '../../components/viz/viz.css';
import './reviews.css';

function Answer({ monday, question, initial }: { monday: IsoDate; question: ReviewQuestion; initial: string }) {
  const { t } = useI18n();
  const patch = useWeekPatch(monday);
  const [text, setText] = useState(initial);
  const autosave = useAutosave((value: string) => patch.mutateAsync({ review: { answers: { [question]: value } } }));
  const id = `review-${question}`;
  return (
    <div className="question">
      <div className="writing__head">
        <label className="question__label" htmlFor={id}>
          {t(`weeklyReview.q.${question}`)}
        </label>
        <SaveState status={autosave.status} onRetry={autosave.retry} />
      </div>
      <textarea
        id={id}
        className="saw__text"
        rows={3}
        maxLength={2000}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          autosave.schedule(event.target.value);
        }}
        onBlur={autosave.flush}
      />
    </div>
  );
}

function Stat({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="stat">
      <span className="micro">{label}</span>
      <span className="stat__value tabular">{value}</span>
      {detail && <span className="stat__detail">{detail}</span>}
    </div>
  );
}

function Questions({ monday, week }: { monday: IsoDate; week: Week }) {
  const { t } = useI18n();
  const toast = useToast();
  const patch = useWeekPatch(monday);

  function complete(completed: boolean) {
    patch.mutate(
      { review: { completed }, ...(completed ? { ritual: { reviewed: true } } : {}) },
      {
        onSuccess: () => {
          if (completed && !week.review.completed) {
            track('weekly_review_completed');
            toast.success(t('weeklyReview.completed'));
          }
        },
      },
    );
  }

  return (
    <Sheet title={t('weeklyReview.questions')} night className="reflection">
      <div className="reflection__grid">
        {REVIEW_QUESTIONS.map((q) => (
          <Answer key={q} monday={monday} question={q} initial={week.review.answers[q]} />
        ))}
      </div>
      <div className="reflection__foot">
        {week.review.completed ? (
          <>
            <span className="reflection__done">
              <Icon name="check" size={16} />
              {t('weeklyReview.completed')}
            </span>
            <Button variant="ghost" size="sm" onClick={() => complete(false)}>
              {t('weeklyReview.reopen')}
            </Button>
          </>
        ) : (
          <Button variant="night" icon="book" busy={patch.isPending} onClick={() => complete(true)}>
            {t('weeklyReview.complete')}
          </Button>
        )}
      </div>
    </Sheet>
  );
}

export function WeeklyReview() {
  const { t, intl } = useI18n();
  const toast = useToast();
  const { today } = useToday();
  const { search } = useLocation();
  const currentMonday = mondayOf(today);
  const param = search.get('week');
  const monday = param && isIsoDate(param) ? mondayOf(param) : currentMonday;
  const week = useWeek(monday);
  const goals = useGoals();
  const carry = useCarry(monday);
  const [picked, setPicked] = useState<{ monday: IsoDate; ids: string[] }>({ monday, ids: [] });
  const [confirming, setConfirming] = useState(false);

  const selected = picked.monday === monday ? picked.ids : [];
  const toggle = (id: string, on: boolean) =>
    setPicked({ monday, ids: on ? [...selected, id] : selected.filter((x) => x !== id) });

  const bundle = week.data;
  const activities = bundle?.activities ?? [];
  const goalsOfWeek = weekGoals(goals.data, monday);
  const priorities = bundle?.priorities ?? [];
  const rocks = activities.filter((a) => a.category === 'bigRock');
  const scheduled = activities.filter((a) => a.date);
  const plannedTotal = scheduled.reduce((sum, a) => sum + plannedMinutes(a), 0);
  const doneTotal = scheduled.filter((a) => a.done).reduce((sum, a) => sum + plannedMinutes(a), 0);
  const audit = quadrantMinutes(activities);
  const maxBar = Math.max(1, ...QUADRANTS.map((q) => audit.byQuadrant[q]));

  const unfinished = [
    ...goalsOfWeek.filter((g) => !g.done).map((g) => ({ id: g.id, title: g.title, kind: 'goal' as const, carried: Boolean(g.carriedTo) })),
    ...priorities.filter((p) => !p.done).map((p) => ({ id: p.id, title: p.title, kind: 'priority' as const, carried: Boolean(p.carriedTo) })),
  ];
  const ratio = (done: number, total: number) => t('common.ratio', { done, total });

  async function carryOver() {
    const chosen = unfinished.filter((item) => selected.includes(item.id) && !item.carried);
    await carry.mutateAsync({
      goalIds: chosen.filter((item) => item.kind === 'goal').map((item) => item.id),
      priorityIds: chosen.filter((item) => item.kind === 'priority').map((item) => item.id),
    });
    setPicked({ monday, ids: [] });
    toast.success(t('weeklyReview.carried'));
  }

  return (
    <div className="page weekly-review">
      <NightHeader
        eyebrow={`${t('nav.groups.reflect')} · ${t('time.week', { week: isoWeek(monday).week })}`}
        title={t('weeklyReview.title')}
        lead={
          <>
            <span className="night-head__date">{formatWeekRange(monday, intl)}</span>
            {t('weeklyReview.lead')}
          </>
        }
        actions={
          <WeekNav monday={monday} current={currentMonday} onChange={(next) => setSearchParam('week', next === currentMonday ? null : next)} />
        }
      />
      <FlowRibbon current="review" />

      {week.isPending ? (
        <div className="sheet">
          <SkeletonRows rows={5} />
        </div>
      ) : week.isError || !bundle ? (
        <ErrorState error={week.error} onRetry={() => void week.refetch()} />
      ) : (
        <>
          <Sheet title={t('weeklyReview.summary')}>
            <div className="stats">
              <Stat label={t('weeklyReview.goals')} value={ratio(goalsOfWeek.filter((g) => g.done).length, goalsOfWeek.length)} />
              <Stat label={t('weeklyReview.priorities')} value={ratio(priorities.filter((p) => p.done).length, priorities.length)} />
              <Stat label={t('weeklyReview.bigRocks')} value={ratio(rocks.filter((a) => a.done).length, rocks.length)} />
              <Stat
                label={t('weeklyReview.hours')}
                value={t('weeklyReview.hoursValue', { done: formatHours(doneTotal, intl), planned: formatHours(plannedTotal, intl) })}
              />
            </div>
            <div className="review__columns review__columns--tight">
              <div>
                <h3 className="micro review__subhead">{t('weeklyReview.quadrants')}</h3>
                {audit.total - audit.unsorted === 0 ? (
                  <p className="muted">{t('matrix.auditEmpty')}</p>
                ) : (
                  <ul className="bars">
                    {QUADRANTS.map((q) => (
                      <li key={q} className={`bar ${q === 2 ? 'bar--focus' : ''}`}>
                        <span className="bar__label">
                          <strong>{t(`quadrants.numeral.q${q}`)}</strong>
                          {t(`quadrants.name.q${q}`)}
                        </span>
                        <span className="bar__track" aria-hidden="true">
                          <span className="bar__fill" style={{ display: 'block', width: `${(audit.byQuadrant[q] / maxBar) * 100}%` }} />
                        </span>
                        <span className="bar__value tabular">
                          {formatHours(audit.byQuadrant[q], intl)} {t('units.h')}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div>
                <h3 className="micro review__subhead">{t('weeklyReview.balance')}</h3>
                <RenewalQuarters activities={activities} />
              </div>
            </div>
          </Sheet>

          <Sheet
            title={t('weeklyReview.carry')}
            hint={unfinished.length > 0 ? t('weeklyReview.carryHint') : undefined}
            actions={
              unfinished.length > 0 && (
                <Button size="sm" variant="primary" icon="arrowRight" disabled={selected.length === 0} onClick={() => setConfirming(true)}>
                  {selected.length === 0 ? t('weeklyReview.carryNone') : t('weeklyReview.carryButton', { count: selected.length })}
                </Button>
              )
            }
            flush
          >
            {unfinished.length === 0 ? (
              <p className="review__empty">{t('weeklyReview.carryEmpty')}</p>
            ) : (
              <ul className="ruled">
                {unfinished.map((item) => (
                  <li key={item.id}>
                    <Checkbox
                      checked={item.carried || selected.includes(item.id)}
                      disabled={item.carried}
                      strike={false}
                      onChange={(on) => toggle(item.id, on)}
                      label={item.title}
                    />
                    <span className="chip-row">
                      <span className="chip chip--outline">{item.kind === 'goal' ? t('weeklyReview.goal') : t('weeklyReview.priority')}</span>
                      {item.carried && <span className="chip chip--sage">{t('weeklyReview.carriedTag')}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Sheet>

          <Questions key={monday} monday={monday} week={bundle.week} />
        </>
      )}

      <ConfirmDialog
        open={confirming}
        title={t('weeklyReview.carry')}
        message={t('weeklyReview.carryConfirm', { count: selected.length })}
        confirmLabel={t('weeklyReview.carryButton', { count: selected.length })}
        danger={false}
        onConfirm={carryOver}
        onClose={() => setConfirming(false)}
      />
    </div>
  );
}
