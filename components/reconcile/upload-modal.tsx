"use client";
/**
 * ป๊อป "โหลดสเตทเมนต์ใหม่" (ตรวจตามสเตทเมนต์ · สเปกข้อ 6) — ช่องอัปโหลดกลาง: ลากวาง / Ctrl+V / เลือกไฟล์ / เลือกจากคลัง · หลายไฟล์
 *   Excel / CSV → อ่านในเครื่องทันที (lib/reconcile statementRowsFromGrid)
 *   PDF / รูป   → แปลงหน้าเป็นรูปในเครื่อง → AI อ่าน (POST /api/reconcile/read-file · ศูนย์ AI key ai.statement_ocr)
 *   หรือวางตารางจาก Excel
 *   → จับบัญชี (เลขบัญชีในชื่อไฟล์/หัวกระดาษ) + ช่วงวัน → คนตรวจ/แก้ทุกแถว → กล่องยืนยัน → บันทึก (กันบรรทัดซ้ำ) → เริ่มตรวจ
 *   บริษัทมาจากบัญชีที่เลือก (เจ้าของตัดสินข้อ 12.2 — ไม่ถามบริษัทแยก)
 *   ไฟล์ที่โหลดแล้วของบัญชีนี้: ยกเลิกได้ (เก็บไว้ กู้คืนได้)
 * ของกลาง: ERPModal · ConfirmDialog · useFileDrop · UploadProgress · AssetPicker · uploadRecordFile · DateInput · MoneyInput · Icon
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import nextDynamic from "next/dynamic";
import { ERPModal, ConfirmDialog } from "@/components/modal";
import { useFileDrop } from "@/components/file-drop";
import { UploadProgress } from "@/components/upload-progress";
import { uploadRecordFile } from "@/components/record-files";
import { DateInput } from "@/components/date-input";
import { MoneyInput } from "@/components/money-input";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/date";
import { parseTableText } from "@/lib/paste-table";
import { statementRowsFromGrid, checkStatementRows, guessAccountByDigits, ROW_FLAG_LABEL, type StatementRow } from "@/lib/reconcile";
import type { AssetRow } from "@/app/api/assets/shared";
import { accountChipText, baht, companyColor, companyShort, readJson, type BankAccount } from "./shared";
import { bkkToday } from "./period-bar";

const AssetPicker = nextDynamic(() => import("@/components/asset-picker").then((m) => m.AssetPicker), { ssr: false });

type Kind = "csv" | "excel" | "pdf" | "image" | "paste";
type Item = {
  key: string; name: string; kind: Kind; file: File | null; size: number;
  step: "reading" | "review" | "saving" | "saved" | "error";
  rows: StatementRow[]; notes: string[]; error: string; accountId: string;
  result?: { id: string; inserted: number; skipped: number; from: string; to: string };
};
type FileRow = { id: string; file_name: string; file_kind: string; period_from: string | null; period_to: string | null; line_count: number; skipped_count: number; status: string; created_by: string | null; created_at: string };

const MAX_BYTES = 20 * 1024 * 1024;
const MAX_PDF_PAGES = 12;
const AI_BATCH = 3;

const kindOf = (name: string, type: string): Kind | null => {
  const ext = /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase() ?? "";
  if (ext === "csv" || ext === "txt" || type === "text/csv") return "csv";
  if (ext === "xlsx" || ext === "xls") return "excel";
  if (ext === "pdf" || type === "application/pdf") return "pdf";
  if (type.startsWith("image/") || ["jpg", "jpeg", "png", "webp"].includes(ext)) return "image";
  return null;
};

const pad = (n: number) => String(n).padStart(2, "0");
async function excelGrid(f: File): Promise<string[][]> {
  /* eslint-disable @typescript-eslint/no-explicit-any */
  const XLSX: any = await import("xlsx");
  const wb = XLSX.read(await f.arrayBuffer(), { type: "array", cellDates: true });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const data = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "", raw: true }) as unknown[][];
  /* eslint-enable */
  return data.map((r) => (r ?? []).map((c) => (c instanceof Date ? `${c.getFullYear()}-${pad(c.getMonth() + 1)}-${pad(c.getDate())}` : String(c ?? "").trim())));
}

