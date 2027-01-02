/**
 * 🎨 Creative Studio รอบ 11 — ชุดทดสอบ "AI อ่านเอฟเฟกต์งานดีไซน์" 50 แบบ (จาก Creative-Studio-Master-Plan · เจ้าของเลือกข้อเสนอ 1–4 · 2026-12-05)
 *   ข้อละ: กลุ่ม (ก ตัวอักษร · ข รูปภาพ · ค ตกแต่ง) · สิ่งที่ AI ต้องจับได้ · prompt ChatGPT สร้างรูปตัวอย่าง · เกณฑ์ให้คะแนนอัตโนมัติ
 *   ให้คะแนนอัตโนมัติ (ข้อ 1) = ผลอ่าน "มีอย่างใดอย่างหนึ่ง" ตามเกณฑ์ (เอฟเฟกต์/ชั้น/ทรงตัด/ชนิดกล่อง/ช่วงฟอนต์/คำในคำอธิบาย) → คนกดแก้ ผ่าน/พลาด ได้เสมอ
 *   วิธีทำใน Photoshop ข้อ 24–50 (ข้อ 4) = บทเรียนในศูนย์เรียนรู้ STUDIO_EFFECTS_LESSON_ID (ขั้นที่ = เลขข้อ − 23 · เนื้อหาอยู่ในฐานข้อมูล แก้ได้ในศูนย์เรียนรู้)
 */
import type { MaskShape, RefAiResult, TextFx, ZoneType } from "@/lib/creative-studio-refs";

export const EFFECT_CASES_TABLE = "studio_effect_cases";
export const EFFECT_READS_TABLE = "studio_effect_reads";
/** บทเรียน "เอฟเฟกต์รูปภาพใน Photoshop (ข้อ 24–50)" ใน erp_help_guides */
export const STUDIO_EFFECTS_LESSON_ID = "5f0e2c11-7a3b-4d6e-9c21-0b8f4e6a2d50";
export const effectLessonHref = (n: number) => (n >= 24 ? `/misc/learn?lesson=${STUDIO_EFFECTS_LESSON_ID}&step=${n - 23}` : null);

export type EffectGroup = "A" | "B" | "C";
export const EFFECT_GROUPS: { key: EffectGroup; th: string; en: string; from: number; to: number }[] = [
  { key: "A", th: "ก. ตัวอักษร", en: "A. Type", from: 1, to: 23 },
  { key: "B", th: "ข. รูปภาพ", en: "B. Images", from: 24, to: 40 },
  { key: "C", th: "ค. ตกแต่ง", en: "C. Decoration", from: 41, to: 50 },
];
/** เกณฑ์อัตโนมัติ — ผ่านเมื่อเจออย่างใดอย่างหนึ่ง */
export type EffectRule = { fx?: TextFx[]; layer?: "back"; mask?: MaskShape[]; zones?: ZoneType[]; spans?: boolean; fonts2?: boolean; images3?: boolean; kw?: RegExp };
export type EffectCase = { n: number; g: EffectGroup; th: string; en: string; expect: string; expect_en: string; prompt: string; rule: EffectRule };

export const EFFECT_PROMPT_SUFFIX = "Flat graphic design sample, clean layout, one effect clearly visible, no extra elements, square 1:1.";

