"use client";

/**
 * ของในชั้นวาง / ตู้ (คลัง 3D · เจ้าของเลือก 2026-12-03)
 *   รอบ 1: แบบ A รายการตามระดับ + แบบ B ตารางช่อง · ใส่ของตรงในช่อง · แก้จำนวน · ย้าย/เข้ากล่อง · ลบ (ถังขยะ) · ของทั้งชั้น + Excel · ป้ายชั้นวาง
 *   รอบ 2: ตู้/ล็อกเกอร์/pegboard/ชั้นเลื่อนใส่ของได้ (ที่เก็บ = WhHolder) · ผูกสต็อกแบบ A "ช่อง = ที่อยู่ของสต็อก":
 *          1 ป้ายเทียบยอดระบบ + รายการ "ยังไม่มีที่อยู่" · 2 ย้ายข้ามโซน = โอนสต็อก (ยืนยันที่ warehouse-view) · 3 หยิบออกพร้อมเหตุผล
 *          6 ใบนับรายชั้นวาง/ตู้ + ปรับยอดระบบตามผลนับ
 *   RackContents       = แผง "ของใน<ที่เก็บ>"   ·   FloorContentsModal = ของทั้งชั้นตึก (ค้น · ไปที่ช่อง · Excel)
 * แผงนี้ไม่ยิง API เอง — เรียก BinOps จาก warehouse-view.tsx (บันทึกทันที + ปุ่มย้อนในแจ้งผล)
 * ยอดสต็อกจริงยังนับจากรับของ / QC / ใบขาย — แผงนี้แตะสต็อกเฉพาะ ย้ายข้ามโซน · ของเสีย · ของหาย · ปรับตามผลนับ
 */
import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/icon";
import { SkuPicker, type SkuPickerValue } from "@/components/pickers";
import { HoverImage } from "@/components/hover-image";
import { useT } from "@/components/i18n";
import type { RackCountInfo } from "@/lib/rack-count-status";
import type { RackCountApi } from "./rack-count-pop";
import { BinCountBar, binCountLook } from "./bin-count-bar";
import { ERPModal } from "@/components/modal";
import { exportTable } from "@/lib/export";
import {
  rackLines, binCounts, orphanLines, outOfRange, boxesOfStack, floorContents, holdersOfFloor, holderBinLabel, holderBinCode, holderBinsAt, holderIdOf,
  stockKey, stockBadge, unlocatedRows, PICK_REASONS,
  type WhBox, type WhBinItem, type WhLayoutTree, type WhBuilding, type WhFloor, type WhRackLine, type WhFloorContentRow,
  type WhHolder, type WhStockRow, type PickReason,
} from "@/lib/warehouse-layout";

export type BinSpot = { rack_id?: string | null; item_id?: string | null; level: number; bin: number };
export const spotOf = (h: Pick<WhHolder, "id" | "kind">, level: number, bin: number): BinSpot => (h.kind === "rack" ? { rack_id: h.id, level, bin } : { item_id: h.id, level, bin });
export type BinOps = {
  add: (spot: BinSpot, sku: SkuPickerValue, qty: number) => Promise<boolean>;
  update: (item: WhBinItem, patch: { qty?: number; note?: string }) => void;
  move: (item: WhBinItem, to: BinSpot | { box_id: string }, qty: number) => void;
  remove: (item: WhBinItem) => void;
  pick: (item: WhBinItem, qty: number, reason: PickReason, note: string) => Promise<boolean>;
  count: (holder: WhHolder, counts: { id: string; qty: number }[], adds: (BinSpot & { sku: SkuPickerValue; qty: number })[]) => Promise<boolean>;
  adjustToLocated: (skuId: string, zoneId: string, label: string) => Promise<void>;
};
/** ยอดสต็อกจริงของโซนที่ผังใช้ (โหลดแยกจากผัง) */
export type StockInfo = {
  rows: WhStockRow[]; sys: Map<string, number>; located: Map<string, number>;
  canMove: boolean; canAdjust: boolean; loaded: boolean; zoneCode: (id: string | null | undefined) => string;
};

const card = "rounded-xl border border-slate-200 bg-white p-3";
const btn = "inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-40";
const input = "h-8 w-full rounded-lg border border-slate-200 px-2 text-sm focus:border-blue-400 focus:outline-none";
/** ช่องจำนวน: กว้างคงที่ (เดิม w-full ชน w-20 → ช่องกินที่จนปุ่ม "ใส่ลง" ถูกบีบ) */
const inputNum = input.replace("w-full", "w-20 shrink-0");
const fmt = (n: number) => (Math.round(n * 1000) / 1000).toLocaleString("th-TH");
const VIEW_KEY = "wh3d.rackContentsView";
const range = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

function useView(): ["list" | "grid", (v: "list" | "grid") => void] {
  const [v, setV] = useState<"list" | "grid">("list");
  useEffect(() => { try { const s = window.localStorage.getItem(VIEW_KEY); if (s === "list" || s === "grid") setV(s); } catch { /* ไม่เป็นไร */ } }, []);
  return [v, (x) => { setV(x); try { window.localStorage.setItem(VIEW_KEY, x); } catch { /* ไม่เป็นไร */ } }];
}

/** ป้ายเทียบยอดระบบ (ข้อเสนอ 1) */
function StockChip({ sku, zone, stock }: { sku: string | null | undefined; zone: string | null; stock?: StockInfo }) {
  if (!sku || !zone || !stock?.loaded) return null;
  const k = stockKey(zone, sku);
  const sys = stock.sys.get(k), loc = stock.located.get(k) ?? 0;
  const b = stockBadge(sys, loc), z = stock.zoneCode(zone);
  const [cls, txt] = b.tone === "ok" ? ["bg-emerald-50 text-emerald-700", `${z} ${fmt(sys ?? 0)} ตรง`]
    : b.tone === "short" ? ["bg-amber-50 text-amber-800", `${z} ${fmt(sys ?? 0)} · ยังไม่มีที่อยู่ ${fmt(b.diff)}`]
    : b.tone === "over" ? ["bg-red-50 text-red-700", `${z} ${fmt(sys ?? 0)} · ในช่องเกิน ${fmt(-b.diff)}`]
    : ["bg-slate-100 text-slate-500", `${z} ไม่มียอดในระบบ`];
  return <span className={`shrink-0 rounded px-1 text-[10px] ${cls}`} title={`ยอดระบบโซน ${z}: ${fmt(sys ?? 0)} · ในช่องรวมทุกช่องของโซนนี้: ${fmt(loc)}`}>{txt}</span>;
}

