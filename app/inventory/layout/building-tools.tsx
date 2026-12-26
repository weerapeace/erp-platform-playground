"use client";

/** 🏢 เครื่องมือของตึกในภาพทุกตึก (โหมดจัดผัง · 2026-12-26): ปุ่มลอยเหนือตึกที่เลือก + หน้าต่างก๊อปตึก + พลิกตึก/ชั้น (ภาพตัวอย่างก่อนกด)
 *   ตัวก๊อป/หาที่วาง = lib/warehouse-building-copy · ตัวพลิก = lib/warehouse-mirror · ปุ่มลอยตามกล้อง = Warehouse3D anchorBar */
import { useMemo, useState } from "react";
import { Choice } from "@/components/choice";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { ERPModal } from "@/components/modal";
import type { BuildingCopyMode, CopySpot } from "@/lib/warehouse-building-copy";
import { partsOnFloor, stairFlights, type WhBuilding, type WhLayoutTree, type WhSite } from "@/lib/warehouse-layout";
import { floorClashes, mirrorTree, stairUp, type MirrorAxis } from "@/lib/warehouse-mirror";

const b8 = "inline-flex h-8 items-center justify-center gap-1 rounded-lg px-2 text-xs";

export function BuildingBar({ b, onCopy, onFlip, onEdit, onDelete }: { b: WhBuilding; onCopy: () => void; onFlip: () => void; onEdit: () => void; onDelete: () => void }) {
  const t = useT();
  return (
    <div className="flex items-center gap-1 rounded-xl border border-blue-200 bg-white/95 p-1 text-slate-700 shadow-md">
      <span className="max-w-[8rem] truncate px-1.5 text-xs font-medium text-blue-700">{b.name}</span>
      <button type="button" onClick={onCopy} title="Ctrl+D" className={`${b8} bg-blue-600 text-white hover:bg-blue-700`}><Icon name="copy" />{t("ก๊อปตึกนี้", "Copy building")}</button>
      <button type="button" onClick={onFlip} title={`${t("พลิกตึก", "Flip building")} (Shift+H / Shift+V)`} aria-label={t("พลิกตึก", "Flip building")} className={`${b8} border border-slate-200 bg-white hover:bg-slate-50`}><Icon value="i:arrows-horizontal" /><span className="hidden sm:inline">{t("พลิก", "Flip")}</span></button>
      <button type="button" onClick={onEdit} title={t("แก้ชั้นในตึก", "Edit floors")} aria-label={t("แก้ชั้นในตึก", "Edit floors")} className={`${b8} border border-slate-200 bg-white hover:bg-slate-50`}><Icon name="edit" /><span className="hidden sm:inline">{t("แก้", "Edit")}</span></button>
      <button type="button" onClick={onDelete} title={t("ลบตึก (ถังขยะ)", "Delete building (trash)")} aria-label={t("ลบตึก", "Delete building")} className={`${b8} border border-slate-200 bg-white text-red-600 hover:bg-red-50`}><Icon name="trash" /></button>
    </div>
  );
}

type Look = "same" | MirrorAxis;
const AXES = [{ key: "x" as const, label: "สลับซ้าย-ขวา", label_en: "Left-right", icon: "i:arrows-horizontal" }, { key: "y" as const, label: "สลับหน้า-หลัง", label_en: "Front-back", icon: "i:arrows-vertical" }];

