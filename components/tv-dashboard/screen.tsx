"use client";
/**
 * 📺 จอทีวี 1 จอ (ของกลาง) — วาดที่ขนาดจริง 1920×1080 แล้วย่อ/ขยายให้พอดีกรอบ (TvStage)
 *   ใช้ที่: /tv (ทีวีจริง) · /admin/tv (ดูตัวอย่าง) · /admin/tv/editor (ลากวาง — เห็นเหมือนทีวีทุกพิกเซล)
 *   ตาราง 16 × 9 ช่อง ใต้แถบหัว · widget วาดจาก DeptSummary (lib/tv-dashboard) · กดอะไรไม่ได้ (จอดูอย่างเดียว)
 *   กราฟใช้กราฟกลาง components/charts (ขยาย 2 เท่าให้อ่านจากไกล)
 *   หน้าตา + แอนิเมชัน (2026-12-07) = TvLookFlags จากค่าตั้งทีวี (lib/tv-dashboard lookForDept) ส่งผ่าน TvLookProvider
 *     ธีม ดิจิทัลมืด / ขาวแบบเดิม · นาฬิกามีวินาที · ตัวเลขวิ่ง · รูปสินค้าในแถว · รายการเลื่อนวน · กล่องแดงกะพริบ
 *     แถบความคืบหน้า · แถบข่าววิ่งบนหัวจอ · เส้นสแกน · พื้นหลังตารางขยับ
 *   ⚠️ กล่อง Android TV รุ่นเก่า (Chrome 64+): ขยับด้วย transform/opacity เท่านั้น · ไม่ใช้ flex gap ในส่วนใหม่ · สีธีมเป็น hex/rgba ตรง
 */
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Icon } from "@/components/icon";
import { DonutChart, HBarChart } from "@/components/charts";
import { r2ImageUrl } from "@/lib/r2-image";
import { QrCode } from "@/components/qr-code";
import { palForLook, type TvPal } from "@/lib/tv-theme-pal";
import { dueText, type DeptSummary, type StatusRow, type StatusTone } from "@/lib/dept-status";
import {
  DEFAULT_TV_LOOK, boxLook, TV_CELL_PX, TV_COLS, TV_FONT_SCALE, TV_RADIUS_PX, TV_EDGE_PX, TV_ROWS, WIDGET_DEFS, alertValue, bucketByDue, calendarDays, calendarFit, CAL_TOP_PX, ownerBoard, dueTimeline, cardFor, chartCounts, goalState, goalStateX, goalTitle, isAlert, kpiValue, lookFlags, rowsFor,
  type TvCalDay, type TvColor, type TvGoalState, type TvLookFlags, type TvRowField, type TvTodayCounts, type TvWidget,
} from "@/lib/tv-dashboard";
import type { TvPageTransition } from "@/lib/tv-dashboard";
import { NEW_LIST_FIELDS, rowsForCalDate, TV_CAL_MARK } from "@/lib/tv-dashboard";
import {
  TV_CAL_SWAP_SEC, TV_FLIP_SEC_DEFAULT, TV_SIZE_K, calCycleDays, calListLines, charClusters, dueDateText, flipSets, initialsOf, isLateRow, jobColorOf,
  type TvCalLine, type TvFlipStyle, type TvRowFmt, type TvSize,
} from "@/lib/tv-rows";
import { TvPageLayer } from "./page-layer";
import { ClockBody, CountdownHourglass, TimeText } from "./clock-faces";
import { fmtLeft, type TvClockFormat, type TvClockZone } from "@/lib/tv-clock";
import { GoalLookBody } from "./goal-styles";
import { goalLookOf, type TvGoalFeed } from "@/lib/tv-goal";
import { useT } from "@/components/i18n";

export const STAGE_W = 1920;
export const STAGE_H = 1080;
export const HEAD_H = 84;
export const PAD = 14;
export const CELL_W = (STAGE_W - PAD) / TV_COLS;
export const CELL_H = (STAGE_H - HEAD_H - PAD) / TV_ROWS;

/** กรอบ 16:9 ที่ย่อ/ขยายของข้างใน (1920×1080) ให้พอดีความกว้าง — คืน scale ให้ลูกใช้คำนวณตำแหน่งเมาส์ */
export function TvStage({ children, className = "", onScale, fit = "width" }: { children: ReactNode; className?: string; onScale?: (s: number) => void; fit?: "width" | "contain" }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.5);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const upd = () => {
      const w = el.clientWidth, h = el.clientHeight;
      const s = fit === "contain" && h > 0 ? Math.min(w / STAGE_W, h / STAGE_H) : w / STAGE_W;
      if (s > 0) { setScale(s); onScale?.(s); }
    };
    upd();
    const ro = new ResizeObserver(upd);
    ro.observe(el);
    return () => ro.disconnect();
  }, [fit, onScale]);
  return (
    <div ref={box} className={`relative w-full overflow-hidden ${fit === "contain" ? "h-full" : ""} ${className}`} style={fit === "width" ? { aspectRatio: "16 / 9" } : undefined}>
      <div className="absolute left-1/2 top-1/2" style={{ width: STAGE_W, height: STAGE_H, transform: `translate(-50%, -50%) scale(${scale})`, transformOrigin: "center" }}>
        {children}
      </div>
    </div>
  );
}

export const cellBox = (w: Pick<TvWidget, "x" | "y" | "w" | "h">): CSSProperties => ({
  position: "absolute",
  left: PAD + w.x * CELL_W, top: HEAD_H + PAD + w.y * CELL_H,
  width: w.w * CELL_W - PAD, height: w.h * CELL_H - PAD,
});

// ── หน้าตา (ธีม) ───────────────────────────────────────────

/** ค่าเดิมก่อนมีค่าตั้งหน้าตา (ขาว · นิ่ง · ไม่มีรูป) — ใช้เมื่อไม่ได้ส่ง look มา */
const PLAIN_LOOK: TvLookFlags = lookFlags({ ...DEFAULT_TV_LOOK, theme: "classic", images: false, bars: false, ticker: false, seconds: false }, "off");
const LookCtx = createContext<TvLookFlags>(PLAIN_LOOK);
export function TvLookProvider({ look, children }: { look: TvLookFlags; children: ReactNode }) {
  return <LookCtx.Provider value={look}>{children}</LookCtx.Provider>;
}
const useLook = () => useContext(LookCtx);
/** ยอดวันนี้ (กล่องเป้า) — ส่งผ่าน TvScreenView */
const TodayCtx = createContext<TvTodayCounts>({});
const QrCtx = createContext<string | null>(null);   // ลิงก์ QR ของจอ (หน้าสถานะแผนก) ให้กล่อง QR ใช้
export const TvTodayProvider = TodayCtx.Provider;
/** แถวรายการ: สีประเภทงาน (ค่าตั้งทีวี jobColors) · hold = มีประกาศด่วนขึ้นจออยู่ (ปฏิทินหยุดวน) */
type RowCtxV = { jobColors?: Record<string, string> | null; hold?: boolean };
const RowCtx = createContext<RowCtxV>({});
export const TvRowCtxProvider = RowCtx.Provider;
/** ข้อมูลกล่องเป้าแบบมีรายการ (โพสต์/งานวันนี้ · แผน · วันติด) — TvFeed.goal */
const GoalFeedCtx = createContext<TvGoalFeed | null>(null);
export const TvGoalFeedProvider = GoalFeedCtx.Provider;

const usePal = () => palForLook(useLook());
/** สีพื้นจอตามธีม (หน้าแก้ layout ใช้วาดพื้น) */
export const tvPageBg = (look: TvLookFlags) => palForLook(look).page;
/** ชุดสีของธีม (ใช้ในจอซ้อน: แจ้งเตือนเด้ง · ประกาศ · สรุปเช้า — overlays.tsx · หัวจอกลาง) — ของกลาง lib/tv-theme-pal */
export const tvPalette = (look: TvLookFlags): TvPal => palForLook(look);
export type { TvPal };
export const TV_MONO = "'Roboto Mono', 'DejaVu Sans Mono', 'Droid Sans Mono', ui-monospace, monospace";
const MONO = "'Roboto Mono', 'DejaVu Sans Mono', 'Droid Sans Mono', ui-monospace, monospace";
const ALERT_ROW = "rgba(185,28,28,0.5)";
const NO_TODAY: TvTodayCounts = {};
const FILL: CSSProperties = { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 };

/** keyframes + สีกราฟกลางบนพื้นมืด — วางครั้งเดียวในจอ */
export function TvLookStyles() {
  return <style>{`
@keyframes tvBlink{0%,49%{opacity:1}50%,100%{opacity:.15}}
@keyframes tvPulse{0%,100%{opacity:0}50%{opacity:1}}
@keyframes tvRoll{from{transform:translateY(0)}to{transform:translateY(-50%)}}
@keyframes tvMarquee{from{transform:translateX(0)}to{transform:translateX(-50%)}}
@keyframes tvScan{from{transform:translateY(-220px)}to{transform:translateY(1100px)}}
@keyframes tvGrid{from{transform:translate(0,0)}to{transform:translate(-60px,-60px)}}
@keyframes tvGrow{from{transform:scaleX(0)}to{transform:scaleX(1)}}
@keyframes tvFlipRow{from{transform:perspective(900px) rotateX(-90deg);opacity:0}to{transform:perspective(900px) rotateX(0deg);opacity:1}}
@keyframes tvFlipChar{from{transform:perspective(300px) rotateX(-90deg)}to{transform:perspective(300px) rotateX(0deg)}}
@keyframes tvFadeIn{from{opacity:0}to{opacity:1}}
@keyframes tvShrink{from{transform:scaleX(1)}to{transform:scaleX(0)}}
@keyframes tvSpotIn{from{transform:scale(.9);opacity:0}to{transform:scale(1);opacity:1}}
.tvd-chart [class*="text-slate"]{color:#cbd5e1!important}
.tvd-chart [class*="bg-slate-50"],.tvd-chart [class*="bg-slate-100"]{background-color:rgba(148,163,184,.15)!important}
.tvd-chart svg text{fill:#e2e8f0}
.tvd-chart svg circle[stroke="#f1f5f9"]{stroke:#1e293b}
`}</style>;
}

const fmtN = (n: number) => n.toLocaleString("th-TH");
const TH_DOW = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"];
const TH_MON = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
/** HH:MM:SS เวลาไทย (คำนวณเอง — Intl ของเบราว์เซอร์เก่าบางรุ่นขึ้น 24:xx ตอนเที่ยงคืน) */
const hhmmss = (d: Date) => {
  const b = new Date(d.getTime() + 7 * 3600_000);
  const p = (n: number) => (n < 10 ? `0${n}` : `${n}`);
  return `${p(b.getUTCHours())}:${p(b.getUTCMinutes())}:${p(b.getUTCSeconds())}`;
};

/** เวลาแบบดิจิทัล — มีวินาทีถ้าตั้งไว้ · โคลอนกะพริบเมื่อเปิดแอนิเมชัน · format = รูปแบบที่ตั้งเอง (ว่าง = ตามสวิตช์วินาทีของจอ แบบเดิม) */
export function ClockText({ now, format, zone }: { now: Date; format?: TvClockFormat; zone?: TvClockZone }) {
  const L = useLook();
  if (format) return <TimeText now={now} format={format} zone={zone} blink={L.motion} />;
  const parts = hhmmss(now).split(":").slice(0, L.seconds ? 3 : 2);
  const out: ReactNode[] = [];
  parts.forEach((p, k) => {
    if (k) out.push(<span key={`c${k}`} style={L.seconds && L.motion ? { animation: "tvBlink 1s steps(1) infinite" } : undefined}>:</span>);
    out.push(<span key={k}>{p}</span>);
  });
  return <>{out}</>;
}

