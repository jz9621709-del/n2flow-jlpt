import type {
  AISettings,
  PersistedN2State,
  WeeklyReport,
  WeeklyReportMetrics,
} from "../types";
import { getLesson } from "./curriculum";
import {
  addDays,
  formatDate,
  formatShortDate,
  getWeekDates,
  getWeekKey,
  isWeekend,
  parseDate,
  todayStr,
} from "./dates";
import { calcStreak, getProtectedRestSet } from "./points";
import { calcExamCountdown, getOverallProgress } from "./scheduler";

/** Resolves the 7 Mon..Sun dates for an ISO-like weekKey such as "2026-W49". */
export function getWeekDatesForKey(weekKey: string, fallbackDate = todayStr()): string[] {
  const m = weekKey.match(/^(\d{4})-W(\d{2})$/);
  if (!m) return getWeekDates(fallbackDate);

  const isoYear = parseInt(m[1], 10);
  const weekNum = parseInt(m[2], 10);
  if (!Number.isFinite(isoYear) || !Number.isFinite(weekNum) || weekNum < 1 || weekNum > 53) {
    return getWeekDates(fallbackDate);
  }

  const jan4 = new Date(isoYear, 0, 4, 12, 0, 0, 0);
  const jan4Day = jan4.getDay() || 7;
  const week1Mon = new Date(jan4);
  week1Mon.setDate(jan4.getDate() - (jan4Day - 1));
  const mon = new Date(week1Mon);
  mon.setDate(week1Mon.getDate() + (weekNum - 1) * 7);
  const monStr = formatDate(mon);

  if (getWeekKey(monStr) !== weekKey) {
    return getWeekDates(fallbackDate);
  }
  return Array.from({ length: 7 }, (_, i) => addDays(monStr, i));
}

/**
 * A week is eligible to settle and grant its weekly report bonus points only if:
 * - The week has already ended (weekKey < current weekKey), OR
 * - It is the current week AND today is Saturday or Sunday (weekend settlement).
 * Mid-week Mon–Fri manual views remain live previews without locking weekend rewards.
 */
export function isWeekEligibleForReward(weekKey: string, today = todayStr()): boolean {
  const curWk = getWeekKey(today);
  if (weekKey < curWk) return true;
  if (weekKey === curWk) return isWeekend(today);
  return false;
}

