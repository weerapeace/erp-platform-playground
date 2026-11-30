"use client";
/**
 * ✂️ รูปกระเป๋าแต่ละด้าน + หมุดชี้ชิ้น (หน้าแบบตัด · เพิ่ม 2026-11-30 — ภาพสรุปให้ AI รู้ว่าชิ้นไหนอยู่ตรงไหนของกระเป๋า)
 *   แท็บด้าน (หน้า/หลัง/ข้าง/…) · เพิ่มด้าน = อัปรูป แล้วตั้งชื่อ · เปลี่ยนรูป/ชื่อ · ลบด้าน (ย้อนกลับได้ผ่านประวัติของหน้า)
 *   ปักหมุด: เลือกชิ้น แล้วกดบนรูปตรงที่ชิ้นนั้นอยู่ (กดซ้ำ = ย้าย) · กดหมุด = เลือกชิ้นนั้น · × ที่ชิป = เอาหมุดออก
 *   หมุดผูกกับชิ้นของไซส์ที่เปิดอยู่ (เก็บชื่อ+ส่วนไว้ ไซส์อื่นชื่อเดียวกันใช้ร่วม — lib/fabric-lay resolvePins)
 */
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { MAX_VIEWS, VIEW_LABELS, newId, resolvePins, type BagView, type LayPiece } from "@/lib/fabric-lay";
import type { AskSpec } from "./ask-modal";
import { bagImgUrl } from "./shared";

