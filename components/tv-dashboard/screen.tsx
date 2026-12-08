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
import { dueText, type DeptSummary, type StatusRow, type StatusTone } from "@/lib/dept-status";
import {
  DEFAULT_TV_LOOK, boxLook, TV_CELL_PX, TV_COLS, TV_FONT_SCALE, TV_RADIUS_PX, TV_EDGE_PX, TV_ROWS, WIDGET_DEFS, alertValue, bucketByDue, calendarDays, calendarFit, CAL_TOP_PX, ownerBoard, dueTimeline, cardFor, chartCounts, goalState, goalTitle, isAlert, kpiValue, lookFlags, rowsFor,
  type TvCalDay, type TvColor, type TvGoalState, type TvLookFlags, type TvRowField, type TvTodayCounts, type TvWidget,
} from "@/lib/tv-dashboard";
import type { TvPageTransition } from "@/lib/tv-dashboard";
import { TvPageLayer } from "./page-layer";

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

type Pair = [bg: string, fg: string];
type Pal = {
  page: string; head: string; headText: string; headSub: string; headLine: string | null;
  card: string; cardBorder: string | null; cardTitle: string; text: string; sub: string;
  row: string; rowLate: string; muted: string; ok: string; thumbBg: string; thumbIcon: string; bar: string;
  pill: Record<StatusTone, Pair>; due: { late: string; today: string; soon: string; far: string; none: string };
  accent: Record<TvColor, string>; calToday: Pair; calItem: string; calEmpty: string;
  readyOk: string; readyNot: string; readyOkLabel: string; readyNotLabel: string; readyNote: string;
  lateStrip: Pair; ticker: string; mono: boolean;
};
const PAL: Record<"classic" | "digital", Pal> = {
  classic: {
    page: "#e2e8f0", head: "#0f172a", headText: "#ffffff", headSub: "#cbd5e1", headLine: null,
    card: "#ffffff", cardBorder: null, cardTitle: "#64748b", text: "#0f172a", sub: "#64748b",
    row: "#f8fafc", rowLate: "#fef2f2", muted: "#94a3b8", ok: "#059669", thumbBg: "#e2e8f0", thumbIcon: "#94a3b8", bar: "#3b82f6",
    pill: { neutral: ["#f1f5f9", "#334155"], info: ["#dbeafe", "#1e40af"], warning: ["#fef3c7", "#78350f"], success: ["#d1fae5", "#065f46"], danger: ["#fee2e2", "#991b1b"], muted: ["#f1f5f9", "#64748b"] },
    due: { late: "#dc2626", today: "#1d4ed8", soon: "#b45309", far: "#475569", none: "#94a3b8" },
    accent: { blue: "#2563eb", green: "#059669", amber: "#d97706", purple: "#7c3aed", slate: "#334155" },
    calToday: ["#2563eb", "#ffffff"], calItem: "#fffbeb", calEmpty: "#f8fafc",
    readyOk: "#ecfdf5", readyNot: "#fffbeb", readyOkLabel: "#047857", readyNotLabel: "#b45309", readyNote: "#92400e",
    lateStrip: ["#dc2626", "#ffffff"], ticker: "#dc2626", mono: false,
  },
  digital: {
    page: "#020617", head: "#0b1220", headText: "#e0f2fe", headSub: "#7dd3fc", headLine: "#0ea5e9",
    card: "#0b1626", cardBorder: "rgba(56,189,248,0.35)", cardTitle: "#7dd3fc", text: "#e2f3ff", sub: "#94a3b8",
    row: "rgba(148,163,184,0.10)", rowLate: "rgba(239,68,68,0.22)", muted: "#64748b", ok: "#34d399", thumbBg: "rgba(148,163,184,0.16)", thumbIcon: "#64748b", bar: "#22d3ee",
    pill: { neutral: ["#334155", "#f1f5f9"], info: ["#0c4a6e", "#bae6fd"], warning: ["#78350f", "#fde68a"], success: ["#064e3b", "#a7f3d0"], danger: ["#7f1d1d", "#fecaca"], muted: ["#1e293b", "#94a3b8"] },
    due: { late: "#f87171", today: "#7dd3fc", soon: "#fcd34d", far: "#cbd5e1", none: "#64748b" },
    accent: { blue: "#38bdf8", green: "#34d399", amber: "#fbbf24", purple: "#a78bfa", slate: "#e2e8f0" },
    calToday: ["#0284c7", "#ffffff"], calItem: "rgba(245,158,11,0.18)", calEmpty: "rgba(148,163,184,0.08)",
    readyOk: "rgba(16,185,129,0.16)", readyNot: "rgba(245,158,11,0.16)", readyOkLabel: "#6ee7b7", readyNotLabel: "#fcd34d", readyNote: "#fde68a",
    lateStrip: ["#b91c1c", "#ffffff"], ticker: "#991b1b", mono: true,
  },
};
const usePal = () => PAL[useLook().theme];
/** สีพื้นจอตามธีม (หน้าแก้ layout ใช้วาดพื้น) */
export const tvPageBg = (look: TvLookFlags) => PAL[look.theme].page;
/** ชุดสีของธีม (ใช้ในจอซ้อน: แจ้งเตือนเด้ง · ประกาศ · สรุปเช้า — overlays.tsx) */
export const tvPalette = (look: TvLookFlags): Pal => PAL[look.theme];
export type TvPal = Pal;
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

