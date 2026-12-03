"use client";

/**
 * 🛋️ แอปจัดร้าน — ป๊อป "จัดกระเป๋าบนชั้น"
 *   รอบ 2: วางกระเป๋าจริงตามขนาดจริง · รอบ 4 (เจ้าของเลือก 2026-12-02 แบบ B):
 *   - พื้นหลัง = ภาพจริงของชิ้น (โมเดลที่อัป หรือทรงในคลัง) มองตรงจากฝั่งที่เลือก — plan-3d renderItemView
 *   - ปุ่มสลับฝั่ง หน้า / หลัง / ซ้าย / ขวา → วางกระเป๋าได้ทุกฝั่งของชิ้น
 *   - หมุนกระเป๋าทีละใบได้ทุกทิศ: หันหน้า · หันข้าง · หันหลัง · วางนอน · หมุนทีละ 15°
 *   - "ปรับระดับชั้น" ลากเส้นม่วงให้ตรงชั้นของโมเดล / เพิ่ม-ลบชั้น / กลับค่าตามทรง → item.levels
 *   - เลือกสินค้าเป็น SKU (SkuPicker ของกลาง) — รูปตามสีของ SKU · ขนาดจากรุ่นแม่ (ไม่มี = ใส่ชั่วคราว ใช้เฉพาะผังนี้)
 *   ย้อนกลับในป๊อปได้ (ปุ่ม/Ctrl+Z) · กด "ใช้" = 1 ขั้นในประวัติผัง · ปิดโดยยังไม่ใช้ = ถามก่อน
 *   กติกาทั้งหมดอยู่ lib/shop-planner (shelfLevels · goodSlot · fillLevel · spreadLevel · goodProblems · goodSpan)
 */
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent as RDE, type PointerEvent as RPE } from "react";
import { ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { SkuPicker, type SkuPickerValue } from "@/components/pickers";
import { SkuMultiPickerModal } from "@/components/sku-multi-picker";
import { useFileRefUrls } from "@/components/file-ref";
import { isTypingTarget } from "@/lib/board-kit";
import { shortcutKey } from "@/lib/shortcut-key";
import { r2ImageUrl } from "@/lib/r2-image";
import {
  bagSize, defaultShelfLevels, fillLevel, levelBox, levelSpan, goodHeight, goodProblems, goodSide, goodsOverlapIds, goodsPerLevel, goodSlot, goodSpan, goodYaw, MAX_GOODS, newId, shelfLevels, sideWidth, spreadLevel,
  SIDE_LABEL, type Good, type GoodSide, type LevelDef, type PlanItem, type ShelfLevel,
} from "@/lib/shop-planner";
import { NumField } from "./panels";
import { GoodsStage3D, renderItemView, type ShelfDropPoint } from "./plan-3d";
import { spCall } from "./use-shop-planner";

type Tpl = Omit<Good, "id" | "x" | "level">;
type SkuSize = { sku_id: string; id: string | null; parent_code: string | null; code: string; name: string; img: string | null; size_length_cm: number | null; size_height_cm: number | null; size_thickness_cm: number | null };
const SIDES: GoodSide[] = ["front", "back", "left", "right"];
/** กล่องฝาก (เจ้าของขอ 2026-12-02): SKU ที่เลือกไว้ พักรอจัด — จำไว้ทั้งการเปิดหน้า ใช้ข้ามชั้นได้ */
let trayMemory: Tpl[] = [];
/** SKU → รุ่นแม่ที่ให้ขนาด (โชว์ว่าขนาดมาจากไหน / ลิงก์ไปใส่ขนาด) */
const parentInfo = new Map<string, { pid: string | null; pcode: string | null }>();
const TRAY_MIME = "text/x-shop-tray";

export function ShelfGoodsModal({ item, readOnly, onClose, onApply }: {
  item: PlanItem; readOnly?: boolean; onClose: () => void;
  /** levels: undefined = ไม่ได้แตะ · null = กลับไปตามทรงในคลัง · number[] = ระดับที่ตั้งเอง */
  onApply: (goods: Good[], levels?: (number | LevelDef)[] | null) => void;
}) {
  const toast = useToast();
  const [goods, setGoods] = useState<Good[]>(() => item.goods ?? []);
  const [lvDraft, setLvDraft] = useState<(number | LevelDef)[] | null>(() => item.levels ?? null);
  const [hist, setHist] = useState<{ goods: Good[]; lv: (number | LevelDef)[] | null }[]>([]);
  const [selId, setSelId] = useState<string | null>(null);
  const [side, setSide] = useState<GoodSide>("front");
  const [editLv, setEditLv] = useState(false);
  // ภาพ 3D (หมุนดูรอบชั้น ลากวางบนผิวชั้น) · 2D = ภาพตรงทีละฝั่ง (ใช้ตอนปรับระดับชั้น) · จำค่าในเครื่อง
  const [mode3d, setMode3d] = useState(() => { try { return localStorage.getItem("shop-goods-view") !== "2d"; } catch { return true; } });
  const setView3d = (v: boolean) => { setMode3d(v); try { localStorage.setItem("shop-goods-view", v ? "3d" : "2d"); } catch { /* ไม่จำก็ได้ */ } };
  const show3d = mode3d && !editLv;
  const view = useMemo<PlanItem>(() => {
    const { levels: _l, ...rest } = item; void _l;
    return lvDraft ? { ...rest, levels: lvDraft } : rest;
  }, [item, lvDraft]);
  const levels = useMemo(() => shelfLevels(view), [view]);
  const [level, setLevel] = useState(levels[0]?.index ?? 0);
  const [tray, setTrayState] = useState<Tpl[]>(() => trayMemory);
  const setTray = (next: Tpl[]) => { trayMemory = next; setTrayState(next); };
  const [trayIdx, setTrayIdx] = useState<number | null>(() => (trayMemory.length ? 0 : null));
  const [multiOpen, setMultiOpen] = useState(false);
  const tpl = trayIdx != null ? tray[trayIdx] ?? null : null;
  const setTpl = (t: Tpl) => { if (trayIdx == null) return; setTray(tray.map((x, i) => (i === trayIdx ? t : x))); };
  const [loadingSize, setLoadingSize] = useState(false);
  const lvChanged = JSON.stringify(lvDraft) !== JSON.stringify(item.levels ?? null);
  const dirty = JSON.stringify(goods) !== JSON.stringify(item.goods ?? []) || lvChanged;
  const stateRef = useRef({ goods, lv: lvDraft }); stateRef.current = { goods, lv: lvDraft };
  const inner = sideWidth(view, side);

  const snap = useCallback(() => setHist((h) => [...h.slice(-49), { goods: stateRef.current.goods, lv: stateRef.current.lv }]), []);
  const change = useCallback((next: Good[]) => { snap(); setGoods(next); }, [snap]);
  const changeLv = useCallback((next: (number | LevelDef)[] | null) => { snap(); setLvDraft(next); }, [snap]);
  const undo = useCallback(() => {
    setHist((h) => { if (!h.length) return h; const last = h[h.length - 1]; setGoods(last.goods); setLvDraft(last.lv); return h.slice(0, -1); });
  }, []);

  // เลือก SKU (ทีละตัว หรือหลายตัว) → ดึงขนาด (รุ่นแม่) + รูป (SKU) → ใส่กล่องฝาก
  const addToTray = async (skus: SkuPickerValue[]) => {
    const fresh = skus.filter((p) => !tray.some((t) => t.sid === p.id));
    if (!fresh.length) { const i = tray.findIndex((t) => t.sid === skus[0]?.id); if (i >= 0) setTrayIdx(i); return; }
    setLoadingSize(true);
    const rows: SkuSize[] = [];
    for (let i = 0; i < fresh.length; i += 50) {
      const r = await spCall<SkuSize[]>(`/api/shop-planner/products?sku_ids=${fresh.slice(i, i + 50).map((p) => p.id).join(",")}`);
      if (r.error) toast.error(r.error);
      rows.push(...(r.data ?? []));
    }
    setLoadingSize(false);
    const add: Tpl[] = fresh.map((p) => {
      const row = rows.find((x) => x.sku_id === p.id);
      parentInfo.set(p.id, { pid: row?.id ?? null, pcode: row?.parent_code ?? null });
      const size = bagSize(row ?? {});
      return { pid: row?.id ?? null, sid: p.id, code: row?.code || p.code, name: row?.name || p.name, img: row?.img ?? p.image_key ?? null, L: size.L, H: size.H, T: size.T, face: "front", ...(size.est ? { est: true } : {}) };
    });
    const next = [...tray, ...add].slice(-60);
    setTray(next);
    setTrayIdx(next.length - add.length);
    if (add.length > 1) toast.success(`ใส่กล่องฝาก ${add.length} ตัว — ลากจากกล่องไปวางบนชั้น หรือกด "วาง 1 ใบ"`);
  };
  /** โหลดขนาดจากรุ่นแม่ใหม่ (หลังไปใส่ขนาดที่ข้อมูลสินค้าแล้ว) */
  const reloadSize = async () => {
    if (!tpl?.sid || trayIdx == null) return;
    const r = await spCall<SkuSize[]>(`/api/shop-planner/products?sku_ids=${tpl.sid}`);
    const row = r.data?.[0];
    if (!row) { toast.error(r.error ?? "โหลดขนาดไม่ได้"); return; }
    parentInfo.set(tpl.sid, { pid: row.id, pcode: row.parent_code });
    const size = bagSize(row);
    const { est: _e, ...rest } = tpl; void _e;
    setTpl({ ...rest, L: size.L, H: size.H, T: size.T, ...(size.est ? { est: true } : {}) });
    if (size.est) toast.error("รุ่นแม่ยังไม่มีขนาดครบ (ยาว + สูง)"); else toast.success(`ได้ขนาดจากรุ่นแม่แล้ว ${size.L}×${size.H}×${size.T} ซม.`);
  };
  const removeTray = (i: number) => {
    const removed = tray[i];
    const next = tray.filter((_, j) => j !== i);
    setTray(next);
    setTrayIdx(next.length ? Math.min(i, next.length - 1) : null);
    toast.undo(`เอา ${removed.code} ออกจากกล่องฝาก`, () => { setTray([...next.slice(0, i), removed, ...next.slice(i)]); setTrayIdx(i); });
  };
  /** ลากจากกล่องฝากมาวางตรงจุดที่ปล่อย */
  const dropTray = (i: number, x: number, lv: number) => {
    const t0 = tray[i];
    if (!t0 || readOnly) return;
    if (goods.length >= MAX_GOODS) { toast.error(`ชิ้นหนึ่งวางได้ไม่เกิน ${MAX_GOODS} ใบ`); return; }
    const g: Good = { ...sideTpl(t0), id: newId("g"), level: lv, x: Math.round(x * 2) / 2 };
    change([...goods, g]); setSelId(g.id); setLevel(lv); setTrayIdx(i);
  };
  /** ปล่อยจากกล่องฝากบนผิวชั้นในภาพ 3D (วางฝั่งหน้า · ความลึกตามจุดที่ปล่อย) */
  const dropTray3d = (i: number, p: ShelfDropPoint) => {
    const t0 = tray[i];
    if (!t0 || readOnly) return;
    if (goods.length >= MAX_GOODS) { toast.error(`ชิ้นหนึ่งวางได้ไม่เกิน ${MAX_GOODS} ใบ`); return; }
    const { side: _s, ...rest } = t0; void _s;
    const z = Math.max(0, Math.round((p.frontDist - goodSpan(rest).d / 2) * 2) / 2);
    const g: Good = { ...rest, id: newId("g"), level: p.level, x: Math.round(p.u * 2) / 2, ...(z > 1 ? { z } : {}) };
    change([...goods, g]); setSelId(g.id); setLevel(p.level); setSide("front"); setTrayIdx(i);
  };

  const sel = goods.find((g) => g.id === selId) ?? null;
  const patchSel = (p: Partial<Good>) => sel && change(goods.map((g) => (g.id === sel.id ? { ...g, ...p } : g)));
  const sideTpl = (t: Tpl): Tpl => {
    const { side: _s, ...rest } = t; void _s;
    return side === "front" ? rest : { ...rest, side };
  };
  const addOne = () => {
    if (!tpl) return;
    if (goods.length >= MAX_GOODS) { toast.error(`ชิ้นหนึ่งวางได้ไม่เกิน ${MAX_GOODS} ใบ`); return; }
    const t = sideTpl(tpl);
    const x = goodSlot(view, goods, level, goodSpan(t).w, 3, side);
    if (x == null) { toast.error("ชั้นนี้เต็มแล้ว — ลองหันข้าง หรือเลือกชั้นอื่น"); return; }
    const g: Good = { ...t, id: newId("g"), level, x };
    change([...goods, g]); setSelId(g.id);
  };
  const fill = () => {
    if (!tpl) return;
    const r = fillLevel(view, goods, level, sideTpl(tpl));
    if (!r.added) { toast.error("ชั้นนี้ไม่มีที่ว่างพอแล้ว"); return; }
    change(r.goods);
    toast.success(`เพิ่ม ${r.added} ใบ`);
  };
  const remove = (id = selId) => {
    if (!goods.some((x) => x.id === id)) return;
    change(goods.filter((x) => x.id !== id)); setSelId(null);
  };
  const duplicate = () => {
    if (!sel) return;
    const x = goodSlot(view, goods, sel.level, goodSpan(sel).w, 3, goodSide(sel));
    if (x == null) { toast.error("ชั้นนี้เต็มแล้ว"); return; }
    const g = { ...sel, id: newId("g"), x };
    change([...goods, g]); setSelId(g.id);
  };
  const onSide = goods.filter((g) => goodSide(g) === side);
  const clearLevel = () => { const n = onSide.filter((g) => g.level === level).length; if (!n) return; change(goods.filter((g) => !(g.level === level && goodSide(g) === side))); toast.undo(`ล้างชั้นนี้ ${n} ใบ`, undo); };

  // ปุ่มลัดในป๊อป
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target as HTMLElement | null) || readOnly) return;
      const k = shortcutKey(e);
      if ((e.ctrlKey || e.metaKey) && k === "z") { e.preventDefault(); e.stopPropagation(); undo(); return; }
      if (!selId) return;
      if (k === "delete" || k === "backspace") { e.preventDefault(); e.stopPropagation(); remove(); }
      if (k === "r") { e.preventDefault(); e.stopPropagation(); snap(); setGoods((gs) => gs.map((g) => (g.id === selId ? withYaw(g, goodYaw(g) + (e.shiftKey ? -15 : 15)) : g))); }
      if (k === "arrowleft" || k === "arrowright") {
        e.preventDefault(); e.stopPropagation();
        const step = (e.shiftKey ? 5 : 1) * (k === "arrowleft" ? -1 : 1);
        setGoods((gs) => gs.map((g) => (g.id === selId ? { ...g, x: Math.round((g.x + step) * 10) / 10 } : g)));
      }
      // ขึ้น = ดันเข้าไปลึกขึ้น · ลง = ดึงออกมาทางหน้า (ห่างขอบหน้า)
      if (k === "arrowup" || k === "arrowdown") {
        e.preventDefault(); e.stopPropagation();
        const step = (e.shiftKey ? 5 : 1) * (k === "arrowup" ? 1 : -1);
        setGoods((gs) => gs.map((g) => { if (g.id !== selId) return g; const z = Math.max(0, Math.round(((g.z ?? 0) + step) * 10) / 10); const { z: _z, ...rest } = g; void _z; return z ? { ...rest, z } : rest; }));
      }
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selId, readOnly, undo]);

  const perLevel = goodsPerLevel({ ...view, goods }, side);
  const overlapIds = useMemo(() => goodsOverlapIds(goods), [goods]);
  const problemCount = goods.filter((g) => overlapIds.has(g.id) || goodProblems(view, g).length).length;
  const sideCount = (s: GoodSide) => goods.filter((g) => goodSide(g) === s).length;

  // ภาพจริงของชิ้นจากฝั่งที่เลือก
  const modelUrls = useFileRefUrls(item.model ? [item.model.ref] : []);
  const modelUrl = item.model ? modelUrls[item.model.ref] ?? null : null;
  const [bg, setBg] = useState<string | null>(null);
  const bgKey = JSON.stringify([side, modelUrl, item.model?.ref, item.modelColor, view.w, view.d, view.h, view.color, view.cat, view.levels]);
  useEffect(() => {
    if (item.model && !modelUrl) return;   // รอลิงก์ไฟล์โมเดล
    let alive = true;
    setBg(null);
    const { goods: _g, ...bare } = view; void _g;
    renderItemView(bare, side, modelUrl).then((u) => { if (alive) setBg(u); }).catch(() => {});
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bgKey]);

  // ระดับชั้นปัจจุบันเป็นค่าเต็ม (สูง · เริ่มซ้าย · ยาว · ลึก · ถอยจากหน้า) — แก้ช่องไหนก็บันทึกเป็นระดับที่ตั้งเอง
  const defs: LevelDef[] = levels.map((l) => { const b = levelBox(view, l); return { y: l.y, x: b.x, w: b.w, d: b.d, inset: b.inset, ...(l.hang ? { hang: true } : {}) }; });
  const sortDefs = (a: LevelDef[]) => [...a].sort((p, q) => p.y - q.y);
  const setLvAt = (i: number, p: Partial<LevelDef>) => changeLv(sortDefs(defs.map((d, j) => (j === i ? { ...d, ...p } : d))));
  const liveLv = (i: number, p: Partial<LevelDef>) => setLvDraft(defs.map((d, j) => (j === i ? { ...d, ...p } : d)));

  return (
    <ERPModal open onClose={onClose} title={`จัดกระเป๋าบนชั้น — ${item.name}`} size="xl" storageKey="shop-planner-goods" hasUnsavedChanges={dirty && !readOnly}
      description={`${item.w}×${item.d}×${item.h} ซม. · ${SIDE_LABEL[side]} วางได้กว้าง ${Math.round(inner)} ซม. · ทั้งหมด ${goods.length} ใบ`}
      footer={
        <div className="flex w-full flex-wrap items-center gap-2">
          {problemCount > 0 && <span className="flex items-center gap-1 text-xs text-rose-600"><Icon value="i:alert-triangle" /> มี {problemCount} ใบที่ล้น/ทับ/สูงเกินช่อง (กรอบแดง)</span>}
          <span className="flex-1" />
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm hover:bg-slate-50">{readOnly ? "ปิด" : "ยกเลิก"}</button>
          {!readOnly && <button type="button" disabled={!dirty} onClick={() => onApply(goods, lvChanged ? lvDraft : undefined)} className="rounded-lg bg-indigo-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50">ใช้กับผัง</button>}
        </div>
      }>
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="flex rounded-lg border border-slate-200 bg-white p-0.5 text-xs">
              {SIDES.map((s) => (
                <button key={s} type="button" onClick={() => { setSide(s); setSelId(null); }} className={`rounded-md px-2.5 py-1 ${side === s ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-50"}`}>
                  {SIDE_LABEL[s].replace("ด้าน", "")}{sideCount(s) ? ` · ${sideCount(s)}` : ""}
                </button>
              ))}
            </div>
            <div className="flex rounded-lg border border-slate-200 bg-white p-0.5 text-xs">
              <button type="button" onClick={() => setView3d(true)} className={`rounded-md px-2.5 py-1 ${mode3d ? "bg-violet-600 text-white" : "text-slate-600 hover:bg-slate-50"}`}><Icon value="i:cube" /> 3D</button>
              <button type="button" onClick={() => setView3d(false)} className={`rounded-md px-2.5 py-1 ${!mode3d ? "bg-violet-600 text-white" : "text-slate-600 hover:bg-slate-50"}`}>ภาพตรง</button>
            </div>
            {!readOnly && levels.length > 0 && <button type="button" onClick={() => setEditLv((v) => !v)} className={`rounded-lg border px-2.5 py-1 text-xs ${editLv ? "border-violet-400 bg-violet-50 text-violet-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}><Icon value="i:adjustments-horizontal" /> {editLv ? "ปรับระดับชั้นอยู่" : "ปรับระดับชั้น"}</button>}
            <span className="text-[11px] text-slate-400">{editLv ? "ลากเส้นม่วงขึ้น-ลงให้ตรงชั้นของจริง" : "ภาพจริงของชิ้น มองตรงจากฝั่งที่เลือก"}</span>
          </div>
          {show3d ? (
            <GoodsStage3D item={{ ...view, goods }} modelUrl={modelUrl} selId={selId} readOnly={readOnly} height={440}
              onSelect={(id) => { setSelId(id); const g = goods.find((x) => x.id === id); if (g) { setLevel(g.level); setSide(goodSide(g)); } }}
              onDragStart={snap}
              onMoveGood={(id, p) => setGoods((gs) => gs.map((g) => { if (g.id !== id) return g; const { z: _z, ...rest } = g; void _z; return { ...rest, x: p.x, ...(p.z > 0 ? { z: p.z } : {}) }; }))}
              dropMime={TRAY_MIME}
              onDropTray={readOnly ? undefined : (e, p) => { const i = Number(e.dataTransfer?.getData(TRAY_MIME)); if (Number.isFinite(i)) dropTray3d(i, p); }} />
          ) : (
          <ShelfFront item={view} side={side} bg={bg} goods={onSide} selId={selId} level={level} readOnly={readOnly} overlapIds={overlapIds} editLevels={editLv && !readOnly}
            onSelect={(id) => { setSelId(id); const g = goods.find((x) => x.id === id); if (g) setLevel(g.level); }}
            onPickLevel={setLevel}
            onDragStart={snap}
            onDropTray={readOnly ? undefined : (e, x, lv) => { const i = Number(e.dataTransfer.getData(TRAY_MIME)); if (Number.isFinite(i)) dropTray(i, x, lv); }}
            onDrag={(id, x, lv) => setGoods((gs) => gs.map((g) => (g.id === id ? { ...g, x, level: lv } : g)))}
            onLevelDrag={(i, p) => liveLv(i, p)}
            onLevelDragEnd={() => setLvDraft((cur) => (cur ? sortDefs(cur.map((v) => (typeof v === "number" ? { y: v } : v))) : cur))} />
          )}
          {editLv ? (
            <div className="space-y-1.5 rounded-lg border border-violet-200 bg-violet-50/40 p-2">
              <div className="space-y-1">
                {defs.map((d, i) => (
                  <div key={i} className="grid grid-cols-[52px_72px_repeat(5,minmax(0,1fr))_20px] items-end gap-1">
                    <span className="pb-2 text-[11px] font-medium text-violet-700">{levels[i]?.label}</span>
                    <div className="flex rounded-md border border-slate-200 bg-white p-0.5 text-[11px]" title="วาง = ของตั้งบนผิว · แขวน = ของห้อยลงจากราว">
                      <button type="button" onClick={() => setLvAt(i, { hang: undefined })} className={`flex-1 rounded px-1 py-1 ${!d.hang ? "bg-violet-600 text-white" : "text-slate-600"}`}>วาง</button>
                      <button type="button" onClick={() => setLvAt(i, { hang: true })} className={`flex-1 rounded px-1 py-1 ${d.hang ? "bg-violet-600 text-white" : "text-slate-600"}`}>แขวน</button>
                    </div>
                    <NumField label="สูงจากพื้น" value={d.y} min={0} max={item.h} onCommit={(v) => setLvAt(i, { y: v })} />
                    <NumField label="เริ่มจากซ้าย" value={d.x ?? 0} min={0} max={item.w} onCommit={(v) => setLvAt(i, { x: v })} />
                    <NumField label="ยาว" value={d.w ?? item.w} min={1} max={item.w} onCommit={(v) => setLvAt(i, { w: v })} />
                    <NumField label="ลึก" value={d.d ?? item.d} min={1} max={item.d} onCommit={(v) => setLvAt(i, { d: v })} />
                    <NumField label="ถอยจากหน้า" value={d.inset ?? 0} min={0} max={item.d} onCommit={(v) => setLvAt(i, { inset: v })} />
                    <button type="button" disabled={defs.length <= 1} onClick={() => changeLv(defs.filter((_, j) => j !== i))} className="mb-1.5 text-slate-400 hover:text-rose-600 disabled:opacity-30" aria-label={`ลบ${levels[i]?.label ?? "ชั้น"}`}><Icon value="i:x" /></button>
                  </div>
                ))}
              </div>
              <div className="text-[11px] text-violet-700/80">ลากเส้นม่วง = ปรับความสูง · ลากหัวท้ายเส้น: ภาพด้านหน้า/หลัง = ปรับความยาว · ภาพด้านซ้าย/ขวา = ปรับความลึก/ถอยจากหน้า (ชั้นขั้นบันได: ชั้นบนสั้นกว่าและถอยเข้าไป)</div>
              <div className="flex flex-wrap gap-1.5">
                <button type="button" disabled={defs.length >= 12} onClick={() => { const top = defs[defs.length - 1]; const y = Math.min(item.h, Math.round((top?.y ?? 0) + Math.max(20, (item.h - (top?.y ?? 0)) / 2))); changeLv(sortDefs([...defs, { ...(top ?? {}), y }])); }} className="rounded-md border border-violet-300 bg-white px-2 py-1 text-xs text-violet-700 hover:bg-violet-50">+ เพิ่มชั้น</button>
                <button type="button" onClick={() => changeLv(null)} disabled={!lvDraft} className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs hover:bg-slate-50 disabled:opacity-40">กลับค่าตามทรง ({defaultShelfLevels(item).length || 1} ระดับ)</button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-1.5 text-[11px]">
              {perLevel.map((l) => (
                <button key={l.level.index} type="button" onClick={() => setLevel(l.level.index)}
                  className={`rounded-md border px-2 py-1 ${level === l.level.index ? "border-indigo-400 bg-indigo-50 text-indigo-700" : "border-slate-200 bg-white text-slate-600"}`}>
                  {l.level.label}: <b>{l.count}</b> ใบ · ใช้ {l.used}/{l.inner} ซม.{l.level.hang ? "" : ` · สูงได้ ${l.level.clear}`}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-3">
          {!readOnly && (
            <div className="space-y-2 rounded-lg border border-slate-200 p-2.5">
              <div className="flex items-center gap-2 text-sm font-medium">1. เลือกสินค้า (SKU)
                <button type="button" onClick={() => setMultiOpen(true)} className="ml-auto rounded-md border border-indigo-300 bg-indigo-50 px-2 py-0.5 text-xs font-normal text-indigo-700 hover:bg-indigo-100"><Icon value="i:checks" /> เลือกหลายตัว</button>
              </div>
              <SkuPicker value={null} onChange={(v) => { if (v) void addToTray([v]); }} placeholder="ค้นหารหัส SKU / ชื่อ (ใส่กล่องฝาก)" />
              {loadingSize && <div className="text-xs text-slate-400">กำลังดูขนาด…</div>}
              <div className="rounded-md border border-dashed border-slate-300 bg-slate-50/60 p-1.5">
                <div className="mb-1 flex items-center gap-1 text-[11px] text-slate-500"><Icon value="i:inbox" /> กล่องฝาก ({tray.length}) <span className="text-slate-400">· ลากไปวางบนชั้น · กดเพื่อเลือก</span>
                  {tray.length > 0 && <button type="button" onClick={() => { const old = tray; setTray([]); setTrayIdx(null); toast.undo("ล้างกล่องฝากแล้ว", () => { setTray(old); setTrayIdx(0); }); }} className="ml-auto text-slate-400 hover:text-rose-600">ล้าง</button>}
                </div>
                {tray.length ? (
                  <div className="grid max-h-44 grid-cols-3 gap-1 overflow-y-auto">
                    {tray.map((t, i) => (
                      <div key={t.sid ?? `${t.code}-${i}`} draggable onDragStart={(e) => { e.dataTransfer.setData(TRAY_MIME, String(i)); e.dataTransfer.effectAllowed = "copy"; }}
                        onClick={() => setTrayIdx(i)} title={`${t.code} · ${t.name}`}
                        className={`group relative cursor-grab rounded border bg-white p-0.5 text-center active:cursor-grabbing ${trayIdx === i ? "border-indigo-500 ring-1 ring-indigo-300" : "border-slate-200 hover:border-indigo-300"}`}>
                        {t.img ? <img src={r2ImageUrl(t.img, 120) ?? ""} alt="" draggable={false} className="h-12 w-full object-contain" /> : <div className="flex h-12 items-center justify-center text-[10px] text-slate-400">ไม่มีรูป</div>}
                        <div className="truncate text-[10px]">{t.code}</div>
                        {t.est && <span className="absolute left-0.5 top-0.5 rounded bg-amber-100 px-0.5 text-[9px] text-amber-800">ขนาด?</span>}
                        <button type="button" onClick={(e) => { e.stopPropagation(); removeTray(i); }} className="absolute right-0 top-0 hidden rounded-bl bg-white/90 px-1 text-slate-400 hover:text-rose-600 group-hover:block" aria-label={`เอา ${t.code} ออกจากกล่องฝาก`}><Icon value="i:x" /></button>
                      </div>
                    ))}
                  </div>
                ) : <div className="py-2 text-center text-[11px] text-slate-400">ยังว่าง — ค้นหาหรือ "เลือกหลายตัว" มาพักไว้ก่อน</div>}
              </div>
              {tpl && (
                <>
                  <div className="flex items-center gap-2">
                    {tpl.img && <img src={r2ImageUrl(tpl.img, 120) ?? ""} alt="" className="h-12 w-12 flex-none rounded border border-slate-100 object-contain" />}
                    <div className="min-w-0 text-xs"><div className="truncate font-medium">{tpl.code}</div><div className="truncate text-slate-500">{tpl.name}</div></div>
                  </div>
                  <SizeSource t={tpl} onReload={reloadSize} />
                  <div className="grid grid-cols-3 gap-1.5">
                    <NumField label="ยาว" value={tpl.L} min={1} max={300} onCommit={(v) => setTpl({ ...tpl, L: v })} />
                    <NumField label="สูง" value={tpl.H} min={1} max={300} onCommit={(v) => setTpl({ ...tpl, H: v })} />
                    <NumField label="หนา" value={tpl.T} min={1} max={300} onCommit={(v) => setTpl({ ...tpl, T: v })} />
                  </div>
                  <OrientControls g={tpl} onChange={(p) => setTpl({ ...tpl, ...p })} />
                  <div className="text-sm font-medium">2. วางที่ {levels.find((l) => l.index === level)?.label ?? "-"} · {SIDE_LABEL[side]}</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button type="button" onClick={addOne} className="rounded-md bg-indigo-600 px-2 py-1.5 text-xs font-medium text-white hover:bg-indigo-700">+ วาง 1 ใบ</button>
                    <button type="button" onClick={fill} className="rounded-md border border-indigo-300 bg-white px-2 py-1.5 text-xs text-indigo-700 hover:bg-indigo-50">เติมเต็มชั้นนี้</button>
                  </div>
                </>
              )}
              <div className="flex gap-1.5 border-t border-slate-100 pt-2">
                <button type="button" onClick={() => change(spreadLevel(view, goods, level, side))} className="flex-1 rounded-md border border-slate-200 px-2 py-1 text-xs hover:bg-slate-50">จัดระยะเท่ากัน</button>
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
              {goodProblems(view, sel).length > 0 && <div className="text-[11px] text-rose-600">{goodProblems(view, sel).join(" · ")}</div>}
              {sel.est && <div className="rounded-md bg-amber-50 px-2 py-1 text-[11px] text-amber-900"><Icon value="i:alert-triangle" /> ขนาดชั่วคราว — รุ่นแม่ยังไม่มีขนาด{sel.pid && <> · <a href={`/master/parent-skus?open=${sel.pid}`} target="_blank" rel="noreferrer" className="font-medium underline">ไปใส่ขนาด ↗</a></>}</div>}
              {!readOnly && (
                <>
                  <OrientControls g={sel} onChange={(p) => patchSel(p)} />
                  <div className="grid grid-cols-2 gap-1.5">
                    <NumField label="กลางใบห่างจากซ้าย" value={sel.x} min={-500} max={2000} onCommit={(v) => patchSel({ x: v })} />
                    <NumField label="ห่างขอบหน้า (ลึกเข้าไป)" value={sel.z ?? 0} min={0} max={500} onCommit={(v) => { const { z: _z, ...rest } = sel; void _z; change(goods.map((g) => (g.id === sel.id ? (v ? { ...rest, z: v } : rest) : g))); }} />
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <label className="block text-[11px] text-slate-500">ย้ายไปชั้น
                      <select className="mt-0.5 h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-sm" value={sel.level} onChange={(e) => { const lv = Number(e.target.value); const x = goodSlot(view, goods.filter((g) => g.id !== sel.id), lv, goodSpan(sel).w, 3, goodSide(sel)); patchSel({ level: lv, ...(x != null ? { x } : {}) }); setLevel(lv); }}>
                        {levels.map((l) => <option key={l.index} value={l.index}>{l.label}</option>)}
                      </select>
                    </label>
                    <label className="block text-[11px] text-slate-500">ย้ายไปฝั่ง
                      <select className="mt-0.5 h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-sm" value={goodSide(sel)} onChange={(e) => {
                        const s = e.target.value as GoodSide;
                        const others = goods.filter((g) => g.id !== sel.id);
                        const x = goodSlot(view, others, sel.level, goodSpan(sel).w, 3, s);
                        const { side: _s, ...rest } = sel; void _s;
                        change([...others, { ...rest, ...(s === "front" ? {} : { side: s }), ...(x != null ? { x } : {}) }]); setSide(s);
                      }}>
                        {SIDES.map((s) => <option key={s} value={s}>{SIDE_LABEL[s]}</option>)}
                      </select>
                    </label>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    <NumField label="ยาว" value={sel.L} min={1} max={300} onCommit={(v) => patchSel({ L: v })} />
                    <NumField label="สูง" value={sel.H} min={1} max={300} onCommit={(v) => patchSel({ H: v })} />
                    <NumField label="หนา" value={sel.T} min={1} max={300} onCommit={(v) => patchSel({ T: v })} />
                  </div>
                  <div className="flex gap-1.5">
                    <button type="button" onClick={duplicate} className="flex-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs hover:bg-slate-50"><Icon value="i:copy" /> สำเนา</button>
                    <button type="button" onClick={() => remove()} className="flex-1 rounded-md border border-rose-200 bg-white px-2 py-1 text-xs text-rose-600 hover:bg-rose-50"><Icon value="i:trash" /> เอาออก</button>
                  </div>
                  <div className="text-[11px] text-slate-400">ลากในภาพเพื่อย้าย · ลูกศรซ้าย/ขวา = ขยับ · ขึ้น/ลง = ลึกเข้า/ออก 1 ซม. (Shift = 5) · R = หมุน 15° (Shift+R = กลับ)</div>
                </>
              )}
            </div>
          ) : (
            <div className="rounded-lg bg-slate-50 px-2.5 py-2 text-[11px] leading-relaxed text-slate-500">กดกระเป๋าในภาพเพื่อเลือก · ลากเพื่อย้ายซ้าย-ขวา หรือลากขึ้น-ลงข้ามชั้น · กดชั้นว่างเพื่อเลือกชั้นที่จะวาง · สลับฝั่งด้วยปุ่ม หน้า/หลัง/ซ้าย/ขวา</div>
          )}
        </div>
      </div>
      <SkuMultiPickerModal open={multiOpen} onClose={() => setMultiOpen(false)} excludeIds={tray.map((t) => t.sid).filter((x): x is string => !!x)}
        title="เลือกสินค้าใส่กล่องฝาก" description="เลือกได้หลายตัว แล้วลากจากกล่องฝากไปวางบนชั้น"
        onConfirm={(skus) => { setMultiOpen(false); void addToTray(skus); }} />
    </ERPModal>
  );
}

/** บอกว่าขนาดมาจากรุ่นแม่ตัวไหน · ไม่มีขนาด = เตือนให้ไปใส่ที่รุ่นแม่ (ลิงก์) แล้วกดโหลดใหม่ */
function SizeSource({ t, onReload }: { t: Tpl; onReload: () => void }) {
  const info = t.sid ? parentInfo.get(t.sid) : undefined;
  const pid = info?.pid ?? t.pid;
  const pname = info?.pcode ? `รุ่นแม่ ${info.pcode}` : "รุ่นแม่";
  if (!t.est) return <div className="text-[11px] text-slate-500">ขนาดจาก{pname} (Parent SKU): {t.L}×{t.H}×{t.T} ซม.</div>;
  return (
    <div className="space-y-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-1.5 text-[11px] leading-relaxed text-amber-900">
      <div className="flex items-start gap-1"><Icon value="i:alert-triangle" /><span>{pid ? <><b>{pname}</b> ยังไม่มีขนาดครบ (ยาว + สูง)</> : "SKU นี้ยังไม่ได้ผูกรุ่นแม่ (Parent SKU)"} — ตอนนี้ใช้ขนาดชั่วคราว ใช้เฉพาะผังนี้</span></div>
      <div className="flex flex-wrap gap-1.5">
        {pid && <a href={`/master/parent-skus?open=${pid}`} target="_blank" rel="noreferrer" className="rounded border border-amber-400 bg-white px-1.5 py-0.5 font-medium text-amber-900 hover:bg-amber-100">ไปใส่ขนาดที่รุ่นแม่ ↗</a>}
        <button type="button" onClick={onReload} className="rounded border border-amber-300 bg-white px-1.5 py-0.5 hover:bg-amber-100"><Icon value="i:refresh" /> ใส่แล้ว โหลดขนาดใหม่</button>
      </div>
    </div>
  );
}

/** หมุนให้อยู่ 0-345 และตั้ง face ให้ตรง (ข้อมูลเก่าอ่าน face) */
function withYaw<T extends { yaw?: number; face: Good["face"] }>(g: T, yaw: number): T {
  const y = ((Math.round(yaw / 15) * 15) % 360 + 360) % 360;
  return { ...g, yaw: y, face: y % 180 === 90 ? "side" : "front" };
}

function OrientControls({ g, onChange }: { g: Pick<Good, "face" | "yaw" | "lay">; onChange: (p: Partial<Good>) => void }) {
  const y = goodYaw(g);
  const set = (v: number) => onChange(withYaw({ face: g.face, yaw: g.yaw }, v));
  const b = (on: boolean) => `rounded px-1.5 py-1 text-xs ${on ? "bg-indigo-600 text-white" : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`;
  return (
    <div className="space-y-1">
      <div className="grid grid-cols-4 gap-1">
        <button type="button" onClick={() => set(0)} className={b(y === 0)}>หันหน้า</button>
        <button type="button" onClick={() => set(90)} className={b(y === 90 || y === 270)}>หันข้าง</button>
        <button type="button" onClick={() => set(180)} className={b(y === 180)}>หันหลัง</button>
        <button type="button" onClick={() => onChange({ lay: g.lay ? undefined : true })} className={b(!!g.lay)}>วางนอน</button>
      </div>
      <div className="flex items-center gap-1 text-xs">
        <button type="button" onClick={() => set(y - 15)} className="rounded border border-slate-200 bg-white px-2 py-0.5 hover:bg-slate-50" aria-label="หมุนทวนเข็ม 15 องศา"><Icon value="i:arrow-back-up" /> 15°</button>
        <span className="flex-1 text-center text-slate-500">หมุน {y}°</span>
        <button type="button" onClick={() => set(y + 15)} className="rounded border border-slate-200 bg-white px-2 py-0.5 hover:bg-slate-50" aria-label="หมุนตามเข็ม 15 องศา">15° <Icon value="i:arrow-forward-up" /></button>
      </div>
    </div>
  );
}

/** ภาพตรงของชิ้นจากฝั่งที่เลือก (หน่วยซม. · y ขึ้นบน) — พื้นหลัง = ภาพจริง (bg) · ไม่มี = วาดโครงเอง */
function ShelfFront({ item, side, bg, goods, selId, level, readOnly, overlapIds, editLevels, onSelect, onPickLevel, onDragStart, onDrag, onLevelDrag, onLevelDragEnd, onDropTray }: {
  item: PlanItem; side: GoodSide; bg: string | null; goods: Good[]; selId: string | null; level: number; readOnly?: boolean; overlapIds: Set<string>; editLevels: boolean;
  onSelect: (id: string | null) => void; onPickLevel: (lv: number) => void; onDragStart: () => void; onDrag: (id: string, x: number, level: number) => void;
  onLevelDrag: (i: number, p: Partial<LevelDef>) => void; onLevelDragEnd: () => void;
  /** ปล่อยของจากกล่องฝาก — x (ซม. แบบ good.x) + ชั้นที่ปล่อย */
  onDropTray?: (e: RDE, x: number, level: number) => void;
}) {
  const [dropOver, setDropOver] = useState(false);
  const levels = shelfLevels(item);
  const fw = side === "front" || side === "back" ? item.w : item.d;
  const inner = sideWidth(item, side);
  const off = (fw - inner) / 2;
  const topY = Math.max(item.h, ...levels.map((l) => (l.hang ? l.y : l.y + Math.min(l.clear, 80))));
  const pad = 12;
  const W = fw + pad * 2, H = topY + pad * 2;
  const sy = (y: number) => pad + topY - y;
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<{ kind: "good"; id: string; dx: number; started: boolean } | { kind: "level"; i: number; started: boolean; end?: "l" | "r"; lv?: ShelfLevel } | null>(null);
  const span = (l: ShelfLevel) => levelSpan(item, l, side);
  const toCm = (e: { clientX: number; clientY: number }) => {
    const el = svgRef.current!;
    const pt = el.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
    const p = pt.matrixTransform(el.getScreenCTM()!.inverse());
    return { x: p.x - pad - off, y: pad + topY - p.y };
  };
  const levelAt = (y: number) => {
    const surf = levels.filter((l) => (l.hang ? true : l.y <= y + 4));
    return (surf.length ? surf.reduce((a, b) => (b.y > a.y ? b : a)) : levels[0])?.index ?? 0;
  };
  const down = (e: RPE, g: Good) => {
    e.stopPropagation();
    onSelect(g.id);
    if (readOnly) return;
    (e.target as Element).setPointerCapture?.(e.pointerId);
    drag.current = { kind: "good", id: g.id, dx: toCm(e).x - g.x, started: false };
  };
  const downLevel = (e: RPE, i: number, end?: "l" | "r") => {
    e.stopPropagation();
    (e.target as Element).setPointerCapture?.(e.pointerId);
    drag.current = { kind: "level", i, started: false, end, lv: levels.find((l) => l.index === i) };
  };
  const move = (e: RPE) => {
    const d = drag.current;
    if (!d) return;
    if (!d.started) { d.started = true; onDragStart(); }
    const p = toCm(e);
    if (d.kind === "level") {
      const r2 = (v: number) => Math.round(v * 2) / 2;
      if (!d.end || !d.lv) { onLevelDrag(d.i, { y: Math.max(0, Math.min(item.h, r2(p.y))) }); return; }
      // หัว/ท้ายเส้น = ปรับความยาว (ภาพด้านหน้า: x จากซ้าย · ด้านหลัง: กลับด้าน)
      const b = levelBox(item, d.lv);
      if (side === "left" || side === "right") {
        // ภาพด้านข้าง: หัว/ท้ายเส้น = ขอบหน้า (ถอยจากหน้า) / ขอบหลัง (ลึก)
        const fr = Math.max(0, Math.min(item.d, r2(side === "left" ? item.d - p.x : p.x)));
        const frontEnd = side === "left" ? d.end === "r" : d.end === "l";
        if (frontEnd) onLevelDrag(d.i, { inset: Math.min(fr, b.inset + b.d - 5), d: Math.max(5, b.inset + b.d - fr) });
        else onLevelDrag(d.i, { d: Math.max(5, fr - b.inset) });
        return;
      }
      const W = inner;
      const u = Math.max(0, Math.min(W, r2(side === "back" ? W - p.x : p.x)));
      const leftEnd = side === "back" ? d.end === "r" : d.end === "l";
      if (leftEnd) onLevelDrag(d.i, { x: Math.min(u, b.x + b.w - 5), w: Math.max(5, b.x + b.w - u) });
      else onLevelDrag(d.i, { w: Math.max(5, u - b.x) });
      return;
    }
    else onDrag(d.id, Math.round((p.x - d.dx) * 2) / 2, levelAt(p.y));
  };
  const up = () => { if (drag.current?.kind === "level" && drag.current.started) onLevelDragEnd(); drag.current = null; };

  return (
    <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} className={`max-h-[60vh] w-full touch-none select-none rounded-lg border bg-[#f8f7f4] ${dropOver ? "border-indigo-400 ring-2 ring-indigo-200" : "border-slate-200"}`} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
      onDragOver={(e) => { if (!onDropTray || !e.dataTransfer.types.includes(TRAY_MIME)) return; e.preventDefault(); e.dataTransfer.dropEffect = "copy"; if (!dropOver) setDropOver(true); }}
      onDragLeave={() => setDropOver(false)}
      onDrop={(e) => { if (!onDropTray || !e.dataTransfer.types.includes(TRAY_MIME)) return; e.preventDefault(); setDropOver(false); const p = toCm(e); onDropTray(e, p.x, levelAt(p.y)); }}
      onPointerDown={(e) => { const p = toCm(e); onPickLevel(levelAt(p.y)); onSelect(null); }} role="img" aria-label={`ภาพ${SIDE_LABEL[side]}ของชิ้น`}>
      {bg ? <image href={bg} x={pad} y={sy(item.h)} width={fw} height={item.h} preserveAspectRatio="none" />
        : <rect x={pad} y={sy(item.h)} width={fw} height={item.h} fill={item.color} fillOpacity={0.18} stroke="#78716c" strokeWidth={0.6} />}
      {levels.map((l) => (
        <g key={l.index}>
          {l.index === level && !l.hang && !editLevels && <rect x={pad + off + span(l).u0} y={sy(l.y + Math.min(l.clear, topY - l.y))} width={span(l).len} height={Math.min(l.clear, topY - l.y)} fill="#6366f1" fillOpacity={0.08} />}
          {editLevels && <line x1={pad} x2={pad + fw} y1={sy(l.y)} y2={sy(l.y)} stroke="#c4b5fd" strokeWidth={0.4} strokeDasharray="1 2" />}
          <line x1={pad + off + span(l).u0} x2={pad + off + span(l).u0 + span(l).len} y1={sy(l.y)} y2={sy(l.y)} stroke={editLevels || bg ? "#7c3aed" : "#57534e"} strokeWidth={editLevels ? 0.9 : 0.5} strokeDasharray={bg || editLevels ? "3 2" : undefined} />
          {editLevels && <rect x={pad + off + span(l).u0} y={sy(l.y) - 1.5} width={span(l).len} height={3} fill="transparent" style={{ cursor: "ns-resize" }} onPointerDown={(e) => downLevel(e, l.index)} />}
          {editLevels && <>
            <rect x={pad + off + span(l).u0 - 1.6} y={sy(l.y) - 1.6} width={3.2} height={3.2} fill="#fff" stroke="#7c3aed" strokeWidth={0.6} style={{ cursor: "ew-resize" }} onPointerDown={(e) => downLevel(e, l.index, "l")} />
            <rect x={pad + off + span(l).u0 + span(l).len - 1.6} y={sy(l.y) - 1.6} width={3.2} height={3.2} fill="#fff" stroke="#7c3aed" strokeWidth={0.6} style={{ cursor: "ew-resize" }} onPointerDown={(e) => downLevel(e, l.index, "r")} />
          </>}
          {editLevels && <circle cx={pad + fw + 3} cy={sy(l.y)} r={2.4} fill="#7c3aed" style={{ cursor: "ns-resize" }} onPointerDown={(e) => downLevel(e, l.index)} />}
          <text x={pad + fw + (editLevels ? 6.5 : 1.5)} y={sy(l.y) - 1} fontSize={3.2} fill={editLevels ? "#7c3aed" : "#64748b"}>{l.label}{editLevels ? ` ${l.y}` : ""}</text>
        </g>
      ))}
      {[...goods].sort((a, b) => (b.z ?? 0) - (a.z ?? 0)).map((g) => {
        const lv = levels.find((l) => l.index === g.level);
        if (!lv) return null;
        const s = goodSpan(g);
        const h = goodHeight(g);
        const yaw = goodYaw(g);
        const x = pad + off + g.x - s.w / 2;
        const yb = lv.hang ? lv.y - 2 - h : lv.y;
        const bad = overlapIds.has(g.id) || goodProblems(item, g).length > 0;
        const selected = g.id === selId;
        const showImg = yaw === 0 && !g.lay;
        const url = showImg && g.img ? r2ImageUrl(g.img, 300) : null;
        return (
          <g key={g.id} onPointerDown={(e) => down(e, g)} style={{ cursor: readOnly ? "pointer" : "grab" }} opacity={g.z && !selected ? Math.max(0.45, 1 - g.z / 80) : 1}>
            <rect x={x} y={sy(yb + h)} width={s.w} height={h} fill={showImg ? "#fff" : "#a78b6d"} fillOpacity={showImg ? 0.6 : 0.9} rx={0.8} />
            {url && <image href={url} x={x} y={sy(yb + h)} width={s.w} height={h} preserveAspectRatio="xMidYMax meet" />}
            {!showImg && s.w > 4 && <text x={x + s.w / 2} y={sy(yb + h / 2)} fontSize={Math.min(3, s.w * 0.35, h * 0.6)} textAnchor="middle" dominantBaseline="middle" fill="#fff"
              transform={yaw % 180 === 90 && !g.lay ? `rotate(-90 ${x + s.w / 2} ${sy(yb + h / 2)})` : undefined}>{g.lay ? "นอน" : yaw === 180 ? "หลัง" : g.code}</text>}
            <rect x={x} y={sy(yb + h)} width={s.w} height={h} fill="none" rx={0.8}
              stroke={bad ? "#e11d48" : selected ? "#4f46e5" : g.est ? "#a78bfa" : "#a8a29e"} strokeWidth={bad || selected ? 0.9 : 0.35} strokeDasharray={g.est && !bad && !selected ? "1.5 1" : undefined} />
          </g>
        );
      })}
      <text x={pad} y={H - 2.5} fontSize={3.2} fill="#64748b">{SIDE_LABEL[side]} · กว้าง {fw} ซม. (วางได้ {Math.round(inner)}) · สูง {item.h} ซม.</text>
    </svg>
  );
}
