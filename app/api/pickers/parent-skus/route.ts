import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";

// ค้นหา Parent SKU (parent_skus_v2) สำหรับ ParentSkuPicker
type Row = { id: string; code: string | null; name_th: string | null; name_en?: string | null; cover_image_r2_key: string | null };

export async function GET(request: NextRequest) {
  const denied = await guardApi(request, "products.view");
  if (denied) return denied;

  const { searchParams } = new URL(request.url);
  const search = (searchParams.get("search") ?? "").trim();
  const limit = Math.min(100, Math.max(1, parseInt(searchParams.get("limit") ?? "24", 10)));
  const offset = Math.max(0, parseInt(searchParams.get("offset") ?? "0", 10));   // แบ่งหน้า (ดูเพิ่มได้)
  // กรองแบรนด์ (ไม่บังคับ): brand_id=<uuid> | brand_id=none (ยังไม่มีแบรนด์)
  const brandParam = (searchParams.get("brand_id") ?? "").trim();
  const brandFilter = brandParam === "none" ? "none" : /^[0-9a-f-]{36}$/i.test(brandParam) ? brandParam : null;
  // จำกัดเฉพาะรุ่นที่ระบุ (ไม่บังคับ): ids=<uuid>,<uuid> — เช่น หน้าทำตัวอย่างให้ลูกค้า = เฉพาะรุ่นสลักชื่อ · ส่ง ids ว่าง = ไม่มีรุ่นให้เลือก
  const hasIds = searchParams.has("ids");
  const onlyIds = (searchParams.get("ids") ?? "").split(",").map((s) => s.trim()).filter((s) => /^[0-9a-f-]{36}$/i.test(s)).slice(0, 300);
  if (hasIds && !onlyIds.length) return NextResponse.json({ data: [], total: 0, error: null });
  const tokens = search ? search.split(/[\s\-_#/.,()]+/).map((t) => t.replace(/[%_()*,]/g, "")).filter(Boolean).slice(0, 6) : [];
  const searching = tokens.length > 0;
  const RANK_WINDOW = 500;   // ค้นหา: ดึงมาจัดอันดับก่อน (เป๊ะ-first) แล้วค่อยตัดหน้า

  const db = supabaseFromRequest(request);
  const base = () => {
    let q = db.from("parent_skus_v2").select("id, code, name_th, name_en, cover_image_r2_key").eq("is_active", true);
    if (hasIds) q = q.in("id", onlyIds);
    return brandFilter === "none" ? q.is("brand_id", null) : brandFilter ? q.eq("brand_id", brandFilter) : q;
  };
  const toRow = (r: Row) => ({ id: r.id, code: r.code ?? "", name: r.name_th ?? r.code ?? "", name_en: r.name_en ?? null, image_key: r.cover_image_r2_key ?? null });

  if (!searching) {
    // ไม่ได้ค้น → เรียงตามรหัส + แบ่งหน้าที่ DB (มี total จริง)
    let q = db.from("parent_skus_v2").select("id, code, name_th, name_en, cover_image_r2_key", { count: "exact" }).eq("is_active", true);
    if (hasIds) q = q.in("id", onlyIds);
    if (brandFilter === "none") q = q.is("brand_id", null);
    else if (brandFilter) q = q.eq("brand_id", brandFilter);
    q = q.order("code", { ascending: true }).range(offset, offset + limit - 1);
    const { data, count, error } = await q;
    if (error) return NextResponse.json({ data: [], total: 0, error: error.message }, { status: 500 });
    return NextResponse.json({ data: ((data ?? []) as Row[]).map(toRow), total: count ?? 0, error: null });
  }

  // ค้นหา → ดึงชุดที่ตรง (จำกัด RANK_WINDOW) มาจัดอันดับ "เหมือนที่สุดขึ้นก่อน" แล้วตัดตามหน้า
  let query = base();
  for (const t of tokens) query = query.or(`code.ilike.%${t}%,name_th.ilike.%${t}%,name_en.ilike.%${t}%`);
  const { data, error } = await query.limit(RANK_WINDOW);
  if (error) return NextResponse.json({ data: [], total: 0, error: error.message }, { status: 500 });

  const rows = ((data ?? []) as Row[]).map(toRow);
  // พิมพ์รหัส SKU ลูก (เช่น MGN406-01M) → เจอ Parent ของมันด้วย (ขึ้นบนสุด) — เจ้าของขอ 2026-12-06 "เลือก SKU ลูก = ใช้ Parent ของมัน"
  let childParentId: string | null = null;
  if (offset === 0 && /^[a-z0-9][a-z0-9\-_.]{2,40}$/i.test(search)) {
    const { data: kid } = await db.from("skus_v2").select("parent_sku_id").ilike("code", search.replace(/[%_]/g, "")).limit(1).maybeSingle();
    childParentId = (kid as { parent_sku_id?: string | null } | null)?.parent_sku_id ?? null;
    if (childParentId && !rows.some((r) => r.id === childParentId)) {
      const { data: par } = await base().eq("id", childParentId).maybeSingle();
      if (par) rows.push(toRow(par as Row));
    }
  }
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9ก-๙]/gi, "");
  const S = norm(search); const nTokens = tokens.map(norm).filter(Boolean);
  const scoreOf = (r: { id: string; code: string; name: string }) => {
    const code = norm(r.code), name = norm(r.name);
    if (S && code === S) return 1_000_000;
    if (childParentId && r.id === childParentId) return 950_000;
    if (S && code.startsWith(S)) return 900_000 - code.length;
    if (S && code.includes(S)) return 800_000 - code.length;
    let s = 0; nTokens.forEach((t, i) => { if (code.startsWith(t)) s += 200 - i * 5; else if (code.includes(t)) s += 120 - i * 5; else if (name.includes(t)) s += 40; });
    return s;
  };
  const ranked = rows.map((r) => ({ r, s: scoreOf(r) }))
    .sort((a, b) => b.s - a.s || a.r.code.localeCompare(b.r.code, "th")).map((x) => x.r);
  return NextResponse.json({ data: ranked.slice(offset, offset + limit), total: ranked.length, error: null });
}

