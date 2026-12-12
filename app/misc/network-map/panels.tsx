"use client";
/**
 * 🌐 ผังอินเทอร์เน็ต — แผงซ้าย (ไอคอนอุปกรณ์) · แผงขวา (แก้สิ่งที่เลือก) · แท็บล่าง (ตาราง · ของที่ต้องเตรียม · วิธีตั้งค่า · ถังขยะ)
 */
import { useState, type ReactNode } from "react";
import { Icon } from "@/components/icon";
import { IconField } from "@/components/icon/icon-field";
import { ERPModal } from "@/components/modal";
import { SaveButton } from "@/components/save-button";
import { MiniTable, type MiniColumn } from "@/components/mini-table";
import { ColorFamilyPicker } from "@/components/color-picker/family-picker";
import {
  NET_BUILTIN_TYPES, NET_LINK_KIND_META, autoLinkColor, cableColorLabel, linkColor, NET_STATUS_META, allTypes, floorLabel, isLive, isPowerLink, isRiser, liveFloors, liveLinks, looksLikeSecret, meshSummary, misplacedInFloors, portAlerts, portsUsed, supportsWifi, typeOf,
  type NetBuilding, type NetFloor, type NetLinkKind, type NetCheckItem, type NetDevice, type NetDeviceType, type NetLink, type NetScene, type NetStatus,
} from "@/lib/network-map";
import { NM_TYPE_MIME, type NmSelection } from "./map-canvas";

type T = (th: string, en: string) => string;
const inputCls = "w-full rounded-md border border-slate-200 bg-white px-2 py-1 text-[13px] text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-400 disabled:bg-slate-50";
const labelCls = "mt-2 block text-[11px] font-medium text-slate-500";
const btn = "inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[12px] text-slate-700 hover:bg-slate-50 disabled:opacity-50";

const devName = (t: T, d?: NetDevice | null) => (d ? t(d.name, d.name_en || d.name) : "—");
const bName = (t: T, b?: NetBuilding | null) => (b ? t(b.name, b.name_en || b.name) : "—");

// ─── แผงซ้าย: ไอคอนอุปกรณ์ ─────────────────────────────────────────────
export function Palette({ scene, t, editable, onAdd, onNewType, onEditType, onAddBuilding }: {
  scene: NetScene; t: T; editable: boolean;
  onAdd: (typeKey: string) => void; onNewType: () => void; onEditType: (ty: NetDeviceType) => void; onAddBuilding: () => void;
}) {
  const types = allTypes(scene).filter(isLive);
  return (
    <div className="flex gap-1.5 overflow-x-auto p-2 lg:flex-col lg:overflow-x-visible">
      <div className="hidden px-1 text-[11px] text-slate-500 lg:block">{t("ลากหรือกดเพื่อวาง", "Drag or tap to place")}</div>
      {types.map((ty) => {
        const custom = !NET_BUILTIN_TYPESKEYS.has(ty.key);
        return (
          <div key={ty.key} className="group relative shrink-0">
            <button type="button" disabled={!editable}
              draggable={editable}
              onDragStart={(e) => { e.dataTransfer.setData(NM_TYPE_MIME, ty.key); e.dataTransfer.effectAllowed = "copy"; }}
              onClick={() => onAdd(ty.key)}
              title={t(`วาง ${ty.label}`, `Place ${ty.label_en || ty.label}`)}
              className="flex w-full items-center gap-2 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-left text-[12.5px] text-slate-700 hover:border-blue-300 hover:bg-blue-50 disabled:cursor-default disabled:hover:bg-white lg:w-[148px]">
              <Icon value={ty.icon} size={18} animate="hover" />
              <span className="truncate">{t(ty.label, ty.label_en || ty.label)}</span>
            </button>
            {custom && editable ? (
              <button type="button" onClick={() => onEditType(ty)} title={t("แก้ชนิดนี้", "Edit this type")}
                className="absolute right-1 top-1/2 hidden -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 group-hover:block">
                <Icon value="i:pencil" size={13} />
              </button>
            ) : null}
          </div>
        );
      })}
      {editable ? (
        <>
          <button type="button" onClick={onNewType} className="flex shrink-0 items-center gap-2 rounded-md border border-dashed border-slate-300 px-2 py-1.5 text-[12.5px] text-slate-600 hover:bg-slate-50 lg:w-[148px]">
            <Icon value="i:plus" size={16} /> {t("ชนิดใหม่", "New type")}
          </button>
          <button type="button" onClick={onAddBuilding} className="flex shrink-0 items-center gap-2 rounded-md border border-dashed border-slate-300 px-2 py-1.5 text-[12.5px] text-slate-600 hover:bg-slate-50 lg:mt-2 lg:w-[148px]">
            <Icon value="i:building" size={16} /> {t("เพิ่มตึก", "Add building")}
          </button>
        </>
      ) : null}
    </div>
  );
}
const NET_BUILTIN_TYPESKEYS = new Set(NET_BUILTIN_TYPES.map((x) => x.key));

// ─── แผงขวา: แก้สิ่งที่เลือก ────────────────────────────────────────────
export type InspectorActions = {
  patchDevice: (id: string, patch: Partial<NetDevice>, key?: string) => void;
  patchLink: (id: string, patch: Partial<NetLink>, key?: string) => void;
  patchBuilding: (id: string, patch: Partial<NetBuilding>, key?: string) => void;
  deleteSelected: () => void;
  connect: (from: string, to: string) => void;
  select: (s: NmSelection) => void;
  setDeviceFloor: (id: string, floorId: string) => void;
  /** color null = กลับไปใช้สีอัตโนมัติ */
  setLinksColor: (ids: string[], color: string | null) => void;
  setColorLabel: (color: string, label: string, label_en: string, key?: string) => void;
  addFloor: (bid: string) => void;
  patchFloor: (bid: string, fid: string, patch: Partial<NetFloor>, key?: string) => void;
  moveFloor: (bid: string, index: number, dir: -1 | 1) => void;
  removeFloor: (bid: string, fid: string) => void;
  arrangeFloors: (bid: string) => void;
};

