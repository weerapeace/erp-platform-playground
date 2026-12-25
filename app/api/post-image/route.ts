/**
 * /api/post-image?k=<r2 key | drive:<fileId>> — รูปสำหรับให้แพลตฟอร์มโซเชียลดึงไปโพสต์ (ตัวยิงโพสต์ใช้ผ่าน lib/social-publish/media)
 *
 * - ไม่ปรับอะไร + เป็น JPEG ที่กว้าง ≤2048 อยู่แล้ว = ส่งไฟล์เดิมเป๊ะ (ไม่บีบซ้ำ)
 * - อย่างอื่นแปลงเป็น JPEG q92 (Instagram รับ JPEG เท่านั้น · PNG/WebP/HEIC จาก Drive โดนปฏิเสธ) · กว้าง ≤2048 · หมุนตาม EXIF · พื้นใสเป็นขาว
 * - &fit=pad|crop&ar=auto|<กว้าง÷สูง>&bg=white|black|blur|<rrggbb> = ปรับรูปให้พอดีแพลตฟอร์ม (lib/social-publish/fit)
 *     pad = เติมขอบ (ไม่ตัดรูป) · crop = ครอปกลาง · ar=auto = แก้เฉพาะรูปที่หลุดช่วง IG ฟีด (4:5–1.91:1)
 * - &w=<px> = ย่อผลลัพธ์ (ตัวอย่างในป๊อปโพสต์ · ไม่ใส่ = 2048)
 * - &meta=1 = คืน JSON { width, height, bytes, original } ขนาดไฟล์จริง (Drive = ต้นฉบับ อ่านจาก Drive โดยไม่โหลดไฟล์)
 * - &fb=<r2 key> = รูปสำรอง (รูปย่อในระบบ) — ต้นฉบับบน Drive โหลด/แปลงไม่ได้ (เช่น HEIC) → ใช้ตัวนี้แทน โพสต์ไม่ล้ม
 * - &ot=<ข้อความ>&ol=<ลิงก์>&oy=<0-1> = วางข้อความ + ลิงก์บนภาพ Story (แบบ A กล่องขาว · lib/social-publish/story-overlay) · ไม่ได้ส่ง fit = เติมขอบเบลอเป็น 9:16 ให้เอง
 * - รูปบน Google Drive ดึงตรงจาก Drive ตอนแพลตฟอร์มขอ (ไม่ก็อปลง R2)
 * - ไม่ต้องล็อกอิน (เซิร์ฟเวอร์ Meta เรียก) — ปลอดภัยเท่า "ต้องรู้ key" เหมือน /api/r2-image และ /api/drive-video
 * - 🔒 audit 2026-12-07: ส่งออกเฉพาะรูป (ไฟล์ไม่ใช่รูป/แปลงไม่ได้ = 415 · เดิมส่งไฟล์เดิมกลับทั้งชนิด) · หัวกันไฟล์รันได้ (lib/served-file-headers)
 *     · จำกัด 120 ครั้ง/นาที/IP (แปลงรูปกิน CPU · ตัวนับล่ม = ปล่อยผ่าน)
 */
import { NextRequest } from "next/server";
import { isSafeR2Key, r2GetObject } from "@/lib/r2";
import { clientIp, hitRateLimit } from "@/lib/rate-limit";
import { isPassThroughImageType, servedFileSafetyHeaders } from "@/lib/served-file-headers";
import { driveConfigured, driveDownloadFile, driveImageSize } from "@/lib/google-drive";
import { parseFitQuery, fitTargetRatio, padBox, cropBox } from "@/lib/social-publish/fit";
import { overlaySvg, parseOverlayQuery, type StorySticker } from "@/lib/social-publish/story-overlay";
import { ensureStoryFont, STORY_FONT_FAMILY } from "@/lib/social-publish/story-font-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

