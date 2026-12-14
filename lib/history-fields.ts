/**
 * 🕘 ของกลาง (ใช้ได้ทั้งหน้าจอและเซิร์ฟเวอร์) — "ช่องไหนมีประวัติ" + ตัวเทียบข้อความก่อน/หลัง
 *
 * ทะเบียนช่องที่จดประวัติ (เดิมอยู่ใน lib/record-versions — ย้ายมาที่นี่ให้หน้าจอรู้ด้วยว่าช่องไหนมีปุ่มประวัติ)
 *   - VERSIONED_TEXT_FIELDS = จดทุกทางที่บันทึก (ปุ่มบันทึก · AI · แก้หลายรายการ · แท็บราคา) + ย้อนกลับได้
 *   - AI_VERSIONED_EXTRA    = จดเฉพาะตอน AI แก้ (ปุ่มบันทึกปกติยังไม่จด)
 * ปุ่มประวัติรายช่อง (components/field-history) โผล่เองที่ทุกช่องในทะเบียนนี้ · ปิดรายช่องได้ด้วย ui_style.history = false
 * ห้ามใช้: ตัดสินสิทธิ์ (สิทธิ์ดูราคาอยู่ที่ API /api/record-versions — ซ่อนช่องที่ตำแหน่งนั้นมองไม่เห็น)
 */

/** ตารางที่เก็บเวอร์ชัน → คอลัมน์ที่จดทุกทาง */
export const VERSIONED_TEXT_FIELDS: Record<string, readonly string[]> = {
  parent_skus_v2: [
    "name_th", "name_en", "name_platform", "name_platform_en",
    "introduction", "introduction_en",
    "description", "platform_description", "platform_description_en", "english_description",
    // แบรนด์ (รหัส) — แก้ได้หลังสร้างสินค้า (แอดมินเท่านั้น · 2026-12-10) → จดทุกทาง + ย้อนกลับได้ · ป้ายชื่อดู OPTION_LABEL_TABLES
    "brand_id",
  ],
  // ราคาขาย (list_price) + ราคาเต็ม (fake_price) — เจ้าของขอ 2026-12-14 ให้ดูประวัติราคาได้ (ซ่อนตามสิทธิ์ดูราคา)
  skus_v2: ["name_th", "name_en", "description", "list_price", "fake_price"],
};

/** ช่องที่ "จดเวอร์ชันเฉพาะตอน AI แก้" (ประตู Claude/Codex · ใช้ร่าง AI) */
export const AI_VERSIONED_EXTRA: Record<string, readonly string[]> = {
  parent_skus_v2: ["category_id", "warranty", "size_length_cm", "size_height_cm", "size_thickness_cm", "weight_g"],
  skus_v2: ["color_th", "color"],
};

/** ช่องราคา — ประวัติช่องเหล่านี้ต้องผ่านสิทธิ์ดูราคา (API ซ่อนตามสิทธิ์ระดับช่อง) */
export const PRICE_HISTORY_FIELDS = new Set(["list_price", "fake_price"]);

/** ช่องนี้มีประวัติไหม (ทั้งจดทุกทาง + จดเฉพาะ AI) */
export function hasFieldHistory(table: string, key: string): boolean {
  return !!(VERSIONED_TEXT_FIELDS[table]?.includes(key) || AI_VERSIONED_EXTRA[table]?.includes(key));
}

/** ภาษาของช่อง (จากชื่อคอลัมน์) — ใช้ติดป้าย TH/EN ในประวัติ */
export function fieldLangOf(key: string): "th" | "en" | null {
  if (/(_en|^english_.*)$/.test(key) || key === "color" || key === "english_description") return "en";
  if (/_th$/.test(key) || ["name_platform", "introduction", "description", "platform_description"].includes(key)) return "th";
  return null;
}

// ── ตัวเทียบข้อความ (ข้อความยาวต้องอ่านง่าย ไม่ใช่โชว์ทั้งก้อน) ──
export type DiffPart = { t: "same" | "del" | "add"; s: string };

function tokens(s: string): string[] {
  try {
    const Seg = (Intl as unknown as { Segmenter?: new (l: string, o: { granularity: string }) => { segment: (x: string) => Iterable<{ segment: string }> } }).Segmenter;
    if (Seg) return [...new Seg("th", { granularity: "word" }).segment(s)].map((x) => x.segment);
  } catch { /* ไม่มีตัวตัดคำ → ตัดทีละตัวอักษร */ }
  return [...s];
}

function push(out: DiffPart[], t: DiffPart["t"], s: string) {
  if (!s) return;
  const last = out[out.length - 1];
  if (last && last.t === t) last.s += s; else out.push({ t, s });
}

/** เทียบข้อความเก่า → ใหม่ เป็นชิ้น ๆ (คำที่หาย = del · คำที่เพิ่ม = add) · ภาษาไทยตัดคำด้วย Intl.Segmenter */
export function diffText(before: string | null | undefined, after: string | null | undefined): DiffPart[] {
  const a = tokens(String(before ?? "")), b = tokens(String(after ?? ""));
  let p = 0;
  while (p < a.length && p < b.length && a[p] === b[p]) p++;
  let sa = a.length, sb = b.length;
  while (sa > p && sb > p && a[sa - 1] === b[sb - 1]) { sa--; sb--; }
  const out: DiffPart[] = [];
  push(out, "same", a.slice(0, p).join(""));
  const ma = a.slice(p, sa), mb = b.slice(p, sb);
  if (ma.length * mb.length > 1_500_000) {   // ยาวมาก → ไม่เทียบละเอียด (กันหน้าค้าง)
    push(out, "del", ma.join("")); push(out, "add", mb.join(""));
  } else {
    // LCS
    const n = ma.length, m = mb.length;
    const dp: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--)
      dp[i][j] = ma[i] === mb[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    let i = 0, j = 0;
    while (i < n && j < m) {
      if (ma[i] === mb[j]) { push(out, "same", ma[i]); i++; j++; }
      else if (dp[i + 1][j] >= dp[i][j + 1]) { push(out, "del", ma[i]); i++; }
      else { push(out, "add", mb[j]); j++; }
    }
    while (i < n) push(out, "del", ma[i++]);
    while (j < m) push(out, "add", mb[j++]);
  }
  push(out, "same", a.slice(sa).join(""));
  return out;
}

/** ย่อส่วนที่ไม่เปลี่ยนที่ยาวมาก (เหลือหัว/ท้ายรอบ ๆ จุดที่แก้) — ข้อความยาวอ่านง่ายขึ้น */
export function compactDiff(parts: DiffPart[], keep = 40): DiffPart[] {
  return parts.map((x, i) => {
    if (x.t !== "same" || x.s.length <= keep * 2 + 10) return x;
    const first = i === 0, last = i === parts.length - 1;
    if (first) return { t: "same", s: `…${x.s.slice(-keep)}` };
    if (last) return { t: "same", s: `${x.s.slice(0, keep)}…` };
    return { t: "same", s: `${x.s.slice(0, keep)} … ${x.s.slice(-keep)}` };
  });
}
