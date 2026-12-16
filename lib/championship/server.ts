/**
 * Weekly Championship on the server (Firestore, Admin SDK). Three
 * server-only collections - the rules' catch-all denies them to browsers:
 *
 *   championships/{2026-W50}        the week's settings and, once published, its winners
 *   championshipEntries/{id}_{uid}  one per student per week: their paper WITH answers,
 *                                   picks, timing, fairness signals, contact snapshot,
 *                                   and the admin's review (verified / paid / disqualified)
 *   championshipBoards/{id}_{group} the top 100 of a group + a histogram of scores,
 *                                   so a student's page reads one document, not every entry
 *
 * One attempt each is enforced by a transaction on the entry; the time limit
 * by the server's own clock (deadline set at start, GRACE_MS for slow networks).
 */
import { createHash } from "crypto";
import type { DocumentSnapshot, Firestore } from "firebase-admin/firestore";
import type { Question } from "@/lib/aptitude/core";
import { ApiError } from "@/lib/institution/server";
import { categoryLabel } from "@/lib/auth/formOptions";
import { buildPaper, cleanSecs, fromStored, grade, publicPaper, toStored, type PublicQuestion, type StoredQuestion } from "./paper";
import {
  DEFAULT_SETTINGS, GRACE_MS, MIN_START_MS, TOP_KEEP, betterThan, cleanSettings, crossFlags, deadlineFor, displayName, entryFlags,
  groupFor, insertRow, isGroup, isTheme, istText, needsGuardian, nextTheme, overlapping, phaseOf, pickWinners, planWindows, settingsProblem, standings, themeById,
  weekIdOf,
  type BoardRow, type ChampSettings, type Championship, type EntryStatus, type Flag, type GroupId, type RankedEntry, type Status, type Winner,
} from "./rules";

export const COL = { champs: "championships", entries: "championshipEntries", boards: "championshipBoards", settings: "championshipSettings" } as const;
export const entryId = (champId: string, uid: string) => `${champId}_${uid}`;
export const boardId = (champId: string, g: GroupId) => `${champId}_${g}`;

export interface Review {
  verified?: { by: string; at: number };
  paid?: { amount: number; ref: string; at: number; by: string };
  dq?: { reason: string; at: number; by: string; prev: EntryStatus };
  note?: string;
}

export interface Entry {
  champ: string;
  uid: string;
  group: GroupId;
  status: EntryStatus;
  /** Full name as on the profile at the start - for verifying a winner. */
  name: string;
  /** As shown on the board ("Aarav S."). */
  display: string;
  cls: string;
  contact: { email: string; phone: string; institution: string; city: string; category: string; age: string };
  consent: boolean;
  startedAt: number;
  deadline: number;
  /** Saved in Firestore's form (toStored) - read it with paperOf(). */
  questions: StoredQuestion[];
  device: string;
  ipHash: string;
  accountCreatedAt: number | null;
  picks?: (number | null)[];
  secs?: number[];
  away?: number;
  /** Times the camera went off or was covered during the test (the browser's own count - no picture is ever sent). */
  camOff?: number;
  correct?: number;
  answered?: number;
  timeMs?: number;
  submittedAt?: number;
  flags?: Flag[];
  review?: Review;
}

interface Board { champ: string; group: GroupId; top: BoardRow[]; n: number; hist: Record<string, number>; updatedAt: number }

const str = (v: unknown) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");

/** An entry's paper, back from its saved form. */
const paperOf = (e: Pick<Entry, "questions">): Question[] => fromStored(e.questions);

/** Firestore Timestamp, millis, or an ISO string -> millis. */
function toMs(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") { const t = Date.parse(v); return Number.isFinite(t) ? t : null; }
  if (v && typeof v === "object") {
    const o = v as { toMillis?: () => number; _seconds?: number; seconds?: number };
    if (typeof o.toMillis === "function") return o.toMillis();
    const s = o._seconds ?? o.seconds;
    if (typeof s === "number") return s * 1000;
  }
  return null;
}

/** "Class 8", "Class 9 – 10", "Undergraduate". */
export const clsLabel = (category: string) => (category === "graduate" ? "Undergraduate" : categoryLabel(category));

