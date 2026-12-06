/**
 * ✂️ ตัวแยกชิ้น — ฝั่งเบราว์เซอร์: ดึง "ไฟล์ออกแบบตัวจริง" ของรายการในคลังมาเป็น File (ผู้ใช้ไม่ต้องโหลดแล้วอัปใหม่)
 *   ไฟล์อยู่คลัง (R2) → โหลดผ่านตัวเสิร์ฟรูป (ไม่ผ่าน Vercel) · อยู่ Google Drive → ดึงทีละท่อน 4MB ผ่าน /api/assets/[id]/design-source?chunk=N
 *   อยู่ NAS/ในเครื่อง → แจ้งเหตุผล + path ให้ผู้ใช้เลือกไฟล์จากเครื่องแทน
 * ฝั่งเซิร์ฟเวอร์ = lib/split-pieces-server · ใช้ที่ components/vector-splitter
 */
import { apiFetch } from "@/lib/api";
import { fetchR2Blob } from "@/lib/r2-image";

export const SPLIT_EXTS = ["ai", "eps", "pdf", "svg", "psd"];

/** รายการในคลังนี้ส่งเข้าตัวแยกชิ้นได้ไหม (ตัวไฟล์เป็นไฟล์ออกแบบ หรือมีต้นฉบับใน Google Drive) */
export function canSplitAsset(a: { ext?: string | null; file_name?: string; master_url?: string | null; source_asset_id?: string | null }): boolean {
  if (a.source_asset_id) return false;   // ชิ้นที่แยกออกมาแล้ว ไม่แยกต่อ
  const ext = (a.ext || (a.file_name ?? "").split(".").pop() || "").toLowerCase();
  return SPLIT_EXTS.includes(ext) || /drive\.google\.com/i.test(a.master_url ?? "");
}

export type SplitSourceInfo = {
  source: { kind: "r2" | "drive"; name: string; size: number | null; ext: string; file_id?: string } | { kind: "none"; reason: string; path: string | null };
  asset: { id: string; title: string | null; file_name: string; tags: string[]; brand_id: string | null; master_path: string | null; url: string; split_at: string | null };
};

export class SplitSourceError extends Error { path: string | null; constructor(msg: string, path: string | null = null) { super(msg); this.path = path; } }

export async function splitSourceInfo(assetId: string): Promise<SplitSourceInfo> {
  const res = await apiFetch(`/api/assets/${encodeURIComponent(assetId)}/design-source`);
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.error) throw new SplitSourceError(j.error || `หาไฟล์ต้นฉบับไม่ได้ (${res.status})`);
  return j.data as SplitSourceInfo;
}

const mimeOf = (ext: string) => ({ pdf: "application/pdf", svg: "image/svg+xml", ai: "application/postscript", eps: "application/postscript", psd: "image/vnd.adobe.photoshop" } as Record<string, string>)[ext] ?? "application/octet-stream";

/** ดึงไฟล์ออกแบบตัวจริงมาเป็น File · onPct(0-100 หรือ null = ไม่รู้ขนาด) */
export async function fetchSplitSource(info: SplitSourceInfo, onPct?: (pct: number | null) => void): Promise<File> {
  const s = info.source;
  if (s.kind === "none") throw new SplitSourceError(s.reason, s.path);
  if (s.kind === "r2") {
    onPct?.(null);
    const blob = await fetchR2Blob(info.asset.url);
    onPct?.(100);
    return new File([blob], s.name, { type: mimeOf(s.ext) });
  }
  const parts: Uint8Array[] = [];
  let got = 0, total = s.size ?? 0;
  for (let n = 0; n < 2000; n++) {
    let res: Response | null = null;
    for (let attempt = 0; attempt < 3; attempt++) {   // ท่อนพังลองซ้ำ 3 ครั้งก่อนยอมแพ้
      res = await apiFetch(`/api/assets/${encodeURIComponent(info.asset.id)}/design-source?chunk=${n}`).catch(() => null);
      if (res?.ok) break;
      await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
    }
    if (!res?.ok) {
      const j = res ? await res.json().catch(() => ({})) : {};
      throw new SplitSourceError((j as { error?: string }).error || "ดึงไฟล์จาก Google Drive ไม่สำเร็จ ลองใหม่อีกครั้ง");
    }
    const t = Number(res.headers.get("x-total-size") || 0);
    if (t) total = t;
    const buf = new Uint8Array(await res.arrayBuffer());
    if (!buf.length) break;
    parts.push(buf); got += buf.length;
    onPct?.(total ? Math.min(100, Math.round((got / total) * 100)) : null);
    if (!total ? buf.length < 4 * 1024 * 1024 : got >= total) break;
  }
  return new File(parts as BlobPart[], s.name, { type: mimeOf(s.ext) });
}
