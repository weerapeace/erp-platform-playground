/**
 * 🎬 ไอคอนฉาก (ของกลาง · ชุดไอคอนขยับตามความหมาย · 2026-12-11)
 *   ค่า = "a:sc-<ชื่อ>[#สี]" ผ่าน <Icon> กลางเหมือนไอคอนขยับอื่น (lib/icon-anim · components/icon/animated-line)
 *   ต่างจาก FULL_ANIMS: วาดเส้นชุดใหม่ทั้งภาพ (กรอบ 24×24) แล้วขยับเฉพาะชิ้นย่อย — ท่าเป็น CSS ใน components/icon/icon-anim.css (.ia-sc-*)
 *   ใช้ที่: แถบเมนูลัด (components/shortcut-bar — เลือกตาม href เมนู) · ที่อื่นใส่ค่า a:sc-* ได้เลย
 *   เครื่องที่ตั้ง "ลดการเคลื่อนไหว" = นิ่ง (กฎเดิมใน icon-anim.css)
 */

/** ชิ้นเส้น: d = path · c = ท่า (คลาส ia-sc-<c>) · o = จุดหมุน "x y" ในกรอบ 24 */
export type ScenePart = { d: string; c?: string; o?: string };
export type SceneIcon = { label: string; label_en: string; parts: ScenePart[] };

