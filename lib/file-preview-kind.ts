/** กติกาล้วนของรูปพรีวิวไฟล์งาน (ใช้ได้ทั้งเซิร์ฟเวอร์/เบราว์เซอร์/เทสต์) — ตัวทำพรีวิวจริง = lib/file-preview */
export const PREVIEW_MAX_PX = 2400;
export const PREVIEW_JPEG_QUALITY = 0.88;
/** นามสกุลไฟล์งานที่ทำรูปพรีวิวให้ */
export const PREVIEW_EXTS = ["pdf", "ai", "eps", "ps", "psd"] as const;

export type PreviewKind = "pdf" | "eps" | "psd";
export type PreviewVia = "embedded" | "render" | "render2" | "none";
export type FilePreview = { jpeg: Blob | null; via: PreviewVia; width: number; height: number; error?: string };

const extOfName = (name: string) => (/\.([a-z0-9]+)$/i.exec(name)?.[1] ?? "").toLowerCase();

/** ไฟล์นี้ต้องทำรูปพรีวิวไหม (ชนิดไหน) · null = รูปธรรมดา/ไฟล์อื่น */
export function previewKindOf(name: string, type = ""): PreviewKind | null {
  const ext = extOfName(name);
  if (ext === "pdf" || ext === "ai" || type === "application/pdf") return "pdf";   // .ai รุ่นเก่า (PostScript) ตรวจไบต์อีกที
  if (ext === "eps" || ext === "ps" || type === "application/postscript") return "eps";
  if (ext === "psd" || type === "image/vnd.adobe.photoshop") return "psd";
  return null;
}

/** ย่อให้ด้านยาวไม่เกิน max (ไม่ขยายเกินขนาดจริง) */
export function fitWithin(w: number, h: number, max = PREVIEW_MAX_PX): { width: number; height: number; scale: number } {
  if (!(w > 0) || !(h > 0)) return { width: 0, height: 0, scale: 1 };
  const scale = Math.min(1, max / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)), scale };
}

