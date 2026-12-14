/**
 * 💬 การ์ด Discord แบบตั้งเองได้ (ของกลาง · pure · เจ้าของเลือก 2026-12-13 ข้อ 1-4)
 *   แบบการ์ด: 1 บรรทัดสั้น · การ์ด · การ์ด + ตาราง · แถบสีข้างตามสถานะ (หรือเลือกสีเอง) · รูปจากเอกสาร (ไม่มีรูป = ไม่มีกล่องรูป)
 *   ช่อง ชื่อ/ค่า · ปุ่มเลือกต่อกฎ: เปิดเอกสาร (ลิงก์) · PDF/พิมพ์ (ลิงก์) · ยืนยัน (เปลี่ยนสถานะผ่านประตูเดิม) · รับทราบ · ตอบกลับ
 *   ใช้ที่: ตัวแก้การ์ด components/discord-card-editor (ตัวอย่างสด) · ตัวส่ง lib/doc-events-server · ตัวรับปุ่ม app/api/discord/interactions
 *   ปุ่ม custom_id = "fc:<c|a|r>:<doc>:<record uuid>[:<สถานะปลายทาง>]" · กล่องตอบกลับ = "fcm:<doc>:<uuid>"
 *   ปุ่มยืนยันเฉพาะเอกสารที่มีประตูสถานะ (CHAIN_RPC) — กดแล้วเปลี่ยนสถานะในนามคนกด (erp_rpc_as_user → ฐานข้อมูลเช็กสิทธิ์เอง)
 *   เทสต์: lib/__tests__/discord-card.test.ts · คู่มือ docs/discord-card-editor.md
 */
import { CHAIN_RPC, CHAIN_TARGETS, CHAIN_DOCS, isChainDoc } from "@/lib/automation-chain";
import { EV_TONES, isEvDoc, type EvDoc, type EvTone } from "@/lib/doc-events";

export type CardLayout = "line" | "card" | "table" | "v2";
export type CardColor = "status" | EvTone;
export type CardButton = "open" | "pdf" | "confirm" | "ack" | "reply";
export type CardField = { name: string; value: string };
export type DiscordCardSpec = { layout: CardLayout; color: CardColor; image: boolean; fields: CardField[]; buttons: CardButton[]; confirm_to?: string };

export const CARD_LAYOUTS: Record<CardLayout, { th: string; en: string; icon: string }> = {
  line: { th: "บรรทัดสั้น", en: "One line", icon: "i:minus" },
  card: { th: "การ์ด", en: "Card", icon: "i:id" },
  table: { th: "การ์ด + ตาราง", en: "Card + table", icon: "i:table" },
  v2: { th: "การ์ดใหม่ (หัวใหญ่ · รูปในกรอบ · ปุ่มในการ์ด)", en: "New card (big heading · images · buttons inside)", icon: "i:layout-cards" },
};
export const CARD_BUTTONS: Record<CardButton, { th: string; en: string; icon: string }> = {
  open: { th: "เปิดเอกสาร", en: "Open document", icon: "i:external-link" },
  pdf: { th: "PDF / พิมพ์", en: "PDF / print", icon: "i:printer" },
  confirm: { th: "ยืนยัน", en: "Confirm", icon: "i:circle-check" },
  ack: { th: "รับทราบ", en: "Acknowledge", icon: "i:thumb-up" },
  reply: { th: "ตอบกลับ", en: "Reply", icon: "i:message-circle" },
};
export const CARD_BUTTON_KEYS = Object.keys(CARD_BUTTONS) as CardButton[];
export const DEFAULT_CARD: DiscordCardSpec = { layout: "card", color: "status", image: true, fields: [], buttons: ["open", "pdf"] };
export const CARD_LIMITS = { fields: 10, name: 60, value: 300 } as const;

