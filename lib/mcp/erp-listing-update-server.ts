/**
 * ประตู ERP — แก้สินค้าที่ขึ้นร้านแล้วจากแชต (update_listed_product) · เจ้าของเลือก 2026-12-03 ข้อ ค (รายการ "ผู้ช่วยยังทำไม่ได้" ข้อ 1+2)
 *
 * ไม่มีตัวเทียบ/ตัวยิงร้านตัวที่ 2 — ใช้ระบบกลาง "ร้านตรงกับระบบไหม" (lib/platform-listing-drift-server) ตัวเดียวกับลิ้นชักสินค้าบนร้าน:
 *   1) ไม่ส่ง confirm → ตรวจสดทุกร้านที่ลงสินค้านี้ (checkListingDrift) → โชว์เรื่องที่ไม่ตรง: บนร้านตอนนี้ → ค่าในระบบ
 *   2) confirm=true (หลังผู้ใช้ตอบใช่) → buildDriftCalls → ยิงตัวส่งแก้ของแต่ละร้าน (app/api/<ร้าน>/listing-(edit|prices)/run.ts ตัวเดียวกับหน้าเว็บ)
 *      → markDriftSent (จำชุดรูปที่ส่ง + ตรวจใหม่) → audit ai_connect.listing_update พร้อม "คำสั่งย้อน"
 *   3) undo_last ภายใน 1 ชม. → ยิงคำสั่งย้อน (ส่งค่าเดิมกลับ) — ชื่อ/รายละเอียด/ราคา ย้อนได้ · รูปย้อนได้เฉพาะ LINE (ร้านอื่นบอกก่อนส่ง)
 * ส่งได้จากแชต: ชื่อ · รายละเอียด · รูป · รูปในรายละเอียด · ราคา (ชื่อตัวเลือก/รูปตัวเลือก/ข้อมูลจำเพาะ = ลิ้นชักร้านในหน้า ERP)
 * ร้านที่ส่งจากแชตได้: LINE · Shopee · TikTok (ชื่อ/รายละเอียด/รูป · ราคา TikTok = หน้า ERP) · Lazada = หน้า ERP
 * ไม่แตะสต๊อก (BigSeller ซิงค์อยู่) · สิทธิ์ products.platforms.publish
 * ชื่อเฉพาะร้าน: edit_listing_draft title (ร่างของร้าน = ค่าฝั่งระบบ) แล้วค่อยเรียกตัวนี้
 */
import type { NextResponse } from "next/server";
import { appBaseUrl } from "@/lib/app-url";
import { writeAudit } from "@/lib/audit";
import { viaLabel, type AiConnectCtx } from "@/lib/ai-connect-server";
import { DRIFT_LABEL, type DriftKey } from "@/lib/platform-listing-drift";
import { buildDriftCalls, checkListingDrift, driftListingsOfParent, markDriftSent, type DriftCall } from "@/lib/platform-listing-drift-server";
import { lineEditStateFromRaw } from "@/lib/line-listing-edit";
import { runLineListingEdit } from "@/app/api/line-shopping/listing-edit/run";
import { runLineDescImages } from "@/app/api/line-shopping/desc-images/run";
import { runShopeeListingEdit } from "@/app/api/shopee/listing-edit/run";
import { runShopeeListingPrices } from "@/app/api/shopee/listing-prices/run";
import { runTiktokListingEdit } from "@/app/api/tiktok-shop/listing-edit/run";
import { chatUndoCall, CHAT_UPDATE_KEYS, LISTING_UPDATE_UNDO_MS, type UndoCall } from "@/lib/listing-update-chat";

type Content = { type: "text"; text: string };
type Result = { content: Content[]; isError?: boolean };
const json = (v: unknown): Result => ({ content: [{ type: "text", text: JSON.stringify(v, null, 1) }] });
const err = (msg: string): Result => ({ content: [{ type: "text", text: msg }], isError: true });
const str = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const T = (ctx: AiConnectCtx, th: string, en: string) => (ctx.lang === "th" ? th : en);
const link = (p: string) => `${appBaseUrl()}${p}`;
const SHOP_NAME: Record<string, string> = { shopee: "Shopee", tiktok: "TikTok", line_shopping: "LINE", lazada: "Lazada" };
const short = (s: string, n = 140) => (s.length > n ? `${s.slice(0, n)}…` : s);

