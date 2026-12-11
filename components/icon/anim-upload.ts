"use client";

/**
 * 🎞️ อัปโหลดไอคอนขยับเข้าคลัง (ฝั่งเบราว์เซอร์) — lib/anim-icons · API /api/admin/anim-icons
 *   .json (Lottie) = ตรวจว่าเป็น Lottie จริง แล้วย่อ JSON · .lottie (dotLottie = zip) = แกะเอาแอนิเมชันตัวแรกเป็น .json
 *   .svg = กรองด้วย DOMPurify แล้วตรวจซ้ำ (หลังบ้านตรวจอีกรอบ) · เก็บเป็นโค้ดในตาราง (ไม่มีไฟล์ SVG ให้เปิดตรง)
 *   .webp / .gif / .png (APNG) = ต้องขยับจริง (PNG/WebP นิ่ง = ไม่รับ ให้ใช้ "ไอคอนของฉัน") · ไม่ย่อไฟล์ (ย่อแล้วจะนิ่ง)
 *   ไฟล์ทุกชนิดยกเว้น SVG ส่งผ่าน /api/admin/upload โฟลเดอร์ anim-icons → ลงคลังไฟล์กลาง /master/assets เอง
 */
import { apiFetch } from "@/lib/api";
import { tr } from "@/lib/lang";
import { ANIM_FOLDER, ANIM_MAX_BYTES, checkLottieJson, checkSvgMarkup, type AnimIconKind } from "@/lib/anim-icons";

export type PreparedAnim = { kind: AnimIconKind; file: File | null; svg: string | null; size: number; name: string };

const baseName = (n: string) => n.replace(/\.[a-z0-9]+$/i, "").replace(/[_-]+/g, " ").trim().slice(0, 80) || "icon";

/** ไฟล์ชนิดไหน (ดูนามสกุล + ชนิดที่เบราว์เซอร์บอก) */
export function animKindOf(file: File): AnimIconKind | "dotlottie" | null {
  const n = file.name.toLowerCase();
  if (n.endsWith(".lottie")) return "dotlottie";
  if (n.endsWith(".json") || file.type === "application/json") return "lottie";
  if (n.endsWith(".svg") || file.type === "image/svg+xml") return "svg";
  if (n.endsWith(".webp") || file.type === "image/webp") return "webp";
  if (n.endsWith(".gif") || file.type === "image/gif") return "gif";
  if (n.endsWith(".png") || n.endsWith(".apng") || file.type === "image/png" || file.type === "image/apng") return "apng";
  return null;
}

/** มีชิ้นส่วน (chunk) ชื่อนี้ในไฟล์ไหม — ใช้ดูว่า PNG/WebP ขยับจริง */
function hasChunk(buf: Uint8Array, tag: string, limit = 256 * 1024): boolean {
  const t = [...tag].map((c) => c.charCodeAt(0));
  const end = Math.min(buf.length - 4, limit);
  for (let i = 8; i < end; i++) if (buf[i] === t[0] && buf[i + 1] === t[1] && buf[i + 2] === t[2] && buf[i + 3] === t[3]) return true;
  return false;
}

// ── แกะไฟล์ .lottie (zip) เอาแอนิเมชันตัวแรก ──
async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream("deflate-raw");
  const out = new Blob([data as BlobPart]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(out).arrayBuffer());
}
export async function dotLottieToJson(buf: ArrayBuffer): Promise<string> {
  const u8 = new Uint8Array(buf);
  const dv = new DataView(buf);
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 66000); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error(tr("ไฟล์ .lottie นี้เปิดไม่ได้", "Can't open this .lottie file"));
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const dec = new TextDecoder();
  const entries: { name: string; method: number; size: number; local: number }[] = [];
  for (let i = 0; i < count && p + 46 <= u8.length; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true), size = dv.getUint32(p + 20, true);
    const nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    entries.push({ name: dec.decode(u8.subarray(p + 46, p + 46 + nl)), method, size, local });
    p += 46 + nl + el + cl;
  }
  const e = entries.find((x) => /^animations\/[^/]+\.json$/i.test(x.name)) ?? entries.find((x) => /\.json$/i.test(x.name) && !/manifest\.json$/i.test(x.name));
  if (!e) throw new Error(tr("ไม่พบแอนิเมชันในไฟล์ .lottie", "No animation found in this .lottie file"));
  const start = e.local + 30 + dv.getUint16(e.local + 26, true) + dv.getUint16(e.local + 28, true);
  const raw = u8.subarray(start, start + e.size);
  const data = e.method === 0 ? raw : e.method === 8 ? await inflateRaw(raw) : null;
  if (!data) throw new Error(tr("ไฟล์ .lottie บีบอัดแบบที่ไม่รองรับ", "Unsupported compression in this .lottie file"));
  return dec.decode(data);
}

/** กรอง SVG ด้วย DOMPurify (เก็บแท็กแอนิเมชันไว้) แล้วตรวจซ้ำ */
export async function cleanSvgText(text: string): Promise<string> {
  const DOMPurify = (await import("dompurify")).default;
  const clean = DOMPurify.sanitize(text, {
    USE_PROFILES: { svg: true, svgFilters: true },
    ADD_TAGS: ["style", "animate", "animateTransform", "animateMotion", "set", "mpath"],
    ADD_ATTR: ["attributeName", "attributeType", "begin", "dur", "end", "repeatCount", "repeatDur", "values", "keyTimes", "keySplines", "calcMode", "from", "to", "by", "additive", "accumulate", "fill", "restart", "rotate", "path", "keyPoints"],
    FORBID_TAGS: ["foreignObject", "script"],
  });
  const c = checkSvgMarkup(clean);
  if (!c.ok) throw new Error(c.error);
  return c.svg;
}

