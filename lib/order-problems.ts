/**
 * ⚠️ เรื่องปัญหา (ออเดอร์ส่งผิด / สินค้ามีปัญหา) — กติกากลาง (ไม่แตะฐานข้อมูล ใช้ได้ทั้งหน้าเว็บและ API)
 * หน้า: /order-ops/returns?tab=problems · API /api/order-ops/problems · ข้อมูล after_sales_cases kind "problem"
 * เจ้าของเลือก 2026-11-30: แบบในตัวอย่าง + ข้อเสนอ 1 (วางจาก LINE แยกเลขให้) · 2 (ปุ่มในหน้าแชท) · 3 (ข้อความแจ้งลูกค้า)
 *   · 4 (ยิงกล่องที่ลูกค้าส่งกลับที่สถานีรับคืน → ได้ของกลับ) · 7 (รายงานส่งผิดบ่อย + ใครแพ็ก)
 * ⚠️ ไม่แตะสต็อก ไม่สร้างออเดอร์ใหม่ ไม่ส่งอะไรขึ้นร้าน — จดเรื่อง + ติดตามเลขพัสดุ 2 ทางเท่านั้น
 */

/* ───────────── ประเภทปัญหา ───────────── */

export type ProblemType = "wrong_item" | "missing" | "extra" | "defect" | "other";

export const PROBLEM_TYPES: { key: ProblemType; label: string; packing: boolean; hint: string }[] = [
  { key: "wrong_item", label: "ส่งผิดสี/รุ่น/ไซส์", packing: true, hint: "เลือกชิ้นที่ส่งไป แล้วเลือกว่าควรเป็นรหัสไหน" },
  { key: "missing", label: "ส่งขาด", packing: true, hint: "ติ๊กชิ้นที่ลูกค้าไม่ได้รับ" },
  { key: "extra", label: "ส่งเกิน", packing: true, hint: "ติ๊กชิ้นที่ส่งเกินไป" },
  { key: "defect", label: "สินค้ามีปัญหา", packing: false, hint: "ติ๊กชิ้นที่มีปัญหา + ใส่อาการจากลูกค้า" },
  { key: "other", label: "อื่น ๆ", packing: false, hint: "เล่าในช่องข้อมูลจากลูกค้า" },
];
export const isProblemType = (v: unknown): v is ProblemType => typeof v === "string" && PROBLEM_TYPES.some((t) => t.key === v);
export const problemTypeLabel = (v: string | null | undefined): string => PROBLEM_TYPES.find((t) => t.key === v)?.label ?? "ยังไม่ระบุ";
/** ประเภทที่นับเป็น "แพ็กผิด" ในรายงาน (ข้อเสนอ 7) */
export const isPackingMistake = (v: string | null | undefined): boolean => !!PROBLEM_TYPES.find((t) => t.key === v)?.packing;

/* ───────────── สถานะ ───────────── */

export type ProblemStatus = "open" | "waiting_return" | "received" | "reshipped" | "closed" | "cancelled";
type Tone = "neutral" | "accent" | "warning" | "success" | "danger";

export const PROBLEM_STATUS: Record<ProblemStatus, { label: string; tone: Tone }> = {
  open: { label: "เปิดเรื่อง", tone: "neutral" },
  waiting_return: { label: "รอลูกค้าส่งกลับ", tone: "warning" },
  received: { label: "ได้ของกลับ", tone: "accent" },
  reshipped: { label: "ส่งของใหม่แล้ว", tone: "success" },
  closed: { label: "ปิดเรื่อง", tone: "success" },
  cancelled: { label: "ยกเลิก", tone: "danger" },
};
/** ขั้นที่โชว์เป็นแถบ (ยกเลิกไม่อยู่ในแถบ) */
export const PROBLEM_STEPS: ProblemStatus[] = ["open", "waiting_return", "received", "reshipped", "closed"];
export const isProblemStatus = (v: unknown): v is ProblemStatus => typeof v === "string" && v in PROBLEM_STATUS;
export const problemStatusLabel = (v: string): string => (isProblemStatus(v) ? PROBLEM_STATUS[v].label : v || "-");

/**
 * เส้นทางสถานะ — ข้ามขั้นได้ (ส่งขาด = ไม่ต้องรอของกลับ ส่งของใหม่ได้เลย) · ย้อนกลับได้ทุกขั้นที่ยังไม่ปิด
 */
