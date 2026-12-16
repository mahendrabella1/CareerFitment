"use client";
/**
 * The Weekly Championship banner at the top of the student dashboard (above
 * "Your report is ready"). Loud while a contest is live - a pulsing "LIVE NOW",
 * the prize, a ticking countdown and "Take part now" - and calmer for the other
 * states: your paper is still open, your score and rank, the next one opening,
 * the results being out. Reads the light summary (GET /api/championship?summary=1),
 * refreshes when the tab is shown again (a student comes back from the contest
 * tab to their score), and renders nothing when there's no championship for the
 * student's group, or when the admin has switched the banner off.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Icon } from "@/app/Icons";
import { apiFetch } from "@/lib/institution/client";
import { clock, groupById, istText, rupees } from "@/lib/championship/rules";
import type { StudentView } from "@/lib/championship/server";

/** Days / hours / minutes / seconds left, for the countdown boxes. */
function parts(ms: number): [string, string][] {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86_400), h = Math.floor((s % 86_400) / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const two = (n: number) => String(n).padStart(2, "0");
  return d > 0 ? [[String(d), d === 1 ? "day" : "days"], [two(h), "hrs"], [two(m), "min"], [two(sec), "sec"]] : [[two(h), "hrs"], [two(m), "min"], [two(sec), "sec"]];
}