async function canvasJpeg(draw: (ctx: CanvasRenderingContext2D, c: HTMLCanvasElement) => Promise<void> | void, w: number, h: number): Promise<string> {
  const c = document.createElement("canvas");
  c.width = Math.round(w); c.height = Math.round(h);
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("เบราว์เซอร์นี้วาดรูปไม่ได้");
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
  await draw(ctx, c);
  return c.toDataURL("image/jpeg", 0.82);
}

async function imageToJpeg(f: File): Promise<string> {
  const bmp = await createImageBitmap(f);
  const s = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
  return canvasJpeg((ctx) => { ctx.drawImage(bmp, 0, 0, bmp.width * s, bmp.height * s); }, bmp.width * s, bmp.height * s);
}

async function pdfToJpegs(f: File, onPage: (n: number, total: number) => void): Promise<{ images: string[]; truncated: boolean }> {
  const { loadPdfJs } = await import("@/lib/pdf-merge-engine");
  const lib = await loadPdfJs();
  const doc = await lib.getDocument({ data: new Uint8Array(await f.arrayBuffer()) }).promise;
  const total = Math.min(doc.numPages, MAX_PDF_PAGES);
  const images: string[] = [];
  for (let i = 1; i <= total; i++) {
    onPage(i, total);
    const page = await doc.getPage(i);
    const base = page.getViewport({ scale: 1 });
    const scale = Math.min(2, 1700 / Math.max(base.width, base.height));
    const vp = page.getViewport({ scale });
    images.push(await canvasJpeg(async (ctx, canvas) => { await page.render({ canvasContext: ctx, canvas, viewport: vp }).promise; }, vp.width, vp.height));
    page.cleanup();
  }
  const truncated = doc.numPages > MAX_PDF_PAGES;
  await doc.destroy();
  return { images, truncated };
}

