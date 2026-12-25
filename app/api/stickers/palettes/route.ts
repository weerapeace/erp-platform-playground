/**
 * ชุดสีหลายชิ้นพร้อมกัน (เปลี่ยนสีทั้งชุดตามแบรนด์ · ข้อเสนอ 2) — สิทธิ์ assets.edit · audit ทีละชิ้น
 * POST   { name, name_en, items: [{ id, map }] }          → { data: { done: [{ id, palette_id }], failed: [id] } }
 * DELETE { items: [{ id, palette_id }] }                   → ย้อนกลับ (เอาชุดสีที่เพิ่งเพิ่มออก)
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { auditDiff, writeAuditFor } from "@/lib/audit";
import { STICKER_BULK_MAX, STICKER_PALETTE_MAX, STICKER_TABLE, cleanPalettes, type StickerPalette } from "@/lib/stickers";
import { loadStickers } from "@/lib/sticker-server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
const UUID = /^[0-9a-f-]{36}$/i;
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

async function run(request: NextRequest, make: (b: Record<string, unknown>, item: Record<string, unknown>, cur: StickerPalette[]) => { next: StickerPalette[]; pid: string } | null) {
  const denied = await guardApi(request, "assets.edit"); if (denied) return denied;
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return bad("ข้อมูลไม่ถูกต้อง"); }
  const items = (Array.isArray(b.items) ? b.items : []).filter((x): x is Record<string, unknown> => !!x && UUID.test(String((x as { id?: unknown }).id)));
  if (!items.length) return bad("ยังไม่ได้เลือกสติกเกอร์");
  if (items.length > STICKER_BULK_MAX) return bad(`ทำได้ครั้งละไม่เกิน ${STICKER_BULK_MAX} ชิ้น`);
  const admin = supabaseAdmin();
  const done: { id: string; palette_id: string }[] = [], failed: string[] = [];
  try {
    const cur = new Map((await loadStickers(admin, { ids: items.map((x) => String(x.id)) })).map((s) => [s.id, s]));
    for (let i = 0; i < items.length; i += 10) {
      await Promise.all(items.slice(i, i + 10).map(async (x) => {
        const id = String(x.id), s = cur.get(id), r = s ? make(b, x, s.palettes) : null;
        if (!s || !r) { failed.push(id); return; }
        const { error } = await admin.from(STICKER_TABLE).update({ palettes: r.next, updated_at: new Date().toISOString() }).eq("asset_id", id);
        if (error) { failed.push(id); return; }
        done.push({ id, palette_id: r.pid });
        await writeAuditFor(request, admin, { action: "bulk_update", entityType: STICKER_TABLE, entityId: id, metadata: { name: s.asset.title, changes: auditDiff({ palettes: s.palettes }, { palettes: r.next }) } });
      }));
    }
  } catch (e) { console.error("[stickers palettes]", e); if (!done.length) return bad("บันทึกไม่สำเร็จ กรุณาลองใหม่", 500); }
  return NextResponse.json({ data: { done, failed }, error: null });
}

export const POST = (request: NextRequest) => run(request, (b, x, cur) => {
  const pid = crypto.randomUUID().slice(0, 12);
  const add = cleanPalettes([{ id: pid, name: b.name, name_en: b.name_en, map: x.map }])[0];
  return add && cur.length < STICKER_PALETTE_MAX ? { next: [...cur, add], pid } : null;
});
export const DELETE = (request: NextRequest) => run(request, (_b, x, cur) => ({ next: cur.filter((p) => p.id !== x.palette_id), pid: String(x.palette_id ?? "") }));
