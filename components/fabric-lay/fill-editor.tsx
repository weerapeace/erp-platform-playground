"use client";
/**
 * ✂️ ชิ้นทำจากอะไร: ผ้าลาย / สีพื้น + วัตถุดิบ · สีอะไหล่ (เจ้าของขอ 2026-11-30 · แบบ A + ข้อ 1–8)
 *   สี: ColorInput ของกลาง (มีสีลัดจากทะเบียนสีกลาง + ดูดสี) · ชื่อสีไทย/อังกฤษ = ชื่อใกล้สุดในทะเบียนสีกลาง (lib/color-swatch nearestColorName)
 *   วัตถุดิบ: ComponentPicker ของกลาง (components/material-picker) · เลือกแล้วเติมสีจากรูปวัตถุดิบให้เอง (ค่าเฉลี่ยกลางรูป)
 *   ใช้ที่: หน้าแบบตัด (ค่าเริ่มต้นของชิ้น) · การ์ดกระเป๋าในหน้าวางบนผ้า (เปลี่ยนเฉพาะใบ)
 */
import { useEffect, useState } from "react";
import { ColorInput, type ColorSwatch } from "@/components/color-picker";
import { ComponentPicker } from "@/components/material-picker";
import { loadImageEl } from "@/components/image-crop-picker";
import { apiFetch } from "@/lib/api";
import { colorNamePalette, nearestColorName, rowToSwatchEntry } from "@/lib/color-swatch";
import { HARDWARE_PRESETS, type LayFill, type LayHardware } from "@/lib/fabric-lay";
import { imgUrl } from "./shared";

type Palette = ReturnType<typeof colorNamePalette>;
let paletteLoad: Promise<Palette> | null = null;
/** ชื่อสีจากทะเบียนสีกลาง (โหลดครั้งเดียวต่อหน้า) · โหลดไม่ได้ (ไม่มีสิทธิ์ดูสินค้า) = ชุดสีพื้นฐาน */
const BASIC: { th: string; en: string; hex: string }[] = [
  { th: "ดำ", en: "black", hex: "#1f1f1f" }, { th: "ขาว", en: "white", hex: "#f8f8f6" }, { th: "เทา", en: "grey", hex: "#8a8a8a" },
  { th: "ครีม", en: "cream", hex: "#efe3c8" }, { th: "เบจ", en: "beige", hex: "#d6c3a0" }, { th: "น้ำตาล", en: "brown", hex: "#7c4a1e" },
  { th: "น้ำตาลเข้ม", en: "dark brown", hex: "#4a2c17" }, { th: "แดง", en: "red", hex: "#c0262d" }, { th: "แดงเลือดหมู", en: "burgundy", hex: "#6d1f2a" },
  { th: "ส้ม", en: "orange", hex: "#e07a1f" }, { th: "เหลือง", en: "yellow", hex: "#e8c21c" }, { th: "เขียว", en: "green", hex: "#3c8a3a" },
  { th: "เขียวเข้ม", en: "dark green", hex: "#234d2a" }, { th: "เขียวมะกอก", en: "olive", hex: "#6b6b2a" }, { th: "ฟ้า", en: "light blue", hex: "#7fb6e0" },
  { th: "น้ำเงิน", en: "blue", hex: "#1f4fa0" }, { th: "กรมท่า", en: "navy", hex: "#1c2541" }, { th: "ม่วง", en: "purple", hex: "#6b3f8f" },
  { th: "ชมพู", en: "pink", hex: "#e48aa8" }, { th: "ทอง", en: "gold", hex: "#c9a227" },
];
function loadPalette(): Promise<Palette> {
  paletteLoad ??= apiFetch("/api/color-swatches?entries=1").then(async (r) => {
    const j = await r.json().catch(() => null) as { data?: { entries?: Parameters<typeof rowToSwatchEntry>[0][] } } | null;
    const p = colorNamePalette((j?.data?.entries ?? []) as unknown as Parameters<typeof colorNamePalette>[0]);
    return p.length ? p : colorNamePalette(BASIC.map((b) => ({ th: b.th, en: b.en, kind: "solid", colors: [b.hex] })) as unknown as Parameters<typeof colorNamePalette>[0]);
  }).catch(() => colorNamePalette(BASIC.map((b) => ({ th: b.th, en: b.en, kind: "solid", colors: [b.hex] })) as unknown as Parameters<typeof colorNamePalette>[0]));
  return paletteLoad;
}
export function useColorNames() {
  const [pal, setPal] = useState<Palette>([]);
  useEffect(() => { let off = false; void loadPalette().then((p) => { if (!off) setPal(p); }); return () => { off = true; }; }, []);
  const name = (hex: string) => { const n = nearestColorName(hex, pal); return n ? { th: n.th, en: n.en || n.th } : { th: "", en: "" }; };
  const swatches: ColorSwatch[] = pal.slice(0, 24).map((p) => ({ color: p.hex, label: p.th }));
  return { name, swatches, ready: pal.length > 0 };
}

