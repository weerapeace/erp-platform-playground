"use client";
/**
 * ✂️ ตัวแยกชิ้น — คิวหลายไฟล์ (รอบ 5 · เจ้าของเลือก 2026-12-06 โครง Drive A + ข้อ 1-4)
 *   ไฟล์จากคลัง → ดึงไฟล์ออกแบบตัวจริงมาเอง (คลัง/Google Drive · lib/split-source-client) ล่วงหน้าระหว่างผู้ใช้ดูไฟล์ก่อนหน้า
 *   ทีละไฟล์: .psd = ตัวแยกเลเยอร์ · อื่น ๆ = ตัวแยกชิ้นเวกเตอร์ · ค่าที่ตั้ง (ขนาด/ความห่าง/ขอบ/ชนิด/Drive) ใช้ต่อกับไฟล์ถัดไป (ข้อ 1)
 *   จบรอบ = สรุปผล + ลิงก์ Drive (PieceResultList)
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { apiFetch } from "@/lib/api";
import { useT } from "@/components/i18n";
import { ERPModal } from "@/components/modal";
import { CopyButton } from "@/components/copy-button";
import { formatBytes } from "@/lib/assets";
import { DESIGN_ACCEPT } from "@/lib/vector-split";
import { DEFAULT_SIZE, isValidSpec, type SplitSizeSpec } from "@/lib/split-size";
import { fetchSplitSource, splitSourceInfo, SplitSourceError, type SplitSourceInfo } from "@/lib/split-source-client";
import type { AssetRow } from "@/app/api/assets/shared";
import { PieceResultList, pushPieceDrive, type PieceResult } from "./piece-results";

export type QItem = {
  key: string; name: string; asset?: AssetRow; file?: File; info?: SplitSourceInfo;
  state: "wait" | "fetch" | "ready" | "done" | "skip" | "error"; pct: number | null; pieces?: number; error?: string; path?: string | null;
};

/** ค่าที่ใช้ต่อกับไฟล์ถัดไปในรอบ (ข้อ 1) — บางค่าจำในเครื่องไว้ครั้งหน้าด้วย */
export type SplitCarry = {
  spec: SplitSizeSpec; gapPct: number; pad: number; keepVector: boolean; artworkType: string;
  drive: boolean; web512: boolean; albumId: string; subAlbum: boolean; whiteMode?: "all" | "bg" | "none";
  /** แบรนด์ของไฟล์ที่ลากจากเครื่อง (จำแบรนด์ล่าสุด · ไฟล์จากคลังใช้แบรนด์ของการ์ดเอง) */
  brandId: string;
};
const CARRY_KEY = "erp.split.carry";
export function loadCarry(defaultAlbum?: string | null): SplitCarry {
  const base: SplitCarry = { spec: DEFAULT_SIZE, gapPct: 2.5, pad: 10, keepVector: true, artworkType: "", drive: true, web512: true, albumId: defaultAlbum ?? "", subAlbum: true, brandId: "" };
  try {
    const s = JSON.parse(localStorage.getItem(CARRY_KEY) || "{}") as Partial<SplitCarry>;
    return { ...base, spec: isValidSpec(s.spec) ? s.spec : base.spec, artworkType: typeof s.artworkType === "string" ? s.artworkType : "",
      drive: s.drive !== false, web512: s.web512 !== false, keepVector: s.keepVector !== false, pad: Number.isFinite(s.pad) ? Number(s.pad) : 10, subAlbum: s.subAlbum !== false, brandId: typeof s.brandId === "string" ? s.brandId : "" };
  } catch { return base; }
}
export function saveCarry(c: SplitCarry) {
  try { const { spec, artworkType, drive, web512, keepVector, pad, subAlbum, brandId } = c; localStorage.setItem(CARRY_KEY, JSON.stringify({ spec, artworkType, drive, web512, keepVector, pad, subAlbum, brandId })); } catch { /* ไม่จำ */ }
}

let qk = 0;
export const itemOfAsset = (a: AssetRow): QItem => ({ key: `a${++qk}`, name: a.file_name || a.title, asset: a, state: "wait", pct: null });
export const itemOfFile = (f: File): QItem => ({ key: `f${++qk}`, name: f.name, file: f, state: "ready", pct: 100 });