export function Inspector({ scene, t, editable, selected, path, a }: {
  scene: NetScene; t: T; editable: boolean; selected: NmSelection;
  path: { devices: string[]; links: string[] } | null; a: InspectorActions;
}) {
  const dev = selected?.kind === "device" ? scene.devices.find((d) => d.id === selected.id && isLive(d)) : null;
  const link = selected?.kind === "link" ? scene.links.find((l) => l.id === selected.id && isLive(l)) : null;
  const bld = selected?.kind === "building" ? scene.buildings.find((b) => b.id === selected.id && isLive(b)) : null;
  const byId = new Map(scene.devices.map((d) => [d.id, d]));
  const dis = !editable;

  if (dev) {
    const links = liveLinks(scene).filter((l) => l.from === dev.id || l.to === dev.id);
    const others = scene.devices.filter((d) => isLive(d) && d.id !== dev.id && !links.some((l) => l.from === d.id || l.to === d.id));
    const secret = looksLikeSecret(dev.note);
    const devFloors = liveFloors(scene.buildings.find((b) => b.id === dev.building));
    const used = dev.ports ? portsUsed(scene, dev.id) : 0;
    return (
      <Panel title={t("อุปกรณ์", "Device")} icon={typeOf(scene, dev.type).icon} onDelete={editable ? a.deleteSelected : undefined} t={t}>
        <label className={labelCls}>{t("ชื่อ (ไทย)", "Name (Thai)")}</label>
        <input className={inputCls} disabled={dis} value={dev.name} onChange={(e) => a.patchDevice(dev.id, { name: e.target.value }, `name:${dev.id}`)} />
        <label className={labelCls}>{t("ชื่ออังกฤษ", "English name")}</label>
        <input className={inputCls} disabled={dis} value={dev.name_en ?? ""} placeholder={dev.name} onChange={(e) => a.patchDevice(dev.id, { name_en: e.target.value }, `name_en:${dev.id}`)} />
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className={labelCls}>{t("ชนิด", "Type")}</label>
            <select className={inputCls} disabled={dis} value={dev.type} onChange={(e) => { const ty = typeOf(scene, e.target.value); a.patchDevice(dev.id, { type: e.target.value, ...(ty.ports && !dev.ports ? { ports: ty.ports } : {}) }); }}>
              {allTypes(scene).filter((x) => isLive(x) || x.key === dev.type).map((x) => <option key={x.key} value={x.key}>{t(x.label, x.label_en || x.label)}</option>)}
            </select>
          </div>
          <div>
            <label className={labelCls}>{t("ตึก", "Building")}</label>
            <select className={inputCls} disabled={dis} value={dev.building} onChange={(e) => a.patchDevice(dev.id, { building: e.target.value })}>
              {scene.buildings.filter(isLive).map((b) => <option key={b.id} value={b.id}>{bName(t, b)}</option>)}
            </select>
          </div>
          <div>
            <label className={labelCls}>{t("ชั้น", "Floor")}</label>
            {devFloors.length ? (
              <select className={inputCls} disabled={dis} value={dev.floor ?? ""} onChange={(e) => a.setDeviceFloor(dev.id, e.target.value)}>
                {!dev.floor || !devFloors.some((f) => f.id === dev.floor) ? <option value="">{dev.floor ? floorLabel(scene, dev, t) : t("— เลือก —", "— choose —")}</option> : null}
                {devFloors.map((f) => <option key={f.id} value={f.id}>{t(f.name, f.name_en || f.name)}</option>)}
              </select>
            ) : (
              <input className={inputCls} disabled={dis} value={dev.floor ?? ""} onChange={(e) => a.patchDevice(dev.id, { floor: e.target.value }, `floor:${dev.id}`)} />
            )}
          </div>
          <div>
            <label className={labelCls}>{t("ชุดเมช", "Mesh set")}</label>
            <select className={inputCls} disabled={dis} value={dev.mesh ?? ""} onChange={(e) => a.patchDevice(dev.id, { mesh: e.target.value })}>
              <option value="">{t("ไม่มี", "None")}</option>
              {scene.meshes.map((m) => <option key={m.key} value={m.key}>{t(`ชุด ${m.key}`, `Set ${m.key}`)}</option>)}
            </select>
          </div>
          <div>
            <label className={labelCls}>{t("สถานะ", "Status")}</label>
            <select className={inputCls} disabled={dis} value={dev.status ?? "active"} onChange={(e) => a.patchDevice(dev.id, { status: e.target.value as NetStatus })}>
              {(Object.keys(NET_STATUS_META) as NetStatus[]).map((k) => <option key={k} value={k}>{t(NET_STATUS_META[k].label, NET_STATUS_META[k].label_en)}</option>)}
            </select>
          </div>
          <div>
            <label className={labelCls}>{t("จำนวนช่องแลน", "LAN ports")}</label>
            <input type="number" min={0} max={96} className={inputCls} disabled={dis} value={dev.ports ?? 0}
              onChange={(e) => a.patchDevice(dev.id, { ports: Math.max(0, Math.min(96, Number(e.target.value) || 0)) }, `ports:${dev.id}`)} />
          </div>
        </div>
        {dev.ports ? (
          <div className={`mt-2 rounded-md px-2 py-1 text-[12px] ${used >= dev.ports ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-700"}`}>
            {used > dev.ports ? t(`ใช้เกิน: ${used}/${dev.ports} ช่อง — ต้องเปลี่ยนเป็นสวิตช์ช่องมากขึ้น`, `Over: ${used}/${dev.ports} ports — needs a bigger switch`)
              : used === dev.ports ? t(`เต็มแล้ว ${used}/${dev.ports} ช่อง — เพิ่มอุปกรณ์ต้องใช้สวิตช์ 16 ช่อง`, `Full ${used}/${dev.ports} — adding more needs a 16-port switch`)
                : t(`ใช้ ${used}/${dev.ports} ช่อง · ว่าง ${dev.ports - used}`, `${used}/${dev.ports} used · ${dev.ports - used} free`)}
          </div>
        ) : null}
        <label className="mt-2 flex items-center gap-2 text-[12px] text-slate-600">
          <input type="checkbox" disabled={dis} checked={!!dev.small} onChange={(e) => a.patchDevice(dev.id, { small: e.target.checked })} />
          {t("กล่องเล็ก (อุปกรณ์ปลายสาย)", "Small box (end device)")}
        </label>
        <label className="mt-1 flex items-center gap-2 text-[12px] text-slate-600">
          <input type="checkbox" disabled={dis} checked={supportsWifi(scene, dev)} onChange={(e) => a.patchDevice(dev.id, { wifi: e.target.checked })} />
          <Icon value="i:wifi" size={13} /> {t("รองรับไวไฟ (มีป้ายไวไฟที่มุมกล่อง)", "Wi-Fi capable (badge on the box)")}
        </label>
        <label className={labelCls}>{t("หมายเหตุ / IP คงที่", "Note / static IP")}</label>
        <textarea rows={2} className={inputCls} disabled={dis} value={dev.note ?? ""} placeholder={t("เช่น IP คงที่ 192.168.1.10", "e.g. static IP 192.168.1.10")}
          onChange={(e) => a.patchDevice(dev.id, { note: e.target.value }, `note:${dev.id}`)} />
        {secret ? (
          <div className="mt-1 flex gap-1 rounded-md bg-amber-50 px-2 py-1 text-[11.5px] text-amber-800">
            <Icon value="i:alert-triangle" size={14} className="mt-0.5 shrink-0" />
            {t("ดูเหมือนเป็นรหัสผ่าน — ไม่ควรเก็บรหัสไวไฟ/รหัสผ่านในระบบนี้ ลบออกก่อนบันทึก", "Looks like a password — don't store Wi-Fi or other passwords here. Remove it before saving.")}
          </div>
        ) : null}

        <div className="mt-3 text-[11px] font-medium text-slate-500">{t("สายที่ต่อ", "Connections")} ({links.length})</div>
        <ul className="mt-1 space-y-1">
          {links.map((l) => {
            const other = byId.get(l.from === dev.id ? l.to : l.from);
            return (
              <li key={l.id} className="flex items-center gap-1 text-[12px]">
                <button type="button" className="flex-1 truncate text-left text-blue-700 hover:underline" onClick={() => a.select({ kind: "link", id: l.id })}>
                  {l.from === dev.id ? "↓" : "↑"} {devName(t, other)} {l.kind === "wifi" ? t("(ไร้สาย)", "(wireless)") : l.kind === "power" ? t("(สายไฟ)", "(power)") : l.kind === "usb" ? "(USB)" : ""}{isRiser(scene, l) ? t(" · ขึ้นชั้น", " · riser") : ""}
                </button>
              </li>
            );
          })}
        </ul>
        {editable && others.length ? (
          <select className={`${inputCls} mt-1`} value="" onChange={(e) => { if (e.target.value) a.connect(dev.id, e.target.value); }}>
            <option value="">{t("+ ต่อสายไปยัง…", "+ Connect to…")}</option>
            {others.map((d) => <option key={d.id} value={d.id}>{devName(t, d)} · {bName(t, scene.buildings.find((b) => b.id === d.building))}</option>)}
          </select>
        ) : null}

        <div className="mt-3 text-[11px] font-medium text-slate-500">{t("เส้นทางถึงอินเทอร์เน็ต", "Path to the internet")}</div>
        {path && path.devices.length > 1 ? (
          <div className="mt-1 flex flex-wrap items-center gap-1 text-[11.5px]">
            {path.devices.map((id, i) => (
              <span key={id} className="inline-flex items-center gap-1">
                {i ? <span className="text-slate-400">→</span> : null}
                <span className="rounded bg-amber-50 px-1.5 py-0.5 text-amber-800">{devName(t, byId.get(id))}</span>
              </span>
            ))}
          </div>
        ) : dev.type === "internet" ? (
          <div className="mt-1 text-[12px] text-slate-500">{t("นี่คือจุดเริ่มสัญญาณ", "This is the signal source")}</div>
        ) : (
          <div className="mt-1 rounded-md bg-red-50 px-2 py-1 text-[12px] text-red-700">{t("ยังไม่ต่อถึงอินเทอร์เน็ต", "Not connected to the internet")}</div>
        )}
      </Panel>
    );
  }

  const multi = selected?.kind === "link" && selected.ids && selected.ids.length > 1
    ? scene.links.filter((l) => selected.ids!.includes(l.id) && isLive(l)) : [];
  if (multi.length > 1) {
    const colors = [...new Set(multi.map((l) => linkColor(scene, l)))];
    return (
      <Panel title={t(`เลือก ${multi.length} สาย`, `${multi.length} cables selected`)} icon="i:link" onDelete={editable ? a.deleteSelected : undefined} t={t}>
        <ul className="mt-1 max-h-32 space-y-0.5 overflow-auto">
          {multi.map((l) => (
            <li key={l.id} className="flex items-center gap-1.5 truncate text-[12px] text-slate-700">
              <span className="inline-block h-[3px] w-4 shrink-0 rounded" style={{ background: linkColor(scene, l) }} />{devName(t, byId.get(l.from))} → {devName(t, byId.get(l.to))}
            </li>
          ))}
        </ul>
        <CableColorEditor scene={scene} t={t} dis={dis} color={colors.length === 1 ? colors[0] : null} custom={multi.some((l) => !!l.color)}
          onPick={(c) => a.setLinksColor(multi.map((l) => l.id), c)} a={a} />
        <p className="mt-2 text-[11.5px] text-slate-500">{t("กด Shift หรือ Ctrl แล้วคลิกสายบนผัง เพื่อเพิ่ม/เอาออกจากชุดที่เลือก", "Shift- or Ctrl-click cables on the map to add or remove them")}</p>
      </Panel>
    );
  }

  if (link) {
    const f = byId.get(link.from), to = byId.get(link.to);
    return (
      <Panel title={t("สาย", "Cable")} icon="i:link" onDelete={editable ? a.deleteSelected : undefined} t={t}>
        <div className="mt-1 text-[13px]">
          <button type="button" className="text-blue-700 hover:underline" onClick={() => f && a.select({ kind: "device", id: f.id })}>{devName(t, f)}</button>
          <span className="mx-1 text-slate-400">→</span>
          <button type="button" className="text-blue-700 hover:underline" onClick={() => to && a.select({ kind: "device", id: to.id })}>{devName(t, to)}</button>
        </div>
        <label className={labelCls}>{t("ชนิดสาย", "Cable type")}</label>
        <select className={inputCls} disabled={dis} value={link.kind ?? "lan"} onChange={(e) => a.patchLink(link.id, { kind: e.target.value as NetLinkKind })}>
          {(Object.keys(NET_LINK_KIND_META) as NetLinkKind[]).map((k) => <option key={k} value={k}>{t(NET_LINK_KIND_META[k].label, NET_LINK_KIND_META[k].label_en)}</option>)}
        </select>
        {isPowerLink(link) ? <p className="mt-1 text-[11.5px] text-amber-700">{t("สายไฟ/USB ไม่นับช่องสวิตช์ และไม่ใช่เส้นทางอินเทอร์เน็ต", "Power/USB doesn't use a switch port and isn't an internet path")}</p> : null}
        {isRiser(scene, link) ? <p className="mt-1 text-[11.5px] text-violet-700">{t("สายนี้ต้องเดินขึ้นชั้น", "This cable runs between floors")}</p> : null}
        <CableColorEditor scene={scene} t={t} dis={dis} color={linkColor(scene, link)} custom={!!link.color} auto={autoLinkColor(scene, link)}
          onPick={(c) => a.setLinksColor([link.id], c)} a={a} />
        <p className="mt-1 text-[11px] text-slate-400">{t("กด Shift แล้วคลิกสายอื่น = เปลี่ยนสีหลายเส้นพร้อมกัน", "Shift-click other cables to recolor several at once")}</p>
        <label className={labelCls}>{t("หมายเหตุ (ความยาว · เส้นทาง)", "Note (length · route)")}</label>
        <textarea rows={2} className={inputCls} disabled={dis} value={link.note ?? ""} onChange={(e) => a.patchLink(link.id, { note: e.target.value }, `lnote:${link.id}`)} />
        {editable ? (
          <button type="button" className={`${btn} mt-2`} onClick={() => a.patchLink(link.id, { from: link.to, to: link.from })}>
            <Icon value="i:arrows-exchange" size={14} /> {t("สลับต้นทาง/ปลายทาง", "Swap direction")}
          </button>
        ) : null}
      </Panel>
    );
  }

  if (bld) {
    const count = scene.devices.filter((d) => isLive(d) && d.building === bld.id).length;
    const floors = liveFloors(bld);
    const misplaced = misplacedInFloors(scene, bld.id);
    return (
      <Panel title={t("ตึก", "Building")} icon="i:building" onDelete={editable ? a.deleteSelected : undefined} t={t}>
        <label className={labelCls}>{t("ชื่อ (ไทย)", "Name (Thai)")}</label>
        <input className={inputCls} disabled={dis} value={bld.name} onChange={(e) => a.patchBuilding(bld.id, { name: e.target.value }, `bname:${bld.id}`)} />
        <label className={labelCls}>{t("ชื่ออังกฤษ", "English name")}</label>
        <input className={inputCls} disabled={dis} value={bld.name_en ?? ""} placeholder={bld.name} onChange={(e) => a.patchBuilding(bld.id, { name_en: e.target.value }, `bname_en:${bld.id}`)} />
        <div className="grid grid-cols-2 gap-2">
          <div><label className={labelCls}>{t("กว้าง", "Width")}</label>
            <input type="number" min={160} className={inputCls} disabled={dis} value={bld.w} onChange={(e) => a.patchBuilding(bld.id, { w: Math.max(160, Number(e.target.value) || 160) }, `bw:${bld.id}`)} /></div>
          <div><label className={labelCls}>{t("สูง", "Height")}</label>
            <input type="number" min={160} className={inputCls} disabled={dis} value={bld.h} onChange={(e) => a.patchBuilding(bld.id, { h: Math.max(160, Number(e.target.value) || 160) }, `bh:${bld.id}`)} /></div>
        </div>
        <div className="mt-2 text-[12px] text-slate-500">{t(`มีอุปกรณ์ ${count} ชิ้น · กดกรอบแล้วลากมุม/ขอบเพื่อย่อขยาย`, `${count} devices · select the frame and drag a corner or edge to resize`)}</div>

        <div className="mt-3 flex items-center text-[11px] font-medium text-slate-500">
          <span className="flex-1">{t("ชั้น (บนสุด → ล่างสุด)", "Floors (top → bottom)")}</span>
        </div>
        <ul className="mt-1 space-y-1.5">
          {floors.map((f, i) => {
            const n = scene.devices.filter((d) => isLive(d) && d.building === bld.id && d.floor === f.id).length;
            return (
              <li key={f.id} className="rounded-md border border-slate-200 p-1.5">
                <div className="flex items-center gap-1">
                  <input className={inputCls} disabled={dis} value={f.name} aria-label={t("ชื่อชั้น", "Floor name")} onChange={(e) => a.patchFloor(bld.id, f.id, { name: e.target.value }, `fname:${bld.id}:${f.id}`)} />
                  {editable ? (
                    <>
                      <button type="button" className="rounded p-0.5 text-slate-400 hover:bg-slate-100 disabled:opacity-30" disabled={i === 0} onClick={() => a.moveFloor(bld.id, i, -1)} title={t("ขึ้น", "Up")}><Icon value="i:chevron-up" size={14} /></button>
                      <button type="button" className="rounded p-0.5 text-slate-400 hover:bg-slate-100 disabled:opacity-30" disabled={i === floors.length - 1} onClick={() => a.moveFloor(bld.id, i, 1)} title={t("ลง", "Down")}><Icon value="i:chevron-down" size={14} /></button>
                      <button type="button" className="rounded p-0.5 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-30" disabled={n > 0 || floors.length < 2} onClick={() => a.removeFloor(bld.id, f.id)}
                        title={n > 0 ? t(`มีอุปกรณ์ ${n} ชิ้น — ย้ายออกก่อนลบชั้น`, `${n} devices — move them before deleting`) : floors.length < 2 ? t("ต้องมีอย่างน้อย 1 ชั้น", "Keep at least 1 floor") : t("ลบชั้น", "Delete floor")}><Icon value="i:trash" size={14} /></button>
                    </>
                  ) : null}
                </div>
                <div className="mt-1 flex items-center gap-1">
                  <input className={`${inputCls} text-[12px]`} disabled={dis} value={f.name_en ?? ""} placeholder={t("ชื่ออังกฤษ", "English name")} onChange={(e) => a.patchFloor(bld.id, f.id, { name_en: e.target.value }, `fname_en:${bld.id}:${f.id}`)} />
                  <span className="shrink-0 text-[11px] text-slate-400">{t(`${n} ชิ้น`, `${n}`)}</span>
                </div>
              </li>
            );
          })}
        </ul>
        {editable ? (
          <button type="button" className={`${btn} mt-2`} onClick={() => a.addFloor(bld.id)}><Icon value="i:plus" size={13} /> {t("เพิ่มชั้นบนสุด", "Add a top floor")}</button>
        ) : null}
        {editable && misplaced.length ? (
          <button type="button" className={`${btn} mt-2 w-full justify-center border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100`} onClick={() => a.arrangeFloors(bld.id)}>
            <Icon value="i:stack-2" size={14} /> {t(`จัดอุปกรณ์เข้าชั้น (${misplaced.length} ชิ้นอยู่ผิดชั้น)`, `Arrange into floors (${misplaced.length} misplaced)`)}
          </button>
        ) : null}
        <p className="mt-2 text-[11.5px] text-slate-500">{t("ลากเส้นประแบ่งชั้นบนผังเพื่อปรับความสูงชั้น · ลากอุปกรณ์ข้ามแถบ = เปลี่ยนชั้นให้เอง", "Drag the dashed floor line on the map to resize · drag a device across a band to change its floor")}</p>
      </Panel>
    );
  }

  return <Overview scene={scene} t={t} onPick={(id) => a.select({ kind: "device", id })} />;
}