/** ตัวส่งแก้ของแต่ละร้าน (route เดิมที่หน้าเว็บยิง) — ไม่อยู่ในนี้ = ทำในลิ้นชักร้านในหน้า ERP */
const RUNNERS: Record<string, (body: unknown, user: { id: string | null; email: string | null } | null) => Promise<NextResponse>> = {
  "/api/line-shopping/listing-edit": runLineListingEdit,
  "/api/line-shopping/desc-images": runLineDescImages,
  "/api/shopee/listing-edit": runShopeeListingEdit,
  "/api/shopee/listing-prices": runShopeeListingPrices,
  "/api/tiktok-shop/listing-edit": runTiktokListingEdit,
};

async function fire(ctx: AiConnectCtx, call: { url: string; body: Record<string, unknown> }): Promise<{ ok: boolean; error: string | null; warnings?: unknown }> {
  const run = RUNNERS[call.url];
  if (!run) return { ok: false, error: "ร้านนี้แก้เรื่องนี้จากแชตไม่ได้ — ใช้ลิ้นชักสินค้าบนร้านในหน้า ERP" };
  try {
    const res = await run(call.body, { id: ctx.user.id, email: ctx.user.name });
    const b = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string | null; warnings?: unknown };
    const ok = res.status < 300 && b.ok !== false && !b.error;
    return { ok, error: ok ? null : (b.error ?? `HTTP ${res.status}`), warnings: b.warnings };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

type P = { id: string; code: string };

export async function updateListedTool(ctx: AiConnectCtx, args: Record<string, unknown>, h: { shopCode: (raw: unknown) => string | null; findProduct: (raw: unknown) => Promise<P | null> }): Promise<Result> {
  const shopCode = h.shopCode;
  if (!ctx.can("products.platforms.publish")) return err("Changing products on a shop needs products.platforms.publish.");
  if (ctx.mode === "read") return err("This connection is read-only.");
  const p = await h.findProduct(args.product);
  if (!p) return err(`Product "${str(args.product, 80)}" not found.`);
  const want = args.shop == null || args.shop === "" ? null : shopCode(args.shop);
  if (args.shop && !want) return err("Unknown shop. Use line / shopee / tiktok / lazada (or leave it out = every shop it is on).");
  const parts = (Array.isArray(args.parts) ? args.parts : []).map((x) => String(x)).filter((k): k is DriftKey => (CHAT_UPDATE_KEYS as readonly string[]).includes(k));
  const listings = (await driftListingsOfParent(ctx.admin, p.id)).filter((l) => !want || l.platform_code === want);
  if (!listings.length) return json({ say: T(ctx, `${p.code} ยังไม่อยู่บน${want ? SHOP_NAME[want] ?? want : "ร้านไหน"}ครับ — ลงใหม่ด้วย publish_listing`, `${p.code} is not on ${want ? SHOP_NAME[want] ?? want : "any shop"} yet — list it with publish_listing.`), result: "not_on_shop" });

  // ตรวจสด (ทีละ 2 ร้าน — แต่ละร้านดึงจากร้านจริง)
  const checks: { id: string; code: string; check: Awaited<ReturnType<typeof checkListingDrift>> }[] = [];
  for (let i = 0; i < listings.length; i += 2) {
    const part = await Promise.all(listings.slice(i, i + 2).map(async (l) => ({ id: l.id, code: l.platform_code, check: await checkListingDrift(ctx.admin, l.id, ctx.user.id) })));
    checks.push(...part);
  }
  const shops = checks.map(({ id, code, check }) => {
    if (!check.ok) return { listing_id: id, code, shop: SHOP_NAME[code] ?? code, error: check.error, items: [] as { key: DriftKey; label: string; on_shop: string; erp: string; can_send: boolean; why_not?: string; undo: string }[] };
    const items = check.items
      .filter((it) => (CHAT_UPDATE_KEYS as readonly string[]).includes(it.key) && it.state === "diff" && (!parts.length || parts.includes(it.key)))
      .map((it) => {
        const chatOk = code !== "lazada" && !(code === "tiktok" && it.key === "price");
        const can = it.sendable && chatOk;
        return {
          key: it.key, label: DRIFT_LABEL[it.key], on_shop: short(it.before), erp: short(it.after), can_send: can,
          why_not: !it.sendable ? (it.cannot ?? "ส่งไม่ได้") : !chatOk ? "แก้เรื่องนี้ในลิ้นชักสินค้าบนร้านในหน้า ERP" : undefined,
          undo: it.key === "images" || it.key === "desc_images" ? (code === "line_shopping" && it.key === "images" ? "ย้อนได้ 1 ชม." : "ย้อนจากแชตไม่ได้") : "ย้อนได้ 1 ชม.",
        };
      });
    return { listing_id: id, code, shop: SHOP_NAME[code] ?? code, external_id: check.external_product_id ?? null, status: check.listing_status ?? null, error: null as string | null, items };
  });
  const sendable = shops.flatMap((s) => s.items.filter((i) => i.can_send).map((i) => ({ ...i, listing_id: s.listing_id, code: s.code, shop: s.shop })));

  if (args.confirm !== true) {
    if (!sendable.length) {
      // ตรวจไม่ได้ ≠ ตรงแล้ว (เจอตอนทดสอบ 2026-12-03 — เดิมบอก "ตรงกับ ERP แล้ว" ทั้งที่ดึงร้านไม่ได้)
      const failed = shops.filter((s) => s.error);
      const okShops = shops.filter((s) => !s.error);
      const diffLeft = okShops.some((s) => s.items.length);
      const names = (xs: typeof shops) => xs.map((s) => s.shop).join(", ");
      const th = [
        failed.length ? `ตรวจ ${names(failed)} ไม่ได้ (${failed.map((s) => s.error).join(" · ")})` : "",
        okShops.length ? `${names(okShops)} ${diffLeft ? "มีเรื่องไม่ตรงที่ต้องแก้ในหน้า ERP" : "ตรงกับ ERP แล้ว"}` : "",
      ].filter(Boolean).join(" · ");
      const en = [
        failed.length ? `couldn't check ${names(failed)} (${failed.map((s) => s.error).join(" · ")})` : "",
        okShops.length ? `${names(okShops)} ${diffLeft ? "has differences to fix in the ERP page" : "already matches the ERP"}` : "",
      ].filter(Boolean).join(" · ");
      return json({
        say: T(ctx, `${p.code}: ${th}`, `${p.code}: ${en}`),
        result: failed.length && !okShops.length ? "check_failed" : "nothing_to_send", shops, erp_link: link(`/master/parent-skus?open=${p.id}`),
        hint: "To change the title/description for ONE shop only: edit_listing_draft (title/description) first, then call this again.",
      });
    }
    return json({
      say: T(ctx, `จะส่ง ${sendable.length} เรื่องขึ้นร้านจริง (${[...new Set(sendable.map((s) => s.shop))].join(", ")}) ยืนยันไหมครับ`, `I'll send ${sendable.length} change(s) to the live shop(s) (${[...new Set(sendable.map((s) => s.shop))].join(", ")}). Confirm?`),
      preview: shops, not_stock: "Stock is not touched (BigSeller syncs it).",
      next: "SHOW every item (shop: on shop now → ERP value, and whether it can be undone). After a clear yes, call again with confirm=true (same product/shop/parts). TikTok re-reviews a new title — the old one stays on sale until approved.",
    });
  }

  // ── ส่งจริง ──
  const results: { shop: string; sent: string[]; failed: { what: string; error: string }[]; warnings?: unknown }[] = [];
  for (const s of shops) {
    const keys = [...new Set(s.items.filter((i) => i.can_send).map((i) => i.key))];
    if (!keys.length) continue;
    const built = await buildDriftCalls(ctx.admin, s.listing_id, keys, ctx.user.id);
    if (!built.ok) { results.push({ shop: s.shop, sent: [], failed: [{ what: keys.map((k) => DRIFT_LABEL[k]).join(" + "), error: built.error }] }); continue; }
    // ก่อนส่ง: สำเนาฝั่งร้านของ LINE (ไว้ย้อนรูป/ชื่อ/ราคา) — ร้านอื่นย้อนจากค่า before ในคำสั่ง
    const { data: lr } = await ctx.admin.from("platform_catalog_listings").select("raw").eq("id", s.listing_id).maybeSingle();
    const lineBefore = s.code === "line_shopping" ? lineEditStateFromRaw((lr as { raw: Record<string, unknown> | null } | null)?.raw?.line ?? null) : null;
    const sent: string[] = []; const failed: { what: string; error: string }[] = []; const undo: UndoCall[] = []; const noUndo: string[] = []; const sentKeys: DriftKey[] = [];
    let warnings: unknown;
    for (const call of built.calls as DriftCall[]) {
      const r = await fire(ctx, call);
      if (!r.ok) { failed.push({ what: call.label, error: r.error ?? "?" }); break; }   // พลาด = หยุดร้านนี้ (ไม่ส่งต่อ)
      sent.push(call.label); if (r.warnings) warnings = r.warnings;
      const u = chatUndoCall(call, { lineBefore });
      if (u.call) undo.push(u.call); if (u.lost.length) noUndo.push(...u.lost);
    }
    for (const k of keys) if (sent.some((l) => l.includes(DRIFT_LABEL[k]) || (k === "title" && l.includes("ชื่อ")) || (k === "description" && l.includes("รายละเอียด")) || (k === "images" && l.includes("รูป")) || (k === "price" && l.includes("ราคา")))) sentKeys.push(k);
    if (sent.length) {
      await markDriftSent(ctx.admin, s.listing_id, sentKeys.length ? sentKeys : keys, ctx.user.id).catch(() => null);
      await writeAudit(ctx.admin, {
        action: "ai_connect.listing_update", entityType: "platform_catalog", entityId: s.listing_id, actorId: ctx.user.id, actorName: ctx.user.name,
        metadata: { code: p.code, parent_sku_id: p.id, shop: s.code, shop_name: s.shop, listing_id: s.listing_id, external_product_id: s.external_id, sent, failed, undo_calls: undo, no_undo: noUndo, via: viaLabel(ctx.token.client),
          changes: s.items.filter((i) => i.can_send).map((i) => ({ field: i.key, label: i.label, old: i.on_shop, new: i.erp })) },
      });
    }
    results.push({ shop: s.shop, sent, failed, warnings });
  }
  const okN = results.reduce((n, r) => n + r.sent.length, 0); const badN = results.reduce((n, r) => n + r.failed.length, 0);
  return json({
    say: T(ctx, `ส่งขึ้นร้านแล้ว ${okN} คำสั่ง${badN ? ` · ไม่สำเร็จ ${badN}` : ""} · พูด "ย้อนเมื่อกี้" ภายใน 1 ชม. = ส่งค่าเดิมกลับ`, `Sent ${okN} change(s)${badN ? `, ${badN} failed` : ""}. Say "undo" within 1 hour to send the old values back.`),
    result: okN ? "sent" : "failed", results, erp_link: link(`/master/parent-skus?open=${p.id}`),
    undo: "undo_last within 1 hour sends the old title/description/price back (photos only on LINE).",
  });
}

/** ย้อน (เรียกจาก undo_last) — ยิงคำสั่งย้อนที่จดไว้ตอนส่ง */
export async function undoListingUpdate(ctx: AiConnectCtx, m: Record<string, unknown>, at: string): Promise<{ ok: boolean; note: string }> {
  if (Date.now() - new Date(at).getTime() > LISTING_UPDATE_UNDO_MS) return { ok: false, note: "more than 1 hour ago — change it back in the ERP shop drawer" };
  if (!ctx.can("products.platforms.publish")) return { ok: false, note: "no permission to change the shop" };
  const calls = (Array.isArray(m.undo_calls) ? m.undo_calls : []) as UndoCall[];
  if (!calls.length) return { ok: false, note: `nothing can be undone from chat (${((m.no_undo as string[] | undefined) ?? []).join(", ") || "photos"}) — fix it in the ERP shop drawer` };
  const done: string[] = []; const bad: string[] = [];
  for (const c of calls) { const r = await fire(ctx, c); if (r.ok) done.push(c.label); else bad.push(`${c.label}: ${r.error}`); }
  const lost = ((m.no_undo as string[] | undefined) ?? []);
  return { ok: !bad.length, note: `${String(m.shop_name ?? "")} — sent back: ${done.join(", ") || "none"}${bad.length ? ` · failed: ${bad.join(" · ")}` : ""}${lost.length ? ` · not undone from chat: ${lost.join(", ")}` : ""}` };
}
