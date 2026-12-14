/**
 * ✍️ รูปแบบข้อความแจ้งเตือน (ของกลาง · pure · เจ้าของเลือก 2026-12-14 รอบ 1: ข้อ 1 · 2 · 13 · 14 · 18 · 23)
 *   ข้อความเก็บเป็นข้อความล้วน + เครื่องหมาย (ของเก่า **หนา** · "---" · "• " · {i:key} ยังเหมือนเดิมทุกตัว):
 *     **หนา** · *เอียง* · __ขีดเส้นใต้__ · ~~ขีดฆ่า~~ · `กล่องก๊อป`
 *     {c:#rrggbb}สี{/c} · {h:#rrggbb}ไฮไลต์{/h} · {z:18}ขนาด px{/z} · {l}ตัวบาง{/l}
 *     {g:#aaaaaa-#bbbbbb}ไล่สี{/g} · {sh}เงา{/sh}
 *   รอบ 2 (Discord): ||ซ่อน|| · บรรทัดขึ้นต้น "> " = กรอบอ้างอิง · {t:R:unix} เวลา (ตัวระบบใส่ให้จากค่า {xxx (นับเวลา)})
 *     · {@u:uuid|ชื่อ} แท็กคน (ตัวระบบใส่ให้จาก {@คนทำ} ฯลฯ · Discord = แท็กจริงถ้าผูกบัญชี · ที่อื่น = @ชื่อ)
 *   เครื่องหมายไม่ข้ามบรรทัด · เปิดแล้วไม่ปิด = แสดงเป็นตัวอักษรตามเดิม
 *   ปลายทางแปลงเอง: toDiscordText (markdown ของ Discord · ขนาดทั้งบรรทัด → # / ## / -#) · toPlainText (ตัดทิ้งหมด)
 *     หน้าจอ = components/discord-card-editor (IconText วาดตาม CHANNEL_CAPS)
 *   CHANNEL_CAPS = ช่องทางไหนแสดงอะไรได้จริงตอนนี้ (ปุ่มในช่องพิมพ์จาง + บอกเหตุผล · ตัวอย่างวาดตามนี้)
 *   ฟอนต์ทั้งข้อความ = MSG_FONTS (คลังฟอนต์ไทยกลาง lib/erp-theme-fonts + โมโน 3 ตัว)
 *   เทสต์: lib/__tests__/msg-format.test.ts
 */
import { THEME_FONTS, fontsHref, type ThemeFont } from "@/lib/erp-theme-fonts";

export type MsgMark = "b" | "it" | "u" | "s" | "code" | "c" | "h" | "z" | "l" | "g" | "sh" | "sp";
export type MsgTimeStyle = "R" | "F" | "f" | "D" | "d" | "T" | "t";
export type MsgNode = { k: "text"; v: string } | { k: "icon"; key: string } | { k: "time"; style: MsgTimeStyle; unix: number } | { k: "mention"; id: string; name: string }
  | { k: MsgMark; a?: string; c: MsgNode[] };

