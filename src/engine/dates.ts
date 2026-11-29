const WEEKDAYS_CN = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"] as const;
const WEEKDAYS_SHORT = ["日", "一", "二", "三", "四", "五", "六"] as const;

export function formatDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function parseDate(str: string): Date {
  const [y, m, d] = str.split("-").map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1, 12, 0, 0, 0);
}

export function todayStr(): string {
  return formatDate(new Date());
}

export function addDays(dateStr: string, delta: number): string {
  const d = parseDate(dateStr);
  d.setDate(d.getDate() + delta);
  return formatDate(d);
}

export function diffDays(fromStr: string, toStr: string): number {
  const ms = parseDate(toStr).getTime() - parseDate(fromStr).getTime();
  return Math.round(ms / 86_400_000);
}

export function weekdayCn(dateStr: string): string {
  return WEEKDAYS_CN[parseDate(dateStr).getDay()];
}

export function weekdayShort(dateStr: string): string {
  return WEEKDAYS_SHORT[parseDate(dateStr).getDay()];
}

export function isWeekend(dateStr: string): boolean {
  const day = parseDate(dateStr).getDay();
  return day === 0 || day === 6;
}

export function formatShortDate(dateStr: string): string {
  const d = parseDate(dateStr);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

export function formatDateWithTime(dateStr: string, timeStr: string): Date {
  const d = parseDate(dateStr);
  const [hh, mm] = timeStr.split(":").map(Number);
  d.setHours(hh || 0, mm || 0, 0, 0);
  return d;
}

/** First Sunday of a given year & month (JLPT exam dates are always 1st Sunday of Jul/Dec) */
export function firstSundayOf(year: number, month: number): string {
  const d = new Date(year, month - 1, 1, 12, 0, 0, 0);
  while (d.getDay() !== 0) {
    d.setDate(d.getDate() + 1);
  }
  return formatDate(d);
}

/** Returns Monday date string for the week containing dateStr (Mon-Sun week) */
export function getWeekMonday(dateStr: string): string {
  const d = parseDate(dateStr);
  const day = d.getDay(); // 0=Sun, 1=Mon...6=Sat
  const offsetToMon = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + offsetToMon);
  return formatDate(d);
}

/** ISO-like Monday-start week key, e.g. "2026-W48", uniquely identifying Mon..Sun */
export function getWeekKey(dateStr: string): string {
  const monday = parseDate(getWeekMonday(dateStr));
  // Use Thursday of that week for ISO year/week calculation
  const thu = new Date(monday);
  thu.setDate(monday.getDate() + 3);
  const isoYear = thu.getFullYear();
  const jan4 = new Date(isoYear, 0, 4, 12, 0, 0, 0);
  const jan4Day = jan4.getDay() || 7;
  const week1Mon = new Date(jan4);
  week1Mon.setDate(jan4.getDate() - (jan4Day - 1));
  const diff = Math.round((monday.getTime() - week1Mon.getTime()) / 86_400_000);
  const weekNum = Math.floor(diff / 7) + 1;
  return `${isoYear}-W${String(weekNum).padStart(2, "0")}`;
}

/** Returns the 7 dates [Mon, Tue, Wed, Thu, Fri, Sat, Sun] of the week containing dateStr */
export function getWeekDates(dateStr: string): string[] {
  const mon = getWeekMonday(dateStr);
  return Array.from({ length: 7 }, (_, i) => addDays(mon, i));
}
