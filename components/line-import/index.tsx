"use client";

/**
 * ของกลาง — "ลงรายการสินค้าแบบตาราง" (โหลดแม่แบบ → กรอกใน Excel → โยนกลับเข้าระบบ)
 *
 * ใช้กับเอกสารที่มีรายการสินค้าได้ทุกชนิด (ใบขาย / ใบสั่งซื้อ / ใบเสนอราคา)
 * เพราะคืนค่าเป็น "แถวข้อมูล" กลับให้หน้าที่เรียก ไม่ได้บันทึกลงฐานข้อมูลเอง
 *
 * เข้าได้ 3 ทาง:
 *   1. ⬇ ดาวน์โหลดแม่แบบ .xlsx (มีหัวคอลัมน์ + ตัวอย่าง 1 แถว)
 *   2. 📋 วางจาก Excel — คัดลอกจากชีตแล้ววางในช่อง (เร็วสุด ไม่ต้องเซฟไฟล์)
 *   3. 📎 อัปโหลดไฟล์ .xlsx / .csv
 *
 * จับคู่รหัสสินค้ากับของจริงให้อัตโนมัติ (POST /api/skus/lookup) แล้วโชว์ว่าแถวไหนไม่เจอ
 * ⚠️ xlsx เป็นไลบรารีหนัก — โหลดเฉพาะตอนใช้ (dynamic import) ไม่ถ่วงหน้าอื่น
 */
import { useCallback, useMemo, useRef, useState } from "react";
import { ERPModal } from "@/components/modal";
import { apiFetch } from "@/lib/api";
import { parsePastedTable, parseNumberCell, parseTableText } from "@/lib/paste-table";
import { useT } from "@/components/i18n";
import { LINE_SHEET_HEADERS, LINE_SHEET_SAMPLE, readLineSheet } from "@/lib/order-sheet";
import { downloadSheetTemplate, readSheetFile } from "@/lib/sheet-file";
import type { SkuLookupHit } from "@/app/api/skus/lookup/route";

/** แถวที่คืนกลับให้หน้าที่เรียก */
export type ImportedLine = {
  sku: string;
  product_id: string | null;
  product_name: string;
  qty: number;
  unit: string;
  unit_price: number;
  discount_value: number;
  note: string;
  /** จับคู่กับสินค้าจริงได้ไหม (ไม่เจอ = ยังเพิ่มได้ แต่เป็นรายการอิสระ) */
  matched: boolean;
  /** (preset="order") ราคาว่างและระบบก็ไม่มีราคาขาย */
  no_price?: boolean;
};

const HEADERS = ["รหัสสินค้า", "ชื่อสินค้า", "จำนวน", "หน่วย", "ราคา/หน่วย", "ส่วนลด(%)", "หมายเหตุ"] as const;
const SAMPLE = ["CTL110-02", "(เว้นว่างได้ ระบบดึงชื่อจากรหัสให้)", "10", "ชิ้น", "165", "0", ""];

// อ่านตัวเลข + แยกตารางที่วางมา — ใช้ของกลาง lib/paste-table (เดิมเขียนซ้ำในไฟล์นี้)
const num = (v: unknown) => parseNumberCell(v);
const txt = (v: unknown) => String(v ?? "").trim();

/** แถวหัวตาราง? (กันผู้ใช้วางทั้งตารางรวมหัวมา) */
const looksLikeHeader = (row: string[]) =>
  /รหัส|sku|code/i.test(row[0] ?? "") || /ชื่อสินค้า|name|description/i.test(row[1] ?? "");

const parsePasted = parsePastedTable;

