// Weekly Championship: themes, papers, fairness, ranking, the week in IST. npm run test:championship
import { test } from "node:test";
import assert from "node:assert/strict";

const R = await import("../../lib/championship/rules.ts");
const P = await import("../../lib/championship/paper.ts");
const { THEMES, GROUPS, GROUP_IDS } = R;

const UIDS = ["uidAlpha0000001", "uidBravo0000002", "uidCharlie00003", "uidDelta0000004", "uidEcho00000005"];

test("every theme fills a full paper for every group, for many students - no repeats, one right answer each", () => {
  for (const th of THEMES) {
    for (const g of GROUP_IDS) {
      assert.ok(R.themeTopics(th.id, g).length >= 3, `${th.id}/${g} has at least 3 topics in the group's track`);
      for (const uid of UIDS) {
        const qs = P.buildPaper("2026-W50", th.id, g, th.count, uid);
        assert.equal(qs.length, th.count, `${th.id}/${g}/${uid} full paper`);
        const keys = new Set(qs.map((q) => `${q.passage ?? ""}|${q.stem}|${[...q.options].sort().join("|")}|${JSON.stringify(q.table?.rows ?? "")}`));
        assert.equal(keys.size, qs.length, `${th.id}/${g} no repeated question`);
        for (const q of qs) {
          assert.equal(q.options.length, 4, `${q.topic} has 4 options`);
          assert.equal(new Set(q.options).size, 4, `${q.topic} options distinct`);
          assert.ok(Number.isInteger(q.answer) && q.answer >= 0 && q.answer < 4, `${q.topic} answer index`);
          assert.ok(!/undefined|NaN/.test(q.stem + q.options.join(" ")), `${q.topic} clean text`);
        }
      }
    }
  }
});

/** What Firestore refuses: undefined anywhere, an array directly inside an array. */
function firestoreProblems(v, path = "doc", out = []) {
  if (v === undefined) out.push(`${path} is undefined`);
  else if (Array.isArray(v)) v.forEach((x, i) => { if (Array.isArray(x)) out.push(`${path}[${i}] is an array inside an array`); firestoreProblems(x, `${path}[${i}]`, out); });
  else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) firestoreProblems(x, `${path}.${k}`, out);
  return out;
}

test("every paper can be saved on the entry in Firestore and reads back the same (Start failed: passage undefined, table rows nested)", () => {
  for (const th of THEMES) {
    for (const g of GROUP_IDS) {
      const qs = P.buildPaper("2026-W51", th.id, g, th.count, UIDS[0]);
      const stored = P.toStored(qs);
      assert.deepEqual(firestoreProblems(stored, `${th.id}/${g}`), [], `${th.id}/${g} saves`);
      assert.deepEqual(P.fromStored(stored), JSON.parse(JSON.stringify(qs)), `${th.id}/${g} reads back the same paper`);
    }
  }
  // A data-table question survives the trip with its rows intact.
  const di = P.buildPaper("2026-W51", "data-detective", "t4", 20, UIDS[1]).find((q) => q.table);
  assert.ok(di, "data-detective has a table question");
  assert.deepEqual(P.fromStored(P.toStored([di]))[0].table.rows, di.table.rows);
});

test("overlapping(): two scheduled weeks open at once are caught; drafts, cancelled, itself and back-to-back weeks aren't", () => {
  const H = 3_600_000, D = 24 * H;
  const w51 = { id: "2026-W51", status: "scheduled", opensAt: 0, closesAt: 11 * D }; // stretched into the next week
  const w52 = { id: "2026-W52", status: "scheduled", opensAt: 5 * D, closesAt: 11 * D };
  const w53 = { id: "2026-W53", status: "scheduled", opensAt: 11 * D, closesAt: 18 * D }; // opens as W51 closes
  assert.deepEqual(R.overlapping(w51, [w51, w52, w53]).map((c) => c.id), ["2026-W52"], "W51 clashes with W52 only - not itself, not the week after");
  assert.deepEqual(R.overlapping(w52, [w51, { ...w53 }]).map((c) => c.id), ["2026-W51"]);
  assert.deepEqual(R.overlapping(w51, [{ ...w52, status: "draft" }, { ...w52, id: "x", status: "cancelled" }]), [], "drafts and cancelled weeks don't count");
  assert.deepEqual(R.overlapping({ opensAt: NaN, closesAt: 5 * D }, [w52]), [], "no times yet - nothing to compare");
});

