/**
 * GET /api/online-stock/receive — ข้อมูลหน้า "รับสินค้าเข้า (ออนไลน์)" (/master/online-receive)
 *   เฉพาะแบรนด์ขายออนไลน์ Louis Montini + Pixie Dustie (ONLINE_RECEIVE_BRANDS) · ของดีเข้าคลังออนไลน์ WH-ONLINE
 *   mo     = ใบสั่งงานของ 2 แบรนด์ · ผ่าน QC แล้ว (ลง WH-FG · qc_receive ป้าย = เลขใบ) · เข้าออนไลน์แล้ว (โอนที่จดเลขใบไว้ใน note)
 *   fg     = ของ 2 แบรนด์ที่ค้างในคลังสินค้าสำเร็จ (WH-FG) ไม่ผูกใบ → โอนเข้าออนไลน์
 *   poLineIds = บรรทัดใบสั่งซื้อที่ยังค้างรับ ของใบที่ระบุคลังออนไลน์ หรือสินค้าเป็น 2 แบรนด์นี้ (หน้าเอาไปกรองรายการจาก /api/purchasing/receivable)
 *   recent = ชุดโอนเข้าออนไลน์ N วันล่าสุด (ย้อนกลับได้ · N = recent_days ตั้งในบอทไลน์รับของ ค่าเริ่ม 14)
 *   ⚠️ ไม่เขียนอะไร — บันทึกใช้ API เดิม: โอน = POST /api/online-stock/adjust {action:"transfer"} · รับตามใบสั่งซื้อ = /api/purchasing/receive
 *   เจ้าของเลือก 2026-12-19: ใบสั่งงานผ่าน QC เหมือนเดิม (ไม่รับตรงข้าม QC) · ไม่มีระบบสต๊อกตัวที่ 2
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { apiCan, guardApi } from "@/lib/api-auth";
import { loadLineConfig } from "@/lib/line-send";
import { resolveSkuCover, coverUrl } from "@/lib/sku-cover";
import { ONLINE_RECEIVE_BRANDS, onlineReceiveMoReady, type QcBad } from "@/lib/online-receive";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { qcReceiveToOnline, undoQcReceive, presaleCheck, undoPresaleCheck, presalePending, trialReceive, trialCheck, trialUndoCheck, trialClear, trialList, moBrief, QC_RECEIPT_ACTION, QC_RECEIPT_UNDO, type QcReceiptMeta } from "@/lib/online-receive-server";
import { loadLineGroupSetup } from "@/lib/line-intake";
import { ONLINE_RECEIVE_LINE_SLOT, analyzeText } from "@/lib/online-receive-line";
import { ORL_DEFAULTS, cleanOrlSettings, validateOrlSettings } from "@/lib/online-receive-line-settings";
import { loadOrlSettings, saveOrlSettings, loadOrlLog, loadLineCandidates, loadSampleCandidates, buildOrlPreview, sendOrlTrialLink } from "@/lib/online-receive-line-server";
import { loadReceiptInfo, reduceLimit, editAdd, editReduce, editMove } from "@/lib/online-receive-edit";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Admin = ReturnType<typeof supabaseAdmin>;
type Sku = { id: string; code: string; name: string; image_url: string | null; brand_id: string | null };
const chunks = <T,>(a: T[], n: number) => { const out: T[][] = []; for (let i = 0; i < a.length; i += n) out.push(a.slice(i, i + n)); return out; };
/** ดึงข้อมูลแบบเข้ม — ฐานข้อมูลพลาด = แจ้ง error ไม่ใช่โชว์ 0 เงียบ ๆ */
function rows<T = Record<string, unknown>>(res: { data: unknown; error: { message: string } | null }, what: string): T[] {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return (res.data ?? []) as T[];
}
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

async function skusBy(admin: Admin, col: "id" | "code", values: string[], brandIds: Set<string>): Promise<Map<string, Sku>> {
  const out = new Map<string, Sku>();
  for (const c of chunks([...new Set(values.filter(Boolean))], 300)) {
    const skuRes = await admin.from("skus_v2").select("id, code, name_th, parent_sku_id, cover_image_r2_key, parent_skus_v2 ( cover_image_r2_key, brand_id )").in(col, c);
    for (const r of rows(skuRes, "skus_v2")) {
      const parent = r.parent_skus_v2 as { brand_id?: string | null } | { brand_id?: string | null }[] | null;
      const brand = (Array.isArray(parent) ? parent[0]?.brand_id : parent?.brand_id) ?? null;
      if (!brand || !brandIds.has(brand)) continue;
      const sku: Sku = { id: String(r.id), code: String(r.code ?? ""), name: String(r.name_th ?? r.code ?? ""), image_url: coverUrl(resolveSkuCover(r).key), brand_id: brand };
      out.set(col === "id" ? sku.id : sku.code, sku);
    }
  }
  return out;
}

