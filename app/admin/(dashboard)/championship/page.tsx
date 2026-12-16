"use client";

/**
 * /admin/championship - run the Weekly Championship (lib/championship, app/api/admin/championship).
 *   - every week: create one, or "Plan the next 4 weeks" (drafts, themes in rotation), then Schedule it;
 *   - open a week: each group's full standings with fairness flags, contact details, a winner's
 *     answers question by question; disqualify / reinstate, mark verified, mark paid with the
 *     UPI/bank reference, internal notes; publish the results; download everything as CSV.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/institution/client";
import {
  DEFAULT_SETTINGS, FLAG_TEXT, GROUPS, IST_MS, PHASE_LABEL, PLAN_CHOICES, THEMES, byRank, clock, defaultWindow, groupById, istText, phaseOf, rupees,
  settingsProblem, themeById, weekStartIst, type ChampSettings, type Championship, type Flag, type GroupId,
} from "@/lib/championship/rules";
import type { AdminEntry, Review } from "@/lib/championship/server";
import type { Question } from "@/lib/aptitude/core";

type Row = AdminEntry & { id: string };
interface ListRes { champs: Championship[]; counts: Record<string, { entries: number | null; finished: number }>; settings: ChampSettings; now: number }
interface DetailRes { champ: Championship; entries: Row[]; now: number }

const C = { line: "#e4e4e7", soft: "#fafafa", mute: "#63636f", ink: "#18181b", red: "#b42318", green: "#166534", amber: "#9a3412" };
const btn: React.CSSProperties = { border: `1px solid ${C.line}`, background: "#fff", borderRadius: 8, padding: "6px 12px", font: "inherit", fontSize: 13.5, fontWeight: 600, color: C.ink, cursor: "pointer", textDecoration: "none", whiteSpace: "nowrap" };
const pri: React.CSSProperties = { ...btn, background: C.ink, borderColor: C.ink, color: "#fff" };
const input: React.CSSProperties = { font: "inherit", fontSize: 14, padding: "6px 8px", borderRadius: 8, border: `1px solid ${C.line}`, boxSizing: "border-box", width: "100%" };
const card: React.CSSProperties = { background: "#fff", border: `1px solid ${C.line}`, borderRadius: 10 };
const PHASE_COLOR: Record<string, string> = { draft: C.mute, cancelled: C.mute, upcoming: "#1d4ed8", live: C.green, closed: C.amber, results: C.ink };

/** datetime-local value in IST <-> millis. */
const toInput = (ms: number) => new Date(ms + IST_MS).toISOString().slice(0, 16);
const fromInput = (s: string) => Date.parse(`${s}:00Z`) - IST_MS;

