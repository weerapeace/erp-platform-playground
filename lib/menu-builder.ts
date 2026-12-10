/**
 * 🧩 จัดเมนูแบบลากวาง (หน้า /admin/menu แบบใหม่ — เจ้าของเลือกแบบ B 2026-11-29)
 * (ไฟล์ pure ห้ามใส่ "use client" — เทสต์ import ได้)
 *
 * ทำงานบน "ร่าง" ทั้งก้อน (แอป + เมนู + ลำดับหมวด) → ลาก/แก้กี่ครั้งก็ได้ ยังไม่เปลี่ยนของจริง
 * กดบันทึก → planSave(ของเดิม, ร่าง) = รายการคำสั่งที่ต้องยิง (เฉพาะที่เปลี่ยน) ผ่าน API เดิมที่มีประวัติอยู่แล้ว:
 *   PATCH /api/menu/apps (ลำดับ/ชื่อ/ไอคอนแอป) · PATCH /api/menu (ช่องเมนู + app_override ต่อแอป) · PATCH /api/menu/sections (ลำดับหมวด)
 * ย้อนการบันทึก = planSave(หลังบันทึก, ก่อนบันทึก) — ทางเดียวกัน ไม่มีทางลัด
 *
 * ไม่มีตารางใหม่ — ใช้ของเดิมทั้งหมด:
 *   ลำดับแอป      = erp_app_groups.sort_order
 *   เมนูอยู่แอปไหน = erp_menu_items.app_keys[] (1 เมนูอยู่หลายแอปได้)
 *   ลำดับ/หมวด/ซ่อน ในแต่ละแอป = app_overrides[app].{sort, section, place} (แยกต่อแอป ไม่ชนกัน — lib/app-menu-layout)
 *   เมนูซ้อน      = parent_id (2 ชั้น: แม่ → ลูก) · ลำดับหมวด = erp_menu_sections (ต่อแอป)
 *   ทิ้ง          = is_active false (ถังขยะ · ลบถาวรได้ที่ จัดการแอป → ถังขยะ เท่านั้น — canHardDelete)
 */
import { appOverride, effectiveSort, menuPlace, type AppMenuOverrideSet, type AppMenuPlace, type AppOverrides } from "@/lib/app-menu-layout";
import { cleanAudience } from "@/lib/menu-audience";
import { tr } from "@/lib/lang";

export type MBApp = {
  id: string; key: string; label: string; icon: string | null; icon_url?: string | null;
  sort_order: number; is_active?: boolean | null; kind?: string | null; deleted_at?: string | null;
  default_href?: string | null; menu_more_label?: string | null; theme_color?: string | null;
  label_en?: string | null; permission_key?: string | null; status?: string | null;
};
export type MBMenu = {
  id: string; label: string; label_en?: string | null; href: string; icon: string | null; icon_url?: string | null;
  section: string; section_order?: number | null; sort_order: number;
  app_keys: string[]; parent_id: string | null; audience: unknown;
  is_active: boolean; show_in_sidebar: boolean; permission_key: string | null;
  app_overrides: AppOverrides;
};
/** dbSecs = หมวดที่มีในทะเบียนหมวดอยู่แล้ว (หมวดว่างจากฐานข้อมูลไม่โชว์ · หมวดว่างที่เพิ่งสร้างในร่างโชว์เป็นที่วาง) */
export type MBState = { apps: MBApp[]; menus: Record<string, MBMenu>; secOrder: Record<string, string[]>; dbSecs?: Record<string, string[]>;
  /** แอปในถังขยะ (deleted_at · กู้คืนได้) — แยกจาก apps เพื่อให้ต้นไม้/ลากวางเดิมไม่ต้องกรอง */
  trashApps?: MBApp[] };
/** แอปที่สร้างในร่าง (ยังไม่มีในฐานข้อมูล) ใช้ id ขึ้นต้นด้วยนี้ */
export const NEW_APP = "new:";

export const DEFAULT_SECTION = "ทั่วไป";
/** ที่เก็บพิเศษในต้นไม้ (ไม่ใช่แอป) */
export const LOOSE = "__loose__";

