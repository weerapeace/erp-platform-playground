/**
 * ร่างสูตร (BOM) ด้วย AI — ส่วนที่ไม่แตะฐานข้อมูล (คำสั่ง AI · ตัวตรวจคำตอบ · กติกายืนยัน · ชื่อคำเรียกช่าง)
 *   ใช้ร่วมกันโดย: /api/bom/ai-draft (พิมพ์สั่ง + อ่านรูปโน้ต) · /api/bom/aliases · ป๊อป components/bom-ai-draft · เครื่องมือ MCP bom_draft
 *   หลักการ (สเปก BOM §3/§4 · เจ้าของเลือก 2026-12-07):
 *     - AI แค่ "เข้าใจคำสั่ง/อ่านลายมือ" → ระบบไปค้นวัตถุดิบในคลังเอง · ห้ามเดารหัส ห้ามสร้างวัตถุดิบใหม่
 *     - ผลเป็น "ร่าง" เสมอ → เข้าคิวขอแก้สูตร (bom_change_requests) ไม่เขียน bom_lines ตรง
 *     - ข้อมูลที่ไม่ชัด (ความมั่นใจต่ำ / หน่วยอ่านไม่ออก / วัตถุดิบไม่มีรูป) ต้องให้คนติ๊กยืนยันก่อนส่ง
 */

/** ผลข้อเดียวที่ AI เข้าใจ (หนึ่งบรรทัดในสูตร) */
export type DraftOp = {
  action: "add" | "change" | "remove";
  /** บรรทัดเดิมที่จะแก้/ลบ — เป็น "ลำดับ" ในรายการสูตรปัจจุบันที่เราส่งให้ AI (ไม่ใช่รหัสที่ AI คิดเอง) */
  target_index: number | null;
  /** ข้อความดิบ (ที่ผู้ใช้พิมพ์ / ที่อ่านได้จากโน้ต) — เก็บเป็นหลักฐาน */
  raw: string;
  /** ชื่อวัตถุดิบตามที่ช่างเรียก (ใช้ค้นในคลัง + จำเป็นคำเรียก) */
  name: string;
  /** คำค้นสั้น ๆ (ทุกคำต้องอยู่ในรหัสหรือชื่อ) */
  keywords: string[];
  qty: number | null;
  uom: string | null;
  /** 0–1 · พิมพ์สั่ง = 1 เสมอ (ผู้ใช้พิมพ์เอง) · รูปโน้ต = AI ประเมิน */
  confidence: number;
  /** ส่วนที่อ่านไม่ชัด เช่น ["qty","uom","name"] */
  unclear: string[];
};

export type DraftParse = {
  ops: DraftOp[];
  /** "เอาสูตรของ X มาเป็นฐาน" → รหัสสินค้า X ตามที่ผู้ใช้พิมพ์ (ระบบไปค้นสูตรจริงเอง) */
  base_sku: string | null;
  /** ข้อความที่ AI สรุปว่าเข้าใจว่าอะไร (โชว์ให้ผู้ใช้ตรวจ) */
  summary: string;
  /** ส่วนที่ AI ไม่เข้าใจ / ไม่ได้ทำ */
  notes: string[];
};

/** ความมั่นใจต่ำกว่านี้ = ต้องติ๊กยืนยันเอง (เจ้าของเลือกข้อ 4 · 2026-12-07) */
export const CONFIRM_BELOW = 0.7;
/** ชนิดใน free_text_names ที่ใช้เก็บคำเรียกช่าง (ใช้ตารางเดิม ไม่สร้างตารางใหม่) */
export const BOM_ALIAS_KIND = "bom_alias";
/** ชนิดที่จองไว้ — แก้ผ่าน /api/bom/aliases เท่านั้น (กันพนักงานยิง /api/free-text-names ตั้งคำเรียกเป็น "อนุมัติแล้ว" เอง) */
export const isReservedFreeTextKind = (kind: string) => kind.trim().toLowerCase().startsWith(BOM_ALIAS_KIND);

/* ─────────── คำสั่ง AI ─────────── */
const OUT_SHAPE = `ตอบเป็น JSON เท่านั้น รูปแบบ:
{"summary":"สรุปสั้น ๆ ว่าเข้าใจว่าให้ทำอะไร","base_sku":null,"ops":[{"action":"add|change|remove","target_index":null,"raw":"ข้อความต้นฉบับของข้อนี้","name":"ชื่อวัตถุดิบตามที่เรียก","keywords":["คำค้น","สั้น"],"qty":1,"uom":"หน่วย","confidence":0.9,"unclear":[]}],"notes":[]}`;

