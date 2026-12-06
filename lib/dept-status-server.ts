/**
 * 📊 สถานะแผนก — ฝั่งเซิร์ฟเวอร์ (ประกอบ DeptSummary จากเมนูจริง + ตัวอ่านสถานะของแต่ละหน้า)
 *   ใช้ที่: GET /api/dept-status/[dept] (หน้าเว็บ /status/[dept]) · lib/mcp/erp-status-tools-server (open_dashboard / department_summary)
 *   สิทธิ์: เห็นเฉพาะเมนูที่คนนี้เห็นได้ (กฎเดียวกับเมนู/ค้นหารวม — menuAppsFor) + ตัวอ่านแต่ละตัวเช็กสิทธิ์ของตัวเองซ้ำ
 *   เพิ่มตัวเลขให้หน้าไหน → เพิ่มตัวอ่านใน lib/dept-status-sources-server (ไม่ต้องแก้หน้าจอ/เครื่องมือ)
 */
import { supabaseAdmin } from "@/lib/supabase-admin";
import { loadMenuRegistry, menuAppsFor, type CanFn, type MenuRowLite } from "@/lib/menu-pages-server";
import { deptPagePath, sortRows, type DeptDef, type DeptSummary, type StatusCard } from "@/lib/dept-status";
import { STATUS_SOURCES, sourceKeyOf } from "@/lib/dept-status-sources-server";

type MenuRow = MenuRowLite & { sort_order?: number | null };