const uniq = (a: string[]) => [...new Set(a.filter(Boolean))];
const clone = (s: MBState): MBState => ({
  apps: s.apps.map((a) => ({ ...a })),
  trashApps: (s.trashApps ?? []).map((a) => ({ ...a })),
  menus: Object.fromEntries(Object.entries(s.menus).map(([k, m]) => [k, { ...m, app_keys: [...m.app_keys], app_overrides: JSON.parse(JSON.stringify(m.app_overrides ?? {})) }])),
  secOrder: Object.fromEntries(Object.entries(s.secOrder).map(([k, v]) => [k, [...v]])),
  dbSecs: s.dbSecs,
});

// ── สร้างร่างจากข้อมูล API ──
type RawMenu = Partial<MBMenu> & { id: string; label: string; href: string };
type RawSection = { app_key: string; name: string; sort_order: number };
export function buildState(apps: MBApp[], menus: RawMenu[], sections: RawSection[]): MBState {
  const ms: Record<string, MBMenu> = {};
  for (const m of menus) {
    const ov = m.app_overrides && typeof m.app_overrides === "object" && !Array.isArray(m.app_overrides) ? m.app_overrides : {};
    ms[m.id] = {
      id: m.id, label: m.label, label_en: m.label_en ?? null, href: m.href, icon: m.icon ?? null, icon_url: m.icon_url ?? null,
      section: (m.section ?? "").trim() || DEFAULT_SECTION, section_order: m.section_order ?? 999, sort_order: m.sort_order ?? 999,
      app_keys: uniq(m.app_keys ?? []), parent_id: m.parent_id ?? null, audience: m.audience ?? null,
      is_active: m.is_active !== false, show_in_sidebar: m.show_in_sidebar !== false, permission_key: m.permission_key ?? null,
      app_overrides: JSON.parse(JSON.stringify(ov)),
    };
  }
  const secOrder: Record<string, string[]> = {};
  for (const s of [...sections].sort((a, b) => a.sort_order - b.sort_order)) (secOrder[s.app_key] ??= []).push(s.name);
  const live = apps.filter((a) => !a.deleted_at).sort((a, b) => a.sort_order - b.sort_order).map((a) => ({ ...a }));
  // ถังขยะ: เฉพาะแอปหลัก (แอปพนักงานมีถังขยะของตัวเองที่ จัดการแอป)
  const trashApps = apps.filter((a) => a.deleted_at && (a.kind ?? "module") !== "staff").map((a) => ({ ...a }));
  return { apps: live, trashApps, menus: ms, secOrder, dbSecs: Object.fromEntries(Object.entries(secOrder).map(([k, v]) => [k, [...v]])) };
}

// ── อ่านค่า ──
export const sectionOf = (m: MBMenu, app: string) => (appOverride(m, app)?.section ?? m.section) || DEFAULT_SECTION;
export const inApp = (m: MBMenu, app: string) => m.is_active && m.app_keys.includes(app);
/** แม่ของเมนูนี้ "ในแอปนี้" (แม่ต้องอยู่แอปเดียวกันด้วย ไม่งั้นนับเป็นเมนูหลัก — กฎเดียวกับแถบจริง) */
export function parentIn(s: MBState, m: MBMenu, app: string): MBMenu | null {
  const p = m.parent_id ? s.menus[m.parent_id] : null;
  return p && inApp(p, app) ? p : null;
}
export const kidsIn = (s: MBState, id: string, app: string) =>
  Object.values(s.menus).filter((k) => k.parent_id === id && inApp(k, app)).sort((a, b) => effectiveSort(a, app) - effectiveSort(b, app));
/** มีลูกในแอปไหนก็ตาม → ห้ามไปเป็นลูกคนอื่น (2 ชั้นพอ) */
export const hasKids = (s: MBState, id: string) => Object.values(s.menus).some((k) => k.parent_id === id && k.is_active);