/** จับคู่รหัสทีเดียวทั้งชุด · ค้นไม่ได้ = null (อย่าบอกผู้ใช้ว่า "ไม่พบรหัส") */
async function lookupCodes(codes: string[]): Promise<Record<string, SkuLookupHit | null> | null> {
  if (!codes.length) return {};
  try {
    const r = await apiFetch("/api/skus/lookup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ codes }) });
    const j = (await r.json()) as { data?: Record<string, SkuLookupHit | null>; error?: string | null };
    return r.ok && !j.error && j.data ? j.data : null;
  } catch { return null; }
}

export function LineImportModal({ open, onClose, onConfirm, title, preset = "doc" }: {
  open: boolean;
  onClose: () => void;
  onConfirm: (lines: ImportedLine[]) => void;
  title?: string;
  /** "order" = ออเดอร์ขายปลีก: อ่านคอลัมน์จากชื่อหัว (รหัส · จำนวน · ราคา · ชื่อ) ไม่มีหน่วย/ส่วนลด · แก้รหัสที่ไม่พบได้ · คืนเฉพาะแถวที่พร้อม */
  preset?: "doc" | "order";
}) {
  const t = useT();
  const order = preset === "order";
  const [raw, setRaw] = useState("");
  const [rows, setRows] = useState<ImportedLine[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  /** แปลงตาราง 2 มิติ → แถวข้อมูล + จับคู่รหัสสินค้ากับของจริง */
  const buildRows = useCallback(async (grid: string[][]) => {
    if (order) {
      const { lines } = readLineSheet(grid);
      if (!lines.length) { setErr(t("ไม่พบข้อมูลในตาราง", "No data found in the table")); setRows([]); return; }
      const got = await lookupCodes(lines.map((l) => l.sku).filter(Boolean));
      if (!got) { setErr(t("ค้นรหัสสินค้าไม่สำเร็จ กรุณาลองใหม่", "Could not look up product codes. Please try again")); return; }
      setRows(lines.map((l) => {
        const hit = l.sku ? got[l.sku] ?? null : null;
        return { sku: hit?.code ?? l.sku, product_id: hit?.id ?? null, product_name: l.name || hit?.name || "", qty: l.qty, unit: hit?.uom ?? "", unit_price: l.price ?? hit?.price ?? 0, discount_value: 0, note: l.note, matched: !!hit, no_price: l.price === null && hit?.price == null };
      }));
      setErr(null);
      return;
    }
    const body = grid.length && looksLikeHeader(grid[0]) ? grid.slice(1) : grid;
    if (body.length === 0) { setErr("ไม่พบข้อมูลในตาราง"); setRows([]); return; }

    const draft = body.map((c) => ({
      sku: txt(c[0]), name: txt(c[1]), qty: num(c[2]) || 1, unit: txt(c[3]),
      price: num(c[4]), disc: num(c[5]), note: txt(c[6]),
    }));

    // จับคู่รหัสสินค้าทีเดียวทั้งชุด (ไม่ยิงทีละแถว)
    const codes = draft.map((d) => d.sku).filter(Boolean);
    let hits: Record<string, SkuLookupHit | null> = {};
    if (codes.length) {
      try {
        const r = await apiFetch("/api/skus/lookup", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ codes }),
        });
        const j = (await r.json()) as { data?: Record<string, SkuLookupHit | null> };
        hits = j.data ?? {};
      } catch { /* จับคู่ไม่ได้ = ยังเพิ่มเป็นรายการอิสระได้ */ }
    }

    setRows(draft.map((d) => {
      const hit = d.sku ? hits[d.sku] ?? null : null;
      return {
        sku: d.sku,
        product_id: hit?.id ?? null,
        // ชื่อ: ที่กรอกมาก่อน → ชื่อจริงจากรหัส → รหัส
        product_name: d.name || hit?.name || d.sku,
        qty: d.qty,
        unit: d.unit || hit?.uom || "ชิ้น",
        unit_price: d.price || hit?.price || 0,
        discount_value: d.disc,
        note: d.note,
        matched: !!hit,
      };
    }));
    setErr(null);
  }, [order, t]);

  /** แก้รหัสที่ไม่พบในตารางตรวจ แล้วค้นใหม่ */
  const recheck = async (i: number, code: string) => {
    const c = code.trim();
    if (!c || rows[i]?.matched) return;
    const got = await lookupCodes([c]);
    if (!got) { setErr(t("ค้นรหัสสินค้าไม่สำเร็จ กรุณาลองใหม่", "Could not look up product codes. Please try again")); return; }
    const hit = got[c];
    if (hit) setRows((rs) => rs.map((r, k) => (k === i && r.sku.trim() === c ? { ...r, sku: hit.code, product_id: hit.id, product_name: r.product_name || hit.name, unit_price: r.no_price ? hit.price ?? 0 : r.unit_price, no_price: r.no_price && hit.price == null, matched: true } : r)));
  };

  const handlePaste = useCallback(async () => {
    if (!raw.trim()) { setErr(t("ยังไม่ได้วางข้อมูล", "Nothing pasted yet")); return; }
    setBusy(true);
    try { await buildRows(order ? parseTableText(raw) : parsePasted(raw)); }
    finally { setBusy(false); }
  }, [raw, buildRows, order, t]);

  const handleFile = useCallback(async (file: File | undefined) => {
    if (!file) return;
    setBusy(true); setErr(null);
    try {
      await buildRows(await readSheetFile(file));
    } catch {
      setErr(t("อ่านไฟล์ไม่ได้ — รองรับ .xlsx และ .csv", "Could not read the file. Use .xlsx or .csv"));
    } finally { setBusy(false); }
  }, [buildRows, t]);

  const downloadTemplate = useCallback(async () => {
    if (order) await downloadSheetTemplate("แม่แบบสินค้าในออเดอร์.xlsx", "สินค้า", [LINE_SHEET_HEADERS, LINE_SHEET_SAMPLE], [18, 9, 12, 42]);
    else await downloadSheetTemplate("แม่แบบรายการสินค้า.xlsx", "รายการสินค้า", [[...HEADERS], SAMPLE], [18, 42, 9, 10, 12, 11, 22]);
  }, [order]);

  // ออเดอร์: รับเฉพาะแถวที่พร้อม (พบรหัส หรือเป็นสินค้าพิมพ์ชื่อเอง · จำนวนเต็ม > 0 · ราคาอ่านได้)
  const okRow = (r: ImportedLine) => !order || ((r.matched || (!r.sku && !!r.product_name.trim())) && Number.isInteger(r.qty) && r.qty > 0 && Number.isFinite(r.unit_price) && r.unit_price >= 0);
  const okRows = rows.filter(okRow);

  const stat = useMemo(() => ({
    total: rows.length,
    matched: rows.filter((r) => r.matched).length,
    unmatched: rows.filter((r) => !r.matched && r.sku).length,
    noSku: rows.filter((r) => !r.sku).length,
  }), [rows]);

  const inp = "h-8 px-2 text-sm border border-slate-200 rounded";

  return (
    <ERPModal
      open={open} onClose={onClose} size="lg" title={order ? (title ?? t("เพิ่มสินค้าจาก Excel / ตาราง", "Add products from Excel / table")) : `📋 ${title ?? t("ลงรายการแบบตาราง", "Add rows from a table")}`}
      description={t("โหลดแม่แบบไปกรอกใน Excel แล้วโยนกลับเข้ามา หรือคัดลอกจากชีตมาวางตรงนี้ได้เลย", "Fill in the Excel template and upload it, or copy from a sheet and paste here")}
      hasUnsavedChanges={rows.length > 0}
      footer={
        <div className="flex items-center justify-between w-full gap-3">
          <div className="text-sm text-slate-600">
            {rows.length > 0 && (
              <>
                {stat.total} {t("รายการ", "rows")}
                {stat.matched > 0 && <span className="text-emerald-600"> · {t("จับคู่สินค้าได้", "matched")} {stat.matched}</span>}
                {stat.unmatched > 0 && <span className="text-amber-600"> · {t("ไม่พบรหัส", "not found")} {stat.unmatched}</span>}
              </>
            )}
          </div>
          <div className="flex gap-2">
            <button onClick={onClose} className="h-9 px-4 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm">{t("ยกเลิก", "Cancel")}</button>
            <button onClick={() => { onConfirm(okRows); setRows([]); setRaw(""); }} disabled={okRows.length === 0}
              className="h-9 px-5 rounded-lg bg-blue-600 text-white text-sm font-medium disabled:opacity-40">
              {order && okRows.length < rows.length ? t(`เพิ่ม ${okRows.length} รายการที่พร้อม`, `Add ${okRows.length} ready rows`) : t(`เพิ่ม ${rows.length || ""} รายการเข้าใบ`, `Add ${rows.length || ""} rows`)}
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => void downloadTemplate()}
            className="h-9 px-3 text-sm rounded-lg border border-blue-200 bg-blue-50 text-blue-700 font-medium">
            ⬇ {t("ดาวน์โหลดแม่แบบ Excel", "Download Excel template")}
          </button>
          <button type="button" onClick={() => fileRef.current?.click()}
            className="h-9 px-3 text-sm rounded-lg border border-slate-300 bg-white text-slate-700">
            📎 {t("อัปโหลดไฟล์", "Upload file")} (.xlsx / .csv)
          </button>
          <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" hidden
            onChange={(e) => void handleFile(e.target.files?.[0])} />
          {busy && <span className="text-sm text-slate-500">{t("กำลังอ่านข้อมูล…", "Reading…")}</span>}
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">
            {t("หรือคัดลอกจาก Excel มาวางตรงนี้ (เลือกทั้งตารางแล้ว Ctrl+C → Ctrl+V)", "Or copy from Excel and paste here (Ctrl+C → Ctrl+V)")}
          </label>
          <textarea value={raw} onChange={(e) => setRaw(e.target.value)} rows={4}
            onPaste={(e) => {
              if (!order) { setTimeout(() => void handlePaste(), 0); return; }
              const s = e.clipboardData.getData("text/plain");
              if (!s.trim()) return;
              e.preventDefault(); setRaw(s); setBusy(true);
              void buildRows(parseTableText(s)).finally(() => setBusy(false));
            }}
            placeholder={order ? `${LINE_SHEET_HEADERS.join("\t")}\n${LINE_SHEET_SAMPLE.join("\t")}` : `${HEADERS.join("\t")}\nCTL110-02\tกระเป๋าผ้า\t10\tชิ้น\t165\t0`}
            className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg" />
          <div className="flex items-center gap-2 mt-1.5">
            <button type="button" onClick={() => void handlePaste()} disabled={busy || !raw.trim()}
              className="h-8 px-3 text-xs rounded-md bg-slate-800 text-white disabled:opacity-40">{t("อ่านข้อมูลที่วาง", "Read pasted data")}</button>
            <span className="text-[11px] text-slate-400">{t("ลำดับคอลัมน์", "Column order")}: {(order ? LINE_SHEET_HEADERS : HEADERS).join(" · ")}</span>
          </div>
        </div>

        {err && <div className="text-sm text-red-600 bg-red-50 border border-red-100 rounded px-3 py-2">⚠️ {err}</div>}

        {rows.length > 0 && (
          <div className="border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-3 py-1.5 bg-slate-50 text-[11px] text-slate-500 flex items-center justify-between">
              <span>{t("ตรวจก่อนเพิ่ม — แก้ในตารางนี้ได้", "Check before adding. You can edit here")}</span>
              <button type="button" onClick={() => { setRows([]); setRaw(""); }} className="text-slate-400 hover:text-rose-600">{t("ล้างทั้งหมด", "Clear all")}</button>
            </div>
            <div className={`max-h-[42vh] ${order ? "overflow-auto" : "overflow-y-auto"}`}>
              <table className={`w-full text-sm ${order ? "min-w-[520px]" : ""}`}>
                <thead className="bg-white sticky top-0">
                  <tr className="text-[11px] text-slate-500 border-b border-slate-100">
                    <th className="px-2 py-1.5 text-left w-32">{t("รหัส", "Code")}</th>
                    <th className="px-2 py-1.5 text-left">{t("ชื่อสินค้า", "Product")}</th>
                    <th className="px-2 py-1.5 text-right w-20">{t("จำนวน", "Qty")}</th>
                    {!order && <th className="px-2 py-1.5 text-left w-20">{t("หน่วย", "Unit")}</th>}
                    <th className="px-2 py-1.5 text-right w-24">{t("ราคา", "Price")}</th>
                    {!order && <th className="px-2 py-1.5 text-right w-20">{t("ส่วนลด%", "Disc.%")}</th>}
                    <th className="w-8" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {rows.map((r, i) => {
                    const set = (p: Partial<ImportedLine>) => setRows((rs) => rs.map((x, k) => (k === i ? { ...x, ...p } : x)));
                    return (
                      <tr key={i} className={(r.sku && !r.matched) || !okRow(r) ? "bg-amber-50/50" : ""}>
                        <td className="px-2 py-1">
                          {order && r.sku && !r.matched
                            ? <input value={r.sku} aria-label={t("รหัส", "Code")} onChange={(e) => set({ sku: e.target.value })} onBlur={(e) => void recheck(i, e.target.value)} className={inp + " w-full font-mono text-xs"} />
                            : <div className="font-mono text-xs">{r.sku || <span className="text-slate-300">—</span>}</div>}
                          {r.sku && !r.matched && <div className="text-[10px] text-amber-600">{t("ไม่พบในระบบ", "Not found")}</div>}
                        </td>
                        <td className="px-2 py-1">
                          <input value={r.product_name} onChange={(e) => set({ product_name: e.target.value })} className={inp + " w-full"} />
                        </td>
                        <td className="px-2 py-1">
                          <input type="number" step="any" value={r.qty} onChange={(e) => set({ qty: num(e.target.value) })} className={inp + " w-full text-right"} />
                        </td>
                        {!order && <td className="px-2 py-1">
                          <input value={r.unit} onChange={(e) => set({ unit: e.target.value })} className={inp + " w-full"} />
                        </td>}
                        <td className="px-2 py-1">
                          <input type="number" step="any" value={Number.isFinite(r.unit_price) ? r.unit_price : ""} onChange={(e) => set({ unit_price: num(e.target.value), no_price: false })} className={inp + " w-full text-right"} />
                          {order && r.no_price && <div className="text-[10px] text-amber-600">{t("ไม่มีราคาในระบบ", "No price in system")}</div>}
                        </td>
                        {!order && <td className="px-2 py-1">
                          <input type="number" step="any" value={r.discount_value} onChange={(e) => set({ discount_value: num(e.target.value) })} className={inp + " w-full text-right"} />
                        </td>}
                        <td className="px-1 py-1">
                          <button type="button" onClick={() => setRows((rs) => rs.filter((_, k) => k !== i))}
                            className="text-slate-300 hover:text-rose-600">✕</button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {stat.unmatched > 0 && order && <div className="border-t border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-700">{t("แถวที่ไม่พบรหัสจะไม่ถูกเพิ่ม แก้รหัสในตารางแล้วระบบค้นให้ใหม่", "Rows with unknown codes are not added. Fix the code here and it is looked up again")}</div>}
            {stat.unmatched > 0 && !order && (
              <div className="px-3 py-2 text-[11px] text-amber-700 bg-amber-50 border-t border-amber-200">
                มี {stat.unmatched} แถวที่หารหัสสินค้าไม่เจอ — ยังเพิ่มเข้าใบได้ (เป็นรายการอิสระ ไม่ผูกสินค้าจริง)
                แต่จะไม่ตัดสต๊อกให้ · ตรวจว่าพิมพ์รหัสถูกไหม
              </div>
            )}
          </div>
        )}
      </div>
    </ERPModal>
  );
}
