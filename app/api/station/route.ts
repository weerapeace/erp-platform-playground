/**
 * จุดจ่ายงาน (เครื่องกลาง ไม่ต้องล็อกอินทีละคน) — /api/station · โทเคนเครื่องใน header x-station-key
 *   GET            → ชื่อเครื่อง + รายชื่อช่าง (ชื่อ/ชื่อเล่น/รูป/แผนก) + แผนก + รายชื่องานเหมา (ไม่มีราคา)
 *   GET ?mo=<เลข>  → ใบสั่งผลิต: รูป/ชื่อ/สั่งกี่ชิ้น + งานในสูตรผลิตพร้อม ต้องทำ/จ่ายแล้ว (นับแถวรอยืนยันด้วย)
 *   POST { client_id, mo_no, assignee_id, items: [{ job_id?, job_name?, qty }] } → บันทึกงานละ 1 แถว status 'awaiting_confirm' (รอหัวหน้ายืนยัน)
 *        (รุ่นเก่า { job_id, job_name, qty } ยังรับได้) · ราคา = ราคาใน BOM ของสินค้านั้นเท่านั้น (รอบ 4) · ไม่อยู่ใน BOM = needs_rate (คิวรอใส่ราคา)
 *        client_id ซ้ำ = ไม่บันทึกซ้ำ
 *   GET ?bundles=1 → เฉพาะรายการชุดที่รอเบิก (เปิดหน้าเลือกชุดจากรายการ — ไม่ต้องโหลดรายชื่อคนใหม่)
 *   GET ?scan=<รหัส> → ชุดงานพร้อมเบิก (PWB-) พร้อมสถานะ · หรือเลขบัตร RFID → { kind: person, id } (เลขบัตรไม่ออกจากเซิร์ฟเวอร์)
 *   POST { action: "claim", client_id, bundle_code, assignee_id, leader_id? } → เบิกชุด (แบบ A: สแกนชุด → แตะบัตร → ส่งเลย) · ชุดถูกเบิกแล้ว = 409 บอกว่าใคร
 *        leader_id = หัวหน้าเบิกแทนลูกทีม (ข้อเสนอ 6) — ต้องเป็นหัวหน้าแผนก/หัวหน้างานของคนนั้นจริง
 * ความปลอดภัย: โทเคนผูกเครื่องโดยแอดมิน (lib/dispatch-station-server) · จำกัดความถี่ต่อ IP · ไม่ส่งราคา/เงิน/เงินเดือนออกไป
 */
import { NextRequest, NextResponse } from "next/server";
import { loadAvatarWorld, resolvePersonChibi } from "@/lib/avatar-parts-server";
import type { PersonChibi } from "@/lib/avatar-parts";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { clientIp, hitRateLimit } from "@/lib/rate-limit";
import { SKU_COVER_SELECT, coverUrl, resolveSkuCover } from "@/lib/sku-cover";
import { pwJobKey } from "@/lib/piecework-dispatch";
import { stationByToken, touchStation } from "@/lib/dispatch-station-server";
import { claimBundle, insertStationWork, loadBundle, resolveCard, stationPersonName, type BundleView } from "@/lib/piecework-station-server";
import { PW_BUNDLE_CODE_RE, pwBundleJobsLabel, type PwBundleJob } from "@/lib/piecework-bundle";

export const dynamic = "force-dynamic";
export const revalidate = 0;
const NO_STORE = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };
type Row = Record<string, unknown>;
const num = (v: unknown, d = 0) => { const n = Number(v); return isFinite(n) ? n : d; };
const isUuid = (s: unknown): s is string => typeof s === "string" && /^[0-9a-f-]{36}$/i.test(s);