/** ผังย่อ 1 ชั้นมองจากด้านบน (ป้ายไม่กลับด้าน · ลูกศร = ทางขึ้นบันได) */
export function MiniPlan({ tree, b, floorId, title, shell, thumb }: { tree: WhLayoutTree; b: WhBuilding; floorId: string; title: string; shell?: boolean; /** รูปเล็กในการ์ด (ไม่มีป้าย) */ thumb?: boolean }) {
  const t = useT(), parts = partsOnFloor(tree, floorId), on = <T extends { floor_id: string; parked?: boolean }>(l: T[]) => (shell ? [] : l.filter((x) => x.floor_id === floorId && !x.parked));
  const u = Math.max(b.width, b.depth) / 100, fs = u * 5.5;
  const box = (x: { id: string; pos_x: number; pos_y: number; width: number; depth: number }, cls: string, fill?: string | null) => <rect key={x.id} x={x.pos_x} y={x.pos_y} width={x.width} height={x.depth} className={cls} strokeWidth={u * 0.3} style={fill ? { fill } : undefined} />;
  return (
    <figure className={thumb ? "shrink-0" : "min-w-0"}>
      {!thumb && <figcaption className="mb-1 truncate text-xs text-slate-500">{title}</figcaption>}
      <svg viewBox={`${-u * 2} ${-u * 2} ${b.width + u * 4} ${b.depth + u * 4}`} className={thumb ? "h-20 w-16" : "max-h-72 w-full rounded-lg border border-slate-200 bg-slate-50"} role="img" aria-label={title}>
        <rect x={0} y={0} width={b.width} height={b.depth} className="fill-white stroke-slate-500" strokeWidth={u} />
        {on(tree.zones).map((z) => <g key={z.id} opacity={0.35}>{box(z, "fill-slate-300", z.color)}</g>)}
        {on(tree.items).map((x) => box(x, "fill-emerald-200 stroke-emerald-500"))}
        {on(tree.racks).map((x) => <g key={x.id}>{box(x, "fill-blue-200 stroke-blue-500")}{x.width > fs * 2 && x.depth > fs * 0.8 ? <text x={x.pos_x + x.width / 2} y={x.pos_y + x.depth / 2} fontSize={fs} textAnchor="middle" dominantBaseline="central" className="fill-blue-900">{x.code}</text> : null}</g>)}
        {parts.filter((p) => p.kind === "wall" || p.kind === "column").map((p) => box(p, "fill-slate-500"))}
        {parts.filter((p) => p.kind === "stairs").map((p) => {
          const g = stairFlights(p), d = stairUp(p), f = g.flights[g.flights.length - 1].r, cx = f.pos_x + f.width / 2, cy = f.pos_y + f.depth / 2, k = Math.min(f.width, f.depth) * 0.35;
          return <g key={p.id}>{[...g.flights.map((x) => x.r), ...g.landings.map((x) => x.r)].map((r, i) => box({ ...r, id: String(i) }, "fill-amber-200 stroke-amber-500"))}
            <path d={`M${-k} ${-k}L0 0L${-k} ${k}M${-k * 2} 0H0`} transform={`translate(${cx} ${cy}) rotate(${{ "x+": 0, "y+": 90, "x-": 180, "y-": 270 }[d]})`} fill="none" className="stroke-amber-800" strokeWidth={u * 0.8} /></g>;
        })}
        {parts.filter((p) => p.kind === "door" || p.kind === "window" || p.kind === "gap").map((p) => box(p, p.kind === "window" ? "fill-sky-300 stroke-sky-500" : p.kind === "door" ? "fill-orange-400 stroke-orange-600" : "fill-white stroke-slate-300"))}
      </svg>
      <span className="sr-only">{t("ผังมองจากด้านบน", "Top view")}</span>
    </figure>
  );
}
/** เทียบก่อน/หลัง + เลือกชั้นที่ดู */
function FlipPreview({ tree, next, b, floorId, nextName, shell }: { tree: WhLayoutTree; next: WhLayoutTree; b: WhBuilding; floorId?: string; nextName: string; shell?: boolean }) {
  const t = useT(), floors = tree.floors.filter((f) => f.building_id === b.id).sort((x, y) => x.sort - y.sort), [pick, setPick] = useState(floorId ?? floors[0]?.id ?? "");
  if (!pick) return null;
  return (
    <div className="space-y-2">
      {!floorId && floors.length > 1 && <Choice use="one" collapseAtMobile={false} label={t("ดูชั้น", "Floor")} value={pick} onChange={setPick} options={floors.map((f) => ({ key: f.id, label: f.name }))} />}
      <div className="grid grid-cols-2 gap-3"><MiniPlan tree={tree} b={b} floorId={pick} title={t("เดิม", "Before")} shell={shell} /><MiniPlan tree={next} b={b} floorId={pick} title={nextName} shell={shell} /></div>
      <p className="text-xs text-slate-500">{t("ฟ้า = ชั้นวาง · เขียว = โต๊ะ/ของ · เหลือง = บันได (ลูกศรชี้ทางขึ้น) · ส้ม = ประตู", "Blue = racks · green = tables/items · yellow = stairs (arrow = way up) · orange = doors")}</p>
    </div>
  );
}

