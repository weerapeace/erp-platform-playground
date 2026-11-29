/**
 * 📸 แอปอ้างอิงถ่ายงาน (ของกลาง · pure ใช้ได้ทั้ง API/หน้าจอ/เทสต์)
 *
 * อ่าน scene กระดานแคมเปญ (Excalidraw · erp_canvas_sketches entity_type=creative_campaign)
 * → จัดคลิป (ลิงก์ฝัง Pinterest/TikTok/Instagram/YouTube) + รูป เป็น "อัลบัมตามกรอบ"
 *   - กรอบชื่อเดียวกัน (ไม่สนตัวพิมพ์/ช่องว่าง) รวมเป็นอัลบัมเดียว
 *   - ของที่ไม่อยู่ในกรอบไหน → อัลบัม "อื่น ๆ" (ไว้ท้ายสุด)
 *   - เรียงอัลบัมตามตำแหน่งกรอบบนกระดาน (บน→ล่าง ซ้าย→ขวา) · ในอัลบัมเรียงตามแถวบนกระดาน
 *   - ข้ามรูปที่ยังไม่ขึ้น R2 (base64 เพิ่งแปะ) · ข้ามของที่ลบแล้ว
 * ใช้ที่: /api/creative-campaigns/[id]/shoot · หน้า /tasks/shoot
 */
import { parseShotLink, type ShotPlatform } from "@/lib/video-shot";

export const OTHER_ALBUM_KEY = "__other__";
export const OTHER_ALBUM_LABEL = "อื่น ๆ";

export type ShootItem = {
  key: string;                    // element id บนกระดาน (ใช้ติ๊ก "ถ่ายแล้ว")
  kind: "video" | "image";
  url: string;                    // video = ลิงก์คลิป · image = /api/r2-image?key=…
  platform: ShotPlatform | null;  // video เท่านั้น
};
export type ShootAlbum = { key: string; label: string; items: ShootItem[] };

type El = {
  id?: string; type?: string; isDeleted?: boolean; name?: string | null; frameId?: string | null;
  x?: number; y?: number; width?: number; height?: number; link?: string | null; fileId?: string | null;
};
type SceneFile = { dataURL?: string };
export type ShootScene = { elements?: unknown[]; files?: Record<string, SceneFile> } | null | undefined;

/** ชื่ออัลบัม → key (รวมกรอบชื่อซ้ำ) */
export const albumKey = (name: string | null | undefined): string =>
  String(name ?? "").trim().replace(/\s+/g, " ").toLowerCase() || "กรอบ";

const ROW = 120; // ของที่ y ห่างกันไม่เกินนี้ ถือว่าอยู่แถวเดียวกัน (อ่านซ้าย→ขวา)
const byPos = (a: El, b: El) => {
  const ra = Math.round((a.y ?? 0) / ROW), rb = Math.round((b.y ?? 0) / ROW);
  return ra - rb || (a.x ?? 0) - (b.x ?? 0);
};

/** scene → อัลบัม (เฉพาะอัลบัมที่มีของ) */
export function buildShootAlbums(scene: ShootScene): ShootAlbum[] {
  const els = (Array.isArray(scene?.elements) ? scene!.elements : []).filter((e): e is El => !!e && typeof e === "object" && !(e as El).isDeleted);
  const files = scene?.files ?? {};
  const frames = els.filter((e) => e.type === "frame" && e.id).sort(byPos);
  const frameAlbum = new Map<string, string>();   // frame id → album key
  const albums = new Map<string, ShootAlbum>();
  for (const f of frames) {
    const k = albumKey(f.name);
    frameAlbum.set(f.id as string, k);
    if (!albums.has(k)) albums.set(k, { key: k, label: String(f.name ?? "").trim() || "กรอบ", items: [] });
  }
  const other: ShootAlbum = { key: OTHER_ALBUM_KEY, label: OTHER_ALBUM_LABEL, items: [] };

  for (const e of [...els].sort(byPos)) {
    let item: ShootItem | null = null;
    if (e.type === "embeddable" && e.link) {
      const link = parseShotLink(e.link);
      item = { key: String(e.id), kind: "video", url: link?.url ?? e.link, platform: link?.platform ?? null };
    } else if (e.type === "image" && e.fileId) {
      const src = files[e.fileId]?.dataURL ?? "";
      if (src.startsWith("/api/r2-image")) item = { key: String(e.id), kind: "image", url: src, platform: null };
    }
    if (!item || !e.id) continue;
    const ak = e.frameId ? frameAlbum.get(e.frameId) : undefined;
    (ak ? albums.get(ak)! : other).items.push(item);
  }
  return [...albums.values(), other].filter((a) => a.items.length > 0);
}

/** ชื่อบัญชีจากลิงก์ TikTok/Instagram (ไว้โชว์ใต้ภาพย่อ) เช่น "@lativestudio" */
export function clipAuthor(url: string): string | null {
  const m = url.match(/tiktok\.com\/(@[\w.-]+)/i);
  return m ? m[1] : null;
}
