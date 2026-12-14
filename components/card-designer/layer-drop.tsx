"use client";
/**
 * 📥 หน้า "ตรวจก่อนวาง" ของตัวออกแบบการ์ด (เจ้าของเลือก widget รอบ 2 · 2026-12-14)
 *   โยนรูป PNG หลายไฟล์ (เช่น เลเยอร์ที่ Gemini แยกให้) → แต่ละรูป: ตัดขอบใส · วางตามตำแหน่งเดิม · ทึบทั้งแผ่น = เป็นพื้นการ์ด
 *   · พื้นขาวทึบ = ลบขาวขอบนอกให้ · แผ่นที่มีชิ้นเล็กกระจาย = เดาให้ "แยกชิ้น" (ตัวหาชิ้นกลาง lib/vector-split ผ่าน lib/png-layers)
 *   · "ปรับเอง": ติ๊กเอาออก · เลือกหลายชิ้นแล้วรวม · ลากกรอบเอง · ปรับความห่างระหว่างชิ้น · ย้อน (Ctrl+Z)
 *   กด "วางลงการ์ด" → อัปทุกชิ้นเข้าคลังรูป (โฟลเดอร์ของตัวออกแบบ) → ส่งตำแหน่ง (มม.) ให้ตัวออกแบบวางทีเดียว (ย้อนได้ทั้งชุด)
 * 🗜 ขนาดไฟล์ (เจ้าของเลือก 2026-12-14 "ย่อรูปในการ์ด รอบ 2"): ทุกชิ้น/พื้นการ์ดย่อตามกฎกลางจุด "รูปในการ์ด" (lib/image-upload-rules · ตั้งที่ /master/storage-rules?tab=image)
 *   ค่าเริ่ม ด้านยาว ≤1,800px + WebP ใส · สวิตช์ "ย่อ | ต้นฉบับ" เฉพาะรอบนี้ · โชว์ขนาดก่อน → หลัง · ต้นฉบับส่ง Google Drive ผ่านตัวออกแบบ (originals)
 * ตัวหนังสือในรูปเป็นภาพ แก้คำไม่ได้ · ชิ้นที่ทับกันแน่นในรูปเดียว แยกด้วยวิธีนี้ไม่ได้ (ต้องใช้ AI)
 */