/** เตรียมไฟล์ก่อนอัป: ตรวจชนิด/ขนาด/ขยับจริงไหม */
export async function prepareAnimFile(file: File): Promise<PreparedAnim> {
  const k = animKindOf(file);
  if (!k) throw new Error(tr("ไฟล์ชนิดนี้ใช้ไม่ได้ — ใช้ Lottie (.json/.lottie) · SVG · WebP · GIF · APNG", "Unsupported file — use Lottie (.json/.lottie) · SVG · WebP · GIF · APNG"));
  if (file.size > ANIM_MAX_BYTES * 3) throw new Error(tr("ไฟล์ใหญ่เกินไป (เกิน 3 MB)", "File too large (over 3 MB)"));
  const name = baseName(file.name);
  if (k === "lottie" || k === "dotlottie") {
    const text = k === "dotlottie" ? await dotLottieToJson(await file.arrayBuffer()) : await file.text();
    const c = checkLottieJson(text);
    if (!c.ok) throw new Error(c.error);
    const out = new File([c.json], `${name.replace(/[^a-z0-9]+/gi, "-").toLowerCase() || "icon"}.json`, { type: "application/json" });
    return { kind: "lottie", file: out, svg: null, size: out.size, name };
  }
  if (k === "svg") {
    const svg = await cleanSvgText(await file.text());
    return { kind: "svg", file: null, svg, size: new TextEncoder().encode(svg).length, name };
  }
  const buf = new Uint8Array(await file.arrayBuffer());
  if (k === "apng" && !hasChunk(buf, "acTL")) throw new Error(tr("ไฟล์ PNG นี้ไม่ขยับ — ไอคอนนิ่งให้ใช้แท็บ \"ไอคอนของฉัน\"", "This PNG doesn't animate — use \"My icons\" for still images"));
  if (k === "webp" && !hasChunk(buf, "ANIM")) throw new Error(tr("ไฟล์ WebP นี้ไม่ขยับ — ไอคอนนิ่งให้ใช้แท็บ \"ไอคอนของฉัน\"", "This WebP doesn't animate — use \"My icons\" for still images"));
  const type = k === "apng" ? "image/png" : k === "webp" ? "image/webp" : "image/gif";
  return { kind: k, file: new File([buf as BlobPart], file.name, { type }), svg: null, size: file.size, name };
}

/** ส่งไฟล์ที่เตรียมแล้วขึ้น R2 (ยกเว้น SVG) แล้วลงคลัง → แถวที่สร้าง */
export async function saveAnimIcon(p: PreparedAnim, meta: { name: string; name_en?: string | null; category: string; tint: boolean }): Promise<Record<string, unknown>> {
  let filePart: Record<string, unknown> = { svg_markup: p.svg };
  if (p.file) {
    const fd = new FormData();
    fd.append("file", p.file);
    fd.append("folder", ANIM_FOLDER);
    const r = await apiFetch("/api/admin/upload", { method: "POST", body: fd });
    const j = (await r.json().catch(() => ({}))) as { r2_key?: string; asset_id?: string | null; error?: string };
    if (!j.r2_key) throw new Error(j.error ?? tr("อัปโหลดไม่สำเร็จ", "Upload failed"));
    filePart = { r2_key: j.r2_key, asset_id: j.asset_id ?? null, size_bytes: p.size };
  }
  const r = await apiFetch("/api/admin/anim-icons", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...meta, kind: p.kind, ...filePart }),
  });
  const j = (await r.json().catch(() => ({}))) as { data?: Record<string, unknown>; error?: string };
  if (!r.ok || !j.data) throw new Error(j.error ?? tr("บันทึกไม่สำเร็จ", "Save failed"));
  return j.data;
}

/** เปลี่ยนไฟล์ของไอคอนเดิม (รหัสเดิม → ทุกที่ที่ใช้เปลี่ยนตาม) */
export async function replaceAnimIconFile(id: string, p: PreparedAnim): Promise<Record<string, unknown>> {
  let filePart: Record<string, unknown> = { svg_markup: p.svg };
  if (p.file) {
    const fd = new FormData();
    fd.append("file", p.file);
    fd.append("folder", ANIM_FOLDER);
    const r = await apiFetch("/api/admin/upload", { method: "POST", body: fd });
    const j = (await r.json().catch(() => ({}))) as { r2_key?: string; asset_id?: string | null; error?: string };
    if (!j.r2_key) throw new Error(j.error ?? tr("อัปโหลดไม่สำเร็จ", "Upload failed"));
    filePart = { r2_key: j.r2_key, asset_id: j.asset_id ?? null, size_bytes: p.size };
  }
  return patchAnimIcon({ id, kind: p.kind, ...filePart });
}

export async function patchAnimIcon(body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const r = await apiFetch("/api/admin/anim-icons", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = (await r.json().catch(() => ({}))) as { data?: Record<string, unknown>; error?: string };
  if (!r.ok || !j.data) throw new Error(j.error ?? tr("บันทึกไม่สำเร็จ", "Save failed"));
  return j.data;
}

export async function trashAnimIcon(id: string): Promise<void> {
  const r = await apiFetch(`/api/admin/anim-icons?id=${encodeURIComponent(id)}`, { method: "DELETE" });
  const j = (await r.json().catch(() => ({}))) as { error?: string };
  if (!r.ok) throw new Error(j.error ?? tr("ลบไม่สำเร็จ", "Delete failed"));
}
