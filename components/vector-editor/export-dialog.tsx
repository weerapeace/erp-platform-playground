"use client";

/**
 * Vector Editor — ป๊อปส่งออก (เซสชัน 4 · ออกแบบใหม่ 2026-12-11 แบบ A + ข้อเสนอ 1–10)
 *   PC: ซ้าย = ภาพตัวอย่างใหญ่ (พอดี / 100% / 400% ดูพิกเซลจริง) + กล่อง "หน้าจัดเรียงงานพิมพ์จะเห็น"
 *       ขวา = สูตรส่งออก · ส่งออกอะไร · ชนิดไฟล์ (การ์ด 4 ใบ) · ขนาดจริง (ซม./มม./นิ้ว/px) · ความละเอียด PPI · แถบความคม · เตือนรูปละเอียดต่ำ · ตั้งค่าเพิ่ม (พับ)
 *       ล่าง = คัดลอก · คลังรูป · Drive · ปุ่มใหญ่ ดาวน์โหลด
 *   มือถือ: แผ่นเลื่อนขึ้นจากล่าง (BottomSheet) — ภาพตัวอย่างบน ตั้งค่าเรียงลงมา ปุ่มดาวน์โหลดเต็มความกว้าง
 * ใช้: <VectorExportDialog open onClose fileId fileName svg mmPerUnit images selectedVids page pages canSave onSaved onTraceImage />
 *   svg = SVG ของหน้าปัจจุบัน (หน้าที่แก้แล้ว ส่ง scene.serialize() มาแทนได้เลย)
 * งานหลัก = lib/vector-editor/export-run.ts (เบราว์เซอร์) + export.ts (pure) · ขนาด = export-size + units · PPI/ความคม/สูตร = export-plan
 * PNG/JPG ฝัง PPI ในไฟล์ (lib/vector-editor/image-dpi) ทุกปลายทาง → คลังรูป/หน้าจัดเรียงงานพิมพ์ได้ขนาดจริงที่ตั้งไว้
 * จำค่าล่าสุดต่อผู้ใช้ (useUserPref vector_export_last) · สูตรของผู้ใช้ (vector_export_presets — เปลี่ยนชื่อ/ลบได้ · ลบแล้วย้อนกลับได้)
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useUserPref } from "@/lib/use-user-pref";
import { useMediaQuery } from "@/lib/use-media-query";
import { apiFetch } from "@/lib/api";
import { uploadMediaAsset } from "@/lib/media-upload";
import { AlbumSelect } from "@/components/album-picker";
import { ERPModal } from "@/components/modal";
import { BottomSheet } from "@/components/modal/bottom-sheet";
import { ERPInput } from "@/components/form";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { UploadProgress } from "@/components/upload-progress";
import { canCopyImage, downloadBlob } from "@/lib/image-clipboard";
import { linkExportToLibrary, uploadVectorBlob } from "@/lib/vector-editor/client";
import { useT } from "@/components/i18n";
import type { VImage } from "@/lib/vector-editor/import-svg";
import { LONG_SIDE_PRESETS, SIZE_PREF_DEFAULT, effectiveDpi, estimateBytes, formatBytes, fromUnit, lockedPair, longSideSize, outputPx, parseSizePref, sizeWarning, toUnit, type SizePref, type SizeUnit } from "@/lib/vector-editor/export-size";
import { EXPORT_DEFAULT_DPI, buildExportSvg, exportFileName, exportItemFileName, type ExportFormat, type ExportScope } from "@/lib/vector-editor/export";
import { canvasLooksEmpty, copyPng, copySvg, imageHrefResolver, inspectExport, logExport, makeAllPagesPdf, makeExport, type ExportResult, type PdfMode } from "@/lib/vector-editor/export-run";
import { BUILTIN_PRESETS, PPI_LEVELS, PPI_MAX, PPI_MIN, PRESETS_PREF, addPreset, checkImages, clampPpi, estimateJpgBytes, matchPreset, parsePresets, removePreset, renamePreset, type ExportPreset, type PlacedImage, type Sharpness } from "@/lib/vector-editor/export-plan";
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
  /** ปุ่ม "แปลงเป็นเวกเตอร์" ในกล่องเตือนรูปละเอียดต่ำ → ปิดป๊อปแล้วเปิดแผงแปลงรูปเป็นเส้นของตัวแก้ไข (ไม่ส่ง = ไม่โชว์ปุ่ม) */
  onTraceImage?: (vid: string) => void;
};
type UiScope = ExportScope | "all";
type Dest = "download" | "library" | "both";
type LastExport = { format: ExportFormat; dpi: number; bg: "transparent" | "white"; margin: number; split: boolean; dest: Dest; albumId: string; outlineText: boolean; outlineStrokes: boolean; size: SizePref; jpgQuality: number };
const LAST_DEFAULT: LastExport = { format: "png", dpi: EXPORT_DEFAULT_DPI, bg: "transparent", margin: 0, split: false, dest: "download", albumId: "", outlineText: true, outlineStrokes: false, size: SIZE_PREF_DEFAULT, jpgQuality: 92 };
const parseLast = (v: unknown): LastExport | null => {
  if (!v || typeof v !== "object") return null;
  const o = v as Partial<LastExport>;
  return {
    format: o.format === "jpg" || o.format === "svg" || o.format === "pdf" ? o.format : "png",
    dpi: typeof o.dpi === "number" && o.dpi >= PPI_MIN && o.dpi <= PPI_MAX ? o.dpi : EXPORT_DEFAULT_DPI,
    bg: o.bg === "white" ? "white" : "transparent",
    margin: typeof o.margin === "number" && o.margin >= 0 && o.margin <= 50 ? o.margin : 0,
    split: o.split === true, dest: o.dest === "library" || o.dest === "both" ? o.dest : "download",
    albumId: typeof o.albumId === "string" ? o.albumId : "", outlineText: o.outlineText !== false,
    outlineStrokes: o.outlineStrokes === true,
    size: parseSizePref(o.size),
    jpgQuality: typeof o.jpgQuality === "number" && o.jpgQuality >= 60 && o.jpgQuality <= 100 ? Math.round(o.jpgQuality) : 92,
  };
};

const MARGINS = [0, 1, 2, 5] as const;
const isRaster = (f: ExportFormat) => f === "png" || f === "jpg";
const UNIT_KEYS: SizeUnit[] = ["cm", "mm", "in", "px"];

/** วัดรูปที่ฝังในงาน: พิกเซลต้นฉบับ (VImage) + ขนาดที่วางจริง (มม.) — วาง SVG ซ่อนไว้แล้วอ่านขนาดจากเบราว์เซอร์ */
function measurePlacedImages(svg: string, vids: string[] | null, mmPerUnit: number, images: VImage[]): PlacedImage[] {
  if (typeof document === "undefined" || !images.length || !svg.includes("vector-img:")) return [];
  const byId = new Map(images.map((i) => [i.id, i]));
  const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
  const root = doc.documentElement;
  if (!root || root.nodeName.toLowerCase() !== "svg") return [];
  const vb = (root.getAttribute("viewBox") ?? "").split(/[\s,]+/).map(Number);
  const vbW = vb.length === 4 && vb[2] > 0 ? vb[2] : 1000, vbH = vb.length === 4 && vb[3] > 0 ? vb[3] : 1000;
  root.setAttribute("width", String(vbW)); root.setAttribute("height", String(vbH));
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;left:-99999px;top:0;width:1px;height:1px;overflow:hidden;visibility:hidden;pointer-events:none";
  const live = document.importNode(root, true) as unknown as SVGSVGElement;
  host.appendChild(live);
  document.body.appendChild(host);
  try {
    const only = vids?.length ? new Set(vids) : null;
    const rm = live.getScreenCTM();
    const rootScale = rm ? Math.hypot(rm.a, rm.b) || 1 : 1;
    const out: PlacedImage[] = [];
    live.querySelectorAll("image").forEach((el, i) => {
      const href = el.getAttribute("href") ?? el.getAttributeNS("http://www.w3.org/1999/xlink", "href") ?? "";
      if (!href.startsWith("vector-img:")) return;
      const img = byId.get(href.slice("vector-img:".length));
      if (!img?.width || !img.height) return;
      let vid: string | undefined, inSel = !only, hidden = false;
      for (let n: Element | null = el; n && n !== (live as unknown as Element); n = n.parentElement) {
        const v = n.getAttribute("data-vid");
        if (v && !vid) vid = v;
        if (v && only?.has(v)) inSel = true;
        const h = n.getAttribute("data-ve-hidden");
        if ((h && h !== "0" && h !== "false") || n.getAttribute("display") === "none") hidden = true;
      }
      if (!inSel || hidden) return;
      const g = el as unknown as SVGGraphicsElement;
      const bb = g.getBBox(), m = g.getScreenCTM();
      if (!m || !bb.width) return;
      const sx = Math.hypot(m.a, m.b) / rootScale, sy = Math.hypot(m.c, m.d) / rootScale;
      out.push({ id: `${img.id}#${i}`, vid, name: img.name || `${img.width}×${img.height}`, pxW: img.width, pxH: img.height, wMm: bb.width * sx * mmPerUnit, hMm: bb.height * sy * mmPerUnit });
    });
    return out;
  } catch { return []; } finally { host.remove(); }
}

