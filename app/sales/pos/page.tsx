"use client";

// ============================================================
// 🧾 POS ขายหน้าร้าน/บูธ (/sales/pos) — เจ้าของเลือก 2026-11-30 ข้อ 6 (หน้าร้าน = ออกบูธ/อีเวนต์เป็นครั้งคราว) · สิทธิ์ pos.sell
//   ยิงบาร์โค้ด (เครื่องยิง USB/Bluetooth = useScanGun · กล้อง/พิมพ์ = ScanInput ของกลาง) → บิล → รับเงิน → ปิดบิล
//   ปิดบิล = ใบขาย + ยืนยัน + จัดส่ง (ตัดสต็อกกลางผ่าน workflow ใบขายเดิม) · ราคา = ราคากลาง (อ่านจากระบบใหม่ตอนปิดบิล)
//   บิลที่ยังไม่ปิดจำไว้ในเครื่อง (รีเฟรช/ปิดจอแล้วกลับมาได้) · ยกเลิกบิลที่ปิดแล้ว = คืนสต็อก (ใบกำกับต้องออกใบลดหนี้เอง)
//   API /api/pos · กติกา lib/dealer-portal.ts
// ============================================================
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PlaygroundShell } from "@/components/playground-shell";
import { LoadingState } from "@/components/state-views";
import { useAuth, AccessDenied } from "@/components/auth";
import { useToast } from "@/components/toast";
import { ERPModal } from "@/components/modal";
import { MoneyInput } from "@/components/money-input";
import { Icon } from "@/components/icon";
import { ScanInput } from "@/components/scan-input";
import { useScanGun } from "@/components/scan-input/use-scan-gun";
import { apiFetch } from "@/lib/api";
import { POS_PAYMENTS, addPosLine, cashChange, posTotal, validatePosSale, type PosLine, type PosPayment } from "@/lib/dealer-portal";
import type { PosItem, PosSaleRow } from "@/app/api/pos/route";

type Opt = { id: string; label: string; code?: string; kind?: string; is_default?: boolean };
type Setup = { warehouses: Opt[]; companies: Opt[]; sales: PosSaleRow[] };
type Line = PosLine & { available: number | null; image_url: string | null };
type Draft = { company: string; warehouse: string; event: string; lines: Line[]; discount: string };
const DRAFT_KEY = "erp.posDraft.v1";
const readDraft = (): Partial<Draft> => { try { return JSON.parse(localStorage.getItem(DRAFT_KEY) || "{}") as Partial<Draft>; } catch { return {}; } };
const baht = (v: number | null | undefined) => (v == null ? "-" : `฿${Number(v).toLocaleString("th-TH", { maximumFractionDigits: 2 })}`);
const num = (s: string) => Number(String(s).replace(/,/g, "")) || 0;

