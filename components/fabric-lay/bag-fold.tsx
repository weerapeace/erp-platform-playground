"use client";
/**
 * 👜 BagFold — เล่นท่าปิด/เปิดปากกระเป๋าบนจอ 3D กลาง (2026-12-23 · แบบ B: ปุ่ม + แถบเลื่อน)
 *   FoldBar = ปุ่ม "ปิด/เปิดกระเป๋า" + แถบเลื่อน + เล่นวน (ใช้ร่วม Bag3DView และหน้าต่างตั้งท่าปิด)
 *   loadClose = โหลดไฟล์ท่าปิด (จำไว้ทั้งหน้า) · โหลดเมื่อกดครั้งแรก หรือเมื่อตั้งให้โชว์ตอนปิดก่อน
 *   สูตรอยู่ lib/bag-close · คู่มือ docs/fabric-lay.md
 */
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { RangeInput } from "@/components/range-input";
import { r2ImageUrl } from "@/lib/r2-image";
import { unpackClose, type PackedClose } from "@/lib/bag-close";

/** ท่าปิดของกระเป๋าใบนี้ (ส่งให้ Bag3DView) · first = โชว์ตอนปิดก่อน */
export type Bag3dFold = { file: string; secs: number; first: boolean };

const cache = new Map<string, Promise<Float32Array[][]>>();
/** [ครึ่งทาง, ปิดสุด] ต่อชั้นในโมเดล */
export function loadClose(key: string): Promise<Float32Array[][]> {
  let p = cache.get(key);
  if (!p) {
    p = fetch(r2ImageUrl(key) ?? "").then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); }).then((j) => unpackClose(j as PackedClose));
    p.catch(() => cache.delete(key));
    cache.set(key, p);
  }
  return p;
}

export function FoldBar({ e, closing, loop, busy = false, disabled = false, onToggle, onE, onLoop }: {
  /** ปิดไปเท่าไร 0–1 */ e: number; /** กำลังไปทางปิด (ชื่อปุ่ม) */ closing: boolean; loop: boolean; busy?: boolean; disabled?: boolean;
  onToggle: () => void; onE: (e: number) => void; onLoop: () => void;
}) {
  const t = useT();
  const b = "inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 text-xs disabled:opacity-50 md:min-h-[36px]";
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <button type="button" disabled={disabled} onClick={onToggle} className={`${b} border-indigo-200 bg-indigo-50 font-medium text-indigo-700 hover:bg-indigo-100`}><Icon value={closing ? "i:lock-open" : "i:lock"} /> {busy ? t("กำลังโหลด…", "Loading…") : closing ? t("เปิดกระเป๋า", "Open bag") : t("ปิดกระเป๋า", "Close bag")}</button>
      <div className="order-last flex min-w-[170px] basis-full items-center gap-1.5 text-xs text-slate-500 md:order-none md:flex-1 md:basis-0">
        <span>{t("เปิด", "Open")}</span>
        <div className="min-w-0 flex-1"><RangeInput ariaLabel={t("ปิดปากกี่เปอร์เซ็นต์", "How far closed")} value={Math.round(e * 100)} min={0} max={100} step={1} unit="%" disabled={disabled} onChange={(v) => onE(v / 100)} /></div>
        <span>{t("ปิด", "Closed")}</span>
      </div>
      <button type="button" disabled={disabled} onClick={onLoop} aria-pressed={loop} className={`${b} ${loop ? "border-indigo-300 bg-indigo-50 text-indigo-700" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}><Icon value="i:refresh" /> {loop ? t("หยุดวน", "Stop loop") : t("เล่นวน", "Loop")}</button>
    </div>
  );
}
