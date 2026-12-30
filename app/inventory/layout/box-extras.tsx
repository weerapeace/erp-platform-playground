"use client";
/**
 * จัดผัง: ของเสริมกล่อง (2026-12-17 · เจ้าของเลือก ข้อ 7 + 10)
 *   BoxTypesCard = สีกล่องตามประเภทของ — ชื่อ + สี + คำจับคู่ (ขึ้นต้นรหัส / มีในชื่อ) · บนสุดชนะ · ย้อนได้จากแจ้งผล
 *   HoverTip     = ป้ายลอยตอนชี้เมาส์ที่กล่อง/ช่อง/ม้วน (ข้อ 5)
 *   BoxPhotos    = รูปของในกล่อง — ของกลาง ImageManager (entity wh_box) · โหลดเมื่อเปิดดูเท่านั้น
 */
import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { ColorFamilyPicker } from "@/components/color-picker/family-picker";
import { boxTypeOf, BOX_TYPES_MAX, type WhBoxType } from "@/lib/warehouse-box-types";
import type { WhBox } from "@/lib/warehouse-layout";
import { hoverInfo } from "@/lib/warehouse-hover";

// ของกลางจัดการรูป (หนัก) — โหลดตอนกดเปิดส่วนรูปเท่านั้น
const ImageManager = dynamic(() => import("@/components/image-manager").then((m) => m.ImageManager), { ssr: false });

const card = "rounded-xl border border-slate-200 bg-white p-3";
const btn = "inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-40";
const input = "h-8 w-full min-w-0 rounded-lg border border-slate-200 px-2 text-sm focus:border-blue-400 focus:outline-none";

export type BoxTypesApi = { saveBoxTypes: (next: WhBoxType[], label: string) => void };

/** ช่องพิมพ์ที่บันทึกตอนออกจากช่อง/Enter (ไม่ยิงทุกตัวอักษร) */
function CommitInput({ value, onCommit, placeholder, ariaLabel }: { value: string; onCommit: (v: string) => void; placeholder?: string; ariaLabel: string }) {
  return (
    <input key={value} className={input} defaultValue={value} placeholder={placeholder} aria-label={ariaLabel} maxLength={200}
      onBlur={(e) => { const v = e.target.value.trim(); if (v !== value) onCommit(v); }}
      onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
  );
}