import { useCallback, useEffect, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import { tr } from "@/lib/lang";
import { alphaBounds, layoutToCard } from "@/lib/psd-layers";
import { boxFromDrag, clearBackgroundSealed, clearOtherPieces, inkMask, type Box, type PieceMap } from "@/lib/vector-split";
import { fitImageBox } from "@/lib/gift-card-design";
import { addBoxPiece, baseName, findPieces, guessSplit, mergePieces, sheetKind, sheetStats, wholePiece, type SheetPiece } from "@/lib/png-layers";
import { canvasToUpload, type UploadResize } from "@/components/upload-resize";
import { formatKb, keepsOriginalOnDrive, UPLOAD_SPOT_BY_KEY, type ResizeDecision } from "@/lib/image-upload-rules";
import type { OriginalJob } from "@/lib/upload-original-drive";
import { useAuth } from "@/components/auth";

/** ผลที่ส่งให้ตัวออกแบบ — ตำแหน่งหน่วย มม. ของการ์ด · เรียงล่าง → บน */
export type LayerDropResult = {
  items: { key: string; x: number; y: number; w: number; h: number }[]; bgKey: string | null;
  /** ต้นฉบับที่ควรส่งไปเก็บ Drive (ตามกฎ) — ตัวออกแบบเป็นคนส่งแบบเบื้องหลัง */
  originals: OriginalJob[];
  /** ขนาดไฟล์ก่อน → หลังย่อ (KB) ไว้บอกผู้ใช้ */
  sizes: { before: number; after: number; name?: string; fromPx?: number | null; toPx?: number | null; count?: number } | null;
};

/** bg = พื้นการ์ด · one = 1 ชิ้น (ตัดขอบใส) · split = แยกชิ้น · keep = เก็บพื้นขาวไว้ทั้งแผ่น (เฉพาะรูปพื้นขาว) */
type Mode = "bg" | "one" | "split" | "keep";
type Sheet = {
  id: string; file: File; name: string;
  /** ขนาดจริงของรูปต้นฉบับ (px) */
  ow: number; oh: number;
  /** ขนาดแผ่นที่ใช้ทำงาน (ย่อด้านยาวไม่เกิน WORK_MAX) */
  w: number; h: number;
  canvas: HTMLCanvasElement; preview: string;
  /** รูปพื้นขาว: สำเนาก่อนลบขาว (ใช้ตอนเลือก "เก็บพื้นขาว") */
  orig: HTMLCanvasElement | null;
  kind: "bg" | "white" | "layer";
  trim: Box | null; mask: Uint8Array; map: PieceMap | null;
  gap: number; defaultGap: number;
  auto: SheetPiece[]; autoMap: PieceMap | null; pieces: SheetPiece[];
  /** ประวัติย้อน (ชิ้น + แผนที่ชิ้นที่ใช้คู่กัน) */
  hist: { pieces: SheetPiece[]; map: PieceMap | null; gap: number }[];
  mode: Mode; guessed: Mode;
};
const WORK_MAX = 2000;
const r2 = (n: number) => Math.round(n * 100) / 100;

async function loadSheet(file: File, id: string): Promise<Sheet> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, WORK_MAX / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
  const canvas = document.createElement("canvas"); canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const ow = bmp.width, oh = bmp.height;
  ctx.drawImage(bmp, 0, 0, w, h); bmp.close?.();
  const data = ctx.getImageData(0, 0, w, h);
  const kind = sheetKind(sheetStats(data.data, w, h));
  let orig: HTMLCanvasElement | null = null;
  if (kind === "white") {
    orig = document.createElement("canvas"); orig.width = w; orig.height = h; orig.getContext("2d")!.drawImage(canvas, 0, 0);
    clearBackgroundSealed(data.data, w, h); ctx.putImageData(data, 0, 0);
  }
  const mask = inkMask(data.data, w, h, "none");
  const trim = alphaBounds(data.data, w, h);
  const defaultGap = Math.max(2, Math.round(Math.max(w, h) * 0.012));
  const { pieces, map } = kind === "bg" || !trim ? { pieces: [] as SheetPiece[], map: null } : findPieces(mask, w, h, { gap: defaultGap });
  const guessed: Mode = kind === "bg" ? "bg" : guessSplit(pieces) ? "split" : "one";
  const pv = document.createElement("canvas"); const pk = Math.min(1, 720 / Math.max(w, h));
  pv.width = Math.max(1, Math.round(w * pk)); pv.height = Math.max(1, Math.round(h * pk));
  pv.getContext("2d")!.drawImage(canvas, 0, 0, pv.width, pv.height);
  return { id, file, name: file.name, ow, oh, w, h, canvas, orig, preview: pv.toDataURL("image/png"), kind, trim, mask, map, gap: defaultGap, defaultGap, auto: pieces, autoMap: map, pieces, hist: [], mode: guessed, guessed };
}

/** ตัดชิ้นจากแผ่น (ลบพิกเซลชิ้นอื่นที่ทับกรอบ · ตัดขอบใสอีกรอบ) → canvas + กรอบจริงในแผ่น */
function cutPiece(s: Sheet, p: SheetPiece): { canvas: HTMLCanvasElement; box: Box } | null {
  const x = Math.max(0, Math.floor(p.x)), y = Math.max(0, Math.floor(p.y));
  const w = Math.min(s.w - x, Math.ceil(p.x + p.w) - x), h = Math.min(s.h - y, Math.ceil(p.y + p.h) - y);
  if (w < 1 || h < 1) return null;
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(s.canvas, x, y, w, h, 0, 0, w, h);
  const img = ctx.getImageData(0, 0, w, h);
  if (p.ids.length && s.map) clearOtherPieces(img.data, w, h, { box: { x, y, w, h }, pad: 0, scale: 1, pvScale: 1, map: s.map, ids: p.ids });
  const b = alphaBounds(img.data, w, h);
  if (!b) return null;
  ctx.putImageData(img, 0, 0);
  const out = document.createElement("canvas"); out.width = b.w; out.height = b.h;
  out.getContext("2d")!.drawImage(c, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h);
  return { canvas: out, box: { x: x + b.x, y: y + b.y, w: b.w, h: b.h } };
}

/** กรอบที่ลากเองมีเนื้อรูปไหม (ลากที่ว่างล้วน = ไม่นับเป็นชิ้น) */
function hasInk(s: Sheet, b: Box): boolean {
  const x0 = Math.max(0, Math.floor(b.x)), y0 = Math.max(0, Math.floor(b.y));
  const x1 = Math.min(s.w, Math.ceil(b.x + b.w)), y1 = Math.min(s.h, Math.ceil(b.y + b.h));
  for (let y = y0; y < y1; y++) for (let x = x0, i = y * s.w + x0; x < x1; x++, i++) if (s.mask[i]) return true;
  return false;
}

