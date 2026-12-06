"use client";
/**
 * 📺 จอทีวี 1 จอ (ของกลาง) — วาดที่ขนาดจริง 1920×1080 แล้วย่อ/ขยายให้พอดีกรอบ (TvStage)
 *   ใช้ที่: /tv (ทีวีจริง) · /admin/tv (ดูตัวอย่าง) · /admin/tv/editor (ลากวาง — เห็นเหมือนทีวีทุกพิกเซล)
 *   ตาราง 16 × 9 ช่อง ใต้แถบหัว · widget วาดจาก DeptSummary (lib/tv-dashboard) · กดอะไรไม่ได้ (จอดูอย่างเดียว)
 *   กราฟใช้กราฟกลาง components/charts (ขยาย 2 เท่าให้อ่านจากไกล)
 */
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Icon } from "@/components/icon";
import { DonutChart, HBarChart } from "@/components/charts";
import { dueText, type DeptSummary, type StatusRow, type StatusTone } from "@/lib/dept-status";
import {
  TV_COLS, TV_ROWS, WIDGET_DEFS, alertValue, cardFor, isAlert, kpiValue, rowsFor, rowsThatFit,
  type TvColor, type TvWidget,
} from "@/lib/tv-dashboard";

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

const ACCENT: Record<TvColor, string> = { blue: "#2563eb", green: "#059669", amber: "#d97706", purple: "#7c3aed", slate: "#334155" };
const TONE_HEX: Record<StatusTone, string> = { neutral: "#64748b", info: "#3b82f6", warning: "#f59e0b", success: "#10b981", danger: "#ef4444", muted: "#cbd5e1" };
const TONE_PILL: Record<StatusTone, string> = {
  neutral: "bg-slate-100 text-slate-700", info: "bg-blue-100 text-blue-800", warning: "bg-amber-100 text-amber-900",
  success: "bg-emerald-100 text-emerald-800", danger: "bg-red-100 text-red-800", muted: "bg-slate-100 text-slate-500",
};
const fmtN = (n: number) => n.toLocaleString("th-TH");
const TH_DOW = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"];
const TH_MON = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

/** หัวจอ: ชื่อแผนก · เวลาอัปเดต · นาฬิกา */
export function TvHeader({ title, icon, updatedAt, now, extra }: { title: string; icon?: string; updatedAt?: string | null; now: Date; extra?: ReactNode }) {
  const t = (d: Date) => d.toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" });
  return (
    <div className="absolute inset-x-0 top-0 flex items-center justify-between bg-slate-900 px-8 text-white" style={{ height: HEAD_H }}>
      <div className="flex items-center gap-4" style={{ fontSize: 44, fontWeight: 600 }}>
        {icon && <Icon value={icon} size={46} />}<span>{title}</span>
      </div>
      <div className="flex items-center gap-8" style={{ fontSize: 30 }}>
        {extra}
        {updatedAt && <span className="text-slate-300">อัปเดต {t(new Date(updatedAt))}</span>}
        <span className="tabular-nums" style={{ fontSize: 44, fontWeight: 600 }}>{t(now)}</span>
      </div>
    </div>
  );
}

