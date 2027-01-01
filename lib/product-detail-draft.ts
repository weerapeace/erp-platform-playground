// ============================================================
// product-detail-draft — แกนกลาง (pure · เทสต์ได้) ของป๊อป "✨ ให้ AI ร่างรายละเอียดสินค้า" แบบ 3 ขั้น
//   (เจ้าของเลือก 2026-12-13 รอบ 6: ตั้งต้น → ข้อมูลสินค้า → AI ร่าง)
//
//   ใช้ทั้งหน้าเว็บ (components/ai-product-detail) และหลังบ้าน (app/api/ai/product-detail)
//   ① ค่าคงที่: ชื่อ ≤ 100 ตัว · Description อย่างน้อย 6 ข้อ · Intro ยาว ~2 เท่า
//   ② กติกาการเขียน (ส่งให้ AI ทุกครั้ง) + คำสั่ง "คิดใหม่เฉพาะส่วน" (ไม่ส่งรูป ~฿0.3)
//   ③ จัดรูปผลลัพธ์: บรรทัด Description · ตัดคำว่า "จุดเด่น:" นำหน้า · ผลอ่านรูป · สี SKU ไทย↔อังกฤษ
// ============================================================

/** ชื่อสินค้าไม่เกินกี่ตัวอักษร (Shopee รับ 120 · Lazada/TikTok 255 → 100 ผ่านทุกร้าน · เจ้าของขอ 2026-12-13) */
export const NAME_MAX = 100;
/** เพดานชื่อของแต่ละร้าน (โชว์ข้างตัวนับ) — ตรงกับ lib/parent-name-builder NAME_MAX (Shopee) · LAZADA_NAME_MAX · TTS_TITLE_MAX */
export const PLATFORM_NAME_LIMITS = [
  { key: "shopee", label: "Shopee", max: 120 },
  { key: "lazada", label: "Lazada", max: 255 },
  { key: "tiktok", label: "TikTok", max: 255 },
] as const;
/** Description อย่างน้อยกี่ข้อ (เจ้าของขอ 2026-12-13) — ข้อมูลไม่พอจริงให้เตือน ไม่แต่งเรื่องเติม */
export const DESC_MIN_LINES = 6;
/** Description มากสุดกี่ข้อ (กันบวม) */
export const DESC_MAX_LINES = 14;

export type DraftLine = { th: string; en: string };
/** all = เขียนใหม่ทั้งชุด (ชื่อ + Intro + Description) จากคำตอบของผู้ใช้ — ไม่ส่งรูป (2026-12-13 รอบ 2 กล่อง AI ถามกลับ) */
export type PartTarget = "name" | "intro" | "desc" | "all";
/** redo = คิดใหม่ · shorter/longer = สั้นลง/ยาวขึ้น · lines = คิดใหม่เฉพาะบรรทัดที่ระบุ · fill = เติมให้ครบ */
export type PartHow = "redo" | "shorter" | "longer" | "lines" | "fill";

const str = (v: unknown, max = 600) => String(v ?? "").replace(/\r/g, "").trim().slice(0, max);

/** ตัดคำนำหน้า "จุดเด่น:" / "ไฮไลท์:" / "Highlight:" ออก (เจ้าของสั่ง 2026-12-13: เขียนข้อความไปเลย) */
export function stripHighlightLabel(s: string): string {
  return s.replace(/^\s*(?:จุดเด่น(?:สินค้า)?|ไฮไลท์|ไฮไลต์|highlights?|key\s*features?)\s*(?:\d+\s*)?[:：\-–—]\s*/i, "").trim();
}

/** บรรทัด Description 1 ข้อ: ตัด "- " / "• " นำหน้า · ตัดป้ายจุดเด่น · บีบช่องว่าง */
export function cleanLine(s: unknown): string {
  const v = str(s, 400).replace(/\s*\n\s*/g, " ").replace(/^\s*[-–•·*]\s*/, "").replace(/[ \t]+/g, " ").trim();
  return stripHighlightLabel(v);
}

