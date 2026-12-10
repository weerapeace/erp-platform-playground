"use client";
/**
 * Vector Editor — แผงข้อมูลหลังเปิดไฟล์
 *   ImportIssues   = กล่องแจ้งเตือนภาษาคน (ฟอนต์หาย · รูปลิงก์หาย · .ai จัดกลุ่มใหม่ · DXF หน่วย/เส้นไม่เชื่อม · สคริปต์ที่ตัดออก ฯลฯ) + ปุ่มแก้
 *   EmbeddedImages = รูปที่ฝังในไฟล์: ดูตัวอย่าง · ดาวน์โหลด · บันทึกลงโฟลเดอร์ "ส่งออก" ใน Drive ของงาน
 *   FileSummary    = สรุปไฟล์ (หน้า · เลเยอร์ · ชิ้น · จุดโหนด · สี spot)
 * ใช้ที่: app/design/vector/[id]/editor-view.tsx
 */
import { useState } from "react";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { UploadProgress, type UploadProgressState } from "@/components/upload-progress";
import { downloadBlob } from "@/lib/image-clipboard";
import { fmtBytes } from "@/lib/vector-editor/shared";
import { uploadVectorBlob } from "@/lib/vector-editor/client";
import type { VIssue, VectorImportDoc } from "@/lib/vector-editor/import";
import type { VImage } from "@/lib/vector-editor/import-svg";
import { SpotChip } from "./structure-tree";

const LEVEL_STYLE: Record<VIssue["level"], { box: string; icon: string }> = {
  error: { box: "border-rose-200 bg-rose-50 text-rose-900", icon: "alert-octagon" },
  warn: { box: "border-amber-200 bg-amber-50 text-amber-900", icon: "alert-triangle" },
  info: { box: "border-slate-200 bg-slate-50 text-slate-700", icon: "info-circle" },
};

export type IssueActions = {
  onFixFonts?: () => void;
  onDxfSettings?: () => void;
  showGaps?: boolean;
  onToggleGaps?: () => void;
  /** PDF ที่เป็นรูปภาพ → เปิดแผงแปลงรูปเป็นเส้น (รูปใหญ่สุดบนหน้า) */
  onTraceImage?: () => void;
};

