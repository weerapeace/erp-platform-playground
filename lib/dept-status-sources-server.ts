/**
 * 📊 ตัวอ่านสถานะของแต่ละหน้าในเมนู (ใช้โดย lib/dept-status-server เท่านั้น)
 *   key = path ของหน้า (ไม่รวม ?query) ตรงกับ erp_menu_items.href → การ์ดของหน้านั้นมีตัวเลข
 *   แต่ละตัวคืน: counts (ตัวเลขต่อสถานะ) + rows (เฉพาะงานที่ยังเปิด — แถวละ คนทำ/สถานะ/กำหนด/เลยกี่วัน/คืบหน้า/ลิงก์)
 *   เพิ่มหน้าใหม่ = เพิ่ม 1 ตัวในนี้ · อ่านอย่างเดียว (ห้ามเขียนข้อมูลจากที่นี่)
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import type { CanFn } from "@/lib/menu-pages-server";
import { bkkToday, daysOverdue, stageProgress, toneFromColor, type StatusCard, type StatusCount, type StatusRow } from "@/lib/dept-status";

type Admin = ReturnType<typeof supabaseAdmin>;
export type SourceResult = Pick<StatusCard, "counts" | "rows"> & Partial<Pick<StatusCard, "ownerKind" | "bulkDue" | "note">>;
export type StatusSource = { perm?: string; load: (ctx: { admin: Admin; can: CanFn }) => Promise<SourceResult> };

/** path ของหน้า (ตัด ?query และ / ท้าย) */
export const sourceKeyOf = (href: string) => (href.split("?")[0] || "/").replace(/\/+$/, "") || "/";

// สถานะที่ "จบดี" (นับ 100%) — ที่เหลือที่เป็นขั้นจบ = ยกเลิก/ปิดทิ้ง
const DONE_HINT = /(sku_created|done|complete|finished|closed|state_9|state_8)/;

/** ใบงานออกแบบ (Design Dashboard) — Part B ของสเปก */
async function designSheets({ admin }: { admin: Admin }): Promise<SourceResult> {
  const [st, sh] = await Promise.all([
    admin.from("erp_workflow_states").select("state_key, label, is_terminal, color, sort_order").eq("entity_type", "design_sheet").order("sort_order"),
    admin.from("design_sheets").select("id, code, name, status, deadline, created_by, brand:brands!brand_id(name)").eq("is_active", true).limit(2000),
  ]);
  if (st.error) throw new Error(st.error.message);
  if (sh.error) throw new Error(sh.error.message);
  const states = (st.data ?? []) as { state_key: string; label: string; is_terminal: boolean; color: string | null }[];
  const open = states.filter((s) => !s.is_terminal);
  const openKeys = open.map((s) => s.state_key);
  const terminal = states.filter((s) => s.is_terminal).map((s) => ({ key: s.state_key, done: DONE_HINT.test(s.state_key) && s.state_key !== "cancelled" }));
  const byKey = new Map(states.map((s) => [s.state_key, s]));

  type Sheet = { id: string; code: string | null; name: string | null; status: string | null; deadline: string | null; created_by: string | null; brand: { name: string } | { name: string }[] | null };
  const sheets = (sh.data ?? []) as Sheet[];
  const openSheets = sheets.filter((s) => !s.status || !byKey.get(s.status)?.is_terminal);

  const creatorIds = [...new Set(openSheets.map((s) => s.created_by).filter((v): v is string => !!v))];
  const names = new Map<string, string>();
  if (creatorIds.length) {
    const { data } = await admin.from("user_profiles").select("id, display_name, username").in("id", creatorIds);
    for (const u of (data ?? []) as { id: string; display_name: string | null; username: string | null }[]) names.set(u.id, u.display_name || u.username || "");
  }

  const today = bkkToday();
  const rows: StatusRow[] = openSheets.map((s) => {
    const state = s.status ? byKey.get(s.status) : undefined;
    const brand = Array.isArray(s.brand) ? s.brand[0]?.name : s.brand?.name;
    return {
      id: s.id, code: s.code, title: s.name || "(ไม่มีชื่อ)",
      owner: s.created_by ? names.get(s.created_by) || null : null,
      status: state?.label ?? s.status ?? "ไม่ระบุ", statusKey: s.status ?? "",
      tone: toneFromColor(state?.color),
      due: s.deadline, daysOverdue: daysOverdue(s.deadline, today),
      progress: s.status ? stageProgress(s.status, openKeys, terminal) : null,
      href: `/master/design-dashboard/sheet/${s.id}`,
      brand: brand ?? null,
    };
  });
  const counts: StatusCount[] = open
    .map((s) => ({ key: s.state_key, label: s.label, n: openSheets.filter((x) => x.status === s.state_key).length, tone: toneFromColor(s.color) }))
    .filter((c) => c.n > 0);
  return {
    counts, rows, ownerKind: "creator",
    bulkDue: { api: "/api/design-sheets/{id}", field: "deadline" },
    note: "ใบงานยังไม่มีช่องคนทำ — คอลัมน์ 'คน' = ผู้สร้างใบงาน",
  };
}

export const STATUS_SOURCES: Record<string, StatusSource> = {
  "/master/design-dashboard": { perm: "products.view", load: designSheets },
};
