/**
 * 📤 เตรียมลงสินค้า (บันทึกร่าง + ตรวจความครบ) — ย้ายจาก POST ./route.ts (2026-12-03) ให้ใช้ร่วมกัน
 *   ใช้ที่: POST ./route.ts (ปุ่ม "เตรียมลงสินค้า") · ประตู Claude prepare_listing (lib/mcp/erp-listing-tools-server)
 *   ไม่ส่งอะไรขึ้นร้าน · สินค้าที่อยู่บนร้านแล้ว = ข้าม · ร่างเดิม = เติมช่องว่าง (overwrite = ทับ) · audit prepare_listing ต่อสินค้า
 *   ตัวตรวจสิทธิ์ (products.platforms.edit) อยู่ที่ผู้เรียก
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAuditMany } from "@/lib/audit";
import { loadListingContexts } from "@/lib/product-listing-context";
import { prepareDraft, type DraftLite, type PriceRule } from "@/lib/platform-listing-builder";
import type { PlatformRow } from "../shared";

export type PrepareResult = { parent_sku_id: string; code: string; result: "created" | "updated" | "skipped_listed" | "not_found" | "failed"; ready: boolean; blockers: string[]; error?: string };
export type PrepareSummary = { created: number; updated: number; skipped_listed: number; failed: number; ready: number; not_ready: number };

export async function prepareListings(admin: ReturnType<typeof supabaseAdmin>, a: {
  platform: PlatformRow; ids: string[]; rule: PriceRule; overwrite: boolean; user: { id: string; email: string | null } | null;
}): Promise<{ results: PrepareResult[]; summary: PrepareSummary }> {
  const { platform, ids, rule, overwrite, user } = a;
  const actor = user?.email ?? null;
  const now = new Date().toISOString();
  const items = await loadListingContexts(admin, ids, platform.id);
  const byId = new Map(items.map((it) => [String(it.parent.id), it]));

  type Result = PrepareResult;
  const results: Result[] = [];
  const rows: Record<string, unknown>[] = [];
  for (const id of ids) {
    const it = byId.get(id);
    if (!it) { results.push({ parent_sku_id: id, code: "", result: "not_found", ready: false, blockers: [] }); continue; }
    const d = it.draft as Record<string, unknown> | null;
    const code = String(it.parent.code ?? "");
    if (d?.platform_product_id) { results.push({ parent_sku_id: id, code, result: "skipped_listed", ready: true, blockers: [] }); continue; }
    const p = prepareDraft({
      platformCode: platform.code, parent: it.parent, variants: it.variants, imageKeys: it.images.map((i) => i.key),
      platformCategory: it.platformCategory, existing: d as DraftLite | null, rule, overwrite, preparedBy: actor, now,
    });
    rows.push({
      parent_sku_id: id, platform_id: platform.id, ...p.fields,
      validation: { platform: platform.code, checked_at: now, ready: p.ready, blockers: p.blockers, checks: p.checks },
      updated_by: user?.id ?? null, updated_at: now,
      ...(d ? {} : { created_by: user?.id ?? null }),
    });
    results.push({ parent_sku_id: id, code, result: d ? "updated" : "created", ready: p.ready, blockers: p.blockers });
  }

  // บันทึกเป็นชุด — ร่างใหม่กับร่างเดิมมีช่องไม่เท่ากัน (created_by) แยกก้อนกัน
  const fresh = rows.filter((r) => "created_by" in r), old = rows.filter((r) => !("created_by" in r));
  for (const group of [fresh, old]) {
    for (let i = 0; i < group.length; i += 100) {
      const part = group.slice(i, i + 100);
      const { error } = await admin.from("platform_listing_drafts").upsert(part, { onConflict: "parent_sku_id,platform_id" });
      if (error) {
        const failed = new Set(part.map((r) => String(r.parent_sku_id)));
        for (const r of results) if (failed.has(r.parent_sku_id)) { r.result = "failed"; r.error = "บันทึกร่างไม่สำเร็จ"; }
      }
    }
  }

  const done = results.filter((r) => r.result === "created" || r.result === "updated");
  await writeAuditMany(admin, done.map((r) => ({
    action: "prepare_listing", entityType: "platform_listing_draft", entityId: null,
    actorId: user?.id ?? null, actorName: actor,
    metadata: { parent_sku_id: r.parent_sku_id, platform: platform.code, result: r.result, ready: r.ready, blockers: r.blockers, price_rule: rule, overwrite },
  })));

  const summary = {
    created: results.filter((r) => r.result === "created").length,
    updated: results.filter((r) => r.result === "updated").length,
    skipped_listed: results.filter((r) => r.result === "skipped_listed").length,
    failed: results.filter((r) => r.result === "failed" || r.result === "not_found").length,
    ready: done.filter((r) => r.ready).length,
    not_ready: done.filter((r) => !r.ready).length,
  };
  return { results, summary };
}
