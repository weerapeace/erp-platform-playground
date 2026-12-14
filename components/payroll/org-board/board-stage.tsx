"use client";

/**
 * พื้นกระดานของผังพนักงาน — ใช้พื้นที่งานกลาง WorkStage (components/work-stage · เจ้าของขอ 2026-12-14 "ทุกหน้าที่ทำงานแบบนี้ต้องมี")
 *   ล็อกอยู่กับที่ (หน้าแม่ใช้ useFillHeight ให้ทั้งชุดสูงพอดีจอ) · ซูม Ctrl+ลูกกลิ้ง / ถ่างนิ้ว / ปุ่ม − % + · พอดี (Ctrl+0) · 1:1 ขนาดจริง (Ctrl+1) · Ctrl + / −
 *   เลื่อน: ลากพื้นว่าง · Space ค้าง + ลาก · ปุ่มกลางเมาส์ · ปุ่มมือ · ลูกกลิ้งเฉย ๆ · แผนที่ย่อ (กล่องแผนก) มุมขวาล่าง · จำซูมต่อคน
 *   % = เทียบ "พอดีจอ" (พอดีจอไม่ขยายผังเกินขนาดจริง) · เส้น "หัวหน้าของคนนี้"
 *   ผังวาดขนาดจริงแล้วย่อ/ขยายด้วย CSS scale → วัดขนาดจริงได้ตรง ๆ (ซูมไม่กวนการวัด ไม่วนลูป)
 *   แจ้ง scale (px บนจอต่อ 1 px ของผัง · 1 = ขนาดจริง) ให้หน้าแม่ผ่าน onScale — ใช้ยุบกล่องตอนซูมออกไกล · ความคมรูป · ระยะลาก
 *   โหมดสรุปยึดขนาดเต็มที่วัดไว้ (boardFitSize) กันพอดีจอเด้งไปมา · ช่องเว้นกล่องเครื่องมือ + ชิดบน/กลางแนวนอน = boardStageBox (lib/payroll-board)
 *   ⚠️ useWorkStage ต้องอยู่ในคอมโพเนนต์นี้ (ไม่ใช่หน้าแม่) — หน้าแม่โชว์ "กำลังโหลด" ก่อน กล่องเลื่อนยังไม่เกิด ถ้าเรียกที่หน้าแม่จะวัดจอไม่ได้
 */
import { useCallback, useLayoutEffect, useRef, useState, type PointerEvent as RPE, type ReactNode, type RefObject } from "react";
import { WorkStage, useWorkStage } from "@/components/work-stage";
import { boardFitSize, boardStageBox } from "@/lib/payroll-board";

type Rect = { x: number; y: number; w: number; h: number };
type Size = { w: number; h: number };
/** ขนาดที่วัดได้ + ตอนวัดอยู่โหมดไหน/มุมมองไหน · full = ขนาดเต็มล่าสุดต่อมุมมอง */
type NatState = { cur: Size & { collapsed: boolean; key: string }; full: Record<string, Size> };
export type StageLine = { from: string; to: string };

const NO_PAN = "[data-figure],[data-dept-grip],button,a,input,select,textarea,label,[data-nopan]";
/** ขอบรอบผังตอนพอดีจอ (px) */
const PAD = 12;
const pct = (v: number, of: number) => `${(v / Math.max(1e-6, of)) * 100}%`;

/** ขนาดเริ่มตอนเปิดครั้งแรก: พอดีความกว้าง (ไม่ต่ำกว่า 0.65 · ไม่เกินขนาดจริง) */
const startWidthFit = (vp: { w: number }, c: { w: number }) => Math.min(1, Math.max(0.65, (vp.w - PAD * 2) / Math.max(1, c.w)));

