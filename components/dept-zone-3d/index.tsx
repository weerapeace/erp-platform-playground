"use client";

/**
 * DeptZone3D — การ์ดผัง 3D "เฉพาะโซนของแผนก" (ของกลางทุกแผนก · เจ้าของเลือก 2026-12-19 หน้าโกดัง QC)
 *
 * ใช้ทำอะไร: หน้าแผนก (โกดัง QC · แพ็ค · โต๊ะช่าง …) โชว์คลัง 3D ตัวกลาง แต่ตัดภาพเหลือแค่กรอบโซนของแผนกนั้น
 * โซนแผนกตั้งที่ไหน: คลัง 3D (/inventory/layout) → จัดผัง → ถังสีปูพื้น ลากกรอบ → แผงโซนสี "เป็นโซนของแผนก"
 *   (ใช้ระบบโซนสีเดิม ไม่มีระบบโซนที่ 2 · ช่อง department_id ใน erp_wh_floor_zones)
 * ทำอะไรได้: ดูอย่างเดียว (หมุน/ซูม/2D) · หลายชั้น = ชิปสลับชั้น · ปุ่ม "คลังเต็ม" ไปผังทั้งตึก · ย่อ/กางจำต่อคน
 *   holders = ชั้นวาง/ตู้ที่หน้าแผนกผูกไว้ → แผ่นสีความแน่นใต้ชั้นวาง + ป้ายจำนวน · แตะชั้นวาง = onPickHolder(id)
 *   กล่อง (2026-12-20 โหมดจัดการสถานะ QC): boxColors = ทาสีกล่องตาม id (เช่น สีสถานะ) · activeBox = กรอบเน้น · แตะกล่อง = onPickBox(id)
 *   reloadKey เปลี่ยน = โหลดผังใหม่ (หน้าแผนกเพิ่ง loadWarehouseLayout(true) หลังเพิ่ม/ลบกล่อง)
 * ห้ามใช้เมื่อ: ต้องการจัดผัง/แก้ของในช่อง — ใช้หน้า /inventory/layout (WarehouseView) แทน
 * ข้อมูล: loadWarehouseLayout (GET /api/inventory/layout · สิทธิ์ stock.view · จำไว้ 1 นาทีร่วมกับป๊อปเลือกช่อง) · ไม่บันทึกอะไรเอง
 */
import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { LoadingState, ErrorState, EmptyState } from "@/components/state-views";
import { loadWarehouseLayout } from "@/components/warehouse-bin-picker/shared";
import { useWh3dView, Wh3dViewBar } from "@/components/warehouse-3d/view-bar";
import { Wh3dBasicToolbox } from "@/components/warehouse-3d/tools";
import type { StageTool } from "@/components/warehouse-3d";
import { FullscreenStage, useFullscreenStage } from "@/components/fullscreen-stage";
import { useUserPref } from "@/lib/use-user-pref";
import type { WhLayoutResponse } from "@/lib/warehouse-layout";
import { floorModel, parsePick, type StagePlate } from "@/components/warehouse-3d";
import { findDepartment, deptZonePieces, deptFloors, zoneBounds, cropModel, fillTone } from "./crop";

// เครื่องวาด 3D โหลดตอนกางการ์ดเท่านั้น (มือถือเปิดมาย่อไว้ = ไม่โหลด three.js)
const Warehouse3D = dynamic(() => import("@/components/warehouse-3d").then((m) => m.Warehouse3D), { ssr: false });

export type DeptZoneHolder = {
  /** id ชั้นวาง (erp_wh_racks) หรือตู้ (erp_wh_floor_items) */
  id: string;
  /** ชื่อที่หน้าแผนกเรียก (เช่น "งานรอตรวจ") */
  label: string;
  /** จำนวนรายการที่อยู่ตอนนี้ */
  count: number;
  /** ความจุ · ไม่ใส่ = ไม่ระบายสีความแน่น */
  capacity?: number | null;
};