const C = (n: number, th: string, en: string, expect: string, expect_en: string, prompt: string, rule: EffectRule): EffectCase => ({ n, g: n <= 23 ? "A" : n <= 40 ? "B" : "C", th, en, expect, expect_en, prompt, rule });
export const EFFECT_CASES: EffectCase[] = [
  C(1, "สคริปต์ผสมตัวบล็อกในคำเดียว", "Script and block mixed in one line", "แยกฟอนต์ต่อคำ/ต่อช่วงตัวอักษร", "Font split per word/per part", 'Typography poster with the word "Sweetie" mixing a bold sans-serif block word and a flowing script word in the same title, black background, white text.', { spans: true, kw: /script|สคริปต์/i }),
  C(2, "ตัวแรกสคริปต์ใหญ่ ตัวที่เหลือ serif", "Big script first letter, serif rest", "ฟอนต์ต่างกันในคำเดียว", "Different fonts in one word", 'Title "Blushed" where the first letter is a large decorative script capital and the remaining letters are a bold serif, white text on soft pink.', { spans: true, kw: /script.*serif|serif.*script|drop ?cap/i }),
  C(3, "ตัวเส้นขอบ (outline) ไม่ทึบ", "Outline letters, not filled", "stroke อย่างเดียว ไม่มีสีเติม", "Stroke only, no fill", 'The word "OUTLINE" in thin outline-only letters (stroke, no fill) on a solid pastel background.', { fx: ["outline"] }),
  C(4, "ตัวเส้นขอบซ้อนทับตัวทึบ", "Outline over solid text", "สองชั้นข้อความตำแหน่งเดียวกัน", "Two text layers in the same spot", "Large bold solid word with an outlined copy of the same word offset slightly on top, overlapping, poster style.", { fx: ["outline"], kw: /overlap|offset|ซ้อน/i }),
  C(5, "ลายน้ำตัวใหญ่จางหลังภาพ", "Huge faint watermark behind", "ข้อความโปร่งใสอยู่เลเยอร์ล่างสุด", "See-through text on the bottom layer", 'Huge faded ghost watermark word "STUDIO" behind a small foreground subject and small title, very low opacity.', { fx: ["ghost"], kw: /watermark|ลายน้ำ|จาง/i }),
  C(6, "ตัวกลับด้าน / สะท้อน", "Flipped / mirrored text", "flip แนวนอน/แนวตั้ง", "Horizontal/vertical flip", 'The word "MIRROR" flipped horizontally as a reversed mirrored text, bold sans-serif, light background.', { fx: ["flip"], kw: /mirror|flip|กลับด้าน|สะท้อน/i }),
  C(7, "ตัวโค้งตามเส้น / วงกลม", "Text on a curve / circle", "text on path + รัศมี", "Text on path + radius", 'Text "AROUND THE CIRCLE" set on a circular path forming a ring, minimal design.', { fx: ["curve"], kw: /circular|on a path|text on path|โค้ง|วงกลม/i }),
  C(8, "ตัวอักษรซ้อนทับกันเอง", "Overlapping letters", "ลำดับซ้อนของแต่ละตัว", "Stacking order of each letter", "Display font where letters overlap each other tightly, with visible overlaps, bold serif, editorial poster.", { kw: /overlap|ซ้อน/i }),
  C(9, "ข้อความจิ๋วเป็นแถวเครดิต", "Tiny credit-line text", "อ่านข้อความเล็ก + ระยะห่างตัวอักษร", "Small text + letter spacing", "Tiny credit text in several rows (4-5 lines of micro text) framing a poster, like film credits, monochrome.", { kw: /credit|micro|tiny|ตัวเล็ก|เครดิต/i }),
  C(10, "ตัวนูน / 3D / bevel", "Embossed / 3D / bevel", "มีมิติ ไม่ใช่ตัวแบน", "Has depth, not flat", 'The word "EMBOSS" as a 3D embossed/beveled raised text on a paper texture.', { kw: /3d|emboss|bevel|นูน|มิติ/i }),
  C(11, "โครเมียม / เมทัลลิก", "Chrome / metallic", "ไล่สีสะท้อนแสง", "Reflective gradient", 'The word "CHROME" in liquid chrome metallic lettering with strong reflections, dark background.', { kw: /chrome|metal|โครเมียม|เมทัล|โลหะ/i }),
  C(12, "นีออน / เรืองแสง", "Neon / glowing", "glow รอบตัวอักษร", "Glow around the letters", 'The word "NEON" as a glowing neon tube sign with outer glow on a dark wall.', { fx: ["glow"], kw: /neon|glow|นีออน|เรือง/i }),
  C(13, "เงายาว / drop shadow", "Long shadow / drop shadow", "ทิศทางและสีเงา", "Shadow direction and colour", "Bold word with a long flat diagonal shadow stretching to the bottom right.", { fx: ["shadow"], kw: /shadow|เงา/i }),
  C(14, "ไล่สี (gradient)", "Gradient fill", "จุดสี + ทิศทาง", "Colour stops + direction", 'The word "GRADIENT" with a smooth pink-to-orange gradient fill, clean background.', { fx: ["gradient"], kw: /gradient|ไล่สี/i }),
  C(15, "พื้นผิวเกรน / ขูดขีด (grunge)", "Grain / scratched (grunge)", "texture บนตัวอักษร", "Texture on the letters", 'Distressed grunge lettering "GRUNGE" with scratched, worn texture and rough edges.', { fx: ["grain"], kw: /grunge|distress|texture|ขูด|เกรน|พื้นผิว/i }),
  C(16, "ตัวซ้ำเป็นแถว (echo)", "Repeated rows (echo)", "จำนวนรอบ + ระยะ", "Number of repeats + spacing", "A word repeated 5 times in a stacked echo, each copy fading or outlined, vertical stack.", { kw: /echo|repeat|ซ้ำ/i }),
  C(17, "ตัวแนวตั้ง / หมุน 90°", "Vertical / rotated 90°", "มุมหมุน", "Rotation angle", "Vertical text rotated 90 degrees running along the poster edge, plus a small horizontal title.", { kw: /vertical|rotat|90|แนวตั้ง|หมุน/i }),
  C(18, "ตัวบิดเบี้ยว / liquid / warp", "Distorted / liquid / warp", "การบิดรูปทรง", "Shape distortion", 'The word "LIQUID" with warped, melting, wavy distorted letterforms.', { kw: /warp|liquid|distort|melt|บิด|เบี้ยว/i }),
  C(19, "ตัวพิกเซล / บิตแมป", "Pixel / bitmap", "ฟอนต์พิกเซล", "Pixel font", 'The word "PIXEL" in an 8-bit bitmap pixel font, retro style.', { kw: /pixel|bitmap|8.?bit|พิกเซล/i }),
  C(20, "ลายมือ / พู่กัน", "Handwriting / brush", "ฟอนต์ลายมือ ไม่ใช่ฟอนต์ทั่วไป", "Handwriting font, not a standard one", 'The word "Handmade" in an expressive hand-painted brush script, ink texture.', { kw: /brush|hand.?(written|painted|lettering)|ลายมือ|พู่กัน/i }),
  C(21, "ฟอนต์ไทยผสมอังกฤษ", "Thai and English fonts mixed", "แยกภาษา + ฟอนต์ต่อภาษา", "Languages split + a font for each", "A bilingual Thai and English headline (Thai script next to Latin text) with matching modern fonts.", { fonts2: true, spans: true, kw: /thai.*english|english.*thai|ไทย.*อังกฤษ|อังกฤษ.*ไทย|bilingual|สองภาษา/i }),
  C(22, "ตัวเจาะ (knockout) เห็นภาพข้างหลัง", "Knockout text showing the photo", "ข้อความเป็นมาสก์", "Text used as a mask", "Giant bold word acting as a knockout mask, showing a photo of clouds through the letter shapes.", { kw: /knock.?out|clipping|text mask|เจาะ|มาสก์/i }),
  C(23, "ตัวฮาล์ฟโทน", "Halftone letters", "จุดพิมพ์ในตัวอักษร", "Print dots inside the letters", 'The word "HALFTONE" filled with a halftone dot pattern, print style.', { kw: /halftone|ฮาล์ฟโทน|จุดพิมพ์/i }),
  C(24, "ข้อความอยู่หลังตัวแบบ", "Text behind the subject", "ลำดับเลเยอร์ (text behind subject)", "Layer order (text behind subject)", "Poster where the big headline is placed behind a fashion model cut-out, so the person overlaps the text (text-behind-subject effect).", { layer: "back", kw: /behind (the )?(subject|model|person)|หลังตัวแบบ|หลังคน/i }),
  C(25, "รูปตัดเป็นทรงดาว / ทรงพิเศษ", "Photo cut to a star / special shape", "รูปทรงมาสก์", "Mask shape", "A portrait photo cropped into a star-shaped cut-out, on a pastel poster.", { mask: ["star", "circle", "arch", "round", "free"] }),
  C(26, "รูปในกรอบหน้าต่างเบราว์เซอร์ retro", "Photo in a retro browser window", "กรอบ UI + รูปข้างใน", "UI frame + the photo inside", "A retro desktop browser window frame (classic OS style) containing a small photo, placed on a light poster.", { mask: ["window"], kw: /window|browser|หน้าต่าง/i }),
  C(27, "โมเสก / พิกเซลเบลอ", "Mosaic / pixel blur", "ส่วนที่ถูกเซนเซอร์", "The censored area", "A photo with a pixelated mosaic censor block over the face area, inside a small window.", { kw: /mosaic|pixelat|censor|โมเสก|เซนเซอร์/i }),
  C(28, "รูปเบลอใหญ่เป็นพื้นหลัง", "Big blurred photo as background", "ระดับเบลอ + เลเยอร์", "Blur amount + layer", "A poster with a large blurred enlarged photo as the background and a sharp subject on top.", { kw: /blur|เบลอ/i }),
  C(29, "ฮาล์ฟโทน / จุดพิมพ์", "Halftone / print dots", "ทั้งรูป หรือเฉพาะส่วน", "Whole photo or only a part", "A photo rendered with coarse halftone dots, pink tone, print look.", { kw: /halftone|ฮาล์ฟโทน|จุดพิมพ์/i }),
  C(30, "เกรนฟิล์ม / noise ขาวดำ", "Film grain / black-and-white noise", "ปริมาณ noise", "Amount of noise", "Black and white photo with heavy film grain and noise, cinematic frame with black bars.", { fx: ["grain"], kw: /grain|noise|เกรน|นอยส์/i }),
  C(31, "ดูโอโทน", "Duotone", "สองสีหลัก", "The two main colours", "A duotone photo using only two colors (deep blue and hot pink).", { kw: /duotone|duo.?tone|ดูโอโทน|two.?colou?r|สองสี/i }),
  C(32, "รูปซ้ำหลายขนาด / คอลลาจ", "Same photo in several sizes / collage", "ภาพเดียวกันกี่ชิ้น แต่ละชิ้นครอปต่างกัน", "How many copies and how each is cropped", "A collage with the same portrait repeated at different crop sizes in small pink-bordered frames.", { images3: true, kw: /collage|repeat|คอลลาจ|ซ้ำ/i }),
  C(33, "ฟิล์มสตริป / เฟรม", "Film strip / frames", "ช่องเฟรม + ลำดับ", "Frames + order", "A film-strip layout with several frames in a row and sprocket holes.", { kw: /film.?strip|sprocket|ฟิล์ม/i }),
  C(34, "ตัวแบบมีเงา", "Subject with a shadow", "ทิศทาง + ความนุ่มของเงา", "Shadow direction + softness", "A cut-out person with a soft natural drop shadow on a light background.", { kw: /shadow|เงา/i }),
  C(35, "กระดาษฉีก / ตัดแปะ", "Torn / cut-out paper", "ขอบฉีก", "Torn edge", "A photo with torn paper edges placed like a cut-and-paste collage.", { kw: /torn|ripped|paper edge|ฉีก|ตัดแปะ/i }),
  C(36, "สติกเกอร์ขอบขาว / polaroid", "White-edged sticker / polaroid", "ขอบ + เงา", "Edge + shadow", "A sticker-style cut-out with a thick white outline border and slight shadow.", { kw: /sticker|polaroid|white (outline|border|stroke)|สติกเกอร์|ขอบขาว/i }),
  C(37, "ภาพสะท้อน / mirror", "Reflection / mirror", "แกนสะท้อน", "Mirror axis", "A photo mirrored along a vertical axis forming a symmetrical image.", { kw: /mirror|symmetr|สะท้อน|สมมาตร/i }),
  C(38, "blend mode (multiply / screen)", "Blend mode (multiply / screen)", "ภาพโปร่งทับกัน", "See-through overlapping photos", "Two photos overlapped using a multiply blend mode, colors mixing.", { kw: /blend|multiply|screen|double exposure|ซ้อนภาพ|โปร่ง/i }),
  C(39, "glitch / RGB split", "Glitch / RGB split", "ช่องสีเหลื่อมกัน", "Shifted colour channels", "A glitch effect with RGB channel split and horizontal slice displacement on a portrait.", { kw: /glitch|rgb|chromatic|กลิตช์/i }),
  C(40, "ขอบฟุ้ง / glow รอบรูป", "Soft edge / glow around the photo", "สี + รัศมี", "Colour + radius", "A cut-out subject with a soft glowing halo around the edge.", { kw: /glow|halo|เรือง|ฟุ้ง/i }),
  C(41, "ประกาย 4 แฉก (sparkle)", "4-point sparkles", "ตำแหน่ง + ขนาด + จำนวน", "Position + size + count", "Poster decorated with white four-point sparkle stars of different sizes.", { zones: ["deco"], kw: /sparkle|ประกาย/i }),
  C(42, "จุด / วงกลมกระจาย", "Scattered dots / circles", "สี + การกระจาย", "Colour + spread", "Poster with scattered solid dots and circles in two brand colors.", { zones: ["deco"], kw: /dots?|circles?|จุด|วงกลม/i }),
  C(43, "เส้นบาง / กริด / เครื่องหมายมุมตัด", "Thin lines / grid / crop marks", "เส้นนำสายตา", "Guide lines", "Poster with thin grid lines, crosshair marks and corner crop/registration marks.", { zones: ["line"], kw: /grid|crosshair|crop mark|registration|กริด/i }),
  C(44, "ป้ายแคปซูล (pill label)", "Pill label", "กรอบ + ข้อความข้างใน", "Frame + text inside", "Small pill-shaped (capsule) outlined label with short text, on a minimal poster.", { zones: ["pill"] }),
  C(45, "บาร์โค้ด / QR", "Barcode / QR", "ชนิด (ตกแต่งหรือสแกนได้จริง)", "Type (decoration or scannable)", "A decorative barcode at the bottom of a dark poster with tiny text.", { zones: ["barcode"] }),
  C(46, "บล็อกสี่เหลี่ยมสีสะท้อนแสง", "Bright solid blocks", "สีบล็อก", "Block colour", "A neon lime-green solid square accent block on a clean light layout.", { kw: /block|square|บล็อก|สี่เหลี่ยม/i }),
  C(47, "เทปกาว / สติกเกอร์", "Tape / stickers", "มุมเอียง", "Tilt angle", "Washi tape strips and a sticker stuck at a slight angle on a photo.", { zones: ["badge", "deco"], kw: /tape|washi|เทป/i }),
  C(48, "สัญลักษณ์ ✕ ✦ ลูกศร", "✕ ✦ arrow symbols", "ชนิดไอคอน", "Icon type", "Poster decorated with small X marks, plus signs, arrows and sparkle symbols.", { zones: ["icon", "deco"], kw: /arrow|cross|plus|ลูกศร|กากบาท/i }),
  C(49, "วงกลม / วงรีบางหลังตัวแบบ", "Thin circle / oval behind the subject", "เส้นนำสายตา", "Guide shape", "Thin large circle outline and oval lines placed behind a model as a guide shape.", { zones: ["line"], kw: /oval|ring|circle outline|วงรี|วงกลม/i }),
  C(50, "แถบสีรองพื้นข้อความ", "Colour bar behind text", "กล่องข้อความ + พื้นหลัง", "Text box + background", "Text with a solid highlight bar / text box background behind a paragraph, pink on light.", { zones: ["textbar"] }),
];
export const effectCase = (n: number) => EFFECT_CASES.find((c) => c.n === n) ?? null;
export const effectPrompt = (c: EffectCase) => `${c.prompt}\n${EFFECT_PROMPT_SUFFIX}`;

