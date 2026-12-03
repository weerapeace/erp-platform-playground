"use client";

/**
 * ของในชั้นวาง (คลัง 3D · เจ้าของเลือก 2026-12-03 แบบ A + B · ข้อเสนอ 1-6)
 *   RackContents      = แผง "ของในชั้นวาง R-03": แบบ A รายการตามระดับ / แบบ B ตารางช่อง (สลับได้ จำในเครื่อง)
 *                       ใส่ของตรงในช่อง (เลือกสินค้าจากระบบ + จำนวน) · แก้จำนวน · ย้ายข้ามช่อง/เข้ากล่อง (บางส่วนได้) · ลบ (ถังขยะ) · ของในกล่องโชว์รวมด้วย
 *   FloorContentsModal = ของทั้งชั้นตึก (ทุกชั้นวาง + ทุกกอง) ค้นได้ · กดแถว = ไปที่ช่อง/กล่อง · ส่งออก Excel (ของกลาง lib/export)
 * แผงนี้ไม่ยิง API เอง — เรียก BinOps จาก warehouse-view.tsx (บันทึกทันที + ปุ่มย้อนในแจ้งผล)
 * แค่จดไว้ในผัง ยังไม่ตัด/เพิ่มสต็อกจริง
 */
import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/icon";
import { SkuPicker, type SkuPickerValue } from "@/components/pickers";
import { HoverImage } from "@/components/hover-image";
import { ERPModal } from "@/components/modal";
import { exportTable } from "@/lib/export";
import {
  rackLines, binCounts, binCode, boxesOfStack, floorContents,
  type WhRack, type WhBox, type WhBinItem, type WhLayoutTree, type WhBuilding, type WhFloor, type WhRackLine, type WhFloorContentRow,
} from "@/lib/warehouse-layout";

export type BinSpot = { rack_id: string; level: number; bin: number };
export type BinOps = {
  add: (spot: BinSpot, sku: SkuPickerValue, qty: number) => Promise<boolean>;
  update: (item: WhBinItem, patch: { qty?: number; note?: string }) => void;
  move: (item: WhBinItem, to: BinSpot | { box_id: string }, qty: number) => void;
  remove: (item: WhBinItem) => void;
};

const card = "rounded-xl border border-slate-200 bg-white p-3";
const btn = "inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-40";
const input = "h-8 w-full rounded-lg border border-slate-200 px-2 text-sm focus:border-blue-400 focus:outline-none";
const fmt = (n: number) => (Math.round(n * 1000) / 1000).toLocaleString("th-TH");
const VIEW_KEY = "wh3d.rackContentsView";
const range = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

function useView(): ["list" | "grid", (v: "list" | "grid") => void] {
  const [v, setV] = useState<"list" | "grid">("list");
  useEffect(() => { try { const s = window.localStorage.getItem(VIEW_KEY); if (s === "list" || s === "grid") setV(s); } catch { /* ไม่เป็นไร */ } }, []);
  return [v, (x) => { setV(x); try { window.localStorage.setItem(VIEW_KEY, x); } catch { /* ไม่เป็นไร */ } }];
}

