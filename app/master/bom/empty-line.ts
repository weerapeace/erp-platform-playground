/** บรรทัดเปล่าของสูตร — แยกจาก line-editor เพื่อให้หน้ารายการใช้ได้โดยไม่ลากตัวแก้บรรทัดทั้งก้อนมาด้วย */
import type { EditorLine } from "./line-editor";

let _seq = 0;
const genKey = () => `l${Date.now()}_${_seq++}`;
export function emptyLine(): EditorLine {
  return {
    key: genKey(), component_id: null, component_sku: "", component_name: "", image_key: null,
    material_group_id: null, material_type: "", qty: 0, uom: "หลา", uom_id: null, waste_percent: 0, is_optional: false,
    cut_block_id: null, cut_block_code: "", piece_name: "", pieces: 1, cut_width: 0, cut_length: 0, face_width_cm: 0, sheet_width: 0, sheet_length: 0, slot_code: null,
    size_variant: false, size_dim: "cut_length", size_values: {}, no_rotate: false, supply_form: null,
  };
}
