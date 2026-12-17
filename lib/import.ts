/**
 * Import Service กลาง — CSV / Excel parse → validate → batch
 *
 * Schema-driven — แต่ละ entity ส่ง ImportSchema เพื่อบอก:
 *   - fields ที่รับได้
 *   - column header aliases (auto-map)
 *   - validators per field
 *
 * รองรับ .csv, .xlsx, .xls — Excel ผ่าน dynamic import + webpackIgnore
 */

import { tr } from "@/lib/lang";

// ---- Types ----

export type FieldType = "text" | "number" | "boolean" | "select";

export type ImportField = {
  /** ชื่อ field ใน DB (key ที่ส่งไป RPC) */
  key:        string;
  /** ป้ายแสดงผล (ไทย) */
  label:      string;
  type:       FieldType;
  /** ต้องมีข้อมูล (ไม่ว่าง) */
  required?:  boolean;
  /** คำที่ใช้ match กับ CSV header (lowercase compare) */
  aliases?:   string[];
  /** สำหรับ select — list ค่าที่ยอมรับ */
  options?:   string[];
  /** custom validator — return error message ถ้าผิด */
  validate?:  (value: unknown, row: Record<string, unknown>) => string | null;
};

export type ImportSchema = {
  /** entity_type ที่ส่งไป API */
  entityType: string;
  label:      string;
  /** มี field unique ที่ใช้ detect duplicate (เช่น 'sku', 'code') */
  uniqueKey?: string;
  fields:     ImportField[];
};

// ---- Parse raw file → { headers, rows } ----

export type ParsedFile = {
  headers: string[];
  rows:    Record<string, string>[];   // value ทุกตัวเป็น string ก่อน
};

// ---- CSV parser (simple — handles quoted commas/newlines) ----
function parseCsvGrid(text: string): string[][] {
  // strip BOM
  const stripped = text.replace(/^﻿/, "");
  const lines = stripped.split(/\r\n|\n|\r/);
  if (lines.length === 0) return [];

  const parseLine = (line: string): string[] => {
    const cells: string[] = [];
    let cur = ""; let inQuote = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (inQuote) {
        if (c === '"' && line[i+1] === '"') { cur += '"'; i++; }
        else if (c === '"') { inQuote = false; }
        else cur += c;
      } else {
        if (c === ',') { cells.push(cur); cur = ""; }
        else if (c === '"' && cur === "") { inQuote = true; }
        else cur += c;
      }
    }
    cells.push(cur);
    return cells;
  };

  // แถวว่างข้าม (ยกเว้นแถวแรก = หัวตารางแบบเดิม)
  return lines.filter((l, i) => i === 0 || l.trim()).map((l) => parseLine(l).map((c) => c.trim()));
}

// ---- Excel parser ----
async function parseExcelGrid(file: File): Promise<string[][]> {
  /* eslint-disable @typescript-eslint/no-explicit-any */
  const XLSX: any = await import("xlsx");
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: "array" });
  const sheetName = wb.SheetNames[0];
  const ws = wb.Sheets[sheetName];
  const data = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "" }) as unknown[][];
  // แถวว่างทั้งแถวข้าม (ยกเว้นแถวแรก = หัวตารางแบบเดิม)
  return data
    .filter((cells, i) => i === 0 || (cells && !cells.every((c) => c === "" || c == null)))
    .map((cells) => (cells ?? []).map((c) => String(c ?? "").trim()));
  /* eslint-enable */
}

export type ParseImportOptions = {
  /** หาแถวหัวตารางเอง — ไฟล์ Export บางโปรแกรม (เช่น Zort) มีแถวหัวกลุ่ม/ชื่อรายงานอยู่บนสุด หัวคอลัมน์จริงอยู่แถว 2-3
   *  = แถวแรกใน 15 แถวแรกที่เต็ม ≥ 60% ของแถวที่เต็มสุด · หัวว่างตั้งชื่อ "คอลัมน์ N" · หัวซ้ำต่อท้าย (2)
   *  ไม่ใส่ = แถวแรกเป็นหัวตารางเหมือนเดิม */
  detectHeader?: boolean;
};

/** หาแถวหัวตาราง: แถวแรกใน 15 แถวแรกที่มีช่องไม่ว่าง ≥ 60% ของแถวที่เต็มสุด
 *  (แถวหัวกลุ่ม/ชื่อรายงานมีช่องน้อย → ข้าม · หัวจริงที่ว่างบางช่องยังชนะแถวข้อมูลด้านล่าง) */
