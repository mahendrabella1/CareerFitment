"use client";
/**
 * /account/championship - the Weekly Championship for students
 * (lib/championship). One page: this week's challenge (start, resume, your
 * result), the live leaderboard of each class group, what to practise, the
 * rules, and past weeks' winners. The test itself (ChampRunner) runs on the
 * server's clock: the deadline comes from the server, answers are scored there,
 * and the paper reaches this browser without its answers.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Icon } from "@/app/Icons";
import { apiFetch } from "@/lib/institution/client";
import { useAuth } from "@/lib/auth/AuthProvider";
import { scopedKey } from "@/lib/progress/userStorage";
import { SECTION_LABEL, type Question, type Section } from "@/lib/aptitude/core";
import { CoursePlayerShell } from "@/components/course/CoursePlayerShell";
import { APT_CSS, QuestionView, Review, type Logged } from "@/components/aptitude/AptParts";
import { GROUPS, clock, groupById, istText, practiceTopics, rupees, themeById, type GroupId } from "@/lib/championship/rules";
import type { BoardView, StudentView } from "@/lib/championship/server";
import type { PublicQuestion } from "@/lib/championship/paper";
import { CameraCheck, CamSupervision, useCamera, type Camera } from "./camera";

export const CHAMP_ACCENT = "#b45309";

type Run = { id: string; title: string; questions: PublicQuestion[]; deadline: number; skew: number };
interface SubmitResult { status: "submitted" | "late"; correct: number; answered: number; count: number; timeMs: number; rank: number | null; betterThan: number | null }

/** "2 days 4 h", "3 h 12 min", "12:30". */
export function until(ms: number): string {
  if (ms <= 0) return "0:00";
  const m = Math.floor(ms / 60_000), h = Math.floor(m / 60), d = Math.floor(h / 24);
  if (d >= 1) return `${d} day${d === 1 ? "" : "s"} ${h % 24} h`;
  if (h >= 1) return `${h} h ${m % 60} min`;
  return clock(ms);
}

export const prizeLine = (c: { prize: number; winners: number }) =>
  c.prize > 0 ? (c.winners === 1 ? `${rupees(c.prize)} for the winner of each class group` : `${rupees(c.prize)} each for the top ${c.winners} in each class group`) : "";

const groupsText = (gs: GroupId[]) => (gs.length === GROUPS.length ? "Class 6 to undergraduate" : gs.map((g) => groupById(g)?.classes).join(", "));
const dateRange = (a: number, b: number) => `${new Date(a).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short" })} – ${new Date(b).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" })}`;

/**
 * A random code for this device, kept in its own browser - deliberately the
 * same for every account on it (not scopedKey()), so the admin can see two
 * accounts entering from one device. It identifies nothing else.
 */
function deviceId(): string {
  try {
    const k = "onegrasp.device.v1";
    let v = localStorage.getItem(k);
    if (!v || !/^[a-f0-9]{24}$/.test(v)) {
      v = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("");
      localStorage.setItem(k, v);
    }
    return v;
  } catch {
    return "";
  }
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <CoursePlayerShell accent={CHAMP_ACCENT} banner={{ title: "Weekly Championship", icon: "trophy", backHref: "/account", backLabel: "Dashboard" }}>
      <style dangerouslySetInnerHTML={{ __html: APT_CSS + CH_CSS }} />
      <div className="fp ap ch" style={{ ["--accent" as string]: CHAMP_ACCENT }}>{children}</div>
    </CoursePlayerShell>
  );
}

