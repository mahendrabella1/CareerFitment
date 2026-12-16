"use client";
/**
 * The Weekly Championship's camera check - required, never recorded (the
 * owner's choice; most entrants are under 18, so no video or photos are kept).
 *
 *   - before Start (or Carry on) the student turns their camera on and sees
 *     themselves; the Start button stays off until the camera is on;
 *   - during the test a small self-view sits in the corner ("Camera on - this
 *     test is supervised"), and if the camera goes off or the picture goes
 *     dark (lens covered) the questions are covered until it's back - the
 *     timer keeps running;
 *   - nothing is recorded, saved or sent: the picture never leaves this
 *     browser. The only thing sent is how many times the camera went off or
 *     was covered during the test (`offCount`, with the answers), which the
 *     admin sees as the "camera" flag.
 *
 * "Covered" = the picture stays almost black for two checks in a row (a 16×12
 * sample every 4 s, read here in the browser).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "@/app/Icons";

export type CamState = "idle" | "asking" | "on" | "off" | "covered" | "denied" | "none" | "unsupported" | "error";

export interface Camera {
  state: CamState;
  stream: MediaStream | null;
  /** Ask for the camera (or turn it back on). True when it's on. */
  start: () => Promise<boolean>;
  stop: () => void;
  /** While watching (the test is running), each time it goes off or is covered counts once. */
  watch: (on: boolean) => void;
  offCount: React.MutableRefObject<number>;
}

const DARK = 14; // mean brightness out of 255 - below this the picture is black
const CHECK_MS = 4000;

export function useCamera(): Camera {
  const [state, setState] = useState<CamState>("idle");
  const [stream, setStream] = useState<MediaStream | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const watching = useRef(false);
  const offCount = useRef(0);
  const timer = useRef<number | null>(null);
  const probe = useRef<{ video: HTMLVideoElement; canvas: HTMLCanvasElement } | null>(null);

  const count = () => { if (watching.current && document.visibilityState === "visible") offCount.current += 1; };

  const clear = () => {
    if (timer.current !== null) { window.clearInterval(timer.current); timer.current = null; }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (probe.current) probe.current.video.srcObject = null;
    setStream(null);
  };

  const stop = useCallback(() => { clear(); setState("idle"); }, []);

  const start = useCallback(async (): Promise<boolean> => {
    if (streamRef.current?.active && streamRef.current.getVideoTracks().some((t) => t.readyState === "live" && !t.muted)) { setState("on"); return true; }
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia || !window.isSecureContext) { setState("unsupported"); return false; }
    clear();
    setState("asking");
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 320 }, height: { ideal: 240 } }, audio: false });
      const track = s.getVideoTracks()[0];
      if (!track) { s.getTracks().forEach((t) => t.stop()); setState("none"); return false; }
      track.addEventListener("ended", () => { if (streamRef.current === s) { count(); clear(); setState("off"); } });
      track.addEventListener("mute", () => { if (streamRef.current === s) { count(); setState("off"); } });
      track.addEventListener("unmute", () => { if (streamRef.current === s) setState("on"); });
      streamRef.current = s;
      setStream(s);
      setState("on");
      // The covered-lens check: a tiny sample of the picture, read in this browser only.
      if (!probe.current) {
        const video = document.createElement("video");
        video.muted = true; video.playsInline = true;
        const canvas = document.createElement("canvas");
        canvas.width = 16; canvas.height = 12;
        probe.current = { video, canvas };
      }
      const { video, canvas } = probe.current;
      video.srcObject = s;
      void video.play().catch(() => { /* the check just stays quiet */ });
      let dark = 0;
      timer.current = window.setInterval(() => {
        // A paused (muted) camera is "off", not "covered" - the student needs the turn-it-back-on button.
        if (streamRef.current !== s || video.readyState < 2 || track.muted) return;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) return;
        ctx.drawImage(video, 0, 0, 16, 12);
        const px = ctx.getImageData(0, 0, 16, 12).data;
        let sum = 0;
        for (let i = 0; i < px.length; i += 4) sum += 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
        const mean = sum / (px.length / 4);
        if (mean < DARK) {
          dark += 1;
          if (dark === 2) { count(); setState("covered"); }
        } else if (dark) {
          dark = 0;
          setState((st) => (st === "covered" ? "on" : st));
        }
      }, CHECK_MS);
      return true;
    } catch (e) {
      const name = (e as { name?: string })?.name ?? "";
      setState(name === "NotAllowedError" || name === "SecurityError" ? "denied" : name === "NotFoundError" || name === "OverconstrainedError" ? "none" : "error");
      return false;
    }
  }, []);

  const watch = useCallback((on: boolean) => { watching.current = on; if (on) offCount.current = 0; }, []);

  useEffect(() => () => { clear(); }, []);

  return { state, stream, start, stop, watch, offCount };
}

/** The student's own picture, mirrored like a mirror. */
export function CamPreview({ stream, className }: { stream: MediaStream | null; className?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    v.srcObject = stream;
    if (stream) void v.play().catch(() => { /* autoplay of a muted video is allowed; ignore */ });
  }, [stream]);
  return <video ref={ref} className={className} muted playsInline autoPlay aria-label="Your camera" />;
}

