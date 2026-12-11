/**
 * จุดจ่ายงาน (เครื่องกลาง ไม่ต้องล็อกอินทีละคน) — /api/station · โทเคนเครื่องใน header x-station-key
 *   GET            → ชื่อเครื่อง + รายชื่อช่าง (ชื่อ/ชื่อเล่น/รูป/แผนก) + แผนก + รายชื่องานเหมา (ไม่มีราคา)
 *   GET ?mo=<เลข>  → ใบสั่งผลิต: รูป/ชื่อ/สั่งกี่ชิ้น + งานในสูตรผลิตพร้อม ต้องทำ/จ่ายแล้ว (นับแถวรอยืนยันด้วย)
 *   POST { client_id, mo_no, job_id?, job_name?, assignee_id, qty } → บันทึก 1 แถว status 'awaiting_confirm' (รอหัวหน้ายืนยันที่หน้าจ่ายงานเหมา)
 *        ราคา = ราคาใน BOM → ราคามาตรฐานของงาน → ไม่มี = needs_rate (เข้าคิวรอใส่ราคา) · client_id ซ้ำ = ไม่บันทึกซ้ำ
 * ความปลอดภัย: โทเคนผูกเครื่องโดยแอดมิน (lib/dispatch-station-server) · จำกัดความถี่ต่อ IP · ไม่ส่งราคา/เงิน/เงินเดือนออกไป
 */
import { NextRequest, NextResponse } from "next/server";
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

