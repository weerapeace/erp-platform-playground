"use client";

/**
 * ✂️ VideoTrimmer — ตัวตัดคลิปของกลาง (ฝังเล่นในหน้า ไม่ดาวน์โหลดไฟล์)
 *   เล่น → หยุดตรงไหน → กด "เริ่มช่วงนี้" / "จบช่วงนี้" = ใส่เวลาให้เอง · ขยับทีละ ½ วิ · แถบเวลา (กด = กระโดด)
 *   สลับ "ทั้งคลิป" (หาจุดตัด) / "เฉพาะช่วง" (วนดูผลที่ตัด) · ตั้งจบแล้วสลับไปดูเฉพาะช่วงให้เอง
 *   ปุ่มลัด: I = เริ่มช่วงนี้ · O = จบช่วงนี้ · Space = เล่น/หยุด (ไม่ทำงานตอนพิมพ์ในช่อง · ต้องคลิกนอกวิดีโอก่อน)
 *   YouTube / TikTok = รู้เวลาที่เล่นอยู่ (คุยกับตัวเล่นด้วย postMessage) · Pinterest / Instagram = บอกเวลาไม่ได้ → พิมพ์เวลาเอง
 *   ใช้ใน: ป๊อปเพิ่ม/แก้ช็อต (/misc/learn แท็บ Video Shot) · เล่นอย่างเดียวใช้ VideoSegmentPlayer (index.tsx)
 * กติกาลิงก์ = lib/video-shot · คู่มือ docs/learning-center.md
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { formatTimeText, parseTimeText } from "@/lib/learn";
import { parseShotLink, SHOT_PLATFORMS, shotEmbedSrc, youtubeThumb } from "@/lib/video-shot";
import { VideoSegmentPlayer } from "./index";

type Range = { start: number | null; end: number | null };
type Props = Range & {
  url: string;
  onChange: (r: Range) => void;
  thumb?: string | null;
  title?: string | null;
  /** ปุ่มลัด I / O / Space (ค่าเริ่ม: เปิด) */
  keyboard?: boolean;
  className?: string;
};

const r1 = (n: number) => Math.round(n * 10) / 10;
const fmt = (n: number | null) => formatTimeText(n, { tenths: true });
const parse = (d: unknown): Record<string, unknown> | null => {
  if (d && typeof d === "object") return d as Record<string, unknown>;
  if (typeof d === "string" && d.startsWith("{")) { try { return JSON.parse(d) as Record<string, unknown>; } catch { return null; } }
  return null;
};
const typing = (el: EventTarget | null) => {
  const n = el as HTMLElement | null;
  return !!n && (n.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(n.tagName));
};

/** ช่องเวลา: พิมพ์ได้ (1:02 / 62 / 1:02.5) + ปุ่ม −½ / +½ */
function TimeBox({ label, value, onCommit, onNudge, placeholder }: {
  label: string; value: number | null; placeholder: string;
  onCommit: (v: number | null) => void; onNudge: (d: number) => void;
}) {
  const t = useT();
  const [txt, setTxt] = useState(fmt(value));
  const [focus, setFocus] = useState(false);
  useEffect(() => { if (!focus) setTxt(fmt(value)); }, [value, focus]);
  const commit = () => {
    const s = txt.trim();
    if (!s) { onCommit(null); return; }
    const v = parseTimeText(s, { tenths: true });
    if (v === null) setTxt(fmt(value)); else onCommit(v);
  };
  const nb = "h-9 w-9 shrink-0 text-[12px] font-medium text-slate-500 hover:bg-slate-50 disabled:opacity-40";
  return (
    <div>
      <span className="mb-0.5 block text-[11px] text-slate-500">{label}</span>
      <div className="flex h-9 overflow-hidden rounded-lg border border-slate-200 bg-white">
        <button type="button" className={`${nb} border-r border-slate-200`} onClick={() => onNudge(-0.5)} disabled={value === null} title={t("ถอย ½ วินาที", "Back ½ second")} aria-label={t(`${label} ถอย ½ วินาที`, `${label} back ½ second`)}>−½</button>
        <input value={txt} onChange={(e) => setTxt(e.target.value)} onFocus={() => setFocus(true)}
          onBlur={() => { setFocus(false); commit(); }} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); (e.target as HTMLInputElement).blur(); } }}
          placeholder={placeholder} inputMode="decimal" aria-label={label}
          className="min-w-0 flex-1 bg-transparent px-1 text-center text-[13px] font-medium tabular-nums outline-none" />
        <button type="button" className={`${nb} border-l border-slate-200`} onClick={() => onNudge(0.5)} disabled={value === null} title={t("เดินหน้า ½ วินาที", "Forward ½ second")} aria-label={t(`${label} เดินหน้า ½ วินาที`, `${label} forward ½ second`)}>+½</button>
      </div>
    </div>
  );
}

