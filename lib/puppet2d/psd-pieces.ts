/**
 * สตูดิโอขยับรูปวาด — โครงชั้นจาก PSD (pure): แบนกลุ่มออก · แยก "ชุดที่เปิดอยู่" กับ "ชุดที่ซ่อนในกลุ่ม"
 *   ไฟล์จากนักวาดบางคนรวมภาพเป็นชั้นเดียวไว้บนสุด แล้วซ่อนกลุ่มที่แยกชั้นไว้ → ต้องให้เลือกว่าจะใช้ชุดไหน
 */
import { opacity01, type AgLayerLike } from "@/lib/psd-layers";

export type RawLayer = AgLayerLike & { opacity?: number; blendMode?: string; clipping?: boolean; rawData?: unknown; children?: RawLayer[] };
export type Piece<L extends RawLayer = RawLayer> = {
  id: string; name: string; group: string | null; layer: L;
  left: number; top: number; w: number; h: number;
  opacity: number; blend: string; clip: boolean;
  /** visible = เห็นอยู่ · hidden = เปิดตาเองแต่กลุ่มแม่ซ่อน · off = ปิดตาที่ชั้นเอง */
  set: "visible" | "hidden" | "off";
};

export function flatPieces<L extends RawLayer>(layers: readonly L[] | undefined): Piece<L>[] {
  const out: Piece<L>[] = [];
  const walk = (list: readonly L[] | undefined, prefix: string, group: string | null, hid: boolean, op: number) => (list ?? []).forEach((l, i) => {
    const id = prefix ? `${prefix}.${i}` : String(i), name = (l.name ?? "").trim() || `Layer ${i + 1}`;
    if (l.children) { walk(l.children as L[], id, name, hid || !!l.hidden, op * opacity01(l.opacity)); return; }
    const left = l.left ?? 0, top = l.top ?? 0, w = (l.right ?? left) - left, h = (l.bottom ?? top) - top;
    if (w <= 0 || h <= 0) return;
    out.push({ id, name, group, layer: l, left, top, w, h, opacity: op * opacity01(l.opacity), blend: l.blendMode ?? "normal", clip: !!l.clipping, set: l.hidden ? "off" : hid ? "hidden" : "visible" });
  });
  walk(layers, "", null, false, 1);
  return out;
}

export type PieceSet = "visible" | "hidden";
export const countSets = (p: readonly Piece[]) => ({ visible: p.filter((x) => x.set === "visible").length, hidden: p.filter((x) => x.set === "hidden").length });
/** ที่เห็นมีแค่ 1-2 ชั้น แต่ในกลุ่มที่ซ่อนมีชั้นแยกไว้หลายชั้น → น่าจะอยากได้ชุดที่ซ่อน */
export function suggestSet(p: readonly Piece[]): PieceSet {
  const n = countSets(p);
  return n.visible === 0 || (n.visible <= 2 && n.hidden >= 4) ? (n.hidden ? "hidden" : "visible") : "visible";
}
export const isNormalBlend = (b: string) => b === "normal" || b === "dissolve" || b === "pass through";