/** ประวัติย้อน + ขั้นปัจจุบัน (เก็บ 40 ขั้น) */
const snap = (x: Sheet) => [...x.hist.slice(-39), { pieces: x.pieces, map: x.map, gap: x.gap }];

/** อัปไฟล์เข้าคลังรูป (โฟลเดอร์ของตัวออกแบบ) → r2 key + รายการในคลัง (ใช้ผูกต้นฉบับ Drive) */
export async function uploadCardFile(file: File, folder: string): Promise<{ key: string; assetId: string | null }> {
  const fd = new FormData(); fd.append("file", file); fd.append("folder", folder);
  const res = await apiFetch("/api/admin/upload", { method: "POST", body: fd });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.error || !j.r2_key) throw new Error(j.error || tr("อัปโหลดไม่สำเร็จ", "Upload failed"));
  return { key: String(j.r2_key), assetId: j.asset_id ? String(j.asset_id) : null };
}

/** อัป PNG เข้าคลังรูป → r2 key · ยางลบ/มาสก์ (ต้องคมทุกพิกเซล เก็บ PNG ไม่ย่อ) */
export async function uploadPng(blob: Blob, name: string, folder: string): Promise<string> {
  return (await uploadCardFile(new File([blob], name, { type: "image/png" }), folder)).key;
}

/** ขนาดไฟล์ไว้โชว์ (ไบต์ → 1.2 MB) */
const fmtBytes = (b: number) => formatKb(b / 1024);

