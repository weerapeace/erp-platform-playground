/**
 * Master Data v2 — Generic CRUD API (list + create)
 *
 * GET  /api/master-v2/<entity>?search=&include_inactive=true&limit=200
 * POST /api/master-v2/<entity>     body = { ...fields, actor }
 *
 * รองรับ:
 *   parent-skus → parent_skus_v2 (join brands + collections)
 *   skus        → skus_v2        (join parent_skus_v2)
 *   partners    → partners_v2
 */

import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAudit } from "@/lib/audit";
import { missingOnCreate } from "@/lib/create-required";
import { guardApi } from "@/lib/api-auth";
import { timeRoute } from "@/lib/api-timing";
import { getFieldAccess, stripHidden, stripReadonly } from "@/lib/field-permissions";
import { hasSecretFields, keepSecretsOnWrite, maskSecretRows } from "@/lib/settings-secrets";
import { buildEntryModeEvaluator, entryModeColumns, loadEntryModeContext } from "@/lib/entry-modes-server";
import { isModeIncomplete } from "@/lib/entry-modes";
import { flattenTranslations, foldTranslationPatch, hasI18nKeys } from "@/lib/record-translations";

// อ่าน/เขียนสดเสมอ — ข้อมูล master + module config เปลี่ยน runtime, ห้าม cache
export const dynamic = "force-dynamic";
export const revalidate = 0;

// ---- Entity config ----

type EntityConfig = {
  table:         string;
  /** Columns ใช้กับ detail/POST/PATCH — '*' ทุก field (รวม html/jsonb ใหญ่) */
  selectColumns: string;
  /**
   * F10a: Columns สำหรับ list view — เล็ก ไม่มี html/text ใหญ่
   * ถ้าไม่ระบุ → fallback ใช้ selectColumns
   * ใช้กับ GET list เพื่อกัน JSON truncate (Workers payload limit)
   */
  listColumns?:  string;
  searchColumns: string[];
  /** ค่า default ตอน insert ที่ไม่ได้รับจาก body */
  defaults?:     Record<string, unknown>;
  /** field ที่ใช้เป็น soft-delete (set false = archived) */
  softDeleteColumn?: string;
  /** map response row → flat ตามที่ frontend คาดหวัง (resolve nested join) */
  postProcess?:  (row: Record<string, unknown>) => Record<string, unknown>;
  /**
   * Generic relation resolve — สำหรับโมดูลที่ไม่ได้ hardcode join
   * อ่านจาก Field Registry (ui_field_type=relation) แล้วแปลง FK id → ชื่อ ตอน GET
   * โดยดึงเฉพาะ id ที่อยู่ในหน้านั้น (.in) → scale ได้แม้ตารางปลายทางใหญ่
   */
  relationResolves?: RelationResolve[];
  /**
   * คอลัมน์ที่ใช้เรียงลำดับเริ่มต้น (ตอนไม่มี sort_by)
   * generic module จะตรวจอัตโนมัติว่ามี updated_at / created_at ไหม ไม่งั้น fallback 'id'
   * → กัน query error เมื่อตารางไม่มี updated_at
   */
  orderColumn?: string;
};

type RelationResolve = {
  column:       string;        // FK column บนตารางนี้ เช่น item_sku_id
  targetTable:  string;        // ตารางปลายทาง เช่น skus_v2
  labelField:   string;        // field หลักที่จะโชว์ เช่น code
  secondaryField: string | null; // field รองโชว์ตัวเล็ก เช่น name_th
  labelKey:     string;        // key ผลลัพธ์ เช่น item_sku_label
  secondaryKey: string;        // เช่น item_sku_secondary
};

const SAFE_IDENT = /^[a-z_][a-z0-9_]*$/i;

/** แปลง error จากฐานข้อมูลให้เป็นภาษาคน (ของกลาง — ใช้ทั้ง update/delete/import) */
export function friendlyDbError(msg: string, lang: Lang = "th"): string {
  const tr = langT(lang);
  // คอลัมน์ที่ DB คำนวณเอง — โค้ดใหม่ตัดออกให้แล้ว (stripGenerated)
  // ถ้ายังเห็นข้อความนี้ แปลว่าเป็นโค้ดตัวเก่าที่ค้างอยู่ในเบราว์เซอร์/เซิร์ฟเวอร์
  if (/non-DEFAULT value into column/i.test(msg)) {
    const col = generatedColFromError(msg);
    return tr(`ช่อง "${col ?? "บางช่อง"}" ระบบคำนวณให้เองอัตโนมัติ กรอกหรือก๊อปค่าเข้าไปไม่ได้ — กด Ctrl+Shift+R แล้วลองใหม่อีกครั้ง`, `The field "${col ?? "(some field)"}" is calculated by the system and cannot be typed in — press Ctrl+Shift+R and try again`);
  }
  if (/partners_v2_at_least_one_role/i.test(msg))
    return tr("คู่ค้าต้องเป็น 'ลูกค้า' หรือ 'ผู้จำหน่าย' อย่างน้อย 1 อย่าง — ปิดทั้งสองพร้อมกันไม่ได้", "A partner must be a customer, a supplier or both — both cannot be off");
  if (/foreign key|violates foreign key|still referenced|23503/i.test(msg))
    return tr("ทำรายการไม่ได้ เพราะมีข้อมูลอื่นอ้างถึงรายการนี้อยู่ (เช่น ถูกใช้ในเอกสาร)", "This cannot be done because other data uses this item (for example, a document)");
  if (/duplicate key|unique constraint|23505/i.test(msg))
    return tr("ข้อมูลซ้ำ — มีค่าที่ต้องไม่ซ้ำกันอยู่แล้วในระบบ", "Duplicate data — a value that must be unique already exists");
  if (/not-null|null value in column|23502/i.test(msg)) {
    // บอกชื่อช่องที่ขาดไปด้วย ไม่งั้นผู้ใช้ไม่รู้ว่าต้องกรอกอะไร (เคสจริง: บริษัทลืมกรอก "รหัส")
    const col = msg.match(/null value in column "([^"]+)"/i)?.[1];
    return col
      ? tr(`ยังไม่ได้กรอกช่องที่จำเป็น: "${col}" — กรุณากรอกให้ครบแล้วบันทึกใหม่`, `A required field is empty: "${col}" — fill it in and save again`)
      : tr("มีช่องที่จำเป็นถูกเว้นว่าง — กรุณากรอกให้ครบ", "A required field is empty — please fill it in");
  }
  if (/check constraint/i.test(msg))
    return tr("ค่าที่กรอกไม่ผ่านเงื่อนไขของระบบ (ละเมิดกฎข้อมูล) — กรุณาตรวจสอบค่าอีกครั้ง", "The value does not meet the system's rules — please check it again");
  return msg;
}

/**
 * คอลัมน์ที่ฐานข้อมูล "คำนวณให้เอง" (GENERATED ALWAYS) — ส่งค่าไปด้วยแล้ว Postgres จะปฏิเสธทั้งคำสั่ง
 * (เคสจริง: ก๊อป SKU แล้วเด้ง 'cannot insert a non-DEFAULT value into column "color_platform_th"')
 * ของกลาง: ตัดออกทุกครั้งก่อน insert/update ทุกโมดูล
 */
// รายชื่อคอลัมน์ย้ายไปของกลาง lib/generated-columns (หน้าจอใช้ร่วมได้) — คง export ชื่อเดิมไว้ให้ไฟล์ที่ import อยู่
import { stripGenerated } from "@/lib/generated-columns";
import { langT } from "@/lib/lang-server";
import type { Lang } from "@/lib/lang";
export { stripGenerated };