function champOf(s: DocumentSnapshot): Championship {
  const d = (s.data() ?? {}) as Partial<Championship> & { results?: Championship["results"] | null };
  return {
    id: s.id, theme: d.theme!, title: d.title ?? "", opensAt: d.opensAt ?? 0, closesAt: d.closesAt ?? 0, count: d.count ?? 20, minutes: d.minutes ?? 15,
    groups: (d.groups ?? []).filter(isGroup), prize: d.prize ?? 0, winners: d.winners ?? 1, status: d.status ?? "draft",
    ...(d.note ? { note: d.note } : {}), ...(d.results ? { results: d.results } : {}), createdAt: d.createdAt, updatedAt: d.updatedAt,
  };
}

// ------------------------------------------------------------------ a small per-instance cache

const cache = new Map<string, { at: number; v: unknown }>();
async function cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.v as T;
  const v = await load();
  cache.set(key, { at: Date.now(), v });
  return v;
}
/** After an admin change - other server instances catch up within the cache time (30 s). */
export const clearChampCache = () => cache.clear();

/**
 * The championships around now: up to three weeks ahead and the latest ones
 * before. (Weeks can be planned a year ahead - without the upper bound the
 * newest 16 would all be far in the future and miss this week.)
 */
const recentChamps = (db: Firestore) =>
  cached("champs", 30_000, async () =>
    (await db.collection(COL.champs).where("opensAt", "<=", Date.now() + 21 * 86_400_000).orderBy("opensAt", "desc").limit(16).get()).docs.map(champOf));

// ------------------------------------------------------------------ prize settings

const settingsRef = (db: Firestore) => db.collection(COL.settings).doc("main");

async function loadSettings(db: Firestore): Promise<ChampSettings> {
  const d = (await settingsRef(db).get()).data() ?? {};
  const s = cleanSettings({ ...DEFAULT_SETTINGS, ...d });
  return typeof s === "string" ? DEFAULT_SETTINGS : s;
}
export const getSettings = (db: Firestore, fresh = false) => (fresh ? loadSettings(db) : cached("settings", 30_000, () => loadSettings(db)));

/**
 * Saves the switches and the default prize. With `applyToUpcoming`, the prize
 * and winners also go on every week that hasn't opened yet (a live or
 * finished week keeps what students were promised - edit it on its own).
 */
export async function saveSettings(db: Firestore, adminUid: string, input: Record<string, unknown>, applyToUpcoming: boolean) {
  const s = cleanSettings(input as Partial<Record<keyof ChampSettings, unknown>>);
  if (typeof s === "string") throw new ApiError(400, s);
  const now = Date.now();
  await settingsRef(db).set({ ...s, updatedAt: now, updatedBy: adminUid });
  let updated = 0;
  if (applyToUpcoming) {
    const snap = await db.collection(COL.champs).where("opensAt", ">", now).get();
    const batch = db.batch();
    for (const d of snap.docs) {
      const c = champOf(d);
      if (c.status === "cancelled" || (c.prize === s.prize && c.winners === s.winners)) continue;
      batch.update(d.ref, { prize: s.prize, winners: s.winners, updatedAt: now, updatedBy: adminUid });
      updated++;
    }
    if (updated) await batch.commit();
  }
  clearChampCache();
  return { settings: s, updated };
}

async function boardOf(db: Firestore, champId: string, g: GroupId, fresh = false): Promise<Board> {
  const load = async () => {
    const s = await db.collection(COL.boards).doc(boardId(champId, g)).get();
    return (s.exists ? s.data() : { champ: champId, group: g, top: [], n: 0, hist: {}, updatedAt: 0 }) as Board;
  };
  return fresh ? load() : cached(`board:${champId}:${g}`, 15_000, load);
}

/** The one to show: live now (closing soonest), else the next to open, else the latest finished. */
export function currentOf(list: Championship[], now: number): Championship | null {
  const live = list.filter((c) => c.opensAt <= now && now < c.closesAt).sort((a, b) => a.closesAt - b.closesAt);
  if (live.length) return live[0];
  const next = list.filter((c) => c.opensAt > now).sort((a, b) => a.opensAt - b.opensAt);
  if (next.length) return next[0];
  return [...list].sort((a, b) => b.closesAt - a.closesAt)[0] ?? null;
}

// ------------------------------------------------------------------ what a student sees

export interface PublicChamp extends Omit<Championship, "results" | "createdAt" | "updatedAt" | "status"> {
  phase: ReturnType<typeof phaseOf>;
  winnersList?: Partial<Record<GroupId, (Omit<Winner, "uid"> & { me: boolean })[]>>;
}

