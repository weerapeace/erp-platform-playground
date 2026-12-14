"use client";
/**
 * 🎨 แคนวาส Workflow (ของกลาง · เจ้าของเลือก 2026-12-14 แบบ A + ข้อ 1,2,3,4,5,7)
 *   ผังสถานะแบบกระดาน: ลากกล่องจัดเอง · ไอคอนต่อสถานะ (ตัวเลือกไอคอนกลาง รวมไอคอนเคลื่อนไหว) · โน้ต/สติกเกอร์
 *   · พนักงาน (ตัวละครจิบิ) ยืนที่กล่องที่ถืองานมากสุด + เลขงานบนหัว · จุดงานวิ่งตามลูกศร (ยิ่งย้ายเยอะยิ่งหนา/เร็ว)
 *   · ซูม (Ctrl+ลูกกลิ้ง / ปุ่ม) + แผนที่ย่อมุมจอ · กล่องเครื่องมือ = board-kit (ปุ่มลัด) · ย้อนกลับ/ทำซ้ำ Ctrl+Z / Ctrl+Shift+Z
 *   เครื่องที่ตั้ง "ลดการเคลื่อนไหว" = ไม่วิ่ง · แก้ได้เฉพาะ canEdit (คนอื่นดู/ซูม/เลื่อนได้)
 *   ใช้: <WorkflowCanvas nodes edges defaultPos layout canEdit onSave people sel onPick prefKey />
 *   ค่าที่เก็บ = WfLayout (lib/workflow-canvas) — ผู้เรียกเก็บเอง (เช่น /api/creative-tasks/workflow-canvas)
 *   ใช้ที่: /tasks/workflow (งาน · คอนเทนต์ · Pattern) · ต่อไป: เส้นทางงานฝ่ายผลิต
 */
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPE } from "react";
import { Icon, useIconSettings } from "@/components/icon";
import { IconPickerModal } from "@/components/icon/icon-picker-modal";
import { useT } from "@/components/i18n";
import { BoardToolbox, type BoardToolGroup } from "@/components/board-kit";
import { PersonAvatar } from "@/components/seat-map";
import type { PersonChibi } from "@/lib/avatar-parts";
import { isTypingTarget } from "@/lib/board-kit";
import { WF_BOX, WF_NOTE_COLORS, WF_WORLD, wfBounds, type WfLayout, type WfNote, type WfNoteColor, type WfPoint } from "@/lib/workflow-canvas";

export type WfNode = { key: string; label: string; count: number; overdue: number; dot: string; icon?: string; off?: boolean; badge?: string; rules?: number;
  /** ข้อความตัวเลขแทน count (เช่น "…" ตอนโหลด / "—" ไม่มีข้อมูล) */ countText?: string;
  /** บรรทัดล่างแทน "เกินกำหนด N" (เช่น ชื่อตัววัด) · bad = กล่องแดง */ note?: string; bad?: boolean };
export type WfEdge = { a: string; b: string; n: number; allowed: boolean };
export type WfPerson = { id: string; name: string; photo: string | null; chibi?: PersonChibi; n: number };

