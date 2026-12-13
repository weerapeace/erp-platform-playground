"use client";
/**
 * ✍️ ช่องพิมพ์ข้อความแจ้งเตือนที่มีไอคอนจริง (ของกลาง · เจ้าของเลือก 2026-12-13 ข้อ A · B · Tab เติมตัวอย่าง)
 *   ค่าเก็บเป็นข้อความล้วน: ไอคอน = "{i:key}" · **ตัวหนา** · บรรทัด "---" = เส้นคั่น · "• " = หัวข้อย่อย · ตัวแปร "{เลขที่}"
 *   บนจอเห็นไอคอนจริง (ไม่ใช่โค้ด) · แถบเครื่องมือ: แทรกไอคอน (หมวด + ใช้ล่าสุด + ค้นทั้งคลัง) · ตัวหนา · เส้นคั่น · หัวข้อย่อย · แทรกค่าจากเอกสาร
 *   ช่องว่าง + มีตัวอย่าง → Tab ใส่ตัวอย่าง (ของกลาง components/form/tab-fill) · Ctrl+Z ย้อนได้ (ทุกการแทรกใช้คำสั่งแก้ข้อความของเบราว์เซอร์)
 *   IconText = วาดข้อความแบบเดียวกันเพื่อดูตัวอย่าง (ไอคอนจริง · ตัวหนา · เส้นคั่น)
 */
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/icon";
import { Popover } from "@/components/popover";
import { useT } from "@/components/i18n";
import { useTabFill, TabFillHint } from "@/components/form/tab-fill";
import { loadRecent, pushRecent, RECENT_KEYS } from "@/lib/recent-picks";
import { MSG_ICON_SETS, ICON_TOKEN_RE, DIVIDER_LINE, isMsgIcon, msgIconPaths, msgIconLabel, searchMsgIcons } from "@/lib/msg-icons";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string));
/** ไอคอนเป็น HTML (วางในช่องพิมพ์ — แก้ไม่ได้ เลื่อนเคอร์เซอร์ข้ามได้) */
export function iconHtml(key: string): string {
  const d = msgIconPaths(key) ?? [];
  return `<span data-i="${esc(key)}" contenteditable="false" title="${esc(msgIconLabel(key))}" class="inline-flex align-[-0.15em] text-slate-500 mx-px"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="1.05em" height="1.05em" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${d.map((p) => `<path d="${esc(p)}"/>`).join("")}</svg></span>`;
}
/** ข้อความที่เก็บ → HTML ในช่องพิมพ์ */
export function toEditHtml(v: string): string {
  const parts = v.split("\n").map((line) => esc(line)
    .replace(/\*\*([^*\n]+)\*\*/g, "<b>$1</b>")
    .replace(ICON_TOKEN_RE, (m, k: string) => (isMsgIcon(k) ? iconHtml(k) : m)));
  return parts.join("<br>") + (v.endsWith("\n") ? "<br>" : "");
}
/** HTML ในช่องพิมพ์ → ข้อความที่เก็บ */
export function fromEditDom(root: HTMLElement): string {
  let out = "";
  const walk = (n: Node) => {
    if (n.nodeType === 3) { out += (n.textContent ?? "").replace(/ /g, " "); return; }
    if (!(n instanceof HTMLElement)) return;
    if (n.dataset.i) { out += `{i:${n.dataset.i}}`; return; }
    const tag = n.tagName;
    if (tag === "BR") { out += "\n"; return; }
    const block = tag === "DIV" || tag === "P";
    if (block && out && !out.endsWith("\n")) out += "\n";
    const bold = tag === "B" || tag === "STRONG" || (n.style?.fontWeight && Number(n.style.fontWeight) >= 600);
    if (bold) out += "**";
    n.childNodes.forEach(walk);
    if (bold) out += "**";
  };
  root.childNodes.forEach(walk);
  if (root.lastChild?.nodeName === "BR") out = out.replace(/\n$/, "");
  return out.replace(/\*\*\*\*/g, "");
}

/** ข้อความแบบเดียวกับที่เก็บ → วาดบนจอ (ไอคอนจริง · ตัวหนา · เส้นคั่น) */
export function IconText({ text, className = "" }: { text: string; className?: string }) {
  const lines = text.split("\n");
  return (
    <div className={`whitespace-pre-wrap break-words ${className}`}>
      {lines.map((line, li) => line.trim() === DIVIDER_LINE ? <hr key={li} className="my-1 border-current opacity-30" /> : (
        <Fragment key={li}>
          {line.split(/(\*\*[^*\n]+\*\*)/g).map((seg, si) => {
            const bold = /^\*\*[^*\n]+\*\*$/.test(seg);
            const body = bold ? seg.slice(2, -2) : seg;
            const nodes: ReactNode[] = body.split(/(\{i:[a-z0-9-]{1,48}\})/g).map((p, pi) => {
              const m = /^\{i:([a-z0-9-]{1,48})\}$/.exec(p);
              return m && isMsgIcon(m[1]) ? <Icon key={pi} value={`i:${m[1]}`} size="1.05em" className="inline align-[-0.15em] opacity-70" /> : <Fragment key={pi}>{p}</Fragment>;
            });
            return bold ? <b key={si}>{nodes}</b> : <Fragment key={si}>{nodes}</Fragment>;
          })}
          {li < lines.length - 1 ? "\n" : null}
        </Fragment>
      ))}
    </div>
  );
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
  /** ปิดปุ่มตัวหนา (ช่องที่ไม่รองรับ เช่น หัวการ์ด Discord) */
  noBold?: boolean;
  minRows?: number;
  ariaLabel?: string;
};