/** ข้อความ Description แบบก้อน → รายการบรรทัด (รับทั้ง "\n" และ " · - " ที่ AI ชอบต่อกันเป็นพืด) */
export function splitDescription(s: unknown): string[] {
  let v = String(s ?? "").replace(/\r/g, "");
  if (!v.trim()) return [];
  v = v.replace(/\s*·\s*[-–•]\s*/g, "\n").replace(/\s+[•–]\s+/g, "\n");
  return v.split("\n").map(cleanLine).filter(Boolean);
}

/** รายการบรรทัด → ข้อความที่ลงฟอร์ม (บรรทัดละข้อ ขึ้นต้น "- ") */
export const joinLines = (lines: string[]): string => lines.map((l) => l.trim()).filter(Boolean).map((l) => `- ${l}`).join("\n");

/**
 * จับคู่บรรทัดไทย/อังกฤษจากผล AI (desc_th / desc_en เป็นรายการ · หรือ description เป็นก้อน)
 * จำนวนไม่เท่ากัน = เติมฝั่งที่ขาดเป็นค่าว่าง (หน้าจอให้กดแปลทีละบรรทัดได้)
 */
export function pairLines(th: unknown, en: unknown): DraftLine[] {
  const a = Array.isArray(th) ? th.map(cleanLine).filter(Boolean) : splitDescription(th);
  const b = Array.isArray(en) ? en.map(cleanLine).filter(Boolean) : splitDescription(en);
  const n = Math.min(DESC_MAX_LINES, Math.max(a.length, b.length));
  const out: DraftLine[] = [];
  for (let i = 0; i < n; i++) if (a[i] || b[i]) out.push({ th: a[i] ?? "", en: b[i] ?? "" });
  return out;
}

// ── ② กติกาการเขียน ─────────────────────────────────────────
/** กติกาความยาว/รูปแบบของป๊อป 3 ขั้น (ต่อท้าย POPUP_WRITING_RULES เดิม) */
export function draftLengthRules(nameMax = NAME_MAX): string {
  return [
    "กติกาความยาวและรูปแบบ (ป๊อป 3 ขั้น · เจ้าของตั้ง 2026-12-13):",
    `- ชื่อสินค้า (name_th และ name_en) ยาวไม่เกิน ${nameMax} ตัวอักษร (นับรวมช่องว่างและรหัสสินค้า)`,
    "- Introduction ยาวประมาณ 4–6 ประโยค (ราว 120–200 คำ) เล่าให้เห็นภาพการใช้งาน ไม่ไล่คุณสมบัติเป็นข้อ ๆ",
    `- Description เขียนเป็นรายการ (desc_th / desc_en) อย่างน้อย ${DESC_MIN_LINES} ข้อ ข้อละ 1 เรื่อง เรียงจากสิ่งที่ลูกค้าสนใจก่อน`,
    `- ถ้าข้อมูลจริงไม่พอให้ครบ ${DESC_MIN_LINES} ข้อ ห้ามแต่งเรื่องเติม — เขียนเท่าที่มี แล้วบอกเหตุผลใน desc_short_reason`,
    "- ข้อที่เป็นจุดเด่น ไม่ต้องขึ้นต้นด้วยคำว่า จุดเด่น / ไฮไลท์ / Highlight — เขียนข้อความไปเลย",
    "- desc_en ต้องเป็นฉบับแปลของ desc_th จำนวนข้อเท่ากัน เรียงลำดับตรงกันทีละข้อ",
  ].join("\n");
}

