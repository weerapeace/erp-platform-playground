/**
 * ผู้ช่วยสั่งงานผ่าน LINE — ตัวสร้างข้อความตอบกลับ (pure · เทสต์ lib/__tests__/voice-line.test.ts)
 * เจ้าของเลือก 2026-11-29: แบบ A (ดูข้อมูลตอบในแชตเลย · งานที่บันทึก = ลิงก์ฟอร์มที่กรอกไว้) + ข้อ 1 เสียง · 2 เปิดเบราว์เซอร์หลัก · 3 กำลังพิมพ์
 *
 * - ทุกลิงก์ ERP ต่อท้าย openExternalBrowser=1 → LINE เปิดในเบราว์เซอร์หลักของมือถือ (ล็อกอิน ERP ค้างอยู่แล้ว)
 * - ตัวเลือก = ปุ่มด่วน (quick reply) ส่ง postback "va=pick&id=…" (ไม่ขึ้นข้อความแปลกในแชต — โชว์ชื่อที่เลือกแทน)
 * - การ์ด Flex: ห้ามใส่ size "micro" / ข้อความว่าง (LINE ตีกลับทั้งชุด) · ไม่เกิน 5 ข้อความต่อการตอบ
 */
import type { VoiceChoice } from "@/lib/voice-assistant";
import type { VoiceShopInfo } from "@/lib/voice-shop-info";

export type LineMsg = Record<string, unknown>;
export type LineButton = { label: string; uri: string; primary?: boolean };

