/**
 * ปุ่ม "สั่งผลิต" (สเปกช่องทางขาย ข้อ 1.1 · เจ้าของเลือก 2026-12-05) — ของกลางใช้ทั้งแดชบอร์ดช่องทางขาย / หน้าสินค้าที่ขายได้
 *   GET    ?sku_id=&festival=   ข้อมูลในป๊อป: สต๊อกบนร้าน · ขาย 30 วัน · จำนวนแนะนำ + เหตุผล (lib/reorder produceInfo) · ใบสั่งผลิตที่ยังไม่ปิด
 *          สิทธิ์ products.platforms.view · ตอบ is_admin ให้หน้าเว็บรู้ว่าโชว์ปุ่มไหม
 *   POST   { sku_id, qty, due_date?, note?, festival?, force? }  สร้างใบสั่งผลิตจริงทันที (สถานะ "ยืนยันแล้ว" ไม่ต้องรออนุมัติ)
 *          ⚠️ เฉพาะแอดมิน (เช็กตำแหน่งฝั่งเซิร์ฟเวอร์ — ไม่ใช่แค่ซ่อนปุ่ม) · เฉพาะสินค้าที่ผลิตเอง (มีสูตรผลิต/ตั้งว่าผลิตเอง)
 *          มีใบที่ยังไม่ปิดอยู่แล้ว = ตอบ 409 + ใบเดิม (กันกดซ้ำ) เว้นแต่ส่ง force
 *          สร้างผ่านตัวสร้างใบสั่งผลิตตัวเดียวของระบบ (POST /api/mo: เลขใบ · กางสูตร · ผูกใบสั่งขาย · audit) แล้วจด audit เพิ่มว่ามาจากปุ่มนี้
 *   DELETE ?id=   ยกเลิกใบที่เพิ่งสร้าง (ปุ่ม "ยกเลิกใบ" ในแจ้งผล) — แอดมินเท่านั้น · จ่ายงานแล้วยกเลิกที่นี่ไม่ได้ (ไปหน้าใบสั่งผลิต)
 *          ยกเลิก = is_active false ผ่าน DELETE /api/mo/[id] (กติกาเดิมของระบบ · ข้อมูลยังอยู่)
 * ตัวเลขแนะนำ = ตัวเดียวกับหน้าแนะนำสั่ง /master/reorder (loadReorderCached) — ห้ามคิดสูตรใหม่ที่นี่
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { getUserRole } from "@/lib/field-permissions";
import { writeAudit } from "@/lib/audit";
import { r2ImageUrl } from "@/lib/r2-image";
import { FESTIVAL_MAX, MOQ_MAX, produceInfo, type OpenMo, type ReorderRow } from "@/lib/reorder";
import { invalidateReorderCache, loadReorderCached } from "@/lib/reorder-server";
import { POST as createMo } from "../../mo/route";
import { DELETE as archiveMo } from "../../mo/[id]/route";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

const MO_CLOSED = ["done", "cancelled", "cancel", "closed"];
const isUuid = (s: string) => /^[0-9a-f-]{36}$/i.test(s);
const festivalOf = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.min(n, FESTIVAL_MAX) : 1; };
const bkkToday = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
const NO_ADMIN = () => NextResponse.json({ error: "ปุ่มสั่งผลิตใช้ได้เฉพาะแอดมิน" }, { status: 403 });

type Admin = ReturnType<typeof supabaseAdmin>;

/** ใบสั่งผลิตที่ยังไม่ปิดของรหัสนี้ (อ่านสด ไม่ใช้แคช — กันกดซ้ำ) */
async function openMosOf(admin: Admin, code: string): Promise<OpenMo[]> {
  const { data } = await admin.from("manufacturing_orders").select("id, mo_no, qty, status, is_active, finished_received").eq("product_sku", code).eq("is_active", true).order("created_at", { ascending: false }).limit(20);
  return ((data ?? []) as { id: string; mo_no: string | null; qty: number | null; status: string | null; finished_received: boolean | null }[])
    .filter((m) => !m.finished_received && !MO_CLOSED.includes(String(m.status ?? "")))
    .map((m) => ({ id: String(m.id), mo_no: m.mo_no ?? "", status: m.status, qty: Number(m.qty) || 0 }));
}

