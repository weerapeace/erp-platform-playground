/**
 * ฝั่งเซิร์ฟเวอร์ของจุดจ่ายงาน (/api/station) — บันทึกงานที่พนักงานรับเอง + เบิกชุดงานพร้อมเบิก (QR ชุดงาน)
 *   insertStationWork: งานละ 1 แถว status 'awaiting_confirm' (รอหัวหน้ายืนยัน) · ราคาจาก BOM เท่านั้น ไม่มี = needs_rate
 *   claimBundle: จองชุดแบบมีเงื่อนไข (กันสองคนเบิกชุดเดียวกันพร้อมกัน) แล้วบันทึกงานด้วย insertStationWork
 *     ชุดที่เคยเบิกแล้วแต่หัวหน้าปัดตกทุกแถว = กลับมาเบิกได้ (ดูจากแถวที่ยังใช้อยู่ของ claim_batch_id)
 *   resolveCard: เลขบัตร RFID → พนักงาน (เลขบัตรไม่ออกจากเซิร์ฟเวอร์)
 * ใช้ service role เท่านั้น — เรียกหลังตรวจโทเคนเครื่องแล้ว
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAudit } from "@/lib/audit";
import { pwBundleJobsLabel, pwBundleState, pwNormalizeCardUid, type PwBundleJob } from "@/lib/piecework-bundle";

type Admin = ReturnType<typeof supabaseAdmin>;
type Row = Record<string, unknown>;
const num = (v: unknown, d = 0) => { const n = Number(v); return isFinite(n) ? n : d; };
const isUuid = (s: unknown): s is string => typeof s === "string" && /^[0-9a-f-]{36}$/i.test(s);

export type StationRef = { id: string; name: string };
export type StationItem = { job_id?: string | null; job_name?: string; qty?: number };
export type StationResult = { ok: true; ids: string[]; assignee_name: string; job_names: string[]; duplicate?: boolean } | { ok: false; status: number; error: string };

/** ชื่อพนักงานแบบที่หน้าจ่ายงานใช้: "ชื่อ สกุล (ชื่อเล่น)" */
export function stationPersonName(e: Row): string {
  const th = [e.first_name_th, e.last_name_th].filter(Boolean).join(" ").trim() || [e.first_name, e.last_name].filter(Boolean).join(" ").trim();
  return [th || e.employee_code, e.nickname && `(${e.nickname})`].filter(Boolean).join(" ");
}

