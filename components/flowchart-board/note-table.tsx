"use client";

// ตารางในกล่อง "โน้ต" (ใช้ภายใน components/flowchart-board · ตรรกะ = lib/flow-note-table · เจ้าของเลือกแบบ A 2026-12-31)
//   ดับเบิลคลิกช่อง = พิมพ์ (เลือกกล่องอยู่แล้ว = คลิกเดียวเลือกช่อง) · Tab = ช่องถัดไป (ช่องสุดท้าย = แถวใหม่) · Enter = ช่องล่าง · Shift+Enter = ขึ้นบรรทัด · Esc = ยกเลิก
//   วางตารางจาก Excel ในช่อง = กระจายลงหลายช่อง · ลากเส้นระหว่างคอลัมน์ = ปรับกว้าง · แถบใต้กล่อง = เพิ่ม/ลบแถว คอลัมน์ หัวตาราง

import { NodeToolbar, Position } from "@xyflow/react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { FLOW_CLIP_MIME } from "@/lib/flowchart";
import { NOTE_TABLE_MAX, addCol, addRow, delCol, delRow, gridFromText, pasteGrid, resizeCol, setCell, tableCols, tableWidths, toggleHead, type NoteTable } from "@/lib/flow-note-table";

type T = (th: string, en: string) => string;
type Pos = { r: number; c: number };

