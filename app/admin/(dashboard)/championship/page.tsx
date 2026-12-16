"use client";

/**
 * /admin/championship - run the Weekly Championship (lib/championship, app/api/admin/championship).
 *   - the top card says what students see right now (live / next / nothing) and what to do about it;
 *   - "New championship" is a form in four plain steps (what, when, who and prize, show to students or
 *     keep hidden). The questions are generated, never typed - "Preview the questions" shows a sample
 *     student's paper with answers. "Plan many weeks" sets up to a year at once;
 *   - two championships open at the same time are refused (students only see one) and flagged in the list;
 *   - open a week: what to do next for its phase, each group's standings with fairness flags, contact
 *     details, a winner's answers question by question; remove / reinstate, mark verified, mark paid with
 *     the UPI/bank reference, internal notes; publish the results; download everything as CSV.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/institution/client";
import {
  DEFAULT_SETTINGS, FLAG_TEXT, GROUPS, GROUP_IDS, IST_MS, PHASE_LABEL, PLAN_CHOICES, THEMES, byRank, clock, defaultWindow, groupById, istText, nextTheme,
  overlapping, phaseOf, rupees, settingsProblem, themeById, weekIdOf, weekStartIst, type ChampSettings, type Championship, type Flag, type GroupId,
} from "@/lib/championship/rules";
import { topicInfo } from "@/lib/aptitude/tracks";
import type { AdminEntry, Review } from "@/lib/championship/server";
import type { Question } from "@/lib/aptitude/core";

type Row = AdminEntry & { id: string };
interface ListRes { champs: Championship[]; counts: Record<string, { entries: number | null; finished: number }>; settings: ChampSettings; now: number }
interface DetailRes { champ: Championship; entries: Row[]; now: number }

const C = { line: "#e4e4e7", soft: "#fafafa", mute: "#63636f", ink: "#18181b", red: "#b42318", green: "#166534", amber: "#9a3412", blue: "#1d4ed8" };
const btn: React.CSSProperties = { border: `1px solid ${C.line}`, background: "#fff", borderRadius: 8, padding: "6px 12px", font: "inherit", fontSize: 13.5, fontWeight: 600, color: C.ink, cursor: "pointer", textDecoration: "none", whiteSpace: "nowrap" };
const pri: React.CSSProperties = { ...btn, background: C.ink, borderColor: C.ink, color: "#fff" };
const input: React.CSSProperties = { font: "inherit", fontSize: 14, padding: "6px 8px", borderRadius: 8, border: `1px solid ${C.line}`, boxSizing: "border-box", width: "100%" };
const card: React.CSSProperties = { background: "#fff", border: `1px solid ${C.line}`, borderRadius: 10 };
const lbl: React.CSSProperties = { display: "grid", gap: 4, fontSize: 13, color: "#52525b" };
const PHASE_COLOR: Record<string, string> = { draft: C.mute, cancelled: C.mute, upcoming: C.blue, live: C.green, closed: C.amber, results: C.ink };
const DAY = 86_400_000;

/** datetime-local value in IST <-> millis ("" -> NaN, so the form says what's missing). */
const toInput = (ms?: number) => (ms !== undefined && Number.isFinite(ms) ? new Date(ms + IST_MS).toISOString().slice(0, 16) : "");
const fromInput = (s: string) => (s ? Date.parse(`${s}:00Z`) - IST_MS : NaN);
/** This minute (a championship set to open "now" is live as soon as it's saved). */
const thisMinute = () => Math.floor(Date.now() / 60_000) * 60_000;
/** "Wed, 16 Dec" in IST. */
const dayText = (ms: number) => new Date(ms).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short" });
/** "16 Dec" in IST. */
const dm = (ms: number) => new Date(ms).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short" });
const numText = (n?: number) => (n !== undefined && Number.isFinite(n) ? String(n) : "");
/** "4 days 9 h", "2 h 30 min". */
function span(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "–";
  const m = Math.round(ms / 60_000), h = Math.floor(m / 60), d = Math.floor(h / 24);
  if (d >= 1) return `${d} day${d === 1 ? "" : "s"}${h % 24 ? ` ${h % 24} h` : ""}`;
  if (h >= 1) return `${h} h${m % 60 ? ` ${m % 60} min` : ""}`;
  return `${m} min`;
}
const groupsText = (gs: GroupId[]) => (gs.length === GROUPS.length ? "All four groups" : gs.map((g) => groupById(g)?.classes).join(", "));

/**
 * A new championship's starting values: the first week without one - this
 * week from now until Sunday 8 pm if there's still time, else the next free
 * week, Monday 10 am to Sunday 8 pm - with the next theme in the rotation,
 * shown to students.
 */
function newChampionship(champs: Championship[], settings: ChampSettings): Partial<Championship> {
  const now = thisMinute();
  const taken = new Set(champs.map((c) => c.id));
  let win = defaultWindow(weekStartIst(now) + 7 * DAY);
  for (let i = 0, ws = weekStartIst(now); i < 60; i++, ws += 7 * DAY) {
    const w = defaultWindow(ws);
    if (taken.has(weekIdOf(ws + DAY)) || w.closesAt - now < 3 * 3_600_000) continue;
    win = { opensAt: Math.max(w.opensAt, now), closesAt: w.closesAt };
    break;
  }
  const before = champs.filter((c) => c.status !== "cancelled" && c.opensAt < win.opensAt).sort((a, b) => b.opensAt - a.opensAt).map((c) => c.theme);
  const th = themeById(nextTheme(before))!;
  return { theme: th.id, title: th.title, ...win, count: th.count, minutes: th.minutes, groups: [...GROUP_IDS], prize: settings.prize, winners: settings.winners, status: "scheduled", note: "" };
}

/** A number box that can be cleared while typing (an empty box is NaN, not 0). */
function NumInput({ value, onChange, min, max, width, disabled }: { value?: number; onChange: (n: number) => void; min?: number; max?: number; width?: number; disabled?: boolean }) {
  const [s, setS] = useState(numText(value));
  // Follow changes from outside (a new theme's length), but not while the box already shows that number.
  useEffect(() => { setS((cur) => (cur.trim() !== "" && Number(cur) === value ? cur : numText(value))); }, [value]);
  return (
    <input type="number" inputMode="numeric" min={min} max={max} disabled={disabled} style={{ ...input, ...(width ? { width } : {}) }} value={s}
      onChange={(e) => { setS(e.target.value); onChange(e.target.value.trim() === "" ? NaN : Number(e.target.value)); }} />
  );
}

// ------------------------------------------------------------------ the list