export function LayerDropModal({ files, cardW, cardH, room, uploadFolder, at, resize, onPlace, onClose }: {
  files: File[];
  /** กฎย่อรูปจุด "รูปในการ์ด" + สวิตช์รอบนี้ (useUploadResize ของตัวออกแบบ) */
  resize: UploadResize;
  cardW: number; cardH: number;
  /** ใส่ชิ้นได้อีกกี่ชิ้น */
  room: number;
  uploadFolder: string;
  /** วางรูปเดียวตรงจุดที่ปล่อย (มม.) · ไม่มี = ตามตำแหน่งเดิมในแผ่น */
  at?: { x: number; y: number } | null;
  onPlace: (r: LayerDropResult) => void;
  onClose: () => void;
}) {
  const t = useT();
  const [sheets, setSheets] = useState<Sheet[]>([]);
  const [loading, setLoading] = useState(true);
  const [errors, setErrors] = useState<string[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState<{ done: number; total: number } | null>(null);
  const [failMsg, setFailMsg] = useState<string | null>(null);
  const [autoGo, setAutoGo] = useState(false);
  const { can } = useAuth();
  const canSetRule = can("assets.manage" as Parameters<typeof can>[0]);
  const decision = resize.decision;
  const toDrive = keepsOriginalOnDrive(resize.rule);
  // ขนาดไฟล์หลังย่อโดยประมาณ (เข้ารหัสทั้งแผ่นตามกฎรอบนี้) — คิดใหม่เมื่อสลับ ย่อ/ต้นฉบับ
  const [est, setEst] = useState<Record<string, number>>({});
  const estKey = decision.kind === "original" ? "orig" : `${decision.px}-${decision.quality}-${decision.format ?? "keep"}`;
  useEffect(() => {
    if (loading || !sheets.length) return;
    let off = false;
    setEst({});
    (async () => {
      const d: ResizeDecision = decision.kind === "ask" ? { ...decision, kind: "resize" } : decision;
      for (const s of sheets) {
        try { const f = await canvasToUpload(s.mode === "keep" && s.orig ? s.orig : s.canvas, s.name, d); if (off) return; setEst((m) => ({ ...m, [s.id]: f.size })); } catch { /* ข้ามแผ่นที่เข้ารหัสไม่ได้ */ }
      }
    })();
    return () => { off = true; };
  }, [loading, estKey, sheets.length]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let off = false;
    (async () => {
      const out: Sheet[] = [], bad: string[] = [];
      for (const [i, f] of files.entries()) {
        try { out.push(await loadSheet(f, `s${i}`)); } catch { bad.push(f.name); }
        if (off) return;
      }
      if (off) return;
      setSheets(out); setErrors(bad); setLoading(false);
      if (out.length === 1 && out[0].mode === "split") setOpen(out[0].id);
      // รูปเดียวธรรมดา (ไม่มีอะไรให้เลือก: ไม่ใช่พื้นทึบ/พื้นขาว · มีชิ้นเดียว) → วางเลย ไม่ต้องกดอีก
      if (out.length === 1 && !bad.length && out[0].kind === "layer" && out[0].auto.length <= 1) setAutoGo(true);
    })();
    return () => { off = true; };
  }, [files]);

  const patch = useCallback((id: string, fn: (s: Sheet) => Sheet) => setSheets((ss) => ss.map((s) => (s.id === id ? fn(s) : s))), []);
  const piecesOf = (s: Sheet): SheetPiece[] => (s.mode === "bg" || !s.trim ? [] : s.mode === "keep" ? wholePiece({ x: 0, y: 0, w: s.w, h: s.h }) : s.mode === "one" ? wholePiece(s.trim) : s.pieces.filter((p) => p.on));
  const total = sheets.reduce((n, s) => n + piecesOf(s).length, 0);
  const hasBg = sheets.some((s) => s.mode === "bg");
  const over = total > room;

  const move = (i: number, d: -1 | 1) => setSheets((ss) => { const n = [...ss]; const j = i + d; if (j < 0 || j >= n.length) return ss; [n[i], n[j]] = [n[j], n[i]]; return n; });


  const place = async () => {
    if (over || busy) return;
    setFailMsg(null);
    const jobs: { sheet: Sheet; cut: { canvas: HTMLCanvasElement; box: Box }; name: string }[] = [];
    let bgSheet: Sheet | null = null;
    for (const s of sheets) {
      if (s.mode === "bg") { bgSheet = s; continue; }
      const ps = piecesOf(s); const base = baseName(s.name);
      if (s.mode === "keep" && s.orig) { jobs.push({ sheet: s, cut: { canvas: s.orig, box: { x: 0, y: 0, w: s.w, h: s.h } }, name: `${base}.png` }); continue; }
      ps.forEach((p, i) => { const cut = cutPiece(s, p); if (cut) jobs.push({ sheet: s, cut, name: ps.length > 1 ? `${base}_${String(i + 1).padStart(2, "0")}.png` : `${base}.png` }); });
    }
    const n = jobs.length + (bgSheet ? 1 : 0);
    if (!n) { setFailMsg(t("ไม่มีชิ้นที่จะวาง — ติ๊กอย่างน้อย 1 ชิ้น", "Nothing to place — tick at least 1 piece")); return; }
    const d = await resize.resolve();   // โหมด "ถามทุกครั้ง" = เด้งถาม · ปิดป๊อป = ยกเลิก
    if (!d) return;
    setBusy({ done: 0, total: n });
    try {
      let done = 0, after = 0;
      const keys: string[] = new Array(jobs.length);
      const assetOf = new Map<Sheet, string[]>();
      const keep = (s: Sheet, id: string | null) => { if (id) assetOf.set(s, [...(assetOf.get(s) ?? []), id]); };
      let next = 0;
      const worker = async () => {
        while (next < jobs.length) {
          const i = next++;
          const file = await canvasToUpload(jobs[i].cut.canvas, jobs[i].name, d);
          after += file.size;
          const r = await uploadCardFile(file, uploadFolder);
          keys[i] = r.key; keep(jobs[i].sheet, r.assetId);
          setBusy({ done: ++done, total: n });
        }
      };
      await Promise.all([worker(), worker(), worker()]);
      let bgKey: string | null = null;
      if (bgSheet) {
        const file = await canvasToUpload(bgSheet.canvas, `${baseName(bgSheet.name)}.png`, d);
        after += file.size;
        const r = await uploadCardFile(file, uploadFolder);
        bgKey = r.key; keep(bgSheet, r.assetId);
        setBusy({ done: ++done, total: n });
      }
      const used = sheets.filter((s) => assetOf.has(s) || s === bgSheet);
      const before = used.reduce((x, s) => x + s.file.size, 0);
      const originals: OriginalJob[] = toDrive ? used.filter((s) => assetOf.get(s)?.length).map((s) => ({ spot: "gift_card" as const, file: s.file, assetIds: assetOf.get(s)! })) : [];
      const items: LayerDropResult["items"] = [];
      for (const s of sheets) {
        const mine = jobs.map((j, i) => ({ j, key: keys[i] })).filter((x) => x.j.sheet === s);
        if (!mine.length) continue;
        const pos = layoutToCard({ w: s.w, h: s.h, items: mine.map((x) => ({ assetId: x.key, left: x.j.cut.box.x, top: x.j.cut.box.y, w: x.j.cut.box.w, h: x.j.cut.box.h })) }, cardW, cardH);
        for (const p of pos) items.push({ key: p.assetId, x: p.x, y: p.y, w: p.w, h: p.h });
      }
      // รูปเดียววางเป็นชิ้นเดียว: รูปเดี่ยว (เนื้อรูปเกิน 30% ของแผ่น = ไม่ใช่เลเยอร์ชิ้นเล็กบนผืนใส) = ขนาดตั้งต้นเหมือนเดิม · ปล่อยบนการ์ด = วางกลางจุดที่ปล่อย (ไม่ล้นการ์ด)
      if (items.length === 1 && sheets.length === 1) {
        const it = items[0], s0 = sheets[0], b = jobs[0]?.cut.box;
        if (b && b.w * b.h >= s0.w * s0.h * 0.3) {
          const f = fitImageBox({ w: cardW, h: cardH }, b.w / b.h);
          it.x = r2((cardW - f.w) / 2); it.y = r2((cardH - f.h) / 2); it.w = f.w; it.h = f.h;
        }
      }
      if (at && items.length === 1 && sheets.length === 1) {
        const it = items[0];
        it.x = r2(Math.min(Math.max(at.x - it.w / 2, 0), Math.max(0, cardW - it.w)));
        it.y = r2(Math.min(Math.max(at.y - it.h / 2, 0), Math.max(0, cardH - it.h)));
      }
      const s0 = used[0], fromPx = s0 ? Math.max(s0.ow, s0.oh) : null;
      const toPx = fromPx && d.kind !== "original" && d.px ? Math.min(fromPx, d.px) : fromPx;
      onPlace({ items, bgKey, originals, sizes: { before: Math.round(before / 1024), after: Math.round(after / 1024), name: s0?.name, fromPx, toPx, count: used.length } });
    } catch (e) {
      setFailMsg((e as Error).message || t("อัปโหลดรูปไม่สำเร็จ ลองใหม่อีกครั้ง", "Image upload failed. Please try again."));
      setBusy(null);
    }
  };

  useEffect(() => { if (autoGo && sheets.length) { setAutoGo(false); void place(); } }); // eslint-disable-line react-hooks/exhaustive-deps

  const modeBtn = (on: boolean) => `inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[12px] ${on ? "border-violet-300 bg-violet-50 font-medium text-violet-800" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`;

  return (
    <ERPModal open onClose={busy ? () => undefined : onClose} size="lg" closeOnBackdrop={false}
      title={t(`ตรวจก่อนวาง · ${files.length} รูป`, `Check before placing · ${files.length} image${files.length > 1 ? "s" : ""}`)}
      description={t("วางตามตำแหน่งเดิม · ตัดขอบใส · ถ้าเป็นพื้นขาว ลบขาวขอบนอกให้ · ตัวหนังสือในรูปแก้คำไม่ได้", "Placed in original positions · transparent edges trimmed · white backgrounds removed · text inside images can't be edited as words")}
      footer={
        <div className="flex w-full flex-wrap items-center gap-2">
          <span className={`text-[12px] ${over ? "font-medium text-rose-600" : "text-slate-500"}`}>
            {over ? t(`เกินที่ว่าง: จะวาง ${total} ชิ้น แต่การ์ดใส่ได้อีก ${room} ชิ้น — ลองวางบางรูปเป็นชิ้นเดียว`, `Too many: ${total} pieces but the card has room for ${room} — place some images as one piece`)
              : t(`จะวาง ${total} ชิ้น${hasBg ? " + ตั้งพื้นการ์ด" : ""}`, `Will place ${total} piece${total === 1 ? "" : "s"}${hasBg ? " + set the card background" : ""}`)}
            {busy && t(` · กำลังอัป ${busy.done}/${busy.total}…`, ` · uploading ${busy.done}/${busy.total}…`)}
          </span>
          {failMsg && <span className="text-[12px] text-rose-600">{failMsg}</span>}
          <span className="flex-1" />
          <button type="button" onClick={onClose} disabled={!!busy} className="h-8 rounded-md border border-slate-200 bg-white px-3 text-[13px] text-slate-700 hover:bg-slate-50 disabled:opacity-40">{t("ยกเลิก", "Cancel")}</button>
          <button type="button" onClick={() => void place()} disabled={loading || !!busy || over || (!total && !hasBg)} className="inline-flex h-8 items-center gap-1 rounded-md bg-violet-600 px-3 text-[13px] font-medium text-white hover:bg-violet-700 disabled:opacity-40">
            <Icon value="i:check" /> {busy ? t("กำลังวาง…", "Placing…") : t("วางลงการ์ด", "Place on card")}
          </button>
        </div>
      }>
      {loading ? <p className="py-8 text-center text-[13px] text-slate-500">{t("กำลังอ่านรูปและหาชิ้น…", "Reading images and finding pieces…")}</p> : (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2 rounded-md bg-slate-50 px-2 py-1.5 text-[12px] text-slate-600">
            <Icon value="i:photo" />{t("ขนาดไฟล์รอบนี้", "File size this time")} {resize.toggle}
            {toDrive && <span className="inline-flex items-center gap-1 text-slate-500"><Icon value="i:cloud-upload" />{t(`ต้นฉบับ → Drive · ${UPLOAD_SPOT_BY_KEY.gift_card.driveFolder}`, `Original → Drive · ${UPLOAD_SPOT_BY_KEY.gift_card.driveFolder_en}`)}{resize.rule.drive_folder_name ? ` (${resize.rule.drive_folder_name})` : ""}</span>}
            {canSetRule && <a href="/master/storage-rules?tab=image" target="_blank" rel="noreferrer" className="ml-auto inline-flex items-center gap-1 text-violet-600 hover:underline"><Icon value="i:settings" />{t("ตั้งค่าการย่อ", "Resize settings")}</a>}
          </div>
          {errors.length > 0 && <p className="rounded-md bg-rose-50 px-2 py-1.5 text-[12px] text-rose-700">{t(`เปิดรูปไม่ได้: ${errors.join(", ")}`, `Couldn't open: ${errors.join(", ")}`)}</p>}
          {sheets.length > 1 && <p className="text-[11px] text-slate-500">{t("รายการบนสุด = ชั้นล่างสุดบนการ์ด · กดลูกศรเพื่อสลับชั้น", "Top of the list = bottom layer on the card · use the arrows to reorder")}</p>}
          {sheets.map((s, i) => {
            const n = s.mode === "split" ? s.pieces.filter((p) => p.on).length : 0;
            return (
              <div key={s.id} className="rounded-lg border border-slate-200 bg-white">
                <div className="flex flex-wrap items-center gap-2 p-2">
                  <div className="flex flex-col">
                    <button type="button" disabled={i === 0 || !!busy} onClick={() => move(i, -1)} title={t("ขึ้นไปชั้นล่าง", "Move to a lower layer")} className="text-slate-400 hover:text-slate-700 disabled:opacity-30"><Icon value="i:chevron-up" /></button>
                    <button type="button" disabled={i === sheets.length - 1 || !!busy} onClick={() => move(i, 1)} title={t("ลงไปชั้นบน", "Move to a higher layer")} className="text-slate-400 hover:text-slate-700 disabled:opacity-30"><Icon value="i:chevron-down" /></button>
                  </div>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={s.preview} alt="" className="h-14 w-14 shrink-0 rounded border border-slate-200 object-contain" style={{ background: "repeating-conic-gradient(#f1f5f9 0 25%, #fff 0 50%) 0 0 / 12px 12px" }} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] font-medium text-slate-800">{s.name}</div>
                    <div className="text-[11px] text-slate-500">
                      {s.kind === "bg" ? t("รูปทึบเต็มแผ่น — เหมาะเป็นพื้นการ์ด", "Opaque full sheet — good as the card background")
                        : s.kind === "white" ? t("พื้นขาว — ลบขาวขอบนอกให้แล้ว", "White background — outer white removed")
                        : t(`พบ ${s.auto.length} ชิ้น`, `Found ${s.auto.length} piece${s.auto.length === 1 ? "" : "s"}`)}
                      {s.mode === s.guessed && s.kind !== "bg" && <span className="ml-1 text-violet-600">{t("· ระบบเดาให้แล้ว", "· auto-guessed")}</span>}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      <span className={est[s.id] != null && est[s.id] < s.file.size ? "text-slate-400 line-through" : ""}>{fmtBytes(s.file.size)} · {s.ow.toLocaleString()}×{s.oh.toLocaleString()}</span>
                      {est[s.id] != null && est[s.id] < s.file.size && <> → <span className="font-medium text-emerald-700">~{fmtBytes(est[s.id])}</span></>}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {s.kind === "bg" && <button type="button" className={modeBtn(s.mode === "bg")} onClick={() => patch(s.id, (x) => ({ ...x, mode: "bg" }))}><Icon value="i:photo" /> {t("ตั้งเป็นพื้นการ์ด", "Use as background")}</button>}
                    <button type="button" className={modeBtn(s.mode === "one")} onClick={() => patch(s.id, (x) => ({ ...x, mode: "one" }))}>{t("วางเป็น 1 ชิ้น", "Place as 1 piece")}</button>
                    {s.kind === "white" && <button type="button" className={modeBtn(s.mode === "keep")} title={t("ไม่ลบขาว ใช้ทั้งแผ่นตามต้นฉบับ", "Don't remove the white — use the whole original")} onClick={() => patch(s.id, (x) => ({ ...x, mode: "keep" }))}>{t("เก็บพื้นขาว", "Keep white")}</button>}
                    {s.kind !== "bg" && s.auto.length > 1 && <button type="button" className={modeBtn(s.mode === "split")} onClick={() => patch(s.id, (x) => ({ ...x, mode: "split" }))}><Icon value="i:layers-subtract" /> {t(`แยกชิ้น (${s.mode === "split" ? n : s.auto.length})`, `Split (${s.mode === "split" ? n : s.auto.length})`)}</button>}
                    {s.kind !== "bg" && <button type="button" className={modeBtn(open === s.id)} onClick={() => { patch(s.id, (x) => ({ ...x, mode: "split" })); setOpen(open === s.id ? null : s.id); }}><Icon value="i:adjustments" /> {t("ปรับเอง", "Adjust")}</button>}
                  </div>
                </div>
                {open === s.id && s.mode === "split" && <PieceEditor sheet={s} onChange={(fn) => patch(s.id, fn)} />}
              </div>
            );
          })}
        </div>
      )}
    </ERPModal>
  );
}

