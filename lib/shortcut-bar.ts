/**
 * แถบเมนูลัด (ของกลาง) — กติกา pure · UI = components/shortcut-bar · เทสต์ lib/__tests__/shortcut-bar.test.ts
 *   เจ้าของเลือกจาก widget 2026-12-10 (แดชบอร์ดผลิต · แบบ A)
 *
 *   ลำดับที่ใช้: ของฉัน (user_ui_prefs `shortcut_bar:<scope>`) → ชุดกลางที่แอดมินตั้ง (ui_config `admin_shortcut_bar_<scope>`) → ค่าในโค้ด
 *   แต่ละปุ่ม = เมนูจริง (href) + แต่งชื่อ/ไอคอน/สีเองได้ (icon รูปแบบ IconField "i:key#hex")
 *   เห็นเฉพาะเมนูที่คนนั้นมีสิทธิ์ (permission_key ของเมนู + ใครเห็นเมนู + กฎ lib/menu-permissions)
 */
import { findMenuPermRule } from "@/lib/menu-permissions";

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

export type ResolvedShortcut = ShortcutItem & { name: string; name_en: string; iconValue: string | null; iconUrl: string | null; inMenu: boolean };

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
    });
  }
  return out;
}

/** ย้ายปุ่ม (ลากสลับ) */
export function moveShortcut(items: ShortcutItem[], from: number, to: number): ShortcutItem[] {
  if (from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) return items;
  const next = items.slice();
  const [x] = next.splice(from, 1);
  next.splice(to, 0, x);
  return next;
}
