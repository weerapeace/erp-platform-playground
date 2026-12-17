/**
 * คลังแพลตฟอร์ม รอบ 3 ฝั่ง server — ยอดที่แพลตฟอร์มบอก (ภาพถ่ายล่าสุด) เพื่อเทียบกับคลังในระบบ (เจ้าของเลือก 2026-12-17: แหล่งยอด C + ข้อเสนอ 1-4)
 *   ดึงตรงจาก Shopee (หลัก): get_item_base_info ทุกสินค้าในร้าน (ครั้งละ 50) → get_model_list เฉพาะสินค้าที่เกี่ยว
 *     (มีของในคลัง/ระหว่างทาง · เคยขายแบบ Shopee ส่ง · อยู่ในใบส่งของ · หรือ Shopee บอกว่ามีของในคลังมัน) → stock_info_v2.shopee_stock
 *   อัปโหลดไฟล์ Seller Center (สำรอง): หน้าจออ่านไฟล์เอง ส่งมาแค่ [{code, qty}] → จับคู่รหัส SKU / รหัสร้าน
 *   เก็บภาพถ่ายล่าสุดที่ ui_config key platform_wh_snapshot:<ร้าน> (ข้อมูลจดซ้ำได้ ไม่ใช่เอกสาร) · ⚠️ อ่านจากร้านอย่างเดียว ไม่แก้อะไรบนร้าน
 *   ปรับยอดให้ตรง = หน้าจอเรียกปรับสต๊อกกลาง (/api/online-stock/adjust · ย้อนได้) ไม่ได้ปรับในไฟล์นี้
 *   เทียบอัตโนมัติวันละ 2 รอบ (พ่วง /api/cron/stock-daily) → ยอดไม่ตรง = กระดิ่งกลาง (erp_notify · event stock.platform_wh_mismatch) วันละครั้ง
 *     เตือนเฉพาะร้านที่เปิดตัดอัตโนมัติแล้ว (ก่อนกรอกยอดตั้งต้นไม่ตรงทุกตัว เตือนไปก็ไม่มีประโยชน์)
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { writeAudit } from "@/lib/audit";
import { ruleRecipients } from "@/lib/notify-recipients";
import { loadStockMappings } from "@/lib/online-stock-server";
import { shopeeGetItemBaseInfo, shopeeGetModelList, shopeeWarehouseStock } from "@/lib/shopee";
import { getPlatformId } from "@/app/api/lazada/shared";
import { shopeeTokenOrReason } from "@/app/api/shopee/shared";
import { enabledPlatformWarehouses, platformWhOf, reconcileRows, mismatchCount, REF_PLATFORM_SALE, type PlatformSnapshot, type PlatformWhDef } from "@/lib/platform-warehouse";
import { PlatformWhError, type Actor } from "@/lib/platform-warehouse-server";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = SupabaseClient<any, any, any>;
const chunks = <T,>(xs: T[], n: number): T[][] => { const out: T[][] = []; for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n)); return out; };
const snapKey = (code: string) => `platform_wh_snapshot:${code}`;
const bkkDate = (ms: number) => new Date(ms + 7 * 3600_000).toISOString().slice(0, 10);
export const PLATFORM_WH_MISMATCH_EVENT = "stock.platform_wh_mismatch";

export async function loadSnapshot(admin: Admin, platform: string): Promise<PlatformSnapshot | null> {
  const { data } = await admin.from("ui_config").select("value").eq("key", snapKey(platform)).maybeSingle();
  const v = (data as { value?: unknown } | null)?.value;
  return v && typeof v === "object" && Array.isArray((v as PlatformSnapshot).rows) ? v as PlatformSnapshot : null;
}
async function saveSnapshot(admin: Admin, platform: string, snap: PlatformSnapshot) {
  const { error } = await admin.from("ui_config").upsert({ key: snapKey(platform), value: snap, updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) throw new Error(error.message);
}

async function whIdsOf(admin: Admin, def: PlatformWhDef) {
  const { data } = await admin.from("erp_playground_warehouses").select("id, code, auto_deduct_from").in("code", [def.stock, def.transit]);
  const rows = (data ?? []) as { id: string; code: string; auto_deduct_from: string | null }[];
  const stock = rows.find((r) => r.code === def.stock); const transit = rows.find((r) => r.code === def.transit);
  if (!stock || !transit) throw new PlatformWhError(`ยังไม่มีคลัง ${def.label} ในระบบ`, 500);
  return { stock: stock.id, transit: transit.id, autoFrom: stock.auto_deduct_from };
}

/** SKU ที่ "เกี่ยวกับคลังแพลตฟอร์ม" — ต้องรู้ยอดที่แพลตฟอร์มเสมอ (แม้เป็น 0) */
async function relevantSkuIds(admin: Admin, def: PlatformWhDef): Promise<Set<string>> {
  const w = await whIdsOf(admin, def);
  const ids = new Set<string>();
  const { data: bal } = await admin.from("erp_playground_stock_balances").select("product_id").in("warehouse_id", [w.stock, w.transit]).neq("qty_on_hand", 0);
  for (const r of (bal ?? []) as { product_id: string }[]) ids.add(r.product_id);
  const { data: mv } = await admin.from("erp_playground_stock_movements").select("product_id").eq("reference_type", REF_PLATFORM_SALE).limit(5000);
  for (const r of (mv ?? []) as { product_id: string }[]) ids.add(r.product_id);
  const { data: sh } = await admin.from("platform_wh_shipments").select("id").eq("platform_code", def.code).is("deleted_at", null).neq("status", "cancelled");
  for (const c of chunks(((sh ?? []) as { id: string }[]).map((s) => s.id), 200)) {
    const { data: ln } = await admin.from("platform_wh_shipment_lines").select("sku_id").in("shipment_id", c);
    for (const r of (ln ?? []) as { sku_id: string }[]) ids.add(r.sku_id);
  }
  if (def.fulfilledFlags.length) {
    const { data: os } = await admin.from("platform_orders").select("id").in(`raw->${def.code}->>fulfillment_flag`, def.fulfilledFlags).limit(5000);
    for (const c of chunks(((os ?? []) as { id: string }[]).map((o) => o.id), 200)) {
      const { data: it } = await admin.from("platform_order_items").select("matched_sku_id").in("order_id", c).not("matched_sku_id", "is", null);
      for (const r of (it ?? []) as { matched_sku_id: string }[]) ids.add(r.matched_sku_id);
    }
  }
  return ids;
}

