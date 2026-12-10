/**
 * ✍️ ทางบันทึกข้อมูลสินค้า (Parent SKU + สีของ SKU ลูก) ฝั่งเซิร์ฟเวอร์ — ของกลาง สำหรับงานที่ "ไม่มีการล็อกอินผ่านเบราว์เซอร์"
 *   ใช้ที่: ประตู Claude/Codex บันทึกตรง (app/api/mcp) · หัวหน้ากดใช้ร่าง AI (lib/ai-drafts-server)
 *
 * ทำครบเหมือนปุ่มบันทึกในหน้า Parent SKU (app/api/master-v2/[entity]/[id] PATCH):
 *   สิทธิ์ระดับฟิลด์ (ตามตำแหน่ง) → อ่านค่าเดิม → บันทึก → 🕘 จดเวอร์ชันเก่า (ติดป้ายรอบเดียวกันทั้ง Parent + SKU → ย้อนทั้งรอบได้)
 *   → ประวัติ audit (จากอะไรเป็นอะไร) → เขียน Platform Description / สรุปขนาดใหม่ตามสูตร (syncComputedAfterSave)
 * รับเฉพาะช่องที่ AI เขียนได้ (lib/ai-connect): ข้อความ 6 ช่อง · หมวดหมู่/รับประกัน (ต้องอยู่ในรายการ) · ขนาด/น้ำหนัก · สี SKU (color_th / color)
 * ⚠️ ช่องคำนวณ (platform_description · color_platform_th/en) ห้ามเขียนตรง · ผู้เรียกต้องเช็ก products.edit ของ actor เองก่อนเรียก
 */
import { randomUUID } from "node:crypto";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { auditDiff, auditRecordLabel, writeAudit } from "@/lib/audit";
import { getFieldAccessForRole, stripReadonly } from "@/lib/field-permissions";
import { captureFieldVersions, type FieldChange, type VersionSource } from "@/lib/record-versions";
import { syncComputedAfterSave } from "@/lib/parent-computed-sync-server";
import { autoReviewAfterProductSave } from "@/lib/task-auto-review-server";
import { ADMIN_ONLY_FIELDS, AI_SKU_COLS, AI_PARENT_EXTRA_FIELDS, AI_TEXT_KEYS, ENGRAVE_OPTIONS, OPTION_ID_TABLES, WARRANTY_FALLBACK, isParentKey, parseSkuKey, type AiTextField } from "@/lib/ai-connect";

type Admin = ReturnType<typeof supabaseAdmin>;
const TABLE = "parent_skus_v2";
const SKU_TABLE = "skus_v2";
const NUMBER_KEYS = new Set<string>(AI_PARENT_EXTRA_FIELDS.filter((f) => f.kind === "number").map((f) => f.key));
const BOOL_KEYS = new Set<string>(AI_PARENT_EXTRA_FIELDS.filter((f) => f.kind === "bool").map((f) => f.key));
/** ค่าในร่าง (ข้อความ) → ค่าที่เก็บจริงในคอลัมน์ */
function toColumnValue(k: string, v: string): unknown {
  if (NUMBER_KEYS.has(k)) return Number(v);
  if (BOOL_KEYS.has(k)) return v === "true";
  if (k === "engrave_mode") return v === "none" ? null : v;
  return v;
}

type Actor = { id: string; name: string; role: string };
type Src = Extract<VersionSource, "ai_connect" | "ai_draft">;

export type SaveFieldsResult =
  | { ok: true; saved: string[]; unchanged: string[]; skipped: string[]; round: string; code: string | null; name: string | null }
  | { ok: false; status: number; error: string };
/** ชื่อเดิม (รอบ 1) — ใช้ร่วมกับ saveProductFields */
export type SaveTextResult = SaveFieldsResult;

/** ตัวเลือกรับประกันจริง (ทะเบียน field กลาง) — ไม่มี = รายการสำรอง */
export async function warrantyOptions(admin: Admin): Promise<string[]> {
  const { data } = await admin.from("erp_module_fields").select("options, erp_modules!inner(table_name)")
    .eq("erp_modules.table_name", TABLE).eq("column_name", "warranty").maybeSingle();
  const o = (data as { options?: { options?: unknown } } | null)?.options?.options;
  return Array.isArray(o) && o.length ? o.map(String) : WARRANTY_FALLBACK;
}

