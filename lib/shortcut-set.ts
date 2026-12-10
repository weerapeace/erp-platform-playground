/**
 * แถบเมนูลัด — ส่วนเบา (ไม่มี import) : ชนิดข้อมูล · ตรวจค่า · เลือกชุดที่ใช้ · ชื่อ key
 *   แยกจาก lib/shortcut-bar ให้ปุ่มกลับแดชบอร์ดในเชลล์ (ทุกหน้า) ไม่ลากกฎสิทธิ์เมนูไปด้วย · lib/shortcut-bar re-export ทั้งหมด
 */
export type ShortcutItem = {
  href: string;
  /** ชื่อที่ตั้งเอง (ว่าง = ใช้ชื่อเมนู) */
  label?: string | null;
  label_en?: string | null;
  /** ไอคอน+สีที่ตั้งเอง (ว่าง = ใช้ไอคอนเมนู) */
  icon?: string | null;
};
export type ShortcutSet = { items: ShortcutItem[] };

export const shortcutPrefKey = (scope: string) => `shortcut_bar:${scope}`;
export const shortcutTeamKey = (scope: string) => `admin_shortcut_bar_${scope}`;
export const SHORTCUT_MAX = 24;

const str = (v: unknown, max = 200): string | null => {
  if (typeof v !== "string") return null;
  const s = v.trim();
  return s ? s.slice(0, max) : null;
};

/** ตรวจ/ทำความสะอาดค่าที่อ่านมา (ผิดรูป = null) — href ต้องเป็นหน้าในระบบ (ขึ้นต้น /) · ไม่ซ้ำ */
export function parseShortcutSet(raw: unknown): ShortcutSet | null {
  if (!raw || typeof raw !== "object") return null;
  const items = (raw as { items?: unknown }).items;
  if (!Array.isArray(items)) return null;
  const seen = new Set<string>();
  const out: ShortcutItem[] = [];
  for (const it of items) {
    if (!it || typeof it !== "object") continue;
    const o = it as Record<string, unknown>;
    const href = str(o.href, 300);
    if (!href || !href.startsWith("/") || href.startsWith("//") || seen.has(href)) continue;
    seen.add(href);
    out.push({ href, label: str(o.label, 60), label_en: str(o.label_en, 60), icon: str(o.icon, 80) });
    if (out.length >= SHORTCUT_MAX) break;
  }
  return { items: out };
}

/** ชุดที่ใช้จริง + มาจากไหน */
export function pickShortcutSet(mine: ShortcutSet | null, team: ShortcutSet | null, defaults: ShortcutItem[]): { items: ShortcutItem[]; source: "mine" | "team" | "default" } {
  if (mine) return { items: mine.items, source: "mine" };
  if (team && team.items.length) return { items: team.items, source: "team" };
  return { items: defaults, source: "default" };
}
