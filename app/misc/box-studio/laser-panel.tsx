"use client";
/**
 * 📦 Box Studio — ไฟล์ตัดเลเซอร์ (ในแผงส่งออก · เจ้าของเลือก 2026-12-21 widget + ข้อเสนอ 1–6)
 *   เลือกเครื่อง (ตาราง box_laser_profiles ใช้ร่วมกัน หรือค่าตั้งต้น) → ปรับค่าครั้งนี้ได้ (ไม่บันทึก) / บันทึกลงเครื่อง
 *   จัดลงแท่น: ตัวจัดแผ่นของกลาง (lib/box-nesting ผ่าน ./nesting.worker.ts · แบบผสม เพราะเลเซอร์ไม่ใช้บล็อก)
 *   เส้น/ไฟล์: lib/box-laser (สีชั้น · ชดเชยลำแสง · ลำดับยิง · ลบเส้นซ้อน · ปรุ) · ใบปะหน้า lib/box-laser-pdf · ZIP ของกลาง lib/zip
 *   แกะลาย: วาดลายของชิ้น (lib/box-artwork-render) เป็นภาพ ฝังในชั้นดำของ SVG ตามตำแหน่งชิ้นบนแท่น
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/components/auth";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { ConfirmDialog, ERPModal } from "@/components/modal";
import { SaveButton } from "@/components/save-button";
import { buildZip, type ZipEntry } from "@/lib/zip";
import { BOX_STUDIO_EDIT, round, type BoxDoc, type Generated, type Part } from "@/lib/box-studio";
import { fileSlug } from "@/lib/box-studio-export";
import type { BoxNestSummary, PlacedPiece } from "@/lib/box-nesting";
import { hasArtwork } from "@/lib/box-artwork";
import { drawSheetArt, loadArtAssets } from "@/lib/box-artwork-render";
import {
  LASER_COLORS, LASER_PRESETS, laserDxf, laserNestOpts, laserPaths, laserSvg, laserTestPieces, laserWarnings, pieceMatrix, validateLaserProfile,
  type CreaseMode, type EngraveImage, type LaserFormat, type LaserPath, type LaserProfile, type LayerSetting,
} from "@/lib/box-laser";
import { buildLaserCoverPdf, type LaserBedOut } from "@/lib/box-laser-pdf";
import { artSheets } from "./artwork-glue";
import { bsCall, downloadText, useLaserProfiles } from "./use-box-studio";

const PICK_KEY = "box-studio.laser-pick";
const enc = (s: string) => new TextEncoder().encode(s);

function newWorker(): Worker | null {
  try { return new Worker(new URL("./nesting.worker.ts", import.meta.url)); } catch { return null; }
}

/** ภาพลายของชิ้น (พิกัดกระดาษ) — วาดครั้งเดียวต่อรหัสชิ้น */
async function renderPartArt(doc: BoxDoc, g: Generated): Promise<{ byCode: Map<string, Omit<EngraveImage, "m">>; mirrored: boolean }> {
  const byCode = new Map<string, Omit<EngraveImage, "m">>();
  let mirrored = false;
  if (!doc.artwork || !hasArtwork(doc.artwork)) return { byCode, mirrored };
  const assets = await loadArtAssets(doc.artwork);
  for (const sh of artSheets(doc, g)) {
    const part = g.parts.find((p) => p.code === sh.partCode); if (!part) continue;
    if (!Object.keys(doc.artwork.panels).some((k) => k.startsWith(`${sh.partCode}:`)) && !doc.artwork.sheet) continue;
    const xs = part.outline.map((p) => p[0]), ys = part.outline.map((p) => p[1]);
    const x = Math.min(...xs), y = Math.min(...ys), w = Math.max(...xs) - x, h = Math.max(...ys) - y;
    const k = Math.min(10, 4000 / Math.max(w, h));
    const cv = document.createElement("canvas");
    cv.width = Math.max(1, Math.round(w * k)); cv.height = Math.max(1, Math.round(h * k));
    const ctx = cv.getContext("2d"); if (!ctx) continue;
    drawSheetArt(ctx, sh, doc.artwork, assets, { k, ox: x, oy: y, paperSpace: true, clip: "panel" });
    byCode.set(sh.partCode, { href: cv.toDataURL("image/png"), x, y, w, h });
    if (sh.mirrored) mirrored = true;
  }
  return { byCode, mirrored };
}