export type StationPerson = { id: string; name: string; nickname: string | null; code: string | null; department_id: string | null; photo: string | null };
export type StationJob = { id: string; name: string; name_en: string | null; icon: string | null };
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
  const [{ data: emps }, { data: deps }, { data: js }] = await Promise.all([
    admin.from("employees").select("id, employee_code, nickname, first_name_th, last_name_th, first_name, last_name, department_id, profile_photo_key").is("resign_date", null).limit(2000),
    admin.from("departments").select("id, name, status").limit(500),
    admin.from("piecework_jobs").select("id, name, name_en, icon").eq("is_active", true).order("sort_order").order("name"),
  ]);
  const people: StationPerson[] = ((emps ?? []) as Row[]).map((e) => {
    const th = [e.first_name_th, e.last_name_th].filter(Boolean).join(" ").trim() || [e.first_name, e.last_name].filter(Boolean).join(" ").trim();
    const nick = (e.nickname as string) || null; const pk = (e.profile_photo_key as string) || "";
    return { id: String(e.id), name: th || String(e.employee_code ?? "—"), nickname: nick, code: (e.employee_code as string) ?? null, department_id: (e.department_id as string) ?? null,
      photo: pk ? `/api/r2-image?key=${encodeURIComponent(pk)}` : null };
  }).sort((x, y) => (x.nickname || x.name).localeCompare(y.nickname || y.name, "th"));
  const departments = ((deps ?? []) as Row[]).filter((d) => !d.status || d.status === "active").map((d) => ({ id: String(d.id), name: String(d.name ?? "—") }));
  const jobs: StationJob[] = ((js ?? []) as Row[]).map((j) => ({ id: String(j.id), name: String(j.name ?? ""), name_en: (j.name_en as string) ?? null, icon: (j.icon as string) ?? null }));
  return NextResponse.json({ data: { station: { name: station.name }, people, departments, jobs }, error: null }, { headers: NO_STORE });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const a = await auth(request); if ("err" in a) return a.err!;
  const { admin, station } = a;
  const b = await request.json().catch(() => ({})) as { client_id?: string; mo_no?: string; job_id?: string | null; job_name?: string; assignee_id?: string; qty?: number };
  const moNo = String(b.mo_no ?? "").trim().toUpperCase();
  const qty = Math.round(num(b.qty) * 100) / 100;
  if (!isUuid(b.client_id)) return NextResponse.json({ error: "ข้อมูลไม่ครบ" }, { status: 400, headers: NO_STORE });
  if (!moNo || !(qty > 0) || qty > 100000) return NextResponse.json({ error: "ใส่จำนวนชิ้นก่อน" }, { status: 400, headers: NO_STORE });
  if (!isUuid(b.assignee_id)) return NextResponse.json({ error: "เลือกชื่อตัวเองก่อน" }, { status: 400, headers: NO_STORE });
  const { count: dup } = await admin.from("mo_piecework").select("id", { count: "exact", head: true }).eq("batch_id", b.client_id);
  if ((dup ?? 0) > 0) return NextResponse.json({ data: { duplicate: true }, error: null }, { headers: NO_STORE });

  const [{ data: m }, { data: emp }] = await Promise.all([
    admin.from("manufacturing_orders").select("mo_no, status, bom_code").eq("mo_no", moNo).maybeSingle(),
    admin.from("employees").select("id, nickname, first_name_th, last_name_th, first_name, last_name, employee_code").eq("id", b.assignee_id).is("resign_date", null).maybeSingle(),
  ]);
  if (!m) return NextResponse.json({ error: "ไม่พบใบสั่งผลิตนี้" }, { status: 404, headers: NO_STORE });
  if (["done", "cancelled", "closed"].includes(String(m.status))) return NextResponse.json({ error: "ใบนี้ปิดแล้ว — จ่ายงานไม่ได้" }, { status: 400, headers: NO_STORE });
  if (!emp) return NextResponse.json({ error: "ไม่พบชื่อพนักงาน" }, { status: 400, headers: NO_STORE });
  const th = [emp.first_name_th, emp.last_name_th].filter(Boolean).join(" ").trim() || [emp.first_name, emp.last_name].filter(Boolean).join(" ").trim();
  const assigneeName = [th || emp.employee_code, emp.nickname && `(${emp.nickname})`].filter(Boolean).join(" ");

  // งาน: เลือกจากรายชื่อ / พิมพ์ใหม่ (ยังไม่เพิ่มเข้ารายชื่องานกลาง — หัวหน้ายืนยันแล้วค่อยตั้งงาน)
  let jobId: string | null = null, jobName = String(b.job_name ?? "").trim().slice(0, 80), stdRate: number | null = null;
  if (isUuid(b.job_id)) {
    const { data: j } = await admin.from("piecework_jobs").select("id, name, default_rate").eq("id", b.job_id).maybeSingle();
    if (j) { jobId = String(j.id); jobName = String(j.name); stdRate = num(j.default_rate) > 0 ? num(j.default_rate) : null; }
  }
  if (!jobName) return NextResponse.json({ error: "เลือกงานก่อน" }, { status: 400, headers: NO_STORE });
  let rate: number | null = null, qtyPer = 1;
  if (m.bom_code) {
    const { data: lines } = await admin.from("bom_piecework_lines").select("job_id, job_name, rate, qty_per").eq("bom_code", m.bom_code).eq("is_active", true);
    const hit = ((lines ?? []) as Row[]).find((l) => (jobId && l.job_id === jobId) || String(l.job_name ?? "").trim().toLowerCase() === jobName.toLowerCase());
    if (hit) { qtyPer = num(hit.qty_per, 1) || 1; if (num(hit.rate) > 0) rate = num(hit.rate); }
  }
  if (rate == null) rate = stdRate;
  const { data: ins, error } = await admin.from("mo_piecework").insert({
    mo_no: moNo, job_id: jobId, job_name: jobName, rate: rate ?? 0, needs_rate: rate == null, qty_per: qtyPer, total_qty: qty, is_detail: false,
    status: "awaiting_confirm", assignee_id: emp.id, assignee_name: assigneeName, dispatched_at: new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10),
    batch_id: b.client_id, source: "station", station_id: station.id,
  }).select("id").single();
  if (error) return NextResponse.json({ error: "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 400, headers: NO_STORE });
  await writeAudit(admin, { action: "mo.piecework_station", entityType: "mo_piecework", entityId: String(ins.id), actorId: null, actorName: `จุดจ่ายงาน: ${station.name}`,
    metadata: { mo_no: moNo, job_name: jobName, qty, assignee: assigneeName, needs_rate: rate == null, station_id: station.id } });
  return NextResponse.json({ data: { id: ins.id, assignee_name: assigneeName, job_name: jobName }, error: null }, { headers: NO_STORE });
}