/** เวลาแบบดิจิทัล — มีวินาทีถ้าตั้งไว้ · โคลอนกะพริบเมื่อเปิดแอนิเมชัน */
export function ClockText({ now }: { now: Date }) {
  const L = useLook();
  const parts = hhmmss(now).split(":").slice(0, L.seconds ? 3 : 2);
  const out: ReactNode[] = [];
  parts.forEach((p, k) => {
    if (k) out.push(<span key={`c${k}`} style={L.seconds && L.motion ? { animation: "tvBlink 1s steps(1) infinite" } : undefined}>:</span>);
    out.push(<span key={k}>{p}</span>);
  });
  return <>{out}</>;
}

/** แถบข่าววิ่ง (ข้อเสนอ 8) — ข้อความวนซ้ายเรื่อย ๆ · ไม่มีแอนิเมชัน = ข้อความนิ่ง */
export function Ticker({ text, label = "เลยกำหนด", icon = "i:alert-triangle", bg, height = 58, fontSize = 30 }: { text: string; label?: string; icon?: string; bg?: string; height?: number; fontSize?: number }) {
  const L = useLook(), P = usePal();
  const dur = Math.max(18, Math.round(text.length * 0.22));
  return (
    <div className="flex min-w-0 flex-1 items-center overflow-hidden rounded-xl" style={{ height, background: bg ?? P.ticker, color: "#fff", fontSize, fontWeight: 600 }}>
      <span className="flex shrink-0 items-center px-4" style={{ background: "rgba(0,0,0,0.25)", height: "100%" }}><Icon value={icon} size={Math.round(fontSize * 1.07)} /><span style={{ marginLeft: 8 }}>{label}</span></span>
      <div className="min-w-0 flex-1 overflow-hidden whitespace-nowrap">
        {L.motion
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
function Thumb({ image, size }: { image?: string | null; size: number }) {
  const P = usePal();
  const [bad, setBad] = useState(false);
  const src = image && !bad ? r2ImageUrl(image, Math.round(size * 1.5)) : null;
  return (
    <div className="flex shrink-0 items-center justify-center overflow-hidden" style={{ width: size, height: size, borderRadius: 10, background: P.thumbBg, color: P.thumbIcon, marginRight: 14 }}>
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

/** รายการเลื่อนขึ้นวน (ข้อเสนอ 5) — แถวเกินกล่อง + เปิดแอนิเมชัน = ต่อแถวซ้ำ 2 ชุดแล้วเลื่อนครึ่งหนึ่งวนไป · ไม่งั้นตัดเท่าที่พอดี */
function Roll<T>({ items, fit, render }: { items: T[]; fit: number; render: (r: T, key: string) => ReactNode }) {
  const L = useLook();
  if (!L.scroll || items.length <= fit) return <>{items.slice(0, fit).map((r, k) => render(r, `a${k}`))}</>;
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
  const goal = w.type === "goal" ? goalState(today, w, now) : null;
  // กล่องเป้า: ช้ากว่าแผนเกินที่ตั้ง = แดง (เหมือนกล่องเกินเกณฑ์)
  const alert = isAlert(summary, w) || !!goal?.behind;
  const title = w.title || (w.type === "goal" ? goalTitle(w) : WIDGET_DEFS[w.type].label);
  const titleColor = alert ? "#fef2f2" : w.fg ? w.fg : w.color && w.type !== "kpi" && w.type !== "text" && w.type !== "countdown" ? P.accent[w.color] : P.cardTitle;
  const shell = (body: ReactNode, opts: { noTitle?: boolean } = {}) => (
    <div className="relative flex h-full w-full flex-col overflow-hidden" style={{
      padding: "18px 24px",
      borderRadius: TV_RADIUS_PX[w.radius ?? "md"], textAlign: w.align,
      background: alert ? "#dc2626" : w.bg ?? P.card, color: alert ? "#fff" : w.fg ?? P.text,
      boxShadow: alert ? "0 0 0 8px #fca5a5" : w.edge ? (w.edge === "none" ? undefined : `inset 0 0 0 ${TV_EDGE_PX[w.edge]}px ${w.fg ?? P.cardBorder ?? "#cbd5e1"}`) : P.cardBorder ? `inset 0 0 0 2px ${P.cardBorder}` : undefined,
    }}>
      {alert && L.pulse && <div className="pointer-events-none" style={{ ...FILL, borderRadius: TV_RADIUS_PX[w.radius ?? "md"], border: "8px solid #fee2e2", animation: "tvPulse 1.6s ease-in-out infinite" }} />}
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
      const thumb = cols ? (cols.includes("image") ? M.thumb || 40 : 0) : M.thumb;
      const rowH = Math.round(Math.max(M.list, thumb + 4) * k);
      const fit = fitList(w, rowH);
      // เลื่อนวน = เห็นครบทุกแถว (สูงสุด 30) · ไม่เลื่อน = ตามจำนวนที่ตั้ง (ไม่เกินที่กล่องพอดี)
      const rows = L.scroll ? all : all.slice(0, Math.min(w.limit ?? 8, fit));
      if (!rows.length) return shell(<Muted ok>{w.overdueOnly ? "ไม่มีงานเลยกำหนด" : "ไม่มีงานค้าง"}</Muted>);
      return shell(<div style={{ paddingTop: 8 }}><Roll items={rows} fit={fit} render={(r, key) => <RowLine key={key} r={r} wide={w.w >= 8} alert={alert} h={rowH} thumb={Math.round(thumb * k)} cols={cols} fs={Math.round(28 * k)} />} /></div>);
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
    case "calendar": return shell(<CalendarBody w={w} rows={rowsFor(card, w)} now={now} alert={alert} />);
    case "chart": {
      const counts = chartCounts(card, w);
      if (!counts.length) return shell(<Muted ok>ไม่มีงานค้าง</Muted>);
      return shell(
        <div className={`h-full overflow-hidden pt-2 ${L.theme === "digital" ? "tvd-chart" : ""}`} style={{ zoom: 2 * k } as CSSProperties}>
          {w.chart === "bar"
            ? <HBarChart rows={counts.map((c) => ({ key: c.key, label: c.label, value: c.n }))} color={P.accent[w.color ?? "blue"]} showImages={false} rank={false} format={(v) => fmtN(v)} />
            : <DonutChart slices={counts.map((c) => ({ key: c.key, label: c.label, value: c.n, color: TONE_HEX[c.tone] }))} size={Math.max(90, Math.min(w.h * CELL_H, w.w * CELL_W) / 2 - 60)} />}
        </div>,
      );
    }
    case "clock": {
      const date = now.toLocaleDateString("th-TH", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Bangkok" });
      const big = Math.min(w.h * CELL_H * 0.5, w.w * CELL_W * (L.seconds ? 0.2 : 0.3));
      return shell(
        <div className="flex h-full flex-col items-center justify-center">
          <div className="tabular-nums" style={{ fontSize: big, fontWeight: 700, lineHeight: 1, fontFamily: P.mono ? MONO : undefined, color: P.mono ? P.accent.blue : undefined }}><ClockText now={now} /></div>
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

function dueColor(P: Pal, r: StatusRow, alert: boolean) {
  if (alert) return "#ffffff";
  if (r.daysOverdue === null) return P.due.none;
  if (r.daysOverdue > 0) return P.due.late;
  if (r.daysOverdue === 0) return P.due.today;
  return r.daysOverdue >= -2 ? P.due.soon : P.due.far;
}

/** แถบความคืบหน้า (ข้อเสนอ 7) — บาง ๆ ชิดล่างแถว · วิ่งตอนขึ้นจอ */
function ProgressBar({ pct }: { pct: number }) {
  const L = useLook(), P = usePal();
  return <div className="pointer-events-none" style={{ position: "absolute", left: 0, bottom: 0, height: 5, width: `${Math.max(3, Math.min(100, pct))}%`, background: P.bar, transformOrigin: "left", animation: L.motion ? "tvGrow 1.4s ease-out" : undefined }} />;
}

/** แถวรายการ — cols = ช่องที่เลือกเอง (เรียงตามลำดับ) · ไม่ได้เลือก = แบบเดิม (ช่องตามความกว้างกล่อง) */
function RowLine({ r, wide, alert, h, thumb, cols, fs = 28 }: { r: StatusRow; wide: boolean; alert: boolean; h: number; thumb: number; cols?: TvRowField[]; fs?: number }) {
  const L = useLook(), P = usePal();
  const late = (r.daysOverdue ?? 0) > 0;
  const pill = P.pill[r.tone];
  const sub = alert ? "#fee2e2" : P.sub;
  if (cols) {
    const hasTitle = cols.includes("title");
    const cell = (f: TvRowField): ReactNode => {
      switch (f) {
        case "image": return thumb > 0 ? <Thumb key={f} image={r.image} size={thumb} /> : null;
        case "code": return r.code ? <span key={f} className="shrink-0 font-semibold tabular-nums" style={{ marginRight: 16, fontFamily: P.mono ? MONO : undefined }}>{r.code}</span> : null;
        case "title": return <span key={f} className="min-w-0 flex-1 truncate" style={{ marginRight: 8 }}>{r.title}{cols.includes("note") && r.note && <span style={{ color: sub }}> · {r.note}</span>}</span>;
        case "note": return hasTitle || !r.note ? null : <span key={f} className="min-w-0 flex-1 truncate" style={{ color: sub, marginRight: 8 }}>{r.note}</span>;
        case "owner": return r.owner ? <span key={f} className="shrink-0 truncate" style={{ maxWidth: "22%", marginLeft: 12, color: sub }}>{r.owner}</span> : null;
        case "brand": return r.brand ? <span key={f} className="shrink-0 truncate" style={{ maxWidth: "18%", marginLeft: 12, color: sub }}>{r.brand}</span> : null;
        case "status": return <span key={f} className="shrink-0 rounded-lg px-2" style={{ fontSize: Math.round(fs * 0.86), marginLeft: 12, background: alert ? "rgba(255,255,255,0.2)" : pill[0], color: alert ? "#fff" : pill[1] }}>{r.status}</span>;
        case "due": return <span key={f} className="shrink-0 font-semibold" style={{ marginLeft: 12, color: dueColor(P, r, alert) }}>{dueText(r)}</span>;
        case "qty": return r.qty != null ? <span key={f} className="shrink-0 tabular-nums" style={{ marginLeft: 12 }}>× {fmtN(r.qty)}</span> : null;
        case "progress": return null;   // แถบบาง ๆ ชิดล่างแถว (วาดด้านล่าง)
      }
    };
    return (
      <div className="relative flex items-center overflow-hidden rounded-xl px-3" style={{ height: h, fontSize: fs, marginBottom: ROW_GAP, background: alert ? ALERT_ROW : late ? P.rowLate : P.row }}>
        {cols.map(cell)}
        {!hasTitle && !(cols.includes("note") && r.note) && <span className="flex-1" />}
        {cols.includes("progress") && r.progress != null && <ProgressBar pct={r.progress} />}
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
  const P = usePal(), L = useLook();
  const qtyPct = (w.calQty ?? 70) / 100;
  const mode = w.calMode ?? "month";
  const days = calendarDays(now, mode);
  const { byDay, before } = bucketByDue(rows, days);
  const weeks = days.length / 7;
  // ขนาดช่องวัน → ขนาดรูป (lib calendarFit · ตัวหนังสือไม่พอที่ = ซ่อนเอง)
  const fit = calendarFit(w, weeks);
  const TOP = CAL_TOP_PX, DOWH = fit.dowH, DATE = fit.dateH, textFs = fit.textFs;
  const cw: TvWidget = fit.text ? w : { ...w, showCode: false, showName: false };
  const head = mode === "month"
    ? now.toLocaleDateString("th-TH", { month: "long", year: "numeric", timeZone: "Asia/Bangkok" })
    : `สัปดาห์ ${days[0].day} ${TH_MON[days[0].month]} – ${days[6].day} ${TH_MON[days[6].month]}`;
  const lateBefore = before.filter((r) => (r.daysOverdue ?? -1) > 0);
  const cell = (d: TvCalDay) => {
    const items = byDay.get(d.ymd) ?? [];
    const late = items.some((r) => (r.daysOverdue ?? -1) > 0);
    const over = items.length > fit.n;
    const shown = over ? items.slice(0, Math.max(1, fit.n - 1)) : items;
    const extra = items.length - shown.length;
    const opacity = !d.inMonth ? 0.3 : d.isPast ? (late ? 0.9 : 0.4) : 1;
    const border = d.isToday ? CAL_TODAY : late ? CAL_LATE : null;
    return (
      <div key={d.ymd} className="min-w-0 flex-1" style={{ padding: 3 }}>
        <div className="relative h-full overflow-hidden rounded-xl" style={{
          padding: "4px 6px 6px", opacity,
          background: alert ? "rgba(255,255,255,0.14)" : items.length ? P.calItem : P.calEmpty,
          boxShadow: border ? `inset 0 0 0 4px ${border}` : undefined,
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
  const spotOn = L.motion && (w.calAnim ?? "spot") === "spot" && !alert;
  return (
    <div className="relative flex h-full flex-col" style={{ paddingTop: 6 }}>
      {spotOn && <CalSpotlight days={days} byDay={byDay} w={w} qtyPct={qtyPct} />}
      <div className="flex shrink-0 items-center" style={{ height: TOP }}>
        <span className="shrink-0 font-semibold" style={{ fontSize: 28, color: alert ? "#fff" : P.text }}>{head}</span>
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
      <div className="relative overflow-hidden" style={{ width: size, height: size, borderRadius: 10, background: P.thumbBg, color: P.text }}>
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
function CalSpotlight({ days, byDay, w, qtyPct }: { days: TvCalDay[]; byDay: Map<string, StatusRow[]>; w: TvWidget; qtyPct: number }) {
  const P = usePal();
  // วันที่มีงาน เริ่มจากวันนี้ (วันที่ผ่านไปแล้วต่อท้าย)
  const list = days.filter((d) => d.inMonth && (byDay.get(d.ymd)?.length ?? 0) > 0);
  const start = list.findIndex((d) => !d.isPast || d.isToday);
  const order = start > 0 ? [...list.slice(start), ...list.slice(0, start)] : list;
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (!order.length) return;
    const t = setInterval(() => setStep((s) => (s + 1) % (order.length + SPOT_REST)), SPOT_SEC * 1000);
    return () => clearInterval(t);
  }, [order.length]);
  if (!order.length || step >= order.length) return null;
  const d = order[step];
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
function SpotItem({ r, size, w, qtyPct }: { r: StatusRow; size: number; w: TvWidget; qtyPct: number }) {
  const P = usePal();
  const [bad, setBad] = useState(false);
  const src = r.image && !bad ? r2ImageUrl(r.image, Math.round(size * 1.3)) : null;
  const name = r.title.replace(/\s×\s[\d,.]+$/, "");
  return (
    <div className="shrink-0 text-center" style={{ width: size, marginRight: 20 }}>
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

/** ชั้นตกแต่งดิจิทัล — พื้นหลังตารางขยับ (ข้อเสนอ 11) ใต้กล่อง · เส้นสแกน (ข้อเสนอ 10) ทับกล่อง · ขยับด้วย transform (เบาเครื่อง) */
export function GridLayer() {
  return <div className="pointer-events-none" style={{ position: "absolute", left: 0, top: HEAD_H, width: STAGE_W + 60, height: STAGE_H + 60, backgroundImage: "linear-gradient(rgba(56,189,248,0.07) 2px, transparent 2px), linear-gradient(90deg, rgba(56,189,248,0.07) 2px, transparent 2px)", backgroundSize: "60px 60px", animation: "tvGrid 8s linear infinite", willChange: "transform" }} />;
}
export function ScanLayer() {
  return <div className="pointer-events-none" style={{ position: "absolute", left: 0, top: 0, width: STAGE_W, height: 200, background: "linear-gradient(to bottom, rgba(56,189,248,0), rgba(56,189,248,0.10), rgba(56,189,248,0))", animation: "tvScan 7s linear infinite", willChange: "transform", zIndex: 3 }} />;
}

/** จอเต็ม 1 แผนก (หัว + widget ทั้งหมด) — ใช้ใน TvStage · look = หน้าตา/แอนิเมชันของจอนี้ (ไม่ส่ง = ขาวนิ่งแบบเดิม) */
export function TvScreenView({ title, icon, widgets, summary, now, updatedAt, headerExtra, look, today, qr, noHeader, page }: {
  title: string; icon?: string; widgets: TvWidget[]; summary: DeptSummary | null; now: Date; updatedAt?: string | null; headerExtra?: ReactNode; look?: TvLookFlags;
  /** ยอดวันนี้ (กล่องเป้า) · qr = ลิงก์เต็มที่หัวจอ (หน้าสถานะแผนก) */
  today?: TvTodayCounts; qr?: string | null;
  /** ไม่วาดหัวจอของแผนก (ตัวเล่นวาดหัวจอกลาง TvTopBar ทับแทน — ค้างทุกจอ ไม่กระพริบตอนวน) */
  noHeader?: boolean;
  /** หลายหน้า: key ของหน้า + แอนิเมชันเข้า (widgets = กล่องของหน้านี้แล้ว) — page-layer.tsx */
  page?: { key: string; transition: TvPageTransition; animate: boolean };
}) {
  const L = look ?? PLAIN_LOOK;
  const P = PAL[L.theme];
  return (
    <TvLookProvider look={L}>
      <QrCtx.Provider value={qr ?? null}>
      <TodayCtx.Provider value={today ?? NO_TODAY}>
      <div className="overflow-hidden" style={{ ...FILL, background: P.page, fontFamily: "inherit" }}>
        <TvLookStyles />
        {L.grid && <GridLayer />}
        {!noHeader && <TvHeader title={title} icon={icon} updatedAt={updatedAt} now={now} extra={headerExtra} ticker={L.ticker ? tickerTextOf(summary) : null} qr={L.qr ? qr : null} />}
        <TvPageLayer pageKey={page?.key ?? "p0"} transition={page?.transition} animate={!!page?.animate && L.motion}>
          {widgets.map((w) => <div key={w.id} style={cellBox(w)}><TvWidgetBody w={w} summary={summary} now={now} /></div>)}
          {!widgets.length && <div className="flex items-center justify-center" style={{ ...FILL, top: HEAD_H, fontSize: 40, color: P.muted }}>ยังไม่ได้วาง widget บนจอนี้</div>}
        </TvPageLayer>
        {L.scan && <ScanLayer />}
      </div>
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