/** รหัส → SKU (รหัส SKU ตรงตัว ก่อน · รองลงมา = การจับคู่รหัสร้าน) */
async function skuResolver(admin: Admin, platform: string, codes: string[]): Promise<Map<string, { id: string; code: string }>> {
  const out = new Map<string, { id: string; code: string }>();
  for (const c of chunks([...new Set(codes)], 300)) {
    const { data } = await admin.from("skus_v2").select("id, code").in("code", c);
    for (const s of (data ?? []) as { id: string; code: string }[]) out.set(s.code, s);
  }
  const left = codes.filter((c) => !out.has(c));
  if (left.length) {
    const want = new Set(left); const viaMap = new Map<string, string>();
    for (const m of (await loadStockMappings(admin)).values()) if (m.platform === platform && m.sku_id && m.is_active !== false && want.has(m.marketplace_sku) && !viaMap.has(m.marketplace_sku)) viaMap.set(m.marketplace_sku, m.sku_id);
    const ids = [...new Set(viaMap.values())]; const codeOf = new Map<string, string>();
    for (const c of chunks(ids, 300)) { const { data } = await admin.from("skus_v2").select("id, code").in("id", c); for (const s of (data ?? []) as { id: string; code: string }[]) codeOf.set(s.id, s.code); }
    for (const [mk, id] of viaMap) out.set(mk, { id, code: codeOf.get(id) ?? mk });
  }
  return out;
}

type ListingLite = { brand_id: string; item_id: string; item_sku: string | null; has_model: boolean; models: { sku: string | null; model_id: string }[] };

