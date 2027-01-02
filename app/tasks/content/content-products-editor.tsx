"use client";

// ============================================================
// สินค้าเพิ่มเติมในโพสต์ (ของกลาง — ใช้ทั้งฟอร์มสร้างคอนเทนต์และ drawer)
// 1 คอนเทนต์โปรโมทได้หลายสินค้า: ตัวหลัก = ช่อง SKU/Parent เดิม (สี/ราคา/ลิงก์เต็มรูปแบบ)
// ตัวที่เหลือ = รายการนี้ (Parent + เลือกสีย่อยได้) · ลากสลับลำดับ · ⭐ สลับขึ้นเป็นตัวหลัก · ✕ เอาออก
// เก็บลง erp_creative_content_products (ตัวหลัก is_primary แถวแรก) ผ่าน payload `products`
// ============================================================

import { useEffect, useRef } from "react";
import { ParentSkuPicker, type ParentSkuPickerValue, type SkuPickerValue } from "@/components/pickers";
import { useDragReorder, moveItem, DragHandle } from "@/components/sortable-list";
import { r2ImageUrl } from "@/lib/r2-image";
import { useT } from "@/components/i18n";
import { getParentSkuChildren, type ParentSkuChild, type ContentProduct } from "../data";
import { platformLabel } from "../use-options";
import { Icon } from "@/components/icon";
import { activeChildren, multiProductVars as coreMultiProductVars, type ExtraProduct, type PrimaryProductVars } from "@/lib/content-caption-core";

// ชนิดข้อมูล + ตัวคิดสี/ราคา/ลิงก์หลายสินค้า = แกนกลาง lib/content-caption-core (เซิร์ฟเวอร์ใช้ตัวเดียวกันตอน AI โพสต์)
export type { ProductLink, ExtraProduct, PrimaryProductVars } from "@/lib/content-caption-core";
export { extrasFromDetail, activeChildren } from "@/lib/content-caption-core";

/** payload ที่ API รับ (ตัวหลักต้องอยู่หน้าสุด — ผู้เรียกใส่เอง) */
export const extraToPayload = (e: ExtraProduct) => ({ parent_sku_id: e.parent?.id ?? null, sku_id: e.sku?.id ?? null, sku_ids: e.sku ? [] : e.skuIds });

/** กดชิปสี (เลือกได้หลายสี): 1 สี = sku เดี่ยว · ≥2 สี = skuIds · 0 สี = ทุกสี — ใช้ทั้งตัวหลัก (drawer/ฟอร์มสร้าง) และสินค้าเพิ่มเติม */
export function toggleChildSelection(cur: { sku: ParentSkuChild | null; skuIds: string[] }, c: ParentSkuChild, children: ParentSkuChild[]): { sku: ParentSkuChild | null; skuIds: string[] } {
  const ids = cur.sku ? [cur.sku.id] : cur.skuIds;
  const next = ids.includes(c.id) ? ids.filter((x) => x !== c.id) : [...ids, c.id];
  if (next.length === 1) return { sku: children.find((x) => x.id === next[0]) ?? null, skuIds: [] };
  return { sku: null, skuIds: next };
}
/** SKU ลูก → ค่าของ SkuPicker (ตอนสลับขึ้นเป็นตัวหลัก) */
export function childToSkuValue(c: ParentSkuChild, parent: ParentSkuPickerValue | null): SkuPickerValue {
  return { id: c.id, code: c.code, name: c.name, color: c.color_th ?? c.color_en ?? null, list_price: c.list_price, fake_price: c.fake_price, image_key: c.image_key, image_url: c.image_key ? r2ImageUrl(c.image_key, 80) : null,
    parent_sku_id: parent?.id ?? null, parent_code: parent?.code ?? null, parent_name: parent?.name ?? null } as SkuPickerValue;
}
/** ค่าของ SkuPicker → SKU ลูก (ตอนตัวหลักเดิมถอยไปเป็นสินค้าเพิ่มเติม) */
export function skuValueToChild(s: SkuPickerValue): ParentSkuChild {
  const sv = s as SkuPickerValue & { color_en?: string | null; color_th?: string | null };
  return { id: s.id, code: s.code, name: s.name, color_en: sv.color_en ?? null, color_th: sv.color_th ?? s.color ?? null, list_price: s.list_price ?? null, fake_price: s.fake_price ?? null, image_key: s.image_key ?? null };
}

/** ตัวแปรแคปชั่นเมื่อมีหลายสินค้า — ชื่อแพลตฟอร์มตามที่โหลดไว้ในหน้า (ตัวคิดจริงอยู่ที่แกนกลาง) */
export const multiProductVars = (primary: PrimaryProductVars, extras: ExtraProduct[], colorSource: "th" | "en") => coreMultiProductVars(primary, extras, colorSource, platformLabel);

