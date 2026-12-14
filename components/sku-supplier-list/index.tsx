"use client";

/**
 * SkuSupplierList — ของกลาง: รายการราคาหลายร้านต่อสินค้า (price list ของ SKU)
 *   - 1 สินค้า → หลายร้าน แต่ละร้านมีราคา + สกุลเงิน, ตั้ง "ร้านหลัก" ได้ 1 ร้าน (⭐)
 *   - เพิ่ม/แก้/ลบ/ตั้งร้านหลัก ได้ในตัว (เรียก /api/purchasing/sku-suppliers)
 *   - เพิ่มร้านใหม่ทั้งร้าน ด้วย SupplierWizard ได้เลย
 *   - onUse(row): ถ้ามี จะโชว์ปุ่ม "ใช้ร้านนี้" (เช่นในหน้าสั่งซื้อ → ดึงราคาร้านนั้นมาใช้กับใบนี้)
 *
 * ใช้ซ้ำได้: ฟอร์มแก้ไขสินค้า, ป๊อปตั้งร้านหน้าสั่งซื้อ, หน้า SKU ฯลฯ
 */
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { SupplierWizard } from "@/components/supplier-wizard";
import { SupplierPicker } from "@/components/supplier-picker";
import { UomPicker } from "@/components/uom-picker";
import { useT } from "@/components/i18n";
import { tr } from "@/lib/lang";

export type SkuSupplierRow = {
  id: string; sku_id: string | null; partner_id: string | null; partner_name: string;
  partner_country: string | null; price: number | null; currency: string; is_default: boolean;
  supplier_sku: string | null; moq: number | null; lead_time_days: number | null; note: string | null;
  price_tiers: { qty: number; price: number }[];
  purchase_link: string | null;
  purchase_uom_en: string | null;
};
type Supplier = { id: string; name: string; currency: string; cn?: boolean };

const curLabel = (c: string) => (c === "YUAN" ? "RMB" : c);
const CURRENCIES = ["THB", "RMB"];
// ลิงก์ร้านจีน (taobao/tmall/1688) → โชว์ปุ่ม 淘
const isTaobao = (url: string) => /taobao|tmall|1688|world\.taobao/i.test(url);

