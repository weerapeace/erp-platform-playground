/**
 * โลโก้สำหรับกล่อง "ไอคอนแอป" บนกระดาน flowchart กลาง (เจ้าของสั่ง 2026-12-04)
 * POST { site: "shopee.co.th" }        → หาไอคอนของเว็บนั้น (apple-touch-icon → icon ใหญ่สุด → /favicon.ico)
 * POST { url: "https://.../logo.png" } → รูปจากลิงก์ตรง
 * POST multipart file=<รูป>             → อัปโหลดเอง
 *   → เก็บในคลังของเราเอง R2 board-icons/<sha256>.<ext> (ชื่อจากเนื้อรูป = รูปเดิมไม่เก็บซ้ำ)
 *   → { data: { img: "/api/r2-image?key=board-icons/..." } } · เว็บนอกเปลี่ยน/ล่มทีหลัง รูปบนกระดานยังอยู่
 * https เท่านั้น · ห้ามที่อยู่ภายใน (ตรวจทั้งลิงก์แรกและปลายทางที่เด้งไป) · png/jpg/webp/gif/ico ≤ 1.5MB · ไม่รับ SVG
 * สิทธิ์: ใครดูกระดานได้สักแบบ (products.view / tasks.view / assets.view) · หมวดที่เก็บ = board_images (R2)
 * ตรรกะล้วน: lib/board-icon.ts
 */
import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { apiCan } from "@/lib/api-auth";
import { isFetchableImageUrl } from "@/lib/creative-studio-refs";
import { BOARD_ICON_EXT, BOARD_ICON_MAX, pickIconHref, siteUrl } from "@/lib/board-icon";
import { r2PutObject } from "@/lib/r2";

export const dynamic = "force-dynamic";
export const revalidate = 0;

// บางเว็บไม่ตอบถ้าไม่บอกว่าเป็นเบราว์เซอร์ (ไม่ส่งข้อมูลผู้ใช้ใด ๆ)
const UA = "Mozilla/5.0 (compatible; ERP-board-icon/1.0)";
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

async function fetchImage(url: string): Promise<{ buf: Uint8Array; mime: string } | string> {
  if (!isFetchableImageUrl(url)) return "ลิงก์นี้ใช้ไม่ได้ (ต้องขึ้นต้นด้วย https://)";
  const r = await fetch(url, { signal: AbortSignal.timeout(12000), redirect: "follow", headers: { accept: "image/*", "user-agent": UA } });
  if (r.url && !isFetchableImageUrl(r.url)) return "ลิงก์นี้พาไปที่อยู่ที่ไม่อนุญาต";
  if (!r.ok) return "เปิดรูปไม่ได้ (เว็บต้นทางไม่ให้ดึง) — ลองอัปโหลดแทน";
  const mime = (r.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (!BOARD_ICON_EXT[mime]) return "ลิงก์นี้ไม่ใช่รูป PNG / JPG / WEBP / GIF / ICO";
  if (Number(r.headers.get("content-length") ?? 0) > BOARD_ICON_MAX) return "รูปใหญ่เกิน 1.5MB";
  const buf = new Uint8Array(await r.arrayBuffer());
  if (!buf.byteLength || buf.byteLength > BOARD_ICON_MAX) return "รูปว่างหรือใหญ่เกิน 1.5MB";
  return { buf, mime };
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const allowed = (await apiCan(request, "products.view")) || (await apiCan(request, "tasks.view")) || (await apiCan(request, "assets.view"));
  if (!allowed) return bad("ต้องเข้าสู่ระบบและมีสิทธิ์ดูกระดาน", 403);
  try {
    let got: { buf: Uint8Array; mime: string } | string;
    if ((request.headers.get("content-type") ?? "").startsWith("multipart/form-data")) {
      const file = (await request.formData()).get("file");
      if (!(file instanceof File)) return bad("ไม่พบไฟล์");
      const mime = file.type.toLowerCase();
      if (!BOARD_ICON_EXT[mime]) return bad("รับเฉพาะรูป PNG / JPG / WEBP / GIF / ICO");
      if (file.size > BOARD_ICON_MAX) return bad("รูปใหญ่เกิน 1.5MB", 413);
      got = { buf: new Uint8Array(await file.arrayBuffer()), mime };
    } else {
      let body: { site?: unknown; url?: unknown };
      try { body = await request.json(); } catch { return bad("ข้อมูลไม่ถูกต้อง"); }
      let imgUrl: string;
      if (typeof body.site === "string" && body.site.trim()) {
        const home = siteUrl(body.site);
        if (!home) return bad("พิมพ์ชื่อเว็บให้ถูก เช่น shopee.co.th");
        try {
          const r = await fetch(home, { signal: AbortSignal.timeout(10000), redirect: "follow", headers: { accept: "text/html", "user-agent": UA } });
          const html = r.ok && (!r.url || isFetchableImageUrl(r.url)) ? (await r.text()).slice(0, 400_000) : "";
          imgUrl = pickIconHref(html, r.url || home);
        } catch { imgUrl = new URL("/favicon.ico", home).href; }
      } else if (typeof body.url === "string" && body.url.trim()) imgUrl = body.url.trim();
      else return bad("ใส่ชื่อเว็บ หรือ ลิงก์รูป");
      got = await fetchImage(imgUrl);
    }
    if (typeof got === "string") return bad(got, 422);
    const key = `board-icons/${createHash("sha256").update(got.buf).digest("hex").slice(0, 32)}.${BOARD_ICON_EXT[got.mime]}`;
    await r2PutObject(key, got.buf, got.mime);
    return NextResponse.json({ data: { img: `/api/r2-image?key=${key}` }, error: null });
  } catch {
    return bad("ดึงโลโก้ไม่สำเร็จ (ช้าเกินไปหรือเว็บต้นทางปิดกั้น) — ลองวางลิงก์รูป หรืออัปโหลดแทน", 422);
  }
}
