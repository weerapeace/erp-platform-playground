"use client";

/**
 * Vector Editor — ป๊อปส่งออก (เซสชัน 4)
 *   เลือก: ชิ้นที่เลือก / ทั้งหน้า · PNG / SVG / PDF · dpi · พื้นหลัง · ขอบเผื่อ · PDF แบบเวกเตอร์/แบบภาพ
 *   ทำได้: ดาวน์โหลด · คัดลอก PNG (วาง Photoshop) · คัดลอก SVG (วาง Affinity/Illustrator) · บันทึกลง Drive "ส่งออก" ของงาน
 *   3 คลิก: คลิกชิ้นงาน → "ส่งออก" → "คัดลอก PNG" (เปิดมาเลือกชิ้นที่เลือก + PNG โปร่งใส 300dpi ให้แล้ว)
 * ใช้: <VectorExportDialog open onClose fileId fileName svg mmPerUnit images selectedVids page pages canSave onSaved />
 *   svg = SVG ของหน้าปัจจุบัน (หน้าที่แก้แล้ว ส่ง scene.serialize() มาแทนได้เลย)
 * งานหลัก = lib/vector-editor/export-run.ts (เบราว์เซอร์) + lib/vector-editor/export.ts (pure)
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { ERPModal } from "@/components/modal";
import { ERPInput } from "@/components/form";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { UploadProgress } from "@/components/upload-progress";
import { canCopyImage, downloadBlob } from "@/lib/image-clipboard";
import { uploadVectorBlob } from "@/lib/vector-editor/client";
import type { VImage } from "@/lib/vector-editor/import-svg";
import { EXPORT_DPI, EXPORT_DEFAULT_DPI, buildExportSvg, exportFileName, exportPixelSize, type ExportFormat, type ExportScope } from "@/lib/vector-editor/export";
import { copyPng, copySvg, imageHrefResolver, inspectExport, logExport, makeAllPagesPdf, makeExport, type ExportResult, type PdfMode } from "@/lib/vector-editor/export-run";
import type { FontResolver } from "@/lib/vector-editor/text-outline";

export type VectorExportDialogProps = {
  open: boolean; onClose: () => void;
  fileId: string; fileName: string;
  svg: string; mmPerUnit: number; images: VImage[];
  selectedVids: string[];
  page?: number; pages?: number;
  /** บันทึกลง Drive ได้ไหม (สิทธิ์แก้ + ไฟล์ไม่อยู่ในถังขยะ) */
  canSave: boolean;
  onSaved?: () => void;
  /** ทุกหน้าของไฟล์ (หน้าที่แก้อยู่ = ฉบับแก้แล้ว) — ส่งมาเมื่อมีมากกว่า 1 หน้า → โชว์ตัวเลือก "ทุกหน้า (PDF เดียว)" */
  allPages?: () => { svg: string; mmPerUnit: number }[];
  /** ไฟล์ฟอนต์จากคลังบริษัท → PDF เวกเตอร์แปลงข้อความเป็นเส้นให้ (หาไม่เจอ = เปลี่ยนเป็นแบบภาพให้เอง) */
  fontFor?: FontResolver;
};
type UiScope = ExportScope | "all";

const MARGINS = [0, 1, 2, 5] as const;
const FORMATS: { key: ExportFormat; label: string; hint: string }[] = [
  { key: "png", label: "PNG", hint: "ภาพ · พื้นใสได้" },
  { key: "svg", label: "SVG", hint: "เวกเตอร์ แก้ต่อได้" },
  { key: "pdf", label: "PDF", hint: "ส่งพิมพ์/ส่งลูกค้า" },
];