export function DeptZone3D({ dept, title, holders = [], activeHolder = null, onPickHolder, boxColors, activeBox = null, onPickBox, reloadKey, prefKey, className = "" }: {
  /** รหัสแผนก (departments.code เช่น "QC") หรือ id */
  dept: string;
  title?: string;
  holders?: DeptZoneHolder[];
  /** ชั้นวางที่กำลังกรองอยู่ (กรอบเน้น) */
  activeHolder?: string | null;
  onPickHolder?: (id: string | null) => void;
  /** ทาสีกล่องตาม id (ทับสีตามสินค้า) · ไม่ใส่ = สีเดิม */
  boxColors?: Record<string, string>;
  /** กล่องที่เลือกอยู่ (กรอบเน้น) */
  activeBox?: string | null;
  /** แตะกล่องในภาพ */
  onPickBox?: (id: string) => void;
  /** เปลี่ยนค่า = โหลดผังใหม่ */
  reloadKey?: number;
  /** คีย์จำย่อ/กางต่อคน (ค่าเริ่ม dept_zone3d_open:<dept>) */
  prefKey?: string;
  className?: string;
}) {
  const t = useT();
  const router = useRouter();
  const [data, setData] = useState<WhLayoutResponse | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [floorId, setFloorId] = useState<string | null>(null);
  // ย่อ/กาง จำต่อคน · ยังไม่เคยตั้ง = จอเล็กย่อไว้ (ประหยัดเน็ต/แบต) จอใหญ่กางไว้
  const [openPref, setOpenPref] = useUserPref<boolean | null>(prefKey ?? `dept_zone3d_open:${dept}`, null, (v) => (typeof v === "boolean" ? v : null));
  const [wide, setWide] = useState(true);
  useEffect(() => { setWide(window.matchMedia("(min-width: 768px)").matches); }, []);
  const open = openPref ?? wide;
  // แถบมุมมอง 3D ของกลาง (ผนัง 4 ระดับ · ซ่อนชื่อ · เต็มจอ) — จำต่อคน ค่าเดียวกับคลัง 3D
  const [tool, setTool] = useState<StageTool>("select");
  const view = useWh3dView();
  const fs = useFullscreenStage(`dept_zone3d_fs:${dept}`, { phoneAlways: false });

  const load = async (force = false) => {
    setLoading(true); setErr(null);
    try {
      setData(await loadWarehouseLayout(force));   // ใช้ร่วมกับป๊อปเลือกช่อง (จำไว้ 1 นาที)
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    finally { setLoading(false); }
  };
  useEffect(() => { if (open && !data && !loading) void load(); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (reloadKey && open) void load(); }, [reloadKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const dep = useMemo(() => (data ? findDepartment(data.departments ?? [], dept) : null), [data, dept]);
  const pieces = useMemo(() => (data && dep ? deptZonePieces(data.zones, dep.id, data.stockZones, data.zoneColors ?? {}) : []), [data, dep]);
  const floors = useMemo(() => deptFloors(pieces), [pieces]);
  const fid = floorId && floors.includes(floorId) ? floorId : floors[0] ?? null;
  const floor = data && fid ? data.floors.find((f) => f.id === fid) ?? null : null;
  const building = data && floor ? data.buildings.find((b) => b.id === floor.building_id) ?? null : null;
  const deptName = dep ? t(dep.name, dep.name_en || dep.name) : dept;

  const model = useMemo(() => {
    if (!data || !fid) return null;
    const r = zoneBounds(pieces, fid);
    if (!r) return null;
    const hits = [activeHolder, activeBox].filter((x): x is string => !!x);
    const boxes = boxColors ? (data.boxes ?? []).map((b) => (boxColors[b.id] ? { ...b, color: boxColors[b.id] } : b)) : data.boxes ?? [];
    const m = floorModel(data, fid, { ...view.modelFlags, editable: false, stockZones: data.stockZones, zoneColors: data.zoneColors ?? {}, zoneFilter: null, boxes, binItems: data.binItems ?? [], boxTypes: data.boxTypes, fillStock: data.fillStock, hits });
    // แผ่นสีความแน่นใต้ชั้นวางที่ผูกไว้ + ป้าย "ชื่อ · n/ความจุ"
    const extra: StagePlate[] = [];
    const labels = [...m.labels];
    for (const h of holders) {
      const g = data.racks.find((x) => x.id === h.id && x.floor_id === fid) ?? (data.items ?? []).find((x) => x.id === h.id && x.floor_id === fid);
      if (!g) continue;
      const tone = fillTone(h.count, h.capacity);
      extra.push({ x: g.pos_x - 0.12, y: g.pos_y - 0.12, z: 0.012, w: g.width + 0.24, d: g.depth + 0.24, color: tone?.color ?? "#378ADD", opacity: tone ? 0.55 : 0.18, pick: `r:${g.id}`, outline: activeHolder === h.id ? "sel" : null });
      labels.push({ text: `${h.label} · ${h.count}${h.capacity ? `/${h.capacity}` : ""}`, x: g.pos_x + g.width / 2, y: g.pos_y + g.depth / 2, z: 2.3, size: 0.9, bg: tone?.color ?? "#185FA5", color: "#FFFFFF" });
    }
    return cropModel({ ...m, labels }, r, `${dept}:${fid}`, extra);
  }, [data, fid, pieces, holders, activeHolder, activeBox, boxColors, dept, view.modelFlags.fullWalls, view.modelFlags.solidWalls, view.modelFlags.tinyWalls, view.modelFlags.hideLabels]); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (p: string | null) => {
    const pk = p ? parsePick(p) : null;
    if (pk?.kind === "box" && onPickBox) { onPickBox(pk.id); return; }
    if (!onPickHolder) return;
    const id = pk && (pk.kind === "rack" || pk.kind === "item") ? pk.id : null;
    onPickHolder(id && holders.some((h) => h.id === id) ? (id === activeHolder ? null : id) : null);
  };

  const head = (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-2">
        <Icon name="box" className="text-slate-500" />
        <span className="text-sm font-semibold text-slate-800">{title ?? t(`ผัง 3D · โซน ${deptName}`, `3D plan · ${deptName} zone`)}</span>
        {building && floor && <span className="truncate text-xs text-slate-500">{building.name} / {floor.name}</span>}
      </div>
      <div className="flex items-center gap-1">
        {floors.length > 1 && data && floors.map((f) => {
          const fl = data.floors.find((x) => x.id === f); const on = f === fid;
          return <button key={f} type="button" onClick={() => setFloorId(f)} aria-pressed={on} className={`h-7 rounded-lg border px-2 text-xs ${on ? "border-blue-500 bg-blue-50 text-blue-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>{fl?.name ?? "—"}</button>;
        })}
        {open && fid && <Link href={`/inventory/layout?f=${fid}`} className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-600 hover:bg-slate-50" title={t("เปิดผังทั้งตึกในคลัง 3D", "Open the whole building in the 3D warehouse")}><Icon name="arrows-maximize" />{t("คลังเต็ม", "Full warehouse")}</Link>}
        <button type="button" onClick={() => setOpenPref(!open)} className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-600 hover:bg-slate-50" aria-expanded={open}>
          <Icon name={open ? "chevron-up" : "chevron-down"} />{open ? t("ย่อ", "Collapse") : t("ดูผัง 3D", "Show 3D")}
        </button>
      </div>
    </div>
  );

  return (
    <section className={`rounded-2xl border border-slate-200 bg-white p-3 ${className}`}>
      {head}
      {open && (
        <div className="mt-2">
          {loading && !data ? <LoadingState label={t("กำลังเตรียมผัง 3D…", "Preparing the 3D plan…")} boxClassName="py-12 text-center text-slate-400" />
            : err ? <ErrorState title={err} onRetry={() => void load(true)} />
            : !dep ? <EmptyState icon={<Icon name="building-warehouse" />} title={t(`ไม่พบแผนก ${dept}`, `Department ${dept} not found`)} hint={t("ตรวจรหัสแผนกที่ /master/departments", "Check the department code in /master/departments")} />
            : !model ? (
              <EmptyState icon={<Icon name="box" />} title={t(`ยังไม่ได้ตั้งโซนของ ${deptName}`, `No ${deptName} zone yet`)}
                hint={t("ไปที่คลัง 3D → จัดผัง → ถังสีปูพื้น ลากกรอบพื้นที่ของแผนก → ในแผงโซนสีเลือก \"เป็นโซนของแผนก\"", "Open the 3D warehouse → Edit layout → Paint floor, drag a box over the department's area → in the paint-zone panel choose \"Department zone\"")}
                action={{ label: t("ไปตั้งโซน", "Set up the zone"), onClick: () => router.push("/inventory/layout") }} />
            ) : (
              <>
                <FullscreenStage fs={fs} className="">
                  <Warehouse3D model={model} onPick={(p) => pick(p)} tool={tool} toolbox={<Wh3dBasicToolbox prefKey="wh3d_basic_toolbox" tool={tool} setTool={setTool} hotkeys={fs.on} />} corner={<Wh3dViewBar view={view} fs={fs} />}
                    className={fs.on ? "h-full min-h-[320px] flex-1" : "h-[300px] md:h-[380px]"} />
                </FullscreenStage>
                {holders.length > 0 && onPickHolder && <p className="mt-1.5 text-xs text-slate-500">{t("แตะชั้นวางในภาพ = กรองรายการเฉพาะชั้นนั้น · แตะซ้ำ = ยกเลิก", "Tap a shelf in the picture to filter its items · tap again to clear")}</p>}
              </>
            )}
        </div>
      )}
    </section>
  );
}
