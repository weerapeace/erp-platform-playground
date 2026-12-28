"use client";

/**
 * 🗺️ WarehouseBinPickerModal — ป๊อปเลือกช่องเก็บจากผังคลัง 3D (ของกลาง · เจ้าของเลือก 2026-12-07 แบบ A + ข้อเสนอ 1-5)
 *
 *   <WarehouseBinPickerModal open onClose={…} onPick={(code) => setBin(code)}
 *     warehouseId={session.warehouse_id} countLines={lines} currentCode={bin} suggestEmpty={isNewItem} imageOf={(sku) => url} />
 *
 * - ภาพ 3D = ตัววาดเดิม components/warehouse-3d (ไม่มีตัวที่ 2) · ผังอ่านอย่างเดียว ไม่แก้ผัง/ของในช่อง
 * - กดช่องในภาพ (หรือในตารางช่องข้างขวา) → เห็นของในช่อง (รูป ชื่อ ยอดล่าสุด) → "เลือกช่องนี้" ส่งรหัสช่องกลับ
 * - ส่ง countLines = ระบายสีรอบนับ: ยังไม่นับ / กำลังนับ (มีคนบันทึกใน 10 นาที + ชื่อ) / นับแล้ว / ต่างจากระบบมาก (เกณฑ์ตั้งได้ จำต่อคน)
 * - ค้นสินค้า → ไฮไลต์ช่องที่มีสินค้านั้น (ทุกชั้นของโซน) · ปุ่ม "ช่องว่าง" = เสนอช่องว่างใกล้ช่องปัจจุบัน · เตือนช่องเต็ม/ใกล้เต็ม
 * - ไม่ส่ง countLines = ใช้เลือกช่องทั่วไปได้ (ไม่มีสีรอบนับ)
 * ใช้คู่: findNextUncountedBin (ปุ่ม "ช่องถัดไปที่ยังไม่นับ") · useCountDiffRule / DiffRuleField (เกณฑ์ต่างมาก ใช้ร่วมกับหน้าผังคลัง)
 * กติกา pure: lib/warehouse-bin-picker.ts · สถานะช่อง: binCountStatus (lib/warehouse-layout) · คู่มือ docs/warehouse-bin-picker.md
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { ERPModal } from "@/components/modal";
import { tr } from "@/lib/lang";
import { Icon } from "@/components/icon";
import { Warehouse3D, floorModel, parsePick, COUNT_TINT, COUNT_TINT_LABEL } from "@/components/warehouse-3d";
import {
  binBusyBy, binCountStatus, findBinByCode, holderBinLabel, holderBinTotal, holderOf, COUNT_DIFF_DEFAULT,
  type CountDiffRule, type WhBinCountStatus, type WhCountLineLite, type WhLayoutResponse,
  binCodeLabel, binCodeParts, groupsOfBin, holderGroupCode, holderLevelLabel, isGroupCode, levelGroupCode,
} from "@/lib/warehouse-layout";
import { binFill, emptySpots, floorSpots, goodsAt, searchSpots, zoneFloors, type BinSpot } from "@/lib/warehouse-bin-picker";
import { layoutTreeOf as treeOf, loadWarehouseLayout, useCountDiffRule, zoneSpots } from "./shared";
import { useWh3dView, Wh3dViewBar } from "@/components/warehouse-3d/view-bar";
import { Wh3dBasicToolbox } from "@/components/warehouse-3d/tools";
import type { StageTool } from "@/components/warehouse-3d";

export { loadWarehouseLayout, findNextUncountedBin, useCountDiffRule } from "./shared";
/** โหมดเลือกขอบเขต (เปิดรอบนับจากผัง) — หน้าที่ใช้แค่โหมดนี้ import จาก "./scope" ตรง ๆ จะเบากว่า */
export { WarehouseScopePickerModal, type ScopeBusy } from "./scope";
export type BinPickerLine = WhCountLineLite & { product_name?: string | null };