/** สีเฉลี่ยกลางรูป (ตัดขอบ 25% กันพื้นหลัง) — ใช้เติมสีจากรูปวัตถุดิบ / ดูดสีจากผ้า */
export async function avgImageColor(src: string, box?: { x: number; y: number; w: number; h: number }): Promise<string | null> {
  try {
    const img = await loadImageEl(src);
    const cv = document.createElement("canvas"); cv.width = 24; cv.height = 24;
    const ctx = cv.getContext("2d", { willReadFrequently: true }); if (!ctx) return null;
    const W = img.naturalWidth, H = img.naturalHeight;
    const b = box ?? { x: W * 0.25, y: H * 0.25, w: W * 0.5, h: H * 0.5 };
    ctx.drawImage(img, b.x, b.y, Math.max(1, b.w), Math.max(1, b.h), 0, 0, 24, 24);
    const d = ctx.getImageData(0, 0, 24, 24).data;
    let r = 0, g = 0, bl = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 128) continue; r += d[i]; g += d[i + 1]; bl += d[i + 2]; n++; }
    if (!n) return null;
    const h2 = (v: number) => Math.round(v / n).toString(16).padStart(2, "0");
    return `#${h2(r)}${h2(g)}${h2(bl)}`;
  } catch { return null; }
}

