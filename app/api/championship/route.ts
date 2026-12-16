import { NextResponse } from "next/server";
import { ApiError, caller, fail } from "@/lib/institution/server";
import { getFirestore } from "@/lib/firebase/admin";
import { clientIp, rateLimited } from "@/lib/security/rateLimit";
import { startEntry, studentView, submitEntry } from "@/lib/championship/server";
import { isWeekId } from "@/lib/championship/rules";

export const dynamic = "force-dynamic";

/**
 * The Weekly Championship for the signed-in student (lib/championship).
 *   GET  ?group=t1..t4          this week's championship, my entry, a group's leaderboard, past weeks
 *   GET  ?summary=1             just this week's championship and my result (the dashboard strip)
 *   POST {action:"start", id, consent, device}        starts my one attempt (or resumes it) - returns the paper without answers
 *   POST {action:"submit", id, answers, secs, away, camOff}   scores it on the server, by the server's clock
 *        (camOff = times the camera went off or was covered - counted in the browser; no picture is ever sent)
 */
export async function GET(req: Request) {
  try {
    const who = await caller(req);
    const limited = await rateLimited(req, "champ-view", 120, 600, who.uid);
    if (limited) return limited;
    const q = new URL(req.url).searchParams;
    const view = await studentView(await getFirestore(), who.uid, q.get("group"), q.get("summary") === "1");
    return NextResponse.json(view, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: Request) {
  try {
    const who = await caller(req);
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const id = typeof body.id === "string" ? body.id : "";
    if (!isWeekId(id)) throw new ApiError(400, "Unknown championship.");
    if (body.action === "start") {
      const limited = await rateLimited(req, "champ-start", 10, 600, who.uid);
      if (limited) return limited;
      const out = await startEntry(await getFirestore(), { uid: who.uid, email: who.email }, { id, consent: body.consent === true, device: String(body.device ?? "") }, clientIp(req));
      return NextResponse.json(out, { headers: { "Cache-Control": "no-store" } });
    }
    if (body.action === "submit") {
      const limited = await rateLimited(req, "champ-submit", 10, 600, who.uid);
      if (limited) return limited;
      const out = await submitEntry(await getFirestore(), who.uid, { id, answers: body.answers, secs: body.secs, away: body.away, camOff: body.camOff });
      return NextResponse.json(out, { headers: { "Cache-Control": "no-store" } });
    }
    throw new ApiError(400, "Unknown action.");
  } catch (e) {
    return fail(e);
  }
}
