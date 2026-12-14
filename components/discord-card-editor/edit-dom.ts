/**
 * ช่องพิมพ์ข้อความแจ้งเตือน: ข้อความที่เก็บ ↔ HTML ในช่องพิมพ์ (pure DOM · ไม่มี React) — ใช้โดย ./icon-text
 *   เครื่องหมาย = lib/msg-format · ไอคอน = lib/msg-icons
 */
import { DIVIDER_LINE, isMsgIcon, msgIconPaths, msgIconLabel } from "@/lib/msg-icons";
import { QUOTE, parseMsg, gradientCss, SHADOW_CSS, MSG_SIZE_MIN, MSG_SIZE_MAX, type MsgNode } from "@/lib/msg-format";

export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string));
/** ข้อความซ่อน (Discord กดดู) */
export const SP_CLS = "rounded px-0.5 bg-slate-700 text-slate-100";
export const CODE_CLS = "px-1 rounded bg-slate-100 text-slate-800 font-mono text-[0.92em]";
export const gradStyle = (a: string) => `background-image:${gradientCss(a)};-webkit-background-clip:text;background-clip:text;color:transparent`;

/** ไอคอนเป็น HTML (วางในช่องพิมพ์ — แก้ไม่ได้ เลื่อนเคอร์เซอร์ข้ามได้) */
export function iconHtml(key: string): string {
  const d = msgIconPaths(key) ?? [];
  return `<span data-i="${esc(key)}" contenteditable="false" title="${esc(msgIconLabel(key))}" class="inline-flex align-[-0.15em] text-slate-500 mx-px"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="1.05em" height="1.05em" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${d.map((p) => `<path d="${esc(p)}"/>`).join("")}</svg></span>`;
}
function nodesHtml(nodes: MsgNode[]): string {
  return nodes.map((n) => {
    if (n.k === "text") return esc(n.v);
    if (n.k === "icon") return isMsgIcon(n.key) ? iconHtml(n.key) : esc(`{i:${n.key}}`);
    if (n.k === "time") return esc(`{t:${n.style}:${n.unix}}`);
    if (n.k === "mention") return esc(`{@u:${n.id}|${n.name}}`);
    const inner = nodesHtml(n.c);
    switch (n.k) {
      case "b": return `<b>${inner}</b>`;
      case "it": return `<i>${inner}</i>`;
      case "u": return `<u>${inner}</u>`;
      case "s": return `<s>${inner}</s>`;
      case "code": return `<code class="${CODE_CLS}">${inner}</code>`;
      case "c": return `<span style="color:${n.a}">${inner}</span>`;
      case "h": return `<span style="background-color:${n.a}">${inner}</span>`;
      case "z": return `<span style="font-size:${n.a}px">${inner}</span>`;
      case "l": return `<span data-l="1" style="font-weight:300">${inner}</span>`;
      case "g": return `<span data-g="${n.a}" style="${gradStyle(n.a ?? "")}">${inner}</span>`;
      case "sh": return `<span data-sh="1" style="text-shadow:${SHADOW_CSS}">${inner}</span>`;
      case "sp": return `<span data-sp="1" class="${SP_CLS}">${inner}</span>`;
    }
    return inner;
  }).join("");
}
/** ข้อความที่เก็บ → HTML ในช่องพิมพ์ */
export function toEditHtml(v: string): string {
  const html = parseMsg(v).map((l) => (l.kind === "divider" ? esc(DIVIDER_LINE) : (l.quote ? esc(QUOTE) : "") + nodesHtml(l.nodes))).join("<br>");
  return html + (v.endsWith("\n") ? "<br>" : "");
}

/** สีจาก CSS (rgb()/#hex) → #rrggbb · โปร่งใส = null */
export function hexOf(c: string | null | undefined): string | null {
  if (!c) return null;
  const s = c.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(s)) return s;
  if (/^#[0-9a-f]{3}$/.test(s)) return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
  const m = /^rgba?\((\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+))?\)$/.exec(s);
  if (!m || (m[4] !== undefined && Number(m[4]) === 0)) return null;
  return "#" + [m[1], m[2], m[3]].map((x) => Math.min(255, Number(x)).toString(16).padStart(2, "0")).join("");
}
export const pxOf = (s: string | null | undefined): number | null => { const m = /^([\d.]+)px$/.exec(s ?? ""); return m ? Math.min(MSG_SIZE_MAX, Math.max(MSG_SIZE_MIN, Math.round(Number(m[1])))) : null; };
const isBoldW = (w: string) => w === "bold" || w === "bolder" || Number(w) >= 600;

