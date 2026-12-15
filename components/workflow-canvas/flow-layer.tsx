"use client";
/**
 * ✏️ ชั้นวาดของแคนวาสวางแผน Workflow (เจ้าของเลือก 2026-12-15 แบบ A + ข้อ 1,3,4,5)
 *   หน้าตากล่องแต่ละชนิด (ข้อมูลชุดเดียวกับกระดานวาดกลาง lib/flowchart) · ลูกศร · เส้นปากกา · แผงแก้ไขกล่อง
 *   ใช้ภายใน components/workflow-canvas เท่านั้น — ตรรกะล้วนอยู่ lib/workflow-canvas-draw
 */
import { useRef, useState, type PointerEvent as RPE } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { FLOW_KIND_META, FLOW_PALETTE, edgeShapeOf, nodeColor, todoProgress, type FlowSceneEdge, type FlowSceneNode } from "@/lib/flowchart";
import { flowShapeOf } from "@/lib/flowchart-shapes";
import { fileTypeOf, cleanExtList } from "@/lib/file-types";
import { storagePlaceOf } from "@/lib/storage-places";
import { inkPath, itemsToText, wfArrowPath, type WfInk } from "@/lib/workflow-canvas-draw";
import { WF_LIMIT } from "@/lib/workflow-canvas";

type Rect = { x: number; y: number; w: number; h: number };
// ผืน svg ครอบทั้งแคนวาส (พิกัดติดลบได้) — แบบเดียวกับเส้นของกล่องสถานะ
const SVG_W = WF_LIMIT * 2, SVG_VB = `${-WF_LIMIT} ${-WF_LIMIT} ${SVG_W} ${SVG_W}`, SVG_STYLE = { left: -WF_LIMIT, top: -WF_LIMIT, overflow: "visible" as const };
const BASIC_PATH: Record<string, string> = {
  start: "M30,1 H70 A29,29 0 0 1 70,59 H30 A29,29 0 0 1 30,1 Z",
  question: "M50,1 L99,30 L50,59 L1,30 Z",
};

export const colorsOf = (n: FlowSceneNode) => {
  const p = FLOW_PALETTE[nodeColor(n.type, n.data)];
  return { stroke: n.data.stroke ?? p.stroke, fill: n.data.fill ?? p.fill, text: p.text, sub: p.sub };
};

