"use client";

/**
 * แถบ "ข้อมูลสินค้า" ใต้แต่ละรายการที่กำลังนับ (หน้านับสต๊อก · สเปก E8 · เจ้าของเลือก 2026-12-09)
 *   พับ/กางได้ · ช่องต้องมี = กรอบแดง · ควรมี = กรอบเหลือง (ตั้งค่ากลาง lib/stock-count-fill-rules) · กรอกแล้วกรอบหาย
 *   กรอกตอนนับได้เลย — ค่าที่กรอกบันทึกพร้อมผลนับ เป็น "ร่างในรอบ" (erp_stock_count_item_drafts · แบบ A ของ session 3)
 *   ไม่ทับ SKU หลักทันที → ส่งขึ้น SKU หลักผ่านปุ่ม "อัปเดต SKU หลักที่ค้าง" (หน้ายืนยัน เก่า → ใหม่) เหมือนป๊อปแก้รายการ
 *   ช่อง (ครบเหมือนฟอร์มเพิ่มสินค้าใหม่ · เจ้าของเลือกแบบ A 2026-12-18): รูป + AI อ่านขนาดจากรูป + Copy จากสินค้าอื่น · ประเภท · สถานะ · ชื่อ
 *         · ตัวเลือก/สี · หน่วย · ราคาขาย · ร้านค้า + ราคาซื้อ · กว้าง/ยาว/สูง (ใช้ร่วมทุกสีของรุ่น) · วงใน · น้ำหนัก · แท็ก · หมายเหตุ · Parent (ดูอย่างเดียว)
 *   ประเภท/แท็ก ไม่อยู่ในร่าง → ติดที่ SKU ตอนกดบันทึกผลนับ (bulkTag ของกลาง · ย้อนได้) เหมือนป๊อปแก้รายการ
 *   เอาออกตามสเปก C: สีอะไหล่ · รายละเอียด (ค่าเดิมในร่าง/SKU ไม่ถูกลบ)
 */
import { useEffect, useState } from "react";
import { Icon } from "@/components/icon";
import { apiFetch } from "@/lib/api";
import { compactDraft, masterValues, type CountDraft, type DraftData, type EditFieldKey, type SkuMaster } from "@/lib/count-item-edit";
import { cleanFillRules, FILL_FIELD_LABEL, FILL_RULES_DEFAULT, fillGaps, type FillField, type FillPresence, type FillRules } from "@/lib/stock-count-fill-rules";


/* ── ตั้งค่าต้องมี/ควรมี (โหลดครั้งเดียวต่อหน้า · ใช้ร่วมกับตาราง "ต้องเติม") ── */
let rulesCache: Promise<{ rules: FillRules; canEdit: boolean }> | null = null;
export function loadFillRules(force = false) {
  if (!rulesCache || force) {
    rulesCache = apiFetch("/api/inventory/count/fill-rules").then((r) => r.json())
      .then((j) => ({ rules: cleanFillRules(j?.rules), canEdit: !!j?.canEdit }))
      .catch(() => ({ rules: FILL_RULES_DEFAULT, canEdit: false }));
  }
  return rulesCache;
}
export function useFillRules(): [FillRules, boolean, () => void] {
  const [st, setSt] = useState<{ rules: FillRules; canEdit: boolean }>({ rules: FILL_RULES_DEFAULT, canEdit: false });
  const [tick, setTick] = useState(0);
  useEffect(() => { let alive = true; void loadFillRules(tick > 0).then((v) => { if (alive) setSt(v); }); return () => { alive = false; }; }, [tick]);
  return [st.rules, st.canEdit, () => setTick((t) => t + 1)];
}

export const TONE_CLS = { red: "border-red-400 ring-1 ring-red-100", amber: "border-amber-400 ring-1 ring-amber-100" } as const;
export const toneCls = (t: "red" | "amber" | null) => (t ? TONE_CLS[t] : "border-slate-200");

/* ── ค่าในแถบ (SKU เดิม) ── */
/** ประเภท/แท็ก (product_families) — base = ค่าตอนเปิด · null = ยังไม่ได้โหลด/ไม่แตะ */
export type StripFams = { type: string; tags: string[]; base: { type: string; tags: string[] } };
export type StripValue = { form: Record<EditFieldKey, string>; added: { key: string }[]; primary: string | null; uploading: number; fams?: StripFams | null };
/** ประเภท/แท็กที่ต้องเพิ่ม/เอาออกจาก SKU (null = ไม่เปลี่ยน) */
export function stripFamChange(v: StripValue): { add: string[]; remove: string[] } | null {
  if (!v.fams) return null;
  const before = new Set([v.fams.base.type, ...v.fams.base.tags].filter(Boolean));
  const after = new Set([v.fams.type, ...v.fams.tags].filter(Boolean));
  const add = [...after].filter((x) => !before.has(x)), remove = [...before].filter((x) => !after.has(x));
  return add.length || remove.length ? { add, remove } : null;
}

