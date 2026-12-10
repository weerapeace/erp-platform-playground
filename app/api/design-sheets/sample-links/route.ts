/**
 * ใบงานออกแบบ ↔ อัลบั้ม SAMPLE Images แบบผูกตรง (ปุ่ม "เชื่อม SAMPLE Images" แบบ B · เจ้าของเลือก 2026-12-10)
 * ตรรกะ: lib/design-sheet-sample-sync(.ts|-server.ts) · ที่เก็บ: china_app_settings `ds_sample:<sheetId>` (ไม่มีตารางใหม่)
 *
 * GET  ?sheet=<id>                         → อัลบั้มที่ผูก + รูปในอัลบั้ม (ติ๊กว่าอยู่ในใบงานแล้ว) + สวิตช์แบรนด์ — products.view
 * GET  ?auto=1                             → แบรนด์ที่ปิด "ขยับสถานะอัตโนมัติ" — products.view
 * POST {op:"sync", sheet_id}               → ซิงค์รูปใหม่ (ตอนเปิดใบงาน) — products.view (+ แก้ใบงานได้ = อาจขยับสถานะ)
 * POST {op:"sync_all"}                     → บอร์ด: ซิงค์ทุกใบที่มีรูปใหม่ + เวลาที่ซิงค์ (ทำป้าย SAMPLE +n) — products.view
 * POST {op:"link", sheet_id, album_id}     → ผูกอัลบั้มเพิ่ม แล้วซิงค์ทันที — products.edit · audit
 * POST {op:"unlink", sheet_id, album_id, remove_photos} → เลิกผูก (เลือกเอารูปที่ซิงค์ออกจากใบงานด้วยได้) — products.edit · audit
 * POST {op:"restore", sheet_id, before, removed_ids?} → ย้อนกลับ (ปุ่มย้อนในแจ้งผล) — products.edit · audit
 * POST {op:"brand_auto", brand_id, on}     → เปิด/ปิด ขยับสถานะอัตโนมัติรายแบรนด์ — products.edit · audit
 * ย้อนการขยับสถานะ = PATCH /api/design-sheets/<id> {status: เดิม} (ตัวแก้ใบงานกลาง)
 */
import { NextRequest, NextResponse } from "next/server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { auditDiff, writeAudit } from "@/lib/audit";
import { assetsToSync, cleanSampleLink, type SampleLink } from "@/lib/design-sheet-sample-sync";
import {
  loadAllSampleLinks, loadAutoOffBrands, loadSampleAlbums, loadSampleLink, saveSampleLink, setBrandAutoMove, sheetAttachedKeys, syncSheetSamples,
} from "@/lib/design-sheet-sample-sync-server";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const noStore = { headers: { "Cache-Control": "no-store" } };
const EPOCH = new Date(0).toISOString();
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function GET(request: NextRequest) {
  const denied = await guardApi(request, "products.view");
  if (denied) return denied;
  const sp = new URL(request.url).searchParams;
  const admin = supabaseAdmin();
  try {
    if (sp.get("auto")) return NextResponse.json({ data: { off: [...await loadAutoOffBrands(admin)] }, error: null }, noStore);
    const sheetId = sp.get("sheet") ?? "";
    if (!UUID.test(sheetId)) return bad("sheet ไม่ถูกต้อง");
    const [link, attached, { data: s }] = await Promise.all([
      loadSampleLink(admin, sheetId), sheetAttachedKeys(admin, sheetId),
      admin.from("design_sheets").select("brand_id").eq("id", sheetId).maybeSingle(),
    ]);
    const albums = await loadSampleAlbums(admin, link.album_ids);
    const keys = new Set(attached.map((a) => a.file_path));
    const brandId = (s as { brand_id: string | null } | null)?.brand_id ?? null;
    const autoOff = brandId ? (await loadAutoOffBrands(admin)).has(brandId) : false;
    return NextResponse.json({
      data: {
        album_ids: link.album_ids, first_synced_at: link.first_synced_at, brand_auto_off: autoOff,
        albums: albums.map((a) => ({ id: a.id, name: a.name, brand_id: a.brand_id, photos: a.photos.map((p) => ({ id: p.id, r2_key: p.r2_key, file_name: p.file_name, in_sheet: keys.has(p.r2_key) })) })),
      }, error: null,
    }, noStore);
  } catch (e) {
    console.error("[sample-links] GET failed:", e);
    return bad("โหลดการเชื่อม SAMPLE ไม่สำเร็จ", 500);
  }
}