test("papers are deterministic per student, the same blueprint for the group, different questions for different students", () => {
  const a1 = P.buildPaper("2026-W50", "maths-sprint", "t2", 20, UIDS[0]);
  const a2 = P.buildPaper("2026-W50", "maths-sprint", "t2", 20, UIDS[0]);
  assert.deepEqual(a1, a2, "same student, same paper (a resumed attempt sees the same questions)");
  const b = P.buildPaper("2026-W50", "maths-sprint", "t2", 20, UIDS[1]);
  assert.deepEqual(a1.map((q) => [q.topic, q.level]), b.map((q) => [q.topic, q.level]), "same topics and levels for everyone in the group");
  const same = a1.filter((q, i) => q.stem === b[i].stem && q.options.join() === b[i].options.join()).length;
  assert.ok(same <= 2, `two students share at most a couple of identical questions (got ${same})`);
  const other = P.blueprint("2026-W51", "maths-sprint", "t2", 20);
  assert.notDeepEqual(other, P.blueprint("2026-W50", "maths-sprint", "t2", 20), "a different week shuffles differently");
});

test("levels rise through the paper and stay inside each group's Aptitude Lab range", () => {
  for (const th of THEMES) for (const g of GROUP_IDS) {
    const plan = P.blueprint("2026-W50", th.id, g, th.count);
    for (let i = 1; i < plan.length; i++) assert.ok(plan[i].level >= plan[i - 1].level, `${th.id}/${g} easier first`);
    const ranges = Object.fromEntries(R.themeTopics(th.id, g).map((t) => [t.id, t]));
    for (const s of plan) assert.ok(s.level >= ranges[s.topic].min && s.level <= ranges[s.topic].max, `${th.id}/${g}/${s.topic} level in range`);
  }
  // Class 6-8 never gets a topic outside its own track.
  for (const q of P.buildPaper("2026-W50", "money-maths", "t1", 15, UIDS[0])) assert.notEqual(q.topic, "q-interest");
});

test("the browser never gets answers or solutions; grading cleans whatever it is sent", () => {
  const qs = P.buildPaper("2026-W50", "logic-lock", "t3", 20, UIDS[2]);
  const pub = P.publicPaper(qs);
  for (const q of pub) { assert.equal("answer" in q, false); assert.equal("solution" in q, false); }
  const right = qs.map((q) => q.answer);
  assert.equal(P.grade(qs, right).correct, 20);
  const g = P.grade(qs, [right[0], 9, -1, "2", 1.5, null, ...right.slice(6)]);
  assert.deepEqual(g.picks.slice(1, 6), [null, null, null, null, null], "bad values become skipped");
  assert.equal(g.correct, 1 + 14);
  assert.equal(P.grade(qs, "nonsense").answered, 0);
  assert.deepEqual(P.cleanSecs([5, -3, "x", 99999], 4), [5, 0, 0, 3600]);
});