/** โหลดไฟล์ต้นทางของรายการที่รออยู่ (ทีละไฟล์ · ล่วงหน้า) */
export function useQueueFetcher(queue: QItem[], update: (key: string, patch: Partial<QItem>) => void) {
  const running = useRef(false);
  useEffect(() => {
    if (running.current || queue.some((q) => q.state === "fetch")) return;
    const it = queue.find((q) => q.state === "wait" && q.asset);
    if (!it?.asset) return;
    running.current = true;
    update(it.key, { state: "fetch", pct: null });
    void (async () => {
      try {
        const info = await splitSourceInfo(it.asset!.id);
        const file = await fetchSplitSource(info, (p) => update(it.key, { pct: p }));
        update(it.key, { state: "ready", file, info, pct: 100 });
      } catch (e) {
        update(it.key, { state: "error", error: e instanceof Error ? e.message : String(e), path: e instanceof SplitSourceError ? e.path : null });
      } finally { running.current = false; }
    })();
  }, [queue, update]);
}

/** แถบรายการไฟล์ในรอบ (บนสุดของหน้าต่าง) */
export function QueueStrip({ queue, current }: { queue: QItem[]; current: number }) {
  const t = useT();
  if (queue.length < 2) return null;
  return (
    <div className="flex gap-1.5 overflow-x-auto pb-1 mb-2">
      {queue.map((q, i) => {
        const tone = i === current ? "border-indigo-500 bg-indigo-50" : q.state === "done" ? "border-emerald-200 bg-emerald-50" : q.state === "error" ? "border-amber-300 bg-amber-50" : "border-slate-200 bg-white";
        const sub = q.state === "done" ? `${t("เสร็จ", "Done")} ${q.pieces ?? 0} ${t("ชิ้น", "pcs")}` : q.state === "skip" ? t("ข้าม", "Skipped")
          : q.state === "error" ? t("ดึงไม่ได้", "Can't fetch") : q.state === "fetch" ? `${q.info?.source.kind === "drive" || !q.info ? t("กำลังดึง", "Fetching") : ""} ${q.pct != null ? `${q.pct}%` : "…"}`
          : i === current ? t("กำลังดู", "Viewing") : q.state === "ready" ? t("พร้อม", "Ready") : t("รอ", "Waiting");
        return (
          <div key={q.key} className={`shrink-0 w-40 rounded-lg border px-2 py-1 text-[12px] ${tone}`} title={q.name}>
            <p className="truncate text-slate-700">{i + 1}. {q.name}</p>
            <p className="text-[11px] text-slate-500 truncate">{sub}</p>
            {q.state === "fetch" && <div className="h-1 bg-slate-100 rounded mt-0.5"><div className="h-1 bg-indigo-500 rounded" style={{ width: `${q.pct ?? 15}%` }} /></div>}
          </div>
        );
      })}
    </div>
  );
}

/** หน้าต่างระหว่างรอไฟล์ / ไฟล์ดึงไม่ได้ */
export function QueueWaitModal({ queue, current, onClose, onSkip, onLocalFile }: {
  queue: QItem[]; current: number; onClose: () => void; onSkip: () => void; onLocalFile: (f: File) => void;
}) {
  const t = useT();
  const it = queue[current];
  const ref = useRef<HTMLInputElement>(null);
  return (
    <ERPModal open onClose={onClose} size="lg" title={t("✂️ แยกชิ้นจากไฟล์ออกแบบ", "✂️ Split design file")}
      footer={<div className="flex justify-end gap-2 w-full">
        <button onClick={onClose} className="h-9 px-4 text-sm border border-slate-200 rounded-lg hover:bg-slate-50">{t("ปิด", "Close")}</button>
        {it?.state === "error" && <button onClick={onSkip} className="h-9 px-4 text-sm border border-slate-200 rounded-lg hover:bg-slate-50">{t("ข้ามไฟล์นี้", "Skip this file")}</button>}
      </div>}>
      <QueueStrip queue={queue} current={current} />
      {it?.state === "error" ? (
        <div className="rounded-lg bg-amber-50 border border-amber-200 p-4 text-sm text-amber-900">
          <p className="font-medium mb-1">{t("ดึงไฟล์", "Can't fetch")} “{it.name}” {t("ไม่ได้", "")}</p>
          <p>{it.error}</p>
          {it.path && (
            <p className="mt-2 flex items-center gap-2 text-[12px] break-all"><span className="font-mono bg-white/70 px-1.5 py-0.5 rounded">{it.path}</span><CopyButton value={it.path} title={t("คัดลอก path", "Copy path")} /></p>
          )}
          <button onClick={() => ref.current?.click()} className="mt-3 h-8 px-3 text-[12px] rounded-lg bg-white border border-amber-300 hover:bg-amber-100">{t("เลือกไฟล์จากเครื่องแทน", "Pick the file from this computer")}</button>
          <input ref={ref} type="file" accept={DESIGN_ACCEPT} className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) onLocalFile(f); }} />
        </div>
      ) : (
        <div className="py-10 text-center text-sm text-slate-500">
          <p>{t("กำลังดึงไฟล์", "Fetching")} “{it?.name}”{it?.asset?.size_bytes ? ` (${formatBytes(it.asset.size_bytes)})` : ""}…</p>
          <p className="text-[12px] text-slate-400 mt-1">{t("ไฟล์ใน Google Drive ระบบดึงมาเองทีละท่อน — ไม่ต้องโหลดแล้วอัปใหม่", "Drive files are fetched for you in parts")}</p>
          {it?.pct != null && <div className="mx-auto mt-3 w-60 h-1.5 bg-slate-100 rounded"><div className="h-1.5 bg-indigo-500 rounded" style={{ width: `${it.pct}%` }} /></div>}
        </div>
      )}
    </ERPModal>
  );
}

