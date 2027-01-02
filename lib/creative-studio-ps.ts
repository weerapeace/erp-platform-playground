// ============================================================
// 🎨 Creative Studio รอบ 4 — ส่งแบบร่างไป Photoshop (แผง CEP "ISG Studio") — กติกาบริสุทธิ์ (มีเทสต์)
//   คิว = ตาราง studio_ps_jobs (1 แถว = 1 ขนาด ต่อการส่ง 1 ครั้ง · doc_snapshot = สำเนาตอนกดส่ง)
//   แผงขอ "สเปกเลเยอร์" (buildPsSpec) = ทุกอย่างเป็นพิกเซลแล้ว → แผงสร้างเลเยอร์ตามนี้อย่างเดียว ไม่ต้องรู้หน่วยของตัวออกแบบ
//   ลำดับเลเยอร์ = ลำดับชิ้นในแบบร่าง (ตัวแรกอยู่ล่างสุด)
// ============================================================
import { PT_MM, elSrc, findCardFont, type CardDoc, type CardEl } from "@/lib/gift-card-design";
import { r2ImageUrl } from "@/lib/r2-image";
import type { StudioSize } from "@/lib/creative-studio";
import { PLACEHOLDER_LABELS, studioScale } from "@/lib/creative-studio-drafts";
import type { Tone } from "@/lib/tone";
import { swatchNames, toneStops, type PsPalette } from "@/lib/creative-studio-palette";
import { tr } from "@/lib/lang";

export const STUDIO_PS_TABLE = "studio_ps_jobs";
/** ชื่อแผงในหน้าเชื่อมบัญชีโปรแกรม (lib/desktop-link DESKTOP_APPS) */
export const PS_PANEL_APP = "ISG Studio";
/** ส่งได้ครั้งละไม่เกิน (= จำนวนขนาดสูงสุดของแบบร่าง) */
export const PS_SEND_MAX = 6;
/** ฟอนต์สำรองเมื่อเครื่องไม่มีฟอนต์ที่แบบร่างใช้ (ข้อ 5) */
export const PS_FALLBACK_FONT = "Kanit";
/** แผงรับงานไปแล้วเงียบเกินนี้ (นาที) = ถือว่าค้าง ให้เครื่องอื่นรับต่อ/ส่งใหม่ได้ */
export const PS_STALE_MIN = 20;
/** ป้ายในคลังรูปของ PNG งานจบ (ข้อ 4) */
export const PS_FINAL_TAG = "Studio final";

export type PsJobStatus = "queued" | "building" | "done" | "failed" | "cancelled";
export const PS_JOB_STATUSES: { key: PsJobStatus; th: string; en: string; tone: Tone }[] = [
  { key: "queued", th: "รอเปิดในคอม", en: "Waiting for Photoshop", tone: "neutral" },
  { key: "building", th: "กำลังทำใน Photoshop", en: "In progress", tone: "info" },
  { key: "done", th: "สร้าง PSD แล้ว", en: "PSD ready", tone: "success" },
  { key: "failed", th: "ไม่สำเร็จ", en: "Failed", tone: "danger" },
  { key: "cancelled", th: "ยกเลิกแล้ว", en: "Cancelled", tone: "neutral" },
];
export const isPsJobStatus = (v: unknown): v is PsJobStatus => PS_JOB_STATUSES.some((s) => s.key === v);
export const psJobStatusInfo = (s: string) => PS_JOB_STATUSES.find((x) => x.key === s) ?? PS_JOB_STATUSES[0];

export type PsJob = {
  id: string; draft_id: string; project_id: string | null; version_no: number;
  size_key: string; size: StudioSize; status: PsJobStatus;
  requested_by: string | null; requested_by_name: string | null;
  claimed_by: string | null; claimed_by_name: string | null; claimed_at: string | null; machine: string | null;
  psd_file_id: string | null; psd_link: string | null; psd_bytes: number | null;
  png_asset_id: string | null; png_url: string | null; png_at: string | null;
  fonts_missing: string[]; error: string | null;
  project_name?: string | null; draft_name?: string | null;
  created_at: string; updated_at: string; deleted_at: string | null;
};