const SAFE_KEY = /^[a-zA-Z0-9._/-]+$/;
const DRIVE_ID = /^[a-zA-Z0-9_-]{10,}$/;
const MAX_W = 2048;
const RATE_PER_MIN = 120;   // ป๊อปโพสต์ 1 ครั้ง ≈ 10–20 รูป · Meta ดึงรูปละครั้ง → เผื่อออฟฟิศใช้ IP เดียวกันหลายคน
/** ชนิดที่ยอมลองแปลง: รูป · ไม่รู้ชนิด · ไฟล์ไบนารีทั่วไป (บางไฟล์ใน Drive/R2 ไม่ได้ติดชนิดไว้) — นอกนั้นไม่ใช่รูปแน่นอน */
const tryableType = (t: string) => !t || /^image\//i.test(t) || /^application\/octet-stream\b/i.test(t);
const bad = (msg: string, status = 400) => new Response(JSON.stringify({ error: msg }), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
const json = (o: unknown) => new Response(JSON.stringify(o), { headers: { "Content-Type": "application/json", "Cache-Control": "private, max-age=300" } });

async function loadBytes(k: string): Promise<{ bytes: Uint8Array; type: string } | Response> {
  if (k.startsWith("drive:")) {
    const id = k.slice(6);
    if (!DRIVE_ID.test(id)) return bad("invalid drive id");
    if (!driveConfigured()) return bad("Google Drive ยังไม่ได้ตั้งค่า", 503);
    const dl = await driveDownloadFile(id);
    if (!dl) return bad("อ่านรูปจาก Drive ไม่ได้ — ตรวจว่าแชร์ไฟล์ให้บัญชีระบบแล้ว", 404);
    return { bytes: dl.bytes, type: dl.mimeType };
  }
  if (!SAFE_KEY.test(k) || !isSafeR2Key(k)) return bad("invalid key");
  const obj = await r2GetObject(k);
  if (!obj) return bad("ไม่พบรูป", 404);
  return { bytes: new Uint8Array(await new Response(obj.body).arrayBuffer()), type: obj.httpMetadata?.contentType ?? "" };
}

/** สีขอบ → ค่าที่ sharp ใช้ */
const bgColor = (bg: string) => (bg === "black" ? "#000000" : bg === "white" || bg === "blur" ? "#ffffff" : `#${bg}`);

export async function GET(request: NextRequest): Promise<Response> {
  const sp = new URL(request.url).searchParams;
  const k = (sp.get("k") ?? "").trim();
  if (!k) return bad("ต้องมี k");
  if (!(await hitRateLimit("post-image:ip", clientIp(request) || "none", RATE_PER_MIN, 60))) return bad("เรียกถี่เกินไป รอสักครู่", 429);
  const fb = (sp.get("fb") ?? "").trim();
  const res = await render(k, sp);
  // ต้นฉบับใช้ไม่ได้ → ลองรูปสำรอง (รูปย่อใน R2) แทน
  if (fb && fb !== k && sp.get("meta") !== "1" && (res.status >= 400 || !(res.headers.get("content-type") ?? "").startsWith("image/jpeg"))) {
    const alt = await render(fb, sp);
    if (alt.status < 400) return alt;
  }
  return res;
}

/** สติกเกอร์จากคลังกลาง → ชั้นภาพพร้อมวาง (ย่อ + หมุน · ส่วนที่เลยขอบภาพตัดทิ้ง) */
async function stickerLayers(list: StorySticker[], W: number, H: number): Promise<{ input: Buffer; left: number; top: number }[]> {
  const sharp = (await import("sharp")).default;
  const out = await Promise.all(list.map(async (s) => {
    const src = await loadBytes(s.key);
    if (src instanceof Response) throw new Error("sticker");
    const small = await sharp(src.bytes).resize({ width: Math.max(8, Math.round(s.w * W)) }).ensureAlpha().png().toBuffer();
    const { data, info } = await sharp(small).rotate(s.r, { background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer({ resolveWithObject: true });
    const left = Math.round(s.x * W - info.width / 2), top = Math.round(s.y * H - info.height / 2);
    const x0 = Math.max(0, -left), y0 = Math.max(0, -top);
    const w = Math.min(info.width - x0, W - Math.max(0, left)), h = Math.min(info.height - y0, H - Math.max(0, top));
    if (w < 1 || h < 1) return null;
    return { input: await sharp(data).extract({ left: x0, top: y0, width: w, height: h }).png().toBuffer(), left: Math.max(0, left), top: Math.max(0, top) };
  }));
  return out.filter((x): x is { input: Buffer; left: number; top: number } => !!x);
}

async function render(k: string, sp: URLSearchParams): Promise<Response> {

  // ขนาดจริง (ไว้โชว์ความคมชัดในป๊อปโพสต์) — Drive อ่านจาก metadata ไม่ต้องโหลดไฟล์
  if (sp.get("meta") === "1") {
    if (k.startsWith("drive:")) {
      const id = k.slice(6);
      if (!DRIVE_ID.test(id) || !driveConfigured()) return bad("invalid drive id");
      const m = await driveImageSize(id);
      return m ? json({ ...m, original: true }) : bad("อ่านขนาดรูปจาก Drive ไม่ได้", 404);
    }
  }

  let src: { bytes: Uint8Array; type: string } | Response;
  try { src = await loadBytes(k); } catch (e) { return bad(`โหลดรูปไม่สำเร็จ: ${(e as Error).message}`, 502); }
  if (src instanceof Response) return src;
  if (!tryableType(src.type)) return bad("ไฟล์นี้ไม่ใช่รูป", 415);

  const ov = sp.get("meta") === "1" ? null : parseOverlayQuery(sp);
  const fit = parseFitQuery(sp) ?? (ov ? { mode: "pad" as const, ratio: 9 / 16, bg: "blur" } : null);
  if (ov && (ov.text || ov.link)) await ensureStoryFont();
  const maxW = Math.min(MAX_W, Math.max(200, Number(sp.get("w")) || MAX_W));
  let stickerFail = false;
  let out: Uint8Array = src.bytes; let ct = src.type || "image/jpeg";
  try {
    const sharp = (await import("sharp")).default;
    const meta = await sharp(src.bytes).metadata();
    const swap = (meta.orientation ?? 1) >= 5;
    const W0 = (swap ? meta.height : meta.width) ?? 0, H0 = (swap ? meta.width : meta.height) ?? 0;
    if (sp.get("meta") === "1") return json({ width: W0, height: H0, bytes: src.bytes.byteLength, original: false });

    const target = fit && W0 && H0 ? fitTargetRatio(W0 / H0, fit) : null;
    // ไม่ต้องปรับ + JPEG อยู่แล้ว + ไม่เกินขนาด + ไม่ต้องหมุน → ส่งไฟล์เดิมเป๊ะ (ไม่บีบอัดซ้ำ คมเท่าต้นฉบับในระบบ)
    const keep = !ov && !target && meta.format === "jpeg" && (meta.width ?? 0) <= maxW && (!meta.orientation || meta.orientation === 1);
    if (!keep) {
      const rotated = await sharp(src.bytes).rotate().toBuffer({ resolveWithObject: true });
      let buf: Buffer = rotated.data; const W = rotated.info.width, H = rotated.info.height;
      if (fit && target) {
        if (fit.mode === "crop") {
          buf = await sharp(buf).extract(cropBox(W, H, target)).toBuffer();
        } else {
          const g = padBox(W, H, target);
          // พื้นขอบ: เบลอจากรูปเอง (ย่อเล็กแล้วขยาย = เบลอแรงแต่เร็ว) หรือสีเรียบ
          const bgBuf = fit.bg === "blur"
            ? await sharp(buf).resize(Math.max(8, Math.round(g.width / 16)), Math.max(8, Math.round(g.height / 16)), { fit: "cover" }).blur(2).resize(g.width, g.height).modulate({ brightness: 0.95 }).jpeg().toBuffer()
            : await sharp({ create: { width: g.width, height: g.height, channels: 3, background: bgColor(fit.bg) } }).jpeg().toBuffer();
          buf = await sharp(bgBuf).composite([{ input: buf, left: g.left, top: g.top }]).toBuffer();
        }
      }
      if (ov) {
        // วางกล่องข้อความหลังปรับสัดส่วนแล้ว (ตำแหน่งเทียบกับภาพที่โพสต์จริง)
        const m2 = await sharp(buf).metadata();
        const W2 = m2.width ?? 1080, H2 = m2.height ?? 1920;
        // สติกเกอร์อยู่ใต้กล่องข้อความ (ข้อความ/ลิงก์ต้องอ่านได้เสมอ)
        let layers: { input: Buffer; left: number; top: number }[] = [];
        if (ov.stickers?.length) { try { layers = await stickerLayers(ov.stickers, W2, H2); } catch (e) { stickerFail = true; throw e; } }
        if (ov.text || ov.link) layers.push({ input: Buffer.from(overlaySvg(W2, H2, ov, STORY_FONT_FAMILY)), left: 0, top: 0 });
        if (layers.length) buf = await sharp(buf).composite(layers).toBuffer();
      }
      out = new Uint8Array(await sharp(buf).resize({ width: maxW, withoutEnlargement: true }).flatten({ background: "#ffffff" }).jpeg({ quality: 92, mozjpeg: true }).toBuffer());
    }
    ct = "image/jpeg";
  } catch {
    // สติกเกอร์เปิดไม่ได้ → ไม่ส่งภาพที่สติกเกอร์หาย (โพสต์ออกไปแล้วแก้ไม่ได้)
    if (stickerFail) return bad("เปิดสติกเกอร์บนภาพไม่ได้ ลองใหม่อีกครั้ง", 502);
    // แปลงไม่ได้ → ส่งไฟล์เดิมเฉพาะ "รูปจริง" (เช่น HEIC — แพลตฟอร์มอาจปฏิเสธเอง แล้วตัวเรียกใช้รูปสำรอง fb)
    // ไม่ใช่รูป / SVG / ไม่รู้ชนิด = ไม่ส่งไฟล์เดิม (กันไฟล์ HTML/สคริปต์หลุดออกทางลิงก์นี้)
    if (!isPassThroughImageType(src.type)) return bad("แปลงไฟล์นี้เป็นรูปไม่ได้", 415);
  }
  return new Response(out as BodyInit, {
    headers: { "Content-Type": ct, "Content-Length": String(out.byteLength), "Cache-Control": "public, max-age=3600", ...servedFileSafetyHeaders(ct) },
  });
}