const HELP: Partial<Record<CamState, string>> = {
  denied: "Your browser blocked the camera. Click the camera or lock icon next to the web address, choose Allow, then press the button again.",
  none: "We couldn't find a camera. Use a phone or a laptop with a camera to take part.",
  unsupported: "This browser can't use the camera here. Open the page in Chrome, Edge, Safari or Firefox.",
  error: "The camera couldn't start - another app may be using it. Close that app and try again.",
  off: "Your camera went off. Turn it back on to carry on.",
  covered: "We can't see you - the camera may be covered or the room too dark.",
};

/** Before Start: turn the camera on and see yourself. */
export function CameraCheck({ cam }: { cam: Camera }) {
  const on = cam.state === "on";
  return (
    <div className={`chc${on ? " is-on" : ""}`}>
      <style dangerouslySetInnerHTML={{ __html: CAM_CSS }} />
      <div className="chc-view">
        {cam.stream ? <CamPreview stream={cam.stream} className="chc-video" /> : <span className="chc-ph"><Icon name="user" size={30} stroke={1.6} /></span>}
      </div>
      <div className="chc-text">
        <b>{on ? "Camera on - you're ready" : "Turn on your camera"}</b>
        <small>{on
          ? "Keep your face in view for the whole test. Nothing is recorded or sent - only you see this picture."
          : "This test is supervised: your camera stays on while you take it. Nothing is recorded or sent - the picture stays on your device."}</small>
        {HELP[cam.state] && <small className="chc-help">{HELP[cam.state]}</small>}
        {!on && (
          <button type="button" className="fp-btn fp-btn-sm" disabled={cam.state === "asking"} onClick={() => void cam.start()}>
            <Icon name="video" size={14} stroke={2} /> {cam.state === "asking" ? "Waiting for permission…" : cam.state === "idle" ? "Turn on my camera" : "Try again"}
          </button>
        )}
      </div>
    </div>
  );
}

/** During the test: the self-view in the corner, and a cover over the questions while the camera is off or covered. */
export function CamSupervision({ cam }: { cam: Camera }) {
  const on = cam.state === "on";
  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: CAM_CSS }} />
      <div className={`chs${on ? "" : " is-off"}`} aria-live="polite">
        {cam.stream && <CamPreview stream={cam.stream} className="chs-video" />}
        <span className="chs-l"><i />{on ? "Camera on · supervised" : "Camera off"}</span>
      </div>
      {!on && (
        <div className="chs-cover" role="alertdialog" aria-label="Your camera is off">
          <div className="chs-card">
            <Icon name="video" size={26} stroke={1.8} />
            <b>{cam.state === "covered" ? "We can't see you" : "Your camera is off"}</b>
            <p>{HELP[cam.state] ?? "Turn your camera back on to carry on."} The timer keeps running, and this is noted on your entry.</p>
            {cam.state !== "covered" && (
              <button type="button" className="fp-btn fp-btn-pri" disabled={cam.state === "asking"} onClick={() => void cam.start()}>
                {cam.state === "asking" ? "Waiting for permission…" : "Turn the camera back on"}
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
}

const CAM_CSS = `
.chc{display:flex;gap:12px;align-items:flex-start;padding:10px;border:1px dashed #d6d3cd;border-radius:10px;background:#fcfbf9}
.chc.is-on{border-style:solid;border-color:#86efac;background:#f0fdf4}
.chc-view{flex:none;width:96px;height:72px;border-radius:8px;overflow:hidden;background:#e7e5e4;display:grid;place-items:center;color:#78716c}
.chc-video,.chs-video{width:100%;height:100%;object-fit:cover;transform:scaleX(-1);display:block}
.chc-text{display:grid;gap:4px;min-width:0}
.chc-text b{font-size:14px}
.chc-text small{font-size:12.5px;line-height:1.45;color:#57534e}
.chc-text .chc-help{color:#b42318}
.chc-text .fp-btn{justify-self:start;margin-top:2px}
.chs{position:fixed;right:16px;bottom:16px;z-index:60;width:150px;border-radius:10px;overflow:hidden;background:#1c1917;box-shadow:0 8px 24px -8px rgba(0,0,0,.45);border:2px solid #22c55e}
.chs.is-off{border-color:#ef4444}
.chs .chs-video{height:112px}
.chs-l{display:flex;align-items:center;gap:6px;padding:5px 8px;font-size:11.5px;font-weight:600;color:#fff;background:#1c1917}
.chs-l i{width:7px;height:7px;border-radius:50%;background:#22c55e;flex:none}
.chs.is-off .chs-l i{background:#ef4444}
.chs-cover{position:fixed;inset:0;z-index:55;background:rgba(28,25,23,.72);display:grid;place-items:center;padding:20px}
.chs-card{max-width:420px;background:#fff;border-radius:14px;padding:22px;display:grid;gap:8px;justify-items:center;text-align:center;color:#1c1917}
.chs-card b{font-size:18px}
.chs-card p{margin:0;font-size:14px;line-height:1.55;color:#44403c}
@media (max-width:640px){.chs{width:96px;right:10px;bottom:10px}.chs .chs-video{height:72px}.chs-l{font-size:10px;padding:4px 6px}}
@media print{.chs,.chs-cover{display:none}}
`;