/** เครื่องหมายของ 1 ธาตุในช่องพิมพ์ (นอก → ใน) */
function marksOf(n: HTMLElement): [string, string][] {
  const tag = n.tagName, st = n.style;
  const out: [string, string][] = [];
  const size = pxOf(st.fontSize); if (size) out.push([`{z:${size}}`, "{/z}"]);
  const grad = n.dataset.g;
  const color = grad ? null : hexOf(st.color || (tag === "FONT" ? n.getAttribute("color") : null)); if (color) out.push([`{c:${color}}`, "{/c}"]);
  const bg = grad ? null : hexOf(st.backgroundColor); if (bg) out.push([`{h:${bg}}`, "{/h}"]);
  if (grad && /^#[0-9a-f]{6}-#[0-9a-f]{6}$/.test(grad)) out.push([`{g:${grad}}`, "{/g}"]);
  const bold = tag === "B" || tag === "STRONG" || isBoldW(st.fontWeight);
  if (!bold && (n.dataset.l || st.fontWeight === "300")) out.push(["{l}", "{/l}"]);
  if (n.dataset.sh) out.push(["{sh}", "{/sh}"]);
  if (n.dataset.sp) out.push(["||", "||"]);
  if (bold) out.push(["**", "**"]);
  const deco = `${st.textDecorationLine || ""} ${st.textDecoration || ""}`;
  if (tag === "I" || tag === "EM" || st.fontStyle === "italic") out.push(["*", "*"]);
  if (tag === "U" || deco.includes("underline")) out.push(["__", "__"]);
  if (tag === "S" || tag === "STRIKE" || tag === "DEL" || deco.includes("line-through")) out.push(["~~", "~~"]);
  return out;
}
/** HTML ในช่องพิมพ์ → ข้อความที่เก็บ */
export function fromEditDom(root: HTMLElement): string {
  const kids = (n: Node): string => {
    let s = "";
    n.childNodes.forEach((c) => {
      const block = c instanceof HTMLElement && (c.tagName === "DIV" || c.tagName === "P");
      if (block && s && !s.endsWith("\n")) s += "\n";
      s += ser(c);
    });
    return s;
  };
  const ser = (n: Node): string => {
    if (n.nodeType === 3) return (n.textContent ?? "").replace(/ /g, " ");
    if (!(n instanceof HTMLElement)) return "";
    if (n.dataset.i) return `{i:${n.dataset.i}}`;
    if (n.tagName === "BR") return "\n";
    if (n.tagName === "CODE") { const v = (n.textContent ?? "").replace(/`/g, "ˋ").replace(/ /g, " "); return v.trim() ? "`" + v + "`" : v; }
    const inner = kids(n);
    if (!inner.replace(/\n/g, "").trim()) return inner;
    const m = marksOf(n);
    // ขึ้นบรรทัดใหม่ข้างใน = เครื่องหมายต้องปิด/เปิดทุกบรรทัด (เครื่องหมายไม่ข้ามบรรทัด)
    return inner.split("\n").map((ln) => (ln.trim() ? m.map((x) => x[0]).join("") + ln + m.map((x) => x[1]).reverse().join("") : ln)).join("\n");
  };
  let out = kids(root);
  if (root.lastChild?.nodeName === "BR") out = out.replace(/\n$/, "");
  return out.replace(/\*\*\*\*/g, "").replace(/~~~~/g, "").replace(/(?<!_)____(?!_)/g, "");
}

export type Prop = "color" | "highlight" | "size" | "light" | "grad" | "shadow" | "spoiler";
export const hasProp = (el: HTMLElement, p: Prop) =>
  p === "color" ? !el.dataset.g && !!(el.style.color || el.getAttribute("color")) : p === "highlight" ? !el.dataset.g && !!el.style.backgroundColor
    : p === "size" ? !!el.style.fontSize : p === "light" ? !!el.dataset.l : p === "grad" ? !!el.dataset.g : p === "spoiler" ? !!el.dataset.sp : !!el.dataset.sh;
export const stripProp = (el: HTMLElement, p: Prop) => {
  if (p === "color") { if (!el.dataset.g) el.style.color = ""; el.removeAttribute("color"); }
  if (p === "highlight" && !el.dataset.g) el.style.backgroundColor = "";
  if (p === "size") el.style.fontSize = "";
  if (p === "light") { delete el.dataset.l; if (el.style.fontWeight === "300") el.style.fontWeight = ""; }
  if (p === "grad" && el.dataset.g) { delete el.dataset.g; el.style.backgroundImage = ""; el.style.color = ""; el.style.removeProperty("-webkit-background-clip"); el.style.removeProperty("background-clip"); }
  if (p === "shadow") { delete el.dataset.sh; el.style.textShadow = ""; }
  if (p === "spoiler" && el.dataset.sp) { delete el.dataset.sp; el.className = ""; }
};

