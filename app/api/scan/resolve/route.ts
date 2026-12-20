/**
 * POST /api/scan/resolve   body: { code: string }
 * ของกลาง — "สแกนอะไรมา แล้วมันคือใบไหน / ควรไปหน้าไหน"
 *
 * ทำไมเป็น POST ไม่ใช่ GET:
 *   รหัสสินค้าจริง 5,430 จาก 12,726 ตัว (43%) มีตัว "#" อยู่ในรหัส
 *   ถ้าส่งผ่าน query string จะโดน apiFetch แปลง %23 → %20 (กติกากันบั๊ก Cloudflare เดิม) → รหัสเพี้ยน
 *   ส่งใน body ปลอดภัยกว่า
 *
 * ปลายทางกำหนดที่นี่ที่เดียว → เปลี่ยนหน้าปลายทางทีหลังได้โดยไม่ต้องพิมพ์ QR ใหม่
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { parseScanned, type ScanKind } from "@/lib/scan-code";
import { boxInQcZone } from "@/lib/qc-box-count-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export type ScanHit = {
  kind: ScanKind;
  id: string;
  /** เลขเอกสาร / รหัสสินค้า ที่หาเจอจริง */
  code: string;
  title: string;
  subtitle: string;
  /** หน้าที่ควรเปิด */
  href: string;
  status: string | null;
  /** สินค้า: "sku" = SKU ลูก · "parent" = สินค้าหลัก (Parent) — ให้หน้า Parent เปิดแม่ของ SKU ที่สแกนได้ */
  entity?: "sku" | "parent";
  /** SKU ลูก: id ของ Parent (ถ้ามี) */
  parentId?: string | null;
};

type Row = Record<string, unknown>;
const str = (v: unknown): string => String(v ?? "").trim();

/**
 * รหัสสินค้าจริงมีอักขระพิเศษเยอะ (#, ช่องว่าง, /) — ถ้ามี % หรือ _ ปนมา
 * LIKE จะมองเป็นไวลด์การ์ดแล้วไปเจอแถวผิด → ต้อง escape ก่อนเสมอ
 */
const likeSafe = (s: string): string => s.replace(/([\\%_])/g, "\\$1");

/** ค้นแบบ "ตรงเป๊ะก่อน" ตามมาตรฐานการค้นหาของระบบ */
async function findDoc(kind: ScanKind, code: string, byId: boolean): Promise<ScanHit | null> {
  const admin = supabaseAdmin();

  if (kind === "po") {
    const q = admin.from("purchase_orders_v2").select("id, po_no, seller_name, order_date, status, grand_total, currency");
    const { data: rows } = byId ? await q.eq("id", code).limit(1) : await q.ilike("po_no", likeSafe(code)).limit(1);
    if (!rows?.length) return null;
    const r = rows[0] as Row;
    return {
      kind: "po", id: str(r.id), code: str(r.po_no), status: str(r.status) || null,
      title: `ใบสั่งซื้อ ${str(r.po_no)}`,
      subtitle: [str(r.seller_name), str(r.order_date).slice(0, 10)].filter(Boolean).join(" · "),
      // สแกนใบสั่งซื้อ = มารับของ → เข้าการ์ดยืนยันรับของเลย (มีปุ่มดูใบ/พิมพ์อยู่ในนั้น)
      href: `/scan/receive/${str(r.id)}`,
    };
  }

  if (kind === "mo") {
    const q = admin.from("manufacturing_orders").select("id, mo_no, product_sku, product_name, qty, status, due_date");
    const { data: rows } = byId ? await q.eq("id", code).limit(1) : await q.ilike("mo_no", likeSafe(code)).limit(1);
    if (!rows?.length) return null;
    const r = rows[0] as Row;
    return {
      kind: "mo", id: str(r.id), code: str(r.mo_no), status: str(r.status) || null,
      title: `ใบสั่งผลิต ${str(r.mo_no)}`,
      subtitle: [str(r.product_sku), str(r.product_name)].filter(Boolean).join(" · "),
      // สแกนใบสั่งผลิต = มาติ๊กเตรียม/ตัด → เข้าการ์ดยืนยันเลย (มีปุ่มดูรายละเอียดในนั้น)
      href: `/scan/prep/${str(r.id)}`,
    };
  }

  if (kind === "pr") {
    const q = admin.from("purchase_requests_v2").select("id, pr_no, item_name, requester, status");
    const { data: rows } = byId ? await q.eq("id", code).limit(1) : await q.ilike("pr_no", likeSafe(code)).limit(1);
    if (!rows?.length) return null;
    const r = rows[0] as Row;
    return {
      kind: "pr", id: str(r.id), code: str(r.pr_no), status: str(r.status) || null,
      title: `ใบขอซื้อ ${str(r.pr_no)}`,
      subtitle: [str(r.item_name), str(r.requester)].filter(Boolean).join(" · "),
      // ⚠️ ไม่ชี้ /print/purchase-request/<id> เพราะหน้านั้นอ่านจากระบบจัดซื้อชุดเก่า
      //    (erp_playground_purchase_requests มี 1 แถว ส่วนใบจริงอยู่ purchase_requests_v2 182 ใบ)
      //    → ชี้หน้าโมดูลกลางแทน ซึ่งอ่านใบจริง
      href: `/m/purchase-requests-v2?open=${encodeURIComponent(str(r.id))}`,
    };
  }

  return null;
}