/** เลือกสีสาย (ตัวเลือกสีกลาง) + ปุ่มกลับสีอัตโนมัติ + ตั้งความหมายของสี */
function CableColorEditor({ scene, t, dis, color, custom, auto, onPick, a }: {
  scene: NetScene; t: T; dis: boolean; color: string | null; custom: boolean; auto?: string; onPick: (c: string | null) => void; a: InspectorActions;
}) {
  const meaning = color ? (scene.cableColors ?? []).find((c) => c.color.toLowerCase() === color.toLowerCase()) : undefined;
  return (
    <div>
      <label className={labelCls}>{t("สีสาย", "Cable color")}{color ? null : <span className="ml-1 font-normal text-slate-400">{t("(หลายสี)", "(mixed)")}</span>}</label>
      <div className={dis ? "pointer-events-none opacity-60" : ""}>
        <ColorFamilyPicker set="general" value={color ? { color, th: cableColorLabel(scene, color, t) || color, en: "custom" } : null} allowClear={false}
          onChange={(v) => { if (v) onPick(v.color); }} ro={dis} />
      </div>
      {custom && !dis ? (
        <button type="button" className={`${btn} mt-1.5`} onClick={() => onPick(null)}>
          {auto ? <span className="inline-block h-[3px] w-4 rounded" style={{ background: auto }} /> : <Icon value="i:refresh" size={13} />}
          {t("ใช้สีอัตโนมัติ (ตามชุดเมช/ชนิดสาย)", "Use automatic color (mesh/cable type)")}
        </button>
      ) : null}
      {color ? (
        <>
          <label className={labelCls}>{t("สีนี้หมายถึง (โชว์ในคำอธิบายมุมผัง)", "This color means (shown in the map legend)")}</label>
          <input className={inputCls} disabled={dis} value={meaning?.label ?? ""} placeholder={t("เช่น สาย Cat6 ชั้น 1", "e.g. Cat6, floor 1")}
            onChange={(e) => a.setColorLabel(color, e.target.value, meaning?.label_en ?? "", `cmean:${color}`)} />
          <input className={`${inputCls} mt-1 text-[12px]`} disabled={dis} value={meaning?.label_en ?? ""} placeholder={t("ความหมาย (อังกฤษ)", "Meaning (English)")}
            onChange={(e) => a.setColorLabel(color, meaning?.label ?? "", e.target.value, `cmean_en:${color}`)} />
        </>
      ) : null}
    </div>
  );
}

