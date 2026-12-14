"use client";
/**
 * ✍️ ช่องพิมพ์ข้อความแจ้งเตือนที่มีไอคอนจริง (ของกลาง · เจ้าของเลือก 2026-12-13 ข้อ A · B · Tab เติมตัวอย่าง)
 *   ค่าเก็บเป็นข้อความล้วน: ไอคอน = "{i:key}" · **ตัวหนา** · บรรทัด "---" = เส้นคั่น · "• " = หัวข้อย่อย · ตัวแปร "{เลขที่}"
 *   2026-12-14 รอบ 1 (ข้อ 1 · 2 · 18 · 23): แถบแต่งตัวอักษรกลาง TextStyleControl — หนา/เอียง/ขีด/บาง · ขนาด · สี · ไฮไลต์ · ฟอนต์ทั้งข้อความ
 *     + กล่องก๊อป (`ข้อความ`) + ตัวอักษรพิเศษ (ไล่สี · เงา) · กติกาเครื่องหมาย/ช่องทางไหนทำอะไรได้ = lib/msg-format
 *     channel = ช่องทางที่กำลังแก้ → ปุ่มที่ช่องทางนั้นแสดงไม่ได้จะจาง + บอกเหตุผล (CHANNEL_CAPS)
 *   บนจอเห็นไอคอนจริง (ไม่ใช่โค้ด) · แถบเครื่องมือ: แทรกไอคอน (หมวด + ใช้ล่าสุด + ค้นทั้งคลัง) · เส้นคั่น · หัวข้อย่อย · แทรกค่าจากเอกสาร
 *   ช่องว่าง + มีตัวอย่าง → Tab ใส่ตัวอย่าง (ของกลาง components/form/tab-fill) · Ctrl+Z ย้อนได้ (ทุกการแทรกใช้คำสั่งแก้ข้อความของเบราว์เซอร์)
 *   IconText = วาดข้อความแบบเดียวกันเพื่อดูตัวอย่าง (caps = แสดงเฉพาะที่ช่องทางนั้นทำได้)
 */
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Icon } from "@/components/icon";
import { Popover } from "@/components/popover";
import { TextStyleControl } from "@/components/text-style-control";
import { useT } from "@/components/i18n";
import { useTabFill, TabFillHint } from "@/components/form/tab-fill";
import { loadRecent, pushRecent, RECENT_KEYS } from "@/lib/recent-picks";
import { MSG_ICON_SETS, isMsgIcon, msgIconLabel, searchMsgIcons } from "@/lib/msg-icons";
import { DIVIDER, parseMsg, gradientCss, MSG_GRADIENTS, SHADOW_CSS, discordSizePrefix, timeText, QUOTE, capNote, msgFont, msgFontHref, msgFontOptions, type MsgNode, type MsgFeature, type MsgCap, type MsgChannelKey } from "@/lib/msg-format";
import type { TextStyle, TextStyleFeature } from "@/lib/text-style";
import { esc, SP_CLS, CODE_CLS, gradStyle, iconHtml, toEditHtml, fromEditDom, hexOf, pxOf, hasProp, stripProp, type Prop } from "./edit-dom";
export { iconHtml, toEditHtml, fromEditDom } from "./edit-dom";

// ── แปลงข้อความ ↔ ช่องพิมพ์ = ./edit-dom (pure DOM ไม่มี React · ทดสอบในเบราว์เซอร์ได้) ──

