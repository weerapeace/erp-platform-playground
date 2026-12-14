"use client";
/**
 * 🧵 ไฟล์ปัก — ขั้น "เลือกส่วนที่จะปัก" (หลังเปิดไฟล์ · หรือกดเลือกใหม่ในหน้าทำงาน)
 *   ระบบแยกเป็นกลุ่มให้ (pickGroups — ใช้ autoGroup ของบล็อกพิมพ์) แล้วติ๊กกลุ่มใหญ่ให้ก่อน · ตัวหนังสือกำกับ/เส้นบอกขนาด/ชุดซ้ำ ไม่ติ๊ก
 *   คลิกชิ้น = สลับเลือก · ลากกรอบ = เลือกทั้งกรอบ (ถ้าในกรอบเลือกไว้หมดแล้ว = เอาออก · เริ่มจากพื้นว่างรอบภาพก็ได้)
 *   พื้นที่งาน = ของกลาง WorkStage (2026-12-14): Ctrl+ล้อเมาส์/ถ่างนิ้ว ซูม · Space ค้าง/ปุ่มกลางเมาส์/ปุ่มมือ ลากเลื่อน · Ctrl+0 พอดี · แผนที่ย่อ · จำซูมต่อคน ("embroidery-select")
 *     ไม่มีปุ่ม 1:1 — ขนาดในไฟล์ไม่ใช่ขนาดที่จะปักจริง (ตั้งตอนสร้างงาน)
 *   หลายกลุ่ม → "แยกเป็น N งาน" (1 กลุ่ม = 1 ไฟล์ .DST เช่น โลโก้หน้า/หลัง)
 */