export async function GET(request: NextRequest) {
  const admin = supabaseAdmin();
  if (new URL(request.url).searchParams.has("setup")) {   // (แอดมิน) กลุ่มไลน์ของบอทรับของ — บันทึกผ่าน /api/admin/line-console
    const deniedAdmin = await guardApi(request, "admin.users"); if (deniedAdmin) return deniedAdmin;
    return NextResponse.json({ ...(await loadLineGroupSetup(admin, ONLINE_RECEIVE_LINE_SLOT, "any")), error: null });
  }
  if (new URL(request.url).searchParams.has("bot_status")) {   // ป้ายบนการ์ด "รับเข้าออนไลน์ผ่าน LINE" หน้า QC: ผูกกลุ่มแล้วไหม + ข้อความวันนี้ (เบา)
    const deniedS = await guardApi(request, "qc.view"); if (deniedS) return deniedS;
    try {
      const bkkMidnight = new Date(Math.floor((Date.now() + 7 * 3_600_000) / 86_400_000) * 86_400_000 - 7 * 3_600_000).toISOString();
      const [cfg, cnt, canEdit] = await Promise.all([
        loadLineConfig(admin).catch(() => null),
        admin.from("online_receive_line_log").select("created_at", { count: "exact", head: true }).gte("created_at", bkkMidnight).eq("is_trial", false),
        apiCan(request, "admin.users"),
      ]);
      return NextResponse.json({ connected: !!cfg?.groups?.[ONLINE_RECEIVE_LINE_SLOT], today: cnt.count ?? 0, canEdit, error: null });
    } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
  }
  if (new URL(request.url).searchParams.has("bot")) {   // ค่าตั้งบอทไลน์รับของ + ประวัติรุ่น + ข้อความที่บอทได้รับล่าสุด · แอดมินแก้ได้ · พนักงาน QC ดูอย่างเดียว (canEdit=false · เจ้าของเลือก 2026-12-20)
    const deniedView = await guardApi(request, "qc.view"); if (deniedView) return deniedView;
    try {
      const [cfg, log, canEdit] = await Promise.all([loadOrlSettings(admin), loadOrlLog(admin), apiCan(request, "admin.users")]);
      return NextResponse.json({ ...cfg, defaults: ORL_DEFAULTS, log, canEdit, error: null });
    } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
  }
  if (new URL(request.url).searchParams.has("presale")) {   // แถบ "เปิดขายแล้ว รอ QC ตรวจ" หน้าโกดัง QC (เบา · ไม่โหลดทั้งหน้า)
    const deniedQc = await guardApi(request, "qc.receive"); if (deniedQc) return deniedQc;
    try {
      const presale = (await presalePending(admin)).map((r) => ({ receipt_id: r.receipt_id, at: r.at, mo_no: r.meta.mo_no, code: r.meta.sku, qty: r.meta.online_moved || r.meta.good }));
      return NextResponse.json({ presale, error: null });
    } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
  }
  const denied = await guardApi(request, "stock.view"); if (denied) return denied;
  if (new URL(request.url).searchParams.has("trial")) {   // 🧪 ใบทดลอง (ไลน์ + หน้าเว็บโหมดทดลอง) — ไม่แตะสต็อก
    try {
      const trial = (await trialList(admin)).map(({ receipt_id, at, actor, meta }) => ({
        receipt_id, at, actor, mo_id: meta.mo_id, mo_no: meta.mo_no, code: meta.sku, name: meta.name, good: meta.good, bad: meta.bad,
        to_online: meta.to_online, presale: !!meta.presale, check: meta.check ?? null, source: meta.source, sample: !!meta.sample, attachments: meta.attachments ?? [],
      }));
      return NextResponse.json({ trial, error: null });
    } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
  }
  try {
    const [brandRes, whRes] = await Promise.all([
      admin.from("brands").select("id, name, name_en, color, logo_url").in("name", ONLINE_RECEIVE_BRANDS as unknown as string[]),
      admin.from("erp_playground_warehouses").select("id, code, name").in("code", ["WH-ONLINE", "WH-FG"]),
    ]);
    const brands = rows(brandRes, "brands") as { id: string; name: string; name_en: string | null; color: string | null; logo_url: string | null }[];
    const brandIds = new Set(brands.map((b) => b.id));
    const whs = rows(whRes, "warehouses") as { id: string; code: string; name: string }[];
    const online = whs.find((w) => w.code === "WH-ONLINE") ?? null;
    const fg = whs.find((w) => w.code === "WH-FG") ?? null;
    if (!online || !fg) return NextResponse.json({ error: "ไม่พบคลังออนไลน์ (WH-ONLINE) หรือคลังสินค้าสำเร็จ (WH-FG)" }, { status: 500 });

    // ── ใบสั่งงาน (ยังใช้งาน) → SKU ของ 2 แบรนด์ ──
    const moRes = await admin.from("manufacturing_orders")
      .select("id, mo_no, product_sku, qty, status, created_at, is_active").not("is_active", "is", false).neq("status", "cancelled")
      .order("created_at", { ascending: false }).limit(3000);
    const mosAll = rows(moRes, "manufacturing_orders") as { id: string; mo_no: string | null; product_sku: string | null; qty: number | string | null; status: string | null; created_at: string }[];
    const moSkus = await skusBy(admin, "code", mosAll.map((m) => m.product_sku ?? ""), brandIds);
    const mos = mosAll.filter((m) => m.mo_no && m.product_sku && moSkus.has(m.product_sku));
    const moNos = mos.map((m) => m.mo_no as string);

    // ผ่าน QC (เข้า WH-FG) ต่อใบ · เข้าออนไลน์แล้วต่อใบ (โอนที่ note = เลขใบ · ย้อนโอน = ลบ)
    const qcGood = new Map<string, number>(), onlineIn = new Map<string, number>();
    for (const c of chunks(moNos, 200)) {
      const [qcRes, tfRes] = await Promise.all([
        admin.from("erp_playground_stock_movements").select("reference_type, reference_label, qty, to_warehouse_id, from_warehouse_id")
          .in("reference_type", ["qc_receive", "qc_reverse"]).in("reference_label", c),
        admin.from("erp_playground_stock_movements").select("note, qty, to_warehouse_id, from_warehouse_id")
          .eq("reference_type", "stock_transfer").in("note", c),
      ]);
      for (const r of rows(qcRes, "qc movements") as { reference_type: string; reference_label: string; qty: number; to_warehouse_id: string | null; from_warehouse_id: string | null }[]) {
        const sign = r.to_warehouse_id === fg.id ? 1 : r.from_warehouse_id === fg.id ? -1 : 0;
        if (sign) qcGood.set(r.reference_label, (qcGood.get(r.reference_label) ?? 0) + sign * num(r.qty));
      }
      for (const r of rows(tfRes, "transfer movements") as { note: string; qty: number; to_warehouse_id: string | null; from_warehouse_id: string | null }[]) {
        const sign = r.to_warehouse_id === online.id ? 1 : r.from_warehouse_id === online.id ? -1 : 0;
        if (sign) onlineIn.set(r.note, (onlineIn.get(r.note) ?? 0) + sign * num(r.qty));
      }
    }

    // ── ของ 2 แบรนด์ที่ค้างใน WH-FG (ไม่ผูกใบ) ──
    const fgRes = await admin.from("erp_playground_stock_balances").select("product_id, qty_on_hand").eq("warehouse_id", fg.id).gt("qty_on_hand", 0).limit(5000);
    const fgQty = new Map<string, number>((rows(fgRes, "fg balances") as { product_id: string; qty_on_hand: number }[]).map((b) => [b.product_id, num(b.qty_on_hand)]));
    const fgSkus = await skusBy(admin, "id", [...fgQty.keys()], brandIds);

    // ── ยอดคลังออนไลน์ตอนนี้ (ก่อน/หลังรับ) ──
    const allSkuIds = [...new Set([...[...moSkus.values()].map((s) => s.id), ...fgSkus.keys()])];
    const onlineQty = new Map<string, number>();
    for (const c of chunks(allSkuIds, 300)) {
      const onRes = await admin.from("erp_playground_stock_balances").select("product_id, qty_on_hand").eq("warehouse_id", online.id).in("product_id", c);
      for (const b of rows(onRes, "online balances") as { product_id: string; qty_on_hand: number }[]) onlineQty.set(b.product_id, num(b.qty_on_hand));
    }

    // ช่างส่งคืนแล้ว รอ QC รับ (ทุกใบจ่ายของใบสั่งงาน)
    const qcPending = new Map<string, number>();
    for (const c of chunks(moNos, 200)) {
      const woRes = await admin.from("mo_work_orders").select("mo_no, received_qty, qc_pulled_qty, status, is_active").in("mo_no", c);
      for (const w of rows(woRes, "mo_work_orders") as { mo_no: string; received_qty: number | null; qc_pulled_qty: number | null; status: string | null; is_active: boolean | null }[]) {
        if (w.is_active === false || w.status === "cancelled") continue;
        const left = Math.max(0, num(w.received_qty) - num(w.qc_pulled_qty));
        if (left) qcPending.set(w.mo_no, (qcPending.get(w.mo_no) ?? 0) + left);
      }
    }

    const moOut = mos.map((m) => {
      const s = moSkus.get(m.product_sku as string)!;
      const no = m.mo_no as string;
      const row = { mo_id: m.id, mo_no: no, status: m.status, created_at: m.created_at, sku_id: s.id, code: s.code, name: s.name, image_url: s.image_url, brand_id: s.brand_id,
        ordered: num(m.qty), qc_good: Math.max(0, qcGood.get(no) ?? 0), online_in: Math.max(0, onlineIn.get(no) ?? 0), fg_available: fgQty.get(s.id) ?? 0, online_now: onlineQty.get(s.id) ?? 0, qc_pending: qcPending.get(no) ?? 0 };
      return { ...row, ready: onlineReceiveMoReady(row) };
    });
    const fgOut = [...fgSkus.values()].map((s) => ({ sku_id: s.id, code: s.code, name: s.name, image_url: s.image_url, brand_id: s.brand_id, fg_available: fgQty.get(s.id) ?? 0, online_now: onlineQty.get(s.id) ?? 0 }))
      .sort((a, b) => a.code.localeCompare(b.code));

    // ── บรรทัดใบสั่งซื้อที่ค้างรับ: ใบระบุคลังออนไลน์ หรือสินค้าเป็น 2 แบรนด์ ──
    const poRes = await admin.from("purchase_orders_v2").select("id, target_warehouse_code").in("status", ["purchase", "partial", "confirmed"]).limit(3000);
    const pos = rows(poRes, "purchase_orders") as { id: string; target_warehouse_code: string | null }[];
    const poIds = pos.map((p) => p.id);
    const onlinePo = new Set(pos.filter((p) => p.target_warehouse_code === "WH-ONLINE").map((p) => p.id));
    const openLines: { id: string; po_id: string; item_sku_id: string | null }[] = [];
    for (const c of chunks(poIds, 200)) {
      const plRes = await admin.from("purchase_order_lines_v2").select("id, po_id, item_sku_id, qty, qty_received, line_status").in("po_id", c);
      for (const l of rows(plRes, "po lines") as { id: string; po_id: string; item_sku_id: string | null; qty: number; qty_received: number; line_status: string | null }[]) {
        if (num(l.qty_received) >= num(l.qty) || l.line_status === "received" || l.line_status === "short_closed") continue;
        openLines.push(l);
      }
    }
    const lineSkus = await skusBy(admin, "id", openLines.map((l) => l.item_sku_id ?? ""), brandIds);
    const poLineIds = openLines.filter((l) => onlinePo.has(l.po_id) || (l.item_sku_id && lineSkus.has(l.item_sku_id))).map((l) => l.id);

    // ── ชุดโอนเข้าออนไลน์ล่าสุด (ย้อนได้) — เฉพาะ WH-FG → WH-ONLINE ──
    const recentDays = (await loadOrlSettings(admin).catch(() => null))?.current.recent_days ?? 14;   // ตั้งได้ในบอทไลน์รับของ หมวดเวลา
    const since = new Date(Date.now() - recentDays * 86400_000).toISOString();
    const recentRes = await admin.from("erp_playground_stock_movements")
      .select("reference_id, product_id, product_sku, product_name, qty, note, performed_by, created_at, from_warehouse_id, to_warehouse_id")
      .eq("reference_type", "stock_transfer").gte("created_at", since).order("created_at", { ascending: false }).limit(2000);
    type Mv = { reference_id: string | null; product_id: string; product_sku: string | null; product_name: string | null; qty: number; note: string | null; performed_by: string | null; created_at: string; from_warehouse_id: string | null; to_warehouse_id: string | null };
    const mv = rows(recentRes, "recent movements") as Mv[];
    const recRes = await admin.from("audit_logs").select("id, created_at, metadata").eq("action", QC_RECEIPT_ACTION).gte("created_at", since).order("created_at", { ascending: false }).limit(200);
    const recs = rows(recRes, "qc receipts") as { id: string; created_at: string; metadata: QcReceiptMeta & { actor?: string | null } }[];
    const undoRes = recs.length ? await admin.from("audit_logs").select("metadata").eq("action", QC_RECEIPT_UNDO).gte("created_at", since).limit(500) : { data: [], error: null };
    const recUndone = new Set((rows(undoRes, "qc receipt undo") as { metadata: { receipt_id?: string } | null }[]).map((u) => u.metadata?.receipt_id));
    const recBatches = new Set(recs.map((x) => x.metadata?.transfer_batch).filter(Boolean));
    const undone = new Set(mv.filter((r) => r.from_warehouse_id === online.id && r.to_warehouse_id === fg.id).map((r) => r.reference_id));
    const batches = new Map<string, { batch: string; at: string; actor: string | null; undone: boolean; lines: { sku_id: string; code: string; name: string; qty: number; mo_no: string | null }[] }>();
    for (const r of mv) {
      if (!r.reference_id || r.from_warehouse_id !== fg.id || r.to_warehouse_id !== online.id || recBatches.has(r.reference_id)) continue;
      const b = batches.get(r.reference_id) ?? { batch: r.reference_id, at: r.created_at, actor: r.performed_by, undone: undone.has(r.reference_id), lines: [] };
      b.lines.push({ sku_id: r.product_id, code: r.product_sku ?? "", name: r.product_name ?? "", qty: num(r.qty), mo_no: r.note });
      batches.set(r.reference_id, b);
    }

    // เปิดขายแล้ว รอ QC ตรวจ (ใบรับ presale ที่ยังไม่ตรวจ)
    const presale = (await presalePending(admin)).map((r) => ({ receipt_id: r.receipt_id, at: r.at, mo_id: r.meta.mo_id, mo_no: r.meta.mo_no, sku_id: r.meta.sku_id, code: r.meta.sku, name: r.meta.name,
      qty: r.meta.online_moved || r.meta.good, source: r.meta.source ?? "web", actor: (r.meta as { actor?: string | null }).actor ?? null,
      image_url: moSkus.get(r.meta.sku)?.image_url ?? null, brand_id: moSkus.get(r.meta.sku)?.brand_id ?? null, online_now: onlineQty.get(r.meta.sku_id) ?? 0 }));

    return NextResponse.json({
      brands, warehouses: { online, fg },
      mo: moOut, fg: fgOut, poLineIds, presale, recent_days: recentDays,
      recent: [
        ...recs.map((x) => ({ batch: x.id, receipt_id: x.id, kind: "qc" as const, at: x.created_at, actor: x.metadata?.actor ?? null, undone: recUndone.has(x.id),
          source: x.metadata?.source ?? "web", to_online: !!x.metadata?.online_moved, presale: !!x.metadata?.presale, checked: !!x.metadata?.check,
          edited: (x.metadata?.edits ?? []).length, moved_to: x.metadata?.moved_to ?? null, moved_from: x.metadata?.moved_from ?? null,
          bad: (x.metadata?.bad ?? []).reduce((s2, b) => s2 + num(b.qty), 0),
          lines: [{ sku_id: x.metadata?.sku_id, code: x.metadata?.sku ?? "", name: x.metadata?.name ?? "", qty: num(x.metadata?.good), mo_no: x.metadata?.mo_no ?? null }] })),
        ...[...batches.values()].map((b) => ({ ...b, kind: "transfer" as const })),
      ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 40),
      error: null,
    });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message ?? String(e) }, { status: 500 });
  }
}