export type PsAction = "claim" | "done" | "fail" | "cancel" | "requeue" | "png" | "restore";

/**
 * เปลี่ยนสถานะคิวได้ไหม — กันกดซ้ำ/ทับกัน
 *   claim: รอ → กำลังทำ (หรือรับต่องานที่ค้างเกิน PS_STALE_MIN)  · done/fail: เฉพาะงานที่กำลังทำ
 *   cancel: เฉพาะงานที่ยังไม่เสร็จ · requeue: ส่งงานที่ไม่สำเร็จ/ยกเลิกเข้าคิวใหม่ · done ซ้ำ = อัป PSD ใหม่ทับลิงก์ (ไฟล์เก่ายังอยู่ใน Drive)
 */
export function canPsAction(status: PsJobStatus, action: PsAction, opts: { staleBuilding?: boolean } = {}): { ok: true; to: PsJobStatus } | { ok: false; error: string } {
  switch (action) {
    case "claim":
      if (status === "queued" || (status === "building" && opts.staleBuilding)) return { ok: true, to: "building" };
      return { ok: false, error: status === "building" ? tr("มีเครื่องอื่นกำลังทำงานนี้อยู่", "Another computer is working on this job") : tr("งานนี้ไม่ได้รออยู่ในคิวแล้ว", "This job is no longer waiting in the queue") };
    case "done":
      if (status === "building" || status === "done") return { ok: true, to: "done" };
      return { ok: false, error: tr("งานนี้ยังไม่ได้เปิดใน Photoshop", "This job has not been opened in Photoshop yet") };
    case "fail":
      if (status === "building" || status === "queued") return { ok: true, to: "failed" };
      return { ok: false, error: tr("งานนี้จบไปแล้ว", "This job is already finished") };
    case "cancel":
      if (status === "queued" || status === "building" || status === "failed") return { ok: true, to: "cancelled" };
      return { ok: false, error: status === "done" ? tr("สร้าง PSD แล้ว — ลบเข้าถังขยะแทน", "The PSD is ready — move it to the trash instead") : tr("ยกเลิกไปแล้ว", "Already cancelled") };
    case "requeue":
      if (status === "failed" || status === "cancelled") return { ok: true, to: "queued" };
      return { ok: false, error: tr("ส่งเข้าคิวใหม่ได้เฉพาะงานที่ไม่สำเร็จหรือยกเลิก", "Only failed or cancelled jobs can be queued again") };
    case "png":
      if (status === "done") return { ok: true, to: "done" };
      return { ok: false, error: tr("บันทึก PSD กลับ ERP ก่อน แล้วค่อยส่ง PNG ให้ตรวจ", "Save the PSD back to the ERP first, then send the PNG for review") };
    case "restore":
      return { ok: true, to: status };
  }
}

/** งานที่แผงรับไปแล้วเงียบนานเกิน = ค้าง */
export function isStaleBuilding(status: string, claimedAt: string | null, now = Date.now()): boolean {
  if (status !== "building" || !claimedAt) return false;
  return now - new Date(claimedAt).getTime() > PS_STALE_MIN * 60_000;
}

