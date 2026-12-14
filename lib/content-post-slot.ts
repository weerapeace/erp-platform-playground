// ============================================================
// ⏰ เวลาโพสต์ที่ "ว่าง" ของวัน — ของกลาง (เจ้าของเลือก 2026-12-14 · แบบ A + ข้อเสนอ 1-5)
//  กฎ: ไล่เวลาแนะนำของวันนั้นตามลำดับ → เวลาไหนมีโพสต์อื่นแล้ว (นับทุกแบรนด์) ข้ามไปเวลาถัดไป
//      เต็มทุกช่อง = ใช้เวลาสุดท้าย + เตือนชน · ไม่มีเวลาแนะนำ = ใช้ค่าสำรอง (เวลาเดิม/10:00) · ผู้ใช้แก้เวลาเองได้เสมอ
//  ใช้ทุกที่ที่ตั้งเวลา: ป๊อปสร้างโพสต์ · ลิ้นชักโพสต์ · ลากลงปฏิทิน · แผน→โพสต์จริง · รับเวลาที่ AI แนะนำ · การ์ด Story
//  pure (เว็บ + เซิร์ฟเวอร์ + เทสต์) — ตัวโหลดโพสต์ของวัน = GET /api/creative-content/day-slots (suggestPostSlot ใน app/tasks/data.ts)
//  เวลาใน scheduled_at = เวลาไทยตามนาฬิกา (เก็บ "YYYY-MM-DDTHH:MM" ตรง ๆ) → ตัดสตริงได้เลย ไม่ต้องแปลงโซน
// ============================================================

export type SlotRecTime = { time: string; note?: string };
/** โพสต์ที่จองเวลานี้ของวันไว้แล้ว */
export type SlotTaken = { id: string; time: string; content_no?: string | null; title?: string | null; brand_label?: string | null };
export type SlotState = { time: string; note?: string; takenBy: SlotTaken[] };
export type SlotPick = {
  /** เวลาที่แนะนำ (HH:MM) · null = ไม่มีเวลาแนะนำและไม่มีค่าสำรอง */
  time: string | null;
  /** true = เวลาแนะนำเต็มทุกช่อง → ใช้เวลาสุดท้ายแต่ชนกับโพสต์อื่น */
  clash: boolean;
  clashWith: SlotTaken[];
  /** สถานะทุกเวลาแนะนำของวัน (ปุ่ม "ว่าง / มีโพสต์แล้ว") */
  states: SlotState[];
};
/** ชนิดช่องเวลา: โพสต์ปกติ กับ Story นับแยกกัน (Story ไม่แย่งเวลาโพสต์ฟีด) */
export type SlotKind = "post" | "story";

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
export const isHHMM = (v: unknown): v is string => typeof v === "string" && HHMM.test(v);

/** คีย์วันในสัปดาห์ของเวลาแนะนำ ('0'=อาทิตย์ .. '6'=เสาร์) จาก YYYY-MM-DD (ไม่ขึ้นกับโซนเวลาเครื่อง) */
export function dowKey(day: string): string {
  const [y, m, d] = day.slice(0, 10).split("-").map(Number);
  return String(new Date(Date.UTC(y, (m || 1) - 1, d || 1)).getUTCDay());
}

/** เวลาแนะนำของวันนั้น เรียงตามเวลา ตัดตัวซ้ำ/ไม่ถูกรูปแบบ */
export function recTimesForDay(rec: Record<string, SlotRecTime[]> | null | undefined, day: string): SlotRecTime[] {
  const list = (rec ?? {})[dowKey(day)] ?? [];
  const seen = new Set<string>();
  return list.filter((it) => isHHMM(it?.time) && !seen.has(it.time) && (seen.add(it.time), true)).sort((a, b) => a.time.localeCompare(b.time));
}

/** สถานะแต่ละเวลาแนะนำ: ใครจองไว้แล้วบ้าง */
export function slotStates(recs: SlotRecTime[], taken: SlotTaken[]): SlotState[] {
  return recs.map((r) => ({ time: r.time, ...(r.note ? { note: r.note } : {}), takenBy: taken.filter((x) => x.time === r.time) }));
}

