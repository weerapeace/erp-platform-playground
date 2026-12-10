/**
 * ตัดบรรทัดข้อความในกล่องข้อความ (area text) — SVG ไม่ตัดบรรทัดเอง เลยตัดตอนบันทึกเป็นหลาย tspan · 2026-12-10
 *   ตัดตรงช่องว่างก่อน · คำยาวเกินกล่อง/ภาษาไทย (ไม่มีช่องว่าง) = ตัดตามคำด้วย Intl.Segmenter (ถ้ามี) ไม่งั้นทีละตัวอักษร
 *   ขึ้นบรรทัดใหม่ที่ผู้ใช้กดเอง (Enter) คงไว้
 *   measure(s) = ความกว้างของข้อความ (หน่วยเดียวกับ maxW) — หน้าเว็บใช้ canvas measureText · เทสต์ใช้ตัวนับง่าย ๆ
 */
export function segmentWords(s: string): string[] {
  const Seg = (Intl as unknown as { Segmenter?: new (l: string, o: { granularity: "word" }) => { segment(t: string): Iterable<{ segment: string }> } }).Segmenter;
  if (Seg) return Array.from(new Seg("th", { granularity: "word" }).segment(s), (x) => x.segment);
  return s.split(/(\s+)/).filter(Boolean);
}

export function wrapText(text: string, maxW: number, measure: (s: string) => number): string {
  if (!(maxW > 0)) return text;
  const out: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const w of segmentWords(para)) {
      const next = line + w;
      if (!line || measure(next.trimEnd()) <= maxW) line = next;
      else {
        // ไม่พอ → ขึ้นบรรทัดใหม่ (ช่องว่างหัวบรรทัดทิ้ง)
        out.push(line.trimEnd());
        line = w.replace(/^\s+/, "");
      }
      // คำเดียวยาวเกินกล่อง → ตัดทีละตัวอักษร
      while (line.trim() && measure(line.trimEnd()) > maxW && line.length > 1) {
        let k = line.length - 1;
        while (k > 1 && measure(line.slice(0, k)) > maxW) k--;
        out.push(line.slice(0, k));
        line = line.slice(k);
      }
    }
    out.push(line.trimEnd());
  }
  return out.join("\n");
}
