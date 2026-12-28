"use client";

/** 🏢 หน้าการ์ดตึก/ชั้น (2026-12-26 · เจ้าของเลือก "แบบ B + ข้อเสนอ 1-4") — ตึกละ 1 การ์ด กดชั้น = เข้าผังชั้นนั้น (มีสิทธิ์แก้ = โหมดจัดผังเลย)
 *   ใช้มุมมองการ์ดกลาง (gallery-columns) · InlineEdit · เมนู context-menu · ผังย่อ = MiniPlan ใน building-tools · คำสั่งทั้งหมดเป็นของหน้าผังเดิม (ย้อนได้เหมือนกัน) */
import { useState, type MouseEvent } from "react";
import type { ContextMenuItem } from "@/components/context-menu";
import { CardGrid, CardViewBar, GALLERY_COL_CHOICES, galleryTemplate, useGalleryColumns } from "@/components/gallery-columns";
import { Icon } from "@/components/icon";
import { ConfirmDialog } from "@/components/modal";
import { InlineEdit } from "@/components/inline-edit";
import { useT } from "@/components/i18n";
import { EmptyState } from "@/components/state-views";
import { floorBases, type WhBuilding, type WhFloor, type WhLayoutTree } from "@/lib/warehouse-layout";
import { isOpenDeck } from "@/components/warehouse-3d/exterior";
import { MiniPlan } from "./building-tools";
import type { EditApi } from "./panels";

type Menu = { open: (at: { clientX: number; clientY: number } | null, items: ContextMenuItem[], opts?: { title?: string }) => void };
const ib = "relative z-10 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70 hover:text-slate-800";

/** ชื่อ + ดินสอ: กดที่ชื่อ = ทะลุไปกดแถว (เข้าชั้น) · กดดินสอ = แก้ชื่อ */
function Name({ value, max, canEdit, label, onSave, prefix = "" }: { value: string; max: number; canEdit: boolean; label: string; onSave: (v: string) => void; prefix?: string }) {
  const [n, setN] = useState(0);
  if (!canEdit) return <span className="min-w-0 flex-1 truncate font-medium text-slate-800">{prefix}{value}</span>;
  return (
    <span className="flex min-w-0 flex-1 items-center gap-0.5 font-medium text-slate-800">
      {prefix && <span className="shrink-0">{prefix}</span>}
      <span className="pointer-events-none relative z-10 min-w-0 [&_button>span+span]:hidden [&_input]:pointer-events-auto">
        <InlineEdit dense compact trigger="dblclick" value={value} maxLength={max} editKey={n} width="8rem" className="text-slate-800" onSave={(v) => { if (v) onSave(v); }} />
      </span>
      <button type="button" className={ib} onClick={() => setN((v) => v + 1)} title={label} aria-label={label}><Icon name="pencil" /></button>
    </span>
  );
}