function Panel({ title, icon, onDelete, t, children }: { title: string; icon: string; onDelete?: () => void; t: T; children: ReactNode }) {
  return (
    <div className="p-3">
      <div className="flex items-center gap-2">
        <Icon value={icon} size={18} />
        <div className="flex-1 text-[13px] font-semibold text-slate-800">{title}</div>
        {onDelete ? (
          <button type="button" onClick={onDelete} className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[12px] text-red-600 hover:bg-red-50" title={t("ลบ (ไปถังขยะ · กด Delete)", "Delete (to trash · Delete key)")}>
            <Icon value="i:trash" size={14} /> {t("ลบ", "Delete")}
          </button>
        ) : null}
      </div>
      {children}
    </div>
  );
}

function Overview({ scene, t, onPick }: { scene: NetScene; t: T; onPick: (id: string) => void }) {
  const alerts = portAlerts(scene);
  const live = scene.devices.filter(isLive);
  const byId = new Map(scene.devices.map((d) => [d.id, d]));
  const broken = live.filter((d) => d.status === "broken");
  const risers = liveLinks(scene).filter((l) => isRiser(scene, l));
  return (
    <div className="space-y-3 p-3 text-[12.5px]">
      <div className="grid grid-cols-2 gap-2">
        <Stat label={t("อุปกรณ์", "Devices")} value={live.length} />
        <Stat label={t("สาย", "Cables")} value={liveLinks(scene).length} />
      </div>
      <div>
        <div className="text-[11px] font-medium text-slate-500">{t("เมช", "Mesh")}</div>
        <div className="mt-1 space-y-1">
          {meshSummary(scene).map((m) => (
            <div key={m.key} className="flex items-center gap-2">
              <span className="h-3 w-3 rounded-sm" style={{ background: m.color }} />
              <span className="flex-1">{t(`ชุด ${m.key}`, `Set ${m.key}`)}</span>
              <span className="text-slate-600">{t(`${m.total} ตัว`, `${m.total} units`)}{m.spare ? t(` (สำรอง ${m.spare})`, ` (${m.spare} spare)`) : ""}</span>
            </div>
          ))}
        </div>
      </div>
      <div>
        <div className="text-[11px] font-medium text-slate-500">{t("ช่องสวิตช์", "Switch ports")}</div>
        {alerts.length ? (
          <ul className="mt-1 space-y-1">
            {alerts.map((al) => (
              <li key={al.id}>
                <button type="button" onClick={() => onPick(al.id)} className={`flex w-full items-center gap-1 rounded-md px-2 py-1 text-left ${al.level === "near" ? "bg-amber-50 text-amber-800" : "bg-red-50 text-red-700"}`}>
                  <Icon value="i:alert-triangle" size={13} />
                  <span className="flex-1 truncate">{devName(t, byId.get(al.id))}</span>
                  <b>{al.used}/{al.total}</b>
                </button>
              </li>
            ))}
          </ul>
        ) : <div className="mt-1 text-slate-500">{t("ไม่มีสวิตช์ที่เต็ม", "No full switches")}</div>}
      </div>
      {risers.length ? (
        <div>
          <div className="text-[11px] font-medium text-slate-500">{t(`สายขึ้นชั้น ${risers.length} เส้น (ไว้คิดสายที่ต้องซื้อ)`, `${risers.length} floor-to-floor cables (for buying cable)`)}</div>
          <ul className="mt-1 space-y-0.5">
            {risers.map((l) => <li key={l.id} className="truncate text-[12px] text-violet-700">↕ {devName(t, byId.get(l.from))} → {devName(t, byId.get(l.to))}</li>)}
          </ul>
        </div>
      ) : null}
      {broken.length ? (
        <div>
          <div className="text-[11px] font-medium text-slate-500">{t("อุปกรณ์เสีย", "Broken devices")}</div>
          {broken.map((d) => <button key={d.id} type="button" onClick={() => onPick(d.id)} className="block text-red-700 hover:underline">{devName(t, d)}</button>)}
        </div>
      ) : null}
      <p className="text-[11.5px] leading-relaxed text-slate-500">
        {t("กดอุปกรณ์เพื่อแก้และดูเส้นทางถึงอินเทอร์เน็ต · ลากจุดสีฟ้าใต้กล่องไปอีกกล่อง = ต่อสาย · ลากกรอบตึก = ย้ายทั้งตึก · กดลูกกลิ้งค้างแล้วลาก = เลื่อนผัง · Ctrl + ลูกกลิ้ง = ซูม",
          "Tap a device to edit it and see its path to the internet · drag the blue dot under a box to another box to connect · drag a building frame to move it · hold the wheel button and drag to pan · Ctrl + wheel to zoom")}
      </p>
    </div>
  );
}
const Stat = ({ label, value }: { label: string; value: number }) => (
  <div className="rounded-md bg-slate-50 px-2 py-1.5"><div className="text-[11px] text-slate-500">{label}</div><div className="text-[18px] font-semibold text-slate-800">{value}</div></div>
);