/** team = ลูกทีมที่หัวหน้าคนนี้เบิกแทนได้ (หัวหน้าแผนก = ทั้งแผนก · หัวหน้างาน = คนที่ชี้มาหา) — ว่าง = ไม่ใช่หัวหน้า */
export type StationPerson = { id: string; name: string; nickname: string | null; code: string | null; department_id: string | null; photo: string | null; chibi?: PersonChibi; team?: string[] };
export type StationBundle = BundleView;
/** ชุดที่รอเบิก (ไว้เลือกจากรายการเมื่อ QR ขาด/เลอะ) */
export type StationOpenBundle = { code: string; mo_no: string; jobs_label: string; qty: number; seq: number; total: number; product_name: string | null };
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
  if (request.nextUrl.searchParams.get("bundles") === "1") return NextResponse.json({ data: await openBundles(admin), error: null }, { headers: NO_STORE });
  const scan = (request.nextUrl.searchParams.get("scan") ?? "").trim();
  if (scan) {
    if (PW_BUNDLE_CODE_RE.test(scan)) {
      const bd = await loadBundle(admin, scan);
      if (!bd) return NextResponse.json({ data: null, error: "ไม่พบชุดงานนี้ (อาจถูกยกเลิกแล้ว)" }, { status: 404, headers: NO_STORE });
      const { data: m } = await admin.from("manufacturing_orders").select("product_sku, product_name").eq("mo_no", bd.mo_no).maybeSingle();
      const { data: sk } = m?.product_sku ? await admin.from("skus_v2").select(`code, ${SKU_COVER_SELECT}`).eq("code", m.product_sku).limit(1).maybeSingle() : { data: null };
      const out: StationBundle = { code: bd.code, mo_no: bd.mo_no, jobs: bd.jobs, jobs_label: bd.jobs_label, qty: bd.qty, seq: bd.seq, total: bd.total, state: bd.state,
        claimed_name: bd.claimed_name, claimed_at: bd.claimed_at, product_name: (m?.product_name as string) ?? null, image_url: coverUrl(resolveSkuCover(sk as Row | null).key) };
      return NextResponse.json({ data: { kind: "bundle", bundle: out }, error: null }, { headers: NO_STORE });
    }
    const pid = await resolveCard(admin, scan);
    if (pid) return NextResponse.json({ data: { kind: "person", id: pid }, error: null }, { headers: NO_STORE });
    return NextResponse.json({ data: null, error: "ไม่รู้จักรหัสนี้" }, { status: 404, headers: NO_STORE });
  }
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
    admin.from("employees").select("id, employee_code, nickname, first_name_th, last_name_th, first_name, last_name, department_id, supervisor_id, profile_photo_key, gender, avatar_config").is("resign_date", null).limit(2000),
    admin.from("departments").select("id, name, status, manager_employee_id").limit(500),
    admin.from("piecework_jobs").select("id, name, name_en, icon, code").eq("is_active", true).order("sort_order").order("name"),
    admin.from("piecework_job_sets").select("id, code, name, name_en, job_ids").eq("is_active", true).order("sort_order").order("code"),
    loadAvatarWorld(admin),
  ]);
  const team = stationTeams((emps ?? []) as Row[], (deps ?? []) as Row[]);
  const heads = new Set(((deps ?? []) as Row[]).map((d) => d.manager_employee_id as string | null).filter(Boolean) as string[]);
  const people: StationPerson[] = ((emps ?? []) as Row[]).map((e) => {
    const th = [e.first_name_th, e.last_name_th].filter(Boolean).join(" ").trim() || [e.first_name, e.last_name].filter(Boolean).join(" ").trim();
    const nick = (e.nickname as string) || null; const pk = (e.profile_photo_key as string) || "";
    return { id: String(e.id), name: th || String(e.employee_code ?? "—"), nickname: nick, code: (e.employee_code as string) ?? null, department_id: (e.department_id as string) ?? null,
      photo: pk ? `/api/r2-image?key=${encodeURIComponent(pk)}` : null,
      chibi: resolvePersonChibi(world, { id: String(e.id), avatar_config: e.avatar_config, department_id: (e.department_id as string) ?? null, gender: e.gender, head: heads.has(String(e.id)) }), ...(team.get(String(e.id))?.length ? { team: team.get(String(e.id)) } : {}) };
  }).sort((x, y) => (x.nickname || x.name).localeCompare(y.nickname || y.name, "th"));
  const departments = ((deps ?? []) as Row[]).filter((d) => !d.status || d.status === "active").map((d) => ({ id: String(d.id), name: String(d.name ?? "—") }));
  const jobs: StationJob[] = ((js ?? []) as Row[]).map((j) => ({ id: String(j.id), name: String(j.name ?? ""), name_en: (j.name_en as string) ?? null, icon: (j.icon as string) ?? null, code: (j.code as string) ?? null }));
  const sets: StationJobSet[] = ((ss ?? []) as Row[]).map((x) => ({ id: String(x.id), code: String(x.code), name: String(x.name ?? ""), name_en: (x.name_en as string) ?? null, job_ids: ((x.job_ids as string[]) ?? []).map(String) }));
  const bundles = await openBundles(admin);
  return NextResponse.json({ data: { station: { name: station.name }, people, departments, jobs, sets, bundles }, error: null }, { headers: NO_STORE });
}

