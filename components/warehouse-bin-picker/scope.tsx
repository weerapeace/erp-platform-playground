"use client";

/**
 * 🗺️ WarehouseScopePickerModal — โหมด "เลือกขอบเขต" ของตัวเลือกช่องจากผังคลัง 3D (ของกลางเดียวกับ WarehouseBinPickerModal)
 *   เจ้าของเลือก 2026-12-09 แบบ A + ข้อเสนอ 1-3 (เปิดรอบนับจากผังคลัง แทนการเลือกคลังจากรายการ)
 *
 *   <WarehouseScopePickerModal open onClose={…} busy={busyHolders(sessions)} roundOfZone={(wh) => "SC-2026-0005"}
 *     me={{ email, name }} onConfirm={async ({ holders, by, by_name }) => …} />
 *
 * - ชิปลัด (ข้อ 1): ทั้งตึก / ทั้งชั้น / ทั้งโซนสต็อก · แตะชั้นวาง/ตู้ในภาพ = เลือก/เอาออกทีละตัว
 * - คนนับต่อส่วน (ข้อ 2): ค่าเริ่ม = ตัวเอง · เลือกคนอื่นได้ (UserPicker กลาง)
 * - กันซ้อน (ข้อ 3): ที่เก็บที่อยู่ในส่วนนับอื่นที่ยังเปิด = กรอบส้มในภาพ + เตือนชื่อคนนับ
 * - บอกล่วงหน้าว่าแต่ละโซนจะ "เข้ารอบที่กำลังนับ" หรือ "เปิดรอบใหม่" · ที่เก็บที่ยังไม่ตั้งโซน = เตือน + ลิงก์ไปตั้ง
 * ภาพ 3D = components/warehouse-3d ตัวเดิม · กติกา pure = lib/stock-count-parts.ts
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { UserPicker, type UserPickerValue } from "@/components/pickers";
import { Warehouse3D, floorModel, parsePick, COUNT_TINT } from "@/components/warehouse-3d";
import type { WhLayoutResponse } from "@/lib/warehouse-layout";
import { allHolders, codeRange, scopeLabel, scopePreset, splitByZone, type CountPart, type ScopePreset } from "@/lib/stock-count-parts";
import { layoutTreeOf, loadWarehouseLayout } from "./shared";
import { useWh3dView, Wh3dViewBar } from "@/components/warehouse-3d/view-bar";
import { Wh3dBasicToolbox } from "@/components/warehouse-3d/tools";
import type { StageTool } from "@/components/warehouse-3d";

export type ScopeBusy = Map<string, { count_id: string; count_no: string | null; part: CountPart }>;

export function WarehouseScopePickerModal({ open, onClose, onConfirm, busy, roundOfZone, me, saving = false, title = "เปิดรอบนับ — เลือกขอบเขตจากคลัง 3D" }: {
  open: boolean;
  onClose: () => void;
  /** กดเปิดรอบ → ส่งที่เก็บที่เลือก + คนนับ (หน้าที่ใช้เป็นคนเรียก API) */
  onConfirm: (v: { holders: string[]; by: string | null; by_name: string | null; label: string }) => void | Promise<void>;
  /** ที่เก็บ → ส่วนนับที่เปิดอยู่ (busyHolders จาก lib/stock-count-parts) */
  busy?: ScopeBusy;
  /** โซนสต็อกนี้มีรอบกำลังนับอยู่ไหม (คืนเลขรอบ) · null = จะเปิดรอบใหม่ */
  roundOfZone?: (warehouseId: string) => string | null;
  me?: { email: string; name: string } | null;
  saving?: boolean;
  title?: string;
}) {
  const [data, setData] = useState<WhLayoutResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [floorId, setFloorId] = useState<string | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [preset, setPreset] = useState<string | null>(null);
  const [who, setWho] = useState<UserPickerValue | null>(null);

  const load = useCallback((force = false) => {
    setError(null);
    loadWarehouseLayout(force).then(setData).catch((e) => setError(e instanceof Error ? e.message : "โหลดผังคลังไม่ได้"));
  }, []);
  useEffect(() => { if (open) { load(); setPicked(new Set()); setPreset(null); setWho(null); } }, [open, load]);

  const tree = useMemo(() => (data ? layoutTreeOf(data) : null), [data]);
  const holders = useMemo(() => (tree ? allHolders(tree) : []), [tree]);
  const floors = useMemo(() => {
    if (!tree) return [];
    const ids = new Set(holders.map((h) => h.floor_id));
    return tree.floors.filter((f) => ids.has(f.id)).map((f) => ({ floor: f, building: tree.buildings.find((b) => b.id === f.building_id)! })).filter((x) => x.building);
  }, [tree, holders]);
  useEffect(() => { if (floors.length && !floors.some((f) => f.floor.id === floorId)) setFloorId(floors[0].floor.id); }, [floors, floorId]);
  const fl = floors.find((f) => f.floor.id === floorId) ?? null;

  const zones = useMemo(() => {
    const used = new Set(holders.map((h) => h.warehouse_id).filter(Boolean) as string[]);
    return (data?.stockZones ?? []).filter((z) => used.has(z.id));
  }, [data, holders]);
  const buildings = useMemo(() => (tree ? tree.buildings.filter((b) => holders.some((h) => h.buildingId === b.id)) : []), [tree, holders]);
  const unzoned = holders.filter((h) => !h.warehouse_id);
  const zoneCode = (id: string) => data?.stockZones.find((z) => z.id === id)?.code ?? "?";

  const applyPreset = (key: string, p: ScopePreset) => { if (!tree) return; setPicked(new Set(scopePreset(tree, p).filter((id) => holders.find((h) => h.id === id)?.warehouse_id))); setPreset(key); };
  const toggle = (id: string) => { setPreset(null); setPicked((cur) => { const n = new Set(cur); if (n.has(id)) n.delete(id); else n.add(id); return n; }); };

  const ids = [...picked];
  const split = useMemo(() => (tree ? splitByZone(tree, ids) : { zones: new Map<string, string[]>(), noZone: [] as string[] }), [tree, ids.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
  const label = tree && ids.length ? scopeLabel(tree, ids) : "";
  const codeOf = (id: string) => holders.find((h) => h.id === id)?.code ?? "?";
  const overlaps = ids.filter((id) => busy?.has(id));

  const [tool, setTool] = useState<StageTool>("select");
  const view = useWh3dView();   // แถบมุมมอง 3D ของกลาง (ผนัง · ซ่อนชื่อ) จำต่อคน
  const model = useMemo(() => {
    if (!tree || !data || !fl) return null;
    const onFloor = (id: string) => holders.some((h) => h.id === id && h.floor_id === fl.floor.id);
    // ระบายทั้งชั้นวางด้วยสีชุดเดียวกับรอบนับ: ฟ้า = เลือกแล้ว · ส้ม = มีคนนับอยู่ (ยังไม่เลือก) · เทา = ไม่ได้เลือก
    const bins: Record<string, "busy" | "diff"> = {};
    for (const h of holders) {
      if (h.floor_id !== fl.floor.id) continue;
      const st = picked.has(h.id) ? "busy" : busy?.has(h.id) ? "diff" : null;
      if (st) for (let l = 1; l <= h.levels; l++) for (let b = 1; b <= (h.perLevel ? h.perLevel[l - 1] ?? 0 : h.bins * h.units.length); b++) bins[`${h.id}:${l}:${b}`] = st;
    }
    return floorModel(tree, fl.floor.id, {
      ...view.modelFlags, editable: false, stockZones: data.stockZones, zoneColors: data.zoneColors ?? {}, zoneFilter: null,
      multi: ids.filter(onFloor), hits: [...(busy?.keys() ?? [])].filter(onFloor), boxes: data.boxes ?? [], binItems: data.binItems ?? [],
      countTint: { bins },
    });
  }, [tree, data, fl, holders, ids.join(","), busy, view.modelFlags.fullWalls, view.modelFlags.solidWalls, view.modelFlags.tinyWalls, view.modelFlags.hideLabels]); // eslint-disable-line react-hooks/exhaustive-deps

  const onStagePick = (p: string | null) => {
    const pk = parsePick(p);
    if (!pk || (pk.kind !== "rack" && pk.kind !== "item")) return;
    if (holders.some((h) => h.id === pk.id)) toggle(pk.id);
  };

  const by = who ? { by: who.email ?? null, by_name: who.name } : me ? { by: me.email, by_name: me.name } : { by: null, by_name: null };
  const ready = split.zones.size > 0 && !saving;
  const confirm = () => { if (!ready) return; void onConfirm({ holders: [...split.zones.values()].flat(), ...by, label }); };
  const chip = (key: string, text: string, p: ScopePreset) => (
    <button key={key} type="button" onClick={() => applyPreset(key, p)} aria-pressed={preset === key}
      className={`h-8 rounded-full border px-3 text-xs ${preset === key ? "border-blue-300 bg-blue-50 text-blue-800" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>{text}</button>
  );

  return (
    <ERPModal open={open} onClose={onClose} title={title} size="xl" storageKey="warehouse-scope-picker"
      footer={<>
        <button type="button" onClick={onClose} className="h-9 rounded-lg border border-slate-200 px-4 text-sm text-slate-700 hover:bg-slate-50">ยกเลิก</button>
        <button type="button" onClick={confirm} disabled={!ready}
          className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700 disabled:bg-slate-300">
          <Icon name="check" />{saving ? "กำลังเปิด…" : split.zones.size ? `เปิดรอบนับ (${[...split.zones.values()].flat().length} ที่เก็บ)` : "เลือกชั้นวางก่อน"}
        </button>
      </>}>
      {error ? (
        <div className="flex flex-col items-center gap-3 py-16 text-sm text-slate-600">
          <Icon name="alert-triangle" className="text-2xl text-amber-500" />{error}
          <button type="button" onClick={() => load(true)} className="h-9 rounded-lg border border-slate-200 px-4 hover:bg-slate-50">ลองใหม่</button>
        </div>
      ) : !data ? (
        <div className="py-16 text-center text-sm text-slate-500">กำลังโหลดผังคลัง…</div>
      ) : !holders.length ? (
        <div className="py-16 text-center text-sm text-slate-600">ยังไม่มีชั้นวางบนผังคลัง — วาดผังได้ที่หน้า <a href="/inventory/layout" className="text-blue-700 underline">ผังคลัง 3D</a> · ระหว่างนี้ใช้ "นับทั้งคลังจากรายการ" ได้</div>
      ) : (
        <div className="grid gap-3 lg:grid-cols-[minmax(0,1.6fr)_minmax(300px,1fr)]">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {buildings.map((b) => chip(`b:${b.id}`, `ทั้ง${b.name?.trim() || `ตึก ${b.code}`}`, { kind: "building", id: b.id }))}
              {floors.length > 1 && floors.map((f) => chip(`f:${f.floor.id}`, `ทั้งชั้น ${f.floor.name}`, { kind: "floor", id: f.floor.id }))}
              {floors.length === 1 && chip(`f:${floors[0].floor.id}`, `ทั้งชั้น ${floors[0].floor.name}`, { kind: "floor", id: floors[0].floor.id })}
              {zones.map((z) => chip(`z:${z.id}`, `ทั้งโซน ${z.code}`, { kind: "zone", id: z.id }))}
              {ids.length > 0 && <button type="button" onClick={() => { setPicked(new Set()); setPreset(null); }} className="h-8 px-2 text-xs text-slate-500 underline">ล้าง</button>}
            </div>
            {floors.length > 1 && (
              <select value={floorId ?? ""} onChange={(e) => setFloorId(e.target.value)} aria-label="ชั้น" className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-sm">
                {floors.map((f) => <option key={f.floor.id} value={f.floor.id}>{f.building.name || `ตึก ${f.building.code}`} · ชั้น {f.floor.name}</option>)}
              </select>
            )}
            {model && <Warehouse3D model={model} onPick={onStagePick} tool={tool} toolbox={<Wh3dBasicToolbox prefKey="wh3d_basic_toolbox" tool={tool} setTool={setTool} />} corner={<Wh3dViewBar view={view} />} className="h-[40vh] min-h-[260px] lg:h-[calc(94vh-280px)] lg:min-h-[360px]" />}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
              {([["busy", "เลือกแล้ว"], ["diff", "มีคนนับอยู่"], ["no", "ไม่ได้เลือก"]] as const).map(([k, t]) => (
                <span key={k} className="inline-flex items-center gap-1.5"><span className="inline-block h-3 w-3 rounded-sm border border-black/10" style={{ background: COUNT_TINT[k] }} />{t}</span>
              ))}
              <span className="text-[11px] text-slate-500">แตะชั้นวางหรือตู้ในภาพ = เลือก/เอาออก</span>
            </div>
          </div>

          <div className="min-w-0 space-y-3 lg:border-l lg:border-slate-100 lg:pl-3">
            <div className="rounded-xl border border-slate-200 p-2.5">
              <div className="text-xs text-slate-500">ขอบเขตที่เลือก</div>
              <div className="text-sm font-medium leading-snug text-slate-900">{label || "ยังไม่ได้เลือก — กดชิปด้านบน หรือแตะชั้นวางในภาพ"}</div>
              {split.zones.size > 0 && (
                <ul className="mt-2 space-y-1 border-t border-slate-100 pt-2 text-xs text-slate-600">
                  {[...split.zones].map(([wh, hs]) => {
                    const round = roundOfZone?.(wh);
                    return (
                      <li key={wh} className="flex flex-wrap items-baseline gap-x-1.5">
                        <b className="font-medium text-slate-800">โซน {zoneCode(wh)}</b><span>{codeRange(hs.map(codeOf))}</span>
                        <span className="text-slate-500">→ {round ? `เพิ่มเป็นส่วนนับในรอบ ${round}` : "เปิดรอบใหม่"}</span>
                      </li>
                    );
                  })}
                </ul>
              )}
              {split.zones.size > 1 && <p className="mt-1.5 text-[11px] text-slate-500">เลือกคละโซน — ระบบแยกเข้ารอบของแต่ละโซนให้ (ยอดแต่ละโซนปรับแยกกัน)</p>}
            </div>

            {overlaps.length > 0 && (
              <div className="flex items-start gap-1.5 rounded-lg bg-amber-50 px-2.5 py-2 text-xs text-amber-800">
                <Icon name="alert-triangle" className="mt-0.5 shrink-0" />
                <span>{overlaps.map((id) => { const b = busy!.get(id)!; return `${codeOf(id)} (${b.count_no ?? "รอบอื่น"} · ${b.part.by_name || b.part.by || "ไม่ระบุคน"})`; }).join(", ")} มีคนนับอยู่แล้ว — แตะในภาพเพื่อเอาออก หรือเปิดต่อเพื่อนับร่วม</span>
              </div>
            )}
            {unzoned.length > 0 && (
              <div className="flex items-start gap-1.5 rounded-lg bg-amber-50 px-2.5 py-2 text-xs text-amber-800">
                <Icon name="map-pin" className="mt-0.5 shrink-0" />
                <span>{codeRange(unzoned.map((h) => h.code))} ยังไม่ตั้งโซนสต็อก จึงยังเข้ารอบนับไม่ได้ · <a href="/inventory/layout" className="underline">ไปตั้งในผังคลัง 3D</a></span>
              </div>
            )}

            <div className="rounded-xl border border-slate-200 p-2.5">
              <div className="mb-1 text-xs text-slate-500">คนนับส่วนนี้</div>
              <UserPicker value={who} onChange={(v) => setWho(v)} placeholder={me ? `ฉันเอง (${me.name})` : "ใครก็ได้"} />
              <p className="mt-1 text-[11px] text-slate-400">คนนับจะเห็นปุ่ม "ส่วนของฉัน" ในหน้านับ — ช่องถัดไปพาเดินเฉพาะช่องในส่วนนี้</p>
            </div>

            {ids.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {ids.map((id) => (
                  <button key={id} type="button" onClick={() => toggle(id)} title="เอาออก"
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-0.5 text-xs text-slate-700 hover:bg-slate-50">
                    {codeOf(id)}<Icon name="x" className="text-slate-400" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </ERPModal>
  );
}
