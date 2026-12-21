/**
 * 📦 Box Studio — ค่าเครื่องตัดเลเซอร์ (box_laser_profiles) · API ตารางกลาง lib/crud-resource-api
 * สิทธิ์: ดู box_studio.view · เพิ่ม/แก้/ลบ box_studio.edit (คนทำกล่องใช้ร่วมกัน) · audit ทุกการเขียน · ตรวจค่า validateLaserProfile (lib/box-laser ตัวเดียวกับหน้าจอ)
 */
import type { CrudResource } from "@/lib/crud-resource-api";
import { BOX_STUDIO_EDIT, BOX_STUDIO_VIEW } from "@/lib/box-studio";
import { validateLaserProfile } from "@/lib/box-laser";

export const LASER_PROFILES: CrudResource = {
  table: "box_laser_profiles",
  entityType: "box_laser_profiles",
  perms: { view: BOX_STUDIO_VIEW, edit: BOX_STUDIO_EDIT },
  columns: [
    { key: "name", kind: "text" }, { key: "name_en", kind: "text" },
    { key: "bed_w", kind: "number" }, { key: "bed_h", kind: "number" }, { key: "format", kind: "text" },
    { key: "kerf", kind: "number" }, { key: "crease_mode", kind: "text" }, { key: "perf_cut", kind: "number" }, { key: "perf_gap", kind: "number" },
    { key: "margin", kind: "number" }, { key: "gap", kind: "number" }, { key: "dedupe", kind: "bool" },
    { key: "settings", kind: "json" }, { key: "note", kind: "text" }, { key: "sort_order", kind: "int" }, { key: "is_active", kind: "bool" },
  ],
  filterCols: [],
  orderBy: [{ col: "sort_order", asc: true }, { col: "name", asc: true }],
  validate: (b, o) => validateLaserProfile(b, o),
  softDelete: "deleted_at",
  defaults: { format: "svg", kerf: 0.1, crease_mode: "score", perf_cut: 3, perf_gap: 2, margin: 5, gap: 3, dedupe: true, sort_order: 100, is_active: true },
  summary: (r) => ({ name: r.name, bed: `${r.bed_w}x${r.bed_h}`, kerf: r.kerf, crease_mode: r.crease_mode }),
};
