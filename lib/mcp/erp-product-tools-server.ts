/**
 * 🧩 สเปก MCP เต็ม รอบ A (เจ้าของเลือก 2026-12-03) — ให้ Claude กรอก/แก้ได้เหมือนหน้า ERP
 *   add_skus            = เพิ่ม SKU ลูก (สี/แบบ) ในสินค้าเดิม · ราคาได้ · ย้อน = ปิดใช้ (ไม่ลบ)
 *   rename_sku_code     = แก้รหัส SKU เฉพาะตัวที่ยังไม่ถูกใช้ (ไม่มีสต๊อก/ออเดอร์/ร้าน/ใบซื้อ) · ย้อนได้
 *   check_shop_prices   = เทียบราคาบนร้านจริงกับ ERP (อ่านอย่างเดียว · ข้อมูลรอบดึงล่าสุด)
 *   describe_fields     = ทุกช่องของหน้าสินค้า/SKU (ทะเบียน field กลาง) → Claude กรอกได้ไหม ด้วยเครื่องมือไหน + ช่องไหนว่าง
 *   listing_draft_fields / edit_listing_draft = ช่องที่แต่ละร้านขอ (หมวดร้าน · ช่องเฉพาะหมวด · น้ำหนัก · จุดเด่น Lazada)
 *                         เขียนลงร่างลงร้าน (ตัวช่วยลงร้านเดิมเห็นทันที) · ย้อน = ร่างกลับเป็นแบบเดิม (undo_last)
 * ทุกตัวที่บันทึก: พรีวิวก่อน → confirm → บันทึก + audit (changes) → ตอบผลจริง + ความพร้อมลงร้านล่าสุด
 */
import { appBaseUrl } from "@/lib/app-url";
import { writeAudit } from "@/lib/audit";
import { viaLabel, type AiConnectCtx } from "@/lib/ai-connect-server";
import { ADMIN_ONLY_FIELDS, AI_PARENT_EXTRA_FIELDS, AI_SKU_FIELDS, AI_TEXT_FIELDS, priceWarnings } from "@/lib/ai-connect";
import { currentBrandOf } from "@/lib/product-brand-server";
import { getFieldAccessForRole } from "@/lib/field-permissions";
import { searchParentSkus } from "@/lib/parent-sku-search-server";
import { looksSpoken, spokenToCode } from "@/lib/voice-code";
import { checkCreateReadiness } from "@/lib/platform-create-readiness-server";
import { creatorOf } from "@/lib/platform-create-registry";
import { loadListingContext } from "@/lib/product-listing-context";
import { normalizePriceRule, platformPrice } from "@/lib/platform-listing-builder";
import { loadPlatformByCode } from "@/app/api/product-platforms/shared";
import { prepareListings } from "@/app/api/product-platforms/prepare/run";
import { loadLazadaCreate } from "@/app/api/lazada/create-product/load";
import { lazAttrDisplay, lazAttrEditable, lazAttrFindDef, lazAttrValueProblem, type LazadaAttrDef } from "@/lib/lazada-listing-edit";
import { loadShopeeCreate } from "@/app/api/shopee/create-product/load";
import { SHOPEE_BRAND_NONE } from "@/lib/shopee-create-plan";
import { SHOP_BRAND_NONE, isNoBrandName } from "@/lib/shop-brand-names";
import { loadTiktokCreate } from "@/app/api/tiktok-shop/create-product/load";
import { buildLineCreate } from "@/lib/line-create-payload";
import { shopeeAttrStateOf } from "@/lib/shopee-listing-edit";
import type { TtsAttrField, TtsAttrState, TtsAttrVal } from "@/lib/tiktok-attrs";
import { attrGroupOf, attrsByName, freeAttrHits } from "@/lib/listing-attr-panel";
import { suggestText } from "@/lib/attr-suggest";
import { shopCode } from "@/lib/mcp/erp-listing-tools-server";

type Content = { type: "text"; text: string };
type Result = { content: Content[]; isError?: boolean };
const json = (v: unknown): Result => ({ content: [{ type: "text", text: JSON.stringify(v, null, 1) }] });
const err = (msg: string): Result => ({ content: [{ type: "text", text: msg }], isError: true });
const str = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : typeof v === "number" ? String(v) : "");
const T = (ctx: AiConnectCtx, th: string, en: string) => (ctx.lang === "th" ? th : en);
const link = (p: string) => `${appBaseUrl()}${p}`;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CODE_RE = /^[A-Za-z0-9][A-Za-z0-9._\-/ ]{0,39}$/;

