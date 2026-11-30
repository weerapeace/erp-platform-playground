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
  /** สินค้าชำรุด: จดเป็น "ปัญหาของสินค้า" (parent_sku_issues) ด้วย — ข้อเสนอ 9 */
  issue?: ProblemItemIssue;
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
    if (o.issue && typeof o.issue === "object") {
      const iss = o.issue as Record<string, unknown>;
      it.issue = { on: iss.on === true, text: s(iss.text, 200) ?? "", scope: iss.scope === "sku" ? "sku" : "all" };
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
  /** ข้อเสนอ 11 (รอบ 3): รุ่นที่ลูกค้าแจ้ง "สินค้ามีปัญหา" บ่อย — รวมทุกสีในรุ่น + อาการที่จด */
  byParent: { parent_id: string; code: string; name: string | null; count: number; qty: number; skus: string[]; symptoms: string[] }[];
};
/** รหัสลูก → รุ่น (Parent SKU) — server หาให้จาก skus_v2/parent_skus_v2 */
export type ProblemParentMap = Map<string, { id: string; code: string; name: string | null }>;

export function buildProblemReport(cases: ProblemReportCase[], parents: ProblemParentMap = new Map()): ProblemReport {
  const live = cases.filter((c) => c.status !== "cancelled");
  const byType = PROBLEM_TYPES.map((t) => ({ key: t.key, label: t.label, count: live.filter((c) => c.problem_type === t.key).length })).filter((x) => x.count > 0);
  const sku = new Map<string, ProblemReport["bySku"][number]>();
  const packer = new Map<string, ProblemReport["byPacker"][number]>();
  const parent = new Map<string, ProblemReport["byParent"][number] & { cases: Set<string> }>();
  for (const c of live) {
    if (c.problem_type === "defect") {
      for (const it of c.items) {
        const pm = it.sku_code ? parents.get(it.sku_code) : undefined;
        if (!pm) continue;
        const row = parent.get(pm.id) ?? { parent_id: pm.id, code: pm.code, name: pm.name, count: 0, qty: 0, skus: [], symptoms: [], cases: new Set<string>() };
        if (!row.cases.has(c.id)) { row.cases.add(c.id); row.count += 1; }
        row.qty += it.qty;
        if (it.sku_code && !row.skus.includes(it.sku_code)) row.skus.push(it.sku_code);
        const sym = it.issue?.text?.trim();
        if (sym && !row.symptoms.some((x) => x.toLowerCase() === sym.toLowerCase())) row.symptoms.push(sym);
        parent.set(pm.id, row);
      }
    }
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
    byParent: [...parent.values()].map(({ cases: _c, ...r }) => r).sort((a, b) => b.count - a.count || b.qty - a.qty),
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


/* ───────────── บอทตอบในกลุ่ม — ตั้งค่าได้ (เจ้าของเลือก 2026-11-30 รอบ 3: ข้อความแบบ B เขียนเองทั้งก้อน + ข้อเสนอ 1,2,3,6,7,8) ─────────────
 * เก็บใน china_app_settings skey "problem_line_bot" = { current, history[] } · แก้ที่ลิ้นชัก "จากไลน์" แท็บ "ตั้งค่าบอท" (แอดมิน)
 * ข้อความ = แม่แบบอิสระ ใส่ {ตัวแปร} ได้ · บรรทัดที่ตัวแปรว่างทั้งหมด = ไม่ส่งบรรทัดนั้น (เช่น ยังไม่รู้ประเภท)
 * ตอบเป็นการ์ด + ปุ่ม "เปิดเรื่องเลย" / "ดูทั้งหมด" (ข้อเสนอ 7) · สินค้าชำรุดที่ยังไม่รู้รหัส = ถามรหัส + ปุ่มลัดสินค้าในออเดอร์ (ข้อเสนอ 8)
 */

export type ProblemBotSettings = {
  enabled: boolean;      // บอทตอบในกลุ่ม
  first_only: boolean;   // ตอบแค่ครั้งแรกของเรื่อง (ส่งเพิ่มไม่ตอบ) — ข้อเสนอ 3
  window_min: number;    // ส่งเพิ่มภายในกี่นาที = เรื่องเดียวกัน
  ask_sku: boolean;      // สินค้าชำรุด + ยังไม่รู้รหัส → ถามรหัสสินค้า
  tpl_first: string;     // ข้อความครั้งแรก
  tpl_update: string;    // ข้อความตอนส่งเพิ่ม
};

export const PROBLEM_BOT_WINDOWS = [3, 5, 10, 15];

/** ตัวแปรที่แทรกได้ (ปุ่มแทรกในหน้าตั้งค่า) */
export const PROBLEM_BOT_VARS: { key: string; label: string }[] = [
  { key: "order", label: "ออเดอร์" }, { key: "type", label: "ประเภทที่เดา" }, { key: "sku", label: "สินค้า" },
  { key: "images", label: "จำนวนรูป" }, { key: "added", label: "รูปเพิ่ม" }, { key: "minutes", label: "นาที" }, { key: "sender", label: "คนส่ง" },
];

export const DEFAULT_PROBLEM_BOT: ProblemBotSettings = {
  enabled: true, first_only: false, window_min: 5, ask_sku: true,
  tpl_first: "📥 รับเรื่องแล้ว (รอเปิดเรื่องในระบบ)\nออเดอร์: {order}\nน่าจะ: {type}\nสินค้า: {sku}\nรูป {images} · ส่งรูป/ข้อความเพิ่มได้ภายใน {minutes} นาที\nเรื่องอื่นต่อเลย พิมพ์ \"เรื่องใหม่\" นำหน้า",
  tpl_update: "📥 อัปเดตเรื่องแล้ว · รูปเพิ่ม +{added}\nออเดอร์: {order}\nสินค้า: {sku}\nรูปรวม {images}",
};

const tplStr = (v: unknown, fb: string) => (typeof v === "string" && v.trim() ? v.replace(/\r\n/g, "\n").slice(0, 1500) : fb);

/** ล้างค่าตั้งที่ส่งมา/อ่านจากฐานข้อมูล (ไม่เชื่อค่าดิบ) */
export function cleanProblemBotSettings(raw: unknown): ProblemBotSettings {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_PROBLEM_BOT;
  const w = Math.round(Number(o.window_min));
  return {
    enabled: typeof o.enabled === "boolean" ? o.enabled : d.enabled,
    first_only: typeof o.first_only === "boolean" ? o.first_only : d.first_only,
    window_min: PROBLEM_BOT_WINDOWS.includes(w) ? w : d.window_min,
    ask_sku: typeof o.ask_sku === "boolean" ? o.ask_sku : d.ask_sku,
    tpl_first: tplStr(o.tpl_first, d.tpl_first),
    tpl_update: tplStr(o.tpl_update, d.tpl_update),
  };
}

/** แทนค่า {ตัวแปร} · บรรทัดที่มีตัวแปรแต่ว่างทั้งหมด = ตัดทิ้ง · ตัวแปรที่ไม่รู้จัก = คงไว้ตามที่พิมพ์ */
export function renderProblemBotText(tpl: string, vars: Record<string, string | number | null | undefined>): string {
  const val = (k: string) => (k in vars ? String(vars[k] ?? "").trim() : null);
  const out: string[] = [];
  for (const line of String(tpl ?? "").replace(/\r\n/g, "\n").split("\n")) {
    const keys = [...line.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).filter((k) => k in vars);
    if (keys.length && keys.every((k) => !val(k))) continue;
    out.push(line.replace(/\{(\w+)\}/g, (all, k: string) => { const v = val(k); return v === null ? all : v; }).replace(/[ \t]+$/, ""));
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

export type ProblemBotCase = {
  first: boolean; added: number; images: number; order_no: string | null; platform: string | null;
  type: string | null; codes: number; sku: string | null; sender: string | null; minutes: number;
};

/** ค่าตัวแปรจากเรื่องจริง · ออเดอร์ไม่เจอ = บอกให้พิมพ์เลขตามมา */
export function problemBotVars(c: ProblemBotCase): Record<string, string> {
  return {
    order: c.order_no ? `${c.order_no}${c.platform ? ` (${c.platform})` : ""}` : c.codes ? "เจอเลขแต่ยังไม่พบในระบบ — เช็กเลขอีกครั้ง" : "ยังไม่เจอเลข — พิมพ์เลขออเดอร์ตามมาได้",
    type: c.type ? problemTypeLabel(c.type) : "",
    sku: c.sku ?? "",
    images: String(c.images),
    added: c.added > 0 ? String(c.added) : "",
    minutes: String(c.minutes),
    sender: c.sender ?? "",
  };
}

/** บอทควรถามรหัสสินค้าไหม (ข้อเสนอ 8 · เจ้าของเลือก "เฉพาะสินค้าชำรุด" — ส่งผิด/ขาดไม่เกี่ยวการผลิต) */
export const shouldAskProblemSku = (s: ProblemBotSettings, type: string | null, sku: string | null): boolean => s.ask_sku && type === "defect" && !sku;
export const PROBLEM_SKU_ASK_TEXT = "สินค้ารหัสอะไร? แตะปุ่มด้านล่าง หรือพิมพ์ \"สินค้า: รหัส\"";

/** ข้อความที่บอทจะตอบ (ใช้ทั้งตอนตอบจริงและตัวอย่างในหน้าตั้งค่า — ข้อเสนอ 2) · null = ไม่ตอบ */
export function problemBotReplyText(s: ProblemBotSettings, c: ProblemBotCase): string | null {
  if (!s.enabled || (!c.first && s.first_only)) return null;
  const text = renderProblemBotText(c.first ? s.tpl_first : s.tpl_update, problemBotVars(c));
  const ask = shouldAskProblemSku(s, c.type, c.sku) ? `\n${PROBLEM_SKU_ASK_TEXT}` : "";
  return (text + ask).trim() || null;
}

/** คนพิมพ์ตอบรหัสสินค้า เช่น "สินค้า: JN-101-BK-M" / "รหัส JN-101" → รหัส · ไม่ใช่ = null */
export function parseProblemSkuAnswer(text: string | null | undefined): string | null {
  const m = /^\s*(?:สินค้า|รหัสสินค้า|รหัส|sku)\s*[:：]?\s*([A-Za-z0-9][A-Za-z0-9._/-]{1,60})\s*$/i.exec(String(text ?? ""));
  return m ? m[1] : null;
}

/* ───────────── ปัญหาของสินค้า (ข้อเสนอ 9 + 12) — เรื่องลูกค้า → parent_sku_issues ตัวเดิม (ฝ่ายผลิตเห็นข้าง BOM / ใบสั่งผลิต / QC / ใบสั่งงานพิมพ์) ───────────── */

export type ProblemItemIssue = { on: boolean; text: string; scope: "all" | "sku" };

/** ค่าเริ่มของช่อง "จดเป็นปัญหาของสินค้า" — สินค้าชำรุดติ๊กไว้ให้ (เจ้าของเลือก "ติ๊กเอง") ข้อความ = บรรทัดแรกของอาการ */
export function defaultItemIssue(type: string | null, detail: string | null | undefined): ProblemItemIssue {
  const first = String(detail ?? "").split("\n").map((x) => x.trim()).find(Boolean) ?? "";
  return { on: type === "defect", text: first.slice(0, 120), scope: "all" };
}

/** แถวที่จะจด: เรื่องสินค้าชำรุด + ติ๊กไว้ + มีรหัสสินค้า + มีข้อความ */
export function wantedProductIssues(type: string | null, items: ProblemItem[]): { sku_code: string; text: string; scope: "all" | "sku" }[] {
  if (type !== "defect") return [];
  const out: { sku_code: string; text: string; scope: "all" | "sku" }[] = [];
  for (const it of items) {
    const iss = it.issue;
    if (!iss?.on || !it.sku_code || !iss.text.trim()) continue;
    const row = { sku_code: it.sku_code, text: iss.text.trim().slice(0, 200), scope: iss.scope };
    if (!out.some((x) => x.sku_code === row.sku_code && x.text.toLowerCase() === row.text.toLowerCase() && x.scope === row.scope)) out.push(row);
  }
  return out;
}