export function BoardStage({ boxRef, onScale, collapsed = false, sizeKey = "", gutter = 0, prefKey = "payroll-org-board", children, lines = [], layoutKey, tools, overlay, className = "" }: {
  /** รับกล่องเลื่อนของพื้นที่งาน (หน้าแม่ใช้เลื่อนเองตอนลากชิดขอบ / วัดความกว้าง) */
  boxRef?: RefObject<HTMLDivElement | null>;
  /** px บนจอต่อ 1 px ของผัง (รวมซูม · 1 = ขนาดจริง) */
  onScale: (scale: number) => void;
  /** ผังอยู่ในโหมดสรุป (ซูมออกไกล กล่องแผนกยุบ) */
  collapsed?: boolean;
  /** คีย์จำขนาดเต็มต่อมุมมอง (เช่น org / canvas / columns) */
  sizeKey?: string;
  /** px บนจอที่เว้นจากขอบซ้ายให้กล่องเครื่องมือลอย (ตอนพอดีจอ) */
  gutter?: number;
  /** คีย์จำระดับซูมต่อคน (work-stage:<prefKey>) */
  prefKey?: string;
  children: ReactNode;
  /** เส้นจาก figure ไป figure (id พนักงาน) */
  lines?: StageLine[];
  /** เปลี่ยนเมื่อผังเปลี่ยน (ย้ายคน/สลับมุมมอง) → วัดตำแหน่งใหม่ */
  layoutKey: string;
  /** ปุ่มเพิ่มในแถบซูม (เช่น เต็มจอ) */
  tools?: ReactNode;
  /** ของลอยบนกระดาน (เช่น กล่องเครื่องมือกลาง BoardToolbox — วางในกรอบนี้เพื่อวัดขนาดกระดาน) */
  overlay?: ReactNode;
  className?: string;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<HTMLDivElement>(null);
  const live = useRef({ collapsed, sizeKey });
  live.current = { collapsed, sizeKey };
  const [nat, setNat] = useState<NatState>({ cur: { w: 0, h: 0, collapsed, key: sizeKey }, full: {} });
  const [vpSeen, setVpSeen] = useState<Size>({ w: 0, h: 0 });

  // ขนาดจริงของผัง (ก่อนซูม — CSS scale ไม่กระทบ offsetWidth) · จำขนาดเต็ม (ไม่ใช่โหมดสรุป) ต่อมุมมอง
  const readNat = useCallback(() => {
    const el = worldRef.current; if (!el) return;
    const { collapsed: c, sizeKey: key } = live.current;
    const w = el.offsetWidth, h = el.offsetHeight;
    setNat((p) => {
      if (p.cur.w === w && p.cur.h === h && p.cur.collapsed === c && p.cur.key === key) return p;
      return { cur: { w, h, collapsed: c, key }, full: c || w <= 0 ? p.full : { ...p.full, [key]: { w, h } } };
    });
  }, []);
  useLayoutEffect(() => {
    const el = worldRef.current; if (!el) return;
    const ro = new ResizeObserver(readNat);
    ro.observe(el);
    return () => ro.disconnect();
  }, [readNat]);
  useLayoutEffect(() => { readNat(); }, [readNat, collapsed, sizeKey, layoutKey]);

  // พื้นที่งานกลาง — กล่องงาน = ผัง + ช่องเว้นกล่องเครื่องมือ (ขนาดไม่ขึ้นกับซูม → ไม่วนลูป)
  const box = boardStageBox(boardFitSize(nat.cur, nat.cur.collapsed, nat.full[nat.cur.key]), { w: vpSeen.w - PAD * 2, h: vpSeen.h - PAD * 2 }, Math.max(0, gutter - PAD));
  // เปิดครั้งแรก (ยังไม่เคยซูม) = แบบเดิม: พอดีความกว้าง ไม่เล็กกว่า 65% ไม่เกินขนาดจริง · เริ่มที่ขอบบนของผัง
  const ws = useWorkStage({
    prefKey, content: { w: box.w, h: box.h }, pad: PAD, realScale: 1, scopeRef: rootRef,
    startScale: startWidthFit, startReady: nat.cur.w > 0 && vpSeen.w > 0, startTop: true,
  });
  const k = ws.scale;
  const vp = ws.vp;
  useLayoutEffect(() => { setVpSeen((p) => (p.w === vp.w && p.h === vp.h ? p : vp)); }, [vp]);
  const ready = vp.w > 0 && vpSeen.w === vp.w && vpSeen.h === vp.h && nat.cur.w > 0;
  useLayoutEffect(() => { if (ready) onScale(k); }, [ready, k, onScale]);

  // ส่งกล่องเลื่อนให้หน้าแม่
  const viewportRef = ws.viewportRef;
  useLayoutEffect(() => {
    if (!boxRef) return;
    boxRef.current = viewportRef.current;
    return () => { boxRef.current = null; };
  }, [boxRef, viewportRef]);

  // วัดตำแหน่งกล่องแผนก (แผนที่ย่อ) + ตัวละครที่มีเส้น (พิกัดก่อนซูม)
  const scaleRef = useRef(k);
  scaleRef.current = k;
  const [nodes, setNodes] = useState<Rect[]>([]);
  const [figs, setFigs] = useState<Record<string, Rect>>({});
  const wantFigs = lines.length > 0;
  const measure = useCallback(() => {
    const w = worldRef.current; if (!w) return;
    const wr = w.getBoundingClientRect(), z = scaleRef.current || 1;
    const rel = (el: Element): Rect => { const r = el.getBoundingClientRect(); return { x: (r.left - wr.left) / z, y: (r.top - wr.top) / z, w: r.width / z, h: r.height / z }; };
    setNodes([...w.querySelectorAll("[data-dept]")].map(rel));
    if (wantFigs) {
      const m: Record<string, Rect> = {};
      w.querySelectorAll("[data-figure]").forEach((el) => { const id = el.getAttribute("data-figure"); if (id) m[id] = rel(el); });
      setFigs(m);
    } else setFigs({});
  }, [wantFigs]);
  useLayoutEffect(() => { measure(); }, [measure, layoutKey, nat.cur.w, nat.cur.h]);

  // ลากพื้นว่างในผัง = เลื่อนภาพ (ปุ่มกลาง / Space / ปุ่มมือ / ลากขอบนอก = WorkStage จัดการเอง)
  const pan = useRef<{ x: number; y: number; sl: number; st: number; id: number } | null>(null);
  const [panning, setPanning] = useState(false);
  const onDown = (e: RPE<HTMLDivElement>) => {
    if (e.button !== 0 || e.pointerType === "touch" || (e.target as HTMLElement).closest(NO_PAN)) return;   // นิ้ว = ให้เบราว์เซอร์เลื่อนเอง
    const b = viewportRef.current; if (!b) return;
    pan.current = { x: e.clientX, y: e.clientY, sl: b.scrollLeft, st: b.scrollTop, id: e.pointerId };
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ไม่มี pointer จริง */ }
    setPanning(true);
  };
  const onMove = (e: RPE<HTMLDivElement>) => {
    const p = pan.current, b = viewportRef.current;
    if (!p || !b || p.id !== e.pointerId) return;
    b.scrollLeft = p.sl - (e.clientX - p.x);
    b.scrollTop = p.st - (e.clientY - p.y);
  };
  const onUp = (e: RPE<HTMLDivElement>) => { if (pan.current?.id === e.pointerId) { pan.current = null; setPanning(false); } };

  // แผนที่ย่อ = กล่องแผนก (WorkStage วาดกรอบ "ส่วนที่เห็น" + กด/ลากไปส่วนอื่นให้เอง)
  const minimap = (
    <div className="relative h-full w-full bg-slate-100">
      {nodes.map((n, i) => (
        <span key={i} className="absolute rounded-[2px] bg-slate-400/70"
          style={{ left: pct(box.x + n.x, box.w), top: pct(box.y + n.y, box.h), width: `max(2px, ${pct(n.w, box.w)})`, height: `max(2px, ${pct(n.h, box.h)})` }} />
      ))}
    </div>
  );

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <WorkStage ws={ws} className="h-full w-full rounded-2xl border border-slate-200"
        viewportClassName="bg-slate-50 bg-[radial-gradient(circle,rgba(148,163,184,0.35)_1px,transparent_1px)] [background-size:22px_22px]"
        minimap={minimap} toolbarExtra={tools ? <><span className="mx-0.5 h-5 w-px bg-slate-200" />{tools}</> : null}>
        <div className={`absolute inset-0 select-none ${panning ? "cursor-grabbing" : ""}`}
          onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
          <div ref={worldRef} className="absolute w-max" style={{ left: box.x * k, top: box.y * k, transform: `scale(${k})`, transformOrigin: "0 0" }}>
            {children}
            {lines.length > 0 && (
              <svg aria-hidden className="pointer-events-none absolute left-0 top-0 overflow-visible" width={nat.cur.w} height={nat.cur.h}>
                {lines.map((l) => {
                  const a = figs[l.from], b = figs[l.to];
                  if (!a || !b) return null;
                  const x1 = a.x + a.w / 2, y1 = a.y + a.h - 4, x2 = b.x + b.w / 2, y2 = b.y + 4;
                  const my = (y1 + y2) / 2;
                  return <path key={`${l.from}>${l.to}`} d={`M${x1},${y1} C${x1},${my} ${x2},${my} ${x2},${y2}`} fill="none" stroke="#6366f1" strokeOpacity={0.55} strokeWidth={2} strokeDasharray="5 4" />;
                })}
              </svg>
            )}
          </div>
        </div>
      </WorkStage>

      {overlay}
    </div>
  );
}
