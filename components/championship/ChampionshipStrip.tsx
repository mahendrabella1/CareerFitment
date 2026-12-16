"use client";
/**
 * The Weekly Championship on the student dashboard, under the Year Plan strip:
 * what's on this week and the student's own result. Reads the light summary
 * (GET /api/championship?summary=1) and renders nothing when there's no
 * championship for the student's group (or for working professionals).
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import { Icon } from "@/app/Icons";
import { apiFetch } from "@/lib/institution/client";
import { clock, istText, rupees } from "@/lib/championship/rules";
import type { StudentView } from "@/lib/championship/server";

export function ChampionshipStrip() {
  const [v, setV] = useState<StudentView | null>(null);
  useEffect(() => {
    let live = true;
    apiFetch<StudentView>("/api/championship?summary=1").then((x) => { if (live) setV(x); }).catch(() => { /* nothing to show */ });
    return () => { live = false; };
  }, []);
  const c = v?.current;
  // The admin can switch this banner off (/admin/championship → "Prize and banner").
  if (!v || !v.settings.showStrip || !c || !v.me.group || !c.groups.includes(v.me.group)) return null;
  const e = v.entry;
  const now = Date.now();
  const live = now >= c.opensAt && now < c.closesAt;
  const prize = c.prize > 0 ? `${rupees(c.prize)} for ${c.winners === 1 ? "the winner of" : `each of the top ${c.winners} in`} each class group` : "";

  let title: string, text: string, cta: string;
  if (e?.status === "submitted") {
    title = `You scored ${e.correct}/${e.count} in ${clock(e.timeMs ?? 0)}${e.rank ? ` · rank ${e.rank} in your group${live ? " so far" : ""}` : ""}`;
    text = c.phase === "results" ? "The results are out - see this week's winners." : live ? `Results after it closes on ${istText(c.closesAt)}.` : "Results are being checked.";
    cta = "See the leaderboard";
  } else if (e?.status === "started" && live) {
    title = "Your paper is still open";
    text = `The timer is running - ${clock(Math.max(0, e.deadline - now))} left.`;
    cta = "Carry on";
  } else if (!e && live) {
    title = `${c.title} is open - ${c.count} questions, ${c.minutes} minutes`;
    text = `${prize ? `${prize}. ` : ""}Free, one attempt, closes ${istText(c.closesAt)}.`;
    cta = "Take part";
  } else if (now < c.opensAt) {
    title = `Next: ${c.title} opens ${istText(c.opensAt)}`;
    text = `${prize ? `${prize}. ` : ""}Practise its topics in the Aptitude Lab before then.`;
    cta = "See what's coming";
  } else if (c.phase === "results") {
    title = `${c.title}: the results are out`;
    text = "See the winners of each class group.";
    cta = "See the winners";
  } else return null;

  return (
    <div className="db-report db-yp">
      <div style={{ minWidth: 0 }}>
        <span className="db-kicker"><Icon name="trophy" size={13} stroke={2} /> Weekly Championship</span>
        <b>{title}</b>
        <small>{text}</small>
      </div>
      <div className="db-report-a">
        <Link href="/account/championship" target="_blank" rel="noopener" className="db-btn">{cta} <Icon name="arrowRight" size={16} stroke={2} /></Link>
      </div>
    </div>
  );
}
