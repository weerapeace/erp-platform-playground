/**
 * 📦 Box Studio — แบบของบริษัท (box_company_templates) · API ตารางกลาง lib/crud-resource-api
 * สิทธิ์: ดู box_studio.view · เพิ่ม/แก้/ลบ box_studio.edit (ทุกคนที่แก้แบบได้ใช้ร่วมกัน) · audit ทุกการเขียน · ตรวจ doc ด้วย cleanDoc
 */
import type { CrudResource } from "@/lib/crud-resource-api";
import { BOX_STUDIO_EDIT, BOX_STUDIO_VIEW } from "@/lib/box-studio";
import { validateCompanyTemplate } from "@/lib/box-library";

export const COMPANY_TEMPLATES: CrudResource = {
  table: "box_company_templates",
  entityType: "box_company_templates",
  perms: { view: BOX_STUDIO_VIEW, edit: BOX_STUDIO_EDIT },
  columns: [
    { key: "name", kind: "text" }, { key: "name_en", kind: "text" }, { key: "note", kind: "text" },
    { key: "template_id", kind: "text" }, { key: "doc", kind: "json" }, { key: "sort_order", kind: "int" }, { key: "is_active", kind: "bool" },
  ],
  filterCols: ["template_id"],
  orderBy: [{ col: "sort_order", asc: true }, { col: "name", asc: true }],
  validate: (b, o) => validateCompanyTemplate(b, o),
  softDelete: "deleted_at",
  defaults: { sort_order: 100, is_active: true },
  summary: (r) => ({ name: r.name, template_id: r.template_id }),
};
