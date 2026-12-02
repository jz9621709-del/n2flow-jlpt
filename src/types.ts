export type BookName = "初级上" | "初级下" | "中级上" | "中级下";
export type JLPTLevel = "N5" | "N4" | "N3" | "N2";
export type DayPhase = "Day A" | "Day B" | "Day C" | "Review Day";
export type MistakeType = "particle" | "conjugation" | "meaning" | "listening";
export type ReviewRating = "easy" | "hard" | "forgot";
export type RestKind = "weekly" | "redeemed" | "force-majeure" | "postpone";

export interface VocabItem {
  kana: string;
  kanji: string;
  cn: string;
  pos?: string;
}

export interface Lesson {
  id: number;
  book: BookName;
  bookLesson: number;
  level: JLPTLevel;
  title: string;
  grammar: string[];
  vocab: VocabItem[];
  wordCount: number;
  milestone: boolean;
  unit: number;
}

export interface UnitInfo {
  index: number;
  book: BookName;
  name: string;
  lessons: [number, number];
  column: "phonetics" | "culture";
}

export interface LessonProgress {
  id: number;
  status: "locked" | "in_progress" | "completed";
  dayADoneAt?: string;
  dayBDoneAt?: string;
  stars?: number;
  /** Task IDs completed for this lesson paired with completion date (YYYY-MM-DD) */
  completedTasks?: Record<string, string>;
}

export interface ReviewCard {
  id: string;
  lessonId: number;
  learnedOn: string;
  stage: number;
  dueDate: string;
  bonusDates: string[];
  totalReviews: number;
  stuckCount: number;
  cycle: number;
  archived: boolean;
  words?: number;
  lastResult?: ReviewRating;
  lastReviewedAt?: string;
}

export interface CheckinRecord {
  date: string;
  taskIds: string[];
  completedAt?: string;
  isReviewDay?: boolean;
  lessonId?: number;
  phase?: DayPhase;
  backlogReviewed?: number[];
  pointsAwarded?: number;
  baseCheckinPoints?: number;
  overLessonDayCap?: boolean;
  isRecovered?: boolean;
  preCheckinSnapshot?: {
    currentLesson: number;
    dayPhase: DayPhase;
    lessonProgress?: LessonProgress;
    completedUnitReviews: number[];
    createdReviewCardId?: string;
  };
  /** MOJiTest daily cross-study checkoffs */
  mojitestReviewDone?: boolean;
  mojitestNewDone?: boolean;
  mojitestReviewPointsAwarded?: boolean;
  mojitestNewPointsAwarded?: boolean;
  mojitestComboAwarded?: boolean;
  /** Duolingo daily checkoff (+2 PTS, refundable on uncheck) */
  duolingoDone?: boolean;
  duolingoPointsAwarded?: boolean;
  /** Daily 1-lesson Ebbinghaus grammar focus browse */
  grammarReviewedLessonId?: number;
  grammarReviewedStage?: string;
  grammarPointsAwarded?: boolean;
  grammarPrevCardSnapshot?: ReviewCard | null;
  grammarCreatedCardId?: string;
}

export interface CustomTask {
  title: string;
  note?: string;
  createdAt: string;
  source: "manual" | "ai";
}

export interface MistakeExample {
  jp: string;
  kana?: string;
  cn: string;
  note?: string;
}

export interface MistakeTable {
  title?: string;
  headers: string[];
  rows: string[][];
}

export interface MistakeDetail {
  reading?: string;
  meaning?: string;
  grammarRule?: string;
  mistakePoint?: string;
  memoryTip?: string;
  sourceQuestion?: string;
  examples?: MistakeExample[];
  table?: MistakeTable;
  markdownDetail?: string;
}

export interface MistakeDraft {
  type: MistakeType;
  front: string;
  note: string;
  lessonId?: number;
  detail?: MistakeDetail;
}

export interface MistakeItem {
  id: string;
  createdAt: string;
  date: string;
  type: MistakeType;
  front: string;
  note: string;
  lessonId: number;
  mastered: boolean;
  source: "manual" | "review" | "ai";
  detail?: MistakeDetail;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: number;
  applied?: string[];
  mode?: "local" | "ai";
  error?: string;
  suggestedMistake?: MistakeDraft;
  savedMistakeId?: string;
}

export interface AISettings {
  provider: "auto" | "openai" | "gemini";
  baseUrl: string;
  apiKey: string;
  model: string;
  temperature: number;
}

export interface AppSettings {
  examDate: string;
  examLabel: string;
  reminderTime: string;
  notificationsEnabled: boolean;
  paceDaysPerLesson: 1 | 2 | 3;
  ai: AISettings;
}

export interface PointsLedgerEntry {
  id: string;
  date: string;
  createdAt: string;
  delta: number;
  balanceAfter: number;
  reason: string;
  kind:
    | "checkin"
    | "streak"
    | "unit"
    | "review"
    | "mojitest"
    | "duolingo"
    | "grammar"
    | "weekly_report"
    | "redeem"
    | "penalty"
    | "seed";
}