export default function ChampionshipAdmin() {
  const [list, setList] = useState<ListRes | null>(null);
  const [err, setErr] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [creating, setCreating] = useState<Partial<Championship> | null>(null);
  const [planning, setPlanning] = useState(false);
  const [notice, setNotice] = useState("");
  const [allUpcoming, setAllUpcoming] = useState(false);

  const load = useCallback(async () => {
    setErr("");
    try { setList(await apiFetch<ListRes>("/api/admin/championship")); } catch (e) { setErr(e instanceof Error ? e.message : "Couldn't load."); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const settings = list?.settings ?? DEFAULT_SETTINGS;
  const champs = list?.champs ?? [];

  if (open) return <Detail id={open} champs={champs} onBack={() => { setOpen(null); void load(); }} onChanged={() => void load()} />;

  const now = list?.now ?? Date.now();
  const upcoming = champs.filter((c) => c.closesAt > now).sort((a, b) => a.opensAt - b.opensAt);
  const finished = champs.filter((c) => c.closesAt <= now);
  const clashes = new Set(champs.filter((c) => c.status === "scheduled" && overlapping(c, champs).length).map((c) => c.id));

  const table = (rows: Championship[]) => (
    <div style={{ ...card, overflowX: "auto" }}>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
        <thead><tr style={{ background: C.soft, textAlign: "left" }}>{["Week", "Championship", "Open (IST)", "Students see it?", "Prize", "Entries", ""].map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
        <tbody>
          {rows.map((c) => {
            const ph = phaseOf(c, now);
            const n = list?.counts[c.id];
            return (
              <tr key={c.id} style={{ borderTop: `1px solid ${C.line}`, cursor: "pointer" }} onClick={() => setOpen(c.id)}>
                <td style={td}><b>{c.id}</b><br /><small style={{ color: C.mute }}>{dayText(weekStartIst(c.opensAt))}</small></td>
                <td style={td}>{c.title}<br /><small style={{ color: C.mute }}>{themeById(c.theme)?.title} · {c.count} questions · {c.minutes} min · {groupsText(c.groups)}</small></td>
                <td style={td}><small>{istText(c.opensAt)}<br />to {istText(c.closesAt)}</small></td>
                <td style={td}>
                  <span style={{ color: PHASE_COLOR[ph], fontWeight: 700, fontSize: 13 }}>● {PHASE_LABEL[ph]}</span>
                  {clashes.has(c.id) && <><br /><small style={{ color: C.red, fontWeight: 600 }}>⚠ Overlaps another week</small></>}
                </td>
                <td style={td}>{rupees(c.prize)}{c.winners > 1 ? ` × ${c.winners}` : ""}<br /><small style={{ color: C.mute }}>{settings.showPrize ? "per group" : "hidden from students"}</small></td>
                <td style={td}>{n ? `${n.finished} finished${n.entries !== null ? ` / ${n.entries} started` : ""}` : "–"}</td>
                <td style={td}><button style={btn} onClick={(e) => { e.stopPropagation(); setOpen(c.id); }}>Open</button></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );

  return (
    <div style={{ maxWidth: 1100 }}>
      <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700 }}>Weekly Championship</h1>
      <p style={{ margin: "4px 0 12px", color: C.mute, fontSize: 14, lineHeight: 1.55 }}>
        A free, timed test every week with a leaderboard and a prize for each class group. You choose a theme - the questions are made automatically for each class group, so there is nothing to type.
        Public rules: <a href="/championship/rules" target="_blank" rel="noopener">/championship/rules</a>.
      </p>
      <ol style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 8, listStyle: "none", padding: 0, margin: "0 0 14px" }}>
        {[
          ["Create it", "New championship (one week) or Plan many weeks."],
          ["Show it to students", "Only weeks set to \"Show to students\" appear on their dashboard."],
          ["After it closes", "Check the top entries and their flags, then Publish results."],
          ["Pay the winners", "Verify each winner, pay, and record the UPI/bank reference."],
        ].map(([t, d], i) => (
          <li key={t} style={{ ...card, padding: "10px 12px", fontSize: 13, lineHeight: 1.45 }}><b style={{ fontSize: 13.5 }}>{i + 1}. {t}</b><br /><span style={{ color: C.mute }}>{d}</span></li>
        ))}
      </ol>

      {list && <NowCard champs={champs} counts={list.counts} now={now} onOpen={setOpen} onCreate={() => { setPlanning(false); setCreating(newChampionship(champs, settings)); }} />}

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "14px 0" }}>
        <button style={pri} disabled={!list} onClick={() => { setPlanning(false); setNotice(""); setCreating(newChampionship(champs, settings)); }}>+ New championship</button>
        <button style={btn} disabled={!list} onClick={() => { setCreating(null); setNotice(""); setPlanning(true); }}>Plan many weeks at once</button>
        <button style={{ ...btn, marginLeft: "auto" }} onClick={() => void load()}>Refresh</button>
      </div>
      {notice && <p style={{ margin: "0 0 12px", color: C.green, fontSize: 14 }}>{notice}</p>}
      {creating && (
        <Editor value={creating} champs={champs} onClose={() => setCreating(null)} onOpenWeek={(id) => { setCreating(null); setOpen(id); }}
          onSaved={(id) => { setCreating(null); void load(); setOpen(id); }} />
      )}
      {planning && <PlanPanel settings={settings} onClose={() => setPlanning(false)} onDone={(msg) => { setPlanning(false); setNotice(msg); void load(); }} />}
      {list && <PrizeSettings value={list.settings} onSaved={() => void load()} />}

      {err && <p style={{ color: C.red }}>{err}</p>}
      {!list && !err && <p style={{ color: C.mute }}>Loading…</p>}
      {upcoming.length > 0 && (
        <>
          <h2 style={h2}>Live and coming up <small style={{ color: C.mute, fontWeight: 400 }}>· {upcoming.length} week{upcoming.length === 1 ? "" : "s"}{upcoming.some((c) => c.status === "draft") ? ` · ${upcoming.filter((c) => c.status === "draft").length} hidden drafts` : ""}</small></h2>
          {table(allUpcoming ? upcoming : upcoming.slice(0, 8))}
          {upcoming.length > 8 && <button style={{ ...btn, marginTop: 8 }} onClick={() => setAllUpcoming(!allUpcoming)}>{allUpcoming ? "Show the next 8" : `Show all ${upcoming.length}`}</button>}
        </>
      )}
      {finished.length > 0 && (<><h2 style={h2}>Finished</h2>{table(finished)}</>)}
    </div>
  );
}

const h2: React.CSSProperties = { fontSize: 16, fontWeight: 700, margin: "20px 0 8px" };
const th: React.CSSProperties = { padding: "9px 12px", fontSize: 12.5, fontWeight: 600, color: "#52525b", whiteSpace: "nowrap" };
const td: React.CSSProperties = { padding: "9px 12px", verticalAlign: "top" };

/** What students see right now, in one card. */
function NowCard({ champs, counts, now, onOpen, onCreate }: { champs: Championship[]; counts: ListRes["counts"]; now: number; onOpen: (id: string) => void; onCreate: () => void }) {
  const shown = champs.filter((c) => c.status === "scheduled");
  const live = shown.filter((c) => c.opensAt <= now && now < c.closesAt).sort((a, b) => a.closesAt - b.closesAt);
  const next = shown.filter((c) => c.opensAt > now).sort((a, b) => a.opensAt - b.opensAt)[0];
  // Closed weeks that had entries but no published results yet (the latest three).
  const pending = shown.filter((c) => c.closesAt <= now && !c.results && ((counts[c.id]?.entries ?? 0) > 0 || (counts[c.id]?.finished ?? 0) > 0))
    .sort((a, b) => b.closesAt - a.closesAt).slice(0, 3);
  const box = (color: string): React.CSSProperties => ({ ...card, padding: "12px 14px", borderLeft: `4px solid ${color}`, display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" });
  return (
    <div style={{ display: "grid", gap: 8 }}>
      {live.length > 0 ? live.map((c) => {
        const n = counts[c.id];
        return (
          <div key={c.id} style={box(C.green)}>
            <div style={{ flex: 1, minWidth: 260, fontSize: 14, lineHeight: 1.5 }}>
              <b style={{ color: C.green }}>● Live now:</b> <b>{c.title}</b> ({c.id}) · closes {istText(c.closesAt)} - {span(c.closesAt - now)} left
              <br /><small style={{ color: C.mute }}>{n ? `${n.finished} finished${n.entries !== null ? ` · ${n.entries} started` : ""}` : "No one has started yet"} · {groupsText(c.groups)}</small>
            </div>
            <button style={btn} onClick={() => onOpen(c.id)}>Open</button>
          </div>
        );
      }) : (
        <div style={box(C.amber)}>
          <div style={{ flex: 1, minWidth: 260, fontSize: 14, lineHeight: 1.5 }}>
            <b>Nothing is live right now.</b>{" "}
            {next ? <>Next: <b>{next.title}</b> opens {istText(next.opensAt)} ({span(next.opensAt - now)} from now).</> : <>No week is set to show to students - they see no championship.</>}
          </div>
          {next ? <button style={btn} onClick={() => onOpen(next.id)}>Open next</button> : <button style={pri} onClick={onCreate}>+ New championship</button>}
        </div>
      )}
      {live.length > 1 && <p style={{ margin: 0, color: C.red, fontSize: 13.5 }}>⚠ {live.length} championships are open at once - students only see the one closing first ({live[0].id}). Shorten one or cancel it.</p>}
      {pending.map((c) => (
        <div key={c.id} style={box(C.amber)}>
          <div style={{ flex: 1, minWidth: 260, fontSize: 14 }}><b>{c.title}</b> ({c.id}) closed {istText(c.closesAt)} - results not published yet.</div>
          <button style={btn} onClick={() => onOpen(c.id)}>Check and publish</button>
        </div>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ prize switches (every week)

function PrizeSettings({ value, onSaved }: { value: ChampSettings; onSaved: () => void }) {
  const [v, setV] = useState(value);
  const [apply, setApply] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  useEffect(() => setV(value), [value]);
  const dirty = v.prize !== value.prize || v.winners !== value.winners;
  const save = async (next: ChampSettings, applyToUpcoming: boolean) => {
    setBusy(true); setMsg("");
    try {
      const r = await apiFetch<{ updated: number }>("/api/admin/championship", { method: "POST", body: JSON.stringify({ action: "settings", ...next, applyToUpcoming }) });
      setMsg(`Saved.${r.updated ? ` Prize updated on ${r.updated} upcoming week${r.updated === 1 ? "" : "s"}.` : ""} Students see the change within a minute.`);
      onSaved();
    } catch (e) { setMsg(e instanceof Error ? e.message : "Couldn't save."); } finally { setBusy(false); }
  };
  const toggle = (k: "showPrize" | "showStrip") => { const next = { ...value, [k]: !value[k] }; setV({ ...v, [k]: next[k] }); void save(next, false); };
  const sw = (on: boolean): React.CSSProperties => ({ ...btn, minWidth: 64, background: on ? C.green : "#fff", borderColor: on ? C.green : C.line, color: on ? "#fff" : C.mute });
  const total = Number.isFinite(v.prize) && Number.isFinite(v.winners) ? v.prize * v.winners * GROUPS.length : 0;
  return (
    <div style={{ ...card, padding: 14, marginBottom: 14, display: "grid", gap: 12 }}>
      <b style={{ fontSize: 15 }}>Prize and banner <small style={{ color: C.mute, fontWeight: 400 }}>· for every week</small></b>
      <div style={{ display: "grid", gap: 10 }}>
        <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
          <button style={sw(value.showPrize)} disabled={busy} onClick={() => toggle("showPrize")} aria-pressed={value.showPrize}>{value.showPrize ? "On" : "Off"}</button>
          <span style={{ fontSize: 14 }}><b>Show the prize money to students</b><br /><small style={{ color: C.mute }}>{value.showPrize ? `Students see "${rupees(value.prize)} for the winner of each class group" on the championship page and the dashboard.` : "Off: no amount is shown anywhere - the championship still runs with its leaderboard and winners."}</small></span>
        </div>
        <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
          <button style={sw(value.showStrip)} disabled={busy} onClick={() => toggle("showStrip")} aria-pressed={value.showStrip}>{value.showStrip ? "On" : "Off"}</button>
          <span style={{ fontSize: 14 }}><b>Show the championship banner on students&apos; dashboards</b><br /><small style={{ color: C.mute }}>{value.showStrip ? "A banner at the top of every student's dashboard: \"LIVE NOW\" with the prize and a countdown while a week is open, then their score and rank, the next week, and the results." : "Off: the dashboard banner is hidden. The championship is still in the dashboard menu and search."}</small></span>
        </div>
      </div>
      <div style={{ display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap", borderTop: `1px solid ${C.line}`, paddingTop: 12 }}>
        <label style={lbl}>Default prize per winner (₹)<NumInput min={0} width={140} value={v.prize} onChange={(n) => setV({ ...v, prize: n })} /></label>
        <label style={lbl}>Winners per class group<NumInput min={1} max={10} width={110} value={v.winners} onChange={(n) => setV({ ...v, winners: n })} /></label>
        <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13.5, paddingBottom: 6 }}><input type="checkbox" checked={apply} onChange={(e) => setApply(e.target.checked)} /> Also change every week that hasn&apos;t opened yet</label>
        <button style={pri} disabled={busy || !dirty} onClick={() => void save(v, apply)}>{busy ? "Saving…" : "Save prize"}</button>
      </div>
      <small style={{ color: C.mute }}>Up to {rupees(total)} a week with all four groups open ({rupees(total * 52)} over a year). A week that is already open keeps its own prize - change it in that week&apos;s settings.</small>
      {msg && <small style={{ color: msg.startsWith("Saved") ? C.green : C.red }}>{msg}</small>}
    </div>
  );
}

// ------------------------------------------------------------------ plan many weeks at once

function PlanPanel({ settings, onClose, onDone }: { settings: ChampSettings; onClose: () => void; onDone: (msg: string) => void }) {
  const [weeks, setWeeks] = useState(52);
  const [prize, setPrize] = useState(settings.prize);
  const [winners, setWinners] = useState(settings.winners);
  const [schedule, setSchedule] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const go = async () => {
    setBusy(true); setErr("");
    try {
      const r = await apiFetch<{ created: string[]; skipped?: string[] }>("/api/admin/championship", { method: "POST", body: JSON.stringify({ action: "plan", weeks, prize, winners, schedule }) });
      const made = r.created.length
        ? `${r.created.length} week${r.created.length === 1 ? "" : "s"} ${schedule ? "set to show to students" : "made as hidden drafts"} (${r.created[0]}${r.created.length > 1 ? ` to ${r.created[r.created.length - 1]}` : ""}).`
        : "Nothing new - every one of those weeks already has a championship.";
      const skipped = r.skipped?.length ? ` Skipped ${r.skipped.join(", ")}: another week is open then.` : "";
      onDone(`${made}${skipped}${r.created.length && !schedule ? " Open each draft and press \"Show to students\"." : ""}`);
    } catch (e) { setErr(e instanceof Error ? e.message : "Couldn't plan."); } finally { setBusy(false); }
  };
  const total = Number.isFinite(prize) && Number.isFinite(winners) ? prize * winners * GROUPS.length : 0;
  return (
    <div style={{ ...card, padding: 16, marginBottom: 14, display: "grid", gap: 12 }}>
      <b style={{ fontSize: 16 }}>Plan many weeks at once</b>
      <p style={{ margin: 0, fontSize: 13.5, color: C.mute, lineHeight: 1.55 }}>
        One championship a week, Monday 10:00 am to Sunday 8:00 pm IST, all four class groups. The eight themes take turns, so each comes back every eight weeks - every week&apos;s questions are newly made, so no two papers are the same.
        Weeks that already have a championship are left as they are. You can still change or cancel any single week later (for example during board exams).
      </p>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
        <label style={lbl}>How many weeks
          <select style={{ ...input, width: 170 }} value={weeks} onChange={(e) => setWeeks(Number(e.target.value))}>
            {PLAN_CHOICES.map((n) => <option key={n} value={n}>{n === 52 ? "52 weeks (a year)" : `${n} weeks`}</option>)}
          </select>
        </label>
        <label style={lbl}>Prize per winner (₹)<NumInput min={0} width={140} value={prize} onChange={setPrize} /></label>
        <label style={lbl}>Winners per group<NumInput min={1} max={10} width={110} value={winners} onChange={setWinners} /></label>
      </div>
      <label style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 14 }}>
        <input type="checkbox" checked={schedule} onChange={(e) => setSchedule(e.target.checked)} style={{ marginTop: 3 }} />
        <span>Show them to students<br /><small style={{ color: C.mute }}>Students only ever see this week&apos;s championship and the next one. Untick to make hidden drafts you check and show one by one.</small></span>
      </label>
      <small style={{ color: C.mute }}>Prize money if every group has a winner every week: {rupees(total)} a week, {rupees(total * weeks)} for these {weeks} weeks.</small>
      {err && <p style={{ margin: 0, color: C.red }}>{err}</p>}
      <div style={{ display: "flex", gap: 8 }}>
        <button style={pri} disabled={busy} onClick={() => void go()}>{busy ? "Planning…" : `Plan ${weeks} weeks`}</button>
        <button style={btn} onClick={onClose}>Cancel</button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ the form: new or edit

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section style={{ display: "grid", gap: 10, paddingTop: 12, borderTop: `1px solid ${C.line}` }}>
      <b style={{ fontSize: 14.5 }}><span style={{ display: "inline-grid", placeItems: "center", width: 22, height: 22, borderRadius: 11, background: C.ink, color: "#fff", fontSize: 12, marginRight: 8 }}>{n}</span>{title}</b>
      {children}
    </section>
  );
}

function Editor({ value, champs, locked, onClose, onSaved, onOpenWeek }: {
  value: Partial<Championship>; champs: Championship[]; locked?: boolean; onClose: () => void; onSaved: (id: string) => void; onOpenWeek?: (id: string) => void;
}) {
  const [v, setV] = useState<Partial<Championship>>(value);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(false);
  const set = (p: Partial<Championship>) => { setErr(""); setV((x) => ({ ...x, ...p })); };
  const isNew = !v.id;
  const theme = themeById(v.theme);
  const hasTimes = Number.isFinite(v.opensAt) && Number.isFinite(v.closesAt);
  const weekId = v.id ?? (Number.isFinite(v.opensAt) ? weekIdOf(v.opensAt!) : "");
  const taken = isNew && weekId ? champs.find((c) => c.id === weekId) : undefined;
  const wrongWeek = !isNew && !locked && Number.isFinite(v.opensAt) && weekIdOf(v.opensAt!) !== v.id;
  const clash = v.status === "scheduled" ? overlapping({ id: weekId, opensAt: v.opensAt, closesAt: v.closesAt }, champs)[0] : undefined;
  const problem = settingsProblem(v)
    ?? (taken ? `Week ${weekId} already has a championship ("${taken.title}"). Open it to change it, or pick another week.` : null)
    ?? (wrongWeek ? `The opening time must stay in week ${v.id} (${dayText(weekStartIst(value.opensAt ?? 0))} - ${dayText(weekStartIst(value.opensAt ?? 0) + 6 * DAY)}). For another week, create a new championship.` : null)
    ?? (clash ? `It overlaps "${clash.title}" (${clash.id}, open ${istText(clash.opensAt)} to ${istText(clash.closesAt)}). Students see one championship at a time - close this one before ${istText(clash.opensAt)}, or keep it hidden.` : null);

  const pickTheme = (id: string) => {
    const th = themeById(id)!;
    const custom = !!v.title && v.title !== theme?.title; // keep a title the admin typed
    set({ theme: th.id, count: th.count, minutes: th.minutes, ...(custom ? {} : { title: th.title }) });
  };
  const save = async () => {
    setBusy(true); setErr("");
    try {
      const r = await apiFetch<{ id: string }>("/api/admin/championship", { method: "POST", body: JSON.stringify({ action: "save", ...v }) });
      onSaved(r.id);
    } catch (e) { setErr(e instanceof Error ? e.message : "Couldn't save."); } finally { setBusy(false); }
  };

  const now = thisMinute();
  const thisWeek = defaultWindow(weekStartIst(now));
  const nextWeek = defaultWindow(weekStartIst(now) + 7 * DAY);
  // One-click windows for a new championship - only for weeks that are still free.
  const quick: { label: string; win: { opensAt: number; closesAt: number } }[] = !isNew ? [] : [
    ...(thisWeek.closesAt - now > 3 * 3_600_000 ? [{ label: `This week: from now until Sun ${dm(thisWeek.closesAt)}, 8 pm`, win: { opensAt: now, closesAt: thisWeek.closesAt } }] : []),
    { label: `Next week: Mon ${dm(nextWeek.opensAt)}, 10 am – Sun ${dm(nextWeek.closesAt)}, 8 pm`, win: nextWeek },
  ].filter((x) => !champs.some((c) => c.id === weekIdOf(x.win.opensAt)));
  const secsEach = Number.isFinite(v.count) && Number.isFinite(v.minutes) && v.count! > 0 ? Math.round((v.minutes! * 60) / v.count!) : 0;
  const total = (v.prize ?? 0) * (v.winners ?? 1) * (v.groups?.length ?? 0);
  const saveLabel = busy ? "Saving…" : isNew
    ? (v.status === "scheduled" ? "Create and show to students" : "Create as hidden draft")
    : (v.status === "scheduled" ? "Save - students see it" : v.status === "draft" ? "Save - hidden from students" : "Save as cancelled");
  const radio = (val: Championship["status"], title: string, sub: string) => (
    <label style={{ ...card, padding: "10px 12px", display: "flex", gap: 10, alignItems: "flex-start", cursor: "pointer", borderColor: v.status === val ? C.ink : C.line, flex: "1 1 220px" }}>
      <input type="radio" name="status" checked={v.status === val} onChange={() => set({ status: val })} style={{ marginTop: 3 }} />
      <span style={{ fontSize: 14 }}><b>{title}</b><br /><small style={{ color: C.mute }}>{sub}</small></span>
    </label>
  );

  return (
    <div style={{ ...card, padding: 16, marginBottom: 14, display: "grid", gap: 12, borderColor: "#a1a1aa" }}>
      <div style={{ display: "flex", gap: 8, alignItems: "baseline", flexWrap: "wrap" }}>
        <b style={{ fontSize: 17 }}>{isNew ? "New championship" : `Change ${v.id}`}</b>
        {weekId && <small style={{ color: C.mute }}>Week {weekId}{Number.isFinite(v.opensAt) ? ` · ${dayText(weekStartIst(v.opensAt!))} - ${dayText(weekStartIst(v.opensAt!) + 6 * DAY)}` : ""}</small>}
      </div>
      {locked && <p style={{ margin: 0, fontSize: 13, color: C.amber }}>Students have started this one, so the theme, questions, time, groups and opening time are fixed. You can still change the title, note, prize, winners, closing time and whether students see it.</p>}

      <Step n={1} title="What - the theme">
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(190px,1fr))", gap: 8 }}>
          {THEMES.map((t) => (
            <button key={t.id} type="button" disabled={locked} onClick={() => pickTheme(t.id)}
              style={{ ...card, textAlign: "left", padding: "9px 11px", font: "inherit", cursor: locked ? "default" : "pointer", borderColor: v.theme === t.id ? C.ink : C.line, boxShadow: v.theme === t.id ? `0 0 0 1px ${C.ink}` : undefined, opacity: locked && v.theme !== t.id ? 0.5 : 1 }}>
              <b style={{ fontSize: 14 }}>{t.title}</b><br /><small style={{ color: C.mute }}>{t.tagline}</small>
            </button>
          ))}
        </div>
        {theme && <p style={{ margin: 0, fontSize: 13.5, color: "#3f3f46", lineHeight: 1.5 }}>{theme.about} <b>The questions are made automatically</b> for each class group from its Aptitude Lab topics, easy to hard - every student gets their own numbers and words, so sharing answers doesn&apos;t help.</p>}
        <div>
          <button type="button" style={btn} disabled={!weekId || !v.count} onClick={() => setPreview(!preview)}>{preview ? "Hide the questions" : "Preview the questions"}</button>
        </div>
        {preview && weekId && v.theme && Number.isFinite(v.count) && <PaperPreview week={weekId} theme={v.theme} count={v.count!} groups={v.groups?.length ? v.groups : GROUP_IDS} />}
        <div style={{ display: "grid", gridTemplateColumns: "minmax(220px,2fr) minmax(110px,1fr) minmax(110px,1fr)", gap: 12 }}>
          <label style={lbl}>Title students see<input style={input} value={v.title ?? ""} maxLength={80} onChange={(e) => set({ title: e.target.value })} /></label>
          <label style={lbl}>Questions (5-40)<NumInput min={5} max={40} disabled={locked} value={v.count} onChange={(n) => set({ count: n })} /></label>
          <label style={lbl}>Minutes (3-60)<NumInput min={3} max={60} disabled={locked} value={v.minutes} onChange={(n) => set({ minutes: n })} /></label>
        </div>
        {secsEach > 0 && <small style={{ color: C.mute, marginTop: -4 }}>About {secsEach} seconds a question.</small>}
      </Step>

      <Step n={2} title="When - in India time (IST)">
        {quick.length > 0 && (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {quick.map((q) => {
              const on = v.opensAt === q.win.opensAt && v.closesAt === q.win.closesAt;
              return <button key={q.label} type="button" style={{ ...btn, ...(on ? { borderColor: C.ink, boxShadow: `0 0 0 1px ${C.ink}` } : {}) }} onClick={() => set(q.win)}>{q.label}</button>;
            })}
          </div>
        )}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(220px,1fr))", gap: 12 }}>
          <label style={lbl}>Opens<input type="datetime-local" style={input} disabled={locked} value={toInput(v.opensAt)} onChange={(e) => set({ opensAt: fromInput(e.target.value) })} /></label>
          <label style={lbl}>Closes<input type="datetime-local" style={input} value={toInput(v.closesAt)} onChange={(e) => set({ closesAt: fromInput(e.target.value) })} /></label>
        </div>
        {hasTimes && (
          <small style={{ color: C.mute }}>
            Open for {span(v.closesAt! - v.opensAt!)}{v.opensAt! <= Date.now() && v.closesAt! > Date.now() ? " - live as soon as you save" : ""}. A student who starts {v.minutes ? `less than ${v.minutes} minutes` : "just"} before it closes gets only the time that&apos;s left.
          </small>
        )}
      </Step>

      <Step n={3} title="Who and the prize">
        <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
          {GROUPS.map((g) => (
            <label key={g.id} style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 14 }}>
              <input type="checkbox" disabled={locked} checked={!!v.groups?.includes(g.id)} onChange={(e) => set({ groups: e.target.checked ? [...(v.groups ?? []), g.id] : (v.groups ?? []).filter((x) => x !== g.id) })} />
              {g.classes}
            </label>
          ))}
        </div>
        <small style={{ color: C.mute, marginTop: -4 }}>Each group has its own leaderboard and its own winners.</small>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
          <label style={lbl}>Prize per winner (₹)<NumInput min={0} width={140} value={v.prize} onChange={(n) => set({ prize: n })} /></label>
          <label style={lbl}>Winners per group<NumInput min={1} max={10} width={110} value={v.winners} onChange={(n) => set({ winners: n })} /></label>
          <small style={{ color: C.mute, paddingBottom: 8 }}>Up to <b>{rupees(Number.isFinite(total) ? total : 0)}</b> in all this week.</small>
        </div>
        <label style={lbl}>Note to students (optional - e.g. a sponsor)<input style={input} value={v.note ?? ""} maxLength={300} onChange={(e) => set({ note: e.target.value })} /></label>
      </Step>

      <Step n={4} title="Do students see it?">
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {radio("scheduled", "Show to students", "It appears on their dashboard; they can start once it opens.")}
          {radio("draft", "Keep it hidden (draft)", "Only admins see it. Show it to students later.")}
          {!isNew && radio("cancelled", "Cancelled", "Hidden, and the week stays free of a championship.")}
        </div>
      </Step>

      {(problem || err) && <p style={{ margin: 0, color: C.red, fontSize: 13.5 }}>{err || problem}</p>}
      {taken && onOpenWeek && <div><button style={btn} onClick={() => onOpenWeek(taken.id)}>Open {taken.id}</button></div>}
      <div style={{ display: "flex", gap: 8 }}>
        <button style={pri} disabled={!!problem || busy} onClick={() => void save()}>{saveLabel}</button>
        <button style={btn} onClick={onClose}>Cancel</button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ preview a paper

/** A sample student's paper with the answers - the same topics and difficulty the group gets that week. */
function PaperPreview({ week, theme, count, groups }: { week: string; theme: string; count: number; groups: GroupId[] }) {
  const [g, setG] = useState<GroupId>(groups[0]);
  const [sample, setSample] = useState(1);
  const [qs, setQs] = useState<Question[] | null>(null);
  const [err, setErr] = useState("");
  const [answers, setAnswers] = useState(true);
  const group = groups.includes(g) ? g : groups[0];
  useEffect(() => {
    let live = true;
    setQs(null); setErr("");
    apiFetch<{ questions: Question[] }>(`/api/admin/championship?preview=1&week=${encodeURIComponent(week)}&theme=${encodeURIComponent(theme)}&group=${group}&count=${count}&sample=${sample}`)
      .then((r) => { if (live) setQs(r.questions); })
      .catch((e) => { if (live) setErr(e instanceof Error ? e.message : "Couldn't make the preview."); });
    return () => { live = false; };
  }, [week, theme, group, count, sample]);
  return (
    <div style={{ ...card, background: C.soft, padding: 12, display: "grid", gap: 10 }}>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
        {groups.map((x) => (
          <button key={x} type="button" onClick={() => setG(x)} style={{ ...btn, ...(group === x ? { background: C.ink, color: "#fff", borderColor: C.ink } : {}) }}>{groupById(x)?.classes}</button>
        ))}
        <span style={{ flex: 1 }} />
        <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13 }}><input type="checkbox" checked={answers} onChange={(e) => setAnswers(e.target.checked)} /> Show answers</label>
        <button type="button" style={btn} onClick={() => setSample((n) => (n % 99) + 1)}>Another student&apos;s paper</button>
      </div>
      <small style={{ color: C.mute }}>Sample student #{sample}, {groupById(group)?.classes}. Everyone in this group gets these topics at this difficulty, in this order; the numbers and words are their own. Nothing is saved.</small>
      {err && <p style={{ margin: 0, color: C.red }}>{err}</p>}
      {!qs && !err && <p style={{ margin: 0, color: C.mute }}>Making the paper…</p>}
      {qs && (
        <ol style={{ margin: 0, paddingLeft: 22, display: "grid", gap: 10, maxHeight: 520, overflowY: "auto" }}>
          {qs.map((q) => (
            <li key={q.id} style={{ fontSize: 13.5, lineHeight: 1.5 }}>
              <small style={{ color: C.mute }}>{topicInfo(q.topic)?.title ?? q.topic} · level {q.level}</small>
              {q.passage && <div style={{ background: "#fff", border: `1px solid ${C.line}`, borderRadius: 6, padding: "6px 8px", margin: "4px 0", whiteSpace: "pre-wrap" }}>{q.passage}</div>}
              {q.table && (
                <table style={{ borderCollapse: "collapse", margin: "4px 0", background: "#fff", fontSize: 12.5 }}>
                  {q.table.caption && <caption style={{ textAlign: "left", color: C.mute }}>{q.table.caption}</caption>}
                  <thead><tr>{q.table.head.map((h, i) => <th key={i} style={{ border: `1px solid ${C.line}`, padding: "3px 6px" }}>{h}</th>)}</tr></thead>
                  <tbody>{q.table.rows.map((r, i) => <tr key={i}>{r.map((x, j) => <td key={j} style={{ border: `1px solid ${C.line}`, padding: "3px 6px" }}>{x}</td>)}</tr>)}</tbody>
                </table>
              )}
              <div style={{ whiteSpace: "pre-wrap", fontWeight: 600 }}>{q.stem}</div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))", gap: "2px 12px" }}>
                {q.options.map((o, i) => (
                  <span key={i} style={answers && i === q.answer ? { color: C.green, fontWeight: 700 } : undefined}>{String.fromCharCode(65 + i)}. {o}{answers && i === q.answer ? " ✓" : ""}</span>
                ))}
              </div>
              {answers && q.solution?.length > 0 && <small style={{ color: C.mute }}>{q.solution.join(" ")}</small>}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ one week

function Detail({ id, champs, onBack, onChanged }: { id: string; champs: Championship[]; onBack: () => void; onChanged: () => void }) {
  const [d, setD] = useState<DetailRes | null>(null);
  const [err, setErr] = useState("");
  const [editing, setEditing] = useState(false);
  const [preview, setPreview] = useState(false);
  const [group, setGroup] = useState<GroupId | null>(null);
  const [show, setShow] = useState<"ranked" | "flagged" | "unfinished" | "removed">("ranked");
  const [q, setQ] = useState("");
  const [openRow, setOpenRow] = useState<string | null>(null);
  const [busy, setBusy] = useState("");

  const load = useCallback(async () => {
    setErr("");
    try {
      const r = await apiFetch<DetailRes>(`/api/admin/championship?id=${id}`);
      setD(r);
      setGroup((g) => g ?? r.champ.groups[0] ?? null);
    } catch (e) { setErr(e instanceof Error ? e.message : "Couldn't load."); }
  }, [id]);
  useEffect(() => { void load(); }, [load]);

  /** True when it went through (false if cancelled or refused). */
  const act = async (action: string, extra: Record<string, unknown> = {}, confirmText?: string): Promise<boolean> => {
    if (confirmText && !window.confirm(confirmText)) return false;
    setBusy(action); setErr("");
    try {
      await apiFetch("/api/admin/championship", { method: "POST", body: JSON.stringify({ action, id, ...extra }) });
      if (action !== "delete") { await load(); onChanged(); }
      return true;
    } catch (e) { setErr(e instanceof Error ? e.message : "That didn't work."); return false; } finally { setBusy(""); }
  };

  const rankOf = useMemo(() => {
    const m = new Map<string, number>();
    if (!d) return m;
    for (const g of d.champ.groups) {
      d.entries.filter((e) => e.group === g && e.status === "submitted")
        .sort((a, b) => byRank({ correct: a.correct ?? 0, timeMs: a.timeMs ?? 0, at: a.submittedAt ?? 0 }, { correct: b.correct ?? 0, timeMs: b.timeMs ?? 0, at: b.submittedAt ?? 0 }))
        .forEach((e, i) => m.set(e.id, i + 1));
    }
    return m;
  }, [d]);

  if (!d) return <div style={{ maxWidth: 1100 }}><button style={btn} onClick={onBack}>← All weeks</button>{err ? <p style={{ color: C.red }}>{err}</p> : <p style={{ color: C.mute }}>Loading…</p>}</div>;
  const c = d.champ;
  const now = d.now;
  const ph = phaseOf(c, now);
  const count = (f: (e: Row) => boolean) => d.entries.filter(f).length;
  const started = d.entries.length;
  const locked = started > 0;
  const clash = c.status === "scheduled" ? overlapping(c, champs)[0] : undefined;
  const shownRows = d.entries
    .filter((e) => e.group === group)
    .filter((e) => (show === "ranked" ? e.status === "submitted" : show === "flagged" ? e.allFlags.length > 0 : show === "unfinished" ? e.status === "started" || e.status === "late" : e.status === "disqualified"))
    .filter((e) => !q || `${e.name} ${e.contact?.email} ${e.contact?.phone} ${e.contact?.institution}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (rankOf.get(a.id) ?? 1e9) - (rankOf.get(b.id) ?? 1e9) || (b.startedAt - a.startedAt));

  const showToStudents = () => act("save", { ...c, status: "scheduled" }, "Show it to students? It appears on their dashboard straight away (they can start once it opens).");
  const publish = () => act("publish", {}, "Publish the results? The current top entries of each group become the winners students see. Check the top and flagged entries first.");
  // What this week needs from the admin now, in one line.
  const next: { color: string; text: React.ReactNode; action?: React.ReactNode } =
    ph === "draft" ? { color: C.mute, text: <>Hidden - students can&apos;t see it yet. Check it, then show it to students.</>, action: <button style={pri} disabled={!!busy} onClick={() => void showToStudents()}>Show to students</button> }
    : ph === "cancelled" ? { color: C.mute, text: <>Cancelled - students don&apos;t see it.</> }
    : ph === "upcoming" ? { color: C.blue, text: <>Students can see it on their dashboard. It opens {istText(c.opensAt)} ({span(c.opensAt - now)} from now).</> }
    : ph === "live" ? { color: C.green, text: <>Live now - closes {istText(c.closesAt)} ({span(c.closesAt - now)} left). {count((e) => e.status === "submitted")} finished, {started} started so far.</> }
    : ph === "closed" ? { color: C.amber, text: <>Closed. Next: look through the top entries of each group (open a row for flags and answers), remove any that aren&apos;t fair, then publish the results.</>, action: <button style={pri} disabled={!!busy} onClick={() => void publish()}>Publish results</button> }
    : { color: C.ink, text: <>Results published {c.results ? istText(c.results.publishedAt) : ""}. Next: verify each winner (a short video call, with a parent for under-18s), pay them, and record the payment reference in their row.</> };

  return (
    <div style={{ maxWidth: 1180 }}>
      <button style={btn} onClick={onBack}>← All weeks</button>
      <div style={{ display: "flex", gap: 12, alignItems: "flex-start", flexWrap: "wrap", margin: "12px 0" }}>
        <div style={{ flex: 1, minWidth: 280 }}>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700 }}>{c.title} <span style={{ fontSize: 14, color: PHASE_COLOR[ph] }}>● {PHASE_LABEL[ph]}</span></h1>
          <p style={{ margin: "4px 0 0", color: C.mute, fontSize: 14, lineHeight: 1.5 }}>
            {c.id} · {themeById(c.theme)?.title} · {c.count} questions in {c.minutes} min · {groupsText(c.groups)}<br />
            Open {istText(c.opensAt)} to {istText(c.closesAt)} IST · {rupees(c.prize)}{c.winners > 1 ? ` each for the top ${c.winners}` : " for the winner"} of each group
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button style={btn} onClick={() => { setPreview(false); setEditing(!editing); }}>{editing ? "Close the form" : "Change settings"}</button>
          <button style={btn} onClick={() => { setEditing(false); setPreview(!preview); }}>{preview ? "Hide the questions" : "Preview the questions"}</button>
          {c.results && <button style={btn} disabled={!!busy} onClick={() => void act("unpublish", {}, "Hide the published results from students?")}>Unpublish results</button>}
          {started > 0 && <button style={btn} onClick={() => downloadCsv(c, d.entries, rankOf)}>Download CSV</button>}
        </div>
      </div>

      <div style={{ ...card, padding: "12px 14px", borderLeft: `4px solid ${next.color}`, display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", marginBottom: 12 }}>
        <div style={{ flex: 1, minWidth: 260, fontSize: 14, lineHeight: 1.5 }}>{next.text}</div>
        {next.action}
      </div>
      {clash && <p style={{ margin: "0 0 12px", color: C.red, fontSize: 13.5 }}>⚠ It overlaps &quot;{clash.title}&quot; ({clash.id}, open {istText(clash.opensAt)} to {istText(clash.closesAt)}). Students only see one championship at a time - shorten this one or cancel the other.</p>}
      {editing && <Editor value={c} champs={champs} locked={locked} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); void load(); onChanged(); }} />}
      {preview && <div style={{ marginBottom: 12 }}><PaperPreview week={c.id} theme={c.theme} count={c.count} groups={c.groups.length ? c.groups : GROUP_IDS} /></div>}
      {err && <p style={{ color: C.red }}>{err}</p>}

      {(ph === "live" || ph === "closed" || ph === "results" || started > 0) && (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(150px,1fr))", gap: 8, marginBottom: 14 }}>
            {[
              ["Started", started],
              ["Finished in time", count((e) => e.status === "submitted")],
              ["Late (not ranked)", count((e) => e.status === "late")],
              ["Not finished", count((e) => e.status === "started")],
              ["Flagged", count((e) => e.allFlags.length > 0)],
              ["Removed", count((e) => e.status === "disqualified")],
            ].map(([k, n]) => <div key={k} style={{ ...card, padding: "10px 12px" }}><div style={{ fontSize: 22, fontWeight: 700 }}>{n}</div><div style={{ fontSize: 12.5, color: C.mute }}>{k}</div></div>)}
          </div>

          {c.results && (
            <div style={{ ...card, padding: 14, marginBottom: 14 }}>
              <b>Published winners</b> <small style={{ color: C.mute }}>({istText(c.results.publishedAt)}) - pay each one after checking, and record the reference in their row.</small>
              <div style={{ display: "grid", gap: 6, marginTop: 8 }}>
                {c.groups.map((g) => (c.results!.winners[g] ?? []).map((w) => {
                  const e = d.entries.find((x) => x.uid === w.uid);
                  return (
                    <div key={`${g}-${w.rank}`} style={{ fontSize: 14 }}>
                      <b>{groupById(g)?.classes} #{w.rank}:</b> {e?.name ?? w.name} · {w.cls} · {w.correct}/{c.count} in {clock(w.timeMs)} · {e?.contact?.phone || "no phone"} · {e?.contact?.email}
                      {" "}<span style={{ color: e?.review?.paid ? C.green : e?.review?.verified ? C.amber : C.red, fontWeight: 700 }}>{e?.review?.paid ? `● Paid ${rupees(e.review.paid.amount)} (${e.review.paid.ref})` : e?.review?.verified ? "● Verified - to pay" : "● To verify"}</span>
                    </div>
                  );
                }))}
              </div>
            </div>
          )}

          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", borderBottom: `1px solid ${C.line}`, marginBottom: 10 }}>
            {c.groups.map((g) => (
              <button key={g} onClick={() => { setGroup(g); setOpenRow(null); }}
                style={{ border: 0, background: "none", font: "inherit", fontWeight: 600, fontSize: 14.5, padding: "8px 12px", cursor: "pointer", borderBottom: `2px solid ${group === g ? C.ink : "transparent"}`, color: group === g ? C.ink : C.mute }}>
                {groupById(g)?.classes} <small style={{ color: C.mute }}>({d.entries.filter((e) => e.group === g && e.status === "submitted").length})</small>
              </button>
            ))}
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 10 }}>
            <select value={show} onChange={(e) => setShow(e.target.value as typeof show)} style={{ ...input, width: "auto" }}>
              <option value="ranked">Ranked (finished in time)</option>
              <option value="flagged">Flagged</option>
              <option value="unfinished">Not finished / late</option>
              <option value="removed">Removed</option>
            </select>
            <input placeholder="Search name, email, phone, school" value={q} onChange={(e) => setQ(e.target.value)} style={{ ...input, width: 280 }} />
            <small style={{ color: C.mute }}>Flags are signals for a person to check, not proof - schools and families often share one network.</small>
          </div>

          <div style={{ ...card, overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
              <thead><tr style={{ background: C.soft, textAlign: "left" }}>{["Rank", "Student", "School", "Score", "Time", "Finished", "Flags", "Check", ""].map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
              <tbody>
                {shownRows.map((e) => (
                  <EntryRow key={e.id} e={e} c={c} rank={rankOf.get(e.id) ?? null} open={openRow === e.id} onToggle={() => setOpenRow(openRow === e.id ? null : e.id)}
                    review={(review, extra) => act("review", { uid: e.uid, review, ...extra })} busy={!!busy} />
                ))}
                {!shownRows.length && <tr><td colSpan={9} style={{ ...td, color: C.mute }}>Nothing here.</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}
      {started === 0 && ph !== "live" && <p style={{ color: C.mute, fontSize: 14 }}>No one has taken it yet - entries and the leaderboard appear here once students start.</p>}

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 18, paddingTop: 12, borderTop: `1px solid ${C.line}` }}>
        {c.status === "scheduled" && !locked && <button style={btn} disabled={!!busy} onClick={() => void act("save", { ...c, status: "draft" }, "Hide it from students? It goes back to a draft.")}>Hide from students</button>}
        {started > 0 && <button style={btn} disabled={!!busy} title="Recounts every group's leaderboard from the entries - only needed if a board looks wrong." onClick={() => void act("rebuild")}>Recount leaderboards</button>}
        {!locked && <button style={{ ...btn, color: C.red }} disabled={!!busy} onClick={() => void act("delete", {}, `Delete ${c.id} "${c.title}"? This can't be undone.`).then((ok) => { if (ok) onBack(); })}>Delete this week</button>}
      </div>
    </div>
  );
}

function EntryRow({ e, c, rank, open, onToggle, review, busy }: {
  e: Row; c: Championship; rank: number | null; open: boolean; onToggle: () => void; busy: boolean;
  review: (action: string, extra?: Record<string, unknown>) => Promise<boolean>;
}) {
  const r: Review = e.review ?? {};
  const check = e.status === "disqualified" ? <span style={{ color: C.red }}>Removed</span> : r.paid ? <span style={{ color: C.green }}>Paid</span> : r.verified ? <span style={{ color: C.amber }}>Verified</span> : <span style={{ color: C.mute }}>–</span>;
  return (
    <>
      <tr style={{ borderTop: `1px solid ${C.line}`, background: open ? C.soft : undefined }}>
        <td style={td}><b>{rank ?? "–"}</b></td>
        <td style={td}>{e.name}<br /><small style={{ color: C.mute }}>{e.display} · {e.cls}</small></td>
        <td style={td}><small>{e.contact?.institution || "–"}{e.contact?.city ? `, ${e.contact.city}` : ""}</small></td>
        <td style={td}>{e.correct ?? "–"}{e.correct !== undefined ? `/${e.count}` : ""}</td>
        <td style={td}>{e.timeMs ? clock(e.timeMs) : "–"}</td>
        <td style={td}><small>{e.submittedAt ? istText(e.submittedAt) : e.status === "started" ? "not finished" : "–"}</small></td>
        <td style={td}>{e.allFlags.length ? <span title={e.allFlags.map((f) => FLAG_TEXT[f as Flag]).join("\n")} style={{ color: C.amber, fontWeight: 700 }}>⚑ {e.allFlags.length}</span> : ""}</td>
        <td style={td}>{check}</td>
        <td style={td}><button style={btn} onClick={onToggle}>{open ? "Close" : "Details"}</button></td>
      </tr>
      {open && (
        <tr><td colSpan={9} style={{ padding: 0 }}>
          <EntryDetails e={e} c={c} review={review} busy={busy} />
        </td></tr>
      )}
    </>
  );
}

function EntryDetails({ e, c, review, busy }: { e: Row; c: Championship; review: (action: string, extra?: Record<string, unknown>) => Promise<boolean>; busy: boolean }) {
  const r: Review = e.review ?? {};
  const [note, setNote] = useState(r.note ?? "");
  const [paper, setPaper] = useState<{ questions: Question[]; picks?: (number | null)[]; secs?: number[] } | null>(null);
  const [perr, setPerr] = useState("");
  const loadPaper = async () => {
    try { setPaper((await apiFetch<{ entry: { questions: Question[]; picks?: (number | null)[]; secs?: number[] } }>(`/api/admin/championship?id=${c.id}&uid=${e.uid}`)).entry); }
    catch (x) { setPerr(x instanceof Error ? x.message : "Couldn't load the paper."); }
  };
  const kv = (k: string, v: React.ReactNode) => <><dt style={{ color: C.mute }}>{k}</dt><dd style={{ margin: 0 }}>{v}</dd></>;
  return (
    <div style={{ padding: "12px 14px 16px", borderTop: `1px solid ${C.line}`, display: "grid", gap: 12, background: C.soft }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(320px,1fr))", gap: 14 }}>
        <dl style={{ display: "grid", gridTemplateColumns: "130px minmax(0,1fr)", gap: "4px 12px", margin: 0, fontSize: 13.5 }}>
          {kv("Email", e.contact?.email ? <a href={`mailto:${e.contact.email}?subject=${encodeURIComponent(`OneGrasp Weekly Championship - ${c.title}`)}`}>{e.contact.email}</a> : "–")}
          {kv("Phone", e.contact?.phone ? <a href={`tel:${e.contact.phone.replace(/[^+0-9]/g, "")}`}>{e.contact.phone}</a> : "–")}
          {kv("Class / age", `${e.cls}${e.contact?.age ? ` · age ${e.contact.age}` : ""}`)}
          {kv("School", `${e.contact?.institution || "–"}${e.contact?.city ? ` · ${e.contact.city}` : ""}`)}
          {kv("Consent", e.consent ? (e.group === "t4" ? "Accepted the rules" : "Confirmed a parent/guardian agrees") : "–")}
        </dl>
        <dl style={{ display: "grid", gridTemplateColumns: "130px minmax(0,1fr)", gap: "4px 12px", margin: 0, fontSize: 13.5 }}>
          {kv("Started", istText(e.startedAt))}
          {kv("Finished", e.submittedAt ? `${istText(e.submittedAt)} · ${e.status}` : e.status)}
          {kv("Answered", e.answered !== undefined ? `${e.answered}/${e.count} · ${e.correct} right` : "–")}
          {kv("Left the page", `${e.away ?? 0} time${e.away === 1 ? "" : "s"}`)}
          {kv("Camera off / covered", e.camOff === undefined ? "–" : `${e.camOff} time${e.camOff === 1 ? "" : "s"}`)}
          {kv("Account made", e.accountCreatedAt ? new Date(e.accountCreatedAt).toLocaleDateString("en-IN") : "unknown")}
        </dl>
      </div>
      {e.allFlags.length > 0 && <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13.5, color: C.amber }}>{e.allFlags.map((f) => <li key={f}>{FLAG_TEXT[f as Flag]}</li>)}</ul>}
      {r.dq && <p style={{ margin: 0, fontSize: 13.5, color: C.red }}>Removed {istText(r.dq.at)}: {r.dq.reason}</p>}
      {r.paid && <p style={{ margin: 0, fontSize: 13.5, color: C.green }}>Paid {rupees(r.paid.amount)} on {istText(r.paid.at)} · ref {r.paid.ref}</p>}

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {!paper && <button style={btn} onClick={() => void loadPaper()}>See their answers</button>}
        {e.status === "disqualified"
          ? <button style={btn} disabled={busy} onClick={() => void review("reinstate")}>Reinstate</button>
          : <button style={{ ...btn, color: C.red }} disabled={busy} onClick={() => { const reason = window.prompt("Reason for removing this entry (kept with it):"); if (reason) void review("disqualify", { reason }); }}>Remove (disqualify)</button>}
        {r.verified
          ? <button style={btn} disabled={busy} onClick={() => void review("unverify")}>Undo verified</button>
          : <button style={btn} disabled={busy} onClick={() => void review("verify")}>Mark identity verified</button>}
        {r.paid
          ? <button style={btn} disabled={busy} onClick={() => void review("unpaid")}>Undo paid</button>
          : <button style={btn} disabled={busy} onClick={() => {
            const amount = window.prompt("Amount paid (₹):", String(c.prize));
            if (!amount) return;
            const ref = window.prompt("UPI / bank transaction reference:");
            if (ref) void review("paid", { amount: Number(amount), ref });
          }}>Mark prize paid</button>}
      </div>
      <div style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
        <textarea value={note} onChange={(x) => setNote(x.target.value)} rows={2} maxLength={1000} placeholder="Internal note (only admins see it): who you spoke to, documents checked, payee..." style={{ ...input, flex: 1 }} />
        <button style={btn} disabled={busy || note === (r.note ?? "")} onClick={() => void review("note", { note })}>Save note</button>
      </div>
      {perr && <p style={{ margin: 0, color: C.red }}>{perr}</p>}
      {paper && (
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, background: "#fff", border: `1px solid ${C.line}` }}>
          <thead><tr style={{ textAlign: "left", background: C.soft }}>{["#", "Question", "Their answer", "Right answer", "Secs"].map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
          <tbody>
            {paper.questions.map((qq, i) => {
              const p = paper.picks?.[i];
              const ok = p === qq.answer;
              return (
                <tr key={qq.id} style={{ borderTop: `1px solid ${C.line}` }}>
                  <td style={td}>{i + 1}</td>
                  <td style={{ ...td, maxWidth: 420 }}>{qq.stem.split("\n")[0]}<br /><small style={{ color: C.mute }}>{topicInfo(qq.topic)?.title ?? qq.topic} · level {qq.level}</small></td>
                  <td style={{ ...td, color: p === null || p === undefined ? C.mute : ok ? C.green : C.red }}>{p === null || p === undefined ? "skipped" : qq.options[p]}</td>
                  <td style={td}>{qq.options[qq.answer]}</td>
                  <td style={{ ...td, color: (paper.secs?.[i] ?? 99) < 4 ? C.amber : undefined }}>{paper.secs?.[i] ?? "–"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}

function downloadCsv(c: Championship, entries: Row[], rankOf: Map<string, number>) {
  const cell = (v: unknown) => { const s = v === undefined || v === null ? "" : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const head = ["week", "group", "rank", "name", "shown_as", "class", "school", "city", "email", "phone", "age", "status", "correct", "questions", "time", "started_ist", "finished_ist", "left_page", "camera_off", "flags", "verified", "paid_amount", "paid_ref", "removed_reason", "note"];
  const rows = [...entries].sort((a, b) => a.group.localeCompare(b.group) || (rankOf.get(a.id) ?? 1e9) - (rankOf.get(b.id) ?? 1e9)).map((e) => [
    c.id, groupById(e.group)?.classes, rankOf.get(e.id) ?? "", e.name, e.display, e.cls, e.contact?.institution, e.contact?.city, e.contact?.email, e.contact?.phone, e.contact?.age,
    e.status, e.correct ?? "", e.count, e.timeMs ? clock(e.timeMs) : "", istText(e.startedAt, true), e.submittedAt ? istText(e.submittedAt, true) : "", e.away ?? 0, e.camOff ?? "",
    e.allFlags.join(" "), e.review?.verified ? "yes" : "", e.review?.paid?.amount ?? "", e.review?.paid?.ref ?? "", e.review?.dq?.reason ?? "", e.review?.note ?? "",
  ]);
  const csv = [head, ...rows].map((r) => r.map(cell).join(",")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([`﻿${csv}`], { type: "text/csv;charset=utf-8" }));
  a.download = `championship-${c.id}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}
