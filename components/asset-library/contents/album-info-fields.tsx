"use client";

/**
 * ชุดช่องข้อมูลอัลบั้ม Contents (ใช้ร่วม: ป๊อปสร้างอัลบั้มใหม่ + แก้ในหน้าอัลบั้มตรง ๆ แบบบันทึกเอง)
 *   ชื่อ · แบรนด์ · วันที่ต้องลง · ผู้รับผิดชอบ · แพลตฟอร์มที่ตั้งใจลง · สินค้าในรูป · แคปชั่นร่าง (เลือกโชว์) · หมายเหตุ
 * ใช้ของกลาง: ERPForm* · BrandSelect · UserPicker · ParentSkuPicker · PlatformIcon · useCreativeOptions
 * แท็กสินค้าแล้วยังไม่เลือกแบรนด์ → เดาแบรนด์จากสินค้าให้ (resolveBrandFromProduct ตัวเดียวกับป๊อปโพสต์)
 * ช่องข้อความ (ชื่อ/แคปชั่น/หมายเหตุ) แจ้ง onBlurText ตอนออกจากช่อง → หน้าอัลบั้มใช้บันทึกตอนนั้น (ไม่ยิงทุกตัวอักษร)
 * wish = ชุดช่องของ "รายการที่อยากได้" (ประเภท Content · อยากได้ภายใน · ใครถ่าย · รายละเอียด · ไม่มีแคปชั่น)
 */
import { useState } from "react";
import { matchPreset } from "@/lib/caption-platform-rules";
import { useAlbumSettings, AlbumPresetsModal } from "./album-settings";
import { ERPFormSection, ERPFormField, ERPInput, ERPTextarea } from "@/components/form";
import { BrandSelect } from "@/components/brand-select";
import { UserPicker, ParentSkuPicker, type UserPickerValue, type ParentSkuPickerValue } from "@/components/pickers";
import { PlatformIcon } from "@/components/platform-icon";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useCreativeOptions } from "@/app/tasks/use-options";
import { resolveBrandFromProduct, type BrandOption } from "@/app/tasks/data";
import { POST_TYPES } from "@/lib/creative-tasks";
import type { AlbumFields, ContentAlbum } from "./api";

type Product = { id: string; code: string; name: string };
export type AlbumInfoForm = { name: string; description: string; brand_id: string; due_date: string; assignees: { id: string; name: string }[]; planned_platforms: string[]; caption_draft: string; products: Product[]; content_types: string[] };

export const albumInfoFrom = (a: ContentAlbum | null, brandId?: string | null): AlbumInfoForm => ({
  name: a?.name ?? "", description: a?.description ?? "", brand_id: a?.brand_id ?? brandId ?? "", due_date: a?.due_date ?? "",
  assignees: a?.assignees ?? [], planned_platforms: a?.planned_platforms ?? [], caption_draft: a?.caption_draft ?? "",
  products: (a?.products ?? []).map((p) => ({ id: p.id, code: p.code, name: p.name })),
  content_types: a?.content_types ?? [],
});

/** แปลงช่องที่เปลี่ยน → ค่าที่ส่ง API (ส่งแค่ช่องที่อยู่ใน patch) */
export function albumInfoPayload(p: Partial<AlbumInfoForm>): AlbumFields {
  const out: AlbumFields = {};
  if (p.name !== undefined) out.name = p.name.trim();
  if (p.description !== undefined) out.description = p.description.trim() || null;
  if (p.brand_id !== undefined) out.brand_id = p.brand_id || null;
  if (p.due_date !== undefined) out.due_date = p.due_date || null;
  if (p.assignees !== undefined) out.assignee_ids = p.assignees.map((a) => a.id);
  if (p.planned_platforms !== undefined) out.planned_platforms = p.planned_platforms;
  if (p.caption_draft !== undefined) out.caption_draft = p.caption_draft.trim() || null;
  if (p.products !== undefined) out.parent_sku_codes = p.products.map((x) => x.code).filter(Boolean);
  if (p.content_types !== undefined) out.content_types = p.content_types;
  return out;
}

