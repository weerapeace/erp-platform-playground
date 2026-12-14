/**
 * ✍️ รูปแบบข้อความแจ้งเตือน (ของกลาง · pure · เจ้าของเลือก 2026-12-14 รอบ 1: ข้อ 1 · 2 · 13 · 14 · 18 · 23)
 *   ข้อความเก็บเป็นข้อความล้วน + เครื่องหมาย (ของเก่า **หนา** · "---" · "• " · {i:key} ยังเหมือนเดิมทุกตัว):
 *     **หนา** · *เอียง* · __ขีดเส้นใต้__ · ~~ขีดฆ่า~~ · `กล่องก๊อป`
 *     {c:#rrggbb}สี{/c} · {h:#rrggbb}ไฮไลต์{/h} · {z:18}ขนาด px{/z} · {l}ตัวบาง{/l}
 *     {g:#aaaaaa-#bbbbbb}ไล่สี{/g} · {sh}เงา{/sh}
 *   เครื่องหมายไม่ข้ามบรรทัด · เปิดแล้วไม่ปิด = แสดงเป็นตัวอักษรตามเดิม
 *   ปลายทางแปลงเอง: toDiscordText (markdown ของ Discord · ขนาดทั้งบรรทัด → # / ## / -#) · toPlainText (ตัดทิ้งหมด)
 *     หน้าจอ = components/discord-card-editor (IconText วาดตาม CHANNEL_CAPS)
 *   CHANNEL_CAPS = ช่องทางไหนแสดงอะไรได้จริงตอนนี้ (ปุ่มในช่องพิมพ์จาง + บอกเหตุผล · ตัวอย่างวาดตามนี้)
 *   ฟอนต์ทั้งข้อความ = MSG_FONTS (คลังฟอนต์ไทยกลาง lib/erp-theme-fonts + โมโน 3 ตัว)
 *   เทสต์: lib/__tests__/msg-format.test.ts
 */
import { THEME_FONTS, fontsHref, type ThemeFont } from "@/lib/erp-theme-fonts";

export type MsgMark = "b" | "it" | "u" | "s" | "code" | "c" | "h" | "z" | "l" | "g" | "sh";
export type MsgNode = { k: "text"; v: string } | { k: "icon"; key: string } | { k: MsgMark; a?: string; c: MsgNode[] };

const HEX = "#[0-9a-fA-F]{6}";
const OPEN_ARG = new RegExp(`^\\{(c|h):(${HEX})\\}`);
const OPEN_Z = /^\{z:(\d{1,2})\}/;
const OPEN_G = new RegExp(`^\\{g:(${HEX})-(${HEX})\\}`);
const OPEN_FLAG = /^\{(l|sh)\}/;
const CLOSE_TOK = /^\{\/(c|h|z|g|l|sh)\}/;
const ICON = /^\{i:([a-z0-9-]{1,48})\}/;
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
    if (ch === "{") {
      let m = ICON.exec(rest);
      if (m) { top().c.push({ k: "icon", key: m[1] }); i += m[0].length; continue; }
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
export type MsgLine = { kind: "divider" } | { kind: "text"; nodes: MsgNode[] };
export const parseMsg = (text: string): MsgLine[] =>
  text.split("\n").map((l) => (l.trim() === DIVIDER ? { kind: "divider" as const } : { kind: "text" as const, nodes: parseMsgLine(l) }));

/** ข้อความในโหนด (ไม่มีเครื่องหมาย) · icon = ฟังก์ชันแปลงไอคอน */
export function nodesText(nodes: MsgNode[], icon: (key: string) => string = (k) => `{i:${k}}`): string {
  return nodes.map((n) => (n.k === "text" ? n.v : n.k === "icon" ? icon(n.key) : nodesText(n.c, icon))).join("");
}

/** ช่องทางที่ไม่รองรับการแต่ง: ตัดเครื่องหมายทิ้ง · เส้นคั่น = ───── · ไอคอนคงเป็นโทเคน (ตัวเรียกแปลงต่อ) */
export const toPlainText = (text: string): string =>
  parseMsg(text).map((l) => (l.kind === "divider" ? "──────────" : nodesText(l.nodes))).join("\n");

/** ขนาด px → หัวบรรทัด Discord (ใช้เมื่อทั้งบรรทัดเป็นขนาดเดียว) */
export function discordSizePrefix(px: number): string {
  if (px >= 22) return "# ";
  if (px >= 18) return "## ";
  if (px >= 16) return "### ";
  if (px <= 11) return "-# ";
  return "";
}
function discordNodes(nodes: MsgNode[]): string {
  return nodes.map((n) => {
    if (n.k === "text") return n.v;
    if (n.k === "icon") return `{i:${n.key}}`;
    const inner = discordNodes(n.c);
    if (!inner.trim()) return inner;
    switch (n.k) {
      case "b": return `**${inner}**`;
      case "it": return `*${inner}*`;
      case "u": return `__${inner}__`;
      case "s": return `~~${inner}~~`;
      case "code": return "`" + inner.replace(/`/g, "ˋ") + "`";
      default: return inner; // สี · ไฮไลต์ · ขนาดกลางบรรทัด · บาง · ไล่สี · เงา = Discord ทำไม่ได้
    }
  }).join("");
}
/** Discord: markdown ของ Discord · บรรทัดที่ทั้งบรรทัดตั้งขนาดไว้ → หัวข้อ/ตัวเล็ก · เส้นคั่น = ━━━ */
export function toDiscordText(text: string): string {
  return parseMsg(text).map((l) => {
    if (l.kind === "divider") return "━━━━━━━━━━━━";
    const real = l.nodes.filter((n) => !(n.k === "text" && !n.v.trim()));
    if (real.length === 1 && real[0].k === "z") {
      const z = real[0] as { k: "z"; a?: string; c: MsgNode[] };
      const p = discordSizePrefix(Number(z.a));
      const body = discordNodes(z.c).trim();
      if (p && body) return p + body;
    }
    return discordNodes(l.nodes);
  }).join("\n");
}

// ── ช่องทางไหนแสดงอะไรได้ (ตอนนี้) ──
export type MsgFeature = "bold" | "italic" | "underline" | "strike" | "size" | "color" | "highlight" | "light" | "code" | "font" | "special";
export type MsgChannelKey = "app" | "line" | "email" | "discord" | "tv";
export type MsgCap = true | "partial";
/** อัปเดตเมื่อช่องทางนั้นส่งแบบแต่งได้จริง (รอบ 4 ในระบบ/ทีวี · รอบ 5 LINE การ์ด/อีเมล) */
export const CHANNEL_CAPS: Record<MsgChannelKey, Partial<Record<MsgFeature, MsgCap>>> = {
  discord: { bold: true, italic: true, underline: true, strike: true, code: true, size: "partial" },
  app: {},
  line: {},
  email: {},
  tv: {},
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