/** ให้คะแนนอัตโนมัติ: ผ่าน = เจออย่างใดอย่างหนึ่งตามเกณฑ์ · คืนเหตุผล (ไว้โชว์ว่าเจออะไร) */
export function autoScore(c: EffectCase, r: RefAiResult): { pass: boolean; hits: string[] } {
  const hits: string[] = [];
  const R = c.rule;
  const fx = new Set(r.zones.flatMap((z) => z.fx ?? []));
  for (const f of R.fx ?? []) if (fx.has(f)) hits.push(`fx:${f}`);
  if (R.layer && r.zones.some((z) => z.layer === "back")) hits.push("layer:back");
  for (const m of R.mask ?? []) if (r.zones.some((z) => z.mask === m)) hits.push(`mask:${m}`);
  for (const t of R.zones ?? []) if (r.zones.some((z) => z.t === t)) hits.push(`zone:${t}`);
  if (R.spans && r.zones.some((z) => (z.spans?.length ?? 0) >= 2)) hits.push("spans");
  if (R.fonts2 && new Set([...r.fonts.map((f) => f.name), ...r.zones.map((z) => z.font).filter(Boolean)]).size >= 2) hits.push("fonts≥2");
  if (R.images3 && r.zones.filter((z) => z.t === "image" || z.t === "product").length >= 3) hits.push("images≥3");
  if (R.kw) {
    const hay = [r.notes, r.mood, ...r.zones.map((z) => z.c)].join(" \n ");
    const m = hay.match(R.kw);
    if (m) hits.push(`"${m[0].slice(0, 30)}"`);
  }
  return { pass: hits.length > 0, hits };
}