export function ExtraProductsEditor({ items, onChange, colorSource = "th", onMakePrimary, onOpenParent, excludeParentIds = [], onDuplicate, hint, title, placeholder, multi = false, firstIsMain = false }: {
  items: ExtraProduct[];
  onChange: (next: ExtraProduct[]) => void;
  colorSource?: "th" | "en";
  onMakePrimary?: (index: number) => void;    // ⭐ สลับตัวนี้ขึ้นเป็นตัวหลัก (ผู้เรียกจัดการช่อง SKU/Parent เอง)
  onOpenParent?: (parentId: string) => void;  // ↗ เปิด drawer Parent
  excludeParentIds?: (string | null | undefined)[];   // Parent ที่ห้ามเพิ่มซ้ำ (เช่น ตัวหลัก)
  onDuplicate?: () => void;
  hint?: string;
  title?: string;
  placeholder?: string;
  multi?: boolean;          // ติ๊กเพิ่มได้หลายรุ่นทีเดียว
  firstIsMain?: boolean;    // รายการนี้คือสินค้าทั้งหมดของโพสต์ ตัวแรก = ตัวหลัก (ป๊อปสร้างคอนเทนต์)
}) {
  const t = useT();
  const { rowProps, handleProps, rowCls } = useDragReorder((from, to) => onChange(moveItem(items, from, to)));
  const latest = useRef(items); latest.current = items;

  // โหลด SKU ลูกของ Parent ที่ยังไม่มี (ไว้เลือกสี + สี/ราคาใน {color}/{price}) — ใช้ ref กัน state เก่าทับกันตอนโหลดพร้อมกันหลายตัว
  const pending = items.filter((i) => i.parent?.id && !i.childrenLoaded).map((i) => i.key).join("|");
  useEffect(() => {
    const todo = latest.current.filter((i) => i.parent?.id && !i.childrenLoaded);
    if (!todo.length) return;
    let live = true;
    for (const it of todo) {
      getParentSkuChildren(it.parent!.id).then((cs) => {
        if (!live) return;
        onChange(latest.current.map((x) => x.key === it.key ? { ...x, children: cs, childrenLoaded: true, sku: x.sku ? (cs.find((c) => c.id === x.sku!.id) ?? x.sku) : null } : x));
      }).catch(() => { if (live) onChange(latest.current.map((x) => x.key === it.key ? { ...x, childrenLoaded: true } : x)); });
    }
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending]);

  const add = (v: ParentSkuPickerValue | null) => {
    if (!v) return;
    if (excludeParentIds.includes(v.id) || items.some((i) => i.parent?.id === v.id)) { onDuplicate?.(); return; }
    onChange([...items, { key: `n-${v.id}-${Date.now()}`, parent: v, sku: null, skuIds: [], children: [], childrenLoaded: false, links: [] }]);
  };
  const addMany = (vs: ParentSkuPickerValue[]) => {
    const fresh = vs.filter((v) => !excludeParentIds.includes(v.id) && !items.some((i) => i.parent?.id === v.id));
    if (fresh.length) onChange([...items, ...fresh.map((v): ExtraProduct => ({ key: `n-${v.id}-${Date.now()}`, parent: v, sku: null, skuIds: [], children: [], childrenLoaded: false, links: [] }))]);
  };
  // กดชิปสี: เลือกได้หลายสี (1 สี = SKU เดี่ยว · ไม่เลือก = ทุกสี)
  const toggleChild = (i: number, c: ParentSkuChild) => onChange(items.map((x, j) => j === i ? { ...x, ...toggleChildSelection(x, c, x.children) } : x));
  const allColors = (i: number) => onChange(items.map((x, j) => j === i ? { ...x, sku: null, skuIds: [] } : x));

  return (
    <div>
      <div className="flex items-center justify-between gap-2 mb-1">
        <span className="text-[11px] font-medium text-slate-600"><Icon value="i:shopping-bag" className="mr-1" />{title ?? t("สินค้าเพิ่มเติมในโพสต์", "More products in this post")}{items.length > 0 && <span className="ml-1 text-slate-400 font-normal">({items.length})</span>}</span>
        {items.length > 1 && <span className="text-[10px] text-slate-400">{t("ลากที่ ⋮⋮ เพื่อสลับลำดับ", "Drag ⋮⋮ to reorder")}</span>}
      </div>
      {items.length > 0 && (
        <div className="space-y-1.5 mb-1.5">
          {items.map((it, i) => {
            const code = it.sku?.code ?? it.parent?.code ?? "";
            const name = it.sku?.name ?? it.parent?.name ?? "";
            const thumb = it.sku?.image_key ? r2ImageUrl(it.sku.image_key, 80) : (it.parent?.image_url ?? null);
            return (
              <div key={it.key} {...rowProps(i)} className={`flex items-start gap-2 rounded-lg border border-slate-200 bg-white px-2 py-1.5 ${rowCls(i)}`}>
                <DragHandle {...handleProps(i)} title={t("ลากเพื่อสลับลำดับ", "Drag to reorder")} />
                {thumb
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={thumb} alt="" className="h-9 w-9 rounded-md object-cover border border-slate-200 shrink-0" />
                  : <div className="h-9 w-9 rounded-md bg-slate-50 border border-slate-200 flex items-center justify-center text-slate-300 shrink-0"><Icon value="i:shopping-bag" /></div>}
                <div className="min-w-0 flex-1">
                  <div className="font-mono text-[10px] text-slate-500 truncate">{firstIsMain && i === 0 && items.length > 1 && <span className="mr-1 rounded bg-violet-100 px-1 font-sans text-violet-700">{t("ตัวหลัก", "Main")}</span>}{code}{it.sku && it.parent ? <span className="text-slate-300"> · Parent {it.parent.code}</span> : null}{!it.sku && it.skuIds.length > 0 ? <span className="text-violet-500"> · {t(`เลือก ${it.skuIds.length} สี`, `${it.skuIds.length} colors`)}</span> : null}</div>
                  <div className="text-xs text-slate-800 truncate" title={name}>{name}</div>
                  {/* ชิปสี: กดเลือกได้หลายสี (1 สี = SKU เดี่ยว · ไม่เลือก = ทุกสี) */}
                  {it.parent && it.children.length > 0 && (
                    <div className="mt-1 flex flex-wrap gap-1 max-h-16 overflow-y-auto pr-0.5">
                      <button type="button" onClick={() => allColors(i)} className={`h-6 px-2 rounded-full border text-[10px] font-medium ${!it.sku && !it.skuIds.length ? "bg-violet-600 text-white border-violet-600" : "bg-white text-slate-600 border-slate-200 hover:border-violet-300"}`}><Icon value="i:palette" className="mr-1" />{t("ทุกสี", "All")} ({it.children.length})</button>
                      {it.children.map((c) => { const on = it.sku?.id === c.id || it.skuIds.includes(c.id); const col = (colorSource === "en" ? c.color_en : c.color_th) ?? c.color_th ?? c.color_en; return (
                        <button key={c.id} type="button" title={c.code} onClick={() => toggleChild(i, c)}
                          className={`h-6 px-2 rounded-full border text-[10px] ${on ? "bg-violet-600 text-white border-violet-600" : "bg-white text-slate-600 border-slate-200 hover:border-violet-300"}`}>{col || c.code}</button>
                      ); })}
                    </div>
                  )}
                </div>
                {onMakePrimary && !(firstIsMain && i === 0) && <button type="button" onClick={() => onMakePrimary(i)} title={t("ตั้งเป็นสินค้าหลัก (สลับกับตัวหลักปัจจุบัน)", "Make primary (swap)")} className="h-7 w-7 rounded-md text-slate-400 hover:text-amber-500 hover:bg-amber-50 shrink-0"><Icon value="i:star" /></button>}
                {onOpenParent && it.parent && <button type="button" onClick={() => onOpenParent(it.parent!.id)} title={t("เปิด drawer Parent", "Open Parent")} className="h-7 w-7 rounded-md text-violet-600 hover:bg-violet-50 shrink-0"><Icon value="i:external-link" /></button>}
                <button type="button" onClick={() => onChange(items.filter((_, j) => j !== i))} title={t("เอาออกจากโพสต์นี้", "Remove from this post")} className="h-7 w-7 rounded-md text-slate-300 hover:text-red-500 hover:bg-red-50 shrink-0">✕</button>
              </div>
            );
          })}
        </div>
      )}
      <ParentSkuPicker value={null} onChange={multi ? () => {} : add} {...(multi ? { onPickMany: addMany, exclude: [...items.map((i) => i.parent?.id), ...excludeParentIds].filter((x): x is string => !!x) } : {})}
        placeholder={placeholder ?? t("＋ เพิ่มสินค้าอีกตัว (ค้นหา Parent SKU)…", "＋ Add another product (search Parent SKU)…")} disableCreate />
      {hint && <p className="text-[10px] text-slate-400 mt-1">{hint}</p>}
    </div>
  );
}