export function ImportIssues({ doc, missingFontCount, resolvedFontCount, actions }: { doc: VectorImportDoc; missingFontCount: number; resolvedFontCount: number; actions: IssueActions }) {
  const [openItems, setOpenItems] = useState<string | null>(null);
  const list: VIssue[] = [...doc.issues];
  if (missingFontCount) list.unshift({ code: "font-missing", level: "warn", title: `ฟอนต์ไม่มีในคลัง ${missingFontCount} ตัว`, detail: "ภาพถูกต้องแล้ว — เลือกฟอนต์แทน / อัปฟอนต์ / เก็บเป็นเส้น ไว้ใช้ตอนแก้ข้อความ" });
  else if (resolvedFontCount) list.unshift({ code: "font-missing", level: "info", title: `จัดการฟอนต์ที่หายครบแล้ว (${resolvedFontCount} ตัว)` });
  if (!list.length) return <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[13px] text-emerald-800"><Icon name="circle-check" /> เปิดไฟล์ได้ครบ ไม่มีอะไรต้องแก้</div>;
  return (
    <ul className="space-y-1.5">
      {list.map((it, i) => {
        const s = LEVEL_STYLE[it.level];
        const key = `${it.code}-${i}`;
        return (
          <li key={key} className={`rounded-lg border px-2.5 py-2 text-[13px] ${s.box}`}>
            <div className="flex gap-2">
              <span className="mt-0.5 shrink-0"><Icon name={s.icon} /></span>
              <div className="min-w-0 flex-1">
                <div className="font-medium">{it.title}</div>
                {it.detail && <div className="mt-0.5 text-[12px] opacity-80">{it.detail}</div>}
                {it.items?.length ? (
                  <>
                    <button type="button" className="mt-1 text-[12px] underline" onClick={() => setOpenItems(openItems === key ? null : key)}>{openItems === key ? "ซ่อนรายการ" : `ดูรายการ (${it.items.length})`}</button>
                    {openItems === key && <ul className="mt-1 max-h-40 list-disc overflow-auto pl-4 text-[12px]">{it.items.map((x) => <li key={x} className="break-all">{x}</li>)}</ul>}
                  </>
                ) : null}
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {it.code === "font-missing" && missingFontCount > 0 && actions.onFixFonts && <ActionBtn onClick={actions.onFixFonts} icon="typography">จัดการฟอนต์</ActionBtn>}
                  {it.code === "font-missing" && missingFontCount === 0 && actions.onFixFonts && <ActionBtn onClick={actions.onFixFonts} icon="pencil">แก้การแทนฟอนต์</ActionBtn>}
                  {(it.code === "pdf-raster" || it.code === "pdf-images") && actions.onTraceImage && <ActionBtn onClick={actions.onTraceImage} icon="wand">แปลงรูปเป็นเส้น</ActionBtn>}
                  {it.code === "dxf-unit" && actions.onDxfSettings && <ActionBtn onClick={actions.onDxfSettings} icon="ruler">เลือกหน่วย</ActionBtn>}
                  {it.code === "dxf-gaps" && actions.onToggleGaps && <ActionBtn onClick={actions.onToggleGaps} icon={actions.showGaps ? "eye-off" : "eye"}>{actions.showGaps ? "ซ่อนจุด" : "ไฮไลต์จุด"}</ActionBtn>}
                  {it.code === "dxf-gaps" && actions.onDxfSettings && <ActionBtn onClick={actions.onDxfSettings} icon="ruler-measure">ปรับระยะ</ActionBtn>}
                </div>
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function ActionBtn({ onClick, icon, children }: { onClick: () => void; icon: string; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex h-7 items-center gap-1 rounded-md border border-current/20 bg-white/70 px-2 text-[12px] hover:bg-white">
      <Icon name={icon} /> {children}
    </button>
  );
}

export function FileSummary({ doc, pageIndex }: { doc: VectorImportDoc; pageIndex: number }) {
  const p = doc.pages[pageIndex];
  const mm = (u: number) => u * (p?.mmPerUnit ?? 0);
  return (
    <dl className="grid grid-cols-[96px_1fr] gap-x-2 gap-y-1 text-[13px]">
      <dt className="text-slate-500">หน้า</dt><dd>{doc.pages.length}{doc.pageCount > doc.pages.length ? ` (จาก ${doc.pageCount})` : ""}</dd>
      {p && <><dt className="text-slate-500">ขนาดหน้านี้</dt><dd className="tabular-nums">{mm(p.width).toFixed(1)} × {mm(p.height).toFixed(1)} มม.</dd></>}
      {p && <><dt className="text-slate-500">ชิ้น / จุดโหนด</dt><dd className="tabular-nums">{p.objects.toLocaleString()} ชิ้น · {p.nodes.toLocaleString()} จุด</dd></>}
      <dt className="text-slate-500">เลเยอร์</dt><dd>{doc.layers.length ? doc.layers.join(", ") : "—"}</dd>
      <dt className="text-slate-500">ฟอนต์ในไฟล์</dt><dd>{doc.fonts.length ? doc.fonts.map((f) => f.name).join(", ") : "—"}</dd>
      <dt className="text-slate-500">สี spot</dt><dd className="flex flex-wrap gap-1">{doc.spots.length ? doc.spots.map((s) => <SpotChip key={s.name} name={s.name} />) : "—"}</dd>
      <dt className="text-slate-500">เวลาเปิด</dt><dd className="tabular-nums">{(doc.ms / 1000).toFixed(1)} วินาที</dd>
    </dl>
  );
}

const extOf = (mime: string) => (mime.includes("png") ? "png" : mime.includes("jpeg") || mime.includes("jpg") ? "jpg" : mime.includes("svg") ? "svg" : mime.split("/")[1] || "bin");

export function EmbeddedImages({ images, urls, fileId, fileName, canSave, selectedImageId, onSelect }: {
  images: VImage[]; urls: Map<string, string>; fileId: string; fileName: string; canSave: boolean;
  selectedImageId?: string | null; onSelect?: (imageId: string) => void;
}) {
  const toast = useToast();
  const [progress, setProgress] = useState<UploadProgressState | null>(null);
  if (!images.length) return <p className="text-[12px] text-slate-500">ไม่มีรูปฝังในไฟล์นี้</p>;
  const base = fileName.replace(/\.[^.]+$/, "").replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 60) || "vector";
  const nameOf = (im: VImage, i: number) => {
    const ext = extOf(im.mime);
    // ส่งออกได้เฉพาะ png/jpg (ชนิดที่คลัง Vector รับ) — ชนิดอื่นดาวน์โหลดอย่างเดียว
    return `${base}-รูป${i + 1}-หน้า${im.page}.${ext}`;
  };
  const blobOf = (im: VImage) => new Blob([im.bytes as Uint8Array<ArrayBuffer>], { type: im.mime });
  const saveToDrive = async (list: VImage[]) => {
    const ok = list.filter((im) => ["png", "jpg"].includes(extOf(im.mime)));
    if (!ok.length) { toast.error("รูปชนิดนี้บันทึกลง Drive ไม่ได้ — กดดาวน์โหลดแทน"); return; }
    let done = 0; const failed: string[] = [];
    for (const [i, im] of ok.entries()) {
      const name = nameOf(im, images.indexOf(im));
      const file = new File([blobOf(im)], name, { type: im.mime });
      setProgress({ label: "บันทึกลงโฟลเดอร์ส่งออก", name, size: file.size, pct: 0, count: { current: i + 1, total: ok.length } });
      try { await uploadVectorBlob(file, { kind: "export", fileId }, (pct) => setProgress((p) => (p ? { ...p, pct } : p))); done++; }
      catch { failed.push(name); }
    }
    setProgress(null);
    if (failed.length) toast.error(`บันทึกได้ ${done} รูป · ไม่สำเร็จ ${failed.length} รูป`);
    else toast.success(`บันทึก ${done} รูปลงโฟลเดอร์ "ส่งออก" ใน Drive แล้ว (ดูได้ในรายการเวอร์ชัน)`);
  };
  return (
    <div className="space-y-2">
      {progress && <UploadProgress {...progress} />}
      <div className="flex flex-wrap gap-1.5">
        <button type="button" className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-300 px-2 text-[12px] hover:bg-slate-50" onClick={() => images.forEach((im, i) => downloadBlob(blobOf(im), nameOf(im, i)))}>
          <Icon name="download" /> ดาวน์โหลดทั้งหมด ({images.length})
        </button>
        {canSave && (
          <button type="button" disabled={!!progress} className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-300 px-2 text-[12px] hover:bg-slate-50 disabled:opacity-40" onClick={() => void saveToDrive(images)}>
            <Icon name="cloud-upload" /> บันทึกทั้งหมดลง Drive
          </button>
        )}
      </div>
      <ul className="grid grid-cols-2 gap-1.5">
        {images.map((im, i) => (
          <li key={im.id} className={`overflow-hidden rounded-lg border ${selectedImageId === im.id ? "border-rose-400 ring-2 ring-rose-200" : "border-slate-200"}`}>
            <button type="button" className="block w-full bg-[repeating-conic-gradient(#f1f5f9_0_25%,#fff_0_50%)] bg-[length:12px_12px]" onClick={() => onSelect?.(im.id)} title="ดูว่าอยู่ตรงไหนในไฟล์">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={urls.get(im.id)} alt={im.name} className="mx-auto h-20 object-contain" />
            </button>
            <div className="flex items-center gap-1 px-1.5 py-1 text-[11px] text-slate-600">
              <span className="min-w-0 flex-1 truncate" title={`${im.width ?? "?"}×${im.height ?? "?"} px · ${fmtBytes(im.bytes.byteLength)}`}>{im.width ?? "?"}×{im.height ?? "?"} · {fmtBytes(im.bytes.byteLength)}</span>
              <button type="button" className="rounded p-0.5 hover:text-slate-900" title="ดาวน์โหลด" onClick={() => downloadBlob(blobOf(im), nameOf(im, i))}><Icon name="download" /></button>
              {canSave && <button type="button" disabled={!!progress} className="rounded p-0.5 hover:text-slate-900 disabled:opacity-40" title="บันทึกลง Drive (ส่งออก)" onClick={() => void saveToDrive([im])}><Icon name="cloud-upload" /></button>}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