export function findHeaderRow(grid: string[][], scan = 15): number {
  const counts = grid.slice(0, scan).map((r) => r.filter((c) => c !== "").length);
  const max = Math.max(0, ...counts);
  const i = counts.findIndex((c) => c > 0 && c >= max * 0.6);
  return i < 0 ? 0 : i;
}

/** ตาราง 2 มิติ → { headers, rows } */
export function gridToParsed(grid: string[][], opts: ParseImportOptions = {}): ParsedFile {
  if (grid.length === 0) return { headers: [], rows: [] };
  const h = opts.detectHeader ? findHeaderRow(grid) : 0;
  let headers = grid[h];
  if (opts.detectHeader) {
    const width = Math.max(headers.length, ...grid.slice(h + 1, h + 50).map((r) => r.length));
    const raw = headers;
    const seen = new Map<string, number>();
    headers = Array.from({ length: width }, (_, j) => {
      const base = raw[j] || `คอลัมน์ ${j + 1}`;
      const n = (seen.get(base) ?? 0) + 1; seen.set(base, n);
      return n === 1 ? base : `${base} (${n})`;
    });
  }
  const rows: Record<string, string>[] = [];
  for (let i = h + 1; i < grid.length; i++) {
    const cells = grid[i];
    if (opts.detectHeader && cells.every((c) => c === "")) continue;
    const row: Record<string, string> = {};
    headers.forEach((name, j) => { row[name] = cells[j] ?? ""; });
    rows.push(row);
  }
  return { headers, rows };
}

export async function parseImportFile(file: File, opts: ParseImportOptions = {}): Promise<ParsedFile> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".xlsx") || name.endsWith(".xls")) {
    return gridToParsed(await parseExcelGrid(file), opts);
  }
  return gridToParsed(parseCsvGrid(await file.text()), opts);
}

// ---- Auto-map headers → schema fields ----

export function autoMapHeaders(headers: string[], fields: ImportField[]): Record<string, string> {
  const map: Record<string, string> = {};   // field.key → csv header
  for (const f of fields) {
    const aliases = [f.key, f.label, ...(f.aliases ?? [])].map(s => s.toLowerCase());
    const match = headers.find(h => aliases.includes(h.toLowerCase()));
    if (match) map[f.key] = match;
  }
  return map;
}

// ---- Validation ----

export type ValidationError = { row: number; field: string; message: string };

export function validateRows(
  rows: Record<string, string>[],
  schema: ImportSchema,
  mapping: Record<string, string>,
): { mappedRows: Record<string, unknown>[]; errors: ValidationError[] } {
  const mappedRows: Record<string, unknown>[] = [];
  const errors: ValidationError[] = [];

  rows.forEach((row, i) => {
    const idx = i + 1;
    const mapped: Record<string, unknown> = {};
    for (const f of schema.fields) {
      const csvCol = mapping[f.key];
      const raw = csvCol ? row[csvCol] : "";

      // required check
      if (f.required && (!raw || !raw.toString().trim())) {
        errors.push({ row: idx, field: f.key, message: `${f.label} ห้ามว่าง` });
        continue;
      }
      if (!raw) { mapped[f.key] = null; continue; }

      // type coerce
      let val: unknown = raw;
      if (f.type === "number") {
        const n = parseFloat(String(raw).replace(/,/g, ""));
        if (isNaN(n)) {
          errors.push({ row: idx, field: f.key, message: `${f.label} ต้องเป็นตัวเลข ("${raw}")` });
          continue;
        }
        val = n;
      } else if (f.type === "boolean") {
        const s = String(raw).toLowerCase().trim();
        if (["true","1","yes","y","ใช่","เปิด","active"].includes(s))  val = true;
        else if (["false","0","no","n","ไม่","ปิด","inactive"].includes(s)) val = false;
        else {
          errors.push({ row: idx, field: f.key, message: `${f.label} ต้องเป็น true/false` });
          continue;
        }
      } else if (f.type === "select" && f.options) {
        if (!f.options.includes(String(raw))) {
          errors.push({ row: idx, field: f.key, message: `${f.label} ต้องเป็น: ${f.options.join("/")}` });
          continue;
        }
      }

      // custom validator
      if (f.validate) {
        const err = f.validate(val, row);
        if (err) { errors.push({ row: idx, field: f.key, message: err }); continue; }
      }

      mapped[f.key] = val;
    }
    mappedRows.push(mapped);
  });

  return { mappedRows, errors };
}

// ---- Built-in schemas ----