// ─── ป๊อปชนิดอุปกรณ์ (เพิ่ม/แก้ · ไอคอนจากระบบไอคอนกลาง รวมไอคอนขยับ) ─────────
export function TypeModal({ open, initial, t, onClose, onSave, onDelete }: {
  open: boolean; initial: NetDeviceType | null; t: T;
  onClose: () => void; onSave: (ty: NetDeviceType) => void; onDelete?: (key: string) => void;
}) {
  const [label, setLabel] = useState(initial?.label ?? "");
  const [labelEn, setLabelEn] = useState(initial?.label_en ?? "");
  const [icon, setIcon] = useState(initial?.icon ?? "i:box");
  const [ports, setPorts] = useState(initial?.ports ?? 0);
  const [wifi, setWifi] = useState(!!initial?.wifi);
  const [err, setErr] = useState("");
  const dirty = label !== (initial?.label ?? "") || labelEn !== (initial?.label_en ?? "") || icon !== (initial?.icon ?? "i:box") || ports !== (initial?.ports ?? 0) || wifi !== !!initial?.wifi;
  const save = () => {
    if (!label.trim()) { setErr(t("ใส่ชื่อชนิดก่อน", "Enter a type name")); return; }
    onSave({ key: initial?.key ?? `c-${Date.now().toString(36)}`, label: label.trim(), label_en: labelEn.trim() || undefined, icon: icon || "i:box", ...(ports > 0 ? { ports } : {}), ...(wifi ? { wifi: true } : {}) });
  };
  return (
    <ERPModal open={open} onClose={onClose} title={initial ? t("แก้ชนิดอุปกรณ์", "Edit device type") : t("ชนิดอุปกรณ์ใหม่", "New device type")} size="sm" hasUnsavedChanges={dirty}
      footer={
        <div className="flex w-full items-center gap-2">
          {initial && onDelete ? <button type="button" className="mr-auto text-[13px] text-red-600 hover:underline" onClick={() => onDelete(initial.key)}>{t("ลบชนิดนี้", "Delete type")}</button> : <span className="mr-auto" />}
          <button type="button" className={btn} onClick={onClose}>{t("ยกเลิก", "Cancel")}</button>
          <SaveButton onSave={save} />
        </div>
      }>
      <div className="space-y-1">
        <label className={labelCls}>{t("ไอคอน (เลือกจากคลังไอคอนกลาง รวมไอคอนขยับ)", "Icon (central icon library, incl. animated)")}</label>
        <IconField value={icon} onChange={setIcon} suggestFrom={label} undo={false} />
        <label className={labelCls}>{t("ชื่อชนิด (ไทย)", "Type name (Thai)")}</label>
        <input className={inputCls} value={label} onChange={(e) => { setLabel(e.target.value); setErr(""); }} placeholder={t("เช่น กล้องวงจรปิด IP", "e.g. IP camera")} />
        {err ? <p className="text-[12px] text-red-600">{err}</p> : null}
        <label className={labelCls}>{t("ชื่ออังกฤษ", "English name")}</label>
        <input className={inputCls} value={labelEn} onChange={(e) => setLabelEn(e.target.value)} />
        <label className={labelCls}>{t("จำนวนช่องแลนตั้งต้น (0 = ไม่นับ)", "Default LAN ports (0 = don't count)")}</label>
        <input type="number" min={0} max={96} className={inputCls} value={ports} onChange={(e) => setPorts(Math.max(0, Math.min(96, Number(e.target.value) || 0)))} />
        <label className="mt-2 flex items-center gap-2 text-[13px] text-slate-700">
          <input type="checkbox" checked={wifi} onChange={(e) => setWifi(e.target.checked)} /> <Icon value="i:wifi" size={14} /> {t("รองรับไวไฟ (ตั้งต้นของชนิดนี้)", "Wi-Fi capable (default for this type)")}
        </label>
      </div>
    </ERPModal>
  );
}

