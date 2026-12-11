/**
 * แถบเมนูลัด (ของกลาง) — กติกา pure · UI = components/shortcut-bar · เทสต์ lib/__tests__/shortcut-bar.test.ts
 *   เจ้าของเลือกจาก widget 2026-12-10 (แดชบอร์ดผลิต · แบบ A)
 *
 *   ลำดับที่ใช้: ของฉัน (user_ui_prefs `shortcut_bar:<scope>`) → ชุดกลางที่แอดมินตั้ง (ui_config `admin_shortcut_bar_<scope>`) → ค่าในโค้ด
 *   แต่ละปุ่ม = เมนูจริง (href) + แต่งชื่อ/ไอคอน/สีเองได้ (icon รูปแบบ IconField "i:key#hex")
 *   เห็นเฉพาะเมนูที่คนนั้นมีสิทธิ์ (permission_key ของเมนู + ใครเห็นเมนู + กฎ lib/menu-permissions)
 */
import { findMenuPermRule } from "@/lib/menu-permissions";

export * from "@/lib/shortcut-set";
import type { ShortcutItem } from "@/lib/shortcut-set";

export type ShortcutMenu = {
  href: string; label: string; icon: string | null; icon_url?: string | null;
  permission_key: string | null; audience?: unknown; app_keys?: string[] | null; is_active?: boolean;
};

/** คนนี้เปิดเมนูนี้ได้ไหม — permission_key ของเมนู + กฎสิทธิ์ตามเมนู (มีสิทธิ์ข้อใดข้อหนึ่ง) */
export function canOpenShortcut(href: string, menu: Pick<ShortcutMenu, "permission_key"> | null, can: (perm: string) => boolean): boolean {
  if (menu?.permission_key && !can(menu.permission_key)) return false;
  const rule = findMenuPermRule(href);
  if (rule?.keys?.length && !rule.keys.some((k) => can(k))) return false;
  return true;
}

export type ResolvedShortcut = ShortcutItem & { name: string; name_en: string; iconValue: string | null; iconUrl: string | null; inMenu: boolean;
  /** ผู้ใช้/แอดมินตั้งไอคอนเองในชุดที่บันทึก (ต่างจากค่าเริ่มต้นในโค้ด) — ไอคอนของเมนู/ค่าเริ่มต้น ไม่นับ */
  customIcon: boolean };

/** ผูกปุ่มกับเมนูจริง → ชื่อ/ไอคอนที่โชว์ · ตัดปุ่มที่ไม่มีสิทธิ์ออก · fallback = ชื่อ/ไอคอนในค่าเริ่มต้น (หน้าที่ไม่อยู่ในเมนูก็ยังกดได้) */
export function resolveShortcuts(items: ShortcutItem[], menus: ShortcutMenu[], fallback: ShortcutItem[], can: (perm: string) => boolean): ResolvedShortcut[] {
  const byHref = new Map(menus.map((m) => [m.href, m]));
  const fb = new Map(fallback.map((f) => [f.href, f]));
  const out: ResolvedShortcut[] = [];
  for (const it of items) {
    const m = byHref.get(it.href) ?? null;
    if (!canOpenShortcut(it.href, m, can)) continue;
    const f = fb.get(it.href);
    const name = it.label || m?.label || f?.label || it.href;
    out.push({
      ...it, name, name_en: it.label_en || (it.label ? it.label : f?.label_en) || name,
      iconValue: it.icon || m?.icon || f?.icon || null, iconUrl: it.icon ? null : m?.icon_url ?? null, inMenu: !!m,
      customIcon: !!it.icon && it.icon !== (f?.icon ?? null),
    });
  }
  return out;
}

/** ไอคอนฉากขยับตามความหมาย (a:sc-*) ของปุ่มนี้ — มีฉากของ href + ผู้ใช้ไม่ได้ตั้งไอคอนเอง · รูปไอคอนของเมนู (icon_url) ไม่ทับ · สีตามไอคอนเดิม */
export function shortcutSceneIcon(item: ResolvedShortcut, scenes: Record<string, string>): string | null {
  if (item.customIcon) return null;
  const sc = scenes[item.href.split(/[?#]/)[0].replace(/\/+$/, "")];
  if (!sc) return null;
  const hex = (item.iconValue ?? "").match(/#[0-9a-f]{6}$/i)?.[0] ?? "";
  return `a:${sc}${hex.toLowerCase()}`;
}

/** ย้ายปุ่ม (ลากสลับ) */
export function moveShortcut(items: ShortcutItem[], from: number, to: number): ShortcutItem[] {
  if (from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) return items;
  const next = items.slice();
  const [x] = next.splice(from, 1);
  next.splice(to, 0, x);
  return next;
}
