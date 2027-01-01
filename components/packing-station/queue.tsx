"use client";

/**
 * 📋 คิวรอแพ็ค — เลือกออเดอร์แทนการยิงใบปะหน้า (กรณีเครื่องยิงเสีย · เจ้าของสั่ง 2026-11-19)
 * ข้อมูล /api/packing?queue=1 · รีเฟรชเองทุก 60 วิ และทุกครั้งที่แพ็ค/แก้เสร็จ (refreshKey)
 * โชว์ "ใครกำลังแพ็คอยู่" (กัน 2 โต๊ะแพ็คใบเดียวกัน) · กรอง: เลยกำหนด / ส่งวันนี้ / ร้าน · ค้นเลขออเดอร์ เลขพัสดุ สินค้า
 * 2026-12-06 (สเปก 6.1/6.3 · ข้อเสนอ 2, 3): รูปสินค้าต้นแถว (PackPics) · วันเวลาสั่งชิดขวา + "รอมา x ชม." + นับถอยหลัง Instant
 *   เรียง "สั่งก่อน" เป็นค่าเริ่ม (สลับเป็นกำหนดส่งได้) · กรอง Instant / สั่งวันนี้ / สั่งก่อนวันนี้ · ปุ่ม แสดงรูป/กะทัดรัด จำในเครื่อง
 * 🎁 ของแถมตามยอด (2026-12-13 · ข้อเสนอ 3): ป้ายส้ม "ของแถม" + กรอง "มีของแถม" + แถบ "ของแถมที่ต้องเตรียม" รวมทั้งคิว (lib/gift-rules giftPrepList)
 * 2026-12-17 (เจ้าของเลือกแบบ A): ออร์เดอร์ "ส่งจากคลัง Shopee" ไม่อยู่ในคิว — ปุ่ม "ส่งจากคลัง N · ไม่ต้องแพ็ค" เปิดดูรายการได้ (lib/platform-warehouse)
 * สเปก 6 ธ.ค. (งานพิเศษ): แถวที่มีสลักชื่อ/ห่อ/การ์ด = ป้ายชมพู "งานพิเศษ" (แดง "ยังไม่ได้ทำ" ถ้าหน้าคำสั่งพิเศษยังไม่เสร็จ) + กรอง "เฉพาะงานพิเศษ" (ข้อเสนอ 3)
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { isTrialId } from "@/lib/packing-trial";
import { packFetch } from "./trial";   // 🧪 ด่านเดียวของโหมดทดลอง (ปกติ = apiFetch)
import { Icon } from "@/components/icon";
import { ErrorState, LoadingState } from "@/components/state-views";
import { shipDue, SHIP_DUE_LABEL } from "@/lib/platform-order-status";
import { isAlarmCarrier } from "@/lib/packing-urgent";
import { bkkDay } from "@/lib/packing-summary";
import { PackPics, OrderTimeCell, type PackPic } from "./pack-pics";
import { useT, useLang } from "@/components/i18n";
import { tr } from "@/lib/lang";
import { ScrollTabRow } from "@/components/scroll-tabs";
import { queueUrgency, urgentFirst, queueCounts } from "@/lib/packing-phone";
import { platformWhShipLabel } from "@/lib/platform-warehouse";

export type QueueRow = {
  id: string; order_no: string | null; platform: string | null; platform_code: string | null;
  tracking_no: string | null; package_no: string | null; ship_by_at: string | null; platform_status: string | null; cod: boolean;
  qty: number; items: { code: string | null; name: string | null; qty: number }[]; box: string | null;
  lock: { packer_id: string | null; packer_name: string | null; station: string | null; started_at: string } | null;
  ordered_at?: string | null; carrier?: string | null; pics?: PackPic[];
  /** 🎁 มีงานพิเศษ (engrave = มีสลักชื่อ · todo = หน้าคำสั่งพิเศษ/การ์ดยังไม่เสร็จ) · null = ออเดอร์ธรรมดา */
  special?: { engrave: boolean; todo: boolean; /** 🔒 งานที่ยังไม่ติ๊กเสร็จ (ข้อเสนอ 2 · 2026-12-25) */ left?: number } | null;
  /** 🎁 ของแถมตามยอด (pieces = จำนวนชิ้นรวม · rules = ชื่อกติกา) · null = ไม่มี */
  gift?: { pieces: number; rules: string[] } | null;
  /** 📦 งานส่งของเพิ่ม (lib/order-followup) — id แถว = "fu:<id งาน>" · order_no = ออเดอร์เดิม */
  followup?: { id: string; case_no: string | null; topic: string | null } | null;
  /** ใครส่ง (Shopee fulfillment_flag) — ใบส่งจากคลังแพลตฟอร์มมาในลิสต์ warehouse แยก ไม่อยู่ในคิว */
  wh_flag?: string | null;
};
type GiftPrep = { orders: number; items: { sku_id: string | null; code: string; name: string; qty: number }[] };

