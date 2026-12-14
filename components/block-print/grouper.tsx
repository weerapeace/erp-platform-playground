"use client";
/**
 * 🧱 บล็อกพิมพ์ — หน้าเลือกชิ้น (ขั้น 1 ก่อนตั้งขนาด) · เจ้าของเลือกใน widget 2026-11-24 (ข้อเสนอ 1-5 · ระยะรวมเริ่มต้น 1.5 มม.)
 *   ปัญหา: ใน Illustrator ตัวอักษร/ลาย 1 ตัวอาจประกอบจากหลายเส้นที่ไม่ได้รวมกัน (เช่น i กับจุด) → ระบบอ่านเป็นคนละชิ้น
 *   หน้านี้: วาดทุกเส้นตามตำแหน่งในไฟล์ .ai · ระบบจัดกลุ่มให้ก่อน (ทับกัน / ห่างไม่เกิน X มม.) · ซ่อนเศษเล็ก/เส้นกรอบไว้ก่อน
 *   ผู้ใช้: คลิก/แตะชิ้นเพื่อเลือก · ลากกรอบเลือกหลายชิ้น (เมาส์) · รวมเป็น 1 ชิ้น · แยกออก · ไม่เอา/เอากลับ · ย้อนกลับ/ทำซ้ำ (Ctrl+Z / Ctrl+Y)
 *   กด "ต่อไป" → applyGrouping (ชิ้นที่ไม่เปลี่ยนกลุ่มคงขนาดที่ตั้งไว้) → กลับหน้าตั้งขนาด
 *   สูตรทั้งหมดอยู่ lib/block-print.ts (autoGroup / applyGrouping) — หน้านี้แค่โชว์และรับคำสั่ง
 *   กระดาน = ชุดกระดานกลาง (components/board-kit): กล่องเครื่องมือลอย · ปุ่มลัด ? · ขยายเต็มจอ (ไม่มีระบบล็อกแล้ว 2026-11-28)
 *   พื้นที่งาน = ของกลาง WorkStage (2026-12-14 แบบ A): ภาพอยู่กับที่ · ซูม/เลื่อน/แผนที่ย่อ · จำซูมต่อคน · PC = ทั้งชุดสูงพอดีจอ รายการชิ้นเลื่อนในตัวเอง
 */