/** สรุปผลทั้งรอบ */
export function QueueResultModal({ results, setResults, queue, onMore, onDone, notice }: {
  results: PieceResult[]; setResults: (r: PieceResult[]) => void; queue: QItem[]; onMore: () => void; onDone: () => void; notice?: ReactNode;
}) {
  const t = useT();
  const files = queue.filter((q) => q.state === "done").length;
  const skipped = queue.filter((q) => q.state === "skip" || q.state === "error");
  const main = results.filter((r) => !r.webCopy).length;
  return (
    <ERPModal open onClose={onDone} size="lg" title={`✅ ${t("แยกเสร็จ", "Done")} ${files || 1} ${t("ไฟล์", "file(s)")} · ${main} ${t("ชิ้น", "pieces")}`}
      footer={<div className="flex justify-end gap-2 w-full">
        <button onClick={onMore} className="h-9 px-4 text-sm border border-slate-200 rounded-lg hover:bg-slate-50">{t("แยกไฟล์อื่นต่อ", "Split another file")}</button>
        <button onClick={onDone} className="h-9 px-4 text-sm font-medium bg-indigo-600 text-white rounded-lg hover:bg-indigo-700">{t("เสร็จ", "Done")}</button>
      </div>}>
      {notice}
      {skipped.length > 0 && <p className="mb-2 text-[12px] text-amber-700 bg-amber-50 rounded-lg px-3 py-2">{t("ข้าม/ดึงไม่ได้", "Skipped")}: {skipped.map((q) => q.name).join(", ")}</p>}
      {results.length ? <PieceResultList results={results} onChange={setResults} /> : <p className="py-6 text-center text-sm text-slate-500">{t("ไม่ได้บันทึกชิ้นไหน", "No pieces saved")}</p>}
    </ERPModal>
  );
}

/** หลังตัวแยกเลเยอร์ (.psd) บันทึก: ผูกต้นทาง + ป้าย "แยกชิ้นแล้ว" + ส่ง Drive (ตัวแยก .psd บันทึกเองอยู่แล้ว) */
export async function finalizePsdPieces(rows: AssetRow[], opts: { sourceId: string | null; folderName: string; drive: boolean }): Promise<{ results: PieceResult[]; driveOff: boolean }> {
  const ids = rows.map((r) => r.id);
  let driveOn = false, driveOff = false;
  try {
    const res = await apiFetch("/api/assets/split-pieces", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "finalize", source_id: opts.sourceId, piece_ids: ids, drive: opts.drive, folder_name: opts.folderName, link_source: true }) });
    const j = await res.json().catch(() => ({}));
    driveOn = !!j.drive; driveOff = !!j.drive_off;
  } catch { /* ป้าย/ผูกต้นทางพลาดไม่ล้มงาน */ }
  const results: PieceResult[] = [];
  for (const r of rows) {
    results.push({ id: r.id, name: r.title, source: opts.folderName, bytes: r.size_bytes ?? 0, w: r.width ?? 0, h: r.height ?? 0, drive: driveOn ? await pushPieceDrive(r.id) : null });
  }
  return { results, driveOff };
}