import { useMemo, useRef, useState, type ComponentProps, type HTMLAttributes, type ReactNode } from "react";
import { ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { WorkStage, useWorkStage, type WorkStageState } from "@/components/work-stage";
import { overflows } from "@/lib/work-stage";
import { opsToSvgPath, pieceShapes, type BlockPiece } from "@/lib/block-print";
import { designBox, meanWidth, pickGroups, pieceColor, pieceRings, type PickGroup } from "@/lib/embroidery";
import { sizeAdvice } from "@/lib/embroidery-satin";

/** widthMm = กว้างที่จะปัก (ติ๊ก "ตั้งขนาดตามที่แนะนำ") · ไม่ใส่ = ระบบตั้งเอง */
export type PickResult = { mode: "one"; on: string[]; widthMm?: number } | { mode: "split"; sets: { ids: string[]; label: string }[] };
/** ขนาดที่สร้างงานใช้เมื่อไม่ได้ตั้งเอง (เท่ากับ startWidth ของ lib/embroidery) */
const autoWidth = (w: number) => Math.min(120, Math.max(30, w));
const MAX_SENSIBLE = 300;

const fmt = (mm: number) => (mm / 10).toFixed(1);

export function SelectStep({ open, pieces, initialOn, allowSplit = true, onCancel, onDone, title }: {
  open: boolean; pieces: BlockPiece[]; initialOn?: string[] | null; allowSplit?: boolean;
  onCancel: () => void; onDone: (r: PickResult) => void; title?: string;
}) {
  const t = useT();
  const [gap, setGap] = useState(3);
  const groups = useMemo(() => pickGroups(pieces, gap), [pieces, gap]);
  const [on, setOn] = useState<Set<string>>(() => new Set(initialOn ?? groups.filter((g) => g.on).flatMap((g) => g.ids)));
  const svgRef = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<{ x0: number; y0: number; x1: number; y1: number; sx: number; sy: number } | null>(null);

  const all = useMemo(() => pieces.filter((p) => p.kind !== "background"), [pieces]);
  const vb = useMemo(() => { const b = designBox(all); const pad = Math.max(b.w, b.h) * 0.03 + 1; return { x: b.x - pad, y: b.y - pad, w: b.w + pad * 2, h: b.h + pad * 2 }; }, [all]);
  const paths = useMemo(() => all.map((p) => ({ id: p.id, color: pieceColor(p), fill: p.fill, d: pieceShapes(p).map((s) => opsToSvgPath(s.d, 1, 1, p.ax, p.ay)).join(" ") })), [all]);
  /** ภาพย่อในแผนที่ย่อของพื้นที่งาน (วาดครั้งเดียวต่อไฟล์) */
  const mini = useMemo(() => (
    <svg viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} preserveAspectRatio="none" className="block h-full w-full">
      {paths.map((p) => <path key={p.id} d={p.d} fill={p.color} fillRule={p.fill} />)}
    </svg>
  ), [paths, vb]);
  const byId = useMemo(() => new Map(all.map((p) => [p.id, p])), [all]);
  const sel = useMemo(() => all.filter((p) => on.has(p.id)), [all, on]);
  const selBox = useMemo(() => designBox(sel), [sel]);
  const groupState = (g: PickGroup) => { const n = g.ids.filter((id) => on.has(id)).length; return n === 0 ? "none" : n === g.ids.length ? "all" : "some"; };
  const pickedGroups = groups.filter((g) => groupState(g) !== "none");

  const toggleIds = (ids: string[], value?: boolean) => setOn((cur) => {
    const next = new Set(cur);
    const v = value ?? !ids.every((id) => cur.has(id));
    for (const id of ids) { if (v) next.add(id); else next.delete(id); }
    return next;
  });
  const toSvg = (cx: number, cy: number) => {
    const m = svgRef.current?.getScreenCTM();
    if (!m) return { x: 0, y: 0 };
    const p = new DOMPoint(cx, cy).matrixTransform(m.inverse());
    return { x: p.x, y: p.y };
  };
  /** ผูกที่กล่องเลื่อนของพื้นที่งาน → ลากกรอบเริ่มจากพื้นว่างรอบภาพได้ · canPan = งานล้นจอ → ลากพื้นหลัง = เลื่อนงาน (WorkStage ทำเอง) */
  const onDown = (e: React.PointerEvent, canPan: boolean) => {
    if (e.button !== 0) return;
    if (canPan && !(e.target as Element).closest("svg")) return;
    const p = toSvg(e.clientX, e.clientY);
    setDrag({ x0: p.x, y0: p.y, x1: p.x, y1: p.y, sx: e.clientX, sy: e.clientY });
    (e.target as Element).setPointerCapture?.(e.pointerId);
  };
  const onMove = (e: React.PointerEvent) => { if (drag) { const p = toSvg(e.clientX, e.clientY); setDrag({ ...drag, x1: p.x, y1: p.y }); } };
  const onUp = (e: React.PointerEvent) => {
    if (!drag) return;
    const moved = Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 4;
    if (!moved) {
      const id = (e.target as Element).getAttribute?.("data-id");
      if (id) toggleIds([id]);
    } else {
      const x0 = Math.min(drag.x0, drag.x1), x1 = Math.max(drag.x0, drag.x1), y0 = Math.min(drag.y0, drag.y1), y1 = Math.max(drag.y0, drag.y1);
      const ids = all.filter((p) => p.ax >= x0 && p.ay >= y0 && p.ax + p.ow <= x1 && p.ay + p.oh <= y1).map((p) => p.id);
      if (ids.length) toggleIds(ids);
    }
    setDrag(null);
  };

  // ตรวจลายก่อนปัก: เส้นบางสุดในส่วนที่เลือก → ต้องปักกว้างอย่างน้อยเท่าไหร่
  const advice = useMemo(() => {
    if (!sel.length || selBox.w <= 0) return null;
    const minSize = selBox.w * 0.015;
    const widths = sel.filter((p) => Math.max(p.ow, p.oh) >= minSize).map((p) => meanWidth(pieceRings(p, 1, { x: 0, y: 0 })));
    const a = sizeAdvice(widths, selBox.w);
    if (!a) return null;
    const planned = autoWidth(selBox.w);
    return { ...a, planned, strokeAtPlanned: a.thinFile * (planned / selBox.w) };
  }, [sel, selBox.w]);
  const [useAdvice, setUseAdvice] = useState(false);
  const canAdvise = !!advice && advice.minWidthMm > advice.planned && advice.minWidthMm <= MAX_SENSIBLE;

  /** ชื่อกลุ่มที่บันทึกเป็นชื่องาน (ข้อมูล — คงภาษาไทยเหมือนเดิม) */
  const label = (_g: PickGroup, i: number) => `กลุ่ม ${i + 1}`;
  /** ชื่อกลุ่มบนจอ (2 ภาษา) */
  const shown = (i: number) => t(`กลุ่ม ${i + 1}`, `Group ${i + 1}`);
  const finishOne = () => onDone({ mode: "one", on: [...on], ...(useAdvice && canAdvise && advice ? { widthMm: advice.minWidthMm } : {}) });
  const finishSplit = () => onDone({ mode: "split", sets: pickedGroups.map((g) => ({ ids: g.ids.filter((id) => on.has(id)), label: label(g, groups.indexOf(g)) })) });

  return (
    <ERPModal open={open} onClose={onCancel} title={title ?? t("เลือกส่วนที่จะปัก", "Choose what to embroider")} size="xl" storageKey="embroidery-select"
      description={t("ติ๊กกลุ่ม · คลิกชิ้น · หรือลากกรอบ เพื่อเลือกส่วนที่จะปัก — ส่วนจาง = ไม่ปัก", "Tick groups · click pieces · or drag a box to choose what to embroider — faded = not embroidered")}
      footer={
        <div className="flex w-full flex-wrap items-center gap-2">
          <span className="text-sm text-slate-600">{t(`เลือก ${sel.length} ชิ้น`, `${sel.length} pieces selected`)}{sel.length ? t(` · ${fmt(selBox.w)} × ${fmt(selBox.h)} ซม. (ในไฟล์)`, ` · ${fmt(selBox.w)} × ${fmt(selBox.h)} cm (in the file)`) : ""}</span>
          <span className="flex-1" />
          <button type="button" onClick={onCancel} className="h-9 rounded-lg border border-slate-200 bg-white px-4 text-sm text-slate-700 hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
          {allowSplit && pickedGroups.length >= 2 && (
            <button type="button" onClick={finishSplit} className="h-9 rounded-lg border border-indigo-200 bg-indigo-50 px-4 text-sm font-medium text-indigo-700 hover:bg-indigo-100">
              {t(`แยกเป็น ${pickedGroups.length} งาน`, `Split into ${pickedGroups.length} jobs`)}
            </button>
          )}
          <button type="button" disabled={!sel.length} onClick={finishOne} className="h-9 rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50">
            {allowSplit && pickedGroups.length >= 2 ? t("รวมเป็นงานเดียว", "Combine into one job") : t("ใช้ส่วนที่เลือก", "Use the selection")} →
          </button>
        </div>
      }>
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="space-y-2">
          {/* ซูม/พอดีจอ/มือจับ = แถบของพื้นที่งานกลาง (มุมซ้ายล่างของภาพ) */}
          <div className="hidden text-right text-xs text-slate-400 sm:block">{t("Ctrl + ล้อเมาส์ = ซูม · ลากกรอบ = เลือก · Space ค้าง/ปุ่มกลางเมาส์ = ลากเลื่อน", "Ctrl + wheel = zoom · drag a box = select · hold Space / middle mouse = pan")}</div>
          <PickStage className="h-[62vh] rounded-lg border border-slate-200" viewportClassName="bg-white" minimap={mini}
            opts={{ prefKey: "embroidery-select", content: { w: vb.w, h: vb.h }, pad: 10 }}
            viewportProps={(ws) => ({ onPointerDown: (e) => onDown(e, overflows(ws.geom, ws.vp)), onPointerMove: onMove, onPointerUp: onUp, onPointerCancel: () => setDrag(null) })}>
            {(ws) => (
            <svg ref={svgRef} viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} width={vb.w * ws.scale} height={vb.h * ws.scale} className="block select-none" style={{ cursor: "crosshair", touchAction: "pan-x pan-y" }}>
              {groups.map((g, i) => groupState(g) !== "none" && (
                <g key={g.key}>
                  <rect x={g.box.x - 0.6} y={g.box.y - 0.6} width={g.box.w + 1.2} height={g.box.h + 1.2} fill="none" stroke="#4f46e5" strokeWidth={vb.w / 500} strokeDasharray={`${vb.w / 150} ${vb.w / 250}`} rx={vb.w / 300} />
                  <text x={g.box.x} y={g.box.y - 1.2} fontSize={vb.w / 60} fill="#4f46e5">{shown(i)}</text>
                </g>
              ))}
              {paths.map((p) => (
                <path key={p.id} data-id={p.id} d={p.d} fill={p.color} fillRule={p.fill} opacity={on.has(p.id) ? 1 : 0.18} style={{ cursor: "pointer" }} />
              ))}
              {drag && (
                <rect x={Math.min(drag.x0, drag.x1)} y={Math.min(drag.y0, drag.y1)} width={Math.abs(drag.x1 - drag.x0)} height={Math.abs(drag.y1 - drag.y0)}
                  fill="rgba(79,70,229,0.08)" stroke="#4f46e5" strokeWidth={vb.w / 600} />
              )}
            </svg>
            )}
          </PickStage>
        </div>

        <div className="space-y-2">
          <div className="text-xs font-medium text-slate-500">{t(`ระบบแยกให้ ${groups.length} กลุ่ม · ติ๊กส่วนที่จะปัก`, `Split into ${groups.length} groups · tick what to embroider`)}</div>
          <label className="flex items-center gap-2 text-xs text-slate-500">
            {t("รวมชิ้นที่ห่างไม่เกิน", "Join pieces closer than")}
            <input type="range" min={0.5} max={10} step={0.5} value={gap} onChange={(e) => setGap(Number(e.target.value))} className="flex-1" />
            <span className="w-10 tabular-nums">{gap} {t("มม.", "mm")}</span>
          </label>
          <ul className="max-h-[52vh] space-y-1.5 overflow-auto pr-1">
            {groups.map((g, i) => {
              const s = groupState(g);
              return (
                <li key={g.key}>
                  <label className={`flex cursor-pointer items-start gap-2 rounded-lg border px-2.5 py-2 text-sm ${s !== "none" ? "border-indigo-200 bg-indigo-50" : "border-slate-200 bg-white hover:bg-slate-50"}`}>
                    <input type="checkbox" className="mt-0.5" checked={s === "all"} ref={(el) => { if (el) el.indeterminate = s === "some"; }} onChange={(e) => toggleIds(g.ids, e.target.checked)} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <b className="font-medium text-slate-800">{shown(i)}</b>
                        {g.colors.slice(0, 5).map((c) => <span key={c} className="h-3 w-3 rounded-sm border border-black/10" style={{ background: c }} />)}
                      </span>
                      <span className="block text-[11px] text-slate-500">
                        {t(`${fmt(g.box.w)} × ${fmt(g.box.h)} ซม. · ${g.ids.length} ชิ้น`, `${fmt(g.box.w)} × ${fmt(g.box.h)} cm · ${g.ids.length} pieces`)}
                        {g.kind === "junk" && t(" · เศษเล็ก/เส้นกรอบ", " · small bits/frame lines")}{g.kind === "note" && t(" · น่าจะเป็นคำกำกับ (สีแดง)", " · probably a note (red)")}
                        {g.dupOf != null && t(` · ซ้ำกับกลุ่ม ${g.dupOf + 1}`, ` · same as group ${g.dupOf + 1}`)}
                      </span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
          <div className="flex gap-1.5 text-xs">
            <button type="button" onClick={() => setOn(new Set(all.map((p) => p.id)))} className="rounded border border-slate-200 bg-white px-2 py-1 hover:bg-slate-50">{t("เลือกทั้งหมด", "Select all")}</button>
            <button type="button" onClick={() => setOn(new Set())} className="rounded border border-slate-200 bg-white px-2 py-1 hover:bg-slate-50">{t("ล้าง", "Clear")}</button>
            <button type="button" onClick={() => setOn(new Set(groups.filter((g) => g.on).flatMap((g) => g.ids)))} className="rounded border border-slate-200 bg-white px-2 py-1 hover:bg-slate-50"><Icon name="refresh" /> {t("ที่ระบบแนะนำ", "Suggested")}</button>
          </div>
          {advice && (() => {
            const s = advice.strokeAtPlanned;
            const tone = s >= 1.5 ? "border-emerald-200 bg-emerald-50 text-emerald-800" : s >= 0.8 ? "border-amber-200 bg-amber-50 text-amber-800" : "border-red-200 bg-red-50 text-red-800";
            return (
              <div className={`rounded-lg border p-2 text-[11px] leading-relaxed ${tone}`}>
                <div className="font-medium">{t("ตรวจลายก่อนปัก", "Design check before stitching")}</div>
                {t(`ถ้าปักกว้าง ${fmt(advice.planned)} ซม. เส้นที่บางสุดจะหนา ~${s.toFixed(1)} มม. `, `At ${fmt(advice.planned)} cm wide the thinnest line will be ~${s.toFixed(1)} mm `)}
                {s >= 1.5 ? t("— ปักได้ชัด", "— stitches clearly") : s >= 0.8 ? t("— อาจไม่ชัด (ควร ≥ 1.5 มม.)", "— may not be clear (should be ≥ 1.5 mm)") : t("— บางเกิน ปักไม่ขึ้น", "— too thin to stitch")}
                {s < 1.5 && (advice.minWidthMm <= MAX_SENSIBLE
                  ? <>{t(" · ควรปักกว้างอย่างน้อย ", " · stitch at least ")}<b>{t(`${fmt(advice.minWidthMm)} ซม.`, `${fmt(advice.minWidthMm)} cm`)}</b>{t("", " wide")}</>
                  : <>{t(` · ต้องขยายถึง ${fmt(advice.minWidthMm)} ซม. ซึ่งใหญ่เกินจะปักจริง → ทำเส้น/ตัวหนังสือให้หนาขึ้นในไฟล์ หรือไม่ปักส่วนที่เล็ก`, ` · it would need ${fmt(advice.minWidthMm)} cm, too big to stitch → thicken the lines/text in the file, or skip the small parts`)}</>)}
                {canAdvise && pickedGroups.length < 2 && (
                  <label className="mt-1 flex items-center gap-1.5 font-medium"><input type="checkbox" checked={useAdvice} onChange={(e) => setUseAdvice(e.target.checked)} /> {t(`ตั้งขนาดตามที่แนะนำ (${fmt(advice.minWidthMm)} ซม.)`, `Use the suggested size (${fmt(advice.minWidthMm)} cm)`)}</label>
                )}
              </div>
            );
          })()}
          {allowSplit && pickedGroups.length >= 2 && (
            <p className="rounded-lg bg-slate-50 p-2 text-[11px] text-slate-600">{t(`เลือกไว้ ${pickedGroups.length} กลุ่ม — ถ้าเป็นโลโก้คนละจุด (เช่น หน้า/หลัง) กด "แยกเป็น ${pickedGroups.length} งาน" ร้านจะได้ไฟล์แยกกัน`, `${pickedGroups.length} groups selected — if they are logos in different spots (e.g. front/back) press "Split into ${pickedGroups.length} jobs" so the shop gets separate files`)}</p>
          )}
          {byId.size === 0 && <p className="text-sm text-slate-500">{t("ไม่มีชิ้นในไฟล์", "No pieces in the file")}</p>}
        </div>
      </div>
    </ERPModal>
  );
}

/** พื้นที่งานกลาง (WorkStage) ของภาพไฟล์ปัก — แยกเป็นลูก เพราะ useWorkStage วัดกล่องตอน mount (ภาพอยู่ในป๊อป ซึ่งโผล่หลังเปิด)
 *  viewportProps รับ ws → รู้ว่างานล้นจอไหม (ลากพื้นหลังตอนล้น = เลื่อนงาน ไม่ใช่ลากกรอบ) */
function PickStage({ opts, children, viewportProps, ...rest }: {
  opts: Parameters<typeof useWorkStage>[0]; children: (ws: WorkStageState) => ReactNode; viewportProps?: (ws: WorkStageState) => HTMLAttributes<HTMLDivElement>;
} & Omit<ComponentProps<typeof WorkStage>, "ws" | "children" | "viewportProps">) {
  const ws = useWorkStage(opts);
  return <WorkStage ws={ws} viewportProps={viewportProps?.(ws)} {...rest}>{children(ws)}</WorkStage>;
}