// ── สีแถบข้างตามสถานะ (กฎสีกลาง CLAUDE.md §10) ──
const TONE_OF: [EvTone, string[]][] = [
  ["bad", ["rejected", "cancelled", "expired", "defect", "ยกเลิก", "revision"]],
  ["ok", ["approved", "completed", "done", "paid", "accepted", "delivered", "received", "shipped", "converted", "good", "closed", "โอนแล้ว", "sku_created", "checked"]],
  ["warn", ["waiting", "pending", "need_review", "partial", "repair", "repairing", "waiting_customer", "รอโอน", "revising", "review"]],
];
export function statusTone(status: string | null | undefined): EvTone {
  const s = status ?? "";
  return TONE_OF.find(([, list]) => list.includes(s))?.[0] ?? "info";
}
export const toneHex = (tone: EvTone): string => EV_TONES[tone].color;
export const cardColor = (spec: Pick<DiscordCardSpec, "color">, status: string | null | undefined): string =>
  toneHex(spec.color === "status" ? statusTone(status) : spec.color);

// ── ปุ่มยืนยัน = สถานะที่ประตูเดิมเปลี่ยนให้ได้ ──
export type ConfirmTarget = { status: string; th: string; en: string; from: string[]; note?: { th: string; en: string } };
export function confirmTargets(doc: EvDoc): ConfirmTarget[] {
  if (!isChainDoc(doc) || !CHAIN_RPC[doc]) return [];
  return Object.entries(CHAIN_TARGETS[doc]).map(([status, tg]) => ({ status, th: CHAIN_DOCS[doc].statuses[status]?.th ?? status, en: CHAIN_DOCS[doc].statuses[status]?.en ?? status, from: tg.from, ...(tg.note ? { note: tg.note } : {}) }));
}

// ── ทำความสะอาดค่าที่รับมา ──
const str = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : "");
export function cleanCard(v: unknown, doc?: EvDoc): DiscordCardSpec | undefined {
  if (!v || typeof v !== "object") return undefined;
  const o = v as Record<string, unknown>;
  const layout = (o.layout as CardLayout) in CARD_LAYOUTS ? (o.layout as CardLayout) : "card";
  const color = o.color === "status" || (o.color as EvTone) in EV_TONES ? (o.color as CardColor) : "status";
  const fields = Array.isArray(o.fields) ? o.fields.map((f) => ({ name: str((f as CardField)?.name, CARD_LIMITS.name).trim(), value: str((f as CardField)?.value, CARD_LIMITS.value).trim() })).filter((f) => f.name || f.value).slice(0, CARD_LIMITS.fields) : [];
  let buttons = Array.isArray(o.buttons) ? [...new Set(o.buttons.filter((b): b is CardButton => typeof b === "string" && b in CARD_BUTTONS))] : [];
  const targets = doc ? confirmTargets(doc) : [];
  const confirm_to = typeof o.confirm_to === "string" && targets.some((t) => t.status === o.confirm_to) ? o.confirm_to : undefined;
  if (!confirm_to) buttons = buttons.filter((b) => b !== "confirm");
  return { layout, color, image: o.image !== false, fields, buttons: CARD_BUTTON_KEYS.filter((b) => buttons.includes(b)), ...(confirm_to ? { confirm_to } : {}) };
}

// ── custom_id ของปุ่ม ──
const UUID = /^[0-9a-f-]{36}$/i;
export type CardAct = "c" | "a" | "r";
export const cardCustomId = (act: CardAct, doc: EvDoc, id: string, status?: string) => `fc:${act}:${doc}:${id}${act === "c" && status ? `:${status}` : ""}`;
export const replyModalId = (doc: EvDoc, id: string) => `fcm:${doc}:${id}`;
export function parseCardCustomId(cid: string): { act: CardAct | "m"; doc: EvDoc; id: string; status?: string } | null {
  const p = cid.split(":");
  if (p[0] === "fcm" && isEvDoc(p[1]) && UUID.test(p[2] ?? "")) return { act: "m", doc: p[1], id: p[2] };
  if (p[0] !== "fc" || !["c", "a", "r"].includes(p[1]) || !isEvDoc(p[2]) || !UUID.test(p[3] ?? "")) return null;
  const act = p[1] as CardAct;
  if (act === "c" && !/^[a-z_]{2,30}$/.test(p[4] ?? "")) return null;
  return { act, doc: p[2], id: p[3], ...(act === "c" ? { status: p[4] } : {}) };
}