export function AlbumInfoFields({ form, onChange, onBlurText, brands, brandLocked = false, disabled = false, showName = true, showCaption = true, autoFocusName = false, wish = false, columns = 2 }: {
  form: AlbumInfoForm;
  onChange: (p: Partial<AlbumInfoForm>) => void;
  /** ออกจากช่องข้อความ (ชื่อ/แคปชั่น/หมายเหตุ) */
  onBlurText?: () => void;
  brands: BrandOption[];
  /** อัปไฟล์ขึ้น Drive แล้ว = เปลี่ยนแบรนด์ไม่ได้ */
  brandLocked?: boolean;
  disabled?: boolean;
  showName?: boolean;
  showCaption?: boolean;
  autoFocusName?: boolean;
  /** รายการที่อยากได้ (ก่อนถ่าย) — ชื่อช่องเปลี่ยน + เลือกประเภท Content · ไม่มีแคปชั่น */
  wish?: boolean;
  /** 1 = เรียงช่องเดียว (แถบข้างแคบ ๆ เช่น ป๊อปอัลบั้ม) · 2 = ค่าเริ่มต้น */
  columns?: 1 | 2;
}) {
  const t = useT();
  const wide = columns === 1 ? 1 : 2;
  const { platforms } = useCreativeOptions();
  const { data: albumCfg, canManage: canManagePresets } = useAlbumSettings();
  const presets = albumCfg.presets;
  const matched = matchPreset(presets, form.planned_platforms);
  const [custom, setCustom] = useState(false);
  const [presetsOpen, setPresetsOpen] = useState(false);
  // ช่องทางที่เลือกไว้ไม่ตรงชุดไหน = โหมดคัสตอมเอง (อัลบั้มเก่า)
  const isCustom = custom || (!matched && form.planned_platforms.length > 0);
  const toggleType = (k: string) => onChange({ content_types: form.content_types.includes(k) ? form.content_types.filter((x) => x !== k) : [...form.content_types, k] });
  const togglePlatform = (code: string) => onChange({ planned_platforms: form.planned_platforms.includes(code) ? form.planned_platforms.filter((x) => x !== code) : [...form.planned_platforms, code] });
  const addPerson = (v: UserPickerValue | null) => { if (v && !form.assignees.some((a) => a.id === v.id)) onChange({ assignees: [...form.assignees, { id: v.id, name: v.name }] }); };
  const addProduct = (v: ParentSkuPickerValue | null) => {
    if (!v || form.products.some((p) => p.id === v.id)) return;
    onChange({ products: [...form.products, { id: v.id, code: v.code, name: v.name }] });
    if (!form.brand_id && !brandLocked) resolveBrandFromProduct({ parentSkuId: v.id }).then((bid) => { if (bid) onChange({ brand_id: bid }); }).catch(() => {});
  };

  return (
    <ERPFormSection columns={columns}>
      {/* สินค้าอยู่บนสุด (สเปก §8) — เลือกแล้วฟอร์มสร้างใหม่ตั้งชื่อ <ParentSKU>-N ให้ · พิมพ์รหัส SKU ลูกได้ ระบบหา Parent ให้ */}
      <ERPFormField label={wish ? t("รุ่นสินค้า", "Products") : t("สินค้าในรูป", "Products in the shoot")} span={wide} hint={t("ตัวแรก = สินค้าหลัก (ใช้ตั้งชื่ออัลบั้ม) · พิมพ์รหัส SKU ลูกได้ · ยังไม่เลือกแบรนด์ ระบบเดาแบรนด์จากสินค้าให้", "First one is the main product (names the album) · child SKU codes work · picks the brand if empty")}>
        <div className="space-y-2">
          {form.products.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {form.products.map((p) => (
                <span key={p.id} className="inline-flex items-center gap-1 h-7 pl-2.5 pr-1 rounded-full bg-slate-100 text-sm text-slate-700">
                  <span className="font-mono text-xs">{p.code}</span>{p.name ? <span className="text-slate-500 truncate max-w-[160px]">{p.name}</span> : null}
                  {!disabled && <button type="button" onClick={() => onChange({ products: form.products.filter((x) => x.id !== p.id) })} className="w-5 h-5 grid place-items-center rounded-full hover:bg-slate-200" aria-label={t("เอาออก", "Remove")}><Icon name="cancel" size={12} /></button>}
                </span>
              ))}
            </div>
          )}
          {!disabled && <ParentSkuPicker value={null} onChange={addProduct} placeholder={t("+ แท็กสินค้า (Parent SKU หรือ SKU ลูก)", "+ Tag a product (Parent or child SKU)")} disableCreate />}
        </div>
      </ERPFormField>
      {showName && (
        <ERPFormField label={wish ? t("ชื่อ", "Name") : t("ชื่ออัลบั้ม", "Album name")} required span={wide}>
          <ERPInput autoFocus={autoFocusName} disabled={disabled} value={form.name} onChange={(e) => onChange({ name: e.target.value })} onBlur={onBlurText} placeholder={wish ? t("เช่น ROAR06 ลุคสตรีท", "e.g. ROAR06 street look") : t("เช่น ถ่ายกระเป๋า Heart Bag คอลใหม่", "e.g. Heart Bag new collection shoot")} />
        </ERPFormField>
      )}
      {wish && (
        <ERPFormField label={t("ประเภท Content (เลือกได้หลายอย่าง)", "Content types (pick any)")} span={wide}>
          <div className="flex flex-wrap gap-1.5">
            {POST_TYPES.map((pt) => {
              const on = form.content_types.includes(pt.value);
              return (
                <button key={pt.value} type="button" disabled={disabled} onClick={() => toggleType(pt.value)} aria-pressed={on}
                  className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-full border text-sm disabled:cursor-default ${on ? "border-violet-400 bg-violet-50 text-violet-800 font-medium" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
                  <Icon value={pt.icon} />{t(pt.label, pt.label_en)}
                </button>
              );
            })}
          </div>
        </ERPFormField>
      )}
      <ERPFormField label={t("แบรนด์", "Brand")} hint={t("ใช้เลือกโฟลเดอร์ Drive ที่เก็บไฟล์", "Decides which Drive folder holds the files")}>
        <BrandSelect brands={brands} value={form.brand_id} onChange={(id) => onChange({ brand_id: id })} emptyLabel={t("— เลือกแบรนด์ —", "— Pick a brand —")}
          disabled={disabled || brandLocked} title={brandLocked ? t("อัปไฟล์ไปแล้ว เปลี่ยนแบรนด์ไม่ได้ (ไฟล์อยู่ในโฟลเดอร์แบรนด์เดิม)", "Files already uploaded — brand is locked to keep them together") : undefined} />
      </ERPFormField>
      <ERPFormField label={wish ? t("อยากได้ภายใน", "Wanted by") : t("วันที่ต้องลง", "Post by")}>
        <ERPInput type="date" disabled={disabled} value={form.due_date} onChange={(e) => onChange({ due_date: e.target.value })} />
      </ERPFormField>
      <ERPFormField label={wish ? t("ใครถ่าย (ยังไม่รู้ = ว่างไว้)", "Who shoots (leave empty if unknown)") : t("ผู้รับผิดชอบ", "Owners")} span={wide}>
        <div className="space-y-2">
          {form.assignees.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {form.assignees.map((a) => (
                <span key={a.id} className="inline-flex items-center gap-1 h-7 pl-2.5 pr-1 rounded-full bg-slate-100 text-sm text-slate-700">
                  {a.name || t("(ไม่มีชื่อ)", "(no name)")}
                  {!disabled && <button type="button" onClick={() => onChange({ assignees: form.assignees.filter((x) => x.id !== a.id) })} className="w-5 h-5 grid place-items-center rounded-full hover:bg-slate-200" aria-label={t("เอาออก", "Remove")}><Icon name="cancel" size={12} /></button>}
                </span>
              ))}
            </div>
          )}
          {!disabled && <UserPicker value={null} onChange={addPerson} placeholder={t("+ เพิ่มคน", "+ Add person")} />}
        </div>
      </ERPFormField>
      <ERPFormField label={wish ? t("จะลงที่ไหน", "Where it'll go") : t("ตั้งใจลงที่ไหน", "Planned platforms")} span={wide} hint={wish ? undefined : t("ยังไม่เลือก = อัลบั้มอยู่สถานะ “รอจัดการ”", "None picked = album stays “To organise”")}>
        <div className="space-y-2">
          {/* ชิปชนิดงาน (ชุดช่องทางตั้งไว้ · แก้ชุดได้ที่ปุ่มเฟือง) · ตัวท้าย = คัสตอม เลือกเองทีละช่องทาง */}
          <div className="flex flex-wrap items-center gap-1.5">
            {presets.map((ps) => {
              const on = !isCustom && matched?.id === ps.id;
              return (
                <button key={ps.id} type="button" disabled={disabled} aria-pressed={on}
                  onClick={() => { setCustom(false); onChange({ planned_platforms: [...ps.platforms] }); }}
                  className={`inline-flex items-center h-8 px-3 rounded-full border text-sm disabled:cursor-default ${on ? "border-violet-400 bg-violet-50 text-violet-800 font-medium" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
                  {t(ps.label, ps.label_en || ps.label)}
                </button>
              );
            })}
            <button type="button" disabled={disabled} aria-pressed={isCustom} onClick={() => setCustom(true)}
              className={`inline-flex items-center h-8 px-3 rounded-full border border-dashed text-sm disabled:cursor-default ${isCustom ? "border-violet-400 bg-violet-50 text-violet-800 font-medium" : "border-slate-300 text-slate-600 hover:bg-slate-50"}`}>
              {t("คัสตอม", "Custom")}
            </button>
            {canManagePresets && !disabled && (
              <button type="button" onClick={() => setPresetsOpen(true)} title={t("แก้ชุดช่องทางของแต่ละชนิดงาน", "Edit the platform sets")} aria-label={t("แก้ชุดช่องทาง", "Edit platform sets")}
                className="w-8 h-8 grid place-items-center rounded-full text-slate-500 hover:bg-slate-100"><Icon value="i:settings" size={16} /></button>
            )}
          </div>
          {isCustom ? (
            <div className="flex flex-wrap gap-1.5">
              {platforms.map((p) => {
                const on = form.planned_platforms.includes(p.value);
                return (
                  <button key={p.value} type="button" disabled={disabled} onClick={() => togglePlatform(p.value)} aria-pressed={on}
                    className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-full border text-sm disabled:cursor-default ${on ? "border-violet-400 bg-violet-50 text-violet-800 font-medium" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
                    <PlatformIcon code={p.value} iconKey={p.icon_key} size={16} />{p.label}
                  </button>
                );
              })}
            </div>
          ) : matched ? (
            <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
              {matched.platforms.map((code) => {
                const p = platforms.find((x) => x.value === code);
                return <span key={code} className="inline-flex items-center gap-1" title={p?.label ?? code}><PlatformIcon code={code} iconKey={p?.icon_key} size={18} /><span className="text-xs">{p?.label ?? code}</span></span>;
              })}
              {!disabled && <button type="button" onClick={() => setCustom(true)} className="text-xs text-violet-700 hover:underline">{t("แก้", "Edit")}</button>}
            </div>
          ) : (
            <div className="text-xs text-slate-400">{t("เลือกชนิดงานก่อน", "Pick a content type first")}</div>
          )}
        </div>
        {presetsOpen && <AlbumPresetsModal open onClose={() => setPresetsOpen(false)} />}
      </ERPFormField>
      {showCaption && !wish && (
        <ERPFormField label={t("แคปชั่นร่าง", "Draft caption")} span={wide} hint={t("ส่งเข้าโพสต์ให้อัตโนมัติตอนกด “ส่งเข้าปฏิทิน” · ว่าง = อัลบั้มอยู่ “รอหา Caption”", "Copied into posts made from this album · empty = “Needs caption”")}>
          <ERPTextarea rows={4} disabled={disabled} value={form.caption_draft} onChange={(e) => onChange({ caption_draft: e.target.value })} onBlur={onBlurText} />
        </ERPFormField>
      )}
      <ERPFormField label={wish ? t("รายละเอียด / สิ่งที่ต้องมีในคลิป", "Details / must-have shots") : t("หมายเหตุ", "Notes")} span={wide}>
        <ERPTextarea rows={wish ? 4 : 2} disabled={disabled} value={form.description} onChange={(e) => onChange({ description: e.target.value })} onBlur={onBlurText}
          placeholder={wish ? t("เช่น นางแบบเดินเข้ากล้อง โชว์หัวเข็มขัดชัด ๆ 2 วิแรก · ต้องมีช็อตใส่คู่กับกระโปรงหนัง", "e.g. model walks in, show the buckle clearly in the first 2s") : t("เช่น ถ่ายที่สตูดิโอ ใช้นางแบบ…", "e.g. studio shoot, model…")} />
      </ERPFormField>
    </ERPFormSection>
  );
}