export const BOM_CHAT_SYSTEM = `คุณช่วยช่างโรงงานกระเป๋าแก้ "สูตรการผลิต (BOM)" จากคำสั่งภาษาธรรมชาติ
กติกาเหล็ก:
- ห้ามคิดรหัสวัตถุดิบเอง ห้ามสร้างวัตถุดิบใหม่ — ให้บอกแค่ชื่อ + คำค้น ระบบจะไปค้นในคลังเอง
- ถ้าจะแก้/ลบบรรทัดที่มีอยู่ ให้ใส่ target_index = เลขลำดับจาก "สูตรปัจจุบัน" ที่ให้ไว้เท่านั้น ถ้าไม่แน่ใจว่าบรรทัดไหน ให้ใส่ null และเขียนใน notes
- "เปลี่ยน A เป็น B" = action "change" ที่ target_index ของ A และ name/keywords ของ B (ถ้าแค่เปลี่ยนจำนวน ให้ name ว่างได้)
- "เอาสูตร X มาเป็นฐาน/ก๊อปสูตร X" → base_sku = "X" ตามที่พิมพ์ (ข้อที่เหลือจะแก้ต่อจากสูตร X)
- keywords: คำสั้น 1–3 คำที่น่าจะอยู่ในชื่อหรือรหัสวัตถุดิบ เช่น ["ซิป","30"] · ภาษาไทยไม่ต้องเว้นวรรคในคำ
- จำนวน/หน่วยที่ผู้ใช้ไม่ได้บอก ให้เป็น null (ห้ามเดา)
- confidence = 1 สำหรับข้อที่ผู้ใช้พิมพ์ชัด · ข้อที่ตีความเอาเอง ให้ต่ำกว่า 0.7 และใส่ unclear
${OUT_SHAPE}`;

export const BOM_NOTE_SYSTEM = `คุณอ่าน "กระดาษจดรายการวัสดุ" ลายมือช่างโรงงานกระเป๋า แล้วแปลงเป็นรายการ
กติกาเหล็ก:
- อ่านเฉพาะสิ่งที่เห็นในรูป ห้ามเติมวัสดุที่ไม่มีในรูป ห้ามคิดรหัสวัตถุดิบเอง
- ทุกบรรทัดเป็น action "add" และ target_index = null
- raw = ข้อความทั้งบรรทัดตามที่เห็น (ลอกตามจริง แม้สะกดผิด)
- qty เป็นตัวเลข (".12" = 0.12) · uom ตามที่เขียน เช่น หลา เมตร ซม. ตร.ม. เส้น ชิ้น ตัว ม้วน
- confidence 0–1 = มั่นใจแค่ไหนว่าอ่านถูกทั้งบรรทัด · ส่วนที่อ่านไม่ออก/ต้องเดา ให้ใส่ใน unclear ("name","qty","uom") และตั้งค่านั้นเป็น null ถ้าอ่านไม่ออกจริง
- keywords: คำสั้น 1–3 คำไว้ค้นในคลัง
${OUT_SHAPE}`;

/** สูตรปัจจุบัน → ข้อความให้ AI อ้างลำดับได้ (ให้แค่ลำดับ/รหัส/ชื่อ/จำนวน — ไม่ส่งราคา) */
export function currentLinesForPrompt(lines: { component_sku?: string | null; component_name?: string | null; qty?: number | null; uom?: string | null }[]): string {
  if (!lines.length) return "สูตรปัจจุบัน: (ยังไม่มีรายการ)";
  return "สูตรปัจจุบัน (index: รหัส · ชื่อ · จำนวน หน่วย):\n" + lines.slice(0, 120).map((l, i) =>
    `${i}: ${l.component_sku || "-"} · ${l.component_name || "-"} · ${l.qty ?? "-"} ${l.uom ?? ""}`).join("\n");
}

/* ─────────── ตัวตรวจคำตอบ AI ─────────── */
const str = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : typeof v === "number" ? String(v) : "");
const num = (v: unknown): number | null => {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") { const n = Number(v.replace(/,/g, "").trim()); return v.trim() && Number.isFinite(n) ? n : null; }
  return null;
};
const UNCLEAR = new Set(["name", "qty", "uom"]);

/**
 * คำตอบ AI → DraftParse ที่ปลอดภัย
 * @param lineCount จำนวนบรรทัดในสูตรปัจจุบัน — target_index นอกช่วง = ทิ้ง (กัน AI ชี้บรรทัดที่ไม่มีจริง)
 * @param mode chat = ผู้ใช้พิมพ์ (ข้อที่ไม่มี unclear = มั่นใจเต็ม) · note = อ่านรูป (ใช้ค่าที่ AI ประเมิน · add เท่านั้น)
 */
