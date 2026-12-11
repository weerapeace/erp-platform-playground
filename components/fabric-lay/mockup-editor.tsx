"use client";
/**
 * ✂️ ตั้งภาพจำลอง (หน้าแบบตัด → รูปกระเป๋าแต่ละด้าน → ปุ่ม "ภาพจำลอง") — โหมดลูกค้ารอบ 4
 *   เพิ่มพื้นที่ผ้า = เลือกชิ้น แล้วลาก 4 มุมให้ตรงชิ้นนั้นบนรูปจริง (ลากกลางพื้นที่ = ย้ายทั้งก้อน)
 *   หมุนผ้า 90° · ความเข้มเงา · ลบ (ย้อนกลับได้จากแจ้งผลมุมจอของหน้าแบบตัด) · ดูตัวอย่างสดด้วยลายทดสอบ
 * แบบเลเยอร์ (2026-12-11): นำเข้า PSD/PNG → รูปทรงชิ้น (mask) · เงา · แสง · ทับบนสุด · ดาวน์โหลดไฟล์ตัวอย่าง (mockup-psd.ts)
 * บันทึกพร้อมแบบตัด (bag_views[].regions / layers) — กระดานวางใช้วาดภาพจำลองจากผ้าจริง (mockup-modal)
 */
import { useEffect, useRef, useState } from "react";
import { useToast } from "@/components/toast";
import { PSD_ACCEPT } from "@/lib/psd-layers";
import { loadMockExtra } from "./mockup-layers";
import { downloadSamplePsd, importMockLayers, type ImportedPiece } from "./mockup-psd";
import { ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { loadImageEl } from "@/components/image-crop-picker";
import { DEFAULT_SHADE, MAX_REGIONS, letterOf, newId, resolveRegions, type BagView, type LayPiece, type MockRegion } from "@/lib/fabric-lay";
import { bagImgUrl } from "./shared";
import { renderMockup, testTexture } from "./mockup";

const COLORS = ["#4f46e5", "#db2777", "#059669", "#d97706", "#0891b2", "#7c3aed", "#dc2626", "#65a30d"];

export function MockupEditorModal({ open, view, pieces, ro, onClose, onChange, upload }: {
  open: boolean; view: BagView | null; pieces: LayPiece[]; ro: boolean; onClose: () => void;
  onChange: (patch: Partial<BagView>, msg?: string) => void;
  upload: (f: File) => Promise<string | null>;
}) {
  const t = useT();
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [pending, setPending] = useState<ImportedPiece[]>([]);   // ชิ้นจาก PSD ที่ยังจับคู่ไม่ได้
  const regions = view?.regions ?? [];
  const [sel, setSel] = useState<string | null>(null);
  const [addPiece, setAddPiece] = useState("");
  const [preview, setPreview] = useState(false);
  const [prevUrl, setPrevUrl] = useState<string | null>(null);
  const [photo, setPhoto] = useState<HTMLImageElement | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: string; corner: number | null; start: [number, number]; quad: MockRegion["quad"] } | null>(null);
  const [live, setLive] = useState<MockRegion[] | null>(null);   // ระหว่างลาก (ยังไม่บันทึก)
  const shown = live ?? regions;
  const src = view ? bagImgUrl(view.image, 1400) : null;
  const letter = new Map(pieces.map((p, i) => [p.id, letterOf(i)]));
  const resolved = new Map(resolveRegions(shown, pieces).map((r) => [r.id, r.hit]));

  useEffect(() => { if (open) { setSel(null); setPreview(false); setLive(null); setPending([]); } }, [open, view?.key]);
  useEffect(() => { if (!open || !src) { setPhoto(null); return; } let ok = true; void loadImageEl(src).then((im) => ok && setPhoto(im), () => ok && setPhoto(null)); return () => { ok = false; }; }, [open, src]);
  useEffect(() => { if (!addPiece && pieces[0]) setAddPiece(pieces[0].id); }, [pieces, addPiece]);
  // ตัวอย่างสด: ลายทดสอบลงทุกพื้นที่ + เงาจริง
  useEffect(() => {
    if (!preview || !photo) { setPrevUrl(null); return; }
    let ok = true;
    const tex = new Map(shown.map((r) => [r.id, testTexture(letter.get(resolved.get(r.id)?.id ?? "") ?? "")]));
    void loadMockExtra({ regions: shown, layers: view?.layers }).then((extra) => {
      if (!ok) return;
      const cv = renderMockup(photo, shown, (id) => { const x = tex.get(id); return x ? { texture: x } : null; }, 1000, extra);
      setPrevUrl(cv.toDataURL("image/jpeg", 0.85));
    });
    return () => { ok = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preview, photo, JSON.stringify(shown), JSON.stringify(view?.layers ?? null)]);

  const commit = (next: MockRegion[], msg?: string) => onChange({ regions: next.length ? next : undefined }, msg);
  const setLayers = (p: Partial<NonNullable<BagView["layers"]>>, msg?: string) => {
    const n = { ...(view?.layers ?? {}), ...p };
    for (const k of Object.keys(n) as (keyof typeof n)[]) if (n[k] === undefined) delete n[k];
    onChange({ layers: n.shadow || n.light || n.top ? n : undefined }, msg);
  };
  const regionOf = (ip: ImportedPiece, pieceId: string): MockRegion | null => {
    const pc = pieces.find((p) => p.id === pieceId); if (!pc) return null;
    return { id: newId("m"), piece: pc.id, name: pc.name, part: pc.part, quad: ip.quad, shade: DEFAULT_SHADE, mask: ip.mask };
  };
  const importFiles = async (files: File[]) => {
    if (!view || !files.length) return;
    setBusy("import");
    try {
      const r = await importMockLayers(files, pieces, upload);
      // ชิ้นที่จับคู่ได้: มีพื้นที่ของชิ้นนั้นอยู่แล้ว = ใส่รูปทรงให้ (คงกรอบเดิม) · ยังไม่มี = สร้างใหม่ (กรอบ = ขอบรูปทรง)
      let next = [...regions];
      const left: ImportedPiece[] = [];
      for (const ip of r.pieces) {
        if (!ip.piece) { left.push(ip); continue; }
        const i = next.findIndex((x) => x.piece === ip.piece);
        if (i >= 0) next[i] = { ...next[i], mask: ip.mask };
        else { const nr = regionOf(ip, ip.piece); if (nr) next.push(nr); }
      }
      next = next.slice(0, MAX_REGIONS);
      const layers = { ...(view.layers ?? {}), ...r.layers };
      onChange({ ...(r.photo ? { image: r.photo } : {}), regions: next.length ? next : undefined, layers: layers.shadow || layers.light || layers.top ? layers : undefined },
        t(`นำเข้าเลเยอร์แล้ว · ชิ้น ${r.pieces.length - left.length}/${r.pieces.length}`, `Layers imported · pieces ${r.pieces.length - left.length}/${r.pieces.length}`));
      setPending(left);
      setPreview(true);
      if (r.skipped.length) toast.info(t(`ข้ามชั้นที่ไม่รู้จัก: ${r.skipped.slice(0, 5).join(", ")}`, `Skipped unknown layers: ${r.skipped.slice(0, 5).join(", ")}`));
    } catch (e) { toast.error(e instanceof Error ? e.message : t("นำเข้าไม่สำเร็จ", "Import failed")); }
    setBusy(null);
  };
  const pickPending = (ip: ImportedPiece, pieceId: string) => {
    const nr = regionOf(ip, pieceId); if (!nr || regions.length >= MAX_REGIONS) return;
    commit([...regions, nr], t(`จับคู่ ${ip.layer} กับ ${nr.name} แล้ว`, `Matched ${ip.layer} to ${nr.name}`));
    setPending((c) => c.filter((x) => x !== ip));
  };
  const patch = (id: string, p: Partial<MockRegion>, msg?: string) => commit(regions.map((r) => (r.id === id ? { ...r, ...p } : r)), msg);
  const add = () => {
    const pc = pieces.find((p) => p.id === addPiece); if (!pc || regions.length >= MAX_REGIONS) return;
    const n = regions.length % 5, o = n * 0.04;
    const r: MockRegion = { id: newId("m"), piece: pc.id, name: pc.name, part: pc.part, quad: [0.3 + o, 0.3 + o, 0.7 + o, 0.3 + o, 0.7 + o, 0.7 + o, 0.3 + o, 0.7 + o], shade: DEFAULT_SHADE };
    commit([...regions, r], t(`เพิ่มพื้นที่ผ้า ${pc.name} แล้ว — ลาก 4 มุมให้ตรงชิ้นบนรูป`, `Added a fabric area for ${pc.name} — drag the 4 corners onto the piece`));
    setSel(r.id);
  };

  const pos = (e: React.PointerEvent): [number, number] => {
    const b = box.current!.getBoundingClientRect();
    return [(e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height];
  };
  const down = (e: React.PointerEvent, id: string, corner: number | null) => {
    if (ro) return;
    e.stopPropagation(); e.preventDefault();
    const r = regions.find((x) => x.id === id); if (!r) return;
    setSel(id);
    (e.target as Element).setPointerCapture?.(e.pointerId);
    drag.current = { id, corner, start: pos(e), quad: [...r.quad] as MockRegion["quad"] };
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current; if (!d) return;
    const [x, y] = pos(e), dx = x - d.start[0], dy = y - d.start[1];
    const q = [...d.quad] as MockRegion["quad"];
    const cl = (v: number) => Math.max(-0.2, Math.min(1.2, v));
    if (d.corner === null) for (let i = 0; i < 8; i += 2) { q[i] = cl(d.quad[i] + dx); q[i + 1] = cl(d.quad[i + 1] + dy); }
    else { q[d.corner * 2] = cl(x); q[d.corner * 2 + 1] = cl(y); }
    setLive(regions.map((r) => (r.id === d.id ? { ...r, quad: q } : r)));
  };
  const up = () => {
    const d = drag.current; drag.current = null;
    if (d && live) { const r = live.find((x) => x.id === d.id); if (r) patch(d.id, { quad: r.quad }); }
    setLive(null);
  };

  const cur = shown.find((r) => r.id === sel) ?? null;
  return (
    <ERPModal open={open} onClose={onClose} size="xl" loading={busy === "import"} title={`${t("ภาพจำลอง", "Mockup")} · ${view?.label ?? ""}`}
      description={t("บอกว่าผ้าของแต่ละชิ้นอยู่ตรงไหนบนรูปจริง — ลูกค้าจะเห็นผ้าของตัวเองแปะบนรูปกระเป๋าทันที (ไม่ใช้ AI · ฟรี)", "Mark where each piece's fabric sits on the real photo — customers instantly see their fabric on the bag (no AI · free)")}
      footer={<div className="flex w-full justify-end"><button type="button" onClick={onClose} className="h-9 rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-700">{t("เสร็จ", "Done")}</button></div>}>
      {!view ? <p className="py-6 text-center text-sm text-slate-500">{t("ยังไม่มีรูปด้านนี้", "No photo for this side yet")}</p> : (
        <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_17rem]">
          <div className="min-w-0">
            <div ref={box} className="relative mx-auto w-full max-w-[640px] touch-none select-none overflow-hidden rounded-lg bg-slate-100" onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={prevUrl ?? src ?? ""} alt={view.label} className="block w-full" draggable={false} />
              <svg viewBox="0 0 1 1" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
                {shown.map((r, i) => {
                  const c = COLORS[i % COLORS.length], on = r.id === sel;
                  const pts = [0, 2, 4, 6].map((k) => `${r.quad[k]},${r.quad[k + 1]}`).join(" ");
                  return <polygon key={r.id} points={pts} fill={preview ? "transparent" : `${c}33`} stroke={c} strokeWidth={on ? 0.006 : 0.003} vectorEffect="non-scaling-stroke"
                    style={{ cursor: ro ? "default" : "move", strokeWidth: on ? 3 : 1.5 }} onPointerDown={(e) => down(e, r.id, null)} />;
                })}
              </svg>
              {cur && !ro && [0, 1, 2, 3].map((k) => (
                <span key={k} onPointerDown={(e) => down(e, cur.id, k)} title={[t("บนซ้าย", "Top left"), t("บนขวา", "Top right"), t("ล่างขวา", "Bottom right"), t("ล่างซ้าย", "Bottom left")][k]}
                  className="absolute h-5 w-5 -translate-x-1/2 -translate-y-1/2 cursor-grab rounded-full border-2 border-white bg-indigo-600 shadow"
                  style={{ left: `${cur.quad[k * 2] * 100}%`, top: `${cur.quad[k * 2 + 1] * 100}%` }} />
              ))}
              {shown.map((r, i) => {
                const cx = (r.quad[0] + r.quad[2] + r.quad[4] + r.quad[6]) / 4, cy = (r.quad[1] + r.quad[3] + r.quad[5] + r.quad[7]) / 4;
                const hit = resolved.get(r.id);
                return <span key={`l${r.id}`} className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded bg-white/85 px-1 text-[11px] font-bold" style={{ left: `${cx * 100}%`, top: `${cy * 100}%`, color: COLORS[i % COLORS.length] }}>{hit ? letter.get(hit.id) : "?"}</span>;
              })}
            </div>
            <label className="mt-2 flex items-center justify-center gap-2 text-xs text-slate-600">
              <input type="checkbox" checked={preview} onChange={(e) => setPreview(e.target.checked)} /> {t("ดูตัวอย่างด้วยลายทดสอบ (ลูกศรชี้ขึ้น = ด้านบนของชิ้น)", "Preview with a test pattern (arrow up = top of the piece)")}
            </label>
          </div>
          <div className="space-y-2 text-sm">
            {!ro && (
              <div className="space-y-1.5 rounded-lg border border-violet-200 bg-violet-50/50 p-2">
                <div className="text-xs font-medium text-violet-900">{t("แบบเลเยอร์จาก Photoshop", "Layers from Photoshop")}</div>
                <div className="flex gap-1">
                  <button type="button" onClick={() => fileRef.current?.click()} disabled={!!busy} className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-lg bg-violet-600 px-2 text-xs font-medium text-white hover:bg-violet-700 disabled:opacity-50"><Icon value="i:upload" size={14} /> {busy === "import" ? t("กำลังนำเข้า…", "Importing…") : t("อัป PSD / PNG", "Upload PSD / PNG")}</button>
                  <button type="button" onClick={() => void downloadSamplePsd(pieces).catch((e) => toast.error(e instanceof Error ? e.message : t("สร้างไฟล์ไม่สำเร็จ", "Failed")))} title={t("ไฟล์ตัวอย่างที่ตั้งชื่อชั้นไว้แล้ว", "Template with named layers")} className="inline-flex h-8 items-center gap-1 rounded-lg border border-violet-200 bg-white px-2 text-xs text-violet-800 hover:bg-violet-50"><Icon value="i:download" size={14} /> {t("ไฟล์ตัวอย่าง", "Template")}</button>
                </div>
                <input ref={fileRef} type="file" multiple accept={`${PSD_ACCEPT},image/png`} className="hidden" onChange={(e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ""; void importFiles(fs); }} />
                <p className="text-[11px] leading-snug text-violet-900/80">{t("ตั้งชื่อชั้น: photo · piece-ชื่อชิ้น (หรือ piece-A) · shadow (ทำมืด) · light (เพิ่มสว่าง) · top (หูหิ้ว/ป้าย ทับบนสุด) · ทุกชั้นขนาดเท่ากัน", "Name layers: photo · piece-<piece name or letter> · shadow (darken) · light (brighten) · top (handles/labels on top) · all the same size")}</p>
                {pending.map((ip, i) => (
                  <div key={i} className="flex items-center gap-1 rounded-md bg-amber-50 p-1 text-[11px] text-amber-900">
                    <span className="min-w-0 flex-1 truncate">{t(`ชั้น “${ip.layer}” คือชิ้นไหน?`, `Which piece is “${ip.layer}”?`)}</span>
                    <select defaultValue="" onChange={(e) => e.target.value && pickPending(ip, e.target.value)} className="h-7 max-w-[8rem] rounded border border-amber-200 bg-white text-[11px]">
                      <option value="">—</option>{pieces.map((p) => <option key={p.id} value={p.id}>{letter.get(p.id)} · {p.name}</option>)}
                    </select>
                    <button type="button" onClick={() => setPending((c) => c.filter((x) => x !== ip))} aria-label={t("ข้าม", "Skip")} className="h-7 w-7 rounded text-amber-700 hover:bg-amber-100"><Icon value="i:x" size={12} /></button>
                  </div>
                ))}
                {view?.layers && (
                  <div className="space-y-1 border-t border-violet-200 pt-1.5 text-[11px] text-slate-600">
                    {(["shadow", "light", "top"] as const).map((k) => view.layers?.[k] && (
                      <div key={k} className="flex items-center gap-1">
                        <span className="flex-1">{{ shadow: t("เงา (ทำมืด)", "Shadow (darken)"), light: t("แสง (เพิ่มสว่าง)", "Light (brighten)"), top: t("ทับบนสุด", "On top") }[k]}</span>
                        <button type="button" onClick={() => setLayers({ [k]: undefined }, t("เอาชั้นออกแล้ว", "Layer removed"))} aria-label={t("เอาชั้นออก", "Remove layer")} className="h-6 w-6 rounded text-rose-500 hover:bg-rose-50"><Icon name="trash" /></button>
                      </div>
                    ))}
                    {view.layers.shadow && <label className="flex items-center gap-2">{t("ความเข้มเงา", "Shadow strength")}
                      <input type="range" min={0} max={100} defaultValue={Math.round((view.layers.k ?? 1) * 100)} key={view.layers.k ?? 1}
                        onPointerUp={(e) => setLayers({ k: Number((e.target as HTMLInputElement).value) / 100 })} onKeyUp={(e) => setLayers({ k: Number((e.target as HTMLInputElement).value) / 100 })} className="flex-1" /></label>}
                  </div>
                )}
              </div>
            )}
            {!ro && (
              <div className="flex gap-1">
                <select value={addPiece} onChange={(e) => setAddPiece(e.target.value)} className="h-9 min-w-0 flex-1 rounded-lg border border-slate-200 px-2 text-sm" aria-label={t("ชิ้น", "Piece")}>
                  {pieces.map((p) => <option key={p.id} value={p.id}>{letter.get(p.id)} · {p.name}</option>)}
                </select>
                <button type="button" onClick={add} disabled={!pieces.length || regions.length >= MAX_REGIONS} className="inline-flex h-9 items-center gap-1 rounded-lg bg-indigo-600 px-3 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-40"><Icon name="add" /> {t("เพิ่ม", "Add")}</button>
              </div>
            )}
            {!shown.length && <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-500">{t("ยังไม่มีพื้นที่ผ้า — เลือกชิ้น แล้วกด “เพิ่ม” จากนั้นลาก 4 มุมให้ตรงชิ้นนั้นบนรูป", "No fabric areas yet — pick a piece, press “Add”, then drag the 4 corners onto that piece")}</p>}
            <div className="max-h-[22rem] space-y-1.5 overflow-auto">
              {shown.map((r, i) => {
                const hit = resolved.get(r.id);
                return (
                  <div key={r.id} onClick={() => setSel(r.id)} className={`cursor-pointer rounded-lg border p-2 ${r.id === sel ? "border-indigo-300 bg-indigo-50/50" : "border-slate-200"}`}>
                    <div className="flex items-center gap-1.5">
                      <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: COLORS[i % COLORS.length] }} />
                      <span className="min-w-0 flex-1 truncate text-xs font-medium">{hit ? `${letter.get(hit.id)} · ${hit.name}` : `${r.name} · ${t("ไม่พบชิ้นนี้", "piece not found")}`}</span>
                      {r.mask && <span title={t("ตัดตามรูปทรงจาก Photoshop", "Cut to the Photoshop shape")} className="rounded-full bg-violet-100 px-1.5 text-[10px] text-violet-700">{t("รูปทรง", "Shape")}</span>}
                      {r.mask && !ro && <button type="button" onClick={(e) => { e.stopPropagation(); patch(r.id, { mask: undefined }, t("เอารูปทรงออกแล้ว (ใช้กรอบ 4 มุม)", "Shape removed (using the 4-corner frame)")); }} title={t("เอารูปทรงออก", "Remove shape")} className="h-7 w-7 rounded border border-slate-200 text-slate-500 hover:bg-slate-50"><Icon value="i:scissors-off" size={14} /></button>}
                      {!ro && <>
                        <button type="button" onClick={(e) => { e.stopPropagation(); patch(r.id, { rot: (((r.rot ?? 0) + 1) % 4) as MockRegion["rot"] }); }} title={t("หมุนผ้า 90°", "Rotate fabric 90°")} className="h-7 w-7 rounded border border-slate-200 text-slate-600 hover:bg-slate-50"><Icon value="i:rotate-clockwise" size={14} /></button>
                        <button type="button" onClick={(e) => { e.stopPropagation(); commit(regions.filter((x) => x.id !== r.id), t("ลบพื้นที่ผ้าแล้ว", "Fabric area deleted")); if (sel === r.id) setSel(null); }} aria-label={t("ลบ", "Delete")} className="h-7 w-7 rounded border border-slate-200 text-rose-500 hover:bg-rose-50"><Icon name="trash" /></button>
                      </>}
                    </div>
                    <label className="mt-1.5 flex items-center gap-2 text-[11px] text-slate-500">
                      {t("เงา", "Shade")}
                      <input type="range" min={0} max={100} value={Math.round(r.shade * 100)} disabled={ro}
                        onChange={(e) => setLive(regions.map((x) => (x.id === r.id ? { ...x, shade: Number(e.target.value) / 100 } : x)))}
                        onPointerUp={(e) => { patch(r.id, { shade: Number((e.target as HTMLInputElement).value) / 100 }); setLive(null); }}
                        onKeyUp={(e) => { patch(r.id, { shade: Number((e.target as HTMLInputElement).value) / 100 }); setLive(null); }} className="flex-1" />
                      <span className="w-8 text-right tabular-nums">{Math.round(r.shade * 100)}%</span>
                    </label>
                  </div>
                );
              })}
            </div>
            <p className="text-[11px] text-slate-400">{t("เคล็ดลับ: มุมที่ 1 = มุมบนซ้ายของชิ้น ถ้าลายกลับหัว กดหมุน · ชิ้นเดียวใส่หลายพื้นที่ได้", "Tip: corner 1 = the piece's top-left; if the pattern is upside down press rotate · one piece can have several areas")}</p>
          </div>
        </div>
      )}
    </ERPModal>
  );
}
