"use client";

/**
 * 🔀 กระดานโฟลว์ (Workflow รอบ 3 แบบ B · 2026-12-24) — กล่องต่อด้วยลูกศร แยก/รวมทางได้ วางกล่องให้เอง
 *   ลากกล่องทับกล่อง = สลับลำดับงาน · ลากจุดกลมไปกล่องอื่น = ต่อเส้น · กดป้ายระยะบนเส้น = แทรก/ลบเส้น
 *   มือถือ: เรียงบนลงล่าง ใช้ปุ่มแทนการลาก (สลับกับ… / ต่อไปที่…) · ที่ตั้งบนพื้นไม่เปลี่ยน เปลี่ยนแค่ลำดับ
 */
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { AvatarPartThumb, AvatarView } from "@/components/avatar-maker";
import { PersonAvatar } from "@/components/seat-map";
import { machineOf } from "@/lib/warehouse-flow-station";
import { boardLayout, linkKey, linksOf, type FlowBoxPos, type FlowLink } from "@/lib/warehouse-flow-graph";
import { stepLoad, stepRate, type FlowCapacity, type FlowDeptLoad, type FlowPerson, type FlowRoute, type FlowStep } from "@/lib/warehouse-flow";
import { fmtRate, TONE } from "./flow-model";

const BH = 102;
const CARD = { bad: "border-red-300 bg-red-50", warn: "border-amber-300 bg-amber-50", ok: "border-slate-200 bg-white", none: "border-dashed border-slate-300 bg-white" } as const;
const tool = "inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40";
type Pt = { x: number; y: number };
export type InsertAt = { after: string } | { between: FlowLink } | { beside: string };

