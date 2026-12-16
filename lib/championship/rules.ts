/**
 * Weekly Championship - the light, pure part shared by the student page, the
 * dashboard strip, the admin screen and the server: the four groups, the
 * weekly themes, the contest window in IST, phases, ranking, the leaderboard
 * rows, names as shown on the board, and the fairness flags.
 *
 * No questions here: the paper is built on the server (lib/championship/paper.ts)
 * from the Aptitude Lab's generators, so this file stays small enough for the
 * dashboard bundle.
 */
import { trackIdFor } from "../commLab/scoring";
import { aptTrackById, topicInfo, type TrackTopic } from "../aptitude/tracks";

// ------------------------------------------------------------------ groups

export type GroupId = "t1" | "t2" | "t3" | "t4";

/** Students compete only within their own class group - a Class 6 student never against a graduate. */
export const GROUPS: { id: GroupId; label: string; classes: string; apt: "a1" | "a2" | "a3" | "a4" }[] = [
  { id: "t1", label: "Junior", classes: "Class 6–8", apt: "a1" },
  { id: "t2", label: "Middle", classes: "Class 9–10", apt: "a2" },
  { id: "t3", label: "Senior", classes: "Class 11–12", apt: "a3" },
  { id: "t4", label: "College", classes: "Undergraduates", apt: "a4" },
];
export const GROUP_IDS = GROUPS.map((g) => g.id);
export const groupById = (id?: string | null) => GROUPS.find((g) => g.id === id);
export const isGroup = (x: unknown): x is GroupId => typeof x === "string" && (GROUP_IDS as string[]).includes(x);

/** Who can enter: students (Class 6 to undergraduate). Working professionals and unfinished sign-ups can't. */
export const STUDENT_CATEGORIES = ["class_6", "class_7", "class_8", "class_9_10", "class_11", "class_12", "class_11_12", "graduate"];
export function groupFor(category?: string | null): GroupId | null {
  if (!category || !STUDENT_CATEGORIES.includes(category)) return null;
  return trackIdFor(category);
}
/** Class 6-12 are (almost always) under 18, so they confirm a parent's or guardian's OK before entering. */
export const needsGuardian = (g: GroupId) => g !== "t4";

// ------------------------------------------------------------------ themes

export type ThemeId = "maths-sprint" | "logic-lock" | "word-power" | "money-maths" | "puzzle-rush" | "data-detective" | "all-rounder" | "speed-round";

export interface Theme {
  id: ThemeId;
  title: string;
  /** One line for cards. */
  tagline: string;
  /** What the paper covers, for the start screen. */
  about: string;
  /**
   * Aptitude Lab topic ids the paper draws on, kept to the ones in each
   * group's own Aptitude Lab track (so a Class 7 paper never has compound
   * interest) - every theme has enough topics for every group (tested).
   */
  topics: string[];
  /** Default length and time; the admin can change both per week. */
  count: number;
  minutes: number;
}

