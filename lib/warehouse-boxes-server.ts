/**
 * กล่องในคลัง 3D (erp_wh_boxes) — ตัวช่วยฝั่ง server ที่ใช้ร่วมกัน
 *   ย้ายมาจาก app/api/inventory/layout/route.ts (2026-12-20 · โค้ดเดิมไม่เปลี่ยน) เพื่อให้โหมดกล่อง QC ใช้กติกาเดียวกัน
 *   ใช้โดย: /api/inventory/layout (จัดผัง · สิทธิ์ stock.layout_edit) · /api/qc-warehouse/boxes (โหมดจัดการสถานะ QC · สิทธิ์ qc.move)
 *   กติกา: ที่วาง (กอง/ช่อง) ต้องยังอยู่ · กล่องใหม่/ย้ายมา = วางบนสุด · หยิบออก = กองยุบลงเอง · สูงสุด 50 ใบต่อที่
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { isUuid } from "@/lib/warehouse-layout";

type Admin = ReturnType<typeof supabaseAdmin>;
type Row = Record<string, unknown>;

export const BOXES_TABLE = "erp_wh_boxes";
const ITEMS_TABLE = "erp_wh_floor_items";
const RACKS_TABLE = "erp_wh_racks";

/** error ที่ส่งข้อความภาษาคนกลับหน้าเว็บได้ */
export class BoxBad extends Error { constructor(msg: string, public status = 400) { super(msg); } }

export type BoxPlace = { floor_id: string; stack_id: string | null; rack_id: string | null; level: number | null; bin: number | null };

export async function checkPlace(admin: Admin, v: Row): Promise<BoxPlace> {
  if (isUuid(v.stack_id)) {
    const { data } = await admin.from(ITEMS_TABLE).select("id, floor_id, kind, deleted_at").eq("id", v.stack_id).maybeSingle();
    if (!data || data.deleted_at) throw new BoxBad("ไม่พบกองนี้ (อาจถูกลบไปแล้ว) — รีเฟรชหน้าแล้วลองใหม่", 404);
    if (data.kind !== "box_stack") throw new BoxBad("วางกล่องได้เฉพาะบนกองกล่อง");
    return { floor_id: String(data.floor_id), stack_id: String(data.id), rack_id: null, level: null, bin: null };
  }
  if (isUuid(v.rack_id)) {
    const { data } = await admin.from(RACKS_TABLE).select("id, floor_id, levels, bins, deleted_at").eq("id", v.rack_id).maybeSingle();
    if (!data || data.deleted_at) throw new BoxBad("ไม่พบชั้นวางนี้ (อาจถูกลบไปแล้ว)", 404);
    const level = Math.round(Number(v.level)), bin = Math.round(Number(v.bin));
    if (!(level >= 1 && level <= Number(data.levels) && bin >= 1 && bin <= Number(data.bins))) throw new BoxBad("ไม่มีช่องนี้ในชั้นวาง");
    return { floor_id: String(data.floor_id), stack_id: null, rack_id: String(data.id), level, bin };
  }
  throw new BoxBad("ยังไม่ได้เลือกที่วางกล่อง");
}
function placeQuery(admin: Admin, pl: BoxPlace) {
  let q = admin.from(BOXES_TABLE).select("id, layer").is("deleted_at", null);
  q = pl.stack_id ? q.eq("stack_id", pl.stack_id) : q.eq("rack_id", pl.rack_id as string).eq("level", pl.level as number).eq("bin", pl.bin as number);
  return q;
}
export async function topLayer(admin: Admin, pl: BoxPlace, exceptId?: string): Promise<number> {
  const { data } = await placeQuery(admin, pl);
  const list = ((data ?? []) as Row[]).filter((x) => x.id !== exceptId);
  if (list.length >= 50) throw new BoxBad("ที่นี้ซ้อนกล่องเต็มแล้ว (สูงสุด 50 ใบ)");
  return list.reduce((m, x) => Math.max(m, Number(x.layer)), 0) + 1;
}
/** ยุบกอง: เรียงชั้นใหม่ 1..n (หยิบกล่องกลางกองออก = กล่องบนเลื่อนลงมาเอง) */
export async function compact(admin: Admin, pl: BoxPlace) {
  const { data } = await placeQuery(admin, pl).order("layer");
  const list = (data ?? []) as Row[];
  for (let i = 0; i < list.length; i++) if (Number(list[i].layer) !== i + 1) await admin.from(BOXES_TABLE).update({ layer: i + 1 }).eq("id", list[i].id);
}
export const placeOf = (b: Row): BoxPlace => ({ floor_id: String(b.floor_id), stack_id: (b.stack_id as string) ?? null, rack_id: (b.rack_id as string) ?? null, level: (b.level as number) ?? null, bin: (b.bin as number) ?? null });