function Seg<T extends string | number>({ value, options, onChange, disabled, full }: { value: T; options: { key: T; label: React.ReactNode; disabled?: boolean; title?: string }[]; onChange: (v: T) => void; disabled?: boolean; full?: boolean }) {
  return (
    <div className={full ? "grid gap-1" : "flex flex-wrap gap-1.5"} style={full ? { gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` } : undefined}>
      {options.map((o) => (
        <button key={String(o.key)} type="button" disabled={disabled || o.disabled} onClick={() => onChange(o.key)} title={o.title} aria-pressed={value === o.key}
          className={`min-h-9 rounded-lg border px-2.5 text-[13px] transition ${value === o.key ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"} disabled:cursor-not-allowed disabled:opacity-40`}>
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

const Sec = ({ label, children, right }: { label: string; children: React.ReactNode; right?: React.ReactNode }) => (
  <div className="space-y-1.5">
    <div className="flex items-center gap-2 text-[11.5px] font-semibold uppercase tracking-wide text-slate-500"><span className="flex-1">{label}</span>{right}</div>
    {children}
  </div>
);

export function VectorExportDialog(p: VectorExportDialogProps) {
  const toast = useToast();
  const t = useT();
  // จอมือถือ/คอม: อ่านขนาดจอทันทีตอนเปิด (useMediaQuery คืน false ในรอบแรก → ถ้าใช้ตรง ๆ จอคอมจะเปิดแผ่นมือถือแวบหนึ่ง
  // แล้วตัวจัดการปุ่มย้อนกลับของแผ่นนั้นสั่ง history.back() ตอนถูกถอด → ป๊อปคอมที่เพิ่งเปิดปิดตัวเอง)
  const WIDE = "(min-width: 768px)";
  const [wideAtOpen] = useState(() => typeof window === "undefined" || window.matchMedia(WIDE).matches);
  const wideNow = useMediaQuery(WIDE);
  const [mqReady, setMqReady] = useState(false);
  useEffect(() => { setMqReady(true); }, []);
  const phone = !(mqReady ? wideNow : wideAtOpen);
  const hasSel = p.selectedVids.length > 0;
  const [scope, setScope] = useState<UiScope>(hasSel ? "selection" : "page");
  // ค่าที่ใช้ล่าสุด (จำต่อผู้ใช้) — Ctrl+Alt+E เปิดมาพร้อมค่าเดิม
  const [last, setLast] = useUserPref<LastExport>("vector_export_last", LAST_DEFAULT, parseLast);
  const [myPresets, setMyPresets] = useUserPref<ExportPreset[]>(PRESETS_PREF, [], parsePresets);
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
  const [jpgQ, setJpgQ] = useState<number>(last.jpgQuality);
  // ขนาดแบบ Photoshop: หน่วย · ล็อกสัดส่วน · ปุ่มด่วนที่เลือก (null = กำหนดเอง) · ขนาดที่พิมพ์เอง (มม.)
  const [unit, setUnit] = useState<SizeUnit>(last.size.unit);
  const [lock, setLock] = useState<boolean>(last.size.lock);
  const [preset, setPreset] = useState<string | null>(last.size.preset);
  const [custom, setCustom] = useState<{ wMm: number; hMm: number } | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  // ค่าที่จำไว้โหลดมาช้ากว่าเปิดป๊อป (ครั้งแรก) → ตั้งตามทีเดียว ถ้ายังไม่ได้แตะ
  const touched = useRef(false);
  const touch = <T,>(f: (v: T) => void) => (v: T) => { touched.current = true; f(v); };
  useEffect(() => {
    if (touched.current) return;
    setFormat(last.format); setDpi(last.dpi); setBg(last.bg); setMargin(last.margin); setSplit(last.split); setDest(last.dest); setAlbumId(last.albumId); setOutlineText(last.outlineText); setOutlineStrokes(last.outlineStrokes); setJpgQ(last.jpgQuality);
    setUnit(last.size.unit); setLock(last.size.lock); setPreset(last.size.preset); setCustom(null);
  }, [last]);
  const split = splitPick && scope === "selection" && p.selectedVids.length > 1 && !isAll;
  const libOk = isRaster(format) && !isAll;   // คลังรูปกลางรับเฉพาะภาพ
  const dest: Dest = libOk ? destPick : "download";
  const [albums, setAlbums] = useState<{ id: string; name: string; parent_id?: string | null }[] | null>(null);
  useEffect(() => {
    if (!p.open || !libOk || !moreOpen || albums) return;
    let off = false;
    void apiFetch("/api/assets/collections").then((r) => r.json()).then((j) => { if (!off) setAlbums((j.data ?? []) as { id: string; name: string; parent_id?: string | null }[]); }).catch(() => { if (!off) setAlbums([]); });
    return () => { off = true; };
  }, [p.open, libOk, moreOpen, albums]);
  const [pdfMode, setPdfMode] = useState<PdfMode | null>(null);   // null = เลือกให้ตามเนื้อหา
  const [name, setName] = useState("");
  const [nameTouched, setNameTouched] = useState(false);
  const [busy, setBusy] = useState<null | "download" | "copy-png" | "copy-svg" | "save" | "library">(null);
  const [savePct, setSavePct] = useState<number | null>(null);

  // เปิดใหม่ทุกครั้ง: มีชิ้นที่เลือก = ส่งออกชิ้นนั้น (ทางลัด 3 คลิก)
  useEffect(() => { if (p.open) { setScope(hasSel ? "selection" : "page"); setNameTouched(false); } }, [p.open]); // eslint-disable-line react-hooks/exhaustive-deps

  const vids = scope === "selection" ? p.selectedVids : null;
  const vidsKey = vids?.join(",") ?? "";
  const info = useMemo(() => (p.open ? inspectExport(p.svg, vids) : null), [p.open, p.svg, vidsKey]); // eslint-disable-line react-hooks/exhaustive-deps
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
  const rasterOut = isRaster(format) || (format === "pdf" && mode === "raster");
  const box = useMemo(() => {
    if (!info?.box) return null;
    const m = scope === "selection" ? margin / (p.mmPerUnit || 1) : 0;
    return { x: info.box.x - m, y: info.box.y - m, w: info.box.w + 2 * m, h: info.box.h + 2 * m };
  }, [info, margin, scope, p.mmPerUnit]);
  // ขนาดที่จะออก: ขนาดจริง (มม.) × PPI · ปุ่มด้านยาว = ปรับมม.ให้ด้านยาวได้พิกเซลพอดี · พิมพ์เอง = custom
  const realW = box ? box.w * p.mmPerUnit : 0, realH = box ? box.h * p.mmPerUnit : 0;
  const longPreset = preset?.startsWith("long:") ? Number(preset.slice(5)) : null;
  const out = !box ? null : longPreset ? longSideSize(realW, realH, dpi, longPreset) : custom ?? { wMm: realW, hMm: realH };
  const outPx = out ? outputPx(out.wMm, out.hMm, dpi) : null;
  const effDpi = outPx ? effectiveDpi(outPx.w, realW) : dpi;
  const sizeWarn = outPx ? sizeWarning(outPx.w, outPx.h) : null;
  const scale = out && realW > 0 ? out.wMm / realW : 1;
  const estBytes = outPx && isRaster(format) ? (format === "jpg" ? estimateJpgBytes(outPx.w, outPx.h, jpgQ) : estimateBytes(outPx.w, outPx.h, "png")) : null;
  const estimate = estBytes != null ? formatBytes(estBytes) : null;
  /** เปลี่ยน PPI = ขนาดจริงคงเดิม พิกเซลเปลี่ยนตาม (แบบ Photoshop resample) */
  const setPpi = (v: number) => {
    touched.current = true;
    const d = clampPpi(v);
    if (out && longPreset) setCustom(out);
    setDpi(d);
    setPreset(!custom && !longPreset ? `dpi:${d}` : null);
  };
  const pickLong = (L: number) => { touched.current = true; setCustom(null); setPreset(`long:${L}`); };
  const typeSide = (side: "w" | "h", v: number) => {
    if (!out) return;
    touched.current = true;
    const mmV = fromUnit(v, unit, dpi);
    setCustom(lock ? lockedPair(side, mmV, realW / (realH || 1)) : side === "w" ? { wMm: mmV, hMm: out.hMm } : { wMm: out.wMm, hMm: mmV });
    setPreset(null);
  };
  const toggleLock = () => {
    touched.current = true;
    const next = !lock;
    setLock(next);
    if (next && out && custom) setCustom(lockedPair("w", out.wMm, realW / (realH || 1)));
  };
  const pickUnit = (u: SizeUnit) => { touched.current = true; setUnit(u); setLast({ ...last, size: { ...last.size, unit: u } }); };   // จำหน่วยล่าสุดทันที
  const resetSize = () => { touched.current = true; setDpi(EXPORT_DEFAULT_DPI); setCustom(null); setPreset(`dpi:${EXPORT_DEFAULT_DPI}`); setLock(true); };
  const autoName = isAll
    ? exportFileName(p.fileName, "pdf", { scope: "page" }).replace(/\.pdf$/, "-ทุกหน้า.pdf")
    : exportFileName(p.fileName, format, { scope: exportScope, page: p.page, pages: p.pages, dpi: isRaster(format) ? dpi : undefined });
  useEffect(() => { if (!nameTouched) setName(autoName); }, [autoName, nameTouched]);
  const finalName = (() => {
    const n = name.trim() || autoName;
    return n.toLowerCase().endsWith(`.${format}`) ? n : `${n.replace(/\.(png|jpe?g|svg|pdf)$/i, "")}.${format}`;
  })();

  // รูปที่ฝังในงาน → ความคมที่ขนาด/PPI นี้ (ข้อเสนอ 2)
  const [placed, setPlaced] = useState<PlacedImage[]>([]);
  useEffect(() => { setPlaced(p.open && !isAll ? measurePlacedImages(p.svg, vids, p.mmPerUnit, p.images) : []); }, [p.open, isAll, p.svg, vidsKey, p.mmPerUnit, p.images]); // eslint-disable-line react-hooks/exhaustive-deps
  const sharp = useMemo(() => checkImages(placed, scale, dpi), [placed, scale, dpi]);
  const badImgs = rasterOut ? sharp.list.filter((c) => c.level !== "sharp") : [];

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
  }, [p.open, p.svg, vidsKey, margin, p.mmPerUnit, resolver]); // eslint-disable-line react-hooks/exhaustive-deps

  const req = (fmt: ExportFormat) => ({
    svg: p.svg, mmPerUnit: p.mmPerUnit, images: p.images, format: fmt, scope: exportScope, vids: p.selectedVids,
    dpi: split ? effDpi : dpi, background: bg, marginMm: margin, pdfMode: mode, baseName: p.fileName, page: p.page, pages: p.pages, fontFor: p.fontFor,
    outlineText: fmt === "svg" && outlineText,
    outlineStrokes: (fmt === "svg" || (fmt === "pdf" && mode === "vector")) && outlineStrokes,
    // ขนาดที่ตั้งใช้กับทุกปลายทาง (ดาวน์โหลด · คลังรูปกลาง · Drive · คัดลอก PNG) · แยกทีละชิ้น = ใช้ dpi เทียบเท่า (แต่ละชิ้นขนาดต่างกัน)
    pixelSize: !split && outPx && (fmt === "png" || fmt === "jpg" || (fmt === "pdf" && mode === "raster")) ? outPx : undefined,
    // PPI ที่ฝังในไฟล์ = ค่าที่ตั้ง → ขนาดจริงในโปรแกรมอื่น = พิกเซล ÷ PPI = ขนาดที่ตั้งในหน้าต่างนี้ (ทั้งไฟล์เดียวและแยกทีละชิ้น)
    fileDpi: dpi, jpgQuality: jpgQ / 100,
  });

  // ดูพิกเซลจริง 100% / 400% (ข้อเสนอ 5) — วาดไฟล์จริงตามค่าที่ตั้ง แล้วโชว์แบบไม่เกลี่ย
  const [zoom, setZoom] = useState<"fit" | 1 | 4>("fit");
  const [pix, setPix] = useState<{ url: string; w: number; h: number } | null>(null);
  const [pixBusy, setPixBusy] = useState(false);
  const [pixErr, setPixErr] = useState<string | null>(null);
  const empty = scope === "selection" && (!hasSel || info?.empty);
  const pixKey = JSON.stringify([p.open, zoom, format, dpi, bg, margin, outPx, vidsKey, jpgQ, mode, p.svg.length, scope, rasterOut, empty, isAll]);
  useEffect(() => {
    if (!p.open || zoom === "fit" || !rasterOut || empty || isAll || !outPx) { setPix(null); return; }
    let off = false, url: string | null = null;
    setPixBusy(true); setPixErr(null);
    const tm = setTimeout(async () => {
      try {
        const r = await makeExport({ ...req(format === "jpg" ? "jpg" : "png"), pixelSize: outPx });
        if (off) return;
        url = URL.createObjectURL(r.blob);
        setPix({ url, w: r.px?.w ?? outPx.w, h: r.px?.h ?? outPx.h });
      } catch (e) { if (!off) setPixErr((e as Error).message); } finally { if (!off) setPixBusy(false); }
    }, 350);
    return () => { off = true; clearTimeout(tm); if (url) URL.revokeObjectURL(url); };
  }, [pixKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!rasterOut) setZoom("fit"); }, [rasterOut]);

  /** ไฟล์ที่จะดาวน์โหลด/บันทึก — ทุกหน้า = PDF ไฟล์เดียว */
  const produce = () => (isAll && p.allPages
    ? makeAllPagesPdf({ pages: p.allPages(), images: p.images, pdfMode: mode, dpi, baseName: p.fileName, fontFor: p.fontFor, outlineStrokes: mode === "vector" && outlineStrokes })
    : makeExport(req(format)));
  /** ต่อท้ายข้อความแจ้งผล: ข้อความแปลงเป็นเส้น / เปลี่ยนเป็นแบบภาพเพราะฟอนต์ขาด */
  const pdfNote = (r: ExportResult) => (r.fellBack
    ? t(" — มีข้อความที่หาไฟล์ฟอนต์ไม่เจอ", " — some text uses fonts that weren't found") + (r.fellBack.missing.length ? " (" + r.fellBack.missing.join(", ") + ")" : "") + (r.mime === "application/pdf" ? t(" เลยทำเป็น PDF แบบภาพให้", " so it was made as an image PDF") : t(" เลยคงเป็นข้อความไว้", " so it stays as text"))
    : r.outlined ? t(` — แปลงข้อความ ${r.outlined} จุดเป็นเส้นแล้ว`, ` — outlined ${r.outlined} text item(s)`) : "");
  /** ไฟล์ทั้งหมดที่จะส่งออก: ปกติ 1 ไฟล์ · แยกทีละชิ้น = 1 ไฟล์ต่อชิ้น (ตั้งชื่อตามชื่อชิ้น) */
  const produceAll = async (): Promise<{ r: ExportResult; name: string }[]> => {
    if (!split) { const r = await produce(); return [{ r, name: finalName }]; }
    const used = new Set<string>(), list: { r: ExportResult; name: string }[] = [];
    const base = (nameTouched ? name.trim() : "") || p.fileName;
    for (const v of p.selectedVids) {
      try {
        const r = await makeExport({ ...req(format), vids: [v] });
        list.push({ r, name: exportItemFileName(base, p.nameOf?.(v) ?? "ชิ้น", format, used, isRaster(format) ? r.px?.dpi : undefined) });
      } catch { /* ชิ้นไม่มีขนาด (ข้อความว่าง/ซ่อน) = ข้าม */ }
    }
    if (!list.length) throw new Error(t("ชิ้นที่เลือกไม่มีขนาด (อาจเป็นข้อความหรือชิ้นที่ซ่อนอยู่)", "The selected items have no size (they may be text or hidden)"));
    return list;
  };
  const remember = () => { touched.current = true; setLast({ format: pickedFormat, dpi, bg, margin, split: splitPick, dest: destPick, albumId, outlineText, outlineStrokes, size: { unit, lock, preset }, jpgQuality: jpgQ }); };
  const fail = (e: unknown) => toast.error((e as Error).message || t("ส่งออกไม่สำเร็จ ลองใหม่อีกครั้ง", "Export failed — please try again"));
  /** ขนาดที่พิมพ์ออกมาจริงของไฟล์ (มม.) ไม่รวมขอบเผื่อ — ตรงกับที่โปรแกรมอื่นอ่านจาก PPI ในไฟล์ */
  const printedMm = (r: ExportResult) => {
    const artW = r.box.w * p.mmPerUnit, artH = r.box.h * p.mmPerUnit;
    const k = r.px && r.px.dpi > 0 && artW > 0 ? ((r.px.w / r.px.dpi) * 25.4) / artW : 1;
    const mOff = exportScope === "selection" ? margin * 2 : 0;
    return { w: (artW - mOff) * k, h: (artH - mOff) * k };
  };

  /** ดาวน์โหลด / ลงคลังรูปกลาง / ทั้งสองที่ · แยกทีละชิ้น = ทีละไฟล์ */
  const run = async (to: Dest) => {
    setBusy(to === "library" ? "library" : "download");
    try {
      const files = await produceAll();
      const toDisk = to !== "library", toLib = to !== "download";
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
            const ln = await linkExportToLibrary(p.fileId, up.asset.id, printedMm(r));   // ขนาดบนการ์ด = ขนาดที่ส่งออก (ตรงกับ PPI ในไฟล์)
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
      const what = files.length > 1 ? t(`${files.length} ไฟล์`, `${files.length} files`) : `"${files[0].name}"`;
      const where = toDisk && toLib ? t("ดาวน์โหลด + บันทึกลงคลังรูปกลางแล้ว", "downloaded + saved to the image library") : toLib ? t("บันทึกลงคลังรูปกลางแล้ว", "saved to the image library") : t("ดาวน์โหลดแล้ว", "downloaded");
      toast.success(`${what} ${where}` + (toLib && dup ? t(` (${dup} ไฟล์มีในคลังอยู่แล้ว ใช้ของเดิม)`, ` (${dup} already in the library — kept the existing one)`) : "") + (toLib && libOkCount < files.length ? t(` · ลงคลังได้ ${libOkCount}/${files.length}`, ` · saved ${libOkCount}/${files.length} to the library`) : "")
        + (printCount ? t(` · ตั้งเป็นไฟล์พิมพ์แล้ว ${printCount} ลาย (หน้าจัดเรียงงานพิมพ์ใส่ให้เอง)`, ` · set as the print file for ${printCount} artwork(s) (the print layout page attaches it by itself)`) : "")
        + (sizesAdded.size ? t(` · ใส่ขนาดลงการ์ดลายแล้ว ${[...sizesAdded].join(", ")} ซม.`, ` · added size ${[...sizesAdded].join(", ")} cm to the artwork card`) : "")
        + (sizesKept.size && !sizesAdded.size ? t(` · การ์ดลายมีขนาด ${[...sizesKept].join(", ")} ซม. อยู่แล้ว`, ` · the artwork card already has size ${[...sizesKept].join(", ")} cm`) : "")
        + (linkFail ? t(` · ${linkFail} ไฟล์ยังไม่ได้ผูกเป็นงาน Artwork — เปิดการ์ดในคลังแล้วตั้งเอง`, ` · ${linkFail} file(s) not linked as Artwork yet — open the card in the library to set it`) : "")
        + (first.px?.scaled ? t(` — ภาพใหญ่เกินเลยลดเหลือ ${first.px.dpi} PPI`, ` — too large, reduced to ${first.px.dpi} PPI`) : "") + pdfNote(first));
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
      toast.success(t(`คัดลอกภาพแล้ว (${r.px?.w}×${r.px?.h} px${bg === "transparent" ? " พื้นใส" : ""}) — ไปกด Ctrl+V ใน Photoshop ได้เลย`, `Image copied (${r.px?.w}×${r.px?.h} px${bg === "transparent" ? ", transparent" : ""}) — press Ctrl+V in Photoshop`));
    } catch (e) { fail(e); } finally { setBusy(null); }
  };
  const doCopySvg = async () => {
    setBusy("copy-svg");
    const job = makeExport({ ...req("svg"), format: "svg" });
    try {
      const how = await copySvg(job.then((r) => r.blob.text()));
      const r = await job;
      logExport(p.fileId, { action: "copy", format: "svg-text", scope: exportScope, name: r.name, page: p.page, size: r.blob.size });
      toast.success(how === "svg+text" ? t("คัดลอกเวกเตอร์แล้ว — กด Ctrl+V ใน Affinity / Illustrator ได้เลย", "Vector copied — press Ctrl+V in Affinity / Illustrator") : t("คัดลอกเป็นโค้ด SVG แล้ว — Affinity / Illustrator / Figma วางเป็นเส้นได้ (ถ้าวางไม่ได้ ใช้ดาวน์โหลด SVG)", "Copied as SVG code — Affinity / Illustrator / Figma can paste it as paths (if not, download the SVG)"));
    } catch (e) { fail(e); } finally { setBusy(null); }
  };
  const save = async () => {
    setBusy("save"); setSavePct(0);
    try {
      const files = await produceAll();
      for (const { r, name: fname } of files) await uploadVectorBlob(new File([r.blob], fname, { type: r.mime }), { kind: "export", fileId: p.fileId }, setSavePct);
      remember();
      toast.success(t(`บันทึก ${files.length > 1 ? `${files.length} ไฟล์` : `"${files[0].name}"`} ลงโฟลเดอร์ "ส่งออก" ใน Drive แล้ว`, `Saved ${files.length > 1 ? `${files.length} files` : `"${files[0].name}"`} to the "Exports" folder in Drive`) + pdfNote(files[0].r));
      p.onSaved?.();
    } catch (e) { fail(e); } finally { setBusy(null); setSavePct(null); }
  };

  /* ───── สูตรส่งออก (ข้อเสนอ 6) ───── */
  const allPresets = [...BUILTIN_PRESETS, ...myPresets];
  const curPreset = matchPreset(allPresets, { format, ppi: dpi, bg, outlineStrokes });
  const applyPreset = (x: ExportPreset) => {
    touched.current = true;
    setFormat(x.format); setBg(x.bg); setOutlineStrokes(!!x.outlineStrokes);
    if (x.outlineText != null) setOutlineText(x.outlineText);
    if (x.jpgQuality) setJpgQ(x.jpgQuality);
    if (x.margin != null) setMargin(x.margin);
    if (x.format === "pdf") setPdfMode(null);
    if (x.format !== "svg") setPpi(x.ppi);
  };
  const [presetEdit, setPresetEdit] = useState<null | { id: string | null; name: string }>(null);   // id null = บันทึกสูตรใหม่
  const savePresetEdit = () => {
    if (!presetEdit) return;
    const nm = presetEdit.name.trim();
    if (!nm) { toast.error(t("ตั้งชื่อสูตรก่อน", "Give the preset a name first")); return; }
    if (presetEdit.id) { setMyPresets(renamePreset(myPresets, presetEdit.id, nm)); toast.success(t("เปลี่ยนชื่อสูตรแล้ว", "Preset renamed")); }
    else {
      setMyPresets(addPreset(myPresets, { name: nm, format, ppi: dpi, bg, outlineStrokes, outlineText, jpgQuality: format === "jpg" ? jpgQ : undefined, margin }, `p${Date.now().toString(36)}`));
      toast.success(t(`บันทึกสูตร "${nm}" แล้ว`, `Saved preset "${nm}"`));
    }
    setPresetEdit(null);
  };
  const deletePreset = (id: string) => {
    const before = myPresets;
    const gone = before.find((x) => x.id === id);
    setMyPresets(removePreset(before, id)); setPresetEdit(null);
    toast.undo(t(`ลบสูตร "${gone?.name ?? ""}" แล้ว`, `Deleted preset "${gone?.name ?? ""}"`), () => setMyPresets(before));
  };

  /* ───── ข้อความเตือนเดิม (PDF/ข้อความ) ───── */
  const mm = (u: number) => (u * p.mmPerUnit).toFixed(u * p.mmPerUnit >= 100 ? 0 : 1);
  const w = allInfo?.warnings ?? info?.warnings;
  const warnLines: string[] = [];
  if (w && format === "pdf" && mode === "vector") {
    if (w.text) warnLines.push(p.fontFor ? t(`มีข้อความ ${w.text} จุด — จะแปลงเป็นเส้นให้ตอนส่งออก (ต้องมีไฟล์ฟอนต์ในคลังฟอนต์บริษัท · หาไม่เจอจะทำเป็น PDF แบบภาพให้เอง)`, `${w.text} text item(s) — will be outlined on export (needs the font file in the company font library · if missing, an image PDF is made instead)`) : t(`มีข้อความ ${w.text} จุด — PDF เวกเตอร์ยังใส่ข้อความไม่ได้ (ข้อความจะหาย) · เลือก "PDF แบบภาพ" หรือแปลงข้อความเป็นเส้นก่อน`, `${w.text} text item(s) — vector PDF can't hold text yet (it would disappear) · choose "image PDF" or outline the text first`));
    if (w.gradient) warnLines.push(t(`สีไล่เฉด ${w.gradient} จุด จะเป็นสีเรียบ (สีแรกของไล่เฉด)`, `${w.gradient} gradient(s) become flat colour (the first stop)`));
    if (w.mask || w.filter) warnLines.push(t(`มาสก์/เอฟเฟกต์ ${w.mask + w.filter} จุด จะไม่ติดไป — ถ้าต้องตรงจอ เลือก "PDF แบบภาพ"`, `${w.mask + w.filter} mask/effect item(s) won't carry over — choose "image PDF" to match the screen`));
  }
  if (w && w.text && format !== "pdf") warnLines.push(t("ข้อความที่ใช้ฟอนต์บริษัท อาจแสดงเป็นฟอนต์อื่นในไฟล์ที่ส่งออก — แปลงข้อความเป็นเส้นก่อนถ้าต้องตรงเป๊ะ", "Text in company fonts may show in another font in the exported file — outline the text first if it must match exactly"));

  const btn = "inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border px-3 text-[13px] font-medium disabled:cursor-not-allowed disabled:opacity-50";
  const locked = !!busy || !!empty || (sizeWarn?.level === "block" && rasterOut && !isAll);
  const fmtLen = (mmV: number) => (unit === "px" ? `${Math.round((mmV / 25.4) * dpi).toLocaleString()}` : String(toUnit(mmV, unit, dpi)));
  const unitTxt = (u: SizeUnit) => (u === "cm" ? t("ซม.", "cm") : u === "mm" ? t("มม.", "mm") : u === "in" ? t("นิ้ว", "in") : "px");
  const sizeLabel = out ? `${fmtLen(out.wMm)} × ${fmtLen(out.hMm)} ${unitTxt(unit)}` : "";
  const cmLabel = (mmV: number) => (mmV / 10).toFixed(2).replace(/\.?0+$/, "");
  const levelTxt: Record<Sharpness, string> = { sharp: t("คม", "Sharp"), ok: t("พอใช้", "OK"), pixelated: t("แตก", "Pixelated") };

  const formats: { key: ExportFormat; label: string; hint: string; icon: string }[] = [
    { key: "png", label: "PNG", hint: t("ภาพ · พื้นใสได้", "Image · can be transparent"), icon: "photo" },
    { key: "jpg", label: "JPG", hint: t("ภาพพื้นขาว · ไฟล์เล็ก", "White background · small file"), icon: "file" },
    { key: "svg", label: "SVG", hint: t("เวกเตอร์ แก้ต่อได้", "Vector · editable"), icon: "vector-bezier" },
    { key: "pdf", label: "PDF", hint: t("ส่งพิมพ์/ส่งลูกค้า", "For print / clients"), icon: "file-text" },
  ];

  /* ───── ส่วนต่าง ๆ ของหน้าต่าง ───── */
  const previewBox = (
    <div className="space-y-2">
      <div className="relative overflow-hidden rounded-xl border border-slate-200" style={{ backgroundColor: "#fff", backgroundImage: format === "png" && bg === "transparent" ? "linear-gradient(45deg,#eef2f6 25%,transparent 25%,transparent 75%,#eef2f6 75%),linear-gradient(45deg,#eef2f6 25%,transparent 25%,transparent 75%,#eef2f6 75%)" : undefined, backgroundSize: "16px 16px", backgroundPosition: "0 0,8px 8px" }}>
        <div className={`${phone ? "h-56" : "aspect-[4/3]"} flex ${zoom === "fit" ? "items-center justify-center p-4" : "overflow-auto"}`}
          ref={(el) => { if (el && zoom !== "fit" && pix) requestAnimationFrame(() => { if (el.dataset.k !== pix.url + zoom) { el.dataset.k = pix.url + zoom; el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2; el.scrollTop = (el.scrollHeight - el.clientHeight) / 2; } }); }}>
          {empty ? <div className="m-auto px-4 text-center text-[12.5px] text-slate-500">{t("ชิ้นที่เลือกไม่มีขนาด", "The selection has no size")}<br />{t("(อาจเป็นข้อความหรือชิ้นที่ซ่อนอยู่)", "(it may be text or hidden)")}</div>
            : previewErr ? <div className="m-auto px-4 text-center text-[12.5px] text-red-600">{previewErr}</div>
            : zoom !== "fit" ? (
              pixErr ? <div className="m-auto px-4 text-center text-[12.5px] text-red-600">{pixErr}</div>
                : pix && !pixBusy ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={pix.url} alt={t("พิกเซลจริงของไฟล์", "Actual file pixels")} className="m-auto max-w-none shrink-0"
                    style={{ width: (pix.w * zoom) / (typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1), imageRendering: "pixelated" }} />
                ) : <div className="m-auto text-[12px] text-slate-400">{t("กำลังวาดพิกเซลจริง…", "Rendering actual pixels…")}</div>
            )
            : preview ? <PreviewImg src={preview} />
            : <div className="text-[12px] text-slate-400">{t("กำลังเตรียมภาพ…", "Preparing preview…")}</div>}
        </div>
        {!empty && !isAll && out && (
          <span className="pointer-events-none absolute bottom-2 right-2 rounded-md bg-slate-900/80 px-2 py-0.5 text-[11.5px] tabular-nums text-white">
            {sizeLabel} · {rasterOut ? `${dpi} PPI` : t("เวกเตอร์", "vector")}
          </span>
        )}
        <div className="absolute left-2 top-2 flex overflow-hidden rounded-lg border border-slate-300 bg-white/95 text-[12px] shadow-sm">
          {([["fit", t("พอดี", "Fit")], [1, "100%"], [4, "400%"]] as const).map(([k, l]) => (
            <button key={String(k)} type="button" disabled={k !== "fit" && (!rasterOut || isAll || !!empty)} onClick={() => setZoom(k)} aria-pressed={zoom === k}
              title={k === "fit" ? t("ดูทั้งชิ้น", "Fit the whole artwork") : rasterOut ? t("ดูพิกเซลจริงของไฟล์ ไม่เกลี่ยขอบ — เห็นว่าแตกตรงไหน", "See the file's real pixels without smoothing — spot where it pixelates") : t("SVG / PDF เวกเตอร์ คมทุกขนาด ไม่มีพิกเซลให้ดู", "Vector SVG / PDF is sharp at any size — no pixels to inspect")}
              className={`h-7 px-2.5 ${zoom === k ? "bg-slate-900 text-white" : "text-slate-700 hover:bg-slate-50"} disabled:cursor-not-allowed disabled:opacity-40`}>{l}</button>
          ))}
        </div>
      </div>
      {/* ข้อเสนอ 10: สิ่งที่หน้าจัดเรียงงานพิมพ์/คลังรูปจะอ่านได้จากไฟล์ */}
      {!empty && !isAll && out && (
        <div className="rounded-lg border border-dashed border-slate-300 px-3 py-2 text-[12px] leading-5 text-slate-600">
          <div className="flex items-center gap-1.5 font-medium text-slate-700"><Icon name="layout-grid" />{t("หน้าจัดเรียงงานพิมพ์จะเห็น", "The print layout page will see")}</div>
          {isRaster(format)
            ? <div>{t("ขนาด", "Size")} <b className="text-slate-900">{cmLabel(out.wMm)} × {cmLabel(out.hMm)} {t("ซม.", "cm")}</b> · {t(`ไฟล์บอก ${dpi} PPI ในตัว`, `the file says ${dpi} PPI`)}</div>
            : <div>{t("ขนาด", "Size")} <b className="text-slate-900">{cmLabel(realW)} × {cmLabel(realH)} {t("ซม.", "cm")}</b> · {t("ตามขนาดในไฟล์ (ไม่ขึ้นกับ PPI)", "from the file's own size (PPI doesn't matter)")}</div>}
        </div>
      )}
      {isAll && allInfo && (
        <div className="rounded-lg bg-slate-50 px-3 py-2 text-[12px] leading-5 text-slate-600">
          <b className="text-slate-800">{t(`${allInfo.count} หน้า`, `${allInfo.count} pages`)}</b> {t("ในไฟล์ PDF เดียว · ภาพตัวอย่าง = หน้าที่เปิดอยู่", "in one PDF · the preview shows the open page")}
        </div>
      )}
      {!phone && <p className="text-[11.5px] leading-4 text-slate-500">{t('ทำในเครื่องนี้ทั้งหมด ไม่ส่งไฟล์ไปที่อื่น · บันทึกลง Drive จะเก็บในโฟลเดอร์ "ส่งออก" ของงานนี้', 'Everything runs on this device · "Save to Drive" stores it in this job\'s "Exports" folder')}</p>}
    </div>
  );

  const presetRow = (
    <div className="space-y-1.5">
      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5">
        {allPresets.map((x) => (
          <span key={x.id} className={`inline-flex shrink-0 items-center rounded-full border text-[12.5px] ${curPreset === x.id ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 bg-white text-slate-700"}`}>
            <button type="button" onClick={() => applyPreset(x)} disabled={isAll} className={`h-8 whitespace-nowrap pl-3 ${x.builtin ? "pr-3" : "pr-1"} disabled:opacity-40`}>{x.builtin ? t(x.name, x.nameEn ?? x.name) : x.name}</button>
            {!x.builtin && (
              <button type="button" onClick={() => setPresetEdit({ id: x.id, name: x.name })} aria-label={t("แก้สูตร", "Edit preset")} title={t("เปลี่ยนชื่อ / ลบสูตร", "Rename / delete preset")}
                className="mr-1 flex h-6 w-6 items-center justify-center rounded-full opacity-70 hover:opacity-100"><Icon name="pencil" /></button>
            )}
          </span>
        ))}
        <button type="button" onClick={() => setPresetEdit({ id: null, name: "" })} disabled={isAll}
          className="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-dashed border-slate-400 px-3 text-[12.5px] text-slate-600 hover:bg-slate-50 disabled:opacity-40">
          <Icon name="plus" />{t("บันทึกสูตรนี้", "Save as preset")}
        </button>
      </div>
      {presetEdit && (
        <div className="flex items-center gap-1.5 rounded-lg bg-slate-50 p-1.5">
          <input autoFocus value={presetEdit.name} maxLength={40} onChange={(e) => setPresetEdit({ ...presetEdit, name: e.currentTarget.value })}
            onKeyDown={(e) => { if (e.key === "Enter") savePresetEdit(); if (e.key === "Escape") { e.stopPropagation(); setPresetEdit(null); } }}
            placeholder={t("ชื่อสูตร เช่น ป้ายร้าน A3", "Preset name, e.g. Shop sign A3")} aria-label={t("ชื่อสูตร", "Preset name")}
            className="h-8 min-w-0 flex-1 rounded-md border border-slate-300 px-2 text-[13px] outline-none focus:border-slate-900" />
          <button type="button" onClick={savePresetEdit} className="h-8 shrink-0 rounded-md bg-slate-900 px-3 text-[12.5px] text-white">{presetEdit.id ? t("เปลี่ยนชื่อ", "Rename") : t("บันทึก", "Save")}</button>
          {presetEdit.id && <button type="button" onClick={() => deletePreset(presetEdit.id!)} className="h-8 shrink-0 rounded-md border border-red-200 px-2 text-[12.5px] text-red-600 hover:bg-red-50" title={t("ลบสูตรนี้ (ย้อนกลับได้)", "Delete this preset (can undo)")} aria-label={t("ลบสูตร", "Delete preset")}><Icon name="trash" /></button>}
          <button type="button" onClick={() => setPresetEdit(null)} className="h-8 shrink-0 rounded-md px-2 text-[12.5px] text-slate-500" aria-label={t("ยกเลิก", "Cancel")}><Icon name="x" /></button>
        </div>
      )}
    </div>
  );

  const settings = (
    <div className="space-y-4">
      {presetRow}
      <Sec label={t("ส่งออกอะไร", "What to export")}>
        <Seg value={scope} onChange={setScope} options={[
          { key: "selection", label: hasSel ? `${t("ชิ้นที่เลือก", "Selection")}${p.selectedVids.length > 1 ? ` (${p.selectedVids.length})` : ""}` : t("ชิ้นที่เลือก", "Selection"), disabled: !hasSel },
          { key: "page", label: (p.pages ?? 1) > 1 ? t(`หน้านี้ (${p.page ?? 1})`, `This page (${p.page ?? 1})`) : t("หน้านี้", "This page") },
          ...(multi ? [{ key: "all" as const, label: t(`ทุกหน้า (${p.pages})`, `All pages (${p.pages})`) }] : []),
        ]} />
        {isAll && <div className="text-[12px] text-slate-500">{t("รวมทุกหน้าเป็นไฟล์ PDF เดียว · แต่ละหน้าขนาดจริงตามอาร์ตบอร์ด · ชิ้นที่ซ่อนไม่ติดไป", "All pages in one PDF · each page at its artboard size · hidden items are left out")}</div>}
        {!hasSel && <div className="text-[12px] text-slate-500">{t('อยากส่งออกบางชิ้น: ปิดป๊อปนี้ คลิกชิ้นงานในภาพหรือในโครงสร้าง แล้วกด "ส่งออก" อีกครั้ง', 'To export only some items: close this, click them on the canvas or in the layers, then press "Export" again')}</div>}
      </Sec>
      <Sec label={t("ชนิดไฟล์", "File type")}>
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          {formats.map((f) => (
            <button key={f.key} type="button" disabled={isAll && f.key !== "pdf"} onClick={() => touch(setFormat)(f.key)} aria-pressed={format === f.key}
              className={`flex flex-col items-start gap-0.5 rounded-xl border px-2.5 py-2 text-left transition ${format === f.key ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 bg-white hover:bg-slate-50"} disabled:cursor-not-allowed disabled:opacity-40`}>
              <span className="flex items-center gap-1.5 text-[13.5px] font-semibold"><Icon name={f.icon} />{f.label}</span>
              <span className={`text-[11px] leading-4 ${format === f.key ? "text-slate-200" : "text-slate-500"}`}>{f.hint}</span>
            </button>
          ))}
        </div>
      </Sec>

      {!isAll && out && outPx && (
        <Sec label={t("ขนาดจริง", "Real size")} right={<button type="button" onClick={resetSize} className="text-[11.5px] font-normal normal-case text-slate-500 underline-offset-2 hover:underline" title={t("กลับเป็นขนาดชิ้นงานจริง 300 PPI", "Back to the artwork's real size at 300 PPI")}>{t("ค่าเริ่มต้น", "Reset")}</button>}>
          <Seg full value={unit} onChange={pickUnit} options={UNIT_KEYS.map((u) => ({ key: u, label: unitTxt(u) }))} />
          <div className="flex items-center gap-1.5">
            <NumBox label={t("กว้าง", "Width")} value={toUnit(out.wMm, unit, dpi)} onCommit={(v) => typeSide("w", v)} className="w-0 flex-1" />
            <span className="text-[12px] text-slate-400">×</span>
            <NumBox label={t("สูง", "Height")} value={toUnit(out.hMm, unit, dpi)} onCommit={(v) => typeSide("h", v)} className="w-0 flex-1" />
            <span className="w-9 shrink-0 text-center text-[12px] text-slate-500">{unitTxt(unit)}</span>
            <button type="button" onClick={toggleLock} aria-pressed={lock} title={lock ? t("ล็อกสัดส่วนอยู่ — แก้กว้าง สูงเปลี่ยนตาม (กดเพื่อปลด)", "Ratio locked — change width and height follows (tap to unlock)") : t("ไม่ล็อกสัดส่วน — ภาพจะยืด/บีบตามที่พิมพ์ (กดเพื่อล็อก)", "Ratio unlocked — the image stretches to what you type (tap to lock)")}
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${lock ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 bg-white text-slate-500"}`}>
              <Icon name={lock ? "lock" : "lock-open"} />
            </button>
          </div>
          {rasterOut && (
            <>
              <div className="text-[12.5px] text-slate-600">
                {t("ได้ไฟล์", "File")} <b className="tabular-nums text-slate-900">{outPx.w.toLocaleString()} × {outPx.h.toLocaleString()} px</b>{estimate ? ` · ${estimate}` : ""}
                {Math.abs(scale - 1) > 0.005 && <span className="text-slate-400"> · {t(`ชิ้นงานจริง ${mm(box!.w)} × ${mm(box!.h)} มม.`, `artwork ${mm(box!.w)} × ${mm(box!.h)} mm`)}</span>}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11.5px] text-slate-400">{t("ด้านยาว", "Long side")}</span>
                {LONG_SIDE_PRESETS.map((L) => (
                  <button key={L} type="button" onClick={() => pickLong(L)} title={t(`ด้านยาว ${L.toLocaleString()} px อีกด้านตามสัดส่วน`, `Long side ${L.toLocaleString()} px, the other side in proportion`)}
                    className={`min-h-7 rounded-md border px-2 text-[12px] ${preset === `long:${L}` ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}>{L.toLocaleString()} px</button>
                ))}
              </div>
              {sizeWarn && <div className={`rounded-md px-2 py-1 text-[12px] ${sizeWarn.level === "small" ? "bg-amber-50 text-amber-800" : "bg-red-50 text-red-700"}`}>{sizeWarn.level === "block" ? t(sizeWarn.text, "Too large for the browser (long side max 16,384 px) — reduce the size or PPI first") : sizeWarn.level === "big" ? t(sizeWarn.text, "Very large — the browser may not cope; try a smaller size") : t(sizeWarn.text, "Very small — the image may look pixelated")}</div>}
            </>
          )}
        </Sec>
      )}

      {rasterOut && (
        <Sec label={t("ความละเอียด", "Resolution")}>
          <div className="grid grid-cols-4 gap-1">
            {PPI_LEVELS.map((l) => (
              <button key={l.ppi} type="button" onClick={() => setPpi(l.ppi)} aria-pressed={dpi === l.ppi}
                className={`flex flex-col items-center rounded-lg border px-1 py-1.5 leading-4 ${dpi === l.ppi ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}>
                <span className="text-[11.5px]">{t(l.th, l.en)}</span><b className="text-[13px] tabular-nums">{l.ppi}</b>
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-[12.5px] text-slate-600">
            {t("หรือพิมพ์", "or type")} <NumBox label="PPI" value={dpi} min={PPI_MIN} max={PPI_MAX} onCommit={setPpi} className="w-20" /> PPI
            <span className="text-[11.5px] text-slate-400">({PPI_MIN}–{PPI_MAX} · {t("ขนาดจริงคงเดิม", "real size stays")})</span>
          </div>
          {!isAll && (
            <div className="space-y-1 pt-0.5">
              <div className="grid grid-cols-3 gap-0.5 overflow-hidden rounded-full" aria-hidden>
                {(["pixelated", "ok", "sharp"] as Sharpness[]).map((lv) => (
                  <div key={lv} className={`h-2 ${sharp.level === lv ? (lv === "sharp" ? "bg-emerald-500" : lv === "ok" ? "bg-amber-400" : "bg-red-500") : "bg-slate-200"}`} />
                ))}
              </div>
              <div className={`text-[12px] ${sharp.level === "sharp" ? "text-emerald-700" : sharp.level === "ok" ? "text-amber-700" : "text-red-600"}`}>
                <b>{levelTxt[sharp.level]}</b> · {sharp.worst
                  ? t(`รูปในงานได้ ${sharp.worst.effPpi} PPI (ตั้งไว้ ${dpi})`, `the image in the artwork gets ${sharp.worst.effPpi} PPI (set to ${dpi})`)
                  : t("ส่วนที่เป็นเวกเตอร์คมทุกขนาด", "vector parts are sharp at any size")}
              </div>
            </div>
          )}
          {format === "jpg" && (
            <div className="flex items-center gap-2 pt-1 text-[12.5px] text-slate-600">
              <span className="shrink-0">{t("คุณภาพ JPG", "JPG quality")}</span>
              <input type="range" min={60} max={100} step={1} value={jpgQ} aria-label={t("คุณภาพ JPG", "JPG quality")} onChange={(e) => { touched.current = true; setJpgQ(Number(e.currentTarget.value)); }} className="min-w-0 flex-1 accent-slate-900" />
              <b className="w-8 text-right tabular-nums text-slate-900">{jpgQ}</b>
              {estimate && <span className="shrink-0 text-[11.5px] text-slate-400">{estimate}</span>}
            </div>
          )}
        </Sec>
      )}

      {/* ข้อเสนอ 2–4: รูปละเอียดไม่พอ บอกตัวเลขจริง + ทางแก้ */}
      {badImgs.length > 0 && (
        <div className={`space-y-2 rounded-lg border px-3 py-2 text-[12.5px] ${sharp.level === "pixelated" ? "border-red-200 bg-red-50 text-red-900" : "border-amber-200 bg-amber-50 text-amber-900"}`}>
          {badImgs.slice(0, 3).map((c) => (
            <div key={c.id} className="flex gap-1.5">
              <Icon name="alert-triangle" className="mt-0.5 shrink-0" />
              <div className="min-w-0 flex-1">
                {t(`รูป "${c.name}" มีแค่ ${c.pxW.toLocaleString()} px แต่ขนาด ${cmLabel(c.outWMm)} ซม. ที่ ${dpi} PPI ต้องใช้ ${c.needW.toLocaleString()} px — ${c.level === "pixelated" ? "จะแตก" : "อาจไม่คม"} (ได้ ${c.effPpi} PPI)`,
                  `Image "${c.name}" has only ${c.pxW.toLocaleString()} px, but ${cmLabel(c.outWMm)} cm at ${dpi} PPI needs ${c.needW.toLocaleString()} px — ${c.level === "pixelated" ? "it will pixelate" : "it may look soft"} (${c.effPpi} PPI)`)}
                {c.vid && p.onTraceImage && (
                  <div className="mt-1">
                    <button type="button" onClick={() => { p.onClose(); p.onTraceImage!(c.vid!); }} className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-300 bg-white px-2 text-[12px] text-slate-800 hover:bg-slate-50">
                      <Icon name="wand" />{t("แปลงเป็นเวกเตอร์", "Convert to vector")}
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
          {badImgs.length > 3 && <div className="text-[12px] opacity-80">{t(`และอีก ${badImgs.length - 3} รูป`, `and ${badImgs.length - 3} more`)}</div>}
          {sharp.worst && sharp.worst.effPpi >= PPI_MIN && sharp.worst.effPpi < dpi && (
            <button type="button" onClick={() => setPpi(sharp.worst!.effPpi)} className="text-[12px] underline underline-offset-2">
              {t(`หรือลดเป็น ${clampPpi(sharp.worst.effPpi)} PPI (เท่าที่รูปมี)`, `or lower to ${clampPpi(sharp.worst.effPpi)} PPI (what the image has)`)}
            </button>
          )}
        </div>
      )}

      {/* พื้นหลัง · ขอบเผื่อ · ตัวเลือกอื่น — พับเป็นบรรทัดเดียว แตะเพื่อเปิด */}
      <div className="rounded-lg border border-slate-200">
        <button type="button" onClick={() => setMoreOpen((v) => !v)} aria-expanded={moreOpen} className="flex min-h-10 w-full items-center gap-2 px-3 text-left text-[12.5px] text-slate-700">
          <Icon name="settings" className="text-slate-400" />
          <span className="min-w-0 flex-1 truncate">
            {[format === "png" ? (bg === "transparent" ? t("พื้นใส", "Transparent") : t("พื้นขาว", "White")) : null,
              scope === "selection" ? (margin ? t(`ขอบ ${margin} มม.`, `margin ${margin} mm`) : t("ชิดชิ้นงาน", "no margin")) : null,
              (format === "svg" || (format === "pdf" && mode === "vector")) ? (outlineStrokes ? t("เส้นเป็นรูปทรง", "strokes outlined") : t("คงเส้น", "keep strokes")) : null,
              format === "pdf" ? (mode === "vector" ? t("PDF เวกเตอร์", "vector PDF") : t("PDF แบบภาพ", "image PDF")) : null,
              split ? t(`แยก ${p.selectedVids.length} ไฟล์`, `${p.selectedVids.length} files`) : null,
              t("ชื่อไฟล์", "file name")].filter(Boolean).join(" · ")}
          </span>
          <Icon name="chevron-down" className={`shrink-0 text-slate-400 transition ${moreOpen ? "rotate-180" : ""}`} />
        </button>
        {moreOpen && (
          <div className="space-y-3 border-t border-slate-200 px-3 py-3">
            {format === "png" && (
              <Sec label={t("พื้นหลัง", "Background")}><Seg value={bg} onChange={touch(setBg)} options={[{ key: "transparent", label: t("โปร่งใส", "Transparent") }, { key: "white", label: t("สีขาว", "White") }]} /></Sec>
            )}
            {scope === "selection" && (
              <Sec label={t("ขอบเผื่อ", "Margin")}><Seg value={margin} onChange={touch(setMargin)} options={MARGINS.map((m) => ({ key: m as number, label: m ? t(`${m} มม.`, `${m} mm`) : t("ชิดชิ้นงาน", "None") }))} /></Sec>
            )}
            {(format === "svg" || (format === "pdf" && mode === "vector")) && (
              <Sec label={t("เส้นขอบ", "Strokes")}><Seg value={outlineStrokes ? 1 : 0} onChange={(v) => touch(setOutlineStrokes)(v === 1)} options={[{ key: 0, label: t("คงเป็นเส้น (แก้ความหนาต่อได้)", "Keep as strokes (editable width)") }, { key: 1, label: t("แปลงเส้นเป็นรูปทรง (เลเซอร์/โรงงาน)", "Outline strokes (laser/factory)") }]} /></Sec>
            )}
            {format === "svg" && (info?.warnings.text ?? 0) > 0 && (
              <Sec label={t("ข้อความ", "Text")}>
                <Seg value={outlineText ? 1 : 0} onChange={(v) => touch(setOutlineText)(v === 1)} options={[{ key: 1, label: t("แปลงเป็นเส้น (ตรงทุกเครื่อง)", "Outline (same everywhere)") }, { key: 0, label: t("คงเป็นข้อความ (แก้ต่อได้)", "Keep as text (editable)") }]} />
                {outlineText && !p.fontFor && <div className="text-[12px] text-amber-700">{t("ยังหาไฟล์ฟอนต์ไม่ได้ — ข้อความจะคงเป็นข้อความ", "Font files not found yet — text will stay as text")}</div>}
              </Sec>
            )}
            {format === "pdf" && (
              <Sec label={t("แบบ PDF", "PDF type")}>
                <Seg value={mode} onChange={(v) => setPdfMode(v)} options={[{ key: "vector", label: t("เวกเตอร์ (คมทุกขนาด)", "Vector (sharp at any size)") }, { key: "raster", label: t("ภาพ (ตรงจอทุกอย่าง)", "Image (matches the screen)") }]} />
                {pdfMode == null && info && info.warnings.text > 0 && <div className="text-[12px] text-slate-500">{t('เลือก "ภาพ" ให้ก่อน เพราะมีข้อความที่ยังไม่แปลงเป็นเส้น', 'Chose "Image" because some text is not outlined yet')}</div>}
              </Sec>
            )}
            {scope === "selection" && p.selectedVids.length > 1 && !isAll && (
              <Sec label={t("จำนวนไฟล์", "Files")}>
                <Seg value={splitPick ? 1 : 0} onChange={(v) => touch(setSplit)(v === 1)} options={[{ key: 0, label: t("รวมเป็นไฟล์เดียว", "One file") }, { key: 1, label: t(`แยกทีละชิ้น (${p.selectedVids.length} ไฟล์)`, `One file per item (${p.selectedVids.length})`) }]} />
                {split && <div className="text-[12px] text-slate-500">{t("ตั้งชื่อไฟล์ตามชื่อชิ้นในแผงเลเยอร์ เช่น", "Named after each item in the layers panel, e.g.")} {exportItemFileName(p.fileName, p.nameOf?.(p.selectedVids[0]) ?? "ชิ้น", format, new Set(), isRaster(format) ? dpi : undefined)}</div>}
              </Sec>
            )}
            {libOk && (
              <Sec label={t("ปุ่มดาวน์โหลด", "Download button")}>
                <Seg value={dest === "both" ? 1 : 0} onChange={(v) => touch(setDest)(v === 1 ? "both" : "download")} options={[{ key: 0, label: t("ดาวน์โหลดอย่างเดียว", "Download only") }, { key: 1, label: t("ดาวน์โหลด + ลงคลังรูป", "Download + library") }]} />
              </Sec>
            )}
            {libOk && (
              <Sec label={t("อัลบั้มในคลังรูป", "Library album")}>
                {albums ? <AlbumSelect albums={albums} value={albumId} onChange={touch(setAlbumId)} noneLabel={t("— ไม่ใส่อัลบั้ม —", "— No album —")} compact />
                  : <div className="text-[12px] text-slate-400">{t("กำลังโหลดอัลบั้ม…", "Loading albums…")}</div>}
                {(p.libraryTags ?? []).filter(Boolean).length > 0 && <div className="text-[12px] text-slate-500">{t("ติดแท็กให้เอง:", "Auto tags:")} {(p.libraryTags ?? []).filter(Boolean).join(" · ")}</div>}
              </Sec>
            )}
            <Sec label={t("ชื่อไฟล์", "File name")}>
              <div className="flex gap-1.5">
                <ERPInput value={name} onChange={(e) => { setName(e.target.value); setNameTouched(true); }} className="min-w-0 flex-1" />
                {nameTouched && <button type="button" onClick={() => setNameTouched(false)} className="shrink-0 rounded-lg border border-slate-300 px-2 text-[12px] text-slate-600 hover:bg-slate-50" title={t("กลับไปใช้ชื่ออัตโนมัติ", "Back to the automatic name")}>{t("ชื่ออัตโนมัติ", "Auto name")}</button>}
              </div>
            </Sec>
          </div>
        )}
      </div>

      {warnLines.length > 0 && (
        <div className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12.5px] text-amber-900">
          {warnLines.map((x) => <div key={x} className="flex gap-1.5"><Icon name="alert-triangle" className="mt-0.5 shrink-0" />{x}</div>)}
        </div>
      )}
      {savePct != null && <UploadProgress label={busy === "save" ? t("กำลังบันทึกลง Drive", "Saving to Drive") : t("กำลังบันทึกลงคลังรูป", "Saving to the image library")} name={finalName} pct={savePct} />}
    </div>
  );

  const mainLabel = `${t("ดาวน์โหลด", "Download")} ${format.toUpperCase()}${split ? t(` (${p.selectedVids.length} ไฟล์)`, ` (${p.selectedVids.length} files)`) : ""}`;
  const small = phone ? "px-1 text-[12px]" : "";
  const footer = (
    <div className={phone ? "w-full space-y-2" : "flex w-full flex-wrap items-center justify-end gap-2"}>
      <div className={phone ? `grid gap-1.5 ${p.canSave ? "grid-cols-4" : "grid-cols-3"}` : "contents"}>
        <button type="button" disabled={locked || isAll || !canCopyImage()} onClick={() => void doCopyPng()} title={canCopyImage() ? t("คัดลอกเป็นภาพ PNG — วางใน Photoshop / แชต", "Copy as a PNG image — paste into Photoshop / chat") : t("เบราว์เซอร์นี้คัดลอกรูปไม่ได้ ใช้ดาวน์โหลดแทน", "This browser can't copy images — use download")}
          className={`${btn} border-slate-300 bg-white text-slate-800 hover:bg-slate-50 ${small}`}>
          <Icon name={busy === "copy-png" ? "refresh" : "copy"} className={busy === "copy-png" ? "animate-spin" : ""} /> {phone ? "PNG" : t("คัดลอก PNG", "Copy PNG")}
        </button>
        <button type="button" disabled={locked || isAll} onClick={() => void doCopySvg()} title={t("คัดลอกเป็นเวกเตอร์ — วางใน Affinity / Illustrator", "Copy as vector — paste into Affinity / Illustrator")}
          className={`${btn} border-slate-300 bg-white text-slate-800 hover:bg-slate-50 ${small}`}>
          <Icon name={busy === "copy-svg" ? "refresh" : "vector-bezier"} className={busy === "copy-svg" ? "animate-spin" : ""} /> {phone ? "SVG" : t("คัดลอก SVG", "Copy SVG")}
        </button>
        <button type="button" disabled={locked || !libOk} onClick={() => void run("library")} title={libOk ? t("บันทึกลงคลังรูปกลาง (ผูกกับลายนี้ + ใส่ขนาดลงการ์ด)", "Save to the image library (linked to this artwork + size on the card)") : t("คลังรูปกลางรับเฉพาะ PNG / JPG — SVG / PDF ใช้ Drive", "The image library takes PNG / JPG only — use Drive for SVG / PDF")}
          className={`${btn} border-slate-300 bg-white text-slate-800 hover:bg-slate-50 ${small}`}>
          <Icon name={busy === "library" ? "refresh" : "photo"} className={busy === "library" ? "animate-spin" : ""} /> {phone ? t("คลัง", "Library") : t("ลงคลังรูป", "To library")}
        </button>
        {p.canSave && (
          <button type="button" disabled={locked} onClick={() => void save()} title={t('บันทึกลงโฟลเดอร์ "ส่งออก" ของงานนี้ใน Google Drive', 'Save to this job\'s "Exports" folder in Google Drive')}
            className={`${btn} border-slate-300 bg-white text-slate-800 hover:bg-slate-50 ${small}`}>
            <Icon name={busy === "save" ? "refresh" : "cloud-upload"} className={busy === "save" ? "animate-spin" : ""} /> Drive
          </button>
        )}
      </div>
      <button type="button" disabled={locked} onClick={() => void run(dest === "both" ? "both" : "download")}
        className={`${btn} border-slate-900 bg-slate-900 text-white hover:bg-slate-800 ${phone ? "min-h-12 w-full text-[15px]" : "min-h-11 px-6 text-[14px]"}`}>
        <Icon name={busy === "download" ? "refresh" : "download"} className={busy === "download" ? "animate-spin" : ""} />
        {dest === "both" ? t(`ดาวน์โหลด ${format.toUpperCase()} + ลงคลัง`, `Download ${format.toUpperCase()} + library`) : mainLabel}
      </button>
    </div>
  );

  if (phone) {
    return (
      <BottomSheet open={p.open} onClose={p.onClose} title={t("ส่งออก", "Export")} subtitle={out && !isAll ? `${sizeLabel}${rasterOut ? ` · ${dpi} PPI` : ""}` : undefined} footer={footer} maxHeight="94dvh" backKey="vector-export">
        <div className="space-y-4 px-3 pb-3">{previewBox}{settings}</div>
      </BottomSheet>
    );
  }
  return (
    <ERPModal open={p.open} onClose={p.onClose} title={t("ส่งออก", "Export")} size="xl" defaultExpanded={false} storageKey="vector-export-a" loading={busy === "save" || busy === "library"} footer={footer}>
      <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_360px]">
        <div className="md:sticky md:top-0 md:self-start">{previewBox}</div>
        {settings}
      </div>
    </ERPModal>
  );
}

function PreviewImg({ src }: { src: string }) {
  const t = useT();
  const [bad, setBad] = useState(false);
  const [blank, setBlank] = useState(false);
  useEffect(() => { setBad(false); setBlank(false); }, [src]);
  if (bad) return <div className="px-4 text-center text-[12px] text-slate-500">{t("ดูตัวอย่างไม่ได้ (ไฟล์ใหญ่) — ส่งออกได้ตามปกติ", "Can't preview (large file) — export still works")}</div>;
  return (
    <div className="relative flex h-full w-full items-center justify-center">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={t("ตัวอย่างไฟล์ที่จะส่งออก", "Export preview")} className="max-h-full max-w-full object-contain" onError={() => setBad(true)}
        onLoad={(e) => { const im = e.currentTarget; setBlank(canvasLooksEmpty(im, im.naturalWidth || 96, im.naturalHeight || 96)); }} />
      {blank && <div className="absolute inset-x-3 bottom-2 rounded-md bg-amber-50 px-2 py-1 text-center text-[11.5px] text-amber-800">{t("ตัวอย่างว่าง — ชิ้นที่เลือกอาจอยู่นอกกรอบตัดขอบหรือซ่อนอยู่ ลองเลือกทั้งกลุ่ม หรือส่งออกเป็น SVG/PDF", "Preview is empty — the selection may be outside its clip or hidden; try selecting the whole group, or export SVG/PDF")}</div>}
    </div>
  );
}