/** ชุดที่รอเบิก (เลือกจากรายการได้เมื่อ QR ขาด) — ตัดชุดที่มีคนเบิกอยู่ออก */
async function openBundles(admin: ReturnType<typeof supabaseAdmin>): Promise<StationOpenBundle[]> {
  const { data: bs } = await admin.from("piecework_bundles").select("code, mo_no, jobs, qty, seq, total, claim_batch_id").is("deleted_at", null).order("created_at", { ascending: false }).limit(400);
  const claimed = ((bs ?? []) as Row[]).map((x) => x.claim_batch_id as string | null).filter(Boolean) as string[];
  const busy = new Set<string>();
  for (let i = 0; i < claimed.length; i += 200) {
    const { data: live } = await admin.from("mo_piecework").select("batch_id").in("batch_id", claimed.slice(i, i + 200)).eq("is_active", true).neq("status", "rejected");
    for (const r of (live ?? []) as Row[]) busy.add(String(r.batch_id));
  }
  const openB = ((bs ?? []) as Row[]).filter((x) => !x.claim_batch_id || !busy.has(String(x.claim_batch_id)));
  const moNos = [...new Set(openB.map((x) => String(x.mo_no)))];
  const { data: mos } = moNos.length ? await admin.from("manufacturing_orders").select("mo_no, product_name").in("mo_no", moNos.slice(0, 300)) : { data: [] as Row[] };
  const pName = new Map(((mos ?? []) as Row[]).map((x) => [String(x.mo_no), (x.product_name as string) ?? null]));
  return openB.map((x) => ({ code: String(x.code), mo_no: String(x.mo_no), jobs_label: pwBundleJobsLabel((Array.isArray(x.jobs) ? x.jobs : []) as PwBundleJob[]),
    qty: num(x.qty), seq: num(x.seq, 1), total: num(x.total, 1), product_name: pName.get(String(x.mo_no)) ?? null }));
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const a = await auth(request); if ("err" in a) return a.err!;
  const { admin, station } = a;
  type Item = { job_id?: string | null; job_name?: string; qty?: number };
  const b = await request.json().catch(() => ({})) as { action?: string; client_id?: string; mo_no?: string; assignee_id?: string; items?: Item[]; bundle_code?: string; leader_id?: string } & Item;
  const ref = { id: station.id, name: station.name };
  // ── เบิกชุดงานพร้อมเบิก (แบบ A) — หัวหน้าเบิกแทนได้เฉพาะลูกทีมของตัวเอง
  if (b.action === "claim") {
    if (!isUuid(b.assignee_id)) return NextResponse.json({ error: "แตะบัตรพนักงานก่อน" }, { status: 400, headers: NO_STORE });
    let leader: { id: string; name: string } | null = null;
    if (b.leader_id && b.leader_id !== b.assignee_id) {
      if (!isUuid(b.leader_id)) return NextResponse.json({ error: "ข้อมูลหัวหน้าไม่ถูกต้อง" }, { status: 400, headers: NO_STORE });
      const [{ data: emps }, { data: deps }] = await Promise.all([
        admin.from("employees").select("id, department_id, supervisor_id, nickname, first_name_th, last_name_th, first_name, last_name, employee_code").is("resign_date", null).limit(2000),
        admin.from("departments").select("id, manager_employee_id").limit(500),
      ]);
      const ok = stationTeams((emps ?? []) as Row[], (deps ?? []) as Row[]).get(b.leader_id)?.includes(b.assignee_id);
      if (!ok) return NextResponse.json({ error: "เบิกแทนได้เฉพาะลูกทีมของหัวหน้าเท่านั้น" }, { status: 403, headers: NO_STORE });
      const le = ((emps ?? []) as Row[]).find((e) => e.id === b.leader_id);
      leader = { id: b.leader_id, name: le ? stationPersonName(le) : "หัวหน้า" };
    }
    const res = await claimBundle(admin, ref, { code: String(b.bundle_code ?? ""), client_id: String(b.client_id ?? ""), assignee_id: b.assignee_id, leader });
    if (!res.ok) return NextResponse.json({ error: res.error, data: "bundle" in res ? { bundle: res.bundle ?? null } : null }, { status: res.status, headers: NO_STORE });
    return NextResponse.json({ data: { ids: res.ids, assignee_name: res.assignee_name, job_names: res.job_names, duplicate: !!res.duplicate, bundle: res.bundle ?? null }, error: null }, { headers: NO_STORE });
  }
  const rawItems: Item[] = (Array.isArray(b.items) && b.items.length ? b.items : [{ job_id: b.job_id, job_name: b.job_name, qty: b.qty }]).slice(0, 12);
  const res = await insertStationWork(admin, ref, { batch_id: String(b.client_id ?? ""), mo_no: String(b.mo_no ?? ""), assignee_id: String(b.assignee_id ?? ""), items: rawItems });
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status, headers: NO_STORE });
  if (res.duplicate) return NextResponse.json({ data: { duplicate: true }, error: null }, { headers: NO_STORE });
  return NextResponse.json({ data: { ids: res.ids, assignee_name: res.assignee_name, job_names: res.job_names }, error: null }, { headers: NO_STORE });
}

/** หัวหน้า → ลูกทีมที่เบิกแทนได้: หัวหน้าแผนก (⭐ ในผังพนักงาน) = ทุกคนในแผนก · หัวหน้างาน = คนที่ตั้ง "หัวหน้าของคนนี้" ชี้มา */
function stationTeams(emps: Row[], deps: Row[]): Map<string, string[]> {
  const out = new Map<string, Set<string>>();
  const add = (lead: string, id: string) => { if (lead === id) return; if (!out.has(lead)) out.set(lead, new Set()); out.get(lead)!.add(id); };
  const headOf = new Map(deps.filter((d) => d.manager_employee_id).map((d) => [String(d.id), String(d.manager_employee_id)]));
  for (const e of emps) {
    const id = String(e.id);
    const h = e.department_id ? headOf.get(String(e.department_id)) : undefined;
    if (h) add(h, id);
    if (e.supervisor_id) add(String(e.supervisor_id), id);
  }
  return new Map([...out].map(([k, v]) => [k, [...v]]));
}
