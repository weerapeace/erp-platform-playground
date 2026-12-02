"use client";

/**
 * แผงข้างของหน้าผังคลัง 3D (/inventory/layout) — โหมด "ดูของ" กับ "จัดผัง" ตามระดับที่ดูอยู่ (สาขา / ตึก / ชั้น)
 * ทุกการแก้เรียกฟังก์ชันจาก page.tsx (ซึ่งบันทึกอัตโนมัติ + ย้อนกลับได้) — แผงนี้ไม่ยิง API เอง
 */
import { useEffect, useState } from "react";
import { Icon } from "@/components/icon";
import {
  binCode, LIMITS, STOCK_KIND_COLOR, ZONE_KIND_LABEL, ZONE_KINDS, rackBinCount, stockZoneTone,
  type WhBuilding, type WhFloor, type WhFloorZone, type WhLayoutTree, type WhRack, type WhSite, type WhStockZone, type WhTrashItem, type WhZoneKind,
} from "@/lib/warehouse-layout";

export type Sel = { kind: "building" | "rack" | "zone"; id: string; level?: number; bin?: number } | null;

export type EditApi = {
  addSite: () => void; updateSite: (patch: Partial<WhSite>) => void; deleteSite: () => void;
  addBuilding: () => void; updateBuilding: (id: string, patch: Partial<WhBuilding>) => void; deleteBuilding: (id: string) => void;
  addFloor: (buildingId: string) => void; updateFloor: (id: string, patch: Partial<WhFloor>) => void; moveFloor: (id: string, dir: 1 | -1) => void;
  copyFloor: (id: string) => void; deleteFloor: (id: string) => void;
  addRack: () => void; updateRack: (id: string, patch: Partial<WhRack>) => void; rotateRack: (id: string) => void; deleteRack: (id: string) => void;
  addZone: (kind: WhZoneKind) => void; updateZone: (id: string, patch: Partial<WhFloorZone>) => void; deleteZone: (id: string) => void;
  restore: (t: WhTrashItem) => void;
  enterBuilding: (id: string) => void;
};

const card = "rounded-xl border border-slate-200 bg-white p-3";
const btn = "inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-40";
const btnDanger = "inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-white px-2.5 text-sm text-red-600 hover:bg-red-50";
const input = "h-8 w-full rounded-lg border border-slate-200 px-2 text-sm focus:border-blue-400 focus:outline-none";
const fmt = (n: number) => n.toLocaleString("th-TH", { maximumFractionDigits: 1 });

function ZoneChip({ z }: { z: WhStockZone | null | undefined }) {
  const tone = stockZoneTone(z);
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">
      <span className="h-2.5 w-2.5 rounded-sm" style={{ background: tone[1] }} />{z ? z.code.replace(/^WH-/, "") : "ยังไม่ตั้งโซน"}
    </span>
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
  const kindLabel = { site: "สาขา", building: "ตึก", floor: "ชั้น", rack: "ชั้นวาง", zone: "โซนพื้น" };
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

function Legend({ zones }: { zones: WhStockZone[] }) {
  const kinds = [...new Set(zones.map((z) => z.kind))];
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-500">
      {kinds.map((k) => <span key={k} className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: (STOCK_KIND_COLOR[k] ?? STOCK_KIND_COLOR.general).tone[1] }} />{(STOCK_KIND_COLOR[k] ?? STOCK_KIND_COLOR.general).label}</span>)}
      <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-[#C9C7BE]" />ยังไม่ตั้งโซน</span>
    </div>
  );
}

