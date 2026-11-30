/**
 * 🔎 ค้นหาสินค้าแม่ (Parent SKU) จากรหัส/ชื่อ ฝั่งเซิร์ฟเวอร์ — ของกลาง
 *   ใช้ที่: ผู้ช่วยสั่งงานผ่าน LINE (lib/voice-line-server) · ประตู Claude/Codex (app/api/mcp เครื่องมือ find_products)
 * กติกา: ทุกคำต้องเจอ (AND) ในรหัส/ชื่อไทย/ชื่ออังกฤษ/ชื่อ SKU · ข้ามสินค้าที่ปิดใช้ · รหัสตรงเป๊ะขึ้นก่อน
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";

type Admin = ReturnType<typeof supabaseAdmin>;
export type ParentHit = { id: string; code: string | null; name_th: string | null; name_en: string | null };

export async function searchParentSkus(admin: Admin, query: string, limit = 6, extraCols = ""): Promise<(ParentHit & Record<string, unknown>)[]> {
  const toks = query.split(/\s+/).map((x) => x.replace(/[,()*%]/g, "").trim()).filter(Boolean).slice(0, 6);
  if (!toks.length) return [];
  let q = admin.from("parent_skus_v2").select(`id, code, name_th, name_en${extraCols ? `, ${extraCols}` : ""}`).not("is_active", "is", false);
  for (const tok of toks) q = q.or(["code", "name_th", "name_en", "sku_name"].map((c) => `${c}.ilike.%${tok}%`).join(","));
  const { data, error } = await q.limit(Math.min(Math.max(limit, 1), 50));
  if (error) throw new Error("ค้นหาสินค้าไม่สำเร็จ");
  const exact = query.trim().toLowerCase();
  const isExact = (r: ParentHit) => Number(String(r.code ?? "").toLowerCase() === exact);
  return ((data ?? []) as unknown as (ParentHit & Record<string, unknown>)[]).sort((a, b) => isExact(b) - isExact(a));
}