export const PRODUCT_IMPORT_SCHEMA: ImportSchema = {
  entityType: "products",
  label:      "สินค้า (Products)",
  uniqueKey:  "sku",
  fields: [
    { key: "sku",           label: "SKU",         type: "text",   aliases: ["รหัสสินค้า","รหัส","sku code","item code"] },
    { key: "name",          label: "ชื่อสินค้า",   type: "text",   required: true, aliases: ["product name","ชื่อ","product"] },
    { key: "category_name", label: "หมวดหมู่",    type: "text",   aliases: ["category","หมวด"] },
    { key: "brand_name",    label: "แบรนด์",       type: "text",   aliases: ["brand","ยี่ห้อ"] },
    { key: "seller_name",   label: "ผู้จำหน่าย",   type: "text",   aliases: ["seller","supplier"] },
    { key: "uom_name",      label: "หน่วย",         type: "text",   aliases: ["unit","หน่วยนับ","uom"] },
    { key: "color",         label: "สี",            type: "text",   aliases: ["colour"] },
    { key: "list_price",    label: "ราคาขาย",      type: "number", aliases: ["price","ราคา","selling price"] },
    { key: "cost_price",    label: "ราคาทุน",      type: "number", aliases: ["cost","ต้นทุน"] },
    { key: "stock_on_hand", label: "สต๊อก",        type: "number", aliases: ["stock","คงเหลือ","qty","quantity"] },
    { key: "active",        label: "ใช้งาน",        type: "boolean",aliases: ["status","สถานะ"] },
    { key: "note",          label: "หมายเหตุ",     type: "text",   aliases: ["notes","remark"] },
    { key: "product_type",  label: "ประเภทสินค้า", type: "text",   aliases: ["type"] },
  ],
};

export const SUPPLIER_IMPORT_SCHEMA: ImportSchema = {
  entityType: "suppliers",
  label:      "ผู้จำหน่าย (Suppliers)",
  uniqueKey:  "code",
  fields: [
    { key: "code",          label: "รหัส",         type: "text",   aliases: ["supplier code","รหัสผู้จำหน่าย"] },
    { key: "name",          label: "ชื่อ",          type: "text",   required: true, aliases: ["supplier name","company name","บริษัท"] },
    { key: "contact_name",  label: "ผู้ติดต่อ",     type: "text",   aliases: ["contact","ชื่อผู้ติดต่อ"] },
    { key: "contact_phone", label: "เบอร์โทร",     type: "text",   aliases: ["phone","tel","เบอร์","โทรศัพท์"] },
    { key: "contact_email", label: "อีเมล",         type: "text",   aliases: ["email","e-mail"] },
    { key: "category",      label: "หมวดหมู่",     type: "text",   aliases: ["category","หมวด"] },
    { key: "address",       label: "ที่อยู่",        type: "text",   aliases: ["addr"] },
    { key: "tax_id",        label: "เลขผู้เสียภาษี",type: "text",   aliases: ["tax id","tax number","เลขประจำตัวผู้เสียภาษี"] },
    { key: "note",          label: "หมายเหตุ",     type: "text",   aliases: ["notes","remark"] },
  ],
};

// Phase 2: Material Families import (entityType ต้องตรงกับ RPC_MAP ใน /api/admin/import)
export const MATERIAL_FAMILY_IMPORT_SCHEMA: ImportSchema = {
  entityType: "material-families",
  label:      "กลุ่มวัตถุดิบ (Material Families)",
  uniqueKey:  "family_code",
  fields: [
    { key: "family_code",       label: "รหัส Family",   type: "text", required: true, aliases: ["code","family","รหัส"] },
    { key: "name_th",           label: "ชื่อ (ไทย)",     type: "text", required: true, aliases: ["name","ชื่อ","ชื่อไทย"] },
    { key: "name_en",           label: "ชื่อ (อังกฤษ)",  type: "text", aliases: ["english name","ชื่ออังกฤษ"] },
    { key: "material_category", label: "หมวดวัตถุดิบ",  type: "text", aliases: ["category","หมวด"] },
    { key: "material_type",     label: "ชนิด",          type: "text", aliases: ["type","ประเภท"] },
    { key: "grade",             label: "เกรด",          type: "text", aliases: ["grade"] },
    { key: "default_uom",       label: "หน่วยเริ่มต้น",  type: "text", aliases: ["uom","unit","หน่วย"] },
    { key: "note",              label: "หมายเหตุ",      type: "text", aliases: ["notes","remark"] },
  ],
};

export const IMPORT_SCHEMAS: Record<string, ImportSchema> = {
  products:  PRODUCT_IMPORT_SCHEMA,
  suppliers: SUPPLIER_IMPORT_SCHEMA,
  "material-families": MATERIAL_FAMILY_IMPORT_SCHEMA,
};