// ── ประกอบข้อความ Discord ──
export type CardEmbed = { title?: string; url?: string; description?: string; color?: number; thumbnail?: { url: string }; image?: { url: string }; fields?: { name: string; value: string; inline?: boolean }[]; footer?: { text: string } };
export type CardMessage = { content?: string; embeds?: CardEmbed[]; components?: { type: number; components?: Record<string, unknown>[]; [k: string]: unknown }[]; allowed_mentions: { parse: string[]; users?: string[] }; flags?: number };
/** Discord Components V2 (รอบ 7) — ข้อความแบบนี้ห้ามมี content/embeds */
export const IS_COMPONENTS_V2 = 1 << 15;
export type CardInput = {
  spec: DiscordCardSpec; title: string; body: string; fields: CardField[]; color: string;
  open?: string | null; print?: string | null; image?: string | null; doc?: EvDoc; id?: string; footer?: string; test?: boolean;
  /** Discord user id ที่แท็ก (ผูกบัญชีแล้ว) — ใส่ในข้อความบนการ์ดให้เด้งแจ้งเตือน */
  ping?: string[];
  /** รอบ 3: รูปจากเอกสาร — thumb = รูปเล็กข้าง · big = รูปใหญ่ใต้การ์ด · gallery = ≤4 รูป (การ์ดเดียวกัน) · ไม่ส่ง = ใช้ image แบบเดิม */
  imageMode?: "thumb" | "big" | "gallery" | "off"; images?: string[];
  /** GIF ขยับ (รอบ 6 · ลิงก์เต็ม) — ไม่มีรูปใหญ่ = ขึ้นเป็นรูปใหญ่ในการ์ด · มีแล้ว = การ์ดเสริมใต้ */
  gif?: string;
};
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const hexNum = (hex: string) => parseInt(hex.replace("#", ""), 16) || 0;
const httpUrl = (u: string | null | undefined) => (u && /^https:\/\//.test(u) ? u : null);

export function cardButtonRow(input: Pick<CardInput, "spec" | "open" | "print" | "doc" | "id">): CardMessage["components"] {
  const { spec, doc, id } = input;
  const b: Record<string, unknown>[] = [];
  for (const k of spec.buttons) {
    if (k === "open" && httpUrl(input.open)) b.push({ type: 2, style: 5, label: CARD_BUTTONS.open.th, url: httpUrl(input.open) });
    if (k === "pdf" && httpUrl(input.print)) b.push({ type: 2, style: 5, label: CARD_BUTTONS.pdf.th, url: httpUrl(input.print) });
    if (!doc || !id || !UUID.test(id)) continue;
    if (k === "confirm" && spec.confirm_to) {
      const tg = confirmTargets(doc).find((t) => t.status === spec.confirm_to);
      if (tg) b.push({ type: 2, style: 3, label: clip(`ยืนยัน → ${tg.th}`, 80), custom_id: cardCustomId("c", doc, id, tg.status) });
    }
    if (k === "ack") b.push({ type: 2, style: 2, label: CARD_BUTTONS.ack.th, custom_id: cardCustomId("a", doc, id) });
    if (k === "reply") b.push({ type: 2, style: 1, label: CARD_BUTTONS.reply.th, custom_id: cardCustomId("r", doc, id) });
  }
  return b.length ? [{ type: 1, components: b.slice(0, 5) }] : [];
}

/** ข้อความเต็ม — title/body/fields ต้องแทนตัวแปร + แปลงไอคอนเป็นอีโมจิของบอทมาแล้ว */
export function buildCardMessage(input: CardInput): CardMessage {
  const { spec } = input;
  // แท็กคน: ใน embed ไม่เด้งแจ้งเตือน → ใส่ซ้ำในข้อความบนการ์ด · อนุญาตเฉพาะคนที่แท็ก (ไม่ให้ @everyone หลุด)
  const ping = [...new Set((input.ping ?? []).filter((x) => /^\d{5,25}$/.test(x)))].slice(0, 20);
  const mode = input.imageMode ?? "thumb";
  const imgs = mode === "off" ? [] : (input.images ?? []).map((u) => httpUrl(u)).filter((x): x is string => !!x).slice(0, 4);
  const allowed_mentions = ping.length ? { parse: [] as string[], users: ping } : { parse: [] as string[] };
  const tag = input.test ? "🧪 ทดสอบ · " : "";
  const components = cardButtonRow(input);
  const body = input.body.trim();
  if (spec.layout === "v2") return buildCardV2(input, { ping, mode, imgs, allowed_mentions, tag, components, body });
  if (spec.layout === "line") {
    const first = body.split("\n").find((l) => l.trim()) ?? "";
    return { content: clip(`${tag}**${input.title}**${first ? ` · ${first.trim()}` : ""}`, 2000), components, allowed_mentions };
  }
  const fields = input.fields.filter((f) => f.name.trim() || f.value.trim()).slice(0, CARD_LIMITS.fields)
    .map((f) => ({ name: clip(f.name.trim() || "​", 256), value: clip(f.value.trim() || "—", 1024), inline: spec.layout === "table" }));
  const embed: CardEmbed = {
    title: clip(tag + input.title, 256), color: hexNum(input.color),
    ...(body ? { description: clip(body, 3500) } : {}),
    ...(httpUrl(input.open) ? { url: httpUrl(input.open)! } : {}),
    ...(imgs.length ? (mode === "thumb" ? { thumbnail: { url: imgs[0] } } : { image: { url: imgs[0] } }) : spec.image && httpUrl(input.image) ? { thumbnail: { url: httpUrl(input.image)! } } : {}),
    ...(fields.length ? { fields } : {}),
    ...(input.footer ? { footer: { text: clip(input.footer, 200) } } : {}),
  };
  // หลายรูป: Discord รวมรูปเป็นแกลเลอรีเมื่อทุกการ์ดมีลิงก์ (url) เดียวกัน
  const extra: CardEmbed[] = mode === "gallery" && embed.url ? imgs.slice(1, 4).map((u) => ({ url: embed.url!, image: { url: u } })) : [];
  const gif = httpUrl(input.gif);
  if (gif) { if (!embed.image) embed.image = { url: gif }; else extra.push({ image: { url: gif } }); }
  return { ...(ping.length ? { content: ping.map((x) => `<@${x}>`).join(" ") } : {}), embeds: [embed, ...extra], components, allowed_mentions };
}

/** การ์ดแบบ Components V2: กรอบสีเดียว · หัวใหญ่ · ข้อความแต่งได้ · รูปเล็กข้าง/แกลเลอรี/GIF ในกรอบ · ช่องข้อมูลคั่นเส้น · ปุ่มอยู่ในการ์ด · ท้ายตัวเล็ก */
function buildCardV2(input: CardInput, x: { ping: string[]; mode: string; imgs: string[]; allowed_mentions: CardMessage["allowed_mentions"]; tag: string; components: CardMessage["components"]; body: string }): CardMessage {
  const open = httpUrl(input.open);
  const head = `### ${open ? `[${clip(x.tag + input.title, 200)}](${open})` : clip(x.tag + input.title, 200)}`;
  const text = clip(`${head}${x.body ? `\n${x.body}` : ""}`, 3800);
  const thumb = x.mode === "thumb" ? x.imgs[0] ?? (input.spec.image && !input.images ? httpUrl(input.image) : null) : null;
  const inner: Record<string, unknown>[] = [thumb ? { type: 9, components: [{ type: 10, content: text }], accessory: { type: 11, media: { url: thumb } } } : { type: 10, content: text }];
  const gallery = [...(x.mode === "big" || x.mode === "gallery" ? x.imgs : []), ...(httpUrl(input.gif) ? [httpUrl(input.gif)!] : [])].slice(0, 10);
  if (gallery.length) inner.push({ type: 12, items: gallery.map((u) => ({ media: { url: u } })) });
  const fields = input.fields.filter((f) => f.name.trim() || f.value.trim()).slice(0, CARD_LIMITS.fields);
  if (fields.length) {
    inner.push({ type: 14, divider: true, spacing: 1 });
    inner.push({ type: 10, content: clip(fields.map((f) => `**${f.name.trim() || "—"}**  ${f.value.trim() || "—"}`).join("\n"), 3800) });
  }
  if (input.footer) inner.push({ type: 10, content: `-# ${clip(input.footer, 200)}` });
  for (const row of x.components ?? []) inner.push(row);
  const container = { type: 17, accent_color: hexNum(input.color), components: inner };
  // แท็กคน: V2 ไม่มี content → ใส่เป็นข้อความบนการ์ด (เด้งแจ้งเตือนเฉพาะคนที่อนุญาต)
  const pings = x.ping.length ? [{ type: 10, content: x.ping.map((p) => `<@${p}>`).join(" ") }] : [];
  return { flags: IS_COMPONENTS_V2, components: [...pings, container], allowed_mentions: x.allowed_mentions };
}

/** หลังมีคนกดปุ่ม: เพิ่มบรรทัด "✓ ยืนยันโดย X เวลา" ในการ์ดเดิม · ปุ่มที่ใช้แล้ว (ยืนยัน) เอาออก */
export function cardAfterAction(old: { content?: string; embeds?: CardEmbed[]; components?: { type: number; components?: Record<string, unknown>[]; [k: string]: unknown }[]; flags?: number }, line: string, removePrefix?: string): CardMessage {
  if (((old.flags ?? 0) & IS_COMPONENTS_V2) || (old.components ?? []).some((c) => c.type === 17)) return v2AfterAction(old.components ?? [], line, removePrefix);
  const rows = (old.components ?? []).map((r) => ({ type: 1 as const, components: (r.components ?? []).filter((c) => !(removePrefix && typeof c.custom_id === "string" && c.custom_id.startsWith(removePrefix))) })).filter((r) => r.components.length);
  const e = old.embeds?.[0];
  if (!e) return { content: clip(`${old.content ?? ""}\n${line}`, 2000), components: rows, allowed_mentions: { parse: [] } };
  const fields = (e.fields ?? []).map((f) => ({ name: f.name, value: f.value, ...(f.inline ? { inline: true } : {}) }));
  const ACT = "การดำเนินการ";
  const at = fields.findIndex((f) => f.name === ACT);
  if (at >= 0) fields[at] = { name: ACT, value: clip(`${fields[at].value}\n${line}`, 1024) };
  else fields.push({ name: ACT, value: clip(line, 1024) });
  const embed: CardEmbed = {
    ...(e.title ? { title: e.title } : {}), ...(e.url ? { url: e.url } : {}), ...(e.description ? { description: e.description } : {}),
    ...(e.color != null ? { color: e.color } : {}), ...(e.thumbnail?.url ? { thumbnail: { url: e.thumbnail.url } } : {}),
    ...(e.footer?.text ? { footer: { text: e.footer.text } } : {}), fields: fields.slice(-25),
  };
  return { embeds: [embed], components: rows, allowed_mentions: { parse: [] } };
}

/** V2: ปุ่มที่ใช้แล้วเอาออก · บรรทัด "การดำเนินการ" ต่อท้ายในกรอบ (มีแล้ว = เพิ่มบรรทัด) */
function v2AfterAction(comps: NonNullable<CardMessage["components"]>, line: string, removePrefix?: string): CardMessage {
  const ACT = "**การดำเนินการ**";
  const dropBtn = (rows: Record<string, unknown>[]) => rows.map((c) => (c.type === 1 ? { ...c, components: ((c.components as Record<string, unknown>[]) ?? []).filter((b) => !(removePrefix && typeof b.custom_id === "string" && b.custom_id.startsWith(removePrefix))) } : c))
    .filter((c) => c.type !== 1 || ((c.components as unknown[]) ?? []).length);
  const out = comps.map((c) => {
    if (c.type !== 17) return c;
    const inner = dropBtn((c.components ?? []) as Record<string, unknown>[]);
    const at = inner.findIndex((x) => x.type === 10 && typeof x.content === "string" && x.content.startsWith(ACT));
    if (at >= 0) inner[at] = { ...inner[at], content: clip(`${inner[at].content}\n${line}`, 3800) };
    else {
      const firstRow = inner.findIndex((x) => x.type === 1);
      inner.splice(firstRow >= 0 ? firstRow : inner.length, 0, { type: 10, content: `${ACT}\n${line}` });
    }
    return { ...c, components: inner };
  });
  return { flags: IS_COMPONENTS_V2, components: out, allowed_mentions: { parse: [] } };
}

/** "13 ธ.ค. 14:05" เวลาไทย */
export function thaiStamp(d = new Date()): string {
  const t = new Date(d.getTime() + 7 * 3600_000);
  const M = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
  return `${t.getUTCDate()} ${M[t.getUTCMonth()]} ${String(t.getUTCHours()).padStart(2, "0")}:${String(t.getUTCMinutes()).padStart(2, "0")}`;
}
