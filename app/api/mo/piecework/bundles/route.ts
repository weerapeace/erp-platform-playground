/**
 * ชุดงานพร้อมเบิก (QR ชุดงาน) — หน้าจ่ายงานเหมา แท็บ "ชุดพร้อมเบิก" · เจ้าของเลือก 2026-12-13 (แบบ A + ข้อเสนอ 1,2,3,4,6)
 *   GET  ?mo_no=…&trash=1        → รายการชุด + สถานะ (รอเบิก/รอยืนยัน/กำลังทำ/รับคืนแล้ว) + รูป/ชื่อสินค้า (ไว้พิมพ์ป้าย)
 *   POST { action: "create", mo_no, jobs: [{job_id, job_name}], total_qty, per_bundle, note? } → แบ่งชุดอัตโนมัติ (200 ชุดละ 50 = 4 ชุด)
 *   POST { action: "update", id, qty?, jobs?, note? }  → แก้ได้เฉพาะชุดที่ยังรอเบิก
 *   POST { action: "delete", ids } → ย้ายลงถังขยะ (เฉพาะชุดที่ยังรอเบิก) · { action: "restore", ids } → กู้คืน
 * เบิกจริงทำที่จุดจ่ายงาน (/api/station action claim) → แถว mo_piecework รอหัวหน้ายืนยัน · หัวหน้าปัดตก = ชุดกลับมารอเบิกเอง
 * สิทธิ์: ดู products.view · สร้าง/แก้/ลบ products.edit (เท่ากับหน้าจ่ายงานเหมา) · ทุกครั้งลงประวัติ (audit + changes)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { auditDiff, writeAudit } from "@/lib/audit";
import { SKU_COVER_SELECT, coverUrl, resolveSkuCover } from "@/lib/sku-cover";
import { pwBundleJobsLabel, pwBundleState, pwNextBundleCodes, pwSplitBundles, PW_BUNDLE_MAX_COUNT, type PwBundle, type PwBundleJob } from "@/lib/piecework-bundle";

export const dynamic = "force-dynamic";
export const revalidate = 0;
type Admin = ReturnType<typeof supabaseAdmin>;
type Row = Record<string, unknown>;
const num = (v: unknown, d = 0) => { const n = Number(v); return isFinite(n) ? n : d; };
const r2 = (n: number) => Math.round(n * 100) / 100;
const isUuid = (s: unknown): s is string => typeof s === "string" && /^[0-9a-f-]{36}$/i.test(s);
const COLS = "id, code, group_id, mo_no, jobs, qty, seq, total, note, claim_batch_id, claimed_name, claimed_at, claimed_leader_name, deleted_at, created_at";

/** สถานะของหลายชุดพร้อมกัน (ดูจากแถว mo_piecework ของการเบิกล่าสุด) */
async function statesOf(admin: Admin, rows: Row[]): Promise<Map<string, PwBundle["state"]>> {
  const batches = [...new Set(rows.map((r) => r.claim_batch_id as string | null).filter(Boolean) as string[])];
  const byBatch = new Map<string, { status: string; is_active: boolean }[]>();
  for (let i = 0; i < batches.length; i += 200) {
    const { data } = await admin.from("mo_piecework").select("batch_id, status, is_active").in("batch_id", batches.slice(i, i + 200));
    for (const r of (data ?? []) as Row[]) { const k = String(r.batch_id); if (!byBatch.has(k)) byBatch.set(k, []); byBatch.get(k)!.push({ status: String(r.status), is_active: r.is_active !== false }); }
  }
  return new Map(rows.map((r) => [String(r.id), r.claim_batch_id ? pwBundleState(byBatch.get(String(r.claim_batch_id)) ?? []) : "open"]));
}