/** widget 1 กล่อง (ไม่มีตำแหน่ง — ตัวเรียกวางเอง) */
export function TvWidgetBody({ w, summary, now }: { w: TvWidget; summary: DeptSummary | null; now: Date }) {
  const alert = isAlert(summary, w);
  const title = w.title || WIDGET_DEFS[w.type].label;
  const shell = (body: ReactNode, opts: { noTitle?: boolean } = {}) => (
    <div className={`flex h-full w-full flex-col overflow-hidden rounded-3xl ${alert ? "bg-red-600 text-white ring-8 ring-red-300" : "bg-white text-slate-900"}`} style={{ padding: "18px 24px" }}>
      {!opts.noTitle && (
        <div className={`flex shrink-0 items-center justify-between gap-3 ${alert ? "text-red-50" : "text-slate-500"}`} style={{ fontSize: 30, fontWeight: 600, lineHeight: 1.2 }}>
          <span className="truncate">{title}</span>
          {alert && <Icon value="i:alert-triangle" size={36} />}
        </div>
      )}
      <div className="relative min-h-0 flex-1">{body}</div>
    </div>
  );
  const needsData = WIDGET_DEFS[w.type].data;
  const card = needsData ? cardFor(summary, w) : null;
  if (needsData && w.type !== "kpi" && !card) return shell(<Muted>ยังไม่มีข้อมูลจากหน้านี้</Muted>);

  switch (w.type) {
    case "kpi": {
      const v = kpiValue(summary, w);
      const px = Math.min(w.h * CELL_H * 0.55, w.w * CELL_W * 0.42, 260);
      return shell(
        <div className="flex h-full items-center justify-center tabular-nums" style={{ fontSize: px, fontWeight: 700, lineHeight: 1, color: alert ? "#fff" : ACCENT[w.color ?? "blue"] }}>
          {v == null ? "–" : fmtN(v)}
        </div>,
      );
    }
    case "list": {
      const rows = rowsFor(card, w).slice(0, Math.min(w.limit ?? 8, rowsThatFit(w)));
      if (!rows.length) return shell(<Muted ok>{w.overdueOnly ? "ไม่มีงานเลยกำหนด" : "ไม่มีงานค้าง"}</Muted>);
      return shell(<div className="flex flex-col gap-1.5 pt-2">{rows.map((r) => <RowLine key={r.id} r={r} wide={w.w >= 8} alert={alert} />)}</div>);
    }
    case "ready": {
      const rows = rowsFor(card, w);
      const ok = rows.filter((r) => r.tone === "success");
      const not = rows.filter((r) => r.tone !== "success");
      const fit = rowsThatFit(w) - 1;
      if (w.w >= 8) {
        return shell(
          <div className="grid h-full grid-cols-2 gap-5 pt-2">
            <ReadyCol label="ยังไม่ครบ" n={not.length} rows={not.slice(0, fit)} tone="warning" alert={alert} />
            <ReadyCol label="ของครบ พร้อมผลิต" n={ok.length} rows={ok.slice(0, fit)} tone="success" alert={alert} />
          </div>,
        );
      }
      return shell(<ReadyCol label={`ยังไม่ครบ ${not.length} · ครบ ${ok.length}`} n={null} rows={[...not, ...ok].slice(0, fit)} tone="warning" alert={alert} />);
    }
    case "calendar": return shell(<CalendarBody w={w} rows={rowsFor(card, w)} now={now} alert={alert} />);
    case "chart": {
      const counts = card!.counts.filter((c) => c.n > 0);
      if (!counts.length) return shell(<Muted ok>ไม่มีงานค้าง</Muted>);
      return shell(
        <div className="h-full overflow-hidden pt-2" style={{ zoom: 2 } as CSSProperties}>
          {w.chart === "bar"
            ? <HBarChart rows={counts.map((c) => ({ key: c.key, label: c.label, value: c.n }))} color={ACCENT[w.color ?? "blue"]} showImages={false} rank={false} format={(v) => fmtN(v)} />
            : <DonutChart slices={counts.map((c) => ({ key: c.key, label: c.label, value: c.n, color: TONE_HEX[c.tone] }))} size={Math.max(90, Math.min(w.h * CELL_H, w.w * CELL_W) / 2 - 60)} />}
        </div>,
      );
    }
    case "clock": {
      const time = now.toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" });
      const date = now.toLocaleDateString("th-TH", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Bangkok" });
      return shell(
        <div className="flex h-full flex-col items-center justify-center">
          <div className="tabular-nums" style={{ fontSize: Math.min(w.h * CELL_H * 0.5, w.w * CELL_W * 0.3), fontWeight: 700, lineHeight: 1 }}>{time}</div>
          {w.h >= 2 && <div className="text-slate-500" style={{ fontSize: 30 }}>{date}</div>}
        </div>, { noTitle: !w.title });
    }
    case "text":
      return shell(<div className="whitespace-pre-wrap" style={{ fontSize: w.h >= 2 ? 44 : 34, lineHeight: 1.3, fontWeight: 500, color: ACCENT[w.color ?? "slate"] }}>{w.text || "พิมพ์ข้อความในแผงตั้งค่า"}</div>, { noTitle: !w.title });
    case "countdown": {
      const t = w.target ? Date.parse(`${w.target.length === 10 ? `${w.target}T00:00` : w.target}:00+07:00`) : NaN;
      const left = Number.isFinite(t) ? t - now.getTime() : NaN;
      const txt = !Number.isFinite(left) ? "ตั้งวันเวลาในแผงตั้งค่า" : left <= 0 ? "ถึงเวลาแล้ว"
        : left >= 86400000 ? `${Math.floor(left / 86400000)} วัน ${Math.floor((left % 86400000) / 3600000)} ชม.`
        : `${Math.floor(left / 3600000)} ชม. ${Math.floor((left % 3600000) / 60000)} นาที`;
      return shell(<div className="flex h-full items-center justify-center text-center tabular-nums" style={{ fontSize: Math.min(w.h * CELL_H * 0.35, 96), fontWeight: 700, color: ACCENT[w.color ?? "purple"] }}>{txt}</div>);
    }
    case "photos": return shell(<PhotoStrip images={w.images ?? []} />, { noTitle: !w.title });
  }
}

function Muted({ children, ok }: { children: ReactNode; ok?: boolean }) {
  return <div className={`flex h-full items-center justify-center text-center ${ok ? "text-emerald-600" : "text-slate-400"}`} style={{ fontSize: 34, fontWeight: 500 }}>{ok && <Icon value="i:circle-check" size={40} className="mr-3" />}{children}</div>;
}

function dueColor(r: StatusRow, alert: boolean) {
  if (alert) return "text-white";
  if (r.daysOverdue === null) return "text-slate-400";
  if (r.daysOverdue > 0) return "text-red-600";
  if (r.daysOverdue === 0) return "text-blue-700";
  return r.daysOverdue >= -2 ? "text-amber-700" : "text-slate-600";
}

function RowLine({ r, wide, alert }: { r: StatusRow; wide: boolean; alert: boolean }) {
  const late = (r.daysOverdue ?? 0) > 0;
  return (
    <div className={`flex items-center gap-4 rounded-xl px-3 ${alert ? "bg-red-700/50" : late ? "bg-red-50" : "bg-slate-50"}`} style={{ height: 50, fontSize: 28 }}>
      {r.code && <span className="shrink-0 font-semibold tabular-nums">{r.code}</span>}
      <span className="min-w-0 flex-1 truncate">{r.title}{wide && r.note && <span className={alert ? "text-red-100" : "text-slate-500"}> · {r.note}</span>}</span>
      {wide && <span className={`shrink-0 rounded-lg px-2 ${alert ? "bg-white/20" : TONE_PILL[r.tone]}`} style={{ fontSize: 24 }}>{r.status}</span>}
      <span className={`shrink-0 font-semibold ${dueColor(r, alert)}`}>{dueText(r)}</span>
    </div>
  );
}

function ReadyCol({ label, n, rows, tone, alert }: { label: string; n: number | null; rows: StatusRow[]; tone: StatusTone; alert: boolean }) {
  return (
    <div className="flex min-h-0 flex-col gap-1.5">
      <div className={`flex items-center gap-2 font-semibold ${alert ? "text-white" : tone === "success" ? "text-emerald-700" : "text-amber-700"}`} style={{ fontSize: 28 }}>
        <Icon value={tone === "success" ? "i:circle-check" : "i:alert-triangle"} size={32} />{label}{n != null && <span className="tabular-nums">({fmtN(n)})</span>}
      </div>
      {rows.map((r) => (
        <div key={r.id} className={`rounded-xl px-3 py-1 ${alert ? "bg-red-700/50" : r.tone === "success" ? "bg-emerald-50" : "bg-amber-50"}`} style={{ fontSize: 26, lineHeight: 1.25 }}>
          <div className="flex items-center gap-3">
            {r.code && <span className="shrink-0 font-semibold tabular-nums">{r.code}</span>}
            <span className="min-w-0 flex-1 truncate">{r.title}</span>
            <span className={`shrink-0 font-semibold ${dueColor(r, alert)}`}>{dueText(r)}</span>
          </div>
          {r.tone !== "success" && (r.note || r.status) && <div className={`truncate ${alert ? "text-red-100" : "text-amber-800"}`} style={{ fontSize: 22 }}>{r.note || r.status}</div>}
        </div>
      ))}
    </div>
  );
}

function CalendarBody({ w, rows, now, alert }: { w: TvWidget; rows: StatusRow[]; now: Date; alert: boolean }) {
  const days = w.days ?? 14;
  const today = new Date(now.getTime() + 7 * 3600000);
  const late = rows.filter((r) => (r.daysOverdue ?? -1) > 0);
  const cols = Math.min(7, Math.max(3, Math.floor(w.w * CELL_W / 210)));
  const cells = Array.from({ length: days }, (_, i) => {
    const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() + i));
    const items = rows.filter((r) => r.daysOverdue === -i);
    return { d, i, items };
  });
  return (
    <div className="flex h-full flex-col gap-2 pt-2">
      {late.length > 0 && (
        <div className={`truncate rounded-xl px-3 py-1 font-semibold ${alert ? "bg-white text-red-700" : "bg-red-600 text-white"}`} style={{ fontSize: 28 }}>
          เลยกำหนด {late.length} · {late.slice(0, 4).map((r) => r.code || r.title).join(", ")}{late.length > 4 ? " …" : ""}
        </div>
      )}
      <div className="grid min-h-0 flex-1 gap-2" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gridAutoRows: "minmax(0, 1fr)" }}>
        {cells.map(({ d, i, items }) => (
          <div key={i} className={`min-h-0 overflow-hidden rounded-xl px-2 py-1 ${i === 0 ? "bg-blue-600 text-white" : alert ? "bg-red-700/40" : items.length ? "bg-amber-50" : "bg-slate-50"}`} style={{ fontSize: 22, lineHeight: 1.2 }}>
            <div className="flex items-baseline justify-between font-semibold" style={{ fontSize: 24 }}>
              <span>{i === 0 ? "วันนี้" : `${TH_DOW[d.getUTCDay()]} ${d.getUTCDate()}`}</span>
              {d.getUTCDate() === 1 && <span style={{ fontSize: 18 }}>{TH_MON[d.getUTCMonth()]}</span>}
              {items.length > 0 && <span className="tabular-nums">{items.length}</span>}
            </div>
            {items.slice(0, 3).map((r) => <div key={r.id} className="truncate">{r.code || r.title}</div>)}
          </div>
        ))}
      </div>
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

/** จอเต็ม 1 แผนก (หัว + widget ทั้งหมด) — ใช้ใน TvStage */
export function TvScreenView({ title, icon, widgets, summary, now, updatedAt, headerExtra }: {
  title: string; icon?: string; widgets: TvWidget[]; summary: DeptSummary | null; now: Date; updatedAt?: string | null; headerExtra?: ReactNode;
}) {
  return (
    <div className="absolute inset-0 bg-slate-200" style={{ fontFamily: "inherit" }}>
      <TvHeader title={title} icon={icon} updatedAt={updatedAt} now={now} extra={headerExtra} />
      {widgets.map((w) => <div key={w.id} style={cellBox(w)}><TvWidgetBody w={w} summary={summary} now={now} /></div>)}
      {!widgets.length && <div className="absolute inset-0 flex items-center justify-center text-slate-500" style={{ top: HEAD_H, fontSize: 40 }}>ยังไม่ได้วาง widget บนจอนี้</div>}
    </div>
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
