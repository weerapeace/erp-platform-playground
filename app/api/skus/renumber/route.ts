/**
 * POST /api/skus/renumber — จัดเรียง SKU ลูกของรุ่น + รันรหัสใหม่ (เจ้าของสั่ง 2026-12-14)
 * body: { parent_id, items: [{ id, code? }] }  ← ลำดับใน items = ลำดับใหม่ (บันทึก sort_order 1..n) · code = รหัสใหม่ (ไม่ส่ง = คงเดิม)
 *   • เปลี่ยนรหัสได้เฉพาะ SKU ที่ "ยังไม่ถูกใช้" (lib/sku-usage: สต๊อก/ออเดอร์/ลงร้าน/ใบซื้อ ฯลฯ) — ใช้แล้ว = ตอบ 409 ไม่แตะอะไรเลย
 *   • สลับรหัสกันเองได้ (เปลี่ยนเป็นรหัสชั่วคราวก่อน แล้วค่อยใส่รหัสจริง กันชนดัชนีรหัสห้ามซ้ำ)
 *   • บาร์โค้ดที่เท่ากับรหัสเดิม (ค่าเริ่มต้นของระบบ) เปลี่ยนตามรหัสใหม่ · สูตร BOM เปลี่ยนตามเองด้วย trigger trg_bom_lines_follow_sku
 *   • ย้อนกลับ = เรียก API นี้อีกครั้งด้วยลำดับ/รหัสเดิม (หน้าเว็บทำให้ผ่านปุ่ม "ย้อนกลับ")
 * สิทธิ์: products.edit · audit ทุกแถวที่เปลี่ยน (changes ผ่าน auditChangeMeta)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { auditChangeMeta, writeAudit } from "@/lib/audit";
import { skuUsage } from "@/lib/sku-usage";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const CODE_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,59}$/;
type Row = { id: string; code: string; barcode: string | null; sort_order: number | null };

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.edit"); if (denied) return denied;
  let body: { parent_id?: string; items?: { id?: string; code?: string | null }[] };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const parentId = String(body.parent_id ?? "").trim();
  const items = (Array.isArray(body.items) ? body.items : []).slice(0, 300).map((x) => ({ id: String(x?.id ?? ""), code: x?.code == null ? null : String(x.code).trim().toUpperCase() }));
  if (!parentId || !items.length) return NextResponse.json({ error: "ต้องส่งรุ่นและรายการ SKU" }, { status: 400 });

  const admin = supabaseAdmin();
  const { data: all, error: e1 } = await admin.from("skus_v2").select("id, code, barcode, sort_order").eq("parent_sku_id", parentId).eq("is_active", true).limit(500);
  if (e1) return NextResponse.json({ error: e1.message }, { status: 500 });
  const rows = (all ?? []) as Row[];
  const byId = new Map(rows.map((r) => [String(r.id), r]));
  if (items.some((i) => !byId.has(i.id)) || new Set(items.map((i) => i.id)).size !== items.length)
    return NextResponse.json({ error: "มี SKU ที่ไม่อยู่ในรุ่นนี้ หรือส่งซ้ำ — ลองเปิดหน้าใหม่แล้วทำอีกครั้ง" }, { status: 400 });

  // รหัสใหม่: รูปแบบถูก · ไม่ซ้ำกันเอง · ไม่ชน SKU อื่นนอกชุดนี้
  const changes = items.filter((i) => i.code && i.code !== byId.get(i.id)!.code.toUpperCase()).map((i) => ({ id: i.id, old: byId.get(i.id)!.code, next: i.code! }));
  for (const c of changes) if (!CODE_RE.test(c.next)) return NextResponse.json({ error: `รหัส ${c.next} ใช้ได้แค่อักษรอังกฤษ ตัวเลข - _ .` }, { status: 400 });
  const finalCodes = items.map((i) => (i.code ?? byId.get(i.id)!.code).toUpperCase());
  if (new Set(finalCodes).size !== finalCodes.length) return NextResponse.json({ error: "รหัสใหม่ซ้ำกันเอง" }, { status: 400 });
  if (changes.length) {
    const { data: taken } = await admin.from("skus_v2").select("id, code").in("code", changes.map((c) => c.next)).eq("is_active", true);
    const outside = ((taken ?? []) as { id: string; code: string }[]).filter((t) => !byId.has(String(t.id)));
    if (outside.length) return NextResponse.json({ error: `รหัส ${outside.map((o) => o.code).join(", ")} มี SKU อื่นใช้อยู่แล้ว` }, { status: 409 });
    // เปลี่ยนรหัสได้เฉพาะตัวที่ยังไม่ถูกใช้
    const used: { code: string; where: string }[] = [];
    for (const c of changes) {
      const u = await skuUsage(admin, { id: c.id, code: c.old });
      if (u.used) used.push({ code: c.old, where: u.refs.map((r) => r.label).join(" · ") || "สต๊อกคงเหลือ" });
    }
    if (used.length) return NextResponse.json({ error: `เปลี่ยนรหัสไม่ได้ — ${used.map((u) => `${u.code} (${u.where})`).join(", ")}`, used }, { status: 409 });
  }

  const now = new Date().toISOString();
  // 1) รหัสชั่วคราวก่อน (กันชนดัชนีตอนสลับรหัสกัน) → 2) รหัสจริง (+ บาร์โค้ดที่เท่ากับรหัสเดิม)
  const tmp = `~${Date.now().toString(36)}`;
  for (const c of changes) {
    const { error } = await admin.from("skus_v2").update({ code: `${c.old}${tmp}`, updated_at: now }).eq("id", c.id);
    if (error) return NextResponse.json({ error: `เปลี่ยนรหัส ${c.old} ไม่สำเร็จ: ${error.message}` }, { status: 500 });
  }
  const done: { id: string; old: string; next: string }[] = [];
  for (const c of changes) {
    const r = byId.get(c.id)!;
    const patch: Record<string, unknown> = { code: c.next, updated_at: now };
    if (!r.barcode || r.barcode.trim().toUpperCase() === c.old.toUpperCase()) patch.barcode = c.next;
    const { error } = await admin.from("skus_v2").update(patch).eq("id", c.id);
    if (error) {
      // คืนรหัสเดิมให้ทุกตัวที่ยังค้างรหัสชั่วคราว
      for (const x of changes.filter((y) => !done.some((d) => d.id === y.id))) await admin.from("skus_v2").update({ code: x.old, updated_at: now }).eq("id", x.id);
      return NextResponse.json({ error: `ใส่รหัส ${c.next} ไม่สำเร็จ: ${error.message}`, done }, { status: 500 });
    }
    done.push(c);
  }
  // 3) ลำดับใหม่
  const orderChanged: string[] = [];
  for (let i = 0; i < items.length; i++) {
    const r = byId.get(items[i].id)!;
    if (r.sort_order === i + 1) continue;
    await admin.from("skus_v2").update({ sort_order: i + 1 }).eq("id", r.id);
    orderChanged.push(r.id);
  }

  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  for (const r of rows) {
    const c = done.find((d) => d.id === r.id);
    const idx = items.findIndex((i) => i.id === r.id);
    if (!c && !orderChanged.includes(r.id)) continue;
    await writeAudit(admin, {
      action: "update", entityType: "skus_v2", entityId: r.id, actorId: user?.id ?? null, actorName: user?.email ?? null,
      metadata: { via: "sku_renumber", parent_id: parentId, ...auditChangeMeta(
        { ...(c ? { code: c.old } : {}), sort_order: r.sort_order },
        { ...(c ? { code: c.next } : {}), sort_order: idx + 1 },
      ) },
    });
  }
  return NextResponse.json({ data: { changed: done, reordered: orderChanged.length }, error: null });
}
