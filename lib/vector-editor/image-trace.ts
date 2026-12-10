/**
 * แผงแปลงรูปเป็นเส้นในตัวแก้ไข (แบบ Illustrator · 2026-12-10) — ส่วนคำนวณล้วน (ไม่มี DOM) ให้เทสต์ได้
 *   ค่าในแผง = แบบงาน 6 แบบของหน้าแปลงรูป (TRACE_JOBS) + จำนวนสี + ความละเอียด + ลบพื้นขาว → TraceSettings ของตัวแปลงกลาง (traceRaster)
 *   ใช้ที่: components/vector-editor/use-image-trace.ts · image-trace-panel.tsx
 */
import { TRACE_JOBS, qualityWarnings, uiColors, withUiColors, type TraceLayer, type TraceResult, type TraceSettings } from "./trace-color";
import type { RawImage } from "./trace";

export type TracePanelValues = { job: string; colors: number; detail: number; dropWhite: boolean };

const jobOf = (key: string) => TRACE_JOBS.find((j) => j.key === key) ?? TRACE_JOBS[0];

/** ค่าเริ่มของแบบงาน (กดเลือกแบบงาน / คืนค่า) */
export function valuesForJob(key: string): TracePanelValues {
  const j = jobOf(key);
  return { job: j.key, colors: uiColors(j.s), detail: j.s.detail ?? 3, dropWhite: j.s.dropBg };
}

/** ค่าในแผง → ตั้งค่าตัวแปลง */
export function settingsFor(v: TracePanelValues): TraceSettings {
  const base = jobOf(v.job).s;
  return withUiColors({ ...base, detail: clamp(Math.round(v.detail), 1, 5), dropBg: v.dropWhite }, clamp(Math.round(v.colors), 1, 12));
}

/** อ่านค่าที่จำไว้ต่อคน — ผิดรูป = null (ใช้ค่าเริ่ม) */
export function parseTraceValues(raw: unknown): TracePanelValues | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.job !== "string" || !TRACE_JOBS.some((j) => j.key === r.job)) return null;
  const d = valuesForJob(r.job);
  return {
    job: r.job,
    colors: typeof r.colors === "number" && Number.isFinite(r.colors) ? clamp(Math.round(r.colors), 1, 12) : d.colors,
    detail: typeof r.detail === "number" && Number.isFinite(r.detail) ? clamp(Math.round(r.detail), 1, 5) : d.detail,
    dropWhite: typeof r.dropWhite === "boolean" ? r.dropWhite : d.dropWhite,
  };
}

/** ค่าในแผงต่างจากค่าเริ่มของแบบงานไหม (โชว์ปุ่ม "คืนค่าแบบงาน") */
export const isCustomized = (v: TracePanelValues) => {
  const d = valuesForJob(v.job);
  return d.colors !== v.colors || d.detail !== v.detail || d.dropWhite !== v.dropWhite;
};

/** คำแนะนำสั้น 1 บรรทัดใต้ตัวเลข (เตือนก่อน ถ้ามี) */
export function traceHint(src: RawImage | null, r: TraceResult | null, s: TraceSettings): { tone: "ok" | "warn"; text: string } | null {
  if (!r) return null;
  const w = src ? qualityWarnings(src, r, s).find((x) => x.level === "warn") : undefined;
  if (w) return { tone: "warn", text: w.text };
  if (r.stats.nodes > 30000) return { tone: "warn", text: "จุดเยอะมาก ไฟล์จะหนัก — ลดความละเอียดหรือจำนวนสี" };
  if (r.stats.paths === 0) return { tone: "warn", text: "ไม่พบเส้น — ลองแบบงานอื่นหรือเพิ่มความละเอียด" };
  return { tone: "ok", text: r.stats.nodes > 8000 ? "ใช้ได้ · จุดค่อนข้างเยอะ" : "ใช้ได้ · จุดพอดี" };
}

/** ชั้นสีที่เป็นสีขาว/เกือบขาว (เหลือหลังแปลง — เสนอให้ลบ) */
export function whiteLayerIndexes(layers: Pick<TraceLayer, "color">[], min = 235): number[] {
  const out: number[] = [];
  layers.forEach((l, i) => {
    const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(l.color.trim());
    if (m && [m[1], m[2], m[3]].every((h) => parseInt(h, 16) >= min)) out.push(i);
  });
  return out;
}

/** ย่อรูปให้ด้านยาวไม่เกิน max (ขนาดที่จะอ่านจากรูปจริง) */
export function fitSide(w: number, h: number, max = 1600): { w: number; h: number } {
  const k = Math.min(1, max / Math.max(1, w, h));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

/** ตำแหน่งแผงลอยข้างจุดที่ผู้ใช้กด (ขวาก่อน ไม่พอ = ซ้าย · ไม่ล้นจอ) */
export function panelPosNear(at: { x: number; y: number }, panel: { w: number; h: number }, view: { w: number; h: number }, gap = 24): { x: number; y: number } {
  const right = at.x + gap, left = at.x - gap - panel.w;
  const x = right + panel.w <= view.w - 8 ? right : left >= 8 ? left : Math.max(8, view.w - panel.w - 8);
  const y = clamp(at.y - 60, 8, Math.max(8, view.h - panel.h - 8));
  return { x, y };
}

function clamp(n: number, lo: number, hi: number) { return Math.max(lo, Math.min(hi, n)); }
