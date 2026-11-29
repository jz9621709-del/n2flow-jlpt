import lessonsMetaRaw from "../data/lessonsMeta.json";
import vocabByLessonRaw from "../data/vocabByLesson.json";
import type { BookName, JLPTLevel, Lesson, UnitInfo, VocabItem } from "../types";

type RawMeta = {
  id: number;
  book: BookName;
  bookLesson: number;
  level: JLPTLevel;
  title: string;
  grammar: string[];
  milestone: boolean;
  unit: number;
  fallbackVocab?: VocabItem[];
};

type RawVocabTuple = [string, string, string, string];
const vocabMap = vocabByLessonRaw as unknown as Record<string, RawVocabTuple[]>;

export function defaultDaysForWordCount(wordCount: number): 1 | 2 | 3 {
  if (wordCount <= 25) return 1;
  if (wordCount <= 60) return 2;
  return 3;
}

export const LESSONS: Lesson[] = (lessonsMetaRaw as RawMeta[]).map((meta) => {
  const rawList = vocabMap[String(meta.id)] ?? [];
  const vocab: VocabItem[] = rawList.length
    ? rawList.map(([kana, kanji, cn, pos]) => ({
        kana,
        kanji: kanji && kanji !== kana ? kanji : "",
        cn,
        pos: pos || undefined,
      }))
    : meta.fallbackVocab ?? [];
  return {
    id: meta.id,
    book: meta.book,
    bookLesson: meta.bookLesson,
    level: meta.level,
    title: meta.title,
    grammar: meta.grammar,
    vocab,
    wordCount: vocab.length,
    milestone: meta.milestone,
    unit: meta.unit,
  };
});

export const TOTAL_LESSONS = LESSONS.length;

export const VOCAB_STATS = (() => {
  const counts = LESSONS.map((l) => l.wordCount);
  return {
    total: counts.reduce((a, b) => a + b, 0),
    min: Math.min(...counts),
    max: Math.max(...counts),
    lessons: LESSONS.length,
  };
})();

export const BOOKS: Array<{
  book: BookName;
  level: JLPTLevel;
  from: number;
  to: number;
  label: string;
}> = [
  { book: "初级上", level: "N5", from: 1, to: 24, label: "N5 · 基础变形期" },
  { book: "初级下", level: "N4", from: 25, to: 48, label: "N4 · 语法扩张期" },
  { book: "中级上", level: "N3", from: 49, to: 64, label: "N3 · 表达升级期" },
  { book: "中级下", level: "N2", from: 65, to: 80, label: "N2 · 冲刺实战期" },
];

const UNIT_NAMES_BOOK1 = [
  "小李赴日",
  "小李的公司生活①",
  "小李在箱根",
  "小李的公司生活②",
  "小李在日本迎新春",
  "再见！日本",
];
const UNIT_NAMES_BOOK2 = [
  "森赴北京",
  "余暇",
  "小野赴北京",
  "游览北京",
  "在北京的工作情况",
  "新的拓展",
];

export const UNITS: UnitInfo[] = Array.from({ length: 20 }, (_, i) => {
  const index = i + 1;
  const start = i * 4 + 1;
  const end = i * 4 + 4;
  let book: BookName;
  let name: string;
  if (index <= 6) {
    book = "初级上";
    name = UNIT_NAMES_BOOK1[i];
  } else if (index <= 12) {
    book = "初级下";
    name = UNIT_NAMES_BOOK2[i - 6];
  } else if (index <= 16) {
    book = "中级上";
    name = `第 ${index - 12} 单元`;
  } else {
    book = "中级下";
    name = `第 ${index - 16} 单元`;
  }
  return {
    index,
    book,
    name,
    lessons: [start, end],
    column: end <= 8 ? "phonetics" : "culture",
  };
});

export function getLesson(id: number): Lesson | undefined {
  return LESSONS.find((l) => l.id === id);
}

export function formatLessonShort(id: number): string {
  const l = getLesson(id);
  return l ? `${l.book} 第${l.bookLesson}课` : `第${id}课`;
}

export function formatLessonFull(id: number): string {
  const l = getLesson(id);
  return l ? `${l.book} 第${l.bookLesson}课《${l.title}》` : `第${id}课`;
}

export function getUnitForLesson(lessonId: number): UnitInfo {
  const idx = Math.max(0, Math.min(UNITS.length - 1, Math.ceil(lessonId / 4) - 1));
  return UNITS[idx];
}

export function isUnitEndLesson(lessonId: number): boolean {
  return lessonId > 0 && lessonId % 4 === 0 && lessonId <= TOTAL_LESSONS;
}

export function formatUnitLabel(lessonId: number): string {
  const u = getUnitForLesson(lessonId);
  return `${u.book} 第${u.index}单元「${u.name}」`;
}

export function getUnitLessons(lessonId: number): number[] {
  const u = getUnitForLesson(lessonId);
  const [start, end] = u.lessons;
  return Array.from({ length: end - start + 1 }, (_, i) => start + i).filter(
    (id) => id >= 1 && id <= TOTAL_LESSONS
  );
}
