"use client";

/**
 * 👁 ของกลาง "ดูของจริง" งานสลักชื่อ — รูปสินค้าจริงของสีที่สั่ง + ชื่อที่สลัก (วาดด้วยตัวเดียวกับปั๊มชื่อบนเว็บร้าน)
 * เจ้าของสั่ง 2026-12-12 (widget แบบ A + ข้อเสนอ 1-6)
 *
 *   useEngraveLooks(refs)      โหลดข้อมูลรูป/ตำแหน่งของ SKU ในคำสั่ง (จำไว้ในหน้า · ตั้งค่าแล้วโหลดใหม่ให้เอง)
 *   EngraveLookImage           รูปจริง + ชื่อสลัก (ฟอนต์ที่เลือกในฟอร์มได้) — ใบพิมพ์ / ชี้ในตาราง / ป๊อป ใช้ตัวนี้
 *   EngraveLookModal           ป๊อป "ดูของจริง": รูปใหญ่ · สลับสี · รูปแบบ/ตำแหน่ง (ส่งกลับฟอร์ม) · บันทึก/คัดลอกรูป JPG
 *   EngraveSetupModal          ป๊อป "ตั้งค่าสลักชื่อ": แท็บ ตำแหน่งบนรูป (แผงปั๊มชื่อของเว็บ · ค่าชุดเดียวกัน) + แท็บ เครื่องสลัก (ส่งเข้ามา)
 *   EngraveLookHover           ชี้ชื่อสลักในตาราง → เด้งรูปจริง
 *
 * ค่าตำแหน่ง = store_listings.web_personalize (แก้ที่นี่ = เว็บร้านเปลี่ยนตาม) · บันทึกผ่าน /api/parent-web-listings (สิทธิ์ products.edit · audit)
 * ตั้งตำแหน่งได้โดยไม่เปิดปั๊มชื่อบนเว็บ (สวิตช์ "ให้ลูกค้าปั๊มบนเว็บด้วย" แยก) · กติกา = lib/engrave-look · ข้อมูล = lib/engrave-look-server
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { usePermission } from "@/components/auth";
import { SaveButton } from "@/components/save-button";
import { ScrollTabs } from "@/components/scroll-tabs";
import dynamic from "next/dynamic";
import { LoadingState } from "@/components/state-views";
import { PersonalizePreviewImage, stampFontFamily } from "@/components/personalize-stamp";
import { apiFetch } from "@/lib/api";
import { fetchR2Blob, r2ImageUrl } from "@/lib/r2-image";
import { copyBlobToClipboard, downloadBlob } from "@/lib/image-clipboard";
import { imageFileName } from "@/lib/html-to-png";
import { tr } from "@/lib/lang";
import { readHoverDelay } from "@/lib/hover-delay";
import { ENGRAVE_POSITION_EN, ENGRAVE_POSITION_ICON, ENGRAVE_TYPES, ENGRAVE_TYPE_EN, type EngravePosition, type EngraveType } from "@/lib/order-ops";
import { DEFAULT_PERSONALIZE, normalizePersonalize, type PersonalizeConfig } from "@/lib/website-personalize";
import { engraveLookColor, engraveLookReady, engraveLookSnap, engravePositionOff, engravePositionsFor, engravePosOf, engraveStyleOf, type EngraveLook } from "@/lib/engrave-look";

/** ตัวลากวางตำแหน่งสลัก (ก้อนใหญ่) โหลดเฉพาะตอนเปิดตั้งตำแหน่ง */
const PersonalizeEditor = dynamic(() => import("@/components/personalize-editor").then((m) => m.PersonalizeEditor), { ssr: false, loading: () => <LoadingState /> });

/* ───────────── โหลดข้อมูล (จำไว้ทั้งหน้า) ───────────── */

const cache = new Map<string, EngraveLook | null>();
const inflight = new Set<string>();
/** โหลดไม่สำเร็จ (เน็ต/เซิร์ฟเวอร์) — ไม่จำเป็น "ไม่พบ" · เปิดใหม่ = ลองใหม่ */
const failed = new Set<string>();
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((fn) => fn());

/** force = โหลดทับของเดิม (ค่าเดิมยังโชว์จนของใหม่มา ไม่กระพริบ "กำลังโหลด") */
async function fetchLooks(refs: string[], force = false): Promise<void> {
  const need = refs.filter((r) => (force || !cache.has(r)) && !inflight.has(r));
  if (!need.length) return;
  need.forEach((r) => { inflight.add(r); failed.delete(r); });
  try {
    for (let i = 0; i < need.length; i += 60) {
      const part = need.slice(i, i + 60);
      const res = await apiFetch(`/api/order-ops?t=engrave_look&skus=${encodeURIComponent(part.join(","))}`);
      const j = (await res.json().catch(() => ({}))) as { looks?: Record<string, EngraveLook | null> };
      if (!res.ok) throw new Error("load");
      for (const r of part) cache.set(r, j.looks?.[r] ?? null);
    }
  } catch {
    need.forEach((r) => { if (!cache.has(r)) failed.add(r); });
  } finally {
    need.forEach((r) => inflight.delete(r));
    notify();
  }
}