import { useDeferredValue, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { ConfirmDialog } from "@/components/modal";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { shortcutKey } from "@/lib/shortcut-key";
import { useMediaQuery } from "@/lib/use-media-query";
import { WS_ZOOM_LEVELS, WS_ZOOM_MAX } from "@/lib/work-stage";
import { WorkStage, useFillHeight, useWorkStage } from "@/components/work-stage";
import { BoardFullscreenButton, BoardToolbox, type BoardToolGroup } from "@/components/board-kit";
import { FullscreenStage, useFullscreenStage } from "@/components/fullscreen-stage";
import {
  GROUP_DEFAULT, GROUP_GAP_MAX, KIND_NAME, applyGrouping, atomsOf, autoGroup, byPosition, groupsFromPieces, opsToSvgPath,
  type BlockPiece, type GroupOpts, type PieceGroup,
} from "@/lib/block-print";

type Box = { ax: number; ay: number; ow: number; oh: number };
type View = PieceGroup & { key: string; box: Box; label: string };

const unionBox = (bs: Box[]): Box => {
  const x0 = Math.min(...bs.map((b) => b.ax)), y0 = Math.min(...bs.map((b) => b.ay));
  return { ax: x0, ay: y0, ow: Math.max(...bs.map((b) => b.ax + b.ow)) - x0, oh: Math.max(...bs.map((b) => b.ay + b.oh)) - y0 };
};
const hits = (a: Box, r: Box) => a.ax <= r.ax + r.ow && a.ax + a.ow >= r.ax && a.ay <= r.ay + r.oh && a.ay + a.oh >= r.ay;
const sameGroups = (a: PieceGroup[], b: PieceGroup[]) => JSON.stringify(a) === JSON.stringify(b);
/** px บนจอต่อ 1 มม. ตอน "ขนาดจริง" (ปุ่ม 1:1 · Ctrl+1) */
const MM_PX = 96 / 25.4;

/** ใช้ได้ 2 ที่: หลังเปิดไฟล์ในงาน (ไปหน้าตั้งขนาด) · ใส่ไฟล์เข้าคลังสัญลักษณ์ (ไปตั้งชื่อ + บันทึก) — เปลี่ยนข้อความปุ่ม/ขั้นได้ */
export function BlockPieceGrouper({ pieces, onDone, onCancel, doneLabel = "ต่อไป: ตั้งขนาด", backLabel = "กลับหน้าตั้งขนาด", nextStep = "ตั้งขนาด" }: {
  pieces: BlockPiece[];
  onDone: (pieces: BlockPiece[]) => void;
  onCancel: () => void;
  doneLabel?: string; backLabel?: string; nextStep?: string;
}) {
  // เส้นเดี่ยวทั้งหมด (ชิ้นที่รวมไว้แล้วแตกเป็นเส้นเดิม) — ไม่เปลี่ยนระหว่างอยู่หน้านี้
  const [start] = useState(() => groupsFromPieces(pieces));
  const atoms = useMemo(() => pieces.flatMap(atomsOf), [pieces]);
  const byId = useMemo(() => new Map(atoms.map((a) => [a.id, a])), [atoms]);
  const paths = useMemo(() => new Map(atoms.map((a) => [a.id, opsToSvgPath(a.d, 1, 1, a.ax, a.ay)])), [atoms]);
  const [groups, setGroups] = useState<PieceGroup[]>(start);
  const [opts, setOpts] = useState<GroupOpts>(GROUP_DEFAULT);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [msg, setMsg] = useState("");
  const [askCancel, setAskCancel] = useState(false);
  const past = useRef<PieceGroup[][]>([]);
  const future = useRef<PieceGroup[][]>([]);

  const views: View[] = useMemo(() => {
    const vs = groups.map((g) => {
      const as = g.ids.map((id) => byId.get(id)).filter((a): a is BlockPiece => !!a);
      return { ...g, key: g.ids[0], box: unionBox(as), label: "" };
    });
    const main = vs.filter((v) => !v.kind).sort((a, b) => byPosition(a.box, b.box));
    main.forEach((v, i) => { v.label = String(i + 1); });
    vs.filter((v) => v.kind).forEach((v) => { v.label = KIND_NAME[v.kind!]; });
    return [...main, ...vs.filter((v) => v.kind)];
  }, [groups, byId]);

  const all = useMemo(() => unionBox(atoms), [atoms]);
  const pad = Math.max(all.ow, all.oh) * 0.04 + 2;
  const vb = { x: all.ax - pad, y: all.ay - pad * 1.6, w: all.ow + pad * 2, h: all.oh + pad * 2.6 };

  // ชิ้นพื้นใหญ่ (เช่น แถบสายเข็มขัดที่ลายวางทับ) วาดก่อนเป็นสีเทาอ่อน ลายเล็กที่ทับอยู่จะได้มองเห็น
  const { drawOrder, backdrop } = useMemo(() => {
    const area = (v: View) => Math.max(v.box.ow * v.box.oh, 1e-6);
    const areas = views.filter((v) => !v.kind).map(area).sort((a, b) => a - b);
    const med = areas.length ? areas[Math.floor(areas.length / 2)] : 0;
    return {
      drawOrder: [...views].sort((a, b) => area(b) - area(a)),
      backdrop: new Set(views.filter((v) => !v.kind && med > 0 && area(v) > med * 25).map((v) => v.key)),
    };
  }, [views]);

  // พื้นที่งานกลาง (WorkStage): ซูม Ctrl+ลูกกลิ้ง/ปุ่ม/Ctrl+0 1 + − · เลื่อน Space ค้าง/ปุ่มกลางเมาส์/✋ · แผนที่ย่อ · จำซูมต่อคน
  const t = useT();
  const rootRef = useRef<HTMLDivElement>(null);
  const fsStage = useFullscreenStage("block_print_board_fullscreen", { phoneAlways: false });
  const wide = useMediaQuery("(min-width: 1024px)");
  // PC = ภาพ + รายการชิ้นสูงพอดีจอ (หน้าไม่ต้องเลื่อน) · มือถือ/แท็บเล็ต = ภาพสูงคงที่ รายการอยู่ข้างล่าง · เต็มจอ = ชั้นเต็มจอจัดให้เอง
  const fillH = useFillHeight(rootRef, { min: 460, gap: 20, enabled: wide && !fsStage.on });
  const ws = useWorkStage({ prefKey: "block-print-grouper", content: { w: vb.w, h: vb.h }, pad: 16, realScale: MM_PX, scopeRef: rootRef });
  const liveZoom = useRef({ zoom: ws.zoom, fit: ws.fitScale });
  liveZoom.current = { zoom: ws.zoom, fit: ws.fitScale };
  // เปิดหน้า: ชิ้นทั่วไปเล็กกว่า ~28px บนจอ → ซูมเข้าให้คลิกได้ (ครั้งเดียว · ซูมที่จำไว้ใหญ่พออยู่แล้ว = ไม่เปลี่ยน · ไม่ซูมออกต่ำกว่าพอดีจอ)
  const autoZoomed = useRef(false);
  const zoomTo = ws.zoomTo;
  useEffect(() => {
    if (autoZoomed.current || ws.vp.w <= 0) return;
    autoZoomed.current = true;
    const sizes = views.filter((v) => !v.kind).map((v) => Math.max(v.box.ow, v.box.oh)).sort((a, b) => a - b);
    if (!sizes.length) return;
    const med = Math.max(sizes[Math.floor(sizes.length / 2)], 1e-6);
    // รอค่าซูมที่จำไว้ต่อคนมาถึงก่อน (อ่านจากเครื่องในรอบถัดไป) แล้วค่อยเทียบ
    setTimeout(() => {
      const { zoom, fit } = liveZoom.current;
      const want = 28 / (med * Math.max(fit, 1e-6));
      if (want > zoom + 0.001) zoomTo(WS_ZOOM_LEVELS.find((z) => z >= want) ?? WS_ZOOM_MAX);
    }, 120);
    // ตั้งครั้งเดียวตอนวัดขนาดพื้นที่งานได้
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ws.vp.w]);
  const fs = Math.max(vb.w, vb.h) / 55 / Math.sqrt(ws.zoom);
  // แผนที่ย่อ: กรอบของแต่ละชิ้น (เบา ไม่วาดเส้นจริง) · วาดทีหลังงานหลัก
  const miniViews = useDeferredValue(views);
  const minimap = useMemo(() => {
    const area = (v: View) => v.box.ow * v.box.oh;
    return (
      <svg viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} width="100%" height="100%" className="block bg-white" aria-hidden>
        {[...miniViews].sort((a, b) => area(b) - area(a)).map((v) => (
          <rect key={v.key} x={v.box.ax} y={v.box.ay} width={v.box.ow} height={v.box.oh}
            fill={!v.on ? "#e2e8f0" : backdrop.has(v.key) ? "#e0e7ff" : v.kind ? "#cbd5e1" : "#475569"} />
        ))}
      </svg>
    );
  }, [miniViews, backdrop, vb.x, vb.y, vb.w, vb.h]);
  /** ปุ่มลัดของพื้นที่งาน (โชว์ในป๊อป ? ของกล่องเครื่องมือ) */
  const viewKeys = [
    { keys: "Ctrl+0", label: t("พอดีจอ", "Fit to screen") },
    { keys: "Ctrl+1", label: t("ขนาดจริง", "Actual size") },
    { keys: "Ctrl + / Ctrl −", label: t("ซูมเข้า / ซูมออก", "Zoom in / out") },
    { keys: t("Space ค้าง + ลาก", "Hold Space + drag"), label: t("เลื่อนภาพ", "Pan the picture") },
    { keys: t("ปุ่มกลางเมาส์ + ลาก", "Middle mouse + drag"), label: t("เลื่อนภาพ", "Pan the picture") },
  ];

  const commit = (next: PieceGroup[], note = "") => {
    if (sameGroups(next, groups)) return;
    past.current.push(groups);
    if (past.current.length > 100) past.current.shift();
    future.current = [];
    setGroups(next); setMsg(note);
  };
  const undo = () => { const p = past.current.pop(); if (!p) return setMsg("ไม่มีอะไรให้ย้อนแล้ว"); future.current.push(groups); setGroups(p); setSel(new Set()); setMsg("ย้อนกลับแล้ว"); };
  const redo = () => { const f = future.current.pop(); if (!f) return; past.current.push(groups); setGroups(f); setSel(new Set()); setMsg(""); };

  const picked = views.filter((v) => sel.has(v.key));
  const merge = () => {
    if (picked.length < 2) return setMsg("เลือกอย่างน้อย 2 ชิ้นก่อนกดรวม");
    const ng: PieceGroup = { ids: picked.flatMap((v) => v.ids), on: true };
    commit([...groups.filter((g) => !sel.has(g.ids[0])), ng], `รวม ${picked.length} ชิ้นเป็นชิ้นเดียวแล้ว · กดย้อนกลับได้`);
    setSel(new Set([ng.ids[0]]));
  };
  const split = () => {
    const t = picked.filter((v) => v.ids.length > 1);
    if (!t.length) return setMsg("เลือกชิ้นที่รวมจากหลายเส้นก่อน (ที่มีตัวเลข ×2, ×3 …)");
    const keys = new Set(t.map((v) => v.key));
    const add = t.flatMap((v) => v.ids.map((id) => ({ ids: [id], on: v.on })));
    commit([...groups.filter((g) => !keys.has(g.ids[0])), ...add], `แยกออกเป็น ${add.length} ชิ้นแล้ว`);
    setSel(new Set(add.map((g) => g.ids[0])));
  };
  const toggleOn = (keys?: string[]) => {
    const ks = new Set(keys ?? picked.map((v) => v.key));
    if (!ks.size) return setMsg("เลือกชิ้นก่อน");
    const allOn = groups.filter((g) => ks.has(g.ids[0])).every((g) => g.on);
    commit(groups.map((g) => (ks.has(g.ids[0]) ? { ...g, on: !allOn } : g)), allOn ? "ตั้งเป็น \"ไม่เอา\" แล้ว (ยังอยู่ ติ๊กกลับได้)" : "เอากลับมาแล้ว");
  };
  const reAuto = (o: GroupOpts) => { setOpts(o); setSel(new Set()); commit(autoGroup(atoms, o), "จัดกลุ่มใหม่ตามที่ตั้งแล้ว · กดย้อนกลับได้"); };
  const pick = (key: string) => { setMsg(""); setSel((cur) => { const n = new Set(cur); if (n.has(key)) n.delete(key); else n.add(key); return n; }); };

  // คีย์ลัด
  const keyRef = useRef({ undo, redo });
  keyRef.current = { undo, redo };
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (e.key === "Escape") { setSel(new Set()); return; }
      if (!(e.ctrlKey || e.metaKey)) return;
      const k = shortcutKey(e).toLowerCase();
      if (k === "z" && !e.shiftKey) { e.preventDefault(); keyRef.current.undo(); }
      else if ((k === "z" && e.shiftKey) || k === "y") { e.preventDefault(); keyRef.current.redo(); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  // ลากกรอบเลือก (เมาส์/ปากกา) · แตะที่ว่าง = ล้างที่เลือก
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<{ x: number; y: number; add: boolean } | null>(null);
  const [mq, setMq] = useState<Box | null>(null);
  const toSvg = (e: RPointerEvent) => {
    const svg = svgRef.current!, m = svg.getScreenCTM();
    if (!m) return { x: 0, y: 0 };
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return { x: p.x, y: p.y };
  };
  const onDown = (e: RPointerEvent<SVGSVGElement>) => {
    const g = (e.target as Element).closest("[data-key]");
    if (g) { pick(g.getAttribute("data-key")!); return; }
    const p = toSvg(e);
    drag.current = { ...p, add: e.shiftKey };
    if (e.pointerType !== "touch") e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e: RPointerEvent) => {
    const d = drag.current; if (!d || e.pointerType === "touch") return;
    const p = toSvg(e);
    setMq({ ax: Math.min(d.x, p.x), ay: Math.min(d.y, p.y), ow: Math.abs(p.x - d.x), oh: Math.abs(p.y - d.y) });
  };
  const onUp = () => {
    const d = drag.current; drag.current = null;
    if (!d) return;
    const r = mq; setMq(null);
    if (!r || (r.ow < vb.w / 200 && r.oh < vb.h / 200)) { setSel(new Set()); setMsg(""); return; }
    const inside = views.filter((v) => !v.kind && hits(v.box, r)).map((v) => v.key);
    setSel((cur) => new Set([...(d.add ? cur : []), ...inside]));
    setMsg(inside.length > 1 ? `เลือก ${inside.length} ชิ้นแล้ว · กด "รวมเป็น 1 ชิ้น" ได้` : "");
  };

  const onCount = views.filter((v) => v.on).length;
  // เลือกทุกชิ้นที่ติ๊ก (เช่น ลายต่อเนื่องทั้งแผ่น → รวมเป็นบล็อกเดียว) — มือถือลากกรอบไม่ได้ ใช้ปุ่มนี้แทน
  const selectable = views.filter((v) => v.on && !v.kind).map((v) => v.key);
  const allPicked = selectable.length > 0 && selectable.every((k) => sel.has(k));
  const pickAll = () => { setSel(allPicked ? new Set() : new Set(selectable)); setMsg(allPicked ? "" : `เลือก ${selectable.length} ชิ้นแล้ว · กด "รวมเป็น 1 ชิ้น" ได้`); };
  const changed = !sameGroups(groups, start);
  const done = () => onDone(applyGrouping(pieces, groups));

  /** กล่องเครื่องมือ (ของกลาง BoardToolbox) */
  const toolGroups: BoardToolGroup[] = [
    { key: "pick", label: "เลือก", tools: [
      { key: "all", icon: "i:list-check", label: allPicked ? "ล้างที่เลือก" : "เลือกทุกชิ้นที่ติ๊ก", hotkey: "A", onClick: pickAll },
    ] },
    { key: "edit", label: "แก้ชิ้น", tools: [
      { key: "merge", icon: "i:link", label: `รวมเป็น 1 ชิ้น${picked.length > 1 ? ` (${picked.length})` : ""}`, hotkey: "M", active: picked.length > 1, onClick: merge },
      { key: "split", icon: "i:scissors", label: "แยกออก", hotkey: "S", onClick: split },
      { key: "hide", icon: "i:eye-off", label: "ไม่เอา / เอากลับ", hotkey: "H", onClick: () => toggleOn() },
    ] },
    { key: "hist", label: "ประวัติ", tools: [
      { key: "undo", icon: "i:arrow-back-up", label: "ย้อนกลับ", hint: "Ctrl+Z", onClick: undo },
      { key: "redo", icon: "i:arrow-forward-up", label: "ทำซ้ำ", hint: "Ctrl+Y", onClick: redo },
    ] },
  ];

  return (
    <div className="mx-auto max-w-[1400px] space-y-3 p-3 pb-24 md:p-5 lg:pb-5">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => (changed ? setAskCancel(true) : onCancel())} className="inline-flex h-9 items-center gap-1 rounded-lg px-2 text-sm text-slate-600 hover:bg-slate-100"><Icon name="back" /> {backLabel}</button>
        <span className="inline-flex items-center gap-1.5 text-xs">
          <span className="rounded-md bg-indigo-50 px-2 py-0.5 font-medium text-indigo-700">1 เลือกชิ้น</span>
          <span className="text-slate-400">›</span>
          <span className="text-slate-400">2 {nextStep}</span>
        </span>
        <span className="text-xs text-slate-500">ในไฟล์มี {atoms.length} เส้น → {views.length} ชิ้น · ส่งต่อ {onCount}</span>
        <button type="button" onClick={done} className="ml-auto hidden h-9 items-center gap-1.5 whitespace-nowrap rounded-lg bg-indigo-600 px-3 text-sm font-medium text-white hover:bg-indigo-700 lg:inline-flex">
          {doneLabel} {onCount} ชิ้น&nbsp;→</button>
      </div>

      <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
        ระบบจัดกลุ่มให้ก่อนแล้ว — เส้นที่ทับกันหรืออยู่ห่างกันไม่เกินระยะที่ตั้ง รวมเป็นชิ้นเดียว · ตรวจดูว่าชิ้นไหนควรรวมหรือแยก แล้วค่อยกด &quot;ต่อไป&quot;
      </div>

      <FullscreenStage fs={fsStage} className="">
      <div ref={rootRef} tabIndex={-1}
        className={`flex flex-col gap-3 outline-none lg:grid lg:grid-cols-[minmax(0,1fr)_280px] lg:grid-rows-[minmax(0,1fr)] ${fsStage.on ? "min-h-0 flex-1 max-lg:overflow-y-auto" : ""}`}
        style={{ height: fillH ?? undefined }}>
        <section className="flex min-h-0 min-w-0 flex-col gap-2">
          <AutoSettings opts={opts} onChange={reAuto} />
          <div className="flex min-h-0 flex-1 flex-col rounded-xl bg-slate-100 p-2 md:p-3">
            <div className="mb-1.5 flex shrink-0 items-center gap-1 text-xs text-slate-600">
              {backdrop.size > 0 && <span className="hidden text-slate-500 sm:inline">{t("สีเทาอ่อน = ชิ้นพื้นใหญ่ (เลือกจากรายการด้านขวา)", "Light grey = large background piece (pick it from the list on the right)")}</span>}
              <span className="ml-auto flex gap-1"><BoardFullscreenButton on={fsStage.on} onToggle={fsStage.toggle} /></span>
            </div>
            {/* พื้นที่งาน: ภาพอยู่กับที่ · ซูม/เลื่อนในกรอบ · แถบซูมซ้ายล่าง · แผนที่ย่อขวาล่าง (ตอนซูมล้นจอ) */}
            <div className="relative flex h-[60dvh] min-h-[300px] flex-col lg:h-auto lg:min-h-[240px] lg:flex-1">
            <WorkStage ws={ws} className="flex-1 rounded" viewportClassName="bg-white" minimap={minimap}>
              <svg ref={svgRef} viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} className="block select-none"
                style={{ cursor: "crosshair", width: vb.w * ws.scale, height: vb.h * ws.scale, touchAction: "pan-x pan-y" }}
                role="img" aria-label={t("ภาพเส้นทั้งหมดในไฟล์", "All paths in the file")} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={() => { drag.current = null; setMq(null); }}>
                {drawOrder.map((v) => {
                  const on = sel.has(v.key), back = backdrop.has(v.key);
                  const col = !v.on ? "#94a3b8" : on ? "#2563eb" : back ? "#a5b4fc" : "#8b5cf6";
                  const ink = !v.on ? "#e2e8f0" : back ? (on ? "#bfdbfe" : "#d1d5db") : "#000";
                  const p = fs * (v.kind ? 0.15 : 0.3);
                  return (
                    <g key={v.key} data-key={back ? undefined : v.key} style={{ cursor: "pointer" }} pointerEvents={back ? "none" : undefined}>
                      <rect x={v.box.ax - p} y={v.box.ay - p} width={v.box.ow + 2 * p} height={v.box.oh + 2 * p}
                        fill={on && !back ? "rgba(37,99,235,0.12)" : "rgba(255,255,255,0.01)"} stroke={col} strokeWidth={on ? 2 : 1}
                        strokeDasharray={v.on ? "4 3" : "2 2"} vectorEffect="non-scaling-stroke" />
                      {v.ids.map((id) => <path key={id} d={paths.get(id)} fill={ink} fillRule={byId.get(id)?.fill} />)}
                      {!v.kind && !back && <text x={v.box.ax - p} y={v.box.ay - p - fs * 0.25} fontSize={fs} fill={col} fontFamily="sans-serif">{v.label}{v.ids.length > 1 ? ` ×${v.ids.length}` : ""}</text>}
                    </g>
                  );
                })}
                {mq && <rect x={mq.ax} y={mq.ay} width={mq.ow} height={mq.oh} fill="rgba(59,130,246,0.08)" stroke="#3b82f6" strokeDasharray="3 2" strokeWidth={1} vectorEffect="non-scaling-stroke" pointerEvents="none" />}
              </svg>
            </WorkStage>
            {/* PC/แท็บเล็ต = กล่องลอยในพื้นที่งาน · มือถือ = แถบใต้ภาพ (ไม่ทับแถบซูม/แผนที่ย่อ) */}
            <BoardToolbox prefKey="block_print_group_toolbox" groups={toolGroups} phone="hide" extraShortcuts={viewKeys} />
            </div>
            <div className="mt-1.5 shrink-0 md:hidden"><BoardToolbox prefKey="block_print_group_toolbox" groups={toolGroups} layout="bar" hotkeys={false} /></div>
          </div>
          <p className="shrink-0 text-xs text-slate-500">
            <span className="hidden lg:inline">{t(
              "คลิกชิ้นเพื่อเลือก (คลิกซ้ำเพื่อเอาออก) · ลากกรอบที่ที่ว่างเพื่อเลือกหลายชิ้น (กด Shift ค้างเพื่อเพิ่ม) · คลิกที่ว่าง / Esc = ล้างที่เลือก · Ctrl+ลูกกลิ้ง = ซูม · Space ค้าง / ปุ่มกลางเมาส์ ลาก = เลื่อนภาพ",
              "Click a piece to select it (click again to remove) · drag a box over empty space to select several (hold Shift to add) · click empty space / Esc = clear · Ctrl+wheel = zoom · hold Space / middle mouse and drag = pan",
            )}</span>
            <span className="lg:hidden">{t("แตะชิ้นบนภาพหรือในรายการเพื่อเลือก (แตะซ้ำเพื่อเอาออก) · ถ่าง 2 นิ้ว = ซูม", "Tap a piece on the picture or in the list to select it (tap again to remove) · pinch = zoom")}</span>
          </p>
          <div className="min-h-[20px] shrink-0 text-sm text-indigo-700" aria-live="polite">{msg}</div>
        </section>

        <aside className="flex min-w-0 flex-col rounded-xl border border-slate-200 bg-white lg:min-h-0">
          <div className="shrink-0 border-b border-slate-100 px-3 py-2 text-sm font-medium text-slate-800">ชิ้น <span className="font-normal text-slate-500">· ติ๊ก = ส่งต่อไปตั้งขนาด</span></div>
          {/* PC: รายการเลื่อนในตัวเอง ภาพไม่เลื่อนตาม */}
          <div className="flex flex-wrap gap-1.5 p-2 lg:min-h-0 lg:flex-1 lg:flex-col lg:flex-nowrap lg:overflow-y-auto lg:overscroll-contain">
            {views.map((v) => (
              <div key={v.key} onClick={() => pick(v.key)}
                className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2 py-1.5 text-sm ${sel.has(v.key) ? "border-indigo-300 bg-indigo-50" : "border-slate-100 hover:bg-slate-50 lg:border-transparent"} ${v.on ? "" : "text-slate-400"}`}>
                <input type="checkbox" checked={v.on} aria-label={`ส่งต่อ ${v.label}`} onClick={(e) => e.stopPropagation()} onChange={() => toggleOn([v.key])} />
                <GroupThumb v={v} byId={byId} paths={paths} />
                <span className="min-w-0 flex-1 truncate">{v.kind ? v.label : `ชิ้น ${v.label}`}</span>
                {backdrop.has(v.key) && <span className="whitespace-nowrap rounded bg-slate-100 px-1 text-[11px] text-slate-500">ชิ้นพื้น</span>}
                {v.ids.length > 1 && <span className="whitespace-nowrap text-xs text-slate-500">{v.ids.length} เส้น</span>}
              </div>
            ))}
          </div>
        </aside>
      </div>
      </FullscreenStage>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white p-2 lg:hidden">
        <button type="button" onClick={done} className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-600 text-sm font-medium text-white">
          {doneLabel} {onCount} ชิ้น&nbsp;→</button>
      </div>

      <ConfirmDialog open={askCancel} onClose={() => setAskCancel(false)} onConfirm={() => { setAskCancel(false); onCancel(); }}
        title="ทิ้งการจัดกลุ่มที่ทำไว้?" message="รวม/แยกชิ้นที่ทำในหน้านี้ยังไม่ได้ใช้ — กลับไปหน้าตั้งขนาดด้วยชิ้นแบบเดิม"
        confirmText="ทิ้งแล้วกลับ" cancelText="อยู่ต่อ" />
    </div>
  );
}

/** ตั้งค่าการจัดกลุ่มอัตโนมัติ — เปลี่ยนแล้วจัดกลุ่มใหม่ทั้งไฟล์ (ย้อนกลับได้) */
function AutoSettings({ opts, onChange }: { opts: GroupOpts; onChange: (o: GroupOpts) => void }) {
  const [gap, setGap] = useState(opts.gap ?? GROUP_DEFAULT.gap!);
  useEffect(() => { if (opts.gap != null) setGap(opts.gap); }, [opts.gap]);
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700">
      <label className="flex items-center gap-1.5"><input type="checkbox" checked={opts.overlap} onChange={(e) => onChange({ ...opts, overlap: e.target.checked })} /> รวมเส้นที่ทับกัน</label>
      <label className="flex min-w-[240px] flex-1 items-center gap-2">
        <input type="checkbox" checked={opts.gap != null} aria-label="รวมเส้นที่อยู่ใกล้กัน" onChange={(e) => onChange({ ...opts, gap: e.target.checked ? gap : null })} />
        <span className="whitespace-nowrap">รวมเส้นที่ห่างกันไม่เกิน</span>
        <input type="range" min={0} max={GROUP_GAP_MAX} step={0.05} value={gap} disabled={opts.gap == null} className="min-w-[80px] flex-1"
          onChange={(e) => setGap(Number(e.target.value))}
          onPointerUp={() => { if (opts.gap != null && gap !== opts.gap) onChange({ ...opts, gap }); }}
          onKeyUp={() => { if (opts.gap != null && gap !== opts.gap) onChange({ ...opts, gap }); }} />
        <span className="w-14 whitespace-nowrap font-medium tabular-nums">{+gap.toFixed(2)} มม.</span>
      </label>
      <label className="flex items-center gap-1.5"><input type="checkbox" checked={opts.hideJunk} onChange={(e) => onChange({ ...opts, hideJunk: e.target.checked })} /> ซ่อนเศษเล็ก / เส้นกรอบ</label>
    </div>
  );
}

function GroupThumb({ v, byId, paths }: { v: View; byId: Map<string, BlockPiece>; paths: Map<string, string> }) {
  const m = Math.max(v.box.ow, v.box.oh, 0.5);
  const pad = m * 0.1;
  return (
    <svg width={26} height={26} viewBox={`${v.box.ax + v.box.ow / 2 - m / 2 - pad} ${v.box.ay + v.box.oh / 2 - m / 2 - pad} ${m + 2 * pad} ${m + 2 * pad}`} className="shrink-0 rounded bg-slate-50">
      {v.ids.map((id) => <path key={id} d={paths.get(id)} fill={v.on ? "#111" : "#cbd5e1"} fillRule={byId.get(id)?.fill} />)}
    </svg>
  );
}