const PROBLEM_FLOW: Record<ProblemStatus, ProblemStatus[]> = {
  open: ["waiting_return", "received", "reshipped", "closed", "cancelled"],
  waiting_return: ["open", "received", "reshipped", "closed", "cancelled"],
  received: ["open", "waiting_return", "reshipped", "closed", "cancelled"],
  reshipped: ["waiting_return", "received", "closed", "cancelled"],
  closed: ["open", "received", "reshipped"],
  cancelled: ["open"],
};
export function canMoveProblem(from: string, to: string): boolean {
  if (from === to) return isProblemStatus(to);
  return isProblemStatus(from) && (PROBLEM_FLOW[from] as string[]).includes(to);
}
export const isProblemOpen = (s: string): boolean => s !== "closed" && s !== "cancelled";
/** เรื่องที่ยิงกล่องคืนแล้วเลื่อนเป็น "ได้ของกลับ" ได้เอง (ข้อเสนอ 4) */
export const AWAITS_RETURN: ProblemStatus[] = ["open", "waiting_return"];

/** ขั้นถัดไปที่แนะนำ (ปุ่มหลักในรายการ) */
export function nextProblemStep(status: string, type: string | null | undefined): ProblemStatus | null {
  switch (status) {
    case "open": return type === "missing" ? "reshipped" : "waiting_return";
    case "waiting_return": return "received";
    case "received": return type === "defect" || type === "other" ? "closed" : "reshipped";
    case "reshipped": return "closed";
    default: return null;
  }
}

/* ───────────── รายการสินค้าในเรื่อง ───────────── */

export type ProblemItem = {
  key: string;                       // id แถวสินค้าในออเดอร์ หรือ "x-<n>" ถ้าเพิ่มเอง
  sku_id: string | null;
  sku_code: string | null;
  name: string | null;
  image_key: string | null;
  qty: number;                       // จำนวนที่มีปัญหา (ส่งผิด/ขาด/เกิน/เสีย)
  should_sku_id?: string | null;     // ส่งผิด: ควรเป็นรหัสนี้
  should_sku_code?: string | null;
  should_name?: string | null;
  should_image_key?: string | null;
};

const s = (v: unknown, max = 300): string | null => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

/** ตรวจ/ล้างรายการสินค้าจากหน้าเว็บ (ไม่เชื่อค่าที่ส่งมา) */
export function cleanProblemItems(raw: unknown): ProblemItem[] {
  if (!Array.isArray(raw)) return [];
  const out: ProblemItem[] = [];
  for (const r of raw.slice(0, 50)) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    const qty = Math.floor(Number(o.qty));
    if (!Number.isFinite(qty) || qty < 1 || qty > 9999) continue;
    const it: ProblemItem = {
      key: s(o.key, 80) ?? `x-${out.length + 1}`, sku_id: s(o.sku_id, 64), sku_code: s(o.sku_code, 120), name: s(o.name), image_key: s(o.image_key, 400), qty,
    };
    if (s(o.should_sku_id, 64) || s(o.should_sku_code, 120)) {
      it.should_sku_id = s(o.should_sku_id, 64); it.should_sku_code = s(o.should_sku_code, 120); it.should_name = s(o.should_name); it.should_image_key = s(o.should_image_key, 400);
    }
    if (!it.sku_code && !it.name && !it.should_sku_code) continue;
    out.push(it);
  }
  return out;
}

/** สรุปสั้นในรายการ เช่น "BL-3501-BR → BL-3501-BK" / "ขาด 1 ชิ้น: กล่องของขวัญ" */
export function problemSummary(type: string | null | undefined, items: ProblemItem[]): string {
  if (!items.length) return problemTypeLabel(type);
  const code = (i: ProblemItem) => i.sku_code || i.name || "?";
  const q = (i: ProblemItem) => (i.qty > 1 ? ` ×${i.qty}` : "");
  if (type === "wrong_item") return items.map((i) => `${code(i)}${q(i)} → ${i.should_sku_code || "?"}`).join(", ");
  const verb = type === "missing" ? "ขาด" : type === "extra" ? "เกิน" : type === "defect" ? "เสีย" : "";
  return `${verb ? `${verb} ` : ""}${items.map((i) => `${code(i)}${q(i)}`).join(", ")}`;
}

