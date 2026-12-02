"use client";

/**
 * แผงข้างของหน้าผังคลัง 3D (/inventory/layout) — โหมด "ดูของ" กับ "จัดผัง" ตามระดับที่ดูอยู่ (สาขา / ตึก / ชั้น)
 * ทุกการแก้เรียกฟังก์ชันจาก page.tsx (ซึ่งบันทึกอัตโนมัติ + ย้อนกลับได้) — แผงนี้ไม่ยิง API เอง
 */
import { useEffect, useState } from "react";
import { Icon } from "@/components/icon";
import {
  binCode, LIMITS, ZONE_KIND_LABEL, ZONE_KINDS, rackBinCount, stockZoneColor, rackLevelHeights, resizeLevelHeights, aisleWarnings,
  COLOR_SWATCHES, SNAP_STEPS, DEFAULT_LEVEL_H, LEVEL_H_LIMIT, NO_ZONE_TONE,
  PART_KIND_LABEL, isOpening, openingLen, templateSummary, floorSnapshot, diffSnapshot,
  ITEM_DEF, ITEM_KINDS, ZONE_STYLES, itemColor, isStorageItem, mobileUnits, mobileUnitCode,
  type WhBuilding, type WhFloor, type WhFloorZone, type WhLayoutTree, type WhRack, type WhSite, type WhStockZone, type WhTrashItem, type WhZoneKind, type AlignMode,
  type WhFloorPart, type WhPartKind, type WhRackTemplate, type WhFloorVersion, type WhFloorItem, type WhItemKind,
} from "@/lib/warehouse-layout";

export type Sel = { kind: "building" | "rack" | "zone" | "part" | "item"; id: string; level?: number; bin?: number } | null;

export type EditApi = {
  addSite: () => void; updateSite: (patch: Partial<WhSite>) => void; deleteSite: () => void;
  addBuilding: () => void; updateBuilding: (id: string, patch: Partial<WhBuilding>) => void; deleteBuilding: (id: string) => void;
  addFloor: (buildingId: string) => void; updateFloor: (id: string, patch: Partial<WhFloor>) => void; moveFloor: (id: string, dir: 1 | -1) => void;
  copyFloor: (id: string) => void; deleteFloor: (id: string) => void;
  addRack: () => void; updateRack: (id: string, patch: Partial<WhRack>) => void; rotateRack: (id: string) => void; deleteRack: (id: string) => void;
  addZone: (kind: WhZoneKind) => void; updateZone: (id: string, patch: Partial<WhFloorZone>) => void; rotateZone: (id: string) => void; deleteZone: (id: string) => void;
  /** ทำสำเนาตัวที่เลือก (Ctrl+D) · เพิ่มเป็นแถว · จัดแนวหลายตัว · ขยับ · แก้/ลบหลายตัว */
  duplicate: () => void;
  addRow: (o: { perRow: number; rows: number; aisle: number }) => void;
  align: (mode: AlignMode) => void;
  moveBy: (dx: number, dy: number) => void;
  updateMany: (patch: Partial<WhRack>) => void;
  deleteSelected: () => void;
  /** สีของโซนสต็อก (ค่าตั้ง) · null = กลับไปสีเริ่มต้น */
  setZoneColor: (warehouseId: string, color: string | null) => void;
  restore: (t: WhTrashItem) => void;
  enterBuilding: (id: string) => void;
  // รอบ 2 — โครงอาคาร
  addPart: (kind: WhPartKind) => void;
  updatePart: (id: string, patch: Partial<WhFloorPart>, label?: string) => void;
  rotatePart: (id: string) => void;
  duplicatePart: (id: string) => void;
  deletePart: (id: string) => void;
  /** ขยับตัวที่เลือก (โครงอาคาร: ประตู/หน้าต่างเลื่อนตามผนัง) */
  moveSelectedBy: (dx: number, dy: number) => void;
  // วัตถุ (รอบ 2.5)
  addItem: (kind: WhItemKind) => void;
  updateItem: (id: string, patch: Partial<WhFloorItem>, label?: string) => void;
  rotateItem: (id: string) => void;
  duplicateItem: (id: string) => void;
  deleteItem: (id: string) => void;
  // เทมเพลตชั้นวาง
  addFromTemplate: (t: WhRackTemplate) => void;
  applyTemplate: (rackId: string, t: WhRackTemplate) => void;
  saveTemplate: (rackId: string) => void;
  renameTemplate: (t: WhRackTemplate, name: string) => void;
  deleteTemplate: (t: WhRackTemplate) => void;
  // ประวัติผังชั้น
  saveVersion: (label: string) => void;
  renameVersion: (v: WhFloorVersion, label: string) => void;
  deleteVersion: (v: WhFloorVersion) => void;
  previewVersion: (v: WhFloorVersion | null) => void;
  applyVersion: (v: WhFloorVersion) => void;
};

const card = "rounded-xl border border-slate-200 bg-white p-3";
const btn = "inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-40";
const btnDanger = "inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-white px-2.5 text-sm text-red-600 hover:bg-red-50";
const input = "h-8 w-full rounded-lg border border-slate-200 px-2 text-sm focus:border-blue-400 focus:outline-none";
const fmt = (n: number) => n.toLocaleString("th-TH", { maximumFractionDigits: 1 });

function ZoneChip({ z, zoneColors }: { z: WhStockZone | null | undefined; zoneColors: Record<string, string> }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">
      <span className="h-2.5 w-2.5 rounded-sm" style={{ background: stockZoneColor(z, zoneColors) }} />{z ? z.code.replace(/^WH-/, "") : "ยังไม่ตั้งโซน"}
    </span>
  );
}

/** แถวจุดสีให้เลือก · auto = ปุ่ม "ตามโซน" (ล้างสีเฉพาะตัว) */
function Swatches({ value, onPick, auto }: { value: string | null | undefined; onPick: (c: string | null) => void; auto?: { label: string; color: string } }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 py-1">
      {auto && (
        <button type="button" onClick={() => onPick(null)} title="ใช้สีตามโซนสต็อก"
          className={`inline-flex h-7 items-center gap-1 rounded-full border px-2 text-xs ${value === null ? "border-blue-500 bg-blue-50 text-blue-700" : "border-slate-200 text-slate-600"}`}>
          <span className="h-3 w-3 rounded-full" style={{ background: auto.color }} />{auto.label}
        </button>
      )}
      {COLOR_SWATCHES.map((c) => (
        <button key={c} type="button" onClick={() => onPick(c)} aria-label={`สี ${c}`} title={c}
          className={`h-7 w-7 rounded-full border border-black/10 ${value?.toUpperCase() === c ? "ring-2 ring-blue-500 ring-offset-2" : ""}`} style={{ background: c }} />
      ))}
    </div>
  );
}