export function ChampionshipPage() {
  const [view, setView] = useState<StudentView | null>(null);
  const [err, setErr] = useState("");
  const [tab, setTab] = useState<GroupId | null>(null);
  const [run, setRun] = useState<Run | null>(null);
  const [justDone, setJustDone] = useState<SubmitResult | null>(null);
  const [, setTick] = useState(0);
  const skew = useRef(0);
  const loadedAt = useRef(0);
  // Firebase restores the sign-in a moment after the page opens (always, in a
  // new tab from the dashboard) - ask the server only once it has.
  const { user, loading: authLoading } = useAuth();
  const uid = user?.uid ?? null;
  // Required camera, never recorded (./camera.tsx) - on from Start to Submit.
  const cam = useCamera();

  const load = useCallback(async (g?: GroupId | null) => {
    try {
      const v = await apiFetch<StudentView>(`/api/championship${g ? `?group=${g}` : ""}`);
      skew.current = v.now - Date.now();
      loadedAt.current = Date.now();
      setView(v);
      setErr("");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Couldn't load the championship.");
    }
  }, []);
  useEffect(() => { if (uid) void load(); }, [load, uid]);
  useEffect(() => { const t = window.setInterval(() => setTick((n) => n + 1), 1000); return () => window.clearInterval(t); }, []);
  // The leaderboard moves as people finish: refresh when this tab is shown again (at most every 30 s).
  useEffect(() => {
    const onShow = () => { if (uid && document.visibilityState === "visible" && !run && Date.now() - loadedAt.current > 30_000) void load(tab); };
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, [load, run, tab, uid]);

  if (run) {
    return (
      <Shell>
        <ChampRunner run={run} cam={cam} onDone={(r) => { cam.watch(false); cam.stop(); setRun(null); setJustDone(r); window.scrollTo({ top: 0 }); void load(tab); }} />
      </Shell>
    );
  }
  if (!authLoading && !uid) return <Shell><p className="ch-err">Please sign in to take part. <Link className="fp-link" href="/signin">Sign in</Link></p></Shell>;
  if (!view) return <Shell>{err ? <p className="ch-err">{err} <button className="fp-link" onClick={() => void load()}>Try again</button></p> : <p className="fp-muted">Loading the championship…</p>}</Shell>;

  const now = Date.now() + skew.current;
  const c = view.current;
  const myGroup = view.me.group;
  const theme = c ? themeById(c.theme) : null;
  const inMyGroup = !!(c && myGroup && c.groups.includes(myGroup));
  const phase = c ? (c.phase === "upcoming" && now >= c.opensAt ? "live" : c.phase === "live" && now >= c.closesAt ? "closed" : c.phase) : null;
  const e = view.entry;

  return (
    <Shell>
      <section className="ch-hero">
        <div className="ch-hero-main">
          <span className="ch-kick"><Icon name="trophy" size={15} stroke={2} /> Weekly Championship{c ? ` · ${c.id.replace("-W", " · week ")}` : ""}</span>
          {!c ? (
            <>
              <h1>The next championship is being set up</h1>
              <p className="ch-lead">Every week there&apos;s a new challenge - maths, reasoning, English or a mix - with a leaderboard for each class group{view.settings.showPrize ? " and a prize for the winners" : ""}. Check back soon, and keep practising in the Aptitude Lab.</p>
              <div className="ch-cta"><Link href="/account/aptitude" className="fp-btn fp-btn-pri">Practise in the Aptitude Lab</Link></div>
            </>
          ) : (
            <>
              <h1>{c.title}</h1>
              <p className="ch-lead">{theme?.tagline} {theme?.about}</p>
              {c.note && <p className="ch-note">{c.note}</p>}
              <ul className="ch-facts">
                {prizeLine(c) && <li><Icon name="award" size={16} stroke={2} /><span><b>{prizeLine(c)}</b></span></li>}
                <li><Icon name="clock" size={16} stroke={2} /><span>{c.count} questions · {c.minutes} minutes · one attempt</span></li>
                <li><Icon name="users" size={16} stroke={2} /><span>{groupsText(c.groups)} - each group has its own leaderboard</span></li>
                <li><Icon name="calendar" size={16} stroke={2} /><span>{phase === "upcoming" ? `Opens ${istText(c.opensAt)} (IST)` : `Open ${istText(c.opensAt)} to ${istText(c.closesAt)} (IST)`}</span></li>
              </ul>
            </>
          )}
        </div>
        {c && (
          <div className="ch-hero-side">
            <StatusBox view={view} now={now} phase={phase!} inMyGroup={inMyGroup} justDone={justDone} cam={cam}
              onRun={(r) => { setJustDone(null); cam.watch(true); setRun(r); window.scrollTo({ top: 0 }); }} skew={skew.current} />
          </div>
        )}
      </section>

      {c && phase === "results" && c.winnersList && (
        <section className="fp-sec">
          <div className="fp-sec-h"><div><h2>This week&apos;s winners</h2><p>Checked by the OneGrasp team.{view.settings.showPrize ? " Prizes are paid after each winner's details are confirmed." : ""}</p></div></div>
          <Winners c={c} />
        </section>
      )}

      {c && e?.review && <AnswersReview review={e.review} />}

      {c && view.board && (phase === "live" || phase === "closed" || phase === "results") && (
        <section className="fp-sec" id="leaderboard">
          <div className="fp-sec-h">
            <div>
              <h2>Leaderboard</h2>
              <p>{phase === "live" ? "Live - it updates as students finish. Most right answers first; ties go to the faster time." : phase === "closed" ? "Final scores, being checked before the results are published." : "Final."}</p>
            </div>
            {c.groups.length > 1 && (
              <div className="ap-seg" role="tablist" aria-label="Class group">
                {c.groups.map((g) => (
                  <button key={g} role="tab" aria-selected={view.board!.group === g} className={view.board!.group === g ? "is-on" : ""}
                    onClick={() => { setTab(g); void load(g); }}>{groupById(g)?.classes}{g === myGroup ? " (you)" : ""}</button>
                ))}
              </div>
            )}
          </div>
          <Leaderboard board={view.board} />
        </section>
      )}

      {c && myGroup && (phase === "upcoming" || phase === "live") && (
        <section className="fp-sec">
          <div className="fp-sec-h"><div><h2>Practise for it</h2><p>This week&apos;s paper draws on these Aptitude Lab topics for your class - each has a concept card and endless practice.</p></div></div>
          <div className="ch-topics">
            {practiceTopics(c.theme, myGroup).map((t) => <Link key={t.id} href={t.href} className="ch-topic">{t.title} <Icon name="arrowRight" size={13} stroke={2} /></Link>)}
          </div>
        </section>
      )}

      {view.next && c?.id !== view.next.id && (
        <p className="ch-next"><Icon name="calendar" size={16} stroke={2} /><span>Next: <b>{view.next.title}</b> opens {istText(view.next.opensAt)} (IST){view.next.prize ? ` · ${rupees(view.next.prize)} prize` : ""}.</span></p>
      )}

      <section className="fp-sec">
        <div className="fp-sec-h"><div><h2>How it works</h2><p>Free for every OneGrasp student. <a href="/championship/rules" target="_blank" rel="noopener" className="fp-link">Read the full rules</a></p></div></div>
        <div className="ch-rules">
          <div><b>A new challenge every week</b><p>Maths, logic, English, money maths, puzzles, data - a different theme each week, at the level of your own class.</p></div>
          <div><b>Your own questions</b><p>Everyone in your group gets the same topics at the same levels, but your numbers are your own - so sharing answers doesn&apos;t help.</p></div>
          <div><b>One attempt, on the clock</b><p>The timer starts when you press Start and keeps running on our server, even if you close the page. No marks are lost for a wrong answer.</p></div>
          <div><b>Fair winners</b><p>Most right answers wins; a tie goes to the faster time. Your camera stays on while you take it - nothing is recorded. {view.settings.showPrize ? "We check every winner before the prize is paid - for students under 18, to a parent or guardian." : "We check the top entries before the results are published."}</p></div>
        </div>
      </section>

      {view.past.length > 0 && (
        <section className="fp-sec">
          <div className="fp-sec-h"><div><h2>Past weeks</h2><p>Winners and your own scores.</p></div></div>
          <div className="ch-past">
            {view.past.map((p) => (
              <div key={p.id} className="ch-card">
                <span className="fp-kicker">{dateRange(p.opensAt, p.closesAt)}</span>
                <b>{p.title}</b>
                {p.mine && <small className="ch-mine">You: {p.mine.status === "submitted" ? `${p.mine.correct}/${p.mine.count}` : p.mine.status === "disqualified" ? "removed" : p.mine.status === "late" ? "not ranked (late)" : "not finished"}</small>}
                {p.winnersList ? <Winners c={p} compact /> : <small className="fp-muted">Results coming soon.</small>}
              </div>
            ))}
          </div>
        </section>
      )}
    </Shell>
  );
}

// ------------------------------------------------------------------ the box beside the title: start, resume, result

function StatusBox({ view, now, phase, inMyGroup, justDone, onRun, skew, cam }: {
  view: StudentView; now: number; phase: string; inMyGroup: boolean; justDone: SubmitResult | null; onRun: (r: Run) => void; skew: number; cam: Camera;
}) {
  const camOn = cam.state === "on";
  const c = view.current!;
  const e = view.entry;
  const [open, setOpen] = useState(false);
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const start = async () => {
    setBusy(true); setErr("");
    try {
      const r = await apiFetch<{ startedAt: number; deadline: number; now: number; questions: PublicQuestion[] }>("/api/championship", {
        method: "POST", body: JSON.stringify({ action: "start", id: c.id, consent: agree, device: deviceId() }),
      });
      onRun({ id: c.id, title: c.title, questions: r.questions, deadline: r.deadline, skew: r.now - Date.now() });
    } catch (x) {
      setErr(x instanceof Error ? x.message : "Couldn't start - please try again.");
      setBusy(false);
    }
  };

  if (e && e.status === "started" && e.questions) {
    return (
      <div className="ch-box">
        <span className="fp-kicker">In progress</span>
        <b className="ch-big">{until(e.deadline - now)}</b>
        <small>left on your paper. The timer kept running while you were away.</small>
        <CameraCheck cam={cam} />
        <button className="fp-btn fp-btn-pri" disabled={!camOn} onClick={() => onRun({ id: c.id, title: c.title, questions: e.questions!, deadline: e.deadline, skew })}>Carry on <Icon name="arrowRight" size={15} stroke={2} /></button>
      </div>
    );
  }
  if (e && e.status !== "started") {
    const r = justDone && e.status === "submitted" ? { ...e, rank: justDone.rank ?? e.rank, betterThan: justDone.betterThan ?? e.betterThan } : e;
    return (
      <div className="ch-box">
        <span className="fp-kicker">{justDone ? "Your answers are in" : "Your result"}</span>
        {r.status === "submitted" && (
          <>
            <div className="ch-score"><b>{r.correct}</b><span>/ {r.count}</span></div>
            <small>in {clock(r.timeMs ?? 0)}{r.rank ? ` · rank ${r.rank} in your group${phase === "live" ? " so far" : ""}` : ""}{r.betterThan !== null && r.betterThan !== undefined ? ` · better than ${r.betterThan}% of entrants` : ""}</small>
            <small className="fp-muted">{phase === "live" ? `Results are announced after it closes on ${istText(c.closesAt)}.` : phase === "closed" ? "Scores are being checked - results soon." : ""}</small>
          </>
        )}
        {r.status === "late" && <small>Your answers arrived after the time ran out, so they aren&apos;t ranked this week. Next week, submit before the clock reaches zero - it submits by itself at 0:00 if the page is open.</small>}
        {r.status === "expired" && <small>The time ran out before your answers were sent, so there&apos;s no score this week. Look out for next week&apos;s challenge.</small>}
        {r.status === "disqualified" && <small>This entry was removed from the leaderboard after a fairness check. If you think that&apos;s a mistake, write to support@onegrasp.com.</small>}
      </div>
    );
  }
  if (phase === "upcoming") {
    return (
      <div className="ch-box">
        <span className="fp-kicker">Opens in</span>
        <b className="ch-big">{until(c.opensAt - now)}</b>
        <small>{istText(c.opensAt)} (IST). Practise the topics below until then.</small>
      </div>
    );
  }
  if (phase !== "live") {
    return (
      <div className="ch-box">
        <span className="fp-kicker">{phase === "results" ? "Results are out" : "Closed"}</span>
        <small>{phase === "results" ? "See the winners below." : `It closed on ${istText(c.closesAt)}. The results are being checked.`}{view.next ? ` Next up: ${view.next.title}, opening ${istText(view.next.opensAt)}.` : ""}</small>
      </div>
    );
  }
  if (!view.me.group) return <div className="ch-box"><span className="fp-kicker">Open now</span><small>{view.me.why}</small></div>;
  if (!inMyGroup) return <div className="ch-box"><span className="fp-kicker">Open now</span><small>This week&apos;s championship is for {groupsText(c.groups)}. Yours will come round soon.</small></div>;
  if (!view.me.hasName) return <div className="ch-box"><span className="fp-kicker">Open now</span><small>Add your full name to your profile first - winners are checked by name.</small></div>;

  const left = c.closesAt - now;
  const short = left < c.minutes * 60_000;
  return (
    <div className="ch-box">
      <span className="fp-kicker">Open now · closes in {until(left)}</span>
      {!open ? (
        <>
          <b className="ch-big-t">Ready when you are</b>
          <small>{c.count} questions in {c.minutes} minutes. Find a quiet {c.minutes + 5} minutes before you start.</small>
          <button className="fp-btn fp-btn-pri" onClick={() => setOpen(true)}>Take part <Icon name="arrowRight" size={15} stroke={2} /></button>
        </>
      ) : (
        <div className="ch-start">
          <b>Before you start</b>
          <ul>
            <li>{short ? `Only ${until(left)} is left before it closes, so you'll have that long, not ${c.minutes} minutes.` : `You'll have ${c.minutes} minutes for ${c.count} questions.`} The timer starts now and keeps running even if you close the page.</li>
            <li>One attempt. No marks lost for wrong answers.</li>
            <li>Work on your own - no help from others, no calculator, no other tabs. Entries that look unfair are removed and can&apos;t win.</li>
            <li>Your camera stays on for the whole test, with your face in view. Nothing is recorded or sent - if it goes off or is covered, that&apos;s noted on your entry.</li>
          </ul>
          <CameraCheck cam={cam} />
          <label className="ch-agree">
            <input type="checkbox" checked={agree} onChange={(x) => setAgree(x.target.checked)} />
            <span>{view.me.guardian ? "My parent or guardian knows I'm taking part and agrees to the " : "I've read the "}<a href="/championship/rules" target="_blank" rel="noopener">rules</a>{view.me.guardian ? "." : " and will take part fairly."}</span>
          </label>
          <button className="fp-btn fp-btn-pri" disabled={!agree || !camOn || busy} onClick={() => void start()}>{busy ? "Starting…" : "Start - the timer begins now"}</button>
          {!camOn && <small className="fp-muted">Turn on your camera to start.</small>}
          {err && <p className="ch-err">{err}</p>}
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ leaderboard, winners, answers

function Leaderboard({ board }: { board: BoardView }) {
  const [all, setAll] = useState(false);
  const meAt = board.rows.findIndex((r) => r.me);
  const rows = all ? board.rows : board.rows.slice(0, 20);
  const meBelow = !all && meAt >= 20 ? board.rows[meAt] : null;
  if (!board.rows.length) return <p className="fp-muted ch-empty">No one in {groupById(board.group)?.classes} has finished yet - be the first.</p>;
  return (
    <>
      <table className="ap-tbl ch-tbl">
        <caption className="ch-cap">{groupById(board.group)?.label} · {groupById(board.group)?.classes} · {board.n} finished{board.n > board.rows.length ? ` (top ${board.rows.length} shown)` : ""}</caption>
        <thead><tr><th scope="col" className="n">Rank</th><th scope="col">Name</th><th scope="col" className="hide-sm">Class</th><th scope="col" className="n">Score</th><th scope="col" className="n">Time</th></tr></thead>
        <tbody>
          {rows.map((r) => <Row key={r.rank} r={r} />)}
          {meBelow && <><tr className="ch-gap"><td colSpan={5}>…</td></tr><Row r={meBelow} /></>}
        </tbody>
      </table>
      {board.rows.length > 20 && <button className="fp-link ch-more" onClick={() => setAll(!all)}>{all ? "Show the top 20" : `Show all ${board.rows.length}`}</button>}
    </>
  );
}

function Row({ r }: { r: BoardView["rows"][number] }) {
  return (
    <tr className={r.me ? "ch-me" : undefined} aria-current={r.me ? "true" : undefined}>
      <td className="n"><span className={r.rank <= 3 ? "ch-rank is-top" : "ch-rank"}>{r.rank}</span></td>
      <td>{r.name}{r.me ? <span className="ch-you">You</span> : null}</td>
      <td className="hide-sm">{r.cls}</td>
      <td className="n"><b>{r.correct}</b></td>
      <td className="n">{clock(r.timeMs)}</td>
    </tr>
  );
}

function Winners({ c, compact }: { c: NonNullable<StudentView["current"]>; compact?: boolean }) {
  const list = c.groups.map((g) => ({ g, ws: c.winnersList?.[g] ?? [] }));
  return (
    <div className={compact ? "ch-win is-compact" : "ch-win"}>
      {list.map(({ g, ws }) => (
        <div key={g}>
          <small>{groupById(g)?.classes}</small>
          {ws.length ? ws.map((w) => (
            <span key={w.rank} className={w.me ? "ch-w is-me" : "ch-w"}>
              {ws.length > 1 && <i>{w.rank}</i>}<b>{w.name}</b>{!compact && <> · {w.cls} · {w.correct}/{c.count} in {clock(w.timeMs)}</>}{w.me && <em> - that&apos;s you!</em>}
            </span>
          )) : <span className="fp-muted">No entries</span>}
        </div>
      ))}
    </div>
  );
}

function AnswersReview({ review }: { review: NonNullable<NonNullable<StudentView["entry"]>["review"]> }) {
  const [open, setOpen] = useState(false);
  const log: Logged[] = review.questions.map((q, i) => ({ q, choice: review.picks[i] ?? null, ok: review.picks[i] === q.answer, sec: review.secs[i] ?? 0 }));
  return (
    <section className="fp-sec">
      <div className="fp-sec-h">
        <div><h2>Your answers</h2><p>Now that it&apos;s closed: every question you had, with the worked solution.</p></div>
        <button className="fp-btn fp-btn-sm" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? "Hide" : "Show the answers"}</button>
      </div>
      {open && <Review log={log} initial="wrong" />}
    </section>
  );
}

// ------------------------------------------------------------------ the timed paper

/** `cam` = times the camera went off or was covered before a reload, so reopening the page doesn't reset it. */
interface Draft { answers: Record<string, number>; secs: Record<string, number>; away: number; cam: number }

function readDraft(key: string): Draft {
  try {
    const d = JSON.parse(localStorage.getItem(key) ?? "null") as Draft | null;
    if (d && typeof d === "object") return { answers: d.answers ?? {}, secs: d.secs ?? {}, away: Number(d.away) || 0, cam: Number(d.cam) || 0 };
  } catch { /* storage blocked or bad JSON */ }
  return { answers: {}, secs: {}, away: 0, cam: 0 };
}

function ChampRunner({ run, cam, onDone }: { run: Run; cam: Camera; onDone: (r: SubmitResult | null) => void }) {
  const draftKey = scopedKey(`onegrasp.champ.${run.id}.v1`);
  const initial = useMemo(() => readDraft(draftKey), [draftKey]);
  // QuestionView takes a full question; with reveal off it never reads answer or solution.
  const qs = useMemo(() => run.questions.map((q) => ({ ...q, answer: -1, solution: [] }) as Question), [run.questions]);
  const [cur, setCur] = useState(0);
  const [ans, setAns] = useState<Record<string, number>>(initial.answers);
  const [marked, setMarked] = useState<Set<string>>(new Set());
  const [confirm, setConfirm] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [, setTick] = useState(0);
  const ansRef = useRef(ans);
  ansRef.current = ans;
  const spent = useRef<Record<string, number>>({ ...initial.secs });
  const away = useRef(initial.away);
  // Camera off/covered: what this page counted before a reload + what it counts now (the hook's ref is stable).
  const camBase = initial.cam;
  const camNow = cam.offCount;
  const since = useRef(Date.now());
  const sent = useRef(false);
  const curRef = useRef(cur);
  curRef.current = cur;

  const left = run.deadline - (Date.now() + run.skew);
  const charge = useCallback(() => {
    const id = qs[curRef.current]?.id;
    if (id) spent.current[id] = (spent.current[id] ?? 0) + (Date.now() - since.current) / 1000;
    since.current = Date.now();
  }, [qs]);
  const save = useCallback(() => {
    try { localStorage.setItem(draftKey, JSON.stringify({ answers: ansRef.current, secs: spent.current, away: away.current, cam: camBase + camNow.current })); } catch { /* storage blocked */ }
  }, [draftKey, camBase, camNow]);
  const go = (n: number) => { charge(); setCur(Math.max(0, Math.min(qs.length - 1, n))); setConfirm(false); };

  const submit = useCallback(async () => {
    if (sent.current) return;
    sent.current = true;
    charge(); save();
    setSending(true); setError("");
    try {
      const res = await apiFetch<SubmitResult>("/api/championship", {
        method: "POST",
        body: JSON.stringify({ action: "submit", id: run.id, answers: qs.map((q) => ansRef.current[q.id] ?? null), secs: qs.map((q) => Math.round(spent.current[q.id] ?? 0)), away: away.current, camOff: camBase + camNow.current }),
      });
      try { localStorage.removeItem(draftKey); } catch { /* storage blocked */ }
      onDone(res);
    } catch (x) {
      const msg = x instanceof Error ? x.message : "Couldn't send your answers.";
      if (/already in/i.test(msg)) { onDone(null); return; }
      sent.current = false;
      setSending(false);
      setError(`${msg} Your answers are saved on this device - press Send again.`);
    }
  }, [charge, save, qs, run.id, draftKey, onDone, camBase, camNow]);
  // Keep the count in the draft as it changes (a reload mid-test keeps it).
  useEffect(() => { save(); }, [cam.state, save]);

  useEffect(() => { save(); }, [ans, save]);
  useEffect(() => {
    const t = window.setInterval(() => setTick((n) => n + 1), 1000);
    const onVis = () => { if (document.visibilityState === "hidden") { away.current += 1; charge(); save(); } };
    const warn = (ev: BeforeUnloadEvent) => { if (!sent.current) { save(); ev.preventDefault(); ev.returnValue = ""; } };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("beforeunload", warn);
    return () => { window.clearInterval(t); document.removeEventListener("visibilitychange", onVis); window.removeEventListener("beforeunload", warn); };
  }, [charge, save]);
  useEffect(() => { if (left <= 0 && !sent.current && !error) void submit(); }); // time's up - send what's there

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if ((ev.target as HTMLElement)?.closest?.("input, textarea, select") || sending || cam.state !== "on") return;
      const n = "1234".indexOf(ev.key);
      const q = qs[curRef.current];
      if (n >= 0 && q && n < q.options.length) setAns((a) => ({ ...a, [q.id]: n }));
      else if (ev.key === "ArrowRight") go(curRef.current + 1);
      else if (ev.key === "ArrowLeft") go(curRef.current - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const sections = useMemo(() => {
    const out: { section: Section; from: number; to: number }[] = [];
    qs.forEach((q, i) => { const last = out[out.length - 1]; if (last?.section === q.section) last.to = i; else out.push({ section: q.section, from: i, to: i }); });
    return out;
  }, [qs]);

  const q = qs[cur];
  const answered = Object.keys(ans).length;
  if (!q) return <p className="ch-err">This paper couldn&apos;t load - please refresh the page.</p>;
  return (
    <div className="ap-mock">
      <CamSupervision cam={cam} />
      <div className="ap-mock-bar">
        <b>{run.title}</b>
        <span className={`ap-clock${left <= 60_000 ? " is-low" : ""}`} role="timer" aria-label={`Time left ${clock(Math.max(0, left))}`}><Icon name="clock" size={15} stroke={2} /> {clock(Math.max(0, left))}</span>
        <span className="fp-muted">{answered}/{qs.length} answered{marked.size ? ` · ${marked.size} marked` : ""}</span>
        <button className="fp-btn fp-btn-pri fp-btn-sm" disabled={sending} onClick={() => (answered < qs.length ? setConfirm(true) : void submit())}>{sending ? "Sending…" : "Submit"}</button>
      </div>
      {error && (
        <div className="ap-confirm" role="alert">
          <span>{error}</span>
          <button className="fp-btn fp-btn-pri fp-btn-sm" onClick={() => { setError(""); void submit(); }}>Send again</button>
        </div>
      )}
      {confirm && !sending && (
        <div className="ap-confirm" role="alertdialog" aria-label="Submit your answers?">
          <span>{qs.length - answered} question{qs.length - answered === 1 ? " is" : "s are"} unanswered. Submit anyway? You can&apos;t come back to it.</span>
          <button className="fp-btn fp-btn-pri fp-btn-sm" onClick={() => void submit()}>Submit now</button>
          <button className="fp-btn fp-btn-sm" onClick={() => setConfirm(false)}>Keep going</button>
        </div>
      )}
      <div className="ap-mock-grid">
        <div className="ap-card">
          <span className="ap-kick">Question {cur + 1} of {qs.length} · {SECTION_LABEL[q.section]}</span>
          <QuestionView q={q} chosen={ans[q.id] ?? null} reveal={false}
            onChoose={sending ? undefined : (n) => setAns((a) => (a[q.id] === n ? Object.fromEntries(Object.entries(a).filter(([k]) => k !== q.id)) : { ...a, [q.id]: n }))} />
          <div className="ap-cta">
            <button className="fp-btn" onClick={() => go(cur - 1)} disabled={cur === 0}><Icon name="arrowLeft" size={15} stroke={2} /> Previous</button>
            <button className={`fp-btn${marked.has(q.id) ? " is-marked" : ""}`} onClick={() => setMarked((m) => { const n = new Set(m); if (n.has(q.id)) n.delete(q.id); else n.add(q.id); return n; })}>
              <Icon name="bookmark" size={15} stroke={2} /> {marked.has(q.id) ? "Marked" : "Mark for review"}
            </button>
            {cur + 1 < qs.length
              ? <button className="fp-btn fp-btn-pri" onClick={() => go(cur + 1)}>Next <Icon name="arrowRight" size={15} stroke={2} /></button>
              : <button className="fp-btn fp-btn-pri" disabled={sending} onClick={() => (answered < qs.length ? setConfirm(true) : void submit())}>Submit</button>}
          </div>
          <p className="fp-muted" style={{ fontSize: 12.5, margin: "10px 0 0" }}>Tap an option again to clear it. No marks are lost for a wrong answer. Your answers are sent by themselves when the clock reaches 0:00.</p>
        </div>
        <nav className="ap-palette" aria-label="Questions">
          {sections.map((s) => (
            <div key={`${s.section}-${s.from}`}>
              <small>{SECTION_LABEL[s.section]}</small>
              <div className="ap-pal">
                {qs.slice(s.from, s.to + 1).map((x, k) => {
                  const n = s.from + k;
                  return <button key={x.id} onClick={() => go(n)} aria-label={`Question ${n + 1}${ans[x.id] !== undefined ? ", answered" : ""}${marked.has(x.id) ? ", marked" : ""}`} aria-current={n === cur ? "step" : undefined}
                    className={`${ans[x.id] !== undefined ? "is-done" : ""}${marked.has(x.id) ? " is-marked" : ""}${n === cur ? " is-cur" : ""}`}>{n + 1}</button>;
                })}
              </div>
            </div>
          ))}
          <p className="ap-legend"><i className="is-done" /> answered <i className="is-marked" /> marked</p>
        </nav>
      </div>
    </div>
  );
}

const CH_CSS = `
.ch .ch-err{color:#b42318;font-size:14px}
.ch .ch-hero{display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:16px;align-items:start;margin:8px 0 6px}
.ch .ch-hero-main{background:#fff;border:1px solid var(--line);border-radius:12px;padding:22px 24px}
.ch .ch-kick{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--accent)}
.ch h1{font-family:Poppins,Inter,sans-serif;font-size:30px;line-height:1.15;margin:8px 0 8px;color:var(--ink)}
.ch .ch-lead{margin:0;font-size:15px;line-height:1.6;color:var(--ink2);max-width:64ch}
.ch .ch-note{margin:10px 0 0;font-size:14px;color:var(--ink2);padding:8px 12px;border-left:3px solid var(--accent);background:#fcfbf9;border-radius:0 6px 6px 0}
.ch .ch-facts{list-style:none;margin:16px 0 0;padding:0;display:grid;gap:8px}
.ch .ch-facts li{display:flex;gap:10px;align-items:flex-start;font-size:14.5px;color:var(--ink)}
.ch .ch-facts svg{flex:none;margin-top:2px;color:var(--mute)}
.ch .ch-cta{display:flex;gap:8px;flex-wrap:wrap;margin-top:16px}
.ch .ch-box{background:#fff;border:1px solid var(--line);border-radius:12px;padding:20px;display:flex;flex-direction:column;gap:8px}
.ch .ch-box>small{font-size:13.5px;line-height:1.55;color:var(--ink2)}
.ch .ch-box .fp-btn{align-self:flex-start;margin-top:6px}
.ch .ch-big{font-family:Poppins,Inter,sans-serif;font-size:30px;line-height:1.1;font-variant-numeric:tabular-nums}
.ch .ch-big-t{font-size:18px}
.ch .ch-score{display:flex;align-items:baseline;gap:4px}
.ch .ch-score b{font-family:Poppins,Inter,sans-serif;font-size:46px;line-height:1}
.ch .ch-score span{color:var(--mute);font-size:16px}
.ch .ch-start{display:grid;gap:10px}
.ch .ch-start ul{margin:0;padding-left:18px;font-size:13.5px;line-height:1.55;color:var(--ink2);display:grid;gap:4px}
.ch .ch-agree{display:flex;gap:8px;align-items:flex-start;font-size:13.5px;line-height:1.5;color:var(--ink);cursor:pointer}
.ch .ch-agree input{margin-top:3px;width:16px;height:16px;flex:none}
.ch .ch-agree a{color:var(--ink);font-weight:600}
.ch .ch-start .fp-btn{justify-self:start}
.ch .ch-start .fp-btn:disabled{opacity:.5;cursor:not-allowed}
.ch .ch-topics{display:flex;flex-wrap:wrap;gap:8px}
.ch .ch-topic{display:inline-flex;align-items:center;gap:6px;padding:7px 12px;border:1px solid var(--line);border-radius:999px;background:#fff;color:var(--ink);font-size:13.5px;text-decoration:none}
.ch .ch-topic:hover{border-color:#c9c4ba}
.ch .ch-next{display:flex;gap:8px;align-items:center;font-size:14px;color:var(--ink2);margin:4px 0 0}
.ch .ch-rules{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
.ch .ch-rules>div{background:#fff;border:1px solid var(--line);border-radius:8px;padding:14px 16px}
.ch .ch-rules b{font-size:14.5px}
.ch .ch-rules p{margin:6px 0 0;font-size:13.5px;line-height:1.55;color:var(--ink2)}
.ch .ch-tbl caption.ch-cap{caption-side:top;text-align:left;font-size:13px;color:var(--mute);padding:0 0 8px}
.ch .ch-tbl tr.ch-me td{background:color-mix(in srgb,var(--accent) 7%,#fff);font-weight:600}
.ch .ch-tbl tr.ch-me td:first-child{box-shadow:inset 3px 0 0 var(--accent)}
.ch .ch-rank{display:inline-grid;place-items:center;min-width:26px;height:24px;border-radius:6px;font-variant-numeric:tabular-nums}
.ch .ch-rank.is-top{background:#f6efe3;color:#7c4a03;font-weight:700}
.ch .ch-you{margin-left:8px;font-size:11.5px;font-weight:700;padding:2px 7px;border-radius:999px;background:var(--accent);color:#fff}
.ch .ch-gap td{text-align:center;color:var(--mute);padding:4px}
.ch .ch-more{margin-top:10px}
.ch .ch-empty{padding:16px;background:#fff;border:1px dashed var(--line);border-radius:8px;margin:0}
.ch .ch-past{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,280px),1fr));gap:12px}
.ch .ch-card{background:#fff;border:1px solid var(--line);border-radius:8px;padding:14px 16px;display:flex;flex-direction:column;gap:6px}
.ch .ch-card>b{font-size:15.5px}
.ch .ch-mine{font-size:13px;font-weight:600;color:var(--ink)}
.ch .ch-win{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,230px),1fr));gap:10px}
.ch .ch-win>div{background:#fff;border:1px solid var(--line);border-radius:8px;padding:12px 14px;display:flex;flex-direction:column;gap:4px}
.ch .ch-win.is-compact{grid-template-columns:1fr;gap:4px}
.ch .ch-win.is-compact>div{border:0;padding:0;background:none;flex-direction:row;flex-wrap:wrap;gap:4px 8px;align-items:baseline}
.ch .ch-win small{font-size:12px;font-weight:600;color:var(--mute)}
.ch .ch-w{font-size:14px;color:var(--ink2)}
.ch .ch-w b{color:var(--ink)}
.ch .ch-w i{font-style:normal;display:inline-grid;place-items:center;width:20px;height:20px;border-radius:5px;background:#f1efea;font-size:12px;margin-right:6px}
.ch .ch-w.is-me em{font-style:normal;color:var(--accent);font-weight:700}
@media (max-width:1100px){.ch .ch-rules{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (max-width:900px){.ch .ch-hero{grid-template-columns:minmax(0,1fr)}}
@media (max-width:560px){.ch h1{font-size:24px}.ch .ch-hero-main{padding:18px}.ch .ch-rules{grid-template-columns:minmax(0,1fr)}}
`;