/** หน้าตา 1 กล่องในชั้นวาด (ขนาดตาม n.width × n.height) */
export function FlowItemView({ n, onToggle, canTick }: { n: FlowSceneNode; onToggle?: (itemId: string, done: boolean) => void; canTick: boolean }) {
  const t = useT();
  const c = colorsOf(n), d = n.data, w = n.width, h = n.height;
  const label = <span className="line-clamp-3 whitespace-pre-wrap break-words" style={{ color: c.text }}>{d.label}</span>;
  const outline = (paths: string[], lines: string[] = []) => (
    <svg className="absolute inset-0 overflow-visible" width={w} height={h} viewBox="0 0 100 60" preserveAspectRatio="none" aria-hidden>
      {paths.map((p) => <path key={p} d={p} fill={c.fill} stroke={c.stroke} strokeWidth={1.6} vectorEffect="non-scaling-stroke" />)}
      {lines.map((p) => <path key={p} d={p} fill="none" stroke={c.stroke} strokeWidth={1.6} vectorEffect="non-scaling-stroke" />)}
    </svg>
  );
  const center = (children: React.ReactNode, pad = "6px 10px") => <div className="relative flex h-full w-full items-center justify-center text-center text-[13px] leading-snug" style={{ padding: pad }}>{children}</div>;

  switch (n.type) {
    case "text":
      return <div className="h-full w-full whitespace-pre-wrap break-words text-[14px] leading-snug" style={{ color: c.text }}>{d.label || <span className="text-slate-400">{t("ข้อความ", "Text")}</span>}</div>;
    case "start": case "question": {
      return <>{outline([BASIC_PATH[n.type]])}{center(label, n.type === "question" ? "10px 22%" : "6px 18px")}</>;
    }
    case "shape": {
      const s = flowShapeOf(d.shape);
      return <>{outline(s.fill, s.line ?? [])}{center(label, s.pad ?? "6px 12%")}</>;
    }
    case "storage": {
      const place = storagePlaceOf(d.place);
      return (
        <>
          <svg className="absolute inset-0 overflow-visible" width={w} height={h} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
            <path d="M1,12 C1,-3 99,-3 99,12 V88 C99,103 1,103 1,88 Z" fill={c.fill} stroke={c.stroke} strokeWidth={1.6} vectorEffect="non-scaling-stroke" />
            <path d="M1,12 C1,27 99,27 99,12" fill="none" stroke={c.stroke} strokeWidth={1.6} vectorEffect="non-scaling-stroke" />
          </svg>
          {center(<span className="flex flex-col items-center gap-0.5">{label}{place && <span className="text-[11px]" style={{ color: c.sub }}>{t(place.th, place.en)}</span>}</span>, "22% 10px 8px")}
        </>
      );
    }
    case "file": {
      const exts = d.exts ?? [];
      return (
        <div className="flex h-full w-full flex-col rounded-lg border-2 p-2" style={{ borderColor: c.stroke, background: c.fill }}>
          <div className="flex items-center gap-1 text-[12.5px] font-medium" style={{ color: c.text }}><Icon value="i:files" size={14} /><span className="truncate">{d.label}</span></div>
          <div className="mt-1 flex flex-wrap gap-1">
            {exts.length ? exts.map((x) => { const f = fileTypeOf(x); return <span key={x} className="rounded px-1.5 text-[10.5px] font-semibold uppercase" style={{ color: f.color, background: f.fill }}>{x}</span>; })
              : <span className="text-[11px] text-slate-400">{t("ดับเบิลคลิกใส่ชนิดไฟล์", "Double-click to add file types")}</span>}
          </div>
        </div>
      );
    }
    case "folder":
      return (
        <div className="flex h-full w-full items-center gap-2 rounded-lg border-2 px-2.5" style={{ borderColor: c.stroke, background: c.fill }}>
          <Icon value="i:folder" size={20} />
          <div className="min-w-0 leading-tight">
            <div className="truncate text-[13px] font-medium" style={{ color: c.text }}>{d.label}</div>
            {d.path ? <div className="truncate text-[10.5px]" style={{ color: c.sub }} title={d.path}>{d.path}</div> : null}
          </div>
        </div>
      );
    case "appicon":
      return (
        <div className="flex h-full w-full flex-col items-center justify-center gap-1">
          <span className="flex h-14 w-14 items-center justify-center overflow-hidden rounded-2xl border border-slate-200 shadow-sm" style={{ background: d.fill ?? "#fff" }}>
            {d.img ? <img src={d.img} alt="" className="h-full w-full object-contain" draggable={false} /> : <Icon value={d.icon ?? "i:apps"} size={28} />}
          </span>
          <span className="max-w-full truncate text-[11.5px] text-slate-700">{d.label}</span>
        </div>
      );
    case "todo": case "bullet": {
      const items = d.items ?? [], prog = todoProgress(items);
      let num = 0;
      return (
        <div className="flex h-full w-full flex-col overflow-hidden rounded-lg border-2 p-2" style={{ borderColor: c.stroke, background: c.fill }}>
          <div className="flex items-center gap-1 text-[12.5px] font-medium" style={{ color: c.text }}>
            <Icon value={n.type === "todo" ? "i:list-check" : "i:list"} size={14} /><span className="min-w-0 flex-1 truncate">{d.label}</span>
            {n.type === "todo" && prog.total > 0 && <span className="text-[11px] tabular-nums" style={{ color: c.sub }}>{prog.done}/{prog.total}</span>}
          </div>
          <div className="mt-1 min-h-0 flex-1 space-y-0.5 overflow-hidden text-[12px] leading-snug text-slate-700">
            {items.length ? items.map((it) => {
              const lv = it.lv ?? 0; if (!lv) num += 1;
              return (
                <div key={it.id} className="flex items-start gap-1.5" style={{ paddingLeft: lv * 14 }}>
                  {n.type === "todo" && !it.desc ? (
                    <button type="button" disabled={!canTick} onPointerDown={(e) => e.stopPropagation()} onClick={() => onToggle?.(it.id, !it.done)}
                      aria-label={it.done ? t("เอาติ๊กออก", "Untick") : t("ติ๊กว่าเสร็จ", "Mark done")}
                      className={`mt-0.5 flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border ${it.done ? "border-emerald-500 bg-emerald-500 text-white" : "border-slate-400 bg-white"}`}>
                      {it.done && <Icon value="i:check" size={10} />}
                    </button>
                  ) : <span className="mt-[5px] shrink-0 text-[10px] text-slate-400">{d.num && !lv ? `${num}.` : "•"}</span>}
                  <span className={`min-w-0 break-words ${it.done ? "text-slate-400 line-through" : ""} ${it.desc ? "italic text-slate-500" : ""}`}>{it.text}</span>
                </div>
              );
            }) : <div className="text-[11px] text-slate-400">{t("ดับเบิลคลิกเพื่อเพิ่มข้อ", "Double-click to add items")}</div>}
          </div>
        </div>
      );
    }
    case "zone":
      return (
        <div className="h-full w-full rounded-2xl border-2 border-dashed" style={{ borderColor: c.stroke, background: `${c.fill}88` }}>
          <span className="absolute -top-3 left-3 rounded-full border bg-white px-2 text-[12px] font-medium" style={{ borderColor: c.stroke, color: c.text }}>{d.label}</span>
        </div>
      );
    default:   // step / note / auto / page / icon (ชนิดที่ไม่มีปุ่ม แต่มาจากการวาง/นำเข้า) = กล่องธรรมดา
      return <div className="flex h-full w-full items-center justify-center rounded-lg border-2 px-2 text-center text-[13px] leading-snug" style={{ borderColor: c.stroke, background: c.fill }}>{label}</div>;
  }
}