/** สีของแต่ละโซนสต็อก (ค่าตั้ง) — ทุกชั้นวางในโซนเปลี่ยนตาม ยกเว้นตัวที่ตั้งสีเอง */
function ZoneColorsCard({ stockZones, zoneColors, api }: { stockZones: WhStockZone[]; zoneColors: Record<string, string>; api: EditApi }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className={card}>
      <div className="text-sm font-semibold text-slate-800">สีของโซนสต็อก</div>
      <p className="mb-1 text-xs text-slate-500">ชั้นวางใช้สีตามโซน · ตั้งสีเฉพาะตัวได้ในแผงแก้ชั้นวาง</p>
      {stockZones.map((z) => (
        <div key={z.id} className="border-b border-slate-100 py-1 last:border-0">
          <button type="button" onClick={() => setOpen(open === z.id ? null : z.id)} className="flex w-full items-center gap-2 py-1 text-left text-sm">
            <span className="h-4 w-4 rounded" style={{ background: stockZoneColor(z, zoneColors) }} />
            <span className="flex-1 truncate">{z.code.replace(/^WH-/, "")} · {z.name}</span>
            <span className="text-xs text-blue-700">{open === z.id ? "ปิด" : "เปลี่ยนสี"}</span>
          </button>
          {open === z.id && (
            <div className="pb-1">
              <Swatches value={zoneColors[z.id] ?? null} onPick={(c) => api.setZoneColor(z.id, c)} auto={{ label: "ค่าเริ่ม", color: stockZoneColor(z, {}) }} />
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

/** ช่องตัวเลขแก้แล้วกด Enter/คลิกออก ถึงบันทึก + ปุ่ม −/+ */
function NumField({ label, value, step = 1, min, max, onCommit, unit }: { label: string; value: number; step?: number; min: number; max: number; unit?: string; onCommit: (v: number) => void }) {
  const [txt, setTxt] = useState(String(value));
  useEffect(() => setTxt(String(value)), [value]);
  const commit = (v: number) => { const c = Math.min(max, Math.max(min, Math.round(v / step) * step)); setTxt(String(value)); if (c !== value) onCommit(c); };   // ถ้าระบบไม่รับ (เช่น ชนตึกอื่น) ช่องกลับเป็นค่าเดิม · รับแล้วค่าใหม่ตามมาเอง
  return (
    <label className="flex items-center justify-between gap-2 py-1 text-sm">
      <span className="text-slate-500">{label}</span>
      <span className="flex items-center gap-1">
        <button type="button" className={`${btn} w-8 px-0`} onClick={() => commit(value - step)} aria-label={`ลด${label}`}><Icon name="minus" /></button>
        <input className="h-8 w-16 rounded-lg border border-slate-200 px-1 text-center text-sm" inputMode="decimal" value={txt}
          onChange={(e) => setTxt(e.target.value)} onBlur={() => commit(Number(txt) || value)} onKeyDown={(e) => { if (e.key === "Enter") commit(Number(txt) || value); }} />
        <button type="button" className={`${btn} w-8 px-0`} onClick={() => commit(value + step)} aria-label={`เพิ่ม${label}`}><Icon name="plus" /></button>
        {unit && <span className="w-4 text-xs text-slate-400">{unit}</span>}
      </span>
    </label>
  );
}
function TextField({ label, value, onCommit, maxLength = 80 }: { label: string; value: string; onCommit: (v: string) => void; maxLength?: number }) {
  const [txt, setTxt] = useState(value);
  useEffect(() => setTxt(value), [value]);
  const commit = () => { const v = txt.trim(); if (!v) { setTxt(value); return; } if (v !== value) onCommit(v); };
  return (
    <label className="block py-1 text-sm">
      <span className="text-slate-500">{label}</span>
      <input className={`${input} mt-0.5`} value={txt} maxLength={maxLength} onChange={(e) => setTxt(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") commit(); }} />
    </label>
  );
}

function TrashList({ trash, onRestore }: { trash: WhTrashItem[]; onRestore: (t: WhTrashItem) => void }) {
  if (!trash.length) return null;
  const kindLabel = { site: "สาขา", building: "ตึก", floor: "ชั้น", rack: "ชั้นวาง", zone: "โซนพื้น", part: "โครงอาคาร", item: "วัตถุ" };
  return (
    <div className={card}>
      <div className="mb-1 flex items-center gap-1.5 text-sm font-medium text-slate-700"><Icon name="trash" />ถังขยะ ({trash.length})</div>
      <div className="max-h-48 overflow-y-auto">
        {trash.map((t) => (
          <div key={`${t.kind}:${t.id}`} className="flex items-center justify-between gap-2 border-b border-slate-100 py-1.5 text-sm last:border-0">
            <span className="min-w-0 truncate"><span className="text-slate-400">{kindLabel[t.kind]}</span> {t.label}{t.where && <span className="text-xs text-slate-400"> · {t.where}</span>}</span>
            <button type="button" className={btn} onClick={() => onRestore(t)}>คืน</button>
          </div>
        ))}
      </div>
    </div>
  );
}

function Legend({ zones, zoneColors }: { zones: WhStockZone[]; zoneColors: Record<string, string> }) {
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-500">
      {zones.map((z) => <span key={z.id} className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: stockZoneColor(z, zoneColors) }} />{z.code.replace(/^WH-/, "")}</span>)}
      <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: NO_ZONE_TONE[1] }} />ยังไม่ตั้งโซน</span>
    </div>
  );
}

// ── โหมดดูของ ──────────────────────────────────────────────────────────────────
export function ViewPanel({ tree, stockZones, zoneColors, level, siteId, building, floor, sel, onGoBuilding, onGoFloor, onSelectBin, onClear }: {
  tree: WhLayoutTree; stockZones: WhStockZone[]; zoneColors: Record<string, string>; level: "site" | "building" | "floor"; siteId: string;
  building: WhBuilding | null; floor: WhFloor | null; sel: Sel;
  onGoBuilding: (id: string) => void; onGoFloor: (id: string) => void; onSelectBin: (rackId: string, level: number, bin: number, kind?: "rack" | "item") => void; onClear: () => void;
}) {
  const zm = new Map(stockZones.map((z) => [z.id, z]));
  const floorsOf = (bId: string) => tree.floors.filter((f) => f.building_id === bId).sort((a, b) => a.sort - b.sort);
  const racksOf = (fId: string) => tree.racks.filter((r) => r.floor_id === fId);

  if (level === "site") {
    const blds = tree.buildings.filter((b) => b.site_id === siteId);
    return (
      <div className="space-y-3">
        <div className={card}>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg bg-slate-50 p-2"><div className="text-xs text-slate-500">ตึก</div><div className="text-lg font-semibold">{blds.length}</div></div>
            <div className="rounded-lg bg-slate-50 p-2"><div className="text-xs text-slate-500">ชั้น</div><div className="text-lg font-semibold">{blds.reduce((s, b) => s + floorsOf(b.id).length, 0)}</div></div>
            <div className="rounded-lg bg-slate-50 p-2"><div className="text-xs text-slate-500">ช่องเก็บ</div><div className="text-lg font-semibold">{fmt(blds.reduce((s, b) => s + floorsOf(b.id).reduce((t, f) => t + racksOf(f.id).reduce((u, r) => u + rackBinCount(r), 0), 0), 0))}</div></div>
          </div>
        </div>
        <div className={card}>
          <div className="mb-1 text-sm font-medium text-slate-700">ตึกทั้งหมด</div>
          {blds.length === 0 && <div className="py-2 text-sm text-slate-500">ยังไม่มีตึก — กด &quot;จัดผัง&quot; แล้วเพิ่มตึก</div>}
          {blds.map((b) => (
            <div key={b.id} className="border-b border-slate-100 py-2 last:border-0">
              <button type="button" onClick={() => onGoBuilding(b.id)} className="flex w-full items-center justify-between text-left text-sm hover:text-blue-700">
                <span className="font-medium">{b.name}</span><span className="text-xs text-slate-500">{fmt(b.width)}×{fmt(b.depth)} ม.</span>
              </button>
              <div className="mt-1 flex flex-wrap gap-1">
                {floorsOf(b.id).map((f) => (
                  <button key={f.id} type="button" onClick={() => onGoFloor(f.id)} className="rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-700 hover:bg-blue-50 hover:text-blue-700">
                    {f.name} · {racksOf(f.id).length} ชั้นวาง
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
        <p className="px-1 text-xs text-slate-500">แตะตึกในภาพเพื่อดูทุกชั้นซ้อนกัน · ลากเพื่อหมุน · 2 นิ้ว/ล้อเมาส์ เพื่อซูม</p>
      </div>
    );
  }

  if (level === "building" && building) {
    const floors = floorsOf(building.id).slice().reverse();
    return (
      <div className="space-y-3">
        <div className={card}>
          <div className="text-base font-semibold">{building.name}</div>
          <div className="text-xs text-slate-500">{floors.length} ชั้น · {fmt(building.width)}×{fmt(building.depth)} ม. · แตะชั้นเพื่อเข้าผัง</div>
          <div className="mt-2">
            {floors.map((f) => {
              const racks = racksOf(f.id);
              const zs = [...new Set(racks.map((r) => r.warehouse_id))];
              return (
                <button key={f.id} type="button" onClick={() => onGoFloor(f.id)} className="block w-full border-b border-slate-100 py-2 text-left last:border-0 hover:bg-slate-50">
                  <div className="flex items-center justify-between text-sm"><span className="font-medium">ชั้น {f.name}</span><span className="text-xs text-slate-500">{racks.length} ชั้นวาง · {fmt(racks.reduce((s, r) => s + rackBinCount(r), 0))} ช่อง</span></div>
                  <div className="mt-1 flex flex-wrap gap-1">{zs.map((z) => <ZoneChip key={z ?? "none"} z={z ? zm.get(z) : null} zoneColors={zoneColors} />)}</div>
                </button>
              );
            })}
          </div>
        </div>
        <Legend zones={stockZones} zoneColors={zoneColors} />
      </div>
    );
  }

  if (level === "floor" && floor && building) {
    const item = sel?.kind === "item" ? tree.items.find((x) => x.id === sel.id) : undefined;
    if (item) return <ItemView item={item} building={building} floor={floor} sel={sel} onSelectBin={(l, b) => onSelectBin(item.id, l, b, "item")} onClear={onClear} />;
    const rack = sel?.kind === "rack" ? tree.racks.find((r) => r.id === sel.id) : undefined;
    if (rack) {
      const z = rack.warehouse_id ? zm.get(rack.warehouse_id) : null;
      return (
        <div className="space-y-3">
          <div className={card}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2 text-base font-semibold">ชั้นวาง {rack.code} <ZoneChip z={z} zoneColors={zoneColors} /></div>
                <div className="text-xs text-slate-500">{building.code}-{floor.name} · {rack.levels} ระดับ × {rack.bins} ช่อง · {fmt(rack.width)}×{fmt(rack.depth)} ม.</div>
              </div>
              <button type="button" className={`${btn} w-8 px-0`} onClick={onClear} aria-label="ปิด"><Icon name="x" /></button>
            </div>
            <div className="mt-3 space-y-1">
              {Array.from({ length: rack.levels }, (_, i) => rack.levels - i).map((lv) => (
                <div key={lv} className="flex items-center gap-1.5">
                  <span className="w-12 shrink-0 text-[11px] text-slate-500">ระดับ {lv}</span>
                  <div className="grid flex-1 gap-1" style={{ gridTemplateColumns: `repeat(${rack.bins}, minmax(0, 1fr))` }}>
                    {Array.from({ length: rack.bins }, (_, b) => b + 1).map((bn) => {
                      const on = sel?.level === lv && sel?.bin === bn;
                      return (
                        <button key={bn} type="button" onClick={() => onSelectBin(rack.id, lv, bn)}
                          className={`h-9 rounded-md border text-[11px] ${on ? "border-blue-500 bg-blue-50 text-blue-700" : "border-slate-200 bg-white text-slate-500 hover:bg-slate-50"}`}>
                          ช่อง {bn}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
            {sel?.level && sel?.bin && (
              <div className="mt-3 rounded-lg bg-slate-50 p-2.5 text-sm">
                <div className="font-mono text-xs text-slate-600">{binCode(building, floor, rack, sel.level, sel.bin)}</div>
                <div className="mt-1 text-slate-500">ช่องนี้ยังว่าง — การใส่/หยิบสินค้าเข้าช่อง จะมาในรอบถัดไป</div>
              </div>
            )}
          </div>
        </div>
      );
    }
    const racks = racksOf(floor.id);
    const byZone = new Map<string, number>();
    for (const r of racks) byZone.set(r.warehouse_id ?? "", (byZone.get(r.warehouse_id ?? "") ?? 0) + 1);
    return (
      <div className="space-y-3">
        <div className={card}>
          <div className="text-base font-semibold">{building.name} · ชั้น {floor.name}</div>
          <div className="text-xs text-slate-500">แต่ละชั้นวางมีโซนสต็อกของตัวเอง · แตะชั้นวางเพื่อดูช่อง</div>
          <div className="mt-2 grid grid-cols-2 gap-2 text-center">
            <div className="rounded-lg bg-slate-50 p-2"><div className="text-xs text-slate-500">ชั้นวาง</div><div className="text-lg font-semibold">{racks.length}</div></div>
            <div className="rounded-lg bg-slate-50 p-2"><div className="text-xs text-slate-500">ช่องเก็บ</div><div className="text-lg font-semibold">{fmt(racks.reduce((s, r) => s + rackBinCount(r), 0))}</div></div>
          </div>
          {byZone.size > 0 && (
            <div className="mt-2 space-y-1">
              {[...byZone].map(([zid, n]) => <div key={zid} className="flex items-center justify-between text-sm"><ZoneChip z={zid ? zm.get(zid) : null} zoneColors={zoneColors} /><span className="text-slate-500">{n} ชั้นวาง</span></div>)}
            </div>
          )}
          {racks.length === 0 && <div className="mt-2 text-sm text-slate-500">ชั้นนี้ยังไม่มีชั้นวาง — กด &quot;จัดผัง&quot; แล้วเพิ่มชั้นวาง</div>}
        </div>
        <Legend zones={stockZones} zoneColors={zoneColors} />
      </div>
    );
  }
  return null;
}

// ── โหมดจัดผัง ─────────────────────────────────────────────────────────────────
/** ช่องแก้ตึก (รหัส · ชื่อ · กว้าง × ลึก) — ใช้ทั้งหน้าทุกตึก หน้าตึก และหน้าชั้น · ระบบกันย่อจนชั้นวางล้นขอบหรือทับตึกอื่น */
function BuildingFields({ b, api, sizeOnly }: { b: WhBuilding; api: EditApi; sizeOnly?: boolean }) {
  return (
    <>
      {!sizeOnly && (
        <div className="grid grid-cols-[80px_1fr] gap-2">
          <TextField label="รหัส" value={b.code} maxLength={8} onCommit={(v) => api.updateBuilding(b.id, { code: v.toUpperCase() })} />
          <TextField label="ชื่อตึก" value={b.name} onCommit={(v) => api.updateBuilding(b.id, { name: v })} />
        </div>
      )}
      <NumField label="กว้าง" unit="ม." value={b.width} step={0.5} min={LIMITS.buildingSize[0]} max={LIMITS.buildingSize[1]} onCommit={(v) => api.updateBuilding(b.id, { width: v })} />
      <NumField label="ลึก" unit="ม." value={b.depth} step={0.5} min={LIMITS.buildingSize[0]} max={LIMITS.buildingSize[1]} onCommit={(v) => api.updateBuilding(b.id, { depth: v })} />
      <p className="text-xs text-slate-500">ขนาดตึก = ขนาดพื้นของทุกชั้น · ย่อไม่ได้ถ้าชั้นวางจะล้นขอบ</p>
    </>
  );
}

export function EditPanel({ tree, stockZones, zoneColors, trash, level, site, building, floor, sel, multi, pickMany, onPickMany, snap, onSnap, minAisle, api, onClear,
  templates, versions, versionsErr, preview, onRetryVersions }: {
  tree: WhLayoutTree; stockZones: WhStockZone[]; zoneColors: Record<string, string>; trash: WhTrashItem[]; level: "site" | "building" | "floor";
  site: WhSite; building: WhBuilding | null; floor: WhFloor | null; sel: Sel;
  multi: string[]; pickMany: boolean; onPickMany: (v: boolean) => void; snap: number; onSnap: (v: number) => void; minAisle: number;
  api: EditApi; onClear: () => void;
  templates: WhRackTemplate[]; versions: WhFloorVersion[] | null; versionsErr: string | null; preview: WhFloorVersion | null; onRetryVersions: () => void;
}) {
  const head = (title: string) => (
    <div className="mb-1 flex items-center justify-between"><span className="text-sm font-semibold text-slate-800">{title}</span>
      <button type="button" className={`${btn} w-8 px-0`} onClick={onClear} aria-label="ปิด"><Icon name="x" /></button></div>
  );

  if (level === "site") {
    const b = sel?.kind === "building" ? tree.buildings.find((x) => x.id === sel.id) : undefined;
    return (
      <div className="space-y-3">
        {b ? (
          <div className={card}>
            {head(`แก้ ${b.name}`)}
            <BuildingFields b={b} api={api} />
            <p className="text-xs text-slate-500">ลากตึกในภาพเพื่อย้ายตำแหน่ง</p>
            <div className="mt-2 flex gap-2"><button type="button" className={`${btn} flex-1`} onClick={() => api.enterBuilding(b.id)}><Icon name="stack-2" />แก้ชั้นในตึก</button><button type="button" className={`${btnDanger} flex-1`} onClick={() => api.deleteBuilding(b.id)}><Icon name="trash" />ลบตึก</button></div>
          </div>
        ) : (
          <div className={card}>
            <div className="text-sm font-semibold text-slate-800">จัดผังทุกตึก</div>
            <p className="mb-2 text-xs text-slate-500">ลากตึกในภาพเพื่อย้าย · แตะตึกเพื่อแก้ชื่อ/ขนาด หรือเข้าไปแก้ชั้น</p>
            <button type="button" className={`${btn} w-full`} onClick={api.addBuilding}><Icon name="plus" />เพิ่มตึก</button>
          </div>
        )}
        <div className={card}>
          <div className="text-sm font-semibold text-slate-800">สาขา</div>
          <TextField label="ชื่อสาขา" value={site.name} onCommit={(v) => api.updateSite({ name: v })} />
          <NumField label="พื้นที่กว้าง" unit="ม." value={site.grid_w} step={1} min={LIMITS.siteSize[0]} max={LIMITS.siteSize[1]} onCommit={(v) => api.updateSite({ grid_w: v })} />
          <NumField label="พื้นที่ลึก" unit="ม." value={site.grid_d} step={1} min={LIMITS.siteSize[0]} max={LIMITS.siteSize[1]} onCommit={(v) => api.updateSite({ grid_d: v })} />
          <div className="mt-2 flex gap-2">
            <button type="button" className={`${btn} flex-1`} onClick={api.addSite}><Icon name="plus" />เพิ่มสาขา</button>
            <button type="button" className={`${btnDanger} flex-1`} onClick={api.deleteSite}><Icon name="trash" />ลบสาขานี้</button>
          </div>
        </div>
        <TrashList trash={trash} onRestore={api.restore} />
      </div>
    );
  }

  if (level === "building" && building) {
    const floors = tree.floors.filter((f) => f.building_id === building.id).sort((a, b) => a.sort - b.sort);
    return (
      <div className="space-y-3">
        <div className={card}>
          <div className="text-sm font-semibold text-slate-800">ตึก {building.name}</div>
          <BuildingFields b={building} api={api} />
        </div>
        <div className={card}>
          <div className="text-sm font-semibold text-slate-800">ชั้นของ {building.name}</div>
          <p className="mb-2 text-xs text-slate-500">แก้ชื่อ · เลื่อนลำดับ · คัดลอกผัง (ได้ชั้นวางเหมือนกันทุกตัว) · ลบชั้น</p>
          {floors.slice().reverse().map((f, i) => (
            <div key={f.id} className="flex items-center gap-1 border-b border-slate-100 py-1.5 last:border-0">
              <div className="w-20"><TextField label="" value={f.name} maxLength={12} onCommit={(v) => api.updateFloor(f.id, { name: v })} /></div>
              <span className="flex-1 truncate text-xs text-slate-500">{tree.racks.filter((r) => r.floor_id === f.id).length} ชั้นวาง</span>
              <button type="button" className={`${btn} w-8 px-0`} disabled={i === 0} onClick={() => api.moveFloor(f.id, 1)} title="ขึ้น" aria-label="เลื่อนขึ้น"><Icon name="chevron-up" /></button>
              <button type="button" className={`${btn} w-8 px-0`} disabled={i === floors.length - 1} onClick={() => api.moveFloor(f.id, -1)} title="ลง" aria-label="เลื่อนลง"><Icon name="chevron-down" /></button>
              <button type="button" className={`${btn} w-8 px-0`} onClick={() => api.copyFloor(f.id)} title="คัดลอกผังเป็นชั้นใหม่" aria-label="คัดลอกผัง"><Icon name="copy" /></button>
              <button type="button" className={`${btn} w-8 px-0 text-red-600`} onClick={() => api.deleteFloor(f.id)} title="ลบชั้น" aria-label="ลบชั้น"><Icon name="trash" /></button>
            </div>
          ))}
          <button type="button" className={`${btn} mt-2 w-full`} onClick={() => api.addFloor(building.id)}><Icon name="plus" />เพิ่มชั้นว่าง</button>
        </div>
        <TrashList trash={trash} onRestore={api.restore} />
      </div>
    );
  }

  if (level === "floor" && floor && building && preview) {
    return <VersionPreviewCard tree={tree} floor={floor} v={preview} api={api} />;
  }

  if (level === "floor" && floor && building) {
    const rack = sel?.kind === "rack" ? tree.racks.find((r) => r.id === sel.id) : undefined;
    const zone = sel?.kind === "zone" ? tree.zones.find((z) => z.id === sel.id) : undefined;
    const part = sel?.kind === "part" ? tree.parts.find((x) => x.id === sel.id) : undefined;
    if (part) return <div className="space-y-3"><PartCard part={part} api={api} head={head} snap={snap} /><TrashList trash={trash} onRestore={api.restore} /></div>;
    const item = sel?.kind === "item" ? tree.items.find((x) => x.id === sel.id) : undefined;
    if (item) return <div className="space-y-3"><ItemCard item={item} api={api} head={head} snap={snap} /><TrashList trash={trash} onRestore={api.restore} /></div>;
    const zm = new Map(stockZones.map((z) => [z.id, z]));
    const floorRacks = tree.racks.filter((r) => r.floor_id === floor.id);
    const warns = aisleWarnings(floorRacks, minAisle);
    const codeOf = (id: string) => floorRacks.find((r) => r.id === id)?.code ?? "?";
    const manyRacks = multi.filter((id) => floorRacks.some((r) => r.id === id));
    return (
      <div className="space-y-3">
        {multi.length > 1 && (
          <div className={card}>
            {head(`เลือกไว้ ${multi.length} ชิ้น`)}
            <p className="text-xs text-slate-500">ลากตัวใดตัวหนึ่งในภาพ = ย้ายทั้งกลุ่ม · ลูกศรบนแป้นพิมพ์ขยับได้</p>
            <div className="mt-2 text-xs font-medium text-slate-600">จัดแนว</div>
            <div className="mt-1 grid grid-cols-4 gap-1">
              {([["left", "ชิดซ้าย"], ["centerX", "กลาง ↔"], ["right", "ชิดขวา"], ["spreadX", "เว้นเท่า ↔"], ["back", "ชิดหลัง"], ["centerY", "กลาง ↕"], ["front", "ชิดหน้า"], ["spreadY", "เว้นเท่า ↕"]] as [AlignMode, string][]).map(([m, l]) => (
                <button key={m} type="button" className={`${btn} px-1 text-xs`} onClick={() => api.align(m)}>{l}</button>
              ))}
            </div>
            {manyRacks.length > 0 && (
              <>
                <label className="mt-2 block text-sm">
                  <span className="text-slate-500">โซนสต็อก ({manyRacks.length} ชั้นวาง)</span>
                  <select className={`${input} mt-0.5`} value="" onChange={(e) => { if (e.target.value) api.updateMany({ warehouse_id: e.target.value === "-" ? null : e.target.value }); }}>
                    <option value="">— เลือกเพื่อเปลี่ยนทั้งหมด —</option>
                    <option value="-">ยังไม่ตั้งโซน</option>
                    {stockZones.map((z) => <option key={z.id} value={z.id}>{z.code.replace(/^WH-/, "")} · {z.name}</option>)}
                  </select>
                </label>
                <div className="mt-1 text-sm text-slate-500">สีชั้นวาง</div>
                <Swatches value={undefined} onPick={(c) => api.updateMany({ color: c })} auto={{ label: "ตามโซน", color: NO_ZONE_TONE[1] }} />
              </>
            )}
            <div className="mt-2 flex gap-2">
              <button type="button" className={`${btn} flex-1`} onClick={api.duplicate}><Icon name="copy" />ทำสำเนา</button>
              <button type="button" className={`${btnDanger} flex-1`} onClick={api.deleteSelected}><Icon name="trash" />ลบทั้งหมด</button>
            </div>
          </div>
        )}
        {rack && (
          <RackCard rack={rack} stockZones={stockZones} zoneColors={zoneColors} zone={rack.warehouse_id ? zm.get(rack.warehouse_id) : null} api={api} head={head} />
        )}
        {(rack || (!zone && multi.length < 2)) && <TemplatesCard templates={templates} api={api} rack={rack ?? null} />}
        {!rack && !zone && multi.length < 2 && <LibraryCard api={api} count={tree.items.filter((x) => x.floor_id === floor.id).length} />}
        {!rack && !zone && multi.length < 2 && <StructureCard api={api} count={tree.parts.filter((x) => x.floor_id === floor.id).length} />}
        {zone && (
          <div className={card}>
            {head(`แก้โซนพื้น`)}
            <TextField label="ชื่อ" value={zone.label} maxLength={40} onCommit={(v) => api.updateZone(zone.id, { label: v })} />
            <label className="block py-1 text-sm">
              <span className="text-slate-500">ประเภท</span>
              <select className={`${input} mt-0.5`} value={zone.kind} onChange={(e) => api.updateZone(zone.id, { kind: e.target.value as WhZoneKind })}>
                {ZONE_KINDS.map((k) => <option key={k} value={k}>{ZONE_KIND_LABEL[k]}</option>)}
              </select>
            </label>
            {ZONE_STYLES[zone.kind] && (
              <label className="block py-1 text-sm">
                <span className="text-slate-500">{zone.kind === "lift" ? "แบบ" : "ทิศทางเดิน (ตามแนวยาว)"}</span>
                <select className={`${input} mt-0.5`} value={zone.style ?? ZONE_STYLES[zone.kind]![0].v} onChange={(e) => api.updateZone(zone.id, { style: e.target.value })}>
                  {ZONE_STYLES[zone.kind]!.map((o) => <option key={o.v} value={o.v}>{o.label}</option>)}
                </select>
              </label>
            )}
            <NumField label="กว้าง" unit="ม." value={zone.width} step={snap} min={LIMITS.zoneSize[0]} max={LIMITS.zoneSize[1]} onCommit={(v) => api.updateZone(zone.id, { width: v })} />
            <NumField label="ลึก" unit="ม." value={zone.depth} step={snap} min={LIMITS.zoneSize[0]} max={LIMITS.zoneSize[1]} onCommit={(v) => api.updateZone(zone.id, { depth: v })} />
            <p className="text-xs text-slate-500">ลากสี่เหลี่ยมที่ขอบในภาพเพื่อยืด/หด · วงกลมเพื่อหมุน</p>
            <div className="mt-2 grid grid-cols-3 gap-2">
              <button type="button" className={btn} onClick={() => api.rotateZone(zone.id)} title="หมุน 90° (R)"><Icon name="refresh" />หมุน</button>
              <button type="button" className={btn} onClick={api.duplicate} title="ทำสำเนา (Ctrl+D)"><Icon name="copy" />สำเนา</button>
              <button type="button" className={btnDanger} onClick={() => api.deleteZone(zone.id)} title="ลบ (Delete)"><Icon name="trash" />ลบ</button>
            </div>
          </div>
        )}
        {!rack && !zone && multi.length < 2 && (
          <div className={card}>
            <div className="text-sm font-semibold text-slate-800">จัดผังชั้น {floor.name}</div>
            <p className="mb-2 text-xs text-slate-500">ลากชั้นวาง/โซนพื้นในภาพเพื่อย้าย · แตะเพื่อแก้ · Shift+คลิก เลือกหลายตัว</p>
            <button type="button" className={`${btn} w-full`} onClick={api.addRack}><Icon name="plus" />เพิ่มชั้นวาง</button>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {(["lift", "door", "pack", "aisle"] as WhZoneKind[]).map((k) => (
                <button key={k} type="button" className={btn} onClick={() => api.addZone(k)}><Icon name="plus" />{ZONE_KIND_LABEL[k]}</button>
              ))}
            </div>
          </div>
        )}
        {!zone && multi.length < 2 && <RowCard api={api} fromRack={rack?.code ?? null} />}
        {!rack && !zone && multi.length < 2 && warns.length > 0 && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3">
            <div className="flex items-center gap-1.5 text-sm font-semibold text-red-700"><Icon name="alert-triangle" />ทางเดินแคบ {warns.length} จุด</div>
            <p className="text-xs text-red-700/80">แคบกว่า {minAisle} ม. — รถเข็น/คนยกของเดินผ่านลำบาก (ขึ้นแถบแดงในภาพ)</p>
            <div className="mt-1 space-y-0.5 text-sm text-red-800">
              {warns.slice(0, 8).map((w) => <div key={`${w.a}:${w.b}`}>{codeOf(w.a)} ↔ {codeOf(w.b)} · เหลือ {w.gap} ม.</div>)}
            </div>
          </div>
        )}
        {!rack && !zone && multi.length < 2 && (
          <div className={card}>
            <div className="text-sm font-semibold text-slate-800">ตัวช่วยจัดผัง</div>
            <label className="flex items-center justify-between gap-2 py-1 text-sm">
              <span className="text-slate-500">ระยะปัดตอนลาก/ยืด</span>
              <select className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-sm" value={snap} onChange={(e) => onSnap(Number(e.target.value))}>
                {SNAP_STEPS.map((s) => <option key={s} value={s}>{s} ม.</option>)}
              </select>
            </label>
            <button type="button" onClick={() => onPickMany(!pickMany)}
              className={`mt-1 inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border text-sm ${pickMany ? "border-blue-500 bg-blue-50 text-blue-700" : "border-slate-200 bg-white text-slate-700"}`}>
              <Icon name="list-check" />{pickMany ? "กำลังเลือกหลายตัว — แตะอีกครั้งเพื่อปิด" : "เลือกหลายตัว (สำหรับมือถือ)"}
            </button>
            <p className="mt-2 text-xs leading-relaxed text-slate-500">คีย์ลัด: V เลือก/ย้าย · H มือ (หรือกด Space ค้าง) · O หมุนมุมมอง · S ปรับขนาด · M วัดระยะ · W วาดผนัง · R หมุน · ลูกศรขยับ (Shift = 1 ม.) · Ctrl+D ทำสำเนา · Delete ลบ · Esc ยกเลิกเลือก · Ctrl+Z ย้อน · Ctrl+Y ทำซ้ำ · F เต็มจอ</p>
          </div>
        )}
        {!rack && !zone && multi.length < 2 && <VersionsCard versions={versions} err={versionsErr} api={api} onRetry={onRetryVersions} />}
        {!rack && !zone && multi.length < 2 && <ZoneColorsCard stockZones={stockZones} zoneColors={zoneColors} api={api} />}
        {!rack && !zone && multi.length < 2 && (
          <div className={card}>
            <div className="text-sm font-semibold text-slate-800">ขนาดพื้น (= ขนาดตึก {building.name})</div>
            <BuildingFields b={building} api={api} sizeOnly />
          </div>
        )}
        <TrashList trash={trash} onRestore={api.restore} />
      </div>
    );
  }
  return null;
}

/** แผงแก้ชั้นวาง 1 ตัว: รหัส · โซน · สี · ระดับ/ช่อง · ความสูงแต่ละระดับ · ขนาด · หมุน/สำเนา/ลบ */
function RackCard({ rack, stockZones, zoneColors, zone, api, head }: {
  rack: WhRack; stockZones: WhStockZone[]; zoneColors: Record<string, string>; zone: WhStockZone | null | undefined; api: EditApi; head: (t: string) => React.ReactNode;
}) {
  const [showHeights, setShowHeights] = useState(!!rack.level_heights);
  const heights = rackLevelHeights(rack);
  const setHeight = (i: number, v: number) => {
    const next = heights.map((h, j) => (j === i ? v : h));
    api.updateRack(rack.id, { level_heights: next.every((h) => Math.abs(h - DEFAULT_LEVEL_H) < 1e-6) ? null : next });
  };
  return (
    <div className={card}>
      {head(`แก้ชั้นวาง ${rack.code}`)}
      <TextField label="รหัสชั้นวาง" value={rack.code} maxLength={16} onCommit={(v) => api.updateRack(rack.id, { code: v })} />
      <label className="block py-1 text-sm">
        <span className="text-slate-500">โซนสต็อก</span>
        <select className={`${input} mt-0.5`} value={rack.warehouse_id ?? ""} onChange={(e) => api.updateRack(rack.id, { warehouse_id: e.target.value || null })}>
          <option value="">— ยังไม่ตั้งโซน —</option>
          {stockZones.map((z) => <option key={z.id} value={z.id}>{z.code.replace(/^WH-/, "")} · {z.name}</option>)}
        </select>
      </label>
      <div className="pt-1 text-sm text-slate-500">สีชั้นวาง</div>
      <Swatches value={rack.color ?? null} onPick={(c) => api.updateRack(rack.id, { color: c })} auto={{ label: "ตามโซน", color: stockZoneColor(zone, zoneColors) }} />
      <NumField label="ระดับ (ชั้นของชั้นวาง)" value={rack.levels} min={LIMITS.levels[0]} max={LIMITS.levels[1]} onCommit={(v) => api.updateRack(rack.id, { levels: v, level_heights: resizeLevelHeights(rack, v) })} />
      <NumField label="ช่องต่อระดับ" value={rack.bins} min={LIMITS.bins[0]} max={LIMITS.bins[1]} onCommit={(v) => api.updateRack(rack.id, { bins: v })} />
      <button type="button" className="flex w-full items-center justify-between py-1 text-left text-sm text-slate-500" onClick={() => setShowHeights(!showHeights)}>
        <span>ความสูงแต่ละระดับ {rack.level_heights ? "(ตั้งเอง)" : `(เท่ากัน ${DEFAULT_LEVEL_H} ม.)`}</span>
        <Icon name={showHeights ? "chevron-up" : "chevron-down"} />
      </button>
      {showHeights && (
        <div className="mb-1 rounded-lg bg-slate-50 px-2 py-1">
          {heights.map((h, i) => heights.length - 1 - i).map((i) => (
            <NumField key={i} label={`ระดับ ${i + 1}${i === 0 ? " (ล่าง)" : ""}`} unit="ม." value={heights[i]} step={0.05} min={LEVEL_H_LIMIT[0]} max={LEVEL_H_LIMIT[1]} onCommit={(v) => setHeight(i, v)} />
          ))}
          {rack.level_heights && <button type="button" className="py-1 text-xs text-blue-700 underline" onClick={() => api.updateRack(rack.id, { level_heights: null })}>ให้ทุกระดับสูงเท่ากัน</button>}
        </div>
      )}
      <NumField label="ยาว" unit="ม." value={rack.width} step={0.5} min={LIMITS.rackSize[0]} max={LIMITS.rackSize[1]} onCommit={(v) => api.updateRack(rack.id, { width: v })} />
      <NumField label="ลึก" unit="ม." value={rack.depth} step={0.5} min={LIMITS.rackSize[0]} max={LIMITS.rackSize[1]} onCommit={(v) => api.updateRack(rack.id, { depth: v })} />
      <p className="text-xs text-slate-500">ลากสี่เหลี่ยมที่ขอบในภาพเพื่อยืด/หด · วงกลมเพื่อหมุน</p>
      <div className="mt-2 grid grid-cols-3 gap-2">
        <button type="button" className={btn} onClick={() => api.rotateRack(rack.id)} title="หมุน 90° (R)"><Icon name="refresh" />หมุน</button>
        <button type="button" className={btn} onClick={api.duplicate} title="ทำสำเนา (Ctrl+D)"><Icon name="copy" />สำเนา</button>
        <button type="button" className={btnDanger} onClick={() => api.deleteRack(rack.id)} title="ลบ (Delete)"><Icon name="trash" />ลบ</button>
      </div>
      <button type="button" className={`${btn} mt-2 w-full`} onClick={() => api.saveTemplate(rack.id)}><Icon name="layout-cards" />บันทึกชั้นวางนี้เป็นเทมเพลต</button>
    </div>
  );
}

/** เพิ่มชั้นวางเป็นแถว: N ตัวต่อแถว × จำนวนแถว เว้นทางเดิน (แบบเดียวกับชั้นวางที่เลือก ถ้ามี) */
function RowCard({ api, fromRack }: { api: EditApi; fromRack: string | null }) {
  const [perRow, setPerRow] = useState(4);
  const [rows, setRows] = useState(2);
  const [aisle, setAisle] = useState(1.2);
  return (
    <div className={card}>
      <div className="text-sm font-semibold text-slate-800">เพิ่มเป็นแถว</div>
      <p className="text-xs text-slate-500">{fromRack ? `แบบเดียวกับ ${fromRack} · วางใกล้ตัวนี้` : "ชั้นวาง 3×1 ม. 4 ระดับ · วางที่ว่างแรก"}</p>
      <NumField label="ตัวต่อแถว" value={perRow} min={1} max={20} onCommit={setPerRow} />
      <NumField label="จำนวนแถว" value={rows} min={1} max={10} onCommit={setRows} />
      <NumField label="ทางเดินระหว่างแถว" unit="ม." value={aisle} step={0.1} min={0} max={6} onCommit={(v) => setAisle(Math.round(v * 10) / 10)} />
      <button type="button" className={`${btn} mt-1 w-full`} onClick={() => api.addRow({ perRow, rows, aisle })}><Icon name="layout-list" />เพิ่ม {perRow * rows} ตัว</button>
    </div>
  );
}

// ══ รอบ 2 ══════════════════════════════════════════════════════════════════════

/** เทมเพลตชั้นวาง: ชุดสำเร็จจากระบบ + ของเรา (แก้ชื่อ/ลบได้) · แตะ = เพิ่มชั้นวางแบบนั้น · มีชั้นวางที่เลือก = "ใช้กับตัวนี้" ได้ */
function TemplatesCard({ templates, api, rack }: { templates: WhRackTemplate[]; api: EditApi; rack: WhRack | null }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [open, setOpen] = useState(!rack);
  return (
    <div className={card}>
      <button type="button" className="flex w-full items-center justify-between text-left" onClick={() => setOpen(!open)}>
        <span className="flex items-center gap-1.5 text-sm font-semibold text-slate-800"><Icon name="layout-cards" />เทมเพลตชั้นวาง</span>
        <Icon name={open ? "chevron-up" : "chevron-down"} />
      </button>
      {open && (
        <>
          <p className="mb-1 text-xs text-slate-500">{rack ? `กด "ใช้" = เปลี่ยน ${rack.code} เป็นแบบนั้น (ที่เดิม)` : "แตะเพื่อเพิ่มชั้นวางแบบนั้นในที่ว่าง"}</p>
          {templates.map((t) => (
            <div key={t.id} className="flex items-center gap-2 border-b border-slate-100 py-1.5 last:border-0">
              <div className="min-w-0 flex-1">
                {editing === t.id && !t.system ? (
                  <TextField label="" value={t.name} maxLength={60} onCommit={(v) => { api.renameTemplate(t, v); setEditing(null); }} />
                ) : (
                  <button type="button" className="block w-full text-left" onClick={() => (rack ? api.applyTemplate(rack.id, t) : api.addFromTemplate(t))}>
                    <span className="block truncate text-sm text-slate-800">{t.name}</span>
                    <span className="block text-[11px] text-slate-500">{templateSummary(t)} · {t.system ? "ระบบ" : "ของเรา"}</span>
                  </button>
                )}
              </div>
              {rack
                ? <button type="button" className={`${btn} px-2 text-xs`} onClick={() => api.applyTemplate(rack.id, t)}>ใช้</button>
                : <button type="button" className={`${btn} w-8 px-0`} onClick={() => api.addFromTemplate(t)} title="เพิ่มชั้นวางแบบนี้" aria-label="เพิ่มชั้นวางแบบนี้"><Icon name="plus" /></button>}
              {!t.system && (
                <>
                  <button type="button" className={`${btn} w-8 px-0`} onClick={() => setEditing(editing === t.id ? null : t.id)} title="แก้ชื่อ" aria-label="แก้ชื่อเทมเพลต"><Icon name="pencil" /></button>
                  <button type="button" className={`${btn} w-8 px-0 text-red-600`} onClick={() => api.deleteTemplate(t)} title="ลบเทมเพลต" aria-label="ลบเทมเพลต"><Icon name="trash" /></button>
                </>
              )}
            </div>
          ))}
          {!templates.some((t) => !t.system) && <p className="pt-1 text-xs text-slate-500">ยังไม่มีเทมเพลตของเรา — แตะชั้นวางแล้วกด &quot;บันทึกชั้นวางนี้เป็นเทมเพลต&quot;</p>}
        </>
      )}
    </div>
  );
}

const PART_ICON: Record<WhPartKind, string> = { wall: "wall", column: "square", door: "door", window: "columns", stairs: "stack-3" };

/** โครงอาคาร: เพิ่มผนังภายใน/เสา/ประตู/หน้าต่าง/บันได (ผนังรอบตึกขึ้นให้เอง) */
function StructureCard({ api, count }: { api: EditApi; count: number }) {
  return (
    <div className={card}>
      <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-800"><Icon name="wall" />โครงอาคาร</div>
      <p className="mb-2 text-xs text-slate-500">ผนังรอบตึกขึ้นให้เอง · ประตู/หน้าต่างลากเลื่อนไปตามผนัง · ชั้นวางวางทับผนัง/เสา/บันได/ที่เปิดประตูไม่ได้{count ? ` · มีแล้ว ${count} ชิ้น` : ""}</p>
      <div className="grid grid-cols-3 gap-2">
        {(["wall", "column", "door", "window", "stairs"] as WhPartKind[]).map((k) => (
          <button key={k} type="button" className={`${btn} px-1`} onClick={() => api.addPart(k)}><Icon name={PART_ICON[k]} />{PART_KIND_LABEL[k]}</button>
        ))}
      </div>
      <p className="mt-2 text-xs text-slate-500">วาดผนังเอง: เลือกเครื่องมือ &quot;วาดผนัง&quot; (W) ในกล่องเครื่องมือ แล้วลากบนพื้น</p>
    </div>
  );
}

/** แก้โครงอาคารชิ้นที่เลือก: ชื่อ · ขนาด · หมุน/สำเนา/ลบ */
function PartCard({ part, api, head, snap }: { part: WhFloorPart; api: EditApi; head: (t: string) => React.ReactNode; snap: number }) {
  const opening = isOpening(part.kind);
  const horiz = part.width >= part.depth;
  const canRotate = part.kind === "wall" || part.kind === "stairs";
  return (
    <div className={card}>
      {head(`แก้${PART_KIND_LABEL[part.kind]}`)}
      <TextField label="ชื่อ/ป้าย (ไม่ใส่ก็ได้)" value={part.label || ""} maxLength={40} onCommit={(v) => api.updatePart(part.id, { label: v })} />
      {opening || part.kind === "wall" ? (
        <NumField label={opening ? "กว้างช่อง" : "ยาว"} unit="ม." value={opening ? openingLen(part) : horiz ? part.width : part.depth} step={Math.min(snap, 0.1)} min={0.5} max={60}
          onCommit={(v) => api.updatePart(part.id, horiz ? { width: v } : { depth: v })} />
      ) : (
        <>
          <NumField label="กว้าง" unit="ม." value={part.width} step={0.1} min={0.2} max={60} onCommit={(v) => api.updatePart(part.id, { width: v })} />
          <NumField label="ลึก" unit="ม." value={part.depth} step={0.1} min={0.2} max={60} onCommit={(v) => api.updatePart(part.id, { depth: v })} />
        </>
      )}
      <p className="text-xs text-slate-500">{opening ? "ลากในภาพเพื่อเลื่อนไปตามผนัง (ไปผนังด้านอื่นก็ได้) · ลูกศรเลื่อนทีละนิด" : "ลากในภาพเพื่อย้าย · เครื่องมือ \"ปรับขนาด\" (S) เพื่อยืด/หด"}{part.kind === "wall" ? " · ย้าย/ลบผนัง = ประตู/หน้าต่างบนผนังไปด้วย" : ""}</p>
      <div className={`mt-2 grid gap-2 ${canRotate ? "grid-cols-3" : "grid-cols-2"}`}>
        {canRotate && <button type="button" className={btn} onClick={() => api.rotatePart(part.id)} title="หมุน 90° (R)"><Icon name="refresh" />หมุน</button>}
        <button type="button" className={btn} onClick={() => api.duplicatePart(part.id)} title="ทำสำเนา (Ctrl+D)"><Icon name="copy" />สำเนา</button>
        <button type="button" className={btnDanger} onClick={() => api.deletePart(part.id)} title="ลบ (Delete)"><Icon name="trash" />ลบ</button>
      </div>
    </div>
  );
}

const vTime = (iso: string) => new Date(iso).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" });

/** ประวัติผังชั้น: จดเอง (ตั้งชื่อ) · รายการเวอร์ชัน (อัตโนมัติก่อน/หลังแก้ + ที่จดเอง) · ดู/ย้อน · แก้ชื่อ · ลบ */
function VersionsCard({ versions, err, api, onRetry }: { versions: WhFloorVersion[] | null; err: string | null; api: EditApi; onRetry: () => void }) {
  const [name, setName] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const list = versions ?? [];
  const shown = all ? list : list.slice(0, 6);
  return (
    <div className={card}>
      <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-800"><Icon name="history" />ประวัติผังชั้นนี้</div>
      <p className="mb-2 text-xs text-slate-500">ระบบจดให้เองก่อนเริ่มแก้และหลังออกจากโหมดจัดผัง · ย้อนแล้วย้อนกลับได้อีก</p>
      <div className="flex gap-2">
        <input className={input} placeholder="ตั้งชื่อ เช่น ก่อนย้ายโซนผ้า" value={name} maxLength={80} onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { api.saveVersion(name.trim()); setName(""); } }} />
        <button type="button" className={`${btn} shrink-0`} onClick={() => { api.saveVersion(name.trim()); setName(""); }}><Icon name="bookmark" />จดไว้</button>
      </div>
      <div className="mt-2">
        {versions === null && !err && <div className="py-2 text-xs text-slate-500">กำลังโหลดประวัติ…</div>}
        {err && <div className="py-2 text-xs text-red-600">{err} <button type="button" className="underline" onClick={onRetry}>ลองใหม่</button></div>}
        {versions && !list.length && <div className="py-2 text-xs text-slate-500">ยังไม่มีเวอร์ชัน — แก้ผังแล้วระบบจะจดให้เอง หรือกด &quot;จดไว้&quot;</div>}
        {shown.map((v) => (
          <div key={v.id} className="flex items-center gap-1.5 border-b border-slate-100 py-1.5 last:border-0">
            <div className="min-w-0 flex-1">
              {editing === v.id ? (
                <TextField label="" value={v.label} maxLength={80} onCommit={(t) => { api.renameVersion(v, t); setEditing(null); }} />
              ) : (
                <>
                  <span className="block truncate text-sm text-slate-800">{v.label || (v.auto ? "อัตโนมัติ" : "ไม่มีชื่อ")}</span>
                  <span className="block text-[11px] text-slate-500">{vTime(v.created_at)} · {v.rack_count} ชั้นวาง{v.created_by_name ? ` · ${v.created_by_name.split("@")[0]}` : ""}</span>
                </>
              )}
            </div>
            <button type="button" className={`${btn} px-2 text-xs`} onClick={() => api.previewVersion(v)}>ดู / ย้อน</button>
            <button type="button" className={`${btn} w-8 px-0`} onClick={() => setEditing(editing === v.id ? null : v.id)} title="แก้ชื่อ" aria-label="แก้ชื่อเวอร์ชัน"><Icon name="pencil" /></button>
            <button type="button" className={`${btn} w-8 px-0 text-red-600`} onClick={() => api.deleteVersion(v)} title="ลบเวอร์ชัน" aria-label="ลบเวอร์ชัน"><Icon name="trash" /></button>
          </div>
        ))}
        {list.length > 6 && <button type="button" className="pt-1 text-xs text-blue-700 underline" onClick={() => setAll(!all)}>{all ? "ย่อ" : `ดูทั้งหมด ${list.length} เวอร์ชัน`}</button>}
      </div>
    </div>
  );
}

/** ดูเวอร์ชันก่อนย้อน (ข้อเสนอ 2): ภาพผังในเวอร์ชันนั้น + สรุปว่าอะไรจะได้คืน/หายไป/ย้าย */
function VersionPreviewCard({ tree, floor, v, api }: { tree: WhLayoutTree; floor: WhFloor; v: WhFloorVersion; api: EditApi }) {
  const diff = diffSnapshot(floorSnapshot(tree, floor.id), v.snapshot);
  const none = !diff.back.length && !diff.gone.length && !diff.changed.length;
  const names = (l: { label: string }[]) => l.slice(0, 12).map((x) => x.label).join(", ") + (l.length > 12 ? ` และอีก ${l.length - 12}` : "");
  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-amber-300 bg-amber-50 p-3">
        <div className="flex items-center gap-1.5 text-sm font-semibold text-amber-900"><Icon name="history" />ดูเวอร์ชัน: {v.label || (v.auto ? "อัตโนมัติ" : "ไม่มีชื่อ")}</div>
        <div className="text-xs text-amber-800">{vTime(v.created_at)} · {v.rack_count} ชั้นวาง</div>
        <p className="mt-1 text-xs text-amber-800">ภาพตอนนี้คือผังในเวอร์ชันนั้น · กรอบส้ม = จะเปลี่ยน/ได้คืน · แผ่นแดง = จะหายไป</p>
        <div className="mt-2 space-y-1 text-sm">
          {none && <div className="text-slate-700">ผังเหมือนตอนนี้ทุกอย่าง — ไม่ต้องย้อน</div>}
          {diff.back.length > 0 && <div><span className="font-medium text-emerald-700">ได้คืน {diff.back.length}:</span> <span className="text-slate-700">{names(diff.back)}</span></div>}
          {diff.changed.length > 0 && <div><span className="font-medium text-amber-700">ย้าย/เปลี่ยน {diff.changed.length}:</span> <span className="text-slate-700">{names(diff.changed)}</span></div>}
          {diff.gone.length > 0 && <div><span className="font-medium text-red-700">จะหายไป {diff.gone.length}:</span> <span className="text-slate-700">{names(diff.gone)}</span> <span className="text-xs text-slate-500">(ไปอยู่ถังขยะ คืนได้)</span></div>}
        </div>
        <div className="mt-3 flex gap-2">
          <button type="button" className={`${btn} flex-1`} onClick={() => api.previewVersion(null)}><Icon name="x" />ยกเลิก</button>
          <button type="button" disabled={none} onClick={() => api.applyVersion(v)}
            className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg bg-amber-600 px-2.5 text-sm font-medium text-white hover:bg-amber-700 disabled:opacity-40"><Icon name="arrow-back-up" />ย้อนเป็นแบบนี้</button>
        </div>
        <p className="mt-2 text-[11px] text-amber-800">ก่อนย้อน ระบบจดผังตอนนี้ไว้ให้ก่อน · ย้อนแล้วกด Ctrl+Z ได้</p>
      </div>
    </div>
  );
}

// ══ รอบ 2.5 ═════════════════════════════════════════════════════════════════════

/** คลังวัตถุ: แตะชิ้น = วางในที่ว่างใกล้ ๆ (ของชิ้นเล็กวางบนโต๊ะให้ก่อน) แล้วลากไปที่ต้องการ (เจ้าของเลือกแบบ A) */
function LibraryCard({ api, count }: { api: EditApi; count: number }) {
  const [open, setOpen] = useState(true);
  return (
    <div className={card}>
      <button type="button" className="flex w-full items-center justify-between text-left" onClick={() => setOpen(!open)}>
        <span className="flex items-center gap-1.5 text-sm font-semibold text-slate-800"><Icon name="box" />คลังวัตถุ{count ? <span className="text-xs font-normal text-slate-500"> · ในชั้นนี้ {count} ชิ้น</span> : null}</span>
        <Icon name={open ? "chevron-up" : "chevron-down"} />
      </button>
      {open && (
        <>
          <p className="mb-2 text-xs text-slate-500">แตะเพื่อวางในที่ว่าง แล้วลากไปที่ต้องการ · ย้าย/ปรับขนาด/หมุน/เปลี่ยนสี/ลบ ได้เหมือนชั้นวาง · เครื่องชั่ง/เครื่องพิมพ์ฉลาก วางบนโต๊ะได้</p>
          <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4 lg:grid-cols-3">
            {ITEM_KINDS.map((k) => (
              <button key={k} type="button" onClick={() => api.addItem(k)} title={`เพิ่ม${ITEM_DEF[k].label}`}
                className="flex flex-col items-center gap-1 rounded-lg border border-slate-200 bg-white px-1 py-2 text-[11px] leading-tight text-slate-700 hover:border-blue-300 hover:bg-blue-50">
                <span className="flex h-7 w-7 items-center justify-center rounded-md" style={{ background: ITEM_DEF[k].color + "33", color: ITEM_DEF[k].color === "#2C2C2A" ? "#2C2C2A" : undefined }}><Icon name={ITEM_DEF[k].icon} size={17} /></span>
                <span className="text-center">{ITEM_DEF[k].label}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/** แก้วัตถุที่เลือก: ป้าย/รหัส · สี · ขนาด/สูง · ระดับ×ช่อง (ตู้/ล็อกเกอร์/pegboard/ชั้นเลื่อน) · หมุน/สำเนา/ลบ */
function ItemCard({ item, api, head, snap }: { item: WhFloorItem; api: EditApi; head: (t: string) => React.ReactNode; snap: number }) {
  const def = ITEM_DEF[item.kind];
  const storage = isStorageItem(item);
  const st = Math.min(snap, 0.1);
  return (
    <div className={card}>
      {head(`แก้${def.label}`)}
      <TextField label={storage ? "รหัส (ใช้ในรหัสช่อง)" : "ชื่อ/ป้าย (ไม่ใส่ก็ได้)"} value={item.label || ""} maxLength={storage ? 16 : 40} onCommit={(v) => api.updateItem(item.id, { label: v })} />
      <div className="pt-1 text-sm text-slate-500">สี</div>
      <Swatches value={item.color ?? null} onPick={(c) => api.updateItem(item.id, { color: c })} auto={{ label: "สีเริ่ม", color: def.color }} />
      <NumField label="กว้าง" unit="ม." value={item.width} step={st} min={0.1} max={30} onCommit={(v) => api.updateItem(item.id, { width: v })} />
      <NumField label="ลึก" unit="ม." value={item.depth} step={st} min={0.1} max={30} onCommit={(v) => api.updateItem(item.id, { depth: v })} />
      <NumField label="สูง" unit="ม." value={item.height} step={0.05} min={0.05} max={6} onCommit={(v) => api.updateItem(item.id, { height: v })} />
      {storage && (
        <>
          <NumField label="ระดับ" value={item.levels} min={LIMITS.levels[0]} max={LIMITS.levels[1]} onCommit={(v) => api.updateItem(item.id, { levels: v })} />
          <NumField label={item.kind === "mobile_shelf" ? "ช่องต่อระดับ (ต่อตู้)" : "ช่องต่อระดับ"} value={item.bins} min={LIMITS.bins[0]} max={LIMITS.bins[1]} onCommit={(v) => api.updateItem(item.id, { bins: v })} />
        </>
      )}
      {item.kind === "mobile_shelf" && <p className="text-xs text-slate-500">ตู้บนราง {mobileUnits(item)} ตัว (ตามความลึก) · โหมดดูของ: แตะตู้เพื่อเลื่อนเปิดช่อง</p>}
      {item.elev > 0 && <p className="text-xs text-slate-500">วางอยู่บนโต๊ะ (สูงจากพื้น {fmt(item.elev)} ม.)</p>}
      <p className="text-xs text-slate-500">ลากในภาพเพื่อย้าย · เครื่องมือ &quot;ปรับขนาด&quot; (S) เพื่อยืด/หด · หมุน = หันหน้าทีละ 90°</p>
      <div className="mt-2 grid grid-cols-3 gap-2">
        <button type="button" className={btn} onClick={() => api.rotateItem(item.id)} title="หมุน 90° (R)"><Icon name="refresh" />หมุน</button>
        <button type="button" className={btn} onClick={() => api.duplicateItem(item.id)} title="ทำสำเนา (Ctrl+D)"><Icon name="copy" />สำเนา</button>
        <button type="button" className={btnDanger} onClick={() => api.deleteItem(item.id)} title="ลบ (Delete)"><Icon name="trash" />ลบ</button>
      </div>
    </div>
  );
}

/** โหมดดูของ: วัตถุที่แตะ — ตู้/ล็อกเกอร์/pegboard/ชั้นเลื่อน โชว์ช่องให้แตะดูรหัสช่อง */
function ItemView({ item, building, floor, sel, onSelectBin, onClear }: {
  item: WhFloorItem; building: WhBuilding; floor: WhFloor; sel: Sel; onSelectBin: (level: number, bin: number) => void; onClear: () => void;
}) {
  const def = ITEM_DEF[item.kind];
  const storage = isStorageItem(item);
  const units = item.kind === "mobile_shelf" ? Array.from({ length: mobileUnits(item) }, (_, i) => mobileUnitCode(item.label || "M", i)) : [item.label || def.storage?.prefix || "?"];
  // ช่องของชั้นเลื่อน: ช่องที่ (ตู้ × ช่องต่อระดับ) → แยกเป็นตู้ + ช่อง
  const pickBin = sel?.bin && sel.level ? { unit: Math.floor((sel.bin - 1) / item.bins), bin: ((sel.bin - 1) % item.bins) + 1, level: sel.level } : null;
  return (
    <div className="space-y-3">
      <div className={card}>
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2 text-base font-semibold"><span className="h-3 w-3 rounded-sm" style={{ background: itemColor(item) }} />{def.label}{item.label ? ` ${item.label}` : ""}</div>
            <div className="text-xs text-slate-500">{fmt(item.width)}×{fmt(item.depth)} ม. · สูง {fmt(item.height)} ม.{storage ? ` · ${item.levels} ระดับ × ${item.bins} ช่อง${item.kind === "mobile_shelf" ? ` × ${units.length} ตู้` : ""}` : ""}</div>
          </div>
          <button type="button" className={`${btn} w-8 px-0`} onClick={onClear} aria-label="ปิด"><Icon name="x" /></button>
        </div>
        {item.kind === "mobile_shelf" && <p className="mt-1 text-xs text-slate-500">แตะตู้ในภาพเพื่อเลื่อนเปิดช่องตรงนั้น</p>}
        {storage && units.map((code, ui) => (
          <div key={code} className="mt-3">
            {units.length > 1 && <div className="mb-1 text-xs font-medium text-slate-600">ตู้ {code}</div>}
            <div className="space-y-1">
              {Array.from({ length: item.levels }, (_, i) => item.levels - i).map((lv) => (
                <div key={lv} className="flex items-center gap-1.5">
                  <span className="w-12 shrink-0 text-[11px] text-slate-500">ระดับ {lv}</span>
                  <div className="grid flex-1 gap-1" style={{ gridTemplateColumns: `repeat(${item.bins}, minmax(0, 1fr))` }}>
                    {Array.from({ length: item.bins }, (_, b) => b + 1).map((bn) => {
                      const on = pickBin?.unit === ui && pickBin.level === lv && pickBin.bin === bn;
                      return (
                        <button key={bn} type="button" onClick={() => onSelectBin(lv, ui * item.bins + bn)}
                          className={`h-8 rounded-md border text-[11px] ${on ? "border-blue-500 bg-blue-50 text-blue-700" : "border-slate-200 bg-white text-slate-500 hover:bg-slate-50"}`}>ช่อง {bn}</button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
        {storage && pickBin && (
          <div className="mt-3 rounded-lg bg-slate-50 p-2.5 text-sm">
            <div className="font-mono text-xs text-slate-600">{binCode(building, floor, { code: units[pickBin.unit] ?? units[0] }, pickBin.level, pickBin.bin)}</div>
            <div className="mt-1 text-slate-500">ช่องนี้ยังว่าง — การใส่/หยิบสินค้าเข้าช่อง จะมาในรอบถัดไป</div>
          </div>
        )}
      </div>
    </div>
  );
}
