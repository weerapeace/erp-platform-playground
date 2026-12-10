"use client";
/**
 * ✂️ ชิ้นทำจากอะไร: ผ้าลาย / สีพื้น + วัตถุดิบ · สีอะไหล่ (เจ้าของขอ 2026-11-30 · แบบ A + ข้อ 1–8)
 *   สี: ColorInput ของกลาง (มีสีลัดจากทะเบียนสีกลาง + ดูดสี) · ชื่อสีไทย/อังกฤษ = ชื่อใกล้สุดในทะเบียนสีกลาง (lib/color-swatch nearestColorName)
 *   วัตถุดิบ: ComponentPicker ของกลาง (components/material-picker) · เลือกแล้วเติมสีจากรูปวัตถุดิบให้เอง (ค่าเฉลี่ยกลางรูป)
 *   ใช้ที่: หน้าแบบตัด (ค่าเริ่มต้นของชิ้น) · การ์ดกระเป๋าในหน้าวางบนผ้า (เปลี่ยนเฉพาะใบ)
 */
import { useEffect, useRef, useState } from "react";
import { ColorInput, type ColorSwatch } from "@/components/color-picker";
import { ComponentPicker } from "@/components/material-picker";
import { loadImageEl } from "@/components/image-crop-picker";
import { apiFetch } from "@/lib/api";
import { colorNamePalette, nearestColorName, rowToSwatchEntry } from "@/lib/color-swatch";
import { HARDWARE_PRESETS, MAX_GROUPS, newId, type LayFill, type LayGroup, type LayHardware } from "@/lib/fabric-lay";
import { imgUrl } from "./shared";
import { Icon } from "@/components/icon";
import { Popover } from "@/components/popover";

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
export function FillEditor({ value, onChange, ro, compact, inherited, onEyedrop, groups }: {
  value: LayFill; onChange: (f: LayFill) => void; ro?: boolean; compact?: boolean;
  /** กลุ่มวัสดุของแบบตัด — โชว์เป็นปุ่มให้เลือก (เลือกกลุ่ม = สี/วัตถุดิบตามกลุ่ม) */ groups?: LayGroup[];
  /** true = ค่านี้มาจากแบบตัด (ยังไม่ได้เปลี่ยนเฉพาะใบ) */ inherited?: boolean;
  /** ดูดสีจากผ้าบนกระดาน (การ์ดกระเป๋า) */ onEyedrop?: () => void;
}) {
  const { name, swatches } = useColorNames();
  const plain = value.kind === "plain" && !value.group ? value : null;
  const grp = value.kind === "group" ? groups?.find((g) => g.key === value.group) ?? null : value.kind === "plain" && value.group ? groups?.find((g) => g.key === value.group) ?? null : null;
  const setPlain = (patch: Partial<Extract<LayFill, { kind: "plain" }>>) => {
    const base = plain ?? { kind: "plain" as const, color: "#1f1f1f" };
    const next = { ...base, ...patch };
    if (patch.color && !patch.th) { const n = name(patch.color); next.th = n.th || undefined; next.en = n.en || undefined; }
    onChange(next);
  };
  const toggle = (k: "fabric" | "plain") => {
    if (k === "fabric") onChange({ kind: "fabric" });
    else if (!plain || grp) { const n = name("#1f1f1f"); onChange({ kind: "plain", color: "#1f1f1f", th: n.th || "ดำ", en: n.en || "black" }); }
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
        <button type="button" disabled={ro} onClick={() => toggle("fabric")}
          className={`px-2 py-0.5 ${value.kind === "fabric" ? "bg-indigo-50 font-medium text-indigo-700" : "bg-white text-slate-500 hover:bg-slate-50"}`}>ผ้าลาย</button>
        {(groups ?? []).map((g) => (
          <button key={g.key} type="button" disabled={ro} onClick={() => onChange({ kind: "group", group: g.key })} title={`กลุ่ม ${g.name}: สี${g.th ?? ""}${g.material ? ` · ${g.material.name}` : ""}`}
            className={`inline-flex items-center gap-1 border-l border-slate-200 px-2 py-0.5 ${grp?.key === g.key ? "bg-indigo-50 font-medium text-indigo-700" : "bg-white text-slate-500 hover:bg-slate-50"}`}>
            <span className="h-2.5 w-2.5 rounded-full border border-slate-300" style={{ background: g.color }} />{g.name}
          </button>
        ))}
        <button type="button" disabled={ro} onClick={() => toggle("plain")}
          className={`border-l border-slate-200 px-2 py-0.5 ${plain ? "bg-indigo-50 font-medium text-indigo-700" : "bg-white text-slate-500 hover:bg-slate-50"}`}>{groups?.length ? "สีพื้นเอง" : "สีพื้น"}</button>
      </span>
      {grp && value.kind === "plain" && <span className="inline-flex items-center gap-1 text-slate-500"><span className="h-3 w-3 rounded-full border border-slate-300" style={{ background: value.color }} />สี{value.th ?? ""}{value.material ? ` · ${value.material.name}` : ""}</span>}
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

/** สีอะไหล่ (หรือสีเพ้นท์ขอบ — presets={EDGE_PRESETS}): ปุ่มสีลัด + เลือกสีเอง · inherited = ค่าจากแบบตัด */
export function HardwareEditor({ value, onChange, ro, inherited, presets = HARDWARE_PRESETS, fallbackEn = "metal" }: { value: LayHardware | null; onChange: (h: LayHardware | null) => void; ro?: boolean; inherited?: boolean; presets?: LayHardware[]; fallbackEn?: string }) {
  const { name } = useColorNames();
  // เลือกสีเอง: ระหว่างลากในจานสียังไม่ส่งค่า — ปล่อยเมาส์ (หรือพิมพ์รหัสสีแล้วหยุด 0.5 วิ) ค่อยส่งครั้งเดียว (เจ้าของขอ 2026-12-10 · กันแจ้งผลเด้งรัว)
  const [draft, setDraft] = useState<string | null>(null);
  const pend = useRef<string | null>(null), down = useRef(false), timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const commit = useRef<(v: string) => void>(() => {});
  commit.current = (v) => { const n = name(v); onChange({ color: v.toLowerCase(), th: n.th || "อื่น ๆ", en: n.en || fallbackEn }); };
  const flush = useRef(() => {});
  flush.current = () => { if (timer.current) clearTimeout(timer.current); const v = pend.current; pend.current = null; setDraft(null); if (v) commit.current(v); };
  useEffect(() => {
    const d = () => { down.current = true; };
    const u = () => { down.current = false; if (pend.current) flush.current(); };
    window.addEventListener("pointerdown", d, true); window.addEventListener("pointerup", u, true); window.addEventListener("pointercancel", u, true);
    return () => { window.removeEventListener("pointerdown", d, true); window.removeEventListener("pointerup", u, true); window.removeEventListener("pointercancel", u, true); if (timer.current) clearTimeout(timer.current); };
  }, []);
  const pick = (v: string) => {
    if (!/^#[0-9a-f]{6}$/i.test(v)) return;
    setDraft(v); pend.current = v;
    if (timer.current) clearTimeout(timer.current);
    if (!down.current) timer.current = setTimeout(() => flush.current(), 500);
  };
  const shown = draft ? { color: draft, th: name(draft).th || "อื่น ๆ", en: "" } : value;
  const custom = shown && !presets.some((p) => p.color === shown.color);
  return (
    <div className="flex flex-wrap items-center gap-1 text-[11px]">
      {presets.map((h) => (
        <button key={h.color} type="button" disabled={ro} onClick={() => onChange(value?.color === h.color ? null : h)}
          className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 ${value?.color === h.color ? "border-indigo-300 bg-indigo-50 text-indigo-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>
          <span className="h-3 w-3 rounded-full border border-slate-300" style={{ background: h.color }} />{h.th}
        </button>
      ))}
      <span className={`inline-flex items-center gap-1 rounded-md border px-1 py-0.5 ${custom ? "border-indigo-300 bg-indigo-50" : "border-slate-200"} ${ro ? "pointer-events-none" : ""}`} title="เลือกสีเอง">
        <ColorInput value={custom ? shown!.color : "#999999"} onChange={pick} allowText={false} />
        <span className="text-slate-500">{custom ? shown!.th : "อื่น ๆ"}</span>
      </span>
      {inherited && value && <span className="text-slate-400">ตามแบบตัด</span>}
    </div>
  );
}

/** กลุ่มวัสดุของแบบตัด: ชื่อ · สี (ชื่อสีอัตโนมัติ) · วัตถุดิบ (เติมสีจากรูป) · กี่ชิ้น · ลบ */
export function GroupManager({ groups, counts, ro, onChange, onRemove }: {
  groups: LayGroup[]; counts: Record<string, number>; ro: boolean;
  onChange: (g: LayGroup[]) => void; onRemove: (key: string) => void;
}) {
  const { name, swatches } = useColorNames();
  const set = (key: string, patch: Partial<LayGroup>) => onChange(groups.map((g) => {
    if (g.key !== key) return g;
    const n = { ...g, ...patch };
    if (patch.color && !patch.th) { const nm = name(patch.color); n.th = nm.th || undefined; n.en = nm.en || undefined; }
    return n;
  }));
  const add = () => { const nm = name("#1f1f1f"); onChange([...groups, { key: newId("g"), name: groups.length ? `สีพื้น ${groups.length + 1}` : "หนังหลัก", color: "#1f1f1f", th: nm.th || "ดำ", en: nm.en || "black" }]); };
  return (
    <div className="space-y-1.5">
      {groups.map((g) => (
        <div key={g.key} className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs">
          <span className={ro ? "pointer-events-none" : ""}><ColorInput value={g.color} onChange={(v) => /^#[0-9a-f]{6}$/i.test(v) && set(g.key, { color: v.toLowerCase() })} swatches={swatches} allowText={false} /></span>
          <input disabled={ro} value={g.name} onChange={(e) => set(g.key, { name: e.target.value.slice(0, 40) })} className="h-7 w-28 rounded border border-slate-200 px-1.5 font-medium" aria-label="ชื่อกลุ่ม" />
          <span className="text-slate-500">สี{g.th ?? ""}</span>
          <span className={`min-w-[10rem] max-w-[16rem] flex-1 ${ro ? "pointer-events-none opacity-70" : ""}`}>
            <ComponentPicker sku={g.material?.code ?? ""} name={g.material?.name ?? ""} imageKey={g.material?.image ?? null} placeholder="— วัตถุดิบของกลุ่ม —"
              onPick={async (c) => {
                const material = { id: c.id, code: c.code, name: c.name, ...(c.image_key ? { image: c.image_key } : {}) };
                const src = c.image_key ? imgUrl(c.image_key, 200) : null;
                const hex = src ? await avgImageColor(src) : null;
                set(g.key, hex ? { material, color: hex } : { material });
              }} />
          </span>
          <span className="text-slate-400">{counts[g.key] ?? 0} ชิ้น</span>
          {!ro && <button type="button" onClick={() => onRemove(g.key)} aria-label={`ลบกลุ่ม ${g.name}`} className="h-7 w-7 rounded text-rose-500 hover:bg-rose-50">×</button>}
        </div>
      ))}
      {!ro && groups.length < MAX_GROUPS && <button type="button" onClick={add} className="h-7 rounded-md border border-dashed border-slate-300 px-2 text-xs text-slate-600 hover:bg-slate-50">+ เพิ่มกลุ่ม</button>}
    </div>
  );
}

/** ✂️ "ทำจาก" แบบแคปซูล (ตารางชิ้นหน้าแบบตัด · ดีไซน์ 2026-12-08 รูป 5): [ผ้าลาย] [กลุ่มวัสดุ ▾] — เมนูเลือกกลุ่ม (Popover กลาง) + "เพิ่มกลุ่มใหม่"
 *  ชิ้นเก่าที่เป็น "สีพื้นเอง" (ไม่มีกลุ่ม) ยังโชว์สีเดิมบนแคปซูลกลุ่ม · การ์ดกระเป๋าในหน้าวางยังใช้ FillEditor ตัวเต็ม */
export function FillCapsules({ value, groups, ro, onChange, onNewGroup }: {
  value: LayFill; groups: LayGroup[]; ro?: boolean; onChange: (f: LayFill) => void;
  /** สร้างกลุ่มใหม่แล้วใส่ชิ้นนี้เข้ากลุ่ม (หน้าแบบตัดทำในขั้นเดียว ย้อนกลับครั้งเดียวได้) */ onNewGroup?: () => void;
}) {
  const fabric = value.kind === "fabric";
  const grpKey = value.kind === "group" ? value.group : value.kind === "plain" ? value.group : undefined;
  const grp = grpKey ? groups.find((g) => g.key === grpKey) ?? null : null;
  const own = value.kind === "plain" && !grp ? value : null;
  const pill = (on: boolean) => `inline-flex h-8 items-center gap-1.5 rounded-full border-[1.5px] px-2.5 text-xs disabled:cursor-default ${on ? "border-indigo-500 bg-indigo-50 font-medium text-indigo-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`;
  return (
    <div className="flex items-center gap-1.5 whitespace-nowrap">
      <button type="button" disabled={ro} onClick={() => onChange({ kind: "fabric" })} className={pill(fabric)} title="ตัดจากผ้าลายบนกระดาน">
        <span className="h-3.5 w-3.5 rounded-sm" style={{ background: "repeating-linear-gradient(45deg,#f59e0b 0 2px,#fde68a 2px 4px)" }} aria-hidden />ผ้าลาย{fabric && <Icon name="check" />}
      </button>
      <Popover align="left" panelClassName="w-56 rounded-lg border border-slate-200 bg-white p-1.5 shadow-lg"
        trigger={(toggle) => (
          <button type="button" disabled={ro} onClick={toggle} className={pill(!fabric)} title={grp ? `กลุ่ม ${grp.name}: สี${grp.th ?? ""}${grp.material ? ` · ${grp.material.name}` : ""}` : "เลือกกลุ่มวัสดุ (สีพื้น)"}>
            <span className="h-3 w-3 rounded-full border border-slate-300" style={{ background: grp?.color ?? own?.color ?? "#e2e8f0" }} aria-hidden />
            {grp?.name ?? (own ? `สีพื้น${own.th ?? ""}` : "กลุ่มวัสดุ")}<Icon name="chevron-down" />
          </button>
        )}>
        {(close) => (
          <div className="text-xs">
            <div className="px-2 py-1 text-[11px] text-slate-500">เลือกกลุ่มวัสดุ</div>
            {groups.map((g) => (
              <button key={g.key} type="button" onClick={() => { onChange({ kind: "group", group: g.key }); close(); }}
                className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-slate-50 ${grp?.key === g.key ? "bg-indigo-50 font-medium text-indigo-700" : "text-slate-700"}`}>
                <span className="h-3 w-3 shrink-0 rounded-full border border-slate-300" style={{ background: g.color }} />
                <span className="min-w-0 flex-1 truncate">{g.name}</span><span className="text-slate-400">สี{g.th ?? ""}</span>
              </button>
            ))}
            {!groups.length && <div className="px-2 py-1.5 text-slate-400">ยังไม่มีกลุ่ม</div>}
            {onNewGroup && groups.length < MAX_GROUPS && (
              <button type="button" onClick={() => { close(); onNewGroup(); }} className="mt-1 w-full rounded-md border-t border-slate-100 px-2 py-1.5 text-left text-indigo-600 hover:bg-indigo-50">+ เพิ่มกลุ่มใหม่</button>
            )}
          </div>
        )}
      </Popover>
    </div>
  );
}