const NOTE_CLS: Record<WfNoteColor, string> = {
  amber: "bg-amber-100 text-amber-900 border-amber-200", sky: "bg-sky-100 text-sky-900 border-sky-200", rose: "bg-rose-100 text-rose-900 border-rose-200",
  emerald: "bg-emerald-100 text-emerald-900 border-emerald-200", violet: "bg-violet-100 text-violet-900 border-violet-200",
};
const fmt = (n: number) => n.toLocaleString("th-TH");
const newId = () => `n${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
type Tool = "select" | "hand";
type Drag = { kind: "box" | "note" | "pan"; id: string; sx: number; sy: number; ox: number; oy: number; moved: boolean };

function useReducedMotion() {
  const [r, setR] = useState(false);
  useEffect(() => {
    const mq = typeof window !== "undefined" ? window.matchMedia?.("(prefers-reduced-motion: reduce)") : null;
    if (!mq) return;
    const f = () => setR(mq.matches); f();
    mq.addEventListener?.("change", f);
    return () => mq.removeEventListener?.("change", f);
  }, []);
  return r;
}

export function WorkflowCanvas({ nodes, edges, defaultPos, layout, canEdit, onSave, people, sel, onPick, onPersonPick, unit, prefKey, height = 560 }: {
  nodes: WfNode[]; edges: WfEdge[]; defaultPos: Record<string, WfPoint>;
  layout: WfLayout; canEdit: boolean;
  /** บันทึกค่าใหม่ (ผู้เรียกยิง API) · false = ไม่สำเร็จ */
  onSave: (next: WfLayout) => Promise<boolean>;
  people?: Record<string, WfPerson[]>;
  sel: string | null; onPick: (k: string) => void; onPersonPick?: (p: WfPerson) => void;
  unit: [string, string]; prefKey: string; height?: number;
}) {
  const t = useT();
  const iconSettings = useIconSettings();
  const reduced = useReducedMotion();
  const wrap = useRef<HTMLDivElement>(null);
  const world = useRef<HTMLDivElement>(null);
  const [lay, setLay] = useState<WfLayout>(layout);
  const past = useRef<WfLayout[]>([]), future = useRef<WfLayout[]>([]);
  const [, bump] = useState(0);
  const [tool, setTool] = useState<Tool>("select");
  const [showPeople, setShowPeople] = useState(true);
  const [anim, setAnim] = useState(true);
  const [view, setView] = useState({ s: 1, x: 0, y: 0 });
  const [size, setSize] = useState({ w: 0, h: height });
  const [drag, setDrag] = useState<Drag | null>(null);
  const [editNote, setEditNote] = useState<string | null>(null);
  const [iconFor, setIconFor] = useState<string | null>(null);
  const [save, setSave] = useState<"idle" | "saving" | "saved" | "fail">("idle");
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fitted = useRef(false);
  const animOn = anim && !reduced;

  useEffect(() => { setLay(layout); past.current = []; future.current = []; fitted.current = false; }, [layout]);
  const posOf = useCallback((k: string): WfPoint => lay.pos[k] ?? defaultPos[k] ?? { x: 40, y: 40 }, [lay.pos, defaultPos]);

  // ── บันทึก (หน่วง 0.7 วิ รวมการลากหลายครั้ง) + ประวัติย้อนกลับ ──
  const persist = useCallback((next: WfLayout) => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    setSave("saving");
    saveTimer.current = setTimeout(() => { void onSave(next).then((ok) => setSave(ok ? "saved" : "fail")); }, 700);
  }, [onSave]);
  const commit = useCallback((next: WfLayout) => {
    if (!canEdit) return;
    past.current = [...past.current.slice(-49), lay]; future.current = [];
    setLay(next); persist(next); bump((x) => x + 1);
  }, [canEdit, lay, persist]);
  const undo = useCallback(() => {
    const p = past.current.pop(); if (!p || !canEdit) return;
    future.current.push(lay); setLay(p); persist(p); bump((x) => x + 1);
  }, [canEdit, lay, persist]);
  const redo = useCallback(() => {
    const n = future.current.pop(); if (!n || !canEdit) return;
    past.current.push(lay); setLay(n); persist(n); bump((x) => x + 1);
  }, [canEdit, lay, persist]);

  // ── ขนาดกรอบ + พอดีจอ ──
  useEffect(() => {
    const el = wrap.current; if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el); setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);
  const allPos = useMemo(() => Object.fromEntries(nodes.map((n) => [n.key, posOf(n.key)])), [nodes, posOf]);
  const bounds = useMemo(() => wfBounds(allPos, lay.notes), [allPos, lay.notes]);
  const fit = useCallback(() => {
    if (!size.w) return;
    // เว้นซ้ายให้กล่องเครื่องมือ (56px) · เล็กสุด 0.6 (กล่องเยอะ = เลื่อน/ซูมดูเอง ดีกว่าตัวเล็กจนอ่านไม่ออก)
    const L = 56, aw = size.w - L;
    const s = Math.max(0.6, Math.min(1.25, Math.min(aw / bounds.w, size.h / bounds.h)));
    setView({ s, x: L + Math.max(0, (aw - bounds.w * s) / 2) - bounds.x * s, y: (size.h - bounds.h * s) / 2 - bounds.y * s });
  }, [size.w, size.h, bounds]);
  useEffect(() => { if (!fitted.current && size.w && nodes.length) { fitted.current = true; fit(); } }, [size.w, nodes.length, fit]);
  const zoomBy = useCallback((f: number, cx = size.w / 2, cy = size.h / 2) => {
    setView((v) => { const s = Math.max(0.3, Math.min(2.5, v.s * f)); return { s, x: cx - ((cx - v.x) * s) / v.s, y: cy - ((cy - v.y) * s) / v.s }; });
  }, [size.w, size.h]);

  // Ctrl+ลูกกลิ้ง = ซูม (ลูกกลิ้งเฉย ๆ = เลื่อนหน้าเว็บ ตามกติกา board-kit)
  useEffect(() => {
    const el = wrap.current; if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomBy(e.deltaY < 0 ? 1.1 : 1 / 1.1, e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomBy]);

  // ปุ่มลัดย้อนกลับ / ลบโน้ต
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target as HTMLElement | null)) return;
      if ((e.ctrlKey || e.metaKey) && e.code === "KeyZ") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      else if ((e.ctrlKey || e.metaKey) && e.code === "KeyY") { e.preventDefault(); redo(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo]);

  // ── ลาก (กล่อง · โน้ต · เลื่อนกระดาน) ──
  const down = (e: RPE, kind: Drag["kind"], id: string) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    // เลื่อนกระดานจากพื้นหลังเท่านั้น (กดปุ่มในกล่องเครื่องมือ/ป๊อป = ไม่แย่ง)
    if (kind === "pan" && !id && e.target !== e.currentTarget && !world.current?.contains(e.target as Node)) return;
    e.stopPropagation();
    const editable = canEdit && tool === "select" && kind !== "pan";
    const k = editable ? kind : "pan";
    const p = k === "box" ? posOf(id) : k === "note" ? lay.notes.find((n) => n.id === id) ?? { x: 0, y: 0 } : { x: view.x, y: view.y };
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    setDrag({ kind: k, id, sx: e.clientX, sy: e.clientY, ox: p.x, oy: p.y, moved: false });
  };
  const [live, setLive] = useState<{ id: string; x: number; y: number } | null>(null);
  const move = (e: RPE) => {
    if (!drag) return;
    const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    if (!drag.moved) setDrag({ ...drag, moved: true });
    if (drag.kind === "pan") { setView((v) => ({ ...v, x: drag.ox + dx, y: drag.oy + dy })); return; }
    const x = Math.round(Math.max(0, Math.min(WF_WORLD.w - WF_BOX.w, drag.ox + dx / view.s)) / 4) * 4;
    const y = Math.round(Math.max(0, Math.min(WF_WORLD.h - WF_BOX.h, drag.oy + dy / view.s)) / 4) * 4;
    setLive({ id: drag.id, x, y });
  };
  const up = () => {
    const d = drag; setDrag(null);
    if (!d) return;
    if (!d.moved) { if (d.kind === "box" || (d.kind === "pan" && nodes.some((n) => n.key === d.id))) onPick(d.id); setLive(null); return; }
    if (live && d.kind === "box") commit({ ...lay, pos: { ...lay.pos, [d.id]: { x: live.x, y: live.y } } });
    if (live && d.kind === "note") commit({ ...lay, notes: lay.notes.map((n) => (n.id === d.id ? { ...n, x: live.x, y: live.y } : n)) });
    setLive(null);
  };
  const at = (k: string): WfPoint => (live && live.id === k ? live : posOf(k));
  const noteAt = (n: WfNote): WfPoint => (live && live.id === n.id ? live : n);

  // ── โน้ต ──
  const addNote = () => {
    const x = Math.round((size.w / 2 - view.x) / view.s - 80), y = Math.round((size.h / 2 - view.y) / view.s - 30);
    const n: WfNote = { id: newId(), x: Math.max(0, x), y: Math.max(0, y), text: "", color: "amber" };
    commit({ ...lay, notes: [...lay.notes, n] }); setEditNote(n.id);
  };
  const patchNote = (id: string, p: Partial<WfNote>) => commit({ ...lay, notes: lay.notes.map((n) => (n.id === id ? { ...n, ...p } : n)) });
  const delNote = (id: string) => commit({ ...lay, notes: lay.notes.filter((n) => n.id !== id) });

  // ── เส้น ──
  const center = (k: string) => { const p = at(k); return { x: p.x + WF_BOX.w / 2, y: p.y + WF_BOX.h / 2 }; };
  const maxN = Math.max(1, ...edges.map((e) => e.n));
  const paths = edges.filter((e) => allPos[e.a] && allPos[e.b]).map((e) => {
    const a = center(e.a), b = center(e.b);
    const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1;
    const cut = (Math.abs(dx) / L > Math.abs(dy) / L ? WF_BOX.w / 2 : WF_BOX.h / 2) + 6;
    const sx = a.x + (dx / L) * cut, sy = a.y + (dy / L) * cut, ex = b.x - (dx / L) * cut, ey = b.y - (dy / L) * cut;
    const back = edges.some((o) => o.a === e.b && o.b === e.a);
    const bend = back ? 22 : 0;
    const mx = (sx + ex) / 2 + (-dy / L) * bend, my = (sy + ey) / 2 + (dx / L) * bend;
    return { e, d: `M${sx} ${sy} Q${mx} ${my} ${ex} ${ey}`, lx: (sx + 2 * mx + ex) / 4, ly: (sy + 2 * my + ey) / 4 };
  });

  const selNode = nodes.find((n) => n.key === sel);
  const groups: BoardToolGroup[] = [
    { key: "nav", label: t("ทั่วไป", "General"), tools: [
      { key: "select", icon: "i:pointer", label: canEdit ? t("เลือก / ลากจัด", "Select / arrange") : t("เลือก", "Select"), hotkey: "V", active: tool === "select", onClick: () => setTool("select") },
      { key: "hand", icon: "i:hand-stop", label: t("เลื่อนกระดาน", "Pan"), hotkey: "H", active: tool === "hand", onClick: () => setTool("hand") },
      { key: "fit", icon: "i:scan", label: t("พอดีจอ", "Fit"), hotkey: "F", onClick: fit },
      { key: "zin", icon: "i:zoom-in", label: t("ซูมเข้า", "Zoom in"), hint: "Ctrl+ลูกกลิ้ง", onClick: () => zoomBy(1.2) },
      { key: "zout", icon: "i:zoom-out", label: t("ซูมออก", "Zoom out"), onClick: () => zoomBy(1 / 1.2) },
    ] },
    { key: "show", label: t("แสดง", "Show"), tools: [
      { key: "people", icon: "i:users", label: t("พนักงาน", "Staff"), hotkey: "P", active: showPeople, onClick: () => setShowPeople((v) => !v) },
      { key: "anim", icon: animOn ? "i:player-pause" : "i:player-play", label: reduced ? t("ภาพเคลื่อนไหว (เครื่องปิดไว้)", "Motion (off on this device)") : t("ภาพเคลื่อนไหว", "Motion"), hotkey: "A", active: animOn, disabled: reduced, onClick: () => setAnim((v) => !v) },
    ] },
    ...(canEdit ? [{ key: "edit", label: t("แต่ง", "Decorate"), tools: [
      { key: "icon", icon: "i:sparkles", label: selNode ? t(`ไอคอน “${selNode.label}”`, `Icon for “${selNode.label}”`) : t("ไอคอน (เลือกกล่องก่อน)", "Icon (pick a box first)"), hotkey: "I", disabled: !selNode, onClick: () => selNode && setIconFor(selNode.key) },
      { key: "note", icon: "i:note", label: t("เพิ่มโน้ต", "Add note"), hotkey: "N", onClick: addNote },
      { key: "undo", icon: "i:arrow-back-up", label: t("ย้อนกลับ", "Undo"), hint: "Ctrl+Z", disabled: !past.current.length, onClick: undo },
      { key: "redo", icon: "i:arrow-forward-up", label: t("ทำซ้ำ", "Redo"), hint: "Ctrl+Shift+Z", disabled: !future.current.length, onClick: redo },
    ] }] : []),
  ];

  // แผนที่ย่อ
  const MM = { w: 150, h: 90 };
  const mmS = Math.min(MM.w / bounds.w, MM.h / bounds.h);
  const vp = { x: (-view.x / view.s - bounds.x) * mmS, y: (-view.y / view.s - bounds.y) * mmS, w: (size.w / view.s) * mmS, h: (size.h / view.s) * mmS };

  return (
    <div ref={wrap} className="relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 select-none"
      style={{ height, touchAction: "none", backgroundImage: "radial-gradient(#cbd5e1 1px, transparent 1px)", backgroundSize: `${16 * view.s}px ${16 * view.s}px`, backgroundPosition: `${view.x}px ${view.y}px`, cursor: drag?.kind === "pan" ? "grabbing" : tool === "hand" ? "grab" : "default" }}
      onPointerDown={(e) => down(e, "pan", "")} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
      role="group" aria-label={t("แคนวาสเส้นทางงาน", "Workflow canvas")}>
      <style>{`@keyframes wfDash{to{stroke-dashoffset:-20}}@keyframes wfBob{0%,100%{transform:translateY(0)}50%{transform:translateY(-3px)}}.wf-flow{stroke-dasharray:7 6;animation:wfDash 1.3s linear infinite}.wf-bob{animation:wfBob 2.4s ease-in-out infinite}`}</style>
      <div ref={world} className="absolute left-0 top-0 origin-top-left" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.s})`, width: WF_WORLD.w, height: WF_WORLD.h }}>
        <svg className="absolute inset-0 pointer-events-none" width={WF_WORLD.w} height={WF_WORLD.h} aria-hidden="true">
          <defs>
            <marker id="wf-ar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="#94a3b8" /></marker>
            <marker id="wf-ar2" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="#7c3aed" /></marker>
          </defs>
          {paths.map(({ e, d, lx, ly }, i) => {
            const lit = sel === e.a || sel === e.b;
            const sw = e.n ? 1.6 + (e.n / maxN) * 3 : 1.2;
            const id = `wf-p-${i}`;
            return (
              <g key={`${e.a}>${e.b}`} opacity={e.allowed ? 1 : 0.7}>
                <path id={id} d={d} fill="none" stroke={lit ? "#7c3aed" : e.n ? "#94a3b8" : "#cbd5e1"} strokeWidth={sw} strokeDasharray={e.n ? undefined : "4 4"} markerEnd={lit ? "url(#wf-ar2)" : "url(#wf-ar)"} className={animOn && e.n ? "wf-flow" : undefined} />
                {animOn && e.n > 0 && Array.from({ length: Math.min(3, 1 + Math.floor((e.n / maxN) * 3)) }).map((_, j, arr) => (
                  <circle key={j} r={3.5} fill={lit ? "#7c3aed" : "#8b5cf6"} opacity={0.85}>
                    <animateMotion dur={`${(3.6 - (e.n / maxN) * 2).toFixed(2)}s`} begin={`${(j * (3.6 - (e.n / maxN) * 2)) / arr.length}s`} repeatCount="indefinite"><mpath href={`#${id}`} /></animateMotion>
                  </circle>
                ))}
                {e.n > 0 && (<>
                  <rect x={lx - 14} y={ly - 10} width={28} height={20} rx={10} fill="white" stroke={lit ? "#c4b5fd" : "#e2e8f0"} />
                  <text x={lx} y={ly + 4} textAnchor="middle" fontSize={11} fill={lit ? "#5b21b6" : "#475569"} fontWeight={600}>{e.n}</text>
                </>)}
              </g>
            );
          })}
        </svg>

        {lay.notes.map((n) => {
          const p = noteAt(n), editing = editNote === n.id;
          return (
            <div key={n.id} className={`group absolute rounded-lg border px-2.5 py-2 text-[12.5px] shadow-sm ${NOTE_CLS[n.color]}`} style={{ left: p.x, top: p.y, width: n.w ?? 180, transform: "rotate(-1deg)" }}
              onPointerDown={(e) => { if (!editing) down(e, "note", n.id); else e.stopPropagation(); }}
              onDoubleClick={() => canEdit && setEditNote(n.id)}>
              {editing ? (
                <textarea autoFocus defaultValue={n.text} maxLength={500} rows={3} className="w-full resize-none bg-transparent outline-none text-[12.5px]"
                  placeholder={t("พิมพ์โน้ต…", "Type a note…")}
                  onBlur={(e) => { const v = e.currentTarget.value; setEditNote(null); if (v !== n.text) patchNote(n.id, { text: v }); }}
                  onKeyDown={(e) => { if (e.key === "Escape") (e.currentTarget as HTMLTextAreaElement).blur(); }} />
              ) : (
                <div className="whitespace-pre-wrap break-words min-h-[1.2em]">{n.text || <span className="opacity-50">{t("ดับเบิลคลิกเพื่อพิมพ์", "Double-click to type")}</span>}</div>
              )}
              {canEdit && !editing && (
                <div className="absolute -top-3 right-1 hidden group-hover:flex items-center gap-0.5 rounded-full border border-slate-200 bg-white px-1 shadow-sm" onPointerDown={(e) => e.stopPropagation()}>
                  {WF_NOTE_COLORS.map((c) => <button key={c} type="button" aria-label={c} onClick={() => patchNote(n.id, { color: c })} className={`h-3.5 w-3.5 rounded-full border ${NOTE_CLS[c]} ${c === n.color ? "ring-1 ring-slate-500" : ""}`} />)}
                  <button type="button" onClick={() => setEditNote(n.id)} className="p-0.5 text-slate-500 hover:text-slate-800" title={t("แก้", "Edit")}><Icon value="i:pencil" size={11} /></button>
                  <button type="button" onClick={() => delNote(n.id)} className="p-0.5 text-slate-500 hover:text-rose-600" title={t("ลบ (Ctrl+Z ย้อนได้)", "Delete (Ctrl+Z to undo)")}><Icon value="i:trash" size={11} /></button>
                </div>
              )}
            </div>
          );
        })}

        {nodes.map((n) => {
          const p = at(n.key), on = n.key === sel, icon = lay.icons[n.key] ?? n.icon ?? "i:circle-dot";
          const ppl = showPeople ? people?.[n.key] ?? [] : [];
          return (
            <div key={n.key} className="absolute" style={{ left: p.x, top: p.y, width: WF_BOX.w, height: WF_BOX.h }}>
              {ppl.length > 0 && (
                <div className="absolute -top-9 right-1 flex flex-row-reverse items-end" onPointerDown={(e) => e.stopPropagation()}>
                  {ppl.length > 5 && <span className="ml-0.5 mb-1 rounded-full bg-slate-700 px-1.5 text-[10px] text-white">+{ppl.length - 5}</span>}
                  {ppl.slice(0, 5).map((pp, i) => (
                    <button key={pp.id} type="button" title={t(`${pp.name} · ${pp.n} ${unit[0]}`, `${pp.name} · ${pp.n} ${unit[1]}`)} onClick={() => onPersonPick?.(pp)}
                      className={`group relative -ml-2 ${animOn ? "wf-bob" : ""}`} style={{ animationDelay: `${i * 0.35}s` }}>
                      <PersonAvatar p={{ id: pp.id, name: pp.name, photo: pp.photo, chibi: pp.chibi }} size={34} busy={pp.n} />
                      <span className="absolute -right-1 -top-1 min-w-[16px] rounded-full bg-violet-600 px-1 text-[9.5px] font-semibold leading-4 text-white">{pp.n}</span>
                    </button>
                  ))}
                </div>
              )}
              <div onPointerDown={(e) => down(e, "box", n.key)} role="button" tabIndex={0} aria-pressed={on}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPick(n.key); } }}
                aria-label={t(`${n.label} ${n.count} ${unit[0]}${n.overdue ? ` เกินกำหนด ${n.overdue}` : ""}`, `${n.label} ${n.count} ${unit[1]}${n.overdue ? `, ${n.overdue} overdue` : ""}`)}
                className={`relative h-full rounded-xl border bg-white px-2.5 py-1.5 shadow-sm transition-shadow ${canEdit && tool === "select" ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"} ${on ? "border-violet-500 ring-2 ring-violet-200" : n.overdue || n.bad ? "border-rose-200" : "border-slate-200 hover:border-slate-300"} ${drag?.id === n.key && drag.moved ? "shadow-lg" : ""}`}>
                {n.badge && <span className="absolute -left-1.5 -top-2.5 inline-flex max-w-[150px] items-center gap-0.5 truncate rounded-full border border-sky-200 bg-white px-1.5 h-5 text-[10px] text-sky-800 shadow-sm"><Icon value="i:send" size={10} />{n.badge}</span>}
                {!!n.rules && <span className="absolute -right-1.5 -bottom-2.5 inline-flex items-center gap-0.5 rounded-full border border-amber-200 bg-white px-1.5 h-5 text-[10.5px] font-medium text-amber-800 shadow-sm"><Icon value="i:bell" size={10} />{n.rules}</span>}
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className="relative inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700"><Icon value={icon} size={15} /><span className={`absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full ring-1 ring-white ${n.dot}`} aria-hidden /></span>
                  <span className={`truncate text-[12px] ${on ? "font-medium text-violet-900" : "text-slate-600"}`}>{n.label}</span>
                  {n.off && <span className="shrink-0 text-[10px] text-slate-400">{t("(ปิดใช้)", "(off)")}</span>}
                </div>
                <div className={`mt-1 text-[21px] font-semibold leading-none tabular-nums ${n.bad ? "text-rose-600" : "text-slate-800"}`}>{n.countText ?? fmt(n.count)}</div>
                {n.note !== undefined
                  ? <div className={`mt-0.5 truncate text-[10.5px] ${n.bad ? "text-rose-600" : "text-slate-400"}`} title={n.note}>{n.note || "-"}</div>
                  : <div className={`mt-0.5 truncate text-[10.5px] ${n.overdue ? "text-rose-600" : "text-transparent"}`}>{n.overdue ? t(`เกินกำหนด ${n.overdue}`, `${n.overdue} overdue`) : "-"}</div>}
              </div>
            </div>
          );
        })}
      </div>

      <BoardToolbox prefKey={prefKey} groups={groups} defaultFold />

      {/* สถานะบันทึก + แผนที่ย่อ */}
      <div className="absolute right-2 top-2 flex items-center gap-1.5" onPointerDown={(e) => e.stopPropagation()}>
        {canEdit && save !== "idle" && <span className={`rounded-full bg-white/90 px-2 py-0.5 text-[11px] shadow-sm ${save === "fail" ? "text-rose-600" : "text-slate-500"}`}>{save === "saving" ? t("กำลังบันทึก…", "Saving…") : save === "saved" ? t("บันทึกแล้ว", "Saved") : t("บันทึกไม่สำเร็จ", "Save failed")}</span>}
        {!canEdit && <span className="rounded-full bg-white/90 px-2 py-0.5 text-[11px] text-slate-500 shadow-sm">{t("ดูอย่างเดียว · แอดมินจัดผังได้", "View only · admins can arrange")}</span>}
      </div>
      <div className="absolute bottom-2 right-2 hidden sm:block overflow-hidden rounded-lg border border-slate-200 bg-white/90 shadow-sm" style={{ width: MM.w, height: MM.h }}
        onPointerDown={(e) => {
          e.stopPropagation();
          const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
          const wx = (e.clientX - r.left) / mmS + bounds.x, wy = (e.clientY - r.top) / mmS + bounds.y;
          setView((v) => ({ ...v, x: size.w / 2 - wx * v.s, y: size.h / 2 - wy * v.s }));
        }} title={t("แผนที่ย่อ — กดเพื่อไปตรงนั้น", "Minimap — click to jump")}>
        {nodes.map((n) => { const p = at(n.key); return <span key={n.key} className={`absolute rounded-sm ${n.key === sel ? "bg-violet-500" : n.overdue || n.bad ? "bg-rose-300" : "bg-slate-300"}`} style={{ left: (p.x - bounds.x) * mmS, top: (p.y - bounds.y) * mmS, width: WF_BOX.w * mmS, height: WF_BOX.h * mmS }} />; })}
        {lay.notes.map((n) => <span key={n.id} className="absolute rounded-sm bg-amber-200" style={{ left: (n.x - bounds.x) * mmS, top: (n.y - bounds.y) * mmS, width: (n.w ?? 180) * mmS, height: 50 * mmS }} />)}
        <span className="absolute border-2 border-violet-500/70 rounded-sm pointer-events-none" style={{ left: vp.x, top: vp.y, width: vp.w, height: vp.h }} />
      </div>

      {iconFor && (
        <IconPickerModal open onClose={() => setIconFor(null)} title={t("ไอคอนของขั้นนี้", "Icon for this step")} settings={iconSettings}
          value={lay.icons[iconFor] ?? null} defaultValue={nodes.find((n) => n.key === iconFor)?.icon}
          onPick={(v) => {
            const icons = { ...lay.icons };
            if (v) icons[iconFor] = v; else delete icons[iconFor];
            commit({ ...lay, icons }); setIconFor(null);
          }} />
      )}
    </div>
  );
}
