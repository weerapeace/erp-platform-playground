// แคปแชท → คำสั่งพิเศษ — ตรรกะล้วน (มีเทสต์ lib/__tests__/chat-capture.test.ts) · คู่มือ docs/chat-capture.md
// ใช้โดย: API /api/order-ops/chat-capture (lib/chat-capture-server) · ป๊อปตรวจ app/order-ops/chat-capture-review.tsx
// กติกาจากสเปก 2026-12-15: ใช้ข้อความล่าสุดในแชท · โชว์ประวัติการเปลี่ยน · ไม่มั่นใจ = ติดธง · คนตรวจก่อนบันทึกทุกครั้ง

/** รูปต่อ 1 ชุด (แชทยาวเกิน 1 จอ · ข้อเสนอ 4) */
export const CAPTURE_MAX_IMAGES = 6;
/** รูปละไม่เกิน (ไบต์) */
export const CAPTURE_MAX_BYTES = 4_000_000; // เว็บรับ body ได้ ~4.5MB — แอป/หน้าเว็บย่อเป็น JPEG ก่อนส่งถ้าใหญ่กว่านี้
/** แอปบนเครื่อง: กดปุ่มลัดซ้ำภายในเวลานี้ = เพิ่มรูปลงชุดเดิม (กด Shift ค้าง = เริ่มชุดใหม่) */
export const CAPTURE_APPEND_WINDOW_MS = 2 * 60 * 1000;
export const CAPTURE_MIMES = ["image/png", "image/jpeg", "image/webp"] as const;

export type CaptureStatus = "new" | "reading" | "ready" | "failed" | "saved" | "discarded";
export type CaptureImage = { key: string; mime: string; size: number; at: string };

export type CaptureName = { text: string; /** ตัวอักษรที่ AI บอกว่าอ่านไม่ชัด */ unsure: string[]; /** สินค้าชิ้นไหน (ถ้าแชทบอก) */ item: string | null };
export type CaptureCommand = { label: string; text?: string; message?: string; choice?: Record<string, string> };
export type CaptureChange = { what: string; from: string; to: string; times: number };
export type CaptureResult = {
  order_no: string | null;
  platform: string | null;
  customer_name: string | null;
  names: CaptureName[];
  commands: CaptureCommand[];
  changes: CaptureChange[];
  unsure: string[];
  summary: string;
};

/** คำสั่งที่ร้านตั้งไว้ (หน้าตั้งค่า) — ส่งให้ AI เลือกได้เฉพาะชื่อเหล่านี้ */
export type CaptureCommandDef = { label: string; box: string; choices?: { group: string; items: string[] }[] };

export const CAPTURE_PLATFORMS = ["Shopee", "Lazada", "TikTok", "LINE", "Facebook", "IG"] as const;

const clip = (v: unknown, n: number): string => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

export function normalizePlatform(v: unknown): string | null {
  const s = clip(v, 40).toLowerCase();
  if (!s) return null;
  if (/shopee|ช้อปปี้/.test(s)) return "Shopee";
  if (/lazada|ลาซาด้า/.test(s)) return "Lazada";
  if (/tiktok|tik tok|ติ๊กต็อก/.test(s)) return "TikTok";
  if (/line|ไลน์/.test(s)) return "LINE";
  if (/facebook|messenger|fb/.test(s)) return "Facebook";
  if (/instagram|^ig$/.test(s)) return "IG";
  return null;
}

