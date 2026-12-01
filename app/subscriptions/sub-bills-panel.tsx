"use client";

/**
 * แผง "บิล · ประวัติการจ่าย" ของ subscription 1 รายการ
 * ใช้ร่วม: คอลัมน์ขวาในฟอร์มแก้ไข (มือถือ = แท็บ "บิล") + ป๊อปอัปใบเสร็จ (ปุ่ม 🧾 ในตาราง)
 *
 * - สรุปยอดจ่ายปีนี้ + เทียบราคาที่ตั้ง · แถว "เดือนที่ยังไม่มีบิล" (กติกาเดียวกับพาเนลบิลขาด) แนบ/ดึงจากเมล/ข้ามได้ในแถว
 * - แนบบิล: กดเลือก หรือลากไฟล์มาวางบนแผง → PDF อ่านเดือน/ยอดให้เอง (ฟรี) → ยืนยันเดือนแล้วแนบ
 * - เตือนในแถว: บิลอาจซ้ำ (ชื่อไฟล์เดียวกัน) · ยอดไม่ตรงราคาที่ตั้ง
 * - แก้บิล = InvoiceEditModal · ลบ = ย้อนกลับได้ (ปุ่มย้อนกลับในแจ้งเตือนมุมจอ · ลบจริงเมื่อหมดเวลา)
 * กติกา: lib/subscription-bills.ts
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { FileTypeIcon } from "@/components/file-type-icon";
import { useToast, UNDO_MS } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { canSearchMail, openGmailSearch } from "@/lib/gmail-search";
import {
  CYCLE_LABEL, fmtBaht, fmtCost, INVOICE_ACCEPT_ATTR, invoiceFileKind,
  type Currency, type SubInvoice, type SubSettings, type Subscription,
} from "@/lib/subscriptions";
import {
  bangkokToday, billAmountMismatch, billYearSummary, expectsMonthlyBills, findDuplicateBills, fmtBillMonth, missingBillMonths, ymKey,
} from "@/lib/subscription-bills";
import { InvoiceEditModal } from "./invoice-edit-modal";
import { MailBillsModal, type MailBillsTarget } from "./mail-bills-modal";
import { useGmailConnections } from "./use-gmail-connections";

// ลบแบบย้อนกลับได้: รอจนปุ่ม "ย้อนกลับ" หมดเวลาแล้วค่อยลบจริง (ตัวจับเวลาอยู่ระดับโมดูล — ปิดฟอร์มแล้วยังลบตามเวลา
// ส่วนปิดเบราว์เซอร์ก่อนหมดเวลา = ยังไม่ลบ ปลอดภัยฝั่งไม่หาย)
const pendingDeletes = new Map<string, ReturnType<typeof setTimeout>>();

type Pending = { file: File; month: string; amount: number | null; currency: string | null; detecting: boolean; unreadable: boolean };

const shortDate = (iso: string | null | undefined) => {
  if (!iso) return "";
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("th-TH", { day: "numeric", month: "short" });
};
const extOf = (name: string) => (/\.([a-z0-9]+)$/i.exec(name)?.[1] ?? "").toLowerCase();

export function SubBillsPanel({ sub, canEdit, settings, onSummary, className = "" }: {
  sub: Subscription;
  canEdit: boolean;
  /** อัตราแลกเงิน — ส่งมา = สรุปยอดเป็นบาทด้วย */
  settings?: SubSettings | null;
  /** แจ้งจำนวนบิล/เดือนที่ขาด (ไว้โชว์บนแท็บ "บิล" ในมือถือ) */
  onSummary?: (s: { count: number; missing: number }) => void;
  className?: string;
}) {
  const toast = useToast();
  const [invoices, setInvoices] = useState<SubInvoice[]>([]);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [uploading, setUploading] = useState<string | null>(null); // เดือนที่กำลังแนบ ("__pending" = กล่องยืนยัน)
  const [editInv, setEditInv] = useState<SubInvoice | null>(null);
  const [mailTarget, setMailTarget] = useState<MailBillsTarget | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const lockedMonthRef = useRef<string | null>(null); // กดแนบจากแถวเดือนที่ขาด = เดือนล็อกตามแถว
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const { gmail, isConnected } = useGmailConnections(canEdit);

  const load = useCallback(async () => {
    setLoading(true); setLoadErr(null);
    try {
      const res = await apiFetch(`/api/subscriptions/${sub.id}/invoices`);
      const j = await res.json();
      if (j.error) throw new Error(j.error);
      if (!mounted.current) return;
      setInvoices(((j.data ?? []) as SubInvoice[]).filter((i) => !pendingDeletes.has(i.id)));
      setSkipped((j.skipped ?? []) as string[]);
    } catch (e) {
      if (mounted.current) setLoadErr(e instanceof Error ? e.message : "โหลดบิลไม่สำเร็จ");
    } finally { if (mounted.current) setLoading(false); }
  }, [sub.id]);
  useEffect(() => { setInvoices([]); setPending(null); void load(); }, [load]);

  const today = bangkokToday();
  const curMonth = ymKey(today.y, today.m);
  const missing = useMemo(
    () => (expectsMonthlyBills(sub) ? missingBillMonths(sub.billing_date, invoices.map((i) => i.month), skipped) : []),
    [sub, invoices, skipped],
  );
  const dups = useMemo(() => findDuplicateBills(invoices), [invoices]);
  const summary = useMemo(() => billYearSummary(invoices, sub, today.y, settings), [invoices, sub, today.y, settings]);
  const latest = invoices[0];

  useEffect(() => { onSummary?.({ count: invoices.length, missing: missing.length }); }, [invoices.length, missing.length, onSummary]);

  // ── แนบบิล ──
  const attach = useCallback(async (file: File, month: string): Promise<boolean> => {
    setUploading(month);
    try {
      const fd = new FormData(); fd.append("file", file); fd.append("month", month);
      const res = await apiFetch(`/api/subscriptions/${sub.id}/invoices`, { method: "POST", body: fd });
      const j = await res.json();
      if (j.error) throw new Error(j.error);
      toast.success(`แนบบิล ${fmtBillMonth(month)} แล้ว`);
      setInvoices((prev) => [j.data as SubInvoice, ...prev].sort((a, b) => b.month.localeCompare(a.month)));
      return true;
    } catch (e) { toast.error(e instanceof Error ? e.message : "แนบบิลไม่สำเร็จ"); return false; }
    finally { setUploading(null); }
  }, [sub.id, toast]);

  /** ได้ไฟล์มา (เลือก/ลากวาง) → เดือนล็อก = แนบเลย · ไม่ล็อก = อ่านเดือน/ยอดจาก PDF แล้วให้ยืนยันก่อน */
  const takeFile = useCallback(async (file: File) => {
    const kind = invoiceFileKind(file.name, file.type);
    if (!kind) { toast.warning("รองรับเฉพาะไฟล์ PDF หรือรูปภาพ"); return; }
    const locked = lockedMonthRef.current;
    lockedMonthRef.current = null;
    if (locked) { await attach(file, locked); return; }
    const guess = missing[0] ?? curMonth;
    setPending({ file, month: guess, amount: null, currency: null, detecting: kind === "pdf", unreadable: kind === "image" });
    if (kind !== "pdf") return;
    try {
      const fd = new FormData(); fd.append("file", file);
      const res = await apiFetch("/api/subscriptions/parse-invoice", { method: "POST", body: fd });
      const j = await res.json();
      setPending((p) => (p && p.file === file ? { ...p, detecting: false, month: j.month || p.month, amount: j.amount ?? null, currency: j.currency ?? null, unreadable: !j.hasText } : p));
    } catch { setPending((p) => (p && p.file === file ? { ...p, detecting: false } : p)); }
  }, [attach, curMonth, missing, toast]);

  const pickFile = (lockMonth?: string) => { lockedMonthRef.current = lockMonth ?? null; fileRef.current?.click(); };

  const confirmPending = async () => {
    if (!pending) return;
    if (!/^\d{4}-\d{2}$/.test(pending.month)) { toast.warning("เลือกเดือนของบิลก่อน"); return; }
    if (await attach(pending.file, pending.month)) setPending(null);
  };

  // ── เมล ──
  const pullFromMail = (month: string) => {
    if (!gmail?.configured) { toast.warning("ผู้ดูแลยังไม่ได้ตั้งค่าการเชื่อม Gmail"); return; }
    if (!canSearchMail(sub)) { toast.warning("รายการนี้ยังไม่ได้ใส่อีเมลบัญชี"); return; }
    if (!isConnected(sub.account_email)) { toast.warning(`ยังไม่ได้เชื่อม Gmail ของ ${sub.account_email} — ไปที่ปุ่ม 🖥️ โปรไฟล์ Chrome แล้วกด "เชื่อม Gmail"`); return; }
    setMailTarget({ subscription_id: sub.id, name: sub.name, month, account_email: sub.account_email, invoice_url: sub.invoice_url });
  };
  const searchMail = (month?: string) => {
    if (!openGmailSearch(sub, month)) toast.warning("รายการนี้ยังไม่ได้ใส่อีเมลบัญชี — ใส่ก่อนถึงจะค้นในเมลได้");
  };

  // ── ข้ามเดือน (ย้อนกลับได้) ──
  const skipMonth = async (month: string) => {
    const post = (action: "skip" | "unskip") => apiFetch("/api/subscriptions/missing-invoices", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ subscription_id: sub.id, month, action }),
    }).then((r) => r.json()).then((j) => { if (j.error) throw new Error(j.error); });
    try {
      await post("skip");
      setSkipped((s) => [...s, month]);
      toast.undo(`ข้ามบิล ${fmtBillMonth(month)} แล้ว (เดือนนี้ไม่มีบิล)`, async () => {
        await post("unskip");
        if (mounted.current) setSkipped((s) => s.filter((m) => m !== month));
      });
    } catch (e) { toast.error(e instanceof Error ? e.message : "ทำรายการไม่สำเร็จ"); }
  };

  // ── ลบบิล (ย้อนกลับได้) ──
  const removeBill = (inv: SubInvoice) => {
    setInvoices((prev) => prev.filter((i) => i.id !== inv.id));
    const timer = setTimeout(async () => {
      pendingDeletes.delete(inv.id);
      try {
        const res = await apiFetch(`/api/subscriptions/${sub.id}/invoices/${inv.id}`, { method: "DELETE" });
        const j = await res.json();
        if (j.error) throw new Error(j.error);
      } catch (e) {
        toast.error(`ลบบิล ${fmtBillMonth(inv.month)} ไม่สำเร็จ`, { details: e });
        if (mounted.current) void load();
      }
    }, UNDO_MS + 400);
    pendingDeletes.set(inv.id, timer);
    toast.undo(`ลบบิล ${fmtBillMonth(inv.month)} แล้ว`, () => {
      const t = pendingDeletes.get(inv.id);
      if (!t) return; // หมดเวลา ลบไปแล้ว
      clearTimeout(t); pendingDeletes.delete(inv.id);
      if (mounted.current) setInvoices((prev) => [...prev, inv].sort((a, b) => b.month.localeCompare(a.month)));
    });
  };

  const onDrop = (e: React.DragEvent) => {
    if (!canEdit) return;
    e.preventDefault(); setDragOver(false);
    const f = e.dataTransfer.files?.[0];
    if (f) { lockedMonthRef.current = null; void takeFile(f); }
  };

  const mailOk = !!gmail?.configured && isConnected(sub.account_email);
  const amountText = (inv: SubInvoice) => (inv.amount == null ? "—" : fmtCost(Number(inv.amount), ((inv.currency || sub.currency) as Currency)));
  const latestMismatch = latest ? billAmountMismatch(latest, sub) : false;

  return (
    <div className={`relative rounded-xl border border-slate-200 bg-white p-3 space-y-2.5 ${className}`}
      onDragOver={(e) => { if (canEdit && e.dataTransfer.types.includes("Files")) { e.preventDefault(); setDragOver(true); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragOver(false); }}
      onDrop={onDrop}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold text-slate-700"><Icon value="i:receipt" className="mr-1" />บิล · ประวัติการจ่าย</span>
        <span className="text-[11px] text-slate-400">{invoices.length} บิล</span>
      </div>

      {/* สรุปยอดจ่ายปีนี้ + เทียบราคาที่ตั้ง */}
      {(invoices.length > 0 || missing.length > 0) && (
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-lg bg-slate-50 px-2.5 py-2">
            <div className="text-[10px] text-slate-500">ปี {today.y + 543} จ่ายแล้ว · {summary.count} บิล</div>
            <div className="text-sm font-semibold text-slate-800 tabular-nums">
              {summary.totals.length ? summary.totals.map((t) => fmtCost(t.amount, t.currency)).join(" + ") : "—"}
            </div>
            <div className="text-[10px] text-slate-400 tabular-nums">
              {summary.thb != null && summary.totals.some((t) => t.currency !== "THB") ? `≈ ${fmtBaht(summary.thb)}` : ""}
              {summary.missingAmount ? `${summary.thb != null && summary.totals.some((t) => t.currency !== "THB") ? " · " : ""}ไม่มียอด ${summary.missingAmount} บิล` : ""}
            </div>
          </div>
          <div className="rounded-lg bg-slate-50 px-2.5 py-2">
            <div className="text-[10px] text-slate-500">ราคาที่ตั้ง</div>
            <div className="text-sm font-semibold text-slate-800 tabular-nums">{fmtCost(Number(sub.cost) || 0, sub.currency)}<span className="text-[10px] font-normal text-slate-400"> {CYCLE_LABEL[sub.billing_cycle]}</span></div>
            <div className={`text-[10px] ${!latest ? "text-slate-400" : latestMismatch ? "text-amber-600" : "text-emerald-600"}`}>
              {!latest ? "ยังไม่มีบิล" : latest.amount == null ? "บิลล่าสุดยังไม่มียอด" : latestMismatch ? `บิลล่าสุด ${amountText(latest)} ไม่ตรง` : "ตรงกับบิลล่าสุด"}
            </div>
          </div>
        </div>
      )}

      {/* ปุ่มหลัก */}
      {canEdit && (
        <div className="flex flex-wrap gap-1.5">
          <button type="button" onClick={() => pickFile()} className="h-8 px-2.5 text-xs font-medium bg-indigo-600 text-white rounded-lg hover:bg-indigo-700">
            <Icon value="i:paperclip" className="mr-1" />แนบบิล
          </button>
          <button type="button" onClick={() => pullFromMail(missing[0] ?? curMonth)} title={mailOk ? `ค้นบิล ${fmtBillMonth(missing[0] ?? curMonth)} ในกล่องเมลที่เชื่อมไว้` : "ต้องเชื่อม Gmail ของบัญชีนี้ก่อน"}
            className={`h-8 px-2.5 text-xs rounded-lg border ${mailOk ? "border-indigo-200 text-indigo-700 bg-indigo-50 hover:bg-indigo-100" : "border-slate-200 text-slate-400 hover:bg-slate-50"}`}>
            <Icon value="i:inbox" className="mr-1" />ดึงจากเมล
          </button>
          <button type="button" onClick={() => searchMail(missing[0])} className="h-8 px-2.5 text-xs rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50">
            <Icon value="i:search" className="mr-1" />หาในเมล
          </button>
        </div>
      )}
      {canEdit && !pending && (
        <div className="rounded-lg border border-dashed border-slate-300 px-2 py-1.5 text-center text-[11px] text-slate-400">
          ลากไฟล์บิล (PDF / รูป) มาวางที่แผงนี้ — อ่านเดือน/ยอดให้เอง
        </div>
      )}

      {/* กล่องยืนยันก่อนแนบ (จากปุ่มแนบบิล / ลากวาง) */}
      {pending && (
        <div className="rounded-lg border border-indigo-200 bg-indigo-50/50 p-2.5 space-y-2">
          <div className="flex items-center gap-2 text-xs text-slate-700">
            <FileTypeIcon ext={extOf(pending.file.name)} size={18} />
            <span className="flex-1 min-w-0 truncate" title={pending.file.name}>{pending.file.name}</span>
          </div>
          <div className="text-[11px]">
            {pending.detecting ? <span className="text-slate-400">กำลังอ่านบิล…</span>
              : pending.unreadable ? <span className="text-amber-600">อ่านอัตโนมัติไม่ได้ (รูป/สแกน) — เลือกเดือนเอง · ยอดกด ✎ เติมทีหลังได้</span>
              : pending.amount != null ? <span className="text-emerald-700">อ่านจากบิล: {pending.currency ?? ""} {pending.amount.toLocaleString(undefined, { minimumFractionDigits: 2 })} · เติมเดือนให้แล้ว (แก้ได้)</span>
              : <span className="text-slate-400">ไม่พบยอด/วันที่ในบิล — เลือกเดือนเอง</span>}
          </div>
          <div className="flex items-center gap-1.5">
            <input type="month" value={pending.month} onChange={(e) => setPending({ ...pending, month: e.target.value })} aria-label="เดือนของบิล"
              className="h-8 flex-1 min-w-0 px-2 rounded-md border border-slate-200 text-xs bg-white outline-none focus:border-indigo-400" />
            <button type="button" disabled={!!uploading || pending.detecting} onClick={() => void confirmPending()}
              className="h-8 px-3 text-xs font-medium bg-indigo-600 text-white rounded-md hover:bg-indigo-700 disabled:opacity-50">{uploading ? "กำลังแนบ…" : "แนบ"}</button>
            <button type="button" onClick={() => setPending(null)} className="h-8 px-2.5 text-xs border border-slate-200 rounded-md bg-white hover:bg-slate-50">ยกเลิก</button>
          </div>
          {invoices.some((i) => i.month === pending.month) && <p className="text-[11px] text-amber-600">เดือนนี้มีบิลอยู่แล้ว — แนบเพิ่มได้ (เช่น ใบลดหนี้)</p>}
        </div>
      )}

      {loading && invoices.length === 0 ? (
        <div className="py-6 text-center text-xs text-slate-400">กำลังโหลดบิล…</div>
      ) : loadErr ? (
        <div className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
          {loadErr} <button type="button" onClick={() => void load()} className="ml-1 underline">ลองใหม่</button>
        </div>
      ) : (
        <div className="space-y-1">
          {/* เดือนที่ยังไม่มีบิล */}
          {missing.map((m) => (
            <div key={`miss-${m}`} className="flex items-center gap-1.5 rounded-lg bg-amber-50 border border-amber-100 px-2 py-1.5">
              <span className="flex-1 min-w-0">
                <span className="block text-xs font-medium text-amber-800">{fmtBillMonth(m, true)} · ยังไม่มีบิล</span>
                <span className="block text-[10px] text-amber-600">{sub.billing_date ? `ถึงรอบตัดวันที่ ${Number(String(sub.billing_date).slice(8, 10))} แล้ว` : "ย้อนดู 3 เดือน"}</span>
              </span>
              {canEdit && (
                <>
                  <button type="button" disabled={uploading === m} onClick={() => pickFile(m)} title={`แนบบิล ${fmtBillMonth(m)}`} aria-label={`แนบบิล ${fmtBillMonth(m)}`}
                    className="h-7 w-7 flex items-center justify-center rounded-md border border-amber-200 bg-white text-amber-700 hover:bg-amber-100 disabled:opacity-50">
                    {uploading === m ? "…" : <Icon value="i:paperclip" />}
                  </button>
                  <button type="button" onClick={() => pullFromMail(m)} title={`ดึงบิล ${fmtBillMonth(m)} จากเมล`} aria-label={`ดึงบิล ${fmtBillMonth(m)} จากเมล`}
                    className={`h-7 w-7 flex items-center justify-center rounded-md border bg-white hover:bg-amber-100 ${mailOk ? "border-amber-200 text-amber-700" : "border-slate-200 text-slate-300"}`}>
                    <Icon value="i:inbox" />
                  </button>
                  <button type="button" onClick={() => void skipMonth(m)} title="เดือนนี้ไม่มีบิล (ข้าม)"
                    className="h-7 px-2 rounded-md border border-amber-200 bg-white text-[11px] text-amber-700 hover:bg-amber-100">ข้าม</button>
                </>
              )}
            </div>
          ))}

          {/* บิลที่แนบแล้ว (ใหม่สุดก่อน) */}
          {invoices.map((inv) => {
            const dupWith = dups.get(inv.id);
            const mismatch = billAmountMismatch(inv, sub);
            return (
              <div key={inv.id} className="group flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-slate-50">
                <FileTypeIcon ext={extOf(inv.file_name)} size={20} />
                <span className="flex-1 min-w-0">
                  <span className="block text-xs font-medium text-slate-800">
                    {fmtBillMonth(inv.month, true)}
                    {inv.invoice_date && <span className="font-normal text-slate-400"> · ตัด {shortDate(inv.invoice_date)}</span>}
                  </span>
                  <span className="block text-[10px] text-slate-400 truncate" title={inv.file_name}>{inv.file_name}</span>
                  {(dupWith || mismatch) && (
                    <span className="mt-0.5 flex flex-wrap gap-1">
                      {dupWith && <span className="text-[10px] px-1.5 rounded bg-amber-50 text-amber-700">อาจซ้ำกับ {fmtBillMonth(dupWith, true)}</span>}
                      {mismatch && <span className="text-[10px] px-1.5 rounded bg-amber-50 text-amber-700">ไม่ตรงราคา {fmtCost(Number(sub.cost) || 0, sub.currency)}</span>}
                    </span>
                  )}
                </span>
                <span className="text-xs font-semibold text-slate-700 tabular-nums shrink-0">{amountText(inv)}</span>
                <span className="flex shrink-0 items-center gap-0.5">
                  {inv.url && (
                    <a href={inv.url} target="_blank" rel="noopener noreferrer" title="เปิดดูไฟล์" aria-label="เปิดดูไฟล์"
                      className="h-7 w-7 flex items-center justify-center rounded-md text-slate-400 hover:bg-white hover:text-slate-700"><Icon value="i:external-link" /></a>
                  )}
                  {canEdit && (
                    <>
                      <button type="button" onClick={() => setEditInv(inv)} title="แก้เดือน/ยอด/ไฟล์" aria-label="แก้บิล"
                        className="h-7 w-7 flex items-center justify-center rounded-md text-slate-400 hover:bg-white hover:text-slate-700"><Icon value="i:edit" /></button>
                      <button type="button" onClick={() => removeBill(inv)} title="ลบบิล (ย้อนกลับได้)" aria-label="ลบบิล"
                        className="h-7 w-7 flex items-center justify-center rounded-md text-slate-300 hover:bg-red-50 hover:text-red-500"><Icon value="i:trash" /></button>
                    </>
                  )}
                </span>
              </div>
            );
          })}

          {invoices.length === 0 && missing.length === 0 && (
            <div className="py-6 text-center text-xs text-slate-400">ยังไม่มีบิล{canEdit ? " — กด “แนบบิล” หรือลากไฟล์มาวาง" : ""}</div>
          )}
        </div>
      )}

      {dragOver && (
        <div className="absolute inset-0 rounded-xl border-2 border-dashed border-indigo-400 bg-indigo-50/80 flex items-center justify-center text-sm font-medium text-indigo-700 pointer-events-none">
          วางไฟล์เพื่อแนบบิล
        </div>
      )}

      <input ref={fileRef} type="file" accept={INVOICE_ACCEPT_ATTR} className="hidden"
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void takeFile(f); else lockedMonthRef.current = null; }} />

      <InvoiceEditModal inv={editInv ? { ...editInv, sub_name: sub.name } : null} onClose={() => setEditInv(null)}
        onSaved={() => { setEditInv(null); void load(); }} />
      <MailBillsModal target={mailTarget} monthLabel={(ym) => fmtBillMonth(ym)} onClose={() => setMailTarget(null)}
        onAttached={() => { setMailTarget(null); void load(); }} />
    </div>
  );
}
