"use client";

/**
 * ลำดับชั้นของชิ้นส่วน (meta.layer) — ปุ่มสำเร็จรูป + ลิสต์ลากจัดลำดับ (ของกลาง sortable-list)
 *   ลากได้เฉพาะ "ชิ้นนี้" ระหว่างชั้นคงที่ของตัวละคร · บนสุดของลิสต์ = วาดทับทุกอย่าง
 *   ใช้ที่: อัปโหลดชิ้นส่วน (PartStudio) · ตัวแต่งเต็มจอ (PartEditor) · ป๊อปแก้ชิ้นส่วน (PartEditModal)
 *   กติกาวาดจริง lib/avatar-parts.avatarDrawOrder · แปลงลิสต์ ↔ ค่าที่เก็บ layerStack / layerFromStack
 */
import { useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { DragHandle, moveItem, useDragReorder } from "@/components/sortable-list";
import {
  AVATAR_LAYER_PRESETS, layerFromStack, layerStack, samePartLayer, type AvatarLayerCat, type AvatarPartLayer, type AvatarSlot,
} from "@/lib/avatar-parts";

const SLOT_LABEL: Record<AvatarSlot, [string, string]> = {
  body: ["ตัว", "Body"], face: ["หน้า (ตา คิ้ว ปาก)", "Face (eyes, brows, mouth)"], facc: ["ของบนหน้า", "Face item"],
  outfit: ["ชุด", "Outfit"], hair: ["ผม", "Hair"], held: ["ของในมือ", "Held item"], hat: ["ของบนหัว", "Headwear"],
};

export function LayerPick({ cat, value, onChange, defaultOpen = false }: { cat: AvatarLayerCat; value: AvatarPartLayer | undefined; onChange: (v: AvatarPartLayer | undefined) => void; defaultOpen?: boolean }) {
  const t = useT();
  const [open, setOpen] = useState(defaultOpen);
  // ลิสต์แสดง บน → ล่าง (บนสุดของลิสต์ = วาดทับทุกอย่าง)
  const shown = layerStack(cat, value).slice().reverse();
  const { rowProps, handleProps, holdProps, rowCls } = useDragReorder((from, to) => {
    if (shown[from] !== "this") return;
    onChange(layerFromStack(cat, moveItem(shown, from, to).reverse()));
  });
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label={t("ลำดับชั้น", "Layer order")}>
        {AVATAR_LAYER_PRESETS.map((p) => {
          const on = samePartLayer(p.layer, value);
          return (
            <button key={p.key} type="button" role="radio" aria-checked={on} onClick={() => onChange(p.layer)}
              className={`h-8 rounded-full px-3 text-xs ${on ? "bg-blue-600 text-white" : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}>{t(p.th, p.en)}</button>
          );
        })}
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open}
          className="inline-flex h-8 items-center gap-1 rounded-full px-2 text-xs text-blue-700 hover:bg-blue-50">
          <Icon name={open ? "chevron-up" : "chevron-down"} /> {t("ลากจัดลำดับ", "Drag to order")}
        </button>
      </div>
      {open && (
        <div className="w-full max-w-[280px] rounded-lg border border-slate-200 bg-white p-1">
          <div className="px-1.5 pb-1 text-[10px] text-slate-500">{t("บน = วาดทับ · ลาก ชิ้นนี้ ขึ้น/ลง", "Top draws over the rest. Drag This part up or down.")}</div>
          {shown.map((s, i) => s === "this" ? (
            <div key="this" {...rowProps(i)} {...holdProps(i, 0)} className={`flex h-10 cursor-grab touch-none select-none items-center gap-1.5 rounded-md bg-blue-50 px-1 text-xs font-semibold text-blue-800 ring-1 ring-blue-300 ${rowCls(i)}`}>
              <DragHandle {...handleProps(i)} menu={false} title={t("ลากเพื่อย้ายชั้น", "Drag to move the layer")} />
              {t("ชิ้นนี้", "This part")}
            </div>
          ) : (
            <div key={s} {...rowProps(i)} className={`flex h-8 items-center gap-1.5 rounded-md px-2 pl-9 text-xs text-slate-600 ${rowCls(i)}`}>{t(...SLOT_LABEL[s])}</div>
          ))}
        </div>
      )}
    </div>
  );
}

/** ชุดทับตัวทั้งหมด (meta.full_body) — ไม่วาดตัวเปล่าใต้คอ (มือ/เท้าตัวเปล่าไม่โผล่ขอบชุด) */
export function FullBodyToggle({ value, onChange, hint = true }: { value: boolean; onChange: (v: boolean) => void; hint?: boolean }) {
  const t = useT();
  return (
    <label className={`flex cursor-pointer items-start gap-2 rounded-lg border px-2.5 py-2 text-xs ${value ? "border-blue-300 bg-blue-50 text-blue-800" : "border-slate-200 bg-slate-50 text-slate-700"}`}>
      <input type="checkbox" className="mt-0.5" checked={value} onChange={(e) => onChange(e.target.checked)} />
      <span><span className="font-medium">{t("ทับตัวทั้งหมด (ไม่วาดตัวเปล่าใต้คอ)", "Cover whole body (hide the plain body below the neck)")}</span>
        {hint && <span className="block text-[10px] text-slate-500">{t("ชุดเต็มตัว เช่น ชุดกวาง ชุดมาสคอต หรือชุดที่วาดแขน ขา ท่าทางมาเอง · มือ/เท้าตัวเปล่าจะไม่โผล่ขอบชุด · ใช้พู่กัน สีผิว ให้ผิวที่โผล่เปลี่ยนตามตัวละคร", "Full-body outfits like an onesie or mascot suit, or outfits drawn with their own arms, legs and pose. The plain hands and feet no longer peek out. Use the Skin zone brush so visible skin follows the character.")}</span>}
      </span>
    </label>
  );
}