export function LaserPanel({ doc, g, canExport, name, version, skipped = [] }: { doc: BoxDoc; g: Generated; canExport: boolean; name: string; version: number; skipped?: { th: string; take: number; of: number }[] }) {
  const t = useT();
  const toast = useToast();
  const { can } = useAuth();
  const canEdit = can(BOX_STUDIO_EDIT);
  const profiles = useLaserProfiles();
  const [pick, setPick] = useState<string>("preset:1");
  useEffect(() => { try { const s = localStorage.getItem(PICK_KEY); if (s) setPick(s); } catch { /* ไม่มี */ } }, []);
  const chosen: LaserProfile = useMemo(() => {
    if (pick.startsWith("preset:")) return LASER_PRESETS[Number(pick.slice(7))] ?? LASER_PRESETS[1];
    return profiles.active.find((p) => p.id === pick) ?? LASER_PRESETS[1];
  }, [pick, profiles.active]);
  const [cur, setCur] = useState<LaserProfile>(chosen);
  useEffect(() => { setCur(chosen); }, [chosen]);
  const dirty = JSON.stringify({ ...cur, settings: cur.settings ?? null }) !== JSON.stringify({ ...chosen, settings: chosen.settings ?? null });
  const set = (patch: Partial<LaserProfile>) => setCur((c) => ({ ...c, ...patch }));
  const choose = (v: string) => { setPick(v); try { localStorage.setItem(PICK_KEY, v); } catch { /* เต็ม */ } };

  const [sets, setSets] = useState(1);
  const art = hasArtwork(doc.artwork);
  const [engrave, setEngrave] = useState(true);
  const warn = laserWarnings(cur);
  const valid = validateLaserProfile(cur as unknown as Record<string, unknown>);

  // ── จัดลงแท่น (worker · หน่วง 500 มิลลิวินาทีหลังแก้ค่า) ──
  const [nest, setNest] = useState<BoxNestSummary | null>(null);
  const [nesting, setNesting] = useState(false);
  const [nestErr, setNestErr] = useState<string | null>(null);
  const wRef = useRef<Worker | null>(null);
  const nestKey = JSON.stringify([g.parts.map((p) => [p.code, p.outline, p.perSet]), cur.bed_w, cur.bed_h, cur.margin, cur.gap, sets]);
  useEffect(() => {
    if (!canExport || !valid.ok) { setNest(null); return; }
    const id = setTimeout(() => {
      wRef.current?.terminate();
      const w = newWorker();
      if (!w) { setNestErr(t("เบราว์เซอร์นี้จัดลงแท่นไม่ได้", "This browser can't run the nesting")); return; }
      wRef.current = w; setNesting(true); setNestErr(null);
      w.onmessage = (e: MessageEvent<{ type: string; result?: BoxNestSummary; message?: string }>) => {
        if (e.data.type === "done") { setNest(e.data.result ?? null); setNesting(false); w.terminate(); }
        if (e.data.type === "error") { setNestErr(e.data.message ?? "error"); setNesting(false); w.terminate(); }
      };
      w.postMessage({ kind: "plan", parts: g.parts as Part[], opts: laserNestOpts(cur, sets), mode: "mixed" });
    }, 500);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nestKey, canExport, valid.ok]);
  useEffect(() => () => wRef.current?.terminate(), []);

  const beds = useMemo(() => (nest?.patterns ?? []).map((pt, i) => ({ index: i, count: pt.count, pieces: pt.pieces, ...laserPaths(pt.pieces, cur) })), [nest, cur]);
  const [view, setView] = useState(0);
  const bed = beds[Math.min(view, Math.max(0, beds.length - 1))];
  const totalBeds = beds.reduce((s, b) => s + b.count, 0);
  const base = `${fileSlug(name)}-v${version}-laser`;
  const [busy, setBusy] = useState<string | null>(null);

  const engraveFor = async () => (art && engrave ? renderPartArt(doc, g) : { byCode: new Map<string, Omit<EngraveImage, "m">>(), mirrored: false });
  const imagesOf = (pieces: PlacedPiece[], byCode: Map<string, Omit<EngraveImage, "m">>): EngraveImage[] => pieces.flatMap((pc) => {
    const im = byCode.get(pc.code); const part = g.parts.find((p) => p.code === pc.code);
    const mtx = im && part ? pieceMatrix(part, pc) : null;
    return im && mtx ? [{ ...im, m: mtx }] : [];
  });
  const fmts = (f: LaserFormat): ("svg" | "dxf")[] => (f === "both" ? ["svg", "dxf"] : [f]);
  const bedFile = (i: number, count: number) => `${base}-bed${String(i + 1).padStart(2, "0")}${count > 1 ? `-x${count}` : ""}`;

  const coverPdf = async (outs: LaserBedOut[], mirroredArt: boolean, test = false) =>
    buildLaserCoverPdf({ title: name || "box", version, material: doc.material, sets: test ? 1 : sets, files: outs.map((o) => o.file), engrave: art && engrave && cur.format !== "dxf", mirroredArt, test, skipped: test ? [] : skipped.map((s) => (s.take ? `${s.th} (ตัด ${s.take} จาก ${s.of} ต่อชุด)` : `${s.th} (ไม่ตัด)`)) }, cur, outs);

  const downloadAll = async () => {
    if (!beds.length) return;
    setBusy("zip");
    try {
      const { byCode, mirrored } = await engraveFor();
      const entries: ZipEntry[] = [];
      const outs: LaserBedOut[] = [];
      for (const b of beds) {
        const nm = bedFile(b.index, b.count);
        for (const f of fmts(cur.format)) {
          entries.push({ name: `${nm}.${f}`, data: enc(f === "svg" ? laserSvg(b.paths, cur.bed_w, cur.bed_h, { title: nm, engrave: imagesOf(b.pieces, byCode) }) : laserDxf(b.paths, cur.bed_w, cur.bed_h)) });
        }
        outs.push({ index: b.index, count: b.count, paths: b.paths, stats: b.stats, file: `${nm}.${fmts(cur.format).join(" / .")}` });
      }
      const pdf = await coverPdf(outs, mirrored);
      entries.push({ name: `${base}-ใบปะหน้า.pdf`, data: new Uint8Array(await pdf.arrayBuffer()) });
      const zip = buildZip(entries);
      downloadText(new Blob([zip.buffer as ArrayBuffer], { type: "application/zip" }), `${base}.zip`, "application/zip");
      toast.success(t(`ดาวน์โหลดแล้ว ${beds.length} แบบแผ่น (ยิงรวม ${totalBeds} แผ่น) + ใบปะหน้า`, `Downloaded ${beds.length} bed layouts (${totalBeds} beds) + cover sheet`));
    } catch (e) {
      toast.error(t("ทำไฟล์ไม่สำเร็จ ลองใหม่อีกครั้ง", "Couldn't build the files. Try again.") + (e instanceof Error ? ` (${e.message})` : ""));
    } finally { setBusy(null); }
  };
  const downloadTest = async () => {
    setBusy("test");
    try {
      const pieces = laserTestPieces(cur.margin);
      const r = laserPaths(pieces, cur);
      const nm = `${base}-test`;
      const entries: ZipEntry[] = fmts(cur.format).map((f) => ({ name: `${nm}.${f}`, data: enc(f === "svg" ? laserSvg(r.paths, cur.bed_w, cur.bed_h, { title: nm }) : laserDxf(r.paths, cur.bed_w, cur.bed_h)) }));
      const pdf = await coverPdf([{ index: 0, count: 1, paths: r.paths, stats: r.stats, file: nm }], false, true);
      entries.push({ name: `${nm}-ใบปะหน้า.pdf`, data: new Uint8Array(await pdf.arrayBuffer()) });
      downloadText(new Blob([buildZip(entries).buffer as ArrayBuffer], { type: "application/zip" }), `${nm}.zip`, "application/zip");
    } finally { setBusy(null); }
  };
  const downloadCover = async () => {
    setBusy("pdf");
    try {
      const { mirrored } = await engraveFor();
      const pdf = await coverPdf(beds.map((b) => ({ index: b.index, count: b.count, paths: b.paths, stats: b.stats, file: `${bedFile(b.index, b.count)}.${fmts(cur.format).join(" / .")}` })), mirrored);
      downloadText(pdf, `${base}-ใบปะหน้า.pdf`, "application/pdf");
    } finally { setBusy(null); }
  };

  // ── เครื่อง: บันทึก / ลบ / กู้คืน ──
  const [editOpen, setEditOpen] = useState(false);
  const isDb = !pick.startsWith("preset:");
  const saveToMachine = async (p: LaserProfile, asNew: boolean) => {
    const body = { name: p.name, name_en: p.name_en ?? null, bed_w: p.bed_w, bed_h: p.bed_h, format: p.format, kerf: p.kerf, crease_mode: p.crease_mode, perf_cut: p.perf_cut, perf_gap: p.perf_gap, margin: p.margin, gap: p.gap, dedupe: p.dedupe, settings: p.settings ?? null, note: p.note ?? null };
    const r = asNew || !isDb ? await bsCall<{ id: string }>("/api/box-studio/laser-profiles", "POST", body) : await bsCall(`/api/box-studio/laser-profiles/${pick}`, "PATCH", body);
    if (r.error) { toast.error(r.error); return false; }
    await profiles.reload();
    const newId = (r.data as { id?: string } | undefined)?.id;
    if ((asNew || !isDb) && newId) choose(newId);
    toast.success(t("บันทึกค่าเครื่องแล้ว", "Machine settings saved"));
    return true;
  };
  const [delOpen, setDelOpen] = useState(false);
  const remove = async () => {
    const id = pick;
    const r = await bsCall(`/api/box-studio/laser-profiles/${id}`, "DELETE");
    setDelOpen(false);
    if (r.error) { toast.error(r.error); return; }
    choose("preset:1"); await profiles.reload();
    toast.undo(t("ย้ายเครื่องไปถังขยะแล้ว", "Machine moved to the bin"), async () => { await bsCall(`/api/box-studio/laser-profiles/${id}`, "PATCH", { is_active: true }); await profiles.reload(); choose(id); });
  };
  const restore = async (id: string) => { const r = await bsCall(`/api/box-studio/laser-profiles/${id}`, "PATCH", { is_active: true }); if (r.error) toast.error(r.error); else { await profiles.reload(); toast.success(t("กู้คืนแล้ว", "Restored")); } };

  const inp = "h-7 w-16 rounded border border-slate-200 px-1.5 text-right text-xs tabular-nums focus:border-indigo-400 focus:outline-none";
  const btn = "flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-xs hover:bg-slate-50 disabled:opacity-40";
  const num = (v: string, d: number) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
  const creaseLabel: Record<CreaseMode, string> = { score: t("ยิงเบา (ไม่ทะลุ) สีน้ำเงิน", "Score (blue, not through)"), perf: t("ปรุเป็นเส้นประ", "Perforate (dashed cut)"), off: t("ไม่ใส่ (พับมือเอง)", "None (fold by hand)") };

  return (
    <div className="space-y-1.5 rounded-lg border border-slate-200 p-2 text-xs">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="flex items-center gap-1 font-medium text-slate-700"><Icon value="i:flame" />{t("ไฟล์ตัดเลเซอร์", "Laser cutting files")}</span>
        <select value={pick} onChange={(e) => choose(e.target.value)} className="h-7 max-w-[220px] rounded border border-slate-200 px-1 text-xs" aria-label={t("เครื่อง", "Machine")}>
          {profiles.active.length > 0 && <optgroup label={t("เครื่องที่บันทึกไว้", "Saved machines")}>{profiles.active.map((p) => <option key={p.id} value={p.id}>{t(p.name, p.name_en || p.name)}</option>)}</optgroup>}
          <optgroup label={t("ค่าตั้งต้น", "Defaults")}>{LASER_PRESETS.map((p, i) => <option key={i} value={`preset:${i}`}>{t(p.name, p.name_en || p.name)}</option>)}</optgroup>
        </select>
        {canEdit && <button type="button" onClick={() => setEditOpen(true)} className={btn}><Icon value="i:settings" />{isDb ? t("แก้เครื่อง", "Edit machine") : t("บันทึกเป็นเครื่อง", "Save as machine")}</button>}
      </div>
      <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
        <label className="flex items-center gap-1.5"><span className="w-24 shrink-0 text-slate-500">{t("แท่น (มม.)", "Bed (mm)")}</span>
          <input className={inp} value={cur.bed_w} inputMode="decimal" onChange={(e) => set({ bed_w: num(e.target.value, cur.bed_w) })} aria-label={t("กว้างแท่น", "Bed width")} />×
          <input className={inp} value={cur.bed_h} inputMode="decimal" onChange={(e) => set({ bed_h: num(e.target.value, cur.bed_h) })} aria-label={t("ยาวแท่น", "Bed height")} /></label>
        <div className="flex items-center gap-1.5"><span className="w-24 shrink-0 text-slate-500">{t("โปรแกรม", "Software")}</span>
          {([["svg", "LightBurn (SVG)"], ["dxf", "RDWorks (DXF)"], ["both", t("ทั้งสอง", "Both")]] as const).map(([k, l]) => (
            <button key={k} type="button" onClick={() => set({ format: k })} className={`rounded border px-1.5 py-0.5 text-[11px] ${cur.format === k ? "border-indigo-400 bg-indigo-50 text-indigo-700" : "border-slate-200"}`}>{l}</button>))}
        </div>
        <label className="flex items-center gap-1.5"><span className="w-24 shrink-0 text-slate-500">{t("รอยพับ", "Creases")}</span>
          <select value={cur.crease_mode} onChange={(e) => set({ crease_mode: e.target.value as CreaseMode })} className="h-7 flex-1 rounded border border-slate-200 px-1 text-xs">
            {(["score", "perf", "off"] as CreaseMode[]).map((k) => <option key={k} value={k}>{creaseLabel[k]}</option>)}
          </select></label>
        {cur.crease_mode === "perf" && <label className="flex items-center gap-1.5"><span className="w-24 shrink-0 text-slate-500">{t("ตัด / เว้น", "Cut / skip")}</span>
          <input className={inp} value={cur.perf_cut} inputMode="decimal" onChange={(e) => set({ perf_cut: num(e.target.value, cur.perf_cut) })} aria-label={t("ระยะตัด", "Cut length")} />/
          <input className={inp} value={cur.perf_gap} inputMode="decimal" onChange={(e) => set({ perf_gap: num(e.target.value, cur.perf_gap) })} aria-label={t("ระยะเว้น", "Skip length")} /><span className="text-slate-400">{t("มม.", "mm")}</span></label>}
        <label className="flex items-center gap-1.5" title={t("ความกว้างรอยไหม้ของลำแสง — ขอบนอกขยายครึ่งหนึ่ง รูหดครึ่งหนึ่ง ชิ้นได้ขนาดตรง", "Beam kerf width — outlines grow by half, holes shrink by half")}>
          <span className="w-24 shrink-0 text-slate-500">{t("ชดเชยลำแสง", "Kerf")}</span>
          <input className={inp} value={cur.kerf} inputMode="decimal" onChange={(e) => set({ kerf: num(e.target.value, cur.kerf) })} /><span className="text-slate-400">{t("มม.", "mm")}</span></label>
        <label className="flex items-center gap-1.5"><span className="w-24 shrink-0 text-slate-500">{t("ขอบ / ห่างชิ้น", "Margin / gap")}</span>
          <input className={inp} value={cur.margin} inputMode="decimal" onChange={(e) => set({ margin: num(e.target.value, cur.margin) })} aria-label={t("ขอบแท่น", "Bed margin")} />/
          <input className={inp} value={cur.gap} inputMode="decimal" onChange={(e) => set({ gap: num(e.target.value, cur.gap) })} aria-label={t("ระยะห่างชิ้น", "Gap")} /><span className="text-slate-400">{t("มม.", "mm")}</span></label>
        <label className="flex items-center gap-1.5"><span className="w-24 shrink-0 text-slate-500">{t("จำนวน", "Quantity")}</span>
          <input className={inp} value={sets} inputMode="numeric" onChange={(e) => setSets(Math.max(1, Math.min(10000, Math.round(num(e.target.value, 1)))))} /><span className="text-slate-400">{t("ชุด", "sets")}</span>
          {doc.quantity > 1 && sets !== doc.quantity && <button type="button" onClick={() => setSets(doc.quantity)} className="text-[11px] text-indigo-600 hover:underline">{t(`ใช้ยอดผลิต ${doc.quantity}`, `Use run ${doc.quantity}`)}</button>}</label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-1.5"><input type="checkbox" className="h-4 w-4 accent-indigo-600" checked={cur.dedupe} onChange={(e) => set({ dedupe: e.target.checked })} />{t("ลบเส้นซ้อน (ยิงครั้งเดียว)", "Remove duplicate lines")}</label>
        {art && <label className="flex items-center gap-1.5" title={cur.format === "dxf" ? t("ลายแกะไปได้เฉพาะไฟล์ SVG", "Engraving only goes into SVG") : undefined}>
          <input type="checkbox" className="h-4 w-4 accent-indigo-600" checked={engrave} disabled={cur.format === "dxf"} onChange={(e) => setEngrave(e.target.checked)} />{t("ลายบนกล่อง → ชั้นแกะ (ดำ)", "Artwork → engrave layer (black)")}</label>}
        {dirty && <span className="text-[11px] text-amber-700">{t("ปรับค่าครั้งนี้ (ยังไม่บันทึกลงเครื่อง)", "Adjusted for this export (not saved to the machine)")}</span>}
      </div>
      {!valid.ok && <div className="rounded bg-rose-50 px-2 py-1 text-[11px] text-rose-700">{valid.errors.join(" · ")}</div>}
      {warn.map((w, i) => <div key={i} className="rounded bg-amber-50 px-2 py-1 text-[11px] text-amber-800">{t(w.th, w.en)}</div>)}
      {!canExport && <div className="rounded bg-rose-50 px-2 py-1 text-[11px] text-rose-700">{t("แก้ข้อผิดพลาดของแบบก่อน แล้วจะจัดลงแท่นให้", "Fix the design errors first, then the bed layout appears")}</div>}

      {canExport && valid.ok && <div className="rounded-md border border-slate-100 bg-slate-50 p-1.5">
        <div className="flex flex-wrap items-center gap-2 pb-1 text-[11px] text-slate-600">
          {nesting ? <span>{t("กำลังจัดลงแท่น…", "Laying out on the bed…")}</span>
            : nestErr ? <span className="text-rose-600">{nestErr}</span>
            : nest && !nest.ok ? <span className="text-rose-600">{t(`ชิ้นใหญ่กว่าแท่น: ${nest.failed.join(", ")}`, `Parts larger than the bed: ${nest.failed.join(", ")}`)}</span>
            : bed ? <>
              <span className="font-medium text-slate-700">{t(`${totalBeds} แผ่นเครื่อง · ใช้พื้นที่ ${nest?.efficiency ?? 0}%`, `${totalBeds} beds · ${nest?.efficiency ?? 0}% used`)}</span>
              {beds.length > 1 && <span className="flex items-center gap-1">
                <button type="button" onClick={() => setView((v) => Math.max(0, v - 1))} className="rounded px-1 hover:bg-white" aria-label={t("แผ่นก่อน", "Previous")}><Icon value="i:chevron-left" /></button>
                {t(`แบบแผ่น ${bed.index + 1}/${beds.length} (ยิง ${bed.count})`, `Layout ${bed.index + 1}/${beds.length} (×${bed.count})`)}
                <button type="button" onClick={() => setView((v) => Math.min(beds.length - 1, v + 1))} className="rounded px-1 hover:bg-white" aria-label={t("แผ่นถัดไป", "Next")}><Icon value="i:chevron-right" /></button></span>}
              <span>{t(`ตัด ${round(bed.stats.cut / 1000, 2)} ม. · ยิงเบา ${round(bed.stats.score / 1000, 2)} ม.`, `Cut ${round(bed.stats.cut / 1000, 2)} m · score ${round(bed.stats.score / 1000, 2)} m`)}{bed.stats.removed ? t(` · ลบเส้นซ้อน ${round(bed.stats.removed, 0)} มม.`, ` · ${round(bed.stats.removed, 0)} mm duplicates removed`) : ""}</span>
            </> : null}
        </div>
        {bed && <BedPreview paths={bed.paths} w={cur.bed_w} h={cur.bed_h} />}
        <div className="flex flex-wrap gap-3 pt-1 text-[11px] text-slate-500">
          {(["CUT", "SCORE"] as const).map((k) => <span key={k} className="flex items-center gap-1"><span className="inline-block h-0.5 w-3.5" style={{ background: LASER_COLORS[k].hex }} />{t(LASER_COLORS[k].th, LASER_COLORS[k].en)}</span>)}
          {art && engrave && cur.format !== "dxf" && <span className="flex items-center gap-1"><span className="inline-block h-0.5 w-3.5 bg-black" />{t("แกะลาย", "Engrave")}</span>}
          <span>{t("ลำดับยิง: รูด้านใน → รอยพับ → ขอบนอก", "Order: inner → creases → outline")}</span>
        </div>
      </div>}

      <div className="flex flex-wrap gap-1.5">
        <button type="button" disabled={!bed || !!busy || !valid.ok} onClick={downloadAll} className={`${btn} border-indigo-300 bg-indigo-50 text-indigo-700`}><Icon value="i:download" />{busy === "zip" ? "…" : t("ดาวน์โหลดไฟล์เลเซอร์ (ZIP)", "Download laser files (ZIP)")}</button>
        <button type="button" disabled={!!busy || !valid.ok} onClick={downloadTest} className={btn}><Icon value="i:flask" />{busy === "test" ? "…" : t("ชิ้นทดสอบ 40×20", "Test piece 40×20")}</button>
        <button type="button" disabled={!bed || !!busy || !valid.ok} onClick={downloadCover} className={btn}><Icon value="i:file-type-pdf" />{busy === "pdf" ? "…" : t("ใบปะหน้าช่าง (PDF)", "Operator sheet (PDF)")}</button>
      </div>
      <p className="text-[11px] text-slate-400">{t("ZIP มีไฟล์แยกต่อแบบแผ่น (ชื่อบอกว่าต้องยิงกี่แผ่น) + ใบปะหน้า · ชดเชยลำแสงใส่ในไฟล์แล้ว ให้ปิดการชดเชยในโปรแกรมเลเซอร์", "The ZIP has one file per bed layout (name shows how many to run) + cover sheet · kerf is already in the file — turn off kerf in the laser software")}</p>

      {editOpen && <MachineModal initial={cur} isDb={isDb} trash={profiles.trash} onClose={() => setEditOpen(false)} onSave={async (p, asNew) => { if (await saveToMachine(p, asNew)) setEditOpen(false); }}
        onDelete={isDb ? () => { setEditOpen(false); setDelOpen(true); } : undefined} onRestore={restore} />}
      <ConfirmDialog open={delOpen} onClose={() => setDelOpen(false)} onConfirm={remove} variant="danger" title={t("ลบเครื่องนี้?", "Delete this machine?")}
        message={t(`ย้าย "${cur.name}" ไปถังขยะ (กู้คืนได้)`, `Move "${cur.name}" to the bin (can be restored)`)} confirmText={t("ลบ", "Delete")} />
    </div>
  );
}

