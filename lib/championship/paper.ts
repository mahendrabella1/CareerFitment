/**
 * Weekly Championship - the paper. Server-only: it loads the Aptitude Lab's
 * question generators and written bank (lib/aptitude/topics.ts).
 *
 * Fair by construction:
 *   - the blueprint - which topic, at which level, in which order - is the
 *     same for everyone in a group that week (seeded by week + group), and it
 *     gets harder as the paper goes on;
 *   - each student's questions are their own (seeded by week + group + uid):
 *     generated topics get different numbers, written-bank topics (English,
 *     blood relations, syllogisms) draw different items at the same level -
 *     so passing answers around doesn't help;
 *   - the answers and worked solutions never leave the server before the
 *     week closes (publicPaper()).
 */
import { rngFrom, shuffle, type Level, type Question } from "@/lib/aptitude/core";
import { topicById, topicSet } from "@/lib/aptitude/topics";
import { themeTopics, type GroupId, type ThemeId } from "./rules";

export interface Slot { topic: string; level: Level }

/** What the student's browser gets: the question without its answer or solution. */
export type PublicQuestion = Omit<Question, "answer" | "solution">;

/** The same for everyone in the group that week: topics in a shuffled rotation, levels rising from easy to hard. */
export function blueprint(champId: string, themeId: ThemeId, g: GroupId, count: number): Slot[] {
  const pool = themeTopics(themeId, g);
  if (!pool.length) return [];
  const order = shuffle(rngFrom(`champ:${champId}:${g}:plan`), pool);
  const slots = Array.from({ length: count }, (_, i) => {
    const t = order[i % order.length];
    const p = count > 1 ? i / (count - 1) : 0;
    return { topic: t.id, level: Math.min(t.max, t.min + Math.floor(p * (t.max - t.min + 1))) as Level };
  });
  // Easier first; within a level, keep the rotation order (sort is stable).
  return slots.sort((a, b) => a.level - b.level);
}

const keyOf = (q: Question) => `${q.passage ?? ""}|${q.stem}|${[...q.options].sort().join("|")}|${q.table ? JSON.stringify(q.table.rows) : ""}`;

/**
 * One student's paper: a question per blueprint slot, no repeats. A slot
 * whose written bank has run out at that level falls back to another of the
 * theme's topics at the same level (the tests check every theme fills every
 * group's paper).
 */
export function buildPaper(champId: string, themeId: ThemeId, g: GroupId, count: number, uid: string): Question[] {
  const pool = themeTopics(themeId, g);
  const used = new Set<string>();
  const out: Question[] = [];
  blueprint(champId, themeId, g, count).forEach((slot, i) => {
    const tries = [slot.topic, ...pool.map((t) => t.id).filter((id) => id !== slot.topic && topicById(id)?.gen)];
    for (const topic of tries) {
      const range = pool.find((t) => t.id === topic)!;
      const level = Math.max(range.min, Math.min(range.max, slot.level)) as Level;
      for (let k = 0; k < (topic === slot.topic ? 25 : 5); k++) {
        const q = topicSet(topic, level, `champ:${champId}:${g}:${uid}:${i}:${topic}:${k}`, 1, range)[0];
        if (!q?.stem || used.has(keyOf(q))) continue;
        used.add(keyOf(q));
        out.push({ ...q, id: `c${i}` });
        return;
      }
    }
  });
  return out;
}

/**
 * A question as saved on the entry in Firestore, which refuses two things the
 * Aptitude Lab's questions have: fields set to `undefined` (`passage` on most
 * questions) and an array inside an array (a data table's rows). So: only the
 * fields that have a value, and each table row wrapped as `{ c: [...] }`.
 */
export interface StoredQuestion extends Omit<Question, "table"> { table?: { caption: string; head: string[]; rows: { c: (string | number)[] }[] } }

export function toStored(qs: Question[]): StoredQuestion[] {
  return qs.map((q) => {
    const s: StoredQuestion = { id: q.id, topic: q.topic, section: q.section, level: q.level, stem: q.stem, options: [...q.options], answer: q.answer, solution: [...(q.solution ?? [])] };
    if (q.passage) s.passage = q.passage;
    if (q.table) s.table = { caption: q.table.caption ?? "", head: [...(q.table.head ?? [])], rows: q.table.rows.map((r) => ({ c: [...r] })) };
    return s;
  });
}

/** Back from the saved form (also reads a row saved as a plain array). */
export function fromStored(qs: unknown): Question[] {
  if (!Array.isArray(qs)) return [];
  return (qs as StoredQuestion[]).map((s) => {
    const { table, ...rest } = s;
    const q: Question = { ...rest };
    if (table) q.table = { caption: table.caption, head: table.head, rows: (table.rows as unknown[]).map((r) => (Array.isArray(r) ? r : (r as { c: (string | number)[] }).c ?? [])) };
    return q;
  });
}

/** The paper without answers or worked solutions. */
export function publicPaper(qs: Question[]): PublicQuestion[] {
  return qs.map((q) => {
    const p: PublicQuestion = { id: q.id, topic: q.topic, section: q.section, level: q.level, stem: q.stem, options: q.options };
    if (q.table) p.table = q.table;
    if (q.passage) p.passage = q.passage;
    return p;
  });
}

/** The student's picks, cleaned (anything that isn't an option index becomes "skipped"), and the score. */
export function grade(qs: Pick<Question, "answer" | "options">[], answers: unknown): { picks: (number | null)[]; correct: number; answered: number } {
  const raw = Array.isArray(answers) ? answers : [];
  const picks = qs.map((q, i) => {
    const a = raw[i];
    return Number.isInteger(a) && (a as number) >= 0 && (a as number) < q.options.length ? (a as number) : null;
  });
  return { picks, correct: picks.filter((p, i) => p !== null && p === qs[i].answer).length, answered: picks.filter((p) => p !== null).length };
}

/** Seconds spent on each question as the browser reported them - only a guide for the admin, so just kept sane. */
export function cleanSecs(secs: unknown, n: number): number[] {
  const raw = Array.isArray(secs) ? secs : [];
  return Array.from({ length: n }, (_, i) => {
    const s = Number(raw[i]);
    return Number.isFinite(s) && s > 0 ? Math.min(3600, Math.round(s)) : 0;
  });
}