/**
 * เผื่อมีคอลัมน์คำนวณตัวใหม่ที่ยังไม่อยู่ในรายการข้างบน — อ่านชื่อคอลัมน์จากข้อความ error
 * แล้วให้ผู้เรียกลองใหม่โดยตัดคอลัมน์นั้นทิ้ง (กันงานพังเพราะ schema เปลี่ยน)
 */
export function generatedColFromError(msg: string): string | null {
  const m = /non-DEFAULT value into column "([^"]+)"/i.exec(msg ?? "");
  return m ? m[1] : null;
}

/** ดึงชื่อฟิลด์+ค่าที่ซ้ำจาก error 23505 ของ Postgres (ให้ client ไฮไลต์ฟิลด์ + หารายการที่ซ้ำ) */
export function parseDupError(err: { message?: string | null; details?: string | null } | null | undefined): { field: string; value: string } | null {
  if (!err) return null;
  const text = `${err.details ?? ""} ${err.message ?? ""}`;
  if (!/duplicate key|unique constraint|23505/i.test(text)) return null;
  // เช่น "Key (code)=(JEAN08) already exists" · index แบบไม่สนตัวพิมพ์: "Key (upper(btrim(code)))=(MGN194-01)" → ช่อง code
  const m = /Key \((.+?)\)=\(([^)]*)\)/i.exec(text);
  if (!m) return null;
  const first = m[1].split(",")[0].trim();
  const field = /([a-z_][a-z0-9_]*)\)*$/i.exec(first)?.[1] ?? first;
  return { field, value: m[2] };
}

export type ColFilter =
  | { type: "text"; value: string }
  | { type: "number"; min: string; max: string }
  | { type: "select"; selected: string[] }
  | { type: "boolean"; value: "true" | "false" };

/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * ใส่เงื่อนไข soft-delete + ค้นหาหลายคำ + column filters ลงใน query
 * ของกลาง — ใช้ทั้ง list GET และ bulk-update เพื่อให้ "แถวที่กระทบ" ตรงกับที่แสดงเป๊ะ
 */
export function applyListFilters(q: any, opts: {
  searchColumns: string[];
  search: string;
  colFilters: Record<string, ColFilter>;
  softDeleteColumn?: string;
  includeInactive: boolean;
}): any {
  if (opts.softDeleteColumn && !opts.includeInactive) q = q.eq(opts.softDeleteColumn, true);
  const search = (opts.search ?? "").trim();
  if (search && opts.searchColumns.length > 0) {
    const tokens = search.split(/\s+/).map((t) => t.replace(/[,()*]/g, "").trim()).filter(Boolean).slice(0, 6);
    if (tokens.length === 0) q = q.or(opts.searchColumns.map((c) => `${c}.ilike.%${search}%`).join(","));
    else for (const tok of tokens) q = q.or(opts.searchColumns.map((c) => `${c}.ilike.%${tok}%`).join(","));
  }
  for (const [col, f] of Object.entries(opts.colFilters)) {
    if (!SAFE_IDENT.test(col)) continue;
    if (f.type === "text" && f.value) {
      if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(f.value)) q = q.eq(col, f.value);
      else q = q.ilike(col, `%${f.value}%`);
    } else if (f.type === "number") {
      if (f.min !== "" && f.min != null) q = q.gte(col, Number(f.min));
      if (f.max !== "" && f.max != null) q = q.lte(col, Number(f.max));
    } else if (f.type === "select" && Array.isArray(f.selected) && f.selected.length > 0) {
      q = q.in(col, f.selected);
    } else if (f.type === "boolean" && (f.value === "true" || f.value === "false")) {
      q = q.eq(col, f.value === "true");
    }
  }
  return q;
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/**
 * แปลง FK id → ชื่อ สำหรับ relation fields (ของกลาง) — ใช้ทั้ง list + detail
 * ดึงเฉพาะ id ที่ปรากฏใน rows (distinct) จึงเบาแม้ตารางปลายทางมีหลายหมื่นแถว
 */
export async function resolveRelationLabels(
  supabase: ReturnType<typeof supabaseFromRequest>,
  cfg: EntityConfig,
  rows: Record<string, unknown>[],
): Promise<Record<string, unknown>[]> {
  if (!cfg.relationResolves?.length || rows.length === 0) return rows;
  const valid = cfg.relationResolves.filter(
    (rr) => SAFE_IDENT.test(rr.targetTable) && SAFE_IDENT.test(rr.labelField) && (!rr.secondaryField || SAFE_IDENT.test(rr.secondaryField)),
  );
  if (valid.length === 0) return rows;

  // ดึง label ของทุก relation พร้อมกัน (parallel) — ลด wall-clock เมื่อมีหลาย relation
  // เก็บเฉพาะ id ของแถวที่ "ยังไม่มี label" (เคารพ postProcess ที่ resolve ไว้แล้ว เช่น parent/partner/uom)
  const maps = await Promise.all(valid.map(async (rr) => {
    const ids = [...new Set(rows.filter((r) => r[rr.column] != null && r[rr.labelKey] == null).map((r) => String(r[rr.column])))];
    if (ids.length === 0) return { rr, map: null as Map<string, Record<string, unknown>> | null };
    const sel = rr.secondaryField ? `id, ${rr.labelField}, ${rr.secondaryField}` : `id, ${rr.labelField}`;
    const { data: td } = await supabase.from(rr.targetTable).select(sel).in("id", ids);
    const map = new Map<string, Record<string, unknown>>();
    (td ?? []).forEach((t) => { const o = t as unknown as Record<string, unknown>; map.set(String(o.id), o); });
    return { rr, map };
  }));

  // เติม label ในรอบเดียว (one pass)
  return rows.map((r) => {
    let o = r;
    for (const { rr, map } of maps) {
      if (!map) continue;
      const id = r[rr.column];
      if (id == null) continue;
      const t = map.get(String(id));
      if (!t) continue;
      o = { ...o, [rr.labelKey]: t[rr.labelField], ...(rr.secondaryField ? { [rr.secondaryKey]: t[rr.secondaryField] } : {}) };
    }
    return o;
  });
}

/**
 * Helper: flatten Supabase nested join (returns array or object) → single value
 */
const pickField = (k: string) => (j: unknown): string | null => {
  if (!j) return null;
  const obj = (Array.isArray(j) ? j[0] : j) as Record<string, unknown> | undefined;
  return (obj?.[k] as string) ?? null;
};

/**
 * Generic helper: สำหรับแต่ละ relation_join key ใน config — flatten เป็น `${base}_label`
 */
function flattenRelations(
  r: Record<string, unknown>,
  joins: Array<{ alias: string; labelField: string; resultKey: string; secondaryField?: string; secondaryKey?: string }>
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...r };
  for (const j of joins) {
    out[j.resultKey] = pickField(j.labelField)(r[j.alias]);
    if (j.secondaryField && j.secondaryKey) {
      out[j.secondaryKey] = pickField(j.secondaryField)(r[j.alias]);
    }
    out[j.alias] = undefined;  // clean up nested
  }
  return out;
}