/** หมวดหมู่/รับประกัน ต้องเป็นค่าในรายการของระบบ — คืนข้อความผิดพลาด หรือ null = ผ่าน (ใช้ทั้งบันทึกตรงและตอนสร้างร่าง) */
export async function checkOptionValues(admin: Admin, patch: Record<string, string>): Promise<string | null> {
  // ช่องที่เก็บเป็นรหัสรายการ (หมวด · Parcel Size · Size/Special Description) ต้องมีอยู่จริง
  for (const [k, table] of Object.entries(OPTION_ID_TABLES)) {
    if (!(k in patch)) continue;
    const id = String(patch[k]);
    const { data } = /^[0-9a-f-]{36}$/i.test(id) ? await admin.from(table).select(k === "brand_id" ? "id, is_active" : "id").eq("id", id).maybeSingle() : { data: null };
    if (!data) return `ค่า ${k} ไม่มีในระบบ — เลือกจากรายการ (get_field_options)`;
    if (k === "brand_id" && (data as { is_active?: boolean | null }).is_active === false) return "แบรนด์นี้ปิดใช้งานแล้ว — เลือกแบรนด์อื่น (get_field_options field=brand)";
  }
  if ("engrave_mode" in patch && !ENGRAVE_OPTIONS.some((o) => o.value === patch.engrave_mode))
    return "สินค้าสลักชื่อต้องเป็น none / optional / required";
  if ("warranty" in patch && !(await warrantyOptions(admin)).includes(String(patch.warranty)))
    return "ค่ารับประกันต้องเป็นตัวเลือกในระบบเท่านั้น (get_field_options)";
  return null;
}

const same = (a: unknown, b: unknown) => String(a ?? "").trim() === String(b ?? "").trim() || (Number.isFinite(Number(a)) && Number.isFinite(Number(b)) && a !== "" && b !== "" && a != null && b != null && Number(a) === Number(b));

/**
 * บันทึกหลายช่องของสินค้าแม่ + สีของ SKU ลูก ในรอบเดียว
 * patch = คีย์แบบเดียวกับร่าง: ช่อง Parent (ข้อความ/หมวด/รับประกัน/ขนาด/น้ำหนัก) หรือ "sku:<id>:color_th|color"
 */
