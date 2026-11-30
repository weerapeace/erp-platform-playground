/**
 * 🔎 ค้นหาสินค้าแม่ (Parent SKU) จากรหัส/ชื่อ ฝั่งเซิร์ฟเวอร์ — ของกลาง
 *   ใช้ที่: ผู้ช่วยสั่งงานผ่าน LINE (lib/voice-line-server) · ประตู Claude/Codex (app/api/mcp เครื่องมือ find_products)
 * กติกา: ทุกคำต้องเจอ (AND) ในรหัส/ชื่อไทย/ชื่ออังกฤษ/ชื่อ SKU · ข้ามสินค้าที่ปิดใช้ · รหัสตรงเป๊ะขึ้นก่อน
 *   + พูดรหัสด้วยเสียง ("ทีทีเอ็มศูนย์ศูนย์สี่") → แปลงเป็นรหัสก่อนค้น (lib/voice-code) · ไม่เจอ → suggestParentCodes หารหัสใกล้เคียง
 *   + ค้นคำเดียว (หน้าตาเป็นรหัส) → ค้นรหัส SKU ลูกด้วย เจอแล้วคืนสินค้าแม่ + matched_sku (รายงาน Patty 2026-11-30: TTM002 เป็นลูกของ TTM004)
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { looksSpoken, nearestCodes, spokenToCode } from "@/lib/voice-code";

type Admin = ReturnType<typeof supabaseAdmin>;
export type ParentHit = { id: string; code: string | null; name_th: string | null; name_en: string | null; matched_sku?: string };

export async function searchParentSkus(admin: Admin, rawQuery: string, limit = 6, extraCols = ""): Promise<(ParentHit & Record<string, unknown>)[]> {
  const spoken = looksSpoken(rawQuery) ? spokenToCode(rawQuery) : null;
  const query = spoken ?? rawQuery;
  const toks = query.split(/\s+/).map((x) => x.replace(/[,()*%]/g, "").trim()).filter(Boolean).slice(0, 6);
  if (!toks.length) return [];
  let q = admin.from("parent_skus_v2").select(`id, code, name_th, name_en${extraCols ? `, ${extraCols}` : ""}`).not("is_active", "is", false);
  for (const tok of toks) q = q.or(["code", "name_th", "name_en", "sku_name"].map((c) => `${c}.ilike.%${tok}%`).join(","));
  const { data, error } = await q.limit(Math.min(Math.max(limit, 1), 50));
  if (error) throw new Error("ค้นหาสินค้าไม่สำเร็จ");
  const exact = query.trim().toLowerCase();
  const isExact = (r: ParentHit) => Number(String(r.code ?? "").toLowerCase() === exact);
  const rows = ((data ?? []) as unknown as (ParentHit & Record<string, unknown>)[]).sort((a, b) => isExact(b) - isExact(a));

  // รหัส SKU ลูก → สินค้าแม่ (เฉพาะคำเดียวที่มีตัวเลข = น่าจะเป็นรหัส)
  if (toks.length === 1 && /[0-9]/.test(toks[0]) && rows.length < limit) {
    const { data: kids } = await admin.from("skus_v2").select("code, parent_sku_id").ilike("code", `%${toks[0]}%`).not("parent_sku_id", "is", null).limit(20);
    const firstCode = new Map<string, string>();
    for (const k of (kids ?? []) as { code: string | null; parent_sku_id: string | null }[]) {
      if (!k.parent_sku_id || rows.some((r) => r.id === k.parent_sku_id)) continue;
      const isExactKid = String(k.code ?? "").toLowerCase() === exact;
      if (!firstCode.has(k.parent_sku_id) || isExactKid) firstCode.set(k.parent_sku_id, k.code ?? "");
    }
    const ids = [...firstCode.keys()].slice(0, Math.max(limit - rows.length, 0));
    if (ids.length) {
      const { data: parents } = await admin.from("parent_skus_v2").select(`id, code, name_th, name_en${extraCols ? `, ${extraCols}` : ""}`).in("id", ids).not("is_active", "is", false);
      for (const p of (parents ?? []) as unknown as (ParentHit & Record<string, unknown>)[]) rows.push({ ...p, matched_sku: firstCode.get(p.id) });
    }
  }
  return rows;
}

/**
 * รหัสสินค้าที่ใกล้เคียงกับที่ได้ยิน (ค้นไม่เจอ) — เช่น ได้ยิน "TDM002" → TTM002 (SKU ลูกของ TTM004)
 * หาจากรหัสสินค้าแม่ + SKU ลูกที่ขึ้นต้นตัวอักษรใกล้กัน แล้ววัดความต่างของรหัส (ต่างไม่เกิน 2 ตัว)
 */
export async function suggestParentCodes(admin: Admin, heard: string, max = 3): Promise<string[]> {
  const code = (looksSpoken(heard) ? spokenToCode(heard) : heard.trim().toUpperCase().replace(/\s+/g, "")) ?? "";
  if (code.length < 3 || !/[0-9]/.test(code)) return [];
  const letters = (/^[A-Z]+/.exec(code)?.[0] ?? "").slice(0, 1);
  const pat = letters ? `${letters}%` : "%";
  const [{ data: p }, { data: k }] = await Promise.all([
    admin.from("parent_skus_v2").select("code").ilike("code", pat).not("is_active", "is", false).limit(3000),
    admin.from("skus_v2").select("code").ilike("code", pat).not("parent_sku_id", "is", null).limit(3000),
  ]);
  const codes = [...((p ?? []) as { code: string | null }[]), ...((k ?? []) as { code: string | null }[])].map((r) => r.code ?? "").filter(Boolean);
  return nearestCodes(code, codes, max, 2);
}