export const THEMES: Theme[] = [
  {
    id: "maths-sprint", title: "Maths Sprint", tagline: "Quick, clean calculation under the clock.",
    about: "Simplification, numbers, fractions, percentages, ratios, averages and the word problems of your class - getting harder as you go.",
    topics: ["q-arith", "q-numbers", "q-fractions", "q-percent", "q-ratio", "q-average", "q-profit", "q-interest", "q-speed", "q-timework", "q-ages", "q-mensuration"],
    count: 20, minutes: 20,
  },
  {
    id: "logic-lock", title: "Logic Lock", tagline: "Patterns, codes and clean thinking.",
    about: "Number and letter series, coding, directions, ranking, clocks, calendars, analogies, blood relations and (for older groups) syllogisms.",
    topics: ["r-series", "r-letters", "r-coding", "r-direction", "r-ranking", "r-clock", "r-calendar", "r-odd", "r-blood", "r-syllogism"],
    count: 20, minutes: 18,
  },
  {
    id: "word-power", title: "Word Power", tagline: "Words, grammar and reading - fast.",
    about: "Synonyms, antonyms, grammar and error spotting, idioms, one-word substitutes, sentence completion and, for older groups, reading comprehension.",
    topics: ["v-synonyms", "v-antonyms", "v-grammar", "v-idioms", "v-onesub", "v-sentence", "v-rc"],
    count: 20, minutes: 12,
  },
  {
    id: "money-maths", title: "Money Maths", tagline: "Percentages, prices and interest - the maths of real life.",
    about: "Percentages, profit and discount, simple and compound interest, ratios, averages and reading a data table - the maths behind every bill, sale and loan.",
    topics: ["q-percent", "q-profit", "q-interest", "q-ratio", "q-average", "di-table", "q-arith", "q-fractions"],
    count: 15, minutes: 18,
  },
  {
    id: "puzzle-rush", title: "Puzzle Rush", tagline: "Directions, rankings, clocks and calendars.",
    about: "Walk the directions, line up the rankings, read the clocks and calendars, crack the codes and untangle the family trees.",
    topics: ["r-direction", "r-ranking", "r-clock", "r-calendar", "r-blood", "r-coding", "r-series", "r-letters"],
    count: 20, minutes: 18,
  },
  {
    id: "data-detective", title: "Data Detective", tagline: "Find the answer hiding in the numbers.",
    about: "Read tables, compare percentages and averages, spot the series and work with ratios - careful reading wins this one.",
    topics: ["di-table", "q-percent", "q-average", "q-ratio", "r-series", "q-numbers", "q-fractions"],
    count: 15, minutes: 18,
  },
  {
    id: "all-rounder", title: "All-Rounder", tagline: "Maths, reasoning and English in one paper.",
    about: "A bit of everything from your class's Aptitude Lab track - the most complete test of the season.",
    topics: ["q-arith", "q-percent", "q-ratio", "q-average", "q-profit", "q-speed", "q-mensuration", "di-table", "r-series", "r-coding", "r-direction", "r-ranking", "r-odd", "r-blood", "r-syllogism", "v-synonyms", "v-antonyms", "v-grammar", "v-idioms", "v-sentence"],
    count: 24, minutes: 22,
  },
  {
    id: "speed-round", title: "Speed Round", tagline: "Thirty quick ones - accuracy at speed.",
    about: "Short questions from maths, series, ranking, analogies and vocabulary - thirty of them, twelve minutes.",
    topics: ["q-arith", "q-percent", "r-series", "r-letters", "r-ranking", "r-odd", "v-synonyms", "v-antonyms"],
    count: 30, minutes: 12,
  },
];
export const themeById = (id?: string | null) => THEMES.find((t) => t.id === id);
export const isTheme = (x: unknown): x is ThemeId => typeof x === "string" && THEMES.some((t) => t.id === x);

/** The theme's topics that are in the group's own Aptitude Lab track, with the track's level range for each. */
export function themeTopics(themeId: string, g: GroupId): TrackTopic[] {
  const theme = themeById(themeId);
  const track = aptTrackById(groupById(g)?.apt);
  if (!theme || !track) return [];
  return theme.topics.map((id) => track.topics.find((t) => t.id === id)).filter((t): t is TrackTopic => !!t);
}

/** "Practise for it" links: the theme's topics for the group, with their Aptitude Lab titles. */
export const practiceTopics = (themeId: string, g: GroupId) =>
  themeTopics(themeId, g).map((t) => ({ id: t.id, title: topicInfo(t.id)?.title ?? t.id, href: `/account/aptitude/topic/${t.id}` }));

/**
 * The theme for the next week, given the themes of recent weeks (newest
 * first): the first in THEMES order not used in the last seven weeks - so all
 * eight come round before any repeats. (Seven recent weeks can't cover eight
 * themes, so there is always one.)
 */
export function nextTheme(recent: string[]): ThemeId {
  return THEMES.find((t) => !recent.slice(0, THEMES.length - 1).includes(t.id))!.id;
}

// ------------------------------------------------------------------ the week, in IST

export const IST_MS = 330 * 60_000;
const DAY = 86_400_000;

/** Monday 00:00 IST of the week containing `ms`. */
export function weekStartIst(ms: number): number {
  const d = new Date(ms + IST_MS);
  const day = (d.getUTCDay() + 6) % 7; // Monday = 0
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day) - IST_MS;
}

