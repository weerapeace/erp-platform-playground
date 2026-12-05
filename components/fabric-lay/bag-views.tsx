"use client";
/**
 * ✂️ รูปกระเป๋าแต่ละด้าน + จุดชี้ชิ้น (หน้าแบบตัด · 2026-11-30 รอบ 2 "ลูกศรชี้ชิ้นไปที่กระเป๋า")
 *   แท็บด้าน (หน้า/หลัง/ข้าง/…) · เพิ่มด้าน = อัปรูป แล้วตั้งชื่อ · เปลี่ยนรูป/ชื่อ · ลบด้าน (ย้อนกลับได้ผ่านประวัติของหน้า)
 *   เพิ่มจุด: เลือกชิ้น → (กดบนชิ้นตรงส่วนที่จะชี้ · ไม่กด = กลางชิ้น) → กดบนรูปกระเป๋า · ชิ้นเดียวเพิ่มได้หลายจุด (เช่น ฝา + ด้านหลัง)
 *   แต่ละจุดตั้งชื่อได้ · กด "ย้าย" แล้วกดบนรูป = ย้ายจุด · × = ลบจุด
 *   CalloutPreview = ภาพลูกศรสด (ตัววาดเดียวกับ JPEG ให้ AI — callout.ts)
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { MAX_VIEWS, VIEW_LABELS, letterOf, newId, partLabel, pieceLocal, polyBoxOf, resolvePins, type BagView, type LayPiece } from "@/lib/fabric-lay";
import { polyD } from "@/lib/pattern-shape";
import type { AskSpec } from "./ask-modal";
import { drawCallout, pinTitles, type CalloutPiece } from "./callout";
import { loadImageEl } from "@/components/image-crop-picker";
import { bagImgUrl } from "./shared";
import { AssetPicker } from "@/components/asset-picker";

export function BagViewsEditor({ views, pieces, ro, cur, setCur, onChange, upload, ask, onToast }: {
  views: BagView[]; pieces: LayPiece[]; ro: boolean; cur: string; setCur: (k: string) => void;
  onChange: (v: BagView[], msg?: string) => void;
  upload: (f: File) => Promise<string | null>;
  ask: (s: AskSpec) => Promise<Record<string, string> | null>;
  onToast: (msg: string) => void;
}) {
  const [pick, setPick] = useState<string | null>(null);
  const [spot, setSpot] = useState<[number, number] | null>(null);
  const [moving, setMoving] = useState<string | null>(null);
  const [lib, setLib] = useState<"add" | "swap" | null>(null);   // เลือกรูปจากคลังรูป (เพิ่มด้าน / เปลี่ยนรูปด้านนี้)
  const addRef = useRef<HTMLInputElement>(null), swapRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (!views.some((v) => v.key === cur)) setCur(views[0]?.key ?? ""); }, [views, cur, setCur]);
  const view = views.find((v) => v.key === cur) ?? null;
  const pins = view ? resolvePins(view.pins, pieces) : [];
  const letter = new Map(pieces.map((p, i) => [p.id, letterOf(i)]));
  const titles = pinTitles(pins.map((p) => ({ id: p.id, piece: p.piece.id, x: p.x, y: p.y, px: p.px, py: p.py, label: p.label })), pieces.map((p) => ({ id: p.id, letters: letter.get(p.id) ?? "", title: p.name, local: pieceLocal(p) })));
  const setView = (patch: Partial<BagView>, msg?: string) => view && onChange(views.map((v) => (v.key === view.key ? { ...v, ...patch } : v)), msg);
  const picked = pieces.find((p) => p.id === pick) ?? null;

  const addView = async (f: File) => { const image = await upload(f); if (image) await addViewImage(image); };
  const addViewImage = async (image: string) => {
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
  const remove = () => { if (view) onChange(views.filter((v) => v.key !== view.key), `ลบรูป${view.label}แล้ว (ยังไม่บันทึก)`); };
  /** หมุดในข้อมูลจริงของจุดที่โชว์ (จับคู่ด้วยรหัสจุด) */
  const rawIndex = (id: string) => view ? view.pins.findIndex((p, i) => (p.id ?? `p${i}`) === id) : -1;
  const clickBag = (e: React.MouseEvent<HTMLDivElement>) => {
    if (ro || !view) return;
    const r = e.currentTarget.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    if (moving) {
      const i = rawIndex(moving);
      if (i >= 0) setView({ pins: view.pins.map((p, j) => (j === i ? { ...p, x, y } : p)) });
      setMoving(null); return;
    }
    if (!picked) { onToast("เลือกชิ้นด้านล่างก่อน แล้วค่อยกดบนรูป"); return; }
    const pin = { id: newId("q"), piece: picked.id, name: picked.name, part: picked.part, x, y, ...(spot ? { px: spot[0], py: spot[1] } : {}) };
    setView({ pins: [...view.pins, pin] });
    setSpot(null);
    if (!pins.some((q) => q.piece.id === picked.id)) onToast(`เพิ่มจุดของ ${picked.name} แล้ว — กดบนรูปอีกครั้งถ้าชิ้นนี้อยู่หลายที่ (เช่น ฝา + ด้านหลัง) · ตั้งชื่อจุดได้ในรายการ`);
  };
  const setPinLabel = (id: string, label: string) => { const i = rawIndex(id); if (view && i >= 0) setView({ pins: view.pins.map((p, j) => (j === i ? { ...p, label: label.slice(0, 30) || undefined } : p)) }); };
  const delPin = (id: string) => { const i = rawIndex(id); if (view && i >= 0) setView({ pins: view.pins.filter((_, j) => j !== i) }); };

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
        {!ro && views.length < MAX_VIEWS && (
          <button type="button" onClick={() => setLib("add")} className="inline-flex h-7 items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 text-xs text-indigo-700 hover:bg-indigo-100"><Icon name="photo" /> จากคลังรูป</button>
        )}
        <input ref={addRef} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void addView(f); }} />
        <input ref={swapRef} type="file" accept="image/*" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) { const k = await upload(f); if (k) setView({ image: k }); } }} />
      </div>

      <div className="relative aspect-square overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
        {view ? (
          <div className={`absolute inset-0 ${!ro && (picked || moving) ? "cursor-crosshair" : ""}`} onClick={clickBag}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={bagImgUrl(view.image, 700) ?? ""} alt={view.label} className="h-full w-full select-none object-contain" draggable={false} />
          </div>
        ) : <div className="flex h-full items-center justify-center p-4 text-center text-xs text-slate-400">ยังไม่มีรูปกระเป๋า — กด “เพิ่มรูปกระเป๋า” (ด้านหน้า หลัง ข้าง…)</div>}
        {view && pins.map((p) => (
          <button key={p.id} type="button" onClick={(e) => { e.stopPropagation(); setMoving(moving === p.id ? null : p.id); }} title={`${titles.get(p.id)} · ${p.piece.name}`}
            className={`absolute flex h-6 min-w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full px-1 text-[11px] font-semibold text-white shadow ring-2 ring-white ${moving === p.id ? "bg-rose-600" : "bg-indigo-600"}`}
            style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}>{(titles.get(p.id) ?? "").split(" · ")[0]}</button>
        ))}
        {view && !ro && (
          <div className="absolute right-1.5 top-1.5 flex gap-1">
            <button type="button" onClick={() => swapRef.current?.click()} title="เปลี่ยนรูปด้านนี้ (อัปรูป)" aria-label="เปลี่ยนรูปด้านนี้" className="h-7 w-7 rounded-md bg-white/90 text-slate-600 shadow-sm hover:bg-white"><Icon name="upload" /></button>
            <button type="button" onClick={() => setLib("swap")} title="เปลี่ยนรูปด้านนี้จากคลังรูป" aria-label="เปลี่ยนรูปจากคลังรูป" className="h-7 w-7 rounded-md bg-white/90 text-indigo-600 shadow-sm hover:bg-white"><Icon name="photo" /></button>
            <button type="button" onClick={() => void rename()} title="เปลี่ยนชื่อด้าน" aria-label="เปลี่ยนชื่อด้าน" className="h-7 w-7 rounded-md bg-white/90 text-slate-600 shadow-sm hover:bg-white"><Icon name="pencil" /></button>
            <button type="button" onClick={remove} title="ลบรูปด้านนี้" aria-label="ลบรูปด้านนี้" className="h-7 w-7 rounded-md bg-white/90 text-rose-500 shadow-sm hover:bg-white"><Icon name="trash" /></button>
          </div>
        )}
        {moving && <div className="pointer-events-none absolute inset-x-2 bottom-2 rounded-md bg-rose-600/90 px-2 py-1 text-center text-[11px] text-white">กดบนรูปตรงที่ใหม่ เพื่อย้ายจุดนี้</div>}
      </div>

      {view && !ro && (
        <div className="space-y-1.5">
          <p className="text-[11px] text-slate-500">{pieces.length ? "1) เลือกชิ้น · 2) กดบนชิ้นตรงส่วนที่จะชี้ (ไม่กด = กลางชิ้น) · 3) กดบนรูปกระเป๋า" : "เพิ่มชิ้นแบบก่อน แล้วค่อยตั้งจุด"}</p>
          <div className="flex flex-wrap gap-1">
            {pieces.map((p) => {
              const n = pins.filter((q) => q.piece.id === p.id).length, on = pick === p.id;
              return (
                <button key={p.id} type="button" onClick={() => { setPick(on ? null : p.id); setSpot(null); setMoving(null); }}
                  className={`rounded-md border px-1.5 py-0.5 text-[11px] ${on ? "border-rose-300 bg-rose-50 text-rose-700" : n ? "border-indigo-200 bg-indigo-50 text-indigo-700" : "border-slate-200 bg-white text-slate-600"}`}>
                  {letter.get(p.id)} {p.name}{n ? ` · ${n} จุด` : ""}
                </button>
              );
            })}
          </div>
          {picked && <SpotPicker piece={picked} spot={spot} onSpot={setSpot} />}
        </div>
      )}

      <AssetPicker open={!!lib} onClose={() => setLib(null)} typeFilter="image" title="เลือกรูปกระเป๋าจากคลังรูป" favoriteKey="fabric_lay_bag" rememberAlbum
        markedKeys={views.map((v) => v.image)}
        onSelect={(as) => { const k = as[0]?.r2_key; const mode = lib; setLib(null); if (!k) return; if (mode === "swap") setView({ image: k }); else void addViewImage(k); }} />
      {view && pins.length > 0 && (
        <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
          {pins.map((p) => (
            <div key={p.id} className={`flex items-center gap-1.5 px-2 py-1 text-xs ${moving === p.id ? "bg-rose-50" : ""}`}>
              <span className="w-8 shrink-0 font-semibold text-indigo-700">{(titles.get(p.id) ?? "").split(" · ")[0]}</span>
              <span className="w-16 shrink-0 truncate text-slate-500" title={p.piece.name}>{p.piece.name}</span>
              <input disabled={ro} value={p.label} onChange={(e) => setPinLabel(p.id, e.target.value)} placeholder={`ชื่อจุด เช่น ${partLabel(p.piece.part)}`} className="h-7 min-w-0 flex-1 rounded border border-slate-200 px-1.5" aria-label="ชื่อจุด" />
              {!ro && <button type="button" onClick={() => setMoving(moving === p.id ? null : p.id)} className="h-7 rounded px-1.5 text-slate-500 hover:bg-slate-100">ย้าย</button>}
              {!ro && <button type="button" onClick={() => delPin(p.id)} aria-label="ลบจุดนี้" className="h-7 w-7 rounded text-slate-400 hover:bg-rose-50 hover:text-rose-600">×</button>}
            </div>
          ))}
        </div>
      )}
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
      <p className="text-[11px] text-rose-700">{spot ? "เลือกจุดบนชิ้นแล้ว — กดบนรูปกระเป๋าตรงที่ส่วนนี้อยู่" : `กดบนชิ้น “${piece.name}” ตรงส่วนที่จะชี้ (เช่น ครึ่งบนที่เป็นฝา) หรือกดบนรูปกระเป๋าเลย = ชี้จากกลางชิ้น`}</p>
    </div>
  );
}

/** ภาพลูกศรสด (ตัววาดเดียวกับ JPEG ให้ AI) · ชิ้นเป็นสีพื้น เพราะยังไม่ได้วางบนผ้า */
export function CalloutPreview({ view, pieces }: { view: BagView | null; pieces: LayPiece[] }) {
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
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-2">
      <div className="mb-1 flex items-center justify-between text-xs text-slate-500"><span>ดูลูกศร · {view.label}</span><span>ตัวอักษรจริงใน JPEG ตามชิ้นที่วางบนผ้า</span></div>
      {data?.pins.length ? <canvas ref={cvRef} className="h-auto w-full" /> : <p className="py-6 text-center text-xs text-slate-400">ยังไม่มีจุด — เลือกชิ้น แล้วกดบนรูปกระเป๋า</p>}
    </div>
  );
}