/** ลูกศรของชั้นวาด (svg ในพิกัดแคนวาส) — กดเส้น = เลือก · ดับเบิลคลิก = ใส่ข้อความ · runs = เส้นวิ่ง */
export function FlowEdgesSvg({ edges, rectOf, sel, ghost, onPick, onEdit, runs }: {
  edges: FlowSceneEdge[]; rectOf: (ref: string) => Rect | null; sel: string | null; ghost?: Set<string>;
  onPick?: (id: string, e: RPE) => void; onEdit?: (id: string) => void; runs?: (e: FlowSceneEdge) => boolean;
}) {
  const shown = edges.flatMap((e) => {
    const a = rectOf(e.source), b = rectOf(e.target);
    if (!a || !b) return [];
    return [{ e, ...wfArrowPath(a, b, edgeShapeOf(e)) }];
  });
  if (!shown.length) return null;
  return (
    <svg className="pointer-events-none absolute" style={SVG_STYLE} width={SVG_W} height={SVG_W} viewBox={SVG_VB} aria-hidden>
      <defs>
        <style>{"@keyframes wfd-run{to{stroke-dashoffset:-28}}"}</style>
        <marker id="wfd-head" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#64748b" /></marker>
        <marker id="wfd-head-on" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#7c3aed" /></marker>
        <marker id="wfd-head-ghost" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#2563eb" /></marker>
      </defs>
      {shown.map(({ e, d, mx, my }) => {
        const on = sel === e.id, gh = ghost?.has(e.id), run = !gh && !!runs?.(e);
        const col = gh ? "#2563eb" : on ? "#7c3aed" : e.color ?? "#64748b";
        return (
          <g key={e.id}>
            {onPick && !gh && <path data-wf-ref={`e:${e.id}`} d={d} fill="none" stroke="transparent" strokeWidth={14} style={{ pointerEvents: "stroke", cursor: "pointer" }}
              onPointerDown={(ev) => onPick(e.id, ev)} onDoubleClick={(ev) => { ev.stopPropagation(); onEdit?.(e.id); }} />}
            <path d={d} fill="none" stroke={col} strokeWidth={on ? 2.6 : 1.8} strokeDasharray={gh ? "6 5" : run ? "8 6" : undefined}
              style={run ? { animation: "wfd-run 0.9s linear infinite" } : undefined}
              markerEnd={`url(#${gh ? "wfd-head-ghost" : on ? "wfd-head-on" : "wfd-head"})`} />
            {e.label && (
              <foreignObject x={mx - 60} y={my - 11} width={120} height={22} style={{ overflow: "visible" }}>
                <div className="flex justify-center"><span className="rounded-full border border-slate-200 bg-white px-1.5 text-[11px] leading-[18px] text-slate-700 shadow-sm">{e.label}</span></div>
              </foreignObject>
            )}
          </g>
        );
      })}
    </svg>
  );
}

