/**
 * จุดจ่ายงาน (เครื่องกลาง ไม่ต้องล็อกอินทีละคน) — /api/station · โทเคนเครื่องใน header x-station-key
 *   GET            → ชื่อเครื่อง + รายชื่อช่าง (ชื่อ/ชื่อเล่น/รูป/แผนก) + แผนก + รายชื่องานเหมา (ไม่มีราคา)
 *   GET ?mo=<เลข>  → ใบสั่งผลิต: รูป/ชื่อ/สั่งกี่ชิ้น + งานในสูตรผลิตพร้อม ต้องทำ/จ่ายแล้ว (นับแถวรอยืนยันด้วย)
 *   POST { client_id, mo_no, assignee_id, items: [{ job_id?, job_name?, qty }] } → บันทึกงานละ 1 แถว status 'awaiting_confirm' (รอหัวหน้ายืนยัน)
 *        (รุ่นเก่า { job_id, job_name, qty } ยังรับได้) · ราคา = ราคาใน BOM ของสินค้านั้นเท่านั้น (รอบ 4) · ไม่อยู่ใน BOM = needs_rate (คิวรอใส่ราคา)
 *        client_id ซ้ำ = ไม่บันทึกซ้ำ
 * ความปลอดภัย: โทเคนผูกเครื่องโดยแอดมิน (lib/dispatch-station-server) · จำกัดความถี่ต่อ IP · ไม่ส่งราคา/เงิน/เงินเดือนออกไป
 */
import { NextRequest, NextResponse } from "next/server";
import { loadAvatarWorld, resolvePersonChibi } from "@/lib/avatar-parts-server";
import type { PersonChibi } from "@/lib/avatar-parts";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { clientIp, hitRateLimit } from "@/lib/rate-limit";
import { writeAudit } from "@/lib/audit";
import { SKU_COVER_SELECT, coverUrl, resolveSkuCover } from "@/lib/sku-cover";
import { pwJobKey } from "@/lib/piecework-dispatch";
import { stationByToken, touchStation } from "@/lib/dispatch-station-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
const NO_STORE = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };
type Row = Record<string, unknown>;
const num = (v: unknown, d = 0) => { const n = Number(v); return isFinite(n) ? n : d; };
const isUuid = (s: unknown): s is string => typeof s === "string" && /^[0-9a-f-]{36}$/i.test(s);

export type StationPerson = { id: string; name: string; nickname: string | null; code: string | null; department_id: string | null; photo: string | null; chibi?: PersonChibi };
export type StationJob = { id: string; name: string; name_en: string | null; icon: string | null; code: string | null };
export type StationJobSet = { id: string; code: string; name: string; name_en: string | null; job_ids: string[] };
export type StationMo = { mo_no: string; product_sku: string | null; product_name: string | null; image_url: string | null; qty: number; closed: boolean;
  jobs: { job_id: string | null; job_name: string; need: number; paid: number }[] };

