/**
 * 📊 สรุปการทำงานสถานีแพ็ค — /api/packing/summary   (สเปก 6 ธ.ค. ข้อ 6.2 · คำนวณที่ lib/packing-summary)
 * GET ?from=<iso>&to=<iso>[&packer=<user id>][&platform=<code>][&station=<ชื่อโต๊ะ>]   (packing.pack)
 *   → { summary, prev (ช่วงก่อนหน้ายาวเท่ากัน), filters, me, cap_min }
 * สิทธิ์ (ตรวจที่เซิร์ฟเวอร์): หัวหน้า (packing.manage) เห็นทุกคน · คนอื่นเห็นเฉพาะของตัวเอง (ส่ง packer มาก็ไม่สน)
 * อ่านอย่างเดียว ไม่แก้ข้อมูล
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { summarizePacking, type PackSummaryInput } from "@/lib/packing-summary";
import { cleanPackClipConfig, PACK_CLIP_CONFIG_KEY } from "@/lib/packing-config";
import { packProblemLabel } from "@/lib/packing";
import { reqT, reqLang } from "@/lib/lang-server";

export const dynamic = "force-dynamic";
type Admin = ReturnType<typeof supabaseAdmin>;
type Row = Record<string, unknown>;
const str = (v: unknown): string | null => (v == null || v === "" ? null : String(v));
const MAX_ROWS = 6000;
const MAX_DAYS = 120;

async function meId(request: Request): Promise<string | null> {
  try { const { data: { user } } = await supabaseFromRequest(request).auth.getUser(); return user?.id ?? null; } catch { return null; }
}

async function loadRows(admin: Admin, from: string, to: string, packer: string | null, station: string | null): Promise<Row[]> {
  const out: Row[] = [];
  for (let off = 0; off < MAX_ROWS; off += 1000) {
    let q = admin.from("packing_sessions")
      .select("id, order_id, status, packer_id, packer_name, station, started_at, finished_at, duration_sec, problem, clip, checks, platform_orders(order_no, external_order_id, ordered_at, ship_by_at, carrier, platform_id)")
      .in("status", ["done", "problem"]).gte("started_at", from).lt("started_at", to)
      .order("started_at", { ascending: true }).range(off, off + 999);
    if (packer) q = q.eq("packer_id", packer);
    if (station) q = q.eq("station", station);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as Row[]));
    if ((data ?? []).length < 1000) break;
  }
  return out;
}

/** รายการที่ติ๊กมือ → รหัสสินค้า (checks.lines[].id = id ของรายการในออเดอร์ · ชุดสินค้า = "<id>:setN") */
async function manualCodes(admin: Admin, rows: Row[]): Promise<Map<string, string>> {
  const ids = new Set<string>();
  for (const r of rows) for (const l of (((r.checks as Row | null)?.lines ?? []) as Row[])) if (Number(l.manual) > 0 && l.id) ids.add(String(l.id).split(":")[0]);
  const code = new Map<string, string>();
  const list = [...ids].filter((x) => /^[0-9a-f-]{36}$/i.test(x));
  for (let i = 0; i < list.length; i += 200) {
    const { data } = await admin.from("platform_order_items").select("id, sku_code, name").in("id", list.slice(i, i + 200));
    for (const it of (data ?? []) as Row[]) code.set(String(it.id), str(it.sku_code) ?? str(it.name)?.slice(0, 40) ?? "ไม่มีรหัส");
  }
  return code;
}