/**
 * POST — รับ + ผ่าน QC ที่หน้านี้ (เจ้าของสั่ง 2026-12-19: QC ลืมรับ → รับต่อที่นี่ได้ ไล่ขั้นให้)
 *   { action:"qc_receive", mo_id, good, bad:[{reason,qty}], to_online } → { receipt_id, meta }
 *   { action:"qc_undo", receipt_id } → ย้อนทั้ง 2 ขั้น
 *   { action:"presale", mo_id, qty } → เปิดขายก่อน ตรวจ QC ทีหลัง (ขายเต็มจำนวน)
 *   { action:"presale_check", receipt_id, good, bad } → ตรวจ QC ใบที่เปิดขายไปแล้ว · { action:"presale_check_undo", receipt_id }
 *   ⚙️ บอทไลน์ (แอดมิน): GET ?bot=1 · bot_save {settings} (ค่าเดิมเข้าประวัติ 10 รุ่น + audit) · bot_test {text, settings} (ลองพิมพ์ + preview หน้าเล็ก) · bot_preview_send {text, settings} (ส่งลิงก์ทดลองเข้ากลุ่ม)
 *   🧪 โหมดทดลอง (ไม่แตะสต็อก · สิทธิ์ดูหน้านี้พอ): trial_receive {mo_id, good, bad, to_online, presale} · trial_check {receipt_id, good, bad} · trial_check_undo · trial_clear {ids|"all", restore}
 *   ✏️ แก้ใบรับหลังบันทึก (หัวหน้า · lib/online-receive-edit): qc_edit_info {receipt_id} → {qty, max_reduce, why_reduce, …} · qc_edit {receipt_id, kind:add|reduce|move, qty, to_mo_id}
 *   สิทธิ์: รับเข้า QC (qc.receive) + ย้ายเข้าออนไลน์/ย้อน/แก้ ต้องปรับสต็อก (stock.adjust)
 */
