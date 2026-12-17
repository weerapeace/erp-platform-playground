"use client";

/**
 * PrCreateModal — ของกลาง: "สร้างใบขอซื้อ" จากรายการ SKU ที่เลือกมาแล้ว (1 ตัว หรือหลายตัว) จากหน้าไหนก็ได้
 *
 * ผู้เรียกส่ง SKU มา → ผู้ใช้ใส่จำนวนต่อรายการ + เหตุผล (บังคับ เหมือนหน้าขอซื้อ) → บันทึก
 * บันทึกผ่าน API กลางตัวเดียวกับหน้า 🛒 ขอซื้อ: POST /api/purchasing/create-pr
 *   (ตรวจสิทธิ์ pr.create · ออกเลขกลาง · เติมร้าน+ราคาจากร้านหลัก ★ ของ SKU ให้เอง · audit · แจ้งเตือนผู้อนุมัติ)
 * 1 รายการ = 1 ใบขอซื้อ (สถานะ "รออนุมัติ")
 *
 * เตือน "สั่งซ้ำ" ด้วยของเดิม: /api/purchasing/sku-open-orders + DupOrderBadge (ไม่บล็อก แค่เตือน)
 * ของกลางที่ใช้: ERPModal · RelationPicker (lookup pr_reason) · HoverImage · useAuth · useToast · apiFetch
 * ใช้ที่: แท็บ 🎨 Swatch (กดชิ้นบนรูป → ขอซื้อ / เลือกหลายรายการ) · หน้าสต็อกขายออนไลน์ (สั่งซื้อเติมคลังออนไลน์)
 *
 * stockTarget (เจ้าของเลือก 2026-12-17 · ซื้อสินค้าสำเร็จรูปเข้าคลังออนไลน์):
 *   ใบจำ "รับเข้าคลังไหน" + "ซื้อในนามบริษัทไหน" → ใบสั่งซื้อ/ตอนรับของลงคลังนั้นเอง (ไม่ต้องเปลี่ยนคลังตอนรับ)
 *   ร้าน: ร้านประจำบริษัท (companies.default_supplier_partner_id เช่น หลุยส์ → ISG) · ร้านหลักของสินค้า · หรือเลือกร้านอื่น
 *   subtractOpen = หักจำนวนที่สั่งค้างอยู่ออกจากจำนวนแนะนำ (ครั้งเดียวตอนเปิด · แก้เองได้)
 */

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/components/auth";
import { useToast } from "@/components/toast";
import { ERPModal } from "@/components/modal";
import { HoverImage } from "@/components/hover-image";
import { RelationPicker } from "@/components/relation-picker";
import { DupOrderBadge, type OpenOrder } from "@/app/purchasing/dup-order";
import { CompanySelect, useCompanies } from "@/components/company-filter";
import { SupplierPicker, usePartnerSuppliers } from "@/components/supplier-picker";
import { useT } from "@/components/i18n";

/** ปลายทางการซื้อ: รับเข้าคลังไหน (เช่น WH-ONLINE) */
export type PrStockTarget = { warehouseCode: string; label: string; label_en: string };
type SupplierMode = "company" | "sku" | "other";
const BUY_COMPANY_KEY = "pr-create-buy-company";

export type PrCreateItem = {
  sku_id: string; code: string; name: string;
  image?: string | null;       // URL รูปย่อ (ไว้โชว์)
  image_key?: string | null;   // R2 key (เก็บลงใบขอซื้อ)
  uom?: string | null;
  /** จำนวนตั้งต้น (ไม่ใส่ = 1) — เช่น หน้าแนะนำสั่งซื้อส่งจำนวนที่ควรสั่งมาให้ */
  qty?: number | null;
};
// ownReason = เปิดช่อง "เหตุผลเฉพาะรายการนี้" · ไม่ได้ตั้ง = ใช้เหตุผลรวมของใบ
type Row = PrCreateItem & { qty: number; ownReason?: boolean; reasonId?: string | null; reasonText?: string; openQty?: number };