// ─── ป๊อปแก้รายการ (ของที่ต้องเตรียม / ขั้นตั้งค่า) ───────────────────────────
export function CheckModal({ open, initial, group, t, onClose, onSave }: {
  open: boolean; initial: NetCheckItem | null; group: NetCheckItem["group"]; t: T;
  onClose: () => void; onSave: (c: NetCheckItem) => void;
}) {
  const [text, setText] = useState(initial?.text ?? "");
  const [textEn, setTextEn] = useState(initial?.text_en ?? "");
  const [detail, setDetail] = useState(initial?.detail ?? "");
  const [detailEn, setDetailEn] = useState(initial?.detail_en ?? "");
  const [err, setErr] = useState("");
  const dirty = text !== (initial?.text ?? "") || textEn !== (initial?.text_en ?? "") || detail !== (initial?.detail ?? "") || detailEn !== (initial?.detail_en ?? "");
  const secret = looksLikeSecret(`${text} ${detail}`);
  const save = () => {
    if (!text.trim()) { setErr(t("ใส่ข้อความก่อน", "Enter the text")); return; }
    onSave({ id: initial?.id ?? `c${Date.now().toString(36)}`, group: initial?.group ?? group, text: text.trim(), text_en: textEn.trim() || undefined, detail: detail.trim() || undefined, detail_en: detailEn.trim() || undefined, done: initial?.done ?? false });
  };
  return (
    <ERPModal open={open} onClose={onClose} title={initial ? t("แก้รายการ", "Edit item") : t("เพิ่มรายการ", "Add item")} size="md" hasUnsavedChanges={dirty}
      footer={<div className="flex w-full justify-end gap-2"><button type="button" className={btn} onClick={onClose}>{t("ยกเลิก", "Cancel")}</button><SaveButton onSave={save} /></div>}>
      <label className={labelCls}>{t("ข้อความ (ไทย)", "Text (Thai)")}</label>
      <input className={inputCls} value={text} onChange={(e) => { setText(e.target.value); setErr(""); }} />
      {err ? <p className="text-[12px] text-red-600">{err}</p> : null}
      <label className={labelCls}>{t("ข้อความอังกฤษ", "English text")}</label>
      <input className={inputCls} value={textEn} onChange={(e) => setTextEn(e.target.value)} />
      <label className={labelCls}>{t("รายละเอียด (ไทย · ไม่บังคับ)", "Details (Thai · optional)")}</label>
      <textarea rows={3} className={inputCls} value={detail} onChange={(e) => setDetail(e.target.value)} />
      <label className={labelCls}>{t("รายละเอียดอังกฤษ", "English details")}</label>
      <textarea rows={3} className={inputCls} value={detailEn} onChange={(e) => setDetailEn(e.target.value)} />
      {secret ? <p className="mt-1 text-[12px] text-amber-700">{t("ดูเหมือนมีรหัสผ่าน — ไม่ควรเก็บรหัสในระบบนี้", "Looks like a password — don't store passwords here")}</p> : null}
    </ERPModal>
  );
}

// ─── แท็บล่าง ──────────────────────────────────────────────────────────
export type BottomActions = {
  select: (s: NmSelection) => void;
  toggleCheck: (id: string) => void;
  editCheck: (c: NetCheckItem | null, group: NetCheckItem["group"]) => void;
  deleteCheck: (id: string) => void;
  moveCheck: (id: string, dir: -1 | 1) => void;
  restore: (kind: "device" | "link" | "building" | "type" | "check", id: string) => void;
  purge: (kind: "device" | "link" | "building" | "type" | "check", id: string) => void;
};