export const ENTITIES: Record<string, EntityConfig> = {
  "parent-skus": {
    // ใช้ * เพื่อให้ get ทุก column (รวม field ใหม่ที่ admin sync มา) + JOIN labels
    table: "parent_skus_v2",
    selectColumns: `*,
                    brands ( name ),
                    collections ( name ),
                    product_categories ( name ),
                    parcel_sizes ( name, size_text ),
                    special_descriptions ( name ),
                    size_descriptions ( name ),
                    platform_central_categories ( name )`,
    // F19: list view — ตัด JOIN เหลือแค่ brands + collections (2 ตัวที่โชว์จริง)
    // relation อื่น (category/parcel/special/size/platform) แสดงเป็น id ใน list อยู่แล้ว
    // → label ครบเฉพาะตอนเปิด detail drawer (GET /[id] ใช้ selectColumns เต็ม)
    // ตัด 5 JOINs = Supabase query เบาลงมาก + parse เร็วขึ้น → กัน Worker 1102
    listColumns: `id, code, name_th, name_en, sku_name, product_family,
                  brand_id, collection_id, category_id, parcel_size_id,
                  special_description_id, size_description_id, platform_category_id,
                  cover_image_r2_key, is_active,
                  brands ( name ), collections ( name ), product_categories ( name )`,
    searchColumns: ["code", "name_th", "name_en", "sku_name"],
    softDeleteColumn: "is_active",
    defaults: { product_family: "general", is_active: true, attribute_values: {} },
    postProcess: (r) => flattenRelations(r, [
      { alias: "brands",               labelField: "name", resultKey: "brand_label" },
      { alias: "collections",          labelField: "name", resultKey: "collection_label" },
      { alias: "product_categories",   labelField: "name", resultKey: "category_label" },
      { alias: "parcel_sizes",         labelField: "name", resultKey: "parcel_size_label", secondaryField: "size_text", secondaryKey: "parcel_size_size_text" },
      { alias: "special_descriptions", labelField: "name", resultKey: "special_description_label" },
      { alias: "size_descriptions",    labelField: "name", resultKey: "size_description_label" },
      { alias: "platform_central_categories", labelField: "name", resultKey: "platform_category_label" },
    ]),
  },
  skus: {
    table: "skus_v2",
    selectColumns: `*,
                    parent_skus_v2 ( code, name_th ),
                    partners_v2!seller_partner_id ( name_th, code ),
                    uom:uoms!uom_id ( name ),
                    purchase_uom:uoms!purchase_uom_id ( name )`,
    listColumns: `id, code, name_th, barcode, parent_sku_id, seller_partner_id,
                  uom_id, purchase_uom_id, list_price, standard_price, fake_price, rmb_cost,
                  is_active, sale_ok, purchase_ok, color, cover_image_r2_key, product_group,
                  parent_skus_v2 ( code, name_th ),
                  partners_v2!seller_partner_id ( name_th, code ),
                  uom:uoms!uom_id ( name ),
                  purchase_uom:uoms!purchase_uom_id ( name )`,
    searchColumns: ["code", "name_th", "barcode"],
    softDeleteColumn: "is_active",
    defaults: { is_active: true, sale_ok: true, purchase_ok: true, attribute_values: {} },
    postProcess: (r) => flattenRelations(r, [
      { alias: "parent_skus_v2", labelField: "code", resultKey: "parent_sku_label", secondaryField: "name_th", secondaryKey: "parent_sku_name_th" },
      { alias: "partners_v2",    labelField: "name_th", resultKey: "seller_partner_label", secondaryField: "code", secondaryKey: "seller_partner_code" },
      { alias: "uom",            labelField: "name", resultKey: "uom_label" },
      { alias: "purchase_uom",   labelField: "name", resultKey: "purchase_uom_label" },
    ]),
  },
  partners: {
    table: "partners_v2",
    selectColumns: `*`,
    // F29: ลบ listColumns เก่า (ตัด field) → ใช้ * (partners เล็ก 262 rows) → ได้ครบทุก field
    searchColumns: ["code", "name_th", "name_en", "phone", "email", "tax_id"],
    softDeleteColumn: "is_active",
    // is_customer/is_supplier ใส่ default false — ทะเบียน field ตั้ง 2 ช่องนี้เป็น "จำเป็น"
    // แต่ค่าบูลีน false ก็เป็นคำตอบที่ถูกต้อง (ไม่ใช่ช่องว่าง) พอ caller ไม่ส่งมา
    // เลยติด "กรอกข้อมูลไม่ครบ: is_customer" ทั้งที่ตั้งใจสร้างผู้จำหน่ายอย่างเดียว
    // กฎจริง "ต้องเป็นลูกค้าหรือผู้จำหน่ายอย่างน้อย 1" มี CHECK constraint คุมอยู่แล้ว
    // (partners_v2_at_least_one_role) และ friendlyDbError แปลเป็นภาษาคนให้แล้ว
    defaults: { is_active: true, is_company: true, is_customer: false, is_supplier: false, country: "TH", tax_branch: "00000" },
  },
  // LR3: Logic Registry — ทะเบียนกฎธุรกิจ (จาก LOGIC_MEMORY_SIMPLE.md, 146 rules)
  logic: {
    table: "erp_logic_registry",
    selectColumns: `*`,
    searchColumns: ["logic_id", "short_name", "plain_language", "related_modules"],
    softDeleteColumn: "is_active",
    defaults: { logic_status: "approved", impl_status: "not_started", is_active: true },
  },
  // Phase 2: Material/UoM foundation (ของกลางสำหรับ BOM)
  "material-slots": {
    table: "material_slots",
    selectColumns: `*`,
    searchColumns: ["slot_code", "name_th", "name_en"],
    softDeleteColumn: "is_active",
    defaults: { resolve_method: "manual_select", sort_order: 100, is_active: true },
  },
  "material-families": {
    table: "material_families",
    selectColumns: `*`,
    searchColumns: ["family_code", "name_th", "name_en", "material_type"],
    softDeleteColumn: "is_active",
    defaults: { is_active: true },
  },
  "uom-conversions": {
    table: "uom_conversions",
    selectColumns: `*`,
    searchColumns: ["from_uom", "to_uom"],
    softDeleteColumn: "is_active",
    defaults: { factor: 1, is_active: true },
  },
  // หมายเหตุ: entity "uoms" มีอยู่แล้วด้านบน (บรรทัด ~161)

  // ===== Phase 2–9 skeleton (big-picture) — generic master tables =====
  "supplier-items":        { table: "supplier_items",          selectColumns: `*`, searchColumns: ["supplier_partner","item_sku","supplier_sku"], softDeleteColumn: "is_active", defaults: { is_active: true } },
  "customer-products":     { table: "customer_products",       selectColumns: `*`, searchColumns: ["customer_partner","internal_sku","customer_sku","product_name"], softDeleteColumn: "is_active", defaults: { is_active: true } },
  "marketplace-skus":      { table: "marketplace_sku_mappings",selectColumns: `*`, searchColumns: ["marketplace_sku","internal_sku","listing_name"], softDeleteColumn: "is_active", defaults: { is_active: true } },
  "stock-locations":       { table: "stock_locations",         selectColumns: `*`, searchColumns: ["code","name","warehouse"], softDeleteColumn: "is_active", defaults: { is_active: true } },
  "stock-lots":            { table: "stock_lots",              selectColumns: `*`, searchColumns: ["lot_code","item_sku","supplier"], softDeleteColumn: "is_active", defaults: { is_active: true } },
  "stock-lpns":            { table: "stock_lpns",              selectColumns: `*`, searchColumns: ["lpn_code","item_sku","lot_code","location_code"], softDeleteColumn: "is_active", defaults: { is_active: true } },
  "stock-counts":          { table: "stock_count_sessions",    selectColumns: `*`, searchColumns: ["session_code","warehouse"], softDeleteColumn: "is_active", defaults: { is_active: true } },
  "stock-adjustments":     { table: "stock_adjustments",       selectColumns: `*`, searchColumns: ["adj_code","item_sku","reason"], softDeleteColumn: "is_active", defaults: { is_active: true } },
  "bom-headers":           { table: "bom_headers",             selectColumns: `*`, searchColumns: ["bom_code","product_sku"], softDeleteColumn: "is_active", defaults: { is_active: true, status: "draft" } },
  "bom-lines":             { table: "bom_lines",               selectColumns: `*`, searchColumns: ["bom_code","slot_code","component_sku"], softDeleteColumn: "is_active", defaults: { is_active: true } },
  "quotations":            { table: "quotations",              selectColumns: `*`, searchColumns: ["quote_no","customer"], softDeleteColumn: "is_active", defaults: { is_active: true, status: "draft" } },
  "sales-orders-v2":       { table: "sales_orders",            selectColumns: `*`, searchColumns: ["so_no","customer"], softDeleteColumn: "is_active", defaults: { is_active: true, status: "draft" } },
  "goods-receipts":        { table: "goods_receipts",          selectColumns: `*`, searchColumns: ["gr_no","supplier","po_no"], softDeleteColumn: "is_active", defaults: { is_active: true, status: "draft" } },
  "deliveries":            { table: "deliveries",              selectColumns: `*`, searchColumns: ["do_no","customer","so_no"], softDeleteColumn: "is_active", defaults: { is_active: true, status: "draft" } },
  "material-requirements": { table: "material_requirements",   selectColumns: `*`, searchColumns: ["item_sku","source_doc"], softDeleteColumn: "is_active", defaults: { is_active: true, status: "open" } },
  "manufacturing-orders":  { table: "manufacturing_orders",    selectColumns: `*`, searchColumns: ["mo_no","product_sku"], softDeleteColumn: "is_active", defaults: { is_active: true, status: "draft" } },
  "work-centers":          { table: "work_centers",            selectColumns: `*`, searchColumns: ["code","name"], softDeleteColumn: "is_active", defaults: { is_active: true } },
  "routings":              { table: "routings",                selectColumns: `*`, searchColumns: ["routing_code","product_sku"], softDeleteColumn: "is_active", defaults: { is_active: true, status: "draft" } },
  "production-jobs":       { table: "production_jobs",         selectColumns: `*`, searchColumns: ["job_code","mo_no","assigned_to"], softDeleteColumn: "is_active", defaults: { is_active: true, status: "pending" } },
  "pattern-versions":      { table: "pattern_versions",        selectColumns: `*`, searchColumns: ["pattern_code","product_sku"], softDeleteColumn: "is_active", defaults: { is_active: true, status: "draft" } },
  "cutting-jobs":          { table: "cutting_jobs",            selectColumns: `*`, searchColumns: ["cut_job_no","mo_no","material_sku"], softDeleteColumn: "is_active", defaults: { is_active: true, status: "pending" } },
  "qc-inspections":        { table: "qc_inspections",          selectColumns: `*`, searchColumns: ["qc_no","source_doc","inspector"], softDeleteColumn: "is_active", defaults: { is_active: true } },
  "defect-logs":           { table: "defect_logs",             selectColumns: `*`, searchColumns: ["defect_no","source_job","defect_type"], softDeleteColumn: "is_active", defaults: { is_active: true } },
  "rework-jobs":           { table: "rework_jobs",             selectColumns: `*`, searchColumns: ["rework_no","source_defect","assigned_to"], softDeleteColumn: "is_active", defaults: { is_active: true, status: "pending" } },
  "task-templates":        { table: "task_templates",          selectColumns: `*`, searchColumns: ["task_code","name","applies_to"], softDeleteColumn: "is_active", defaults: { is_active: true } },
  // china-pay: ตารางตั้งค่า (menu_roles, line_config) — ไม่มีคอลัมน์ is_active
  "china-app-settings":    { table: "china_app_settings",       selectColumns: `*`, searchColumns: ["skey"], defaults: {} },
  brands: {
    table: "brands",
    selectColumns: `*, parent_brand:brands!parent_brand_id ( name )`,
    searchColumns: ["name", "slug"],
    softDeleteColumn: "is_active",
    defaults: { is_active: true },
    postProcess: (r) => flattenRelations(r, [
      { alias: "parent_brand", labelField: "name", resultKey: "parent_brand_label" },
    ]),
  },
  collections: {
    table: "collections",
    selectColumns: `*, brands ( name )`,
    searchColumns: ["name", "slug"],
    softDeleteColumn: "is_active",
    defaults: { is_active: true },
    postProcess: (r) => flattenRelations(r, [
      { alias: "brands", labelField: "name", resultKey: "brand_label" },
    ]),
  },

  // F10c: lookup tables (สำหรับ RelationPicker "+ create new")
  product_categories: {
    table: "product_categories",
    selectColumns: "*",
    searchColumns: ["name", "display_name"],
  },
  // กลุ่มแท็ก (Product Family Groups) — รองรับกลุ่มย่อยผ่าน parent_group_id
  // หมายเหตุ: ไม่ embed parent แบบ self-join (PostgREST ตีความ self-FK สลับข้าง) —
  // หน้าเพจประกอบ tree จาก parent_group_id ดิบเอง
  product_family_groups: {
    table: "product_family_groups",
    selectColumns: `*`,
    searchColumns: ["name"],
    softDeleteColumn: "is_active",
    defaults: { is_active: true, single_select: false, sort_order: 100 },
    orderColumn: "sort_order",
  },
  platform_categories: {
    table: "platform_categories",
    selectColumns: "*",
    searchColumns: ["name"],
    softDeleteColumn: "active",
    defaults: { active: true },
  },
  parcel_sizes: {
    table: "parcel_sizes",
    selectColumns: "*",
    searchColumns: ["name", "size_text"],
  },
  special_descriptions: {
    table: "special_descriptions",
    selectColumns: "*",
    searchColumns: ["name", "name_en", "description"],   // name_en = ชื่ออังกฤษ (2026-12-13)
  },
  size_descriptions: {
    table: "size_descriptions",
    selectColumns: "*",
    searchColumns: ["name", "name_en", "description"],
  },
  uoms: {
    table: "uoms",
    selectColumns: "*",
    searchColumns: ["name", "name_th", "name_en", "aliases", "display_name"],
    softDeleteColumn: "active",
    // หน่วยที่สร้างเองใน ERP (ไม่ได้ sync จาก Odoo) → ไม่มี odoo_id, sync_status = skipped (ต้องรัน migration ให้ odoo_id เป็น NULL ได้)
    defaults: { active: true, sync_status: "skipped" },
  },
};

