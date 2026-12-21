/**
 * 📦 Box Studio — ตารางวัสดุ (box_materials) · API ตารางกลาง lib/crud-resource-api
 * สิทธิ์: ดู box_studio.view · แก้ box_studio.settings (แอดมิน) · audit ทุกการเขียน · ตรวจค่า validateMaterial (lib/box-library ตัวเดียวกับหน้าจอ)
 */
import type { CrudResource } from "@/lib/crud-resource-api";
import { BOX_STUDIO_VIEW } from "@/lib/box-studio";
import { BOX_STUDIO_SETTINGS, validateMaterial } from "@/lib/box-library";

export const MATERIALS: CrudResource = {
  table: "box_materials",
  entityType: "box_materials",
  perms: { view: BOX_STUDIO_VIEW, edit: BOX_STUDIO_SETTINGS },
  columns: [
    { key: "kind", kind: "text" }, { key: "name", kind: "text" }, { key: "name_en", kind: "text" }, { key: "flute", kind: "text" },
    { key: "gsm", kind: "int" }, { key: "thickness", kind: "number" }, { key: "fold_allow", kind: "number" },
    { key: "note", kind: "text" }, { key: "sort_order", kind: "int" }, { key: "is_active", kind: "bool" },
  ],
  filterCols: ["kind"],
  orderBy: [{ col: "sort_order", asc: true }, { col: "name", asc: true }],
  validate: (b, o) => validateMaterial(b, o),
  softDelete: "deleted_at",
  defaults: { kind: "corrugated", sort_order: 100, is_active: true },
  summary: (r) => ({ name: r.name, thickness: r.thickness, fold_allow: r.fold_allow }),
};