export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const action = String(body.action ?? "");
  if (action === "bot_save" || action === "bot_test" || action === "bot_preview_send") {   // (แอดมิน) ค่าตั้งบอทไลน์รับของ · ลองพิมพ์ + พรีวิวหน้าเล็ก (ไม่ส่งไลน์ ไม่บันทึก) · ส่งลิงก์ทดลองเข้ากลุ่ม (ใช้โควตา 1 ข้อความ)
    const deniedB = await guardApi(request, "admin.users"); if (deniedB) return deniedB;
    const adminB = supabaseAdmin();
    try {
      if (action === "bot_test") {
        const cfg = cleanOrlSettings(body.settings);
        const errs = validateOrlSettings(cfg);
        const cands = [...await loadSampleCandidates(adminB, cfg.sample_count), ...await loadLineCandidates(adminB)];
        const text = String(body.text ?? "").slice(0, 300);
        const preview = await buildOrlPreview(adminB, text, cfg).catch(() => null);
        return NextResponse.json({ ...analyzeText(text, cfg, cands), errors: errs, preview, error: null });
      }
      if (action === "bot_preview_send") {
        const { data: { user: u0 } } = await supabaseFromRequest(request).auth.getUser();
        const r = await sendOrlTrialLink(adminB, String(body.text ?? "").slice(0, 300), cleanOrlSettings(body.settings), { id: u0?.id ?? null, name: u0?.email ?? null });
        return NextResponse.json({ ...r, error: null });
      }
      const { data: { user: u } } = await supabaseFromRequest(request).auth.getUser();
      const current = await saveOrlSettings(adminB, body.settings, { id: u?.id ?? null, name: u?.email ?? null });
      return NextResponse.json({ ...(await loadOrlSettings(adminB)), current, error: null });
    } catch (e) { return NextResponse.json({ error: (e as Error).message ?? String(e) }, { status: 400 }); }
  }
  if (!["qc_receive", "qc_undo", "presale", "presale_check", "presale_check_undo", "qc_edit_info", "qc_edit"].includes(action)) {
    if (!["trial_receive", "trial_check", "trial_check_undo", "trial_clear"].includes(action)) return NextResponse.json({ error: "ไม่รู้จัก action" }, { status: 400 });
    const deniedT = await guardApi(request, "stock.view"); if (deniedT) return deniedT;
    const { data: { user: u } } = await supabaseFromRequest(request).auth.getUser();
    const who = { id: u?.id ?? null, name: u?.email ?? null };
    const adminT = supabaseAdmin();
    const badT: QcBad[] = (Array.isArray(body.bad) ? body.bad : []).map((b) => ({ reason: String((b as Record<string, unknown>).reason ?? "ไม่ระบุ").slice(0, 80), qty: num((b as Record<string, unknown>).qty) })).filter((b) => b.qty > 0);
    const ridT = String(body.receipt_id ?? "");
    try {
      if (action === "trial_receive") {
        return NextResponse.json({ ...(await trialReceive(adminT, who, { mo: await moBrief(adminT, String(body.mo_id ?? "")), good: num(body.good), bad: badT, to_online: body.to_online !== false, presale: body.presale === true, source: "web" })), error: null });
      }
      if (action === "trial_check") return NextResponse.json({ ...(await trialCheck(adminT, who, ridT, { good: num(body.good), bad: badT })), error: null });
      if (action === "trial_check_undo") return NextResponse.json({ ...(await trialUndoCheck(adminT, ridT)), error: null });
      const ids = body.ids === "all" ? "all" as const : (Array.isArray(body.ids) ? body.ids.map(String) : []);
      return NextResponse.json({ ...(await trialClear(adminT, ids, body.restore === true)), error: null });
    } catch (e) { return NextResponse.json({ error: (e as Error).message ?? String(e) }, { status: 400 }); }
  }
  const denied = await guardApi(request, "qc.receive"); if (denied) return denied;
  if (action !== "qc_receive" || body.to_online !== false) { const d2 = await guardApi(request, "stock.adjust"); if (d2) return d2; }
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const actor = { id: user?.id ?? null, name: user?.email ?? null };
  const admin = supabaseAdmin();
  try {
    if (action === "qc_undo") return NextResponse.json({ ...(await undoQcReceive(admin, actor, String(body.receipt_id ?? ""))), error: null });
    if (action === "qc_edit_info") {
      const info = await loadReceiptInfo(admin, String(body.receipt_id ?? ""));
      const lim = await reduceLimit(admin, info);
      const m = info.meta;
      return NextResponse.json({ receipt_id: info.id, trial: info.trial, undone: info.undone, mo_id: m.mo_id, mo_no: m.mo_no, code: m.sku, name: m.name, qty: m.online_moved || m.good,
        bad: m.bad.reduce((x, b) => x + num(b.qty), 0), checked: !!m.check, presale: !!m.presale, to_online: !!m.online_moved, max_reduce: lim.max, why_reduce: lim.why, edits: m.edits ?? [], error: null });
    }
    if (action === "qc_edit") {
      const rid0 = String(body.receipt_id ?? ""); const kind = String(body.kind ?? "");
      const r = kind === "add" ? await editAdd(admin, actor, rid0, num(body.qty))
        : kind === "reduce" ? await editReduce(admin, actor, rid0, num(body.qty))
        : kind === "move" ? await editMove(admin, actor, rid0, String(body.to_mo_id ?? ""), body.qty == null ? undefined : num(body.qty))
        : null;
      if (!r) return NextResponse.json({ error: "ไม่รู้จักการแก้นี้" }, { status: 400 });
      return NextResponse.json({ receipt_id: r.receipt_id, from: r.from, to: r.to, code: r.code, from_code: r.from_code ?? null, problems: r.problems, error: null });
    }
    const bad: QcBad[] = (Array.isArray(body.bad) ? body.bad : []).map((b) => ({ reason: String((b as Record<string, unknown>).reason ?? "ไม่ระบุ").slice(0, 80), qty: num((b as Record<string, unknown>).qty) })).filter((b) => b.qty > 0);
    const rid = String(body.receipt_id ?? "");
    if (action === "presale") return NextResponse.json({ ...(await qcReceiveToOnline(admin, actor, { mo_id: String(body.mo_id ?? ""), good: num(body.qty), bad: [], to_online: true, source: "web", presale: true })), error: null });
    if (action === "presale_check") return NextResponse.json({ ...(await presaleCheck(admin, actor, rid, { good: num(body.good), bad })), error: null });
    if (action === "presale_check_undo") return NextResponse.json({ ...(await undoPresaleCheck(admin, actor, rid)), error: null });
    const r = await qcReceiveToOnline(admin, actor, { mo_id: String(body.mo_id ?? ""), good: num(body.good), bad, to_online: body.to_online !== false, source: "web" });
    return NextResponse.json({ ...r, error: null });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message ?? String(e) }, { status: 400 });
  }
}