export function FlowBoardView({ steps, capacity, route, loads, people, selected, canEdit, vertical, floorLabel, onSelect, onSwap, onConnect, onDisconnect, onInsert, onRemove }: {
  steps: FlowStep[]; capacity: FlowCapacity; route: FlowRoute; loads: FlowDeptLoad[]; people: Map<string, FlowPerson>;
  selected: string | null; canEdit: boolean; vertical: boolean; /** ชื่อชั้น (null = อยู่ชั้นเดียวกันหมด) */ floorLabel: ((s: FlowStep) => string) | null;
  onSelect: (id: string | null) => void; onSwap: (a: string, b: string) => void; onConnect: (a: string, b: string) => void; onDisconnect: (a: string, b: string) => void;
  onInsert: (at: InsertAt) => void; onRemove: (s: FlowStep) => void;
}) {
  const t = useT(), root = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<{ kind: "swap" | "connect"; from: string } | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [drag, setDrag] = useState<{ kind: "swap" | "connect"; from: string; start: Pt; at: Pt; over: string | null; moved: boolean } | null>(null);
  const moved = useRef(false);
  const lay = useMemo(() => boardLayout(steps), [steps]), links = useMemo(() => linksOf(steps), [steps]);
  const nameOf = (s: FlowStep) => t(s.name, s.name_en || s.name), byId = (id: string) => steps.find((s) => s.id === id);
  const BW = vertical ? 152 : 164, PAD = vertical ? 8 : 14;   // มือถือ: 2 กล่องเรียงข้างกันพอดีจอ
  const main = vertical ? BH + 58 : BW + 72, cross = vertical ? BW + 12 : BH + 22;
  const corner = (p: FlowBoxPos): Pt => (vertical ? { x: PAD + p.row * cross, y: PAD + p.col * main } : { x: PAD + p.col * main, y: PAD + p.row * cross });
  const mid = (p: FlowBoxPos): Pt => { const c = corner(p); return { x: c.x + BW / 2, y: c.y + BH / 2 }; };
  const W = PAD * 2 + (vertical ? (lay.rows - 1) * cross + BW : (lay.cols - 1) * main + BW), H = PAD * 2 + (vertical ? (lay.cols - 1) * main + BH : (lay.rows - 1) * cross + BH);
  const curve = (a: Pt, b: Pt) => (vertical ? `C ${a.x} ${(a.y + b.y) / 2} ${b.x} ${(a.y + b.y) / 2} ${b.x} ${b.y}` : `C ${(a.x + b.x) / 2} ${a.y} ${(a.x + b.x) / 2} ${b.y} ${b.x} ${b.y}`);
  const outPt = (id: string): Pt => { const m = mid(lay.pos.get(id)!); return vertical ? { x: m.x, y: m.y + BH / 2 } : { x: m.x + BW / 2, y: m.y }; };
  const inPt = (id: string): Pt => { const m = mid(lay.pos.get(id)!); return vertical ? { x: m.x, y: m.y - BH / 2 - 7 } : { x: m.x - BW / 2 - 7, y: m.y }; };
  const lines = links.map((l) => {
    // ผ่านช่องว่าง: เข้า-ออกช่องเป็นเส้นตรงยาวเท่ากล่อง เส้นจึงไม่ลอดใต้กล่อง
    const half = vertical ? { x: 0, y: BH / 2 } : { x: BW / 2, y: 0 }, a = outPt(l.from), b = inPt(l.to), lanes = lay.lanes.get(linkKey(l)) ?? [];
    let d = `M ${a.x} ${a.y}`, last = a;
    for (const p of lanes) { const m = mid(p), i = { x: m.x - half.x, y: m.y - half.y }, o = { x: m.x + half.x, y: m.y + half.y }; d += ` ${curve(last, i)} L ${o.x} ${o.y}`; last = o; }
    const lab = lanes.length ? mid(lanes[Math.floor((lanes.length - 1) / 2)]) : { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    return { ...l, key: linkKey(l), d: `${d} ${curve(last, b)}`, lab, leg: route.legs.find((x) => x.from === l.from && x.to === l.to) };
  });
  const cur = link ? lines.find((l) => l.key === link) ?? null : null, sel = selected ? byId(selected) ?? null : null;
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === "Escape") { setMode(null); setLink(null); setDrag(null); } }; window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, []);

  const boxAt = (x: number, y: number) => (document.elementFromPoint(x, y)?.closest?.("[data-flow-box]") as HTMLElement | null)?.dataset.flowBox ?? null;
  const local = (e: { clientX: number; clientY: number }): Pt => { const r = root.current!.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const down = (e: RPointerEvent, kind: "swap" | "connect", from: string) => {
    moved.current = false;
    if (!canEdit || mode || e.button !== 0 || (kind === "swap" && e.pointerType === "touch")) return;   // นิ้วลากกล่อง = เลื่อนหน้า
    if (kind === "connect") { e.stopPropagation(); e.preventDefault(); }
    const start = local(e), id = e.pointerId; let over: string | null = null, far = false;
    const move = (ev: PointerEvent) => { if (ev.pointerId !== id) return; const at = local(ev); if (!far && Math.hypot(at.x - start.x, at.y - start.y) < 6) return; far = true; moved.current = true; const o = boxAt(ev.clientX, ev.clientY); over = o !== from ? o : null; setDrag({ kind, from, start, at, over, moved: true }); };
    const end = (ev: PointerEvent) => { if (ev.pointerId !== id) return; window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", end); window.removeEventListener("pointercancel", end); setDrag(null); setTimeout(() => { moved.current = false; }, 0); if (ev.type === "pointerup" && over) (kind === "swap" ? onSwap : onConnect)(from, over); else if (kind === "connect" && !far) setMode({ kind: "connect", from }); };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", end); window.addEventListener("pointercancel", end);
  };
  const tap = (id: string) => {
    if (moved.current) { moved.current = false; return; }
    setLink(null);
    if (mode) { const m = mode; setMode(null); if (m.from !== id) (m.kind === "swap" ? onSwap : onConnect)(m.from, id); return; }
    onSelect(selected === id ? null : id);
  };

  const bar = mode ? (
    <><span className="text-sm text-blue-800">{mode.kind === "swap" ? t(`กดขั้นที่จะสลับกับ “${byId(mode.from)?.name ?? ""}”`, `Pick a step to swap with “${byId(mode.from) ? nameOf(byId(mode.from)!) : ""}”`) : t(`กดขั้นที่ทำต่อจาก “${byId(mode.from)?.name ?? ""}”`, `Pick the step that follows “${byId(mode.from) ? nameOf(byId(mode.from)!) : ""}”`)}</span>
      <button type="button" className={tool} onClick={() => setMode(null)}>{t("ยกเลิก", "Cancel")}</button></>
  ) : cur ? (
    <><span className="text-sm text-slate-700">{t("เส้น", "Path")} {steps.findIndex((s) => s.id === cur.from) + 1} → {steps.findIndex((s) => s.id === cur.to) + 1}</span>
      <button type="button" className={tool} onClick={() => { setLink(null); onInsert({ between: { from: cur.from, to: cur.to } }); }}><Icon name="plus" />{t("แทรกขั้นตรงนี้", "Insert a step here")}</button>
      <button type="button" className={tool} onClick={() => { setLink(null); onDisconnect(cur.from, cur.to); }}><Icon name="trash" />{t("ลบเส้น", "Remove path")}</button></>
  ) : sel ? (
    <><span className="max-w-[14rem] truncate text-sm font-medium text-slate-800">{steps.indexOf(sel) + 1}. {nameOf(sel)}</span>
      <button type="button" className={tool} disabled={steps.length < 2} onClick={() => setMode({ kind: "swap", from: sel.id })}><Icon value="i:arrows-exchange" />{t("สลับกับ…", "Swap with…")}</button>
      <button type="button" className={tool} disabled={steps.length < 2} onClick={() => setMode({ kind: "connect", from: sel.id })}><Icon value="i:link" />{t("ต่อไปที่…", "Connect to…")}</button>
      <button type="button" className={tool} onClick={() => onInsert({ after: sel.id })}><Icon name="plus" />{t("ขั้นต่อไป", "Next step")}</button>
      <button type="button" className={tool} onClick={() => onInsert({ beside: sel.id })}><Icon value="i:arrows-split-2" />{t("ขั้นที่ทำพร้อมกัน", "Parallel step")}</button>
      <button type="button" className={tool} onClick={() => onRemove(sel)}><Icon name="trash" />{t("ลบขั้น", "Delete step")}</button></>
  ) : <span className="text-sm text-slate-500">{vertical ? t("กดกล่องเพื่อสลับลำดับ ต่อเส้น หรือเพิ่มขั้น กดตัวเลขบนเส้นเพื่อแทรกหรือลบเส้น", "Tap a box to swap, connect or add steps. Tap the number on a path to insert or remove.") : t("ลากกล่องทับกันเพื่อสลับลำดับ ลากจุดกลมไปกล่องอื่นเพื่อต่อเส้น กดตัวเลขบนเส้นเพื่อแทรกหรือลบเส้น", "Drag a box onto another to swap. Drag the round dot to another box to connect. Click the number on a path to insert or remove.")}</span>;

  return (
    <div>
      {canEdit && <div className={`mb-2 flex min-h-[2.75rem] flex-wrap items-center gap-2 rounded-lg px-2 py-1 ${mode ? "bg-blue-50" : "bg-slate-50"}`} aria-live="polite">{bar}</div>}
      <div className="overflow-x-auto overflow-y-hidden rounded-lg border border-slate-100 bg-slate-50/60">
        <div ref={root} className="relative select-none" style={{ width: W, height: H, margin: vertical ? "0 auto" : undefined }}>
          <svg width={W} height={H} className="pointer-events-none absolute inset-0" aria-hidden>
            <defs>{([["a", "#64748b"], ["w", "#d97706"], ["s", "#2563eb"]] as const).map(([k, c]) => <marker key={k} id={`flow-${k}`} viewBox="0 0 8 8" refX="1" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0 L8 4 L0 8 Z" fill={c} /></marker>)}</defs>
            {lines.map((l) => { const on = l.key === link, k = on ? "s" : l.leg?.warn.length ? "w" : "a"; return <path key={l.key} d={l.d} fill="none" stroke={k === "s" ? "#2563eb" : k === "w" ? "#d97706" : "#64748b"} strokeWidth={on ? 3 : 2} markerEnd={`url(#flow-${k})`} />; })}
            {drag?.kind === "connect" && <path d={`M ${outPt(drag.from).x} ${outPt(drag.from).y} L ${drag.at.x} ${drag.at.y}`} fill="none" stroke="#2563eb" strokeWidth={2} strokeDasharray="5 4" />}
          </svg>
          {steps.map((s, i) => {
            const c = corner(lay.pos.get(s.id)!), tone = capacity.tone[s.id] ?? "none", r = stepRate(s), l = stepLoad(s, loads), on = selected === s.id, dragging = drag?.kind === "swap" && drag.from === s.id, target = drag?.over === s.id || (mode && mode.from !== s.id);
            const who = s.employee_ids.map((id) => people.get(id)).filter((p): p is FlowPerson => !!p), m = machineOf(s);
            return (
              <div key={s.id} className="absolute" style={{ left: c.x, top: c.y, width: BW, height: BH, zIndex: dragging ? 20 : 2, pointerEvents: dragging ? "none" : undefined, transform: dragging ? `translate(${drag.at.x - drag.start.x}px, ${drag.at.y - drag.start.y}px)` : undefined, opacity: dragging ? 0.8 : 1 }}>
                <button type="button" data-flow-box={s.id} aria-pressed={on} onPointerDown={(e) => down(e, "swap", s.id)} onClick={() => tap(s.id)}
                  className={`flex h-full w-full flex-col rounded-xl border p-2 text-left ${CARD[tone]} ${on ? "ring-2 ring-blue-500" : target ? "ring-2 ring-blue-300" : ""} ${canEdit && !vertical ? "cursor-grab active:cursor-grabbing" : ""}`}>
                  <span className="flex w-full items-center gap-1.5 text-sm font-medium text-slate-800">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] text-white" style={{ background: TONE[tone] }}>{i + 1}</span>
                    <span className="truncate" title={nameOf(s)}>{nameOf(s)}</span>{s.locked && <Icon name="lock" className="ml-auto shrink-0 text-slate-400" />}
                  </span>
                  <span className="mt-0.5 w-full truncate text-xs text-slate-600">{floorLabel ? floorLabel(s) : t(m.th, m.en)}</span>
                  <span className="w-full truncate text-xs text-slate-600">{tone === "bad" ? <b className="font-medium text-red-700">{t("คอขวด", "Bottleneck")} </b> : null}{r == null ? t("ยังไม่ใส่นาที", "No minutes yet") : `${fmtRate(r)} ${t("ใบ/ชม.", "pcs/h")}`}{l ? ` · ${t("ค้าง", "Pending")} ${l.pieces.toLocaleString("th-TH", { maximumFractionDigits: 0 })}` : ""}</span>
                  <span className="mt-auto flex items-center gap-0.5">
                    {who.slice(0, 4).map((p) => (p.chibi ? <span key={p.id} title={p.nickname || p.name} className="relative block h-[26px] w-[26px] shrink-0 overflow-hidden rounded-full bg-slate-100 ring-1 ring-slate-200">{p.chibi.img3d ? <AvatarPartThumb config={p.chibi.cfg} cat="hair" img3d={p.chibi.img3d} size={26} /> : <AvatarView config={p.chibi.cfg} extra={p.chibi.extra} renderWidth={64} className="absolute max-w-none" style={{ width: 32, left: -3, top: -2 }} />}</span> : <PersonAvatar key={p.id} p={{ ...p, chibi: undefined }} size={26} />))}
                    <span className="ml-auto inline-flex items-center gap-0.5 whitespace-nowrap text-xs text-slate-500" title={t(`มีชื่อแล้ว ${who.length} จาก ${s.workers} คน`, `${who.length} of ${s.workers} people assigned`)}>{who.length}/{s.workers}<Icon value="i:user" size={12} /></span>
                  </span>
                </button>
                {canEdit && !mode && (
                  <span role="presentation" onPointerDown={(e) => down(e, "connect", s.id)} title={t("ลากไปขั้นที่ทำต่อ", "Drag to the next step")}
                    className="absolute flex h-7 w-7 cursor-crosshair touch-none items-center justify-center" style={vertical ? { left: BW / 2 - 14, top: BH - 14 } : { left: BW - 14, top: BH / 2 - 14 }}>
                    <span className="h-3 w-3 rounded-full border-2 border-blue-500 bg-white" />
                  </span>
                )}
              </div>
            );
          })}
          {lines.map((l) => (
            <button key={l.key} type="button" disabled={!canEdit} onClick={() => { setMode(null); setLink(l.key === link ? null : l.key); }} aria-pressed={l.key === link}
              aria-label={t(`เส้น ${steps.findIndex((s) => s.id === l.from) + 1} ไป ${steps.findIndex((s) => s.id === l.to) + 1}`, `Path ${steps.findIndex((s) => s.id === l.from) + 1} to ${steps.findIndex((s) => s.id === l.to) + 1}`)}
              className="absolute z-[3] flex h-8 min-w-[2.5rem] -translate-x-1/2 -translate-y-1/2 items-center justify-center" style={{ left: l.lab.x, top: l.lab.y }}>
              <span className={`whitespace-nowrap rounded-full border px-1.5 text-[11px] leading-5 ${l.key === link ? "border-blue-500 bg-blue-600 text-white" : l.leg?.warn.length ? "border-amber-300 bg-amber-50 text-amber-900" : "border-slate-200 bg-white text-slate-600"}`}>{l.leg ? `${l.leg.meters.toFixed(0)} ${t("ม.", "m")}` : "·"}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