/** แถวของ SKU จากผลแนะนำสั่ง (เฉพาะตัวที่ขายใน 30 วัน) · ไม่มี = ยังไม่มียอดขาย */
async function rowOf(admin: Admin, skuId: string) {
  const { data } = await loadReorderCached(admin);
  return { row: data.rows.find((r) => r.sku_id === skuId) ?? null, rules: data.rules, windowDays: data.window_days };
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.platforms.view"); if (denied) return denied;
  const sp = request.nextUrl.searchParams;
  const skuId = (sp.get("sku_id") ?? "").trim();
  if (!isUuid(skuId)) return NextResponse.json({ error: "ไม่พบสินค้า" }, { status: 400 });
  const admin = supabaseAdmin();
  try {
    const [role, { row, rules, windowDays }, skuRes] = await Promise.all([
      getUserRole(request),
      rowOf(admin, skuId),
      admin.from("skus_v2").select("id, code, name_th, cover_image_r2_key, parent_skus_v2 ( cover_image_r2_key )").eq("id", skuId).maybeSingle(),
    ]);
    const sku = skuRes.data as { id: string; code: string; name_th: string | null; cover_image_r2_key: string | null; parent_skus_v2: { cover_image_r2_key?: string | null } | { cover_image_r2_key?: string | null }[] | null } | null;
    if (!sku) return NextResponse.json({ error: "ไม่พบสินค้า" }, { status: 404 });
    const parent = Array.isArray(sku.parent_skus_v2) ? sku.parent_skus_v2[0] : sku.parent_skus_v2;
    const open = await openMosOf(admin, sku.code);
    const info = row ? produceInfo({ ...row, open_mos: open } as ReorderRow, rules, { windowDays, festival: festivalOf(sp.get("festival")) }) : null;
    return NextResponse.json({
      sku: { id: sku.id, code: sku.code, name: sku.name_th ?? "", image: r2ImageUrl(sku.cover_image_r2_key || parent?.cover_image_r2_key || null, 160) },
      is_admin: role === "admin", open_mos: open, info,
      shops_text: row?.shops_text ?? null, mismatch: !!row?.mismatch, error: null,
    });
  } catch (e) {
    console.error("[reorder/produce GET]", e);
    return NextResponse.json({ error: "โหลดข้อมูลสั่งผลิตไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  }
}

/** สร้างคำขอใหม่ไปหาตัวสร้าง/ยกเลิกใบสั่งผลิตเดิม — ส่งต่อเฉพาะตัวยืนยันตัวตน (ไม่ส่ง content-length เดิม) */
function forward(request: NextRequest, path: string, method: string, body?: unknown): NextRequest {
  const h = new Headers({ "content-type": "application/json" });
  for (const k of ["authorization", "cookie"]) { const v = request.headers.get(k); if (v) h.set(k, v); }
  return new NextRequest(new URL(path, request.url), { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.edit"); if (denied) return denied;
  if ((await getUserRole(request)) !== "admin") return NO_ADMIN();
  let body: { sku_id?: string; qty?: number | string; due_date?: string | null; note?: string | null; festival?: number | string | null; force?: boolean };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "อ่านข้อมูลไม่ได้" }, { status: 400 }); }
  const skuId = String(body.sku_id ?? "").trim();
  if (!isUuid(skuId)) return NextResponse.json({ error: "ไม่พบสินค้า" }, { status: 400 });
  const qty = Math.round(Number(body.qty));
  if (!Number.isFinite(qty) || qty < 1 || qty > MOQ_MAX) return NextResponse.json({ error: "จำนวนต้องเป็น 1 ขึ้นไป" }, { status: 400 });
  const due = body.due_date ? String(body.due_date).slice(0, 10) : null;
  if (due && !/^\d{4}-\d{2}-\d{2}$/.test(due)) return NextResponse.json({ error: "วันที่กำหนดเสร็จไม่ถูกต้อง" }, { status: 400 });
  if (due && due < bkkToday()) return NextResponse.json({ error: "กำหนดเสร็จต้องไม่ก่อนวันนี้" }, { status: 400 });
  const note = String(body.note ?? "").trim().slice(0, 500);

  const admin = supabaseAdmin();
  const { data: sku } = await admin.from("skus_v2").select("id, code, name_th").eq("id", skuId).maybeSingle();
  const s = sku as { id: string; code: string; name_th: string | null } | null;
  if (!s?.code) return NextResponse.json({ error: "ไม่พบสินค้า" }, { status: 404 });

  // ผลิตเองได้ไหม + จำนวนแนะนำตอนกด (จดใน audit)
  const [{ row, rules, windowDays }, boms, open] = await Promise.all([
    rowOf(admin, skuId),
    admin.from("bom_headers").select("bom_code, version, is_default").eq("product_sku", s.code).eq("is_active", true).order("version", { ascending: true }),
    openMosOf(admin, s.code),
  ]);
  const bomList = (boms.data ?? []) as { bom_code: string; version: string | null; is_default: boolean | null }[];
  const info = row ? produceInfo({ ...row, open_mos: open } as ReorderRow, rules, { windowDays, festival: festivalOf(body.festival) }) : null;
  const canMake = info ? info.canMake : bomList.length > 0;
  if (!canMake) return NextResponse.json({ error: "สินค้านี้ไม่ได้ผลิตเอง (ไม่มีสูตรผลิต / ตั้งเป็นซื้อมา) — ใช้หน้าแนะนำสั่งเพื่อเปิดใบขอซื้อ" }, { status: 400 });
  if (open.length && !body.force) return NextResponse.json({ error: `มีใบสั่งผลิตที่ยังไม่ปิดอยู่แล้ว (${open.map((m) => m.mo_no).join(", ")})`, open_mos: open, duplicate: true }, { status: 409 });

  const bom = bomList.find((b) => b.is_default) ?? bomList[0] ?? null;
  const res = await createMo(forward(request, "/api/mo", "POST", {
    product_sku: s.code, product_name: s.name_th ?? null, qty, due_date: due, order_date: bkkToday(), status: "confirmed",
    bom_code: bom?.bom_code ?? null, bom_version: bom?.version ?? null,
    note: note || `สั่งผลิตจากแดชบอร์ดช่องทางขาย${info?.suggest != null ? ` (ระบบแนะนำ ${info.suggest} ชิ้น)` : ""}`,
  }));
  const j = await res.json().catch(() => ({ error: "สร้างใบสั่งผลิตไม่สำเร็จ" })) as { id?: string; mo_no?: string; error?: string | null; need_so?: boolean };
  if (!res.ok || !j.id) {
    return NextResponse.json({ error: j.need_so ? `${j.error ?? ""} — เปิดจากหน้าใบสั่งผลิตเพื่อผูกใบสั่งขาย` : (j.error ?? "สร้างใบสั่งผลิตไม่สำเร็จ") }, { status: res.status >= 400 ? res.status : 400 });
  }
  invalidateReorderCache();
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  await writeAudit(admin, {
    action: "mo.quick_create", entityType: "mo", entityId: j.id, actorId: user?.id ?? null, actorName: user?.email ?? null,
    metadata: {
      label: `${j.mo_no} · ${s.code}`, source: "ปุ่มสั่งผลิต (แดชบอร์ด/สินค้าที่ขายได้)", sku_id: s.id, sku: s.code, qty, due_date: due,
      suggested: info?.suggest ?? null, reason: info?.reason ?? null, festival: festivalOf(body.festival), forced_duplicate: open.length > 0,
    },
  });
  return NextResponse.json({ id: j.id, mo_no: j.mo_no, error: null });
}

export async function DELETE(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.edit"); if (denied) return denied;
  if ((await getUserRole(request)) !== "admin") return NO_ADMIN();
  const id = (request.nextUrl.searchParams.get("id") ?? "").trim();
  if (!isUuid(id)) return NextResponse.json({ error: "ไม่พบใบสั่งผลิต" }, { status: 400 });
  const admin = supabaseAdmin();
  const { data: mo } = await admin.from("manufacturing_orders").select("id, mo_no, product_sku, qty, status, is_active").eq("id", id).maybeSingle();
  const m = mo as { id: string; mo_no: string; product_sku: string | null; qty: number | null; status: string | null; is_active: boolean | null } | null;
  if (!m) return NextResponse.json({ error: "ไม่พบใบสั่งผลิต" }, { status: 404 });
  if (m.is_active === false) return NextResponse.json({ ok: true, already: true, error: null });
  const { count } = await admin.from("mo_work_orders").select("id", { count: "exact", head: true }).eq("mo_no", m.mo_no).eq("is_active", true);
  if ((count ?? 0) > 0) return NextResponse.json({ error: "ใบนี้จ่ายงานแล้ว — ยกเลิกที่หน้าใบสั่งผลิต" }, { status: 409 });
  const res = await archiveMo(forward(request, `/api/mo/${id}`, "DELETE"), { params: Promise.resolve({ id }) });
  if (!res.ok) { const j = await res.json().catch(() => ({})) as { error?: string }; return NextResponse.json({ error: j.error ?? "ยกเลิกไม่สำเร็จ" }, { status: res.status }); }
  invalidateReorderCache();
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  await writeAudit(admin, {
    action: "mo.quick_cancel", entityType: "mo", entityId: id, actorId: user?.id ?? null, actorName: user?.email ?? null,
    metadata: { label: `${m.mo_no} · ${m.product_sku ?? ""}`, source: "ปุ่มยกเลิกในแจ้งผลสั่งผลิต", changes: [{ field: "is_active", old: true, new: false }] },
  });
  return NextResponse.json({ ok: true, error: null });
}
