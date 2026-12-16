import { NextResponse } from "next/server";
import { ApiError, fail, requireAdmin } from "@/lib/institution/server";
import { isWeekId } from "@/lib/championship/rules";
import {
  REVIEW_ACTIONS, adminDetail, adminEntry, adminList, deleteChamp, planWeeks, previewPaper, publishResults, rebuildBoards, reviewEntry, saveChamp,
  saveSettings, unpublishResults, type ReviewAction,
} from "@/lib/championship/server";

export const dynamic = "force-dynamic";

/**
 * Weekly Championship admin (admins only; lib/championship/server.ts).
 *   GET                  every championship, newest first, with entry counts for the recent ones
 *   GET ?id=             one championship with every entry (flags, contact, review)
 *   GET ?id=&uid=        one entry in full: the paper with answers, the picks, seconds per question
 *   GET ?preview=1&week=&theme=&group=&count=&sample=   a sample student's paper with answers (nothing is saved)
 *   POST {action, ...}   save | plan {weeks 1-52, prize, winners, schedule} | settings {showPrize, showStrip, prize, winners, applyToUpcoming}
 *                        | publish | unpublish | rebuild | delete | review
 */
export async function GET(req: Request) {
  try {
    const { db } = await requireAdmin(req);
    const q = new URL(req.url).searchParams;
    if (q.get("preview") === "1") {
      const week = q.get("week") ?? "";
      if (!isWeekId(week)) throw new ApiError(400, "Set the opening time first.");
      return NextResponse.json(previewPaper({ week, theme: q.get("theme"), group: q.get("group"), count: q.get("count"), sample: q.get("sample") }));
    }
    const id = q.get("id");
    const uid = q.get("uid");
    if (id && !isWeekId(id)) throw new ApiError(400, "Unknown championship.");
    if (id && uid) return NextResponse.json(await adminEntry(db, id, uid));
    if (id) return NextResponse.json(await adminDetail(db, id));
    return NextResponse.json(await adminList(db));
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: Request) {
  try {
    const { db, uid } = await requireAdmin(req);
    const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const id = typeof b.id === "string" ? b.id : "";
    const needId = () => { if (!isWeekId(id)) throw new ApiError(400, "Unknown championship."); };
    switch (b.action) {
      case "save":
        if (id) needId();
        return NextResponse.json(await saveChamp(db, uid, b));
      case "plan":
        return NextResponse.json(await planWeeks(db, uid, {
          weeks: Math.max(1, Math.min(52, Math.round(Number(b.weeks)) || 4)),
          prize: b.prize === undefined ? undefined : Number(b.prize),
          winners: b.winners === undefined ? undefined : Number(b.winners),
          schedule: b.schedule === true,
        }));
      case "settings":
        return NextResponse.json(await saveSettings(db, uid, b, b.applyToUpcoming === true));
      case "publish":
        needId();
        return NextResponse.json(await publishResults(db, uid, id));
      case "unpublish":
        needId();
        await unpublishResults(db, id);
        return NextResponse.json({ ok: true });
      case "rebuild":
        needId();
        await rebuildBoards(db, id);
        return NextResponse.json({ ok: true });
      case "delete":
        needId();
        await deleteChamp(db, id);
        return NextResponse.json({ ok: true });
      case "review": {
        needId();
        const who = typeof b.uid === "string" ? b.uid : "";
        if (!/^[A-Za-z0-9]{10,40}$/.test(who)) throw new ApiError(400, "Unknown student.");
        if (!REVIEW_ACTIONS.includes(b.review as ReviewAction)) throw new ApiError(400, "Unknown review action.");
        return NextResponse.json(await reviewEntry(db, uid, id, who, b.review as ReviewAction, { reason: b.reason, amount: b.amount, ref: b.ref, note: b.note }));
      }
      default:
        throw new ApiError(400, "Unknown action.");
    }
  } catch (e) {
    return fail(e);
  }
}