async function auth(request: NextRequest) {
  const ip = clientIp(request);
  if (!(await hitRateLimit("station:ip", ip || "none", 120, 60))) return { err: NextResponse.json({ error: "เรียกถี่เกินไป รอสักครู่" }, { status: 429, headers: NO_STORE }) };
  const admin = supabaseAdmin();
  const { station, state } = await stationByToken(admin, request.headers.get("x-station-key") ?? "");
  if (state === "revoked") return { err: NextResponse.json({ error: "เครื่องนี้ถูกยกเลิกแล้ว — ขอลิงก์ใหม่จากแอดมิน", code: "revoked" }, { status: 403, headers: NO_STORE }) };
  if (!station) return { err: NextResponse.json({ error: "ลิงก์จุดจ่ายงานไม่ถูกต้อง", code: "unknown" }, { status: 401, headers: NO_STORE }) };
  await touchStation(admin, station, request.headers.get("user-agent")).catch(() => {});
  return { admin, station };
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const a = await auth(request); if ("err" in a) return a.err!;
  const { admin, station } = a;
  const mo = (request.nextUrl.searchParams.get("mo") ?? "").trim().toUpperCase();
  if (mo) {
    const { data: m } = await admin.from("manufacturing_orders").select("mo_no, qty, status, product_sku, product_name, bom_code").eq("mo_no", mo).maybeSingle();
    if (!m) return NextResponse.json({ data: null, error: "ไม่พบใบสั่งผลิตนี้" }, { status: 404, headers: NO_STORE });
    const sku = (m.product_sku as string) ?? null;
    const [{ data: tmpl }, { data: ex }, { data: s }] = await Promise.all([
      m.bom_code ? admin.from("bom_piecework_lines").select("job_id, job_name, qty_per").eq("bom_code", m.bom_code).eq("is_active", true).order("sequence") : Promise.resolve({ data: [] as Row[] }),
      admin.from("mo_piecework").select("job_id, job_name, total_qty, done_qty, status, qty_per").eq("mo_no", mo).eq("is_active", true),
      sku ? admin.from("skus_v2").select(`code, ${SKU_COVER_SELECT}`).eq("code", sku).limit(1).maybeSingle() : Promise.resolve({ data: null }),
    ]);
    const qty = num(m.qty);
    const jobs = new Map<string, { job_id: string | null; job_name: string; need: number; paid: number }>();
    for (const t of (tmpl ?? []) as Row[]) jobs.set(pwJobKey((t.job_id as string) ?? null, String(t.job_name ?? "")), { job_id: (t.job_id as string) ?? null, job_name: String(t.job_name ?? ""), need: num(t.qty_per, 1) * qty, paid: 0 });
    for (const e of (ex ?? []) as Row[]) {
      const k = pwJobKey((e.job_id as string) ?? null, String(e.job_name ?? ""));
      const j = jobs.get(k) ?? { job_id: (e.job_id as string) ?? null, job_name: String(e.job_name ?? ""), need: num(e.qty_per, 1) * qty, paid: 0 };
      j.paid += e.status === "done" && e.done_qty != null ? num(e.done_qty) : num(e.total_qty);
      jobs.set(k, j);
    }
    const out: StationMo = { mo_no: mo, product_sku: sku, product_name: (m.product_name as string) ?? null, image_url: coverUrl(resolveSkuCover(s as Row | null).key), qty,
      closed: ["done", "cancelled", "closed"].includes(String(m.status)), jobs: [...jobs.values()] };
    return NextResponse.json({ data: out, error: null }, { headers: NO_STORE });
  }
  const [{ data: emps }, { data: deps }, { data: js }, { data: ss }, world] = await Promise.all([
    admin.from("employees").select("id, employee_code, nickname, first_name_th, last_name_th, first_name, last_name, department_id, profile_photo_key, gender, avatar_config").is("resign_date", null).limit(2000),
    admin.from("departments").select("id, name, status, manager_employee_id").limit(500),
    admin.from("piecework_jobs").select("id, name, name_en, icon, code").eq("is_active", true).order("sort_order").order("name"),
    admin.from("piecework_job_sets").select("id, code, name, name_en, job_ids").eq("is_active", true).order("sort_order").order("code"),
    loadAvatarWorld(admin),
  ]);
  const heads = new Set(((deps ?? []) as Row[]).map((d) => d.manager_employee_id as string | null).filter(Boolean) as string[]);
  const people: StationPerson[] = ((emps ?? []) as Row[]).map((e) => {
    const th = [e.first_name_th, e.last_name_th].filter(Boolean).join(" ").trim() || [e.first_name, e.last_name].filter(Boolean).join(" ").trim();
    const nick = (e.nickname as string) || null; const pk = (e.profile_photo_key as string) || "";
    return { id: String(e.id), name: th || String(e.employee_code ?? "—"), nickname: nick, code: (e.employee_code as string) ?? null, department_id: (e.department_id as string) ?? null,
      photo: pk ? `/api/r2-image?key=${encodeURIComponent(pk)}` : null,
      chibi: resolvePersonChibi(world, { id: String(e.id), avatar_config: e.avatar_config, department_id: (e.department_id as string) ?? null, gender: e.gender, head: heads.has(String(e.id)) }) };
  }).sort((x, y) => (x.nickname || x.name).localeCompare(y.nickname || y.name, "th"));
  const departments = ((deps ?? []) as Row[]).filter((d) => !d.status || d.status === "active").map((d) => ({ id: String(d.id), name: String(d.name ?? "—") }));
  const jobs: StationJob[] = ((js ?? []) as Row[]).map((j) => ({ id: String(j.id), name: String(j.name ?? ""), name_en: (j.name_en as string) ?? null, icon: (j.icon as string) ?? null, code: (j.code as string) ?? null }));
  const sets: StationJobSet[] = ((ss ?? []) as Row[]).map((x) => ({ id: String(x.id), code: String(x.code), name: String(x.name ?? ""), name_en: (x.name_en as string) ?? null, job_ids: ((x.job_ids as string[]) ?? []).map(String) }));
  return NextResponse.json({ data: { station: { name: station.name }, people, departments, jobs, sets }, error: null }, { headers: NO_STORE });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const a = await auth(request); if ("err" in a) return a.err!;
  const { admin, station } = a;
  type Item = { job_id?: string | null; job_name?: string; qty?: number };
  const b = await request.json().catch(() => ({})) as { client_id?: string; mo_no?: string; assignee_id?: string; items?: Item[] } & Item;
  const moNo = String(b.mo_no ?? "").trim().toUpperCase();
  const rawItems: Item[] = (Array.isArray(b.items) && b.items.length ? b.items : [{ job_id: b.job_id, job_name: b.job_name, qty: b.qty }]).slice(0, 12);
  if (!isUuid(b.client_id)) return NextResponse.json({ error: "ข้อมูลไม่ครบ" }, { status: 400, headers: NO_STORE });
  if (!moNo) return NextResponse.json({ error: "สแกนใบงานก่อน" }, { status: 400, headers: NO_STORE });
  if (!isUuid(b.assignee_id)) return NextResponse.json({ error: "สแกนบัตรพนักงานก่อน" }, { status: 400, headers: NO_STORE });
  for (const it of rawItems) { const q = num(it.qty); if (!(q > 0) || q > 100000) return NextResponse.json({ error: "ใส่จำนวนชิ้นก่อน" }, { status: 400, headers: NO_STORE }); }
  const { count: dup } = await admin.from("mo_piecework").select("id", { count: "exact", head: true }).eq("batch_id", b.client_id);
  if ((dup ?? 0) > 0) return NextResponse.json({ data: { duplicate: true }, error: null }, { headers: NO_STORE });

  const jobIds = [...new Set(rawItems.map((i) => i.job_id).filter(isUuid))];
  const [{ data: m }, { data: emp }, { data: js }] = await Promise.all([
    admin.from("manufacturing_orders").select("mo_no, status, bom_code").eq("mo_no", moNo).maybeSingle(),
    admin.from("employees").select("id, nickname, first_name_th, last_name_th, first_name, last_name, employee_code").eq("id", b.assignee_id).is("resign_date", null).maybeSingle(),
    jobIds.length ? admin.from("piecework_jobs").select("id, name").in("id", jobIds) : Promise.resolve({ data: [] as Row[] }),
  ]);
  if (!m) return NextResponse.json({ error: "ไม่พบใบสั่งผลิตนี้" }, { status: 404, headers: NO_STORE });
  if (["done", "cancelled", "closed"].includes(String(m.status))) return NextResponse.json({ error: "ใบนี้ปิดแล้ว — จ่ายงานไม่ได้" }, { status: 400, headers: NO_STORE });
  if (!emp) return NextResponse.json({ error: "ไม่พบชื่อพนักงาน" }, { status: 400, headers: NO_STORE });
  const th = [emp.first_name_th, emp.last_name_th].filter(Boolean).join(" ").trim() || [emp.first_name, emp.last_name].filter(Boolean).join(" ").trim();
  const assigneeName = [th || emp.employee_code, emp.nickname && `(${emp.nickname})`].filter(Boolean).join(" ");
  const jobName = new Map(((js ?? []) as Row[]).map((j) => [String(j.id), String(j.name ?? "")]));
  const { data: bomLines } = m.bom_code ? await admin.from("bom_piecework_lines").select("job_id, job_name, rate, qty_per").eq("bom_code", m.bom_code).eq("is_active", true) : { data: [] as Row[] };
  const date = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);

  // งาน: จากรายชื่อ / พิมพ์ใหม่ (ยังไม่เพิ่มเข้ารายชื่องานกลาง — หัวหน้ายืนยันแล้วค่อยตั้งงาน) · ราคาจาก BOM เท่านั้น
  const rows: Row[] = [];
  for (const it of rawItems) {
    const jobId = isUuid(it.job_id) && jobName.has(it.job_id) ? it.job_id : null;
    const name = (jobId ? jobName.get(jobId)! : String(it.job_name ?? "").trim()).slice(0, 80);
    if (!name) return NextResponse.json({ error: "เลือกงานก่อน" }, { status: 400, headers: NO_STORE });
    const hit = ((bomLines ?? []) as Row[]).find((l) => (jobId && l.job_id === jobId) || String(l.job_name ?? "").trim().toLowerCase() === name.toLowerCase());
    const rate = hit && num(hit.rate) > 0 ? num(hit.rate) : null;
    rows.push({ mo_no: moNo, job_id: jobId, job_name: name, rate: rate ?? 0, needs_rate: rate == null, qty_per: hit ? num(hit.qty_per, 1) || 1 : 1,
      total_qty: Math.round(num(it.qty) * 100) / 100, is_detail: false, status: "awaiting_confirm", assignee_id: emp.id, assignee_name: assigneeName,
      dispatched_at: date, batch_id: b.client_id, source: "station", station_id: station.id });
  }
  const { data: ins, error } = await admin.from("mo_piecework").insert(rows).select("id, job_name");
  if (error || !ins?.length) return NextResponse.json({ error: "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 400, headers: NO_STORE });
  await writeAudit(admin, { action: "mo.piecework_station", entityType: "mo_piecework", entityId: String(ins[0].id), actorId: null, actorName: `จุดจ่ายงาน: ${station.name}`,
    metadata: { mo_no: moNo, assignee: assigneeName, station_id: station.id, ids: ins.map((r) => r.id), items: rows.map((r) => ({ job: r.job_name, qty: r.total_qty, needs_rate: r.needs_rate })) } });
  return NextResponse.json({ data: { ids: ins.map((r) => r.id), assignee_name: assigneeName, job_names: ins.map((r) => r.job_name) }, error: null }, { headers: NO_STORE });
}