export default function ChampionshipAdmin() {
  const [list, setList] = useState<ListRes | null>(null);
  const [err, setErr] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState<Partial<Championship> | null>(null);
  const [planning, setPlanning] = useState(false);
  const [allUpcoming, setAllUpcoming] = useState(false);

  const load = useCallback(async () => {
    setErr("");
    try { setList(await apiFetch<ListRes>("/api/admin/championship")); } catch (e) { setErr(e instanceof Error ? e.message : "Couldn't load."); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const settings = list?.settings ?? DEFAULT_SETTINGS;
  const newOne = () => {
    const now = Date.now();
    let ws = weekStartIst(now);
    if (defaultWindow(ws).opensAt < now) ws += 7 * 86_400_000;
    const th = THEMES[0];
    setEditing({ theme: th.id, title: th.title, ...defaultWindow(ws), count: th.count, minutes: th.minutes, groups: GROUPS.map((g) => g.id), prize: settings.prize, winners: settings.winners, status: "draft", note: "" });
  };

  if (open) return <Detail id={open} onBack={() => { setOpen(null); void load(); }} onEdit={(c) => setEditing(c)} editing={editing} onSaved={() => { setEditing(null); }} closeEdit={() => setEditing(null)} />;

  const now = list?.now ?? Date.now();
  // Live and coming up first (soonest first), then finished (latest first).
  const upcoming = (list?.champs ?? []).filter((c) => c.closesAt > now).sort((a, b) => a.opensAt - b.opensAt);
  const finished = (list?.champs ?? []).filter((c) => c.closesAt <= now);
  const table = (rows: Championship[]) => (
    <div style={{ ...card, overflowX: "auto" }}>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
        <thead><tr style={{ background: C.soft, textAlign: "left" }}>{["Week", "Championship", "Open (IST)", "Groups", "Prize", "Status", "Entries", ""].map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
        <tbody>
          {rows.map((c) => {
            const ph = phaseOf(c, now);
            const n = list?.counts[c.id];
            return (
              <tr key={c.id} style={{ borderTop: `1px solid ${C.line}` }}>
                <td style={td}><b>{c.id}</b></td>
                <td style={td}>{c.title}<br /><small style={{ color: C.mute }}>{themeById(c.theme)?.title} · {c.count} q · {c.minutes} min</small></td>
                <td style={td}><small>{istText(c.opensAt)}<br />to {istText(c.closesAt)}</small></td>
                <td style={td}><small>{c.groups.length === GROUPS.length ? "All four" : c.groups.map((g) => groupById(g)?.classes).join(", ")}</small></td>
                <td style={td}>{rupees(c.prize)}{c.winners > 1 ? ` × ${c.winners}` : ""}<br /><small style={{ color: C.mute }}>{settings.showPrize ? "per group" : "hidden from students"}</small></td>
                <td style={td}><span style={{ color: PHASE_COLOR[ph], fontWeight: 700, fontSize: 13 }}>● {PHASE_LABEL[ph]}</span></td>
                <td style={td}>{n ? `${n.finished} finished${n.entries !== null ? ` / ${n.entries} started` : ""}` : "–"}</td>
                <td style={td}><button style={btn} onClick={() => setOpen(c.id)}>Open</button></td>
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
      <p style={{ margin: "4px 0 14px", color: C.mute, fontSize: 14, lineHeight: 1.55 }}>
        A free, timed challenge every week with a leaderboard and a prize for each class group (Class 6–8, 9–10, 11–12, undergraduates). Students see only weeks you <b>Schedule</b>.
        After a week closes: check the top entries (flags, answers, identity), then <b>Publish results</b>, then pay each winner and record the reference here. Public rules: <a href="/championship/rules" target="_blank" rel="noopener">/championship/rules</a>.
      </p>
      {list && <PrizeSettings value={list.settings} onSaved={() => void load()} />}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
        <button style={pri} onClick={() => setPlanning(true)}>Plan weeks (up to a year)</button>
        <button style={btn} onClick={newOne}>New single week</button>
        <button style={{ ...btn, marginLeft: "auto" }} onClick={() => void load()}>Refresh</button>
      </div>
      {planning && <PlanPanel settings={settings} onClose={() => setPlanning(false)} onDone={() => { setPlanning(false); void load(); }} />}
      {editing && !editing.id && <Editor value={editing} onClose={() => setEditing(null)} onSaved={(id) => { setEditing(null); void load(); setOpen(id); }} />}
      {err && <p style={{ color: C.red }}>{err}</p>}
      {!list && !err && <p style={{ color: C.mute }}>Loading…</p>}
      {list && list.champs.length === 0 && <p style={{ color: C.mute }}>No championships yet - press &quot;Plan weeks&quot; to set up the coming weeks in one go.</p>}
      {upcoming.length > 0 && (
        <>
          <h2 style={h2}>Live and coming up <small style={{ color: C.mute, fontWeight: 400 }}>· {upcoming.length} week{upcoming.length === 1 ? "" : "s"}{upcoming.some((c) => c.status === "draft") ? ` · ${upcoming.filter((c) => c.status === "draft").length} still draft (students don't see drafts)` : ""}</small></h2>
          {table(allUpcoming ? upcoming : upcoming.slice(0, 8))}
          {upcoming.length > 8 && <button style={{ ...btn, marginTop: 8 }} onClick={() => setAllUpcoming(!allUpcoming)}>{allUpcoming ? "Show the next 8" : `Show all ${upcoming.length}`}</button>}
        </>
      )}
      {finished.length > 0 && (<><h2 style={h2}>Finished</h2>{table(finished)}</>)}
    </div>
  );
}

const h2: React.CSSProperties = { fontSize: 16, fontWeight: 700, margin: "20px 0 8px" };

// ------------------------------------------------------------------ prize switches (every week)

function PrizeSettings({ value, onSaved }: { value: ChampSettings; onSaved: () => void }) {
  const [v, setV] = useState(value);
  const [apply, setApply] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  useEffect(() => setV(value), [value]);
  const dirty = JSON.stringify(v) !== JSON.stringify(value);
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
  return (
    <div style={{ ...card, padding: 14, marginBottom: 14, display: "grid", gap: 12 }}>
      <b style={{ fontSize: 15 }}>Prize and banner</b>
      <div style={{ display: "grid", gap: 10 }}>
        <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
          <button style={sw(value.showPrize)} disabled={busy} onClick={() => toggle("showPrize")} aria-pressed={value.showPrize}>{value.showPrize ? "On" : "Off"}</button>
          <span style={{ fontSize: 14 }}><b>Show the prize money to students</b><br /><small style={{ color: C.mute }}>{value.showPrize ? `Students see "${rupees(value.prize)} for the winner of each class group" on the championship page and the dashboard.` : "Off: no amount is shown anywhere - the championship still runs with its leaderboard and winners."}</small></span>
        </div>
        <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
          <button style={sw(value.showStrip)} disabled={busy} onClick={() => toggle("showStrip")} aria-pressed={value.showStrip}>{value.showStrip ? "On" : "Off"}</button>
          <span style={{ fontSize: 14 }}><b>Show the championship banner on students&apos; dashboards</b><br /><small style={{ color: C.mute }}>{value.showStrip ? "The strip under \"Your report is ready\" invites students to take part and shows their result." : "Off: the dashboard banner is hidden. The championship is still in the dashboard menu and search."}</small></span>
        </div>
      </div>
      <div style={{ display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap", borderTop: `1px solid ${C.line}`, paddingTop: 12 }}>
        <label style={{ display: "grid", gap: 4, fontSize: 13, color: "#52525b" }}>Prize per winner (₹)<input type="number" min={0} style={{ ...input, width: 140 }} value={v.prize} onChange={(e) => setV({ ...v, prize: Number(e.target.value) })} /></label>
        <label style={{ display: "grid", gap: 4, fontSize: 13, color: "#52525b" }}>Winners per class group<input type="number" min={1} max={10} style={{ ...input, width: 110 }} value={v.winners} onChange={(e) => setV({ ...v, winners: Number(e.target.value) })} /></label>
        <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13.5, paddingBottom: 6 }}><input type="checkbox" checked={apply} onChange={(e) => setApply(e.target.checked)} /> Also change every week that hasn&apos;t opened yet</label>
        <button style={pri} disabled={busy || !dirty} onClick={() => void save(v, apply)}>{busy ? "Saving…" : "Save prize"}</button>
      </div>
      <small style={{ color: C.mute }}>Up to {rupees(v.prize * v.winners * GROUPS.length)} a week with all four groups open ({rupees(v.prize * v.winners * GROUPS.length * 52)} over a year). A week that is already open keeps its own prize - change it in that week&apos;s settings.</small>
      {msg && <small style={{ color: msg.startsWith("Saved") ? C.green : C.red }}>{msg}</small>}
    </div>
  );
}

// ------------------------------------------------------------------ plan many weeks at once

function PlanPanel({ settings, onClose, onDone }: { settings: ChampSettings; onClose: () => void; onDone: () => void }) {
  const [weeks, setWeeks] = useState(52);
  const [prize, setPrize] = useState(settings.prize);
  const [winners, setWinners] = useState(settings.winners);
  const [schedule, setSchedule] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const go = async () => {
    setBusy(true); setErr("");
    try {
      const r = await apiFetch<{ created: string[] }>("/api/admin/championship", { method: "POST", body: JSON.stringify({ action: "plan", weeks, prize, winners, schedule }) });
      window.alert(r.created.length
        ? `${r.created.length} week${r.created.length === 1 ? "" : "s"} ${schedule ? "scheduled" : "made as drafts"} (${r.created[0]}${r.created.length > 1 ? ` to ${r.created[r.created.length - 1]}` : ""}). Weeks that already had a championship were left as they were.${schedule ? "" : " Open each draft and press Schedule."}`
        : "Every one of those weeks already has a championship.");
      onDone();
    } catch (e) { setErr(e instanceof Error ? e.message : "Couldn't plan."); } finally { setBusy(false); }
  };
  const lbl: React.CSSProperties = { display: "grid", gap: 4, fontSize: 13, color: "#52525b" };
  return (
    <div style={{ ...card, padding: 16, marginBottom: 14, display: "grid", gap: 12 }}>
      <b style={{ fontSize: 16 }}>Plan weeks</b>
      <p style={{ margin: 0, fontSize: 13.5, color: C.mute, lineHeight: 1.55 }}>
        One championship a week, Monday 10:00 am to Sunday 8:00 pm IST, all four class groups. The eight themes take turns, so each comes back every eight weeks - but every week&apos;s questions are newly generated, so no two papers are the same.
        Weeks that already have a championship are skipped. Any single week can be edited or cancelled later (for example during board exams).
      </p>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
        <label style={lbl}>How many weeks
          <select style={{ ...input, width: 170 }} value={weeks} onChange={(e) => setWeeks(Number(e.target.value))}>
            {PLAN_CHOICES.map((n) => <option key={n} value={n}>{n === 52 ? "52 weeks (a year)" : `${n} weeks`}</option>)}
          </select>
        </label>
        <label style={lbl}>Prize per winner (₹)<input type="number" min={0} style={{ ...input, width: 140 }} value={prize} onChange={(e) => setPrize(Number(e.target.value))} /></label>
        <label style={lbl}>Winners per group<input type="number" min={1} max={10} style={{ ...input, width: 110 }} value={winners} onChange={(e) => setWinners(Number(e.target.value))} /></label>
      </div>
      <label style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 14 }}>
        <input type="checkbox" checked={schedule} onChange={(e) => setSchedule(e.target.checked)} style={{ marginTop: 3 }} />
        <span>Schedule them straight away<br /><small style={{ color: C.mute }}>Students only ever see this week&apos;s championship and the next one. Untick to make drafts you schedule one by one.</small></span>
      </label>
      <small style={{ color: C.mute }}>Prize money if every group has a winner every week: {rupees(prize * winners * GROUPS.length)} a week, {rupees(prize * winners * GROUPS.length * weeks)} for these {weeks} weeks.</small>
      {err && <p style={{ margin: 0, color: C.red }}>{err}</p>}
      <div style={{ display: "flex", gap: 8 }}>
        <button style={pri} disabled={busy} onClick={() => void go()}>{busy ? "Planning…" : `Plan ${weeks} weeks`}</button>
        <button style={btn} onClick={onClose}>Cancel</button>
      </div>
    </div>
  );
}

const th: React.CSSProperties = { padding: "9px 12px", fontSize: 12.5, fontWeight: 600, color: "#52525b", whiteSpace: "nowrap" };
const td: React.CSSProperties = { padding: "9px 12px", verticalAlign: "top" };

// ------------------------------------------------------------------ settings form

function Editor({ value, onClose, onSaved, locked }: { value: Partial<Championship>; onClose: () => void; onSaved: (id: string) => void; locked?: boolean }) {
  const [v, setV] = useState<Partial<Championship>>(value);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<Championship>) => setV((x) => ({ ...x, ...p }));
  const problem = settingsProblem(v);

  const save = async () => {
    setBusy(true); setErr("");
    try {
      const r = await apiFetch<{ id: string }>("/api/admin/championship", { method: "POST", body: JSON.stringify({ action: "save", ...v }) });
      onSaved(r.id);
    } catch (e) { setErr(e instanceof Error ? e.message : "Couldn't save."); } finally { setBusy(false); }
  };
  const lbl: React.CSSProperties = { display: "grid", gap: 4, fontSize: 13, color: "#52525b" };

  return (
    <div style={{ ...card, padding: 16, marginBottom: 14, display: "grid", gap: 12 }}>
      <b style={{ fontSize: 16 }}>{v.id ? `Edit ${v.id}` : "New championship"}</b>
      {locked && <p style={{ margin: 0, fontSize: 13, color: C.amber }}>Students have started this one: the theme, questions, time, groups and opening time can&apos;t change. You can still change the title, note, prize, winners, closing time and status.</p>}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(200px,1fr))", gap: 12 }}>
        <label style={lbl}>Theme
          <select style={input} value={v.theme} disabled={locked} onChange={(e) => { const th = themeById(e.target.value)!; set({ theme: th.id, title: th.title, count: th.count, minutes: th.minutes }); }}>
            {THEMES.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
          </select>
        </label>
        <label style={lbl}>Title (students see it)<input style={input} value={v.title ?? ""} maxLength={80} onChange={(e) => set({ title: e.target.value })} /></label>
        <label style={lbl}>Opens (IST)<input type="datetime-local" style={input} disabled={locked} value={v.opensAt ? toInput(v.opensAt) : ""} onChange={(e) => set({ opensAt: fromInput(e.target.value) })} /></label>
        <label style={lbl}>Closes (IST)<input type="datetime-local" style={input} value={v.closesAt ? toInput(v.closesAt) : ""} onChange={(e) => set({ closesAt: fromInput(e.target.value) })} /></label>
        <label style={lbl}>Questions<input type="number" min={5} max={40} style={input} disabled={locked} value={v.count ?? ""} onChange={(e) => set({ count: Number(e.target.value) })} /></label>
        <label style={lbl}>Minutes<input type="number" min={3} max={60} style={input} disabled={locked} value={v.minutes ?? ""} onChange={(e) => set({ minutes: Number(e.target.value) })} /></label>
        <label style={lbl}>Prize per winner (₹)<input type="number" min={0} style={input} value={v.prize ?? ""} onChange={(e) => set({ prize: Number(e.target.value) })} /></label>
        <label style={lbl}>Winners per group<input type="number" min={1} max={10} style={input} value={v.winners ?? ""} onChange={(e) => set({ winners: Number(e.target.value) })} /></label>
        <label style={lbl}>Status
          <select style={input} value={v.status} onChange={(e) => set({ status: e.target.value as Championship["status"] })}>
            <option value="draft">Draft - students can&apos;t see it</option>
            <option value="scheduled">Scheduled - students see it</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </label>
      </div>
      <div style={{ fontSize: 13, color: "#52525b" }}>Groups
        <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginTop: 4 }}>
          {GROUPS.map((g) => (
            <label key={g.id} style={{ display: "flex", gap: 6, alignItems: "center", color: C.ink }}>
              <input type="checkbox" disabled={locked} checked={!!v.groups?.includes(g.id)} onChange={(e) => set({ groups: e.target.checked ? [...(v.groups ?? []), g.id] : (v.groups ?? []).filter((x) => x !== g.id) })} />
              {g.classes}
            </label>
          ))}
        </div>
      </div>
      <label style={lbl}>Note to students (optional - e.g. a sponsor)<input style={input} value={v.note ?? ""} maxLength={300} onChange={(e) => set({ note: e.target.value })} /></label>
      <p style={{ margin: 0, fontSize: 13, color: C.mute }}>{themeById(v.theme)?.about} Total prize money if every group has a winner: <b>{rupees((v.prize ?? 0) * (v.winners ?? 1) * (v.groups?.length ?? 0))}</b>.</p>
      {(problem || err) && <p style={{ margin: 0, color: C.red, fontSize: 13.5 }}>{err || problem}</p>}
      <div style={{ display: "flex", gap: 8 }}>
        <button style={pri} disabled={!!problem || busy} onClick={() => void save()}>{busy ? "Saving…" : "Save"}</button>
        <button style={btn} onClick={onClose}>Cancel</button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ one week

function Detail({ id, onBack, onEdit, editing, onSaved, closeEdit }: {
  id: string; onBack: () => void; onEdit: (c: Championship) => void; editing: Partial<Championship> | null; onSaved: () => void; closeEdit: () => void;
}) {
  const [d, setD] = useState<DetailRes | null>(null);
  const [err, setErr] = useState("");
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
      if (action !== "delete") await load();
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
  const ph = phaseOf(c, d.now);
  const count = (f: (e: Row) => boolean) => d.entries.filter(f).length;
  const shownRows = d.entries
    .filter((e) => e.group === group)
    .filter((e) => (show === "ranked" ? e.status === "submitted" : show === "flagged" ? e.allFlags.length > 0 : show === "unfinished" ? e.status === "started" || e.status === "late" : e.status === "disqualified"))
    .filter((e) => !q || `${e.name} ${e.contact?.email} ${e.contact?.phone} ${e.contact?.institution}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (rankOf.get(a.id) ?? 1e9) - (rankOf.get(b.id) ?? 1e9) || (b.startedAt - a.startedAt));
  const locked = d.entries.length > 0;

  return (
    <div style={{ maxWidth: 1180 }}>
      <button style={btn} onClick={onBack}>← All weeks</button>
      <div style={{ display: "flex", gap: 12, alignItems: "flex-start", flexWrap: "wrap", margin: "12px 0" }}>
        <div style={{ flex: 1, minWidth: 280 }}>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700 }}>{c.title} <span style={{ fontSize: 14, color: PHASE_COLOR[ph] }}>● {PHASE_LABEL[ph]}</span></h1>
          <p style={{ margin: "4px 0 0", color: C.mute, fontSize: 14 }}>{c.id} · {themeById(c.theme)?.title} · {c.count} questions · {c.minutes} min · {istText(c.opensAt)} to {istText(c.closesAt)} IST · {rupees(c.prize)}{c.winners > 1 ? ` × top ${c.winners}` : ""} per group</p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button style={btn} onClick={() => onEdit(c)}>Edit settings</button>
          {c.status === "draft" && <button style={pri} disabled={!!busy} onClick={() => void act("save", { ...c, status: "scheduled" }, "Schedule it? Students will see it straight away (and can take it once it opens).")}>Schedule</button>}
          {(ph === "closed" || ph === "results") && (c.results
            ? <button style={btn} disabled={!!busy} onClick={() => void act("unpublish", {}, "Hide the published results from students?")}>Unpublish results</button>
            : <button style={pri} disabled={!!busy} onClick={() => void act("publish", {}, "Publish the results? The current top entries of each group become the winners students see. Check the flagged and top entries first.")}>Publish results</button>)}
          <button style={btn} disabled={!!busy} onClick={() => void act("rebuild")}>Rebuild leaderboards</button>
          <button style={btn} onClick={() => downloadCsv(c, d.entries, rankOf)}>Download CSV</button>
          {!locked && c.status !== "scheduled" && <button style={{ ...btn, color: C.red }} onClick={() => void act("delete", {}, "Delete this championship? (Only possible while no one has taken part.)").then((ok) => { if (ok) onBack(); })}>Delete</button>}
        </div>
      </div>
      {editing?.id === c.id && <Editor value={editing} locked={locked} onClose={closeEdit} onSaved={() => { onSaved(); void load(); }} />}
      {err && <p style={{ color: C.red }}>{err}</p>}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(150px,1fr))", gap: 8, marginBottom: 14 }}>
        {[
          ["Started", d.entries.length],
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
                  <td style={{ ...td, maxWidth: 420 }}>{qq.stem.split("\n")[0]}<br /><small style={{ color: C.mute }}>{qq.topic} · level {qq.level}</small></td>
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
  const head = ["week", "group", "rank", "name", "shown_as", "class", "school", "city", "email", "phone", "age", "status", "correct", "questions", "time", "started_ist", "finished_ist", "left_page", "flags", "verified", "paid_amount", "paid_ref", "removed_reason", "note"];
  const rows = [...entries].sort((a, b) => a.group.localeCompare(b.group) || (rankOf.get(a.id) ?? 1e9) - (rankOf.get(b.id) ?? 1e9)).map((e) => [
    c.id, groupById(e.group)?.classes, rankOf.get(e.id) ?? "", e.name, e.display, e.cls, e.contact?.institution, e.contact?.city, e.contact?.email, e.contact?.phone, e.contact?.age,
    e.status, e.correct ?? "", e.count, e.timeMs ? clock(e.timeMs) : "", istText(e.startedAt, true), e.submittedAt ? istText(e.submittedAt, true) : "", e.away ?? 0,
    e.allFlags.join(" "), e.review?.verified ? "yes" : "", e.review?.paid?.amount ?? "", e.review?.paid?.ref ?? "", e.review?.dq?.reason ?? "", e.review?.note ?? "",
  ]);
  const csv = [head, ...rows].map((r) => r.map(cell).join(",")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([`﻿${csv}`], { type: "text/csv;charset=utf-8" }));
  a.download = `championship-${c.id}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}