/** กติกาการอ่านรูป (วัสดุ · ขนาด · น้ำหนัก · สาย · ชิ้นในชุด · ลาย) — ผลไปลงช่องให้ตรวจ ไม่ลงข้อความ */
export const PHOTO_READ_RULES = [
  "กติกาการดูรูป (ผลลัพธ์ใส่ใน photo — ผู้ใช้จะตรวจและแก้ก่อนใช้):",
  "- materials = วัสดุที่เห็นในรูป (เดาได้ แต่เลือกคำทั่วไป เช่น หนังวัว / ผ้าแคนวาส / ผ้าสักหลาด) · materials_en = ชื่ออังกฤษเรียงตรงกัน",
  "- ขนาด: ถ้ามีตัวเลขเขียนอยู่ในรูป ให้ใช้ตัวเลขนั้น (size_from = \"written\") · ถ้าไม่มี ให้ประมาณจากสัดส่วนในรูปอย่างระมัดระวัง (size_from = \"estimate\") · ดูไม่ออกเลย = null (size_from = \"none\")",
  "- หน่วย: เซนติเมตร (size_length_cm = ด้านยาว/กว้าง · size_height_cm = สูง · size_thickness_cm = หนา/ลึก) · น้ำหนักเป็นกรัม (weight_g ประมาณคร่าว ๆ ได้)",
  "- odd_size = true เมื่อรูปไม่มีตัวเลขขนาดชัดเจน และสินค้าดูเหมือนสั่งทำได้หลายขนาด หรือในรูปมีหลายขนาดปนกัน",
  "- has_strap / has_handle = เห็นสายสะพาย / หูหิ้วในรูปไหม (true/false · ดูไม่ออก = null) · ความยาวสายใส่เฉพาะตัวเลขที่เขียนในรูป",
  "- pieces = ของในชุด/จำนวนชิ้น/จำนวนช่อง ที่เห็นในรูป (ข้อความสั้น) · pattern = ลาย/สีหลักที่เห็น (ข้อความสั้น)",
  "- ⚠️ ตัวเลขที่ประมาณเอง (size_from = estimate) ห้ามเขียนลงในข้อความ Introduction / Description เด็ดขาด",
].join("\n");

