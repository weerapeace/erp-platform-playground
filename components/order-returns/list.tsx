"use client";

/**
 * ↩️ รายการออเดอร์ยกเลิก/คืน ทุกร้าน — รอของกลับ → ได้รับคืน → ตรวจแล้ว → ปิดเรื่อง (หรือ "ไม่มีของกลับ")
 * ข้อเสนอ 1: ยกเลิกก่อนส่ง (ไม่มีของต้องรอ) ไม่โชว์ในรายการ นับเป็นตัวเลขอย่างเดียว
 * ข้อเสนอ 2: ป้ายแดงเมื่อของยังไม่กลับเกิน X วัน (ตั้งได้) · ข้อเสนอ 4: พิมพ์ใบรับคืน · ข้อเสนอ 5: ส่งต่อเป็นงานซ่อม
 * ทุกปุ่มเปลี่ยนสถานะ → แจ้งเตือนมุมจอพร้อม "ย้อนกลับ" · ลบ = ลงถังขยะ (ย้อนได้)
 */
import { useMemo, useState } from "react";
import Link from "next/link";
import { apiFetch } from "@/lib/api";
import { MiniTable, type MiniColumn } from "@/components/mini-table";
import { StatFilterCards } from "@/components/stat-filter-cards";
import { askText, askConfirm } from "@/components/modal/ask-dialog";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { useMediaQuery } from "@/lib/use-media-query";
import { RETURN_BUCKETS, ageTone, isTestOrder, thaiShopReason, type ReturnBucket } from "@/lib/order-returns";
import type { ReturnRow } from "@/lib/order-returns-server";

export type ListData = { rows: ReturnRow[]; before_ship: number; alert_days: number; email_unlinked: number; /** แบรนด์ที่ยังใช้เมลคืนเงิน (ยังไม่ต่อ API) */ email_shops?: string[]; /** สวิตช์กลาง ปุ่มรับเข้าสต๊อกจริง (ปิด = ซ่อนปุ่ม) */ stock_in_enabled?: boolean };

const jpost = (body: Record<string, unknown>) => apiFetch("/api/order-ops/returns", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const BUCKET_TONE: Record<ReturnBucket, string> = {
  waiting: "bg-amber-50 text-amber-800", received: "bg-sky-50 text-sky-800", checked: "bg-violet-50 text-violet-800", closed: "bg-emerald-50 text-emerald-800", cancelled: "bg-slate-100 text-slate-600",
};
const bucketLabel = (b: ReturnBucket) => RETURN_BUCKETS.find((x) => x.key === b)?.label ?? b;
const cardBorder = (t: "red" | "amber" | null) => (t === "red" ? "border-red-300" : t === "amber" ? "border-amber-300" : "border-slate-200");
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "short" }) : "-");