type Sort = "ordered" | "due";
const VIEW_KEY = "erp.packing.queue.view.v1";
function loadView(): { compact: boolean; sort: Sort } {
  try { const v = JSON.parse(localStorage.getItem(VIEW_KEY) ?? "{}") as { compact?: boolean; sort?: Sort }; return { compact: v.compact === true, sort: v.sort === "due" ? "due" : "ordered" }; }
  catch { return { compact: false, sort: "ordered" }; }
}

type Filter = "all" | "urgent" | "late" | "today" | "instant" | "special" | "gift" | "followup" | "ord-today" | "ord-before" | string;
const FIXED: Filter[] = ["all", "urgent", "late", "today", "instant", "special", "gift", "followup", "ord-today", "ord-before"];

/** 🌐 ป้ายกำหนดส่งภาษาอังกฤษ (ไทยใช้ SHIP_DUE_LABEL ของกลาง) */
const SHIP_DUE_LABEL_EN: Record<string, string> = { late: "Overdue", today: "Ship today", tomorrow: "Ship by tomorrow", later: "", none: "" };
const urgencyOf = (r: QueueRow, now: number) => queueUrgency(isAlarmCarrier(r.carrier), shipDue({ ship_by_at: r.ship_by_at, status: "new" }, now));
const DUE_TONE: Record<string, string> = { late: "bg-red-100 text-red-700", today: "bg-amber-100 text-amber-800", tomorrow: "bg-slate-100 text-slate-600", later: "bg-slate-100 text-slate-500" };