// ── วาดบนจอ ──
type Caps = Partial<Record<MsgFeature, MsgCap>> | "all";
const can = (caps: Caps, f: MsgFeature) => caps === "all" || !!caps[f];
function renderNodes(nodes: MsgNode[], caps: Caps, key = ""): ReactNode[] {
  return nodes.map((n, i) => {
    const k = `${key}${i}`;
    if (n.k === "text") return <Fragment key={k}>{n.v}</Fragment>;
    if (n.k === "icon") return isMsgIcon(n.key) ? <Icon key={k} value={`i:${n.key}`} size="1.05em" className="inline align-[-0.15em] opacity-70" /> : <Fragment key={k}>{`{i:${n.key}}`}</Fragment>;
    if (n.k === "time") return can(caps, "time") ? <span key={k} className="rounded px-1 bg-slate-500/15" title={timeText(n.unix, "F")}>{timeText(n.unix, n.style)}</span> : <Fragment key={k}>{timeText(n.unix, n.style)}</Fragment>;
    if (n.k === "mention") return can(caps, "mention") ? <span key={k} className="rounded px-0.5 bg-indigo-500/20 text-indigo-600 font-medium">@{n.name}</span> : <Fragment key={k}>@{n.name}</Fragment>;
    const kids = renderNodes(n.c, caps, `${k}.`);
    const span = (f: MsgFeature, style: CSSProperties) => (can(caps, f) ? <span key={k} style={style}>{kids}</span> : <Fragment key={k}>{kids}</Fragment>);
    switch (n.k) {
      case "b": return can(caps, "bold") ? <b key={k}>{kids}</b> : <Fragment key={k}>{kids}</Fragment>;
      case "it": return can(caps, "italic") ? <i key={k}>{kids}</i> : <Fragment key={k}>{kids}</Fragment>;
      case "u": return can(caps, "underline") ? <u key={k}>{kids}</u> : <Fragment key={k}>{kids}</Fragment>;
      case "s": return can(caps, "strike") ? <s key={k}>{kids}</s> : <Fragment key={k}>{kids}</Fragment>;
      case "code": return can(caps, "code") ? <code key={k} className={CODE_CLS}>{kids}</code> : <Fragment key={k}>{kids}</Fragment>;
      case "c": return span("color", { color: n.a });
      case "h": return span("highlight", { backgroundColor: n.a, borderRadius: 3, padding: "0 2px" });
      case "z": return caps === "all" || caps.size === true ? span("size", { fontSize: `${n.a}px` }) : <Fragment key={k}>{kids}</Fragment>;
      case "l": return span("light", { fontWeight: 300 });
      case "g": return span("special", { backgroundImage: gradientCss(n.a ?? ""), WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" });
      case "sh": return span("special", { textShadow: SHADOW_CSS });
      case "sp": return can(caps, "spoiler") ? <span key={k} className={`${SP_CLS} cursor-help`} title="ซ่อนไว้ · กดดู / hidden · click to reveal">{kids}</span> : <Fragment key={k}>{kids}</Fragment>;
    }
    return <Fragment key={k}>{kids}</Fragment>;
  });
}
const DISCORD_LINE: Record<string, string> = { "# ": "text-[20px] font-bold", "## ": "text-[17px] font-bold", "### ": "text-[15px] font-bold", "-# ": "text-[11px] text-[#949ba4]" };

/** ข้อความแบบเดียวกับที่เก็บ → วาดบนจอ (ไอคอนจริง · เครื่องหมายตาม caps · ไม่ส่ง caps = แสดงทุกอย่าง) */
export function IconText({ text, className = "", caps = "all", font }: { text: string; className?: string; caps?: Caps; font?: string | null }) {
  const lines = parseMsg(text);
  useMsgFontLink(font);
  const fam = font && can(caps, "font") ? msgFont(font)?.css : undefined;
  return (
    <div className={`whitespace-pre-wrap break-words ${className}`} style={fam ? { fontFamily: fam } : undefined}>
      {lines.map((l, li) => {
        if (l.kind === "divider") return <hr key={li} className="my-1 border-current opacity-30" />;
        const real = l.nodes.filter((n) => !(n.k === "text" && !n.v.trim()));
        // Discord: ทั้งบรรทัดขนาดเดียว → หัวข้อ/ตัวเล็ก
        if (caps !== "all" && caps.size === "partial" && real.length === 1 && real[0].k === "z") {
          const p = discordSizePrefix(Number(real[0].a));
          if (p) return <div key={li} className={DISCORD_LINE[p]}>{renderNodes(real[0].c, caps, `${li}-`)}</div>;
        }
        if (l.quote && can(caps, "quote")) return <div key={li} className="border-l-4 border-slate-400/60 pl-2">{renderNodes(l.nodes, caps, `${li}-`)}</div>;
        return <Fragment key={li}>{l.quote ? "│ " : null}{renderNodes(l.nodes, caps, `${li}-`)}{li < lines.length - 1 ? "\n" : null}</Fragment>;
      })}
    </div>
  );
}

/** โหลดฟอนต์ของข้อความ (Google Fonts) ครั้งเดียวต่อฟอนต์ */
export function useMsgFontLink(font: string | null | undefined) {
  useEffect(() => {
    const href = msgFontHref(font);
    if (!href || typeof document === "undefined" || document.querySelector(`link[data-msg-font="${CSS.escape(href)}"]`)) return;
    const el = document.createElement("link");
    el.rel = "stylesheet"; el.href = href; el.dataset.msgFont = href;
    document.head.appendChild(el);
  }, [font]);
}

/** แผงแทรกไอคอน: ใช้ล่าสุด · 7 หมวด (~60 ตัว) · ค้นทั้งคลังไอคอนกลาง */
export function MsgIconPanel({ onPick }: { onPick: (key: string) => void }) {
  const t = useT();
  const [q, setQ] = useState("");
  const [tab, setTab] = useState<string>("recent");
  const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => { const r = loadRecent<{ id: string }>(RECENT_KEYS.msgIcons).map((x) => x.id).filter(isMsgIcon); setRecent(r); if (!r.length) setTab(MSG_ICON_SETS[0].key); }, []);
  const list = q.trim() ? searchMsgIcons(q) : tab === "recent" ? recent : MSG_ICON_SETS.find((s) => s.key === tab)?.icons ?? [];
  const pick = (k: string) => { setRecent(pushRecent(RECENT_KEYS.msgIcons, { id: k }, 16).map((x) => x.id)); onPick(k); };
  return (
    <div className="w-[300px] max-w-[86vw] space-y-2">
      <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นไอคอนทั้งหมด… (เช่น เงิน, รถ, ลูกค้า)", "Search all icons… (e.g. money, truck)")} className="w-full h-8 px-2 rounded-lg border border-slate-200 text-[12.5px]" />
      {!q.trim() && (
        <div className="flex flex-wrap gap-1">
          {recent.length > 0 && <button type="button" onClick={() => setTab("recent")} className={`h-6 px-2 rounded-full text-[11.5px] ${tab === "recent" ? "bg-slate-800 text-white" : "bg-slate-100"}`}>{t("ใช้ล่าสุด", "Recent")}</button>}
          {MSG_ICON_SETS.map((s) => <button key={s.key} type="button" onClick={() => setTab(s.key)} className={`h-6 px-2 rounded-full text-[11.5px] ${tab === s.key ? "bg-slate-800 text-white" : "bg-slate-100"}`}>{t(s.th, s.en)}</button>)}
        </div>
      )}
      <div className="grid grid-cols-8 gap-1 max-h-[220px] overflow-auto">
        {list.map((k) => <button key={k} type="button" title={msgIconLabel(k)} onClick={() => pick(k)} className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-slate-600 hover:bg-amber-100"><Icon value={`i:${k}`} size={17} /></button>)}
        {!list.length && <div className="col-span-8 py-4 text-center text-slate-400 text-[12px]">{t("ไม่พบไอคอน", "No icons found")}</div>}
      </div>
      <div className="text-[10.5px] text-slate-400">{t("ใน Discord จะเห็นไอคอนเส้นสีเทาแบบนี้ · LINE/อีเมลจะเปลี่ยนเป็นอีโมจิที่ความหมายเดียวกัน", "Discord shows these grey line icons · LINE/email get a matching emoji")}</div>
    </div>
  );
}

export type IconTextBoxProps = {
  value: string; onChange: (v: string) => void;
  /** ตัวอย่างที่ Tab ใส่ได้ (ข้อความที่ระบบเติมให้) */
  example?: string | null;
  placeholder?: string;
  /** บรรทัดเดียว (หัวข้อ) — Enter ไม่ขึ้นบรรทัดใหม่ · ไม่มีปุ่มเส้นคั่น/หัวข้อย่อย */
  single?: boolean;
  /** ตัวแปรจากเอกสาร ({เลขที่} ฯลฯ) */
  vars?: { key: string; th: string; en: string }[];
  /** ปิดปุ่มแต่งตัวอักษร (ช่องที่ไม่รองรับ เช่น หัวการ์ด Discord) */
  noBold?: boolean;
  minRows?: number;
  ariaLabel?: string;
  /** ช่องทางที่กำลังแก้ → ปุ่มที่ช่องทางนี้แสดงไม่ได้จะจาง + บอกเหตุผล */
  channel?: MsgChannelKey;
  /** ฟอนต์ทั้งข้อความ (ค่าจาก lib/msg-format) · ส่ง onFont = มีปุ่มฟอนต์ */
  font?: string | null;
  onFont?: (v: string | undefined) => void;
};

const FEATURE_OF: Partial<Record<TextStyleFeature, MsgFeature>> = { bold: "bold", italic: "italic", underline: "underline", strike: "strike", size: "size", color: "color", highlight: "highlight", light: "light", font: "font" };
export function IconTextBox({ value, onChange, example, placeholder, single, vars = [], noBold, minRows = 3, ariaLabel, channel, font, onFont }: IconTextBoxProps) {
  const t = useT();
  const ref = useRef<HTMLDivElement | null>(null);
  const last = useRef<string | null>(null);
  const range = useRef<Range | null>(null);
  const [sel, setSel] = useState<TextStyle>({});
  const [hint, setHint] = useState<string | null>(null);
  useMsgFontLink(font);
  useEffect(() => {
    const el = ref.current;
    if (!el || value === last.current) return;
    el.innerHTML = toEditHtml(value);
    last.current = value;
  }, [value]);
  const emit = useCallback(() => {
    const el = ref.current; if (!el) return;
    let v = fromEditDom(el);
    if (single) v = v.replace(/\n+/g, " ");
    last.current = v;
    onChange(v);
  }, [onChange, single]);
  /** สไตล์ตรงเคอร์เซอร์ → โชว์บนแถบ */
  const readSel = useCallback(() => {
    const root = ref.current, s = window.getSelection();
    if (!root || !s?.rangeCount || !root.contains(s.anchorNode)) return;
    const q = (c: string) => { try { return document.queryCommandState(c); } catch { return false; } };
    const out: TextStyle = { bold: q("bold"), italic: q("italic"), underline: q("underline"), strike: q("strikeThrough") };
    let n: Node | null = s.anchorNode;
    while (n && n !== root) {
      if (n instanceof HTMLElement) {
        if (!out.color && !n.dataset.g) { const c = hexOf(n.style.color || (n.tagName === "FONT" ? n.getAttribute("color") : null)); if (c) out.color = c; }
        if (!out.highlight && !n.dataset.g) { const h = hexOf(n.style.backgroundColor); if (h) out.highlight = h; }
        if (out.size == null) { const z = pxOf(n.style.fontSize); if (z) out.size = z; }
        if (n.dataset.l) out.light = true;
      }
      n = n.parentNode;
    }
    setSel(out);
  }, []);
  const saveRange = () => { const s = window.getSelection(); if (s?.rangeCount && ref.current?.contains(s.anchorNode)) range.current = s.getRangeAt(0).cloneRange(); readSel(); };
  const restore = () => {
    const el = ref.current; if (!el) return;
    el.focus();
    const s = window.getSelection();
    if (!s) return;
    s.removeAllRanges();
    if (range.current && el.contains(range.current.startContainer)) s.addRange(range.current);
    else { const r = document.createRange(); r.selectNodeContents(el); r.collapse(false); s.addRange(r); }
  };
  const run = (fn: () => void) => { restore(); fn(); emit(); saveRange(); };
  const insertIcon = (k: string) => run(() => document.execCommand("insertHTML", false, iconHtml(k) + "&nbsp;"));
  const insertText = (s: string) => run(() => document.execCommand("insertText", false, s));
  const needSel = () => { setHint(t("เลือก (ลาก) ข้อความที่จะแต่งก่อน", "Select the text to style first")); setTimeout(() => setHint(null), 2500); };

  /** ห่อข้อความที่เลือกด้วยสไตล์ (ลบสไตล์ชนิดเดียวกันข้างในก่อน) · open = null → เอาสไตล์ออก */
  const wrap = (p: Prop, open: string | null) => {
    restore();
    const s = window.getSelection(), root = ref.current;
    if (!s?.rangeCount || s.isCollapsed || !root) { needSel(); return; }
    const r = s.getRangeAt(0);
    // เลือกครบทั้งก้อนที่มีสไตล์นี้อยู่แล้ว → แทนทั้งก้อน (เอาออกได้จริง)
    let a: Node | null = r.commonAncestorContainer;
    while (a && a !== root) { if (a instanceof HTMLElement && hasProp(a, p) && (a.textContent ?? "") === r.toString()) r.selectNode(a); a = a.parentNode; }
    const box = document.createElement("div");
    box.appendChild(r.cloneContents());
    box.querySelectorAll<HTMLElement>("*").forEach((el) => stripProp(el, p));
    const inner = box.innerHTML;
    s.removeAllRanges(); s.addRange(r);
    document.execCommand("insertHTML", false, open ? `${open}${inner}</span>` : inner);
    emit(); saveRange();
  };
  const toggleCode = () => {
    restore();
    const s = window.getSelection(), root = ref.current;
    if (!s?.rangeCount || !root) return;
    let n: Node | null = s.anchorNode;
    while (n && n !== root && !(n instanceof HTMLElement && n.tagName === "CODE")) n = n.parentNode;
    if (n && n !== root) { const r = document.createRange(); r.selectNode(n); s.removeAllRanges(); s.addRange(r); document.execCommand("insertText", false, n.textContent ?? ""); emit(); saveRange(); return; }
    if (s.isCollapsed) { needSel(); return; }
    document.execCommand("insertHTML", false, `<code class="${CODE_CLS}">${esc(s.toString().replace(/\n/g, " "))}</code>&nbsp;`);
    emit(); saveRange();
  };
  /** ซ่อนข้อความ: เลือกแล้วกด = ซ่อน · เคอร์เซอร์อยู่ในข้อความที่ซ่อน = เอาออก (เก็บตัวอักษรไว้) */
  const toggleSpoiler = () => {
    restore();
    const s = window.getSelection(), root = ref.current;
    if (!s?.rangeCount || !root) return;
    let n: Node | null = s.anchorNode;
    while (n && n !== root && !(n instanceof HTMLElement && n.dataset.sp)) n = n.parentNode;
    if (n && n !== root) { const r = document.createRange(); r.selectNode(n); s.removeAllRanges(); s.addRange(r); document.execCommand("insertText", false, n.textContent ?? ""); emit(); saveRange(); return; }
    wrap("spoiler", `<span data-sp="1" class="${SP_CLS}">`);
  };
  const applyStyle = (next: TextStyle) => {
    if ((next.font ?? "") !== (font ?? "")) { onFont?.(next.font || undefined); return; }
    const cmd: [keyof TextStyle, string][] = [["bold", "bold"], ["italic", "italic"], ["underline", "underline"], ["strike", "strikeThrough"]];
    for (const [k, c] of cmd) if (!!next[k] !== !!sel[k]) {
      restore();
      if (window.getSelection()?.isCollapsed) { needSel(); return; }
      document.execCommand("styleWithCSS", false, "false"); document.execCommand(c); emit(); saveRange(); return;
    }
    if (!!next.light !== !!sel.light) return wrap("light", next.light ? `<span data-l="1" style="font-weight:300">` : null);
    if (next.color !== sel.color) return wrap("color", next.color ? `<span style="color:${next.color}">` : null);
    if (next.highlight !== sel.highlight) return wrap("highlight", next.highlight ? `<span style="background-color:${next.highlight}">` : null);
    if (next.size !== sel.size) return wrap("size", next.size ? `<span style="font-size:${next.size}px">` : null);
  };

  const fill = useCallback((el: HTMLElement | HTMLInputElement | HTMLTextAreaElement, ex: string) => {
    el.focus();
    const s = window.getSelection();
    if (s) { const r = document.createRange(); r.selectNodeContents(el); s.removeAllRanges(); s.addRange(r); }
    document.execCommand("insertHTML", false, toEditHtml(single ? ex.replace(/\n+/g, " ") : ex));
    emit();
  }, [emit, single]);
  const tf = useTabFill({
    value, example, fill,
    onKeyDown: (e) => {
      if (e.key === "Enter") { e.preventDefault(); if (!single) { document.execCommand("insertLineBreak"); emit(); } return; }
      if ((e.ctrlKey || e.metaKey) && !noBold) {
        const k = e.key.toLowerCase();
        const c = k === "b" || k === "ิ" ? "bold" : k === "i" || k === "ร" ? "italic" : k === "u" || k === "ี" ? "underline" : null;
        if (c) { e.preventDefault(); document.execCommand("styleWithCSS", false, "false"); document.execCommand(c); emit(); readSel(); }
      }
    },
    onBlur: () => saveRange(),
  });
  const btn = "h-7 min-w-7 px-1.5 inline-flex items-center justify-center gap-1 rounded-md text-slate-600 hover:bg-slate-100 text-[11.5px]";
  const varList = useMemo(() => vars.slice(0, 80), [vars]);
  const notes = useMemo(() => {
    if (!channel) return undefined;
    const out: Partial<Record<TextStyleFeature, string>> = {};
    for (const [f, m] of Object.entries(FEATURE_OF) as [TextStyleFeature, MsgFeature][]) { const n = capNote(channel, m, t); if (n) out[f] = n; }
    return out;
  }, [channel, t]);
  const codeNote = channel ? capNote(channel, "code", t) : null;
  const specialNote = channel ? capNote(channel, "special", t) : null;
  const spoilerNote = channel ? capNote(channel, "spoiler", t) : null;
  const quoteNote = channel ? capNote(channel, "quote", t) : null;
  const fonts = useMemo(() => onFont ? [{ value: "", label: t("ฟอนต์ของระบบ", "System font") }, ...msgFontOptions().map((o) => ({ value: o.value, label: o.label.replace("(โมโน)", t("(โมโน)", "(mono)")), css: o.css }))] : undefined, [onFont, t]);
  const fontCss = msgFont(font)?.css;
  return (
    <div className="rounded-lg border border-slate-200 bg-white focus-within:ring-2 focus-within:ring-amber-300">
      <div className="flex flex-wrap items-center gap-0.5 px-1 py-1 border-b border-slate-100" onMouseDown={(e) => { if ((e.target as HTMLElement).closest("button")) e.preventDefault(); }}>
        <Popover panelClassName="p-2" trigger={(toggle) => <button type="button" onClick={() => { saveRange(); toggle(); }} className={btn} title={t("แทรกไอคอน", "Insert icon")}><Icon value="i:mood-smile" size={14} />{t("ไอคอน", "Icon")}</button>}>
          {(close) => <MsgIconPanel onPick={(k) => { close(); requestAnimationFrame(() => insertIcon(k)); }} />}
        </Popover>
        {!noBold && (
          <TextStyleControl value={{ ...sel, font: font ?? "" }} onChange={applyStyle} fonts={fonts} defaults={{ size: 13 }} hide={{ align: true, list: true }} optIn={["light"]} notes={notes} />
        )}
        {!noBold && (
          <button type="button" onClick={toggleCode} className={`${btn} ${codeNote ? "opacity-60" : ""}`} title={codeNote ?? t("กล่องก๊อป (คัดลอกง่าย) — เลือกข้อความแล้วกด · กดในกล่อง = เอาออก", "Copy box — select text then click · click inside = remove")}><Icon value="i:copy" size={14} /></button>
        )}
        {!noBold && (
          <Popover panelClassName="p-2 w-[230px]" trigger={(toggle) => <button type="button" onClick={() => { saveRange(); toggle(); }} className={`${btn} ${specialNote ? "opacity-60" : ""}`} title={t("ตัวอักษรพิเศษ (ไล่สี · เงา)", "Special text (gradient · shadow)")}><Icon value="i:sparkles" size={14} /></button>}>
            {(close) => (
              <div className="space-y-2 text-[12px]">
                <div className="text-slate-500">{t("ไล่สี", "Gradient")}</div>
                <div className="grid grid-cols-2 gap-1">
                  {MSG_GRADIENTS.map((g) => <button key={g.a} type="button" onClick={() => { close(); requestAnimationFrame(() => wrap("grad", `<span data-g="${g.a}-${g.b}" style="${gradStyle(`${g.a}-${g.b}`)}">`)); }}
                    className="h-7 rounded-md border border-slate-200 font-semibold"><span style={{ backgroundImage: gradientCss(`${g.a}-${g.b}`), WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" }}>{t(g.th, g.en)}</span></button>)}
                </div>
                <div className="flex gap-1">
                  <button type="button" onClick={() => { close(); requestAnimationFrame(() => wrap("shadow", `<span data-sh="1" style="text-shadow:${SHADOW_CSS}">`)); }} className="h-7 flex-1 rounded-md border border-slate-200" style={{ textShadow: SHADOW_CSS }}>{t("เงา", "Shadow")}</button>
                  <button type="button" onClick={() => { close(); requestAnimationFrame(() => { wrap("grad", null); wrap("shadow", null); }); }} className="h-7 flex-1 rounded-md border border-slate-200 text-slate-500">{t("เอาออก", "Remove")}</button>
                </div>
                {specialNote && <div className="text-[11px] leading-snug text-amber-700">{specialNote}</div>}
              </div>
            )}
          </Popover>
        )}
        {!single && <button type="button" onClick={() => run(() => { document.execCommand("insertLineBreak"); document.execCommand("insertText", false, DIVIDER); document.execCommand("insertLineBreak"); })} className={btn} title={t("เส้นคั่น", "Divider")}><Icon value="i:minus" size={14} /></button>}
        {!single && <button type="button" onClick={() => insertText("• ")} className={btn} title={t("หัวข้อย่อย", "Bullet")}><Icon value="i:list" size={14} /></button>}
        {!noBold && <button type="button" onClick={toggleSpoiler} className={`${btn} ${spoilerNote ? "opacity-60" : ""}`} title={spoilerNote ?? t("ซ่อนข้อความ (Discord กดดู) — เลือกข้อความแล้วกด · กดในข้อความที่ซ่อน = เอาออก", "Hide text (click to reveal in Discord) — select text then click · click inside = remove")}><Icon value="i:eye-off" size={14} /></button>}
        {!single && <button type="button" onClick={() => insertText(QUOTE)} className={`${btn} ${quoteNote ? "opacity-60" : ""}`} title={quoteNote ?? t("กรอบอ้างอิง — วางเคอร์เซอร์ต้นบรรทัดแล้วกด", "Quote — put the cursor at the line start then click")}><Icon value="i:indent-increase" size={14} /></button>}
        {varList.length > 0 && (
          <Popover panelClassName="p-1.5 w-[240px] max-h-[260px] overflow-auto" trigger={(toggle) => <button type="button" onClick={() => { saveRange(); toggle(); }} className={btn} title={t("แทรกค่าจากเอกสาร", "Insert a value from the document")}><Icon value="i:database" size={14} />{t("ค่าจากเอกสาร", "Doc value")}</button>}>
            {(close) => <div className="grid gap-0.5">{varList.map((v) => <button key={v.key} type="button" onClick={() => { close(); requestAnimationFrame(() => insertText(`{${v.key}}`)); }} className="text-left px-2 py-1 rounded-md hover:bg-amber-50 text-[12px]"><span className="text-slate-800">{t(v.th, v.en)}</span> <span className="text-slate-400">{`{${v.key}}`}</span></button>)}</div>}
          </Popover>
        )}
        {hint && <span className="text-[11px] text-amber-700 px-1">{hint}</span>}
      </div>
      <div className="relative" style={fontCss ? { fontFamily: fontCss } : undefined}>
        <div ref={ref} role="textbox" aria-label={ariaLabel} aria-multiline={!single} contentEditable suppressContentEditableWarning
          data-placeholder={example ? "" : placeholder ?? ""}
          onInput={emit} onKeyUp={saveRange} onMouseUp={saveRange}
          onPaste={(e) => { e.preventDefault(); const txt = e.clipboardData.getData("text/plain"); document.execCommand("insertText", false, single ? txt.replace(/\s*\n\s*/g, " ") : txt); emit(); }}
          {...tf.bind}
          className="px-2.5 py-2 text-[13px] leading-relaxed outline-none whitespace-pre-wrap break-words [&_[data-l]]:font-light empty:before:content-[attr(data-placeholder)] empty:before:text-slate-400"
          style={{ minHeight: single ? undefined : `${minRows * 1.6}em` }} />
        {!value && example ? <IconText text={example} className="pointer-events-none absolute inset-0 px-2.5 py-2 text-[13px] leading-relaxed text-slate-400 overflow-hidden" /> : null}
        <TabFillHint {...tf.hint} />
      </div>
    </div>
  );
}