/** ช่องตั้งเกณฑ์ต่างมาก: "ต่าง ≥ [10]% หรือ ≥ [5] ชิ้น" */
export function DiffRuleField({ rule, onChange }: { rule: CountDiffRule; onChange: (v: CountDiffRule) => void }) {
  const num = (k: keyof CountDiffRule) => (
    <input type="number" min={0} inputMode="decimal" value={rule[k]} aria-label={k === "pct" ? "เปอร์เซ็นต์" : "จำนวนชิ้น"}
      onChange={(e) => onChange({ ...rule, [k]: Math.max(0, Number(e.target.value) || 0) })}
      className="h-7 w-14 rounded-md border border-slate-200 px-1.5 text-right text-xs tabular-nums outline-none focus:border-blue-400" />
  );
  return (
    <div className="flex flex-wrap items-center gap-1 text-xs text-slate-600">
      <span>ส้ม = ต่างจากระบบ ≥</span>{num("pct")}<span>% หรือ ≥</span>{num("qty")}<span>ชิ้น</span>
      {(rule.pct !== COUNT_DIFF_DEFAULT.pct || rule.qty !== COUNT_DIFF_DEFAULT.qty) && (
        <button type="button" onClick={() => onChange(COUNT_DIFF_DEFAULT)} className="ml-1 text-blue-700 underline">ค่าเริ่ม</button>
      )}
    </div>
  );
}

/** คำอธิบายสี 4 สถานะ */
export function CountLegend({ className = "" }: { className?: string }) {
  return (
    <div className={`flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-600 ${className}`}>
      {(["no", "busy", "ok", "diff"] as const).map((k) => (
        <span key={k} className="inline-flex items-center gap-1.5"><span className="inline-block h-3 w-3 rounded-sm border border-black/10" style={{ background: COUNT_TINT[k] }} />{COUNT_TINT_LABEL[k]}</span>
      ))}
    </div>
  );
}

/** group = นับทั้งชั้น (level) / ทั้งตู้ (holder) — 2026-12-18 */
type Sel = { holderId: string; level?: number; bin?: number; group?: "level" | "holder" };
const fmtQty = (n: number) => Number(n || 0).toLocaleString("th-TH", { maximumFractionDigits: 3 });
const ago = (iso: string) => { const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000)); return m < 1 ? "เมื่อสักครู่" : `${m} นาทีก่อน`; };