const HEX = "#[0-9a-fA-F]{6}";
const OPEN_ARG = new RegExp(`^\\{(c|h):(${HEX})\\}`);
const OPEN_Z = /^\{z:(\d{1,2})\}/;
const OPEN_G = new RegExp(`^\\{g:(${HEX})-(${HEX})\\}`);
const OPEN_FLAG = /^\{(l|sh)\}/;
const CLOSE_TOK = /^\{\/(c|h|z|g|l|sh)\}/;
const ICON = /^\{i:([a-z0-9-]{1,48})\}/;
const TIME = /^\{t:([RFfDdTt]):(\d{9,11})\}/;
const MENTION = /^\{@u:([0-9a-f-]{36})\|([^{}|]{0,60})\}/;
/** โทเคนเวลา (ตัวระบบใส่ในค่าตัวแปร) · วันที่ล้วน = เที่ยงคืนเวลาไทย */
export const timeToken = (d: Date | string | number, style: MsgTimeStyle = "R"): string | null => {
  const ms = d instanceof Date ? d.getTime() : typeof d === "number" ? d : Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d}T00:00:00+07:00` : d);
  return Number.isFinite(ms) ? `{t:${style}:${Math.round(ms / 1000)}}` : null;
};
/** โทเคนแท็กคน (ตัวระบบใส่ในค่าตัวแปร) */
export const mentionToken = (id: string, name: string): string => `{@u:${id}|${name.replace(/[{}|]/g, " ").slice(0, 60)}}`;
export const MSG_SIZE_MIN = 6, MSG_SIZE_MAX = 25;

type Frame = { k: MsgMark | "root"; a?: string; raw: string; c: MsgNode[] };
const pushText = (arr: MsgNode[], s: string) => {
  if (!s) return;
  const last = arr[arr.length - 1];
  if (last?.k === "text") last.v += s; else arr.push({ k: "text", v: s });
};

/** 1 บรรทัด → โหนด */
export function parseMsgLine(line: string): MsgNode[] {
  const stack: Frame[] = [{ k: "root", raw: "", c: [] }];
  const top = () => stack[stack.length - 1];
  const has = (k: MsgMark) => stack.some((f) => f.k === k);
  const close = (k: MsgMark) => {
    // ปิดถึงตัวที่ตรง (ตัวที่เปิดค้างข้างใน = ปิดไปด้วย)
    while (stack.length > 1) {
      const f = stack.pop()!;
      const node: MsgNode = { k: f.k as MsgMark, ...(f.a ? { a: f.a } : {}), c: f.c };
      top().c.push(node);
      if (f.k === k) return;
    }
  };
  const open = (k: MsgMark, raw: string, a?: string) => stack.push({ k, raw, c: [], ...(a ? { a } : {}) });
  let i = 0;
  while (i < line.length) {
    const rest = line.slice(i);
    const ch = line[i];
    if (ch === "`") {
      const end = line.indexOf("`", i + 1);
      if (end > i + 1) { top().c.push({ k: "code", c: [{ k: "text", v: line.slice(i + 1, end) }] }); i = end + 1; continue; }
    }
    if (ch === "*") {
      if (top().k === "it" && i > 0 && line[i - 1] !== " ") { close("it"); i += 1; continue; }
      if (rest.startsWith("**")) { if (has("b")) close("b"); else open("b", "**"); i += 2; continue; }
      if (has("it") && i > 0 && line[i - 1] !== " ") { close("it"); i += 1; continue; }
      if (line[i + 1] && line[i + 1] !== " " && line.indexOf("*", i + 1) > i + 1) { open("it", "*"); i += 1; continue; }
    }
    if (rest.startsWith("__")) { if (has("u")) close("u"); else open("u", "__"); i += 2; continue; }
    if (rest.startsWith("~~")) { if (has("s")) close("s"); else open("s", "~~"); i += 2; continue; }
    if (rest.startsWith("||")) { if (has("sp")) close("sp"); else open("sp", "||"); i += 2; continue; }
    if (ch === "{") {
      let m = ICON.exec(rest);
      if (m) { top().c.push({ k: "icon", key: m[1] }); i += m[0].length; continue; }
      m = TIME.exec(rest);
      if (m) { top().c.push({ k: "time", style: m[1] as MsgTimeStyle, unix: Number(m[2]) }); i += m[0].length; continue; }
      m = MENTION.exec(rest);
      if (m) { top().c.push({ k: "mention", id: m[1], name: m[2] }); i += m[0].length; continue; }
      m = OPEN_ARG.exec(rest);
      if (m) { open(m[1] as MsgMark, m[0], m[2].toLowerCase()); i += m[0].length; continue; }
      m = OPEN_Z.exec(rest);
      if (m) { const n = Math.min(MSG_SIZE_MAX, Math.max(MSG_SIZE_MIN, Number(m[1]))); open("z", m[0], String(n)); i += m[0].length; continue; }
      m = OPEN_G.exec(rest);
      if (m) { open("g", m[0], `${m[1].toLowerCase()}-${m[2].toLowerCase()}`); i += m[0].length; continue; }
      m = OPEN_FLAG.exec(rest);
      if (m) { open(m[1] as MsgMark, m[0]); i += m[0].length; continue; }
      m = CLOSE_TOK.exec(rest);
      if (m && has(m[1] as MsgMark)) { close(m[1] as MsgMark); i += m[0].length; continue; }
    }
    pushText(top().c, ch);
    i += 1;
  }
  // เปิดค้าง (ไม่มีตัวปิด) = คืนเป็นตัวอักษรเดิม
  while (stack.length > 1) {
    const f = stack.pop()!;
    pushText(top().c, f.raw);
    for (const n of f.c) n.k === "text" ? pushText(top().c, n.v) : top().c.push(n);
  }
  return stack[0].c;
}