export function SkuSupplierList({ skuId, onUse, onChanged, defaultOpen = true, reloadSignal }: {
  skuId: string;
  onUse?: (row: SkuSupplierRow) => void;
  onChanged?: () => void;   // แจ้ง parent เมื่อ list เปลี่ยน (เผื่อ refresh ราคาตั้งต้น)
  defaultOpen?: boolean;    // false = ซ่อนไว้ก่อน โชว์ปุ่มกดเปิด
  reloadSignal?: number;    // parent bump ค่านี้ → รีโหลดรายการ (อัปเดตจำนวนร้าน)
}) {
  const t = useT();
  const [open, setOpen] = useState(defaultOpen);
  const [rows, setRows] = useState<SkuSupplierRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tierEdit, setTierEdit] = useState<{ id: string; tiers: { qty: number; price: number }[] } | null>(null);   // ตัวแก้ขั้นราคา
  const [histId, setHistId] = useState<string | null>(null);   // ดูประวัติราคาของแถวไหน
  const [hist, setHist] = useState<{ id: string; old_price: number | null; new_price: number | null; currency: string; changed_by_name: string | null; changed_at: string }[]>([]);

  const openHistory = async (id: string) => {
    if (histId === id) { setHistId(null); return; }
    setHistId(id); setHist([]);
    try {
      const j = await apiFetch(`/api/purchasing/sku-suppliers?history_id=${encodeURIComponent(id)}`).then((r) => r.json());
      setHist(j.data ?? []);
    } catch { /* ignore */ }
  };

  // ฟอร์มเพิ่มแถว
  const [newPartner, setNewPartner] = useState("");
  const [newPrice, setNewPrice] = useState("");
  const [newCur, setNewCur] = useState("THB");
  const [newDefault, setNewDefault] = useState(false);
  const [newSku, setNewSku] = useState("");     // รหัสสินค้าของร้าน
  const [newUom, setNewUom] = useState("");     // หน่วยซื้อ (EN)
  const [newLink, setNewLink] = useState("");   // ลิงก์สินค้าของร้าน (taobao ฯลฯ)
  const [newTaobao, setNewTaobao] = useState(false);   // ติ๊ก = เป็นร้าน taobao (ถึงจะโชว์ช่องลิงก์)
  const [taobaoOn, setTaobaoOn] = useState<Set<string>>(new Set());   // แถวที่ติ๊ก taobao ไว้ (ยังไม่ได้ใส่ลิงก์)
  // ข้อมูลซื้อเดิมบน SKU (ยังไม่ได้แปลงเป็นร้าน) — ชวนนำเข้าเป็นร้านแรก
  const [legacy, setLegacy] = useState<{ price: number | null; currency: string; purchase_link: string | null; purchase_uom_en: string | null } | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setErr(null);
    try {
      const j = await apiFetch(`/api/purchasing/sku-suppliers?sku_id=${encodeURIComponent(skuId)}`).then((r) => r.json());
      if (j.error) { setErr(j.error); setRows([]); }
      else { setRows(j.data as SkuSupplierRow[]); setLegacy(j.legacy ?? null); }
    } catch (e) { setErr(String((e as Error).message ?? e)); }
    finally { setLoading(false); }
  }, [skuId]);

  useEffect(() => { void load(); }, [load]);
  // parent สั่งรีโหลด (เช่นหลัง sync ร้านจากหัวรายการ) — อัปเดตจำนวนร้าน/รายการ
  useEffect(() => { if (reloadSignal !== undefined) void load(); }, [reloadSignal, load]);

  useEffect(() => {
    const f = encodeURIComponent(JSON.stringify({ is_supplier: { type: "boolean", value: "true" } }));
    apiFetch(`/api/master-v2/partners?limit=1000&filters=${f}`).then((r) => r.json())
      .then((j) => setSuppliers(((j.data ?? []) as Record<string, unknown>[]).map((p) => ({
        id: String(p.id), name: String(p.display_name || p.name_th || p.id),
        currency: String(p.default_currency || "THB"),
        cn: p.is_taobao === true || /จีน|china/i.test(String(p.shop_country ?? "")) || String(p.default_currency ?? "") === "RMB",
      }))))
      .catch(() => {});
  }, []);

  const pickPartner = (id: string) => {
    setNewPartner(id);
    const s = suppliers.find((x) => x.id === id);
    if (s) setNewCur(curLabel(s.currency) === "RMB" ? "RMB" : "THB");
  };

  const addRow = async () => {
    if (!newPartner) { setErr(tr("เลือกร้านก่อน", "Pick a supplier first")); return; }
    setBusy(true); setErr(null);
    try {
      const res = await apiFetch(`/api/purchasing/sku-suppliers`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sku_id: skuId, partner_id: newPartner, price: newPrice === "" ? null : Number(newPrice), currency: newCur,
          is_default: newDefault || rows.length === 0,
          supplier_sku: newSku.trim() || null, purchase_uom_en: newUom.trim() || null, purchase_link: newLink.trim() || null,
        }),
      });
      const j = await res.json();
      if (j.error) { setErr(j.error); return; }
      setNewPartner(""); setNewPrice(""); setNewCur("THB"); setNewDefault(false); setNewSku(""); setNewUom(""); setNewLink(""); setNewTaobao(false);
      await load(); onChanged?.();
    } catch (e) { setErr(String((e as Error).message ?? e)); }
    finally { setBusy(false); }
  };

  const patchRow = async (id: string, changes: Record<string, unknown>) => {
    setBusy(true); setErr(null);
    try {
      const res = await apiFetch(`/api/purchasing/sku-suppliers`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, ...changes }),
      });
      const j = await res.json();
      if (j.error) { setErr(j.error); return; }
      await load(); onChanged?.();
    } catch (e) { setErr(String((e as Error).message ?? e)); }
    finally { setBusy(false); }
  };

  // ใส่/แก้ลิงก์สินค้าของร้าน (taobao ฯลฯ) — กดปุ่มแล้วให้วางลิงก์
  const promptLink = (r: SkuSupplierRow) => {
    if (typeof window === "undefined") return;
    const v = window.prompt(tr(`วางลิงก์สินค้าของร้าน "${r.partner_name}" (taobao / tmall / 1688 ฯลฯ)`, `Paste the product link for "${r.partner_name}" (taobao / tmall / 1688 etc.)`), r.purchase_link ?? "");
    if (v === null) return;   // กดยกเลิก
    const link = v.trim() || null;
    if (link !== (r.purchase_link || null)) void patchRow(r.id, { purchase_link: link });
  };

  const delRow = async (id: string) => {
    setBusy(true); setErr(null);
    try {
      const res = await apiFetch(`/api/purchasing/sku-suppliers?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      const j = await res.json();
      if (j.error) { setErr(j.error); return; }
      await load(); onChanged?.();
    } catch (e) { setErr(String((e as Error).message ?? e)); }
    finally { setBusy(false); }
  };

  // ร้านที่ยังไม่อยู่ในรายการ (กันเลือกซ้ำ)
  const usedIds = new Set(rows.map((r) => r.partner_id));
  const available = suppliers.filter((s) => !usedIds.has(s.id));

  const inp = "h-8 px-2 text-sm border border-slate-200 rounded-md";

  // ยุบไว้ก่อน — โชว์เป็นปุ่ม กดแล้วค่อยขยาย
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)}
        className="w-full h-9 px-3 text-sm text-left text-slate-600 border border-dashed border-slate-300 rounded-lg hover:border-blue-300 hover:text-blue-600 flex items-center gap-2">
        🏪 {t("ร้านที่จำหน่าย + ราคา", "Suppliers + prices")}{loading ? "" : ` (${rows.length} ${t("ร้าน", "suppliers")})`}
        <span className="ml-auto text-blue-500">+ {t("เพิ่ม/เลือกร้าน", "Add/pick supplier")} ▾</span>
      </button>
    );
  }

  return (
    <div className="border border-slate-200 rounded-lg p-3 bg-slate-50/50">
      <div className="flex items-center justify-between mb-2">
        <div className="text-sm font-semibold text-slate-700">🏪 {t("ร้านที่จำหน่าย + ราคา", "Suppliers + prices")}</div>
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-slate-400">{rows.length} {t("ร้าน", "suppliers")} · ⭐ = {t("ร้านหลัก", "main supplier")}</span>
          {!defaultOpen && <button type="button" onClick={() => setOpen(false)} className="text-[11px] text-slate-400 hover:text-slate-600">▴ {t("ซ่อน", "Hide")}</button>}
        </div>
      </div>

      {loading ? (
        <div className="py-4 text-center text-slate-400 text-sm">{t("กำลังโหลด…", "Loading…")}</div>
      ) : rows.length === 0 ? (
        <div className="py-3 text-center text-slate-300 text-sm">{t("ยังไม่มีร้าน — เพิ่มร้านแรกด้านล่าง", "No suppliers yet — add the first one below")}</div>
      ) : (
        <div className="space-y-1.5">
          {rows.map((r) => (
            <div key={r.id} className="bg-white border border-slate-200 rounded-md px-2 py-1.5">
            <div className="flex items-center gap-2">
              <button type="button" title={r.is_default ? t("ร้านหลัก", "Main supplier") : t("ตั้งเป็นร้านหลัก", "Set as main supplier")}
                onClick={() => !r.is_default && void patchRow(r.id, { is_default: true })} disabled={busy}
                className={`text-base leading-none ${r.is_default ? "text-amber-400" : "text-slate-300 hover:text-amber-300"}`}>
                {r.is_default ? "★" : "☆"}
              </button>
              <span className="text-sm text-slate-700 flex-1 min-w-0 truncate">{r.partner_name}</span>
              <input type="number" step="any" defaultValue={r.price ?? ""} disabled={busy}
                onBlur={(e) => { const v = e.target.value === "" ? null : Number(e.target.value); if (v !== r.price) void patchRow(r.id, { price: v }); }}
                className={inp + " w-20 text-right"} placeholder={t("ราคา", "Price")} />
              <select defaultValue={r.currency} disabled={busy}
                onChange={(e) => void patchRow(r.id, { currency: e.target.value })}
                className={inp + " bg-white w-[68px]"}>
                {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              {onUse && (
                <button type="button" onClick={() => onUse(r)}
                  className="h-7 px-2 text-[11px] font-medium bg-blue-600 text-white rounded hover:bg-blue-700 whitespace-nowrap">{t("ใช้ร้านนี้", "Use this supplier")}</button>
              )}
              <button type="button" onClick={() => void delRow(r.id)} disabled={busy}
                className="text-slate-300 hover:text-red-500 text-sm">✕</button>
            </div>
            {/* รหัสของร้าน (เด่น) + ปุ่มลิงก์ร้าน taobao — แต่ละร้านมีรหัส/ลิงก์ของตัวเอง */}
            <div className="flex items-center gap-2 mt-1.5 pl-6 flex-wrap">
              <span className="text-xs text-slate-500 shrink-0">{t("รหัสของร้าน", "Supplier code")}</span>
              <input defaultValue={r.supplier_sku ?? ""} disabled={busy}
                onBlur={(e) => { const v = e.target.value.trim() || null; if (v !== (r.supplier_sku || null)) void patchRow(r.id, { supplier_sku: v }); }}
                className="h-7 w-36 px-2 text-sm border border-slate-300 rounded-md" placeholder="—" title={t("รหัสสินค้าของร้านนี้ (ใช้บนใบ PO ร้านจีน)", "This supplier's product code (used on China POs)")} />
              {/* ร้านออนไลน์: ติ๊ก 🛒 taobao ก่อน ถึงจะมีช่อง/ปุ่มลิงก์ (ร้านทั่วไปไม่ต้องรกตา) */}
              <label className="inline-flex items-center gap-1 text-[11px] text-slate-500 shrink-0" title={t("ร้านออนไลน์ (taobao/1688) → ใส่ลิงก์สินค้าได้", "Online store (taobao/1688) → can add a product link")}>
                <input type="checkbox" checked={!!r.purchase_link || taobaoOn.has(r.id)} disabled={busy}
                  onChange={(e) => {
                    setTaobaoOn((s) => { const n = new Set(s); if (e.target.checked) n.add(r.id); else n.delete(r.id); return n; });
                    if (!e.target.checked && r.purchase_link) void patchRow(r.id, { purchase_link: null });   // ปิด = ล้างลิงก์
                  }} /> 🛒 taobao
              </label>
              {(!!r.purchase_link || taobaoOn.has(r.id)) && (r.purchase_link ? (
                <span className="inline-flex items-center gap-0.5">
                  <a href={r.purchase_link} target="_blank" rel="noreferrer" title={r.purchase_link}
                    className={`h-7 px-2 inline-flex items-center gap-1 text-xs font-medium rounded-md border ${isTaobao(r.purchase_link) ? "border-orange-300 text-orange-600 bg-orange-50 hover:bg-orange-100" : "border-slate-300 text-slate-600 hover:bg-slate-50"}`}>
                    {isTaobao(r.purchase_link) ? `淘 ${t("เปิดร้าน", "Open store")}` : `🔗 ${t("เปิดลิงก์", "Open link")}`}
                  </a>
                  <button type="button" onClick={() => promptLink(r)} disabled={busy} title={t("แก้ลิงก์", "Edit link")}
                    className="h-7 w-7 inline-flex items-center justify-center text-slate-400 hover:text-slate-600 border border-slate-200 rounded-md">✎</button>
                </span>
              ) : (
                <button type="button" onClick={() => promptLink(r)} disabled={busy} title={t("ใส่ลิงก์สินค้าของร้าน (taobao ฯลฯ)", "Add the supplier's product link (taobao etc.)")}
                  className="h-7 px-2 inline-flex items-center gap-1 text-xs text-slate-400 border border-dashed border-slate-300 rounded-md hover:border-orange-300 hover:text-orange-500">🔗 {t("วางลิงก์", "Paste link")}</button>
              ))}
              <span className="text-xs text-slate-500 shrink-0 ml-1">{t("หน่วยซื้อ", "Purchase unit")}</span>
              <div className="w-28">
                <UomPicker value={r.purchase_uom_en} disabled={busy}
                  onChange={(v) => { if (v !== (r.purchase_uom_en || null)) void patchRow(r.id, { purchase_uom_en: v }); }} />
              </div>
            </div>
            {/* บรรทัดรอง: MOQ + leadtime + ขั้นราคา + ประวัติ */}
            <div className="flex items-center gap-3 mt-1 pl-6 text-[11px] text-slate-400 flex-wrap">
              <label className="flex items-center gap-1">MOQ
                <input type="number" step="any" defaultValue={r.moq ?? ""} disabled={busy}
                  onBlur={(e) => { const v = e.target.value === "" ? null : Number(e.target.value); if (v !== r.moq) void patchRow(r.id, { moq: v }); }}
                  className="h-6 w-16 px-1 text-right border border-slate-200 rounded" placeholder="—" /></label>
              <label className="flex items-center gap-1">{t("ส่ง", "Lead")}
                <input type="number" step="1" defaultValue={r.lead_time_days ?? ""} disabled={busy}
                  onBlur={(e) => { const v = e.target.value === "" ? null : Number(e.target.value); if (v !== r.lead_time_days) void patchRow(r.id, { lead_time_days: v }); }}
                  className="h-6 w-12 px-1 text-right border border-slate-200 rounded" placeholder="—" />{t("วัน", "days")}</label>
              <button type="button" onClick={() => setTierEdit(tierEdit?.id === r.id ? null : { id: r.id, tiers: r.price_tiers?.length ? [...r.price_tiers] : [{ qty: 0, price: 0 }] })}
                className="text-blue-600 hover:underline">
                {t("ราคาขั้นบันได", "Tier pricing")}{r.price_tiers?.length ? ` (${r.price_tiers.length})` : ""}
              </button>
              <button type="button" onClick={() => void openHistory(r.id)} className="text-slate-500 hover:text-blue-600 hover:underline">📈 {t("ประวัติ", "History")}</button>
            </div>
            {/* ประวัติราคา */}
            {histId === r.id && (
              <div className="mt-1 pl-6 text-[11px] text-slate-500 space-y-0.5">
                {hist.length === 0 ? <div className="text-slate-300">— {t("ยังไม่มีประวัติการเปลี่ยนราคา", "No price change history yet")} —</div> : hist.map((h) => (
                  <div key={h.id} className="flex items-center gap-2">
                    <span className="text-slate-400">{h.changed_at?.slice(0, 10)}</span>
                    <span>{h.old_price ?? "—"} → <b className="text-slate-700">{h.new_price ?? "—"}</b> {curLabel(h.currency)}</span>
                    {h.changed_by_name && <span className="text-slate-400">· {h.changed_by_name}</span>}
                  </div>
                ))}
              </div>
            )}
            {/* แสดงขั้นราคาแบบย่อ */}
            {r.price_tiers?.length > 0 && tierEdit?.id !== r.id && (
              <div className="mt-1 pl-6 flex flex-wrap gap-1">
                {r.price_tiers.map((t, i) => (
                  <span key={i} className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-600 border border-indigo-100">≥{t.qty.toLocaleString()} → {t.price} {curLabel(r.currency)}</span>
                ))}
              </div>
            )}
            {/* ตัวแก้ขั้นราคา */}
            {tierEdit?.id === r.id && (
              <div className="mt-1.5 pl-6 space-y-1">
                {tierEdit.tiers.map((tier, i) => (
                  <div key={i} className="flex items-center gap-1 text-[11px] text-slate-500">
                    {t("ซื้อ", "Buy")} ≥
                    <input type="number" value={tier.qty || ""} onChange={(e) => setTierEdit((te) => te && { ...te, tiers: te.tiers.map((x, j) => j === i ? { ...x, qty: Number(e.target.value) || 0 } : x) })}
                      className="h-6 w-16 px-1 text-right border border-slate-200 rounded" placeholder={t("จำนวน", "Qty")} />
                    → {t("ราคา", "Price")}
                    <input type="number" step="any" value={tier.price || ""} onChange={(e) => setTierEdit((te) => te && { ...te, tiers: te.tiers.map((x, j) => j === i ? { ...x, price: Number(e.target.value) || 0 } : x) })}
                      className="h-6 w-16 px-1 text-right border border-slate-200 rounded" placeholder={t("ราคา", "Price")} />
                    {curLabel(r.currency)}
                    <button type="button" onClick={() => setTierEdit((te) => te && { ...te, tiers: te.tiers.filter((_, j) => j !== i) })} className="text-slate-300 hover:text-red-500">✕</button>
                  </div>
                ))}
                <div className="flex items-center gap-2 pt-0.5">
                  <button type="button" onClick={() => setTierEdit((te) => te && { ...te, tiers: [...te.tiers, { qty: 0, price: 0 }] })} className="text-[11px] text-slate-500 hover:text-blue-600">+ {t("เพิ่มขั้น", "Add tier")}</button>
                  <button type="button" disabled={busy} onClick={async () => { await patchRow(r.id, { price_tiers: tierEdit.tiers.filter((x) => x.qty > 0) }); setTierEdit(null); }}
                    className="h-6 px-2 text-[11px] font-medium bg-emerald-600 text-white rounded hover:bg-emerald-700 disabled:opacity-40">{t("บันทึกขั้นราคา", "Save tiers")}</button>
                  <button type="button" onClick={() => setTierEdit(null)} className="text-[11px] text-slate-400 hover:text-slate-600">{t("ยกเลิก", "Cancel")}</button>
                </div>
              </div>
            )}
            </div>
          ))}
        </div>
      )}

      {/* ข้อมูลซื้อเดิมของ SKU ที่ยังไม่ได้แปลงเป็นร้าน — กดเติมลงแถวเพิ่มร้านให้เลย (เหลือแค่เลือกร้าน) */}
      {rows.length === 0 && legacy && (
        <div className="mt-2 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-2 flex items-center gap-2 flex-wrap">
          <span className="text-xs text-amber-800">
            📦 {t("มีข้อมูลซื้อเดิมของสินค้านี้:", "Existing purchase info for this product:")}
            {legacy.price != null && <b className="ml-1">{legacy.currency === "RMB" ? "¥" : "฿"}{legacy.price.toLocaleString()}</b>}
            {legacy.purchase_uom_en && <span className="ml-1">· {t("หน่วย", "Unit")} {legacy.purchase_uom_en}</span>}
            {legacy.purchase_link && <span className="ml-1">· {t("มีลิงก์", "Has link")}</span>}
            <span className="text-amber-600"> ({t("ยังไม่ได้ระบุร้าน", "no supplier set")})</span>
          </span>
          <button type="button" onClick={() => {
              if (legacy.price != null) setNewPrice(String(legacy.price));
              setNewCur(legacy.currency === "RMB" ? "RMB" : "THB");
              if (legacy.purchase_uom_en) setNewUom(legacy.purchase_uom_en);
              if (legacy.purchase_link) { setNewTaobao(true); setNewLink(legacy.purchase_link); }
            }}
            className="ml-auto h-7 px-2.5 text-xs font-medium bg-amber-600 text-white rounded-md hover:bg-amber-700">
            ↓ {t("เติมลงช่องด้านล่าง แล้วเลือกร้าน", "Fill in below, then pick a supplier")}
          </button>
        </div>
      )}

      {/* แถวเพิ่มร้าน */}
      <div className="mt-2 pt-2 border-t border-slate-200 flex flex-wrap items-center gap-2">
        <div className="flex-1 min-w-[150px]">
          <SupplierPicker value={newPartner} suppliers={available} placeholder={t("+ เลือกร้าน…", "+ Pick supplier…")}
            onChange={(id) => pickPartner(id)} onAddNew={() => setWizardOpen(true)} />
        </div>
        <input type="number" step="any" value={newPrice} onChange={(e) => setNewPrice(e.target.value)} placeholder={t("ราคา", "Price")} className={inp + " w-20 text-right"} />
        <select value={newCur} onChange={(e) => setNewCur(e.target.value)} className={inp + " bg-white w-[68px]"}>
          {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <input value={newSku} onChange={(e) => setNewSku(e.target.value)} placeholder={t("รหัสร้าน", "Supplier code")} title={t("รหัสสินค้าของร้านนี้", "This supplier's product code")} className={inp + " w-24"} />
        <div className="w-28"><UomPicker value={newUom || null} onChange={(v) => setNewUom(v ?? "")} placeholder={t("หน่วยซื้อ", "Purchase unit")} /></div>
        {/* ติ๊ก Taobao ถึงจะมีช่องใส่ลิงก์ (ร้านทั่วไปไม่ต้องมีลิงก์ ไม่ต้องรกตา) */}
        <label className="flex items-center gap-1 text-[11px] text-slate-600 whitespace-nowrap" title={t("ร้านออนไลน์ (taobao/1688) → ใส่ลิงก์สินค้าได้", "Online store (taobao/1688) → can add a product link")}>
          <input type="checkbox" checked={newTaobao} onChange={(e) => { setNewTaobao(e.target.checked); if (!e.target.checked) setNewLink(""); }} /> 🛒 taobao
        </label>
        {newTaobao && (
          <input value={newLink} onChange={(e) => setNewLink(e.target.value)} placeholder={`🔗 ${t("วางลิงก์ taobao", "Paste taobao link")}`} title={t("ลิงก์สินค้าของร้านนี้", "This supplier's product link")} className={inp + " flex-1 min-w-[150px]"} />
        )}
        <label className="flex items-center gap-1 text-[11px] text-slate-500">
          <input type="checkbox" checked={newDefault} onChange={(e) => setNewDefault(e.target.checked)} /> {t("ร้านหลัก", "Main supplier")}
        </label>
        <button type="button" onClick={addRow} disabled={busy || !newPartner}
          className="h-8 px-3 text-xs font-medium bg-emerald-600 text-white rounded-md hover:bg-emerald-700 disabled:opacity-40">+ {t("เพิ่ม", "Add")}</button>
        <button type="button" onClick={() => setWizardOpen(true)}
          className="h-8 px-2 text-xs text-blue-600 border border-blue-200 rounded-md hover:bg-blue-50">+ {t("ร้านใหม่", "New supplier")}</button>
      </div>

      {err && <div className="mt-2 text-xs text-red-600 bg-red-50 border border-red-100 rounded px-2 py-1">{err}</div>}

      {wizardOpen && (
        <SupplierWizard onClose={() => setWizardOpen(false)}
          onCreated={(p) => {
            setSuppliers((prev) => prev.some((x) => x.id === p.id) ? prev : [...prev, { id: p.id, name: p.name, currency: "THB" }]);
            setNewPartner(p.id); setWizardOpen(false);
          }} />
      )}
    </div>
  );
}
