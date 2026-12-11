// The shapes the Sevenly API returns (see api/src/routes). Dates are
// "YYYY-MM-DD" strings, times "HH:MM", timestamps ISO 8601.

export type IsoDate = string;
export type Time = string;

export const CATEGORIES = ['bigRock', 'study', 'personal', 'appointment', 'renewal'] as const;
export type Category = (typeof CATEGORIES)[number];

export const DIMENSIONS = ['physical', 'mental', 'spiritual', 'social'] as const;
export type Dimension = (typeof DIMENSIONS)[number];

export const QUADRANTS = [1, 2, 3, 4] as const;
export type Quadrant = (typeof QUADRANTS)[number];

export type Horizon = 'long' | 'week';

export const RITUAL_STEPS = ['rolesReviewed', 'goalsSet', 'prioritiesSet', 'bigRocksPlaced', 'restArranged', 'reviewed'] as const;
export type RitualStep = (typeof RITUAL_STEPS)[number];

export const REVIEW_QUESTIONS = ['roles', 'quadrantTwo', 'completed', 'continuing', 'balance', 'intentional', 'improve'] as const;
export type ReviewQuestion = (typeof REVIEW_QUESTIONS)[number];

export type Mattered = 'yes' | 'partly' | 'no';

interface Stamped {
  id: string;
  createdAt: string;
  updatedAt?: string;
}

interface Completable {
  done: boolean;
  doneAt?: string | null;
}

interface Carried {
  carriedFrom?: IsoDate;
  carriedTo?: IsoDate;
}

export interface Role extends Stamped {
  name: string;
  description: string;
  order: number;
}

export interface Goal extends Stamped, Completable, Carried {
  roleId: string | null;
  title: string;
  horizon: Horizon;
  weekStart: IsoDate | null;
  parentId: string | null;
}

export interface Priority extends Stamped, Completable, Carried {
  weekStart: IsoDate;
  title: string;
  roleId: string | null;
  goalId: string | null;
  order: number;
}

export interface DailyPriority extends Stamped, Completable {
  date: IsoDate;
  weekStart: IsoDate;
  title: string;
  roleId: string | null;
  goalId: string | null;
  priorityId: string | null;
  order: number;
}

export interface Activity extends Stamped, Completable {
  title: string;
  category: Category;
  weekStart: IsoDate;
  date: IsoDate | null;
  start: Time | null;
  end: Time | null;
  durationMin: number;
  roleId: string | null;
  goalId: string | null;
  taskId: string | null;
  course: string;
  dimension: Dimension | null;
  quadrant: Quadrant | null;
}

/** Tasks made before Sevenly lack the newer fields, so those are optional. */
export interface Task extends Stamped, Completable {
  title: string;
  course?: string;
  dueDate?: IsoDate | null;
  quadrant?: Quadrant | null;
  roleId?: string | null;
  goalId?: string | null;
  notes?: string;
}

export type NoteStatus = 'uploading' | 'processing' | 'processed' | 'failed';

export interface Note {
  id: string;
  fileName: string;
  course: string;
  contentType: string;
  sizeBytes: number;
  status: NoteStatus;
  createdAt: string;
  processedAt?: string;
  pageCount?: number | null;
  sha256?: string;
  error?: string;
}

export interface PresignedPost {
  url: string;
  fields: Record<string, string>;
}

export interface Value {
  name: string;
  note?: string;
}

export interface Profile {
  mission: string;
  vision: string;
  mattersMost: string;
  values: Value[];
  principles: string[];
  locale: 'tr' | 'en' | null;
  onboardingDone: boolean;
  updatedAt: string | null;
}

export interface Week {
  weekStart: IsoDate;
  planned: boolean;
  plannedAt: string | null;
  ritual: Record<RitualStep, boolean>;
  saw: Record<Dimension, string>;
  review: {
    answers: Record<ReviewQuestion, string>;
    completed: boolean;
    completedAt: string | null;
  };
}

export interface Day {
  date: IsoDate;
  weekStart: IsoDate;
  review: { wentWell: string; improve: string; learned: string; mattered: Mattered | null };
  completed: boolean;
  completedAt: string | null;
}

export interface WeekBundle {
  week: Week;
  priorities: Priority[];
  daily: DailyPriority[];
  activities: Activity[];
  days: Day[];
}

export interface Resources {
  roles: Role;
  goals: Goal;
  priorities: Priority;
  daily: DailyPriority;
  activities: Activity;
  tasks: Task;
}
export type ResourceName = keyof Resources;

type Server = 'id' | 'createdAt' | 'updatedAt' | 'doneAt' | 'carriedFrom' | 'carriedTo';
/** What the client may send when creating a record (server fields excluded). */
export type Draft<N extends ResourceName> = Partial<Omit<Resources[N], Server | 'weekStart'>> & {
  weekStart?: IsoDate | null;
};