/** คำสั่ง "คิดใหม่เฉพาะส่วน" (ไม่ส่งรูป) */
export function partInstruction(target: PartTarget, how: PartHow, opts: { count?: number; nameMax?: number; fields?: string[] } = {}): string {
  const nameMax = opts.nameMax ?? NAME_MAX;
  if (target === "all") {
    // เขียนใหม่จากคำตอบ — เฉพาะช่องที่ผู้ใช้สั่ง (fields ว่าง = ทุกช่อง)
    const f = opts.fields?.length ? opts.fields : ["name", "intro", "desc"];
    const n = Math.max(0, Math.min(DESC_MAX_LINES, opts.count ?? 0));
    const want: string[] = [], keys: string[] = [];
    if (f.includes("name")) { want.push(`ชื่อสินค้า (ไม่เกิน ${nameMax} ตัวอักษร)`); keys.push('"name_th":"…","name_en":"…"'); }
    if (f.includes("intro")) { want.push("Introduction 4–6 ประโยค"); keys.push('"introduction":"…","introduction_en":"…"'); }
    if (f.includes("desc") && n > 0) { want.push(`บรรทัด Description ใหม่ ${n} ข้อ แทนบรรทัดที่ไม่ได้เก็บไว้ (ไม่ซ้ำกับบรรทัดที่เก็บไว้ · ข้อมูลไม่พอ = เขียนน้อยกว่าที่ขอได้ และบอกเหตุผลใน desc_short_reason)`); keys.push('"lines":[{"th":"…","en":"…"}],"desc_short_reason":""'); }
    return `เขียนใหม่โดยใช้คำตอบของผู้ใช้เป็นข้อมูลหลัก (คำตอบสำคัญกว่าข้อความเดิม · ข้อที่ผู้ใช้ตอบว่าไม่แน่ใจ ห้ามเขียนแบบฟันธง · คำตอบปฏิเสธ = ห้ามเขียนว่ามี): ${want.join(" · ")} · ตอบ JSON: {${keys.join(",")}}`;
  }
  if (target === "name") {
    if (how === "longer") return `เขียนชื่อสินค้าใหม่ให้ยาวขึ้น เพิ่มคำที่ลูกค้าใช้ค้นหาจากข้อมูลจริงเท่านั้น (ไม่เกิน ${nameMax} ตัวอักษร) คงแบรนด์ ประเภทสินค้า และรหัสสินค้าไว้ · ตอบ JSON: {"name_th":"…","name_en":"…"}`;
    if (how === "shorter") return `เขียนชื่อสินค้าใหม่ให้สั้นลงชัดเจน (ไม่เกิน ${Math.min(nameMax, 70)} ตัวอักษร) คงแบรนด์ ประเภทสินค้า และรหัสสินค้าไว้ · ตอบ JSON: {"name_th":"…","name_en":"…"}`;
    return `คิดชื่อสินค้าใหม่ที่ต่างจากชื่อเดิม (ไม่เกิน ${nameMax} ตัวอักษร) · ตอบ JSON: {"name_th":"…","name_en":"…"}`;
  }
  if (target === "intro") {
    if (how === "shorter") return 'เขียน Introduction ใหม่ให้สั้นลงประมาณครึ่งหนึ่งของเดิม (2–3 ประโยค) คงใจความหลัก · ตอบ JSON: {"introduction":"…","introduction_en":"…"}';
    if (how === "longer") return 'เขียน Introduction ใหม่ให้ยาวขึ้นประมาณ 1.5 เท่าของเดิม (6–8 ประโยค) เพิ่มภาพการใช้งานจากข้อมูลจริงเท่านั้น ห้ามแต่งคุณสมบัติใหม่ · ตอบ JSON: {"introduction":"…","introduction_en":"…"}';
    return 'คิด Introduction ใหม่ที่ต่างจากเดิม (4–6 ประโยค) · ตอบ JSON: {"introduction":"…","introduction_en":"…"}';
  }
  const n = Math.max(1, Math.min(DESC_MAX_LINES, opts.count ?? 1));
  if (how === "shorter") return 'เขียน Description ใหม่ทั้งชุดให้สั้นลงประมาณครึ่งหนึ่งของเดิม รวมข้อที่ใกล้กัน เก็บเฉพาะเรื่องที่ลูกค้าต้องรู้ (รอบนี้ไม่ต้องครบจำนวนข้อขั้นต่ำ) · ตอบ JSON: {"lines":[{"th":"…","en":"…"}],"desc_short_reason":""}';
  if (how === "longer") return `เขียน Description ใหม่ทั้งชุดให้ละเอียดขึ้น ไม่เกิน ${n} ข้อ คงเรื่องเดิมไว้ แล้วขยายความหรือเพิ่มข้อจากข้อมูลจริงเท่านั้น ห้ามแต่งคุณสมบัติใหม่ · ตอบ JSON: {"lines":[{"th":"…","en":"…"}],"desc_short_reason":""}`;
  if (how === "fill") return `เขียนบรรทัด Description เพิ่มอีก ${n} ข้อ ที่ไม่ซ้ำกับบรรทัดที่มีอยู่ ใช้ข้อมูลจริงเท่านั้น (ข้อมูลไม่พอ = เขียนน้อยกว่าที่ขอได้ และบอกเหตุผลใน desc_short_reason) · ตอบ JSON: {"lines":[{"th":"…","en":"…"}],"desc_short_reason":""}`;
  return `เขียนบรรทัด Description ใหม่ ${n} ข้อ แทนบรรทัดที่ผู้ใช้ไม่ได้ติ๊กเก็บไว้ (ต้องต่างจากบรรทัดเดิมและไม่ซ้ำกับบรรทัดที่เก็บไว้) · ตอบ JSON: {"lines":[{"th":"…","en":"…"}],"desc_short_reason":""}`;
}

