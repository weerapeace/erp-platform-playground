/**
 * POST /api/assets/bulk — ทำกับหลายไฟล์พร้อมกัน
 *   body: { action: "tag" | "untag" | "move", asset_ids: string[], tag?: string, collection_id?: string | null }
 *   - tag   : ติดแท็ก (สร้างแท็กถ้ายังไม่มี) ให้ทุกไฟล์
 *   - untag : เอาแท็กออกจากทุกไฟล์
 *   - move  : ย้ายทุกไฟล์ไปอัลบั้ม (collection_id=null = เอาออกจากอัลบั้ม) · ตอบ added = ไฟล์ที่เพิ่งเข้าอัลบั้ม (ไว้ย้อนกลับ)
 *   - remove_from : เอาออกจากอัลบั้ม collection_id อัลบั้มเดียว (ย้อนกลับการลากรูปวางลงอัลบั้ม)
 *   - tag + tags[] : ติดหลายแท็กรอบเดียว · ตอบ tag_pairs = คู่ (ไฟล์, แท็ก) ที่เพิ่งติดจริง (ไว้ย้อนกลับ)
 *   - remove_tag_pairs + pairs[] : ย้อนกลับการติดแท็ก (เอาออกเฉพาะคู่ที่เพิ่งติด ไม่แตะแท็กที่มีอยู่ก่อน)
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAudit } from "@/lib/audit";
import { actorId, normalizeCodes, normalizeSizes, resolveTagIds } from "../shared";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type BulkEditFields = {
  brand_id?: string | null; artwork_types?: unknown; sizes?: unknown;
  parent_sku_codes?: unknown; keywords?: string | null; add_tags?: string[];
  master_path?: string | null; master_url?: string | null;
};

export async function POST(request: NextRequest) {
  const denied = await guardApi(request, "assets.edit");
  if (denied) return denied;

  let b: { action?: string; asset_ids?: string[]; tag?: string; tags?: string[]; pairs?: { asset_id: string; tag_id: string }[]; collection_id?: string | null; fields?: BulkEditFields };
  try { b = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }

  const action = b.action;
  const ids = Array.isArray(b.asset_ids) ? [...new Set(b.asset_ids.filter(Boolean))] : [];
  if (!action || ids.length === 0) return NextResponse.json({ error: "ต้องมี action + asset_ids" }, { status: 400 });

  const admin = supabaseAdmin();

  let added: string[] | undefined;
  let tagPairs: { asset_id: string; tag_id: string }[] | undefined;   // คู่ที่เพิ่งติดแท็ก (ย้อนกลับ)
  if (action === "remove_from") {
    // เอาออกจากอัลบั้มเดียว (ใช้ย้อนกลับการลากรูปเข้าอัลบั้ม) — อัลบั้มหลักที่ชี้อัลบั้มนี้ → ย้ายไปอัลบั้มอื่นที่ยังอยู่ หรือว่าง
    const target = b.collection_id || null;
    if (!target) return NextResponse.json({ error: "ต้องระบุอัลบั้ม" }, { status: 400 });
    const { error } = await admin.from("asset_collection_map").delete().eq("collection_id", target).in("asset_id", ids);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    const { data: still } = await admin.from("asset_collection_map").select("asset_id, collection_id").in("asset_id", ids);
    const other = new Map(((still ?? []) as { asset_id: string; collection_id: string }[]).map((m) => [m.asset_id, m.collection_id]));
    for (const id of ids)
      await admin.from("assets").update({ collection_id: other.get(id) ?? null, updated_at: new Date().toISOString() }).eq("id", id).eq("collection_id", target);
  } else if (action === "move") {
    const target = b.collection_id || null;
    if (target) {
      // ตัวที่อยู่ในอัลบั้มนี้อยู่แล้ว — คืนเฉพาะตัวที่เพิ่มใหม่ (ย้อนกลับจะเอาออกเฉพาะตัวพวกนี้)
      const { data: had } = await admin.from("asset_collection_map").select("asset_id").eq("collection_id", target).in("asset_id", ids);
      const hadSet = new Set(((had ?? []) as { asset_id: string }[]).map((m) => m.asset_id));
      added = ids.filter((id) => !hadSet.has(id));
      // เพิ่มเข้าอัลบั้ม (asset อยู่ได้หลายอัลบั้ม)
      const { error } = await admin.from("asset_collection_map").upsert(
        ids.map((asset_id) => ({ asset_id, collection_id: target })),
        { onConflict: "asset_id,collection_id", ignoreDuplicates: true });
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      // ตั้งเป็นอัลบั้มหลักให้ตัวที่ยังไม่มี
      await admin.from("assets").update({ collection_id: target, updated_at: new Date().toISOString() })
        .in("id", ids).is("collection_id", null);
    } else {
      // เอาออกจากทุกอัลบั้ม
      await admin.from("asset_collection_map").delete().in("asset_id", ids);
      await admin.from("assets").update({ collection_id: null, updated_at: new Date().toISOString() }).in("id", ids);
    }
  } else if (action === "tag" || action === "untag") {
    const names = [...new Set([...(Array.isArray(b.tags) ? b.tags : []), b.tag ?? ""].map((x) => String(x ?? "").trim()).filter(Boolean))];
    if (!names.length) return NextResponse.json({ error: "ต้องมีชื่อแท็ก" }, { status: 400 });
    // ชื่อ → id (รู้จักชื่อเก่าของแท็กที่ถูกรวม · ติดแท็ก = สร้างถ้ายังไม่มี)
    const tagIds = [...new Set((await resolveTagIds(admin, names, { create: action === "tag" })).values())];
    if (!tagIds.length) return NextResponse.json({ ok: true, error: null });   // untag แท็กที่ไม่มี = ไม่ต้องทำอะไร

    if (action === "tag") {
      // คู่ที่มีอยู่แล้ว → ไม่นับเป็น "เพิ่งติด" (ย้อนกลับจะไม่ถอดของเดิม)
      const { data: had } = await admin.from("asset_tag_map").select("asset_id, tag_id").in("tag_id", tagIds).in("asset_id", ids);
      const hadSet = new Set(((had ?? []) as { asset_id: string; tag_id: string }[]).map((r) => `${r.asset_id}|${r.tag_id}`));
      const rows = ids.flatMap((asset_id) => tagIds.map((tag_id) => ({ asset_id, tag_id })));
      const { error } = await admin.from("asset_tag_map").upsert(rows, { onConflict: "asset_id,tag_id", ignoreDuplicates: true });
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      tagPairs = rows.filter((r) => !hadSet.has(`${r.asset_id}|${r.tag_id}`));
    } else {
      const { error } = await admin.from("asset_tag_map").delete().in("tag_id", tagIds).in("asset_id", ids);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    }
  } else if (action === "remove_tag_pairs") {
    const pairs = (Array.isArray(b.pairs) ? b.pairs : []).filter((p) => p && typeof p.asset_id === "string" && typeof p.tag_id === "string" && ids.includes(p.asset_id));
    const byTag = new Map<string, string[]>();
    for (const p of pairs) byTag.set(p.tag_id, [...(byTag.get(p.tag_id) ?? []), p.asset_id]);
    for (const [tagId, aIds] of byTag)
      for (let i = 0; i < aIds.length; i += 500) {
        const { error } = await admin.from("asset_tag_map").delete().eq("tag_id", tagId).in("asset_id", aIds.slice(i, i + 500));
        if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      }
  } else if (action === "edit") {
    // แก้หลายฟิลด์พร้อมกัน — เฉพาะฟิลด์ที่ส่งมา (ค่าเดิมถูกแทนที่ · แท็ก = เพิ่มเข้าไป ไม่ลบของเดิม)
    const f = b.fields ?? {};
    const patch: Record<string, unknown> = {};
    if (f.brand_id !== undefined) patch.brand_id = f.brand_id || null;
    if (f.artwork_types !== undefined) { const t = normalizeCodes(f.artwork_types); patch.artwork_types = t; patch.artwork_type = t[0] ?? null; }
    if (f.sizes !== undefined) patch.sizes = normalizeSizes(f.sizes);
    if (f.parent_sku_codes !== undefined) patch.parent_sku_codes = normalizeCodes(f.parent_sku_codes);
    if (f.keywords !== undefined) patch.keywords = f.keywords || null;
    if (f.master_path !== undefined) patch.master_path = (f.master_path ?? "").trim() || null;
    if (f.master_url !== undefined) patch.master_url = (f.master_url ?? "").trim() || null;
    if (Object.keys(patch).length) {
      patch.updated_at = new Date().toISOString();
      const { error } = await admin.from("assets").update(patch).in("id", ids);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    }
    // เพิ่มแท็ก (merge — ไม่ลบแท็กเดิม)
    if (Array.isArray(f.add_tags)) {
      const tagIds = [...new Set((await resolveTagIds(admin, f.add_tags.map((x) => String(x)), { create: true })).values())];
      if (tagIds.length) await admin.from("asset_tag_map").upsert(ids.flatMap((asset_id) => tagIds.map((tag_id) => ({ asset_id, tag_id }))), { onConflict: "asset_id,tag_id", ignoreDuplicates: true });
    }
  } else {
    return NextResponse.json({ error: "action ไม่ถูกต้อง" }, { status: 400 });
  }

  await writeAudit(admin, {
    action: `bulk_${action}`, entityType: "asset", actorId: await actorId(request),
    metadata: { count: ids.length, tag: b.tag ?? null, tags: b.tags ?? null, collection_id: b.collection_id ?? null, ...(tagPairs ? { added_pairs: tagPairs.length } : {}), ...(action === "remove_tag_pairs" ? { pairs: (b.pairs ?? []).length } : {}) },
  });
  return NextResponse.json({ ok: true, count: ids.length, ...(added ? { added } : {}), ...(tagPairs ? { tag_pairs: tagPairs } : {}), error: null });
}