export function WarehouseBinPickerModal({ open, onClose, onPick, warehouseId, countLines, currentCode, suggestEmpty = false, imageOf, title = "เลือกช่องเก็บจากคลัง 3D" }: {
  open: boolean;
  onClose: () => void;
  /** รหัสช่องที่เลือก เช่น A-2F-A-03-2-1 */
  onPick: (code: string) => void;
  /** โซนสต็อก (คลัง) ของงานนี้ — โชว์ชัดเฉพาะที่เก็บของโซนนี้ · ไม่ส่ง = ทุกโซน */
  warehouseId?: string | null;
  /** ผลนับของรอบ → ระบายสีความคืบหน้า + ของที่นับแล้วในช่อง · ไม่ส่ง = ไม่ระบาย */
  countLines?: BinPickerLine[];
  /** ช่องที่ใส่อยู่ตอนนี้ (เปิดป๊อปแล้วไปที่ช่องนี้) */
  currentCode?: string | null;
  /** กำลังเพิ่มสินค้าใหม่ → เปิดโหมด "ช่องว่าง" ให้เลย + เตือนช่องเต็ม */
  suggestEmpty?: boolean;
  /** รูปสินค้าตามรหัส SKU (ของที่นับในรอบนี้ไม่มีรูปในตัว) */
  imageOf?: (skuCode: string) => string | null | undefined;
  title?: string;
}) {
  const [data, setData] = useState<WhLayoutResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [floorId, setFloorId] = useState<string | null>(null);
  const [sel, setSel] = useState<Sel | null>(null);
  const [q, setQ] = useState("");
  const [emptyMode, setEmptyMode] = useState(false);
  const [rule, setRule] = useCountDiffRule();
  const [tick, setTick] = useState(0);
  const counting = !!countLines;
  const lines = useMemo(() => countLines ?? [], [countLines]);

  const load = useCallback((force = false) => {
    setError(null);
    loadWarehouseLayout(force).then(setData).catch((e) => setError(e instanceof Error ? e.message : "โหลดผังคลังไม่ได้"));
  }, []);
  useEffect(() => { if (open) load(); }, [open, load]);
  // "กำลังนับ" หมดเวลาเองทุก 10 นาที → คำนวณใหม่ทุกนาทีที่ป๊อปเปิด
  useEffect(() => { if (!open) return; const t = window.setInterval(() => setTick((n) => n + 1), 60_000); return () => window.clearInterval(t); }, [open]);

  const tree = useMemo(() => (data ? treeOf(data) : null), [data]);
  const floors = useMemo(() => (tree ? zoneFloors(tree, warehouseId) : []), [tree, warehouseId]);
  const zoneMatch = floors[0]?.zoneMatch ?? false;

  // เปิดป๊อป: ไปช่องที่ใส่อยู่ (ถ้าเจอบนผัง) ไม่งั้นชั้นแรกของโซน · โหมดช่องว่างเมื่อเพิ่มสินค้าใหม่
  useEffect(() => {
    if (!open || !tree) return;
    const gp = isGroupCode(currentCode) ? binCodeParts(currentCode) : null;
    const gHit = gp ? floors.flatMap((f) => floorSpots(tree, f.building, f.floor)).find((s) => groupsOfBin(s.code).includes(String(currentCode).toUpperCase())) : null;
    const hit = currentCode && !gp ? findBinByCode(tree, currentCode) : null;
    if (gp && gHit) { setFloorId(gHit.floorId); setSel(gp.level ? { holderId: gHit.holder.id, level: gp.level, group: "level" } : { holderId: gHit.holder.id, group: "holder" }); }
    else if (hit && floors.some((f) => f.floor.id === hit.floorId)) { setFloorId(hit.floorId); setSel({ holderId: hit.holder.id, level: hit.level, bin: hit.bin }); }
    else { setFloorId((cur) => (cur && floors.some((f) => f.floor.id === cur) ? cur : floors[0]?.floor.id ?? null)); setSel(null); }
    setEmptyMode(suggestEmpty); setQ("");
  }, [open, tree, floors, currentCode, suggestEmpty]);

  const fl = floors.find((f) => f.floor.id === floorId) ?? null;
  const status = useMemo<Map<string, WhBinCountStatus>>(() => (counting ? binCountStatus(lines, { rule }) : new Map()), [counting, lines, rule, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const busyBy = useMemo(() => (counting ? binBusyBy(lines) : new Map<string, { by: string; at: string }>()), [counting, lines, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const binItems = useMemo(() => data?.binItems ?? [], [data]);
  const boxes = useMemo(() => data?.boxes ?? [], [data]);

  /** ช่องทั้งหมดของชั้นนี้ (ทุกโซน — ใช้หาช่องที่กด) · ช่องของโซนนี้ (ใช้นับความคืบหน้า/ช่องว่าง) · ทุกช่องของโซน (ค้นข้ามชั้น) */
  const floorAll = useMemo(() => (tree && fl ? floorSpots(tree, fl.building, fl.floor) : []), [tree, fl]);
  const floorZone = useMemo(() => (tree && fl ? floorSpots(tree, fl.building, fl.floor, warehouseId) : []), [tree, fl, warehouseId]);
  const allZone = useMemo(() => (tree ? zoneSpots(tree, warehouseId) : []), [tree, warehouseId]);

  const spot = useMemo(() => (sel?.level && sel.bin ? floorAll.find((s) => s.holder.id === sel.holderId && s.level === sel.level && s.bin === sel.bin) ?? null : null), [floorAll, sel]);
  const holder = useMemo(() => (tree && sel ? holderOf(tree, sel.holderId) : null), [tree, sel]);
  // นับทั้งชั้น / ทั้งตู้ → ช่องเสมือน (รหัสกลุ่ม · ช่อง 0) ใช้กับรายการของ/สถานะ/ปุ่มเลือก
  const canGroup = !!holder && holder.units.length <= 1;
  const gSpot = useMemo<BinSpot | null>(() => {
    if (!sel?.group || !holder || !canGroup) return null;
    const first = floorAll.find((x) => x.holder.id === holder.id && (sel.group === "holder" || x.level === sel.level));
    const code = first ? (sel.group === "level" ? levelGroupCode(first.code) : holderGroupCode(first.code)) : null;
    return code && first ? { code, holder, level: sel.group === "level" ? sel.level ?? 0 : 0, bin: 0, floorId: first.floorId } : null;
  }, [sel, holder, canGroup, floorAll]);
  const inGroup = (s: BinSpot) => !!gSpot && s.holder.id === gSpot.holder.id && (gSpot.level === 0 || s.level === gSpot.level);
  const pick = spot ?? gSpot;

  const found = useMemo(() => searchSpots(allZone, q, binItems, boxes, lines), [allZone, q, binItems, boxes, lines]);
  const empties = useMemo(() => (emptyMode ? emptySpots(floorZone, binItems, boxes, lines, spot?.code ?? currentCode) : []), [emptyMode, floorZone, binItems, boxes, lines, spot, currentCode]);
  const listed = q.trim() ? found : emptyMode ? empties : [];

  const counted = floorZone.filter((s) => status.has(s.code.toUpperCase())).length;
  const pct = floorZone.length ? Math.round((counted / floorZone.length) * 100) : 0;

  const [tool, setTool] = useState<StageTool>("select");
  const view = useWh3dView();   // แถบมุมมอง 3D ของกลาง (ผนัง · ซ่อนชื่อ) จำต่อคน
  const model = useMemo(() => {
    if (!tree || !data || !fl) return null;
    const bins: Record<string, WhBinCountStatus> = {};
    if (counting) for (const s of floorAll) { const st = status.get(s.code.toUpperCase()); if (st) bins[`${s.holder.id}:${s.level}:${s.bin}`] = st; }
    // ตู้ = ไฮไลต์ทั้งตู้ · กล่องอะไหล่ = ไฮไลต์ทีละใบ (bin:…)
    const hits = listed.filter((s) => s.floorId === fl.floor.id).flatMap((s) => (s.holder.kind === "rack" ? [`bin:${s.holder.id}:${s.level}:${s.bin}`] : [s.holder.id, `bin:${s.holder.id}:${s.level}:${s.bin}`]));
    const selected = sel ? (holder?.kind === "rack" ? { kind: "rack", id: sel.holderId, level: sel.level, bin: sel.bin } : { kind: "item", id: sel.holderId, level: sel.level, bin: sel.bin }) : null;
    return floorModel(tree, fl.floor.id, {
      ...view.modelFlags, editable: false, stockZones: data.stockZones, zoneColors: data.zoneColors ?? {}, zoneFilter: zoneMatch ? warehouseId ?? null : null,
      selected, boxes, binItems, hits, countTint: counting ? { bins } : null,
    });
  }, [tree, data, fl, floorAll, status, counting, listed, sel, holder, zoneMatch, warehouseId, boxes, binItems, view.modelFlags.fullWalls, view.modelFlags.solidWalls, view.modelFlags.tinyWalls, view.modelFlags.hideLabels]); // eslint-disable-line react-hooks/exhaustive-deps

  const onStagePick = (p: string | null) => {
    const pk = parsePick(p);
    if (!pk || !tree) return;
    if (pk.kind === "rack") setSel(pk.level && pk.bin ? { holderId: pk.id, level: pk.level, bin: pk.bin } : { holderId: pk.id });
    else if (pk.kind === "item" && holderOf(tree, pk.id)) setSel(pk.level && pk.bin ? { holderId: pk.id, level: pk.level, bin: pk.bin } : { holderId: pk.id });
  };
  const goSpot = (s: BinSpot) => { setFloorId(s.floorId); setSel({ holderId: s.holder.id, level: s.level, bin: s.bin }); };

  const goods = pick ? goodsAt(pick, binItems, boxes, lines) : [];
  const fill = spot && tree ? binFill(spot, tree, binItems, boxes, lines) : null;
  const st = pick ? status.get(pick.code.toUpperCase()) : undefined;
  const busy = pick ? busyBy.get(pick.code.toUpperCase()) : undefined;
  const choose = () => { if (!pick) return; onPick(pick.code); onClose(); };
  const pickLabel = pick ? binCodeLabel(pick.code, holder) : "";

  const statusColor = (s: BinSpot) => (counting ? COUNT_TINT[status.get(s.code.toUpperCase()) ?? "no"] : "#E4E2DA");

  return (
    <ERPModal open={open} onClose={onClose} title={title} size="xl" storageKey="warehouse-bin-picker"
      footer={<>
        <button type="button" onClick={onClose} className="h-9 rounded-lg border border-slate-200 px-4 text-sm text-slate-700 hover:bg-slate-50">ยกเลิก</button>
        <button type="button" onClick={choose} disabled={!pick}
          className="inline-flex h-9 min-w-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700 disabled:bg-slate-300">
          <Icon name="check" />{pick ? <><span className="hidden sm:inline">{gSpot && !spot ? tr("เลือก", "Pick") : tr("เลือกช่องนี้", "Pick this bin")}</span><span className="sm:hidden">{tr("เลือก", "Pick")}</span> <span className="truncate font-mono">{pickLabel}</span></> : "แตะช่องในผังก่อน"}
        </button>
      </>}>
      {error ? (
        <div className="flex flex-col items-center gap-3 py-16 text-sm text-slate-600">
          <Icon name="alert-triangle" className="text-2xl text-amber-500" />{error}
          <button type="button" onClick={() => load(true)} className="h-9 rounded-lg border border-slate-200 px-4 hover:bg-slate-50">ลองใหม่</button>
        </div>
      ) : !data ? (
        <div className="py-16 text-center text-sm text-slate-500">กำลังโหลดผังคลัง…</div>
      ) : !floors.length ? (
        <div className="py-16 text-center text-sm text-slate-600">ยังไม่มีชั้นวางบนผังคลัง — วาดผังได้ที่หน้า <a href="/inventory/layout" className="text-blue-700 underline">ผังคลัง 3D</a> · ระหว่างนี้พิมพ์/สแกนรหัสช่องเองได้</div>
      ) : (
        <div className="grid gap-3 lg:grid-cols-[minmax(0,1.6fr)_minmax(300px,1fr)]">
          {/* ซ้าย: เครื่องมือ + ภาพ 3D */}
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              {floors.length > 1 && (
                <select value={floorId ?? ""} onChange={(e) => { setFloorId(e.target.value); setSel(null); }} aria-label="ชั้น"
                  className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-sm">
                  {floors.map((f) => <option key={f.floor.id} value={f.floor.id}>ตึก {f.building.code} · ชั้น {f.floor.name}</option>)}
                </select>
              )}
              {floors.length === 1 && fl && <span className="rounded-md bg-slate-100 px-2 py-1 text-xs text-slate-600">ตึก {fl.building.code} · ชั้น {fl.floor.name}</span>}
              <div className="relative min-w-[180px] flex-1">
                <Icon name="search" className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นสินค้า (รหัส/ชื่อ) แล้วไฮไลต์ช่อง"
                  className="h-9 w-full rounded-lg border border-slate-200 pl-8 pr-8 text-sm outline-none focus:border-blue-400" />
                {q && <button type="button" onClick={() => setQ("")} aria-label="ล้างคำค้น" className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:bg-slate-100"><Icon name="x" /></button>}
              </div>
              <button type="button" onClick={() => setEmptyMode((v) => !v)} aria-pressed={emptyMode}
                className={`inline-flex h-9 items-center gap-1 rounded-lg border px-3 text-sm ${emptyMode ? "border-blue-300 bg-blue-50 text-blue-800" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
                <Icon name="package" />ช่องว่าง
              </button>
            </div>
            {model && (
              <Warehouse3D model={model} onPick={onStagePick} tool={tool} toolbox={<Wh3dBasicToolbox prefKey="wh3d_basic_toolbox" tool={tool} setTool={setTool} />} corner={<Wh3dViewBar view={view} />} className="h-[42vh] min-h-[280px] lg:h-[calc(94vh-260px)] lg:min-h-[380px]" />
            )}
            {counting && (
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <CountLegend />
                  <span className="text-xs text-slate-600">นับแล้ว <b className="font-medium text-slate-800">{counted.toLocaleString("th-TH")} / {floorZone.length.toLocaleString("th-TH")}</b> ช่อง (ชั้นนี้) · {pct}%</span>
                </div>
                <DiffRuleField rule={rule} onChange={setRule} />
                <p className="text-[11px] text-slate-400">{tr("สีในภาพ 3D ระบายทุกช่อง ทั้งชั้นวาง ตู้ และชั้นเลื่อน", "Every slot is tinted in 3D: racks, cabinets and mobile shelves")}</p>
              </div>
            )}
          </div>

          {/* ขวา: ผลค้น/ช่องว่าง + ช่องที่เลือก */}
          <div className="min-w-0 space-y-3 lg:border-l lg:border-slate-100 lg:pl-3">
            {(q.trim() || emptyMode) && (
              <div className="rounded-xl border border-slate-200 p-2.5">
                <div className="mb-1.5 text-xs text-slate-500">
                  {q.trim() ? `เจอใน ${found.length.toLocaleString("th-TH")} ช่อง (ทุกชั้นของคลังนี้)` : `ช่องว่างชั้นนี้ ${empties.length.toLocaleString("th-TH")} ช่อง — เรียงจากใกล้ช่องปัจจุบัน`}
                </div>
                {listed.length ? (
                  <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto">
                    {listed.slice(0, 40).map((s) => (
                      <button key={`${s.floorId}:${s.code}`} type="button" onClick={() => goSpot(s)}
                        className={`rounded-md border px-2 py-1 font-mono text-xs ${spot?.code === s.code ? "border-blue-400 bg-blue-50 text-blue-800" : "border-slate-200 text-slate-700 hover:bg-slate-50"}`}>{s.code}</button>
                    ))}
                    {listed.length > 40 && <span className="self-center text-xs text-slate-400">+{listed.length - 40}</span>}
                  </div>
                ) : <p className="text-xs text-slate-500">{q.trim() ? "ยังไม่มีสินค้านี้บนผัง (ของในช่อง/กล่อง/ผลนับรอบนี้)" : "ชั้นนี้ไม่มีช่องว่าง ลองเปลี่ยนชั้น"}</p>}
              </div>
            )}

            {holder ? (
              <div className="rounded-xl border border-slate-200 p-2.5">
                <div className="mb-1.5 flex items-center gap-2 text-xs text-slate-500"><Icon name="map-pin" />{holder.title} · {canGroup ? tr("แตะช่อง = นับช่องเดียว · แตะป้ายชั้น = นับทั้งชั้น", "Tap a bin = one bin · tap a level = whole level") : tr("แตะช่องเพื่อเลือก", "Tap a bin to pick")}
                  {canGroup && <button type="button" onClick={() => setSel({ holderId: holder.id, group: "holder" })} aria-pressed={sel?.group === "holder"}
                    className={`ml-auto rounded-md border px-2 py-0.5 text-[11px] ${sel?.group === "holder" ? "border-blue-600 bg-blue-600 text-white" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>{tr("ทั้งตู้", "Whole unit")}</button>}
                </div>
                <div className="overflow-x-auto">
                  <div className="inline-grid gap-1" style={{ gridTemplateColumns: `${canGroup ? "auto " : ""}repeat(${holder.perLevel ? Math.max(1, ...holder.perLevel) : holderBinTotal(holder)}, minmax(30px, 1fr))` }}>
                    {Array.from({ length: holder.levels }, (_, i) => holder.levels - i).flatMap((level) => [
                      ...(canGroup ? [
                        <button key={`lv-${level}`} type="button" onClick={() => setSel({ holderId: holder.id, level, group: "level" })} aria-pressed={sel?.group === "level" && sel.level === level}
                          title={tr("นับทั้งชั้นนี้ (จัดลงช่องทีหลังได้)", "Count this whole level (assign bins later)")}
                          className={`h-8 whitespace-nowrap rounded border px-1.5 text-[11px] ${sel?.group === "level" && sel.level === level ? "border-blue-600 bg-blue-600 text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}>
                          {holderLevelLabel(holder, level)}
                        </button>,
                      ] : []),
                      ...Array.from({ length: holder.perLevel ? Math.max(1, ...holder.perLevel) : holderBinTotal(holder) }, (_, b) => {
                        const s = floorAll.find((x) => x.holder.id === holder.id && x.level === level && x.bin === b + 1);
                        if (!s) return <span key={`${level}-${b}`} />;
                        const on = spot === s || inGroup(s);
                        return (
                          <button key={s.code} type="button" onClick={() => setSel({ holderId: holder.id, level, bin: b + 1 })} title={s.code}
                            className={`h-8 rounded border text-[11px] text-slate-800 ${on ? "border-blue-600 ring-2 ring-blue-300" : "border-black/10"}`}
                            style={{ background: statusColor(s) }}>
                            {holder.topLevel === level ? tr("บน", "T") : level}-{holderBinLabel(holder, b + 1).replace("ช.", "")}
                          </button>
                        );
                      })])}
                  </div>
                </div>
              </div>
            ) : (
              <p className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-sm text-slate-500">แตะช่องบนชั้นวางในภาพ หรือแตะตู้แล้วเลือกช่องที่นี่</p>
            )}

            {pick && (
              <div className="rounded-xl border border-slate-200 p-2.5">
                <div className="text-xs text-slate-500">{spot ? tr("ช่องที่เลือก", "Selected bin") : tr("นับทั้งกลุ่ม — จัดลงช่องทีหลังได้", "Whole group — assign bins later")}</div>
                <div className="font-mono text-base font-medium text-slate-900">{pickLabel}</div>
                {!spot && gSpot && <div className="text-[11px] text-slate-500">{tr(`ครอบ ${floorAll.filter(inGroup).length} ช่อง`, `Covers ${floorAll.filter(inGroup).length} bins`)}</div>}
                {counting && (
                  <div className="mt-0.5 inline-flex items-center gap-1.5 text-xs text-slate-600">
                    <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: COUNT_TINT[st ?? "no"] }} />
                    {COUNT_TINT_LABEL[st ?? "no"]}{busy ? ` · ${busy.by} (${ago(busy.at)})` : ""}
                  </div>
                )}
                {fill && fill.state !== "ok" && (
                  <div className={`mt-2 flex items-start gap-1.5 rounded-lg px-2 py-1.5 text-xs ${fill.state === "full" ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-800"}`}>
                    <Icon name="alert-triangle" className="mt-0.5 shrink-0" />
                    <span>{fill.state === "full" ? "ช่องนี้เต็มแล้ว" : "ช่องนี้ใกล้เต็ม"} — มีสินค้า {fill.kinds} ชนิด{fill.volPct != null ? ` · กล่องกินที่ ${fill.volPct}%` : ""}{suggestEmpty ? " · ลองกด \"ช่องว่าง\" หาช่องอื่น" : ""}</span>
                  </div>
                )}
                <div className="mt-2 divide-y divide-slate-100 border-t border-slate-100">
                  {goods.length ? goods.map((g) => {
                    const src = g.image_url || (g.source === "count" ? imageOf?.(g.code) : null);
                    return (
                      <div key={g.key} className="flex min-w-0 items-center gap-2 py-1.5">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-md bg-slate-100">
                          {src ? <img src={src} alt="" className="h-full w-full object-cover" loading="lazy" /> : <Icon name="photo" className="text-slate-400" />}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-mono text-[11px] text-slate-500">{g.code}</div>
                          <div className="truncate text-xs text-slate-800" title={g.name}>{g.name}</div>
                        </div>
                        <div className="shrink-0 text-right">
                          <div className="text-sm font-medium tabular-nums text-slate-900">{fmtQty(g.qty)}{g.unit ? <span className="ml-0.5 text-[11px] font-normal text-slate-500">{g.unit}</span> : null}</div>
                          <div className="text-[10px] text-slate-400">{g.source === "count" ? `นับรอบนี้${g.by ? ` · ${g.by}` : ""}` : "ยอดในช่อง"}</div>
                        </div>
                      </div>
                    );
                  }) : <p className="py-2 text-xs text-slate-500">ช่องว่าง — ยังไม่มีของในช่องนี้</p>}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </ERPModal>
  );
}