export function DeviceTable({ scene, t, building, floor, selected, onPick }: { scene: NetScene; t: T; building: string | null; floor: string | null; selected: NmSelection; onPick: (id: string) => void }) {
  const byId = new Map(scene.devices.map((d) => [d.id, d]));
  const rows = scene.devices.filter((d) => isLive(d) && (!building || d.building === building) && (!building || !floor || d.floor === floor));
  const links = liveLinks(scene).filter((l) => !isPowerLink(l));
  const bOf = (id: string) => scene.buildings.find((b) => b.id === id);
  const cols: MiniColumn<NetDevice>[] = [
    { key: "name", header: t("อุปกรณ์", "Device"), width: "1.6fr", cell: (d) => <span className="inline-flex items-center gap-1.5"><Icon value={typeOf(scene, d.type).icon} size={15} />{devName(t, d)}</span>, sortValue: (d) => devName(t, d), exportValue: (d) => devName(t, d) },
    { key: "type", header: t("ชนิด", "Type"), width: "1fr", cell: (d) => { const ty = typeOf(scene, d.type); return t(ty.label, ty.label_en || ty.label); }, sortValue: (d) => typeOf(scene, d.type).label },
    { key: "building", header: t("ตึก", "Building"), width: "1fr", cell: (d) => bName(t, bOf(d.building)), sortValue: (d) => bOf(d.building)?.name ?? "" },
    { key: "floor", header: t("ชั้น", "Floor"), width: "5rem", cell: (d) => floorLabel(scene, d, t), sortValue: (d) => d.floor ?? "", exportValue: (d) => floorLabel(scene, d, t) },
    { key: "wifi", header: t("ไวไฟ", "Wi-Fi"), width: "3.5rem", align: "center", cell: (d) => (supportsWifi(scene, d) ? <Icon value="i:wifi" size={14} /> : ""), sortValue: (d) => (supportsWifi(scene, d) ? 1 : 0), exportValue: (d) => (supportsWifi(scene, d) ? t("ได้", "Yes") : "") },
    { key: "mesh", header: t("เมช", "Mesh"), width: "4rem", cell: (d) => d.mesh ?? "", sortValue: (d) => d.mesh ?? "" },
    { key: "up", header: t("ต่อกับ", "Connected to"), width: "1.4fr", cell: (d) => links.filter((l) => l.to === d.id).map((l) => devName(t, byId.get(l.from))).join(", "), exportValue: (d) => links.filter((l) => l.to === d.id).map((l) => devName(t, byId.get(l.from))).join(", ") },
    { key: "ports", header: t("ช่อง", "Ports"), width: "4.5rem", align: "center", cell: (d) => (d.ports ? <span className={portsUsed(scene, d.id) >= d.ports ? "font-semibold text-red-600" : ""}>{portsUsed(scene, d.id)}/{d.ports}</span> : ""), sortValue: (d) => (d.ports ? portsUsed(scene, d.id) / d.ports : -1), exportValue: (d) => (d.ports ? `${portsUsed(scene, d.id)}/${d.ports}` : "") },
    { key: "status", header: t("สถานะ", "Status"), width: "5rem", cell: (d) => { const m = NET_STATUS_META[d.status ?? "active"]; return <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ background: m.color }} />{t(m.label, m.label_en)}</span>; }, sortValue: (d) => d.status ?? "active", exportValue: (d) => t(NET_STATUS_META[d.status ?? "active"].label, NET_STATUS_META[d.status ?? "active"].label_en) },
    { key: "note", header: t("หมายเหตุ", "Note"), width: "1.6fr", cell: (d) => <span className="text-slate-600">{d.note ?? ""}</span>, exportValue: (d) => d.note ?? "" },
  ];
  return (
    <MiniTable rows={rows} columns={cols} rowKey={(d) => d.id} dense resizable
      searchText={(d) => `${d.name} ${d.name_en ?? ""} ${d.note ?? ""} ${d.type}`}
      groupBy={(d) => `${bName(t, bOf(d.building))}${floorLabel(scene, d, t) ? ` · ${floorLabel(scene, d, t)}` : ""}`} defaultGrouped
      onRowClick={(d) => onPick(d.id)} activeRow={(d) => selected?.kind === "device" && selected.id === d.id}
      exportOpts={{ filename: t("ผังอินเทอร์เน็ต-อุปกรณ์", "network-map-devices"), entityType: "network_map" }}
      maxHeightClass="max-h-[360px]" emptyText={t("ยังไม่มีอุปกรณ์", "No devices yet")} />
  );
}

/** ตารางสาย — ไว้เทียบสีกับสายจริง · กดแถว = เลือกสายบนผัง */
export function CableTable({ scene, t, building, floor, selected, onPick }: { scene: NetScene; t: T; building: string | null; floor: string | null; selected: NmSelection; onPick: (id: string) => void }) {
  const byId = new Map(scene.devices.map((d) => [d.id, d]));
  const inScope = (id: string) => { const d = byId.get(id); return !!d && (!building || d.building === building) && (!building || !floor || d.floor === floor); };
  const rows = liveLinks(scene).filter((l) => inScope(l.from) || inScope(l.to));
  const kindLabel = (l: NetLink) => { const m = NET_LINK_KIND_META[l.kind ?? "lan"]; return t(m.label, m.label_en); };
  const colorText = (l: NetLink) => { const c = linkColor(scene, l); return cableColorLabel(scene, c, t) || (l.color ? c : t("อัตโนมัติ", "Auto")); };
  const cols: MiniColumn<NetLink>[] = [
    { key: "from", header: t("ต้นทาง", "From"), width: "1.3fr", cell: (l) => devName(t, byId.get(l.from)), sortValue: (l) => devName(t, byId.get(l.from)), exportValue: (l) => devName(t, byId.get(l.from)) },
    { key: "to", header: t("ปลายทาง", "To"), width: "1.3fr", cell: (l) => devName(t, byId.get(l.to)), sortValue: (l) => devName(t, byId.get(l.to)), exportValue: (l) => devName(t, byId.get(l.to)) },
    { key: "kind", header: t("ชนิดสาย", "Type"), width: "1fr", cell: kindLabel, sortValue: (l) => l.kind ?? "lan", exportValue: kindLabel },
    { key: "color", header: t("สีสาย", "Color"), width: "1.3fr", cell: (l) => <span className="inline-flex items-center gap-1.5"><span className="inline-block h-[4px] w-6 shrink-0 rounded" style={{ background: linkColor(scene, l) }} />{colorText(l)}</span>, sortValue: (l) => linkColor(scene, l), exportValue: (l) => `${linkColor(scene, l)} ${colorText(l)}` },
    { key: "riser", header: t("ขึ้นชั้น", "Riser"), width: "4rem", align: "center", cell: (l) => (isRiser(scene, l) ? "↕" : ""), sortValue: (l) => (isRiser(scene, l) ? 1 : 0), exportValue: (l) => (isRiser(scene, l) ? t("ใช่", "Yes") : "") },
    { key: "note", header: t("หมายเหตุ", "Note"), width: "1.6fr", cell: (l) => <span className="text-slate-600">{l.note ?? ""}</span>, exportValue: (l) => l.note ?? "" },
  ];
  return (
    <MiniTable rows={rows} columns={cols} rowKey={(l) => l.id} dense resizable
      searchText={(l) => `${devName(t, byId.get(l.from))} ${devName(t, byId.get(l.to))} ${l.note ?? ""} ${colorText(l)}`}
      onRowClick={(l) => onPick(l.id)} activeRow={(l) => selected?.kind === "link" && (selected.id === l.id || !!selected.ids?.includes(l.id))}
      exportOpts={{ filename: t("ผังอินเทอร์เน็ต-สาย", "network-map-cables"), entityType: "network_map" }}
      maxHeightClass="max-h-[360px]" emptyText={t("ยังไม่มีสาย", "No cables yet")} />
  );
}

