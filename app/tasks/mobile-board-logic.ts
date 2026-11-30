// ตรรกะของบอร์ดงานแบบแอปมือถือ (pure · ทดสอบได้) — จัดกลุ่มตามกำหนดส่ง · ค้นหา · ปลายทางของการปัดการ์ด
// ใช้ที่: app/tasks/mobile-task-board.tsx · เทสต์ app/tasks/mobile-board-logic.test.ts

export type DueGroupKey = "overdue" | "today" | "tomorrow" | "week" | "later" | "none";
export const DUE_GROUPS: { key: DueGroupKey; th: string; en: string; tone: string }[] = [
  { key: "overdue", th: "เลยกำหนด", en: "Overdue", tone: "text-rose-600" },
  { key: "today", th: "วันนี้", en: "Today", tone: "text-amber-600" },
  { key: "tomorrow", th: "พรุ่งนี้", en: "Tomorrow", tone: "text-slate-600" },
  { key: "week", th: "ภายใน 7 วัน", en: "Next 7 days", tone: "text-slate-600" },
  { key: "later", th: "หลังจากนั้น", en: "Later", tone: "text-slate-500" },
  { key: "none", th: "ไม่มีกำหนดส่ง", en: "No due date", tone: "text-slate-400" },
];

/** วัน (YYYY-MM-DD) บวก n วัน — คิดแบบปฏิทิน ไม่ขึ้นกับเขตเวลา */
export function addDays(ymd: string, n: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const x = new Date(Date.UTC(y, m - 1, d + n));
  return x.toISOString().slice(0, 10);
}

export function dueGroupOf(due: string | null | undefined, today: string): DueGroupKey {
  const d = (due ?? "").slice(0, 10);
  if (!d) return "none";
  if (d < today) return "overdue";
  if (d === today) return "today";
  if (d === addDays(today, 1)) return "tomorrow";
  if (d <= addDays(today, 7)) return "week";
  return "later";
}

type Searchable = { title?: unknown; task_no?: unknown; parent_sku_code?: unknown; sku_code?: unknown; brand_label?: unknown; parent_sku_name?: unknown };
/** ค้นหาแบบง่าย: ชื่องาน · เลขงาน · รหัส Parent/SKU · แบรนด์ (ไม่สนตัวพิมพ์ · หลายคำ = ต้องเจอทุกคำ) */
export function matchesSearch(t: Searchable, q: string): boolean {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = [t.title, t.task_no, t.parent_sku_code, t.sku_code, t.brand_label, t.parent_sku_name].map((v) => String(v ?? "").toLowerCase()).join(" ");
  return words.every((w) => hay.includes(w));
}

/** จัดกลุ่มตามกำหนดส่ง (ในกลุ่มเรียงวันส่งก่อน แล้วอัปเดตล่าสุด) — คืนเฉพาะกลุ่มที่มีงาน */
export function groupByDue<T extends { due_date?: string | null; updated_at?: unknown }>(list: T[], today: string): { key: DueGroupKey; items: T[] }[] {
  const map = new Map<DueGroupKey, T[]>();
  for (const t of list) { const k = dueGroupOf(t.due_date ?? null, today); (map.get(k) ?? map.set(k, []).get(k)!).push(t); }
  return DUE_GROUPS.filter((g) => map.has(g.key)).map((g) => ({
    key: g.key,
    items: map.get(g.key)!.sort((a, b) => String(a.due_date ?? "9999").localeCompare(String(b.due_date ?? "9999")) || String(b.updated_at ?? "").localeCompare(String(a.updated_at ?? ""))),
  }));
}

type Tr = { from_key: string; to_key: string; kind: string; sort_order: number; label?: string };
/** ปุ่มหลักตอนปัดการ์ด = ทางไปข้างหน้าอันแรก (ไม่ใช่ ตีกลับ/ส่งกลับแก้/ยกเลิก) */
export function primaryNext(status: string, transitions: Tr[]): Tr | null {
  const forward = transitions
    .filter((t) => t.from_key === status && (!t.kind || t.kind === "normal" || t.kind === "approve") && t.to_key !== "cancelled")
    .sort((a, b) => a.sort_order - b.sort_order);
  return forward[0] ?? null;
}
