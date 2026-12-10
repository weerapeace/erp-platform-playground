"use client";

/**
 * Vector Editor — ป๊อปส่งออก (เซสชัน 4)
 *   เลือก: ชิ้นที่เลือก / ทั้งหน้า · PNG / SVG / PDF · dpi · พื้นหลัง · ขอบเผื่อ · PDF แบบเวกเตอร์/แบบภาพ
 *   ทำได้: ดาวน์โหลด · คัดลอก PNG (วาง Photoshop) · คัดลอก SVG (วาง Affinity/Illustrator) · บันทึกลง Drive "ส่งออก" ของงาน
 *   3 คลิก: คลิกชิ้นงาน → "ส่งออก" → "คัดลอก PNG" (เปิดมาเลือกชิ้นที่เลือก + PNG โปร่งใส 300dpi ให้แล้ว)
 * ใช้: <VectorExportDialog open onClose fileId fileName svg mmPerUnit images selectedVids page pages canSave onSaved />
 *   svg = SVG ของหน้าปัจจุบัน (หน้าที่แก้แล้ว ส่ง scene.serialize() มาแทนได้เลย)
 * งานหลัก = lib/vector-editor/export-run.ts (เบราว์เซอร์) + lib/vector-editor/export.ts (pure)
 * รอบ 2026-12-10 (เจ้าของอนุมัติ · เปิดด้วย Ctrl+Alt+E / คลิกขวา "ส่งออกชิ้นที่เลือก…"):
 *   + JPG · ขนาด 1x/2x/3x/300/600 dpi · แยกทีละชิ้น (N ชิ้น = N ไฟล์ ตั้งชื่อตามชื่อชิ้น)
 *   + ปลายทาง ดาวน์โหลด / คลังรูปกลาง / ทั้งสองที่ — คลังใช้ทางอัปโหลดกลาง uploadMediaAsset (ไม่มีที่เก็บใหม่)
 *     รับเฉพาะ PNG/JPG (SVG/PDF → ปุ่ม "บันทึกลง Drive" ตามกติกาไฟล์งานพิมพ์อยู่ Drive) · เลือกอัลบั้มได้ · ติดแท็กใบสั่งขาย/ลูกค้าให้เอง
 *   + SVG แปลงข้อความเป็นเส้นได้ · จำค่าที่ใช้ล่าสุดต่อผู้ใช้ (useUserPref vector_export_last)
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useUserPref } from "@/lib/use-user-pref";
import { apiFetch } from "@/lib/api";
import { uploadMediaAsset } from "@/lib/media-upload";
import { AlbumSelect } from "@/components/album-picker";
import { ERPModal } from "@/components/modal";
import { ERPInput } from "@/components/form";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { UploadProgress } from "@/components/upload-progress";
import { canCopyImage, downloadBlob } from "@/lib/image-clipboard";
import { linkExportToLibrary, uploadVectorBlob } from "@/lib/vector-editor/client";
import { useT } from "@/components/i18n";
import type { VImage } from "@/lib/vector-editor/import-svg";
import { LONG_SIDE_PRESETS, SIZE_PREF_DEFAULT, SIZE_UNITS, effectiveDpi, estimateBytes, formatBytes, fromUnit, lockedPair, longSideSize, outputPx, parseSizePref, sizeWarning, toUnit, type SizePref, type SizeUnit } from "@/lib/vector-editor/export-size";
import { EXPORT_SCALE_PRESETS, EXPORT_DEFAULT_DPI, buildExportSvg, exportFileName, exportItemFileName, type ExportFormat, type ExportScope } from "@/lib/vector-editor/export";
import { canvasLooksEmpty, copyPng, copySvg, imageHrefResolver, inspectExport, logExport, makeAllPagesPdf, makeExport, type ExportResult, type PdfMode } from "@/lib/vector-editor/export-run";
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
  /** ชื่อชิ้น (ชื่อเลเยอร์) — ใช้ตั้งชื่อไฟล์ตอน "แยกทีละชิ้น" */
  nameOf?: (vid: string) => string;
  /** แท็กที่ติดให้เองตอนบันทึกลงคลังรูปกลาง (เช่น เลขใบสั่งขาย · ชื่อลูกค้า ของงานนี้) */
  libraryTags?: string[];
};
type UiScope = ExportScope | "all";
type Dest = "download" | "library" | "both";
type LastExport = { format: ExportFormat; dpi: number; bg: "transparent" | "white"; margin: number; split: boolean; dest: Dest; albumId: string; outlineText: boolean; outlineStrokes: boolean; size: SizePref };
const LAST_DEFAULT: LastExport = { format: "png", dpi: EXPORT_DEFAULT_DPI, bg: "transparent", margin: 0, split: false, dest: "download", albumId: "", outlineText: true, outlineStrokes: false, size: SIZE_PREF_DEFAULT };
const parseLast = (v: unknown): LastExport | null => {
  if (!v || typeof v !== "object") return null;
  const o = v as Partial<LastExport>;
  return {
    format: o.format === "jpg" || o.format === "svg" || o.format === "pdf" ? o.format : "png",
    dpi: typeof o.dpi === "number" && o.dpi >= 36 && o.dpi <= 1200 ? o.dpi : EXPORT_DEFAULT_DPI,
    bg: o.bg === "white" ? "white" : "transparent",
    margin: typeof o.margin === "number" && o.margin >= 0 && o.margin <= 50 ? o.margin : 0,
    split: o.split === true, dest: o.dest === "library" || o.dest === "both" ? o.dest : "download",
    albumId: typeof o.albumId === "string" ? o.albumId : "", outlineText: o.outlineText !== false,
    outlineStrokes: o.outlineStrokes === true,
    size: parseSizePref(o.size),
  };
};