// ── ③ จัดรูปผล "AI ดูจากรูป" ─────────────────────────────────
export type PhotoRead = {
  materials: string[]; materials_en: string[];
  size_length_cm: number | null; size_height_cm: number | null; size_thickness_cm: number | null; weight_g: number | null;
  size_from: "written" | "estimate" | "none";
  odd_size: boolean;
  has_strap: boolean | null; has_handle: boolean | null;
  strap_drop_cm: number | null; strap_drop_max_cm: number | null; handle_drop_cm: number | null;
  pieces: string; pattern: string; source: string;
};

const numIn = (v: unknown, max: number): number | null => {
  const n = Number(String(v ?? "").replace(/[^\d.]/g, ""));
  return Number.isFinite(n) && n > 0 && n <= max ? Math.round(n * 10) / 10 : null;
};
const yn = (v: unknown): boolean | null => (v === true || v === "true" ? true : v === false || v === "false" ? false : null);
const list = (v: unknown, n = 8, max = 60) => (Array.isArray(v) ? v : []).map((x) => str(x, max)).filter(Boolean).slice(0, n);

/** ผลอ่านรูปจาก AI → ค่าที่ใช้ได้ (ตัดค่าเพี้ยน · ขนาดเกิน 5 เมตร/น้ำหนักเกิน 200 กก. = อ่านผิด) · ไม่มีอะไรเลย = null */
export function normalizePhotoRead(raw: unknown): PhotoRead | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const out: PhotoRead = {
    materials: list(r.materials), materials_en: list(r.materials_en),
    size_length_cm: numIn(r.size_length_cm, 500), size_height_cm: numIn(r.size_height_cm, 500), size_thickness_cm: numIn(r.size_thickness_cm, 500),
    weight_g: numIn(r.weight_g, 200000),
    size_from: r.size_from === "written" ? "written" : r.size_from === "estimate" ? "estimate" : "none",
    odd_size: r.odd_size === true || r.odd_size === "true",
    has_strap: yn(r.has_strap), has_handle: yn(r.has_handle),
    strap_drop_cm: numIn(r.strap_drop_cm, 300), strap_drop_max_cm: numIn(r.strap_drop_max_cm, 300), handle_drop_cm: numIn(r.handle_drop_cm, 100),
    pieces: str(r.pieces, 160), pattern: str(r.pattern, 120), source: str(r.source, 200),
  };
  const anySize = [out.size_length_cm, out.size_height_cm, out.size_thickness_cm, out.weight_g].some((x) => x !== null);
  if (!anySize) out.size_from = "none";
  const any = anySize || out.materials.length > 0 || out.has_strap !== null || out.has_handle !== null || !!out.pieces || !!out.pattern || out.odd_size;
  return any ? out : null;
}

/**
 * ช่องที่จะเติมจากผลอ่านรูป — "เติมเฉพาะช่องว่าง" (เจ้าของเลือก 2026-12-13 รอบ 6)
 * ช่องที่มีค่าอยู่แล้วไม่ทับ แต่ถ้า AI เห็นต่าง คืนไว้ใน differs ให้หน้าจอขึ้นเตือนเหลือง
 */
export function fillFromPhoto(cur: Record<string, string>, read: PhotoRead | null, keys: string[]): { next: Record<string, string>; filled: string[]; differs: Record<string, number> } {
  const next = { ...cur }; const filled: string[] = []; const differs: Record<string, number> = {};
  if (!read) return { next, filled, differs };
  for (const k of keys) {
    const v = (read as unknown as Record<string, unknown>)[k];
    if (typeof v !== "number") continue;
    const c = String(cur[k] ?? "").trim();
    if (!c) { next[k] = String(v); filled.push(k); }
    else if (Math.abs(Number(c) - v) > Math.max(1, v * 0.15)) differs[k] = v;
  }
  return { next, filled, differs };
}

