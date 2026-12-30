// ============================================================
// ชี้เมาส์ที่กล่อง/ช่อง/ม้วน ในผัง 3D → ป้ายสั้น ๆ "ชื่อ + จำนวน" (2026-12-17 · เจ้าของเลือก ข้อ 5)
//   ใช้คู่กับ Stage onHover (components/warehouse-3d/engine) · กด = เลือก/ดูรายละเอียดในแผงเหมือนเดิม
//   ไม่มีราคา/ต้นทุน — แสดงแค่รหัส ชื่อ จำนวน (คนทั่วไปเห็นได้)
// ============================================================
import { fillAt, FILL_BY_KIND, rollScale } from "./warehouse-fill";
import type { WhBinItem, WhBox, WhRack } from "./warehouse-layout";

type T = (th: string, en: string) => string;
export type HoverInfo = { title: string; lines: string[]; more: number; tone?: "low"; /** ไม่ต้องบอก "คลิกเพื่อดูรายละเอียด" */ quiet?: boolean };
type Src = { racks: WhRack[]; boxes: WhBox[]; binItems: WhBinItem[]; fillStock?: Record<string, number>; /** พนักงานประจำที่ (h:<id>) */ person?: (id: string) => { name: string; lines: string[] } | null };

const MAX_LINES = 4;
const qty = (n: number) => (Math.round(n * 100) / 100).toLocaleString("en-US");
const line = (x: { code?: string | null; name?: string | null; qty: number; unit?: string | null }) =>
  `${x.code || x.name || "?"} ×${qty(x.qty)}${x.unit ? ` ${x.unit}` : ""}`;
const cut = (all: string[]) => ({ lines: all.slice(0, MAX_LINES), more: Math.max(0, all.length - MAX_LINES) });

/** pick string (x:<กล่อง> · r:<ชั้นวาง>:<ระดับ>:<ช่อง>) → ป้าย · อย่างอื่น/ไม่เจอ = null (ไม่โชว์ป้าย) */
export function hoverInfo(pick: string | null, src: Src, t: T): HoverInfo | null {
  if (!pick) return null;
  const [k, id, l, b] = pick.split(":");
  if (k === "h") { const p = src.person?.(id); return p ? { title: p.name, lines: p.lines, more: 0, quiet: true } : null; }
  if (k === "x") {
    const bx = src.boxes.find((v) => v.id === id); if (!bx) return null;
    const c = bx.contents ?? [];
    return { title: t(`กล่อง ${bx.code}`, `Box ${bx.code}`), ...(c.length ? cut(c.map(line)) : { lines: [t("กล่องว่าง", "Empty box")], more: 0 }) };
  }
  if (k === "r" && l != null && b != null) {
    const r = src.racks.find((v) => v.id === id); if (!r) return null;
    const lv = Number(l), bn = Number(b);
    if (!(lv >= 1 && bn >= 1)) return null;
    const title = t(`${r.code} ระดับ ${lv} ช่อง ${bn}`, `${r.code} level ${lv} bin ${bn}`);
    const out: string[] = [];
    let tone: HoverInfo["tone"];
    // ของเต็มชั้น (ม้วนผ้า/ซิป/…)
    const f = fillAt(r.fill, lv, bn);
    if (f) {
      const kind = FILL_BY_KIND[f.kind];
      const stock = f.sku_id ? src.fillStock?.[f.sku_id] : undefined;
      const sc = rollScale(f, stock);
      if (sc.low) tone = "low";
      const what = f.sku_code || f.sku_name ? `${t(kind.th, kind.en)} · ${f.sku_code ?? ""} ${f.sku_name ?? ""}`.trim() : t(kind.th, kind.en);
      out.push(stock != null ? `${what} — ${t("เหลือ", "left")} ${qty(stock)}${sc.low ? ` (${t("ใกล้หมด", "low")})` : ""}` : what);
    }
    // ของที่ผูกช่อง + กล่องในช่อง
    for (const it of src.binItems) if (it.rack_id === r.id && it.level === lv && it.bin === bn) out.push(line(it));
    const bxs = src.boxes.filter((v) => v.rack_id === r.id && v.level === lv && v.bin === bn);
    for (const v of bxs) out.push(t(`กล่อง ${v.code}`, `Box ${v.code}`) + (v.contents?.length ? ` · ${line(v.contents[0])}` : ""));
    if (!out.length) out.push(t("ช่องว่าง", "Empty bin"));
    return { title, ...cut(out), ...(tone ? { tone } : {}) };
  }
  return null;
}