export function ReturnsList({ data, reload, onScan, canDelete, canManage, onSettings }: {
  data: ListData; reload: () => void; onScan: (code: string) => void; canDelete: boolean; canManage: boolean; onSettings: () => void;
}) {
  const toast = useToast();
  const phone = useMediaQuery("(max-width: 767px)");
  const [filter, setFilter] = useState<string>("waiting");
  const [plat, setPlat] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [showTest, setShowTest] = useState(false);

  // ข้อ C: ออเดอร์ทดสอบ (เช่น LINE OA ชื่อ "ทดสอบ") ซ่อนไว้ก่อน — กดดูได้
  const testCount = useMemo(() => data.rows.filter(isTestOrder).length, [data.rows]);
  const base = useMemo(() => (showTest ? data.rows : data.rows.filter((r) => !isTestOrder(r))), [data.rows, showTest]);
  const counts = useMemo(() => {
    const c: Record<string, number> = { all: base.length, overdue: 0 };
    for (const r of base) { c[r.bucket] = (c[r.bucket] ?? 0) + 1; if (r.overdue) c.overdue += 1; }
    return c;
  }, [base]);
  const platforms = useMemo(() => [...new Set(base.map((r) => r.platform).filter(Boolean) as string[])].sort(), [base]);
  const rows = useMemo(() => base.filter((r) => (filter === "all" || (filter === "overdue" ? r.overdue : r.bucket === filter)) && (!plat || r.platform === plat)), [base, filter, plat]);
  const picked = useMemo(() => rows.filter((r) => sel.has(r.key)), [rows, sel]);
  const pickWaiting = picked.filter((r) => r.bucket === "waiting");
  const pickClosable = picked.filter((r) => r.bucket === "received" || r.bucket === "checked");

  /** ข้อ A: เปลี่ยนหลายใบพร้อมกัน (ไม่มีของกลับ / ปิดเรื่อง) — ย้อนกลับทั้งชุดได้ในปุ่มเดียว */
  const markMany = async (list: ReturnRow[], status: ReturnBucket) => {
    if (!list.length) return;
    const label = bucketLabel(status);
    if (!(await askConfirm({ title: `${label} ${list.length} ใบ?`, message: `เปลี่ยน ${list.length} ใบที่เลือกเป็น "${label}" · กดย้อนกลับในแจ้งเตือนมุมจอได้ทั้งชุด`, confirmText: `${label} ${list.length} ใบ` }))) return;
    setBusy("bulk");
    const undo: { case_id: string; created: boolean; before: unknown }[] = [];
    let fail = 0;
    try {
      for (let i = 0; i < list.length; i += 5) {
        await Promise.all(list.slice(i, i + 5).map(async (r) => {
          try {
            const res = await jpost({ action: "mark", order_id: r.order_id, case_id: r.case_id, status, ...(status === "cancelled" ? { note: "ปิดกลุ่ม: ไม่มีของกลับ" } : {}) });
            const j = await res.json().catch(() => ({}));
            if (res.ok && j.case?.id) undo.push({ case_id: j.case.id, created: j.created === true, before: j.before }); else fail += 1;
          } catch { fail += 1; }
        }));
      }
    } finally { setBusy(null); }
    setSel(new Set());
    if (undo.length) {
      toast.action(`${label} ${undo.length} ใบแล้ว${fail ? ` · ไม่สำเร็จ ${fail}` : ""}`, "ย้อนกลับทั้งหมด", async () => {
        let bad = 0;
        for (const u of undo) { const x = await jpost({ action: "undo", ...u }).catch(() => null); if (!x?.ok) bad += 1; }
        if (bad) toast.error(`ย้อนไม่สำเร็จ ${bad} ใบ`); else toast.success(`ย้อนแล้ว ${undo.length} ใบ`);
        reload();
      }, { ms: 15_000 });
    } else toast.error("บันทึกไม่สำเร็จ");
    reload();
  };

  /** เปลี่ยนสถานะ + ย้อนกลับได้ */
  const mark = async (r: ReturnRow, status: ReturnBucket, note?: string) => {
    setBusy(r.key);
    try {
      const res = await jpost({ action: "mark", order_id: r.order_id, case_id: r.case_id, status, ...(note != null ? { note } : {}) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) { toast.error(j.error || "บันทึกไม่สำเร็จ"); return; }
      toast.action(`${r.order_no} → ${bucketLabel(status)}`, "ย้อนกลับ", async () => {
        const u = await jpost({ action: "undo", case_id: j.case?.id, created: j.created === true, before: j.before });
        if (u.ok) { toast.success("ย้อนแล้ว"); reload(); } else toast.error("ย้อนกลับไม่สำเร็จ");
      }, { ms: 10_000 });
      reload();
    } catch { toast.error("เน็ตหลุด — ลองใหม่"); }
    finally { setBusy(null); }
  };
  const noReturn = async (r: ReturnRow) => {
    const note = await askText({ title: "ไม่มีของกลับ", message: `${r.order_no} — บอกเหตุสั้น ๆ (เว้นว่างได้)`, placeholder: "เช่น ของยังไม่ได้ออกจากร้าน · ขนส่งทำหาย ร้านชดเชยแล้ว", confirmText: "บันทึก" });
    if (note === null) return;
    await mark(r, "cancelled", note.trim() ? note.trim() : undefined);
  };
  const toRepair = async (r: ReturnRow) => {
    if (!r.case_id) return;
    setBusy(r.key);
    try {
      const res = await jpost({ action: "to_repair", case_id: r.case_id });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) { toast.error(j.error || "ส่งต่อไม่สำเร็จ"); return; }
      toast.action(`ส่งต่อเป็นงานซ่อมแล้ว · ${r.order_no}`, "ย้อนกลับ", async () => {
        const u = await jpost({ action: "unlink_repair", case_id: r.case_id });
        if (u.ok) { toast.success("ย้อนการส่งต่อแล้ว"); reload(); } else toast.error("ย้อนกลับไม่สำเร็จ");
      }, { ms: 10_000, more: [{ label: "เปิดงานซ่อม", onClick: () => window.open("/order-ops/after-sales?kind=repair", "_blank") }] });
      reload();
    } finally { setBusy(null); }
  };
  /** ข้อ E1: รับเข้าสต๊อกจริง (ชิ้นสภาพดี → คลังออนไลน์) · ย้อนได้ = ลงรายการออกคืน */
  const stockMove = async (r: ReturnRow, dir: "in" | "out") => {
    if (!r.case_id) return;
    const ok = await askConfirm(dir === "in"
      ? { title: "รับเข้าสต๊อกจริง?", message: `${r.order_no} — เพิ่มชิ้นสภาพดี ${r.ok} ชิ้น เข้าคลังออนไลน์ (ยอดสต๊อกเปลี่ยนจริง) · ย้อนกลับได้`, confirmText: `รับเข้า ${r.ok} ชิ้น` }
      : { title: "ถอนออกจากสต๊อก?", message: `${r.order_no} — ลงรายการออกเท่าที่เคยรับเข้า (ประวัติสต๊อกยังเห็นทั้งสองรายการ) · ถอนแล้วกดรับเข้าซ้ำไม่ได้ ต้องปรับยอดที่หน้าคลัง`, confirmText: "ถอนออก", variant: "danger" });
    if (!ok) return;
    setBusy(r.key);
    try {
      const res = await jpost({ action: dir === "in" ? "stock_in" : "stock_out", case_id: r.case_id });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) { toast.error(j.error || "บันทึกไม่สำเร็จ"); return; }
      if (dir === "in") {
        toast.action(`รับเข้าสต๊อกแล้ว · ${r.order_no}`, "ย้อนกลับ", async () => {
          const u = await jpost({ action: "stock_out", case_id: r.case_id });
          if (u.ok) { toast.success("ถอนออกจากสต๊อกแล้ว"); reload(); } else toast.error(((await u.json().catch(() => ({}))) as { error?: string }).error || "ย้อนกลับไม่สำเร็จ");
        }, { ms: 15_000 });
      } else toast.success(`ถอนออกจากสต๊อกแล้ว · ${r.order_no}`);
      reload();
    } catch { toast.error("เน็ตหลุด — ลองใหม่"); }
    finally { setBusy(null); }
  };
  const trash = async (r: ReturnRow) => {
    if (!r.case_id) return;
    if (!(await askConfirm({ title: "ลบใบงานคืนนี้?", message: `${r.order_no} — ย้ายลงถังขยะ (ผลติ๊ก/รูปยังเก็บไว้ กู้คืนได้) · ออเดอร์จะกลับไปอยู่ "รอของกลับ" ถ้ายังเป็นยกเลิก/คืน`, confirmText: "ย้ายลงถังขยะ", variant: "danger" }))) return;
    const res = await apiFetch("/api/order-ops/returns", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ case_id: r.case_id }) });
    if (!res.ok) { toast.error("ลบไม่สำเร็จ"); return; }
    toast.undo(`ลบใบงานคืน ${r.order_no} แล้ว`, async () => {
      const u = await apiFetch("/api/order-ops/returns", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ case_id: r.case_id, restore: true }) });
      if (u.ok) reload(); else toast.error(((await u.json().catch(() => ({}))) as { error?: string }).error || "กู้คืนไม่สำเร็จ");
    });
    reload();
  };

  const btn = "rounded-lg border border-slate-200 px-2 py-1 text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-40";
  const actions = (r: ReturnRow) => {
    const dis = busy === r.key;
    return (
      <div className="flex flex-wrap justify-end gap-1">
        {r.bucket === "waiting" && <>
          <button type="button" disabled={dis} onClick={() => onScan(r.order_no)} className={btn}><Icon name="scan" /> สแกนรับ</button>
          <button type="button" disabled={dis} onClick={() => void mark(r, "received")} className={`${btn} border-sky-300 text-sky-800`}>ได้รับคืนแล้ว</button>
          <button type="button" disabled={dis} onClick={() => void noReturn(r)} className={btn}>ไม่มีของกลับ</button>
        </>}
        {r.bucket === "received" && <>
          <button type="button" disabled={dis} onClick={() => onScan(r.order_no)} className={`${btn} border-sky-300 text-sky-800`}>ตรวจ/ติ๊กของ</button>
          <button type="button" disabled={dis} onClick={() => void mark(r, "closed")} className={btn}>ปิดเรื่อง</button>
        </>}
        {r.bucket === "checked" && <>
          <button type="button" disabled={dis} onClick={() => void mark(r, "closed")} className={`${btn} border-emerald-300 text-emerald-800`}>ปิดเรื่อง</button>
          {r.damaged > 0 && !r.repair_case_id && <button type="button" disabled={dis} onClick={() => void toRepair(r)} className={btn}><Icon name="tool" /> ส่งซ่อม</button>}
          <button type="button" disabled={dis} onClick={() => onScan(r.order_no)} className={btn}>แก้ผล</button>
        </>}
        {r.bucket === "closed" && <button type="button" disabled={dis} onClick={() => void mark(r, "checked")} className={btn}>เปิดใหม่</button>}
        {r.bucket === "cancelled" && <button type="button" disabled={dis} onClick={() => void mark(r, "waiting")} className={btn}>กลับไปรอ</button>}
        {canManage && r.case_id && (r.bucket === "checked" || r.bucket === "closed") && (r.stock_received_at
          ? <button type="button" disabled={dis} onClick={() => void stockMove(r, "out")} className={`${btn} border-emerald-300 text-emerald-800`} title={`รับเข้าสต๊อกแล้ว ${when(r.stock_received_at)} · กดเพื่อถอนออก`}><Icon name="check" /> เข้าสต๊อกแล้ว</button>
          : data.stock_in_enabled && r.ok > 0 && <button type="button" disabled={dis} onClick={() => void stockMove(r, "in")} className={btn}><Icon name="package" /> รับเข้าสต๊อกจริง ({r.ok})</button>)}
        {r.case_id && ["received", "checked", "closed"].includes(r.bucket) && (
          <a href={`/print/return-receipt?ids=${r.case_id}`} target="_blank" rel="noreferrer" className={btn} aria-label="พิมพ์ใบรับคืน"><Icon name="printer" /></a>
        )}
        {r.case_id && canDelete && <button type="button" disabled={dis} onClick={() => void trash(r)} className={btn} aria-label="ลบ"><Icon name="trash" /></button>}
      </div>
    );
  };
  const AGE_CLS = { red: "rounded bg-red-50 px-1 font-medium text-red-700", amber: "rounded bg-amber-50 px-1 font-medium text-amber-800" } as const;
  const statusCell = (r: ReturnRow) => {
    const tone = ageTone(r.bucket, r.days, data.alert_days);
    return (
    <div className="flex flex-col items-start gap-0.5">
      <span className={`rounded-full px-2 py-0.5 text-xs ${BUCKET_TONE[r.bucket]}`}>{bucketLabel(r.bucket)}</span>
      {r.bucket === "waiting" && r.days != null && <span className={`text-[11px] ${tone ? AGE_CLS[tone] : "text-slate-500"}`}>{tone ? <Icon name="alert-triangle" /> : null} รอ {r.days} วัน</span>}
      {r.bucket !== "waiting" && r.received_at && <span className="text-[11px] text-slate-500">รับ {when(r.received_at)}{r.received_by_name ? ` · ${r.received_by_name}` : ""}</span>}
    </div>
    );
  };
  const resultCell = (r: ReturnRow) => (
    <div className="text-xs">
      <div className={r.damaged ? "text-red-700" : "text-slate-700"}>{r.summary ?? "—"}</div>
      <div className="text-[11px] text-slate-400">
        {r.photos ? `รูป ${r.photos}` : ""}{r.photos && r.clips ? " · " : ""}{r.clips ? `คลิป ${r.clips}` : ""}{r.repair_case_id ? " · ส่งซ่อมแล้ว" : ""}{r.return_reason ? ` · ${r.return_reason}` : ""}
      </div>
    </div>
  );
  const orderCell = (r: ReturnRow) => (
    <div className="min-w-0">
      <div className="font-mono text-xs text-slate-900">{r.order_no}</div>
      <div className="truncate text-[11px] text-slate-500">{isTestOrder(r) && <span className="mr-1 rounded bg-slate-200 px-1 text-slate-600">ทดสอบ</span>}{r.customer_name ? `${r.customer_name} · ` : ""}{r.cause}{r.refund_ref ? ` · คำขอ ${r.refund_ref}` : ""}</div>
      {r.shop_reason && <div className="truncate text-[11px] text-slate-400" title={r.shop_reason}>เหตุจากร้าน: {thaiShopReason(r.shop_reason)}</div>}
      {r.note && <div className="truncate text-[11px] text-slate-500">โน้ต: {r.note}</div>}
    </div>
  );

  const columns: MiniColumn<ReturnRow>[] = [
    { key: "platform", header: "ร้าน", width: "6.5rem", cell: (r) => <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700">{r.platform ?? "-"}</span>, sortValue: (r) => r.platform ?? "" },
    { key: "order", header: "ออเดอร์", width: "minmax(12rem,2fr)", cell: orderCell, sortValue: (r) => r.order_no },
    { key: "status", header: "สถานะ", width: "8.5rem", cell: statusCell, sortValue: (r) => (r.overdue ? 1000 : 0) + (r.days ?? 0) },
    { key: "result", header: "ผลรับคืน", width: "minmax(8rem,1fr)", cell: resultCell },
    { key: "tracking", header: "พัสดุ", width: "8rem", cell: (r) => <span className="font-mono text-[11px] text-slate-500">{r.tracking_no ?? "-"}</span>, defaultHidden: true },
    { key: "actions", header: "", width: "minmax(13rem,auto)", align: "right", cell: actions },
  ];

  const cards = [
    { key: "waiting", label: "รอของกลับ", value: counts.waiting ?? 0, tone: "warning" as const, keep: true },
    { key: "overdue", label: `เกิน ${data.alert_days} วัน`, value: counts.overdue, tone: "danger" as const },
    { key: "received", label: "ได้รับคืน รอตรวจ", value: counts.received ?? 0, tone: "info" as const, keep: true },
    { key: "checked", label: "ตรวจแล้ว", value: counts.checked ?? 0, tone: "info" as const, keep: true },
    { key: "closed", label: "ปิดเรื่อง", value: counts.closed ?? 0, tone: "success" as const, keep: true },
    { key: "cancelled", label: "ไม่มีของกลับ", value: counts.cancelled ?? 0, tone: "neutral" as const },
    { key: "all", label: "ทั้งหมด", value: counts.all, tone: "neutral" as const, keep: true },
  ];

  return (
    <div className="space-y-3">
      <StatFilterCards cards={cards} value={filter} onChange={setFilter} />
      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
        <span><Icon name="info-circle" /> ยกเลิกก่อนส่ง <b className="font-medium text-slate-700">{data.before_ship.toLocaleString()}</b> ใบ ไม่มีของต้องรอ — ไม่โชว์ในรายการ</span>
        <Link href="/master/platform-orders" className="text-sky-700 underline">ดูในศูนย์ออเดอร์</Link>
        {testCount > 0 && (
          <label className="inline-flex items-center gap-1">
            <input type="checkbox" checked={showTest} onChange={(e) => setShowTest(e.target.checked)} /> แสดงออเดอร์ทดสอบ ({testCount})
          </label>
        )}
        {canManage && <button type="button" onClick={onSettings} className="ml-auto inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-slate-600 hover:bg-slate-50"><Icon name="settings" /> เตือนเมื่อเกิน {data.alert_days} วัน</button>}
      </div>
      {picked.length > 0 && (pickWaiting.length > 0 || pickClosable.length > 0) && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-500">ทำกับที่เลือก:</span>
          {pickWaiting.length > 0 && <button type="button" disabled={busy === "bulk"} onClick={() => void markMany(pickWaiting, "cancelled")} className={btn}>ไม่มีของกลับ ({pickWaiting.length})</button>}
          {pickClosable.length > 0 && <button type="button" disabled={busy === "bulk"} onClick={() => void markMany(pickClosable, "closed")} className={`${btn} border-emerald-300 text-emerald-800`}>ปิดเรื่อง ({pickClosable.length})</button>}
          {busy === "bulk" && <span className="text-slate-500">กำลังบันทึก…</span>}
        </div>
      )}
      <MiniTable<ReturnRow>
        selectable
        selected={sel}
        onSelectedChange={setSel}
        rows={rows}
        columns={columns}
        rowKey={(r) => r.key}
        searchText={(r) => `${r.order_no} ${r.customer_name ?? ""} ${r.tracking_no ?? ""} ${r.refund_ref ?? ""} ${r.note ?? ""} ${thaiShopReason(r.shop_reason) ?? ""}`}
        searchPlaceholder="ค้นเลขออเดอร์ / พัสดุ / ชื่อ / เลขคำขอ"
        countUnit="ใบ"
        storageKey="order-returns-list"
        emptyText={filter === "waiting" ? "ไม่มีของที่รอกลับ" : "ไม่มีรายการในกลุ่มนี้"}
        layout={phone ? "cards" : "table"}
        renderCard={(r) => (
          <div className={`space-y-1.5 rounded-xl border bg-white p-3 ${cardBorder(ageTone(r.bucket, r.days, data.alert_days))}`}>
            <div className="flex items-start justify-between gap-2">
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700">{r.platform ?? "-"}</span>
              {statusCell(r)}
            </div>
            {orderCell(r)}
            {resultCell(r)}
            {actions(r)}
          </div>
        )}
        actions={platforms.length > 1 ? (
          <select value={plat} onChange={(e) => setPlat(e.target.value)} className="rounded-lg border border-slate-200 px-2 py-1 text-xs" aria-label="ร้าน">
            <option value="">ทุกร้าน</option>
            {platforms.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        ) : undefined}
      />
    </div>
  );
}