/** หน้าในเมนูของแผนก ที่คนนี้เห็นได้ (ไม่ซ้ำลิงก์ · ข้ามหน้าสถานะเอง) */
export async function deptMenuPages(dept: DeptDef, can: CanFn): Promise<MenuRow[]> {
  const { rows, apps } = await loadMenuRegistry();
  const appByKey = new Map(apps.map((a) => [a.key, a]));
  // แผนกที่ไม่มีแอปของตัวเอง แต่ชี้หน้าเดียว (เช่น ทีมโปรดักชัน = /tasks) → การ์ดเดียวของหน้านั้น (ถ้าคนนี้เห็นเมนูนั้น)
  if (!dept.appKeys.length) {
    const key = dept.page ? sourceKeyOf(dept.page) : "";
    const row = key ? (rows as MenuRow[]).find((r) => sourceKeyOf(r.href ?? "") === key && menuAppsFor(r, can, appByKey)) : undefined;
    return row ? [row] : [];
  }
  const out: MenuRow[] = [];
  const seen = new Set<string>();
  for (const r of rows as MenuRow[]) {
    if (!(r.app_keys ?? []).some((k) => dept.appKeys.includes(k))) continue;
    if (!menuAppsFor(r, can, appByKey)) continue;
    if (seen.has(r.href) || r.href.startsWith("/status")) continue;
    seen.add(r.href);
    out.push(r);
  }
  return out.sort((a, b) => (a.section ?? "").localeCompare(b.section ?? "", "th") || (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.label.localeCompare(b.label, "th"));
}

/**
 * ประกอบสรุปทั้งแผนก — ตัวอ่านทุกตัววิ่งพร้อมกัน · ตัวไหนพัง = การ์ดนั้นขึ้น error ตัวอื่นยังโชว์
 * rowLimit = ตัดจำนวนแถวต่อการ์ด (AI ไม่ต้องได้ทุกแถว) · หน้าเว็บส่ง undefined = เอาทั้งหมด
 */
export async function buildDeptSummary(dept: DeptDef, can: CanFn, opts: { rowLimit?: number } = {}): Promise<DeptSummary> {
  const admin = supabaseAdmin();
  const pages = await deptMenuPages(dept, can);
  const cards: StatusCard[] = await Promise.all(pages.map(async (p): Promise<StatusCard> => {
    const base: StatusCard = {
      key: p.href, label: p.label, href: p.href, section: p.section, hasData: false,
      counts: [], rows: [], totalRows: 0, overdue: 0, noDue: 0,
    };
    const src = STATUS_SOURCES[sourceKeyOf(p.href)];
    if (!src) return base;
    if (src.perm && !can(src.perm)) return { ...base, note: "ไม่มีสิทธิ์ดูตัวเลขของหน้านี้" };
    try {
      const got = await src.load({ admin, can });
      const rows = sortRows(got.rows);
      return {
        ...base, ...got, hasData: true,
        rows: opts.rowLimit ? rows.slice(0, opts.rowLimit) : rows,
        totalRows: rows.length,
        overdue: rows.filter((r) => (r.daysOverdue ?? 0) > 0).length,
        noDue: rows.filter((r) => r.daysOverdue === null).length,
      };
    } catch (e) {
      return { ...base, error: "โหลดตัวเลขของหน้านี้ไม่สำเร็จ ลองใหม่อีกครั้ง", note: e instanceof Error ? e.message.slice(0, 200) : null };
    }
  }));
  cards.sort((a, b) => Number(b.hasData) - Number(a.hasData));
  const withData = cards.filter((c) => c.hasData);
  const counted = withData.filter((c) => c.inTotals !== false);   // การ์ดที่เป็นมุมมองซ้ำของงานเดียวกัน (เช่น ความพร้อมวัตถุดิบ = MO ชุดเดิม) ไม่นับซ้ำในตัวเลขรวม
  return {
    dept: dept.key, label: dept.label, icon: dept.icon, path: deptPagePath(dept),
    generatedAt: new Date().toISOString(),
    totals: {
      cards: cards.length, withData: withData.length,
      open: counted.reduce((s, c) => s + c.totalRows, 0),
      overdue: counted.reduce((s, c) => s + c.overdue, 0),
      noDue: counted.reduce((s, c) => s + c.noDue, 0),
    },
    cards,
  };
}

/** หน้าที่มีตัวเลขและคนนี้เห็นได้ในเมนู — ใช้ให้ AI เลือกหน้า (list_page_items) */
export async function statusPagesFor(can: CanFn): Promise<{ href: string; label: string; aliases: string[] }[]> {
  const { rows, apps } = await loadMenuRegistry();
  const appByKey = new Map(apps.map((a) => [a.key, a]));
  const out: { href: string; label: string; aliases: string[] }[] = [];
  const seen = new Set<string>();
  for (const r of rows as MenuRow[]) {
    const key = sourceKeyOf(r.href ?? "");
    const src = STATUS_SOURCES[key];
    if (!src || seen.has(key) || !menuAppsFor(r, can, appByKey)) continue;
    if (src.perm && !can(src.perm)) continue;
    seen.add(key);
    out.push({ href: key, label: r.label, aliases: src.aliases ?? [] });
  }
  return out;
}

/** เลือกหน้าจากคำ (path · ชื่อเมนู · คำเรียก) — ตรงทั้งคำก่อน แล้วค่อยคำที่มีอยู่ในชื่อ */
export function matchStatusPage<T extends { href: string; label: string; aliases: string[] }>(pages: T[], q: string): T | null {
  const s = q.trim().toLowerCase();
  if (!s) return null;
  const words = (p: T) => [p.href, p.label, ...p.aliases].map((w) => w.toLowerCase());
  return pages.find((p) => words(p).some((w) => w === s || sourceKeyOf(w) === sourceKeyOf(s)))
    ?? bestPartial(pages, words, s);
}

/** คำที่มีอยู่ในชื่อ — เลือกตัวที่คำตรงยาวที่สุด (กัน "นับสต๊อกค้าง" ไปตก "สต๊อก" แทน "นับสต๊อก") */
function bestPartial<T>(pages: T[], words: (p: T) => string[], s: string): T | null {
  let best: T | null = null, len = 0;
  for (const p of pages) for (const w of words(p)) {
    if (w.length < 3 || !(w.includes(s) || s.includes(w))) continue;
    const l = Math.min(w.length, s.length);
    if (l > len) { best = p; len = l; }
  }
  return best;
}

/** โหลดตัวเลขของหน้าเดียว (เรียงเลยกำหนดก่อน) */
export async function loadStatusPage(href: string, can: CanFn): Promise<StatusCard | null> {
  const key = sourceKeyOf(href);
  const src = STATUS_SOURCES[key];
  if (!src || (src.perm && !can(src.perm))) return null;
  const got = await src.load({ admin: supabaseAdmin(), can });
  const rows = sortRows(got.rows);
  return {
    key, label: key, href: key, section: null, hasData: true, ...got, rows,
    totalRows: rows.length,
    overdue: rows.filter((r) => (r.daysOverdue ?? 0) > 0).length,
    noDue: rows.filter((r) => r.daysOverdue === null).length,
  };
}
