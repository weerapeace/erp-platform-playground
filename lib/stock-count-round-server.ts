/**
 * ขั้นตอนรอบนับ — ฝั่งเซิร์ฟเวอร์ (⚠️ server เท่านั้น · ใช้ supabaseAdmin)
 *   loadWarehouseBins  ช่องทั้งหมดบนผังคลัง 3D ของแต่ละโซนสต็อก (ชั้นวาง/ตู้ที่ผูก warehouse_id · ตัวที่จอดไว้ที่พัก/ลบแล้ว ไม่นับ)
 *   notifyStaleCounts  รอบนับที่เปิดเกิน STALE_DAYS วัน → กระดิ่งกลาง (erp_notify · กฎ "stock.count_stale" + คนเปิดรอบ) วันละครั้ง
 *                      เรียกจากตัวตั้งเวลา /api/cron/stock-daily (ไม่เพิ่ม cron ใหม่)
 * กติกา pure อยู่ lib/stock-count-round.ts
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { floorBinIndex, type WhBuilding, type WhFloor, type WhFloorItem, type WhRack } from "@/lib/warehouse-layout";
import { ruleRecipients } from "@/lib/notify-recipients";
import { staleInfo, STALE_DAYS } from "@/lib/stock-count-round";

type Admin = ReturnType<typeof supabaseAdmin>;

/** โซนสต็อก → รหัสช่องทั้งหมด (ตัวใหญ่ · เรียงตามผัง: ตึก → ชั้น → ที่เก็บ → ระดับ → ช่อง) */
export async function loadWarehouseBins(admin: Admin, warehouseIds: string[]): Promise<Map<string, string[]>> {
  const want = new Set(warehouseIds.filter(Boolean));
  const out = new Map<string, string[]>();
  for (const w of want) out.set(w, []);
  if (!want.size) return out;
  const [b, f, r, it] = await Promise.all([
    admin.from("erp_wh_buildings").select("*").is("deleted_at", null).order("sort").order("code"),
    admin.from("erp_wh_floors").select("*").is("deleted_at", null).order("sort").order("name"),
    admin.from("erp_wh_racks").select("*").is("deleted_at", null).order("code"),
    admin.from("erp_wh_floor_items").select("*").is("deleted_at", null).order("created_at"),
  ]);
  const racks = ((r.data ?? []) as WhRack[]).filter((x) => !x.parked);
  const items = ((it.data ?? []) as (WhFloorItem & { parked?: boolean })[]).filter((x) => !x.parked);
  const tree = { racks, items };
  for (const building of (b.data ?? []) as WhBuilding[]) {
    for (const floor of ((f.data ?? []) as WhFloor[]).filter((x) => x.building_id === building.id)) {
      for (const [code, hit] of floorBinIndex(tree, building, floor)) {
        const wh = hit.holder.warehouse_id;
        if (wh && want.has(wh)) out.get(wh)!.push(code);
      }
    }
  }
  return out;
}

/** เตือนรอบค้าง (วันละครั้งต่อรอบ) — คืนจำนวนรอบที่เตือน */
export async function notifyStaleCounts(admin: Admin, now = Date.now()): Promise<{ rounds: number; sent: number }> {
  const { data } = await admin.from("erp_stock_counts").select("id, count_no, warehouse_id, actor, created_at, stale_notified_at").eq("status", "counting").eq("is_trial", false);   // รอบทดลองไม่เตือน
  const rows = ((data ?? []) as { id: string; count_no: string | null; warehouse_id: string | null; actor: string | null; created_at: string; stale_notified_at: string | null }[])
    .filter((c) => staleInfo(c.created_at, now).stale && (!c.stale_notified_at || now - Date.parse(c.stale_notified_at) > 20 * 3600_000));
  if (!rows.length) return { rounds: 0, sent: 0 };
  const { ids } = await ruleRecipients(admin, "stock.count_stale");
  const { data: whs } = await admin.from("erp_playground_warehouses").select("id, name, code").in("id", rows.map((c) => c.warehouse_id).filter(Boolean) as string[]);
  const whName = new Map(((whs ?? []) as { id: string; name: string | null; code: string }[]).map((w) => [w.id, w.name ?? w.code]));
  let sent = 0;
  for (const c of rows) {
    const to = new Set(ids);
    if (c.actor) {
      const { data: u } = await admin.from("user_profiles").select("id").eq("email", c.actor).maybeSingle();
      if ((u as { id?: string } | null)?.id) to.add((u as { id: string }).id);
    }
    if (!to.size) continue;
    const d = staleInfo(c.created_at, now).days;
    const { error } = await admin.rpc("erp_notify", {
      p_user_ids: [...to], p_event_type: "stock.count_stale",
      p_title: `รอบนับ ${c.count_no ?? ""} เปิดค้างมา ${d} วัน`,
      p_body: `คลัง ${whName.get(c.warehouse_id ?? "") ?? "—"} · เกิน ${STALE_DAYS} วันแล้ว — นับต่อให้จบ หรือยกเลิกรอบ (ยกเลิกไม่กระทบยอดสต๊อก เปิดกลับได้)`,
      p_link_url: `/inventory/count?count=${c.id}`, p_entity_type: "erp_stock_counts", p_entity_id: c.id, p_priority: "normal",
    });
    if (error) { console.error("[stock-count] notify stale:", error.message); continue; }
    sent += to.size;
    await admin.from("erp_stock_counts").update({ stale_notified_at: new Date(now).toISOString() }).eq("id", c.id);
  }
  return { rounds: rows.length, sent };
}