/* ───────────── ข้อเสนอ 1: วางข้อความจาก LINE / แชท แล้วแยกเลขให้ ───────────── */

export type PasteParse = { codes: string[]; orders: string[]; trackings: string[]; phones: string[]; type: ProblemType | null };

const TRACKING_RE = /^[A-Z]{2,6}\d{7,}[A-Z0-9]*$/;          // TH0123456789 · SPXTH… · KEX… · LEX…
const SHOPEE_ORDER_RE = /^\d{6}[0-9A-Z]{8}$/;                // 2611214HB0T2MC (มีตัวอักษรปน)

/** เบอร์ไทย → 10 หลัก (0812345678) */
export function cleanThaiPhone(raw: string): string | null {
  const d = raw.replace(/[^\d+]/g, "").replace(/^\+?66/, "0");
  return /^0[689]\d{8}$/.test(d) ? d : null;
}
export const maskPhone = (p: string | null | undefined): string => (p && p.length >= 4 ? `…${p.slice(-4)}` : p ?? "");

/** เดาประเภทจากคำที่ลูกค้าพิมพ์ (ให้คนกดเปลี่ยนเองได้เสมอ) */
export function guessProblemType(text: string): ProblemType | null {
  const t = (text || "").toLowerCase();
  if (!t.trim()) return null;
  if (/ผิดสี|ผิดรุ่น|ผิดไซ|ผิดขนาด|ผิดแบบ|ไม่ตรงปก|ไม่ใช่สีที่สั่ง|ไม่ใช่ที่สั่ง|ส่งผิด|สีไม่ตรง|คนละสี|คนละรุ่น|คนละแบบ|ไซส์ไม่ตรง|wrong/.test(t)) return "wrong_item";
  if (/ไม่ครบ|ได้ไม่ครบ|ขาดไป|ส่งขาด|ของขาด|ไม่ได้รับ.{0,12}(ชิ้น|อัน|กล่อง|ตัว)|หายไป|missing/.test(t)) return "missing";
  if (/ส่งเกิน|เกินมา|ได้เกิน|ได้มา\s*2|ซ้ำมา/.test(t)) return "extra";
  if (/พัง|หลุด|ชำรุด|เสีย|แตก|ฉีก|ลอก|ตำหนิ|เป็นรอย|สายขาด|ขาดง่าย|เบี้ยว|ใช้ไม่ได้|ซิปเสีย|ไม่ทำงาน|เปื้อน|broken|defect/.test(t)) return "defect";
  return null;
}

/**
 * แยกเลขจากข้อความที่วาง: เลขออเดอร์ · เลขพัสดุ · เบอร์โทร + เดาประเภท
 * codes = ทุกเลขที่น่าจะเป็นออเดอร์/พัสดุ (ส่งไปให้เซิร์ฟเวอร์ค้นทีละตัว — J&T/Lazada/TikTok เป็นตัวเลขล้วนแยกไม่ออก)
 */
export function parsePastedProblem(text: string): PasteParse {
  const src = (text || "").normalize("NFKC");
  const phones: string[] = [];
  for (const m of src.matchAll(/(?:\+?66|0)[\s-]?[689](?:[\s-]?\d){8}/g)) {
    const p = cleanThaiPhone(m[0]);
    if (p && !phones.includes(p)) phones.push(p);
  }
  const codes: string[] = [];
  for (const m of src.toUpperCase().matchAll(/[0-9A-Z]{8,24}/g)) {
    const c = m[0];
    const digits = c.replace(/\D/g, "").length;
    if (digits < 6) continue;                                  // คำอังกฤษล้วน
    if (cleanThaiPhone(c) && phones.includes(cleanThaiPhone(c)!)) continue;
    if (!codes.includes(c)) codes.push(c);
  }
  const trackings = codes.filter((c) => TRACKING_RE.test(c));
  const orders = codes.filter((c) => !TRACKING_RE.test(c) && (SHOPEE_ORDER_RE.test(c) || /^\d{10,20}$/.test(c)));
  return { codes: codes.slice(0, 8), orders, trackings, phones: phones.slice(0, 3), type: guessProblemType(src) };
}

/* ───────────── ข้อเสนอ 3: ข้อความแจ้งลูกค้า ───────────── */

