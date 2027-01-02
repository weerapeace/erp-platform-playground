/**
 * เพิ่มแบบ/ไซส์ให้สีที่มีอยู่ — ตัวประกอบแถว SKU ใหม่ (pure · เทสต์ lib/__tests__/variant-adder.test.ts)
 * เจ้าของเลือก 2027-01-02: ชื่อสี = สีล้วนของตัวหลัก · ชื่อแบบ/ไซส์อยู่ที่ attribute_values.variant_option เท่านั้น
 *   เดิมต่อ "สี / แบบ" ลงช่องชื่อสี → ร้านเห็นเป็นคนละสีทุกตัว และใช้รหัสแทนชื่อสีเมื่อตัวหลักยังไม่มีชื่อ
 */
export type VariantOpt = { code: string; value: string; value_en?: string };
export type VariantBase = Record<string, unknown>;
export type VariantDraft = { code: string; base: VariantBase; opt: VariantOpt; color_th: string; color: string; exists: boolean };

const s = (v: unknown) => String(v ?? "").trim();
/** ชื่อสีไทยของตัวหลัก · ว่าง = ต้องให้คนกรอกก่อน (ห้ามใช้รหัสแทน) */
export const baseColorTh = (b: VariantBase): string => s(b.color_th);
export const cleanOpts = (opts: VariantOpt[]): VariantOpt[] => opts
  .map((o) => ({ code: s(o.code), value: s(o.value), ...(s(o.value_en) ? { value_en: s(o.value_en) } : {}) }))
  .filter((o) => o.code && o.value);

/** ตัวย่อหรือชื่อแบบที่ซ้ำกันในรายการ (ไม่สนตัวพิมพ์) */
export function duplicateOpts(opts: VariantOpt[]): string[] {
  const out = new Set<string>();
  for (const k of ["code", "value"] as const) {
    const seen = new Set<string>();
    for (const o of cleanOpts(opts)) { const v = o[k].toLowerCase(); if (seen.has(v)) out.add(o[k]); seen.add(v); }
  }
  return [...out];
}

/** ทุกสี × ทุกแบบ · names = ชื่อสีที่กรอกให้ตัวหลักที่ยังไม่มีชื่อ { id: ชื่อ } */
export function buildVariantDrafts(bases: VariantBase[], opts: VariantOpt[], existing: Set<string>, titleField = "code", names: Record<string, string> = {}): VariantDraft[] {
  const have = new Set([...existing].map((c) => c.toUpperCase()));
  return bases.flatMap((base) => cleanOpts(opts).map((opt) => {
    const code = s(base[titleField]) + opt.code;
    return { code, base, opt, color_th: baseColorTh(base) || s(names[s(base.id)]), color: s(base.color), exists: have.has(code.toUpperCase()) };
  }));
}

/** แถวที่ส่งไปบันทึก */
export function variantBody(d: VariantDraft, x: { fkField: string; parentValue: string | number; titleField: string; optName: string }): Record<string, unknown> {
  return {
    [x.fkField]: x.parentValue, [x.titleField]: d.code,
    name_th: `${d.color_th} / ${d.opt.value}`,
    color_th: d.color_th, color: d.color || null,
    list_price: d.base.list_price ?? null, fake_price: d.base.fake_price ?? null,
    attribute_values: { variant_option: { code: d.opt.code, name: s(x.optName) || "ตัวเลือก", value: d.opt.value, ...(d.opt.value_en ? { value_en: d.opt.value_en } : {}) } },
    is_active: true,
  };
}
