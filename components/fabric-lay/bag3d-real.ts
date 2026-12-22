/**
 * 🧊 กระเป๋า 3D จากผ้าจริงที่วางบนกระดาน — ของกลางของวางผ้า (แยกจาก plan-editor 2026-12-18 · ใช้ที่: กระดานวางผ้า + ใบตัดผ้าลาย "เลือกมุม 3D")
 *   ผ้าของชิ้น = ตัดจากรูปผ้าตามตำแหน่งที่วางจริง (ชิ้นตัดต่อ = ประกอบทุกส่วน) · สีพื้น/กลุ่มวัสดุ = สี + หน้าตาวัสดุ (look3dMat)
 *   ชิ้นในโมเดลที่เป็นผ้าแต่ไม่มีชิ้นแบบตัด = ปูลายต่อเนื่อง · อะไหล่ = สี + ผิวของใบ
 */
import { loadImageEl } from "@/components/image-crop-picker";
import { bagPieces, fillOf, hardwareOf, type LayBag, type LayFill, type LayGroup, type LayHardware, type LayPiece, type PatternLike, type Placed } from "@/lib/fabric-lay";
import { look3dMat, type Lay3d } from "@/lib/fabric-lay-3d";
import { bagParts, type PieceLook } from "./bag3d-build";
import type { Bag3dBuild } from "./bag3d-modal";
import { fabricSwatch, joinedTexture, pieceTexture } from "./mockup";

type Pat = PatternLike & { defaults?: { hardware?: LayHardware | null; groups?: LayGroup[] | null; model3d?: Lay3d | null } | null };

/** ผ้าของชิ้น (ตัวที่ copy) จากที่วางจริง · ชิ้นที่ตัดต่อ = ประกอบจากทุกส่วน + ขีดรอยต่อ · ไม่มี = null */
export function placedTexture(b: LayBag, p: LayPiece, copy: number, mine: Placed[], fab: HTMLImageElement, W: number, H: number, tex: Map<string, HTMLCanvasElement>, maxPx: number): HTMLCanvasElement | null {
  const sp = b.splits?.[p.id];
  if (sp) {
    const all = mine.filter((x) => x.piece.joinOf === p.id), own = all.filter((x) => x.item.copy === copy);
    const parts = own.length ? own : all.filter((x) => x.item.copy === (all[0]?.item.copy ?? 0));
    const key = `j:${p.id}:${parts[0]?.item.copy ?? 0}`;
    let tx = tex.get(key) ?? null; if (!tx) { tx = joinedTexture(fab, W, H, p, sp, parts, maxPx); if (tx) tex.set(key, tx); }
    return tx;
  }
  const pl = mine.find((x) => x.piece.id === p.id && x.item.copy === copy) ?? mine.find((x) => x.piece.id === p.id);
  if (!pl) return null;
  let tx = tex.get(pl.item.id); if (!tx) { tx = pieceTexture(fab, W, H, pl, maxPx); tex.set(pl.item.id, tx); }
  return tx;
}

/** โหลดรูปผ้าสำหรับ 3D (ย่อ 2400 ก่อน · ไม่ได้ = รูปเต็ม) */
export async function loadFabric3d(small: string | null, full: string | null): Promise<HTMLImageElement | null> {
  const first = small ?? full;
  if (!first) return null;
  return loadImageEl(first).catch(() => (full && full !== first ? loadImageEl(full).catch(() => null) : null));
}

/** กระเป๋า 3D ของใบนี้: โมเดล CLO ของแบบตัด หรือทรงกล่องอัตโนมัติ · ผ้าของชิ้นที่วางจริง (ชิ้นที่ 2 = copy 1) · สีพื้น = สี */
export async function buildRealBag3d(o: {
  bag: LayBag; patterns: Record<string, Pat | undefined>; placed: Placed[]; fab: HTMLImageElement | null; W: number; H: number;
  hot?: string | null; lining?: boolean; th?: (a: string, b: string) => string;
  /** true = โมเดลตอนเปิดกระเป๋า (model3d.open) */ open?: boolean;
}): Promise<Bag3dBuild> {
  const { bag: b, fab, W, H } = o;
  const pieces = bagPieces(b, o.patterns);
  const pat = o.patterns[b.pattern_id];
  const groups = pat?.defaults?.groups ?? [];
  const mine = o.placed.filter((x) => x.bag.key === b.key);
  const tex = new Map<string, HTMLCanvasElement>(), missing = new Set<string>();
  const look = (p: LayPiece, copy: number): PieceLook => {
    const f = fillOf(b, p, groups);
    if (f.kind === "plain") return { color: f.color, ...(f.look ? { mat: look3dMat(f.look) } : {}) };
    const tx = fab ? placedTexture(b, p, copy, mine, fab, W, H, tex, 1024) : null;
    if (!tx) { missing.add(p.name); return {}; }
    return { tex: tx };
  };
  const meshLook = (f: LayFill, info: { key: string; area: number; aspect: number }): PieceLook => {
    const r = fillOf(b, { id: `mesh:${info.key}`, fill: f }, groups);
    if (r.kind === "plain") return { color: r.color, ...(r.look ? { mat: look3dMat(r.look) } : {}) };
    if (!fab || !(info.area > 0)) return {};
    const a = Math.max(info.aspect, 1e-3), wCm = Math.sqrt(info.area * a), hCm = Math.sqrt(info.area / a);
    const k = `s:${info.key}`;
    let tx = tex.get(k); if (!tx) { tx = fabricSwatch(fab, W, H, wCm, hCm, 1024); tex.set(k, tx); }
    return { tex: tx };
  };
  const hw = hardwareOf(b, pat?.defaults);
  const m3 = pat?.defaults?.model3d ?? null;
  if (o.open && !m3?.open) return { parts: [], real: false, missing: [] };
  const r = await bagParts((o.open ? m3?.open : m3) ?? null, pieces, look, hw?.color ?? null, o.hot ?? null, { lining: o.lining !== false, meshLook, hwFinish: hw?.finish ?? null, ...(o.th ? { th: o.th } : {}) });
  return { ...r, missing: [...missing], ...(!o.open && m3?.open ? { canOpen: true } : {}) };
}