/** What students see of a championship. With the prize switched off (admin), no amount reaches the browser at all. */
function publicChamp(c: Championship, uid: string, now: number, showPrize = true): PublicChamp {
  const { results, createdAt: _c, updatedAt: _u, status: _s, ...rest } = c;
  const out: PublicChamp = { ...rest, prize: showPrize ? c.prize : 0, phase: phaseOf(c, now) };
  if (results) {
    out.winnersList = Object.fromEntries(Object.entries(results.winners).map(([g, ws]) => [g, (ws ?? []).map(({ uid: wu, ...w }) => ({ ...w, me: wu === uid }))]));
  }
  return out;
}

export interface BoardView { group: GroupId; n: number; final: boolean; rows: { rank: number; name: string; cls: string; correct: number; timeMs: number; me: boolean }[] }

function boardView(b: Board, uid: string, final: boolean): BoardView {
  return { group: b.group, n: b.n, final, rows: b.top.map((r, i) => ({ rank: i + 1, name: r.name, cls: r.cls, correct: r.correct, timeMs: r.timeMs, me: r.uid === uid })) };
}

export interface EntryView {
  status: EntryStatus | "expired";
  startedAt: number;
  deadline: number;
  count: number;
  questions?: PublicQuestion[];
  correct?: number;
  answered?: number;
  timeMs?: number;
  submittedAt?: number;
  rank?: number | null;
  betterThan?: number | null;
  /** After the week closes: the paper with answers, solutions, the student's picks and seconds per question. */
  review?: { questions: Question[]; picks: (number | null)[]; secs: number[] };
}

function entryView(e: Entry, c: Championship, board: Board | null, now: number): EntryView {
  const qs = paperOf(e);
  const base = { startedAt: e.startedAt, deadline: e.deadline, count: qs.length };
  if (e.status === "started") {
    return now <= e.deadline + GRACE_MS ? { ...base, status: "started", questions: publicPaper(qs) } : { ...base, status: "expired" };
  }
  const at = board ? board.top.findIndex((r) => r.uid === e.uid) : -1;
  const v: EntryView = {
    ...base, status: e.status, correct: e.correct, answered: e.answered, timeMs: e.timeMs, submittedAt: e.submittedAt,
    rank: e.status === "submitted" && at >= 0 ? at + 1 : null,
    betterThan: e.status === "submitted" && board ? betterThan(board.hist, e.correct ?? 0) : null,
  };
  if (now >= c.closesAt) v.review = { questions: qs, picks: e.picks ?? [], secs: e.secs ?? [] };
  return v;
}

/**
 * GET /api/championship - this week's championship, the student's entry and
 * a group's board, the next one, and past weeks. `summary` (the dashboard
 * strip) skips the board, the past weeks and the paper: three reads at most.
 */
export async function studentView(db: Firestore, uid: string, wantGroup?: string | null, summary = false) {
  const now = Date.now();
  const [user, list, settings] = await Promise.all([db.collection("users").doc(uid).get(), recentChamps(db), getSettings(db)]);
  const p = (user.data() ?? {}) as Record<string, unknown>;
  const group = groupFor(str(p.category));
  const visible = list.filter((c) => c.status === "scheduled");
  const current = currentOf(visible, now);

  let entry: EntryView | null = null;
  let board: BoardView | null = null;
  if (current && now >= current.opensAt) {
    const boardGroup = isGroup(wantGroup) && current.groups.includes(wantGroup) ? wantGroup : group && current.groups.includes(group) ? group : current.groups[0];
    const ownGroup = group && current.groups.includes(group) ? group : null;
    const [es, own, b] = await Promise.all([
      db.collection(COL.entries).doc(entryId(current.id, uid)).get(),
      ownGroup ? boardOf(db, current.id, ownGroup) : Promise.resolve(null),
      !summary && boardGroup && boardGroup !== ownGroup ? boardOf(db, current.id, boardGroup) : Promise.resolve(null),
    ]);
    if (es.exists) {
      entry = entryView(es.data() as Entry, current, own, now);
      if (summary) { delete entry.questions; delete entry.review; }
    }
    const shown = boardGroup === ownGroup ? own : b;
    if (!summary && shown) board = boardView(shown, uid, now >= current.closesAt);
  }

  // My result in each past week (a light read: no papers).
  const mine = new Map<string, { status: EntryStatus; correct?: number; count: number }>();
  if (!summary) {
    const snap = await db.collection(COL.entries).where("uid", "==", uid).select("champ", "status", "correct", "answered").limit(60).get().catch(() => null);
    for (const d of snap?.docs ?? []) {
      const x = d.data() as Partial<Entry>;
      const c = list.find((y) => y.id === x.champ);
      if (x.champ) mine.set(x.champ, { status: x.status ?? "started", correct: x.correct, count: c?.count ?? 0 });
    }
  }

  const upcoming = visible.filter((c) => c.opensAt > now && c.id !== current?.id).sort((a, b) => a.opensAt - b.opensAt)[0];
  return {
    now,
    me: {
      group,
      name: displayName(str(p.name)),
      hasName: str(p.name).length >= 2,
      guardian: group ? needsGuardian(group) : true,
      why: group ? null : str(p.category) === "experienced_professional" ? "The championship is for students." : "Finish your sign-up (your class) to take part.",
    },
    /** The admin's switches: show the prize money, show the dashboard banner. */
    settings: { showPrize: settings.showPrize, showStrip: settings.showStrip },
    current: current ? publicChamp(current, uid, now, settings.showPrize) : null,
    entry,
    board,
    next: upcoming ? { id: upcoming.id, title: upcoming.title, theme: upcoming.theme, opensAt: upcoming.opensAt, prize: settings.showPrize ? upcoming.prize : 0 } : null,
    past: summary ? [] : visible.filter((c) => c.id !== current?.id && c.closesAt <= now).sort((a, b) => b.closesAt - a.closesAt).slice(0, 8)
      .map((c) => ({ ...publicChamp(c, uid, now, settings.showPrize), mine: mine.get(c.id) ?? null })),
  };
}

