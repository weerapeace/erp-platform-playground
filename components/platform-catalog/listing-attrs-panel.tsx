"use client";
/**
 * หน้าตั้ง "คุณลักษณะของหมวด" (ของกลาง · ทุกร้านที่ใช้รูปช่อง TtsAttrField — เริ่ม TikTok 2026-12-07 · Shopee/Lazada ย้ายมาใช้ได้)
 * เจ้าของเลือก "แบบ A + ข้อเสนอ 1-6": ตารางแบบ TikTok (PC 4 ช่อง/แถว · มือถือ 1) แยกกลุ่ม บังคับ / ข้อมูลทั่วไป / แบตเตอรี่·สินค้าอันตราย (พับได้)
 *   ปุ่ม "คำแนะนำ N รายการ" (ฟรี: ค่าเริ่มต้นของร้าน + จับคำจากชื่อ/รายละเอียด · ข้อ 1/3) · "ให้ AI ช่วยเติม" (ข้อ 2) · "ค่าเริ่มต้นของร้าน" (ป๊อปตั้งต่อร้าน)
 *   ป้าย "มาจาก" ต่อช่อง (บันทึกในร่าง · ย้ายมาจากหมวดเดิม · ค่าเริ่มต้นของร้าน · ข้อมูลสินค้า · แนะนำ/AI ยังไม่บันทึก) · ช่องที่หมวดใหม่ไม่มี บอกก่อน (ข้อ 6)
 *   <ListingAttrsPanel platform="tiktok" platformName="TikTok" fields values base sources canEdit onSet onApply text={() => ชื่อ+รายละเอียด} ai defaults actions />
 *   หน้าที่ใช้ถือค่าที่แก้เอง (onSet/onApply) แล้วบันทึกเอง (ร่าง / ส่งขึ้นร้าน) — ตัวนี้ไม่บันทึกอะไร
 * กติกา lib/listing-attr-panel · ของกลางที่ใช้: LazadaAttrField (ช่องกรอก) · attr-suggest-box (AI) · AttrDefaultsDialog · Icon · state-views
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Icon } from "@/components/icon";
import { LoadingState } from "@/components/state-views";
import { LazadaAttrField } from "./lazada-listing-panels";
import { AttrSuggestPanel, applyAttrHits, useAttrSuggest, type AttrSuggestAi } from "./attr-suggest-box";
import { AttrDefaultsDialog } from "./attr-defaults-dialog";
import { ATTR_GROUP_LABEL, attrGroupOf, freeAttrHits, type AttrGroup, type FreeAttrHit } from "@/lib/listing-attr-panel";
import type { AttrDefaultProduct, AttrDefaultRule } from "@/lib/listing-attr-defaults";
import { sameAttrState, ttsAttrDef, ttsAttrFromText, ttsAttrToText, type TtsAttrField, type TtsAttrState, type TtsAttrVal } from "@/lib/tiktok-attrs";

type Pending = "text" | "default" | "product" | "ai";
const SRC_LABEL: Record<string, string> = {
  draft: "บันทึกไว้ในร่าง", carried: "ย้ายมาจากหมวดเดิม (ชื่อช่องตรงกัน)", default: "ค่าเริ่มต้นของร้าน", product: "ข้อมูลสินค้า (รับประกัน/ขนาด/น้ำหนัก)",
  template: "สินค้าบนร้านหมวดเดียวกัน — ตรวจก่อน", shop: "ค่าบนร้านตอนนี้",
};
const PEND_LABEL: Record<Pending, string> = { text: "แนะนำจากชื่อ/รายละเอียด (ยังไม่บันทึก)", default: "ค่าเริ่มต้นของร้าน (ยังไม่บันทึก)", product: "ข้อมูลสินค้า (ยังไม่บันทึก)", ai: "AI เดา · ตรวจก่อน (ยังไม่บันทึก)" };

export type ListingAttrsDefaults = {
  rules: AttrDefaultRule[]; custom: boolean; brandId: string | null; brandName?: string | null; onSaved: () => void;
  /** ข้อมูลสินค้าสำหรับกติกาแบบดึงจากสินค้า · ไม่รู้ = ใช้ได้แค่ค่าตายตัว */
  product?: AttrDefaultProduct | null;
  /** รวมค่าเริ่มต้นใน "คำแนะนำ" (ใช้ในลิ้นชักสินค้าที่ลงแล้ว — หน้าลงใหม่เติมให้แล้วตั้งแต่ตัวประกอบข้อมูล) */
  suggest?: boolean;
};

