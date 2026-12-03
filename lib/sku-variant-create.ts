/**
 * สร้าง SKU ใต้ Parent (สี × ตัวเลือกที่ 2 เช่น ไซซ์) — ของกลางฝั่ง server
 *   ย้ายแกนมาจาก POST /api/skus/variant-matrix (2026-12-01) ให้ "จับคู่อัตโนมัติ" ใช้ตัวเดียวกัน (ไม่มีตัวสร้าง SKU ตัวที่ 2)
 *   รหัสที่มีอยู่แล้ว = ข้าม (คืน id เดิม) · รหัสซ้ำในรายการ = error · barcode = code · มิติ 2 → attribute_values.variant_option
 *   ไม่รู้ parent: ส่ง base_sku_id (SKU สีต้นแบบ) แทน → ใช้รุ่นของสีนั้น · สีไม่ได้ผูกรุ่น = หารุ่นจากรหัส (MPU21-01 → รุ่น MPU21) — 2026-12-03
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { writeAudit } from "@/lib/audit";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = SupabaseClient<any, any, any>;
export type VariantInRow = { code?: string; name_th?: string; color?: string; color_index?: number | string; dim2_value?: string; dim2_code?: string; list_price?: number | string | null; is_master?: boolean };
export type VariantCreateResult = { ok: boolean; created: number; skipped: string[]; skus: { id: string; code: string }[]; error: string | null };

/** รุ่น (parent) ของ SKU: ผูกไว้แล้วใช้ตัวนั้น · ไม่ได้ผูก = ตัดท้ายรหัสทีละท่อน (-01 / -XL) แล้วหารุ่นที่รหัสตรงกัน (ไม่สนตัวพิมพ์) */
export async function findParentForSku(admin: Admin, sku: { parent_sku_id?: string | null; code: string }): Promise<string | null> {
  if (sku.parent_sku_id) return sku.parent_sku_id;
  let code = sku.code.trim();
  for (let i = 0; i < 2; i++) {
    const cut = code.replace(/[-_][^-_]+$/, "");
    if (!cut || cut === code) break;
    code = cut;
    const pattern = code.split("").map((ch) => (ch === "%" || ch === "_" || ch === "\\" ? `\\${ch}` : ch)).join("");
    const { data } = await admin.from("parent_skus_v2").select("id, is_active").ilike("code", pattern).limit(3);
    const rows = (data ?? []) as { id: string; is_active: boolean | null }[];
    const active = rows.filter((r) => r.is_active !== false);
    if (active.length === 1) return active[0].id;   // ตรงรุ่นเดียวเท่านั้น (เจอหลายรุ่น = ไม่เดา)
    if (!active.length && rows.length === 1) return rows[0].id;
  }
  return null;
}

export async function createVariantSkus(admin: Admin, input: { parent_sku_id?: string | null; base_sku_id?: string | null; dimension2_name?: string; rows: VariantInRow[]; actor: { id: string | null; name: string | null }; via?: string; /** คัดลอกหน่วยนับจาก SKU ต้นแบบ (2026-12-03 — เดิม SKU ไซซ์ไม่มีหน่วย) */ copy?: { uom_id?: string | null; purchase_uom_id?: string | null } }): Promise<VariantCreateResult> {
  const fail = (error: string): VariantCreateResult => ({ ok: false, created: 0, skipped: [], skus: [], error });
  let parent_sku_id = (input.parent_sku_id ?? "").trim();
  if (!parent_sku_id && input.base_sku_id) {
    const { data: base } = await admin.from("skus_v2").select("id, code, parent_sku_id").eq("id", input.base_sku_id).maybeSingle();
    const b = base as { id: string; code: string; parent_sku_id: string | null } | null;
    if (!b) return fail("ไม่พบ SKU ต้นแบบ");
    parent_sku_id = (await findParentForSku(admin, b)) ?? "";
    if (!parent_sku_id) return fail(`${b.code}: ไม่อยู่ในรุ่น และหารุ่นจากรหัสไม่เจอ — ผูกสีนี้กับรุ่นที่หน้า SKU ก่อน`);
  }
  if (!parent_sku_id) return fail("ต้องระบุ parent_sku_id");
  const dim2Name = (input.dimension2_name ?? "").trim();
  const inRows = (input.rows ?? []).filter((r) => String(r.code ?? "").trim());
  if (inRows.length === 0) return fail("ยังไม่มีรายการให้สร้าง (กรอกรหัส)");
  const { data: parent } = await admin.from("parent_skus_v2").select("id").eq("id", parent_sku_id).maybeSingle();
  if (!parent) return fail("ไม่พบสินค้าแม่ (parent)");
  const codes = inRows.map((r) => String(r.code).trim());
  const dupInList = codes.find((c, i) => codes.indexOf(c) !== i);
  if (dupInList) return fail(`รหัส "${dupInList}" ซ้ำกันในรายการ`);

  // รหัสที่มีอยู่แล้วในระบบ → ข้าม (ทำให้กดซ้ำได้ปลอดภัย) · skus = id ของทุกรหัส (ตัวจับคู่สินค้าใช้จับคู่ต่อ)
  const { data: clash } = await admin.from("skus_v2").select("id, code").in("code", codes);
  const existingSkus = (clash ?? []) as { id: string; code: string }[];
  const existing = new Set(existingSkus.map((c) => c.code));
  const skipped = codes.filter((c) => existing.has(c));
  const toCreate = inRows.filter((r) => !existing.has(String(r.code).trim()));
  if (toCreate.length === 0) return { ok: true, created: 0, skipped, skus: existingSkus, error: null };

  const payload = toCreate.map((r) => {
    const code = String(r.code).trim();
    const color = (r.color ?? "").trim() || null;
    const dim2Value = (r.dim2_value ?? "").trim();
    const price = r.list_price == null || r.list_price === "" ? null : Number(r.list_price);
    const nameParts = [color, dim2Value].filter(Boolean);
    const attribute_values = dim2Value ? { variant_option: { name: dim2Name || "ตัวเลือก", value: dim2Value, code: (r.dim2_code ?? "").trim() || null } } : {};
    return {
      parent_sku_id, code, barcode: code,
      name_th: (r.name_th ?? "").trim() || (nameParts.length ? nameParts.join(" / ") : code),
      color, color_th: color,
      color_index: r.color_index == null || r.color_index === "" ? null : Number(r.color_index),
      list_price: price != null && Number.isFinite(price) ? price : null,
      attribute_values,
      // ตัวสี (master) = ไม่ขายตรง (sale_ok=false) · ตัวขาย = ขายได้
      is_active: true, sale_ok: !r.is_master, purchase_ok: true,
      ...(input.copy?.uom_id ? { uom_id: input.copy.uom_id } : {}),
      ...(input.copy?.purchase_uom_id ? { purchase_uom_id: input.copy.purchase_uom_id } : {}),
    };
  });
  const { data: inserted, error } = await admin.from("skus_v2").insert(payload).select("id, code");
  if (error) return fail(error.message);
  const ins = (inserted ?? []) as { id: string; code: string }[];
  await writeAudit(admin, { action: "create", entityType: "skus_v2", entityId: parent_sku_id, actorId: input.actor.id, actorName: input.actor.name, metadata: { via: input.via ?? "variant_matrix", dimension2: dim2Name, created: ins.length, skipped: skipped.length, codes: ins.map((s) => s.code) } });
  return { ok: true, created: ins.length, skipped, skus: [...ins, ...existingSkus], error: null };
}