test("ranking: more right answers, then less time, then the earlier finish; the board keeps the top 100", () => {
  const rows = [
    { uid: "a", name: "A", cls: "Class 8", correct: 15, timeMs: 600_000, at: 3 },
    { uid: "b", name: "B", cls: "Class 8", correct: 17, timeMs: 900_000, at: 2 },
    { uid: "c", name: "C", cls: "Class 8", correct: 15, timeMs: 500_000, at: 4 },
    { uid: "d", name: "D", cls: "Class 8", correct: 15, timeMs: 500_000, at: 1 },
  ];
  assert.deepEqual([...rows].sort(R.byRank).map((r) => r.uid), ["b", "d", "c", "a"]);
  let top = [];
  for (let i = 0; i < 150; i++) top = R.insertRow(top, { uid: `u${i}`, name: "X", cls: "C", correct: i % 21, timeMs: 1000 + i, at: i });
  assert.equal(top.length, 100);
  assert.equal(top[0].correct, 20);
  top = R.insertRow(top, { uid: top[50].uid, name: "X", cls: "C", correct: 20, timeMs: 1, at: 999 });
  assert.equal(top.filter((r) => r.uid === top[0].uid).length, 1, "a student appears once");
  assert.equal(R.betterThan({ 10: 3, 14: 1, 18: 1 }, 14), 75);
  assert.equal(R.betterThan({ 14: 1 }, 14), 100);
});

test("winners: only entries in on time and not disqualified, per group", () => {
  const e = (uid, group, status, correct, timeMs) => ({ uid, group, status, name: uid, cls: "Class 7", correct, timeMs, at: 1 });
  const w = R.pickWinners([e("x", "t1", "disqualified", 20, 1), e("y", "t1", "late", 20, 1), e("z", "t1", "submitted", 12, 9), e("q", "t1", "submitted", 12, 5), e("r", "t2", "submitted", 3, 1)], ["t1", "t2", "t3"], 1);
  assert.equal(w.t1[0].uid, "q");
  assert.equal(w.t2[0].uid, "r");
  assert.deepEqual(w.t3, []);
});

test("fairness flags", () => {
  const base = { count: 20, answered: 20, correct: 18, timeMs: 20 * 60_000, away: 0, late: false, accountCreatedAt: 1, opensAt: 100 };
  assert.deepEqual(R.entryFlags(base), []);
  assert.deepEqual(R.entryFlags({ ...base, timeMs: 20 * 3000 }), ["fast"]);
  assert.deepEqual(R.entryFlags({ ...base, correct: 5, timeMs: 20 * 3000 }), [], "fast guessing isn't suspicious");
  assert.deepEqual(R.entryFlags({ ...base, away: 3, late: true, accountCreatedAt: 200 }), ["late", "away", "new_account"]);
  const cross = R.crossFlags([{ id: "1", device: "d1", ipHash: "n1" }, { id: "2", device: "d1", ipHash: "n2" }, { id: "3", device: "d3", ipHash: "n2" }, { id: "4", device: "", ipHash: "" }]);
  assert.deepEqual(cross.get("1"), ["same_device"]);
  assert.deepEqual(cross.get("2"), ["same_device", "same_network"]);
  assert.deepEqual(cross.get("3"), ["same_network"]);
  assert.equal(cross.has("4"), false);
});

test("names on the board, groups, eligibility", () => {
  assert.equal(R.displayName("aarav kumar SHARMA"), "Aarav S.");
  assert.equal(R.displayName("  priya  "), "Priya");
  assert.equal(R.displayName(""), "Student");
  assert.equal(R.displayName("x@y.com 123"), "X Y.");
  assert.equal(R.groupFor("class_7"), "t1");
  assert.equal(R.groupFor("class_9_10"), "t2");
  assert.equal(R.groupFor("class_11_12"), "t3");
  assert.equal(R.groupFor("graduate"), "t4");
  assert.equal(R.groupFor("experienced_professional"), null);
  assert.equal(R.groupFor(""), null);
  assert.equal(R.needsGuardian("t3"), true);
  assert.equal(R.needsGuardian("t4"), false);
  assert.equal(GROUPS.length, 4);
});