// สร้าง Parent SKU ใหม่ขั้นต่ำ (จากปุ่ม "สร้างใหม่" ใน picker) — code + ชื่อ · ที่เหลือไปเติมในหน้าสินค้า
export async function POST(request: NextRequest) {
  const denied = await guardApi(request, "products.create");
  if (denied) return denied;
  let body: { code?: string; name?: string };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const code = (body.code ?? "").trim();
  if (!code) return NextResponse.json({ error: "ต้องระบุรหัส Parent SKU" }, { status: 400 });
  const name = (body.name ?? "").trim() || code;
  const admin = supabaseAdmin();
  // มีรหัสนี้อยู่แล้ว → คืนตัวเดิม (กันสร้างซ้ำ)
  const { data: exist } = await admin.from("parent_skus_v2").select("id, code, name_th, name_en, cover_image_r2_key").eq("code", code).maybeSingle();
  const found = exist as Row | null;
  if (found?.id) return NextResponse.json({ data: { id: found.id, code: found.code ?? "", name: found.name_th ?? found.code ?? "", image_key: found.cover_image_r2_key ?? null }, created: false, error: null });
  const { data, error } = await admin.from("parent_skus_v2")
    .insert({ code, name_th: name, product_family: "general", is_active: true })
    .select("id, code, name_th, name_en, cover_image_r2_key").single();
  if (error || !data) return NextResponse.json({ error: error?.message ?? "สร้าง Parent SKU ไม่สำเร็จ" }, { status: 400 });
  const r = data as Row;
  return NextResponse.json({ data: { id: r.id, code: r.code ?? "", name: r.name_th ?? r.code ?? "", image_key: r.cover_image_r2_key ?? null }, created: true, error: null });
}