export function NoteTableView({ table, readOnly, selected, line, text, t, onChange, onRemove, onCut }: {
  table: NoteTable; readOnly: boolean;
  /** กล่องนี้ถูกเลือกอยู่กล่องเดียว → โชว์แถบใต้กล่อง */
  selected: boolean;
  line: string; text: string; t: T;
  onChange: (next: NoteTable) => void;
  onRemove: () => void;
  /** วางแล้วมีส่วนที่เกินเพดาน */
  onCut: () => void;
}) {
  const [cur, setCur] = useState<Pos | null>(null);
  const [edit, setEdit] = useState<Pos | null>(null);
  const [drag, setDrag] = useState<NoteTable | null>(null);
  const box = useRef<HTMLTableElement>(null);
  useEffect(() => { if (!selected) { setCur(null); setEdit(null); } }, [selected]);
  const shown = drag ?? table, ws = tableWidths(shown), cols = tableCols(table), last = table.rows.length - 1;
  const at: Pos = { r: Math.min(cur?.r ?? last, last), c: Math.min(cur?.c ?? cols - 1, cols - 1) };

  const save = (r: number, c: number, v: string, go: "none" | "next" | "prev" | "down") => {
    let next = table.rows[r][c] === v ? table : setCell(table, r, c, v);
    let to: Pos | null = null;
    if (go === "next") to = c < cols - 1 ? { r, c: c + 1 } : { r: r + 1, c: 0 };
    if (go === "prev") to = c > 0 ? { r, c: c - 1 } : r > 0 ? { r: r - 1, c: cols - 1 } : null;
    if (go === "down") to = r < last ? { r: r + 1, c } : null;
    if (to && to.r > last) { const more = addRow(next, last); if (more === next) to = null; else next = more; }
    if (next !== table) onChange(next);
    setEdit(to);
    if (to) setCur(to);
  };
  const paste = (r: number, c: number, raw: string): boolean => {
    const grid = gridFromText(raw);
    if (!grid) return false;
    const p = pasteGrid(table, r, c, grid);
    setEdit(null); onChange(p.table);
    if (p.cut) onCut();
    return true;
  };
  // เลือกช่องไว้ (ยังไม่พิมพ์): Delete = ล้างช่อง ไม่ใช่ลบทั้งโน้ต · Ctrl+V = วางลงช่อง ไม่ใช่โน้ตใหม่ · Enter = เริ่มพิมพ์
  const onCell = !readOnly && selected && !!cur && !edit;
  const act = useRef({ clear: () => {}, put: (_: string) => {}, open: () => {} });
  act.current = {
    clear: () => { if (table.rows[at.r][at.c]) onChange(setCell(table, at.r, at.c, "")); },
    put: (raw) => { if (!paste(at.r, at.c, raw)) onChange(setCell(table, at.r, at.c, raw.trim())); },
    open: () => setEdit(at),
  };
  useEffect(() => {
    if (!onCell) return;
    const busy = (e: Event) => { const el = e.target as HTMLElement | null; return !!el?.closest?.("input, textarea, select, button, [contenteditable=true], [role=dialog], [role=menu]"); };
    const key = (e: KeyboardEvent) => {
      if (busy(e) || e.ctrlKey || e.metaKey || e.altKey) return;
      const f = e.key === "Delete" || e.key === "Backspace" ? act.current.clear : e.key === "Enter" ? act.current.open : e.key === "Escape" ? () => setCur(null) : null;
      if (f) { e.preventDefault(); e.stopImmediatePropagation(); f(); }
    };
    const put = (e: ClipboardEvent) => {
      const raw = e.clipboardData?.getData("text/plain") ?? "";
      if (busy(e) || !raw.trim() || e.clipboardData?.getData(FLOW_CLIP_MIME)) return;   // กล่องที่คัดลอกจากกระดาน = ให้กระดานวางเอง
      e.preventDefault(); e.stopImmediatePropagation(); act.current.put(raw);
    };
    window.addEventListener("keydown", key, true); window.addEventListener("paste", put, true);
    return () => { window.removeEventListener("keydown", key, true); window.removeEventListener("paste", put, true); };
  }, [onCell]);
  const wasSelected = useRef(false);   // คลิกแรก = เลือกกล่อง · คลิกถัดไป = เลือกช่อง
  const startDrag = (e: React.PointerEvent, c: number) => {
    e.stopPropagation(); e.preventDefault();
    const el = e.currentTarget as HTMLElement, width = box.current?.getBoundingClientRect().width || 1, x0 = e.clientX;
    let next = table;
    el.setPointerCapture(e.pointerId);
    const move = (m: PointerEvent) => { next = resizeCol(table, c, ((m.clientX - x0) / width) * 100); setDrag(next); };
    const end = (ok: boolean) => () => { el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", up); el.removeEventListener("pointercancel", stop); setDrag(null); if (ok && next !== table) onChange(next); };
    const up = end(true), stop = end(false);
    el.addEventListener("pointermove", move); el.addEventListener("pointerup", up); el.addEventListener("pointercancel", stop);
  };
  const b = `1px solid ${line}66`;
  const btn = "inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-md px-2 text-[12px] text-slate-600 hover:bg-slate-100 disabled:opacity-35 disabled:hover:bg-transparent";
  return (
    <>
      <table ref={box} onPointerDownCapture={() => { wasSelected.current = selected; }} className="w-full table-fixed border-collapse text-left text-[12px] leading-snug" style={{ color: text }}>
        <colgroup>{ws.map((w, i) => <col key={i} style={{ width: `${w}%` }} />)}</colgroup>
        <tbody>
          {shown.rows.map((cells, r) => (
            <tr key={r}>
              {cells.map((v, c) => {
                const on = !readOnly && selected && cur?.r === r && cur.c === c, typing = !readOnly && edit?.r === r && edit.c === c, isHead = r === 0 && !!shown.head;
                const Cell = isHead ? "th" : "td";
                return (
                  <Cell key={c} scope={isHead ? "col" : undefined} className={`relative break-words px-1.5 py-1 align-top ${isHead ? "font-semibold" : "font-normal"}`}
                    style={{ border: b, ...(isHead ? { background: `${line}22` } : {}), ...(on && !typing ? { outline: "2px solid #7c3aed", outlineOffset: -2 } : {}) }}
                    onClick={() => { if (!readOnly && wasSelected.current) setCur({ r, c }); }}
                    onDoubleClick={(e) => { if (readOnly) return; e.stopPropagation(); setCur({ r, c }); setEdit({ r, c }); }}>
                    {typing ? <CellInput initial={v} label={t(`แถว ${r + 1} คอลัมน์ ${c + 1}`, `Row ${r + 1}, column ${c + 1}`)} onDone={(x, go) => save(r, c, x ?? v, go)} onPasteGrid={(raw) => paste(r, c, raw)} />
                      : <div className="min-h-[1.375em] whitespace-pre-wrap">{v}</div>}
                    {!readOnly && selected && r === 0 && c < cols - 1 && (
                      <span className="nodrag nopan absolute -right-1.5 top-0 z-[2] h-full w-3 cursor-col-resize touch-none hover:bg-violet-400/40" title={t("ลาก = ปรับความกว้าง · ดับเบิลคลิก = กว้างเท่ากันทุกคอลัมน์", "Drag to resize · double-click for equal widths")}
                        onPointerDown={(e) => startDrag(e, c)} onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => { e.stopPropagation(); const { w: _w, ...rest } = table; onChange(rest); }} />
                    )}
                  </Cell>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {!readOnly && (
        <NodeToolbar isVisible={selected} position={Position.Bottom} offset={10}>
          <div className="nodrag nopan flex max-w-[92vw] flex-wrap items-center gap-0.5 rounded-xl border border-slate-200 bg-white p-1 shadow-lg" onMouseDown={(e) => e.preventDefault()} role="toolbar" aria-label={t("เครื่องมือตาราง", "Table tools")}>
            <button type="button" className={btn} disabled={table.rows.length >= NOTE_TABLE_MAX.rows} onClick={() => { onChange(addRow(table, at.r)); setCur({ r: at.r + 1, c: at.c }); }} title={t("เพิ่มแถวใต้ช่องที่เลือก", "Add a row below the selected cell")}><Icon value="i:plus" />{t("แถว", "Row")}</button>
            <button type="button" className={btn} disabled={cols >= NOTE_TABLE_MAX.cols} onClick={() => { onChange(addCol(table, at.c)); setCur({ r: at.r, c: at.c + 1 }); }} title={t("เพิ่มคอลัมน์ทางขวาของช่องที่เลือก", "Add a column to the right")}><Icon value="i:plus" />{t("คอลัมน์", "Column")}</button>
            <button type="button" className={btn} disabled={table.rows.length <= 1} onClick={() => onChange(delRow(table, at.r))} title={t(`ลบแถวที่ ${at.r + 1} (Ctrl+Z ย้อนได้)`, `Delete row ${at.r + 1} (Ctrl+Z to undo)`)}><Icon value="i:minus" />{t("แถว", "Row")}</button>
            <button type="button" className={btn} disabled={cols <= 1} onClick={() => onChange(delCol(table, at.c))} title={t(`ลบคอลัมน์ที่ ${at.c + 1} (Ctrl+Z ย้อนได้)`, `Delete column ${at.c + 1} (Ctrl+Z to undo)`)}><Icon value="i:minus" />{t("คอลัมน์", "Column")}</button>
            <button type="button" className={`${btn} ${table.head ? "bg-violet-100 text-violet-700" : ""}`} aria-pressed={!!table.head} onClick={() => onChange(toggleHead(table))} title={t("แถวแรกเป็นหัวตาราง", "First row is a header")}>{t("หัวตาราง", "Header")}</button>
            <button type="button" className={btn} onClick={onRemove} title={t("ลบตาราง (Ctrl+Z ย้อนได้)", "Delete the table (Ctrl+Z to undo)")} aria-label={t("ลบตาราง", "Delete table")}><Icon value="i:trash" /></button>
          </div>
        </NodeToolbar>
      )}
    </>
  );
}

function CellInput({ initial, label, onDone, onPasteGrid }: { initial: string; label: string; onDone: (v: string | null, go: "none" | "next" | "prev" | "down") => void; onPasteGrid: (raw: string) => boolean }) {
  const [v, setV] = useState(initial);
  const ref = useRef<HTMLTextAreaElement>(null);
  const done = useRef(false);
  const finish = (x: string | null, go: "none" | "next" | "prev" | "down" = "none") => { if (done.current) return; done.current = true; onDone(x, go); };
  useEffect(() => { ref.current?.focus({ preventScroll: true }); ref.current?.select(); }, []);
  useLayoutEffect(() => { const el = ref.current; if (el) { el.style.height = "0"; el.style.height = `${el.scrollHeight}px`; } }, [v]);
  return (
    <textarea ref={ref} value={v} rows={1} maxLength={NOTE_TABLE_MAX.cell} aria-label={label} onChange={(e) => setV(e.target.value)} onBlur={() => finish(v)}
      onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}
      onPaste={(e) => { const raw = e.clipboardData.getData("text/plain"); if (gridFromText(raw)) { e.preventDefault(); done.current = true; onPasteGrid(raw); } }}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === "Tab") { e.preventDefault(); finish(v, e.shiftKey ? "prev" : "next"); }
        else if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); finish(v, "down"); }
        else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); finish(null); }
      }}
      className="nodrag nopan nowheel block w-full resize-none overflow-hidden rounded-sm bg-white p-0 text-[12px] leading-snug text-slate-800 outline-none ring-2 ring-violet-400" />
  );
}
