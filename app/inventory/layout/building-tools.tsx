"use client";

/** 🏢 เครื่องมือของตึกในภาพทุกตึก (โหมดจัดผัง · 2026-12-26): ปุ่มลอยเหนือตึกที่เลือก + หน้าต่างก๊อปตึก
 *   ตัวก๊อป/หาที่วาง = lib/warehouse-building-copy · ปุ่มลอยตามกล้อง = Warehouse3D anchorBar */
import { useState } from "react";
import { Choice } from "@/components/choice";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { ERPModal } from "@/components/modal";
import type { BuildingCopyMode, CopySpot } from "@/lib/warehouse-building-copy";
import type { WhBuilding, WhSite } from "@/lib/warehouse-layout";

const b8 = "inline-flex h-8 items-center justify-center gap-1 rounded-lg px-2 text-xs";

export function BuildingBar({ b, onCopy, onEdit, onDelete }: { b: WhBuilding; onCopy: () => void; onEdit: () => void; onDelete: () => void }) {
  const t = useT();
  return (
    <div className="flex items-center gap-1 rounded-xl border border-blue-200 bg-white/95 p-1 text-slate-700 shadow-md">
      <span className="max-w-[8rem] truncate px-1.5 text-xs font-medium text-blue-700">{b.name}</span>
      <button type="button" onClick={onCopy} title="Ctrl+D" className={`${b8} bg-blue-600 text-white hover:bg-blue-700`}><Icon name="copy" />{t("ก๊อปตึกนี้", "Copy building")}</button>
      <button type="button" onClick={onEdit} title={t("แก้ชั้นในตึก", "Edit floors")} aria-label={t("แก้ชั้นในตึก", "Edit floors")} className={`${b8} border border-slate-200 bg-white hover:bg-slate-50`}><Icon name="edit" /><span className="hidden sm:inline">{t("แก้", "Edit")}</span></button>
      <button type="button" onClick={onDelete} title={t("ลบตึก (ถังขยะ)", "Delete building (trash)")} aria-label={t("ลบตึก", "Delete building")} className={`${b8} border border-slate-200 bg-white text-red-600 hover:bg-red-50`}><Icon name="trash" /></button>
    </div>
  );
}

/** ถามก่อนก๊อป: เอาอะไรบ้าง + ที่ไม่พอ = เสนอขยายพื้นที่สาขาในหน้าต่างเดียวกัน */
export function CopyBuildingDialog({ b, site, spot, onClose, onCopy }: { b: WhBuilding; site: WhSite; spot: CopySpot | null; onClose: () => void; onCopy: (mode: BuildingCopyMode) => void }) {
  const t = useT(), [mode, setMode] = useState<BuildingCopyMode>("all"), g = spot?.grow;
  return (
    <ERPModal open onClose={onClose} size="sm" title={t(`ก๊อป${b.name}`, `Copy ${b.name}`)}
      footer={<div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
        <button type="button" disabled={!spot} onClick={() => onCopy(mode)} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-3 text-sm text-white hover:bg-blue-700 disabled:opacity-40"><Icon name="copy" />{g ? t("ขยายพื้นที่แล้วก๊อป", "Enlarge and copy") : t("ก๊อปตึก", "Copy")}</button>
      </div>}>
      <div className="space-y-3 text-sm text-slate-700">
        <Choice use="one" fill collapseAtMobile={false} value={mode} onChange={setMode} options={[{ key: "all", label: "ทั้งหมด", label_en: "Everything" }, { key: "shell", label: "แค่ตัวตึก", label_en: "Building only" }]} />
        <p>{mode === "all" ? t("ได้ทุกชั้น ผนัง ประตู บันได สีผนัง โซนพื้น ชั้นวาง และโต๊ะ/เครื่องจักร", "Copies all floors, walls, doors, stairs, wall paint, floor zones, racks and tables/machines.") : t("ได้ทุกชั้น ผนัง ประตู บันได และสีผนัง ข้างในว่าง", "Copies all floors, walls, doors, stairs and wall paint. The inside stays empty.")}</p>
        {mode === "all" && <p className="text-xs text-slate-500">{t("ไม่ก๊อปสินค้า กล่อง วัตถุดิบที่ผูกกับชั้นวาง และป้ายแผนกของโซน สต๊อกจึงไม่ซ้ำ", "Products, boxes, linked materials and zone departments are not copied, so stock is never duplicated.")}</p>}
        {!spot ? <p className="rounded-lg bg-red-50 px-3 py-2 text-red-700">{t("พื้นที่สาขาใหญ่สุดแล้วยังวางตึกนี้ไม่ได้ ย้ายหรือลบตึกอื่นก่อน", "The site is already at its maximum size. Move or delete another building first.")}</p>
          : g ? <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-800">{t(`ที่ว่างไม่พอ จะขยายพื้นที่สาขาจาก ${site.grid_w} × ${site.grid_d} เป็น ${g.grid_w} × ${g.grid_d} ม. ให้ก่อน`, `Not enough free space. The site will grow from ${site.grid_w} × ${site.grid_d} to ${g.grid_w} × ${g.grid_d} m first.`)}</p> : null}
      </div>
    </ERPModal>
  );
}