// ── สี SKU ไทย ↔ อังกฤษ ─────────────────────────────────────
/** SKU ที่ช่องสีขาดไปฝั่งหนึ่ง (มีไทยไม่มีอังกฤษ หรือกลับกัน) — SKU ที่ครบแล้วไม่แตะ */
export type SkuColorRow = { id: string; code: string; color_th: string | null; color: string | null };
export type SkuColorFix = { id: string; code: string; th: string; en: string; filled: "th" | "en" };

export function skuColorsToTranslate(rows: SkuColorRow[]): SkuColorRow[] {
  return rows.filter((r) => {
    const th = str(r.color_th, 80), en = str(r.color, 80);
    return (!!th) !== (!!en);
  });
}

/** ผลแปลสีจาก AI ([{code, th, en}]) → เติมเฉพาะฝั่งที่ขาด (ฝั่งที่มีอยู่แล้วคงเดิมเสมอ) */
export function applySkuColorTranslations(rows: SkuColorRow[], raw: unknown): SkuColorFix[] {
  const got = new Map<string, { th: string; en: string }>();
  for (const x of Array.isArray(raw) ? raw : []) {
    if (!x || typeof x !== "object") continue;
    const o = x as Record<string, unknown>;
    const code = str(o.code, 60).toLowerCase();
    if (code) got.set(code, { th: str(o.th, 80), en: str(o.en, 80) });
  }
  const out: SkuColorFix[] = [];
  for (const r of skuColorsToTranslate(rows)) {
    const g = got.get(r.code.toLowerCase());
    const th = str(r.color_th, 80), en = str(r.color, 80);
    if (!g) continue;
    if (th && !en && g.en) out.push({ id: r.id, code: r.code, th, en: g.en, filled: "en" });
    else if (en && !th && g.th) out.push({ id: r.id, code: r.code, th: g.th, en, filled: "th" });
  }
  return out;
}

// ── รุ่นก่อนหน้า (ตัวอย่างการเขียน) ─────────────────────────
/** รหัสรุ่น → prefix + เลข (LJER01 → LJER, 1) · ไม่ตรงรูปแบบ = null */
export function codeParts(code: string | null | undefined): { prefix: string; n: number } | null {
  const m = /^([A-Za-z]+)[-_]?0*(\d+)/.exec(String(code ?? "").trim());
  return m ? { prefix: m[1].toUpperCase(), n: Number(m[2]) } : null;
}

/** เลือก 10 รุ่นก่อนหน้า (prefix เดียวกัน เลขน้อยกว่า ใกล้สุดก่อน · ข้ามที่ไม่มี Description) */
export function previousModels<T extends { code: string | null; description?: string | null }>(code: string | null | undefined, rows: T[], limit = 10): T[] {
  const me = codeParts(code);
  if (!me) return [];
  return rows
    .map((r) => ({ r, p: codeParts(r.code) }))
    .filter((x) => x.p && x.p.prefix === me.prefix && x.p.n < me.n && String(x.r.description ?? "").trim())
    .sort((a, b) => (b.p?.n ?? 0) - (a.p?.n ?? 0))
    .slice(0, limit)
    .map((x) => x.r);
}

// ── สไตล์การเขียน + ค่าเริ่มของป๊อป (ตั้งเป็นของฉัน / ของทุกคน) ──
export type WriteStyle = "standard" | "short" | "story";
export const WRITE_STYLES: { id: WriteStyle; th: string; en: string }[] = [
  { id: "standard", th: "มาตรฐาน", en: "Standard" },
  { id: "short", th: "สั้น ขายไว", en: "Short & punchy" },
  { id: "story", th: "เล่าเรื่อง", en: "Storytelling" },
];
export const cleanStyle = (v: unknown): WriteStyle => (v === "short" || v === "story" ? v : "standard");
/** คำสั่งสไตล์ที่ส่งให้ AI (มาตรฐาน = ไม่เพิ่มอะไร) */
export function styleInstruction(style: WriteStyle): string {
  if (style === "short") return "สไตล์การเขียน: สั้น กระชับ ขายไว — ประโยคสั้น เน้นประโยชน์ที่ลูกค้าได้ทันที ไม่เกริ่นยาว (Introduction ยังคง 4–6 ประโยคแต่ประโยคสั้น)";
  if (style === "story") return "สไตล์การเขียน: เล่าเรื่อง — เปิดด้วยสถานการณ์การใช้งานจริง ให้ผู้อ่านเห็นภาพตัวเองใช้สินค้า แล้วค่อยพาไปจุดเด่น (Description ยังเป็นรายการข้อ)";
  return "";
}

