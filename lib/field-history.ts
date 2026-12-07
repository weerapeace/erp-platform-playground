/**
 * ค่าเก่าของช่องข้อความ (ประวัติเวอร์ชัน entity_field_history) — ตัวอ่านเบา ๆ ไม่ดึงโค้ดอื่น (ใช้ในไฟล์ที่หน้าเว็บก็ import ได้ เช่น lib/line-create-payload)
 * ตัวจด/ย้อนเวอร์ชันเต็มอยู่ที่ lib/record-versions
 * ใช้: เช็กว่าร่างเป็น "สำเนาค่าเก่า" ไหม (lib/listing-description) · พลาด = [] (ไม่ทำให้หน้าล้ม)
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { memoTtl } from "@/lib/server-memo";

type Admin = ReturnType<typeof supabaseAdmin>;

/** ค่าเก่าทุกเวอร์ชันที่เก็บไว้ของช่อง 1 ช่อง (ใหม่ก่อน · ≤20)
 *  จำในเครื่อง 60 วิ (lib/server-memo) — 4 ร้านตรวจสินค้าตัวเดียวกันพร้อมกันถามช่องเดิม → ถามจริงครั้งเดียว (เคยถาม ~116k ครั้ง/คืน)
 *  ใช้แค่เช็ก "ร่างเป็นสำเนาค่าเก่าไหม" ช้าไป 60 วิไม่กระทบ */
export async function loadFieldHistoryValues(admin: Admin, table: string, id: string, field: string): Promise<string[]> {
  try {
    const vals = await memoTtl(`efh:${table}:${id}:${field}`, 60_000, async () => {
      const { data, error } = await admin.from("entity_field_history").select("old_value").eq("entity_type", table).eq("entity_id", id).eq("field_key", field).eq("kind", "field")
        .order("changed_at", { ascending: false }).limit(20);
      if (error) throw error;   // พัง = ไม่จำ
      return ((data ?? []) as { old_value: unknown }[]).map((r) => (typeof r.old_value === "string" ? r.old_value : "")).filter((x) => x.trim());
    });
    return vals.slice();   // ของใช้ร่วม → คืนสำเนา
  } catch { return []; }
}