async function withInfo(admin: Admin, rows: Row[]): Promise<PwBundle[]> {
  const states = await statesOf(admin, rows);
  const moNos = [...new Set(rows.map((r) => String(r.mo_no)))];
  const { data: mos } = moNos.length ? await admin.from("manufacturing_orders").select("mo_no, product_sku, product_name").in("mo_no", moNos.slice(0, 400)) : { data: [] as Row[] };
  const moMap = new Map(((mos ?? []) as Row[]).map((m) => [String(m.mo_no), m]));
  const skus = [...new Set(((mos ?? []) as Row[]).map((m) => m.product_sku as string).filter(Boolean))];
  const { data: sk } = skus.length ? await admin.from("skus_v2").select(`code, ${SKU_COVER_SELECT}`).in("code", skus.slice(0, 400)) : { data: [] as Row[] };
  const img = new Map(((sk ?? []) as Row[]).map((x) => [String(x.code), coverUrl(resolveSkuCover(x).key)]));
  return rows.map((r) => {
    const m = moMap.get(String(r.mo_no));
    const state = states.get(String(r.id)) ?? "open";
    return { id: String(r.id), code: String(r.code), group_id: String(r.group_id), mo_no: String(r.mo_no), jobs: (Array.isArray(r.jobs) ? r.jobs : []) as PwBundleJob[],
      qty: num(r.qty), seq: num(r.seq, 1), total: num(r.total, 1), note: (r.note as string) ?? null, state,
      claimed_name: state === "open" ? null : ((r.claimed_name as string) ?? null), claimed_at: state === "open" ? null : ((r.claimed_at as string) ?? null),
      claimed_leader_name: state === "open" ? null : ((r.claimed_leader_name as string) ?? null),
      deleted_at: (r.deleted_at as string) ?? null, created_at: String(r.created_at),
      product_name: (m?.product_name as string) ?? null, product_sku: (m?.product_sku as string) ?? null, image_url: m?.product_sku ? img.get(String(m.product_sku)) ?? null : null };
  });
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.view"); if (denied) return denied;
  const sp = request.nextUrl.searchParams;
  const admin = supabaseAdmin();
  let q = admin.from("piecework_bundles").select(COLS);
  q = sp.get("trash") === "1" ? q.not("deleted_at", "is", null) : q.is("deleted_at", null);
  const mo = (sp.get("mo_no") ?? "").trim().toUpperCase();
  if (mo) q = q.eq("mo_no", mo);
  const { data, error } = await q.order("created_at", { ascending: false }).order("seq").limit(600);
  if (error) return NextResponse.json({ data: [], error: "โหลดชุดงานไม่สำเร็จ" }, { status: 500 });
  return NextResponse.json({ data: await withInfo(admin, (data ?? []) as Row[]), error: null });
}

type Body = { action?: string; mo_no?: string; jobs?: PwBundleJob[]; total_qty?: number; per_bundle?: number; note?: string; id?: string; qty?: number; ids?: string[] };

