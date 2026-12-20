/**
 * โหมดจัดการสถานะโกดัง QC — ส่วนฝั่ง server (โซน QC · กองกล่อง · กล่อง)
 *   โซน QC = โซนสีปูพื้นที่ติดป้ายแผนก QC (erp_wh_floor_zones.department_id) — ตัวเดียวกับ DeptZone3D
 *   กล่องที่แก้ได้ในโหมดนี้ = กล่องที่กอง/ชั้นวางของมันอยู่ในกรอบโซน QC เท่านั้น (นอกโซนต้องแก้ที่คลัง 3D)
 * ใช้ที่: /api/qc-warehouse/boxes · /api/scan/resolve (สแกน QR กล่อง BX-xxxx)
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { cleanItem, type WhFloorItem } from "@/lib/warehouse-layout";

type Admin = ReturnType<typeof supabaseAdmin>;
type Row = Record<string, unknown>;
export type QcZoneRect = { floor_id: string; x: number; y: number; w: number; d: number };

export const QC_DEPT_CODE = "QC";
const PAD = 0.3;

/** กรอบโซน QC ทุกชิ้น (ทุกชั้นอาคาร) */
export async function qcZoneRects(admin: Admin): Promise<QcZoneRect[]> {
  const { data: dep } = await admin.from("departments").select("id").ilike("code", QC_DEPT_CODE).limit(1).maybeSingle();
  if (!dep?.id) return [];
  const { data } = await admin.from("erp_wh_floor_zones").select("floor_id, pos_x, pos_y, width, depth").eq("department_id", dep.id).is("deleted_at", null);
  return ((data ?? []) as Row[]).map((z) => ({ floor_id: String(z.floor_id), x: Number(z.pos_x), y: Number(z.pos_y), w: Number(z.width), d: Number(z.depth) }));
}

const inRect = (rs: QcZoneRect[], floor: string, cx: number, cy: number) =>
  rs.some((r) => r.floor_id === floor && cx >= r.x - PAD && cx <= r.x + r.w + PAD && cy >= r.y - PAD && cy <= r.y + r.d + PAD);

/** กล่องนี้อยู่ในโซน QC ไหม (ดูจากกอง/ชั้นวางที่กล่องวางอยู่) */
export async function boxInQcZone(admin: Admin, box: Row, rects?: QcZoneRect[]): Promise<boolean> {
  const rs = rects ?? await qcZoneRects(admin);
  if (!rs.length) return false;
  const table = box.stack_id ? "erp_wh_floor_items" : box.rack_id ? "erp_wh_racks" : null;
  const id = box.stack_id ?? box.rack_id;
  if (!table || !id) return false;
  const { data: h } = await admin.from(table).select("floor_id, pos_x, pos_y, width, depth").eq("id", String(id)).maybeSingle();
  if (!h) return false;
  return inRect(rs, String(h.floor_id), Number(h.pos_x) + Number(h.width) / 2, Number(h.pos_y) + Number(h.depth) / 2);
}

/** กองกล่องที่อยู่ในโซน QC (เรียงตามชื่อ) */
export async function qcStacks(admin: Admin, rects?: QcZoneRect[]): Promise<Row[]> {
  const rs = rects ?? await qcZoneRects(admin);
  const floors = [...new Set(rs.map((r) => r.floor_id))];
  if (!floors.length) return [];
  const { data } = await admin.from("erp_wh_floor_items").select("id, floor_id, label, pos_x, pos_y, width, depth").eq("kind", "box_stack").in("floor_id", floors).is("deleted_at", null);
  return ((data ?? []) as Row[])
    .filter((s) => inRect(rs, String(s.floor_id), Number(s.pos_x) + Number(s.width) / 2, Number(s.pos_y) + Number(s.depth) / 2))
    .sort((a, b) => String(a.label ?? "").localeCompare(String(b.label ?? ""), "th"));
}

/**
 * วางกองกล่องใหม่ในโซน QC — หาที่ว่างแบบตาราง (ซ้าย→ขวา บน→ล่าง) ไม่ทับชั้นวาง/ของที่มีอยู่
 * ย้ายตำแหน่งทีหลังได้ที่คลัง 3D (จัดผัง) · คืน id กอง หรือ null ถ้าโซนเต็ม/ไม่มีโซน
 */
export async function createQcStack(admin: Admin, label: string, rects?: QcZoneRect[]): Promise<{ id: string; floor_id: string } | null> {
  const rs = rects ?? await qcZoneRects(admin);
  if (!rs.length) return null;
  const DEF_W = 1.2, DEF_D = 1, GAP = 0.3;
  for (const r of rs) {
    const [{ data: items }, { data: racks }] = await Promise.all([
      admin.from("erp_wh_floor_items").select("pos_x, pos_y, width, depth").eq("floor_id", r.floor_id).is("deleted_at", null),
      admin.from("erp_wh_racks").select("pos_x, pos_y, width, depth").eq("floor_id", r.floor_id).is("deleted_at", null),
    ]);
    const taken = [...((items ?? []) as Row[]), ...((racks ?? []) as Row[])].map((o) => ({ x: Number(o.pos_x), y: Number(o.pos_y), w: Number(o.width), d: Number(o.depth) }));
    const hit = (x: number, y: number) => taken.some((o) => x < o.x + o.w + 0.05 && x + DEF_W + 0.05 > o.x && y < o.y + o.d + 0.05 && y + DEF_D + 0.05 > o.y);
    for (let y = r.y + GAP; y + DEF_D <= r.y + r.d - GAP + 1e-6; y += DEF_D + GAP) {
      for (let x = r.x + GAP; x + DEF_W <= r.x + r.w - GAP + 1e-6; x += DEF_W + GAP) {
        if (hit(x, y)) continue;
        const row = { ...cleanItem({ kind: "box_stack", label, pos_x: x, pos_y: y } as Partial<WhFloorItem>), floor_id: r.floor_id };
        const { data, error } = await admin.from("erp_wh_floor_items").insert(row).select("id").single();
        if (error || !data) throw new Error("สร้างกองกล่องไม่ได้ ลองใหม่อีกครั้ง");
        return { id: String(data.id), floor_id: r.floor_id };
      }
    }
  }
  return null;
}