/** Computes detailed Mon..Sun attendance, habit, progress, and points metrics for a weekKey. */
export function computeWeeklyMetrics(
  state: PersistedN2State,
  weekKey: string,
  asOfDate = todayStr()
): WeeklyReportMetrics {
  const dates = getWeekDatesForKey(weekKey, asOfDate);
  const startDate = dates[0];
  const endDate = dates[6];
  const upperDate = asOfDate < endDate ? asOfDate : endDate;
  const effectiveStart = state.startDate && state.startDate > startDate ? state.startDate : startDate;

  const activeDates = dates.filter((d) => d >= effectiveStart && d <= upperDate);
  const elapsedDays = activeDates.length;

  const protectedSet = getProtectedRestSet(state);
  const postponeSet = new Set(state.restDates ?? []);
  const touchedLessonsSet = new Set<number>();

  let checkinDays = 0;
  let protectedRestDays = 0;
  let postponeDays = 0;
  let missedDays = 0;
  let totalTasksChecked = 0;
  let unitReviewDays = 0;
  let overCapDays = 0;
  let mojiReviewDays = 0;
  let mojiNewDays = 0;
  let mojiComboDays = 0;
  let duolingoDays = 0;
  let grammarBrowseDays = 0;

  for (const d of dates) {
    if (d > upperDate) continue;
    const rec = state.checkins?.[d];

    if (rec?.mojitestReviewDone) mojiReviewDays += 1;
    if (rec?.mojitestNewDone) mojiNewDays += 1;
    if (rec?.mojitestReviewDone && rec?.mojitestNewDone) mojiComboDays += 1;
    if (rec?.duolingoDone) duolingoDays += 1;
    if (rec?.grammarPointsAwarded) grammarBrowseDays += 1;

    if (d < effectiveStart) continue;

    if (rec?.completedAt) {
      checkinDays += 1;
      totalTasksChecked += rec.taskIds?.length ?? 0;
      if (rec.isReviewDay) unitReviewDays += 1;
      if (rec.overLessonDayCap) overCapDays += 1;
      if (rec.lessonId) touchedLessonsSet.add(rec.lessonId);
    } else if (protectedSet.has(d)) {
      protectedRestDays += 1;
    } else if (postponeSet.has(d)) {
      postponeDays += 1;
    } else if (d < asOfDate) {
      missedDays += 1;
    }
  }

  let lessonsAdvanced = 0;
  for (const prog of Object.values(state.lessons ?? {})) {
    if (!prog) continue;
    const tasks = prog.completedTasks ?? {};
    for (const doneDate of Object.values(tasks)) {
      if (doneDate && doneDate >= startDate && doneDate <= upperDate) {
        touchedLessonsSet.add(prog.id);
      }
    }
    if (prog.dayBDoneAt && prog.dayBDoneAt >= startDate && prog.dayBDoneAt <= upperDate) {
      lessonsAdvanced += 1;
    }
  }

  let pointsEarned = 0;
  let pointsSpent = 0;
  let pointsPenalized = 0;
  let pointsNet = 0;
  for (const entry of state.pointsLedger ?? []) {
    if (!entry || entry.date < startDate || entry.date > upperDate) continue;
    if (entry.kind === "seed" || entry.kind === "weekly_report") continue;
    pointsNet += entry.delta;
    if (entry.delta > 0) {
      if (entry.kind !== "redeem") {
        pointsEarned += entry.delta;
      }
    } else if (entry.delta < 0) {
      if (entry.kind === "penalty") {
        pointsPenalized += Math.abs(entry.delta);
      } else if (entry.kind === "redeem") {
        pointsSpent += Math.abs(entry.delta);
      } else {
        // Uncheck refund reduces earned gross
        pointsEarned = Math.max(0, pointsEarned + entry.delta);
      }
    }
  }

  const mistakesAdded = (state.mistakes ?? []).filter(
    (m) => m.date >= startDate && m.date <= upperDate
  ).length;

  const avgTasksPerCheckin =
    checkinDays > 0 ? Number((totalTasksChecked / checkinDays).toFixed(1)) : 0;

  const streakAtReport = calcStreak(state, upperDate).current;
  const overall = getOverallProgress(state);
  const exam = calcExamCountdown(state);

  // Composite Quality Score (0..100): 1 planned weekly free rest day never penalizes score,
  // and an unfinished "today" (e.g. Saturday morning auto-push) never prematurely drags down attendance.
  let qualityScore = 0;
  if (elapsedDays > 0) {
    const todayRec = state.checkins?.[asOfDate];
    const todayUnsettled =
      activeDates.includes(asOfDate) &&
      !todayRec?.completedAt &&
      !protectedSet.has(asOfDate) &&
      !postponeSet.has(asOfDate);
    const effectiveElapsed = Math.max(checkinDays, elapsedDays - (todayUnsettled ? 1 : 0));
    const studyTargetDays = Math.max(1, effectiveElapsed - Math.min(1, protectedRestDays));

    // 1. Attendance & stability (max 42)
    const attendanceRatio = Math.min(1, checkinDays / studyTargetDays);
    const attendancePts = Math.max(
      0,
      Math.round(attendanceRatio * 42 - missedDays * 2 - postponeDays * 1.5)
    );

    // 2. Five-dimension check-in depth (max 25)
    // On 2-day lessons, completing 2.5 tasks/day finishes all 5 dimensions cleanly.
    const depthBase =
      checkinDays === 0 ? 0 : Math.min(22, Math.round(6 + (avgTasksPerCheckin / 2.5) * 16));
    const depthBonus =
      checkinDays > 0 && (lessonsAdvanced > 0 || avgTasksPerCheckin >= 4) ? 3 : 0;
    const capPenalty = Math.min(6, overCapDays * 2);
    const depthPts = Math.max(0, Math.min(25, depthBase + depthBonus - capPenalty));

    // 3. Habit extension matrix: MOJiTest + Grammar + Duolingo (max 20)
    const mojiPts = Math.min(
      8,
      ((mojiReviewDays + mojiNewDays) / Math.max(1, studyTargetDays * 2)) * 7.5 +
        mojiComboDays * 0.5
    );
    const grammarPts = Math.min(7, (grammarBrowseDays / studyTargetDays) * 7);
    const duoPts = Math.min(5, (duolingoDays / studyTargetDays) * 5);
    const habitPts = Math.min(20, Math.round(mojiPts + grammarPts + duoPts));

    // 4. Progress & points health (max 15)
    const progressSub = Math.min(
      8,
      lessonsAdvanced * 4 + unitReviewDays * 3 + Math.min(4, checkinDays)
    );
    const netSub = pointsNet > 0 && pointsPenalized === 0 ? 5 : pointsNet > 0 ? 3 : 0;
    const mistakeSub = mistakesAdded > 0 ? 2 : 0;
    const healthPts = Math.min(15, progressSub + netSub + mistakeSub);

    qualityScore = Math.max(0, Math.min(100, attendancePts + depthPts + habitPts + healthPts));
  }

  const grade: WeeklyReportMetrics["grade"] =
    qualityScore >= 88
      ? "S"
      : qualityScore >= 74
      ? "A"
      : qualityScore >= 58
      ? "B"
      : qualityScore >= 40
      ? "C"
      : "D";

  return {
    dates,
    elapsedDays,
    checkinDays,
    protectedRestDays,
    postponeDays,
    missedDays,
    totalTasksChecked,
    avgTasksPerCheckin,
    lessonsAdvanced,
    touchedLessons: Array.from(touchedLessonsSet).sort((a, b) => a - b),
    unitReviewDays,
    overCapDays,
    mojiReviewDays,
    mojiNewDays,
    mojiComboDays,
    duolingoDays,
    grammarBrowseDays,
    mistakesAdded,
    pointsEarned,
    pointsSpent,
    pointsPenalized,
    pointsNet,
    streakAtReport,
    overallDone: overall.done,
    overallTotal: overall.total,
    examSlackDays: exam.slack,
    qualityScore,
    grade,
  };
}