export type MessageInput = {
  type: string | null | undefined;
  status: string;
  order_no: string | null | undefined;
  items: ProblemItem[];
  reship_tracking_no?: string | null;
  return_tracking_no?: string | null;
};

/** ข้อความสำเร็จรูปตามสถานะ — คนแก้ได้ก่อนกดคัดลอก (ไม่ส่งเอง) */
export function problemCustomerMessage(m: MessageInput): string {
  const order = m.order_no ? ` ออเดอร์ ${m.order_no}` : "";
  const what = m.type === "wrong_item" ? "ส่งสินค้าผิด" : m.type === "missing" ? "ส่งสินค้าไม่ครบ" : m.type === "extra" ? "ส่งสินค้าเกิน" : m.type === "defect" ? "สินค้ามีปัญหา" : "ปัญหาที่เกิดขึ้น";
  const sorry = `ขออภัยลูกค้าเป็นอย่างสูงสำหรับ${what}${order} นะคะ 🙏`;
  const want = m.type === "wrong_item" && m.items.some((i) => i.should_sku_code)
    ? `\nสินค้าที่ถูกต้อง: ${m.items.map((i) => i.should_name || i.should_sku_code).filter(Boolean).join(", ")}` : "";
  if (m.status === "reshipped" || m.reship_tracking_no) {
    return `${sorry}\nร้านได้จัดส่งสินค้าใหม่ให้แล้วค่ะ${want}\nเลขพัสดุ: ${m.reship_tracking_no || "(ใส่เลขพัสดุ)"}\nหากได้รับแล้วมีปัญหาอะไร แจ้งร้านได้เลยนะคะ ขอบคุณค่ะ`;
  }
  if (m.status === "received") {
    return `${sorry}\nร้านได้รับสินค้าที่ลูกค้าส่งกลับแล้วค่ะ${m.return_tracking_no ? ` (พัสดุ ${m.return_tracking_no})` : ""} กำลังจัดส่งสินค้าใหม่ให้ จะแจ้งเลขพัสดุอีกครั้งนะคะ`;
  }
  if (m.status === "waiting_return" || m.type === "wrong_item" || m.type === "extra") {
    return `${sorry}${want}\nรบกวนลูกค้าส่งสินค้ากลับมาที่ร้าน แล้วแจ้งเลขพัสดุให้ร้านด้วยนะคะ${m.type === "extra" ? "" : " ร้านจะส่งสินค้าที่ถูกต้องไปให้ทันทีที่ได้รับค่ะ"}`;
  }
  if (m.type === "missing") return `${sorry}\nร้านจะจัดส่งสินค้าที่ขาดไปให้โดยเร็ว แล้วจะแจ้งเลขพัสดุให้นะคะ`;
  return `${sorry}\nรบกวนลูกค้าส่งรูป/วิดีโอสินค้าให้ร้านดูเพิ่มเติมนะคะ ร้านจะรีบดูแลให้ค่ะ`;
}

/* ───────────── ข้อเสนอ 7: รายงานส่งผิดบ่อย ───────────── */

export type ProblemReportCase = {
  id: string;
  order_no: string;
  platform: string | null;
  problem_type: string | null;
  status: string;
  created_at: string;
  items: ProblemItem[];
  packer: string | null;          // คนแพ็กออเดอร์นั้น (สถานีแพ็ก) — null = ไม่มีข้อมูลแพ็ก
  packed_at: string | null;
  has_clip: boolean;
};
export type ProblemReport = {
  total: number;
  packing: number;
  byType: { key: string; label: string; count: number }[];
  bySku: { code: string; name: string | null; image_key: string | null; count: number; qty: number; orders: string[] }[];
  byPacker: { packer: string; count: number; cases: { id: string; order_no: string; type: string; has_clip: boolean }[] }[];
};