/** ชื่อไฟล์ PSD/PNG (ใช้ได้ทั้ง Windows และ Drive) — "<โปรเจกต์> v3 1080x1080" */
export function psFileBase(projectName: string | null | undefined, versionNo: number, size: Pick<StudioSize, "w" | "h" | "label">): string {
  const p = String(projectName ?? "Studio").replace(/[\\/:*?"<>|#%\r\n\t]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60) || "Studio";
  return `${p} v${versionNo} ${size.w}x${size.h}`;
}

export function cleanMachine(v: unknown): string | null {
  const s = typeof v === "string" ? v.replace(/[^\p{L}\p{N} ._-]/gu, "").trim().slice(0, 60) : "";
  return s || null;
}
export function cleanFontList(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return [...new Set(v.map((x) => String(x ?? "").trim().slice(0, 80)).filter(Boolean))].slice(0, 30);
}

// ─── สเปกเลเยอร์ (พิกเซล) ───

type Box = { x: number; y: number; w: number; h: number; rot: number; opacity: number; visible: boolean; name: string };
export type PsFont = { family: string; bold: boolean; italic: boolean };
export type PsLayer =
  | (Box & { t: "text"; text: string; font: PsFont; sizePx: number; color: string; align: "left" | "center" | "right"; valign: "top" | "middle" | "bottom"; leadingPx: number; tracking: number; underline: boolean; fx?: string[] })
  | (Box & { t: "shape"; shape: "rect" | "ellipse"; fill: string | null; stroke: string | null; strokePx: number; radiusPx: number })
  | (Box & { t: "image"; url: string; fit: "contain" | "cover"; flipX: boolean })
  | (Box & { t: "frame"; label: string; fill: string; stroke: string | null; strokePx: number; radiusPx: number });
export type PsSpec = {
  v: 1; name: string; width: number; height: number;
  bg: { color: string; url: string | null; fit: "contain" | "cover" };
  layers: PsLayer[];
  /** ฟอนต์ทั้งหมดที่งานนี้ใช้ — แผงเช็กกับเครื่องก่อนสร้าง (ข้อ 5) */
  fonts: string[];
  fallbackFont: string;
  /** รอบ 12: ชุดสี — Swatches (ชื่อ "<ชุด> · <สี>") · แถบสีกลุ่ม "Palette" มุมงาน · Gradient Map ทับรูป (tone % = ความทึบ · stops มืด→สว่าง) */
  palette?: { name: string; swatches: { hex: string; name: string }[]; bar: boolean; addSwatches: boolean; tone: number | null; stops: string[] } | null;
};

const r1 = (n: number) => Math.round(n * 10) / 10;
const HEX = /^#[0-9a-f]{6}$/i;
const hex = (v: string | undefined | null) => (v && HEX.test(v) ? v.toLowerCase() : null);
/** ฟอนต์อัปโหลด (upload:<id>) → ชื่อ Photoshop จากทะเบียนฟอนต์ (รอบ 5) · ยังไม่ตั้ง = ฟอนต์สำรอง */
const familyOf = (font: string | undefined, psNames: Record<string, string>) => {
  if (!font) return PS_FALLBACK_FONT;
  if (font.startsWith("upload:")) return psNames[font.slice(7)] || PS_FALLBACK_FONT;
  return font;
};

/** ลิงก์รูป (path ภายใน ERP หรือ data:) · ขนาดพอดีชิ้น x2 ไม่เกิน 4000 (ข้อ 6 ไม่เอา = ไม่ดึงไฟล์เต็ม) */
function imageUrl(e: Pick<CardEl, "src" | "vec" | "recolor">, px: number): string | null {
  const w = Math.min(4000, Math.max(200, Math.round(px * 2)));
  return elSrc(e, (key) => r2ImageUrl(key, w));
}

/** กรอบวางรูปจากผังรูปตัวอย่าง = สี่เหลี่ยม + ข้อความ "วางรูปสินค้า" ทับตรงกล่องเดียวกัน */
function isFramePair(a: CardEl, b: CardEl | undefined): b is CardEl {
  if (!b || a.kind !== "shape" || a.shape !== "rect" || b.kind !== "text") return false;
  if (!PLACEHOLDER_LABELS.has((b.text ?? "").trim())) return false;
  const near = (p: number, q: number) => Math.abs(p - q) < 0.02;
  return near(a.x, b.x) && near(a.y, b.y) && near(a.w, b.w) && near(a.h, b.h);
}

/** psNames = { <id ฟอนต์อัปโหลด>: ชื่อ PostScript } จากทะเบียนฟอนต์ (ไม่ส่ง = ฟอนต์อัปโหลดใช้ฟอนต์สำรอง) */
export function buildPsSpec(doc: CardDoc, size: Pick<StudioSize, "w" | "h" | "label">, name: string, psNames: Record<string, string> = {}, palette: PsPalette | null = null): PsSpec {
  const s = studioScale(size);
  const P = (n: number) => r1(n * s);
  const layers: PsLayer[] = [];
  const fonts = new Set<string>();
  const els = doc.els;
  const counts: Record<string, number> = {};
  const nm = (base: string) => { counts[base] = (counts[base] ?? 0) + 1; return counts[base] > 1 ? `${base} ${counts[base]}` : base; };
  for (let i = 0; i < els.length; i++) {
    const e = els[i];
    const box = { x: P(e.x), y: P(e.y), w: P(e.w), h: P(e.h), rot: r1(e.rot || 0), opacity: Math.round((e.opacity ?? 1) * 100), visible: !e.hidden };
    if (isFramePair(e, els[i + 1])) {
      const label = (els[i + 1].text ?? "").trim();
      layers.push({ ...box, t: "frame", name: nm(`กรอบรูป — ${label}`), label, fill: hex(e.fill) ?? "#cbd5e1", stroke: hex(e.stroke), strokePx: P(e.strokeW ?? 0), radiusPx: P(e.radius ?? 0) });
      i++;
      continue;
    }
    if (e.kind === "text" && e.style) {
      const st = e.style;
      const family = familyOf(st.font, psNames);
      fonts.add(family);
      const sizePx = r1(st.size * PT_MM * s);
      const text = (e.text ?? "").slice(0, 2000);
      layers.push({
        ...box, t: "text", name: nm(text.split("\n")[0].trim().slice(0, 40) || "ข้อความ"), text,
        font: { family, bold: !!st.bold, italic: !!st.italic }, sizePx, color: hex(st.color) ?? "#000000",
        align: st.align, valign: st.valign, leadingPx: r1(sizePx * (st.lineHeight || 1.35)),
        // Photoshop tracking = 1/1000 em
        tracking: sizePx > 0 ? Math.round(((st.letterSpacing || 0) * s / sizePx) * 1000) : 0,
        underline: !!st.underline,
        // รอบ 9: เอฟเฟกต์ตัวอักษร → Layer Style ใน Photoshop (ขอบ/เงา/เรือง/ไล่สี/กลับด้าน/โค้ง)
        ...(st.fx?.length ? { fx: st.fx.filter((f) => f !== "grain" && f !== "ghost") } : {}),
      });
    } else if (e.kind === "shape") {
      if (e.shape === "line") {
        const t = Math.max(1, P(e.strokeW ?? 0.6));
        layers.push({ ...box, y: r1(box.y - t / 2), h: t, t: "shape", shape: "rect", name: nm("เส้น"), fill: hex(e.stroke) ?? "#000000", stroke: null, strokePx: 0, radiusPx: 0 });
      } else {
        const fill = hex(e.fill), stroke = hex(e.stroke);
        layers.push({ ...box, t: "shape", shape: e.shape === "ellipse" ? "ellipse" : "rect", name: nm(e.shape === "ellipse" ? "วงรี" : "กล่อง"), fill, stroke, strokePx: stroke ? Math.max(1, P(e.strokeW ?? 0)) : 0, radiusPx: e.shape === "rect" ? P(e.radius ?? 0) : 0 });
      }
    } else if (e.kind === "image") {
      const url = imageUrl(e, box.w);
      if (url) layers.push({ ...box, t: "image", name: nm("รูป"), url, fit: e.fit === "cover" ? "cover" : "contain", flipX: !!e.flipX });
    }
  }
  const bgUrl = doc.bg.image ? imageUrl({ src: doc.bg.image }, size.w) : null;
  return {
    v: 1, name, width: size.w, height: size.h,
    bg: { color: hex(doc.bg.color) ?? "#ffffff", url: bgUrl, fit: doc.bg.fit === "contain" ? "contain" : "cover" },
    layers, fonts: [...fonts].sort(), fallbackFont: PS_FALLBACK_FONT,
    palette: palette ? { name: palette.name, swatches: swatchNames(palette), addSwatches: palette.swatches, bar: palette.bar, tone: palette.tone, stops: toneStops(palette.colors) } : null,
  };
}

/** ฟอนต์ไหนเป็นของชุดตัวออกแบบ (มีลิงก์ Google Fonts ให้ติดตั้ง) */
export function fontInstallHint(family: string): string | null {
  return findCardFont(family) ? `https://fonts.google.com/specimen/${encodeURIComponent(family.replace(/ /g, "+")).replace(/%2B/g, "+")}` : null;
}