test("the week in IST: ids, Monday start, default window, phases", () => {
  // Wednesday 9 Dec 2026, 15:00 IST.
  const wed = Date.UTC(2026, 11, 9, 9, 30);
  assert.equal(R.weekIdOf(wed), "2026-W50");
  const mon = R.weekStartIst(wed);
  assert.equal(new Date(mon + R.IST_MS).toISOString(), "2026-12-07T00:00:00.000Z", "Monday 00:00 IST");
  // Sunday 23:30 IST is still the same week; Monday 00:30 IST is the next.
  assert.equal(R.weekIdOf(Date.UTC(2026, 11, 13, 18, 0)), "2026-W50");
  assert.equal(R.weekIdOf(Date.UTC(2026, 11, 13, 19, 0)), "2026-W51");
  assert.equal(R.weekIdOf(Date.UTC(2026, 0, 1, 6, 0)), "2026-W01");
  assert.equal(R.weekIdOf(Date.UTC(2027, 0, 1, 6, 0)), "2026-W53");
  const w = R.defaultWindow(mon);
  assert.equal(new Date(w.opensAt + R.IST_MS).toISOString(), "2026-12-07T10:00:00.000Z", "opens Monday 10:00 IST");
  assert.equal(new Date(w.closesAt + R.IST_MS).toISOString(), "2026-12-13T20:00:00.000Z", "closes Sunday 20:00 IST");
  const c = { status: "scheduled", ...w };
  assert.equal(R.phaseOf(c, w.opensAt - 1), "upcoming");
  assert.equal(R.phaseOf(c, w.opensAt), "live");
  assert.equal(R.phaseOf(c, w.closesAt), "closed");
  assert.equal(R.phaseOf({ ...c, results: { publishedAt: 1, by: "a", winners: {} } }, w.closesAt), "results");
  assert.equal(R.phaseOf({ ...c, status: "draft" }, w.opensAt), "draft");
  assert.equal(R.deadlineFor({ minutes: 20, closesAt: w.closesAt }, w.closesAt - 5 * 60_000), w.closesAt, "a late start ends at the close");
});

test("the routes need a signed-in user (students) or an admin", async () => {
  process.env.FIREBASE_PROJECT_ID = "demo-onegrasp";
  process.env.FIREBASE_CLIENT_EMAIL = "test@demo-onegrasp.iam.gserviceaccount.com";
  process.env.FIREBASE_PRIVATE_KEY = "not-a-real-key";
  const student = await import("../../app/api/championship/route.ts");
  const admin = await import("../../app/api/admin/championship/route.ts");
  const req = (url, body) => new Request(`https://test.local${url}`, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {});
  assert.equal((await student.GET(req("/api/championship"))).status, 401);
  assert.equal((await student.POST(req("/api/championship", { action: "start", id: "2026-W50", consent: true }))).status, 401);
  assert.equal((await admin.GET(req("/api/admin/championship"))).status, 401);
  assert.equal((await admin.POST(req("/api/admin/championship", { action: "publish", id: "2026-W50" }))).status, 401);
});

test("the public rules and the privacy policy say what the code does", async () => {
  const { CHAMPIONSHIP_RULES, PRIVACY, TERMS } = await import("../../lib/seo/legal.ts");
  const text = (b) => JSON.stringify(b);
  const rules = text(CHAMPIONSHIP_RULES);
  for (const s of ["free", "One account per person", "parent's or guardian's permission", "90 seconds", "less time", "first letter of your last name", "same device or network"]) assert.ok(rules.includes(s), `rules say: ${s}`);
  assert.equal(R.GRACE_MS, 90_000, "the 90 seconds in the rules");
  assert.ok(text(PRIVACY).includes("Weekly Championship") && text(PRIVACY).includes("hashed"), "privacy covers what the championship collects");
  // The camera: required, never recorded - only the off/covered count is sent (components/championship/camera.tsx).
  assert.ok(rules.includes("camera must be on") && rules.includes("Nothing is recorded or sent"), "rules explain the camera");
  assert.ok(text(PRIVACY).includes("camera went off") && text(PRIVACY).includes("never recorded or sent"), "privacy explains the camera count");
  assert.deepEqual(R.entryFlags({ count: 20, answered: 10, correct: 5, timeMs: 600_000, away: 0, camOff: 2, late: false, opensAt: 0 }), ["camera"], "camera off -> flag");
  assert.deepEqual(R.entryFlags({ count: 20, answered: 10, correct: 5, timeMs: 600_000, away: 0, camOff: 0, late: false, opensAt: 0 }), [], "camera stayed on -> no flag");
  assert.ok(R.FLAG_TEXT.camera, "the admin sees what the camera flag means");
  assert.ok(text(TERMS).includes("/championship/rules"));
  const sitemap = (await import("../../app/sitemap.ts")).default();
  assert.ok(sitemap.some((u) => u.url.endsWith("/championship/rules")));
});