export default function PosPage() {
  const { can, permsReady } = useAuth();
  const toast = useToast();
  const mayUse = can("pos.sell");
  const [setup, setSetup] = useState<Setup | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [company, setCompany] = useState("");
  const [warehouse, setWarehouse] = useState("");
  const [event, setEvent] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [discount, setDiscount] = useState("");
  const [payment, setPayment] = useState<PosPayment>("cash");
  const [received, setReceived] = useState("");
  const [busy, setBusy] = useState(false);
  const [looking, setLooking] = useState(false);
  const [done, setDone] = useState<{ bill_no: string | null; total: number; change: number | null } | null>(null);
  const [voiding, setVoiding] = useState<PosSaleRow | null>(null);
  const [voidReason, setVoidReason] = useState("");
  const restored = useRef(false);

  const loadSetup = useCallback(async () => {
    try {
      const r = await apiFetch("/api/pos");
      const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.error || "โหลดไม่สำเร็จ");
      const s = j.data as Setup;
      setSetup(s); setErr(null);
      if (!restored.current) {
        restored.current = true;
        const d = readDraft();
        setCompany(d.company && s.companies.some((c) => c.id === d.company) ? d.company : s.companies.find((c) => c.is_default)?.id ?? s.companies[0]?.id ?? "");
        setWarehouse(d.warehouse && s.warehouses.some((w) => w.id === d.warehouse) ? d.warehouse : s.warehouses.find((w) => w.code === "WH-FG")?.id ?? "");
        setEvent(d.event ?? ""); setLines(d.lines ?? []); setDiscount(d.discount ?? "");
      }
    } catch (e) { setErr(e instanceof Error ? e.message : "โหลดไม่สำเร็จ"); }
  }, []);
  useEffect(() => { if (permsReady && mayUse) void loadSetup(); }, [permsReady, mayUse, loadSetup]);
  useEffect(() => {
    if (!restored.current) return;
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify({ company, warehouse, event, lines, discount })); } catch { /* เครื่องไม่ให้จำ */ }
  }, [company, warehouse, event, lines, discount]);

  const sum = useMemo(() => posTotal(lines, num(discount)), [lines, discount]);
  const change = payment === "cash" ? cashChange(sum.total, received === "" ? null : num(received)) : null;

  const onScan = useCallback(async (code: string) => {
    const c = code.trim();
    if (!c || done) return;
    if (!warehouse) { toast.error("เลือกคลังที่จะตัดสต็อกก่อน"); return; }
    setLooking(true);
    try {
      const r = await apiFetch(`/api/pos?lookup=${encodeURIComponent(c)}&warehouse=${warehouse}`);
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.error) throw new Error(j.error || "ไม่พบสินค้า");
      const it = j.data as PosItem;
      if (it.price === null) throw new Error(`${it.code} ยังไม่มีราคากลาง — ตั้งราคาที่หน้าสินค้าก่อน`);
      setLines((ls) => addPosLine(ls, { sku_id: it.sku_id, code: it.code, name: it.color ? `${it.name} (${it.color})` : it.name, unit_price: it.price!, available: it.available, image_url: it.image_url } as Omit<Line, "qty">) as Line[]);
    } catch (e) { toast.error(e instanceof Error ? e.message : "ไม่พบสินค้า"); }
    finally { setLooking(false); }
  }, [warehouse, done, toast]);
  useScanGun((c) => void onScan(c), { enabled: !voiding && !done });

  const setQty = (i: number, q: number) => setLines((ls) => ls.map((l, k) => (k === i ? { ...l, qty: Math.max(1, Math.min(9999, Math.floor(q) || 1)) } : l)));
  const removeLine = (i: number) => {
    const gone = lines[i];
    setLines((ls) => ls.filter((_, k) => k !== i));
    toast.undo(`เอา ${gone.code} ออกแล้ว`, () => setLines((ls) => [...ls.slice(0, i), gone, ...ls.slice(i)]));
  };
  const clearBill = () => {
    const before = { lines, discount };
    setLines([]); setDiscount(""); setReceived("");
    if (before.lines.length) toast.undo("ล้างบิลแล้ว", () => { setLines(before.lines); setDiscount(before.discount); });
  };

  async function closeBill() {
    const bad = validatePosSale({ lines, payment, total: sum.total, received: payment === "cash" ? num(received) : undefined, warehouseId: warehouse, companyId: company });
    if (bad) { toast.error(bad); return; }
    setBusy(true);
    try {
      const r = await apiFetch("/api/pos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        action: "sell", company_id: company, warehouse_id: warehouse, event_name: event, lines: lines.map((l) => ({ sku_id: l.sku_id, qty: l.qty })),
        bill_discount: num(discount), payment, received: payment === "cash" ? num(received) : null,
      }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.error) throw new Error(j.error || "ปิดบิลไม่สำเร็จ");
      setDone({ bill_no: j.bill_no ?? null, total: j.total, change: j.change ?? null });
      setLines([]); setDiscount(""); setReceived("");
      void loadSetup();
    } catch (e) { toast.error(e instanceof Error ? e.message : "ปิดบิลไม่สำเร็จ"); }
    finally { setBusy(false); }
  }

  async function voidSale() {
    if (!voiding || !voidReason.trim()) return;
    setBusy(true);
    try {
      const r = await apiFetch("/api/pos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "void", id: voiding.id, reason: voidReason }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.error) throw new Error(j.error || "ยกเลิกไม่สำเร็จ");
      toast.success(`ยกเลิกบิล ${voiding.bill_no ?? ""} แล้ว · คืนสต็อก ${j.returned_lines} รายการ — ออกใบลดหนี้ที่หน้าใบลดหนี้ถ้าต้องคืนเงินในทางบัญชี`);
      setVoiding(null); setVoidReason(""); void loadSetup();
    } catch (e) { toast.error(e instanceof Error ? e.message : "ยกเลิกไม่สำเร็จ"); }
    finally { setBusy(false); }
  }

  if (permsReady && !mayUse) return <PlaygroundShell><AccessDenied message="หน้านี้สำหรับคนที่มีสิทธิ์ขายหน้าร้าน (pos.sell)" /></PlaygroundShell>;
  if (!setup) return <PlaygroundShell>{err ? <div className="m-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{err} <button type="button" onClick={() => void loadSetup()} className="ml-2 underline">ลองใหม่</button></div> : <LoadingState />}</PlaygroundShell>;
  const whName = setup.warehouses.find((w) => w.id === warehouse)?.label ?? "-";
  const today = new Date().toDateString();
  const todaySales = setup.sales.filter((s) => new Date(s.created_at).toDateString() === today && !s.voided_at);

  return (
    <PlaygroundShell>
      <div className="mx-auto max-w-6xl space-y-3 p-3 pb-32 md:p-4 lg:pb-4">
        <div className="flex flex-wrap items-end gap-2">
          <h1 className="mr-auto text-xl font-bold text-slate-900">POS ขายหน้าร้าน</h1>
          <label className="text-xs text-slate-600">งาน/บูธ<input value={event} onChange={(e) => setEvent(e.target.value)} maxLength={80} placeholder="งานแฟร์เมืองทอง ธ.ค." className="mt-0.5 block h-9 w-48 rounded-lg border border-slate-200 px-2 text-sm" /></label>
          <label className="text-xs text-slate-600">ตัดสต็อกจาก<select value={warehouse} onChange={(e) => setWarehouse(e.target.value)} className="mt-0.5 block h-9 rounded-lg border border-slate-200 px-2 text-sm">
            <option value="">— เลือกคลัง —</option>{setup.warehouses.map((w) => <option key={w.id} value={w.id}>{w.label}</option>)}</select></label>
          <label className="text-xs text-slate-600">ออกบิลในนาม<select value={company} onChange={(e) => setCompany(e.target.value)} className="mt-0.5 block h-9 rounded-lg border border-slate-200 px-2 text-sm">
            {setup.companies.map((c) => <option key={c.id} value={c.id}>{c.code ?? c.label}</option>)}</select></label>
        </div>

        {done ? (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-center">
            <div className="text-sm text-emerald-700">ปิดบิลแล้ว {done.bill_no ? `· ${done.bill_no}` : ""}</div>
            <div className="mt-1 text-3xl font-bold text-emerald-800">{baht(done.total)}</div>
            {done.change !== null && <div className="mt-2 text-xl text-emerald-900">ทอน <b>{baht(done.change)}</b></div>}
            <button type="button" autoFocus onClick={() => setDone(null)} className="mt-4 h-12 rounded-xl bg-emerald-700 px-8 text-base font-semibold text-white">บิลใหม่</button>
          </div>
        ) : (
          <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_320px]">
            <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3">
              <ScanInput onScan={(c) => void onScan(c)} paused={looking} placeholder="ยิงบาร์โค้ด หรือพิมพ์รหัสสินค้าแล้วกด Enter" />
              {lines.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500"><Icon name="cart" size="1.6em" /><div className="mt-1">ยิงบาร์โค้ดสินค้าได้เลย — ยิงซ้ำ = เพิ่มจำนวน</div></div>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {lines.map((l, i) => (
                    <li key={`${l.sku_id}-${i}`} className="flex items-center gap-2 py-2">
                      {l.image_url ? <img src={l.image_url} alt="" className="h-11 w-11 shrink-0 rounded object-cover" /> : <div className="h-11 w-11 shrink-0 rounded bg-slate-100" />}
                      <div className="min-w-0 flex-1"><div className="truncate text-sm font-medium">{l.code}</div><div className="truncate text-xs text-slate-500">{l.name} · {baht(l.unit_price)}</div>
                        {l.available !== null && l.qty > l.available && <div className="text-[11px] text-amber-700">ในคลังเหลือ {Math.max(0, l.available)} — ขายได้ แต่สต็อกจะติดลบ</div>}</div>
                      <div className="flex items-center gap-1">
                        <button type="button" aria-label="ลด" onClick={() => setQty(i, l.qty - 1)} className="h-9 w-9 rounded-lg border border-slate-200">−</button>
                        <input inputMode="numeric" value={l.qty} onChange={(e) => setQty(i, Number(e.target.value.replace(/\D/g, "")))} className="h-9 w-12 rounded-lg border border-slate-200 text-center text-sm" />
                        <button type="button" aria-label="เพิ่ม" onClick={() => setQty(i, l.qty + 1)} className="h-9 w-9 rounded-lg border border-slate-200">+</button>
                      </div>
                      <div className="w-20 text-right text-sm tabular-nums">{baht(l.qty * l.unit_price)}</div>
                      <button type="button" aria-label="เอาออก" onClick={() => removeLine(i)} className="h-9 w-8 text-slate-400"><Icon name="delete" /></button>
                    </li>
                  ))}
                </ul>
              )}
              {lines.length > 0 && <div className="flex justify-end"><button type="button" onClick={clearBill} className="h-8 rounded-lg border border-slate-200 px-3 text-xs text-slate-600">ล้างบิล</button></div>}
            </section>

            <aside className="fixed inset-x-0 bottom-0 z-20 space-y-2 border-t border-slate-200 bg-white p-3 shadow-[0_-4px_12px_rgba(0,0,0,0.06)] lg:static lg:rounded-2xl lg:border lg:shadow-none">
              <div className="flex items-baseline justify-between"><span className="text-sm text-slate-500">{sum.items.toLocaleString()} ชิ้น · ยอดรวม</span><span className="text-3xl font-bold tabular-nums text-slate-900">{baht(sum.total)}</span></div>
              <div className="hidden items-center gap-2 text-sm lg:flex"><span className="text-slate-500">ส่วนลดท้ายบิล (บาท)</span><MoneyInput value={discount} onChange={setDiscount} placeholder="0" className="ml-auto h-9 w-28 rounded-lg border border-slate-200 px-2 text-right" /></div>
              <div className="grid grid-cols-4 gap-1.5">
                {POS_PAYMENTS.map((p) => (
                  <button key={p.key} type="button" onClick={() => setPayment(p.key)}
                    className={`h-11 rounded-lg border text-xs ${payment === p.key ? "border-blue-600 bg-blue-50 font-semibold text-blue-700" : "border-slate-200 text-slate-600"}`}>{p.label}</button>
                ))}
              </div>
              {payment === "cash" && (
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 text-sm"><span className="text-slate-500">รับเงินสด</span><MoneyInput value={received} onChange={setReceived} placeholder="0" className="ml-auto h-10 w-32 rounded-lg border border-slate-200 px-2 text-right text-base" /></div>
                  <div className="flex gap-1.5">
                    {[sum.total, 500, 1000].filter((v, i, a) => v > 0 && a.indexOf(v) === i).map((v) => <button key={v} type="button" onClick={() => setReceived(String(v))} className="h-8 flex-1 rounded-lg border border-slate-200 text-xs">{v === sum.total ? "พอดี" : baht(v)}</button>)}
                  </div>
                  {received !== "" && <div className={`text-right text-sm ${change === null ? "text-rose-600" : "text-emerald-700"}`}>{change === null ? "รับเงินยังไม่พอ" : `ทอน ${baht(change)}`}</div>}
                </div>
              )}
              <button type="button" disabled={busy || lines.length === 0} onClick={() => void closeBill()} className="h-12 w-full rounded-xl bg-blue-600 text-base font-semibold text-white disabled:opacity-50">{busy ? "กำลังปิดบิล…" : "รับเงิน + ปิดบิล"}</button>
              <p className="hidden text-[11px] text-slate-500 lg:block">ปิดบิล = ออกใบขายและตัดสต็อกจาก {whName} ทันที</p>
            </aside>
          </div>
        )}

        <section className="rounded-2xl border border-slate-200 bg-white p-3">
          <div className="flex items-center"><h2 className="font-semibold">บิลล่าสุด</h2><span className="ml-2 text-xs text-slate-500">วันนี้ {todaySales.length} บิล · {baht(todaySales.reduce((a, s) => a + s.total, 0))}</span>
            <button type="button" onClick={() => void loadSetup()} className="ml-auto h-8 rounded-lg border border-slate-200 px-2 text-xs"><Icon name="refresh" /></button></div>
          {setup.sales.length === 0 ? <p className="py-4 text-center text-sm text-slate-500">ยังไม่มีบิล</p> : (
            <ul className="mt-2 divide-y divide-slate-100 text-sm">
              {setup.sales.map((s) => (
                <li key={s.id} className={`flex flex-wrap items-center gap-x-3 gap-y-1 py-2 ${s.voided_at ? "opacity-50" : ""}`}>
                  <span className="font-medium">{s.bill_no ?? "-"}</span>
                  <span className="text-xs text-slate-500">{new Date(s.created_at).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
                  {s.event_name && <span className="text-xs text-slate-500">{s.event_name}</span>}
                  <span className="text-xs text-slate-500">{POS_PAYMENTS.find((p) => p.key === s.payment_method)?.label} · {s.item_count} ชิ้น · {s.warehouse}</span>
                  <span className="ml-auto tabular-nums">{baht(s.total)}</span>
                  {s.voided_at ? <span className="text-xs text-rose-600">ยกเลิกแล้ว: {s.void_reason}</span>
                    : <button type="button" onClick={() => { setVoiding(s); setVoidReason(""); }} className="h-8 rounded-lg border border-rose-200 px-2 text-xs text-rose-700">ยกเลิกบิล</button>}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <ERPModal open={!!voiding} onClose={() => setVoiding(null)} title={`ยกเลิกบิล ${voiding?.bill_no ?? ""}`} size="sm"
        footer={<div className="flex justify-end gap-2"><button type="button" onClick={() => setVoiding(null)} className="h-9 rounded-lg border border-slate-200 px-4 text-sm">ไม่ยกเลิก</button>
          <button type="button" disabled={busy || !voidReason.trim()} onClick={() => void voidSale()} className="h-9 rounded-lg bg-rose-600 px-4 text-sm font-medium text-white disabled:opacity-50">ยืนยันยกเลิก + คืนสต็อก</button></div>}>
        <div className="space-y-2 text-sm">
          <p>ยอด {baht(voiding?.total)} · ระบบจะคืนสินค้าทุกรายการกลับเข้าคลัง {voiding?.warehouse ?? ""}</p>
          <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-800">ยกเลิกแล้วย้อนกลับไม่ได้ · ใบขาย/ใบกำกับที่ออกไปแล้วยังอยู่ — ถ้าคืนเงินลูกค้า ให้ออกใบลดหนี้ที่หน้าใบลดหนี้</p>
          <label className="block text-xs text-slate-600">เหตุผล<textarea value={voidReason} onChange={(e) => setVoidReason(e.target.value)} maxLength={300} placeholder="ลูกค้าเปลี่ยนใจ คืนของทันที" className="mt-1 h-16 w-full rounded-lg border border-slate-200 p-2 text-sm" /></label>
        </div>
      </ERPModal>
    </PlaygroundShell>
  );
}