export function Checklist({ scene, t, editable, groups, numbered, a }: {
  scene: NetScene; t: T; editable: boolean; groups: { key: NetCheckItem["group"]; title: string }[]; numbered?: boolean; a: BottomActions;
}) {
  return (
    <div className={`grid gap-3 ${groups.length > 1 ? "md:grid-cols-3" : ""}`}>
      {groups.map((g) => {
        const items = scene.checklist.filter((c) => isLive(c) && c.group === g.key);
        const done = items.filter((c) => c.done).length;
        return (
          <section key={g.key} className="rounded-lg border border-slate-200 bg-white p-3">
            <div className="flex items-center gap-2">
              <h3 className="flex-1 text-[13px] font-semibold text-slate-800">{g.title}</h3>
              <span className="text-[11px] text-slate-500">{done}/{items.length}</span>
            </div>
            <div className="mt-1 h-1 overflow-hidden rounded bg-slate-100"><div className="h-full bg-emerald-500 transition-all" style={{ width: `${items.length ? (done / items.length) * 100 : 0}%` }} /></div>
            <ol className={`mt-2 space-y-1.5 ${numbered ? "list-decimal pl-5" : ""}`}>
              {items.map((c, i) => (
                <li key={c.id} className="group text-[12.5px]">
                  <div className="flex items-start gap-2">
                    <input type="checkbox" className="mt-1" checked={!!c.done} disabled={!editable} onChange={() => a.toggleCheck(c.id)} aria-label={t(c.text, c.text_en || c.text)} />
                    <div className="min-w-0 flex-1">
                      <div className={c.done ? "text-slate-400 line-through" : "font-medium text-slate-800"}>{t(c.text, c.text_en || c.text)}</div>
                      {c.detail ? <div className="mt-0.5 whitespace-pre-line text-[12px] leading-relaxed text-slate-500">{t(c.detail, c.detail_en || c.detail)}</div> : null}
                    </div>
                    {editable ? (
                      <span className="flex shrink-0 gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                        <button type="button" className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30" disabled={i === 0} onClick={() => a.moveCheck(c.id, -1)} title={t("ขึ้น", "Up")}><Icon value="i:chevron-up" size={13} /></button>
                        <button type="button" className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30" disabled={i === items.length - 1} onClick={() => a.moveCheck(c.id, 1)} title={t("ลง", "Down")}><Icon value="i:chevron-down" size={13} /></button>
                        <button type="button" className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" onClick={() => a.editCheck(c, g.key)} title={t("แก้", "Edit")}><Icon value="i:pencil" size={13} /></button>
                        <button type="button" className="rounded p-0.5 text-slate-400 hover:bg-red-50 hover:text-red-600" onClick={() => a.deleteCheck(c.id)} title={t("ลบ", "Delete")}><Icon value="i:trash" size={13} /></button>
                      </span>
                    ) : null}
                  </div>
                </li>
              ))}
            </ol>
            {editable ? (
              <button type="button" className={`${btn} mt-2`} onClick={() => a.editCheck(null, g.key)}><Icon value="i:plus" size={13} /> {t("เพิ่ม", "Add")}</button>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}

export function Trash({ scene, t, editable, a }: { scene: NetScene; t: T; editable: boolean; a: BottomActions }) {
  const byId = new Map(scene.devices.map((d) => [d.id, d]));
  type Row = { kind: "device" | "link" | "building" | "type" | "check"; id: string; label: string; what: string; at: string };
  const rows: Row[] = [
    ...scene.devices.filter((d) => d.deleted_at).map((d) => ({ kind: "device" as const, id: d.id, label: devName(t, d), what: t("อุปกรณ์", "Device"), at: d.deleted_at as string })),
    ...scene.links.filter((l) => l.deleted_at && !byId.get(l.from)?.deleted_at && !byId.get(l.to)?.deleted_at).map((l) => ({ kind: "link" as const, id: l.id, label: `${devName(t, byId.get(l.from))} → ${devName(t, byId.get(l.to))}`, what: t("สาย", "Cable"), at: l.deleted_at as string })),
    ...scene.buildings.filter((b) => b.deleted_at).map((b) => ({ kind: "building" as const, id: b.id, label: bName(t, b), what: t("ตึก", "Building"), at: b.deleted_at as string })),
    ...scene.types.filter((x) => x.deleted_at).map((x) => ({ kind: "type" as const, id: x.key, label: t(x.label, x.label_en || x.label), what: t("ชนิดอุปกรณ์", "Device type"), at: x.deleted_at as string })),
    ...scene.checklist.filter((c) => c.deleted_at).map((c) => ({ kind: "check" as const, id: c.id, label: t(c.text, c.text_en || c.text), what: t("รายการ", "Item"), at: c.deleted_at as string })),
  ].sort((x, y) => y.at.localeCompare(x.at));
  if (!rows.length) return <div className="py-8 text-center text-[13px] text-slate-500">{t("ถังขยะว่าง — ของที่ลบจะมาอยู่ที่นี่ กู้คืนได้", "Trash is empty — deleted things land here and can be restored")}</div>;
  return (
    <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
      {rows.map((r) => (
        <li key={`${r.kind}:${r.id}`} className="flex items-center gap-2 px-3 py-2 text-[12.5px]">
          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">{r.what}</span>
          <span className="min-w-0 flex-1 truncate">{r.label}</span>
          <span className="hidden text-[11px] text-slate-400 sm:inline">{new Date(r.at).toLocaleString()}</span>
          {editable ? (
            <>
              <button type="button" className={btn} onClick={() => a.restore(r.kind, r.id)}><Icon value="i:arrow-back-up" size={13} /> {t("กู้คืน", "Restore")}</button>
              <button type="button" className="rounded-md px-2 py-1 text-[12px] text-red-600 hover:bg-red-50" onClick={() => a.purge(r.kind, r.id)}>{t("ลบถาวร", "Delete forever")}</button>
            </>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