/** Returns target weekKey that should auto-push right now (weekend or Mon–Wed catch-up), or null. */
export function getAutoPushTargetWeekKey(
  state: PersistedN2State,
  today = todayStr()
): string | null {
  const reports = state.weeklyReports ?? [];

  // Case A: Weekend (Saturday or Sunday) -> push current week if not yet settled/auto-pushed
  if (isWeekend(today)) {
    const wk = getWeekKey(today);
    const existing = reports.find((r) => r.weekKey === wk);
    const alreadySettled = !!existing && (existing.rewardAwarded || existing.trigger === "auto");
    if (!alreadySettled && (!state.startDate || state.startDate <= today)) {
      const m = computeWeeklyMetrics(state, wk, today);
      const hasActivity =
        m.checkinDays > 0 ||
        m.pointsEarned > 0 ||
        m.mojiReviewDays > 0 ||
        m.mojiNewDays > 0 ||
        m.duolingoDays > 0 ||
        m.grammarBrowseDays > 0;
      if (m.elapsedDays >= 2 || hasActivity) {
        return wk;
      }
    }
    return null;
  }

  // Case B: Mon–Wed catch-up if user missed opening over the weekend
  const dow = parseDate(today).getDay(); // 1=Mon, 2=Tue, 3=Wed
  if (dow >= 1 && dow <= 3) {
    const prevDate = addDays(today, -7);
    const prevWk = getWeekKey(prevDate);
    if (reports.some((r) => r.weekKey === prevWk)) {
      return null;
    }
    const prevDates = getWeekDatesForKey(prevWk, prevDate);
    if (state.startDate && prevDates[6] < state.startDate) {
      return null;
    }
    const m = computeWeeklyMetrics(state, prevWk, prevDates[6]);
    const hasActivity =
      m.checkinDays > 0 ||
      m.pointsEarned > 0 ||
      m.mojiReviewDays > 0 ||
      m.mojiNewDays > 0 ||
      m.duolingoDays > 0 ||
      m.grammarBrowseDays > 0;
    if (hasActivity) {
      return prevWk;
    }
  }

  return null;
}

/** Computes a flexible, economy-safe small weekly bonus (0..15 PTS) & human reason. */
export function computeSuggestedWeeklyReward(metrics: WeeklyReportMetrics): {
  points: number;
  min: number;
  max: number;
  reason: string;
} {
  const habitTaps =
    metrics.mojiReviewDays +
    metrics.mojiNewDays +
    metrics.duolingoDays +
    metrics.grammarBrowseDays;

  if (metrics.checkinDays === 0 && habitTaps === 0) {
    return {
      points: 0,
      min: 0,
      max: 0,
      reason: "本周彻底放空，先把奖励留到下周——只要重新打满 1 次卡就能把节奏拉回正轨",
    };
  }

  if (metrics.grade === "S") {
    const pts = Math.min(15, 12 + Math.floor((metrics.qualityScore - 88) / 4));
    return {
      points: pts,
      min: 11,
      max: 15,
      reason: `本周质量分 ${metrics.qualityScore}（S级）全线高能，稳扎稳打值得一枚高阶周奖`,
    };
  }

  if (metrics.grade === "A") {
    const pts = Math.min(11, 9 + Math.floor((metrics.qualityScore - 74) / 5));
    return {
      points: pts,
      min: 8,
      max: 12,
      reason: `本周节奏在线、打卡扎实（${metrics.checkinDays} 天主线），送你一笔续航加餐分`,
    };
  }

  if (metrics.grade === "B") {
    const pts = Math.min(8, 6 + Math.floor((metrics.qualityScore - 58) / 6));
    return {
      points: pts,
      min: 5,
      max: 9,
      reason: `有稳推也有小波动，先发一点推进鼓励分，下周把薄弱环补齐会更轻松`,
    };
  }

  if (metrics.grade === "C") {
    const pts = Math.min(5, 3 + Math.floor((metrics.qualityScore - 40) / 7));
    return {
      points: pts,
      min: 2,
      max: 6,
      reason: `这周有些颠簸但没掉队，给一笔回血小燃料，下周从最小任务把势能重新点起来`,
    };
  }

  // Grade D with at least some spark of activity
  if (metrics.checkinDays >= 1 || habitTaps >= 2) {
    return {
      points: 2,
      min: 1,
      max: 3,
      reason: "状态虽低迷，但你还是保留了火种；先发 2 分破冰鼓励，下周轻装重启",
    };
  }

  return {
    points: 0,
    min: 0,
    max: 1,
    reason: "本周投入偏少，奖励先为你封存，下周完成 3 天主线再加倍拿回来",
  };
}

