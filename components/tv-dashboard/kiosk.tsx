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
import {
  activeAnnounce, TV_FLOW_COLORS, activeScreens, activeUrgent, urgentAnimOf, alertSoundDue, alertValue, freshGuide, freshSoundTest, isAlert, isNightAt, lookFlags, lookForDept, popEventsFor, rowEvents, workDiff,
  NO_OVERSCAN, goalStateX, goalTitle, TV_SOUND_KINDS, WIDGET_DEFS, type TvLookFlags, type TvOverscan, type TvSettings, type TvSoundKind, type TvTodayCounts,
  announceAt, headForLayout, secondsToNext, layoutPages, nextSlide, pageSeconds, pageWidgets, tvPageCount,
} from "@/lib/tv-dashboard";
import type { DeptKey, StatusRow } from "@/lib/dept-status";
import type { TvGoalFeed } from "@/lib/tv-goal";
import { supabaseBrowser } from "@/lib/supabase-browser";
import { absoluteUrl } from "@/lib/app-url";
import { TvAnnounceBar, TvMorningView, TvPopCard, TvUrgentCard, type TvPopItem, type TvPopKind } from "./overlays";
import { playTvSound, syncTvSounds, unlockTvSound, type TvSoundFetcher } from "./tv-sound";
import type { TvFeed, TvScreenData } from "@/lib/tv-dashboard-server";
import { TvStage, TvScreenView, alertsOf, tickerTextOf, tvPalette, HEAD_H } from "./screen";
import { OverscanBox, OverscanGuide } from "./overscan";
import { TvTopBar } from "./top-bar";
import { TvClockEnvProvider } from "./clock-faces";
import { DEFAULT_TV_SHIFT } from "@/lib/tv-clock";
import { tr } from "@/lib/lang";

type Feed = TvFeed & { device?: { id?: string; name: string } };
/** ลองดูจอซ้อนจากหน้าตั้งค่า (เปลี่ยน at ทุกครั้งที่กด) */
export type TvDemo = { kind: "popup" | "morning"; at: number };
const POP_ORDER: Record<TvPopKind, number> = { announce: 0, test: 0, flow: 1, alert: 1, late: 2, new: 3, goal: 4, done: 5 };
const bkkDay = (d: Date) => { const b = new Date(d.getTime() + 7 * 3600_000); return { day: b.toISOString().slice(0, 10), hm: b.toISOString().slice(11, 16) }; };
type Fetcher = () => Promise<{ ok: true; data: Feed } | { ok: false; status: number; error: string; code?: string }>;

const POLL_MS = 60_000;
const RETRY_MS = 15_000; // ดึงไม่ได้ = ลองใหม่ทุก 15 วิ (สเปกสกรีนเซฟเวอร์)
const HINT_MS = 3_500;

const PLAY_KEYS = new Set(["Enter", "NumpadEnter", " ", "MediaPlayPause", "MediaPlay", "MediaPause", "Select", "Accept"]);
const PLAY_CODES = new Set([13, 23, 66, 85, 126, 127, 179]);   // Enter · DPAD_CENTER · ENTER(Android) · PLAY_PAUSE · PLAY · PAUSE · MediaPlayPause

/** กล่องแดงตอนนี้ (แผนก|widget) — ใช้เล่นเสียงเตือนตอนกล่องเพิ่งแดง */
function redKeys(screens: TvScreenData[]): Map<string, DeptKey> {
  const m = new Map<string, DeptKey>();
  for (const sc of screens) for (const w of sc.layout.widgets) if (isAlert(sc.summary, w)) m.set(`${sc.dept}|${w.id}`, sc.dept);
  return m;
}