export function buildProblemReport(cases: ProblemReportCase[]): ProblemReport {
  const live = cases.filter((c) => c.status !== "cancelled");
  const byType = PROBLEM_TYPES.map((t) => ({ key: t.key, label: t.label, count: live.filter((c) => c.problem_type === t.key).length })).filter((x) => x.count > 0);
  const sku = new Map<string, ProblemReport["bySku"][number]>();
  const packer = new Map<string, ProblemReport["byPacker"][number]>();
  for (const c of live) {
    for (const it of c.items) {
      const k = it.sku_code || it.name || "?";
      const row = sku.get(k) ?? { code: k, name: it.name, image_key: it.image_key, count: 0, qty: 0, orders: [] };
      if (!row.orders.includes(c.order_no)) { row.orders.push(c.order_no); row.count += 1; }
      row.qty += it.qty;
      sku.set(k, row);
    }
    if (isPackingMistake(c.problem_type)) {
      const p = c.packer || "ไม่มีข้อมูลแพ็ก";
      const row = packer.get(p) ?? { packer: p, count: 0, cases: [] };
      row.count += 1;
      row.cases.push({ id: c.id, order_no: c.order_no, type: problemTypeLabel(c.problem_type), has_clip: c.has_clip });
      packer.set(p, row);
    }
  }
  return {
    total: live.length,
    packing: live.filter((c) => isPackingMistake(c.problem_type)).length,
    byType,
    bySku: [...sku.values()].sort((a, b) => b.count - a.count || b.qty - a.qty),
    byPacker: [...packer.values()].sort((a, b) => b.count - a.count),
  };
}

/* ───────────── เรื่องจากไลน์ (กลุ่ม "แจ้งปัญหาออเดอร์" · slot problem_intake · เจ้าของเลือก 2026-11-30 แบบ A + ข้อเสนอ 1-5) ───────────── */

/** ขึ้นต้น "เรื่องใหม่" (หรือ "#เรื่องใหม่" / "new case") = เปิดร่างใหม่ทันที ไม่รวมกับของเดิมใน 5 นาที */
export function splitNewProblemKeyword(text: string | null | undefined): { forceNew: boolean; text: string } {
  const raw = String(text ?? "");
  const m = /^\s*[#＃]?\s*(?:เรื่องใหม่|new\s+case\b)\s*[:：\-–—.,]?\s*/i.exec(raw);
  return m ? { forceNew: true, text: raw.slice(m[0].length).trim() } : { forceNew: false, text: raw.trim() };
}

/**
 * ข้อเสนอ 5: ข้อความคุยเล่น = ไม่มีรูป · ไม่มีเลขออเดอร์/พัสดุ/เบอร์ · ไม่มีคำบอกปัญหา → ระบบย้ายไป "ไม่ใช่เรื่อง" เอง (กู้คืนได้)
 * ไม่ใช้ AI (ไม่เสียค่า) — ถ้ามีรูป/ข้อความตามมาใน 5 นาที ร่างกลับเข้ากล่องเอง
 */
export function isProblemChitChat(text: string | null | undefined, imageCount: number): boolean {
  if (imageCount > 0) return false;
  const t = String(text ?? "").trim();
  if (!t) return true;
  const p = parsePastedProblem(t);
  return !p.codes.length && !p.phones.length && !p.type;
}

/** ข้อความที่บอทตอบในกลุ่ม (ข้อเสนอ 1 · reply = ไม่เสียโควตา) */
export function buildProblemLineReply(s: {
  first: boolean; added: number; images: number; order_no: string | null; platform: string | null;
  type: string | null; codes: number; windowMin: number; link: string;
}): string {
  const lines = [s.first ? "📥 รับเรื่องแล้ว (รอเปิดเรื่องในระบบ)" : `📥 อัปเดตเรื่องแล้ว${s.added > 0 ? ` · รูปเพิ่ม +${s.added}` : ""}`];
  lines.push(s.order_no ? `ออเดอร์ ${s.order_no}${s.platform ? ` (${s.platform})` : ""}` : s.codes ? "เจอเลขแต่ยังไม่พบออเดอร์ในระบบ — เช็กเลขอีกครั้ง" : "ยังไม่เจอเลขออเดอร์ — พิมพ์เลขออเดอร์ตามมาได้");
  if (s.type) lines.push(`น่าจะ: ${problemTypeLabel(s.type)}`);
  lines.push(`รูป ${s.images} · ส่งรูป/ข้อความเพิ่มได้ภายใน ${s.windowMin} นาที`);
  if (s.first) lines.push(`เรื่องอื่นต่อเลย พิมพ์ "เรื่องใหม่" นำหน้า`);
  lines.push(`ดูในระบบ 👉 ${s.link}`);
  return lines.join("\n");
}
