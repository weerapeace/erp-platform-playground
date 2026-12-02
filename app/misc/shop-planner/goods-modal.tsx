"use client";

/**
 * 🛋️ แอปจัดร้าน — ป๊อป "จัดกระเป๋าบนชั้น" (เจ้าของเลือก 2026-12-02: วางกระเป๋าจริงตามขนาดจริง + prompt ให้ AI)
 *   ซ้าย = ภาพด้านหน้าของชั้น (สเกลจริง ซม.) วางรูปปกสินค้าตามขนาด ก×ส · ลากใบย้ายซ้าย-ขวา/ข้ามชั้นได้
 *   ขวา = เลือกรุ่น (ParentSkuPicker ของกลาง) → ขนาดจากข้อมูลสินค้า (ไม่มี = ใส่ขนาดชั่วคราว ใช้เฉพาะผังนี้)
 *         วาง 1 ใบ · เติมเต็มชั้น · จัดระยะเท่ากัน · ใบที่เลือก: หันหน้า/หันข้าง · ย้ายชั้น · สำเนา · เอาออก
 *   ย้อนกลับในป๊อปได้ (ปุ่ม/Ctrl+Z) · กด "ใช้" = 1 ขั้นในประวัติผัง (ย้อนจากผังได้อีกชั้น) · ปิดโดยยังไม่ใช้ = ถามก่อน
 *   กติกาทั้งหมดอยู่ lib/shop-planner (shelfLevels · goodSlot · fillLevel · spreadLevel · goodProblems)
 */
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPE } from "react";
import { ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { ParentSkuPicker, type ParentSkuPickerValue } from "@/components/pickers";
import { isTypingTarget } from "@/lib/board-kit";
import { shortcutKey } from "@/lib/shortcut-key";
import { r2ImageUrl } from "@/lib/r2-image";
import {
  bagSize, fillLevel, goodProblems, goodsOverlapIds, goodsPerLevel, goodSlot, goodSpan, MAX_GOODS, newId, shelfInnerWidth, shelfLevels, spreadLevel,
  type Good, type PlanItem,
} from "@/lib/shop-planner";
import { NumField } from "./panels";
import { spCall } from "./use-shop-planner";

type Tpl = Omit<Good, "id" | "x" | "level">;
type ProductSize = { id: string; code: string; name: string; img: string | null; size_length_cm: number | null; size_height_cm: number | null; size_thickness_cm: number | null };

export function ShelfGoodsModal({ item, readOnly, onClose, onApply }: { item: PlanItem; readOnly?: boolean; onClose: () => void; onApply: (goods: Good[]) => void }) {
  const toast = useToast();
  const levels = useMemo(() => shelfLevels(item), [item]);
  const inner = shelfInnerWidth(item);
  const [goods, setGoods] = useState<Good[]>(() => item.goods ?? []);
  const [hist, setHist] = useState<Good[][]>([]);
  const [selId, setSelId] = useState<string | null>(null);
  const [level, setLevel] = useState(levels[0]?.index ?? 0);
  const [picked, setPicked] = useState<ParentSkuPickerValue | null>(null);
  const [tpl, setTpl] = useState<Tpl | null>(null);
  const [loadingSize, setLoadingSize] = useState(false);
  const dirty = JSON.stringify(goods) !== JSON.stringify(item.goods ?? []);
  const goodsRef = useRef(goods); goodsRef.current = goods;

  const change = useCallback((next: Good[]) => {
    setHist((h) => [...h.slice(-49), goodsRef.current]);
    setGoods(next);
  }, []);
  const undo = useCallback(() => {
    setHist((h) => { if (!h.length) return h; setGoods(h[h.length - 1]); return h.slice(0, -1); });
  }, []);

  // เลือกรุ่น → ดึงขนาด + รูป
  const pickProduct = async (p: ParentSkuPickerValue | null) => {
    setPicked(p);
    if (!p) { setTpl(null); return; }
    setLoadingSize(true);
    const r = await spCall<ProductSize[]>(`/api/shop-planner/products?ids=${p.id}`);
    setLoadingSize(false);
    const row = r.data?.[0];
    const size = bagSize(row ?? {});
    setTpl({ pid: p.id, code: p.code, name: row?.name || p.name, img: row?.img ?? p.image_key ?? null, L: size.L, H: size.H, T: size.T, face: "front", ...(size.est ? { est: true } : {}) });
    if (r.error) toast.error(r.error);
  };

  const sel = goods.find((g) => g.id === selId) ?? null;
  const patchSel = (p: Partial<Good>) => sel && change(goods.map((g) => (g.id === sel.id ? { ...g, ...p } : g)));
  const addOne = () => {
    if (!tpl) return;
    if (goods.length >= MAX_GOODS) { toast.error(`ชิ้นหนึ่งวางได้ไม่เกิน ${MAX_GOODS} ใบ`); return; }
    const x = goodSlot(item, goods, level, goodSpan(tpl).w);
    if (x == null) { toast.error("ชั้นนี้เต็มแล้ว — ลองหันข้าง หรือเลือกชั้นอื่น"); return; }
    const g: Good = { ...tpl, id: newId("g"), level, x };
    change([...goods, g]); setSelId(g.id);
  };
  const fill = () => {
    if (!tpl) return;
    const r = fillLevel(item, goods, level, tpl);
    if (!r.added) { toast.error("ชั้นนี้ไม่มีที่ว่างพอแล้ว"); return; }
    change(r.goods);
    toast.success(`เพิ่ม ${r.added} ใบ`);
  };
  const remove = (id = selId) => {
    const g = goods.find((x) => x.id === id);
    if (!g) return;
    change(goods.filter((x) => x.id !== id)); setSelId(null);
  };
  const duplicate = () => {
    if (!sel) return;
    const x = goodSlot(item, goods, sel.level, goodSpan(sel).w);
    if (x == null) { toast.error("ชั้นนี้เต็มแล้ว"); return; }
    const g = { ...sel, id: newId("g"), x };
    change([...goods, g]); setSelId(g.id);
  };
  const clearLevel = () => { const n = goods.filter((g) => g.level === level).length; if (!n) return; change(goods.filter((g) => g.level !== level)); toast.undo(`ล้างชั้นนี้ ${n} ใบ`, undo); };

  // ปุ่มลัดในป๊อป
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target as HTMLElement | null) || readOnly) return;
      const k = shortcutKey(e);
      if ((e.ctrlKey || e.metaKey) && k === "z") { e.preventDefault(); e.stopPropagation(); undo(); return; }
      if (!selId) return;
      if (k === "delete" || k === "backspace") { e.preventDefault(); e.stopPropagation(); remove(); }
      if (k === "arrowleft" || k === "arrowright") {
        e.preventDefault(); e.stopPropagation();
        const step = (e.shiftKey ? 5 : 1) * (k === "arrowleft" ? -1 : 1);
        setGoods((gs) => gs.map((g) => (g.id === selId ? { ...g, x: Math.round((g.x + step) * 10) / 10 } : g)));
      }
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selId, readOnly, undo]);

  const perLevel = goodsPerLevel({ ...item, goods });
  const overlapIds = useMemo(() => goodsOverlapIds(goods), [goods]);
  const problemCount = goods.filter((g) => overlapIds.has(g.id) || goodProblems(item, g).length).length;

  return (
    <ERPModal open onClose={onClose} title={`จัดกระเป๋าบนชั้น — ${item.name}`} size="xl" storageKey="shop-planner-goods" hasUnsavedChanges={dirty && !readOnly}
      description={`${item.w}×${item.d}×${item.h} ซม. · วางได้กว้างจริง ${Math.round(inner)} ซม. · ${goods.length} ใบ`}
      footer={
        <div className="flex w-full flex-wrap items-center gap-2">
          {problemCount > 0 && <span className="flex items-center gap-1 text-xs text-rose-600"><Icon value="i:alert-triangle" /> มี {problemCount} ใบที่ล้น/ทับ/สูงเกินช่อง (กรอบแดง)</span>}
          <span className="flex-1" />
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm hover:bg-slate-50">{readOnly ? "ปิด" : "ยกเลิก"}</button>
          {!readOnly && <button type="button" disabled={!dirty} onClick={() => onApply(goods)} className="rounded-lg bg-indigo-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50">ใช้กับผัง</button>}
        </div>
      }>
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="space-y-2">
          <ShelfFront item={item} goods={goods} selId={selId} level={level} readOnly={readOnly} overlapIds={overlapIds}
            onSelect={(id) => { setSelId(id); const g = goods.find((x) => x.id === id); if (g) setLevel(g.level); }}
            onPickLevel={setLevel}
            onDragStart={() => setHist((h) => [...h.slice(-49), goodsRef.current])}
            onDrag={(id, x, lv) => setGoods((gs) => gs.map((g) => (g.id === id ? { ...g, x, level: lv } : g)))} />
          <div className="flex flex-wrap gap-1.5 text-[11px]">
            {perLevel.map((l) => (
              <button key={l.level.index} type="button" onClick={() => setLevel(l.level.index)}
                className={`rounded-md border px-2 py-1 ${level === l.level.index ? "border-indigo-400 bg-indigo-50 text-indigo-700" : "border-slate-200 bg-white text-slate-600"}`}>
                {l.level.label}: <b>{l.count}</b> ใบ · ใช้ {l.used}/{l.inner} ซม.{l.level.hang ? "" : ` · สูงได้ ${l.level.clear}`}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-3">
          {!readOnly && (
            <div className="space-y-2 rounded-lg border border-slate-200 p-2.5">
              <div className="text-sm font-medium">1. เลือกรุ่นสินค้า</div>
              <ParentSkuPicker value={picked} onChange={(v) => void pickProduct(v)} disableCreate placeholder="ค้นหารหัส / ชื่อรุ่น" />
              {loadingSize && <div className="text-xs text-slate-400">กำลังดูขนาด…</div>}
              {tpl && (
                <>
                  <div className="flex items-center gap-2">
                    {tpl.img && <img src={r2ImageUrl(tpl.img, 120) ?? ""} alt="" className="h-12 w-12 flex-none rounded border border-slate-100 object-contain" />}
                    <div className="min-w-0 text-xs"><div className="truncate font-medium">{tpl.code}</div><div className="truncate text-slate-500">{tpl.name}</div></div>
                  </div>
                  {tpl.est && <div className="rounded-md bg-amber-50 px-2 py-1.5 text-[11px] leading-relaxed text-amber-800">รุ่นนี้ยังไม่มีขนาดครบในข้อมูลสินค้า — ใส่ขนาดชั่วคราวด้านล่าง (ใช้เฉพาะผังนี้ ไม่แก้ข้อมูลสินค้า)</div>}
                  <div className="grid grid-cols-3 gap-1.5">
                    <NumField label="ยาว" value={tpl.L} min={1} max={300} onCommit={(v) => setTpl({ ...tpl, L: v })} />
                    <NumField label="สูง" value={tpl.H} min={1} max={300} onCommit={(v) => setTpl({ ...tpl, H: v })} />
                    <NumField label="หนา" value={tpl.T} min={1} max={300} onCommit={(v) => setTpl({ ...tpl, T: v })} />
                  </div>
                  <FaceToggle face={tpl.face} onChange={(face) => setTpl({ ...tpl, face })} />
                  <div className="text-sm font-medium">2. วางที่ {levels.find((l) => l.index === level)?.label ?? "-"}</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button type="button" onClick={addOne} className="rounded-md bg-indigo-600 px-2 py-1.5 text-xs font-medium text-white hover:bg-indigo-700">+ วาง 1 ใบ</button>
                    <button type="button" onClick={fill} className="rounded-md border border-indigo-300 bg-white px-2 py-1.5 text-xs text-indigo-700 hover:bg-indigo-50">เติมเต็มชั้นนี้</button>
                  </div>
                </>
              )}
              <div className="flex gap-1.5 border-t border-slate-100 pt-2">
                <button type="button" onClick={() => change(spreadLevel(item, goods, level))} className="flex-1 rounded-md border border-slate-200 px-2 py-1 text-xs hover:bg-slate-50">จัดระยะเท่ากัน</button>
                <button type="button" onClick={clearLevel} className="flex-1 rounded-md border border-slate-200 px-2 py-1 text-xs hover:bg-slate-50">ล้างชั้นนี้</button>
                <button type="button" onClick={undo} disabled={!hist.length} className="rounded-md border border-slate-200 px-2 py-1 text-xs hover:bg-slate-50 disabled:opacity-40" title="ย้อนกลับ (Ctrl+Z)"><Icon value="i:arrow-back-up" /></button>
              </div>
            </div>
          )}

          {sel ? (
            <div className="space-y-2 rounded-lg border border-indigo-200 bg-indigo-50/40 p-2.5">
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1 text-sm"><div className="truncate font-medium">{sel.code || sel.name}</div><div className="truncate text-[11px] text-slate-500">{sel.L}×{sel.H}×{sel.T} ซม.{sel.est ? " (ขนาดชั่วคราว)" : ""}</div></div>
                <button type="button" onClick={() => setSelId(null)} className="text-slate-400 hover:text-slate-600" aria-label="ยกเลิกเลือก"><Icon value="i:x" /></button>
              </div>
              {goodProblems(item, sel).length > 0 && <div className="text-[11px] text-rose-600">{goodProblems(item, sel).join(" · ")}</div>}
              {!readOnly && (
                <>
                  <FaceToggle face={sel.face} onChange={(face) => patchSel({ face })} />
                  <label className="block text-[11px] text-slate-500">ย้ายไปชั้น
                    <select className="mt-0.5 h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-sm" value={sel.level} onChange={(e) => { const lv = Number(e.target.value); const x = goodSlot(item, goods.filter((g) => g.id !== sel.id), lv, goodSpan(sel).w); patchSel({ level: lv, ...(x != null ? { x } : {}) }); setLevel(lv); }}>
                      {levels.map((l) => <option key={l.index} value={l.index}>{l.label}</option>)}
                    </select>
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    <NumField label="ยาว" value={sel.L} min={1} max={300} onCommit={(v) => patchSel({ L: v })} />
                    <NumField label="สูง" value={sel.H} min={1} max={300} onCommit={(v) => patchSel({ H: v })} />
                    <NumField label="หนา" value={sel.T} min={1} max={300} onCommit={(v) => patchSel({ T: v })} />
                  </div>
                  <div className="flex gap-1.5">
                    <button type="button" onClick={duplicate} className="flex-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs hover:bg-slate-50"><Icon value="i:copy" /> สำเนา</button>
                    <button type="button" onClick={() => remove()} className="flex-1 rounded-md border border-rose-200 bg-white px-2 py-1 text-xs text-rose-600 hover:bg-rose-50"><Icon value="i:trash" /> เอาออก</button>
                  </div>
                  <div className="text-[11px] text-slate-400">ลากในภาพเพื่อย้าย · ลูกศร ซ้าย/ขวา = ขยับ 1 ซม. (Shift = 5)</div>
                </>
              )}
            </div>
          ) : (
            <div className="rounded-lg bg-slate-50 px-2.5 py-2 text-[11px] leading-relaxed text-slate-500">กดกระเป๋าในภาพเพื่อเลือก · ลากเพื่อย้ายซ้าย-ขวา หรือลากขึ้น-ลงข้ามชั้น · กดชั้นว่างเพื่อเลือกชั้นที่จะวาง</div>
          )}
        </div>
      </div>
    </ERPModal>
  );
}

function FaceToggle({ face, onChange }: { face: Good["face"]; onChange: (f: Good["face"]) => void }) {
  return (
    <div className="flex rounded-md border border-slate-200 bg-white p-0.5 text-xs">
      {(["front", "side"] as const).map((f) => (
        <button key={f} type="button" onClick={() => onChange(f)} className={`flex-1 rounded px-2 py-1 ${face === f ? "bg-indigo-600 text-white" : "text-slate-600"}`}>{f === "front" ? "หันหน้า" : "หันข้าง (ประหยัดที่)"}</button>
      ))}
    </div>
  );
}

/** ภาพด้านหน้าชั้น (หน่วยซม. · y ขึ้นบน) */
function ShelfFront({ item, goods, selId, level, readOnly, overlapIds, onSelect, onPickLevel, onDragStart, onDrag }: {
  item: PlanItem; goods: Good[]; selId: string | null; level: number; readOnly?: boolean; overlapIds: Set<string>;
  onSelect: (id: string | null) => void; onPickLevel: (lv: number) => void; onDragStart: () => void; onDrag: (id: string, x: number, level: number) => void;
}) {
  const levels = shelfLevels(item);
  const inner = shelfInnerWidth(item);
  const side = (item.w - inner) / 2;
  const topY = Math.max(item.h, ...levels.map((l) => (l.hang ? l.y : l.y + l.clear)));
  const pad = 12;
  const W = item.w + pad * 2, H = topY + pad * 2;
  const sy = (y: number) => pad + topY - y;   // ซม. จากพื้นชิ้น → พิกัด svg
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<{ id: string; dx: number; started: boolean } | null>(null);
  const toCm = (e: RPE) => {
    const el = svgRef.current!;
    const pt = el.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
    const p = pt.matrixTransform(el.getScreenCTM()!.inverse());
    return { x: p.x - pad - side, y: pad + topY - p.y };
  };
  const levelAt = (y: number) => {
    const surf = levels.filter((l) => (l.hang ? true : l.y <= y + 4));
    return (surf.length ? surf.reduce((a, b) => (b.y > a.y ? b : a)) : levels[0]).index;
  };
  const down = (e: RPE, g: Good) => {
    e.stopPropagation();
    onSelect(g.id);
    if (readOnly) return;
    (e.target as Element).setPointerCapture?.(e.pointerId);
    drag.current = { id: g.id, dx: toCm(e).x - g.x, started: false };
  };
  const move = (e: RPE) => {
    const d = drag.current;
    if (!d) return;
    if (!d.started) { d.started = true; onDragStart(); }
    const p = toCm(e);
    onDrag(d.id, Math.round((p.x - d.dx) * 2) / 2, levelAt(p.y));
  };
  const up = () => { drag.current = null; };

  return (
    <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} className="max-h-[60vh] w-full touch-none select-none rounded-lg border border-slate-200 bg-[#f8f7f4]" onPointerMove={move} onPointerUp={up} onPointerCancel={up}
      onPointerDown={(e) => { const p = toCm(e); onPickLevel(levelAt(p.y)); onSelect(null); }} role="img" aria-label="ภาพด้านหน้าชั้นวาง">
      {/* โครง */}
      <rect x={pad} y={sy(item.h)} width={item.w} height={item.h} fill={item.color} fillOpacity={0.18} stroke="#78716c" strokeWidth={0.6} />
      {side > 0 && <>
        <rect x={pad} y={sy(item.h)} width={side} height={item.h} fill={item.color} />
        <rect x={pad + item.w - side} y={sy(item.h)} width={side} height={item.h} fill={item.color} />
      </>}
      {levels.map((l) => (
        <g key={l.index}>
          {l.index === level && !l.hang && <rect x={pad + side} y={sy(l.y + Math.min(l.clear, topY - l.y))} width={inner} height={Math.min(l.clear, topY - l.y)} fill="#6366f1" fillOpacity={0.06} />}
          {l.hang
            ? <line x1={pad} x2={pad + item.w} y1={sy(l.y)} y2={sy(l.y)} stroke="#57534e" strokeWidth={2} />
            : <rect x={pad + side} y={sy(l.y)} width={inner} height={2.5} fill={item.color} stroke="#57534e" strokeWidth={0.3} />}
          <text x={pad + item.w + 1.5} y={sy(l.y) - 1} fontSize={3.2} fill="#64748b">{l.label}</text>
        </g>
      ))}
      {/* กระเป๋า */}
      {goods.map((g) => {
        const lv = levels.find((l) => l.index === g.level);
        if (!lv) return null;
        const s = goodSpan(g);
        const x = pad + side + g.x - s.w / 2;
        const yb = lv.hang ? lv.y - 2 - g.H : lv.y;
        const bad = overlapIds.has(g.id) || goodProblems(item, g).length > 0;
        const selected = g.id === selId;
        const url = g.img ? r2ImageUrl(g.img, 300) : null;
        return (
          <g key={g.id} onPointerDown={(e) => down(e, g)} style={{ cursor: readOnly ? "pointer" : "grab" }}>
            <rect x={x} y={sy(yb + g.H)} width={s.w} height={g.H} fill={g.face === "side" ? "#a78b6d" : "#fff"} fillOpacity={g.face === "side" ? 0.9 : 0.6} rx={0.8} />
            {url && g.face === "front" && <image href={url} x={x} y={sy(yb + g.H)} width={s.w} height={g.H} preserveAspectRatio="xMidYMax meet" />}
            {g.face === "side" && s.w > 4 && <text x={x + s.w / 2} y={sy(yb + g.H / 2)} fontSize={Math.min(3, s.w * 0.4)} textAnchor="middle" fill="#fff" transform={`rotate(-90 ${x + s.w / 2} ${sy(yb + g.H / 2)})`}>{g.code}</text>}
            <rect x={x} y={sy(yb + g.H)} width={s.w} height={g.H} fill="none" rx={0.8}
              stroke={bad ? "#e11d48" : selected ? "#4f46e5" : g.est ? "#a78bfa" : "#a8a29e"} strokeWidth={bad || selected ? 0.9 : 0.35} strokeDasharray={g.est && !bad && !selected ? "1.5 1" : undefined} />
          </g>
        );
      })}
      <text x={pad} y={H - 2.5} fontSize={3.2} fill="#64748b">กว้าง {item.w} ซม. (วางได้ {Math.round(inner)}) · สูง {item.h} ซม.</text>
    </svg>
  );
}