/** เลขออเดอร์: ตัวอักษร/ตัวเลข/ขีด 6-40 ตัว (ตัดช่องว่าง/คำนำหน้า) */
export function cleanCaptureOrderNo(v: unknown): string | null {
  const s = String(v ?? "").replace(/^(order|ออเดอร์|เลขที่คำสั่งซื้อ|หมายเลขคำสั่งซื้อ)\s*[:#]?\s*/i, "").replace(/\s+/g, "").toUpperCase();
  return /^[A-Z0-9-]{6,40}$/.test(s) ? s : null;
}

/** คำสั่งงานให้ AI (ไทย) — บอกรายชื่อคำสั่งที่ร้านใช้ + รูปแบบคำตอบ */
export function buildCapturePrompt(commands: CaptureCommandDef[]): string {
  const list = commands.map((c) => {
    const kind = c.box === "card" ? "ข้อความบนการ์ด → message" : c.box === "choice" ? "เลือกแบบ → choice" : c.box === "text" ? "รายละเอียด → text" : "ไม่ต้องกรอก";
    const ch = (c.choices ?? []).map((g) => `${g.group}: ${g.items.join(" / ")}`).join(" ; ");
    return `- "${c.label}" (${kind})${ch ? ` ตัวเลือก { ${ch} }` : ""}`;
  }).join("\n");
  return [
    "คุณอ่านรูปแคปหน้าจอแชทระหว่างร้านค้ากับลูกค้า (Shopee / TikTok / Lazada / LINE) ภาษาไทยเป็นหลัก",
    "หาคำสั่งพิเศษของลูกค้า: ชื่อที่จะสลักบนสินค้า ข้อความการ์ด วิธีห่อ และคำขออื่น ๆ",
    "กติกา:",
    "1. ถ้าลูกค้าเปลี่ยนใจหลายรอบ ใช้ข้อความล่าสุด (ล่างสุดของแชท / รูปหลังสุด) และจดการเปลี่ยนใน changes",
    "2. ชื่อที่สลัก ต้องสะกดตามที่ลูกค้าพิมพ์ทุกตัว ห้ามแก้ตัวสะกด ห้ามแปล ห้ามเติมคำนำหน้า (ภาษาอังกฤษคงตัวพิมพ์เล็ก-ใหญ่ตามลูกค้า)",
    "3. ตัวอักษรไหนในรูปอ่านไม่ชัด (สระ วรรณยุกต์ ตัวที่หน้าตาคล้ายกัน) ใส่ตัวนั้นใน unsure ของชื่อนั้น · อย่าเดา",
    "4. เลขออเดอร์: อ่านจากรูปเท่านั้น ไม่เห็น = null",
    "5. ข้อความที่ร้านพิมพ์ (ฝั่งร้าน) ไม่ใช่คำสั่งของลูกค้า แต่ถ้าร้านทวนแล้วลูกค้าตอบยืนยัน ถือว่าใช้ได้",
    "6. commands ใช้ได้เฉพาะชื่อในรายการนี้ (สะกดตรงตัว) — สิ่งที่ไม่เข้ารายการ ใส่ใน summary",
    list || "- (ร้านยังไม่ได้ตั้งคำสั่ง — ใส่ทุกอย่างใน summary)",
    "ตอบ JSON เท่านั้น รูปแบบ:",
    '{"order_no":string|null,"platform":string|null,"customer_name":string|null,',
    '"names":[{"text":"ชื่อที่จะสลัก","unsure":["ตัวที่ไม่ชัด"],"item":"สินค้าชิ้นไหน หรือ null"}],',
    '"commands":[{"label":"ชื่อคำสั่งจากรายการ","text":"...","message":"...","choice":{"กลุ่ม":"ตัวเลือก"}}],',
    '"changes":[{"what":"ชื่อสลัก|ข้อความการ์ด|ห่อ|...","from":"ค่าแรก","to":"ค่าล่าสุด","times":จำนวนครั้งที่เปลี่ยน}],',
    '"unsure":["เรื่องที่ไม่แน่ใจ ให้คนตรวจ"],"summary":"สรุปคำขอของลูกค้า 1-2 ประโยค"}',
  ].join("\n");
}

/** จัดรูปคำตอบ AI ให้ปลอดภัย (ตัดยาว · ทิ้งคำสั่งที่ไม่มีในรายการ · ทิ้งตัวเลือกที่ไม่มีจริง) */
export function normalizeCaptureResult(raw: unknown, defs: CaptureCommandDef[]): CaptureResult {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const byLabel = new Map(defs.map((d) => [d.label, d]));
  const names: CaptureName[] = arr(r.names).map((x) => {
    const o = (x && typeof x === "object" ? x : { text: x }) as Record<string, unknown>;
    const text = String(o.text ?? "").replace(/[\r\n\t]+/g, " ").trim().slice(0, 80);
    const unsure = [...new Set(arr(o.unsure).map((u) => clip(u, 4)).filter((u) => u && text.includes(u)))];
    return { text, unsure, item: clip(o.item, 80) || null };
  }).filter((n) => n.text).slice(0, 10);
  const commands: CaptureCommand[] = [];
  for (const x of arr(r.commands)) {
    const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
    const label = clip(o.label, 60);
    const def = byLabel.get(label);
    if (!def || commands.some((c) => c.label === label)) continue;
    const c: CaptureCommand = { label };
    if (def.box === "card") { const m = String(o.message ?? o.text ?? "").trim().slice(0, 500); if (m) c.message = m; }
    else if (def.box === "choice") {
      const ch = (o.choice && typeof o.choice === "object" ? o.choice : {}) as Record<string, unknown>;
      const ok: Record<string, string> = {};
      for (const g of def.choices ?? []) { const v = clip(ch[g.group], 60); if (v && g.items.includes(v)) ok[g.group] = v; }
      if (Object.keys(ok).length) c.choice = ok;
      const tx = clip(o.text, 200); if (tx) c.text = tx;
    } else if (def.box === "text") { const tx = clip(o.text, 300); if (tx) c.text = tx; }
    commands.push(c);
  }
  const changes: CaptureChange[] = arr(r.changes).map((x) => {
    const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
    return { what: clip(o.what, 40), from: clip(o.from, 200), to: clip(o.to, 200), times: Math.max(1, Math.min(20, Math.round(Number(o.times) || 1))) };
  }).filter((c) => c.what && (c.from || c.to)).slice(0, 10);
  return {
    order_no: cleanCaptureOrderNo(r.order_no),
    platform: normalizePlatform(r.platform),
    customer_name: clip(r.customer_name, 80) || null,
    names,
    commands,
    changes,
    unsure: arr(r.unsure).map((u) => clip(u, 160)).filter(Boolean).slice(0, 8),
    summary: clip(r.summary, 400),
  };
}

/**
 * ตัวอักษรไทยที่อ่านจากรูปพลาดง่าย (หน้าตาคล้ายกัน) — ข้อเสนอ 1: ติดธงให้คนเทียบกับรูป
 * กลุ่มเดียวกัน = สับสนกันเอง · วรรณยุกต์/สระบน-ล่างทุกตัวนับว่าพลาดง่าย (เล็กมากในรูปแชท)
 */
export const THAI_CONFUSABLE_GROUPS: string[] = [
  "ดตค", "บปษ", "ผฝ", "พฟ", "ฎฏ", "ถภ", "ขฃช", "คฅ", "ซช", "ศสษ", "ฐฑฒ", "ณฌ", "ญย", "ฬพ", "ทธ", "ร", "ฤฦ",
  "ิีึื", "ุู", "่้๊๋", "็์", "ำั", "ใไ", "โ", "เแ",
];
const MARKS = "ัิีึืุู่้๊๋็์ํ";

export type ConfusableHit = { index: number; char: string; /** ตัวที่อาจเป็นแทน */ alts: string; reason: "ai" | "similar" | "mark" };

/** ตำแหน่งตัวอักษรที่ควรเทียบกับรูป — ตัวที่ AI บอกไม่ชัด มาก่อน · คืนลำดับตามตำแหน่ง */
export function confusableHits(text: string, aiUnsure: string[] = []): ConfusableHit[] {
  const out: ConfusableHit[] = [];
  const chars = [...text];
  chars.forEach((ch, index) => {
    const grp = THAI_CONFUSABLE_GROUPS.find((g) => g.includes(ch));
    const alts = grp ? [...grp].filter((x) => x !== ch).join("") : "";
    if (aiUnsure.includes(ch)) out.push({ index, char: ch, alts, reason: "ai" });
    else if (MARKS.includes(ch)) out.push({ index, char: ch, alts, reason: "mark" });
    else if (alts) out.push({ index, char: ch, alts, reason: "similar" });
  });
  return out;
}

/** ระดับธงของชื่อ: ai = AI บอกไม่ชัด (เหลือง-แดง) · similar = มีตัวคล้าย (เหลือง) · none */
export function nameFlag(name: CaptureName): "ai" | "similar" | "none" {
  if (name.unsure.length) return "ai";
  return confusableHits(name.text).some((h) => h.reason !== "ai") ? "similar" : "none";
}

/** ค่าที่เติมลงฟอร์มคำสั่งพิเศษ (ตรงกับ InsPrefill ของ app/order-ops/instruction-form) */
export type CapturePrefill = {
  order_no?: string; platform?: string; customer_name?: string;
  engrave?: boolean; engrave_text?: string;
  commands?: string[]; command_details?: Record<string, { text?: string; message?: string; choice?: Record<string, string> }>;
  via_chat: true; chat_note: string;
};

const dmy = (d: Date) => `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;

/** ผลอ่าน → ค่าที่เติมลงฟอร์ม · ชื่อหลายชื่อ = ใช้ชื่อแรกในช่องสลัก ที่เหลือบอกในโน้ต (ฟอร์มแยกชิ้นเอง) */
export function captureToPrefill(res: CaptureResult, now = new Date()): CapturePrefill {
  const pf: CapturePrefill = { via_chat: true, chat_note: "" };
  if (res.order_no) pf.order_no = res.order_no;
  if (res.platform) pf.platform = res.platform;
  if (res.customer_name) pf.customer_name = res.customer_name;
  if (res.names.length) { pf.engrave = true; pf.engrave_text = res.names[0].text; }
  if (res.commands.length) {
    pf.commands = res.commands.map((c) => c.label);
    pf.command_details = Object.fromEntries(res.commands.map((c) => [c.label, {
      ...(c.text ? { text: c.text } : {}), ...(c.message !== undefined ? { message: c.message } : {}), ...(c.choice ? { choice: c.choice } : {}),
    }]));
  }
  const extra = res.names.length > 1 ? ` · ชื่อสลักอื่น: ${res.names.slice(1).map((n) => n.text + (n.item ? ` (${n.item})` : "")).join(", ")}` : "";
  pf.chat_note = `แคปแชท${res.platform ? ` ${res.platform}` : ""} ${dmy(now)}${res.summary ? ` · ${res.summary}` : ""}${extra}`.slice(0, 300);
  return pf;
}

/** แก้ชื่อสลักหลังพิมพ์ใบสลักแล้ว = ต้องเตือนฝ่ายผลิตให้หยุด (สเปก: ถ้าฝ่ายผลิตเริ่มสลักแล้ว เตือนทันที) */
export function engraveChangeAfterPrint(before: { engrave_text?: string | null; printed: boolean } | null, nextText: string | null | undefined): boolean {
  if (!before?.printed) return false;
  return (before.engrave_text ?? "").trim() !== (nextText ?? "").trim() && !!(nextText ?? "").trim();
}

/** เพิ่มรูปลงชุดเดิมได้ไหม */
export function canAppendImage(c: { status: CaptureStatus; images: unknown[]; deleted_at?: string | null }): string | null {
  if (c.deleted_at || c.status === "discarded") return "ชุดนี้ถูกทิ้งแล้ว";
  if (c.status === "saved") return "ชุดนี้บันทึกเป็นคำสั่งพิเศษแล้ว";
  if (c.images.length >= CAPTURE_MAX_IMAGES) return `ใส่ได้สูงสุด ${CAPTURE_MAX_IMAGES} รูปต่อชุด`;
  return null;
}
