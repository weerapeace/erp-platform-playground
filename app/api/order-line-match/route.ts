/**
 * 🔗 จับคู่รายการในออเดอร์ ↔ SKU จากหน้ารายงาน (ของกลาง) — /api/order-line-match
 *   GET  ?kind=api&shop=&code=&label=            → ตัวเดา SKU ของรหัสบนร้าน (platform_orders.view)
 *   POST { ref, sku_id }                           → จับคู่ + จำคู่ + เติม SKU ให้รายการที่ยังว่าง ← { sku_code, updated, undo }
 *   POST { undo }                                  → ย้อนกลับ (undo token จากผล POST ก่อนหน้า)
 *   สิทธิ์: ออเดอร์จากร้าน = products.platforms.edit (ตัวเดียวกับหน้าจับคู่สินค้า) · ออเดอร์จากเมล = platform_orders.manage
 *   logic: lib/order-line-match-server · ปุ่ม/ป๊อป: components/order-line-match · audit order_line_match (changes)
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { requestActor } from "@/lib/request-actor";
import { cleanOrderLineRef, type OrderLineUndo } from "@/lib/order-line-match";
import { matchOrderLine, suggestForApiCode, undoOrderLineMatch } from "@/lib/order-line-match-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

const UUID_RE = /^[0-9a-f-]{36}$/i;
const fail = (e: unknown, fallback: string) => NextResponse.json({ error: e instanceof Error ? e.message : fallback }, { status: (e as { status?: number })?.status ?? 500 });

export async function GET(request: NextRequest) {
  const denied = await guardApi(request, "platform_orders.view"); if (denied) return denied;
  const sp = new URL(request.url).searchParams;
  const code = (sp.get("code") ?? "").trim();
  if (sp.get("kind") !== "api" || !code) return NextResponse.json({ suggestion: null });
  try {
    return NextResponse.json({ suggestion: await suggestForApiCode(supabaseAdmin(), code, sp.get("label")) });
  } catch (e) { console.error("[order-line-match GET]", e); return NextResponse.json({ suggestion: null }); }
}

function cleanUndo(v: unknown): OrderLineUndo | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const items = Array.isArray(o.items) ? o.items.map(String).filter((x) => UUID_RE.test(x)).slice(0, 5000) : [];
  const sku = String(o.sku_id ?? "");
  if (!UUID_RE.test(sku)) return null;
  if (o.kind === "api" && Array.isArray(o.previous)) {
    const previous = (o.previous as Record<string, unknown>[]).slice(0, 20).map((p) => ({
      shop: String(p.shop ?? ""), code: String(p.code ?? ""), brand_id: p.brand_id == null ? null : String(p.brand_id),
      sku_id: p.sku_id == null ? null : String(p.sku_id), ignore: p.ignore === true,
    })).filter((p) => p.shop && p.code && (!p.sku_id || UUID_RE.test(p.sku_id)) && (!p.brand_id || UUID_RE.test(p.brand_id)));
    return { kind: "api", previous, items, sku_id: sku };
  }
  if (o.kind === "email" && UUID_RE.test(String(o.rule_id ?? ""))) {
    const prev = o.prev_sku_id == null ? null : String(o.prev_sku_id);
    return { kind: "email", rule_id: String(o.rule_id), prev_sku_id: prev && UUID_RE.test(prev) ? prev : null, items, sku_id: sku };
  }
  return null;
}

export async function POST(request: NextRequest) {
  let body: { ref?: unknown; sku_id?: unknown; undo?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  const undo = body.undo !== undefined ? cleanUndo(body.undo) : null;
  const ref = body.undo === undefined ? cleanOrderLineRef(body.ref) : null;
  if (!undo && !ref) return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 });
  const kind = undo?.kind ?? ref!.kind;
  const denied = await guardApi(request, kind === "email" ? "platform_orders.manage" : "products.platforms.edit"); if (denied) return denied;
  const admin = supabaseAdmin();
  const actor = await requestActor(supabaseFromRequest(request));
  try {
    if (undo) return NextResponse.json(await undoOrderLineMatch(admin, actor, undo));
    const skuId = String(body.sku_id ?? "");
    if (!UUID_RE.test(skuId)) return NextResponse.json({ error: "ยังไม่ได้เลือก SKU" }, { status: 400 });
    return NextResponse.json(await matchOrderLine(admin, actor, ref!, skuId));
  } catch (e) {
    console.error("[order-line-match POST]", e);
    return fail(e, "จับคู่ไม่สำเร็จ กรุณาลองใหม่");
  }
}