/** เส้นปากกา (svg ในพิกัดแคนวาส) — กดเส้น = เลือก · off = กำลังลากกลุ่มที่เลือก */
export function InkSvg({ ink, live, sel, onPick, off }: { ink: WfInk[]; live: WfInk | null; sel: (id: string) => boolean; onPick?: (id: string, e: RPE) => void; off?: { ids: Set<string>; dx: number; dy: number } | null }) {
  if (!ink.length && !live) return null;
  return (
    <svg className="pointer-events-none absolute" style={SVG_STYLE} width={SVG_W} height={SVG_W} viewBox={SVG_VB} aria-hidden>
      {[...ink, ...(live ? [live] : [])].map((s) => {
        const d = inkPath(s.pts), mv = off?.ids.has(s.id);
        return (
          <g key={s.id} transform={mv ? `translate(${off!.dx} ${off!.dy})` : undefined}>
            {onPick && s !== live && <path data-wf-ref={`k:${s.id}`} d={d} fill="none" stroke="transparent" strokeWidth={Math.max(14, s.w + 10)} strokeLinecap="round" style={{ pointerEvents: "stroke", cursor: "pointer" }} onPointerDown={(e) => onPick(s.id, e)} />}
            {sel(s.id) && <path d={d} fill="none" stroke="#a78bfa" strokeWidth={s.w + 6} strokeLinecap="round" strokeLinejoin="round" opacity={0.5} />}
            <path d={d} fill="none" stroke={s.color} strokeWidth={s.w} strokeLinecap="round" strokeLinejoin="round" />
          </g>
        );
      })}
    </svg>
  );
}

/** แอนิเมชันของชิ้นบนแคนวาส (ตั้งจากเมนูคลิกขวา) — ใส่ครั้งเดียวในแคนวาส */
export const WF_FX_CSS = "@keyframes wf-fx-pulse{50%{transform:scale(1.05)}}@keyframes wf-fx-bounce{0%,100%{transform:translateY(0)}40%{transform:translateY(-7px)}60%{transform:translateY(-3px)}}@keyframes wf-fx-glow{50%{box-shadow:0 0 0 6px rgba(139,92,246,.35)}}@keyframes wf-fx-shake{0%,100%{transform:rotate(0)}25%{transform:rotate(-2deg)}75%{transform:rotate(2deg)}}.wf-fx-pulse{animation:wf-fx-pulse 1.6s ease-in-out infinite}.wf-fx-bounce{animation:wf-fx-bounce 1.4s ease-in-out infinite}.wf-fx-glow{animation:wf-fx-glow 1.8s ease-in-out infinite;border-radius:12px}.wf-fx-shake{animation:wf-fx-shake .5s ease-in-out infinite}";