/** ISO week of the IST date, e.g. "2026-W50" - each week's championship id. */
export function weekIdOf(ms: number): string {
  const d = new Date(ms + IST_MS);
  const day = (d.getUTCDay() + 6) % 7;
  const thursday = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day + 3);
  const year = new Date(thursday).getUTCFullYear();
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const firstThursday = jan4.getTime() - ((jan4.getUTCDay() + 6) % 7) * DAY + 3 * DAY;
  const week = 1 + Math.round((thursday - firstThursday) / (7 * DAY));
  return `${year}-W${String(week).padStart(2, "0")}`;
}
export const isWeekId = (x: unknown): x is string => typeof x === "string" && /^\d{4}-W\d{2}$/.test(x);

/** The default window for a week: Monday 10:00 IST to Sunday 20:00 IST. */
export function defaultWindow(weekStart: number): { opensAt: number; closesAt: number } {
  return { opensAt: weekStart + 10 * 3_600_000, closesAt: weekStart + 6 * DAY + 20 * 3_600_000 };
}

/** How many weeks the admin can plan in one go - up to a year. */
export const PLAN_CHOICES = [4, 8, 12, 26, 52];

/**
 * The next `weeks` weeks to plan, from this week (if its window hasn't
 * begun yet) or next week: each week's id and default window.
 */
export function planWindows(now: number, weeks: number): { id: string; opensAt: number; closesAt: number }[] {
  let start = weekStartIst(now);
  if (defaultWindow(start).opensAt < now) start += 7 * DAY;
  return Array.from({ length: weeks }, (_, i) => {
    const ws = start + i * 7 * DAY;
    return { id: weekIdOf(ws + DAY), ...defaultWindow(ws) };
  });
}

// ------------------------------------------------------------------ prize settings (admin)

/**
 * The admin's switches for every week: whether students see the prize money
 * at all, whether the dashboard shows the championship banner, and the
 * prize and winners new weeks start with.
 */
export interface ChampSettings { showPrize: boolean; showStrip: boolean; prize: number; winners: number }
export const DEFAULT_SETTINGS: ChampSettings = { showPrize: true, showStrip: true, prize: 3000, winners: 1 };

export function cleanSettings(x: Partial<Record<keyof ChampSettings, unknown>>): ChampSettings | string {
  const prize = Number(x.prize), winners = Number(x.winners);
  if (!Number.isFinite(prize) || prize < 0 || prize > 1_000_000) return "Set the prize (in rupees).";
  if (!Number.isInteger(winners) || winners < 1 || winners > 10) return "Use 1 to 10 winners per group.";
  return { showPrize: x.showPrize !== false, showStrip: x.showStrip !== false, prize: Math.round(prize), winners };
}

/** "Mon 8 Dec, 10:00 am" in IST, wherever the reader is. */
export function istText(ms: number, withYear = false): string {
  return new Date(ms).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", ...(withYear ? { year: "numeric" } : {}), hour: "numeric", minute: "2-digit",
  });
}

// ------------------------------------------------------------------ a championship

export type Status = "draft" | "scheduled" | "cancelled";
export type Phase = "draft" | "cancelled" | "upcoming" | "live" | "closed" | "results";

export interface Winner { rank: number; name: string; cls: string; correct: number; timeMs: number; uid: string }

export interface Championship {
  id: string;
  theme: ThemeId;
  title: string;
  opensAt: number;
  closesAt: number;
  count: number;
  minutes: number;
  groups: GroupId[];
  /** Prize per winner, in rupees. */
  prize: number;
  /** Winners per group. */
  winners: number;
  status: Status;
  /** Shown to students under the title (e.g. a sponsor). */
  note?: string;
  results?: { publishedAt: number; by: string; winners: Partial<Record<GroupId, Winner[]>> };
  createdAt?: number;
  updatedAt?: number;
}

