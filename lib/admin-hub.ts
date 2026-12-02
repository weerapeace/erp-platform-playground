/**
 * 🛠 หน้าแรกแอดมิน (/admin) — จัดกลุ่ม + ค้นหาเมนูของแอป "ตั้งค่า" (เจ้าของเลือกแบบ A 2026-12-02)
 * (ไฟล์ pure ห้ามใส่ "use client" — เทสต์ import ได้)
 *
 * ไม่มีทะเบียนหน้าแอดมินแยก — อ่านจากเมนูของแอป ADMIN_APP_KEY ตัวเดียวกับเมนูข้าง
 *   กลุ่ม  = หมวดของเมนูในแอปนี้ (app_overrides[settings].section → section กลาง)
 *   ลำดับกลุ่ม = erp_menu_sections (app_key = settings) · ลำดับในกลุ่ม = ลำดับเมนูในแอป
 * เพิ่ม/ย้ายกลุ่ม/ซ่อน/เปลี่ยนชื่อ = ทำที่หน้าจัดการเมนู (/admin/menu) แล้วหน้านี้เปลี่ยนตาม
 * กรองสิทธิ์ใช้ visibleAppMenus (lib/app-orbit) ก่อนส่งเข้ามา — ไฟล์นี้แค่จัดกลุ่ม/ค้นหา
 */

export const ADMIN_APP_KEY = "settings";
export const ADMIN_HUB_HREF = "/admin";
/** หมวดที่พับเก็บไว้ท้ายสุด (ขึ้นต้นด้วยคำนี้) */
export const LEGACY_SECTION_PREFIX = "ของเก่า";

export type HubMenu = {
  id?: string; href: string; label: string; icon: string | null; icon_url?: string | null;
  section?: string | null; sort_order: number; search_keywords?: string[];
};
export type HubSectionMeta = { name: string; sort_order: number; icon?: string | null };
export type HubGroup = { name: string; icon: string | null; legacy: boolean; items: HubMenu[] };

export const isLegacySection = (name: string) => name.trim().startsWith(LEGACY_SECTION_PREFIX);

/** จัดกลุ่มตามหมวด — เรียงตามทะเบียนหมวด (ไม่มีในทะเบียน = ต่อท้าย) · กลุ่มของเก่าอยู่ท้ายสุดเสมอ · ตัดหน้าแรกแอดมินเองออก */
export function groupAdminMenus(menus: HubMenu[], sections: HubSectionMeta[]): HubGroup[] {
  const meta = new Map(sections.map((s) => [s.name, s]));
  const byName = new Map<string, HubMenu[]>();
  for (const m of menus) {
    if (m.href === ADMIN_HUB_HREF) continue;
    const name = (m.section ?? "").trim() || "อื่น ๆ";
    if (!byName.has(name)) byName.set(name, []);
    byName.get(name)!.push(m);
  }
  const groups: HubGroup[] = [...byName.entries()].map(([name, items]) => ({
    name, icon: meta.get(name)?.icon ?? null, legacy: isLegacySection(name),
    items: [...items].sort((a, b) => a.sort_order - b.sort_order),
  }));
  const order = (g: HubGroup) => (g.legacy ? 1e9 : 0) + (meta.get(g.name)?.sort_order ?? 1e6);
  return groups.sort((a, b) => order(a) - order(b));
}

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/** ค้นหา: ชื่อเมนู · ลิงก์ · คำค้นเพิ่ม · ชื่อกลุ่ม (ทุกคำต้องเจอ) — คำค้นว่าง = คืนเดิม */
export function searchAdminGroups(groups: HubGroup[], q: string): HubGroup[] {
  const words = norm(q).split(" ").filter(Boolean);
  if (!words.length) return groups;
  return groups
    .map((g) => ({
      ...g,
      items: g.items.filter((m) => {
        const hay = norm([m.label, m.href, g.name, ...(m.search_keywords ?? [])].join(" "));
        return words.every((w) => hay.includes(w));
      }),
    }))
    .filter((g) => g.items.length > 0);
}
