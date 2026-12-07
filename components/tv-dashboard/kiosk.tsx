"use client";
/**
 * 📺 ตัวเล่นจอทีวี (ของกลาง) — ใช้ 2 ที่: /tv (ทีวีจริง · โทเคน) และ /admin/tv (ดูตัวอย่างทีวีใน ERP)
 *   · วนแผนกตาม playlist (วินาทีต่อจอ · ข้ามจอว่าง) · ดึงข้อมูลใหม่เองทุก 60 วิ · ข้อมูลเก่าเกินกำหนด = แถบ "ข้อมูลไม่อัปเดต"
 *   · รีโมต: OK/Play = หยุด/เล่นต่อ (เล่นต่อเองตามเวลาที่ตั้ง) · ซ้าย/ขวา = เปลี่ยนแผนก · ปุ่มอื่นไม่ทำอะไร · กด Back ไม่ออกจากหน้า
 *   · คำใบ้บนจอ 3 วิหลังกดปุ่ม (◀ แผนกก่อน · แผนกนี้ · แผนกถัดไป ▶ + จุดตำแหน่ง)
 *   · กันจอค้างภาพ: ขยับทั้งจอ 2 พิกเซลทุก 5 นาที · กลางคืน = นาฬิกาลอยไปมา หรือหรี่จอ
 *   · แถบแดงตัวใหญ่เมื่อ widget เข้ากฎ "เป็นสีแดง" · เสียงข่าวดี (งานใหม่/งานปิด) ใช้ช่วงเงียบเดียวกับ Discord
 *   · เสียงเตือนกล่องแดง (ดังซ้ำทุก N นาทีถ้ายังแดง · ดังได้แม้ช่วงเงียบ Discord ถ้าตั้งไว้) · เสียงข้อมูลไม่อัปเดต · กลางคืนเงียบทุกเสียง
 *   · ไฟล์เสียงที่อัด/อัปไว้ = ./tv-sound (ช่องแผนก → ช่องกลาง → เสียงสังเคราะห์)
 *   · ไม่มีปุ่ม/ลิงก์ให้กด ไม่เขียนข้อมูลใด ๆ (โทเคนใช้ได้แค่ GET /api/tv/feed + GET /api/tv/sounds?key=)
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { activeScreens, alertSoundDue, isAlert, isNightAt, lookFlags, lookForDept, workDiff, type TvLookFlags, type TvSettings } from "@/lib/tv-dashboard";
import type { DeptKey } from "@/lib/dept-status";
import { playTvSound, syncTvSounds, unlockTvSound, type TvSoundFetcher } from "./tv-sound";
import type { TvFeed, TvScreenData } from "@/lib/tv-dashboard-server";
import { TvStage, TvScreenView, alertsOf, HEAD_H } from "./screen";

type Feed = TvFeed & { device?: { name: string } };
type Fetcher = () => Promise<{ ok: true; data: Feed } | { ok: false; status: number; error: string; code?: string }>;

const POLL_MS = 60_000;
const RETRY_MS = 20_000;
const HINT_MS = 3_500;

const PLAY_KEYS = new Set(["Enter", "NumpadEnter", " ", "MediaPlayPause", "MediaPlay", "MediaPause", "Select", "Accept"]);
const PLAY_CODES = new Set([13, 23, 66, 85, 126, 127, 179]);   // Enter · DPAD_CENTER · ENTER(Android) · PLAY_PAUSE · PLAY · PAUSE · MediaPlayPause

/** กล่องแดงตอนนี้ (แผนก|widget) — ใช้เล่นเสียงเตือนตอนกล่องเพิ่งแดง */
function redKeys(screens: TvScreenData[]): Map<string, DeptKey> {
  const m = new Map<string, DeptKey>();
  for (const sc of screens) for (const w of sc.layout.widgets) if (isAlert(sc.summary, w)) m.set(`${sc.dept}|${w.id}`, sc.dept);
  return m;
}

