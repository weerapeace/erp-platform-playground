"use client";

// แท็บ "หลายออเดอร์จาก Excel" ในป๊อปสร้างออเดอร์เอง
//   วาง/ไฟล์ → ตรวจ (แก้ได้ทุกใบ) → สร้างเฉพาะใบที่พร้อม → หน้าผล (แก้ใบที่ค้าง · ยกเลิกชุดที่เพิ่งสร้าง)
// อ่านชีต = lib/order-sheet · ตรวจเลขซ้ำ+เติมที่อยู่ = /api/platform-orders/sheet-check · สร้าง = POST /api/platform-orders ทีละใบ
import { useEffect, useMemo, useRef, useState } from "react";
import { ConfirmDialog } from "@/components/modal";
import { ERPInput, ERPSelect } from "@/components/form";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import { parseTableText } from "@/lib/paste-table";
import { readSheetFile, downloadSheetTemplate } from "@/lib/sheet-file";
import { ORDER_SHEET_HEADERS, ORDER_SHEET_SAMPLE, linesTotal, mergeOrderLines, readOrderSheet } from "@/lib/order-sheet";
import { OPEN_MANUAL_CHANNELS, cleanOrderNo, cleanShipTo, manualChannelLabel, manualChannelOf, manualOrderNo, shipToText, type ShipTo } from "@/lib/order-shipping";
import { OrderLinesEditor, isBlankLine, itemsOf, lineProblemText, lookupSkus, newLine, toFormLine, type FormLine } from "./order-lines-editor";
import { ShipToFields } from "./ship-to-fields";

