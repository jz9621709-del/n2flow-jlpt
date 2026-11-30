import type { PersistedN2State } from "../types";
import { getLesson } from "./curriculum";
import { formatDateWithTime, parseDate, todayStr } from "./dates";
import { generateSchedule, getTasksForPhase } from "./scheduler";

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function formatIcsDate(d: Date): string {
  return `${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}T${pad2(
    d.getUTCHours()
  )}${pad2(d.getUTCMinutes())}${pad2(d.getUTCSeconds())}Z`;
}

function escapeIcs(s: string): string {
  return s
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

function downloadBlob(filename: string, content: string, mime = "application/json") {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/** Export backup JSON (100% compatible with v1 envelope format + v2 fields) */
export function exportBackupJson(state: PersistedN2State) {
  const payload = {
    _app: "N2-Flow",
    _version: 2,
    _exportedAt: new Date().toISOString(),
    data: state,
  };
  downloadBlob(`n2flow-backup-${todayStr()}.json`, JSON.stringify(payload, null, 2));
}

export function readBackupJsonFile(file: File): Promise<Partial<PersistedN2State>> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result ?? "{}"));
        const data = parsed?.data && typeof parsed.data === "object" ? parsed.data : parsed;
        if (!data || typeof data !== "object") {
          reject(new Error("备份文件格式无效"));
          return;
        }
        resolve(data as Partial<PersistedN2State>);
      } catch {
        reject(new Error("JSON 解析失败，请确认是 N2-Flow 备份文件"));
      }
    };
    reader.onerror = () => reject(new Error("读取文件失败"));
    reader.readAsText(file, "utf-8");
  });
}

/**
 * Compact Sync Code encoder/decoder for seamless Phone <-> PC transfer
 * Strips chats & API key by default so it's lightweight and safe to share with yourself.
 */
export function encodeSyncCode(state: PersistedN2State): string {
  const compact = {
    v: 2,
    cl: state.currentLesson,
    dp: state.dayPhase,
    pc: state.paceDaysPerLesson,
    ld: state.lessonDays,
    lw: state.lessonWordCounts,
    ur: state.unitReviewEnabled,
    cu: state.completedUnitReviews,
    ls: state.lessons,
    rc: state.reviewCards,
    rd: state.restDates,
    wr: state.weeklyRestByWeek,
    rr: state.redeemedRestDates,
    fm: state.forceMajeureDates,
    pn: state.penalizedDates,
    lsd: state.lastPenaltySettledDate,
    pt: state.points,
    pl: state.pointsLedger.slice(0, 30),
    ck: state.checkins,
    mk: state.mistakes,
    ct: state.customTasks,
    ex: [state.settings.examDate, state.settings.examLabel],
  };
  const json = JSON.stringify(compact);
  const bytes = new TextEncoder().encode(json);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return "N2F2:" + btoa(binary);
}

export function decodeSyncCode(code: string): Partial<PersistedN2State> {
  const trimmed = code.trim();
  // Support pasting a full sync URL containing #sync=...
  const hashIdx = trimmed.indexOf("#sync=");
  const raw = hashIdx >= 0 ? decodeURIComponent(trimmed.slice(hashIdx + 6)) : trimmed;
  if (!raw.startsWith("N2F2:")) {
    // Also support raw JSON paste!
    if (raw.startsWith("{")) {
      const parsed = JSON.parse(raw);
      return parsed?.data ?? parsed;
    }
    throw new Error("同步码格式无效（应以 N2F2: 开头或为合法 JSON）");
  }
  const b64 = raw.slice(5);
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const c = JSON.parse(new TextDecoder().decode(bytes));
  const out: Partial<PersistedN2State> = {
    currentLesson: c.cl,
    dayPhase: c.dp,
    paceDaysPerLesson: c.pc,
    lessonDays: c.ld ?? {},
    lessonWordCounts: c.lw ?? {},
    unitReviewEnabled: c.ur ?? true,
    completedUnitReviews: c.cu ?? [],
    lessons: c.ls ?? {},
    reviewCards: c.rc ?? [],
    restDates: c.rd ?? [],
    weeklyRestByWeek: c.wr ?? {},
    redeemedRestDates: c.rr ?? [],
    forceMajeureDates: c.fm ?? [],
    penalizedDates: c.pn ?? {},
    lastPenaltySettledDate: c.lsd,
    points: typeof c.pt === "number" ? c.pt : 0,
    pointsLedger: c.pl ?? [],
    checkins: c.ck ?? {},
    mistakes: c.mk ?? [],
    customTasks: c.ct ?? {},
  };
  if (Array.isArray(c.ex) && c.ex.length === 2) {
    out.settings = {
      examDate: c.ex[0],
      examLabel: c.ex[1],
      reminderTime: "08:00",
      notificationsEnabled: false,
      paceDaysPerLesson: c.pc ?? 2,
      ai: {
        provider: "auto",
        baseUrl: "https://api.openai.com/v1",
        apiKey: "",
        model: "gpt-4o-mini",
        temperature: 0.7,
      },
    };
  }
  return out;
}