/**
 * C2: resolve entity config — ถ้าไม่อยู่ใน ENTITIES (hardcode) ให้หาจาก erp_modules
 * → table ใหม่ที่สร้างจากเว็บใช้ API นี้ได้ทันทีโดยไม่ต้องแก้โค้ด
 */
// cache config ของ generic module ต่อ instance (ลดการยิง DB 2 ครั้ง/คำขอ → กิน CPU/เวลาน้อยลง = กัน 1102)
// TTL สั้น 20s — ถ้า admin เพิ่ม/แก้ field ใหม่ จะเห็นภายใน 20 วิ
const _entityCache = new Map<string, { cfg: EntityConfig; at: number }>();
const ENTITY_TTL = 20_000;
/** "ตาราง.คอลัมน์" ที่ขอเรียงแล้วตารางไม่มีคอลัมน์นั้น — จำในเครื่อง รอบหน้าเรียงค่าเริ่มต้นเลย ไม่ยิงคำถามพังซ้ำ */
const _missingSortCols = new Set<string>();

/** เลือกคอลัมน์เรียงลำดับที่ "มีจริง" ในตาราง — กัน query error เมื่อไม่มี updated_at */
async function pickOrderColumn(admin: ReturnType<typeof supabaseAdmin>, table: string): Promise<string> {
  for (const col of ["updated_at", "created_at"]) {
    const { error } = await admin.from(table).select(col).limit(1);
    if (!error) return col;
  }
  return "id"; // ทุกตารางมี id เสมอ
}