/** พิมพ์ในกล่องเลย (ดับเบิลคลิก) — รายการ: บรรทัดแรก = หัวข้อ · บรรทัดถัดไป = ข้อ (เว้น 2 ช่อง = ข้อย่อย · [x] = เสร็จ) */
export function FlowInlineEdit({ n, onSave, onCancel }: { n: FlowSceneNode; onSave: (p: { label: string; items?: string }) => void; onCancel: () => void }) {
  const t = useT();
  const list = n.type === "todo" || n.type === "bullet";
  const init = list ? [n.data.label, itemsToText(n.data.items ?? [])].filter((x, i) => i === 0 || x).join("\n") : n.data.label;
  const done = (v: string) => {
    if (!list) { onSave({ label: v.replace(/\s+$/, "").slice(0, 300) }); return; }
    const [head, ...rest] = v.split("\n");
    onSave({ label: head.trim().slice(0, 120), items: rest.join("\n") });
  };
  const left = list || n.type === "text";
  const quit = useRef(false);   // Esc = ไม่บันทึก (กัน blur ตอนปิดไปบันทึกซ้ำ)
  return (
    <textarea autoFocus defaultValue={init} aria-label={t("พิมพ์ข้อความ", "Type text")}
      onFocus={(e) => e.currentTarget.select()}
      onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}
      onBlur={(e) => { if (!quit.current) done(e.currentTarget.value); }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") { e.preventDefault(); quit.current = true; onCancel(); }
        else if (e.key === "Enter" && (e.ctrlKey || e.metaKey || (!list && n.type !== "text" && !e.shiftKey))) { e.preventDefault(); e.currentTarget.blur(); }
        else if (e.key === "Tab" && list) { e.preventDefault(); const el = e.currentTarget, a = el.selectionStart; el.setRangeText("  ", a, el.selectionEnd, "end"); }
      }}
      className={`absolute inset-0 z-10 h-full w-full resize-none rounded-lg border-2 border-violet-400 bg-white/95 p-2 text-[13px] leading-snug text-slate-800 outline-none ${left ? "text-left" : "text-center"}`}
      placeholder={list ? t("หัวข้อ\nข้อที่ 1\n  ข้อย่อย", "Title\nItem 1\n  Sub-item") : t("พิมพ์ข้อความ", "Type text")} />
  );
}