/** ดึงยอดคลัง Shopee ตรงจาก Shopee (อ่านอย่างเดียว) */
export async function fetchShopeeSnapshot(admin: Admin, actor: Actor | null, budgetMs = 45_000): Promise<PlatformSnapshot> {
  const def = platformWhOf("shopee"); if (!def) throw new PlatformWhError("ยังไม่ได้เปิดคลัง Shopee");
  const t0 = Date.now();
  const pid = await getPlatformId(admin, "shopee");
  if (!pid) throw new PlatformWhError("ไม่พบแพลตฟอร์ม Shopee ในระบบ", 500);
  const listings: ListingLite[] = [];
  for (let off = 0; ; off += 1000) {
    const { data, error } = await admin.from("platform_catalog_listings").select("brand_id, external_product_id, raw").eq("platform_id", pid).range(off, off + 999);
    if (error) throw new Error(error.message);
    for (const r of (data ?? []) as { brand_id: string | null; external_product_id: string | null; raw: { shopee?: { item_sku?: string | null; has_model?: boolean; models?: { sku?: string | null; model_id?: string }[] } } | null }[]) {
      const s = r.raw?.shopee; if (!s || !r.brand_id || !r.external_product_id) continue;
      listings.push({ brand_id: r.brand_id, item_id: r.external_product_id, item_sku: s.item_sku ?? null, has_model: !!s.has_model, models: (s.models ?? []).filter((m) => m.model_id).map((m) => ({ sku: m.sku ?? null, model_id: String(m.model_id) })) });
    }
    if ((data ?? []).length < 1000) break;
  }
  const relevant = await relevantSkuIds(admin, def);
  const allCodes = listings.flatMap((l) => [l.item_sku, ...l.models.map((m) => m.sku)]).filter((c): c is string => !!c);
  const resolve = await skuResolver(admin, "shopee", allCodes);
  const errors: string[] = []; const found = new Map<string, { sku_id: string; code: string; qty: number }>();
  const add = (code: string | null, qty: number | null) => {
    if (!code || qty === null) return; const s = resolve.get(code); if (!s) return;
    const prev = found.get(s.id); found.set(s.id, { sku_id: s.id, code: s.code, qty: (prev?.qty ?? 0) + qty });
  };

  const byBrand = new Map<string, ListingLite[]>();
  for (const l of listings) { const xs = byBrand.get(l.brand_id) ?? []; xs.push(l); byBrand.set(l.brand_id, xs); }
  for (const [brandId, ls] of byBrand) {
    const tok = await shopeeTokenOrReason(admin, brandId, pid, actor?.id ?? null);
    if (!tok.ok) { errors.push(tok.reason); continue; }
    // 1) ทุกสินค้า (ครั้งละ 50) → สินค้าไม่มีตัวเลือก = ได้ยอดเลย · มีตัวเลือกและ Shopee บอกว่ามีของในคลังมัน = ต้องดูรายตัวเลือก
    const needModels = new Set<string>();
    for (const l of ls) if (l.has_model && l.models.some((m) => m.sku && resolve.has(m.sku) && relevant.has(resolve.get(m.sku)!.id))) needModels.add(l.item_id);
    const byId = new Map(ls.map((l) => [l.item_id, l]));
    for (const c of chunks(ls.map((l) => l.item_id), 50)) {
      if (Date.now() - t0 > budgetMs) { errors.push("หมดเวลาก่อนอ่านครบทุกสินค้า — กดดึงอีกครั้ง"); break; }
      try {
        for (const it of await shopeeGetItemBaseInfo(tok.accessToken, tok.shopId, c)) {
          const id = String(it.item_id ?? ""); const l = byId.get(id); if (!l) continue;
          const q = shopeeWarehouseStock(it);
          if (l.has_model || it.has_model === true) { if (q && q > 0) needModels.add(id); }
          else add(l.item_sku, q ?? (relevant.has(resolve.get(l.item_sku ?? "")?.id ?? "") ? 0 : null));
        }
      } catch (e) { errors.push(`อ่านสินค้าไม่สำเร็จ: ${(e as Error).message}`.slice(0, 200)); }
    }
    // 2) ตัวเลือกของสินค้าที่เกี่ยว (ทีละ 4 พร้อมกัน)
    const todo = [...needModels];
    for (const c of chunks(todo, 4)) {
      if (Date.now() - t0 > budgetMs) { errors.push(`หมดเวลา — อ่านตัวเลือกยังไม่ครบ (${todo.length} สินค้า) กดดึงอีกครั้ง`); break; }
      await Promise.all(c.map(async (itemId) => {
        try {
          const r = await shopeeGetModelList(tok.accessToken, tok.shopId, itemId);
          for (const m of r.model) {
            const mo = m as Record<string, unknown>; const code = typeof mo.model_sku === "string" ? mo.model_sku.trim() : null;
            add(code, shopeeWarehouseStock(mo));
          }
        } catch (e) { errors.push(`อ่านตัวเลือกสินค้า ${itemId} ไม่สำเร็จ: ${(e as Error).message}`.slice(0, 200)); }
      }));
    }
  }
  const rows = [...found.values()].filter((r) => r.qty !== 0 || relevant.has(r.sku_id));
  const have = new Set(rows.map((r) => r.sku_id));
  const missIds = [...relevant].filter((id) => !have.has(id));
  const missing: string[] = [];
  for (const c of chunks(missIds, 300)) { const { data } = await admin.from("skus_v2").select("code").in("id", c); for (const s of (data ?? []) as { code: string }[]) missing.push(s.code); }
  const prev = await loadSnapshot(admin, def.code);
  return { at: new Date().toISOString(), source: "api", actor: actor?.name ?? null, rows: rows.sort((a, b) => a.code.localeCompare(b.code)), missing: missing.sort(), errors: [...new Set(errors)].slice(0, 20), notified_date: prev?.notified_date ?? null };
}