export function parseDraft(raw: unknown, lineCount: number, mode: "chat" | "note"): DraftParse {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const ops: DraftOp[] = [];
  for (const x of Array.isArray(o.ops) ? o.ops.slice(0, 60) : []) {
    if (!x || typeof x !== "object") continue;
    const r = x as Record<string, unknown>;
    let action = (["add", "change", "remove"].includes(String(r.action)) ? r.action : "add") as DraftOp["action"];
    let target = num(r.target_index);
    target = target != null && Number.isInteger(target) && target >= 0 && target < lineCount ? target : null;
    if (mode === "note") { action = "add"; target = null; }
    const unclear = (Array.isArray(r.unclear) ? r.unclear : []).map((u) => str(u, 10).toLowerCase()).filter((u) => UNCLEAR.has(u));
    let qty = num(r.qty);
    if (qty != null && (qty < 0 || qty > 1_000_000)) { qty = null; if (!unclear.includes("qty")) unclear.push("qty"); }
    const name = str(r.name, 120);
    const keywords = (Array.isArray(r.keywords) ? r.keywords : []).map((k) => str(k, 40).replace(/[%_()*,]/g, "")).filter(Boolean).slice(0, 4);
    const rawText = str(r.raw, 200) || name;
    // แก้/ลบ ที่ไม่รู้ว่าบรรทัดไหน = ทำไม่ได้ → ให้คนเลือกเอง (เก็บไว้ แต่ติดธง)
    if ((action === "change" || action === "remove") && target == null && !unclear.includes("name")) unclear.push("name");
    if (action !== "remove" && !name && !keywords.length && target == null) continue;   // ข้อว่าง
    let conf = num(r.confidence);
    conf = conf == null ? (mode === "chat" ? 1 : 0.5) : Math.max(0, Math.min(1, conf > 1 ? conf / 100 : conf));
    if (mode === "chat" && !unclear.length && conf < CONFIRM_BELOW) conf = 1;
    if (unclear.length) conf = Math.min(conf, CONFIRM_BELOW - 0.01);
    ops.push({ action, target_index: target, raw: rawText, name, keywords: keywords.length ? keywords : name ? [name] : [], qty, uom: str(r.uom, 20) || null, confidence: Math.round(conf * 100) / 100, unclear });
  }
  return {
    ops,
    base_sku: mode === "chat" ? (str(o.base_sku, 40).replace(/[^A-Za-z0-9._\-/]/g, "") || null) : null,
    summary: str(o.summary, 300),
    notes: (Array.isArray(o.notes) ? o.notes : []).map((n) => str(n, 200)).filter(Boolean).slice(0, 10),
  };
}

/* ─────────── กติกายืนยัน ─────────── */
/** ข้อนี้ต้องให้คนติ๊กยืนยันก่อนส่งไหม (ความมั่นใจต่ำ / อ่านไม่ชัด / วัตถุดิบที่เลือกไม่มีรูป) */
export function needsConfirm(op: Pick<DraftOp, "confidence" | "unclear">, picked?: { image_key?: string | null } | null): boolean {
  if (op.confidence < CONFIRM_BELOW || op.unclear.length > 0) return true;
  return !!picked && !picked.image_key;
}

/** เหตุผลที่ต้องยืนยัน (ภาษาคน) */
export function confirmReasons(op: Pick<DraftOp, "confidence" | "unclear">, picked?: { image_key?: string | null } | null): string[] {
  const out: string[] = [];
  if (op.unclear.includes("name")) out.push("ชื่ออ่าน/เข้าใจไม่ชัด");
  if (op.unclear.includes("qty")) out.push("จำนวนอ่านไม่ชัด");
  if (op.unclear.includes("uom")) out.push("หน่วยอ่านไม่ชัด");
  if (op.confidence < CONFIRM_BELOW && !op.unclear.length) out.push(`ความมั่นใจ ${Math.round(op.confidence * 100)}%`);
  if (picked && !picked.image_key) out.push("วัตถุดิบนี้ไม่มีรูปให้เทียบ");
  return out;
}

/* ─────────── คำเรียกช่าง (alias) ─────────── */
export type BomAliasNote = { sku_id: string; sku: string; sku_name: string; status: "pending" | "approved" };
export const normAlias = (s: string) => s.toLowerCase().replace(/\s+/g, "").replace(/[.,#()"'“”]/g, "");

export function parseAliasNote(note: unknown): BomAliasNote | null {
  if (typeof note !== "string" || !note.trim().startsWith("{")) return null;
  try {
    const o = JSON.parse(note) as Record<string, unknown>;
    if (typeof o.sku_id !== "string" || typeof o.sku !== "string") return null;
    return { sku_id: o.sku_id, sku: o.sku, sku_name: typeof o.sku_name === "string" ? o.sku_name : "", status: o.status === "approved" ? "approved" : "pending" };
  } catch { return null; }
}

/**
 * หาคำเรียกที่ตรงกับข้อความ — ตรงทั้งคำก่อน แล้วค่อยคำที่อยู่ในข้อความ (ยาวสุดก่อน กัน "ซิป" ชนะ "ซิป 30")
 * ใช้เฉพาะคำเรียกที่อนุมัติแล้ว
 */
export function matchAlias<T extends { name: string; note: BomAliasNote }>(text: string, aliases: T[]): T | null {
  const t = normAlias(text);
  if (!t) return null;
  const ok = aliases.filter((a) => a.note.status === "approved" && normAlias(a.name));
  const exact = ok.find((a) => normAlias(a.name) === t);
  if (exact) return exact;
  return ok.filter((a) => normAlias(a.name).length >= 2 && t.includes(normAlias(a.name)))
    .sort((a, b) => normAlias(b.name).length - normAlias(a.name).length)[0] ?? null;
}
