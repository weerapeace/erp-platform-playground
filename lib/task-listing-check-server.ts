/**
 * 🏬 ตัวโหลดข้อมูลความพร้อมชุด ② "ลงแพลตฟอร์ม" (ฝั่งเซิร์ฟเวอร์) — ตรรกะ = lib/task-listing-check
 *   อ่านอย่างเดียว ไม่เรียกร้านจริง: ร่างลงร้าน + รายการบนร้านที่จับคู่แล้ว (เพิ่มสี = อ่านรหัสตัวเลือกของรายการนั้น) + ตารางจับคู่ SKU กับร้าน + ผลเทียบร้านรายคืน + รายการ "ไม่ลงร้านนี้"
 *   API: GET /api/creative-tasks/[id]/listing-check
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { loadImageAdds, loadReadinessParents, loadReadinessRules } from "@/lib/task-readiness-server";
import { countsAsDuplicate as isOnShop } from "@/lib/platform-listing-health";
import { shopVariantsOf } from "@/lib/platform-variant-match";
import { rawFromSlim, VARIANT_SELECT } from "@/lib/online-stock-server";
import { readinessOff, type ReadinessMode } from "@/lib/task-readiness";
import { syncTaskProgressStage } from "@/lib/task-progress-stage-server";
import { PRE_REVIEW_STATUSES } from "@/lib/task-review-flow";
import { listingShopItems, sellableTargets, shopCodeParts, shopWaiveKey, taskShops, waivedNote, LISTING_SHOPS, type ShopMark, type ListingShop, type ListingShopItem, type ParentShopFacts } from "@/lib/task-listing-check";

type Admin = ReturnType<typeof supabaseAdmin>;
export type ListingCheck = { mode: ReadinessMode; shops: ListingShopItem[]; platformIds: Partial<Record<ListingShop, string>>; parentIds: string[] };

const DESC_FIELDS = ["description", "english_description", "introduction", "introduction_en"];

export async function loadTaskListingCheck(admin: Admin, taskId: string): Promise<{ ok: true; data: ListingCheck | null } | { ok: false; status: number; error: string }> {
  const [{ data: tRow }, r, rules] = await Promise.all([
    admin.from("erp_creative_tasks").select("task_type, platforms, created_at").eq("id", taskId).maybeSingle(),
    loadReadinessParents(admin, taskId),
    loadReadinessRules(admin),
  ]);
  const task = tRow as { task_type: string | null; platforms: string[] | null; created_at: string | null } | null;
  if (!task) return { ok: false, status: 404, error: "ไม่พบงาน" };
  if (!r.ok) return { ok: false, status: r.status, error: r.error };
  if (readinessOff(rules, task.task_type) || !r.parents.length) return { ok: true, data: null };
  const shops = taskShops(task.platforms);
  if (!shops.length) return { ok: true, data: null };
  const mode: ReadinessMode = r.parents.find((p) => p.scope)?.scope?.mode ?? "new";
  const parentIds = r.parents.map((p) => p.id);
  const norm = (c: string | null | undefined) => String(c ?? "").toUpperCase().replace(/\s+/g, "");
  const { data: skuRows } = await admin.from("skus_v2").select("id, code, parent_sku_id").in("parent_sku_id", parentIds).not("is_active", "is", false);
  const skus = (skuRows ?? []) as { id: string; code: string | null; parent_sku_id: string }[];

  const { data: pfRows } = await admin.from("erp_platforms").select("id, code").in("code", [...LISTING_SHOPS]);
  const pfId = new Map<string, string>(((pfRows ?? []) as { id: string; code: string }[]).map((p) => [p.code, p.id]));
  const shopOfPf = new Map<string, ListingShop>([...pfId].map(([code, id]) => [id, code as ListingShop]));
  const pfIds = [...pfId.values()];

  const [drafts, catalog, skips] = await Promise.all([
    admin.from("platform_listing_drafts").select("parent_sku_id, platform_id, status, last_sync_status, platform_product_id").in("parent_sku_id", parentIds).in("platform_id", pfIds),
    admin.from("platform_catalog_listings").select("matched_parent_sku_id, platform_id, external_product_id, status").in("matched_parent_sku_id", parentIds).in("platform_id", pfIds).limit(500),
    admin.from("platform_listing_skips").select("parent_sku_id, platform_id, created_by, created_at").in("parent_sku_id", parentIds).in("platform_id", pfIds).is("deleted_at", null),
  ]);
  const listed = new Map<string, Set<ListingShop>>(), skipped = new Map<string, Set<ListingShop>>();
  const mark = (m: Map<string, Set<ListingShop>>, pid: string, pf: string) => { const s = shopOfPf.get(pf); if (!s) return; const set = m.get(pid) ?? new Set(); set.add(s); m.set(pid, set); };
  if (drafts.error || catalog.error || skips.error) throw drafts.error ?? catalog.error ?? skips.error;
  // รายการที่ร้านลบแล้ว/ฉบับร่าง/ถูกแบน = ไม่นับ (รวมร่างของเราที่ชี้ไปรายการนั้น)
  const catRows = (catalog.data ?? []) as { matched_parent_sku_id: string; platform_id: string; external_product_id: string | null; status: string | null }[];
  const gone = new Set(catRows.filter((x) => !isOnShop(x.status)).map((x) => `${x.platform_id}:${x.external_product_id}`));
  const live = catRows.filter((x) => isOnShop(x.status));
  const listingIds = new Map<string, Partial<Record<ListingShop, string[]>>>();
  for (const x of live) { const s = shopOfPf.get(x.platform_id); if (!s || !x.external_product_id) continue; const m = listingIds.get(x.matched_parent_sku_id) ?? {}; (m[s] ??= []).push(x.external_product_id); listingIds.set(x.matched_parent_sku_id, m); }
  for (const d of (drafts.data ?? []) as { parent_sku_id: string; platform_id: string; status: string | null; last_sync_status: string | null; platform_product_id: string | null }[])
    if (!(d.platform_product_id && gone.has(`${d.platform_id}:${d.platform_product_id}`)) && (d.status === "published" || d.last_sync_status === "success" || d.platform_product_id)) mark(listed, d.parent_sku_id, d.platform_id);
  for (const c of live) mark(listed, c.matched_parent_sku_id, c.platform_id);
  const skipRows = (skips.data ?? []) as { parent_sku_id: string; platform_id: string; created_by: string | null; created_at: string }[];
  for (const s of skipRows) mark(skipped, s.parent_sku_id, s.platform_id);
  // ใครตั้ง "ไม่ลงร้านนี้" เมื่อไร (โชว์ตอนชี้ป้าย) — อ่านชื่อไม่ได้ = ไม่โชว์ชื่อ
  const notSold: Partial<Record<ListingShop, ShopMark>> = {};
  if (skipRows.length) {
    const uids = [...new Set(skipRows.map((s) => s.created_by).filter(Boolean) as string[])];
    const { data: us } = uids.length ? await admin.from("user_profiles").select("id, display_name").in("id", uids) : { data: [] };
    const nameOf = new Map(((us ?? []) as { id: string; display_name: string | null }[]).map((u) => [u.id, u.display_name]));
    for (const s of skipRows) { const sh = shopOfPf.get(s.platform_id); if (sh && !((notSold[sh]?.at ?? "") > s.created_at)) notSold[sh] = { by: (s.created_by && nameOf.get(s.created_by)) || null, at: s.created_at }; }
  }
  // "ไม่ต้องอัปเดต" เฉพาะงานนี้ (ตารางข้ามข้อของงาน · ตัวโหลดความพร้อมอ่านมาให้แล้ว)
  const taskSkips = (r.parents.find((p) => p.skips)?.skips ?? {}) as Record<string, ShopMark | undefined>;
  const waived: Partial<Record<ListingShop, ShopMark>> = {};
  for (const s of shops) { const w = taskSkips[shopWaiveKey(s)]; if (w) waived[s] = w; }

  // เพิ่มสี: SKU สีใหม่ขึ้นร้านไหนแล้ว
  const skuShops: Record<string, ListingShop[]> = {};
  const codesKnown = new Map<string, Partial<Record<ListingShop, boolean>>>();
  const targetsOf = new Map<string, string[]>();
  if (mode === "add_color") {
    for (const p of r.parents) targetsOf.set(p.id, sellableTargets(p.scope?.targets ?? [], skus.filter((k) => k.parent_sku_id === p.id).map((k) => k.code ?? "")));
    const tset = new Set([...targetsOf.values()].flat());
    const put = (code: string, shop: ListingShop) => { if (tset.has(code) && !(skuShops[code] ??= []).includes(shop)) skuShops[code].push(shop); };
    // ① ตัวเลือกของรายการบนร้านจริง (ตัวอ่านกลาง shopVariantsOf)
    const perShop = await Promise.all(shops.filter((s) => pfId.has(s)).map(async (shop) => {
      const { data, error } = await admin.from("platform_catalog_listings").select(`id, status, matched_parent_sku_id, ${VARIANT_SELECT[shop]}`)
        .eq("platform_id", pfId.get(shop)!).in("matched_parent_sku_id", parentIds).limit(200);
      if (error) throw error;
      return { shop, rows: (data ?? []) as unknown as { status: string | null; matched_parent_sku_id: string }[] };
    }));
    for (const { shop, rows } of perShop) for (const row of rows) {
      if (!isOnShop(row.status)) continue;
      const codes = shopVariantsOf(shop, rawFromSlim(shop, row as never)).flatMap((v) => shopCodeParts(v.sku));
      const k = codesKnown.get(row.matched_parent_sku_id) ?? {}; k[shop] = !!k[shop] || codes.length > 0; codesKnown.set(row.matched_parent_sku_id, k);
      for (const c of codes) put(c, shop);
    }
    // ② ตารางจับคู่ SKU (รหัสบนร้านไม่ตรงรหัสในระบบ แต่คนจับคู่ไว้) — เฉพาะร้านที่ยังมีรายการอยู่
    const byId = new Map(skus.filter((k) => tset.has(norm(k.code))).map((k) => [k.id, k]));
    if (byId.size) {
      const { data: maps, error } = await admin.from("marketplace_sku_mappings").select("sku_id, platform").in("sku_id", [...byId.keys()]).eq("is_active", true);
      if (error) throw error;
      for (const m of (maps ?? []) as { sku_id: string; platform: string }[]) {
        const k = byId.get(m.sku_id), shop = m.platform as ListingShop;
        if (k && listed.get(k.parent_sku_id)?.has(shop)) put(norm(k.code), shop);
      }
    }
    // ลงแล้วตามร่างของเรา แต่ยังไม่มีรายการจากร้าน = ยังอ่านรหัสไม่ได้
    for (const [pid, set] of listed) { const k = codesKnown.get(pid) ?? {}; for (const s of set) k[s] ??= false; codesKnown.set(pid, k); }
  }
  // แก้ไขสี: แก้ในระบบล่าสุดเมื่อไร + ผลเทียบร้านรายคืน
  const editedAt = new Map<string, string>();
  const drift = new Map<string, Partial<Record<ListingShop, { checkedAt: string; issues: string[] }>>>();
  if (mode === "edit_color") {
    const ids = [...parentIds, ...skus.map((k) => k.id)];
    const parentOf = new Map<string, string>([...parentIds.map((id) => [id, id] as [string, string]), ...skus.map((k) => [k.id, k.parent_sku_id] as [string, string])]);
    let q = admin.from("entity_field_history").select("entity_id, field_key, kind, changed_at").in("entity_id", ids).in("kind", ["image", "field"])
      .in("field_key", ["gallery", "description_images", ...DESC_FIELDS]).order("changed_at", { ascending: false }).limit(500);
    if (task.created_at) q = q.gte("changed_at", task.created_at);
    const [{ data: hist }, adds, { data: dr }] = await Promise.all([
      q,
      loadImageAdds(admin, parentIds, skus.map((k) => k.id), task.created_at),
      admin.from("platform_listing_drift").select("parent_sku_id, platform_code, issues, checked_at").in("parent_sku_id", parentIds),
    ]);
    for (const h of [...((hist ?? []) as { entity_id: string; changed_at: string }[]), ...adds.map((a) => ({ entity_id: a.entity_id, changed_at: a.at }))]) {
      const pid = parentOf.get(h.entity_id); if (!pid) continue;
      if (!editedAt.has(pid) || editedAt.get(pid)! < h.changed_at) editedAt.set(pid, h.changed_at);
    }
    for (const d of (dr ?? []) as { parent_sku_id: string; platform_code: string; issues: string[] | null; checked_at: string }[]) {
      const s = d.platform_code as ListingShop;
      if (!(LISTING_SHOPS as readonly string[]).includes(s)) continue;
      const cur = drift.get(d.parent_sku_id) ?? {};
      const prev = cur[s];
      if (!prev || prev.checkedAt < d.checked_at) cur[s] = { checkedAt: d.checked_at, issues: d.issues ?? [] };
      drift.set(d.parent_sku_id, cur);
    }
  }

  const facts: ParentShopFacts[] = r.parents.map((p) => ({
    parentId: p.id, parentCode: p.code ?? "",
    listed: Object.fromEntries([...(listed.get(p.id) ?? [])].map((s) => [s, true])),
    skipped: Object.fromEntries([...(skipped.get(p.id) ?? [])].map((s) => [s, true])),
    targets: targetsOf.get(p.id) ?? [],
    skuShops, codesKnown: codesKnown.get(p.id), listingIds: listingIds.get(p.id),
    editedAt: editedAt.get(p.id) ?? null,
    drift: drift.get(p.id) ?? {},
  }));
  return { ok: true, data: { mode, parentIds, shops: listingShopItems(mode, shops, facts, { waived, notSold }), platformIds: Object.fromEntries(shops.map((s) => [s, pfId.get(s)])) as Partial<Record<ListingShop, string>> } };
}

// ── 🏬 จดผลชุด ② ลงในงาน (ป้าย "รอลงสินค้า x/y" บนการ์ดบอร์ด · lib/task-review-flow waitingListing) — เจ้าของเลือก 2026-12-14 ──
/** ผลลงร้าน → { done, total } (ร้านที่ข้าม = ครบ) · ไม่เช็กร้าน = null */
export function listingSummary(data: ListingCheck | null): { done: number; total: number } | null {
  if (!data || !data.shops.length) return null;
  return { done: data.shops.filter((s) => s.state === "ok" || s.state === "skipped").length, total: data.shops.length };
}
/** จดผลลงงาน (เขียนเฉพาะตอนค่าเปลี่ยน · ค่าเดิมแค่ขยับเวลา) */
export async function saveTaskListing(admin: Admin, taskId: string, v: { done: number; total: number } | null, cur?: { listing_done: number | null; listing_total: number | null }): Promise<boolean> {
  const done = v?.done ?? null, total = v?.total ?? null;
  const changed = !cur || cur.listing_done !== done || cur.listing_total !== total;
  await admin.from("erp_creative_tasks").update(changed ? { listing_done: done, listing_total: total, listing_at: new Date().toISOString() } : { listing_at: new Date().toISOString() }).eq("id", taskId);
  // 🪜 ผลร้านเปลี่ยน → รายละเอียดครบ ↔ ลงร้านครบ (เจ้าของเลือก 2026-12-16)
  if (changed) await syncTaskProgressStage(admin, taskId).catch(() => undefined);
  return changed;
}
/** เติมผลให้งานก่อนส่งตรวจที่รายละเอียดครบแล้วแต่ยังไม่เคยเช็กร้าน (หรือเช็กเกิน 6 ชม.) — ทีละไม่กี่งาน · คืนจำนวนที่ทำ */
export async function fillMissingListing(admin: Admin, limit = 6): Promise<number> {
  const stale = new Date(Date.now() - 6 * 3600_000).toISOString();
  const { data } = await admin.from("erp_creative_tasks").select("id, readiness_done, readiness_total, listing_done, listing_total, listing_at")
    .eq("is_active", true).in("status", [...PRE_REVIEW_STATUSES]).not("readiness_total", "is", null)
    .or(`listing_at.is.null,listing_at.lt.${stale}`).order("listing_at", { ascending: true, nullsFirst: true }).limit(limit * 4);
  type R = { id: string; readiness_done: number | null; readiness_total: number | null; listing_done: number | null; listing_total: number | null };
  const rows = ((data ?? []) as R[]).filter((x) => (x.readiness_total ?? 0) > 0 && (x.readiness_done ?? 0) >= (x.readiness_total ?? 0)).slice(0, limit);
  for (const row of rows) {
    try { const r = await loadTaskListingCheck(admin, row.id); if (r.ok) await saveTaskListing(admin, row.id, listingSummary(r.data), row); } catch { /* รอบหน้าลองใหม่ */ }
  }
  return rows.length;
}
/** บรรทัดบอกคนอนุมัติว่าร้านไหนกด "ไม่ต้องอัปเดต" (การ์ด Discord) · ไม่มี/โหลดไม่ได้ = null */
export async function taskWaivedNote(admin: Admin, taskId: string): Promise<string | null> {
  try { const r = await loadTaskListingCheck(admin, taskId); return r.ok && r.data ? waivedNote(r.data.mode, r.data.shops)?.th ?? null : null; } catch { return null; }
}
/** ด่านก่อนเข้า "รอตรวจ": ร้านยังไม่ครบ → รายชื่อร้านที่ขาด · ครบ/ไม่เช็กร้าน/โหลดไม่ได้ = null (ไม่กัน) · จดผลลงงานด้วย */
export async function listingGateMissing(admin: Admin, taskId: string): Promise<string[] | null> {
  const r = await loadTaskListingCheck(admin, taskId);
  if (!r.ok) return null;
  await saveTaskListing(admin, taskId, listingSummary(r.data)).catch(() => undefined);
  const shops = r.data?.shops ?? [];
  if (!shops.length) return null;
  const miss = shops.filter((s) => s.state !== "ok" && s.state !== "skipped").map((s) => s.label);
  return miss.length ? miss : null;
}