export function phaseOf(c: Pick<Championship, "status" | "opensAt" | "closesAt" | "results">, now = Date.now()): Phase {
  if (c.status === "cancelled") return "cancelled";
  if (c.status === "draft") return "draft";
  if (now < c.opensAt) return "upcoming";
  if (now < c.closesAt) return "live";
  return c.results ? "results" : "closed";
}
export const PHASE_LABEL: Record<Phase, string> = { draft: "Draft - hidden", cancelled: "Cancelled", upcoming: "Scheduled", live: "Live", closed: "Closed - results pending", results: "Results published" };

/**
 * The scheduled championships whose window overlaps this one. Students only
 * ever see one championship at a time (currentOf: the one closing soonest), so
 * two open at once would hide one of them - the admin is stopped (server) and
 * warned (admin screen). Drafts and cancelled weeks don't count.
 */
export function overlapping<T extends Pick<Championship, "id" | "status" | "opensAt" | "closesAt">>(c: { id?: string; opensAt?: number; closesAt?: number }, others: T[]): T[] {
  const a = c.opensAt, b = c.closesAt;
  if (!Number.isFinite(a) || !Number.isFinite(b)) return [];
  return others.filter((o) => o.id !== c.id && o.status === "scheduled" && o.opensAt < b! && a! < o.closesAt);
}

export const rupees = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

/** Grace after the timer for a slow network; later than that, the entry is kept but not ranked. */
export const GRACE_MS = 90_000;
/** Don't start a paper with less than this left before the championship closes. */
export const MIN_START_MS = 3 * 60_000;

/** When a student's paper must be in: their full time, or the championship's close, whichever is first. */
export const deadlineFor = (c: Pick<Championship, "minutes" | "closesAt">, startedAt: number) => Math.min(startedAt + c.minutes * 60_000, c.closesAt);

/** The checks the admin form and the server both run on a championship's settings. */
export function settingsProblem(x: Partial<Championship>): string | null {
  if (!isTheme(x.theme)) return "Choose a theme.";
  if (!x.title || x.title.trim().length < 3 || x.title.length > 80) return "Give it a title (3-80 characters).";
  if (!Number.isFinite(x.opensAt) || !Number.isFinite(x.closesAt)) return "Set when it opens and closes.";
  if (x.closesAt! - x.opensAt! < 60 * 60_000) return "Keep it open for at least an hour.";
  if (x.closesAt! - x.opensAt! > 14 * DAY) return "Keep it to at most two weeks.";
  if (!Number.isInteger(x.count) || x.count! < 5 || x.count! > 40) return "Use 5 to 40 questions.";
  if (!Number.isInteger(x.minutes) || x.minutes! < 3 || x.minutes! > 60) return "Allow 3 to 60 minutes.";
  if (!Array.isArray(x.groups) || !x.groups.length || !x.groups.every(isGroup)) return "Choose at least one group.";
  if (!Number.isFinite(x.prize) || x.prize! < 0 || x.prize! > 1_000_000) return "Set the prize (in rupees).";
  if (!Number.isInteger(x.winners) || x.winners! < 1 || x.winners! > 10) return "Use 1 to 10 winners per group.";
  if (x.note && x.note.length > 300) return "Keep the note to 300 characters.";
  return null;
}

// ------------------------------------------------------------------ ranking and the board

/** One finished entry on a leaderboard. `uid` never leaves the server. */
export interface BoardRow { uid: string; name: string; cls: string; correct: number; timeMs: number; at: number }

/** More right answers first; then less time; then whoever finished first. */
export function byRank(a: Pick<BoardRow, "correct" | "timeMs" | "at">, b: Pick<BoardRow, "correct" | "timeMs" | "at">): number {
  return b.correct - a.correct || a.timeMs - b.timeMs || a.at - b.at;
}

/** Rows kept on each group's board document. */
export const TOP_KEEP = 100;

/** The board with a row added (replacing that student's row, if any), best first, top 100 kept. */
export function insertRow(top: BoardRow[], row: BoardRow, keep = TOP_KEEP): BoardRow[] {
  return [...top.filter((r) => r.uid !== row.uid), row].sort(byRank).slice(0, keep);
}

/** Share of entrants who scored lower - "better than 72%". */
export function betterThan(hist: Record<string, number>, correct: number): number {
  let n = 0, lower = 0;
  for (const [k, v] of Object.entries(hist)) { n += v; if (Number(k) < correct) lower += v; }
  return n > 1 ? Math.round((100 * lower) / (n - 1)) : 100;
}