/** พลิกตึกเดิม (floorId ว่าง) หรือพลิกเฉพาะชั้น */
export function FlipDialog({ tree, b, floorId, axis: first = "x", onClose, onFlip }: { tree: WhLayoutTree; b: WhBuilding; floorId?: string; axis?: MirrorAxis; onClose: () => void; onFlip: (axis: MirrorAxis) => void }) {
  const t = useT(), [axis, setAxis] = useState<MirrorAxis>(first), next = useMemo(() => mirrorTree(tree, b.id, floorId ?? null, axis), [tree, b.id, floorId, axis]);
  const fl = floorId ? tree.floors.find((f) => f.id === floorId) : undefined, clash = useMemo(() => (floorId ? floorClashes(next, floorId) : []), [next, floorId]);
  const cols = floorId ? partsOnFloor(tree, floorId).filter((p) => p.kind === "column" && p.span).length : 0;
  return (
    <ERPModal open onClose={onClose} size="sm" title={fl ? t(`พลิกเฉพาะชั้น ${fl.name}`, `Flip floor ${fl.name} only`) : t(`พลิก${b.name}`, `Flip ${b.name}`)}
      footer={<div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
        <button type="button" onClick={() => onFlip(axis)} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-3 text-sm text-white hover:bg-blue-700"><Icon value={AXES.find((a) => a.key === axis)!.icon} />{fl ? t("พลิกชั้นนี้", "Flip floor") : t("พลิกตึก", "Flip building")}</button>
      </div>}>
      <div className="space-y-3 text-sm text-slate-700">
        <Choice use="one" fill collapseAtMobile={false} value={axis} onChange={setAxis} options={AXES} />
        <FlipPreview tree={tree} next={next} b={b} floorId={floorId} nextName={t("หลังพลิก", "After")} />
        <p className="text-xs text-slate-500">{t("สินค้าอยู่ชั้นวางเดิม รหัสช่องและยอดไม่เปลี่ยน · จุดงาน Workflow พลิกตามให้ · ย้อนกลับได้", "Products stay on the same racks; bin codes and counts don't change. Workflow steps flip too. You can undo.")}</p>
        {cols > 0 && <p className="text-xs text-slate-500">{t(`เสาที่ทะลุหลายชั้น ${cols} ต้นอยู่ที่เดิม`, `${cols} column(s) that run through several floors stay in place.`)}</p>}
        {clash.length > 0 && <div className="rounded-lg bg-amber-50 px-3 py-2 text-amber-800"><p>{t("พลิกแล้วมีของทับกัน ต้องย้ายเองทีหลัง:", "After flipping, these overlap and need moving:")}</p>
          <ul className="list-disc pl-5 text-xs">{clash.slice(0, 6).map((c, i) => <li key={i}>{t(`ชั้น ${c.floor}: ${c.name || "ของในผัง"} ทับ${c.what === "stairs" ? "ช่องบันได" : "เสา"}`, `Floor ${c.floor}: ${c.name || "an item"} overlaps ${c.what === "stairs" ? "the stair opening" : "a column"}`)}</li>)}</ul></div>}
      </div>
    </ERPModal>
  );
}