export function RackContents({ holder, tree, items, boxes, building, floor, ops, stock, selLevel, selBin, onSelectBin, onSelectBox, countInfo, countApi }: {
  holder: WhHolder; tree: WhLayoutTree; items: WhBinItem[]; boxes: WhBox[]; building: WhBuilding; floor: WhFloor;
  /** ไม่ส่ง = ดูอย่างเดียว (ไม่มีสิทธิ์จัดผัง) */
  ops?: BinOps;
  stock?: StockInfo;
  selLevel?: number; selBin?: number;
  onSelectBin: (level: number, bin: number) => void;
  onSelectBox: (id: string) => void;
  /** สถานะนับของที่เก็บนี้ (useRackCount) → แถบ "นับช่องนี้" แทนกล่องใส่ลง + สีช่องตามสถานะนับ (2026-12-18) */
  countInfo?: RackCountInfo | null;
  countApi?: RackCountApi;
}) {
  const t = useT();
  const [view, setView] = useView();
  const lines = useMemo(() => rackLines(holder.id, items, boxes), [holder.id, items, boxes]);
  const counts = useMemo(() => binCounts(holder.id, items, boxes), [holder.id, items, boxes]);
  const emptyBoxes = boxes.filter((b) => b.rack_id === holder.id && !(b.contents ?? []).length);
  // ของในระดับ/ช่องที่ถูกลดไปแล้ว — โชว์แยกให้ย้ายได้ ไม่ให้หายจากรายการ (เจ้าของสั่ง 2026-12-05)
  const orphans = useMemo(() => orphanLines(holder, items, boxes), [holder, items, boxes]);
  const orphanBoxes = emptyBoxes.filter((b) => b.level && b.bin && outOfRange(holder, b.level, b.bin));
  const nBoxes = boxes.filter((b) => b.rack_id === holder.id).length;
  const [open, setOpen] = useState<{ id: string; mode: "move" | "pick" } | null>(null);
  const [prefill, setPrefill] = useState<{ sku: SkuPickerValue; qty: number; n: number } | null>(null);
  const [unloc, setUnloc] = useState(false);
  const [counting, setCounting] = useState(false);
  const hasSel = !!selLevel && !!selBin;
  const zone = holder.warehouse_id;
  const missing = useMemo(() => (zone && stock?.loaded ? unlocatedRows(stock.rows, stock.located, zone) : []), [zone, stock]);
  const prefix = `${building.code}-${floor.name}-`;
  const noun = holder.kind === "rack" ? "ชั้นวาง" : "ตู้";

  const row = (x: WhRackLine, i: number, showBin: boolean) => (
    <LineRow key={x.kind === "bin" ? x.line.id : `${x.box.id}:${i}`} x={x} showBin={showBin} holder={holder} ops={ops} stock={stock} onSelectBox={onSelectBox}
      open={x.kind === "bin" && open?.id === x.line.id ? open.mode : null} onOpen={(m) => setOpen(m && x.kind === "bin" ? { id: x.line.id, mode: m } : null)}
      tree={tree} boxes={boxes} />
  );
  const emptyBoxRow = (b: WhBox) => (
    <button key={b.id} type="button" onClick={() => onSelectBox(b.id)} className="flex w-full items-center gap-1.5 border-t border-slate-100 py-1 text-left text-sm text-slate-500 hover:bg-slate-50">
      <span className="w-9 shrink-0 rounded bg-slate-100 px-1 text-center text-[11px]">ช.{b.bin}</span>
      <Icon name="package" className="text-slate-400" /><span className="flex-1 truncate">กล่อง {b.code} · กล่องว่าง</span>
    </button>
  );
  const binBtn = (lv: number, bn: number, label: string) => {
    const n = counts.get(`${lv}:${bn}`) ?? 0;
    const on = selLevel === lv && selBin === bn;
    // มีสถานะนับ = สีตามการนับ (เขียว ตรง · ส้ม ต่าง · เหลือง กำลังนับ · ขาว ยังไม่นับ) · ไม่มี = สีเดิม (เขียว = มีของ)
    const look = countApi ? binCountLook(countInfo?.bin_state?.[holderBinCode(prefix, holder, lv, bn).toUpperCase()], t) : null;
    const cls = look ? `${look.cls} ${n ? "font-medium" : ""}` : n ? "border-emerald-300 bg-emerald-50 font-medium text-emerald-800" : "border-slate-200 bg-white text-slate-400 hover:bg-slate-50";
    return (
      <button key={bn} type="button" onClick={() => onSelectBin(lv, bn)} title={`${t(`ระดับ ${lv}`, `Level ${lv}`)} ${holderBinLabel(holder, bn)}${look ? ` · ${look.label}` : ""}`}
        className={`h-9 rounded-md border text-[11px] ${cls} ${on ? "ring-2 ring-blue-500" : ""}`}>
        {n ? t(`${n} รายการ`, `${n} items`) : label}
      </button>
    );
  };

  return (
    <div className={card}>
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1 text-sm font-semibold text-slate-800">ของใน{holder.title}
          <span className="ml-1 text-xs font-normal text-slate-500">· {lines.length} รายการ{nBoxes ? ` · ${nBoxes} กล่อง` : ""}</span>
        </div>
        <div className="inline-flex shrink-0 overflow-hidden rounded-lg border border-slate-200 text-xs">
          <button type="button" onClick={() => setView("list")} className={`h-7 px-2 ${view === "list" ? "bg-blue-50 text-blue-700" : "bg-white text-slate-600"}`} title="แบบ A: รายการตามระดับ"><Icon name="list-details" /></button>
          <button type="button" onClick={() => setView("grid")} className={`h-7 px-2 ${view === "grid" ? "bg-blue-50 text-blue-700" : "bg-white text-slate-600"}`} title="แบบ B: ตารางช่อง"><Icon name="layout-grid" /></button>
        </div>
        {ops && <button type="button" onClick={() => setCounting(true)} className={`${btn} h-7 w-7 shrink-0 px-0`} title={`นับสต็อก${noun}นี้`} aria-label={`นับสต็อก${noun}นี้`}><Icon name="clipboard-check" /></button>}
        <a href={`/inventory/layout/rack-labels?ids=${holder.id}`} target="_blank" rel="noopener" className={`${btn} h-7 w-7 shrink-0 px-0`} title={`พิมพ์ป้ายติด${noun} (QR + ของในแต่ละระดับ)`} aria-label={`พิมพ์ป้ายติด${noun}`}><Icon name="printer" /></a>
      </div>
      {!zone && <p className="mt-1 text-[11px] text-slate-500"><Icon name="info-circle" className="mr-0.5" />{noun}นี้ยังไม่ตั้งโซนสต็อก — ยังไม่เทียบยอด/โอนสต็อก{ops ? " (ตั้งโซนได้ในโหมดจัดผัง)" : ""}</p>}
      {missing.length > 0 && (
        <button type="button" onClick={() => setUnloc(true)} className="mt-2 flex w-full items-center gap-1.5 rounded-lg bg-amber-50 px-2 py-1.5 text-left text-xs text-amber-800 hover:bg-amber-100">
          <Icon name="map-pin" /><span className="flex-1">โซน {stock!.zoneCode(zone)} มีของ {missing.length} รายการที่ยังไม่ได้จัดเข้าช่อง</span><span className="underline">ดูรายการ</span>
        </button>
      )}

      {(orphans.length > 0 || orphanBoxes.length > 0) && (
        <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-2">
          <div className="flex items-center gap-1 text-xs font-medium text-amber-800"><Icon name="alert-triangle" />ของอยู่นอกช่อง {orphans.length + orphanBoxes.length} รายการ</div>
          <p className="text-[11px] text-amber-700">ระดับ/ช่องที่เก็บของนี้ถูกลดไปแล้ว{ops ? " — กด ย้าย เพื่อจัดเข้าช่องที่มีอยู่ หรือเพิ่มระดับ/ช่องกลับ" : ""}</p>
          {orphans.map((x, i) => (
            <div key={x.kind === "bin" ? x.line.id : `${x.box.id}:${i}`}>
              <div className="mt-1 text-[11px] text-amber-700">เดิมอยู่ระดับ {x.level} ช่อง {x.bin}</div>
              {row(x, i, false)}
            </div>
          ))}
          {orphanBoxes.map(emptyBoxRow)}
        </div>
      )}
      {countApi
        ? <BinCountBar holder={holder} prefix={prefix} info={countInfo ?? null} api={countApi} level={selLevel} bin={selBin} onSpot={onSelectBin} itemCount={(l, b) => counts.get(`${l}:${b}`) ?? 0} />
        : ops && <AddBar holder={holder} ops={ops} level={selLevel} bin={selBin} onSpot={onSelectBin} prefill={prefill} />}
      {/* จัดของ "ยังไม่มีที่อยู่" เข้าช่อง (ของมีในสต็อกแล้ว แค่บอกที่วาง) ยังใช้กล่องใส่ลงเดิม */}
      {countApi && ops && prefill && <AddBar holder={holder} ops={ops} level={selLevel} bin={selBin} onSpot={onSelectBin} prefill={prefill} />}

      {view === "list" ? (
        <div className="mt-2">
          {range(holder.levels).reverse().map((lv) => {
            const ls = lines.filter((x) => x.level === lv);
            const eb = emptyBoxes.filter((b) => b.level === lv);
            const tag = lv === holder.levels ? " (บนสุด)" : lv === 1 ? " (ล่าง)" : "";
            if (!ls.length && !eb.length) return <div key={lv} className="py-0.5 text-[11px] text-slate-400">ระดับ {lv}{tag} · ว่าง</div>;
            return (
              <div key={lv} className="pb-1 pt-1.5">
                <div className="text-xs font-medium text-slate-600">ระดับ {lv}{tag} · {ls.length + eb.length} รายการ</div>
                {ls.map((x, i) => row(x, i, true))}
                {eb.map(emptyBoxRow)}
              </div>
            );
          })}
          {!lines.length && !emptyBoxes.length && <p className="mt-1 text-xs text-slate-500">{t(`${noun}นี้ยังว่าง`, "Empty")}{countApi ? t(" — เลือกระดับ/ช่องแล้วกด \"นับช่องนี้\" เพื่อนับของเข้า", " — pick a slot and tap \"Count this slot\" to count goods in") : ops ? t(" — เลือกระดับ/ช่องแล้วค้นสินค้าด้านบนเพื่อใส่ของ", " — pick a slot and search a product above to add it") : ""}</p>}
        </div>
      ) : (
        <div className="mt-2">
          {holder.units.map((u, ui) => (
            <div key={u} className={ui ? "mt-2" : ""}>
              {holder.units.length > 1 && <div className="mb-1 text-xs font-medium text-slate-600">ตู้ {u}</div>}
              <div className="space-y-1">
                {range(holder.levels).reverse().map((lv) => (
                  <div key={lv} className="flex items-center gap-1.5">
                    <span className="w-12 shrink-0 text-[11px] text-slate-500">ระดับ {lv}</span>
                    <div className="grid flex-1 gap-1" style={{ gridTemplateColumns: `repeat(${holder.bins}, minmax(0, 1fr))` }}>
                      {range(holder.bins).map((b) => binBtn(lv, ui * holder.bins + b, `ช่อง ${b}`))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
          {hasSel ? (
            <div className="mt-2 rounded-lg bg-slate-50 p-2">
              <div className="font-mono text-xs text-slate-600">{holderBinCode(prefix, holder, selLevel!, selBin!)}</div>
              {lines.filter((x) => x.level === selLevel && x.bin === selBin).map((x, i) => row(x, i, false))}
              {emptyBoxes.filter((b) => b.level === selLevel && b.bin === selBin).map(emptyBoxRow)}
              {!(counts.get(`${selLevel}:${selBin}`)) && <div className="mt-1 text-xs text-slate-500">ช่องนี้ยังว่าง</div>}
            </div>
          ) : <p className="mt-2 text-xs text-slate-500">{countApi ? t("แตะช่องเพื่อดูของ/นับ · สีเขียว นับแล้วตรง · ส้ม ต่างจากระบบ · เหลือง กำลังนับ · ขาว ยังไม่นับ", "Tap a slot to view/count · green matches · orange differs · yellow counting · white not counted") : t("แตะช่องเพื่อดูของข้างใน · ช่องสีเขียว = มีของ", "Tap a slot to see inside · green = has goods")}</p>}
        </div>
      )}
      <p className="mt-2 text-[11px] text-slate-400">ยอดสต็อกจริงนับจากรับของ/QC/ใบขาย · ช่องบอกว่าของอยู่ไหน{ops ? " · ลบแล้วกู้ได้จากถังขยะ / ปุ่มย้อนในแจ้งผล" : ""}</p>

      {unloc && zone && stock && (
        <UnlocatedModal zoneCode={stock.zoneCode(zone)} rows={missing} canPut={!!ops} onClose={() => setUnloc(false)}
          onPut={(r) => { setPrefill({ sku: { id: r.product_id, code: r.code, name: r.name, uom_name: r.unit }, qty: r.missing, n: Date.now() }); setUnloc(false); }} />
      )}
      {counting && ops && (
        <CountModal holder={holder} lines={lines.filter((x): x is Extract<WhRackLine, { kind: "bin" }> => x.kind === "bin").map((x) => x.line)} items={items} stock={stock} ops={ops} prefix={prefix} onClose={() => setCounting(false)} />
      )}
    </div>
  );
}

/** แถบใส่ของ: ระดับ + ช่อง + สินค้า + จำนวน → ใส่ · prefill = จาก "ยังไม่มีที่อยู่" */
function AddBar({ holder, ops, level, bin, onSpot, prefill }: { holder: WhHolder; ops: BinOps; level?: number; bin?: number; onSpot: (l: number, b: number) => void; prefill: { sku: SkuPickerValue; qty: number; n: number } | null }) {
  const [lv, setLv] = useState(level ?? 1), [bn, setBn] = useState(bin ?? 1);
  const [sku, setSku] = useState<SkuPickerValue | null>(null);
  const [qty, setQty] = useState("1");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (level) setLv(level); if (bin) setBn(bin); }, [level, bin]);
  useEffect(() => { if (prefill) { setSku(prefill.sku); setQty(String(prefill.qty)); setErr(null); } }, [prefill]);
  const L = Math.min(lv, holder.levels), total = Math.max(1, holderBinsAt(holder, L)), B = Math.min(bn, total);   // ราวตะขอ: ช่องต่อระดับไม่เท่ากัน
  const submit = async () => {
    const q = Number(qty);
    if (!sku) { setErr("เลือกสินค้าก่อน"); return; }
    if (!(q > 0)) { setErr("จำนวนต้องมากกว่า 0"); return; }
    setBusy(true); setErr(null);
    const ok = await ops.add(spotOf(holder, L, B), sku, q);
    setBusy(false);
    if (ok) { setSku(null); setQty("1"); }
  };
  return (
    <div className={`mt-2 rounded-lg border border-dashed p-2 ${prefill && sku?.id === prefill.sku.id ? "border-amber-300 bg-amber-50/40" : "border-slate-300"}`}>
      <div className="grid grid-cols-2 gap-1.5">
        <select className={input} value={L} onChange={(e) => { setLv(Number(e.target.value)); onSpot(Number(e.target.value), B); }} aria-label="ระดับ">{range(holder.levels).reverse().map((l) => <option key={l} value={l}>ระดับ {l}</option>)}</select>
        <select className={input} value={B} onChange={(e) => { setBn(Number(e.target.value)); onSpot(L, Number(e.target.value)); }} aria-label="ช่อง">{range(total).map((b) => <option key={b} value={b}>{holderBinLabel(holder, b).replace("ช.", "ช่อง ")}</option>)}</select>
      </div>
      <div className="mt-1.5"><SkuPicker value={sku} placeholder="ค้นสินค้า รหัส/ชื่อ/ยิงบาร์โค้ด" salesOnly={false} onChange={(v) => { setSku(v); setErr(null); }} /></div>
      <div className="mt-1.5 flex items-center gap-1.5">
        <input className={`${inputNum} text-center`} inputMode="decimal" value={qty} onChange={(e) => { setQty(e.target.value); setErr(null); }} onKeyDown={(e) => { if (e.key === "Enter") void submit(); }} aria-label="จำนวน" />
        <span className="w-10 truncate text-xs text-slate-500">{sku?.uom_name ?? ""}</span>
        <button type="button" className={`${btn} min-w-0 flex-1 whitespace-nowrap border-blue-200 text-blue-700`} disabled={busy} onClick={() => void submit()}><Icon name="plus" />{busy ? "กำลังใส่…" : `ใส่ลง ${L}-${holderBinLabel(holder, B).replace("ช.", "")}`}</button>
      </div>
      {err && <p className="mt-1 text-xs text-red-600">{err}</p>}
    </div>
  );
}

function LineRow({ x, showBin, holder, ops, stock, onSelectBox, open, onOpen, tree, boxes }: {
  x: WhRackLine; showBin: boolean; holder: WhHolder; ops?: BinOps; stock?: StockInfo; onSelectBox: (id: string) => void;
  open: "move" | "pick" | null; onOpen: (m: "move" | "pick" | null) => void; tree: WhLayoutTree; boxes: WhBox[];
}) {
  const l = x.line;
  return (
    <div className="border-t border-slate-100 py-1">
      <div className="flex flex-wrap items-center gap-1.5 text-sm">
        {showBin && <span className="shrink-0 rounded bg-slate-100 px-1 text-center text-[11px] text-slate-600">{holderBinLabel(holder, x.bin)}</span>}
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
            <button type="button" onClick={() => onOpen(open === "pick" ? null : "pick")} className={`shrink-0 ${open === "pick" ? "text-blue-600" : "text-slate-400 hover:text-slate-700"}`} title="หยิบออก (ขาย / ของเสีย / ของหาย)" aria-label="หยิบออก"><Icon name="package-export" /></button>
            <button type="button" onClick={() => onOpen(open === "move" ? null : "move")} className={`shrink-0 ${open === "move" ? "text-blue-600" : "text-slate-400 hover:text-slate-700"}`} title="ย้ายไปช่องอื่น / เข้ากล่อง" aria-label="ย้าย"><Icon name="arrows-exchange" /></button>
            <button type="button" onClick={() => ops.remove(x.line)} className="shrink-0 text-slate-400 hover:text-red-600" title="ลบ — จดผิด (กู้ได้จากถังขยะ · ไม่แตะสต็อก)" aria-label="ลบ"><Icon name="trash" /></button>
          </>
        ) : (
          <>
            <span className="shrink-0 text-sm font-medium">{fmt(l.qty)}</span>
            <span className="w-8 shrink-0 truncate text-[11px] text-slate-500">{l.unit ?? ""}</span>
          </>
        )}
      </div>
      <div className="pl-1"><StockChip sku={l.sku_id} zone={holder.warehouse_id} stock={stock} /></div>
      {open === "move" && ops && x.kind === "bin" && <MoveForm item={x.line} tree={tree} holder={holder} boxes={boxes} onMove={(to, q) => { ops.move(x.line, to, q); onOpen(null); }} onCancel={() => onOpen(null)} />}
      {open === "pick" && ops && x.kind === "bin" && <PickForm item={x.line} holder={holder} stock={stock} ops={ops} onDone={() => onOpen(null)} />}
    </div>
  );
}

/** หยิบออก (ข้อเสนอ 3): ขาย = แค่ลดในช่อง · ของเสีย = โอนไป WH-SCRAP · ของหาย = ปรับลดสต็อก */
function PickForm({ item, holder, stock, ops, onDone }: { item: WhBinItem; holder: WhHolder; stock?: StockInfo; ops: BinOps; onDone: () => void }) {
  const [qty, setQty] = useState(String(item.qty));
  const [reason, setReason] = useState<PickReason>("sale");
  const [note, setNote] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const why = (r: PickReason): string | null => {
    if (r === "sale") return null;
    if (!item.sku_id) return "รายการนี้ไม่ได้ผูกสินค้าในระบบ";
    if (!holder.warehouse_id) return "ยังไม่ได้ตั้งโซนสต็อก";
    if (r === "scrap" && stock && !stock.canMove) return "ต้องมีสิทธิ์สร้างรายการสต็อก";
    if (r === "lost" && stock && !stock.canAdjust) return "ต้องมีสิทธิ์ปรับยอดสต็อก";
    return null;
  };
  const go = async () => {
    const q = Number(qty);
    if (!(q > 0 && q <= item.qty)) { setErr(`จำนวนต้องอยู่ระหว่าง 0 ถึง ${fmt(item.qty)}`); return; }
    const w = why(reason); if (w) { setErr(w); return; }
    setBusy(true);
    const ok = await ops.pick(item, q, reason, note.trim());
    setBusy(false);
    if (ok) onDone();
  };
  return (
    <div className="mt-1 rounded-lg bg-blue-50/60 p-2 text-xs">
      <div className="space-y-1">
        {(Object.keys(PICK_REASONS) as PickReason[]).map((r) => {
          const w = why(r);
          return (
            <label key={r} className={`flex items-start gap-1.5 ${w ? "opacity-50" : "cursor-pointer"}`}>
              <input type="radio" name={`pick-${item.id}`} checked={reason === r} disabled={!!w} onChange={() => { setReason(r); setErr(null); }} className="mt-0.5" />
              <span><b className="font-medium">{PICK_REASONS[r].label}</b> <span className="text-slate-500">· {w ?? PICK_REASONS[r].hint}</span></span>
            </label>
          );
        })}
      </div>
      <div className="mt-1.5 flex items-center gap-1.5">
        <span className="text-slate-600">จำนวน</span>
        <input className={`${inputNum} text-center`} inputMode="decimal" value={qty} onChange={(e) => { setQty(e.target.value); setErr(null); }} aria-label="จำนวนที่หยิบ" />
        <span className="text-slate-500">จาก {fmt(item.qty)}</span>
      </div>
      <input className={`${input} mt-1.5`} placeholder="หมายเหตุ (ไม่ใส่ก็ได้) เช่น เลขใบขาย / อาการเสีย" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
      <div className="mt-1.5 flex justify-end gap-1.5">
        <button type="button" className={`${btn} h-7`} onClick={onDone}>ยกเลิก</button>
        <button type="button" className={`${btn} h-7 border-blue-300 text-blue-700`} disabled={busy} onClick={() => void go()}>{busy ? "กำลังบันทึก…" : "หยิบออก"}</button>
      </div>
      {err && <p className="mt-1 text-red-600">{err}</p>}
    </div>
  );
}

/** ย้ายของ: ไปช่องอื่น (ชั้นวาง/ตู้ในชั้นเดียวกัน) หรือเข้ากล่อง · ย้ายบางส่วนได้ · ข้ามโซน = ระบบถามยืนยันการโอนสต็อกก่อน */
function MoveForm({ item, tree, holder, boxes, onMove, onCancel }: { item: WhBinItem; tree: WhLayoutTree; holder: WhHolder; boxes: WhBox[]; onMove: (to: BinSpot | { box_id: string }, qty: number) => void; onCancel: () => void }) {
  const holders = holdersOfFloor(tree, holder.floor_id);
  const floorBoxes = boxes.filter((b) => b.floor_id === holder.floor_id);
  const stacks = new Map(tree.items.filter((x) => x.kind === "box_stack").map((x) => [x.id, x.label || "?"]));
  const rackCode = new Map(tree.racks.map((r) => [r.id, r.code]));
  const [target, setTarget] = useState(`h:${holder.id}`);
  const th = target.startsWith("h:") ? holders.find((h) => h.id === target.slice(2)) : undefined;
  const [lv, setLv] = useState(Math.min(item.level, holder.levels)), [bn, setBn] = useState(Math.min(item.bin, Math.max(1, holderBinsAt(holder, Math.min(item.level, holder.levels)))));   // ของนอกช่อง = เริ่มที่ช่องที่ยังมีอยู่
  const [qty, setQty] = useState(String(item.qty));
  const [err, setErr] = useState<string | null>(null);
  const go = () => {
    const q = Number(qty);
    if (!(q > 0 && q <= item.qty)) { setErr(`จำนวนต้องอยู่ระหว่าง 0 ถึง ${fmt(item.qty)}`); return; }
    if (th) {
      const L = Math.min(lv, th.levels), B = Math.min(bn, Math.max(1, holderBinsAt(th, L)));
      if (th.id === holderIdOf(item) && L === item.level && B === item.bin) { setErr("เลือกช่องอื่นที่ไม่ใช่ช่องเดิม"); return; }
      onMove(spotOf(th, L, B), q);
    } else if (target.startsWith("b:")) onMove({ box_id: target.slice(2) }, q);
  };
  return (
    <div className="mt-1 rounded-lg bg-blue-50/60 p-2 text-xs">
      <select className={input} value={target} onChange={(e) => { setTarget(e.target.value); setErr(null); }} aria-label="ย้ายไป">
        <optgroup label="ชั้นวาง / ตู้">{holders.map((h) => <option key={h.id} value={`h:${h.id}`}>{h.title}{h.id === holder.id ? " (ที่นี่)" : ""}</option>)}</optgroup>
        {floorBoxes.length > 0 && <optgroup label="ใส่เข้ากล่อง">{floorBoxes.map((b) => <option key={b.id} value={`b:${b.id}`}>กล่อง {b.code} · {b.stack_id ? `กอง ${stacks.get(b.stack_id)}` : `${rackCode.get(b.rack_id ?? "") ?? "?"}-${b.level}-${b.bin}`}</option>)}</optgroup>}
      </select>
      {th && (
        <div className="mt-1 grid grid-cols-2 gap-1.5">
          <select className={input} value={Math.min(lv, th.levels)} onChange={(e) => setLv(Number(e.target.value))} aria-label="ระดับปลายทาง">{range(th.levels).reverse().map((l) => <option key={l} value={l}>ระดับ {l}</option>)}</select>
          <select className={input} value={Math.min(bn, Math.max(1, holderBinsAt(th, Math.min(lv, th.levels))))} onChange={(e) => setBn(Number(e.target.value))} aria-label="ช่องปลายทาง">{range(Math.max(1, holderBinsAt(th, Math.min(lv, th.levels)))).map((b) => <option key={b} value={b}>{holderBinLabel(th, b).replace("ช.", "ช่อง ")}</option>)}</select>
        </div>
      )}
      {th && th.warehouse_id && holder.warehouse_id && th.warehouse_id !== holder.warehouse_id && item.sku_id && <p className="mt-1 text-amber-700"><Icon name="alert-triangle" className="mr-0.5" />คนละโซนสต็อก — ระบบจะถามยืนยันการโอนสต็อกก่อน</p>}
      <div className="mt-1 flex items-center gap-1.5">
        <span className="text-slate-600">จำนวน</span>
        <input className={`${inputNum} text-center`} inputMode="decimal" value={qty} onChange={(e) => { setQty(e.target.value); setErr(null); }} aria-label="จำนวนที่ย้าย" />
        <span className="text-slate-500">จาก {fmt(item.qty)}</span>
        <div className="flex-1" />
        <button type="button" className={`${btn} h-7`} onClick={onCancel}>ยกเลิก</button>
        <button type="button" className={`${btn} h-7 border-blue-300 text-blue-700`} onClick={go}>ย้าย</button>
      </div>
      {err && <p className="mt-1 text-red-600">{err}</p>}
    </div>
  );
}

/** ของในโซนที่ยังไม่ได้จัดเข้าช่อง (ข้อเสนอ 1) — กด "จัดเข้าช่อง" = เติมสินค้า+จำนวนลงแถบใส่ของ */
function UnlocatedModal({ zoneCode, rows, canPut, onClose, onPut }: { zoneCode: string; rows: (WhStockRow & { located: number; missing: number })[]; canPut: boolean; onClose: () => void; onPut: (r: WhStockRow & { missing: number }) => void }) {
  const [q, setQ] = useState("");
  const s = q.trim().toLowerCase();
  const list = s ? rows.filter((r) => `${r.code} ${r.name}`.toLowerCase().includes(s)) : rows;
  return (
    <ERPModal open onClose={onClose} title={`ยังไม่มีที่อยู่ · โซน ${zoneCode}`} description="ยอดในระบบมากกว่าของที่จดไว้ในช่อง — จัดเข้าช่องเพื่อให้รู้ว่าของอยู่ไหน" size="lg" defaultExpanded={false} storageKey="wh3d-unlocated">
      <input className={input} placeholder="ค้นรหัส / ชื่อสินค้า" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
      <div className="mt-2 overflow-x-auto">
        <table className="w-full min-w-[460px] text-sm">
          <thead><tr className="border-b border-slate-200 text-left text-xs text-slate-500"><th className="py-1.5 pr-2 font-medium">รหัส</th><th className="pr-2 font-medium">ชื่อสินค้า</th><th className="pr-2 text-right font-medium">ยอดระบบ</th><th className="pr-2 text-right font-medium">ในช่อง</th><th className="pr-2 text-right font-medium">ยังไม่มีที่อยู่</th><th /></tr></thead>
          <tbody>
            {list.slice(0, 500).map((r) => (
              <tr key={r.product_id} className="border-b border-slate-100">
                <td className="py-1.5 pr-2 font-mono text-xs">{r.code}</td><td className="pr-2">{r.name}</td>
                <td className="pr-2 text-right">{fmt(r.qty_on_hand)}</td><td className="pr-2 text-right text-slate-500">{fmt(r.located)}</td>
                <td className="pr-2 text-right font-medium text-amber-700">{fmt(r.missing)}</td>
                <td>{canPut && <button type="button" className={`${btn} h-7 text-xs`} onClick={() => onPut(r)}>จัดเข้าช่อง</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!list.length && <p className="py-6 text-center text-sm text-slate-500">ไม่เจอ &quot;{q}&quot;</p>}
      </div>
    </ERPModal>
  );
}

/** ใบนับรายชั้นวาง/ตู้ (ข้อเสนอ 6): กรอกที่นับได้ → บันทึกจำนวนในช่อง → เทียบยอดระบบ + ปุ่มปรับยอดระบบให้ตรง (ต้องมีสิทธิ์ปรับยอด) */
function CountModal({ holder, lines, items, stock, ops, prefix, onClose }: { holder: WhHolder; lines: WhBinItem[]; items: WhBinItem[]; stock?: StockInfo; ops: BinOps; prefix: string; onClose: () => void }) {
  const [counted, setCounted] = useState<Record<string, string>>(() => Object.fromEntries(lines.map((l) => [l.id, String(l.qty)])));
  const [adds, setAdds] = useState<(BinSpot & { sku: SkuPickerValue; qty: number })[]>([]);
  const [nl, setNl] = useState({ level: 1, bin: 1, qty: "1", sku: null as SkuPickerValue | null });
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [adjusting, setAdjusting] = useState<string | null>(null);
  const dirty = lines.some((l) => Number(counted[l.id]) !== l.qty) || adds.length > 0;
  const save = async () => {
    setBusy(true);
    const ok = await ops.count(holder, lines.filter((l) => counted[l.id] !== undefined && Number(counted[l.id]) !== l.qty).map((l) => ({ id: l.id, qty: Math.max(0, Number(counted[l.id]) || 0) })), adds);
    setBusy(false);
    if (ok) { setSaved(true); setAdds([]); }
  };
  // หลังบันทึก: SKU ของที่นี่ที่ยอดระบบไม่ตรงกับของในช่องทั้งโซน
  const zone = holder.warehouse_id;
  const mine = [...new Map(items.filter((x) => holderIdOf(x) === holder.id && x.sku_id).map((x) => [x.sku_id!, x])).values()];
  const diffs = zone && stock?.loaded ? mine.map((x) => { const k = stockKey(zone, x.sku_id!); const sys = stock.sys.get(k) ?? 0, loc = stock.located.get(k) ?? 0; return { x, sys, loc }; }).filter((d) => Math.abs(d.sys - d.loc) > 1e-9) : [];
  return (
    <ERPModal open onClose={onClose} title={`นับสต็อก ${holder.title}`} description="กรอกจำนวนที่นับได้จริงในแต่ละช่อง (0 = ไม่มีแล้ว) · ของในกล่องนับที่แผงกล่อง" size="lg" defaultExpanded={false} storageKey="wh3d-count"
      hasUnsavedChanges={dirty && !saved}
      footer={<div className="flex w-full items-center gap-2"><span className="flex-1 text-xs text-slate-500">{saved ? "บันทึกผลนับแล้ว" : `${lines.length} รายการ`}</span><button type="button" className={btn} onClick={onClose}>ปิด</button>{!saved && <button type="button" className={`${btn} border-blue-300 text-blue-700`} disabled={busy || !dirty} onClick={() => void save()}>{busy ? "กำลังบันทึก…" : "บันทึกผลนับ"}</button>}</div>}>
      {!saved ? (
        <>
          <table className="w-full text-sm">
            <thead><tr className="border-b border-slate-200 text-left text-xs text-slate-500"><th className="py-1.5 pr-2 font-medium">ช่อง</th><th className="pr-2 font-medium">สินค้า</th><th className="pr-2 text-right font-medium">ในระบบ</th><th className="text-right font-medium">นับได้</th></tr></thead>
            <tbody>
              {lines.slice().sort((a, b) => (b.level - a.level) || (a.bin - b.bin)).map((l) => (
                <tr key={l.id} className="border-b border-slate-100">
                  <td className="py-1 pr-2 font-mono text-xs">{holderBinCode("", holder, l.level, l.bin)}</td>
                  <td className="pr-2"><span className="font-mono text-[11px] text-slate-500">{l.code}</span> {l.name}</td>
                  <td className="pr-2 text-right text-slate-500">{fmt(l.qty)}</td>
                  <td className="text-right"><input className={`${inputNum} text-center ${Number(counted[l.id]) !== l.qty ? "border-amber-400 bg-amber-50" : ""}`} inputMode="decimal" value={counted[l.id] ?? ""} onChange={(e) => setCounted((c) => ({ ...c, [l.id]: e.target.value }))} aria-label={`นับได้ ${l.code}`} /></td>
                </tr>
              ))}
              {adds.map((a, i) => (
                <tr key={`add${i}`} className="border-b border-slate-100 bg-emerald-50/50">
                  <td className="py-1 pr-2 font-mono text-xs">{holderBinCode("", holder, a.level, a.bin)}</td>
                  <td className="pr-2"><span className="font-mono text-[11px] text-slate-500">{a.sku.code}</span> {a.sku.name} <span className="text-[11px] text-emerald-700">· เจอเพิ่ม</span></td>
                  <td className="pr-2 text-right text-slate-400">—</td>
                  <td className="text-right">{fmt(a.qty)} <button type="button" className="ml-1 text-slate-400 hover:text-red-600" onClick={() => setAdds((l) => l.filter((_, j) => j !== i))} aria-label="เอาออก"><Icon name="x" /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
          {!lines.length && !adds.length && <p className="py-3 text-sm text-slate-500">ยังไม่มีของที่จดไว้ — เพิ่มของที่นับเจอด้านล่าง</p>}
          <div className="mt-3 rounded-lg border border-dashed border-slate-300 p-2">
            <div className="mb-1 text-xs font-medium text-slate-600">เจอของที่ยังไม่มีในรายการ</div>
            <div className="grid grid-cols-2 gap-1.5">
              <select className={input} value={nl.level} onChange={(e) => setNl({ ...nl, level: Number(e.target.value) })} aria-label="ระดับ">{range(holder.levels).reverse().map((l) => <option key={l} value={l}>ระดับ {l}</option>)}</select>
              <select className={input} value={nl.bin} onChange={(e) => setNl({ ...nl, bin: Number(e.target.value) })} aria-label="ช่อง">{range(Math.max(1, holderBinsAt(holder, nl.level))).map((b) => <option key={b} value={b}>{holderBinLabel(holder, b).replace("ช.", "ช่อง ")}</option>)}</select>
            </div>
            <div className="mt-1.5"><SkuPicker value={nl.sku} placeholder="ค้นสินค้า / ยิงบาร์โค้ด" salesOnly={false} onChange={(v) => setNl({ ...nl, sku: v })} /></div>
            <div className="mt-1.5 flex gap-1.5">
              <input className={`${inputNum} text-center`} inputMode="decimal" value={nl.qty} onChange={(e) => setNl({ ...nl, qty: e.target.value })} aria-label="จำนวนที่เจอ" />
              <button type="button" className={`${btn} flex-1`} disabled={!nl.sku || !(Number(nl.qty) > 0)} onClick={() => { if (nl.sku) { setAdds((l) => [...l, { ...spotOf(holder, nl.level, nl.bin), sku: nl.sku!, qty: Number(nl.qty) }]); setNl({ ...nl, sku: null, qty: "1" }); } }}><Icon name="plus" />เพิ่มในใบนับ</button>
            </div>
          </div>
        </>
      ) : (
        <div>
          {!zone ? <p className="text-sm text-slate-600">{holder.title} ยังไม่ตั้งโซนสต็อก — บันทึกจำนวนในช่องแล้ว แต่ยังเทียบยอดระบบไม่ได้</p>
            : !stock?.loaded ? <p className="text-sm text-slate-500">กำลังโหลดยอดระบบ…</p>
            : !diffs.length ? <p className="text-sm text-emerald-700"><Icon name="circle-check" className="mr-1" />ยอดระบบโซน {stock.zoneCode(zone)} ตรงกับของในช่องทุกรายการของที่นี่</p>
            : (
              <>
                <p className="mb-2 text-sm text-slate-600">รายการที่ยอดระบบโซน {stock.zoneCode(zone)} ไม่ตรงกับของในช่อง <b className="font-medium">รวมทุกช่องในโซนนี้</b> — ปรับยอดระบบเฉพาะเมื่อมั่นใจว่าจดของครบทุกช่องแล้ว</p>
                <table className="w-full text-sm">
                  <thead><tr className="border-b border-slate-200 text-left text-xs text-slate-500"><th className="py-1.5 pr-2 font-medium">สินค้า</th><th className="pr-2 text-right font-medium">ยอดระบบ</th><th className="pr-2 text-right font-medium">ในช่องทั้งโซน</th><th /></tr></thead>
                  <tbody>
                    {diffs.map(({ x, sys, loc }) => (
                      <tr key={x.sku_id} className="border-b border-slate-100">
                        <td className="py-1.5 pr-2"><span className="font-mono text-[11px] text-slate-500">{x.code}</span> {x.name}</td>
                        <td className="pr-2 text-right">{fmt(sys)}</td><td className="pr-2 text-right font-medium">{fmt(loc)}</td>
                        <td className="text-right">{stock.canAdjust
                          ? <button type="button" className={`${btn} h-7 text-xs`} disabled={adjusting === x.sku_id} onClick={async () => { setAdjusting(x.sku_id!); await ops.adjustToLocated(x.sku_id!, zone, `${x.code} ${fmt(sys)} → ${fmt(loc)}`); setAdjusting(null); }}>{adjusting === x.sku_id ? "กำลังปรับ…" : `ปรับเป็น ${fmt(loc)}`}</button>
                          : <span className="text-[11px] text-slate-500">ต้องมีสิทธิ์ปรับยอด</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
          <p className="mt-2 text-[11px] text-slate-400">ที่อยู่ช่อง: {prefix}…</p>
        </div>
      )}
    </ERPModal>
  );
}

/** ของทั้งชั้นตึก (ทุกชั้นวาง + ตู้ + กอง) · ค้นได้ · กดแถว = ไปที่ช่อง/กล่อง · Excel */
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
          { key: "where", header: "ที่อยู่ (ชั้นวาง/ตู้-ระดับ-ช่อง / กอง)", width: 24 }, { key: "holder", header: "วางแบบ", width: 16 },
          { key: "code", header: "รหัสสินค้า", width: 16 }, { key: "name", header: "ชื่อสินค้า", width: 36 }, { key: "qty", header: "จำนวน", width: 10 }, { key: "unit", header: "หน่วย", width: 8 },
        ],
        context: { entityType: "wh_bin_item", mode: s ? "filtered_all" : "visible", totalRows: rows.length, filterDesc: `${building.code}-${floor.name}${s ? ` ค้น "${q.trim()}"` : ""}` },
      });
    } catch (e) { setErr(e instanceof Error ? e.message : "ส่งออกไม่ได้"); }
    setBusy(false);
  };
  return (
    <ERPModal open={open} onClose={onClose} title={`ของทั้งชั้น ${building.code}-${floor.name}`} description="ทุกชั้นวาง/ตู้ (วางตรงในช่อง + ในกล่อง) และทุกกองกล่อง · กดแถวเพื่อไปที่ช่อง/กล่องนั้น" size="xl" defaultExpanded={false} storageKey="wh3d-floor-contents"
      footer={<div className="flex w-full items-center gap-2"><span className="flex-1 text-xs text-slate-500">{rows.length} รายการ{s ? ` (จาก ${all.length})` : ""} · กองกล่อง {stackCount} ใบ</span><button type="button" className={btn} onClick={onClose}>ปิด</button><button type="button" className={`${btn} border-emerald-300 text-emerald-700`} disabled={busy || !rows.length} onClick={() => void excel()}><Icon name="file-spreadsheet" />{busy ? "กำลังสร้าง…" : "ส่งออก Excel"}</button></div>}>
      <div className="flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2">
        <Icon name="search" className="text-slate-400" />
        <input className="flex-1 bg-transparent text-sm outline-none" placeholder="ค้นรหัส / ชื่อสินค้า / ชั้นวาง / กล่อง" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
        {q && <button type="button" onClick={() => setQ("")} aria-label="ล้างคำค้น"><Icon name="x" className="text-slate-400" /></button>}
      </div>
      {err && <p className="mt-1 text-xs text-red-600">{err}</p>}
      {!all.length ? (
        <p className="py-10 text-center text-sm text-slate-500">ชั้นนี้ยังไม่มีของที่จดไว้ — เลือกชั้นวาง/ตู้แล้วใส่ของในช่อง หรือใส่ของในกล่อง</p>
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