export type MBNode = { menu: MBMenu; kids: MBMenu[] };
export type MBSectionNode = { name: string; items: MBNode[] };
/** ต้นไม้ของแอป: หมวด (ตามลำดับหมวดของแอป) → เมนูหลัก (ตามลำดับในแอป) → เมนูย่อย */
export function appTree(s: MBState, app: string): MBSectionNode[] {
  const tops = Object.values(s.menus).filter((m) => inApp(m, app) && !parentIn(s, m, app));
  const by = new Map<string, MBMenu[]>();
  for (const m of tops) { const k = sectionOf(m, app); by.set(k, [...(by.get(k) ?? []), m]); }
  const order = s.secOrder[app] ?? [];
  const minSecOrder = (name: string) => Math.min(...(by.get(name) ?? []).map((m) => m.section_order ?? 999), 999);
  const names = uniq([...order, ...[...by.keys()].sort((a, b) => minSecOrder(a) - minSecOrder(b))]);
  return names.map((name) => ({
    name,
    items: (by.get(name) ?? []).sort((a, b) => effectiveSort(a, app) - effectiveSort(b, app)).map((m) => ({ menu: m, kids: kidsIn(s, m.id, app) })),
  })).filter((sec) => sec.items.length > 0 || (order.includes(sec.name) && !(s.dbSecs?.[app] ?? []).includes(sec.name)));
}
/** เมนูที่เปิดอยู่แต่ไม่อยู่แอปไหนเลย */
export const looseMenus = (s: MBState) => Object.values(s.menus).filter((m) => m.is_active && !m.app_keys.length).sort((a, b) => a.label.localeCompare(b.label, "th"));
/** ถังขยะ (ปิดทั้งระบบ) */
export const trashedMenus = (s: MBState) => Object.values(s.menus).filter((m) => !m.is_active).sort((a, b) => a.label.localeCompare(b.label, "th"));

// ── ตัวกรอง (ข้อเสนอ 5) ──
export type MBFilter = "all" | "loose" | "hidden" | "nobody" | "multi";
/** ไม่มีใครเห็น = จำกัดไว้แค่แอดมิน (ไม่มีตำแหน่งอื่น/รายคน) หรือซ่อนไว้ทุกแอปที่อยู่ */
export function nobodySees(m: MBMenu): boolean {
  const a = cleanAudience(m.audience);
  if (a && (a.roles?.length || a.users?.length) && !a.users?.length && (a.roles ?? []).every((r) => r === "admin")) return true;
  return m.app_keys.length > 0 && m.app_keys.every((k) => menuPlace(m, k) === "hidden");
}
export function matchesFilter(m: MBMenu, f: MBFilter, q: string): boolean {
  const t = q.trim().toLowerCase();
  if (t && !(m.label.toLowerCase().includes(t) || m.href.toLowerCase().includes(t))) return false;
  if (f === "loose") return m.is_active && !m.app_keys.length;
  if (f === "hidden") return m.app_keys.some((k) => menuPlace(m, k) === "hidden");
  if (f === "nobody") return nobodySees(m);
  if (f === "multi") return m.app_keys.length > 1;
  return true;
}

// ── คำสั่งแก้ร่าง (คืนร่างใหม่เสมอ ไม่แก้ของเดิม) ──
export function reorderApps(s: MBState, fromKey: string, toKey: string): MBState {
  const n = clone(s);
  const from = n.apps.findIndex((a) => a.key === fromKey), to = n.apps.findIndex((a) => a.key === toKey);
  if (from < 0 || to < 0 || from === to) return s;
  const [a] = n.apps.splice(from, 1);
  n.apps.splice(to, 0, a);
  n.apps.forEach((x, i) => { x.sort_order = (i + 1) * 10; });
  return n;
}