export function RackContents({ rack, tree, items, boxes, building, floor, ops, selLevel, selBin, onSelectBin, onSelectBox }: {
  rack: WhRack; tree: WhLayoutTree; items: WhBinItem[]; boxes: WhBox[]; building: WhBuilding; floor: WhFloor;
  /** ไม่ส่ง = ดูอย่างเดียว (ไม่มีสิทธิ์จัดผัง) */
  ops?: BinOps;
  selLevel?: number; selBin?: number;
  onSelectBin: (level: number, bin: number) => void;
  onSelectBox: (id: string) => void;
}) {
  const [view, setView] = useView();
  const lines = useMemo(() => rackLines(rack.id, items, boxes), [rack.id, items, boxes]);
  const counts = useMemo(() => binCounts(rack.id, items, boxes), [rack.id, items, boxes]);
  const emptyBoxes = boxes.filter((b) => b.rack_id === rack.id && !(b.contents ?? []).length);
  const nBoxes = boxes.filter((b) => b.rack_id === rack.id).length;
  const [moving, setMoving] = useState<string | null>(null);
  const hasSel = !!selLevel && !!selBin;

  const row = (x: WhRackLine, i: number, showBin: boolean) => (
    <LineRow key={x.kind === "bin" ? x.line.id : `${x.box.id}:${i}`} x={x} showBin={showBin} ops={ops} onSelectBox={onSelectBox}
      moving={x.kind === "bin" && moving === x.line.id} onMove={(on) => setMoving(on && x.kind === "bin" ? x.line.id : null)}
      tree={tree} rack={rack} boxes={boxes} />
  );
  const emptyBoxRow = (b: WhBox) => (
    <button key={b.id} type="button" onClick={() => onSelectBox(b.id)} className="flex w-full items-center gap-1.5 border-t border-slate-100 py-1 text-left text-sm text-slate-500 hover:bg-slate-50">
      <span className="w-9 shrink-0 rounded bg-slate-100 px-1 text-center text-[11px]">ช.{b.bin}</span>
      <Icon name="package" className="text-slate-400" /><span className="flex-1 truncate">กล่อง {b.code} · กล่องว่าง</span>
    </button>
  );

  return (
    <div className={card}>
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1 text-sm font-semibold text-slate-800">ของในชั้นวาง {rack.code}
          <span className="ml-1 text-xs font-normal text-slate-500">· {lines.filter((l) => l.kind === "bin").length + lines.filter((l) => l.kind === "box").length} รายการ{nBoxes ? ` · ${nBoxes} กล่อง` : ""}</span>
        </div>
        <div className="inline-flex shrink-0 overflow-hidden rounded-lg border border-slate-200 text-xs">
          <button type="button" onClick={() => setView("list")} className={`h-7 px-2 ${view === "list" ? "bg-blue-50 text-blue-700" : "bg-white text-slate-600"}`} title="แบบ A: รายการตามระดับ"><Icon name="list-details" /></button>
          <button type="button" onClick={() => setView("grid")} className={`h-7 px-2 ${view === "grid" ? "bg-blue-50 text-blue-700" : "bg-white text-slate-600"}`} title="แบบ B: ตารางช่อง"><Icon name="layout-grid" /></button>
        </div>
        <a href={`/inventory/layout/rack-labels?ids=${rack.id}`} target="_blank" rel="noopener" className={`${btn} h-7 w-7 shrink-0 px-0`} title="พิมพ์ป้ายติดชั้นวาง (QR + ของในแต่ละระดับ)" aria-label="พิมพ์ป้ายติดชั้นวาง"><Icon name="printer" /></a>
      </div>

      {ops && <AddBar rack={rack} ops={ops} level={selLevel} bin={selBin} onSpot={onSelectBin} />}

      {view === "list" ? (
        <div className="mt-2">
          {range(rack.levels).reverse().map((lv) => {
            const ls = lines.filter((x) => x.level === lv);
            const eb = emptyBoxes.filter((b) => b.level === lv);
            if (!ls.length && !eb.length) return <div key={lv} className="py-0.5 text-[11px] text-slate-400">ระดับ {lv}{lv === rack.levels ? " (บนสุด)" : lv === 1 ? " (ล่าง)" : ""} · ว่าง</div>;
            return (
              <div key={lv} className="pb-1 pt-1.5">
                <div className="text-xs font-medium text-slate-600">ระดับ {lv}{lv === rack.levels ? " (บนสุด)" : lv === 1 ? " (ล่าง)" : ""} · {ls.length + eb.length} รายการ</div>
                {ls.map((x, i) => row(x, i, true))}
                {eb.map(emptyBoxRow)}
              </div>
            );
          })}
          {!lines.length && !emptyBoxes.length && <p className="mt-1 text-xs text-slate-500">ชั้นวางนี้ยังว่าง{ops ? " — เลือกระดับ/ช่องแล้วค้นสินค้าด้านบนเพื่อใส่ของ" : ""}</p>}
        </div>
      ) : (
        <div className="mt-2">
          <div className="space-y-1">
            {range(rack.levels).reverse().map((lv) => (
              <div key={lv} className="flex items-center gap-1.5">
                <span className="w-12 shrink-0 text-[11px] text-slate-500">ระดับ {lv}</span>
                <div className="grid flex-1 gap-1" style={{ gridTemplateColumns: `repeat(${rack.bins}, minmax(0, 1fr))` }}>
                  {range(rack.bins).map((bn) => {
                    const n = counts.get(`${lv}:${bn}`) ?? 0;
                    const on = selLevel === lv && selBin === bn;
                    return (
                      <button key={bn} type="button" onClick={() => onSelectBin(lv, bn)} title={`ระดับ ${lv} ช่อง ${bn}`}
                        className={`h-9 rounded-md border text-[11px] ${on ? "border-blue-500 ring-1 ring-blue-400" : ""} ${n ? "border-emerald-300 bg-emerald-50 font-medium text-emerald-800" : "border-slate-200 bg-white text-slate-400 hover:bg-slate-50"}`}>
                        {n ? `${n} รายการ` : `ช่อง ${bn}`}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
          {hasSel ? (
            <div className="mt-2 rounded-lg bg-slate-50 p-2">
              <div className="font-mono text-xs text-slate-600">{binCode(building, floor, rack, selLevel!, selBin!)}</div>
              {lines.filter((x) => x.level === selLevel && x.bin === selBin).map((x, i) => row(x, i, false))}
              {emptyBoxes.filter((b) => b.level === selLevel && b.bin === selBin).map(emptyBoxRow)}
              {!(counts.get(`${selLevel}:${selBin}`)) && <div className="mt-1 text-xs text-slate-500">ช่องนี้ยังว่าง</div>}
            </div>
          ) : <p className="mt-2 text-xs text-slate-500">แตะช่องเพื่อดูของข้างใน · ช่องสีเขียว = มีของ</p>}
        </div>
      )}
      <p className="mt-2 text-[11px] text-slate-400">จดไว้ในผังเท่านั้น ยังไม่ตัด/เพิ่มสต็อกจริง{ops ? " · ลบแล้วกู้ได้จากถังขยะ / ปุ่มย้อนในแจ้งผล" : ""}</p>
    </div>
  );
}

/** แถบใส่ของ: ระดับ + ช่อง + สินค้า + จำนวน → ใส่ */
function AddBar({ rack, ops, level, bin, onSpot }: { rack: WhRack; ops: BinOps; level?: number; bin?: number; onSpot: (l: number, b: number) => void }) {
  const [lv, setLv] = useState(level ?? 1), [bn, setBn] = useState(bin ?? 1);
  const [sku, setSku] = useState<SkuPickerValue | null>(null);
  const [qty, setQty] = useState("1");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (level) setLv(level); if (bin) setBn(bin); }, [level, bin]);
  const L = Math.min(lv, rack.levels), B = Math.min(bn, rack.bins);
  const submit = async () => {
    const q = Number(qty);
    if (!sku) { setErr("เลือกสินค้าก่อน"); return; }
    if (!(q > 0)) { setErr("จำนวนต้องมากกว่า 0"); return; }
    setBusy(true); setErr(null);
    const ok = await ops.add({ rack_id: rack.id, level: L, bin: B }, sku, q);
    setBusy(false);
    if (ok) { setSku(null); setQty("1"); }
  };
  return (
    <div className="mt-2 rounded-lg border border-dashed border-slate-300 p-2">
      <div className="grid grid-cols-2 gap-1.5">
        <select className={input} value={L} onChange={(e) => { setLv(Number(e.target.value)); onSpot(Number(e.target.value), B); }} aria-label="ระดับ">{range(rack.levels).reverse().map((l) => <option key={l} value={l}>ระดับ {l}</option>)}</select>
        <select className={input} value={B} onChange={(e) => { setBn(Number(e.target.value)); onSpot(L, Number(e.target.value)); }} aria-label="ช่อง">{range(rack.bins).map((b) => <option key={b} value={b}>ช่อง {b}</option>)}</select>
      </div>
      <div className="mt-1.5"><SkuPicker value={sku} placeholder="ค้นสินค้า รหัส/ชื่อ/ยิงบาร์โค้ด" salesOnly={false} onChange={(v) => { setSku(v); setErr(null); }} /></div>
      <div className="mt-1.5 flex items-center gap-1.5">
        <input className={`${input} w-20 text-center`} inputMode="decimal" value={qty} onChange={(e) => { setQty(e.target.value); setErr(null); }} onKeyDown={(e) => { if (e.key === "Enter") void submit(); }} aria-label="จำนวน" />
        <span className="w-10 truncate text-xs text-slate-500">{sku?.uom_name ?? ""}</span>
        <button type="button" className={`${btn} flex-1 border-blue-200 text-blue-700`} disabled={busy} onClick={() => void submit()}><Icon name="plus" />{busy ? "กำลังใส่…" : `ใส่ลงช่อง ${L}-${B}`}</button>
      </div>
      {err && <p className="mt-1 text-xs text-red-600">{err}</p>}
    </div>
  );
}

function LineRow({ x, showBin, ops, onSelectBox, moving, onMove, tree, rack, boxes }: {
  x: WhRackLine; showBin: boolean; ops?: BinOps; onSelectBox: (id: string) => void; moving: boolean; onMove: (on: boolean) => void;
  tree: WhLayoutTree; rack: WhRack; boxes: WhBox[];
}) {
  const l = x.line;
  return (
    <div className="border-t border-slate-100 py-1">
      <div className="flex items-center gap-1.5 text-sm">
        {showBin && <span className="w-9 shrink-0 rounded bg-slate-100 px-1 text-center text-[11px] text-slate-600">ช.{x.bin}</span>}
        <HoverImage url={l.image_url ?? null} size={26} fallback="" />
        <span className="min-w-0 flex-1 truncate" title={`${l.code} ${l.name}`}><span className="font-mono text-[11px] text-slate-500">{l.code}</span> {l.name}</span>
        {x.kind === "box" ? (
          <>
            <button type="button" onClick={() => onSelectBox(x.box.id)} className="shrink-0 rounded bg-amber-50 px-1.5 text-[11px] text-amber-800 hover:bg-amber-100" title="ดูกล่องนี้">{x.box.code}</button>
            <span className="shrink-0 text-sm font-medium">{fmt(l.qty)}</span>
            <span className="w-8 shrink-0 truncate text-[11px] text-slate-500">{l.unit ?? ""}</span>
          </>
        ) : ops ? (
          <>
            <input className="h-7 w-14 shrink-0 rounded-md border border-slate-200 px-1 text-center text-sm" inputMode="decimal" defaultValue={l.qty} key={`${x.line.id}:${l.qty}`} aria-label="จำนวน"
              onBlur={(e) => { const q = Number(e.target.value); if (q > 0 && q !== l.qty) ops.update(x.line, { qty: q }); else e.target.value = String(l.qty); }}
              onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
            <span className="w-8 shrink-0 truncate text-[11px] text-slate-500">{l.unit ?? ""}</span>
            <button type="button" onClick={() => onMove(!moving)} className={`shrink-0 ${moving ? "text-blue-600" : "text-slate-400 hover:text-slate-700"}`} title="ย้ายไปช่องอื่น / เข้ากล่อง" aria-label="ย้าย"><Icon name="arrows-exchange" /></button>
            <button type="button" onClick={() => ops.remove(x.line)} className="shrink-0 text-slate-400 hover:text-red-600" title="ลบ (กู้ได้จากถังขยะ)" aria-label="ลบ"><Icon name="trash" /></button>
          </>
        ) : (
          <>
            <span className="shrink-0 text-sm font-medium">{fmt(l.qty)}</span>
            <span className="w-8 shrink-0 truncate text-[11px] text-slate-500">{l.unit ?? ""}</span>
          </>
        )}
      </div>
      {moving && ops && x.kind === "bin" && <MoveForm item={x.line} tree={tree} rack={rack} boxes={boxes} onMove={(to, q) => { ops.move(x.line, to, q); onMove(false); }} onCancel={() => onMove(false)} />}
    </div>
  );
}

/** ย้ายของ (ข้อเสนอ 6): ไปช่องอื่น (ชั้นวางเดิมหรือชั้นวางอื่นในชั้นเดียวกัน) หรือเข้ากล่อง · ย้ายบางส่วนได้ */
function MoveForm({ item, tree, rack, boxes, onMove, onCancel }: { item: WhBinItem; tree: WhLayoutTree; rack: WhRack; boxes: WhBox[]; onMove: (to: BinSpot | { box_id: string }, qty: number) => void; onCancel: () => void }) {
  const racks = tree.racks.filter((r) => r.floor_id === rack.floor_id).sort((a, b) => a.code.localeCompare(b.code, "th", { numeric: true }));
  const floorBoxes = boxes.filter((b) => b.floor_id === rack.floor_id);
  const stacks = new Map(tree.items.filter((x) => x.kind === "box_stack").map((x) => [x.id, x.label || "?"]));
  const rackCode = new Map(racks.map((r) => [r.id, r.code]));
  const [target, setTarget] = useState(`r:${rack.id}`);
  const tr = target.startsWith("r:") ? racks.find((r) => r.id === target.slice(2)) : undefined;
  const [lv, setLv] = useState(item.level), [bn, setBn] = useState(item.bin);
  const [qty, setQty] = useState(String(item.qty));
  const [err, setErr] = useState<string | null>(null);
  const go = () => {
    const q = Number(qty);
    if (!(q > 0 && q <= item.qty)) { setErr(`จำนวนต้องอยู่ระหว่าง 0 ถึง ${fmt(item.qty)}`); return; }
    if (tr) {
      const L = Math.min(lv, tr.levels), B = Math.min(bn, tr.bins);
      if (tr.id === item.rack_id && L === item.level && B === item.bin) { setErr("เลือกช่องอื่นที่ไม่ใช่ช่องเดิม"); return; }
      onMove({ rack_id: tr.id, level: L, bin: B }, q);
    } else if (target.startsWith("b:")) onMove({ box_id: target.slice(2) }, q);
  };
  return (
    <div className="mt-1 rounded-lg bg-blue-50/60 p-2 text-xs">
      <select className={input} value={target} onChange={(e) => { setTarget(e.target.value); setErr(null); }} aria-label="ย้ายไป">
        <optgroup label="ช่องในชั้นวาง">{racks.map((r) => <option key={r.id} value={`r:${r.id}`}>ชั้นวาง {r.code}{r.id === rack.id ? " (ชั้นวางนี้)" : ""}</option>)}</optgroup>
        {floorBoxes.length > 0 && <optgroup label="ใส่เข้ากล่อง">{floorBoxes.map((b) => <option key={b.id} value={`b:${b.id}`}>กล่อง {b.code} · {b.stack_id ? `กอง ${stacks.get(b.stack_id)}` : `${rackCode.get(b.rack_id ?? "") ?? "?"}-${b.level}-${b.bin}`}</option>)}</optgroup>}
      </select>
      {tr && (
        <div className="mt-1 grid grid-cols-2 gap-1.5">
          <select className={input} value={Math.min(lv, tr.levels)} onChange={(e) => setLv(Number(e.target.value))} aria-label="ระดับปลายทาง">{range(tr.levels).reverse().map((l) => <option key={l} value={l}>ระดับ {l}</option>)}</select>
          <select className={input} value={Math.min(bn, tr.bins)} onChange={(e) => setBn(Number(e.target.value))} aria-label="ช่องปลายทาง">{range(tr.bins).map((b) => <option key={b} value={b}>ช่อง {b}</option>)}</select>
        </div>
      )}
      <div className="mt-1 flex items-center gap-1.5">
        <span className="text-slate-600">จำนวน</span>
        <input className={`${input} w-20 text-center`} inputMode="decimal" value={qty} onChange={(e) => { setQty(e.target.value); setErr(null); }} aria-label="จำนวนที่ย้าย" />
        <span className="text-slate-500">จาก {fmt(item.qty)}</span>
        <div className="flex-1" />
        <button type="button" className={`${btn} h-7`} onClick={onCancel}>ยกเลิก</button>
        <button type="button" className={`${btn} h-7 border-blue-300 text-blue-700`} onClick={go}>ย้าย</button>
      </div>
      {err && <p className="mt-1 text-red-600">{err}</p>}
    </div>
  );
}

/** ของทั้งชั้นตึก (ข้อเสนอ 3): ทุกชั้นวาง + ทุกกอง · ค้นได้ · กดแถว = ไปที่ช่อง/กล่อง · Excel */
export function FloorContentsModal({ open, onClose, tree, items, boxes, building, floor, onGo }: {
  open: boolean; onClose: () => void; tree: WhLayoutTree; items: WhBinItem[]; boxes: WhBox[]; building: WhBuilding; floor: WhFloor;
  onGo: (row: WhFloorContentRow) => void;
}) {
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const all = useMemo(() => (open ? floorContents(tree, floor.id, items, boxes) : []), [open, tree, floor.id, items, boxes]);
  const s = q.trim().toLowerCase();
  const rows = s ? all.filter((r) => `${r.where} ${r.holder} ${r.code} ${r.name}`.toLowerCase().includes(s)) : all;
  const stackCount = tree.items.filter((x) => x.floor_id === floor.id && x.kind === "box_stack").reduce((n, st) => n + boxesOfStack(boxes, st.id).length, 0);
  const excel = async () => {
    setBusy(true); setErr(null);
    try {
      await exportTable({
        format: "excel", filename: `ของในคลัง-${building.code}-${floor.name}`, rows: rows as unknown as Record<string, unknown>[],
        columns: [
          { key: "where", header: "ที่อยู่ (ชั้นวาง-ระดับ-ช่อง / กอง)", width: 24 }, { key: "holder", header: "วางแบบ", width: 16 },
          { key: "code", header: "รหัสสินค้า", width: 16 }, { key: "name", header: "ชื่อสินค้า", width: 36 }, { key: "qty", header: "จำนวน", width: 10 }, { key: "unit", header: "หน่วย", width: 8 },
        ],
        context: { entityType: "wh_bin_item", mode: s ? "filtered_all" : "visible", totalRows: rows.length, filterDesc: `${building.code}-${floor.name}${s ? ` ค้น "${q.trim()}"` : ""}` },
      });
    } catch (e) { setErr(e instanceof Error ? e.message : "ส่งออกไม่ได้"); }
    setBusy(false);
  };
  return (
    <ERPModal open={open} onClose={onClose} title={`ของทั้งชั้น ${building.code}-${floor.name}`} description="ทุกชั้นวาง (วางตรงในช่อง + ในกล่อง) และทุกกองกล่อง · กดแถวเพื่อไปที่ช่อง/กล่องนั้น" size="xl" defaultExpanded={false} storageKey="wh3d-floor-contents"
      footer={<div className="flex w-full items-center gap-2"><span className="flex-1 text-xs text-slate-500">{rows.length} รายการ{s ? ` (จาก ${all.length})` : ""} · กองกล่อง {stackCount} ใบ</span><button type="button" className={btn} onClick={onClose}>ปิด</button><button type="button" className={`${btn} border-emerald-300 text-emerald-700`} disabled={busy || !rows.length} onClick={() => void excel()}><Icon name="file-spreadsheet" />{busy ? "กำลังสร้าง…" : "ส่งออก Excel"}</button></div>}>
      <div className="flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2">
        <Icon name="search" className="text-slate-400" />
        <input className="flex-1 bg-transparent text-sm outline-none" placeholder="ค้นรหัส / ชื่อสินค้า / ชั้นวาง / กล่อง" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
        {q && <button type="button" onClick={() => setQ("")} aria-label="ล้างคำค้น"><Icon name="x" className="text-slate-400" /></button>}
      </div>
      {err && <p className="mt-1 text-xs text-red-600">{err}</p>}
      {!all.length ? (
        <p className="py-10 text-center text-sm text-slate-500">ชั้นนี้ยังไม่มีของที่จดไว้ — เลือกชั้นวางแล้วใส่ของในช่อง หรือใส่ของในกล่อง</p>
      ) : !rows.length ? (
        <p className="py-10 text-center text-sm text-slate-500">ไม่เจอ &quot;{q}&quot; — ลองคำอื่น</p>
      ) : (
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead><tr className="border-b border-slate-200 text-left text-xs text-slate-500"><th className="py-1.5 pr-2 font-medium">ที่อยู่</th><th className="pr-2 font-medium">วางแบบ</th><th className="pr-2 font-medium">รหัส</th><th className="pr-2 font-medium">ชื่อสินค้า</th><th className="pr-1 text-right font-medium">จำนวน</th><th className="font-medium" /></tr></thead>
            <tbody>
              {rows.slice(0, 1000).map((r, i) => (
                <tr key={`${r.bin_item_id ?? r.box_id}:${i}`} onClick={() => { onGo(r); onClose(); }} className="cursor-pointer border-b border-slate-100 hover:bg-slate-50">
                  <td className="py-1.5 pr-2 font-mono text-xs">{r.where}</td>
                  <td className="pr-2 text-xs text-slate-600">{r.holder}</td>
                  <td className="pr-2 font-mono text-xs text-slate-600">{r.code}</td>
                  <td className="pr-2">{r.name}</td>
                  <td className="pr-1 text-right font-medium">{fmt(r.qty)}</td>
                  <td className="pl-1 text-xs text-slate-500">{r.unit}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length > 1000 && <p className="py-2 text-xs text-slate-500">แสดง 1,000 แถวแรก — ค้นให้แคบลง หรือส่งออก Excel เพื่อดูทั้งหมด</p>}
        </div>
      )}
    </ERPModal>
  );
}