const circle = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0`;

export const SCENE_ICONS: Record<string, SceneIcon> = {
  // กระดาน 3 คอลัมน์ — การ์ดเลื่อนจากคอลัมน์ 1 ไป 2
  "sc-board": { label: "กระดานงาน", label_en: "Board", parts: [
    { d: "M3 5a1 1 0 0 1 1 -1h16a1 1 0 0 1 1 1v14a1 1 0 0 1 -1 1h-16a1 1 0 0 1 -1 -1z" }, { d: "M9 4v16" }, { d: "M15 4v16" },
    { d: "M16.5 7h3v3h-3z" }, { d: "M10.5 13h3v3h-3z" },
    { d: "M4.5 7h3v3h-3z", c: "card" },
  ] },
  // โรงงานฟันเลื่อย — ควัน 2 ก้อนลอยขึ้นจากปล่องแล้วจาง
  "sc-factory": { label: "โรงงาน", label_en: "Factory", parts: [
    { d: "M3 21v-9l5 3v-3l5 3v-3l5 3v-8h3v14" }, { d: "M2 21h20" }, { d: "M7 18h2" }, { d: "M12 18h2" },
    { d: circle(19.5, 5, 1), c: "smoke1", o: "19.5 5" }, { d: circle(18.5, 2.5, 1.2), c: "smoke2", o: "18.5 2.5" },
  ] },
  // ต้นไม้โหนด (สูตรผลิต) — กิ่งล่าง 2 ลูกเด้งออกสลับจังหวะ
  "sc-tree": { label: "สูตรผลิต", label_en: "BOM tree", parts: [
    { d: "M10 3h4v4h-4z" }, { d: "M12 7v4" }, { d: "M6 11h12" }, { d: "M6 11v2.5" }, { d: "M18 11v2.5" },
    { d: circle(6, 16.5, 2.5), c: "pop1", o: "6 16.5" }, { d: circle(18, 16.5, 2.5), c: "pop2", o: "18 16.5" },
  ] },
  // กล่องเปิดฝา (ฝาหมุนจากมุมซ้ายล่าง)
  "sc-box": { label: "กล่องเปิดฝา", label_en: "Open box", parts: [
    { d: "M4.5 10h15v10h-15z" }, { d: "M10 14h4" },
    { d: "M3 7h18v3h-18z", c: "lid", o: "3 10" },
  ] },
  // จานสี — หมุนนิดหนึ่ง จุดสี 3 จุดเต้นสลับกัน
  "sc-palette": { label: "จานสี", label_en: "Palette", parts: [
    { d: "M12 21a9 9 0 0 1 0 -18c4.97 0 9 3.582 9 8c0 1.06 -.474 2.078 -1.318 2.828c-.844 .75 -1.989 1.172 -3.182 1.172h-2.5a2 2 0 0 0 -1 3.75a1.3 1.3 0 0 1 -1 2.25", c: "pal", o: "12 12" },
    { d: circle(8, 11, 1), c: "dot1", o: "8 11" }, { d: circle(12, 7.5, 1), c: "dot2", o: "12 7.5" }, { d: circle(16, 11, 1), c: "dot3", o: "16 11" },
  ] },
  // เข็มเย็บขึ้นลงเหนือเส้นด้าย
  "sc-needle": { label: "เข็มเย็บ", label_en: "Needle", parts: [
    { d: "M3 19c3 -3 5 3 9 0s6 3 9 0" },
    { d: "M12 2.5v11.5l-.6 -1.5" , c: "needle" }, { d: circle(12, 4.2, 0.7), c: "needle" },
  ] },
  // ลูกศรวิ่งเข้ากล่อง (ส่งงานคืน)
  "sc-return": { label: "ส่งเข้ากล่อง", label_en: "Into box", parts: [
    { d: "M4 13v6a1 1 0 0 0 1 1h14a1 1 0 0 0 1 -1v-6" }, { d: "M4 13h4.5l1 2h5l1 -2h4.5" },
    { d: "M12 3v8", c: "arrow" }, { d: "M9 8l3 3l3 -3", c: "arrow" },
  ] },
  // กรรไกร 2 ใบมีดอ้า/หุบ
  "sc-scissors": { label: "กรรไกร", label_en: "Scissors", parts: [
    { d: circle(6, 7, 3), c: "bladeA", o: "12 12" }, { d: "M8.6 8.6l10.4 10.4", c: "bladeA", o: "12 12" },
    { d: circle(6, 17, 3), c: "bladeB", o: "12 12" }, { d: "M8.6 15.4l10.4 -10.4", c: "bladeB", o: "12 12" },
  ] },
  // ใบเสร็จเลื่อนออกจากเครื่องพิมพ์
  "sc-receipt": { label: "พิมพ์ใบเสร็จ", label_en: "Receipt", parts: [
    { d: "M8 8v-4h8v4" }, { d: "M5 8h14a1 1 0 0 1 1 1v5a1 1 0 0 1 -1 1h-14a1 1 0 0 1 -1 -1v-5a1 1 0 0 1 1 -1z" }, { d: "M7 15h10" },
    { d: "M8 15v6l1.3 -.8l1.3 .8l1.4 -.8l1.4 .8l1.3 -.8l1.3 .8v-6", c: "paper" },
  ] },
  // ── งานเหมา (จ่ายงานเหมา · 2026-12-11)
  // ผ้าพับ — ชั้นบนพับลงมาทับ
  "sc-fold": { label: "พับผ้า", label_en: "Fold", parts: [
    { d: "M4 15h16v4h-16z" }, { d: "M4 11h16v4" },
    { d: "M4 11l16 0l0 -4l-16 0z", c: "fold", o: "12 11" },
  ] },
  // ค้อนตอกหมุดลงบนแผ่น
  "sc-rivet": { label: "ค้อนตอก", label_en: "Rivet hammer", parts: [
    { d: "M3 20h18" }, { d: circle(12, 18.2, 1.2) },
    { d: "M13 13l6 -6", c: "hammer", o: "19 7" }, { d: "M15.5 4.5l4 4l-2 2l-4 -4z", c: "hammer", o: "19 7" },
  ] },
  // วงตะเข็บรอบใบ หมุน
  "sc-seam": { label: "เย็บรอบใบ", label_en: "Edge seam", parts: [
    { d: "M4 4h16v16h-16z" },
    { d: "M7 7h2M11 7h2M15 7h2M17 9v2M17 13v2M15 17h2M11 17h2M7 17h2M7 13v2M7 9v2", c: "seam", o: "12 12" },
  ] },
  // ดาวระยิบ + ประกายเล็ก
  "sc-star": { label: "ติดดาว", label_en: "Star stud", parts: [
    { d: "M12 4l2.3 4.7l5.2 .8l-3.8 3.6l.9 5.2l-4.6 -2.4l-4.6 2.4l.9 -5.2l-3.8 -3.6l5.2 -.8z", c: "twinkle", o: "12 12" },
    { d: "M20 3v2M19 4h2", c: "spark1", o: "20 4" }, { d: "M4 18v2M3 19h2", c: "spark2", o: "4 19" },
  ] },
  // ก้อนนุ่นพองยุบ
  "sc-stuff": { label: "ยัดนุ่น", label_en: "Stuffing", parts: [
    { d: "M7 18a4 4 0 0 1 -.5 -8a5 5 0 0 1 9.5 -1.5a4 4 0 0 1 1.5 7.8z", c: "puff", o: "12 16" },
    { d: "M10 21h4" },
  ] },
};

export const isSceneKey = (k: string) => k.startsWith("sc-") && !!SCENE_ICONS[k];
export const sceneDef = (k: string): { d: string[] } | null => (SCENE_ICONS[k] ? { d: SCENE_ICONS[k].parts.map((p) => p.d) } : null);