/** สินค้า: ลอง SKU ลูก (barcode → code) แล้วค่อย Parent */
async function findSku(code: string, byId: boolean): Promise<ScanHit | null> {
  const admin = supabaseAdmin();
  const sel = "id, code, barcode, name_th, name_en, is_active, parent_sku_id";

  if (byId) {
    const { data } = await admin.from("skus_v2").select(sel).eq("id", code).maybeSingle();
    if (data) return skuHit(data as Row);
    const { data: p } = await admin.from("parent_skus_v2").select("id, code, name_th, sku_name, is_active").eq("id", code).maybeSingle();
    return p ? parentHit(p as Row) : null;
  }

  const { data: byBarcode } = await admin.from("skus_v2").select(sel).ilike("barcode", likeSafe(code)).limit(1);
  if (byBarcode?.length) return skuHit(byBarcode[0] as Row);

  const { data: byCode } = await admin.from("skus_v2").select(sel).ilike("code", likeSafe(code)).limit(1);
  if (byCode?.length) return skuHit(byCode[0] as Row);

  const { data: parents } = await admin.from("parent_skus_v2").select("id, code, name_th, sku_name, is_active").ilike("code", likeSafe(code)).limit(1);
  if (parents?.length) return parentHit(parents[0] as Row);

  return null;
}

const skuHit = (r: Row): ScanHit => ({
  kind: "sku", id: str(r.id), code: str(r.code), status: r.is_active === false ? "inactive" : null,
  entity: "sku", parentId: str(r.parent_sku_id) || null,
  title: str(r.name_th) || str(r.name_en) || str(r.code),
  subtitle: `รหัส ${str(r.code)}`,
  href: `/master/skus?open=${encodeURIComponent(str(r.id))}`,
});

const parentHit = (r: Row): ScanHit => ({
  kind: "sku", id: str(r.id), code: str(r.code), status: r.is_active === false ? "inactive" : null,
  entity: "parent",
  title: str(r.name_th) || str(r.sku_name) || str(r.code),
  subtitle: `สินค้าหลัก · รหัส ${str(r.code)}`,
  href: `/master/parent-skus?open=${encodeURIComponent(str(r.id))}`,
});

/** แผงผ้า: รหัสชิ้น (SW-0001-01) → เปิดแผ่นแล้วชี้ชิ้น · รหัสแผ่น (SW-0001 / รหัสที่ตั้งเอง) → เปิดแผ่น */
async function findSwatch(code: string, byId: boolean): Promise<ScanHit | null> {
  const admin = supabaseAdmin();
  if (!byId) {
    const { data: spots } = await admin.from("sku_swatch_spots").select("id, swatch_id, code, name, label").ilike("code", likeSafe(code)).limit(1);
    const p = ((spots ?? []) as Row[])[0];
    if (p) {
      const { data: b } = await admin.from("sku_swatches").select("id, name, code, is_active").eq("id", str(p.swatch_id)).maybeSingle();
      const board = b as Row | null;
      if (board && board.is_active !== false) return {
        kind: "swatch", id: str(p.id), code: str(p.code), status: null,
        title: [str(p.code), str(p.name)].filter(Boolean).join(" · "),
        subtitle: `ชิ้นบนแผงผ้า ${str(board.name) || str(board.code)}${str(p.label) ? ` · เลขบนแผง ${str(p.label)}` : ""}`,
        href: `/master/skus?swatch=${encodeURIComponent(str(p.swatch_id))}&spot=${encodeURIComponent(str(p.id))}`,
      };
    }
  }
  const q = admin.from("sku_swatches").select("id, name, code, is_active");
  const { data } = await (byId ? q.eq("id", code) : q.ilike("code", likeSafe(code))).eq("is_active", true).limit(1);
  const r = ((data ?? []) as Row[])[0];
  if (!r) return null;
  return {
    kind: "swatch", id: str(r.id), code: str(r.code), status: null,
    title: str(r.name) || str(r.code) || "แผงผ้า", subtitle: `แผงผ้า (Swatch)${str(r.name) && str(r.code) ? ` · ${str(r.code)}` : ""}`,
    href: `/master/skus?swatch=${encodeURIComponent(str(r.id))}`,
  };
}

