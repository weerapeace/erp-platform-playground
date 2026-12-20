/**
 * 💰 Box Studio — ตารางราคา (box_cost_rates) · ใช้ API ตารางกลาง lib/crud-resource-api (รูปแบบเดียวกับที่ MasterCRUD restApi คาดหวัง)
 * สิทธิ์: ดู box_studio.cost_view · แก้ box_studio.cost_edit (ข้อมูลอ่อนไหว) · audit ทุกการเขียน · ตรวจค่าด้วย validateRate (lib/box-costing ตัวเดียวกับหน้าจอ)
 */
import type { CrudResource } from "@/lib/crud-resource-api";
import { BOX_COST_EDIT, BOX_COST_VIEW, validateRate } from "@/lib/box-costing";

export const RATES: CrudResource = {
  table: "box_cost_rates",
  entityType: "box_cost_rates",
  perms: { view: BOX_COST_VIEW, edit: BOX_COST_EDIT },
  columns: [
    { key: "kind", kind: "text" }, { key: "name", kind: "text" }, { key: "name_en", kind: "text" }, { key: "material", kind: "text" },
    { key: "sheet_w", kind: "number" }, { key: "sheet_h", kind: "number" }, { key: "price", kind: "number" },
    { key: "note", kind: "text" }, { key: "sort_order", kind: "int" }, { key: "is_active", kind: "bool" },
  ],
  filterCols: ["kind"],
  orderBy: [{ col: "kind", asc: true }, { col: "sort_order", asc: true }, { col: "name", asc: true }],
  validate: (b, o) => validateRate(b, o),
  softDelete: "deleted_at",
  defaults: { sort_order: 100, is_active: true, price: 0 },
  summary: (r) => ({ kind: r.kind, name: r.name, price: r.price }),
};