/** ผ้าลาย ↔ สีพื้น (+ สี + วัตถุดิบ) · inherit = ข้อความ "ตามแบบตัด" (การ์ดกระเป๋า) */
export function FillEditor({ value, onChange, ro, compact, inherited, onEyedrop }: {
  value: LayFill; onChange: (f: LayFill) => void; ro?: boolean; compact?: boolean;
  /** true = ค่านี้มาจากแบบตัด (ยังไม่ได้เปลี่ยนเฉพาะใบ) */ inherited?: boolean;
  /** ดูดสีจากผ้าบนกระดาน (การ์ดกระเป๋า) */ onEyedrop?: () => void;
}) {
  const { name, swatches } = useColorNames();
  const plain = value.kind === "plain" ? value : null;
  const setPlain = (patch: Partial<Extract<LayFill, { kind: "plain" }>>) => {
    const base = plain ?? { kind: "plain" as const, color: "#1f1f1f" };
    const next = { ...base, ...patch };
    if (patch.color && !patch.th) { const n = name(patch.color); next.th = n.th || undefined; next.en = n.en || undefined; }
    onChange(next);
  };
  const toggle = (k: "fabric" | "plain") => {
    if (k === "fabric") onChange({ kind: "fabric" });
    else if (!plain) { const n = name("#1f1f1f"); onChange({ kind: "plain", color: "#1f1f1f", th: n.th || "ดำ", en: n.en || "black" }); }
  };
  const pickMaterial = async (c: { id: string; code: string; name: string; image_key: string | null }) => {
    const material = { id: c.id, code: c.code, name: c.name, ...(c.image_key ? { image: c.image_key } : {}) };
    const src = c.image_key ? imgUrl(c.image_key, 200) : null;
    const hex = src ? await avgImageColor(src) : null;
    setPlain(hex ? { material, color: hex } : { material });
  };
  return (
    <div className={`flex flex-wrap items-center gap-1.5 ${compact ? "text-[11px]" : "text-xs"}`}>
      <span className="inline-flex overflow-hidden rounded-md border border-slate-200">
        {(["fabric", "plain"] as const).map((k) => (
          <button key={k} type="button" disabled={ro} onClick={() => toggle(k)}
            className={`px-2 py-0.5 ${value.kind === k ? "bg-indigo-50 font-medium text-indigo-700" : "bg-white text-slate-500 hover:bg-slate-50"}`}>{k === "fabric" ? "ผ้าลาย" : "สีพื้น"}</button>
        ))}
      </span>
      {inherited && <span className="text-slate-400">ตามแบบตัด</span>}
      {plain && (
        <>
          <span className={`inline-flex items-center gap-1 ${ro ? "pointer-events-none" : ""}`}>
            <ColorInput value={plain.color} onChange={(v) => /^#[0-9a-f]{6}$/i.test(v) && setPlain({ color: v.toLowerCase() })} swatches={swatches} allowText={false} />
            <span className="text-slate-600">{plain.th ?? ""}</span>
          </span>
          {onEyedrop && !ro && <button type="button" onClick={onEyedrop} title="ดูดสีจากผ้าบนกระดาน" className="rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-slate-600 hover:bg-slate-50">จิ้มสีจากผ้า</button>}
          <span className={`min-w-[10rem] max-w-[16rem] flex-1 ${ro ? "pointer-events-none opacity-70" : ""}`}>
            <ComponentPicker sku={plain.material?.code ?? ""} name={plain.material?.name ?? ""} imageKey={plain.material?.image ?? null} placeholder="— วัตถุดิบ (เช่น หนังวัว) —" onPick={(c) => void pickMaterial(c)} />
          </span>
        </>
      )}
    </div>
  );
}

/** สีอะไหล่: ปุ่มสีลัด + เลือกสีเอง · inherited = ค่าจากแบบตัด */
export function HardwareEditor({ value, onChange, ro, inherited }: { value: LayHardware | null; onChange: (h: LayHardware | null) => void; ro?: boolean; inherited?: boolean }) {
  const { name } = useColorNames();
  const custom = value && !HARDWARE_PRESETS.some((p) => p.color === value.color);
  return (
    <div className="flex flex-wrap items-center gap-1 text-[11px]">
      {HARDWARE_PRESETS.map((h) => (
        <button key={h.color} type="button" disabled={ro} onClick={() => onChange(value?.color === h.color ? null : h)}
          className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 ${value?.color === h.color ? "border-indigo-300 bg-indigo-50 text-indigo-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>
          <span className="h-3 w-3 rounded-full border border-slate-300" style={{ background: h.color }} />{h.th}
        </button>
      ))}
      <span className={`inline-flex items-center gap-1 rounded-md border px-1 py-0.5 ${custom ? "border-indigo-300 bg-indigo-50" : "border-slate-200"} ${ro ? "pointer-events-none" : ""}`} title="เลือกสีอะไหล่เอง">
        <ColorInput value={custom ? value!.color : "#999999"} onChange={(v) => { if (/^#[0-9a-f]{6}$/i.test(v)) { const n = name(v); onChange({ color: v.toLowerCase(), th: n.th || "อื่น ๆ", en: n.en || "metal" }); } }} allowText={false} />
        <span className="text-slate-500">{custom ? value!.th : "อื่น ๆ"}</span>
      </span>
      {inherited && value && <span className="text-slate-400">ตามแบบตัด</span>}
    </div>
  );
}
