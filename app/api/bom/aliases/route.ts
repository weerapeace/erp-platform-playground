/**
 * คำเรียกของช่าง (alias) สำหรับวัตถุดิบ — /api/bom/aliases · เจ้าของเลือกข้อ 2 (2026-12-07)
 *   เช่น "กุ้น" = BD-PP-20 · "ซิป 30" = ZP-N5-30-BK → ตอนร่างสูตรด้วย AI ตัวเลือกจากคำเรียกที่อนุมัติแล้วขึ้นบนสุด
 *   เก็บในตารางเดิม free_text_names (kind = "bom_alias") · note = JSON { sku_id, sku, sku_name, status }
 *     → ไม่สร้างตารางใหม่ · /api/free-text-names ห้ามแตะ kind นี้ (กันตั้งสถานะ "อนุมัติแล้ว" เอง)
 *   GET    ?status=pending|approved|deleted|all          → รายการ
 *   POST   { name, sku_id }                               → เสนอคำเรียก (products.view → รออนุมัติ · products.edit → อนุมัติทันที)
 *   PATCH  { id, action: "approve"|"edit"|"restore", name?, sku_id? }  → products.edit
 *   DELETE ?id=                                           → ลบแบบเก็บไว้ (is_active=false) · products.edit หรือเจ้าของคำที่ยังรออนุมัติ
 *   ทุกการแก้ลง audit (changes: auditDiff) · ย้อนได้ด้วย restore
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { auditDiff, writeAudit } from "@/lib/audit";
import { BOM_ALIAS_KIND, normAlias, parseAliasNote, type BomAliasNote } from "@/lib/bom-ai-draft";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export type BomAliasRow = {
  id: string; name: string; sku_id: string; sku: string; sku_name: string;
  status: "pending" | "approved"; is_active: boolean;
  created_by_name: string | null; created_at: string; use_count: number;
};
const COLS = "id, name, note, is_active, created_by, created_by_name, created_at, use_count";
type Raw = { id: string; name: string; note: string | null; is_active: boolean; created_by: string | null; created_by_name: string | null; created_at: string; use_count: number | null };

const toRow = (r: Raw): BomAliasRow | null => {
  const n = parseAliasNote(r.note);
  return n ? { id: r.id, name: r.name, sku_id: n.sku_id, sku: n.sku, sku_name: n.sku_name, status: n.status, is_active: r.is_active, created_by_name: r.created_by_name, created_at: r.created_at, use_count: Number(r.use_count ?? 0) } : null;
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function skuById(admin: ReturnType<typeof supabaseAdmin>, id: string) {
  if (!UUID.test(id)) return null;
  const { data } = await admin.from("skus_v2").select("id, code, name_th").eq("id", id).not("is_active", "is", false).maybeSingle();
  const r = data as { id: string; code: string; name_th: string | null } | null;
  return r ? { id: r.id, code: r.code, name: r.name_th ?? "" } : null;
}
/** ชื่อซ้ำกับคำเรียกที่ยังใช้อยู่ (ไม่สนช่องว่าง/ตัวพิมพ์) */
async function dupOf(admin: ReturnType<typeof supabaseAdmin>, name: string, exceptId?: string): Promise<BomAliasRow | null> {
  const { data } = await admin.from("free_text_names").select(COLS).eq("kind", BOM_ALIAS_KIND).eq("is_active", true).limit(2000);
  const n = normAlias(name);
  const hit = ((data ?? []) as Raw[]).find((r) => r.id !== exceptId && normAlias(r.name) === n);
  return hit ? toRow(hit) : null;
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.view"); if (denied) return denied;
  const status = (new URL(request.url).searchParams.get("status") ?? "all").trim();
  const admin = supabaseAdmin();
  let q = admin.from("free_text_names").select(COLS).eq("kind", BOM_ALIAS_KIND).order("created_at", { ascending: false }).limit(1000);
  q = status === "deleted" ? q.eq("is_active", false) : q.eq("is_active", true);
  const { data, error } = await q;
  if (error) return NextResponse.json({ data: [], error: error.message }, { status: 500 });
  let rows = ((data ?? []) as Raw[]).map(toRow).filter((r): r is BomAliasRow => !!r);
  if (status === "pending" || status === "approved") rows = rows.filter((r) => r.status === status);
  const pending = status === "pending" ? rows.length : rows.filter((r) => r.status === "pending" && r.is_active).length;
  return NextResponse.json({ data: rows, pending, error: null });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.view"); if (denied) return denied;
  let body: { name?: string; sku_id?: string };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const name = (body.name ?? "").trim().slice(0, 80);
  if (normAlias(name).length < 2) return NextResponse.json({ error: "คำเรียกสั้นเกินไป" }, { status: 400 });
  const admin = supabaseAdmin();
  const sku = await skuById(admin, String(body.sku_id ?? ""));
  if (!sku) return NextResponse.json({ error: "ไม่พบวัตถุดิบนี้ในคลัง" }, { status: 400 });

  const dup = await dupOf(admin, name);
  if (dup) {
    if (dup.sku_id === sku.id) return NextResponse.json({ data: dup, existed: true, error: null });
    return NextResponse.json({ error: `คำว่า "${dup.name}" จับคู่กับ ${dup.sku} อยู่แล้ว — ให้หัวหน้าแก้ในหน้าคำเรียกช่าง` }, { status: 409 });
  }
  const canApprove = await apiCan(request, "products.edit");
  const note: BomAliasNote = { sku_id: sku.id, sku: sku.code, sku_name: sku.name, status: canApprove ? "approved" : "pending" };
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const { data, error } = await admin.from("free_text_names").insert({
    kind: BOM_ALIAS_KIND, name, note: JSON.stringify(note), created_by: user?.id ?? null, created_by_name: user?.email ?? null,
  }).select(COLS).single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  await writeAudit(admin, {
    action: "create", entityType: "bom_alias", entityId: (data as Raw).id, actorId: user?.id ?? null, actorName: user?.email ?? null,
    metadata: { name, sku: sku.code, status: note.status },
  }).catch(() => { /* audit ห้ามบล็อกงานหลัก */ });
  return NextResponse.json({ data: toRow(data as Raw), existed: false, error: null });
}

