/**
 * 📐 ไฟล์งาน (PDF / AI / EPS / PSD) ในหน้า SAMPLE Images — รอบ 4 2026-12-09
 *   ต้นฉบับ → Google Drive (ไฟล์ใหญ่ได้ · ไม่ผ่านลิมิต 4.5MB ของเว็บ) โฟลเดอร์ SAMPLE Images › <แบรนด์> › <ปี-เดือน>
 *   รูปพรีวิว JPEG (≤2400px ทำในเครื่องผู้ใช้ · lib/file-preview) → R2 = assets.r2_key → การ์ด/ตัวดูรูป/ส่งเข้าใบงาน ใช้ได้เหมือนรูปธรรมดา
 *
 * POST JSON { step:"start", album_id, name, mime, size }          → { upload_url } (ส่งไฟล์ทีละชิ้นผ่าน /api/drive/upload-chunk · lib/drive-chunk-upload)
 * POST form { step:"finish", album_id, brand_id?, drive_file_id, name, mime, size, preview(jpeg), via, width, height, actor? } → { id }
 * POST form { step:"preview", asset_id, preview(jpeg), via, width, height } → แทนรูปพรีวิว (แนบเอง/ทำใหม่) · ประวัติ changes
 * POST JSON { step:"drive_previews", album_id }                    → ไฟล์ที่ยังไม่มีพรีวิว ใช้ภาพที่ Drive ทำให้ (ทีละ 20) → { done, left }
 * สิทธิ์: start/finish = assets.upload · preview/drive_previews = assets.edit · ประวัติ asset ทุกครั้ง
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { auditDiff, writeAudit } from "@/lib/audit";
import { actorId } from "@/app/api/assets/shared";
import { r2MoveToTrash, r2PutObject } from "@/lib/r2";
import { DRIVE_ROOT_FOLDER_ID, driveConfigured, driveCreateResumableSession, driveEnsureFolder, driveThumbnail } from "@/lib/google-drive";
import { safeDriveName } from "@/lib/content-drive";
import { SAMPLE_ALBUM_MARK, SAMPLE_SOURCE, parseSampleMark } from "@/lib/sample-images";
import { previewKindOf } from "@/lib/file-preview-kind";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Admin = ReturnType<typeof supabaseAdmin>;
const MAX_ORIGINAL = 5 * 1024 * 1024 * 1024;    // 5GB (เท่ากล่องอัป Drive ของใบงาน)
const MAX_PREVIEW = 4 * 1024 * 1024;
const VIA = new Set(["embedded", "render", "render2", "manual", "none", "drive"]);
const isUuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v);
const num = (v: FormDataEntryValue | null) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.round(n) : null; };
const thMonth = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 7);
const previewKey = () => `samples/previews/${thMonth()}/${crypto.randomUUID()}.jpg`;
const driveLink = (id: string) => `https://drive.google.com/file/d/${id}/view`;

async function sampleAlbum(admin: Admin, id: unknown): Promise<{ id: string; brandId: string | null } | null> {
  if (!isUuid(id)) return null;
  const { data } = await admin.from("asset_collections").select("id, description").eq("id", id).like("description", `${SAMPLE_ALBUM_MARK}%`).is("deleted_at", null).maybeSingle();
  const m = data ? parseSampleMark(data.description as string | null) : null;
  return data && m ? { id: data.id as string, brandId: m.brandId } : null;
}

async function driveFolder(admin: Admin, brandId: string | null): Promise<string> {
  const base = await driveEnsureFolder("SAMPLE Images", DRIVE_ROOT_FOLDER_ID);
  let brandName = "ยังไม่ระบุแบรนด์";
  if (brandId) { const { data } = await admin.from("brands").select("name").eq("id", brandId).maybeSingle(); if (data?.name) brandName = String(data.name); }
  const brand = await driveEnsureFolder(safeDriveName(brandName) || "แบรนด์", base);
  return driveEnsureFolder(thMonth(), brand);
}

async function readPreview(form: FormData): Promise<{ bytes: Uint8Array } | string> {
  const f = form.get("preview");
  if (!(f instanceof File) || !f.size) return "ไม่มีรูปพรีวิว";
  if (f.size > MAX_PREVIEW) return "รูปพรีวิวใหญ่เกิน 4MB";
  const bytes = new Uint8Array(await f.arrayBuffer());
  if (!(bytes[0] === 0xff && bytes[1] === 0xd8)) return "รูปพรีวิวต้องเป็น JPEG";
  return { bytes };
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const admin = supabaseAdmin();
  const isForm = (request.headers.get("content-type") ?? "").includes("multipart/form-data");
  try {
    if (!isForm) {
      let body: { step?: string; album_id?: string; name?: string; mime?: string; size?: number };
      try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }

      if (body.step === "start") {
        const denied = await guardApi(request, "assets.upload"); if (denied) return denied;
        const name = safeDriveName(String(body.name ?? "")) || "file";
        if (!previewKindOf(name, String(body.mime ?? ""))) return NextResponse.json({ error: "รับเฉพาะไฟล์ PDF / AI / EPS / PSD" }, { status: 400 });
        const size = Number(body.size);
        if (!(size > 0)) return NextResponse.json({ error: "ไฟล์ว่าง" }, { status: 400 });
        if (size > MAX_ORIGINAL) return NextResponse.json({ error: "ไฟล์ใหญ่เกิน 5GB" }, { status: 400 });
        const album = await sampleAlbum(admin, body.album_id);
        if (!album) return NextResponse.json({ error: "ไม่พบอัลบั้ม" }, { status: 404 });
        if (!driveConfigured()) return NextResponse.json({ error: "ยังไม่ได้ต่อ Google Drive — ไฟล์งาน (AI/PDF/EPS/PSD) ต้องเก็บใน Drive" }, { status: 503 });
        const folder = await driveFolder(admin, album.brandId);
        const upload_url = await driveCreateResumableSession(name, typeof body.mime === "string" && body.mime ? body.mime : "application/octet-stream", folder);
        return NextResponse.json({ data: { upload_url }, error: null });
      }

      if (body.step === "drive_previews") {
        const denied = await guardApi(request, "assets.edit"); if (denied) return denied;
        const album = await sampleAlbum(admin, body.album_id);
        if (!album) return NextResponse.json({ error: "ไม่พบอัลบั้ม" }, { status: 404 });
        const { data: maps } = await admin.from("asset_collection_map").select("asset_id").eq("collection_id", album.id);
        const ids = (maps ?? []).map((m) => m.asset_id as string);
        if (!ids.length) return NextResponse.json({ data: { done: 0, left: 0 }, error: null });
        const { data: rows } = await admin.from("assets").select("id, r2_key, drive_file_id").in("id", ids.slice(0, 1000)).eq("preview_via", "none").not("drive_file_id", "is", null).neq("status", "trashed");
        const todo = (rows ?? []) as { id: string; r2_key: string; drive_file_id: string }[];
        let done = 0;
        const actor = await actorId(request);
        for (const a of todo.slice(0, 20)) {
          const th = await driveThumbnail(a.drive_file_id, 2400).catch(() => null);
          if (!th || !th.bytes.byteLength) continue;
          const key = previewKey().replace(/\.jpg$/, th.contentType.includes("png") ? ".png" : ".jpg");
          await r2PutObject(key, th.bytes, th.contentType);
          await admin.from("assets").update({ r2_key: key, preview_via: "drive", width: null, height: null, updated_at: new Date().toISOString() }).eq("id", a.id);
          if (a.r2_key?.startsWith("samples/previews/")) await r2MoveToTrash(a.r2_key).catch(() => null);
          await writeAudit(admin, { action: "update", entityType: "asset", entityId: a.id, actorId: actor, metadata: { kind: "sample_preview", changes: auditDiff({ preview_via: "none" }, { preview_via: "drive" }) } });
          done++;
        }
        return NextResponse.json({ data: { done, left: todo.length - done }, error: null });
      }
      return NextResponse.json({ error: "ไม่รู้จักคำสั่ง" }, { status: 400 });
    }

    // ── form: finish / preview ──
    const form = await request.formData();
    const step = String(form.get("step") ?? "");
    const viaRaw = String(form.get("via") ?? "");
    const via = VIA.has(viaRaw) ? viaRaw : "none";

    if (step === "finish") {
      const denied = await guardApi(request, "assets.upload"); if (denied) return denied;
      const album = await sampleAlbum(admin, form.get("album_id"));
      if (!album) return NextResponse.json({ error: "ไม่พบอัลบั้ม" }, { status: 404 });
      const driveId = String(form.get("drive_file_id") ?? "").trim();
      if (!/^[\w-]{10,}$/.test(driveId)) return NextResponse.json({ error: "ยังไม่ได้เก็บไฟล์ต้นฉบับ" }, { status: 400 });
      const name = String(form.get("name") ?? "").trim().slice(0, 200) || "file";
      const pv = await readPreview(form);
      if (typeof pv === "string") return NextResponse.json({ error: pv }, { status: 400 });
      const key = previewKey();
      await r2PutObject(key, pv.bytes, "image/jpeg");
      const brandRaw = form.get("brand_id");
      const ext = (/\.([a-z0-9]+)$/i.exec(name)?.[1] ?? "").toLowerCase() || null;
      const actor = String(form.get("actor") ?? "").slice(0, 120) || null;
      const { data: ins, error } = await admin.from("assets").insert({
        title: name.replace(/\.[^.]+$/, ""), file_name: name, r2_key: key, asset_type: "design",
        content_type: String(form.get("mime") ?? "") || null, ext, size_bytes: num(form.get("size")),
        width: num(form.get("width")), height: num(form.get("height")), status: "active", source: SAMPLE_SOURCE,
        collection_id: album.id, brand_id: isUuid(brandRaw) ? brandRaw : album.brandId, uploaded_by: actor,
        drive_file_id: driveId, master_url: driveLink(driveId), preview_via: via,
      }).select("id").single();
      if (error || !ins) return NextResponse.json({ error: `บันทึกไฟล์ไม่สำเร็จ: ${error?.message ?? ""}` }, { status: 500 });
      await admin.from("asset_collection_map").upsert({ asset_id: ins.id, collection_id: album.id }, { onConflict: "asset_id,collection_id", ignoreDuplicates: true });
      await writeAudit(admin, { action: "create", entityType: "asset", entityId: ins.id as string, actorId: await actorId(request), actorName: actor,
        metadata: { kind: "sample_design", album: album.id, file: name, preview_via: via, drive_file_id: driveId } });
      return NextResponse.json({ data: { id: ins.id }, error: null });
    }

    if (step === "preview") {
      const denied = await guardApi(request, "assets.edit"); if (denied) return denied;
      const id = form.get("asset_id");
      if (!isUuid(id)) return NextResponse.json({ error: "ไม่พบไฟล์" }, { status: 400 });
      const { data: cur } = await admin.from("assets").select("id, r2_key, preview_via, width, height, source").eq("id", id).maybeSingle();
      if (!cur || cur.source !== SAMPLE_SOURCE) return NextResponse.json({ error: "ไม่พบไฟล์" }, { status: 404 });
      const pv = await readPreview(form);
      if (typeof pv === "string") return NextResponse.json({ error: pv }, { status: 400 });
      const key = previewKey();
      await r2PutObject(key, pv.bytes, "image/jpeg");
      const next = { r2_key: key, preview_via: via === "none" ? "manual" : via, width: num(form.get("width")), height: num(form.get("height")) };
      const { error } = await admin.from("assets").update({ ...next, updated_at: new Date().toISOString() }).eq("id", id);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      // รูปพรีวิวเดิมของไฟล์นี้ (ไม่ใช่รูปที่ลงเอง) → ถังขยะ R2 (เก็บ 30 วัน)
      if (String(cur.r2_key).startsWith("samples/previews/")) await r2MoveToTrash(String(cur.r2_key)).catch(() => null);
      await writeAudit(admin, { action: "update", entityType: "asset", entityId: id, actorId: await actorId(request),
        metadata: { kind: "sample_preview", changes: auditDiff({ preview_via: cur.preview_via, width: cur.width, height: cur.height }, { preview_via: next.preview_via, width: next.width, height: next.height }) } });
      return NextResponse.json({ data: { id, r2_key: key }, error: null });
    }
    return NextResponse.json({ error: "ไม่รู้จักคำสั่ง" }, { status: 400 });
  } catch (e) {
    console.error("[sample-images/design]", e);
    return NextResponse.json({ error: `ทำรายการไม่สำเร็จ: ${e instanceof Error ? e.message : e}` }, { status: 500 });
  }
}