/** งานของชุด: 1–12 งาน · job_id ต้องมีจริงในรายชื่องานเหมา (ไม่มี = ใช้ชื่อพิมพ์เอง) */
async function cleanJobs(admin: Admin, raw: unknown): Promise<PwBundleJob[] | string> {
  const list = (Array.isArray(raw) ? raw : []).slice(0, 12) as PwBundleJob[];
  if (!list.length) return "เลือกงานก่อน";
  const ids = [...new Set(list.map((j) => j.job_id).filter(isUuid))];
  const { data } = ids.length ? await admin.from("piecework_jobs").select("id, name").in("id", ids) : { data: [] as Row[] };
  const nameOf = new Map(((data ?? []) as Row[]).map((j) => [String(j.id), String(j.name ?? "")]));
  const out: PwBundleJob[] = [];
  for (const j of list) {
    const id = isUuid(j.job_id) && nameOf.has(j.job_id) ? j.job_id : null;
    const name = (id ? nameOf.get(id)! : String(j.job_name ?? "").trim()).slice(0, 80);
    if (!name) return "เลือกงานก่อน";
    if (!out.some((o) => (id && o.job_id === id) || o.job_name.toLowerCase() === name.toLowerCase())) out.push({ job_id: id, job_name: name });
  }
  return out;
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.edit"); if (denied) return denied;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  let b: Body; try { b = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const admin = supabaseAdmin();
  const actor = { actorId: user?.id ?? null, actorName: user?.email ?? null };
  const now = new Date().toISOString();

  if (b.action === "create") {
    const moNo = String(b.mo_no ?? "").trim().toUpperCase();
    if (!moNo) return NextResponse.json({ error: "เลือกใบสั่งผลิตก่อน" }, { status: 400 });
    const { data: m } = await admin.from("manufacturing_orders").select("mo_no, status").eq("mo_no", moNo).maybeSingle();
    if (!m) return NextResponse.json({ error: "ไม่พบใบสั่งผลิตนี้" }, { status: 404 });
    if (["done", "cancelled", "closed"].includes(String(m.status))) return NextResponse.json({ error: "ใบนี้ปิดแล้ว — ทำชุดงานไม่ได้" }, { status: 400 });
    const jobs = await cleanJobs(admin, b.jobs);
    if (typeof jobs === "string") return NextResponse.json({ error: jobs }, { status: 400 });
    const parts = pwSplitBundles(num(b.total_qty), num(b.per_bundle));
    if (!parts.length) return NextResponse.json({ error: num(b.total_qty) > 0 ? `แบ่งได้สูงสุด ${PW_BUNDLE_MAX_COUNT} ชุดต่อครั้ง — เพิ่มจำนวนต่อชุด` : "ใส่จำนวนชิ้นก่อน" }, { status: 400 });
    const groupId = crypto.randomUUID();
    const note = String(b.note ?? "").trim().slice(0, 200) || null;
    let inserted: Row[] | null = null;
    for (let attempt = 0; attempt < 4 && !inserted; attempt++) {
      const { data: last } = await admin.from("piecework_bundles").select("code").order("created_at", { ascending: false }).limit(50);
      const codes = pwNextBundleCodes(((last ?? []) as Row[]).map((r) => String(r.code)), parts.length);
      const rows = parts.map((qty, i) => ({ code: codes[i], group_id: groupId, mo_no: moNo, jobs, qty, seq: i + 1, total: parts.length, note, created_by: actor.actorId, created_by_name: actor.actorName }));
      const { data, error } = await admin.from("piecework_bundles").insert(rows).select(COLS);
      if (!error) { inserted = (data ?? []) as Row[]; break; }
      if (error.code !== "23505") return NextResponse.json({ error: "สร้างชุดงานไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 400 });
    }
    if (!inserted) return NextResponse.json({ error: "มีคนสร้างชุดพร้อมกัน ลองกดใหม่อีกครั้ง" }, { status: 409 });
    await writeAudit(admin, { action: "mo.piecework_bundle_create", entityType: "piecework_bundles", entityId: groupId, ...actor,
      metadata: { mo_no: moNo, jobs: pwBundleJobsLabel(jobs), parts, codes: inserted.map((r) => r.code) } });
    return NextResponse.json({ data: await withInfo(admin, inserted), error: null });
  }

  if (b.action === "update") {
    if (!isUuid(b.id)) return NextResponse.json({ error: "ข้อมูลไม่ครบ" }, { status: 400 });
    const { data: cur } = await admin.from("piecework_bundles").select(COLS).eq("id", b.id).maybeSingle();
    if (!cur || cur.deleted_at) return NextResponse.json({ error: "ไม่พบชุดงานนี้" }, { status: 404 });
    const state = (await statesOf(admin, [cur as Row])).get(b.id);
    if (state !== "open") return NextResponse.json({ error: "ชุดนี้มีคนเบิกแล้ว — แก้ไม่ได้ (ให้หัวหน้าปัดตกก่อน)" }, { status: 409 });
    const patch: Row = {};
    if (b.qty != null) { const q = r2(num(b.qty)); if (!(q > 0) || q > 100000) return NextResponse.json({ error: "จำนวนชิ้นไม่ถูกต้อง" }, { status: 400 }); patch.qty = q; }
    if (b.jobs != null) { const jobs = await cleanJobs(admin, b.jobs); if (typeof jobs === "string") return NextResponse.json({ error: jobs }, { status: 400 }); patch.jobs = jobs; }
    if (b.note !== undefined) patch.note = String(b.note ?? "").trim().slice(0, 200) || null;
    if (!Object.keys(patch).length) return NextResponse.json({ data: null, error: null });
    const { error } = await admin.from("piecework_bundles").update({ ...patch, updated_at: now }).eq("id", b.id);
    if (error) return NextResponse.json({ error: "บันทึกไม่สำเร็จ" }, { status: 400 });
    await writeAudit(admin, { action: "mo.piecework_bundle_update", entityType: "piecework_bundles", entityId: b.id, ...actor,
      metadata: { code: cur.code, changes: auditDiff(cur as Row, patch) } });
    const { data: fresh } = await admin.from("piecework_bundles").select(COLS).eq("id", b.id);
    return NextResponse.json({ data: (await withInfo(admin, (fresh ?? []) as Row[]))[0] ?? null, before: { qty: cur.qty, jobs: cur.jobs, note: cur.note }, error: null });
  }

  if (b.action === "delete" || b.action === "restore") {
    const ids = (b.ids ?? []).filter(isUuid).slice(0, 300);
    if (!ids.length) return NextResponse.json({ error: "ยังไม่ได้เลือกชุด" }, { status: 400 });
    const { data: cur } = await admin.from("piecework_bundles").select(COLS).in("id", ids);
    const rows = (cur ?? []) as Row[];
    const states = await statesOf(admin, rows);
    const ok: string[] = []; const skip: string[] = [];
    for (const r of rows) {
      if (b.action === "delete" && (r.deleted_at || states.get(String(r.id)) !== "open")) { skip.push(String(r.code)); continue; }
      if (b.action === "restore" && !r.deleted_at) continue;
      ok.push(String(r.id));
    }
    if (ok.length) {
      const patch = b.action === "delete" ? { deleted_at: now, deleted_by: actor.actorId, updated_at: now } : { deleted_at: null, deleted_by: null, updated_at: now };
      const { error } = await admin.from("piecework_bundles").update(patch).in("id", ok);
      if (error) return NextResponse.json({ error: "บันทึกไม่สำเร็จ" }, { status: 400 });
      await writeAudit(admin, { action: `mo.piecework_bundle_${b.action}`, entityType: "piecework_bundles", entityId: ok.length === 1 ? ok[0] : null, ...actor,
        metadata: { count: ok.length, codes: rows.filter((r) => ok.includes(String(r.id))).map((r) => r.code), changes: [{ field: "deleted_at", old: b.action === "delete" ? null : "ถังขยะ", new: b.action === "delete" ? "ถังขยะ" : null, label: "ถังขยะ" }] } });
    }
    return NextResponse.json({ data: { ok, skip }, error: !ok.length && skip.length ? `ชุด ${skip.slice(0, 3).join(", ")} มีคนเบิกแล้ว — ลบไม่ได้` : null }, { status: !ok.length && skip.length ? 409 : 200 });
  }
  return NextResponse.json({ error: "ไม่รู้จักคำสั่งนี้" }, { status: 400 });
}