/** ตารางนี้มีคอลัมน์นี้จริงไหม — ตารางเก่าบางตัวไม่มี is_active (เช่น companies ใช้ status แทน) */
async function hasColumn(admin: ReturnType<typeof supabaseAdmin>, table: string, col: string): Promise<boolean> {
  const { error } = await admin.from(table).select(col).limit(1);
  return !error;
}

// อ่าน relation fields ของ "โมดูล" จากทะเบียน → RelationResolve[] (ของกลาง ใช้ได้ทั้ง hardcode + generic)
type FieldRow = { column_name: string | null; ui_field_type: string; relation_config: unknown };
function buildRelationResolves(flds: FieldRow[]): RelationResolve[] {
  return flds
    .filter((f) => f.ui_field_type === "relation" && f.column_name && (f.relation_config as Record<string, unknown>)?.target_table)
    .map((f) => {
      const rc = f.relation_config as Record<string, unknown>;
      const col = f.column_name as string;
      const base = col.endsWith("_id") ? col.slice(0, -3) : col;
      return {
        column: col,
        targetTable: String(rc.target_table),
        labelField: String(rc.target_label_field ?? "name"),
        secondaryField: rc.secondary_label_field ? String(rc.secondary_label_field) : null,
        labelKey: `${base}_label`,
        secondaryKey: `${base}_secondary`,
      };
    });
}

/** ฟิลด์บังคับของตาราง (จากทะเบียน field กลาง erp_module_fields.is_required) — ตรวจฝั่ง server ก่อนเขียน */
export async function requiredColumnsFor(admin: ReturnType<typeof supabaseAdmin>, table: string): Promise<string[]> {
  const { data: mod } = await admin.from("erp_modules").select("id").eq("table_name", table).maybeSingle();
  if (!mod) return [];
  const { data: flds } = await admin.from("erp_module_fields")
    .select("column_name").eq("module_id", mod.id).eq("is_active", true).eq("is_required", true);
  return ((flds ?? []) as { column_name: string | null }[]).map((f) => f.column_name).filter(Boolean) as string[];
}

/** ต่อ postProcess เดิม + แตกคอลัมน์ translations (ไม่มีคอลัมน์นี้ = ไม่ทำอะไร) */
const withTranslations = (pp?: (row: Record<string, unknown>) => Record<string, unknown>) =>
  (row: Record<string, unknown>) => flattenTranslations(pp ? pp(row) : row);

export async function resolveEntity(entity: string): Promise<EntityConfig | null> {
  const cached = _entityCache.get(entity);
  if (cached && Date.now() - cached.at < ENTITY_TTL) return cached.cfg;
  const admin = supabaseAdmin();

  // กัน key ใช้ขีดล่าง/ขีดกลางไม่ตรงกับที่ลงทะเบียน (เช่น task_templates ↔ task-templates)
  const alt = entity.includes("_") ? entity.replace(/_/g, "-") : entity.replace(/-/g, "_");

  // ---- hardcode entity: augment ด้วย relationResolves จากทะเบียน (universal) ----
  const hardKey = ENTITIES[entity] ? entity : (alt !== entity && ENTITIES[alt] ? alt : null);
  if (hardKey) {
    const base = ENTITIES[hardKey];
    const { data: mod } = await admin.from("erp_modules").select("id").eq("table_name", base.table).maybeSingle();
    let relationResolves: RelationResolve[] = [];
    if (mod) {
      const { data: flds } = await admin.from("erp_module_fields")
        .select("column_name, ui_field_type, relation_config").eq("module_id", mod.id).eq("is_active", true);
      relationResolves = buildRelationResolves((flds ?? []) as FieldRow[]);
    }
    // คำแปลภาษาอื่น (คอลัมน์ translations) → ช่องเสมือน i18n_<ภาษา>_<ช่อง> ให้ฟอร์ม/สูตรข้อความอ่านได้ (lib/record-translations)
    const cfg: EntityConfig = { ...base, relationResolves, postProcess: withTranslations(base.postProcess) };
    _entityCache.set(entity, { cfg, at: Date.now() });
    return cfg;
  }

  // ---- generic entity: สร้าง config จาก erp_modules (รองรับ key ขีดล่าง/ขีดกลาง) ----
  let { data: mod } = await admin.from("erp_modules").select("id, table_name").eq("module_key", entity).maybeSingle();
  if (!mod && alt !== entity) ({ data: mod } = await admin.from("erp_modules").select("id, table_name").eq("module_key", alt).maybeSingle());
  if (!mod) return null;
  const { data: flds } = await admin.from("erp_module_fields")
    .select("column_name, is_searchable, ui_field_type, relation_config").eq("module_id", mod.id).eq("is_active", true);
  const searchColumns = (flds ?? [])
    .filter((f) => f.is_searchable && f.column_name)
    .map((f) => f.column_name as string);
  const relationResolves = buildRelationResolves((flds ?? []) as FieldRow[]);
  const tableName = mod.table_name as string;
  const orderColumn = await pickOrderColumn(admin, tableName);
  // ตารางที่ "ไม่มี" คอลัมน์ is_active (เช่น companies ที่ใช้ status) ห้ามยัดค่านี้เข้าไป
  // ไม่งั้น list จะกรองด้วยคอลัมน์ที่ไม่มี และ create จะพังด้วย
  // "Could not find the 'is_active' column ... in the schema cache"
  const softDelete = await hasColumn(admin, tableName, "is_active");
  const cfg: EntityConfig = {
    table: tableName,
    selectColumns: "*",
    searchColumns: searchColumns.length ? searchColumns : ["name"],
    ...(softDelete ? { softDeleteColumn: "is_active", defaults: { is_active: true } } : {}),
    relationResolves,
    orderColumn,
    postProcess: withTranslations(undefined),
  };
  _entityCache.set(entity, { cfg, at: Date.now() });
  return cfg;
}

// ---- GET — list ----