/** กดดึงจากหน้าจอ → เก็บภาพถ่าย + ลงประวัติ */
export async function refreshFromApi(admin: Admin, platform: string, actor: Actor): Promise<PlatformSnapshot> {
  const def = platformWhOf(platform); if (!def) throw new PlatformWhError("ไม่รู้จักร้านนี้");
  if (def.code !== "shopee") throw new PlatformWhError(`ยังดึงยอดจาก ${def.label} ตรงไม่ได้ — ใช้อัปโหลดไฟล์แทน`);
  const snap = await fetchShopeeSnapshot(admin, actor);
  if (!snap.rows.length && snap.errors.length) throw new PlatformWhError(snap.errors[0]);
  await saveSnapshot(admin, def.code, snap);
  await writeAudit(admin, { action: "import", entityType: "platform_wh_snapshot", entityId: null, actorId: actor.id, actorName: actor.name, metadata: { platform: def.code, source: "api", skus: snap.rows.length, missing: snap.missing.length, errors: snap.errors.slice(0, 5) } });
  return snap;
}

/** อัปโหลดไฟล์ Seller Center (หน้าจออ่านไฟล์แล้ว) → จับคู่รหัส → เก็บภาพถ่าย */
export async function saveFromFile(admin: Admin, platform: string, body: { file_name?: unknown; rows?: unknown }, actor: Actor): Promise<PlatformSnapshot> {
  const def = platformWhOf(platform); if (!def) throw new PlatformWhError("ไม่รู้จักร้านนี้");
  const raw = Array.isArray(body.rows) ? body.rows : [];
  const m = new Map<string, number>();
  for (const r of raw.slice(0, 20000)) {
    const o = r as { code?: unknown; qty?: unknown }; const code = String(o.code ?? "").trim(); const q = Number(o.qty);
    if (code && Number.isFinite(q)) m.set(code, (m.get(code) ?? 0) + Math.max(0, Math.round(q)));
  }
  if (!m.size) throw new PlatformWhError("ไม่พบแถวที่มีรหัส SKU และจำนวน — ตรวจว่าเลือกคอลัมน์ถูก");
  const resolve = await skuResolver(admin, def.code, [...m.keys()]);
  const found = new Map<string, { sku_id: string; code: string; qty: number }>(); const missing: string[] = [];
  for (const [code, qty] of m) {
    const s = resolve.get(code); if (!s) { missing.push(code); continue; }
    const prev = found.get(s.id); found.set(s.id, { sku_id: s.id, code: s.code, qty: (prev?.qty ?? 0) + qty });
  }
  const prev = await loadSnapshot(admin, def.code);
  const snap: PlatformSnapshot = { at: new Date().toISOString(), source: "file", file_name: String(body.file_name ?? "").slice(0, 120) || null, actor: actor.name, rows: [...found.values()].sort((a, b) => a.code.localeCompare(b.code)), missing: missing.sort().slice(0, 500), errors: [], notified_date: prev?.notified_date ?? null };
  await saveSnapshot(admin, def.code, snap);
  await writeAudit(admin, { action: "import", entityType: "platform_wh_snapshot", entityId: null, actorId: actor.id, actorName: actor.name, metadata: { platform: def.code, source: "file", file: snap.file_name, skus: snap.rows.length, unknown_codes: missing.length } });
  return snap;
}

