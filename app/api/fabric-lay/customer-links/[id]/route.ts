/**
 * ✂️ ลิงก์ลูกค้า 1 ลิงก์ — พนักงาน (สิทธิ์ fabric_lay.edit · audit)
 * PATCH  { label?, label_en?, note?, expires?, pattern_ids?, ai_quota?, is_active? }  → { data: link }   (is_active=false = ปิดลิงก์ ลูกค้าหลุดทันที)
 * POST   { action: "new_code", code?, expires? }  → { data: { link, code } }  ออกรหัสใหม่ (ลิงก์เดิม ผ้า/แผนอยู่ครบ)
 * DELETE                                           → ปิดลิงก์ (เข้าถังขยะ · กู้คืนได้ด้วย PATCH is_active=true)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { LayUserError, actorOf, issueCode, staffView, updateLink } from "@/lib/fabric-lay-customer-server";
import { EDIT_PERM, UUID, bad } from "../../_shared";

export const dynamic = "force-dynamic";
export const revalidate = 0;
type Ctx = { params: Promise<{ id: string }> };

const fail = (e: unknown) => bad(e instanceof LayUserError ? e.message : "บันทึกไม่สำเร็จ กรุณาลองใหม่", e instanceof LayUserError ? 400 : 500);

export async function PATCH(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const denied = await guardApi(request, EDIT_PERM); if (denied) return denied;
  const { id } = await ctx.params; if (!UUID.test(id)) return bad("ไม่พบลิงก์", 404);
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad("ข้อมูลที่ส่งมาไม่ถูกต้อง"); }
  try { return NextResponse.json({ data: staffView(await updateLink(supabaseAdmin(), id, body, await actorOf(request))), error: null }); }
  catch (e) { return fail(e); }
}

export async function POST(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const denied = await guardApi(request, EDIT_PERM); if (denied) return denied;
  const { id } = await ctx.params; if (!UUID.test(id)) return bad("ไม่พบลิงก์", 404);
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad("ข้อมูลที่ส่งมาไม่ถูกต้อง"); }
  if (body.action !== "new_code") return bad("คำสั่งไม่ถูกต้อง");
  try { const { link, code } = await issueCode(supabaseAdmin(), id, body, await actorOf(request)); return NextResponse.json({ data: { link: staffView(link), code }, error: null }); }
  catch (e) { return fail(e); }
}

export async function DELETE(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const denied = await guardApi(request, EDIT_PERM); if (denied) return denied;
  const { id } = await ctx.params; if (!UUID.test(id)) return bad("ไม่พบลิงก์", 404);
  try { return NextResponse.json({ data: staffView(await updateLink(supabaseAdmin(), id, { is_active: false }, await actorOf(request))), error: null }); }
  catch (e) { return fail(e); }
}
