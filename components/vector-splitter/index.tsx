"use client";
/**
 * ✂️ ตัวแยกชิ้นจากไฟล์ออกแบบ (ของกลาง) — โยนไฟล์ .ai / .pdf / .svg ที่มีหลายชิ้นในแผ่นเดียว
 *   → ระบบหาชิ้นอัตโนมัติ (จากพื้นที่ว่างระหว่างชิ้น) แสดงเป็นกรอบ → ติ๊กเลือก / รวม / แยก / ลากกรอบเอง / ลบกรอบ (ย้อนกลับได้ Ctrl+Z)
 *   → ตั้งชื่อ (heart_01…) → แปลงเป็น PNG พื้นใสตามขนาดที่เลือก (วาดจากเส้นเวกเตอร์ใหม่ = คม) → เข้าอัลบั้มในคลังไฟล์
 *   → ไฟล์ต้นฉบับเก็บในคลังด้วย และ PNG ทุกชิ้นผูกกลับ (assets.source_asset_id) — หน้ารายละเอียดโชว์ "มาจากไฟล์ไหน"
 * ใช้เมื่อ: ต้องการตัดชิ้นส่วนจากไฟล์เวกเตอร์ชุด (สติกเกอร์/ไอคอน/ลายเส้น) เป็นรูปแยก
 * ห้ามใช้เมื่อ: ไฟล์รูป (JPG/PNG) ธรรมดา → ใช้ครอปรูป (ImageCropPicker) · ไฟล์บล็อกพิมพ์ที่ต้องการเส้นตัด → BlockPrint
 * .eps / .ai รุ่นเก่า (PostScript) → แปลงเป็น PDF ในเครื่องผู้ใช้ด้วย Ghostscript (lib/eps-convert · ครั้งแรกโหลด ~16MB)
 * ตรรกะหาชิ้น/ตั้งชื่อ/สเกล = lib/vector-split (มีเทสต์) · ตัววาด = ./render
 * .psd → เปิดตัวแยกเลเยอร์ Photoshop (components/psd-splitter) แทนเอง — ที่ใช้ตัวนี้อยู่รับ PSD ได้เลยโดยไม่ต้องแก้ (2026-11-29)
 *
 * รอบ 5 (2026-12-06 · เจ้าของเลือกโครง Drive A + ข้อ 1-4):
 *   • "เลือกจากคลังไฟล์กลาง" (AssetPicker splitSources) · เลือกหลายไฟล์แยกรอบเดียว (./queue) · เปิดจากหน้ารายละเอียด/แถบหลายไฟล์ได้ (initialAssets)
 *   • ไฟล์ใน Google Drive ระบบดึงมาเองทีละท่อน (lib/split-source-client) · ต้นฉบับไม่ถูกแตะ · ชิ้นผูก source_asset_id + ป้าย "แยกชิ้นแล้ว"
 *   • ตั้งขนาด px / ซม.@DPI / % (./size-panel · lib/split-size) · บันทึกเป็น Artwork (ชนิด · ก๊อปแท็ก · path เดิม · อัลบั้มชื่อไฟล์ต้นทาง)
 *   • PNG ขึ้น Google Drive: [แบรนด์] › ชิ้นจากไฟล์ออกแบบ › [ชื่อไฟล์ต้นทาง] ชื่อซ้ำเติม _v2 · พัง = เก็บในคลัง ลองใหม่ได้ (lib/split-pieces-server)
 *   • ค่าที่ตั้งใช้ต่อกับไฟล์ถัดไป (ข้อ 1) · รูปย่อเว็บ 512 เพิ่ม (ข้อ 2) · สรุปผล + ลิงก์ Drive (./piece-results)
 * วิธีหาชิ้นวันนี้: ดู "ช่องว่างระหว่างภาพ" ในแผ่น — ไม่ได้อ่านกลุ่ม/เลเยอร์ใน .ai · .psd แยกตามเลเยอร์/กลุ่ม
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { apiFetch } from "@/lib/api";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { ERPModal } from "@/components/modal";
import { AlbumSelect } from "@/components/album-picker";
import { UploadProgress, type UploadProgressState } from "@/components/upload-progress";
import { useFileDrop, FileDropHint } from "@/components/file-drop";
import { SMALL_UPLOAD_BYTES } from "@/lib/media-upload-limits";
import {
  type Box, type PieceMap, type WhiteMode, DESIGN_ACCEPT, isVectorFile, inkMask, detectPieceMap, unionBox, pieceNames,
  safeFileName, boxFromDrag, readingOrder, clearOtherPieces, clearAllWhite, clearBackgroundSealed, ownerAt,
} from "@/lib/vector-split";
import { openVectorFile, canvasToPng, type VectorSource } from "./render";
import { prepareSheet, cropPiece, svgToCanvas, hasRaster, type PreparedSheet } from "./svg-crop";
import type { AssetCollection } from "@/app/api/assets/collections/route";
import type { AssetRow } from "@/app/api/assets/shared";
import { isPsdFile, type PsdLayout } from "@/lib/psd-layers";
import { pieceScale } from "@/lib/split-size";
import type { SplitSourceInfo } from "@/lib/split-source-client";
import { SplitSizePanel } from "./size-panel";
import { pushPieceDrive, type PieceResult } from "./piece-results";
import { uploadOriginalToDrive } from "./original-stash";
import { BrandSelect, type BrandSelectOption } from "@/components/brand-select";
import {
  QueueStrip, QueueWaitModal, QueueResultModal, finalizePsdPieces, itemOfAsset, itemOfFile, loadCarry, saveCarry, useQueueFetcher,
  type QItem, type SplitCarry,
} from "./queue";
import { tr } from "@/lib/lang";

const PsdSplitterModal = dynamic(() => import("@/components/psd-splitter").then((m) => m.PsdSplitterModal), { ssr: false });
const AssetPicker = dynamic(() => import("@/components/asset-picker").then((m) => m.AssetPicker), { ssr: false });

type SplitterProps = {
  initialFile?: File | null; collections: AssetCollection[]; defaultCollectionId?: string | null; actor?: string | null;
  /** ไฟล์จากคลังที่จะแยก (เลือกหลายไฟล์ได้ · จากหน้ารายละเอียด/แถบหลายไฟล์) — ระบบดึงไฟล์ออกแบบตัวจริงมาเอง */
  initialAssets?: AssetRow[];
  /** ชนิด Artwork (lookup กลาง) ให้เลือกตอนบันทึก — ไม่ส่ง = ไม่ถามชนิด */
  artTypes?: { id: string; name: string }[];
  onClose: () => void;
  /** กด "เสร็จ" · saved = PNG ชิ้นที่บันทึกสำเร็จ (ไม่รวมไฟล์ต้นฉบับ) — ตัวเลือกรูป (AssetPicker) ใช้ติ๊กชิ้นให้เลย
   *  layout = (เฉพาะ .psd + canPlace + เลือก "วางลงงาน") ผังวางตามตำแหน่งเดิม */
  onDone: (saved: AssetRow[], layout?: PsdLayout) => void;
  /** ที่เปิดมารับ "วางตามตำแหน่งเดิม" ได้ (ตัวออกแบบการ์ด) — ใช้กับ .psd */
  canPlace?: boolean;
};