/** Rich, pattern-aware, human local persona report generator (used offline & as LLM fallback). */
export function buildLocalWeeklyReport(
  state: PersistedN2State,
  weekKey: string,
  options: { trigger?: "auto" | "manual"; asOfDate?: string } = {}
): WeeklyReport {
  const trigger = options.trigger ?? "manual";
  const asOfDate = options.asOfDate ?? todayStr();
  const metrics = computeWeeklyMetrics(state, weekKey, asOfDate);
  const reward = computeSuggestedWeeklyReward(metrics);

  const prevReport = (state.weeklyReports ?? []).find((r) => r.weekKey < weekKey);
  const curLesson = getLesson(state.currentLesson);
  const studyTargetDays = Math.max(1, metrics.elapsedDays - Math.min(1, metrics.protectedRestDays));

  // 1. Dynamic Keywords (2–4 vivid Chinese tags)
  const keywords: string[] = [];
  const pushKw = (k: string) => {
    if (k && !keywords.includes(k) && keywords.length < 4) keywords.push(k);
  };

  if (metrics.checkinDays >= studyTargetDays && metrics.missedDays === 0 && metrics.checkinDays >= 3) {
    pushKw("稳如节拍器");
  } else if (metrics.missedDays === 0 && metrics.checkinDays >= 2) {
    pushKw("零漏卡");
  }
  if (metrics.avgTasksPerCheckin >= 4) {
    pushKw("五维拉满");
  } else if (metrics.checkinDays >= 3 && metrics.avgTasksPerCheckin <= 1.8) {
    pushKw("轻卡保链");
  }
  if (metrics.lessonsAdvanced >= 2) {
    pushKw("高效推进");
  } else if (metrics.overCapDays > 0) {
    pushKw("单课久留");
  }
  if (metrics.mojiComboDays >= 3) {
    pushKw("MOJi双修");
  } else if (metrics.duolingoDays >= 4) {
    pushKw("多邻国全勤");
  } else if (metrics.grammarBrowseDays >= 4) {
    pushKw("语法常刷");
  }
  if (metrics.mistakesAdded >= 3) {
    pushKw("错题排雷");
  }
  if (metrics.pointsPenalized > 0) {
    pushKw("漏卡待回血");
  } else if (metrics.postponeDays > 0) {
    pushKw("节奏拉锯");
  } else if (metrics.pointsNet >= 100) {
    pushKw("积分丰收");
  }

  if (keywords.length < 2) {
    if (metrics.grade === "S" || metrics.grade === "A") {
      pushKw("稳中带狠");
      pushKw("势头正盛");
    } else if (metrics.grade === "B") {
      pushKw("稳步蓄力");
      pushKw("可再加码");
    } else if (metrics.checkinDays > 0) {
      pushKw("火种未灭");
      pushKw("亟待提速");
    } else {
      pushKw("彻底放空");
      pushKw("下周重启");
    }
  }

  // 2. Headline
  let headline = "";
  if (metrics.grade === "S") {
    headline = `全线拉满的一周！${metrics.checkinDays} 天高质打卡，这波执行力很能打`;
  } else if (metrics.grade === "A") {
    headline = `节奏在线、稳稳向前，本周已把 N2 进度又推实了一截`;
  } else if (metrics.grade === "B") {
    headline =
      metrics.checkinDays >= 3 && metrics.avgTasksPerCheckin <= 2
        ? "出勤保住了，但任务深度还留有余力，下周可以更狠一点"
        : "有推进也有小喘息，整体在轨，补齐节奏就能冲上 A 档";
  } else if (metrics.grade === "C") {
    headline =
      metrics.pointsPenalized > 0
        ? `本周被漏卡扣掉 ${metrics.pointsPenalized} 分有点心疼，先止血再重启`
        : "这周状态有点散，但好在没彻底停下来，下周抓紧收心";
  } else {
    headline =
      metrics.checkinDays === 0 && metrics.duolingoDays + metrics.mojiReviewDays + metrics.mojiNewDays === 0
        ? "这周给大脑彻底放了假，歇够了就别躲着日语书啦"
        : "只冒了一点小火星，下周得把主线打卡真正接回来";
  }

  // 3. Progress Review
  const lessonSpanText =
    metrics.touchedLessons.length > 0
      ? `本周覆盖第 ${metrics.touchedLessons[0]}${
          metrics.touchedLessons.length > 1
            ? `–${metrics.touchedLessons[metrics.touchedLessons.length - 1]}`
            : ""
        } 课`
      : `当前停留在第 ${state.currentLesson} 课${curLesson ? `《${curLesson.title}》` : ""}`;
  const advanceText =
    metrics.lessonsAdvanced > 0
      ? `，完整拿下 ${metrics.lessonsAdvanced} 课${
          metrics.unitReviewDays > 0 ? `并完成 ${metrics.unitReviewDays} 次单元复盘` : ""
        }`
      : metrics.checkinDays > 0
      ? "，尚在打磨当前课的五维任务，还没彻底清课"
      : "，本周主线进度条暂未向前移动";
  const slackText =
    metrics.examSlackDays >= 30
      ? `目前全书完成 ${metrics.overallDone}/${metrics.overallTotal} 课，考前余量还有 ${metrics.examSlackDays} 天，安全垫很足，可以稳扎稳打抠细节。`
      : metrics.examSlackDays >= 0
      ? `目前完成 ${metrics.overallDone}/${metrics.overallTotal} 课，考前余量只剩 ${metrics.examSlackDays} 天，节奏上已经不太允许连续摸鱼了。`
      : `目前完成 ${metrics.overallDone}/${metrics.overallTotal} 课，按当前速度预计比考期滞后 ${Math.abs(
          metrics.examSlackDays
        )} 天，下周必须把节奏提起来！`;
  const prevDeltaText = prevReport
    ? metrics.qualityScore > prevReport.metrics.qualityScore + 4
      ? `对比上周，你的综合状态上涨了 ${metrics.qualityScore - prevReport.metrics.qualityScore} 分，回升非常明显。`
      : metrics.qualityScore < prevReport.metrics.qualityScore - 4
      ? `相比上周回落了 ${prevReport.metrics.qualityScore - metrics.qualityScore} 分，注意别让惯性滑坡。`
      : "和上周相比状态保持得相当平稳。"
    : "";

  const progressReview = `${lessonSpanText}${advanceText}。${slackText}${prevDeltaText}`;

  // 4. Quality Review
  const habitSummaryParts: string[] = [];
  if (metrics.mojiReviewDays + metrics.mojiNewDays > 0) {
    habitSummaryParts.push(
      `MOJi 复习 ${metrics.mojiReviewDays} 天 / 新学 ${metrics.mojiNewDays} 天${
        metrics.mojiComboDays > 0 ? `（双修 ${metrics.mojiComboDays} 次）` : ""
      }`
    );
  }
  if (metrics.duolingoDays > 0) habitSummaryParts.push(`多邻国 ${metrics.duolingoDays} 天`);
  if (metrics.grammarBrowseDays > 0) habitSummaryParts.push(`艾宾浩斯语法 ${metrics.grammarBrowseDays} 天`);
  const habitText =
    habitSummaryParts.length > 0
      ? `拓展习惯方面：${habitSummaryParts.join("、")}。`
      : "拓展习惯方面，MOJi、多邻国和每日语法这周几乎空窗，白白错过了不少稳拿分和碎片巩固机会。";

  const depthText =
    metrics.checkinDays === 0
      ? `主线打卡 0/${studyTargetDays} 天，连击目前为 ${metrics.streakAtReport} 天。`
      : `主线出勤 ${metrics.checkinDays}/${studyTargetDays} 天，平均每次勾下 ${metrics.avgTasksPerCheckin} 项五维任务${
          metrics.overCapDays > 0 ? `（其中有 ${metrics.overCapDays} 天单课超 3 天触发 0 分封顶）` : ""
        }。`;

  const pointsText =
    metrics.pointsPenalized > 0
      ? `积分本周实赚 +${metrics.pointsEarned} P，但漏卡自动扣掉了 -${metrics.pointsPenalized} P${
          metrics.pointsSpent > 0 ? `、商店兑换 -${metrics.pointsSpent} P` : ""
        }，净变动 ${metrics.pointsNet >= 0 ? `+${metrics.pointsNet}` : metrics.pointsNet} P。`
      : `本周积分实赚 +${metrics.pointsEarned} P${
          metrics.pointsSpent > 0 ? `、兑换消耗 -${metrics.pointsSpent} P` : ""
        }，净入账 ${metrics.pointsNet >= 0 ? `+${metrics.pointsNet}` : metrics.pointsNet} P，全程零自动扣分！`;

  const qualityReview = `${depthText}${habitText}${pointsText}`;

  // 5. Encouragement (warm, specific, never fake)
  let encouragement = "";
  if (metrics.grade === "S" || metrics.grade === "A") {
    const highlight =
      metrics.mojiComboDays >= 3
        ? `不仅主线稳推，连 MOJi 双修都达成了 ${metrics.mojiComboDays} 次`
        : metrics.lessonsAdvanced >= 2
        ? `一周扎实啃下 ${metrics.lessonsAdvanced} 整课，吸收密度非常高`
        : metrics.streakAtReport >= 7
        ? `连续打卡链已经稳稳站上 ${metrics.streakAtReport} 天，复利正在滚起来`
        : `全程零漏卡扣分，把自主节奏握在自己手里`;
    encouragement = `给你点个实打实的赞：${highlight}！备考 N2 最难的从来不是某一天突然爆肝，而是像你这周这样稳稳把每天该做的事落袋为安。`;
  } else if (metrics.checkinDays >= 2) {
    encouragement = `这周即便节奏有起伏，你还是坚持打下了 ${metrics.checkinDays} 天主线${
      metrics.duolingoDays > 0 ? `、多邻国也顺手拿了 ${metrics.duolingoDays} 天` : ""
    }${
      metrics.mistakesAdded > 0 ? `，还沉淀了 ${metrics.mistakesAdded} 条错题` : ""
    }。没有因为忙碌就彻底摆烂，这份“断而不弃”的韧劲非常值钱。`;
  } else if (metrics.duolingoDays + metrics.mojiReviewDays + metrics.mojiNewDays + metrics.grammarBrowseDays > 0) {
    encouragement = `虽然主线这周没怎么推，但你还是靠多邻国/词库/语法留住了语感火种，没有和日语完全失联——重启起来比从零开始容易得多。`;
  } else {
    encouragement = `人不是机器，偶尔电量见底停一周并不丢人；重要的是你现在点开了这份周报，说明心里还惦记着 N2 目标，这就已经迈出回血第一步了。`;
  }

  // 6. Honest, Constructive Nudge (actionable next-week advice)
  let nudge = "";
  if (metrics.pointsPenalized > 0) {
    nudge = `说句实在话：本周因漏卡白丢了 ${metrics.pointsPenalized} PTS 太划不来！下周如果真忙不过来，记得提前点「每周免费休息日」开护盾，或者花 10 分钟勾 1 项核心任务保链，千万别让积分白白流走。`;
  } else if (metrics.postponeDays > 0) {
    nudge = `这周用了 ${metrics.postponeDays} 次普通顺延，注意顺延虽免扣分但会打断连击阶梯！下周优先用每周 1 天免费护盾休息日规划喘息，把连击倍率重新养高。`;
  } else if (metrics.overCapDays > 0) {
    nudge = `提醒一下：本周有 ${metrics.overCapDays} 天同一课拖过 3 天触发了 +0P 封顶。别在单课上反复拉锯，下周每课控制在 2 天内五维全清，既拿满全清加成又不耗心气。`;
  } else if (metrics.checkinDays > 0 && metrics.avgTasksPerCheckin < 2.2) {
    nudge = `别只满足于勾 1–2 项“保底不断卡”哦——那只是原地热身。下周试着把每天的五维任务拉到 3 项以上，两天清掉一课，才能真正看到进度条肉眼可见地往前跳。`;
  } else if (metrics.grammarBrowseDays < 2 || metrics.mojiReviewDays + metrics.mojiNewDays < 2) {
    nudge = `主线打得不错，但别让艾宾浩斯语法和词库掉队！下周每天顺手点开 1 课语法（+4P）+ MOJi 复习（+6P）+ 多邻国（+2P），碎片时间就能把记忆焊死，积分还能多拿一截。`;
  } else if (metrics.grade === "S" || metrics.grade === "A") {
    nudge = `高歌猛进时也要防“只赶课不回头”：下周抽 10 分钟把错题本里待巩固的条目过一遍，顺便合理用好每周 1 天免费休息日给大脑留白，跑赢 N2 是场持久战。`;
  } else {
    nudge = `下周别给自己定吓人的大目标，先把“周一晚上完成第 ${state.currentLesson} 课前 2 项任务 + 多邻国 5 分钟”当作底线。连续打满 3 天，手感就会自动回来！`;
  }

  return {
    id: `wr-${weekKey}-${Date.now().toString(36)}`,
    weekKey,
    startDate: metrics.dates[0],
    endDate: metrics.dates[6],
    generatedAt: new Date().toISOString(),
    trigger,
    mode: "local",
    keywords,
    headline,
    progressReview,
    qualityReview,
    encouragement,
    nudge,
    rewardPoints: reward.points,
    rewardReason: reward.reason,
    rewardAwarded: false,
    read: trigger === "manual",
    metrics,
  };
}