function BedPreview({ paths, w, h }: { paths: LaserPath[]; w: number; h: number }) {
  const sw = Math.max(w, h) / 400;
  return (
    <svg viewBox={`${-sw} ${-sw} ${w + 2 * sw} ${h + 2 * sw}`} className="max-h-72 w-full rounded bg-white" role="img" aria-label="bed preview">
      <rect x={0} y={0} width={w} height={h} fill="none" stroke="#cbd5e1" strokeWidth={sw} strokeDasharray={`${sw * 4} ${sw * 3}`} />
      {paths.map((x, i) => x.dashes
        ? <path key={i} d={x.dashes.map(([a, b]) => `M${a[0]} ${a[1]}L${b[0]} ${b[1]}`).join("")} stroke={LASER_COLORS[x.layer].hex} strokeWidth={sw} fill="none" />
        : <path key={i} d={`M${x.pts.map((q) => `${q[0]} ${q[1]}`).join("L")}${x.closed ? "Z" : ""}`} stroke={LASER_COLORS[x.layer].hex} strokeWidth={sw} fill="none" />)}
    </svg>
  );
}

/** แก้/บันทึกค่าเครื่อง (ชื่อ 2 ภาษา · แท่น · ไฟล์ · รอยพับ · ค่าพลัง/ความเร็วแนะนำ · หมายเหตุ) + ถังขยะ */
function MachineModal({ initial, isDb, trash, onClose, onSave, onDelete, onRestore }: {
  initial: LaserProfile; isDb: boolean; trash: (LaserProfile & { id: string })[];
  onClose: () => void; onSave: (p: LaserProfile, asNew: boolean) => Promise<void>; onDelete?: () => void; onRestore: (id: string) => void;
}) {
  const t = useT();
  const [p, setP] = useState<LaserProfile>(initial);
  const [saving, setSaving] = useState(false);
  const v = validateLaserProfile(p as unknown as Record<string, unknown>);
  const dirty = JSON.stringify(p) !== JSON.stringify(initial);
  const ls = (k: "cut" | "score" | "engrave"): LayerSetting => p.settings?.[k] ?? { power: null, speed: null, passes: null };
  const setLs = (k: "cut" | "score" | "engrave", patch: Partial<LayerSetting>) => setP((x) => ({ ...x, settings: { ...(x.settings ?? {}), [k]: { ...ls(k), ...patch } } }));
  const nn = (s: string) => (s.trim() === "" ? null : Number.isFinite(Number(s)) ? Number(s) : null);
  const inp = "h-8 w-full rounded-md border border-slate-200 px-2 text-sm focus:border-indigo-400 focus:outline-none";
  const save = async (asNew: boolean) => { if (!v.ok) return; setSaving(true); try { await onSave(p, asNew); } finally { setSaving(false); } };
  return (
    <ERPModal open onClose={onClose} title={isDb ? t("แก้ค่าเครื่องเลเซอร์", "Edit laser machine") : t("บันทึกเป็นเครื่องใหม่", "Save as new machine")} size="md" hasUnsavedChanges={dirty}
      footer={<div className="flex flex-wrap items-center justify-between gap-2">
        {onDelete ? <button type="button" onClick={onDelete} className="flex items-center gap-1 text-xs text-rose-600 hover:underline"><Icon value="i:trash" />{t("ลบเครื่อง", "Delete machine")}</button> : <span />}
        <div className="flex gap-2">
          {isDb && <button type="button" disabled={!v.ok || saving} onClick={() => save(true)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm disabled:opacity-40">{t("บันทึกเป็นเครื่องใหม่", "Save as new")}</button>}
          <SaveButton onSave={() => save(false)} saving={saving} disabled={!v.ok} label={t("บันทึก", "Save")} />
        </div>
      </div>}>
      <div className="space-y-3 text-xs">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <label className="block"><span className="text-slate-500">{t("ชื่อเครื่อง", "Machine name")}</span><input className={inp} value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} /></label>
          <label className="block"><span className="text-slate-500">{t("ชื่ออังกฤษ", "English name")}</span><input className={inp} value={p.name_en ?? ""} onChange={(e) => setP({ ...p, name_en: e.target.value })} /></label>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {([["bed_w", t("แท่นกว้าง มม.", "Bed width mm")], ["bed_h", t("แท่นยาว มม.", "Bed height mm")], ["kerf", t("ชดเชยลำแสง มม.", "Kerf mm")], ["margin", t("ขอบแท่น มม.", "Margin mm")], ["gap", t("ห่างชิ้น มม.", "Gap mm")], ["perf_cut", t("ปรุ: ตัด มม.", "Perf cut mm")], ["perf_gap", t("ปรุ: เว้น มม.", "Perf skip mm")]] as const).map(([k, l]) => (
            <label key={k} className="block"><span className="text-slate-500">{l}</span><input className={inp} inputMode="decimal" value={p[k]} onChange={(e) => setP({ ...p, [k]: Number(e.target.value) })} /></label>))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-slate-500">{t("ไฟล์", "File")}</span>
          {(["svg", "dxf", "both"] as LaserFormat[]).map((f) => <button key={f} type="button" onClick={() => setP({ ...p, format: f })} className={`rounded border px-2 py-0.5 ${p.format === f ? "border-indigo-400 bg-indigo-50 text-indigo-700" : "border-slate-200"}`}>{f === "both" ? "SVG + DXF" : f.toUpperCase()}</button>)}
          <span className="ml-2 text-slate-500">{t("รอยพับ", "Creases")}</span>
          <select value={p.crease_mode} onChange={(e) => setP({ ...p, crease_mode: e.target.value as CreaseMode })} className="h-7 rounded border border-slate-200 px-1">
            <option value="score">{t("ยิงเบา", "Score")}</option><option value="perf">{t("ปรุ", "Perforate")}</option><option value="off">{t("ไม่ใส่", "None")}</option>
          </select>
          <label className="ml-2 flex items-center gap-1"><input type="checkbox" className="h-4 w-4 accent-indigo-600" checked={p.dedupe} onChange={(e) => setP({ ...p, dedupe: e.target.checked })} />{t("ลบเส้นซ้อน", "Remove duplicates")}</label>
        </div>
        <div>
          <div className="mb-1 font-medium text-slate-700">{t("ค่าเครื่องแนะนำ (ไปอยู่ในใบปะหน้าช่าง · เว้นว่างได้)", "Suggested settings (printed on the operator sheet · optional)")}</div>
          <table className="w-full text-xs"><thead><tr className="text-left text-slate-500"><th className="py-1 font-normal">{t("ชั้น", "Layer")}</th><th className="font-normal">{t("กำลัง %", "Power %")}</th><th className="font-normal">{t("ความเร็ว มม./วิ", "Speed mm/s")}</th><th className="font-normal">{t("รอบ", "Passes")}</th></tr></thead>
            <tbody>{([["cut", t("ตัดขาด", "Cut")], ["score", t("ยิงเบา", "Score")], ["engrave", t("แกะลาย", "Engrave")]] as const).map(([k, l]) => (
              <tr key={k}><td className="py-0.5 pr-2">{l}</td>
                {(["power", "speed", "passes"] as const).map((f) => <td key={f} className="pr-1"><input className={inp} inputMode="decimal" value={ls(k)[f] ?? ""} onChange={(e) => setLs(k, { [f]: nn(e.target.value) })} /></td>)}</tr>))}</tbody></table>
        </div>
        <label className="block"><span className="text-slate-500">{t("หมายเหตุ", "Note")}</span><textarea className="w-full rounded-md border border-slate-200 px-2 py-1 text-sm" rows={2} value={p.note ?? ""} onChange={(e) => setP({ ...p, note: e.target.value })} /></label>
        {!v.ok && <div className="rounded bg-rose-50 px-2 py-1 text-rose-700">{v.errors.join(" · ")}</div>}
        {trash.length > 0 && <details className="rounded border border-slate-100 px-2 py-1"><summary className="cursor-pointer text-slate-500">{t(`ถังขยะ (${trash.length})`, `Bin (${trash.length})`)}</summary>
          {trash.map((x) => <div key={x.id} className="flex items-center justify-between py-0.5"><span>{t(x.name, x.name_en || x.name)}</span><button type="button" onClick={() => onRestore(x.id)} className="text-indigo-600 hover:underline">{t("กู้คืน", "Restore")}</button></div>)}
        </details>}
      </div>
    </ERPModal>
  );
}