export async function POST(request: NextRequest) {
  let b: { op?: string; sheet_id?: string; album_id?: string; remove_photos?: boolean; before?: unknown; removed_ids?: unknown; brand_id?: string; on?: boolean };
  try { b = await request.json(); } catch { return bad("invalid JSON"); }
  const op = String(b.op ?? "");
  const needEdit = ["link", "unlink", "restore", "brand_auto"].includes(op);
  const denied = await guardApi(request, needEdit ? "products.edit" : "products.view");
  if (denied) return denied;
  const admin = supabaseAdmin();
  const db = supabaseFromRequest(request);
  const { data: { user } } = await db.auth.getUser();
  const who = user ? { id: user.id, email: user.email ?? null } : null;
  const actor = user?.email ?? null;
  const can = (perm: string) => apiCan(request, perm);
  const canMove = await apiCan(request, "products.edit");
  const audit = (action: string, entityId: string, metadata: Record<string, unknown>) =>
    writeAudit(admin, { action, entityType: "design_sheet", entityId, actorId: user?.id ?? null, actorName: actor, metadata });

  try {
    if (op === "sync_all") {
      const links = await loadAllSampleLinks(admin);
      const results: Record<string, { added: number; moved: unknown }> = {};
      if (canMove && links.size) {
        // หาเฉพาะใบที่มีรูปที่ยังไม่ซิงค์ (โหลดรูปทุกอัลบั้มทีเดียว) แล้วค่อยซิงค์ทีละใบ — ใบที่ไม่มีอะไรใหม่ไม่แตะ
        const albums = await loadSampleAlbums(admin, [...new Set([...links.values()].flatMap((l) => l.album_ids))]);
        const byAlbum = new Map(albums.map((a) => [a.id, a.photos]));
        const autoOff = await loadAutoOffBrands(admin);
        let n = 0;
        for (const [sheetId, link] of links) {
          const photos = link.album_ids.flatMap((id) => byAlbum.get(id) ?? []);
          if (!assetsToSync(photos, link, []).length) continue;
          if (++n > 25) break;   // กันรอบเดียวหนักเกิน · ที่เหลือซิงค์รอบหน้า/ตอนเปิดใบงาน
          const r = await syncSheetSamples(admin, db, sheetId, { actor, user: who, canMove, can, link, autoOff });
          if (r.added || r.moved) results[sheetId] = r;
        }
      }
      const fresh = Object.keys(results).length ? await loadAllSampleLinks(admin) : links;
      const sheets = Object.fromEntries([...fresh].map(([id, l]) => [id, { albums: l.album_ids.length, synced_at: l.synced.map((s) => s.at) }]));
      return NextResponse.json({ data: { results, sheets }, error: null }, noStore);
    }

    if (op === "brand_auto") {
      const brandId = String(b.brand_id ?? "");
      if (!UUID.test(brandId)) return bad("brand ไม่ถูกต้อง");
      const on = b.on !== false;
      const before = await setBrandAutoMove(admin, brandId, on);
      await writeAudit(admin, { action: "update", entityType: "brand", entityId: brandId, actorId: user?.id ?? null, actorName: actor,
        metadata: { setting: "sample_auto_status", changes: auditDiff({ sample_auto_status: before }, { sample_auto_status: on }) } });
      return NextResponse.json({ data: { on, before }, error: null });
    }

    const sheetId = String(b.sheet_id ?? "");
    if (!UUID.test(sheetId)) return bad("sheet ไม่ถูกต้อง");
    const { data: sheet } = await admin.from("design_sheets").select("id, code, name").eq("id", sheetId).maybeSingle();
    if (!sheet) return bad("ไม่พบใบงาน", 404);
    const meta = { code: (sheet as { code: string }).code, name: (sheet as { name: string }).name };

    if (op === "sync") {
      const r = await syncSheetSamples(admin, db, sheetId, { actor, user: who, canMove, can });
      return NextResponse.json({ data: r, error: null }, noStore);
    }

    const before = await loadSampleLink(admin, sheetId);

    if (op === "link") {
      const albumId = String(b.album_id ?? "");
      if (!UUID.test(albumId)) return bad("album ไม่ถูกต้อง");
      const [album] = await loadSampleAlbums(admin, [albumId]);
      if (!album) return bad("ไม่พบอัลบั้ม SAMPLE (อาจอยู่ในถังขยะ)", 404);
      if (before.album_ids.includes(albumId)) return NextResponse.json({ data: { changed: false, album_name: album.name, before, added: 0, moved: null }, error: null });
      const next: SampleLink = { ...before, album_ids: [...before.album_ids, albumId] };
      await saveSampleLink(admin, sheetId, next);
      await audit("sample_link", sheetId, { ...meta, album_id: albumId, album_name: album.name, changes: auditDiff({ sample_albums: before.album_ids }, { sample_albums: next.album_ids }) });
      const r = await syncSheetSamples(admin, db, sheetId, { actor, user: who, canMove, can, link: next });
      return NextResponse.json({ data: { changed: true, album_name: album.name, before, ...r }, error: null });
    }

    if (op === "unlink") {
      const albumId = String(b.album_id ?? "");
      if (!before.album_ids.includes(albumId)) return NextResponse.json({ data: { changed: false, before, removed: 0, removed_ids: [] }, error: null });
      const [album] = await loadSampleAlbums(admin, [albumId]);
      const next: SampleLink = { ...before, album_ids: before.album_ids.filter((id) => id !== albumId) };
      const removedIds: string[] = [];
      if (b.remove_photos && album) {
        // เอาออกเฉพาะรูปที่ "ระบบซิงค์เข้า" จากอัลบั้มนี้ (รูปที่แนบเองไม่แตะ) — ไฟล์จริงยังอยู่ในอัลบั้ม
        const synced = new Set(before.synced.filter((s) => s.at > EPOCH).map((s) => s.id));   // ที่จดเวลา 0 = อยู่ในใบงานก่อนผูก (แนบเอง) → ไม่เอาออก
        const keys = new Map(album.photos.filter((p) => synced.has(p.id)).map((p) => [p.r2_key, p.id]));
        for (const a of await sheetAttachedKeys(admin, sheetId)) {
          const assetId = keys.get(a.file_path);
          if (!assetId) continue;
          const { error } = await db.rpc("erp_playground_attachments_delete", { p_id: a.id, p_actor: actor });
          if (error) return bad(error.message.includes("สิทธิ์") ? error.message : "เอารูปออกจากใบงานไม่สำเร็จ", 403);
          removedIds.push(assetId);
        }
        if (removedIds.length) await admin.from("asset_usages").delete().eq("module", "design_sheet").eq("record_id", sheetId).eq("field", "attachment").in("asset_id", removedIds);
        next.synced = before.synced.filter((s) => !removedIds.includes(s.id));
      }
      await saveSampleLink(admin, sheetId, next);
      await audit("sample_unlink", sheetId, { ...meta, album_id: albumId, album_name: album?.name ?? null, removed_photos: removedIds.length, changes: auditDiff({ sample_albums: before.album_ids }, { sample_albums: next.album_ids }) });
      return NextResponse.json({ data: { changed: true, album_name: album?.name ?? "", before, removed: removedIds.length, removed_ids: removedIds }, error: null });
    }

    if (op === "restore") {
      const prev = cleanSampleLink(b.before);
      const removed = new Set(Array.isArray(b.removed_ids) ? b.removed_ids.map(String) : []);
      // รูปที่เพิ่งเอาออก ตัดออกจากรายการ "ซิงค์แล้ว" → ซิงค์รอบนี้ใส่กลับเข้าใบงาน
      const next: SampleLink = { ...prev, synced: prev.synced.filter((s) => !removed.has(s.id)) };
      await saveSampleLink(admin, sheetId, next);
      await audit("sample_link_restore", sheetId, { ...meta, changes: auditDiff({ sample_albums: before.album_ids }, { sample_albums: next.album_ids }) });
      const r = removed.size ? await syncSheetSamples(admin, db, sheetId, { actor, user: who, canMove: false, can, link: next }) : { added: 0, moved: null };
      return NextResponse.json({ data: r, error: null });
    }
    return bad("op ไม่ถูกต้อง");
  } catch (e) {
    console.error("[sample-links] POST failed:", e);
    return bad(e instanceof Error && /[ก-๙]/.test(e.message) ? e.message : "บันทึกไม่สำเร็จ", 500);
  }
}