// ---- Template CSV (ของกลาง) — หัวคอลัมน์ = ชื่อ field (+ * ถ้าจำเป็น) ----
export function buildTemplateCsv(schema: ImportSchema): string {
  const esc = (s: string) => /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  const headers = schema.fields.map((f) => esc(f.label + (f.required ? " *" : "")));
  // BOM (เปิดใน Excel ภาษาไทยไม่เพี้ยน) + แถวหัว + 1 แถวว่างให้กรอก
  return "﻿" + headers.join(",") + "\r\n" + schema.fields.map(() => "").join(",") + "\r\n";
}

/** ป้ายชนิด field (ภาษาคน) + คำอธิบาย tooltip */
export function fieldTypeHint(f: ImportField): { label: string; tip: string } {
  switch (f.type) {
    case "number":  return { label: "ตัวเลข", tip: "กรอกตัวเลขเท่านั้น (เช่น 100, 25.5)" };
    case "boolean": return { label: "ใช่/ไม่ใช่", tip: "พิมพ์ true/false, 1/0, ใช่/ไม่, yes/no" };
    case "select":  return { label: "ตัวเลือก", tip: f.options?.length ? `เลือกค่า: ${f.options.join(" / ")}` : "เลือกจากค่าที่กำหนด" };
    default:        return { label: "ข้อความ", tip: "กรอกข้อความ (ถ้าเป็นช่องเชื่อมโยง ให้พิมพ์ชื่อ ระบบจะจับคู่ให้)" };
  }
}

// ---- สร้าง ImportSchema อัตโนมัติจากทะเบียน field (ของกลาง — ใช้ได้ทุกโมดูล) ----
// field จาก /api/admin/field-registry-v2 (โครงหลวม ๆ — อ่านเฉพาะที่ใช้)
type RegistryFieldLite = {
  field_key: string;
  column_name?: string | null;
  field_label?: string | null;
  field_label_en?: string | null;
  ui_field_type?: string | null;
  is_editable?: boolean;
  show_in_form?: boolean;
  is_required?: boolean;
  options?: { options?: string[] } | null;
};

/** แปลงทะเบียน field → ImportSchema (relation รับเป็น "ชื่อ" แล้วให้ server หา id ให้) */
export function buildImportSchemaFromRegistry(
  moduleKey: string, label: string, fields: RegistryFieldLite[],
): ImportSchema {
  const SKIP = new Set(["one2many", "many2many", "related", "computed", "image"]);
  const importFields: ImportField[] = (fields ?? [])
    .filter((f) => f.show_in_form !== false && f.is_editable !== false
      && !SKIP.has(String(f.ui_field_type ?? "text")) && f.field_key !== "id")
    .map((f) => {
      const t = String(f.ui_field_type ?? "text");
      const type: FieldType = t === "number" || t === "currency" ? "number"
        : t === "boolean" ? "boolean"
        : t === "select" ? "select"
        : "text";   // relation/date/text → text (relation จับคู่ด้วยชื่อ)
      const key = String(f.column_name ?? f.field_key);
      const lblTh = String(f.field_label ?? f.field_key);
      const lblEn = String(f.field_label_en ?? "").trim();
      const lbl = tr(lblTh, lblEn || lblTh);   // ไม่มีชื่ออังกฤษ = ใช้ไทยเหมือนเดิม
      return {
        // alias เก็บทั้งไทยและอังกฤษ → ไฟล์ที่หัวคอลัมน์เป็นภาษาไหนก็จับคู่ได้
        key, label: lbl, type, required: !!f.is_required,
        aliases: [lblTh, ...(lblEn ? [lblEn] : []), f.field_key, key],
        ...(type === "select" && f.options?.options?.length ? { options: f.options.options } : {}),
      } as ImportField;
    });
  // id — คอลัมน์สำหรับ "อัปเดตของเดิม" (เว้นว่าง = เพิ่มใหม่) วางไว้บนสุด
  importFields.unshift({ key: "id", label: tr("ID (เว้นว่างถ้าเพิ่มใหม่)", "ID (blank = create new)"), type: "text", aliases: ["id"] });
  // uniqueKey: เดาจากคอลัมน์ที่มักไม่ซ้ำ
  const keys = new Set(importFields.map((f) => f.key));
  const uniqueKey = ["code", "sku", "barcode", "family_code", "pr_no", "po_no"].find((k) => keys.has(k));
  return { entityType: moduleKey, label, uniqueKey, fields: importFields };
}
