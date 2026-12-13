"use client";

// ============================================================
// QuotationCartDrawer — ตะกร้าใบเสนอราคา (drawer ขอบขวา) สำหรับโมดูล Design Sheets
// "ตะกร้า" = ใบเสนอราคาร่าง 1 ใบที่ active (ตัวชี้เก็บใน localStorage ที่หน้าแม่)
// โผล่แถบขอบขวาเมื่อมีรายการ · กดเปิด drawer ดู/แก้ชื่อสินค้า-ตัวเลือก(สี/ไซส์)-จำนวน-ราคา/ลบบรรทัด/รวมยอด
// ของจริงอยู่ใน DB ระบบขาย → ดึง/แก้ผ่าน /api/quotations/[id] (GET/PATCH) เดิม
// ============================================================

import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useToast } from "@/components/toast";
import { DrawerShell } from "@/components/modal";
import { apiFetch } from "@/lib/api";
import { useT } from "@/components/i18n";
import { tr } from "@/lib/lang";
import type { QuoteDetail, QuoteLine } from "@/app/api/quotations/route";

const baht = (n: number) => n.toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function QuotationCartDrawer({
  cartId, refreshKey, onClear, onLabel, sheetId,
}: {
  cartId: string | null;
  /** ใบงานออกแบบที่เปิดอยู่ — ใช้เป็นแหล่งรูป (แกลเลอรี/รายละเอียด/คอมเมนต์) + ที่เก็บรูปที่อัปใหม่ */
  sheetId?: string | null;
  /** เปลี่ยนค่า = บังคับโหลดใหม่ (หลังเพิ่งหย่อนสินค้าเข้าตะกร้า) */
  refreshKey: number;
  /** ตะกร้าหมดอายุ/ถูกแปลงไปแล้ว หรือกด "เริ่มใบใหม่" → ล้างตัวชี้ */
  onClear: () => void;
  /** รายงาน label ตะกร้า (เลขที่ใบ · ลูกค้า) กลับไปให้หน้าแม่โชว์ในป๊อปส่ง */
  onLabel?: (label: string | null) => void;
}) {
  const toast = useToast();
  const t = useT();
  const [open, setOpen] = useState(false);
  const [quote, setQuote] = useState<QuoteDetail | null>(null);
  const [lines, setLines] = useState<QuoteLine[]>([]);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);
  const [detailOpen, setDetailOpen] = useState(false);   // ป๊อปอัปดูรายละเอียด + พิมพ์
  const [imgFor, setImgFor] = useState<number | null>(null);   // บรรทัดที่กำลังเลือกรูป
  const [sheetImgs, setSheetImgs] = useState<{ key: string; url: string; source_label: string }[] | null>(null);
  const [uploading, setUploading] = useState(false);

  // รูปจากใบงานออกแบบที่เปิดอยู่ (ทุกแหล่ง) — โหลดครั้งเดียวตอนเปิดตัวเลือกรูป
  useEffect(() => {
    if (imgFor === null || sheetImgs !== null || !sheetId) return;
    let alive = true;
    apiFetch(`/api/design-sheets/${sheetId}/images`).then((r) => r.json())
      .then((j) => { if (alive) setSheetImgs((j.data ?? []) as { key: string; url: string; source_label: string }[]); })
      .catch(() => { if (alive) setSheetImgs([]); });
    return () => { alive = false; };
  }, [imgFor, sheetImgs, sheetId]);

  /** อัปรูปใหม่เข้าใบงาน แล้วใช้เป็นรูปของบรรทัดนี้ */
  const uploadForLine = async (i: number, file: File) => {
    if (!sheetId) { toast.error(tr("เปิดจากใบงานออกแบบถึงจะอัปรูปใหม่ได้", "Open from a design sheet to upload new images")); return; }
    if (!file.type.startsWith("image/")) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file); fd.append("entity_type", "design_sheet"); fd.append("entity_id", sheetId);
      const j = await apiFetch("/api/attachments", { method: "POST", body: fd }).then((r) => r.json());
      if (j.error) throw new Error(j.error);
      const key = (j.data?.file_path as string) ?? "";
      const url = (j.public_url as string) ?? "";
      if (key) {
        setSheetImgs((cur) => [...(cur ?? []), { key, url, source_label: tr("เพิ่งอัปโหลด", "Just uploaded") }]);
        setLine(i, { image_key: key });
        toast.success(tr("อัปโหลดรูปแล้ว", "Image uploaded"));
      }
    } catch (e) { toast.error(e instanceof Error ? e.message : tr("อัปโหลดไม่สำเร็จ", "Upload failed")); }
    finally { setUploading(false); }
  };

  const load = useCallback(async () => {
    if (!cartId) { setQuote(null); setLines([]); onLabel?.(null); return; }
    try {
      const res = await apiFetch(`/api/quotations/${cartId}`);
      const j = await res.json();
      const q = j.data as QuoteDetail | null;
      // ใบหาย / ไม่ใช่ร่างแล้ว (ออกใบ/แปลงเป็น SO) → ตะกร้าหมดอายุ
      if (j.error || !q || q.status !== "draft") { onClear(); onLabel?.(null); setQuote(null); setLines([]); return; }
      setQuote(q); setLines(q.lines ?? []); setDirty(false);
      onLabel?.(`${q.quote_number ?? tr("ร่าง", "Draft")}${q.customer_name ? ` · ${q.customer_name}` : ""}`);
    } catch { /* เงียบไว้ ไม่รบกวน */ }
  }, [cartId, onClear, onLabel]);

  useEffect(() => { void load(); }, [load, refreshKey]);

  const setLine = (i: number, p: Partial<QuoteLine>) => { setLines((l) => l.map((x, idx) => (idx === i ? { ...x, ...p } : x))); setDirty(true); };
  const removeLine = (i: number) => { setLines((l) => l.filter((_, idx) => idx !== i)); setDirty(true); };

  /** บันทึกบรรทัดลงใบจริง (ไม่แจ้ง/ไม่โหลดใหม่) — คืน true ถ้าสำเร็จ */
  const persist = async (): Promise<boolean> => {
    if (!cartId) return false;
    try {
      const payload = lines.map((l) => ({
        id: l.id, product_id: l.product_id ?? null, sku: l.sku, product_name: l.product_name,
        qty: Number(l.qty) || 0, unit: l.unit, unit_price: Number(l.unit_price) || 0,
        discount_type: l.discount_type, discount_value: l.discount_value, tax_code: l.tax_code ?? null, note: l.note ?? null,
        image_key: l.image_key ?? null,          // รูปประกอบของบรรทัด (ติดไปกับใบพิมพ์)
        ds_quote_id: l.ds_quote_id ?? null,      // ผูกรอบเสนอราคาของใบงาน
      }));
      const res = await apiFetch(`/api/quotations/${cartId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lines: payload }) });
      const j = await res.json(); if (j.error) throw new Error(j.error);
      return true;
    } catch (e) { toast.error(e instanceof Error ? e.message : tr("บันทึกไม่สำเร็จ", "Save failed")); return false; }
  };
  const save = async () => {
    setSaving(true);
    try { if (await persist()) { toast.success(tr("บันทึกตะกร้าแล้ว", "Cart saved")); await load(); } }
    finally { setSaving(false); }
  };

  /** พิมพ์ แล้วเริ่มใบใหม่: (มีแก้ค้าง → บันทึกก่อน) → เปิดหน้าพิมพ์ → ล้างตัวชี้ตะกร้า (ใบยังอยู่ในระบบขาย) */
  const printAndStartNew = async () => {
    if (!cartId || !quote) return;
    const id = cartId;
    const num = quote.quote_number ?? tr("ร่าง", "Draft");
    // เปิดแท็บทันทีตอนกด (ถ้ารอบันทึกก่อนค่อยเปิด เบราว์เซอร์จะบล็อกป๊อปอัป)
    const w = window.open(dirty ? "about:blank" : `/print/quotation/${id}`, "_blank");
    if (dirty) {
      setSaving(true);
      const ok = await persist();
      setSaving(false);
      if (!ok) { w?.close(); return; }   // บันทึกไม่ผ่าน → ไม่พิมพ์ ไม่ล้าง (ของที่แก้ยังอยู่)
      if (w) w.location.href = `/print/quotation/${id}`;
    }
    if (!w) window.location.href = `/print/quotation/${id}`;   // ป๊อปอัปถูกบล็อก → เปิดในแท็บนี้แทน
    setDetailOpen(false); setOpen(false);
    onClear();
    toast.action(tr(`เริ่มตะกร้าใหม่แล้ว · ใบ ${num} อยู่ในระบบขาย`, `New cart started · ${num} is in Sales`), tr("เปิดใบนั้น", "Open it"),
      () => { window.open(`/quotations?open=${id}`, "_blank", "noreferrer"); });
  };

  const total = lines.reduce((s, l) => s + (Number(l.qty) || 0) * (Number(l.unit_price) || 0), 0);
  const count = lines.length;

  // ไม่มีตะกร้า / ไม่มีรายการ → ไม่โชว์อะไร
  if (!mounted || !cartId || !quote || count === 0) return null;

  // portal → body + z สูงกว่า modal (z-50) → กดตะกร้าได้แม้เปิดป๊อปอัปรายละเอียดอยู่ (ไม่จมใน stacking context)
  return createPortal(
    <>
      {/* แถบลอยขอบขวา (เมื่อปิด drawer) */}
      {!open && (
        <button onClick={() => setOpen(true)} title={t("เปิดตะกร้าใบเสนอราคา", "Open quotation cart")}
          className="fixed right-0 top-1/3 z-[60] flex flex-col items-center gap-1 rounded-l-xl bg-indigo-600 px-2.5 py-3 text-white shadow-lg hover:bg-indigo-700">
          <span className="text-lg leading-none">🧺</span>
          <span className="text-xs font-semibold">{count}</span>
        </button>
      )}

      {/* backdrop + drawer */}
      {/* ลิ้นชักกลาง (DrawerShell) — เปิดทีหลังป๊อปอัปรายละเอียด = อยู่ชั้นบนกว่าเอง · Esc ปิด (ยกเว้นตอนเปิดป๊อปดูรายละเอียดซ้อน) */}
      <DrawerShell open={open} onClose={() => setOpen(false)} closeOnEsc={!detailOpen} className="w-[380px]">
          <div className="flex h-full flex-col">
            {/* หัว */}
            <div className="flex items-start justify-between gap-2 border-b border-slate-200 px-4 py-3">
              <div>
                <div className="text-sm font-semibold text-slate-800">{t("🧺 ตะกร้าใบเสนอราคา", "🧺 Quotation cart")}</div>
                <div className="text-xs text-slate-500">{quote.quote_number ?? t("(ร่าง)", "(Draft)")} · {quote.customer_name ?? t("ไม่ระบุลูกค้า", "No customer")}</div>
              </div>
              <button onClick={() => setOpen(false)} className="h-7 w-7 rounded-lg text-slate-400 hover:bg-slate-100">✕</button>
            </div>

            {/* รายการ */}
            <div className="flex-1 overflow-y-auto px-3 py-2 space-y-2">
              {lines.map((l, i) => (
                <div key={l.id ?? i} className="rounded-lg border border-slate-200 p-2">
                  {/* ชื่อสินค้า + ตัวเลือก (สี/ไซส์) แก้ได้ตรงนี้เลย เช่น "ครีม L" → "ครีม M" */}
                  <div className="flex items-start justify-between gap-2">
                    {/* รูปประกอบของบรรทัด — กดเพื่อเลือกจากใบงานออกแบบ หรืออัปโหลดใหม่ (ติดไปกับใบพิมพ์) */}
                    <button type="button" onClick={() => setImgFor(imgFor === i ? null : i)}
                      title={l.image_key ? t("เปลี่ยน/เอารูปออก", "Change/remove image") : t("ใส่รูปประกอบ (เลือกจากใบงาน หรืออัปโหลดใหม่)", "Add an image (pick from the design sheet or upload new)")}
                      className={`flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded border bg-white ${l.image_key ? "border-slate-200" : "border-dashed border-slate-300 text-[10px] leading-tight text-slate-400"} hover:border-indigo-400`}>
                      {l.image_key
                        // eslint-disable-next-line @next/next/no-img-element
                        ? <img src={`/api/r2-image?key=${encodeURIComponent(l.image_key)}`} alt="" className="h-full w-full object-cover" />
                        : <span>＋<br />{t("รูป", "Image")}</span>}
                    </button>
                    <div className="min-w-0 flex-1 space-y-1">
                      <input value={l.product_name ?? ""} onChange={(e) => setLine(i, { product_name: e.target.value })}
                        title={t("ชื่อสินค้า (แก้ได้)", "Product name (editable)")} placeholder={t("ชื่อสินค้า", "Product name")}
                        className="h-7 w-full rounded border border-transparent px-1 text-sm text-slate-800 hover:border-slate-200 focus:border-blue-400 focus:outline-none focus:ring-1 focus:ring-blue-300" />
                      <div className="flex items-center gap-1">
                        <span className="shrink-0 text-[11px] text-slate-400">{t("ตัวเลือก:", "Option:")}</span>
                        <input value={l.note ?? ""} onChange={(e) => setLine(i, { note: e.target.value })}
                          title={t("สี / ไซส์ / ตัวเลือก (แก้ได้)", "Color / size / option (editable)")} placeholder={t("เช่น ครีม M (10 cm.)", "e.g. Cream M (10 cm.)")}
                          className="h-6 w-full rounded border border-transparent px-1 text-xs text-slate-500 hover:border-slate-200 focus:border-blue-400 focus:outline-none focus:ring-1 focus:ring-blue-300" />
                      </div>
                    </div>
                    <button onClick={() => removeLine(i)} title={t("ลบรายการ", "Delete line")} className="h-6 w-6 shrink-0 rounded text-rose-500 hover:bg-rose-50">🗑</button>
                  </div>
                  <div className="mt-1.5 flex items-center gap-1.5">
                    <input type="number" min={0} step="any" value={l.qty} onChange={(e) => setLine(i, { qty: Number(e.target.value) })}
                      title={t("จำนวน", "Qty")} className="h-7 w-16 rounded border border-slate-200 px-1.5 text-right text-sm" />
                    <span className="text-xs text-slate-400">×</span>
                    <input type="number" min={0} step="any" value={l.unit_price} onChange={(e) => setLine(i, { unit_price: Number(e.target.value) })}
                      title={t("ราคา/หน่วย", "Unit price")} className="h-7 w-24 rounded border border-slate-200 px-1.5 text-right text-sm" />
                    <span className="ml-auto text-sm font-medium tabular-nums text-slate-700">{baht((Number(l.qty) || 0) * (Number(l.unit_price) || 0))}</span>
                  </div>

                  {/* แผงเลือกรูป: รูปจากใบงานออกแบบ + อัปโหลดใหม่ + เอาออก */}
                  {imgFor === i && (
                    <div className="mt-2 rounded-lg border border-indigo-200 bg-indigo-50/40 p-2"
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files?.[0]; if (f) void uploadForLine(i, f); }}>
                      <div className="mb-1 flex items-center gap-2">
                        <span className="text-[11px] font-medium text-indigo-800">{t("รูปประกอบรายการนี้", "Image for this line")}</span>
                        {l.image_key && (
                          <button onClick={() => setLine(i, { image_key: null })} className="text-[11px] text-slate-500 hover:text-rose-600">{t("✕ เอารูปออก", "✕ Remove image")}</button>
                        )}
                        <button onClick={() => setImgFor(null)} className="ml-auto text-[11px] text-slate-400 hover:text-slate-700">{t("ปิด", "Close")}</button>
                      </div>
                      {!sheetId ? (
                        <p className="mb-1 text-[11px] text-slate-400">{t("เปิดตะกร้าจากใบงานออกแบบ จะเลือกรูปจากใบงานได้", "Open the cart from a design sheet to pick its images")}</p>
                      ) : sheetImgs === null ? (
                        <p className="mb-1 text-[11px] text-slate-400">{t("กำลังโหลดรูปจากใบงาน…", "Loading design sheet images…")}</p>
                      ) : sheetImgs.length === 0 ? (
                        <p className="mb-1 text-[11px] text-slate-400">{t("ใบงานนี้ยังไม่มีรูป — อัปโหลดใหม่ได้เลย", "This design sheet has no images yet — upload one")}</p>
                      ) : (
                        <div className="mb-1 grid max-h-32 grid-cols-4 gap-1 overflow-auto">
                          {sheetImgs.map((im) => (
                            <button key={im.key} type="button" onClick={() => setLine(i, { image_key: im.key })} title={im.source_label}
                              className={`flex h-14 items-center justify-center overflow-hidden rounded border bg-white ${l.image_key === im.key ? "border-indigo-500 ring-1 ring-indigo-300" : "border-slate-200 hover:border-indigo-300"}`}>
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={im.url} alt="" loading="lazy" className="h-full w-full object-contain" />
                            </button>
                          ))}
                        </div>
                      )}
                      <label className={`flex h-8 cursor-pointer items-center justify-center rounded border border-dashed text-[11px] ${uploading ? "border-slate-200 text-slate-400" : "border-indigo-300 text-indigo-700 hover:bg-white"}`}>
                        {uploading ? t("⏳ กำลังอัปโหลด…", "⏳ Uploading…") : t("⬆️ อัปโหลดรูปใหม่ (หรือลากมาวาง)", "⬆️ Upload new image (or drag & drop)")}
                        <input type="file" accept="image/*" className="hidden" disabled={uploading}
                          onChange={(e) => { const f = e.target.files?.[0]; if (f) void uploadForLine(i, f); e.target.value = ""; }} />
                      </label>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* ท้าย */}
            <div className="border-t border-slate-200 px-4 py-3 space-y-2">
              <div className="flex items-center justify-between text-sm">
                <span className="text-slate-500">{t(`รวม ${count} รายการ`, `Total ${count} items`)}</span>
                <span className="text-base font-semibold tabular-nums text-slate-900">{baht(total)} ฿</span>
              </div>
              <button onClick={() => setDetailOpen(true)}
                className="h-9 w-full rounded-lg border border-indigo-300 text-sm font-medium text-indigo-700 hover:bg-indigo-50">{t("👁 ดูรายละเอียด / พิมพ์", "👁 View details / print")}</button>
              {dirty && (
                <button onClick={() => void save()} disabled={saving}
                  className="h-9 w-full rounded-lg bg-blue-600 text-sm text-white hover:bg-blue-700 disabled:opacity-50">{saving ? t("กำลังบันทึก...", "Saving...") : t("💾 บันทึกการแก้ไข", "💾 Save changes")}</button>
              )}
              <div className="flex gap-2">
                <a href={`/quotations?open=${cartId}`} target="_blank" rel="noreferrer"
                  className="flex h-9 flex-1 items-center justify-center rounded-lg border border-indigo-300 text-sm text-indigo-700 hover:bg-indigo-50">{t("เปิดใบนี้ในระบบขาย ↗", "Open this quotation in Sales ↗")}</a>
                <button onClick={() => { onClear(); setOpen(false); toast.success(tr("ล้างตะกร้าแล้ว (ใบยังอยู่ในระบบขาย)", "Cart cleared (the quotation is still in Sales)")); }}
                  className="h-9 rounded-lg border border-slate-300 px-3 text-sm text-slate-600 hover:bg-slate-50">{t("เริ่มใบใหม่", "Start new quotation")}</button>
              </div>
            </div>
          </div>
      </DrawerShell>

      {/* ป๊อปอัปดูรายละเอียด + พิมพ์ (z สูงกว่า drawer) */}
      {detailOpen && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-4" onClick={() => setDetailOpen(false)}>
          <div className="flex max-h-[88vh] w-[580px] max-w-full flex-col overflow-hidden rounded-xl bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-200 px-4 py-3">
              <div className="min-w-0">
                <div className="text-base font-semibold text-slate-800">🧾 {quote.quote_number ?? t("(ร่าง)", "(Draft)")}</div>
                <div className="truncate text-xs text-slate-500">{quote.customer_name ?? t("ไม่ระบุลูกค้า", "No customer")}{quote.customer_code ? ` (${quote.customer_code})` : ""}</div>
                <div className="text-[11px] text-slate-400">{t("วันที่", "Date")} {quote.quote_date}{quote.valid_until ? ` · ${t("ใช้ได้ถึง", "Valid until")} ${quote.valid_until}` : ""}</div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button type="button" onClick={() => void printAndStartNew()} disabled={saving}
                  title={t("เปิดหน้าพิมพ์ แล้วล้างตะกร้าเพื่อเริ่มใบใหม่ (ใบนี้ยังอยู่ในระบบขาย)", "Open the print page, then clear the cart to start a new quotation (this one stays in Sales)")}
                  className="inline-flex h-8 items-center whitespace-nowrap rounded-lg bg-blue-600 px-3 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">{saving ? t("กำลังบันทึก…", "Saving…") : t("🖨 พิมพ์ แล้วเริ่มใบใหม่", "🖨 Print & start new")}</button>
                <button onClick={() => setDetailOpen(false)} className="h-8 w-8 rounded-lg text-slate-400 hover:bg-slate-100">✕</button>
              </div>
            </div>
            <div className="flex-1 overflow-auto p-4">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs text-slate-500">
                    <th className="py-1.5 text-left">{t("รายการ", "Item")}</th>
                    <th className="w-14 py-1.5 text-right">{t("จำนวน", "Qty")}</th>
                    <th className="w-24 py-1.5 text-right">{t("ราคา/หน่วย", "Unit price")}</th>
                    <th className="w-28 py-1.5 text-right">{t("รวม", "Total")}</th>
                  </tr>
                </thead>
                <tbody>
                  {lines.map((l, i) => (
                    <tr key={l.id ?? i} className="border-b border-slate-100 align-top">
                      <td className="py-1.5">
                        <div className="flex items-start gap-2">
                          {l.image_key && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={`/api/r2-image?key=${encodeURIComponent(l.image_key)}`} alt="" className="h-10 w-10 shrink-0 rounded border border-slate-200 object-cover" />
                          )}
                          <div className="min-w-0">
                        <div className="text-slate-800">{l.product_name}</div>
                        {l.note && <div className="text-[11px] text-slate-400">{t("ตัวเลือก:", "Option:")} {l.note}</div>}
                          </div>
                        </div>
                      </td>
                      <td className="py-1.5 text-right tabular-nums">{Number(l.qty) || 0}</td>
                      <td className="py-1.5 text-right tabular-nums">{baht(Number(l.unit_price) || 0)}</td>
                      <td className="py-1.5 text-right font-medium tabular-nums">{baht((Number(l.qty) || 0) * (Number(l.unit_price) || 0))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="border-t border-slate-200 px-4 py-3">
              <div className="flex items-center justify-between text-base font-semibold">
                <span className="text-slate-700">{t(`รวม ${count} รายการ`, `Total ${count} items`)}</span>
                <span className="tabular-nums text-emerald-700">{baht(total)} ฿</span>
              </div>
              {dirty && <p className="mt-1 text-[11px] text-amber-600">{t("● มีการแก้ไขที่ยังไม่บันทึก — กด “พิมพ์ แล้วเริ่มใบใหม่” ระบบจะบันทึกให้ก่อนพิมพ์", "● Unsaved changes — “Print & start new” saves them before printing")}</p>}
              <div className="mt-2 flex items-center justify-between gap-2">
                <p className="text-[11px] text-slate-400">{t("ภาษี/ส่วนลดท้ายบิลจะแสดงครบในเอกสารพิมพ์", "Tax and end-of-bill discounts are shown in full on the printed document")}</p>
                <a href={`/print/quotation/${cartId}`} target="_blank" rel="noreferrer"
                  title={dirty ? t("พิมพ์ตามที่บันทึกล่าสุด (ยังไม่รวมที่แก้ค้าง)", "Prints the last saved version (without unsaved edits)") : undefined}
                  className="shrink-0 text-[11px] text-indigo-600 underline hover:text-indigo-800">{t("พิมพ์อย่างเดียว (เก็บตะกร้าไว้)", "Print only (keep cart)")}</a>
              </div>
            </div>
          </div>
        </div>
      )}
    </>,
    document.body
  );
}