export function StatementUploadModal({ open, onClose, accounts, defaultAccountId, onSaved }: {
  open: boolean; onClose: () => void; accounts: BankAccount[]; defaultAccountId: string;
  onSaved: (r: { accountId: string; from: string; to: string }) => void;
}) {
  const toast = useToast();
  const [items, setItems] = useState<Item[]>([]);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ name: string; size: number; label: string; cur: number; total: number } | null>(null);
  const [paste, setPaste] = useState("");
  const [showPaste, setShowPaste] = useState(false);
  const [showLib, setShowLib] = useState(false);
  const [ask, setAsk] = useState<"save" | null>(null);
  const [fileAsk, setFileAsk] = useState<{ f: FileRow; action: "cancel" | "restore" } | null>(null);
  const [files, setFiles] = useState<FileRow[]>([]);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const today = bkkToday();

  const patch = (key: string, p: Partial<Item>) => setItems((l) => l.map((x) => (x.key === key ? { ...x, ...p } : x)));
  const active = items.find((x) => x.key === activeKey) ?? null;
  const reading = items.some((x) => x.step === "reading" || x.step === "saving");

  const filesAccount = active?.accountId || defaultAccountId;
  const loadFiles = useCallback(async (acc: string) => {
    if (!acc) { setFiles([]); return; }
    const res = await apiFetch(`/api/reconcile/statements?account_id=${acc}`);
    const j = await readJson(res);
    setFiles(res.ok ? ((j.data ?? []) as FileRow[]) : []);
  }, []);
  useEffect(() => { if (open) loadFiles(filesAccount); }, [open, filesAccount, loadFiles]);

  const guessAcc = (text: string) => guessAccountByDigits(text, accounts) ?? defaultAccountId;

  const aiRead = async (images: string[], name: string, size: number): Promise<{ rows: StatementRow[]; notes: string[]; accountNo: string }> => {
    const rows: StatementRow[] = []; const notes: string[] = []; let accountNo = "";
    for (let i = 0; i < images.length; i += AI_BATCH) {
      setProgress({ name, size, label: `AI กำลังอ่านหน้า ${i + 1}–${Math.min(i + AI_BATCH, images.length)}`, cur: Math.min(i + AI_BATCH, images.length), total: images.length });
      const res = await apiFetch("/api/reconcile/read-file", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ images: images.slice(i, i + AI_BATCH), first_page: i + 1 }) });
      const j = await readJson(res);
      if (!res.ok || (j.error && !((j.rows as unknown[]) ?? []).length)) throw new Error(String(j.error || "AI อ่านไม่สำเร็จ"));
      rows.push(...((j.rows ?? []) as StatementRow[]));
      notes.push(...((j.notes ?? []) as string[]));
      if (!accountNo && j.account_no) accountNo = String(j.account_no);
    }
    return { rows, notes, accountNo };
  };

  const readOne = async (it: Item) => {
    try {
      const f = it.file!;
      let rows: StatementRow[] = []; const notes: string[] = []; let acctText = it.name;
      if (it.kind === "csv" || it.kind === "excel") {
        setProgress({ name: it.name, size: it.size, label: "กำลังอ่านไฟล์", cur: 1, total: 1 });
        const grid = it.kind === "csv" ? parseTableText(await f.text()) : await excelGrid(f);
        const r = statementRowsFromGrid(grid);
        rows = r.rows;
        acctText += " " + grid.slice(0, 15).flat().join(" ");
        if (!r.mapped) notes.push("ไม่เจอหัวตาราง — อ่านตามลำดับคอลัมน์ วันที่ | รายการ | เงินเข้า | เงินออก | คงเหลือ (ตรวจให้ดี)");
        if (r.bad) notes.push(`ข้าม ${r.bad} แถวที่ไม่ใช่รายการ (หัวกระดาษ/ยอดรวม/อ่านวันที่ไม่ได้)`);
      } else {
        let images: string[] = [];
        if (it.kind === "pdf") {
          const p = await pdfToJpegs(f, (n, total) => setProgress({ name: it.name, size: it.size, label: `กำลังเปิดหน้า ${n}/${total}`, cur: n, total }));
          images = p.images;
          if (p.truncated) notes.push(`ไฟล์ยาวเกิน ${MAX_PDF_PAGES} หน้า — อ่านเฉพาะ ${MAX_PDF_PAGES} หน้าแรก (แบ่งไฟล์แล้วโหลดส่วนที่เหลือ)`);
        } else images = [await imageToJpeg(f)];
        const r = await aiRead(images, it.name, it.size);
        rows = r.rows; notes.push(...r.notes); acctText += " " + r.accountNo;
        notes.unshift("อ่านด้วย AI — ตรวจวันที่และยอดเงินทุกแถวก่อนบันทึก");
      }
      if (!rows.length) { patch(it.key, { step: "error", error: "ไม่เจอบรรทัดรายการในไฟล์นี้", notes }); return; }
      patch(it.key, { step: "review", rows, notes, accountId: guessAcc(acctText) });
      setActiveKey((k) => k ?? it.key);
    } catch (e) { patch(it.key, { step: "error", error: (e as Error).message || "อ่านไฟล์ไม่สำเร็จ" }); }
    finally { setProgress(null); }
  };

  const addFiles = async (list: File[]) => {
    const fresh: Item[] = [];
    for (const [i, f] of list.entries()) {
      const kind = kindOf(f.name, f.type);
      const base = { key: `${Date.now()}-${i}-${f.name}`, name: f.name, file: f, size: f.size, rows: [], notes: [], error: "", accountId: defaultAccountId };
      if (!kind) { fresh.push({ ...base, kind: "csv", step: "error", error: "รับเฉพาะ PDF / Excel / CSV / รูป" }); continue; }
      if (f.size > MAX_BYTES) { fresh.push({ ...base, kind, step: "error", error: "ไฟล์ใหญ่เกิน 20 MB" }); continue; }
      fresh.push({ ...base, kind, step: "reading" });
    }
    setItems((l) => [...l, ...fresh]);
    for (const it of fresh) if (it.step === "reading") await readOne(it);
  };

  const drop = useFileDrop((fs) => { void addFiles(fs); }, { disabled: reading });

  const fromLibrary = async (assets: AssetRow[]) => {
    setShowLib(false);
    const got: File[] = [];
    for (const a of assets) {
      try {
        const res = await fetch(a.url);
        if (!res.ok) throw new Error();
        const blob = await res.blob();
        got.push(new File([blob], a.file_name || a.title || "statement", { type: a.content_type || blob.type }));
      } catch { toast.error(`เปิดไฟล์ ${a.file_name || a.title} จากคลังไม่ได้`); }
    }
    if (got.length) void addFiles(got);
  };

  const addPaste = () => {
    const r = statementRowsFromGrid(parseTableText(paste));
    if (!r.rows.length) { toast.warning("อ่านตารางที่วางไม่ได้ — ต้องมีคอลัมน์วันที่และยอดเงิน"); return; }
    const key = `paste-${Date.now()}`;
    setItems((l) => [...l, { key, name: `วางตาราง ${formatDateTime(new Date().toISOString())}`, kind: "paste", file: null, size: 0, step: "review", rows: r.rows, notes: r.bad ? [`ข้าม ${r.bad} แถวที่อ่านไม่ได้`] : [], error: "", accountId: defaultAccountId }]);
    setActiveKey(key); setPaste(""); setShowPaste(false);
  };

  const editRow = (i: number, p: Partial<StatementRow>) => active && patch(active.key, { rows: active.rows.map((r, j) => (j === i ? { ...r, ...p } : r)) });
  const dropRow = (i: number) => active && patch(active.key, { rows: active.rows.filter((_, j) => j !== i) });

  const flags = useMemo(() => (active ? checkStatementRows(active.rows, today) : []), [active, today]);
  const totals = useMemo(() => {
    const rows = active?.rows ?? [];
    const dates = rows.map((r) => r.date).filter(Boolean).sort();
    return { in: rows.reduce((s, r) => s + r.money_in, 0), out: rows.reduce((s, r) => s + r.money_out, 0), from: dates[0] ?? "", to: dates[dates.length - 1] ?? "" };
  }, [active]);
  const activeAcc = accounts.find((a) => a.id === active?.accountId);

  const save = async () => {
    const it = active; if (!it) return;
    setAsk(null); setBusy(true); patch(it.key, { step: "saving" });
    try {
      const res = await apiFetch("/api/reconcile/statements", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ account_id: it.accountId, file_name: it.name, file_kind: it.kind, rows: it.rows }) });
      const j = await readJson(res);
      if (!res.ok || j.error) throw new Error(String(j.error || "บันทึกไม่สำเร็จ"));
      const result = { id: String(j.id), inserted: Number(j.inserted ?? 0), skipped: Number(j.skipped ?? 0), from: String(j.from ?? ""), to: String(j.to ?? "") };
      // เก็บไฟล์ต้นฉบับเข้าไฟล์แนบกลาง (พลาด = บรรทัดยังอยู่ครบ แค่ไม่มีไฟล์ให้เปิดดู)
      if (it.file) {
        try {
          setProgress({ name: it.name, size: it.size, label: "กำลังเก็บไฟล์ต้นฉบับ", cur: 1, total: 1 });
          const up = await uploadRecordFile({ entityType: "statement_files", entityId: result.id, file: it.file });
          if (up.id) await apiFetch("/api/reconcile/statements", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: result.id, record_file_id: up.id }) });
        } catch { toast.warning("บันทึกรายการแล้ว แต่เก็บไฟล์ต้นฉบับไม่สำเร็จ"); }
        finally { setProgress(null); }
      }
      patch(it.key, { step: "saved", result });
      toast.success(`บันทึก ${result.inserted} บรรทัด${result.skipped ? ` · ข้ามที่ซ้ำ ${result.skipped}` : ""} — เริ่มตรวจได้เลย`);
      loadFiles(it.accountId);
      const next = items.find((x) => x.key !== it.key && x.step === "review");
      if (next) setActiveKey(next.key);
      else { onSaved({ accountId: it.accountId, from: result.from, to: result.to }); }
    } catch (e) { patch(it.key, { step: "review" }); toast.error((e as Error).message); }
    finally { setBusy(false); }
  };

  const doFileAction = async () => {
    const a = fileAsk; if (!a) return;
    setFileAsk(null);
    const res = await apiFetch("/api/reconcile/statements", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: a.f.id, action: a.action }) });
    const j = await readJson(res);
    if (!res.ok || j.error) { toast.error(String(j.error || "ทำรายการไม่สำเร็จ")); return; }
    loadFiles(filesAccount);
    if (a.action === "cancel") toast.undo(`ยกเลิกไฟล์ ${a.f.file_name} แล้ว`, async () => {
      await apiFetch("/api/reconcile/statements", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: a.f.id, action: "restore" }) });
      loadFiles(filesAccount);
    });
    else toast.success("กู้คืนไฟล์แล้ว");
    onSaved({ accountId: filesAccount, from: "", to: "" });
  };

  const byCompany = useMemo(() => {
    const m = new Map<string, BankAccount[]>();
    for (const a of accounts) { const k = a.company_code || "_"; m.set(k, [...(m.get(k) ?? []), a]); }
    return [...m.entries()];
  }, [accounts]);

  return (
    <>
      <ERPModal open={open} onClose={() => { if (!reading && !busy) onClose(); }} title="โหลดสเตทเมนต์ใหม่" size="xl" defaultExpanded={false} closeOnBackdrop={false}
        hasUnsavedChanges={items.some((x) => x.step === "review")} storageKey="reconcile-upload"
        footer={
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button type="button" disabled={reading || busy} onClick={onClose} className="min-h-[40px] rounded-md border border-slate-300 bg-white px-4 text-sm">ปิด</button>
            {active?.step === "review" && (
              <button type="button" disabled={busy || !active.rows.length || !active.accountId} onClick={() => setAsk("save")}
                className="min-h-[40px] rounded-md bg-slate-900 px-4 text-sm font-medium text-white disabled:opacity-50">บันทึก {active.rows.length} บรรทัด แล้วเริ่มตรวจ</button>
            )}
          </div>
        }>
        <div {...drop.guard} className="space-y-4">
          {/* ช่องอัปโหลดกลาง */}
          <div {...drop.zone("statement")} tabIndex={0} onClick={() => !reading && inputRef.current?.click()}
            className={`relative flex cursor-pointer flex-col items-center gap-1 rounded-lg border-2 border-dashed p-5 text-center text-sm ${drop.over === "statement" ? "border-slate-700 bg-slate-50" : "border-slate-300 text-slate-600 hover:bg-slate-50"}`}>
            <Icon value="i:upload" size={26} />
            <span>{drop.over === "statement" ? "ปล่อยเพื่อโหลดสเตทเมนต์" : "ลากไฟล์มาวาง · วาง Ctrl+V · หรือกดเลือกไฟล์"}</span>
            <span className="text-xs text-slate-500">หลายไฟล์ได้ · PDF / Excel / CSV / รูป · ไม่เกิน 20 MB ต่อไฟล์ · บริษัทมาจากบัญชีที่เลือก</span>
            <input ref={inputRef} type="file" multiple accept=".pdf,.csv,.txt,.xlsx,.xls,image/*" className="hidden"
              onChange={(e) => { const fs = Array.from(e.target.files ?? []); e.target.value = ""; void addFiles(fs); }} />
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={reading} onClick={() => setShowLib(true)} className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-sm"><Icon value="i:folder-open" size={16} />เลือกจากคลัง</button>
            <button type="button" disabled={reading} onClick={() => setShowPaste((v) => !v)} className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-sm"><Icon value="i:clipboard" size={16} />วางตารางจาก Excel</button>
          </div>
          {showPaste && (
            <div className="space-y-2 rounded-md border border-slate-200 p-3">
              <textarea value={paste} onChange={(e) => setPaste(e.target.value)} rows={5} placeholder="วางตารางที่คัดลอกจาก Excel (มีหัวตาราง วันที่ / รายการ / ถอน / ฝาก / คงเหลือ หรือเรียง 5 คอลัมน์ตามนี้)"
                className="w-full rounded-md border border-slate-300 p-2 font-mono text-xs" />
              <div className="flex justify-end"><button type="button" onClick={addPaste} disabled={!paste.trim()} className="min-h-[40px] rounded-md bg-slate-900 px-3 text-sm text-white disabled:opacity-50">อ่านตาราง</button></div>
            </div>
          )}

          {progress && <UploadProgress name={progress.name} size={progress.size} pct={null} label={progress.label} count={{ current: progress.cur, total: progress.total }} />}

          {items.length > 0 && (
            <div className="divide-y divide-slate-100 rounded-md border border-slate-200">
              {items.map((it) => (
                <button key={it.key} type="button" onClick={() => it.step === "review" && setActiveKey(it.key)}
                  className={`flex w-full items-start gap-2 px-3 py-2 text-left text-sm ${it.key === activeKey ? "bg-slate-50" : ""}`}>
                  <Icon value={it.kind === "pdf" ? "i:file-type-pdf" : it.kind === "image" ? "i:photo" : it.kind === "paste" ? "i:clipboard" : "i:file-spreadsheet"} size={18} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{it.name}</span>
                    {it.step === "review" && <span className="block text-xs text-slate-500">อ่านได้ {it.rows.length} บรรทัด — ตรวจด้านล่างแล้วกดบันทึก</span>}
                    {it.step === "saved" && it.result && <span className="block text-xs text-emerald-700">บันทึกแล้ว {it.result.inserted} บรรทัด{it.result.skipped ? ` · ข้ามที่เคยโหลดแล้ว ${it.result.skipped}` : ""} · {formatDate(it.result.from)} – {formatDate(it.result.to)}</span>}
                    {it.error && <span className="block text-xs text-red-700">{it.error}</span>}
                  </span>
                  <span className="whitespace-nowrap text-xs text-slate-500">{it.step === "reading" ? "กำลังอ่าน" : it.step === "saving" ? "กำลังบันทึก" : it.step === "review" ? "รอตรวจ" : it.step === "saved" ? "เสร็จ" : "ไม่สำเร็จ"}</span>
                </button>
              ))}
            </div>
          )}

          {/* ตรวจทุกแถวก่อนบันทึก */}
          {active && active.step !== "saved" && (
            <div className="space-y-3 rounded-lg border border-slate-200 p-3">
              <div className="text-sm font-semibold">ตรวจก่อนบันทึก · {active.name}</div>
              <div>
                <div className="mb-1 text-xs text-slate-500">บัญชีของสเตทเมนต์นี้ (ระบบเดาจากเลขบัญชีในไฟล์ — เลือกใหม่ได้)</div>
                <div className="flex flex-wrap gap-2">
                  {byCompany.map(([code, list]) => (
                    <span key={code} className="inline-flex flex-wrap items-center gap-1.5 rounded-full border border-slate-200 p-1 pl-2.5">
                      <span className="inline-flex items-center gap-1 text-xs font-semibold" style={{ color: companyColor(code) }}><span className="h-2 w-2 rounded-full" style={{ background: companyColor(code) }} />{companyShort(list[0])}</span>
                      {list.map((a) => {
                        const on = a.id === active.accountId;
                        return (
                          <button key={a.id} type="button" onClick={() => patch(active.key, { accountId: a.id })}
                            className={`min-h-[34px] rounded-full border px-3 text-xs ${on ? "border-transparent text-white" : "border-slate-300 bg-white text-slate-700"}`} style={on ? { background: companyColor(code) } : undefined}>
                            {accountChipText(a)}
                          </button>
                        );
                      })}
                    </span>
                  ))}
                </div>
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
                <span>ช่วงวัน: <b>{formatDate(totals.from)} – {formatDate(totals.to)}</b></span>
                <span>เงินเข้า <b className="text-emerald-700">{baht(totals.in)}</b></span>
                <span>เงินออก <b>{baht(totals.out)}</b></span>
                <span>{active.rows.length} บรรทัด</span>
              </div>
              {active.notes.length > 0 && <ul className="list-disc space-y-0.5 pl-5 text-xs text-amber-800">{active.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>}
              <div className="max-h-[45vh] overflow-auto rounded-md border border-slate-200">
                <table className="w-full min-w-[760px] text-sm">
                  <thead className="sticky top-0 bg-slate-50 text-xs text-slate-500">
                    <tr><th className="px-2 py-1.5 text-left">วันที่</th><th className="px-2 py-1.5 text-left">รายการ</th><th className="px-2 py-1.5 text-right">เงินเข้า</th><th className="px-2 py-1.5 text-right">เงินออก</th><th className="px-2 py-1.5 text-right">คงเหลือ</th><th /></tr>
                  </thead>
                  <tbody>
                    {active.rows.map((r, i) => (
                      <tr key={i} className={`border-t border-slate-100 ${flags[i]?.length ? "bg-amber-50" : ""}`} title={flags[i]?.map((f) => ROW_FLAG_LABEL[f]).join(" · ")}>
                        <td className="w-36 px-2 py-1"><DateInput value={r.date} onChange={(date) => editRow(i, { date })} /></td>
                        <td className="px-2 py-1"><input value={r.description} onChange={(e) => editRow(i, { description: e.target.value })} className="w-full rounded border border-slate-200 px-2 py-1 text-sm" /></td>
                        <td className="w-28 px-2 py-1"><MoneyInput value={r.money_in || ""} onChange={(v) => editRow(i, { money_in: Number(v) || 0 })} className="w-full rounded border border-slate-200 px-2 py-1 text-right text-sm" /></td>
                        <td className="w-28 px-2 py-1"><MoneyInput value={r.money_out || ""} onChange={(v) => editRow(i, { money_out: Number(v) || 0 })} className="w-full rounded border border-slate-200 px-2 py-1 text-right text-sm" /></td>
                        <td className="w-32 px-2 py-1"><MoneyInput value={r.balance ?? ""} onChange={(v) => editRow(i, { balance: v === "" || v == null ? null : Number(v) })} className="w-full rounded border border-slate-200 px-2 py-1 text-right text-sm" /></td>
                        <td className="w-10 px-1 text-center"><button type="button" title="ตัดแถวนี้ออก" onClick={() => dropRow(i)} className="inline-flex h-9 w-9 items-center justify-center rounded text-slate-500 hover:bg-slate-100"><Icon value="i:x" size={16} /></button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {flags.some((f) => f.length) && <div className="text-xs text-amber-800">แถวสีเหลือง = น่าสงสัย (ชี้ที่แถวเพื่อดูเหตุผล) — แก้หรือตัดออกได้ก่อนบันทึก</div>}
            </div>
          )}

          {/* ไฟล์ที่โหลดแล้วของบัญชีนี้ */}
          {files.length > 0 && (
            <div className="space-y-1">
              <div className="text-xs font-semibold text-slate-600">ไฟล์ที่โหลดแล้ว · {accounts.find((a) => a.id === filesAccount)?.label ?? ""}</div>
              <div className="divide-y divide-slate-100 rounded-md border border-slate-200">
                {files.slice(0, 20).map((f) => (
                  <div key={f.id} className={`flex flex-wrap items-center gap-2 px-3 py-2 text-xs ${f.status === "cancelled" ? "text-slate-400" : ""}`}>
                    <span className="min-w-0 flex-1 truncate">{f.file_name}</span>
                    <span>{formatDate(f.period_from)} – {formatDate(f.period_to)} · {f.line_count} บรรทัด</span>
                    <span className="text-slate-400">{formatDateTime(f.created_at)}</span>
                    {f.status === "cancelled"
                      ? <button type="button" onClick={() => setFileAsk({ f, action: "restore" })} className="min-h-[32px] rounded border border-slate-300 px-2">กู้คืน</button>
                      : <button type="button" onClick={() => setFileAsk({ f, action: "cancel" })} className="min-h-[32px] rounded border border-slate-300 px-2 text-red-700">ยกเลิกไฟล์</button>}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </ERPModal>

      <ConfirmDialog open={ask === "save"} onClose={() => setAsk(null)} onConfirm={save} loading={busy}
        title="บันทึกสเตทเมนต์?" confirmText="บันทึกและเริ่มตรวจ"
        message={active ? <div className="space-y-1 text-sm">
          <div>บัญชี: <b>{activeAcc?.label ?? "-"}</b>{activeAcc ? ` (${companyShort(activeAcc)})` : ""}</div>
          <div>{active.rows.length} บรรทัด · {formatDate(totals.from)} – {formatDate(totals.to)}</div>
          <div className="text-xs text-slate-500">บรรทัดที่เคยโหลดแล้วจะข้ามให้อัตโนมัติ · ยกเลิกไฟล์ทีหลังได้</div>
        </div> : ""} />
      <ConfirmDialog open={!!fileAsk} onClose={() => setFileAsk(null)} onConfirm={doFileAction}
        variant={fileAsk?.action === "cancel" ? "danger" : "default"}
        title={fileAsk?.action === "cancel" ? "ยกเลิกไฟล์สเตทเมนต์นี้?" : "กู้คืนไฟล์นี้?"}
        confirmText={fileAsk?.action === "cancel" ? "ยกเลิกไฟล์" : "กู้คืน"}
        message={fileAsk ? `${fileAsk.f.file_name} (${fileAsk.f.line_count} บรรทัด) — ${fileAsk.action === "cancel" ? "บรรทัดของไฟล์นี้จะไม่ถูกนำมาตรวจ (เก็บไว้ กู้คืนได้)" : "บรรทัดของไฟล์นี้จะกลับมาตรวจ (ยกเว้นบรรทัดที่ซ้ำกับไฟล์ที่โหลดทีหลัง)"}` : ""} />
      {showLib && (
        <AssetPicker open={showLib} onClose={() => setShowLib(false)} onSelect={fromLibrary} multiple kinds={["document", "image"]} title="เลือกสเตทเมนต์จากคลัง" />
      )}
    </>
  );
}