function setOv(m: MBMenu, app: string, patch: Partial<{ sort: number | null; section: string | null; place: AppMenuPlace }>) {
  const cur = { ...(m.app_overrides[app] ?? {}) };
  if ("sort" in patch) { if (typeof patch.sort === "number") cur.sort = patch.sort; else delete cur.sort; }
  if ("section" in patch) { if (patch.section && patch.section !== m.section) cur.section = patch.section; else delete cur.section; }
  if ("place" in patch) { if (patch.place === "more" || patch.place === "hidden") cur.place = patch.place; else delete cur.place; }
  if (Object.keys(cur).length) m.app_overrides[app] = cur; else delete m.app_overrides[app];
}
/** ล้างค่าลำดับ/หมวด/ซ่อน ของแอปที่เมนูออกไปแล้ว (ชื่อ EN/ตัวนับ ของแอปพนักงานคงไว้) */
function dropOv(m: MBMenu, app: string) {
  const cur = m.app_overrides[app];
  if (!cur) return;
  const { sort: _a, section: _b, place: _c, ...rest } = cur; void _a; void _b; void _c;
  if (Object.keys(rest).length) m.app_overrides[app] = rest; else delete m.app_overrides[app];
}
/** เรียงพี่น้องใหม่ 10, 20, 30… ในแอปนี้ */
function resequence(list: MBMenu[], app: string, moving: string[] = []) {
  // แตะให้น้อยที่สุด: ตัวที่ไม่ได้ย้ายยังเรียงถูก + มีช่องว่างระหว่างเพื่อนบ้าน → ให้เลขกลาง ๆ เฉพาะตัวที่ย้าย
  const fixed = list.filter((m) => !moving.includes(m.id)).map((m) => effectiveSort(m, app));
  if (moving.length && fixed.every((v, i) => i === 0 || v > fixed[i - 1])) {
    const out: number[] = [];
    let ok = true;
    list.forEach((m, i) => {
      if (!moving.includes(m.id)) { out.push(effectiveSort(m, app)); return; }
      const prev = out.length ? out[out.length - 1] : 0;
      const nextFixed = list.slice(i + 1).find((x) => !moving.includes(x.id));
      const hi = nextFixed ? effectiveSort(nextFixed, app) : prev + 20;
      const v = Math.floor((prev + hi) / 2);
      if (v <= prev || v >= hi) ok = false;
      out.push(v);
    });
    if (ok) { list.forEach((m, i) => { if (moving.includes(m.id)) setOv(m, app, { sort: out[i] }); }); return; }
  }
  list.forEach((m, i) => setOv(m, app, { sort: (i + 1) * 10 }));
}

export type DropTarget = {
  app: string;
  section: string;
  /** วางก่อนเมนูนี้ (null = ท้ายหมวด / ท้ายเมนูย่อย) */
  beforeId?: string | null;
  /** วางเป็นเมนูย่อยของเมนูนี้ */
  parentId?: string | null;
};
export type DropResult = { state: MBState; error?: string };

/**
 * ลากเมนู (หลายตัวพร้อมกันได้ — ข้อเสนอ 4) ไปวาง
 *   mode "move" = ย้ายออกจาก fromApp · "copy" = เพิ่มเข้าแอปปลายทาง (อยู่ทั้ง 2 แอป)
 *   fromApp null = ลากมาจาก "ยังไม่อยู่ในแอปไหน" / ผลค้นหา
 * เมนูแม่ที่ย้ายข้ามแอป → เมนูย่อยในแอปเดิมไปด้วย
 */
export function dropMenus(s: MBState, ids: string[], fromApp: string | null, target: DropTarget, mode: "move" | "copy"): DropResult {
  const n = clone(s);
  const app = target.app;
  const parentId = target.parentId ?? null;
  const sel = uniq(ids).filter((id) => n.menus[id] && id !== parentId);
  if (!sel.length) return { state: s };
  if (parentId) {
    const p = n.menus[parentId];
    if (!p) return { state: s, error: "ไม่พบเมนูแม่" };
    if (p.parent_id && n.menus[p.parent_id]) return { state: s, error: `“${p.label}” เป็นเมนูย่อยอยู่แล้ว — ซ้อนได้ 2 ชั้น` };
    const bad = sel.find((id) => hasKids(n, id));
    if (bad) return { state: s, error: `“${n.menus[bad].label}” มีเมนูย่อยอยู่ — ซ้อนได้ 2 ชั้น` };
  }
  // เมนูย่อยตามแม่ (เฉพาะตอนย้ายข้ามแอป/ก๊อป)
  const followers = fromApp && fromApp !== app
    ? sel.flatMap((id) => Object.values(n.menus).filter((k) => k.parent_id === id && inApp(k, fromApp) && !sel.includes(k.id)).map((k) => k.id))
    : [];
  for (const id of [...sel, ...followers]) {
    const m = n.menus[id];
    if (mode === "move" && fromApp && fromApp !== app && m.app_keys.includes(fromApp)) {
      m.app_keys = m.app_keys.filter((k) => k !== fromApp);
      dropOv(m, fromApp);
    }
    if (!m.app_keys.includes(app)) m.app_keys = [...m.app_keys, app];
    m.is_active = true;
    m.show_in_sidebar = true;
    if (menuPlace(m, app) === "hidden") setOv(m, app, { place: "bar" });
  }
  for (const id of sel) {
    const m = n.menus[id];
    m.parent_id = parentId;
    setOv(m, app, { section: parentId ? sectionOf(n.menus[parentId], app) : target.section || DEFAULT_SECTION });
  }
  // เรียงพี่น้องปลายทางใหม่
  const sibs = parentId
    ? kidsIn(n, parentId, app).filter((m) => !sel.includes(m.id))
    : Object.values(n.menus).filter((m) => inApp(m, app) && !parentIn(n, m, app) && sectionOf(m, app) === (target.section || DEFAULT_SECTION) && !sel.includes(m.id))
      .sort((a, b) => effectiveSort(a, app) - effectiveSort(b, app));
  const at = target.beforeId ? sibs.findIndex((m) => m.id === target.beforeId) : -1;
  const moving = sel.map((id) => n.menus[id]);
  const next = at < 0 ? [...sibs, ...moving] : [...sibs.slice(0, at), ...moving, ...sibs.slice(at)];
  resequence(next, app, sel);
  const sec = target.section || DEFAULT_SECTION;
  if (!parentId && !(n.secOrder[app] ?? []).includes(sec)) n.secOrder[app] = [...(n.secOrder[app] ?? appTree(s, app).map((x) => x.name)), sec];
  return { state: n };
}