/** ตัวแยกชิ้นจากไฟล์ออกแบบ — .psd = แยกเลเยอร์ · .ai/.eps/.pdf/.svg = หาชิ้นจากช่องว่าง · หลายไฟล์ = ทำทีละไฟล์ตามคิว */
export function VectorSplitterModal(props: SplitterProps) {
  const [queue, setQueue] = useState<QItem[]>(() =>
    props.initialAssets?.length ? props.initialAssets.map(itemOfAsset) : props.initialFile ? [itemOfFile(props.initialFile)] : []);
  const [idx, setIdx] = useState(0);
  const [carry, setCarryRaw] = useState<SplitCarry>(() => loadCarry(props.defaultCollectionId));
  const setCarry = useCallback((c: SplitCarry) => { setCarryRaw(c); saveCarry(c); }, []);
  const [results, setResults] = useState<PieceResult[]>([]);
  const [saved, setSaved] = useState<AssetRow[]>([]);
  const [finished, setFinished] = useState(false);
  const [driveOff, setDriveOff] = useState(false);
  const [picker, setPicker] = useState(false);
  const update = useCallback((key: string, patch: Partial<QItem>) => setQueue((q) => q.map((x) => (x.key === key ? { ...x, ...patch } : x))), []);
  useQueueFetcher(queue, update);

  const cur = queue[idx];
  const advance = () => { if (idx + 1 >= queue.length) setFinished(true); else setIdx(idx + 1); };
  const replaceCurrent = (f: File) => {
    if (!cur) { setQueue([itemOfFile(f)]); setIdx(0); return; }
    update(cur.key, { file: f, name: f.name, state: "ready", info: undefined, asset: undefined, error: undefined });
  };
  const onFileSaved = (res: PieceResult[], rows: AssetRow[], off: boolean) => {
    setResults((r) => [...r, ...res]); setSaved((s) => [...s, ...rows]); if (off) setDriveOff(true);
    if (cur) { update(cur.key, { state: "done", pieces: res.filter((x) => !x.webCopy).length }); advance(); } else setFinished(true);
  };
  const reset = () => { setQueue([]); setIdx(0); setFinished(false); };
  const pickLibrary = (assets: AssetRow[]) => {
    setPicker(false);
    if (!assets.length) return;
    setQueue(assets.map(itemOfAsset)); setIdx(0); setFinished(false);
  };
  const strip = <QueueStrip queue={queue} current={idx} />;

  let body: React.ReactNode;
  if (finished) {
    body = <QueueResultModal results={results} setResults={setResults} queue={queue} onMore={reset} onDone={() => props.onDone(saved)}
      notice={driveOff ? <p className="mb-2 text-[12px] text-amber-700 bg-amber-50 rounded-lg px-3 py-2">{tr("ยังไม่ได้ต่อ Google Drive ของบริษัท — PNG เก็บในคลังอย่างเดียว", "The company Google Drive is not connected yet — PNGs are kept in the library only")}</p> : null} />;
  } else if (cur && cur.state !== "ready") {
    body = <QueueWaitModal queue={queue} current={idx} onClose={props.onClose}
      onSkip={() => { update(cur.key, { state: "skip" }); advance(); }} onLocalFile={replaceCurrent} />;
  } else if (cur?.file && isPsdFile(cur.file)) {
    const src = cur;
    body = <PsdSplitterModal key={src.key} {...props} initialFile={src.file} onOtherFile={replaceCurrent}
      onDone={async (rows, layout) => {
        if (layout) { props.onDone(rows, layout); return; }   // วางลงงานตามตำแหน่งเดิม (ตัวออกแบบการ์ด) = จบเลย
        const { results: res, driveOff: off } = await finalizePsdPieces(rows, { sourceId: src.info?.asset.id ?? null, folderName: src.info?.asset.file_name ?? src.name, drive: carry.drive });
        onFileSaved(res, rows, off);
      }} />;
  } else {
    body = <VectorSplitterInner key={cur ? `${cur.key}:${cur.file?.name}:${cur.file?.size}` : "pick"} {...props} initialFile={cur?.file ?? null} source={cur?.info ?? null}
      onPsd={replaceCurrent} carry={carry} onCarry={setCarry} queueBar={strip} more={queue.length > idx + 1}
      onSkip={cur && queue.length > 1 ? () => { update(cur.key, { state: "skip" }); advance(); } : undefined}
      onPickLibrary={() => setPicker(true)} onSaved={onFileSaved} />;
  }
  return (
    <>
      {body}
      {picker && (
        <AssetPicker open multiple splitSources onClose={() => setPicker(false)} onSelect={pickLibrary}
          title={tr("เลือกไฟล์ออกแบบจากคลังไฟล์กลาง (ai · eps · pdf · svg · psd)", "Pick a design file from the main library (ai · eps · pdf · svg · psd)")} contextLabel={tr("ไฟล์ใน Google Drive ระบบดึงมาเอง · เลือกหลายไฟล์ได้", "Files in Google Drive are fetched for you · several files can be picked")} />
      )}
    </>
  );
}

/** own = พิกเซลไหนเป็นของชิ้นนี้ (ตอนบันทึกตัดชิ้นอื่นที่อยู่ในกรอบเดียวกันออก) · ลากกรอบเอง = ไม่มี (เอาทั้งกรอบ) */
type Piece = { id: number; box: Box; selected: boolean; name?: string; own?: { map: PieceMap; ids: number[] } };
type Preview = { url: string; scale: number; data: ImageData };
type InnerProps = SplitterProps & {
  onPsd: (f: File) => void;
  /** ไฟล์มาจากคลัง (ต้นฉบับมีอยู่แล้ว ไม่อัปซ้ำ · ก๊อปแท็ก/แบรนด์/path) */
  source: SplitSourceInfo | null;
  carry: SplitCarry; onCarry: (c: SplitCarry) => void;
  queueBar?: React.ReactNode; more?: boolean; onSkip?: () => void; onPickLibrary: () => void;
  onSaved: (results: PieceResult[], rows: AssetRow[], driveOff: boolean) => void;
};

const PREVIEW_LONG = 1600;
const WHITE_OPTS: { v: WhiteMode; th: string; en: string; hint: string }[] = [
  { v: "all", th: "ขาวทุกจุดโปร่งใส", en: "All white → clear", hint: "ข้างในชิ้นที่เป็นสีขาวก็ใส เหลือแต่เส้นและสี" },
  { v: "bg", th: "เฉพาะพื้นหลัง", en: "Background only", hint: "สีขาวในตัวชิ้น (เช่น ตัวเค้ก กล่อง) ยังขาวอยู่" },
  { v: "none", th: "ไม่ลบ", en: "Keep", hint: "เก็บพื้นตามไฟล์" },
];
const CHECKER = { backgroundImage: "linear-gradient(45deg,#eef0f3 25%,transparent 25%),linear-gradient(-45deg,#eef0f3 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#eef0f3 75%),linear-gradient(-45deg,transparent 75%,#eef0f3 75%)", backgroundSize: "16px 16px", backgroundPosition: "0 0,0 8px,8px -8px,-8px 0" };
let pid = 0;

/** มุมทั้ง 4 ของแผ่นเป็นสีขาวทึบ = น่าจะมีแผ่นขาวรองพื้น → เปิด "ลบพื้นขาว" ให้เอง */
function looksWhiteBacked(d: ImageData): boolean {
  const at = (x: number, y: number) => { const p = (y * d.width + x) * 4; return d.data[p + 3] > 200 && d.data[p] > 242 && d.data[p + 1] > 242 && d.data[p + 2] > 242; };
  const w = d.width - 1, h = d.height - 1;
  return at(0, 0) && at(w, 0) && at(0, h) && at(w, h);
}