const MARGINS = [0, 1, 2, 5] as const;
const FORMATS: { key: ExportFormat; label: string; hint: string }[] = [
  { key: "png", label: "PNG", hint: "ภาพ · พื้นใสได้" },
  { key: "jpg", label: "JPG", hint: "ภาพพื้นขาว · ไฟล์เล็ก" },
  { key: "svg", label: "SVG", hint: "เวกเตอร์ แก้ต่อได้" },
  { key: "pdf", label: "PDF", hint: "ส่งพิมพ์/ส่งลูกค้า" },
];
const isRaster = (f: ExportFormat) => f === "png" || f === "jpg";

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

/** ช่องตัวเลข (พิมพ์แล้วสรุปเปลี่ยนทันที · ระหว่างพิมพ์ไม่ถูกเขียนทับ) */
function NumBox({ value, onCommit, label, min = 0.01, max = 100000, className = "" }: { value: number; onCommit: (v: number) => void; label: string; min?: number; max?: number; className?: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  const ref = useRef<HTMLInputElement>(null);
  // ข้อความที่กำลังพิมพ์โชว์เฉพาะตอนช่องนี้โฟกัสอยู่ (กดปุ่มด่วน/เปลี่ยนหน่วย = เห็นค่าใหม่ทันที)
  const typing = draft !== null && typeof document !== "undefined" && ref.current === document.activeElement;
  return (
    <input ref={ref} type="text" inputMode="decimal" aria-label={label} value={typing ? draft : String(value)}
      onFocus={(e) => { setDraft(null); e.currentTarget.select(); }}
      onChange={(e) => { const s = e.currentTarget.value; setDraft(s); const v = Number(s.replace(/,/g, "")); if (Number.isFinite(v) && v >= min && v <= max) onCommit(v); }}
      onBlur={() => setDraft(null)} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
      className={`h-9 min-w-0 rounded-lg border border-slate-300 px-2 text-right text-[13px] tabular-nums outline-none focus:border-slate-900 ${className}`} />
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
  const t = useT();
  const hasSel = p.selectedVids.length > 0;
  const [scope, setScope] = useState<UiScope>(hasSel ? "selection" : "page");
  // ค่าที่ใช้ล่าสุด (จำต่อผู้ใช้) — Ctrl+Alt+E เปิดมาพร้อมค่าเดิม
  const [last, setLast] = useUserPref<LastExport>("vector_export_last", LAST_DEFAULT, parseLast);
  const [pickedFormat, setFormat] = useState<ExportFormat>(last.format);
  const multi = !!p.allPages && (p.pages ?? 1) > 1;
  const isAll = scope === "all" && multi;
  const format: ExportFormat = isAll ? "pdf" : pickedFormat;   // ทุกหน้า = PDF ไฟล์เดียวเท่านั้น
  const exportScope: ExportScope = scope === "selection" ? "selection" : "page";
  const [dpi, setDpi] = useState<number>(last.dpi);
  const [bg, setBg] = useState<"transparent" | "white">(last.bg);
  const [margin, setMargin] = useState<number>(last.margin);
  const [splitPick, setSplit] = useState<boolean>(last.split);
  const [destPick, setDest] = useState<Dest>(last.dest);
  const [albumId, setAlbumId] = useState<string>(last.albumId);
  const [outlineText, setOutlineText] = useState<boolean>(last.outlineText);
  const [outlineStrokes, setOutlineStrokes] = useState<boolean>(last.outlineStrokes);
  // ขนาดภาพแบบ Photoshop: หน่วย · ล็อกสัดส่วน · ปุ่มด่วนที่เลือก (null = กำหนดเอง) · ขนาดที่พิมพ์เอง (มม.)
  const [unit, setUnit] = useState<SizeUnit>(last.size.unit);
  const [lock, setLock] = useState<boolean>(last.size.lock);
  const [preset, setPreset] = useState<string | null>(last.size.preset);
  const [custom, setCustom] = useState<{ wMm: number; hMm: number } | null>(null);
  // ค่าที่จำไว้โหลดมาช้ากว่าเปิดป๊อป (ครั้งแรก) → ตั้งตามทีเดียว ถ้ายังไม่ได้แตะ
  const touched = useRef(false);
  const touch = <T,>(f: (v: T) => void) => (v: T) => { touched.current = true; f(v); };
  useEffect(() => {
    if (touched.current) return;
    setFormat(last.format); setDpi(last.dpi); setBg(last.bg); setMargin(last.margin); setSplit(last.split); setDest(last.dest); setAlbumId(last.albumId); setOutlineText(last.outlineText); setOutlineStrokes(last.outlineStrokes);
    setUnit(last.size.unit); setLock(last.size.lock); setPreset(last.size.preset); setCustom(null);
  }, [last]);
  const split = splitPick && scope === "selection" && p.selectedVids.length > 1 && !isAll;
  const libOk = isRaster(format) && !isAll;   // คลังรูปกลางรับเฉพาะภาพ
  const dest: Dest = libOk ? destPick : "download";
  const [albums, setAlbums] = useState<{ id: string; name: string; parent_id?: string | null }[] | null>(null);
  useEffect(() => {
    if (!p.open || dest === "download" || albums) return;
    let off = false;
    void apiFetch("/api/assets/collections").then((r) => r.json()).then((j) => { if (!off) setAlbums((j.data ?? []) as { id: string; name: string; parent_id?: string | null }[]); }).catch(() => { if (!off) setAlbums([]); });
    return () => { off = true; };
  }, [p.open, dest, albums]);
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
  // ขนาดที่จะออก: ขนาดจริง (มม.) × dpi · ปุ่มด้านยาว = ปรับมม.ให้ด้านยาวได้พิกเซลพอดี · พิมพ์เอง = custom
  const realW = box ? box.w * p.mmPerUnit : 0, realH = box ? box.h * p.mmPerUnit : 0;
  const longPreset = preset?.startsWith("long:") ? Number(preset.slice(5)) : null;
  const out = !box ? null : longPreset ? longSideSize(realW, realH, dpi, longPreset) : custom ?? { wMm: realW, hMm: realH };
  const outPx = out ? outputPx(out.wMm, out.hMm, dpi) : null;
  const effDpi = outPx ? effectiveDpi(outPx.w, realW) : dpi;
  const sizeWarn = outPx ? sizeWarning(outPx.w, outPx.h) : null;
  const px = outPx ? { w: outPx.w, h: outPx.h, dpi: effDpi, scaled: false } : null;
  const estimate = outPx && isRaster(format) ? formatBytes(estimateBytes(outPx.w, outPx.h, format as "png" | "jpg")) : null;
  const pickDpi = (d: number) => { touched.current = true; setDpi(d); setCustom(null); setPreset(`dpi:${d}`); };
  const pickLong = (L: number) => { touched.current = true; setCustom(null); setPreset(`long:${L}`); };
  const typeSide = (side: "w" | "h", v: number) => {
    if (!out) return;
    touched.current = true;
    const mmV = fromUnit(v, unit, dpi);
    setCustom(lock ? lockedPair(side, mmV, realW / (realH || 1)) : side === "w" ? { wMm: mmV, hMm: out.hMm } : { wMm: out.wMm, hMm: mmV });
    setPreset(null);
  };
  const typeDpi = (v: number) => {
    touched.current = true;
    const d = Math.round(v);
    if (out && longPreset) setCustom(out);   // แก้ dpi = ขนาดจริง (มม.) คงเดิม พิกเซลเปลี่ยนตาม
    setDpi(d);
    setPreset(!custom && !longPreset && EXPORT_SCALE_PRESETS.some((x) => x.dpi === d) ? `dpi:${d}` : null);
  };
  const toggleLock = () => {
    touched.current = true;
    const next = !lock;
    setLock(next);
    if (next && out && custom) setCustom(lockedPair("w", out.wMm, realW / (realH || 1)));
  };
  const resetSize = () => { touched.current = true; setDpi(EXPORT_DEFAULT_DPI); setCustom(null); setPreset(`dpi:${EXPORT_DEFAULT_DPI}`); setUnit("px"); setLock(true); };
  const autoName = isAll
    ? exportFileName(p.fileName, "pdf", { scope: "page" }).replace(/\.pdf$/, "-ทุกหน้า.pdf")
    : exportFileName(p.fileName, format, { scope: exportScope, page: p.page, pages: p.pages, dpi: isRaster(format) ? px?.dpi ?? dpi : undefined });
  useEffect(() => { if (!nameTouched) setName(autoName); }, [autoName, nameTouched]);
  const finalName = (() => {
    const n = name.trim() || autoName;
    return n.toLowerCase().endsWith(`.${format}`) ? n : `${n.replace(/\.(png|jpe?g|svg|pdf)$/i, "")}.${format}`;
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
    dpi: split ? effDpi : dpi, background: bg, marginMm: margin, pdfMode: mode, baseName: p.fileName, page: p.page, pages: p.pages, fontFor: p.fontFor,
    outlineText: fmt === "svg" && outlineText,
    outlineStrokes: (fmt === "svg" || (fmt === "pdf" && mode === "vector")) && outlineStrokes,
    // ขนาดที่พิมพ์ใช้กับทุกปลายทาง (ดาวน์โหลด · คลังรูปกลาง · Drive · คัดลอก PNG) · แยกทีละชิ้น = ใช้ dpi เทียบเท่า (แต่ละชิ้นขนาดต่างกัน)
    pixelSize: !split && outPx && (fmt === "png" || fmt === "jpg" || (fmt === "pdf" && mode === "raster")) ? outPx : undefined,
  });
  /** ไฟล์ที่จะดาวน์โหลด/บันทึก — ทุกหน้า = PDF ไฟล์เดียว */
  const produce = () => (isAll && p.allPages
    ? makeAllPagesPdf({ pages: p.allPages(), images: p.images, pdfMode: mode, dpi, baseName: p.fileName, fontFor: p.fontFor, outlineStrokes: mode === "vector" && outlineStrokes })
    : makeExport(req(format)));
  /** ต่อท้ายข้อความแจ้งผล: ข้อความแปลงเป็นเส้น / เปลี่ยนเป็นแบบภาพเพราะฟอนต์ขาด */
  const pdfNote = (r: ExportResult) => (r.fellBack
    ? " — มีข้อความที่หาไฟล์ฟอนต์ไม่เจอ" + (r.fellBack.missing.length ? " (" + r.fellBack.missing.join(", ") + ")" : "") + (r.mime === "application/pdf" ? " เลยทำเป็น PDF แบบภาพให้" : " เลยคงเป็นข้อความไว้")
    : r.outlined ? " — แปลงข้อความ " + r.outlined + " จุดเป็นเส้นแล้ว" : "");
  /** ไฟล์ทั้งหมดที่จะส่งออก: ปกติ 1 ไฟล์ · แยกทีละชิ้น = 1 ไฟล์ต่อชิ้น (ตั้งชื่อตามชื่อชิ้น) */
  const produceAll = async (): Promise<{ r: ExportResult; name: string }[]> => {
    if (!split) { const r = await produce(); return [{ r, name: finalName }]; }
    const used = new Set<string>(), out: { r: ExportResult; name: string }[] = [];
    const base = (nameTouched ? name.trim() : "") || p.fileName;
    for (const v of p.selectedVids) {
      try {
        const r = await makeExport({ ...req(format), vids: [v] });
        out.push({ r, name: exportItemFileName(base, p.nameOf?.(v) ?? "ชิ้น", format, used, isRaster(format) ? r.px?.dpi : undefined) });
      } catch { /* ชิ้นไม่มีขนาด (ข้อความว่าง/ซ่อน) = ข้าม */ }
    }
    if (!out.length) throw new Error("ชิ้นที่เลือกไม่มีขนาด (อาจเป็นข้อความหรือชิ้นที่ซ่อนอยู่)");
    return out;
  };
  const remember = () => { touched.current = true; setLast({ format: pickedFormat, dpi, bg, margin, split: splitPick, dest: destPick, albumId, outlineText, outlineStrokes, size: { unit, lock, preset } }); };
  const fail = (e: unknown) => toast.error((e as Error).message || "ส่งออกไม่สำเร็จ ลองใหม่อีกครั้ง");
  const empty = scope === "selection" && (!hasSel || info?.empty);

  /** ปุ่มหลัก: ดาวน์โหลด / ลงคลังรูปกลาง / ทั้งสองที่ (ตามปลายทางที่เลือก) · แยกทีละชิ้น = ทีละไฟล์ */
  const download = async () => {
    setBusy("download");
    try {
      const files = await produceAll();
      const toDisk = dest !== "library", toLib = dest !== "download";
      let libOkCount = 0, dup = 0, printCount = 0, linkFail = 0;
      const sizesAdded = new Set<string>(), sizesKept = new Set<string>();
      for (let i = 0; i < files.length; i++) {
        const { r, name: fname } = files[i];
        if (toDisk) {
          downloadBlob(r.blob, fname);
          logExport(p.fileId, { action: "download", format, scope: exportScope, name: fname, page: isAll ? undefined : p.page, size: r.blob.size });
          if (files.length > 1) await new Promise((res) => setTimeout(res, 250));   // เบราว์เซอร์บล็อกดาวน์โหลดรัว ๆ
        }
        if (toLib) {
          setSavePct(Math.round((i / files.length) * 100));
          const up = await uploadMediaAsset(new File([r.blob], fname, { type: r.mime }), {
            folder: "vector-exports", keepOriginal: true,
            library: { tags: (p.libraryTags ?? []).filter(Boolean), collectionId: albumId || undefined },
          });
          if (up.asset || up.key) libOkCount++;
          if (up.duplicate) dup++;
          // ผูกให้ใช้ต่อได้ทันที: หมวด Artwork · โฟลเดอร์ Drive "ส่งออก" · PNG = ไฟล์พิมพ์ (หน้าจัดเรียงงานพิมพ์ใส่ให้เอง)
          if (up.asset?.id) {
            // ขนาดชิ้นงานจริง (ไม่รวมขอบเผื่อ) — กล่องที่ส่งออกรวมขอบไว้ ลบออกก่อน
            const mOff = exportScope === "selection" ? margin * 2 : 0;
            const ln = await linkExportToLibrary(p.fileId, up.asset.id, { w: r.box.w * p.mmPerUnit - mOff, h: r.box.h * p.mmPerUnit - mOff });
            if (!ln) linkFail++; else {
              if (ln.print) printCount++;
              if (ln.size) { const k = `${ln.size.w} × ${ln.size.h}`; if (ln.sizeAdded) sizesAdded.add(k); else sizesKept.add(k); }
            }
          }
          logExport(p.fileId, { action: "library", format, scope: exportScope, name: fname, page: p.page, size: r.blob.size });
        }
      }
      remember();
      const first = files[0].r;
      const what = files.length > 1 ? `${files.length} ไฟล์` : `"${files[0].name}"`;
      const where = toDisk && toLib ? "ดาวน์โหลด + บันทึกลงคลังรูปกลางแล้ว" : toLib ? "บันทึกลงคลังรูปกลางแล้ว" : "ดาวน์โหลดแล้ว";
      toast.success(`${what} ${where}` + (toLib && dup ? ` (${dup} ไฟล์มีในคลังอยู่แล้ว ใช้ของเดิม)` : "") + (toLib && libOkCount < files.length ? ` · ลงคลังได้ ${libOkCount}/${files.length}` : "")
        + (printCount ? t(` · ตั้งเป็นไฟล์พิมพ์แล้ว ${printCount} ลาย (หน้าจัดเรียงงานพิมพ์ใส่ให้เอง)`, ` · set as the print file for ${printCount} artwork(s) (the print layout page attaches it by itself)`) : "")
        + (sizesAdded.size ? t(` · ใส่ขนาดลงการ์ดลายแล้ว ${[...sizesAdded].join(", ")} ซม.`, ` · added size ${[...sizesAdded].join(", ")} cm to the artwork card`) : "")
        + (sizesKept.size && !sizesAdded.size ? t(` · การ์ดลายมีขนาด ${[...sizesKept].join(", ")} ซม. อยู่แล้ว`, ` · the artwork card already has size ${[...sizesKept].join(", ")} cm`) : "")
        + (linkFail ? t(` · ${linkFail} ไฟล์ยังไม่ได้ผูกเป็นงาน Artwork — เปิดการ์ดในคลังแล้วตั้งเอง`, ` · ${linkFail} file(s) not linked as Artwork yet — open the card in the library to set it`) : "")
        + (first.px?.scaled ? ` — ภาพใหญ่เกินเลยลดเหลือ ${first.px.dpi} dpi` : "") + pdfNote(first));
    } catch (e) { fail(e); } finally { setBusy(null); setSavePct(null); }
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
      const files = await produceAll();
      for (const { r, name: fname } of files) await uploadVectorBlob(new File([r.blob], fname, { type: r.mime }), { kind: "export", fileId: p.fileId }, setSavePct);
      remember();
      toast.success(`บันทึก ${files.length > 1 ? `${files.length} ไฟล์` : `"${files[0].name}"`} ลงโฟลเดอร์ "ส่งออก" ใน Drive แล้ว` + pdfNote(files[0].r));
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
  const locked = !!busy || !!empty || (sizeWarn?.level === "block" && (isRaster(format) || (format === "pdf" && mode === "raster")) && !isAll);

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
            <Icon name={busy === "download" ? "refresh" : dest === "library" ? "photo" : "download"} className={busy === "download" ? "animate-spin" : ""} />
            {dest === "library" ? "บันทึกลงคลังรูป" : dest === "both" ? "ดาวน์โหลด + ลงคลัง" : `ดาวน์โหลด ${format.toUpperCase()}`}{split ? ` (${p.selectedVids.length} ไฟล์)` : ""}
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
            <div className="grid grid-cols-2 gap-1.5">
              {FORMATS.map((f) => (
                <button key={f.key} type="button" disabled={isAll && f.key !== "pdf"} onClick={() => touch(setFormat)(f.key)}
                  className={`rounded-lg border px-2 py-1.5 text-left ${format === f.key ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 bg-white hover:bg-slate-50"} disabled:cursor-not-allowed disabled:opacity-40`}>
                  <div className="text-[13px] font-semibold">{f.label}</div>
                  <div className={`text-[11px] ${format === f.key ? "text-slate-200" : "text-slate-500"}`}>{f.hint}</div>
                </button>
              ))}
            </div>
          </Row>
          {(isRaster(format) || (format === "pdf" && mode === "raster")) && (
            <Row label="ขนาดภาพ">
              {isAll || !out || !outPx ? (
                <Seg value={dpi} onChange={pickDpi} options={EXPORT_SCALE_PRESETS.map((d) => ({ key: d.dpi, label: d.label }))} />
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center gap-1.5">
                    <NumBox label="กว้าง" value={toUnit(out.wMm, unit, dpi)} onCommit={(v) => typeSide("w", v)} className="w-0 flex-1" />
                    <span className="text-[12px] text-slate-400">×</span>
                    <NumBox label="สูง" value={toUnit(out.hMm, unit, dpi)} onCommit={(v) => typeSide("h", v)} className="w-0 flex-1" />
                    <select aria-label="หน่วย" value={unit} onChange={(e) => { touched.current = true; setUnit(e.currentTarget.value as SizeUnit); }}
                      className="h-9 shrink-0 rounded-lg border border-slate-300 bg-white px-1.5 text-[13px]">
                      {SIZE_UNITS.map((u) => <option key={u.key} value={u.key}>{u.label}</option>)}
                    </select>
                    <button type="button" onClick={toggleLock} aria-pressed={lock} title={lock ? "ล็อกสัดส่วนอยู่ — แก้กว้าง สูงเปลี่ยนตาม (กดเพื่อปลด)" : "ไม่ล็อกสัดส่วน — ภาพจะยืด/บีบตามที่พิมพ์ (กดเพื่อล็อก)"}
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${lock ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 bg-white text-slate-500"}`}>
                      <Icon name={lock ? "lock" : "lock-open"} />
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5 whitespace-nowrap text-[12.5px] text-slate-600">
                    ความละเอียด <NumBox label="ความละเอียด dpi" value={dpi} min={1} max={2400} onCommit={typeDpi} className="w-20" /> dpi
                    <button type="button" onClick={resetSize} className="ml-auto shrink-0 whitespace-nowrap rounded-md px-1.5 text-[12px] text-slate-500 underline-offset-2 hover:underline" title="กลับเป็น 300 dpi ขนาดจริง">ค่าเริ่มต้น</button>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11.5px] text-slate-400">ด่วน</span>
                    {EXPORT_SCALE_PRESETS.map((d) => (
                      <button key={d.dpi} type="button" onClick={() => pickDpi(d.dpi)}
                        className={`min-h-8 rounded-lg border px-2.5 text-[12.5px] ${preset === `dpi:${d.dpi}` ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}>{d.label}</button>
                    ))}
                    {LONG_SIDE_PRESETS.map((L) => (
                      <button key={L} type="button" onClick={() => pickLong(L)} title={`ด้านยาว ${L.toLocaleString()} px อีกด้านตามสัดส่วน`}
                        className={`min-h-8 rounded-lg border px-2.5 text-[12.5px] ${preset === `long:${L}` ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}>ยาว {L.toLocaleString()}</button>
                    ))}
                  </div>
                  <div className="text-[12px] text-slate-500">
                    <b className="text-slate-800">{outPx.w.toLocaleString()} × {outPx.h.toLocaleString()} px</b> · เทียบเท่า {effDpi.toLocaleString()} dpi ที่ขนาดจริง {mm(box!.w)} × {mm(box!.h)} มม.{estimate ? ` · ไฟล์ประมาณ ${estimate}` : ""}
                  </div>
                  {sizeWarn && <div className={`rounded-md px-2 py-1 text-[12px] ${sizeWarn.level === "small" ? "bg-amber-50 text-amber-800" : "bg-red-50 text-red-700"}`}>{sizeWarn.text}</div>}
                </div>
              )}
            </Row>
          )}
          {format === "png" && (
            <Row label="พื้นหลัง">
              <Seg value={bg} onChange={touch(setBg)} options={[{ key: "transparent", label: "โปร่งใส" }, { key: "white", label: "สีขาว" }]} />
            </Row>
          )}
          {(format === "svg" || (format === "pdf" && mode === "vector")) && (
            <Row label="เส้นขอบ">
              <Seg value={outlineStrokes ? 1 : 0} onChange={(v) => touch(setOutlineStrokes)(v === 1)} options={[{ key: 0, label: "คงเป็นเส้น (แก้ความหนาต่อได้)" }, { key: 1, label: "แปลงเส้นเป็นรูปทรง (เลเซอร์/โรงงาน)" }]} />
            </Row>
          )}
          {format === "svg" && (info?.warnings.text ?? 0) > 0 && (
            <Row label="ข้อความ">
              <Seg value={outlineText ? 1 : 0} onChange={(v) => touch(setOutlineText)(v === 1)} options={[{ key: 1, label: "แปลงเป็นเส้น (ตรงทุกเครื่อง)" }, { key: 0, label: "คงเป็นข้อความ (แก้ต่อได้)" }]} />
              {outlineText && !p.fontFor && <div className="mt-1 text-[12px] text-amber-700">ยังหาไฟล์ฟอนต์ไม่ได้ — ข้อความจะคงเป็นข้อความ</div>}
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
              <Seg value={margin} onChange={touch(setMargin)} options={MARGINS.map((m) => ({ key: m as number, label: m ? `${m} มม.` : "ชิดชิ้นงาน" }))} />
            </Row>
          )}
          {scope === "selection" && p.selectedVids.length > 1 && !isAll && (
            <Row label="จำนวนไฟล์">
              <Seg value={splitPick ? 1 : 0} onChange={(v) => touch(setSplit)(v === 1)} options={[{ key: 0, label: "รวมเป็นไฟล์เดียว" }, { key: 1, label: `แยกทีละชิ้น (${p.selectedVids.length} ไฟล์)` }]} />
              {split && <div className="mt-1 text-[12px] text-slate-500">ตั้งชื่อไฟล์ตามชื่อชิ้นในแผงเลเยอร์ เช่น {exportItemFileName(p.fileName, p.nameOf?.(p.selectedVids[0]) ?? "ชิ้น", format, new Set(), isRaster(format) ? dpi : undefined)}</div>}
            </Row>
          )}
          <Row label="ส่งไปที่">
            <Seg value={dest} onChange={touch(setDest)} options={[
              { key: "download", label: "ดาวน์โหลด" },
              { key: "library", label: "คลังรูปกลาง", disabled: !libOk },
              { key: "both", label: "ทั้งสองที่", disabled: !libOk },
            ]} />
            {!libOk && <div className="mt-1 text-[12px] text-slate-500">คลังรูปกลางรับเฉพาะภาพ PNG / JPG · SVG / PDF ใช้ปุ่ม &quot;บันทึกลง Drive&quot;</div>}
          </Row>
          {dest !== "download" && (
            <Row label="อัลบั้ม">
              {albums ? <AlbumSelect albums={albums} value={albumId} onChange={touch(setAlbumId)} noneLabel="— ไม่ใส่อัลบั้ม —" compact />
                : <div className="text-[12px] text-slate-400">กำลังโหลดอัลบั้ม…</div>}
              {(p.libraryTags ?? []).filter(Boolean).length > 0 && <div className="mt-1 text-[12px] text-slate-500">ติดแท็กให้เอง: {(p.libraryTags ?? []).filter(Boolean).join(" · ")}</div>}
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

        <div className="order-first space-y-2 md:order-none">
          <div className="relative flex aspect-square items-center justify-center overflow-hidden rounded-xl border border-slate-200 p-3"
            style={{ backgroundColor: "#fff", backgroundImage: format === "png" && bg === "transparent" ? "linear-gradient(45deg,#eef2f6 25%,transparent 25%,transparent 75%,#eef2f6 75%),linear-gradient(45deg,#eef2f6 25%,transparent 25%,transparent 75%,#eef2f6 75%)" : undefined, backgroundSize: "16px 16px", backgroundPosition: "0 0,8px 8px" }}>
            {empty ? <div className="px-4 text-center text-[12.5px] text-slate-500">ชิ้นที่เลือกไม่มีขนาด<br />(อาจเป็นข้อความหรือชิ้นที่ซ่อนอยู่)</div>
              : previewErr ? <div className="px-4 text-center text-[12.5px] text-red-600">{previewErr}</div>
              : preview ? <PreviewImg src={preview} />
              : <div className="text-[12px] text-slate-400">กำลังเตรียมภาพ…</div>}
            {!empty && !isAll && px && (isRaster(format) || (format === "pdf" && mode === "raster")) && (
              <span className="absolute bottom-1.5 right-1.5 rounded bg-slate-900/75 px-1.5 py-0.5 text-[11px] tabular-nums text-white">{px.w.toLocaleString()} × {px.h.toLocaleString()} px</span>
            )}
          </div>
          {isAll && allInfo && (
            <div className="rounded-lg bg-slate-50 px-3 py-2 text-[12px] leading-5 text-slate-600">
              <div><b className="text-slate-800">{allInfo.count} หน้า</b> ในไฟล์ PDF เดียว · ภาพตัวอย่าง = หน้าที่เปิดอยู่</div>
            </div>
          )}
          {box && !empty && !isAll && (
            <div className="rounded-lg bg-slate-50 px-3 py-2 text-[12px] leading-5 text-slate-600">
              <div>ขนาดจริง <b className="text-slate-800">{mm(box.w)} × {mm(box.h)} มม.</b></div>
              {(isRaster(format) || (format === "pdf" && mode === "raster")) && px && (
                <div>{px.w.toLocaleString()} × {px.h.toLocaleString()} px{estimate ? <> · ไฟล์ {estimate}</> : null}</div>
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
  const [blank, setBlank] = useState(false);
  useEffect(() => { setBad(false); setBlank(false); }, [src]);
  if (bad) return <div className="px-4 text-center text-[12px] text-slate-500">ดูตัวอย่างไม่ได้ (ไฟล์ใหญ่) — ส่งออกได้ตามปกติ</div>;
  return (
    <div className="relative flex h-full w-full items-center justify-center">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img ref={ref} src={src} alt="ตัวอย่างไฟล์ที่จะส่งออก" className="max-h-full max-w-full object-contain" onError={() => setBad(true)}
        onLoad={(e) => { const im = e.currentTarget; setBlank(canvasLooksEmpty(im, im.naturalWidth || 96, im.naturalHeight || 96)); }} />
      {blank && <div className="absolute inset-x-3 bottom-2 rounded-md bg-amber-50 px-2 py-1 text-center text-[11.5px] text-amber-800">ตัวอย่างว่าง — ชิ้นที่เลือกอาจอยู่นอกกรอบตัดขอบหรือซ่อนอยู่ ลองเลือกทั้งกลุ่ม หรือส่งออกเป็น SVG/PDF</div>}
    </div>
  );
}