function detectProvider(ai: AISettings): "openai" | "gemini" {
  if (ai.provider === "openai" || ai.provider === "gemini") return ai.provider;
  const u = (ai.baseUrl || "").toLowerCase();
  if (u.includes("generativelanguage.googleapis.com") || ai.model.toLowerCase().startsWith("gemini")) {
    return "gemini";
  }
  return "openai";
}

function stripSlash(url: string): string {
  return url.replace(/\/+$/, "");
}

function parseReportJson(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  const tryParse = (s: string) => {
    try {
      const obj = JSON.parse(s);
      if (obj && typeof obj === "object" && !Array.isArray(obj)) {
        return obj as Record<string, unknown>;
      }
    } catch {
      return null;
    }
    return null;
  };
  const direct = tryParse(trimmed);
  if (direct) return direct;
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fenced) {
    const parsed = tryParse(fenced[1].trim());
    if (parsed) return parsed;
  }
  const braceStart = trimmed.indexOf("{");
  const braceEnd = trimmed.lastIndexOf("}");
  if (braceStart >= 0 && braceEnd > braceStart) {
    return tryParse(trimmed.slice(braceStart, braceEnd + 1));
  }
  return null;
}

/**
 * Generates a weekly report using the user's BYOK LLM when configured,
 * falling back seamlessly to the smart local persona engine if offline or invalid.
 */
