/**
 * 🩺 ตรวจสุขภาพ BOM — ป้าย/คำอธิบาย/การจัดกลุ่ม ของปัญหาในสูตรผลิต (ของกลาง · pure ไม่ยิง DB · เทสต์ lib/__tests__/bom-health.test.ts)
 *
 * ข้อมูลมาจาก view public.bom_health_issues (migration 202701080900) ผ่าน GET /api/bom/health
 *   ต้องแก้ (error):  qty_zero จำนวน 0/ว่าง · qty_negative ติดลบ · orphan รหัสหาไม่เจอ · inactive วัตถุดิบเลิกใช้
 *   ควรดู (warning): drift ค่าไม่ตรง SKU (หน่วย/หน้ากว้าง/ขนาดผืน/มาเป็น · กติกา lib/bom-sku-drift) · duplicate บรรทัดซ้ำเป๊ะ
 *                    family_missing สีในรุ่นยังไม่มีสูตร (สีอื่นในรุ่นเดียวกันมีแล้ว)
 *   เพิ่มชนิดปัญหาใหม่ = แก้ view + KIND_META ที่นี่พร้อมกัน
 *
 * ยกเว้น (ignore) = ตาราง bom_health_ignores (issue_key + เหตุผล) — ปัญหาที่ยกเว้นไม่นับในตัวเลข แต่เปิดดูได้
 * ใช้ที่: หน้า /master/bom/health · ป้ายในลิ้นชักรุ่น (lib/parent-health bomErrors/bomWarnings) · ป้ายในหน้าแก้สูตร
 */

export type BomHealthKind = "qty_zero" | "qty_negative" | "orphan" | "inactive" | "drift" | "duplicate" | "family_missing";
export type BomHealthSeverity = "error" | "warning";

export type BomHealthIssue = {
  issue_key: string;
  kind: BomHealthKind;
  severity: BomHealthSeverity;
  line_id: string | null;
  bom_code: string | null;
  bom_id: string | null;
  product_sku: string | null;
  product_name: string | null;
  parent_id: string | null;
  component_sku: string | null;
  component_name: string | null;
  qty: number | null;
  uom: string | null;
  /** ใส่โดย API — มีเหตุผลยกเว้นแล้ว */
  ignored?: { reason: string; by: string | null; at: string } | null;
};

/** วิธีแก้: bom = เปิดตัวแก้สูตร · sku_sync = หน้าเก็บกวาดรหัส/ค่าไม่ตรง SKU · copy = เปิดหน้าสูตรของสินค้านี้ (คัดลอกจากสีพี่น้อง) */
export type BomHealthFix = "bom" | "sku_sync" | "copy";

export const KIND_META: Record<BomHealthKind, { severity: BomHealthSeverity; th: string; en: string; hintTh: string; hintEn: string; fix: BomHealthFix }> = {
  qty_zero:       { severity: "error",   th: "จำนวนเป็น 0", en: "Quantity is 0", hintTh: "ใส่จำนวนที่ใช้ต่อ 1 ชิ้น หรือลบบรรทัดถ้าไม่ใช้", hintEn: "Enter the quantity per unit, or remove the line", fix: "bom" },
  qty_negative:   { severity: "error",   th: "จำนวนติดลบ", en: "Negative quantity", hintTh: "จำนวนต้องมากกว่า 0", hintEn: "Quantity must be above 0", fix: "bom" },
  orphan:         { severity: "error",   th: "รหัสหาไม่เจอ", en: "Code not found", hintTh: "ไม่มีรหัสนี้ในข้อมูลสินค้าแล้ว — เลือก SKU ใหม่", hintEn: "This code no longer exists — pick a new SKU", fix: "sku_sync" },
  inactive:       { severity: "error",   th: "วัตถุดิบเลิกใช้แล้ว", en: "Material archived", hintTh: "วัตถุดิบถูกปิดใช้งาน — เปลี่ยนเป็นตัวที่ยังใช้อยู่", hintEn: "This material is archived — swap it for an active one", fix: "bom" },
  drift:          { severity: "warning", th: "หน่วย/ขนาดไม่ตรง SKU", en: "Unit/size differs from SKU", hintTh: "หน่วย หน้ากว้าง หรือขนาดผืนในสูตรต่างจากข้อมูลวัตถุดิบ — กด อัปเดต หรือ คงค่าสูตร", hintEn: "Unit, width or sheet size differs from the material — update or keep", fix: "sku_sync" },
  duplicate:      { severity: "warning", th: "บรรทัดซ้ำ", en: "Duplicate line", hintTh: "มีบรรทัดเดียวกันทุกช่องซ้ำในสูตร — ลบออก 1 บรรทัด หรือยกเว้นถ้าตั้งใจ", hintEn: "An identical line appears twice — remove one or ignore if intended", fix: "bom" },
  family_missing: { severity: "warning", th: "สีนี้ยังไม่มีสูตร", en: "This colour has no BOM", hintTh: "สีอื่นในรุ่นเดียวกันมีสูตรแล้ว — คัดลอกจากสีพี่น้องแล้วเปลี่ยนวัตถุดิบตามสี", hintEn: "Sibling colours have a BOM — copy one and swap colour materials", fix: "copy" },
};