export type StudentView = Awaited<ReturnType<typeof studentView>>;

// ------------------------------------------------------------------ start and submit

const hashIp = (ip: string) => createHash("sha256").update(`${process.env.CHAMP_HASH_SALT || "onegrasp-championship"}|${ip}`).digest("hex").slice(0, 16);

export async function startEntry(db: Firestore, who: { uid: string; email: string }, input: { id: string; consent: boolean; device: string }, ip: string) {
  const champRef = db.collection(COL.champs).doc(input.id);
  const userRef = db.collection("users").doc(who.uid);
  const entryRef = db.collection(COL.entries).doc(entryId(input.id, who.uid));
  return db.runTransaction(async (tx) => {
    const [cs, us, es] = await Promise.all([tx.get(champRef), tx.get(userRef), tx.get(entryRef)]);
    if (!cs.exists) throw new ApiError(404, "That championship doesn't exist.");
    const c = champOf(cs);
    const now = Date.now();
    if (es.exists) {
      const e = es.data() as Entry;
      if (e.status === "started" && now <= e.deadline + GRACE_MS) return { resumed: true, startedAt: e.startedAt, deadline: e.deadline, now, questions: publicPaper(paperOf(e)) };
      throw new ApiError(409, "You've already taken this week's championship - it's one attempt each.");
    }
    const phase = phaseOf(c, now);
    if (phase !== "live") throw new ApiError(409, phase === "upcoming" ? "It hasn't opened yet." : "This championship is closed.");
    if (c.closesAt - now < MIN_START_MS) throw new ApiError(409, "Less than 3 minutes are left - look out for next week's.");
    const p = (us.data() ?? {}) as Record<string, unknown>;
    const category = str(p.category);
    const group = groupFor(category);
    if (!group) throw new ApiError(403, "The championship is for students from Class 6 to undergraduate.");
    if (!c.groups.includes(group)) throw new ApiError(403, "This week's championship isn't open to your class group.");
    const name = str(p.name);
    if (name.length < 2) throw new ApiError(400, "Add your name to your profile first - winners are checked by name.");
    if (!input.consent) throw new ApiError(400, needsGuardian(group) ? "Please confirm that your parent or guardian agrees." : "Please accept the rules.");

    const questions = buildPaper(c.id, c.theme, group, c.count, who.uid);
    if (questions.length < c.count) throw new Error(`[championship] paper came out short: ${c.id} ${group} ${questions.length}/${c.count}`);
    const deadline = deadlineFor(c, now);
    const entry: Entry = {
      champ: c.id, uid: who.uid, group, status: "started", name: name.slice(0, 80), display: displayName(name), cls: clsLabel(category),
      contact: { email: str(p.email) || who.email, phone: str(p.phone), institution: str(p.institution), city: str(p.city), category, age: str(p.age) },
      consent: true, startedAt: now, deadline, questions: toStored(questions),
      device: /^[a-z0-9]{8,40}$/i.test(input.device) ? input.device : "", ipHash: hashIp(ip), accountCreatedAt: toMs(p.createdAt),
    };
    tx.create(entryRef, entry);
    return { resumed: false, startedAt: now, deadline, now, questions: publicPaper(questions) };
  });
}

