"use client";

/**
 * ↩️ หน้ารับคืน — แท็บเสริม
 *   RefundRequests (ข้อเสนอ 3): คำขอคืนเงินจากเมล Shopee ที่ยังไม่รู้ออเดอร์ (เมลบอกแค่เลขคำขอ 15 ตัว) → พิมพ์เลขออเดอร์ผูก → โผล่ในรายการ "รอของกลับ"
 *   ReturnReport (ข้อเสนอ 7): สินค้าที่ถูกคืนบ่อย · เหตุผล · ร้าน (ช่วงวันที่เลือก)
 *   AlertDaysModal (ข้อเสนอ 2): ตั้งจำนวนวันที่ของยังไม่กลับแล้วขึ้นป้ายแดง
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/api";
import { r2ImageUrl } from "@/lib/r2-image";
import { MiniTable, type MiniColumn } from "@/components/mini-table";
import { ERPModal } from "@/components/modal";
import { askText } from "@/components/modal/ask-dialog";
import { LoadingState, ErrorState } from "@/components/state-views";
import { HoverImage } from "@/components/hover-image";
import { DateInput } from "@/components/date-input";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import type { ReturnReport as Report } from "@/lib/order-returns";

const jpost = (body: Record<string, unknown>) => apiFetch("/api/order-ops/returns", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }) : "-");

type Refund = { id: string; ref: string | null; received_at: string | null; shop: string | null };

export function RefundRequests({ onLinked }: { onLinked: () => void }) {
  const toast = useToast();
  const [rows, setRows] = useState<Refund[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    setError(null);
    try {
      const r = await apiFetch("/api/order-ops/returns?refunds=1");
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setRows(j.refunds ?? []);
    } catch (e) { setError((e as Error).message || "โหลดไม่สำเร็จ"); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const link = async (x: Refund) => {
    if (!x.ref) { toast.error("เมลนี้ไม่มีเลขคำขอ"); return; }
    const no = await askText({ title: `ผูกคำขอ ${x.ref}`, message: "ใส่เลขออเดอร์ Shopee ของคำขอนี้ (ดูได้ในหน้าคืนเงิน/คืนสินค้าของ Seller Centre)", placeholder: "เช่น 2611270KX4P9QD", required: true, confirmText: "ผูก" });
    if (!no) return;
    const r = await jpost({ action: "link_refund", ref: x.ref, order_no: no });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { toast.error(j.error || "ผูกไม่สำเร็จ"); return; }
    toast.action(j.found_order === false ? `ผูกแล้ว แต่ไม่พบออเดอร์ ${no} ในระบบ — เปิดใบรอของไว้ให้` : `ผูกคำขอ ${x.ref} กับ ${no} แล้ว — อยู่ในรายการรอของกลับ`, "ย้อนกลับ", async () => {
      const u = j.created
        ? await jpost({ action: "undo", case_id: j.case_id, created: true })
        : await jpost({ action: "undo", case_id: j.case_id, before: { status: "waiting", ...j.before } });
      if (u.ok) { toast.success("ย้อนแล้ว"); void load(); onLinked(); } else toast.error("ย้อนกลับไม่สำเร็จ");
    }, { ms: 10_000 });
    void load(); onLinked();
  };

  const columns: MiniColumn<Refund>[] = [
    { key: "ref", header: "เลขคำขอคืนเงิน", width: "minmax(10rem,1fr)", cell: (x) => <span className="font-mono text-xs">{x.ref ?? "ไม่มีเลข"}</span>, sortValue: (x) => x.ref ?? "" },
    { key: "shop", header: "ร้าน", width: "minmax(8rem,1fr)", cell: (x) => <span className="text-xs text-slate-600">{x.shop ?? "Shopee"}</span> },
    { key: "at", header: "เมลมาเมื่อ", width: "8rem", cell: (x) => <span className="text-xs text-slate-500">{when(x.received_at)}</span>, sortValue: (x) => x.received_at ?? "" },
    { key: "act", header: "", width: "8rem", align: "right", cell: (x) => <button type="button" onClick={() => void link(x)} className="rounded-lg border border-sky-300 px-2 py-1 text-xs text-sky-800"><Icon name="link" /> ผูกออเดอร์</button> },
  ];
  if (error) return <ErrorState title={error} onRetry={() => void load()} />;
  if (!rows) return <LoadingState />;
  return (
    <div className="space-y-2">
      <p className="text-xs text-slate-500">
        ใช้เฉพาะร้านที่ยังไม่ต่อ Shopee API (ตอนนี้ = IG International) · ร้านที่ต่อ API แล้วดูการคืนจากสถานะออเดอร์ในแท็บ "ออเดอร์ยกเลิก/คืน" · เมลบอกแค่ "เลขคำขอ" 15 ตัว ไม่บอกเลขออเดอร์ — ที่เหลือ {rows.length} คำขอ กด "ผูกออเดอร์" แล้วใส่เลขออเดอร์
      </p>
      <MiniTable<Refund> rows={rows} columns={columns} rowKey={(x) => x.id} searchText={(x) => `${x.ref ?? ""} ${x.shop ?? ""}`} searchPlaceholder="ค้นเลขคำขอ" countUnit="คำขอ" emptyText="ผูกครบแล้ว ไม่มีคำขอค้าง" />
    </div>
  );
}

const ymd = (d: Date) => new Date(d.getTime() + 7 * 3600_000).toISOString().slice(0, 10);

export function ReturnReportView() {
  const [from, setFrom] = useState(() => ymd(new Date(Date.now() - 90 * 86_400_000)));
  const [to, setTo] = useState(() => ymd(new Date()));
  const [rep, setRep] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let off = false;
    setRep(null); setError(null);
    apiFetch(`/api/order-ops/returns?report=1&from=${from}&to=${to}`).then((r) => r.json().then((j) => ({ ok: r.ok, j }))).then(({ ok, j }) => {
      if (off) return;
      if (!ok) setError(j.error || "โหลดไม่สำเร็จ"); else setRep(j.report);
    }).catch(() => { if (!off) setError("เน็ตหลุด — โหลดไม่สำเร็จ"); });
    return () => { off = true; };
  }, [from, to]);
  const maxReason = useMemo(() => Math.max(1, ...(rep?.byReason.map((r) => r.count) ?? [1])), [rep]);

  type SkuRow = Report["bySku"][number];
  const columns: MiniColumn<SkuRow>[] = [
    { key: "img", header: "", width: "3rem", cell: (x) => <HoverImage url={r2ImageUrl(x.image_key, 160)} size={32} rounded="rounded-md" /> },
    { key: "sku", header: "สินค้า", width: "minmax(12rem,2fr)", cell: (x) => <div className="min-w-0"><div className="font-mono text-xs">{x.sku_code ?? "-"}</div><div className="truncate text-[11px] text-slate-500">{x.name ?? ""}</div></div>, sortValue: (x) => x.sku_code ?? "" },
    { key: "orders", header: "ถูกคืน (ออเดอร์)", width: "7rem", align: "right", cell: (x) => <b className="font-medium">{x.orders}</b>, sortValue: (x) => x.orders },
    { key: "pieces", header: "ได้คืน (ชิ้น)", width: "6rem", align: "right", cell: (x) => x.pieces, sortValue: (x) => x.pieces },
    { key: "damaged", header: "เสียหาย", width: "5.5rem", align: "right", cell: (x) => <span className={x.damaged ? "text-red-700" : "text-slate-400"}>{x.damaged}</span>, sortValue: (x) => x.damaged },
    { key: "missing", header: "ขาด", width: "4.5rem", align: "right", cell: (x) => <span className={x.missing ? "text-amber-700" : "text-slate-400"}>{x.missing}</span>, sortValue: (x) => x.missing },
  ];
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-slate-500">ช่วง</span>
        <DateInput value={from} onChange={(v) => v && setFrom(v)} className="w-36" />
        <span className="text-slate-400">ถึง</span>
        <DateInput value={to} onChange={(v) => v && setTo(v)} className="w-36" />
        <span className="text-xs text-slate-400">นับใบที่รับคืนแล้ว (ไม่นับใบที่ยังรอ/ไม่มีของกลับ)</span>
      </div>
      {error ? <ErrorState title={error} /> : !rep ? <LoadingState /> : (
        <>
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
            {[["ใบรับคืน", rep.cases], ["ชิ้นที่ได้คืน", rep.pieces], ["เสียหาย", rep.damaged], ["ขาด", rep.missing]].map(([l, v]) => (
              <div key={String(l)} className="rounded-xl bg-slate-100 p-3"><div className="text-xs text-slate-500">{l}</div><div className="text-xl font-semibold text-slate-900">{Number(v).toLocaleString()}</div></div>
            ))}
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="mb-2 text-sm font-medium text-slate-800">เหตุผลที่คืน</div>
              {rep.byReason.length ? rep.byReason.map((r) => (
                <div key={r.reason} className="mb-1.5">
                  <div className="flex justify-between text-xs"><span className="text-slate-700">{r.reason}</span><span className="text-slate-500">{r.count}</span></div>
                  <div className="h-1.5 rounded bg-slate-100"><div className="h-1.5 rounded bg-sky-500" style={{ width: `${Math.round((r.count / maxReason) * 100)}%` }} /></div>
                </div>
              )) : <div className="text-xs text-slate-400">ยังไม่มีข้อมูล — เลือกเหตุผลตอนรับคืนเพื่อให้รายงานนี้ใช้ได้</div>}
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="mb-2 text-sm font-medium text-slate-800">แยกตามร้าน</div>
              {rep.byPlatform.length ? rep.byPlatform.map((p) => (
                <div key={p.platform} className="flex justify-between border-b border-slate-100 py-1 text-xs last:border-0"><span>{p.platform}</span><b className="font-medium">{p.count}</b></div>
              )) : <div className="text-xs text-slate-400">ยังไม่มีข้อมูล</div>}
            </div>
          </div>
          <MiniTable<SkuRow> rows={rep.bySku} columns={columns} rowKey={(x) => x.key} searchText={(x) => `${x.sku_code ?? ""} ${x.name ?? ""}`} title="สินค้าที่ถูกคืนบ่อย" countUnit="รายการ" emptyText="ยังไม่มีของคืนในช่วงนี้" />
        </>
      )}
    </div>
  );
}

export function AlertDaysModal({ open, current, onClose, onSaved }: { open: boolean; current: number; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [days, setDays] = useState(String(current));
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (open) setDays(String(current)); }, [open, current]);
  const save = async () => {
    const n = Math.round(Number(days));
    if (!Number.isFinite(n) || n < 1 || n > 90) { toast.error("ใส่ 1–90 วัน"); return; }
    setSaving(true);
    try {
      const r = await jpost({ action: "settings", alert_days: n });
      if (!r.ok) { toast.error("บันทึกไม่สำเร็จ"); return; }
      toast.action(`ตั้งเตือนเมื่อเกิน ${n} วันแล้ว`, "ย้อนกลับ", async () => { await jpost({ action: "settings", alert_days: current }); onSaved(); }, { ms: 8000 });
      onSaved(); onClose();
    } finally { setSaving(false); }
  };
  return (
    <ERPModal open={open} onClose={onClose} title="เตือนของยังไม่กลับ" size="sm"
      footer={<><button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm">ยกเลิก</button><button type="button" onClick={() => void save()} disabled={saving} className="rounded-lg bg-slate-900 px-3 py-1.5 text-sm text-white disabled:opacity-50">บันทึก</button></>}>
      <label className="block text-sm text-slate-700">
        ขึ้นป้ายแดงเมื่อของยังไม่กลับเกิน
        <div className="mt-1 flex items-center gap-2"><input type="number" min={1} max={90} value={days} onChange={(e) => setDays(e.target.value)} className="w-24 rounded-lg border border-slate-300 px-3 py-2" /> วัน</div>
      </label>
      <p className="mt-2 text-xs text-slate-500">นับจากวันที่ร้านแจ้งยกเลิก/คืน · ใช้กับทุกคนที่เปิดหน้านี้</p>
    </ERPModal>
  );
}