/** เอาออกจากแอปนี้ (ไม่ลบ — ถ้าไม่เหลือแอปไหน จะไปอยู่ "ยังไม่อยู่ในแอปไหน") · เมนูย่อยในแอปนี้ออกตาม */
export function removeFromApp(s: MBState, ids: string[], app: string): MBState {
  const n = clone(s);
  const all = uniq([...ids, ...ids.flatMap((id) => kidsIn(n, id, app).map((k) => k.id))]);
  for (const id of all) { const m = n.menus[id]; if (!m) continue; m.app_keys = m.app_keys.filter((k) => k !== app); dropOv(m, app); }
  return n;
}
/** ทิ้งลงถังขยะ (ปิดทั้งระบบ · กู้คืนได้) — เมนูย่อยไปด้วย ไม่งั้นจะเด้งขึ้นเป็นเมนูหลัก */
export function trashMenus(s: MBState, ids: string[]): MBState {
  const n = clone(s);
  const all = uniq([...ids, ...Object.values(n.menus).filter((k) => k.parent_id && ids.includes(k.parent_id)).map((k) => k.id)]);
  for (const id of all) if (n.menus[id]) n.menus[id].is_active = false;
  return n;
}
export function restoreMenus(s: MBState, ids: string[]): MBState {
  const n = clone(s);
  for (const id of ids) if (n.menus[id]) n.menus[id].is_active = true;
  return n;
}
export type MenuFieldPatch = Partial<Pick<MBMenu, "label" | "label_en" | "icon" | "audience" | "permission_key">>;
export function setMenuFields(s: MBState, id: string, patch: MenuFieldPatch): MBState {
  if (!s.menus[id]) return s;
  const n = clone(s);
  Object.assign(n.menus[id], patch);
  return n;
}
/** ติ๊กแอปที่เมนูอยู่ (ป้ายแอปในแผงแก้) */
export function setMenuApps(s: MBState, id: string, keys: string[]): MBState {
  const n = clone(s);
  const m = n.menus[id];
  if (!m) return s;
  for (const k of m.app_keys) if (!keys.includes(k)) dropOv(m, k);
  const kept = m.app_keys.filter((k) => keys.includes(k));
  m.app_keys = uniq([...kept, ...keys]);
  if (m.app_keys.length) { m.is_active = true; m.show_in_sidebar = true; }
  return n;
}
export function setMenuPlace(s: MBState, id: string, app: string, place: AppMenuPlace): MBState {
  const n = clone(s);
  if (!n.menus[id]) return s;
  setOv(n.menus[id], app, { place });
  return n;
}
/** ตั้งเมนูแม่ (null = เมนูหลัก) */
export function setParent(s: MBState, id: string, parentId: string | null, app: string): DropResult {
  const m = s.menus[id];
  if (!m) return { state: s };
  if (!parentId) {
    const n = clone(s);
    n.menus[id].parent_id = null;
    return { state: n };
  }
  return dropMenus(s, [id], app, { app, section: sectionOf(s.menus[parentId] ?? m, app), parentId }, "move");
}
export function reorderSections(s: MBState, app: string, names: string[]): MBState {
  const n = clone(s);
  n.secOrder[app] = uniq(names);
  return n;
}
export function addSection(s: MBState, app: string, name: string): MBState {
  const nm = name.trim().slice(0, 60);
  if (!nm) return s;
  const cur = s.secOrder[app] ?? appTree(s, app).map((x) => x.name);
  if (cur.includes(nm)) return s;
  const n = clone(s);
  n.secOrder[app] = [...cur, nm];
  return n;
}
/** เปลี่ยนชื่อหมวด "ในแอปนี้" — ชื่อซ้ำหมวดเดิม = รวมกัน */
export function renameSection(s: MBState, app: string, from: string, to: string): MBState {
  const nm = to.trim().slice(0, 60);
  if (!nm || nm === from) return s;
  const n = clone(s);
  for (const m of Object.values(n.menus)) if (inApp(m, app) && sectionOf(m, app) === from) setOv(m, app, { section: nm });
  const cur = n.secOrder[app] ?? appTree(s, app).map((x) => x.name);
  n.secOrder[app] = uniq(cur.map((x) => (x === from ? nm : x)));
  return n;
}
export type AppFieldPatch = Partial<Pick<MBApp, "label" | "label_en" | "icon" | "default_href" | "is_active" | "permission_key">>;
export function updateApp(s: MBState, key: string, patch: AppFieldPatch): MBState {
  const n = clone(s);
  const a = n.apps.find((x) => x.key === key);
  if (!a) return s;
  Object.assign(a, patch);
  return n;
}