function VectorSplitterInner({ initialFile, collections, actor, onClose, onPsd, source, carry, onCarry, queueBar, more, onSkip, onPickLibrary, onSaved, artTypes }: InnerProps) {
  const t = useT();
  const toast = useToast();
  const [file] = useState<File | null>(initialFile ?? null);
  const [src, setSrc] = useState<VectorSource | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingMsg, setLoadingMsg] = useState<string | null>(null);   // เช่น "กำลังแปลงไฟล์ .eps…"
  const [error, setError] = useState<string | null>(null);
  const [whiteMode, setWhiteModeRaw] = useState<WhiteMode>("none");   // ไฟล์มีแผ่นขาวรองพื้น → ตั้ง "ขาวทุกจุด" ให้เอง (เจ้าของเลือกแบบ B)
  // ค่าที่ใช้ต่อกับไฟล์ถัดไป (ข้อ 1) — เก็บที่ตัวคิว
  const set = (patch: Partial<SplitCarry>) => onCarry({ ...carry, ...patch });
  // แบรนด์ของไฟล์ที่ลากจากเครื่อง → โฟลเดอร์ Drive ของแบรนด์ (ไฟล์จากคลังใช้แบรนด์ของการ์ดเอง)
  const [brands, setBrands] = useState<BrandSelectOption[]>([]);
  useEffect(() => {
    if (source) return;
    apiFetch("/api/brands").then((r) => r.json()).then((j) => setBrands(((j.data ?? []) as (BrandSelectOption & { hide_in_artwork?: boolean })[]).filter((b) => !b.hide_in_artwork).map((b) => ({ id: b.id, name: b.name })))).catch(() => {});
  }, [source]);
  const brandId = source?.asset.brand_id ?? (carry.brandId || null);
  const brandName = source ? (source.asset.brand_id ? t("แบรนด์", "Brand") : null) : (brands.find((b) => b.id === carry.brandId)?.name ?? null);
  const gapPct = carry.gapPct, setGapPct = (v: number) => set({ gapPct: v });   // % ของด้านยาว — ขีดประดับรอบชิ้นนับรวมเป็นชิ้นเดียว
  const pad = carry.pad, setPad = (v: number) => set({ pad: v });
  const keepVector = carry.keepVector, setKeepVector = (v: boolean) => set({ keepVector: v });   // 🎨 เก็บ SVG คู่ PNG — เปลี่ยนสีได้ทีหลัง
  const albumId = carry.albumId, setAlbumId = (v: string) => set({ albumId: v });
  const setWhiteMode = (v: WhiteMode) => { setWhiteModeRaw(v); set({ whiteMode: v }); };
  const [pieces, setPieces] = useState<Piece[]>([]);
  const [history, setHistory] = useState<Piece[][]>([]);
  const [prefix, setPrefix] = useState("piece_");
  const [extraCols, setExtraCols] = useState<AssetCollection[]>([]);
  const [keepOriginal, setKeepOriginal] = useState(true);
  const [originalInAlbum, setOriginalInAlbum] = useState(false);
  const [drawMode, setDrawMode] = useState(false);
  const [drag, setDrag] = useState<{ x: number; y: number; x2: number; y2: number } | null>(null);
  const [progress, setProgress] = useState<UploadProgressState | null>(null);
  const [failedMsgs, setFailedMsgs] = useState<{ name: string; error: string }[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const cols = useMemo(() => [...collections, ...extraCols.filter((x) => !collections.some((c) => c.id === x.id))], [collections, extraCols]);

  // ── เปิดไฟล์ → วาดภาพรวม → หาชิ้น ──
  const detect = useCallback((pv: Preview, wm: WhiteMode, gp: number): Piece[] => {
    const d = pv.data;
    const mask = inkMask(d.data, d.width, d.height, wm);
    const { pieces: found, map } = detectPieceMap(mask, d.width, d.height, { gap: Math.max(1, (Math.max(d.width, d.height) * gp) / 100) });
    return found.map((b) => ({ id: ++pid, selected: true, own: { map, ids: b.ids }, box: { x: b.x / pv.scale, y: b.y / pv.scale, w: b.w / pv.scale, h: b.h / pv.scale } }));
  }, []);

  const loadFile = useCallback(async (f: File, page = 1) => {
    setLoading(true); setLoadingMsg(null); setError(null); setPieces([]); setHistory([]); setPreview(null);
    try {
      let s = src && file === f ? src : await openVectorFile(f, setLoadingMsg);
      if (s.page !== page) s = await s.setPage(page);
      setSrc(s);
      const scale = Math.min(PREVIEW_LONG / Math.max(s.width, s.height), 8);
      const canvas = await s.renderRegion({ x: 0, y: 0, w: s.width, h: s.height }, scale);
      const ctx = canvas.getContext("2d")!;
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const pv: Preview = { url: canvas.toDataURL("image/png"), scale, data };
      setPreview(pv);
      const wm: WhiteMode = carry.whiteMode ?? (looksWhiteBacked(data) ? "all" : "none");   // ไฟล์ก่อนหน้าในรอบตั้งไว้ = ใช้ต่อ
      setWhiteModeRaw(wm);
      setPieces(detect(pv, wm, gapPct));
      const base = f.name.replace(/\.[^.]+$/, "").replace(/[\s-]+/g, "_").replace(/_?\d+$/, "").slice(0, 30);
      setPrefix(`${base || "piece"}_`);
    } catch (e) {
      setSrc(null);
      setError(e instanceof Error ? e.message : t("เปิดไฟล์ไม่ได้", "Can't open file"));
    } finally { setLoading(false); }
  }, [detect, file, gapPct, src, t, carry.whiteMode]);

  useEffect(() => { if (initialFile) void loadFile(initialFile); }, []); // eslint-disable-line react-hooks/exhaustive-deps -- เปิดไฟล์แรกครั้งเดียว
  // ปิดไฟล์ตอนปิดป๊อป (เปลี่ยนหน้าใช้เอกสารเดิม — ห้ามปิดตอน src เปลี่ยน)
  const srcRef = useRef<VectorSource | null>(null);
  srcRef.current = src;
  useEffect(() => () => srcRef.current?.destroy(), []);

  const pickFile = (f: File | undefined) => {
    if (!f) return;
    if (isPsdFile(f)) { onPsd(f); return; }
    if (!isVectorFile(f)) { toast.error(t("รับไฟล์ .ai / .eps / .pdf / .svg / .psd", "Accepts .ai / .eps / .pdf / .svg / .psd files")); return; }
    onPsd(f);   // ตัวคิวรับไฟล์ใหม่แทนไฟล์นี้ (เปิดหน้าต่างใหม่ด้วยไฟล์นั้น · .psd = ตัวแยกเลเยอร์)
  };
  const { over, zone } = useFileDrop((fs) => pickFile(fs[0]), { disabled: !!progress });

  // ── แก้กรอบ (ย้อนกลับได้) ──
  const commit = (next: Piece[]) => { setHistory((h) => [...h.slice(-40), pieces]); setPieces(next); };
  const undo = useCallback(() => {
    setHistory((h) => { if (!h.length) return h; setPieces(h[h.length - 1]); return h.slice(0, -1); });
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if ((e.ctrlKey || e.metaKey) && (e.code === "KeyZ")) { e.preventDefault(); undo(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo]);

  const selected = pieces.filter((p) => p.selected);
  const autoNames = useMemo(() => pieceNames(prefix, selected.length), [prefix, selected.length]);
  const nameOf = (p: Piece) => p.name ?? autoNames[selected.findIndex((s) => s.id === p.id)] ?? "";
  const toggle = (id: number) => setPieces((ps) => ps.map((p) => (p.id === id ? { ...p, selected: !p.selected } : p)));
  const setAll = (v: boolean) => setPieces((ps) => ps.map((p) => ({ ...p, selected: v })));
  const removePiece = (id: number) => commit(pieces.filter((p) => p.id !== id));
  const mergeSelected = () => {
    if (selected.length < 2) { toast.info(t("ติ๊กอย่างน้อย 2 ชิ้นก่อนรวม", "Tick at least 2 pieces to merge")); return; }
    // ชิ้นจากแผนที่เดียวกัน = รวมพิกเซลเจ้าของ · มีกรอบที่ลากเอง/คนละแผนที่ = เอาทั้งกรอบ
    const sameMap = selected.every((p) => p.own && p.own.map === selected[0].own?.map);
    const merged: Piece = { id: ++pid, selected: true, box: unionBox(selected.map((p) => p.box)),
      own: sameMap && selected[0].own ? { map: selected[0].own.map, ids: selected.flatMap((p) => p.own!.ids) } : undefined };
    const rest = pieces.filter((p) => !p.selected);
    commit(orderPieces([...rest, merged]));
  };
  const splitSelected = () => {
    if (!preview || selected.length !== 1) { toast.info(t("ติ๊กชิ้นเดียวที่ต้องการแยก", "Tick exactly one piece to split")); return; }
    const target = selected[0];
    const d = preview.data, s = preview.scale;
    const x0 = Math.max(0, Math.floor(target.box.x * s)), y0 = Math.max(0, Math.floor(target.box.y * s));
    const w = Math.min(d.width - x0, Math.ceil(target.box.w * s)), h = Math.min(d.height - y0, Math.ceil(target.box.h * s));
    const full = inkMask(d.data, d.width, d.height, whiteMode);
    const sub = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) sub.set(full.subarray((y0 + y) * d.width + x0, (y0 + y) * d.width + x0 + w), y * w);
    const { pieces: boxes, map } = detectPieceMap(sub, w, h, { gap: Math.max(1, (Math.max(d.width, d.height) * gapPct) / 400), minFrac: 0.002, ox: x0, oy: y0 });
    if (boxes.length < 2) { toast.info(t("แยกต่อไม่ได้ — ชิ้นนี้ติดกันอยู่ (ลากกรอบเองได้)", "Can't split further — draw boxes manually")); return; }
    const parts: Piece[] = boxes.map((b) => ({ id: ++pid, selected: true, own: { map, ids: b.ids }, box: { x: b.x / s, y: b.y / s, w: b.w / s, h: b.h / s } }));
    commit(orderPieces([...pieces.filter((p) => p.id !== target.id), ...parts]));
  };
  const redetect = (wm: WhiteMode, gp: number) => { if (preview) commit(detect(preview, wm, gp)); };

  // ภาพรวมบนพื้นตารางหมากรุก ตามโหมดพื้นขาว — เห็นก่อนบันทึกว่าตรงไหนจะใส ตรงไหนยังขาว
  const [shownUrl, setShownUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!preview) { setShownUrl(null); return; }
    if (whiteMode === "none") { setShownUrl(preview.url); return; }
    const d = preview.data;
    const c = document.createElement("canvas");
    c.width = d.width; c.height = d.height;
    const img = new ImageData(new Uint8ClampedArray(d.data), d.width, d.height);
    if (whiteMode === "all") clearAllWhite(img.data); else clearBackgroundSealed(img.data, d.width, d.height, 1);
    c.getContext("2d")!.putImageData(img, 0, 0);
    setShownUrl(c.toDataURL("image/png"));
  }, [preview, whiteMode]);

  // ── ลากกรอบเอง ──
  const toUnits = (e: React.PointerEvent) => {
    const r = stageRef.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * (src?.width ?? 1), y: ((e.clientY - r.top) / r.height) * (src?.height ?? 1) };
  };
  const onDown = (e: React.PointerEvent) => {
    if (!drawMode || !src) return;
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    const p = toUnits(e); setDrag({ x: p.x, y: p.y, x2: p.x, y2: p.y });
  };
  const onMove = (e: React.PointerEvent) => { if (drag) { const p = toUnits(e); setDrag({ ...drag, x2: p.x, y2: p.y }); } };
  const onUp = () => {
    if (!drag || !src) return;
    const b = boxFromDrag(drag.x, drag.y, drag.x2, drag.y2);
    setDrag(null);
    if (b.w < src.width * 0.01 || b.h < src.height * 0.01) return;
    commit(orderPieces([...pieces, { id: ++pid, selected: true, box: b }]));
  };

  // ── บันทึก: ต้นฉบับ → PNG ทีละชิ้น → คลังไฟล์ ──
  const postAsset = async (f: File, extra: Record<string, string>, vector?: string | null) => {
    const fd = new FormData();
    fd.append("file", f);
    if (vector) fd.append("vector", new File([vector], `${f.name.replace(/\.[^.]+$/, "")}.svg`, { type: "image/svg+xml" }));
    for (const [k, v] of Object.entries(extra)) fd.append(k, v);
    if (actor) fd.append("actor", actor);
    const res = await apiFetch("/api/assets", { method: "POST", body: fd });
    const j = await res.json().catch(() => ({ error: res.status === 413 ? t("ไฟล์ใหญ่เกินที่ระบบรับได้", "File too large") : t("อัปโหลดไม่สำเร็จ", "Upload failed") }));
    if (!res.ok || j.error) throw new Error(j.error || t("อัปโหลดไม่สำเร็จ", "Upload failed"));
    return j.data as AssetRow;
  };
  const save = async () => {
    if (!file || !src || !preview) return;
    if (!selected.length) { toast.error(t("ยังไม่ได้ติ๊กชิ้นไหนเลย", "No pieces ticked")); return; }
    const names = selected.map((p) => safeFileName(nameOf(p)));
    const dupName = names.find((n, i) => names.indexOf(n) !== i);
    if (dupName) { toast.error(`${t("ชื่อซ้ำกัน", "Duplicate name")}: ${dupName}`); return; }
    const fromLibrary = !!source;   // ต้นฉบับอยู่ในคลังแล้ว = ไม่อัปซ้ำ ไม่แตะต้นฉบับ
    const sourceName = source?.asset.file_name || file.name;
    const withOriginal = !fromLibrary && keepOriginal;
    const pieceTotal = selected.length * (carry.web512 ? 2 : 1);
    const total = pieceTotal + (withOriginal ? 1 : 0);
    let step = 0;
    let sourceId: string | null = source?.asset.id ?? null;
    const failed: { name: string; error: string }[] = [];
    const savedRows: AssetRow[] = [];
    const results: PieceResult[] = [];
    // อัลบั้มชื่อไฟล์ต้นทาง (อยู่ใต้อัลบั้มที่เลือก · มีแล้วใช้ตัวเดิม)
    let pieceAlbum = albumId;
    if (carry.subAlbum) {
      try {
        const res = await apiFetch("/api/assets/split-pieces", { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "album", name: sourceName.replace(/\.[^.]+$/, ""), parent_id: albumId || null }) });
        const j = await res.json();
        if (res.ok && j.data?.id) pieceAlbum = j.data.id as string; else throw new Error(j.error || res.status);
      } catch (e) { failed.push({ name: t("อัลบั้มชื่อไฟล์ต้นทาง", "Source-name album"), error: `${e instanceof Error ? e.message : String(e)} — ${t("ใส่อัลบั้มที่เลือกแทน", "used the chosen album")}` }); }
    }
    const albumIds = pieceAlbum ? JSON.stringify([pieceAlbum]) : "";
    // แท็กของต้นทาง + "แยกจากไฟล์ออกแบบ" · ชนิด Artwork · แบรนด์ · path ต้นฉบับเดิม
    const tags = [...new Set([...(source?.asset.tags ?? []).filter((x) => x !== "ไฟล์ต้นฉบับ"), "แยกจากไฟล์ออกแบบ"])].join(",");
    const artFields: Record<string, string> = {
      source: "artwork",
      ...(carry.artworkType ? { artwork_types: JSON.stringify([carry.artworkType]) } : {}),
      ...(brandId ? { brand_id: brandId } : {}),
      ...(source?.asset.master_path ? { master_path: source.asset.master_path } : {}),
    };
    try {
      if (withOriginal) {
        step++;
        setProgress({ name: file.name, size: file.size, pct: null, label: t("เก็บไฟล์ต้นฉบับ", "Saving original"), count: { current: step, total } });
        // กฎที่เก็บไฟล์ (artwork_source): ต้นฉบับ .ai/.psd/.pdf/.eps/.svg = Google Drive · คลังเก็บแค่การ์ด = ภาพย่อทั้งแผ่น + ลิงก์ Drive
        const base = file.name.replace(/\.[^.]+$/, "");
        const common: Record<string, string> = { tags: "ไฟล์ต้นฉบับ", source: "artwork", ...(brandId ? { brand_id: brandId } : {}), ...(carry.artworkType ? { artwork_types: JSON.stringify([carry.artworkType]) } : {}), ...(originalInAlbum && albumIds ? { collection_ids: albumIds } : {}) };
        try {
          const sheet = await canvasToPng(await src.renderRegion({ x: 0, y: 0, w: src.width, h: src.height }, preview.scale));
          sourceId = (await postAsset(new File([sheet], `${base}_sheet.png`, { type: "image/png" }), { ...common, title: base }))?.id ?? null;
          if (sourceId) {
            const cardId = sourceId;
            setProgress({ name: file.name, size: file.size, pct: 0, label: t("อัปไฟล์ต้นฉบับขึ้น Google Drive", "Uploading original to Google Drive"), count: { current: step, total } });
            const od = await uploadOriginalToDrive({ assetId: cardId, file, brandId, folderName: sourceName,
              onPct: (pct) => setProgress({ name: file.name, size: file.size, pct, label: t("อัปไฟล์ต้นฉบับขึ้น Google Drive", "Uploading original to Google Drive"), count: { current: step, total } }) });
            if (od.status === "failed") failed.push({ name: `${file.name} → Drive`, error: `${od.error ?? ""} — ${t("การ์ดอยู่ในคลังแล้ว ระบบจะลองใหม่เมื่อเปิดคลังบนเครื่องนี้", "card saved; retries when the library opens on this computer")}` });
            else if (od.reused) toast.info(t("ไฟล์ต้นฉบับนี้มีใน Drive แล้ว — ใช้ไฟล์เดิม ไม่อัปซ้ำ", "This original is already in Drive — reused, not uploaded again"));
          }
        } catch (e) { failed.push({ name: file.name, error: e instanceof Error ? e.message : String(e) }); }
      }
      // 🎨 เตรียมแผ่นเวกเตอร์ครั้งเดียว (.ai/.pdf/.eps = แปลงด้วย MuPDF ครั้งแรก ~10MB) · ไม่สำเร็จ = เก็บ PNG อย่างเดียว ไม่ล้มทั้งงาน
      let vecSheet: PreparedSheet | null = null;
      if (keepVector || whiteMode === "bg") {   // "เฉพาะพื้นหลัง" = ทำ PNG จากเวกเตอร์ที่เอาแผ่นรองพื้นออก (ขาวในชิ้นอยู่ครบ)
        setProgress({ name: file.name, pct: null, label: t("เตรียมไฟล์เวกเตอร์ (ครั้งแรกโหลดตัวแปลง ~10MB)", "Preparing vectors (first time loads ~10MB)"), count: { current: step, total } });
        try { vecSheet = prepareSheet(await src.vectorSheet()); }
        catch (e) { failed.push({ name: t("ไฟล์เวกเตอร์ (เปลี่ยนสี)", "Vector (recolor)"), error: `${e instanceof Error ? e.message : String(e)} — ${t("เก็บเป็น PNG อย่างเดียว", "saved PNG only")}` }); }
      }
      for (let i = 0; i < selected.length; i++) {
        const p = selected[i], name = names[i];
        step++;
        setProgress({ name: `${name}.png`, pct: Math.round(((step - 1) / total) * 100), label: t("แปลงเป็น PNG + อัปโหลด", "Converting to PNG + uploading"), count: { current: step, total } });
        try {
          const scale = pieceScale(carry.spec, p.box, src.unitsPerInch);
          let canvas = await src.renderRegion(p.box, scale, pad);
          // รูปทรงเป็นของชิ้นนี้ไหม (จุดกลางตกช่องของชิ้นนี้ · ตกช่องว่าง = ต้องอยู่ในกรอบทั้งตัว)
          const own = p.own;
          const belongs = own ? (b: Box) => {
            const o = ownerAt(own.map, preview.scale, b);
            return o >= 0 ? own.ids.includes(o) : b.x >= p.box.x - 1 && b.y >= p.box.y - 1 && b.x + b.w <= p.box.x + p.box.w + 1 && b.y + b.h <= p.box.y + p.box.h + 1;
          } : undefined;
          let vector: string | null = null;
          if (vecSheet) {
            try { vector = cropPiece(vecSheet, p.box, pad / scale, canvas.width, canvas.height, whiteMode, belongs); } catch { vector = null; }
          }
          let fromVector = false;
          if (whiteMode === "bg" && vector && !hasRaster(vector)) {
            try { canvas = await svgToCanvas(vector, canvas.width, canvas.height); fromVector = true; } catch { /* วาดไม่ได้ → ใช้วิธีอุดรูรั่ว */ }
          }
          const ctx = canvas.getContext("2d")!;
          const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
          if (own) clearOtherPieces(img.data, canvas.width, canvas.height, { box: p.box, pad, scale, pvScale: preview.scale, map: own.map, ids: own.ids });
          if (whiteMode === "all") clearAllWhite(img.data);
          else if (whiteMode === "bg" && !fromVector) clearBackgroundSealed(img.data, canvas.width, canvas.height, Math.max(1, Math.round(Math.max(canvas.width, canvas.height) / 400)));
          ctx.putImageData(img, 0, 0);
          const blob = await canvasToPng(canvas);
          if (!keepVector) vector = null;
          if (vector && vector.length > 1.8 * 1024 * 1024) vector = null;   // เวกเตอร์ใหญ่เกินที่เว็บรับคู่กับ PNG → PNG อย่างเดียว
          if (blob.size > SMALL_UPLOAD_BYTES) throw new Error(t("PNG ใหญ่เกิน 4MB — เลือกขนาดเล็กลง", "PNG over 4MB — pick a smaller size"));
          const row = await postAsset(new File([blob], `${name}.png`, { type: "image/png" }), {
            title: name, width: String(canvas.width), height: String(canvas.height), tags, ...artFields,
            // ขนาดพิมพ์ของ Artwork: ซม. ตาม DPI ที่ตั้ง (หน่วย px = เก็บเป็น px)
            sizes: JSON.stringify([carry.spec.unit === "px"
              ? { label: "PNG", w: canvas.width, h: canvas.height, unit: "px" }
              : { label: `PNG ${carry.spec.dpi} DPI`, w: Math.round((canvas.width / carry.spec.dpi) * 25.4) / 10, h: Math.round((canvas.height / carry.spec.dpi) * 25.4) / 10, unit: "cm" }]),
            ...(albumIds ? { collection_ids: albumIds } : {}), ...(sourceId ? { source_asset_id: sourceId } : {}),
          }, vector);
          if (row) {
            savedRows.push(row);
            results.push({ id: row.id, name, source: sourceName, bytes: blob.size, w: canvas.width, h: canvas.height, drive: null });
          }
          // ข้อ 2: รูปย่อเว็บ 512 px (อยู่ในคลังเท่านั้น ไม่ขึ้น Drive)
          if (row && carry.web512 && Math.max(canvas.width, canvas.height) > 512) {
            step++;
            setProgress({ name: `${name}_web512.png`, pct: Math.round(((step - 1) / total) * 100), label: t("ทำรูปย่อเว็บ 512", "Making 512 web copy"), count: { current: step, total } });
            try {
              const k = 512 / Math.max(canvas.width, canvas.height);
              const sm = document.createElement("canvas");
              sm.width = Math.max(1, Math.round(canvas.width * k)); sm.height = Math.max(1, Math.round(canvas.height * k));
              const sctx = sm.getContext("2d")!; sctx.imageSmoothingQuality = "high"; sctx.drawImage(canvas, 0, 0, sm.width, sm.height);
              const sb = await canvasToPng(sm);
              const wr = await postAsset(new File([sb], `${name}_web512.png`, { type: "image/png" }), {
                title: `${name}_web512`, width: String(sm.width), height: String(sm.height), tags: `${tags},รูปย่อเว็บ`,
                ...(brandId ? { brand_id: brandId } : {}),
                ...(albumIds ? { collection_ids: albumIds } : {}), ...(sourceId ? { source_asset_id: sourceId } : {}),
              });
              if (wr) results.push({ id: wr.id, name: `${name}_web512`, source: sourceName, bytes: sb.size, w: sm.width, h: sm.height, drive: null, webCopy: true });
            } catch (e) { failed.push({ name: `${name}_web512`, error: e instanceof Error ? e.message : String(e) }); }
          } else if (carry.web512) step++;
        } catch (e) { failed.push({ name, error: e instanceof Error ? e.message : String(e) }); if (carry.web512) step++; }
      }
      // ป้าย "แยกชิ้นแล้ว" ที่ต้นทาง + ส่ง PNG ขึ้น Google Drive ทีละชิ้น (พัง = เก็บในคลัง ลองใหม่ได้)
      const mainIds = results.filter((r) => !r.webCopy).map((r) => r.id);
      let driveOn = false, driveOff = false;
      if (mainIds.length) {
        try {
          const res = await apiFetch("/api/assets/split-pieces", { method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "finalize", source_id: sourceId, piece_ids: mainIds, drive: carry.drive, folder_name: sourceName }) });
          const j = await res.json().catch(() => ({}));
          driveOn = !!j.drive; driveOff = !!j.drive_off;
        } catch { /* ป้ายพลาดไม่ล้มงาน */ }
      }
      if (driveOn) {
        let n = 0;
        for (const r of results) {
          if (r.webCopy) continue;
          n++;
          setProgress({ name: `${r.name}.png`, pct: Math.round((n / mainIds.length) * 100), label: t("อัปขึ้น Google Drive", "Uploading to Google Drive"), count: { current: n, total: mainIds.length } });
          r.drive = await pushPieceDrive(r.id);
        }
      }
      setFailedMsgs(failed);
      const ok = savedRows.length;
      if (ok) {
        toast.success(`${t("บันทึก", "Saved")} ${ok} ${t("ชิ้นเข้าคลังแล้ว", "pieces to the library")}`);
        if (failed.length) toast.warning(`${t("มีบางชิ้นไม่สำเร็จ", "Some failed")} ${failed.length}: ${failed.slice(0, 3).map((f) => f.name).join(", ")}`);
        onSaved(results, savedRows, driveOff);
      } else toast.error(failed[0] ? `${failed[0].name}: ${failed[0].error}` : t("บันทึกไม่สำเร็จ", "Save failed"));
    } finally { setProgress(null); }
  };

  const dirty = pieces.length > 0;
  const busy = !!progress;

  // ── หน้าตา ──
  const footer = (
    <div className="flex flex-wrap items-center gap-2 w-full">
      <span className="text-[12px] text-slate-500 mr-auto">{preview ? `${t("เลือก", "Selected")} ${selected.length}/${pieces.length} ${t("ชิ้น", "pieces")}` : ""}</span>
      <button onClick={onClose} disabled={busy} className="h-9 px-4 text-sm border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50">{t("ยกเลิก", "Cancel")}</button>
      {onSkip && <button onClick={onSkip} disabled={busy} className="h-9 px-4 text-sm border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50">{t("ข้ามไฟล์นี้", "Skip this file")}</button>}
      {preview && (
        <button onClick={save} disabled={busy || !selected.length} className="h-9 px-4 text-sm font-medium bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50">
          {t("บันทึก", "Save")} {selected.length} {t("ชิ้น", "pieces")}{more ? ` → ${t("ไฟล์ถัดไป", "next file")}` : ` ${t("เข้าคลัง", "to library")}`}
        </button>
      )}
    </div>
  );
  const firstBox = selected[0]?.box ?? pieces[0]?.box ?? (src ? { x: 0, y: 0, w: src.width, h: src.height } : { x: 0, y: 0, w: 72, h: 72 });

  return (
    <ERPModal open onClose={onClose} size="xl" storageKey="vector-splitter" hasUnsavedChanges={dirty || busy}
      title={t("✂️ แยกชิ้นจากไฟล์ออกแบบ", "✂️ Split design file")} footer={footer}>
      {queueBar}
      {!file || (!preview && !loading && !error) ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <div {...zone("pick")} onClick={() => inputRef.current?.click()}
            className="relative cursor-pointer rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 p-8 text-center">
            <FileDropHint show={over === "pick"} label={t("วางไฟล์ออกแบบ", "Drop design file")} />
            <div className="text-4xl mb-2">✂️</div>
            <p className="text-sm font-medium text-slate-700">{t("ลากไฟล์จากเครื่อง", "Drop from this computer")}</p>
            <p className="text-[12px] text-slate-500 mt-1">{t(".ai / .eps / .pdf / .svg / .psd — วาง หรือคลิกเลือก", ".ai / .eps / .pdf / .svg / .psd — drop or click")}</p>
            <p className="text-[11px] text-slate-400 mt-1">{t("ไฟล์ .eps ครั้งแรกต้องโหลดตัวแปลงสักครู่ (~16MB)", "First .eps loads a converter (~16MB) once")}</p>
            <input ref={inputRef} type="file" accept={DESIGN_ACCEPT} className="hidden" onChange={(e) => pickFile(e.target.files?.[0])} />
          </div>
          <button type="button" onClick={onPickLibrary}
            className="rounded-xl border-2 border-dashed border-indigo-200 bg-indigo-50/50 p-8 text-center hover:bg-indigo-50">
            <div className="text-4xl mb-2">🗂️</div>
            <p className="text-sm font-medium text-indigo-800">{t("เลือกจากคลังไฟล์กลาง", "Pick from the file library")}</p>
            <p className="text-[12px] text-slate-500 mt-1">{t("เลือกได้หลายไฟล์ แยกรอบเดียว", "Pick several, split in one run")}</p>
            <p className="text-[11px] text-slate-400 mt-1">{t("ไฟล์ใน Google Drive ระบบดึงมาเอง · ไฟล์บน NAS ต้องลากจากเครื่อง", "Drive files are fetched for you · NAS files: drop from computer")}</p>
          </button>
        </div>
      ) : (
        <div className="flex flex-col md:grid md:grid-cols-[minmax(0,1fr)_280px] gap-4">
          {/* ซ้าย: แผ่นงาน + กรอบ */}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 mb-2">
              <span className="text-[12px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 truncate max-w-[220px]" title={file.name}>📄 {file.name}</span>
              {source && <span className="text-[11px] px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700">{source.source.kind === "drive" ? t("จาก Google Drive", "from Google Drive") : t("จากคลัง", "from library")}</span>}
              {source?.asset.split_at && <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700" title={new Date(source.asset.split_at).toLocaleString(tr("th-TH", "en-GB"))}>{t("เคยแยกชิ้นแล้ว — แยกซ้ำได้", "Split before — can split again")}</span>}
              {src && src.pages > 1 && (
                <select value={src.page} onChange={(e) => void loadFile(file, Number(e.target.value))} className="h-7 text-[12px] border border-slate-200 rounded">
                  {Array.from({ length: src.pages }, (_, i) => <option key={i} value={i + 1}>{t("หน้า", "Page")} {i + 1}</option>)}
                </select>
              )}
              <button onClick={() => inputRef.current?.click()} className="text-[12px] text-indigo-600 hover:underline">{t("เปลี่ยนไฟล์", "Change file")}</button>
              <input ref={inputRef} type="file" accept={DESIGN_ACCEPT} className="hidden" onChange={(e) => pickFile(e.target.files?.[0])} />
            </div>
            {preview && (
              <p className="mb-2 text-[11px] text-slate-500 bg-slate-50 rounded-lg px-2.5 py-1.5">
                ℹ️ {t("วิธีหาชิ้น: ดู “ช่องว่างระหว่างภาพ” ในแผ่น (ไม่ได้อ่านกลุ่ม/เลเยอร์ใน .ai) — ภาพที่แตะกันจะเป็นชิ้นเดียว · ปรับ “ความห่างของชิ้น” / รวม / แยก / ลากกรอบเองได้ · ไฟล์ .psd แยกตามเลเยอร์",
                  "How pieces are found: by empty space between artwork (not .ai groups/layers) — touching shapes become one piece · adjust gap / merge / split / draw · .psd splits by layer")}
              </p>
            )}
            {preview && (
              <div className="flex flex-wrap items-center gap-1.5 mb-2">
                <ToolBtn onClick={() => setAll(true)}>{t("เลือกทั้งหมด", "Select all")}</ToolBtn>
                <ToolBtn onClick={() => setAll(false)}>{t("ล้าง", "Clear")}</ToolBtn>
                <ToolBtn on={drawMode} onClick={() => setDrawMode((v) => !v)}>⬚ {t("ลากกรอบเอง", "Draw box")}</ToolBtn>
                <ToolBtn onClick={mergeSelected}>🔗 {t("รวมชิ้น", "Merge")}</ToolBtn>
                <ToolBtn onClick={splitSelected}>✂ {t("แยกชิ้น", "Split")}</ToolBtn>
                <ToolBtn onClick={undo} disabled={!history.length}>↶ {t("ย้อน", "Undo")}</ToolBtn>
              </div>
            )}
            {loading && <p className="py-16 text-center text-sm text-slate-400">{loadingMsg ?? t("กำลังเปิดไฟล์และหาชิ้น…", "Opening file and finding pieces…")}</p>}
            {error && (
              <div className="rounded-lg bg-amber-50 border border-amber-200 p-4 text-sm text-amber-800">
                <p className="font-medium mb-1">{t("เปิดไฟล์นี้ไม่ได้", "Can't open this file")}</p>
                <p>{error}</p>
              </div>
            )}
            {preview && src && (
              <div ref={stageRef} className={`relative w-full rounded-lg border border-slate-200 overflow-hidden select-none ${drawMode ? "cursor-crosshair touch-none" : ""}`}
                style={{ ...CHECKER, aspectRatio: `${src.width} / ${src.height}` }}
                onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={() => setDrag(null)}>
                {/* eslint-disable-next-line @next/next/no-img-element -- ภาพจาก canvas ในเครื่อง */}
                <img src={shownUrl ?? preview.url} alt="" draggable={false} className="absolute inset-0 w-full h-full pointer-events-none" />
                {pieces.map((p, i) => {
                  const s = { left: `${(p.box.x / src.width) * 100}%`, top: `${(p.box.y / src.height) * 100}%`, width: `${(p.box.w / src.width) * 100}%`, height: `${(p.box.h / src.height) * 100}%` };
                  return (
                    <div key={p.id} style={s} onClick={(e) => { if (drawMode) return; e.stopPropagation(); toggle(p.id); }}
                      className={`group absolute rounded-sm ${drawMode ? "pointer-events-none" : "cursor-pointer"} ${p.selected ? "border-2 border-indigo-500 bg-indigo-500/10" : "border border-dashed border-slate-400 hover:border-slate-600"}`}>
                      <span className={`absolute -top-0.5 left-0.5 text-[10px] leading-none px-0.5 rounded ${p.selected ? "bg-indigo-600 text-white" : "bg-white/80 text-slate-500"}`}>{String(i + 1).padStart(2, "0")}</span>
                      {!drawMode && (
                        <button type="button" onClick={(e) => { e.stopPropagation(); removePiece(p.id); }} aria-label={t("ลบกรอบ", "Remove box")}
                          className="absolute -top-2 -right-2 w-4 h-4 rounded-full bg-white border border-slate-300 text-[10px] leading-none text-slate-500 hover:text-rose-600 opacity-100 md:opacity-0 md:group-hover:opacity-100">×</button>
                      )}
                    </div>
                  );
                })}
                {drag && (() => { const b = boxFromDrag(drag.x, drag.y, drag.x2, drag.y2); return (
                  <div className="absolute border-2 border-pink-500 bg-pink-500/10 pointer-events-none"
                    style={{ left: `${(b.x / src.width) * 100}%`, top: `${(b.y / src.height) * 100}%`, width: `${(b.w / src.width) * 100}%`, height: `${(b.h / src.height) * 100}%` }} />
                ); })()}
              </div>
            )}
            {preview && (
              <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3 text-[12px] text-slate-600">
                <div>
                  <span className="block mb-1">{t("พื้นขาว", "White")}</span>
                  <div className="flex gap-1">
                    {WHITE_OPTS.map((o) => (
                      <button key={o.v} type="button" title={o.hint} onClick={() => { setWhiteMode(o.v); redetect(o.v, gapPct); }}
                        className={`flex-1 h-8 px-1.5 rounded-lg border text-[12px] ${whiteMode === o.v ? "border-indigo-500 bg-indigo-50 text-indigo-700" : "border-slate-200 hover:bg-slate-50"}`}>{t(o.th, o.en)}</button>
                    ))}
                  </div>
                  <span className="block text-[11px] text-slate-400 mt-0.5">{WHITE_OPTS.find((o) => o.v === whiteMode)?.hint} · {t("ดูผลบนพื้นตารางหมากรุกด้านบน", "preview on the checkerboard above")}</span>
                </div>
                <label className="flex items-center gap-2">
                  <span className="shrink-0">{t("ความห่างของชิ้น", "Piece gap")}</span>
                  <input type="range" min={0.3} max={5} step={0.1} value={gapPct} className="flex-1"
                    onChange={(e) => setGapPct(Number(e.target.value))} onPointerUp={() => redetect(whiteMode, gapPct)} onKeyUp={() => redetect(whiteMode, gapPct)} />
                </label>
              </div>
            )}
          </div>

          {/* ขวา: ตั้งชื่อ / ขนาด / อัลบั้ม */}
          {preview && (
            <div className="flex flex-col gap-3 text-[13px]">
              <div>
                <p className="text-[12px] text-slate-500 mb-1">{t("ตั้งชื่อ", "Name prefix")}</p>
                <input value={prefix} onChange={(e) => setPrefix(e.target.value)} className="w-full h-9 px-3 border border-slate-200 rounded-lg" />
                <p className="text-[11px] text-slate-400 mt-0.5">{autoNames.length ? `${autoNames[0]}${autoNames.length > 1 ? ` … ${autoNames[autoNames.length - 1]}` : ""}` : ""} · {t("แก้รายชิ้นได้ข้างล่าง", "edit each below")}</p>
              </div>
              {selected.length > 0 && (
                <div className="max-h-40 overflow-auto rounded-lg border border-slate-100 divide-y divide-slate-100">
                  {selected.map((p) => (
                    <div key={p.id} className="flex items-center gap-1.5 px-2 py-1">
                      <span className="text-[10px] text-slate-400 w-5 shrink-0">{String(pieces.indexOf(p) + 1).padStart(2, "0")}</span>
                      <input value={nameOf(p)} onChange={(e) => setPieces((ps) => ps.map((x) => (x.id === p.id ? { ...x, name: e.target.value } : x)))}
                        className="flex-1 min-w-0 h-7 px-2 text-[12px] border border-slate-200 rounded" />
                      {p.name != null && <button onClick={() => setPieces((ps) => ps.map((x) => (x.id === p.id ? { ...x, name: undefined } : x)))} title={t("กลับไปใช้ชื่ออัตโนมัติ", "Back to auto name")} className="text-[11px] text-slate-400 hover:text-indigo-600">↺</button>}
                    </div>
                  ))}
                </div>
              )}
              <SplitSizePanel spec={carry.spec} onChange={(s) => set({ spec: s })} sampleLong={Math.max(firstBox.w, firstBox.h)} sampleBox={firstBox} unitsPerInch={src?.unitsPerInch ?? 72} />
              <label className="flex items-start gap-2 text-[12px] text-slate-600">
                <input type="checkbox" checked={carry.web512} onChange={(e) => set({ web512: e.target.checked })} className="mt-0.5" />
                <span>{t("เก็บรูปย่อเว็บ 512 px เพิ่ม", "Also keep a 512 px web copy")}<span className="block text-[11px] text-slate-400">{t("อยู่ในคลังเท่านั้น ไม่ขึ้น Drive", "Library only, not on Drive")}</span></span>
              </label>
              {artTypes && artTypes.length > 0 && (
                <div>
                  <p className="text-[12px] text-slate-500 mb-1">{t("บันทึกเป็น Artwork ชนิด", "Save as Artwork type")}</p>
                  <select value={carry.artworkType} onChange={(e) => set({ artworkType: e.target.value })} className="w-full h-9 px-2 text-[13px] border border-slate-200 rounded-lg">
                    <option value="">{t("— ไม่ระบุชนิด —", "— No type —")}</option>
                    {artTypes.map((a) => <option key={a.id} value={a.name}>{a.name}</option>)}
                  </select>
                  {source && <p className="text-[11px] text-slate-400 mt-0.5">{t("ก๊อปแท็ก", "Copies tags")} {source.asset.tags.length} · {source.asset.master_path ? t("เก็บ path ต้นฉบับเดิม", "keeps original path") : t("ไม่มี path ต้นฉบับ", "no original path")} · {t("ต้นฉบับไม่ถูกแตะ", "original untouched")}</p>}
                </div>
              )}
              <div>
                <p className="text-[12px] text-slate-500 mb-1">{t("ขอบใสรอบชิ้น", "Transparent padding")} · {pad} px</p>
                <input type="range" min={0} max={60} step={1} value={pad} onChange={(e) => setPad(Number(e.target.value))} className="w-full" />
              </div>
              {!source && (
                <div>
                  <p className="text-[12px] text-slate-500 mb-1">{t("แบรนด์", "Brand")} <span className="text-slate-400">· {t("ใช้จัดโฟลเดอร์ Drive + ติดแบรนด์ให้ชิ้น", "sets the Drive folder + tags pieces with the brand")}</span></p>
                  <BrandSelect brands={brands} value={carry.brandId} onChange={(id) => set({ brandId: id })} emptyLabel={t("— ไม่ระบุ (โฟลเดอร์กลาง) —", "— None (main folder) —")} />
                </div>
              )}
              <div>
                <p className="text-[12px] text-slate-500 mb-1">{t("บันทึกเข้าอัลบั้ม", "Save into album")}</p>
                <AlbumSelect albums={cols} value={albumId} onChange={setAlbumId} noneLabel={t("— ไม่ใส่อัลบั้ม —", "— No album —")} onCreated={(a) => setExtraCols((x) => [...x, { id: a.id, name: a.name, description: null, count: 0, parent_id: a.parent_id ?? null }])} />
                <label className="flex items-center gap-2 text-[12px] text-slate-600 mt-1">
                  <input type="checkbox" checked={carry.subAlbum} onChange={(e) => set({ subAlbum: e.target.checked })} />
                  <span>{albumId ? t("สร้างอัลบั้มย่อยชื่อไฟล์ต้นทาง", "Sub-album named after the source") : t("อัลบั้มชื่อไฟล์ต้นทาง", "Album named after the source")} <span className="text-slate-400">“{(source?.asset.file_name || file.name).replace(/\.[^.]+$/, "")}”</span></span>
                </label>
              </div>
              <div className="rounded-lg border border-slate-200 p-2">
                <label className="flex items-start gap-2 text-[12px] text-slate-700">
                  <input type="checkbox" checked={carry.drive} onChange={(e) => set({ drive: e.target.checked })} className="mt-0.5" />
                  <span className="font-medium">{t("อัป PNG ขึ้น Google Drive บริษัท", "Upload PNGs to company Google Drive")}</span>
                </label>
                {carry.drive && (
                  <p className="text-[11px] text-slate-500 mt-0.5 pl-5">
                    {brandName ?? t("โฟลเดอร์กลาง (ไม่มีแบรนด์)", "Main folder (no brand)")} › {t("ชิ้นจากไฟล์ออกแบบ", "ชิ้นจากไฟล์ออกแบบ")} › {(source?.asset.file_name || file.name).replace(/\.[^.]+$/, "")}
                    <span className="block">{t("ชื่อไฟล์", "File name")}: {safeFileName(autoNames[0] ?? "piece_01")}_{t("กว้าง", "W")}x{t("สูง", "H")}.png · {t("ชื่อซ้ำเติม _v2 ไม่ทับของเดิม", "duplicates get _v2, never overwritten")}</span>
                  </p>
                )}
              </div>
              {!source && <label className="flex items-start gap-2 text-[12px] text-slate-600">
                <input type="checkbox" checked={keepOriginal} onChange={(e) => setKeepOriginal(e.target.checked)} className="mt-0.5" />
                <span>{t("เก็บไฟล์ต้นฉบับใน Google Drive + การ์ดในคลัง", "Keep the original in Google Drive + a card in the library")}
                  <span className="block text-[11px] text-slate-400">
                    {brandName ?? t("โฟลเดอร์กลาง", "Main folder")} › {t("ชิ้นจากไฟล์ออกแบบ", "ชิ้นจากไฟล์ออกแบบ")} › {file.name.replace(/\.[^.]+$/, "")} › {file.name}
                    {" · "}{t("ไฟล์ตัวจริงทุกขนาด · การ์ด = ภาพย่อทั้งแผ่น ผูกกับ PNG ทุกชิ้น · ไฟล์เดียวกันมีใน Drive แล้ว = ใช้ไฟล์เดิม", "full file, any size · card = sheet thumbnail linked to every PNG · same file already in Drive = reused")}
                  </span>
                </span>
              </label>}
              {!source && keepOriginal && albumId && (
                <label className="flex items-center gap-2 text-[12px] text-slate-600 -mt-2 pl-5">
                  <input type="checkbox" checked={originalInAlbum} onChange={(e) => setOriginalInAlbum(e.target.checked)} />
                  {t("ใส่การ์ดต้นฉบับในอัลบั้มด้วย", "Also put the original card in the album")}
                </label>
              )}
              <label className="flex items-start gap-2 text-[12px] text-slate-600">
                <input type="checkbox" checked={keepVector} onChange={(e) => setKeepVector(e.target.checked)} className="mt-0.5" />
                <span>{t("เก็บไฟล์เวกเตอร์ไว้เปลี่ยนสีทีหลัง", "Keep vectors to recolor later")}
                  <span className="block text-[11px] text-slate-400">{t("ได้ PNG + SVG คู่กัน · กด “เปลี่ยนสี” ในหน้ารายละเอียดไฟล์ หรือในตัวออกแบบการ์ด", "PNG + SVG pair · use “Recolor” in file details or the card designer")}</span>
                </span>
              </label>
              {progress && <UploadProgress {...progress} />}
              {failedMsgs.length > 0 && !progress && (
                <div className="text-[11px] text-rose-700 bg-rose-50 rounded-lg p-2">{failedMsgs.map((f) => <p key={f.name}>• {f.name}: {f.error}</p>)}</div>
              )}
            </div>
          )}
        </div>
      )}
    </ERPModal>
  );
}

function orderPieces(ps: Piece[]): Piece[] {
  const order = readingOrder(ps.map((p) => p.box));
  return order.map((b) => ps.find((p) => p.box === b)!);
}

function ToolBtn({ on, disabled, onClick, children }: { on?: boolean; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled}
      className={`h-7 px-2.5 text-[12px] rounded-lg border disabled:opacity-40 ${on ? "border-pink-400 bg-pink-50 text-pink-700" : "border-slate-200 hover:bg-slate-50 text-slate-700"}`}>{children}</button>
  );
}