async function addToBoard(db: Firestore, champId: string, g: GroupId, row: BoardRow) {
  const ref = db.collection(COL.boards).doc(boardId(champId, g));
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    const b = (s.exists ? s.data() : { top: [], n: 0, hist: {} }) as Board;
    if (b.top.some((r) => r.uid === row.uid)) return;
    const hist = { ...b.hist, [String(row.correct)]: (b.hist[String(row.correct)] ?? 0) + 1 };
    tx.set(ref, { champ: champId, group: g, top: insertRow(b.top, row), n: b.n + 1, hist, updatedAt: Date.now() });
  });
  cache.delete(`board:${champId}:${g}`);
}

export async function submitEntry(db: Firestore, uid: string, input: { id: string; answers: unknown; secs: unknown; away: unknown; camOff?: unknown }) {
  const entryRef = db.collection(COL.entries).doc(entryId(input.id, uid));
  const champRef = db.collection(COL.champs).doc(input.id);
  const done = await db.runTransaction(async (tx) => {
    const [es, cs] = await Promise.all([tx.get(entryRef), tx.get(champRef)]);
    if (!es.exists || !cs.exists) throw new ApiError(404, "Start the championship first.");
    const e = es.data() as Entry;
    if (e.status !== "started") throw new ApiError(409, "Your answers are already in.");
    const c = champOf(cs);
    const now = Date.now();
    const late = now > e.deadline + GRACE_MS;
    const qs = paperOf(e);
    const g = grade(qs, input.answers);
    const timeMs = Math.max(1000, Math.min(now, e.deadline) - e.startedAt);
    const away = Math.max(0, Math.min(999, Math.round(Number(input.away) || 0)));
    const camOff = Math.max(0, Math.min(999, Math.round(Number(input.camOff) || 0)));
    const flags = entryFlags({ count: qs.length, answered: g.answered, correct: g.correct, timeMs, away, camOff, late, accountCreatedAt: e.accountCreatedAt ?? null, opensAt: c.opensAt });
    const status: EntryStatus = late ? "late" : "submitted";
    tx.update(entryRef, { status, picks: g.picks, secs: cleanSecs(input.secs, qs.length), away, camOff, correct: g.correct, answered: g.answered, timeMs, submittedAt: now, flags });
    return { status, correct: g.correct, answered: g.answered, count: qs.length, timeMs, submittedAt: now, group: e.group, row: { uid, name: e.display, cls: e.cls, correct: g.correct, timeMs, at: now } as BoardRow };
  });
  if (done.status === "submitted") {
    // Best-effort: if the board update fails, the entry is safe and "Rebuild leaderboards" (admin) puts it back.
    await addToBoard(db, input.id, done.group, done.row).catch((err) => console.error("[championship] board update failed:", err instanceof Error ? err.message : err));
  }
  const b = done.status === "submitted" ? await boardOf(db, input.id, done.group, true).catch(() => null) : null;
  const at = b ? b.top.findIndex((r) => r.uid === uid) : -1;
  return {
    status: done.status, correct: done.correct, answered: done.answered, count: done.count, timeMs: done.timeMs, submittedAt: done.submittedAt,
    rank: at >= 0 ? at + 1 : null, betterThan: b ? betterThan(b.hist, done.correct) : null,
  };
}

// ------------------------------------------------------------------ admin

const ADMIN_FIELDS = ["champ", "uid", "group", "status", "name", "display", "cls", "contact", "consent", "startedAt", "deadline", "device", "ipHash", "accountCreatedAt", "away", "camOff", "correct", "answered", "timeMs", "submittedAt", "flags", "review"] as const;

export interface AdminEntry extends Omit<Entry, "questions" | "picks" | "secs" | "device" | "ipHash"> { count: number; allFlags: Flag[] }

async function entriesOf(db: Firestore, champId: string, withPaperSize = true) {
  const fields = withPaperSize ? [...ADMIN_FIELDS, "questions"] : [...ADMIN_FIELDS];
  const snap = await db.collection(COL.entries).where("champ", "==", champId).select(...fields).get();
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Entry) }));
}

const ranked = (es: (Entry & { id: string })[]): RankedEntry[] =>
  es.map((e) => ({ uid: e.uid, group: e.group, status: e.status, name: e.display, cls: e.cls, correct: e.correct ?? 0, timeMs: e.timeMs ?? 0, at: e.submittedAt ?? 0 }));