/** ตั้งค่าตำแหน่งแล้ว → โหลดข้อมูลของรุ่นนั้นใหม่ (ไม่ส่ง = ทั้งหมด) */
export function invalidateEngraveLooks(parentId?: string): void {
  const refs = [...cache.entries()].filter(([, l]) => !parentId || !l || l.parent.id === parentId).map(([r]) => r);
  void fetchLooks(refs, true);
}

/** ข้อมูลรูปจริงของ SKU ในคำสั่ง — undefined = กำลังโหลด · null = หาไม่เจอ · failed = โหลดไม่สำเร็จ */
export function useEngraveLooks(refs: (string | null | undefined)[]): { looks: Record<string, EngraveLook | null | undefined>; loading: boolean; failed: (ref: string) => boolean } {
  const key = [...new Set(refs.map((r) => (r ?? "").trim()).filter(Boolean))].sort().join(",");
  const [, bump] = useState(0);
  useEffect(() => {
    const fn = () => bump((n) => n + 1);
    listeners.add(fn);
    return () => { listeners.delete(fn); };
  }, []);
  useEffect(() => { if (key) void fetchLooks(key.split(",")); }, [key]);
  const list = key ? key.split(",") : [];
  return { looks: Object.fromEntries(list.map((r) => [r, cache.get(r)])), loading: list.some((r) => !cache.has(r) && !failed.has(r)), failed: (r) => failed.has(r.trim()) };
}

/** สวิตช์ "แนบรูปจริงในใบสลัก" (จำต่อเครื่อง · ค่าเริ่ม = แนบ) — หน้าพิมพ์ใบสลัก + ตรวจก่อนพิมพ์ใช้ค่าเดียวกัน */
const ATTACH_KEY = "erp.engraveSheet.realLook";
export function useAttachRealLook(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(true);
  useEffect(() => { try { setOn(localStorage.getItem(ATTACH_KEY) !== "0"); } catch { /* ไม่มีที่เก็บ */ } }, []);
  const set = useCallback((v: boolean) => { setOn(v); try { localStorage.setItem(ATTACH_KEY, v ? "1" : "0"); } catch { /* ignore */ } }, []);
  return [on, set];
}

/* ───────────── รูปจริง ───────────── */