export const PRODUCT_TOOLS = [
  {
    name: "add_skus",
    title: "Add child SKUs (new colours/variants) to an existing product",
    description: "Add colour/variant SKUs to an existing Parent SKU: code (optional — default next <parent>-NN), color_th, color (English), list_price, fake_price. Call WITHOUT confirm first (preview + duplicate check + price warnings), then confirm=true after a yes. Needs products.create and a direct-save connection. undo_last switches them off (not deleted).",
    inputSchema: {
      type: "object",
      properties: {
        product: { type: "string" },
        skus: { type: "array", items: { type: "object", properties: { code: { type: "string" }, color_th: { type: "string" }, color: { type: "string" }, list_price: { type: "number" }, fake_price: { type: "number" } }, additionalProperties: false } },
        confirm: { type: "boolean" },
      },
      required: ["product", "skus"], additionalProperties: false,
    },
    annotations: { readOnlyHint: false },
  },
  {
    name: "rename_sku_code",
    title: "Change a SKU code (only if the SKU is not used yet)",
    description: "Change a child SKU's code — allowed only when the SKU has no stock movements, no orders, no shop listing, no purchase lines and no marketplace mapping (otherwise those records would no longer match). Call WITHOUT confirm first (it checks and says why not), then confirm=true. undo_last puts the old code back.",
    inputSchema: { type: "object", properties: { sku: { type: "string" }, new_code: { type: "string" }, confirm: { type: "boolean" } }, required: ["sku", "new_code"], additionalProperties: false },
    annotations: { readOnlyHint: false },
  },
  {
    name: "check_shop_prices",
    title: "Compare prices on the shops with the ERP",
    description: "For one product: each shop's price per option (from the last shop sync) vs the price the ERP would send (selling price / full price + the draft's price rule). Lists mismatches and options missing on the shop. Read-only. Data age is shown — the shops are re-synced on a schedule.",
    inputSchema: { type: "object", properties: { product: { type: "string" } }, required: ["product"], additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
  {
    name: "describe_fields",
    title: "All fields of the product page and whether you can fill them",
    description: "Every field the ERP product form has (Parent SKU + child SKU, from the ERP field registry) with: label, key, which tool fills it (save_product_text / save_product_fields / add_skus / images…) or why not (computed by the ERP, cost data, structured editor), and — if product is given — whether it's empty for that product. Use it instead of guessing.",
    inputSchema: { type: "object", properties: { product: { type: "string" } }, additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
  {
    name: "listing_draft_fields",
    title: "What a shop still needs for this product (fields you can fill)",
    description: "For one product × one shop (shopee / tiktok / lazada / line): the shop category, the required category fields (attributes) still empty with their allowed options, current values, weight, and every missing item — read from the same checker as the ERP listing wizard. TikTok fields also carry source (where the current value came from: saved in draft / carried from the old category / shop default / product data), group 'safety' (batteries · dangerous goods) and suggested (free matches from the product name/description for EMPTY fields — a hint, not a fact). Before filling: tell the user each value you propose AND its source, wait for a yes, then edit_listing_draft. Never guess a value you can't back up from the product data, photos or the user — leave it EMPTY and say so.",
    inputSchema: { type: "object", properties: { product: { type: "string" }, shop: { type: "string" } }, required: ["product", "shop"], additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
  {
    name: "edit_listing_draft",
    title: "Fill shop-specific fields in the listing draft",
    description: "Write shop-specific values into the product's listing draft (never sent to the shop): category (shop category name or id — searched in the shop's category list), attrs [{name, value}] (category fields — use names/options from listing_draft_fields; several values comma-separated), weight_kg (shop parcel weight), highlights (Lazada), title / description, brand — the ERP product brand never changes: Shopee 'none' = send as \"No brand\" (use when Shopee says \"The brand is invalid\"), 'auto' = back to the shop brand; Lazada 'none' = \"No Brand\", 'auto' = the brand name this shop uses (per-brand setting → the name the brand's products on Lazada already use → ERP name without the bracket text), or an exact Lazada brand name (e.g. 'Louis Montini' when Lazada says brandProp / brand not registered). Call WITHOUT confirm first (preview old → new), then confirm=true after a yes. Returns what is still missing for that shop. undo_last restores the draft.",
    inputSchema: {
      type: "object",
      properties: {
        product: { type: "string" }, shop: { type: "string" },
        category: { type: "string" },
        attrs: { type: "array", items: { type: "object", properties: { name: { type: "string" }, value: { type: "string" } }, required: ["name", "value"], additionalProperties: false } },
        weight_kg: { type: "number" }, highlights: { type: "string" }, title: { type: "string" }, description: { type: "string" },
        brand: { type: "string", description: "'none' | 'auto' (Shopee, Lazada) or an exact brand name (Lazada only)" },
        confirm: { type: "boolean" },
      },
      required: ["product", "shop"], additionalProperties: false,
    },
    annotations: { readOnlyHint: false },
  },
] as const;
export type ProductToolName = (typeof PRODUCT_TOOLS)[number]["name"];
export const isProductTool = (v: string): v is ProductToolName => PRODUCT_TOOLS.some((t) => t.name === v);

export async function runProductTool(ctx: AiConnectCtx, name: ProductToolName, args: Record<string, unknown>): Promise<Result> {
  if (!ctx.can("products.view")) return err("This account has no permission to view products (products.view).");
  if (name === "add_skus") return addSkus(ctx, args);
  if (name === "rename_sku_code") return renameSku(ctx, args);
  if (name === "check_shop_prices") return shopPrices(ctx, args);
  if (name === "describe_fields") return describeFields(ctx, args);
  if (name === "listing_draft_fields") return draftFields(ctx, args);
  return editDraft(ctx, args);
}

/* ─────────── หาสินค้า / SKU ─────────── */
type P = { id: string; code: string; name: string; brand_id: string | null };
async function findProduct(ctx: AiConnectCtx, raw: unknown): Promise<P | null> {
  const q = str(raw, 80);
  if (!q) return null;
  const code = UUID.test(q) ? q : ((looksSpoken(q) ? spokenToCode(q) : null) ?? q);
  const sel = "id, code, name_th, brand_id";
  let { data } = UUID.test(code)
    ? await ctx.admin.from("parent_skus_v2").select(sel).eq("id", code).limit(1)
    : await ctx.admin.from("parent_skus_v2").select(sel).ilike("code", code.replace(/[%_]/g, "")).not("is_active", "is", false).limit(1);
  if (!(data ?? []).length) {
    const kid = (await searchParentSkus(ctx.admin, code, 3)).find((h) => (h.matched_sku ?? "").toLowerCase() === code.toLowerCase());
    if (kid) ({ data } = await ctx.admin.from("parent_skus_v2").select(sel).eq("id", kid.id).limit(1));
  }
  const r = ((data ?? []) as { id: string; code: string; name_th: string | null; brand_id: string | null }[])[0];
  return r ? { id: r.id, code: r.code, name: r.name_th ?? r.code, brand_id: r.brand_id } : null;
}

/** ความพร้อมลงร้านล่าสุด (A6) — ทุกร้านที่มีตัวสร้าง · ช้าเกิน = ข้าม */
export async function shopReadinessBrief(ctx: AiConnectCtx, parentId: string, codes: string[] = []): Promise<Record<string, string>> {
  try {
    const rs = await Promise.race([
      checkCreateReadiness(ctx.admin, parentId, codes, ctx.user.id),
      new Promise<null>((r) => setTimeout(() => r(null), 12000)),
    ]);
    if (!rs) return {};
    return Object.fromEntries(rs.map((r) => [creatorOf(r.code)?.label ?? r.code, r.on_shop ? "on the shop — the shop still shows the old values: OFFER update_listed_product to send the new name/description/photos/price there" : r.error ? "check failed" : r.missing.length ? `missing: ${r.missing.slice(0, 4).join(" · ")}${r.missing.length > 4 ? " …" : ""}` : "ready to list"]));
  } catch { return {}; }
}

/* ─────────── add_skus ─────────── */
async function addSkus(ctx: AiConnectCtx, args: Record<string, unknown>): Promise<Result> {
  if (!ctx.can("products.create")) return err("Adding SKUs needs products.create.");
  if (ctx.mode !== "direct") return err("This connection can't add SKUs (save mode is not direct). Ask a manager or add them in the ERP.");
  const p = await findProduct(ctx, args.product);
  if (!p) return err(`Product "${str(args.product, 80)}" not found.`);
  const { data: kids } = await ctx.admin.from("skus_v2").select("code").eq("parent_sku_id", p.id);
  const existing = ((kids ?? []) as { code: string }[]).map((k) => k.code.toUpperCase());
  let n = existing.map((c) => Number((new RegExp(`^${p.code.toUpperCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}-(\\d+)$`).exec(c) ?? [])[1] ?? 0)).reduce((a, b) => Math.max(a, b), 0);
  const want = (Array.isArray(args.skus) ? args.skus : []).slice(0, 30) as Record<string, unknown>[];
  if (!want.length) return err("Give at least one SKU (color_th / color / code).");
  const rows = want.map((s) => {
    const code = (str(s.code, 40) || `${p.code}-${String(++n).padStart(2, "0")}`).toUpperCase().replace(/\s+/g, "");
    const num = (v: unknown) => (v == null || String(v).trim() === "" ? null : Number(String(v).replace(/[,฿\s]/g, "")));
    return { code, color_th: str(s.color_th, 80) || null, color: str(s.color, 80) || null, list_price: num(s.list_price), fake_price: num(s.fake_price) };
  });
  const problems: string[] = [];
  const codes = rows.map((r) => r.code);
  for (const r of rows) {
    if (!CODE_RE.test(r.code)) problems.push(`${r.code}: รหัสใช้ได้แค่อังกฤษ ตัวเลข - _ .`);
    if (r.list_price != null && !Number.isFinite(r.list_price)) problems.push(`${r.code}: ราคาขายไม่ถูกต้อง`);
  }
  const dupIn = codes.find((c, i) => codes.indexOf(c) !== i); if (dupIn) problems.push(`${dupIn} ซ้ำในรายการ`);
  const { data: clash } = await ctx.admin.from("skus_v2").select("code").in("code", codes);
  for (const c of (clash ?? []) as { code: string }[]) problems.push(`${c.code} มีอยู่แล้ว`);
  const warnings = priceWarnings(rows.map((r) => ({ code: r.code, list_price: r.list_price, fake_price: r.fake_price })));
  const preview = rows.map((r) => `${r.code} — ${[r.color_th, r.color].filter(Boolean).join(" / ") || "(ไม่มีชื่อสี)"}${r.list_price != null ? ` · ${r.list_price} บาท` : ""}${r.fake_price ? ` (เต็ม ${r.fake_price})` : ""}`);
  if (args.confirm !== true || problems.length) {
    return json({
      say: problems.length ? T(ctx, `ยังเพิ่มไม่ได้ครับ: ${problems.join(" · ")}`, `Can't add yet: ${problems.join(" · ")}`) : T(ctx, `เพิ่ม SKU ${rows.length} ตัวใน ${p.code} ยืนยันไหมครับ`, `Add ${rows.length} SKU(s) to ${p.code}. Confirm?`),
      product: p.code, will_add: preview, problems: problems.length ? problems : undefined, price_warnings: warnings.length ? warnings : undefined,
      next: problems.length ? "Fix with the user, then call again." : "Show the list (and any price warnings), call again with confirm=true after a yes.",
    });
  }
  const { data: ins, error } = await ctx.admin.from("skus_v2").insert(rows.map((r) => ({
    code: r.code, name_th: [p.name, r.color_th].filter(Boolean).join(" "), parent_sku_id: p.id, color: r.color, color_th: r.color_th,
    list_price: r.list_price, fake_price: r.fake_price, is_active: true, sale_ok: true, purchase_ok: true,
  }))).select("id, code");
  if (error) return err(`The ERP couldn't add the SKUs: ${error.message}`);
  const added = (ins ?? []) as { id: string; code: string }[];
  await writeAudit(ctx.admin, {
    action: "ai_connect.sku_add", entityType: "parent_skus_v2", entityId: p.id, actorId: ctx.user.id, actorName: ctx.user.name,
    metadata: { code: p.code, sku_ids: added.map((a) => a.id), skus: added.map((a) => a.code), via: viaLabel(ctx.token.client), changes: { skus_added: { old: null, new: added.map((a) => a.code).join(", ") } } },
  });
  return json({
    say: T(ctx, `เพิ่ม SKU ${added.length} ตัวใน ${p.code} แล้วครับ`, `Added ${added.length} SKU(s) to ${p.code}.`), result: "saved", added: added.map((a) => a.code),
    shops: await shopReadinessBrief(ctx, p.id), erp_link: link(`/master/parent-skus?open=${p.id}`), undo: "undo_last switches them off (not deleted).",
  });
}
export async function undoSkuAdd(ctx: AiConnectCtx, m: Record<string, unknown>): Promise<{ ok: boolean; note: string }> {
  const ids = (Array.isArray(m.sku_ids) ? m.sku_ids : []).map(String).filter((x) => UUID.test(x));
  if (!ids.length) return { ok: false, note: "nothing to undo" };
  const { error } = await ctx.admin.from("skus_v2").update({ is_active: false, updated_at: new Date().toISOString() }).in("id", ids);
  if (error) return { ok: false, note: "couldn't switch the SKUs off" };
  await writeAudit(ctx.admin, { action: "update", entityType: "skus_v2", entityId: ids[0], actorId: ctx.user.id, actorName: ctx.user.name, metadata: { via: "ai_connect undo_last", ai_client: viaLabel(ctx.token.client), skus: m.skus, changes: { is_active: { old: true, new: false } } } });
  return { ok: true, note: `${ids.length} SKU(s) switched off (restorable on the SKU page)` };
}

/* ─────────── rename_sku_code ─────────── */
/** ที่ที่อ้างรหัส/ตัว SKU อยู่ → ถ้ามี = ห้ามเปลี่ยนรหัส */
async function skuUsage(ctx: AiConnectCtx, id: string, code: string): Promise<string[]> {
  const cnt = async (table: string, col: string, val: string, ilike = false): Promise<number> => {
    let q = ctx.admin.from(table).select("*", { count: "exact", head: true });
    q = ilike ? q.ilike(col, val.replace(/[%_]/g, "")) : q.eq(col, val);
    const { count, error } = await q;
    return error ? 0 : count ?? 0;
  };
  const checks: [string, Promise<number>][] = [
    ["ความเคลื่อนไหวสต๊อก", cnt("sku_stock_movements", "sku_id", id)],
    ["ยอดสต๊อก", cnt("sku_stock_balances", "sku_id", id)],
    ["ออเดอร์จากร้าน", cnt("platform_order_items", "sku_code", code, true)],
    ["ออเดอร์หน้าเว็บ", cnt("store_order_items", "sku_code", code, true)],
    ["สินค้าบนร้าน", cnt("platform_catalog_listings", "sku_code", code, true)],
    ["การจับคู่ร้าน", cnt("marketplace_sku_mappings", "sku_id", id)],
    ["ใบซื้อ/ใบรับ", cnt("purchase_voucher_lines_v2", "item_sku_id", id)],
    ["ออเดอร์ตัวแทน", cnt("dealer_order_lines", "sku_id", id)],
    ["ออเดอร์ลูกค้า (portal)", cnt("portal_order_lines", "sku_id", id)],
  ];
  const res = await Promise.all(checks.map(async ([label, p]) => [label, await p] as const));
  return res.filter(([, n]) => n > 0).map(([label, n]) => `${label} ${n}`);
}
async function renameSku(ctx: AiConnectCtx, args: Record<string, unknown>): Promise<Result> {
  if (!ctx.can("products.edit")) return err("Changing a SKU code needs products.edit.");
  if (ctx.mode !== "direct") return err("This connection can't change SKU codes (save mode is not direct).");
  const old = str(args.sku, 40).toUpperCase();
  const next = str(args.new_code, 40).toUpperCase().replace(/\s+/g, "");
  if (!CODE_RE.test(next)) return err("The new code may use only English letters, digits and - _ .");
  const { data: s } = await ctx.admin.from("skus_v2").select("id, code, parent_sku_id").ilike("code", old.replace(/[%_]/g, "")).limit(1);
  const sku = ((s ?? []) as { id: string; code: string; parent_sku_id: string }[])[0];
  if (!sku) return err(`SKU ${old} not found.`);
  if (sku.code.toUpperCase() === next) return json({ say: T(ctx, "รหัสเดิมอยู่แล้วครับ", "It already has that code."), result: "nothing_changed" });
  const { data: taken } = await ctx.admin.from("skus_v2").select("id").ilike("code", next).limit(1);
  if ((taken ?? []).length) return err(`${next} is already used by another SKU.`);
  const used = await skuUsage(ctx, sku.id, sku.code);
  if (used.length) return json({ say: T(ctx, `เปลี่ยนรหัส ${sku.code} ไม่ได้ครับ ถูกใช้อยู่ที่ ${used.join(" · ")}`, `Can't change ${sku.code} — it is used in: ${used.join(" · ")}`), result: "blocked", used_in: used, why: "Those records reference this code; changing it would break the link. Add a new SKU instead if needed." });
  // สูตร BOM ที่ใช้รหัสนี้ — ไม่ห้ามเปลี่ยน (DB trigger trg_bom_lines_follow_sku เปลี่ยนรหัสในสูตรตามให้เอง) แต่บอกผู้ใช้ก่อนยืนยัน
  const { data: bl } = await ctx.admin.from("bom_lines").select("bom_code").eq("component_sku", sku.code).not("is_active", "is", false).limit(2000);
  const bomLines = (bl ?? []) as { bom_code: string }[]; const bomCount = new Set(bomLines.map((b) => b.bom_code)).size;
  const bomNote = bomCount ? T(ctx, ` · รหัสนี้อยู่ในสูตรผลิต (BOM) ${bomCount} สูตร — สูตรจะเปลี่ยนเป็นรหัสใหม่ให้เอง`, ` · used in ${bomCount} BOM(s) — they will switch to the new code automatically`) : "";
  if (args.confirm !== true) return json({ say: T(ctx, `เปลี่ยนรหัส ${sku.code} → ${next} ยืนยันไหมครับ`, `Change ${sku.code} → ${next}. Confirm?`) + bomNote, will_change: { old: sku.code, new: next }, used_in_boms: bomCount, next: "Call again with confirm=true after a yes." });
  const { error } = await ctx.admin.from("skus_v2").update({ code: next, updated_at: new Date().toISOString() }).eq("id", sku.id);
  if (error) return err(`The ERP couldn't change the code: ${error.message}`);
  await writeAudit(ctx.admin, { action: "ai_connect.sku_rename", entityType: "skus_v2", entityId: sku.id, actorId: ctx.user.id, actorName: ctx.user.name, metadata: { old_code: sku.code, new_code: next, code: next, via: viaLabel(ctx.token.client), changes: { code: { old: sku.code, new: next } } } });
  return json({ say: T(ctx, `เปลี่ยนรหัสเป็น ${next} แล้วครับ`, `Code changed to ${next}.`) + bomNote, result: "saved", used_in_boms: bomCount, old: sku.code, new: next, erp_link: link(`/master/parent-skus?open=${sku.parent_sku_id}`), undo: "undo_last puts the old code back." });
}
export async function undoSkuRename(ctx: AiConnectCtx, id: string | null, m: Record<string, unknown>): Promise<{ ok: boolean; note: string }> {
  const oldCode = String(m.old_code ?? "");
  if (!id || !oldCode) return { ok: false, note: "nothing to undo" };
  const { data: taken } = await ctx.admin.from("skus_v2").select("id").eq("code", oldCode).neq("id", id).limit(1);
  if ((taken ?? []).length) return { ok: false, note: `${oldCode} is now used by another SKU` };
  const { error } = await ctx.admin.from("skus_v2").update({ code: oldCode, updated_at: new Date().toISOString() }).eq("id", id);
  if (error) return { ok: false, note: "couldn't restore the code" };
  await writeAudit(ctx.admin, { action: "update", entityType: "skus_v2", entityId: id, actorId: ctx.user.id, actorName: ctx.user.name, metadata: { via: "ai_connect undo_last", ai_client: viaLabel(ctx.token.client), changes: { code: { old: m.new_code, new: oldCode } } } });
  return { ok: true, note: `code back to ${oldCode}` };
}

/* ─────────── check_shop_prices ─────────── */
async function shopPrices(ctx: AiConnectCtx, args: Record<string, unknown>): Promise<Result> {
  const p = await findProduct(ctx, args.product);
  if (!p) return err(`Product "${str(args.product, 80)}" not found.`);
  const access = await getFieldAccessForRole(ctx.admin, "skus_v2", ctx.user.role);
  if (access.hiddenCols.includes("list_price")) return err("This account can't see prices.");
  const lc = await loadListingContext(ctx.admin, p.id);
  const variants = lc.variants.filter((v) => v.is_active !== false && v.sale_ok !== false);
  const shops = lc.platforms.filter((pf) => lc.matchedListings[pf.id]).map((pf) => {
    const m = lc.matchedListings[pf.id];
    const d = (lc.drafts[pf.id] ?? null) as { extra?: Record<string, unknown> } | null;
    const rule = normalizePriceRule(d?.extra?.price_rule ?? null);
    const rows: Record<string, unknown>[] = []; const issues: string[] = [];
    for (const v of variants) {
      const sv = m.shop_variants.find((x) => (x.sku ?? "").toUpperCase() === v.code.toUpperCase());
      const erpSale = (v.sale_price ?? 0) > 0 ? platformPrice(Number(v.sale_price), rule) : null;
      const erpFull = (v.fake_price ?? 0) > 0 ? platformPrice(Number(v.fake_price), rule) : null;
      if (!sv) { rows.push({ sku: v.code, erp: erpSale, shop: "not on the shop" }); issues.push(`${v.code} ไม่มีบนร้าน`); continue; }
      const shopSale = sv.salePrice ?? sv.price; const shopFull = sv.salePrice != null ? sv.price : null;
      const okSale = erpSale == null || shopSale == null || Math.abs(Number(shopSale) - erpSale) < 0.5;
      const okFull = erpFull == null || shopFull == null || Math.abs(Number(shopFull) - erpFull) < 0.5;
      if (!okSale) issues.push(`${v.code} ราคาขายบนร้าน ${shopSale} · ERP ${erpSale}`);
      if (!okFull) issues.push(`${v.code} ราคาเต็มบนร้าน ${shopFull} · ERP ${erpFull}`);
      rows.push({ sku: v.code, erp_selling: erpSale, shop_selling: shopSale, erp_full: erpFull, shop_full: shopFull, match: okSale && okFull });
    }
    return { shop: pf.name_th, listing: m.external_id, synced: m.imported_at?.slice(0, 16).replace("T", " ") ?? null, price_rule: rule.mode === "pct" ? `+${rule.pct}%` : "same as ERP", mismatches: issues.length ? issues : undefined, rows };
  });
  const bad = shops.filter((s) => s.mismatches?.length);
  return json({
    say: !shops.length ? T(ctx, `${p.code} ยังไม่อยู่บนร้านไหนเลยครับ`, `${p.code} isn't on any shop yet.`)
      : bad.length ? T(ctx, `ราคาไม่ตรง ${bad.length} ร้าน: ${bad.map((s) => s.shop).join(", ")}`, `Prices differ on ${bad.length} shop(s): ${bad.map((s) => s.shop).join(", ")}`)
      : T(ctx, `ราคาตรงกับ ERP ทุกร้านครับ (${shops.length} ร้าน)`, `Prices match the ERP on all ${shops.length} shop(s).`),
    product: p.code, shops, note: "Shop prices come from the last sync (time shown). Fix ERP prices with save_product_fields; changing prices on the shop itself is done in the ERP shop drawer.",
    erp_link: link(`/master/parent-skus?open=${p.id}`),
  });
}

/* ─────────── describe_fields ─────────── */
const HOW: Record<string, string> = {
  ...Object.fromEntries(AI_TEXT_FIELDS.map((f) => [f.key, "save_product_text"])),
  ...Object.fromEntries(AI_PARENT_EXTRA_FIELDS.map((f) => [f.key, "save_product_fields"])),
  category_id: "save_product_fields", cover_image_r2_key: "product images (get_product_images · image tools)", png_image_r2_key: "product images",
  brand_id: "save_product_fields fields.brand_name (admins only · get_field_options field=brand)",
};
const NOT: Record<string, string> = {
  name_platform: "computed by the ERP from the name", name_platform_en: "computed by the ERP", platform_description: "computed by the ERP", platform_description_en: "computed by the ERP",
  size_summary: "computed by the ERP from the sizes", fits: "structured editor in the ERP", compartments: "structured editor in the ERP",
  code: "fixed — new products via create_product_draft", id: "system",
  is_active: "archive/restore in the ERP", created_at: "system", updated_at: "system", file_location: "internal file path (ERP)",
  shopee_url: "filled by shop sync", lazada_url: "filled by shop sync", tiktok_url: "filled by shop sync",
};
const SKU_HOW: Record<string, string> = {
  ...Object.fromEntries(AI_SKU_FIELDS.map((f) => [f.key, "save_product_fields skus[]"])),
  code: "rename_sku_code (only unused SKUs) · add_skus for new ones", cover_image_r2_key: "product images",
};
const COST_RE = /cost|^final_price$|^sale_price$|^fake_price$|standard_price|material_cost|labor_cost|overhead/;
async function describeFields(ctx: AiConnectCtx, args: Record<string, unknown>): Promise<Result> {
  const { data: mods } = await ctx.admin.from("erp_modules").select("id, table_name").in("table_name", ["parent_skus_v2", "skus_v2"]);
  const modBy = new Map(((mods ?? []) as { id: string; table_name: string }[]).map((m) => [m.id, m.table_name]));
  const { data: flds } = await ctx.admin.from("erp_module_fields").select("module_id, column_name, field_label, ui_field_type, is_required, display_order, show_in_form")
    .in("module_id", [...modBy.keys()]).eq("is_active", true).order("display_order");
  const rows = ((flds ?? []) as { module_id: string; column_name: string | null; field_label: string | null; ui_field_type: string | null; is_required: boolean | null; show_in_form: boolean | null }[])
    .filter((f) => f.column_name && f.show_in_form !== false);
  const p = args.product ? await findProduct(ctx, args.product) : null;
  const [pAcc, sAcc] = await Promise.all([getFieldAccessForRole(ctx.admin, "parent_skus_v2", ctx.user.role), getFieldAccessForRole(ctx.admin, "skus_v2", ctx.user.role)]);
  let cur: Record<string, unknown> | null = null; let skuRows: Record<string, unknown>[] = [];
  if (p) {
    const pCols = rows.filter((f) => modBy.get(f.module_id) === "parent_skus_v2" && !pAcc.hiddenCols.includes(f.column_name!) && !COST_RE.test(f.column_name!)).map((f) => f.column_name!);
    const sCols = rows.filter((f) => modBy.get(f.module_id) === "skus_v2" && !sAcc.hiddenCols.includes(f.column_name!) && !/standard_price/.test(f.column_name!)).map((f) => f.column_name!);
    const [{ data: pr }, { data: sr }] = await Promise.all([
      ctx.admin.from("parent_skus_v2").select([...new Set(["id", ...pCols])].join(",")).eq("id", p.id).maybeSingle(),
      ctx.admin.from("skus_v2").select([...new Set(["code", ...sCols])].join(",")).eq("parent_sku_id", p.id).not("is_active", "is", false),
    ]);
    cur = (pr ?? null) as unknown as Record<string, unknown> | null; skuRows = (sr ?? []) as unknown as Record<string, unknown>[];
  }
  const empty = (v: unknown) => v == null || String(v).trim() === "" || (Array.isArray(v) && !v.length) || (typeof v === "object" && v !== null && !Array.isArray(v) && !Object.keys(v).length);
  const brandName = p && cur && !empty(cur.brand_id) ? (await currentBrandOf(ctx.admin, p.id))?.name ?? undefined : undefined;   // แบรนด์โชว์เป็นชื่อ ไม่ใช่รหัส
  const out = (table: "parent_skus_v2" | "skus_v2") => rows.filter((f) => modBy.get(f.module_id) === table).map((f) => {
    const k = f.column_name!;
    const hidden = (table === "parent_skus_v2" ? pAcc : sAcc).hiddenCols.includes(k);
    const cost = table === "parent_skus_v2" ? COST_RE.test(k) && k !== "fake_price" : /standard_price/.test(k);
    const adminOnly = table === "parent_skus_v2" && ADMIN_ONLY_FIELDS.has(k) && ctx.user.role !== "admin";
    const how = adminOnly ? undefined : table === "parent_skus_v2" ? HOW[k] : SKU_HOW[k];
    const why = hidden ? "no permission to see" : cost ? "cost data — edit in the ERP (cost permission)" : adminOnly ? "admins only (the brand decides which shop accounts the product lists on)" : (table === "parent_skus_v2" ? NOT[k] : undefined) ?? (how ? undefined : "not available to the assistant yet — edit in the ERP");
    const row: Record<string, unknown> = { key: k, label: f.field_label ?? k, can_fill: !!how && !hidden && !cost, how: how && !hidden && !cost ? how : undefined, why_not: !how || hidden || cost ? why : undefined, required: f.is_required || undefined };
    if (p && !hidden && !cost) {
      if (table === "parent_skus_v2" && cur && k in cur) row.empty = empty(cur[k]);
      if (table === "parent_skus_v2" && k === "brand_id" && brandName) row.value = brandName;
      if (table === "skus_v2" && skuRows.length && k in skuRows[0]) { const e = skuRows.filter((r) => empty(r[k])).map((r) => String(r.code)); row.empty_in = e.length ? e : undefined; }
    }
    return row;
  });
  const parent = out("parent_skus_v2"), sku = out("skus_v2");
  return json({
    say: T(ctx, `หน้าสินค้ามี ${parent.length} ช่อง (กรอกได้ ${parent.filter((r) => r.can_fill).length}) · SKU ${sku.length} ช่อง (กรอกได้ ${sku.filter((r) => r.can_fill).length})`, `Product page: ${parent.length} fields (${parent.filter((r) => r.can_fill).length} fillable) · SKU: ${sku.length} (${sku.filter((r) => r.can_fill).length} fillable)`),
    product: p?.code, parent_fields: parent, sku_fields: sku,
    empty_fillable: p ? parent.filter((r) => r.can_fill && r.empty).map((r) => r.label) : undefined,
  });
}

/* ─────────── listing_draft_fields / edit_listing_draft ─────────── */
type ShopLoad = {
  code: string; platformId: string; category: { id: string | null; label: string | null; src: string };
  missing: string[]; fields: TtsAttrField[] | null; values: TtsAttrState | Record<string, string>;
  lazadaMissingAttrs?: string[]; weightKg: number | null;
  /** Lazada: ช่องของหมวดที่กรอกได้ (ดึงสด · null = ดึงไม่ได้) + ค่าที่ Lazada จะไม่รับ */
  lazDefs?: LazadaAttrDef[] | null; lazadaInvalid?: string[];
  /** Shopee: แบรนด์ที่จะส่ง (id 0 = ไม่มีแบรนด์) · Lazada: id 1 = มีชื่อ / 0 = No Brand */ brand?: { id: number; name: string; src: string } | null;
  /** TikTok: ค่าแต่ละช่องมาจากไหน (draft · carried · default · product) · ช่องที่หมวดใหม่ไม่มี · ข้อความชื่อ+รายละเอียด (ไว้จับคำแนะนำ) */
  attrSources?: Record<string, string>; attrLost?: string[]; attrText?: string;
};
async function loadShop(ctx: AiConnectCtx, code: string, parentId: string): Promise<ShopLoad | { error: string }> {
  if (code === "lazada") {
    const r = await loadLazadaCreate(ctx.admin, parentId, ctx.user.id);
    if (!r.ok) return { error: r.error };
    const b = r.preview.brand;
    return {
      code, platformId: r.platformId, category: r.preview.category, missing: [...r.blockers, ...r.preview.missing], fields: null, values: r.preview.attrs.values,
      lazadaMissingAttrs: r.preview.attrs.missingRequired, lazadaInvalid: r.preview.attrs.invalid ?? [], lazDefs: r.attrDefs ? r.attrDefs.filter(lazAttrEditable) : null,
      weightKg: r.preview.package.weight, brand: { id: b.noBrand ? 0 : 1, name: b.value, src: b.src },
    };
  }
  if (code === "shopee") {
    const r = await loadShopeeCreate(ctx.admin, parentId, ctx.user.id);
    if (!r.ok) return { error: r.error };
    const pv = r.preview as unknown as { category: ShopLoad["category"]; missing: string[]; attrs: { fields: TtsAttrField[]; values: TtsAttrState }; weight?: { kg?: number | null }; brand?: { id: number; name: string; src: string } };
    return { code, platformId: r.platformId, category: pv.category, missing: [...r.blockers, ...pv.missing], fields: pv.attrs.fields, values: pv.attrs.values, weightKg: pv.weight?.kg ?? null, brand: pv.brand ?? null };
  }
  if (code === "tiktok") {
    const r = await loadTiktokCreate(ctx.admin, parentId, ctx.user.id);
    if (!r.ok) return { error: r.error };
    const pv = r.preview as unknown as { category: ShopLoad["category"]; missing: string[]; name?: { value?: string }; description?: { value?: string }; attrs: { fields: TtsAttrField[]; values: TtsAttrState; sources?: Record<string, string>; lost?: string[] }; package?: { weight?: number | null } };
    return {
      code, platformId: r.platformId, category: pv.category, missing: [...r.blockers, ...pv.missing], fields: pv.attrs.fields, values: pv.attrs.values, weightKg: pv.package?.weight ?? null,
      attrSources: pv.attrs.sources ?? {}, attrLost: pv.attrs.lost ?? [], attrText: suggestText(pv.name?.value, pv.description?.value),
    };
  }
  if (code === "line_shopping") {
    const b = await buildLineCreate(ctx.admin, parentId);
    if (!b.ok) return { error: b.error };
    return { code, platformId: b.preview.platform_id, category: b.preview.category, missing: [...b.preview.blockers, ...b.preview.missing], fields: null, values: {}, weightKg: null };
  }
  return { error: "unknown shop" };
}
const attrValText = (vals: TtsAttrVal[] | undefined) => (vals ?? []).map((v) => v.name ?? v.id).filter(Boolean).join(", ");

async function draftFields(ctx: AiConnectCtx, args: Record<string, unknown>): Promise<Result> {
  if (!ctx.can("products.platforms.view")) return err("No permission to view shop listings.");
  const code = shopCode(args.shop);
  if (!code || !creatorOf(code)) return err("Unknown shop. Use shopee / tiktok / lazada / line.");
  const p = await findProduct(ctx, args.product);
  if (!p) return err(`Product "${str(args.product, 80)}" not found.`);
  const s = await loadShop(ctx, code, p.id);
  if ("error" in s) return err(s.error);
  // TikTok: ค่ามาจากไหน + คำแนะนำฟรี (จับคำจากชื่อ/รายละเอียด · เฉพาะช่องว่าง) — ให้ AI ในแชตบอกแหล่งที่มาก่อนให้ผู้ใช้ยืนยัน (เจ้าของเลือก 2026-12-07 ข้อ 5)
  const SRC_LABEL: Record<string, string> = { draft: "saved in draft", carried: "carried from the previous category (same field name)", default: "shop default", product: "from product data" };
  const hints = code === "tiktok" && s.fields && s.attrText ? new Map(freeAttrHits(s.fields, s.values as TtsAttrState, s.attrText).map((h) => [h.fieldId, h.values.map((v) => v.name).join(", ")])) : null;
  const fields = s.fields ? s.fields.map((f) => {
    const cur = attrValText((s.values as TtsAttrState)[f.id]);
    const src = cur && s.attrSources ? SRC_LABEL[s.attrSources[f.id] ?? ""] : undefined;
    const sug = !cur ? hints?.get(f.id) : undefined;
    return {
      name: f.name, required: f.required || undefined, multiple: f.multiple || undefined, free_text: f.customizable || undefined, number: f.numeric || undefined, current: cur || "EMPTY",
      source: src, group: code === "tiktok" && attrGroupOf({ name: f.name, required: false }) === "safety" ? "safety" : undefined,
      suggested: sug ? { value: sug, source: "matched in the product name/description" } : undefined,
      options: f.options.length ? f.options.slice(0, 40).map((o) => o.name) : undefined, more_options: f.options.length > 40 ? f.options.length - 40 : undefined,
    };
  }).sort((a, b) => Number(!!b.required && b.current === "EMPTY") - Number(!!a.required && a.current === "EMPTY")) : undefined;
  // Lazada: ช่องของหมวดจริง (ชื่อในระบบ + ชื่อที่โชว์ + ตัวเลือก) — เดิมส่งแค่ค่าปัจจุบัน → Claude ใช้ชื่อที่โชว์ ("Material") บันทึก ตัวตรวจหาไม่เจอ (PK40 · 2026-12-07)
  const lazVals = s.values as Record<string, string>;
  const lazFields = code === "lazada" && s.lazDefs ? s.lazDefs.map((d) => {
    const strict = (d.input_type === "singleSelect" || d.input_type === "multiSelect") && d.choices.length > 0;
    return {
      name: d.name, label: d.label, required: d.required || undefined, multiple: /multi/i.test(d.input_type) || undefined,
      pick_from_options: strict || undefined, free_text: !strict && d.input_type !== "numeric" ? true : undefined, number: d.input_type === "numeric" || undefined,
      current: lazAttrDisplay(d, lazVals[d.name]) || "EMPTY", problem: lazAttrValueProblem(d, lazVals[d.name]) ?? undefined,
      options: d.choices.length ? d.choices.slice(0, 40).map((c) => c.name || c.en) : undefined, more_options: d.choices.length > 40 ? d.choices.length - 40 : undefined,
    };
  }).sort((a, b) => Number(!!b.required && (b.current === "EMPTY" || !!b.problem)) - Number(!!a.required && (a.current === "EMPTY" || !!a.problem))) : undefined;
  return json({
    product: p.code, shop: creatorOf(code)?.label, category: s.category, weight_kg: s.weightKg,
    brand: s.brand ? { sends: s.brand.id > 0 ? s.brand.name : "No brand", why: s.brand.src, change: code === "lazada" ? "edit_listing_draft brand='none' (No Brand), 'auto', or an exact Lazada brand name" : "edit_listing_draft brand='none' (No brand) or 'auto'" } : undefined,
    missing: s.missing.length ? s.missing : "nothing — ready to list",
    category_fields: fields ?? lazFields ?? (code === "lazada" ? { current: s.values, still_empty_required: s.lazadaMissingAttrs, note: "Couldn't load Lazada's field list right now — retry later before filling" } : undefined),
    invalid_values: code === "lazada" && s.lazadaInvalid?.length ? s.lazadaInvalid : undefined,
    lost_fields: s.attrLost?.length ? { fields: s.attrLost, note: "The category changed: these old values have no matching field in the new category and will NOT be sent — tell the user." } : undefined,
    attr_rules: code === "tiktok" ? "Propose a value only with its source (product name/description, photos, product data, shop default, or the user). Bags, belts, wallets and other non-electric items: batteries / dangerous goods = 'No' (say it is the usual default for non-electric goods). Anything you can't back up (e.g. exact material %, certificates, origin when unknown) → leave EMPTY and ask the user. Show the list, wait for a yes, then edit_listing_draft." : undefined,
    no_draft_yet: /ยังไม่ได้ดึงเข้าร่าง/.test(s.category.src) ? "The central category is already mapped to this shop — prepare_listing pulls it into the draft." : undefined,
    how: "Fill with edit_listing_draft (category = shop category name/id; attrs [{name, value}] using these names/options; weight_kg). Product data itself (sizes, weight, prices, photos) is fixed on the product with save_product_fields / image tools.",
  });
}

async function editDraft(ctx: AiConnectCtx, args: Record<string, unknown>): Promise<Result> {
  if (!ctx.can("products.platforms.edit")) return err("Editing listing drafts needs products.platforms.edit.");
  if (ctx.mode === "read") return err("This connection is read-only.");
  const code = shopCode(args.shop);
  if (!code || !creatorOf(code)) return err("Unknown shop. Use shopee / tiktok / lazada / line.");
  const p = await findProduct(ctx, args.product);
  if (!p) return err(`Product "${str(args.product, 80)}" not found.`);
  const pf = await loadPlatformByCode(ctx.admin, code);
  if (!pf) return err("That shop is switched off in the ERP.");
  const s = await loadShop(ctx, code, p.id);
  if ("error" in s) return err(s.error);

  const changes: Record<string, { old: unknown; new: unknown }> = {};
  const problems: string[] = [];
  const patch: Record<string, unknown> = {};
  const extraPatch: Record<string, unknown> = {};
  // หมวดของร้าน (รายการหมวดจริงของร้าน)
  const cq = str(args.category, 120);
  if (cq) {
    const byId = /^\d+$/.test(cq);
    const { data: cats } = byId
      ? await ctx.admin.from("platform_category_options").select("external_id, name_th, name_en").eq("platform_id", pf.id).eq("external_id", cq).limit(1)
      : await ctx.admin.from("platform_category_options").select("external_id, name_th, name_en").eq("platform_id", pf.id).or(`name_th.ilike.%${cq.replace(/[%_,()]/g, "")}%,name_en.ilike.%${cq.replace(/[%_,()]/g, "")}%`).limit(8);
    const list = (cats ?? []) as { external_id: string; name_th: string | null; name_en: string | null }[];
    const exact = list.find((c) => [c.name_th, c.name_en].some((n) => (n ?? "").toLowerCase() === cq.toLowerCase()));
    const hit = exact ?? (list.length === 1 ? list[0] : null);
    if (!hit && !list.length) {
      // ไม่เจอ → เสนอหมวดของร้าน (คำใดคำหนึ่งตรง · ไม่มี = หมวดชั้นบน) ให้ผู้ใช้เลือก
      const words = cq.split(/s+/).filter((x) => x.length >= 2).slice(0, 3);
      let sugg: { external_id: string; name_th: string | null; name_en: string | null }[] = [];
      for (const wd of words) {
        const { data: d2 } = await ctx.admin.from("platform_category_options").select("external_id, name_th, name_en").eq("platform_id", pf.id).or(`name_th.ilike.%${wd.replace(/[%_,()]/g, "")}%,name_en.ilike.%${wd.replace(/[%_,()]/g, "")}%`).limit(10);
        sugg = [...sugg, ...((d2 ?? []) as typeof sugg)];
      }
      if (!sugg.length) { const { data: d3 } = await ctx.admin.from("platform_category_options").select("external_id, name_th, name_en").eq("platform_id", pf.id).not("name_th", "ilike", "%>%").limit(40); sugg = (d3 ?? []) as typeof sugg; }
      problems.push(`ไม่พบหมวด "${cq}" ของ ${pf.name_th} — หมวดที่มี: ${sugg.slice(0, 25).map((c) => `${c.external_id} ${c.name_th ?? c.name_en}`).join(" | ")}`);
    } else if (!hit) problems.push(`หมวด "${cq}" ตรงหลายหมวด: ${list.map((c) => `${c.external_id} ${c.name_th ?? c.name_en}`).join(" | ")}`);
    else { const path = `${hit.external_id} · ${hit.name_th ?? hit.name_en ?? ""}`.trim(); patch.category_path = path; changes.category = { old: s.category.label, new: path }; }
  }
  // ช่องเฉพาะหมวด
  const attrsIn = (Array.isArray(args.attrs) ? args.attrs : []) as { name?: unknown; value?: unknown }[];
  if (attrsIn.length) {
    if (code === "lazada") {
      // ตรวจกับช่องของหมวดจริงเหมือน Shopee/TikTok (PK40 2026-12-07: เดิมบันทึกตามชื่อที่ส่งมา "Material" → ตัวตรวจหาไม่เจอ · ค่าไม่อยู่ในตัวเลือกก็ผ่าน)
      const cur = { ...(s.values as Record<string, string>) };
      const defs = s.lazDefs ?? null;
      let changed = 0;
      for (const a of attrsIn) {
        const n = str(a.name, 80); const v = str(a.value, 300); if (!n || !v) continue;
        if (!defs) { problems.push(`ดึงช่องของหมวด Lazada ไม่ได้ตอนนี้ — ยังไม่บันทึก "${n}" (ลองใหม่อีกครั้ง)`); continue; }
        const d = lazAttrFindDef(defs, n);
        if (!d) { problems.push(`ไม่มีช่อง "${n}" ในหมวดนี้ — ช่องที่มี: ${defs.slice(0, 30).map((x) => `${x.label} (${x.name})`).join(", ")}`); continue; }
        const prob = lazAttrValueProblem(d, v);
        if (prob) { problems.push(prob); continue; }
        changes[`attr:${d.label}`] = { old: cur[d.name] ?? null, new: v };
        cur[d.name] = v; changed++;
        if (n !== d.name) delete cur[n];
      }
      if (changed) extraPatch.lazada_attrs = cur;
    } else if (s.fields) {
      const state: TtsAttrState = { ...(s.values as TtsAttrState) };
      for (const a of attrsIn) {
        const n = str(a.name, 80).toLowerCase(); const v = str(a.value, 300);
        const f = s.fields.find((x) => x.name.toLowerCase() === n || x.id === n);
        if (!f) { problems.push(`ไม่มีช่อง "${a.name}" ในหมวดนี้`); continue; }
        const parts = (f.multiple ? v.split(/\s*,\s*/) : [v]).filter(Boolean);
        const vals: TtsAttrVal[] = [];
        for (const part of parts) {
          const o = f.options.find((x) => x.name.toLowerCase() === part.toLowerCase());
          if (o) vals.push({ id: o.id, name: o.name });
          else if (f.customizable || f.numeric || !f.options.length) vals.push({ name: part });
          else problems.push(`"${part}" ไม่อยู่ในตัวเลือกของ ${f.name} (เช่น ${f.options.slice(0, 5).map((x) => x.name).join(", ")})`);
        }
        if (vals.length) { changes[`attr:${f.name}`] = { old: attrValText(state[f.id]) || null, new: vals.map((x) => x.name ?? x.id).join(", ") }; state[f.id] = vals; }
      }
      extraPatch[code === "shopee" ? "shopee_attrs" : "tiktok_attrs"] = state;
      // TikTok: เก็บค่าตามชื่อช่องด้วย — เปลี่ยนหมวดแล้วช่องชื่อเดียวกันได้ค่าเดิม (lib/listing-attr-panel carryAttrsByName)
      if (code === "tiktok") extraPatch.tiktok_attrs_by_name = attrsByName(s.fields, state);
    } else problems.push(`${pf.name_th} ไม่มีช่องเฉพาะหมวดให้กรอกที่นี่`);
  }
  const w = args.weight_kg == null ? null : Number(args.weight_kg);
  if (w != null) {
    if (!Number.isFinite(w) || w <= 0 || w > 300) problems.push("น้ำหนักต้องเป็นกิโลกรัม มากกว่า 0");
    else if (code === "line_shopping") problems.push("LINE ใช้น้ำหนักของสินค้า — แก้ด้วย save_product_fields weight_g");
    else { extraPatch[`${code}_weight`] = w; changes.weight_kg = { old: s.weightKg, new: w }; }
  }
  // แบรนด์ที่ส่งไป Shopee / Lazada (เฉพาะร่าง · แบรนด์ใน ERP ไม่เปลี่ยน เพราะแบรนด์ใน ERP = ส่งขึ้นร้านบัญชีไหน)
  const brandArg = str(args.brand, 120);
  if (brandArg && code === "lazada") {
    // Lazada: none = No Brand · auto = ตามที่ระบบเลือก (lib/shop-brand-names) · ข้อความอื่น = ชื่อแบรนด์ตรง ๆ ตามที่ลงทะเบียนบน Lazada
    const none = brandArg.toLowerCase() === "none" || isNoBrandName(brandArg);
    const auto = brandArg.toLowerCase() === "auto";
    const oldTxt = s.brand ? (s.brand.id > 0 ? s.brand.name : "ไม่มีแบรนด์ (No Brand)") : null;
    extraPatch.lazada_brand = none ? SHOP_BRAND_NONE : auto ? null : brandArg;
    changes.brand = { old: oldTxt, new: none ? "ไม่มีแบรนด์ (No Brand)" : auto ? "อัตโนมัติ (ชื่อที่ร้านนี้ใช้)" : brandArg };
  } else if (args.brand === "none" || args.brand === "auto") {
    if (code !== "shopee") problems.push("ตั้งแบรนด์ในร่างได้เฉพาะ Shopee และ Lazada");
    else {
      const oldTxt = s.brand ? (s.brand.id > 0 ? s.brand.name : "ไม่มีแบรนด์") : null;
      extraPatch.shopee_brand = args.brand === "none" ? SHOPEE_BRAND_NONE : null;
      changes.brand = { old: oldTxt, new: args.brand === "none" ? "ไม่มีแบรนด์ (No brand)" : "ตามแบรนด์สินค้าบนร้าน" };
    }
  }
  else if (brandArg) problems.push(code === "shopee" ? "Shopee ตั้งได้แค่ brand='none' หรือ 'auto' (Shopee ต้องใช้รหัสแบรนด์จากสินค้าแบบบนร้าน)" : "ตั้งแบรนด์ในร่างได้เฉพาะ Shopee และ Lazada");
  const hi = typeof args.highlights === "string" ? args.highlights.trim().slice(0, 2000) : "";
  if (hi) { if (code === "lazada") { extraPatch.lazada_highlights = hi; changes.highlights = { old: null, new: `${hi.slice(0, 60)}…` }; } else problems.push("จุดเด่น (highlights) มีเฉพาะ Lazada"); }
  const title = str(args.title, 255); if (title) { patch.title = title; changes.title = { old: null, new: title }; }
  const desc = typeof args.description === "string" ? args.description.trim().slice(0, 5000) : ""; if (desc) { patch.description = desc; changes.description = { old: null, new: `${desc.slice(0, 80)}…` }; }

  if (problems.length) return json({ say: T(ctx, `ยังบันทึกไม่ได้ครับ: ${problems.join(" · ")}`, `Can't save yet: ${problems.join(" · ")}`), problems, next: "Fix with the user (listing_draft_fields shows names/options), then call again." });
  if (!Object.keys(changes).length) return err("Nothing to change — give category, attrs, weight_kg, highlights, title, description or brand (Shopee / Lazada).");
  if (args.confirm !== true) return json({ say: T(ctx, `แก้ร่าง ${pf.name_th} ของ ${p.code} ${Object.keys(changes).length} ช่อง (ยังไม่ส่งขึ้นร้าน) ยืนยันไหมครับ`, `Update ${Object.keys(changes).length} field(s) in the ${pf.name_th} draft of ${p.code} (not sent to the shop). Confirm?`), preview: changes, next: "Show old → new, call again with confirm=true after a yes." });

  // ร่างต้องมีก่อน (ไม่มี = เตรียมให้ด้วยตัวเดียวกับปุ่ม "เตรียมลงสินค้า") · เก็บร่างเดิมไว้ย้อน
  const { data: beforeRow } = await ctx.admin.from("platform_listing_drafts").select("parent_sku_id, title, description, category_path, image_keys, status, extra, validation, platform_product_id").eq("platform_id", pf.id).eq("parent_sku_id", p.id).maybeSingle();
  if (!beforeRow) await prepareListings(ctx.admin, { platform: pf, ids: [p.id], rule: normalizePriceRule(null), overwrite: false, user: { id: ctx.user.id, email: ctx.user.name } });
  const { data: curRow } = await ctx.admin.from("platform_listing_drafts").select("extra, platform_product_id").eq("platform_id", pf.id).eq("parent_sku_id", p.id).maybeSingle();
  const cr = curRow as { extra: Record<string, unknown> | null; platform_product_id: string | null } | null;
  // ขึ้นร้านแล้ว: แก้ได้เฉพาะชื่อ/รายละเอียดของร้านนี้ในร่าง (= ค่าที่ update_listed_product จะส่งขึ้นร้าน) · ช่องอื่นแก้ในลิ้นชักสินค้าบนร้าน
  const onShop = !!cr?.platform_product_id;
  if (onShop && Object.keys(changes).some((k) => k !== "title" && k !== "description")) return err(`${p.code} is already on ${pf.name_th} (#${cr!.platform_product_id}) — only its shop title/description can be set here (then update_listed_product sends them). Other fields: the ERP shop drawer.`);
  const { error } = await ctx.admin.from("platform_listing_drafts").update({ ...patch, extra: { ...(cr?.extra ?? {}), ...extraPatch }, updated_by: ctx.user.id, updated_at: new Date().toISOString() })
    .eq("platform_id", pf.id).eq("parent_sku_id", p.id);
  if (error) return err("Couldn't save the draft, try again.");
  // audit แบบเดียวกับ prepare_listing → undo_last คืนร่างเดิมได้ (undoListingPrepare)
  await writeAudit(ctx.admin, {
    action: "ai_connect.listing_prepare", entityType: "platform_listing_draft", entityId: p.id, actorId: ctx.user.id, actorName: ctx.user.name,
    metadata: { shops: [code], products: [p.code], edit: true, on_shop: onShop || undefined, snaps: [{ platform_id: pf.id, code, rows: [{ parent_sku_id: p.id, before: beforeRow ?? null }] }], via: viaLabel(ctx.token.client), changes },
  });
  if (onShop) return json({
    say: T(ctx, `บันทึกชื่อ/รายละเอียดของ ${pf.name_th} ในร่างแล้วครับ (ร้านยังไม่เปลี่ยน) — ส่งขึ้นร้านด้วยคำสั่งแก้สินค้าบนร้าน`, `Saved the ${pf.name_th} title/description in the draft (the shop is unchanged yet).`),
    result: "saved", changed: Object.keys(changes), on_shop: cr!.platform_product_id,
    next: `Offer update_listed_product product=${p.code} shop=${code} parts=${Object.keys(changes).join(",")} (shows on shop → new first).`, undo: "undo_last restores the previous draft text.",
  });
  const after = await loadShop(ctx, code, p.id);
  const left = "error" in after ? [] : after.missing;
  const brandNow = changes.brand && !("error" in after) && after.brand ? (after.brand.id > 0 ? after.brand.name : "No brand") : undefined;
  return json({
    say: T(ctx, `บันทึกร่าง ${pf.name_th} แล้วครับ${left.length ? ` ยังขาด ${left.length} ข้อ` : " พร้อมลงร้านแล้ว"}`, `Saved the ${pf.name_th} draft${left.length ? ` — ${left.length} item(s) still missing` : " — ready to list"}.`),
    result: "saved", changed: Object.keys(changes), brand_sent_now: brandNow, still_missing: left.length ? left : undefined, ready: !left.length,
    next: left.length ? "Offer to fill the rest (listing_draft_fields)." : "Offer publish_listing (shows the draft card first).", undo: "undo_last restores the previous draft.",
  });
}