type Draft = {
  key: number; order_no: string; channel: string; badChannel: string; ship_to: ShipTo; lines: FormLine[];
  cod: boolean; codAmount: string; note: string; conflict: boolean;
  /** เลขที่ระบบออกให้ก่อนส่ง — เน็ตหลุดแล้วกดซ้ำจะไม่ได้ใบซ้ำ */
  autoNo?: string; created?: { id: string; order_no: string }; error?: string;
};
const MAX = 200;
const money = (n: number) => n.toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function OrderSheetTab({ channel, brandId, onDirty, onDone, onClose }: {
  channel: string; brandId: string; onDirty: (dirty: boolean) => void; onDone: () => void; onClose: () => void;
}) {
  const t = useT();
  const toast = useToast();
  const [raw, setRaw] = useState("");
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [taken, setTaken] = useState<Set<string>>(new Set());
  const [unused, setUnused] = useState<string[]>([]);
  const [open, setOpen] = useState<number | null>(null);
  const [busy, setBusy] = useState<"" | "read" | "create" | "cancel">("");
  const [progress, setProgress] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [showResult, setShowResult] = useState(false);
  const [askCancel, setAskCancel] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const lock = useRef(false);   // กดซ้ำเร็ว ๆ ก่อนปุ่มทันปิด

  const pending = drafts.filter((d) => !d.created);
  const created = drafts.filter((d) => d.created);
  useEffect(() => { onDirty(pending.length > 0); }, [pending.length, onDirty]);
  useEffect(() => {
    if (busy !== "create") return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);

  const sameNo = useMemo(() => {
    const n = new Map<string, number>();
    for (const d of drafts) if (d.order_no.trim()) n.set(d.order_no.trim(), (n.get(d.order_no.trim()) ?? 0) + 1);
    return n;
  }, [drafts]);

  const problemOf = (d: Draft): string | null => {
    if (d.conflict) return t("เลขที่เดียวกันแต่ผู้รับไม่ตรงกัน ตรวจแล้วกดยืนยันผู้รับ", "Same order number but different recipients. Check, then confirm the recipient");
    const no = cleanOrderNo(d.order_no);
    if (!no.ok) return no.error;
    if (no.value && taken.has(no.value)) return t(`เลขที่ ${no.value} มีในระบบแล้ว`, `Order ${no.value} already exists`);
    if (no.value && (sameNo.get(no.value) ?? 0) > 1) return t(`เลขที่ ${no.value} ซ้ำกันในชุดนี้`, `Order ${no.value} is used twice in this batch`);
    if (d.badChannel) return t(`ไม่รู้จักช่องทาง "${d.badChannel}"`, `Unknown channel "${d.badChannel}"`);
    const st = cleanShipTo(d.ship_to);
    if (!st.ok) return st.error;
    const lines = d.lines.filter((l) => !isBlankLine(l));
    if (!lines.length) return t("ยังไม่มีสินค้า", "No products yet");
    if (lines.length > 100) return t("สินค้าเกิน 100 แถว", "More than 100 product rows");
    for (const l of lines) { const p = lineProblemText(l); if (p) return p; }
    if (d.cod && d.codAmount !== "" && !(Number(d.codAmount) > 0)) return t("ยอดเก็บเงินปลายทางไม่ถูกต้อง", "COD amount is not valid");
    return null;
  };
  const warnOf = (d: Draft): string | null => {
    if (d.lines.some((l) => !isBlankLine(l) && l.price === "")) return t("มีสินค้าไม่มีราคา จะบันทึกเป็น 0 บาท", "A product has no price and will be saved as 0");
    if (!d.ship_to.subdistrict || !d.ship_to.district) return t("ยังไม่มีตำบลหรืออำเภอ", "Subdistrict or district is empty");
    return null;
  };
  const ready = pending.filter((d) => !problemOf(d));

  const patch = (key: number, p: Partial<Draft>) => setDrafts((ds) => ds.map((d) => (d.key === key ? { ...d, ...p, error: undefined } : d)));

  const build = async (grid: string[][]) => {
    if (lock.current) return;
    lock.current = true; setBusy("read"); setErr(null);
    try {
      const r = readOrderSheet(grid);
      if (r.error === "no_header") throw new Error(t("ไม่พบหัวตาราง คัดลอกแถวหัวตารางมาด้วย หรือใช้แม่แบบ", "No header row found. Copy the header row too, or use the template"));
      if (r.error === "missing_columns") throw new Error(t("ต้องมีคอลัมน์ ชื่อผู้รับ · ที่อยู่ · รหัสสินค้า", "These columns are needed: recipient, address, product code"));
      if (!r.orders.length) throw new Error(t("ไม่พบออเดอร์ในตาราง", "No orders found in the table"));
      if (r.orders.length > MAX) throw new Error(t(`ทำได้ครั้งละไม่เกิน ${MAX} ออเดอร์ (ในตารางมี ${r.orders.length})`, `Up to ${MAX} orders at a time (the table has ${r.orders.length})`));
      const [hits, chk] = await Promise.all([
        lookupSkus(r.orders.flatMap((o) => o.lines.map((l) => l.sku))),
        apiFetch("/api/platform-orders/sheet-check", { method: "POST", body: JSON.stringify({ order_nos: r.orders.map((o) => o.order_no).filter(Boolean), addresses: r.orders.map((o) => o.ship_to) }) })
          .then(async (x) => { const j = (await x.json().catch(() => ({}))) as { taken?: string[]; addresses?: ShipTo[]; error?: string }; if (!x.ok || j.error || !j.addresses) throw new Error(j.error || t("ตรวจข้อมูลไม่สำเร็จ กรุณาลองใหม่", "Check failed. Please try again")); return j; }),
      ]);
      setTaken(new Set(chk.taken ?? []));
      setUnused(r.unused);
      setDrafts(r.orders.map((o, i) => {
        const ch = o.channel ? manualChannelOf(o.channel) : "";
        return {
          key: i, order_no: o.order_no, channel: ch || "", badChannel: o.channel && !ch ? o.channel : "", ship_to: chk.addresses![i] ?? o.ship_to,
          lines: mergeOrderLines(o.lines.map((l) => toFormLine(l, hits))), cod: o.cod !== 0,
          codAmount: o.cod === null ? "?" : typeof o.cod === "number" && o.cod ? String(o.cod) : "", note: o.note, conflict: o.conflict,
        };
      }));
      setOpen(null); setShowResult(false); setRaw("");
    } catch (e) { setErr(e instanceof Error && e.message ? e.message : t("อ่านตารางไม่สำเร็จ", "Could not read the table")); }
    finally { lock.current = false; setBusy(""); }
  };

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    let grid: string[][];
    try { grid = await readSheetFile(f); } catch { setErr(t("อ่านไฟล์ไม่ได้ รองรับ .xlsx และ .csv", "Could not read the file. Use .xlsx or .csv")); return; }
    await build(grid);
  };

  const createOne = async (d: Draft): Promise<Partial<Draft>> => {
    const autoNo = d.order_no.trim() ? undefined : d.autoNo ?? manualOrderNo();
    try {
      const lines = d.lines.filter((l) => !isBlankLine(l));
      const res = await apiFetch("/api/platform-orders", { method: "POST", body: JSON.stringify({
        channel: d.channel || channel, brand_id: brandId, order_no: d.order_no.trim() || autoNo, ship_to: d.ship_to, items: itemsOf(lines),
        cod_amount: d.cod ? Number(d.codAmount || linesTotal(lines)) || 0 : 0, note: d.note,
      }) });
      const j = (await res.json()) as { id?: string; order_no?: string; error?: string };
      if (res.status === 409 && autoNo) return d.autoNo   // เลขอัตโนมัติชน: เคยส่งแล้วเน็ตหลุด = สร้างไปแล้ว · ครั้งแรก = บังเอิญชน ออกเลขใหม่รอบหน้า
        ? { error: t(`รอบก่อนสร้างไปแล้ว (เลขที่ ${autoNo}) ลบออกจากชุดนี้ได้`, `Already created last time (${autoNo}). You can remove it here`), autoNo }
        : { error: t("เลขอัตโนมัติชนกัน กดสร้างอีกครั้ง", "Automatic number clashed. Try again"), autoNo: undefined };
      if (j.error || !j.id) return { error: j.error || t("สร้างไม่สำเร็จ", "Could not create"), autoNo };
      return { created: { id: String(j.id), order_no: String(j.order_no ?? "") }, error: undefined };
    } catch { return { error: t("การเชื่อมต่อหลุด กดสร้างอีกครั้งได้ ระบบกันออเดอร์ซ้ำให้", "Connection lost. You can try again; duplicates are blocked"), autoNo }; }
  };

  const createAll = async () => {
    if (lock.current || !ready.length) return;
    if (!brandId) { setErr(t("เลือกแบรนด์", "Choose a brand")); return; }
    lock.current = true; setBusy("create"); setErr(null); setProgress(0);
    const queue = [...ready];
    const worker = async () => {
      for (let d = queue.shift(); d; d = queue.shift()) {
        const key = d.key, res = await createOne(d);
        setDrafts((ds) => ds.map((x) => (x.key === key ? { ...x, ...res } : x)));
        setProgress((n) => n + 1);
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    lock.current = false; setBusy(""); setOpen(null); setShowResult(true);
    onDone();
  };

  const cancelBatch = async () => {
    if (lock.current) return;
    lock.current = true; setBusy("cancel");
    try {
      const ids = created.map((d) => d.created!.id);
      const j = (await apiFetch("/api/platform-orders", { method: "PATCH", body: JSON.stringify({ ids, status: "cancelled" }) }).then((r) => r.json())) as { error?: string | null; failed?: { id: string; error: string }[] };
      if (j.error) { toast.error(j.error); return; }
      const failed = new Set((j.failed ?? []).map((f) => f.id));
      setDrafts((ds) => ds.filter((d) => !d.created || failed.has(d.created.id)));
      if (failed.size) toast.error(t(`ยกเลิกไม่ได้ ${failed.size} ใบ: ${j.failed![0].error}`, `Could not cancel ${failed.size}: ${j.failed![0].error}`));
      else toast.success(t(`ยกเลิกแล้ว ${ids.length} ออเดอร์`, `Cancelled ${ids.length} orders`));
      onDone();
    } catch { toast.error(t("ยกเลิกไม่สำเร็จ กรุณาลองใหม่", "Could not cancel. Please try again")); }
    finally { lock.current = false; setBusy(""); setAskCancel(false); }
  };

  const btn = "inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50";
  const primary = "inline-flex h-9 items-center justify-center rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50";
  const errBox = err && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{err}</p>;

  if (!drafts.length) return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap gap-2">
        <button type="button" className={btn} onClick={() => void downloadSheetTemplate("แม่แบบหลายออเดอร์.xlsx", "ออเดอร์", [ORDER_SHEET_HEADERS, ...ORDER_SHEET_SAMPLE], [16, 20, 16, 44, 14, 16, 9, 11, 16, 16, 24])}><Icon value="i:download" />{t("ดาวน์โหลดแม่แบบ", "Download template")}</button>
        <button type="button" className={btn} disabled={!!busy} onClick={() => fileRef.current?.click()}><Icon value="i:upload" />{t("เลือกไฟล์ .xlsx / .csv", "Choose .xlsx / .csv file")}</button>
        <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; void onFile(f); }} />
      </div>
      <label className="block"><span className="mb-1 block text-xs text-slate-500">{t("หรือคัดลอกจาก Excel / Google Sheet มาวาง (รวมแถวหัวตาราง)", "Or copy from Excel / Google Sheets and paste here (with the header row)")}</span>
        <textarea value={raw} rows={7} disabled={!!busy} onChange={(e) => setRaw(e.target.value)} placeholder={ORDER_SHEET_HEADERS.join("\t")}
          onPaste={(e) => { const s = e.clipboardData.getData("text/plain"); if (s.includes("\t")) { e.preventDefault(); setRaw(s); void build(parseTableText(s)); } }}
          className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs" /></label>
      <button type="button" className={btn} disabled={!!busy || !raw.trim()} onClick={() => void build(parseTableText(raw))}>{busy === "read" ? t("กำลังตรวจ…", "Checking…") : t("อ่านข้อมูลที่วาง", "Read pasted data")}</button>
      {errBox}
      <ul className="list-disc space-y-1 pl-5 text-xs text-slate-500">
        <li>{t("แถวที่เลขที่ออเดอร์เดียวกัน = ออเดอร์เดียวกัน", "Rows with the same order number become one order")}</li>
        <li>{t("เลขที่ออเดอร์เว้นว่างได้ ระบบออกเลขให้", "Leave the order number blank and the system gives one")}</li>
        <li>{t("ราคาเว้นว่าง = ใช้ราคาขายในระบบ", "Blank price = the selling price in the system")}</li>
        <li>{t("ช่องทางเว้นว่าง = ใช้ช่องทางที่เลือกด้านบน", "Blank channel = the channel chosen above")}</li>
      </ul>
    </div>
  );

  if (showResult) return (
    <div className="space-y-3 text-sm">
      {errBox}
      <p className="text-base font-medium text-slate-900">{t(`สร้างแล้ว ${created.length} ออเดอร์`, `Created ${created.length} orders`)}{pending.length > 0 && <span className="text-amber-700"> · {t(`ค้าง ${pending.length}`, `${pending.length} left`)}</span>}</p>
      {created.length > 0 && <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
        {created.map((d) => <li key={d.key} className="flex items-center gap-2 px-3 py-2"><Icon value="i:check" className="shrink-0 text-emerald-600" /><span className="font-medium">{d.created!.order_no}</span><span className="min-w-0 flex-1 truncate text-slate-500">{d.ship_to.name}</span><span className="shrink-0">฿{money(linesTotal(d.lines))}</span></li>)}
      </ul>}
      {pending.length > 0 && <ul className="divide-y divide-amber-100 rounded-lg border border-amber-200 bg-amber-50">
        {pending.map((d) => <li key={d.key} className="px-3 py-2"><span className="font-medium">{d.order_no || d.ship_to.name || "-"}</span> <span className="text-amber-800">{d.error || problemOf(d) || t("พร้อมสร้าง", "Ready")}</span></li>)}
      </ul>}
      <div className="flex flex-wrap gap-2">
        {pending.length > 0 && <button type="button" className={primary} onClick={() => setShowResult(false)}>{t("แก้ใบที่ค้าง", "Fix the rest")}</button>}
        {pending.length === 0 && <button type="button" className={primary} onClick={onClose}>{t("เสร็จแล้ว", "Done")}</button>}
        {created.length > 0 && <button type="button" className={btn + " text-rose-600"} onClick={() => setAskCancel(true)}>{t("ยกเลิกชุดที่เพิ่งสร้าง", "Cancel this batch")}</button>}
      </div>
      <ConfirmDialog open={askCancel} onClose={() => setAskCancel(false)} onConfirm={() => void cancelBatch()} loading={busy === "cancel"} variant="danger"
        title={t(`ยกเลิก ${created.length} ออเดอร์ที่เพิ่งสร้าง?`, `Cancel the ${created.length} orders just created?`)}
        message={t("ออเดอร์จะเปลี่ยนเป็นสถานะยกเลิก และเลขที่ออเดอร์เดิมจะใช้ซ้ำไม่ได้", "The orders become cancelled, and their order numbers cannot be used again")} confirmText={t("ยกเลิกออเดอร์", "Cancel orders")} cancelText={t("ไม่ยกเลิก", "Keep")} />
    </div>
  );

  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex-1 text-slate-700">{t(`${pending.length} ออเดอร์ · พร้อมสร้าง ${ready.length}`, `${pending.length} orders · ${ready.length} ready`)}{pending.length > ready.length && <span className="text-amber-700"> · {t(`ต้องแก้ ${pending.length - ready.length}`, `${pending.length - ready.length} to fix`)}</span>}</span>
        <button type="button" className={btn} disabled={!!busy} onClick={() => { const before = drafts; setDrafts([]); setErr(null); toast.undo(t("ล้างตารางแล้ว", "Table cleared"), () => setDrafts(before)); }}>{t("เริ่มใหม่", "Start over")}</button>
      </div>
      {unused.length > 0 && <p className="text-xs text-slate-500">{t("คอลัมน์ที่ไม่ได้ใช้", "Columns not used")}: {unused.join(" · ")}</p>}
      <fieldset disabled={busy === "create"} className="space-y-2">
        {pending.map((d) => {
          const bad = problemOf(d), warn = bad ? null : warnOf(d), isOpen = open === d.key;
          return (
            <div key={d.key} className={`rounded-lg border ${bad ? "border-amber-300" : "border-slate-200"}`}>
              <div className="flex items-start gap-2 p-3">
                <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : d.key)} className="min-w-0 flex-1 text-left">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <b className="text-slate-900">{d.order_no || t("ออกเลขให้อัตโนมัติ", "Auto number")}</b>
                    <span className={`rounded-full px-2 py-0.5 text-xs ${bad ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800"}`}>{bad ? t("ต้องแก้", "To fix") : t("พร้อมสร้าง", "Ready")}</span>
                    <span className="text-xs text-slate-500">{manualChannelLabel(d.channel || channel)}</span>
                    <span className="ml-auto font-medium">฿{money(linesTotal(d.lines))}{d.cod && <span className="ml-1 text-xs text-slate-500">COD</span>}</span>
                  </span>
                  <span className="mt-1 block text-slate-700">{d.ship_to.name || "-"} · {d.ship_to.phone || "-"}</span>
                  <span className="block text-xs text-slate-500">{shipToText(d.ship_to) || "-"}</span>
                  <span className="mt-1 block text-xs text-slate-700">{d.lines.map((l) => `${l.sku?.code || l.missing || l.name} ×${l.qty}`).join(" · ")}</span>
                  {(d.error || bad) && <span className="mt-1 block text-xs font-medium text-amber-800">{d.error || bad}</span>}
                  {warn && <span className="mt-1 block text-xs text-amber-700">{warn}</span>}
                </button>
                <button type="button" onClick={() => setOpen(isOpen ? null : d.key)} className="h-8 w-8 rounded-lg text-slate-500 hover:bg-slate-50" aria-label={t("แก้ไข", "Edit")}><Icon value="i:edit" /></button>
                <button type="button" onClick={() => { const before = drafts; setDrafts(drafts.filter((x) => x.key !== d.key)); toast.undo(t("ลบออเดอร์ออกจากชุดแล้ว", "Order removed from the batch"), () => setDrafts(before)); }} className="h-8 w-8 rounded-lg text-slate-400 hover:bg-slate-50 hover:text-rose-600" aria-label={t("ลบ", "Remove")}><Icon value="i:trash" /></button>
              </div>
              {d.conflict && <div className="px-3 pb-3"><button type="button" className={btn} onClick={() => patch(d.key, { conflict: false })}>{t("ผู้รับถูกแล้ว ใช้คนนี้", "Recipient is right, use this one")}</button></div>}
              {isOpen && <div className="space-y-4 border-t border-slate-100 p-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block"><span className="mb-1 block text-xs text-slate-500">{t("เลขที่ออเดอร์ (ว่าง = ระบบออกให้)", "Order number (blank = automatic)")}</span><ERPInput value={d.order_no} onChange={(e) => patch(d.key, { order_no: e.target.value })} /></label>
                  <label className="block"><span className="mb-1 block text-xs text-slate-500">{t("ลูกค้าสั่งทาง", "Ordered through")}</span><ERPSelect value={d.channel || channel} onChange={(e) => patch(d.key, { channel: e.target.value, badChannel: "" })} options={OPEN_MANUAL_CHANNELS.map((c) => ({ value: c.code, label: t(c.label, c.en) }))} /></label>
                </div>
                <ShipToFields value={d.ship_to} onChange={(v) => patch(d.key, { ship_to: v })} />
                <OrderLinesEditor lines={d.lines} onChange={(lines) => patch(d.key, { lines })} />
                <button type="button" className={btn} onClick={() => patch(d.key, { lines: [...d.lines, newLine()] })}><Icon value="i:plus" />{t("เพิ่มสินค้า", "Add product")}</button>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="flex items-center gap-2"><input type="checkbox" checked={d.cod} onChange={(e) => patch(d.key, { cod: e.target.checked, codAmount: "" })} />{t("เก็บเงินปลายทาง", "Cash on delivery")}</label>
                  {d.cod && <ERPInput value={d.codAmount} inputMode="decimal" placeholder={money(linesTotal(d.lines))} aria-label={t("ยอดเก็บเงินปลายทาง", "COD amount")} onChange={(e) => patch(d.key, { codAmount: e.target.value })} />}
                  <label className="block sm:col-span-2"><span className="mb-1 block text-xs text-slate-500">{t("หมายเหตุ", "Note")}</span><ERPInput value={d.note} onChange={(e) => patch(d.key, { note: e.target.value })} /></label>
                </div>
              </div>}
            </div>
          );
        })}
      </fieldset>
      {errBox}
      <div className="sticky -bottom-6 -mx-1 -mb-6 bg-white px-1 pb-6 pt-2">
        <button type="button" className={primary + " w-full"} disabled={!!busy || !ready.length || !brandId} onClick={() => void createAll()}>
          {busy === "create" ? t(`กำลังสร้าง ${progress}…`, `Creating ${progress}…`) : t(`สร้าง ${ready.length} ออเดอร์ที่พร้อม`, `Create ${ready.length} ready orders`)}
        </button>
      </div>
    </div>
  );
}