export const KIND_ORDER: BomHealthKind[] = ["qty_zero", "qty_negative", "orphan", "inactive", "drift", "duplicate", "family_missing"];

export const isBomHealthKind = (v: unknown): v is BomHealthKind => typeof v === "string" && v in KIND_META;

export type BomHealthTotals = { error: number; warning: number; ignored: number; byKind: Record<BomHealthKind, number> };

/** นับ (ไม่นับที่ยกเว้นแล้ว) */
export function healthTotals(issues: BomHealthIssue[]): BomHealthTotals {
  const byKind = Object.fromEntries(KIND_ORDER.map((k) => [k, 0])) as Record<BomHealthKind, number>;
  let error = 0, warning = 0, ignored = 0;
  for (const i of issues) {
    if (i.ignored) { ignored++; continue; }
    byKind[i.kind] = (byKind[i.kind] ?? 0) + 1;
    if (i.severity === "error") error++; else warning++;
  }
  return { error, warning, ignored, byKind };
}

export type HealthFilter = { severity?: BomHealthSeverity | ""; kind?: BomHealthKind | ""; showIgnored?: boolean; q?: string };

export function filterIssues(issues: BomHealthIssue[], f: HealthFilter): BomHealthIssue[] {
  const q = (f.q ?? "").trim().toLowerCase();
  return issues.filter((i) => {
    if (!f.showIgnored && i.ignored) return false;
    if (f.showIgnored && !i.ignored) return false;
    if (f.severity && i.severity !== f.severity) return false;
    if (f.kind && i.kind !== f.kind) return false;
    if (q) {
      const hay = `${i.bom_code ?? ""} ${i.product_sku ?? ""} ${i.product_name ?? ""} ${i.component_sku ?? ""} ${i.component_name ?? ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

/** เรียง: ต้องแก้ก่อน → ตามชนิด → รหัสสินค้า */
export function sortIssues(issues: BomHealthIssue[]): BomHealthIssue[] {
  const ko = (k: BomHealthKind) => KIND_ORDER.indexOf(k);
  return [...issues].sort((a, b) =>
    (a.severity === b.severity ? 0 : a.severity === "error" ? -1 : 1)
    || ko(a.kind) - ko(b.kind)
    || (a.product_sku ?? "").localeCompare(b.product_sku ?? "")
    || (a.component_sku ?? "").localeCompare(b.component_sku ?? ""));
}

/** คำอธิบายแถวสั้น ๆ (ใช้ในตาราง/Excel) */
export function issueDetail(i: BomHealthIssue, lang: "th" | "en" = "th"): string {
  const m = KIND_META[i.kind];
  const what = i.component_sku ? `${i.component_sku}${i.component_name ? ` ${i.component_name}` : ""}` : "";
  const label = lang === "en" ? m.en : m.th;
  if (i.kind === "family_missing") return label;
  if (i.kind === "drift" && i.uom) return `${what} · ${label} (${lang === "en" ? "BOM unit" : "หน่วยในสูตร"} ${i.uom})`;
  return what ? `${what} · ${label}` : label;
}

/** ลิงก์ไปแก้ — ไม่มีที่ไป = null */
export function fixHref(i: BomHealthIssue): string | null {
  const m = KIND_META[i.kind];
  if (m.fix === "sku_sync") return "/master/bom/sku-sync";
  if (m.fix === "copy") return i.product_sku ? `/master/bom-headers?open=${encodeURIComponent(i.product_sku)}` : null;
  return i.bom_id ? `/master/bom?bom=${encodeURIComponent(i.bom_id)}` : null;
}

/** ตรวจเหตุผลยกเว้น (ต้องมี · ≤ 300 ตัวอักษร) */
export function cleanIgnoreReason(v: unknown): string | null {
  const s = typeof v === "string" ? v.trim().replace(/\s+/g, " ") : "";
  return s ? s.slice(0, 300) : null;
}

/** issue_key ต้องเป็น "<ชนิด>:<id/รหัส>" ของชนิดที่รู้จัก */
export function validIssueKey(v: unknown): { key: string; kind: BomHealthKind } | null {
  if (typeof v !== "string" || v.length > 200) return null;
  const at = v.indexOf(":");
  if (at < 1 || at === v.length - 1) return null;
  const kind = v.slice(0, at);
  return isBomHealthKind(kind) ? { key: v, kind } : null;
}