/** ขยับแอปขึ้น/ลง 1 ช่องบนแถบ (ปุ่มลูกศรในแผง — ทางเลือกของการลาก) */
export function nudgeApp(s: MBState, key: string, dir: -1 | 1): MBState {
  const i = s.apps.findIndex((a) => a.key === key);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= s.apps.length) return s;
  return reorderApps(s, key, s.apps[j].key);
}

/** รหัสแอปจากชื่อ (ใช้ในลิงก์ /app/<key>) — อังกฤษก่อน ไม่มีก็ app1, app2… · ไม่ซ้ำของที่มี */
export function suggestAppKey(s: MBState, label: string, labelEn?: string | null): string {
  const base = (labelEn || label).toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 24);
  const taken = new Set([...s.apps, ...(s.trashApps ?? [])].map((a) => a.key));
  const root = /^[a-z]/.test(base) ? base : "app";
  if (!taken.has(root) && root !== "app") return root;
  for (let i = 1; i < 999; i++) if (!taken.has(`${root}${i}`)) return `${root}${i}`;
  return `${root}-${Date.now() % 10000}`;
}
export const validAppKey = (k: string) => /^[a-z][a-z0-9_-]{0,30}$/.test(k);

/** สร้างแอปใหม่ในร่าง (ท้ายแถบ) · copyFrom = ก๊อปเมนู+หมวด+ลำดับจากแอปนั้นมาด้วย (เมนูเดิมอยู่ทั้งสองแอป) */
export function createApp(s: MBState, app: { key: string; label: string; label_en?: string | null; icon?: string | null }, copyFrom?: string | null): { state: MBState; error?: string } {
  const key = app.key.trim();
  if (!validAppKey(key)) return { state: s, error: "รหัสแอปใช้ได้แค่ a-z 0-9 _ - และขึ้นต้นด้วยตัวอักษร" };
  if ([...s.apps, ...(s.trashApps ?? [])].some((a) => a.key === key)) return { state: s, error: `มีแอปรหัส “${key}” อยู่แล้ว` };
  if (!app.label.trim()) return { state: s, error: "ใส่ชื่อแอปก่อน" };
  const n = clone(s);
  const last = Math.max(0, ...n.apps.map((a) => a.sort_order));
  n.apps.push({ id: `${NEW_APP}${key}`, key, label: app.label.trim(), label_en: app.label_en?.trim() || null, icon: app.icon || "i:apps", sort_order: last + 10, is_active: true, kind: "module", default_href: null });
  if (copyFrom) {
    for (const m of Object.values(n.menus)) {
      if (!inApp(m, copyFrom)) continue;
      m.app_keys = uniq([...m.app_keys, key]);
      const ov = appOverride(m, copyFrom);
      setOv(m, key, { sort: ov?.sort ?? null, section: ov?.section ?? null, place: ov?.place });
    }
    const order = s.secOrder[copyFrom] ?? appTree(s, copyFrom).map((x) => x.name);
    if (order.length) n.secOrder[key] = [...order];
  }
  return { state: n };
}