export const DIVIDER = "---";
export const QUOTE = "> ";
export type MsgLine = { kind: "divider" } | { kind: "text"; nodes: MsgNode[]; quote?: boolean };
export const parseMsg = (text: string): MsgLine[] =>
  text.split("\n").map((l) => {
    if (l.trim() === DIVIDER) return { kind: "divider" as const };
    if (l.startsWith(QUOTE)) return { kind: "text" as const, nodes: parseMsgLine(l.slice(QUOTE.length)), quote: true };
    return { kind: "text" as const, nodes: parseMsgLine(l) };
  });

const TH_TZ = "Asia/Bangkok";
/** เวลาแบบภาษาคน (ช่องทางที่นับเวลาเองไม่ได้) · R = "อีก 2 วัน" / "3 ชม.ที่แล้ว" */
export function timeText(unix: number, style: MsgTimeStyle, now = Date.now(), en = false): string {
  const d = new Date(unix * 1000);
  const loc = en ? "en-GB" : "th-TH";
  if (style === "R") {
    const diff = unix * 1000 - now, a = Math.abs(diff), fut = diff > 0;
    const [n, uTh, uEn] = a < 3600e3 ? [Math.max(1, Math.round(a / 60e3)), "นาที", "min"] : a < 86400e3 ? [Math.round(a / 3600e3), "ชม.", "h"] : [Math.round(a / 86400e3), "วัน", "d"];
    return en ? (fut ? `in ${n} ${uEn}` : `${n} ${uEn} ago`) : (fut ? `อีก ${n} ${uTh}` : `${n} ${uTh}ที่แล้ว`);
  }
  const date = { day: "numeric", month: style === "d" ? "2-digit" : "short", year: style === "d" ? "2-digit" : "numeric", timeZone: TH_TZ } as const;
  const time = { hour: "2-digit", minute: "2-digit", timeZone: TH_TZ } as const;
  if (style === "T" || style === "t") return d.toLocaleTimeString(loc, time);
  if (style === "D" || style === "d") return d.toLocaleDateString(loc, date);
  return `${d.toLocaleDateString(loc, date)} ${d.toLocaleTimeString(loc, time)}`;
}

/** ข้อความในโหนด (ไม่มีเครื่องหมาย) · icon = ฟังก์ชันแปลงไอคอน */
export function nodesText(nodes: MsgNode[], icon: (key: string) => string = (k) => `{i:${k}}`): string {
  return nodes.map((n) => (n.k === "text" ? n.v : n.k === "icon" ? icon(n.key) : n.k === "time" ? timeText(n.unix, n.style) : n.k === "mention" ? `@${n.name}` : nodesText(n.c, icon))).join("");
}

/** ช่องทางที่ไม่รองรับการแต่ง: ตัดเครื่องหมายทิ้ง · เส้นคั่น = ───── · ไอคอนคงเป็นโทเคน (ตัวเรียกแปลงต่อ) */
export const toPlainText = (text: string): string =>
  parseMsg(text).map((l) => (l.kind === "divider" ? "──────────" : (l.quote ? "│ " : "") + nodesText(l.nodes))).join("\n");