export async function PATCH(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.edit"); if (denied) return denied;
  let body: { id?: string; action?: string; name?: string; sku_id?: string };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const id = (body.id ?? "").trim();
  const action = (body.action ?? "").trim();
  if (!UUID.test(id) || !["approve", "edit", "restore"].includes(action)) return NextResponse.json({ error: "คำสั่งไม่ถูกต้อง" }, { status: 400 });
  const admin = supabaseAdmin();
  const { data: curRaw } = await admin.from("free_text_names").select(COLS).eq("id", id).eq("kind", BOM_ALIAS_KIND).maybeSingle();
  const cur = curRaw ? toRow(curRaw as Raw) : null;
  if (!cur) return NextResponse.json({ error: "ไม่พบคำเรียกนี้" }, { status: 404 });

  let name = cur.name;
  let note: BomAliasNote = { sku_id: cur.sku_id, sku: cur.sku, sku_name: cur.sku_name, status: cur.status };
  let isActive = cur.is_active;
  if (action === "approve") note = { ...note, status: "approved" };
  if (action === "restore") isActive = true;
  if (action === "edit") {
    if (body.name !== undefined) {
      name = body.name.trim().slice(0, 80);
      if (normAlias(name).length < 2) return NextResponse.json({ error: "คำเรียกสั้นเกินไป" }, { status: 400 });
    }
    if (body.sku_id !== undefined && body.sku_id !== cur.sku_id) {
      const sku = await skuById(admin, body.sku_id);
      if (!sku) return NextResponse.json({ error: "ไม่พบวัตถุดิบนี้ในคลัง" }, { status: 400 });
      note = { ...note, sku_id: sku.id, sku: sku.code, sku_name: sku.name };
    }
  }
  if (isActive) {
    const dup = await dupOf(admin, name, id);
    if (dup) return NextResponse.json({ error: `คำว่า "${dup.name}" ใช้อยู่แล้ว (${dup.sku})` }, { status: 409 });
  }
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const { error } = await admin.from("free_text_names").update({ name, note: JSON.stringify(note), is_active: isActive, updated_at: new Date().toISOString() }).eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  await writeAudit(admin, {
    action: action === "approve" ? "approve" : action === "restore" ? "restore" : "update", entityType: "bom_alias", entityId: id,
    actorId: user?.id ?? null, actorName: user?.email ?? null,
    metadata: { changes: auditDiff({ name: cur.name, sku: cur.sku, status: cur.status, is_active: cur.is_active }, { name, sku: note.sku, status: note.status, is_active: isActive }) },
  }).catch(() => { /* ignore */ });
  return NextResponse.json({ ok: true, error: null });
}

export async function DELETE(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.view"); if (denied) return denied;
  const id = (new URL(request.url).searchParams.get("id") ?? "").trim();
  if (!UUID.test(id)) return NextResponse.json({ error: "ไม่ระบุรายการ" }, { status: 400 });
  const admin = supabaseAdmin();
  const { data: curRaw } = await admin.from("free_text_names").select(COLS).eq("id", id).eq("kind", BOM_ALIAS_KIND).maybeSingle();
  const raw = curRaw as Raw | null;
  const cur = raw ? toRow(raw) : null;
  if (!cur || !raw) return NextResponse.json({ error: "ไม่พบคำเรียกนี้" }, { status: 404 });
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const own = !!user?.id && raw.created_by === user.id && cur.status === "pending";
  if (!own && !(await apiCan(request, "products.edit"))) return NextResponse.json({ error: "ลบคำเรียกได้เฉพาะหัวหน้า (หรือคนเสนอ ตอนยังรออนุมัติ)" }, { status: 403 });
  const { error } = await admin.from("free_text_names").update({ is_active: false, updated_at: new Date().toISOString() }).eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  await writeAudit(admin, {
    action: "delete", entityType: "bom_alias", entityId: id, actorId: user?.id ?? null, actorName: user?.email ?? null,
    metadata: { changes: auditDiff({ is_active: true }, { is_active: false }), name: cur.name, sku: cur.sku },
  }).catch(() => { /* ignore */ });
  return NextResponse.json({ ok: true, error: null });
}
