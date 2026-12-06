/**
 * POST /api/assets/supabase/files — งานกับไฟล์ 1 ไฟล์ใน Supabase Storage (เฉพาะแอดมิน = assets.manage)
 *   { action: "sign",    bucket, paths[] }  ลิงก์ชั่วคราว 10 นาที (เปิดดู / คัดลอกลิงก์ / รูปตัวอย่างในกริด)
 *   { action: "trash",   bucket, path }     ย้ายลงถังขยะ (trash/<เวลา>/<path เดิม> ในพื้นที่เดิม) — เฉพาะไฟล์ที่ระบบรู้ว่าไม่มีเอกสารชี้
 *   { action: "restore", bucket, path }     กู้จากถังขยะกลับที่เดิม (ถ้าที่เดิมมีไฟล์ชื่อซ้ำอยู่แล้ว = ไม่ทับ แจ้งกลับ)
 *   { action: "purge",   bucket, path }     ลบถาวร — เฉพาะไฟล์ในถังขยะ (หน้าเว็บถามยืนยันก่อน)
 * ทุกการย้าย/กู้/ลบ ลง audit_logs (entity_type supabase_storage_file)
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAuditFor } from "@/lib/audit";
import { loadSbUsageMap } from "@/lib/supabase-storage-server";
import { fileNameOf, fromTrashPath, isTrashPath, refsKnown, toTrashPath } from "@/lib/supabase-storage";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const SIGN_TTL = 600;
const MAX_SIGN = 120;

const bad = (msg: string, status = 400) => NextResponse.json({ error: msg }, { status });

async function exists(admin: ReturnType<typeof supabaseAdmin>, bucket: string, path: string): Promise<boolean> {
  const i = path.lastIndexOf("/");
  const dir = i > 0 ? path.slice(0, i) : "";
  const name = path.slice(i + 1);
  const { data } = await admin.storage.from(bucket).list(dir, { search: name, limit: 100 });
  return (data ?? []).some((x) => x.name === name && x.id);
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "assets.manage"); if (denied) return denied;
  const admin = supabaseAdmin();
  const body = (await request.json().catch(() => ({}))) as { action?: unknown; bucket?: unknown; path?: unknown; paths?: unknown };
  const action = String(body.action ?? "");
  const bucket = typeof body.bucket === "string" ? body.bucket : "";
  if (!bucket) return bad("ไม่ได้ระบุพื้นที่");
  const { data: buckets } = await admin.storage.listBuckets();
  if (!(buckets ?? []).some((b) => b.id === bucket)) return bad("ไม่พบพื้นที่นี้ใน Supabase", 404);

  if (action === "sign") {
    const paths = (Array.isArray(body.paths) ? body.paths : []).filter((p): p is string => typeof p === "string" && !!p).slice(0, MAX_SIGN);
    if (!paths.length) return NextResponse.json({ urls: {} });
    const { data, error } = await admin.storage.from(bucket).createSignedUrls(paths, SIGN_TTL);
    if (error) return bad("สร้างลิงก์ไม่สำเร็จ กรุณาลองใหม่", 500);
    const urls: Record<string, string> = {};
    for (const d of data ?? []) if (d.path && d.signedUrl) urls[d.path] = d.signedUrl;
    return NextResponse.json({ urls, expires_in: SIGN_TTL });
  }

  const path = typeof body.path === "string" ? body.path : "";
  if (!path || path.includes("..")) return bad("ไม่ได้ระบุไฟล์");

  if (action === "trash") {
    if (isTrashPath(path)) return bad("ไฟล์นี้อยู่ในถังขยะแล้ว");
    if (!refsKnown(bucket, path)) return bad("ระบบยังไม่รู้ว่าไฟล์ในโฟลเดอร์นี้ถูกใช้ที่ไหน — ย้ายลงถังไม่ได้ (กันเอกสารพัง)");
    let usage;
    try { usage = await loadSbUsageMap(admin); } catch { return bad("ตรวจไม่ได้ว่าไฟล์ถูกใช้อยู่ไหม กรุณาลองใหม่", 500); }
    const used = usage.get(`${bucket}/${path}`) ?? [];
    if (used.length) return bad(`ไฟล์นี้ยังถูกใช้อยู่ (${used.map((u) => u.label).join(", ")}) — ย้ายลงถังไม่ได้`, 409);
    const target = toTrashPath(path);
    const { error } = await admin.storage.from(bucket).move(path, target);
    if (error) return bad("ย้ายลงถังขยะไม่สำเร็จ กรุณาลองใหม่", 500);
    await writeAuditFor(request, admin, { action: "trash", entityType: "supabase_storage_file", metadata: { bucket, path, trash_path: target, name: fileNameOf(path) } });
    return NextResponse.json({ ok: true, trash_path: target });
  }

  if (action === "restore") {
    const t = fromTrashPath(path);
    if (!t) return bad("ไฟล์นี้ไม่ได้อยู่ในถังขยะ");
    if (await exists(admin, bucket, t.original)) return bad("ที่เดิมมีไฟล์ชื่อเดียวกันอยู่แล้ว — กู้ทับไม่ได้", 409);
    const { error } = await admin.storage.from(bucket).move(path, t.original);
    if (error) return bad("กู้คืนไม่สำเร็จ กรุณาลองใหม่", 500);
    await writeAuditFor(request, admin, { action: "restore", entityType: "supabase_storage_file", metadata: { bucket, path: t.original, trash_path: path, name: fileNameOf(t.original) } });
    return NextResponse.json({ ok: true, path: t.original });
  }

  if (action === "purge") {
    if (!isTrashPath(path)) return bad("ลบถาวรได้เฉพาะไฟล์ในถังขยะ — ย้ายลงถังก่อน");
    const { error } = await admin.storage.from(bucket).remove([path]);
    if (error) return bad("ลบไม่สำเร็จ กรุณาลองใหม่", 500);
    const t = fromTrashPath(path);
    await writeAuditFor(request, admin, { action: "delete", entityType: "supabase_storage_file", metadata: { bucket, path: t?.original ?? path, trash_path: path, permanent: true } });
    return NextResponse.json({ ok: true });
  }

  return bad("ไม่รู้จักคำสั่งนี้");
}