/** แผงแก้ไขกล่อง (ดับเบิลคลิก) — ชื่อ · ข้อในรายการ (บรรทัดละข้อ) · ชนิดไฟล์ · ที่อยู่โฟลเดอร์ · ที่เก็บ/ไอคอนแอป */
export function FlowEditPanel({ n, onSave, onClose, onPickPlace, onPickApp }: {
  n: FlowSceneNode;
  onSave: (p: { label: string; items?: string; exts?: string[]; path?: string; num?: boolean }) => void;
  onClose: () => void; onPickPlace?: () => void; onPickApp?: () => void;
}) {
  const t = useT();
  const d = n.data;
  const list = n.type === "todo" || n.type === "bullet";
  const [label, setLabel] = useState(d.label);
  const [items, setItems] = useState(itemsToText(d.items));
  const [exts, setExts] = useState((d.exts ?? []).join(", "));
  const [path, setPath] = useState(d.path ?? "");
  const [num, setNum] = useState(!!d.num);
  const save = () => onSave({ label: label.replace(/[ \t]+/g, " ").trim().slice(0, 300), ...(list ? { items } : {}), ...(n.type === "file" ? { exts: cleanExtList(exts.split(/[\s,]+/)) } : {}), ...(n.type === "folder" ? { path: path.trim().slice(0, 300) } : {}), ...(n.type === "bullet" ? { num } : {}) });
  const field = "w-full rounded-lg border border-slate-200 px-2 py-1.5 text-[13px] outline-none focus:border-violet-400";
  return (
    <div data-wf-scroll className="w-72 rounded-xl border border-slate-200 bg-white p-3 shadow-xl" onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); save(); } }}>
      <div className="mb-2 flex items-center gap-1.5 text-[12.5px] font-medium text-slate-700">
        <Icon value={FLOW_KIND_META[n.type].icon} size={14} />{t(`แก้ ${FLOW_KIND_META[n.type].th}`, `Edit ${FLOW_KIND_META[n.type].en.toLowerCase()}`)}
        <button type="button" onClick={onClose} className="ml-auto p-0.5 text-slate-400 hover:text-slate-700" aria-label={t("ปิด", "Close")}><Icon value="i:x" size={12} /></button>
      </div>
      <label className="block text-[11px] text-slate-500">{list ? t("หัวข้อ", "Title") : t("ข้อความ", "Text")}</label>
      {n.type === "text" || n.type === "step" || n.type === "shape"
        ? <textarea autoFocus value={label} onChange={(e) => setLabel(e.target.value)} rows={3} maxLength={300} className={field} />
        : <input autoFocus value={label} onChange={(e) => setLabel(e.target.value)} maxLength={120} className={field} />}
      {list && (<>
        <label className="mt-2 block text-[11px] text-slate-500">{t("ข้อ — บรรทัดละข้อ · เว้นวรรค 2 ช่อง = ข้อย่อย", "Items — one per line · 2 spaces = sub-item")}{n.type === "todo" ? t(" · [x] = เสร็จแล้ว", " · [x] = done") : ""}</label>
        <textarea value={items} onChange={(e) => setItems(e.target.value)} rows={6} className={`${field} font-mono text-[12px]`} placeholder={t("นับจำนวน\nเช็กตำหนิ\n  ถ่ายรูปตำหนิ", "Count\nCheck defects\n  Photo of defects")}
          onKeyDown={(e) => { if (e.key === "Tab") { e.preventDefault(); const el = e.currentTarget, s = el.selectionStart; setItems(items.slice(0, s) + "  " + items.slice(el.selectionEnd)); requestAnimationFrame(() => { el.selectionStart = el.selectionEnd = s + 2; }); } }} />
      </>)}
      {n.type === "bullet" && <label className="mt-1.5 flex items-center gap-1.5 text-[12px] text-slate-600"><input type="checkbox" checked={num} onChange={(e) => setNum(e.target.checked)} />{t("แบบเลข 1 2 3", "Numbered 1 2 3")}</label>}
      {n.type === "file" && (<>
        <label className="mt-2 block text-[11px] text-slate-500">{t("ชนิดไฟล์ (คั่นด้วยจุลภาค)", "File types (comma separated)")}</label>
        <input value={exts} onChange={(e) => setExts(e.target.value)} placeholder="jpg, cr2, psd, pdf" className={field} />
      </>)}
      {n.type === "folder" && (<>
        <label className="mt-2 block text-[11px] text-slate-500">{t("ที่อยู่โฟลเดอร์", "Folder path")}</label>
        <input value={path} onChange={(e) => setPath(e.target.value)} placeholder="G:\\My Drive\\..." className={field} />
      </>)}
      {n.type === "storage" && onPickPlace && <button type="button" onClick={onPickPlace} className="mt-2 inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[12px] text-slate-600 hover:bg-slate-50"><Icon value="i:database" size={12} />{t("เลือกที่เก็บ (Drive · R2 · Supabase …)", "Pick storage (Drive · R2 · Supabase …)")}</button>}
      {n.type === "appicon" && onPickApp && <button type="button" onClick={onPickApp} className="mt-2 inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[12px] text-slate-600 hover:bg-slate-50"><Icon value="i:apps" size={12} />{t("เปลี่ยนโลโก้", "Change logo")}</button>}
      <div className="mt-3 flex justify-end gap-1.5">
        <button type="button" onClick={onClose} className="h-8 rounded-lg border border-slate-200 px-3 text-[12.5px] text-slate-600 hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
        <button type="button" onClick={save} className="h-8 rounded-lg bg-violet-600 px-3 text-[12.5px] text-white hover:bg-violet-700">{t("บันทึก", "Save")}</button>
      </div>
    </div>
  );
}