/** phone = มือถือ (2026-12-16 ข้อเสนอ 3): ตัวเลขสรุปบนหัว · ชิปกรองเลื่อนข้าง · การ์ดใหญ่ · ด่วนขึ้นก่อน · ไม่มีกล่องเลื่อนซ้อน */
/** searchOnly = ครึ่งจอ (เจ้าของเลือก 2026-12-17): โชว์แค่ช่องค้นหา · พิมพ์แล้วผลโผล่ไม่เกิน 5 ใบ · onShowAll = ปุ่ม "ดูคิวทั้งหมด" */
export function PackQueue({ refreshKey, activeOrderId, meId, onPick, phone = false, searchOnly = false, onShowAll }: { refreshKey: number; activeOrderId: string | null; meId: string | null; onPick: (row: QueueRow) => void; phone?: boolean; searchOnly?: boolean; onShowAll?: () => void }) {
  const t = useT();
  const { lang } = useLang();
  const [rows, setRows] = useState<QueueRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [prep, setPrep] = useState<GiftPrep | null>(null);
  const [prepOpen, setPrepOpen] = useState(false);
  const [wh, setWh] = useState<QueueRow[]>([]);
  const [whOpen, setWhOpen] = useState(false);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [view, setView] = useState<{ compact: boolean; sort: Sort }>({ compact: false, sort: "ordered" });
  useEffect(() => { setView(loadView()); }, []);
  const changeView = (patch: Partial<{ compact: boolean; sort: Sort }>) => setView((v) => { const n = { ...v, ...patch }; try { localStorage.setItem(VIEW_KEY, JSON.stringify(n)); } catch { /* ไม่เป็นไร */ } return n; });

  const load = useCallback(async () => {
    try {
      const r = await packFetch("/api/packing?queue=1");
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setError(j.error || tr("โหลดคิวไม่สำเร็จ", "Couldn't load the queue")); return; }
      setError(null); setRows(j.queue ?? []); setPrep(j.gift_prep?.items?.length ? j.gift_prep as GiftPrep : null); setWh(Array.isArray(j.warehouse) ? j.warehouse as QueueRow[] : []);
    } catch { setError(tr("เน็ตหลุด — โหลดคิวไม่ได้", "Connection lost — couldn't load the queue")); }
  }, []);
  useEffect(() => { void load(); }, [load, refreshKey]);
  useEffect(() => { const t = window.setInterval(() => { if (document.visibilityState === "visible") void load(); }, 60_000); return () => window.clearInterval(t); }, [load]);

  const now = Date.now();
  const platforms = useMemo(() => [...new Map((rows ?? []).filter((r) => r.platform_code).map((r) => [r.platform_code!, r.platform ?? r.platform_code!])).entries()], [rows]);
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    const todayKey = bkkDay(new Date(now).toISOString());
    const list = (rows ?? []).filter((r) => {
      if (filter === "urgent") { const u = urgencyOf(r, now); if (u !== "instant" && u !== "late") return false; }
      if (filter === "late" && shipDue({ ship_by_at: r.ship_by_at, status: "new" }, now) !== "late") return false;
      if (filter === "today" && shipDue({ ship_by_at: r.ship_by_at, status: "new" }, now) !== "today") return false;
      if (filter === "instant" && !isAlarmCarrier(r.carrier)) return false;
      if (filter === "special" && !r.special) return false;
      if (filter === "gift" && !r.gift) return false;
      if (filter === "followup" && !r.followup) return false;
      if (filter === "ord-today" && bkkDay(r.ordered_at) !== todayKey) return false;
      if (filter === "ord-before" && (!r.ordered_at || bkkDay(r.ordered_at) === todayKey)) return false;
      if (!FIXED.includes(filter) && r.platform_code !== filter) return false;
      if (!s) return true;
      return `${r.followup?.case_no ?? ""} ${r.order_no ?? ""} ${r.tracking_no ?? ""} ${r.package_no ?? ""} ${r.items.map((i) => `${i.code ?? ""} ${i.name ?? ""}`).join(" ")}`.toLowerCase().includes(s);
    });
    // เรียง "สั่งก่อน" = เวลาสั่งเก่าสุดก่อน (ไม่มีเวลาไว้ท้าย) · "กำหนดส่ง" = ลำดับจาก API (ใกล้ครบกำหนดก่อน)
    // Instant ขึ้นบนสุดเสมอ (ต้องแพ็คใน 2 ชม.)
    const instFirst = (a: QueueRow, b: QueueRow) => Number(isAlarmCarrier(b.carrier)) - Number(isAlarmCarrier(a.carrier));
    const sorted = view.sort === "ordered"
      ? [...list].sort((a, b) => instFirst(a, b) || (a.ordered_at ?? "9").localeCompare(b.ordered_at ?? "9"))
      : [...list].sort(instFirst);
    // มือถือ: Instant → เลยกำหนด → ส่งวันนี้ ขึ้นก่อน (คงลำดับเดิมในกลุ่ม) · PC คงเดิม
    //   ออเดอร์ซ้อม TRIAL-… อยู่บนสุด (โชว์ทีละ 30 ใบ ไม่งั้นหาไม่เจอ)
    if (!phone) return sorted;
    const ordered = urgentFirst(sorted, (r) => urgencyOf(r, now));
    return [...ordered.filter((r) => isTrialId(r.id)), ...ordered.filter((r) => !isTrialId(r.id))];
  }, [rows, q, filter, now, view.sort, phone]);
  const SEARCH_MAX = 5;
  // มือถือ: โชว์ทีละ 30 ใบ กดดูเพิ่ม (เจ้าของเลือก 2027-01-01 ข้อเสนอ 4) · เปลี่ยนตัวกรอง/คำค้น/เรียง = เริ่มที่ 30 ใหม่
  const PHONE_STEP = 30;
  const [limit, setLimit] = useState(PHONE_STEP);
  useEffect(() => { setLimit(PHONE_STEP); }, [filter, q, view.sort]);
  const visible = searchOnly ? (q.trim() ? shown.slice(0, SEARCH_MAX) : []) : phone ? shown.slice(0, limit) : shown;
  const counts = useMemo(() => queueCounts((rows ?? []).map((r) => urgencyOf(r, now))), [rows, now]);
  const instantCount = (rows ?? []).filter((r) => isAlarmCarrier(r.carrier)).length;
  const specialCount = (rows ?? []).filter((r) => r.special).length;
  const giftCount = (rows ?? []).filter((r) => r.gift).length;
  const followupCount = (rows ?? []).filter((r) => r.followup).length;
  const whLabel = (r: QueueRow) => { const l = platformWhShipLabel(r.wh_flag); return l ? (lang === "en" ? l.en : l.th) : t("ส่งจากคลัง", "Ships from warehouse"); };
  // ค้นแล้วไม่เจอในคิว แต่เป็นใบส่งจากคลัง → บอกว่าไม่ต้องแพ็ค (กันพนักงานงงว่าหาย)
  const whHit = q.trim() ? wh.find((r) => `${r.order_no ?? ""} ${r.tracking_no ?? ""} ${r.package_no ?? ""}`.toLowerCase().includes(q.trim().toLowerCase())) : undefined;

  const chips: [Filter, string][] = [["all", t("ทั้งหมด", "All")], ...(instantCount ? [["instant", `Instant ${instantCount}`] as [Filter, string]] : []), ...(specialCount ? [["special", `${t("งานพิเศษ", "Special")} ${specialCount}`] as [Filter, string]] : []), ...(giftCount ? [["gift", `${t("มีของแถม", "With gift")} ${giftCount}`] as [Filter, string]] : []), ...(followupCount ? [["followup", `${t("ส่งของเพิ่ม", "Follow-up")} ${followupCount}`] as [Filter, string]] : []), ["late", t("เลยกำหนด", "Overdue")], ["today", t("ส่งวันนี้", "Ship today")], ["ord-today", t("สั่งวันนี้", "Ordered today")], ["ord-before", t("สั่งก่อนวันนี้", "Ordered before today")], ...platforms.map(([c, n]) => [c, n] as [Filter, string])];

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3">
      {searchOnly ? (
        <div className="mb-2 flex items-center justify-between gap-2">
          <p className="font-semibold text-slate-800">{t("หาออเดอร์ในคิว", "Find an order in the queue")}</p>
          {onShowAll && <button type="button" onClick={onShowAll} className="text-sm text-sky-700 hover:underline">{t(`ดูคิวทั้งหมด${rows ? ` (${rows.length})` : ""} →`, `See whole queue${rows ? ` (${rows.length})` : ""} →`)}</button>}
        </div>
      ) : (
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="font-semibold text-slate-800">{t("รอแพ็ค", "Waiting to pack")} {rows ? `(${rows.length})` : ""}</p>
        <div className="flex items-center gap-2 text-xs">
          <select value={view.sort} onChange={(e) => changeView({ sort: e.target.value as Sort })} aria-label={t("เรียงคิว", "Sort queue")} className="rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-xs text-slate-600">
            <option value="ordered">{t("เรียง: สั่งก่อน", "Sort: ordered first")}</option><option value="due">{t("เรียง: กำหนดส่ง", "Sort: ship-by date")}</option>
          </select>
          <button type="button" onClick={() => changeView({ compact: !view.compact })} className={`rounded-md border px-1.5 py-0.5 ${view.compact ? "border-sky-300 bg-sky-50 text-sky-800" : "border-slate-200 text-slate-600"}`} title={t("สลับ แสดงรูป / กะทัดรัด", "Switch photos / compact")}>
            {view.compact ? t("กะทัดรัด", "Compact") : t("แสดงรูป", "Photos")}
          </button>
          <button type="button" onClick={() => void load()} className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-800"><Icon name="refresh" /> {t("รีเฟรช", "Refresh")}</button>
        </div>
      </div>
      )}
      {prep && !searchOnly && (
        <div className="mb-2 rounded-lg border border-orange-200 bg-orange-50 px-2.5 py-1.5 text-xs text-orange-900">
          <button type="button" onClick={() => setPrepOpen((v) => !v)} className="flex w-full items-center gap-1.5 text-left font-semibold">
            <Icon name="gift" /> {t(`ของแถมที่ต้องเตรียม · ${prep.orders} ออเดอร์ · ${prep.items.reduce((n, i) => n + i.qty, 0)} ชิ้น`, `Gifts to prepare · ${prep.orders} order(s) · ${prep.items.reduce((n, i) => n + i.qty, 0)} pc(s)`)}
            <span className="ml-auto text-orange-700">{prepOpen ? t("ซ่อน", "Hide") : t("ดู", "Show")}</span>
          </button>
          {prepOpen && (
            <ul className="mt-1 space-y-0.5">
              {prep.items.map((i) => <li key={i.sku_id ?? i.code} className="flex justify-between gap-2"><span className="truncate"><span className="font-mono">{i.code}</span> {i.name}</span><span className="shrink-0 font-semibold tabular-nums">×{i.qty}</span></li>)}
            </ul>
          )}
        </div>
      )}
      {wh.length > 0 && !searchOnly && (
        <div className="mb-2 rounded-lg border border-violet-200 bg-violet-50 px-2.5 py-1.5 text-xs text-violet-900">
          <button type="button" onClick={() => setWhOpen((v) => !v)} className="flex w-full items-center gap-1.5 text-left font-semibold">
            <Icon name="warehouse" /> {t(`ส่งจากคลัง ${wh.length} · ไม่ต้องแพ็ค`, `Ships from warehouse ${wh.length} · no packing needed`)}
            <span className="ml-auto text-violet-700">{whOpen ? t("ซ่อน", "Hide") : t("ดู", "Show")}</span>
          </button>
          {whOpen && (
            <ul className="mt-1.5 flex flex-col gap-1">
              {wh.map((r) => (
                <li key={r.id} className="flex items-center gap-2 rounded-md bg-white/70 px-2 py-1.5">
                  <PackPics pics={r.pics ?? []} size={32} max={1} />
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5"><span className="truncate font-semibold text-slate-900">{r.order_no}</span><span className="shrink-0 rounded-full bg-violet-600 px-2 py-0.5 text-[11px] font-semibold text-white">{whLabel(r)}</span></p>
                    <p className="truncate text-slate-500">{[r.platform, r.tracking_no, `${r.qty} ${t("ชิ้น", "pcs")}`, r.items.map((i) => i.code ?? i.name ?? "?").join(", ")].filter(Boolean).join(" · ")}</p>
                  </div>
                  <OrderTimeCell orderedAt={r.ordered_at ?? null} carrier={r.carrier} now={now} />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {phone && rows && !searchOnly && (
        // มือถือ: ตัวเลขสรุป กดแล้วกรองทันที (ข้อเสนอ 3)
        <div className="mb-2 grid grid-cols-3 gap-2">
          {([["all", t("รอแพ็ค", "To pack"), counts.total, "bg-slate-100 text-slate-900"], ["urgent", t("ด่วน", "Urgent"), counts.urgent, "bg-red-50 text-red-700"], ["special", t("งานพิเศษ", "Special"), specialCount, "bg-pink-50 text-pink-700"]] as [Filter, string, number, string][]).map(([k, label, n, tone]) => (
            <button key={k} type="button" onClick={() => setFilter(filter === k ? "all" : k)} className={`rounded-xl px-3 py-2 text-left ${tone} ${filter === k && k !== "all" ? "ring-2 ring-sky-400" : ""}`}>
              <span className="block text-xs">{label}</span><span className="block text-2xl font-bold tabular-nums">{n}</span>
            </button>
          ))}
        </div>
      )}
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={searchOnly && rows ? t(`ค้นคิวรอแพ็ค ${rows.length} ใบ: เลขออเดอร์ / เลขพัสดุ / สินค้า`, `Search ${rows.length} waiting orders: order / tracking no. / product`) : t("ค้นเลขออเดอร์ / เลขพัสดุ / สินค้า", "Search order / tracking no. / product")} className={`mb-2 w-full rounded-lg border border-slate-300 px-3 text-sm ${phone ? "py-2.5" : "py-1.5"}`} />
      {searchOnly ? null : phone ? (
        <ScrollTabRow activeKey={filter} className="mb-2" ariaLabel={t("กรองคิว", "Filter queue")}>
          {chips.map(([k, label]) => (
            <button key={k} data-tab-key={k} type="button" onClick={() => setFilter(k)} className={`shrink-0 rounded-full px-3 py-1.5 text-sm ${filter === k ? "bg-slate-900 font-medium text-white" : "bg-slate-100 text-slate-700"}`}>{label}</button>
          ))}
        </ScrollTabRow>
      ) : (
        <div className="mb-2 flex flex-wrap gap-1">
          {chips.map(([k, label]) => (
            <button key={k} type="button" onClick={() => setFilter(k)} className={`rounded-full px-2.5 py-0.5 text-xs ${filter === k ? "bg-sky-100 font-medium text-sky-800" : "bg-slate-100 text-slate-600"}`}>{label}</button>
          ))}
        </div>
      )}
      {error ? <ErrorState title={t("โหลดคิวไม่ได้", "Couldn't load the queue")} hint={error} onRetry={() => void load()} />
        : !rows ? <LoadingState label={t("กำลังโหลดคิว…", "Loading queue…")} />
        : searchOnly && !q.trim() ? null
        : shown.length === 0 && whHit ? <p className="py-6 text-center text-sm text-violet-700"><Icon name="warehouse" /> {t(`${whHit.order_no} ${whLabel(whHit)} — ไม่ต้องแพ็ค`, `${whHit.order_no}: ${whLabel(whHit)} — no packing needed`)}</p>
        : shown.length === 0 ? <p className="py-6 text-center text-sm text-slate-400">{rows.length ? t("ไม่มีออเดอร์ตามตัวกรอง", "No orders match this filter") : t("ไม่มีออเดอร์รอแพ็ค", "No orders waiting to pack")}</p>
        : (
          <ul className={`flex flex-col pr-0.5 ${phone ? "gap-2" : "max-h-[55vh] gap-1.5 overflow-auto"}`}>
            {visible.map((r) => {
              const due = shipDue({ ship_by_at: r.ship_by_at, status: "new" }, now);
              const lockedByOther = r.lock && r.lock.packer_id !== meId;
              const isActive = r.id === activeOrderId;
              const urg = phone ? urgencyOf(r, now) : null;
              const hot = urg === "instant" || urg === "late";
              return (
                <li key={r.id}>
                  <button type="button" onClick={() => { (document.activeElement as HTMLElement | null)?.blur(); onPick(r); /* ปล่อยโฟกัสช่องค้น ไม่งั้นเครื่องสแกนยิงไม่ติด */ }}
                    className={`flex w-full items-center gap-2.5 border text-left ${phone ? `min-h-[64px] rounded-xl px-2.5 py-2.5 ${hot ? "border-l-4 border-l-red-500" : ""}` : `rounded-lg ${view.compact ? "px-2 py-1.5" : "px-2 py-2"}`} ${isActive ? "border-sky-500 bg-sky-50" : hot ? "border-red-200" : "border-slate-200 hover:border-slate-400"}`}>
                    <PackPics pics={r.pics ?? []} size={view.compact ? 32 : 56} max={view.compact ? 1 : 3} />
                    <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className={`truncate font-semibold text-slate-900 ${phone ? "text-base" : "text-sm"}`}>{r.order_no}</span>
                      {due !== "none" && SHIP_DUE_LABEL[due] && <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] ${DUE_TONE[due] ?? ""}`}>{(lang === "en" ? SHIP_DUE_LABEL_EN : SHIP_DUE_LABEL)[due]}</span>}
                      {r.special && (
                        <span className={`inline-flex shrink-0 items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-semibold text-white ${r.special.todo ? "bg-red-600" : "bg-pink-600"}`} title={r.special.todo ? t("งานพิเศษยังไม่เสร็จ — ต้องติ๊กให้ครบในหน้าแพ็คก่อน ถึงจะแพ็คเสร็จได้", "Special work not done — tick every task on the packing page before finishing") : t("มีงานพิเศษ — ต้องรับทราบก่อนแพ็ค", "Has special work — acknowledge before packing")}>
                          <Icon name="gift" /> {r.special.engrave ? t("สลักชื่อ", "Engrave") : t("งานพิเศษ", "Special")}{r.special.todo ? `${t(" · ยังไม่เสร็จ", " · not done")}${r.special.left ? ` ${r.special.left}` : ""}` : ""}
                        </span>
                      )}
                      {r.followup && (
                        <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-violet-600 px-2 py-0.5 text-[11px] font-semibold text-white" title={r.followup.case_no ?? ""}>
                          <Icon name="truck" /> {t("ส่งของเพิ่ม", "Follow-up")}
                        </span>
                      )}
                      {r.gift && (
                        <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-orange-500 px-2 py-0.5 text-[11px] font-semibold text-white" title={r.gift.rules.join(" · ")}>
                          <Icon name="gift" /> {t(`ของแถม ${r.gift.pieces}`, `Gift ${r.gift.pieces}`)}
                        </span>
                      )}
                    </div>
                    <p className="truncate text-xs text-slate-500">
                      {[r.platform, r.tracking_no ?? (r.platform_status === "READY_TO_SHIP" ? t("ยังไม่กดจัดส่ง", "Not shipped yet") : r.package_no), `${r.qty} ${t("ชิ้น", "pcs")}`, r.box ? `${t("กล่อง", "Box")} ${r.box}` : null, r.cod ? t("เก็บปลายทาง", "COD") : null].filter(Boolean).join(" · ")}
                    </p>
                    {!view.compact && <p className="truncate text-xs text-slate-400">{r.items.map((i) => `${i.code ?? i.name ?? "?"}${i.qty > 1 ? ` ×${i.qty}` : ""}`).join(", ")}</p>}
                    {lockedByOther && <p className="mt-0.5 text-xs font-medium text-amber-700"><Icon name="lock" /> {r.lock!.packer_name ?? t("มีคน", "Someone")}{r.lock!.station ? ` (${r.lock!.station})` : ""} {t("กำลังแพ็คอยู่", "is packing")}</p>}
                    </div>
                    <OrderTimeCell orderedAt={r.ordered_at ?? null} carrier={r.carrier} now={now} />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      {phone && !searchOnly && !error && rows && shown.length > visible.length && (
        <button type="button" onClick={() => setLimit((n) => n + PHONE_STEP)} className="mt-2 min-h-[48px] w-full rounded-xl border border-slate-300 bg-white text-sm font-medium text-sky-700">
          {t(`ดูเพิ่มอีก ${Math.min(PHONE_STEP, shown.length - visible.length)} ใบ (เหลือ ${shown.length - visible.length})`, `Show ${Math.min(PHONE_STEP, shown.length - visible.length)} more (${shown.length - visible.length} left)`)}
        </button>
      )}
      {searchOnly && shown.length > SEARCH_MAX && q.trim() !== "" && (
        <button type="button" onClick={onShowAll} className="mt-2 w-full text-center text-sm text-sky-700 hover:underline">{t(`และอีก ${shown.length - SEARCH_MAX} ใบ — ดูคิวทั้งหมด`, `${shown.length - SEARCH_MAX} more — see whole queue`)}</button>
      )}
    </div>
  );
}