export function exportScheduleIcs(state: PersistedN2State, days = 14) {
  const reminderTime = state.settings.reminderTime || "08:00";
  const plan = generateSchedule(state, todayStr(), days);
  const stamp = formatIcsDate(new Date());

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//N2-Flow//JLPT N2 Planner v2//CN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:N2-Flow 备考计划",
    "X-WR-TIMEZONE:Asia/Shanghai",
  ];

  plan.forEach((day, idx) => {
    const start = formatDateWithTime(day.date, reminderTime);
    const end = new Date(start.getTime() + 90 * 60_000);
    const lesson = getLesson(day.lessonId);

    let summary = "";
    let desc = "";

    if (day.type === "rest") {
      summary = `N2-Flow · ${day.phaseLabel}`;
      desc =
        day.restKind === "postpone"
          ? "主线顺延日（会中断连续打卡，免自动扣分）。"
          : "自主休息日 / 护盾休息日，连续打卡受保护。";
    } else if (day.type === "unit-review") {
      summary = `N2-Flow · ${day.unitLabel ?? "单元复盘日"}｜第${day.unitLessons?.join("/")}课`;
      desc = getTasksForPhase("Review Day", day.lessonId, { unitLessons: day.unitLessons })
        .map((t) => `· [${t.dimLabel}] ${t.title}：${t.detail}`)
        .join("\n");
    } else if (day.type === "custom") {
      summary = `N2-Flow · 专项强化｜${day.customTask?.title ?? ""}`;
      desc = day.customTask?.note ?? "专项强化日";
    } else if (day.type === "finished") {
      summary = "N2-Flow · 全书通关模考期";
      desc = "进入 JLPT N2 真题模考与错题回炉阶段";
    } else {
      summary = `N2-Flow · ${day.phaseLabel}｜第${day.lessonId}课 ${lesson?.title ?? ""}`;
      desc = getTasksForPhase(day.phase, day.lessonId)
        .map((t) => `· [${t.dimLabel}] ${t.title}：${t.detail}`)
        .join("\n");
    }

    if (day.reviewLessons.length) {
      desc += `\n\n艾宾浩斯复习：${day.reviewLessons
        .map((r) => `第${r.lessonId}课(${r.stageLabel})`)
        .join("、")}`;
    }

    lines.push(
      "BEGIN:VEVENT",
      `UID:n2flow-${day.date}-${day.type}-${idx}@n2flow.local`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${formatIcsDate(start)}`,
      `DTEND:${formatIcsDate(end)}`,
      `SUMMARY:${escapeIcs(summary)}`,
      `DESCRIPTION:${escapeIcs(desc)}`,
      "CATEGORIES:JLPT N2",
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      `DESCRIPTION:${escapeIcs(summary)}`,
      "TRIGGER:-PT15M",
      "END:VALARM",
      "END:VEVENT"
    );
  });

  lines.push("END:VCALENDAR");
  downloadBlob(`n2flow-plan-${todayStr()}.ics`, lines.join("\r\n"), "text/calendar");
}

export function exportDailyReminderIcs(reminderTime: string, untilDate: string) {
  const start = formatDateWithTime(todayStr(), reminderTime || "08:00");
  const end = new Date(start.getTime() + 15 * 60_000);
  const until = parseDate(untilDate);
  until.setHours(23, 59, 59, 0);
  const stamp = formatIcsDate(new Date());

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//N2-Flow//Daily Reminder//CN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:N2-Flow 每日提醒",
    "BEGIN:VEVENT",
    `UID:n2flow-daily-${todayStr()}@n2flow.local`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${formatIcsDate(start)}`,
    `DTEND:${formatIcsDate(end)}`,
    `RRULE:FREQ=DAILY;UNTIL=${formatIcsDate(until)}`,
    "SUMMARY:N2-Flow · 今日日语打卡",
    "DESCRIPTION:打开 N2-Flow 完成今日五维任务与艾宾浩斯复习，累积连续打卡积分。",
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    "DESCRIPTION:该学日语了 · N2-Flow",
    "TRIGGER:-PT1M",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  downloadBlob("n2flow-daily-reminder.ics", lines.join("\r\n"), "text/calendar");
}