export interface ToastItem {
  id: string;
  text: string;
  tone: "ok" | "info" | "warn";
}

export interface WordBatchInfo {
  total: number;
  batches: number;
  batch: number;
  size: number;
  from: number;
  to: number;
}

export interface TaskItem {
  id: string;
  dim: "vocab" | "grammar" | "text" | "listening" | "practice";
  dimLabel: string;
  title: string;
  detail: string;
}

export interface ScheduleDay {
  date: string;
  dayIndex: number;
  isToday: boolean;
  type: "learn" | "unit-review" | "rest" | "custom" | "finished";
  restKind?: RestKind;
  phase: DayPhase;
  phaseLabel: string;
  phaseIndex: number;
  phaseTotal: number;
  lessonId: number;
  unitLessons?: number[];
  unitIndex?: number;
  unitLabel?: string;
  customTask?: CustomTask;
  completedToday?: boolean;
  reviewLessons: Array<{
    lessonId: number;
    stageLabel: string;
    isBonus: boolean;
  }>;
  backlogLessons: number[];
}

export interface AIPatch {
  paceDaysPerLesson?: 1 | 2 | 3;
  currentLesson?: number;
  dayPhase?: DayPhase;
  /** Standard paid rest/postpone/recovery routed through points store dynamic pricing */
  storeRedeem?: {
    rewardId: "postpone_1d" | "extra_rest_day" | "recover_yesterday";
    days?: number;
    targetDate?: string;
  };
  /** Emergency / force majeure direct reschedule granted by AI without points deduction */
  forceMajeureShift?: {
    days?: number;
    resumeDate?: string;
    reason: string;
  };
  /** Legacy shiftDays (positive shifts now also route through storeRedeem unless emergency) */
  shiftDays?: number;
  removeRestDays?: number;
  lessonDays?: { lessonId: number; days: 1 | 2 | 3 };
  wordCount?: { lessonId: number; count: number };
  customInsertedTask?: string;
  resetReviewForLesson?: number;
  /** Structured mistake entries added directly via AI coach */
  addMistakes?: MistakeDraft[];
}

export interface WeeklyReportMetrics {
  dates: string[];
  elapsedDays: number;
  checkinDays: number;
  protectedRestDays: number;
  postponeDays: number;
  missedDays: number;
  totalTasksChecked: number;
  avgTasksPerCheckin: number;
  lessonsAdvanced: number;
  touchedLessons: number[];
  unitReviewDays: number;
  overCapDays: number;
  mojiReviewDays: number;
  mojiNewDays: number;
  mojiComboDays: number;
  duolingoDays: number;
  grammarBrowseDays: number;
  mistakesAdded: number;
  pointsEarned: number;
  pointsSpent: number;
  pointsPenalized: number;
  pointsNet: number;
  streakAtReport: number;
  overallDone: number;
  overallTotal: number;
  examSlackDays: number;
  qualityScore: number;
  grade: "S" | "A" | "B" | "C" | "D";
}

export interface WeeklyReport {
  id: string;
  weekKey: string;
  startDate: string;
  endDate: string;
  generatedAt: string;
  trigger: "auto" | "manual";
  mode: "ai" | "local";
  keywords: string[];
  headline: string;
  progressReview: string;
  qualityReview: string;
  encouragement: string;
  nudge: string;
  rewardPoints: number;
  rewardReason: string;
  rewardAwarded: boolean;
  read: boolean;
  metrics: WeeklyReportMetrics;
}

export interface PersistedN2State {
  version: number;
  startDate: string;
  currentLesson: number;
  dayPhase: DayPhase;
  paceDaysPerLesson: 1 | 2 | 3;
  lessonDays: Record<number, 1 | 2 | 3>;
  lessonWordCounts: Record<number, number>;
  postpones: string[];
  unitReviewEnabled: boolean;
  completedUnitReviews: number[];
  lessons: Record<number, LessonProgress>;
  reviewCards: ReviewCard[];
  restDates: string[];
  weeklyRestByWeek: Record<string, string>;
  redeemedRestDates: string[];
  /** Dates rescheduled by AI due to emergency / force majeure (no points deducted, protected) */
  forceMajeureDates: string[];
  /** Dates already assessed for missed-checkin automatic point penalty (YYYY-MM-DD -> deducted PTS) */
  penalizedDates: Record<string, number>;
  /** Last past calendar date settled by automatic missed-checkin penalty checker */
  lastPenaltySettledDate: string;
  points: number;
  pointsLedger: PointsLedgerEntry[];
  reviewPointsByDate: Record<string, number>;
  customTasks: Record<string, CustomTask>;
  checkins: Record<string, CheckinRecord>;
  mistakes: MistakeItem[];
  chats: ChatMessage[];
  weeklyReports: WeeklyReport[];
  coachContext: string;
  settings: AppSettings;
  installedHintDismissed: boolean;
}
