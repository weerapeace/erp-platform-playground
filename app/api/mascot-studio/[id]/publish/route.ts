/**
 * 🎀 ตัวละครขยับได้ — ทำชุดสำหรับเว็บร้าน (ภาพ 8 ไฟล์ + pack.json) ลงโฟลเดอร์รุ่นใหม่ · ยังไม่ขึ้นหน้าร้านจนกว่าจะเลือกใน Section แล้วเผยแพร่
 * POST /api/mascot-studio/<id>/publish  (form: pack = JSON · base, base-s, eyes, eyes-s, still, still-s, [hand, hand-s]) → { data: { pub, version } }
 * สิทธิ์ mascot.edit · audit · รุ่นเก่าไม่ถูกลบ (หน้าร้านที่ยังใช้รุ่นเก่าไม่พัง)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { writeAuditFor } from "@/lib/audit";
import { r2PutObject } from "@/lib/r2";
import { imageKind } from "@/lib/mascot/image-kind";
import { cleanPack, PACK_FILES, packDir, packRef } from "@/lib/mascot/pack";
import { cleanDoc, MASCOT_EDIT } from "@/lib/mascot/rig";
import { bad, loadRow, type Ctx } from "../../_shared";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const denied = await guardApi(request, MASCOT_EDIT); if (denied) return denied;
  const row = await loadRow(ctx); if (!row || row.is_active === false) return bad("ไม่พบตัวละครนี้", 404);
  const doc = cleanDoc(row.doc); if (!doc) return bad("ตัวละครนี้ยังไม่มีภาพ");
  const form = await request.formData().catch(() => null); if (!form) return bad("ข้อมูลที่ส่งมาไม่ถูกต้อง");
  let pack; try { pack = cleanPack(JSON.parse(String(form.get("pack") ?? ""))); } catch { pack = null; }
  if (!pack || pack.W !== doc.W || pack.H !== doc.H) return bad("ชุดภาพไม่ตรงกับตัวละคร ลองเปิดใหม่แล้วส่งอีกครั้ง");
  const files: { name: string; buf: Uint8Array; kind: string }[] = [];
  for (const name of PACK_FILES) {
    if (!pack.hand && name.startsWith("hand")) continue;
    const f = form.get(name); if (!(f instanceof File)) return bad("ชุดภาพไม่ครบ");
    const buf = new Uint8Array(await f.arrayBuffer()), kind = imageKind(buf);
    if (!kind || buf.length > 3_000_000) return bad("ภาพในชุดใช้ไม่ได้");
    files.push({ name, buf, kind });
  }
  const ver = Math.floor(Date.now() / 1000), id = row.id as string, dir = packDir(id, ver);
  try {
    await Promise.all(files.map((f) => r2PutObject(`${dir}/${f.name}.webp`, f.buf, `image/${f.kind}`)));
    await r2PutObject(`${dir}/pack.json`, new TextEncoder().encode(JSON.stringify(pack)), "application/json"); // ไฟล์สุดท้าย = ชุดครบแล้ว
  } catch { return bad("ส่งภาพขึ้นไม่สำเร็จ ลองใหม่อีกครั้ง", 502); }
  const pub = { ver, ref: packRef(id, ver, pack.W, pack.H, pack.pad), at: new Date().toISOString() }, admin = supabaseAdmin();
  const { data, error } = await admin.from("mascot_characters").update({ doc: { ...doc, pub } }).eq("id", id).eq("version", Number(row.version ?? 0)).select("version").maybeSingle();
  if (error || !data) return bad("มีคนบันทึกตัวละครนี้แทรก — เปิดใหม่แล้วส่งอีกครั้ง", 409);
  await writeAuditFor(request, admin, { action: "update", entityType: "mascot_characters", entityId: id, metadata: { op: "web_pack", name: row.name, ref: pub.ref, from: doc.pub?.ref ?? null } });
  return NextResponse.json({ data: { pub, version: data.version }, error: null });
}