// ── โหมดดูของ ──────────────────────────────────────────────────────────────────
export function ViewPanel({ tree, stockZones, level, siteId, building, floor, sel, onGoBuilding, onGoFloor, onSelectBin, onClear }: {
  tree: WhLayoutTree; stockZones: WhStockZone[]; level: "site" | "building" | "floor"; siteId: string;
  building: WhBuilding | null; floor: WhFloor | null; sel: Sel;
  onGoBuilding: (id: string) => void; onGoFloor: (id: string) => void; onSelectBin: (rackId: string, level: number, bin: number) => void; onClear: () => void;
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
                  <div className="mt-1 flex flex-wrap gap-1">{zs.map((z) => <ZoneChip key={z ?? "none"} z={z ? zm.get(z) : null} />)}</div>
                </button>
              );
            })}
          </div>
        </div>
        <Legend zones={stockZones} />
      </div>
    );
  }

  if (level === "floor" && floor && building) {
    const rack = sel?.kind === "rack" ? tree.racks.find((r) => r.id === sel.id) : undefined;
    if (rack) {
      const z = rack.warehouse_id ? zm.get(rack.warehouse_id) : null;
      return (
        <div className="space-y-3">
          <div className={card}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2 text-base font-semibold">ชั้นวาง {rack.code} <ZoneChip z={z} /></div>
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
              {[...byZone].map(([zid, n]) => <div key={zid} className="flex items-center justify-between text-sm"><ZoneChip z={zid ? zm.get(zid) : null} /><span className="text-slate-500">{n} ชั้นวาง</span></div>)}
            </div>
          )}
          {racks.length === 0 && <div className="mt-2 text-sm text-slate-500">ชั้นนี้ยังไม่มีชั้นวาง — กด &quot;จัดผัง&quot; แล้วเพิ่มชั้นวาง</div>}
        </div>
        <Legend zones={stockZones} />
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

export function EditPanel({ tree, stockZones, trash, level, site, building, floor, sel, api, onClear }: {
  tree: WhLayoutTree; stockZones: WhStockZone[]; trash: WhTrashItem[]; level: "site" | "building" | "floor";
  site: WhSite; building: WhBuilding | null; floor: WhFloor | null; sel: Sel; api: EditApi; onClear: () => void;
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

  if (level === "floor" && floor && building) {
    const rack = sel?.kind === "rack" ? tree.racks.find((r) => r.id === sel.id) : undefined;
    const zone = sel?.kind === "zone" ? tree.zones.find((z) => z.id === sel.id) : undefined;
    return (
      <div className="space-y-3">
        {rack && (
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
            <NumField label="ระดับ (ชั้นของชั้นวาง)" value={rack.levels} min={LIMITS.levels[0]} max={LIMITS.levels[1]} onCommit={(v) => api.updateRack(rack.id, { levels: v })} />
            <NumField label="ช่องต่อระดับ" value={rack.bins} min={LIMITS.bins[0]} max={LIMITS.bins[1]} onCommit={(v) => api.updateRack(rack.id, { bins: v })} />
            <NumField label="ยาว" unit="ม." value={rack.width} step={0.5} min={LIMITS.rackSize[0]} max={LIMITS.rackSize[1]} onCommit={(v) => api.updateRack(rack.id, { width: v })} />
            <NumField label="ลึก" unit="ม." value={rack.depth} step={0.5} min={LIMITS.rackSize[0]} max={LIMITS.rackSize[1]} onCommit={(v) => api.updateRack(rack.id, { depth: v })} />
            <div className="mt-2 flex gap-2">
              <button type="button" className={`${btn} flex-1`} onClick={() => api.rotateRack(rack.id)}><Icon name="refresh" />หมุน 90°</button>
              <button type="button" className={`${btnDanger} flex-1`} onClick={() => api.deleteRack(rack.id)}><Icon name="trash" />ลบ</button>
            </div>
          </div>
        )}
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
            <NumField label="กว้าง" unit="ม." value={zone.width} step={0.5} min={LIMITS.zoneSize[0]} max={LIMITS.zoneSize[1]} onCommit={(v) => api.updateZone(zone.id, { width: v })} />
            <NumField label="ลึก" unit="ม." value={zone.depth} step={0.5} min={LIMITS.zoneSize[0]} max={LIMITS.zoneSize[1]} onCommit={(v) => api.updateZone(zone.id, { depth: v })} />
            <button type="button" className={`${btnDanger} mt-2 w-full`} onClick={() => api.deleteZone(zone.id)}><Icon name="trash" />ลบโซนพื้น</button>
          </div>
        )}
        {!rack && !zone && (
          <div className={card}>
            <div className="text-sm font-semibold text-slate-800">จัดผังชั้น {floor.name}</div>
            <p className="mb-2 text-xs text-slate-500">ลากชั้นวาง/โซนพื้นในภาพเพื่อย้าย (วางทับกันไม่ได้) · แตะเพื่อแก้ · Ctrl+Z ย้อนกลับ</p>
            <button type="button" className={`${btn} w-full`} onClick={api.addRack}><Icon name="plus" />เพิ่มชั้นวาง</button>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {(["lift", "door", "pack", "aisle"] as WhZoneKind[]).map((k) => (
                <button key={k} type="button" className={btn} onClick={() => api.addZone(k)}><Icon name="plus" />{ZONE_KIND_LABEL[k]}</button>
              ))}
            </div>
          </div>
        )}
        {!rack && !zone && (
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
