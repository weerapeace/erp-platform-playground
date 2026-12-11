/**
 * ชุดเมนูลัดของแต่ละแดชบอร์ด (ของกลาง ShortcutBar) — ค่าเริ่มต้นในโค้ด + หน้าแดชบอร์ดของชุด
 *   ใช้ที่: แดชบอร์ด (ShortcutBar defaults) · ปุ่ม "← กลับแดชบอร์ด" ในแถบหัวกลาง (components/shortcut-bar/back-link)
 *   ชุดที่ใช้จริงต่อคน: ของฉัน > ชุดกลางแอดมิน > ค่าในนี้ (lib/shortcut-bar pickShortcutSet)
 *   แดชบอร์ดใหม่ที่มีเมนูลัด → เพิ่มที่นี่ที่เดียว ปุ่มกลับจะขึ้นเองในทุกหน้าที่อยู่ในชุด
 */
import type { ShortcutItem } from "@/lib/shortcut-set";

export type ShortcutScope = { scope: string; home: string; label: string; label_en: string; defaults: ShortcutItem[] };

/** แดชบอร์ดผลิต — ลำดับตามที่เจ้าของลากไว้ 2026-12-10 */
export const PRODUCTION_SHORTCUTS: ShortcutItem[] = [
  { href: "/master/work-board", label: "บอร์ดจ่ายงาน", label_en: "Work board", icon: "i:layout-kanban#2563eb" },
  { href: "/master/manufacturing-orders", label: "ใบสั่งผลิต", label_en: "Production orders", icon: "i:building-factory-2#7c3aed" },
  { href: "/master/bom-headers", label: "สูตรผลิต BOM", label_en: "BOM", icon: "i:hierarchy-2#0d9488" },
  { href: "/master/material-readiness", label: "เบิกวัตถุดิบ", label_en: "Materials", icon: "i:package#d97706" },
  { href: "/master/design-sheets", label: "ใบงานออกแบบ", label_en: "Design sheets", icon: "i:palette#db2777" },
  { href: "/master/piecework-dispatch", label: "เหมารายชิ้น", label_en: "Piecework", icon: "i:needle-thread#65a30d" },
  { href: "/master/work-submissions", label: "ส่งงานคืน", label_en: "Returned work", icon: "i:package-import#0284c7" },
  { href: "/master/fabric-plan", label: "ตัดผ้า", label_en: "Fabric cutting", icon: "i:scissors#dc2626" },
  { href: "/sales/orders", label: "ใบสั่งขาย", label_en: "Sales orders", icon: "i:receipt#0891b2" },
];

/** ไอคอนฉากขยับตามความหมาย (lib/icon-scenes) ผูกกับ href เมนู — ใช้เมื่อผู้ใช้ไม่ได้ตั้งไอคอนเอง (ตั้งเอง = ไอคอนเขา + ท่าเด้ง) */
export const SHORTCUT_SCENES: Record<string, string> = {
  "/master/work-board": "sc-board", "/master/manufacturing-orders": "sc-factory", "/master/bom-headers": "sc-tree",
  "/master/material-readiness": "sc-box", "/master/design-sheets": "sc-palette", "/master/piecework-dispatch": "sc-needle",
  "/master/work-submissions": "sc-return", "/master/fabric-plan": "sc-scissors", "/sales/orders": "sc-receipt",
};

export const SHORTCUT_SCOPES: ShortcutScope[] = [
  { scope: "production", home: "/master/production-home", label: "แดชบอร์ดผลิต", label_en: "Production dashboard", defaults: PRODUCTION_SHORTCUTS },
];

const base = (h: string) => h.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
/** หน้านี้อยู่ในชุดไหน (เทียบ path ตรงตัว · หน้าลูก /x/123 ของปุ่ม /x ก็นับ) — คืนชุดแรกที่ตรง ไม่ใช่หน้าแดชบอร์ดเอง */
export function scopeForPath(pathname: string, setOf: (s: ShortcutScope) => ShortcutItem[]): ShortcutScope | null {
  const p = base(pathname);
  for (const s of SHORTCUT_SCOPES) {
    if (p === base(s.home)) continue;
    if (setOf(s).some((it) => { const h = base(it.href); return h !== "/" && (p === h || p.startsWith(`${h}/`)); })) return s;
  }
  return null;
}

/** ที่จำชุดกลางล่าสุดไว้ในเครื่อง (ShortcutBar เขียน · ปุ่มกลับอ่าน — ไม่ต้องยิงเซิร์ฟเวอร์ทุกหน้า) */
export const shortcutTeamCacheKey = (scope: string) => `shortcut_team_cache:${scope}`;