test("a year can be planned: 52 consecutive weeks, Monday to Sunday IST, across the new year", () => {
  const now = Date.UTC(2026, 11, 9, 9, 30); // Wed 9 Dec 2026 - this week's window has begun, so it starts next week
  const plan = R.planWindows(now, 52);
  assert.equal(plan.length, 52);
  assert.equal(new Set(plan.map((w) => w.id)).size, 52, "52 different weeks");
  assert.equal(plan[0].id, "2026-W51");
  assert.ok(plan.some((w) => w.id === "2026-W53") && plan.some((w) => w.id === "2027-W01"), "crosses 2026's 53rd week into 2027");
  for (let i = 0; i < plan.length; i++) {
    assert.equal(new Date(plan[i].opensAt + R.IST_MS).getUTCDay(), 1, "opens on a Monday (IST)");
    assert.equal(new Date(plan[i].closesAt + R.IST_MS).getUTCDay(), 0, "closes on a Sunday (IST)");
    assert.equal(R.weekIdOf(plan[i].opensAt), plan[i].id, "id matches its own week");
    if (i) assert.equal(plan[i].opensAt - plan[i - 1].opensAt, 7 * 86_400_000);
  }
  // Before Monday 10:00 IST, this week is still plannable.
  assert.equal(R.planWindows(Date.UTC(2026, 11, 7, 2, 0), 1)[0].id, "2026-W50");
  // A year of themes: no theme twice within any eight weeks in a row.
  const themes = [];
  for (let i = 0; i < 52; i++) themes.push(R.nextTheme([...themes].reverse()));
  for (let i = 0; i + 8 <= themes.length; i++) assert.equal(new Set(themes.slice(i, i + 8)).size, 8, `weeks ${i + 1}-${i + 8}`);
});

test("prize settings: switches default on, the prize is checked", () => {
  assert.deepEqual(R.cleanSettings({ prize: 3000, winners: 1 }), { showPrize: true, showStrip: true, prize: 3000, winners: 1 });
  assert.deepEqual(R.cleanSettings({ showPrize: false, showStrip: false, prize: "5000", winners: 3 }), { showPrize: false, showStrip: false, prize: 5000, winners: 3 });
  assert.match(R.cleanSettings({ prize: -1, winners: 1 }), /prize/);
  assert.match(R.cleanSettings({ prize: 100, winners: 0 }), /winners/);
  assert.equal(R.DEFAULT_SETTINGS.prize, 3000);
});

test("themes rotate through all eight before repeating; settings are checked", () => {
  const seen = [];
  for (let i = 0; i < 8; i++) seen.unshift(R.nextTheme(seen));
  assert.equal(new Set(seen).size, 8);
  assert.equal(R.nextTheme(seen), seen[seen.length - 1], "then the one used longest ago");
  const ok = { theme: "maths-sprint", title: "Maths Sprint", opensAt: 0, closesAt: 7 * 86_400_000 - 1, count: 20, minutes: 20, groups: ["t1"], prize: 3000, winners: 1 };
  assert.equal(R.settingsProblem(ok), null);
  assert.match(R.settingsProblem({ ...ok, theme: "nope" }), /theme/);
  assert.match(R.settingsProblem({ ...ok, groups: ["t9"] }), /group/);
  assert.match(R.settingsProblem({ ...ok, closesAt: 10 }), /hour/);
  assert.match(R.settingsProblem({ ...ok, count: 99 }), /questions/);
});