/** Recomputes every group's board from the entries (after a disqualification, or if a board update failed). */
export async function rebuildBoards(db: Firestore, champId: string, es?: (Entry & { id: string })[]) {
  const c = champOf(await db.collection(COL.champs).doc(champId).get());
  const all = es ?? (await entriesOf(db, champId, false));
  const rs = ranked(all);
  const batch = db.batch();
  for (const g of c.groups) {
    const st = standings(rs, g);
    const hist: Record<string, number> = {};
    for (const e of st) hist[String(e.correct)] = (hist[String(e.correct)] ?? 0) + 1;
    batch.set(db.collection(COL.boards).doc(boardId(champId, g)), {
      champ: champId, group: g, n: st.length, hist, updatedAt: Date.now(),
      top: st.slice(0, TOP_KEEP).map((e) => ({ uid: e.uid, name: e.name, cls: e.cls, correct: e.correct, timeMs: e.timeMs, at: e.at })),
    });
    cache.delete(`board:${champId}:${g}`);
  }
  await batch.commit();
  return { c, all, rs };
}

export async function adminList(db: Firestore) {
  const now = Date.now();
  // A year planned ahead plus the past year and a bit.
  const [champs, settings] = await Promise.all([
    db.collection(COL.champs).orderBy("opensAt", "desc").limit(160).get().then((s) => s.docs.map(champOf)),
    getSettings(db, true),
  ]);
  // Entry counts for the weeks that have opened (the latest 12) - future weeks have none.
  const recent = champs.filter((c) => c.opensAt <= now).slice(0, 12);
  const counts = await Promise.all(recent.map(async (c) => {
    const [n, boards] = await Promise.all([
      db.collection(COL.entries).where("champ", "==", c.id).count().get().then((s) => s.data().count).catch(() => null),
      c.groups.length ? db.getAll(...c.groups.map((g) => db.collection(COL.boards).doc(boardId(c.id, g)))) : Promise.resolve([]),
    ]);
    const finished = boards.reduce((s, b) => s + Number((b.data() as Board | undefined)?.n ?? 0), 0);
    return [c.id, { entries: n, finished }] as const;
  }));
  return { champs, counts: Object.fromEntries(counts), settings, now };
}

export async function adminDetail(db: Firestore, champId: string) {
  const cs = await db.collection(COL.champs).doc(champId).get();
  if (!cs.exists) throw new ApiError(404, "No such championship.");
  const es = await entriesOf(db, champId);
  const cross = crossFlags(es);
  // The device code and network hash only feed the flags; the paper stays out of the list (adminEntry has it).
  const entries = es.map((e) => {
    const out: Record<string, unknown> = { id: e.id, count: Array.isArray(e.questions) ? e.questions.length : 0, allFlags: [...(e.flags ?? []), ...(cross.get(e.id) ?? [])] };
    for (const k of ADMIN_FIELDS) if (k !== "device" && k !== "ipHash" && e[k] !== undefined) out[k] = e[k];
    return out as unknown as AdminEntry & { id: string };
  });
  return { champ: champOf(cs), entries, now: Date.now() };
}

/** One entry in full - the paper with answers, the student's picks and seconds per question - to check a winner. */
export async function adminEntry(db: Firestore, champId: string, uid: string) {
  const s = await db.collection(COL.entries).doc(entryId(champId, uid)).get();
  if (!s.exists) throw new ApiError(404, "No such entry.");
  const { device: _d, ipHash: _i, ...e } = s.data() as Entry;
  return { entry: { ...e, questions: paperOf(e) } };
}

/** The settings from the admin form, cleaned. */
function settingsFrom(x: Record<string, unknown>): Omit<Championship, "id" | "results" | "createdAt" | "updatedAt"> {
  const num = (v: unknown) => (typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN);
  const status: Status = x.status === "scheduled" || x.status === "cancelled" ? x.status : "draft";
  return {
    theme: (isTheme(x.theme) ? x.theme : undefined)!, title: str(x.title).slice(0, 80), opensAt: num(x.opensAt), closesAt: num(x.closesAt),
    count: num(x.count), minutes: num(x.minutes), groups: Array.isArray(x.groups) ? [...new Set(x.groups.filter(isGroup))] : [],
    prize: num(x.prize), winners: num(x.winners), status, ...(str(x.note) ? { note: str(x.note).slice(0, 300) } : {}),
  };
}