export function ChampionshipStrip() {
  const [v, setV] = useState<StudentView | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const loadedAt = useRef(0);
  const load = useCallback(() => {
    loadedAt.current = Date.now();
    apiFetch<StudentView>("/api/championship?summary=1").then(setV).catch(() => { /* nothing to show */ });
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(t); }, []);
  // Back from the contest tab: show the new score (at most every 30 s).
  useEffect(() => {
    const onShow = () => { if (document.visibilityState === "visible" && Date.now() - loadedAt.current > 30_000) load(); };
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, [load]);

  const c = v?.current;
  // The admin can switch this banner off (/admin/championship → "Prize and banner").
  if (!v || !v.settings.showStrip || !c || !v.me.group || !c.groups.includes(v.me.group)) return null;
  const e = v.entry;
  const live = now >= c.opensAt && now < c.closesAt;
  const prize = c.prize > 0 ? `${rupees(c.prize)} for ${c.winners === 1 ? "the winner of" : `each of the top ${c.winners} in`} each class group` : "";
  const group = groupById(v.me.group)?.classes ?? "your group";

  let mode: "live" | "open" | "done" | "next" | "results";
  let kicker: string, title: string, lines: string[], cta: string, countdown: { to: number; label: string } | null = null;
  if (e?.status === "started" && live && now < e.deadline + 90_000) {
    mode = "open"; kicker = "Your paper is open";
    title = `${c.title} - your timer is running`;
    lines = [`${clock(Math.max(0, e.deadline - now))} left. Finish before it runs out - your answers are saved as you go.`];
    cta = "Carry on";
  } else if (e?.status === "submitted" || e?.status === "late") {
    mode = c.phase === "results" ? "results" : "done";
    kicker = c.phase === "results" ? "Results are out" : live ? "You're in" : "Results coming soon";
    title = e.status === "late" ? `Your answers came in after the time limit` : `You scored ${e.correct}/${e.count} in ${clock(e.timeMs ?? 0)}${e.rank ? ` · rank ${e.rank} in ${group}${live ? " so far" : ""}` : ""}`;
    lines = [c.phase === "results" ? "See this week's winners." : live ? `${c.title} closes ${istText(c.closesAt)} - then the results are checked and published.` : "The results are being checked."];
    cta = c.phase === "results" ? "See the winners" : "See the leaderboard";
  } else if (!e && live) {
    mode = "live"; kicker = "Live now · Weekly Championship";
    title = c.title;
    lines = [`${c.count} questions · ${c.minutes} minutes · free · one attempt`, ...(prize ? [prize] : [])];
    cta = "Take part now";
    countdown = { to: c.closesAt, label: "left to take part" };
  } else if (now < c.opensAt) {
    mode = "next"; kicker = "Next Weekly Championship";
    title = `${c.title} opens ${istText(c.opensAt)}`;
    lines = [`${c.count} questions · ${c.minutes} minutes · free${prize ? ` · ${prize}` : ""}`, "Practise its topics in the Aptitude Lab before then."];
    cta = "See what's coming";
    countdown = { to: c.opensAt, label: "until it opens" };
  } else if (c.phase === "results") {
    mode = "results"; kicker = "Results are out";
    title = `${c.title}: see this week's winners`;
    lines = ["The winners of each class group are on the championship page."];
    cta = "See the winners";
  } else return null;

  return (
    <>
    <style dangerouslySetInnerHTML={{ __html: CHB_CSS }} />
    <Link href="/account/championship" target="_blank" rel="noopener" className={`chb chb-${mode}`} aria-label={`Weekly Championship: ${title}. ${cta}`}>
      <span className="chb-art" aria-hidden><Icon name="trophy" size={34} stroke={1.8} /></span>
      <span className="chb-body">
        <span className="chb-kick">{mode === "live" || mode === "open" ? <i className="chb-dot" /> : null}{kicker}</span>
        <b className="chb-title">{title}</b>
        {lines.map((l) => <span key={l} className="chb-line">{l}</span>)}
      </span>
      {countdown && (
        <span className="chb-count" aria-label={`${parts(countdown.to - now).map(([n, u]) => `${n} ${u}`).join(" ")} ${countdown.label}`}>
          <span className="chb-boxes">{parts(countdown.to - now).map(([n, u]) => <span key={u} className="chb-box"><b>{n}</b><small>{u}</small></span>)}</span>
          <small className="chb-count-l">{countdown.label}</small>
        </span>
      )}
      <span className="chb-cta">{cta} <Icon name="arrowRight" size={17} stroke={2.2} /></span>
    </Link>
    </>
  );
}

const CHB_CSS = `
.chb{position:relative;overflow:hidden;display:flex;align-items:center;gap:18px 22px;flex-wrap:wrap;padding:20px 24px;margin:0 0 16px;border-radius:12px;text-decoration:none;color:#fff;
  background:radial-gradient(circle at 92% -20%,rgba(255,255,255,.22) 0,rgba(255,255,255,0) 42%),radial-gradient(circle at 8% 130%,rgba(255,255,255,.14) 0,rgba(255,255,255,0) 38%),linear-gradient(115deg,#7c2d12 0%,#b45309 55%,#d97706 100%);
  box-shadow:0 10px 28px -14px rgba(124,45,18,.65);transition:transform .15s ease,box-shadow .15s ease}
.chb:hover{transform:translateY(-1px);box-shadow:0 14px 32px -14px rgba(124,45,18,.75)}
.chb:focus-visible{outline:3px solid #fde68a;outline-offset:3px}
.chb-open{background:radial-gradient(circle at 92% -20%,rgba(255,255,255,.2) 0,rgba(255,255,255,0) 42%),linear-gradient(115deg,#7f1d1d 0%,#b91c1c 60%,#dc2626 100%)}
.chb-done,.chb-next,.chb-results{background:radial-gradient(circle at 92% -20%,rgba(255,255,255,.18) 0,rgba(255,255,255,0) 42%),linear-gradient(115deg,#1c1917 0%,#44403c 60%,#78350f 100%)}
.chb-art{flex:none;display:grid;place-items:center;width:64px;height:64px;border-radius:50%;background:rgba(255,255,255,.16);border:1px solid rgba(255,255,255,.28);color:#fde68a}
.chb-body{flex:1 1 300px;min-width:0;display:grid;gap:3px}
.chb-kick{display:inline-flex;align-items:center;gap:8px;font-size:12px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:#fde68a}
.chb-dot{position:relative;width:9px;height:9px;border-radius:50%;background:#4ade80;box-shadow:0 0 0 0 rgba(74,222,128,.7);animation:chb-pulse 1.6s infinite}
.chb-open .chb-dot{background:#fecaca;box-shadow:0 0 0 0 rgba(254,202,202,.7)}
@keyframes chb-pulse{0%{box-shadow:0 0 0 0 rgba(74,222,128,.65)}70%{box-shadow:0 0 0 9px rgba(74,222,128,0)}100%{box-shadow:0 0 0 0 rgba(74,222,128,0)}}
.chb-title{font-family:Poppins,Inter,sans-serif;font-size:23px;font-weight:600;line-height:1.25;margin-top:2px}
.chb-line{font-size:14px;line-height:1.5;color:rgba(255,255,255,.9)}
.chb-line+.chb-line{font-weight:600;color:#fff}
.chb-count{display:grid;gap:4px;justify-items:center}
.chb-boxes{display:flex;gap:6px}
.chb-box{display:grid;justify-items:center;min-width:50px;padding:7px 6px 5px;border-radius:8px;background:rgba(0,0,0,.22);border:1px solid rgba(255,255,255,.18)}
.chb-box b{font-family:Poppins,Inter,sans-serif;font-size:22px;font-weight:600;line-height:1;font-variant-numeric:tabular-nums}
.chb-box small{font-size:10.5px;letter-spacing:.06em;text-transform:uppercase;color:rgba(255,255,255,.75);margin-top:3px}
.chb-count-l{font-size:12px;color:rgba(255,255,255,.8)}
.chb-cta{flex:none;display:inline-flex;align-items:center;gap:8px;height:46px;padding:0 20px;border-radius:8px;background:#fff;color:#7c2d12;font-size:15px;font-weight:700;white-space:nowrap}
.chb-open .chb-cta{color:#991b1b}
.chb-done .chb-cta,.chb-next .chb-cta,.chb-results .chb-cta{color:#1c1917}
@media (max-width:760px){
  .chb{padding:18px 16px;gap:14px}
  .chb-art{width:48px;height:48px}
  .chb-art svg{width:26px;height:26px}
  .chb-title{font-size:19px}
  .chb-count{width:100%;justify-items:start}
  .chb-box{min-width:44px}
  .chb-box b{font-size:19px}
  .chb-cta{width:100%;justify-content:center}
}
@media (prefers-reduced-motion:reduce){.chb,.chb:hover{transition:none;transform:none}.chb-dot{animation:none}}
@media print{.chb{display:none}}
`;
