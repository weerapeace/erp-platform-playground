"use client";
/**
 * 🖼 แยกเลเยอร์จากไฟล์ Photoshop (.psd) — ส่วนหนึ่งของตัวแยกชิ้นจากไฟล์ออกแบบ (components/vector-splitter เปิดตัวนี้เองเมื่อเจอ .psd)
 *   อ่านไฟล์ในเครื่องผู้ใช้ (ไฟล์ใหญ่ก็ได้ · ไม่อัปไฟล์ PSD) → รายการเลเยอร์มีรูปย่อ → ติ๊กเลือก
 *   → กลุ่ม (โฟลเดอร์) เลือกได้ "รวมเป็นรูปเดียว" หรือ "แยกทีละเลเยอร์"
 *   → แต่ละชิ้นเป็น PNG พื้นใส (ตัดขอบว่าง) เข้าอัลบั้มย่อยชื่อไฟล์ ในอัลบั้มที่เลือก
 *   → (ตัวเลือกรูปที่รองรับ เช่น ตัวออกแบบการ์ด) วางลงงานตามตำแหน่งเดิมใน PSD + ตั้งเลเยอร์ล่างสุดเป็นพื้นได้
 * เจ้าของเลือก widget 2026-11-29 ข้อ 1, 2, 3, 5 · ตรรกะ = lib/psd-layers (มีเทสต์) · ตัวอ่าน = ./read (ag-psd ใน public/vendor)
 * ห้ามใช้เมื่อ: ไฟล์ .ai/.eps/.pdf/.svg → ตัวแยกชิ้นเวกเตอร์ (หาชิ้นจากช่องว่าง) · รูป JPG/PNG ธรรมดา → อัปโหลดปกติ
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useToast } from "@/components/toast";
import { ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { AlbumSelect } from "@/components/album-picker";
import { UploadProgress, type UploadProgressState } from "@/components/upload-progress";
import { useFileDrop, FileDropHint } from "@/components/file-drop";
import { SMALL_UPLOAD_BYTES } from "@/lib/media-upload-limits";
import { safeFileName } from "@/lib/vector-split";
import {
  PSD_ACCEPT, alphaBounds, defaultTicks, fitLong, guessBackground, hiddenByParent, isPsdFile, nodeBounds, psdUnits, type PsdLayout,
} from "@/lib/psd-layers";
import { openPsd, type OpenedPsd } from "./read";
import type { AssetCollection } from "@/app/api/assets/collections/route";
import type { AssetRow } from "@/app/api/assets/shared";

const CHECKER = { backgroundImage: "linear-gradient(45deg,#eef0f3 25%,transparent 25%),linear-gradient(-45deg,#eef0f3 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#eef0f3 75%),linear-gradient(-45deg,transparent 75%,#eef0f3 75%)", backgroundSize: "16px 16px", backgroundPosition: "0 0,0 8px,8px -8px,-8px 0" };
const SIZE_OPTS = [{ v: 1024, label: "1024" }, { v: 2048, label: "2048" }, { v: 4096, label: "เท่าจริง" }] as const;
const THUMB = 44;
type Result = { ok: number; failed: { name: string; error: string }[]; album: string | null };

export function PsdSplitterModal({ initialFile, collections, defaultCollectionId, actor, canPlace = false, onClose, onDone, onOtherFile }: {
  initialFile?: File | null; collections: AssetCollection[]; defaultCollectionId?: string | null; actor?: string | null;
  /** ที่เปิดมารับ "วางตามตำแหน่งเดิม" ได้ (เช่น ตัวออกแบบการ์ด) = มีตัวเลือกวางลงงาน + ตั้งพื้น */
  canPlace?: boolean;
  onClose: () => void;
  /** saved = PNG ที่บันทึกสำเร็จ · layout = ผังวางตามตำแหน่งเดิม (เฉพาะเลือก "วางลงงาน") */
  onDone: (saved: AssetRow[], layout?: PsdLayout) => void;
  /** ผู้ใช้เปลี่ยนเป็นไฟล์ที่ไม่ใช่ PSD → ให้ตัวแยกชิ้นเวกเตอร์รับต่อ */
  onOtherFile?: (f: File) => void;
}) {
  const toast = useToast();
  const [file, setFile] = useState<File | null>(initialFile ?? null);
  const [psd, setPsd] = useState<OpenedPsd | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [split, setSplit] = useState<Set<string>>(new Set());   // กลุ่มที่ "แยกทีละเลเยอร์"
  const [ticks, setTicks] = useState<Set<string>>(new Set());
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [bgCand, setBgCand] = useState<string | null>(null);   // เลเยอร์ล่างสุดที่คลุมเต็มแผ่น (เดาให้)
  const [bgOn, setBgOn] = useState(true);
  const [place, setPlace] = useState(canPlace);
  const [size, setSize] = useState<number>(2048);
  const [albumId, setAlbumId] = useState<string>(defaultCollectionId ?? "");
  const [subAlbum, setSubAlbum] = useState(true);
  const [extraCols, setExtraCols] = useState<AssetCollection[]>([]);
  const [progress, setProgress] = useState<UploadProgressState | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [saved, setSaved] = useState<AssetRow[]>([]);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const cols = useMemo(() => [...collections, ...extraCols.filter((x) => !collections.some((c) => c.id === x.id))], [collections, extraCols]);
  const baseName = (file?.name ?? "psd").replace(/\.[^.]+$/, "").trim().slice(0, 60) || "psd";

  const units = useMemo(() => (psd ? psdUnits(psd.nodes, split) : []), [psd, split]);
  const pieceUnits = units.filter((u) => !(u.group && !u.merged));

  // ── เปิดไฟล์ ──
  const load = async (f: File) => {
    setLoading(true); setError(null); setPsd(null); setPreviewUrl(null); setThumbs({}); setResult(null);
    try {
      const p = await openPsd(f);
      setPsd(p);
      setPreviewUrl(p.composite.toDataURL("image/png"));
      const us = psdUnits(p.nodes, new Set());
      setSplit(new Set());
      setTicks(defaultTicks(us, (id) => hiddenByParent(p.nodes, id)));
      setBgCand(guessBackground(p.nodes, p.width, p.height)); setBgOn(true);
    } catch (e) { setError(e instanceof Error ? e.message : "เปิดไฟล์ไม่ได้"); }
    finally { setLoading(false); }
  };
  useEffect(() => { if (initialFile) void load(initialFile); }, []); // eslint-disable-line react-hooks/exhaustive-deps -- เปิดไฟล์แรกครั้งเดียว

  // รูปย่อทีละชิ้น (ไม่ค้างหน้าจอ) — เปลี่ยนรวม/แยกกลุ่มแล้วทำเฉพาะชิ้นที่ยังไม่มี
  useEffect(() => {
    if (!psd) return;
    let stop = false;
    const todo = units.filter((u) => !thumbs[u.id]).slice(0, 200);
    const step = (i: number) => {
      if (stop || i >= todo.length) return;
      const r = psd.render(todo[i].id);
      let url = "";
      if (r) {
        const k = Math.min(1, THUMB * 2 / Math.max(r.canvas.width, r.canvas.height));
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(r.canvas.width * k)); c.height = Math.max(1, Math.round(r.canvas.height * k));
        c.getContext("2d")!.drawImage(r.canvas, 0, 0, c.width, c.height);
        url = c.toDataURL("image/png");
      }
      setThumbs((t) => ({ ...t, [todo[i].id]: url }));
      setTimeout(() => step(i + 1), 0);
    };
    step(0);
    return () => { stop = true; };
  }, [psd, units]); // eslint-disable-line react-hooks/exhaustive-deps -- thumbs อ่านตอนเริ่มรอบเท่านั้น

  const pickFile = (f: File | undefined) => {
    if (!f) return;
    if (!isPsdFile(f)) { if (onOtherFile) onOtherFile(f); else toast.error("รับไฟล์ .psd"); return; }
    setFile(f); void load(f);
  };
  const { over, zone } = useFileDrop((fs) => pickFile(fs[0]), { disabled: !!progress });

  const toggle = (id: string) => setTicks((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const toggleSplit = (id: string) => {
    if (!psd) return;
    const next = new Set(split);
    const wasSplit = next.has(id);
    if (wasSplit) { for (const g of [...next]) if (g === id || g.startsWith(`${id}.`)) next.delete(g); } else next.add(id);
    setSplit(next);
    // ติ๊กตามที่เคยติ๊ก: รวม → ติ๊กกลุ่มถ้าเคยติ๊กลูกสักชิ้น · แยก → ติ๊กลูกที่มองเห็นถ้ากลุ่มเคยติ๊ก
    setTicks((s) => {
      const n = new Set([...s].filter((x) => !(x === id || x.startsWith(`${id}.`))));
      const had = [...s].some((x) => x === id || x.startsWith(`${id}.`));
      if (!had) return n;
      if (wasSplit) n.add(id);
      else for (const u of psdUnits(psd.nodes, next)) if (u.id.startsWith(`${id}.`) && !(u.group && !u.merged) && !u.node.hidden && !hiddenByParent(psd.nodes, u.id)) n.add(u.id);
      return n;
    });
  };
  const chosen = pieceUnits.filter((u) => ticks.has(u.id));
  const topLevelBg = bgCand && pieceUnits.some((u) => u.id === bgCand) ? bgCand : null;
  const useBg = canPlace && place && bgOn && !!topLevelBg && ticks.has(topLevelBg);

  // ── บันทึก ──
  const postAsset = async (f: File, extra: Record<string, string>) => {
    const fd = new FormData();
    fd.append("file", f);
    for (const [k, v] of Object.entries(extra)) fd.append(k, v);
    if (actor) fd.append("actor", actor);
    const res = await apiFetch("/api/assets", { method: "POST", body: fd });
    const j = await res.json().catch(() => ({ error: res.status === 413 ? "ไฟล์ใหญ่เกินที่ระบบรับได้" : "อัปโหลดไม่สำเร็จ" }));
    if (!res.ok || j.error) throw new Error(j.error || "อัปโหลดไม่สำเร็จ");
    return j.data as AssetRow;
  };
  const toPng = async (c: HTMLCanvasElement, maxLong: number): Promise<{ blob: Blob; w: number; h: number }> => {
    for (let long = maxLong, i = 0; i < 4; i++, long = Math.round(long * 0.7)) {
      const f = fitLong(c.width, c.height, long);
      let out = c;
      if (f.k < 1) { out = document.createElement("canvas"); out.width = f.w; out.height = f.h; out.getContext("2d")!.drawImage(c, 0, 0, f.w, f.h); }
      const blob = await new Promise<Blob>((res, rej) => out.toBlob((b) => (b ? res(b) : rej(new Error("แปลง PNG ไม่สำเร็จ"))), "image/png"));
      if (blob.size <= SMALL_UPLOAD_BYTES) return { blob, w: out.width, h: out.height };
    }
    throw new Error("PNG ใหญ่เกิน 4MB แม้ย่อแล้ว");
  };

  const save = async () => {
    if (!psd || !file) return;
    if (!chosen.length) { toast.error("ยังไม่ได้ติ๊กเลเยอร์ไหนเลย"); return; }
    const failed: Result["failed"] = [];
    const rows: AssetRow[] = [];
    const items: PsdLayout["items"] = [];
    let bgAssetId: string | null = null;
    let targetAlbum = albumId;
    let albumName = cols.find((c) => c.id === albumId)?.name ?? null;
    const total = chosen.length;
    try {
      if (albumId && subAlbum) {
        setProgress({ name: file.name, pct: null, label: "สร้างอัลบั้มย่อย" });
        try {
          const r = await apiFetch("/api/assets/collections", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: baseName, parent_id: albumId }) });
          const j = await r.json().catch(() => ({}));
          if (!r.ok || !j.data?.id) throw new Error(j.error || "สร้างอัลบั้มย่อยไม่สำเร็จ");
          targetAlbum = j.data.id; albumName = `${albumName} › ${baseName}`;
          setExtraCols((x) => [...x, { id: j.data.id, name: baseName, description: null, count: 0, parent_id: albumId }]);
        } catch (e) { failed.push({ name: `อัลบั้มย่อย "${baseName}"`, error: `${e instanceof Error ? e.message : String(e)} — เก็บในอัลบั้มที่เลือกแทน` }); }
      }
      const albumIds = targetAlbum ? JSON.stringify([targetAlbum]) : "";
      // บันทึกเรียงล่าง → บน (ผังวางทับกันถูกลำดับ) · รายการบนจอเรียงบน → ล่าง
      const order = [...chosen].reverse();
      const names = order.map((u) => safeFileName(`${baseName}_${u.name}`).slice(0, 80) || `${baseName}_layer`);
      const seen = new Map<string, number>();
      for (let i = 0; i < order.length; i++) {
        const u = order[i];
        let name = names[i];
        const n = (seen.get(name) ?? 0) + 1; seen.set(name, n); if (n > 1) name = `${name}_${n}`;
        setProgress({ name: `${name}.png`, pct: Math.round((i / total) * 100), label: "วาดเลเยอร์ + อัปโหลด", count: { current: i + 1, total } });
        try {
          const r = psd.render(u.id);
          if (!r) throw new Error("เลเยอร์นี้ไม่มีรูป");
          const d = r.canvas.getContext("2d")!.getImageData(0, 0, r.canvas.width, r.canvas.height);
          const t = alphaBounds(d.data, d.width, d.height);
          if (!t) throw new Error("เลเยอร์นี้ใสทั้งหมด");
          const crop = document.createElement("canvas");
          crop.width = t.w; crop.height = t.h;
          crop.getContext("2d")!.drawImage(r.canvas, -t.x, -t.y);
          const png = await toPng(crop, size);
          const row = await postAsset(new File([png.blob], `${name}.png`, { type: "image/png" }), {
            title: name, width: String(png.w), height: String(png.h), tags: "แยกจากไฟล์ PSD",
            ...(albumIds ? { collection_ids: albumIds } : {}),
          });
          rows.push(row);
          if (useBg && u.id === topLevelBg) bgAssetId = row.id;
          else items.push({ assetId: row.id, left: r.left + t.x, top: r.top + t.y, w: t.w, h: t.h });
        } catch (e) { failed.push({ name, error: e instanceof Error ? e.message : String(e) }); }
      }
    } finally { setProgress(null); }
    setSaved((p) => [...p, ...rows]);
    if (rows.length) toast.success(`บันทึก ${rows.length} เลเยอร์เข้าคลังแล้ว`);
    const layout: PsdLayout | undefined = canPlace && place ? { w: psd.width, h: psd.height, items, bgAssetId } : undefined;
    if (layout && rows.length && !failed.length) { onDone([...saved, ...rows], layout); return; }
    pendingLayout.current = layout;
    setResult({ ok: rows.length, failed, album: albumName });
  };
  const pendingLayout = useRef<PsdLayout | undefined>(undefined);

  const busy = !!progress;
  const dirty = !!psd && !result;
  const hover = hoverId && psd ? units.find((u) => u.id === hoverId) : null;

  const footer = result ? (
    <div className="flex w-full justify-end gap-2">
      <button onClick={() => { setResult(null); setFile(null); setPsd(null); setPreviewUrl(null); }} className="h-9 rounded-lg border border-slate-200 px-4 text-sm hover:bg-slate-50">แยกไฟล์อื่นต่อ</button>
      <button onClick={() => onDone(saved, pendingLayout.current)} className="h-9 rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-700">
        {pendingLayout.current ? "วางลงการ์ด" : "เสร็จ"}
      </button>
    </div>
  ) : (
    <div className="flex w-full flex-wrap items-center gap-2">
      <span className="mr-auto text-[12px] text-slate-500">{psd ? `เลือก ${chosen.length}/${pieceUnits.length} ชิ้น` : ""}</span>
      <button onClick={onClose} disabled={busy} className="h-9 rounded-lg border border-slate-200 px-4 text-sm hover:bg-slate-50 disabled:opacity-50">ยกเลิก</button>
      <button onClick={save} disabled={busy || !chosen.length} className="h-9 rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50">
        {canPlace && place ? `ใช้ ${chosen.length} เลเยอร์ (เก็บ + วางลงการ์ด)` : `เก็บ ${chosen.length} เลเยอร์เข้าคลัง`}
      </button>
    </div>
  );

  return (
    <ERPModal open onClose={onClose} size="xl" storageKey="psd-splitter" hasUnsavedChanges={dirty || busy}
      title="แยกเลเยอร์จากไฟล์ Photoshop" footer={footer}>
      {result ? (
        <div className="py-6 text-center">
          <div className="mb-2 flex justify-center text-4xl text-emerald-600"><Icon name="circle-check" /></div>
          <p className="text-base font-medium text-slate-800">บันทึก {result.ok} เลเยอร์{result.album ? ` เข้าอัลบั้ม “${result.album}”` : ""}</p>
          {result.failed.length > 0 && (
            <div className="mx-auto mt-3 max-w-md rounded-lg bg-rose-50 p-3 text-left text-[12px] text-rose-700">
              <p className="mb-1 font-medium">ทำไม่สำเร็จ {result.failed.length}</p>
              {result.failed.map((f) => <p key={f.name}>• {f.name}: {f.error}</p>)}
            </div>
          )}
        </div>
      ) : !file || (!psd && !loading && !error) ? (
        <div {...zone("pick")} onClick={() => inputRef.current?.click()}
          className="relative cursor-pointer rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 p-10 text-center">
          <FileDropHint show={over === "pick"} label="วางไฟล์ .psd" />
          <div className="mb-2 flex justify-center text-3xl text-slate-500"><Icon name="stack-2" /></div>
          <p className="text-sm font-medium text-slate-700">ลากไฟล์ .psd มาวาง หรือคลิกเลือก</p>
          <p className="mt-1 text-[12px] text-slate-400">อ่านในเครื่อง ไฟล์ใหญ่ก็ได้ · ไม่อัปไฟล์ PSD ขึ้นระบบ · ครั้งแรกโหลดตัวอ่าน ~1MB</p>
          <input ref={inputRef} type="file" accept={PSD_ACCEPT} className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; pickFile(f); }} />
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="flex max-w-[260px] items-center gap-1 truncate rounded-full bg-slate-100 px-2 py-0.5 text-[12px] text-slate-600" title={file.name}><Icon name="file" className="h-3.5 w-3.5 shrink-0" /> {file.name}</span>
            {psd && <span className="text-[12px] text-slate-400">{psd.width} × {psd.height} px · {pieceUnits.length} ชิ้น</span>}
            <button onClick={() => inputRef.current?.click()} className="text-[12px] text-indigo-600 hover:underline">เปลี่ยนไฟล์</button>
            <input ref={inputRef} type="file" accept={PSD_ACCEPT} className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; pickFile(f); }} />
          </div>
          {loading && <p className="py-16 text-center text-sm text-slate-400">กำลังอ่านไฟล์ PSD… (ไฟล์ใหญ่อาจใช้เวลาสักครู่)</p>}
          {error && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
              <p className="mb-1 font-medium">เปิดไฟล์นี้ไม่ได้</p><p>{error}</p>
            </div>
          )}
          {psd && (
            <div className="flex flex-col gap-3 md:grid md:grid-cols-[300px_minmax(0,1fr)]">
              {/* ภาพรวม (มือถือขึ้นก่อน) */}
              <div className="order-1 min-w-0 md:order-2">
                <div className="relative w-full overflow-hidden rounded-lg border border-slate-200" style={{ ...CHECKER, aspectRatio: `${psd.width} / ${psd.height}` }}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- ภาพจาก canvas ในเครื่อง */}
                  {previewUrl && <img src={previewUrl} alt="" draggable={false} className="pointer-events-none absolute inset-0 h-full w-full" />}
                  {chosen.map((u) => {
                    const b = nodeBounds({ ...u.node, hidden: false }); if (!b) return null;
                    const isBg = useBg && u.id === topLevelBg;
                    return <div key={u.id} className={`pointer-events-none absolute rounded-sm ${isBg ? "border border-dashed border-amber-500" : hover?.id === u.id ? "border-2 border-pink-500 bg-pink-500/10" : "border-[1.5px] border-indigo-500"}`}
                      style={{ left: `${(b.left / psd.width) * 100}%`, top: `${(b.top / psd.height) * 100}%`, width: `${(b.w / psd.width) * 100}%`, height: `${(b.h / psd.height) * 100}%` }} />;
                  })}
                </div>
                <p className="mt-1 text-[11px] text-slate-400">กรอบม่วง = เลเยอร์ที่เลือก{useBg ? " · เส้นปะส้ม = พื้นการ์ด" : ""} · เอฟเฟกต์เลเยอร์ (เงา/ขอบ) ไม่ติดมา — Rasterize ใน Photoshop ก่อนถ้าต้องการ</p>
              </div>
              {/* รายการเลเยอร์ (บน → ล่าง เหมือน Photoshop) */}
              <div className="order-2 min-w-0 md:order-1">
                <div className="mb-1.5 flex items-center gap-1.5">
                  <button type="button" onClick={() => setTicks(new Set(pieceUnits.map((u) => u.id)))} className="h-7 rounded-lg border border-slate-200 px-2.5 text-[12px] hover:bg-slate-50">เลือกทั้งหมด</button>
                  <button type="button" onClick={() => setTicks(new Set())} className="h-7 rounded-lg border border-slate-200 px-2.5 text-[12px] hover:bg-slate-50">ล้าง</button>
                </div>
                <div className="max-h-[340px] overflow-auto rounded-lg border border-slate-200 md:max-h-[420px]">
                  {units.map((u) => {
                    const head = u.group && !u.merged;
                    const off = u.node.hidden || hiddenByParent(psd.nodes, u.id);
                    const isBgCand = canPlace && place && u.id === topLevelBg;
                    return (
                      <div key={u.id} onMouseEnter={() => setHoverId(u.id)} onMouseLeave={() => setHoverId(null)}
                        className={`flex items-center gap-2 border-b border-slate-100 px-2 py-1.5 text-[12px] last:border-b-0 ${head ? "bg-slate-50" : ""}`}
                        style={{ paddingLeft: 8 + u.depth * 16 }}>
                        {head ? <span className="w-4" /> : (
                          <input type="checkbox" checked={ticks.has(u.id)} onChange={() => toggle(u.id)} aria-label={`เลือก ${u.name}`} className="shrink-0" />
                        )}
                        <span className="flex shrink-0 items-center justify-center overflow-hidden rounded border border-slate-200 bg-white" style={{ width: THUMB, height: THUMB, ...CHECKER }}>
                          {/* eslint-disable-next-line @next/next/no-img-element -- รูปย่อจาก canvas ในเครื่อง */}
                          {thumbs[u.id] ? <img src={thumbs[u.id]} alt="" className="max-h-full max-w-full object-contain" /> : <Icon name={u.group ? "folder" : "photo"} className="h-4 w-4 text-slate-300" />}
                        </span>
                        <span className={`min-w-0 flex-1 truncate ${off ? "text-slate-400" : "text-slate-700"} ${head ? "font-medium" : ""}`} title={u.name}>{u.name}</span>
                        {off && <span className="shrink-0 rounded bg-slate-100 px-1 text-[10px] text-slate-500">ซ่อนอยู่</span>}
                        {u.node.text && <span className="shrink-0 rounded bg-slate-100 px-1 text-[10px] text-slate-500">ตัวอักษร</span>}
                        {isBgCand && (
                          <button type="button" onClick={() => setBgOn((v) => !v)} title={bgOn ? "ตอนนี้ = พื้นการ์ด (กดเพื่อวางเป็นชิ้นธรรมดา)" : "ใช้เลเยอร์นี้เป็นพื้นการ์ด (ไม่วางเป็นชิ้น)"}
                            className={`shrink-0 rounded px-1.5 text-[10px] ${useBg ? "bg-amber-100 text-amber-800" : "border border-slate-200 text-slate-500"}`}>พื้น</button>
                        )}
                        {u.group && (
                          <button type="button" onClick={() => toggleSplit(u.id)} title={head ? "รวมทั้งกลุ่มเป็นรูปเดียว" : "แยกเลเยอร์ในกลุ่มทีละชิ้น"}
                            className="shrink-0 rounded border border-slate-200 px-1.5 text-[10px] text-slate-600 hover:bg-white">{head ? "รวม" : "แยก"}</button>
                        )}
                      </div>
                    );
                  })}
                  {!units.length && <p className="p-4 text-center text-[12px] text-slate-400">ไฟล์นี้ไม่มีเลเยอร์ที่มีรูป</p>}
                </div>
                <div className="mt-3 flex flex-col gap-2.5 text-[12px] text-slate-600">
                  {canPlace && (
                    <div className="flex flex-col gap-1">
                      <label className="flex items-center gap-2"><input type="radio" checked={place} onChange={() => setPlace(true)} /> เก็บเข้าคลัง + วางลงการ์ดตามตำแหน่งเดิม</label>
                      <label className="flex items-center gap-2"><input type="radio" checked={!place} onChange={() => setPlace(false)} /> เก็บเข้าคลังอย่างเดียว (เลือกรูปเองทีหลัง)</label>
                    </div>
                  )}
                  <div>
                    <span className="mb-1 block text-slate-500">บันทึกเข้าอัลบั้ม</span>
                    <AlbumSelect albums={cols} value={albumId} onChange={setAlbumId} noneLabel="— ไม่ใส่อัลบั้ม —"
                      onCreated={(a) => setExtraCols((x) => [...x, { id: a.id, name: a.name, description: null, count: 0, parent_id: a.parent_id ?? null }])} />
                  </div>
                  {albumId && (
                    <label className="flex items-center gap-2"><input type="checkbox" checked={subAlbum} onChange={(e) => setSubAlbum(e.target.checked)} /> สร้างอัลบั้มย่อยชื่อ “{baseName}”</label>
                  )}
                  <div>
                    <span className="mb-1 block text-slate-500">ขนาด PNG (ด้านยาวไม่เกิน px)</span>
                    <div className="flex gap-1">
                      {SIZE_OPTS.map((o) => (
                        <button key={o.v} type="button" onClick={() => setSize(o.v)}
                          className={`h-8 flex-1 rounded-lg border text-[12px] ${size === o.v ? "border-indigo-500 bg-indigo-50 text-indigo-700" : "border-slate-200 hover:bg-slate-50"}`}>{o.label}</button>
                      ))}
                    </div>
                  </div>
                  {progress && <UploadProgress {...progress} />}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </ERPModal>
  );
}