/** ✂️ ปรับชิ้นเอง: กด = ติ๊ก/เอาออก · Ctrl/Shift+กด = เลือกหลายชิ้นแล้วรวม · ลากที่ว่าง = วาดกรอบชิ้นเอง · Ctrl+Z ย้อน */
function PieceEditor({ sheet: s, onChange }: { sheet: Sheet; onChange: (fn: (s: Sheet) => Sheet) => void }) {
  const t = useT();
  const [pick, setPick] = useState<number[]>([]);
  const [drawing, setDrawing] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const drawRef = useRef<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const setDraw = (d: { x1: number; y1: number; x2: number; y2: number } | null) => { drawRef.current = d; setDrawing(d); };
  const commit = useCallback((next: SheetPiece[]) => onChange((x) => ({ ...x, hist: snap(x), pieces: next })), [onChange]);
  const undo = useCallback(() => onChange((x) => { const h = x.hist[x.hist.length - 1]; return h ? { ...x, pieces: h.pieces, map: h.map, gap: h.gap, hist: x.hist.slice(0, -1) } : x; }), [onChange]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "z" || /^(INPUT|TEXTAREA)$/.test((e.target as HTMLElement).tagName)) return;
      e.preventDefault(); e.stopPropagation(); undo(); setPick([]);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [undo]);
  const toSheet = (e: RPointerEvent) => {
    const r = svgRef.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * s.w, y: ((e.clientY - r.top) / r.height) * s.h };
  };
  const regap = (gap: number) => {
    const { pieces, map } = findPieces(s.mask, s.w, s.h, { gap });
    onChange((x) => ({ ...x, gap, map, hist: snap(x), pieces }));
    setPick([]);
  };
  const stroke = Math.max(1.5, Math.max(s.w, s.h) / 300);
  const on = s.pieces.filter((p) => p.on).length;
  const btn = "inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[12px] text-slate-700 hover:bg-slate-50 disabled:opacity-40";
  return (
    <div className="border-t border-slate-100 p-2">
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        <button type="button" className={btn} disabled={!s.hist.length} onClick={() => { undo(); setPick([]); }} title={t("ย้อน (Ctrl+Z)", "Undo (Ctrl+Z)")}><Icon value="i:arrow-back-up" /> {t("ย้อน", "Undo")}</button>
        <button type="button" className={btn} disabled={pick.length < 2} onClick={() => { commit(mergePieces(s.pieces, pick)); setPick([]); }}><Icon value="i:layers-subtract" /> {t(`รวมชิ้นที่เลือก (${pick.length})`, `Merge selected (${pick.length})`)}</button>
        <button type="button" className={btn} onClick={() => commit(s.pieces.map((p) => ({ ...p, on: true })))}>{t("ติ๊กทั้งหมด", "Tick all")}</button>
        <button type="button" className={btn} onClick={() => { onChange((x) => ({ ...x, hist: snap(x), pieces: x.auto, map: x.autoMap, gap: x.defaultGap })); setPick([]); }}><Icon value="i:refresh" /> {t("ค่าที่ระบบเดา", "Auto result")}</button>
        <label className="ml-auto flex items-center gap-1 text-[11px] text-slate-500" title={t("ห่างกันน้อยกว่านี้ = นับเป็นชิ้นเดียว", "Closer than this = same piece")}>
          {t("ความห่างระหว่างชิ้น", "Gap between pieces")}
          <input type="range" min={1} max={Math.max(8, s.defaultGap * 4)} value={s.gap} onChange={(e) => onChange((x) => ({ ...x, gap: Number(e.target.value) }))} onPointerUp={(e) => regap(Number(e.currentTarget.value))} onKeyUp={(e) => regap(Number(e.currentTarget.value))} className="w-24 accent-violet-600" />
        </label>
      </div>
      <p className="mb-1 text-[11px] text-slate-500">{t(`ติ๊กอยู่ ${on}/${s.pieces.length} ชิ้น · กด = ติ๊ก/เอาออก · Ctrl หรือ Shift + กด = เลือกหลายชิ้นเพื่อรวม · ลากที่ว่าง = วาดกรอบชิ้นเอง`, `${on}/${s.pieces.length} ticked · click = tick/untick · Ctrl or Shift + click = select several to merge · drag on empty space = draw your own piece box`)}</p>
      <div className="relative mx-auto max-w-full" style={{ aspectRatio: `${s.w} / ${s.h}`, maxHeight: 380, background: "repeating-conic-gradient(#f1f5f9 0 25%, #fff 0 50%) 0 0 / 16px 16px" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={s.preview} alt="" className="absolute inset-0 h-full w-full" draggable={false} />
        <svg ref={svgRef} viewBox={`0 0 ${s.w} ${s.h}`} className="absolute inset-0 h-full w-full touch-none" style={{ cursor: "crosshair" }}
          onPointerDown={(e) => { if (e.target !== e.currentTarget) return; try { (e.target as Element).setPointerCapture(e.pointerId); } catch { /* ไม่มีตัวชี้ (เช่น เทสต์) */ } const p = toSheet(e); setDraw({ x1: p.x, y1: p.y, x2: p.x, y2: p.y }); }}
          onPointerMove={(e) => { const d = drawRef.current; if (!d) return; const p = toSheet(e); setDraw({ ...d, x2: p.x, y2: p.y }); }}
          onPointerUp={() => { const d = drawRef.current; if (!d) return; const b = boxFromDrag(d.x1, d.y1, d.x2, d.y2); setDraw(null); if (b.w > s.w * 0.01 && b.h > s.h * 0.01 && hasInk(s, b)) { commit(addBoxPiece(s.pieces, b)); setPick([]); } }}>
          {s.pieces.map((p, i) => {
            const sel = pick.includes(i);
            return (
              <rect key={i} x={p.x} y={p.y} width={p.w} height={p.h} rx={stroke * 2}
                fill={sel ? "rgba(59,130,246,0.18)" : p.on ? "rgba(124,58,237,0.06)" : "rgba(148,163,184,0.25)"}
                stroke={sel ? "#3b82f6" : p.on ? "#7c3aed" : "#94a3b8"} strokeWidth={stroke} strokeDasharray={p.on ? undefined : `${stroke * 3} ${stroke * 2}`}
                style={{ cursor: "pointer" }}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  if (e.ctrlKey || e.metaKey || e.shiftKey) setPick((pk) => (pk.includes(i) ? pk.filter((x) => x !== i) : [...pk, i]));
                  else { commit(s.pieces.map((q, j) => (j === i ? { ...q, on: !q.on } : q))); setPick([]); }
                }} />
            );
          })}
          {drawing && (() => { const b = boxFromDrag(drawing.x1, drawing.y1, drawing.x2, drawing.y2); return <rect x={b.x} y={b.y} width={b.w} height={b.h} fill="rgba(16,185,129,0.12)" stroke="#10b981" strokeWidth={stroke} strokeDasharray={`${stroke * 3} ${stroke * 2}`} />; })()}
        </svg>
      </div>
    </div>
  );
}

/** ไฟล์ที่รับได้ (ตัวออกแบบใช้กรองตอนลาก/วาง) */
export const LAYER_DROP_ACCEPT = "image/png,image/jpeg,image/webp";
export const isLayerImage = (f: File) => /^image\/(png|jpeg|webp)$/.test(f.type);