export function ListingAttrsPanel({ platform, platformName, fields, loading, error, noCategory, values, base, sources, canEdit, onSet, onApply, text, ai, defaults, lost, actions, resetKey, note }: {
  platform: string; platformName: string;
  fields: TtsAttrField[] | null; loading?: boolean; error?: string | null; noCategory?: boolean;
  /** ค่าปัจจุบัน (รวมที่แก้) · base = ค่าที่บันทึก/บนร้าน (ไว้เทียบว่าแก้แล้ว) */
  values: TtsAttrState; base: TtsAttrState;
  /** ที่มาของค่าใน base ต่อช่อง (draft/carried/default/product/template/shop) */
  sources?: Record<string, string>;
  canEdit: boolean;
  onSet: (fieldId: string, vals: TtsAttrVal[]) => void;
  /** เติมหลายช่องพร้อมกัน (คำแนะนำ/AI — เฉพาะช่องที่ว่าง) */
  onApply: (patch: TtsAttrState) => void;
  text: () => string;
  ai: AttrSuggestAi | null;
  defaults?: ListingAttrsDefaults | null;
  /** ช่องที่หมวดใหม่ไม่มี (ค่าเดิมไม่ส่ง) */
  lost?: string[];
  /** ปุ่มบันทึก/ยกเลิกของหน้าที่ใช้ */
  actions?: ReactNode;
  /** เปลี่ยนค่า = ล้างป้าย "ยังไม่บันทึก" (เช่น หลังบันทึก/ยกเลิก) */
  resetKey?: string;
  note?: ReactNode;
}) {
  const [pending, setPending] = useState<Record<string, Pending>>({});
  const [showFree, setShowFree] = useState(false);
  const [safetyOpen, setSafetyOpen] = useState<boolean | null>(null);
  const [defaultsOpen, setDefaultsOpen] = useState(false);
  useEffect(() => { setPending({}); setShowFree(false); }, [resetKey]);
  const list = fields ?? [];
  const ai$ = useAttrSuggest({ fields: list, values, text, ai: canEdit ? ai : null });
  const free: FreeAttrHit[] = useMemo(() => (fields && canEdit ? freeAttrHits(fields, values, text(), defaults?.suggest ? defaults.rules : null, defaults?.product ?? null) : []),
    [fields, values, canEdit, defaults?.suggest, defaults?.rules, defaults?.product]);   // eslint-disable-line react-hooks/exhaustive-deps
  const applyFree = () => {
    const patch: TtsAttrState = {}; const src: Record<string, Pending> = {};
    for (const h of free) { if ((values[h.fieldId] ?? []).length) continue; patch[h.fieldId] = h.values.map((v) => (v.id ? { id: v.id, name: v.name } : { name: v.name })); src[h.fieldId] = h.source; }
    onApply(patch); setPending((m) => ({ ...m, ...src })); setShowFree(false);
    if (Object.keys(patch).some((id) => list.find((f) => f.id === id && attrGroupOf(f) === "safety"))) setSafetyOpen(true);
  };
  const missing = list.filter((f) => f.required && !(values[f.id] ?? []).length).length;
  const byGroup = (g: AttrGroup) => list.filter((f) => attrGroupOf(f) === g);
  const safety = byGroup("safety");
  const safetyShown = safetyOpen ?? safety.some((f) => (values[f.id] ?? []).length > 0 || !!pending[f.id]);

  const cell = (f: TtsAttrField) => {
    const has = (values[f.id] ?? []).length > 0;
    const pend = has ? pending[f.id] : undefined;
    const savedSrc = has && !pend && sameAttrState({ x: values[f.id] ?? [] }, { x: base[f.id] ?? [] }) ? sources?.[f.id] : undefined;
    const label = pend ? PEND_LABEL[pend] : savedSrc ? (savedSrc === "default" && defaults && !defaults.custom ? `${SRC_LABEL.default} (ของระบบ)` : SRC_LABEL[savedSrc] ?? null) : has && !sameAttrState({ x: values[f.id] ?? [] }, { x: base[f.id] ?? [] }) ? "แก้ตอนนี้ (ยังไม่บันทึก)" : null;
    return (
      <div key={f.id} className="min-w-0">
        <LazadaAttrField def={ttsAttrDef(f)} value={ttsAttrToText(values[f.id])} base={ttsAttrToText(base[f.id])} can={canEdit}
          suggested={pend ? (values[f.id] ?? []).map((x) => x.id).filter((x): x is string => !!x) : undefined}
          onChange={(t) => { setPending((m) => { const n = { ...m }; delete n[f.id]; return n; }); onSet(f.id, ttsAttrFromText(f, t)); }} />
        {label && <div className={`mt-0.5 truncate text-[10px] ${pend === "ai" ? "text-violet-700" : pend ? "text-amber-700" : savedSrc === "template" || savedSrc === "carried" ? "text-amber-700" : "text-slate-400"}`} title={label}>มาจาก: {label}</div>}
      </div>
    );
  };
  const grid = (fs: TtsAttrField[]) => <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{fs.map(cell)}</div>;

  return (
    <div className="rounded-xl border border-slate-200 p-3">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium text-slate-700">คุณลักษณะ · {platformName}</span>
        {missing > 0 && <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] text-rose-700">ช่องบังคับยังว่าง {missing}</span>}
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          {canEdit && list.length > 0 && (
            <button type="button" onClick={() => setShowFree((x) => !x)} disabled={!free.length}
              title="ค่าที่ระบบแนะนำ (ฟรี): ค่าเริ่มต้นของร้าน + คำที่เจอในชื่อ/รายละเอียด · เติมเฉพาะช่องที่ว่าง · ตรวจก่อนใส่"
              className="inline-flex h-7 items-center gap-1 rounded-md border border-violet-200 bg-white px-2 text-xs text-violet-800 hover:bg-violet-50 disabled:opacity-50"><Icon name="tip" />คำแนะนำ {free.length.toLocaleString()} รายการ</button>
          )}
          {canEdit && ai && list.length > 0 && (
            <button type="button" disabled={ai$.busy} onClick={() => void ai$.runAi()} title="ให้ AI อ่านชื่อ + รายละเอียด + รูป แล้วเดาค่าช่องที่ว่าง (มีค่าใช้จ่ายเล็กน้อย · ตรวจก่อนใส่)"
              className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-50"><Icon name="ai" />{ai$.busy ? "AI กำลังอ่าน…" : "ให้ AI ช่วยเติม"}</button>
          )}
          {defaults && (
            <button type="button" onClick={() => setDefaultsOpen(true)} title={`ค่าที่ใส่ให้อัตโนมัติทุกสินค้าบน ${platformName} (เช่น แบตเตอรี่ = ไม่มี)`}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-700 hover:bg-slate-50"><Icon name="sliders" />ค่าเริ่มต้นของร้าน</button>
          )}
          {actions}
        </div>
      </div>
      {showFree && free.length > 0 && (
        <div className="mb-2 rounded-lg border border-violet-200 bg-violet-50 px-3 py-2 text-xs text-violet-900">
          <div className="mb-1 font-medium">คำแนะนำ {free.length} รายการ (เติมเฉพาะช่องที่ว่าง แล้วกดบันทึกเอง)</div>
          <ul className="space-y-0.5">{free.map((h) => <li key={h.fieldId}><span className="opacity-70">{h.fieldName}:</span> {h.values.map((v) => v.name).join(", ")} <span className="text-[10px] opacity-60">· {h.source === "text" ? "จากชื่อ/รายละเอียด" : h.source === "product" ? "ข้อมูลสินค้า" : "ค่าเริ่มต้นของร้าน"}</span></li>)}</ul>
          <div className="mt-1.5 flex gap-2">
            <button type="button" onClick={applyFree} className="h-7 rounded-md bg-violet-600 px-2.5 text-white hover:bg-violet-700">ใส่ทั้งหมด</button>
            <button type="button" onClick={() => setShowFree(false)} className="h-7 rounded-md border border-violet-300 px-2.5 hover:bg-white/60">ไม่ใช้</button>
          </div>
        </div>
      )}
      <div className="mb-2 empty:hidden"><AttrSuggestPanel s={ai$} onApply={(hits) => {
        const { next, filledIds } = applyAttrHits(values, hits);
        onApply(Object.fromEntries(filledIds.map((id) => [id, next[id]])));
        setPending((m) => ({ ...m, ...Object.fromEntries(filledIds.map((id) => [id, "ai" as const])) }));
      }} /></div>
      {lost && lost.length > 0 && <p className="mb-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs text-amber-800">หมวดใหม่ไม่มีช่อง {lost.join(", ")} — ค่าที่เคยกรอกไว้จะไม่ส่ง · ช่องชื่อเดียวกันย้ายค่ามาให้แล้ว</p>}
      {noCategory ? <p className="text-xs text-slate-500">เลือกหมวดก่อน แล้วช่องคุณลักษณะของหมวดนั้นจะขึ้นที่นี่ (แต่ละหมวดมีช่องไม่เหมือนกัน)</p>
        : loading ? <LoadingState label={`กำลังโหลดช่องของหมวดจาก ${platformName}…`} className="py-3" />
        : !fields ? <p className="text-xs text-rose-600">{error ?? `ดึงช่องของหมวดจาก ${platformName} ไม่ได้`}</p>
        : list.length === 0 ? <p className="text-xs text-slate-500">หมวดนี้ไม่มีช่องคุณลักษณะ</p>
        : (
          <div className="space-y-3">
            {(["required", "general"] as const).map((g) => byGroup(g).length > 0 && (
              <div key={g}>
                <div className="mb-1.5 text-xs font-medium text-slate-500">{ATTR_GROUP_LABEL[g]}</div>
                {grid(byGroup(g))}
              </div>
            ))}
            {safety.length > 0 && (
              <div>
                <button type="button" onClick={() => setSafetyOpen(!safetyShown)} className="mb-1.5 inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-700">
                  {ATTR_GROUP_LABEL.safety} ({safety.length}) <span className="font-normal text-slate-400">{safetyShown ? "ซ่อน" : "แสดง"}</span>
                </button>
                {safetyShown && grid(safety)}
              </div>
            )}
          </div>
        )}
      <p className="mt-2 text-[11px] text-slate-400">ช่องดึงจาก {platformName} ตามหมวดที่เลือก (หมวดเปลี่ยน = ช่องเปลี่ยน) · ช่องที่มี * = บังคับ{note ? <> · {note}</> : null}</p>
      {defaults && (
        <AttrDefaultsDialog open={defaultsOpen} onClose={() => setDefaultsOpen(false)} platform={platform} platformName={platformName} brandId={defaults.brandId} brandName={defaults.brandName ?? null}
          rules={defaults.rules} custom={defaults.custom} fieldNames={list.map((f) => f.name)} canEdit={canEdit} onSaved={() => { setDefaultsOpen(false); defaults.onSaved(); }} />
      )}
    </div>
  );
}