/** How a student appears on the board: first name and the initial of the last ("Aarav S."). */
export function displayName(full?: string | null): string {
  const parts = String(full ?? "").replace(/[^\p{L}\p{M}\s.'-]/gu, " ").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "Student";
  const cap = (s: string) => s.charAt(0).toLocaleUpperCase("en-IN") + s.slice(1).toLocaleLowerCase("en-IN");
  const first = cap(parts[0]).slice(0, 20);
  return parts.length > 1 ? `${first} ${parts[parts.length - 1].charAt(0).toLocaleUpperCase("en-IN")}.` : first;
}

/** "3:05" or "14:20". */
export const clock = (ms: number) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

// ------------------------------------------------------------------ fairness flags

export type Flag = "late" | "fast" | "away" | "camera" | "new_account" | "same_device" | "same_network";
export const FLAG_TEXT: Record<Flag, string> = {
  late: "Submitted after the time ran out - not ranked",
  fast: "Very fast for the score (under 5 seconds an answer)",
  away: "Left the test page 3 or more times",
  camera: "The camera went off or was covered during the test",
  new_account: "Account made after this championship opened",
  same_device: "Same device as another entry this week",
  same_network: "Same network as another entry (schools share one - check before acting)",
};

/** Flags from one entry on its own, worked out when it's submitted. */
export function entryFlags(x: { count: number; answered: number; correct: number; timeMs: number; away: number; camOff?: number; late: boolean; accountCreatedAt?: number | null; opensAt: number }): Flag[] {
  const out: Flag[] = [];
  if (x.late) out.push("late");
  if (x.answered >= x.count / 2 && x.correct >= 0.6 * x.count && x.timeMs / Math.max(1, x.answered) < 5000) out.push("fast");
  if (x.away >= 3) out.push("away");
  if ((x.camOff ?? 0) >= 1) out.push("camera");
  if (x.accountCreatedAt && x.accountCreatedAt > x.opensAt) out.push("new_account");
  return out;
}

/** Flags that need every entry of the week: two accounts on one device, or on one network. */
export function crossFlags(entries: { id: string; device?: string; ipHash?: string }[]): Map<string, Flag[]> {
  const count = (key: "device" | "ipHash") => {
    const m = new Map<string, number>();
    for (const e of entries) if (e[key]) m.set(e[key]!, (m.get(e[key]!) ?? 0) + 1);
    return m;
  };
  const dev = count("device"), net = count("ipHash");
  const out = new Map<string, Flag[]>();
  for (const e of entries) {
    const f: Flag[] = [];
    if (e.device && (dev.get(e.device) ?? 0) > 1) f.push("same_device");
    if (e.ipHash && (net.get(e.ipHash) ?? 0) > 1) f.push("same_network");
    if (f.length) out.set(e.id, f);
  }
  return out;
}

// ------------------------------------------------------------------ winners

export type EntryStatus = "started" | "submitted" | "late" | "disqualified";

export interface RankedEntry { uid: string; group: GroupId; status: EntryStatus; name: string; cls: string; correct: number; timeMs: number; at: number }

/** The top `perGroup` in each group among ranked entries (submitted in time, not disqualified). */
export function pickWinners(entries: RankedEntry[], groups: GroupId[], perGroup: number): Partial<Record<GroupId, Winner[]>> {
  const out: Partial<Record<GroupId, Winner[]>> = {};
  for (const g of groups) {
    out[g] = entries.filter((e) => e.group === g && e.status === "submitted").sort(byRank).slice(0, perGroup)
      .map((e, i) => ({ rank: i + 1, name: e.name, cls: e.cls, correct: e.correct, timeMs: e.timeMs, uid: e.uid }));
  }
  return out;
}

/** The ranked entries of each group, best first - the admin board and a rebuilt public board. */
export function standings(entries: RankedEntry[], g: GroupId): RankedEntry[] {
  return entries.filter((e) => e.group === g && e.status === "submitted").sort(byRank);
}