export function TvKiosk({ fetcher, soundFetcher, preview = false, onError }: { fetcher: Fetcher; soundFetcher?: TvSoundFetcher; preview?: boolean; onError?: (msg: string) => void }) {
  const [feed, setFeed] = useState<Feed | null>(null);
  const [fatal, setFatal] = useState<{ msg: string; code?: string } | null>(null);
  const [lastOk, setLastOk] = useState<number | null>(null);
  const [now, setNow] = useState(() => new Date());
  const [idx, setIdx] = useState(0);
  const [pausedAt, setPausedAt] = useState<number | null>(null);
  const [hintUntil, setHintUntil] = useState(0);
  const [cheer, setCheer] = useState<{ text: string; until: number } | null>(null);
  const [slideAt, setSlideAt] = useState(() => Date.now());
  const prevIds = useRef<Map<string, Set<string>>>(new Map());
  const prevRed = useRef<Set<string> | null>(null);
  const lastAlertAt = useRef<number | null>(null);
  const bootAt = useRef(Date.now());
  const settings: TvSettings | null = feed?.settings ?? null;

  // ── ดึงข้อมูล (วนเอง) ──
  const load = useCallback(async () => {
    const r = await fetcher().catch(() => ({ ok: false as const, status: 0, error: "เชื่อมต่อไม่ได้" }));
    if (r.ok) {
      setFatal(null);
      setLastOk(Date.now());
      setFeed((old) => {
        const s = r.data.settings;
        const nowD = new Date();
        const silentNight = isNightAt(s.night, nowD);
        if (soundFetcher) void syncTvSounds(r.data.sounds ?? [], soundFetcher);
        let played = false;
        // เสียงเตือน: กล่องเพิ่งแดง → ดังทันที · ยังแดงอยู่ → ดังซ้ำทุก alertRepeatMin · ดังได้แม้ช่วงเงียบ Discord ถ้าตั้งไว้ · กลางคืนเงียบ
        const red = redKeys(r.data.screens);
        const redSet = new Set(red.keys());
        if (s.sound.on && s.sound.alert && !silentNight && (!r.data.quiet || s.sound.alertIgnoreQuiet)
          && alertSoundDue(prevRed.current, redSet, lastAlertAt.current, Date.now(), s.sound.alertRepeatMin)) {
          const fresh = [...redSet].find((k) => !prevRed.current?.has(k)) ?? [...redSet][0];
          playTvSound("alert", red.get(fresh) ?? null, s.sound.volume);
          lastAlertAt.current = Date.now(); played = true;
        }
        if (!prevRed.current && redSet.size) lastAlertAt.current = Date.now();
        if (!redSet.size) lastAlertAt.current = null;
        prevRed.current = redSet;
        // เสียงข่าวดี: งานใหม่เข้า / งานปิด (เทียบกับรอบก่อน · เสียงตามแผนกที่เกิด) — เงียบตามช่วงเงียบ Discord + กลางคืน
        if (old && s.sound.on && !r.data.quiet && !silentNight) {
          let added = 0, removed = 0, doneDept: DeptKey | null = null, newDept: DeptKey | null = null;
          for (const sc of r.data.screens) {
            const d = workDiff(prevIds.current.get(sc.dept) ?? null, new Set(sc.workIds));
            added += d.added; removed += d.removed;
            if (d.removed && !doneDept) doneDept = sc.dept;
            if (d.added && !newDept) newDept = sc.dept;
          }
          if (removed > 0 && s.sound.doneWork) { if (!played) playTvSound("done", doneDept, s.sound.volume); setCheer({ text: `ปิดงานแล้ว ${removed} งาน`, until: Date.now() + 8000 }); }
          else if (added > 0 && s.sound.newWork) { if (!played) playTvSound("new", newDept, s.sound.volume); setCheer({ text: `งานใหม่เข้า ${added} งาน`, until: Date.now() + 8000 }); }
        }
        for (const sc of r.data.screens) prevIds.current.set(sc.dept, new Set(sc.workIds));
        return r.data;
      });
      return true;
    }
    if (r.status === 401 || r.status === 403) { setFatal({ msg: r.error, code: (r as { code?: string }).code }); }
    onError?.(r.error);
    return false;
  }, [fetcher, soundFetcher, onError]);

  useEffect(() => {
    let alive = true;
    let t: ReturnType<typeof setTimeout>;
    const tick = async () => {
      const ok = await load();
      if (alive) t = setTimeout(tick, ok ? POLL_MS : RETRY_MS);
    };
    void tick();
    return () => { alive = false; clearTimeout(t); };
  }, [load]);

  // นาฬิกา (ทุก 1 วิ) · รีโหลดหน้าเองหลังเปิดค้าง 12 ชม. ตอนกลางคืน (กันเบราว์เซอร์กล่องเก่ากินแรม)
  useEffect(() => {
    const t = setInterval(() => {
      const d = new Date();
      setNow(d);
      if (!preview && settings && Date.now() - bootAt.current > 12 * 3600_000 && isNightAt(settings.night, d)) window.location.reload();
    }, 1000);
    return () => clearInterval(t);
  }, [preview, settings]);

  const screens = useMemo(() => (feed && settings ? activeScreens(settings, feed.screens) : []), [feed, settings]);
  const cur: TvScreenData | null = screens.length ? screens[idx % screens.length] : null;
  const seconds = settings?.playlist.find((p) => p.dept === cur?.dept)?.seconds ?? 30;
  const night = !!settings && isNightAt(settings.night, now);
  const paused = pausedAt != null;

  // วนจอ
  useEffect(() => {
    if (paused || screens.length < 2 || night) return;
    const t = setTimeout(() => { setIdx((i) => (i + 1) % screens.length); setSlideAt(Date.now()); }, seconds * 1000);
    return () => clearTimeout(t);
  }, [idx, paused, screens.length, seconds, night, slideAt]);

  // หยุดค้างนานเกิน → เล่นต่อเอง
  useEffect(() => {
    if (pausedAt == null || !settings) return;
    const left = pausedAt + settings.resumeMin * 60_000 - Date.now();
    const t = setTimeout(() => { setPausedAt(null); setSlideAt(Date.now()); setHintUntil(Date.now() + HINT_MS); }, Math.max(0, left));
    return () => clearTimeout(t);
  }, [pausedAt, settings]);

  // ── รีโมต ──
  const step = useCallback((d: number) => {
    if (!screens.length) return;
    setIdx((i) => (i + d + screens.length) % screens.length);
    setSlideAt(Date.now());
    setHintUntil(Date.now() + HINT_MS);
  }, [screens.length]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (preview && (e.target as HTMLElement | null)?.closest?.("input,textarea,select,[contenteditable]")) return;
      unlockTvSound();   // ปลดล็อกเสียงด้วยการกดปุ่มครั้งแรก (เบราว์เซอร์บางตัวไม่ให้เล่นเสียงเองก่อนมีคนกด)
      if (e.key === "ArrowLeft" || e.keyCode === 21) { e.preventDefault(); step(-1); return; }
      if (e.key === "ArrowRight" || e.keyCode === 22) { e.preventDefault(); step(1); return; }
      if (PLAY_KEYS.has(e.key) || PLAY_CODES.has(e.keyCode)) {
        e.preventDefault();
        setPausedAt((p) => (p == null ? Date.now() : null));
        setSlideAt(Date.now());
        setHintUntil(Date.now() + HINT_MS);
        return;
      }
      if (preview) return;
      // ปุ่มอื่นทั้งหมดไม่ทำอะไร (กันเลื่อนหน้า/ออกจากหน้า)
      if (!e.ctrlKey && !e.metaKey) e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [preview, step]);

  // กด Back ของรีโมต = อยู่หน้าเดิม · กันจอดับ (Wake Lock ถ้าเบราว์เซอร์รองรับ)
  useEffect(() => {
    if (preview) return;
    history.pushState({ tv: 1 }, "");
    const onPop = () => { history.pushState({ tv: 1 }, ""); setHintUntil(Date.now() + HINT_MS); };
    window.addEventListener("popstate", onPop);
    let lock: { release: () => Promise<void> } | null = null;
    const nav = navigator as unknown as { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } };
    const askLock = () => { nav.wakeLock?.request("screen").then((l) => { lock = l; }).catch(() => { /* ไม่รองรับ = ใช้ค่าตั้งกล่องแทน */ }); };
    askLock();
    const onVis = () => { if (document.visibilityState === "visible") askLock(); };
    document.addEventListener("visibilitychange", onVis);
    return () => { window.removeEventListener("popstate", onPop); document.removeEventListener("visibilitychange", onVis); void lock?.release().catch(() => {}); };
  }, [preview]);

  // ── วาด ──
  const stale = lastOk != null && settings ? now.getTime() - lastOk > settings.staleMin * 60_000 : false;
  const staleMin = lastOk ? Math.round((now.getTime() - lastOk) / 60_000) : 0;
  // เสียงข้อมูลไม่อัปเดต — ดังครั้งเดียวตอนแถบขึ้น (ปิดไว้เป็นค่าเริ่มต้น) · กลางคืน/ช่วงเงียบไม่ดัง
  const staleSounded = useRef(false);
  useEffect(() => {
    if (!stale) { staleSounded.current = false; return; }
    if (staleSounded.current || !settings) return;
    staleSounded.current = true;
    if (settings.sound.on && settings.sound.stale && !feed?.quiet && !isNightAt(settings.night, new Date())) playTvSound("stale", null, settings.sound.volume);
  }, [stale, settings, feed?.quiet]);
  const burn = settings?.burnIn ? Math.floor(now.getTime() / 300_000) % 4 : 0;
  const shift = [[0, 0], [2, 0], [2, 2], [0, 2]][burn];
  const alerts = useMemo(() => (feed && settings?.alertBanner ? alertsOf(feed.screens) : []), [feed, settings]);
  const showHint = now.getTime() < hintUntil;
  const showCheer = cheer && now.getTime() < cheer.until;

  if (fatal) {
    return (
      <Full>
        <TvStage fit="contain">
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-6 bg-slate-900 text-center text-white">
            <Icon value="i:device-tv" size={140} />
            <div style={{ fontSize: 56, fontWeight: 600 }}>{fatal.code === "revoked" ? "ลิงก์ทีวีนี้ถูกยกเลิกแล้ว" : "เปิดจอทีวีไม่ได้"}</div>
            <div className="text-slate-300" style={{ fontSize: 34 }}>{fatal.msg}</div>
            <div className="text-slate-400" style={{ fontSize: 28 }}>แจ้งผู้ดูแลให้ส่งลิงก์ใหม่จากหน้า ตั้งค่า › ทีวีโรงงาน</div>
          </div>
        </TvStage>
      </Full>
    );
  }
  if (!feed || !cur || !settings) {
    return (
      <Full>
        <TvStage fit="contain">
          <div className="absolute inset-0 flex items-center justify-center bg-slate-900 text-white" style={{ fontSize: 48 }}>
            {feed ? "ยังไม่มีจอในรายการวน — ตั้งที่หน้า ตั้งค่า › ทีวีโรงงาน" : "กำลังโหลดจอทีวี…"}
          </div>
        </TvStage>
      </Full>
    );
  }

  const i = idx % screens.length;
  const prev = screens[(i - 1 + screens.length) % screens.length];
  const next = screens[(i + 1) % screens.length];

  return (
    <Full preview={preview}>
      <TvStage fit={preview ? "width" : "contain"}>
        {night ? (
          <NightView now={now} mode={settings.night.mode} screen={cur} look={lookFlags(settings.look, "off")} />
        ) : (
          <div className="absolute inset-0" style={{ transform: `translate(${shift[0]}px, ${shift[1]}px)` }}>
            <TvScreenView
              title={cur.label} icon={cur.icon} widgets={cur.layout.widgets} summary={cur.summary} now={now} look={lookForDept(settings, cur.dept)}
              updatedAt={cur.summary?.generatedAt ?? feed.serverTime}
              headerExtra={paused ? <span className="flex items-center gap-2 rounded-full bg-amber-500 px-4 py-1 text-slate-900" style={{ fontSize: 28, fontWeight: 600 }}><Icon value="i:hourglass" size={30} />หยุดอยู่</span> : null}
            />
            {/* แถบแดงตัวใหญ่ (ติดบนสุดทุกจอ) */}
            {alerts.length > 0 && (
              <div className="absolute inset-x-0 flex items-center gap-4 overflow-hidden bg-red-600 px-8 text-white" style={{ top: HEAD_H, height: 70, fontSize: 36, fontWeight: 700 }}>
                <Icon value="i:alert-triangle" size={44} />
                <span className="truncate">{alerts.map((a) => a.text).join("   ·   ")}</span>
              </div>
            )}
            {/* จุดบอกตำแหน่งจอ (เล็ก มุมล่าง) */}
            {screens.length > 1 && (
              <div className="absolute bottom-3 right-6 flex gap-2">
                {screens.map((s, k) => <span key={s.dept} className="rounded-full" style={{ width: 16, height: 16, marginLeft: 8, background: k === i ? (settings.look.theme === "digital" ? "#38bdf8" : "#334155") : "rgba(148,163,184,0.6)" }} />)}
              </div>
            )}
          </div>
        )}
        {stale && (
          <div className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-4 bg-amber-500 text-slate-900" style={{ height: 76, fontSize: 38, fontWeight: 700 }}>
            <Icon value="i:alert-triangle" size={44} />ข้อมูลไม่อัปเดต {staleMin} นาที — กำลังลองใหม่
          </div>
        )}
        {showCheer && !night && (
          <div className="tv-cheer absolute left-1/2 top-1/3 -translate-x-1/2 rounded-3xl bg-emerald-600 px-14 py-8 text-white shadow-2xl" style={{ fontSize: 60, fontWeight: 700 }}>
            <Icon value="i:circle-check" size={64} className="mr-4" />{cheer!.text}
          </div>
        )}
        {showHint && (
          <div className="absolute bottom-24 left-1/2 flex -translate-x-1/2 flex-col items-center gap-3 rounded-full bg-black/80 px-12 py-5 text-white" style={{ fontSize: 40 }}>
            <div className="flex items-center gap-6">
              <span className="text-slate-300">◀ {prev.label}</span>
              <span style={{ fontWeight: 700 }}>{cur.label}</span>
              <span className="text-slate-300">{next.label} ▶</span>
            </div>
            <div className="flex items-center gap-3" style={{ fontSize: 26 }}>
              {screens.map((s, k) => <span key={s.dept} className={`rounded-full ${k === i ? "bg-white" : "bg-white/35"}`} style={{ width: 14, height: 14 }} />)}
              <span className="ml-4 text-slate-300">{paused ? `หยุดอยู่ · กด OK เล่นต่อ (เล่นต่อเองใน ${settings.resumeMin} นาที)` : "กด OK หยุดดูจอนี้"}</span>
            </div>
          </div>
        )}
      </TvStage>
      <style>{`.tv-cheer{animation:tvCheer 0.6s ease-out} @keyframes tvCheer{from{transform:translate(-50%,30px) scale(.8);opacity:0}to{transform:translate(-50%,0) scale(1);opacity:1}} @media (prefers-reduced-motion: reduce){.tv-cheer{animation:none}}`}</style>
    </Full>
  );
}