export async function generateWeeklyReport(
  state: PersistedN2State,
  weekKey: string,
  options: { trigger?: "auto" | "manual"; asOfDate?: string } = {}
): Promise<WeeklyReport> {
  const fallback = buildLocalWeeklyReport(state, weekKey, options);
  const ai = state.settings?.ai;
  if (!ai?.apiKey?.trim()) {
    return fallback;
  }

  const suggested = computeSuggestedWeeklyReward(fallback.metrics);
  const prevReport = (state.weeklyReports ?? []).find((r) => r.weekKey < weekKey);
  const curLesson = getLesson(state.currentLesson);

  const sysPrompt = `你是 N2-FLOW 的专属日语备考 AI 私教，正在给学员写一份【每周学习复盘周报】。
风格要求：
- 灵活、敏锐、有人情味，像一位真正懂学员状态的良师益友，直接称呼“你”，禁止官腔和套话（禁止“总体来说表现良好”“继续努力”之类空话）。
- 必须结合具体打卡天数、五维任务深度、MOJiTest、多邻国、每日语法、积分收支/扣分、课程推进与考前余量给出精准洞察。
- 既要有真诚具体的鼓励（看到闪光点与不易），也要有直白温和的敦促（不回避漏卡、轻卡保底、拖课或拓展空窗等问题，给出下周可执行动作）。
- 仅返回严格 JSON（不要加多余解释），字段如下：
{
  "keywords": ["2到4个有画面感的中文关键词(每词2-5字)"],
  "headline": "一句有人情味的本周定调(12-28字)",
  "progressReview": "评价本周课程推进与考前余量(60-115字)",
  "qualityReview": "评价打卡质量、五维任务深度、MOJi/多邻国/语法搭配与积分收支(70-125字)",
  "encouragement": "具体真诚的鼓励与本周闪光点(45-90字)",
  "nudge": "有温度但不敷衍的敦促与下周1-2条具体行动建议(55-105字)",
  "rewardPoints": ${suggested.points},
  "rewardReason": "一句有人情味的发奖/鼓励理由(15-36字)"
}
其中 rewardPoints 必须在 ${suggested.min} 到 ${suggested.max} 之间的整数范围内，根据当周表现灵活给出小额积分奖励。`;

  const payload = {
    weekKey,
    dateRange: `${fallback.startDate} ~ ${fallback.endDate}`,
    currentLesson: curLesson
      ? `第${curLesson.id}课《${curLesson.title}》(${curLesson.book})`
      : `第${state.currentLesson}课`,
    examLabel: state.settings.examLabel,
    metrics: fallback.metrics,
    previousWeek: prevReport
      ? {
          weekKey: prevReport.weekKey,
          grade: prevReport.metrics.grade,
          qualityScore: prevReport.metrics.qualityScore,
          checkinDays: prevReport.metrics.checkinDays,
          pointsNet: prevReport.metrics.pointsNet,
        }
      : null,
    allowedRewardRange: { min: suggested.min, max: suggested.max, suggested: suggested.points },
  };

  const provider = detectProvider(ai);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 22000);

  try {
    let rawText = "";
    if (provider === "gemini") {
      const base = stripSlash(ai.baseUrl || "https://generativelanguage.googleapis.com");
      const endpoint = base.includes(":generateContent")
        ? base
        : `${base}/v1beta/models/${encodeURIComponent(
            ai.model || "gemini-2.0-flash"
          )}:generateContent?key=${encodeURIComponent(ai.apiKey.trim())}`;
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: sysPrompt }] },
          contents: [{ role: "user", parts: [{ text: JSON.stringify(payload) }] }],
          generationConfig: { temperature: Math.min(0.85, ai.temperature ?? 0.75) },
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      rawText =
        data?.candidates?.[0]?.content?.parts
          ?.map((p: { text?: string }) => p.text ?? "")
          .join("") ?? "";
    } else {
      const base = stripSlash(ai.baseUrl || "https://api.openai.com/v1");
      const endpoint = base.includes("/chat/completions") ? base : `${base}/chat/completions`;
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${ai.apiKey.trim()}`,
        },
        signal: controller.signal,
        body: JSON.stringify({
          model: ai.model || "gpt-4o-mini",
          temperature: Math.min(0.85, ai.temperature ?? 0.75),
          messages: [
            { role: "system", content: sysPrompt },
            { role: "user", content: JSON.stringify(payload) },
          ],
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      rawText = data?.choices?.[0]?.message?.content ?? "";
    }

    const parsed = parseReportJson(rawText);
    if (!parsed) return fallback;

    const cleanKeywords = Array.isArray(parsed.keywords)
      ? parsed.keywords
          .map((k) => String(k ?? "").replace(/^#+/, "").trim())
          .filter((k) => k.length >= 2 && k.length <= 8)
          .slice(0, 4)
      : [];

    const pickStr = (val: unknown, fb: string) =>
      typeof val === "string" && val.trim().length >= 8 ? val.trim() : fb;

    const rawReward =
      typeof parsed.rewardPoints === "number" && Number.isFinite(parsed.rewardPoints)
        ? Math.round(parsed.rewardPoints)
        : suggested.points;
    const clampedReward = Math.max(suggested.min, Math.min(suggested.max, rawReward));

    return {
      ...fallback,
      mode: "ai",
      keywords: cleanKeywords.length >= 2 ? cleanKeywords : fallback.keywords,
      headline: pickStr(parsed.headline, fallback.headline),
      progressReview: pickStr(parsed.progressReview, fallback.progressReview),
      qualityReview: pickStr(parsed.qualityReview, fallback.qualityReview),
      encouragement: pickStr(parsed.encouragement, fallback.encouragement),
      nudge: pickStr(parsed.nudge, fallback.nudge),
      rewardPoints: clampedReward,
      rewardReason: pickStr(parsed.rewardReason, fallback.rewardReason),
    };
  } catch {
    return fallback;
  } finally {
    clearTimeout(timer);
  }
}

/** Formats a WeeklyReport as concise Markdown for in-chat display inside CoachPage. */
export function formatWeeklyReportMarkdown(report: WeeklyReport): string {
  const m = report.metrics;
  const kwStr = report.keywords.map((k) => `\`#${k}\``).join(" ");
  const rewardLine = report.rewardAwarded
    ? report.rewardPoints > 0
      ? `**本周奖励**：已发放 **+${report.rewardPoints} PTS**（${report.rewardReason}）`
      : `**本周奖励**：0 PTS（${report.rewardReason}）`
    : `**预计周末奖励**：**+${report.rewardPoints} PTS**（周六/日自动结算发放 · ${report.rewardReason}）`;

  return [
    `### 本周 AI 学习周报（${report.weekKey} · ${formatShortDate(report.startDate)}–${formatShortDate(report.endDate)}）`,
    "",
    `**${report.headline}**`,
    "",
    `- **本周关键词**：${kwStr}`,
    `- **综合评级**：**${m.grade} 级（${m.qualityScore}/100）** · 主线 ${m.checkinDays} 天（均 ${m.avgTasksPerCheckin} 项）· 净积分 ${m.pointsNet >= 0 ? `+${m.pointsNet}` : m.pointsNet} P`,
    `- **拓展矩阵**：MOJi 复习 ${m.mojiReviewDays} / 新学 ${m.mojiNewDays} · 多邻国 ${m.duolingoDays} 天 · 语法 ${m.grammarBrowseDays} 天`,
    `- ${rewardLine}`,
    "",
    `**进度评价**：${report.progressReview}`,
    "",
    `**打卡质量**：${report.qualityReview}`,
    "",
    `> **鼓励**：${report.encouragement}`,
    "",
    `> **敦促**：${report.nudge}`,
  ].join("\n");
}