/** ทิ้งแอปลงถังขยะ (ซ่อนจากทุกคน · เมนูไม่ถูกลบ) · แอปที่เพิ่งสร้างในร่าง = เอาออกจากร่างเลย */
export function trashApp(s: MBState, key: string, now = new Date().toISOString()): MBState {
  const n = clone(s);
  const i = n.apps.findIndex((a) => a.key === key);
  if (i < 0) return s;
  const [a] = n.apps.splice(i, 1);
  if (a.id.startsWith(NEW_APP)) {
    for (const m of Object.values(n.menus)) if (m.app_keys.includes(key)) { m.app_keys = m.app_keys.filter((k) => k !== key); if (m.app_overrides) delete m.app_overrides[key]; }
    delete n.secOrder[key];
    return n;
  }
  n.trashApps = [...(n.trashApps ?? []), { ...a, deleted_at: now, is_active: false }];
  return n;
}
/** กู้แอปจากถังขยะ (กลับมาท้ายแถบ · เปิดใช้) */
export function restoreApp(s: MBState, key: string): MBState {
  const n = clone(s);
  const i = (n.trashApps ?? []).findIndex((a) => a.key === key);
  if (i < 0) return s;
  const [a] = n.trashApps!.splice(i, 1);
  const last = Math.max(0, ...n.apps.map((x) => x.sort_order));
  n.apps.push({ ...a, deleted_at: null, is_active: true, sort_order: last + 10 });
  return n;
}

/** เมนูที่เพิ่งสร้างจริงในฐานข้อมูล (ยังไม่อยู่แอปไหน) → ใส่ทั้งของเดิมและร่าง แล้วค่อยเพิ่มเข้าแอปในร่าง */
export function withMenu(s: MBState, raw: { id: string; label: string; href: string; icon?: string | null }): MBState {
  if (s.menus[raw.id]) return s;
  const n = clone(s);
  n.menus[raw.id] = buildState([], [{ ...raw, app_keys: [], is_active: true }], []).menus[raw.id];
  return n;
}

// ── แผนบันทึก ──
export type SaveStep =
  | { kind: "app"; id: string; label: string; patch: Record<string, unknown> }
  | { kind: "app-create"; key: string; label: string; item: Record<string, unknown> }
  | { kind: "menu"; id: string; label: string; patch?: Record<string, unknown>; app_override?: { app_key: string; set: AppMenuOverrideSet } }
  | { kind: "sections"; app_key: string; order: string[] };

const APP_FIELDS = ["sort_order", "label", "label_en", "icon", "default_href", "is_active", "deleted_at"] as const;
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const MENU_FIELDS = ["label", "label_en", "icon", "parent_id", "is_active", "show_in_sidebar", "permission_key"] as const;