/** ช่องที่ให้ AI เขียน — name / intro / desc / colors (สี SKU ไทย↔อังกฤษ) */
export const DRAFT_FIELD_KEYS = ["name", "intro", "desc", "colors"] as const;
export type DraftFieldKey = (typeof DRAFT_FIELD_KEYS)[number];
export type PopupDefaults = { fields: DraftFieldKey[]; style: WriteStyle; examples: boolean };
export const FALLBACK_POPUP_DEFAULTS: PopupDefaults = { fields: ["name", "intro", "desc", "colors"], style: "standard", examples: true };
export const MY_DEFAULTS_KEY = "ai-draft-defaults:v1";
/** ค่าเริ่มของป๊อป "ของฉัน" (เก็บในเครื่องนี้) — ป๊อปคิดรวม + ปุ่ม AI รายช่องใช้ตัวเดียวกัน */
export function readMyPopupDefaults(): PopupDefaults | null {
  try { return cleanPopupDefaults(JSON.parse(localStorage.getItem(MY_DEFAULTS_KEY) ?? "null")); } catch { return null; }
}
/** ค่าเริ่มที่เก็บไว้ (ui_config ของทุกคน / เครื่องนี้ของฉัน) → ค่าที่ใช้ได้ · พังหรือไม่มี = null */
export function cleanPopupDefaults(raw: unknown): PopupDefaults | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const fields = (Array.isArray(r.fields) ? r.fields : []).filter((f): f is DraftFieldKey => (DRAFT_FIELD_KEYS as readonly string[]).includes(String(f)));
  const textFields = fields.filter((f) => f !== "colors");
  return { fields: textFields.length ? [...new Set(fields)] : FALLBACK_POPUP_DEFAULTS.fields, style: cleanStyle(r.style), examples: r.examples !== false };
}

/** เตือนก่อนใส่ลงฟอร์ม (พรีวิว) */
export function draftWarnings(d: { name_th: string; lines: { th: string; disliked?: boolean }[]; warranty: string }, tr: (th: string, en: string) => string): string[] {
  const out: string[] = [];
  if (!d.warranty.trim()) out.push(tr("ยังไม่ได้เลือกประกัน", "No warranty chosen"));
  if (d.name_th.length > NAME_MAX) out.push(tr(`ชื่อยาว ${d.name_th.length} ตัว (เกิน ${NAME_MAX})`, `Name is ${d.name_th.length} chars (over ${NAME_MAX})`));
  const n = d.lines.filter((l) => l.th.trim() && !l.disliked).length;
  if (n < DESC_MIN_LINES) out.push(tr(`Description มี ${n} ข้อ (ควรอย่างน้อย ${DESC_MIN_LINES})`, `Description has ${n} lines (aim for ${DESC_MIN_LINES}+)`));
  return out;
}

// ── ❓ คำถามที่ AI ถามกลับ: ชนิดคำตอบ (เจ้าของเลือก 2026-12-13 รอบ 2) ─────────
//   ใช่/ไม่ใช่ = ปุ่ม (มี "ไม่แน่ใจ") · ตัวเลข = ช่องตัวเลข + หน่วย · อื่น ๆ = ช่องพิมพ์
export type QuestionKind = "yesno" | "number" | "text";
export type QuestionType = { kind: QuestionKind; unit: string; unit_en: string };
export const ANSWER_YES = "ใช่";
export const ANSWER_NO = "ไม่ใช่";
export const ANSWER_UNSURE = "ไม่แน่ใจ";