export async function saveProductFields(
  admin: Admin,
  args: { parentId: string; patch: Record<string, string>; actor: Actor; source: Src; via: string; auditMeta?: Record<string, unknown> },
): Promise<SaveFieldsResult> {
  const parentIn: Record<string, unknown> = {};
  const skuIn = new Map<string, Record<string, unknown>>();
  for (const [k, v] of Object.entries(args.patch)) {
    if (isParentKey(k)) parentIn[k] = toColumnValue(k, v);
    else { const s = parseSkuKey(k); if (s) skuIn.set(s.skuId, { ...(skuIn.get(s.skuId) ?? {}), [s.col]: v }); }
  }
  if (!Object.keys(parentIn).length && !skuIn.size) return { ok: false, status: 400, error: "ไม่มีช่องที่บันทึกได้" };
  // ช่องเฉพาะแอดมิน (แบรนด์ — กระทบการลงร้านทุกแพลตฟอร์ม) · ซ้ำกับ edit_roles ในทะเบียน field เผื่อทะเบียนถูกแก้
  if (Object.keys(parentIn).some((k) => ADMIN_ONLY_FIELDS.has(k)) && args.actor.role !== "admin")
    return { ok: false, status: 403, error: "เปลี่ยนแบรนด์ได้เฉพาะแอดมิน" };

  // ค่าที่ต้องอยู่ในรายการ (dropdown จริง)
  const bad = await checkOptionValues(admin, args.patch);
  if (bad) return { ok: false, status: 400, error: bad };

  const [pAccess, sAccess] = await Promise.all([
    getFieldAccessForRole(admin, TABLE, args.actor.role),
    skuIn.size ? getFieldAccessForRole(admin, SKU_TABLE, args.actor.role) : Promise.resolve({ hiddenCols: [], readonlyCols: [] }),
  ]);
  const { clean: pClean, skipped } = stripReadonly(parentIn, pAccess.readonlyCols);
  const pKeys = Object.keys(pClean);

  const { data: prev, error: prevErr } = await admin.from(TABLE)
    .select(["id", "code", "name_th", "is_active", ...pKeys].join(",")).eq("id", args.parentId).maybeSingle();
  if (prevErr) return { ok: false, status: 500, error: "อ่านสินค้าไม่สำเร็จ ลองใหม่อีกครั้ง" };
  const before = prev as unknown as (Record<string, unknown> & { code?: string | null; name_th?: string | null; is_active?: boolean | null }) | null;
  if (!before) return { ok: false, status: 404, error: "ไม่พบสินค้านี้" };
  if (before.is_active === false) return { ok: false, status: 409, error: "สินค้านี้ถูกลบ/เก็บเข้าคลังแล้ว — กู้คืนก่อนแก้" };

  // SKU ต้องเป็นลูกของสินค้านี้
  const skuIds = [...skuIn.keys()];
  const { data: skuRows } = skuIds.length
    ? await admin.from(SKU_TABLE).select(`id, code, parent_sku_id, ${AI_SKU_COLS}`).in("id", skuIds)
    : { data: [] as unknown[] };
  const skuById = new Map(((skuRows ?? []) as unknown as ({ id: string; code: string; parent_sku_id: string } & Record<string, unknown>)[]).map((r) => [r.id, r]));
  for (const id of skuIds) {
    const r = skuById.get(id);
    if (!r || r.parent_sku_id !== args.parentId) return { ok: false, status: 400, error: "มี SKU ที่ไม่ใช่ของสินค้านี้" };
  }

  const round = randomUUID();
  const saved: string[] = [], unchanged: string[] = [];
  const meta = { round, via: args.via };

  // ── Parent ──
  const changed: Record<string, unknown> = {};
  for (const k of pKeys) { if (same(before[k], pClean[k])) unchanged.push(k); else changed[k] = pClean[k]; }
  if (Object.keys(changed).length) {
    const { error } = await admin.from(TABLE).update(changed).eq("id", args.parentId);
    if (error) return { ok: false, status: 400, error: "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง" };
    // ป้ายอ่านง่ายของช่องรายการ (เก็บรหัสไว้ย้อน · โชว์ชื่อในประวัติ) — หมวด · Parcel Size · Size/Special Description
    const catLabels: Record<string, string> = {};
    for (const [k, table] of Object.entries(OPTION_ID_TABLES)) {
      if (!(k in changed)) continue;
      const ids = [before[k], changed[k]].filter(Boolean).map(String);
      const { data: rows } = await admin.from(table).select(k === "category_id" ? "id, name, display_name" : "id, name").in("id", ids);
      for (const r of (rows ?? []) as unknown as { id: string; name: string; display_name?: string | null }[]) catLabels[r.id] = r.display_name || r.name;
    }
    const norm = (v: unknown) => (v == null || String(v).trim() === "" ? null : String(v));
    const changes: FieldChange[] = Object.keys(changed).map((k) => ({
      kind: "field", field_key: k, old_value: norm(before[k]), new_value: norm(changed[k]),
      ...(k in OPTION_ID_TABLES ? { old_label: catLabels[String(before[k])] ?? null, new_label: catLabels[String(changed[k])] ?? null } : {}),
    }));
    await captureFieldVersions(admin, { table: TABLE, id: args.parentId, changes, source: args.source, actorId: args.actor.id, actorName: args.actor.name, meta });
    saved.push(...Object.keys(changed));
  }

  // ── สี SKU ──
  const skuAudit: Record<string, unknown> = {};
  for (const [id, vals] of skuIn) {
    const r = skuById.get(id)!;
    const { clean: sClean, skipped: sSkip } = stripReadonly(vals, sAccess.readonlyCols);
    skipped.push(...sSkip.map((c) => `${r.code}:${c}`));
    const sChanged: Record<string, unknown> = {};
    for (const [c, v] of Object.entries(sClean)) {
      if (same((r as Record<string, unknown>)[c], v)) unchanged.push(`sku:${id}:${c}`); else sChanged[c] = v;
    }
    if (!Object.keys(sChanged).length) continue;
    const { error } = await admin.from(SKU_TABLE).update(sChanged).eq("id", id);
    if (error) return { ok: false, status: 400, error: `บันทึกช่องของ ${r.code} ไม่สำเร็จ` };
    await captureFieldVersions(admin, {
      table: SKU_TABLE, id, source: args.source, actorId: args.actor.id, actorName: args.actor.name, meta,
      changes: Object.keys(sChanged).map((c) => ({ kind: "field" as const, field_key: c, old_value: (r as Record<string, unknown>)[c] == null ? null : String((r as Record<string, unknown>)[c]), new_value: String(sChanged[c]) })),
    });
    skuAudit[r.code] = auditDiff(r as Record<string, unknown>, sChanged);
    saved.push(...Object.keys(sChanged).map((c) => `sku:${id}:${c}`));
  }

  if (!saved.length) return { ok: true, saved, unchanged, skipped, round, code: before.code ?? null, name: before.name_th ?? null };
  await writeAudit(admin, {
    action: "update", entityType: TABLE, entityId: args.parentId, actorId: args.actor.id, actorName: args.actor.name,
    metadata: {
      entity: "parent-skus", via: args.via, source: args.source, round,
      changed_fields: saved, ...(Object.keys(changed).length ? { changes: auditDiff(before, changed) } : {}),
      ...(Object.keys(skuAudit).length ? { sku_changes: skuAudit } : {}),
      ...auditRecordLabel(before),
      ...(skipped.length ? { skipped_no_permission: skipped } : {}),
      ...(args.auditMeta ?? {}),
    },
  });
  syncComputedAfterSave(TABLE, [args.parentId], { actorId: args.actor.id, actorName: args.actor.name });
  autoReviewAfterProductSave(TABLE, [args.parentId]);   // งานที่ผูกสินค้านี้ครบ 8/8 → รอตรวจ (เบื้องหลัง)
  return { ok: true, saved, unchanged, skipped, round, code: before.code ?? null, name: before.name_th ?? null };
}

/** รอบ 1: บันทึกข้อความ 6 ช่อง — ทางเดียวกับ saveProductFields */
export async function saveProductText(
  admin: Admin,
  args: { parentId: string; patch: Partial<Record<AiTextField, string>>; actor: Actor; source: Src; via: string; auditMeta?: Record<string, unknown> },
): Promise<SaveTextResult> {
  const patch = Object.fromEntries(Object.entries(args.patch).filter(([k, v]) => (AI_TEXT_KEYS as readonly string[]).includes(k) && typeof v === "string")) as Record<string, string>;
  if (!Object.keys(patch).length) return { ok: false, status: 400, error: "ไม่มีช่องข้อความที่บันทึกได้" };
  return saveProductFields(admin, { ...args, patch });
}