/** กล่องในคลัง 3D (BX-0001): อยู่ในโซน QC = เปิดโหมดจัดการสถานะ QC ที่กล่องนั้น · อยู่ที่อื่น = เปิดคลัง 3D ชั้นนั้น */
async function findWhBox(code: string, byId: boolean): Promise<ScanHit | null> {
  const admin = supabaseAdmin();
  const q = admin.from("erp_wh_boxes").select("id, code, floor_id, stack_id, rack_id").is("deleted_at", null);
  const { data } = await (byId ? q.eq("id", code) : q.ilike("code", likeSafe(code))).limit(1);
  const r = ((data ?? []) as Row[])[0];
  if (!r) return null;
  const inQc = await boxInQcZone(admin, r);
  return {
    kind: "whbox", id: str(r.id), code: str(r.code), status: null,
    title: `กล่อง ${str(r.code)}`, subtitle: inQc ? "กล่องในโซน QC" : "กล่องในคลัง 3D",
    href: inQc ? `/master/qc-warehouse/box-count?box=${encodeURIComponent(str(r.code))}` : `/inventory/layout?f=${encodeURIComponent(str(r.floor_id))}`,
  };
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.view"); if (denied) return denied;

  let body: { code?: string };
  try { body = await request.json(); }
  catch { return NextResponse.json({ data: null, error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }

  const raw = str(body.code);
  if (!raw) return NextResponse.json({ data: null, error: "ไม่ได้ส่งรหัสมา" }, { status: 400 });

  const parsed = parseScanned(raw);
  if (!parsed.code) {
    return NextResponse.json({ data: null, parsed, error: "อ่านรหัสไม่ออก" }, { status: 404 });
  }

  /**
   * ลองตารางที่ "เดาว่าใช่" ก่อน แล้วไล่ที่เหลือจนเจอ
   * ทำไมต้องไล่ต่อ: เลขเอกสารจริงไม่ได้รูปแบบเดียว (P00181, PR-LINE-18 ฯลฯ)
   * ถ้าเดาชนิดผิดแล้วหยุดเลย จะสแกนไม่เจอทั้งที่ของมีอยู่
   * ปลอดภัยเพราะตรวจ DB แล้วว่า "ไม่มีรหัสซ้ำข้ามตาราง" (PO/MO/PR/SKU ไม่ชนกันเลย)
   */
  const guess = parsed.kind === "unknown" ? [] : [parsed.kind];
  const order = [...guess, ...(["sku", "po", "mo", "pr", "swatch", "whbox"] as ScanKind[])];

  let hit: ScanHit | null = null;
  const tried = new Set<ScanKind>();
  for (const k of order) {
    if (tried.has(k)) continue;
    tried.add(k);
    hit = k === "sku" ? await findSku(parsed.code, parsed.byId) : k === "swatch" ? await findSwatch(parsed.code, parsed.byId) : k === "whbox" ? await findWhBox(parsed.code, parsed.byId) : await findDoc(k, parsed.code, parsed.byId);
    if (hit) break;
  }

  if (!hit) {
    return NextResponse.json(
      { data: null, parsed, error: `ไม่พบข้อมูลของรหัส "${parsed.code}" ในระบบ` },
      { status: 404 },
    );
  }

  return NextResponse.json({ data: hit, parsed, error: null });
}
