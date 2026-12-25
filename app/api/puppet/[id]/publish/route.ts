/**
 * ขยับรูปวาดแบบเต็มตัว — ทำชุดสำหรับเว็บร้าน ลงโฟลเดอร์รุ่นใหม่ mascots/<id>/v<รุ่น>/ (รหัสแบบเดียวกับตัวละครแบบง่าย)
 * POST /api/puppet/<id>/publish (form: pack = JSON · atlas, atlas-s, still, still-s) → { data: { pub } } — tasks.edit · audit
 *   ยังไม่ขึ้นหน้าร้านจนกว่าจะใส่ในร่างแล้วกดเผยแพร่ในหน้าจัดการเว็บ · รุ่นเก่าไม่ถูกลบ
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { writeAuditFor } from "@/lib/audit";
import { imageKind } from "@/lib/mascot/image-kind";
import { packDir, packRef } from "@/lib/mascot/pack";
import { cleanPub } from "@/lib/puppet2d/clean";
import { PACK_IMAGES, cleanPuppetPack } from "@/lib/puppet2d/pack-clean";
import { PUPPETS, isUuid } from "@/lib/puppet2d/server";
import { r2PutObject } from "@/lib/r2";
import { supabaseAdmin } from "@/lib/supabase-admin";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

export async function POST(request: NextRequest, ctx: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.edit"); if (denied) return denied;
  const { id } = await ctx.params, admin = supabaseAdmin(); if (!isUuid(id)) return bad("ไม่พบตัวละครนี้", 404);
  const { data: row, error } = await admin.from(PUPPETS).select("id, name, doc, rev, deleted_at").eq("id", id).maybeSingle();
  if (error) return bad("โหลดตัวละครไม่สำเร็จ กรุณาลองใหม่", 500);
  if (!row || row.deleted_at) return bad("ไม่พบตัวละครนี้", 404);
  const form = await request.formData().catch(() => null); if (!form) return bad("ข้อมูลที่ส่งมาไม่ถูกต้อง");
  let pack; try { pack = cleanPuppetPack(JSON.parse(String(form.get("pack") ?? ""))); } catch { pack = null; }
  if (!pack) return bad("ชุดภาพไม่ถูกต้อง ลองเปิดใหม่แล้วส่งอีกครั้ง");
  const files: { name: string; buf: Uint8Array; kind: string }[] = [];
  for (const name of PACK_IMAGES) {
    const f = form.get(name); if (!(f instanceof File)) return bad("ชุดภาพไม่ครบ");
    const buf = new Uint8Array(await f.arrayBuffer()), kind = imageKind(buf); if (!kind) return bad("ภาพในชุดใช้ไม่ได้");
    files.push({ name, buf, kind });
  }
  const ver = Math.floor(Date.now() / 1000), dir = packDir(id, ver);
  try {
    await Promise.all(files.map((f) => r2PutObject(`${dir}/${f.name}.webp`, f.buf, `image/${f.kind}`)));
    await r2PutObject(`${dir}/pack.json`, new TextEncoder().encode(JSON.stringify(pack)), "application/json");   // ไฟล์สุดท้าย = ชุดครบแล้ว
  } catch { return bad("ส่งภาพขึ้นไม่สำเร็จ ลองใหม่อีกครั้ง", 502); }
  const pub = { ver, ref: packRef(id, ver, pack.W, pack.H, pack.pad), at: new Date().toISOString() };
  // rev เดิม: คนที่เปิดแก้อยู่บันทึกต่อได้ (PATCH คงค่า pub ของฐานข้อมูลไว้เสมอ)
  const { data, error: e } = await admin.from(PUPPETS).update({ doc: { ...row.doc, pub } }).eq("id", id).eq("rev", row.rev).select("id").maybeSingle();
  if (e || !data) return bad("มีคนบันทึกตัวละครนี้แทรก ลองส่งอีกครั้ง", 409);
  await writeAuditFor(request, admin, { action: "update", entityType: PUPPETS, entityId: id, metadata: { op: "web_pack", name: row.name, ref: pub.ref, from: cleanPub(row.doc?.pub)?.ref ?? null } });
  return NextResponse.json({ data: { pub }, error: null });
}