/** ถามก่อนก๊อป: เอาอะไรบ้าง + ที่ไม่พอ = เสนอขยายพื้นที่สาขาในหน้าต่างเดียวกัน */
export function CopyBuildingDialog({ tree, b, site, spot, onClose, onCopy }: { tree: WhLayoutTree; b: WhBuilding; site: WhSite; spot: CopySpot | null; onClose: () => void; onCopy: (mode: BuildingCopyMode, flip: MirrorAxis | null) => void }) {
  const t = useT(), [mode, setMode] = useState<BuildingCopyMode>("all"), g = spot?.grow, [look, setLook] = useState<Look>("same");
  const next = useMemo(() => (look === "same" ? tree : mirrorTree(tree, b.id, null, look)), [tree, b.id, look]);
  return (
    <ERPModal open onClose={onClose} size="sm" title={t(`ก๊อป${b.name}`, `Copy ${b.name}`)}
      footer={<div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
        <button type="button" disabled={!spot} onClick={() => onCopy(mode, look === "same" ? null : look)} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-3 text-sm text-white hover:bg-blue-700 disabled:opacity-40"><Icon name="copy" />{g ? t("ขยายพื้นที่แล้วก๊อป", "Enlarge and copy") : t("ก๊อปตึก", "Copy")}</button>
      </div>}>
      <div className="space-y-3 text-sm text-slate-700">
        <Choice use="one" fill collapseAtMobile={false} value={mode} onChange={setMode} options={[{ key: "all", label: "ทั้งหมด", label_en: "Everything" }, { key: "shell", label: "แค่ตัวตึก", label_en: "Building only" }]} />
        <Choice use="one" fill collapseAtMobile={false} label={t("ตึกใหม่หันแบบไหน", "Which way round")} value={look} onChange={setLook} options={[{ key: "same" as Look, label: "เหมือนเดิม", label_en: "Same" }, ...AXES.map(({ icon: _i, ...a }) => a)]} />
        {look !== "same" && <FlipPreview tree={tree} next={next} b={b} nextName={t("ตึกใหม่", "New building")} shell={mode === "shell"} />}
        <p>{mode === "all" ? t("ได้ทุกชั้น ผนัง ประตู บันได สีผนัง โซนพื้น ชั้นวาง และโต๊ะ/เครื่องจักร", "Copies all floors, walls, doors, stairs, wall paint, floor zones, racks and tables/machines.") : t("ได้ทุกชั้น ผนัง ประตู บันได และสีผนัง ข้างในว่าง", "Copies all floors, walls, doors, stairs and wall paint. The inside stays empty.")}</p>
        {mode === "all" && <p className="text-xs text-slate-500">{t("ไม่ก๊อปสินค้า กล่อง วัตถุดิบที่ผูกกับชั้นวาง และป้ายแผนกของโซน สต๊อกจึงไม่ซ้ำ", "Products, boxes, linked materials and zone departments are not copied, so stock is never duplicated.")}</p>}
        {!spot ? <p className="rounded-lg bg-red-50 px-3 py-2 text-red-700">{t("พื้นที่สาขาใหญ่สุดแล้วยังวางตึกนี้ไม่ได้ ย้ายหรือลบตึกอื่นก่อน", "The site is already at its maximum size. Move or delete another building first.")}</p>
          : g ? <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-800">{t(`ที่ว่างไม่พอ จะขยายพื้นที่สาขาจาก ${site.grid_w} × ${site.grid_d} เป็น ${g.grid_w} × ${g.grid_d} ม. ให้ก่อน`, `Not enough free space. The site will grow from ${site.grid_w} × ${site.grid_d} to ${g.grid_w} × ${g.grid_d} m first.`)}</p> : null}
      </div>
    </ERPModal>
  );
}