/** ขนาด px → หัวบรรทัด Discord (ใช้เมื่อทั้งบรรทัดเป็นขนาดเดียว) */
export function discordSizePrefix(px: number): string {
  if (px >= 22) return "# ";
  if (px >= 18) return "## ";
  if (px >= 16) return "### ";
  if (px <= 11) return "-# ";
  return "";
}
type MentionFn = (id: string, name: string) => string;
const plainMention: MentionFn = (_id, name) => `@${name}`;
function discordNodes(nodes: MsgNode[], mention: MentionFn = plainMention): string {
  return nodes.map((n) => {
    if (n.k === "text") return n.v;
    if (n.k === "icon") return `{i:${n.key}}`;
    if (n.k === "time") return `<t:${n.unix}:${n.style}>`;
    if (n.k === "mention") return mention(n.id, n.name);
    const inner = discordNodes(n.c, mention);
    if (!inner.trim()) return inner;
    switch (n.k) {
      case "b": return `**${inner}**`;
      case "it": return `*${inner}*`;
      case "u": return `__${inner}__`;
      case "s": return `~~${inner}~~`;
      case "code": return "`" + inner.replace(/`/g, "ˋ") + "`";
      case "sp": return `||${inner}||`;
      default: return inner; // สี · ไฮไลต์ · ขนาดกลางบรรทัด · บาง · ไล่สี · เงา = Discord ทำไม่ได้
    }
  }).join("");
}
/** Discord: markdown ของ Discord · บรรทัดที่ทั้งบรรทัดตั้งขนาดไว้ → หัวข้อ/ตัวเล็ก · เส้นคั่น = ━━━
 *  mention = แปลงแท็กคน (ตัวส่งใส่ <@discordId> ถ้าผูกบัญชีไว้ · ไม่ใส่ = @ชื่อ) */
export function toDiscordText(text: string, mention: MentionFn = plainMention): string {
  return parseMsg(text).map((l) => {
    if (l.kind === "divider") return "━━━━━━━━━━━━";
    const q = l.quote ? QUOTE : "";
    const real = l.nodes.filter((n) => !(n.k === "text" && !n.v.trim()));
    if (real.length === 1 && real[0].k === "z") {
      const z = real[0] as { k: "z"; a?: string; c: MsgNode[] };
      const p = discordSizePrefix(Number(z.a));
      const body = discordNodes(z.c, mention).trim();
      if (p && body) return q + p + body;
    }
    return q + discordNodes(l.nodes, mention);
  }).join("\n");
}

// ── อีเมล (รอบ 5): HTML สไตล์ในบรรทัด (อีเมลส่วนใหญ่ไม่รับ <style>) ──
const escH = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
function emailNodes(nodes: MsgNode[], icon: (k: string) => string): string {
  return nodes.map((n) => {
    if (n.k === "text") return escH(n.v);
    if (n.k === "icon") return escH(icon(n.key));
    if (n.k === "time") return escH(timeText(n.unix, n.style));
    if (n.k === "mention") return `<b>@${escH(n.name)}</b>`;
    const inner = emailNodes(n.c, icon);
    switch (n.k) {
      case "b": return `<b>${inner}</b>`;
      case "it": return `<i>${inner}</i>`;
      case "u": return `<u>${inner}</u>`;
      case "s": return `<s>${inner}</s>`;
      case "code": return `<code style="font-family:Consolas,monospace;background:#f1f5f9;border-radius:4px;padding:1px 5px">${inner}</code>`;
      case "c": return `<span style="color:${n.a}">${inner}</span>`;
      case "h": return `<span style="background:${n.a};border-radius:3px;padding:0 2px">${inner}</span>`;
      case "z": return `<span style="font-size:${n.a}px">${inner}</span>`;
      case "l": return `<span style="font-weight:300">${inner}</span>`;
      // ไล่สี: อีเมลส่วนใหญ่ตัดสีพื้นแบบตัวอักษร → ใช้สีต้นทาง (อ่านได้เสมอ)
      case "g": return `<span style="color:${(n.a ?? "").split("-")[0]}">${inner}</span>`;
      case "sh": return `<span style="text-shadow:${SHADOW_CSS}">${inner}</span>`;
      default: return inner; // ซ่อนข้อความ = อีเมลซ่อนไม่ได้ → ขึ้นให้เห็น
    }
  }).join("");
}
/** ข้อความแบบที่เก็บ → HTML อีเมล (ปลอดภัย: ตัวอักษรถูก escape ทุกตัว) · icon = ไอคอน→อีโมจิ */
export function toEmailHtml(text: string, icon: (key: string) => string = () => ""): string {
  return parseMsg(text).map((l) => {
    if (l.kind === "divider") return '<hr style="border:0;border-top:1px solid #e5e7eb;margin:10px 0">';
    const html = emailNodes(l.nodes, icon) || "&nbsp;";
    return l.quote ? `<div style="border-left:4px solid #cbd5e1;padding-left:10px;color:#475569">${html}</div>` : `<div>${html}</div>`;
  }).join("");
}

/** คนที่ถูกแท็กในข้อความ (ตัวส่ง Discord ใช้หาบัญชีที่ผูกไว้) */
export const mentionsIn = (text: string): string[] => [...new Set([...text.matchAll(/\{@u:([0-9a-f-]{36})\|/g)].map((m) => m[1]))];

// ── ช่องทางไหนแสดงอะไรได้ (ตอนนี้) ──
export type MsgFeature = "bold" | "italic" | "underline" | "strike" | "size" | "color" | "highlight" | "light" | "code" | "font" | "special" | "spoiler" | "quote" | "time" | "mention";
export type MsgChannelKey = "app" | "line" | "email" | "discord" | "tv";
export type MsgCap = true | "partial";
/** อัปเดตเมื่อช่องทางนั้นส่งแบบแต่งได้จริง (รอบ 4 ในระบบ/ทีวี · รอบ 5 LINE การ์ด/อีเมล) */
export const CHANNEL_CAPS: Record<MsgChannelKey, Partial<Record<MsgFeature, MsgCap>>> = {
  discord: { bold: true, italic: true, underline: true, strike: true, code: true, size: "partial", spoiler: true, quote: true, time: true, mention: true },
  app: { bold: true, italic: true, underline: true, strike: true, code: true, size: true, color: true, highlight: true, light: true, font: true, special: true, spoiler: true, quote: true, time: true, mention: true },   // รอบ 4: กระดิ่งแบบใหม่วาดเต็มที่ (components/notification-bell/styled)
  line: { bold: true, italic: true, underline: true, strike: true, color: true, size: "partial" },   // รอบ 5: เฉพาะตอนส่งเป็นการ์ด (Flex)
  email: { bold: true, italic: true, underline: true, strike: true, code: true, size: true, color: true, highlight: true, light: true, quote: true, special: "partial" },   // รอบ 5
  tv: { bold: true, italic: true, underline: true, strike: true, code: true, color: true, highlight: true, light: true, font: true, special: true, spoiler: true, quote: true, time: true, mention: true },    // รอบ 4: ป๊อปทีวีวาดเต็มที่
};
export const channelCan = (ch: MsgChannelKey, f: MsgFeature): MsgCap | false => CHANNEL_CAPS[ch]?.[f] ?? false;

/** เหตุผลที่ปุ่มจาง (ภาษาคน) — null = ทำได้เต็มที่ */
export function capNote(ch: MsgChannelKey, f: MsgFeature, t: (th: string, en: string) => string): string | null {
  const c = channelCan(ch, f);
  if (c === true) return null;
  if (ch === "discord") {
    if (f === "size") return t("Discord เลือกขนาดเองไม่ได้ — ตั้งขนาดทั้งบรรทัด: ใหญ่ ≥18 = หัวข้อ · เล็ก ≤11 = ตัวเล็กสีเทา", "Discord has no free sizes — size a whole line: ≥18 = heading · ≤11 = small grey text");
    if (f === "color" || f === "highlight" || f === "special") return t("Discord ไม่มีสีตัวอักษร (สีได้แค่แถบข้างการ์ด) — ข้อความจะขึ้นสีปกติ", "Discord has no text colour (only the card bar) — text shows in the normal colour");
    if (f === "light") return t("Discord ไม่มีตัวบาง — ขึ้นเป็นตัวปกติ", "Discord has no light weight — shows as normal");
    if (f === "font") return t("Discord ใช้ฟอนต์ของแอปเอง เปลี่ยนไม่ได้", "Discord uses its own font");
  }
  if (ch === "line" && f === "size") return t("LINE การ์ด: ขนาดจะปัดเป็นขนาดที่ LINE มี (เล็ก–ใหญ่มาก)", "LINE card: sizes round to LINE's steps");
  if (ch === "email" && f === "special") return t("อีเมล: ไล่สีจะเป็นสีเดียว (อีเมลส่วนใหญ่ไม่รองรับ) · เงาได้บางเจ้า", "Email: gradients become one colour · shadow works in some apps");
  if (ch === "tv" && f === "size") return t("ทีวีใช้ขนาดตัวอักษรของจอเอง (ตัวใหญ่ให้อ่านไกล ๆ ได้)", "The TV uses its own large text size");
  if (f === "spoiler") return t("ช่องทางนี้ซ่อนข้อความไม่ได้ — ข้อความจะขึ้นให้เห็นเลย", "This channel cannot hide text — it shows openly");
  if (f === "time") return t("ช่องทางนี้นับเวลาเองไม่ได้ — ขึ้นเป็นเวลาตอนส่ง เช่น “อีก 2 วัน”", "This channel cannot count live — shows the time at sending, e.g. “in 2 d”");
  if (f === "mention") return t("ช่องทางนี้แท็กคนไม่ได้ — ขึ้นเป็น @ชื่อ", "This channel cannot tag people — shows @name");
  if (f === "quote") return t("ช่องทางนี้ไม่มีกรอบอ้างอิง — ขึ้นเป็นเส้น │ หน้าบรรทัด", "No quote box here — shows a │ line instead");
  if (ch === "line") return t("LINE (การ์ด) ทำแบบนี้ไม่ได้ — ขึ้นเป็นตัวปกติ · ถ้าส่งเป็นข้อความธรรมดา การแต่งทั้งหมดจะถูกตัด", "LINE (card) cannot do this — shows plain · as a plain message all styling is dropped");
  if (ch === "email") return t("อีเมลทำแบบนี้ไม่ได้ — ขึ้นเป็นข้อความธรรมดา", "Email cannot do this — shows plain");
  const name = { app: t("ในระบบ", "In-app"), line: "LINE", email: t("อีเมล", "Email"), tv: t("ทีวี", "TV"), discord: "Discord" }[ch];
  return t(`${name} ตอนนี้ยังส่งเป็นข้อความธรรมดา — เก็บการแต่งไว้ จะแสดงเมื่อช่องทางนี้แต่งได้`, `${name} still sends plain text — the styling is kept and shows once this channel supports it`);
}

// ── ฟอนต์ทั้งข้อความ (ข้อ 18 · โมโน = เจ้าของขอ 2026-12-14) ──
const mono = (key: string, name: string): ThemeFont => ({ key, label: name, family: `'${name}'`, google: name, weights: [400, 500], group: "modern" });
export const MSG_MONO_FONTS: ThemeFont[] = [mono("ibm-plex-mono", "IBM Plex Mono"), mono("jetbrains-mono", "JetBrains Mono"), mono("space-mono", "Space Mono")];
const MONO_THAI = "ibm-plex-thai";
export type MsgFontOption = { value: string; label: string; css: string; fonts: ThemeFont[] };
/** ค่าที่เก็บ: key ฟอนต์ไทย (THEME_FONTS) หรือ "mono:<key>" (โมโน + ตัวไทย IBM Plex Sans Thai) · ว่าง = ฟอนต์ของระบบ */
export function msgFontOptions(): MsgFontOption[] {
  const th = THEME_FONTS.map((f) => ({ value: f.key, label: f.label, css: `${f.family},sans-serif`, fonts: [f] }));
  const thai = THEME_FONTS.find((f) => f.key === MONO_THAI)!;
  const mo = MSG_MONO_FONTS.map((f) => ({ value: `mono:${f.key}`, label: `${f.label} (โมโน)`, css: `${f.family},${thai.family},monospace`, fonts: [f, thai] }));
  return [...mo, ...th];
}
export const msgFont = (v: string | null | undefined): MsgFontOption | null => (v ? msgFontOptions().find((o) => o.value === v) ?? null : null);
export const isMsgFont = (v: unknown): v is string => typeof v === "string" && !!msgFont(v);
/** ลิงก์โหลดฟอนต์ (Google Fonts) · ฟอนต์ของระบบ = null */
export const msgFontHref = (v: string | null | undefined): string | null => { const o = msgFont(v); return o ? fontsHref(o.fonts, [300, 400, 500]) : null; };

// ── ไล่สี (ข้อ 23) ──
export const MSG_GRADIENTS: { a: string; b: string; th: string; en: string }[] = [
  { a: "#f59e0b", b: "#dc2626", th: "ส้ม-แดง", en: "Orange-red" },
  { a: "#2563eb", b: "#7c3aed", th: "น้ำเงิน-ม่วง", en: "Blue-violet" },
  { a: "#059669", b: "#0ea5e9", th: "เขียว-ฟ้า", en: "Green-sky" },
  { a: "#db2777", b: "#f59e0b", th: "ชมพู-ส้ม", en: "Pink-orange" },
];
export const SHADOW_CSS = "0 1px 2px rgba(15,23,42,.35)";
export const gradientCss = (a: string) => { const [x, y] = a.split("-"); return `linear-gradient(90deg,${x},${y})`; };