function toInput(rows: Row[], codes: Map<string, string>, plat: Map<string, { code: string | null; name: string | null }>): (PackSummaryInput & { platform_code: string | null })[] {
  return rows.map((r) => {
    const po = (Array.isArray(r.platform_orders) ? r.platform_orders[0] : r.platform_orders) as Row | null;
    const p = po?.platform_id ? plat.get(String(po.platform_id)) : undefined;
    const lines = (((r.checks as Row | null)?.lines ?? []) as Row[]).filter((l) => Number(l.manual) > 0 && l.id);
    return {
      id: String(r.id), order_id: String(r.order_id), order_no: str(po?.order_no) ?? str(po?.external_order_id), status: String(r.status),
      packer_id: str(r.packer_id), packer_name: str(r.packer_name), station: str(r.station), platform: p?.name ?? null, platform_code: p?.code ?? null,
      started_at: String(r.started_at), finished_at: str(r.finished_at), duration_sec: Number(r.duration_sec) || 0,
      problem: str(r.problem), has_clip: !!r.clip,
      ordered_at: str(po?.ordered_at), ship_by_at: str(po?.ship_by_at), carrier: str(po?.carrier),
      manual_codes: lines.map((l) => codes.get(String(l.id).split(":")[0]) ?? "ไม่ทราบรหัส"),
    };
  });
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "packing.pack"); if (denied) return denied;
  const t = reqT(request);
  const sp = new URL(request.url).searchParams;
  const fromT = Date.parse(sp.get("from") ?? ""), toT = Date.parse(sp.get("to") ?? "");
  if (!Number.isFinite(fromT) || !Number.isFinite(toT) || toT <= fromT) return NextResponse.json({ error: t("ช่วงวันที่ไม่ถูกต้อง", "Invalid date range") }, { status: 400 });
  if (toT - fromT > MAX_DAYS * 86_400_000) return NextResponse.json({ error: t(`เลือกช่วงได้ไม่เกิน ${MAX_DAYS} วัน`, `Pick a range of up to ${MAX_DAYS} days`) }, { status: 400 });
  const admin = supabaseAdmin();
  const [me, manager, cfgRow, platRes] = await Promise.all([
    meId(request), apiCan(request, "packing.manage"),
    admin.from("ui_config").select("value").eq("key", PACK_CLIP_CONFIG_KEY).maybeSingle(),
    admin.from("erp_platforms").select("id, code, name_th"),
  ]);
  if (!manager && !me) return NextResponse.json({ error: t("ไม่พบผู้ใช้ — ล็อกอินใหม่", "User not found — log in again") }, { status: 401 });
  const cfg = cleanPackClipConfig((cfgRow.data as { value?: unknown } | null)?.value);
  const plat = new Map(((platRes.data ?? []) as Row[]).map((p) => [String(p.id), { code: str(p.code), name: str(p.name_th) ?? str(p.code) }]));
  const packer = manager ? str(sp.get("packer")) : me;
  const station = str(sp.get("station"))?.slice(0, 60) ?? null;
  const platform = str(sp.get("platform"));
  const span = toT - fromT;
  const iso = (t: number) => new Date(t).toISOString();

  try {
    const [rows, prevRows] = await Promise.all([
      loadRows(admin, iso(fromT), iso(toT), packer, station),
      loadRows(admin, iso(fromT - span), iso(fromT), packer, station),
    ]);
    const codes = await manualCodes(admin, rows);
    const lang = reqLang(request);
    const label = (k: string | null) => packProblemLabel(k, lang);
    const cur = toInput(rows, codes, plat);
    const prev = toInput(prevRows, new Map(), plat);
    const keep = <T extends { platform_code: string | null }>(xs: T[]) => (platform ? xs.filter((x) => x.platform_code === platform) : xs);
    const opts = { capSec: cfg.capMin * 60, problemLabel: label, lang };
    const summary = summarizePacking(keep(cur), opts);
    const p = summarizePacking(keep(prev), opts);
    // ตัวเลือกกรอง (จากข้อมูลช่วงนี้) — รายชื่อคนแพ็คให้เฉพาะหัวหน้า
    const uniq = <T,>(xs: T[], key: (x: T) => string) => [...new Map(xs.map((x) => [key(x), x])).values()];
    return NextResponse.json({
      summary,
      prev: { count: p.count, done: p.done, totalSec: p.totalSec, avgSec: p.avgSec, instantPct: p.instant.onTimePct, manualPct: p.manual.pct },
      filters: {
        packers: manager ? uniq(cur.filter((r) => r.packer_id), (r) => r.packer_id!).map((r) => ({ id: r.packer_id!, name: r.packer_name ?? t("ไม่ทราบชื่อ", "Unknown") })) : [],
        platforms: uniq(cur.filter((r) => r.platform_code), (r) => r.platform_code!).map((r) => ({ code: r.platform_code!, name: r.platform ?? r.platform_code! })),
        stations: [...new Set(cur.map((r) => r.station).filter((x): x is string => !!x))],
      },
      me: { id: me, manager }, cap_min: cfg.capMin, truncated: rows.length >= MAX_ROWS, error: null,
    });
  } catch {
    return NextResponse.json({ error: t("โหลดสรุปการทำงานไม่สำเร็จ กรุณาลองใหม่", "Couldn't load the work summary — try again") }, { status: 500 });
  }
}