async function _GET(
  request: NextRequest,
  { params }: { params: Promise<{ entity: string }> }
): Promise<NextResponse> {
  const { entity } = await params;
  // ตรวจสิทธิ์ก่อน — กันข้อมูล master หลุดให้คนที่ไม่ได้ล็อกอิน (เรียก URL ตรง ๆ)
  const denied = await guardApi(request, "products.view"); if (denied) return denied;
  const cfg = await resolveEntity(entity);
  if (!cfg) return NextResponse.json({ data: [], error: "entity ไม่รองรับ" }, { status: 400 });

  // perf: เริ่มคำนวณสิทธิ์ระดับฟิลด์ "ขนาน" กับการดึงข้อมูล (ไม่พึ่งข้อมูลแถว) — ลด wall-clock
  const fieldAccessP = getFieldAccess(request, supabaseAdmin(), cfg.table);

  const { searchParams } = new URL(request.url);
  const search = (searchParams.get("search") ?? "").trim();
  // F19: default 200 (server mode) — client mode ส่ง limit=2000 (เห็นครบ)
  // F28: cap 1000→2000 (parent-skus 1,471 client mode ต้องเห็นครบ)
  const limit  = Math.min(2000, Math.max(1, parseInt(searchParams.get("limit") ?? "200", 10)));
  const offset = Math.max(0, parseInt(searchParams.get("offset") ?? "0", 10));
  const includeInactive = searchParams.get("include_inactive") === "true";

  // F27: server-side sort + column filters
  const sortBy  = searchParams.get("sort_by");
  const sortDir = searchParams.get("sort_dir") === "desc" ? false : true;  // asc=true
  const SAFE_COL = /^[a-z_][a-z0-9_]*$/i;
  let colFilters: Record<string, ColFilter> = {};
  try {
    const raw = searchParams.get("filters");
    if (raw) colFilters = JSON.parse(raw) as Record<string, ColFilter>;
  } catch { /* ignore malformed */ }
  // SKU กรองตามแบรนด์ (?filters={"brand_id":{type:"text",value:<uuid>}}) — skus_v2 ไม่มีคอลัมน์แบรนด์ → กรองผ่านรุ่นแม่ (inner join)
  //   ใช้จากลิ้นชักแบรนด์ "สรุป SKU" · ไม่ส่ง id รุ่นยาว ๆ ใน URL (Louis ~1,000 รุ่น)
  let skuBrandId: string | null = null;
  if (colFilters.brand_id) {
    const bf = colFilters.brand_id;
    delete colFilters.brand_id;
    if (bf.type === "text" && typeof bf.value === "string" && /^[0-9a-f-]{36}$/i.test(bf.value)) skuBrandId = bf.value;
  }

  // ── กรองแถวตามแท็กใน junction (ของกลาง) ───────────────────────────────
  // excl_junction/excl_tgt_ids = "ซ่อน" แถวที่ผูกแท็กพวกนี้ (เช่นกฎ "ห้ามขอซื้อ")
  // incl_junction/incl_tgt_ids = "โชว์เฉพาะ" แถวที่ผูกแท็กพวกนี้
  // วิธี: หา src_id (เช่น sku) ที่ผูกแท็ก แล้ว NOT IN (ซ่อน) / IN (โชว์เฉพาะ)
  // หมายเหตุ: คาดว่าจำนวนไม่มาก — cap 2000 กัน URL ยาวเกิน
  const JUNC_RE = /^[a-z][a-z0-9_]+_m2m$/;
  const resolveSrcIds = async (junction: string, tgtIds: string[]): Promise<string[]> => {
    const admin = supabaseAdmin();
    const set = new Set<string>();
    for (let i = 0; i < tgtIds.length && set.size <= 2000; i += 200) {
      const chunk = tgtIds.slice(i, i + 200);
      const { data: jr } = await admin.from(junction).select("src_id").in("tgt_id", chunk);
      for (const r of (jr ?? []) as { src_id: string }[]) if (r.src_id) set.add(String(r.src_id));
    }
    if (set.size > 2000) console.warn(`[master-v2] tag filter list capped at 2000 (junction=${junction}, found=${set.size})`);
    return [...set].slice(0, 2000);
  };
  let exclJunction = searchParams.get("excl_junction") ?? "";
  const exclTgtIds = (searchParams.get("excl_tgt_ids") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const inclJunction = searchParams.get("incl_junction") ?? "";
  const inclTgtIds = (searchParams.get("incl_tgt_ids") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  // ?untagged_junction=<junction> = เฉพาะแถวที่ "ยังไม่ติดแท็กเลย" ทั้งตาราง (ไม่ใช่แค่หน้าที่โหลด) — เจ้าของสั่ง 2026-11-20 (คลังแท็ก)
  //   SKU → ใช้ RPC เดิม (p_excl = แท็กทุกตัว) · ตารางอื่น → ไล่ id ที่ตรงตัวกรองแล้วตัดตัวที่มีแท็กออก (บล็อกด้านล่าง)
  const untaggedRaw = searchParams.get("untagged_junction") ?? "";
  const untaggedJunction = JUNC_RE.test(untaggedRaw) && untaggedRaw.endsWith("_product_family_m2m") ? untaggedRaw : "";
  if (untaggedJunction && cfg.table === "skus_v2" && !(JUNC_RE.test(exclJunction) && exclTgtIds.length > 0)) {
    const { data: famRows } = await supabaseAdmin().from("product_families").select("id");
    exclJunction = untaggedJunction;
    exclTgtIds.push(...((famRows ?? []) as { id: string }[]).map((r) => String(r.id)));
  }
  const hasExcl = JUNC_RE.test(exclJunction) && exclTgtIds.length > 0;
  const hasIncl = JUNC_RE.test(inclJunction) && inclTgtIds.length > 0;
  // skus + กรองแท็ก → ใช้ RPC (EXISTS/NOT EXISTS ที่ DB) รองรับทุกขนาด ไม่ส่ง id ใน URL
  const useRpcTags = cfg.table === "skus_v2" && (hasExcl || hasIncl);

  let excludeIds: string[] = [];
  let includeIds: string[] | null = null;
  if (!useRpcTags) {
    if (hasExcl) excludeIds = await resolveSrcIds(exclJunction, exclTgtIds);
    if (hasIncl) { includeIds = await resolveSrcIds(inclJunction, inclTgtIds); if (includeIds.length === 0) includeIds = ["00000000-0000-0000-0000-000000000000"]; }
  }

  // F10a: ใช้ listColumns ถ้ามี (เล็กกว่า, กัน JSON truncate)
  // F12b: Supabase PostgREST hard-caps ที่ db.max_rows (default 1000)
  //       → loop fetch batch ละ 1000 จน reach limit หรือหมด
  const skuBrandFilter = !!skuBrandId && cfg.table === "skus_v2";
  const selectCols = (cfg.listColumns ?? cfg.selectColumns) + (skuBrandFilter ? ", brand_f:parent_skus_v2!inner ( brand_id )" : "");
  // ตารางที่มีความลับ (เช่น โทเคน LINE) → อ่านฝั่ง server แล้วปิดค่าก่อนส่ง (ไม่พึ่งสิทธิ์อ่านตรงของผู้ใช้ใน DB)
  const supabase = hasSecretFields(cfg.table) ? supabaseAdmin() : supabaseFromRequest(request);

  // ── กรอง SKU ตามแท็กผ่าน RPC แล้วดึงเฉพาะหน้านั้น (รองรับแท็กที่มีของเป็นพัน) ──
  if (useRpcTags) {
    const admin2 = supabaseAdmin();
    const orderCol = sortBy && SAFE_COL.test(sortBy) ? sortBy : "code";
    const { data: rpc, error: rpcErr } = await admin2.rpc("erp_skus_tag_page", {
      p_incl: hasIncl ? inclTgtIds : null,
      p_excl: hasExcl ? exclTgtIds : null,
      p_search: search || null,
      p_include_inactive: includeInactive,
      p_limit: limit,
      p_offset: offset,
      p_sort_by: orderCol,
      p_sort_dir: sortDir ? "asc" : "desc",
    });
    if (rpcErr) return NextResponse.json({ data: [], error: rpcErr.message }, { status: 500 });
    const ids = ((rpc as { ids?: string[]; total?: number } | null)?.ids ?? []);
    const total = Number((rpc as { total?: number } | null)?.total ?? 0);
    if (ids.length === 0) return NextResponse.json({ data: [], total, error: null });
    const { data: rowsData, error: fetchErr } = await supabase.from(cfg.table).select(selectCols).in("id", ids);
    if (fetchErr) return NextResponse.json({ data: [], error: fetchErr.message }, { status: 500 });
    const order = new Map(ids.map((id, i) => [id, i]));
    const ordered = ((rowsData ?? []) as unknown as Record<string, unknown>[]).sort((a, b) => (order.get(String(a.id)) ?? 0) - (order.get(String(b.id)) ?? 0));
    const processed = cfg.postProcess ? ordered.map(cfg.postProcess) : ordered;
    const rows = await resolveRelationLabels(supabase, cfg, processed);
    const { hiddenCols } = await fieldAccessP;
    return NextResponse.json({ data: maskSecretRows(cfg.table, stripHidden(rows, hiddenCols)), total, error: null }, { headers: { "x-row-count": String(rows.length) } });
  }

  // ── 🏷️ ยังไม่ติดแท็ก (ตารางที่ไม่ใช่ SKU เช่น Parent) — ไล่ id ตามตัวกรอง/เรียงเดิม ตัดตัวที่มีแท็ก แล้วแบ่งหน้าใน JS ──
  if (untaggedJunction && cfg.table !== "skus_v2") {
    const admin4 = supabaseAdmin();
    const tagged = new Set<string>();
    for (let from = 0; from < 500_000; from += 1000) {
      const { data: jr, error: je } = await admin4.from(untaggedJunction).select("src_id").order("src_id").range(from, from + 999);
      if (je) return NextResponse.json({ data: [], error: je.message }, { status: 500 });
      for (const r of (jr ?? []) as { src_id: string }[]) tagged.add(String(r.src_id));
      if ((jr ?? []).length < 1000) break;
    }
    const orderCol = sortBy && SAFE_COL.test(sortBy) ? sortBy : (cfg.orderColumn ?? "updated_at");
    const orderAsc = sortBy ? sortDir : false;
    const scanCols = [...new Set(["id", ...(SAFE_COL.test(orderCol) ? [orderCol] : [])])].join(",");
    const matched: string[] = [];
    for (let from = 0; from < 100_000; from += 1000) {
      let q = supabase.from(cfg.table).select(scanCols).order(orderCol, { ascending: orderAsc }).order("id").range(from, from + 999);
      q = applyListFilters(q, { searchColumns: cfg.searchColumns, search, colFilters, softDeleteColumn: cfg.softDeleteColumn, includeInactive });
      const { data: part, error: scanErr } = await q;
      if (scanErr) return NextResponse.json({ data: [], error: scanErr.message }, { status: 500 });
      const rows = (part ?? []) as unknown as Record<string, unknown>[];
      for (const r of rows) if (!tagged.has(String(r.id))) matched.push(String(r.id));
      if (rows.length < 1000) break;
    }
    const pageIds = matched.slice(offset, offset + limit);
    const fetched: Record<string, unknown>[] = [];
    for (let i = 0; i < pageIds.length; i += 200) {
      const { data: rowsData, error: fetchErr } = await supabase.from(cfg.table).select(selectCols).in("id", pageIds.slice(i, i + 200));
      if (fetchErr) return NextResponse.json({ data: [], error: fetchErr.message }, { status: 500 });
      fetched.push(...((rowsData ?? []) as unknown as Record<string, unknown>[]));
    }
    const order = new Map(pageIds.map((id, i) => [id, i]));
    const ordered = fetched.sort((a, b) => (order.get(String(a.id)) ?? 0) - (order.get(String(b.id)) ?? 0));
    const processed = cfg.postProcess ? ordered.map(cfg.postProcess) : ordered;
    const rows = await resolveRelationLabels(supabase, cfg, processed);
    const { hiddenCols } = await fieldAccessP;
    return NextResponse.json({ data: maskSecretRows(cfg.table, stripHidden(rows, hiddenCols)), total: matched.length, error: null }, { headers: { "x-row-count": String(rows.length) } });
  }

  // ── 📝 กรอง "ยังลงไม่ครบโหมดลงรายละเอียด" (?mode_incomplete=<โหมด>) ──
  //   ไล่ทุกแถวที่ตรงตัวกรอง/ค้นหา/เรียงเดิม (ดึงเฉพาะคอลัมน์ที่ใช้ตัดสิน) → ตัดสินด้วยกฎเดียวกับป๊อป (lib/entry-modes-server)
  //   → แบ่งหน้าใน JS แล้วดึงแถวเต็มเฉพาะหน้านั้น (ไม่ส่ง id ยาว ๆ ใน URL) · นับเฉพาะที่เปิดใช้อยู่
  const modeIncomplete = (searchParams.get("mode_incomplete") ?? "").trim();
  if (modeIncomplete) {
    const admin3 = supabaseAdmin();
    const mctx = await loadEntryModeContext(admin3, { table: cfg.table });
    const mode = mctx?.modes.find((m) => m.key === modeIncomplete);
    if (!mctx || !mode) return NextResponse.json({ data: [], total: 0, error: "ไม่พบโหมดนี้" }, { status: 400 });
    const evaluate = await buildEntryModeEvaluator(admin3, mctx, [mode]);
    const orderCol = sortBy && SAFE_COL.test(sortBy) ? sortBy : (cfg.orderColumn ?? "updated_at");
    const orderAsc = sortBy ? sortDir : false;
    const scanCols = [...new Set([...entryModeColumns(mctx, [mode]), ...(SAFE_COL.test(orderCol) ? [orderCol] : [])])].join(",");
    const matched: string[] = [];
    try {
      for (let from = 0; from < 50_000; from += 1000) {
        let q = supabase.from(cfg.table).select(scanCols).order(orderCol, { ascending: orderAsc }).order("id").range(from, from + 999);
        q = applyListFilters(q, { searchColumns: cfg.searchColumns, search, colFilters, softDeleteColumn: cfg.softDeleteColumn, includeInactive: false });
        if (excludeIds.length) q = q.not("id", "in", `(${excludeIds.join(",")})`);
        if (includeIds) q = q.in("id", includeIds);
        const { data: part, error: scanErr } = await q;
        if (scanErr) return NextResponse.json({ data: [], error: scanErr.message }, { status: 500 });
        const rows = (part ?? []) as unknown as Record<string, unknown>[];
        for (const r of rows) if (isModeIncomplete(evaluate(mode, r))) matched.push(String(r.id));
        if (rows.length < 1000) break;
      }
    } catch (e) {
      return NextResponse.json({ data: [], error: e instanceof Error ? e.message : "กรองไม่สำเร็จ" }, { status: 500 });
    }
    const pageIds = matched.slice(offset, offset + limit);
    const fetched: Record<string, unknown>[] = [];
    for (let i = 0; i < pageIds.length; i += 200) {
      const { data: rowsData, error: fetchErr } = await supabase.from(cfg.table).select(selectCols).in("id", pageIds.slice(i, i + 200));
      if (fetchErr) return NextResponse.json({ data: [], error: fetchErr.message }, { status: 500 });
      fetched.push(...((rowsData ?? []) as unknown as Record<string, unknown>[]));
    }
    const order = new Map(pageIds.map((id, i) => [id, i]));
    const ordered = fetched.sort((a, b) => (order.get(String(a.id)) ?? 0) - (order.get(String(b.id)) ?? 0));
    const processed = cfg.postProcess ? ordered.map(cfg.postProcess) : ordered;
    const rows = await resolveRelationLabels(supabase, cfg, processed);
    const { hiddenCols } = await fieldAccessP;
    return NextResponse.json({ data: maskSecretRows(cfg.table, stripHidden(rows, hiddenCols)), total: matched.length, error: null }, { headers: { "x-row-count": String(rows.length) } });
  }

  const BATCH = 1000;
  const allRows: Record<string, unknown>[] = [];
  let totalCount = 0;
  let cursor = offset;
  const stopAt = offset + limit;

  // F27: sort — ใช้ sort_by ถ้า valid column ไม่งั้นใช้คอลัมน์ default ที่มีจริง (กัน error)
  const sortKnownMissing = !!sortBy && _missingSortCols.has(`${cfg.table}.${sortBy}`);
  let orderCol = sortBy && SAFE_COL.test(sortBy) && !sortKnownMissing ? sortBy : (cfg.orderColumn ?? "updated_at");
  let orderAsc = sortBy && !sortKnownMissing ? sortDir : false;
  let sortRetried = sortKnownMissing;

  while (allRows.length < limit) {
    const batchEnd = Math.min(cursor + BATCH - 1, stopAt - 1);

    let q = supabase
      .from(cfg.table)
      .select(selectCols, { count: cursor === offset ? "exact" : undefined })
      .order(orderCol, { ascending: orderAsc })
      .range(cursor, batchEnd);
    // SKU ลูกที่จัดเรียงไว้ (sort_order) — ตัวที่ยังไม่เคยจัด (ว่าง) ไปท้าย เรียงตามรหัส
    if (orderCol === "sort_order" && cfg.table === "skus_v2") q = q.order("code", { ascending: true });

    q = applyListFilters(q, {
      searchColumns: cfg.searchColumns, search, colFilters,
      softDeleteColumn: cfg.softDeleteColumn, includeInactive,
    });
    if (excludeIds.length) q = q.not("id", "in", `(${excludeIds.join(",")})`);
    if (includeIds) q = q.in("id", includeIds);

    if (skuBrandFilter) q = q.eq("brand_f.brand_id", skuBrandId);

    const { data, error, count } = await q;
    // ตารางนี้ไม่มีคอลัมน์ที่ขอเรียง (เช่น รายการลูก "ใบขอซื้อ" ใต้ SKU ขอเรียงตาม name_th) → เรียงตามค่าเริ่มต้นแทน ไม่ให้รายการว่าง
    if (error && !sortRetried && sortBy && error.code === "42703" && error.message.includes(orderCol)) {
      sortRetried = true;
      _missingSortCols.add(`${cfg.table}.${orderCol}`);
      orderCol = cfg.orderColumn ?? "updated_at"; orderAsc = false;
      continue;
    }
    if (error) return NextResponse.json({ data: [], error: error.message }, { status: 500 });

    const batchRows = (data ?? []) as unknown as Record<string, unknown>[];
    allRows.push(...batchRows);
    if (cursor === offset && count != null) totalCount = count;

    // หยุดถ้า batch สั้นกว่า BATCH (หมดข้อมูล) หรือถึง limit
    if (batchRows.length < BATCH) break;
    cursor += BATCH;
    if (cursor >= stopAt) break;
  }

  if (skuBrandFilter) for (const r of allRows) delete r.brand_f;
  const processed = cfg.postProcess ? allRows.map(cfg.postProcess) : allRows;
  const rows = await resolveRelationLabels(supabase, cfg, processed);
  // สิทธิ์ระดับฟิลด์ (ของกลาง) — ตัดคอลัมน์ที่ role นี้ไม่มีสิทธิ์เห็นออกจาก response (รันขนานไว้แล้ว)
  const { hiddenCols } = await fieldAccessP;
  return NextResponse.json({ data: maskSecretRows(cfg.table, stripHidden(rows, hiddenCols)), total: totalCount || rows.length, error: null }, { headers: { "x-row-count": String(rows.length) } });
}

// ---- POST — create ----

async function _POST(
  request: NextRequest,
  { params }: { params: Promise<{ entity: string }> }
): Promise<NextResponse> {
  const { entity } = await params;
  // ตรวจสิทธิ์สร้างข้อมูล master ก่อน (ไม่ล็อกอิน/ไม่มีสิทธิ์ → 401)
  const denied = await guardApi(request, "products.create"); if (denied) return denied;
  const cfg = await resolveEntity(entity);
  if (!cfg) return NextResponse.json({ error: "entity ไม่รองรับ" }, { status: 400 });

  // ดึง user object ไว้ใช้ทำ audit (สิทธิ์ตรวจแล้วด้านบน)
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  if (!user) return NextResponse.json({ error: "ต้อง login" }, { status: 401 });

  let body: Record<string, unknown>;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }

  // strip 'actor' (used for audit log, not a column)
  const { actor: _actor, ...fields } = body;
  const actorName = typeof _actor === "string" ? _actor : (user.email ?? null);

  // merge with defaults; ตัดค่าว่าง (undefined/null/"") ออก → ให้ DB ใช้ default ของคอลัมน์
  // (กันเคส NOT NULL DEFAULT เช่น tags text[] ที่ส่ง null ไปทับ default แล้วพัง)
  const payload: Record<string, unknown> = { ...cfg.defaults };
  for (const [k, v] of Object.entries(fields)) {
    if (v !== undefined && v !== null && v !== "") payload[k] = v;
  }

  // ใช้ supabaseAdmin (service-role bypass RLS) — sprint 8 จะใส่ erp_can() check
  const admin = supabaseAdmin();

  // ตรวจฟิลด์บังคับฝั่ง server (จากทะเบียน field กลาง) — เดิมเช็กแค่ในฟอร์ม ยิง API ตรงหลุดได้
  const requiredCols = await requiredColumnsFor(admin, cfg.table);
  const missing = requiredCols.filter((k) => payload[k] === undefined || payload[k] === null || payload[k] === "");
  if (missing.length) return NextResponse.json({ error: `กรอกข้อมูลไม่ครบ: ${missing.join(", ")}` }, { status: 400 });
  // ช่องที่บังคับเฉพาะตอนสร้างใหม่ (เช่น หมวดกลางสำหรับลงขายของ Parent) — lib/create-required
  const createMiss = missingOnCreate(cfg.table, payload);
  if (createMiss) return NextResponse.json({ error: createMiss }, { status: 400 });

  // สิทธิ์ระดับฟิลด์ (ของกลาง) — ตัดคอลัมน์ที่ role นี้แก้ไม่ได้ออกก่อนเขียน
  const access = await getFieldAccess(request, admin, cfg.table);
  // คำแปลภาษาอื่น (ช่องเสมือน i18n_*) → รวมเข้าคอลัมน์ translations (lib/record-translations)
  const { clean: cleanPayload0 } = stripReadonly(hasI18nKeys(payload) ? foldTranslationPatch(payload, null) : payload, access.readonlyCols);
  const cleanPayload = await keepSecretsOnWrite(admin, cfg.table, null, stripGenerated(cleanPayload0));   // คอลัมน์ที่ DB คำนวณเอง ห้ามส่งไป · ค่าความลับที่ถูกปิดไว้ (••••) ไม่บันทึก

  let { data, error } = await admin
    .from(cfg.table)
    .insert(cleanPayload)
    .select(cfg.selectColumns)
    .single();

  // schema มีคอลัมน์คำนวณตัวใหม่ที่เรายังไม่รู้จัก → ตัดตัวที่ error บอกแล้วลองใหม่ 1 ครั้ง
  const genCol = error ? generatedColFromError(error.message) : null;
  if (genCol) {
    const retry: Record<string, unknown> = { ...cleanPayload };
    delete retry[genCol];
    ({ data, error } = await admin.from(cfg.table).insert(retry).select(cfg.selectColumns).single());
  }

  if (error) return NextResponse.json({ error: friendlyDbError(error.message), dup: parseDupError(error) }, { status: 400 });

  // audit (ของกลาง — ลง audit_logs, ไม่ throw)
  const newId = (data as unknown as Record<string, unknown> | null)?.id;
  await writeAudit(admin, {
    action: "create", entityType: cfg.table,
    entityId: typeof newId === "string" ? newId : null,
    actorId: user.id, actorName,
    metadata: { entity },
  });

  const row = cfg.postProcess ? cfg.postProcess(data as unknown as Record<string, unknown>) : (data as unknown as Record<string, unknown>);
  const [safeRow] = maskSecretRows(cfg.table, stripHidden([row as Record<string, unknown>], access.hiddenCols));
  return NextResponse.json({ data: safeRow, error: null });
}

// Phase 0 — ครอบ timing log (ดูเวลาแต่ละ request ใน Cloudflare logs เมื่อ >500ms)
/* eslint-disable @typescript-eslint/no-explicit-any */
export const GET = timeRoute("master-v2:list", _GET as any) as any;
export const POST = timeRoute("master-v2:create", _POST as any) as any;