export function IconTextBox({ value, onChange, example, placeholder, single, vars = [], noBold, minRows = 3, ariaLabel }: IconTextBoxProps) {
  const t = useT();
  const ref = useRef<HTMLDivElement | null>(null);
  const last = useRef<string | null>(null);
  const range = useRef<Range | null>(null);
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
  const saveRange = () => { const s = window.getSelection(); if (s?.rangeCount && ref.current?.contains(s.anchorNode)) range.current = s.getRangeAt(0).cloneRange(); };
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
      if ((e.ctrlKey || e.metaKey) && !noBold && (e.key === "b" || e.key === "B" || e.key === "ิ")) { e.preventDefault(); document.execCommand("bold"); emit(); }
    },
    onBlur: () => saveRange(),
  });
  const btn = "h-7 min-w-7 px-1.5 inline-flex items-center justify-center gap-1 rounded-md text-slate-600 hover:bg-slate-100 text-[11.5px]";
  const varList = useMemo(() => vars.slice(0, 40), [vars]);
  return (
    <div className="rounded-lg border border-slate-200 bg-white focus-within:ring-2 focus-within:ring-amber-300">
      <div className="flex flex-wrap items-center gap-0.5 px-1 pt-1 border-b border-slate-100" onMouseDown={(e) => { if ((e.target as HTMLElement).closest("button")) e.preventDefault(); }}>
        <Popover panelClassName="p-2" trigger={(toggle) => <button type="button" onClick={() => { saveRange(); toggle(); }} className={btn} title={t("แทรกไอคอน", "Insert icon")}><Icon value="i:mood-smile" size={14} />{t("ไอคอน", "Icon")}</button>}>
          {(close) => <MsgIconPanel onPick={(k) => { close(); requestAnimationFrame(() => insertIcon(k)); }} />}
        </Popover>
        {!noBold && <button type="button" onClick={() => run(() => document.execCommand("bold"))} className={btn} title={t("ตัวหนา (Ctrl+B)", "Bold (Ctrl+B)")}><b>B</b></button>}
        {!single && <button type="button" onClick={() => run(() => { document.execCommand("insertLineBreak"); document.execCommand("insertText", false, DIVIDER_LINE); document.execCommand("insertLineBreak"); })} className={btn} title={t("เส้นคั่น", "Divider")}><Icon value="i:minus" size={14} /></button>}
        {!single && <button type="button" onClick={() => insertText("• ")} className={btn} title={t("หัวข้อย่อย", "Bullet")}><Icon value="i:list" size={14} /></button>}
        {varList.length > 0 && (
          <Popover panelClassName="p-1.5 w-[240px] max-h-[260px] overflow-auto" trigger={(toggle) => <button type="button" onClick={() => { saveRange(); toggle(); }} className={btn} title={t("แทรกค่าจากเอกสาร", "Insert a value from the document")}><Icon value="i:database" size={14} />{t("ค่าจากเอกสาร", "Doc value")}</button>}>
            {(close) => <div className="grid gap-0.5">{varList.map((v) => <button key={v.key} type="button" onClick={() => { close(); requestAnimationFrame(() => insertText(`{${v.key}}`)); }} className="text-left px-2 py-1 rounded-md hover:bg-amber-50 text-[12px]"><span className="text-slate-800">{t(v.th, v.en)}</span> <span className="text-slate-400">{`{${v.key}}`}</span></button>)}</div>}
          </Popover>
        )}
      </div>
      <div className="relative">
        <div ref={ref} role="textbox" aria-label={ariaLabel} aria-multiline={!single} contentEditable suppressContentEditableWarning
          data-placeholder={example ? "" : placeholder ?? ""}
          onInput={emit} onKeyUp={saveRange} onMouseUp={saveRange}
          onPaste={(e) => { e.preventDefault(); const txt = e.clipboardData.getData("text/plain"); document.execCommand("insertText", false, single ? txt.replace(/\s*\n\s*/g, " ") : txt); emit(); }}
          {...tf.bind}
          className="px-2.5 py-2 text-[13px] leading-relaxed outline-none whitespace-pre-wrap break-words empty:before:content-[attr(data-placeholder)] empty:before:text-slate-400"
          style={{ minHeight: single ? undefined : `${minRows * 1.6}em` }} />
        {!value && example ? <IconText text={example} className="pointer-events-none absolute inset-0 px-2.5 py-2 text-[13px] leading-relaxed text-slate-400 overflow-hidden" /> : null}
        <TabFillHint {...tf.hint} />
      </div>
    </div>
  );
}