const cut = (s: string, n: number) => { const t = String(s ?? "").replace(/\s+/g, " ").trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
const nonEmpty = (s: string, fb = "-") => (String(s ?? "").trim() ? String(s) : fb);

/** ลิงก์เต็มไป ERP (เปิดในเบราว์เซอร์หลัก) — href ต้องขึ้นต้น "/" (ลิงก์ภายนอก/แปลก = กลับหน้าแรก) */
export function erpUrl(base: string, href: string): string {
  const path = href.startsWith("/") && !href.startsWith("//") ? href : "/";
  return `${base.replace(/\/$/, "")}${path}${path.includes("?") ? "&" : "?"}openExternalBrowser=1`;
}
/** ต่อพารามิเตอร์ va=<token> (งานที่ต้องเปิดฟอร์ม/ตัวช่วยต่อใน ERP) */
export const withVoiceToken = (href: string, token: string) => `${href}${href.includes("?") ? "&" : "?"}va=${encodeURIComponent(token)}`;

/* ─────────── ปุ่มด่วน (ตัวเลือก) ─────────── */

export const VOICE_POSTBACK_PREFIX = "va=";
export const VOICE_PICK_SKIP = "__skip";
export function choicePostback(id: string): string { return `va=pick&id=${encodeURIComponent(id)}`; }
/** postback ของผู้ช่วย → id ตัวเลือก · ไม่ใช่ของผู้ช่วย = null */
export function parseVoicePostback(data: string | undefined): string | null {
  if (!data || !data.startsWith(VOICE_POSTBACK_PREFIX)) return null;
  const id = new URLSearchParams(data).get("id");
  return id ? id.slice(0, 80) : null;
}
export const isVoicePostback = (data: string | undefined) => !!data && data.startsWith(VOICE_POSTBACK_PREFIX);

export function quickReply(choices: VoiceChoice[], skipLabel?: string): LineMsg {
  const items = choices.slice(0, 12).map((c) => ({ type: "action", action: { type: "postback", label: cut(c.label, 20), data: choicePostback(c.id), displayText: cut(c.label, 60) } }));
  if (skipLabel) items.push({ type: "action", action: { type: "postback", label: cut(skipLabel, 20), data: choicePostback(VOICE_PICK_SKIP), displayText: cut(skipLabel, 60) } });
  return { items };
}

export function textMsg(text: string, quick?: LineMsg): LineMsg {
  return { type: "text", text: cut(nonEmpty(text, "รับทราบครับ"), 4900), ...(quick ? { quickReply: quick } : {}) };
}

/* ─────────── การ์ด ─────────── */

function buttonBox(buttons: LineButton[]): LineMsg | undefined {
  if (!buttons.length) return undefined;
  return {
    type: "box", layout: "vertical", spacing: "sm",
    contents: buttons.slice(0, 3).map((b) => ({ type: "button", style: b.primary ? "primary" : "link", height: "sm", action: { type: "uri", label: cut(b.label, 40), uri: b.uri } })),
  };
}

/** การ์ด: หัว + บรรทัดรอง + ตาราง ชื่อ/ค่า + ปุ่ม (ไม่เกิน 3) */
export function cardMsg(o: { title: string; sub?: string | null; rows?: [string, string][]; note?: string | null; buttons?: LineButton[]; alt?: string }): LineMsg {
  const body: LineMsg[] = [{ type: "text", text: cut(nonEmpty(o.title), 120), weight: "bold", size: "md", wrap: true }];
  if (o.sub) body.push({ type: "text", text: cut(o.sub, 200), size: "xs", color: "#888888", wrap: true });
  for (const [k, v] of (o.rows ?? []).slice(0, 10)) {
    body.push({ type: "box", layout: "horizontal", spacing: "sm", contents: [
      { type: "text", text: cut(nonEmpty(k), 40), size: "sm", color: "#888888", flex: 2, wrap: true },
      { type: "text", text: cut(nonEmpty(v), 80), size: "sm", color: "#222222", flex: 4, wrap: true, align: "end" },
    ] });
  }
  if (o.note) body.push({ type: "text", text: cut(o.note, 200), size: "xs", color: "#888888", wrap: true, margin: "md" });
  const footer = buttonBox(o.buttons ?? []);
  return {
    type: "flex", altText: cut(o.alt || o.title, 300),
    contents: { type: "bubble", body: { type: "box", layout: "vertical", spacing: "sm", contents: body }, ...(footer ? { footer } : {}) },
  };
}

/** รายการให้แตะ (แต่ละแถวเปิดลิงก์) — ผลค้นหาหลายรายการ / หน้าที่เสียงคล้าย */
export function listMsg(o: { title: string; items: { label: string; sub?: string | null; uri: string }[]; footer?: LineButton; alt?: string }): LineMsg {
  const rows: LineMsg[] = [];
  o.items.slice(0, 6).forEach((it, i) => {
    if (i > 0) rows.push({ type: "separator" });
    rows.push({
      type: "box", layout: "vertical", paddingTop: "8px", paddingBottom: "8px", action: { type: "uri", label: "เปิด", uri: it.uri },
      contents: [
        { type: "text", text: cut(nonEmpty(it.label), 80), size: "sm", weight: "bold", color: "#1a56db", wrap: true },
        ...(it.sub ? [{ type: "text", text: cut(it.sub, 120), size: "xs", color: "#888888", wrap: true }] : []),
      ],
    });
  });
  const footer = o.footer ? buttonBox([o.footer]) : undefined;
  return {
    type: "flex", altText: cut(o.alt || o.title, 300),
    contents: { type: "bubble", body: { type: "box", layout: "vertical", spacing: "sm", contents: [
      { type: "text", text: cut(nonEmpty(o.title), 120), weight: "bold", size: "md", wrap: true }, ...rows,
    ] }, ...(footer ? { footer } : {}) },
  };
}

/** การ์ดสถานะร้าน (ลงร้านไหนแล้ว) — ร้านที่ลงแล้ว = ขายอยู่ · ที่เหลือ = ยังไม่ลง */
export function shopStatusCard(info: VoiceShopInfo, buttons: LineButton[]): LineMsg {
  const total = info.listed.length + info.notListed.length;
  const rows: [string, string][] = [
    ...info.listed.map((s) => [s.name, "✓ ขายอยู่"] as [string, string]),
    ...info.notListed.map((s) => [s.name, "ยังไม่ลง"] as [string, string]),
  ];
  const who = info.parent.code || info.parent.name || "สินค้า";
  return cardMsg({
    title: total ? `${who} — ลง ${info.listed.length} จาก ${total} ร้าน` : `${who} — ยังไม่มีร้านที่เชื่อมไว้`,
    sub: info.parent.name && info.parent.code ? info.parent.name : null,
    rows, buttons, alt: `${who} ลง ${info.listed.length} จาก ${total} ร้าน`,
  });
}

/** ได้ยินว่า… (ข้อความเสียง) — ให้คนเห็นว่าระบบฟังถูกไหม ก่อนอ่านคำตอบ */
export const heardLine = (text: string) => `ได้ยินว่า: "${cut(text, 200)}"`;

/** ความจำบทสนทนาหมดอายุเมื่อเงียบเกิน 10 นาที */
export const VOICE_LINE_SESSION_MS = 10 * 60_000;
export const sessionExpired = (updatedAt: string | null | undefined, now = Date.now()) => !updatedAt || now - new Date(updatedAt).getTime() > VOICE_LINE_SESSION_MS;
/** พิมพ์ "เริ่มใหม่" / "ยกเลิก" = ล้างความจำ */
export const isResetText = (text: string) => /^(เริ่มใหม่|ยกเลิก|cancel|reset)$/i.test(text.trim());
/** ข้อความช่วยเหลือ (พิมพ์ "ช่วย" / "help") */
export const isHelpText = (text: string) => /^(ช่วย(เหลือ)?|help|\?|วิธีใช้)$/i.test(text.trim());
