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
  if (!dept.appKeys.length) return [];
  const { rows, apps } = await loadMenuRegistry();
  const appByKey = new Map(apps.map((a) => [a.key, a]));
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