/** เทียบของเดิมกับร่าง → คำสั่งที่ต้องยิง (เฉพาะที่เปลี่ยน) · คำสั่งเมนูหลายแอป = แยกยิงทีละแอป (ช่องเมนูไปกับคำสั่งแรก) */
export function planSave(orig: MBState, draft: MBState): SaveStep[] {
  const out: SaveStep[] = [];
  // แอป: สร้างใหม่ก่อน (เมนูอ้างรหัสแอปได้) · ที่มีอยู่ = แก้เฉพาะช่องที่เปลี่ยน · หายจากร่าง = ทิ้งลงถังขยะ (ย้อนการสร้าง)
  const allApps = (st: MBState) => [...st.apps, ...(st.trashApps ?? [])];
  const oApps = new Map(allApps(orig).map((a) => [a.id, a]));
  const dIds = new Set(allApps(draft).map((a) => a.id));
  for (const a of allApps(draft)) {
    const o = oApps.get(a.id);
    if (!o) {
      if (a.id.startsWith(NEW_APP)) out.push({ kind: "app-create", key: a.key, label: a.label, item: { key: a.key, label: a.label, label_en: a.label_en || null, icon: a.icon, sort_order: a.sort_order, permission_key: null, is_active: a.is_active !== false, default_href: a.default_href || null } });
      continue;
    }
    const patch: Record<string, unknown> = {};
    for (const k of APP_FIELDS) if (!same(o[k], a[k])) patch[k] = a[k] ?? null;
    if (Object.keys(patch).length) out.push({ kind: "app", id: a.id, label: a.label, patch });
  }
  for (const o of allApps(orig)) if (!dIds.has(o.id) && !o.id.startsWith(NEW_APP) && !o.deleted_at) out.push({ kind: "app", id: o.id, label: o.label, patch: { deleted_at: new Date().toISOString(), is_active: false } });
  out.sort((x, y) => (x.kind === "app-create" ? 0 : 1) - (y.kind === "app-create" ? 0 : 1));
  for (const m of Object.values(draft.menus)) {
    const o = orig.menus[m.id];
    if (!o) continue;
    const patch: Record<string, unknown> = {};
    for (const k of MENU_FIELDS) if (!same(o[k], m[k])) patch[k] = m[k];
    if (!same(o.app_keys, m.app_keys)) patch.app_keys = m.app_keys;
    if (!same(cleanAudience(o.audience), cleanAudience(m.audience))) patch.audience = cleanAudience(m.audience);
    const sets: { app_key: string; set: AppMenuOverrideSet }[] = [];
    for (const app of uniq([...Object.keys(o.app_overrides ?? {}), ...Object.keys(m.app_overrides ?? {})])) {
      const a = appOverride(o, app) ?? {}, b = appOverride(m, app) ?? {};
      const set: AppMenuOverrideSet = {};
      if (!same(a.sort, b.sort)) set.sort = typeof b.sort === "number" ? b.sort : null;
      if (!same(a.section, b.section)) set.section = b.section ?? null;
      if (!same(a.place, b.place)) set.place = b.place ?? "bar";
      if (Object.keys(set).length) sets.push({ app_key: app, set });
    }
    const hasPatch = Object.keys(patch).length > 0;
    if (!hasPatch && !sets.length) continue;
    if (!sets.length) { out.push({ kind: "menu", id: m.id, label: m.label, patch }); continue; }
    sets.forEach((ao, i) => out.push({ kind: "menu", id: m.id, label: m.label, ...(i === 0 && hasPatch ? { patch } : {}), app_override: ao }));
  }
  // ลำดับหมวด: บันทึกเฉพาะหมวดที่มีเมนู (หมวดว่างในร่าง = แค่ที่วาง ไม่ต้องเก็บ)
  const used = (st: MBState, app: string) => new Set(Object.values(st.menus).filter((m) => inApp(m, app)).map((m) => sectionOf(m, app)));
  for (const app of uniq([...Object.keys(orig.secOrder), ...Object.keys(draft.secOrder)])) {
    if (!draft.secOrder[app]) continue;
    const du = used(draft, app), ou = used(orig, app);
    const want = draft.secOrder[app].filter((n) => du.has(n));
    if (want.length && !same((orig.secOrder[app] ?? []).filter((n) => ou.has(n)), want)) out.push({ kind: "sections", app_key: app, order: want });
  }
  return out;
}

/** สรุปภาษาคน — "ย้าย 3 เมนู · เรียงแอปใหม่ · …" */
export function describePlan(steps: SaveStep[]): string {
  const apps = new Set(steps.filter((s) => s.kind === "app" || s.kind === "app-create").map((s) => (s.kind === "app" ? s.id : s.key))).size;
  const menus = new Set(steps.filter((s) => s.kind === "menu").map((s) => (s as { id: string }).id)).size;
  const secs = steps.filter((s) => s.kind === "sections").length;
  return [apps && tr(`แอป ${apps}`, `${apps} apps`), menus && tr(`เมนู ${menus}`, `${menus} menus`), secs && tr(`ลำดับหมวด ${secs} แอป`, `section order in ${secs} apps`)].filter(Boolean).join(" · ") || tr("ไม่มีอะไรเปลี่ยน", "No changes");
}
