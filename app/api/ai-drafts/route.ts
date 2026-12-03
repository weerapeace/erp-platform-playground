/**
 * 📝 ร่างข้อความจาก AI (Claude/Codex) — รายการ
 *   GET ?entity_id=<parent id>  → ร่างที่ค้างของสินค้านั้น (รอตรวจ/ส่งกลับ + ทิ้งไม่เกิน 30 วัน) · products.view
 *       + current = ค่าปัจจุบันของช่องที่ร่าง (ไว้เทียบ "ของเดิม → ร่าง") · stale = ช่องที่มีคนแก้หลังร่าง
 *   GET ?queue=1                → ร่างรอตรวจทั้งหมด (คิวหัวหน้า) · products.edit
 * การกระทำกับร่าง = POST /api/ai-drafts/[id] · docs/ai-connect.md
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { draftProductLabels, listDrafts } from "@/lib/ai-drafts-server";
import { AI_SKU_COLS, AI_PARENT_EXTRA_FIELDS, OPTION_ID_TABLES, AI_TEXT_KEYS, DRAFT_RESTORE_DAYS, parseSkuKey, staleFields } from "@/lib/ai-connect";

export const dynamic = "force-dynamic";
export const revalidate = 0;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const sp = new URL(request.url).searchParams;
  const admin = supabaseAdmin();

  if (sp.get("queue") === "1") {
    const denied = await guardApi(request, "products.edit"); if (denied) return denied;
    const rows = await listDrafts(admin, { statuses: ["pending"], limit: 100 });
    const labels = await draftProductLabels(admin, rows.map((r) => r.entity_id));
    return NextResponse.json({ data: rows.map((d) => ({ ...d, product: labels[d.entity_id] ?? null })), error: null });
  }

  const entityId = sp.get("entity_id") ?? "";
  if (!UUID.test(entityId)) return NextResponse.json({ error: "entity_id ไม่ถูกต้อง" }, { status: 400 });
  const denied = await guardApi(request, "products.view"); if (denied) return denied;
  const rows = (await listDrafts(admin, { entityId, statuses: ["pending", "returned", "discarded"], limit: 20 }))
    .filter((d) => d.status !== "discarded" || Date.now() - Date.parse(d.updated_at) < DRAFT_RESTORE_DAYS * 86_400_000);
  if (!rows.length) return NextResponse.json({ data: [], current: {}, error: null });
  const pCols = [...AI_TEXT_KEYS, ...AI_PARENT_EXTRA_FIELDS.map((f) => f.key)];
  const allKeys = [...new Set(rows.flatMap((d) => Object.keys(d.fields)))];
  const skuIds = [...new Set(allKeys.map((k) => parseSkuKey(k)?.skuId).filter((x): x is string => !!x))];
  const [{ data: cur }, { data: skus }] = await Promise.all([
    admin.from("parent_skus_v2").select(["id", ...pCols].join(",")).eq("id", entityId).maybeSingle(),
    skuIds.length ? admin.from("skus_v2").select(`id, code, ${AI_SKU_COLS}`).in("id", skuIds) : Promise.resolve({ data: [] as unknown[] }),
  ]);
  const p = (cur ?? {}) as unknown as Record<string, unknown>;
  const skuRows = (skus ?? []) as unknown as ({ id: string; code: string } & Record<string, unknown>)[];
  const skuById = new Map(skuRows.map((s) => [s.id, s]));
  // ค่าปัจจุบันตามคีย์ร่าง (ช่อง Parent + "sku:<id>:สี") — ไว้เทียบ "ของเดิม → ร่าง" + เตือนมีคนแก้หลังร่าง
  const current: Record<string, string | null> = Object.fromEntries(pCols.map((k) => [k, p[k] == null ? null : String(p[k])]));
  for (const k of allKeys) { const s = parseSkuKey(k); if (s) { const v = skuById.get(s.skuId)?.[s.col]; current[k] = v == null ? null : String(v); } }
  // ป้ายอ่านง่าย: รหัส SKU · ชื่อหมวดหมู่ (ร่าง/ของเดิมเก็บเป็นรหัส)
  // ช่องรายการที่เก็บเป็นรหัส (หมวด · Parcel Size · Size/Special Description) → ชื่อ
  const optionLabels: Record<string, string> = {};
  await Promise.all(Object.entries(OPTION_ID_TABLES).map(async ([k, table]) => {
    const ids = [...new Set(rows.flatMap((d) => [d.fields[k], d.base[k]]).concat([current[k]]).filter((x): x is string => typeof x === "string" && !!x))];
    if (!ids.length) return;
    const { data } = await admin.from(table).select(k === "category_id" ? "id, name, display_name" : "id, name").in("id", ids);
    for (const r of (data ?? []) as unknown as { id: string; name: string; display_name?: string | null }[]) optionLabels[r.id] = r.display_name || r.name;
  }));
  return NextResponse.json({
    data: rows.map((d) => ({ ...d, stale: staleFields(d.base, current, Object.keys(d.fields)) })),
    current,
    labels: {
      skus: Object.fromEntries(skuRows.map((s) => [s.id, s.code])),
      categories: optionLabels,   // ชื่อเดิม (รอบ 3) — ตอนนี้รวมทุกช่องรายการที่เก็บเป็นรหัส
    },
    error: null,
  });
}