/** รูปจริง + ชื่อสลัก · ยังไม่ได้ตั้งตำแหน่ง = รูปสินค้าเฉย ๆ + ป้าย (ส่ง bare = ไม่มีป้าย) */
export function EngraveLookImage({ look, text, type, position, colorId, font, className, onImageLoad, bare }: {
  look: EngraveLook; text: string; type: string | null | undefined; position: string | null | undefined;
  colorId?: string | null; font?: string | null; className?: string; onImageLoad?: () => void; bare?: boolean;
}) {
  const t = useT();
  const snap = engraveLookSnap(look, { type, position, colorId });
  const color = engraveLookColor(look, colorId);
  if (snap) {
    return (
      <PersonalizePreviewImage snap={snap} text={text.trim() || "YOUR NAME"} style={engraveStyleOf(type)} className={className} onImageLoad={onImageLoad}
        imageUrl={r2ImageUrl(snap.imageKey, 900) ?? ""} fontFamily={stampFontFamily(font)} />
    );
  }
  const key = color?.images[0] ?? look.fallbackImageKey;
  return (
    <div className={`relative overflow-hidden rounded-lg bg-slate-100 ${className ?? ""}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {key ? <img src={r2ImageUrl(key, 900) ?? ""} alt="" className="block h-auto w-full opacity-80" onLoad={onImageLoad} /> : <div className="flex aspect-square items-center justify-center text-slate-400"><Icon name="photo" className="h-8 w-8" /></div>}
      {!bare && (
        <span className="absolute inset-x-2 bottom-2 rounded-md bg-amber-50/95 px-2 py-1 text-center text-[11px] text-amber-800">
          {look.config && engraveLookReady(look) ? t("ตำแหน่งนี้ปิดอยู่ในค่าตั้ง", "This position is turned off") : t("ยังไม่ได้ตั้งตำแหน่งสลักบนรูป", "Engraving position not set yet")}
        </span>
      )}
    </div>
  );
}

/** รูปในกล่อง (รูปสินค้า + ชั้นตัวอักษร) → canvas · กว้างสุด maxW px */
async function boxToCanvas(box: HTMLElement, maxW = 1600): Promise<HTMLCanvasElement> {
  const img = box.querySelector("img");
  if (!img) throw new Error(tr("ยังไม่มีรูป", "No image yet"));
  const svg = box.querySelector("svg");
  const src = img.getAttribute("src") ?? "";
  const blobUrl = URL.createObjectURL(await fetchR2Blob(src));
  const load = (u: string) => new Promise<HTMLImageElement>((ok, bad) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => bad(new Error(tr("โหลดรูปไม่ได้", "Could not load the image"))); im.src = u; });
  try {
    const photo = await load(blobUrl);
    const dispW = img.clientWidth || photo.naturalWidth;
    const dispH = img.clientHeight || photo.naturalHeight;
    const scale = Math.min(maxW / dispW, Math.max(1, photo.naturalWidth / dispW));
    const W = Math.round(dispW * scale), H = Math.round(dispH * scale);
    const c = document.createElement("canvas");
    c.width = W; c.height = H;
    const ctx = c.getContext("2d");
    if (!ctx) throw new Error(tr("เบราว์เซอร์นี้ทำรูปไม่ได้", "This browser cannot make images"));
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, W, H);
    ctx.drawImage(photo, 0, 0, W, H);
    if (svg) {
      const svgUrl = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: "image/svg+xml" }));
      try { ctx.drawImage(await load(svgUrl), 0, 0, W, H); } finally { URL.revokeObjectURL(svgUrl); }
    }
    return c;
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
}
const canvasToBlob = (c: HTMLCanvasElement, type: "image/jpeg" | "image/png") =>
  new Promise<Blob>((ok, bad) => c.toBlob((b) => (b ? ok(b) : bad(new Error(tr("ทำรูปไม่สำเร็จ", "Could not make the image")))), type, 0.92));
/** รูปในกล่อง → ไฟล์รูป (รูปสินค้า + ชั้นตัวอักษร) · กว้างสุด 1600px */
async function boxToBlob(box: HTMLElement, type: "image/jpeg" | "image/png"): Promise<Blob> {
  return canvasToBlob(await boxToCanvas(box), type);
}

/** รูป 1 ช่องในแผ่นตัวอย่าง: กล่องที่มี EngraveLookImage + ป้ายใต้รูป */
export type EngraveSheetTile = { box: HTMLElement; label: string };
/** หัวแผ่น (ข้อเสนอ 2 หน้าทำตัวอย่างให้ลูกค้า): โลโก้แบรนด์ + ชื่อ + บรรทัดรอง (วันที่) + หมายเหตุท้ายแผ่น */
export type EngraveSheetHeader = { title: string; sub?: string; logoKey?: string | null; color?: string | null; note?: string };
/** แถบรายละเอียดเหนือรูป (โชว์แม้ปิดหัวแผ่น) เช่น main = ข้อความที่สลัก · sub = จำนวนตัวอักษร · ฟอนต์ · ตำแหน่ง */
export type EngraveSheetDetail = { main: string; sub?: string };

/**
 * แผ่นตัวอย่างหลายรูป → ไฟล์รูปเดียว (หัวแผ่น + รูปเรียงตาราง + ป้ายใต้รูป) — ส่งลูกค้าในแชตทีเดียว
 * ใช้ที่ /order-ops/customer-preview (เทียบหลายสี × ทั้ง 3 แบบ) · รูปแต่ละช่องทำแบบเดียวกับปุ่มบันทึกรูปเดี่ยว (boxToCanvas)
 */
export async function engraveSheetToBlob(tiles: EngraveSheetTile[], opts: { cols: number; header?: EngraveSheetHeader | null; detail?: EngraveSheetDetail | null; type: "image/jpeg" | "image/png" }): Promise<Blob> {
  if (!tiles.length) throw new Error(tr("ยังไม่มีรูป", "No image yet"));
  const cols = Math.max(1, Math.min(opts.cols, tiles.length));
  const tileW = cols >= 3 ? 560 : cols === 2 ? 760 : 1100;
  const shots = await Promise.all(tiles.map((x) => boxToCanvas(x.box, tileW)));
  const pad = 36, gap = 24, labelH = 46;
  const hs = shots.map((c) => Math.round(c.height * (tileW / c.width)));
  const rows = Math.ceil(tiles.length / cols);
  const rowH = Array.from({ length: rows }, (_, r) => Math.max(...hs.slice(r * cols, r * cols + cols)));
  const head = opts.header ?? null;
  const headH = head ? 116 : 0;
  const detail = opts.detail?.main ? opts.detail : null;
  const detailH = detail ? (detail.sub ? 104 : 70) + 20 : 0;
  const noteH = head?.note ? 54 : 0;
  const W = pad * 2 + cols * tileW + (cols - 1) * gap;
  const H = pad + headH + detailH + rowH.reduce((a, h) => a + h + labelH, 0) + (rows - 1) * gap + noteH + pad;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error(tr("เบราว์เซอร์นี้ทำรูปไม่ได้", "This browser cannot make images"));
  const fam = (typeof document !== "undefined" && getComputedStyle(document.body).fontFamily) || "sans-serif";
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, W, H);
  let y = pad;
  if (head) {
    let x = pad;
    const logoUrl = head.logoKey ? r2ImageUrl(head.logoKey, 400) : null;
    if (logoUrl) {
      try {
        const u = URL.createObjectURL(await fetchR2Blob(logoUrl));
        try {
          const im = await new Promise<HTMLImageElement>((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error("logo")); i.src = u; });
          const k = Math.min(72 / im.naturalHeight, 240 / im.naturalWidth);
          const lw = Math.round(im.naturalWidth * k), lh = Math.round(im.naturalHeight * k);
          ctx.drawImage(im, x, y + 40 - lh / 2, lw, lh);
          x += lw + 20;
        } finally { URL.revokeObjectURL(u); }
      } catch { /* ไม่มีโลโก้ = ชื่ออย่างเดียว */ }
    }
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#0f172a";
    ctx.font = `600 34px ${fam}`;
    ctx.textAlign = "left";
    ctx.fillText(head.title, x, y + 40, W - x - pad - 260);
    if (head.sub) {
      ctx.fillStyle = "#64748b";
      ctx.font = `400 24px ${fam}`;
      ctx.textAlign = "right";
      ctx.fillText(head.sub, W - pad, y + 40);
    }
    ctx.fillStyle = head.color || "#e2e8f0";
    ctx.fillRect(pad, y + 92, W - pad * 2, 4);
    y += headH;
  }
  if (detail) {
    const boxH = detailH - 20;
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(pad, y, W - pad * 2, boxH);
    ctx.strokeStyle = "#e2e8f0";
    ctx.lineWidth = 2;
    ctx.strokeRect(pad + 1, y + 1, W - pad * 2 - 2, boxH - 2);
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.fillStyle = "#0f172a";
    ctx.font = `600 32px ${fam}`;
    ctx.fillText(detail.main, pad + 24, y + 38, W - pad * 2 - 48);
    if (detail.sub) {
      ctx.fillStyle = "#475569";
      ctx.font = `400 24px ${fam}`;
      ctx.fillText(detail.sub, pad + 24, y + 78, W - pad * 2 - 48);
    }
    y += detailH;
  }
  ctx.textBaseline = "middle";
  ctx.textAlign = "center";
  for (let r = 0; r < rows; r++) {
    for (let k = 0; k < cols; k++) {
      const i = r * cols + k;
      if (i >= tiles.length) break;
      const x = pad + k * (tileW + gap);
      ctx.drawImage(shots[i], x, y, tileW, hs[i]);
      ctx.fillStyle = "#334155";
      ctx.font = `500 24px ${fam}`;
      ctx.fillText(tiles[i].label, x + tileW / 2, y + rowH[r] + labelH / 2, tileW);
    }
    y += rowH[r] + labelH + gap;
  }
  if (head?.note) {
    ctx.fillStyle = "#94a3b8";
    ctx.font = `400 20px ${fam}`;
    ctx.fillText(head.note, W / 2, y - gap + noteH / 2, W - pad * 2);
  }
  return canvasToBlob(c, opts.type);
}

/** ปุ่ม บันทึกรูป JPG + คัดลอกรูป (ส่งลูกค้ายืนยันทาง LINE/แชท) — ข้อเสนอ 5 */
/** getBlob = ทำรูปเอง (เช่น แผ่นหลายรูป engraveSheetToBlob) แทนรูปเดียวในกล่อง · onDone = หลังบันทึก/คัดลอกสำเร็จ */
export function EngraveLookImageActions({ getBox, getBlob, fileName, onDone }: {
  getBox?: () => HTMLElement | null; getBlob?: (type: "image/jpeg" | "image/png") => Promise<Blob>; fileName: string; onDone?: (kind: "save" | "copy") => void;
}) {
  const t = useT();
  const toast = useToast();
  const [busy, setBusy] = useState<"" | "save" | "copy">("");
  const run = async (kind: "save" | "copy") => {
    const box = getBlob ? null : getBox?.() ?? null;
    if (!getBlob && !box) return;
    const make = (type: "image/jpeg" | "image/png") => (getBlob ? getBlob(type) : boxToBlob(box as HTMLElement, type));
    setBusy(kind);
    try {
      if (kind === "save") { downloadBlob(await make("image/jpeg"), imageFileName(fileName)); toast.success(t("บันทึกรูปแล้ว", "Image saved")); }
      else { await copyBlobToClipboard(make("image/png")); toast.success(t("คัดลอกรูปแล้ว — วางในแชทลูกค้าได้เลย", "Image copied — paste it into the chat")); }
      onDone?.(kind);
    } catch (e) { toast.error((e as Error).message || t("ทำรูปไม่สำเร็จ", "Could not make the image")); }
    finally { setBusy(""); }
  };
  const btn = "inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50";
  return (
    <>
      <button type="button" onClick={() => void run("save")} disabled={!!busy} className={btn}><Icon name="download" className="h-4 w-4" />{busy === "save" ? t("กำลังทำรูป…", "Making…") : t("บันทึกรูป", "Save image")}</button>
      <button type="button" onClick={() => void run("copy")} disabled={!!busy} className={btn} title={t("คัดลอกรูปไปวางในแชทลูกค้า", "Copy the image to paste into a chat")}><Icon name="copy" className="h-4 w-4" />{busy === "copy" ? t("กำลังคัดลอก…", "Copying…") : t("คัดลอกรูป", "Copy image")}</button>
    </>
  );
}

const typeLabel = (x: string) => tr(x, ENGRAVE_TYPE_EN[x as EngraveType] ?? x);
const posLabel = (x: string) => tr(x, ENGRAVE_POSITION_EN[x as EngravePosition] ?? x);
const chip = (on: boolean) => `rounded-md border px-2.5 py-1 text-xs ${on ? "border-sky-400 bg-sky-50 text-sky-700" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"}`;

/* ───────────── ป๊อปดูของจริง ───────────── */

/** โหลดข้อมูลรูปไม่สำเร็จ (เน็ต/เซิร์ฟเวอร์) — ต่างจาก "ไม่พบสินค้า" */
function LoadFailed({ onRetry }: { onRetry: () => void }) {
  const t = useT();
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-lg bg-rose-50 p-6 text-sm text-rose-700">
      <span>{t("โหลดรูปไม่สำเร็จ ลองใหม่อีกครั้ง", "Couldn't load the image — try again")}</span>
      <button type="button" onClick={onRetry} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 text-sm text-rose-700 hover:bg-rose-100"><Icon name="refresh" className="h-4 w-4" />{t("ลองใหม่", "Retry")}</button>
    </div>
  );
}

export function EngraveLookModal({ open, onClose, sku, text, type, position, font, onChange, onSetup }: {
  open: boolean; onClose: () => void;
  /** SKU ในคำสั่ง (หรือรหัสรุ่น) */
  sku: string | null | undefined;
  text: string; type: string; position: string; font?: string | null;
  /** เปลี่ยนรูปแบบ/ตำแหน่งในป๊อป → ส่งกลับฟอร์ม (ไม่ส่ง = ดูอย่างเดียว) */
  onChange?: (patch: { engrave_type?: string; engrave_position?: string }) => void;
  /** ปุ่ม "ปรับตำแหน่งบนรูป" (ไม่ส่ง = ไม่มีปุ่ม) */
  onSetup?: () => void;
}) {
  const t = useT();
  const ref = (sku ?? "").trim();
  const { looks, failed } = useEngraveLooks(open && ref ? [ref] : []);
  const look = ref ? looks[ref] : null;
  const [colorId, setColorId] = useState<string | null>(null);
  const [localType, setLocalType] = useState(type);
  const [localPos, setLocalPos] = useState(position);
  useEffect(() => { setLocalType(type); }, [type]);
  useEffect(() => { setLocalPos(position); }, [position]);
  const boxRef = useRef<HTMLDivElement>(null);
  const pickType = (x: string) => { setLocalType(x); onChange?.({ engrave_type: x }); };
  const pickPos = (x: string) => { setLocalPos(x); onChange?.({ engrave_position: x }); };
  const ready = engraveLookReady(look);
  const color = look ? engraveLookColor(look, colorId) : null;

  return (
    <ERPModal open={open} onClose={onClose} title={t("ดูของจริง · สลักชื่อ", "Real look · Engraving")} size="lg" defaultExpanded={false} storageKey="engrave-look" zIndex={70}
      footer={
        <div className="flex w-full flex-wrap items-center gap-2">
          {onSetup && look && <button type="button" onClick={onSetup} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50"><Icon name="settings" className="h-4 w-4" />{t("ปรับตำแหน่งบนรูป", "Adjust position")}</button>}
          <span className="flex-1" />
          {look && ready && <EngraveLookImageActions getBox={() => boxRef.current} fileName={`สลัก_${text.trim() || look.parent.code}_${color?.label ?? ""}`} />}
          <button type="button" onClick={onClose} className="h-9 rounded-lg border border-slate-200 px-3 text-sm">{t("ปิด", "Close")}</button>
        </div>
      }>
      {!ref ? (
        <p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-600">{t("ใบนี้ยังไม่มี SKU สินค้า — เลือกสินค้าก่อนถึงจะดูของจริงได้", "This job has no product SKU yet — pick the product first")}</p>
      ) : look === undefined && failed(ref) ? (
        <LoadFailed onRetry={() => void fetchLooks([ref], true)} />
      ) : look === undefined ? (
        <div className="flex h-64 items-center justify-center text-sm text-slate-400">{t("กำลังโหลดรูป…", "Loading image…")}</div>
      ) : !look ? (
        <p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-600">{t(`ไม่พบสินค้า ${ref} ในระบบ — เช็กรหัส SKU`, `Product ${ref} was not found — check the SKU`)}</p>
      ) : (
        <div className="grid gap-4 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <div ref={boxRef}>
            <EngraveLookImage look={look} text={text} type={localType} position={localPos} colorId={color?.id} font={font} className="w-full" bare={!ready} />
            {!ready && (
              <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                <Icon name="alert-triangle" className="h-4 w-4" />
                <span className="flex-1">{t(`รุ่น ${look.parent.code} ยังไม่ได้ตั้งตำแหน่งสลักบนรูป`, `Model ${look.parent.code} has no engraving position yet`)}</span>
                {onSetup && <button type="button" onClick={onSetup} className="rounded-md bg-amber-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-amber-700">{t("ตั้งตอนนี้", "Set it now")}</button>}
              </div>
            )}
          </div>
          <div className="space-y-3 text-sm">
            <div>
              <div className="text-xs text-slate-500">{t("ชื่อที่สลัก", "Engraving text")}</div>
              <div className="text-lg font-semibold tracking-wide text-slate-900" style={{ fontFamily: stampFontFamily(font) }}>{text.trim() || <span className="text-sm font-normal text-slate-400">{t("ยังไม่มีชื่อ (โชว์ YOUR NAME)", "No name yet (showing YOUR NAME)")}</span>}</div>
              <div className="text-[11px] text-slate-400">{look.parent.code}{look.parent.name ? ` · ${look.parent.name}` : ""}{font ? ` · ${t("ฟอนต์", "Font")} ${font}` : ""}</div>
            </div>
            {look.colors.length > 1 && (
              <div>
                <div className="mb-1 text-xs text-slate-500">{t("สี", "Colour")}</div>
                <div className="flex flex-wrap gap-1.5">
                  {look.colors.map((c) => (
                    <button key={c.id} type="button" onClick={() => setColorId(c.id)} className={`${chip(color?.id === c.id)} inline-flex items-center gap-1.5`}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {c.images[0] && <img src={r2ImageUrl(c.images[0], 80) ?? ""} alt="" className="h-5 w-5 rounded-full object-cover" />}
                      {c.label}{c.id === look.childId && <span className="text-[10px] text-slate-400">{t("(ที่สั่ง)", "(ordered)")}</span>}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div>
              <div className="mb-1 text-xs text-slate-500">{t("รูปแบบ", "Style")}</div>
              <div className="flex flex-wrap gap-1">{ENGRAVE_TYPES.map((x) => <button key={x} type="button" onClick={() => pickType(x)} className={chip(localType === x)}>{typeLabel(x)}</button>)}</div>
            </div>
            <div>
              <div className="mb-1 text-xs text-slate-500">{t("ตำแหน่ง", "Position")}</div>
              <div className="flex flex-wrap gap-1">{engravePositionsFor(engraveLookReady(look) ? look.config : null, localPos).map((x) => {
                const off = engraveLookReady(look) && engravePositionOff(look.config, x);
                const icon = ENGRAVE_POSITION_ICON[x];
                return <button key={x} type="button" onClick={() => pickPos(x)} className={chip(localPos === x)} title={off ? t("ตำแหน่งนี้ปิดอยู่ในค่าตั้ง", "This position is turned off") : undefined}>{icon && <Icon name={icon} className="mr-1 inline h-3.5 w-3.5" />}{posLabel(x)}{off ? " ·" : ""}</button>;
              })}</div>
            </div>
            {onChange && <p className="text-[11px] text-slate-400">{t("เปลี่ยนรูปแบบ/ตำแหน่งที่นี่ = เปลี่ยนในคำสั่งด้วย (กดบันทึกคำสั่งตามปกติ)", "Changing style/position here also changes the job (save the job as usual)")}</p>}
            {ready && <p className="text-[11px] text-slate-400">{t("ภาพจำลองจากรูปสินค้า — สีและเงาของจริงอาจต่างเล็กน้อย", "A simulation on the product photo — real colour and shading may differ slightly")}</p>}
          </div>
        </div>
      )}
    </ERPModal>
  );
}

/* ───────────── ป๊อปตั้งค่าสลักชื่อ ───────────── */

export type EngraveSetupTab = "pos" | "machine";

/** แผงตั้งตำแหน่งบนรูปของรุ่นหนึ่ง (แผงปั๊มชื่อของเว็บร้าน · ค่าชุดเดียวกัน) */
function PositionPanel({ look, sample, type, position, onDirty, saveRef }: {
  look: EngraveLook; sample: string; type: string; position: string;
  onDirty: (dirty: boolean) => void;
  saveRef: React.MutableRefObject<(() => Promise<void>) | null>;
}) {
  const t = useT();
  const toast = useToast();
  // รุ่นที่ยังไม่เคยตั้งค่า: รูปค่าหลักเริ่มที่รูปสีแรก (ไม่ใช่รูปโปรโมตแรกของสินค้า) — ตำแหน่งที่วางจะตรงกับรูปสีจริง · รุ่นที่ตั้งแล้วไม่แตะ
  const firstColorImage = look.colors.find((c) => c.images[0])?.images[0] ?? null;
  const initial = useMemo(() => {
    const base = normalizePersonalize(look.config ?? DEFAULT_PERSONALIZE);
    return !look.config && !base.imageKey && firstColorImage ? { ...base, imageKey: firstColorImage } : base;
  }, [look.config, firstColorImage]);
  const [draft, setDraft] = useState<PersonalizeConfig>(initial);
  useEffect(() => { setDraft(initial); }, [initial]);
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  useEffect(() => { onDirty(dirty); }, [dirty, onDirty]);

  const post = useCallback(async (cfg: PersonalizeConfig | null) => {
    const res = await apiFetch("/api/parent-web-listings", { method: "POST", body: JSON.stringify({ parentId: look.parent.id, shopId: look.shop?.id, patch: { webPersonalize: cfg } }) });
    const j = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) throw new Error(j.error || tr("บันทึกไม่สำเร็จ", "Save failed"));
  }, [look.parent.id, look.shop?.id]);

  saveRef.current = async () => {
    const before = look.config;
    try {
      await post(draft);
      invalidateEngraveLooks(look.parent.id);
      toast.undo(t("บันทึกตำแหน่งสลักแล้ว", "Engraving position saved"), async () => {
        try { await post(before); invalidateEngraveLooks(look.parent.id); toast.success(t("ย้อนค่าตำแหน่งแล้ว", "Position reverted")); }
        catch (e) { toast.error((e as Error).message); }
      });
    } catch (e) { toast.error((e as Error).message); throw e; }
  };

  const colors = look.colors.map((c) => ({ id: c.id, label: c.label, imageKey: c.images[0] ?? null, images: c.images }));
  const info = t(
    `ค่าชุดเดียวกับปั๊มชื่อบนเว็บร้าน ${look.shop?.name ?? ""} — ลากชื่อบนรูปเพื่อวาง · ปิดสวิตช์ในแผงขวา = ใช้ดูในงานพิเศษเท่านั้น ลูกค้าบนเว็บไม่เห็น`,
    `Same settings as name stamping on the ${look.shop?.name ?? ""} web shop — drag the name on the photo · switch off in the right panel = internal preview only, web customers don't see it`,
  );
  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div className="flex shrink-0 items-center gap-2 rounded-lg bg-slate-50 px-3 py-1.5 text-xs text-slate-600" title={info}>
        <Icon name="info-circle" className="h-4 w-4 shrink-0 text-slate-400" />
        <span className="min-w-0 flex-1 truncate">{info}</span>
      </div>
      <div className="min-h-0 flex-1">
        <PersonalizeEditor value={draft} onChange={setDraft} imageOptions={look.imageOptions} fallbackImageKey={look.fallbackImageKey} colors={colors}
          alwaysEdit fill enabledLabel={t("ให้ลูกค้าปั๊มบนเว็บด้วย", "Let web customers stamp too")}
          initialSample={sample} initialStyle={engraveStyleOf(type)} initialPosition={engravePosOf(position)}
          panelTop={
            // ปุ่มบันทึกบนแผงขวา (เจ้าของหาปุ่มมุมขวาล่างไม่เจอ · 2026-12-13) — Ctrl+S อยู่ที่ปุ่มท้ายป๊อปตัวเดียว ตัวนี้ไม่จับแป้นซ้ำ
            <span className="inline-flex items-center gap-1.5">
              <SaveButton onSave={() => saveRef.current?.()} disabled={!dirty} size="sm" shortcut={false} title={t("บันทึก (Ctrl+S)", "Save (Ctrl+S)")} />
              {dirty && <span className="inline-flex items-center gap-1 text-[11px] text-orange-600"><span className="h-1.5 w-1.5 rounded-full bg-orange-500" />{t("ยังไม่บันทึก", "Unsaved")}</span>}
            </span>
          } />
      </div>
    </div>
  );
}

export function EngraveSetupModal({ open, onClose, sku, initialTab = "pos", machine, sample = "", type = "พิมพ์จม", position = "มุมขวา" }: {
  open: boolean; onClose: () => void;
  /** SKU ในคำสั่ง หรือรหัสรุ่น — ไม่ส่ง = ไม่มีแท็บตำแหน่ง */
  sku?: string | null;
  initialTab?: EngraveSetupTab;
  /** แท็บ "เครื่องสลัก" (ตัวพิเศษ · ฟอนต์ · รหัสท้าย SKU) — ไม่ส่ง = ไม่มีแท็บ */
  machine?: ReactNode;
  sample?: string; type?: string; position?: string;
}) {
  const t = useT();
  const canEdit = usePermission("products.edit");
  const ref = (sku ?? "").trim();
  const { looks, failed } = useEngraveLooks(open && ref ? [ref] : []);
  const look = ref ? looks[ref] : null;
  const [tab, setTab] = useState<EngraveSetupTab>(initialTab);
  useEffect(() => { if (open) setTab(ref ? initialTab : "machine"); }, [open, initialTab, ref]);
  const [dirty, setDirty] = useState(false);
  const saveRef = useRef<(() => Promise<void>) | null>(null);
  const hasPos = !!ref;
  const items = [
    ...(hasPos ? [{ key: "pos", label: look ? t(`ตำแหน่งบนรูป · ${look.parent.code}`, `Position on photo · ${look.parent.code}`) : t("ตำแหน่งบนรูป", "Position on photo"), icon: "i:photo", dirty }] : []),
    ...(machine ? [{ key: "machine", label: t("เครื่องสลัก", "Engraving machine"), icon: "i:settings" }] : []),
  ];

  let body: ReactNode = null;
  if (tab === "machine" || !hasPos) body = machine ?? null;
  else if (!canEdit) body = <p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-600">{t("ตั้งตำแหน่งบนรูปต้องมีสิทธิ์แก้สินค้า (products.edit) — ขอหัวหน้าหรือแอดมิน", "Setting the position needs product edit rights (products.edit) — ask a lead or admin")}</p>;
  else if (look === undefined && failed(ref)) body = <LoadFailed onRetry={() => void fetchLooks([ref], true)} />;
  else if (look === undefined) body = <div className="flex h-48 items-center justify-center text-sm text-slate-400">{t("กำลังโหลด…", "Loading…")}</div>;
  else if (!look) body = <p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-600">{t(`ไม่พบสินค้า ${ref} ในระบบ`, `Product ${ref} was not found`)}</p>;
  else if (!look.shop) body = <p className="rounded-lg bg-amber-50 p-4 text-sm text-amber-800">{t(`รุ่น ${look.parent.code} ยังไม่ได้เพิ่มในร้านเว็บ — เพิ่มที่หน้าสินค้า แท็บ เว็บไซต์ ก่อน (ปิดขายไว้ได้) แล้วกลับมาตั้งตำแหน่ง`, `Model ${look.parent.code} is not in any web shop yet — add it on the product's Website tab first (it can stay hidden), then come back`)}</p>;
  else body = <PositionPanel key={look.parent.id} look={look} sample={sample} type={type} position={position} onDirty={setDirty} saveRef={saveRef} />;

  const showSave = tab === "pos" && hasPos && canEdit && !!look?.shop;
  const panelBody = tab === "pos" && hasPos && canEdit && !!look?.shop;
  // เต็มจอชิดขอบทุกครั้ง (เจ้าของเลือก 2026-12-13) · กดย่อ = จำต่อคน · key v2 = ค่าย่อที่จำไว้ก่อนหน้านี้ไม่ใช้ (เปิดเต็มจอใหม่ครั้งแรก)
  return (
    <ERPModal open={open} onClose={onClose} title={t("ตั้งค่าสลักชื่อ", "Engraving settings")} size="xl" storageKey="engrave-setup-v2" defaultExpanded fullBleed bodyFlush zIndex={75} hasUnsavedChanges={dirty}
      footer={
        <div className="flex w-full items-center gap-2">
          <span className="flex-1" />
          <button type="button" onClick={onClose} className="h-9 rounded-lg border border-slate-200 px-3 text-sm">{t("ปิด", "Close")}</button>
          {showSave && <SaveButton onSave={() => saveRef.current?.()} disabled={!dirty} />}
        </div>
      }>
      {items.length > 1 && <div className="shrink-0 px-4 pt-2"><ScrollTabs items={items} activeKey={tab} onChange={(k) => setTab(k as EngraveSetupTab)} ariaLabel={t("ตั้งค่าสลักชื่อ", "Engraving settings")} /></div>}
      <div className={panelBody ? "min-h-0 flex-1 px-4 pb-3 pt-2" : "min-h-0 flex-1 overflow-y-auto px-6 py-5"}>{body}</div>
    </ERPModal>
  );
}

/* ───────────── ชี้ชื่อสลักในตาราง → รูปจริง (ข้อเสนอ 6) ───────────── */

export function EngraveLookHover({ sku, text, type, position, font, children }: {
  sku: string | null | undefined; text: string; type: string | null | undefined; position: string | null | undefined; font?: string | null; children: ReactNode;
}) {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const timer = useRef<number | null>(null);
  const ref = (sku ?? "").trim();
  const { looks } = useEngraveLooks(at && ref ? [ref] : []);
  const look = ref ? looks[ref] : null;
  const enter = (e: React.MouseEvent) => {
    if (!ref || window.matchMedia?.("(hover: none)").matches) return;
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setAt({ x: r.left, y: r.bottom }), Math.max(150, readHoverDelay()));
  };
  const leave = () => { if (timer.current) window.clearTimeout(timer.current); timer.current = null; setAt(null); };
  useEffect(() => () => { if (timer.current) window.clearTimeout(timer.current); }, []);
  const W = 280;
  const pos = at ? { left: Math.max(8, Math.min(at.x, window.innerWidth - W - 8)), top: at.y + 6 + W > window.innerHeight ? Math.max(8, at.y - W - 40) : at.y + 6 } : null;
  return (
    <span onMouseEnter={enter} onMouseLeave={leave} className="inline-flex">
      {children}
      {pos && look && engraveLookReady(look) && typeof document !== "undefined" && createPortal(
        <div className="pointer-events-none fixed z-[200] rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl" style={{ left: pos.left, top: pos.top, width: W }}>
          <EngraveLookImage look={look} text={text} type={type} position={position} font={font} className="w-full" />
        </div>,
        document.body,
      )}
    </span>
  );
}