export async function saveChamp(db: Firestore, adminUid: string, input: Record<string, unknown>) {
  const s = settingsFrom(input);
  const problem = settingsProblem(s);
  if (problem) throw new ApiError(400, problem);
  const now = Date.now();
  const id = str(input.id);
  if (s.status === "scheduled") {
    const near = (await db.collection(COL.champs).where("opensAt", "<", s.closesAt).orderBy("opensAt", "desc").limit(30).get()).docs.map(champOf);
    const clash = overlapping({ id: id || weekIdOf(s.opensAt), opensAt: s.opensAt, closesAt: s.closesAt }, near)[0];
    if (clash) {
      throw new ApiError(409, `It overlaps "${clash.title}" (${clash.id}, open ${istText(clash.opensAt)} to ${istText(clash.closesAt)}). Students see one championship at a time - close this one before ${istText(clash.opensAt)}, or cancel that week first.`);
    }
  }
  if (!id) {
    const newId = weekIdOf(s.opensAt);
    const ref = db.collection(COL.champs).doc(newId);
    await db.runTransaction(async (tx) => {
      if ((await tx.get(ref)).exists) throw new ApiError(409, `There's already a championship for week ${newId} - edit that one.`);
      tx.create(ref, { ...s, createdAt: now, updatedAt: now, createdBy: adminUid });
    });
    clearChampCache();
    return { id: newId };
  }
  const ref = db.collection(COL.champs).doc(id);
  const old = await ref.get();
  if (!old.exists) throw new ApiError(404, "No such championship.");
  const prev = champOf(old);
  const n = (await db.collection(COL.entries).where("champ", "==", id).count().get()).data().count;
  if (n > 0) {
    const locked = s.theme !== prev.theme || s.count !== prev.count || s.minutes !== prev.minutes || s.groups.some((g) => !prev.groups.includes(g)) || prev.groups.some((g) => !s.groups.includes(g)) || s.opensAt !== prev.opensAt;
    if (locked) throw new ApiError(409, `${n} student${n === 1 ? " has" : "s have"} already started - the theme, questions, time, groups and opening time can't change now. You can still change the title, note, prize, winners and the closing time.`);
  }
  if (weekIdOf(s.opensAt) !== id && n === 0) throw new ApiError(400, `The opening time must stay in week ${id}. To use another week, create a new championship.`);
  await ref.set({ ...s, note: s.note ?? "", updatedAt: now, updatedBy: adminUid }, { merge: true });
  clearChampCache();
  return { id };
}

/**
 * The next `weeks` weeks (up to a year) that don't have a championship yet,
 * themes in rotation so all eight come round before any repeats. As drafts
 * for the admin to review and schedule, or scheduled straight away
 * (students only ever see this week's and the next one).
 */
export async function planWeeks(db: Firestore, adminUid: string, opts: { weeks: number; prize?: number; winners?: number; schedule?: boolean }) {
  const now = Date.now();
  const settings = await getSettings(db, true);
  const prize = Number.isFinite(opts.prize) ? opts.prize! : settings.prize;
  const winners = Number.isInteger(opts.winners) ? opts.winners! : settings.winners;
  const problem = cleanSettings({ prize, winners });
  if (typeof problem === "string") throw new ApiError(400, problem);
  const all = (await db.collection(COL.champs).orderBy("opensAt", "desc").limit(160).get()).docs.map(champOf);
  // A cancelled week keeps its id (so it isn't planned over) but doesn't count for the theme rotation.
  const taken = new Set(all.map((c) => c.id));
  const known = all.filter((c) => c.status !== "cancelled");
  const batch = db.batch();
  const created: string[] = [];
  const skipped: string[] = [];
  for (const w of planWindows(now, Math.max(1, Math.min(52, opts.weeks)))) {
    if (taken.has(w.id)) continue;
    // A week someone stretched into this one (e.g. open until next Sunday) - don't plan on top of it.
    if (known.some((o) => o.opensAt < w.closesAt && w.opensAt < o.closesAt)) { skipped.push(w.id); continue; }
    // The themes of the weeks before this one, newest first - including weeks planned in this same run.
    const before = known.filter((c) => c.opensAt < w.opensAt).sort((a, b) => b.opensAt - a.opensAt).map((c) => c.theme);
    const theme = themeById(nextTheme(before))!;
    const c: Championship = {
      id: w.id, theme: theme.id, title: theme.title, opensAt: w.opensAt, closesAt: w.closesAt, count: theme.count, minutes: theme.minutes,
      groups: ["t1", "t2", "t3", "t4"], prize, winners, status: opts.schedule ? "scheduled" : "draft",
    };
    known.push(c);
    taken.add(w.id);
    const { id, ...data } = c;
    batch.create(db.collection(COL.champs).doc(id), { ...data, note: "", createdAt: now, updatedAt: now, createdBy: adminUid });
    created.push(id);
  }
  if (created.length) await batch.commit();
  clearChampCache();
  return { created, skipped };
}