/** แถบข่าววิ่ง (ข้อเสนอ 8) — ข้อความวนซ้ายเรื่อย ๆ · ไม่มีแอนิเมชัน = ข้อความนิ่ง */
export function Ticker({ text, label = "เลยกำหนด", icon = "i:alert-triangle", bg, height = 58, fontSize = 30, skin }: {
  text: string; label?: string; icon?: string; bg?: string; height?: number; fontSize?: number;
  /** หน้าตาแถบประกาศตามธีม (lib/tv-theme-pal announceColors) · run = วิ่งไหม · dur = วินาทีต่อรอบ · anim = แอนิเมชันตอนเข้า */
  skin?: { fg: string; badgeBg: string; badgeFg: string; border: string | null; font?: string; run: boolean; dur: number; anim?: string };
}) {
  const L = useLook(), P = usePal();
  const dur = skin?.dur ?? Math.max(18, Math.round(text.length * 0.22));
  const run = skin ? skin.run : L.motion;
  return (
    <div className="flex min-w-0 flex-1 items-center overflow-hidden rounded-xl" style={{ height, background: bg ?? P.ticker, color: skin?.fg ?? "#fff", fontSize, fontWeight: 600, ...(skin ? { border: skin.border ?? undefined, fontFamily: skin.font, animation: skin.anim } : {}) }}>
      <span className="flex shrink-0 items-center px-4" style={{ background: skin?.badgeBg ?? "rgba(0,0,0,0.25)", color: skin?.badgeFg, height: "100%" }}><Icon value={icon} size={Math.round(fontSize * 1.07)} /><span style={{ marginLeft: 8 }}>{label}</span></span>
      <div className="min-w-0 flex-1 overflow-hidden whitespace-nowrap">
        {run
          ? <div className="inline-block whitespace-nowrap" style={{ animation: `tvMarquee ${dur}s linear infinite` }}><span style={{ paddingLeft: 40, paddingRight: 80 }}>{text}</span><span style={{ paddingLeft: 40, paddingRight: 80 }}>{text}</span></div>
          : <div className="truncate" style={{ paddingLeft: 20 }}>{text}</div>}
      </div>
    </div>
  );
}

/** หัวจอ: ชื่อแผนก · (แถบข่าววิ่ง) · เวลาอัปเดต · นาฬิกา */
export function TvHeader({ title, icon, updatedAt, now, extra, ticker, qr }: { title: string; icon?: string; updatedAt?: string | null; now: Date; extra?: ReactNode; ticker?: string | null; qr?: string | null }) {
  const P = usePal();
  const t = (d: Date) => d.toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" });
  return (
    <div className="flex items-center justify-between px-8" style={{ position: "absolute", left: 0, right: 0, top: 0, height: HEAD_H, background: P.head, color: P.headText, borderBottom: P.headLine ? `3px solid ${P.headLine}` : undefined, zIndex: 2 }}>
      <div className="flex shrink-0 items-center" style={{ fontSize: 44, fontWeight: 600 }}>
        {icon && <span style={{ marginRight: 16, display: "inline-flex" }}><Icon value={icon} size={46} /></span>}<span>{title}</span>
      </div>
      {ticker ? <div className="flex min-w-0 flex-1" style={{ margin: "0 32px" }}><Ticker text={ticker} /></div> : <div className="flex-1" />}
      <div className="flex shrink-0 items-center" style={{ fontSize: 30 }}>
        {extra && <span style={{ marginRight: 32 }}>{extra}</span>}
        {updatedAt && <span style={{ color: P.headSub, marginRight: 32 }}>อัปเดต {t(new Date(updatedAt))}</span>}
        {qr && <span style={{ marginRight: 24, display: "inline-flex" }}><QrCode text={qr} size={68} alt="สแกนเปิดหน้าสถานะแผนก" /></span>}
        <span className="tabular-nums" style={{ fontSize: 44, fontWeight: 600, fontFamily: P.mono ? MONO : undefined }}><ClockText now={now} /></span>
      </div>
    </div>
  );
}