function Seg<T extends string | number>({ value, options, onChange, disabled }: { value: T; options: { key: T; label: React.ReactNode; disabled?: boolean }[]; onChange: (v: T) => void; disabled?: boolean }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button key={String(o.key)} type="button" disabled={disabled || o.disabled} onClick={() => onChange(o.key)}
          className={`min-h-9 rounded-lg border px-3 text-[13px] transition ${value === o.key ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"} disabled:cursor-not-allowed disabled:opacity-40`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="grid gap-1.5 sm:grid-cols-[96px_1fr] sm:items-center">
    <div className="text-[12px] font-medium text-slate-500">{label}</div>
    <div>{children}</div>
  </div>
);

export function VectorExportDialog(p: VectorExportDialogProps) {
  const toast = useToast();
  const hasSel = p.selectedVids.length > 0;
  const [scope, setScope] = useState<UiScope>(hasSel ? "selection" : "page");
  const [pickedFormat, setFormat] = useState<ExportFormat>("png");
  const multi = !!p.allPages && (p.pages ?? 1) > 1;
  const isAll = scope === "all" && multi;
  const format: ExportFormat = isAll ? "pdf" : pickedFormat;   // ทุกหน้า = PDF ไฟล์เดียวเท่านั้น
  const exportScope: ExportScope = scope === "selection" ? "selection" : "page";
  const [dpi, setDpi] = useState<number>(EXPORT_DEFAULT_DPI);
  const [bg, setBg] = useState<"transparent" | "white">("transparent");
  const [margin, setMargin] = useState<number>(0);
  const [pdfMode, setPdfMode] = useState<PdfMode | null>(null);   // null = เลือกให้ตามเนื้อหา
  const [name, setName] = useState("");
  const [nameTouched, setNameTouched] = useState(false);
  const [busy, setBusy] = useState<null | "download" | "copy-png" | "copy-svg" | "save">(null);
  const [savePct, setSavePct] = useState<number | null>(null);

  // เปิดใหม่ทุกครั้ง: มีชิ้นที่เลือก = ส่งออกชิ้นนั้น (ทางลัด 3 คลิก)
  useEffect(() => { if (p.open) { setScope(hasSel ? "selection" : "page"); setNameTouched(false); } }, [p.open]); // eslint-disable-line react-hooks/exhaustive-deps

  const vids = scope === "selection" ? p.selectedVids : null;
  const info = useMemo(() => (p.open ? inspectExport(p.svg, vids) : null), [p.open, p.svg, vids]);
  // ทุกหน้า: นับข้อความ/ไล่สีรวมทุกหน้า (ใช้เลือกแบบ PDF ให้ + แจ้งเตือน)
  const allInfo = useMemo(() => {
    if (!isAll || !p.allPages) return null;
    const pages = p.allPages();
    const sum = { text: 0, gradient: 0, mask: 0, filter: 0 };
    for (const pg of pages) { const w = inspectExport(pg.svg, null).warnings; sum.text += w.text; sum.gradient += w.gradient; sum.mask += w.mask; sum.filter += w.filter; }
    return { count: pages.length, warnings: sum };
  }, [isAll, p.allPages, p.svg]); // eslint-disable-line react-hooks/exhaustive-deps
  // อัตโนมัติ: มีข้อความแต่ไม่มีที่หาฟอนต์ → แบบภาพ · มีที่หาฟอนต์ → เวกเตอร์ (แปลงข้อความเป็นเส้น · ฟอนต์ขาดค่อยเปลี่ยนเป็นภาพ)
  const mode: PdfMode = pdfMode ?? ((allInfo ?? info)?.warnings.text && !p.fontFor ? "raster" : "vector");
  const box = useMemo(() => {
    if (!info?.box) return null;
    const m = scope === "selection" ? margin / (p.mmPerUnit || 1) : 0;
    return { x: info.box.x - m, y: info.box.y - m, w: info.box.w + 2 * m, h: info.box.h + 2 * m };
  }, [info, margin, scope, p.mmPerUnit]);
  const px = box ? exportPixelSize(box, p.mmPerUnit, dpi) : null;
  const autoName = isAll
    ? exportFileName(p.fileName, "pdf", { scope: "page" }).replace(/\.pdf$/, "-ทุกหน้า.pdf")
    : exportFileName(p.fileName, format, { scope: exportScope, page: p.page, pages: p.pages, dpi: format === "png" ? px?.dpi ?? dpi : undefined });
  useEffect(() => { if (!nameTouched) setName(autoName); }, [autoName, nameTouched]);
  const finalName = (() => {
    const n = name.trim() || autoName;
    return n.toLowerCase().endsWith(`.${format}`) ? n : `${n.replace(/\.(png|svg|pdf)$/i, "")}.${format}`;
  })();

  // ภาพตัวอย่าง (SVG ที่จะส่งออกจริง)
  const resolver = useMemo(() => imageHrefResolver(p.images), [p.images]);
  const [preview, setPreview] = useState<string | null>(null);
  const [previewErr, setPreviewErr] = useState<string | null>(null);
  useEffect(() => {
    if (!p.open) return;
    let url: string | null = null;
    try {
      const { svg } = buildExportSvg(p.svg, { onlyVids: vids, marginMm: vids ? margin : 0, mmPerUnit: p.mmPerUnit, resolveHref: resolver });
      url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
      setPreview(url); setPreviewErr(null);
    } catch (e) { setPreview(null); setPreviewErr((e as Error).message); }
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [p.open, p.svg, vids, margin, p.mmPerUnit, resolver]);

  const req = (fmt: ExportFormat) => ({
    svg: p.svg, mmPerUnit: p.mmPerUnit, images: p.images, format: fmt, scope: exportScope, vids: p.selectedVids,
    dpi, background: bg, marginMm: margin, pdfMode: mode, baseName: p.fileName, page: p.page, pages: p.pages, fontFor: p.fontFor,
  });
  /** ไฟล์ที่จะดาวน์โหลด/บันทึก — ทุกหน้า = PDF ไฟล์เดียว */
  const produce = () => (isAll && p.allPages
    ? makeAllPagesPdf({ pages: p.allPages(), images: p.images, pdfMode: mode, dpi, baseName: p.fileName, fontFor: p.fontFor })
    : makeExport(req(format)));
  /** ต่อท้ายข้อความแจ้งผล: ข้อความแปลงเป็นเส้น / เปลี่ยนเป็นแบบภาพเพราะฟอนต์ขาด */
  const pdfNote = (r: ExportResult) => (r.fellBack
    ? " — มีข้อความที่หาไฟล์ฟอนต์ไม่เจอ" + (r.fellBack.missing.length ? " (" + r.fellBack.missing.join(", ") + ")" : "") + " เลยทำเป็น PDF แบบภาพให้"
    : r.outlined ? " — แปลงข้อความ " + r.outlined + " จุดเป็นเส้นแล้ว" : "");
  const fail = (e: unknown) => toast.error((e as Error).message || "ส่งออกไม่สำเร็จ ลองใหม่อีกครั้ง");
  const empty = scope === "selection" && (!hasSel || info?.empty);

  const download = async () => {
    setBusy("download");
    try {
      const r = await produce();
      downloadBlob(r.blob, finalName);
      logExport(p.fileId, { action: "download", format, scope: exportScope, name: finalName, page: isAll ? undefined : p.page, size: r.blob.size });
      toast.success((r.px?.scaled ? `ดาวน์โหลดแล้ว — ภาพใหญ่เกินเลยลดเหลือ ${r.px.dpi} dpi` : "ดาวน์โหลดแล้ว") + pdfNote(r));
    } catch (e) { fail(e); } finally { setBusy(null); }
  };
  const doCopyPng = async () => {
    setBusy("copy-png");
    // ส่ง Promise เข้า clipboard ทันที (คงสิทธิ์การกด) แล้วค่อยวาดภาพ
    const job = makeExport({ ...req("png"), format: "png" });
    try {
      await copyPng(job.then((r) => r.blob));
      const r = await job;
      logExport(p.fileId, { action: "copy", format: "png", scope: exportScope, name: r.name, page: p.page, size: r.blob.size });
      toast.success(`คัดลอกภาพแล้ว (${r.px?.w}×${r.px?.h} px${bg === "transparent" ? " พื้นใส" : ""}) — ไปกด Ctrl+V ใน Photoshop ได้เลย`);
    } catch (e) { fail(e); } finally { setBusy(null); }
  };
  const doCopySvg = async () => {
    setBusy("copy-svg");
    const job = makeExport({ ...req("svg"), format: "svg" });
    try {
      const how = await copySvg(job.then((r) => r.blob.text()));
      const r = await job;
      logExport(p.fileId, { action: "copy", format: "svg-text", scope: exportScope, name: r.name, page: p.page, size: r.blob.size });
      toast.success(how === "svg+text" ? "คัดลอกเวกเตอร์แล้ว — กด Ctrl+V ใน Affinity / Illustrator ได้เลย" : "คัดลอกเป็นโค้ด SVG แล้ว — Affinity / Illustrator / Figma วางเป็นเส้นได้ (ถ้าวางไม่ได้ ใช้ดาวน์โหลด SVG)");
    } catch (e) { fail(e); } finally { setBusy(null); }
  };
  const save = async () => {
    setBusy("save"); setSavePct(0);
    try {
      const r = await produce();
      const file = new File([r.blob], finalName, { type: r.mime });
      await uploadVectorBlob(file, { kind: "export", fileId: p.fileId }, setSavePct);
      toast.success(`บันทึก "${finalName}" ลงโฟลเดอร์ "ส่งออก" ใน Drive แล้ว` + pdfNote(r));
      p.onSaved?.();
    } catch (e) { fail(e); } finally { setBusy(null); setSavePct(null); }
  };

  const mm = (u: number) => (u * p.mmPerUnit).toFixed(u * p.mmPerUnit >= 100 ? 0 : 1);
  const w = allInfo?.warnings ?? info?.warnings;
  const warnLines: string[] = [];
  if (w && format === "pdf" && mode === "vector") {
    if (w.text) warnLines.push(p.fontFor ? `มีข้อความ ${w.text} จุด — จะแปลงเป็นเส้นให้ตอนส่งออก (ต้องมีไฟล์ฟอนต์ในคลังฟอนต์บริษัท · หาไม่เจอจะทำเป็น PDF แบบภาพให้เอง)` : `มีข้อความ ${w.text} จุด — PDF เวกเตอร์ยังใส่ข้อความไม่ได้ (ข้อความจะหาย) · เลือก "PDF แบบภาพ" หรือแปลงข้อความเป็นเส้นก่อน`);
    if (w.gradient) warnLines.push(`สีไล่เฉด ${w.gradient} จุด จะเป็นสีเรียบ (สีแรกของไล่เฉด)`);
    if (w.mask || w.filter) warnLines.push(`มาสก์/เอฟเฟกต์ ${w.mask + w.filter} จุด จะไม่ติดไป — ถ้าต้องตรงจอ เลือก "PDF แบบภาพ"`);
  }
  if (w && w.text && format !== "pdf") warnLines.push("ข้อความที่ใช้ฟอนต์บริษัท อาจแสดงเป็นฟอนต์อื่นในไฟล์ที่ส่งออก — แปลงข้อความเป็นเส้นก่อนถ้าต้องตรงเป๊ะ");

  const btn = "inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border px-3 text-[13px] font-medium disabled:cursor-not-allowed disabled:opacity-50";
  const locked = !!busy || !!empty;

  return (
    <ERPModal open={p.open} onClose={p.onClose} title="ส่งออก" size="lg" defaultExpanded={false} storageKey="vector-export" loading={busy === "save"}
      footer={
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:justify-end">
          <button type="button" disabled={locked || isAll || !canCopyImage()} onClick={() => void doCopyPng()} title={canCopyImage() ? "คัดลอกเป็นภาพ PNG — วางใน Photoshop / แชต" : "เบราว์เซอร์นี้คัดลอกรูปไม่ได้ ใช้ดาวน์โหลดแทน"}
            className={`${btn} border-slate-300 bg-white text-slate-800 hover:bg-slate-50`}>
            <Icon name={busy === "copy-png" ? "refresh" : "copy"} className={busy === "copy-png" ? "animate-spin" : ""} /> คัดลอก PNG
          </button>
          <button type="button" disabled={locked || isAll} onClick={() => void doCopySvg()} title="คัดลอกเป็นเวกเตอร์ — วางใน Affinity / Illustrator"
            className={`${btn} border-slate-300 bg-white text-slate-800 hover:bg-slate-50`}>
            <Icon name={busy === "copy-svg" ? "refresh" : "vector-bezier"} className={busy === "copy-svg" ? "animate-spin" : ""} /> คัดลอก SVG
          </button>
          {p.canSave && (
            <button type="button" disabled={locked} onClick={() => void save()} title='บันทึกลงโฟลเดอร์ "ส่งออก" ของงานนี้ใน Google Drive'
              className={`${btn} border-slate-300 bg-white text-slate-800 hover:bg-slate-50`}>
              <Icon name={busy === "save" ? "refresh" : "cloud-upload"} className={busy === "save" ? "animate-spin" : ""} /> บันทึกลง Drive
            </button>
          )}
          <button type="button" disabled={locked} onClick={() => void download()}
            className={`${btn} ${p.canSave ? "" : "col-span-2 sm:col-span-1"} border-slate-900 bg-slate-900 text-white hover:bg-slate-800`}>
            <Icon name={busy === "download" ? "refresh" : "download"} className={busy === "download" ? "animate-spin" : ""} /> ดาวน์โหลด {format.toUpperCase()}
          </button>
        </div>
      }>
      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_260px]">
        <div className="space-y-3.5">
          <Row label="ส่งออก">
            <Seg value={scope} onChange={setScope} options={[
              { key: "selection", label: hasSel ? `ชิ้นที่เลือก${p.selectedVids.length > 1 ? ` (${p.selectedVids.length})` : ""}` : "ชิ้นที่เลือก", disabled: !hasSel },
              { key: "page", label: (p.pages ?? 1) > 1 ? `ทั้งหน้า ${p.page ?? 1}` : "ทั้งหน้า" },
              ...(multi ? [{ key: "all" as const, label: `ทุกหน้า (PDF เดียว · ${p.pages} หน้า)` }] : []),
            ]} />
            {isAll && <div className="mt-1 text-[12px] text-slate-500">รวมทุกหน้าเป็นไฟล์ PDF เดียว · แต่ละหน้าขนาดจริงตามอาร์ตบอร์ด · ชิ้นที่ซ่อนไม่ติดไป</div>}
            {!hasSel && <div className="mt-1 text-[12px] text-slate-500">อยากส่งออกบางชิ้น: ปิดป๊อปนี้ คลิกชิ้นงานในภาพหรือในโครงสร้าง แล้วกด "ส่งออก" อีกครั้ง</div>}
          </Row>
          <Row label="ชนิดไฟล์">
            <div className="grid grid-cols-3 gap-1.5">
              {FORMATS.map((f) => (
                <button key={f.key} type="button" disabled={isAll && f.key !== "pdf"} onClick={() => setFormat(f.key)}
                  className={`rounded-lg border px-2 py-1.5 text-left ${format === f.key ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 bg-white hover:bg-slate-50"} disabled:cursor-not-allowed disabled:opacity-40`}>
                  <div className="text-[13px] font-semibold">{f.label}</div>
                  <div className={`text-[11px] ${format === f.key ? "text-slate-200" : "text-slate-500"}`}>{f.hint}</div>
                </button>
              ))}
            </div>
          </Row>
          {(format === "png" || (format === "pdf" && mode === "raster")) && (
            <Row label="ความละเอียด">
              <Seg value={dpi} onChange={setDpi} options={EXPORT_DPI.map((d) => ({ key: d as number, label: `${d} dpi` }))} />
            </Row>
          )}
          {format === "png" && (
            <Row label="พื้นหลัง">
              <Seg value={bg} onChange={setBg} options={[{ key: "transparent", label: "โปร่งใส" }, { key: "white", label: "สีขาว" }]} />
            </Row>
          )}
          {format === "pdf" && (
            <Row label="แบบ PDF">
              <Seg value={mode} onChange={(v) => setPdfMode(v)} options={[{ key: "vector", label: "เวกเตอร์ (คมทุกขนาด)" }, { key: "raster", label: "ภาพ (ตรงจอทุกอย่าง)" }]} />
              {pdfMode == null && info && info.warnings.text > 0 && <div className="mt-1 text-[12px] text-slate-500">เลือก "ภาพ" ให้ก่อน เพราะมีข้อความที่ยังไม่แปลงเป็นเส้น</div>}
            </Row>
          )}
          {scope === "selection" && (
            <Row label="ขอบเผื่อ">
              <Seg value={margin} onChange={setMargin} options={MARGINS.map((m) => ({ key: m as number, label: m ? `${m} มม.` : "ชิดชิ้นงาน" }))} />
            </Row>
          )}
          <Row label="ชื่อไฟล์">
            <div className="flex gap-1.5">
              <ERPInput value={name} onChange={(e) => { setName(e.target.value); setNameTouched(true); }} className="min-w-0 flex-1" />
              {nameTouched && <button type="button" onClick={() => setNameTouched(false)} className="shrink-0 rounded-lg border border-slate-300 px-2 text-[12px] text-slate-600 hover:bg-slate-50" title="กลับไปใช้ชื่ออัตโนมัติ">ชื่ออัตโนมัติ</button>}
            </div>
          </Row>
          {warnLines.length > 0 && (
            <div className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12.5px] text-amber-900">
              {warnLines.map((t) => <div key={t} className="flex gap-1.5"><Icon name="alert-triangle" className="mt-0.5 shrink-0" />{t}</div>)}
            </div>
          )}
          {savePct != null && <UploadProgress label="กำลังบันทึกลง Drive" name={finalName} pct={savePct} />}
        </div>

        <div className="space-y-2">
          <div className="flex aspect-square items-center justify-center overflow-hidden rounded-xl border border-slate-200 p-3"
            style={{ backgroundColor: "#fff", backgroundImage: format === "png" && bg === "transparent" ? "linear-gradient(45deg,#eef2f6 25%,transparent 25%,transparent 75%,#eef2f6 75%),linear-gradient(45deg,#eef2f6 25%,transparent 25%,transparent 75%,#eef2f6 75%)" : undefined, backgroundSize: "16px 16px", backgroundPosition: "0 0,8px 8px" }}>
            {empty ? <div className="px-4 text-center text-[12.5px] text-slate-500">ชิ้นที่เลือกไม่มีขนาด<br />(อาจเป็นข้อความหรือชิ้นที่ซ่อนอยู่)</div>
              : previewErr ? <div className="px-4 text-center text-[12.5px] text-red-600">{previewErr}</div>
              : preview ? <PreviewImg src={preview} />
              : <div className="text-[12px] text-slate-400">กำลังเตรียมภาพ…</div>}
          </div>
          {isAll && allInfo && (
            <div className="rounded-lg bg-slate-50 px-3 py-2 text-[12px] leading-5 text-slate-600">
              <div><b className="text-slate-800">{allInfo.count} หน้า</b> ในไฟล์ PDF เดียว · ภาพตัวอย่าง = หน้าที่เปิดอยู่</div>
            </div>
          )}
          {box && !empty && !isAll && (
            <div className="rounded-lg bg-slate-50 px-3 py-2 text-[12px] leading-5 text-slate-600">
              <div>ขนาดจริง <b className="text-slate-800">{mm(box.w)} × {mm(box.h)} มม.</b></div>
              {(format === "png" || (format === "pdf" && mode === "raster")) && px && (
                <div>{px.w.toLocaleString()} × {px.h.toLocaleString()} px{px.scaled ? <span className="text-amber-700"> · ใหญ่เกิน ลดเหลือ {px.dpi} dpi</span> : null}</div>
              )}
            </div>
          )}
          <p className="text-[11.5px] leading-4 text-slate-500">ทำในเครื่องนี้ทั้งหมด ไม่ส่งไฟล์ไปที่อื่น · บันทึกลง Drive จะเก็บในโฟลเดอร์ &quot;ส่งออก&quot; ของงานนี้</p>
        </div>
      </div>
    </ERPModal>
  );
}

function PreviewImg({ src }: { src: string }) {
  const ref = useRef<HTMLImageElement>(null);
  const [bad, setBad] = useState(false);
  useEffect(() => setBad(false), [src]);
  if (bad) return <div className="px-4 text-center text-[12px] text-slate-500">ดูตัวอย่างไม่ได้ (ไฟล์ใหญ่) — ส่งออกได้ตามปกติ</div>;
  // eslint-disable-next-line @next/next/no-img-element
  return <img ref={ref} src={src} alt="ตัวอย่างไฟล์ที่จะส่งออก" className="max-h-full max-w-full object-contain" onError={() => setBad(true)} />;
}