/**
 * The paper a sample student would get (with answers), for the admin to look
 * at before scheduling. Same week + group = the same topics and difficulty as
 * the real students; each `sample` is another student's own numbers and words.
 */
export function previewPaper(input: { week: string; theme: unknown; group: unknown; count: unknown; sample: unknown }) {
  if (!isTheme(input.theme)) throw new ApiError(400, "Choose a theme.");
  if (!isGroup(input.group)) throw new ApiError(400, "Choose a class group.");
  const count = Math.round(Number(input.count));
  if (!Number.isInteger(count) || count < 5 || count > 40) throw new ApiError(400, "Use 5 to 40 questions.");
  const sample = Math.max(1, Math.min(99, Math.round(Number(input.sample)) || 1));
  return { questions: buildPaper(input.week, input.theme, input.group, count, `samplestudent${sample}`) };
}

export async function deleteChamp(db: Firestore, id: string) {
  const n = (await db.collection(COL.entries).where("champ", "==", id).count().get()).data().count;
  if (n > 0) throw new ApiError(409, "Students have taken part - cancel it instead of deleting it.");
  await db.collection(COL.champs).doc(id).delete();
  clearChampCache();
}

export async function publishResults(db: Firestore, adminUid: string, id: string) {
  const s = await db.collection(COL.champs).doc(id).get();
  if (!s.exists) throw new ApiError(404, "No such championship.");
  const before = champOf(s);
  if (before.status !== "scheduled") throw new ApiError(409, "Only a scheduled championship has results.");
  if (Date.now() < before.closesAt) throw new ApiError(409, "Wait until it closes before publishing the results.");
  const { c, rs } = await rebuildBoards(db, id);
  const winners = pickWinners(rs, c.groups, c.winners);
  await db.collection(COL.champs).doc(id).set({ results: { publishedAt: Date.now(), by: adminUid, winners }, updatedAt: Date.now() }, { merge: true });
  clearChampCache();
  return { winners };
}

export async function unpublishResults(db: Firestore, id: string) {
  await db.collection(COL.champs).doc(id).set({ results: null, updatedAt: Date.now() }, { merge: true });
  clearChampCache();
}

export type ReviewAction = "disqualify" | "reinstate" | "verify" | "unverify" | "paid" | "unpaid" | "note";
export const REVIEW_ACTIONS: ReviewAction[] = ["disqualify", "reinstate", "verify", "unverify", "paid", "unpaid", "note"];

export async function reviewEntry(db: Firestore, adminUid: string, champId: string, uid: string, action: ReviewAction, data: { reason?: unknown; amount?: unknown; ref?: unknown; note?: unknown }) {
  const ref = db.collection(COL.entries).doc(entryId(champId, uid));
  const now = Date.now();
  const changedBoard = await db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) throw new ApiError(404, "No such entry.");
    const e = s.data() as Entry;
    const review: Review = { ...(e.review ?? {}) };
    let status = e.status;
    if (action === "disqualify") {
      const reason = str(data.reason).slice(0, 300);
      if (reason.length < 3) throw new ApiError(400, "Give a reason - it's kept with the entry.");
      if (e.status === "disqualified") throw new ApiError(409, "Already disqualified.");
      review.dq = { reason, at: now, by: adminUid, prev: e.status };
      status = "disqualified";
    } else if (action === "reinstate") {
      if (e.status !== "disqualified") throw new ApiError(409, "This entry isn't disqualified.");
      status = review.dq?.prev ?? "submitted";
      delete review.dq;
    } else if (action === "verify") review.verified = { by: adminUid, at: now };
    else if (action === "unverify") delete review.verified;
    else if (action === "paid") {
      const amount = Number(data.amount);
      if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000) throw new ApiError(400, "Enter the amount paid.");
      const pref = str(data.ref).slice(0, 80);
      if (pref.length < 3) throw new ApiError(400, "Enter the payment reference (UPI or bank transaction id).");
      review.paid = { amount, ref: pref, at: now, by: adminUid };
    } else if (action === "unpaid") delete review.paid;
    else review.note = str(data.note).slice(0, 1000);
    tx.update(ref, { review, status });
    return status !== e.status;
  });
  if (changedBoard) await rebuildBoards(db, champId);
  return { ok: true };
}