/** บันทึกงานที่รับ (งานละ 1 แถว · รอหัวหน้ายืนยัน) — batch ซ้ำ = ไม่บันทึกซ้ำ */
export async function insertStationWork(admin: Admin, station: StationRef, b: {
  batch_id: string; mo_no: string; assignee_id: string; items: StationItem[];
  /** หัวหน้าเบิกแทน (ข้อเสนอ 6) — จดไว้ในหมายเหตุ + ประวัติ */
  leader?: { id: string; name: string } | null; bundle_code?: string | null;
}): Promise<StationResult> {
  const moNo = String(b.mo_no ?? "").trim().toUpperCase();
  const items = (b.items ?? []).slice(0, 12);
  if (!isUuid(b.batch_id)) return { ok: false, status: 400, error: "ข้อมูลไม่ครบ" };
  if (!moNo) return { ok: false, status: 400, error: "สแกนใบงานก่อน" };
  if (!isUuid(b.assignee_id)) return { ok: false, status: 400, error: "สแกนบัตรพนักงานก่อน" };
  if (!items.length) return { ok: false, status: 400, error: "เลือกงานก่อน" };
  for (const it of items) { const q = num(it.qty); if (!(q > 0) || q > 100000) return { ok: false, status: 400, error: "ใส่จำนวนชิ้นก่อน" }; }
  const { count: dup } = await admin.from("mo_piecework").select("id", { count: "exact", head: true }).eq("batch_id", b.batch_id);
  if ((dup ?? 0) > 0) return { ok: true, ids: [], assignee_name: "", job_names: [], duplicate: true };

  const jobIds = [...new Set(items.map((i) => i.job_id).filter(isUuid))];
  const [{ data: m }, { data: emp }, { data: js }] = await Promise.all([
    admin.from("manufacturing_orders").select("mo_no, status, bom_code").eq("mo_no", moNo).maybeSingle(),
    admin.from("employees").select("id, nickname, first_name_th, last_name_th, first_name, last_name, employee_code").eq("id", b.assignee_id).is("resign_date", null).maybeSingle(),
    jobIds.length ? admin.from("piecework_jobs").select("id, name").in("id", jobIds) : Promise.resolve({ data: [] as Row[] }),
  ]);
  if (!m) return { ok: false, status: 404, error: "ไม่พบใบสั่งผลิตนี้" };
  if (["done", "cancelled", "closed"].includes(String(m.status))) return { ok: false, status: 400, error: "ใบนี้ปิดแล้ว — จ่ายงานไม่ได้" };
  if (!emp) return { ok: false, status: 400, error: "ไม่พบชื่อพนักงาน" };
  const assigneeName = stationPersonName(emp as Row);
  const jobName = new Map(((js ?? []) as Row[]).map((j) => [String(j.id), String(j.name ?? "")]));
  const { data: bomLines } = m.bom_code ? await admin.from("bom_piecework_lines").select("job_id, job_name, rate, qty_per").eq("bom_code", m.bom_code).eq("is_active", true) : { data: [] as Row[] };
  const date = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
  const note = [b.bundle_code ? `ชุด ${b.bundle_code}` : "", b.leader ? `หัวหน้าเบิกแทน: ${b.leader.name}` : ""].filter(Boolean).join(" · ") || null;

  // งาน: จากรายชื่อ / พิมพ์ใหม่ (ยังไม่เพิ่มเข้ารายชื่องานกลาง — หัวหน้ายืนยันแล้วค่อยตั้งงาน) · ราคาจาก BOM เท่านั้น
  const rows: Row[] = [];
  for (const it of items) {
    const jobId = isUuid(it.job_id) && jobName.has(it.job_id) ? it.job_id : null;
    const name = (jobId ? jobName.get(jobId)! : String(it.job_name ?? "").trim()).slice(0, 80);
    if (!name) return { ok: false, status: 400, error: "เลือกงานก่อน" };
    const hit = ((bomLines ?? []) as Row[]).find((l) => (jobId && l.job_id === jobId) || String(l.job_name ?? "").trim().toLowerCase() === name.toLowerCase());
    const rate = hit && num(hit.rate) > 0 ? num(hit.rate) : null;
    rows.push({ mo_no: moNo, job_id: jobId, job_name: name, rate: rate ?? 0, needs_rate: rate == null, qty_per: hit ? num(hit.qty_per, 1) || 1 : 1,
      total_qty: Math.round(num(it.qty) * 100) / 100, is_detail: false, status: "awaiting_confirm", assignee_id: emp.id, assignee_name: assigneeName,
      dispatched_at: date, batch_id: b.batch_id, source: "station", station_id: station.id, note });
  }
  const { data: ins, error } = await admin.from("mo_piecework").insert(rows).select("id, job_name");
  if (error || !ins?.length) return { ok: false, status: 400, error: "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง" };
  await writeAudit(admin, { action: "mo.piecework_station", entityType: "mo_piecework", entityId: String(ins[0].id), actorId: null, actorName: `จุดจ่ายงาน: ${station.name}`,
    metadata: { mo_no: moNo, assignee: assigneeName, station_id: station.id, ids: ins.map((r) => r.id), bundle: b.bundle_code ?? null, leader: b.leader?.name ?? null,
      items: rows.map((r) => ({ job: r.job_name, qty: r.total_qty, needs_rate: r.needs_rate })) } });
  return { ok: true, ids: ins.map((r) => String(r.id)), assignee_name: assigneeName, job_names: ins.map((r) => String(r.job_name)) };
}

export type BundleView = {
  code: string; mo_no: string; jobs: PwBundleJob[]; jobs_label: string; qty: number; seq: number; total: number;
  state: ReturnType<typeof pwBundleState>; claimed_name: string | null; claimed_at: string | null;
  product_name: string | null; image_url: string | null;
};

/** อ่านชุดด้วยรหัส + สถานะปัจจุบัน (ไม่เจอ/อยู่ในถังขยะ = null) */
export async function loadBundle(admin: Admin, code: string): Promise<(BundleView & { id: string; claim_batch_id: string | null }) | null> {
  const { data: bRow } = await admin.from("piecework_bundles").select("id, code, mo_no, jobs, qty, seq, total, claim_batch_id, claimed_name, claimed_at, deleted_at")
    .eq("code", code.trim().toUpperCase()).limit(1).maybeSingle();
  if (!bRow || bRow.deleted_at) return null;
  const batch = (bRow.claim_batch_id as string | null) ?? null;
  const { data: rows } = batch ? await admin.from("mo_piecework").select("status, is_active").eq("batch_id", batch) : { data: [] as Row[] };
  const state = pwBundleState((rows ?? []) as { status?: string; is_active?: boolean }[]);
  const jobs = (Array.isArray(bRow.jobs) ? bRow.jobs : []) as PwBundleJob[];
  return { id: String(bRow.id), code: String(bRow.code), mo_no: String(bRow.mo_no), jobs, jobs_label: pwBundleJobsLabel(jobs), qty: num(bRow.qty), seq: num(bRow.seq, 1), total: num(bRow.total, 1),
    state, claimed_name: state === "open" ? null : ((bRow.claimed_name as string) ?? null), claimed_at: state === "open" ? null : ((bRow.claimed_at as string) ?? null),
    product_name: null, image_url: null, claim_batch_id: batch };
}

