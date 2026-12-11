"use client";
/**
 * ✂️ รูปกระเป๋าแต่ละด้าน + จุดชี้ชิ้น (หน้าแบบตัด · 2026-11-30 รอบ 2 "ลูกศรชี้ชิ้นไปที่กระเป๋า")
 *   แท็บด้าน (หน้า/หลัง/ข้าง/…) · เพิ่มด้าน = อัปรูป แล้วตั้งชื่อ · เปลี่ยนรูป/ชื่อ · ลบด้าน (ย้อนกลับได้ผ่านประวัติของหน้า)
 *   ดีไซน์ใหม่ 2026-12-08 (รูป 5 · "จิ้มตำแหน่งชิ้นบนกระเป๋า"):
 *     ตัวนับ ปักแล้ว n/N · แถบม่วงบอกขั้นตอน · กดบนรูป = ปักหมุดชิ้นที่เลือก แล้วกระโดดไปชิ้นที่ยังไม่ปักถัดไปเอง
 *     · ชิ้นที่ปักแล้ว 1 จุด กดบนรูปอีก = ย้าย · ปุ่มชิ้นโชว์เฉพาะที่ปักแล้ว ที่เหลือพับใต้ "ยังไม่ปัก (n)"
 *     · แถวจุดของชิ้นที่เลือก: ชื่อจุด · ย้าย · ลบหมุด (ย้อนกลับได้) · ตั้งจุดต้นลูกศรบนชิ้น · เพิ่มอีกจุด (ชิ้นเดียวอยู่หลายที่)
 *     · ปุ่ม "ดูลูกศร" มุมขวาบนรูป → ป๊อป (ERPModal กลาง) โชว์ภาพลูกศรสด
 *   CalloutPreview = ภาพลูกศรสด (ตัววาดเดียวกับ JPEG ให้ AI — callout.ts)
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { ERPModal } from "@/components/modal";
import { MAX_VIEWS, VIEW_LABELS, letterOf, newId, partLabel, pieceLocal, polyBoxOf, resolvePins, type BagView, type LayPiece } from "@/lib/fabric-lay";
import { polyD } from "@/lib/pattern-shape";
import type { AskSpec } from "./ask-modal";
import { drawCallout, pinTitles, type CalloutPiece } from "./callout";
import { loadImageEl } from "@/components/image-crop-picker";
import { bagImgUrl } from "./shared";
import { AssetPicker } from "@/components/asset-picker";
import { useT } from "@/components/i18n";
import { MockupEditorModal } from "./mockup-editor";

export function BagViewsEditor({ views, pieces, ro, cur, setCur, onChange, upload, ask, onToast }: {
  views: BagView[]; pieces: LayPiece[]; ro: boolean; cur: string; setCur: (k: string) => void;
  onChange: (v: BagView[], msg?: string) => void;
  upload: (f: File) => Promise<string | null>;
  ask: (s: AskSpec) => Promise<Record<string, string> | null>;
  onToast: (msg: string) => void;
}) {
  const [pick, setPick] = useState<string | null>(null);
  const [moving, setMoving] = useState<string | null>(null);
  const [extra, setExtra] = useState(false);          // กดบนรูปครั้งถัดไป = เพิ่มอีกจุดของชิ้นที่เลือก (เช่น ฝา + ด้านหลัง)
  const [spotFor, setSpotFor] = useState<string | null>(null);   // จุดที่กำลังตั้งจุดต้นลูกศรบนชิ้น
  const [showRest, setShowRest] = useState(false);
  const [arrows, setArrows] = useState(false);
  const [mock, setMock] = useState(false);   // ตั้งภาพจำลอง (พื้นที่ผ้าบนรูปจริง)
  const t = useT();
  const [lib, setLib] = useState<"add" | "swap" | null>(null);   // เลือกรูปจากคลังรูป (เพิ่มด้าน / เปลี่ยนรูปด้านนี้)
  const addRef = useRef<HTMLInputElement>(null), swapRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (!views.some((v) => v.key === cur)) setCur(views[0]?.key ?? ""); }, [views, cur, setCur]);
  const view = views.find((v) => v.key === cur) ?? null;
  const pins = view ? resolvePins(view.pins, pieces) : [];
  const letter = new Map(pieces.map((p, i) => [p.id, letterOf(i)]));
  const titles = pinTitles(pins.map((p) => ({ id: p.id, piece: p.piece.id, x: p.x, y: p.y, px: p.px, py: p.py, label: p.label })), pieces.map((p) => ({ id: p.id, letters: letter.get(p.id) ?? "", title: p.name, local: pieceLocal(p) })));
  const pinTag = (id: string) => (titles.get(id) ?? "").split(" · ")[0];
  const setView = (patch: Partial<BagView>, msg?: string) => view && onChange(views.map((v) => (v.key === view.key ? { ...v, ...patch } : v)), msg);
  const pinned = new Set(pins.map((p) => p.piece.id));
  /** ชิ้นแรกที่ยังไม่ปัก (เริ่มหาต่อจากชิ้น after) */
  const nextUnpinned = (done: Set<string>, after?: string) => {
    const i = after ? pieces.findIndex((p) => p.id === after) : -1;
    return [...pieces.slice(i + 1), ...pieces.slice(0, i + 1)].find((p) => !done.has(p.id))?.id ?? null;
  };
  // ชิ้นที่เลือก: ยังไม่เลือก / ชิ้นหายไป = ชิ้นแรกที่ยังไม่ปัก (ปักครบ = ชิ้นแรก)
  const selId = pick && pieces.some((p) => p.id === pick) ? pick : nextUnpinned(pinned) ?? pieces[0]?.id ?? null;
  const picked = pieces.find((p) => p.id === selId) ?? null;
  const selPins = picked ? pins.filter((q) => q.piece.id === picked.id) : [];
  const done = pieces.filter((p) => pinned.has(p.id)), rest = pieces.filter((p) => !pinned.has(p.id));

  const addView = async (f: File) => { const image = await upload(f); if (image) await addViewImage(image); };
  const addViewImage = async (image: string) => {
    const used = new Set(views.map((v) => v.label));
    const r = await ask({ title: "รูปนี้เป็นด้านไหน", okLabel: "เพิ่มรูป", fields: [{ key: "label", label: "ชื่อด้าน", type: "text", value: VIEW_LABELS.find((l) => !used.has(l)) ?? "ด้านอื่น", list: VIEW_LABELS }] });
    if (!r) return;
    const k = newId("v");
    onChange([...views, { key: k, label: r.label.slice(0, 30), image, pins: [] }], `เพิ่มรูป${r.label}แล้ว — กดบนรูปตรงที่แต่ละชิ้นอยู่`);
    setCur(k);
  };
  const rename = async () => {
    if (!view) return;
    const r = await ask({ title: "เปลี่ยนชื่อด้าน", okLabel: "บันทึกชื่อ", fields: [{ key: "label", label: "ชื่อด้าน", type: "text", value: view.label, list: VIEW_LABELS }] });
    if (r && r.label !== view.label) setView({ label: r.label.slice(0, 30) });
  };
  const remove = () => { if (view) onChange(views.filter((v) => v.key !== view.key), `ลบรูป${view.label}แล้ว (ยังไม่บันทึก)`); };
  /** หมุดในข้อมูลจริงของจุดที่โชว์ (จับคู่ด้วยรหัสจุด) */
  const rawIndex = (id: string) => view ? view.pins.findIndex((p, i) => (p.id ?? `p${i}`) === id) : -1;
  const clickBag = (e: React.MouseEvent<HTMLDivElement>) => {
    if (ro || !view) return;
    const r = e.currentTarget.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    // ย้ายจุด: กด "ย้าย" ที่จุดนั้น · หรือชิ้นที่เลือกปักไว้แล้ว 1 จุด = กดใหม่เพื่อย้าย
    const mv = moving ?? (!extra && selPins.length === 1 ? selPins[0].id : null);
    if (mv) {
      const i = rawIndex(mv);
      if (i >= 0) setView({ pins: view.pins.map((p, j) => (j === i ? { ...p, x, y } : p)) });
      setMoving(null); return;
    }
    if (!picked) { onToast("เพิ่มชิ้นแบบในตารางก่อน แล้วค่อยปักหมุด"); return; }
    setView({ pins: [...view.pins, { id: newId("q"), piece: picked.id, name: picked.name, part: picked.part, x, y }] });
    setExtra(false);
    const nx = nextUnpinned(new Set([...pinned, picked.id]), picked.id);   // กระโดดไปชิ้นที่ยังไม่ปักถัดไป
    if (nx) setPick(nx);
  };
  const setPin = (id: string, patch: Partial<BagView["pins"][number]>, msg?: string) => { const i = rawIndex(id); if (view && i >= 0) setView({ pins: view.pins.map((p, j) => (j === i ? { ...p, ...patch } : p)) }, msg); };
  const delPin = (id: string) => {
    const i = rawIndex(id); if (!view || i < 0) return;
    setView({ pins: view.pins.filter((_, j) => j !== i) }, `ลบหมุด ${pinTag(id)} แล้ว`);
    if (moving === id) setMoving(null);
  };
  const choose = (id: string) => { setPick(id); setMoving(null); setExtra(false); setSpotFor(null); };

  const selLetter = picked ? letter.get(picked.id) ?? "" : "";
  const hint = !view ? { t: "เพิ่มรูปกระเป๋าก่อน", s: "กด “+ เพิ่มด้าน” หรือ “จากคลังรูป”" }
    : !picked ? { t: "ยังไม่มีชิ้นแบบ", s: "เพิ่มชิ้นในตารางด้านขวาก่อน แล้วค่อยปักหมุด" }
    : moving ? { t: `กดบนรูปตรงที่ใหม่ เพื่อย้ายหมุด ${pinTag(moving)}`, s: `${picked.name} · กด “ย้าย” อีกครั้งเพื่อยกเลิก` }
    : extra ? { t: `กดบนรูปเพื่อเพิ่มอีกจุดของ ${selLetter}`, s: `${picked.name} · ชิ้นเดียวอยู่หลายที่ได้ (เช่น ฝา + ด้านหลัง)` }
    : selPins.length === 1 ? { t: `กดบนรูปเพื่อย้ายหมุด ${selLetter}`, s: `${picked.name} · ปักไว้แล้ว กดใหม่เพื่อย้าย` }
    : selPins.length > 1 ? { t: `ชิ้น ${selLetter} ปักไว้ ${selPins.length} จุดแล้ว`, s: `${picked.name} · ย้ายแต่ละจุดได้ในรายการด้านล่าง` }
    : { t: `กดบนรูปตรงที่ชิ้น ${selLetter} อยู่`, s: `${picked.name} · ยังไม่ได้ปักหมุด` };
  const iconBtn = "inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50";
  const pieceBtn = (p: LayPiece) => {
    const on = p.id === selId, isDone = pinned.has(p.id);
    return (
      <button key={p.id} type="button" onClick={() => choose(p.id)} disabled={ro}
        className={`flex min-h-11 min-w-0 items-center gap-2 rounded-lg border-2 px-2 py-1.5 text-left ${on && !ro ? "border-indigo-600 bg-indigo-50" : "border-slate-200 bg-white hover:bg-slate-50"}`}>
        <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${isDone ? "bg-indigo-600 text-white" : "bg-slate-200 text-slate-600"}`}>{letter.get(p.id)}</span>
        <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-800" title={p.name}>{p.name}</span>
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] ${isDone ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-800"}`}>{isDone ? "ปักแล้ว" : "ยังไม่ปัก"}</span>
      </button>
    );
  };

  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-2">
        <b className="text-[15px] text-slate-800">จิ้มตำแหน่งชิ้นบนกระเป๋า</b>
        {pieces.length > 0 && <span className="ml-auto shrink-0 rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-800">ปักแล้ว {done.length}/{pieces.length}</span>}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {views.map((v) => (
          <button key={v.key} type="button" onClick={() => setCur(v.key)} onDoubleClick={() => { if (!ro && v.key === cur) void rename(); }}
            className={`h-7 rounded-md border px-2.5 text-xs ${v.key === cur ? "border-indigo-300 bg-indigo-50 font-medium text-indigo-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>{v.label}</button>
        ))}
        {!ro && views.length < MAX_VIEWS && <>
          <button type="button" onClick={() => addRef.current?.click()} className="h-7 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-600 hover:bg-slate-50">+ เพิ่มด้าน</button>
          <button type="button" onClick={() => setLib("add")} className="h-7 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-600 hover:bg-slate-50">จากคลังรูป</button>
        </>}
        <input ref={addRef} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void addView(f); }} />
        <input ref={swapRef} type="file" accept="image/*" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) { const k = await upload(f); if (k) setView({ image: k }); } }} />
      </div>

      {!ro && (
        <div className="flex items-center gap-2.5 rounded-xl bg-indigo-600 px-3 py-2.5 text-white">
          {picked && view && <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white text-sm font-bold text-indigo-700">{selLetter}</span>}
          <div className="min-w-0"><b className="block text-sm">{hint.t}</b><span className="block truncate text-xs text-indigo-100">{hint.s}</span></div>
        </div>
      )}

      {view && !ro && (
        <div className="flex justify-end gap-1.5">
          <button type="button" onClick={() => swapRef.current?.click()} title="เปลี่ยนรูปด้านนี้ (อัปรูป)" aria-label="เปลี่ยนรูปด้านนี้" className={iconBtn}><Icon name="upload" /></button>
          <button type="button" onClick={() => setLib("swap")} title="เปลี่ยนรูปด้านนี้จากคลังรูป" aria-label="เปลี่ยนรูปจากคลังรูป" className={iconBtn}><Icon name="photo" /></button>
          <button type="button" onClick={() => void rename()} title="เปลี่ยนชื่อด้าน" aria-label="เปลี่ยนชื่อด้าน" className={iconBtn}><Icon name="pencil" /></button>
          <button type="button" onClick={remove} title="ลบรูปด้านนี้" aria-label="ลบรูปด้านนี้" className={`${iconBtn} !text-rose-500 hover:!bg-rose-50`}><Icon name="trash" /></button>
        </div>
      )}

      <div className="relative aspect-square overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
        {view ? (
          <div className={`absolute inset-0 ${!ro && picked ? "cursor-crosshair" : ""}`} onClick={clickBag}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={bagImgUrl(view.image, 700) ?? ""} alt={view.label} className="h-full w-full select-none object-contain" draggable={false} />
          </div>
        ) : <div className="flex h-full items-center justify-center p-4 text-center text-xs text-slate-400">ยังไม่มีรูปกระเป๋า — กด “+ เพิ่มด้าน” (ด้านหน้า หลัง ข้าง…)</div>}
        {view && pins.map((p) => {
          const on = p.piece.id === selId;
          return (
            <button key={p.id} type="button" onClick={(e) => { e.stopPropagation(); choose(p.piece.id); }} title={`${titles.get(p.id)} · ${p.piece.name}`}
              className={`absolute flex h-[26px] min-w-[26px] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full px-1 text-xs font-bold text-white shadow ${moving === p.id ? "bg-rose-600" : "bg-indigo-600"} ${on && !ro ? "border-[3px] border-yellow-400" : "border-2 border-white"}`}
              style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}>{pinTag(p.id)}</button>
          );
        })}
        {view && (
          <button type="button" onClick={(e) => { e.stopPropagation(); setArrows(true); }} title="ดูลูกศร"
            className="absolute right-2 top-2 z-[5] inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-indigo-600 shadow-sm hover:bg-indigo-50">
            <Icon name="external-link" /> ดูลูกศร
          </button>
        )}
        {view && (
          <button type="button" onClick={(e) => { e.stopPropagation(); setMock(true); }} title={t("ตั้งพื้นที่ผ้าบนรูปจริง — ลูกค้าเห็นผ้าของตัวเองบนกระเป๋าทันที", "Mark fabric areas on the photo — customers see their fabric on the bag instantly")}
            className="absolute right-2 top-10 z-[5] inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-fuchsia-700 shadow-sm hover:bg-fuchsia-50">
            <Icon value="i:photo" size={14} /> {t("ภาพจำลอง", "Mockup")}{view.regions?.length ? ` (${view.regions.length})` : ""}
          </button>
        )}
        {view && !ro && <div className="pointer-events-none absolute bottom-2 left-2 rounded-md bg-slate-900/65 px-2 py-0.5 text-[11px] text-white">กดบนรูปเพื่อวางหมุด</div>}
      </div>
      {view && !ro && <p className="text-xs text-slate-500">เลือกชิ้นด้านล่าง แล้วกดบนรูปกระเป๋า — เลือกชิ้นถัดไปให้อัตโนมัติ</p>}

      {view && pieces.length > 0 && <>
        {done.length > 0 && <div className="grid grid-cols-2 gap-1.5">{done.map(pieceBtn)}</div>}
        {rest.length > 0 && (
          <button type="button" onClick={() => setShowRest((v) => !v)} className="flex min-h-11 w-full items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-left text-sm font-medium text-amber-800 hover:bg-slate-50">
            <span className="text-[11px]">{showRest ? "▼" : "▶"}</span><span>ยังไม่ปัก ({rest.length})</span>
            <span className="ml-auto text-xs font-normal text-slate-500">{showRest ? "กดเพื่อซ่อน" : "กดเพื่อแสดง"}</span>
          </button>
        )}
        {showRest && rest.length > 0 && <div className="grid grid-cols-2 gap-1.5">{rest.map(pieceBtn)}</div>}
      </>}

      {view && picked && selPins.length > 0 && (
        <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-2">
          {selPins.map((p) => (
            <div key={p.id} className={`space-y-1 ${moving === p.id ? "rounded-md bg-rose-50 p-1" : ""}`}>
              <div className="flex items-center gap-1.5 text-xs">
                <b className="w-8 shrink-0 text-sm text-indigo-700">{pinTag(p.id)}</b>
                <input disabled={ro} value={p.label} onChange={(e) => setPin(p.id, { label: e.target.value.slice(0, 30) || undefined })} placeholder={`ชื่อจุด เช่น ${partLabel(p.piece.part)}`} className="h-8 min-w-0 flex-1 rounded-md border border-slate-200 px-2" aria-label="ชื่อจุด" />
                {!ro && <button type="button" onClick={() => { setMoving(moving === p.id ? null : p.id); setExtra(false); }} className="h-8 shrink-0 rounded-md px-2 text-slate-600 hover:bg-slate-100">ย้าย</button>}
                {!ro && <button type="button" onClick={() => delPin(p.id)} className="h-8 shrink-0 rounded-md border border-rose-200 bg-rose-50 px-2.5 text-rose-700 hover:bg-rose-100">ลบหมุด</button>}
              </div>
              {!ro && (
                <button type="button" onClick={() => setSpotFor(spotFor === p.id ? null : p.id)} className="text-[11px] text-indigo-600 hover:underline">
                  {spotFor === p.id ? "ซ่อนจุดต้นลูกศร" : "ตั้งจุดต้นลูกศรบนชิ้น (ไม่ตั้ง = กลางชิ้น)"}
                </button>
              )}
              {spotFor === p.id && <SpotPicker piece={p.piece} spot={[p.px, p.py]} onSpot={(s) => setPin(p.id, { px: s[0], py: s[1] })} />}
            </div>
          ))}
          {!ro && <button type="button" onClick={() => { setExtra((v) => !v); setMoving(null); }} className={`text-[11px] hover:underline ${extra ? "font-medium text-rose-600" : "text-indigo-600"}`}>{extra ? "ยกเลิกเพิ่มจุด" : "+ เพิ่มอีกจุดของชิ้นนี้ (ชิ้นเดียวอยู่หลายที่)"}</button>}
        </div>
      )}
      <p className="text-xs text-slate-500">รูปแต่ละด้าน + หมุด ไปอยู่ใน JPEG ให้ AI — บอกว่าชิ้นไหนอยู่ตรงไหนของกระเป๋า</p>

      <AssetPicker open={!!lib} onClose={() => setLib(null)} typeFilter="image" title="เลือกรูปกระเป๋าจากคลังรูป" favoriteKey="fabric_lay_bag" rememberAlbum
        markedKeys={views.map((v) => v.image)}
        onSelect={(as) => { const k = as[0]?.r2_key; const mode = lib; setLib(null); if (!k) return; if (mode === "swap") setView({ image: k }); else void addViewImage(k); }} />
      <MockupEditorModal open={mock} view={view} pieces={pieces} ro={ro} onClose={() => setMock(false)} onChange={(regions, msg) => setView({ regions: regions.length ? regions : undefined }, msg)} />
      <ERPModal open={arrows} onClose={() => setArrows(false)} title={`ดูลูกศร · ${view?.label ?? ""}`} description="ตัวอักษรจริงใน JPEG ตามชิ้นที่วางบนผ้า" size="lg">
        <CalloutPreview view={view} pieces={pieces} bare />
      </ERPModal>
    </div>
  );
}

/** กดบนชิ้นตรงส่วนที่จะให้ลูกศรออก (px,py = 0–1 ในกรอบเส้นเย็บ) */
function SpotPicker({ piece, spot, onSpot }: { piece: LayPiece; spot: [number, number] | null; onSpot: (s: [number, number]) => void }) {
  const L = pieceLocal(piece, true), sb = polyBoxOf(L.sew);
  const pad = Math.max(L.w, L.h) * 0.05, sw = Math.max(L.w, L.h) / 80;
  const ref = useRef<SVGSVGElement>(null);
  const click = (e: React.MouseEvent<SVGSVGElement>) => {
    const m = ref.current?.getScreenCTM(); if (!m) return;
    const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    onSpot([Math.min(1, Math.max(0, (q.x - sb.x) / sb.w)), Math.min(1, Math.max(0, (q.y - sb.y) / sb.h))]);
  };
  const [sx, sy] = spot ? [sb.x + spot[0] * sb.w, sb.y + spot[1] * sb.h] : [sb.x + sb.w / 2, sb.y + sb.h / 2];
  return (
    <div className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50/50 p-1.5">
      <svg ref={ref} viewBox={`${-pad} ${-pad} ${L.w + pad * 2} ${L.h + pad * 2}`} className="h-28 w-28 shrink-0 cursor-crosshair rounded bg-white" onClick={click} role="img" aria-label={`ชิ้น ${piece.name} กดเพื่อเลือกจุด`}>
        <path d={polyD(L.cut)} fill="#6366f114" stroke="#94a3b8" strokeWidth={sw} />
        <path d={polyD(L.sew)} fill="none" stroke="#4f46e5" strokeWidth={sw * 1.4} />
        {L.inner.map((ln, i) => <polyline key={i} points={ln.map((q) => q.join(",")).join(" ")} fill="none" stroke="#dc2626" strokeWidth={sw} />)}
        <circle cx={sx} cy={sy} r={Math.max(L.w, L.h) / 22} fill={spot ? "#e11d48" : "#ffffff"} stroke="#e11d48" strokeWidth={sw * 1.5} />
      </svg>
      <p className="text-[11px] text-rose-700">{`กดบนชิ้น “${piece.name}” ตรงส่วนที่ลูกศรจะออก (เช่น ครึ่งบนที่เป็นฝา)`}</p>
    </div>
  );
}

/** ภาพลูกศรสด (ตัววาดเดียวกับ JPEG ให้ AI) · ชิ้นเป็นสีพื้น เพราะยังไม่ได้วางบนผ้า · bare = ไม่มีกรอบ/หัว (ใช้ในป๊อป "ดูลูกศร") */
export function CalloutPreview({ view, pieces, bare }: { view: BagView | null; pieces: LayPiece[]; bare?: boolean }) {
  const cvRef = useRef<HTMLCanvasElement>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const src = view ? bagImgUrl(view.image, 900) : null;
  useEffect(() => { let off = false; setImg(null); if (src) loadImageEl(src).then((i) => { if (!off) setImg(i); }).catch(() => {}); return () => { off = true; }; }, [src]);
  const data = useMemo(() => {
    if (!view) return null;
    const pins = resolvePins(view.pins, pieces);
    const cps: CalloutPiece[] = pieces.map((p, i) => ({ id: p.id, letters: letterOf(i), title: p.name, local: pieceLocal(p) }));
    return { pins: pins.map((p) => ({ id: p.id, piece: p.piece.id, x: p.x, y: p.y, px: p.px, py: p.py, label: p.label })), cps };
  }, [view, pieces]);
  useEffect(() => {
    const cv = cvRef.current; if (!cv || !data) return;
    const W = 1400, H = 640; cv.width = W; cv.height = H;
    const ctx = cv.getContext("2d")!;
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, W, H);
    drawCallout(ctx, { x: 20, y: 20, w: W - 40, h: H - 40 }, img, data.cps, data.pins, { font: 24 });
  }, [data, img]);
  if (!view) return null;
  const body = data?.pins.length ? <canvas ref={cvRef} className="h-auto w-full" /> : <p className="py-6 text-center text-xs text-slate-400">ยังไม่มีจุด — เลือกชิ้น แล้วกดบนรูปกระเป๋า</p>;
  if (bare) return body;
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-2">
      <div className="mb-1 flex items-center justify-between text-xs text-slate-500"><span>ดูลูกศร · {view.label}</span><span>ตัวอักษรจริงใน JPEG ตามชิ้นที่วางบนผ้า</span></div>
      {body}
    </div>
  );
}
