/**
 * สถานะไฟล์ Vector ในกล่อง "ไฟล์ Vector" ของใบสั่งขาย (pure — เทสต์ได้ · ไม่มี React)
 *   ถ้าตั้งสถานะงานต่อไฟล์แล้ว (job_status · lib/vector-editor/job-status): ส่งผลิต = "พร้อมผลิต" · อื่น ๆ = "กำลังแก้"
 *   ยังไม่ตั้ง → คิดจากเวอร์ชันที่มีจริงในฐานข้อมูล (erp_vector_file_versions.kind):
 *     มีไฟล์ส่งออก (export)      → "พร้อมผลิต"
 *     มีเวอร์ชันแก้ (version)     → "กำลังแก้"
 *     มีแต่ต้นฉบับ (original)     → "ต้นฉบับลูกค้า · ล็อก"
 *   ใช้ที่: components/vector-editor/so-panel.tsx
 */
import type { Tone } from "@/lib/tone";
import type { VectorFileRow } from "./shared";
import { readVectorJobStatus } from "./job-status";

type StatusInput = Pick<VectorFileRow, "kind_counts" | "version_count"> & { job_status?: string | null };

export type SoVectorStatus = "ready" | "editing" | "original";

export const SO_VECTOR_STATUS: Record<SoVectorStatus, { label: string; short: string; tone: Tone }> = {
  ready: { label: "พร้อมผลิต", short: "พร้อมผลิต", tone: "success" },
  editing: { label: "กำลังแก้", short: "กำลังแก้", tone: "info" },
  original: { label: "ต้นฉบับลูกค้า · ล็อก", short: "ต้นฉบับลูกค้า", tone: "neutral" },
};

export function soVectorStatus(r: StatusInput): SoVectorStatus {
  const js = readVectorJobStatus(r);
  if (js) return js === "production" ? "ready" : "editing";
  const k = r.kind_counts;
  if (k) {
    if (k.export > 0) return "ready";
    if (k.version > 0) return "editing";
    return "original";
  }
  // ไม่มีตัวนับแยกชนิด (API เก่า) → เดาจากจำนวนเวอร์ชัน: มากกว่า 1 = มีการแก้
  return (r.version_count ?? 0) > 1 ? "editing" : "original";
}

export type SoVectorFilter = "all" | SoVectorStatus;

export function filterSoVectorFiles<T extends StatusInput>(rows: T[], f: SoVectorFilter): T[] {
  return f === "all" ? rows : rows.filter((r) => soVectorStatus(r) === f);
}

export function countSoVectorStatus(rows: StatusInput[]): Record<SoVectorFilter, number> {
  const c: Record<SoVectorFilter, number> = { all: rows.length, ready: 0, editing: 0, original: 0 };
  for (const r of rows) c[soVectorStatus(r)]++;
  return c;
}

/** ความพร้อมไฟล์ส่งผลิต: กี่ไฟล์พร้อม จากทั้งหมด (ไม่มีไฟล์ = 0%) */
export function soVectorReadiness(rows: StatusInput[]): { ready: number; total: number; pct: number } {
  const c = countSoVectorStatus(rows);
  return { ready: c.ready, total: c.all, pct: c.all ? Math.round((c.ready / c.all) * 100) : 0 };
}

/** "วันนี้ 10:12" · "เมื่อวาน 16:40" · "3 ธ.ค. 09:05" — เวลาไทย */
export function soVectorWhen(iso: string, now = new Date()): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "";
  const tz = "Asia/Bangkok";
  const day = (x: Date) => x.toLocaleDateString("en-CA", { timeZone: tz });
  const time = d.toLocaleTimeString("th-TH", { timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false });
  if (day(d) === day(now)) return `วันนี้ ${time}`;
  if (day(d) === day(new Date(now.getTime() - 86_400_000))) return `เมื่อวาน ${time}`;
  return `${d.toLocaleDateString("th-TH", { timeZone: tz, day: "numeric", month: "short" })} ${time}`;
}