export function PrCreateModal({ items, sourceNote, onClose, onCreated, stockTarget, defaultReason, subtractOpen }: {
  items: PrCreateItem[];
  /** ข้อความบอกที่มา เก็บลงหมายเหตุของทุกใบ เช่น "จาก Swatch: หนัง PU ชุด A" */
  sourceNote?: string | null;
  onClose: () => void;
  onCreated?: (count: number) => void;
  /** ซื้อเข้าคลังนี้ (มีค่า = โชว์ช่องบริษัท/ร้าน + ใบจำคลังปลายทาง) */
  stockTarget?: PrStockTarget | null;
  /** เหตุผลตั้งต้น (ข้อความ) เช่น "เติมคลังออนไลน์" — เปลี่ยนได้ */
  defaultReason?: string | null;
  /** หักจำนวนที่สั่งค้าง (ใบขอซื้อ/ใบสั่งซื้อที่ยังไม่รับครบ) ออกจากจำนวนตั้งต้น */
  subtractOpen?: boolean;
}) {
  const toast = useToast();
  const t = useT();
  const companies = useCompanies();
  const [companyId, setCompanyId] = useState<string | null>(null);
  const [supMode, setSupMode] = useState<SupplierMode>("company");
  const [otherSup, setOtherSup] = useState<{ id: string; name: string } | null>(null);
  const [suppliers] = usePartnerSuppliers(!!stockTarget && supMode === "other");
  // บริษัทตั้งต้น = ที่เลือกครั้งก่อน (จำต่อเครื่อง) → ไม่งั้นบริษัทตั้งต้นของระบบ
  useEffect(() => {
    if (!stockTarget || !companies.length || companyId) return;
    let saved: string | null = null;
    try { saved = localStorage.getItem(BUY_COMPANY_KEY); } catch { /* โหมดส่วนตัว */ }
    setCompanyId(companies.find((c) => c.id === saved)?.id ?? companies.find((c) => c.isDefault)?.id ?? companies[0].id);
  }, [stockTarget, companies, companyId]);
  const company = companies.find((c) => c.id === companyId) ?? null;
  const companySup = company?.defaultSupplierId ? company.defaultSupplierName || t("ร้านประจำ", "Default supplier") : null;
  // บริษัทไม่มีร้านประจำ → ใช้ร้านหลักของสินค้าแทน
  const effMode: SupplierMode = supMode === "company" && !companySup ? "sku" : supMode;
  const { user, can } = useAuth();
  const canCreate = can("pr.create");
  const [rows, setRows] = useState<Row[]>(() => items.map((i) => ({ ...i, qty: i.qty != null && i.qty > 0 ? Math.round(i.qty) : 1 })));
  const [reasonId, setReasonId] = useState<string | null>(null);
  const [reasonText, setReasonText] = useState(defaultReason ?? "");
  const [note, setNote] = useState("");
  const [urgent, setUrgent] = useState(false);
  const [useDate, setUseDate] = useState("");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [dups, setDups] = useState<Record<string, OpenOrder[]>>({});

  // เตือนสั่งซ้ำ — สินค้าที่มีใบขอซื้อค้างอยู่
  useEffect(() => {
    const ids = items.map((i) => i.sku_id);
    if (!ids.length) return;
    apiFetch("/api/purchasing/sku-open-orders", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sku_ids: ids }) })
      .then((r) => r.json()).then((j) => {
        const d = (j.data ?? {}) as Record<string, OpenOrder[]>;
        setDups(d);
        // หักที่สั่งค้างออกจากจำนวนแนะนำ (เฉพาะแถวที่ผู้เรียกส่งจำนวนมา) — ไม่ต่ำกว่า 1
        if (subtractOpen) setRows((p) => p.map((r) => {
          const open = (d[r.sku_id] ?? []).reduce((s, o) => s + (Number(o.qty) || 0), 0);
          const base = items.find((i) => i.sku_id === r.sku_id)?.qty;
          return open > 0 && base != null && r.qty === Math.round(base) ? { ...r, qty: Math.max(1, Math.round(base - open)), openQty: open } : r;
        }));
      }).catch(() => {});
  }, [items, subtractOpen]);

  const setQty = (id: string, q: number) => setRows((p) => p.map((r) => (r.sku_id === id ? { ...r, qty: Math.max(0, Math.round(q * 100) / 100) } : r)));
  /** ปุ่ม −/+ : คิดจากค่าล่าสุดใน state (กดรัว ๆ แล้วไม่นับตก) */
  const bump = (id: string, d: number) => setRows((p) => p.map((r) => (r.sku_id === id ? { ...r, qty: Math.max(0, Math.round(((Number(r.qty) || 0) + d) * 100) / 100) } : r)));
  const patchRow = (id: string, p: Partial<Row>) => setRows((prev) => prev.map((r) => (r.sku_id === id ? { ...r, ...p } : r)));
  /** เหตุผลที่ใช้จริงของรายการ: เหตุผลเฉพาะรายการ (ถ้าตั้ง) → ไม่งั้นใช้เหตุผลรวม */
  const reasonOf = (r: Row) => (r.ownReason && r.reasonText ? r.reasonText : reasonText);
  const badQty = rows.some((r) => !(r.qty > 0));
  const missingReason = rows.filter((r) => !reasonOf(r)).length;
  const allOwn = rows.length > 0 && rows.every((r) => r.ownReason && !!r.reasonText);   // ทุกรายการมีเหตุผลของตัวเอง → เหตุผลรวมไม่บังคับ
  const supMissing = !!stockTarget && effMode === "other" && !otherSup;
  const valid = canCreate && rows.length > 0 && !badQty && missingReason === 0 && !supMissing;
  const dirty = !!reasonText || !!note || urgent || rows.some((r) => r.qty !== 1 || !!r.reasonText) || rows.length !== items.length;

  const save = async () => {
    if (!valid || saving) return;
    setSaving(true); setErr(null);
    try {
      const fullNote = [note.trim(), sourceNote?.trim()].filter(Boolean).join(" · ") || null;
      const res = await apiFetch("/api/purchasing/create-pr", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          actor: user?.name,
          items: rows.map((r) => ({
            sku_id: r.sku_id, item_name: r.name || r.code, qty: r.qty, uom: r.uom ?? null,
            image_key: r.image_key ?? null, note: fullNote, reason: reasonOf(r),
            is_urgent: urgent, needed_date: urgent && useDate ? useDate : null,
            ...(stockTarget ? {
              company_id: companyId, target_warehouse_code: stockTarget.warehouseCode,
              use_company_supplier: effMode === "company",
              seller_name: effMode === "other" ? otherSup?.name ?? null : null,
            } : {}),
          })),
        }),
      });
      const j = await res.json();
      if (j.error) throw new Error(j.error);
      const n = Number(j.created ?? rows.length);
      if (stockTarget && companyId) { try { localStorage.setItem(BUY_COMPANY_KEY, companyId); } catch { /* ไม่เป็นไร */ } }
      toast.success(stockTarget
        ? t(`สร้างใบขอซื้อ ${n} ใบแล้ว — รออนุมัติ · รับของแล้วเข้า${stockTarget.label}`, `Created ${n} purchase request(s) — waiting approval · goods will go into the ${stockTarget.label_en}`)
        : `สร้างใบขอซื้อ ${n} ใบแล้ว — รออนุมัติ`);
      onCreated?.(n);
      onClose();
    } catch (e) { setErr(e instanceof Error ? e.message : "สร้างใบขอซื้อไม่สำเร็จ"); }
    finally { setSaving(false); }
  };

  return (
    <ERPModal open onClose={() => !saving && onClose()} size="md" storageKey="pr-create-modal" hasUnsavedChanges={dirty} loading={saving}
      title={`🛒 สร้างใบขอซื้อ (${rows.length} รายการ)`}
      footer={
        <>
          <a href="/purchasing" target="_blank" rel="noopener noreferrer" className="mr-auto text-xs text-blue-600 hover:underline">เปิดหน้าขอซื้อ ↗</a>
          <button onClick={onClose} disabled={saving} className="h-9 px-4 text-sm border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 disabled:opacity-50">ยกเลิก</button>
          <button onClick={() => void save()} disabled={!valid || saving}
            title={!canCreate ? "คุณไม่มีสิทธิ์สร้างใบขอซื้อ" : missingReason > 0 ? `ยังไม่ได้เลือกเหตุผลที่ขอซื้อ (${missingReason} รายการ)` : badQty ? "จำนวนต้องมากกว่า 0" : undefined}
            className="h-9 px-5 text-sm font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50">
            {saving ? "กำลังบันทึก…" : `สร้างใบขอซื้อ ${rows.length} ใบ`}
          </button>
        </>
      }>
      <div className="space-y-3">
        {!canCreate && <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-sm text-rose-700">คุณไม่มีสิทธิ์สร้างใบขอซื้อ — ติดต่อผู้ดูแลระบบเพื่อขอสิทธิ์ “สร้างใบขอซื้อ”</div>}
        {err && <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-sm text-rose-700">⚠ {err}</div>}

        {/* ซื้อเข้าคลัง: บริษัทผู้ซื้อ + ร้าน (เจ้าของเลือก 2026-12-17) */}
        {stockTarget && (
          <div className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50/50 p-2.5">
            <div className="text-sm text-emerald-800">{t("รับของแล้วเข้า", "Goods go into")} <b>{t(stockTarget.label, stockTarget.label_en)}</b> <span className="font-mono text-[11px] text-emerald-700">({stockTarget.warehouseCode})</span> {t("อัตโนมัติ", "automatically")}</div>
            <div className="grid gap-2 sm:grid-cols-[auto_1fr] sm:items-center">
              <label className="text-xs font-medium text-slate-600">{t("ซื้อในนามบริษัท", "Buying as")}</label>
              <CompanySelect companies={companies} value={companyId} onChange={setCompanyId} disabled={saving} className="w-full" />
              <label className="text-xs font-medium text-slate-600">{t("ร้าน", "Supplier")}</label>
              <div className="flex flex-wrap gap-1.5">
                {companySup && (
                  <button type="button" onClick={() => setSupMode("company")} disabled={saving}
                    className={`h-8 rounded-lg border px-2.5 text-xs ${effMode === "company" ? "border-blue-400 bg-blue-50 text-blue-800" : "border-slate-200 bg-white text-slate-600"}`}>{t("ร้านประจำ", "Default")}: {companySup}</button>
                )}
                <button type="button" onClick={() => setSupMode("sku")} disabled={saving}
                  className={`h-8 rounded-lg border px-2.5 text-xs ${effMode === "sku" ? "border-blue-400 bg-blue-50 text-blue-800" : "border-slate-200 bg-white text-slate-600"}`}>{t("ร้านหลักของสินค้า", "Product's main supplier")}</button>
                <button type="button" onClick={() => setSupMode("other")} disabled={saving}
                  className={`h-8 rounded-lg border px-2.5 text-xs ${effMode === "other" ? "border-blue-400 bg-blue-50 text-blue-800" : "border-slate-200 bg-white text-slate-600"}`}>{t("ร้านอื่น…", "Other…")}</button>
              </div>
            </div>
            {effMode === "other" && (
              <SupplierPicker value={otherSup?.id ?? ""} suppliers={suppliers} disabled={saving}
                onChange={(id, name) => setOtherSup(id ? { id, name } : null)} placeholder={t("— เลือกร้าน —", "— Pick a supplier —")} />
            )}
            {supMissing && <p className="text-[11px] text-rose-600">{t("เลือกร้านก่อน", "Pick a supplier first")}</p>}
          </div>
        )}

        {/* รายการ + จำนวน */}
        <ul className="divide-y divide-slate-100 border border-slate-200 rounded-lg max-h-[42vh] overflow-y-auto">
          {rows.map((r) => (
            <li key={r.sku_id} className="px-2.5 py-2">
             <div className="flex items-center gap-2">
              <HoverImage url={r.image ?? null} size={40} rounded="rounded-lg" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="font-mono text-[11px] text-slate-500 truncate">{r.code}</span>
                  <DupOrderBadge orders={dups[r.sku_id]} />
                  {!!r.openQty && <span className="text-[10.5px] text-slate-500">{t(`หักที่สั่งค้าง ${r.openQty} แล้ว`, `minus ${r.openQty} on order`)}</span>}
                </div>
                <div className="text-sm text-slate-800 truncate" title={r.name}>{r.name || "—"}</div>
              </div>
              <div className="flex items-stretch gap-1 shrink-0">
                <button type="button" aria-label="ลดจำนวน" onClick={() => bump(r.sku_id, -1)} disabled={saving}
                  className="w-9 h-9 flex items-center justify-center text-xl text-slate-600 border border-slate-200 rounded-md hover:bg-slate-50 select-none">−</button>
                <input type="number" inputMode="decimal" min={0} step="any" value={r.qty} disabled={saving}
                  onFocus={(e) => e.target.select()} onChange={(e) => setQty(r.sku_id, Number(e.target.value))}
                  className={`w-16 h-9 px-1 text-center text-sm font-medium border rounded-md tabular-nums ${r.qty > 0 ? "border-slate-200" : "border-rose-300 bg-rose-50"}`} />
                <button type="button" aria-label="เพิ่มจำนวน" onClick={() => bump(r.sku_id, 1)} disabled={saving}
                  className="w-9 h-9 flex items-center justify-center text-xl text-slate-600 border border-slate-200 rounded-md hover:bg-slate-50 select-none">+</button>
              </div>
              <span className="w-10 text-[11px] text-slate-400 truncate shrink-0" title={r.uom ?? ""}>{r.uom ?? ""}</span>
              {rows.length > 1 && (
                <button type="button" onClick={() => setRows((p) => p.filter((x) => x.sku_id !== r.sku_id))} disabled={saving}
                  className="w-7 h-7 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 shrink-0" title="เอารายการนี้ออก">✕</button>
              )}
             </div>
              {/* เหตุผลเฉพาะรายการ (ไม่บังคับ) — มีเมื่อขอซื้อหลายรายการ · ไม่ตั้ง = ใช้เหตุผลรวมด้านล่าง */}
              {rows.length > 1 && (
                <div className="mt-1.5 pl-12">
                  {r.ownReason ? (
                    <div className="flex items-center gap-1.5">
                      <div className="flex-1 min-w-0">
                        <RelationPicker value={r.reasonId ?? null}
                          onChange={(id, opt) => patchRow(r.sku_id, { reasonId: id, reasonText: opt?.label ?? "" })}
                          config={{ target_table: "erp_lookups", target_label_field: "name", lookup_type: "pr_reason" }}
                          placeholder="เหตุผลของรายการนี้" disabled={saving} />
                      </div>
                      <button type="button" onClick={() => patchRow(r.sku_id, { ownReason: false, reasonId: null, reasonText: "" })} disabled={saving}
                        className="h-8 px-2 text-[11px] rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 shrink-0" title="กลับไปใช้เหตุผลรวม">ใช้เหตุผลรวม</button>
                    </div>
                  ) : (
                    <button type="button" onClick={() => patchRow(r.sku_id, { ownReason: true })} disabled={saving}
                      className="text-[11px] text-blue-600 hover:underline">✎ ตั้งเหตุผลเฉพาะรายการนี้</button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
        {Object.keys(dups).some((k) => rows.some((r) => r.sku_id === k) && (dups[k]?.length ?? 0) > 0) && (
          <p className="text-[11.5px] text-amber-700">⚠️ รายการที่มีป้าย “เคยสั่ง” มีใบขอซื้อที่ยังค้างอยู่ — ตรวจก่อนว่าไม่ได้สั่งซ้ำ (ยังกดสร้างได้)</p>
        )}

        {/* เหตุผล (บังคับ) */}
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">เหตุผลที่ขอซื้อ {!allOwn && <span className="text-rose-500">*</span>} <span className="font-normal text-slate-400">{rows.length > 1 ? "(ใช้กับทุกรายการที่ไม่ได้ตั้งเหตุผลเฉพาะ)" : ""}</span></label>
          <RelationPicker value={reasonId}
            onChange={(id, opt) => { setReasonId(id); setReasonText(opt?.label ?? ""); }}
            config={{ target_table: "erp_lookups", target_label_field: "name", lookup_type: "pr_reason" }}
            placeholder="เลือกเหตุผล (พิมพ์เพื่อเพิ่มใหม่)" required={!allOwn} hasError={missingReason > 0 && !reasonText} />
          {missingReason > 0 && <p className="mt-1 text-[11px] text-rose-500">* ยังมี {missingReason} รายการที่ไม่มีเหตุผล — เลือกเหตุผลรวมตรงนี้ หรือตั้งเหตุผลเฉพาะที่รายการนั้น</p>}
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">หมายเหตุ (ถ้ามี)</label>
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="เช่น สีพิเศษ / ขอตัวอย่างก่อน" disabled={saving}
            className="w-full h-9 px-3 text-sm border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-200" />
          {sourceNote && <p className="mt-1 text-[11px] text-slate-400">ระบบจะต่อท้ายให้อัตโนมัติ: “{sourceNote}”</p>}
        </div>

        <div>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={urgent} onChange={(e) => setUrgent(e.target.checked)} disabled={saving} className="rounded border-slate-300" />
            <span className="font-medium">⚡ ส่งด่วน</span>
          </label>
          {urgent && (
            <div className="mt-2">
              <label className="block text-xs font-medium text-slate-600 mb-1">วันที่ใช้งาน (ถ้ามี)</label>
              <input type="date" value={useDate} onChange={(e) => setUseDate(e.target.value)} disabled={saving}
                className="w-full h-9 px-3 text-sm border border-amber-200 bg-amber-50/40 rounded-md" />
            </div>
          )}
        </div>
      </div>
    </ERPModal>
  );
}