export type EffectVerdict = "pass" | "fail";
export const isVerdict = (v: unknown): v is EffectVerdict => v === "pass" || v === "fail";
/** ผลสุดท้ายของการอ่าน: คนกดแก้ชนะ · ไม่กด = คะแนนอัตโนมัติ */
export const finalPass = (r: { auto_pass: boolean; verdict: EffectVerdict | null }) => (r.verdict ? r.verdict === "pass" : r.auto_pass);

export type EffectCaseRow = { n: number; asset_id: string | null; r2_key: string | null; note: string | null; updated_at: string | null };
export type EffectRead = { id: string; n: number; asset_id: string; model: string | null; result: RefAiResult; cost_thb: number | null; auto_pass: boolean; hits: string[]; verdict: EffectVerdict | null; verdict_at: string | null; created_at: string; deleted_at: string | null };

/** ตารางคะแนนแยกรุ่น (ข้อ 3): นับเฉพาะผลอ่านล่าสุดของแต่ละข้อ ต่อรุ่น · รูปที่เปลี่ยนแล้ว (asset ไม่ตรง) ไม่นับ */
export function scoreboard(reads: EffectRead[], cases: EffectCaseRow[]): { model: string; tested: number; passed: number; byGroup: Record<EffectGroup, { tested: number; passed: number }>; avg_thb: number | null }[] {
  const cur = new Map(cases.map((c) => [c.n, c.asset_id]));
  const latest = new Map<string, EffectRead>();
  for (const r of [...reads].sort((a, b) => a.created_at.localeCompare(b.created_at))) {
    if (cur.get(r.n) !== r.asset_id) continue;
    latest.set(`${r.model ?? "—"}|${r.n}`, r);
  }
  const by = new Map<string, { tested: number; passed: number; byGroup: Record<EffectGroup, { tested: number; passed: number }>; thb: number; costed: number }>();
  for (const r of latest.values()) {
    const k = r.model ?? "—";
    const v = by.get(k) ?? { tested: 0, passed: 0, byGroup: { A: { tested: 0, passed: 0 }, B: { tested: 0, passed: 0 }, C: { tested: 0, passed: 0 } }, thb: 0, costed: 0 };
    const g = effectCase(r.n)?.g ?? "A";
    const ok = finalPass(r);
    v.tested++; v.byGroup[g].tested++; if (ok) { v.passed++; v.byGroup[g].passed++; }
    if (r.cost_thb != null) { v.thb += Number(r.cost_thb); v.costed++; }
    by.set(k, v);
  }
  return [...by.entries()].map(([model, v]) => ({ model, tested: v.tested, passed: v.passed, byGroup: v.byGroup, avg_thb: v.costed ? Math.round((v.thb / v.costed) * 100) / 100 : null }))
    .sort((a, b) => b.passed / Math.max(1, b.tested) - a.passed / Math.max(1, a.tested));
}