export function VideoTrimmer({ url, start, end, onChange, thumb, title, keyboard = true, className = "" }: Props) {
  const t = useT();
  const link = useMemo(() => parseShotLink(url), [url]);
  const platform = link?.platform ?? null;
  const id = link?.id ?? null;
  const trackable = platform === "youtube" || platform === "tiktok";
  const [loaded, setLoaded] = useState(false);
  const [cur, setCur] = useState(start ?? 0);
  const [dur, setDur] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [view, setView] = useState<"full" | "seg">(start !== null && end !== null ? "seg" : "full");
  const [track, setTrack] = useState<"wait" | "ok" | "fail">("wait");
  const ref = useRef<HTMLIFrameElement>(null);
  const lastJump = useRef(0);
  const live = useRef({ start, end, view, cur, playing });
  live.current = { start, end, view, cur, playing };

  useEffect(() => { setLoaded(false); setTrack("wait"); setDur(0); setPlaying(false); }, [url]);

  const origin = typeof window !== "undefined" ? window.location.origin : undefined;
  const src = useMemo(() => (trackable && id ? shotEmbedSrc(platform!, id, { autoplay: true, origin }) : null), [trackable, platform, id, origin]);

  const send = useCallback((ytFunc: string, ytArgs: unknown[], ttType: string, ttValue?: unknown) => {
    const w = ref.current?.contentWindow;
    if (!w) return;
    if (platform === "youtube") w.postMessage(JSON.stringify({ event: "command", func: ytFunc, args: ytArgs }), "*");
    else w.postMessage({ type: ttType, value: ttValue, "x-tiktok-player": true }, "*");
  }, [platform]);
  const seek = useCallback((sec: number) => {
    const v = Math.max(0, r1(sec));
    lastJump.current = Date.now();
    setCur(v);
    send("seekTo", [v, true], "seekTo", v);
  }, [send]);
  const playVideo = useCallback(() => send("playVideo", [], "play"), [send]);
  const pauseVideo = useCallback(() => send("pauseVideo", [], "pause"), [send]);
  const togglePlay = useCallback(() => { if (live.current.playing) pauseVideo(); else playVideo(); }, [playVideo, pauseVideo]);

  // ฟังเวลา/สถานะจากตัวเล่น · โหมดเฉพาะช่วง = ถึงเวลาจบแล้ววนกลับต้นช่วง
  useEffect(() => {
    if (!loaded || !trackable) return;
    const onTime = (c: number) => {
      if (!Number.isFinite(c)) return;
      setTrack("ok");
      const L = live.current;
      if (Date.now() - lastJump.current < 700) return;
      if (L.view === "seg" && L.end !== null && c >= L.end - 0.15) { seek(L.start ?? 0); return; }
      setCur(r1(c));
    };
    const onMsg = (e: MessageEvent) => {
      if (!ref.current || e.source !== ref.current.contentWindow) return;
      const d = parse(e.data);
      if (!d) return;
      if (platform === "youtube") {
        if (d.event === "onReady") {
          const L = live.current;
          if (L.view === "seg" && L.start) seek(L.start);
        }
        if (d.event === "onStateChange") { const s = Number(d.info); setPlaying(s === 1 || s === 3); return; }
        const info = (d.info && typeof d.info === "object" ? d.info : null) as { currentTime?: number; duration?: number; playerState?: number } | null;
        if (!info) return;
        if (typeof info.duration === "number" && info.duration > 0) setDur(info.duration);
        if (typeof info.playerState === "number") setPlaying(info.playerState === 1 || info.playerState === 3);
        if (typeof info.currentTime === "number") onTime(info.currentTime);
        return;
      }
      if (!d["x-tiktok-player"]) return;
      if (d.type === "onPlayerReady") {
        const L = live.current;
        if (L.view === "seg" && L.start) seek(L.start);
        playVideo();
      } else if (d.type === "onStateChange") {
        const s = Number(d.value);
        setPlaying(s === 1 || s === 3);
      } else if (d.type === "onCurrentTime") {
        const v = (d.value ?? {}) as { currentTime?: number; duration?: number };
        if (typeof v.duration === "number" && v.duration > 0) setDur(v.duration);
        onTime(Number(v.currentTime));
      } else if (d.type === "onError") setTrack("fail");
    };
    window.addEventListener("message", onMsg);
    const timer = setTimeout(() => setTrack((x) => (x === "ok" ? x : "fail")), 8000);
    return () => { window.removeEventListener("message", onMsg); clearTimeout(timer); };
  }, [loaded, trackable, platform, seek, playVideo]);

  const onLoad = () => {
    if (platform !== "youtube") return;
    // ขอให้ YouTube ส่งเวลา/ความยาว/สถานะกลับมา (โปรโตคอลเดียวกับ IFrame API)
    ref.current?.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: "trim", channel: "widget" }), "*");
    send("addEventListener", ["onStateChange"], "");
    send("addEventListener", ["onReady"], "");
  };

  const max = dur > 0 ? dur : Number.POSITIVE_INFINITY;
  const setStart = useCallback((v: number | null) => {
    if (v === null) { onChange({ start: null, end }); return; }
    const s = Math.min(Math.max(0, r1(v)), max);
    let e = end;
    if (e !== null && e <= s) e = Number.isFinite(max) ? Math.min(max, r1(s + 1)) : r1(s + 1);
    onChange({ start: s, end: e });
  }, [end, max, onChange]);
  const setEnd = useCallback((v: number | null) => {
    if (v === null) { onChange({ start, end: null }); return; }
    const e = Math.min(Math.max(0.5, r1(v)), max);
    let s = start;
    if (s !== null && s >= e) s = Math.max(0, r1(e - 1));
    onChange({ start: s, end: e });
  }, [start, max, onChange]);

  const markStart = useCallback(() => setStart(live.current.cur), [setStart]);
  const markEnd = useCallback(() => {
    const e = live.current.cur;
    setEnd(e);
    // ตั้งเริ่ม+จบครบ → สลับไปวนดูเฉพาะช่วงให้เอง
    setView("seg");
    const s = live.current.start;
    const st = s !== null && s < e ? s : Math.max(0, e - 1);
    seek(st);
    playVideo();
  }, [setEnd, seek, playVideo]);
  const switchView = (v: "full" | "seg") => {
    setView(v);
    if (v === "seg" && loaded) { seek(start ?? 0); playVideo(); }
  };

  // ปุ่มลัดบนคีย์บอร์ด (ใช้รหัสปุ่ม → แป้นไทยก็กดได้)
  const canMark = loaded && trackable && track === "ok";
  useEffect(() => {
    if (!keyboard || !canMark) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
      if (e.code === "KeyI") { e.preventDefault(); markStart(); }
      else if (e.code === "KeyO") { e.preventDefault(); markEnd(); }
      else if (e.code === "Space") { e.preventDefault(); togglePlay(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [keyboard, canMark, markStart, markEnd, togglePlay]);

  const boxes = (
    <div className="grid grid-cols-2 gap-2">
      <TimeBox label={t("เริ่มที่", "Start")} value={start} placeholder="0:00" onCommit={setStart}
        onNudge={(d) => { const v = Math.max(0, r1((start ?? 0) + d)); setStart(v); if (canMark) seek(v); }} />
      <TimeBox label={t("จบที่ (ว่าง = ถึงจบคลิป)", "End (blank = to the end)")} value={end} placeholder={dur ? fmt(r1(dur)) : "1:08"} onCommit={setEnd}
        onNudge={(d) => { const v = r1((end ?? 0) + d); setEnd(v); if (canMark) seek(v); }} />
    </div>
  );
  const rangeLine = start !== null || end !== null ? (
    <p className="text-[12px] text-slate-500">
      <Icon name="scissors" /> {t("ช่วง", "Range")} {fmt(start ?? 0)} – {end !== null ? fmt(end) : t("จบคลิป", "end")}
      {end !== null && ` · ${r1(end - (start ?? 0))} ${t("วิ", "s")}`}
      {view === "seg" && end !== null && canMark && ` · ${t("วนเล่น", "looping")}`}
    </p>
  ) : null;

  // ยังไม่มีลิงก์
  if (!link) {
    return (
      <div className={`space-y-2 ${className}`}>
        <div className="flex aspect-video w-full flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 text-center text-[13px] text-slate-400">
          <Icon name="movie" className="text-2xl" />
          {t("วางลิงก์คลิปทางซ้าย แล้วตัวอย่างจะขึ้นตรงนี้", "Paste a clip link and the preview shows up here")}
        </div>
        {boxes}
      </div>
    );
  }

  // Pinterest / Instagram — บอกเวลาไม่ได้ → เล่นทั้งคลิป + พิมพ์เวลาเอง
  if (!trackable) {
    return (
      <div className={`space-y-2 ${className}`}>
        <VideoSegmentPlayer key={`${url}|${start}|${end}`} url={url} start={start} end={end} thumb={thumb || null} title={title} />
        <p className="text-[12px] text-amber-800">{t(`${SHOT_PLATFORMS[link.platform].label} ไม่บอกเวลาที่เล่นอยู่ — พิมพ์เวลาเริ่ม/จบเอง`, `${SHOT_PLATFORMS[link.platform].label} doesn't report the playing time — type start/end yourself`)}</p>
        {boxes}
      </div>
    );
  }

  const poster = thumb || (platform === "youtube" && id ? youtubeThumb(id) : null);
  const box = platform === "youtube" ? "aspect-video w-full" : "mx-auto aspect-[9/16] h-[34vh] lg:h-[50vh]";
  const pct = (n: number) => `${Math.min(100, Math.max(0, (n / dur) * 100))}%`;
  const segBtn = (on: boolean) => `px-2.5 py-1 text-[11px] font-medium ${on ? "bg-indigo-50 text-indigo-700" : "text-slate-500 hover:bg-slate-50"}`;

  return (
    <div className={`space-y-2 ${className}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium text-slate-500">{t("ตัดคลิป", "Trim clip")}</span>
        <div className="inline-flex overflow-hidden rounded-lg border border-slate-200 bg-white" role="group" aria-label={t("ดูแบบ", "View")}>
          <button type="button" aria-pressed={view === "full"} onClick={() => switchView("full")} className={segBtn(view === "full")}>{t("ทั้งคลิป", "Whole clip")}</button>
          <button type="button" aria-pressed={view === "seg"} onClick={() => switchView("seg")} className={`${segBtn(view === "seg")} border-l border-slate-200`}>{t("เฉพาะช่วง", "Range only")}</button>
        </div>
      </div>

      <div className={`relative overflow-hidden rounded-xl bg-slate-900 ${box}`}>
        {loaded && src ? (
          <iframe ref={ref} key={src} src={src} onLoad={onLoad} title={title || t("คลิปที่จะตัด", "Clip to trim")}
            className="absolute inset-0 h-full w-full border-0" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
        ) : (
          <button type="button" onClick={() => setLoaded(true)} disabled={!src}
            className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-white/90 hover:text-white disabled:cursor-not-allowed">
            {poster && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={poster} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(e) => { e.currentTarget.style.display = "none"; }}
                className="absolute inset-0 h-full w-full object-cover opacity-70" />
            )}
            <span className="relative flex h-12 w-12 items-center justify-center rounded-full bg-black/40 text-xl"><Icon name="player-play" /></span>
            <span className="relative rounded-full bg-black/40 px-2.5 py-0.5 text-xs">{src ? t("กดเล่นเพื่อเริ่มตัด", "Play to start trimming") : t("ลิงก์สั้นนี้ต้องบันทึกก่อนถึงเล่นได้", "Save this short link first to play it")}</span>
          </button>
        )}
      </div>

      {loaded && dur > 0 && (
        <div>
          <div role="slider" tabIndex={0} aria-label={t("แถบเวลา", "Timeline")} aria-valuemin={0} aria-valuemax={Math.round(dur)} aria-valuenow={Math.round(cur)}
            onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); seek(((e.clientX - r.left) / r.width) * dur); }}
            onKeyDown={(e) => { if (e.key === "ArrowLeft") { e.preventDefault(); seek(cur - 1); } else if (e.key === "ArrowRight") { e.preventDefault(); seek(cur + 1); } }}
            className="relative h-6 cursor-pointer rounded-md bg-slate-100">
            {(start !== null || end !== null) && (
              <div className="absolute inset-y-0 border-x-2 border-indigo-500 bg-indigo-100" style={{ left: pct(start ?? 0), width: `calc(${pct(end ?? dur)} - ${pct(start ?? 0)})` }} />
            )}
            <div className="pointer-events-none absolute -inset-y-1 w-0.5 bg-rose-500" style={{ left: pct(cur) }} />
          </div>
          <div className="mt-0.5 flex justify-between text-[11px] tabular-nums text-slate-400"><span>{fmt(cur)}</span><span>{fmt(r1(dur))}</span></div>
        </div>
      )}

      {loaded && track === "fail" && <p className="text-[12px] text-amber-800">{t("ตัวเล่นไม่บอกเวลา — พิมพ์เวลาเริ่ม/จบเองได้", "The player isn't reporting the time — type start/end yourself")}</p>}

      <div className="flex gap-2">
        <button type="button" onClick={togglePlay} disabled={!canMark} aria-label={playing ? t("หยุด", "Pause") : t("เล่น", "Play")}
          className="inline-flex h-9 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40"><Icon name={playing ? "player-pause" : "player-play"} /></button>
        <button type="button" onClick={markStart} disabled={!canMark} title={t("ปุ่มลัด I", "Shortcut I")} aria-label={t("เริ่มช่วงนี้ (ปุ่มลัด I)", "Start here (shortcut I)")}
          className="inline-flex h-9 flex-1 items-center justify-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 text-[13px] font-medium text-indigo-700 hover:bg-indigo-100 disabled:opacity-40">
          <Icon name="flag" /> {t("เริ่มช่วงนี้", "Start here")}{canMark && <span className="tabular-nums font-normal">{` ${fmt(cur)}`}</span>}
        </button>
        <button type="button" onClick={markEnd} disabled={!canMark} title={t("ปุ่มลัด O", "Shortcut O")} aria-label={t("จบช่วงนี้ (ปุ่มลัด O)", "End here (shortcut O)")}
          className="inline-flex h-9 flex-1 items-center justify-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 text-[13px] font-medium text-indigo-700 hover:bg-indigo-100 disabled:opacity-40">
          <Icon name="flag-check" /> {t("จบช่วงนี้", "End here")}
        </button>
      </div>

      {boxes}
      {rangeLine}
      {keyboard && canMark && (
        <p className="hidden text-[11px] text-slate-400 lg:block"><Icon name="keyboard" /> {t("ปุ่มลัด: I = เริ่มช่วงนี้ · O = จบช่วงนี้ · Space = เล่น/หยุด (คลิกนอกวิดีโอก่อน)", "Shortcuts: I = start here · O = end here · Space = play/pause (click outside the video first)")}</p>
      )}
    </div>
  );
}

export default VideoTrimmer;