export function BagViewsEditor({ views, pieces, ro, onChange, upload, ask, onToast }: {
  views: BagView[]; pieces: LayPiece[]; ro: boolean;
  onChange: (v: BagView[], msg?: string) => void;
  upload: (f: File) => Promise<string | null>;
  ask: (s: AskSpec) => Promise<Record<string, string> | null>;
  onToast: (msg: string) => void;
}) {
  const [cur, setCur] = useState(views[0]?.key ?? "");
  const [pick, setPick] = useState<string | null>(null);
  const addRef = useRef<HTMLInputElement>(null), swapRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (!views.some((v) => v.key === cur)) setCur(views[0]?.key ?? ""); }, [views, cur]);
  const view = views.find((v) => v.key === cur) ?? null;
  const pins = view ? resolvePins(view.pins, pieces) : [];
  const num = new Map(pieces.map((p, i) => [p.id, i + 1]));
  const setView = (patch: Partial<BagView>, msg?: string) => view && onChange(views.map((v) => (v.key === view.key ? { ...v, ...patch } : v)), msg);

  const addView = async (f: File) => {
    const image = await upload(f); if (!image) return;
    const used = new Set(views.map((v) => v.label));
    const r = await ask({ title: "รูปนี้เป็นด้านไหน", okLabel: "เพิ่มรูป", fields: [{ key: "label", label: "ชื่อด้าน", type: "text", value: VIEW_LABELS.find((l) => !used.has(l)) ?? "ด้านอื่น", list: VIEW_LABELS }] });
    if (!r) return;
    const k = newId("v");
    onChange([...views, { key: k, label: r.label.slice(0, 30), image, pins: [] }], `เพิ่มรูป${r.label}แล้ว — เลือกชิ้น แล้วกดบนรูปตรงที่ชิ้นนั้นอยู่`);
    setCur(k);
  };
  const rename = async () => {
    if (!view) return;
    const r = await ask({ title: "เปลี่ยนชื่อด้าน", okLabel: "บันทึกชื่อ", fields: [{ key: "label", label: "ชื่อด้าน", type: "text", value: view.label, list: VIEW_LABELS }] });
    if (r && r.label !== view.label) setView({ label: r.label.slice(0, 30) });
  };
  const remove = () => { if (view) { onChange(views.filter((v) => v.key !== view.key), `ลบรูป${view.label}แล้ว (ยังไม่บันทึก)`); } };
  const placePin = (e: React.MouseEvent<HTMLDivElement>) => {
    if (ro || !view) return;
    if (!pick) { onToast("เลือกชิ้นด้านล่างก่อน แล้วค่อยกดบนรูป"); return; }
    const piece = pieces.find((p) => p.id === pick); if (!piece) return;
    const r = e.currentTarget.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    const keep = view.pins.filter((p) => p.piece !== piece.id && !(p.part === piece.part && p.name === piece.name && !pieces.some((q) => q.id === p.piece)));
    setView({ pins: [...keep, { piece: piece.id, name: piece.name, part: piece.part, x, y }] });
    // เลือกชิ้นถัดไปที่ยังไม่มีหมุดในด้านนี้
    const has = new Set([...pins.map((p) => p.piece.id), piece.id]);
    setPick(pieces.find((p) => !has.has(p.id))?.id ?? null);
  };
  const unpin = (pieceId: string) => view && setView({ pins: view.pins.filter((p) => resolvePins([p], pieces)[0]?.piece.id !== pieceId) });

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1">
        {views.map((v) => (
          <button key={v.key} type="button" onClick={() => setCur(v.key)} onDoubleClick={() => { if (!ro && v.key === cur) void rename(); }}
            className={`h-7 rounded-md border px-2 text-xs ${v.key === cur ? "border-indigo-300 bg-indigo-50 font-medium text-indigo-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>{v.label}</button>
        ))}
        {!ro && views.length < MAX_VIEWS && (
          <button type="button" onClick={() => addRef.current?.click()} className="inline-flex h-7 items-center gap-1 rounded-md border border-dashed border-slate-300 px-2 text-xs text-slate-600 hover:bg-slate-50"><Icon name="plus" /> {views.length ? "เพิ่มด้าน" : "เพิ่มรูปกระเป๋า"}</button>
        )}
        <input ref={addRef} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void addView(f); }} />
        <input ref={swapRef} type="file" accept="image/*" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) { const k = await upload(f); if (k) setView({ image: k }); } }} />
      </div>

      <div className="relative aspect-square overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
        {view ? (
          <div className={`absolute inset-0 ${!ro && pick ? "cursor-crosshair" : ""}`} onClick={placePin}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={bagImgUrl(view.image, 700) ?? ""} alt={view.label} className="h-full w-full select-none object-contain" draggable={false} />
          </div>
        ) : <div className="flex h-full items-center justify-center p-4 text-center text-xs text-slate-400">ยังไม่มีรูปกระเป๋า — กด “เพิ่มรูปกระเป๋า” (ด้านหน้า หลัง ข้าง…)</div>}
        {/* หมุด: วางทับบนกรอบภาพ (ภาพ object-contain → ใช้กรอบเต็ม ถ้าภาพไม่จัตุรัสหมุดยังตรงจุดที่กดเพราะคิดจากกรอบเดียวกัน) */}
        {view && pins.map((p) => (
          <button key={p.piece.id} type="button" onClick={(e) => { e.stopPropagation(); setPick(p.piece.id); }} title={p.piece.name}
            className={`absolute flex h-6 min-w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full px-1 text-[11px] font-semibold text-white shadow ring-2 ring-white ${pick === p.piece.id ? "bg-rose-600" : "bg-indigo-600"}`}
            style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}>{num.get(p.piece.id)}</button>
        ))}
        {view && !ro && (
          <div className="absolute right-1.5 top-1.5 flex gap-1">
            <button type="button" onClick={() => swapRef.current?.click()} title="เปลี่ยนรูปด้านนี้" aria-label="เปลี่ยนรูปด้านนี้" className="h-7 w-7 rounded-md bg-white/90 text-slate-600 shadow-sm hover:bg-white"><Icon name="photo" /></button>
            <button type="button" onClick={() => void rename()} title="เปลี่ยนชื่อด้าน" aria-label="เปลี่ยนชื่อด้าน" className="h-7 w-7 rounded-md bg-white/90 text-slate-600 shadow-sm hover:bg-white"><Icon name="pencil" /></button>
            <button type="button" onClick={remove} title="ลบรูปด้านนี้" aria-label="ลบรูปด้านนี้" className="h-7 w-7 rounded-md bg-white/90 text-rose-500 shadow-sm hover:bg-white"><Icon name="trash" /></button>
          </div>
        )}
      </div>

      {view && (
        <div>
          <p className="mb-1 text-[11px] text-slate-500">{ro ? "หมุดบอกว่าชิ้นไหนอยู่ตรงไหนของกระเป๋า" : pieces.length ? "เลือกชิ้น แล้วกดบนรูปตรงที่ชิ้นนั้นอยู่ (กดซ้ำ = ย้าย)" : "เพิ่มชิ้นแบบก่อน แล้วค่อยปักหมุด"}</p>
          <div className="flex flex-wrap gap-1">
            {pieces.map((p) => {
              const has = pins.some((q) => q.piece.id === p.id), on = pick === p.id;
              return (
                <span key={p.id} className={`inline-flex items-center rounded-md border text-[11px] ${on ? "border-rose-300 bg-rose-50 text-rose-700" : has ? "border-indigo-200 bg-indigo-50 text-indigo-700" : "border-slate-200 bg-white text-slate-600"}`}>
                  <button type="button" disabled={ro} onClick={() => setPick(on ? null : p.id)} className="px-1.5 py-0.5">{num.get(p.id)}. {p.name}{has ? " ✓" : ""}</button>
                  {has && !ro && <button type="button" onClick={() => unpin(p.id)} aria-label={`เอาหมุด ${p.name} ออก`} className="px-1 text-slate-400 hover:text-rose-600">×</button>}
                </span>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