/** showGuide = โชว์กรอบเล็งขอบจอค้างไว้ (หน้าตั้งค่า · ดูตัวอย่าง) */
export function TvKiosk({ fetcher, soundFetcher, preview = false, onError, demo, showGuide = false }: { fetcher: Fetcher; soundFetcher?: TvSoundFetcher; preview?: boolean; onError?: (msg: string) => void; demo?: TvDemo | null; showGuide?: boolean }) {
  const [feed, setFeed] = useState<Feed | null>(null);
  const [fatal, setFatal] = useState<{ msg: string; code?: string } | null>(null);
  const [lastOk, setLastOk] = useState<number | null>(null);
  // ดึงข้อมูลไม่ได้ (เน็ตหลุด/เว็บล่ม) → ป้าย "ออฟไลน์ · อัปเดตล่าสุด HH:MM" มุมจอทันที (ไม่ต้องรอครบเวลาแถบข้อมูลไม่อัปเดต)
  const [offline, setOffline] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [idx, setIdx] = useState(0);
  const [pausedAt, setPausedAt] = useState<number | null>(null);
  const [hintUntil, setHintUntil] = useState(0);
  const [cheer, setCheer] = useState<{ text: string; until: number } | null>(null);
  const [slideAt, setSlideAt] = useState(() => Date.now());
  /** หน้าที่กำลังโชว์ในจอแผนก (หลายหน้า) · pageAnim = เพิ่งเลื่อนหน้าในแผนกเดิม → เล่นแอนิเมชันเข้า */
  const [page, setPage] = useState(0);
  const [pageAnim, setPageAnim] = useState(false);
  const prevIds = useRef<Map<string, Set<string>>>(new Map());
  const prevRed = useRef<Set<string> | null>(null);
  const lastAlertAt = useRef<number | null>(null);
  const bootAt = useRef(Date.now());
  // จอแจ้งเตือนเด้ง · ประกาศ · ทดสอบเสียง · สรุปเช้า
  const [pops, setPops] = useState<TvPopItem[]>([]);
  const [morningUntil, setMorningUntil] = useState(0);
  // กรอบเล็งขอบจอ (สั่งจากหน้าตั้งค่า · โชว์ถึงเวลานี้)
  const [guideUntil, setGuideUntil] = useState(0);
  const prevRows = useRef<Map<string, Map<string, StatusRow>>>(new Map());
  const prevToday = useRef<TvTodayCounts | null>(null);
  const prevGoal = useRef<TvGoalFeed | null>(null);
  const seenAnnounce = useRef<string | null>(null);
  const seenTests = useRef<Set<string>>(new Set());
  const lastRefresh = useRef(0);
  const morningDay = useRef<string | null>(null);
  const firstBuild = useRef<string | null>(null);
  const settings: TvSettings | null = feed?.settings ?? null;

  // ── ดึงข้อมูล (วนเอง) ──
  const load = useCallback(async () => {
    const r = await fetcher().catch(() => ({ ok: false as const, status: 0, error: "เชื่อมต่อไม่ได้" }));
    if (r.ok) {
      // เว็บขึ้นเวอร์ชันใหม่ → ทีวีรีโหลดเอง (ไม่งั้นค้างโปรแกรมเก่าจนถึงกลางคืน)
      const build = r.data.build ?? null;
      if (build && !preview) {
        if (!firstBuild.current) firstBuild.current = build;
        else if (firstBuild.current !== build) { window.location.reload(); return; }
      }
      setFatal(null);
      setOffline(false);
      setLastOk(Date.now());
      setFeed((old) => {
        const s = r.data.settings;
        const nowD = new Date();
        const prevRedBefore = prevRed.current;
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
          // เปิดจอแจ้งเตือนเด้ง = การ์ดใหญ่แทนป้ายเล็ก (ป้ายเล็กใช้เมื่อปิดจอแจ้งเตือน)
          if (removed > 0 && s.sound.doneWork) { if (!played) playTvSound("done", doneDept, s.sound.volume); if (!s.popup.on) setCheer({ text: `ปิดงานแล้ว ${removed} งาน`, until: Date.now() + 8000 }); }
          else if (added > 0 && s.sound.newWork) { if (!played) playTvSound("new", newDept, s.sound.volume); if (!s.popup.on) setCheer({ text: `งานใหม่เข้า ${added} งาน`, until: Date.now() + 8000 }); }
        }
        // ── จอแจ้งเตือนเด้ง (แยกแผนก · เลือกเหตุการณ์ได้) ──
        const stamp = Date.now();
        const newPops: TvPopItem[] = [];
        for (const sc of r.data.screens) {
          const next = new Map<string, StatusRow>();
          for (const c of sc.summary?.cards ?? []) if (c.hasData && c.inTotals !== false) for (const row of c.rows) if (!next.has(row.id)) next.set(row.id, row);
          const prevMap = prevRows.current.get(sc.dept) ?? null;
          prevRows.current.set(sc.dept, next);
          if (!old || !prevMap || silentNight) continue;
          // แถวที่ส่งมาถูกตัดเหลือ 40/การ์ด → เช็กกับรายการเต็ม (workIds) กันงานหลุดอันดับแล้วนึกว่าเสร็จ/งานใหม่
          const allNow = new Set(sc.workIds.map((k) => k.slice(k.lastIndexOf("|") + 1)));
          const allPrev = new Set([...(prevIds.current.get(sc.dept) ?? [])].map((k) => k.slice(k.lastIndexOf("|") + 1)));
          const ev = rowEvents(prevMap, next);
          const allow = popEventsFor(s, sc.dept);
          const base = { dept: sc.dept, deptLabel: sc.label, deptIcon: sc.icon };
          if (allow.includes("new")) for (const row of ev.added) if (!allPrev.has(row.id)) newPops.push({ ...base, id: `n${stamp}-${sc.dept}-${row.id}`, kind: "new", row });
          if (allow.includes("late")) for (const row of ev.late) newPops.push({ ...base, id: `l${stamp}-${sc.dept}-${row.id}`, kind: "late", row });
          if (allow.includes("done")) for (const row of ev.removed) if (!allNow.has(row.id)) newPops.push({ ...base, id: `d${stamp}-${sc.dept}-${row.id}`, kind: "done", row });
          if (allow.includes("alert") && prevRedBefore) for (const w of sc.layout.widgets) {
            const key = `${sc.dept}|${w.id}`;
            if (!redSet.has(key) || prevRedBefore.has(key)) continue;
            const v = alertValue(sc.summary, w);
            newPops.push({ ...base, id: `a${stamp}-${key}`, kind: "alert", text: `${w.title || WIDGET_DEFS[w.type].label}${v == null ? "" : ` ${v.toLocaleString("th-TH")}`}`, sub: `เกินเกณฑ์ที่ตั้งไว้ (${w.alertOver ?? 0})` });
          }
          // ครบเป้าวันนี้ (ข้ามเส้นเป้ารอบนี้)
          if (prevToday.current) for (const w of sc.layout.widgets) {
            if (w.type !== "goal" || w.goalCelebrate === false) continue;
            // ใช้สถานะเต็ม (รวมกล่องโพสต์/งานวันนี้) — ก่อน < เป้า แล้วรอบนี้ ≥ เป้า = เด้งฉลอง
            const ga = goalStateX(prevToday.current, prevGoal.current, w, nowD), gb = goalStateX(r.data.today, r.data.goal ?? null, w, nowD);
            if (gb.target <= 0 || gb.value == null) continue;   // วันหยุด / ยังไม่มีเป้า
            if (!ga.done && gb.done && (ga.value != null || !w.gx?.kind)) newPops.push({ ...base, id: `g${stamp}-${w.id}`, kind: "goal", text: `${w.title || goalTitle(w)} ${gb.value.toLocaleString("th-TH")} / ${gb.target.toLocaleString("th-TH")} ${gb.unit}` });
          }
        }
        prevToday.current = r.data.today ?? {};
        prevGoal.current = r.data.goal ?? null;
        // ประกาศใหม่ → เด้ง + เสียง (ประกาศเด้งเสมอ แม้ปิดจอแจ้งเตือน)
        const ann = activeAnnounce(r.data.live, nowD);
        if (ann && ann.id !== seenAnnounce.current) {
          newPops.push({ id: `p${ann.id}`, kind: "announce", dept: null, deptLabel: "", text: ann.text, sub: ann.by ? `โดย ${ann.by}` : undefined });
          if (s.sound.on && !silentNight && !played) playTvSound("new", null, s.sound.volume);
        }
        seenAnnounce.current = ann?.id ?? null;
        // แจ้งเตือนจากกฎอัตโนมัติ (หน้าระบบอัตโนมัติ) → เด้งตามสี/ไอคอน/วินาทีที่กฎตั้ง · เด้งเสมอแม้ปิดจอแจ้งเตือน · รอบแรกหลังเปิดจอ จดว่าเห็นแล้ว
        for (const fa of r.data.live?.flow ?? []) {
          if (seenTests.current.has(fa.id)) continue;
          seenTests.current.add(fa.id);
          if (!old) continue;
          newPops.push({ id: `f${fa.id}`, kind: "flow", dept: null, deptLabel: "", text: fa.title, sub: fa.text || undefined, color: TV_FLOW_COLORS[fa.tone], icon: fa.icon, secs: fa.secs, ...(fa.image ? { image: fa.image, round: fa.round } : {}), ...(fa.rich ? { rich: fa.rich, font: fa.font } : {}), ...(fa.anim ? { anim: fa.anim } : {}), ...(fa.gif ? { gif: fa.gif } : {}) });
          if (fa.sound && s.sound.on && !silentNight && !played) playTvSound(fa.tone === "bad" || fa.tone === "warn" ? "alert" : "new", null, s.sound.volume);
        }
        // ทดสอบเสียง (ทางสำรองเมื่อช่องสดหลุด) — รอบแรกหลังเปิดจอ จดว่าเห็นแล้วเฉย ๆ
        const test = freshSoundTest(r.data.live, nowD);
        if (test && !seenTests.current.has(test.id)) {
          seenTests.current.add(test.id);
          if (old && (!test.device || test.device === r.data.device?.id)) { playTvSound(test.kind, test.dept, s.sound.volume); newPops.push({ id: `t${test.id}`, kind: "test", dept: null, deptLabel: "", text: "ทดสอบเสียงจากหน้าตั้งค่า", sub: "ได้ยินเสียง = ทีวีพร้อมเตือนแล้ว" }); }
        }
        // กรอบเล็งขอบจอ (ทางสำรองเมื่อช่องสดหลุด)
        const gd = freshGuide(r.data.live, nowD, r.data.device?.id);
        if (gd && !seenTests.current.has(gd.id)) { seenTests.current.add(gd.id); setGuideUntil(gd.seconds ? Date.now() + gd.seconds * 1000 : 0); }
        const show = newPops.filter((p) => s.popup.on || p.kind === "announce" || p.kind === "test" || p.kind === "flow").sort((a, b) => POP_ORDER[a.kind] - POP_ORDER[b.kind]);
        if (show.length) {
          const take = show.slice(0, s.popup.max);
          if (show.length > take.length) take[take.length - 1] = { ...take[take.length - 1], more: show.length - take.length };
          setPops((q) => [...q, ...take].slice(-10));
        }
        for (const sc of r.data.screens) prevIds.current.set(sc.dept, new Set(sc.workIds));
        return r.data;
      });
      return true;
    }
    if (r.status === 0 || r.status >= 500) setOffline(true);
    if (r.status === 401 || r.status === 403) { setFatal({ msg: r.error, code: (r as { code?: string }).code }); }
    onError?.(r.error);
    return false;
  }, [fetcher, soundFetcher, onError, preview]);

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
  // หลายหน้า: เลื่อนหน้าเองตามวินาทีของแต่ละหน้า ครบทุกหน้าแล้วค่อยไปแผนกถัดไป (เวลาจอแผนก = รวมทุกหน้า) · หน้าเดียว = วินาทีรายการวนแบบเดิม
  const pageCount = cur ? tvPageCount(cur.layout) : 1;
  const pg = Math.min(page, pageCount - 1);
  const slideSec = cur ? pageSeconds(cur.layout, pg, seconds) : seconds;
  const night = !!settings && isNightAt(settings.night, now);
  const paused = pausedAt != null;

  // ประกาศด่วน — ป๊อปค้างกลางจอ (ขึ้นแม้กลางคืน) · หลายอันสลับทุก 10 วิ · อันใหม่ดังเสียงเตือน 1 ครั้ง (จำในเครื่อง กันดังซ้ำตอนรีโหลด)
  const urgents = useMemo(() => activeUrgent(feed?.live, now, feed?.device?.id ?? null), [feed?.live, feed?.device?.id, now]);
  const urgentIds = urgents.map((u) => u.id).join(",");
  // เวลาที่เห็นครั้งแรกของแต่ละอัน (นับช่วงแรงตามที่ตั้ง) · อันก่อนหน้าที่โชว์ (สลับ = สไลด์)
  const urgentSeenAt = useRef(new Map<string, number>());
  const urgentPrev = useRef<string | null>(null);
  const urgentSwitched = useRef(false);
  useEffect(() => {
    if (!urgentIds || preview || !settings) return;
    let seen: string[] = [];
    try { seen = JSON.parse(localStorage.getItem("tv-urgent-seen") || "[]") as string[]; } catch { /* ไม่มีที่เก็บ */ }
    const fresh = urgentIds.split(",").filter((id) => !seen.includes(id));
    if (!fresh.length) return;
    if (settings.sound.on && !isNightAt(settings.night, new Date())) playTvSound("alert", null, settings.sound.volume);
    try { localStorage.setItem("tv-urgent-seen", JSON.stringify([...fresh, ...seen].slice(0, 60))); } catch { /* เต็ม */ }
  }, [urgentIds, preview, settings]);

  // วนจอ (หน้าถัดไปในแผนกเดิม → ครบทุกหน้าแล้วไปแผนกถัดไปหน้า 1)
  useEffect(() => {
    if (paused || night || (screens.length < 2 && pageCount < 2)) return;
    const t = setTimeout(() => {
      const n = nextSlide(pg, pageCount, idx % Math.max(1, screens.length), screens.length);
      if (n.newDept) setIdx(n.dept);
      setPage(n.pg); setPageAnim(!n.newDept && pageCount > 1); setSlideAt(Date.now());
    }, slideSec * 1000);
    return () => clearTimeout(t);
  }, [idx, pg, pageCount, paused, screens.length, slideSec, night, slideAt]);

  // หยุดค้างนานเกิน → เล่นต่อเอง
  useEffect(() => {
    if (pausedAt == null || !settings) return;
    const left = pausedAt + settings.resumeMin * 60_000 - Date.now();
    const t = setTimeout(() => { setPausedAt(null); setSlideAt(Date.now()); setHintUntil(Date.now() + HINT_MS); }, Math.max(0, left));
    return () => clearTimeout(t);
  }, [pausedAt, settings]);

  // จอแจ้งเตือนเด้ง: ใบละ popup.seconds แล้วใบถัดไป
  const popSec = settings?.popup.seconds ?? 8;
  useEffect(() => {
    if (!pops.length) return;
    const t = setTimeout(() => setPops((q) => q.slice(1)), (pops[0]?.secs ?? popSec) * 1000);
    return () => clearTimeout(t);
  }, [pops, popSec]);

  // ช่องคำสั่งสด (Realtime): ทดสอบเสียง · ดึงข้อมูลใหม่ทันที (หลังบันทึกค่าตั้ง/ประกาศ) — หลุด = ทางสำรองในรอบดึงข้อมูลปกติ
  const topic = feed?.channel ?? null;
  const myDevice = feed?.device?.id ?? null;
  const volRef = useRef(60);
  volRef.current = settings?.sound.volume ?? 60;
  useEffect(() => {
    if (!topic) return;
    let ch: ReturnType<typeof supabaseBrowser.channel> | null = null;
    try {
      ch = supabaseBrowser.channel(topic, { config: { broadcast: { self: false } } });
      ch.on("broadcast", { event: "cmd" }, (msg: { payload?: Record<string, unknown> }) => {
        const p = msg.payload ?? {};
        if (p.type === "refresh") {
          if (Date.now() - lastRefresh.current > 10_000) { lastRefresh.current = Date.now(); void load(); }
          return;
        }
        if (p.type === "guide") {
          const gid = typeof p.id === "string" ? p.id : null;
          if (gid) { if (seenTests.current.has(gid)) return; seenTests.current.add(gid); }
          if (p.device && p.device !== myDevice) return;
          const sec = Number(p.seconds) || 0;
          setGuideUntil(sec > 0 ? Date.now() + sec * 1000 : 0);
          return;
        }
        if (p.type !== "sound" || !(TV_SOUND_KINDS as readonly string[]).includes(String(p.kind))) return;
        const id = typeof p.id === "string" ? p.id : null;
        if (id) { if (seenTests.current.has(id)) return; seenTests.current.add(id); }
        if (p.device && p.device !== myDevice) return;   // สั่งเครื่องอื่น
        playTvSound(p.kind as TvSoundKind, (typeof p.dept === "string" ? p.dept : null) as DeptKey | null, volRef.current);
        setPops((q) => [...q, { id: `t${id ?? Date.now()}`, kind: "test", dept: null, deptLabel: "", text: "ทดสอบเสียงจากหน้าตั้งค่า", sub: "ได้ยินเสียง = ทีวีพร้อมเตือนแล้ว" }]);
      }).subscribe();
    } catch { /* ช่องสดใช้ไม่ได้ = ใช้ทางสำรอง */ }
    return () => { if (ch) void supabaseBrowser.removeChannel(ch).catch(() => {}); };
  }, [topic, myDevice, load]);

  // สรุปงานตอนเช้า (ตามเวลาที่ตั้ง · วันละครั้ง)
  useEffect(() => {
    if (!settings?.morning.on) return;
    const { day, hm } = bkkDay(now);
    if (hm === settings.morning.at && morningDay.current !== day && !isNightAt(settings.night, now)) {
      morningDay.current = day;
      setMorningUntil(Date.now() + settings.morning.seconds * 1000);
    }
  }, [now, settings]);

  // ลองดูจากหน้าตั้งค่า
  useEffect(() => {
    if (!demo || !feed) return;
    if (demo.kind === "morning") { setMorningUntil(Date.now() + 20_000); return; }
    const sc = feed.screens.find((x) => x.summary?.cards.some((c) => c.hasData && c.rows.length)) ?? feed.screens[0];
    const row = sc?.summary?.cards.find((c) => c.hasData && c.rows.length)?.rows[0] ?? null;
    setPops((q) => [...q, { id: `demo${demo.at}`, kind: "new", dept: sc?.dept ?? null, deptLabel: sc?.label ?? "", deptIcon: sc?.icon, row, text: row ? undefined : "ตัวอย่างจอแจ้งเตือน" }]);
    if (settings) playTvSound("new", sc?.dept ?? null, settings.sound.volume);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demo?.at]);

  // ── รีโมต ──
  const step = useCallback((d: number) => {
    if (!screens.length) return;
    setIdx((i) => (i + d + screens.length) % screens.length);
    setPage(0); setPageAnim(false);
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
  const lastOkHm = lastOk ? new Date(lastOk).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", hour12: false }) : "—";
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
  const announce = activeAnnounce(feed?.live, now);
  const pop = !night && pops.length ? pops[0] : null;
  const inset = settings?.overscan ?? NO_OVERSCAN;
  const guideLeft = guideUntil > now.getTime() ? Math.ceil((guideUntil - now.getTime()) / 1000) : null;
  const guide = settings && (showGuide || guideLeft != null) ? <OverscanGuide inset={inset} secondsLeft={guideLeft} title={feed?.device?.name ?? null} /> : null;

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
  // หัวจอกลาง (ค้างทุกจอ) — ปิด = หัวจอเดิมในแต่ละจอแผนก
  const head = headForLayout(settings.head, cur.layout);   // ตั้งเฉพาะจอนี้ได้ (layout.head) · ไม่มี = ค่ากลาง
  const deptLook = lookForDept(settings, cur.dept);
  const qrUrl = deptLook.qr ? absoluteUrl(`/status/${cur.dept}`) : null;
  const updatedAt = cur.summary?.generatedAt ?? feed.serverTime;
  const annTop = announce && announceAt(head) === "top" ? announce.text : null;
  const annBottom = announce && announceAt(head) === "bottom" ? announce : null;
  // หลายหน้า: ชื่อ/ลำดับหน้าบนหัวจอ · "ถัดไป" = หน้าถัดไปในแผนกนี้ (หน้าสุดท้าย = แผนกถัดไป)
  const pages = layoutPages(cur.layout);
  const multiPage = pageCount > 1;
  const pageInfo = multiPage ? { at: pg + 1, total: pageCount, name: pages[pg].name } : null;
  const lastPage = !multiPage || pg + 1 >= pageCount;
  const nextLabel = lastPage ? null : pages[pg + 1].name;
  /** กล่องนาฬิกา: เวลางานกลาง (นาฬิกาทราย/ข้อความล่าง) + โลโก้บริษัท (หน้าปัดนาฬิกาหรู) */
  const clockEnv = { shift: settings.shift ?? DEFAULT_TV_SHIFT, logo: feed.brand?.logo ?? null };
  const pageChip = pageInfo ? <span className="rounded-full bg-slate-900/70 px-4 py-1 text-white" style={{ fontSize: 26, fontWeight: 600, marginLeft: 12 }}>{pageInfo.name} · หน้า {pageInfo.at}/{pageInfo.total}</span> : null;

  return (
    <Full preview={preview} inset={inset} guide={guide}>
      <TvClockEnvProvider value={clockEnv}>
      <TvStage fit="contain">
        {night ? (
          <NightView now={now} mode={settings.night.mode} screen={cur} look={lookFlags(settings.look, "off")} />
        ) : (
          <div className="absolute inset-0" style={{ transform: `translate(${shift[0]}px, ${shift[1]}px)` }}>
            <TvScreenView
              title={cur.label} icon={cur.icon} widgets={multiPage ? pageWidgets(cur.layout, pg) : cur.layout.widgets} summary={cur.summary} now={now} look={deptLook}
              page={{ key: `${cur.dept}|${pg}`, transition: pages[pg].transition, animate: pageAnim }}
              today={feed.today} goal={feed.goal ?? null} qr={absoluteUrl(`/status/${cur.dept}`)} jobColors={settings.jobColors} hold={urgents.length > 0}
              updatedAt={updatedAt} noHeader={head.on}
              headerExtra={paused || pageChip ? <>{paused ? <span className="flex items-center gap-2 rounded-full bg-amber-500 px-4 py-1 text-slate-900" style={{ fontSize: 28, fontWeight: 600 }}><Icon value="i:hourglass" size={30} />หยุดอยู่</span> : null}{pageChip}</> : null}
            />
            {head.on && (
              <TvTopBar
                look={lookForDept(settings, null)} head={head} brand={feed.brand} now={now}
                cur={cur} screens={screens} paused={paused}
                nextIn={screens.length > 1 || !lastPage ? secondsToNext(slideAt, slideSec, now.getTime()) : null} slideSeconds={slideSec}
                page={pageInfo} nextLabel={nextLabel}
                updatedAt={updatedAt} qr={qrUrl}
                ticker={deptLook.ticker ? tickerTextOf(cur.summary) : null} announce={annTop} announceId={announce?.id ?? null} announceStyle={feed.live?.announceStyle ?? null}
              />
            )}
            {/* แถบแดงตัวใหญ่ (ติดบนสุดทุกจอ) */}
            {alerts.length > 0 && (
              <div className="absolute inset-x-0 flex items-center gap-4 overflow-hidden bg-red-600 px-8 text-white" style={{ top: HEAD_H, height: 70, fontSize: 36, fontWeight: 700 }}>
                <Icon value="i:alert-triangle" size={44} />
                <span className="truncate">{alerts.map((a) => a.text).join("   ·   ")}</span>
              </div>
            )}
            {/* จุดบอกตำแหน่งจอ (เล็ก มุมล่าง) */}
            {screens.length > 1 && !(head.on && head.rotation) && (
              <div className="absolute bottom-3 right-6 flex gap-2">
                {screens.map((s, k) => <span key={s.dept} className="rounded-full" style={{ width: 16, height: 16, marginLeft: 8, background: k === i ? (settings.look.theme === "classic" ? "#334155" : tvPalette(lookForDept(settings, null)).accent.blue) : "rgba(148,163,184,0.6)" }} />)}
              </div>
            )}
          </div>
        )}
        {!night && annBottom && <TvAnnounceBar text={annBottom.text} look={deptLook} style={feed?.live?.announceStyle ?? null} id={annBottom.id} />}
        {!night && now.getTime() < morningUntil && <TvMorningView screens={screens} now={now} look={lookForDept(settings, null)} />}
        {pop && (
          <TvPopCard
            key={pop.id} item={pop} look={lookForDept(settings, pop.dept)}
            qrUrl={settings.look.qr && pop.row?.href ? absoluteUrl(pop.row.href) : null}
          />
        )}
        {urgents.length > 0 && (() => {
          const k = Math.floor(now.getTime() / 10_000) % urgents.length;
          const u = urgents[k];
          const seen = urgentSeenAt.current;
          if (!seen.has(u.id)) seen.set(u.id, now.getTime());
          const a = urgentAnimOf(u, feed.live);
          const calm = a.calmAfter > 0 && now.getTime() - seen.get(u.id)! > a.calmAfter * 1000;
          if (urgentPrev.current !== u.id) { urgentSwitched.current = urgentPrev.current != null && urgents.length > 1 && now.getTime() - seen.get(u.id)! > 1500; urgentPrev.current = u.id; }
          const switched = urgentSwitched.current;
          return <TvUrgentCard key={u.id} item={u} pos={k + 1} total={urgents.length} look={lookForDept(settings, null)} anim={a} calm={calm} switched={switched} />;
        })()}
        {stale && (
          <div className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-4 bg-amber-500 text-slate-900" style={{ height: 76, fontSize: 38, fontWeight: 700 }}>
            <Icon value="i:alert-triangle" size={44} />{tr(`ข้อมูลไม่อัปเดต ${staleMin} นาที (ล่าสุด ${lastOkHm}) — กำลังลองใหม่`, `Data not updated for ${staleMin} min (last ${lastOkHm}) — retrying`)}
          </div>
        )}
        {offline && !stale && lastOk != null && (
          <div className="absolute right-6 rounded-full bg-amber-500 px-5 py-1.5 text-slate-900" style={{ bottom: 24, fontSize: 26, fontWeight: 600 }}>
            <Icon value="i:wifi" size={28} className="mr-2" />{tr(`ออฟไลน์ · อัปเดตล่าสุด ${lastOkHm}`, `Offline · last updated ${lastOkHm}`)}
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
              <span style={{ fontWeight: 700 }}>{cur.label}{pageInfo ? ` · หน้า ${pageInfo.at}/${pageInfo.total}` : ""}</span>
              <span className="text-slate-300">{next.label} ▶</span>
            </div>
            <div className="flex items-center gap-3" style={{ fontSize: 26 }}>
              {screens.map((s, k) => <span key={s.dept} className={`rounded-full ${k === i ? "bg-white" : "bg-white/35"}`} style={{ width: 14, height: 14 }} />)}
              <span className="ml-4 text-slate-300">{paused ? `หยุดอยู่ · กด OK เล่นต่อ (เล่นต่อเองใน ${settings.resumeMin} นาที)` : "กด OK หยุดดูจอนี้"}</span>
            </div>
          </div>
        )}
      </TvStage>
      </TvClockEnvProvider>
      <style>{`.tv-cheer{animation:tvCheer 0.6s ease-out} @keyframes tvCheer{from{transform:translate(-50%,30px) scale(.8);opacity:0}to{transform:translate(-50%,0) scale(1);opacity:1}} @media (prefers-reduced-motion: reduce){.tv-cheer{animation:none}}`}</style>
    </Full>
  );
}

/** inset = เว้นขอบจอ % (overscan) → จอย่อเข้าไปอยู่ในกรอบที่เหลือ · guide = กรอบเล็งทับเต็มจอ (นอกกรอบที่ย่อ) */
function Full({ children, preview, inset = NO_OVERSCAN, guide }: { children: React.ReactNode; preview?: boolean; inset?: TvOverscan; guide?: React.ReactNode }) {
  const body = <><OverscanBox inset={inset}>{children}</OverscanBox>{guide}</>;
  // ตัวอย่างใน ERP = กรอบ 16:9 เท่าจอทีวี (ส่วนที่เว้นขอบเห็นเป็นสีดำ)
  if (preview) return <div className="relative overflow-hidden rounded-xl border border-slate-300 bg-black" style={{ paddingTop: "56.25%" }}><div className="absolute left-0 top-0 h-full w-full">{body}</div></div>;
  return <div className="fixed inset-0 cursor-none select-none overflow-hidden bg-black">{body}</div>;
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
        <TvScreenView title={screen.label} icon={screen.icon} widgets={tvPageCount(screen.layout) > 1 ? pageWidgets(screen.layout, 0) : screen.layout.widgets} summary={screen.summary} now={now} look={look} />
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