const str = (v: unknown) => (v == null ? "" : String(v));
export function stripFrom(master: SkuMaster, draft?: CountDraft | null): StripValue {
  const base = { ...masterValues(master), ...(draft?.data ?? {}) } as Record<string, unknown>;
  const form = {} as Record<EditFieldKey, string>;
  for (const k of Object.keys(masterValues(master)) as EditFieldKey[]) form[k] = str(base[k]);
  return { form, added: draft?.data.images_add ?? [], primary: draft?.data.primary ?? null, uploading: 0 };
}
/** ร่างที่จะบันทึก (เก็บเฉพาะช่องที่ต่างจาก SKU หลัก · รูปที่ลบ/ช่องที่ซ่อนจากร่างเดิมคงไว้) */
export function stripDraft(master: SkuMaster, draft: CountDraft | null | undefined, v: StripValue): DraftData {
  const raw: DraftData = { ...(draft?.data ?? {}) };
  for (const k of Object.keys(v.form) as EditFieldKey[]) raw[k] = v.form[k];
  raw.images_add = v.added; raw.primary = v.primary;
  return compactDraft(master, raw);
}
export function stripDirty(master: SkuMaster, draft: CountDraft | null | undefined, v: StripValue): boolean {
  return JSON.stringify(stripDraft(master, draft, v)) !== JSON.stringify(compactDraft(master, draft?.data ?? {}));
}
export function skuPresence(master: SkuMaster, v: StripValue): FillPresence {
  return {
    photo: master.image_count > 0 || !!master.cover_image_r2_key || v.added.length > 0,
    supplier: !!v.form.buy_partner_id, buy_price: v.form.buy_price.trim() !== "", uom: !!v.form.uom_id, parent: !!master.parent_sku_id, note: v.form.note.trim() !== "",
  };
}

/** ส่งรูป (ย่อก่อน) → r2 key · ใช้ทั้ง SKU เดิม (ร่าง images_add) และสินค้าใหม่ (images) */
export async function uploadCountPhotos(files: File[]): Promise<{ keys: string[]; errors: string[] }> {
  const keys: string[] = [], errors: string[] = [];
  // ตัวย่อ/ส่งรูปโหลดตอนส่งจริงเท่านั้น (หน้านับไม่ต้องลากชุดรูปเข้ามาตอนเปิด)
  const { prepareResizedImage, uploadPreparedImage } = await import("@/components/image-attach");
  for (const f of files) {
    try {
      let p = f; try { p = await prepareResizedImage(f, 1600); } catch { /* ส่งตัวเดิม */ }
      keys.push((await uploadPreparedImage(p, { folder: "stock-count" })).r2_key);
    } catch (e) { errors.push(e instanceof Error ? e.message : "ส่งรูปไม่สำเร็จ"); }
  }
  return { keys, errors };
}

/* ── หัวแถบ (พับ/กาง + ขาดกี่ช่อง) ── */
export function StripHeader({ open, onToggle, gaps }: { open: boolean; onToggle: () => void; gaps: { required: FillField[]; recommended: FillField[] } }) {
  const n = gaps.required.length + gaps.recommended.length;
  return (
    <button type="button" onClick={onToggle} aria-expanded={open}
      className="flex w-full items-center gap-2 rounded-lg bg-slate-50 px-3 py-1.5 text-left text-sm hover:bg-slate-100">
      <span className={`h-2 w-2 shrink-0 rounded-full ${gaps.required.length ? "bg-red-500" : gaps.recommended.length ? "bg-amber-400" : "bg-emerald-500"}`} />
      <span className="font-medium text-slate-700">ข้อมูลสินค้า</span>
      <span className="min-w-0 flex-1 truncate text-xs">
        {n === 0 ? <span className="text-emerald-700">ครบแล้ว</span> : (
          <>
            {gaps.required.length > 0 && <span className="text-red-600">ขาด {gaps.required.map((f) => FILL_FIELD_LABEL[f]).join(" · ")}</span>}
            {gaps.required.length > 0 && gaps.recommended.length > 0 && <span className="text-slate-300"> | </span>}
            {gaps.recommended.length > 0 && <span className="text-amber-700">ควรมี {gaps.recommended.map((f) => FILL_FIELD_LABEL[f]).join(" · ")}</span>}
          </>
        )}
      </span>
      <Icon name="chevron-down" className={`shrink-0 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`} />
    </button>
  );
}

export { fillGaps };