/** ข้อมูลหน้าเทียบยอด: ภาพถ่าย + ข้อมูลสินค้า (ชื่อ/สี/รูป) ของ SKU ในภาพถ่าย */
export async function loadReconcile(admin: Admin, platform: string): Promise<{ snapshot: PlatformSnapshot | null; skus: Record<string, { name: string | null; color: string | null; image_key: string | null }> }> {
  const def = platformWhOf(platform); if (!def) throw new PlatformWhError("ไม่รู้จักร้านนี้");
  const snapshot = await loadSnapshot(admin, def.code);
  const skus: Record<string, { name: string | null; color: string | null; image_key: string | null }> = {};
  for (const c of chunks((snapshot?.rows ?? []).map((r) => r.sku_id), 300)) {
    const { data } = await admin.from("skus_v2").select("id, name_th, color_th, cover_image_r2_key").in("id", c);
    for (const s of (data ?? []) as { id: string; name_th: string | null; color_th: string | null; cover_image_r2_key: string | null }[]) skus[s.id] = { name: s.name_th, color: s.color_th, image_key: s.cover_image_r2_key };
  }
  return { snapshot, skus };
}

/** วันละ 2 รอบ (พ่วงตัวจดสต๊อกรายวัน): ดึงยอดทุกร้านที่ดึงตรงได้ → เก็บภาพถ่าย → ไม่ตรง + เปิดตัดอัตโนมัติอยู่ = กระดิ่ง วันละครั้ง */
export async function runPlatformWhDaily(admin: Admin): Promise<{ platform: string; skus: number; mismatch: number; notified: number; error: string | null }[]> {
  const out: { platform: string; skus: number; mismatch: number; notified: number; error: string | null }[] = [];
  for (const def of enabledPlatformWarehouses()) {
    if (def.code !== "shopee") continue;
    try {
      const w = await whIdsOf(admin, def);
      const snap = await fetchShopeeSnapshot(admin, null, 40_000);
      if (!snap.rows.length && snap.errors.length) { out.push({ platform: def.code, skus: 0, mismatch: 0, notified: 0, error: snap.errors[0] }); continue; }
      const { data: bal } = await admin.from("erp_playground_stock_balances").select("product_id, qty_on_hand").eq("warehouse_id", w.stock).neq("qty_on_hand", 0);
      const codeOf = new Map(snap.rows.map((r) => [r.sku_id, r.code]));
      const ours = ((bal ?? []) as { product_id: string; qty_on_hand: number }[]).map((b) => ({ sku_id: b.product_id, code: codeOf.get(b.product_id) ?? b.product_id, stock: Number(b.qty_on_hand) || 0 }));
      const rows = reconcileRows(ours, snap);
      const mm = mismatchCount(rows);
      const today = bkkDate(Date.now());
      let notified = 0;
      if (mm > 0 && w.autoFrom && snap.notified_date !== today) {
        const { ids } = await ruleRecipients(admin, PLATFORM_WH_MISMATCH_EVENT);
        const top = rows.filter((r) => r.diff).slice(0, 5).map((r) => `${r.code} (${r.diff! > 0 ? "+" : ""}${r.diff})`).join(" · ");
        if (ids.length) {
          const { error } = await admin.rpc("erp_notify", {
            p_user_ids: ids, p_event_type: PLATFORM_WH_MISMATCH_EVENT,
            p_title: `คลัง ${def.label} ยอดไม่ตรง ${mm} รายการ`,
            p_body: `ยอดที่ ${def.label} บอก ต่างจากในระบบ: ${top}${mm > 5 ? " …" : ""} — เปิดแท็บคลัง ${def.label} › เทียบยอด แล้วกด "ปรับให้ตรง" (ย้อนได้)`,
            p_link_url: "/master/online-stock?tab=platform", p_entity_type: "platform_wh_snapshot", p_entity_id: null, p_priority: "normal",
          });
          if (error) console.error("[platform-wh daily] notify:", error.message); else { notified = ids.length; snap.notified_date = today; }
        }
      }
      await saveSnapshot(admin, def.code, snap);
      out.push({ platform: def.code, skus: snap.rows.length, mismatch: mm, notified, error: snap.errors[0] ?? null });
    } catch (e) { out.push({ platform: def.code, skus: 0, mismatch: 0, notified: 0, error: (e as Error).message.slice(0, 200) }); }
  }
  return out;
}