export function BoxTypesCard({ types, boxes, api }: { types: WhBoxType[]; boxes: WhBox[]; api: BoxTypesApi }) {
  const t = useT();
  const [pick, setPick] = useState<string | null>(null);   // id ประเภทที่กำลังเลือกสี
  const name = (x: WhBoxType) => t(x.th, x.en || x.th);
  const count = (x: WhBoxType) => boxes.filter((b) => !b.color && boxTypeOf(b.contents, types)?.id === x.id).length;
  const set = (id: string, patch: Partial<WhBoxType>, label: string) => api.saveBoxTypes(types.map((x) => (x.id === id ? { ...x, ...patch } : x)), label);
  const add = () => {
    const n = types.length + 1;
    let id = `t${Date.now().toString(36)}`;
    while (types.some((x) => x.id === id)) id += "x";
    api.saveBoxTypes([...types, { id, th: t(`ประเภท ${n}`, `Type ${n}`), en: null, color: "#378ADD", match: [] }], t("เพิ่มประเภทกล่อง", "Added a box type"));
  };
  const move = (i: number, d: -1 | 1) => {
    const j = i + d; if (j < 0 || j >= types.length) return;
    const next = [...types]; [next[i], next[j]] = [next[j], next[i]];
    api.saveBoxTypes(next, t("เลื่อนลำดับประเภทกล่อง", "Reordered box types"));
  };
  return (
    <div className={card}>
      <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-800"><Icon name="box" size={14} />{t("สีกล่องตามประเภทของ", "Box colour by goods type")}</div>
      <p className="mb-2 mt-0.5 text-xs text-slate-500">
        {t("ดูจากของรายการแรกในกล่อง · คำจับคู่ = ขึ้นต้นรหัส หรือ มีในชื่อ (คั่นด้วย ,) · ตรงหลายประเภท = บนสุดชนะ · กล่องที่ตั้งสีเองไม่เปลี่ยน",
          "Uses the first item in the box · match words = code starts with, or name contains (comma-separated) · first match wins · boxes with their own colour keep it")}
      </p>
      <div className="space-y-2">
        {types.map((x, i) => (
          <div key={x.id} className="rounded-lg border border-slate-200 p-2">
            <div className="flex items-center gap-1.5">
              <button type="button" className="h-7 w-7 shrink-0 rounded-md border border-black/10" style={{ background: x.color }} onClick={() => setPick(pick === x.id ? null : x.id)}
                aria-label={t("เปลี่ยนสี", "Change colour")} title={t("เปลี่ยนสี", "Change colour")} />
              <CommitInput value={x.th} ariaLabel={t("ชื่อประเภท (ไทย)", "Type name (Thai)")} onCommit={(v) => v && set(x.id, { th: v }, t("แก้ชื่อประเภทกล่อง", "Renamed a box type"))} />
              <span className="shrink-0 text-[11px] text-slate-400" title={t("กล่องที่ได้สีนี้", "Boxes using this colour")}>{count(x)}</span>
              <button type="button" className="shrink-0 text-slate-400 hover:text-slate-700 disabled:opacity-30" disabled={i === 0} onClick={() => move(i, -1)} aria-label={t("เลื่อนขึ้น", "Move up")}><Icon name="chevron-up" size={14} /></button>
              <button type="button" className="shrink-0 text-slate-400 hover:text-red-600" onClick={() => api.saveBoxTypes(types.filter((v) => v.id !== x.id), t(`ลบประเภท "${x.th}"`, `Removed type "${x.en || x.th}"`))} aria-label={t("ลบประเภทนี้", "Remove this type")}><Icon name="x" size={14} /></button>
            </div>
            {pick === x.id && <div className="mt-1.5"><ColorFamilyPicker set="general" value={null} allowClear={false} onChange={(v) => { if (v) { set(x.id, { color: v.color.toUpperCase() }, t("เปลี่ยนสีประเภทกล่อง", "Changed a box type colour")); setPick(null); } }} /></div>}
            <div className="mt-1.5 grid grid-cols-2 gap-1.5">
              <CommitInput value={x.en ?? ""} placeholder={t("ชื่ออังกฤษ", "English name")} ariaLabel={t("ชื่อประเภท (อังกฤษ)", "Type name (English)")} onCommit={(v) => set(x.id, { en: v || null }, t("แก้ชื่ออังกฤษประเภทกล่อง", "Renamed a box type"))} />
              <CommitInput value={x.match.join(", ")} placeholder={t("คำจับคู่ เช่น ZP, ผ้า", "Match words e.g. ZP, fabric")} ariaLabel={t("คำจับคู่", "Match words")}
                onCommit={(v) => set(x.id, { match: v.split(",").map((m) => m.trim()).filter(Boolean) }, t("แก้คำจับคู่ประเภทกล่อง", "Changed box type match words"))} />
            </div>
          </div>
        ))}
        {!types.length && <div className="text-xs text-slate-500">{t("ยังไม่มีประเภท — กล่องใช้สีอัตโนมัติตามรุ่นสินค้า", "No types yet — boxes are coloured automatically by product")}</div>}
        <button type="button" className={`${btn} w-full`} disabled={types.length >= BOX_TYPES_MAX} onClick={add}><Icon name="plus" size={13} />{t("เพิ่มประเภท", "Add a type")}</button>
      </div>
      {types.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5">{types.map((x) => <span key={x.id} className="inline-flex items-center gap-1 text-[11px] text-slate-600"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: x.color }} />{name(x)}</span>)}</div>}
    </div>
  );
}

/** รูปของในกล่อง (ข้อ 10) — กดเปิดแล้วค่อยโหลดของกลางจัดการรูป · ลบรูป = ของกลางเก็บประวัติ/ยืนยันเอง */
export function BoxPhotos({ boxId, readonly = false, actor }: { boxId: string; readonly?: boolean; actor?: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-2">
      <button type="button" className={`${btn} w-full justify-between`} onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="inline-flex items-center gap-1.5"><Icon name="photo" size={14} />{t("รูปของในกล่อง", "Photos of what's inside")}</span>
        <Icon name={open ? "chevron-up" : "chevron-down"} size={14} />
      </button>
      {open && (
        <div className="mt-2">
          <ImageManager key={boxId} entityType="wh_box" entityId={boxId} imageOnly readonly={readonly} actor={actor} maxItems={12}
            description={t("ถ่าย/ลากรูปของในกล่องมาวาง — คนนับ/คนหยิบจะเห็นว่าข้างในมีอะไรโดยไม่ต้องเปิด", "Snap or drop photos of the contents — counters and pickers can see inside without opening it")} />
        </div>
      )}
    </div>
  );
}

/**
 * ป้ายลอยตอนชี้เมาส์ที่กล่อง/ช่อง/ม้วน (ข้อ 5) — เก็บสถานะเอง ไม่ให้หน้าผังทั้งหน้าวาดใหม่ทุกครั้งที่ขยับเมาส์
 * ผู้เรียก: <HoverTip bind={ref} src={...} /> แล้วส่ง onHover={(p, x, y) => ref.current?.(p, x, y)} ให้ Warehouse3D
 */
export type HoverBind = { current: ((pick: string | null, x: number, y: number) => void) | null };
export function HoverTip({ bind, src }: { bind: HoverBind; src: Parameters<typeof hoverInfo>[1] }) {
  const t = useT();
  const [at, setAt] = useState<{ pick: string; x: number; y: number } | null>(null);
  useEffect(() => {
    bind.current = (pick, x, y) => setAt((cur) => (!pick ? null : cur && cur.pick === pick && Math.abs(cur.x - x) < 4 && Math.abs(cur.y - y) < 4 ? cur : { pick, x, y }));
    return () => { bind.current = null; };
  }, [bind]);
  const info = useMemo(() => (at ? hoverInfo(at.pick, src, t) : null), [at, src, t]);
  if (!at || !info) return null;
  const vw = typeof window !== "undefined" ? window.innerWidth : 1200;
  const left = at.x + 260 > vw ? at.x - 256 : at.x + 14;
  return (
    <div role="tooltip" className="pointer-events-none fixed z-[60] max-w-[240px] rounded-lg border border-slate-200 bg-white/95 px-2.5 py-1.5 text-xs shadow-lg backdrop-blur"
      style={{ left, top: at.y + 16 }}>
      <div className="font-semibold text-slate-800">{info.title}</div>
      {info.lines.map((s, i) => <div key={i} className={`truncate ${info.tone === "low" && i === 0 ? "text-amber-700" : "text-slate-600"}`}>{s}</div>)}
      {info.more > 0 && <div className="text-slate-400">{t(`อีก ${info.more} รายการ`, `${info.more} more`)}</div>}
      {!info.quiet && <div className="mt-0.5 text-[10px] text-slate-400">{t("คลิกเพื่อดูรายละเอียด", "Click for details")}</div>}
    </div>
  );
}