/** เบิกชุด — จองแบบมีเงื่อนไขก่อน (กันเบิกซ้ำพร้อมกัน) แล้วบันทึกงาน · บันทึกไม่ผ่าน = คืนการจอง */
export async function claimBundle(admin: Admin, station: StationRef, b: {
  code: string; client_id: string; assignee_id: string; leader?: { id: string; name: string } | null;
}): Promise<StationResult & { bundle?: BundleView }> {
  if (!isUuid(b.client_id)) return { ok: false, status: 400, error: "ข้อมูลไม่ครบ" };
  // กดซ้ำ (เน็ตช้า) = เบิกไปแล้วด้วยเลขเดียวกัน → ตอบเหมือนสำเร็จ
  const { data: same } = await admin.from("piecework_bundles").select("code").eq("claim_batch_id", b.client_id).limit(1).maybeSingle();
  if (same) return { ok: true, ids: [], assignee_name: "", job_names: [], duplicate: true };
  const bundle = await loadBundle(admin, b.code);
  if (!bundle) return { ok: false, status: 404, error: "ไม่พบชุดงานนี้ (อาจถูกยกเลิกแล้ว)" };
  if (bundle.state !== "open") return { ok: false, status: 409, error: `ชุดนี้ ${bundle.claimed_name ?? "มีคน"} เบิกไปแล้ว`, bundle };
  const { data: emp } = await admin.from("employees").select("id, nickname, first_name_th, last_name_th, first_name, last_name, employee_code").eq("id", b.assignee_id).is("resign_date", null).maybeSingle();
  if (!emp) return { ok: false, status: 400, error: "ไม่พบชื่อพนักงาน" };
  const name = stationPersonName(emp as Row);
  const now = new Date().toISOString();
  let q = admin.from("piecework_bundles").update({ claim_batch_id: b.client_id, claimed_by: emp.id, claimed_name: name, claimed_at: now, claimed_station_id: station.id,
    claimed_leader_id: b.leader?.id ?? null, claimed_leader_name: b.leader?.name ?? null, updated_at: now }).eq("id", bundle.id).is("deleted_at", null);
  q = bundle.claim_batch_id ? q.eq("claim_batch_id", bundle.claim_batch_id) : q.is("claim_batch_id", null);
  const { data: locked } = await q.select("id");
  if (!locked?.length) return { ok: false, status: 409, error: "ชุดนี้เพิ่งถูกเบิกไป ลองสแกนใหม่" };
  const res = await insertStationWork(admin, station, { batch_id: b.client_id, mo_no: bundle.mo_no, assignee_id: emp.id as string, bundle_code: bundle.code, leader: b.leader ?? null,
    items: bundle.jobs.map((j) => ({ job_id: j.job_id, job_name: j.job_name, qty: bundle.qty })) });
  if (!res.ok) {
    await admin.from("piecework_bundles").update({ claim_batch_id: bundle.claim_batch_id, updated_at: new Date().toISOString() }).eq("id", bundle.id).eq("claim_batch_id", b.client_id);
    return res;
  }
  return { ...res, bundle: { ...bundle, state: "awaiting", claimed_name: name, claimed_at: now } };
}

/** เลขบัตร RFID → พนักงาน (บัตรที่ใช้งานอยู่เท่านั้น) · จดเวลาใช้ล่าสุด */
export async function resolveCard(admin: Admin, raw: string): Promise<string | null> {
  const uid = pwNormalizeCardUid(raw);
  if (!uid) return null;
  const { data } = await admin.from("employee_cards").select("id, employee_id").eq("card_uid", uid).is("revoked_at", null).limit(1).maybeSingle();
  if (!data) return null;
  await admin.from("employee_cards").update({ last_used_at: new Date().toISOString() }).eq("id", data.id);
  return String(data.employee_id);
}