/** ตัวเลขวิ่งนับขึ้น/ลง (ข้อเสนอ 2) — ขึ้นจอใหม่นับจาก 0 · ข้อมูลเปลี่ยนนับจากค่าเดิม */
function CountNum({ value }: { value: number }) {
  const on = useLook().countUp;
  const [shown, setShown] = useState(on ? 0 : value);
  const from = useRef(on ? 0 : value);
  useEffect(() => {
    if (!on || typeof requestAnimationFrame !== "function") { setShown(value); from.current = value; return; }
    const start = from.current, t0 = Date.now(), dur = 900;
    let raf = 0;
    const step = () => {
      const k = Math.min(1, (Date.now() - t0) / dur);
      const v = Math.round(start + (value - start) * (1 - Math.pow(1 - k, 3)));
      setShown(v); from.current = v;
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, on]);
  return <>{fmtN(shown)}</>;
}

/** รูปสินค้าในแถว (ข้อเสนอ 3-4) — ไม่มีรูป/โหลดไม่ได้ = ไอคอนกล่อง */
function Thumb({ image, size, radius = 10 }: { image?: string | null; size: number; radius?: number | string }) {
  const P = usePal();
  const [bad, setBad] = useState(false);
  const src = image && !bad ? r2ImageUrl(image, Math.round(size * 1.5)) : null;
  return (
    <div className="flex shrink-0 items-center justify-center overflow-hidden" style={{ width: size, height: size, borderRadius: radius, background: P.thumbBg, color: P.thumbIcon, marginRight: 14 }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src ? <img src={src} alt="" loading="lazy" onError={() => setBad(true)} style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <Icon value="i:package" size={Math.round(size * 0.55)} />}
    </div>
  );
}

/** ความสูงแถว (รวมรูป) → จำนวนแถวที่ใส่ได้พอดีกล่อง */
const rowMetrics = (L: TvLookFlags) => (L.images ? (L.bigImages ? { list: 72, thumb: 60, ready: 80, rthumb: 64 } : { list: 58, thumb: 46, ready: 71, rthumb: 52 }) : { list: 50, thumb: 0, ready: 71, rthumb: 0 });
const ROW_GAP = 6;
const boxPx = (w: Pick<TvWidget, "h">) => w.h * TV_CELL_PX - 14 - 80;
const fitList = (w: Pick<TvWidget, "h">, rowH: number) => Math.max(1, Math.floor((boxPx(w) + ROW_GAP) / (rowH + ROW_GAP)));
const fitReady = (w: Pick<TvWidget, "h">, rowH: number) => Math.max(1, Math.floor((boxPx(w) - 40 + ROW_GAP) / (rowH + ROW_GAP)));
const MAX_ROLL = 30;
const MAX_FLIP = 60;
/** แถบ "ชุด 1/3" ของกระดานพลิกสูง 30 → แถวต่อชุดที่พอดีกล่อง */
const FLIP_HEAD = 30;
const flipFit = (w: Pick<TvWidget, "h">, rowH: number) => Math.max(1, Math.floor((boxPx(w) - FLIP_HEAD + ROW_GAP) / (rowH + ROW_GAP)));

/** ขนาดแถว (รูป · สูง · ตัวหนังสือ) ของกล่องรายการ / ปฏิทินแบบรายการ — ไม่ตั้งหน้าตาช่อง (rowFmt) = เท่าเดิมทุกพิกเซล */
function rowSizing(w: Pick<TvWidget, "rowFmt">, M: ReturnType<typeof rowMetrics>, k: number, cols?: TvRowField[]) {
  const f = w.rowFmt;
  const base = cols ? (cols.includes("image") ? M.thumb || 40 : 0) : M.thumb;
  const imgK = TV_SIZE_K[f?.image?.size ?? "m"];
  const fs = Math.round(28 * k);
  let rowH = Math.round(Math.max(M.list, base * imgK + 4) * k);
  if (f && cols?.includes("title")) {
    if (f.title?.lines === 2) rowH += Math.round(fs * TV_SIZE_K[f.title.size ?? "m"] * 1.15);
    const under = (cols.includes("jobType") && f.jobType?.pos === "under") || (cols.includes("status") && f.status?.pos === "under");
    if (under) rowH += Math.round(fs * 0.9);
  }
  return { thumb: Math.round(base * k * imgK), rowH, fs };
}

/** กระดานพลิกแบบสนามบิน — ชุดละ N แถว พลิกทุก X วิ · มุมขวาบน "ชุด 1/3" + แถบนับถอยหลังบาง ๆ
 *  พลิก: ทีละแถวไล่กัน (transform rotateX · เบาเครื่อง) / ทีละตัวอักษร / จางเปลี่ยน · จอนิ่ง = ค้างชุดแรก · ประกาศด่วนขึ้น (hold) = หยุดพลิก
 *  ธีมกระดานดำตัวเหลือง (flipBoard) · ห้าม flex gap (WebView เก่า) */
function FlipBoard<T>({ sets, w, render, hold }: {
  sets: T[][]; w: Pick<TvWidget, "flipStyle" | "flipSec" | "flipBoard">; hold?: boolean;
  render: (item: T, i: number, x: { style?: CSSProperties; charDelay?: number }) => ReactNode;
}) {
  const L = useLook(), P = usePal();
  const sec = w.flipSec ?? TV_FLIP_SEC_DEFAULT;
  const style: TvFlipStyle = w.flipStyle ?? "row";
  const n = sets.length;
  const run = L.motion && n > 1 && !hold;
  const [i, setI] = useState(0);
  useEffect(() => {
    if (!run) return;
    const t = setInterval(() => setI((x) => x + 1), sec * 1000);
    return () => clearInterval(t);
  }, [run, n, sec]);
  const idx = n ? i % n : 0;
  const board = !!w.flipBoard;
  const x = (k: number): { style?: CSSProperties; charDelay?: number } => {
    if (!L.motion || i === 0) return {};
    if (style === "fade") return { style: { animation: "tvFadeIn .6s ease-out both" } };
    if (style === "char") return { charDelay: k * 90 };
    return { style: { animation: "tvFlipRow .55s ease-out both", animationDelay: `${k * 90}ms`, transformOrigin: "50% 0" } };
  };
  return (
    <div className="flex h-full flex-col" style={board ? { background: "#0a0a0a", borderRadius: 12, padding: "4px 8px" } : undefined}>
      {n > 1 && (
        <div className="flex shrink-0 items-center justify-end" style={{ height: FLIP_HEAD }}>
          <span className="tabular-nums" style={{ fontSize: 20, fontWeight: 600, marginRight: 10, color: board ? "#facc15" : P.sub }}>ชุด {idx + 1}/{n}</span>
          <span style={{ display: "inline-block", width: 90, height: 4, borderRadius: 2, overflow: "hidden", background: board ? "rgba(250,204,21,0.25)" : "rgba(148,163,184,0.3)" }}>
            <span key={i} style={{ display: "block", height: "100%", background: board ? "#facc15" : P.bar, transformOrigin: "left", animation: run ? `tvShrink ${sec}s linear both` : undefined }} />
          </span>
        </div>
      )}
      <div key={i} className="min-h-0 flex-1 overflow-hidden">{(sets[idx] ?? []).map((it, k) => render(it, k, x(k)))}</div>
    </div>
  );
}

/** ตัวหนังสือพลิกทีละตัว (กระดานพลิกแบบ "ทีละตัวอักษร") — สระ/วรรณยุกต์ไทยติดพยัญชนะ · ยาวเกิน 40 ตัว ตัวที่เหลือไม่พลิก */
function FlipText({ text, delay }: { text: string; delay: number }) {
  const cs = charClusters(text);
  return <>{cs.slice(0, 40).map((c, i) => <span key={i} style={{ display: "inline-block", whiteSpace: "pre", animation: "tvFlipChar .35s ease-out both", animationDelay: `${delay + i * 22}ms` }}>{c}</span>)}{cs.length > 40 ? cs.slice(40).join("") : null}</>;
}

/** รายการเลื่อนขึ้นวน (ข้อเสนอ 5) — แถวเกินกล่อง + เปิดแอนิเมชัน = ต่อแถวซ้ำ 2 ชุดแล้วเลื่อนครึ่งหนึ่งวนไป · ไม่งั้นตัดเท่าที่พอดี */
function Roll<T>({ items, fit, render, force }: { items: T[]; fit: number; render: (r: T, key: string) => ReactNode; force?: boolean }) {
  const L = useLook();
  // force = กล่องตั้ง "เลื่อนขึ้นช้า ๆ" เอง (ไม่ขึ้นกับสวิตช์เลื่อนวนของจอ แต่จอนิ่ง = ไม่เลื่อน)
  const on = force === undefined ? L.scroll : force && L.motion;
  if (!on || items.length <= fit) return <>{items.slice(0, fit).map((r, k) => render(r, `a${k}`))}</>;
  const list = items.slice(0, MAX_ROLL);
  return (
    <div style={{ animation: `tvRoll ${list.length * 3}s linear infinite` }}>
      {list.map((r, k) => render(r, `a${k}`))}
      {list.map((r, k) => render(r, `b${k}`))}
    </div>
  );
}

/** widget 1 กล่อง (ไม่มีตำแหน่ง — ตัวเรียกวางเอง) */
/** กล่อง 1 กล่อง — กล่องตั้งแอนิเมชันเอง (w.anim) = ใช้ระดับนั้นแทนของจอ */
export function TvWidgetBody(props: { w: TvWidget; summary: DeptSummary | null; now: Date }) {
  const L = useLook();
  const own = boxLook(L, props.w);
  return own === L ? <WidgetInner {...props} /> : <TvLookProvider look={own}><WidgetInner {...props} /></TvLookProvider>;
}
function WidgetInner({ w, summary, now }: { w: TvWidget; summary: DeptSummary | null; now: Date }) {
  const L = useLook(), P = usePal();
  const today = useContext(TodayCtx);
  const qrLink = useContext(QrCtx);
  const k = TV_FONT_SCALE[w.font ?? "m"].k;
  const kn = TV_FONT_SCALE[w.numFont ?? w.font ?? "m"].k;   // ตัวเลขใหญ่ แยกขนาดจากตัวหนังสือได้
  const goalFeed = useContext(GoalFeedCtx);
  const en = useT()("th", "en") === "en";
  // หน้าตาใหม่ 9 แบบ (goal-styles) ใช้สถานะเต็ม · แบบเดิม bar/ring/big ใช้ goalState เดิม (หน้าตาไม่เปลี่ยน)
  const gLook = w.type === "goal" ? goalLookOf(w) : null;
  const goalX = gLook ? goalStateX(today, goalFeed, w, now, en) : null;
  const goal = w.type === "goal" ? goalX ?? goalState(today, w, now) : null;
  // กล่องเป้า: ช้ากว่าแผนเกินที่ตั้ง = แดง (เหมือนกล่องเกินเกณฑ์)
  const alert = isAlert(summary, w) || !!goal?.behind;
  const title = w.title || (w.type === "goal" ? goalTitle(w, en) : WIDGET_DEFS[w.type].label);
  const titleColor = alert ? "#fef2f2" : w.fg ? w.fg : w.color && w.type !== "kpi" && w.type !== "text" && w.type !== "countdown" ? P.accent[w.color] : P.cardTitle;
  const shell = (body: ReactNode, opts: { noTitle?: boolean } = {}) => (
    <div className="relative flex h-full w-full flex-col overflow-hidden" style={{
      padding: "18px 24px",
      // มุมโค้ง: ตั้งรายกล่อง > ตามธีม · ขอบ: ตั้งรายกล่อง > ตามธีม (กล่องแดงใช้หน้าตาเตือนเดิม)
      borderRadius: w.radius ? TV_RADIUS_PX[w.radius] : P.skin.radius, textAlign: w.align,
      backgroundColor: alert ? "#dc2626" : w.bg ?? P.card, color: alert ? "#fff" : w.fg ?? P.text,
      boxShadow: alert ? "0 0 0 8px #fca5a5" : P.cardBorder ? `inset 0 0 0 2px ${P.cardBorder}` : undefined,
      ...(alert ? {} : P.skin.card),
      ...(!alert && w.edge ? { boxShadow: w.edge === "none" ? undefined : `inset 0 0 0 ${TV_EDGE_PX[w.edge]}px ${w.fg ?? P.cardBorder ?? "#cbd5e1"}` } : {}),
    }}>
      {alert && L.pulse && <div className="pointer-events-none" style={{ ...FILL, borderRadius: w.radius ? TV_RADIUS_PX[w.radius] : P.skin.radius, border: "8px solid #fee2e2", animation: "tvPulse 1.6s ease-in-out infinite" }} />}
      {!opts.noTitle && !w.hideTitle && (
        <div className="flex shrink-0 items-center justify-between" style={{ fontSize: Math.round(30 * k), fontWeight: 600, lineHeight: 1.2, color: titleColor }}>
          <span className="flex min-w-0 items-center gap-2">{w.icon && <Icon value={w.icon} size={Math.round(32 * k)} />}<span className="truncate">{title}</span></span>
          {alert && <Icon value="i:alert-triangle" size={Math.round(36 * k)} />}
        </div>
      )}
      <div className="relative min-h-0 flex-1 overflow-hidden">{body}</div>
    </div>
  );
  const needsData = WIDGET_DEFS[w.type].data;
  const card = needsData ? cardFor(summary, w) : null;
  if (needsData && w.type !== "kpi" && !card) return shell(<Muted>ยังไม่มีข้อมูลจากหน้านี้</Muted>);
  const M = rowMetrics(L);

  switch (w.type) {
    case "kpi": {
      const v = kpiValue(summary, w);
      const px = Math.min(w.h * CELL_H * 0.55 * kn, w.w * CELL_W * 0.42 * kn, 260 * kn, w.h * CELL_H - 90);
      return shell(
        <div className="flex h-full items-center justify-center tabular-nums" style={{ fontSize: px, fontWeight: 700, lineHeight: 1, color: alert ? "#fff" : w.fg ?? P.accent[w.color ?? "blue"], fontFamily: P.mono ? MONO : undefined }}>
          {v == null ? "–" : <CountNum value={v} />}
        </div>,
      );
    }
    case "list": {
      const all = rowsFor(card, w);
      const cols = w.cols;
      const { thumb, rowH, fs } = rowSizing(w, M, k, cols);
      const fit = fitList(w, rowH);
      if (!all.length) return shell(<Muted ok>{w.overdueOnly ? "ไม่มีงานเลยกำหนด" : "ไม่มีงานค้าง"}</Muted>);
      const line = (r: StatusRow, key: string, x?: { style?: CSSProperties; charDelay?: number }) => (
        <RowLine key={key} r={r} wide={w.w >= 8} alert={alert} h={rowH} thumb={thumb} cols={cols} fs={fs} fmt={w.rowFmt} board={!!w.flipBoard && w.listAnim === "flip"} style={x?.style} charDelay={x?.charDelay} />
      );
      // กระดานพลิกแบบสนามบิน: ชุดละ N แถว · งานเลยกำหนดติดบนทุกชุด
      if (w.listAnim === "flip") {
        const per = w.flipRows ?? flipFit(w, rowH);
        return shell(<div className="h-full" style={{ paddingTop: 8 }}><FlipBoard sets={flipSets(all.slice(0, MAX_FLIP), per, isLateRow)} w={w} render={(r, i, x) => line(r, `${r.id}|${i}`, x)} /></div>);
      }
      // ว่าง = แบบเดิม (เลื่อนวนตามสวิตช์ของจอ) · scroll = เลื่อนขึ้นช้า ๆ เสมอ · none = นิ่ง
      // เลื่อนวน = เห็นครบทุกแถว (สูงสุด 30) · ไม่เลื่อน = ตามจำนวนที่ตั้ง (ไม่เกินที่กล่องพอดี)
      const scrolls = w.listAnim ? w.listAnim === "scroll" && L.motion : L.scroll;
      const rows = scrolls ? all : all.slice(0, Math.min(w.limit ?? 8, fit));
      return shell(<div style={{ paddingTop: 8 }}><Roll items={rows} fit={fit} force={w.listAnim ? w.listAnim === "scroll" : undefined} render={(r, key) => line(r, key)} /></div>);
    }
    case "ready": {
      const rows = rowsFor(card, w);
      const ok = rows.filter((r) => r.tone === "success");
      const not = rows.filter((r) => r.tone !== "success");
      const fit = fitReady(w, M.ready);
      if (w.w >= 8) {
        return shell(
          <div className="flex h-full" style={{ paddingTop: 8 }}>
            <div className="min-w-0 flex-1" style={{ marginRight: 20 }}><ReadyCol label="ยังไม่ครบ" n={not.length} rows={not} fit={fit} tone="warning" alert={alert} /></div>
            <div className="min-w-0 flex-1"><ReadyCol label="ของครบ พร้อมผลิต" n={ok.length} rows={ok} fit={fit} tone="success" alert={alert} /></div>
          </div>,
        );
      }
      return shell(<ReadyCol label={`ยังไม่ครบ ${not.length} · ครบ ${ok.length}`} n={null} rows={[...not, ...ok]} fit={fit} tone="warning" alert={alert} />);
    }
    case "calendar": return shell(<CalendarBody w={w} rows={rowsForCalDate(rowsFor(card, w), w)} now={now} alert={alert} />);
    case "chart": {
      const counts = chartCounts(card, w);
      if (!counts.length) return shell(<Muted ok>ไม่มีงานค้าง</Muted>);
      return shell(
        <div className={`h-full overflow-hidden pt-2 ${P.skin.dark ? "tvd-chart" : ""}`} style={{ zoom: 2 * k } as CSSProperties}>
          {w.chart === "bar"
            ? <HBarChart rows={counts.map((c) => ({ key: c.key, label: c.label, value: c.n }))} color={P.accent[w.color ?? "blue"]} showImages={false} rank={false} format={(v) => fmtN(v)} />
            : <DonutChart slices={counts.map((c) => ({ key: c.key, label: c.label, value: c.n, color: TONE_HEX[c.tone] }))} size={Math.max(90, Math.min(w.h * CELL_H, w.w * CELL_W) / 2 - 60)} />}
        </div>,
      );
    }
    case "clock": {
      if (w.clk) {
        const titleH = w.title && !w.hideTitle ? Math.round(36 * k) : 0;
        return shell(
          <ClockBody c={w.clk} now={now} width={w.w * CELL_W - PAD - 48} height={w.h * CELL_H - PAD - 36 - titleH} k={k} kn={kn}
            pal={{ text: P.text, sub: P.sub, mono: !!P.mono, blue: P.accent.blue }} fg={w.fg} globalSeconds={L.seconds} motion={L.motion} />,
          { noTitle: !w.title });
      }
      const date = now.toLocaleDateString("th-TH", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Bangkok" });
      const big = Math.min(w.h * CELL_H * 0.5, w.w * CELL_W * (L.seconds ? 0.2 : 0.3));
      return shell(
        <div className="flex h-full flex-col items-center justify-center">
          <div className="tabular-nums" style={{ fontSize: big, fontWeight: 700, lineHeight: 1, fontFamily: P.mono ? MONO : undefined, color: w.fg ?? (P.mono ? P.accent.blue : undefined) }}><ClockText now={now} /></div>
          {w.h >= 2 && <div style={{ fontSize: 30, color: P.sub, marginTop: 8 }}>{date}</div>}
        </div>, { noTitle: !w.title });
    }
    case "text":
      return shell(<div className="whitespace-pre-wrap" style={{ fontSize: Math.round((w.h >= 2 ? 44 : 34) * k), lineHeight: 1.3, fontWeight: 500, color: P.accent[w.color ?? "slate"] }}>{w.text || "พิมพ์ข้อความในแผงตั้งค่า"}</div>, { noTitle: !w.title });
    case "countdown": {
      const t = w.target ? Date.parse(`${w.target.length === 10 ? `${w.target}T00:00` : w.target}:00+07:00`) : NaN;
      const left = Number.isFinite(t) ? t - now.getTime() : NaN;
      const txt = !Number.isFinite(left) ? "ตั้งวันเวลาในแผงตั้งค่า" : left <= 0 ? "ถึงเวลาแล้ว"
        : left >= 86400000 ? `${Math.floor(left / 86400000)} วัน ${Math.floor((left % 86400000) / 3600000)} ชม.`
        : `${Math.floor(left / 3600000)} ชม. ${Math.floor((left % 3600000) / 60000)} นาที`;
      if (w.cdLook === "hourglass" && Number.isFinite(left)) {
        const titleH = !w.hideTitle ? Math.round(36 * k) : 0;
        // นาฬิกาทราย: เหลือไม่ถึงวัน = นับวินาที (ชม:นาที:วินาที) ให้เห็นทรายเดิน
        return shell(<CountdownHourglass leftMs={left} text={left > 0 && left < 86400000 ? fmtLeft(left) : txt} width={w.w * CELL_W - PAD - 48} height={w.h * CELL_H - PAD - 36 - titleH} color={w.fg ?? P.accent[w.color ?? "purple"]} kn={kn} motion={L.motion} mono={!!P.mono} />);
      }
      return shell(<div className="flex h-full items-center justify-center text-center tabular-nums" style={{ fontSize: Math.min(w.h * CELL_H * 0.35, 96) * kn, fontWeight: 700, color: w.fg ?? P.accent[w.color ?? "purple"] }}>{txt}</div>);
    }
    case "board": {
      const list = ownerBoard(rowsFor(card, w), Math.max(3, Math.floor((w.h * CELL_H - 90) / Math.round(64 * k))));
      const max = Math.max(1, ...list.map((x) => x.total));
      if (!list.length) return shell(<Muted>ไม่มีงานค้าง</Muted>);
      return shell(
        <div className="flex h-full flex-col justify-around">
          {list.map((x, i) => (
            <div key={x.owner} className="flex items-center gap-4" style={{ fontSize: Math.round(30 * k) }}>
              <span className="w-10 shrink-0 text-center tabular-nums" style={{ fontWeight: 700, color: i === 0 ? P.accent.amber : P.sub }}>{i + 1}</span>
              <span className="w-44 shrink-0 truncate" style={{ fontWeight: 600 }}>{x.owner}</span>
              <span className="relative h-5 min-w-0 flex-1 overflow-hidden rounded-full" style={{ background: P.cardBorder ?? "rgba(148,163,184,.25)" }}>
                <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.round((x.total / max) * 100)}%`, background: P.accent[w.color ?? "blue"] }} />
              </span>
              <span className="w-14 shrink-0 text-right tabular-nums" style={{ fontWeight: 700 }}>{x.total}</span>
              {x.overdue > 0 && <span className="shrink-0 rounded-full px-3 tabular-nums" style={{ background: "#dc2626", color: "#fff", fontSize: Math.round(24 * k) }}>เลย {x.overdue}</span>}
            </div>
          ))}
        </div>);
    }
    case "timeline": {
      const bs = dueTimeline(rowsFor(card, w), Math.max(1, Math.floor((w.h * CELL_H - 190) / Math.round(44 * k))));
      return shell(
        <div className="flex h-full gap-3">
          {bs.map((b) => (
            <div key={b.key} className="flex min-w-0 flex-1 flex-col gap-2 rounded-2xl p-3" style={{ background: b.red && b.n > 0 ? "rgba(220,38,38,.12)" : "rgba(148,163,184,.12)" }}>
              <div className="flex items-baseline justify-between" style={{ fontSize: Math.round(26 * k), fontWeight: 600, color: b.red && b.n > 0 ? "#dc2626" : P.sub }}>
                <span className="truncate">{b.label}</span><span className="tabular-nums" style={{ fontSize: Math.round(44 * k), fontWeight: 700, color: b.red && b.n > 0 ? "#dc2626" : P.text }}>{b.n}</span>
              </div>
              {b.items.map((r) => <div key={r.id} className="truncate" style={{ fontSize: Math.round(24 * k) }}>{r.title || r.code}</div>)}
            </div>
          ))}
        </div>);
    }
    case "qr": {
      if (!qrLink) return shell(<Muted>ยังไม่มีลิงก์ (เปิด QR ที่หน้าตาจอ)</Muted>);
      const size = Math.max(96, Math.min(w.h * CELL_H - (w.title ? 110 : 40), w.w * CELL_W - 60));
      return shell(<div className="flex h-full items-center justify-center"><QrCode text={qrLink} size={size} alt="สแกนเปิดหน้าสถานะแผนก" /></div>);
    }
    case "photos": return shell(<PhotoStrip images={w.images ?? []} />, { noTitle: !w.title });
    case "goal":
      if (gLook && goalX) {
        if (goalX.holiday) return shell(<Muted>{en ? "No goal today (day off)" : "วันนี้ไม่มีเป้า (วันหยุด)"}</Muted>);
        const boxW = w.w * CELL_W - PAD - 48, boxH = w.h * CELL_H - PAD - 36 - (w.hideTitle ? 0 : Math.round(40 * k));
        return shell(<GoalLookBody look={gLook} w={w} g={goalX} k={k} alert={alert} P={P} motion={L.motion} boxW={boxW} boxH={boxH} />);
      }
      return shell(goal!.holiday ? <Muted>วันนี้ไม่มีเป้า (วันหยุด)</Muted> : <GoalBody w={w} g={goal!} k={k} alert={alert} />);
  }
}

/** กล่องเป้า 3 แบบ (แถบยาว / วงกลม % / ตัวเลขใหญ่) + เส้น "ควรถึงตอนนี้" · ห้าม flex gap (WebView เก่า) */
function GoalBody({ w, g, k, alert }: { w: TvWidget; g: TvGoalState; k: number; alert: boolean }) {
  const L = useLook(), P = usePal();
  const style = w.goalStyle ?? "bar";
  const boxH = w.h * CELL_H - PAD - 36 - 40, boxW = w.w * CELL_W - PAD - 48;
  const shown = Math.min(100, Math.max(0, g.pct));
  const main = alert ? "#fff" : g.done ? P.ok : P.accent[w.color ?? "blue"];
  const sub = alert ? "#fee2e2" : P.sub;
  const mono = P.mono ? MONO : undefined;
  const value = g.value == null ? "–" : <CountNum value={g.value} />;
  const paceTxt = g.pace != null && !g.done && g.shouldBe != null ? `ควรถึง ${fmtN(g.shouldBe)} ตอนนี้` : null;
  const bar = (hgt: number) => (
    <div className="relative" style={{ height: hgt, marginTop: Math.round(12 * k) }}>
      <div className="h-full overflow-hidden rounded-full" style={{ background: alert ? "rgba(255,255,255,0.25)" : P.row }}>
        <div className="h-full rounded-full" style={{ width: `${shown}%`, background: alert ? "#fff" : g.done ? P.ok : P.bar, transformOrigin: "left", animation: L.motion ? "tvGrow 1.6s ease-out" : undefined }} />
      </div>
      {g.pace != null && !g.done && (
        <div style={{ position: "absolute", top: -6, bottom: -6, left: `${g.pace * 100}%`, width: 4, marginLeft: -2, borderRadius: 2, background: alert ? "#fde68a" : P.text, opacity: 0.85 }} />
      )}
    </div>
  );
  const foot = (
    <div className="flex items-center" style={{ fontSize: Math.round(26 * k), marginTop: Math.round(8 * k), color: sub }}>
      {g.done ? <span style={{ fontWeight: 600, color: alert ? "#fff" : P.ok }}>ครบเป้าแล้ว</span> : paceTxt && <span>{paceTxt}</span>}
      {g.behind && <span style={{ marginLeft: 16, fontWeight: 700, color: "#fff" }}>ช้ากว่าแผน</span>}
    </div>
  );
  if (style === "ring") {
    const d = Math.max(80, Math.min(boxH, boxW * 0.45));
    const sw = Math.max(10, Math.round(d * 0.11)), rad = (d - sw) / 2, C = 2 * Math.PI * rad;
    const pa = g.pace != null && !g.done ? g.pace * 2 * Math.PI - Math.PI / 2 : null;
    return (
      <div className="flex h-full items-center">
        <div className="relative shrink-0" style={{ width: d, height: d }}>
          <svg width={d} height={d} style={{ transform: "rotate(-90deg)" }}>
            <circle cx={d / 2} cy={d / 2} r={rad} fill="none" stroke={alert ? "rgba(255,255,255,0.25)" : P.row} strokeWidth={sw} />
            <circle cx={d / 2} cy={d / 2} r={rad} fill="none" stroke={alert ? "#fff" : g.done ? P.ok : P.bar} strokeWidth={sw} strokeLinecap="round" strokeDasharray={`${(C * shown) / 100} ${C}`} />
          </svg>
          {pa != null && <div style={{ position: "absolute", width: sw + 8, height: 4, borderRadius: 2, background: alert ? "#fde68a" : P.text, left: d / 2 + Math.cos(pa) * rad - (sw + 8) / 2, top: d / 2 + Math.sin(pa) * rad - 2, transform: `rotate(${pa}rad)` }} />}
          <div className="flex items-center justify-center tabular-nums" style={{ ...FILL, fontSize: Math.round(d * 0.24), fontWeight: 700, color: main, fontFamily: mono }}>{g.pct}%</div>
        </div>
        <div className="min-w-0 flex-1" style={{ marginLeft: Math.round(28 * k) }}>
          <div className="tabular-nums" style={{ fontSize: Math.min(boxH * 0.4, 110) * k, fontWeight: 700, lineHeight: 1, color: main, fontFamily: mono }}>{value}</div>
          <div className="tabular-nums" style={{ fontSize: Math.round(32 * k), marginTop: 6, color: sub }}>เป้า {fmtN(g.target)} {g.unit}</div>
          {foot}
        </div>
      </div>
    );
  }
  if (style === "big") {
    return (
      <div className="flex h-full flex-col items-center justify-center text-center">
        <div className="tabular-nums" style={{ fontSize: Math.min(boxH * 0.62, boxW * 0.3, 220) * k, fontWeight: 700, lineHeight: 1, color: main, fontFamily: mono }}>{value}</div>
        <div className="tabular-nums" style={{ fontSize: Math.round(34 * k), marginTop: 8, color: sub }}>/ {fmtN(g.target)} {g.unit} · <span style={{ fontWeight: 700, color: main }}>{g.pct}%</span></div>
        <div style={{ width: "80%" }}>{bar(Math.round(12 * k))}</div>
        {foot}
      </div>
    );
  }
  return (
    <div className="flex h-full flex-col justify-center">
      <div className="flex items-baseline" style={{ fontFamily: mono }}>
        <span className="tabular-nums" style={{ fontSize: Math.min(boxH * 0.45, 120) * k, fontWeight: 700, lineHeight: 1, color: main }}>{value}</span>
        <span className="tabular-nums" style={{ fontSize: Math.round(34 * k), marginLeft: 12, color: sub }}>/ {fmtN(g.target)} {g.unit}</span>
        <span className="tabular-nums" style={{ marginLeft: "auto", fontSize: Math.round(40 * k), fontWeight: 700, color: alert ? "#fff" : g.done ? P.ok : P.text }}>{g.pct}%</span>
      </div>
      {bar(Math.round(26 * k))}
      {foot}
    </div>
  );
}

const TONE_HEX: Record<StatusTone, string> = { neutral: "#64748b", info: "#3b82f6", warning: "#f59e0b", success: "#10b981", danger: "#ef4444", muted: "#cbd5e1" };

function Muted({ children, ok }: { children: ReactNode; ok?: boolean }) {
  const P = usePal();
  return <div className="flex h-full items-center justify-center text-center" style={{ fontSize: 34, fontWeight: 500, color: ok ? P.ok : P.muted }}>{ok && <span style={{ marginRight: 12, display: "inline-flex" }}><Icon value="i:circle-check" size={40} /></span>}{children}</div>;
}

function dueColor(P: TvPal, r: StatusRow, alert: boolean) {
  if (alert) return "#ffffff";
  if (r.daysOverdue === null) return P.due.none;
  if (r.daysOverdue > 0) return P.due.late;
  if (r.daysOverdue === 0) return P.due.today;
  return r.daysOverdue >= -2 ? P.due.soon : P.due.far;
}

/** แถบความคืบหน้า (ข้อเสนอ 7) — บาง ๆ ชิดล่างแถว · วิ่งตอนขึ้นจอ */
function ProgressBar({ pct, thick = 5, color }: { pct: number; thick?: number; color?: string }) {
  const L = useLook(), P = usePal();
  return <div className="pointer-events-none" style={{ position: "absolute", left: 0, bottom: 0, height: thick, width: `${Math.max(3, Math.min(100, pct))}%`, background: color ?? P.bar, transformOrigin: "left", animation: L.motion ? "tvGrow 1.4s ease-out" : undefined }} />;
}

/** แถวรายการ — cols = ช่องที่เลือกเอง (เรียงตามลำดับ) · ไม่ได้เลือก = แบบเดิม (ช่องตามความกว้างกล่อง) */
const sizeK = (s?: TvSize) => TV_SIZE_K[s ?? "m"];
/** กระดานดำตัวเหลือง (ธีมกระดานพลิก) */
const BOARD = { row: "#161616", late: "#3b0d0d", fg: "#facc15", sub: "#fde68a" };

/** แถวรายการ — cols = ช่องที่เลือกเอง (เรียงตามลำดับ) · ไม่ได้เลือก = แบบเดิม (ช่องตามความกว้างกล่อง)
 *  fmt = หน้าตาแต่ละช่อง (lib/tv-rows TvRowFmt · ว่าง = แบบเดิมทุกพิกเซล) · ช่องที่ตั้งตำแหน่ง (หน้าชื่อ/ต่อท้ายชื่อ/ใต้ชื่อ/ท้ายแถว) ไม่ตามลำดับที่ลาก
 *  board = ธีมกระดานพลิกดำ-เหลือง · charDelay = พลิกทีละตัวอักษร (เริ่มที่ ms) */
function RowLine({ r, wide, alert, h, thumb, cols, fs = 28, fmt, board, style, charDelay }: {
  r: StatusRow; wide: boolean; alert: boolean; h: number; thumb: number; cols?: TvRowField[]; fs?: number;
  fmt?: TvRowFmt; board?: boolean; style?: CSSProperties; charDelay?: number;
}) {
  const L = useLook(), P = usePal();
  const { jobColors } = useContext(RowCtx);
  const late = (r.daysOverdue ?? 0) > 0;
  const pill = P.pill[r.tone];
  const sub = alert ? "#fee2e2" : board ? BOARD.sub : P.sub;
  if (cols) {
    const f = fmt ?? {};
    const hasTitle = cols.includes("title");
    const txt = (s: string) => (charDelay != null ? <FlipText text={s} delay={charDelay} /> : s);
    // ตำแหน่งที่ตั้งเอง (ต้องมีชื่องาน · ไม่งั้นตามลำดับ) · ท้ายแถว = ใช้ได้เสมอ
    const posOf = (k: TvRowField) => {
      const p = k === "jobType" ? f.jobType?.pos : k === "status" ? f.status?.pos : undefined;
      return p === "end" || hasTitle ? p : undefined;
    };
    const flow = cols.filter((k) => !posOf(k));
    const at = (p: string) => cols.filter((k) => posOf(k) === p);
    const pct = r.progress != null ? Math.max(0, Math.min(100, Math.round(r.progress))) : null;
    const progStyle = f.progress?.style ?? "line";
    const progColor = f.progress?.color ?? P.bar;
    const showPct = f.progress?.showPct ?? (progStyle === "bar" || progStyle === "ring");
    const cell = (k: TvRowField, place: "flow" | "before" | "after" | "under" | "end" = "flow"): ReactNode => {
      const ml = place === "before" ? 0 : place === "under" ? 0 : 12;
      const mr = place === "before" || place === "under" ? 10 : 0;
      switch (k) {
        case "image": {
          const shape = f.image?.shape;
          return thumb > 0 ? <Thumb key={k} image={r.image} size={thumb} radius={shape === "circle" ? "50%" : shape === "square" ? 3 : 10} /> : null;
        }
        case "code": return r.code ? <span key={k} className="shrink-0 font-semibold tabular-nums" style={{ marginRight: 16, fontSize: f.code?.size ? Math.round(fs * sizeK(f.code.size)) : undefined, fontFamily: P.mono || board ? MONO : undefined }}>{txt(r.code)}</span> : null;
        case "title": return titleCell();
        case "note": return hasTitle || !r.note ? null : <span key={k} className="min-w-0 flex-1 truncate" style={{ color: sub, marginRight: 8 }}>{r.note}</span>;
        case "owner": {
          if (!r.owner) return null;
          if (f.owner?.style === "avatar") {
            const d = Math.round(fs * 1.25);
            return <span key={k} title={r.owner} className="flex shrink-0 items-center justify-center font-semibold" style={{ width: d, height: d, borderRadius: "50%", marginLeft: ml, marginRight: mr, fontSize: Math.round(d * 0.42), background: board ? "#facc15" : "#475569", color: board ? "#111" : "#fff" }}>{initialsOf(r.owner)}</span>;
          }
          return <span key={k} className="shrink-0 truncate" style={{ maxWidth: "22%", marginLeft: 12, color: sub }}>{r.owner}</span>;
        }
        case "brand": return r.brand ? <span key={k} className="shrink-0 truncate" style={{ maxWidth: "18%", marginLeft: 12, color: sub }}>{r.brand}</span> : null;
        case "jobType": {
          if (!r.jobType) return null;
          const c = jobColorOf(r.jobType.key, jobColors);
          const jfs = Math.round(fs * 0.75 * sizeK(f.jobType?.size));
          const st = f.jobType?.style ?? "chip";
          if (st === "chip") return <span key={k} className="shrink-0 whitespace-nowrap rounded-lg font-semibold" style={{ marginLeft: ml, marginRight: mr, padding: "1px 10px", fontSize: jfs, background: c, color: "#fff" }}>{r.jobType.label}</span>;
          if (st === "text") return <span key={k} className="shrink-0 whitespace-nowrap font-semibold" style={{ marginLeft: ml, marginRight: mr, fontSize: jfs, color: alert ? "#fff" : c }}>{r.jobType.label}</span>;
          return (
            <span key={k} className="flex shrink-0 items-center whitespace-nowrap" style={{ marginLeft: ml, marginRight: mr, fontSize: jfs, color: sub }}>
              <span style={{ display: "inline-block", width: Math.round(jfs * 0.7), height: Math.round(jfs * 0.7), borderRadius: "50%", background: c, marginRight: 6 }} />{r.jobType.label}
            </span>
          );
        }
        case "status": {
          const st = f.status?.style ?? "pill";
          const sk = sizeK(f.status?.size);
          if (st === "pill") return <span key={k} className="shrink-0 whitespace-nowrap rounded-lg px-2" style={{ fontSize: Math.round(fs * 0.86 * sk), marginLeft: ml, marginRight: mr, background: alert ? "rgba(255,255,255,0.2)" : pill[0], color: alert ? "#fff" : pill[1] }}>{r.status}</span>;
          if (st === "tag") return <span key={k} className="shrink-0 whitespace-nowrap" style={{ fontSize: Math.round(fs * 0.66 * sk), marginLeft: ml, marginRight: mr, padding: "0 6px", borderRadius: 6, boxShadow: `inset 0 0 0 2px ${alert ? "#fff" : TONE_HEX[r.tone]}`, color: alert ? "#fff" : board ? BOARD.fg : TONE_HEX[r.tone] }}>{r.status}</span>;
          if (st === "dot") {
            const d = Math.round(fs * 0.5 * sk);
            return <span key={k} title={r.status} className="flex shrink-0 items-center whitespace-nowrap" style={{ marginLeft: ml, marginRight: mr, fontSize: Math.round(fs * 0.7 * sk), color: sub }}><span style={{ display: "inline-block", width: d, height: d, borderRadius: "50%", background: TONE_HEX[r.tone], marginRight: 6 }} />{r.status}</span>;
          }
          return <span key={k} className="shrink-0 whitespace-nowrap font-semibold" style={{ marginLeft: ml, marginRight: mr, fontSize: Math.round(fs * 0.8 * sk), color: alert ? "#fff" : board ? BOARD.fg : TONE_HEX[r.tone] }}>{r.status}</span>;
        }
        case "due": {
          const ds = f.due?.style ?? "rel";
          const date = dueDateText(r.due);
          const t = ds === "date" ? date || dueText(r) : ds === "both" && date ? `${dueText(r)} · ${date}` : dueText(r);
          return <span key={k} className="shrink-0 whitespace-nowrap font-semibold" style={{ marginLeft: 12, fontSize: f.due?.size ? Math.round(fs * sizeK(f.due.size)) : undefined, color: dueColor(P, r, alert) }}>{t}</span>;
        }
        case "qty": return r.qty != null ? <span key={k} className="shrink-0 tabular-nums" style={{ marginLeft: 12 }}>× {fmtN(r.qty)}</span> : null;
        case "progress": {
          if (pct == null || progStyle === "line") return progStyle === "line" && showPct && pct != null ? <span key={k} className="shrink-0 tabular-nums" style={{ marginLeft: 12, color: sub, fontSize: Math.round(fs * 0.8) }}>{pct}%</span> : null;
          const pctTxt = <span className="tabular-nums" style={{ marginLeft: 8, fontSize: Math.round(fs * 0.8), color: sub }}>{pct}%</span>;
          if (progStyle === "pct") return <span key={k} className="shrink-0 tabular-nums font-semibold" style={{ marginLeft: 12, color: alert ? "#fff" : progColor }}>{pct}%</span>;
          if (progStyle === "bar") {
            const th = f.progress?.thick ?? 10;
            return (
              <span key={k} className="flex shrink-0 items-center" style={{ marginLeft: 12 }}>
                <span style={{ display: "inline-block", width: Math.round(fs * 4), height: th, borderRadius: th, overflow: "hidden", background: "rgba(148,163,184,0.3)" }}>
                  <span style={{ display: "block", height: "100%", width: `${Math.max(3, pct)}%`, background: alert ? "#fff" : progColor, transformOrigin: "left", animation: L.motion ? "tvGrow 1.4s ease-out" : undefined }} />
                </span>{showPct && pctTxt}
              </span>
            );
          }
          const d = Math.round(fs * 1.3), sw = Math.min(d / 3, f.progress?.thick ?? 5), rad = (d - sw) / 2, C = 2 * Math.PI * rad;
          return (
            <span key={k} className="flex shrink-0 items-center" style={{ marginLeft: 12 }}>
              <svg width={d} height={d} style={{ transform: "rotate(-90deg)" }}>
                <circle cx={d / 2} cy={d / 2} r={rad} fill="none" stroke="rgba(148,163,184,0.3)" strokeWidth={sw} />
                <circle cx={d / 2} cy={d / 2} r={rad} fill="none" stroke={alert ? "#fff" : progColor} strokeWidth={sw} strokeLinecap="round" strokeDasharray={`${(C * pct) / 100} ${C}`} />
              </svg>{showPct && pctTxt}
            </span>
          );
        }
      }
    };
    const titleCell = (): ReactNode => {
      const tf = f.title;
      const before = at("before"), after = at("after"), under = at("under");
      const note = cols.includes("note") && r.note ? <span style={{ color: sub, fontWeight: 400 }}> · {r.note}</span> : null;
      // ไม่ตั้งอะไรเลย = แบบเดิม
      if (!tf && !before.length && !after.length && !under.length) return <span key="title" className="min-w-0 flex-1 truncate" style={{ marginRight: 8 }}>{txt(r.title)}{note}</span>;
      const two = tf?.lines === 2;
      const tStyle: CSSProperties = {
        fontSize: tf?.size ? Math.round(fs * sizeK(tf.size)) : undefined, fontWeight: tf?.bold ? 700 : undefined, color: alert ? undefined : tf?.color,
        ...(two ? { display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", whiteSpace: "normal", lineHeight: 1.15, overflow: "hidden" } : {}),
      };
      return (
        <div key="title" className="min-w-0 flex-1" style={{ marginRight: 8 }}>
          <div className="flex min-w-0 items-center">
            {before.map((k) => cell(k, "before"))}
            <span className={`min-w-0 ${two ? "" : "truncate"}`} style={tStyle}>{txt(r.title)}{note}</span>
            {after.map((k) => cell(k, "after"))}
          </div>
          {under.length > 0 && <div className="flex min-w-0 items-center overflow-hidden" style={{ marginTop: 2 }}>{under.map((k) => cell(k, "under"))}</div>}
        </div>
      );
    };
    return (
      <div className="relative flex items-center overflow-hidden rounded-xl px-3" style={{ height: h, fontSize: fs, marginBottom: ROW_GAP, background: alert ? ALERT_ROW : board ? (late ? BOARD.late : BOARD.row) : late ? P.rowLate : P.row, ...(board ? { color: BOARD.fg, fontFamily: MONO } : {}), ...style }}>
        {flow.map((k) => cell(k))}
        {!hasTitle && !(cols.includes("note") && r.note) && <span className="flex-1" />}
        {at("end").map((k) => cell(k, "end"))}
        {cols.includes("progress") && pct != null && progStyle === "line" && <ProgressBar pct={r.progress ?? 0} thick={f.progress?.thick} color={f.progress?.color} />}
      </div>
    );
  }
  return (
    <div className="relative flex items-center overflow-hidden rounded-xl px-3" style={{ height: h, fontSize: fs, marginBottom: ROW_GAP, background: alert ? ALERT_ROW : late ? P.rowLate : P.row }}>
      {thumb > 0 && <Thumb image={r.image} size={thumb} />}
      {r.code && <span className="shrink-0 font-semibold tabular-nums" style={{ marginRight: 16, fontFamily: P.mono ? MONO : undefined }}>{r.code}</span>}
      <span className="min-w-0 flex-1 truncate">{r.title}{wide && r.note && <span style={{ color: alert ? "#fee2e2" : P.sub }}> · {r.note}</span>}</span>
      {wide && <span className="shrink-0 rounded-lg px-2" style={{ fontSize: 24, marginLeft: 16, background: alert ? "rgba(255,255,255,0.2)" : pill[0], color: alert ? "#fff" : pill[1] }}>{r.status}</span>}
      <span className="shrink-0 font-semibold" style={{ marginLeft: 16, color: dueColor(P, r, alert) }}>{dueText(r)}</span>
      {L.bars && r.progress != null && <ProgressBar pct={r.progress} />}
    </div>
  );
}

function ReadyCol({ label, n, rows, fit, tone, alert }: { label: string; n: number | null; rows: StatusRow[]; fit: number; tone: StatusTone; alert: boolean }) {
  const L = useLook(), P = usePal();
  const M = rowMetrics(L);
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center font-semibold" style={{ fontSize: 28, marginBottom: ROW_GAP, color: alert ? "#fff" : tone === "success" ? P.readyOkLabel : P.readyNotLabel }}>
        <span style={{ marginRight: 8, display: "inline-flex" }}><Icon value={tone === "success" ? "i:circle-check" : "i:alert-triangle"} size={32} /></span>{label}{n != null && <span className="tabular-nums" style={{ marginLeft: 6 }}>({fmtN(n)})</span>}
      </div>
      <div className="min-h-0 flex-1 overflow-hidden">
        <Roll items={rows} fit={fit} render={(r, key) => (
          <div key={key} className="relative flex items-center overflow-hidden rounded-xl px-3 py-1" style={{ minHeight: M.ready, marginBottom: ROW_GAP, fontSize: 26, lineHeight: 1.25, background: alert ? ALERT_ROW : r.tone === "success" ? P.readyOk : P.readyNot }}>
            {M.rthumb > 0 && <Thumb image={r.image} size={M.rthumb} />}
            <div className="min-w-0 flex-1">
              <div className="flex items-center">
                {r.code && <span className="shrink-0 font-semibold tabular-nums" style={{ marginRight: 12, fontFamily: P.mono ? MONO : undefined }}>{r.code}</span>}
                <span className="min-w-0 flex-1 truncate">{r.title}</span>
                <span className="shrink-0 font-semibold" style={{ marginLeft: 12, color: dueColor(P, r, alert) }}>{dueText(r)}</span>
              </div>
              {r.tone !== "success" && (r.note || r.status) && <div className="truncate" style={{ fontSize: 22, color: alert ? "#fee2e2" : P.readyNote }}>{r.note || r.status}</div>}
            </div>
            {L.bars && r.progress != null && <ProgressBar pct={r.progress} />}
          </div>
        )} />
      </div>
    </div>
  );
}

/** ปฏิทิน (ทั้งเดือน / สัปดาห์ · เริ่มวันจันทร์ · เวลาไทย) — ต่อวันโชว์รูปสินค้า + จำนวน (เกินแสดง +N)
 *  วันนี้ขอบฟ้า · มีงานเลยกำหนดขอบแดง · วันที่ผ่านแล้วจาง · นอกเดือนจางมาก · ห้าม flex gap (WebView เก่า) ใช้ margin แทน */
const CAL_DOW = ["จ", "อ", "พ", "พฤ", "ศ", "ส", "อา"];
const CAL_TODAY = "#0ea5e9", CAL_LATE = "#ef4444";
function CalendarBody({ w, rows, now, alert }: { w: TvWidget; rows: StatusRow[]; now: Date; alert: boolean }) {
  const L = useLook();
  const { hold } = useContext(RowCtx);
  const look = w.calLook ?? "grid";
  // สลับเองทุก 1 นาที (จอนิ่ง/หน้าจัดจอตอนหยุด = โชว์ตาราง)
  const [swapList, setSwapList] = useState(false);
  useEffect(() => {
    if (look !== "swap" || !L.motion) { setSwapList(false); return; }
    const t = setInterval(() => setSwapList((x) => !x), TV_CAL_SWAP_SEC * 1000);
    return () => clearInterval(t);
  }, [look, L.motion]);
  const paused = !!hold && w.calHold !== false;
  if (look === "list" || (look === "swap" && swapList)) return <CalList w={w} rows={rows} now={now} alert={alert} paused={paused} />;
  return <CalGrid w={w} rows={rows} now={now} alert={alert} paused={paused} />;
}

/** วนทีละขั้นทุก sec วินาที (run=false = ค้างขั้นที่ 0) */
function useStep(count: number, sec: number, run: boolean): number {
  const [s, setS] = useState(0);
  useEffect(() => {
    setS(0);
    if (!run || count < 2) return;
    const t = setInterval(() => setS((x) => (x + 1) % count), sec * 1000);
    return () => clearInterval(t);
  }, [count, sec, run]);
  return count ? s % count : 0;
}

function CalGrid({ w, rows, now, alert, paused }: { w: TvWidget; rows: StatusRow[]; now: Date; alert: boolean; paused: boolean }) {
  const P = usePal(), L = useLook();
  const qtyPct = (w.calQty ?? 70) / 100;
  const mode = w.calMode ?? "month";
  const days = calendarDays(now, mode);
  const { byDay, before } = bucketByDue(rows, days);
  const weeks = days.length / 7;
  const anim = w.calAnim ?? "spot";
  // แผงข้าง / แถบล่าง = ตารางเล็กลง (คิดขนาดรูปจากพื้นที่ที่เหลือ)
  const side = anim === "side", strip = anim === "strip";
  const fitW: TvWidget = side ? { ...w, w: w.w * 0.7 } : strip ? { ...w, h: Math.max(2, w.h * 0.7) } : w;
  // ขนาดช่องวัน → ขนาดรูป (lib calendarFit · ตัวหนังสือไม่พอที่ = ซ่อนเอง)
  const fit = calendarFit(fitW, weeks);
  const TOP = CAL_TOP_PX, DOWH = fit.dowH, DATE = fit.dateH, textFs = fit.textFs;
  const cw: TvWidget = fit.text ? w : { ...w, showCode: false, showName: false };
  const head = mode === "month"
    ? now.toLocaleDateString("th-TH", { month: "long", year: "numeric", timeZone: "Asia/Bangkok" })
    : `สัปดาห์ ${days[0].day} ${TH_MON[days[0].month]} – ${days[6].day} ${TH_MON[days[6].month]}`;
  const lateBefore = before.filter((r) => (r.daysOverdue ?? -1) > 0);
  // วันที่วนโชว์ (เริ่มวันนี้ · near = วันนี้+7 + วันที่เลยกำหนด) · ป๊อป/ไฮไลต์/มุม มีช่วงพักโชว์ปฏิทินเต็ม
  const order = calCycleDays(days, byDay, now, !!w.calNear);
  const panel = side || strip;
  const animOn = L.motion && anim !== "none" && !alert;
  const rest = panel ? 0 : SPOT_REST;
  const step = useStep(order.length ? order.length + rest : 0, w.calSpeed ?? SPOT_SEC, animOn && !paused);
  const focus = order.length && step < order.length && (animOn || panel) ? order[step] : null;
  const glowDay = anim === "glow" && animOn ? focus?.ymd : null;
  const cell = (d: TvCalDay) => {
    const items = byDay.get(d.ymd) ?? [];
    const late = items.some((r) => (r.daysOverdue ?? -1) > 0);
    const over = items.length > fit.n;
    const shown = over ? items.slice(0, Math.max(1, fit.n - 1)) : items;
    const extra = items.length - shown.length;
    const opacity = !d.inMonth ? 0.3 : d.isPast ? (late ? 0.9 : 0.4) : 1;
    const border = d.isToday ? CAL_TODAY : late ? CAL_LATE : null;
    const glow = glowDay === d.ymd;
    const gc = d.isToday ? CAL_TODAY : late ? CAL_LATE : "#38bdf8";
    return (
      <div key={d.ymd} className="min-w-0 flex-1" style={{ padding: 3, ...(anim === "glow" ? { position: "relative", zIndex: glow ? 3 : 1 } : {}) }}>
        <div className="relative h-full overflow-hidden rounded-xl" style={{
          padding: "4px 6px 6px", opacity: glow ? 1 : opacity,
          background: alert ? "rgba(255,255,255,0.14)" : items.length ? P.calItem : P.calEmpty,
          boxShadow: glow ? `inset 0 0 0 4px ${gc}, 0 0 26px 6px ${gc}` : border ? `inset 0 0 0 4px ${border}` : undefined,
          ...(anim === "glow" ? { transform: glow ? "scale(1.07)" : "scale(1)", transition: "transform .45s ease-out, box-shadow .45s ease-out" } : {}),
        }}>
          <div className="flex items-center font-semibold tabular-nums" style={{ height: DATE, fontSize: mode === "month" ? 26 : 30, lineHeight: 1 }}>
            <span className="rounded-lg" style={d.isToday ? { background: CAL_TODAY, color: "#fff", padding: "2px 8px" } : undefined}>
              {mode === "week" && <span style={{ marginRight: 8 }}>{CAL_DOW[d.dow]}</span>}{d.day}
            </span>
            {(d.day === 1 || (mode === "week" && d.dow === 0)) && <span style={{ fontSize: 18, marginLeft: 6, color: alert ? "#fee2e2" : P.sub }}>{TH_MON[d.month]}</span>}
            {d.isToday && <span style={{ fontSize: 18, marginLeft: 6, color: alert ? "#fff" : CAL_TODAY }}>วันนี้</span>}
          </div>
          <div className="flex flex-wrap" style={{ width: fit.cols * (fit.itemW + 6) }}>
            {shown.map((r, k) => <CalItem key={r.id} r={r} size={fit.size} itemW={fit.itemW} w={cw} fs={textFs} badge={extra > 0 && fit.n === 1 && k === 0 ? extra : 0} alert={alert} qtyPct={qtyPct} />)}
            {extra > 0 && fit.n > 1 && (
              <div className="flex items-center justify-center rounded-xl font-bold tabular-nums" style={{ width: fit.size, height: fit.size, margin: 3, fontSize: Math.max(22, Math.min(48, fit.size * 0.36)), background: alert ? "rgba(255,255,255,0.2)" : P.thumbBg, color: alert ? "#fff" : P.text }}>+{extra}</div>
            )}
          </div>
        </div>
      </div>
    );
  };
  const grid = (
    <>
      <div className="flex shrink-0 items-center" style={{ height: TOP }}>
        <span className="shrink-0 font-semibold" style={{ fontSize: 28, color: alert ? "#fff" : P.text }}>{head}</span>
        {rows.some((r) => r.calMark) && (
          <span className="flex shrink-0 items-center" style={{ marginLeft: 16, fontSize: 20, color: alert ? "#fee2e2" : P.sub }}>
            {(["qc", "worker", "late"] as const).map((k) => (
              <span key={k} className="flex items-center" style={{ marginRight: 14 }}>
                <span style={{ width: 16, height: 16, borderRadius: 5, marginRight: 6, boxShadow: `inset 0 0 0 4px ${TV_CAL_MARK[k].hex}` }} />{TV_CAL_MARK[k].th}
              </span>
            ))}
          </span>
        )}
        {lateBefore.length > 0 && (
          <span className="min-w-0 truncate rounded-xl font-semibold" style={{ marginLeft: 16, padding: "2px 12px", fontSize: 24, background: alert ? "#fff" : P.lateStrip[0], color: alert ? "#b91c1c" : P.lateStrip[1] }}>
            เลยกำหนดก่อนหน้านี้ {lateBefore.length} · {lateBefore.slice(0, 4).map((r) => r.code || r.title).join(", ")}{lateBefore.length > 4 ? " …" : ""}
          </span>
        )}
      </div>
      {mode === "month" && (
        <div className="flex shrink-0" style={{ height: DOWH }}>
          {CAL_DOW.map((x, i) => <div key={x} className="min-w-0 flex-1 text-center font-semibold" style={{ fontSize: 24, lineHeight: `${DOWH}px`, color: alert ? "#fee2e2" : i >= 5 ? P.due.late : P.sub }}>{x}</div>)}
        </div>
      )}
      <div className="flex min-h-0 flex-1 flex-col">
        {Array.from({ length: weeks }, (_, wk) => (
          <div key={wk} className="flex min-h-0 flex-1">{days.slice(wk * 7, wk * 7 + 7).map(cell)}</div>
        ))}
      </div>
    </>
  );
  const items = focus ? byDay.get(focus.ymd) ?? [] : [];
  if (side) {
    return (
      <div className="relative flex h-full" style={{ paddingTop: 6 }}>
        <div className="flex h-full min-w-0 flex-col" style={{ width: "70%" }}>{grid}</div>
        <div className="min-w-0 flex-1" style={{ marginLeft: 12 }}><CalFocus d={focus} items={items} w={w} qtyPct={qtyPct} mode="side" size={Math.round(Math.max(70, Math.min(150, (w.w * CELL_W * 0.3 - 70) / 2)))} /></div>
      </div>
    );
  }
  if (strip) {
    return (
      <div className="relative flex h-full flex-col" style={{ paddingTop: 6 }}>
        <div className="flex min-h-0 flex-col" style={{ height: "70%" }}>{grid}</div>
        <div className="min-h-0 flex-1" style={{ marginTop: 8 }}><CalFocus d={focus} items={items} w={w} qtyPct={qtyPct} mode="strip" size={Math.round(Math.max(50, Math.min(150, w.h * CELL_H * 0.3 - 70)))} /></div>
      </div>
    );
  }
  return (
    <div className="relative flex h-full flex-col" style={{ paddingTop: 6 }}>
      {anim === "spot" && focus && <CalSpotlight d={focus} byDay={byDay} w={w} qtyPct={qtyPct} />}
      {anim === "corner" && focus && (
        <div key={focus.ymd} style={{ position: "absolute", right: 6, bottom: 6, width: "36%", height: "44%", zIndex: 5, animation: "tvSpotIn .35s ease-out" }}>
          <CalFocus d={focus} items={items} w={w} qtyPct={qtyPct} mode="corner" size={Math.round(Math.max(56, Math.min(130, w.h * CELL_H * 0.44 - 110)))} />
        </div>
      )}
      {grid}
    </div>
  );
}

/** รายละเอียดวันที่กำลังวน — แผงข้าง / แถบล่าง / การ์ดมุม (เบา: เปลี่ยนวัน = จางเข้า) */
function CalFocus({ d, items, w, qtyPct, mode, size }: { d: TvCalDay | null; items: StatusRow[]; w: TvWidget; qtyPct: number; mode: "side" | "strip" | "corner"; size: number }) {
  const P = usePal();
  const box: CSSProperties = { height: "100%", borderRadius: 18, background: P.calItem, overflow: "hidden", padding: mode === "strip" ? "8px 14px" : "10px 14px", ...(mode === "corner" ? { background: P.card, boxShadow: "0 0 0 4px #38bdf8, 0 14px 40px rgba(0,0,0,0.45)" } : {}) };
  if (!d) return <div className="flex items-center justify-center text-center" style={{ ...box, fontSize: 24, color: P.sub }}>ไม่มีงานในช่วงนี้</div>;
  const late = items.some(isLateRow);
  const max = mode === "corner" ? 3 : mode === "strip" ? 8 : 6;
  const shown = items.slice(0, max);
  const more = items.length - shown.length;
  const headEl = (
    <div className="shrink-0" style={{ color: P.text, ...(mode === "strip" ? { width: 150, marginRight: 16 } : { marginBottom: 8 }) }}>
      <span className="font-bold tabular-nums" style={{ fontSize: mode === "corner" ? 40 : 52, lineHeight: 1 }}>{d.day}</span>
      <span style={{ fontSize: 24, color: P.sub, marginLeft: 8 }}>{CAL_DOW[d.dow]} · {TH_MON[d.month]}</span>
      <div style={{ fontSize: 22, color: d.isToday ? CAL_TODAY : late ? CAL_LATE : P.sub }}>{d.isToday ? "ส่งวันนี้" : late ? "เลยกำหนด" : "ต้องส่ง"} {items.length} งาน</div>
    </div>
  );
  return (
    <div key={d.ymd} className={mode === "strip" ? "flex items-center" : "flex flex-col"} style={{ ...box, animation: mode === "corner" ? undefined : "tvFadeIn .4s ease-out" }}>
      {headEl}
      <div className="flex min-h-0 min-w-0 flex-1 flex-wrap items-start overflow-hidden">
        {shown.map((r) => <div key={r.id} style={{ marginBottom: 6 }}><SpotItem r={r} size={size} w={w} qtyPct={qtyPct} gap={10} /></div>)}
        {more > 0 && <div className="shrink-0 self-center font-bold" style={{ fontSize: 32, color: P.sub }}>+{more}</div>}
      </div>
    </div>
  );
}

/** ปฏิทินแบบรายการตามวัน — เลยกำหนดอยู่บนสุด แล้วเรียงตามวันครบ · แถว/ช่อง/หน้าตาชุดเดียวกับกล่องรายการ
 *  แอนิเมชัน: กระดานพลิก (ค่าเริ่ม) / เลื่อนขึ้นช้า ๆ / นิ่ง */
function CalList({ w, rows, now, alert, paused }: { w: TvWidget; rows: StatusRow[]; now: Date; alert: boolean; paused: boolean }) {
  const L = useLook(), P = usePal();
  const k = TV_FONT_SCALE[w.font ?? "m"].k;
  const days = calendarDays(now, w.calMode ?? "month");
  const lines = calListLines(rows, now, days[days.length - 1].ymd, !!w.calNear);
  const cols = w.cols ?? NEW_LIST_FIELDS;
  const { thumb, rowH, fs } = rowSizing(w, rowMetrics(L), k, cols);
  if (!lines.length) return <Muted ok>ไม่มีงานที่ต้องส่งในช่วงนี้</Muted>;
  const headH = Math.round(30 * k);
  const anim = w.listAnim ?? "flip";
  const fitN = Math.max(1, Math.floor((boxPx(w) - (anim === "flip" ? FLIP_HEAD : 0) + ROW_GAP) / (rowH + ROW_GAP + headH * 0.5)));
  const per = w.flipRows ?? fitN;
  const board = !!w.flipBoard && anim === "flip";
  const one = (ln: TvCalLine, prev: TvCalLine | undefined, key: string, x?: { style?: CSSProperties; charDelay?: number }) => (
    <div key={key} style={x?.style}>
      {(!prev || prev.g !== ln.g) && (
        <div className="truncate font-semibold" style={{ height: headH, lineHeight: `${headH}px`, fontSize: Math.round(22 * k), color: alert ? "#fff" : ln.late ? CAL_LATE : board ? BOARD.fg : P.sub }}>{ln.label}</div>
      )}
      <RowLine r={ln.r} wide={w.w >= 8} alert={alert} h={rowH} thumb={thumb} cols={cols} fs={fs} fmt={w.rowFmt} board={board} charDelay={x?.charDelay} />
    </div>
  );
  if (anim === "flip") {
    // หัววันที่ขึ้นที่แถวแรกของชุด และเมื่อวันเปลี่ยน
    const sets = flipSets(lines.slice(0, MAX_FLIP), per, (l) => l.late).map((s) => s.map((ln, i) => ({ ln, prev: s[i - 1] })));
    return <div className="h-full" style={{ paddingTop: 6 }}><FlipBoard sets={sets} w={w} hold={paused} render={(x, i, a) => one(x.ln, x.prev, `${x.ln.r.id}|${i}`, a)} /></div>;
  }
  const list = anim === "scroll" ? lines.slice(0, MAX_ROLL) : lines.slice(0, per);
  return (
    <div style={{ paddingTop: 6 }}>
      <Roll items={list.map((ln, i) => ({ ln, prev: list[i - 1] }))} fit={per} force={anim === "scroll" && !paused} render={(x, key) => one(x.ln, x.prev, key)} />
    </div>
  );
}

/** 1 งานในช่องวัน = รูปสินค้า + จำนวนมุมขวาล่าง (+ รหัส/ชื่อ ถ้าเปิด) · ไม่มีรูป = รหัสแทนรูป */
function CalItem({ r, size, itemW, w, fs, badge, alert, qtyPct = 0.7 }: { r: StatusRow; size: number; itemW: number; w: TvWidget; fs: number; badge: number; alert: boolean; qtyPct?: number }) {
  const P = usePal();
  const [bad, setBad] = useState(false);
  const src = r.image && !bad ? r2ImageUrl(r.image, Math.round(size * 1.5)) : null;
  const late = (r.daysOverdue ?? -1) > 0;
  const name = r.title.replace(/\s×\s[\d,.]+$/, "");
  return (
    <div style={{ width: itemW, margin: 3 }}>
      <div className="relative overflow-hidden" style={{ width: size, height: size, borderRadius: 10, background: P.thumbBg, color: P.text, ...(r.calMark ? { outline: `${Math.max(3, Math.round(size * 0.05))}px solid ${TV_CAL_MARK[r.calMark].hex}`, outlineOffset: -Math.max(3, Math.round(size * 0.05)) } : {}) }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {src ? <img src={src} alt="" loading="lazy" onError={() => setBad(true)}
          // โหลดพังก่อน React พร้อม (onError หลุด) → เช็กตอนติดจอ
          ref={(el) => { if (el && el.complete && el.naturalWidth === 0) setTimeout(() => setBad(true), 0); }} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          : <div className="flex h-full w-full items-center justify-center overflow-hidden text-center font-semibold" style={{ fontSize: Math.max(13, Math.min(22, size * 0.17)), lineHeight: 1.15, padding: 4, wordBreak: "break-all" }}>{(w.showCode && r.code ? name : r.code) || name}</div>}
        {r.qty != null && r.qty > 0 && (
          <span className="tabular-nums font-bold" style={{ position: "absolute", right: 0, bottom: 0, padding: "1px 7px", borderTopLeftRadius: 10, fontSize: Math.round(Math.max(18, Math.min(40, size * 0.3)) * qtyPct), lineHeight: 1.1, background: late ? CAL_LATE : "rgba(15,23,42,0.78)", color: "#fff" }}>{fmtN(r.qty)}</span>
        )}
        {badge > 0 && <span className="font-bold tabular-nums" style={{ position: "absolute", right: 0, top: 0, padding: "1px 6px", borderBottomLeftRadius: 10, fontSize: Math.max(16, Math.min(30, size * 0.24)), background: "rgba(15,23,42,0.78)", color: "#fff" }}>+{badge}</span>}
      </div>
      {w.showCode && r.code && <div className="truncate font-semibold tabular-nums" style={{ fontSize: fs, lineHeight: `${fs + 4}px`, color: alert ? "#fff" : P.text, fontFamily: P.mono ? MONO : undefined }}>{r.code}</div>}
      {w.showName && <div className="truncate" style={{ fontSize: fs, lineHeight: `${fs + 4}px`, color: alert ? "#fee2e2" : P.sub }}>{name}</div>}
    </div>
  );
}

/** ปฏิทินแบบ B (เจ้าของเลือก 2026-12-08): ขยายเด่นทีละวันที่มีงาน ทุก 3 วิ — รูปใหญ่ จำนวนเล็กข้างล่าง · ครบรอบพักโชว์ปฏิทินเต็ม 6 วิ */
const SPOT_SEC = 3, SPOT_REST = 2;
//   ลำดับวัน + จังหวะวน (เร็ว 3/5/8 วิ · เฉพาะวันใกล้ ๆ) อยู่ที่ CalGrid (lib/tv-rows calCycleDays) — ที่นี่วาดการ์ดของวันที่ได้รับ
function CalSpotlight({ d, byDay, w, qtyPct }: { d: TvCalDay; byDay: Map<string, StatusRow[]>; w: TvWidget; qtyPct: number }) {
  const P = usePal();
  const items = (byDay.get(d.ymd) ?? []).slice(0, 5);
  const more = (byDay.get(d.ymd)?.length ?? 0) - items.length;
  const size = items.length <= 2 ? 300 : items.length === 3 ? 240 : 190;
  const late = items.some((r) => (r.daysOverdue ?? -1) > 0);
  return (
    <div key={d.ymd} className="tv-spot" style={{ position: "absolute", left: "6%", right: "6%", top: "12%", bottom: "8%", zIndex: 5, borderRadius: 28, background: P.card, boxShadow: `0 0 0 6px ${d.isToday ? CAL_TODAY : late ? CAL_LATE : "#38bdf8"}, 0 20px 60px rgba(0,0,0,0.5)`, display: "flex", alignItems: "center", padding: "20px 32px", overflow: "hidden" }}>
      <div className="shrink-0" style={{ width: 200, marginRight: 24, color: P.text }}>
        <div className="font-bold tabular-nums" style={{ fontSize: 76, lineHeight: 1 }}>{d.day}</div>
        <div style={{ fontSize: 30, color: P.sub }}>{CAL_DOW[d.dow]} · {TH_MON[d.month]}</div>
        <div style={{ fontSize: 26, marginTop: 6, color: d.isToday ? CAL_TODAY : late ? CAL_LATE : P.sub }}>{d.isToday ? "ส่งวันนี้" : late ? "เลยกำหนด" : "ต้องส่ง"} {byDay.get(d.ymd)?.length ?? 0} งาน</div>
      </div>
      <div className="flex min-w-0 flex-1 items-start overflow-hidden">
        {items.map((r) => <SpotItem key={r.id} r={r} size={size} w={w} qtyPct={qtyPct} />)}
        {more > 0 && <div className="shrink-0 self-center font-bold" style={{ fontSize: 44, color: P.sub, marginLeft: 12 }}>+{more}</div>}
      </div>
      <style>{`.tv-spot{animation:tvSpotIn .35s ease-out}@keyframes tvSpotIn{from{transform:scale(.9);opacity:0}to{transform:scale(1);opacity:1}}`}</style>
    </div>
  );
}
function SpotItem({ r, size, w, qtyPct, gap = 20 }: { r: StatusRow; size: number; w: TvWidget; qtyPct: number; gap?: number }) {
  const P = usePal();
  const [bad, setBad] = useState(false);
  const src = r.image && !bad ? r2ImageUrl(r.image, Math.round(size * 1.3)) : null;
  const name = r.title.replace(/\s×\s[\d,.]+$/, "");
  return (
    <div className="shrink-0 text-center" style={{ width: size, marginRight: gap }}>
      <div className="overflow-hidden" style={{ width: size, height: size, borderRadius: 18, background: P.thumbBg, color: P.text }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {src ? <img src={src} alt="" onError={() => setBad(true)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          : <div className="flex h-full w-full items-center justify-center font-semibold" style={{ fontSize: 30, padding: 8, wordBreak: "break-all" }}>{r.code || name}</div>}
      </div>
      {r.qty != null && r.qty > 0 && <div className="font-bold tabular-nums" style={{ fontSize: Math.round(44 * qtyPct), lineHeight: 1.2, color: P.text, marginTop: 4 }}>× {fmtN(r.qty)}</div>}
      {w.showCode && r.code && <div className="truncate" style={{ fontSize: 24, color: P.text }}>{r.code}</div>}
      {w.showName && <div className="truncate" style={{ fontSize: 22, color: P.sub }}>{name}</div>}
    </div>
  );
}

function PhotoStrip({ images }: { images: string[] }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (images.length < 2) return;
    const t = setInterval(() => setI((x) => (x + 1) % images.length), 8000);
    return () => clearInterval(t);
  }, [images.length]);
  if (!images.length) return <Muted>ใส่ลิงก์รูปในแผงตั้งค่า</Muted>;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={images[i % images.length]} alt="" className="h-full w-full rounded-2xl object-cover" />;
}

/** ข้อความแถบข่าววิ่ง = งานเลยกำหนดของจอนี้ (เลยนานสุดก่อน · ไม่นับการ์ดที่เป็นมุมมองซ้ำ) · ไม่มี = null */
export function tickerTextOf(summary: DeptSummary | null): string | null {
  if (!summary) return null;
  const seen = new Set<string>();
  const late: StatusRow[] = [];
  for (const c of summary.cards) {
    if (!c.hasData || c.inTotals === false) continue;
    for (const r of c.rows) if ((r.daysOverdue ?? 0) > 0 && !seen.has(r.id)) { seen.add(r.id); late.push(r); }
  }
  if (!late.length) return null;
  late.sort((a, b) => (b.daysOverdue ?? 0) - (a.daysOverdue ?? 0));
  return late.slice(0, 15).map((r) => `${r.code ? `${r.code} ` : ""}${r.title} (${r.daysOverdue} วัน)`).join("   ·   ");
}

/** พื้นจอตามธีม: สี + ไล่เฉด + ลาย + ภาพพื้นหลังของเรา (ความจาง/เบลอ) + โหลดฟอนต์ Google ของธีม — วางเป็นชั้นล่างสุด
 *  ธีมเดิม (ขาวสะอาด/มืดทันสมัย) = ไม่วาดอะไรเพิ่ม (พื้นสีเดิมจากกรอบนอก) */
export function TvBackdrop({ pal }: { pal: TvPal }) {
  const { backdrop, image, googleFont } = pal.skin;
  useThemeFont(googleFont);
  const plain = !image && Object.keys(backdrop).length === 1 && backdrop.background === pal.page;
  if (plain) return null;
  const src = image ? (/^https:\/\//i.test(image.src) ? image.src : r2ImageUrl(image.src, 1920)) : null;
  return (
    <div className="pointer-events-none" style={{ ...FILL, ...backdrop }}>
      {src && image && (
        <div style={{
          ...FILL, backgroundImage: `url("${src}")`, opacity: image.opacity / 100,
          backgroundSize: image.fit === "tile" ? "auto" : image.fit, backgroundRepeat: image.fit === "tile" ? "repeat" : "no-repeat", backgroundPosition: "center",
          ...(image.blur ? { filter: `blur(${image.blur}px)`, transform: "scale(1.04)" } : {}),
        }} />
      )}
    </div>
  );
}
/** โหลดฟอนต์ Google ของธีม (ครั้งเดียวต่อชื่อ) — ทีวีต้องต่อเน็ตได้ · โหลดไม่ได้ = ใช้ฟอนต์ปกติ */
export function useThemeFont(name: string | null) {
  useEffect(() => {
    if (!name || typeof document === "undefined") return;
    const id = `tvfont-${name.replace(/[^a-z0-9]/gi, "")}`;
    if (document.getElementById(id)) return;
    const el = document.createElement("link");
    el.id = id; el.rel = "stylesheet";
    el.href = `https://fonts.googleapis.com/css2?family=${name.trim().replace(/ /g, "+")}:wght@400;600;700&display=swap`;
    document.head.appendChild(el);
  }, [name]);
}

/** ชั้นตกแต่งดิจิทัล —พื้นหลังตารางขยับ (ข้อเสนอ 11) ใต้กล่อง · เส้นสแกน (ข้อเสนอ 10) ทับกล่อง · ขยับด้วย transform (เบาเครื่อง) */
export function GridLayer() {
  return <div className="pointer-events-none" style={{ position: "absolute", left: 0, top: HEAD_H, width: STAGE_W + 60, height: STAGE_H + 60, backgroundImage: "linear-gradient(rgba(56,189,248,0.07) 2px, transparent 2px), linear-gradient(90deg, rgba(56,189,248,0.07) 2px, transparent 2px)", backgroundSize: "60px 60px", animation: "tvGrid 8s linear infinite", willChange: "transform" }} />;
}
export function ScanLayer() {
  return <div className="pointer-events-none" style={{ position: "absolute", left: 0, top: 0, width: STAGE_W, height: 200, background: "linear-gradient(to bottom, rgba(56,189,248,0), rgba(56,189,248,0.10), rgba(56,189,248,0))", animation: "tvScan 7s linear infinite", willChange: "transform", zIndex: 3 }} />;
}

/** จอเต็ม 1 แผนก (หัว + widget ทั้งหมด) — ใช้ใน TvStage · look = หน้าตา/แอนิเมชันของจอนี้ (ไม่ส่ง = ขาวนิ่งแบบเดิม) */
export function TvScreenView({ title, icon, widgets, summary, now, updatedAt, headerExtra, look, today, goal, qr, noHeader, page, jobColors, hold }: {
  /** สีประเภทงาน (ค่าตั้งทีวี) · hold = มีประกาศด่วนขึ้นจอ → ปฏิทินหยุดวน */
  jobColors?: Record<string, string> | null; hold?: boolean;
  title: string; icon?: string; widgets: TvWidget[]; summary: DeptSummary | null; now: Date; updatedAt?: string | null; headerExtra?: ReactNode; look?: TvLookFlags;
  /** ยอดวันนี้ (กล่องเป้า) · qr = ลิงก์เต็มที่หัวจอ (หน้าสถานะแผนก) */
  today?: TvTodayCounts; qr?: string | null;
  /** กล่องเป้าแบบมีรายการ (TvFeed.goal) */
  goal?: TvGoalFeed | null;
  /** ไม่วาดหัวจอของแผนก (ตัวเล่นวาดหัวจอกลาง TvTopBar ทับแทน — ค้างทุกจอ ไม่กระพริบตอนวน) */
  noHeader?: boolean;
  /** หลายหน้า: key ของหน้า + แอนิเมชันเข้า (widgets = กล่องของหน้านี้แล้ว) — page-layer.tsx */
  page?: { key: string; transition: TvPageTransition; animate: boolean };
}) {
  const L = look ?? PLAIN_LOOK;
  const P = palForLook(L);
  return (
    <TvLookProvider look={L}>
      <QrCtx.Provider value={qr ?? null}>
      <TodayCtx.Provider value={today ?? NO_TODAY}>
      <RowCtx.Provider value={{ jobColors, hold }}>
      <GoalFeedCtx.Provider value={goal ?? null}>
      <div className="overflow-hidden" style={{ ...FILL, background: P.page, fontFamily: P.skin.font ?? "inherit" }}>
        <TvBackdrop pal={P} />
        <TvLookStyles />
        {L.grid && <GridLayer />}
        {!noHeader && <TvHeader title={title} icon={icon} updatedAt={updatedAt} now={now} extra={headerExtra} ticker={L.ticker ? tickerTextOf(summary) : null} qr={L.qr ? qr : null} />}
        <TvPageLayer pageKey={page?.key ?? "p0"} transition={page?.transition} animate={!!page?.animate && L.motion}>
          {widgets.map((w) => <div key={w.id} style={cellBox(w)}><TvWidgetBody w={w} summary={summary} now={now} /></div>)}
          {!widgets.length && <div className="flex items-center justify-center" style={{ ...FILL, top: HEAD_H, fontSize: 40, color: P.muted }}>ยังไม่ได้วาง widget บนจอนี้</div>}
        </TvPageLayer>
        {L.scan && <ScanLayer />}
      </div>
      </GoalFeedCtx.Provider>
      </RowCtx.Provider>
      </TodayCtx.Provider>
      </QrCtx.Provider>
    </TvLookProvider>
  );
}

/** ป้ายแดง: widget ที่เข้ากฎ "เป็นสีแดง" ทุกจอ (ใช้ทำแถบแจ้งเตือนบนสุด) */
export function alertsOf(screens: { label: string; layout: { widgets: TvWidget[] }; summary: DeptSummary | null }[]): { key: string; text: string }[] {
  const out: { key: string; text: string }[] = [];
  for (const s of screens) for (const w of s.layout.widgets) {
    if (!isAlert(s.summary, w)) continue;
    const v = alertValue(s.summary, w);
    out.push({ key: `${s.label}|${w.id}`, text: `${s.label}: ${w.title || WIDGET_DEFS[w.type].label} ${v == null ? "" : fmtN(v)}` });
  }
  return out;
}
