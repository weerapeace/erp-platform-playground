/**
 * POST /api/online-stock/line-mini — หน้าเล็ก "รับของเข้า" ในไลน์ (LIFF /a?orl=<sid>) · ไม่ใช้การล็อกอินเว็บ (ไม่มี guardApi)
 *   ทุกคำขอต้องมี id_token ของ LINE → ตรวจกับ LINE ทุกครั้ง → บัญชี ERP ที่ผูกไลน์ → สิทธิ์เท่าบัญชีนั้น (lib/online-receive-line-mini)
 *   JSON { sid, op:"peek" } (ไม่ต้องมี id_token · ให้หน้าขึ้นไว ดูอย่างเดียว) · { id_token, sid, op }: op=load → { gate } | { view } · op=save {mo_id, good, bad, mode:o|c|k} → { summary, undo_until } · op=undo → { summary } · op=renew = ขอลิงก์ใหม่ (นับเวลาใหม่)
 *   แก้หลังบันทึก: op=edit {kind:add|reduce|move, qty, to_mo_id} → { summary, view } · op=search {q} → { list } (หาเป้าหมายเปลี่ยนรหัส)
 *   multipart (id_token, sid, file) = แนบรูป → { count }
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { orlMiniAuth, orlMiniLoad, orlMiniPeek, orlMiniPhoto, orlMiniRenew, orlMiniSave, orlMiniUndo, orlMiniEdit, orlMiniSearch } from "@/lib/online-receive-line-mini";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const H = { "Cache-Control": "no-store" };
const fail = (error: string, status: number) => NextResponse.json({ error }, { status, headers: H });
const ok = (data: unknown) => NextResponse.json({ data, error: null }, { headers: H });
const str = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, 80) : "");

export async function POST(request: NextRequest) {
  const admin = supabaseAdmin();
  const multipart = (request.headers.get("content-type") ?? "").includes("multipart/form-data");
  let body: Record<string, unknown> = {};
  let form: FormData | null = null;
  try {
    if (multipart) { form = await request.formData(); body = { id_token: form.get("id_token"), sid: form.get("sid") }; }
    else body = (await request.json()) as Record<string, unknown>;
  } catch { return fail("อ่านข้อมูลไม่ได้", 400); }
  if (!form && body.op === "peek") {
    const sid0 = str(body.sid);
    if (!/^[0-9a-f-]{36}$/i.test(sid0)) return fail("ลิงก์ไม่ถูกต้อง", 400);
    try { const r = await orlMiniPeek(admin, sid0); return r.ok ? ok({ view: r.view }) : fail(r.error, r.status); }
    catch { return fail("เปิดรายการไม่สำเร็จ ลองใหม่อีกครั้ง", 500); }
  }
  let auth;
  try { auth = await orlMiniAuth(admin, body.id_token); }
  catch (e) { return fail(e instanceof Error ? e.message : "ยืนยันบัญชี LINE ไม่สำเร็จ", 401); }
  if (!auth.ok) return ok({ gate: auth.gate });
  const c = auth.ctx;
  const sid = str(body.sid);
  if (!/^[0-9a-f-]{36}$/i.test(sid)) return fail("ลิงก์ไม่ถูกต้อง", 400);
  try {
    if (form) {
      const file = form.get("file");
      if (!(file instanceof Blob) || !file.size) return fail("ไม่พบรูป", 400);
      const r = await orlMiniPhoto(c, sid, { bytes: new Uint8Array(await file.arrayBuffer()), type: file.type || "image/jpeg" });
      return r.ok ? ok(r) : fail(r.error, r.status);
    }
    switch (str(body.op)) {
      case "load": { const r = await orlMiniLoad(c, sid); return r.ok ? ok({ gate: "ok", view: r.view }) : fail(r.error, r.status); }
      case "save": { const r = await orlMiniSave(c, sid, body); return r.ok ? ok(r) : fail(r.error, r.status); }
      case "edit": { const r = await orlMiniEdit(c, sid, body); return r.ok ? ok(r) : fail(r.error, r.status); }
      case "search": { const r = await orlMiniSearch(c, sid, str(body.q)); return r.ok ? ok(r) : fail(r.error, r.status); }
      case "undo": { const r = await orlMiniUndo(c, sid); return r.ok ? ok(r) : fail(r.error, r.status); }
      case "renew": { const r = await orlMiniRenew(c, sid); return r.ok ? ok(r) : fail(r.error, r.status); }
      default: return fail("คำสั่งไม่ถูกต้อง", 400);
    }
  } catch (e) {
    console.error("[line-mini]", e instanceof Error ? e.message : e);
    return fail("ทำรายการไม่สำเร็จ ลองใหม่อีกครั้ง", 500);
  }
}