/** เลือกเวลาว่างแรก · เต็มหมด = เวลาสุดท้าย + clash · ไม่มีเวลาแนะนำ = fallback (ถ้ามี) */
export function pickPostSlot(recs: SlotRecTime[], taken: SlotTaken[], fallback?: string | null): SlotPick {
  const states = slotStates(recs, taken);
  const free = states.find((s) => s.takenBy.length === 0);
  if (free) return { time: free.time, clash: false, clashWith: [], states };
  const last = states[states.length - 1];
  if (last) return { time: last.time, clash: true, clashWith: last.takenBy, states };
  const fb = isHHMM(fallback) ? fallback : null;
  const hit = fb ? taken.filter((x) => x.time === fb) : [];
  return { time: fb, clash: hit.length > 0, clashWith: hit, states };
}

/** โพสต์อื่นที่ตั้งเวลาเดียวกับ time (ใช้เตือนเมื่อผู้ใช้พิมพ์เวลาเอง) */
export const clashesAt = (taken: SlotTaken[], time: string | null | undefined) => (isHHMM(time) ? taken.filter((x) => x.time === time) : []);

// ---- แปลงแถวโพสต์ → เวลาที่ถูกจอง (เซิร์ฟเวอร์ใช้ใน /api/creative-content/day-slots · เทสต์ได้) ----
export type SlotRow = {
  id: string; content_no?: string | null; title?: string | null; brand_label?: string | null;
  scheduled_at?: string | null; status?: string | null; platform_formats?: Record<string, string> | null;
  story_settings?: { platforms?: unknown; at?: unknown } | null;
};
/** โพสต์ทั้งก้อนเป็น Story (platform_formats มี "story") */
export const isStoryRow = (r: SlotRow) => Object.values(r.platform_formats ?? {}).includes("story");
/** ชิป Story ที่ติ๊กไว้ในโพสต์ปกติ (story_settings.platforms + at) */
export function storyChipOf(r: { story_settings?: { platforms?: unknown; at?: unknown } | null }): { platforms: string[]; at: string | null } {
  const s = r.story_settings ?? {};
  const platforms = Array.isArray(s.platforms) ? (s.platforms as unknown[]).filter((p): p is string => p === "facebook" || p === "instagram") : [];
  const at = typeof s.at === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s.at) ? s.at.slice(0, 16) : null;
  return { platforms, at };
}

/** เวลาที่ถูกจองของวัน (kind=post = โพสต์ฟีด · kind=story = โพสต์ Story + ชิป Story) · ข้ามโพสต์ที่ยกเลิกและตัวเอง */
export function takenFromRows(rows: SlotRow[], day: string, kind: SlotKind, excludeId?: string | null): SlotTaken[] {
  const out: SlotTaken[] = [];
  for (const r of rows) {
    if (r.status === "cancelled") continue;
    const base = { id: r.id, content_no: r.content_no ?? null, title: r.title ?? null, brand_label: r.brand_label ?? null };
    const story = isStoryRow(r);
    if (r.id !== excludeId && r.scheduled_at && r.scheduled_at.slice(0, 10) === day && (kind === "story") === story) {
      const tm = r.scheduled_at.slice(11, 16);
      if (isHHMM(tm)) out.push({ ...base, time: tm });
    }
    if (kind === "story" && r.id !== excludeId) {
      const chip = storyChipOf(r);
      if (chip.platforms.length && chip.at && chip.at.slice(0, 10) === day) out.push({ ...base, time: chip.at.slice(11, 16) });
    }
  }
  return out.sort((a, b) => a.time.localeCompare(b.time));
}

/** แผนที่ติ๊ก Story (ประเภทการลง "story:facebook" / "story:instagram" หรือ platform_formats = story) → ชิป Story ตอนแผนกลายเป็นโพสต์จริง
 *  ใช้: story_settings = { ...เดิม, platforms: storyPlatformsFromPlan(plan), at: `${day}T${(await suggestPostSlot(day, rec, { kind: "story" })).time}` } */
export function storyPlatformsFromPlan(p: { placements?: string[] | null; platform_formats?: Record<string, string> | null }): ("facebook" | "instagram")[] {
  const out = new Set<"facebook" | "instagram">();
  for (const id of p.placements ?? []) { if (id === "story:facebook") out.add("facebook"); if (id === "story:instagram") out.add("instagram"); }
  for (const [pf, f] of Object.entries(p.platform_formats ?? {})) if (f === "story" && (pf === "facebook" || pf === "instagram")) out.add(pf);
  return (["facebook", "instagram"] as const).filter((x) => out.has(x));
}