function Full({ children, preview }: { children: React.ReactNode; preview?: boolean }) {
  if (preview) return <div className="overflow-hidden rounded-xl border border-slate-300 bg-slate-900">{children}</div>;
  return <div className="fixed inset-0 cursor-none select-none overflow-hidden bg-black">{children}</div>;
}

/** กลางคืน: นาฬิกาใหญ่ลอยไปมาช้า ๆ บนจอดำ (กันจอค้างภาพ) หรือหรี่จอแผนกปัจจุบัน */
function NightView({ now, mode, screen, look }: { now: Date; mode: "clock" | "dim"; screen: TvScreenData; look: TvLookFlags }) {
  const m = Math.floor(now.getTime() / 60_000);
  const x = 200 + ((m * 137) % 1100), y = 160 + ((m * 89) % 560);
  const time = now.toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" });
  const date = now.toLocaleDateString("th-TH", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Bangkok" });
  if (mode === "dim") {
    return (
      <div className="absolute inset-0">
        <TvScreenView title={screen.label} icon={screen.icon} widgets={screen.layout.widgets} summary={screen.summary} now={now} look={look} />
        <div className="absolute inset-0 bg-black/75" />
      </div>
    );
  }
  return (
    <div className="absolute inset-0 bg-black">
      <div className="absolute text-slate-500" style={{ left: x, top: y }}>
        <div className="tabular-nums" style={{ fontSize: 180, fontWeight: 600, lineHeight: 1 }}>{time}</div>
        <div style={{ fontSize: 40 }}>{date}</div>
      </div>
    </div>
  );
}
