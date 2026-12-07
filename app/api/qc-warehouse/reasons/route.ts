/**
 * โกดัง QC — จัดการสาเหตุของเสีย
 * GET → { data: [{id,name,code}] } รหัส D01… ใช้ร่วมหน้าแพ็ค (ของเสียหน้าแพ็ค · lib/packing-defect)
 * POST { name } · PATCH { id, name } · DELETE ?id=...
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { friendlyDbError } from "../../master-v2/[entity]/route";

export const dynamic = "force-dynamic";
export const revalidate = 0;

// รายการสาเหตุกลาง (active) — ให้ ParentIssuesPanel/ที่อื่นดึงไปทำ dropdown ได้เอง
export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "qc.view"); if (denied) return denied;
  const { data, error } = await supabaseAdmin().from("qc_defect_reasons")
    .select("id, name, code").eq("is_active", true).order("sort_order", { ascending: true });
  if (error) return NextResponse.json({ data: [], error: friendlyDbError(error.message) }, { status: 500 });
  return NextResponse.json({ data: data ?? [], error: null });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "qc.defect"); if (denied) return denied;
  const body = await request.json().catch(() => ({}));
  const name = String(body.name ?? "").trim();
  if (!name) return NextResponse.json({ error: "ใส่ชื่อสาเหตุก่อน" }, { status: 400 });
  const admin = supabaseAdmin();
  const { data: mx } = await admin.from("qc_defect_reasons").select("sort_order").order("sort_order", { ascending: false }).limit(1).maybeSingle();
  // รหัส D01… (ใช้ร่วมหน้าแพ็ค · การ์ดยิง *PK-Dxx) — ให้เลขว่างถัดไปอัตโนมัติ (D99 = อื่น ๆ สงวนไว้)
  const { data: used } = await admin.from("qc_defect_reasons").select("code").not("code", "is", null);
  const taken = new Set(((used ?? []) as { code: string }[]).map((r) => r.code));
  let code: string | null = null;
  for (let i = 1; i < 99 && !code; i++) { const c = `D${String(i).padStart(2, "0")}`; if (!taken.has(c)) code = c; }
  const { error } = await admin.from("qc_defect_reasons").insert({ name, code, sort_order: Number(mx?.sort_order ?? 0) + 10 });
  if (error) return NextResponse.json({ error: friendlyDbError(error.message) }, { status: 400 });
  return NextResponse.json({ error: null });
}

export async function PATCH(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "qc.defect"); if (denied) return denied;
  const body = await request.json().catch(() => ({}));
  const id = String(body.id ?? "");
  if (!id) return NextResponse.json({ error: "missing id" }, { status: 400 });
  const { error } = await supabaseAdmin().from("qc_defect_reasons").update({ name: String(body.name ?? "").trim() }).eq("id", id);
  if (error) return NextResponse.json({ error: friendlyDbError(error.message) }, { status: 400 });
  return NextResponse.json({ error: null });
}

export async function DELETE(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "qc.defect"); if (denied) return denied;
  const id = new URL(request.url).searchParams.get("id") ?? "";
  const { error } = await supabaseAdmin().from("qc_defect_reasons").update({ is_active: false }).eq("id", id);
  if (error) return NextResponse.json({ error: friendlyDbError(error.message) }, { status: 400 });
  return NextResponse.json({ error: null });
}