/** เดาชนิดคำตอบจากถ้อยคำ (ใช้เมื่อ AI ไม่ได้บอกชนิดมา / ร่างเก่า) */
export function guessQuestionKind(q: string): QuestionKind {
  const s = String(q ?? "").trim();
  // (?<!เ) = ไม่นับ "เกี่ยว" (หูเกี่ยว / ตะขอเกี่ยว)
  if (/((?<!เ)กี่|เท่าไร|เท่าไหร่|how\s+(many|much|long|wide|tall|big|heavy))/i.test(s)) return "number";
  if (/(ใช่ไหม|ใช่หรือไม่|ใช่มั้ย|หรือเปล่า|หรือไม่|(ไหม|มั้ย)\s*(คะ|ครับ|ค่ะ|คับ)?\s*[?？]?$|^(is|are|does|do|can|will|should|has|have)\b)/i.test(s)) return "yesno";
  return "text";
}

const UNIT_GUESS: [RegExp, string, string][] = [
  [/(ซม|เซน|\bcm\b|centimet)/i, "ซม.", "cm"], [/(มม|มิลลิเมตร|\bmm\b|millimet)/i, "มม.", "mm"], [/(นิ้ว|\binch)/i, "นิ้ว", "in"],
  [/(กิโล|กก\.|\bkg\b)/i, "กก.", "kg"], [/(กรัม|\bgrams?\b|\bg\b)/i, "กรัม", "g"], [/(ลิตร|\blit(re|er)s?\b)/i, "ลิตร", "L"], [/(ชิ้น|\bpieces?\b|\bpcs\b)/i, "ชิ้น", "pcs"],
];
/** เดาหน่วยของคำถามตัวเลข (เช่น "กี่ซม." → ซม. / cm) */
export function guessUnit(q: string): { unit: string; unit_en: string } {
  for (const [re, th, en] of UNIT_GUESS) if (re.test(String(q ?? ""))) return { unit: th, unit_en: en };
  return { unit: "", unit_en: "" };
}

/** ชนิดคำตอบของคำถามข้อ i — ใช้ที่ AI บอกมา (question_types) ถ้าถูกรูปแบบ ไม่งั้นเดาจากถ้อยคำ */
export function normalizeQuestionTypes(raw: unknown, questions: string[]): QuestionType[] {
  const list = Array.isArray(raw) ? raw : [];
  return questions.map((q, i) => {
    const r = list[i] && typeof list[i] === "object" ? (list[i] as Record<string, unknown>) : {};
    const k = String(r.type ?? r.kind ?? "").trim().toLowerCase();
    const kind: QuestionKind = k === "yesno" || k === "yes_no" || k === "boolean" ? "yesno" : k === "number" || k === "numeric" ? "number" : k === "text" ? "text" : guessQuestionKind(q);
    if (kind !== "number") return { kind, unit: "", unit_en: "" };
    const unit = str(r.unit, 12), unitEn = str(r.unit_en, 12);
    return unit || unitEn ? { kind, unit: unit || unitEn, unit_en: unitEn || unit } : { kind, ...guessUnit(q) };
  });
}

/** คำตอบที่ส่งให้ AI — ไม่แน่ใจ = บอกห้ามฟันธง · ตัวเลข = ต่อหน่วยให้ */
export function answerForAi(a: string, type?: QuestionType | null): string {
  const v = String(a ?? "").trim();
  if (!v) return "";
  if (v === ANSWER_UNSURE) return "ไม่แน่ใจ (ห้ามเขียนเรื่องนี้แบบฟันธง)";
  if (type?.kind === "number" && type.unit && !v.includes(type.unit)) return `${v} ${type.unit}`;
  return v;
}