export function BuildingCards({ tree, siteId, canEdit, menu, api, act, onFloor, onBuilding }: {
  tree: WhLayoutTree; siteId: string; canEdit: boolean; menu: Menu; api: EditApi;
  /** เข้าโหมดจัดผังก่อน แล้วค่อยทำ (ให้มีปุ่มย้อนกลับ) */
  act: (fn: () => void) => void;
  onFloor: (id: string) => void; onBuilding: (id: string) => void;
}) {
  const t = useT(), gallery = useGalleryColumns("wh-buildings", 3, "0.75rem", { options: GALLERY_COL_CHOICES });
  const grid = { ...gallery, gridStyle: { ...gallery.gridStyle, gridTemplateColumns: galleryTemplate(gallery.cols, "0.75rem", 250) } };   // การ์ดมีรายชื่อชั้น แคบกว่านี้อ่านไม่ออก
  /** ชื่อชั้นอยู่ในรหัสช่อง (A-1F-…) และผลนับเก่าจำรหัสเป็นข้อความ → ชั้นที่มีชั้นวางแล้วต้องถามก่อน */
  const [ask, setAsk] = useState<{ f: WhFloor; name: string; code: string } | null>(null);
  const rename = (b: WhBuilding, f: WhFloor, name: string) => {
    if (name === f.name) return;
    if (tree.racks.some((r) => r.floor_id === f.id)) setAsk({ f, name, code: b.code }); else act(() => api.updateFloor(f.id, { name }));
  };
  const list = tree.buildings.filter((b) => b.site_id === siteId).sort((a, b) => a.sort - b.sort || a.code.localeCompare(b.code));
  const floorsOf = (id: string) => tree.floors.filter((f) => f.building_id === id).sort((a, b) => b.sort - a.sort);   // ชั้นบนอยู่บน
  const at = (e: MouseEvent) => { e.preventDefault(); e.stopPropagation(); return { clientX: e.clientX, clientY: e.clientY }; };
  const add = <button type="button" onClick={() => act(api.addBuilding)} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50"><Icon name="plus" />{t("เพิ่มตึก", "Add building")}</button>;

  const buildingMenu = (e: MouseEvent, b: WhBuilding) => menu.open(at(e), [
    { key: "in", label: t("ดูทั้งตึก", "View building"), icon: "i:stack-2", onSelect: () => onBuilding(b.id) },
    ...(canEdit ? [
      { key: "add", label: t("เพิ่มชั้นว่าง", "Add empty floor"), icon: "i:plus", onSelect: () => act(() => api.addFloor(b.id)) },
      { key: "copy", label: t("ก๊อปตึกนี้", "Copy building"), icon: "i:copy", onSelect: () => act(() => api.copyBuilding(b.id)) },
      { key: "flip", label: t("พลิกตึก", "Flip building"), icon: "i:arrows-horizontal", onSelect: () => act(() => api.flipBuilding(b.id)) },
      { key: "del", label: t("ลบตึก (ถังขยะ)", "Delete (trash)"), icon: "i:trash", danger: true, onSelect: () => act(() => api.deleteBuilding(b.id)) },
    ] : []),
  ], { title: b.name });
  const floorMenu = (e: MouseEvent, f: WhFloor, i: number, n: number) => menu.open(at(e), [
    { key: "in", label: t("เข้าผังชั้นนี้", "Open floor"), icon: "i:chevron-right", onSelect: () => onFloor(f.id) },
    { key: "copy", label: t("ก๊อปผังเป็นชั้นใหม่", "Copy as new floor"), icon: "i:copy", onSelect: () => act(() => api.copyFloor(f.id)) },
    { key: "flip", label: t("พลิกเฉพาะชั้นนี้", "Flip this floor only"), icon: "i:arrows-horizontal", onSelect: () => act(() => api.flipFloor(f.id)) },
    ...(i > 0 ? [{ key: "up", label: t("เลื่อนขึ้น", "Move up"), icon: "i:chevron-up", onSelect: () => act(() => api.moveFloor(f.id, 1)) }] : []),
    ...(i < n - 1 ? [{ key: "down", label: t("เลื่อนลง", "Move down"), icon: "i:chevron-down", onSelect: () => act(() => api.moveFloor(f.id, -1)) }] : []),
    { key: "del", label: t("ลบชั้น (ถังขยะ)", "Delete floor (trash)"), icon: "i:trash", danger: true, onSelect: () => act(() => api.deleteFloor(f.id)) },
  ], { title: t(`ชั้น ${f.name}`, `Floor ${f.name}`) });

  return (
    <div>
      <CardViewBar gallery={gallery} count={t(`${list.length} ตึก`, `${list.length} building(s)`)}>{canEdit && add}</CardViewBar>
      <CardGrid gallery={grid} isEmpty={!list.length} className="items-start" empty={<EmptyState title={t("ยังไม่มีตึกในสาขานี้", "No buildings here yet")} hint={canEdit ? t("กดเพิ่มตึกเพื่อเริ่ม", "Add a building to start") : undefined} />}>
        {list.map((b) => {
          const floors = floorsOf(b.id), ups = [...floors].sort((x, y) => x.sort - y.sort), top = ups[ups.length - 1];
          const deck = ups.length > 1 && isOpenDeck((tree.parts ?? []).filter((p) => p.floor_id === top.id), b.width, b.depth), high = floorBases(ups)[ups.length - (deck ? 1 : 0)];
          return (
            <section key={b.id} aria-label={b.name} className="min-w-0 rounded-xl border border-slate-200 bg-white p-3" onContextMenu={(e) => { if (!e.shiftKey) buildingMenu(e, b); }}>
              <div className="flex items-center gap-1.5 text-sm">
                <Icon name="building" className="shrink-0 text-slate-400" />
                <Name value={b.name} max={80} canEdit={canEdit} label={t(`แก้ชื่อ ${b.name}`, `Rename ${b.name}`)} onSave={(v) => act(() => api.updateBuilding(b.id, { name: v }))} />
                <button type="button" className={ib} onClick={(e) => buildingMenu(e, b)} title={t("คำสั่งของตึก", "Building menu")} aria-label={t(`คำสั่งของ ${b.name}`, `${b.name} menu`)}><Icon value="i:dots-vertical" /></button>
              </div>
              <p className="mb-2 text-xs text-slate-500">{t(`${b.width} × ${b.depth} ม. · สูง ${high} ม. · ${floors.length} ชั้น`, `${b.width} × ${b.depth} m · ${high} m tall · ${floors.length} floor(s)`)}</p>
              <div className="space-y-1.5">
                {floors.map((f, i) => (
                  <div key={f.id} onContextMenu={(e) => { if (canEdit && !e.shiftKey) floorMenu(e, f, i, floors.length); }} className="relative flex items-center gap-2 rounded-lg border border-slate-200 p-1.5 text-sm focus-within:border-blue-400 hover:border-blue-400 hover:bg-blue-50">
                    <button type="button" onClick={() => onFloor(f.id)} className="absolute inset-0 rounded-lg" aria-label={canEdit ? t(`จัดผังชั้น ${f.name} ${b.name}`, `Arrange floor ${f.name}, ${b.name}`) : t(`ดูผังชั้น ${f.name} ${b.name}`, `View floor ${f.name}, ${b.name}`)} />
                    <MiniPlan tree={tree} b={b} floorId={f.id} title={t(`ผังชั้น ${f.name}`, `Floor ${f.name} plan`)} thumb />
                    <Name prefix={t("ชั้น ", "Floor ")} value={f.name} max={12} canEdit={canEdit} label={t(`แก้ชื่อชั้น ${f.name}`, `Rename floor ${f.name}`)} onSave={(v) => rename(b, f, v)} />
                    {canEdit && <button type="button" className={ib} onClick={(e) => floorMenu(e, f, i, floors.length)} title={t("คำสั่งของชั้น", "Floor menu")} aria-label={t(`คำสั่งของชั้น ${f.name}`, `Floor ${f.name} menu`)}><Icon value="i:dots-vertical" /></button>}
                    <Icon name="chevron-right" className="shrink-0 text-slate-400" />
                  </div>
                ))}
              </div>
              {canEdit && <button type="button" onClick={() => act(() => api.addFloor(b.id))} className="mt-1.5 inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg text-xs text-slate-600 hover:bg-slate-100"><Icon name="plus" />{t("เพิ่มชั้น", "Add floor")}</button>}
            </section>
          );
        })}
      </CardGrid>
      <ConfirmDialog open={!!ask} onClose={() => setAsk(null)} title={t("เปลี่ยนชื่อชั้นนี้?", "Rename this floor?")} confirmText={t("เปลี่ยนชื่อ", "Rename")} cancelText={t("ยกเลิก", "Cancel")}
        message={ask ? t(`รหัสช่องเก็บจะเปลี่ยนจาก ${ask.code}-${ask.f.name}-… เป็น ${ask.code}-${ask.name}-… ป้ายที่พิมพ์ไว้และผลนับสต๊อกเก่ายังเป็นรหัสเดิม อาจหาช่องไม่เจอ`, `Bin codes change from ${ask.code}-${ask.f.name}-… to ${ask.code}-${ask.name}-…. Printed labels and past stock counts keep the old codes and may no longer match.`) : ""}
        onConfirm={() => { const a = ask; setAsk(null); if (a) act(() => api.updateFloor(a.f.id, { name: a.name })); }} />
    </div>
  );
}
